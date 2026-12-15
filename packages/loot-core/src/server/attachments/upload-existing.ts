import * as fs from '#platform/server/fs';
import { logger } from '#platform/server/log';
import * as db from '#server/db';
import type { DbTransactionAttachment } from '#server/db';
import { runMutator } from '#server/mutators';
import * as prefs from '#server/prefs';
import type { AttachmentUploadState } from '#types/models';

import {
  getAttachmentStorageMode,
  uploadAttachmentToServer,
} from './server-client';
import {
  getAttachmentsDir,
  isSafeAttachmentId,
  readAttachmentFile,
  removeAttachmentFile,
} from './storage';

// Uploads attachments stored on this device to the sync server (#180), so
// they work on the budget's other devices too. It runs after each
// successful sync of a budget that stores attachments on the server, with
// no prompt. Each uploaded attachment's row is then sent to the other
// devices in full (it never synced before) with `storage = 'server'`, and
// the device's copy of the file is removed: devices keep no copy of server
// files.
//
// A failed upload is retried on the next sync, and the attachment stays
// usable on this device meanwhile. After MAX_UPLOAD_ATTEMPTS failed syncs
// in a row it stops retrying on its own; `retryAttachmentUpload` tries
// again. Failure counts live in a file next to the attachments, as they
// only matter on this device: { [attachmentId]: failedSyncs }.

export const MAX_UPLOAD_ATTEMPTS = 3;

const FAILURES_NAME = '.upload-failures.json';

export type UploadExistingResult = {
  uploaded: number;
  failed: number;
  // Not attempted, because they failed too often or have no file here
  skipped: number;
};

let running: Promise<UploadExistingResult> | null = null;

// Runs never overlap: a call while one is running gets that run's result
export function uploadExistingAttachments(
  budgetId: string,
): Promise<UploadExistingResult> {
  if (!running) {
    running = runUpload(budgetId, null).finally(() => {
      running = null;
    });
  }
  return running;
}

// Uploads one attachment now, whatever its failure count, for the user's
// manual retry. Returns whether it was uploaded.
export async function retryAttachmentUpload(
  budgetId: string,
  attachmentId: string,
): Promise<{ uploaded: boolean }> {
  // Let a run in progress finish first, so the two don't upload together
  await running?.catch(() => undefined);
  const result = await runUpload(budgetId, attachmentId);
  return { uploaded: result.uploaded > 0 };
}

// The upload state of each local attachment in a budget that stores
// attachments on the server, for `attachment-list`
export async function getUploadStates(
  budgetId: string,
  attachmentIds: readonly string[],
): Promise<Map<string, AttachmentUploadState>> {
  const states = new Map<string, AttachmentUploadState>();
  if (attachmentIds.length === 0 || getAttachmentStorageMode() !== 'server') {
    return states;
  }
  const failures = await readFailures(budgetId);
  for (const id of attachmentIds) {
    states.set(
      id,
      (failures[id] ?? 0) >= MAX_UPLOAD_ATTEMPTS ? 'failed' : 'pending',
    );
  }
  return states;
}

async function runUpload(
  budgetId: string,
  onlyId: string | null,
): Promise<UploadExistingResult> {
  const result: UploadExistingResult = { uploaded: 0, failed: 0, skipped: 0 };
  // The database is whichever budget is open, so stop if that changes
  const isOpen = () => prefs.getPrefs()?.id === budgetId;
  if (!isOpen() || getAttachmentStorageMode() !== 'server') {
    return result;
  }

  // Removed attachments (tombstone = 1) are only kept for undo; they're
  // uploaded if they are restored
  const rows = await db.all<DbTransactionAttachment>(
    `SELECT * FROM transaction_attachments
       WHERE COALESCE(storage, 'local') = 'local' AND tombstone = 0
       ${onlyId != null ? 'AND id = ?' : ''}
       ORDER BY created_at, id`,
    onlyId != null ? [onlyId] : [],
  );
  if (rows.length === 0) {
    return result;
  }

  const failures = await readFailures(budgetId);
  const before = JSON.stringify(failures);

  for (const row of rows) {
    if (!isOpen()) {
      break;
    }
    const isForced = row.id === onlyId;
    if (
      !isSafeAttachmentId(row.id) ||
      (!isForced && (failures[row.id] ?? 0) >= MAX_UPLOAD_ATTEMPTS)
    ) {
      result.skipped++;
      continue;
    }

    const data = await readAttachmentFile(budgetId, row.id);
    if (data == null) {
      // Nothing to upload; it shows as missing on this device
      result.skipped++;
      continue;
    }

    const upload = await uploadAttachmentToServer(row.id, data);
    if ('error' in upload) {
      if (upload.error.reason === 'offline') {
        // Not a failure of this attachment: try them all on the next sync
        logger.info('Attachment upload paused: the server is unreachable');
        break;
      }
      logger.warn(
        `Attachment ${row.id} failed to upload: ${upload.error.reason}`,
      );
      // A manual retry counts as one more attempt, so a still-failing
      // attachment stays stopped
      failures[row.id] = isForced
        ? Math.max(failures[row.id] ?? 0, MAX_UPLOAD_ATTEMPTS)
        : (failures[row.id] ?? 0) + 1;
      result.failed++;
      continue;
    }

    if (!isOpen()) {
      break;
    }
    try {
      // Every column, so the other devices get the whole row
      await runMutator(() =>
        db.update('transaction_attachments', {
          id: row.id,
          transaction_id: row.transaction_id,
          file_name: row.file_name,
          mime_type: upload.data.mimeType,
          size: upload.data.size,
          storage: 'server',
          created_at: row.created_at,
          deleted_at: row.deleted_at,
          tombstone: 0,
        }),
      );
    } catch (error) {
      // The file on the server has no row pointing at it, so the server's
      // cleanup removes it later; this upload is retried next time
      logger.warn(`Failed to save uploaded attachment ${row.id}`, error);
      failures[row.id] = (failures[row.id] ?? 0) + 1;
      result.failed++;
      continue;
    }

    delete failures[row.id];
    result.uploaded++;
    try {
      await removeAttachmentFile(budgetId, row.id);
    } catch (error) {
      // Local cleanup removes it later: files of server rows aren't kept
      logger.warn(`Failed to remove uploaded attachment ${row.id}`, error);
    }
  }

  if (JSON.stringify(failures) !== before && isOpen()) {
    await writeFailures(budgetId, failures);
  }
  return result;
}

async function readFailures(budgetId: string): Promise<Record<string, number>> {
  const path = fs.join(getAttachmentsDir(budgetId), FAILURES_NAME);
  try {
    if (!(await fs.exists(path))) {
      return {};
    }
    const parsed: unknown = JSON.parse(await fs.readFile(path));
    const result: Record<string, number> = {};
    if (parsed != null && typeof parsed === 'object') {
      for (const [id, count] of Object.entries(parsed)) {
        if (typeof count === 'number') {
          result[id] = count;
        }
      }
    }
    return result;
  } catch (error) {
    // Starting the counts over only means a few more retries
    logger.warn('Ignoring an unreadable attachment upload list', error);
    return {};
  }
}

async function writeFailures(
  budgetId: string,
  failures: Record<string, number>,
): Promise<void> {
  const dir = getAttachmentsDir(budgetId);
  const path = fs.join(dir, FAILURES_NAME);
  try {
    if (Object.keys(failures).length === 0) {
      if (await fs.exists(path)) {
        await fs.removeFile(path);
      }
      return;
    }
    if (!(await fs.exists(dir))) {
      await fs.mkdir(dir);
    }
    await fs.writeFile(path, JSON.stringify(failures));
  } catch (error) {
    logger.warn('Failed to save the attachment upload list', error);
  }
}

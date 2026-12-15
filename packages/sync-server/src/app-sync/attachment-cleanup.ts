import fs from 'node:fs/promises';
import { join } from 'node:path';

import { getAccountDb } from '#account-db';
import { withAttachmentLock } from '#app-sync/services/attachment-locks';
import {
  removeAttachmentFile,
  removeAttachmentsForFile,
  TEMP_SUFFIX,
} from '#app-sync/services/attachment-storage';
import {
  getAttachmentsRoot,
  isValidAttachmentId,
  isValidFileId,
} from '#util/paths';
import type { FileId } from '#util/paths';

// Removes attachment files the server no longer needs (#180):
//
// 1. Every attachment of a budget file that was deleted.
// 2. Files no synced row points at, once the grace period has passed. It
//    counts from the later of the upload and the last time the server knew
//    of a row pointing at the file, so undo and slow syncs are safe. That
//    includes files no row ever pointed at (an upload whose row the client
//    failed to save, or a duplicate from a retry).
// 3. References that point at nothing and whose file is gone.
// 4. Files on disk with no row, and leftover temporary files, once they
//    haven't changed for the grace period.
//
// Rows are always removed before their files. Steps 2 and 4 hold the
// attachment's lock (see attachment-locks.ts) and check again that the
// removal is still allowed, so an upload or sync arriving mid-run is never
// undone. A run can stop at any point, or run again, and no row is ever
// left pointing at a removed file; a file left without a row is removed by
// step 4 on a later run. Deleted budget files (step 1) need no lock: their
// uploads are already refused.

export const ATTACHMENT_GRACE_MS = 30 * 24 * 60 * 60 * 1000;

const FIRST_RUN_DELAY_MS = 60 * 1000;
const RUN_INTERVAL_MS = 24 * 60 * 60 * 1000;

export type AttachmentCleanupResult = {
  deletedBudgetFiles: number;
  removedAttachments: number;
  removedRefs: number;
  removedOrphanFiles: number;
};

// Whether a reference row points at its file
const REF_IS_POINTING = `(r.storage = 'server' AND COALESCE(r.tombstone, 0) = 0)`;

let running: Promise<AttachmentCleanupResult> | null = null;

// Runs once a minute after the server starts, then daily. The timers never
// keep the process alive, and a failed run is logged and tried again next
// time.
export function scheduleAttachmentCleanup(): void {
  const run = () => {
    cleanUpAttachments().catch(error => {
      console.log('Attachment cleanup failed', error);
    });
  };
  setTimeout(run, FIRST_RUN_DELAY_MS).unref();
  setInterval(run, RUN_INTERVAL_MS).unref();
}

// Runs never overlap: a call while one is running gets that run's result
export function cleanUpAttachments(
  now = Date.now(),
): Promise<AttachmentCleanupResult> {
  if (!running) {
    running = runCleanup(now).finally(() => {
      running = null;
    });
  }
  return running;
}

async function runCleanup(now: number): Promise<AttachmentCleanupResult> {
  const cutoff = now - ATTACHMENT_GRACE_MS;

  const deletedBudgetFiles = await cleanUpDeletedBudgetFiles();
  const removedAttachments = await cleanUpUnreferencedAttachments(cutoff);
  const removedRefs = cleanUpStaleRefs(cutoff);
  const removedOrphanFiles = await cleanUpOrphanFiles(cutoff);

  return {
    deletedBudgetFiles,
    removedAttachments,
    removedRefs,
    removedOrphanFiles,
  };
}

// Budget files that are deleted, or no longer exist at all
const BUDGET_FILE_IS_GONE = (column: string) =>
  `NOT EXISTS (SELECT 1 FROM files f WHERE f.id = ${column} AND COALESCE(f.deleted, 0) = 0)`;

async function cleanUpDeletedBudgetFiles(): Promise<number> {
  const db = getAccountDb();

  const fileIds: FileId[] = db.transaction(() => {
    const rows: Array<{ file_id: string }> = db.all(
      `SELECT file_id FROM attachments WHERE ${BUDGET_FILE_IS_GONE('file_id')}
       UNION
       SELECT file_id FROM attachment_refs WHERE ${BUDGET_FILE_IS_GONE('file_id')}`,
    );
    const ids = rows.map(row => row.file_id).filter(isValidFileId);
    for (const fileId of ids) {
      db.mutate('DELETE FROM attachments WHERE file_id = ?', [fileId]);
      db.mutate('DELETE FROM attachment_refs WHERE file_id = ?', [fileId]);
    }
    return ids;
  });

  // Folders of gone budget files that have no rows left are removed too
  const folders = await listBudgetFolders();
  const goneFolders: FileId[] = folders.filter(
    fileId =>
      db.first(`SELECT 1 AS gone WHERE ${BUDGET_FILE_IS_GONE('?')}`, [
        fileId,
      ]) != null,
  );

  const toRemove = new Set([...fileIds, ...goneFolders]);
  for (const fileId of toRemove) {
    await tryRemove(() => removeAttachmentsForFile(fileId));
  }
  return toRemove.size;
}

async function cleanUpUnreferencedAttachments(cutoff: number): Promise<number> {
  const db = getAccountDb();

  const candidates: Array<{ file_id: string; id: string }> = db.all(
    `SELECT a.file_id, a.id FROM attachments a
       LEFT JOIN attachment_refs r
         ON r.file_id = a.file_id AND r.attachment_id = a.id
       WHERE NOT COALESCE(${REF_IS_POINTING}, 0)
         AND MAX(a.uploaded_at, COALESCE(r.last_referenced_at, 0)) <= ?`,
    [cutoff],
  );

  let removed = 0;
  for (const candidate of candidates) {
    const fileId = candidate.file_id;
    if (!isValidFileId(fileId)) {
      continue;
    }

    // Under the attachment's lock, so an upload replacing this file can't
    // run between removing the row and removing the file
    const didRemove = await withAttachmentLock(
      fileId,
      candidate.id,
      async () => {
        // Check again: a sync or an upload may have arrived since the query
        const isRowRemoved = db.transaction(() => {
          const { changes } = db.mutate(
            `DELETE FROM attachments
             WHERE file_id = ? AND id = ? AND uploaded_at <= ?
               AND NOT EXISTS (
                 SELECT 1 FROM attachment_refs r
                   WHERE r.file_id = attachments.file_id
                     AND r.attachment_id = attachments.id
                     AND (COALESCE(${REF_IS_POINTING}, 0)
                          OR COALESCE(r.last_referenced_at, 0) > ?))`,
            [fileId, candidate.id, cutoff, cutoff],
          );
          if (changes > 0) {
            db.mutate(
              'DELETE FROM attachment_refs WHERE file_id = ? AND attachment_id = ?',
              [fileId, candidate.id],
            );
          }
          return changes > 0;
        });
        if (isRowRemoved) {
          await tryRemove(() => removeAttachmentFile(fileId, candidate.id));
        }
        return isRowRemoved;
      },
    );
    if (didRemove) {
      removed++;
    }
  }
  return removed;
}

// References with no file that point at nothing, such as the rows of
// attachments stored on a device. A reference that points at a file is
// kept even if the file is missing.
function cleanUpStaleRefs(cutoff: number): number {
  const { changes } = getAccountDb().mutate(
    `DELETE FROM attachment_refs AS r
       WHERE NOT COALESCE(${REF_IS_POINTING}, 0)
         AND COALESCE(r.last_referenced_at, 0) <= ?
         AND NOT EXISTS (
           SELECT 1 FROM attachments a
             WHERE a.file_id = r.file_id AND a.id = r.attachment_id)`,
    [cutoff],
  );
  return changes;
}

async function cleanUpOrphanFiles(cutoff: number): Promise<number> {
  const db = getAccountDb();
  let removed = 0;

  for (const fileId of await listBudgetFolders()) {
    const folder = join(getAttachmentsRoot(), fileId);
    let names: string[];
    try {
      names = await fs.readdir(folder);
    } catch (error) {
      console.log('Attachment cleanup could not read a folder', error);
      continue;
    }

    for (const name of names) {
      const isTemp = name.endsWith(TEMP_SUFFIX);
      const hasRow =
        !isTemp &&
        isValidAttachmentId(name) &&
        db.first('SELECT 1 FROM attachments WHERE file_id = ? AND id = ?', [
          fileId,
          name,
        ]) != null;
      if (hasRow) {
        continue;
      }

      // Under the lock of the attachment the file belongs to, checking
      // again, so an upload of that id can't replace it in the meantime
      const attachmentId = isTemp ? name.slice(0, -TEMP_SUFFIX.length) : name;
      const path = join(folder, name);
      const didRemove = await withAttachmentLock(
        fileId,
        attachmentId,
        async () => {
          const hasRowNow =
            !isTemp &&
            db.first('SELECT 1 FROM attachments WHERE file_id = ? AND id = ?', [
              fileId,
              name,
            ]) != null;
          const stats = await fs.stat(path).catch(() => null);
          if (
            hasRowNow ||
            !stats ||
            !stats.isFile() ||
            stats.mtimeMs > cutoff
          ) {
            return false;
          }
          return tryRemove(() => fs.rm(path, { force: true }));
        },
      );
      if (didRemove) {
        removed++;
      }
    }
  }
  return removed;
}

// The budget file ids that have a folder under attachments/. Anything else
// there is left alone.
async function listBudgetFolders(): Promise<FileId[]> {
  let entries;
  try {
    entries = await fs.readdir(getAttachmentsRoot(), { withFileTypes: true });
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return [];
    }
    throw error;
  }
  return entries
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .filter(isValidFileId);
}

// A failure to remove one file is logged and doesn't stop the run; its row
// is already gone, so a later run removes the file as an orphan
async function tryRemove(remove: () => Promise<void>): Promise<boolean> {
  try {
    await remove();
    return true;
  } catch (error) {
    console.log('Attachment cleanup could not remove a file', error);
    return false;
  }
}

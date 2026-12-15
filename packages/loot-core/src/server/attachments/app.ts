import { v4 as uuidv4 } from 'uuid';

import { captureException } from '#platform/exceptions';
import * as connection from '#platform/server/connection';
import { logger } from '#platform/server/log';
import { createApp } from '#server/app';
import * as db from '#server/db';
import type { DbTransaction, DbTransactionAttachment } from '#server/db';
import { runMutator } from '#server/mutators';
import * as prefs from '#server/prefs';
import {
  detectAttachmentMimeType,
  normalizeAttachmentFileName,
  validateAttachment,
} from '#shared/attachments';
import type { AttachmentValidationError } from '#shared/attachments';
import type { AttachmentExportEntry } from '#shared/attachments-export';
import { Query } from '#shared/query';
import type { QueryState } from '#shared/query';
import type {
  AttachmentMimeType,
  TransactionAttachmentEntity,
} from '#types/models';

import { cleanUpAttachments } from './cleanup';
import type { AttachmentCleanupResult } from './cleanup';
import { listAttachmentsForExport } from './export';
import {
  deleteAttachmentFromServer,
  downloadAttachmentFromServer,
  getAttachmentStorageInfo,
  getAttachmentStorageMode,
  isServerReachable,
  uploadAttachmentToServer,
} from './server-client';
import type {
  AttachmentServerError,
  AttachmentStorageInfo,
} from './server-client';
import {
  hasAttachmentFile,
  readAttachmentFile,
  removeAttachmentFile,
  writeAttachmentFile,
} from './storage';
import {
  getUploadStates,
  retryAttachmentUpload,
  uploadExistingAttachments,
} from './upload-existing';

// An attachment's file is stored either on this device (#154) or on the
// budget's sync server (#180); see `getAttachmentStorageMode` for which
// one new attachments use. Each row's `storage` says where its file is.
//
// - Device rows are written with `db.runQuery`, so they never produce sync
//   messages and stay on this device.
// - Server rows are written with `db.insert`/`db.update` inside
//   `runMutator`, so they sync to the budget's other devices. Devices keep
//   no copy of server files: opening one downloads it each time.
//
// Neither kind goes on the app's undo stack (the handlers aren't
// `undoable`); as plain handlers, `close-budget` waits for an in-progress
// save.
//
// Removing an attachment only marks its row (`tombstone = 1` and
// `deleted_at`) and keeps the file, so `attachment-restore` can undo it.
// Cleanup (`cleanup.ts`) removes device files after a grace period; the
// server cleans up its own files once no synced row points at them.

export type AttachmentAddError =
  | AttachmentValidationError
  | { reason: 'no-budget' }
  | { reason: 'transaction-not-found' }
  | { reason: 'save-failed' }
  // Server storage: attaching needs the server, and nothing was added
  | { reason: 'offline' }
  | { reason: 'unauthorized' }
  | { reason: 'upload-failed' };

export type AttachmentReadError =
  | { reason: 'no-budget' }
  | { reason: 'not-found' }
  // The attachment was removed (possibly on another device)
  | { reason: 'removed' }
  // The row exists but its file isn't available on this device: not on
  // this device, or not (yet) on the server
  | { reason: 'missing' }
  // A server file, and the server can't be reached
  | { reason: 'offline' }
  | { reason: 'unauthorized' }
  | { reason: 'read-failed' };

export type AttachmentExportListError = {
  // `offline`: some attachments are on the server, which can't be reached
  reason: 'no-budget' | 'offline';
};

export type AttachmentRestoreError =
  | { reason: 'no-budget' }
  // The row has been cleaned up, or its file is no longer on this device
  | { reason: 'not-found' }
  // The attachment's transaction (or its parent) is deleted
  | { reason: 'transaction-not-found' };

export type AttachmentHandlers = {
  'attachment-add': typeof addAttachment;
  'attachment-remove': typeof removeAttachment;
  'attachment-restore': typeof restoreAttachment;
  'attachment-list': typeof listAttachments;
  'attachment-read': typeof readAttachment;
  'attachments-cleanup': typeof runCleanup;
  'attachments-export-list': typeof listForExport;
  'attachment-retry-upload': typeof retryUpload;
  'attachments-storage-mode': typeof getStorageMode;
};

export const app = createApp<AttachmentHandlers>();
app.method('attachment-add', addAttachment);
app.method('attachment-remove', removeAttachment);
app.method('attachment-restore', restoreAttachment);
app.method('attachment-list', listAttachments);
app.method('attachment-read', readAttachment);
app.method('attachments-cleanup', runCleanup);
app.method('attachments-export-list', listForExport);
app.method('attachment-retry-upload', retryUpload);
app.method('attachments-storage-mode', getStorageMode);

// Where new attachments of the open budget go, so the UI can explain it
async function getStorageMode(): Promise<AttachmentStorageInfo> {
  return getAttachmentStorageInfo();
}

// Attachments stored on this device before the budget stored them on the
// server are uploaded after each successful sync (see upload-existing.ts)
app.events.on('sync', ({ type }) => {
  const budgetId = getBudgetId();
  if (type === 'success' && budgetId != null && db.getDatabase()) {
    uploadExistingAttachments(budgetId).catch(error => {
      logger.warn('Uploading existing attachments failed', error);
    });
  }
});

// The user's retry of an attachment that stopped uploading on its own
async function retryUpload({
  id,
}: {
  id: TransactionAttachmentEntity['id'];
}): Promise<{ uploaded: boolean } | { error: { reason: 'no-budget' } }> {
  const budgetId = getBudgetId();
  if (budgetId == null) {
    return { error: { reason: 'no-budget' } };
  }
  const result = await retryAttachmentUpload(budgetId, id);
  notifyChanged();
  return result;
}

// The attachments of the transactions a query matches (the list the user is
// looking at), for exporting them as one zip. The UI then reads each file
// with `attachment-read`, which downloads server files. When some are on
// the server, the server is checked first, so an export doesn't start
// when it can't be reached; files that still fail are reported by the
// export as not included.
async function listForExport({
  query,
}: {
  query: QueryState;
}): Promise<
  { entries: AttachmentExportEntry[] } | { error: AttachmentExportListError }
> {
  if (getBudgetId() == null) {
    return { error: { reason: 'no-budget' } };
  }
  const { entries, hasServerFiles } = await listAttachmentsForExport(
    new Query(query),
  );
  if (hasServerFiles && !(await isServerReachable())) {
    return { error: { reason: 'offline' } };
  }
  return { entries };
}

// Cleanup also runs on its own after a budget opens (see `loadBudget`)
async function runCleanup(): Promise<
  AttachmentCleanupResult | { error: { reason: 'no-budget' } }
> {
  const budgetId = getBudgetId();
  if (budgetId == null) {
    return { error: { reason: 'no-budget' } };
  }
  return cleanUpAttachments(budgetId);
}

async function addAttachment({
  transactionId,
  fileName,
  data,
}: {
  transactionId: TransactionAttachmentEntity['transaction_id'];
  fileName: string;
  data: ArrayBuffer | Uint8Array;
}): Promise<
  { attachment: TransactionAttachmentEntity } | { error: AttachmentAddError }
> {
  const budgetId = getBudgetId();
  if (budgetId == null) {
    return { error: { reason: 'no-budget' } };
  }

  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const validation = validateAttachment(bytes);
  if ('error' in validation) {
    return { error: validation.error };
  }

  const ownerId = await resolveOwnerTransactionId(transactionId);
  if (ownerId == null) {
    return { error: { reason: 'transaction-not-found' } };
  }

  const isOnServer = getAttachmentStorageMode() === 'server';
  const attachment: TransactionAttachmentEntity = {
    id: uuidv4(),
    transaction_id: ownerId,
    file_name: normalizeAttachmentFileName(fileName),
    mime_type: validation.mimeType,
    size: bytes.byteLength,
    storage: isOnServer ? 'server' : 'local',
    created_at: Date.now(),
    deleted_at: null,
    tombstone: false,
  };

  if (isOnServer) {
    return addServerAttachment(attachment, bytes);
  }

  try {
    await writeAttachmentFile(budgetId, attachment.id, bytes);
  } catch (error) {
    reportError('Failed to write attachment file', error);
    return { error: { reason: 'save-failed' } };
  }

  try {
    db.runQuery(
      `INSERT INTO transaction_attachments
         (id, transaction_id, file_name, mime_type, size, storage, created_at, tombstone)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
      [
        attachment.id,
        attachment.transaction_id,
        attachment.file_name,
        attachment.mime_type,
        attachment.size,
        attachment.storage,
        attachment.created_at,
      ],
    );
  } catch (error) {
    reportError('Failed to save attachment row', error);
    // Don't leave a file behind that no row points to
    try {
      await removeAttachmentFile(budgetId, attachment.id);
    } catch (removeError) {
      logger.warn('Failed to remove unsaved attachment file', removeError);
    }
    return { error: { reason: 'save-failed' } };
  }

  notifyChanged();
  return { attachment };
}

// Uploads the file first and adds the attachment only once that worked, so
// a failed or interrupted upload adds nothing. Uploads aren't queued: with
// the server unreachable, attaching fails with `offline`.
async function addServerAttachment(
  attachment: TransactionAttachmentEntity,
  bytes: Uint8Array,
): Promise<
  { attachment: TransactionAttachmentEntity } | { error: AttachmentAddError }
> {
  const upload = await uploadAttachmentToServer(attachment.id, bytes);
  if ('error' in upload) {
    return { error: toAddError(upload.error) };
  }

  try {
    await runMutator(() =>
      db.insert('transaction_attachments', {
        id: attachment.id,
        transaction_id: attachment.transaction_id,
        file_name: attachment.file_name,
        mime_type: attachment.mime_type,
        size: attachment.size,
        storage: 'server',
        created_at: attachment.created_at,
        tombstone: 0,
      }),
    );
  } catch (error) {
    reportError('Failed to save attachment row', error);
    // Don't leave a file on the server that no row points to. If this
    // fails too, the server's cleanup removes it later.
    const removed = await deleteAttachmentFromServer(attachment.id);
    if ('error' in removed) {
      logger.warn('Failed to remove unsaved attachment from the server');
    }
    return { error: { reason: 'save-failed' } };
  }

  notifyChanged();
  return { attachment };
}

function toAddError(error: AttachmentServerError): AttachmentAddError {
  switch (error.reason) {
    case 'offline':
    case 'unauthorized':
      return { reason: error.reason };
    // The client checks these too, so only an out-of-date client gets here
    case 'empty':
      return { reason: 'empty' };
    default:
      return { reason: 'upload-failed' };
  }
}

// Marks the attachment as removed and keeps its file, so the removal can be
// undone with `attachment-restore`. Cleanup removes the row and the file
// later. Removing an attachment that is already gone succeeds.
async function removeAttachment({
  id,
}: {
  id: TransactionAttachmentEntity['id'];
}): Promise<{ error?: { reason: 'no-budget' } }> {
  const budgetId = getBudgetId();
  if (budgetId == null) {
    return { error: { reason: 'no-budget' } };
  }

  const row = await getAttachmentRow(id);
  if (row == null) {
    return {};
  }

  await updateRow(row, { tombstone: 1, deleted_at: Date.now() });
  notifyChanged();
  return {};
}

// Undoes `attachment-remove`. Refused when the row or its file is gone, or
// when the attachment's transaction has been deleted since. Restoring an
// attachment that isn't removed succeeds.
async function restoreAttachment({
  id,
}: {
  id: TransactionAttachmentEntity['id'];
}): Promise<{ error?: AttachmentRestoreError }> {
  const budgetId = getBudgetId();
  if (budgetId == null) {
    return { error: { reason: 'no-budget' } };
  }

  const row = await db.first<DbTransactionAttachment>(
    'SELECT * FROM transaction_attachments WHERE id = ?',
    [id],
  );
  if (row == null) {
    return { error: { reason: 'not-found' } };
  }
  if ((await resolveOwnerTransactionId(row.transaction_id)) == null) {
    return { error: { reason: 'transaction-not-found' } };
  }
  if (row.tombstone === 0) {
    return {};
  }
  // A server file is kept on the server for a grace period after removal
  if (!isServerRow(row) && !(await hasAttachmentFile(budgetId, id))) {
    return { error: { reason: 'not-found' } };
  }

  await updateRow(row, { tombstone: 0, deleted_at: null });
  // The attachment list is a live query that only refreshes on this event
  notifyChanged();
  return {};
}

// The attachments on a transaction, oldest first. A split child's
// attachments are the ones on its parent. A deleted transaction has none.
async function listAttachments({
  transactionId,
}: {
  transactionId: TransactionAttachmentEntity['transaction_id'];
}): Promise<TransactionAttachmentEntity[]> {
  const ownerId = await resolveOwnerTransactionId(transactionId);
  if (ownerId == null) {
    return [];
  }

  const rows = await db.all<DbTransactionAttachment>(
    `SELECT * FROM transaction_attachments
       WHERE transaction_id = ? AND tombstone = 0
       ORDER BY created_at, id`,
    [ownerId],
  );

  const budgetId = getBudgetId();
  const uploadStates =
    budgetId == null
      ? new Map()
      : await getUploadStates(
          budgetId,
          rows.filter(row => !isServerRow(row)).map(row => row.id),
        );
  return rows.map(row => {
    const attachment = fromDbRow(row);
    const uploadState = uploadStates.get(row.id);
    return uploadState
      ? { ...attachment, upload_state: uploadState }
      : attachment;
  });
}

async function readAttachment({
  id,
}: {
  id: TransactionAttachmentEntity['id'];
}): Promise<
  | { attachment: TransactionAttachmentEntity; data: Uint8Array }
  | { error: AttachmentReadError }
> {
  const budgetId = getBudgetId();
  if (budgetId == null) {
    return { error: { reason: 'no-budget' } };
  }

  const row = await db.first<DbTransactionAttachment>(
    'SELECT * FROM transaction_attachments WHERE id = ?',
    [id],
  );
  if (row == null) {
    return { error: { reason: 'not-found' } };
  }
  if (row.tombstone === 1) {
    return { error: { reason: 'removed' } };
  }
  // A deleted transaction's attachments are hidden until the delete is undone
  if ((await resolveOwnerTransactionId(row.transaction_id)) == null) {
    return { error: { reason: 'not-found' } };
  }

  try {
    let data: Uint8Array | null;
    if (isServerRow(row)) {
      const download = await downloadAttachmentFromServer(id);
      if ('error' in download) {
        return { error: toReadError(download.error) };
      }
      data = download.data;
    } else {
      data = await readAttachmentFile(budgetId, id);
    }
    if (data == null) {
      return { error: { reason: 'missing' } };
    }
    // Report the type found in the file itself rather than the row's: rows
    // can come from an imported budget, and the UI shows the file using
    // this type
    const mimeType = detectAttachmentMimeType(data);
    if (mimeType == null) {
      logger.warn(`Attachment ${id} is not an allowed file type`);
      return { error: { reason: 'read-failed' } };
    }
    return { attachment: { ...fromDbRow(row), mime_type: mimeType }, data };
  } catch (error) {
    reportError('Failed to read attachment file', error);
    return { error: { reason: 'read-failed' } };
  }
}

function toReadError(error: AttachmentServerError): AttachmentReadError {
  switch (error.reason) {
    case 'offline':
    case 'unauthorized':
      return { reason: error.reason };
    // Not on the server (yet, or anymore), or this device can't reach the
    // budget's server at all
    case 'not-found':
    case 'no-server':
    case 'forbidden':
      return { reason: 'missing' };
    default:
      return { reason: 'read-failed' };
  }
}

// Moves the live attachments of one transaction to another, for merges: the
// kept transaction ends up with the attachments of both. Removed attachments
// stay where they are and are cleaned up with the dropped transaction.
//
// It runs inside the merge's mutator. Server rows move with synced updates,
// so undoing the merge moves them back; device rows can't be seen by the
// undo stack and stay on the kept transaction.
export async function moveAttachments(
  fromTransactionId: TransactionAttachmentEntity['transaction_id'],
  toTransactionId: TransactionAttachmentEntity['transaction_id'],
) {
  // A split child's attachments go on its parent. A child never owns
  // attachments itself, so `fromTransactionId` needs no such step.
  const ownerId = await resolveOwnerTransactionId(toTransactionId);
  if (ownerId == null || ownerId === fromTransactionId) {
    return;
  }

  const serverRows = await db.all<Pick<DbTransactionAttachment, 'id'>>(
    `SELECT id FROM transaction_attachments
       WHERE transaction_id = ? AND tombstone = 0 AND storage = 'server'`,
    [fromTransactionId],
  );
  for (const { id } of serverRows) {
    await db.update('transaction_attachments', {
      id,
      transaction_id: ownerId,
    });
  }

  const { changes } = db.runQuery(
    `UPDATE transaction_attachments SET transaction_id = ?
       WHERE transaction_id = ? AND tombstone = 0
         AND COALESCE(storage, 'local') != 'server'`,
    [ownerId, fromTransactionId],
  );
  if (serverRows.length > 0 || Number(changes) > 0) {
    notifyChanged();
  }
}

function isServerRow(row: Pick<DbTransactionAttachment, 'storage'>): boolean {
  return row.storage === 'server';
}

// Updates a row the way its storage needs: synced for a server row, on this
// device only for a device row
async function updateRow(
  row: Pick<DbTransactionAttachment, 'id' | 'storage'>,
  fields: Pick<DbTransactionAttachment, 'tombstone' | 'deleted_at'>,
) {
  if (isServerRow(row)) {
    await runMutator(() =>
      db.update('transaction_attachments', { id: row.id, ...fields }),
    );
    return;
  }
  db.runQuery(
    'UPDATE transaction_attachments SET tombstone = ?, deleted_at = ? WHERE id = ?',
    [fields.tombstone, fields.deleted_at, row.id],
  );
}

function getBudgetId(): string | null {
  return prefs.getPrefs()?.id ?? null;
}

async function getAttachmentRow(
  id: TransactionAttachmentEntity['id'],
): Promise<DbTransactionAttachment | null> {
  return db.first<DbTransactionAttachment>(
    'SELECT * FROM transaction_attachments WHERE id = ? AND tombstone = 0',
    [id],
  );
}

// Attachments belong to non-child transactions: a split child's attachments
// go on its parent. Returns null if the transaction (or the child's parent)
// doesn't exist or is deleted.
async function resolveOwnerTransactionId(
  transactionId: string,
): Promise<string | null> {
  type Row = Pick<DbTransaction, 'id' | 'isChild' | 'parent_id' | 'tombstone'>;
  const query =
    'SELECT id, isChild, parent_id, tombstone FROM transactions WHERE id = ?';

  const transaction = await db.first<Row>(query, [transactionId]);
  if (transaction == null || transaction.tombstone) {
    return null;
  }
  if (!transaction.isChild) {
    return transaction.id;
  }
  if (transaction.parent_id == null) {
    return null;
  }

  const parent = await db.first<Row>(query, [transaction.parent_id]);
  if (parent == null || parent.tombstone) {
    return null;
  }
  return parent.id;
}

function fromDbRow(row: DbTransactionAttachment): TransactionAttachmentEntity {
  return {
    id: row.id,
    transaction_id: row.transaction_id,
    file_name: row.file_name,
    // This app only writes validated types, but an imported budget could hold
    // anything; `attachment-read` reports the type found in the file instead
    mime_type: row.mime_type as AttachmentMimeType,
    size: row.size,
    storage: isServerRow(row) ? 'server' : 'local',
    created_at: row.created_at,
    deleted_at: row.deleted_at,
    tombstone: row.tombstone === 1,
  };
}

function notifyChanged() {
  connection.send('sync-event', {
    type: 'applied',
    tables: ['transaction_attachments'],
  });
}

function reportError(message: string, error: unknown) {
  logger.error(message, error);
  if (error instanceof Error) {
    captureException(error);
  }
}

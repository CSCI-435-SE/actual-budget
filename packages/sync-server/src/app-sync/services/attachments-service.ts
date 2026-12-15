import { getAccountDb } from '#account-db';
import type { FileId } from '#util/paths';

// Rows of the account db's `attachments` and `attachment_refs` tables
// (#180). See the attachments migration for what each table holds.

export type AttachmentRow = {
  file_id: string;
  id: string;
  size: number;
  mime_type: string;
  uploaded_at: number;
};

export function getAttachment(
  fileId: FileId,
  attachmentId: string,
): AttachmentRow | null {
  return getAccountDb().first(
    'SELECT * FROM attachments WHERE file_id = ? AND id = ?',
    [fileId, attachmentId],
  );
}

// Uploading an id again (a client retry) replaces its row
export function saveAttachment(row: AttachmentRow): void {
  getAccountDb().mutate(
    `INSERT INTO attachments (file_id, id, size, mime_type, uploaded_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (file_id, id) DO UPDATE SET
         size = excluded.size,
         mime_type = excluded.mime_type,
         uploaded_at = excluded.uploaded_at`,
    [row.file_id, row.id, row.size, row.mime_type, row.uploaded_at],
  );
}

export function deleteAttachment(fileId: FileId, attachmentId: string): void {
  getAccountDb().mutate(
    'DELETE FROM attachments WHERE file_id = ? AND id = ?',
    [fileId, attachmentId],
  );
}

// Whether a synced row the server has received still points at the file
export function isAttachmentReferenced(
  fileId: FileId,
  attachmentId: string,
): boolean {
  const row = getAccountDb().first(
    `SELECT 1 FROM attachment_refs
       WHERE file_id = ? AND attachment_id = ?
         AND storage = 'server' AND COALESCE(tombstone, 0) = 0`,
    [fileId, attachmentId],
  );
  return row != null;
}

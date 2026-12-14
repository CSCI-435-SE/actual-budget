import { getAccountDb } from '../src/account-db';

// Attachment files stored on the server (#180).
//
// `attachments` lists the files on disk, at
// <userFiles>/attachments/<file_id>/<id>. Attachment ids are made by the
// client, so they are only unique within one budget file.
//
// `attachment_refs` records what the `transaction_attachments` rows the
// server has received through /sync say about each attachment. Each value
// keeps the timestamp of the sync message that set it, so a late message
// can't overwrite a newer one. A row points at its file while
// `storage = 'server'` and `tombstone = 0`; cleanup removes a file once no
// row points at it and the grace period has passed.
export const up = async function (): Promise<void> {
  const accountDb = getAccountDb();

  accountDb.exec(`
    CREATE TABLE IF NOT EXISTS attachments
      (file_id TEXT NOT NULL,
       id TEXT NOT NULL,
       size INTEGER NOT NULL,
       mime_type TEXT NOT NULL,
       uploaded_at INTEGER NOT NULL,
       PRIMARY KEY (file_id, id));

    CREATE TABLE IF NOT EXISTS attachment_refs
      (file_id TEXT NOT NULL,
       attachment_id TEXT NOT NULL,
       storage TEXT,
       storage_ts TEXT,
       tombstone INTEGER,
       tombstone_ts TEXT,
       last_referenced_at INTEGER,
       PRIMARY KEY (file_id, attachment_id));
  `);
};

export const down = async function (): Promise<void> {
  const accountDb = getAccountDb();

  accountDb.exec(`
    DROP TABLE IF EXISTS attachment_refs;
    DROP TABLE IF EXISTS attachments;
  `);
};

import type { TransactionEntity } from './transaction';

export type AttachmentMimeType =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'application/pdf';

// Where the attachment's file is stored: on this device ('local', #154) or
// on the budget's sync server ('server', #180). Server rows sync between
// devices; local rows stay on this device.
export type AttachmentStorage = 'local' | 'server';

// For a local attachment in a budget that stores attachments on the server:
// 'pending' until it has been uploaded, 'failed' once uploading has failed
// too many times and stopped retrying on its own
export type AttachmentUploadState = 'pending' | 'failed';

export type TransactionAttachmentEntity = {
  id: string;
  // Always a non-child transaction: attachments on a split belong to the parent
  transaction_id: TransactionEntity['id'];
  file_name: string;
  mime_type: AttachmentMimeType;
  // Bytes
  size: number;
  storage: AttachmentStorage;
  // Milliseconds since the epoch
  created_at: number;
  // Milliseconds since the epoch when the attachment was removed; null while
  // it is live. Cleanup deletes the file once this is past the grace period.
  deleted_at?: number | null;
  tombstone?: boolean;
  // Not stored: added by `attachment-list` (see AttachmentUploadState)
  upload_state?: AttachmentUploadState;
};

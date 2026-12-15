import fs from 'node:fs/promises';

import { getAttachmentsDirForFile, getPathForAttachment } from '#util/paths';
import type { FileId } from '#util/paths';

// Attachment files on disk (#180), one folder per budget file:
// <userFiles>/attachments/<fileId>/<attachmentId>. The rows describing them
// live in the account db's `attachments` table.

export const TEMP_SUFFIX = '.tmp';

// Writes to a temporary path first and renames it into place, so a file at
// the final path is always complete. If anything fails, the temporary file
// is removed and the error is rethrown. Writing an id again replaces its
// file, so a client retry after a timeout is safe.
export async function writeAttachmentFile(
  fileId: FileId,
  attachmentId: string,
  data: Uint8Array,
): Promise<void> {
  const finalPath = getPathForAttachment(fileId, attachmentId);
  const tempPath = finalPath + TEMP_SUFFIX;

  await fs.mkdir(getAttachmentsDirForFile(fileId), { recursive: true });

  try {
    await fs.writeFile(tempPath, data);
    await fs.rename(tempPath, finalPath);
  } catch (error) {
    await fs.rm(tempPath, { force: true });
    throw error;
  }
}

// The file's contents, or null if it isn't on disk
export async function readAttachmentFile(
  fileId: FileId,
  attachmentId: string,
): Promise<Buffer | null> {
  try {
    return await fs.readFile(getPathForAttachment(fileId, attachmentId));
  } catch (error) {
    if (isNotFound(error)) {
      return null;
    }
    throw error;
  }
}

// Removing a file that isn't there is not an error, so cleanup can run again
export async function removeAttachmentFile(
  fileId: FileId,
  attachmentId: string,
): Promise<void> {
  await fs.rm(getPathForAttachment(fileId, attachmentId), { force: true });
}

// Removes every attachment file of a budget file
export async function removeAttachmentsForFile(fileId: FileId): Promise<void> {
  await fs.rm(getAttachmentsDirForFile(fileId), {
    recursive: true,
    force: true,
  });
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

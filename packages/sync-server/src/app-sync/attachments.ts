import express from 'express';
import type { NextFunction, Request, Response } from 'express';

import { getAccountDb } from '#account-db';
import {
  ATTACHMENT_MAX_SIZE,
  validateAttachment,
} from '#app-sync/attachment-validation';
import { FileNotFound } from '#app-sync/errors';
import { requireFileAccess } from '#app-sync/file-access';
import { withAttachmentLock } from '#app-sync/services/attachment-locks';
import {
  readAttachmentFile,
  removeAttachmentFile,
  writeAttachmentFile,
} from '#app-sync/services/attachment-storage';
import {
  deleteAttachment,
  getAttachment,
  isAttachmentReferenced,
  saveAttachment,
} from '#app-sync/services/attachments-service';
import { FilesService } from '#app-sync/services/files-service';
import type { File } from '#app-sync/services/files-service';
import { isValidAttachmentId, isValidFileId } from '#util/paths';
import type { FileId } from '#util/paths';

// Attachment files stored on the sync server (#180), mounted at
// /sync/attachments behind the sync app's session check. Every request
// names the budget file and the attachment in the X-ACTUAL-FILE-ID and
// X-ACTUAL-ATTACHMENT-ID headers, and needs access to that budget file.
// Attachment ids are scoped by budget file, so another budget's id is
// simply not found.
//
// Removing an attachment from a transaction doesn't use /delete: that goes
// through a synced tombstone, and cleanup removes the file later. /delete
// is for files no synced row points at, such as an upload whose row the
// client failed to save.

export const ATTACHMENT_CONTENT_TYPE = 'application/actual-attachment';

export const attachmentsRouter = express.Router();

attachmentsRouter.post(
  '/upload',
  express.raw({ type: ATTACHMENT_CONTENT_TYPE, limit: ATTACHMENT_MAX_SIZE }),
  async (req, res) => {
    const target = resolveTarget(req, res);
    if (!target) {
      return;
    }

    // Server storage is off for end-to-end encrypted budgets: the server
    // would hold their files unencrypted
    if (target.file.encryptKeyId) {
      sendError(res, 400, 'encrypted-file-not-supported');
      return;
    }

    if (!Buffer.isBuffer(req.body)) {
      sendError(res, 400, 'invalid-body');
      return;
    }
    const data = new Uint8Array(req.body);

    const validation = validateAttachment(data);
    if ('reason' in validation) {
      sendError(
        res,
        validation.reason === 'too-large' ? 413 : 400,
        validation.reason,
      );
      return;
    }

    // Under the attachment's lock, so a retry of the same upload or a
    // cleanup run can't overlap the write and the row
    const saved = await withAttachmentLock(
      target.fileId,
      target.attachmentId,
      async () => {
        try {
          await writeAttachmentFile(target.fileId, target.attachmentId, data);
        } catch (error) {
          console.log('Error writing attachment', error);
          return false;
        }
        saveAttachment({
          file_id: target.fileId,
          id: target.attachmentId,
          size: data.byteLength,
          mime_type: validation.mimeType,
          uploaded_at: Date.now(),
        });
        return true;
      },
    );
    if (!saved) {
      sendError(res, 500, 'internal-error');
      return;
    }

    res.send({
      status: 'ok',
      data: {
        id: target.attachmentId,
        size: data.byteLength,
        mimeType: validation.mimeType,
      },
    });
  },
);

attachmentsRouter.get('/download', async (req, res) => {
  const target = resolveTarget(req, res);
  if (!target) {
    return;
  }

  const row = getAttachment(target.fileId, target.attachmentId);
  const data =
    row && (await readAttachmentFile(target.fileId, target.attachmentId));
  if (!row || !data) {
    sendError(res, 404, 'attachment-not-found');
    return;
  }

  // Always a download, never rendered by the browser as a page, and not
  // cached: devices keep no copy of a downloaded file
  res.setHeader('Content-Type', row.mime_type);
  res.setHeader('Content-Disposition', `attachment; filename="${row.id}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.send(data);
});

attachmentsRouter.post('/delete', async (req, res) => {
  const target = resolveTarget(req, res);
  if (!target) {
    return;
  }

  const deleted = await withAttachmentLock(
    target.fileId,
    target.attachmentId,
    async () => {
      if (isAttachmentReferenced(target.fileId, target.attachmentId)) {
        return false;
      }
      // The row goes first, so no row is ever left pointing at a removed
      // file. Deleting something already gone succeeds, so a client can
      // retry.
      deleteAttachment(target.fileId, target.attachmentId);
      await removeAttachmentFile(target.fileId, target.attachmentId);
      return true;
    },
  );
  if (!deleted) {
    sendError(res, 409, 'attachment-referenced');
    return;
  }

  res.send({ status: 'ok' });
});

// A body over the size limit is rejected by express.raw before the handler
attachmentsRouter.use(
  (error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (isTooLargeError(error) && !res.headersSent) {
      sendError(res, 413, 'too-large');
      return;
    }
    next(error);
  },
);

type Target = { file: File; fileId: FileId; attachmentId: string };

// Reads the budget file and attachment ids from the headers and checks the
// user may access that budget file. Sends the error response and returns
// null if not.
function resolveTarget(req: Request, res: Response): Target | null {
  const fileId = req.headers['x-actual-file-id'];
  const attachmentId = req.headers['x-actual-attachment-id'];

  if (typeof fileId !== 'string' || !isValidFileId(fileId)) {
    sendError(res, 400, 'invalid-file-id');
    return null;
  }
  if (typeof attachmentId !== 'string' || !isValidAttachmentId(attachmentId)) {
    sendError(res, 400, 'invalid-attachment-id');
    return null;
  }

  // A deleted budget file is not found either
  let file: File;
  try {
    file = new FilesService(getAccountDb()).get(fileId);
  } catch (error) {
    if (error instanceof FileNotFound) {
      sendError(res, 404, 'file-not-found');
      return null;
    }
    throw error;
  }

  const accessError = requireFileAccess(file, res.locals.user_id);
  if (accessError) {
    sendError(res, 403, accessError);
    return null;
  }

  return { file, fileId, attachmentId };
}

function sendError(res: Response, status: number, reason: string) {
  res.status(status).send({ status: 'error', reason });
}

function isTooLargeError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error != null &&
    'type' in error &&
    error.type === 'entity.too.large'
  );
}

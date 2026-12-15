import * as asyncStorage from '#platform/server/asyncStorage';
import { fetch } from '#platform/server/fetch';
import { logger } from '#platform/server/log';
import { PostError } from '#server/errors';
import { getServerErrorReason, postBinary } from '#server/post';
import * as prefs from '#server/prefs';
import { getServer } from '#server/server-config';
import type {
  AttachmentMimeType,
  TransactionAttachmentEntity,
} from '#types/models';

// Talks to the sync server's attachment endpoints (#180):
// /sync/attachments/upload, /download and /delete. Each request names the
// budget's file on the server and the attachment in headers. Failures come
// back as `{ error: { reason } }`, never as exceptions.

export type AttachmentStorageMode = 'local' | 'server';

export type AttachmentStorageInfo =
  | { mode: 'server' }
  | { mode: 'local'; reason: 'no-server' | 'not-uploaded' | 'encrypted' };

// Where new attachments of the open budget are stored, and for 'local' why.
// A budget stores them on the server once it has a sync server and has been
// uploaded to it, unless it is end-to-end encrypted: the server would hold
// those files unencrypted. This only decides where new attachments go;
// opening one follows its own row's `storage`.
export function getAttachmentStorageInfo(): AttachmentStorageInfo {
  const budgetPrefs = prefs.getPrefs();
  if (getServer() == null) {
    return { mode: 'local', reason: 'no-server' };
  }
  if (!budgetPrefs?.cloudFileId) {
    return { mode: 'local', reason: 'not-uploaded' };
  }
  if (budgetPrefs.encryptKeyId) {
    return { mode: 'local', reason: 'encrypted' };
  }
  return { mode: 'server' };
}

export function getAttachmentStorageMode(): AttachmentStorageMode {
  return getAttachmentStorageInfo().mode;
}

export type AttachmentServerError = {
  reason:
    | 'no-server' // no sync server, or the budget isn't on it
    | 'offline' // the server can't be reached
    | 'unauthorized' // not signed in, or the session expired
    | 'forbidden' // the user can't access this budget
    | 'not-found'
    | 'empty'
    | 'too-large'
    | 'unsupported-type'
    | 'encrypted-budget'
    | 'referenced' // a synced row still points at the file
    | 'server-error';
};

export type AttachmentServerResult<T> =
  | { data: T }
  | { error: AttachmentServerError };

const CONTENT_TYPE = 'application/actual-attachment';

type ServerContext = {
  syncServer: string;
  headers: Record<string, string>;
};

export async function uploadAttachmentToServer(
  attachmentId: TransactionAttachmentEntity['id'],
  data: Uint8Array,
): Promise<
  AttachmentServerResult<{ size: number; mimeType: AttachmentMimeType }>
> {
  const context = await getServerContext(attachmentId);
  if ('error' in context) {
    return context;
  }

  try {
    const response = await postBinary(
      context.syncServer + '/attachments/upload',
      data,
      { ...context.headers, 'Content-Type': CONTENT_TYPE },
    );
    const json = JSON.parse(response.toString());
    return { data: { size: json.data.size, mimeType: json.data.mimeType } };
  } catch (error) {
    return { error: toServerError(error) };
  }
}

export async function downloadAttachmentFromServer(
  attachmentId: TransactionAttachmentEntity['id'],
): Promise<AttachmentServerResult<Uint8Array>> {
  const context = await getServerContext(attachmentId);
  if ('error' in context) {
    return context;
  }

  let response: Response;
  try {
    response = await fetch(context.syncServer + '/attachments/download', {
      method: 'GET',
      headers: context.headers,
    });
  } catch (error) {
    logger.log('Attachment download failed', error);
    return { error: { reason: 'offline' } };
  }

  if (response.status !== 200) {
    return { error: await readErrorResponse(response) };
  }

  try {
    return { data: new Uint8Array(await response.arrayBuffer()) };
  } catch (error) {
    // The connection dropped while the file was arriving
    logger.log('Attachment download interrupted', error);
    return { error: { reason: 'offline' } };
  }
}

// Only for a file no synced row points at, such as an upload whose row
// couldn't be saved. Removing an attachment otherwise goes through its
// synced row, and the server cleans up the file later.
export async function deleteAttachmentFromServer(
  attachmentId: TransactionAttachmentEntity['id'],
): Promise<AttachmentServerResult<null>> {
  const context = await getServerContext(attachmentId);
  if ('error' in context) {
    return context;
  }

  try {
    await postBinary(
      context.syncServer + '/attachments/delete',
      new Uint8Array(0),
      { ...context.headers, 'Content-Type': CONTENT_TYPE },
    );
    return { data: null };
  } catch (error) {
    return { error: toServerError(error) };
  }
}

// Whether the sync server answers at all, using the same `/info` check as
// `get-server-version`
export async function isServerReachable(): Promise<boolean> {
  const server = getServer();
  if (server == null) {
    return false;
  }
  try {
    const response = await fetch(server.BASE_SERVER + '/info', {
      method: 'GET',
    });
    return response.status === 200;
  } catch (error) {
    logger.log('Sync server is unreachable', error);
    return false;
  }
}

async function getServerContext(
  attachmentId: string,
): Promise<ServerContext | { error: AttachmentServerError }> {
  const server = getServer();
  const cloudFileId = prefs.getPrefs()?.cloudFileId;
  if (server == null || !cloudFileId) {
    return { error: { reason: 'no-server' } };
  }

  const token = await asyncStorage.getItem('user-token');
  if (!token) {
    return { error: { reason: 'unauthorized' } };
  }

  return {
    syncServer: server.SYNC_SERVER,
    headers: {
      'X-ACTUAL-TOKEN': token,
      'X-ACTUAL-FILE-ID': cloudFileId,
      'X-ACTUAL-ATTACHMENT-ID': attachmentId,
    },
  };
}

function toServerError(error: unknown): AttachmentServerError {
  if (error instanceof PostError) {
    return { reason: mapServerReason(error.reason) };
  }
  logger.log('Unexpected attachment server error', error);
  return { reason: 'server-error' };
}

async function readErrorResponse(
  response: Response,
): Promise<AttachmentServerError> {
  // A tunnel in front of the server (e.g. ngrok) answers for it when the
  // server is down, which means the server can't be reached
  if (response.headers.has('ngrok-error-code')) {
    return { reason: 'offline' };
  }
  try {
    const json = JSON.parse(await response.text());
    return { reason: mapServerReason(getServerErrorReason(json)) };
  } catch {
    return { reason: 'server-error' };
  }
}

// Turns the server's reason (or `postBinary`'s) into one the app handles
function mapServerReason(reason: string): AttachmentServerError['reason'] {
  switch (reason) {
    case 'network-failure':
      return 'offline';
    case 'unauthorized':
    case 'token-expired':
      return 'unauthorized';
    case 'file-access-not-allowed':
      return 'forbidden';
    case 'file-not-found':
    case 'attachment-not-found':
      return 'not-found';
    case 'empty':
    case 'too-large':
    case 'unsupported-type':
      return reason;
    case 'encrypted-file-not-supported':
      return 'encrypted-budget';
    case 'attachment-referenced':
      return 'referenced';
    default:
      return 'server-error';
  }
}

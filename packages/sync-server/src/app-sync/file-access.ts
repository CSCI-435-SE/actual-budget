import { isAdmin } from '#account-db';
import type { File } from '#app-sync/services/files-service';
import * as UserService from '#services/user-service';

// Who may use a budget file: its owner and server admins, plus (for
// `requireFileAccess`) users it has been shared with. Each returns null when
// access is allowed, or the error to send.

export function requireFileOwner(file: File, userId: string) {
  const isOwner = file.owner === userId;
  const isServerAdmin = isAdmin(userId);
  if (isOwner || isServerAdmin) {
    return null;
  }
  return 'file-access-not-allowed';
}

export function requireFileAccess(file: File, userId: string) {
  if (requireFileOwner(file, userId) === null) {
    return null;
  }
  if (UserService.countUserAccess(file.id, userId) > 0) {
    return null;
  }
  return 'file-access-not-allowed';
}

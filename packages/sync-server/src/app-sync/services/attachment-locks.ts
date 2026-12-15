import type { FileId } from '#util/paths';

// One lock per attachment (#180), so uploading, deleting and cleaning up
// the same attachment never overlap: two uploads of one id (a client
// retrying after a timeout) can't interleave their writes, and cleanup
// can't remove a file that an upload is replacing. Operations on different
// attachments still run in parallel.
//
// The locks are in memory, which covers the one sync-server process that
// owns the data folder. A lock is removed once nothing holds or waits for
// it.

const locks = new Map<string, Promise<void>>();

export async function withAttachmentLock<T>(
  fileId: FileId,
  attachmentId: string,
  operation: () => Promise<T>,
): Promise<T> {
  const key = `${fileId}/${attachmentId}`;
  const previous = locks.get(key) ?? Promise.resolve();

  const lock: { release?: () => void } = {};
  const done = new Promise<void>(resolve => {
    lock.release = resolve;
  });
  // Each lock only ever resolves, so a failed operation can't block the
  // ones queued behind it
  const tail = previous.then(() => done);
  locks.set(key, tail);

  await previous;
  try {
    return await operation();
  } finally {
    lock.release?.();
    if (locks.get(key) === tail) {
      locks.delete(key);
    }
  }
}

// For tests: how many attachments have a lock held or waited for
export function countAttachmentLocks(): number {
  return locks.size;
}

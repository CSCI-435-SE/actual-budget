import {
  countAttachmentLocks,
  withAttachmentLock,
} from '#app-sync/services/attachment-locks';
import type { FileId } from '#util/paths';

const FILE_ID = 'locks-test-file' as FileId;
const OTHER_FILE_ID = 'locks-test-other' as FileId;

// A promise the test resolves by hand
function deferred() {
  const handle: { resolve?: () => void } = {};
  const promise = new Promise<void>(r => {
    handle.resolve = r;
  });
  return { promise, resolve: () => handle.resolve?.() };
}

describe('withAttachmentLock', () => {
  it('runs operations on the same attachment one at a time, in order', async () => {
    const events: string[] = [];
    const gate = deferred();

    const first = withAttachmentLock(FILE_ID, 'a1', async () => {
      events.push('first start');
      await gate.promise;
      events.push('first end');
    });
    const second = withAttachmentLock(FILE_ID, 'a1', async () => {
      events.push('second');
    });

    await Promise.resolve();
    expect(events).toEqual(['first start']);

    gate.resolve();
    await Promise.all([first, second]);
    expect(events).toEqual(['first start', 'first end', 'second']);
  });

  it('runs operations on different attachments in parallel', async () => {
    const gate = deferred();
    const events: string[] = [];

    const held = withAttachmentLock(FILE_ID, 'a1', () => gate.promise);
    await withAttachmentLock(FILE_ID, 'a2', async () => {
      events.push('other attachment');
    });
    await withAttachmentLock(OTHER_FILE_ID, 'a1', async () => {
      events.push('same id, other budget file');
    });

    expect(events).toEqual(['other attachment', 'same id, other budget file']);
    gate.resolve();
    await held;
  });

  it('returns the operation result', async () => {
    await expect(
      withAttachmentLock(FILE_ID, 'a1', async () => 42),
    ).resolves.toBe(42);
  });

  it('releases the lock when an operation fails', async () => {
    await expect(
      withAttachmentLock(FILE_ID, 'a1', async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    await expect(
      withAttachmentLock(FILE_ID, 'a1', async () => 'next'),
    ).resolves.toBe('next');
  });

  it('removes locks nothing holds or waits for', async () => {
    const gate = deferred();
    const first = withAttachmentLock(FILE_ID, 'a1', () => gate.promise);
    const second = withAttachmentLock(FILE_ID, 'a1', async () => undefined);

    expect(countAttachmentLocks()).toBe(1);

    gate.resolve();
    await Promise.all([first, second]);
    expect(countAttachmentLocks()).toBe(0);
  });
});

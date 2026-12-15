import crypto from 'node:crypto';
import fs from 'node:fs/promises';

import { getAccountDb } from '#account-db';
import {
  ATTACHMENT_GRACE_MS,
  cleanUpAttachments,
} from '#app-sync/attachment-cleanup';
import { withAttachmentLock } from '#app-sync/services/attachment-locks';
import {
  readAttachmentFile,
  removeAttachmentsForFile,
  TEMP_SUFFIX,
  writeAttachmentFile,
} from '#app-sync/services/attachment-storage';
import { getAttachment } from '#app-sync/services/attachments-service';
import {
  getAttachmentsDirForFile,
  getPathForAttachment,
  isValidFileId,
} from '#util/paths';
import type { FileId } from '#util/paths';

const DAY = 24 * 60 * 60 * 1000;
const UPLOADED_AT = Date.UTC(2026, 0, 1);
const AFTER_GRACE = UPLOADED_AT + ATTACHMENT_GRACE_MS + 1;
const WITHIN_GRACE = UPLOADED_AT + ATTACHMENT_GRACE_MS - DAY;

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const createdFiles: FileId[] = [];

function createFile({ deleted = 0 }: { deleted?: number } = {}): FileId {
  const id = crypto.randomBytes(16).toString('hex');
  if (!isValidFileId(id)) {
    throw new Error('Generated fileId is invalid');
  }
  getAccountDb().mutate(
    'INSERT INTO files (id, name, owner, deleted) VALUES (?, ?, ?, ?)',
    [id, 'budget', 'genericAdmin', deleted],
  );
  createdFiles.push(id);
  return id;
}

async function addAttachment(
  fileId: FileId,
  id: string,
  uploadedAt = UPLOADED_AT,
) {
  await writeAttachmentFile(fileId, id, PNG);
  getAccountDb().mutate(
    'INSERT INTO attachments (file_id, id, size, mime_type, uploaded_at) VALUES (?, ?, ?, ?, ?)',
    [fileId, id, PNG.byteLength, 'image/png', uploadedAt],
  );
}

function setRef(
  fileId: FileId,
  id: string,
  {
    storage = 'server',
    tombstone = 0,
    lastReferencedAt = UPLOADED_AT,
  }: { storage?: string; tombstone?: number; lastReferencedAt?: number } = {},
) {
  getAccountDb().mutate(
    'INSERT INTO attachment_refs (file_id, attachment_id, storage, tombstone, last_referenced_at) VALUES (?, ?, ?, ?, ?)',
    [fileId, id, storage, tombstone, lastReferencedAt],
  );
}

function getRef(fileId: FileId, id: string) {
  return getAccountDb().first(
    'SELECT * FROM attachment_refs WHERE file_id = ? AND attachment_id = ?',
    [fileId, id],
  );
}

async function exists(path: string) {
  return fs.stat(path).then(
    () => true,
    () => false,
  );
}

// A file on disk that last changed at `time`
async function writeDiskFile(fileId: FileId, name: string, time: number) {
  await fs.mkdir(getAttachmentsDirForFile(fileId), { recursive: true });
  const path = `${getAttachmentsDirForFile(fileId)}/${name}`;
  await fs.writeFile(path, PNG);
  await fs.utimes(path, new Date(time), new Date(time));
  return path;
}

afterAll(async () => {
  const db = getAccountDb();
  for (const fileId of createdFiles) {
    db.mutate('DELETE FROM attachments WHERE file_id = ?', [fileId]);
    db.mutate('DELETE FROM attachment_refs WHERE file_id = ?', [fileId]);
    db.mutate('DELETE FROM files WHERE id = ?', [fileId]);
  }
  // In parallel: removing the folders one by one can be slow
  await Promise.all(
    createdFiles.map(fileId => removeAttachmentsForFile(fileId)),
  );
}, 60_000);

describe('attachment cleanup: unreferenced files', () => {
  it('removes a file no row ever pointed at once the grace period has passed', async () => {
    const fileId = createFile();
    await addAttachment(fileId, 'a1');

    await cleanUpAttachments(AFTER_GRACE);

    expect(getAttachment(fileId, 'a1')).toBeNull();
    expect(await readAttachmentFile(fileId, 'a1')).toBeNull();
  });

  it('keeps it during the grace period', async () => {
    const fileId = createFile();
    await addAttachment(fileId, 'a1');

    await cleanUpAttachments(WITHIN_GRACE);

    expect(getAttachment(fileId, 'a1')).not.toBeNull();
    expect(await readAttachmentFile(fileId, 'a1')).not.toBeNull();
  });

  it('never removes a file a row still points at', async () => {
    const fileId = createFile();
    await addAttachment(fileId, 'a1');
    setRef(fileId, 'a1');

    await cleanUpAttachments(UPLOADED_AT + 10 * ATTACHMENT_GRACE_MS);

    expect(getAttachment(fileId, 'a1')).not.toBeNull();
    expect(await readAttachmentFile(fileId, 'a1')).not.toBeNull();
    expect(getRef(fileId, 'a1')).not.toBeNull();
  });

  it('counts the grace period from when the row stopped pointing at it', async () => {
    const fileId = createFile();
    await addAttachment(fileId, 'a1');
    const removedAt = UPLOADED_AT + 100 * DAY;
    setRef(fileId, 'a1', { tombstone: 1, lastReferencedAt: removedAt });

    await cleanUpAttachments(removedAt + ATTACHMENT_GRACE_MS - DAY);
    expect(getAttachment(fileId, 'a1')).not.toBeNull();

    await cleanUpAttachments(removedAt + ATTACHMENT_GRACE_MS + 1);
    expect(getAttachment(fileId, 'a1')).toBeNull();
    expect(await readAttachmentFile(fileId, 'a1')).toBeNull();
    expect(getRef(fileId, 'a1')).toBeNull();
  });

  it('counts a row stored on the device as not pointing at the file', async () => {
    const fileId = createFile();
    await addAttachment(fileId, 'a1');
    setRef(fileId, 'a1', { storage: 'local' });

    await cleanUpAttachments(AFTER_GRACE);

    expect(getAttachment(fileId, 'a1')).toBeNull();
  });

  it('keeps a file uploaded again recently', async () => {
    const fileId = createFile();
    await addAttachment(fileId, 'a1', AFTER_GRACE - DAY);

    await cleanUpAttachments(AFTER_GRACE);

    expect(getAttachment(fileId, 'a1')).not.toBeNull();
  });
});

describe('attachment cleanup: references', () => {
  it('removes a reference that points at nothing and has no file', async () => {
    const fileId = createFile();
    setRef(fileId, 'local-only', { storage: 'local' });

    await cleanUpAttachments(AFTER_GRACE);

    expect(getRef(fileId, 'local-only')).toBeNull();
  });

  it('keeps a reference that points at a missing file', async () => {
    const fileId = createFile();
    setRef(fileId, 'missing');

    await cleanUpAttachments(AFTER_GRACE);

    expect(getRef(fileId, 'missing')).not.toBeNull();
  });

  it('keeps a recently released reference during the grace period', async () => {
    const fileId = createFile();
    setRef(fileId, 'a1', { tombstone: 1, lastReferencedAt: AFTER_GRACE - DAY });

    await cleanUpAttachments(AFTER_GRACE);

    expect(getRef(fileId, 'a1')).not.toBeNull();
  });
});

describe('attachment cleanup: deleted budget files', () => {
  it('removes every attachment of a deleted budget file', async () => {
    const fileId = createFile();
    await addAttachment(fileId, 'a1', AFTER_GRACE);
    await addAttachment(fileId, 'a2', AFTER_GRACE);
    setRef(fileId, 'a1');
    getAccountDb().mutate('UPDATE files SET deleted = 1 WHERE id = ?', [
      fileId,
    ]);

    const result = await cleanUpAttachments(AFTER_GRACE);

    expect(result.deletedBudgetFiles).toBeGreaterThanOrEqual(1);
    expect(getAttachment(fileId, 'a1')).toBeNull();
    expect(getAttachment(fileId, 'a2')).toBeNull();
    expect(getRef(fileId, 'a1')).toBeNull();
    expect(await exists(getAttachmentsDirForFile(fileId))).toBe(false);
  });

  it('removes a leftover folder of a deleted budget file', async () => {
    const fileId = createFile({ deleted: 1 });
    await writeAttachmentFile(fileId, 'a1', PNG);

    await cleanUpAttachments(AFTER_GRACE);

    expect(await exists(getAttachmentsDirForFile(fileId))).toBe(false);
  });

  it('leaves other budget files alone', async () => {
    const deletedId = createFile({ deleted: 1 });
    const liveId = createFile();
    await addAttachment(liveId, 'a1', AFTER_GRACE);
    setRef(deletedId, 'a1');

    await cleanUpAttachments(AFTER_GRACE);

    expect(getAttachment(liveId, 'a1')).not.toBeNull();
    expect(await readAttachmentFile(liveId, 'a1')).not.toBeNull();
  });
});

describe('attachment cleanup: files on disk with no row', () => {
  it('removes old files with no row and old temporary files', async () => {
    const fileId = createFile();
    const orphan = await writeDiskFile(fileId, 'orphan', UPLOADED_AT);
    const temp = await writeDiskFile(fileId, `a1${TEMP_SUFFIX}`, UPLOADED_AT);

    const result = await cleanUpAttachments(AFTER_GRACE);

    expect(result.removedOrphanFiles).toBeGreaterThanOrEqual(2);
    expect(await exists(orphan)).toBe(false);
    expect(await exists(temp)).toBe(false);
  });

  it('keeps recent files with no row, such as an upload in progress', async () => {
    const fileId = createFile();
    const recent = await writeDiskFile(
      fileId,
      'in-progress',
      AFTER_GRACE - DAY,
    );
    const temp = await writeDiskFile(
      fileId,
      `a1${TEMP_SUFFIX}`,
      AFTER_GRACE - DAY,
    );

    await cleanUpAttachments(AFTER_GRACE);

    expect(await exists(recent)).toBe(true);
    expect(await exists(temp)).toBe(true);
  });

  it('keeps an old file that still has a row', async () => {
    const fileId = createFile();
    await addAttachment(fileId, 'a1');
    setRef(fileId, 'a1');
    const path = getPathForAttachment(fileId, 'a1');
    await fs.utimes(path, new Date(UPLOADED_AT), new Date(UPLOADED_AT));

    await cleanUpAttachments(AFTER_GRACE);

    expect(await exists(path)).toBe(true);
  });

  it('removes a file whose row an earlier, interrupted run already removed', async () => {
    const fileId = createFile();
    await addAttachment(fileId, 'a1');
    // As if a run removed the row and then stopped before the file
    getAccountDb().mutate('DELETE FROM attachments WHERE file_id = ?', [
      fileId,
    ]);
    const path = getPathForAttachment(fileId, 'a1');
    await fs.utimes(path, new Date(UPLOADED_AT), new Date(UPLOADED_AT));

    await cleanUpAttachments(AFTER_GRACE);

    expect(await exists(path)).toBe(false);
  });
});

describe('attachment cleanup: uploads during a run', () => {
  const NEW_PDF = new TextEncoder().encode('%PDF-1.7 new');

  // Holds the attachment's lock, as an upload does, until `release` is
  // called; cleanup started meanwhile has to wait for it
  function holdLock(fileId: FileId, id: string, upload: () => Promise<void>) {
    const handle: { release?: () => void } = {};
    const gate = new Promise<void>(resolve => {
      handle.release = resolve;
    });
    const release = () => handle.release?.();
    const done = withAttachmentLock(fileId, id, async () => {
      await gate;
      await upload();
    });
    return { release, done };
  }

  it('keeps an expired file that an upload replaces while cleanup waits', async () => {
    const fileId = createFile();
    await addAttachment(fileId, 'a1');

    const upload = holdLock(fileId, 'a1', async () => {
      await writeAttachmentFile(fileId, 'a1', NEW_PDF);
      getAccountDb().mutate(
        'UPDATE attachments SET uploaded_at = ? WHERE file_id = ? AND id = ?',
        [AFTER_GRACE, fileId, 'a1'],
      );
    });
    const cleanup = cleanUpAttachments(AFTER_GRACE);
    // Let cleanup reach the attachment and wait on its lock
    await new Promise(resolve => setTimeout(resolve, 200));
    upload.release();
    await Promise.all([upload.done, cleanup]);

    expect(getAttachment(fileId, 'a1')).not.toBeNull();
    expect(await readAttachmentFile(fileId, 'a1')).toEqual(
      Buffer.from(NEW_PDF),
    );
  });

  it('keeps an old file with no row that an upload claims while cleanup waits', async () => {
    const fileId = createFile();
    await writeDiskFile(fileId, 'a1', UPLOADED_AT);

    const upload = holdLock(fileId, 'a1', async () => {
      await addAttachment(fileId, 'a1', AFTER_GRACE);
      const path = getPathForAttachment(fileId, 'a1');
      // An old modified time, so only the row protects it
      await fs.utimes(path, new Date(UPLOADED_AT), new Date(UPLOADED_AT));
    });
    const cleanup = cleanUpAttachments(AFTER_GRACE);
    await new Promise(resolve => setTimeout(resolve, 200));
    upload.release();
    await Promise.all([upload.done, cleanup]);

    expect(getAttachment(fileId, 'a1')).not.toBeNull();
    expect(await readAttachmentFile(fileId, 'a1')).not.toBeNull();
  });
});

describe('attachment cleanup: runs', () => {
  it('can run again safely', async () => {
    const fileId = createFile();
    await addAttachment(fileId, 'a1');
    await addAttachment(fileId, 'kept', AFTER_GRACE);

    await cleanUpAttachments(AFTER_GRACE);
    const second = await cleanUpAttachments(AFTER_GRACE);

    expect(second).toEqual({
      deletedBudgetFiles: 0,
      removedAttachments: 0,
      removedRefs: 0,
      removedOrphanFiles: 0,
    });
    expect(getAttachment(fileId, 'kept')).not.toBeNull();
  });

  it('does not start a second run while one is running', async () => {
    const first = cleanUpAttachments(AFTER_GRACE);
    const second = cleanUpAttachments(AFTER_GRACE);

    expect(second).toBe(first);
    await first;
  });
});

import fs from 'node:fs/promises';
import { join } from 'node:path';

import { getAccountDb } from '#account-db';
import {
  readAttachmentFile,
  removeAttachmentFile,
  removeAttachmentsForFile,
  TEMP_SUFFIX,
  writeAttachmentFile,
} from '#app-sync/services/attachment-storage';
import {
  getAttachmentsDirForFile,
  getAttachmentsRoot,
  getPathForAttachment,
} from '#util/paths';
import type { FileId } from '#util/paths';

const FILE_ID = 'attachment-storage-test-file' as FileId;
const OTHER_FILE_ID = 'attachment-storage-test-other' as FileId;

describe('attachment storage', () => {
  afterEach(async () => {
    await removeAttachmentsForFile(FILE_ID);
    await removeAttachmentsForFile(OTHER_FILE_ID);
  });

  it('writes, reads and removes a file', async () => {
    const data = new Uint8Array([1, 2, 3]);
    await writeAttachmentFile(FILE_ID, 'a1', data);

    const read = await readAttachmentFile(FILE_ID, 'a1');
    expect(read && new Uint8Array(read)).toEqual(data);

    await removeAttachmentFile(FILE_ID, 'a1');
    expect(await readAttachmentFile(FILE_ID, 'a1')).toBeNull();
  });

  it('leaves no temporary file behind after a write', async () => {
    await writeAttachmentFile(FILE_ID, 'a1', new Uint8Array([1]));

    const names = await fs.readdir(getAttachmentsDirForFile(FILE_ID));
    expect(names).toEqual(['a1']);
  });

  it('replaces the file when the same id is written again', async () => {
    await writeAttachmentFile(FILE_ID, 'a1', new Uint8Array([1]));
    await writeAttachmentFile(FILE_ID, 'a1', new Uint8Array([2, 2]));

    const read = await readAttachmentFile(FILE_ID, 'a1');
    expect(read && new Uint8Array(read)).toEqual(new Uint8Array([2, 2]));
  });

  it('removes the temporary file and keeps no file when a write fails', async () => {
    // A directory at the final path makes the rename fail
    await fs.mkdir(getPathForAttachment(FILE_ID, 'a1'), { recursive: true });

    await expect(
      writeAttachmentFile(FILE_ID, 'a1', new Uint8Array([1])),
    ).rejects.toThrow();

    const names = await fs.readdir(getAttachmentsDirForFile(FILE_ID));
    expect(names.some(name => name.endsWith(TEMP_SUFFIX))).toBe(false);
  });

  it('keeps files of different budget files apart', async () => {
    await writeAttachmentFile(FILE_ID, 'a1', new Uint8Array([1]));

    expect(await readAttachmentFile(OTHER_FILE_ID, 'a1')).toBeNull();

    await removeAttachmentsForFile(OTHER_FILE_ID);
    expect(await readAttachmentFile(FILE_ID, 'a1')).not.toBeNull();
  });

  it('removes every file of a budget file', async () => {
    await writeAttachmentFile(FILE_ID, 'a1', new Uint8Array([1]));
    await writeAttachmentFile(FILE_ID, 'a2', new Uint8Array([2]));

    await removeAttachmentsForFile(FILE_ID);

    expect(await readAttachmentFile(FILE_ID, 'a1')).toBeNull();
    expect(await readAttachmentFile(FILE_ID, 'a2')).toBeNull();
  });

  it('treats removing a missing file as done', async () => {
    await expect(removeAttachmentFile(FILE_ID, 'nope')).resolves.toBe(
      undefined,
    );
    await expect(removeAttachmentsForFile(FILE_ID)).resolves.toBe(undefined);
  });

  it('keeps paths inside the attachments folder', () => {
    expect(getPathForAttachment(FILE_ID, 'a1')).toBe(
      join(getAttachmentsRoot(), FILE_ID, 'a1'),
    );
  });

  it.each(['../a1', 'a/b', 'a1.tmp', '', 'a\\b'])(
    'rejects the unsafe attachment id "%s"',
    async id => {
      expect(() => getPathForAttachment(FILE_ID, id)).toThrow(
        'Invalid attachment id',
      );
      await expect(
        writeAttachmentFile(FILE_ID, id, new Uint8Array([1])),
      ).rejects.toThrow('Invalid attachment id');
    },
  );

  it('rejects an unsafe file id', () => {
    expect(() => getAttachmentsDirForFile('../x' as FileId)).toThrow(
      'Invalid file id',
    );
  });
});

describe('attachments migration', () => {
  it('creates the attachments and attachment_refs tables', () => {
    const tables = getAccountDb()
      .all(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('attachments', 'attachment_refs') ORDER BY name",
      )
      .map((row: { name: string }) => row.name);

    expect(tables).toEqual(['attachment_refs', 'attachments']);
  });

  it('scopes attachment ids by budget file', () => {
    const db = getAccountDb();
    const insert =
      'INSERT INTO attachments (file_id, id, size, mime_type, uploaded_at) VALUES (?, ?, ?, ?, ?)';

    db.mutate(insert, [FILE_ID, 'same-id', 1, 'image/png', 0]);
    db.mutate(insert, [OTHER_FILE_ID, 'same-id', 1, 'image/png', 0]);
    expect(() =>
      db.mutate(insert, [FILE_ID, 'same-id', 1, 'image/png', 0]),
    ).toThrow(/UNIQUE/);

    db.mutate('DELETE FROM attachments WHERE id = ?', ['same-id']);
  });
});

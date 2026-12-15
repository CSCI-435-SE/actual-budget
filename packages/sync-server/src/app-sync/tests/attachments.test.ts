import crypto from 'node:crypto';

import request from 'supertest';

import { getAccountDb } from '#account-db';
import { handlers as app } from '#app-sync';
import { ATTACHMENT_CONTENT_TYPE } from '#app-sync/attachments';
import {
  readAttachmentFile,
  removeAttachmentsForFile,
  writeAttachmentFile,
} from '#app-sync/services/attachment-storage';
import { getAttachment } from '#app-sync/services/attachments-service';
import { isValidFileId } from '#util/paths';
import type { FileId } from '#util/paths';

// genericUser (BASIC, token 'valid-token-user') and genericAdmin (ADMIN,
// token 'valid-token') are created by vitest.globalSetup.js
const USER_TOKEN = 'valid-token-user';
const ADMIN_TOKEN = 'valid-token';
const OTHER_USER_ID = 'attachmentsOtherUser';

const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const PDF = Buffer.from('%PDF-1.7\n%test\n');

const createdFiles: FileId[] = [];

function createFile({
  owner = 'genericUser',
  encryptKeyId = null,
  deleted = 0,
}: {
  owner?: string;
  encryptKeyId?: string | null;
  deleted?: number;
} = {}): FileId {
  const id = crypto.randomBytes(16).toString('hex');
  if (!isValidFileId(id)) {
    throw new Error('Generated fileId is invalid');
  }
  getAccountDb().mutate(
    'INSERT INTO files (id, name, owner, encrypt_keyid, deleted) VALUES (?, ?, ?, ?, ?)',
    [id, 'budget', owner, encryptKeyId, deleted],
  );
  createdFiles.push(id);
  return id;
}

function upload(
  fileId: string,
  attachmentId: string,
  body: Buffer,
  token = USER_TOKEN,
) {
  return request(app)
    .post('/attachments/upload')
    .set('x-actual-token', token)
    .set('x-actual-file-id', fileId)
    .set('x-actual-attachment-id', attachmentId)
    .set('Content-Type', ATTACHMENT_CONTENT_TYPE)
    .send(body);
}

function download(fileId: string, attachmentId: string, token = USER_TOKEN) {
  return request(app)
    .get('/attachments/download')
    .set('x-actual-token', token)
    .set('x-actual-file-id', fileId)
    .set('x-actual-attachment-id', attachmentId)
    .responseType('blob');
}

function remove(fileId: string, attachmentId: string, token = USER_TOKEN) {
  return request(app)
    .post('/attachments/delete')
    .set('x-actual-token', token)
    .set('x-actual-file-id', fileId)
    .set('x-actual-attachment-id', attachmentId);
}

function addRef(
  fileId: string,
  attachmentId: string,
  storage: string,
  tombstone: number,
) {
  getAccountDb().mutate(
    'INSERT INTO attachment_refs (file_id, attachment_id, storage, tombstone) VALUES (?, ?, ?, ?)',
    [fileId, attachmentId, storage, tombstone],
  );
}

beforeAll(() => {
  getAccountDb().mutate(
    'INSERT INTO users (id, user_name, display_name, enabled, owner, role) VALUES (?, ?, ?, 1, 0, ?)',
    [OTHER_USER_ID, OTHER_USER_ID, OTHER_USER_ID, 'BASIC'],
  );
});

afterAll(async () => {
  const db = getAccountDb();
  for (const fileId of createdFiles) {
    db.mutate('DELETE FROM attachments WHERE file_id = ?', [fileId]);
    db.mutate('DELETE FROM attachment_refs WHERE file_id = ?', [fileId]);
    db.mutate('DELETE FROM user_access WHERE file_id = ?', [fileId]);
    db.mutate('DELETE FROM files WHERE id = ?', [fileId]);
  }
  // In parallel: removing the folders one by one can be slow
  await Promise.all(
    createdFiles.map(fileId => removeAttachmentsForFile(fileId)),
  );
  db.mutate('DELETE FROM users WHERE id = ?', [OTHER_USER_ID]);
}, 60_000);

describe('/attachments/upload', () => {
  it('stores the file and its row', async () => {
    const fileId = createFile();

    const res = await upload(fileId, 'a1', PNG);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      status: 'ok',
      data: { id: 'a1', size: PNG.byteLength, mimeType: 'image/png' },
    });
    expect(getAttachment(fileId, 'a1')).toMatchObject({
      size: PNG.byteLength,
      mime_type: 'image/png',
    });
    expect(await readAttachmentFile(fileId, 'a1')).toEqual(PNG);
  });

  it('judges the type by content, not by what the client says', async () => {
    const fileId = createFile();

    const res = await upload(fileId, 'a1', PDF);

    expect(res.body.data.mimeType).toBe('application/pdf');
  });

  it('rejects a file whose content is not an allowed type', async () => {
    const fileId = createFile();

    const res = await upload(fileId, 'a1', Buffer.from('not really a png'));

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ status: 'error', reason: 'unsupported-type' });
    expect(getAttachment(fileId, 'a1')).toBeNull();
    expect(await readAttachmentFile(fileId, 'a1')).toBeNull();
  });

  it('rejects an empty file', async () => {
    const fileId = createFile();

    const res = await upload(fileId, 'a1', Buffer.alloc(0));

    expect(res.statusCode).toBe(400);
    expect(getAttachment(fileId, 'a1')).toBeNull();
  });

  it('rejects a file over the size limit', async () => {
    const fileId = createFile();
    const big = Buffer.concat([PNG, Buffer.alloc(10 * 1024 * 1024)]);

    const res = await upload(fileId, 'a1', big);

    expect(res.statusCode).toBe(413);
    expect(res.body).toEqual({ status: 'error', reason: 'too-large' });
    expect(getAttachment(fileId, 'a1')).toBeNull();
  });

  it('replaces the file when the same id is uploaded again', async () => {
    const fileId = createFile();

    await upload(fileId, 'a1', PNG);
    const res = await upload(fileId, 'a1', PDF);

    expect(res.statusCode).toBe(200);
    expect(getAttachment(fileId, 'a1')?.mime_type).toBe('application/pdf');
    expect(await readAttachmentFile(fileId, 'a1')).toEqual(PDF);
  });

  it('keeps the file and row matching when the same id is uploaded twice at once', async () => {
    const fileId = createFile();

    const results = await Promise.all([
      upload(fileId, 'a1', PNG),
      upload(fileId, 'a1', PDF),
    ]);

    expect(results.map(res => res.statusCode)).toEqual([200, 200]);
    const row = getAttachment(fileId, 'a1');
    const file = await readAttachmentFile(fileId, 'a1');
    expect(file).toEqual(row?.mime_type === 'image/png' ? PNG : PDF);
  });

  it('rejects uploads to an end-to-end encrypted budget', async () => {
    const fileId = createFile({ encryptKeyId: 'key-id' });

    const res = await upload(fileId, 'a1', PNG);

    expect(res.statusCode).toBe(400);
    expect(res.body.reason).toBe('encrypted-file-not-supported');
    expect(getAttachment(fileId, 'a1')).toBeNull();
  });

  it('rejects a body sent with another content type', async () => {
    const fileId = createFile();

    const res = await request(app)
      .post('/attachments/upload')
      .set('x-actual-token', USER_TOKEN)
      .set('x-actual-file-id', fileId)
      .set('x-actual-attachment-id', 'a1')
      .set('Content-Type', 'image/png')
      .send(PNG);

    expect(res.statusCode).toBe(400);
    expect(res.body.reason).toBe('invalid-body');
  });

  it.each(['../a1', 'a1.tmp', 'a/b'])(
    'rejects the unsafe attachment id "%s"',
    async attachmentId => {
      const fileId = createFile();

      const res = await upload(fileId, attachmentId, PNG);

      expect(res.statusCode).toBe(400);
      expect(res.body.reason).toBe('invalid-attachment-id');
    },
  );

  it('rejects an unsafe file id', async () => {
    const res = await upload('../x', 'a1', PNG);

    expect(res.statusCode).toBe(400);
    expect(res.body.reason).toBe('invalid-file-id');
  });

  it('returns 404 for a deleted budget file', async () => {
    const fileId = createFile({ deleted: 1 });

    const res = await upload(fileId, 'a1', PNG);

    expect(res.statusCode).toBe(404);
    expect(res.body.reason).toBe('file-not-found');
  });
});

describe('/attachments/download', () => {
  it('returns the file as a download that is never cached or sniffed', async () => {
    const fileId = createFile();
    await upload(fileId, 'a1', PNG);

    const res = await download(fileId, 'a1');

    expect(res.statusCode).toBe(200);
    expect(Buffer.from(res.body)).toEqual(PNG);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="a1"',
    );
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('returns 404 for an id that was never uploaded', async () => {
    const fileId = createFile();

    const res = await download(fileId, 'missing');

    expect(res.statusCode).toBe(404);
  });

  it('returns 404 when the row exists but the file is gone', async () => {
    const fileId = createFile();
    await upload(fileId, 'a1', PNG);
    await removeAttachmentsForFile(fileId);

    const res = await download(fileId, 'a1');

    expect(res.statusCode).toBe(404);
  });

  it('ignores a file on disk that has no row', async () => {
    const fileId = createFile();
    await writeAttachmentFile(fileId, 'orphan', PNG);

    const res = await download(fileId, 'orphan');

    expect(res.statusCode).toBe(404);
  });
});

describe('/attachments/delete', () => {
  it('removes the file and its row', async () => {
    const fileId = createFile();
    await upload(fileId, 'a1', PNG);

    const res = await remove(fileId, 'a1');

    expect(res.statusCode).toBe(200);
    expect(getAttachment(fileId, 'a1')).toBeNull();
    expect(await readAttachmentFile(fileId, 'a1')).toBeNull();
  });

  it('succeeds when the attachment is already gone', async () => {
    const fileId = createFile();

    const res = await remove(fileId, 'never-uploaded');

    expect(res.statusCode).toBe(200);
  });

  it('refuses while a synced row still points at the file', async () => {
    const fileId = createFile();
    await upload(fileId, 'a1', PNG);
    addRef(fileId, 'a1', 'server', 0);

    const res = await remove(fileId, 'a1');

    expect(res.statusCode).toBe(409);
    expect(res.body.reason).toBe('attachment-referenced');
    expect(getAttachment(fileId, 'a1')).not.toBeNull();
    expect(await readAttachmentFile(fileId, 'a1')).toEqual(PNG);
  });

  it('allows it once the synced row is removed', async () => {
    const fileId = createFile();
    await upload(fileId, 'a1', PNG);
    addRef(fileId, 'a1', 'server', 1);

    const res = await remove(fileId, 'a1');

    expect(res.statusCode).toBe(200);
  });
});

describe('attachment permissions', () => {
  const endpoints = [
    [
      'upload',
      (fileId: string, token?: string) => upload(fileId, 'a1', PNG, token),
    ],
    [
      'download',
      (fileId: string, token?: string) => download(fileId, 'a1', token),
    ],
    ['delete', (fileId: string, token?: string) => remove(fileId, 'a1', token)],
  ] as const;

  it.each(endpoints)('%s needs a session token', async (_name, call) => {
    const fileId = createFile();

    const res = await call(fileId, '');

    expect(res.statusCode).toBe(401);
  });

  it.each(endpoints)(
    "%s refuses a budget file the user can't access",
    async (_name, call) => {
      const fileId = createFile({ owner: OTHER_USER_ID });
      await upload(fileId, 'a1', PNG, ADMIN_TOKEN);

      const res = await call(fileId, USER_TOKEN);

      expect(res.statusCode).toBe(403);
      // download reads its response as bytes, so parse the JSON error here
      const body = Buffer.isBuffer(res.body)
        ? JSON.parse(res.body.toString())
        : res.body;
      expect(body).toEqual({
        status: 'error',
        reason: 'file-access-not-allowed',
      });
      // Nothing about the file is sent, and it isn't changed
      expect(await readAttachmentFile(fileId, 'a1')).toEqual(PNG);
    },
  );

  it("does not reach another budget file's attachment through your own", async () => {
    const otherFileId = createFile({ owner: OTHER_USER_ID });
    await upload(otherFileId, 'secret', PNG, ADMIN_TOKEN);
    const ownFileId = createFile();

    const res = await download(ownFileId, 'secret');

    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toMatch(/json/);
  });

  it('allows a user the budget file is shared with', async () => {
    const fileId = createFile({ owner: OTHER_USER_ID });
    getAccountDb().mutate(
      'INSERT INTO user_access (file_id, user_id) VALUES (?, ?)',
      [fileId, 'genericUser'],
    );

    expect((await upload(fileId, 'a1', PNG)).statusCode).toBe(200);
    expect((await download(fileId, 'a1')).statusCode).toBe(200);
  });

  it('allows a server admin', async () => {
    const fileId = createFile({ owner: OTHER_USER_ID });

    expect((await upload(fileId, 'a1', PNG, ADMIN_TOKEN)).statusCode).toBe(200);
  });
});

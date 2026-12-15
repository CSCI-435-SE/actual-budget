import * as nativeFs from 'fs';
import * as os from 'os';
import * as path from 'path';

import * as fs from '#platform/server/fs';
import * as db from '#server/db';
import { runMutator } from '#server/mutators';
import * as prefs from '#server/prefs';
import { setSyncingMode } from '#server/sync';
import { q } from '#shared/query';
import type { TransactionAttachmentEntity } from '#types/models';

import { app, moveAttachments } from './app';
import { ATTACHMENT_GRACE_MS, cleanUpAttachments } from './cleanup';
import {
  MAX_UPLOAD_ATTEMPTS,
  uploadExistingAttachments,
} from './upload-existing';

// Attachments stored on the sync server (#180). The server client is
// mocked; server-client.test.ts covers the requests themselves.

const server = vi.hoisted(() => ({
  mode: vi.fn(),
  upload: vi.fn(),
  download: vi.fn(),
  remove: vi.fn(),
  isReachable: vi.fn(),
}));

vi.mock('./server-client', () => ({
  getAttachmentStorageMode: server.mode,
  getAttachmentStorageInfo: () => ({ mode: server.mode() }),
  uploadAttachmentToServer: server.upload,
  downloadAttachmentFromServer: server.download,
  deleteAttachmentFromServer: server.remove,
  isServerReachable: server.isReachable,
}));

vi.mock('#platform/server/connection', () => ({
  init: vi.fn(),
  send: vi.fn(),
  resetEvents: vi.fn(),
}));

// `prefs.loadPrefs()` uses this id in tests
const BUDGET_ID = 'test';

const PDF = new Uint8Array([...'%PDF-1.7\n'].map(c => c.charCodeAt(0)));

const addAttachment = app.handlers['attachment-add'];
const removeAttachment = app.handlers['attachment-remove'];
const restoreAttachment = app.handlers['attachment-restore'];
const listAttachments = app.handlers['attachment-list'];
const readAttachment = app.handlers['attachment-read'];
const listForExport = app.handlers['attachments-export-list'];
const retryUpload = app.handlers['attachment-retry-upload'];

let documentDir: string;

function attachmentFiles(): string[] {
  const dir = path.join(documentDir, BUDGET_ID, 'attachments');
  return nativeFs.existsSync(dir)
    ? nativeFs
        .readdirSync(dir)
        .filter(name => !name.startsWith('.'))
        .sort()
    : [];
}

function getRow(id: string) {
  return db.runQuery<{
    id: string;
    transaction_id: string;
    storage: string;
    tombstone: number;
    mime_type: string;
  }>('SELECT * FROM transaction_attachments WHERE id = ?', [id], true)[0];
}

// The columns of a row that have been sent to other devices
function syncedColumns(id: string): string[] {
  return db
    .runQuery<{ column: string }>(
      `SELECT DISTINCT column FROM messages_crdt
         WHERE dataset = 'transaction_attachments' AND row = ?
         ORDER BY column`,
      [id],
      true,
    )
    .map(row => row.column);
}

function syncedValues(id: string, column: string): string[] {
  return db
    .runQuery<{ value: string }>(
      `SELECT value FROM messages_crdt
         WHERE dataset = 'transaction_attachments' AND row = ? AND column = ?
         ORDER BY timestamp`,
      [id, column],
      true,
    )
    .map(row => row.value);
}

async function add(transactionId = 'plain') {
  const result = await addAttachment({
    transactionId,
    fileName: 'receipt.pdf',
    data: PDF,
  });
  if (!('attachment' in result)) {
    throw new Error('setup failed: ' + JSON.stringify(result));
  }
  return result.attachment;
}

// An attachment stored on this device, from before the budget stored
// attachments on the server
async function addLocal(transactionId = 'plain') {
  server.mode.mockReturnValue('local');
  const attachment = await add(transactionId);
  server.mode.mockReturnValue('server');
  return attachment;
}

// A server row that arrived by sync from another device
async function receiveServerRow(id: string, transactionId = 'plain') {
  await runMutator(() =>
    db.insert('transaction_attachments', {
      id,
      transaction_id: transactionId,
      file_name: 'other-device.pdf',
      mime_type: 'application/pdf',
      size: PDF.byteLength,
      storage: 'server',
      created_at: 1,
      tombstone: 0,
    }),
  );
}

function uploadSucceeds() {
  server.upload.mockResolvedValue({
    data: { size: PDF.byteLength, mimeType: 'application/pdf' },
  });
}

beforeEach(async () => {
  await global.emptyDatabase()();
  await prefs.loadPrefs();
  // Record sync messages without contacting a server
  setSyncingMode('offline');

  server.mode.mockReset().mockReturnValue('server');
  server.upload.mockReset();
  uploadSucceeds();
  server.download.mockReset().mockResolvedValue({ data: PDF });
  server.remove.mockReset().mockResolvedValue({ data: null });
  server.isReachable.mockReset().mockResolvedValue(true);

  documentDir = nativeFs.mkdtempSync(
    path.join(os.tmpdir(), 'actual-attachments-server-'),
  );
  fs._setDocumentDir(documentDir);
  nativeFs.mkdirSync(path.join(documentDir, BUDGET_ID));

  db.runQuery(
    "INSERT INTO accounts (id, name, offbudget, closed, sort_order) VALUES ('acct1', 'Checking', 0, 0, 1)",
  );
  db.runQuery(
    `INSERT INTO transactions (id, isParent, isChild, acct, amount, date, parent_id, sort_order, tombstone)
       VALUES ('plain', 0, 0, 'acct1', -1000, 20261113, NULL, 1, 0),
              ('other', 0, 0, 'acct1', -2000, 20261114, NULL, 2, 0)`,
  );
});

afterEach(() => {
  setSyncingMode('disabled');
  prefs.unloadPrefs();
  nativeFs.rmSync(documentDir, { recursive: true, force: true });
});

describe('adding an attachment', () => {
  it('uploads the file, then adds a row that syncs, keeping no copy here', async () => {
    const attachment = await add();

    expect(server.upload).toHaveBeenCalledWith(attachment.id, PDF);
    expect(attachment.storage).toBe('server');
    expect(getRow(attachment.id)).toMatchObject({
      transaction_id: 'plain',
      storage: 'server',
      tombstone: 0,
    });
    expect(syncedColumns(attachment.id)).toEqual(
      expect.arrayContaining([
        'created_at',
        'file_name',
        'mime_type',
        'size',
        'storage',
        'tombstone',
        'transaction_id',
      ]),
    );
    expect(attachmentFiles()).toEqual([]);
  });

  it.each([
    ['offline', 'offline'],
    ['unauthorized', 'unauthorized'],
    ['unsupported-type', 'upload-failed'],
    ['server-error', 'upload-failed'],
  ])(
    'adds nothing when the upload fails with %s',
    async (serverReason, reason) => {
      server.upload.mockResolvedValue({ error: { reason: serverReason } });

      const result = await addAttachment({
        transactionId: 'plain',
        fileName: 'receipt.pdf',
        data: PDF,
      });

      expect(result).toEqual({ error: { reason } });
      expect(
        db.runQuery('SELECT * FROM transaction_attachments', [], true),
      ).toEqual([]);
      expect(attachmentFiles()).toEqual([]);
    },
  );

  it('removes the uploaded file when the row cannot be saved', async () => {
    db.runQuery('DROP TABLE transaction_attachments');

    const result = await addAttachment({
      transactionId: 'plain',
      fileName: 'receipt.pdf',
      data: PDF,
    });

    expect(result).toEqual({ error: { reason: 'save-failed' } });
    expect(server.remove).toHaveBeenCalledWith(server.upload.mock.calls[0][0]);
  });

  // Attachment ids are unique, so a row from another device never replaces
  // one added here. This doesn't add the two at the same moment.
  it('keeps an attachment from another device alongside one added here', async () => {
    const mine = await add();
    await receiveServerRow('from-other-device');

    const listed = await listAttachments({ transactionId: 'plain' });
    expect(listed.map(a => a.id).sort()).toEqual(
      [mine.id, 'from-other-device'].sort(),
    );
  });
});

describe('opening an attachment', () => {
  it('downloads the file every time it is opened', async () => {
    const attachment = await add();

    const first = await readAttachment({ id: attachment.id });
    const second = await readAttachment({ id: attachment.id });

    expect(first).toEqual({
      attachment: expect.objectContaining({
        id: attachment.id,
        storage: 'server',
      }),
      data: PDF,
    });
    expect(second).toEqual(first);
    expect(server.download).toHaveBeenCalledTimes(2);
  });

  it('opens an attachment added on another device', async () => {
    await receiveServerRow('from-other-device');

    const result = await readAttachment({ id: 'from-other-device' });

    expect(result).toEqual({
      attachment: expect.objectContaining({ file_name: 'other-device.pdf' }),
      data: PDF,
    });
  });

  it.each([
    ['offline', 'offline'],
    ['unauthorized', 'unauthorized'],
    // The row synced before its file reached the server, or the file is gone
    ['not-found', 'missing'],
    // This device has no server set for the budget
    ['no-server', 'missing'],
    ['server-error', 'read-failed'],
  ])(
    'reports a %s download as %s, without crashing',
    async (serverReason, reason) => {
      await receiveServerRow('a1');
      server.download.mockResolvedValue({ error: { reason: serverReason } });

      expect(await readAttachment({ id: 'a1' })).toEqual({
        error: { reason },
      });
    },
  );

  it('reports an attachment removed on another device as removed', async () => {
    await receiveServerRow('a1');
    // The removal arrives by sync
    await runMutator(() =>
      db.update('transaction_attachments', { id: 'a1', tombstone: 1 }),
    );

    expect(await readAttachment({ id: 'a1' })).toEqual({
      error: { reason: 'removed' },
    });
    expect(server.download).not.toHaveBeenCalled();
  });
});

describe('removing and restoring', () => {
  it('syncs the removal and the undo, without needing a file here', async () => {
    const attachment = await add();

    await removeAttachment({ id: attachment.id });
    expect(getRow(attachment.id).tombstone).toBe(1);
    expect(syncedValues(attachment.id, 'tombstone')).toEqual(['N:0', 'N:1']);

    expect(await restoreAttachment({ id: attachment.id })).toEqual({});
    expect(getRow(attachment.id).tombstone).toBe(0);
    expect(syncedValues(attachment.id, 'tombstone')).toEqual([
      'N:0',
      'N:1',
      'N:0',
    ]);
  });

  it('removes an attachment removed on another device from the list', async () => {
    await receiveServerRow('a1');
    await runMutator(() =>
      db.update('transaction_attachments', { id: 'a1', tombstone: 1 }),
    );

    expect(await listAttachments({ transactionId: 'plain' })).toEqual([]);
  });

  it('hides attachments of a transaction deleted on another device, and shows them after undo', async () => {
    await receiveServerRow('a1');

    db.runQuery("UPDATE transactions SET tombstone = 1 WHERE id = 'plain'");
    expect(await listAttachments({ transactionId: 'plain' })).toEqual([]);
    expect(await readAttachment({ id: 'a1' })).toEqual({
      error: { reason: 'not-found' },
    });

    db.runQuery("UPDATE transactions SET tombstone = 0 WHERE id = 'plain'");
    expect(await listAttachments({ transactionId: 'plain' })).toHaveLength(1);
  });
});

describe('moving attachments when transactions are merged', () => {
  it('moves server rows with synced updates', async () => {
    const attachment = await add('other');

    await runMutator(() => moveAttachments('other', 'plain'));

    expect(getRow(attachment.id).transaction_id).toBe('plain');
    expect(syncedValues(attachment.id, 'transaction_id')).toEqual([
      'S:other',
      'S:plain',
    ]);
  });
});

describe('uploading attachments stored on this device', () => {
  it('uploads them, sends their whole row, and removes the copy here', async () => {
    const local = await addLocal();
    expect(attachmentFiles()).toEqual([local.id]);
    expect(syncedColumns(local.id)).toEqual([]);

    const result = await uploadExistingAttachments(BUDGET_ID);

    expect(result).toEqual({ uploaded: 1, failed: 0, skipped: 0 });
    // The device's file comes back as a Buffer, so compare the bytes
    const [uploadedId, uploadedData] = server.upload.mock.calls[0];
    expect(uploadedId).toBe(local.id);
    expect(new Uint8Array(uploadedData)).toEqual(PDF);
    expect(getRow(local.id).storage).toBe('server');
    expect(syncedColumns(local.id)).toEqual(
      expect.arrayContaining([
        'created_at',
        'file_name',
        'mime_type',
        'size',
        'storage',
        'tombstone',
        'transaction_id',
      ]),
    );
    expect(attachmentFiles()).toEqual([]);
  });

  it('runs after a successful sync', async () => {
    const local = await addLocal();

    app.events.emit('sync', {
      type: 'success',
      tables: [],
      syncDisabled: false,
    });

    await vi.waitFor(() => expect(getRow(local.id).storage).toBe('server'));
  });

  it('does nothing in a budget that stores attachments on this device', async () => {
    const local = await addLocal();
    server.mode.mockReturnValue('local');

    await uploadExistingAttachments(BUDGET_ID);

    expect(server.upload).not.toHaveBeenCalled();
    expect(getRow(local.id).storage).toBe('local');
  });

  it('keeps a failed upload usable here and retries it on the next sync', async () => {
    const local = await addLocal();
    server.upload.mockResolvedValue({ error: { reason: 'server-error' } });

    expect(await uploadExistingAttachments(BUDGET_ID)).toEqual({
      uploaded: 0,
      failed: 1,
      skipped: 0,
    });
    expect(getRow(local.id).storage).toBe('local');
    expect(attachmentFiles()).toEqual([local.id]);
    const read = await readAttachment({ id: local.id });
    expect(read).toEqual({
      attachment: expect.objectContaining({ storage: 'local' }),
      data: expect.anything(),
    });
    expect('data' in read && new Uint8Array(read.data)).toEqual(PDF);

    uploadSucceeds();
    await uploadExistingAttachments(BUDGET_ID);
    expect(getRow(local.id).storage).toBe('server');
  });

  it(`stops after ${MAX_UPLOAD_ATTEMPTS} failed syncs until the user retries`, async () => {
    const local = await addLocal();
    server.upload.mockResolvedValue({ error: { reason: 'server-error' } });

    for (let i = 0; i < MAX_UPLOAD_ATTEMPTS; i++) {
      await uploadExistingAttachments(BUDGET_ID);
    }
    expect(server.upload).toHaveBeenCalledTimes(MAX_UPLOAD_ATTEMPTS);
    expect(await listAttachments({ transactionId: 'plain' })).toEqual([
      expect.objectContaining({ id: local.id, upload_state: 'failed' }),
    ]);

    // The next sync doesn't try again on its own
    expect(await uploadExistingAttachments(BUDGET_ID)).toEqual({
      uploaded: 0,
      failed: 0,
      skipped: 1,
    });
    expect(server.upload).toHaveBeenCalledTimes(MAX_UPLOAD_ATTEMPTS);

    // A retry that still fails leaves it stopped
    expect(await retryUpload({ id: local.id })).toEqual({ uploaded: false });
    expect(await listAttachments({ transactionId: 'plain' })).toEqual([
      expect.objectContaining({ upload_state: 'failed' }),
    ]);

    // A retry that works uploads it
    uploadSucceeds();
    expect(await retryUpload({ id: local.id })).toEqual({ uploaded: true });
    const [listed] = await listAttachments({ transactionId: 'plain' });
    expect(listed.storage).toBe('server');
    expect(listed.upload_state).toBeUndefined();
  });

  it('marks attachments waiting to upload as pending', async () => {
    const local = await addLocal();
    const onServer = await add();

    const listed = await listAttachments({ transactionId: 'plain' });

    const byId = new Map<string, TransactionAttachmentEntity>(
      listed.map(a => [a.id, a]),
    );
    expect(byId.get(local.id)?.upload_state).toBe('pending');
    expect(byId.get(onServer.id)?.upload_state).toBeUndefined();
  });

  it('does not count a sync where the server is unreachable', async () => {
    const local = await addLocal();
    server.upload.mockResolvedValue({ error: { reason: 'offline' } });

    for (let i = 0; i < MAX_UPLOAD_ATTEMPTS + 1; i++) {
      await uploadExistingAttachments(BUDGET_ID);
    }

    expect(await listAttachments({ transactionId: 'plain' })).toEqual([
      expect.objectContaining({ id: local.id, upload_state: 'pending' }),
    ]);
  });

  it('skips one whose file is not on this device', async () => {
    const local = await addLocal();
    nativeFs.rmSync(path.join(documentDir, BUDGET_ID, 'attachments', local.id));

    expect(await uploadExistingAttachments(BUDGET_ID)).toEqual({
      uploaded: 0,
      failed: 0,
      skipped: 1,
    });
    expect(server.upload).not.toHaveBeenCalled();
  });

  it('leaves removed attachments until they are restored', async () => {
    const local = await addLocal();
    await removeAttachment({ id: local.id });

    await uploadExistingAttachments(BUDGET_ID);
    expect(server.upload).not.toHaveBeenCalled();

    await restoreAttachment({ id: local.id });
    await uploadExistingAttachments(BUDGET_ID);
    expect(getRow(local.id).storage).toBe('server');
  });
});

describe('exporting attachments', () => {
  async function exportList() {
    return listForExport({ query: q('transactions').serialize() });
  }

  it('lists server attachments when the server is reachable', async () => {
    const attachment = await add();

    expect(await exportList()).toEqual({
      entries: [expect.objectContaining({ attachmentId: attachment.id })],
    });
  });

  it('refuses when some attachments are on an unreachable server', async () => {
    await add();
    server.isReachable.mockResolvedValue(false);

    expect(await exportList()).toEqual({ error: { reason: 'offline' } });
  });

  it('exports attachments stored on this device without checking the server', async () => {
    await addLocal();
    server.isReachable.mockResolvedValue(false);

    const result = await exportList();

    expect('entries' in result && result.entries).toHaveLength(1);
    expect(server.isReachable).not.toHaveBeenCalled();
  });
});

describe('cleanup of server rows', () => {
  it('tombstones and keeps server rows of a deleted transaction after the grace period', async () => {
    const attachment = await add();
    db.runQuery("UPDATE transactions SET tombstone = 1 WHERE id = 'plain'");
    const now = Date.now();

    await cleanUpAttachments(BUDGET_ID, { now });
    expect(getRow(attachment.id).tombstone).toBe(0);

    await cleanUpAttachments(BUDGET_ID, { now: now + ATTACHMENT_GRACE_MS + 1 });
    expect(getRow(attachment.id)).toMatchObject({ tombstone: 1 });
    expect(syncedValues(attachment.id, 'tombstone')).toEqual(['N:0', 'N:1']);
  });

  it('never deletes a removed server row', async () => {
    const attachment = await add();
    await removeAttachment({ id: attachment.id });

    await cleanUpAttachments(BUDGET_ID, {
      now: Date.now() + 10 * ATTACHMENT_GRACE_MS,
    });

    expect(getRow(attachment.id)).toMatchObject({ tombstone: 1 });
  });
});

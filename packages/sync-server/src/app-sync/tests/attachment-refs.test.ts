import crypto from 'node:crypto';

import {
  create,
  MessageEnvelopeSchema,
  MessageSchema,
  SyncRequestSchema,
  toBinary,
} from '@actual-app/crdt';
import type { MessageEnvelope } from '@actual-app/crdt';
import request from 'supertest';

import { getAccountDb } from '#account-db';
import { handlers as app } from '#app-sync';
import { recordAttachmentRefs } from '#app-sync/attachment-refs';
import { isAttachmentReferenced } from '#app-sync/services/attachments-service';
import { isValidFileId } from '#util/paths';
import type { FileId } from '#util/paths';

const DATASET = 'transaction_attachments';

const createdFiles: FileId[] = [];

function newFileId(): FileId {
  const id = crypto.randomBytes(16).toString('hex');
  if (!isValidFileId(id)) {
    throw new Error('Generated fileId is invalid');
  }
  createdFiles.push(id);
  return id;
}

// Sync timestamps: ISO time, a counter and a node id. `n` orders them.
function ts(n: number) {
  const counter = n.toString(16).toUpperCase().padStart(4, '0');
  return `2026-12-14T00:00:00.000Z-${counter}-0123456789abcdef`;
}

function envelope({
  row = 'a1',
  column,
  value,
  timestamp,
  dataset = DATASET,
  isEncrypted = false,
}: {
  row?: string;
  column: string;
  value: string;
  timestamp: string;
  dataset?: string;
  isEncrypted?: boolean;
}): MessageEnvelope {
  return create(MessageEnvelopeSchema, {
    timestamp,
    isEncrypted,
    content: toBinary(
      MessageSchema,
      create(MessageSchema, { dataset, row, column, value }),
    ),
  });
}

// The messages a client sends when it saves a server-stored attachment
function addRow(row: string, timestamp: number) {
  return [
    envelope({
      row,
      column: 'storage',
      value: 'S:server',
      timestamp: ts(timestamp),
    }),
    envelope({
      row,
      column: 'tombstone',
      value: 'N:0',
      timestamp: ts(timestamp),
    }),
  ];
}

function getRef(fileId: FileId, attachmentId = 'a1') {
  return getAccountDb().first(
    'SELECT * FROM attachment_refs WHERE file_id = ? AND attachment_id = ?',
    [fileId, attachmentId],
  );
}

afterAll(() => {
  const db = getAccountDb();
  for (const fileId of createdFiles) {
    db.mutate('DELETE FROM attachment_refs WHERE file_id = ?', [fileId]);
    db.mutate('DELETE FROM files WHERE id = ?', [fileId]);
  }
});

describe('recordAttachmentRefs', () => {
  it('records a synced row as pointing at its file', () => {
    const fileId = newFileId();

    recordAttachmentRefs(fileId, addRow('a1', 1), 1000);

    expect(isAttachmentReferenced(fileId, 'a1')).toBe(true);
    expect(getRef(fileId)).toMatchObject({
      storage: 'server',
      tombstone: 0,
      last_referenced_at: 1000,
    });
  });

  it('releases the file when the row is removed, from that moment', () => {
    const fileId = newFileId();
    recordAttachmentRefs(fileId, addRow('a1', 1), 1000);

    recordAttachmentRefs(
      fileId,
      [envelope({ column: 'tombstone', value: 'N:1', timestamp: ts(2) })],
      5000,
    );

    expect(isAttachmentReferenced(fileId, 'a1')).toBe(false);
    expect(getRef(fileId).last_referenced_at).toBe(5000);
  });

  it('points at the file again after an undo', () => {
    const fileId = newFileId();
    recordAttachmentRefs(fileId, addRow('a1', 1), 1000);
    recordAttachmentRefs(
      fileId,
      [envelope({ column: 'tombstone', value: 'N:1', timestamp: ts(2) })],
      2000,
    );

    recordAttachmentRefs(
      fileId,
      [envelope({ column: 'tombstone', value: 'N:0', timestamp: ts(3) })],
      3000,
    );

    expect(isAttachmentReferenced(fileId, 'a1')).toBe(true);
    expect(getRef(fileId).last_referenced_at).toBe(3000);
  });

  it('does not let a late, older message overwrite a newer one', () => {
    const fileId = newFileId();
    recordAttachmentRefs(fileId, addRow('a1', 1), 1000);
    recordAttachmentRefs(
      fileId,
      [envelope({ column: 'tombstone', value: 'N:1', timestamp: ts(3) })],
      2000,
    );

    // An undo made earlier, arriving after the removal
    recordAttachmentRefs(
      fileId,
      [envelope({ column: 'tombstone', value: 'N:0', timestamp: ts(2) })],
      3000,
    );

    expect(isAttachmentReferenced(fileId, 'a1')).toBe(false);
    expect(getRef(fileId)).toMatchObject({
      tombstone: 1,
      tombstone_ts: ts(3),
      last_referenced_at: 2000,
    });
  });

  it('can run again on the same messages', () => {
    const fileId = newFileId();
    const messages = addRow('a1', 1);

    recordAttachmentRefs(fileId, messages, 1000);
    recordAttachmentRefs(fileId, messages, 9000);

    expect(getRef(fileId).last_referenced_at).toBe(1000);
  });

  it('does not count a row stored on the device', () => {
    const fileId = newFileId();

    recordAttachmentRefs(
      fileId,
      [
        envelope({ column: 'storage', value: 'S:local', timestamp: ts(1) }),
        envelope({ column: 'tombstone', value: 'N:0', timestamp: ts(1) }),
      ],
      1000,
    );

    expect(isAttachmentReferenced(fileId, 'a1')).toBe(false);
    expect(getRef(fileId).last_referenced_at).toBeNull();
  });

  it('starts pointing when a device row moves to the server', () => {
    const fileId = newFileId();
    recordAttachmentRefs(
      fileId,
      [
        envelope({ column: 'storage', value: 'S:local', timestamp: ts(1) }),
        envelope({ column: 'tombstone', value: 'N:0', timestamp: ts(1) }),
      ],
      1000,
    );

    recordAttachmentRefs(
      fileId,
      [envelope({ column: 'storage', value: 'S:server', timestamp: ts(2) })],
      2000,
    );

    expect(isAttachmentReferenced(fileId, 'a1')).toBe(true);
  });

  it('treats a row whose tombstone has not arrived yet as live', () => {
    const fileId = newFileId();

    recordAttachmentRefs(
      fileId,
      [envelope({ column: 'storage', value: 'S:server', timestamp: ts(1) })],
      1000,
    );

    expect(isAttachmentReferenced(fileId, 'a1')).toBe(true);
  });

  it('keeps attachments of different budget files apart', () => {
    const fileId = newFileId();
    const otherFileId = newFileId();

    recordAttachmentRefs(fileId, addRow('a1', 1), 1000);

    expect(isAttachmentReferenced(otherFileId, 'a1')).toBe(false);
  });

  it('ignores other tables, other columns and encrypted messages', () => {
    const fileId = newFileId();

    recordAttachmentRefs(
      fileId,
      [
        envelope({
          dataset: 'transactions',
          column: 'tombstone',
          value: 'N:0',
          timestamp: ts(1),
        }),
        envelope({ column: 'file_name', value: 'S:r.pdf', timestamp: ts(1) }),
        envelope({
          column: 'storage',
          value: 'S:server',
          timestamp: ts(1),
          isEncrypted: true,
        }),
      ],
      1000,
    );

    expect(getRef(fileId)).toBeNull();
  });

  it('skips messages it cannot read and keeps the rest', () => {
    const fileId = newFileId();
    const unreadable = create(MessageEnvelopeSchema, {
      timestamp: ts(1),
      isEncrypted: false,
      content: new Uint8Array([0xff, 0xff, 0xff]),
    });

    recordAttachmentRefs(
      fileId,
      [
        unreadable,
        // A value format from a newer client
        envelope({
          row: 'a2',
          column: 'storage',
          value: 'X16:?',
          timestamp: ts(1),
        }),
        // A row id that isn't safe
        envelope({
          row: '../a3',
          column: 'storage',
          value: 'S:server',
          timestamp: ts(1),
        }),
        ...addRow('a1', 2),
      ],
      1000,
    );

    expect(isAttachmentReferenced(fileId, 'a1')).toBe(true);
    expect(getRef(fileId, 'a2')).toBeNull();
    expect(getRef(fileId, '../a3')).toBeNull();
  });
});

describe('/sync attachment references', () => {
  function addSyncedFile(fileId: FileId, groupId: string) {
    getAccountDb().mutate(
      'INSERT INTO files (id, group_id, sync_version, owner) VALUES (?, ?, ?, ?)',
      [fileId, groupId, 2, 'genericAdmin'],
    );
  }

  function sync(fileId: FileId, groupId: string, messages: MessageEnvelope[]) {
    const body = toBinary(
      SyncRequestSchema,
      create(SyncRequestSchema, {
        fileId,
        groupId,
        since: '2024-01-01T00:00:00.000Z',
        messages,
      }),
    );
    return request(app)
      .post('/sync')
      .set('x-actual-token', 'valid-token')
      .set('Content-Type', 'application/actual-sync')
      .send(Buffer.from(body));
  }

  it('records references from the messages a client syncs', async () => {
    const fileId = newFileId();
    const groupId = `group-${fileId}`;
    addSyncedFile(fileId, groupId);

    const res = await sync(fileId, groupId, addRow('a1', 1));

    expect(res.statusCode).toBe(200);
    expect(isAttachmentReferenced(fileId, 'a1')).toBe(true);
  });

  it('still syncs when an attachment message cannot be read', async () => {
    const fileId = newFileId();
    const groupId = `group-${fileId}`;
    addSyncedFile(fileId, groupId);

    const res = await sync(fileId, groupId, [
      envelope({ column: 'storage', value: 'X16:?', timestamp: ts(1) }),
    ]);

    expect(res.statusCode).toBe(200);
  });

  it('keeps references when the sync state is reset', async () => {
    const fileId = newFileId();
    const groupId = `group-${fileId}`;
    addSyncedFile(fileId, groupId);
    await sync(fileId, groupId, addRow('a1', 1));

    const res = await request(app)
      .post('/reset-user-file')
      .set('x-actual-token', 'valid-token')
      .send({ fileId });

    expect(res.statusCode).toBe(200);
    expect(isAttachmentReferenced(fileId, 'a1')).toBe(true);
  });
});

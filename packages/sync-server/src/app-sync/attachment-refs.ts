import { fromBinary, MessageSchema } from '@actual-app/crdt';
import type { Message, MessageEnvelope } from '@actual-app/crdt';

import { getAccountDb } from '#account-db';
import { isValidAttachmentId } from '#util/paths';
import type { FileId } from '#util/paths';

// Keeps `attachment_refs` up to date from the sync messages a client sends
// (#180), so cleanup knows which files a row the server has received still
// points at. The server otherwise stores sync messages without reading
// them; this reads only `transaction_attachments` messages that aren't
// encrypted (server storage is off for encrypted budgets anyway).
//
// A row points at its file while `storage = 'server'` and `tombstone = 0`.
// Whether its transaction is deleted doesn't matter here: the client's
// cleanup tombstones those rows later, which releases the file.
//
// It runs before the messages are stored and can run again on the same
// messages: each value keeps the timestamp of the message that set it, and
// an older or equal timestamp never overwrites it. A message that can't be
// read is skipped, so attachment tracking never stops a device syncing.

const DATASET = 'transaction_attachments';
const TRACKED_COLUMNS = ['storage', 'tombstone'] as const;
type TrackedColumn = (typeof TRACKED_COLUMNS)[number];

type RefRow = {
  storage: string | null;
  storage_ts: string | null;
  tombstone: number | null;
  tombstone_ts: string | null;
  last_referenced_at: number | null;
};

type AttachmentChange = {
  attachmentId: string;
  column: TrackedColumn;
  value: string | number | null;
  timestamp: string;
};

export function recordAttachmentRefs(
  fileId: FileId,
  envelopes: readonly MessageEnvelope[],
  now = Date.now(),
): void {
  const changes = envelopes.flatMap(envelope => {
    const change = readAttachmentChange(envelope);
    return change ? [change] : [];
  });
  if (changes.length === 0) {
    return;
  }

  const db = getAccountDb();
  db.transaction(() => {
    for (const change of changes) {
      applyChange(fileId, change, now);
    }
  });
}

// The change a message makes to a tracked attachment column, or null if it
// isn't one or can't be read
function readAttachmentChange(
  envelope: MessageEnvelope,
): AttachmentChange | null {
  if (envelope.isEncrypted) {
    return null;
  }

  let message: Message;
  try {
    message = fromBinary(MessageSchema, envelope.content);
  } catch (error) {
    console.log('Skipping unreadable sync message', envelope.timestamp, error);
    return null;
  }

  if (message.dataset !== DATASET || !isTrackedColumn(message.column)) {
    return null;
  }
  if (!isValidAttachmentId(message.row)) {
    console.log('Skipping attachment message with an invalid row id');
    return null;
  }

  const value = deserializeValue(message.value);
  if (value === undefined) {
    // A value format from a newer client
    console.log('Skipping attachment message with an unknown value format');
    return null;
  }

  return {
    attachmentId: message.row,
    column: message.column,
    value,
    timestamp: envelope.timestamp,
  };
}

function applyChange(fileId: FileId, change: AttachmentChange, now: number) {
  const db = getAccountDb();
  const existing: RefRow | null = db.first(
    `SELECT storage, storage_ts, tombstone, tombstone_ts, last_referenced_at
       FROM attachment_refs WHERE file_id = ? AND attachment_id = ?`,
    [fileId, change.attachmentId],
  );

  const next: RefRow = existing ?? {
    storage: null,
    storage_ts: null,
    tombstone: null,
    tombstone_ts: null,
    last_referenced_at: null,
  };

  // Sync timestamps sort as strings in time order
  const currentTimestamp =
    change.column === 'storage' ? next.storage_ts : next.tombstone_ts;
  if (currentTimestamp != null && currentTimestamp >= change.timestamp) {
    return;
  }

  const wasPointing = isPointing(next);
  if (change.column === 'storage') {
    next.storage = typeof change.value === 'string' ? change.value : null;
    next.storage_ts = change.timestamp;
  } else {
    next.tombstone = typeof change.value === 'number' ? change.value : null;
    next.tombstone_ts = change.timestamp;
  }

  // The grace period counts from the last time the server knew of a row
  // pointing at the file, by the server's own clock
  if (wasPointing || isPointing(next)) {
    next.last_referenced_at = now;
  }

  db.mutate(
    `INSERT INTO attachment_refs
       (file_id, attachment_id, storage, storage_ts, tombstone, tombstone_ts,
        last_referenced_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (file_id, attachment_id) DO UPDATE SET
         storage = excluded.storage,
         storage_ts = excluded.storage_ts,
         tombstone = excluded.tombstone,
         tombstone_ts = excluded.tombstone_ts,
         last_referenced_at = excluded.last_referenced_at`,
    [
      fileId,
      change.attachmentId,
      next.storage,
      next.storage_ts,
      next.tombstone,
      next.tombstone_ts,
      next.last_referenced_at,
    ],
  );
}

function isPointing(ref: RefRow): boolean {
  return ref.storage === 'server' && !ref.tombstone;
}

function isTrackedColumn(column: string): column is TrackedColumn {
  return TRACKED_COLUMNS.some(tracked => tracked === column);
}

// Sync values are tagged strings: "0:" null, "N:" number, "S:" string (see
// loot-core's src/server/sync/serialization.ts). Returns undefined for a
// format this version doesn't know.
function deserializeValue(value: string): string | number | null | undefined {
  if (value[1] !== ':') {
    return undefined;
  }
  switch (value[0]) {
    case '0':
      return null;
    case 'N':
      return parseFloat(value.slice(2));
    case 'S':
      return value.slice(2);
    default:
      return undefined;
  }
}

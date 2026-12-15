import { aqlQuery } from '#server/aql';
import * as db from '#server/db';
import type { DbTransactionAttachment } from '#server/db';
import { makeAttachmentExportName } from '#shared/attachments-export';
import type { AttachmentExportEntry } from '#shared/attachments-export';
import { q } from '#shared/query';
import type { Query } from '#shared/query';

// SQLite limits the number of `?` parameters in one statement
const ID_CHUNK_SIZE = 500;

type OwnerTransaction = {
  id: string;
  date: string;
  amount: number;
  notes: string | null;
  payee: string | null;
  category: string | null;
  account: string | null;
};

// Attachments belong to non-child transactions, so a split child that
// matches stands for its parent
async function ownerIdsOf(query: Query): Promise<string[]> {
  const { data } = await aqlQuery(
    query.select(['id', 'is_child', 'parent_id']).options({ splits: 'all' }),
  );
  const rows = data as Array<{
    id: string;
    is_child: boolean;
    parent_id: string | null;
  }>;

  const ids = new Set<string>();
  for (const row of rows) {
    const ownerId = row.is_child ? row.parent_id : row.id;
    if (ownerId != null) {
      ids.add(ownerId);
    }
  }
  return [...ids];
}

function chunks<T>(items: readonly T[]): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += ID_CHUNK_SIZE) {
    result.push(items.slice(i, i + ID_CHUNK_SIZE));
  }
  return result;
}

// The live attachments of the given transactions, oldest first
export async function attachmentsOfTransactions(
  transactionIds: readonly string[],
): Promise<DbTransactionAttachment[]> {
  const rows: DbTransactionAttachment[] = [];
  for (const ids of chunks(transactionIds)) {
    rows.push(
      ...(await db.all<DbTransactionAttachment>(
        `SELECT * FROM transaction_attachments
           WHERE tombstone = 0 AND transaction_id IN (${ids.map(() => '?').join(', ')})
           ORDER BY created_at, id`,
        ids,
      )),
    );
  }
  return rows;
}

async function ownerTransactions(
  ids: readonly string[],
): Promise<Map<string, OwnerTransaction>> {
  const result = new Map<string, OwnerTransaction>();
  for (const chunk of chunks(ids)) {
    const { data } = await aqlQuery(
      q('transactions')
        .filter({ id: { $oneof: chunk } })
        .select([
          'id',
          'date',
          'amount',
          'notes',
          { payee: 'payee.name' },
          { category: 'category.name' },
          { account: 'account.name' },
        ])
        .options({ splits: 'all' }),
    );
    for (const row of data as OwnerTransaction[]) {
      result.set(row.id, row);
    }
  }
  return result;
}

// Lists the attachments of the transactions `query` matches, ready to export:
// oldest transaction first, each attachment once, with a unique export name.
// Only reads rows; the UI reads each file with `attachment-read`, the same
// check as viewing one attachment. `hasServerFiles` says whether any of
// them are stored on the sync server.
export async function listAttachmentsForExport(
  query: Query,
): Promise<{ entries: AttachmentExportEntry[]; hasServerFiles: boolean }> {
  const ownerIds = await ownerIdsOf(query);
  if (ownerIds.length === 0) {
    return { entries: [], hasServerFiles: false };
  }

  const attachments = await attachmentsOfTransactions(ownerIds);
  if (attachments.length === 0) {
    return { entries: [], hasServerFiles: false };
  }

  const owners = await ownerTransactions([
    ...new Set(attachments.map(a => a.transaction_id)),
  ]);

  const withOwner = attachments
    .map(attachment => ({
      attachment,
      owner: owners.get(attachment.transaction_id),
    }))
    .filter(
      (
        item,
      ): item is {
        attachment: DbTransactionAttachment;
        owner: OwnerTransaction;
      } => item.owner != null,
    )
    .sort(
      (a, b) =>
        a.owner.date.localeCompare(b.owner.date) ||
        a.owner.id.localeCompare(b.owner.id) ||
        a.attachment.created_at - b.attachment.created_at,
    );

  const usedNames = new Set<string>();
  const entries = withOwner.map(({ attachment, owner }) => ({
    attachmentId: attachment.id,
    transactionId: owner.id,
    exportName: makeAttachmentExportName(
      {
        date: owner.date,
        payee: owner.payee,
        amount: owner.amount,
        originalName: attachment.file_name,
      },
      usedNames,
    ),
    originalName: attachment.file_name,
    size: attachment.size,
    date: owner.date,
    payee: owner.payee,
    category: owner.category,
    account: owner.account,
    notes: owner.notes,
    amount: owner.amount,
  }));
  return {
    entries,
    hasServerFiles: withOwner.some(
      ({ attachment }) => attachment.storage === 'server',
    ),
  };
}

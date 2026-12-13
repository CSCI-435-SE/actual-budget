import { aqlQuery } from '#server/aql';
import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import { conditionsToAQL } from '#server/transactions/transaction-rules';
import { q } from '#shared/query';
import type { RuleConditionEntity } from '#types/models';

import { app } from './app';

const createFilter = app.handlers['filter-create'];

beforeEach(async () => {
  await global.emptyDatabase()();
  await loadMappings();
});

describe('saved filters', () => {
  it('keeps a has_attachment filter working after it is saved and loaded', async () => {
    const account = await db.insertAccount({ name: 'bank' });
    await db.insertTransaction({
      id: 'with',
      date: '2026-04-01',
      account,
      amount: -1250,
    });
    await db.insertTransaction({
      id: 'without',
      date: '2026-04-02',
      account,
      amount: -500,
    });
    db.runQuery(
      `INSERT INTO transaction_attachments
         (id, transaction_id, file_name, mime_type, size, storage, created_at, tombstone)
         VALUES ('a1', 'with', 'receipt.pdf', 'application/pdf', 1, 'local', 0, 0)`,
    );

    const conditions: RuleConditionEntity[] = [
      { field: 'has_attachment', op: 'is', value: true },
    ];
    const id = await createFilter({
      state: { name: 'Receipts', conditions, conditionsOp: 'and' },
      filters: [],
    });

    // Loaded the same way the UI loads saved filters (useTransactionFilters)
    const { data } = await aqlQuery(
      q('transaction_filters').filter({ id }).select('*'),
    );
    expect(data).toHaveLength(1);
    expect(data[0].conditions_op).toBe('and');
    expect(data[0].conditions).toEqual(conditions);

    const { filters } = conditionsToAQL(data[0].conditions);
    const { data: matched } = await aqlQuery(
      q('transactions').filter({ $and: filters }).select('id'),
    );
    expect(matched).toEqual([{ id: 'with' }]);
  });
});

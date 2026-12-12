// @ts-strict-ignore
import { stringify as csvStringify } from 'csv-stringify/sync';

import { aqlQuery } from '#server/aql';
import { attachmentsOfTransactions } from '#server/attachments/export';
import { integerToAmount } from '#shared/util';

const FORMULA_TRIGGERS = /^[=+\-@\t\r]/;

const csvStringifyOptions = {
  header: true,
  cast: {
    string: (value: string) =>
      FORMULA_TRIGGERS.test(value) ? "'" + value : value,
  },
};

// The attachment file names of each transaction, joined with `; `. A split's
// attachments are stored on its parent, so a child row shows them only when
// its parent isn't part of the export.
async function attachmentNamesByRow(
  rows: Array<{ id?: string; isChild?: boolean; parentId?: string | null }>,
): Promise<Array<string>> {
  const exportedIds = new Set(rows.map(row => row.id).filter(Boolean));
  const ownerIds = rows.map(row => {
    if (!row.isChild) {
      return row.id ?? null;
    }
    return row.parentId && !exportedIds.has(row.parentId) ? row.parentId : null;
  });

  const ids = [...new Set(ownerIds.filter(Boolean))];
  if (ids.length === 0) {
    return rows.map(() => '');
  }

  const names = new Map<string, string[]>();
  for (const attachment of await attachmentsOfTransactions(ids)) {
    const list = names.get(attachment.transaction_id) ?? [];
    list.push(attachment.file_name);
    names.set(attachment.transaction_id, list);
  }
  return ownerIds.map(id => (id ? (names.get(id) ?? []).join('; ') : ''));
}

export async function exportToCSV(
  transactions,
  accounts,
  categoryGroups,
  payees,
) {
  const accountNamesById = accounts.reduce((reduced, { id, name }) => {
    reduced[id] = name;
    return reduced;
  }, {});

  const categoryNamesById = categoryGroups.reduce(
    (reduced, { name, categories: subCategories }) => {
      subCategories.forEach(
        subCategory =>
          (reduced[subCategory.id] = `${name}: ${subCategory.name}`),
      );
      return reduced;
    },
    {},
  );

  const payeeNamesById = payees.reduce((reduced, { id, name }) => {
    reduced[id] = name;
    return reduced;
  }, {});

  const attachmentNames = await attachmentNamesByRow(
    transactions.map(({ id, is_child, parent_id }) => ({
      id,
      isChild: !!is_child,
      parentId: parent_id,
    })),
  );

  const transactionsForExport = transactions.map(
    (
      { account, date, payee, notes, category, amount, cleared, reconciled },
      index,
    ) => ({
      Account: accountNamesById[account],
      Date: date,
      Payee: payeeNamesById[payee],
      Notes: notes,
      Category: categoryNamesById[category],
      Amount: amount == null ? 0 : integerToAmount(amount),
      Cleared: cleared,
      Reconciled: reconciled,
      Attachments: attachmentNames[index],
    }),
  );

  return csvStringify(transactionsForExport, csvStringifyOptions);
}

export async function exportQueryToCSV(query) {
  const { data: transactions } = await aqlQuery(
    query
      .select([
        { Id: 'id' },
        { Account: 'account.name' },
        { Date: 'date' },
        { Payee: 'payee.name' },
        { ParentId: 'parent_id' },
        { IsParent: 'is_parent' },
        { IsChild: 'is_child' },
        { SortOrder: 'sort_order' },
        { Notes: 'notes' },
        { CategoryGroup: 'category.group.name' },
        { Category: 'category.name' },
        { Amount: 'amount' },
        { Cleared: 'cleared' },
        { Reconciled: 'reconciled' },
      ])
      .options({ splits: 'all' }),
  );

  // initialize a map to allow splits to have correct number of split from
  const parentsChildCount: Map<number, number> = new Map();
  const childSplitOrder: Map<number, number> = new Map();

  // find children, their order, and total # siblings
  for (const trans of transactions) {
    if (trans.IsChild) {
      let childNumber = parentsChildCount.get(trans.ParentId) || 0;
      childNumber++;
      childSplitOrder.set(trans.Id, childNumber);
      parentsChildCount.set(trans.ParentId, childNumber);
    }
  }

  const attachmentNames = await attachmentNamesByRow(
    transactions.map(trans => ({
      id: trans.Id,
      isChild: !!trans.IsChild,
      parentId: trans.ParentId,
    })),
  );

  // map final properties for export and grab the child count for splits from their parent transaction
  const transactionsForExport = transactions.map((trans, index) => {
    return {
      Account: trans.Account,
      Date: trans.Date,
      Payee: trans.Payee,
      Notes: trans.IsParent
        ? '(SPLIT INTO ' +
          parentsChildCount.get(trans.Id) +
          ') ' +
          (trans.Notes || '')
        : trans.IsChild
          ? '(SPLIT ' +
            childSplitOrder.get(trans.Id) +
            ' OF ' +
            parentsChildCount.get(trans.ParentId) +
            ') ' +
            (trans.Notes || '')
          : trans.Notes,
      Category_Group: trans.CategoryGroup,
      Category: trans.Category,
      Amount: trans.IsParent
        ? 0
        : trans.Amount == null
          ? 0
          : integerToAmount(trans.Amount),
      Split_Amount: trans.IsParent ? integerToAmount(trans.Amount) : 0,
      Cleared:
        trans.Reconciled === true
          ? 'Reconciled'
          : trans.Cleared === true
            ? 'Cleared'
            : 'Not cleared',
      Attachments: attachmentNames[index],
    };
  });

  return csvStringify(transactionsForExport, csvStringifyOptions);
}

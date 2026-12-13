import type {
  balanceTypeOpType,
  GroupedEntity,
  LegendEntity,
} from '@actual-app/core/types/models';
import { describe, expect, it } from 'vitest';

import { shadeColor } from '#components/reports/shadeColor';
import { calculateLegend } from '#components/reports/spreadsheets/calculateLegend';
import { splitSubcategoryRows } from '#components/reports/spreadsheets/subcategories';

import { buildCategoryGroupRings, buildSubcategoryRings } from './donutRings';
import type { DonutRings, DonutSlice } from './donutRings';

// A report row with the given amounts, in cents; the rest are zero.
function makeRow(
  id: string,
  name: string,
  amounts: Partial<Record<balanceTypeOpType, number>>,
  extra: Partial<GroupedEntity> = {},
): GroupedEntity {
  return {
    id,
    name,
    intervalData: [],
    totalAssets: 0,
    totalDebts: 0,
    totalTotals: 0,
    netAssets: 0,
    netDebts: 0,
    totalBudgeted: 0,
    ...amounts,
    ...extra,
  };
}

// A parent's report row, split the way custom reports split it. `own` is
// what the parent holds itself; its row adds up all of them.
function makeParentRow(
  own: GroupedEntity,
  subcategories: GroupedEntity[],
  balanceTypeOp: balanceTypeOpType,
): GroupedEntity {
  const total = (op: balanceTypeOpType) =>
    [own, ...subcategories].reduce((sum, row) => sum + row[op], 0);
  return {
    ...own,
    totalAssets: total('totalAssets'),
    totalDebts: total('totalDebts'),
    totalTotals: total('totalTotals'),
    netAssets: total('netAssets'),
    netDebts: total('netDebts'),
    totalBudgeted: total('totalBudgeted'),
    subcategories: splitSubcategoryRows({
      parent: own,
      subcategories,
      calculate: row => row,
      showEmpty: false,
      balanceTypeOp,
      sortByOp: 'desc',
    }),
  };
}

// The rings of a custom report split by category, with its real legend.
function getRings(rows: GroupedEntity[], balanceTypeOp: balanceTypeOpType) {
  const legend = calculateLegend(
    [],
    rows,
    'Category',
    'DonutGraph',
    balanceTypeOp,
  );
  return {
    legend,
    rings: buildSubcategoryRings({ rows, legend, balanceTypeOp }),
  };
}

function getPieces(rings: DonutRings | null, names: string[]) {
  return (rings?.outer ?? []).filter(piece => names.includes(piece.name));
}

const sumOf = (slices: DonutSlice[]) =>
  slices.reduce((sum, slice) => sum + slice.value, 0);

// Food spent 45.00 itself and 42.50 through its subcategory Dining Out;
// Clothing has no subcategories and spent 30.00.
const food = makeParentRow(
  makeRow('food', 'Food', { totalDebts: -4500 }),
  [makeRow('dining', 'Dining Out', { totalDebts: -4250 })],
  'totalDebts',
);
const clothing = makeRow('clothing', 'Clothing', { totalDebts: -3000 });

describe('buildSubcategoryRings', () => {
  it('keeps a single ring when no category is split', () => {
    expect(getRings([clothing], 'totalDebts').rings).toBeNull();
  });

  it.each(['totalTotals', 'netDebts', 'netAssets'] as const)(
    'keeps a single ring for the %s balance type',
    balanceTypeOp => {
      expect(getRings([food, clothing], balanceTypeOp).rings).toBeNull();
    },
  );

  it.each(['totalDebts', 'totalAssets', 'totalBudgeted'] as const)(
    'shows two rings for the %s balance type',
    balanceTypeOp => {
      const parent = makeParentRow(
        makeRow('food', 'Food', { [balanceTypeOp]: 4500 }),
        [makeRow('dining', 'Dining Out', { [balanceTypeOp]: 4250 })],
        balanceTypeOp,
      );
      expect(getRings([parent], balanceTypeOp).rings).not.toBeNull();
    },
  );

  it('keeps the inner ring as the single ring is today', () => {
    const { legend, rings } = getRings([food, clothing], 'totalDebts');
    expect(rings?.inner).toEqual([
      {
        name: 'Food',
        value: 8750,
        color: legend[0].color,
        id: 'food',
        uncategorizedId: undefined,
        field: 'category',
        includeSubcategories: true,
      },
      {
        name: 'Clothing',
        value: 3000,
        color: legend[1].color,
        id: 'clothing',
        uncategorizedId: undefined,
        field: 'category',
        includeSubcategories: true,
      },
    ]);
  });

  it("splits a category into its own piece and its subcategories', adding up to its slice", () => {
    const { rings } = getRings([food, clothing], 'totalDebts');
    const pieces = getPieces(rings, ['Not in a subcategory', 'Dining Out']);

    // Payments are drawn as positive amounts, like the inner slice.
    expect(pieces.map(({ name, value }) => ({ name, value }))).toEqual([
      { name: 'Not in a subcategory', value: 4500 },
      { name: 'Dining Out', value: 4250 },
    ]);
    expect(sumOf(pieces)).toBe(rings?.inner[0].value);
    // Both rings add up to the same total, so every slice lines up.
    expect(sumOf(rings?.outer ?? [])).toBe(sumOf(rings?.inner ?? []));
  });

  it("puts a category's own piece first, then its subcategories in legend order", () => {
    const parent = makeParentRow(
      makeRow('food', 'Food', { totalDebts: -500 }),
      [
        makeRow('groceries', 'Groceries', { totalDebts: -1000 }),
        makeRow('dining', 'Dining Out', { totalDebts: -4250 }),
      ],
      'totalDebts',
    );
    const { legend, rings } = getRings([parent], 'totalDebts');

    expect(rings?.outer.map(piece => piece.name)).toEqual(
      legend[0].subcategories?.map(entry => entry.name),
    );
    expect(rings?.outer.map(piece => piece.name)).toEqual([
      'Not in a subcategory',
      'Dining Out',
      'Groceries',
    ]);
  });

  it('colors the pieces as the legend does, so they match the bar graphs', () => {
    const { legend, rings } = getRings([food, clothing], 'totalDebts');
    const [own, diningOut] = getPieces(rings, [
      'Not in a subcategory',
      'Dining Out',
    ]);
    const foodLegend = legend[0];

    expect(own.color).toBe(foodLegend.color);
    expect(diningOut.color).toBe(
      foodLegend.subcategories?.find(entry => entry.name === 'Dining Out')
        ?.color,
    );
    expect(diningOut.color).not.toBe(foodLegend.color);
  });

  it('gives a category without subcategories one full-size piece in its color', () => {
    const { legend, rings } = getRings([food, clothing], 'totalDebts');
    expect(getPieces(rings, ['Clothing'])).toEqual([
      {
        name: 'Clothing',
        value: 3000,
        color: legend[1].color,
        id: 'clothing',
        uncategorizedId: undefined,
        field: 'category',
        includeSubcategories: true,
      },
    ]);
  });

  it("doesn't draw pieces with no amount", () => {
    const nothingOfItsOwn = makeParentRow(
      makeRow('food', 'Food', { totalDebts: 0 }),
      [makeRow('dining', 'Dining Out', { totalDebts: -4250 })],
      'totalDebts',
    );
    const { rings } = getRings([nothingOfItsOwn], 'totalDebts');
    expect(rings?.outer.map(({ name, value }) => ({ name, value }))).toEqual([
      { name: 'Dining Out', value: 4250 },
    ]);
  });

  it("doesn't draw a subcategory with spending but nothing budgeted", () => {
    // The row is kept because of its spending, but under Budgeted it has
    // no amount to draw.
    const parent = makeParentRow(
      makeRow('food', 'Food', { totalBudgeted: 40000 }),
      [
        makeRow('dining', 'Dining Out', {
          totalBudgeted: 0,
          totalDebts: -4250,
        }),
      ],
      'totalBudgeted',
    );
    const { rings } = getRings([parent], 'totalBudgeted');
    expect(rings?.outer.map(({ name, value }) => ({ name, value }))).toEqual([
      { name: 'Unallocated', value: 40000 },
    ]);
  });

  // An unchecked subcategory is left out of its parent's row by the report
  // itself (see subcategories.test.ts, "gives an unchecked subcategory no
  // segment"), so the donut never sees it.
  it('keeps a category whole when all its subcategories are unchecked', () => {
    // Restaurants has subcategories, but none is checked, so its row has
    // none, the same as a category without subcategories. Food is split,
    // so the donut has two rings.
    const restaurants = makeRow('restaurants', 'Restaurants', {
      totalDebts: -2500,
    });
    const { rings } = getRings([food, restaurants], 'totalDebts');

    expect(rings?.inner[1]).toMatchObject({
      name: 'Restaurants',
      value: 2500,
    });
    expect(getPieces(rings, ['Restaurants'])).toEqual([rings?.inner[1]]);
  });

  it('gives a subcategory checked without its parent a slice and a full-size piece', () => {
    // Coffee's parent, Drinks, is unchecked, so Coffee has a row of its own.
    const coffee = makeRow('coffee', 'Coffee', { totalDebts: -1200 });
    const { rings } = getRings([food, coffee], 'totalDebts');

    expect(rings?.inner[1]).toMatchObject({ name: 'Coffee', value: 1200 });
    expect(getPieces(rings, ['Coffee'])).toEqual([rings?.inner[1]]);
  });

  it('keeps a budgeted category whole when its pieces have mixed signs', () => {
    // Food moved 50.00 out of its own budget and gave Dining Out 150.00.
    const parent = makeParentRow(
      makeRow('food', 'Food', { totalBudgeted: -5000 }),
      [makeRow('dining', 'Dining Out', { totalBudgeted: 15000 })],
      'totalBudgeted',
    );
    const { rings } = getRings([parent], 'totalBudgeted');

    expect(rings?.outer).toEqual(rings?.inner);
    expect(rings?.outer[0]).toMatchObject({ name: 'Food', value: 10000 });
  });

  it("opens each piece's own transactions", () => {
    const uncategorized = makeRow(
      '',
      'Uncategorized',
      { totalDebts: -2000 },
      { uncategorizedId: 'other' },
    );
    const { rings } = getRings([food, uncategorized], 'totalDebts');
    if (!rings) {
      throw new Error('Expected two rings');
    }
    const target = ({
      id,
      uncategorizedId,
      field,
      includeSubcategories,
    }: DonutSlice) => ({ id, uncategorizedId, field, includeSubcategories });

    // The category's slice: the category and its checked subcategories
    expect(target(rings.inner[0])).toEqual({
      id: 'food',
      uncategorizedId: undefined,
      field: 'category',
      includeSubcategories: true,
    });
    const [own, diningOut, uncategorizedPiece] = rings.outer.map(target);
    // The category's own piece: only its own transactions
    expect(own).toEqual({
      id: 'food',
      uncategorizedId: undefined,
      field: 'category',
      includeSubcategories: false,
    });
    // A subcategory's piece: only that subcategory
    expect(diningOut).toEqual({
      id: 'dining',
      uncategorizedId: undefined,
      field: 'category',
      includeSubcategories: true,
    });
    // A whole piece opens what its slice opens
    expect(uncategorizedPiece).toEqual({
      id: '',
      uncategorizedId: 'other',
      field: 'category',
      includeSubcategories: true,
    });
  });
});

describe('buildCategoryGroupRings', () => {
  const groceries = makeRow('groceries', 'Groceries', { totalDebts: -3000 });
  const dining = makeRow('dining', 'Dining Out', { totalDebts: -1000 });
  const rent = makeRow('rent', 'Rent', { totalDebts: 0 });
  // A group's own totals include categories that aren't shown; the donut
  // adds up only the shown ones.
  const foodGroup = makeRow(
    'g-food',
    'Food',
    { totalDebts: -9999 },
    { categories: [groceries, dining] },
  );
  const billsGroup = makeRow(
    'g-bills',
    'Bills',
    { totalDebts: -5000 },
    { categories: [rent] },
  );
  const legend: LegendEntity[] = [
    { id: 'g-food', name: 'Food', color: '#336699', dataKey: 'g-food' },
    { id: 'g-bills', name: 'Bills', color: '#993366', dataKey: 'g-bills' },
  ];
  const rings = buildCategoryGroupRings({
    groupedData: [foodGroup, billsGroup],
    legend,
    balanceTypeOp: 'totalDebts',
  });

  it('draws each group as the sum of its shown categories, leaving out empty groups', () => {
    expect(rings.inner).toEqual([
      {
        name: 'Food',
        value: 4000,
        color: '#336699',
        id: 'g-food',
        uncategorizedId: undefined,
        field: 'group',
        includeSubcategories: true,
      },
    ]);
  });

  it("draws every category in a shade of its group's color", () => {
    expect(
      rings.outer.map(({ name, value, color, field }) => ({
        name,
        value,
        color,
        field,
      })),
    ).toEqual([
      {
        name: 'Groceries',
        value: 3000,
        color: shadeColor('#336699', 0.15),
        field: 'category',
      },
      {
        name: 'Dining Out',
        value: 1000,
        color: shadeColor('#336699', 0.4),
        field: 'category',
      },
      {
        name: 'Rent',
        value: 0,
        color: shadeColor('#993366', 0.15),
        field: 'category',
      },
    ]);
  });

  it('leaves the color out for a group the legend has no color for', () => {
    const { inner, outer } = buildCategoryGroupRings({
      groupedData: [foodGroup],
      legend: [],
      balanceTypeOp: 'totalDebts',
    });
    expect(inner[0].color).toBeUndefined();
    expect(outer.every(piece => piece.color === undefined)).toBe(true);
  });
});

import type {
  balanceTypeOpType,
  GroupedEntity,
  LegendEntity,
} from '@actual-app/core/types/models';

import { shadeColor } from '#components/reports/shadeColor';
import {
  getSegmentKey,
  showsSubcategorySegments,
} from '#components/reports/spreadsheets/subcategories';

// One piece of a donut ring: what it's called and how big it is, its
// color, and which transactions clicking it opens.
export type DonutSlice = {
  name: string;
  value: number;
  // Left out when the legend has no color for it; the graph then uses
  // its default fill.
  color?: string;
  id?: string;
  uncategorizedId?: GroupedEntity['uncategorizedId'];
  field: 'category' | 'group';
  // False for the piece holding only a category's own transactions.
  includeSubcategories: boolean;
};

// A two-ring donut. The outer ring divides each inner slice into pieces,
// in the same order, so that every inner slice lines up with its pieces.
export type DonutRings = {
  inner: DonutSlice[];
  outer: DonutSlice[];
};

// The amount a donut draws for a row. Payments are stored as negative
// amounts and drawn as positive ones. (Subtracting from 0 rather than
// multiplying by -1 keeps a zero payment at 0 instead of -0.)
export function getDonutValue(
  row: Record<balanceTypeOpType, number>,
  balanceTypeOp: balanceTypeOpType,
): number {
  if (balanceTypeOp === 'totalDebts' || balanceTypeOp === 'netDebts') {
    return 0 - row[balanceTypeOp];
  }
  return row[balanceTypeOp];
}

// Split by category: categories inside, and outside each category's own
// transactions plus a piece per checked subcategory, in the colors and
// order calculateLegend gave them (the same as the Stacked Bar segments).
// `rows` and `legend` are a custom report's `data` and `legend`, which
// line up by index. Null when the donut should stay a single ring: no
// category is split, or the balance type's pieces wouldn't add up.
export function buildSubcategoryRings({
  rows,
  legend,
  balanceTypeOp,
}: {
  rows: GroupedEntity[];
  legend: LegendEntity[];
  balanceTypeOp: balanceTypeOpType;
}): DonutRings | null {
  if (
    !showsSubcategorySegments(balanceTypeOp) ||
    !rows.some(row => row.subcategories?.length)
  ) {
    return null;
  }

  const inner = rows.map(
    (row, index): DonutSlice => ({
      name: row.name,
      value: getDonutValue(row, balanceTypeOp),
      color: legend[index]?.color,
      id: row.id,
      uncategorizedId: row.uncategorizedId,
      field: 'category',
      includeSubcategories: true,
    }),
  );

  const outer = rows.flatMap((row, index) => {
    const whole = inner[index];
    const pieces = (legend[index]?.subcategories ?? [])
      .map((entry): DonutSlice => {
        const segment = row.subcategories?.find(
          s => getSegmentKey(s) === entry.dataKey,
        );
        return {
          name: entry.name,
          value: segment ? getDonutValue(segment, balanceTypeOp) : 0,
          color: entry.color,
          id: entry.id ?? undefined,
          field: 'category',
          // A subcategory has no subcategories of its own, so this only
          // narrows the category's own piece.
          includeSubcategories: !entry.isUnallocated,
        };
      })
      .filter(piece => piece.value !== 0);

    // A piece whose sign differs from the whole would be drawn backwards
    // over its neighbor, so such a category stays whole, as does one
    // without subcategories.
    const hasMixedSigns = pieces.some(
      piece => Math.sign(piece.value) !== Math.sign(whole.value),
    );
    return pieces.length === 0 || hasMixedSigns ? [whole] : pieces;
  });

  return { inner, outer };
}

// Split by category group: groups inside, each group's categories
// outside, in shades of the group's color.
export function buildCategoryGroupRings({
  groupedData,
  legend,
  balanceTypeOp,
}: {
  groupedData: GroupedEntity[];
  legend: LegendEntity[];
  balanceTypeOp: balanceTypeOpType;
}): DonutRings {
  const colors = getCategoryGroupColors(groupedData, legend);

  // A group is drawn as the sum of the categories shown in it.
  const groups = groupedData
    .map(group => {
      const categories = group.categories ?? [];
      const sum = (op: balanceTypeOpType) =>
        categories.reduce((total, category) => total + category[op], 0);
      return {
        ...group,
        totalAssets: sum('totalAssets'),
        totalDebts: sum('totalDebts'),
        totalTotals: sum('totalTotals'),
        netAssets: sum('netAssets'),
        netDebts: sum('netDebts'),
      };
    })
    .filter(group => getDonutValue(group, balanceTypeOp) !== 0);

  const toSlice =
    (field: DonutSlice['field']) =>
    (row: GroupedEntity): DonutSlice => ({
      name: row.name,
      value: getDonutValue(row, balanceTypeOp),
      color: colors.get(row.id ?? row.name ?? ''),
      id: row.id,
      uncategorizedId: row.uncategorizedId,
      field,
      includeSubcategories: true,
    });

  return {
    inner: groups.map(toSlice('group')),
    outer: groupedData
      .flatMap(group => group.categories ?? [])
      .map(toSlice('category')),
  };
}

// Each group's legend color, and a shade of it for each of its
// categories, by id.
function getCategoryGroupColors(
  groupedData: GroupedEntity[],
  legend: LegendEntity[],
): Map<string, string> {
  const legendById = new Map<string, string>();
  for (const entry of legend) {
    if (entry.id != null) {
      legendById.set(entry.id, entry.color);
    }
  }

  const colors = new Map<string, string>();
  for (const group of groupedData) {
    const groupColor = group.id ? legendById.get(group.id) : undefined;
    if (!groupColor) {
      continue;
    }
    colors.set(group.id, groupColor);

    const categories = group.categories ?? [];
    categories.forEach((category, index) => {
      if (!category.id) {
        return;
      }
      const shade = 0.15 + (index / Math.max(categories.length, 1)) * 0.5;
      colors.set(category.id, shadeColor(groupColor, shade));
    });
  }
  return colors;
}

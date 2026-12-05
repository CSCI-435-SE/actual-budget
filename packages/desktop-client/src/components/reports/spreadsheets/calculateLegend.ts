import { theme } from '@actual-app/components/theme';
import type {
  balanceTypeOpType,
  GroupedEntity,
  IntervalEntity,
  LegendEntity,
} from '@actual-app/core/types/models';

import { getColorScale } from '#components/reports/chart-theme';
import { getSubcategoryColors } from '#components/reports/shadeColor';

import { getSegmentKey } from './subcategories';

export function calculateLegend(
  intervalData: IntervalEntity[],
  calcDataFiltered: GroupedEntity[],
  groupBy: string,
  graphType?: string,
  balanceTypeOp?: balanceTypeOpType,
): LegendEntity[] {
  const colorScale = getColorScale('qualitative');
  const chooseData =
    groupBy === 'Interval'
      ? intervalData.map(c => {
          return { name: c.date, id: null, data: c };
        })
      : calcDataFiltered.map(c => {
          return { name: c.name, id: c.id, data: c };
        });

  function getColor(data: IntervalEntity | GroupedEntity, index: number) {
    if (graphType === 'DonutGraph') {
      return colorScale[index % colorScale.length];
    }

    if (groupBy === 'Interval') {
      if (balanceTypeOp === 'totalDebts') {
        return theme.reportsNumberNegative;
      }

      if (balanceTypeOp === 'netDebts') {
        return theme.reportsNumberNegative;
      }

      if (
        balanceTypeOp === 'totalTotals' ||
        balanceTypeOp === 'totalBudgeted'
      ) {
        const total =
          balanceTypeOp === 'totalBudgeted'
            ? data.totalBudgeted
            : data.totalTotals;

        if (total < 0) {
          return theme.reportsNumberNegative;
        }

        return theme.reportsNumberPositive;
      }

      if (balanceTypeOp === 'totalAssets' || balanceTypeOp === 'netAssets') {
        return theme.reportsNumberPositive;
      }

      return theme.reportsChartFill;
    }

    return colorScale[index % colorScale.length];
  }

  const legend: LegendEntity[] = chooseData.map((item, index) => {
    const color = getColor(item.data, index);
    const subcategories =
      'subcategories' in item.data ? item.data.subcategories : undefined;
    return {
      id: item.id || '',
      name: item.name || '',
      color,
      dataKey: item.id || item.name || '', // Use id for unique data lookup
      uncategorizedId:
        'uncategorizedId' in item.data ? item.data.uncategorizedId : undefined,
      ...(subcategories?.length && {
        subcategories: getSegmentLegend(subcategories, color),
      }),
    };
  });
  return legend;
}

// Legend entries for the segments of a parent's bar, from the bottom of
// the bar up: the parent's own amounts in the parent's color, then each
// subcategory in its own shade of it. Every graph colors a subcategory
// from here, so it looks the same in all of them.
function getSegmentLegend(
  segments: GroupedEntity[],
  parentColor: string,
): LegendEntity[] {
  const own = segments.filter(segment => segment.isUnallocated);
  const subcategories = segments.filter(segment => !segment.isUnallocated);
  const shades = getSubcategoryColors(parentColor, subcategories.length);

  return [
    ...own.map(segment => ({ segment, color: parentColor })),
    ...subcategories.map((segment, index) => ({
      segment,
      color: shades[index],
    })),
  ].map(({ segment, color }) => ({
    id: segment.id,
    name: segment.name,
    color,
    dataKey: getSegmentKey(segment),
    ...(segment.isUnallocated && { isUnallocated: true }),
  }));
}

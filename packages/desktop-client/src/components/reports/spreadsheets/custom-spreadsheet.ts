import { send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';
import type {
  AccountEntity,
  balanceTypeOpType,
  CategoryEntity,
  CategoryGroupEntity,
  DataEntity,
  GroupedEntity,
  IntervalEntity,
  PayeeEntity,
  RuleConditionEntity,
  sortByOpType,
} from '@actual-app/core/types/models';
import type { SyncedPrefs } from '@actual-app/core/types/prefs';
import * as d from 'date-fns';

import {
  categoryLists,
  getIntervalFormat,
  groupBySelections,
  ReportOptions,
} from '#components/reports/ReportOptions';
import type {
  QueryDataEntity,
  UncategorizedEntity,
} from '#components/reports/ReportOptions';
import type { useSpreadsheet } from '#hooks/useSpreadsheet';

import { calculateLegend } from './calculateLegend';
import { fetchSpreadsheetQueryData } from './fetchSpreadsheetQueryData';
import { filterEmptyRows } from './filterEmptyRows';
import { filterHiddenItems } from './filterHiddenItems';
import { recalculate } from './recalculate';
import { sortData } from './sortData';
import {
  expandReportConditions,
  getNestedSubcategoryIds,
  getRolledUpCategoryIds,
  getRolledUpSubcategoryIdsByParent,
  getSegmentKey,
  getSelectedCategoryIds,
  getSubcategoryIdsByParent,
  splitSubcategoryRows,
} from './subcategories';
import {
  determineIntervalRange,
  trimIntervalDataToRange,
  trimIntervalsToRange,
} from './trimIntervals';

export type createCustomSpreadsheetProps = {
  startDate: string;
  endDate: string;
  interval: string;
  categories: { list: CategoryEntity[]; grouped: CategoryGroupEntity[] };
  budgetType?: SyncedPrefs['budgetType'];
  conditions: RuleConditionEntity[];
  conditionsOp: string;
  showEmpty: boolean;
  showOffBudget: boolean;
  showHiddenCategories: boolean;
  showUncategorized: boolean;
  trimIntervals: boolean;
  groupBy?: string;
  balanceTypeOp?: balanceTypeOpType;
  sortByOp?: sortByOpType;
  payees?: PayeeEntity[];
  accounts?: AccountEntity[];
  graphType?: string;
  firstDayOfWeekIdx?: SyncedPrefs['firstDayOfWeekIdx'];
  dateFormat?: SyncedPrefs['dateFormat'];
};

export function createCustomSpreadsheet({
  startDate,
  endDate,
  interval,
  categories,
  budgetType = 'envelope',
  conditions = [],
  conditionsOp,
  showEmpty,
  showOffBudget,
  showHiddenCategories,
  showUncategorized,
  trimIntervals,
  groupBy = '',
  balanceTypeOp = 'totalDebts',
  sortByOp = 'desc',
  payees = [],
  accounts = [],
  graphType,
  firstDayOfWeekIdx,
  dateFormat,
}: createCustomSpreadsheetProps) {
  const [categoryList, categoryGroup] = categoryLists(categories);

  const [groupByList, groupByLabel]: [
    groupByList: UncategorizedEntity[],
    groupByLabel: 'category' | 'categoryGroup' | 'payee' | 'account',
  ] = groupBySelections(groupBy, categoryList, categoryGroup, payees, accounts);

  // By category, a parent's row includes its selected subcategories, which
  // then get no row of their own. Every amount lands in exactly one row, so
  // the graphs and totals built from these rows never count a subcategory
  // twice.
  const subcategoryIdsByParent =
    groupByLabel === 'category'
      ? getRolledUpSubcategoryIdsByParent(
          getSubcategoryIdsByParent(categories.grouped),
          getSelectedCategoryIds(conditions, categories.list),
        )
      : new Map<string, string[]>();
  const nestedSubcategoryIds = getNestedSubcategoryIds(subcategoryIdsByParent);
  const rowItems = groupByList.filter(
    item => !nestedSubcategoryIds.has(item.id),
  );

  return async (
    spreadsheet: ReturnType<typeof useSpreadsheet>,
    setData: (data: DataEntity) => void,
  ) => {
    if (groupByList.length === 0) {
      setData({
        data: [],
        intervalData: [],
        legend: [],
        startDate,
        endDate,
        totalAssets: 0,
        totalDebts: 0,
        netAssets: 0,
        netDebts: 0,
        totalTotals: 0,
        totalBudgeted: 0,
      });
      return;
    }

    const reportConditions = expandReportConditions(
      conditions,
      categories.grouped,
    );
    const { filters } = await send('make-filters-from-conditions', {
      conditions: reportConditions.filter(cond => !cond.customName),
    });
    const conditionsOpKey = conditionsOp === 'or' ? '$or' : '$and';

    let assets: QueryDataEntity[];
    let debts: QueryDataEntity[];

    ({ assets, debts } = await fetchSpreadsheetQueryData({
      balanceTypeOp,
      startDate,
      endDate,
      interval,
      categories: categories.list,
      categoryGroups: categories.grouped,
      conditions: reportConditions,
      conditionsOp,
      conditionsOpKey,
      filters,
      budgetType,
    }));

    if (interval === 'Weekly' && balanceTypeOp !== 'totalBudgeted') {
      debts = debts.map(d => {
        return {
          ...d,
          date: monthUtils.weekFromDate(d.date, firstDayOfWeekIdx),
        };
      });
      assets = assets.map(d => {
        return {
          ...d,
          date: monthUtils.weekFromDate(d.date, firstDayOfWeekIdx),
        };
      });
    }

    const intervals =
      interval === 'Weekly'
        ? monthUtils.weekRangeInclusive(startDate, endDate, firstDayOfWeekIdx)
        : monthUtils[
            ReportOptions.intervalRange.get(interval) || 'rangeInclusive'
          ](startDate, endDate);

    let totalAssets = 0;
    let totalDebts = 0;
    let netAssets = 0;
    let netDebts = 0;

    const groupsByCategory =
      groupByLabel === 'category' || groupByLabel === 'categoryGroup';

    const intervalData = intervals.reduce(
      (arr: IntervalEntity[], intervalItem, index) => {
        let perIntervalAssets = 0;
        let perIntervalDebts = 0;
        let perIntervalNetAssets = 0;
        let perIntervalNetDebts = 0;
        let perIntervalTotals = 0;
        const stacked: Record<string, number> = {};

        rowItems.map(item => {
          let stackAmounts = 0;
          const categoryIds = getRolledUpCategoryIds(
            item.id,
            subcategoryIdsByParent,
          );
          const matchesItem = (row: QueryDataEntity) =>
            categoryIds
              ? categoryIds.includes(row.category)
              : row[groupByLabel] === (item.id ?? null) ||
                (item.uncategorized_id && groupsByCategory);

          const intervalAssets = filterHiddenItems(
            item,
            assets,
            showOffBudget,
            showHiddenCategories,
            showUncategorized,
            groupsByCategory,
          )
            .filter(asset => asset.date === intervalItem && matchesItem(asset))
            .reduce((a, v) => a + v.amount, 0);
          perIntervalAssets += intervalAssets;

          const intervalDebts = filterHiddenItems(
            item,
            debts,
            showOffBudget,
            showHiddenCategories,
            showUncategorized,
            groupsByCategory,
          )
            .filter(debt => debt.date === intervalItem && matchesItem(debt))
            .reduce((a, v) => a + v.amount, 0);
          perIntervalDebts += intervalDebts;

          const netAmounts = intervalAssets + intervalDebts;

          if (balanceTypeOp === 'totalAssets') {
            stackAmounts += intervalAssets;
          }
          if (balanceTypeOp === 'totalDebts') {
            stackAmounts += Math.abs(intervalDebts);
          }
          if (balanceTypeOp === 'netAssets') {
            stackAmounts += netAmounts > 0 ? netAmounts : 0;
          }
          if (balanceTypeOp === 'netDebts') {
            stackAmounts = netAmounts < 0 ? Math.abs(netAmounts) : 0;
          }
          if (
            balanceTypeOp === 'totalTotals' ||
            balanceTypeOp === 'totalBudgeted'
          ) {
            stackAmounts += netAmounts;
          }

          // Use id as key to prevent collisions when categories have the same name
          stacked[item.id || item.name] = stackAmounts;

          perIntervalTotals += netAmounts;

          return null;
        });
        perIntervalNetAssets = perIntervalTotals > 0 ? perIntervalTotals : 0;
        perIntervalNetDebts = perIntervalTotals < 0 ? perIntervalTotals : 0;
        totalAssets += perIntervalAssets;
        totalDebts += perIntervalDebts;
        netAssets += perIntervalNetAssets;
        netDebts += perIntervalNetDebts;

        arr.push({
          date: d.format(
            d.parseISO(intervalItem),
            getIntervalFormat(interval, dateFormat),
          ),
          ...stacked,
          intervalStartDate: index === 0 ? startDate : intervalItem,
          intervalEndDate:
            index + 1 === intervals.length
              ? endDate
              : monthUtils.subDays(intervals[index + 1], 1),
          totalAssets: perIntervalAssets,
          totalDebts: perIntervalDebts,
          netAssets: perIntervalNetAssets,
          netDebts: perIntervalNetDebts,
          // `totalBudgeted` intentionally mirrors `totalTotals`; the difference is
          // the underlying dataset when `balanceTypeOp === 'totalBudgeted'`.
          totalTotals: perIntervalTotals,
          totalBudgeted: perIntervalTotals,
        });

        return arr;
      },
      [],
    );

    const calculateItem = (item: UncategorizedEntity, categoryIds?: string[]) =>
      recalculate({
        item,
        intervals,
        assets,
        debts,
        groupByLabel,
        showOffBudget,
        showHiddenCategories,
        showUncategorized,
        startDate,
        endDate,
        categoryIds,
      });

    // A parent's row also carries the segments its bar is split into, the
    // same rows the Table shows under it. They're for display only; the
    // totals above and below add up top-level rows alone.
    const calcData: GroupedEntity[] = rowItems.map(item => {
      const calc = calculateItem(
        item,
        getRolledUpCategoryIds(item.id, subcategoryIdsByParent),
      );
      const subcategoryIds = item.id
        ? subcategoryIdsByParent.get(item.id)
        : undefined;
      if (!subcategoryIds) {
        return calc;
      }
      return {
        ...calc,
        subcategories: splitSubcategoryRows({
          parent: item,
          subcategories: groupByList.filter(cat =>
            subcategoryIds.includes(cat.id),
          ),
          calculate: cat => calculateItem(cat),
          showEmpty,
          balanceTypeOp,
          sortByOp,
        }),
      };
    });

    // Each interval also holds every segment's amount, so a stacked graph
    // can draw it. The rows were added up over the same intervals, so they
    // line up by index.
    calcData.forEach(row =>
      row.subcategories?.forEach(segment => {
        const segmentKey = getSegmentKey(segment);
        segment.intervalData.forEach((segmentInterval, index) => {
          Object.assign(intervalData[index], {
            [segmentKey]: getStackedAmount(segmentInterval, balanceTypeOp),
          });
        });
      }),
    );

    // Budgeted reports also compare with what was spent. It's added up
    // from the rows above, which are top-level only, so each category's
    // spending is counted once.
    const isBudgeted = balanceTypeOp === 'totalBudgeted';
    if (isBudgeted) {
      intervalData.forEach((intervalItem, index) => {
        intervalItem.totalSpent = calcData.reduce(
          (sum, row) => sum + (row.intervalData[index]?.totalSpent ?? 0),
          0,
        );
      });
    }
    const totalSpent = calcData.reduce(
      (sum, row) => sum + (row.totalSpent ?? 0),
      0,
    );

    // First, filter rows so trimming reflects the visible dataset
    const calcDataFiltered = calcData.filter(i =>
      filterEmptyRows({ showEmpty, data: i, balanceTypeOp }),
    );

    // Determine interval range across filtered groups and main intervalData
    const { startIndex, endIndex } = determineIntervalRange(
      calcDataFiltered,
      intervalData,
      trimIntervals,
      balanceTypeOp,
    );

    // Trim only if enabled
    const trimmedIntervalData = trimIntervals
      ? trimIntervalDataToRange(intervalData, startIndex, endIndex)
      : intervalData;

    if (trimIntervals) {
      // Keep group data in sync with the trimmed range
      trimIntervalsToRange(calcDataFiltered, startIndex, endIndex);
    }

    const sortedCalcDataFiltered = [...calcDataFiltered].sort(
      sortData({ balanceTypeOp, sortByOp }),
    );

    const legend = calculateLegend(
      trimmedIntervalData,
      sortedCalcDataFiltered,
      groupBy,
      graphType,
      balanceTypeOp,
    );

    setData({
      data: sortedCalcDataFiltered,
      intervalData: trimmedIntervalData,
      legend,
      startDate,
      endDate,
      totalAssets,
      totalDebts,
      netAssets,
      netDebts,
      // `totalBudgeted` intentionally mirrors `totalTotals`; the difference is
      // the underlying dataset when `balanceTypeOp === 'totalBudgeted'`.
      totalTotals: totalAssets + totalDebts,
      totalBudgeted: totalAssets + totalDebts,
      ...(isBudgeted && { totalSpent }),
    });
  };
}

// The amount a stacked graph draws for one interval of a row, the same
// way each row's amount is worked out for `intervalData` above: payments
// and net payments as positive amounts, net amounts clamped at zero.
function getStackedAmount(
  interval: IntervalEntity,
  balanceTypeOp: balanceTypeOpType,
): number {
  if (balanceTypeOp === 'totalDebts' || balanceTypeOp === 'netDebts') {
    return Math.abs(interval[balanceTypeOp]);
  }
  return interval[balanceTypeOp];
}

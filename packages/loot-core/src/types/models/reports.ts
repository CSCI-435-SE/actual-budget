import type { RuleConditionEntity } from './rule';

export type CustomReportEntity = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isDateStatic: boolean;
  dateRange: string;
  mode: string;
  groupBy: string;
  interval: string;
  balanceType: string;
  sortBy?: sortByOpType;
  showEmpty: boolean;
  showOffBudget: boolean;
  showHiddenCategories: boolean;
  includeCurrentInterval: boolean;
  showUncategorized: boolean;
  trimIntervals: boolean;
  showTrendLines: boolean;
  graphType: string;
  conditions?: RuleConditionEntity[];
  conditionsOp: 'and' | 'or';
  metadata?: GroupedEntity;
  tombstone?: boolean;
};

export type balanceTypeOpType =
  | 'totalAssets'
  | 'totalDebts'
  | 'totalTotals'
  | 'netAssets'
  | 'netDebts'
  | 'totalBudgeted';

export type sortByOpType = 'asc' | 'desc' | 'name' | 'budget';

export type SpendingMonthEntity = Record<
  string | number,
  {
    cumulative: number;
    daily: number;
    date: string;
    month: string;
  }
>;

export type SpendingDataEntity = {
  date: string;
  totalAssets: number;
  totalDebts: number;
  totalTotals: number;
  cumulative: number;
};

export type SpendingEntity = {
  intervalData: {
    months: SpendingMonthEntity;
    day: string;
    average: number;
    compare: number;
    compareTo: number;
    budget: number;
  }[];
  averageRange?: {
    startMonth: string | null;
    endMonth: string | null;
    months: string[];
  };
  startDate?: string;
  endDate?: string;
  totalDebts: number;
  totalAssets: number;
  totalTotals: number;
};

export type DataEntity = {
  data?: GroupedEntity[];
  intervalData: IntervalEntity[];
  groupedData?: GroupedEntity[] | null;
  legend?: LegendEntity[];
  startDate?: string;
  endDate?: string;
  totalDebts: number;
  totalAssets: number;
  netAssets: number;
  netDebts: number;
  totalTotals: number;
  totalBudgeted: number;
  // What was spent from the budgeted categories; only set by Budgeted
  // reports, so they can compare it with what was budgeted.
  totalSpent?: number;
};

export type LegendEntity = {
  name: string;
  id: string | null;
  color: string;
  dataKey: string; // Uses id for unique data lookup when categories have same name
  uncategorizedId?: 'off_budget' | 'transfer' | 'other' | 'all';
  // On a category that has subcategories: an entry for each segment of
  // its bar, the category's own amounts first (in the category's color,
  // marked isUnallocated), then each subcategory in a shade of it. The
  // dataKey of each is the key its amounts are stored under in
  // `intervalData`.
  subcategories?: LegendEntity[];
  isUnallocated?: boolean;
};

export type IntervalEntity = {
  date: string;
  change?: number;
  intervalStartDate?: string;
  intervalEndDate?: string;
  totalAssets: number;
  totalDebts: number;
  netAssets: number;
  netDebts: number;
  totalTotals: number;
  totalBudgeted: number;
  // Only set by Budgeted reports; see DataEntity.totalSpent.
  totalSpent?: number;
};

export type GroupedEntity = {
  id: string;
  name: string;
  uncategorizedId?: 'off_budget' | 'transfer' | 'other' | 'all';
  date?: string;
  intervalData: IntervalEntity[];
  totalAssets: number;
  totalDebts: number;
  totalTotals: number;
  netAssets: number;
  netDebts: number;
  totalBudgeted: number;
  // Only set by Budgeted reports; see DataEntity.totalSpent.
  totalSpent?: number;
  categories?: GroupedEntity[];
  // On a category that has subcategories: a row for each checked one,
  // then one for what the category holds itself (marked isUnallocated).
  // Built by splitSubcategoryRows. Together they add up to the category's
  // own amounts, which already include all of them, so they're for
  // display only and must never be added into a total. In custom reports,
  // each interval in `intervalData` of the report also holds every
  // segment's amount under getSegmentKey(row); those are display-only too.
  subcategories?: GroupedEntity[];
  // Marks the row holding a parent category's own amounts, apart from
  // what its subcategories hold.
  isUnallocated?: boolean;
};

export type Interval = {
  interval: string;
};

export type CustomReportData = {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  date_static: number;
  date_range: string;
  mode: string;
  group_by: string;
  sort_by: sortByOpType;
  balance_type: string;
  show_empty: number;
  show_offbudget: number;
  show_hidden: number;
  include_current: number;
  show_uncategorized: number;
  trim_intervals: number;
  show_trend_lines: number;
  graph_type: string;
  conditions?: RuleConditionEntity[];
  conditions_op: 'and' | 'or';
  metadata?: GroupedEntity;
  interval: string;
  color_scheme?: string;
};

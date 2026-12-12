// @ts-strict-ignore
import React, { useState } from 'react';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import { AlignedText } from '@actual-app/components/aligned-text';
import { theme } from '@actual-app/components/theme';
import type {
  balanceTypeOpType,
  DataEntity,
  GroupedEntity,
  IntervalEntity,
  LegendEntity,
  RuleConditionEntity,
} from '@actual-app/core/types/models';
import { css } from '@emotion/css';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Rectangle,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { BarShapeProps } from 'recharts';

import { FinancialText } from '#components/FinancialText';
import { useRechartsAnimation } from '#components/reports/chart-theme';
import { Container } from '#components/reports/Container';
import { getCustomTick } from '#components/reports/getCustomTick';
import {
  getSegmentKey,
  showsSubcategorySegments,
} from '#components/reports/spreadsheets/subcategories';
import { useAccounts } from '#hooks/useAccounts';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import type { FormatType } from '#hooks/useFormat';
import { useNavigate } from '#hooks/useNavigate';
import { usePrivacyMode } from '#hooks/usePrivacyMode';

import { adjustTextSize } from './adjustTextSize';
import { renderCustomLabel } from './renderCustomLabel';
import { SegmentLabel } from './SegmentLabel';
import { showActivity } from './showActivity';

type PayloadChild = {
  props: {
    name: string;
    fill: string;
  };
};

type PayloadItem = {
  payload: {
    name: string;
    totalAssets: number;
    totalDebts: number;
    netAssets: number;
    netDebts: number;
    totalTotals: number;
    totalBudgeted: number;
    networth: number;
    totalChange: number;
    children: [PayloadChild];
  };
};

type CustomTooltipProps = {
  active?: boolean;
  payload?: PayloadItem[];
  balanceTypeOp?: balanceTypeOpType;
  yAxis?: string;
  format: (value: unknown, type: FormatType) => string;
  getSegments: (row: GroupedEntity) => LegendEntity[];
};

const CustomTooltip = ({
  active,
  payload,
  balanceTypeOp,
  yAxis,
  format,
  getSegments,
}: CustomTooltipProps) => {
  const { t } = useTranslation();

  if (active && payload && payload.length) {
    const row = payload[0].payload as unknown as GroupedEntity;
    // From the top of the bar down, like the bar itself.
    const segments = getSegments(row)
      .map(segment => ({
        segment,
        amount:
          row.subcategories?.find(s => getSegmentKey(s) === segment.dataKey)?.[
            balanceTypeOp
          ] ?? 0,
      }))
      .filter(({ amount }) => amount !== 0)
      .reverse();

    return (
      <div
        className={css({
          zIndex: 1000,
          pointerEvents: 'none',
          borderRadius: 2,
          boxShadow: '0 1px 6px rgba(0, 0, 0, .20)',
          backgroundColor: theme.menuBackground,
          color: theme.menuItemText,
          padding: 10,
        })}
      >
        <div>
          <div style={{ marginBottom: 10 }}>
            <strong>{payload[0].payload[yAxis]}</strong>
          </div>
          {segments.length > 0 && (
            <div style={{ lineHeight: 1.5, marginBottom: 5 }}>
              {segments.map(({ segment, amount }) => (
                <AlignedText
                  key={segment.dataKey}
                  left={
                    <SegmentLabel name={segment.name} color={segment.color} />
                  }
                  right={
                    <FinancialText>{format(amount, 'financial')}</FinancialText>
                  }
                />
              ))}
            </div>
          )}
          <div style={{ lineHeight: 1.5 }}>
            {['totalAssets', 'totalTotals', 'totalBudgeted'].includes(
              balanceTypeOp,
            ) && (
              <AlignedText
                left={t('Assets:')}
                right={
                  <FinancialText>
                    {format(payload[0].payload.totalAssets, 'financial')}
                  </FinancialText>
                }
              />
            )}
            {['totalDebts', 'totalTotals', 'totalBudgeted'].includes(
              balanceTypeOp,
            ) && (
              <AlignedText
                left={t('Debts:')}
                right={
                  <FinancialText>
                    {format(payload[0].payload.totalDebts, 'financial')}
                  </FinancialText>
                }
              />
            )}
            {['netAssets'].includes(balanceTypeOp) && (
              <AlignedText
                left={t('Net Assets:')}
                right={
                  <FinancialText>
                    {format(payload[0].payload.netAssets, 'financial')}
                  </FinancialText>
                }
              />
            )}
            {['netDebts'].includes(balanceTypeOp) && (
              <AlignedText
                left={t('Net Debts:')}
                right={
                  <FinancialText>
                    {format(payload[0].payload.netDebts, 'financial')}
                  </FinancialText>
                }
              />
            )}
            {['totalTotals', 'totalBudgeted'].includes(balanceTypeOp) && (
              <AlignedText
                left={
                  balanceTypeOp === 'totalBudgeted' ? t('Budgeted:') : t('Net:')
                }
                right={
                  <FinancialText as="strong">
                    {format(
                      balanceTypeOp === 'totalBudgeted'
                        ? payload[0].payload.totalBudgeted
                        : payload[0].payload.totalTotals,
                      'financial',
                    )}
                  </FinancialText>
                }
              />
            )}
          </div>
        </div>
      </div>
    );
  }
};

const customLabel = (props, typeOp, format) => {
  const calcX = props.x + props.width / 2;
  const calcY = props.y - (props.value > 0 ? 15 : -15);
  const textAnchor = 'middle';
  const display =
    props.value !== 0 && `${format(props.value, 'financial-no-decimals')}`;
  const textSize = adjustTextSize({
    sized: props.width,
    type:
      typeOp === 'totalTotals' || typeOp === 'totalBudgeted'
        ? 'default'
        : 'variable',
    values: props.value,
  });

  return renderCustomLabel(calcX, calcY, textAnchor, display, textSize);
};

type ReportDrilldownPayload = Pick<GroupedEntity, 'uncategorizedId'>;

function hasUncategorizedId(value: unknown): value is ReportDrilldownPayload {
  return (
    value !== null && typeof value === 'object' && 'uncategorizedId' in value
  );
}

type BarGraphProps = {
  style?: CSSProperties;
  data: DataEntity;
  filters: RuleConditionEntity[];
  groupBy: string;
  balanceTypeOp: balanceTypeOpType;
  compact?: boolean;
  viewLabels: boolean;
  showHiddenCategories?: boolean;
  showOffBudget?: boolean;
  showTooltip?: boolean;
};

export function BarGraph({
  style,
  data,
  filters,
  groupBy,
  balanceTypeOp,
  compact,
  viewLabels,
  showHiddenCategories,
  showOffBudget,
  showTooltip = true,
}: BarGraphProps) {
  const animationProps = useRechartsAnimation();
  const navigate = useNavigate();
  const { data: categories = { grouped: [], list: [] } } = useCategories();
  const { data: accounts = [] } = useAccounts();
  const privacyMode = usePrivacyMode();
  const format = useFormat();

  const [pointer, setPointer] = useState('');

  const yAxis = groupBy === 'Interval' ? 'date' : 'name';
  const splitData = groupBy === 'Interval' ? 'intervalData' : 'data';
  const labelsMargin = viewLabels ? 30 : 0;

  const getVal = obj => {
    if (['totalDebts', 'netDebts'].includes(balanceTypeOp)) {
      return -1 * obj[balanceTypeOp];
    }

    return obj[balanceTypeOp];
  };

  const longestLabelLength = data[splitData]
    .map(c => c[yAxis])
    .reduce((acc, cur) => (cur.length > acc ? cur.length : acc), 0);

  const largestValue = data[splitData]
    .map(c => c[balanceTypeOp])
    .reduce((acc, cur) => (Math.abs(cur) > Math.abs(acc) ? cur : acc), 0);

  const leftMargin = Math.abs(largestValue) > 1000000 ? 20 : 0;

  // Split by category, a parent's bar is stacked from its own amounts and
  // each of its checked subcategories', in the colors calculateLegend gave
  // them. The legend lines up with the rows of `data.data`.
  const legend = data.legend ?? [];
  const showSegments =
    groupBy === 'Category' &&
    showsSubcategorySegments(balanceTypeOp) &&
    legend.some(entry => entry.subcategories?.length);
  const isSplit = (row: GroupedEntity) =>
    showSegments && (row.subcategories?.length ?? 0) > 0;
  const getSegments = (row: GroupedEntity): LegendEntity[] =>
    isSplit(row)
      ? (legend.find(entry => entry.id === row.id)?.subcategories ?? [])
      : [];
  const getSegmentVal = (row: GroupedEntity, segmentKey: string) => {
    const segment = row.subcategories?.find(
      s => getSegmentKey(s) === segmentKey,
    );
    return segment ? getVal(segment) : 0;
  };
  // Every subcategory gets a series of its own, only ever filled in on its
  // parent's row. They follow the order of the legend, so each parent's
  // segments are stacked in the same order as its legend entries.
  const subcategorySegments = showSegments
    ? legend.flatMap(entry =>
        (entry.subcategories ?? []).filter(segment => !segment.isUnallocated),
      )
    : [];
  // A thin line in the page's color keeps neighboring shades apart.
  const segmentDivider = { stroke: theme.pageBackground, strokeWidth: 1 };

  const openActivity = (
    id: string,
    uncategorizedId: ReportDrilldownPayload['uncategorizedId'],
    includeSubcategories = true,
  ) =>
    ((compact && showTooltip) || !compact) &&
    groupBy !== 'Interval' &&
    showActivity({
      navigate,
      categories,
      accounts,
      balanceTypeOp,
      filters,
      showHiddenCategories,
      showOffBudget,
      type: 'totals',
      startDate: data.startDate,
      endDate: data.endDate,
      field: groupBy.toLowerCase(),
      id,
      uncategorizedId,
      includeSubcategories,
    });

  const barPointerProps = {
    onMouseLeave: () => setPointer(''),
    onMouseEnter: () => groupBy !== 'Interval' && setPointer('pointer'),
  };

  return (
    <Container
      style={{
        ...style,
        ...(compact && { height: 'auto' }),
      }}
    >
      {(width, height) =>
        data[splitData] && (
          <div>
            {!compact && <div style={{ marginTop: '15px' }} />}
            <BarChart<GroupedEntity | IntervalEntity>
              responsive
              width={width}
              height={height}
              stackOffset="sign"
              data={data[splitData]}
              style={{ cursor: pointer }}
              margin={{
                top: labelsMargin,
                right: 0,
                left: leftMargin,
                bottom: 0,
              }}
            >
              {showTooltip && (
                <Tooltip
                  cursor={{ fill: 'transparent' }}
                  content={
                    <CustomTooltip
                      balanceTypeOp={balanceTypeOp}
                      yAxis={yAxis}
                      format={format}
                      getSegments={getSegments}
                    />
                  }
                  isAnimationActive={false}
                />
              )}
              {!compact && <CartesianGrid strokeDasharray="3 3" />}
              {!compact && (
                <XAxis
                  dataKey={yAxis}
                  angle={-35}
                  height={Math.sqrt(longestLabelLength) * 25}
                  tick={{ fill: theme.pageText, textAnchor: 'end' }}
                  tickLine={{ stroke: theme.pageText }}
                />
              )}
              {!compact && (
                <YAxis
                  tickFormatter={value =>
                    getCustomTick(
                      format(value, 'financial-no-decimals'),
                      privacyMode,
                    )
                  }
                  tick={{ fill: theme.pageText }}
                  tickLine={{ stroke: theme.pageText }}
                  tickSize={0}
                />
              )}
              {!compact && <ReferenceLine y={0} stroke={theme.pageTextLight} />}
              {/* A split parent's own amounts, at the bottom of its bar */}
              <Bar
                dataKey={val =>
                  isSplit(val)
                    ? getSegmentVal(
                        val,
                        getSegmentKey({ id: val.id, isUnallocated: true }),
                      )
                    : getVal(val)
                }
                stackId="a"
                {...animationProps}
                {...barPointerProps}
                onClick={item => {
                  const itemPayload = hasUncategorizedId(item.payload)
                    ? item.payload
                    : undefined;

                  // Only the parent's own transactions, not its
                  // subcategories', which have segments of their own.
                  return openActivity(
                    item.id,
                    itemPayload?.uncategorizedId,
                    !isSplit(item.payload),
                  );
                }}
                shape={(props: BarShapeProps) => (
                  <Rectangle
                    {...props}
                    fill={legend[props.index]?.color ?? props.fill ?? undefined}
                    {...(isSplit(props.payload) && segmentDivider)}
                  />
                )}
              >
                {viewLabels && !compact && !showSegments && (
                  <LabelList
                    dataKey={val => getVal(val)}
                    content={e => customLabel(e, balanceTypeOp, format)}
                  />
                )}
              </Bar>
              {subcategorySegments.map(segment => (
                <Bar
                  key={segment.dataKey}
                  name={segment.name}
                  dataKey={val => getSegmentVal(val, segment.dataKey)}
                  stackId="a"
                  fill={segment.color}
                  {...segmentDivider}
                  {...animationProps}
                  {...barPointerProps}
                  onClick={() => openActivity(segment.id, undefined)}
                />
              ))}
              {/* The total of a split bar is labeled once, above the whole
                  bar: a hidden copy of the bar on an axis of its own carries
                  the label without drawing anything. */}
              {viewLabels && !compact && showSegments && (
                <XAxis xAxisId="totals" dataKey={yAxis} hide />
              )}
              {viewLabels && !compact && showSegments && (
                <Bar
                  xAxisId="totals"
                  dataKey={val => getVal(val)}
                  {...animationProps}
                  shape={() => <g />}
                >
                  <LabelList
                    dataKey={val => getVal(val)}
                    content={e => customLabel(e, balanceTypeOp, format)}
                  />
                </Bar>
              )}
            </BarChart>
          </div>
        )
      }
    </Container>
  );
}

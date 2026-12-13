// @ts-strict-ignore
import React, { useState } from 'react';
import type { CSSProperties } from 'react';

import { theme } from '@actual-app/components/theme';
import type {
  balanceTypeOpType,
  DataEntity,
  GroupedEntity,
  IntervalEntity,
  RuleConditionEntity,
} from '@actual-app/core/types/models';
import { Pie, PieChart, Sector } from 'recharts';
import type { PieSectorDataItem, PieSectorShapeProps } from 'recharts';

import { FinancialText } from '#components/FinancialText';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useRechartsAnimation } from '#components/reports/chart-theme';
import { Container } from '#components/reports/Container';
import { useAccounts } from '#hooks/useAccounts';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { useNavigate } from '#hooks/useNavigate';
import { isTouchDevice } from '#util/isTouchDevice';

import { adjustTextSize } from './adjustTextSize';
import {
  buildCategoryGroupRings,
  buildSubcategoryRings,
  getDonutValue,
} from './donutRings';
import type { DonutRings } from './donutRings';
import { renderCustomLabel } from './renderCustomLabel';
import { showActivity } from './showActivity';

const RADIAN = Math.PI / 180;

type ClickablePieItem = PieSectorDataItem &
  Partial<Pick<GroupedEntity, 'id' | 'uncategorizedId'>>;

// ---------------------------------------------------------------------------
// Dimension helpers
// ---------------------------------------------------------------------------

type DonutDimensions = {
  chartInnerRadius: number;
  chartMidRadius: number;
  chartOuterRadius: number;
  compact: boolean;
};

const getDonutDimensions = (
  width: number,
  height: number,
  twoRings: boolean,
): DonutDimensions => {
  const minDim = Math.min(width, height);
  const compact = height <= 300 || width <= 300;
  return {
    chartInnerRadius: minDim * (twoRings && compact ? 0.16 : 0.2),
    chartMidRadius: minDim * (compact ? 0.27 : 0.31),
    chartOuterRadius: minDim * (compact ? 0.36 : 0.42),
    compact,
  };
};

// ---------------------------------------------------------------------------
// Active shapes
// ---------------------------------------------------------------------------

type ActiveShapeProps = {
  cx: number;
  cy: number;
  midAngle: number;
  innerRadius: number;
  outerRadius: number;
  startAngle: number;
  endAngle: number;
  fill: string;
  payload: { name?: string; date?: string };
  percent: number;
  value: number;
  expandInward: boolean;
  chartInnerRadius: number;
  chartMidRadius: number;
  chartOuterRadius: number;
};

const ActiveShapeMobile = ({
  cx,
  cy,
  innerRadius,
  outerRadius,
  startAngle,
  endAngle,
  fill,
  payload,
  percent,
  value,
  expandInward,
  chartInnerRadius,
  chartOuterRadius,
}: ActiveShapeProps) => {
  const format = useFormat();
  // Fix 2: guard against undefined payload.name and payload.date
  const yAxis = payload.name ?? payload.date ?? '';

  const expansionInner = expandInward ? chartInnerRadius - 4 : outerRadius + 2;
  const expansionOuter = expandInward ? chartInnerRadius - 2 : outerRadius + 4;
  const ey = cy + chartOuterRadius * Math.sin(-RADIAN * 240) - 5;

  return (
    <g>
      <text
        x={cx}
        y={cy + chartOuterRadius * Math.sin(-RADIAN * 270) + 17}
        textAnchor="middle"
        fill={fill}
      >
        {yAxis}
      </text>
      <PrivacyFilter>
        <FinancialText
          as="text"
          x={cx + chartOuterRadius * Math.cos(-RADIAN * 240) - 30}
          y={ey}
          textAnchor="end"
          fill={fill}
        >
          {format(value, 'financial')}
        </FinancialText>
        <text
          x={cx + chartOuterRadius * Math.cos(-RADIAN * 330) + 10}
          y={ey}
          textAnchor="start"
          fill="#999"
        >
          {`${(percent * 100).toFixed(2)}%`}
        </text>
      </PrivacyFilter>
      <Sector
        cx={cx}
        cy={cy}
        innerRadius={innerRadius}
        outerRadius={outerRadius}
        startAngle={startAngle}
        endAngle={endAngle}
        fill={fill}
      />
      <Sector
        cx={cx}
        cy={cy}
        startAngle={startAngle}
        endAngle={endAngle}
        innerRadius={expansionInner}
        outerRadius={expansionOuter}
        fill={fill}
      />
    </g>
  );
};

const ActiveShapeDesktop = ({
  cx,
  cy,
  midAngle,
  innerRadius,
  outerRadius,
  startAngle,
  endAngle,
  fill,
  payload,
  percent,
  value,
  expandInward,
  chartInnerRadius,
}: ActiveShapeProps) => {
  const format = useFormat();
  // Fix 2: guard against undefined payload.name  and payload.date
  const yAxis = payload.name ?? payload.date ?? '';
  const sin = Math.sin(-RADIAN * midAngle);
  const cos = Math.cos(-RADIAN * midAngle);

  const expansionInner = expandInward ? chartInnerRadius - 10 : outerRadius + 6;
  const expansionOuter = expandInward ? chartInnerRadius - 6 : outerRadius + 10;

  const lineStart = expandInward
    ? chartInnerRadius - 20
    : chartInnerRadius - 10;
  const lineMid = chartInnerRadius * 0.7;
  const sx = cx + lineStart * cos;
  const sy = cy + lineStart * sin;
  const mx = cx + lineMid * cos;
  const my = cy + lineMid * sin;
  const ex = cx + (cos >= 0 ? 1 : -1) * yAxis.length * 4;
  const ey = cy + 8;
  const textAnchor = cos <= 0 ? 'start' : 'end';
  const labelX = ex + (cos <= 0 ? 1 : -1) * 16;

  return (
    <g>
      <Sector
        cx={cx}
        cy={cy}
        innerRadius={innerRadius}
        outerRadius={outerRadius}
        startAngle={startAngle}
        endAngle={endAngle}
        fill={fill}
      />
      <Sector
        cx={cx}
        cy={cy}
        startAngle={startAngle}
        endAngle={endAngle}
        innerRadius={expansionInner}
        outerRadius={expansionOuter}
        fill={fill}
      />
      <path
        d={`M${sx},${sy}L${mx},${my}L${ex},${ey}`}
        stroke={fill}
        fill="none"
      />
      <circle cx={ex} cy={ey} r={3} fill={fill} stroke="none" />
      <text x={labelX} y={ey} textAnchor={textAnchor} fill={fill}>
        {yAxis}
      </text>
      <PrivacyFilter>
        <FinancialText
          as="text"
          x={labelX}
          y={ey}
          dy={18}
          textAnchor={textAnchor}
          fill={fill}
        >
          {format(value, 'financial')}
        </FinancialText>
        <text x={labelX} y={ey} dy={36} textAnchor={textAnchor} fill="#999">
          {`(${(percent * 100).toFixed(2)}%)`}
        </text>
      </PrivacyFilter>
    </g>
  );
};

// ---------------------------------------------------------------------------
// Custom label
// ---------------------------------------------------------------------------

const customLabel = props => {
  const radius =
    props.innerRadius + (props.outerRadius - props.innerRadius) * 0.5;
  const size = props.cx > props.cy ? props.cy : props.cx;
  const calcX = props.cx + radius * Math.cos(-props.midAngle * RADIAN);
  const calcY = props.cy + radius * Math.sin(-props.midAngle * RADIAN);
  const textAnchor = calcX > props.cx ? 'start' : 'end';
  const display = props.value !== 0 && `${(props.percent * 100).toFixed(0)}%`;
  const textSize = adjustTextSize({ sized: size, type: 'donut' });
  const showLabel = props.percent;
  const showLabelThreshold = 0.05;
  const fill = theme.reportsInnerLabel;
  return renderCustomLabel(
    calcX,
    calcY,
    textAnchor,
    display,
    textSize,
    showLabel,
    showLabelThreshold,
    fill,
  );
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

type DonutGraphProps = {
  style?: CSSProperties;
  data: DataEntity;
  filters: RuleConditionEntity[];
  groupBy: string;
  balanceTypeOp: balanceTypeOpType;
  viewLabels: boolean;
  showHiddenCategories?: boolean;
  showOffBudget?: boolean;
  showTooltip?: boolean;
};

export function DonutGraph({
  style,
  data,
  filters,
  groupBy,
  balanceTypeOp,
  viewLabels,
  showHiddenCategories,
  showOffBudget,
  showTooltip = true,
}: DonutGraphProps) {
  const animationProps = useRechartsAnimation({ animationDuration: 500 });

  const yAxis = groupBy === 'Interval' ? 'date' : 'name';
  const splitData = groupBy === 'Interval' ? 'intervalData' : 'data';

  const navigate = useNavigate();
  const { data: categories = { grouped: [], list: [] } } = useCategories();
  const { data: accounts = [] } = useAccounts();
  const [pointer, setPointer] = useState('');

  const getVal = (obj: GroupedEntity | IntervalEntity) =>
    getDonutValue(obj, balanceTypeOp);

  const [activeIndex, setActiveIndex] = useState(0);
  const [activeInnerIndex, setActiveInnerIndex] = useState(0);
  const [activeOuterIndex, setActiveOuterIndex] = useState(0);
  const [activeRing, setActiveRing] = useState<'inner' | 'outer'>('outer');

  // Two rings: category groups around their categories, or categories
  // around their own transactions and checked subcategories. Null keeps
  // the single ring.
  const rings: DonutRings | null =
    groupBy === 'CategoryGroup' && data.groupedData?.length
      ? buildCategoryGroupRings({
          groupedData: data.groupedData,
          legend: data.legend ?? [],
          balanceTypeOp,
        })
      : groupBy === 'Category'
        ? buildSubcategoryRings({
            rows: data.data ?? [],
            legend: data.legend ?? [],
            balanceTypeOp,
          })
        : null;

  return (
    <Container style={style}>
      {(width, height) => {
        const { chartInnerRadius, chartMidRadius, chartOuterRadius, compact } =
          getDonutDimensions(width, height, !!rings);

        const showActiveShape = width >= 220 && height >= 130;

        // One ring of a two-ring donut. Both rings start and end at the
        // same angles and list their slices in the same order, so each
        // inner slice lines up with its outer pieces.
        const renderRing = (ring: 'inner' | 'outer') => {
          const slices = rings?.[ring] ?? [];
          const isInner = ring === 'inner';
          const isActiveSlice = (index: number) =>
            activeRing === ring &&
            index === (isInner ? activeInnerIndex : activeOuterIndex);
          const setActiveSlice = (index: number) => {
            if (isInner) {
              setActiveInnerIndex(index);
            } else {
              setActiveOuterIndex(index);
            }
            setActiveRing(ring);
          };

          return (
            <Pie
              key={ring}
              dataKey="value"
              nameKey="name"
              {...animationProps}
              animationBegin={100}
              data={slices}
              innerRadius={isInner ? chartInnerRadius : chartMidRadius}
              outerRadius={isInner ? chartMidRadius : chartOuterRadius}
              startAngle={90}
              endAngle={-270}
              // Only the outer ring is labeled, so labels don't overlap.
              labelLine={false}
              label={e =>
                !isInner && viewLabels && !compact ? customLabel(e) : null
              }
              shape={(props: PieSectorShapeProps) => {
                const { index } = props;
                const fill = slices[index]?.color ?? props.fill;
                if (isActiveSlice(index) && showActiveShape) {
                  return compact ? (
                    <ActiveShapeMobile
                      {...(props as unknown as ActiveShapeProps)}
                      fill={fill}
                      expandInward={isInner}
                      chartInnerRadius={chartInnerRadius}
                      chartMidRadius={chartMidRadius}
                      chartOuterRadius={chartOuterRadius}
                    />
                  ) : (
                    <ActiveShapeDesktop
                      {...(props as unknown as ActiveShapeProps)}
                      fill={fill}
                      expandInward={isInner}
                      chartInnerRadius={chartInnerRadius}
                      chartMidRadius={chartMidRadius}
                      chartOuterRadius={chartOuterRadius}
                    />
                  );
                }
                return <Sector {...props} fill={fill} />;
              }}
              onMouseLeave={() => setPointer('')}
              onMouseEnter={(_, index) => {
                if (!isTouchDevice()) {
                  setActiveSlice(index);
                  setPointer('pointer');
                }
              }}
              onClick={(_, index) => {
                // On touch screens the first tap selects a slice and the
                // second opens it.
                const wasActive = isActiveSlice(index);
                if (isTouchDevice()) {
                  setActiveSlice(index);
                }
                const slice = slices[index];
                if (
                  slice &&
                  (!isTouchDevice() || wasActive) &&
                  ((compact && showTooltip) || !compact)
                ) {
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
                    field: slice.field,
                    id: slice.id,
                    uncategorizedId: slice.uncategorizedId,
                    includeSubcategories: slice.includeSubcategories,
                  });
                }
              }}
            />
          );
        };

        // ---------------------------------------------------------------
        // Two-ring concentric donut (Category+Group, or Category with
        // checked subcategories)
        // ---------------------------------------------------------------
        if (rings) {
          return (
            <div>
              {!compact && <div style={{ marginTop: '15px' }} />}
              <PieChart
                responsive
                width={width}
                height={height}
                style={{ cursor: pointer }}
              >
                {renderRing('inner')}
                {renderRing('outer')}
              </PieChart>
            </div>
          );
        }

        // ---------------------------------------------------------------
        // Single-ring donut (all other groupBy modes)
        // ---------------------------------------------------------------
        return (
          data[splitData] && (
            <div>
              {!compact && <div style={{ marginTop: '15px' }} />}
              <PieChart
                responsive
                width={width}
                height={height}
                style={{ cursor: pointer }}
              >
                <Pie
                  dataKey={val => getVal(val)}
                  nameKey={yAxis}
                  {...animationProps}
                  animationBegin={100}
                  data={data[splitData]?.map(item => ({ ...item })) ?? []}
                  innerRadius={chartInnerRadius}
                  labelLine={false}
                  label={e =>
                    viewLabels && !compact ? customLabel(e) : <div />
                  }
                  startAngle={90}
                  endAngle={-270}
                  shape={(props: PieSectorShapeProps) => {
                    const { index } = props;
                    // Fix 3: optional chain data.legend to guard against undefined
                    const fill = data.legend?.[index]?.color ?? props.fill;
                    const isActive = index === activeIndex;
                    if (isActive && showActiveShape) {
                      return compact ? (
                        <ActiveShapeMobile
                          {...(props as unknown as ActiveShapeProps)}
                          fill={fill}
                          expandInward
                          chartInnerRadius={chartInnerRadius}
                          chartMidRadius={chartMidRadius}
                          chartOuterRadius={chartOuterRadius}
                        />
                      ) : (
                        <ActiveShapeDesktop
                          {...(props as unknown as ActiveShapeProps)}
                          fill={fill}
                          expandInward={false}
                          chartInnerRadius={chartInnerRadius}
                          chartMidRadius={chartMidRadius}
                          chartOuterRadius={chartOuterRadius}
                        />
                      );
                    }
                    return <Sector {...props} fill={fill} />;
                  }}
                  onMouseLeave={() => setPointer('')}
                  onMouseEnter={(_, index) => {
                    if (!isTouchDevice()) {
                      setActiveIndex(index);
                      if (groupBy !== 'Interval') {
                        setPointer('pointer');
                      }
                    }
                  }}
                  onClick={(item: ClickablePieItem, index) => {
                    if (isTouchDevice()) {
                      setActiveIndex(index);
                    }
                    if (
                      groupBy !== 'Interval' &&
                      (!isTouchDevice() || activeIndex === index) &&
                      ((compact && showTooltip) || !compact)
                    ) {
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
                        id: item.id,
                        uncategorizedId: item.uncategorizedId,
                      });
                    }
                  }}
                />
              </PieChart>
            </div>
          )
        );
      }}
    </Container>
  );
}

import type {
  GroupedEntity,
  IntervalEntity,
} from '@actual-app/core/types/models';
import { describe, expect, it } from 'vitest';

import { trimIntervalsToRange } from './trimIntervals';

function interval(date: string, totalDebts: number): IntervalEntity {
  return {
    date,
    totalAssets: 0,
    totalDebts,
    netAssets: 0,
    netDebts: totalDebts,
    totalTotals: totalDebts,
    totalBudgeted: totalDebts,
  };
}

function row(
  id: string,
  amounts: number[],
  extra: Partial<GroupedEntity> = {},
): GroupedEntity {
  const intervalData = amounts.map((amount, i) =>
    interval(`2026-0${i + 1}`, amount),
  );
  const total = amounts.reduce((sum, amount) => sum + amount, 0);
  return {
    id,
    name: id,
    intervalData,
    totalAssets: 0,
    totalDebts: total,
    netAssets: 0,
    netDebts: total,
    totalTotals: total,
    totalBudgeted: total,
    ...extra,
  };
}

describe('trimIntervalsToRange', () => {
  it("trims a parent's segments along with the parent", () => {
    // Nothing in January or April; Food spends in February and March.
    const food = row('food', [0, -1000, -3000, 0], {
      subcategories: [
        row('restaurants', [0, 0, -3000, 0]),
        row('food', [0, -1000, 0, 0], { isUnallocated: true }),
      ],
    });
    const rent = row('rent', [0, -5000, 0, 0]);

    trimIntervalsToRange([food, rent], 1, 2);

    const dates = (r: GroupedEntity) => r.intervalData.map(i => i.date);
    expect(dates(food)).toEqual(['2026-02', '2026-03']);
    expect(dates(rent)).toEqual(['2026-02', '2026-03']);
    expect(food.subcategories?.map(dates)).toEqual([
      ['2026-02', '2026-03'],
      ['2026-02', '2026-03'],
    ]);
    // The segments still line up with the parent's intervals.
    food.intervalData.forEach((parentInterval, i) => {
      const segmentSum = (food.subcategories ?? []).reduce(
        (sum, segment) => sum + segment.intervalData[i].totalDebts,
        0,
      );
      expect(segmentSum).toBe(parentInterval.totalDebts);
    });
  });

  it('empties the segments too when there is nothing to show', () => {
    const food = row('food', [-1000], {
      subcategories: [row('food', [-1000], { isUnallocated: true })],
    });

    trimIntervalsToRange([food], 1, 0);

    expect(food.intervalData).toEqual([]);
    expect(food.subcategories?.[0].intervalData).toEqual([]);
  });
});

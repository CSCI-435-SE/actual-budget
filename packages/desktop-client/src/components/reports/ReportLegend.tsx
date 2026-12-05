import React, { Fragment } from 'react';

import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { LegendEntity } from '@actual-app/core/types/models';

import { LegendItem } from './LegendItem';
import { ReportOptions } from './ReportOptions';

type ReportLegendProps = {
  legend?: LegendEntity[];
  groupBy: string;
  interval: string;
  // Lists each parent's subcategories indented under it, for graphs that
  // draw them as segments of the parent's bar.
  showSubcategories?: boolean;
};

export function ReportLegend({
  legend,
  groupBy,
  interval,
  showSubcategories = false,
}: ReportLegendProps) {
  return (
    <View
      style={{
        backgroundColor: theme.pageBackground,
        alignItems: 'center',
        flex: 1,
        overflowY: 'auto',
      }}
    >
      <Text
        style={{
          ...styles.largeText,
          alignItems: 'center',
          marginBottom: 2,
          fontWeight: 400,
          paddingTop: 10,
        }}
      >
        {groupBy === 'Interval'
          ? ReportOptions.intervalMap.get(interval)
          : groupBy}
      </Text>
      <View>
        {legend &&
          legend.map(item => {
            // The parent's own segment is drawn in the parent's color, so
            // the parent's entry already stands for it.
            const subcategories = showSubcategories
              ? (item.subcategories ?? []).filter(
                  subcategory => !subcategory.isUnallocated,
                )
              : [];
            return (
              <Fragment key={item.dataKey || item.name}>
                <LegendItem color={item.color} label={item.name} />
                {subcategories.map(subcategory => (
                  <LegendItem
                    key={subcategory.dataKey}
                    color={subcategory.color}
                    label={subcategory.name}
                    style={{ paddingTop: 0, paddingLeft: 30 }}
                  />
                ))}
              </Fragment>
            );
          })}
      </View>
    </View>
  );
}

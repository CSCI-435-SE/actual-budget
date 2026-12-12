import React from 'react';

// A segment's name in a graph tooltip, with a swatch of its color. Shades
// of a parent's color can be too light to read as text, so the color goes
// on the swatch and the name keeps the tooltip's text color.
export function SegmentLabel({ name, color }: { name: string; color: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
      <span
        style={{
          width: 10,
          height: 10,
          borderRadius: 2,
          flexShrink: 0,
          backgroundColor: color,
        }}
      />
      {name}
    </span>
  );
}

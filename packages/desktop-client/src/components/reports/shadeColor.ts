// Lightens a color toward white; `percent` runs from 0 (the color itself)
// to 1 (white). The mix is left to CSS, so it works on theme colors given
// as CSS variables and follows the theme when it changes.
export function shadeColor(color: string, percent: number): string {
  const whitePercent = Math.round(Math.min(1, Math.max(0, percent)) * 1000);
  return `color-mix(in srgb, ${color}, white ${whitePercent / 10}%)`;
}

const LIGHTEST_SUBCATEGORY_SHADE = 0.7;
const DARKEST_SUBCATEGORY_SHADE = 0.25;

// A shade of a parent category's color for each of `count` subcategories,
// spread evenly from darkest to lightest so that none of them matches the
// parent. There's no cap: with many subcategories the shades get closer
// together, and the graphs draw a divider between segments to keep
// neighbors apart.
export function getSubcategoryColors(color: string, count: number): string[] {
  if (count === 1) {
    return [
      shadeColor(
        color,
        (DARKEST_SUBCATEGORY_SHADE + LIGHTEST_SUBCATEGORY_SHADE) / 2,
      ),
    ];
  }
  return Array.from({ length: count }, (_, index) =>
    shadeColor(
      color,
      DARKEST_SUBCATEGORY_SHADE +
        (index / (count - 1)) *
          (LIGHTEST_SUBCATEGORY_SHADE - DARKEST_SUBCATEGORY_SHADE),
    ),
  );
}

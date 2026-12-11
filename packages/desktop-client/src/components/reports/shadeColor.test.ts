import { describe, expect, it } from 'vitest';

import { getSubcategoryColors, shadeColor } from './shadeColor';

// How much white a color from shadeColor is mixed with, from 0 to 1.
function whiteShare(color: string) {
  const match = /white (\d+(?:\.\d+)?)%\)$/.exec(color);
  if (!match) {
    throw new Error(`Not a shade: ${color}`);
  }
  return Number(match[1]) / 100;
}

describe('shadeColor', () => {
  it('mixes a color with white in CSS, keeping theme variables as they are', () => {
    expect(shadeColor('var(--color-chartQual1)', 0.25)).toBe(
      'color-mix(in srgb, var(--color-chartQual1), white 25%)',
    );
    expect(shadeColor('#336699', 0.5)).toBe(
      'color-mix(in srgb, #336699, white 50%)',
    );
  });

  it('keeps the amount of white between none and all of it', () => {
    expect(whiteShare(shadeColor('#336699', -1))).toBe(0);
    expect(whiteShare(shadeColor('#336699', 2))).toBe(1);
  });
});

describe('getSubcategoryColors', () => {
  const parent = 'var(--color-chartQual1)';

  it('gives a single subcategory one shade, lighter than its parent', () => {
    const [shade] = getSubcategoryColors(parent, 1);
    expect(whiteShare(shade)).toBeGreaterThan(0);
  });

  it.each([2, 3, 5, 8])(
    'spreads %i shades evenly, darkest first, none matching the parent',
    count => {
      const shares = getSubcategoryColors(parent, count).map(whiteShare);

      expect(shares).toHaveLength(count);
      // Every shade is lighter than the parent's own color, and they
      // stay in the same range however many there are.
      expect(Math.min(...shares)).toBe(0.25);
      expect(Math.max(...shares)).toBe(0.7);

      // Each step is the same size, so no two shades crowd together
      // (to within the 0.1% shadeColor rounds to).
      const steps = shares.slice(1).map((share, i) => share - shares[i]);
      const expectedStep = (0.7 - 0.25) / (count - 1);
      steps.forEach(step =>
        expect(Math.abs(step - expectedStep)).toBeLessThanOrEqual(0.001),
      );
    },
  );

  it('returns nothing when there are no subcategories', () => {
    expect(getSubcategoryColors(parent, 0)).toEqual([]);
  });
});

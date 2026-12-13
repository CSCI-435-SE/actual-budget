import type { CSSProperties } from 'react';

import { useGlobalPref } from '#hooks/useGlobalPref';

type AppBackgroundPreset = {
  image: string;
  size: string;
};

// Presets are built from theme color variables via color-mix so they adapt
// to whichever color palette (light, dark, midnight, custom) is active, and
// they stay low-contrast so text drawn over them remains readable.
function tint(colorVar: string, percent: number) {
  return `color-mix(in srgb, var(${colorVar}) ${percent}%, transparent)`;
}

export const appBackgroundPresets = {
  aurora: {
    image: [
      `radial-gradient(circle at 0% 0%, ${tint('--color-buttonPrimaryBackground', 22)}, transparent 55%)`,
      `radial-gradient(circle at 100% 100%, ${tint('--color-pageTextPositive', 18)}, transparent 55%)`,
    ].join(', '),
    size: 'auto',
  },
  horizon: {
    image: `linear-gradient(160deg, ${tint('--color-buttonPrimaryBackground', 16)} 0%, transparent 45%, ${tint('--color-pageTextPositive', 12)} 100%)`,
    size: 'auto',
  },
  dots: {
    image: `radial-gradient(${tint('--color-pageTextSubdued', 35)} 1px, transparent 1.5px)`,
    size: '18px 18px',
  },
  grid: {
    image: [
      `linear-gradient(${tint('--color-pageTextSubdued', 14)} 1px, transparent 1px)`,
      `linear-gradient(90deg, ${tint('--color-pageTextSubdued', 14)} 1px, transparent 1px)`,
    ].join(', '),
    size: '32px 32px',
  },
} satisfies Record<string, AppBackgroundPreset>;

export type AppBackgroundId = keyof typeof appBackgroundPresets | 'none';

function isPresetId(id: string): id is keyof typeof appBackgroundPresets {
  return Object.hasOwn(appBackgroundPresets, id);
}

// Spread into the style of any surface that paints `theme.pageBackground` so
// the chosen background shows through. `fixed` attachment keeps the pattern
// aligned across nested surfaces, making them look like one continuous layer.
export const appBackgroundStyle = {
  backgroundImage: 'var(--app-background-image, none)',
  backgroundSize: 'var(--app-background-size, auto)',
  backgroundAttachment: 'fixed',
} satisfies CSSProperties;

export function AppBackgroundStyle() {
  const [appBackground] = useGlobalPref('appBackground');
  const preset =
    appBackground && isPresetId(appBackground)
      ? appBackgroundPresets[appBackground]
      : null;

  const css = `:root {
    --app-background-image: ${preset ? preset.image : 'none'};
    --app-background-size: ${preset ? preset.size : 'auto'};
  }`;

  return <style id="app-background">{css}</style>;
}

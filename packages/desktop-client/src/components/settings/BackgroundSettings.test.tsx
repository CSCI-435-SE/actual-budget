import { MemoryRouter } from 'react-router';

import type { GlobalPrefs } from '@actual-app/core/types/prefs';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestAppStore, TestProviders } from '#mocks';
import { mergeGlobalPrefs } from '#prefs/prefsSlice';
import { appBackgroundPresets, AppBackgroundStyle } from '#style';

import { BackgroundSettings } from './BackgroundSettings';

const { mockSaveGlobalPref } = vi.hoisted(() => ({
  mockSaveGlobalPref: vi.fn(),
}));

// Replace only the backend save step: values are still read from and
// written to the real test Redux store, so AppBackgroundStyle reacts exactly
// as it does in the app.
vi.mock('#hooks/useGlobalPref', async () => {
  const { useDispatch, useSelector } = await import('#redux');
  const prefsSlice = await import('#prefs/prefsSlice');
  return {
    useGlobalPref: <K extends keyof GlobalPrefs>(prefName: K) => {
      const dispatch = useDispatch();
      const value = useSelector(state => state.prefs.global?.[prefName]);
      const setValue = (newValue: GlobalPrefs[K]) => {
        mockSaveGlobalPref({ [prefName]: newValue });
        dispatch(prefsSlice.mergeGlobalPrefs({ [prefName]: newValue }));
      };
      return [value, setValue];
    },
  };
});

function renderSettings(appBackground?: string) {
  const store = createTestAppStore();
  if (appBackground !== undefined) {
    store.dispatch(mergeGlobalPrefs({ appBackground }));
  }
  render(
    <TestProviders store={store}>
      <MemoryRouter>
        <AppBackgroundStyle />
        <BackgroundSettings />
      </MemoryRouter>
    </TestProviders>,
  );
  return store;
}

function backgroundCss() {
  return document.getElementById('app-background')?.textContent ?? '';
}

// Select does not forward aria-label, so find its button by the label of
// the option it currently shows.
function backgroundSelect(currentLabel: string) {
  return screen.getByRole('button', { name: currentLabel });
}

async function chooseBackground(currentLabel: string, label: string) {
  const user = userEvent.setup();
  await user.click(backgroundSelect(currentLabel));
  const menu = await screen.findByRole('menu');
  await user.click(within(menu).getByText(label));
}

describe('BackgroundSettings', () => {
  beforeEach(() => {
    mockSaveGlobalPref.mockReset();
  });

  it('shows no background by default', () => {
    renderSettings();

    expect(backgroundSelect('None (Default)')).toBeInTheDocument();
    expect(backgroundCss()).toContain('--app-background-image: none;');
  });

  it('applies the saved background on load', () => {
    renderSettings('grid');

    expect(backgroundSelect('Grid')).toBeInTheDocument();
    expect(backgroundCss()).toContain(appBackgroundPresets.grid.image);
    expect(backgroundCss()).toContain(appBackgroundPresets.grid.size);
  });

  it.each([
    ['Aurora', 'aurora'],
    ['Horizon', 'horizon'],
    ['Dots', 'dots'],
    ['Grid', 'grid'],
  ] as const)('saves and applies %s', async (label, id) => {
    const store = renderSettings();

    await chooseBackground('None (Default)', label);

    expect(mockSaveGlobalPref).toHaveBeenCalledWith({ appBackground: id });
    expect(store.getState().prefs.global.appBackground).toBe(id);
    await waitFor(() =>
      expect(backgroundCss()).toContain(appBackgroundPresets[id].image),
    );
  });

  it('removes the background when None is chosen again', async () => {
    renderSettings('dots');

    await chooseBackground('Dots', 'None (Default)');

    await waitFor(() =>
      expect(backgroundCss()).toContain('--app-background-image: none;'),
    );
  });

  it('falls back to no background for an unknown saved value', () => {
    renderSettings('not-a-real-background');

    expect(backgroundCss()).toContain('--app-background-image: none;');
  });
});

import React from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Select } from '@actual-app/components/select';
import { Text } from '@actual-app/components/text';

import { useGlobalPref } from '#hooks/useGlobalPref';
import type { AppBackgroundId } from '#style';

import { Setting } from './UI';

export function BackgroundSettings() {
  const { t } = useTranslation();
  const [appBackground, setAppBackground] = useGlobalPref('appBackground');

  const backgroundOptions: Array<[AppBackgroundId, string]> = [
    ['none', t('None (Default)')],
    ['aurora', t('Aurora')],
    ['horizon', t('Horizon')],
    ['dots', t('Dots')],
    ['grid', t('Grid')],
  ];

  return (
    <Setting
      primaryAction={
        <Select
          aria-label={t('Select background')}
          options={backgroundOptions}
          value={appBackground ?? 'none'}
          defaultLabel={t('None (Default)')}
          onChange={value => {
            setAppBackground(value);
          }}
        />
      }
    >
      <Text>
        <Trans>
          <strong>Background</strong> adds a decorative background behind the
          app. Backgrounds use the colors of your current theme.
        </Trans>
      </Text>
    </Setting>
  );
}

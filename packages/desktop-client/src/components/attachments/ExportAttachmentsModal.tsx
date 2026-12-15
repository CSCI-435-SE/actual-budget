import { useEffect, useRef, useState } from 'react';
import { ProgressBar } from 'react-aria-components';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { AnimatedLoading } from '@actual-app/components/icons/AnimatedLoading';
import { Paragraph } from '@actual-app/components/paragraph';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import {
  ATTACHMENTS_EXPORT_DIR,
  ATTACHMENTS_EXPORT_INDEX,
  ATTACHMENTS_EXPORT_WARN_BYTES,
  ATTACHMENTS_EXPORT_WARN_COUNT,
  buildAttachmentExportIndex,
} from '@actual-app/core/shared/attachments-export';
import type {
  AttachmentExportEntry,
  AttachmentExportStatus,
} from '@actual-app/core/shared/attachments-export';
import { css } from '@emotion/css';
import { strToU8, zipSync } from 'fflate';
import type { Zippable } from 'fflate';

import { Modal, ModalCloseButton, ModalHeader } from '#components/common/Modal';
import { popModal } from '#modals/modalsSlice';
import type { Modal as ModalType } from '#modals/modalsSlice';
import { addNotification } from '#notifications/notificationsSlice';
import { useDispatch } from '#redux';

import { formatAttachmentSize } from './attachmentUtils';

type ExportAttachmentsModalProps = Extract<
  ModalType,
  { name: 'export-attachments' }
>['options'];

type ExportState =
  | { step: 'listing' }
  | { step: 'confirm'; entries: AttachmentExportEntry[]; totalSize: number }
  | { step: 'exporting'; done: number; total: number };

// Exports the attachments of the transactions `query` matches (the list the
// user is looking at) as one zip with an `index.csv`. Files are read one at a
// time through `attachment-read`, the same check as viewing one attachment,
// so the export shows progress and can be cancelled between files. A file
// that can't be read is marked `missing` in the index and the export goes on.
export function ExportAttachmentsModal({
  getQuery,
  name,
}: ExportAttachmentsModalProps) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const [state, setState] = useState<ExportState>({ step: 'listing' });
  const isCancelled = useRef(false);

  function close() {
    isCancelled.current = true;
    dispatch(popModal());
  }

  function notify(type: 'message' | 'error', message: string) {
    dispatch(addNotification({ notification: { type, message } }));
  }

  async function runExport(entries: AttachmentExportEntry[]) {
    setState({ step: 'exporting', done: 0, total: entries.length });

    const files: Zippable = {};
    const rows: Array<{
      entry: AttachmentExportEntry;
      status: AttachmentExportStatus;
    }> = [];

    for (const [index, entry] of entries.entries()) {
      if (isCancelled.current) {
        return;
      }
      let status: AttachmentExportStatus = 'missing';
      try {
        const result = await send('attachment-read', {
          id: entry.attachmentId,
        });
        if ('data' in result) {
          files[ATTACHMENTS_EXPORT_DIR + entry.exportName] = [
            new Uint8Array(result.data),
            // Receipts are already compressed images and PDFs
            { level: 0 },
          ];
          status = 'included';
        }
      } catch {
        // Counted as missing below
      }
      rows.push({ entry, status });
      setState({ step: 'exporting', done: index + 1, total: entries.length });
    }

    if (isCancelled.current) {
      return;
    }

    try {
      files[ATTACHMENTS_EXPORT_INDEX] = strToU8(
        buildAttachmentExportIndex(rows),
      );
      const zip = zipSync(files, { mtime: zipTimestamp() });
      await window.Actual.saveFile(
        zip,
        `${fileNameBase(name)}-attachments.zip`,
        t('Export attachments'),
      );
    } catch {
      notify('error', t('Could not export attachments.'));
      if (!isCancelled.current) {
        dispatch(popModal());
      }
      return;
    }

    const missing = rows.filter(row => row.status === 'missing').length;
    const included = rows.length - missing;
    if (missing > 0) {
      notify(
        'error',
        t(
          'Exported {{included}} of {{total}} attachments. {{missing}} could not be read and are marked as missing in {{index}}.',
          {
            included,
            total: rows.length,
            missing,
            index: ATTACHMENTS_EXPORT_INDEX,
          },
        ),
      );
    } else {
      notify(
        'message',
        t('Exported {{count}} attachments.', { count: included }),
      );
    }
    // Closing while the zip was being saved already popped this modal (the
    // file is saved either way, so the message above still applies); popping
    // again would close whatever modal is underneath
    if (!isCancelled.current) {
      dispatch(popModal());
    }
  }

  useEffect(() => {
    isCancelled.current = false;
    let isCurrent = true;

    async function list() {
      let entries: AttachmentExportEntry[];
      try {
        const result = await send('attachments-export-list', {
          query: getQuery(),
        });
        if (!('entries' in result)) {
          if (result.error.reason === 'offline') {
            if (isCurrent) {
              notify(
                'error',
                t(
                  "Could not export attachments because the sync server can't be reached. Check your connection and try again.",
                ),
              );
              dispatch(popModal());
            }
            return;
          }
          throw new Error(result.error.reason);
        }
        entries = result.entries;
      } catch {
        if (isCurrent) {
          notify('error', t('Could not export attachments.'));
          dispatch(popModal());
        }
        return;
      }
      if (!isCurrent) {
        return;
      }

      if (entries.length === 0) {
        notify('message', t('No attachments in these transactions.'));
        dispatch(popModal());
        return;
      }

      const totalSize = entries.reduce((sum, entry) => sum + entry.size, 0);
      if (
        entries.length > ATTACHMENTS_EXPORT_WARN_COUNT ||
        totalSize > ATTACHMENTS_EXPORT_WARN_BYTES
      ) {
        setState({ step: 'confirm', entries, totalSize });
      } else {
        void runExport(entries);
      }
    }

    void list();
    return () => {
      isCurrent = false;
      isCancelled.current = true;
    };
    // Runs once per opened modal
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Modal name="export-attachments" containerProps={{ style: { width: 420 } }}>
      <ModalHeader
        title={t('Export attachments')}
        rightContent={<ModalCloseButton onPress={close} />}
      />
      <View style={{ lineHeight: 1.5, gap: 15 }}>
        {state.step === 'listing' && (
          <View style={{ alignItems: 'center', padding: 20 }}>
            <AnimatedLoading
              style={{ width: 20, height: 20, color: theme.pageText }}
            />
          </View>
        )}

        {state.step === 'confirm' && (
          <>
            <Paragraph style={{ margin: 0 }}>
              <Trans count={state.entries.length}>
                This export has {{ count: state.entries.length }} attachments (
                {{ size: formatAttachmentSize(state.totalSize) }}). It may take
                a while, and the zip is built in memory.
              </Trans>
            </Paragraph>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'flex-end',
                gap: 10,
              }}
            >
              <Button onPress={close}>
                <Trans>Cancel</Trans>
              </Button>
              <Button
                variant="primary"
                onPress={() => void runExport(state.entries)}
              >
                <Trans>Export</Trans>
              </Button>
            </View>
          </>
        )}

        {state.step === 'exporting' && (
          <>
            <Text style={styles.tnum}>
              {t('Exporting attachment {{done}} of {{total}}…', {
                done: Math.min(state.done + 1, state.total),
                total: state.total,
              })}
            </Text>
            <ProgressBar
              value={state.total ? (state.done / state.total) * 100 : 0}
              aria-label={t('Export progress')}
            >
              <View
                className={css({
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: theme.pillBackground,
                  overflow: 'hidden',
                })}
              >
                <View
                  className={css({
                    height: '100%',
                    width: `${state.total ? (state.done / state.total) * 100 : 0}%`,
                    backgroundColor: theme.pageTextPositive,
                    transition: 'width 150ms ease-out',
                  })}
                />
              </View>
            </ProgressBar>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
              <Button onPress={close}>
                <Trans>Cancel</Trans>
              </Button>
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}

// Zip files can only hold dates from 1980 to 2099; fflate throws outside
// that range (e.g. on a device whose clock is wrong)
function zipTimestamp() {
  const now = new Date();
  const year = now.getFullYear();
  return year >= 1980 && year <= 2099 ? now : new Date(1980, 0, 1);
}

function fileNameBase(name: string | undefined) {
  const base = (name ?? '').replace(/[()]/g, '').trim().replace(/\s+/g, '-');
  return base || 'transactions';
}

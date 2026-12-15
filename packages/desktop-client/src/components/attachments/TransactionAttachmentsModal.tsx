import React, { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { AnimatedLoading } from '@actual-app/components/icons/AnimatedLoading';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import {
  ATTACHMENT_FILE_ACCEPT,
  ATTACHMENT_MAX_SIZE,
  checkAttachmentSize,
  transactionAttachmentsQuery,
  validateAttachment,
} from '@actual-app/core/shared/attachments';
import { isElectron } from '@actual-app/core/shared/environment';
import type { Handlers } from '@actual-app/core/types/handlers';
import type {
  AttachmentUploadState,
  TransactionAttachmentEntity,
} from '@actual-app/core/types/models';
import type { TransObjectLiteral } from '@actual-app/core/types/util';

import { Error as ErrorAlert, Warning } from '#components/alerts';
import { Modal, ModalCloseButton, ModalHeader } from '#components/common/Modal';
import { useQuery } from '#hooks/useQuery';
import { pushModal } from '#modals/modalsSlice';
import type { Modal as ModalType } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

import {
  canRetryAttachmentError,
  formatAttachmentSize,
  useAttachmentErrorMessage,
  useConfirmRemoveAttachment,
} from './attachmentUtils';
import type { AttachmentUploadError } from './attachmentUtils';

type TransactionAttachmentsModalProps = Extract<
  ModalType,
  { name: 'transaction-attachments' }
>['options'];

type StorageInfo = Awaited<ReturnType<Handlers['attachments-storage-mode']>>;
type UploadStates = Partial<Record<string, AttachmentUploadState>>;

type PendingUpload = { key: number; name: string };
type FailedUpload = { key: number; file: File; error: AttachmentUploadError };

export function TransactionAttachmentsModal({
  transactionId,
}: TransactionAttachmentsModalProps) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const errorMessage = useAttachmentErrorMessage();
  const confirmRemoveAttachment = useConfirmRemoveAttachment();
  const { isNarrowWidth } = useResponsive();
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const nextKey = useRef(0);

  const { data: attachments, isLoading } =
    useQuery<TransactionAttachmentEntity>(
      () => transactionAttachmentsQuery(transactionId),
      [transactionId],
    );

  const storage = useStorageInfo();
  const [uploadStates, setUploadStates] = useState<UploadStates>({});
  const [loadStatesAttempt, setLoadStatesAttempt] = useState(0);

  // The live query has the synced rows; whether each one still has to be
  // uploaded is only known on this device, so it's asked for whenever the
  // rows change (an upload changes the row too)
  useEffect(() => {
    let isCurrent = true;
    void loadUploadStates(transactionId).then(states => {
      if (isCurrent) {
        setUploadStates(states);
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [transactionId, attachments, loadStatesAttempt]);

  const [pending, setPending] = useState<PendingUpload[]>([]);
  const [failures, setFailures] = useState<FailedUpload[]>([]);
  const [removeFailure, setRemoveFailure] = useState<string | null>(null);

  async function attachFiles(files: File[]) {
    // One at a time, so a large batch doesn't hold every file in memory
    for (const file of files) {
      const key = nextKey.current++;
      setPending(current => [...current, { key, name: file.name }]);

      const error = await attachFile(transactionId, file);

      setPending(current => current.filter(upload => upload.key !== key));
      if (error) {
        setFailures(current => [...current, { key, file, error }]);
      }
    }
  }

  function onFilesPicked(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    // Clear the input so picking the same file again still fires `change`
    event.target.value = '';
    if (files.length > 0) {
      void attachFiles(files);
    }
  }

  function dismissFailure(key: number) {
    setFailures(current => current.filter(failure => failure.key !== key));
  }

  function retry(failure: FailedUpload) {
    dismissFailure(failure.key);
    void attachFiles([failure.file]);
  }

  function confirmRemove(attachment: TransactionAttachmentEntity) {
    confirmRemoveAttachment(attachment, removed =>
      setRemoveFailure(removed ? null : attachment.file_name),
    );
  }

  async function retryUpload(attachment: TransactionAttachmentEntity) {
    setUploadStates(current => ({ ...current, [attachment.id]: 'pending' }));
    try {
      await send('attachment-retry-upload', { id: attachment.id });
    } catch {
      // The state loaded below shows whether it's still waiting
    }
    setLoadStatesAttempt(current => current + 1);
  }

  function openViewer(attachment: TransactionAttachmentEntity) {
    dispatch(
      pushModal({
        modal: { name: 'attachment-viewer', options: { attachment } },
      }),
    );
  }

  const maxSize = formatAttachmentSize(ATTACHMENT_MAX_SIZE);
  const hasAttachments = attachments != null && attachments.length > 0;

  return (
    <Modal
      name="transaction-attachments"
      containerProps={{ style: { width: 520 } }}
    >
      {({ state }) => (
        <>
          <ModalHeader
            title={t('Attachments')}
            rightContent={<ModalCloseButton onPress={() => state.close()} />}
          />
          <View style={{ gap: 12, lineHeight: 1.5 }}>
            {storage != null && <StorageNote storage={storage} />}

            <View
              role="list"
              aria-label={t('Attached files')}
              style={{
                border: `1px solid ${theme.tableBorder}`,
                borderRadius: 4,
              }}
            >
              {isLoading ? (
                <View style={{ padding: 12, alignItems: 'center' }}>
                  <AnimatedLoading style={{ width: 16, height: 16 }} />
                </View>
              ) : !hasAttachments && pending.length === 0 ? (
                <Text style={{ padding: 12, color: theme.pageTextSubdued }}>
                  <Trans>No files attached yet.</Trans>
                </Text>
              ) : null}
              {attachments?.map(attachment => (
                <AttachmentRow
                  key={attachment.id}
                  attachment={attachment}
                  uploadState={uploadStates[attachment.id]}
                  onOpen={() => openViewer(attachment)}
                  onRetryUpload={() => void retryUpload(attachment)}
                  onRemove={() => confirmRemove(attachment)}
                />
              ))}
              {pending.map(upload => (
                <View
                  key={upload.key}
                  role="listitem"
                  style={{ ...rowStyle, color: theme.pageTextSubdued }}
                >
                  <AnimatedLoading style={{ width: 12, height: 12 }} />
                  <Text style={fileNameStyle}>{upload.name}</Text>
                  <Text>
                    <Trans>Saving...</Trans>
                  </Text>
                </View>
              ))}
            </View>

            {removeFailure != null && (
              <ErrorAlert>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <Text style={{ flex: 1 }}>
                    <Trans>
                      Couldn't remove{' '}
                      {{ name: removeFailure } as TransObjectLiteral}. Try
                      again.
                    </Trans>
                  </Text>
                  <Button variant="bare" onPress={() => setRemoveFailure(null)}>
                    <Trans>Dismiss</Trans>
                  </Button>
                </View>
              </ErrorAlert>
            )}

            {failures.map(failure => (
              <ErrorAlert key={failure.key}>
                <View style={{ gap: 6 }}>
                  <Text style={{ fontWeight: 600, ...fileNameStyle }}>
                    <Trans>
                      Couldn't attach{' '}
                      {{ name: failure.file.name } as TransObjectLiteral}
                    </Trans>
                  </Text>
                  <Text>{errorMessage(failure.error)}</Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {canRetryAttachmentError(failure.error) && (
                      <Button onPress={() => retry(failure)}>
                        <Trans>Try again</Trans>
                      </Button>
                    )}
                    <Button
                      variant="bare"
                      onPress={() => dismissFailure(failure.key)}
                    >
                      <Trans>Dismiss</Trans>
                    </Button>
                  </View>
                </View>
              </ErrorAlert>
            ))}

            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <Text style={{ color: theme.pageTextSubdued }}>
                <Trans>JPEG, PNG, WebP or PDF, up to {{ maxSize }}.</Trans>
              </Text>
              <input
                ref={inputRef}
                type="file"
                multiple
                accept={ATTACHMENT_FILE_ACCEPT}
                data-testid="attachment-file-input"
                style={{ display: 'none' }}
                onChange={onFilesPicked}
              />
              <View
                style={{
                  flexDirection: 'row',
                  gap: 8,
                  marginLeft: 'auto',
                }}
              >
                {isNarrowWidth && (
                  <>
                    {/* Opens the camera straight away on phones; elsewhere
                        it's an ordinary image picker */}
                    <input
                      ref={cameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      data-testid="attachment-camera-input"
                      style={{ display: 'none' }}
                      onChange={onFilesPicked}
                    />
                    <Button onPress={() => cameraInputRef.current?.click()}>
                      <Trans>Take photo</Trans>
                    </Button>
                  </>
                )}
                <Button
                  variant="primary"
                  onPress={() => inputRef.current?.click()}
                >
                  <Trans>Attach files</Trans>
                </Button>
              </View>
            </View>
          </View>
        </>
      )}
    </Modal>
  );
}

// Where files are kept, so it's clear whether they reach other devices
function StorageNote({ storage }: { storage: StorageInfo }) {
  if (storage.mode === 'server') {
    return (
      <Text style={{ color: theme.pageTextSubdued }}>
        <Trans>
          Files are stored on your sync server and are available on all your
          devices. Opening one needs a connection to the server.
        </Trans>
      </Text>
    );
  }

  if (storage.reason === 'encrypted') {
    return (
      <Warning>
        <Trans>
          This budget is end-to-end encrypted, so its files aren't sent to your
          sync server. They are stored on this device only and aren't synced to
          your other devices.
        </Trans>
      </Warning>
    );
  }

  if (isElectron()) {
    return (
      <Text style={{ color: theme.pageTextSubdued }}>
        <Trans>
          Files are stored on this device only. They aren't synced to your other
          devices.
        </Trans>
      </Text>
    );
  }

  return (
    <Warning>
      <Trans>
        Files are stored in this browser only. They aren't synced to your other
        devices, and they are lost if this browser's data is cleared. Some
        phones clear site data for apps you haven't used in a while.
      </Trans>
    </Warning>
  );
}

type AttachmentRowProps = {
  attachment: TransactionAttachmentEntity;
  uploadState: AttachmentUploadState | undefined;
  onOpen: () => void;
  onRetryUpload: () => void;
  onRemove: () => void;
};

function AttachmentRow({
  attachment,
  uploadState,
  onOpen,
  onRetryUpload,
  onRemove,
}: AttachmentRowProps) {
  const { t } = useTranslation();

  return (
    <View role="listitem" style={rowStyle}>
      <Button
        variant="bare"
        aria-label={t('Open {{name}}', { name: attachment.file_name })}
        style={{
          ...fileNameStyle,
          justifyContent: 'flex-start',
          padding: '2px 4px',
          marginLeft: -4,
          color: theme.pageTextLink,
        }}
        onPress={onOpen}
      >
        <Text style={fileNameStyle} title={attachment.file_name}>
          {attachment.file_name}
        </Text>
      </Button>
      <Text style={{ color: theme.pageTextSubdued, flexShrink: 0 }}>
        {formatAttachmentSize(attachment.size)}
      </Text>
      {uploadState === 'pending' && (
        <Text style={{ color: theme.pageTextSubdued, flexShrink: 0 }}>
          <Trans>Uploading on next sync</Trans>
        </Text>
      )}
      {uploadState === 'failed' && (
        <>
          <Text style={{ color: theme.warningText, flexShrink: 0 }}>
            <Trans>On this device only</Trans>
          </Text>
          <Button
            variant="bare"
            aria-label={t('Retry uploading {{name}}', {
              name: attachment.file_name,
            })}
            onPress={onRetryUpload}
          >
            <Trans>Retry upload</Trans>
          </Button>
        </>
      )}
      <Button
        variant="bare"
        aria-label={t('Remove {{name}}', { name: attachment.file_name })}
        onPress={onRemove}
      >
        <Trans>Remove</Trans>
      </Button>
    </View>
  );
}

function useStorageInfo(): StorageInfo | null {
  const [storage, setStorage] = useState<StorageInfo | null>(null);

  useEffect(() => {
    let isCurrent = true;
    void send('attachments-storage-mode')
      .catch((): StorageInfo => ({ mode: 'local', reason: 'no-server' }))
      .then(info => {
        if (isCurrent) {
          setStorage(info);
        }
      });
    return () => {
      isCurrent = false;
    };
  }, []);

  return storage;
}

// Which of a transaction's attachments still have to be uploaded. A failure
// to ask just shows no states: the files themselves are listed either way.
async function loadUploadStates(transactionId: string): Promise<UploadStates> {
  try {
    const rows = await send('attachment-list', { transactionId });
    const states: UploadStates = {};
    for (const row of rows) {
      if (row.upload_state != null) {
        states[row.id] = row.upload_state;
      }
    }
    return states;
  } catch {
    return {};
  }
}

// Checks the file the same way the server will, so most problems show up
// before the file is sent, then saves it. Returns why it failed, if it did.
async function attachFile(
  transactionId: string,
  file: File,
): Promise<AttachmentUploadError | null> {
  const sizeError = checkAttachmentSize(file.size);
  if (sizeError) {
    return sizeError;
  }

  let data: Uint8Array;
  try {
    data = new Uint8Array(await file.arrayBuffer());
  } catch {
    return { reason: 'read-failed' };
  }

  const validation = validateAttachment(data);
  if ('error' in validation) {
    return validation.error;
  }

  try {
    const result = await send('attachment-add', {
      transactionId,
      fileName: file.name,
      data,
    });
    return 'error' in result ? result.error : null;
  } catch {
    return { reason: 'unexpected' };
  }
}

const rowStyle = {
  flexDirection: 'row',
  alignItems: 'center',
  gap: 10,
  padding: '8px 12px',
  borderTop: `1px solid ${theme.tableBorder}`,
  ':first-child': { borderTop: 0 },
} as const;

const fileNameStyle = {
  flex: 1,
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
} as const;

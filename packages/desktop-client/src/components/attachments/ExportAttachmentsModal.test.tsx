import { initServer } from '@actual-app/core/platform/client/connection';
import type { AttachmentExportEntry } from '@actual-app/core/shared/attachments-export';
import { q } from '@actual-app/core/shared/query';
import type { Handlers } from '@actual-app/core/types/handlers';
import type { TransactionAttachmentEntity } from '@actual-app/core/types/models';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { strFromU8, unzipSync } from 'fflate';
import type { Mock } from 'vitest';

import { TestProviders } from '#mocks';
import * as modalsSlice from '#modals/modalsSlice';
import * as notificationsSlice from '#notifications/notificationsSlice';

import { ExportAttachmentsModal } from './ExportAttachmentsModal';

vi.mock(
  '@actual-app/core/platform/client/connection',
  () => import('#mocks/connection'),
);

const PDF = new Uint8Array([...'%PDF-1.7\n'].map(c => c.charCodeAt(0)));

let listForExport: Mock<Handlers['attachments-export-list']>;
let readAttachment: Mock<Handlers['attachment-read']>;
let saveFile: Mock;
let originalActual: typeof window.Actual;

function makeEntry(
  fields: Partial<AttachmentExportEntry>,
): AttachmentExportEntry {
  return {
    attachmentId: 'a1',
    transactionId: 't1',
    exportName: '2026-04-01_Office-Mart_-12.50_receipt.pdf',
    originalName: 'receipt.pdf',
    size: PDF.byteLength,
    date: '2026-04-01',
    payee: 'Office Mart',
    category: 'Work Equipment',
    account: 'Checking',
    notes: null,
    amount: -1250,
    ...fields,
  };
}

function renderModal() {
  return render(
    <TestProviders>
      <ExportAttachmentsModal
        getQuery={() => q('transactions').serialize()}
        name="Checking (Work)"
      />
    </TestProviders>,
  );
}

function notifications() {
  return vi
    .mocked(notificationsSlice.addNotification)
    .mock.calls.map(([payload]) => payload.notification);
}

beforeEach(() => {
  listForExport = vi.fn<Handlers['attachments-export-list']>(async () => ({
    entries: [],
  }));
  readAttachment = vi.fn<Handlers['attachment-read']>(async ({ id }) => ({
    attachment: { id } as TransactionAttachmentEntity,
    data: PDF,
  }));
  initServer({
    'attachments-export-list': listForExport,
    'attachment-read': readAttachment,
  });

  vi.spyOn(notificationsSlice, 'addNotification');
  vi.spyOn(modalsSlice, 'popModal');

  saveFile = vi.fn().mockResolvedValue(undefined);
  originalActual = window.Actual;
  window.Actual = { ...window.Actual, saveFile };
});

afterEach(() => {
  window.Actual = originalActual;
  vi.restoreAllMocks();
});

describe('ExportAttachmentsModal', () => {
  it('shows a message instead of an empty zip when nothing has attachments', async () => {
    renderModal();

    await waitFor(() => expect(modalsSlice.popModal).toHaveBeenCalled());
    expect(saveFile).not.toHaveBeenCalled();
    expect(notifications()).toEqual([
      expect.objectContaining({
        type: 'message',
        message: 'No attachments in these transactions.',
      }),
    ]);
  });

  it('saves a zip with every file and an index', async () => {
    listForExport.mockResolvedValue({
      entries: [
        makeEntry({ attachmentId: 'a1' }),
        makeEntry({
          attachmentId: 'a2',
          exportName: '2026-04-01_Office-Mart_-12.50_receipt_2.pdf',
        }),
      ],
    });
    renderModal();

    await waitFor(() => expect(saveFile).toHaveBeenCalled());
    const [zip, fileName] = saveFile.mock.calls[0] as [Uint8Array, string];
    expect(fileName).toBe('Checking-Work-attachments.zip');

    const files = unzipSync(zip);
    expect(Object.keys(files).sort()).toEqual([
      'attachments/2026-04-01_Office-Mart_-12.50_receipt.pdf',
      'attachments/2026-04-01_Office-Mart_-12.50_receipt_2.pdf',
      'index.csv',
    ]);
    expect(strFromU8(files['index.csv']).split('\r\n')).toHaveLength(4);
    await waitFor(() =>
      expect(notifications()).toEqual([
        expect.objectContaining({
          type: 'message',
          message: 'Exported 2 attachments.',
        }),
      ]),
    );
  });

  it('finishes when a file cannot be read, and marks it missing', async () => {
    listForExport.mockResolvedValue({
      entries: [
        makeEntry({ attachmentId: 'a1' }),
        makeEntry({ attachmentId: 'gone', exportName: 'gone.pdf' }),
      ],
    });
    readAttachment.mockImplementation(async ({ id }) =>
      id === 'gone'
        ? { error: { reason: 'missing' } }
        : { attachment: { id } as TransactionAttachmentEntity, data: PDF },
    );
    renderModal();

    await waitFor(() => expect(saveFile).toHaveBeenCalled());
    const files = unzipSync(saveFile.mock.calls[0][0] as Uint8Array);
    expect(Object.keys(files)).not.toContain('attachments/gone.pdf');
    expect(strFromU8(files['index.csv'])).toContain(',missing');
    await waitFor(() =>
      expect(notifications()).toEqual([
        expect.objectContaining({
          type: 'error',
          message: expect.stringContaining('1 could not be read'),
        }),
      ]),
    );
  });

  it('closes only once when cancelled while the zip is being saved', async () => {
    listForExport.mockResolvedValue({ entries: [makeEntry({})] });
    let finishSave: (() => void) | undefined;
    saveFile.mockReturnValue(
      new Promise<void>(resolve => {
        finishSave = resolve;
      }),
    );
    renderModal();

    await waitFor(() => expect(saveFile).toHaveBeenCalled());
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(modalsSlice.popModal).toHaveBeenCalledTimes(1);

    finishSave?.();
    await waitFor(() =>
      expect(notifications()).toEqual([
        expect.objectContaining({ message: 'Exported 1 attachments.' }),
      ]),
    );
    expect(modalsSlice.popModal).toHaveBeenCalledTimes(1);
  });

  it('stops reading files when cancelled while files are being read', async () => {
    listForExport.mockResolvedValue({
      entries: [
        makeEntry({ attachmentId: 'a1' }),
        makeEntry({ attachmentId: 'a2', exportName: 'b.pdf' }),
        makeEntry({ attachmentId: 'a3', exportName: 'c.pdf' }),
      ],
    });
    let finishRead: (() => void) | undefined;
    readAttachment.mockImplementationOnce(
      ({ id }) =>
        new Promise(resolve => {
          finishRead = () =>
            resolve({
              attachment: { id } as TransactionAttachmentEntity,
              data: PDF,
            });
        }),
    );
    renderModal();

    await screen.findByText('Exporting attachment 1 of 3…');
    expect(readAttachment).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    finishRead?.();

    await waitFor(() => expect(modalsSlice.popModal).toHaveBeenCalledTimes(1));
    // Give the export loop a chance to run on after the read resolves
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(readAttachment).toHaveBeenCalledTimes(1);
    expect(saveFile).not.toHaveBeenCalled();
    expect(notifications()).toEqual([]);
    expect(modalsSlice.popModal).toHaveBeenCalledTimes(1);
  });

  it('says when attachments on the sync server cannot be reached', async () => {
    listForExport.mockResolvedValue({ error: { reason: 'offline' } });
    renderModal();

    await waitFor(() =>
      expect(notifications()).toEqual([
        expect.objectContaining({
          type: 'error',
          message: expect.stringMatching(/sync server can't be reached/),
        }),
      ]),
    );
    expect(modalsSlice.popModal).toHaveBeenCalledTimes(1);
    expect(readAttachment).not.toHaveBeenCalled();
    expect(saveFile).not.toHaveBeenCalled();
  });

  it('shows an error and closes when the zip cannot be saved', async () => {
    listForExport.mockResolvedValue({ entries: [makeEntry({})] });
    saveFile.mockRejectedValue(new Error('disk full'));
    renderModal();

    await waitFor(() =>
      expect(notifications()).toEqual([
        expect.objectContaining({
          type: 'error',
          message: 'Could not export attachments.',
        }),
      ]),
    );
    expect(modalsSlice.popModal).toHaveBeenCalledTimes(1);
  });

  it('asks before a large export and can be cancelled', async () => {
    listForExport.mockResolvedValue({
      entries: Array.from({ length: 501 }, (_, i) =>
        makeEntry({ attachmentId: `a${i}`, exportName: `f${i}.pdf` }),
      ),
    });
    renderModal();

    await screen.findByText(/This export has 501 attachments/);
    expect(readAttachment).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(modalsSlice.popModal).toHaveBeenCalled();
    expect(readAttachment).not.toHaveBeenCalled();
    expect(saveFile).not.toHaveBeenCalled();
  });
});

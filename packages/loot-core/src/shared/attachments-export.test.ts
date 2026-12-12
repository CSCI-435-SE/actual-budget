import {
  buildAttachmentExportIndex,
  makeAttachmentExportName,
} from './attachments-export';
import type { AttachmentExportEntry } from './attachments-export';

const entry: AttachmentExportEntry = {
  attachmentId: 'a1',
  transactionId: 't1',
  exportName: '2026-04-01_Office-Mart_-12.50_receipt.pdf',
  originalName: 'receipt.pdf',
  size: 10,
  date: '2026-04-01',
  payee: 'Office Mart',
  category: 'Work Equipment',
  account: 'Checking',
  notes: 'Desk, "standing"',
  amount: -1250,
};

describe('makeAttachmentExportName', () => {
  it('builds date_payee_amount_name.ext', () => {
    expect(makeAttachmentExportName(entry, new Set())).toBe(
      '2026-04-01_Office-Mart_-12.50_receipt.pdf',
    );
  });

  it('never returns a name already used, ignoring case', () => {
    const used = new Set<string>();
    const names = [
      makeAttachmentExportName(entry, used),
      makeAttachmentExportName(entry, used),
      makeAttachmentExportName({ ...entry, originalName: 'RECEIPT.PDF' }, used),
    ];
    expect(names).toEqual([
      '2026-04-01_Office-Mart_-12.50_receipt.pdf',
      '2026-04-01_Office-Mart_-12.50_receipt_2.pdf',
      '2026-04-01_Office-Mart_-12.50_RECEIPT_3.pdf',
    ]);
  });

  it('removes characters that are unsafe in file names', () => {
    expect(
      makeAttachmentExportName(
        {
          ...entry,
          payee: '../A/B: C*?',
          originalName: '..evil<name>.png',
        },
        new Set(),
      ),
    ).toBe('2026-04-01_A-B-C_-12.50_evil-name.png');
  });

  it('fills in a missing payee and name', () => {
    expect(
      makeAttachmentExportName(
        { ...entry, payee: null, amount: 500, originalName: '.pdf' },
        new Set(),
      ),
    ).toBe('2026-04-01_no-payee_5.00_pdf');
  });
});

describe('buildAttachmentExportIndex', () => {
  it('writes a row per attachment and marks missing files', () => {
    const csv = buildAttachmentExportIndex([
      { entry, status: 'included' },
      {
        entry: { ...entry, payee: '=cmd()', notes: null },
        status: 'missing',
      },
    ]);
    expect(csv.split('\r\n')).toEqual([
      'Date,Payee,Category,Amount,Account,Notes,Attachment,Original file name,Status',
      '2026-04-01,Office Mart,Work Equipment,-12.5,Checking,"Desk, ""standing""",attachments/2026-04-01_Office-Mart_-12.50_receipt.pdf,receipt.pdf,included',
      "2026-04-01,'=cmd(),Work Equipment,-12.5,Checking,,,receipt.pdf,missing",
      '',
    ]);
  });
});

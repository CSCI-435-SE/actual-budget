// Exporting the attachments of a list of transactions as one zip (#156): the
// files under `attachments/` and an `index.csv` saying which file belongs to
// which transaction. Pure helpers, shared by loot-core (which lists the
// attachments) and the UI (which reads the files and builds the zip).

export const ATTACHMENTS_EXPORT_DIR = 'attachments/';
export const ATTACHMENTS_EXPORT_INDEX = 'index.csv';

// Above either limit, the UI asks before starting an export
export const ATTACHMENTS_EXPORT_WARN_COUNT = 500;
export const ATTACHMENTS_EXPORT_WARN_BYTES = 500 * 1024 * 1024;

// One attachment to export, with the details of the transaction it belongs to.
// A split's attachments belong to its parent.
export type AttachmentExportEntry = {
  attachmentId: string;
  transactionId: string;
  // The name the file gets inside `attachments/`, unique within the export
  exportName: string;
  originalName: string;
  size: number;
  date: string;
  payee: string | null;
  category: string | null;
  account: string | null;
  notes: string | null;
  // In the budget's integer format (cents)
  amount: number;
};

export type AttachmentExportStatus = 'included' | 'missing';

const MAX_PART_LENGTH = 40;
const MAX_NAME_LENGTH = 150;

// Characters that aren't safe in a file name on some system, plus
// whitespace runs, become `-`
function sanitizePart(part: string, maxLength: number = MAX_PART_LENGTH) {
  return (
    part
      // oxlint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, '-')
      .replace(/\s+/g, '-')
      .replace(/-{2,}/g, '-')
      .replace(/^[-.]+|[-.]+$/g, '')
      .slice(0, maxLength)
  );
}

function splitExtension(fileName: string): [string, string] {
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0 || dot === fileName.length - 1) {
    return [fileName, ''];
  }
  return [fileName.slice(0, dot), fileName.slice(dot + 1)];
}

function formatAmount(amount: number) {
  return (amount / 100).toFixed(2);
}

// `YYYY-MM-DD_payee_amount_originalname.ext`. `usedNames` holds the names
// already taken (lower-cased, since some file systems ignore case); the
// returned name is added to it, with `_2`, `_3`… before the extension if the
// plain name is taken.
export function makeAttachmentExportName(
  {
    date,
    payee,
    amount,
    originalName,
  }: Pick<AttachmentExportEntry, 'date' | 'payee' | 'amount' | 'originalName'>,
  usedNames: Set<string>,
): string {
  const [base, extension] = splitExtension(originalName);
  const safeExtension = sanitizePart(extension, 10).toLowerCase();

  const parts = [
    sanitizePart(date) || 'undated',
    sanitizePart(payee ?? '') || 'no-payee',
    formatAmount(amount),
    sanitizePart(base, 80) || 'attachment',
  ];
  const stem = parts.join('_').slice(0, MAX_NAME_LENGTH);
  const withExtension = (suffix: string) =>
    safeExtension ? `${stem}${suffix}.${safeExtension}` : `${stem}${suffix}`;

  let name = withExtension('');
  for (let n = 2; usedNames.has(name.toLowerCase()); n++) {
    name = withExtension(`_${n}`);
  }
  usedNames.add(name.toLowerCase());
  return name;
}

function csvField(value: string | number | null) {
  const text = value == null ? '' : String(value);
  // Leading characters a spreadsheet could run as a formula
  const safe =
    /^[=+\-@\t\r]/.test(text) && typeof value !== 'number' ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function buildAttachmentExportIndex(
  rows: ReadonlyArray<{
    entry: AttachmentExportEntry;
    status: AttachmentExportStatus;
  }>,
): string {
  const header = [
    'Date',
    'Payee',
    'Category',
    'Amount',
    'Account',
    'Notes',
    'Attachment',
    'Original file name',
    'Status',
  ];
  const lines = rows.map(({ entry, status }) =>
    [
      entry.date,
      entry.payee,
      entry.category,
      Number(formatAmount(entry.amount)),
      entry.account,
      entry.notes,
      status === 'included' ? ATTACHMENTS_EXPORT_DIR + entry.exportName : '',
      entry.originalName,
      status,
    ]
      .map(csvField)
      .join(','),
  );
  return [header.join(','), ...lines].join('\r\n') + '\r\n';
}

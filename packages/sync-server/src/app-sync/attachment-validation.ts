// The server's own check of an uploaded attachment (#180), so a client that
// skips its checks still can't store an invalid file. These rules are a copy
// of `validateAttachment` in loot-core's `src/shared/attachments.ts`, which
// sync-server can't import: keep the two in step.

export const ATTACHMENT_MAX_SIZE = 10 * 1024 * 1024;

export type AttachmentMimeType =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'application/pdf';

export type AttachmentValidationResult =
  | { ok: true; mimeType: AttachmentMimeType }
  | { ok: false; reason: 'empty' | 'too-large' | 'unsupported-type' };

export function validateAttachment(
  data: Uint8Array,
): AttachmentValidationResult {
  if (data.byteLength <= 0) {
    return { ok: false, reason: 'empty' };
  }
  if (data.byteLength > ATTACHMENT_MAX_SIZE) {
    return { ok: false, reason: 'too-large' };
  }

  const mimeType = detectAttachmentMimeType(data);
  if (mimeType == null) {
    return { ok: false, reason: 'unsupported-type' };
  }
  return { ok: true, mimeType };
}

// Works out the type from the file's first bytes; the name is never trusted
export function detectAttachmentMimeType(
  data: Uint8Array,
): AttachmentMimeType | null {
  if (startsWith(data, [0xff, 0xd8, 0xff])) {
    return 'image/jpeg';
  }
  if (startsWith(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return 'image/png';
  }
  // "RIFF", 4 bytes of length, then "WEBP"
  if (
    startsWith(data, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(data, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return 'image/webp';
  }
  // "%PDF-"
  if (startsWith(data, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return 'application/pdf';
  }
  return null;
}

function startsWith(data: Uint8Array, bytes: number[], offset = 0): boolean {
  if (data.byteLength < offset + bytes.length) {
    return false;
  }
  return bytes.every((byte, i) => data[offset + i] === byte);
}

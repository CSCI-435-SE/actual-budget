import {
  ATTACHMENT_MAX_SIZE,
  detectAttachmentMimeType,
  validateAttachment,
} from '#app-sync/attachment-validation';

// The same cases as loot-core's src/shared/attachments.test.ts: the two
// copies of these rules must agree

function bytes(...values: number[]) {
  return new Uint8Array(values);
}

describe('detectAttachmentMimeType', () => {
  it.each([
    ['image/jpeg', bytes(0xff, 0xd8, 0xff, 0xe0)],
    ['image/png', bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)],
    [
      'image/webp',
      bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50),
    ],
    ['application/pdf', new TextEncoder().encode('%PDF-1.4')],
  ])('detects %s', (mimeType, data) => {
    expect(detectAttachmentMimeType(data)).toBe(mimeType);
  });

  it('rejects a RIFF file that is not WebP', () => {
    expect(
      detectAttachmentMimeType(
        bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45),
      ),
    ).toBeNull();
  });

  it('rejects unknown and too-short content', () => {
    expect(
      detectAttachmentMimeType(new TextEncoder().encode('hello')),
    ).toBeNull();
    expect(detectAttachmentMimeType(bytes(0xff, 0xd8))).toBeNull();
  });
});

describe('validateAttachment', () => {
  it('accepts an allowed file', () => {
    expect(validateAttachment(bytes(0xff, 0xd8, 0xff, 0xe0))).toEqual({
      ok: true,
      mimeType: 'image/jpeg',
    });
  });

  it('rejects an empty file', () => {
    expect(validateAttachment(bytes())).toEqual({ ok: false, reason: 'empty' });
  });

  it('accepts a file exactly at the size limit and rejects one over it', () => {
    const atLimit = new Uint8Array(ATTACHMENT_MAX_SIZE);
    atLimit.set([0xff, 0xd8, 0xff]);
    expect(validateAttachment(atLimit).ok).toBe(true);

    const overLimit = new Uint8Array(ATTACHMENT_MAX_SIZE + 1);
    overLimit.set([0xff, 0xd8, 0xff]);
    expect(validateAttachment(overLimit)).toEqual({
      ok: false,
      reason: 'too-large',
    });
  });

  it('rejects an unsupported type', () => {
    expect(validateAttachment(new TextEncoder().encode('hello'))).toEqual({
      ok: false,
      reason: 'unsupported-type',
    });
  });
});

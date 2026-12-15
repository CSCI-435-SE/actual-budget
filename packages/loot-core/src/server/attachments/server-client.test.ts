import type { Mock } from 'vitest';

import * as prefs from '#server/prefs';
import { setServer } from '#server/server-config';

import {
  deleteAttachmentFromServer,
  downloadAttachmentFromServer,
  getAttachmentStorageInfo,
  getAttachmentStorageMode,
  uploadAttachmentToServer,
} from './server-client';

const { mockedFetch, mockedGetItem } = vi.hoisted(
  (): { mockedFetch: Mock; mockedGetItem: Mock } => ({
    mockedFetch: vi.fn(),
    mockedGetItem: vi.fn(),
  }),
);

// Use the real request helpers, with only `fetch` mocked
vi.unmock('#server/post');

vi.mock('#platform/server/fetch', () => ({
  fetch: mockedFetch,
}));

vi.mock('#platform/server/asyncStorage', () => ({
  getItem: mockedGetItem,
}));

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function errorResponse(status: number, reason: string) {
  return jsonResponse(status, { status: 'error', reason });
}

beforeEach(async () => {
  mockedFetch.mockReset();
  mockedGetItem.mockReset().mockResolvedValue('token');
  setServer('https://test.env');
  await prefs.loadPrefs();
  await prefs.savePrefs({ cloudFileId: 'cloud-file' }, { avoidSync: true });
});

afterEach(() => {
  prefs.unloadPrefs();
  setServer('https://test.env');
});

describe('getAttachmentStorageMode', () => {
  it('stores on the server for an uploaded budget with a sync server', () => {
    expect(getAttachmentStorageMode()).toBe('server');
  });

  it('stores on the device without a sync server', () => {
    setServer(null);
    expect(getAttachmentStorageMode()).toBe('local');
  });

  it('stores on the device for a budget not uploaded yet', async () => {
    await prefs.savePrefs({ cloudFileId: undefined }, { avoidSync: true });
    expect(getAttachmentStorageMode()).toBe('local');
  });

  it('stores on the device for an end-to-end encrypted budget', async () => {
    await prefs.savePrefs({ encryptKeyId: 'key' }, { avoidSync: true });
    expect(getAttachmentStorageMode()).toBe('local');
  });

  it('stores on the device when no budget is open', () => {
    prefs.unloadPrefs();
    expect(getAttachmentStorageMode()).toBe('local');
  });
});

describe('getAttachmentStorageInfo', () => {
  it('says why a budget stores attachments on the device', async () => {
    expect(getAttachmentStorageInfo()).toEqual({ mode: 'server' });

    await prefs.savePrefs({ encryptKeyId: 'key' }, { avoidSync: true });
    expect(getAttachmentStorageInfo()).toEqual({
      mode: 'local',
      reason: 'encrypted',
    });

    await prefs.savePrefs({ cloudFileId: undefined }, { avoidSync: true });
    expect(getAttachmentStorageInfo()).toEqual({
      mode: 'local',
      reason: 'not-uploaded',
    });

    setServer(null);
    expect(getAttachmentStorageInfo()).toEqual({
      mode: 'local',
      reason: 'no-server',
    });
  });
});

describe('uploadAttachmentToServer', () => {
  it('sends the file and its ids, and returns what the server stored', async () => {
    mockedFetch.mockResolvedValue(
      jsonResponse(200, {
        status: 'ok',
        data: { id: 'a1', size: 8, mimeType: 'image/png' },
      }),
    );

    const result = await uploadAttachmentToServer('a1', PNG);

    expect(result).toEqual({ data: { size: 8, mimeType: 'image/png' } });
    const [url, options] = mockedFetch.mock.calls[0];
    expect(url).toBe('https://test.env/sync/attachments/upload');
    expect(options.method).toBe('POST');
    expect(options.headers).toMatchObject({
      'Content-Type': 'application/actual-attachment',
      'X-ACTUAL-TOKEN': 'token',
      'X-ACTUAL-FILE-ID': 'cloud-file',
      'X-ACTUAL-ATTACHMENT-ID': 'a1',
    });
    expect(new Uint8Array(options.body)).toEqual(PNG);
  });

  it('reports offline when the server cannot be reached', async () => {
    mockedFetch.mockRejectedValue(new TypeError('Failed to fetch'));

    expect(await uploadAttachmentToServer('a1', PNG)).toEqual({
      error: { reason: 'offline' },
    });
  });

  it.each([
    [400, 'unsupported-type', 'unsupported-type'],
    [400, 'empty', 'empty'],
    [413, 'too-large', 'too-large'],
    [400, 'encrypted-file-not-supported', 'encrypted-budget'],
    [403, 'file-access-not-allowed', 'forbidden'],
    [404, 'file-not-found', 'not-found'],
    [400, 'invalid-attachment-id', 'server-error'],
  ])('maps a %i "%s" response to "%s"', async (status, reason, expected) => {
    mockedFetch.mockResolvedValue(errorResponse(status, reason));

    expect(await uploadAttachmentToServer('a1', PNG)).toEqual({
      error: { reason: expected },
    });
  });

  it('reports an expired session as unauthorized', async () => {
    mockedFetch.mockResolvedValue(
      jsonResponse(401, {
        status: 'error',
        reason: 'unauthorized',
        details: 'token-not-found',
      }),
    );

    expect(await uploadAttachmentToServer('a1', PNG)).toEqual({
      error: { reason: 'unauthorized' },
    });
  });

  it('reports a server crash as a server error', async () => {
    mockedFetch.mockResolvedValue(new Response('oops', { status: 500 }));

    expect(await uploadAttachmentToServer('a1', PNG)).toEqual({
      error: { reason: 'server-error' },
    });
  });

  it('does not call the server when not signed in', async () => {
    mockedGetItem.mockResolvedValue(null);

    expect(await uploadAttachmentToServer('a1', PNG)).toEqual({
      error: { reason: 'unauthorized' },
    });
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it('does not call the server when the budget is not on it', async () => {
    await prefs.savePrefs({ cloudFileId: undefined }, { avoidSync: true });

    expect(await uploadAttachmentToServer('a1', PNG)).toEqual({
      error: { reason: 'no-server' },
    });
    expect(mockedFetch).not.toHaveBeenCalled();
  });
});

describe('downloadAttachmentFromServer', () => {
  it('returns the file', async () => {
    mockedFetch.mockResolvedValue(
      new Response(PNG, {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      }),
    );

    const result = await downloadAttachmentFromServer('a1');

    expect(result).toEqual({ data: PNG });
    const [url, options] = mockedFetch.mock.calls[0];
    expect(url).toBe('https://test.env/sync/attachments/download');
    expect(options.method).toBe('GET');
    expect(options.headers).toMatchObject({
      'X-ACTUAL-TOKEN': 'token',
      'X-ACTUAL-FILE-ID': 'cloud-file',
      'X-ACTUAL-ATTACHMENT-ID': 'a1',
    });
  });

  it('reports offline when the server cannot be reached', async () => {
    mockedFetch.mockRejectedValue(new TypeError('Failed to fetch'));

    expect(await downloadAttachmentFromServer('a1')).toEqual({
      error: { reason: 'offline' },
    });
  });

  it('reports offline when the connection drops mid-download', async () => {
    const response = new Response(PNG, { status: 200 });
    vi.spyOn(response, 'arrayBuffer').mockRejectedValue(
      new TypeError('terminated'),
    );
    mockedFetch.mockResolvedValue(response);

    expect(await downloadAttachmentFromServer('a1')).toEqual({
      error: { reason: 'offline' },
    });
  });

  it('reports offline when a tunnel answers for a server that is down', async () => {
    mockedFetch.mockResolvedValue(
      new Response('tunnel error', {
        status: 502,
        headers: { 'ngrok-error-code': 'ERR_NGROK_3200' },
      }),
    );

    expect(await downloadAttachmentFromServer('a1')).toEqual({
      error: { reason: 'offline' },
    });
  });

  it.each([
    [404, 'attachment-not-found', 'not-found'],
    [403, 'file-access-not-allowed', 'forbidden'],
  ])('maps a %i "%s" response to "%s"', async (status, reason, expected) => {
    mockedFetch.mockResolvedValue(errorResponse(status, reason));

    expect(await downloadAttachmentFromServer('a1')).toEqual({
      error: { reason: expected },
    });
  });

  it('reports a response that is not JSON as a server error', async () => {
    mockedFetch.mockResolvedValue(new Response('<html>', { status: 502 }));

    expect(await downloadAttachmentFromServer('a1')).toEqual({
      error: { reason: 'server-error' },
    });
  });
});

describe('deleteAttachmentFromServer', () => {
  it('asks the server to remove the file', async () => {
    mockedFetch.mockResolvedValue(jsonResponse(200, { status: 'ok' }));

    expect(await deleteAttachmentFromServer('a1')).toEqual({ data: null });
    const [url, options] = mockedFetch.mock.calls[0];
    expect(url).toBe('https://test.env/sync/attachments/delete');
    expect(options.headers).toMatchObject({
      'X-ACTUAL-ATTACHMENT-ID': 'a1',
    });
  });

  it('reports when a synced row still points at the file', async () => {
    mockedFetch.mockResolvedValue(errorResponse(409, 'attachment-referenced'));

    expect(await deleteAttachmentFromServer('a1')).toEqual({
      error: { reason: 'referenced' },
    });
  });
});

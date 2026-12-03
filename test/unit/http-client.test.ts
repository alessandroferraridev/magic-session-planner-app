import { fetchReadiness, parseReadiness } from '@/api/health';
import { ApiError, getJson } from '@/api/http-client';
import { DATABASE_DOWN, fakeResponse, READY } from '../support/fetch';

const BASE = 'http://api.test';

async function errorOf(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    return error as ApiError;
  }
  throw new Error('expected rejection');
}

describe('getJson', () => {
  it('requests JSON from the joined URL', async () => {
    const fetchImpl = jest.fn(async () => fakeResponse({ status: 200, body: { a: 1 } }));
    await expect(getJson(BASE, '/x', { fetchImpl })).resolves.toEqual({ a: 1 });
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://api.test/x',
      expect.objectContaining({ method: 'GET', headers: { Accept: 'application/json' } }),
    );
  });

  it('fails fast without a configured base URL', async () => {
    const fetchImpl = jest.fn();
    expect((await errorOf(getJson(null, '/x', { fetchImpl }))).kind).toBe('configuration');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('maps transport failures to network errors', async () => {
    const fetchImpl = jest.fn(async () => {
      throw new TypeError('Network request failed');
    });
    expect((await errorOf(getJson(BASE, '/x', { fetchImpl }))).kind).toBe('network');
  });

  it('maps unexpected statuses with the API error code', async () => {
    const fetchImpl = jest.fn(async () =>
      fakeResponse({ status: 500, body: { code: 'INTERNAL_ERROR', requestId: 'r' } }),
    );
    const error = await errorOf(getJson(BASE, '/x', { fetchImpl }));
    expect(error).toMatchObject({ kind: 'http', status: 500, code: 'INTERNAL_ERROR' });
  });

  it('rejects non-JSON success bodies', async () => {
    const fetchImpl = jest.fn(async () => fakeResponse({ status: 200, text: '<html>' }));
    expect((await errorOf(getJson(BASE, '/x', { fetchImpl }))).kind).toBe('invalid-response');
  });

  it('times out and aborts slow requests', async () => {
    jest.useFakeTimers();
    try {
      const fetchImpl = jest.fn(
        (_url: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
          }),
      );
      const pending = errorOf(getJson(BASE, '/x', { fetchImpl, timeoutMs: 1000 }));
      jest.advanceTimersByTime(1000);
      expect((await pending).kind).toBe('timeout');
    } finally {
      jest.useRealTimers();
    }
  });

  it('propagates caller cancellation without remapping it', async () => {
    const controller = new AbortController();
    const fetchImpl = jest.fn(
      (_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('cancelled')));
        }),
    );
    const pending = getJson(BASE, '/x', { fetchImpl, signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toThrow('cancelled');
  });
});

describe('readiness contract', () => {
  it('treats 503 as a readable database-down result', async () => {
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(fakeResponse({ status: 503, body: DATABASE_DOWN }));
    await expect(fetchReadiness(BASE)).resolves.toEqual(DATABASE_DOWN);
    expect(fetchSpy).toHaveBeenCalledWith('http://api.test/health/ready', expect.anything());
    fetchSpy.mockRestore();
  });

  it('accepts the documented shape and drops unknown fields', () => {
    expect(parseReadiness({ ...READY, extra: true })).toEqual(READY);
  });

  it.each([
    null,
    {},
    { status: 'ok' },
    { status: 'ok', checks: { database: 'maybe', schema: 'current' } },
    { status: 'great', checks: { database: 'up', schema: 'current' } },
  ])('rejects malformed readiness %p', (body) => {
    expect(() => parseReadiness(body)).toThrow(ApiError);
  });
});

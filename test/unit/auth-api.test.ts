import { ApiError } from '@/api/http-client';
import { createAuthApi } from '@/auth/auth-api';
import { createDefaultAuth } from '@/auth/AuthProvider';
import { fakeResponse } from '../support/fetch';

const API = 'https://api.test';
let fetchMock: jest.SpiedFunction<typeof fetch>;

beforeEach(() => {
  fetchMock = jest.spyOn(globalThis, 'fetch');
});

afterEach(() => {
  fetchMock.mockRestore();
});

const lastRequest = () => {
  const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
  return {
    url,
    method: init.method,
    headers: init.headers as Record<string, string>,
    body: init.body,
  };
};

describe('auth API client', () => {
  const api = createAuthApi(API);
  const TOKENS = {
    accessToken: 'a',
    accessTokenExpiresAt: '',
    refreshToken: 'r',
    refreshTokenExpiresAt: '',
    user: { id: 'u', onboardingComplete: true },
  };

  it('refreshes without a bearer token and with the refresh secret in the body', async () => {
    fetchMock.mockResolvedValueOnce(fakeResponse({ status: 200, body: TOKENS }));
    await expect(api.refresh('secret')).resolves.toEqual(TOKENS);
    const req = lastRequest();
    expect(req).toMatchObject({ url: `${API}/v1/auth/refresh`, method: 'POST' });
    expect(req.headers.Authorization).toBeUndefined();
    expect(JSON.parse(String(req.body))).toEqual({ refreshToken: 'secret' });
  });

  it('sends the bearer token for logout-all and accepts 204', async () => {
    fetchMock.mockResolvedValueOnce({ ...fakeResponse({ status: 204 }), status: 204 } as Response);
    await expect(api.logoutAll('access')).resolves.toBeUndefined();
    expect(lastRequest()).toMatchObject({
      url: `${API}/v1/auth/logout-all`,
      method: 'POST',
      headers: expect.objectContaining({ Authorization: 'Bearer access' }),
    });
  });

  it('encodes path parameters', async () => {
    fetchMock.mockResolvedValueOnce({ ...fakeResponse({ status: 204 }), status: 204 } as Response);
    await api.revokeSession('access', 'a/b');
    expect(lastRequest().url).toBe(`${API}/v1/me/auth-sessions/a%2Fb`);
  });

  it.each([
    [
      'start',
      () => api.start('google', { installationId: 'i', platform: 'android', codeChallenge: 'c' }),
    ],
    [
      'exchange',
      () =>
        api.exchange('google', {
          transactionId: 't',
          codeVerifier: 'v',
          installationId: 'i',
          idToken: 'x',
        }),
    ],
    ['me', () => api.me('a')],
    ['sessions', () => api.sessions('a')],
    ['identities', () => api.identities('a')],
  ])('rejects a malformed %s response', async (_name, call) => {
    fetchMock.mockResolvedValueOnce(fakeResponse({ status: 200, body: { unexpected: true } }));
    await expect(call()).rejects.toMatchObject({ kind: 'invalid-response' });
  });

  it('rejects a non-object response body', async () => {
    fetchMock.mockResolvedValueOnce(fakeResponse({ status: 200, body: 'ok' }));
    await expect(api.me('a')).rejects.toMatchObject({ kind: 'invalid-response' });
  });

  it('surfaces API error codes and Retry-After', async () => {
    fetchMock.mockResolvedValueOnce({
      ...fakeResponse({ status: 429, body: { code: 'RATE_LIMITED' } }),
      status: 429,
      headers: { get: (h: string) => (h === 'Retry-After' ? '42' : null) },
    } as unknown as Response);
    const error = await api
      .start('google', { installationId: 'i', platform: 'android', codeChallenge: 'c' })
      .catch((e: ApiError) => e);
    expect(error).toMatchObject({
      kind: 'http',
      status: 429,
      code: 'RATE_LIMITED',
      retryAfterSeconds: 42,
    });
  });

  it('wires the default client for this platform without calling the network', () => {
    const { client, api: wired } = createDefaultAuth(API);
    expect(client.getState()).toEqual({ status: 'loading' });
    expect(typeof wired.start).toBe('function');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

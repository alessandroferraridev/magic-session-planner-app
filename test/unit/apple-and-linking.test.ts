import * as AppleAuthentication from 'expo-apple-authentication';
import * as WebBrowser from 'expo-web-browser';
import { ApiError } from '@/api/http-client';
import type { AuthApi, AuthTokens } from '@/auth/auth-api';
import { createAuthApi } from '@/auth/auth-api';
import { appleReturnUrl } from '@/auth/AuthProvider';
import { createE2eGoogleSignIn, e2eAuthEnabled } from '@/auth/e2e-google-sign-in';
import { appleSignIn, AppleSignInError, completionCodeFrom } from '@/auth/apple-sign-in';
import {
  AuthClient,
  unavailableApple,
  type DeviceSecrets,
  type GoogleSignInAdapter,
} from '@/auth/auth-client';
import { identityErrorMessage, signInErrorMessage } from '@/features/auth/auth-errors';
import { GoogleSignInError } from '../../modules/google-credential-sign-in';
import { fakeResponse } from '../support/fetch';

jest.mock('expo-apple-authentication', () => ({
  isAvailableAsync: jest.fn(async () => true),
  signInAsync: jest.fn(),
}));
jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: jest.fn() }));

const RETURN = 'magicsessionplanner-staging://auth/apple';
const CODE = 'c'.repeat(43);
const t = ((key: string, opts?: Record<string, unknown>) =>
  opts ? `${key}:${JSON.stringify(opts)}` : key) as never;

const tokens = (n: number): AuthTokens => ({
  accessToken: `access-${n}`,
  accessTokenExpiresAt: '',
  refreshToken: `refresh-${n}`,
  refreshTokenExpiresAt: '',
  user: { id: 'user-1', onboardingComplete: true },
});

describe('Apple adapter', () => {
  const apple = AppleAuthentication as jest.Mocked<typeof AppleAuthentication>;
  const browser = WebBrowser as jest.Mocked<typeof WebBrowser>;

  it('reads only a well-formed completion code from the fixed return route', () => {
    expect(completionCodeFrom(`${RETURN}?code=${CODE}`, RETURN)).toBe(CODE);
    expect(() => completionCodeFrom(`${RETURN}?error=cancelled`, RETURN)).toThrow(
      expect.objectContaining({ code: 'ERR_CANCELLED' }),
    );
    for (const url of [
      `${RETURN}?error=failed`,
      `${RETURN}?code=short`,
      `https://evil.example/?code=${CODE}`,
    ]) {
      expect(() => completionCodeFrom(url, RETURN)).toThrow(
        expect.objectContaining({ code: 'ERR_FAILED' }),
      );
    }
  });

  it('opens the system browser and maps dismissal to a cancellation', async () => {
    browser.openAuthSessionAsync.mockResolvedValueOnce({
      type: 'success',
      url: `${RETURN}?code=${CODE}`,
    });
    await expect(
      appleSignIn.browser('https://appleid.apple.com/auth/authorize', RETURN),
    ).resolves.toBe(CODE);
    expect(browser.openAuthSessionAsync).toHaveBeenCalledWith(
      'https://appleid.apple.com/auth/authorize',
      RETURN,
    );
    browser.openAuthSessionAsync.mockResolvedValueOnce({
      type: 'dismiss',
    } as WebBrowser.WebBrowserAuthSessionResult);
    await expect(appleSignIn.browser('u', RETURN)).rejects.toMatchObject({ code: 'ERR_CANCELLED' });
  });

  it('requests no scopes, passes the nonce and returns token plus code on iOS', async () => {
    apple.signInAsync.mockResolvedValueOnce({
      identityToken: 'id-token',
      authorizationCode: 'auth-code',
    } as AppleAuthentication.AppleAuthenticationCredential);
    await expect(appleSignIn.native('nonce-1')).resolves.toEqual({
      idToken: 'id-token',
      authorizationCode: 'auth-code',
    });
    expect(apple.signInAsync).toHaveBeenCalledWith({ requestedScopes: [], nonce: 'nonce-1' });
  });

  it('maps unavailable, cancelled, failed and incomplete native results', async () => {
    apple.isAvailableAsync.mockResolvedValueOnce(false);
    await expect(appleSignIn.native('n')).rejects.toMatchObject({ code: 'ERR_UNAVAILABLE' });
    apple.signInAsync.mockRejectedValueOnce(
      Object.assign(new Error('x'), { code: 'ERR_REQUEST_CANCELED' }),
    );
    await expect(appleSignIn.native('n')).rejects.toMatchObject({ code: 'ERR_CANCELLED' });
    apple.signInAsync.mockRejectedValueOnce(new Error('boom'));
    await expect(appleSignIn.native('n')).rejects.toMatchObject({ code: 'ERR_FAILED' });
    apple.signInAsync.mockResolvedValueOnce({
      identityToken: null,
      authorizationCode: 'c',
    } as AppleAuthentication.AppleAuthenticationCredential);
    await expect(appleSignIn.native('n')).rejects.toMatchObject({ code: 'ERR_FAILED' });
  });

  it('is unavailable in builds without Apple', async () => {
    await expect(unavailableApple.native('n')).rejects.toMatchObject({ code: 'ERR_UNAVAILABLE' });
    await expect(unavailableApple.browser('u', RETURN)).rejects.toMatchObject({
      code: 'ERR_UNAVAILABLE',
    });
  });

  it('reads the return route from the build configuration', () => {
    expect(appleReturnUrl({ appleReturnUrl: RETURN })).toBe(RETURN);
    expect(appleReturnUrl({})).toBe('');
  });
});

function setup(platform: 'android' | 'ios', authorizationUrl?: string) {
  let refreshToken: string | null = 'stored';
  const api = {
    start: jest.fn(async () => ({
      transactionId: 'tx-1',
      nonce: 'nonce-1',
      expiresAt: '',
      authorizationUrl,
    })),
    exchange: jest.fn(async () => tokens(1)),
    complete: jest.fn(async () => tokens(1)),
    refresh: jest.fn(async () => tokens(2)),
    startIdentityChange: jest.fn(async () => ({
      transactionId: 'tx-2',
      nonce: 'nonce-2',
      expiresAt: '',
      authorizationUrl,
    })),
    link: jest.fn(async () => ({ identities: [] })),
    unlink: jest.fn(async () => undefined),
  } as unknown as jest.Mocked<AuthApi>;
  const google: jest.Mocked<GoogleSignInAdapter> = {
    signIn: jest.fn(async (_id: string, _nonce: string) => 'google-id'),
    signOut: jest.fn(async () => undefined),
  };
  const apple = {
    native: jest.fn(async () => ({ idToken: 'apple-id', authorizationCode: 'apple-code' })),
    browser: jest.fn(async () => CODE),
  };
  const secrets: DeviceSecrets = {
    installationId: async () => 'install-1',
    codeVerifier: async () => ({ verifier: 'verifier-1', challenge: 'challenge-1' }),
    refreshToken: {
      get: async () => refreshToken,
      set: async (v) => {
        refreshToken = v;
      },
      clear: async () => {
        refreshToken = null;
      },
    },
  };
  const client = new AuthClient(
    api,
    google,
    secrets,
    { googleWebClientId: 'web-id', platform, appleReturnUrl: RETURN },
    apple,
  );
  return { client, api, google, apple, stored: () => refreshToken };
}

const PROOF = { transactionId: 'tx-1', codeVerifier: 'verifier-1', installationId: 'install-1' };
const CHANGE = { transactionId: 'tx-2', codeVerifier: 'verifier-1', installationId: 'install-1' };

describe('AuthClient with Apple and linking', () => {
  it('signs in with Apple natively on iOS', async () => {
    const { client, api, apple } = setup('ios');
    await client.signInWithApple();
    expect(apple.native).toHaveBeenCalledWith('nonce-1');
    expect(api.exchange).toHaveBeenCalledWith('apple', {
      ...PROOF,
      idToken: 'apple-id',
      authorizationCode: 'apple-code',
    });
    expect(client.getState()).toMatchObject({ status: 'signed-in' });
  });

  it('signs in with Apple through the browser and completion code on Android', async () => {
    const { client, api, apple } = setup('android', 'https://appleid.apple.com/auth/authorize?x');
    await client.signInWithApple();
    expect(apple.browser).toHaveBeenCalledWith(
      'https://appleid.apple.com/auth/authorize?x',
      RETURN,
    );
    expect(api.complete).toHaveBeenCalledWith({ ...PROOF, completionCode: CODE });
    expect(api.exchange).not.toHaveBeenCalled();
  });

  it('links Apple with fresh Google and Apple proofs bound to one transaction', async () => {
    const { client, api, google } = setup('ios');
    await client.refresh();
    await client.linkProvider('apple');
    expect(api.startIdentityChange).toHaveBeenCalledWith('access-2', 'apple', {
      action: 'link',
      installationId: 'install-1',
      platform: 'ios',
      codeChallenge: 'challenge-1',
    });
    expect(google.signIn).toHaveBeenCalledWith('web-id', 'nonce-2');
    expect(api.link).toHaveBeenCalledWith('access-2', 'apple', {
      ...CHANGE,
      proofs: {
        google: { idToken: 'google-id' },
        apple: { idToken: 'apple-id', authorizationCode: 'apple-code' },
      },
    });
  });

  it('links Google on Android using the browser Apple proof', async () => {
    const { client, api } = setup('android', 'https://appleid.apple.com/auth/authorize?y');
    await client.refresh();
    await client.linkProvider('google');
    expect(api.link).toHaveBeenCalledWith('access-2', 'google', {
      ...CHANGE,
      completionCode: CODE,
      proofs: { google: { idToken: 'google-id' } },
    });
  });

  it('unlinks with a proof of the remaining provider and then signs out locally', async () => {
    const { client, api, stored } = setup('ios');
    await client.refresh();
    await client.unlinkProvider('google');
    expect(api.unlink).toHaveBeenCalledWith('access-2', 'google', {
      ...CHANGE,
      proofs: { apple: { idToken: 'apple-id', authorizationCode: 'apple-code' } },
    });
    expect(client.getState()).toEqual({ status: 'signed-out' });
    expect(stored()).toBeNull();
  });

  it('keeps the session when unlinking fails', async () => {
    const { client, api } = setup('ios');
    await client.refresh();
    api.unlink.mockRejectedValueOnce(new ApiError('http', 409, 'LAST_IDENTITY'));
    await expect(client.unlinkProvider('apple')).rejects.toMatchObject({ code: 'LAST_IDENTITY' });
    expect(client.getState()).toMatchObject({ status: 'signed-in' });
  });
});

describe('auth API identity routes', () => {
  const api = createAuthApi('https://api.test');
  let fetchMock: jest.SpiedFunction<typeof fetch>;
  beforeEach(() => {
    fetchMock = jest.spyOn(globalThis, 'fetch');
  });
  afterEach(() => fetchMock.mockRestore());
  const last = () => {
    const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
    return { url, method: init.method, body: JSON.parse(String(init.body)) };
  };

  it('calls complete, start, link and unlink with the expected routes', async () => {
    const TOKENS = { accessToken: 'a', refreshToken: 'r', user: { id: 'u' } };
    fetchMock.mockResolvedValueOnce(fakeResponse({ status: 200, body: TOKENS }));
    await api.complete({ ...PROOF, completionCode: CODE });
    expect(last()).toMatchObject({ url: 'https://api.test/v1/auth/complete', method: 'POST' });

    fetchMock.mockResolvedValueOnce(
      fakeResponse({ status: 200, body: { transactionId: 't', nonce: 'n', expiresAt: '' } }),
    );
    await api.startIdentityChange('tok', 'apple', {
      action: 'link',
      installationId: 'i',
      platform: 'ios',
      codeChallenge: 'c',
    });
    expect(last()).toMatchObject({
      url: 'https://api.test/v1/me/identities/apple/start',
      body: { action: 'link' },
    });

    fetchMock.mockResolvedValueOnce(fakeResponse({ status: 200, body: { identities: [] } }));
    await api.link('tok', 'apple', CHANGE);
    expect(last().url).toBe('https://api.test/v1/me/identities/apple/link');

    fetchMock.mockResolvedValueOnce(fakeResponse({ status: 204 }));
    await api.unlink('tok', 'google', CHANGE);
    expect(last()).toMatchObject({
      url: 'https://api.test/v1/me/identities/google',
      method: 'DELETE',
    });
  });
});

describe('identity and Apple error messages', () => {
  const http = (code: string, retryAfterSeconds?: number) =>
    new ApiError('http', 409, code, retryAfterSeconds);

  it('says nothing when a provider step was cancelled', () => {
    expect(identityErrorMessage(new AppleSignInError('ERR_CANCELLED'), 'apple', t)).toBeNull();
    expect(
      identityErrorMessage(new GoogleSignInError('ERR_CANCELLED', 'x'), 'google', t),
    ).toBeNull();
    expect(signInErrorMessage(new AppleSignInError('ERR_CANCELLED'), t)).toBeNull();
  });

  it('maps API codes to specific guidance', () => {
    expect(identityErrorMessage(http('IDENTITY_ALREADY_LINKED'), 'apple', t)).toBe(
      'settingsScreen.identityErrors.alreadyLinked:{"provider":"Apple"}',
    );
    expect(identityErrorMessage(http('PROVIDER_ALREADY_LINKED'), 'google', t)).toContain(
      'providerLinked',
    );
    expect(identityErrorMessage(http('LAST_IDENTITY'), 'google', t)).toBe(
      'settingsScreen.identityErrors.lastIdentity',
    );
    expect(identityErrorMessage(http('IDENTITY_NOT_LINKED'), 'apple', t)).toContain('notLinked');
    expect(identityErrorMessage(http('PROVIDER_CREDENTIAL_INVALID'), 'apple', t)).toContain(
      'rejected',
    );
    expect(identityErrorMessage(http('AUTH_TRANSACTION_INVALID'), 'apple', t)).toContain(
      'rejected',
    );
    expect(identityErrorMessage(http('RATE_LIMITED', 30), 'apple', t)).toBe(
      'auth.errors.rateLimited:{"seconds":30}',
    );
    expect(identityErrorMessage(http('RATE_LIMITED'), 'apple', t)).toContain('60');
    expect(identityErrorMessage(http('SOMETHING'), 'apple', t)).toContain('identityErrors.failed');
    expect(identityErrorMessage(new ApiError('network'), 'apple', t)).toBe('auth.errors.network');
    expect(identityErrorMessage(new Error('x'), 'apple', t)).toContain('identityErrors.failed');
  });

  it('maps Apple sign-in availability', () => {
    expect(signInErrorMessage(new AppleSignInError('ERR_UNAVAILABLE'), t)).toBe(
      'auth.errors.appleUnavailable',
    );
    expect(signInErrorMessage(new AppleSignInError('ERR_FAILED'), t)).toBe('auth.errors.failed');
  });
});

describe('E2E Google adapter', () => {
  it('asks the E2E API for a token bound to the nonce', async () => {
    const fetchImpl = jest.fn(async () => fakeResponse({ status: 200, body: { idToken: 'tok' } }));
    const adapter = createE2eGoogleSignIn('http://10.0.2.2:3000', fetchImpl as never);
    await expect(adapter.signIn('id', 'nonce-9')).resolves.toBe('tok');
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://10.0.2.2:3000/v1/e2e/google-id-token',
      expect.objectContaining({ body: JSON.stringify({ nonce: 'nonce-9' }) }),
    );
    fetchImpl.mockResolvedValueOnce(fakeResponse({ status: 404, body: {} }));
    await expect(adapter.signIn('id', 'n')).rejects.toThrow('E2E token server unavailable');
    await expect(adapter.signOut()).resolves.toBeUndefined();
    expect(e2eAuthEnabled({ e2eAuth: true })).toBe(true);
    expect(e2eAuthEnabled({})).toBe(false);
    expect(e2eAuthEnabled(undefined)).toBe(false);
  });

  it('signs for the web E2E test account when one is set', async () => {
    const fetchImpl = jest.fn(async () => fakeResponse({ status: 200, body: { idToken: 'tok' } }));
    const adapter = createE2eGoogleSignIn('http://localhost:3000', fetchImpl as never, () => 'p-1');
    await adapter.signIn('id', 'nonce-1');
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://localhost:3000/v1/e2e/google-id-token',
      expect.objectContaining({ body: JSON.stringify({ nonce: 'nonce-1', subject: 'p-1' }) }),
    );
  });
});

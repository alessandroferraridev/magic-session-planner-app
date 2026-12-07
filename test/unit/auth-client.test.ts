import { ApiError } from '@/api/http-client';
import type { AuthApi, AuthTokens } from '@/auth/auth-api';
import { AuthClient, type DeviceSecrets, type GoogleSignInAdapter } from '@/auth/auth-client';

const tokens = (n: number, onboardingComplete = false): AuthTokens => ({
  accessToken: `access-${n}`,
  accessTokenExpiresAt: '2026-12-02T10:15:00Z',
  refreshToken: `refresh-${n}`,
  refreshTokenExpiresAt: '2027-01-01T00:00:00Z',
  user: { id: 'user-1', onboardingComplete },
});

function setup(stored: string | null = null) {
  let refreshToken = stored;
  const api = {
    start: jest.fn(async () => ({ transactionId: 'tx-1', nonce: 'nonce-1', expiresAt: '' })),
    exchange: jest.fn(async () => tokens(1)),
    refresh: jest.fn(async (_t: string) => tokens(2, true)),
    logout: jest.fn(async () => undefined),
    logoutAll: jest.fn(async () => undefined),
  } as unknown as jest.Mocked<AuthApi>;
  const google: jest.Mocked<GoogleSignInAdapter> = {
    signIn: jest.fn(async (_id: string, _nonce: string) => 'google-id-token'),
    signOut: jest.fn(async () => undefined),
  };
  const secrets: DeviceSecrets = {
    installationId: async () => 'install-1',
    codeVerifier: async () => ({ verifier: 'verifier-1', challenge: 'challenge-1' }),
    refreshToken: {
      get: async () => refreshToken,
      set: async (t) => {
        refreshToken = t;
      },
      clear: async () => {
        refreshToken = null;
      },
    },
  };
  const client = new AuthClient(api, google, secrets, {
    googleWebClientId: 'web-id',
    platform: 'android',
  });
  return { client, api, google, secrets, storedToken: () => refreshToken };
}

describe('AuthClient', () => {
  it('starts signed out without a stored refresh token', async () => {
    const { client, api } = setup();
    await client.restore();
    expect(client.getState()).toEqual({ status: 'signed-out' });
    expect(api.refresh).not.toHaveBeenCalled();
  });

  it('ends signed out when device storage cannot be read', async () => {
    const { client, api, secrets } = setup();
    secrets.refreshToken.get = async () => {
      throw new Error('keychain unavailable');
    };
    await client.restore();
    expect(client.getState()).toEqual({ status: 'signed-out' });
    expect(api.refresh).not.toHaveBeenCalled();
  });

  it('signs in with the transaction nonce and keeps only the refresh token on disk', async () => {
    const { client, api, google, storedToken } = setup();
    const states: string[] = [];
    client.subscribe((s) => states.push(s.status));
    await client.signInWithGoogle();
    expect(api.start).toHaveBeenCalledWith('google', {
      installationId: 'install-1',
      platform: 'android',
      codeChallenge: 'challenge-1',
    });
    expect(google.signIn).toHaveBeenCalledWith('web-id', 'nonce-1');
    expect(api.exchange).toHaveBeenCalledWith('google', {
      transactionId: 'tx-1',
      codeVerifier: 'verifier-1',
      installationId: 'install-1',
      idToken: 'google-id-token',
    });
    expect(storedToken()).toBe('refresh-1');
    expect(client.getState()).toEqual({
      status: 'signed-in',
      userId: 'user-1',
      onboardingComplete: false,
    });
    expect(states).toEqual(['signed-in']);
  });

  it('restores a stored session with one refresh', async () => {
    const { client, api, storedToken } = setup('refresh-0');
    await client.restore();
    expect(api.refresh).toHaveBeenCalledWith('refresh-0');
    expect(storedToken()).toBe('refresh-2');
    expect(client.getState()).toMatchObject({ status: 'signed-in', onboardingComplete: true });
  });

  it('serializes concurrent refreshes so a token is never presented twice', async () => {
    const { client, api } = setup('refresh-0');
    const results = await Promise.all([client.refresh(), client.refresh(), client.refresh()]);
    expect(results).toEqual([true, true, true]);
    expect(api.refresh).toHaveBeenCalledTimes(1);
  });

  it('refreshes once and retries once when an authorized call gets 401', async () => {
    const { client, api } = setup('refresh-0');
    await client.restore();
    const call = jest
      .fn<Promise<string>, [string]>()
      .mockRejectedValueOnce(new ApiError('http', 401, 'UNAUTHENTICATED'))
      .mockResolvedValueOnce('ok');
    await expect(client.authorized(call)).resolves.toBe('ok');
    expect(call.mock.calls.map((c) => c[0])).toEqual(['access-2', 'access-2']);
    expect(api.refresh).toHaveBeenCalledTimes(2);
  });

  it('does not retry other errors', async () => {
    const { client } = setup('refresh-0');
    await client.restore();
    const call = jest.fn(async () => {
      throw new ApiError('http', 409, 'CONFLICT');
    });
    await expect(client.authorized(call)).rejects.toMatchObject({ status: 409 });
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('ends the session when the refresh token is rejected', async () => {
    const { client, api, google, storedToken } = setup('refresh-0');
    api.refresh.mockRejectedValueOnce(new ApiError('http', 401, 'REFRESH_TOKEN_INVALID'));
    await client.restore();
    expect(client.getState()).toEqual({ status: 'signed-out' });
    expect(storedToken()).toBeNull();
    expect(google.signOut).toHaveBeenCalled();
  });

  it('keeps the stored token after a network failure for a later explicit retry', async () => {
    const { client, api, storedToken } = setup('refresh-0');
    api.refresh.mockRejectedValueOnce(new ApiError('network'));
    await client.restore();
    expect(client.getState()).toEqual({ status: 'signed-out' });
    expect(storedToken()).toBe('refresh-0');
  });

  it('signs out locally even when the server cannot be reached', async () => {
    const { client, api, storedToken } = setup('refresh-0');
    await client.restore();
    api.logoutAll.mockRejectedValueOnce(new ApiError('network'));
    await client.logout(true);
    expect(api.logoutAll).toHaveBeenCalledWith('access-2');
    expect(storedToken()).toBeNull();
    expect(client.getState()).toEqual({ status: 'signed-out' });
  });

  it('fails authorized calls without a session', async () => {
    const { client } = setup();
    await expect(client.authorized(async () => 'x')).rejects.toMatchObject({ status: 401 });
  });

  it('marks onboarding complete only for a signed-in session', async () => {
    const { client } = setup();
    client.markOnboarded();
    expect(client.getState()).toEqual({ status: 'loading' });
    await client.signInWithGoogle();
    client.markOnboarded();
    expect(client.getState()).toMatchObject({ onboardingComplete: true });
  });
});

describe('AuthClient account deletion', () => {
  it('proves the provider, deletes and signs out', async () => {
    const { client, api, google, storedToken } = setup('refresh-0');
    Object.assign(api, {
      startDeletion: jest.fn(async () => ({
        transactionId: 'tx-9',
        nonce: 'nonce-9',
        expiresAt: '',
      })),
      deleteMe: jest.fn(async () => ({ requestId: 'req-1', status: 'deleted' })),
    });
    await client.restore();
    await expect(client.deleteAccount('google')).resolves.toBe('deleted');
    expect(api.startDeletion).toHaveBeenCalledWith('access-2', 'google', {
      installationId: 'install-1',
      platform: 'android',
      codeChallenge: 'challenge-1',
    });
    expect(google.signIn).toHaveBeenCalledWith('web-id', 'nonce-9');
    expect(api.deleteMe).toHaveBeenCalledWith('access-2', {
      transactionId: 'tx-9',
      codeVerifier: 'verifier-1',
      installationId: 'install-1',
      provider: 'google',
      proofs: { google: { idToken: 'google-id-token' } },
    });
    expect(storedToken()).toBeNull();
    expect(client.getState()).toEqual({ status: 'signed-out' });
  });

  it('keeps the session when the deletion is refused', async () => {
    const { client, api } = setup('refresh-0');
    Object.assign(api, {
      startDeletion: jest.fn(async () => ({
        transactionId: 'tx-9',
        nonce: 'nonce-9',
        expiresAt: '',
      })),
      deleteMe: jest.fn(async () => {
        throw new ApiError('http', 400, 'AUTH_TRANSACTION_INVALID');
      }),
    });
    await client.restore();
    await expect(client.deleteAccount('google')).rejects.toThrow(ApiError);
    expect(client.getState()).toMatchObject({ status: 'signed-in' });
  });

  it('on the web, leaves for Google and finishes on return', async () => {
    const { client, api, google } = setup('refresh-0');
    const redirect = jest.fn(async () => undefined);
    Object.assign(google, { redirect });
    Object.assign(api, {
      startDeletion: jest.fn(async () => ({
        transactionId: 'tx-9',
        nonce: 'nonce-9',
        expiresAt: '',
      })),
      deleteMe: jest.fn(async () => ({ requestId: 'req-1', status: 'deleted' })),
    });
    await client.restore();
    await expect(client.deleteAccount('google')).resolves.toBe('redirected');
    expect(redirect).toHaveBeenCalledWith('web-id', 'nonce-9', {
      transactionId: 'tx-9',
      codeVerifier: 'verifier-1',
      installationId: 'install-1',
      purpose: 'delete',
    });
    expect(api.deleteMe).not.toHaveBeenCalled();

    await client.completeDeletionRedirect({
      transactionId: 'tx-9',
      codeVerifier: 'verifier-1',
      installationId: 'install-1',
      purpose: 'delete',
      idToken: 'web-id-token',
    });
    expect(api.deleteMe).toHaveBeenCalledWith('access-2', {
      transactionId: 'tx-9',
      codeVerifier: 'verifier-1',
      installationId: 'install-1',
      provider: 'google',
      proofs: { google: { idToken: 'web-id-token' } },
    });
    expect(client.getState()).toEqual({ status: 'signed-out' });
  });
});

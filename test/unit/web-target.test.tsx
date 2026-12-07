/**
 * Web target (web.md): the browser-only adapters, imported explicitly by
 * their `.web` path because the Jest preset resolves native files.
 */
import { render, screen } from '@testing-library/react-native';
import type { AuthApi, AuthTokens } from '@/auth/auth-api';
import { AuthClient, type DeviceSecrets } from '@/auth/auth-client';
import {
  consumeGoogleRedirect,
  createGoogleRedirectSignIn,
  googleAuthorizationUrl,
  GOOGLE_REDIRECT_PATH,
  type RedirectEnv,
} from '@/auth/google-redirect';
import { consumeCurrentGoogleRedirect } from '@/auth/google-sign-in';
import { confirmAction } from '@/components/confirm.web';
import { DateTimeField } from '@/components/DateTimeField.web';
import {
  canOpenLocationSettings,
  currentPosition,
  openLocationSettings,
} from '@/features/discovery/device-location.web';
import { secureStorage } from '@/storage/secure-storage.web';
import { GoogleSignInError } from '../../modules/google-credential-sign-in';

const ORIGIN = 'https://msp-web-staging.vercel.app';

function redirectEnv(now = 1_000_000) {
  const store = new Map<string, string>();
  const env: RedirectEnv & { assigned: string[]; clock: { now: number } } = {
    origin: ORIGIN,
    storage: {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => void store.set(k, v),
      removeItem: (k) => void store.delete(k),
    },
    assigned: [],
    assign(url) {
      this.assigned.push(url);
    },
    randomState: () => 'state-1',
    clock: { now },
    now() {
      return this.clock.now;
    },
  };
  return { env, store };
}

const pending = { transactionId: 'tx-1', codeVerifier: 'verifier-1', installationId: 'install-1' };

describe('Google redirect sign-in (web)', () => {
  it('builds an OpenID ID-token request bound to the transaction nonce', () => {
    const url = new URL(googleAuthorizationUrl('web-id', `${ORIGIN}/auth/google`, 'n-1', 's-1'));
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'web-id',
      redirect_uri: `${ORIGIN}/auth/google`,
      response_type: 'id_token',
      scope: 'openid',
      nonce: 'n-1',
      state: 's-1',
      prompt: 'select_account',
    });
  });

  it('keeps the proof for the redirect and returns it once with the ID token', async () => {
    const { env, store } = redirectEnv();
    const adapter = createGoogleRedirectSignIn(env);
    await adapter.redirect?.('web-id', 'nonce-1', pending);
    expect(env.assigned).toHaveLength(1);
    const sent = new URL(env.assigned[0] as string);
    expect(sent.searchParams.get('redirect_uri')).toBe(ORIGIN + GOOGLE_REDIRECT_PATH);
    expect(sent.searchParams.get('nonce')).toBe('nonce-1');
    expect(store.size).toBe(1);

    const outcome = consumeGoogleRedirect('#state=state-1&id_token=jwt-1', env);
    expect(outcome).toEqual({ kind: 'ok', result: { ...pending, idToken: 'jwt-1' } });
    expect(store.size).toBe(0);
    // A replayed fragment finds nothing.
    expect(consumeGoogleRedirect('#state=state-1&id_token=jwt-1', env)).toMatchObject({
      kind: 'error',
    });
  });

  it('carries the account deletion purpose across the redirect', async () => {
    const { env } = redirectEnv();
    await createGoogleRedirectSignIn(env).redirect?.('web-id', 'nonce-1', {
      ...pending,
      purpose: 'delete',
    });
    expect(consumeGoogleRedirect('#state=state-1&id_token=jwt-1', env)).toEqual({
      kind: 'ok',
      result: { ...pending, purpose: 'delete', idToken: 'jwt-1' },
    });
  });

  it.each([
    ['a wrong state', '#state=other&id_token=jwt-1', 'ERR_SIGN_IN_FAILED', 0],
    ['a cancelled consent', '#state=state-1&error=access_denied', 'ERR_CANCELLED', 0],
    ['a provider error', '#state=state-1&error=server_error', 'ERR_SIGN_IN_FAILED', 0],
    ['a missing token', '#state=state-1', 'ERR_SIGN_IN_FAILED', 0],
    ['an expired proof', '#state=state-1&id_token=jwt-1', 'ERR_SIGN_IN_FAILED', 11 * 60_000],
  ])('rejects %s', async (_name, hash, code, later) => {
    const { env } = redirectEnv();
    await createGoogleRedirectSignIn(env).redirect?.('web-id', 'nonce-1', pending);
    env.clock.now += later;
    const outcome = consumeGoogleRedirect(hash, env);
    expect(outcome.kind).toBe('error');
    expect(outcome.kind === 'error' && outcome.error.code).toBe(code);
  });

  it('fails closed on unreadable pending data and has no native sign-in', async () => {
    const { env, store } = redirectEnv();
    store.set('msp:google-sign-in', '{not json');
    expect(consumeGoogleRedirect('#state=state-1&id_token=x', env).kind).toBe('error');
    await expect(createGoogleRedirectSignIn(env).signIn('web-id', 'n')).rejects.toBeInstanceOf(
      GoogleSignInError,
    );
    await expect(createGoogleRedirectSignIn(env).signOut()).resolves.toBeUndefined();
  });

  it('is a no-op on native builds', () => {
    expect(consumeCurrentGoogleRedirect()).toBeNull();
  });
});

describe('AuthClient with a redirecting provider', () => {
  const tokens: AuthTokens = {
    accessToken: 'access-1',
    accessTokenExpiresAt: '',
    refreshToken: 'refresh-1',
    refreshTokenExpiresAt: '',
    user: { id: 'user-1', onboardingComplete: true },
  };

  it('stores the proof, leaves for Google and completes on return', async () => {
    const api = {
      start: jest.fn(async () => ({ transactionId: 'tx-1', nonce: 'nonce-1', expiresAt: '' })),
      exchange: jest.fn(async () => tokens),
    } as unknown as jest.Mocked<AuthApi>;
    const redirect = jest.fn(async () => undefined);
    const google = { signIn: jest.fn(), redirect, signOut: jest.fn(async () => undefined) };
    let stored: string | null = null;
    const secrets: DeviceSecrets = {
      installationId: async () => 'install-1',
      codeVerifier: async () => ({ verifier: 'verifier-1', challenge: 'challenge-1' }),
      refreshToken: {
        get: async () => stored,
        set: async (t) => {
          stored = t;
        },
        clear: async () => {
          stored = null;
        },
      },
    };
    const client = new AuthClient(api, google, secrets, {
      googleWebClientId: 'web-id',
      platform: 'web',
    });
    await client.signInWithGoogle();
    expect(api.start).toHaveBeenCalledWith('google', {
      installationId: 'install-1',
      platform: 'web',
      codeChallenge: 'challenge-1',
    });
    expect(redirect).toHaveBeenCalledWith('web-id', 'nonce-1', pending);
    expect(google.signIn).not.toHaveBeenCalled();
    expect(api.exchange).not.toHaveBeenCalled();

    await client.completeGoogleRedirect({ ...pending, idToken: 'jwt-1' });
    expect(api.exchange).toHaveBeenCalledWith('google', { ...pending, idToken: 'jwt-1' });
    expect(client.getState()).toEqual({
      status: 'signed-in',
      userId: 'user-1',
      onboardingComplete: true,
    });
    expect(stored).toBe('refresh-1');
  });
});

describe('web storage', () => {
  const data = new Map<string, string>();
  const fake = {
    getItem: jest.fn((k: string) => data.get(k) ?? null),
    setItem: jest.fn((k: string, v: string) => void data.set(k, v)),
    removeItem: jest.fn((k: string) => void data.delete(k)),
  };
  beforeEach(() => {
    data.clear();
    Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true });
  });
  afterAll(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });

  it('keeps values under an app prefix in localStorage', async () => {
    await secureStorage.set('refresh-token', 'r-1');
    expect(data.get('msp:refresh-token')).toBe('r-1');
    expect(await secureStorage.get('refresh-token')).toBe('r-1');
    await secureStorage.remove('refresh-token');
    expect(await secureStorage.get('refresh-token')).toBeNull();
  });

  it('behaves as empty when storage is blocked', async () => {
    fake.getItem.mockImplementationOnce(() => {
      throw new Error('SecurityError');
    });
    expect(await secureStorage.get('x')).toBeNull();
    delete (globalThis as { localStorage?: unknown }).localStorage;
    expect(await secureStorage.get('x')).toBeNull();
    await expect(secureStorage.set('x', 'y')).resolves.toBeUndefined();
    await expect(secureStorage.remove('x')).resolves.toBeUndefined();
  });
});

describe('browser location', () => {
  const geo = (run: (ok: PositionCallback, fail: PositionErrorCallback) => void): Geolocation =>
    ({ getCurrentPosition: jest.fn(run) }) as unknown as Geolocation;
  const error = (code: number) =>
    ({
      code,
      PERMISSION_DENIED: 1,
      POSITION_UNAVAILABLE: 2,
      TIMEOUT: 3,
    }) as GeolocationPositionError;

  it('returns one approximate position', async () => {
    const g = geo((ok) =>
      ok({ coords: { latitude: 45.46, longitude: 9.19 } } as GeolocationPosition),
    );
    await expect(currentPosition(g)).resolves.toEqual({
      status: 'ok',
      position: { latitude: 45.46, longitude: 9.19 },
    });
    expect(g.getCurrentPosition).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Function),
      expect.objectContaining({ enableHighAccuracy: false }),
    );
  });

  it('maps a refusal to site-settings recovery and other failures to unavailable', async () => {
    await expect(currentPosition(geo((_ok, fail) => fail(error(1))))).resolves.toEqual({
      status: 'denied',
      canAskAgain: false,
    });
    await expect(currentPosition(geo((_ok, fail) => fail(error(3))))).resolves.toEqual({
      status: 'unavailable',
    });
    await expect(currentPosition(undefined)).resolves.toEqual({ status: 'unavailable' });
    expect(canOpenLocationSettings).toBe(false);
    await expect(openLocationSettings()).resolves.toBeUndefined();
  });
});

describe('browser confirmation', () => {
  const options = (onConfirm: () => void) => ({
    title: 'Unlink?',
    message: 'Sure?',
    cancel: 'Cancel',
    confirm: 'Unlink',
    onConfirm,
  });

  it('runs the action only when the user confirms', () => {
    const onConfirm = jest.fn();
    const confirm = jest.fn(() => false);
    globalThis.confirm = confirm;
    confirmAction(options(onConfirm));
    expect(confirm).toHaveBeenCalledWith('Unlink?\n\nSure?');
    expect(onConfirm).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    confirmAction(options(onConfirm));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});

describe('browser date and time input', () => {
  it('renders a native input and passes wall-clock values through', async () => {
    const onChange = jest.fn();
    const { container } = await render(
      <DateTimeField
        mode="date"
        label="Date"
        value="2026-12-24"
        minimumDate={new Date(2026, 11, 7, 12)}
        onChange={onChange}
        testID="web-date"
      />,
    );
    expect(screen.getByText('Date')).toBeTruthy();
    const input = container.queryAll(
      (n) => (n.type as unknown) === 'input' && n.props.type === 'date',
    )[0];
    expect(input?.props).toMatchObject({ value: '2026-12-24', min: '2026-12-07' });
    input?.props.onChange({ target: { value: '2026-12-31' } });
    input?.props.onChange({ target: { value: '' } });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('2026-12-31');
  });
});

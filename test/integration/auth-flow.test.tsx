import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import Constants from 'expo-constants';
import { Alert } from 'react-native';
import type { AppleSignInAdapter } from '@/auth/apple-sign-in';
import { createAuthApi } from '@/auth/auth-api';
import { AuthClient } from '@/auth/auth-client';
import { AuthProvider } from '@/auth/AuthProvider';
import { refreshTokenStore } from '@/auth/device-secrets';
import { AuthGate } from '@/features/auth/AuthScreens';
import { SettingsScreen } from '@/features/auth/SettingsScreen';
import { createI18n } from '@/i18n';
import { Providers } from '@/providers/AppProviders';
import { createQueryClient } from '@/query/query-client';
import { fakeResponse } from '../support/fetch';

jest.mock('expo-router', () => {
  const { Text: RNText } = jest.requireActual('react-native');
  return {
    Link: ({
      children,
      href,
      testID,
      asChild,
    }: {
      children: React.ReactNode;
      href: string;
      testID?: string;
      asChild?: boolean;
    }) =>
      asChild ? (
        children
      ) : (
        <RNText testID={testID} accessibilityRole="link" accessibilityHint={href}>
          {children}
        </RNText>
      ),
    Redirect: ({ href }: { href: string }) => <RNText testID="redirect">{href}</RNText>,
    useRouter: () => ({
      push: jest.fn(),
      back: jest.fn(),
      replace: jest.fn(),
      canGoBack: () => false,
    }),
  };
});

const API = 'https://api.test';
const ME_INCOMPLETE = {
  id: 'user-1',
  displayName: null,
  preferredLocale: 'en',
  adultDeclared: false,
  policyVersion: null,
  currentPolicyVersion: '2026-12-02',
  onboardingComplete: false,
};
const tokens = (onboardingComplete: boolean) => ({
  accessToken: 'access-1',
  accessTokenExpiresAt: '2026-12-02T10:15:00Z',
  refreshToken: 'refresh-1',
  refreshTokenExpiresAt: '2027-01-01T00:00:00Z',
  user: { id: 'user-1', onboardingComplete },
});

type Route = (body: unknown) => { status: number; body?: unknown };
let routes: Record<string, Route>;
let calls: { key: string; body: unknown; auth: string | undefined }[];
let fetchMock: jest.SpiedFunction<typeof fetch>;
const clients: ReturnType<typeof createQueryClient>[] = [];

let profile: Record<string, unknown>;

beforeEach(() => {
  calls = [];
  profile = { ...ME_INCOMPLETE };
  routes = {
    'POST /v1/auth/google/start': () => ({
      status: 200,
      body: { transactionId: 'tx-1', nonce: 'nonce-1', expiresAt: '2026-12-02T10:10:00Z' },
    }),
    'POST /v1/auth/google/exchange': () => ({ status: 200, body: tokens(false) }),
    'GET /v1/me': () => ({ status: 200, body: profile }),
    'PATCH /v1/me': (body) => {
      profile = {
        ...profile,
        displayName: (body as { displayName: string }).displayName,
        onboardingComplete: true,
      };
      return { status: 200, body: profile };
    },
    'GET /v1/me/auth-sessions': () => ({
      status: 200,
      body: {
        sessions: [
          {
            id: 's-1',
            platform: 'android',
            createdAt: '2026-12-01T10:00:00Z',
            lastUsedAt: '2026-12-02T09:00:00Z',
            current: true,
          },
          {
            id: 's-2',
            platform: 'android',
            createdAt: '2026-11-01T10:00:00Z',
            lastUsedAt: '2026-11-20T09:00:00Z',
            current: false,
          },
        ],
      },
    }),
    'GET /v1/me/identities': () => ({
      status: 200,
      body: { identities: [{ provider: 'google', linkedAt: '' }] },
    }),
    'DELETE /v1/me/auth-sessions/s-2': () => ({ status: 204 }),
    'POST /v1/auth/logout': () => ({ status: 204 }),
  };
  fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const key = `${init?.method ?? 'GET'} ${url.pathname}`;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ key, body, auth: headers.Authorization });
    const route = routes[key];
    if (!route) return fakeResponse({ status: 404, body: { code: 'NOT_FOUND' } });
    const { status, body: responseBody } = route(body);
    return { ...fakeResponse({ status, body: responseBody }), status } as Response;
  });
});

afterEach(() => {
  fetchMock.mockRestore();
  clients.splice(0).forEach((c) => c.clear());
});

function renderWith(
  ui: React.ReactElement,
  googleSignIn = jest.fn(async () => 'google-id-token'),
  apple?: AppleSignInAdapter,
) {
  const api = createAuthApi(API);
  const client = new AuthClient(
    api,
    { signIn: googleSignIn, signOut: async () => undefined },
    {
      installationId: async () => 'install-1',
      codeVerifier: async () => ({ verifier: 'v'.repeat(43), challenge: 'c'.repeat(43) }),
      refreshToken: refreshTokenStore,
    },
    { googleWebClientId: 'web-id', platform: 'android', appleReturnUrl: 'msp://auth/apple' },
    apple,
  );
  const queryClient = createQueryClient();
  clients.push(queryClient);
  return {
    client,
    googleSignIn,
    view: render(
      <Providers queryClient={queryClient} i18n={createI18n('en')}>
        <AuthProvider value={{ client, api }}>{ui}</AuthProvider>
      </Providers>,
    ),
  };
}

describe('sign-in and onboarding flow', () => {
  it('signs in with Google, completes onboarding and reaches home', async () => {
    const { googleSignIn, view } = renderWith(<AuthGate />);
    await view;
    expect(
      await screen.findByRole('header', { name: 'Organize Magic games near you' }),
    ).toBeOnTheScreen();

    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Continue with Google' }));
    expect(googleSignIn).toHaveBeenCalledWith('web-id', 'nonce-1');
    expect(await screen.findByRole('header', { name: 'Complete your profile' })).toBeOnTheScreen();

    const submit = screen.getByRole('button', { name: 'Continue' });
    expect(submit).toBeDisabled();
    await user.type(screen.getByLabelText('Public display name'), 'J');
    await user.press(screen.getByRole('checkbox', { name: 'I confirm I am 18 or older' }));
    await user.press(screen.getByRole('checkbox', { name: /I accept the terms.*2026-12-02/ }));
    await user.press(submit);
    // The local mirror of the name rules prevents a pointless request.
    expect(await screen.findByText('Use 2 to 40 characters.')).toBeOnTheScreen();
    expect(calls.some((c) => c.key === 'PATCH /v1/me')).toBe(false);

    await user.type(screen.getByLabelText('Public display name'), 'ace');
    await user.press(submit);
    expect(await screen.findByRole('header', { name: 'Welcome, Jace' })).toBeOnTheScreen();
    const patch = calls.find((c) => c.key === 'PATCH /v1/me');
    expect(patch).toMatchObject({
      body: { displayName: 'Jace', adultDeclaration: true, acceptPolicyVersion: '2026-12-02' },
      auth: 'Bearer access-1',
    });
    expect(await refreshTokenStore.get()).toBe('refresh-1');
  });

  it('shows the server name rule when the display name is not allowed', async () => {
    routes['PATCH /v1/me'] = () => ({ status: 422, body: { code: 'CONTENT_NOT_ALLOWED' } });
    const { client, view } = renderWith(<AuthGate />);
    await view;
    await client.signInWithGoogle();
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Public display name'), 'Site Admin');
    await user.press(screen.getByRole('checkbox', { name: 'I confirm I am 18 or older' }));
    await user.press(screen.getByRole('checkbox', { name: /I accept the terms/ }));
    await user.press(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText(/cannot suggest staff or the service/)).toBeOnTheScreen();
  });

  it('stays on sign-in silently when the user cancels Google', async () => {
    const cancelled = jest.fn(async () => {
      const { GoogleSignInError } = jest.requireActual('../../modules/google-credential-sign-in');
      throw new GoogleSignInError('ERR_CANCELLED');
    });
    const { view } = renderWith(<AuthGate />, cancelled);
    await view;
    await userEvent
      .setup()
      .press(await screen.findByRole('button', { name: 'Continue with Google' }));
    await waitFor(() => expect(cancelled).toHaveBeenCalled());
    expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
    expect(calls.some((c) => c.key.includes('exchange'))).toBe(false);
  });

  it('explains a throttled sign-in with the retry delay', async () => {
    routes['POST /v1/auth/google/start'] = () => ({ status: 429, body: { code: 'RATE_LIMITED' } });
    const { view } = renderWith(<AuthGate />);
    await view;
    await userEvent
      .setup()
      .press(await screen.findByRole('button', { name: 'Continue with Google' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Too many attempts/);
  });
});

describe('settings', () => {
  it('lists devices, revokes another device and signs out', async () => {
    routes['POST /v1/auth/google/exchange'] = () => ({ status: 200, body: tokens(true) });
    const { client, view } = renderWith(<SettingsScreen />);
    await view;
    expect(screen.getByTestId('redirect')).toHaveTextContent('/');
    await client.signInWithGoogle();

    expect(await screen.findByText(/This device · Android/)).toBeOnTheScreen();
    expect(screen.getByTestId('linked-providers')).toHaveTextContent('Google');
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Sign out this device' }));
    await waitFor(() =>
      expect(calls.some((c) => c.key === 'DELETE /v1/me/auth-sessions/s-2')).toBe(true),
    );

    await user.press(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(client.getState()).toEqual({ status: 'signed-out' }));
    expect(
      calls.some((c) => c.key === 'POST /v1/auth/logout' && c.auth === 'Bearer access-1'),
    ).toBe(true);
    expect(await refreshTokenStore.get()).toBeNull();
  });
});

describe('sign-in methods with Apple enabled', () => {
  const extra = (Constants.expoConfig ?? {}) as { extra?: Record<string, unknown> };
  let previous: Record<string, unknown> | undefined;
  const apple: AppleSignInAdapter = {
    native: jest.fn(async () => ({ idToken: 'apple-id', authorizationCode: 'apple-code' })),
    browser: jest.fn(async () => 'k'.repeat(43)),
  };

  beforeEach(() => {
    previous = extra.extra;
    extra.extra = { ...previous, buildAuthProviders: ['google', 'apple'] };
    routes['GET /v1/auth/providers'] = () => ({
      status: 200,
      body: {
        providers: [
          { id: 'google', flows: { android: 'native', ios: 'native' } },
          { id: 'apple', flows: { android: 'browser', ios: 'native' } },
        ],
      },
    });
    routes['POST /v1/auth/google/exchange'] = () => ({ status: 200, body: tokens(true) });
    routes['POST /v1/me/identities/apple/start'] = () => ({
      status: 200,
      body: {
        transactionId: 'tx-link',
        nonce: 'nonce-link',
        expiresAt: '',
        authorizationUrl: 'https://appleid.apple.com/auth/authorize?state=tx-link',
      },
    });
  });

  afterEach(() => {
    extra.extra = previous;
  });

  it('offers Apple on sign-in and explains the single-method risk', async () => {
    const { view } = renderWith(<AuthGate />, undefined, apple);
    await view;
    expect(await screen.findByRole('button', { name: 'Continue with Apple' })).toBeOnTheScreen();
  });

  it('links Apple with both proofs and shows a cross-account refusal', async () => {
    routes['POST /v1/me/identities/apple/link'] = () => ({
      status: 409,
      body: { code: 'IDENTITY_ALREADY_LINKED' },
    });
    const { client, view } = renderWith(<SettingsScreen />, undefined, apple);
    await view;
    await client.signInWithGoogle();
    expect(await screen.findByTestId('only-method')).toHaveTextContent(
      /only sign-in method.*Link a second/,
    );
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name: 'Link Apple' }));
    expect(await screen.findByTestId('identity-error')).toHaveTextContent(/never merged/);
    const link = calls.find((c) => c.key === 'POST /v1/me/identities/apple/link');
    expect(link?.body).toMatchObject({
      transactionId: 'tx-link',
      completionCode: 'k'.repeat(43),
      proofs: { google: { idToken: 'google-id-token' } },
    });

    routes['POST /v1/me/identities/apple/link'] = () => ({
      status: 200,
      body: {
        identities: [
          { provider: 'google', linkedAt: '' },
          { provider: 'apple', linkedAt: '' },
        ],
      },
    });
    await user.press(screen.getByRole('button', { name: 'Link Apple' }));
    expect(await screen.findByRole('button', { name: 'Remove Apple' })).toBeOnTheScreen();
    expect(screen.getByTestId('linked-providers')).toHaveTextContent('Google, Apple');
  });

  it('confirms before unlinking and signs out everywhere afterwards', async () => {
    routes['GET /v1/me/identities'] = () => ({
      status: 200,
      body: {
        identities: [
          { provider: 'google', linkedAt: '' },
          { provider: 'apple', linkedAt: '' },
        ],
      },
    });
    routes['POST /v1/me/identities/google/start'] = routes[
      'POST /v1/me/identities/apple/start'
    ] as Route;
    routes['DELETE /v1/me/identities/google'] = () => ({ status: 204 });
    const alert = jest.spyOn(Alert, 'alert');
    const { client, view } = renderWith(<SettingsScreen />, undefined, apple);
    await view;
    await client.signInWithGoogle();
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name: 'Remove Google' }));
    const [title, body, buttons] = alert.mock.calls.at(-1) as [
      string,
      string,
      { onPress?: () => void }[],
    ];
    expect(title).toBe('Remove Google?');
    expect(body).toMatch(/Every device, including this one, will be signed out/);
    buttons[1]?.onPress?.();
    await waitFor(() => expect(client.getState()).toEqual({ status: 'signed-out' }));
    const unlink = calls.find((c) => c.key === 'DELETE /v1/me/identities/google');
    expect(unlink?.body).toMatchObject({ completionCode: 'k'.repeat(43) });
    alert.mockRestore();
  });
});

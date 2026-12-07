import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { AuthApi } from '@/auth/auth-api';
import { AuthClient } from '@/auth/auth-client';
import { AuthProvider } from '@/auth/AuthProvider';
import type { RedirectOutcome } from '@/auth/google-redirect';
import { GoogleRedirectScreen } from '@/features/auth/GoogleRedirectScreen';
import { createI18n } from '@/i18n';
import { Providers } from '@/providers/AppProviders';
import { createQueryClient } from '@/query/query-client';
import { ApiError } from '@/api/http-client';
import { GoogleSignInError } from '../../modules/google-credential-sign-in';

jest.mock('expo-router', () => {
  const { Text: RNText } = jest.requireActual('react-native');
  return {
    Redirect: ({ href }: { href: string }) => <RNText testID="redirect">{href}</RNText>,
    useRouter: () => ({ back: jest.fn(), replace: jest.fn(), canGoBack: () => false }),
  };
});

const pending = { transactionId: 'tx-1', codeVerifier: 'v-1', installationId: 'i-1' };

function setup(exchange: () => Promise<unknown>, refreshToken: string | null = null) {
  const api = { exchange: jest.fn(exchange) } as unknown as AuthApi;
  let stored = refreshToken;
  const client = new AuthClient(
    api,
    { signIn: jest.fn(), signOut: async () => undefined },
    {
      installationId: async () => 'i-1',
      codeVerifier: async () => ({ verifier: 'v-1', challenge: 'c-1' }),
      refreshToken: {
        get: async () => stored,
        set: async (t) => {
          stored = t;
        },
        clear: async () => {
          stored = null;
        },
      },
    },
    { googleWebClientId: 'web-id', platform: 'web' },
  );
  return { api, client };
}

async function show(client: AuthClient, outcome: RedirectOutcome | null) {
  const consume = jest.fn(() => outcome);
  await render(
    <Providers queryClient={createQueryClient()} i18n={createI18n('en')}>
      <AuthProvider value={{ client, api: {} as AuthApi }}>
        <GoogleRedirectScreen consume={consume} />
      </AuthProvider>
    </Providers>,
  );
  return consume;
}

describe('Google web return route', () => {
  it('exchanges the returned ID token once and goes to the start screen', async () => {
    const { api, client } = setup(async () => ({
      accessToken: 'a',
      accessTokenExpiresAt: '',
      refreshToken: 'r',
      refreshTokenExpiresAt: '',
      user: { id: 'user-1', onboardingComplete: true },
    }));
    const consume = await show(client, { kind: 'ok', result: { ...pending, idToken: 'jwt' } });
    expect(await screen.findByTestId('redirect')).toHaveTextContent('/');
    expect(consume).toHaveBeenCalledTimes(1);
    expect(api.exchange).toHaveBeenCalledTimes(1);
    expect(client.getState()).toMatchObject({ status: 'signed-in', userId: 'user-1' });
  });

  it('finishes an account deletion and signs out', async () => {
    // After the page came back, the session continues from the stored refresh token.
    const { api, client } = setup(async () => {
      throw new Error('no exchange for a deletion');
    }, 'r-1');
    const deleteMe = jest.fn(async () => ({ requestId: 'req-1', status: 'deleted' }));
    Object.assign(api, {
      refresh: jest.fn(async () => ({
        accessToken: 'a-2',
        accessTokenExpiresAt: '',
        refreshToken: 'r-2',
        refreshTokenExpiresAt: '',
        user: { id: 'user-1', onboardingComplete: true },
      })),
      deleteMe,
    });
    await show(client, {
      kind: 'ok',
      result: { ...pending, purpose: 'delete', idToken: 'jwt' },
    });
    expect(await screen.findByTestId('redirect')).toHaveTextContent('/');
    expect(api.exchange).not.toHaveBeenCalled();
    expect(deleteMe).toHaveBeenCalledWith('a-2', {
      ...pending,
      provider: 'google',
      proofs: { google: { idToken: 'jwt' } },
    });
    expect(client.getState()).toEqual({ status: 'signed-out' });
  });

  it('explains a rejected exchange and returns to sign-in on request', async () => {
    const { client } = setup(async () => {
      throw new ApiError('http', 400, 'AUTH_TRANSACTION_INVALID');
    });
    await show(client, { kind: 'ok', result: { ...pending, idToken: 'jwt' } });
    expect(await screen.findByTestId('google-redirect-error')).toBeTruthy();
    expect(screen.getByText(/expired|scadut/i)).toBeTruthy();
    await userEvent.setup().press(screen.getByText('Back to sign-in'));
    await waitFor(() => expect(screen.getByTestId('redirect')).toHaveTextContent('/'));
  });

  it('says nothing when the user cancelled at Google', async () => {
    const { api, client } = setup(async () => ({}));
    await show(client, { kind: 'error', error: new GoogleSignInError('ERR_CANCELLED') });
    expect(screen.getByTestId('redirect')).toHaveTextContent('/');
    expect(api.exchange).not.toHaveBeenCalled();
  });

  it('shows a failure and redirects home when nothing was pending', async () => {
    const { client } = setup(async () => ({}));
    await show(client, { kind: 'error', error: new GoogleSignInError('ERR_SIGN_IN_FAILED') });
    expect(screen.getByTestId('google-redirect-error')).toBeTruthy();
    const { client: other } = setup(async () => ({}));
    await show(other, null);
    expect(screen.getAllByTestId('redirect').length).toBeGreaterThan(0);
  });
});

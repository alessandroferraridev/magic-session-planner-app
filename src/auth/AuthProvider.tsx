import Constants from 'expo-constants';
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';
import { Platform } from 'react-native';
import {
  clearGoogleCredentialState,
  signInWithGoogle,
} from '../../modules/google-credential-sign-in';
import { apiBaseUrl } from '@/config/env';
import { createAuthApi, type AuthApi } from './auth-api';
import { appleSignIn } from './apple-sign-in';
import { AuthClient, unavailableApple, type AuthState } from './auth-client';
import { createE2eGoogleSignIn, e2eAuthEnabled } from './e2e-google-sign-in';
import { buildAuthProviders } from './providers';
import { createCodeVerifier, getInstallationId, refreshTokenStore } from './device-secrets';

interface AuthContextValue {
  client: AuthClient;
  api: AuthApi;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function googleWebClientId(extra: unknown = Constants.expoConfig?.extra): string {
  const id = (extra as { googleWebClientId?: unknown } | undefined)?.googleWebClientId;
  return typeof id === 'string' ? id : '';
}

/** Fixed app return route of the Apple browser flow (must match the API's APPLE_APP_RETURN_URL). */
export function appleReturnUrl(extra: unknown = Constants.expoConfig?.extra): string {
  const url = (extra as { appleReturnUrl?: unknown } | undefined)?.appleReturnUrl;
  return typeof url === 'string' ? url : '';
}

export function createDefaultAuth(baseUrl: string | null = apiBaseUrl): AuthContextValue {
  const api = createAuthApi(baseUrl);
  const client = new AuthClient(
    api,
    e2eAuthEnabled(Constants.expoConfig?.extra)
      ? createE2eGoogleSignIn(baseUrl)
      : { signIn: signInWithGoogle, signOut: clearGoogleCredentialState },
    {
      installationId: getInstallationId,
      codeVerifier: createCodeVerifier,
      refreshToken: refreshTokenStore,
    },
    {
      googleWebClientId: googleWebClientId(),
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
      appleReturnUrl: appleReturnUrl(),
    },
    // Apple only in builds made with APP_APPLE_SIGN_IN=true.
    buildAuthProviders().includes('apple') ? appleSignIn : unavailableApple,
  );
  return { client, api };
}

/** Provides the auth client and restores a stored session once at start. */
export function AuthProvider({
  children,
  value,
}: {
  children: ReactNode;
  value?: AuthContextValue;
}) {
  const [auth] = useState(() => value ?? createDefaultAuth());
  useEffect(() => {
    if (auth.client.getState().status === 'loading') void auth.client.restore();
  }, [auth]);
  return <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth must be used inside AuthProvider');
  return auth;
}

export function useAuthState(): AuthState {
  const { client } = useAuth();
  return useSyncExternalStore(
    (listener) => client.subscribe(listener),
    () => client.getState(),
  );
}

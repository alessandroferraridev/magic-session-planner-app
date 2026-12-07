import { GoogleSignInError } from '../../modules/google-credential-sign-in';
import type { GoogleSignInAdapter, PendingGoogleRedirect } from './auth-client';

/** SPA route that receives Google's answer (registered as redirect URI). */
export const GOOGLE_REDIRECT_PATH = '/auth/google';
const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const PENDING_KEY = 'msp:google-sign-in';
/** The API transaction lives ten minutes; older pending data is ignored. */
const PENDING_TTL_MS = 10 * 60_000;

/** Browser services, injected so the flow is testable without a DOM. */
export interface RedirectEnv {
  origin: string;
  /** Tab-scoped storage (sessionStorage): survives the redirect only. */
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  assign(url: string): void;
  randomState(): string;
  now(): number;
}

interface StoredPending extends PendingGoogleRedirect {
  state: string;
  createdAt: number;
}

export type RedirectOutcome =
  | { kind: 'ok'; result: PendingGoogleRedirect & { idToken: string } }
  | { kind: 'error'; error: GoogleSignInError };

/** Google OpenID Connect authorization URL returning an ID token for `nonce`. */
export function googleAuthorizationUrl(
  clientId: string,
  redirectUri: string,
  nonce: string,
  state: string,
): string {
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'id_token',
    scope: 'openid',
    nonce,
    state,
    prompt: 'select_account',
  }).toString();
  return url.toString();
}

/**
 * Web "Sign in with Google" (web.md): a full-page redirect to Google's OpenID
 * endpoint returns an ID token bound to the API transaction nonce, which then
 * goes through the same exchange as on Android. The transaction proof waits
 * in sessionStorage with a random state; Google's answer arrives in the URL
 * fragment, which is never sent to a server.
 */
export function createGoogleRedirectSignIn(env: RedirectEnv): GoogleSignInAdapter {
  return {
    signIn: () => Promise.reject(new GoogleSignInError('ERR_UNSUPPORTED_PLATFORM')),
    async redirect(clientId, nonce, pending) {
      const state = env.randomState();
      const stored: StoredPending = { ...pending, state, createdAt: env.now() };
      env.storage.setItem(PENDING_KEY, JSON.stringify(stored));
      env.assign(googleAuthorizationUrl(clientId, env.origin + GOOGLE_REDIRECT_PATH, nonce, state));
    },
    signOut: async () => undefined,
  };
}

/**
 * Reads Google's answer from the redirect URL fragment. The pending proof is
 * removed in every case, so a fragment can be used only once.
 */
export function consumeGoogleRedirect(hash: string, env: RedirectEnv): RedirectOutcome {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const raw = env.storage.getItem(PENDING_KEY);
  env.storage.removeItem(PENDING_KEY);
  const fail = (code: 'ERR_CANCELLED' | 'ERR_SIGN_IN_FAILED'): RedirectOutcome => ({
    kind: 'error',
    error: new GoogleSignInError(code),
  });
  let pending: StoredPending | null = null;
  try {
    pending = raw ? (JSON.parse(raw) as StoredPending) : null;
  } catch {
    pending = null;
  }
  if (
    !pending ||
    typeof pending.state !== 'string' ||
    pending.state !== params.get('state') ||
    env.now() - pending.createdAt > PENDING_TTL_MS
  ) {
    return fail('ERR_SIGN_IN_FAILED');
  }
  if (params.get('error')) {
    return fail(params.get('error') === 'access_denied' ? 'ERR_CANCELLED' : 'ERR_SIGN_IN_FAILED');
  }
  const idToken = params.get('id_token');
  if (!idToken) return fail('ERR_SIGN_IN_FAILED');
  return {
    kind: 'ok',
    result: {
      transactionId: pending.transactionId,
      codeVerifier: pending.codeVerifier,
      installationId: pending.installationId,
      ...(pending.purpose === 'delete' ? { purpose: 'delete' as const } : {}),
      idToken,
    },
  };
}

import type { GoogleSignInAdapter } from './auth-client';

/**
 * Device E2E builds only (APP_E2E_AUTH=true, never distributed): stands in
 * for Android Credential Manager by asking the E2E test API, which runs with
 * controlled issuer keys, to sign a Google-shaped ID token for the
 * transaction nonce. Everything after it (exchange, sessions, refresh) is
 * the real client, and the real API verifier checks the token.
 */
export function createE2eGoogleSignIn(
  baseUrl: string | null,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): GoogleSignInAdapter {
  return {
    async signIn(_serverClientId, nonce) {
      const response = await fetchImpl(`${baseUrl ?? ''}/v1/e2e/google-id-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nonce }),
      });
      const body = (await response.json()) as { idToken?: unknown };
      if (!response.ok || typeof body.idToken !== 'string') {
        throw new Error('E2E token server unavailable');
      }
      return body.idToken;
    },
    signOut: async () => undefined,
  };
}

export function e2eAuthEnabled(extra: unknown): boolean {
  return (extra as { e2eAuth?: unknown } | undefined)?.e2eAuth === true;
}

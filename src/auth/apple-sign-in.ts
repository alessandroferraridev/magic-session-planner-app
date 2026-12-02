import * as AppleAuthentication from 'expo-apple-authentication';
import * as WebBrowser from 'expo-web-browser';

/** Why an Apple step ended without a credential; ERR_CANCELLED shows nothing. */
export type AppleSignInErrorCode = 'ERR_CANCELLED' | 'ERR_UNAVAILABLE' | 'ERR_FAILED';

export class AppleSignInError extends Error {
  constructor(readonly code: AppleSignInErrorCode) {
    super(`Apple sign-in ended: ${code}`);
    this.name = 'AppleSignInError';
  }
}

/** Apple provider boundary: native on iOS, system browser on Android. */
export interface AppleSignInAdapter {
  /** iOS: ID token carrying `nonce` plus the authorization code. */
  native(nonce: string): Promise<{ idToken: string; authorizationCode: string }>;
  /**
   * Android: opens Apple's page in the system browser and returns the
   * one-time completion code from the fixed app return route.
   */
  browser(authorizationUrl: string, returnUrl: string): Promise<string>;
}

async function native(nonce: string) {
  if (!(await AppleAuthentication.isAvailableAsync())) {
    throw new AppleSignInError('ERR_UNAVAILABLE');
  }
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    // No scopes: the app never reads Apple email or name.
    credential = await AppleAuthentication.signInAsync({ requestedScopes: [], nonce });
  } catch (error) {
    throw new AppleSignInError(
      (error as { code?: string }).code === 'ERR_REQUEST_CANCELED' ? 'ERR_CANCELLED' : 'ERR_FAILED',
    );
  }
  if (!credential.identityToken || !credential.authorizationCode) {
    throw new AppleSignInError('ERR_FAILED');
  }
  return { idToken: credential.identityToken, authorizationCode: credential.authorizationCode };
}

/** Reads `code` (or `error`) from the app return URL; nothing else is accepted. */
export function completionCodeFrom(url: string, returnUrl: string): string {
  if (!url.startsWith(`${returnUrl}?`)) throw new AppleSignInError('ERR_FAILED');
  const params = new URLSearchParams(url.slice(returnUrl.length + 1));
  if (params.get('error') === 'cancelled') throw new AppleSignInError('ERR_CANCELLED');
  const code = params.get('code');
  if (!code || !/^[A-Za-z0-9_-]{43}$/.test(code)) throw new AppleSignInError('ERR_FAILED');
  return code;
}

async function browser(authorizationUrl: string, returnUrl: string) {
  const result = await WebBrowser.openAuthSessionAsync(authorizationUrl, returnUrl);
  if (result.type !== 'success') throw new AppleSignInError('ERR_CANCELLED');
  return completionCodeFrom(result.url, returnUrl);
}

export const appleSignIn: AppleSignInAdapter = { native, browser };

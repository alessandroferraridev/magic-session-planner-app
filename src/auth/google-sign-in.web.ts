import * as Crypto from 'expo-crypto';
import {
  consumeGoogleRedirect,
  createGoogleRedirectSignIn,
  type RedirectEnv,
} from './google-redirect';

const memory = new Map<string, string>();
const fallbackStorage = {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
};

function sessionStore(): RedirectEnv['storage'] {
  try {
    return globalThis.sessionStorage ?? fallbackStorage;
  } catch {
    return fallbackStorage;
  }
}

const env: RedirectEnv = {
  origin: globalThis.location?.origin ?? '',
  storage: sessionStore(),
  assign: (url) => globalThis.location?.assign(url),
  randomState: () => Crypto.randomUUID(),
  now: () => Date.now(),
};

/** Web build: full-page redirect to Google (google-redirect.ts). */
export const googleSignIn = createGoogleRedirectSignIn(env);

/** Reads and clears Google's answer on the /auth/google route. */
export function consumeCurrentGoogleRedirect() {
  const hash = globalThis.location?.hash ?? '';
  globalThis.history?.replaceState(null, '', globalThis.location?.pathname ?? '/');
  return consumeGoogleRedirect(hash, env);
}

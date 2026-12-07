/**
 * Web build (web.md): browsers have no keystore, so values live in
 * localStorage under an app prefix. Only the rotating refresh token, the
 * installation ID and the language preference are stored; access tokens stay
 * in memory. Storage that is unavailable (private mode, blocked cookies)
 * behaves as empty instead of failing the app.
 */
const PREFIX = 'msp:';

function store(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export const secureStorage = {
  async get(key: string): Promise<string | null> {
    try {
      return store()?.getItem(PREFIX + key) ?? null;
    } catch {
      return null;
    }
  },
  async set(key: string, value: string): Promise<void> {
    store()?.setItem(PREFIX + key, value);
  },
  async remove(key: string): Promise<void> {
    try {
      store()?.removeItem(PREFIX + key);
    } catch {
      // Nothing stored.
    }
  },
};

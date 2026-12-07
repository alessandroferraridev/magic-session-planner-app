import { ApiError } from '@/api/http-client';
import type {
  AuthApi,
  AuthTokens,
  IdentityChange,
  IdentityList,
  ProviderId,
  StartResponse,
} from './auth-api';
import { AppleSignInError, type AppleSignInAdapter } from './apple-sign-in';

/** Used where the build cannot perform Apple (APP_APPLE_SIGN_IN=false). */
export const unavailableApple: AppleSignInAdapter = {
  native: () => Promise.reject(new AppleSignInError('ERR_UNAVAILABLE')),
  browser: () => Promise.reject(new AppleSignInError('ERR_UNAVAILABLE')),
};

const other = (p: ProviderId): ProviderId => (p === 'google' ? 'apple' : 'google');

/** Transaction proof kept across the web redirect to Google and back. */
export interface PendingGoogleRedirect {
  transactionId: string;
  codeVerifier: string;
  installationId: string;
  /** Account deletion proof instead of a sign-in. */
  purpose?: 'delete';
}

/** Provider boundary: Android Credential Manager, or the web redirect. */
export interface GoogleSignInAdapter {
  signIn(serverClientId: string, nonce: string): Promise<string>;
  /**
   * Web only (web.md): leaves the page for Google's sign-in; the ID token
   * comes back to the /auth/google route, which calls completeGoogleRedirect.
   */
  redirect?(serverClientId: string, nonce: string, pending: PendingGoogleRedirect): Promise<void>;
  signOut(): Promise<void>;
}

export interface DeviceSecrets {
  installationId(): Promise<string>;
  codeVerifier(): Promise<{ verifier: string; challenge: string }>;
  refreshToken: {
    get(): Promise<string | null>;
    set(token: string): Promise<void>;
    clear(): Promise<void>;
  };
}

export type AuthState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'signed-in'; userId: string; onboardingComplete: boolean };

type Listener = (state: AuthState) => void;

/**
 * Client side of the application session (authentication.md):
 * - access token in memory only, refresh token in secure storage;
 * - one refresh at a time (concurrent callers share it), so a consumed
 *   refresh token is never presented twice;
 * - an authorized call that gets 401 refreshes once and retries once;
 * - a failed or ambiguous refresh signs out instead of retrying.
 */
export class AuthClient {
  private state: AuthState = { status: 'loading' };
  private accessToken: string | null = null;
  private refreshing: Promise<boolean> | null = null;
  private readonly listeners = new Set<Listener>();

  constructor(
    private readonly api: AuthApi,
    private readonly google: GoogleSignInAdapter,
    private readonly secrets: DeviceSecrets,
    private readonly config: {
      googleWebClientId: string;
      platform: 'android' | 'ios' | 'web';
      /** Fixed app return route registered on the API (APPLE_APP_RETURN_URL). */
      appleReturnUrl?: string;
    },
    private readonly apple: AppleSignInAdapter = unavailableApple,
  ) {}

  getState(): AuthState {
    return this.state;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private setState(state: AuthState): void {
    this.state = state;
    for (const listener of this.listeners) listener(state);
  }

  private async accept(tokens: AuthTokens): Promise<void> {
    await this.secrets.refreshToken.set(tokens.refreshToken);
    this.accessToken = tokens.accessToken;
    this.setState({
      status: 'signed-in',
      userId: tokens.user.id,
      onboardingComplete: tokens.user.onboardingComplete,
    });
  }

  /** App start: resume a stored session with one refresh, else signed out. */
  /**
   * Restores a stored session once at start. Any failure (unreadable device
   * storage included) ends signed out instead of leaving the app loading.
   */
  async restore(): Promise<void> {
    try {
      const stored = await this.secrets.refreshToken.get();
      if (stored && (await this.refresh())) return;
    } catch {
      // Fall through: the user can still sign in again.
    }
    this.setState({ status: 'signed-out' });
  }

  async signInWithGoogle(): Promise<void> {
    const installationId = await this.secrets.installationId();
    const { verifier, challenge } = await this.secrets.codeVerifier();
    const start = await this.api.start('google', {
      installationId,
      platform: this.config.platform,
      codeChallenge: challenge,
    });
    const pending = { transactionId: start.transactionId, codeVerifier: verifier, installationId };
    if (this.google.redirect) {
      await this.google.redirect(this.config.googleWebClientId, start.nonce, pending);
      return;
    }
    const idToken = await this.google.signIn(this.config.googleWebClientId, start.nonce);
    await this.accept(await this.api.exchange('google', { ...pending, idToken }));
  }

  /** Web: finishes the sign-in with the ID token returned by Google's redirect. */
  async completeGoogleRedirect(result: PendingGoogleRedirect & { idToken: string }): Promise<void> {
    await this.accept(await this.api.exchange('google', result));
  }

  /**
   * Deletes the account after a fresh proof of a linked provider. On the web
   * the Google proof leaves the page ('redirected'); the /auth/google route
   * then calls completeDeletionRedirect.
   */
  async deleteAccount(provider: ProviderId): Promise<'deleted' | 'redirected'> {
    const installationId = await this.secrets.installationId();
    const { verifier, challenge } = await this.secrets.codeVerifier();
    const start = await this.authorized((token) =>
      this.api.startDeletion(token, provider, {
        installationId,
        platform: this.config.platform,
        codeChallenge: challenge,
      }),
    );
    const pending = { transactionId: start.transactionId, codeVerifier: verifier, installationId };
    if (provider === 'google' && this.google.redirect) {
      await this.google.redirect(this.config.googleWebClientId, start.nonce, {
        ...pending,
        purpose: 'delete',
      });
      return 'redirected';
    }
    const proofs = await this.collectProofs(start, [provider]);
    await this.authorized((token) => this.api.deleteMe(token, { ...pending, provider, ...proofs }));
    await this.endSession();
    return 'deleted';
  }

  /** Web: finishes an account deletion with Google's redirect answer. */
  async completeDeletionRedirect(result: PendingGoogleRedirect & { idToken: string }) {
    const { idToken, purpose: _purpose, ...pending } = result;
    await this.authorized((token) =>
      this.api.deleteMe(token, { ...pending, provider: 'google', proofs: { google: { idToken } } }),
    );
    await this.endSession();
  }

  /** Apple: native on iOS; system browser plus completion code on Android. */
  async signInWithApple(): Promise<void> {
    const installationId = await this.secrets.installationId();
    const { verifier, challenge } = await this.secrets.codeVerifier();
    const start = await this.api.start('apple', {
      installationId,
      platform: this.config.platform,
      codeChallenge: challenge,
    });
    const proof = { transactionId: start.transactionId, codeVerifier: verifier, installationId };
    if (start.authorizationUrl) {
      const completionCode = await this.apple.browser(
        start.authorizationUrl,
        this.config.appleReturnUrl ?? '',
      );
      await this.accept(await this.api.complete({ ...proof, completionCode }));
      return;
    }
    const native = await this.apple.native(start.nonce);
    await this.accept(await this.api.exchange('apple', { ...proof, ...native }));
  }

  /**
   * Proofs for an identity change, all bound to the transaction nonce: the
   * browser proof (Apple on Android) first, then native ones.
   */
  private async collectProofs(
    start: StartResponse,
    providers: ProviderId[],
  ): Promise<Pick<IdentityChange, 'proofs' | 'completionCode'>> {
    const result: Pick<IdentityChange, 'proofs' | 'completionCode'> = { proofs: {} };
    for (const provider of providers) {
      if (provider === 'apple' && start.authorizationUrl) {
        result.completionCode = await this.apple.browser(
          start.authorizationUrl,
          this.config.appleReturnUrl ?? '',
        );
      } else if (provider === 'apple') {
        result.proofs = { ...result.proofs, apple: await this.apple.native(start.nonce) };
      } else {
        const idToken = await this.google.signIn(this.config.googleWebClientId, start.nonce);
        result.proofs = { ...result.proofs, google: { idToken } };
      }
    }
    return result;
  }

  private async identityChange(
    action: 'link' | 'unlink',
    provider: ProviderId,
    proofsOf: ProviderId[],
    send: (token: string, body: IdentityChange) => Promise<IdentityList | void>,
  ) {
    const installationId = await this.secrets.installationId();
    const { verifier, challenge } = await this.secrets.codeVerifier();
    const start = await this.authorized((token) =>
      this.api.startIdentityChange(token, provider, {
        action,
        installationId,
        platform: this.config.platform,
        codeChallenge: challenge,
      }),
    );
    const proofs = await this.collectProofs(start, proofsOf);
    return this.authorized((token) =>
      send(token, {
        transactionId: start.transactionId,
        codeVerifier: verifier,
        installationId,
        ...proofs,
      }),
    );
  }

  /** Links `provider` with fresh proofs of the current and the new identity. */
  async linkProvider(provider: ProviderId): Promise<IdentityList> {
    return (await this.identityChange('link', provider, [other(provider), provider], (t, b) =>
      this.api.link(t, provider, b),
    )) as IdentityList;
  }

  /**
   * Unlinks `provider` with a fresh proof of the remaining one. The API
   * revokes every session, so this device signs out too.
   */
  async unlinkProvider(provider: ProviderId): Promise<void> {
    await this.identityChange('unlink', provider, [other(provider)], (t, b) =>
      this.api.unlink(t, provider, b),
    );
    await this.endSession();
  }

  /** Serialized rotation; resolves false (and signs out) when the session ended. */
  refresh(): Promise<boolean> {
    this.refreshing ??= (async () => {
      try {
        const stored = await this.secrets.refreshToken.get();
        if (!stored) return false;
        await this.accept(await this.api.refresh(stored));
        return true;
      } catch (error) {
        // Network failures keep the stored token for an explicit later retry;
        // a rejected token is gone for good.
        if (error instanceof ApiError && error.kind === 'http' && error.status === 401) {
          await this.endSession();
        }
        return false;
      } finally {
        this.refreshing = null;
      }
    })();
    return this.refreshing;
  }

  /** Runs an authorized call, refreshing once if the access token is missing or rejected. */
  async authorized<T>(call: (accessToken: string) => Promise<T>): Promise<T> {
    if (!this.accessToken && !(await this.refresh()))
      throw new ApiError('http', 401, 'UNAUTHENTICATED');
    try {
      return await call(this.accessToken as string);
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) throw error;
      if (!(await this.refresh())) throw error;
      return call(this.accessToken as string);
    }
  }

  markOnboarded(): void {
    if (this.state.status === 'signed-in')
      this.setState({ ...this.state, onboardingComplete: true });
  }

  async logout(everywhere = false): Promise<void> {
    try {
      await this.authorized((token) =>
        everywhere ? this.api.logoutAll(token) : this.api.logout(token),
      );
    } catch {
      // Local sign-out still happens; the server session expires on its own limits.
    }
    await this.endSession();
  }

  private async endSession(): Promise<void> {
    this.accessToken = null;
    await this.secrets.refreshToken.clear();
    await this.google.signOut().catch(() => undefined);
    this.setState({ status: 'signed-out' });
  }
}

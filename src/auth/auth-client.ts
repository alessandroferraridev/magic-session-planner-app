import { ApiError } from '@/api/http-client';
import type { AuthApi, AuthTokens } from './auth-api';

/** Native provider boundary (Android Credential Manager today). */
export interface GoogleSignInAdapter {
  signIn(serverClientId: string, nonce: string): Promise<string>;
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
    private readonly config: { googleWebClientId: string; platform: 'android' | 'ios' },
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
  async restore(): Promise<void> {
    const stored = await this.secrets.refreshToken.get();
    if (!stored) {
      this.setState({ status: 'signed-out' });
      return;
    }
    if (!(await this.refresh())) this.setState({ status: 'signed-out' });
  }

  async signInWithGoogle(): Promise<void> {
    const installationId = await this.secrets.installationId();
    const { verifier, challenge } = await this.secrets.codeVerifier();
    const start = await this.api.start('google', {
      installationId,
      platform: this.config.platform,
      codeChallenge: challenge,
    });
    const idToken = await this.google.signIn(this.config.googleWebClientId, start.nonce);
    const tokens = await this.api.exchange('google', {
      transactionId: start.transactionId,
      codeVerifier: verifier,
      installationId,
      idToken,
    });
    await this.accept(tokens);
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

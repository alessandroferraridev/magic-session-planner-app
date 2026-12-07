import type { components, paths } from '@/api/generated/openapi';
import { ApiError, requestJson } from '@/api/http-client';

type Schemas = components['schemas'];
export type AuthTokens = Schemas['AuthTokensDto'];
export type Me = Schemas['MeDto'];
export type UpdateMe = Schemas['UpdateMeRequestDto'];
export type AuthSessionList = Schemas['AuthSessionListDto'];
export type IdentityList = Schemas['IdentityListDto'];
export type StartResponse = Schemas['AuthStartResponseDto'];
export type ProviderId = 'google' | 'apple';
export type IdentityChange = Schemas['IdentityChangeRequestDto'];
export type DeleteAccount = Schemas['DeleteAccountRequestDto'];
export type DeletionResult = Schemas['DeletionResultDto'];

export interface StartInput {
  installationId: string;
  platform: 'android' | 'ios' | 'web';
  codeChallenge: string;
}

export interface TransactionProof {
  transactionId: string;
  codeVerifier: string;
  installationId: string;
}

// Compile-time checks that these routes exist in the generated contract.
const ROUTES = {
  start: '/v1/auth/{provider}/start',
  exchange: '/v1/auth/{provider}/exchange',
  refresh: '/v1/auth/refresh',
  logout: '/v1/auth/logout',
  logoutAll: '/v1/auth/logout-all',
  me: '/v1/me',
  sessions: '/v1/me/auth-sessions',
  session: '/v1/me/auth-sessions/{id}',
  identities: '/v1/me/identities',
  complete: '/v1/auth/complete',
  identityStart: '/v1/me/identities/{provider}/start',
  identityLink: '/v1/me/identities/{provider}/link',
  identity: '/v1/me/identities/{provider}',
  deletionStart: '/v1/me/deletion/{provider}/start',
} as const satisfies Record<string, keyof paths>;

const withParam = (route: string, name: string, value: string) =>
  route.replace(`{${name}}`, encodeURIComponent(value));

function ensureObject<T>(value: unknown, required: readonly string[]): T {
  if (!value || typeof value !== 'object') throw new ApiError('invalid-response');
  for (const key of required) {
    if (!(key in value)) throw new ApiError('invalid-response');
  }
  return value as T;
}

export function createAuthApi(baseUrl: string | null) {
  return {
    async start(provider: ProviderId, input: StartInput) {
      return ensureObject<StartResponse>(
        await requestJson(baseUrl, withParam(ROUTES.start, 'provider', provider), {
          method: 'POST',
          body: input,
        }),
        ['transactionId', 'nonce', 'expiresAt'],
      );
    },
    async exchange(
      provider: ProviderId,
      input: TransactionProof & { idToken: string; authorizationCode?: string },
    ) {
      return ensureObject<AuthTokens>(
        await requestJson(baseUrl, withParam(ROUTES.exchange, 'provider', provider), {
          method: 'POST',
          body: input,
        }),
        ['accessToken', 'refreshToken', 'user'],
      );
    },
    async refresh(refreshToken: string) {
      return ensureObject<AuthTokens>(
        await requestJson(baseUrl, ROUTES.refresh, { method: 'POST', body: { refreshToken } }),
        ['accessToken', 'refreshToken', 'user'],
      );
    },
    async logout(accessToken: string) {
      await requestJson(baseUrl, ROUTES.logout, { method: 'POST', accessToken });
    },
    async logoutAll(accessToken: string) {
      await requestJson(baseUrl, ROUTES.logoutAll, { method: 'POST', accessToken });
    },
    async me(accessToken: string) {
      return ensureObject<Me>(await requestJson(baseUrl, ROUTES.me, { accessToken }), [
        'id',
        'onboardingComplete',
      ]);
    },
    async updateMe(accessToken: string, input: UpdateMe) {
      return ensureObject<Me>(
        await requestJson(baseUrl, ROUTES.me, { method: 'PATCH', body: input, accessToken }),
        ['id', 'onboardingComplete'],
      );
    },
    async sessions(accessToken: string) {
      return ensureObject<AuthSessionList>(
        await requestJson(baseUrl, ROUTES.sessions, { accessToken }),
        ['sessions'],
      );
    },
    async revokeSession(accessToken: string, id: string) {
      await requestJson(baseUrl, withParam(ROUTES.session, 'id', id), {
        method: 'DELETE',
        accessToken,
      });
    },
    async identities(accessToken: string) {
      return ensureObject<IdentityList>(
        await requestJson(baseUrl, ROUTES.identities, { accessToken }),
        ['identities'],
      );
    },
    /** Apple on Android: redeem the browser completion code. */
    async complete(input: TransactionProof & { completionCode: string }) {
      return ensureObject<AuthTokens>(
        await requestJson(baseUrl, ROUTES.complete, { method: 'POST', body: input }),
        ['accessToken', 'refreshToken', 'user'],
      );
    },
    async startIdentityChange(
      accessToken: string,
      provider: ProviderId,
      input: StartInput & { action: 'link' | 'unlink' },
    ) {
      return ensureObject<StartResponse>(
        await requestJson(baseUrl, withParam(ROUTES.identityStart, 'provider', provider), {
          method: 'POST',
          body: input,
          accessToken,
        }),
        ['transactionId', 'nonce', 'expiresAt'],
      );
    },
    async link(accessToken: string, provider: ProviderId, input: IdentityChange) {
      return ensureObject<IdentityList>(
        await requestJson(baseUrl, withParam(ROUTES.identityLink, 'provider', provider), {
          method: 'POST',
          body: input,
          accessToken,
        }),
        ['identities'],
      );
    },
    async startDeletion(accessToken: string, provider: ProviderId, input: StartInput) {
      return ensureObject<StartResponse>(
        await requestJson(baseUrl, withParam(ROUTES.deletionStart, 'provider', provider), {
          method: 'POST',
          body: input,
          accessToken,
        }),
        ['transactionId', 'nonce', 'expiresAt'],
      );
    },
    /** Deletes the account; access ends at once (DELETE /me). */
    async deleteMe(accessToken: string, input: DeleteAccount) {
      return ensureObject<DeletionResult>(
        await requestJson(baseUrl, ROUTES.me, {
          method: 'DELETE',
          body: input,
          accessToken,
          acceptStatuses: [200],
        }),
        ['requestId', 'status'],
      );
    },
    async unlink(accessToken: string, provider: ProviderId, input: IdentityChange) {
      await requestJson(baseUrl, withParam(ROUTES.identity, 'provider', provider), {
        method: 'DELETE',
        body: input,
        accessToken,
      });
    },
  };
}

export type AuthApi = ReturnType<typeof createAuthApi>;

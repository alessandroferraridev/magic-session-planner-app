import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import type { components, paths } from '@/api/generated/openapi';
import { ApiError, getJson } from '@/api/http-client';

/** Generated from the API OpenAPI document. */
export type AuthProvider = components['schemas']['AuthProviderDto'];
export type AuthProviderId = AuthProvider['id'];

const PROVIDER_IDS: readonly AuthProviderId[] = ['google', 'apple'];
const FLOWS = ['native', 'browser', 'web', 'unavailable'] as const;
const PROVIDERS_PATH = '/v1/auth/providers' satisfies keyof paths;

const isProviderId = (v: unknown): v is AuthProviderId =>
  typeof v === 'string' && (PROVIDER_IDS as readonly string[]).includes(v);
const isFlow = (v: unknown) => typeof v === 'string' && (FLOWS as readonly string[]).includes(v);

/**
 * Providers this binary can perform, from app.config.ts `extra`. Apple needs
 * the iOS capability (APP_APPLE_SIGN_IN=true), so default builds offer Google only.
 */
export function buildAuthProviders(extra: unknown = Constants.expoConfig?.extra): AuthProviderId[] {
  const list = (extra as { buildAuthProviders?: unknown } | undefined)?.buildAuthProviders;
  const ids = Array.isArray(list) ? list.filter(isProviderId) : [];
  return ids.length > 0 ? ids : ['google'];
}

/** Runtime guard for the generated type: unknown providers are dropped. */
export function parseAuthProviders(body: unknown): AuthProvider[] {
  const providers = (body as { providers?: unknown } | null)?.providers;
  if (!Array.isArray(providers)) throw new ApiError('invalid-response');
  return providers.filter(
    (p): p is AuthProvider =>
      isProviderId(p?.id) &&
      isFlow(p?.flows?.android) &&
      isFlow(p?.flows?.ios) &&
      // Older APIs list no web flow; the web build then offers nothing.
      (p?.flows?.web === undefined || isFlow(p.flows.web)),
  );
}

/**
 * Server-enabled providers this build supports, in the server's order. The
 * web build offers only providers with a web flow (web.md).
 */
export function effectiveAuthProviders(
  server: readonly AuthProvider[],
  build: readonly AuthProviderId[] = buildAuthProviders(),
  platform: string = Platform.OS,
): AuthProvider[] {
  return server.filter(
    (p) => build.includes(p.id) && (platform !== 'web' || p.flows.web === 'web'),
  );
}

export async function fetchAuthProviders(
  baseUrl: string | null,
  signal?: AbortSignal,
): Promise<AuthProvider[]> {
  return parseAuthProviders(await getJson(baseUrl, PROVIDERS_PATH, { signal }));
}

/** Read on screen entry; non-personal and cacheable for five minutes. */
export function useAuthProviders(baseUrl: string | null) {
  return useQuery({
    queryKey: ['auth', 'providers', baseUrl] as const,
    queryFn: ({ signal }) => fetchAuthProviders(baseUrl, signal),
    select: (server) => effectiveAuthProviders(server),
    staleTime: 5 * 60_000,
  });
}

export const PROVIDER_LABELS: Readonly<Record<AuthProviderId, string>> = {
  google: 'Google',
  apple: 'Apple',
};

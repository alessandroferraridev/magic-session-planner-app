import type { components, paths } from './generated/openapi';
import { ApiError, getJson } from './http-client';

/** Generated from the API OpenAPI document (`npm run api:generate`). */
export type Readiness = components['schemas']['ReadinessDto'];

const READINESS_PATH = '/health/ready' satisfies keyof paths;

const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): value is T =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value);

/** Runtime guard for the generated type: the network is not trusted. */
export function parseReadiness(body: unknown): Readiness {
  const candidate = body as Partial<Readiness> | null;
  const checks = candidate?.checks as Partial<Readiness['checks']> | undefined;
  if (
    oneOf(candidate?.status, ['ok', 'unavailable'] as const) &&
    oneOf(checks?.database, ['up', 'down'] as const) &&
    oneOf(checks?.schema, ['current', 'pending', 'unknown'] as const)
  ) {
    return {
      status: candidate.status,
      checks: { database: checks.database, schema: checks.schema },
    };
  }
  throw new ApiError('invalid-response');
}

/**
 * Reads API readiness. A 503 is a successful observation (the API answered
 * that its database is not ready), not a transport error.
 */
export async function fetchReadiness(
  baseUrl: string | null,
  signal?: AbortSignal,
): Promise<Readiness> {
  const body = await getJson(baseUrl, READINESS_PATH, {
    acceptStatuses: [200, 503],
    signal,
  });
  return parseReadiness(body);
}

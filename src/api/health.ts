import { ApiError, getJson } from './http-client';

/** Mirrors ReadinessDto of GET /health/ready in the API OpenAPI document. */
export interface Readiness {
  status: 'ok' | 'unavailable';
  checks: {
    database: 'up' | 'down';
    schema: 'current' | 'pending' | 'unknown';
  };
}

const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): value is T =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value);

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
  const body = await getJson(baseUrl, '/health/ready', {
    acceptStatuses: [200, 503],
    signal,
  });
  return parseReadiness(body);
}

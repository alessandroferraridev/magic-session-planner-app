export type ApiErrorKind = 'configuration' | 'network' | 'timeout' | 'http' | 'invalid-response';

/** Error with a kind the UI can map to a localized, actionable message. */
export class ApiError extends Error {
  constructor(
    readonly kind: ApiErrorKind,
    readonly status?: number,
    readonly code?: string,
    /** Seconds from a Retry-After header, for throttling responses. */
    readonly retryAfterSeconds?: number,
  ) {
    super(`API request failed: ${kind}${status ? ` (${status})` : ''}${code ? ` ${code}` : ''}`);
    this.name = 'ApiError';
  }
}

export const DEFAULT_TIMEOUT_MS = 10_000;

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Application access token (kept in memory only). */
  accessToken?: string;
  headers?: Record<string, string>;
  /** Statuses whose body is a valid result (e.g. 503 for readiness). */
  acceptStatuses?: readonly number[];
  timeoutMs?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

function errorCodeOf(body: unknown): string | undefined {
  if (body && typeof body === 'object' && 'code' in body) {
    const code = (body as { code: unknown }).code;
    if (typeof code === 'string') return code;
  }
  return undefined;
}

/**
 * Performs one request. There is deliberately no automatic retry: callers
 * retry only on explicit user action (the auth layer refreshes once on 401).
 * 204 responses resolve to null.
 */
export async function requestJson(
  baseUrl: string | null,
  path: string,
  {
    method = 'GET',
    body,
    accessToken,
    headers = {},
    acceptStatuses = method === 'GET' ? [200] : [200, 204],
    timeoutMs = DEFAULT_TIMEOUT_MS,
    signal,
    fetchImpl = fetch,
  }: RequestOptions = {},
): Promise<unknown> {
  if (!baseUrl) throw new ApiError('configuration');

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const forwardAbort = () => controller.abort();
  signal?.addEventListener('abort', forwardAbort);

  let response: Response;
  try {
    response = await fetchImpl(`${baseUrl}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
    });
  } catch (error) {
    if (timedOut) throw new ApiError('timeout');
    if (signal?.aborted) throw error;
    throw new ApiError('network');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', forwardAbort);
  }

  if (response.status === 204 && acceptStatuses.includes(204)) return null;

  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    parsed = undefined;
  }

  if (!acceptStatuses.includes(response.status)) {
    const retryAfter = Number(response.headers?.get?.('Retry-After'));
    throw new ApiError(
      'http',
      response.status,
      errorCodeOf(parsed),
      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
    );
  }
  if (parsed === undefined) throw new ApiError('invalid-response', response.status);
  return parsed;
}

/** GET returning JSON. */
export function getJson(
  baseUrl: string | null,
  path: string,
  options: Omit<RequestOptions, 'method' | 'body'> = {},
): Promise<unknown> {
  return requestJson(baseUrl, path, { ...options, method: 'GET' });
}

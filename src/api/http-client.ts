export type ApiErrorKind = 'configuration' | 'network' | 'timeout' | 'http' | 'invalid-response';

/** Error with a kind the UI can map to a localized, actionable message. */
export class ApiError extends Error {
  constructor(
    readonly kind: ApiErrorKind,
    readonly status?: number,
    readonly code?: string,
  ) {
    super(`API request failed: ${kind}${status ? ` (${status})` : ''}`);
    this.name = 'ApiError';
  }
}

export const DEFAULT_TIMEOUT_MS = 10_000;

export interface GetJsonOptions {
  /** Statuses whose JSON body is a valid result (e.g. 503 for readiness). */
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
 * Performs one GET request. There is deliberately no automatic retry: callers
 * retry only on explicit user action.
 */
export async function getJson(
  baseUrl: string | null,
  path: string,
  {
    acceptStatuses = [200],
    timeoutMs = DEFAULT_TIMEOUT_MS,
    signal,
    fetchImpl = fetch,
  }: GetJsonOptions = {},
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
      method: 'GET',
      headers: { Accept: 'application/json' },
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

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = undefined;
  }

  if (!acceptStatuses.includes(response.status)) {
    throw new ApiError('http', response.status, errorCodeOf(body));
  }
  if (body === undefined) throw new ApiError('invalid-response', response.status);
  return body;
}

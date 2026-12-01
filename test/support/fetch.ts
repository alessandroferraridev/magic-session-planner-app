export interface FakeResponseInit {
  status: number;
  body?: unknown;
  /** Raw text, used for non-JSON bodies. */
  text?: string;
}

/** Minimal Response stand-in implementing what the HTTP client reads. */
export function fakeResponse({ status, body, text }: FakeResponseInit): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => {
      if (text !== undefined) return JSON.parse(text);
      if (body === undefined) throw new SyntaxError('Unexpected end of JSON input');
      return body;
    },
  } as Response;
}

export const READY = {
  status: 'ok',
  checks: { database: 'up', schema: 'current' },
} as const;

export const DATABASE_DOWN = {
  status: 'unavailable',
  checks: { database: 'down', schema: 'unknown' },
} as const;

export const SCHEMA_PENDING = {
  status: 'unavailable',
  checks: { database: 'up', schema: 'pending' },
} as const;

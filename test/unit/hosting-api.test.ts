import { createHostingApi, uuidV7 } from '@/api/hosting-api';
import { ApiError } from '@/api/http-client';
import { hostingErrorMessage, localDateTime, tomorrow } from '@/features/hosting/hosting-errors';
import { createI18n } from '@/i18n';
import { fakeResponse } from '../support/fetch';

const API = 'https://api.test';

describe('hosting API client', () => {
  let calls: { url: string; method: string; headers: Record<string, string>; body: unknown }[];
  let next: { status: number; body?: unknown };
  let fetchMock: jest.SpiedFunction<typeof fetch>;

  beforeEach(() => {
    calls = [];
    next = { status: 200, body: {} };
    fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      calls.push({
        url: String(input),
        method: init?.method ?? 'GET',
        headers: (init?.headers ?? {}) as Record<string, string>,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      return fakeResponse(next);
    });
  });
  afterEach(() => fetchMock.mockRestore());

  const api = createHostingApi(API);

  it('generates time-ordered UUIDv7 keys', () => {
    const key = uuidV7(0x0192_3456_789a, (n) => new Uint8Array(n).fill(0xff));
    expect(key).toBe('01923456-789a-7fff-bfff-ffffffffffff');
    expect(uuidV7()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('calls each documented route with the token', async () => {
    next = { status: 200, body: { results: [{ address: 'Via Roma 1' }] } };
    expect(await api.searchLocations('t', 'via roma', 'it')).toEqual([{ address: 'Via Roma 1' }]);
    next = { status: 200, body: { venues: [] } };
    expect(await api.myVenues('t')).toEqual([]);
    next = { status: 201, body: { id: 'v1' } };
    await api.createVenue('t', {
      name: 'Shop',
      category: 'public_space',
      address: 'Via Roma 1',
      latitude: 1,
      longitude: 2,
      language: 'en',
    });
    next = { status: 200, body: { formats: [] } };
    await api.formats('t');
    next = { status: 201, body: { id: 's1' } };
    await api.createSession('t', 'key-1', {
      venueId: 'v1',
      title: 'Night',
      playLanguage: 'it',
      startsAt: 'a',
      endsAt: 'b',
      capacity: 4,
      hostParticipates: true,
      formatSelection: {},
    });
    next = { status: 200, body: { id: 's1' } };
    await api.session('t', 's1');
    await api.updateSession('t', 's1', { expectedVersion: 1, hostParticipates: false });
    await api.publish('t', 's1', 2);
    await api.cancel('t', 's1');
    next = { status: 200, body: { address: 'Via Roma 1' } };
    await api.location('t', 's1');
    next = { status: 200, body: { sessions: [] } };
    await api.mySessions('t', 'history');

    expect(calls.map((c) => `${c.method} ${c.url.replace(API, '')}`)).toEqual([
      'POST /v1/locations/search',
      'GET /v1/venues/mine',
      'POST /v1/venues',
      'GET /v1/formats',
      'POST /v1/sessions',
      'GET /v1/sessions/s1',
      'PATCH /v1/sessions/s1',
      'POST /v1/sessions/s1/publish',
      'POST /v1/sessions/s1/cancel',
      'GET /v1/sessions/s1/location',
      'GET /v1/me/sessions?role=hosted&status=history',
    ]);
    expect(calls.every((c) => c.headers.Authorization === 'Bearer t')).toBe(true);
    expect(calls[4]?.headers['Idempotency-Key']).toBe('key-1');
    expect(calls[7]?.body).toEqual({ expectedVersion: 2 });
  });

  it('rejects responses without the expected shape', async () => {
    next = { status: 200, body: { nope: true } };
    await expect(api.session('t', 's1')).rejects.toEqual(new ApiError('invalid-response'));
    next = { status: 200, body: null as unknown as object };
    await expect(api.myVenues('t')).rejects.toBeInstanceOf(ApiError);
  });
});

describe('hosting helpers', () => {
  const i18n = createI18n('en');
  const t = i18n.t.bind(i18n);

  it('maps API failures to guidance', () => {
    expect(hostingErrorMessage(new ApiError('http', 409, 'TABLE_FULL'), t)).toBe(
      'There are no seats left for you.',
    );
    expect(hostingErrorMessage(new ApiError('http', 429, 'RATE_LIMITED', 30), t)).toBe(
      'Too many attempts. Try again in 30 seconds.',
    );
    expect(hostingErrorMessage(new ApiError('http', 429, 'RATE_LIMITED'), t)).toContain('60');
    expect(hostingErrorMessage(new ApiError('http', 500, 'INTERNAL_ERROR'), t)).toBe(
      'Something went wrong. Try again.',
    );
    expect(hostingErrorMessage(new ApiError('network'), t)).toBe(
      'Check your connection and try again.',
    );
    expect(hostingErrorMessage(new Error('x'), t)).toBe('Something went wrong. Try again.');
  });

  it('reads local dates strictly', () => {
    expect(localDateTime('2026-12-24', '20:30')?.getHours()).toBe(20);
    expect(localDateTime('2026-02-30', '20:00')).toBeNull();
    expect(localDateTime('24/12/2026', '20:00')).toBeNull();
    expect(localDateTime('2026-12-24', '25:00')).toBeNull();
  });

  it('reads date and time on the venue clock, across daylight saving', () => {
    expect(localDateTime('2026-12-24', '20:30', 'Europe/Rome')?.toISOString()).toBe(
      '2026-12-24T19:30:00.000Z',
    );
    expect(localDateTime('2026-07-01', '20:00', 'Europe/Rome')?.toISOString()).toBe(
      '2026-07-01T18:00:00.000Z',
    );
    expect(localDateTime('2026-12-24', '20:00', 'Asia/Tokyo')?.toISOString()).toBe(
      '2026-12-24T11:00:00.000Z',
    );
    expect(localDateTime('2026-11-01', '01:30', 'America/New_York')?.toISOString()).toBe(
      '2026-11-01T05:30:00.000Z',
    );
    // 02:30 does not exist in Rome on 29 March 2026 (clocks jump to 03:00).
    expect(localDateTime('2026-03-29', '02:30', 'Europe/Rome')).toBeNull();
    expect(localDateTime('2026-02-30', '20:00', 'Europe/Rome')).toBeNull();
    expect(localDateTime('2026-12-24', '20:00', 'Not/AZone')).toBeNull();
    expect(tomorrow(new Date(2026, 11, 31, 10))).toBe('2027-01-01');
  });
});

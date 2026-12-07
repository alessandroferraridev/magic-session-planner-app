import { render, screen, userEvent } from '@testing-library/react-native';
import type { AuthApi } from '@/auth/auth-api';
import type { AuthClient } from '@/auth/auth-client';
import { AuthProvider } from '@/auth/AuthProvider';
import type { LocationOutcome } from '@/features/discovery/device-location';
import { DiscoverScreen } from '@/features/discovery/DiscoverScreen';
import { createI18n } from '@/i18n';
import { Providers } from '@/providers/AppProviders';
import { createQueryClient } from '@/query/query-client';
import { CATALOGUE } from '../support/catalogue';
import { fakeResponse } from '../support/fetch';

const mockPush = jest.fn();
const mockOpenSettings = jest.fn(() => Promise.resolve());
jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: mockPush,
    back: jest.fn(),
    replace: jest.fn(),
    canGoBack: () => false,
  }),
}));
jest.mock('@/config/env', () => ({ apiBaseUrl: 'https://api.test' }));
jest.mock('expo-location', () => ({}));
jest.mock('@/features/discovery/device-location', () => ({
  canOpenLocationSettings: true,
  openLocationSettings: () => mockOpenSettings(),
}));

// Stable snapshot: useSyncExternalStore re-renders on every new object.
const SIGNED_IN = { status: 'signed-in', userId: 'user-1', onboardingComplete: true } as const;
const MILAN = { latitude: 45.4642, longitude: 9.19 };

function card(id: string, patch: Record<string, unknown> = {}) {
  return {
    id,
    title: `Commander night ${id}`,
    lifecycle: 'published',
    startsAt: '2026-12-24T19:00:00Z',
    endsAt: '2026-12-24T23:00:00Z',
    timezone: 'Europe/Rome',
    city: { id: 'city-1', name: 'Milan', countryCode: 'IT' },
    capacity: 4,
    confirmedPlayers: 1,
    availableSeats: 3,
    hostParticipates: true,
    format: {
      formatCode: 'commander',
      profileCode: 'commander-multiplayer',
      formatRevision: '2026-11-27.1',
      baseCode: null,
      modifierCodes: [],
      families: ['commander'],
      medium: 'paper',
      playIntent: 'casual',
      customLabel: null,
      targetBracket: 2,
    },
    viewerRole: 'visitor',
    host: { id: 'user-2', displayName: 'Chandra' },
    playLanguage: 'it',
    version: 2,
    ...patch,
  };
}

let mine: unknown[];
let searches: { body: Record<string, unknown>; url: string }[];
let respond: (body: Record<string, unknown>) => { status: number; body?: unknown };
let fetchMock: jest.SpiedFunction<typeof fetch>;
const clients: ReturnType<typeof createQueryClient>[] = [];

beforeEach(() => {
  searches = [];
  mine = [];
  mockPush.mockReset();
  mockOpenSettings.mockClear();
  respond = (body) => ({
    status: 200,
    body: {
      origin: { id: 'city-1', name: 'Milan', countryCode: 'IT' },
      radiusKm: body.radiusKm,
      sessions: body.offset === 0 ? [card('a'), card('b')] : [card('c')],
      nextOffset: body.offset === 0 ? 2 : null,
    },
  });
  fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const key = `${init?.method ?? 'GET'} ${url.pathname}`;
    if (key === 'GET /v1/me/sessions')
      return fakeResponse({ status: 200, body: { sessions: mine } });
    if (key === 'GET /v1/formats') return fakeResponse({ status: 200, body: CATALOGUE });
    if (key === 'POST /v1/discovery/search') {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      searches.push({ body, url: String(input) });
      return fakeResponse(respond(body));
    }
    return fakeResponse({ status: 404, body: { code: 'NOT_FOUND' } });
  });
});

afterEach(() => {
  fetchMock.mockRestore();
  clients.splice(0).forEach((c) => c.clear());
});

function renderDiscover(locate: () => Promise<LocationOutcome>, language: 'en' | 'it' = 'en') {
  const client = {
    authorized: <T,>(call: (token: string) => Promise<T>) => call('access-1'),
    getState: () => SIGNED_IN,
    subscribe: () => () => undefined,
  } as unknown as AuthClient;
  const api = {
    me: () => Promise.resolve({ id: 'user-1', displayName: 'Jace' }),
  } as unknown as AuthApi;
  const queryClient = createQueryClient();
  clients.push(queryClient);
  return render(
    <Providers queryClient={queryClient} i18n={createI18n(language)}>
      <AuthProvider value={{ client, api }}>
        <DiscoverScreen locate={locate} />
      </AuthProvider>
    </Providers>,
  );
}

const located = () => Promise.resolve<LocationOutcome>({ status: 'ok', position: MILAN });

describe('discover nearby games', () => {
  it('asks for the position only on tap, then lists city-only cards and more pages', async () => {
    const locate = jest.fn(located);
    await renderDiscover(locate);
    expect(await screen.findByRole('header', { name: 'Welcome, Jace' })).toBeOnTheScreen();
    expect(screen.getByText(/Your position is not saved or shared/)).toBeOnTheScreen();
    expect(locate).not.toHaveBeenCalled();
    expect(searches).toHaveLength(0);

    const user = userEvent.setup();
    await user.press(screen.getByRole('radio', { name: '50 km' }));
    await user.press(screen.getByRole('button', { name: 'Find games near me' }));
    expect(await screen.findByText('Games in and around Milan, within 50 km.')).toBeOnTheScreen();
    expect(locate).toHaveBeenCalledTimes(1);
    // Position only in the body, never in the URL.
    expect(searches[0]?.url).toBe('https://api.test/v1/discovery/search');
    expect(searches[0]?.body).toMatchObject({ ...MILAN, radiusKm: 50, offset: 0, limit: 20 });

    const first = await screen.findByRole('button', { name: /^Commander night a, Commander/ });
    expect(first).toBeOnTheScreen();
    expect(screen.getAllByText('City: Milan')).toHaveLength(2);
    expect(screen.getAllByText('3 of 4 seats open')).toHaveLength(2);
    expect(screen.getAllByText('Host: Chandra')).toHaveLength(2);
    expect(screen.getByText('2 games nearby')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Show more games' }));
    expect(await screen.findByText('Commander night c')).toBeOnTheScreen();
    expect(searches[1]?.body).toMatchObject({ offset: 2 });
    expect(screen.queryByRole('button', { name: 'Show more games' })).toBeNull();

    await user.press(first);
    expect(mockPush).toHaveBeenCalledWith('/sessions/a');
  });

  it('explains a refused permission, opens the settings and retries', async () => {
    const locate = jest
      .fn<Promise<LocationOutcome>, []>()
      .mockResolvedValueOnce({ status: 'denied', canAskAgain: false })
      .mockImplementation(located);
    await renderDiscover(locate);
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Find games near me' }));
    expect(await screen.findByText(/Location access is off for this app/)).toBeOnTheScreen();
    expect(searches).toHaveLength(0);
    await user.press(screen.getByRole('button', { name: 'Open settings' }));
    expect(mockOpenSettings).toHaveBeenCalled();
    await user.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Commander night a')).toBeOnTheScreen();
    expect(screen.queryByText(/Location access is off/)).toBeNull();
  });

  it('starts with the next games the player hosts, never blank', async () => {
    mine = [
      card('later', {
        title: 'Pauper league',
        startsAt: '2099-01-02T19:00:00Z',
        viewerRole: 'host',
      }),
      card('past', { title: 'Old draft night', startsAt: '2020-01-02T19:00:00Z' }),
      card('draft', { title: 'Unpublished', lifecycle: 'draft', startsAt: '2099-01-01T19:00:00Z' }),
      card('soon', { title: 'Cube night', startsAt: '2099-01-01T19:00:00Z' }),
    ];
    await renderDiscover(located);
    expect(await screen.findByText('Your next games')).toBeOnTheScreen();
    const rows = screen.getAllByTestId(/^discover-upcoming-/);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(/Cube night/);
    expect(screen.queryByText('Old draft night')).toBeNull();
    expect(screen.queryByText('Unpublished')).toBeNull();
    await userEvent.setup().press(rows[0] as never);
    expect(mockPush).toHaveBeenCalledWith('/sessions/soon');
  });

  it('sends only the chosen filters and can clear them', async () => {
    respond = (body) => ({
      status: 200,
      body: {
        origin: { id: 'city-1', name: 'Milan', countryCode: 'IT' },
        radiusKm: body.radiusKm,
        sessions: body.families ? [] : [card('a')],
        nextOffset: null,
      },
    });
    await renderDiscover(located);
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Find games near me' }));
    expect(await screen.findByText('Commander night a')).toBeOnTheScreen();
    const first = searches[0]?.body ?? {};
    expect(first).not.toHaveProperty('families');
    expect(first).not.toHaveProperty('playIntents');
    expect(first).not.toHaveProperty('playLanguages');
    const window = Date.parse(String(first.startsBefore)) - Date.now();
    expect(window).toBeGreaterThan(29 * 86_400_000);
    expect(window).toBeLessThanOrEqual(30 * 86_400_000);

    await user.press(screen.getByRole('button', { name: 'Filters' }));
    await user.press(screen.getByRole('radio', { name: 'Commander' }));
    await user.press(screen.getByRole('radio', { name: '7 days' }));
    await user.press(screen.getByRole('radio', { name: 'Competitive' }));
    await user.press(screen.getByRole('radio', { name: 'Italiano' }));
    expect(screen.getByRole('button', { name: 'Filters (4)' })).toBeOnTheScreen();
    expect(await screen.findByText(/match these filters/)).toBeOnTheScreen();
    const last = searches.at(-1)?.body ?? {};
    expect(last).toMatchObject({
      families: ['commander'],
      playIntents: ['competitive'],
      playLanguages: ['it'],
    });
    expect(Date.parse(String(last.startsBefore)) - Date.now()).toBeLessThanOrEqual(7 * 86_400_000);

    await user.press(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText('Commander night a')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Filters' })).toBeOnTheScreen();
  });

  it('explains a missing position fix', async () => {
    await renderDiscover(() => Promise.resolve({ status: 'unavailable' }));
    await userEvent.setup().press(screen.getByRole('button', { name: 'Find games near me' }));
    expect(await screen.findByText(/Your position could not be found/)).toBeOnTheScreen();
  });

  it('shows an empty state that suggests hosting, in Italian', async () => {
    respond = () => ({
      status: 200,
      body: {
        origin: { id: 'city-1', name: 'Milano', countryCode: 'IT' },
        radiusKm: 25,
        sessions: [],
        nextOffset: null,
      },
    });
    await renderDiscover(located, 'it');
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Trova partite vicino a me' }));
    expect(
      await screen.findByText(/Nessuna partita con posti liberi entro 25 km/),
    ).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Organizza una partita' }));
    expect(mockPush).toHaveBeenCalledWith('/host');
  });

  it('reports an unresolved city and the rate limit', async () => {
    respond = () => ({ status: 422, body: { code: 'CITY_UNRESOLVED', message: 'x' } });
    await renderDiscover(located);
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Find games near me' }));
    expect(await screen.findByTestId('discover-error')).toBeOnTheScreen();
  });
});

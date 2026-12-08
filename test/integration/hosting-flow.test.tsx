import { act, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { AuthApi } from '@/auth/auth-api';
import type { AuthClient } from '@/auth/auth-client';
import { AuthProvider } from '@/auth/AuthProvider';
import {
  HostSessionScreen,
  HostedSessionsScreen,
  SessionScreen,
  VenuesScreen,
} from '@/features/hosting/HostingScreens';
import { createI18n } from '@/i18n';
import { Providers } from '@/providers/AppProviders';
import { createQueryClient } from '@/query/query-client';
import { CATALOGUE } from '../support/catalogue';
import { fakeResponse } from '../support/fetch';

const mockReplace = jest.fn();
const mockPush = jest.fn();
jest.mock('expo-router', () => {
  const { Text: RNText } = jest.requireActual('react-native');
  return {
    Link: ({
      children,
      href,
      testID,
      asChild,
    }: {
      children: React.ReactNode;
      href: string;
      testID?: string;
      asChild?: boolean;
    }) =>
      asChild ? (
        children
      ) : (
        <RNText testID={testID} accessibilityRole="link" accessibilityHint={href}>
          {children}
        </RNText>
      ),
    useRouter: () => ({
      replace: mockReplace,
      push: mockPush,
      back: jest.fn(),
      canGoBack: () => true,
    }),
  };
});

jest.mock('@/config/env', () => ({ apiBaseUrl: 'https://api.test' }));

const VENUE = {
  id: 'venue-1',
  name: 'Corner Game Store',
  category: 'public_space',
  city: { id: 'city-1', name: 'Milan', countryCode: 'IT' },
  timezone: 'Europe/Rome',
  accessibilityNotes: null,
  address: 'Via Roma 1, 20121 Milan, Italy',
  latitude: 45.47,
  longitude: 9.18,
  revision: 1,
  createdAt: '2026-12-02T10:00:00Z',
  updatedAt: '2026-12-02T10:00:00Z',
};

function session(patch: Record<string, unknown> = {}) {
  return {
    id: 'session-1',
    title: 'Commander night',
    lifecycle: 'draft',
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
    viewerRole: 'host',
    version: 1,
    host: { id: 'user-1', displayName: 'Jace' },
    description: 'Bring two decks',
    playLanguage: 'it',
    playStyleNotes: null,
    accessibilityNotes: null,
    venue: { id: 'venue-1', name: 'Corner Game Store', category: 'public_space' },
    formatSelection: {},
    groups: [
      { index: 1, size: 4, teams: [], roles: [], assigned: 1, readiness: 'waiting-for-players' },
    ],
    cancelReason: null,
    createdAt: '2026-12-02T10:00:00Z',
    updatedAt: '2026-12-02T10:00:00Z',
    publishedAt: null,
    ...patch,
  };
}

type Route = (body: unknown, headers: Record<string, string>) => { status: number; body?: unknown };
let routes: Record<string, Route>;
let calls: { key: string; body: unknown; headers: Record<string, string> }[];
let fetchMock: jest.SpiedFunction<typeof fetch>;
const clients: ReturnType<typeof createQueryClient>[] = [];

beforeEach(() => {
  calls = [];
  mockReplace.mockReset();
  mockPush.mockReset();
  let venues: unknown[] = [];
  let current = session();
  routes = {
    'GET /v1/venues/mine': () => ({ status: 200, body: { venues } }),
    'POST /v1/locations/search': () => ({
      status: 200,
      body: {
        results: [{ address: VENUE.address, latitude: 45.47, longitude: 9.18, countryCode: 'IT' }],
      },
    }),
    'POST /v1/venues': () => {
      venues = [VENUE];
      return { status: 201, body: VENUE };
    },
    'GET /v1/formats': () => ({ status: 200, body: CATALOGUE }),
    'POST /v1/sessions': () => ({ status: 201, body: current }),
    'GET /v1/sessions/session-1': () => ({ status: 200, body: current }),
    'PATCH /v1/sessions/session-1': (body) => {
      const playing = (body as { hostParticipates: boolean }).hostParticipates;
      current = session({
        version: current.version + 1,
        hostParticipates: playing,
        confirmedPlayers: playing ? 1 : 0,
        availableSeats: playing ? 3 : 4,
      });
      return { status: 200, body: current };
    },
    'POST /v1/sessions/session-1/publish': () => {
      current = session({ ...current, lifecycle: 'published', version: current.version + 1 });
      return { status: 200, body: current };
    },
    'POST /v1/sessions/session-1/cancel': () => {
      current = session({ ...current, lifecycle: 'cancelled', cancelReason: 'HOST_CANCELLED' });
      return { status: 200, body: current };
    },
    'GET /v1/sessions/session-1/location': () => ({
      status: 200,
      body: {
        venueName: VENUE.name,
        venueCategory: 'public_space',
        address: VENUE.address,
        latitude: 45.47,
        longitude: 9.18,
      },
    }),
    'GET /v1/me/sessions': () => ({ status: 200, body: { sessions: [current] } }),
  };
  fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const key = `${init?.method ?? 'GET'} ${url.pathname}`;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ key, body, headers });
    const route = routes[key];
    if (!route) return fakeResponse({ status: 404, body: { code: 'NOT_FOUND' } });
    return fakeResponse(route(body, headers));
  });
});

afterEach(() => {
  fetchMock.mockRestore();
  clients.splice(0).forEach((c) => c.clear());
});

function renderScreen(ui: React.ReactElement) {
  const client = {
    authorized: <T,>(call: (token: string) => Promise<T>) => call('access-1'),
    getState: () => ({ status: 'signed-in', userId: 'user-1', onboardingComplete: true }),
    subscribe: () => () => undefined,
  } as unknown as AuthClient;
  const queryClient = createQueryClient();
  clients.push(queryClient);
  return render(
    <Providers queryClient={queryClient} i18n={createI18n('en')}>
      <AuthProvider value={{ client, api: {} as AuthApi }}>{ui}</AuthProvider>
    </Providers>,
  );
}

describe('hosting flow', () => {
  it('finds an address and saves a venue', async () => {
    await renderScreen(<VenuesScreen />);
    expect(await screen.findByText('No venues yet.')).toBeOnTheScreen();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Address'), 'via roma');
    await user.press(screen.getByRole('button', { name: 'Search address' }));
    await user.press(await screen.findByRole('button', { name: VENUE.address }));
    await user.type(screen.getByLabelText('Venue name'), 'Corner Game Store');
    await user.press(screen.getByRole('radio', { name: 'Private home' }));
    await user.press(screen.getByRole('button', { name: 'Save venue' }));
    expect(await screen.findByText('City: Milan · Public place')).toBeOnTheScreen();
    expect(calls.find((c) => c.key === 'POST /v1/venues')?.body).toMatchObject({
      name: 'Corner Game Store',
      category: 'private_home',
      address: VENUE.address,
      language: 'en',
    });
  });

  it('shows search failures', async () => {
    routes['POST /v1/locations/search'] = () => ({
      status: 503,
      body: { code: 'GEOCODING_UNAVAILABLE' },
    });
    await renderScreen(<VenuesScreen />);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Address'), 'via roma');
    await user.press(screen.getByRole('button', { name: 'Search address' }));
    expect(
      await screen.findByText('Address search is not available right now. Try again later.'),
    ).toBeOnTheScreen();
  });

  it('creates a Commander draft with the host seat and a stable key', async () => {
    routes['GET /v1/venues/mine'] = () => ({ status: 200, body: { venues: [VENUE] } });
    await renderScreen(<HostSessionScreen />);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Title'), 'Commander night');
    expect(screen.getByText('Open seats after creation: 3')).toBeOnTheScreen();
    await user.press(screen.getByRole('checkbox', { name: /I play too/ }));
    expect(screen.getByText('Open seats after creation: 4')).toBeOnTheScreen();
    await user.press(screen.getByRole('checkbox', { name: /I play too/ }));

    await user.type(screen.getByLabelText('Search format'), 'command');
    // Card-art tiles: one radio per format, named by format and hint.
    await user.press(screen.getByRole('radio', { name: /^Commander/ }));
    expect(screen.getByTestId('format-selected')).toHaveTextContent('Commander · Multiplayer');
    expect(screen.getByTestId('format-credit')).toHaveTextContent(/^Art: /);
    expect(screen.getByText('Commander bracket: 2')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Commander bracket: 2 +' }));
    await user.press(screen.getByRole('radio', { name: 'Not allowed' }));

    // A table of five does not fit four-player pods.
    await user.press(screen.getByRole('button', { name: 'Players in total: 4 +' }));
    expect(
      screen.getByText('This number of players does not fit the format tables.'),
    ).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Players in total: 5 −' }));

    routes['POST /v1/sessions'] = () => ({ status: 503 });
    await user.press(screen.getByRole('button', { name: 'Create draft' }));
    expect(await screen.findByText('Something went wrong. Try again.')).toBeOnTheScreen();
    routes['POST /v1/sessions'] = () => ({ status: 201, body: session() });
    await user.press(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/sessions/session-1'));

    const creates = calls.filter((c) => c.key === 'POST /v1/sessions');
    expect(creates).toHaveLength(2);
    expect(creates[0]?.headers['Idempotency-Key']).toBe(creates[1]?.headers['Idempotency-Key']);
    expect(creates[1]?.body).toMatchObject({
      venueId: 'venue-1',
      title: 'Commander night',
      capacity: 4,
      hostParticipates: true,
      playLanguage: 'en',
      formatSelection: {
        formatCode: 'commander',
        settings: { commander: { targetBracket: 3 } },
        logistics: { proxyPolicy: 'none' },
      },
    });
    const body = creates[1]?.body as { startsAt: string; endsAt: string };
    expect(Date.parse(body.endsAt) - Date.parse(body.startsAt)).toBe(4 * 3_600_000);
  });

  it('explains missing venues and rejects past dates', async () => {
    await renderScreen(<HostSessionScreen />);
    expect(await screen.findByText('Add a venue first.')).toBeOnTheScreen();
    clients.splice(0).forEach((c) => c.clear());
    routes['GET /v1/venues/mine'] = () => ({ status: 200, body: { venues: [VENUE] } });
    await renderScreen(<HostSessionScreen />);
    const user = userEvent.setup();
    const [title] = await screen.findAllByLabelText('Title');
    await user.type(title as never, 'Old night');
    // Native picker (iOS inline in tests): a past day is refused on create.
    const [date] = screen.getAllByRole('button', { name: /^Date: / });
    await user.press(date as never);
    await act(async () =>
      screen
        .getByTestId('native-datetime-picker')
        .props.onChange({ type: 'set' }, new Date(2020, 0, 1, 12)),
    );
    await user.press(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getAllByRole('button', { name: /^Date: .*2020/ })[0]).toBeOnTheScreen();
    const [search] = screen.getAllByLabelText('Search format');
    await user.type(search as never, 'modern');
    await user.press(screen.getAllByRole('radio', { name: /^Modern/ })[0] as never);
    const [create] = screen.getAllByRole('button', { name: 'Create draft' });
    await user.press(create as never);
    expect(await screen.findByText('Enter a valid date and time in the future.')).toBeOnTheScreen();
    expect(calls.some((c) => c.key === 'POST /v1/sessions')).toBe(false);
  });

  it('manages the draft: host seat, publication, address and cancellation', async () => {
    await renderScreen(<SessionScreen id="session-1" />);
    expect(await screen.findByText('3 of 4 seats open')).toBeOnTheScreen();
    expect(screen.getByText('You play in this game.')).toBeOnTheScreen();
    expect(screen.getByText('Format: Commander · Bracket 2')).toBeOnTheScreen();
    expect(screen.getByText('Venue: Corner Game Store')).toBeOnTheScreen();
    const user = userEvent.setup();

    await user.press(screen.getByRole('button', { name: 'I will not play' }));
    expect(await screen.findByText('4 of 4 seats open')).toBeOnTheScreen();
    expect(calls.find((c) => c.key === 'PATCH /v1/sessions/session-1')?.body).toEqual({
      expectedVersion: 1,
      hostParticipates: false,
    });

    expect(screen.getByTestId('session-lifecycle')).toHaveTextContent('Draft');
    expect(
      screen.getByLabelText('Game status: Draft (current step), Published (next), Played (next)'),
    ).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('Your game is live')).toBeOnTheScreen();
    expect(screen.getByTestId('session-lifecycle')).toHaveTextContent('Published');
    expect(screen.queryByRole('button', { name: 'Publish' })).not.toBeOnTheScreen();
    expect(calls.find((c) => c.key.endsWith('/publish'))?.body).toEqual({ expectedVersion: 2 });

    await user.press(screen.getByRole('button', { name: 'Show exact address' }));
    expect(await screen.findByText(`Address: ${VENUE.address}`)).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Cancel game' }));
    await waitFor(() =>
      expect(screen.getByTestId('session-lifecycle')).toHaveTextContent('Cancelled'),
    );
    expect(screen.queryByText('Your game is live')).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Cancel game' })).not.toBeOnTheScreen();
  });

  it('reloads after a conflict and shows city-only detail to visitors', async () => {
    routes['PATCH /v1/sessions/session-1'] = () => ({ status: 409, body: { code: 'CONFLICT' } });
    await renderScreen(<SessionScreen id="session-1" />);
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name: 'I will not play' }));
    expect(
      await screen.findByText('The game changed in the meantime. It has been reloaded; try again.'),
    ).toBeOnTheScreen();

    routes['GET /v1/sessions/session-1'] = () => ({
      status: 200,
      body: session({ viewerRole: 'visitor', venue: null, lifecycle: 'published' }),
    });
    await renderScreen(<SessionScreen id="session-1" />);
    expect((await screen.findAllByText('City: Milan')).length).toBeGreaterThan(0);
  });

  it('lists hosted games', async () => {
    await renderScreen(<HostedSessionsScreen />);
    expect(await screen.findByLabelText('Commander night · Draft · 3/4 open')).toBeOnTheScreen();
  });

  it('shows a load failure with retry on the detail', async () => {
    routes['GET /v1/sessions/session-1'] = () => ({ status: 404, body: { code: 'NOT_FOUND' } });
    await renderScreen(<SessionScreen id="session-1" />);
    expect(await screen.findByText('Something went wrong. Try again.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeOnTheScreen();
  });
});

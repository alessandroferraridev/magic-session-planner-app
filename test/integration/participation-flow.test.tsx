import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { AuthApi } from '@/auth/auth-api';
import type { AuthClient } from '@/auth/auth-client';
import { AuthProvider } from '@/auth/AuthProvider';
import { HostedSessionsScreen, SessionScreen } from '@/features/hosting/HostingScreens';
import { createI18n } from '@/i18n';
import { Providers } from '@/providers/AppProviders';
import { createQueryClient } from '@/query/query-client';
import { CATALOGUE } from '../support/catalogue';
import { fakeResponse } from '../support/fetch';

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
      replace: jest.fn(),
      push: jest.fn(),
      back: jest.fn(),
      canGoBack: () => true,
    }),
  };
});

jest.mock('@/config/env', () => ({ apiBaseUrl: 'https://api.test' }));

const BASE = '/v1/sessions/session-1';

function session(patch: Record<string, unknown> = {}) {
  return {
    id: 'session-1',
    title: 'Commander night',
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
    version: 3,
    host: { id: 'user-1', displayName: 'Jace' },
    description: null,
    playLanguage: 'it',
    playStyleNotes: null,
    accessibilityNotes: null,
    venue: null,
    formatSelection: {},
    groups: [],
    cancelReason: null,
    createdAt: '2026-12-02T10:00:00Z',
    updatedAt: '2026-12-02T10:00:00Z',
    publishedAt: '2026-12-02T11:00:00Z',
    ownParticipation: null,
    ...patch,
  };
}

const own = (status: string) => ({
  id: 'p-2',
  status,
  requestedAt: '2026-12-03T10:00:00Z',
  decidedAt: null,
  assignment: null,
});

const participant = (id: string, name: string, status: string, isHost = false) => ({
  id,
  userId: `user-${id}`,
  displayName: name,
  status,
  isHost,
  requestedAt: '2026-12-03T10:00:00Z',
  preference: null,
  assignment: status === 'approved' ? { groupIndex: 1, teamIndex: null, role: null } : null,
});

const operation = (status: string, patch: Record<string, unknown> = {}) => ({
  operationId: 'op-1',
  action: 'session.request',
  targetId: 'session-1',
  status,
  revision: 1,
  syncRevision: null,
  acceptedAt: '2026-12-03T10:00:00Z',
  executionDeadlineAt: '2026-12-03T10:02:00Z',
  completedAt: null,
  errorCode: null,
  result: null,
  serverTime: '2026-12-03T10:00:10Z',
  ...patch,
});

type Route = (body: unknown, headers: Record<string, string>) => { status: number; body?: unknown };
let routes: Record<string, Route>;
let calls: { key: string; body: unknown; headers: Record<string, string> }[];
let fetchMock: jest.SpiedFunction<typeof fetch>;
const clients: ReturnType<typeof createQueryClient>[] = [];

beforeEach(() => {
  calls = [];
  routes = {
    'GET /v1/formats': () => ({ status: 200, body: CATALOGUE }),
    [`GET ${BASE}`]: () => ({ status: 200, body: session() }),
    [`GET ${BASE}/games`]: () => ({
      status: 200,
      body: {
        canChange: false,
        defaults: { startingLife: 40, commanderDamage: true, teamSize: null },
        players: [],
        guests: [],
        games: [],
        summary: [],
      },
    }),
  };
  fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const key = `${init?.method ?? 'GET'} ${url.pathname}${url.search}`;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ key, body, headers });
    const route = routes[key] ?? routes[`${init?.method ?? 'GET'} ${url.pathname}`];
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
    getState: () => ({ status: 'signed-in', userId: 'user-2', onboardingComplete: true }),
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

describe('participation flow', () => {
  it('requests a seat, waits for the host and withdraws', async () => {
    routes[`POST ${BASE}/requests`] = () => ({
      status: 200,
      body: session({ viewerRole: 'requester', ownParticipation: own('pending'), version: 3 }),
    });
    routes[`DELETE ${BASE}/participation`] = () => ({
      status: 200,
      body: session({ ownParticipation: own('withdrawn') }),
    });
    await renderScreen(<SessionScreen id="session-1" />);
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name: 'Request a seat' }));

    expect(await screen.findByText('Waiting for the host')).toBeOnTheScreen();
    const request = calls.find((c) => c.key === `POST ${BASE}/requests`);
    expect(request?.body).toEqual({ expectedVersion: 3 });
    expect(request?.headers['Idempotency-Key']).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
    expect(screen.queryByText('Address:', { exact: false })).not.toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Withdraw request' }));
    expect(await screen.findByRole('button', { name: 'Request a seat' })).toBeOnTheScreen();
    expect(calls.some((c) => c.key === `DELETE ${BASE}/participation`)).toBe(true);
  });

  it('reuses the key after a network failure and shows domain errors', async () => {
    let attempt = 0;
    routes[`POST ${BASE}/requests`] = () => {
      attempt += 1;
      if (attempt === 1) throw new TypeError('Network request failed');
      return { status: 409, body: { code: 'REQUEST_REJECTED' } };
    };
    await renderScreen(<SessionScreen id="session-1" />);
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name: 'Request a seat' }));
    expect(await screen.findByText('Check your connection and try again.')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Request a seat' }));
    expect(
      await screen.findByText('The host did not accept your request for this game.'),
    ).toBeOnTheScreen();
    const keys = calls
      .filter((c) => c.key === `POST ${BASE}/requests`)
      .map((c) => c.headers['Idempotency-Key']);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('shows an accepted command as in progress until the result is checked', async () => {
    routes[`POST ${BASE}/requests`] = () => ({ status: 202, body: operation('queued') });
    let checks = 0;
    routes['GET /v1/me/operations/op-1'] = () => {
      checks += 1;
      return {
        status: 200,
        body: checks === 1 ? operation('running') : operation('succeeded'),
      };
    };
    await renderScreen(<SessionScreen id="session-1" />);
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name: 'Request a seat' }));
    expect(await screen.findByText('In progress: the server has your request.')).toBeOnTheScreen();
    expect(screen.queryByText('Waiting for the host')).not.toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Check result' }));
    await waitFor(() => expect(checks).toBe(1));
    expect(screen.getByRole('button', { name: 'Check result' })).toBeOnTheScreen();

    routes[`GET ${BASE}`] = () => ({
      status: 200,
      body: session({ viewerRole: 'requester', ownParticipation: own('pending') }),
    });
    await user.press(screen.getByRole('button', { name: 'Check result' }));
    expect(await screen.findByText('Waiting for the host')).toBeOnTheScreen();
    expect(
      screen.getByText('Request sent. You will see here when the host answers.'),
    ).toBeOnTheScreen();
  });

  it('turns into outcome unknown at the deadline and reports an expired command', async () => {
    routes[`POST ${BASE}/requests`] = () => ({
      status: 202,
      body: operation('queued', { executionDeadlineAt: '2026-12-03T10:00:10Z' }),
    });
    routes['GET /v1/me/operations/op-1'] = () => ({ status: 200, body: operation('expired') });
    await renderScreen(<SessionScreen id="session-1" />);
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name: 'Request a seat' }));
    expect(await screen.findByText('Outcome unknown: check the result.')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Check result' }));
    expect(
      await screen.findByText('The request was not processed in time. Nothing changed: try again.'),
    ).toBeOnTheScreen();
  });

  it('lets an approved player see the address, the players and leave', async () => {
    routes[`GET ${BASE}`] = () => ({
      status: 200,
      body: session({
        viewerRole: 'participant',
        ownParticipation: own('approved'),
        confirmedPlayers: 2,
        availableSeats: 2,
      }),
    });
    routes[`GET ${BASE}/location`] = () => ({
      status: 200,
      body: {
        venueName: 'Corner Game Store',
        venueCategory: 'public_space',
        address: 'Via Roma 1, Milan',
        latitude: 45.47,
        longitude: 9.18,
      },
    });
    routes[`GET ${BASE}/participants`] = () => ({
      status: 200,
      body: {
        viewerRole: 'participant',
        participants: [
          participant('1', 'Jace', 'approved', true),
          participant('2', 'Liliana', 'approved'),
        ],
      },
    });
    routes[`DELETE ${BASE}/participation`] = () => ({
      status: 200,
      body: session({ ownParticipation: own('withdrawn') }),
    });
    await renderScreen(<SessionScreen id="session-1" />);
    const user = userEvent.setup();
    expect(await screen.findByText('You have a seat')).toBeOnTheScreen();
    expect(await screen.findByText('Jace (host) · Table 1')).toBeOnTheScreen();
    expect(screen.getByText('Liliana · Table 1')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Show exact address' }));
    expect(await screen.findByText('Address: Via Roma 1, Milan')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Leave the game' }));
    expect(await screen.findByRole('button', { name: 'Request a seat' })).toBeOnTheScreen();
    // Access ended: the exact address is gone.
    expect(screen.queryByText('Address: Via Roma 1, Milan')).not.toBeOnTheScreen();
  });

  it('lets the host approve and reject requests', async () => {
    let list = [
      participant('1', 'Jace', 'approved', true),
      participant('2', 'Liliana', 'pending'),
      participant('3', 'Chandra', 'pending'),
    ];
    routes[`GET ${BASE}`] = () => ({
      status: 200,
      body: session({ viewerRole: 'host', venue: { id: 'v', name: 'Store', category: 'home' } }),
    });
    routes[`GET ${BASE}/participants`] = () => ({
      status: 200,
      body: { viewerRole: 'host', participants: list },
    });
    routes[`PATCH ${BASE}/requests/2`] = () => {
      list = list.map((p) => (p.id === '2' ? participant('2', 'Liliana', 'approved') : p));
      return {
        status: 200,
        body: {
          participation: list[1],
          session: session({
            viewerRole: 'host',
            version: 4,
            confirmedPlayers: 2,
            availableSeats: 2,
          }),
        },
      };
    };
    routes[`PATCH ${BASE}/requests/3`] = () => ({ status: 409, body: { code: 'CONFLICT' } });
    await renderScreen(<SessionScreen id="session-1" />);
    const user = userEvent.setup();
    expect(await screen.findByText('Requests (2)')).toBeOnTheScreen();
    expect(screen.getByText('Players (1)')).toBeOnTheScreen();

    await user.press(screen.getByTestId('request-0-approve'));
    expect(await screen.findByText('Requests (1)')).toBeOnTheScreen();
    expect(screen.getByText('Players (2)')).toBeOnTheScreen();
    expect(screen.getByText('2 of 4 seats open')).toBeOnTheScreen();
    const approve = calls.find((c) => c.key === `PATCH ${BASE}/requests/2`);
    expect(approve?.body).toEqual({ decision: 'approve', expectedVersion: 3 });
    expect(approve?.headers['Idempotency-Key']).toBeTruthy();

    await user.press(screen.getByTestId('request-0-reject'));
    expect(
      await screen.findByText('The game changed in the meantime. It has been reloaded; try again.'),
    ).toBeOnTheScreen();
    expect(calls.find((c) => c.key === `PATCH ${BASE}/requests/3`)?.body).toEqual({
      decision: 'reject',
      expectedVersion: 4,
    });
  });

  it('sends a table preference and lets the host place the player', async () => {
    const groups = [
      { index: 1, size: 2, teams: [], roles: [], assigned: 1, readiness: 'waiting-for-players' },
      { index: 2, size: 2, teams: [], roles: [], assigned: 0, readiness: 'waiting-for-players' },
    ];
    routes[`GET ${BASE}`] = () => ({ status: 200, body: session({ groups }) });
    routes[`POST ${BASE}/requests`] = () => ({
      status: 200,
      body: session({ groups, viewerRole: 'requester', ownParticipation: own('pending') }),
    });
    await renderScreen(<SessionScreen id="session-1" />);
    const user = userEvent.setup();
    await user.press(await screen.findByTestId('seat-preference-table-2'));
    await user.press(screen.getByRole('button', { name: 'Request a seat' }));
    await screen.findByText('Waiting for the host');
    expect(calls.find((c) => c.key === `POST ${BASE}/requests`)?.body).toEqual({
      expectedVersion: 3,
      preferredGroupIndex: 2,
    });
  });

  it('lets the host place a player at another table when approving', async () => {
    const groups = [
      {
        index: 1,
        size: 2,
        teams: [
          { index: 1, size: 1 },
          { index: 2, size: 1 },
        ],
        roles: [],
        assigned: 1,
        readiness: 'needs-assignments',
      },
      { index: 2, size: 2, teams: [], roles: [], assigned: 0, readiness: 'waiting-for-players' },
    ];
    const pending = {
      ...participant('2', 'Liliana', 'pending'),
      preference: { groupIndex: 2, teamIndex: null, role: null },
    };
    routes[`GET ${BASE}`] = () => ({
      status: 200,
      body: session({
        viewerRole: 'host',
        groups,
        venue: { id: 'v', name: 'Store', category: 'home' },
      }),
    });
    routes[`GET ${BASE}/participants`] = () => ({
      status: 200,
      body: {
        viewerRole: 'host',
        participants: [participant('1', 'Jace', 'approved', true), pending],
      },
    });
    routes[`PATCH ${BASE}/requests/2`] = () => ({
      status: 200,
      body: {
        participation: participant('2', 'Liliana', 'approved'),
        session: session({ viewerRole: 'host', groups, version: 4 }),
      },
    });
    await renderScreen(<SessionScreen id="session-1" />);
    const user = userEvent.setup();
    expect(await screen.findByText('Liliana · Table 2')).toBeOnTheScreen();
    await user.press(screen.getByTestId('request-0-place-table-1'));
    await user.press(screen.getByTestId('request-0-place-team-2'));
    await user.press(screen.getByTestId('request-0-approve'));
    await waitFor(() =>
      expect(calls.find((c) => c.key === `PATCH ${BASE}/requests/2`)?.body).toEqual({
        decision: 'approve',
        expectedVersion: 3,
        assignment: { groupIndex: 1, teamIndex: 2, role: null },
      }),
    );
  });

  it('lists games the player is in and requests waiting for approval', async () => {
    routes['GET /v1/me/sessions?role=hosted&status=active'] = () => ({
      status: 200,
      body: { sessions: [] },
    });
    routes['GET /v1/me/sessions?role=confirmed&status=active'] = () => ({
      status: 200,
      body: { sessions: [session({ title: 'Modern night' })] },
    });
    routes['GET /v1/me/sessions?role=requested&status=active'] = () => ({
      status: 200,
      body: { sessions: [session({ title: 'Pauper league' })] },
    });
    await renderScreen(<HostedSessionsScreen />);
    expect(await screen.findByLabelText('Modern night · You have a seat')).toBeOnTheScreen();
    expect(screen.getByLabelText('Pauper league · Waiting for the host')).toBeOnTheScreen();
    expect(screen.getByText('You are not hosting any game yet.')).toBeOnTheScreen();
  });
});

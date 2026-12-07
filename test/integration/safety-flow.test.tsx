import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import type { AuthApi } from '@/auth/auth-api';
import type { AuthClient } from '@/auth/auth-client';
import { AuthProvider } from '@/auth/AuthProvider';
import { SessionScreen } from '@/features/hosting/HostingScreens';
import { DeleteAccount } from '@/features/safety/DeleteAccount';
import { BlocksScreen } from '@/features/safety/SafetyScreens';
import { createI18n } from '@/i18n';
import { Providers } from '@/providers/AppProviders';
import { createQueryClient } from '@/query/query-client';
import { CATALOGUE } from '../support/catalogue';
import { fakeResponse } from '../support/fetch';

const mockBack = jest.fn();
jest.mock('expo-router', () => {
  const { Text: RNText } = jest.requireActual('react-native');
  return {
    Link: ({ children, testID }: { children: React.ReactNode; testID?: string }) => (
      <RNText testID={testID}>{children}</RNText>
    ),
    useRouter: () => ({
      push: jest.fn(),
      replace: jest.fn(),
      back: mockBack,
      canGoBack: () => true,
    }),
  };
});
jest.mock('@/config/env', () => ({ apiBaseUrl: 'https://api.test' }));

const mockConfirms: string[] = [];
jest.mock('@/components/confirm', () => ({
  confirmAction: (o: { title: string; onConfirm: () => void }) => {
    mockConfirms.push(o.title);
    o.onConfirm();
  },
}));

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
    confirmedPlayers: 2,
    availableSeats: 2,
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
      targetBracket: null,
    },
    viewerRole: 'participant',
    version: 3,
    host: { id: 'host-1', displayName: 'Jace' },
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
    ownParticipation: {
      id: 'p-me',
      status: 'approved',
      requestedAt: '2026-12-03T10:00:00Z',
      decidedAt: '2026-12-03T11:00:00Z',
      assignment: null,
    },
    ...patch,
  };
}

const player = (userId: string, name: string, isHost = false) => ({
  id: `p-${userId}`,
  userId,
  displayName: name,
  status: 'approved',
  isHost,
  requestedAt: '2026-12-03T10:00:00Z',
  preference: null,
  assignment: null,
});

type Route = () => { status: number; body?: unknown };
let routes: Record<string, Route>;
let calls: string[];
let fetchMock: jest.SpiedFunction<typeof fetch>;
const clients: ReturnType<typeof createQueryClient>[] = [];
const STATE = { status: 'signed-in', userId: 'me', onboardingComplete: true };

beforeEach(() => {
  calls = [];
  mockConfirms.length = 0;
  mockBack.mockReset();
  routes = {
    'GET /v1/formats': () => ({ status: 200, body: CATALOGUE }),
    [`GET ${BASE}`]: () => ({ status: 200, body: session() }),
    [`GET ${BASE}/participants`]: () => ({
      status: 200,
      body: {
        viewerRole: 'participant',
        participants: [
          player('host-1', 'Jace', true),
          player('me', 'Me'),
          player('u-2', 'Liliana'),
        ],
      },
    }),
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
    [`GET ${BASE}/location`]: () => ({
      status: 200,
      body: {
        venueName: 'Store',
        venueCategory: 'public_space',
        address: 'Via Roma 1, Milan',
        latitude: 45.47,
        longitude: 9.18,
      },
    }),
    'PUT /v1/me/blocks/host-1': () => ({
      status: 200,
      body: { userId: 'host-1', displayName: 'Jace', blockedAt: '2026-12-07T10:00:00Z' },
    }),
    'PUT /v1/me/blocks/u-2': () => ({
      status: 200,
      body: { userId: 'u-2', displayName: 'Liliana', blockedAt: '2026-12-07T10:00:00Z' },
    }),
  };
  fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const key = `${init?.method ?? 'GET'} ${url.pathname}`;
    calls.push(`${key}${url.search}`);
    const route = routes[`${key}${url.search}`] ?? routes[key];
    if (!route) return fakeResponse({ status: 404, body: { code: 'NOT_FOUND' } });
    return fakeResponse(route());
  });
});

afterEach(() => {
  fetchMock.mockRestore();
  clients.splice(0).forEach((c) => c.clear());
});

function renderScreen(ui: React.ReactElement, extra: Record<string, unknown> = {}) {
  const client = {
    authorized: <T,>(call: (token: string) => Promise<T>) => call('access-1'),
    getState: () => STATE,
    subscribe: () => () => undefined,
    ...extra,
  } as unknown as AuthClient;
  const queryClient = createQueryClient();
  clients.push(queryClient);
  return render(
    <Providers queryClient={queryClient} i18n={createI18n('en')}>
      <AuthProvider value={{ client, api: {} as AuthApi }}>{ui}</AuthProvider>
    </Providers>,
  );
}

describe('safety and account', () => {
  it('blocks another player after explaining the effect, never the viewer', async () => {
    await renderScreen(<SessionScreen id="session-1" />);
    const user = userEvent.setup();
    expect(await screen.findByRole('button', { name: 'Block Liliana' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Block Jace' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Block Me' })).not.toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Block Liliana' }));
    expect(mockConfirms).toEqual(['Block Liliana?']);
    await waitFor(() => expect(calls).toContain('PUT /v1/me/blocks/u-2'));
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('leaves the game after blocking its host', async () => {
    await renderScreen(<SessionScreen id="session-1" />);
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name: 'Block Jace' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(calls).toContain('PUT /v1/me/blocks/host-1');
  });

  it('opens the exact place in the maps app', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderScreen(<SessionScreen id="session-1" />);
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name: 'Show exact address' }));
    await user.press(await screen.findByRole('button', { name: 'Open in maps' }));
    expect(open).toHaveBeenCalledWith('https://www.google.com/maps/search/?api=1&query=45.47,9.18');
    open.mockRestore();
  });

  it('lists blocked users, unblocks and loads more', async () => {
    let blocked = [{ userId: 'u-2', displayName: 'Liliana', blockedAt: '2026-12-07T10:00:00Z' }];
    routes['GET /v1/me/blocks'] = () => ({
      status: 200,
      body: { items: blocked, nextCursor: blocked.length ? 'c-1' : null },
    });
    routes['GET /v1/me/blocks?before=c-1'] = () => ({
      status: 200,
      body: {
        items: [{ userId: 'u-3', displayName: null, blockedAt: '2026-12-01T10:00:00Z' }],
        nextCursor: null,
      },
    });
    routes['DELETE /v1/me/blocks/u-2'] = () => {
      blocked = [];
      return { status: 204 };
    };
    await renderScreen(<BlocksScreen />);
    const user = userEvent.setup();
    expect(await screen.findByText('Liliana')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Show older' }));
    expect(await screen.findByText('Unavailable player')).toBeOnTheScreen();

    await user.press(screen.getByTestId('unblock-0'));
    expect(mockConfirms).toEqual(['Unblock Liliana?']);
    expect(await screen.findByText('You have not blocked anyone.')).toBeOnTheScreen();
  });

  it('deletes the account after confirmation and shows refusals', async () => {
    const deleteAccount = jest
      .fn()
      .mockRejectedValueOnce(
        Object.assign(new Error('x'), { name: 'GoogleSignInError', code: 'ERR_SIGN_IN_FAILED' }),
      )
      .mockResolvedValueOnce('deleted');
    await renderScreen(<DeleteAccount provider="google" />, { deleteAccount });
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Delete account' }));
    expect(mockConfirms).toEqual(['Delete your account?']);
    expect(deleteAccount).toHaveBeenCalledWith('google');
    await user.press(screen.getByRole('button', { name: 'Delete account' }));
    await waitFor(() => expect(deleteAccount).toHaveBeenCalledTimes(2));
  });

  it('hides account deletion without a linked provider', async () => {
    await renderScreen(<DeleteAccount provider={undefined} />);
    expect(screen.queryByRole('button', { name: 'Delete account' })).not.toBeOnTheScreen();
  });
});

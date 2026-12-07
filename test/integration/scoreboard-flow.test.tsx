import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { Game } from '@/api/scoreboard-api';
import type { AuthApi } from '@/auth/auth-api';
import type { AuthClient } from '@/auth/auth-client';
import { AuthProvider } from '@/auth/AuthProvider';
import { GameScreen, GamesSection, NewGameScreen } from '@/features/scoreboard/ScoreboardScreens';
import { createI18n } from '@/i18n';
import { Providers } from '@/providers/AppProviders';
import { createQueryClient } from '@/query/query-client';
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
    }: {
      children: React.ReactNode;
      href: string;
      testID?: string;
    }) => (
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

const BASE = '/v1/sessions/session-1';
const member = (id: string, name: string, kind: 'user' | 'guest' = 'user') => ({
  id,
  kind,
  userId: kind === 'user' ? `user-${id}` : null,
  guestId: kind === 'guest' ? `guest-${id}` : null,
  displayName: name,
});

function game(patch: Record<string, unknown> = {}): Game {
  return {
    id: 'game-1',
    number: 1,
    status: 'in_progress',
    startingLife: 40,
    commanderDamage: true,
    adjusted: false,
    version: 1,
    startedAt: '2026-12-24T19:00:00Z',
    finishedAt: null,
    sides: [
      {
        id: 'side-a',
        position: 0,
        label: null,
        life: 40,
        poison: 0,
        placement: null,
        members: [member('ma', 'Jace')],
        commanderDamage: [],
      },
      {
        id: 'side-b',
        position: 1,
        label: null,
        life: 40,
        poison: 0,
        placement: null,
        members: [member('mb', 'Marco', 'guest')],
        commanderDamage: [],
      },
    ],
    ...patch,
  } as Game;
}

function board(patch: Record<string, unknown> = {}) {
  return {
    canChange: true,
    defaults: { startingLife: 40, commanderDamage: true, teamSize: null },
    players: [
      { userId: 'user-1', displayName: 'Jace', isHost: true },
      { userId: 'user-2', displayName: 'Liliana', isHost: false },
    ],
    guests: [],
    games: [],
    summary: [],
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
  routes = {};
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

function renderScreen(ui: React.ReactElement, language: 'en' | 'it' = 'en') {
  const client = {
    authorized: <T,>(call: (token: string) => Promise<T>) => call('access-1'),
    getState: () => ({ status: 'signed-in', userId: 'user-1', onboardingComplete: true }),
    subscribe: () => () => undefined,
  } as unknown as AuthClient;
  const queryClient = createQueryClient();
  clients.push(queryClient);
  return render(
    <Providers queryClient={queryClient} i18n={createI18n(language)}>
      <AuthProvider value={{ client, api: {} as AuthApi }}>{ui}</AuthProvider>
    </Providers>,
  );
}

const sent = (key: string) => calls.filter((c) => c.key === key);

describe('session games', () => {
  it('lists games with winners and the session summary', async () => {
    const finished = game({
      status: 'finished',
      sides: game().sides.map((s, i) => ({ ...s, placement: i === 0 ? 1 : 2 })),
    });
    routes[`GET ${BASE}/games`] = () => ({
      status: 200,
      body: board({
        games: [finished, game({ id: 'game-2', number: 2 })],
        summary: [
          {
            userId: 'user-1',
            guestId: null,
            displayName: 'Jace',
            played: 1,
            wins: 1,
            averagePlacement: 1,
          },
          {
            userId: null,
            guestId: 'guest-mb',
            displayName: 'Marco',
            played: 1,
            wins: 0,
            averagePlacement: 2,
          },
          {
            userId: null,
            guestId: null,
            displayName: null,
            played: 1,
            wins: 0,
            averagePlacement: 2,
          },
        ],
      }),
    });
    await renderScreen(<GamesSection sessionId="session-1" />);
    expect(await screen.findByText('Session summary')).toBeTruthy();
    expect(screen.getByText('Jace — Wins 1 · Games 1 · Average place 1')).toBeTruthy();
    expect(screen.getByText('Marco (guest) — Wins 0 · Games 1 · Average place 2')).toBeTruthy();
    expect(screen.getByText('Deleted player — Wins 0 · Games 1 · Average place 2')).toBeTruthy();
    expect(screen.getByText('Finished · Winner: Jace')).toBeTruthy();
    expect(screen.getByText('In progress')).toBeTruthy();
    await userEvent.setup().press(screen.getByTestId('games-new'));
    expect(mockPush).toHaveBeenCalledWith('/sessions/session-1/games/new');
  });

  it('is read-only after the change window and offers a retry on failure', async () => {
    routes[`GET ${BASE}/games`] = () => ({ status: 200, body: board({ canChange: false }) });
    await renderScreen(<GamesSection sessionId="session-1" />, 'it');
    expect(
      await screen.findByText('Le partite di questa sessione non si possono più modificare.'),
    ).toBeTruthy();
    expect(
      screen.getByText('Ancora nessuna partita. Iniziane una quando vi sedete a giocare.'),
    ).toBeTruthy();
    expect(screen.queryByTestId('games-new')).toBeNull();
  });

  it('shows a load error with retry', async () => {
    routes[`GET ${BASE}/games`] = () => ({ status: 500, body: { code: 'INTERNAL_ERROR' } });
    await renderScreen(<GamesSection sessionId="session-1" />);
    expect(await screen.findByText('Something went wrong. Try again.')).toBeTruthy();
    routes[`GET ${BASE}/games`] = () => ({ status: 200, body: board() });
    await userEvent.setup().press(screen.getByText('Try again'));
    expect(await screen.findByTestId('games-new')).toBeTruthy();
  });
});

describe('new game', () => {
  it('adds a guest, builds the sides and starts the game once', async () => {
    let guests: unknown[] = [];
    routes[`GET ${BASE}/games`] = () => ({ status: 200, body: board({ guests }) });
    routes[`POST ${BASE}/guests`] = (body) => {
      const guest = {
        id: 'g-1',
        displayName: (body as { displayName: string }).displayName,
        inUse: false,
      };
      guests = [guest];
      return { status: 201, body: guest };
    };
    let attempts = 0;
    routes[`POST ${BASE}/games`] = () =>
      ++attempts === 1
        ? { status: 409, body: { code: 'DUPLICATE_MEMBER' } }
        : { status: 201, body: game() };
    const user = userEvent.setup();
    await renderScreen(<NewGameScreen sessionId="session-1" />);
    // The current user is preselected.
    const me = await screen.findByTestId('new-game-player-user-1');
    expect(me.props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByText('Jace (host)')).toBeTruthy();
    await user.type(screen.getByTestId('new-game-guest-name'), 'Marco');
    await user.press(screen.getByTestId('new-game-add-guest'));
    expect(await screen.findByText('Marco (guest)')).toBeTruthy();
    expect(screen.getByText('Side 2: Marco (guest)')).toBeTruthy();
    await user.press(screen.getByTestId('new-game-life-30'));
    await user.press(screen.getByTestId('new-game-start'));
    expect(await screen.findByText('A person can be on only one side.')).toBeTruthy();
    await user.press(screen.getByTestId('new-game-start'));
    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith('/sessions/session-1/games/game-1'),
    );
    const creates = sent(`POST ${BASE}/games`);
    expect(creates[0]?.body).toEqual({
      sides: [{ members: [{ userId: 'user-1' }] }, { members: [{ guestId: 'g-1' }] }],
      startingLife: 30,
      commanderDamage: true,
    });
    // A retry of the same attempt reuses its Idempotency-Key.
    expect(creates[1]?.headers['Idempotency-Key']).toBe(creates[0]?.headers['Idempotency-Key']);
    expect(creates[0]?.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{14}7/);
  });

  it('pairs people into shared-life teams and removes an unused guest', async () => {
    let guests: unknown[] = [{ id: 'g-1', displayName: 'Marco', inUse: false }];
    routes[`GET ${BASE}/games`] = () => ({
      status: 200,
      body: board({ guests, defaults: { startingLife: 30, commanderDamage: false, teamSize: 2 } }),
    });
    routes[`DELETE ${BASE}/guests/g-1`] = () => {
      guests = [];
      return { status: 204 };
    };
    routes[`POST ${BASE}/games`] = () => ({ status: 201, body: game() });
    const user = userEvent.setup();
    await renderScreen(<NewGameScreen sessionId="session-1" />);
    await user.press(await screen.findByTestId('new-game-player-user-2'));
    await user.press(screen.getByTestId('new-game-guest-g-1'));
    expect(screen.getByText('Side 1: Jace & Liliana')).toBeTruthy();
    expect(screen.getByText('Side 2: Marco (guest)')).toBeTruthy();
    await user.press(screen.getByLabelText('Remove Marco'));
    await waitFor(() => expect(screen.queryByText('Marco (guest)')).toBeNull());
    await user.press(screen.getByTestId('new-game-start'));
    await waitFor(() => expect(sent(`POST ${BASE}/games`)).toHaveLength(1));
    expect(sent(`POST ${BASE}/games`)[0]?.body).toEqual({
      sides: [{ members: [{ userId: 'user-1' }, { userId: 'user-2' }] }],
      startingLife: 30,
      commanderDamage: false,
    });
  });
});

describe('scoreboard', () => {
  function serve(initial = game()) {
    let current = initial;
    let online = true;
    routes[`GET ${BASE}/games`] = () => ({ status: 200, body: board({ games: [current] }) });
    routes[`GET ${BASE}/games/game-1`] = () => ({ status: 200, body: current });
    routes[`POST ${BASE}/games/game-1/adjustments`] = (body) => {
      if (!online) throw new TypeError('Network request failed');
      const { changes } = body as {
        changes: { sideId: string; kind: string; delta: number; sourceMemberId?: string }[];
      };
      current = {
        ...current,
        version: current.version + 1,
        adjusted: true,
        sides: current.sides.map((s) => {
          let next = { ...s };
          for (const c of changes.filter((x) => x.sideId === s.id)) {
            if (c.kind === 'life') next = { ...next, life: next.life + c.delta };
            if (c.kind === 'poison') next = { ...next, poison: next.poison + c.delta };
            if (c.kind === 'commander')
              next = {
                ...next,
                commanderDamage: [{ sourceMemberId: c.sourceMemberId as string, amount: c.delta }],
              };
          }
          return next;
        }),
      };
      return { status: 200, body: current };
    };
    routes[`PATCH ${BASE}/games/game-1`] = (body) => {
      const b = body as { expectedVersion: number; action: string; winnerSideId?: string };
      if (b.expectedVersion !== current.version) return { status: 409, body: { code: 'CONFLICT' } };
      current = {
        ...current,
        version: current.version + 1,
        status: b.action === 'reopen' ? 'in_progress' : b.action === 'void' ? 'void' : 'finished',
        sides: current.sides.map((s) => ({
          ...s,
          placement:
            b.action === 'finish'
              ? s.id === b.winnerSideId
                ? 1
                : 2
              : b.action === 'draw'
                ? 1
                : null,
        })),
      };
      return { status: 200, body: current };
    };
    return { setOnline: (v: boolean) => (online = v) };
  }

  it('changes life at once, sends one batch and names every counter', async () => {
    serve();
    const user = userEvent.setup();
    await renderScreen(<GameScreen sessionId="session-1" gameId="game-1" />);
    expect(await screen.findByLabelText('Jace, life 40')).toBeTruthy();
    await user.press(screen.getByLabelText('Jace: −1 life'));
    await user.press(screen.getByLabelText('Jace: −1 life'));
    expect(screen.getByLabelText('Jace, life 38')).toBeTruthy();
    expect(screen.getByText('Not saved yet')).toBeTruthy();
    await user.press(screen.getByLabelText('Marco (guest): +1 poison'));
    await user.press(screen.getByLabelText('Marco (guest): +1 commander damage from Jace'));
    expect(screen.getByLabelText('Marco (guest), life 39')).toBeTruthy();
    await user.press(screen.getByTestId('game-undo'));
    expect(screen.getByLabelText('Marco (guest), life 40')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('Saved')).toBeTruthy(), { timeout: 3000 });
    const batches = sent(`POST ${BASE}/games/game-1/adjustments`);
    expect(batches).toHaveLength(1);
    expect(batches[0]?.body).toMatchObject({
      changes: [
        { sideId: 'side-a', kind: 'life', delta: -2 },
        { sideId: 'side-b', kind: 'poison', delta: 1 },
      ],
    });
    expect(screen.getByLabelText('Jace, life 38')).toBeTruthy();
    expect(screen.getByText('Poison 1')).toBeTruthy();
    expect(screen.getByText('Commander Jace: 0')).toBeTruthy();
  });

  it('keeps changes offline and retries with the same operation', async () => {
    const api = serve();
    api.setOnline(false);
    const user = userEvent.setup();
    await renderScreen(<GameScreen sessionId="session-1" gameId="game-1" />);
    await user.press(await screen.findByLabelText('Jace: −1 life'));
    expect(await screen.findByTestId('game-unsaved', {}, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByLabelText('Jace, life 39')).toBeTruthy();
    api.setOnline(true);
    await user.press(screen.getByTestId('game-retry'));
    await waitFor(() => expect(screen.getByText('Saved')).toBeTruthy());
    const ops = sent(`POST ${BASE}/games/game-1/adjustments`).map(
      (c) => (c.body as { operationId: string }).operationId,
    );
    expect(ops).toHaveLength(2);
    expect(ops[1]).toBe(ops[0]);
    expect(screen.getByLabelText('Jace, life 39')).toBeTruthy();
  });

  it('suggests a possible loss without deciding it', async () => {
    serve(
      game({
        sides: game().sides.map((s, i) => (i === 1 ? { ...s, life: 1 } : s)),
      }),
    );
    const user = userEvent.setup();
    await renderScreen(<GameScreen sessionId="session-1" gameId="game-1" />);
    await user.press(await screen.findByLabelText('Marco (guest): −1 life'));
    expect(screen.getByText('This side may have lost')).toBeTruthy();
    expect(screen.getByTestId('side-1-lost')).toBeTruthy();
  });

  it('ends the game with a winner, then reopens it', async () => {
    serve();
    const user = userEvent.setup();
    await renderScreen(<GameScreen sessionId="session-1" gameId="game-1" />);
    await user.press(await screen.findByLabelText('Jace: +1 life'));
    await user.press(screen.getByTestId('game-end'));
    await user.press(screen.getByTestId('end-winner-side-b'));
    await user.press(screen.getByTestId('end-save'));
    expect(await screen.findByText('Result saved.')).toBeTruthy();
    // Pending changes were sent before the result, with the new version.
    const keys = calls.map((c) => c.key).filter((k) => !k.startsWith('GET'));
    expect(keys).toEqual([`POST ${BASE}/games/game-1/adjustments`, `PATCH ${BASE}/games/game-1`]);
    expect(sent(`PATCH ${BASE}/games/game-1`)[0]?.body).toEqual({
      action: 'finish',
      winnerSideId: 'side-b',
      expectedVersion: 2,
    });
    expect(screen.getByText('Place 1')).toBeTruthy();
    expect(screen.getByText('This game is over.')).toBeTruthy();
    expect(screen.queryByLabelText('Jace: +1 life')).toBeNull();
    await user.press(screen.getByTestId('game-reopen'));
    expect(await screen.findByLabelText('Jace: +1 life')).toBeTruthy();
  });

  it('records placements, a draw or a void game', async () => {
    serve();
    const user = userEvent.setup();
    await renderScreen(<GameScreen sessionId="session-1" gameId="game-1" />);
    await user.press(await screen.findByTestId('game-end'));
    await user.press(screen.getByTestId('end-mode-placements'));
    await user.press(screen.getByTestId('end-place-1-decrease'));
    await user.press(screen.getByTestId('end-save'));
    await screen.findByText('Result saved.');
    expect(sent(`PATCH ${BASE}/games/game-1`)[0]?.body).toEqual({
      action: 'finish',
      placements: [
        { sideId: 'side-a', placement: 1 },
        { sideId: 'side-b', placement: 1 },
      ],
      expectedVersion: 1,
    });
    await user.press(screen.getByTestId('game-reopen'));
    await user.press(await screen.findByTestId('game-end'));
    await user.press(screen.getByTestId('end-mode-void'));
    expect(
      screen.getByText('A void game stays in the list and does not count in the summary.'),
    ).toBeTruthy();
    await user.press(screen.getByTestId('end-save'));
    await waitFor(() => expect(sent(`PATCH ${BASE}/games/game-1`)).toHaveLength(3));
    expect(sent(`PATCH ${BASE}/games/game-1`)[2]?.body).toMatchObject({ action: 'void' });
  });

  it('explains a stale result and a refused batch', async () => {
    serve();
    routes[`PATCH ${BASE}/games/game-1`] = () => ({ status: 409, body: { code: 'CONFLICT' } });
    const user = userEvent.setup();
    await renderScreen(<GameScreen sessionId="session-1" gameId="game-1" />);
    await user.press(await screen.findByTestId('game-end'));
    await user.press(screen.getByTestId('end-mode-draw'));
    await user.press(screen.getByTestId('end-save'));
    expect(
      await screen.findByText('Someone else changed this game. Check it and try again.'),
    ).toBeTruthy();
    routes[`POST ${BASE}/games/game-1/adjustments`] = () => ({
      status: 409,
      body: { code: 'GAME_FINISHED' },
    });
    await user.press(screen.getByLabelText('Jace: −1 life'));
    expect(
      await screen.findByText(
        'This game is over. Reopen it to change the score.',
        {},
        { timeout: 3000 },
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText('Jace, life 40')).toBeTruthy();
  });

  it('shows a load error for a missing game', async () => {
    routes[`GET ${BASE}/games`] = () => ({ status: 200, body: board() });
    await renderScreen(<GameScreen sessionId="session-1" gameId="game-1" />);
    expect(await screen.findByText('Something went wrong. Try again.')).toBeTruthy();
  });
});

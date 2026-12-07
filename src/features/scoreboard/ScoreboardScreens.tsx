import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import type { TFunction } from 'i18next';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { uuidV7, type Session } from '@/api/hosting-api';
import { ApiError } from '@/api/http-client';
import {
  createScoreboardApi,
  type Game,
  type GameMember,
  type GameSide,
  type Scoreboard,
} from '@/api/scoreboard-api';
import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/components/Button';
import { Choice, Stepper } from '@/components/Choice';
import { Checkbox, TextField } from '@/components/FormControls';
import {
  Badge,
  Body,
  Card,
  EmptyState,
  ListRow,
  Loading,
  Notice,
  Screen,
  ScreenTitle,
  SectionTitle,
  type Tone,
} from '@/components/ui';
import { apiBaseUrl } from '@/config/env';
import { MIN_TOUCH_TARGET, radius, spacing, typography, useColors } from '@/theme/tokens';
import { AdjustmentQueue } from './adjustment-queue';
import { mayHaveLost, type Step } from './score-batch';

export const scoreboardKeys = {
  board: (sessionId: string) => ['scoreboard', sessionId] as const,
  game: (sessionId: string, gameId: string) => ['scoreboard', sessionId, 'game', gameId] as const,
};

function useScoreboardApi() {
  const { client } = useAuth();
  const api = useMemo(() => createScoreboardApi(apiBaseUrl), []);
  return { api, authorized: client.authorized.bind(client), client };
}

const KNOWN = [
  'SCOREBOARD_CLOSED',
  'GAME_LIMIT_REACHED',
  'GUEST_LIMIT_REACHED',
  'GUEST_IN_USE',
  'MEMBER_NOT_ELIGIBLE',
  'DUPLICATE_MEMBER',
  'GAME_FINISHED',
  'CONFLICT',
  'CONTENT_NOT_ALLOWED',
  'VALIDATION_FAILED',
] as const;

/** Localized, actionable message for a scoreboard request failure. */
export function scoreboardErrorMessage(error: unknown, t: TFunction): string {
  if (!(error instanceof ApiError)) return t('scoreboard.errors.failed');
  if (error.kind === 'network' || error.kind === 'timeout') return t('scoreboard.errors.network');
  if (error.code === 'RATE_LIMITED')
    return t('scoreboard.errors.RATE_LIMITED', { seconds: error.retryAfterSeconds ?? 60 });
  const code = KNOWN.find((c) => c === error.code);
  return code ? t(`scoreboard.errors.${code}`) : t('scoreboard.errors.failed');
}

export function memberName(member: GameMember, t: TFunction): string {
  if (member.kind === 'deleted' || !member.displayName) return t('scoreboard.deletedPlayer');
  return member.kind === 'guest'
    ? t('scoreboard.guest', { name: member.displayName })
    : member.displayName;
}

export function sideName(side: GameSide, t: TFunction): string {
  return side.label ?? side.members.map((m) => memberName(m, t)).join(' & ');
}

const STATUS_TONE: Record<Game['status'], Tone> = {
  in_progress: 'primary',
  finished: 'success',
  void: 'neutral',
};
const STATUS_ICON = {
  in_progress: 'timer-sand',
  finished: 'trophy-outline',
  void: 'cancel',
} as const;

function gameSubtitle(game: Game, t: TFunction): string {
  const status = t(`scoreboard.status.${game.status}`);
  if (game.status !== 'finished') return status;
  const winners = game.sides.filter((s) => s.placement === 1);
  if (winners.length === game.sides.length && winners.length > 1)
    return `${status} · ${t('scoreboard.draw')}`;
  return `${status} · ${t('scoreboard.winner', {
    names: winners.map((s) => sideName(s, t)).join(', '),
  })}`;
}

// ---------------------------------------------------------------- list

/** Session detail section: summary, games and "New game". */
export function GamesSection({ sessionId }: { sessionId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { api, authorized } = useScoreboardApi();
  const board = useQuery({
    queryKey: scoreboardKeys.board(sessionId),
    queryFn: () => authorized((token) => api.scoreboard(token, sessionId)),
  });
  const data = board.data;
  return (
    <Card testID="games-section">
      <SectionTitle icon="scoreboard-outline">{t('scoreboard.title')}</SectionTitle>
      {board.isPending ? <Loading /> : null}
      {board.error ? (
        <>
          <Notice message={scoreboardErrorMessage(board.error, t)} />
          <Button
            variant="ghost"
            icon="refresh"
            label={t('actions.retry')}
            onPress={() => board.refetch()}
          />
        </>
      ) : null}
      {data ? (
        <>
          {data.summary.length > 0 ? (
            <View testID="games-summary" style={styles.list}>
              <Body strong>{t('scoreboard.summary.title')}</Body>
              {data.summary.map((row) => (
                <Body key={`${row.userId ?? ''}${row.guestId ?? ''}${row.displayName ?? ''}`}>
                  {`${
                    row.displayName
                      ? row.guestId
                        ? t('scoreboard.guest', { name: row.displayName })
                        : row.displayName
                      : t('scoreboard.deletedPlayer')
                  } — ${t('scoreboard.summary.row', {
                    wins: row.wins,
                    played: row.played,
                    average: row.averagePlacement,
                  })}`}
                </Body>
              ))}
            </View>
          ) : null}
          {data.games.length === 0 ? (
            <EmptyState icon="cards-playing-outline" message={t('scoreboard.empty')} />
          ) : (
            [...data.games]
              .reverse()
              .map((game) => (
                <ListRow
                  key={game.id}
                  testID={`game-row-${game.number}`}
                  href={`/sessions/${sessionId}/games/${game.id}`}
                  icon={STATUS_ICON[game.status]}
                  tone={STATUS_TONE[game.status]}
                  title={t('scoreboard.game', { number: game.number })}
                  subtitle={gameSubtitle(game, t)}
                />
              ))
          )}
          {data.canChange ? (
            <Button
              testID="games-new"
              icon="plus"
              label={t('scoreboard.newGame')}
              onPress={() => router.push(`/sessions/${sessionId}/games/new`)}
            />
          ) : (
            <Notice tone="neutral" message={t('scoreboard.readOnly')} />
          )}
        </>
      ) : null}
    </Card>
  );
}

// ------------------------------------------------------------ new game

type PersonKey = `u:${string}` | `g:${string}`;

function defaultPeople(board: Scoreboard, userId: string | null, session?: Session): PersonKey[] {
  const keys: PersonKey[] = [];
  const host = board.players.find((p) => p.isHost);
  if (host && session?.hostParticipates) keys.push(`u:${host.userId}`);
  if (userId && board.players.some((p) => p.userId === userId) && !keys.includes(`u:${userId}`))
    keys.push(`u:${userId}`);
  return keys;
}

/** Sides from the chosen people: one each, or consecutive pairs. */
export function buildSides(people: readonly PersonKey[], teams: boolean) {
  const member = (key: PersonKey) =>
    key.startsWith('u:') ? { userId: key.slice(2) } : { guestId: key.slice(2) };
  if (!teams) return people.map((key) => ({ members: [member(key)] }));
  const sides: { members: ReturnType<typeof member>[] }[] = [];
  for (let i = 0; i < people.length; i += 2)
    sides.push({ members: people.slice(i, i + 2).map(member) });
  return sides;
}

const LIFE_PRESETS = [20, 25, 30, 40] as const;

export function NewGameScreen({ sessionId }: { sessionId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { api, authorized, client } = useScoreboardApi();
  const board = useQuery({
    queryKey: scoreboardKeys.board(sessionId),
    queryFn: () => authorized((token) => api.scoreboard(token, sessionId)),
  });
  const session = queryClient.getQueryData<Session>(['session', sessionId]);
  const state = client.getState();
  const userId = state.status === 'signed-in' ? state.userId : null;
  const [chosen, setChosen] = useState<PersonKey[] | null>(null);
  const [teams, setTeams] = useState<boolean | null>(null);
  const [life, setLife] = useState<number | null>(null);
  const [commander, setCommander] = useState<boolean | null>(null);
  const [guestName, setGuestName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const creationKey = useRef<string | null>(null);

  const addGuest = useMutation({
    mutationFn: (name: string) => authorized((token) => api.addGuest(token, sessionId, name)),
    onMutate: () => setError(null),
    onSuccess: async (guest) => {
      setGuestName('');
      setChosen((current) => [...(current ?? people), `g:${guest.id}`]);
      await board.refetch();
    },
    onError: (e) => setError(scoreboardErrorMessage(e, t)),
  });
  const removeGuest = useMutation({
    mutationFn: (guestId: string) =>
      authorized((token) => api.deleteGuest(token, sessionId, guestId)),
    onMutate: () => setError(null),
    onSuccess: async (_, guestId) => {
      setChosen((current) => (current ?? people).filter((k) => k !== `g:${guestId}`));
      await board.refetch();
    },
    onError: (e) => setError(scoreboardErrorMessage(e, t)),
  });
  const start = useMutation({
    mutationFn: (input: Parameters<typeof api.createGame>[3]) => {
      creationKey.current ??= uuidV7();
      const key = creationKey.current;
      return authorized((token) => api.createGame(token, sessionId, key, input));
    },
    onMutate: () => setError(null),
    onSuccess: async (game) => {
      creationKey.current = null;
      queryClient.setQueryData(scoreboardKeys.game(sessionId, game.id), game);
      await queryClient.invalidateQueries({ queryKey: scoreboardKeys.board(sessionId) });
      router.replace(`/sessions/${sessionId}/games/${game.id}`);
    },
    onError: (e) => setError(scoreboardErrorMessage(e, t)),
  });

  if (!board.data)
    return (
      <Screen testID="new-game-screen" back>
        {board.isPending ? (
          <Loading />
        ) : (
          <>
            <Notice message={scoreboardErrorMessage(board.error, t)} />
            <Button icon="refresh" label={t('actions.retry')} onPress={() => board.refetch()} />
          </>
        )}
      </Screen>
    );

  const data = board.data;
  const people = chosen ?? defaultPeople(data, userId, session);
  const known = new Set<string>([
    ...data.players.map((p) => `u:${p.userId}`),
    ...data.guests.map((g) => `g:${g.id}`),
  ]);
  const selected = people.filter((k) => known.has(k));
  const toggle = (key: PersonKey, on: boolean) =>
    setChosen(on ? [...people.filter((k) => k !== key), key] : people.filter((k) => k !== key));
  const inTeams = teams ?? data.defaults.teamSize === 2;
  const startingLife = life ?? data.defaults.startingLife;
  const sides = buildSides(selected, inTeams);
  const nameOf = (key: PersonKey) => {
    if (key.startsWith('u:'))
      return data.players.find((p) => p.userId === key.slice(2))?.displayName ?? '—';
    const guest = data.guests.find((g) => g.id === key.slice(2));
    return t('scoreboard.guest', { name: guest?.displayName ?? '—' });
  };
  const lifeOptions = [...new Set([...LIFE_PRESETS, data.defaults.startingLife])].sort(
    (a, b) => a - b,
  );

  const footer = (
    <Button
      testID="new-game-start"
      icon="play"
      label={t('scoreboard.setup.start')}
      busy={start.isPending}
      disabled={selected.length === 0 || !data.canChange}
      onPress={() =>
        start.mutate({
          sides,
          startingLife,
          commanderDamage: commander ?? data.defaults.commanderDamage,
        })
      }
    />
  );

  return (
    <Screen testID="new-game-screen" back footer={footer}>
      <ScreenTitle title={t('scoreboard.setup.title')} />
      <Card>
        <SectionTitle icon="account-group-outline">{t('scoreboard.setup.people')}</SectionTitle>
        {data.players.map((p) => {
          const key: PersonKey = `u:${p.userId}`;
          const name = p.displayName ?? '—';
          return (
            <Checkbox
              key={key}
              testID={`new-game-player-${p.userId}`}
              label={p.isHost ? t('scoreboard.setup.host', { name }) : name}
              checked={selected.includes(key)}
              onChange={(on) => toggle(key, on)}
            />
          );
        })}
        {data.guests.map((g) => {
          const key: PersonKey = `g:${g.id}`;
          return (
            <View key={key} style={styles.row}>
              <View style={styles.flex}>
                <Checkbox
                  testID={`new-game-guest-${g.id}`}
                  label={t('scoreboard.guest', { name: g.displayName })}
                  checked={selected.includes(key)}
                  onChange={(on) => toggle(key, on)}
                />
              </View>
              {g.inUse ? null : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('scoreboard.setup.removeGuest', { name: g.displayName })}
                  onPress={() => removeGuest.mutate(g.id)}
                  style={styles.iconButton}
                >
                  <MaterialCommunityIcons name="close" size={20} />
                </Pressable>
              )}
            </View>
          );
        })}
        <TextField
          testID="new-game-guest-name"
          label={t('scoreboard.setup.guestName')}
          hint={t('scoreboard.setup.guestHint')}
          value={guestName}
          onChangeText={setGuestName}
          maxLength={40}
        />
        <Button
          testID="new-game-add-guest"
          variant="secondary"
          icon="account-plus-outline"
          label={t('scoreboard.setup.saveGuest')}
          busy={addGuest.isPending}
          disabled={guestName.trim().length < 2}
          onPress={() => addGuest.mutate(guestName.trim())}
        />
      </Card>
      <Card>
        <Choice
          testID="new-game-sides"
          label={t('scoreboard.setup.sides')}
          value={inTeams ? 'teams' : 'each'}
          onChange={(v) => setTeams(v === 'teams')}
          options={[
            { value: 'each', label: t('scoreboard.setup.oneEach') },
            { value: 'teams', label: t('scoreboard.setup.teams') },
          ]}
        />
        {sides.length === 0 ? (
          <Body muted>{t('scoreboard.setup.needPeople')}</Body>
        ) : (
          selected.length > 0 &&
          (inTeams ? buildTeams(selected) : selected.map((k) => [k])).map((team, index) => (
            <Body key={team.join()} muted>
              {t('scoreboard.setup.side', {
                number: index + 1,
                names: team.map(nameOf).join(' & '),
              })}
            </Body>
          ))
        )}
        <Choice
          testID="new-game-life"
          segmented
          label={t('scoreboard.setup.startingLife')}
          value={String(startingLife)}
          onChange={(v) => setLife(Number(v))}
          options={lifeOptions.map((v) => ({ value: String(v), label: String(v) }))}
        />
        <Checkbox
          testID="new-game-commander"
          label={t('scoreboard.setup.commander')}
          checked={commander ?? data.defaults.commanderDamage}
          onChange={setCommander}
        />
      </Card>
      <Notice message={error} />
    </Screen>
  );
}

const buildTeams = (people: readonly PersonKey[]) => {
  const teams: PersonKey[][] = [];
  for (let i = 0; i < people.length; i += 2) teams.push(people.slice(i, i + 2));
  return teams;
};

// ---------------------------------------------------------- scoreboard

export function GameScreen({ sessionId, gameId }: { sessionId: string; gameId: string }) {
  const { t } = useTranslation();
  const { api, authorized } = useScoreboardApi();
  const game = useQuery({
    queryKey: scoreboardKeys.game(sessionId, gameId),
    queryFn: () => authorized((token) => api.game(token, sessionId, gameId)),
  });
  const board = useQuery({
    queryKey: scoreboardKeys.board(sessionId),
    queryFn: () => authorized((token) => api.scoreboard(token, sessionId)),
  });
  if (!game.data)
    return (
      <Screen testID="game-screen" back>
        {game.isPending ? (
          <Loading />
        ) : (
          <>
            <Notice message={scoreboardErrorMessage(game.error, t)} />
            <Button icon="refresh" label={t('actions.retry')} onPress={() => game.refetch()} />
          </>
        )}
      </Screen>
    );
  return (
    <GameBoard
      sessionId={sessionId}
      server={game.data}
      canChange={board.data?.canChange ?? true}
      refetch={async () => {
        await Promise.all([game.refetch(), board.refetch()]);
      }}
    />
  );
}

function GameBoard({
  sessionId,
  server,
  canChange,
  refetch,
}: {
  sessionId: string;
  server: Game;
  canChange: boolean;
  refetch: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const colors = useColors();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const { api, authorized } = useScoreboardApi();
  const gameKey = scoreboardKeys.game(sessionId, server.id);
  const [queue] = useState(
    () =>
      new AdjustmentQueue(server, {
        newId: () => uuidV7(),
        send: async (operationId, changes) => {
          const game = await authorized((token) =>
            api.adjust(token, sessionId, server.id, operationId, changes),
          );
          queryClient.setQueryData(gameKey, game);
          return game;
        },
        onRejected: () => void refetch(),
      }),
  );
  useEffect(() => queue.setServerGame(server), [queue, server]);
  useEffect(() => () => queue.dispose(), [queue]);
  const snap = useSyncExternalStore(queue.subscribe, queue.snapshot, queue.snapshot);
  const [ending, setEnding] = useState(false);
  const [notice, setNotice] = useState<{ tone: Tone; message: string } | null>(null);

  const update = useMutation({
    mutationFn: async (body: Omit<Parameters<typeof api.updateGame>[3], 'expectedVersion'>) => {
      await queue.flush();
      return authorized((token) =>
        api.updateGame(token, sessionId, server.id, {
          ...body,
          expectedVersion: queue.snapshot().game.version,
        }),
      );
    },
    onMutate: () => setNotice(null),
    onSuccess: async (game, body) => {
      queue.setServerGame(game);
      queryClient.setQueryData(gameKey, game);
      setEnding(false);
      if (body.action !== 'reopen')
        setNotice({ tone: 'success', message: t('scoreboard.end.saved') });
      await queryClient.invalidateQueries({ queryKey: scoreboardKeys.board(sessionId) });
    },
    onError: async (e) => {
      setNotice({ tone: 'danger', message: scoreboardErrorMessage(e, t) });
      await refetch();
    },
  });

  const game = snap.game;
  const live = game.status === 'in_progress' && canChange;
  const columns = width >= 1000 ? 4 : width >= 700 ? 3 : 2;
  const sources = game.sides.flatMap((side) => side.members.map((m) => ({ side, member: m })));
  const statusText = {
    saved: t('scoreboard.board.saved'),
    pending: t('scoreboard.board.pending'),
    sending: t('scoreboard.board.sending'),
    failed: t('scoreboard.board.failed'),
  }[snap.status];

  const footer = live ? (
    <Button
      testID="game-end"
      icon="flag-checkered"
      label={t('scoreboard.board.end')}
      onPress={() => setEnding((v) => !v)}
    />
  ) : game.status !== 'in_progress' && canChange ? (
    <Button
      testID="game-reopen"
      variant="secondary"
      icon="restore"
      label={t('scoreboard.board.reopen')}
      busy={update.isPending}
      onPress={() => update.mutate({ action: 'reopen' })}
    />
  ) : undefined;

  return (
    <Screen testID="game-screen" back footer={footer}>
      <ScreenTitle
        title={t('scoreboard.game', { number: game.number })}
        subtitle={gameSubtitle(game, t)}
      />
      <View style={styles.toolbar}>
        <Badge
          testID="game-sync"
          tone={
            snap.status === 'failed' ? 'warning' : snap.status === 'saved' ? 'success' : 'neutral'
          }
          icon={snap.status === 'saved' ? 'cloud-check-outline' : 'cloud-upload-outline'}
          label={snap.status === 'failed' ? t('scoreboard.board.pending') : statusText}
        />
        <View style={styles.flex} />
        {snap.canUndo ? (
          <Button
            testID="game-undo"
            variant="ghost"
            icon="undo"
            label={t('scoreboard.board.undo')}
            onPress={() => queue.undo()}
          />
        ) : null}
        <Button
          testID="game-refresh"
          variant="ghost"
          icon="refresh"
          label={t('scoreboard.board.refresh')}
          onPress={async () => {
            await queue.flush();
            await refetch();
          }}
        />
      </View>
      {snap.status === 'failed' ? (
        <>
          <Notice tone="warning" testID="game-unsaved" message={t('scoreboard.board.failed')} />
          <Button
            testID="game-retry"
            variant="secondary"
            icon="refresh"
            label={t('scoreboard.board.retry')}
            onPress={() => queue.retry()}
          />
        </>
      ) : null}
      {snap.rejected ? <Notice message={scoreboardErrorMessage(snap.rejected, t)} /> : null}
      {game.status !== 'in_progress' ? (
        <Notice tone="neutral" message={t('scoreboard.board.over')} />
      ) : null}
      {!canChange ? <Notice tone="neutral" message={t('scoreboard.readOnly')} /> : null}
      {notice ? <Notice tone={notice.tone} testID="game-notice" message={notice.message} /> : null}

      <View style={styles.grid}>
        {game.sides.map((side, index) => (
          <SideTile
            key={side.id}
            index={index}
            side={side}
            width={`${100 / columns - 2}%`}
            live={live}
            commander={game.commanderDamage}
            sources={sources.filter((s) => s.side.id !== side.id)}
            onStep={(step) => queue.add(step)}
          />
        ))}
      </View>
      {ending && live ? (
        <EndGamePanel game={game} busy={update.isPending} onSave={(body) => update.mutate(body)} />
      ) : null}
      <Body muted color={colors.textMuted}>
        {t('scoreboard.board.tip')}
      </Body>
    </Screen>
  );
}

function SideTile({
  side,
  index,
  width,
  live,
  commander,
  sources,
  onStep,
}: {
  side: GameSide;
  index: number;
  width: `${number}%`;
  live: boolean;
  commander: boolean;
  sources: { side: GameSide; member: GameMember }[];
  onStep: (step: Step) => void;
}) {
  const { t } = useTranslation();
  const colors = useColors();
  const name = sideName(side, t);
  const lost = mayHaveLost(side);
  const life = (delta: number) => onStep([{ sideId: side.id, kind: 'life', delta }]);
  return (
    <View
      testID={`side-${index}`}
      style={[
        styles.tile,
        {
          width,
          backgroundColor: colors.surface,
          borderColor: lost ? colors.warning : colors.border,
        },
      ]}
    >
      <Text style={[typography.label, { color: colors.text }]} numberOfLines={2}>
        {name}
      </Text>
      <Text
        testID={`side-${index}-life`}
        accessibilityLabel={t('scoreboard.board.life', { name, life: side.life })}
        style={[styles.life, { color: colors.text }]}
      >
        {side.life}
      </Text>
      {live ? (
        <View style={styles.row}>
          <Counter
            testID={`side-${index}-minus`}
            symbol="−1"
            label={t('scoreboard.board.lifeChange', { name, amount: '−1' })}
            hint={t('scoreboard.board.lifeChange', { name, amount: '−5' })}
            onPress={() => life(-1)}
            onLongPress={() => life(-5)}
          />
          <Counter
            testID={`side-${index}-plus`}
            symbol="+1"
            label={t('scoreboard.board.lifeChange', { name, amount: '+1' })}
            hint={t('scoreboard.board.lifeChange', { name, amount: '+5' })}
            onPress={() => life(1)}
            onLongPress={() => life(5)}
          />
        </View>
      ) : null}
      <SmallCounter
        testID={`side-${index}-poison`}
        text={t('scoreboard.board.poison', { value: side.poison })}
        live={live}
        minusLabel={t('scoreboard.board.poisonChange', { name, amount: '−1' })}
        plusLabel={t('scoreboard.board.poisonChange', { name, amount: '+1' })}
        onChange={(delta) => onStep([{ sideId: side.id, kind: 'poison', delta }])}
      />
      {commander
        ? sources.map(({ member }) => {
            const source = memberName(member, t);
            const amount =
              side.commanderDamage.find((d) => d.sourceMemberId === member.id)?.amount ?? 0;
            // Commander damage is also life loss: one undoable step for both.
            const change = (delta: number) =>
              onStep([
                { sideId: side.id, kind: 'commander', sourceMemberId: member.id, delta },
                { sideId: side.id, kind: 'life', delta: -delta },
              ]);
            return (
              <SmallCounter
                key={member.id}
                testID={`side-${index}-commander-${member.id}`}
                text={t('scoreboard.board.commander', { source, value: amount })}
                live={live}
                minusLabel={t('scoreboard.board.commanderChange', { name, source, amount: '−1' })}
                plusLabel={t('scoreboard.board.commanderChange', { name, source, amount: '+1' })}
                onChange={change}
              />
            );
          })
        : null}
      {lost ? (
        <View style={styles.row} testID={`side-${index}-lost`}>
          <MaterialCommunityIcons name="skull-outline" size={18} color={colors.warning} />
          <Text style={[typography.caption, styles.flex, { color: colors.text }]}>
            {t('scoreboard.board.mayHaveLost')}
          </Text>
        </View>
      ) : null}
      {side.placement !== null ? (
        <Badge
          tone={side.placement === 1 ? 'success' : 'neutral'}
          icon={side.placement === 1 ? 'trophy' : undefined}
          label={t('scoreboard.board.place', { placement: side.placement })}
        />
      ) : null}
    </View>
  );
}

function Counter({
  symbol,
  label,
  hint,
  onPress,
  onLongPress,
  testID,
}: {
  symbol: string;
  label: string;
  hint: string;
  onPress: () => void;
  onLongPress: () => void;
  testID: string;
}) {
  const colors = useColors();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.counter,
        { backgroundColor: pressed ? colors.border : colors.primarySoft },
      ]}
    >
      <Text style={[styles.counterText, { color: colors.onPrimarySoft }]}>{symbol}</Text>
    </Pressable>
  );
}

function SmallCounter({
  text,
  live,
  minusLabel,
  plusLabel,
  onChange,
  testID,
}: {
  text: string;
  live: boolean;
  minusLabel: string;
  plusLabel: string;
  onChange: (delta: number) => void;
  testID: string;
}) {
  const colors = useColors();
  const button = (delta: number, label: string, icon: 'minus' | 'plus') => (
    <Pressable
      testID={`${testID}-${icon}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => onChange(delta)}
      style={({ pressed }) => [
        styles.iconButton,
        { backgroundColor: pressed ? colors.border : colors.surfaceMuted },
      ]}
    >
      <MaterialCommunityIcons name={icon} size={18} color={colors.text} />
    </Pressable>
  );
  return (
    <View style={styles.row}>
      {live ? button(-1, minusLabel, 'minus') : null}
      <Text testID={testID} style={[typography.caption, styles.flex, { color: colors.textMuted }]}>
        {text}
      </Text>
      {live ? button(1, plusLabel, 'plus') : null}
    </View>
  );
}

type EndMode = 'winner' | 'placements' | 'draw' | 'void';

function EndGamePanel({
  game,
  busy,
  onSave,
}: {
  game: Game;
  busy: boolean;
  onSave: (
    body:
      | {
          action: 'finish';
          winnerSideId?: string;
          placements?: { sideId: string; placement: number }[];
        }
      | { action: 'draw' | 'void' },
  ) => void;
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<EndMode>('winner');
  const [winner, setWinner] = useState(game.sides[0]?.id ?? '');
  const [places, setPlaces] = useState<Record<string, number>>({});
  const placeOf = (sideId: string, index: number) => places[sideId] ?? index + 1;
  const save = () => {
    if (mode === 'winner') onSave({ action: 'finish', winnerSideId: winner });
    else if (mode === 'placements')
      onSave({
        action: 'finish',
        placements: game.sides.map((s, i) => ({ sideId: s.id, placement: placeOf(s.id, i) })),
      });
    else onSave({ action: mode });
  };
  return (
    <Card testID="end-game">
      <SectionTitle icon="flag-checkered">{t('scoreboard.end.title')}</SectionTitle>
      <Choice
        testID="end-mode"
        label={t('scoreboard.end.title')}
        value={mode}
        onChange={setMode}
        options={[
          { value: 'winner', label: t('scoreboard.end.winner') },
          { value: 'placements', label: t('scoreboard.end.placements') },
          { value: 'draw', label: t('scoreboard.end.draw') },
          { value: 'void', label: t('scoreboard.end.void') },
        ]}
      />
      {mode === 'winner' ? (
        <Choice
          testID="end-winner"
          label={t('scoreboard.end.winner')}
          value={winner}
          onChange={setWinner}
          options={game.sides.map((s) => ({ value: s.id, label: sideName(s, t) }))}
        />
      ) : null}
      {mode === 'placements'
        ? game.sides.map((s, i) => (
            <Stepper
              key={s.id}
              testID={`end-place-${i}`}
              label={t('scoreboard.end.placeOf', { name: sideName(s, t) })}
              value={placeOf(s.id, i)}
              min={1}
              max={game.sides.length}
              onChange={(v) => setPlaces((p) => ({ ...p, [s.id]: v }))}
            />
          ))
        : null}
      {mode === 'void' ? <Body muted>{t('scoreboard.end.voidNote')}</Body> : null}
      <Button
        testID="end-save"
        icon="check"
        label={t('scoreboard.end.save')}
        busy={busy}
        onPress={save}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  toolbar: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    justifyContent: 'space-between',
  },
  tile: {
    minWidth: 150,
    flexGrow: 1,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 2,
    gap: spacing.sm,
  },
  life: { fontSize: 56, fontWeight: '800', lineHeight: 64, textAlign: 'center' },
  counter: {
    flex: 1,
    minHeight: 56,
    minWidth: MIN_TOUCH_TARGET,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  counterText: { fontSize: 22, fontWeight: '700' },
  iconButton: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

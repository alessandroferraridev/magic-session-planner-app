import { ApiError } from '@/api/http-client';
import type { AdjustmentChange, Game } from '@/api/scoreboard-api';
import { AdjustmentQueue } from '@/features/scoreboard/adjustment-queue';
import {
  MAX_CHANGES,
  applyChanges,
  mayHaveLost,
  toBatches,
} from '@/features/scoreboard/score-batch';

const member = (id: string, name: string) => ({
  id,
  kind: 'user' as const,
  userId: `u-${id}`,
  guestId: null,
  displayName: name,
});

function game(patch: Partial<Game> = {}): Game {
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
        id: 'a',
        position: 0,
        label: null,
        life: 40,
        poison: 0,
        placement: null,
        members: [member('ma', 'Jace')],
        commanderDamage: [],
      },
      {
        id: 'b',
        position: 1,
        label: null,
        life: 40,
        poison: 0,
        placement: null,
        members: [member('mb', 'Liliana')],
        commanderDamage: [],
      },
    ],
    ...patch,
  };
}

const life = (sideId: string, delta: number): AdjustmentChange => ({
  sideId,
  kind: 'life',
  delta,
});

describe('batches', () => {
  it('merges steps per counter and drops changes that cancel out', () => {
    expect(toBatches([[life('a', -1)], [life('a', -1)], [life('b', 2)], [life('b', -2)]])).toEqual([
      [life('a', -2)],
    ]);
  });

  it('keeps commander sources apart and splits large deltas and long batches', () => {
    const cmd = (source: string, delta: number): AdjustmentChange => ({
      sideId: 'a',
      kind: 'commander',
      sourceMemberId: source,
      delta,
    });
    expect(toBatches([[cmd('x', 1)], [cmd('y', 2)], [cmd('x', 1)]])).toEqual([
      [cmd('x', 2), cmd('y', 2)],
    ]);
    expect(toBatches([[life('a', 1500)]])).toEqual([[life('a', 999), life('a', 501)]]);
    const many = Array.from({ length: 25 }, (_, i) => [life(`s${i}`, 1)]);
    const batches = toBatches(many);
    expect(batches.map((b) => b.length)).toEqual([MAX_CHANGES, 5]);
  });

  it('applies changes within the ranges, like the server', () => {
    const next = applyChanges(game(), [
      life('a', -50),
      { sideId: 'a', kind: 'poison', delta: -3 },
      { sideId: 'b', kind: 'poison', delta: 120 },
      { sideId: 'b', kind: 'commander', sourceMemberId: 'ma', delta: 21 },
      { sideId: 'b', kind: 'commander', sourceMemberId: 'ma', delta: 1 },
      { sideId: 'b', kind: 'commander', delta: 1 },
      life('zzz', 1),
    ]);
    expect(next.sides[0]).toMatchObject({ life: -10, poison: 0 });
    expect(next.sides[1]).toMatchObject({
      poison: 99,
      commanderDamage: [{ sourceMemberId: 'ma', amount: 22 }],
    });
    expect(applyChanges(game(), [life('a', 99999)]).sides[0]?.life).toBe(9999);
  });

  it('suggests a possible loss at 0 life, 10 poison or 21 from one commander', () => {
    const [a] = game().sides;
    if (!a) throw new Error();
    expect(mayHaveLost(a)).toBe(false);
    expect(mayHaveLost({ ...a, life: 0 })).toBe(true);
    expect(mayHaveLost({ ...a, poison: 10 })).toBe(true);
    expect(mayHaveLost({ ...a, commanderDamage: [{ sourceMemberId: 'mb', amount: 21 }] })).toBe(
      true,
    );
  });
});

describe('adjustment queue', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  function setup(send: (id: string, changes: AdjustmentChange[]) => Promise<Game>) {
    let n = 0;
    const onRejected = jest.fn();
    const sendMock = jest.fn(send);
    const queue = new AdjustmentQueue(game(), {
      send: sendMock,
      newId: () => `op-${++n}`,
      delayMs: 600,
      onRejected,
    });
    const listener = jest.fn();
    queue.subscribe(listener);
    return { queue, send: sendMock, onRejected, listener };
  }

  const server = (changes: AdjustmentChange[], version = 2) =>
    ({ ...applyChanges(game(), changes), version, adjusted: true }) as Game;

  it('shows changes at once and sends one batch after the pause', async () => {
    const { queue, send, listener } = setup(async (_, changes) => server(changes));
    queue.add([life('a', -1)]);
    queue.add([life('a', -1)]);
    expect(queue.snapshot()).toMatchObject({ status: 'pending', canUndo: true });
    expect(queue.snapshot().game.sides[0]?.life).toBe(38);
    expect(send).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(600);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith('op-1', [life('a', -2)]);
    expect(queue.snapshot()).toMatchObject({ status: 'saved', canUndo: false });
    expect(queue.snapshot().game).toMatchObject({ version: 2 });
    expect(queue.snapshot().game.sides[0]?.life).toBe(38);
    expect(listener).toHaveBeenCalled();
  });

  it('undoes unsent steps one at a time', async () => {
    const { queue, send } = setup(async (_, changes) => server(changes));
    queue.add([life('a', -1)]);
    queue.add([life('b', -3), { sideId: 'b', kind: 'commander', sourceMemberId: 'ma', delta: 3 }]);
    queue.undo();
    expect(queue.snapshot().game.sides[1]).toMatchObject({ life: 40, commanderDamage: [] });
    queue.undo();
    queue.undo();
    expect(queue.snapshot()).toMatchObject({ status: 'saved', canUndo: false });
    await jest.advanceTimersByTimeAsync(1000);
    expect(send).not.toHaveBeenCalled();
    queue.add([]);
    expect(queue.snapshot().status).toBe('saved');
  });

  it('keeps a failed batch with its operation ID and retries it once', async () => {
    let online = false;
    const { queue, send } = setup(async (_, changes) => {
      if (!online) throw new ApiError('network');
      return server(changes);
    });
    queue.add([life('a', -5)]);
    await jest.advanceTimersByTimeAsync(600);
    expect(queue.snapshot()).toMatchObject({ status: 'failed', canUndo: false });
    expect(queue.snapshot().game.sides[0]?.life).toBe(35);
    // More taps while offline wait for the failed batch.
    queue.add([life('b', -1)]);
    await jest.advanceTimersByTimeAsync(600);
    expect(send).toHaveBeenCalledTimes(1);
    online = true;
    queue.retry();
    await jest.advanceTimersByTimeAsync(0);
    expect(send.mock.calls.map((c) => c[0])).toEqual(['op-1', 'op-1', 'op-2']);
    expect(send.mock.calls[2]?.[1]).toEqual([life('b', -1)]);
    expect(queue.snapshot().status).toBe('saved');
    queue.retry();
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('drops refused changes and asks to reload', async () => {
    const refused = new ApiError('http', 409, 'GAME_FINISHED');
    const { queue, onRejected } = setup(async () => {
      throw refused;
    });
    queue.add([life('a', -1)]);
    await jest.advanceTimersByTimeAsync(600);
    expect(queue.snapshot()).toMatchObject({ status: 'saved', rejected: refused });
    expect(queue.snapshot().game.sides[0]?.life).toBe(40);
    expect(onRejected).toHaveBeenCalledWith(refused);
    queue.add([life('a', -1)]);
    expect(queue.snapshot().rejected).toBeNull();
  });

  it('treats server errors and throttling as retriable', async () => {
    for (const error of [
      new ApiError('http', 503),
      new ApiError('http', 429, 'RATE_LIMITED', 5),
      new Error('boom'),
    ]) {
      const { queue } = setup(async () => {
        throw error;
      });
      queue.add([life('a', -1)]);
      await jest.advanceTimersByTimeAsync(600);
      expect(queue.snapshot().status).toBe('failed');
    }
  });

  it('flushes on demand and sends pending steps when the screen closes', async () => {
    const { queue, send } = setup(async (_, changes) => server(changes));
    queue.add([life('a', -1)]);
    await queue.flush();
    expect(send).toHaveBeenCalledTimes(1);
    await queue.flush();
    expect(send).toHaveBeenCalledTimes(1);
    queue.add([life('b', -2)]);
    queue.dispose();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1]).toEqual(['op-2', [life('b', -2)]]);
    queue.setServerGame(game({ version: 9 }));
    expect(queue.snapshot().game.version).toBe(9);
  });

  it('sends follow-up steps after the batch in flight', async () => {
    let release: (g: Game) => void = () => undefined;
    const { queue, send } = setup(
      (_, changes) =>
        new Promise<Game>((resolve) => {
          release = () => resolve(server(changes));
        }),
    );
    queue.add([life('a', -1)]);
    await jest.advanceTimersByTimeAsync(600);
    expect(queue.snapshot().status).toBe('sending');
    queue.add([life('a', -1)]);
    await jest.advanceTimersByTimeAsync(600);
    expect(send).toHaveBeenCalledTimes(1);
    release(game());
    await jest.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(2);
  });
});

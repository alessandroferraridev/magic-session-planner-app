import type { AdjustmentChange, Game, GameSide } from '@/api/scoreboard-api';

/** Changes per request (API limit) and the pause before sending. */
export const MAX_CHANGES = 20;
export const SEND_DELAY_MS = 600;

const LIFE = { min: -999, max: 9999 };
const COUNTER = { min: 0, max: 99 };
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** One tap on the scoreboard: one or more changes undone together. */
export type Step = AdjustmentChange[];

const keyOf = (c: AdjustmentChange) => `${c.sideId}|${c.kind}|${c.sourceMemberId ?? ''}`;

/**
 * Merges steps into at most MAX_CHANGES net changes per batch, dropping the
 * ones that cancel out. Each delta stays within the API's ±999.
 */
export function toBatches(steps: readonly Step[]): AdjustmentChange[][] {
  const net = new Map<string, AdjustmentChange>();
  for (const change of steps.flat()) {
    const key = keyOf(change);
    const current = net.get(key);
    net.set(key, { ...change, delta: (current?.delta ?? 0) + change.delta });
  }
  const changes: AdjustmentChange[] = [];
  for (const change of net.values()) {
    let rest = change.delta;
    while (rest !== 0) {
      const part = clamp(rest, -999, 999);
      changes.push({ ...change, delta: part });
      rest -= part;
    }
  }
  const batches: AdjustmentChange[][] = [];
  for (let i = 0; i < changes.length; i += MAX_CHANGES)
    batches.push(changes.slice(i, i + MAX_CHANGES));
  return batches;
}

/** The game as the server would return it after these changes. */
export function applyChanges(game: Game, changes: readonly AdjustmentChange[]): Game {
  if (changes.length === 0) return game;
  const sides = game.sides.map((side) => ({
    ...side,
    commanderDamage: side.commanderDamage.map((d) => ({ ...d })),
  }));
  for (const change of changes) {
    const side = sides.find((s) => s.id === change.sideId);
    if (!side) continue;
    if (change.kind === 'life') side.life = clamp(side.life + change.delta, LIFE.min, LIFE.max);
    else if (change.kind === 'poison')
      side.poison = clamp(side.poison + change.delta, COUNTER.min, COUNTER.max);
    else if (change.sourceMemberId) {
      const entry = side.commanderDamage.find((d) => d.sourceMemberId === change.sourceMemberId);
      if (entry) entry.amount = clamp(entry.amount + change.delta, COUNTER.min, COUNTER.max);
      else
        side.commanderDamage.push({
          sourceMemberId: change.sourceMemberId,
          amount: clamp(change.delta, COUNTER.min, COUNTER.max),
        });
    }
  }
  return { ...game, sides };
}

/** "This side may have lost": 0 life, 10 poison or 21 from one commander. */
export function mayHaveLost(side: GameSide): boolean {
  return side.life <= 0 || side.poison >= 10 || side.commanderDamage.some((d) => d.amount >= 21);
}

export type SyncStatus = 'saved' | 'pending' | 'sending' | 'failed';

export interface QueueState {
  /** Steps not yet sent, newest last (undo pops from here). */
  steps: Step[];
  /** Batch being sent or that failed; resent with the same operation ID. */
  inflight: { operationId: string; changes: AdjustmentChange[] } | null;
  failed: boolean;
}

export const EMPTY_QUEUE: QueueState = { steps: [], inflight: null, failed: false };

export function statusOf(state: QueueState): SyncStatus {
  if (state.failed) return 'failed';
  if (state.inflight) return 'sending';
  return state.steps.length > 0 ? 'pending' : 'saved';
}

/** Changes shown on top of the last server state. */
export function unsavedChanges(state: QueueState): AdjustmentChange[] {
  return [...(state.inflight?.changes ?? []), ...state.steps.flat()];
}

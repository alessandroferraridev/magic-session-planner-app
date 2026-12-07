import { ApiError } from '@/api/http-client';
import type { AdjustmentChange, Game } from '@/api/scoreboard-api';
import {
  EMPTY_QUEUE,
  SEND_DELAY_MS,
  applyChanges,
  statusOf,
  toBatches,
  unsavedChanges,
  type QueueState,
  type Step,
  type SyncStatus,
} from './score-batch';

export interface QueueSnapshot {
  /** Server state with the unsaved changes applied on top. */
  game: Game;
  status: SyncStatus;
  canUndo: boolean;
  /** A rejected batch (not a connection problem); its changes were dropped. */
  rejected: unknown;
}

export interface QueueOptions {
  send: (operationId: string, changes: AdjustmentChange[]) => Promise<Game>;
  newId: () => string;
  delayMs?: number;
  /** Called after the server refused a batch, to reload the game. */
  onRejected?: (error: unknown) => void;
}

const retriable = (error: unknown) =>
  !(error instanceof ApiError) ||
  error.kind === 'network' ||
  error.kind === 'timeout' ||
  (error.kind === 'http' && (error.status ?? 0) >= 500) ||
  error.code === 'RATE_LIMITED';

/**
 * Scoreboard changes applied on screen at once and sent in batches after a
 * short pause. A batch keeps its operation ID until the server confirms it,
 * so a retry after a lost connection is never counted twice. Unsent steps
 * can be undone. Memory only: nothing survives leaving the screen.
 */
export class AdjustmentQueue {
  private server: Game;
  private state: QueueState = EMPTY_QUEUE;
  private rejected: unknown = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<() => void>();
  private snap: QueueSnapshot;
  private disposed = false;

  constructor(
    game: Game,
    private readonly options: QueueOptions,
  ) {
    this.server = game;
    this.snap = this.compute();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  snapshot = () => this.snap;

  private compute(): QueueSnapshot {
    return {
      game: applyChanges(this.server, unsavedChanges(this.state)),
      status: statusOf(this.state),
      canUndo: this.state.steps.length > 0,
      rejected: this.rejected,
    };
  }

  private update(state: Partial<QueueState>) {
    this.state = { ...this.state, ...state };
    this.snap = this.compute();
    for (const listener of this.listeners) listener();
  }

  /** A refreshed game from the server (open, refresh, finish). */
  setServerGame(game: Game) {
    this.server = game;
    this.update({});
  }

  add(step: Step) {
    if (step.length === 0) return;
    this.rejected = null;
    this.update({ steps: [...this.state.steps, step] });
    this.schedule();
  }

  undo() {
    if (this.state.steps.length === 0) return;
    this.update({ steps: this.state.steps.slice(0, -1) });
    if (this.state.steps.length === 0) this.clearTimer();
  }

  retry() {
    if (!this.state.failed) return;
    this.update({ failed: false });
    void this.sendInflight();
  }

  /** Sends what is pending now (leaving the screen, ending the game). */
  async flush(): Promise<void> {
    this.clearTimer();
    if (this.state.inflight) return;
    await this.sendNext();
  }

  /** Stops timers and sends pending steps without updating the screen. */
  dispose() {
    this.clearTimer();
    const pending = this.state.steps;
    this.disposed = true;
    if (this.state.inflight || pending.length === 0) return;
    for (const changes of toBatches(pending))
      void this.options.send(this.options.newId(), changes).catch(() => undefined);
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule() {
    this.clearTimer();
    if (this.state.inflight) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.sendNext();
    }, this.options.delayMs ?? SEND_DELAY_MS);
  }

  private async sendNext() {
    if (this.state.inflight || this.state.steps.length === 0) return;
    const [first = [], ...rest] = toBatches(this.state.steps);
    if (first.length === 0) {
      this.update({ steps: [] });
      return;
    }
    this.update({
      inflight: { operationId: this.options.newId(), changes: first },
      steps: rest.length > 0 ? [rest.flat()] : [],
    });
    await this.sendInflight();
  }

  private async sendInflight() {
    const inflight = this.state.inflight;
    if (!inflight) return;
    try {
      const game = await this.options.send(inflight.operationId, inflight.changes);
      if (this.disposed) return;
      this.server = game;
      this.update({ inflight: null, failed: false });
      if (this.state.steps.length > 0) void this.sendNext();
    } catch (error) {
      if (this.disposed) return;
      if (retriable(error)) {
        this.update({ failed: true });
        return;
      }
      // Refused (game finished, window closed…): drop the unsaved changes.
      this.rejected = error;
      this.update({ inflight: null, steps: [], failed: false });
      this.options.onRejected?.(error);
    }
  }
}

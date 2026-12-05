import {
  SEAT_COUNT,
  createGame,
  generateSeed,
  redactEvents,
  redactState,
  reduce,
  type GameAction,
  type GameError,
  type GameEvent,
  type GameState,
  type NewPlayer,
  type RedactedState,
} from '@jokers-table/engine';
import type { RoomOptions, RoomPhase } from './protocol';

export interface Session {
  readonly seat: number;
  readonly playerId: string;
  readonly name: string;
  ready: boolean;
  connected: boolean;
}

export type RoomFailure = { readonly ok: false; readonly error: { readonly code: string; readonly message: string } };

export type JoinResult = { readonly ok: true; readonly session: Session } | RoomFailure;

export type RoomStartResult =
  | { readonly ok: true; readonly state: GameState; readonly events: readonly GameEvent[] }
  | RoomFailure;

export type RoomActionResult =
  | { readonly ok: true; readonly applied: true; readonly state: GameState; readonly events: readonly GameEvent[]; readonly redacted: RedactedState }
  | { readonly ok: true; readonly applied: false; readonly error: GameError };

function failure(code: string, message: string): RoomFailure {
  return { ok: false, error: { code, message } };
}

function gameError(code: string, message: string): GameError {
  return { code: code as GameError['code'], message };
}

const MIN_PLAYERS = 3;

/**
 * Server-authoritative room for one table.
 *
 * Lobby responsibilities: seat assignment, ready flags, host start, disconnects.
 * Game responsibilities: every accepted action is pushed through the pure rules engine
 * (`reduce`) with the acting player's server-side player id; the engine owns legality,
 * eliminations, Joker custody and victory. Clients never own outcomes.
 */
export class TableRoom {
  readonly code: string;
  readonly maxPlayers: number;
  readonly turnSeconds: number;
  readonly jokerSeeding: boolean;

  private phase: RoomPhase = 'LOBBY';
  private sessions = new Map<number, Session>();
  private game: GameState | null = null;
  private hostSeat: number;
  private seenActions = new Set<string>();
  private readonly now: () => number;

  constructor(options: RoomOptions & { readonly now?: () => number }) {
    this.code = options.code;
    this.maxPlayers = options.maxPlayers;
    this.turnSeconds = options.turnSeconds;
    this.jokerSeeding = options.jokerSeeding;
    this.now = options.now ?? (() => Date.now());
    this.hostSeat = -1;
  }

  get status(): RoomPhase {
    return this.phase;
  }

  get currentGame(): GameState | null {
    return this.game;
  }

  get host(): number {
    return this.hostSeat;
  }

  createRoom(hostName: string): JoinResult {
    const join = this.joinLocked(hostName);
    if (join.ok) this.hostSeat = join.session.seat;
    return join;
  }

  join(name: string): JoinResult {
    if (this.phase !== 'LOBBY') {
      return failure('WRONG_PHASE', 'The room is not accepting joins');
    }
    const join = this.joinLocked(name);
    if (join.ok && this.sessions.size === 1) this.hostSeat = join.session.seat;
    return join;
  }

  private joinLocked(name: string): JoinResult {
    const taken = new Set(this.sessions.keys());
    const free = Array.from({ length: SEAT_COUNT }, (_, index) => index).filter(
      (index) => index < this.maxPlayers && !taken.has(index),
    );
    const seat = free[0];
    if (seat === undefined) {
      return failure('TABLE_FULL', 'The table is full');
    }
    const playerId = `player-${seat}-${Date.now()}`;
    this.sessions.set(seat, { seat, playerId, name, ready: false, connected: true });
    return { ok: true, session: this.sessions.get(seat) as Session };
  }

  readyState(seat: number, ready: boolean): { ok: true; ready: boolean } | RoomFailure {
    const session = this.sessions.get(seat);
    if (!session) {
      return failure('NOT_IN_TABLE', 'The player is not seated');
    }
    if (this.phase !== 'LOBBY') {
      return failure('WRONG_PHASE', 'The room is not in the lobby');
    }
    session.ready = ready;
    return { ok: true, ready };
  }

  start(hostSeat: number): RoomStartResult {
    if (this.phase !== 'LOBBY') {
      return failure('WRONG_PHASE', 'Only a lobby can start');
    }
    const host = this.sessions.get(hostSeat);
    if (!host) {
      return failure('TARGET_INVALID', 'The host is not in this room');
    }
    const occupied = Array.from(this.sessions.keys()).sort((a, b) => a - b);
    if (occupied.length < Math.min(MIN_PLAYERS, this.maxPlayers)) {
      return failure('INVALID_PLAYERS', `A game needs at least ${MIN_PLAYERS} players`);
    }
    if (occupied.length > this.maxPlayers) {
      return failure('INVALID_PLAYERS', 'Too many players for this table');
    }
    for (const seat of occupied) {
      const session = this.sessions.get(seat);
      if (!session) {
        return failure('TARGET_INVALID', 'Missing session');
      }
      if (!session.ready) {
        return failure('ILLEGAL_ACTION', 'Players must be ready before start');
      }
    }

    const players: NewPlayer[] = occupied.map(
      (seat) =>
        ({
          id: this.sessions.get(seat)?.playerId ?? `player-${seat}`,
          name: this.sessions.get(seat)?.name ?? `Player ${seat}`,
          seatIndex: seat,
        }) as NewPlayer,
    );
    const result = createGame({
      players,
      config: {
        minPlayers: MIN_PLAYERS,
        maxPlayers: this.maxPlayers,
        turnSeconds: this.turnSeconds,
        jokerSeeding: this.jokerSeeding,
      },
      seed: generateSeed(),
      tableId: this.code,
      now: this.now(),
    });
    if (!result.ok) {
      return failure(result.error.code, result.error.message);
    }
    this.game = result.state;
    this.phase = 'PLAYING';
    return { ok: true, state: result.state, events: result.events };
  }

  /** Applies a game action. Rejections never mutate the stored game state. */
  act(seat: number, action: GameAction, requestId: string): RoomActionResult {
    if (this.phase !== 'PLAYING' || !this.game) {
      return { ok: true, applied: false, error: gameError('WRONG_PHASE', 'The game is not running') };
    }
    const session = this.sessions.get(seat);
    if (!session) {
      return { ok: true, applied: false, error: gameError('NOT_IN_TABLE', 'The player is not seated') };
    }
    const dedupeKey = `${session.playerId}:${requestId}`;
    if (this.seenActions.has(dedupeKey)) {
      return { ok: true, applied: false, error: gameError('ILLEGAL_ACTION', 'Duplicate request') };
    }
    this.seenActions.add(dedupeKey);

    const version = this.game.version;
    const result = reduce(this.game, { ...action, playerId: session.playerId, expectedVersion: version } as GameAction, {
      now: this.now(),
    });
    if (!result.ok) {
      return { ok: true, applied: false, error: result.error };
    }
    this.game = result.state;
    const redacted = redactState(result.state, seat);
    return { ok: true, applied: true, state: result.state, events: result.events, redacted };
  }

  /** The server-side forfeit path used by LEAVE and by disconnect handling. */
  runForfeit(seat: number, playerId: string): boolean {
    if (this.phase !== 'PLAYING' || !this.game) return false;
    const result = reduce(this.game, { type: 'FORFEIT', playerId, expectedVersion: this.game.version } as GameAction, {
      now: this.now(),
    });
    if (!result.ok) return false;
    this.game = result.state;
    this.sessions.delete(seat);
    this.phase = result.state.phase === 'GAME_OVER' ? 'FINISHED' : 'PLAYING';
    return true;
  }

  /** Mark a seat offline; the turn authority then resolves via the engine. */
  disconnect(seat: number): void {
    const session = this.sessions.get(seat);
    if (!session) return;
    if (this.phase === 'PLAYING' && this.game) {
      void this.runForfeit(seat, session.playerId);
      return;
    }
    this.sessions.delete(seat);
  }

  /** Turn expiry policy: a missed deadline forfeits the active seat. */
  sweepExpired(now: number): boolean {
    if (this.phase !== 'PLAYING' || !this.game) return false;
    if (this.game.phase === 'GAME_OVER') return false;
    if (this.game.deadlineAt === null || this.game.deadlineAt > now) return false;
    const seat = this.game.activeSeat;
    const playerId = this.game.seats[seat]?.playerId;
    if (!playerId) return false;
    const ok = this.runForfeit(seat, playerId);
    return ok;
  }

  snapshotFor(seat: number): RedactedState | null {
    if (!this.game) return null;
    return redactState(this.game, seat);
  }

  redactFor(seat: number, state: GameState): RedactedState {
    return redactState(state, seat);
  }

  redactEventsFor(events: readonly GameEvent[], viewerSeat: number | null): GameEvent[] {
    return redactEvents(events, viewerSeat);
  }

  getPhase(): RoomPhase {
    return this.phase;
  }

  /** Intentional leave: drop the seat, then resolve any in-game forfeit. */
  leave(seat: number): void {
    const session = this.sessions.get(seat);
    if (!session) return;
    this.sessions.delete(seat);
    if (this.phase === 'PLAYING' && this.game) {
      void this.runForfeit(seat, session.playerId);
    }
  }
}

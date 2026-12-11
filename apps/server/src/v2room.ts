import { generateSeed } from '@jokers-table/engine';
import {
  createV2Game,
  redactV2Events,
  redactV2State,
  reduceV2,
  type V2Action,
  type V2GameEvent,
  type V2GameState,
  type V2RedactedEvent,
  type V2RedactedState,
} from '@jokers-table/engine/v2';
import {
  V2_DEFAULT_RECONNECT_GRACE_MS,
  V2_MIN_PLAYERS,
  type V2ClientAction,
  type V2RoomOptions,
  type V2RoomPhase,
} from './v2protocol';

export interface V2Session {
  readonly seat: number;
  readonly playerId: string;
  readonly name: string;
  ready: boolean;
  connected: boolean;
  /** Opaque bearer token that reclaims this seat after a transient drop. */
  readonly reconnectToken: string;
  disconnectedAt: number | null;
}

export type V2RoomFailure = {
  readonly ok: false;
  readonly error: { readonly code: string; readonly message: string };
};

export type V2JoinResult = { readonly ok: true; readonly session: V2Session } | V2RoomFailure;

export type V2RoomStartResult =
  | { readonly ok: true; readonly state: V2GameState; readonly events: readonly V2GameEvent[] }
  | V2RoomFailure;

export type V2RoomActionResult =
  | {
      readonly ok: true;
      readonly applied: true;
      readonly state: V2GameState;
      readonly events: readonly V2GameEvent[];
    }
  | { readonly ok: true; readonly applied: false; readonly error: { readonly code: string; readonly message: string } };

export interface V2RoomUpdate {
  readonly state: V2GameState;
  readonly events: readonly V2GameEvent[];
}

function failure(code: string, message: string): V2RoomFailure {
  return { ok: false, error: { code, message } };
}

function token(): string {
  return globalThis.crypto.randomUUID();
}

/**
 * Server-authoritative v2 table room.
 *
 * Lobby bookkeeping (seat assignment, ready flags, host start) is room-owned.
 * Every game decision is delegated to the pure v2 engine; the room never
 * inspects or rewrites hands, outcomes or hidden information. Broadcasts are
 * redacted per viewer by the gateway using `redactV2State` / `redactV2Events`.
 *
 * Disconnect policy: a mid-game drop is not an immediate forfeit. The seat is
 * marked offline and can be reclaimed with the reconnect token inside the grace
 * window (`sweepDisconnected`). If the window lapses, the engine forfeits the
 * seat so a table can never stall forever.
 */
export class V2TableRoom {
  readonly code: string;
  readonly maxPlayers: number;
  readonly turnSeconds: number;
  readonly jokerSeeding: boolean;
  readonly reconnectGraceMs: number;

  private phase: V2RoomPhase = 'LOBBY';
  private sessions = new Map<number, V2Session>();
  private game: V2GameState | null = null;
  private hostSeat: number;
  private seenActions = new Set<string>();
  private readonly now: () => number;

  constructor(options: V2RoomOptions & { readonly now?: () => number }) {
    this.code = options.code;
    this.maxPlayers = Math.min(8, Math.max(V2_MIN_PLAYERS, options.maxPlayers));
    this.turnSeconds = options.turnSeconds;
    this.jokerSeeding = options.jokerSeeding;
    this.reconnectGraceMs = options.reconnectGraceMs ?? V2_DEFAULT_RECONNECT_GRACE_MS;
    this.now = options.now ?? (() => Date.now());
    this.hostSeat = -1;
  }

  get status(): V2RoomPhase {
    return this.phase;
  }

  get currentGame(): V2GameState | null {
    return this.game;
  }

  get host(): number {
    return this.hostSeat;
  }

  get sessionsList(): readonly V2Session[] {
    return Array.from(this.sessions.values()).sort((a, b) => a.seat - b.seat);
  }

  private dropSession(seat: number): void {
    this.sessions.delete(seat);
    if (this.hostSeat === seat) {
      const next = this.sessionsList[0];
      this.hostSeat = next ? next.seat : -1;
    }
  }

  private aliveSession(seat: number): V2Session | null {
    return this.sessions.get(seat) ?? null;
  }

  createRoom(hostName: string): V2JoinResult {
    const join = this.joinLocked(hostName);
    if (join.ok) this.hostSeat = join.session.seat;
    return join;
  }

  join(name: string): V2JoinResult {
    if (this.phase !== 'LOBBY') {
      return failure('WRONG_PHASE', 'The game has already started');
    }
    const join = this.joinLocked(name);
    if (join.ok && this.hostSeat === -1) this.hostSeat = join.session.seat;
    return join;
  }

  private joinLocked(name: string): V2JoinResult {
    const taken = new Set(this.sessions.keys());
    const free = Array.from({ length: this.maxPlayers }, (_, index) => index).filter(
      (index) => !taken.has(index),
    );
    const seat = free[0];
    if (seat === undefined) {
      return failure('TABLE_FULL', 'The table is full');
    }
    const playerId = `player-${seat}-${Date.now()}-${this.sessions.size + 1}`;
    const session: V2Session = {
      seat,
      playerId,
      name,
      ready: false,
      connected: true,
      reconnectToken: token(),
      disconnectedAt: null,
    };
    this.sessions.set(seat, session);
    return { ok: true, session };
  }

  /**
   * Reclaims a seat with the token issued on admission. Works in the lobby and
   * mid-game; the caller re-binds the socket and receives a fresh snapshot.
   */
  reconnect(reconnectToken: string): V2JoinResult {
    for (const session of this.sessions.values()) {
      if (session.reconnectToken !== reconnectToken) continue;
      session.connected = true;
      session.disconnectedAt = null;
      return { ok: true, session };
    }
    return failure('NOT_IN_TABLE', 'That seat is no longer available');
  }

  readyState(seat: number, ready: boolean): { ok: true; ready: boolean } | V2RoomFailure {
    const session = this.sessions.get(seat);
    if (!session) return failure('NOT_IN_TABLE', 'The player is not seated');
    if (this.phase !== 'LOBBY') return failure('WRONG_PHASE', 'The room is not in the lobby');
    session.ready = ready;
    return { ok: true, ready };
  }

  start(hostSeat: number): V2RoomStartResult {
    if (this.phase !== 'LOBBY') return failure('WRONG_PHASE', 'Only a lobby can start');
    if (hostSeat !== this.hostSeat || !this.sessions.has(hostSeat)) {
      return failure('TARGET_INVALID', 'Only the host can start');
    }
    const occupied = Array.from(this.sessions.keys()).sort((a, b) => a - b);
    if (occupied.length < V2_MIN_PLAYERS) {
      return failure('INVALID_PLAYERS', `A v2 game needs at least ${V2_MIN_PLAYERS} players`);
    }
    if (occupied.length > this.maxPlayers) {
      return failure('INVALID_PLAYERS', 'Too many players for this table');
    }
    for (const seat of occupied) {
      const session = this.sessions.get(seat);
      if (!session) return failure('TARGET_INVALID', 'Missing session');
      if (!session.ready) return failure('ILLEGAL_ACTION', 'Players must be ready before start');
    }

    const players = occupied.map((seat) => {
      const session = this.sessions.get(seat);
      return {
        id: session?.playerId ?? `player-${seat}`,
        name: session?.name ?? `Player ${seat + 1}`,
        seatIndex: seat,
      };
    });

    const result = createV2Game({
      players,
      config: {
        minPlayers: V2_MIN_PLAYERS,
        maxPlayers: this.maxPlayers,
        turnSeconds: this.turnSeconds,
        jokerSeeding: this.jokerSeeding,
      },
      seed: generateSeed(),
      tableId: this.code,
      now: this.now(),
    });
    if (!result.ok) return failure(result.error.code, result.error.message);
    this.game = result.state;
    this.phase = 'PLAYING';
    return { ok: true, state: result.state, events: result.events };
  }

  /**
   * Applies one intent. Rejections never mutate the stored game. The client's
   * `expectedVersion` is enforced through the engine, so a stale action cannot
   * be replayed onto newer state. An applied request id is remembered so a
   * retry cannot double-apply a legal action.
   */
  act(
    seat: number,
    action: V2ClientAction,
    requestId: string,
    expectedVersion: number,
  ): V2RoomActionResult {
    if (this.phase !== 'PLAYING' || !this.game) {
      return { ok: true, applied: false, error: { code: 'WRONG_PHASE', message: 'The game is not running' } };
    }
    const session = this.aliveSession(seat);
    if (!session) {
      return { ok: true, applied: false, error: { code: 'NOT_IN_TABLE', message: 'The player is not seated' } };
    }
    const dedupeKey = `${session.playerId}:${requestId}`;
    if (this.seenActions.has(dedupeKey)) {
      return { ok: true, applied: false, error: { code: 'ILLEGAL_ACTION', message: 'Duplicate request' } };
    }
    if (!Number.isInteger(expectedVersion) || expectedVersion !== this.game.version) {
      return {
        ok: true,
        applied: false,
        error: { code: 'STALE_STATE', message: `Expected version ${this.game.version}` },
      };
    }

    const result = reduceV2(
      this.game,
      { ...action, playerId: session.playerId, expectedVersion } as V2Action,
      { now: this.now() },
    );
    if (!result.ok) {
      return { ok: true, applied: false, error: result.error };
    }
    this.seenActions.add(dedupeKey);
    this.game = result.state;
    if (result.state.phase === 'GAME_OVER') this.phase = 'FINISHED';
    return { ok: true, applied: true, state: result.state, events: result.events };
  }

  runForfeit(seat: number, playerId: string): V2RoomUpdate | null {
    if (this.phase !== 'PLAYING' || !this.game) return null;
    const result = reduceV2(
      this.game,
      { type: 'FORFEIT', playerId, expectedVersion: this.game.version },
      { now: this.now() },
    );
    if (!result.ok) return null;
    this.game = result.state;
    this.dropSession(seat);
    this.phase = result.state.phase === 'GAME_OVER' ? 'FINISHED' : 'PLAYING';
    return { state: result.state, events: result.events };
  }

  /**
   * Transient socket close. Lobby seats free immediately (the lobby can be
   * rejoined); mid-game seats are held open for a token-based reconnect and are
   * forfeited later by `sweepDisconnected` if the grace window lapses.
   */
  disconnect(seat: number): null {
    const session = this.sessions.get(seat);
    if (!session) return null;
    if (this.phase === 'LOBBY') {
      this.dropSession(seat);
      return null;
    }
    session.connected = false;
    session.disconnectedAt = this.now();
    return null;
  }

  /** Forfeits every mid-game seat whose reconnect grace window has lapsed. */
  sweepDisconnected(now: number): V2RoomUpdate[] {
    if (this.phase !== 'PLAYING' || !this.game) return [];
    const updates: V2RoomUpdate[] = [];
    for (const session of this.sessionsList) {
      if (session.connected || session.disconnectedAt === null) continue;
      if (now - session.disconnectedAt < this.reconnectGraceMs) continue;
      const update = this.runForfeit(session.seat, session.playerId);
      if (update) updates.push(update);
      if (this.phase !== 'PLAYING') break;
    }
    return updates;
  }

  /**
   * Intentional leave. During play this is an immediate engine forfeit (the
   * player chose to leave); in the lobby the seat simply drops.
   */
  leave(seat: number): V2RoomUpdate | null {
    const session = this.sessions.get(seat);
    if (!session) return null;
    if (this.phase === 'PLAYING' && this.game) {
      return this.runForfeit(seat, session.playerId);
    }
    this.dropSession(seat);
    return null;
  }

  snapshotFor(viewerSeat: number | null): V2RedactedState | null {
    if (!this.game) return null;
    return redactV2State(this.game, viewerSeat);
  }

  redactEventsFor(events: readonly V2GameEvent[], viewerSeat: number | null): V2RedactedEvent[] {
    return redactV2Events(events, viewerSeat);
  }

  getPhase(): V2RoomPhase {
    return this.phase;
  }
}

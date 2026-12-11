/**
 * Client-side realtime transport for Joker's Table v2.
 *
 * Mirrors `apps/server/src/v2protocol.ts`:
 *   - client → server intents: JOIN, READY, START, ACTION, LEAVE
 *   - server → client messages: WELCOME, PLAYER_JOINED, PLAYER_LEFT, PRESENCE,
 *     READY, STATE, EVENT, GAME_OVER, ERROR
 *
 * The client owns transport only. Game decisions, validation, redaction and
 * stale-version rejection live exclusively on the server.
 */

export type V2AbilityId = 'ACE' | 'KING' | 'QUEEN' | 'JACK';
export type V2ClaimType = 'KEEP' | 'DISCARD' | 'DISCARD_TARGET';
export type V2NegotiationResponse = 'ACCEPT' | 'DECLINE';

export type ClientAction =
  | { readonly type: 'DRAW_FROM_DECK' }
  | { readonly type: 'DRAW_FROM_HAND'; readonly targetSeat: number }
  | { readonly type: 'CHOOSE_MATCH'; readonly cardId: string }
  | { readonly type: 'CHOOSE_DISCARD'; readonly cardId: string }
  | { readonly type: 'FORFEIT' }
  | { readonly type: 'SUBMIT_SHOWDOWN_CHOICE'; readonly cardId: string }
  | {
      readonly type: 'PLAY_ABILITY';
      readonly ability: V2AbilityId;
      readonly targetSeat?: number;
      readonly targetCard?: string;
    }
  | { readonly type: 'DECLARE_CLAIM'; readonly claimType: V2ClaimType; readonly cardId?: string }
  | { readonly type: 'CHALLENGE'; readonly claimId?: string }
  | {
      readonly type: 'PROPOSE_NEGOTIATION';
      readonly targetSeat: number;
      readonly offeredCardId: string;
      readonly requestedCardId: string;
    }
  | {
      readonly type: 'RESPOND_NEGOTIATION';
      readonly proposalId: string;
      readonly response: V2NegotiationResponse;
      readonly returnCardId?: string;
    };

export type ClientMessage =
  | {
      type: 'JOIN';
      requestId: string;
      name: string;
      reconnectToken?: string;
      spectator?: boolean;
    }
  | { type: 'READY'; requestId: string; seat: number; ready: boolean }
  | { type: 'START'; requestId: string }
  | { type: 'ACTION'; requestId: string; version: number; action: ClientAction }
  | { type: 'LEAVE'; requestId: string; seat: number };

export type ServerMessage =
  | {
      type: 'WELCOME';
      code: string;
      seat: number;
      isHost: boolean;
      spectator: boolean;
      reconnectToken: string | null;
    }
  | { type: 'PLAYER_JOINED'; seat: number; name: string }
  | { type: 'PLAYER_LEFT'; seat: number; reason: string }
  | { type: 'PRESENCE'; seat: number; connected: boolean }
  | { type: 'READY'; seat: number; ready: boolean }
  | { type: 'STATE'; state: MultiplayerState }
  | { type: 'EVENT'; event: MultiplayerEvent }
  | { type: 'GAME_OVER'; state: MultiplayerState }
  | { type: 'ERROR'; code: string; message: string };

export type MultiplayerPhase = 'lobby' | 'playing' | 'finished';

export interface MultiplayerResources {
  readonly resolve: number;
  readonly influence: number;
}

/** One seat as redacted by the server: counts only, never opponent hands. */
export interface MultiplayerSeat {
  readonly seatIndex: number;
  readonly name: string;
  readonly status: string;
  readonly handCount: number;
  readonly isDealer: boolean;
  readonly isActive: boolean;
  readonly eliminationReason: string | null;
}

export interface MultiplayerPending {
  readonly type: string;
  readonly options: readonly string[];
}

export interface MultiplayerDrawn {
  readonly cardId: string;
  readonly from: string;
  readonly targetSeat: number | null;
}

export interface MultiplayerDiscardEntry {
  readonly cardId: string;
  readonly fromSeat: number;
  readonly reason: string;
  readonly at: number;
  readonly pairId?: string | null;
}

export interface MultiplayerClaim {
  readonly claimId: string;
  readonly seat: number | null;
  readonly type: V2ClaimType;
  readonly cardId: string | null;
  readonly challengers: readonly number[];
}

export interface MultiplayerNegotiation {
  readonly proposalId: string;
  readonly fromSeat: number;
  readonly toSeat: number;
  readonly status: string;
  readonly turnNumber: number;
  readonly createdAt: number;
  readonly offeredCard: string | null;
  readonly requestedCard: string | null;
}

export interface MultiplayerShowdown {
  readonly contenders: readonly number[];
  readonly secretChoices: Readonly<Record<number, string>>;
}

export interface MultiplayerCustodyEntry {
  readonly seq: number;
  readonly fromSeat: number | null;
  readonly toSeat: number | null;
  readonly reason: string;
  readonly turnNumber: number;
  readonly at: number;
}

/** Redacted v2 snapshot sent by the server (mirrors `V2RedactedState`). */
export interface MultiplayerState {
  readonly ruleset: string;
  readonly schemaVersion: number;
  readonly tableId: string;
  readonly status: string;
  readonly phase: string;
  readonly activeSeat: number;
  readonly dealerSeat: number;
  readonly firstSeat: number;
  readonly round: number;
  readonly turnNumber: number;
  readonly source: string;
  readonly deckCount: number;
  readonly discard: readonly MultiplayerDiscardEntry[];
  readonly seats: readonly MultiplayerSeat[];
  readonly jokerHolderSeat: number | null;
  readonly jokerCustody: readonly MultiplayerCustodyEntry[] | null;
  readonly deadlineAt: number | null;
  readonly version: number;
  readonly seedCommit: string;
  readonly seed: string | null;
  readonly winnerSeat: number | null;
  readonly endReason: string | null;
  readonly revealedHands:
    | readonly { readonly seat: number; readonly status: string; readonly hand: readonly string[] }[]
    | null;
  readonly you:
    | { readonly seatIndex: number; readonly hand: readonly string[]; readonly resources: MultiplayerResources }
    | null;
  readonly pending: MultiplayerPending | null;
  readonly drawn: MultiplayerDrawn | null;
  readonly claim: MultiplayerClaim | null;
  readonly negotiations: readonly MultiplayerNegotiation[];
  readonly showdown: MultiplayerShowdown | null;
}

export interface MultiplayerEvent {
  readonly seq: number;
  readonly type: string;
  readonly visibility: string;
  readonly seat: number | null;
  readonly payload: Record<string, unknown>;
}

export type MultiplayerConnectionStatus = 'idle' | 'connecting' | 'connected' | 'disconnected';

export interface MultiplayerClientOptions {
  readonly url: (code: string) => string;
  readonly onMessage: (message: ServerMessage) => void;
  readonly onStatusChange?: (status: MultiplayerConnectionStatus) => void;
}

const INITIAL_RECONNECT_DELAY_MS = 1_000;
const MAX_RECONNECT_DELAY_MS = 15_000;
const TOKEN_PREFIX = 'jokers-table:reconnect:';

function readReconnectToken(code: string): string | null {
  try {
    return window.sessionStorage.getItem(`${TOKEN_PREFIX}${code}`);
  } catch {
    return null;
  }
}

function writeReconnectToken(code: string, token: string | null): void {
  try {
    if (token) window.sessionStorage.setItem(`${TOKEN_PREFIX}${code}`, token);
    else window.sessionStorage.removeItem(`${TOKEN_PREFIX}${code}`);
  } catch {
    // Storage can be unavailable in private contexts; reconnection degrades.
  }
}

function id(prefix: string): string {
  return globalThis.crypto?.randomUUID?.() ?? `${prefix}-${Date.now()}-${Math.random()}`;
}

/**
 * Realtime WebSocket client for one table room. Owns transport, join intent,
 * token-based seat reclamation and reconnection only; never decides outcomes.
 */
export class MultiplayerClient {
  status: MultiplayerConnectionStatus = 'idle';

  private socket: WebSocket | null = null;
  private roomCode: string | null = null;
  private playerName: string | null = null;
  private spectator = false;
  private manualClose = false;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;

  constructor(private readonly options: MultiplayerClientOptions) {}

  get currentRoomCode(): string | null {
    return this.roomCode;
  }

  get currentPlayerName(): string | null {
    return this.playerName;
  }

  async createRoom(name: string, maxPlayers = 8): Promise<string> {
    const seats = Math.min(8, Math.max(4, Math.trunc(maxPlayers)));
    const response = await fetch('/api/rooms', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ hostName: name, maxPlayers: seats, seats }),
    });
    if (!response.ok) {
      throw new Error(`Could not create room (status ${response.status})`);
    }
    const data: { code?: string } = await response.json();
    const code = data.code;
    if (!code) throw new Error('Room creation response was missing a code');
    await this.connect(code, name, `${this.options.url(code)}?seats=${seats}`);
    return code;
  }

  /**
   * Opens the socket and sends JOIN. Resolves only when the server admits the
   * seat (WELCOME); rejects if the server refuses or the socket dies before
   * admission. A stored reconnect token is tried first and falls back once to a
   * fresh seat in the lobby.
   */
  async connect(
    code: string,
    name: string,
    urlOverride?: string,
    options: { readonly spectator?: boolean; readonly reconnectToken?: string | null } = {},
  ): Promise<void> {
    this.socket?.close();
    this.roomCode = code;
    this.playerName = name;
    this.spectator = options.spectator === true;
    this.manualClose = false;
    this.setStatus('connecting');

    const wsUrl = (urlOverride ?? this.options.url(code))
      .replace(/^https:/, 'wss:')
      .replace(/^http:/, 'ws:');
    const stored = this.spectator ? null : options.reconnectToken ?? readReconnectToken(code);

    return new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(wsUrl);
      this.socket = socket;
      let welcomed = false;
      let settled = false;
      let attemptedToken = stored;

      const sendJoin = () => {
        const message: ClientMessage = {
          type: 'JOIN',
          requestId: id('join'),
          name,
          ...(this.spectator ? { spectator: true } : {}),
          ...(attemptedToken ? { reconnectToken: attemptedToken } : {}),
        };
        socket.send(JSON.stringify(message));
      };

      socket.onopen = () => {
        this.setStatus('connected');
        this.reconnectAttempts = 0;
        sendJoin();
      };

      socket.onmessage = (event: MessageEvent<string>) => {
        let message: ServerMessage;
        try {
          message = JSON.parse(event.data) as ServerMessage;
        } catch {
          return;
        }
        if (message.type === 'WELCOME') {
          welcomed = true;
          if (!message.spectator && message.reconnectToken) {
            writeReconnectToken(code, message.reconnectToken);
          }
          if (!settled) {
            settled = true;
            resolve();
          }
        } else if (message.type === 'ERROR' && !welcomed && !settled) {
          if (attemptedToken && message.code === 'NOT_IN_TABLE' && !this.spectator) {
            // The seat was already released (for example a lobby drop). Retry
            // once as a fresh admission; a running game will refuse it cleanly.
            attemptedToken = null;
            writeReconnectToken(code, null);
            sendJoin();
            return;
          }
          settled = true;
          if (message.code === 'WRONG_PHASE' || message.code === 'TABLE_FULL') {
            this.manualClose = true;
          }
          reject(new Error(message.message));
          socket.close();
          return;
        }
        this.options.onMessage(message);
      };

      socket.onclose = () => {
        if (this.socket === socket) this.socket = null;
        this.setStatus('disconnected');
        if (!welcomed && !settled) {
          settled = true;
          reject(new Error('The connection closed before the server admitted you'));
          return;
        }
        this.scheduleReconnect();
      };

      socket.onerror = () => {
        socket.close();
      };
    });
  }

  send(message: ClientMessage): void {
    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify(message));
  }

  close(): void {
    this.manualClose = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.socket?.close();
    this.socket = null;
    this.setStatus('idle');
  }

  private scheduleReconnect(): void {
    if (this.manualClose || this.spectator) return;
    if (this.reconnectTimer !== null) return;
    const roomCode = this.roomCode;
    const playerName = this.playerName;
    if (!roomCode || !playerName) return;
    const delay = Math.min(INITIAL_RECONNECT_DELAY_MS * 2 ** this.reconnectAttempts, MAX_RECONNECT_DELAY_MS);
    this.reconnectAttempts += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect(roomCode, playerName).catch(() => undefined);
    }, delay);
  }

  private setStatus(status: MultiplayerConnectionStatus): void {
    this.status = status;
    this.options.onStatusChange?.(status);
  }
}

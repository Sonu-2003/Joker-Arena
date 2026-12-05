/**
 * Client-side realtime transport for Joker's Table.
 *
 * Mirrors the server protocol implemented in `@jokers-table/server`
 * (`apps/server/src/protocol.ts`):
 *   - client → server intents: JOIN, READY, START, ACTION, LEAVE
 *   - server → client messages: WELCOME, PLAYER_JOINED, PLAYER_LEFT, READY, STATE, EVENT, GAME_OVER, ERROR
 *
 * The client owns transport only. Game decisions, validation, and redaction live
 * exclusively on the server.
 */

export type ClientAction =
  | { readonly type: 'DRAW_FROM_DECK' }
  | { readonly type: 'DRAW_FROM_HAND'; readonly targetSeat: number }
  | { readonly type: 'CHOOSE_MATCH'; readonly cardId: string }
  | { readonly type: 'CHOOSE_DISCARD'; readonly cardId: string }
  | { readonly type: 'FORFEIT' };

export type ClientMessage =
  | { type: 'JOIN'; requestId: string; name: string }
  | { type: 'READY'; requestId: string; seat: number; ready: boolean }
  | { type: 'START'; requestId: string }
  | { type: 'ACTION'; requestId: string; action: ClientAction }
  | { type: 'LEAVE'; requestId: string; seat: number };

export type ServerMessage =
  | { type: 'WELCOME'; code: string; seat: number; isHost: boolean }
  | { type: 'PLAYER_JOINED'; seat: number; name: string }
  | { type: 'PLAYER_LEFT'; seat: number; reason: string }
  | { type: 'READY'; seat: number; ready: boolean }
  | { type: 'STATE'; state: MultiplayerState }
  | { type: 'EVENT'; event: MultiplayerEvent }
  | { type: 'GAME_OVER'; state: MultiplayerState }
  | { type: 'ERROR'; code: string; message: string };

export type MultiplayerPhase = 'lobby' | 'playing' | 'finished';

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

/** Redacted snapshot shape sent by the server (mirrors the engine view). */
export interface MultiplayerState {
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
  readonly discard: readonly { readonly cardId: string; readonly fromSeat: number; readonly reason: string }[];
  readonly seats: readonly MultiplayerSeat[];
  readonly jokerHolderSeat: number | null;
  readonly deadlineAt: number | null;
  readonly version: number;
  readonly seedCommit: string;
  readonly seed: string | null;
  readonly winnerSeat: number | null;
  readonly endReason: string | null;
  readonly revealedHands: readonly { readonly seat: number; readonly status: string; readonly hand: readonly string[] }[] | null;
  readonly you: { readonly seatIndex: number; readonly hand: readonly string[] } | null;
  readonly pending: MultiplayerPending | null;
  readonly drawn: MultiplayerDrawn | null;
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

/**
 * Realtime WebSocket client for one table room. Owns transport, join intent,
 * and reconnection only; never decides game outcomes.
 */
export class MultiplayerClient {
  status: MultiplayerConnectionStatus = 'idle';

  private socket: WebSocket | null = null;
  private roomCode: string | null = null;
  private playerName: string | null = null;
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
    const seats = Math.min(8, Math.max(3, Math.trunc(maxPlayers)));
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
    if (!code) {
      throw new Error('Room creation response was missing a code');
    }
    await this.connect(code, name, `${this.options.url(code)}?seats=${seats}`);
    return code;
  }

  /**
   * Opens the socket and sends JOIN. Resolves only when the server accepts
   * the seat (WELCOME); rejects if the server refuses or the socket dies
   * before admission, so callers never navigate on a failed join.
   */
  async connect(code: string, name: string, urlOverride?: string): Promise<void> {
    this.socket?.close();
    this.roomCode = code;
    this.playerName = name;
    this.manualClose = false;
    this.setStatus('connecting');

    const wsUrl = (urlOverride ?? this.options.url(code))
      .replace(/^https:/, 'wss:')
      .replace(/^http:/, 'ws:');

    return new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(wsUrl);
      this.socket = socket;
      let welcomed = false;
      let settled = false;

      socket.onopen = () => {
        this.setStatus('connected');
        this.reconnectAttempts = 0;
        this.send({ type: 'JOIN', requestId: `join-${Date.now()}`, name });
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
          if (!settled) {
            settled = true;
            resolve();
          }
        } else if (message.type === 'ERROR' && !welcomed && !settled) {
          settled = true;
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
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return;
    }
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
    if (this.manualClose) {
      return;
    }
    if (this.reconnectTimer !== null) {
      return;
    }
    const roomCode = this.roomCode;
    const playerName = this.playerName;
    if (!roomCode || !playerName) {
      return;
    }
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

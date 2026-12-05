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
  | { type: 'WELCOME'; code: string; seat: number }
  | { type: 'PLAYER_JOINED'; seat: number; name: string }
  | { type: 'PLAYER_LEFT'; seat: number; reason: string }
  | { type: 'READY'; seat: number; ready: boolean }
  | { type: 'STATE'; state: MultiplayerState }
  | { type: 'EVENT'; event: MultiplayerEvent }
  | { type: 'GAME_OVER'; state: MultiplayerState }
  | { type: 'ERROR'; code: string; message: string };

export type MultiplayerPhase = 'lobby' | 'playing' | 'finished';

/** Minimal redacted snapshot shape sent by the server. */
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
  readonly discard: readonly unknown[];
  readonly seats: readonly unknown[];
  readonly jokerHolderSeat: number | null;
  readonly deadlineAt: number | null;
  readonly version: number;
  readonly seedCommit: string;
  readonly seed: string | null;
  readonly winnerSeat: number | null;
  readonly endReason: string | null;
  readonly revealedHands: unknown;
  readonly you: unknown;
  readonly pending: unknown;
  readonly drawn: unknown;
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

  async createRoom(name: string): Promise<string> {
    const response = await fetch('/api/rooms', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ hostName: name }),
    });
    if (!response.ok) {
      throw new Error(`Could not create room (status ${response.status})`);
    }
    const data: { code?: string } = await response.json();
    const code = data.code;
    if (!code) {
      throw new Error('Room creation response was missing a code');
    }
    await this.connect(code, name);
    return code;
  }

  async connect(code: string, name: string): Promise<void> {
    this.roomCode = code;
    this.playerName = name;
    this.manualClose = false;
    this.setStatus('connecting');

    return new Promise<void>((resolve) => {
      const socket = new WebSocket(this.options.url(code));
      this.socket = socket;

      socket.onopen = () => {
        this.setStatus('connected');
        this.reconnectAttempts = 0;
        this.send({ type: 'JOIN', requestId: `join-${Date.now()}`, name });
        resolve();
      };

      socket.onmessage = (event: MessageEvent<string>) => {
        const message = JSON.parse(event.data) as ServerMessage;
        this.options.onMessage(message);
      };

      socket.onclose = () => {
        this.socket = null;
        this.setStatus('disconnected');
        this.scheduleReconnect();
      };

      socket.onerror = () => {
        socket.close();
      };
    });
  }

  send(message: ClientMessage): void {
    const socket = this.socket;
    if (!socket) {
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
      void this.connect(roomCode, playerName);
    }, delay);
  }

  private setStatus(status: MultiplayerConnectionStatus): void {
    this.status = status;
    this.options.onStatusChange?.(status);
  }
}

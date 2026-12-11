import type { V2GameEvent, V2GameState } from '@jokers-table/engine/v2';
import type { V2ClientAction, V2ClientMessage, V2ServerMessage } from './v2protocol';
import { V2TableRoom, type V2Session } from './v2room';

export interface V2RoomClient {
  readonly id: string;
  readonly send: (message: V2ServerMessage) => void;
  seat: number;
  playerId: string;
  name: string;
  spectator: boolean;
  reconnectToken: string | null;
}

export function v2ErrorMessage(code: string, message: string): V2ServerMessage {
  return { type: 'ERROR', code, message };
}

/**
 * Socket hub for one v2 table.
 *
 * The hub owns connections only. Every decision about state goes through
 * `V2TableRoom` (which drives the pure v2 engine), and every outbound state or
 * event is redacted for the receiving viewer before it leaves the server.
 * Spectators (seat -1) always receive the spectator projection.
 */
export class V2RoomHub {
  private readonly clients = new Map<string, V2RoomClient>();

  readonly room: V2TableRoom;
  readonly code: string;

  constructor(room: V2TableRoom, code: string) {
    this.room = room;
    this.code = code;
  }

  attach(id: string, send: (message: V2ServerMessage) => void): V2RoomClient {
    const client: V2RoomClient = {
      id,
      send,
      seat: -1,
      playerId: '',
      name: '',
      spectator: false,
      reconnectToken: null,
    };
    this.clients.set(id, client);
    return client;
  }

  /** Handles a socket close. Intentional LEAVE is routed through `handleMessage`. */
  detach(id: string, reason = 'DISCONNECT'): void {
    const client = this.clients.get(id);
    if (!client) return;
    this.clients.delete(id);

    if (client.seat < 0) return;

    const seat = client.seat;
    if (reason === 'LEAVE') {
      const update = this.room.leave(seat);
      this.broadcastPresence(seat, false);
      if (this.room.getPhase() === 'LOBBY') this.broadcastPlayerLeft(seat, reason);
      if (update) {
        this.broadcastUpdate(update.state, update.events);
        if (this.room.getPhase() === 'FINISHED') this.pushGameOver();
      } else if (this.room.getPhase() === 'FINISHED') {
        this.pushGameOver();
      }
      return;
    }

    const wasLobby = this.room.getPhase() === 'LOBBY';
    this.room.disconnect(seat);
    if (wasLobby) {
      this.broadcastPlayerLeft(seat, reason);
      if (this.room.host >= 0) {
        const hostSession = this.room.sessionsList.find((session) => session.seat === this.room.host);
        if (hostSession) this.broadcastHost(hostSession);
      }
      return;
    }
    this.broadcastPresence(seat, false);
  }

  handleMessage(id: string, raw: unknown): V2ServerMessage[] {
    const client = this.clients.get(id);
    if (!client) return [v2ErrorMessage('NOT_IN_TABLE', 'Unknown socket')];

    let message: V2ClientMessage;
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      message = parsed as V2ClientMessage;
    } catch {
      return [v2ErrorMessage('ILLEGAL_ACTION', 'Malformed message')];
    }
    if (!message || typeof message !== 'object' || typeof message.type !== 'string') {
      return [v2ErrorMessage('ILLEGAL_ACTION', 'Malformed message')];
    }

    switch (message.type) {
      case 'JOIN':
        return this.handleJoin(id, client, message);
      case 'READY': {
        if (client.seat !== message.seat) {
          return [v2ErrorMessage('NOT_IN_TABLE', 'The player is not seated')];
        }
        const result = this.room.readyState(message.seat, message.ready);
        if (!result.ok) return [v2ErrorMessage(result.error.code, result.error.message)];
        for (const otherId of this.audienceIds()) {
          this.deliver(otherId, { type: 'READY', seat: message.seat, ready: message.ready });
        }
        return [];
      }
      case 'START': {
        if (client.seat < 0 || client.seat !== this.room.host) {
          return [v2ErrorMessage('TARGET_INVALID', 'Only the host can start')];
        }
        const start = this.room.start(client.seat);
        if (!start.ok) return [v2ErrorMessage(start.error.code, start.error.message)];
        this.broadcastUpdate(start.state, start.events);
        if (this.room.getPhase() === 'FINISHED') this.pushGameOver();
        return [];
      }
      case 'ACTION': {
        if (client.seat < 0) {
          return [v2ErrorMessage('NOT_IN_TABLE', 'The player must join before acting')];
        }
        const result = this.room.act(
          client.seat,
          message.action,
          message.requestId,
          message.version,
        );
        if (!result.applied) {
          return [v2ErrorMessage(result.error.code, result.error.message)];
        }
        this.broadcastUpdate(result.state, result.events);
        if (this.room.getPhase() === 'FINISHED') this.pushGameOver();
        return [];
      }
      case 'LEAVE': {
        if (client.seat !== message.seat) {
          return [v2ErrorMessage('NOT_IN_TABLE', 'The player is not seated')];
        }
        this.detach(id, 'LEAVE');
        return [];
      }
      default:
        return [v2ErrorMessage('ILLEGAL_ACTION', 'Unsupported message type')];
    }
  }

  private handleJoin(
    id: string,
    client: V2RoomClient,
    message: Extract<V2ClientMessage, { type: 'JOIN' }>,
  ): V2ServerMessage[] {
    if (client.seat >= 0 || client.spectator) {
      return [v2ErrorMessage('ILLEGAL_ACTION', 'Already admitted to this table')];
    }

    if (message.spectator === true) {
      const spectator: V2RoomClient = {
        ...client,
        seat: -1,
        spectator: true,
        name: typeof message.name === 'string' ? message.name : 'Spectator',
        reconnectToken: null,
      };
      this.clients.set(id, spectator);
      this.deliver(id, {
        type: 'WELCOME',
        code: this.code,
        seat: -1,
        isHost: false,
        spectator: true,
        reconnectToken: null,
      });
      this.sendSnapshot(id, -1);
      this.syncRoster(id);
      return [];
    }

    if (message.reconnectToken) {
      const reconnected = this.room.reconnect(message.reconnectToken);
      if (!reconnected.ok) {
        return [v2ErrorMessage(reconnected.error.code, reconnected.error.message)];
      }
      this.bindSession(id, client, reconnected.session);
      this.deliver(id, {
        type: 'WELCOME',
        code: this.code,
        seat: reconnected.session.seat,
        isHost: reconnected.session.seat === this.room.host,
        spectator: false,
        reconnectToken: reconnected.session.reconnectToken,
      });
      this.syncRoster(id);
      this.sendSnapshot(id, reconnected.session.seat);
      this.broadcastPresence(reconnected.session.seat, true);
      return [];
    }

    const join = this.room.join(message.name);
    if (!join.ok) return [v2ErrorMessage(join.error.code, join.error.message)];
    const session = join.session;
    this.bindSession(id, client, session);
    this.deliver(id, {
      type: 'WELCOME',
      code: this.code,
      seat: session.seat,
      isHost: session.seat === this.room.host,
      spectator: false,
      reconnectToken: session.reconnectToken,
    });
    this.syncRoster(id);
    for (const otherId of this.audienceIds()) {
      if (otherId === id) continue;
      this.deliver(otherId, { type: 'PLAYER_JOINED', seat: session.seat, name: session.name });
    }
    return [];
  }

  private bindSession(id: string, client: V2RoomClient, session: V2Session): void {
    const next: V2RoomClient = {
      ...client,
      seat: session.seat,
      playerId: session.playerId,
      name: session.name,
      spectator: false,
      reconnectToken: session.reconnectToken,
    };
    this.clients.set(id, next);
  }

  /** Sends the existing roster to a late joiner/reconnect so the lobby is real. */
  private syncRoster(id: string): void {
    for (const session of this.room.sessionsList) {
      const viewer = this.clients.get(id);
      if (viewer && viewer.seat === session.seat) continue;
      this.deliver(id, { type: 'PLAYER_JOINED', seat: session.seat, name: session.name });
      this.deliver(id, { type: 'READY', seat: session.seat, ready: session.ready });
      this.deliver(id, { type: 'PRESENCE', seat: session.seat, connected: session.connected });
    }
  }

  private sendSnapshot(id: string, viewerSeat: number | null): void {
    const state = this.room.currentGame;
    if (!state) return;
    const redacted = this.room.snapshotFor(viewerSeat);
    if (!redacted) return;
    this.deliver(id, state.phase === 'GAME_OVER'
      ? { type: 'GAME_OVER', state: redacted }
      : { type: 'STATE', state: redacted });
  }

  sendTo(id: string, message: V2ServerMessage): void {
    this.deliver(id, message);
  }

  private deliver(id: string, message: V2ServerMessage): void {
    this.clients.get(id)?.send(message);
  }

  private audienceIds(): string[] {
    const ids: string[] = [];
    for (const client of this.clients.values()) {
      if (client.spectator || client.seat >= 0) ids.push(client.id);
    }
    return ids;
  }

  private broadcastPlayerLeft(seat: number, reason: string): void {
    for (const clientId of this.audienceIds()) {
      this.deliver(clientId, { type: 'PLAYER_LEFT', seat, reason });
    }
  }

  private broadcastPresence(seat: number, connected: boolean): void {
    for (const clientId of this.audienceIds()) {
      this.deliver(clientId, { type: 'PRESENCE', seat, connected });
    }
  }

  private broadcastHost(session: V2Session): void {
    // Reuse PLAYER_JOINED to re-advertise host promotion to lobby clients.
    for (const clientId of this.audienceIds()) {
      this.deliver(clientId, { type: 'PLAYER_JOINED', seat: session.seat, name: session.name });
    }
  }

  private broadcastUpdate(state: V2GameState, events: readonly V2GameEvent[]): void {
    const isOver = state.phase === 'GAME_OVER';
    for (const clientId of this.audienceIds()) {
      const client = this.clients.get(clientId);
      if (!client) continue;
      const viewerSeat = client.spectator ? null : client.seat;
      for (const event of this.room.redactEventsFor(events, viewerSeat)) {
        this.deliver(clientId, { type: 'EVENT', event });
      }
      const redacted = this.room.snapshotFor(viewerSeat);
      if (!redacted) continue;
      if (isOver) {
        this.deliver(clientId, { type: 'GAME_OVER', state: redacted });
      } else {
        this.deliver(clientId, { type: 'STATE', state: redacted });
      }
    }
  }

  /** Runs the reconnect-grace sweep; returns how many seats were forfeited. */
  sweep(now: number): number {
    const updates = this.room.sweepDisconnected(now);
    for (const update of updates) {
      this.broadcastUpdate(update.state, update.events);
    }
    if (updates.length > 0 && this.room.getPhase() === 'FINISHED') this.pushGameOver();
    return updates.length;
  }

  private pushGameOver(): void {
    const state = this.room.currentGame;
    if (!state) return;
    for (const clientId of this.audienceIds()) {
      const client = this.clients.get(clientId);
      if (!client) continue;
      const redacted = this.room.snapshotFor(client.spectator ? null : client.seat);
      if (redacted) this.deliver(clientId, { type: 'GAME_OVER', state: redacted });
    }
  }
}

// Re-export the action type for consumers that build intents in tests/tools.
export type { V2ClientAction };

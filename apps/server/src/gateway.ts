import { redactEvents, redactState, type GameAction, type GameEvent, type GameState } from '@jokers-table/engine';
import type { ClientMessage, ServerMessage } from './protocol';
import { TableRoom, type Session } from './room';

export interface RoomClient {
  readonly id: string;
  readonly send: (message: ServerMessage) => void;
  seat: number;
  playerId: string;
  name: string;
}

export function errorMessage(code: string, message: string): ServerMessage {
  return { type: 'ERROR', code, message };
}

/**
 * Registry of live room connections plus the authoritative room they talk to.
 *
 * The hub owns sockets only; every decision about game state goes through the
 * `TableRoom` (which drives the pure engine). All state messages sent out are
 * redacted for the receiving viewer.
 */
export class RoomHub {
  private readonly clients = new Map<string, RoomClient>();

  readonly room: TableRoom;
  readonly code: string;

  constructor(room: TableRoom, code: string) {
    this.room = room;
    this.code = code;
  }

  attach(id: string, send: (message: ServerMessage) => void): RoomClient {
    const client: RoomClient = { id, send, seat: -1, playerId: '', name: '' };
    this.clients.set(id, client);
    return client;
  }

  detach(id: string, reason = 'DISCONNECT'): void {
    const client = this.clients.get(id);
    if (!client) return;
    this.clients.delete(id);
    const seat = client.seat;
    const update = seat >= 0 ? this.room.disconnect(seat) : null;
    // Remaining clients must learn the seat left and see the forfeit resolve.
    if (seat >= 0) {
      for (const otherId of this.joinedClientIds()) {
        this.deliver(otherId, { type: 'PLAYER_LEFT', seat, reason });
      }
    }
    if (update) {
      this.broadcastUpdate(update.state, update.events);
      return;
    }
    if (this.room.getPhase() === 'FINISHED') {
      this.pushGameOver();
    }
  }

  handleMessage(id: string, raw: unknown): ServerMessage[] {
    const client = this.clients.get(id);
    if (!client) {
      return [errorMessage('NOT_IN_TABLE', 'Unknown socket')];
    }
    let message: ClientMessage;
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      message = parsed as ClientMessage;
    } catch {
      return [errorMessage('ILLEGAL_ACTION', 'Malformed message')];
    }
    switch (message.type) {
      case 'JOIN': {
        if (client.seat >= 0) {
          return [errorMessage('ILLEGAL_ACTION', 'Already seated at this table')];
        }
        const join = this.room.join(message.name);
        if (!join.ok) {
          return [errorMessage(join.error.code, join.error.message)];
        }
        const session: Session = join.session;
        this.clients.set(id, { ...client, seat: session.seat, playerId: session.playerId, name: session.name });
        this.deliver(id, {
          type: 'WELCOME',
          code: this.code,
          seat: session.seat,
          isHost: session.seat === this.room.host,
        });
        // Sync the existing roster to the late joiner so their lobby is real.
        for (const other of this.room.sessionsList) {
          if (other.seat === session.seat) continue;
          this.deliver(id, { type: 'PLAYER_JOINED', seat: other.seat, name: other.name });
          this.deliver(id, { type: 'READY', seat: other.seat, ready: other.ready });
        }
        for (const otherId of this.joinedClientIds()) {
          if (otherId === id) continue;
          const other = this.clients.get(otherId);
          if (other) this.deliver(otherId, { type: 'PLAYER_JOINED', seat: session.seat, name: session.name });
        }
        return [];
      }
      case 'READY': {
        if (client.seat !== message.seat) {
          return [errorMessage('NOT_IN_TABLE', 'The player is not seated')];
        }
        const state = this.room.readyState(message.seat, message.ready);
        if (!state.ok) {
          return [errorMessage(state.error.code, state.error.message)];
        }
        for (const otherId of this.joinedClientIds()) {
          const other = this.clients.get(otherId);
          if (other) this.deliver(otherId, { type: 'READY', seat: message.seat, ready: message.ready });
        }
        return [];
      }
      case 'START': {
        const client = this.clients.get(id);
        if (!client || client.seat !== this.room.host) {
          return [errorMessage('TARGET_INVALID', 'Only the host can start')];
        }
        const start = this.room.start(this.room.host);
        if (!start.ok) {
          return [errorMessage(start.error.code, start.error.message)];
        }
        this.broadcastUpdate(start.state, start.events);
        if (this.room.getPhase() === 'FINISHED') {
          this.pushGameOver();
        }
        return [];
      }
      case 'ACTION': {
        if (client.seat < 0) {
          return [errorMessage('NOT_IN_TABLE', 'The player must join before acting')];
        }
        const result = this.room.act(client.seat, { ...message.action, playerId: client.playerId, expectedVersion: this.room.currentGame?.version ?? 0 } as GameAction, message.requestId);
        if (!result.applied) {
          return [errorMessage(result.error.code, result.error.message)];
        }
        this.broadcastUpdate(result.state, result.events);
        if (this.room.getPhase() === 'FINISHED') {
          this.pushGameOver();
        }
        return [];
      }
      case 'LEAVE': {
        if (client.seat !== message.seat) {
          return [errorMessage('NOT_IN_TABLE', 'The player is not seated')];
        }
        // detach() broadcasts PLAYER_LEFT and any forfeit state update.
        this.detach(id, 'LEAVE');
        return [];
      }
      default:
        return [errorMessage('ILLEGAL_ACTION', 'Unsupported message type')];
    }
  }

  sendTo(id: string, message: ServerMessage): void {
    this.deliver(id, message);
  }

  private deliver(id: string, message: ServerMessage): void {
    this.clients.get(id)?.send(message);
  }

  /** Only seats that actually joined may receive lobby or game broadcasts. */
  private joinedClientIds(): string[] {
    const ids: string[] = [];
    for (const clientId of Array.from(this.clients.keys())) {
      const client = this.clients.get(clientId);
      if (client && client.seat >= 0) ids.push(clientId);
    }
    return ids;
  }

  private broadcastUpdate(state: GameState, events: readonly GameEvent[]): void {
    const isOver = state.phase === 'GAME_OVER';
    for (const clientId of this.joinedClientIds()) {
      const client = this.clients.get(clientId);
      if (!client) continue;
      for (const event of redactEvents(events, client.seat)) {
        this.deliver(clientId, { type: 'EVENT', event });
      }
      const redacted = redactState(state, client.seat);
      if (isOver) {
        this.deliver(clientId, { type: 'GAME_OVER', state: redacted });
      } else {
        this.deliver(clientId, { type: 'STATE', state: redacted });
      }
    }
  }

  private pushGameOver(): void {
    const state = this.room.currentGame;
    if (!state) return;
    for (const clientId of this.joinedClientIds()) {
      const client = this.clients.get(clientId);
      if (!client) continue;
      this.deliver(clientId, { type: 'GAME_OVER', state: redactState(state, client.seat) });
    }
  }
}

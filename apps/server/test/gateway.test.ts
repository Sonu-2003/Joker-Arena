import { describe, expect, it } from 'vitest';
import { RoomHub } from '../src/gateway';
import { TableRoom } from '../src/room';
import type { ServerMessage } from '../src/protocol';

const FIXED_NOW = 1_000_000;

class FakeSocket {
  readonly id: string;
  readonly messages: ServerMessage[] = [];
  readonly send = (message: ServerMessage) => {
    this.messages.push(message);
  };

  constructor(id: string) {
    this.id = id;
  }
}

interface HubSetup {
  room: TableRoom;
  hub: RoomHub;
  sockets: FakeSocket[];
}

function setup(): HubSetup {
  const room = new TableRoom({ code: 'TEST01', maxPlayers: 8, turnSeconds: 45, jokerSeeding: true, now: () => FIXED_NOW });
  const hub = new RoomHub(room, 'TEST01');
  const sockets = [new FakeSocket('s0'), new FakeSocket('s1'), new FakeSocket('s2')].map((socket) => {
    hub.attach(socket.id, socket.send);
    return socket;
  });
  return { room, hub, sockets };
}

function lastMessage(socket: FakeSocket): ServerMessage {
  const last = socket.messages.at(-1);
  if (!last) throw new Error('Expected at least one message');
  return last;
}

describe('RoomHub multiplayer flow', () => {
  it('runs a three player lobby through to game start', () => {
    const { room, hub, sockets } = setup();
    const socket0 = sockets[0];
    const socket1 = sockets[1];
    const socket2 = sockets[2];
    if (!socket0 || !socket1 || !socket2) throw new Error('Missing sockets');

    expect(hub.handleMessage('s0', { type: 'JOIN', requestId: 'r1', name: 'A' })).toEqual([]);
    expect(hub.handleMessage('s1', { type: 'JOIN', requestId: 'r2', name: 'B' })).toEqual([]);
    expect(hub.handleMessage('s2', { type: 'JOIN', requestId: 'r3', name: 'C' })).toEqual([]);

    expect(socket0.messages[0]).toEqual({ type: 'WELCOME', code: 'TEST01', seat: 0, isHost: true });
    expect(socket1.messages[0]).toEqual({ type: 'WELCOME', code: 'TEST01', seat: 1, isHost: false });
    expect(socket2.messages[0]).toEqual({ type: 'WELCOME', code: 'TEST01', seat: 2, isHost: false });
    expect(socket0.messages[1]).toEqual({ type: 'PLAYER_JOINED', seat: 1, name: 'B' });
    expect(socket0.messages[2]).toEqual({ type: 'PLAYER_JOINED', seat: 2, name: 'C' });
    expect(socket1.messages).toContainEqual({ type: 'PLAYER_JOINED', seat: 2, name: 'C' });

    expect(hub.handleMessage('s0', { type: 'READY', requestId: 'r4', seat: 0, ready: true })).toEqual([]);
    expect(hub.handleMessage('s1', { type: 'READY', requestId: 'r5', seat: 1, ready: true })).toEqual([]);
    expect(hub.handleMessage('s2', { type: 'READY', requestId: 'r6', seat: 2, ready: true })).toEqual([]);

    const readyMessages = socket0.messages.filter((message) => message.type === 'READY');
    expect(readyMessages.length).toBe(3);
    expect(readyMessages[0]).toEqual({ type: 'READY', seat: 0, ready: true });

    expect(hub.handleMessage('s0', { type: 'START', requestId: 'r7' })).toEqual([]);
    expect(room.getPhase()).toBe('PLAYING');
    expect(lastMessage(socket0).type).toBe('STATE');
  });

  it('broadcasts redacted state and events, and rejects invalid turns', () => {
    const { room, hub, sockets } = setup();
    const socket0 = sockets[0];
    const socket1 = sockets[1];
    const socket2 = sockets[2];
    const actorSocket = sockets[0];
    if (!socket0 || !socket1 || !socket2 || !actorSocket) throw new Error('Missing sockets');

    hub.handleMessage('s0', { type: 'JOIN', requestId: 'r1', name: 'A' });
    hub.handleMessage('s1', { type: 'JOIN', requestId: 'r2', name: 'B' });
    hub.handleMessage('s2', { type: 'JOIN', requestId: 'r3', name: 'C' });
    hub.handleMessage('s0', { type: 'READY', requestId: 'r4', seat: 0, ready: true });
    hub.handleMessage('s1', { type: 'READY', requestId: 'r5', seat: 1, ready: true });
    hub.handleMessage('s2', { type: 'READY', requestId: 'r6', seat: 2, ready: true });
    hub.handleMessage('s0', { type: 'START', requestId: 'r7' });

    const game = room.currentGame;
    if (!game) throw new Error('Game did not start');
    const actorSeat = game.activeSeat;
    const actorPlayerId = game.seats[actorSeat]?.playerId;
    const currentActorSocket = sockets[actorSeat];
    if (!actorPlayerId || !currentActorSocket) throw new Error('Missing actor');
    const actor = currentActorSocket;

    const before = actor.messages.length;

    // A non-active player acting first is rejected. (Checked before the actor
    // draws: a successful draw may end the turn and make this seat active.)
    const foreignSeat = (actorSeat + 1) % 3;
    const foreignSocket = sockets[foreignSeat];
    if (!foreignSocket) throw new Error('Missing foreign socket');
    const foreign = hub.handleMessage(foreignSocket.id, {
      type: 'ACTION',
      requestId: 'r9',
      action: { type: 'DRAW_FROM_DECK' },
    });
    expect(foreign.length).toBe(1);
    expect(foreign[0]).toEqual({ type: 'ERROR', code: 'NOT_YOUR_TURN', message: 'Wait for your turn' });

    const actionResult = hub.handleMessage(actor.id, {
      type: 'ACTION',
      requestId: 'r8',
      action: { type: 'DRAW_FROM_DECK' },
    });
    expect(actionResult).toEqual([]);
    expect(actor.messages.length).toBeGreaterThan(before);

    const last = lastMessage(actor);
    expect(last.type).toBe('STATE');
    if (last.type !== 'STATE') throw new Error('Expected STATE');
    expect(last.state.you?.hand.length).toBeGreaterThan(0);

    const duplicate = hub.handleMessage(actor.id, {
      type: 'ACTION',
      requestId: 'r8',
      action: { type: 'DRAW_FROM_DECK' },
    });
    expect(duplicate.length).toBe(1);
    expect(duplicate[0]).toEqual({ type: 'ERROR', code: 'ILLEGAL_ACTION', message: 'Duplicate request' });
  });

  it('rejects actions before the game starts', () => {
    const { hub, sockets } = setup();
    const socket0 = sockets[0];
    if (!socket0) throw new Error('Missing socket');

    const joined = hub.handleMessage('s0', { type: 'JOIN', requestId: 'r1', name: 'A' });
    expect(joined).toEqual([]);
    const action = hub.handleMessage('s0', { type: 'ACTION', requestId: 'r2', action: { type: 'FORFEIT' } });
    expect(action.length).toBe(1);
    expect(action[0]).toEqual({ type: 'ERROR', code: 'WRONG_PHASE', message: 'The game is not running' });
  });

  it('syncs the existing roster and ready flags to a late joiner', () => {
    const { hub, sockets } = setup();
    const socket2 = sockets[2];
    if (!socket2) throw new Error('Missing socket');
    hub.handleMessage('s0', { type: 'JOIN', requestId: 'r1', name: 'A' });
    hub.handleMessage('s1', { type: 'JOIN', requestId: 'r2', name: 'B' });
    hub.handleMessage('s0', { type: 'READY', requestId: 'r3', seat: 0, ready: true });
    hub.handleMessage('s2', { type: 'JOIN', requestId: 'r4', name: 'C' });
    expect(socket2.messages[0]).toEqual({ type: 'WELCOME', code: 'TEST01', seat: 2, isHost: false });
    expect(socket2.messages).toContainEqual({ type: 'PLAYER_JOINED', seat: 0, name: 'A' });
    expect(socket2.messages).toContainEqual({ type: 'PLAYER_JOINED', seat: 1, name: 'B' });
    expect(socket2.messages).toContainEqual({ type: 'READY', seat: 0, ready: true });
    expect(socket2.messages).toContainEqual({ type: 'READY', seat: 1, ready: false });
  });

  it('rejects ready spoofing, duplicate joins, malformed input, and non-host starts', () => {
    const { hub, sockets } = setup();
    const socket0 = sockets[0];
    const socket1 = sockets[1];
    if (!socket0 || !socket1) throw new Error('Missing sockets');
    hub.handleMessage('s0', { type: 'JOIN', requestId: 'r1', name: 'A' });
    hub.handleMessage('s1', { type: 'JOIN', requestId: 'r2', name: 'B' });
    hub.handleMessage('s2', { type: 'JOIN', requestId: 'r3', name: 'C' });

    const spoof = hub.handleMessage('s1', { type: 'READY', requestId: 'r4', seat: 0, ready: true });
    expect(spoof).toEqual([{ type: 'ERROR', code: 'NOT_IN_TABLE', message: 'The player is not seated' }]);

    const duplicateJoin = hub.handleMessage('s0', { type: 'JOIN', requestId: 'r5', name: 'A2' });
    expect(duplicateJoin).toEqual([{ type: 'ERROR', code: 'ILLEGAL_ACTION', message: 'Already seated at this table' }]);

    const malformed = hub.handleMessage('s0', '{not json');
    expect(malformed).toEqual([{ type: 'ERROR', code: 'ILLEGAL_ACTION', message: 'Malformed message' }]);

    hub.handleMessage('s0', { type: 'READY', requestId: 'r6', seat: 0, ready: true });
    hub.handleMessage('s1', { type: 'READY', requestId: 'r7', seat: 1, ready: true });
    hub.handleMessage('s2', { type: 'READY', requestId: 'r8', seat: 2, ready: true });
    const nonHostStart = hub.handleMessage('s1', { type: 'START', requestId: 'r9' });
    expect(nonHostStart).toEqual([{ type: 'ERROR', code: 'TARGET_INVALID', message: 'Only the host can start' }]);
  });

  it('broadcasts the forfeit update when a player disconnects mid-game', () => {
    const { room, hub, sockets } = setup();
    const socket0 = sockets[0];
    const socket1 = sockets[1];
    if (!socket0 || !socket1) throw new Error('Missing sockets');
    hub.handleMessage('s0', { type: 'JOIN', requestId: 'r1', name: 'A' });
    hub.handleMessage('s1', { type: 'JOIN', requestId: 'r2', name: 'B' });
    hub.handleMessage('s2', { type: 'JOIN', requestId: 'r3', name: 'C' });
    hub.handleMessage('s0', { type: 'READY', requestId: 'r4', seat: 0, ready: true });
    hub.handleMessage('s1', { type: 'READY', requestId: 'r5', seat: 1, ready: true });
    hub.handleMessage('s2', { type: 'READY', requestId: 'r6', seat: 2, ready: true });
    hub.handleMessage('s0', { type: 'START', requestId: 'r7' });
    if (!room.currentGame) throw new Error('Game did not start');

    const before = socket1.messages.length;
    hub.detach('s0');
    const after = socket1.messages.slice(before);
    expect(after[0]).toEqual({ type: 'PLAYER_LEFT', seat: 0, reason: 'DISCONNECT' });
    expect(after.some((message) => message.type === 'STATE' || message.type === 'GAME_OVER')).toBe(true);
  });
});

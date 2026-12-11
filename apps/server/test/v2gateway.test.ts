import { describe, expect, it } from 'vitest';
import type { V2GameState } from '@jokers-table/engine/v2';
import type { V2ClientAction, V2ServerMessage } from '../src/v2protocol';
import { V2RoomHub } from '../src/v2gateway';
import { V2TableRoom } from '../src/v2room';

const FIXED_NOW = 1_000_000;

class FakeSocket {
  readonly id: string;
  readonly messages: V2ServerMessage[] = [];
  readonly send = (message: V2ServerMessage) => {
    this.messages.push(message);
  };

  constructor(id: string) {
    this.id = id;
  }

  last(): V2ServerMessage {
    const message = this.messages.at(-1);
    if (!message) throw new Error(`${this.id} received no message`);
    return message;
  }

  find(type: V2ServerMessage['type']): V2ServerMessage[] {
    return this.messages.filter((message) => message.type === type);
  }

  errors(): V2ServerMessage[] {
    return this.find('ERROR');
  }
}

function setup(count = 4) {
  const room = new V2TableRoom({
    code: 'V2HUB01',
    maxPlayers: 8,
    turnSeconds: 45,
    jokerSeeding: true,
    now: () => FIXED_NOW,
  });
  const hub = new V2RoomHub(room, 'V2HUB01');
  const sockets = Array.from({ length: count }, (_, index) => {
    const socket = new FakeSocket(`s${index}`);
    hub.attach(socket.id, socket.send);
    return socket;
  });
  return { room, hub, sockets };
}

function joinAll(hub: V2RoomHub, sockets: FakeSocket[], names = ['Mara', 'Cass', 'Theo', 'Iris']) {
  sockets.forEach((socket, index) => {
    const messages = hub.handleMessage(socket.id, {
      type: 'JOIN',
      requestId: `join-${index}`,
      name: names[index] ?? `Player ${index + 1}`,
    });
    expect(messages).toEqual([]);
  });
}

function startAll(hub: V2RoomHub, sockets: FakeSocket[]) {
  sockets.forEach((socket) => {
    const welcome = socket.find('WELCOME').at(-1);
    if (welcome?.type !== 'WELCOME') throw new Error('Missing welcome');
    hub.handleMessage(socket.id, {
      type: 'READY',
      requestId: `ready-${welcome.seat}`,
      seat: welcome.seat,
      ready: true,
    });
  });
  hub.handleMessage('s0', { type: 'START', requestId: 'start' });
}

function seatOf(socket: FakeSocket): number {
  const welcome = socket.find('WELCOME').at(-1);
  if (welcome?.type !== 'WELCOME') throw new Error('Missing welcome');
  return welcome.seat;
}

function tokenOf(socket: FakeSocket): string {
  const welcome = socket.find('WELCOME').at(-1);
  if (welcome?.type !== 'WELCOME' || !welcome.reconnectToken) throw new Error('Missing token');
  return welcome.reconnectToken;
}

function stateOf(socket: FakeSocket): V2GameStateSnapshot {
  const message = socket.find('STATE').at(-1) ?? socket.find('GAME_OVER').at(-1);
  if (!message) throw new Error('Missing state');
  if (message.type === 'STATE') return message.state;
  if (message.type === 'GAME_OVER') return message.state;
  throw new Error('Unexpected message');
}

type V2GameStateSnapshot = Extract<V2ServerMessage, { type: 'STATE' }>['state'];

function activeSnapshot(room: V2TableRoom): V2GameState | null {
  return room.currentGame;
}

function pickHandCard(state: V2GameState, seatIndex: number, allowJoker = false): string {
  const seat = state.seats[seatIndex];
  if (!seat) throw new Error(`Missing seat ${seatIndex}`);
  const card = allowJoker ? seat.hand[0] : seat.hand.find((cardId) => cardId !== 'JOKER');
  if (!card) throw new Error('No eligible card');
  return card;
}

function nextAction(state: V2GameState): { seat: number; action: V2ClientAction } {
  if (state.phase === 'SHOWDOWN_SETUP' && state.showdown) {
    const seat = state.showdown.contenders.find(
      (contender) => !Object.hasOwn(state.showdown?.secretChoices ?? {}, contender),
    );
    if (seat === undefined) throw new Error('No showdown contender needs a choice');
    return { seat, action: { type: 'SUBMIT_SHOWDOWN_CHOICE', cardId: pickHandCard(state, seat, true) } };
  }
  const seat = state.activeSeat;
  switch (state.phase) {
    case 'AWAITING_DRAW':
      return { seat, action: { type: 'DRAW_FROM_DECK' } };
    case 'AWAITING_TARGET': {
      const target = state.seats.find(
        (candidate) =>
          candidate.status === 'ACTIVE' && candidate.seatIndex !== seat && candidate.hand.length > 0,
      );
      if (!target) throw new Error('No target');
      return { seat, action: { type: 'DRAW_FROM_HAND', targetSeat: target.seatIndex } };
    }
    case 'AWAITING_MATCH': {
      if (!state.pending || state.pending.type !== 'MATCH') throw new Error('Missing match');
      return { seat, action: { type: 'CHOOSE_MATCH', cardId: state.pending.options[0] as string } };
    }
    case 'AWAITING_DISCARD': {
      if (!state.pending || state.pending.type !== 'DISCARD') throw new Error('Missing discard');
      return { seat, action: { type: 'CHOOSE_DISCARD', cardId: state.pending.options[0] as string } };
    }
    default:
      throw new Error(`No bot action for phase ${state.phase}`);
  }
}

describe('V2RoomHub multiplayer flow', () => {
  it('admits four players, starts the game and redacts each hand per viewer', () => {
    const { room, hub, sockets } = setup();
    joinAll(hub, sockets);
    startAll(hub, sockets);

    expect(room.getPhase()).toBe('PLAYING');
    for (const socket of sockets) {
      const welcome = socket.find('WELCOME').at(-1);
      expect(welcome?.type).toBe('WELCOME');
      if (welcome?.type === 'WELCOME') {
        expect(welcome.spectator).toBe(false);
        expect(welcome.reconnectToken).toBeTruthy();
      }
      const state = stateOf(socket);
      expect(state.phase).toBe('AWAITING_DRAW');
      expect(state.you?.hand).toHaveLength(5);
      expect(state.seats.every((seat) => !('hand' in seat))).toBe(true);
      expect(state.seats.every((seat) => !('resources' in seat))).toBe(true);
    }

    const holder = activeSnapshot(room)?.jokerHolderSeat ?? null;
    sockets.forEach((socket) => {
      const state = stateOf(socket);
      if (seatOf(socket) === holder) expect(state.jokerHolderSeat).toBe(holder);
      else expect(state.jokerHolderSeat).toBeNull();
    });
  });

  it('gives spectators a fully redacted view and rejects actions', () => {
    const { hub, sockets } = setup();
    joinAll(hub, sockets);
    startAll(hub, sockets);

    const spectator = new FakeSocket('spec');
    hub.attach(spectator.id, spectator.send);
    hub.handleMessage(spectator.id, {
      type: 'JOIN',
      requestId: 'spectate',
      name: 'Watcher',
      spectator: true,
    });

    const welcome = spectator.find('WELCOME').at(-1);
    expect(welcome?.type).toBe('WELCOME');
    if (welcome?.type === 'WELCOME') {
      expect(welcome.spectator).toBe(true);
      expect(welcome.seat).toBe(-1);
      expect(welcome.reconnectToken).toBeNull();
    }
    const state = stateOf(spectator);
    expect(state.you).toBeNull();
    expect(state.jokerHolderSeat).toBeNull();
    expect(state.negotiations).toHaveLength(0);

    const rejected = hub.handleMessage(spectator.id, {
      type: 'ACTION',
      requestId: 'spectator-act',
      version: state.version,
      action: { type: 'DRAW_FROM_DECK' },
    });
    expect(rejected.at(-1)).toMatchObject({ code: 'NOT_IN_TABLE' });
  });

  it('rejects stale actions and duplicate request ids at the socket boundary', () => {
    const { room, hub, sockets } = setup();
    joinAll(hub, sockets);
    startAll(hub, sockets);
    const state = activeSnapshot(room);
    if (!state) throw new Error('No state');
    const socket = sockets[state.activeSeat];
    if (!socket) throw new Error('No active socket');

    const stale = hub.handleMessage(socket.id, {
      type: 'ACTION',
      requestId: 'stale',
      version: state.version - 1,
      action: { type: 'DRAW_FROM_DECK' },
    });
    expect(stale.at(-1)).toMatchObject({ code: 'STALE_STATE' });

    const draw = hub.handleMessage(socket.id, {
      type: 'ACTION',
      requestId: 'draw-1',
      version: state.version,
      action: { type: 'DRAW_FROM_DECK' },
    });
    expect(draw).toEqual([]);
    expect(room.currentGame?.version).toBe(state.version + 1);

    const duplicate = hub.handleMessage(socket.id, {
      type: 'ACTION',
      requestId: 'draw-1',
      version: room.currentGame?.version ?? 0,
      action: { type: 'DRAW_FROM_DECK' },
    });
    expect(duplicate.at(-1)?.type === 'ERROR' ? duplicate.at(-1) : null).toMatchObject({
      message: 'Duplicate request',
    });
    expect(room.currentGame?.version).toBe(state.version + 1);
  });

  it('reclaims a dropped mid-game seat with its reconnect token', () => {
    const { room, hub, sockets } = setup();
    joinAll(hub, sockets);
    startAll(hub, sockets);
    const dropped = sockets[2];
    if (!dropped) throw new Error('Missing socket');
    const seat = seatOf(dropped);
    const token = tokenOf(dropped);

    hub.detach(dropped.id, 'DISCONNECT');
    expect(room.getPhase()).toBe('PLAYING');
    expect(room.sessionsList.find((session) => session.seat === seat)?.connected).toBe(false);

    const replacement = new FakeSocket('s2-reconnected');
    hub.attach(replacement.id, replacement.send);
    hub.handleMessage(replacement.id, {
      type: 'JOIN',
      requestId: 'reconnect',
      name: 'Cass',
      reconnectToken: token,
    });

    const welcome = replacement.find('WELCOME').at(-1);
    expect(welcome?.type).toBe('WELCOME');
    if (welcome?.type === 'WELCOME') expect(welcome.seat).toBe(seat);
    expect(stateOf(replacement).you?.seatIndex).toBe(seat);
    expect(room.sessionsList.find((session) => session.seat === seat)?.connected).toBe(true);
  });

  it('keeps open negotiation details private and publishes only the accepted exchange', () => {
    const { room, hub, sockets } = setup();
    joinAll(hub, sockets);
    startAll(hub, sockets);
    const state = activeSnapshot(room);
    if (!state) throw new Error('No state');
    const active = state.activeSeat;
    const target = state.seats.find(
      (seat) => seat.status === 'ACTIVE' && seat.seatIndex !== active,
    );
    const outsider = state.seats.find(
      (seat) => seat.status === 'ACTIVE' && seat.seatIndex !== active && seat.seatIndex !== target?.seatIndex,
    );
    if (!target || !outsider) throw new Error('Missing seats');
    const activeSocket = sockets[active];
    const targetSocket = sockets[target.seatIndex];
    const outsiderSocket = sockets[outsider.seatIndex];
    if (!activeSocket || !targetSocket || !outsiderSocket) throw new Error('Missing sockets');

    const offered = pickHandCard(state, active);
    const requested = pickHandCard(state, target.seatIndex);
    hub.handleMessage(activeSocket.id, {
      type: 'ACTION',
      requestId: 'propose',
      version: state.version,
      action: {
        type: 'PROPOSE_NEGOTIATION',
        targetSeat: target.seatIndex,
        offeredCardId: offered,
        requestedCardId: requested,
      },
    });

    expect(activeSocket.errors()).toHaveLength(0);
    expect(stateOf(activeSocket).negotiations[0]?.offeredCard).toBe(offered);
    expect(stateOf(targetSocket).negotiations[0]?.requestedCard).toBe(requested);
    expect(stateOf(outsiderSocket).negotiations).toHaveLength(0);
    const outsiderProposals = outsiderSocket
      .find('EVENT')
      .filter((event) => event.type === 'EVENT' && event.event.type === 'NEGOTIATION_PROPOSED');
    expect(outsiderProposals.every((event) => event.type === 'EVENT' && Object.keys(event.event.payload).length === 0)).toBe(true);

    const proposalId = stateOf(activeSocket).negotiations[0]?.proposalId ?? '';
    const consentedVersion = room.currentGame?.version ?? 0;
    hub.handleMessage(targetSocket.id, {
      type: 'ACTION',
      requestId: 'consent',
      version: consentedVersion,
      action: {
        type: 'RESPOND_NEGOTIATION',
        proposalId,
        response: 'ACCEPT',
        returnCardId: requested,
      },
    });
    expect(targetSocket.errors()).toHaveLength(0);
    expect(room.currentGame?.negotiations[0]?.status).toBe('CONSENTED');

    let guard = 0;
    while (room.getPhase() === 'PLAYING' && room.currentGame?.negotiations[0]?.status === 'CONSENTED' && guard < 40) {
      const current = room.currentGame;
      if (!current) break;
      const step = nextAction(current);
      const socket = sockets[step.seat];
      if (!socket) throw new Error('Missing action socket');
      hub.handleMessage(socket.id, {
        type: 'ACTION',
        requestId: `turn-${guard}`,
        version: current.version,
        action: step.action,
      });
      guard += 1;
    }
    expect(room.currentGame?.negotiations[0]?.status).toBe('ACCEPTED');

    const exchangeEvents = outsiderSocket
      .find('EVENT')
      .filter((message) => message.type === 'EVENT' && message.event.type === 'EXCHANGE');
    expect(exchangeEvents.length).toBeGreaterThan(0);
    for (const message of exchangeEvents) {
      if (message.type !== 'EVENT') continue;
      expect(message.event.payload).not.toHaveProperty('offeredCard');
      expect(message.event.payload).not.toHaveProperty('requestedCard');
      expect(message.event.payload).toHaveProperty('fromSeat');
      expect(message.event.payload).toHaveProperty('toSeat');
    }
  });

  it('plays a complete four-player game to a redacted terminal state', () => {
    const { room, hub, sockets } = setup();
    joinAll(hub, sockets);
    startAll(hub, sockets);
    const spectator = new FakeSocket('terminal-watcher');
    hub.attach(spectator.id, spectator.send);
    hub.handleMessage(spectator.id, {
      type: 'JOIN',
      requestId: 'watch',
      name: 'Watcher',
      spectator: true,
    });

    let steps = 0;
    while (room.getPhase() === 'PLAYING' && steps < 600) {
      const state = room.currentGame;
      if (!state) throw new Error('No state');
      const step = nextAction(state);
      const socket = sockets[step.seat];
      if (!socket) throw new Error('Missing actor socket');
      const response = hub.handleMessage(socket.id, {
        type: 'ACTION',
        requestId: `game-${steps}`,
        version: state.version,
        action: step.action,
      });
      const error = response.find((message) => message.type === 'ERROR');
      if (error?.type === 'ERROR') {
        throw new Error(`Action rejected: ${error.code} ${error.message}`);
      }
      steps += 1;
    }

    expect(room.getPhase()).toBe('FINISHED');
    const final = room.currentGame;
    expect(final?.phase).toBe('GAME_OVER');
    expect(['LAST_WITH_JOKER', 'SHOWDOWN', 'DRAW']).toContain(final?.endReason);

    for (const socket of sockets) {
      const over = socket.find('GAME_OVER').at(-1);
      expect(over?.type).toBe('GAME_OVER');
      if (over?.type === 'GAME_OVER') {
        expect(over.state.phase).toBe('GAME_OVER');
        expect(over.state.you?.seatIndex).toBe(seatOf(socket));
        expect(over.state.seats.every((seat) => !('hand' in seat))).toBe(true);
      }
    }
    const spectatorOver = spectator.find('GAME_OVER').at(-1);
    expect(spectatorOver?.type).toBe('GAME_OVER');
    if (spectatorOver?.type === 'GAME_OVER') {
      expect(spectatorOver.state.you).toBeNull();
      expect(spectatorOver.state.revealedHands).not.toBeNull();
    }
  });
});

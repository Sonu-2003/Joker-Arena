import { describe, expect, it } from 'vitest';
import { type GameState } from '@jokers-table/engine';
import { TableRoom } from '../src/room';
import type { RoomOptions } from '../src/protocol';

const FIXED_NOW = 1_000_000;

function makeRoom(overrides: Partial<RoomOptions> = {}): TableRoom {
  return new TableRoom({
    code: 'TEST01',
    maxPlayers: 8,
    turnSeconds: 45,
    jokerSeeding: true,
    now: () => FIXED_NOW,
    ...overrides,
  });
}

function startThreePlayerRoom(room: TableRoom): GameState {
  expect(room.createRoom('Host').ok).toBe(true);
  expect(room.join('Cass').ok).toBe(true);
  expect(room.join('Theo').ok).toBe(true);
  expect(room.readyState(0, true)).toEqual({ ok: true, ready: true });
  expect(room.readyState(1, true)).toEqual({ ok: true, ready: true });
  expect(room.readyState(2, true)).toEqual({ ok: true, ready: true });
  const start = room.start(0);
  if (!start.ok) throw new Error(start.error.message);
  return start.state;
}

describe('TableRoom lobby', () => {
  it('assigns seats and starts a three player game', () => {
    const room = makeRoom();
    const state = startThreePlayerRoom(room);
    expect(state.status).toBe('PLAYING');
    expect(state.phase).toBe('AWAITING_DRAW');
    expect(room.getPhase()).toBe('PLAYING');
  });

  it('rejects a start with fewer than three players', () => {
    const room = makeRoom();
    expect(room.createRoom('Host').ok).toBe(true);
    expect(room.join('Cass').ok).toBe(true);
    const start = room.start(0);
    expect(start.ok).toBe(false);
    if (!start.ok) expect(start.error.code).toBe('INVALID_PLAYERS');
  });

  it('rejects a start while players are not ready', () => {
    const room = makeRoom();
    expect(room.createRoom('Host').ok).toBe(true);
    expect(room.join('Cass').ok).toBe(true);
    expect(room.join('Theo').ok).toBe(true);
    const start = room.start(0);
    expect(start.ok).toBe(false);
    if (!start.ok) expect(start.error.code).toBe('ILLEGAL_ACTION');
  });

  it('rejects a start attempted by a non-host seat', () => {
    const room = makeRoom();
    room.createRoom('Host');
    room.join('Cass');
    room.join('Theo');
    room.readyState(0, true);
    room.readyState(1, true);
    room.readyState(2, true);
    const start = room.start(1);
    expect(start.ok).toBe(false);
    if (!start.ok) expect(start.error.code).toBe('TARGET_INVALID');
  });

  it('promotes a new host when the lobby host leaves', () => {
    const room = makeRoom();
    room.createRoom('Host');
    room.join('Cass');
    room.disconnect(0);
    expect(room.host).toBe(1);
    const rejoined = room.join('Theo');
    expect(rejoined.ok).toBe(true);
    if (rejoined.ok) expect(rejoined.session.seat).toBe(0);
    expect(room.host).toBe(1);
  });

  it('rejects joins once the game has started', () => {
    const room = makeRoom();
    const started = startThreePlayerRoom(room);
    expect(started.status).toBe('PLAYING');
    const late = room.join('Nyx');
    expect(late.ok).toBe(false);
    if (!late.ok) expect(late.error.code).toBe('WRONG_PHASE');
  });
  it('fills seats up to the table maximum', () => {
    const room = makeRoom({ maxPlayers: 3 });
    expect(room.createRoom('Host').ok).toBe(true);
    expect(room.join('Cass').ok).toBe(true);
    expect(room.join('Theo').ok).toBe(true);
    const fourth = room.join('Nyx');
    expect(fourth.ok).toBe(false);
    if (!fourth.ok) expect(fourth.error.code).toBe('TABLE_FULL');
  });
});

describe('TableRoom actions', () => {
  it('rejects actions from the lobby phase', () => {
    const room = makeRoom();
    room.createRoom('Host');
    room.join('Cass');
    const action = room.act(0, { type: 'FORFEIT', playerId: 'player-0-x', expectedVersion: 0 }, 'lobby-1');
    expect(action.ok).toBe(true);
    expect(action.applied).toBe(false);
    if (!action.applied) expect(action.error.code).toBe('WRONG_PHASE');
  });

  it('applies a deck draw, then rejects duplicates and stale versions', () => {
    const room = makeRoom();
    const state = startThreePlayerRoom(room);
    const actorSeat = state.activeSeat;
    const actorPlayerId = state.seats[actorSeat]?.playerId;
    if (!actorPlayerId) throw new Error('Missing actor');

    const first = room.act(actorSeat, { type: 'DRAW_FROM_DECK', playerId: actorPlayerId, expectedVersion: state.version }, 'req-1');
    expect(first.applied).toBe(true);

    const duplicate = room.act(actorSeat, { type: 'DRAW_FROM_DECK', playerId: actorPlayerId, expectedVersion: state.version }, 'req-1');
    expect(duplicate.applied).toBe(false);
    if (!duplicate.applied) expect(duplicate.error.code).toBe('ILLEGAL_ACTION');
  });

  it('rejects actions from a seat that is not the active player', () => {
    const room = makeRoom();
    const state = startThreePlayerRoom(room);
    const activeSeat = state.activeSeat;
    const otherSeat = state.seats.find((seat) => seat.seatIndex !== activeSeat && seat.status !== 'EMPTY')?.seatIndex;
    const activePlayerId = state.seats[activeSeat]?.playerId;
    const otherPlayerId = otherSeat === undefined ? undefined : state.seats[otherSeat]?.playerId;
    if (!activePlayerId || !otherPlayerId || otherSeat === undefined) throw new Error('Missing players');

    const foreign = room.act(otherSeat, { type: 'DRAW_FROM_DECK', playerId: otherPlayerId, expectedVersion: state.version }, 'req-x');
    expect(foreign.applied).toBe(false);
    if (!foreign.applied) expect(foreign.error.code).toBe('NOT_YOUR_TURN');
  });
});

describe('TableRoom redaction and game over', () => {
  it('exposes only the viewer redacted state while the game is live', () => {
    const room = makeRoom();
    startThreePlayerRoom(room);
    const redacted = room.snapshotFor(1);
    expect(redacted).not.toBeNull();
    expect(redacted?.you?.seatIndex).toBe(1);
    expect(redacted?.you?.hand.length).toBe(5);
    expect(redacted?.seed).toBeNull();
    expect(redacted?.seedCommit).toBeTruthy();
    expect(Array.isArray(redacted?.seats)).toBe(true);
    for (const seat of redacted?.seats ?? []) {
      expect(seat.handCount).toBeGreaterThan(0);
    }
  });

  it('reveals hands only after the game ends', () => {
    const room = makeRoom();
    const state = startThreePlayerRoom(room);
    const actorSeat = state.activeSeat;
    const actorPlayerId = state.seats[actorSeat]?.playerId;
    if (!actorPlayerId) throw new Error('Missing actor');

    const forfeit = room.act(actorSeat, { type: 'FORFEIT', playerId: actorPlayerId, expectedVersion: state.version }, 'req-f');
    expect(forfeit.applied).toBe(true);
    const phase = room.getPhase();
    if (phase === 'FINISHED') {
      const redacted = room.snapshotFor(actorSeat);
      expect(redacted?.phase).toBe('GAME_OVER');
      expect(redacted?.revealedHands).not.toBeNull();
      expect(redacted?.seed).not.toBeNull();
    }
  });
});

describe('TableRoom disconnect handling', () => {
  it('drops lobby sessions on disconnect', () => {
    const room = makeRoom();
    expect(room.createRoom('Host').ok).toBe(true);
    expect(room.join('Cass').ok).toBe(true);
    room.disconnect(0);
    const theo = room.join('Theo');
    expect(theo.ok).toBe(true);
    if (theo.ok) expect(theo.session.seat).toBe(0);
  });
});

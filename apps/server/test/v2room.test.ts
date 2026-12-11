import { describe, expect, it } from 'vitest';
import type { V2GameState } from '@jokers-table/engine/v2';
import type { V2ClientAction } from '../src/v2protocol';
import { V2TableRoom } from '../src/v2room';

const FIXED_NOW = 1_000_000;

function makeRoom(options: { now?: () => number; grace?: number } = {}): V2TableRoom {
  return new V2TableRoom({
    code: 'V2TEST01',
    maxPlayers: 8,
    turnSeconds: 45,
    jokerSeeding: true,
    now: options.now ?? (() => FIXED_NOW),
    reconnectGraceMs: options.grace ?? 30_000,
  });
}

function fillLobby(room: V2TableRoom, names: readonly string[] = ['Mara', 'Cass', 'Theo', 'Iris']) {
  const created = room.createRoom(names[0] ?? 'Mara');
  if (!created.ok) throw new Error(created.error.message);
  const sessions = [created.session];
  for (const name of names.slice(1)) {
    const joined = room.join(name);
    if (!joined.ok) throw new Error(joined.error.message);
    sessions.push(joined.session);
  }
  for (const session of sessions) {
    const ready = room.readyState(session.seat, true);
    if (!ready.ok) throw new Error(ready.error.message);
  }
  return sessions;
}

function startFour(room: V2TableRoom): V2GameState {
  fillLobby(room);
  const start = room.start(room.host);
  if (!start.ok) throw new Error(`${start.error.code}: ${start.error.message}`);
  return start.state;
}

function pickHandCard(state: V2GameState, seatIndex: number, allowJoker = false): string {
  const seat = state.seats[seatIndex];
  if (!seat) throw new Error(`Missing seat ${seatIndex}`);
  const card = allowJoker ? seat.hand[0] : seat.hand.find((cardId) => cardId !== 'JOKER');
  if (!card) throw new Error('No eligible card');
  return card;
}

/** A deterministic legal-ish action for the current state. */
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
      if (!target) throw new Error('No hand-draw target');
      return { seat, action: { type: 'DRAW_FROM_HAND', targetSeat: target.seatIndex } };
    }
    case 'AWAITING_MATCH': {
      if (!state.pending || state.pending.type !== 'MATCH') throw new Error('Missing match pending');
      return { seat, action: { type: 'CHOOSE_MATCH', cardId: state.pending.options[0] as string } };
    }
    case 'AWAITING_DISCARD': {
      if (!state.pending || state.pending.type !== 'DISCARD') throw new Error('Missing discard pending');
      return { seat, action: { type: 'CHOOSE_DISCARD', cardId: state.pending.options[0] as string } };
    }
    default:
      throw new Error(`No bot action for phase ${state.phase}`);
  }
}

function advance(room: V2TableRoom, limit = 600): number {
  let steps = 0;
  while (room.getPhase() === 'PLAYING' && steps < limit) {
    const state = room.currentGame;
    if (!state) throw new Error('No game');
    if (state.phase === 'GAME_OVER') break;
    const step = nextAction(state);
    const result = room.act(step.seat, step.action, `bot-${steps}`, state.version);
    if (!result.applied) {
      throw new Error(
        `${step.action.type} rejected at ${state.phase}: ${result.error.code} ${result.error.message}`,
      );
    }
    steps += 1;
  }
  if (steps >= limit) throw new Error('Bot did not finish the game');
  return steps;
}

describe('V2TableRoom lobby', () => {
  it('starts only with four or more ready players', () => {
    const room = makeRoom();
    room.createRoom('Mara');
    room.join('Cass');
    room.join('Theo');
    room.readyState(0, true);
    room.readyState(1, true);
    room.readyState(2, true);
    const start = room.start(0);
    expect(start.ok).toBe(false);
    if (!start.ok) expect(start.error.code).toBe('INVALID_PLAYERS');

    const iris = room.join('Iris');
    expect(iris.ok).toBe(true);
    room.readyState(3, true);
    const started = room.start(0);
    expect(started.ok).toBe(true);
    if (started.ok) {
      expect(started.state.ruleset).toBe('v2');
      expect(started.state.phase).toBe('AWAITING_DRAW');
      expect(started.state.seats.filter((seat) => seat.status === 'ACTIVE')).toHaveLength(4);
    }
  });

  it('rejects stale versions and duplicate request ids without mutating state', () => {
    const room = makeRoom();
    const state = startFour(room);
    const active = state.activeSeat;
    const occupied = state.seats.filter((seat) => seat.status === 'ACTIVE').length;

    const stale = room.act(active, { type: 'DRAW_FROM_DECK' }, 'stale-1', state.version - 1);
    expect(stale.applied).toBe(false);
    if (!stale.applied) expect(stale.error.code).toBe('STALE_STATE');
    expect(room.currentGame?.version).toBe(state.version);

    const applied = room.act(active, { type: 'DRAW_FROM_DECK' }, 'request-1', state.version);
    expect(applied.applied).toBe(true);
    const versionAfter = room.currentGame?.version;

    const duplicate = room.act(active, { type: 'DRAW_FROM_DECK' }, 'request-1', versionAfter ?? 0);
    expect(duplicate.applied).toBe(false);
    if (!duplicate.applied) expect(duplicate.error.message).toBe('Duplicate request');

    const staleAfter = room.act(active, { type: 'DRAW_FROM_DECK' }, 'stale-2', state.version);
    expect(staleAfter.applied).toBe(false);
    if (!staleAfter.applied) expect(staleAfter.error.code).toBe('STALE_STATE');
    expect(room.currentGame?.version).toBe(versionAfter);
    expect(room.currentGame?.seats.filter((seat) => seat.status === 'ACTIVE')).toHaveLength(occupied);
  });

  it('holds a mid-game seat for reconnect and forfeits it after the grace window', () => {
    let now = FIXED_NOW;
    const room = makeRoom({ now: () => now, grace: 30_000 });
    const sessions = fillLobby(room);
    const start = room.start(room.host);
    expect(start.ok).toBe(true);
    const seat = sessions[1]?.seat ?? -1;
    const playerId = sessions[1]?.playerId ?? '';
    const token = sessions[1]?.reconnectToken ?? '';

    room.disconnect(seat);
    expect(room.getPhase()).toBe('PLAYING');
    expect(room.sessionsList.find((entry) => entry.seat === seat)?.connected).toBe(false);
    expect(room.currentGame?.seats[seat]?.status).toBe('ACTIVE');

    const reconnected = room.reconnect(token);
    expect(reconnected.ok).toBe(true);
    if (reconnected.ok) expect(reconnected.session.playerId).toBe(playerId);

    room.disconnect(seat);
    now += 30_001;
    const updates = room.sweepDisconnected(now);
    expect(updates.length).toBe(1);
    expect(room.sessionsList.some((entry) => entry.seat === seat)).toBe(false);
    expect(room.currentGame?.seats[seat]?.status).toBe('LEFT');
  });

  it('runs a complete four-player game to a terminal result', () => {
    const room = makeRoom();
    startFour(room);
    const steps = advance(room);
    expect(steps).toBeGreaterThan(5);
    const final = room.currentGame;
    expect(final?.phase).toBe('GAME_OVER');
    expect(['LAST_WITH_JOKER', 'SHOWDOWN', 'DRAW']).toContain(final?.endReason);
  });
});

describe('V2TableRoom privacy', () => {
  it('redacts opponent hands, resources and the Joker holder', () => {
    const room = makeRoom();
    const state = startFour(room);
    const active = state.activeSeat;
    const holder = state.jokerHolderSeat;
    const viewer = room.snapshotFor(active);
    expect(viewer?.you?.hand).toHaveLength(5);
    expect(viewer?.you?.resources).toEqual({ resolve: 2, influence: 3 });
    for (const seat of viewer?.seats ?? []) {
      expect(seat).not.toHaveProperty('hand');
      expect(seat).not.toHaveProperty('resources');
    }
    if (holder === active) expect(viewer?.jokerHolderSeat).toBe(active);
    else expect(viewer?.jokerHolderSeat).toBeNull();

    const spectator = room.snapshotFor(null);
    expect(spectator?.you).toBeNull();
    expect(spectator?.jokerHolderSeat).toBeNull();
    expect(spectator?.negotiations).toHaveLength(0);
  });

  it('keeps open negotiations and consent participant-private', () => {
    const room = makeRoom();
    const state = startFour(room);
    const active = state.activeSeat;
    const target = state.seats.find(
      (seat) => seat.status === 'ACTIVE' && seat.seatIndex !== active,
    );
    if (!target) throw new Error('No target');
    const outsider = state.seats.find(
      (seat) => seat.status === 'ACTIVE' && seat.seatIndex !== active && seat.seatIndex !== target.seatIndex,
    );
    if (!outsider) throw new Error('No outsider');

    const offered = pickHandCard(state, active);
    const requested = pickHandCard(state, target.seatIndex);
    const proposed = room.act(
      active,
      { type: 'PROPOSE_NEGOTIATION', targetSeat: target.seatIndex, offeredCardId: offered, requestedCardId: requested },
      'neg-1',
      state.version,
    );
    expect(proposed.applied).toBe(true);
    if (!proposed.applied) return;
    expect(proposed.state.negotiations[0]?.status).toBe('PENDING');

    const outsiderView = room.snapshotFor(outsider.seatIndex);
    expect(outsiderView?.negotiations).toHaveLength(0);
    const outsiderEvents = room.redactEventsFor(proposed.events, outsider.seatIndex);
    expect(outsiderEvents.every((event) => Object.keys(event.payload).length === 0)).toBe(true);

    const targetView = room.snapshotFor(target.seatIndex);
    expect(targetView?.negotiations[0]?.offeredCard).toBe(offered);
    expect(targetView?.negotiations[0]?.requestedCard).toBe(requested);

    const consented = room.act(
      target.seatIndex,
      {
        type: 'RESPOND_NEGOTIATION',
        proposalId: proposed.state.negotiations[0]?.proposalId ?? '',
        response: 'ACCEPT',
        returnCardId: requested,
      },
      'neg-2',
      proposed.state.version,
    );
    expect(consented.applied).toBe(true);
    if (!consented.applied) return;
    expect(consented.state.negotiations[0]?.status).toBe('CONSENTED');
    expect(room.snapshotFor(outsider.seatIndex)?.negotiations).toHaveLength(0);

    // Play the active turn out; execution happens after claim judgement and
    // before the victory check, so the accepted swap becomes public here.
    let guard = 0;
    while (
      room.getPhase() === 'PLAYING' &&
      room.currentGame?.negotiations[0]?.status === 'CONSENTED' &&
      guard < 40
    ) {
      const current = room.currentGame;
      if (!current) break;
      const step = nextAction(current);
      const result = room.act(step.seat, step.action, `neg-turn-${guard}`, current.version);
      expect(result.applied).toBe(true);
      guard += 1;
    }
    expect(room.currentGame?.negotiations[0]?.status).toBe('ACCEPTED');
  });
});

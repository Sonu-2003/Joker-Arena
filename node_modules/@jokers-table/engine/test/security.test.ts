import { describe, expect, it } from 'vitest';
import {
  createGame,
  redactEvents,
  redactState,
  reduce,
} from '../src/index.js';
import { act, attempt, buildState, PLAYERS, startGame } from './helpers.js';

describe('state redaction', () => {
  it('never sends an opponent hand or the seed before game over', () => {
    const state = startGame(3, 'redaction');
    const view = redactState(state, 0);
    const json = JSON.stringify(view);

    for (const seat of state.seats) {
      if (seat.seatIndex === 0 || seat.status === 'EMPTY') continue;
      for (const cardId of seat.hand) {
        expect(json).not.toContain(`"${cardId}"`);
      }
    }
    expect(view.you?.hand).toEqual(state.seats[0]?.hand);
    expect(view.seed).toBeNull();
    expect(view.revealedHands).toBeNull();
    expect(view.jokerHolderSeat === 0 || view.jokerHolderSeat === null).toBe(true);
  });

  it('shows pending choices and the drawn card only to the active player', () => {
    const state = buildState({
      activeSeat: 0,
      hands: {
        0: ['2C', '3D', '5H', '6S', 'JOKER'],
        1: ['9C', '9D', '9H', '9S', '10C'],
        2: ['10D', '10H', '10S', 'QC', 'QD'],
      },
      drawOrder: ['4H'],
      phase: 'AWAITING_DRAW',
    });
    const player = state.seats[0]?.playerId;
    if (!player) throw new Error('missing player');
    const active = act(state, player, { type: 'DRAW_FROM_DECK' });

    const own = redactState(active, 0);
    expect(own.drawn?.cardId).toBe('4H');
    expect(own.pending?.options).toContain('4H');

    const opponent = redactState(active, 1);
    expect(opponent.drawn).toBeNull();
    expect(opponent.pending).toBeNull();
    expect(JSON.stringify(opponent)).not.toContain('"4H"');
  });

  it('reveals hands and the seed only at game over', () => {
    const initial = buildState({
      players: 2,
      occupied: [0, 1],
      activeSeat: 0,
      hands: { 0: ['JOKER', '2C'], 1: ['5H'] },
      seed: 'showdown-seed',
      phase: 'AWAITING_TARGET',
      discardRemainder: true,
    });
    const player = initial.seats[0]?.playerId;
    if (!player) throw new Error('missing player');
    const afterDraw = act(initial, player, { type: 'DRAW_FROM_HAND', targetSeat: 1 });
    const over = act(afterDraw, player, { type: 'CHOOSE_DISCARD', cardId: '5H' });
    const view = redactState(over, 1);

    expect(view.seed).toBe(over.seed);
    expect(view.revealedHands).not.toBeNull();
    expect(view.revealedHands?.find((entry) => entry.seat === 0)?.hand).toContain('JOKER');
    expect(view.jokerHolderSeat).toBe(0);
  });
});

describe('event privacy', () => {
  it('filters private HAND_DEALT and draw payloads per seat', () => {
    const created = createGame({
      players: PLAYERS.slice(0, 3),
      seed: 'event-privacy',
      tableId: 'privacy-table',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const forSeat0 = redactEvents(created.events, 0);
    expect(forSeat0.filter((event) => event.type === 'HAND_DEALT')).toHaveLength(1);
    expect(forSeat0.find((event) => event.type === 'HAND_DEALT')?.seat).toBe(0);

    const dealtPayloads = forSeat0
      .filter((event) => event.type === 'HAND_DEALT')
      .map((event) => JSON.stringify(event.payload));
    for (const seat of [1, 2]) {
      const hand = created.state.seats[seat]?.hand ?? [];
      for (const cardId of hand) {
        for (const payload of dealtPayloads) expect(payload).not.toContain(cardId);
      }
    }
  });
});

describe('server-side validation', () => {
  it('does not mutate state when an action is rejected', () => {
    const state = startGame(3, 'rejections');
    const before = JSON.stringify(state);

    const result = attempt(state, state.seats[1]?.playerId ?? '', { type: 'DRAW_FROM_DECK' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('NOT_YOUR_TURN');
    expect(JSON.stringify(state)).toBe(before);
  });

  it('rejects stale versions', () => {
    const state = startGame(3, 'stale');
    const result = reduce(
      state,
      {
        type: 'DRAW_FROM_DECK',
        playerId: state.seats[state.activeSeat]?.playerId ?? '',
        expectedVersion: state.version + 1,
      },
      { now: 1_000 },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('STALE_STATE');
  });

  it('increments the version exactly once per accepted action', () => {
    const state = startGame(3, 'versions');
    const player = state.seats[state.activeSeat]?.playerId ?? '';
    const result = reduce(state, {
      type: 'DRAW_FROM_DECK',
      playerId: player,
      expectedVersion: state.version,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.state.version).toBe(state.version + 1);
  });
});

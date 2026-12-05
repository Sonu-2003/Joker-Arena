import { describe, expect, it } from 'vitest';
import { act, attempt, buildState, playerOf } from './helpers.js';

function tableWith(activeSeat: number, round = 1) {
  return buildState({
    activeSeat,
    round,
    hands: {
      0: ['2C', '3D', '5H', '6S', 'JOKER'],
      1: ['9C', '9D', '9H', '9S', '10C'],
      2: ['10D', '10H', '10S', 'QC', 'QD'],
    },
    drawOrder: ['4H'],
    phase: 'AWAITING_DRAW',
  });
}

describe('turn progression', () => {
  it('moves clockwise and increments the turn number', () => {
    const initial = tableWith(0);
    const player = playerOf(initial, 0);
    const awaiting = act(initial, player, { type: 'DRAW_FROM_DECK' }, 5_000);
    const state = act(awaiting, player, { type: 'CHOOSE_DISCARD', cardId: '4H' }, 5_000);

    expect(state.activeSeat).toBe(1);
    expect(state.turnNumber).toBe(2);
    expect(state.round).toBe(1);
    expect(state.phase).toBe('AWAITING_DRAW');
    expect(state.source).toBe('DECK');
    expect(state.deadlineAt).toBe(5_000 + 48_000);
  });

  it('increments the round when the search wraps past the last seat', () => {
    const initial = tableWith(2);
    const player = playerOf(initial, 2);
    const awaiting = act(initial, player, { type: 'DRAW_FROM_DECK' });
    const state = act(awaiting, player, { type: 'CHOOSE_DISCARD', cardId: '4H' });

    expect(state.activeSeat).toBe(0);
    expect(state.round).toBe(2);
    expect(state.turnNumber).toBe(2);
  });

  it('switches to hand draws once the last deck card has been drawn', () => {
    const initial = buildState({
      activeSeat: 0,
      hands: {
        0: ['2C', '3D', '5H', '6S', 'JOKER'],
        1: ['9C', '9D', '9H', '9S', '10C'],
        2: ['10D', '10H', '10S', 'QC', 'QD'],
      },
      drawOrder: ['4H'],
      discardRemainder: true,
      phase: 'AWAITING_DRAW',
    });
    expect(initial.deck).toHaveLength(1);

    const player = playerOf(initial, 0);
    const awaiting = act(initial, player, { type: 'DRAW_FROM_DECK' });
    const state = act(awaiting, player, { type: 'CHOOSE_DISCARD', cardId: '4H' });

    expect(state.deck).toHaveLength(0);
    expect(state.phase).toBe('AWAITING_TARGET');
    expect(state.source).toBe('HAND');
  });

  it('rejects a deck draw when the deck is empty and a hand draw is required', () => {
    const initial = buildState({
      activeSeat: 0,
      hands: {
        0: ['2C', '3D', '5H', '6S', 'JOKER'],
        1: ['9C', '9D', '9H', '9S', '10C'],
        2: ['10D', '10H', '10S', 'QC', 'QD'],
      },
      discardRemainder: true,
      phase: 'AWAITING_TARGET',
    });
    const result = attempt(initial, playerOf(initial, 0), { type: 'DRAW_FROM_DECK' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('WRONG_PHASE');
  });

  it('rejects actions from a player who is not active', () => {
    const initial = tableWith(0);
    const result = attempt(initial, playerOf(initial, 1), { type: 'DRAW_FROM_DECK' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('NOT_YOUR_TURN');
  });

  it('rejects self-targeting and empty targets on a hand draw', () => {
    const base = buildState({
      activeSeat: 0,
      hands: {
        0: ['2C', '3D', '5H', '6S', 'JOKER'],
        1: ['9C'],
        2: ['10D', '10H', '10S', 'QC', 'QD'],
      },
      eliminated: [1],
      discardRemainder: true,
      phase: 'AWAITING_TARGET',
    });
    const player = playerOf(base, 0);

    const self = attempt(base, player, { type: 'DRAW_FROM_HAND', targetSeat: 0 });
    expect(self.ok).toBe(false);
    if (!self.ok) expect(self.error.code).toBe('TARGET_INVALID');

    const empty = attempt(base, player, { type: 'DRAW_FROM_HAND', targetSeat: 1 });
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.error.code).toBe('TARGET_INVALID');

    const valid = act(base, player, { type: 'DRAW_FROM_HAND', targetSeat: 2 });
    expect(valid.drawn).not.toBeNull();
  });
});

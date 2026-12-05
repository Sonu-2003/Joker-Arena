import { describe, expect, it } from 'vitest';
import { act, attempt, buildState, playerOf } from './helpers.js';

const BASE_HANDS = {
  0: ['7C', '2D', '3H', '4S', '5C'],
  1: ['AS', 'AD', 'AH', 'AC', '6C'],
  2: ['8C', '8D', '8H', '8S', '9C'],
} as const;

describe('pair detection and removal', () => {
  it('auto-resolves a single match against the newly drawn card', () => {
    const initial = buildState({
      activeSeat: 0,
      hands: BASE_HANDS,
      drawOrder: ['7D'],
      phase: 'AWAITING_DRAW',
    });
    const state = act(initial, playerOf(initial, 0), { type: 'DRAW_FROM_DECK' });

    expect(state.discard).toHaveLength(2);
    expect(state.discard.map((entry) => entry.cardId).sort()).toEqual(['7C', '7D']);
    expect(state.discard[0]?.reason).toBe('MATCH');
    expect(state.discard[0]?.pairId).toBe(state.discard[1]?.pairId);
    expect(state.seats[0]?.hand).not.toContain('7C');
    expect(state.seats[0]?.hand).toHaveLength(4);
    expect(state.phase).toBe('AWAITING_DRAW');
    expect(state.activeSeat).toBe(1);
  });

  it('asks the player to choose when several cards match', () => {
    const initial = buildState({
      activeSeat: 0,
      hands: {
        0: ['7C', '7S', '2D', '3H', '4S'],
        1: BASE_HANDS[1],
        2: BASE_HANDS[2],
      },
      drawOrder: ['7D'],
      phase: 'AWAITING_DRAW',
    });
    const player = playerOf(initial, 0);
    const awaiting = act(initial, player, { type: 'DRAW_FROM_DECK' });

    expect(awaiting.phase).toBe('AWAITING_MATCH');
    expect(awaiting.pending).toEqual({ type: 'MATCH', options: ['7C', '7S'] });

    const rejected = attempt(awaiting, player, { type: 'CHOOSE_MATCH', cardId: '2D' });
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) expect(rejected.error.code).toBe('CARD_NOT_AN_OPTION');

    const resolved = act(awaiting, player, { type: 'CHOOSE_MATCH', cardId: '7S' });
    expect(resolved.seats[0]?.hand).toEqual(['7C', '2D', '3H', '4S']);
    expect(resolved.discard.map((entry) => entry.cardId).sort()).toEqual(['7D', '7S']);
    expect(resolved.discard[0]?.pairId).toBe(resolved.discard[1]?.pairId);
    expect(resolved.phase).toBe('AWAITING_DRAW');
  });

  it('accepts either matching card when the player chooses', () => {
    const initial = buildState({
      activeSeat: 0,
      hands: {
        0: ['7C', '7S', '2D', '3H', '4S'],
        1: BASE_HANDS[1],
        2: BASE_HANDS[2],
      },
      drawOrder: ['7D'],
      phase: 'AWAITING_DRAW',
    });
    const awaiting = act(initial, playerOf(initial, 0), { type: 'DRAW_FROM_DECK' });
    const resolved = act(awaiting, playerOf(initial, 0), { type: 'CHOOSE_MATCH', cardId: '7C' });
    expect(resolved.discard.map((entry) => entry.cardId).sort()).toEqual(['7C', '7D']);
  });
});

describe('no-match discard selection', () => {
  it('offers every non-Joker card, including the drawn card', () => {
    const initial = buildState({
      activeSeat: 0,
      hands: BASE_HANDS,
      drawOrder: ['9H'],
      phase: 'AWAITING_DRAW',
    });
    const awaiting = act(initial, playerOf(initial, 0), { type: 'DRAW_FROM_DECK' });
    expect(awaiting.phase).toBe('AWAITING_DISCARD');
    expect(awaiting.pending).toEqual({
      type: 'DISCARD',
      options: ['7C', '2D', '3H', '4S', '5C', '9H'],
    });
    expect(awaiting.pending?.options).not.toContain('JOKER');
  });

  it('discards a hand card and keeps the drawn card', () => {
    const initial = buildState({
      activeSeat: 0,
      hands: BASE_HANDS,
      drawOrder: ['9H'],
      phase: 'AWAITING_DRAW',
    });
    const player = playerOf(initial, 0);
    const awaiting = act(initial, player, { type: 'DRAW_FROM_DECK' });
    const resolved = act(awaiting, player, { type: 'CHOOSE_DISCARD', cardId: '4S' });

    expect(resolved.seats[0]?.hand).toEqual(['7C', '2D', '3H', '5C', '9H']);
    expect(resolved.discard.map((entry) => entry.cardId)).toEqual(['4S']);
    expect(resolved.discard[0]?.reason).toBe('NO_MATCH');
  });

  it('allows discarding the drawn card, leaving the hand unchanged', () => {
    const initial = buildState({
      activeSeat: 0,
      hands: BASE_HANDS,
      drawOrder: ['9H'],
      phase: 'AWAITING_DRAW',
    });
    const player = playerOf(initial, 0);
    const awaiting = act(initial, player, { type: 'DRAW_FROM_DECK' });
    const resolved = act(awaiting, player, { type: 'CHOOSE_DISCARD', cardId: '9H' });

    expect(resolved.seats[0]?.hand).toEqual(['7C', '2D', '3H', '4S', '5C']);
    expect(resolved.discard.map((entry) => entry.cardId)).toEqual(['9H']);
  });

  it('rejects a card that was not offered and never discards the Joker', () => {
    const initial = buildState({
      activeSeat: 0,
      hands: BASE_HANDS,
      drawOrder: ['JOKER'],
      phase: 'AWAITING_DRAW',
    });
    const player = playerOf(initial, 0);
    const awaiting = act(initial, player, { type: 'DRAW_FROM_DECK' });
    expect(awaiting.pending?.options).not.toContain('JOKER');

    const rejected = attempt(awaiting, player, { type: 'CHOOSE_DISCARD', cardId: 'JOKER' });
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) expect(rejected.error.code).toBe('CARD_NOT_AN_OPTION');

    const foreign = attempt(awaiting, player, { type: 'CHOOSE_DISCARD', cardId: 'AS' });
    expect(foreign.ok).toBe(false);
    if (!foreign.ok) expect(foreign.error.code).toBe('CARD_NOT_AN_OPTION');
  });
});

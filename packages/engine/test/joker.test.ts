import { describe, expect, it } from 'vitest';
import { act, buildState, playerOf, seedPicking } from './helpers.js';

describe('Joker custody', () => {
  it('transfers the Joker from a hand, eliminates the holder, and discards their decoys', () => {
    const seed = seedPicking(1, 2);
    const initial = buildState({
      activeSeat: 0,
      hands: {
        0: ['2C', '3D', '5H', '6S', '8C'],
        1: ['4H', 'JOKER'],
        2: ['9C', '9D', '9H', '9S', '10C'],
      },
      seed,
      phase: 'AWAITING_TARGET',
      discardRemainder: true,
    });

    const player = playerOf(initial, 0);
    const afterDraw = act(initial, player, { type: 'DRAW_FROM_HAND', targetSeat: 1 });

    expect(afterDraw.seats[1]?.status).toBe('ELIMINATED');
    expect(afterDraw.seats[1]?.eliminationReason).toBe('JOKER_TAKEN');
    expect(afterDraw.seats[1]?.hand).toEqual([]);
    expect(afterDraw.discard.some((entry) => entry.cardId === '4H' && entry.reason === 'ELIMINATION')).toBe(true);
    expect(afterDraw.seats[0]?.hand).toContain('JOKER');
    expect(afterDraw.jokerHolderSeat).toBe(0);
    expect(afterDraw.phase).toBe('AWAITING_DISCARD');
    expect(afterDraw.pending?.options).toEqual(['2C', '3D', '5H', '6S', '8C']);

    const afterDiscard = act(afterDraw, player, { type: 'CHOOSE_DISCARD', cardId: '2C' });
    expect(afterDiscard.seats[0]?.hand).toHaveLength(5);
    expect(afterDiscard.seats[0]?.hand).toContain('JOKER');
    expect(afterDiscard.activeSeat).toBe(2);
    expect(afterDiscard.phase).toBe('AWAITING_TARGET');
    expect(afterDiscard.source).toBe('HAND');
  });

  it('wins immediately when stealing the last opponent’s only card, before any discard', () => {
    const seed = seedPicking(0, 1);
    const initial = buildState({
      players: 2,
      occupied: [0, 1],
      activeSeat: 0,
      hands: {
        0: ['2C', '3D', '5H', '6S', '8C'],
        1: ['JOKER'],
      },
      seed,
      phase: 'AWAITING_TARGET',
      discardRemainder: true,
    });
    const discardBefore = initial.discard.length;

    const state = act(initial, playerOf(initial, 0), { type: 'DRAW_FROM_HAND', targetSeat: 1 });

    expect(state.phase).toBe('GAME_OVER');
    expect(state.winnerSeat).toBe(0);
    expect(state.endReason).toBe('LAST_WITH_JOKER');
    expect(state.pending).toBeNull();
    expect(state.jokerHolderSeat).toBe(0);
    expect(state.discard).toHaveLength(discardBefore);
  });

  it('makes the drawer the holder when the Joker comes from the deck', () => {
    const initial = buildState({
      activeSeat: 0,
      hands: {
        0: ['2C', '3D', '5H', '6S', '8C'],
        1: ['4H', '9C', '9D', '9H', '9S'],
        2: ['10C', '10D', '10H', '10S', 'QC'],
      },
      drawOrder: ['JOKER'],
      phase: 'AWAITING_DRAW',
    });

    const player = playerOf(initial, 0);
    const afterDraw = act(initial, player, { type: 'DRAW_FROM_DECK' });
    expect(afterDraw.jokerHolderSeat).toBe(0);
    expect(afterDraw.seats[0]?.hand).toContain('JOKER');
    expect(afterDraw.phase).toBe('AWAITING_DISCARD');
    expect(afterDraw.pending?.options).not.toContain('JOKER');

    const afterDiscard = act(afterDraw, player, { type: 'CHOOSE_DISCARD', cardId: '8C' });
    expect(afterDiscard.seats[0]?.hand).toHaveLength(5);
    expect(afterDiscard.seats[0]?.hand).toContain('JOKER');
  });

  it('leaves a Joker-only holder alive after drawing and shedding an ordinary card', () => {
    const initial = buildState({
      activeSeat: 0,
      hands: {
        0: ['JOKER'],
        1: ['4H', '9C', '9D', '9H', '9S'],
        2: ['10C', '10D', '10H', '10S', 'QC'],
      },
      drawOrder: ['6D'],
      phase: 'AWAITING_DRAW',
    });
    const player = playerOf(initial, 0);
    const afterDraw = act(initial, player, { type: 'DRAW_FROM_DECK' });
    expect(afterDraw.phase).toBe('AWAITING_DISCARD');
    expect(afterDraw.pending?.options).toEqual(['6D']);

    const afterDiscard = act(afterDraw, player, { type: 'CHOOSE_DISCARD', cardId: '6D' });
    expect(afterDiscard.seats[0]?.status).toBe('ACTIVE');
    expect(afterDiscard.seats[0]?.hand).toEqual(['JOKER']);
    expect(afterDiscard.activeSeat).toBe(1);
  });
});

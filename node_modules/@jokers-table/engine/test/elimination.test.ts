import { describe, expect, it } from 'vitest';
import { act, buildState, playerOf } from './helpers.js';

describe('zero-card elimination', () => {
  it('eliminates a player who matches away their last card', () => {
    const initial = buildState({
      activeSeat: 0,
      hands: {
        0: ['6D'],
        1: ['AS', 'AD', 'AH', 'AC', 'JOKER'],
        2: ['8C', '8D', '8H', '8S', '9C'],
      },
      drawOrder: ['6C'],
      phase: 'AWAITING_DRAW',
    });
    const state = act(initial, playerOf(initial, 0), { type: 'DRAW_FROM_DECK' });

    expect(state.seats[0]?.status).toBe('ELIMINATED');
    expect(state.seats[0]?.hand).toEqual([]);
    expect(state.seats[0]?.eliminationReason).toBe('ZERO_CARDS');
    expect(state.discard.map((entry) => entry.cardId).sort()).toEqual(['6C', '6D']);
    expect(state.activeSeat).toBe(1);
    expect(state.phase).toBe('AWAITING_DRAW');
  });

  it('eliminates a target when their last normal card is drawn away', () => {
    const initial = buildState({
      activeSeat: 0,
      hands: {
        0: ['2C', '3D', '5H', '6S', 'JOKER'],
        1: ['8S'],
        2: ['9C', '9D', '9H', '9S', '10C'],
      },
      seed: 'draw-last-card',
      phase: 'AWAITING_TARGET',
      discardRemainder: true,
    });
    const player = playerOf(initial, 0);
    const afterDraw = act(initial, player, { type: 'DRAW_FROM_HAND', targetSeat: 1 });

    expect(afterDraw.seats[1]?.status).toBe('ELIMINATED');
    expect(afterDraw.seats[1]?.eliminationReason).toBe('ZERO_CARDS');
    expect(afterDraw.seats[1]?.hand).toEqual([]);
    expect(afterDraw.phase).toBe('AWAITING_DISCARD');
    expect(afterDraw.seats[0]?.hand).toHaveLength(5);

    const afterDiscard = act(afterDraw, player, { type: 'CHOOSE_DISCARD', cardId: '8S' });
    expect(afterDiscard.activeSeat).toBe(2);
  });

  it('skips eliminated seats when advancing the turn', () => {
    const initial = buildState({
      activeSeat: 0,
      hands: {
        0: ['2C', '3D', '5H', '6S', 'JOKER'],
        1: [],
        2: ['9C', '9D', '9H', '9S', '10C'],
      },
      eliminated: [1],
      drawOrder: ['4H'],
      phase: 'AWAITING_DRAW',
    });
    const player = playerOf(initial, 0);
    const awaiting = act(initial, player, { type: 'DRAW_FROM_DECK' });
    const state = act(awaiting, player, { type: 'CHOOSE_DISCARD', cardId: '4H' });
    expect(state.activeSeat).toBe(2);
  });
});

describe('forfeit and Joker custody', () => {
  it('transfers the Joker to the next active seat without eliminating the receiver', () => {
    const initial = buildState({
      activeSeat: 0,
      hands: {
        0: ['JOKER', '2C'],
        1: ['4H', '9C', '9D', '9H', '9S'],
        2: ['10C', '10D', '10H', '10S', 'QC'],
      },
      drawOrder: ['6D'],
      phase: 'AWAITING_DRAW',
    });

    const state = act(initial, playerOf(initial, 0), { type: 'FORFEIT' });

    expect(state.seats[0]?.status).toBe('LEFT');
    expect(state.seats[0]?.eliminationReason).toBe('FORFEIT');
    expect(state.seats[0]?.hand).toEqual([]);
    expect(state.discard.some((entry) => entry.cardId === '2C' && entry.reason === 'FORFEIT')).toBe(true);
    expect(state.seats[1]?.status).toBe('ACTIVE');
    expect(state.seats[1]?.hand).toContain('JOKER');
    expect(state.jokerHolderSeat).toBe(1);
    expect(state.activeSeat).toBe(1);
    expect(state.phase).toBe('AWAITING_DRAW');
  });

  it('does not transfer the Joker when the leaver did not hold it', () => {
    const initial = buildState({
      activeSeat: 0,
      hands: {
        0: ['2C', '3D'],
        1: ['JOKER', '9C', '9D', '9H', '9S'],
        2: ['10C', '10D', '10H', '10S', 'QC'],
      },
      drawOrder: ['6D'],
      phase: 'AWAITING_DRAW',
    });
    const state = act(initial, playerOf(initial, 0), { type: 'FORFEIT' });

    expect(state.jokerHolderSeat).toBe(1);
    expect(state.seats[1]?.hand).toContain('JOKER');
    expect(state.seats[1]?.status).toBe('ACTIVE');
    expect(state.activeSeat).toBe(1);
  });

  it('abandons the table when the last active player forfeits the Joker', () => {
    const initial = buildState({
      players: 2,
      occupied: [0, 1],
      activeSeat: 0,
      hands: {
        0: ['JOKER', '2C'],
        1: [],
      },
      eliminated: [1],
      drawOrder: ['6D'],
      phase: 'AWAITING_DRAW',
    });
    const state = act(initial, playerOf(initial, 0), { type: 'FORFEIT' });
    expect(state.phase).toBe('GAME_OVER');
    expect(state.status).toBe('ABANDONED');
    expect(state.endReason).toBe('ABANDONED');
    expect(state.winnerSeat).toBeNull();
  });
});

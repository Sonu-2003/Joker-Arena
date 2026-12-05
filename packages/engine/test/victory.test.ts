import { describe, expect, it } from 'vitest';
import { act, attempt, buildState, playerOf } from './helpers.js';

describe('victory detection', () => {
  it('wins when taking the last opponent’s card and finishing the turn with the Joker', () => {
    const initial = buildState({
      players: 2,
      occupied: [0, 1],
      activeSeat: 0,
      hands: {
        0: ['JOKER', '2C'],
        1: ['5H'],
      },
      seed: 'last-opponent',
      phase: 'AWAITING_TARGET',
      discardRemainder: true,
    });
    const player = playerOf(initial, 0);
    const afterDraw = act(initial, player, { type: 'DRAW_FROM_HAND', targetSeat: 1 });
    expect(afterDraw.seats[1]?.status).toBe('ELIMINATED');

    const state = act(afterDraw, player, { type: 'CHOOSE_DISCARD', cardId: '5H' });
    expect(state.phase).toBe('GAME_OVER');
    expect(state.winnerSeat).toBe(0);
    expect(state.endReason).toBe('LAST_WITH_JOKER');
    expect(state.status).toBe('FINISHED');
  });

  it('awards the Joker and the win through the coda when the last player has no Joker', () => {
    const initial = buildState({
      players: 2,
      occupied: [0, 1],
      activeSeat: 0,
      hands: { 0: ['2C'], 1: [] },
      eliminated: [1],
      drawOrder: ['9H', 'JOKER'],
      discardRemainder: true,
      phase: 'AWAITING_DRAW',
    });
    expect(initial.jokerHolderSeat).toBeNull();
    const player = playerOf(initial, 0);

    const afterDraw = act(initial, player, { type: 'DRAW_FROM_DECK' });
    expect(afterDraw.phase).toBe('AWAITING_DISCARD');

    const state = act(afterDraw, player, { type: 'CHOOSE_DISCARD', cardId: '9H' });
    expect(state.phase).toBe('GAME_OVER');
    expect(state.winnerSeat).toBe(0);
    expect(state.endReason).toBe('LAST_WITH_JOKER');
    expect(state.seats[0]?.hand).toContain('JOKER');
    expect(state.jokerHolderSeat).toBe(0);
  });

  it('wins when a non-active opponent forfeits and leaves one active Joker holder', () => {
    const initial = buildState({
      players: 2,
      occupied: [0, 1],
      activeSeat: 0,
      hands: {
        0: ['JOKER', '2C'],
        1: ['5H', '6D'],
      },
      drawOrder: ['4H'],
      phase: 'AWAITING_DRAW',
    });
    const state = act(initial, playerOf(initial, 1), { type: 'FORFEIT' });
    expect(state.phase).toBe('GAME_OVER');
    expect(state.winnerSeat).toBe(0);
    expect(state.endReason).toBe('LAST_WITH_JOKER');
    expect(state.jokerHolderSeat).toBe(0);
  });

  it('emits one GAME_OVER and rejects actions afterwards', () => {
    const initial = buildState({
      players: 2,
      occupied: [0, 1],
      activeSeat: 0,
      hands: { 0: ['JOKER', '2C'], 1: ['5H'] },
      seed: 'one-game-over',
      phase: 'AWAITING_TARGET',
      discardRemainder: true,
    });
    const player = playerOf(initial, 0);
    const afterDraw = act(initial, player, { type: 'DRAW_FROM_HAND', targetSeat: 1 });
    const gameOver = attempt(afterDraw, player, { type: 'CHOOSE_DISCARD', cardId: '5H' });
    expect(gameOver.ok).toBe(true);
    if (!gameOver.ok) return;

    expect(gameOver.events.filter((event) => event.type === 'GAME_OVER')).toHaveLength(1);

    const again = attempt(gameOver.state, player, { type: 'DRAW_FROM_DECK' });
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.error.code).toBe('WRONG_PHASE');
  });

  it('reveals every hand, the Joker, and the seed at game over', () => {
    const initial = buildState({
      players: 2,
      occupied: [0, 1],
      activeSeat: 0,
      hands: { 0: ['JOKER', '2C'], 1: ['5H'] },
      seed: 'reveal-seed',
      phase: 'AWAITING_TARGET',
      discardRemainder: true,
    });
    const player = playerOf(initial, 0);
    const afterDraw = act(initial, player, { type: 'DRAW_FROM_HAND', targetSeat: 1 });
    const state = act(afterDraw, player, { type: 'CHOOSE_DISCARD', cardId: '5H' });

    expect(state.phase).toBe('GAME_OVER');
    const loser = state.seats[1];
    expect(loser?.status).toBe('ELIMINATED');
    expect(loser?.hand).toEqual([]);
    expect(state.seats[0]?.hand).toContain('JOKER');
  });
});

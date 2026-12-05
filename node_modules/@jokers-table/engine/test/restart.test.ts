import { describe, expect, it } from 'vitest';
import { act, buildState, playerOf } from './helpers.js';
import { createGame, restartGame } from '../src/index.js';

function finishedGame() {
  const initial = buildState({
    players: 3,
    occupied: [0, 1, 2],
    eliminated: [2],
    activeSeat: 0,
    hands: { 0: ['JOKER', '2C'], 1: ['5H'], 2: [] },
    seed: 'rematch-source',
    phase: 'AWAITING_TARGET',
    discardRemainder: true,
  });
  const player = playerOf(initial, 0);
  const afterDraw = act(initial, player, { type: 'DRAW_FROM_HAND', targetSeat: 1 });
  return act(afterDraw, player, { type: 'CHOOSE_DISCARD', cardId: '5H' });
}

describe('rematch', () => {
  it('keeps seats, resets cards, and uses a new seed', () => {
    const over = finishedGame();
    expect(over.phase).toBe('GAME_OVER');
    const oldSeed = over.seed;
    const result = restartGame(over, { seed: 'rematch-seed', now: 9_000 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const next = result.state;
    expect(next.phase).toBe('AWAITING_DRAW');
    expect(next.status).toBe('PLAYING');
    expect(next.discard).toHaveLength(0);
    expect(next.winnerSeat).toBeNull();
    expect(next.endReason).toBeNull();
    expect(next.seed).not.toBe(oldSeed);
    expect(next.version).toBe(over.version + 1);
    expect(result.events.some((event) => event.type === 'REMATCH_STARTED')).toBe(true);

    for (const seat of next.seats) {
      if (seat.status === 'EMPTY') continue;
      expect(seat.hand).toHaveLength(5);
      expect(seat.status).toBe('ACTIVE');
    }
    expect(next.seats[0]?.playerId).toBe(over.seats[0]?.playerId);
    expect(next.seats[1]?.playerId).toBe(over.seats[1]?.playerId);
  });

  it('rejects a rematch before the game is over', () => {
    const live = buildState({
      activeSeat: 0,
      hands: {
        0: ['2C', '3D', '5H', '6S', 'JOKER'],
        1: ['9C', '9D', '9H', '9S', '10C'],
        2: ['10D', '10H', '10S', 'QC', 'QD'],
      },
      drawOrder: ['4H'],
      phase: 'AWAITING_DRAW',
    });
    const result = restartGame(live, { seed: 'too-early' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('WRONG_PHASE');
  });
});

describe('determinism', () => {
  it('produces identical state for the same seed and actions', () => {
    const first = createGame({ players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }], seed: 'deterministic' });
    const second = createGame({ players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }], seed: 'deterministic' });
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(first.state).toEqual(second.state);

    const player = first.state.seats[first.state.activeSeat]?.playerId ?? '';
    const firstNext = act(first.state, player, { type: 'DRAW_FROM_DECK' });
    const secondNext = act(second.state, player, { type: 'DRAW_FROM_DECK' });
    expect(firstNext).toEqual(secondNext);
  });
});

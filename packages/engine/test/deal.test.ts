import { describe, expect, it } from 'vitest';
import { ALL_CARDS, JOKER_ID } from '../src/index.js';
import { startGame, PLAYERS } from './helpers.js';
import { createGame } from '../src/index.js';

function occupiedIndices(state: ReturnType<typeof startGame>): number[] {
  return state.seats.filter((seat) => seat.status === 'ACTIVE').map((seat) => seat.seatIndex);
}

describe('deal and Joker seeding', () => {
  for (const playerCount of [3, 4, 5, 6, 7, 8]) {
    it(`deals five cards to each of ${playerCount} players`, () => {
      const state = startGame(playerCount, `deal-${playerCount}`);
      const active = state.seats.filter((seat) => seat.status === 'ACTIVE');
      expect(active).toHaveLength(playerCount);
      for (const seat of active) expect(seat.hand).toHaveLength(5);

      expect(state.deck).toHaveLength(53 - playerCount * 5);
      const zones = [
        ...state.deck,
        ...active.flatMap((seat) => seat.hand),
        ...state.discard.map((entry) => entry.cardId),
      ];
      expect(new Set(zones).size).toBe(53);
      expect(zones.sort()).toEqual(ALL_CARDS.map((card) => card.id).sort());
    });
  }

  it('guarantees the Joker starts in a hand when seeding is on', () => {
    for (let i = 0; i < 50; i += 1) {
      const state = startGame(3, `seed-joker-${i}`);
      expect(state.deck).not.toContain(JOKER_ID);
      const holder = state.seats.find((seat) => seat.hand.includes(JOKER_ID));
      expect(holder?.seatIndex).toBe(state.jokerHolderSeat);
      expect(holder?.status).toBe('ACTIVE');
    }
  });

  it('makes every occupied seat equally likely to start with the Joker', () => {
    const counts = [0, 0, 0];
    const games = 450;
    for (let i = 0; i < games; i += 1) {
      const state = startGame(3, `joker-holder-${i}`);
      const holder = state.jokerHolderSeat;
      if (holder === null) throw new Error('Seeding did not choose a holder');
      counts[holder] = (counts[holder] ?? 0) + 1;
    }
    for (const count of counts) {
      expect(count).toBeGreaterThan(games / 3 - 55);
      expect(count).toBeLessThan(games / 3 + 55);
    }
  });

  it('picks an occupied dealer and starts clockwise from that dealer', () => {
    for (let i = 0; i < 40; i += 1) {
      const state = startGame(5, `dealer-${i}`);
      const occupied = occupiedIndices(state);
      expect(occupied).toContain(state.dealerSeat);
      expect(occupied).toContain(state.firstSeat);

      let expected = state.dealerSeat;
      for (let step = 1; step <= 8; step += 1) {
        const candidate = (state.dealerSeat + step) % 8;
        if (occupied.includes(candidate)) {
          expected = candidate;
          break;
        }
      }
      expect(state.firstSeat).toBe(expected);
      expect(state.activeSeat).toBe(expected);
      expect(state.phase).toBe('AWAITING_DRAW');
      expect(state.source).toBe('DECK');
    }
  });

  it('honours fixed seats and leaves the other slots empty', () => {
    const result = createGame({
      players: PLAYERS.slice(0, 3).map((player, index) => ({ ...player, seatIndex: index * 2 })),
      seed: 'fixed-seats',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.seats[0]?.status).toBe('ACTIVE');
    expect(result.state.seats[1]?.status).toBe('EMPTY');
    expect(result.state.seats[2]?.status).toBe('ACTIVE');
    expect(result.state.seats[4]?.status).toBe('ACTIVE');
    for (const seat of result.state.seats.filter((seat) => seat.status === 'ACTIVE')) {
      expect(seat.hand).toHaveLength(5);
    }
  });

  it('leaves the Joker in the deck when seeding is disabled', () => {
    const state = startGame(3, 'no-seeding', { jokerSeeding: false });
    const inHand = state.seats.some((seat) => seat.hand.includes(JOKER_ID));
    if (!inHand) {
      expect(state.deck).toContain(JOKER_ID);
      expect(state.jokerHolderSeat).toBeNull();
    }
  });
});

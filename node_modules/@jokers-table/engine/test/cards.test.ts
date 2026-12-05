import { describe, expect, it } from 'vitest';
import {
  ALL_CARDS,
  cardsMatch,
  createDeck,
  findMatchingCards,
  isJoker,
  JOKER_ID,
  RANKS,
  STANDARD_CARDS,
  SUITS,
} from '../src/index.js';
import { startGame } from './helpers.js';

describe('53-card catalogue', () => {
  it('contains 52 standard cards and exactly one Joker', () => {
    expect(ALL_CARDS).toHaveLength(53);
    expect(STANDARD_CARDS).toHaveLength(52);
    expect(ALL_CARDS.filter((card) => card.isJoker)).toHaveLength(1);
    expect(new Set(ALL_CARDS.map((card) => card.id)).size).toBe(53);
  });

  it('has 13 cards of every suit and four copies of every rank', () => {
    for (const suit of SUITS) {
      expect(STANDARD_CARDS.filter((card) => card.suit === suit)).toHaveLength(13);
    }
    for (const rank of RANKS) {
      expect(STANDARD_CARDS.filter((card) => card.rank === rank)).toHaveLength(4);
    }
  });

  it('uses the documented ASCII IDs', () => {
    const ids = createDeck();
    for (const id of ['AS', '10H', 'KD', '2C', 'JOKER']) expect(ids).toContain(id);
    expect(isJoker(JOKER_ID)).toBe(true);
  });
});

describe('rank matching', () => {
  it('matches rank only, across suits', () => {
    expect(cardsMatch('7C', '7D')).toBe(true);
    expect(cardsMatch('7C', '7S')).toBe(true);
    expect(cardsMatch('7C', '8D')).toBe(false);
    expect(cardsMatch('10H', '10S')).toBe(true);
  });

  it('never matches the Joker', () => {
    expect(cardsMatch('JOKER', 'JOKER')).toBe(false);
    expect(cardsMatch('JOKER', 'AS')).toBe(false);
    expect(findMatchingCards(['AS', 'JOKER'], 'JOKER')).toEqual([]);
  });

  it('finds every matching card in a hand without matching the drawn card itself', () => {
    expect(findMatchingCards(['7C', '2D', '7S', '7H'], '7D')).toEqual(['7C', '7S', '7H']);
    expect(findMatchingCards(['7C', '2D'], '8S')).toEqual([]);
  });
});

describe('opening deal', () => {
  it('keeps initial pairs in hand and starts with a public empty discard pile', () => {
    const state = startGame(3, 'opening-pairs');
    expect(state.discard).toHaveLength(0);
    for (const seat of state.seats.filter((seat) => seat.status === 'ACTIVE')) {
      expect(seat.hand).toHaveLength(5);
    }
  });
});

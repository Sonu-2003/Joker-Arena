import { describe, expect, it } from 'vitest';
import { normalizeSeed, SeededRng, shuffleInPlace } from '../src/index.js';

function deckKey(cards: readonly string[]): string {
  return cards.join(',');
}

describe('seeded Fisher-Yates shuffle', () => {
  it('is deterministic for a seed and cursor', () => {
    const a = shuffleInPlace(['A', 'B', 'C', 'D', 'E'], new SeededRng(normalizeSeed('same-seed')));
    const b = shuffleInPlace(['A', 'B', 'C', 'D', 'E'], new SeededRng(normalizeSeed('same-seed')));
    expect(a).toEqual(b);

    const rng = new SeededRng(normalizeSeed('cursor-seed'));
    rng.nextUint32();
    rng.nextUint32();
    const cursor = rng.cursor;
    const expected = rng.nextUint32();
    expect(new SeededRng(normalizeSeed('cursor-seed'), cursor).nextUint32()).toBe(expected);
  });

  it('produces different orders for different seeds', () => {
    const keys = new Set<string>();
    for (let i = 0; i < 20; i += 1) {
      keys.add(deckKey(shuffleInPlace(['A', 'B', 'C', 'D', 'E'], new SeededRng(normalizeSeed(`seed-${i}`)))));
    }
    expect(keys.size).toBeGreaterThan(15);
  });

  it('is uniform over all 24 orders of a 4-card deck (chi-square)', () => {
    const counts = new Map<string, number>();
    const shuffles = 24_000;
    for (let i = 0; i < shuffles; i += 1) {
      const key = deckKey(shuffleInPlace(['A', 'B', 'C', 'D'], new SeededRng(normalizeSeed(`chi-${i}`))));
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(24);
    const expected = shuffles / 24;
    let chiSquare = 0;
    for (const key of counts.keys()) {
      const observed = counts.get(key) ?? 0;
      chiSquare += ((observed - expected) ** 2) / expected;
    }
    // 23 degrees of freedom, p < 0.01 critical value.
    expect(chiSquare).toBeLessThan(41.6);
  });

  it('distributes the Joker position across the whole 53-card deck', () => {
    const counts = new Array<number>(53).fill(0);
    const shuffles = 1_060;
    for (let i = 0; i < shuffles; i += 1) {
      const deck = Array.from({ length: 53 }, (_, index) => (index === 0 ? 'JOKER' : `C${index}`));
      shuffleInPlace(deck, new SeededRng(normalizeSeed(`joker-pos-${i}`)));
      const position = deck.indexOf('JOKER');
      counts[position] = (counts[position] ?? 0) + 1;
    }
    expect(counts.reduce((sum, value) => sum + value, 0)).toBe(shuffles);
    // Expected 20 per position. A wide bound catches severe bias without flaking.
    for (const count of counts) expect(count).toBeGreaterThanOrEqual(5);
    for (const count of counts) expect(count).toBeLessThanOrEqual(45);
  });
});

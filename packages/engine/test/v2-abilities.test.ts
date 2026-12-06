import { describe, expect, it } from 'vitest';
import { createV2Game, reduceV2 } from '../src/v2/v2engine.js';
import { ALL_CARDS, JOKER_ID } from '../src/index.js';
import type { CardId } from '../src/index.js';
import type { V2Action, V2AbilityId, V2CreateGameInput, V2GameState } from '../src/v2/v2types.js';
type DeepMutable<T> = T extends readonly (infer U)[]
  ? DeepMutable<U>[]
  : T extends object
    ? { -readonly [K in keyof T]: DeepMutable<T[K]> }
    : T;

type MutableV2GameState = DeepMutable<V2GameState>;

const BASE_INPUT: V2CreateGameInput = {
  players: [
    { id: 'p0', name: 'Mara' },
    { id: 'p1', name: 'Cass' },
    { id: 'p2', name: 'Theo' },
    { id: 'p3', name: 'Iris' },
  ],
  seed: 'v2-foundation-seed',
  tableId: 'v2-test-table',
  now: 1_000,
};

function startV2(input: Partial<V2CreateGameInput> = {}): V2GameState {
  const result = createV2Game({ ...BASE_INPUT, ...input } satisfies V2CreateGameInput);
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
  return result.state;
}

function actionFor(
  state: V2GameState,
  seatIndex: number,
  type: 'DRAW_FROM_DECK' | 'DRAW_FROM_HAND' | 'CHOOSE_MATCH' | 'CHOOSE_DISCARD' | 'FORFEIT' | 'PLAY_ABILITY',
  extra: { cardId?: CardId; targetSeat?: number; ability?: V2AbilityId; targetCard?: CardId } = {},
): V2Action {
  const seat = state.seats[seatIndex];
  if (!seat?.playerId) throw new Error(`No player at seat ${seatIndex}`);
  const base = { playerId: seat.playerId, expectedVersion: state.version };
  if (type === 'DRAW_FROM_HAND') {
    return { ...base, type, targetSeat: extra.targetSeat ?? 0 };
  }
  if (type === 'CHOOSE_MATCH' || type === 'CHOOSE_DISCARD') {
    return { ...base, type, cardId: extra.cardId ?? JOKER_ID };
  }
  if (type === 'PLAY_ABILITY') {
    const action: V2Action = { ...base, type, ability: extra.ability ?? 'ACE' };
    if (extra.targetSeat !== undefined) {
      return { ...action, targetSeat: extra.targetSeat };
    }
    if (extra.targetCard !== undefined) {
      return { ...action, targetCard: extra.targetCard };
    }
    return action;
  }
  return { ...base, type };
}

function findSeatWithAbility(state: V2GameState, ability: V2AbilityId): number {
  const rank = ability.charAt(0);
  const index = state.seats.findIndex((seat) => seat.hand.some((cardId) => cardId.startsWith(rank)));
  expect(index).toBeGreaterThanOrEqual(0);
  return index;
}

function findOtherCardOfRank(state: V2GameState, seatIndex: number, rank: string): CardId | undefined {
  const hand = state.seats[seatIndex]?.hand ?? [];
  const inHand = new Set<CardId>(hand);
  const card = ALL_CARDS.map((card) => card.id).find((cardId) => cardId !== JOKER_ID && !inHand.has(cardId) && cardId.startsWith(rank));
  return card;
}

describe('v2 ability mechanic', () => {
  it('lets the Ace counter a pending match, spending Resolve and consuming the Ace', () => {
    const state = startV2();
    const mutable = structuredClone(state) as unknown as MutableV2GameState;
    const aceSeat = findSeatWithAbility(state, 'ACE');
    const ace = mutable.seats[aceSeat];
    if (!ace?.playerId) throw new Error('No actor');
    mutable.activeSeat = aceSeat;
    const drawnCard = findOtherCardOfRank(mutable, aceSeat, 'A');
    if (!drawnCard) throw new Error('No drawn card of matching rank');

    mutable.phase = 'AWAITING_MATCH';
    mutable.pending = { type: 'MATCH', options: [ace.hand.find((cardId) => cardId.startsWith('A')) ?? ace.hand[0]!] };
    mutable.deck = mutable.deck.filter((cardId) => cardId !== drawnCard);
    mutable.drawn = { cardId: drawnCard, from: 'DECK', targetSeat: null };

    const result = reduceV2(
      mutable,
      actionFor(mutable, aceSeat, 'PLAY_ABILITY', { ability: 'ACE' }),
      { now: 2_000 },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
    const next = result.state;
    expect(next.phase).toBe('AWAITING_DISCARD');
    expect(next.pending && next.pending.type).toBe('DISCARD');
    expect(next.seats[aceSeat]?.resources.resolve).toBe(1);
    expect(next.seats[aceSeat]?.hand.some((cardId: CardId) => cardId.startsWith('A'))).toBe(false);
  });

  it('lets the Jack retain a drawn card and skip the discard, advancing the turn', () => {
    const state = startV2();
    const mutable = structuredClone(state) as unknown as MutableV2GameState;
    const jackSeat = findSeatWithAbility(state, 'JACK');
    const jack = mutable.seats[jackSeat];
    if (!jack?.playerId) throw new Error('No actor');
    const drawnCard = findOtherCardOfRank(mutable, jackSeat, 'J');
    const option = jack.hand.find((cardId) => cardId.startsWith('J'));
    if (!drawnCard || !option) throw new Error('Could not build a discard state');

    mutable.phase = 'AWAITING_DISCARD';
    mutable.source = 'DECK';
    mutable.deck = mutable.deck.filter((cardId) => cardId !== drawnCard);
    mutable.drawn = { cardId: drawnCard, from: 'DECK', targetSeat: null };
    mutable.pending = { type: 'DISCARD', options: [option] };

    const result = reduceV2(
      mutable,
      actionFor(mutable, jackSeat, 'PLAY_ABILITY', { ability: 'JACK' }),
      { now: 2_000 },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
    const next = result.state;
    expect(next.phase).not.toBe('AWAITING_DISCARD');
    expect(next.drawn).toBeNull();
    expect(next.seats[jackSeat]?.resources.resolve).toBe(1);
  });

  it('lets the Queen protect a discard option and refuses to protect the last legal option', () => {
    const state = startV2();
    const mutable = structuredClone(state) as unknown as MutableV2GameState;
    const queenSeat = findSeatWithAbility(state, 'QUEEN');
    const queen = mutable.seats[queenSeat];
    if (!queen?.playerId) throw new Error('No actor');
    mutable.activeSeat = queenSeat;
    const option = queen.hand.find((cardId) => cardId !== JOKER_ID);
    if (!option) throw new Error('No discard option');
    const second = queen.hand.find((cardId) => cardId !== JOKER_ID && cardId !== option);

    mutable.phase = 'AWAITING_DISCARD';
    mutable.source = 'DECK';
    mutable.pending = { type: 'DISCARD', options: second ? [option, second] : [option] };

    const protectResult = reduceV2(
      mutable,
      actionFor(mutable, queenSeat, 'PLAY_ABILITY', { ability: 'QUEEN', targetCard: option }),
      { now: 2_000 },
    );
    if (second) {
      expect(protectResult.ok).toBe(true);
      if (!protectResult.ok) throw new Error(`${protectResult.error.code}: ${protectResult.error.message}`);
      const protectedNext = protectResult.state;
      expect(protectedNext.pending && protectedNext.pending.type).toBe('DISCARD');
    } else {
      expect(protectResult.ok).toBe(false);
      if (protectResult.ok) return;
      expect(protectResult.error.code).toBe('ILLEGAL_ACTION');
    }
  });

  it('lets the King redirect a deck draw into a target opponent hand and spend Resolve', () => {
    const state = startV2();
    const mutable = structuredClone(state) as unknown as MutableV2GameState;
    const kingSeat = findSeatWithAbility(state, 'KING');
    const king = mutable.seats[kingSeat];
    if (!king?.playerId) throw new Error('No king');

    const opponent = mutable.seats.find((seat) => seat.seatIndex !== kingSeat && seat.status === 'ACTIVE');
    if (!opponent) throw new Error('No opponent');

    mutable.phase = 'AWAITING_DRAW';

    const result = reduceV2(
      mutable,
      actionFor(mutable, kingSeat, 'PLAY_ABILITY', { ability: 'KING', targetSeat: opponent.seatIndex ?? 0 }),
      { now: 2_000 },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
    const next = result.state;
    expect(next.seats[kingSeat]?.resources.resolve).toBe(0);
    expect(next.seats[kingSeat]?.hand.some((cardId) => cardId.startsWith('K'))).toBe(false);
  });

  it('refuses ability plays without the required Resolve', () => {
    const state = startV2();
    const mutable = structuredClone(state) as unknown as MutableV2GameState;
    const kingSeat = findSeatWithAbility(state, 'KING');
    const kingSeatState = mutable.seats[kingSeat];
    if (kingSeatState) {
      kingSeatState.resources.resolve = 1;
    }

    const result = reduceV2(
      mutable,
      actionFor(mutable, kingSeat, 'PLAY_ABILITY', { ability: 'KING', targetSeat: 1 }),
      { now: 2_000 },
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('RESOURCE_EXHAUSTED');
  });
});

import { describe, expect, it } from 'vitest';
import { createV2Game, reduceV2 } from '../src/v2/v2engine.js';
import { assertV2Invariants } from '../src/v2/v2invariants.js';
import { V2_RULESET_ID, V2_START_INFLUENCE, V2_START_RESOLVE } from '../src/v2/v2types.js';
import { ALL_CARDS, JOKER_ID } from '../src/index.js';
import type { CardId } from '../src/index.js';
import type { V2Action, V2CreateGameInput, V2GameState } from '../src/v2/v2types.js';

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
  type: 'DRAW_FROM_DECK' | 'DRAW_FROM_HAND' | 'CHOOSE_MATCH' | 'CHOOSE_DISCARD' | 'FORFEIT',
  extra: { cardId?: CardId; targetSeat?: number } = {},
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
  return { ...base, type };
}

describe('v2 engine foundation', () => {
  it('creates a v2 game with approved starting resources and a Joker seed', () => {
    const result = createV2Game(BASE_INPUT);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const state = result.state;
    expect(state.ruleset).toBe(V2_RULESET_ID);
    expect(state.schemaVersion).toBe(2);
    expect(state.phase).toBe('AWAITING_DRAW');
    expect(state.deck.length).toBe(ALL_CARDS.length - 4 * 5);
    expect(state.seats).toHaveLength(8);
    for (const seat of state.seats) {
      if (seat.status === 'EMPTY') {
        expect(seat.resources.resolve).toBe(0);
        expect(seat.resources.influence).toBe(0);
      } else {
        expect(seat.resources.resolve).toBe(V2_START_RESOLVE);
        expect(seat.resources.influence).toBe(V2_START_INFLUENCE);
      }
    }
    expect(state.jokerHolderSeat).not.toBeNull();
  });

  it('rejects v2 tables below the approved four-player minimum', () => {
    const result = createV2Game({
      ...BASE_INPUT,
      players: BASE_INPUT.players?.slice(0, 3) ?? [],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('INVALID_CONFIG');
  });

  it('resolves a normal deck draw into the discard phase and advances the turn', () => {
    const state = startV2();
    const actorSeat = state.activeSeat;
    const actor = state.seats[actorSeat];
    if (!actor?.playerId) throw new Error('No actor');

    const draw = reduceV2(state, actionFor(state, actorSeat, 'DRAW_FROM_DECK'), { now: 2_000 });
    expect(draw.ok).toBe(true);
    if (!draw.ok) throw new Error(`${draw.error.code}: ${draw.error.message}`);
    const drawn = draw.state;
    expect(['AWAITING_DISCARD', 'AWAITING_MATCH']).toContain(drawn.phase);
    expect(drawn.pending).not.toBeNull();

    if (drawn.phase === 'AWAITING_DISCARD') {
      const option = drawn.pending && drawn.pending.type === 'DISCARD' ? drawn.pending.options[0] : undefined;
      if (!option) throw new Error('No discard option');
      const choice = reduceV2(drawn, actionFor(drawn, actorSeat, 'CHOOSE_DISCARD', { cardId: option }), { now: 2_000 });
      expect(choice.ok).toBe(true);
      if (!choice.ok) throw new Error(`${choice.error.code}: ${choice.error.message}`);
      expect(choice.state.phase).toBe('AWAITING_DRAW');
    }
  });

  it('rejects stale state versions', () => {
    const state = startV2();
    const staleAction = { ...actionFor(state, state.activeSeat, 'FORFEIT'), expectedVersion: state.version + 1 };
    const result = reduceV2(state, staleAction, { now: 2_000 });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('STALE_STATE');
  });

  it('forfeits and transfers Joker custody to the next contender', () => {
    const state = startV2();
    const holderSeat = state.seats.findIndex((seat) => seat.hand.includes(JOKER_ID));
    expect(holderSeat).toBeGreaterThanOrEqual(0);
    const holder = state.seats[holderSeat];
    if (!holder?.playerId) throw new Error('No holder');

    const result = reduceV2(state, actionFor(state, holderSeat, 'FORFEIT'), { now: 2_000 });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
    const next = result.state;
    expect(next.seats[holderSeat]?.status).toBe('LEFT');
    expect(next.jokerHolderSeat).not.toBe(holderSeat);
  });

  it('transitions two contenders into the Final Showdown', () => {
    const state = startV2();
    const mutable = structuredClone(state) as unknown as MutableV2GameState;

    const contenderIndexes: number[] = [];
    for (const seat of mutable.seats) {
      if (seat.status === 'EMPTY') continue;
      if (contenderIndexes.length < 2) {
        contenderIndexes.push(seat.seatIndex);
      } else {
        for (const cardId of [...seat.hand]) {
          mutable.discard.push({ cardId, fromSeat: seat.seatIndex, reason: 'ELIMINATION', at: 1, pairId: null });
        }
        seat.status = 'ELIMINATED';
        seat.hand = [];
        seat.eliminatedAt = 1;
        seat.eliminationReason = 'ZERO_CARDS';
      }
    }
    const contenders = contenderIndexes.length === 2 ? contenderIndexes : [0, 1];
    mutable.activeSeat = contenders[0] ?? 0;
    mutable.discard = mutable.discard.filter((entry) => entry.cardId !== JOKER_ID);

    const jokerHolder = contenders[0] ?? 0;
    mutable.seats[jokerHolder]?.hand.push(JOKER_ID);
    mutable.jokerHolderSeat = jokerHolder;

    const actor = mutable.seats[mutable.activeSeat];
    if (!actor?.playerId) throw new Error('No actor');
    const option = actor.hand.find((cardId) => cardId !== JOKER_ID);
    if (!option) throw new Error('No discard option');
    const drawnCard = ALL_CARDS.map((card) => card.id).find((cardId) => cardId !== JOKER_ID && !actor.hand.includes(cardId));
    if (!drawnCard) throw new Error('No drawn card');
    mutable.phase = 'AWAITING_DISCARD';
    mutable.source = 'DECK';
    mutable.deck = mutable.deck.filter((cardId) => cardId !== drawnCard);
    mutable.drawn = { cardId: drawnCard, from: 'DECK', targetSeat: null };
    mutable.pending = { type: 'DISCARD', options: [option] };

    const result = reduceV2(mutable, actionFor(mutable, mutable.activeSeat, 'CHOOSE_DISCARD', { cardId: option }), {
      now: 2_000,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
    const next = result.state;
    expect(next.phase).toBe('SHOWDOWN_SETUP');
    expect(next.showdown).not.toBeNull();
    expect(next.endReason).toBeNull();
  });

  it('produces identical events for identical seeds', () => {
    const first = createV2Game(BASE_INPUT);
    const second = createV2Game(BASE_INPUT);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(first.state.eventSeq).toBe(second.state.eventSeq);
    expect(first.events).toEqual(second.events);
  });

  it('passes invariant checks on committed v2 states', () => {
    const state = startV2();
    expect(() => assertV2Invariants(state)).not.toThrow();
  });
});

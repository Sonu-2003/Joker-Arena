import { describe, expect, it } from 'vitest';
import { createV2Game, reduceV2 } from '../src/v2/v2engine.js';
import { assertV2Invariants } from '../src/v2/v2invariants.js';
import { V2_RULESET_ID, V2_START_INFLUENCE, V2_START_RESOLVE } from '../src/v2/v2types.js';
import { ALL_CARDS, JOKER_ID, RANKS, rankOf } from '../src/index.js';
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
  type: 'DRAW_FROM_DECK' | 'DRAW_FROM_HAND' | 'CHOOSE_MATCH' | 'CHOOSE_DISCARD' | 'SUBMIT_SHOWDOWN_CHOICE' | 'FORFEIT',
  extra: { cardId?: CardId; targetSeat?: number } = {},
): V2Action {
  const seat = state.seats[seatIndex];
  if (!seat?.playerId) throw new Error(`No player at seat ${seatIndex}`);
  const base = { playerId: seat.playerId, expectedVersion: state.version };
  if (type === 'DRAW_FROM_HAND') {
    return { ...base, type, targetSeat: extra.targetSeat ?? 0 };
  }
  if (type === 'CHOOSE_MATCH' || type === 'CHOOSE_DISCARD' || type === 'SUBMIT_SHOWDOWN_CHOICE') {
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

    expect(state.jokerCustody).toHaveLength(1);
    expect(state.jokerCustody[0]).toMatchObject({
      seq: 1,
      fromSeat: null,
      toSeat: holderSeat,
      reason: 'DEAL',
    });

    const result = reduceV2(state, actionFor(state, holderSeat, 'FORFEIT'), { now: 2_000 });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
    const next = result.state;
    expect(next.seats[holderSeat]?.status).toBe('LEFT');
    expect(next.jokerHolderSeat).not.toBe(holderSeat);

    expect(next.jokerCustody).toHaveLength(2);
    const forfeitEntry = next.jokerCustody[1];
    expect(forfeitEntry).toMatchObject({
      seq: 2,
      fromSeat: holderSeat,
      toSeat: next.jokerHolderSeat,
      reason: 'FORFEIT',
      at: 2_000,
    });
    expect(forfeitEntry?.turnNumber).toBe(state.turnNumber);
    expect(() => assertV2Invariants(next)).not.toThrow();
  });

  it('reveals the recorded custody history through the terminal GAME_OVER event', () => {
    const state = startV2();
    const mutable = structuredClone(state) as unknown as MutableV2GameState;

    // Leave two contenders so a single forfeit ends the game.
    for (const seat of mutable.seats) {
      if (seat.status === 'EMPTY' || seat.seatIndex < 2) continue;
      for (const cardId of [...seat.hand]) {
        mutable.discard.push({
          cardId,
          fromSeat: seat.seatIndex,
          reason: 'ELIMINATION',
          at: 1,
          pairId: null,
        });
      }
      seat.status = 'ELIMINATED';
      seat.hand = [];
      seat.eliminatedAt = 1;
      seat.eliminationReason = 'ZERO_CARDS';
    }

    // Put the Joker in seat 0's hand and reset custody to match.
    for (const seat of mutable.seats) {
      const jokerIndex = seat.hand.indexOf(JOKER_ID);
      if (jokerIndex !== -1) seat.hand.splice(jokerIndex, 1);
    }
    mutable.deck = mutable.deck.filter((cardId) => cardId !== JOKER_ID);
    mutable.discard = mutable.discard.filter((entry) => entry.cardId !== JOKER_ID);
    const jokerHolder = mutable.seats[0];
    if (!jokerHolder) throw new Error('No seat 0');
    jokerHolder.hand.push(JOKER_ID);
    mutable.jokerHolderSeat = 0;
    mutable.jokerCustody = [
      { seq: 1, fromSeat: null, toSeat: 0, reason: 'DEAL', turnNumber: 1, at: 1_000 },
    ];
    mutable.activeSeat = 0;
    mutable.phase = 'AWAITING_DRAW';
    mutable.source = 'DECK';
    mutable.drawn = null;
    mutable.pending = null;

    const result = reduceV2(mutable as unknown as V2GameState, actionFor(mutable as unknown as V2GameState, 0, 'FORFEIT'), {
      now: 2_000,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);

    expect(result.state.phase).toBe('GAME_OVER');
    expect(result.state.endReason).toBe('LAST_WITH_JOKER');
    expect(result.state.jokerCustody).toEqual([
      { seq: 1, fromSeat: null, toSeat: 0, reason: 'DEAL', turnNumber: 1, at: 1_000 },
      { seq: 2, fromSeat: 0, toSeat: 1, reason: 'FORFEIT', turnNumber: 1, at: 2_000 },
    ]);
    expect(result.state.jokerHolderSeat).toBe(1);

    const gameOver = result.events.find((entry) => entry.type === 'GAME_OVER');
    expect(gameOver?.payload.jokerCustody).toEqual(result.state.jokerCustody);
    expect(gameOver?.payload.jokerHolderSeat).toBe(1);
  });

  it('withholds custody from the ABANDONED terminal payload while preserving the internal log', () => {
    const state = startV2();
    const mutable = structuredClone(state) as unknown as MutableV2GameState;

    // Leave a single active Joker holder so forfeiting abandons the table.
    for (const seat of mutable.seats) {
      if (seat.status === 'EMPTY' || seat.seatIndex === 0) continue;
      for (const cardId of [...seat.hand]) {
        mutable.discard.push({
          cardId,
          fromSeat: seat.seatIndex,
          reason: 'ELIMINATION',
          at: 1,
          pairId: null,
        });
      }
      seat.status = 'ELIMINATED';
      seat.hand = [];
      seat.eliminatedAt = 1;
      seat.eliminationReason = 'ZERO_CARDS';
    }

    for (const seat of mutable.seats) {
      const jokerIndex = seat.hand.indexOf(JOKER_ID);
      if (jokerIndex !== -1) seat.hand.splice(jokerIndex, 1);
    }
    mutable.deck = mutable.deck.filter((cardId) => cardId !== JOKER_ID);
    mutable.discard = mutable.discard.filter((entry) => entry.cardId !== JOKER_ID);
    const holder = mutable.seats[0];
    if (!holder) throw new Error('No seat 0');
    holder.hand.push(JOKER_ID);
    mutable.jokerHolderSeat = 0;
    mutable.jokerCustody = [
      { seq: 1, fromSeat: null, toSeat: 0, reason: 'DEAL', turnNumber: 1, at: 1_000 },
    ];
    mutable.activeSeat = 0;
    mutable.phase = 'AWAITING_DRAW';
    mutable.source = 'DECK';
    mutable.drawn = null;
    mutable.pending = null;

    const result = reduceV2(
      mutable as unknown as V2GameState,
      actionFor(mutable as unknown as V2GameState, 0, 'FORFEIT'),
      { now: 2_000 },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);

    expect(result.state.phase).toBe('GAME_OVER');
    expect(result.state.endReason).toBe('ABANDONED');
    // Internal append-only history is preserved.
    expect(result.state.jokerCustody).toHaveLength(2);
    expect(result.state.jokerCustody[1]).toMatchObject({
      seq: 2,
      fromSeat: 0,
      toSeat: null,
      reason: 'FORFEIT',
    });

    const gameOver = result.events.find((entry) => entry.type === 'GAME_OVER');
    expect(gameOver?.payload).not.toHaveProperty('jokerCustody');
    expect(gameOver?.payload.reason).toBe('ABANDONED');
    expect(gameOver?.payload).toHaveProperty('seed');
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
    mutable.jokerCustody = [
      { seq: 1, fromSeat: null, toSeat: jokerHolder, reason: 'DEAL', turnNumber: mutable.turnNumber, at: 1_000 },
    ];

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

  function setupShowdown(): V2GameState {
    const state = startV2();
    const mutable = structuredClone(state) as unknown as MutableV2GameState;
    const holder = mutable.seats[0];
    if (!holder) throw new Error('No holder seat');
    // Consolidate the Joker onto seat 0 before eliminating the other seats so it
    // is never discarded with an eliminated hand.
    for (const seat of mutable.seats) {
      const jokerIndex = seat.hand.indexOf(JOKER_ID);
      if (jokerIndex === -1) continue;
      seat.hand.splice(jokerIndex, 1);
    }
    const deckJokerIndex = mutable.deck.indexOf(JOKER_ID);
    if (deckJokerIndex !== -1) mutable.deck.splice(deckJokerIndex, 1);
    holder.hand.push(JOKER_ID);
    for (const seat of mutable.seats) {
      if (seat.seatIndex < 2) continue;
      if (seat.status === 'EMPTY') continue;
      for (const cardId of [...seat.hand]) {
        mutable.discard.push({ cardId, fromSeat: seat.seatIndex, reason: 'ELIMINATION', at: 1, pairId: null });
      }
      seat.hand = [];
      seat.status = 'ELIMINATED';
      seat.eliminatedAt = 1;
      seat.eliminationReason = 'ZERO_CARDS';
    }
    mutable.jokerHolderSeat = 0;
    mutable.jokerCustody = [{ seq: 1, fromSeat: null, toSeat: 0, reason: 'DEAL', turnNumber: 1, at: 1_000 }];
    mutable.phase = 'SHOWDOWN_SETUP';
    mutable.showdown = { contenders: [0, 1], secretChoices: {} };
    mutable.pending = null;
    mutable.claim = null;
    mutable.activeSeat = 0;
    mutable.source = 'HAND';
    mutable.drawn = null;
    return mutable as unknown as V2GameState;
  }

  /**
   * Guarantees a matching card in seat 1's hand by swapping one in from the deck
   * (card conservation preserved), so the showdown comparison is deterministic.
   */
  function ensureOpponentCard(
    state: V2GameState,
    matches: (cardId: CardId) => boolean,
  ): { state: V2GameState; card: CardId } {
    const mutable = structuredClone(state) as unknown as MutableV2GameState;
    const opponent = mutable.seats[1];
    if (!opponent) throw new Error('No opponent seat');
    const inHand = opponent.hand.find((cardId) => cardId !== JOKER_ID && matches(cardId));
    if (inHand) return { state, card: inHand };
    const deckIndex = mutable.deck.findIndex((cardId) => matches(cardId));
    const incoming = deckIndex === -1 ? undefined : mutable.deck[deckIndex];
    const swapOut = opponent.hand.find((cardId) => cardId !== JOKER_ID);
    if (!incoming || !swapOut) throw new Error('No matching card is available to place');
    opponent.hand[opponent.hand.indexOf(swapOut)] = incoming;
    mutable.deck[deckIndex] = swapOut;
    return { state: mutable as unknown as V2GameState, card: incoming };
  }

  function standardCardAt(state: V2GameState, seatIndex: number): CardId {
    const card = state.seats[seatIndex]?.hand.find((cardId) => cardId !== JOKER_ID);
    if (!card) throw new Error(`No standard card at seat ${seatIndex}`);
    return card;
  }

  function rankIndex(cardId: CardId): number {
    const rank = rankOf(cardId);
    return rank === null ? -1 : RANKS.indexOf(rank);
  }

  it('submits secret showdown choices independently and reveals only after both have submitted', () => {
    const state = setupShowdown();
    const opponentCard = standardCardAt(state, 1);

    const first = reduceV2(state, actionFor(state, 0, 'SUBMIT_SHOWDOWN_CHOICE', { cardId: JOKER_ID }), { now: 2_000 });
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error(`${first.error.code}: ${first.error.message}`);
    // The first submission stays secret: still in setup, only the owner's choice recorded.
    expect(first.state.phase).toBe('SHOWDOWN_SETUP');
    expect(first.state.showdown?.secretChoices).toEqual({ 0: JOKER_ID });
    expect(first.events.some((entry) => entry.type === 'SHOWDOWN_RESOLVED')).toBe(false);

    const second = reduceV2(first.state, actionFor(first.state, 1, 'SUBMIT_SHOWDOWN_CHOICE', { cardId: opponentCard }), { now: 3_000 });
    expect(second.ok).toBe(true);
    if (!second.ok) throw new Error(`${second.error.code}: ${second.error.message}`);
    expect(second.state.phase).toBe('GAME_OVER');
    expect(second.state.endReason).toBe('SHOWDOWN');
    expect(second.state.winnerSeat).toBe(0);
    const resolved = second.events.find((entry) => entry.type === 'SHOWDOWN_RESOLVED');
    expect(resolved?.payload).toMatchObject({ winnerSeat: 0, choices: { 0: JOKER_ID, 1: opponentCard } });
  });

  it('rejects invalid, duplicate, unauthorized and out-of-phase showdown submissions', () => {
    const preGame = startV2();
    const outOfPhase = reduceV2(preGame, actionFor(preGame, preGame.activeSeat, 'SUBMIT_SHOWDOWN_CHOICE', { cardId: JOKER_ID }), { now: 2_000 });
    expect(outOfPhase.ok).toBe(false);
    if (outOfPhase.ok) return;
    expect(outOfPhase.error.code).toBe('WRONG_PHASE');

    const state = setupShowdown();
    const notInHand = reduceV2(state, actionFor(state, 0, 'SUBMIT_SHOWDOWN_CHOICE', { cardId: state.deck[0] ?? '2C' }), { now: 2_000 });
    expect(notInHand.ok).toBe(false);
    if (notInHand.ok) return;
    expect(notInHand.error.code).toBe('ILLEGAL_ACTION');

    const nonHolderJoker = reduceV2(state, actionFor(state, 1, 'SUBMIT_SHOWDOWN_CHOICE', { cardId: JOKER_ID }), { now: 2_000 });
    expect(nonHolderJoker.ok).toBe(false);
    if (nonHolderJoker.ok) return;
    expect(nonHolderJoker.error.code).toBe('ILLEGAL_ACTION');

    const first = reduceV2(state, actionFor(state, 0, 'SUBMIT_SHOWDOWN_CHOICE', { cardId: JOKER_ID }), { now: 2_000 });
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error(`${first.error.code}: ${first.error.message}`);
    const duplicate = reduceV2(first.state, actionFor(first.state, 0, 'SUBMIT_SHOWDOWN_CHOICE', { cardId: JOKER_ID }), { now: 3_000 });
    expect(duplicate.ok).toBe(false);
    if (duplicate.ok) return;
    expect(duplicate.error.code).toBe('ILLEGAL_ACTION');

    const eliminated = reduceV2(state, actionFor(state, 2, 'SUBMIT_SHOWDOWN_CHOICE', { cardId: JOKER_ID }), { now: 3_000 });
    expect(eliminated.ok).toBe(false);
    if (eliminated.ok) return;
    expect(eliminated.error.code).toBe('ILLEGAL_ACTION');
  });

  it('resolves equal-rank selections in favor of the Joker holder (S-5)', () => {
    const base = setupShowdown();
    const holderCard = standardCardAt(base, 0);
    const prepared = ensureOpponentCard(base, (cardId) => rankOf(cardId) === rankOf(holderCard));
    const state = prepared.state;

    const first = reduceV2(state, actionFor(state, 0, 'SUBMIT_SHOWDOWN_CHOICE', { cardId: holderCard }), { now: 2_000 });
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error(`${first.error.code}: ${first.error.message}`);
    const second = reduceV2(first.state, actionFor(first.state, 1, 'SUBMIT_SHOWDOWN_CHOICE', { cardId: prepared.card }), { now: 3_000 });
    expect(second.ok).toBe(true);
    if (!second.ok) throw new Error(`${second.error.code}: ${second.error.message}`);
    expect(second.state.phase).toBe('GAME_OVER');
    expect(second.state.endReason).toBe('SHOWDOWN');
    expect(second.state.winnerSeat).toBe(0);
  });

  it('resolves a showdown by rank and leaves the losing contender intact (S-2/S-6)', () => {
    const base = setupShowdown();
    const holderCard = standardCardAt(base, 0);
    const prepared = ensureOpponentCard(base, (cardId) => rankIndex(cardId) > rankIndex(holderCard));
    const state = prepared.state;
    const resourcesBefore = state.seats.map((seat) => ({ ...seat.resources }));
    const handsBefore = state.seats.map((seat) => [...seat.hand]);

    const first = reduceV2(state, actionFor(state, 0, 'SUBMIT_SHOWDOWN_CHOICE', { cardId: holderCard }), { now: 2_000 });
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error(`${first.error.code}: ${first.error.message}`);
    const second = reduceV2(first.state, actionFor(first.state, 1, 'SUBMIT_SHOWDOWN_CHOICE', { cardId: prepared.card }), { now: 3_000 });
    expect(second.ok).toBe(true);
    if (!second.ok) throw new Error(`${second.error.code}: ${second.error.message}`);
    expect(second.state.phase).toBe('GAME_OVER');
    expect(second.state.endReason).toBe('SHOWDOWN');
    expect(second.state.winnerSeat).toBe(1);
    // No card loss and no Resolve spend.
    expect(second.state.seats.map((seat) => [...seat.hand])).toEqual(handsBefore);
    expect(second.state.seats.map((seat) => seat.resources)).toEqual(resourcesBefore);
  });

  it('ends an equal-rank showdown without a Joker holder as a draw (S-1)', () => {
    const base = setupShowdown();
    const mutable = structuredClone(base) as unknown as MutableV2GameState;
    const holder = mutable.seats[0];
    if (!holder) throw new Error('No holder seat');
    const jokerIndex = holder.hand.indexOf(JOKER_ID);
    if (jokerIndex !== -1) holder.hand.splice(jokerIndex, 1);
    mutable.deck.push(JOKER_ID);
    mutable.jokerHolderSeat = null;
    mutable.jokerCustody = [];
    const noHolder = mutable as unknown as V2GameState;

    const holderCard = standardCardAt(noHolder, 0);
    const prepared = ensureOpponentCard(noHolder, (cardId) => rankOf(cardId) === rankOf(holderCard));
    const state = prepared.state;

    const first = reduceV2(state, actionFor(state, 0, 'SUBMIT_SHOWDOWN_CHOICE', { cardId: holderCard }), { now: 2_000 });
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error(`${first.error.code}: ${first.error.message}`);
    const second = reduceV2(first.state, actionFor(first.state, 1, 'SUBMIT_SHOWDOWN_CHOICE', { cardId: prepared.card }), { now: 3_000 });
    expect(second.ok).toBe(true);
    if (!second.ok) throw new Error(`${second.error.code}: ${second.error.message}`);
    expect(second.state.phase).toBe('GAME_OVER');
    expect(second.state.endReason).toBe('DRAW');
    expect(second.state.winnerSeat).toBeNull();
    // S-6: a draw does not strip the contenders.
    expect(second.state.seats[0]?.status).toBe('ACTIVE');
    expect(second.state.seats[1]?.status).toBe('ACTIVE');
    expect(second.state.showdown?.secretChoices).toEqual({ 0: holderCard, 1: prepared.card });
  });

  it('forfeits during the showdown and transfers Joker custody to the survivor', () => {
    const state = setupShowdown();
    const result = reduceV2(state, actionFor(state, 0, 'FORFEIT'), { now: 2_000 });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
    const next = result.state;
    expect(next.phase).toBe('GAME_OVER');
    expect(next.endReason).toBe('SHOWDOWN');
    expect(next.winnerSeat).toBe(1);
    expect(next.jokerHolderSeat).toBe(1);
    expect(next.jokerCustody).toHaveLength(2);
    expect(next.jokerCustody[1]).toMatchObject({ seq: 2, fromSeat: 0, toSeat: 1, reason: 'FORFEIT' });
    const gameOver = result.events.find((entry) => entry.type === 'GAME_OVER');
    expect(gameOver?.payload).toMatchObject({ reason: 'SHOWDOWN', winnerSeat: 1 });
    const custody = gameOver?.payload.jokerCustody as Array<{ seq: number }> | null;
    expect(custody?.map((entry) => entry.seq)).toEqual([1, 2]);
  });
});

import { describe, expect, it } from 'vitest';
import { createV2Game, reduceV2 } from '../src/v2/v2engine.js';
import { assertV2Invariants } from '../src/v2/v2invariants.js';
import {
  V2_CHALLENGE_COST,
  V2_CLAIM_COST,
  V2_MAX_INFLUENCE,
  V2_MAX_RESOLVE,
} from '../src/v2/v2types.js';
import { ALL_CARDS, JOKER_ID } from '../src/index.js';
import type { CardId } from '../src/index.js';
import type {
  V2AbilityId,
  V2Action,
  V2ClaimType,
  V2CreateGameInput,
  V2GameState,
} from '../src/v2/v2types.js';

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

function mutableState(state: V2GameState): MutableV2GameState {
  return structuredClone(state) as unknown as MutableV2GameState;
}

function actionFor(
  state: V2GameState,
  seatIndex: number,
  type:
    | 'DRAW_FROM_DECK'
    | 'DRAW_FROM_HAND'
    | 'CHOOSE_MATCH'
    | 'CHOOSE_DISCARD'
    | 'FORFEIT'
    | 'PLAY_ABILITY'
    | 'DECLARE_CLAIM'
    | 'CHALLENGE',
  extra: {
    cardId?: CardId;
    targetSeat?: number;
    ability?: V2AbilityId;
    targetCard?: CardId;
    claimType?: V2ClaimType;
    claimId?: string;
  } = {},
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
    if (extra.targetSeat !== undefined) return { ...action, targetSeat: extra.targetSeat };
    if (extra.targetCard !== undefined) return { ...action, targetCard: extra.targetCard };
    return action;
  }
  if (type === 'DECLARE_CLAIM') {
    const action: V2Action = { ...base, type, claimType: extra.claimType ?? 'KEEP' };
    return extra.cardId !== undefined ? { ...action, cardId: extra.cardId } : action;
  }
  if (type === 'CHALLENGE') {
    const action: V2Action = { ...base, type };
    return extra.claimId !== undefined ? { ...action, claimId: extra.claimId } : action;
  }
  return { ...base, type };
}

function activeOpponent(state: V2GameState, seatIndex: number) {
  const opponent = state.seats.find((seat) => seat.status === 'ACTIVE' && seat.seatIndex !== seatIndex);
  if (!opponent) throw new Error('No active opponent');
  return opponent;
}

/**
 * Builds a live no-match discard for the active claimant. The drawn card is
 * taken from the deck so card conservation is preserved, and the claim records
 * the draw exactly as the reducer would.
 */
function setupNoMatchDiscard(
  state: MutableV2GameState,
  seatIndex: number,
): { handCard: CardId; drawnCard: CardId } {
  const seat = state.seats[seatIndex];
  if (!seat) throw new Error('No seat');
  const handCard = seat.hand.find((cardId) => cardId !== JOKER_ID);
  if (!handCard) throw new Error('No non-Joker hand card');
  const drawnIndex = state.deck.findIndex((cardId) => cardId !== JOKER_ID && !seat.hand.includes(cardId));
  if (drawnIndex === -1) throw new Error('No deck card for the draw');
  const [drawnCard] = state.deck.splice(drawnIndex, 1);
  if (!drawnCard) throw new Error('No drawn card');
  state.phase = 'AWAITING_DISCARD';
  state.source = 'DECK';
  state.drawn = { cardId: drawnCard, from: 'DECK', targetSeat: null };
  state.pending = { type: 'DISCARD', options: [handCard, drawnCard] };
  if (state.claim) state.claim.drawnCard = drawnCard;
  return { handCard, drawnCard };
}

function cardRank(cardId: CardId): string | null {
  const card = ALL_CARDS.find((entry) => entry.id === cardId);
  return card?.rank ?? null;
}

/**
 * Ensures a card of the given rank prefix (for example `J` for Jack) is in the
 * active hand without changing card conservation: it swaps with the hand's
 * first card in whatever zone the target card currently lives.
 */
function ensureCardInHand(
  state: MutableV2GameState,
  seatIndex: number,
  prefix: string,
): CardId {
  const seat = state.seats[seatIndex];
  if (!seat) throw new Error('No seat');
  const existing = seat.hand.find((cardId) => cardId !== JOKER_ID && cardId.startsWith(prefix));
  if (existing) return existing;

  const card = ALL_CARDS.find((entry) => entry.id !== JOKER_ID && entry.id.startsWith(prefix));
  if (!card) throw new Error(`No card with prefix ${prefix}`);
  const swapOut = seat.hand.find((cardId) => cardId !== JOKER_ID);
  if (!swapOut) throw new Error('No swap card');

  const deckIndex = state.deck.indexOf(card.id);
  if (deckIndex !== -1) {
    state.deck[deckIndex] = swapOut;
    seat.hand[seat.hand.indexOf(swapOut)] = card.id;
    return card.id;
  }

  for (const other of state.seats) {
    if (other.seatIndex === seatIndex) continue;
    const index = other.hand.indexOf(card.id);
    if (index === -1) continue;
    other.hand[index] = swapOut;
    seat.hand[seat.hand.indexOf(swapOut)] = card.id;
    return card.id;
  }

  throw new Error(`Card ${card.id} is in no zone`);
}

describe('v2 claims and challenges', () => {
  it('declares a public claim and spends one Influence', () => {
    const state = startV2();
    const seat = state.activeSeat;
    const before = state.seats[seat]?.resources.influence;
    if (before === undefined) throw new Error('No seat');

    const result = reduceV2(state, actionFor(state, seat, 'DECLARE_CLAIM', { claimType: 'KEEP' }), {
      now: 2_000,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);

    const next = result.state;
    expect(next.claim).not.toBeNull();
    expect(next.claim?.type).toBe('KEEP');
    expect(next.claim?.playerId).toBe(state.seats[seat]?.playerId);
    expect(next.claim?.cardId).toBeNull();
    expect(next.claim?.challengers).toEqual([]);
    expect(next.claim?.drawnCard).toBeNull();
    expect(next.seats[seat]?.resources.influence).toBe(before - V2_CLAIM_COST);
    expect(next.version).toBe(state.version + 1);

    const made = result.events.find((event) => event.type === 'CLAIM_MADE');
    expect(made?.visibility).toBe('PUBLIC');
    expect(made?.payload.claimId).toBe(next.claim?.claimId);
    expect(() => assertV2Invariants(next)).not.toThrow();
  });

  it('rejects a second claim, a non-active claim, and a claim without Influence', () => {
    const state = startV2();
    const seat = state.activeSeat;
    const first = reduceV2(state, actionFor(state, seat, 'DECLARE_CLAIM', { claimType: 'KEEP' }), {
      now: 2_000,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error(`${first.error.code}: ${first.error.message}`);

    const second = reduceV2(first.state, actionFor(first.state, seat, 'DECLARE_CLAIM', { claimType: 'DISCARD' }), {
      now: 2_000,
    });
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.error.code).toBe('ILLEGAL_ACTION');

    const other = activeOpponent(state, seat);
    const notYourTurn = reduceV2(state, actionFor(state, other.seatIndex, 'DECLARE_CLAIM', { claimType: 'KEEP' }), {
      now: 2_000,
    });
    expect(notYourTurn.ok).toBe(false);
    if (notYourTurn.ok) return;
    expect(notYourTurn.error.code).toBe('NOT_YOUR_TURN');

    const broke = mutableState(state);
    const actor = broke.seats[seat];
    if (actor) actor.resources.influence = 0;
    const exhausted = reduceV2(broke, actionFor(broke, seat, 'DECLARE_CLAIM', { claimType: 'KEEP' }), {
      now: 2_000,
    });
    expect(exhausted.ok).toBe(false);
    if (exhausted.ok) return;
    expect(exhausted.error.code).toBe('RESOURCE_EXHAUSTED');
  });

  it('rejects a DISCARD_TARGET claim naming a card outside the hand or the Joker', () => {
    const state = startV2();
    const seat = state.activeSeat;
    const claimant = state.seats[seat];
    if (!claimant) throw new Error('No claimant');
    const outside = ALL_CARDS.map((card) => card.id).find(
      (cardId) => cardId !== JOKER_ID && !claimant.hand.includes(cardId),
    );
    if (!outside) throw new Error('No outside card');

    const outsideResult = reduceV2(
      state,
      actionFor(state, seat, 'DECLARE_CLAIM', { claimType: 'DISCARD_TARGET', cardId: outside }),
      { now: 2_000 },
    );
    expect(outsideResult.ok).toBe(false);
    if (outsideResult.ok) return;
    expect(outsideResult.error.code).toBe('CARD_NOT_IN_HAND');

    const jokerSeat = state.seats.find((entry) => entry.hand.includes(JOKER_ID));
    if (jokerSeat) {
      const mutable = mutableState(state);
      mutable.activeSeat = jokerSeat.seatIndex;
      const jokerResult = reduceV2(
        mutable,
        actionFor(mutable, jokerSeat.seatIndex, 'DECLARE_CLAIM', {
          claimType: 'DISCARD_TARGET',
          cardId: JOKER_ID,
        }),
        { now: 2_000 },
      );
      expect(jokerResult.ok).toBe(false);
      if (jokerResult.ok) return;
      expect(jokerResult.error.code).toBe('ILLEGAL_ACTION');
    }
  });

  it('lets another active player challenge once, spends Influence, and allows a second challenger', () => {
    const state = startV2();
    const claimantSeat = state.activeSeat;
    const declared = reduceV2(state, actionFor(state, claimantSeat, 'DECLARE_CLAIM', { claimType: 'KEEP' }), {
      now: 2_000,
    });
    expect(declared.ok).toBe(true);
    if (!declared.ok) throw new Error(`${declared.error.code}: ${declared.error.message}`);
    const claimId = declared.state.claim?.claimId;
    if (!claimId) throw new Error('No claim');

    const challenger = activeOpponent(declared.state, claimantSeat);
    const before = challenger.resources.influence;
    const challenged = reduceV2(
      declared.state,
      actionFor(declared.state, challenger.seatIndex, 'CHALLENGE', { claimId }),
      { now: 2_000 },
    );
    expect(challenged.ok).toBe(true);
    if (!challenged.ok) throw new Error(`${challenged.error.code}: ${challenged.error.message}`);

    expect(challenged.state.claim?.challengers).toContain(challenger.seatIndex);
    expect(challenged.state.seats[challenger.seatIndex]?.resources.influence).toBe(before - V2_CHALLENGE_COST);
    const event = challenged.events.find((entry) => entry.type === 'CHALLENGE');
    expect(event?.visibility).toBe('PUBLIC');

    const duplicate = reduceV2(
      challenged.state,
      actionFor(challenged.state, challenger.seatIndex, 'CHALLENGE', { claimId }),
      { now: 2_000 },
    );
    expect(duplicate.ok).toBe(false);
    if (duplicate.ok) return;
    expect(duplicate.error.code).toBe('ILLEGAL_ACTION');

    const self = reduceV2(declared.state, actionFor(declared.state, claimantSeat, 'CHALLENGE'), {
      now: 2_000,
    });
    expect(self.ok).toBe(false);
    if (self.ok) return;
    expect(self.error.code).toBe('ILLEGAL_ACTION');

    const second = challenged.state.seats.find(
      (entry) =>
        entry.status === 'ACTIVE' &&
        entry.seatIndex !== claimantSeat &&
        entry.seatIndex !== challenger.seatIndex,
    );
    if (second) {
      const secondChallenge = reduceV2(
        challenged.state,
        actionFor(challenged.state, second.seatIndex, 'CHALLENGE'),
        { now: 2_000 },
      );
      expect(secondChallenge.ok).toBe(true);
      if (!secondChallenge.ok) throw new Error(`${secondChallenge.error.code}: ${secondChallenge.error.message}`);
      expect(secondChallenge.state.claim?.challengers).toHaveLength(2);
      expect(() => assertV2Invariants(secondChallenge.state)).not.toThrow();
    }

    const noClaim = startV2();
    const challenger2 = activeOpponent(noClaim, noClaim.activeSeat);
    const noClaimResult = reduceV2(noClaim, actionFor(noClaim, challenger2.seatIndex, 'CHALLENGE'), {
      now: 2_000,
    });
    expect(noClaimResult.ok).toBe(false);
    if (noClaimResult.ok) return;
    expect(noClaimResult.error.code).toBe('WRONG_PHASE');
  });

  it('judges a true unchallenged KEEP claim and restores Resolve', () => {
    const state = startV2();
    const seat = state.activeSeat;
    const mutable = mutableState(state);
    const claimant = mutable.seats[seat];
    if (!claimant) throw new Error('No claimant');
    claimant.resources.resolve = 1;

    const declared = reduceV2(mutable, actionFor(mutable, seat, 'DECLARE_CLAIM', { claimType: 'KEEP' }), {
      now: 2_000,
    });
    expect(declared.ok).toBe(true);
    if (!declared.ok) throw new Error(`${declared.error.code}: ${declared.error.message}`);

    const prepared = mutableState(declared.state);
    const { handCard, drawnCard } = setupNoMatchDiscard(prepared, seat);
    const result = reduceV2(prepared, actionFor(prepared, seat, 'CHOOSE_DISCARD', { cardId: handCard }), {
      now: 2_000,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);

    expect(result.state.claim).toBeNull();
    expect(result.state.seats[seat]?.resources.resolve).toBe(V2_MAX_RESOLVE);
    expect(result.state.seats[seat]?.hand).toContain(drawnCard);
    const judged = result.events.find((event) => event.type === 'CLAIM_JUDGED');
    expect(judged?.visibility).toBe('PUBLIC');
    expect(judged?.payload.outcome).toBe('TRUE');
    expect(judged?.payload.drawnCard).toBe(drawnCard);
    expect(() => assertV2Invariants(result.state)).not.toThrow();
  });

  it('judges a false unchallenged claim and penalises Influence', () => {
    const state = startV2();
    const seat = state.activeSeat;
    const mutable = mutableState(state);
    const claimant = mutable.seats[seat];
    if (!claimant) throw new Error('No claimant');
    claimant.resources.influence = 2;

    const declared = reduceV2(mutable, actionFor(mutable, seat, 'DECLARE_CLAIM', { claimType: 'KEEP' }), {
      now: 2_000,
    });
    expect(declared.ok).toBe(true);
    if (!declared.ok) throw new Error(`${declared.error.code}: ${declared.error.message}`);
    expect(declared.state.seats[seat]?.resources.influence).toBe(1);

    const prepared = mutableState(declared.state);
    const { drawnCard } = setupNoMatchDiscard(prepared, seat);
    const result = reduceV2(prepared, actionFor(prepared, seat, 'CHOOSE_DISCARD', { cardId: drawnCard }), {
      now: 2_000,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);

    expect(result.state.claim).toBeNull();
    expect(result.state.seats[seat]?.resources.influence).toBe(0);
    expect(result.state.seats[seat]?.hand).not.toContain(drawnCard);
    const judged = result.events.find((event) => event.type === 'CLAIM_JUDGED');
    expect(judged?.payload.outcome).toBe('FALSE');
    expect(() => assertV2Invariants(result.state)).not.toThrow();
  });

  it('uses the final action after an ability: Jack retention turns a DISCARD claim false', () => {
    const state = startV2();
    const seat = state.activeSeat;
    const mutable = mutableState(state);
    ensureCardInHand(mutable, seat, 'J');

    const declared = reduceV2(mutable, actionFor(mutable, seat, 'DECLARE_CLAIM', { claimType: 'DISCARD' }), {
      now: 2_000,
    });
    expect(declared.ok).toBe(true);
    if (!declared.ok) throw new Error(`${declared.error.code}: ${declared.error.message}`);

    // Simulate the no-match draw that the claim refers to, then let the Jack
    // override the mandatory discard by retaining the drawn card.
    const prepared = mutableState(declared.state);
    const seatState = prepared.seats[seat];
    if (!seatState) throw new Error('No seat');
    const drawnIndex = prepared.deck.findIndex((cardId) => cardId !== JOKER_ID);
    if (drawnIndex === -1) throw new Error('No deck card');
    const [drawnCard] = prepared.deck.splice(drawnIndex, 1);
    if (!drawnCard) throw new Error('No drawn card');
    prepared.phase = 'AWAITING_DISCARD';
    prepared.source = 'DECK';
    prepared.drawn = { cardId: drawnCard, from: 'DECK', targetSeat: null };
    prepared.pending = { type: 'DISCARD', options: [drawnCard] };
    if (prepared.claim) prepared.claim.drawnCard = drawnCard;

    const resolveBefore = seatState.resources.resolve;
    const influenceBefore = seatState.resources.influence;
    const result = reduceV2(prepared, actionFor(prepared, seat, 'PLAY_ABILITY', { ability: 'JACK' }), {
      now: 2_000,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);

    expect(result.state.claim).toBeNull();
    expect(result.state.seats[seat]?.hand).toContain(drawnCard);
    expect(result.state.seats[seat]?.resources.resolve).toBe(resolveBefore - 1);
    expect(result.state.seats[seat]?.resources.influence).toBe(influenceBefore - 1);
    const judged = result.events.find((event) => event.type === 'CLAIM_JUDGED');
    expect(judged?.payload.outcome).toBe('FALSE');
    expect(judged?.payload.drawnCard).toBe(drawnCard);
    expect(() => assertV2Invariants(result.state)).not.toThrow();
  });

  it('judges a challenged true claim: claimant gains Resolve, challenger only loses the challenge cost', () => {
    const state = startV2();
    const seat = state.activeSeat;
    const mutable = mutableState(state);
    const claimant = mutable.seats[seat];
    if (!claimant) throw new Error('No claimant');
    claimant.resources.resolve = 1;

    const declared = reduceV2(mutable, actionFor(mutable, seat, 'DECLARE_CLAIM', { claimType: 'KEEP' }), {
      now: 2_000,
    });
    expect(declared.ok).toBe(true);
    if (!declared.ok) throw new Error(`${declared.error.code}: ${declared.error.message}`);

    const challenger = activeOpponent(declared.state, seat);
    const challenged = reduceV2(
      declared.state,
      actionFor(declared.state, challenger.seatIndex, 'CHALLENGE'),
      { now: 2_000 },
    );
    expect(challenged.ok).toBe(true);
    if (!challenged.ok) throw new Error(`${challenged.error.code}: ${challenged.error.message}`);
    const challengerAfterChallenge = challenged.state.seats[challenger.seatIndex]?.resources.influence;
    if (challengerAfterChallenge === undefined) throw new Error('No challenger');

    const prepared = mutableState(challenged.state);
    const { handCard } = setupNoMatchDiscard(prepared, seat);
    const result = reduceV2(prepared, actionFor(prepared, seat, 'CHOOSE_DISCARD', { cardId: handCard }), {
      now: 2_000,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);

    expect(result.state.seats[seat]?.resources.resolve).toBe(V2_MAX_RESOLVE);
    // The challenger already paid V2_CHALLENGE_COST at declaration; v2.2 §2.4
    // and L-4 define no further penalty when the claim is proven true.
    expect(result.state.seats[challenger.seatIndex]?.resources.influence).toBe(
      challengerAfterChallenge,
    );
    const judged = result.events.find((event) => event.type === 'CLAIM_JUDGED');
    expect(judged?.payload.outcome).toBe('TRUE');
    expect(judged?.payload.challengers).toEqual([
      expect.objectContaining({ seat: challenger.seatIndex }),
    ]);
    expect(() => assertV2Invariants(result.state)).not.toThrow();
  });

  it('judges a challenged false claim: claimant loses Influence, challenger gains Influence (cap enforced)', () => {
    const state = startV2();
    const seat = state.activeSeat;
    const mutable = mutableState(state);
    const declared = reduceV2(mutable, actionFor(mutable, seat, 'DECLARE_CLAIM', { claimType: 'KEEP' }), {
      now: 2_000,
    });
    expect(declared.ok).toBe(true);
    if (!declared.ok) throw new Error(`${declared.error.code}: ${declared.error.message}`);

    const challenger = activeOpponent(declared.state, seat);
    const withCap = mutableState(declared.state);
    const challengerState = withCap.seats[challenger.seatIndex];
    if (!challengerState) throw new Error('No challenger');
    challengerState.resources.influence = V2_MAX_INFLUENCE;
    const challenged = reduceV2(withCap, actionFor(withCap, challenger.seatIndex, 'CHALLENGE'), {
      now: 2_000,
    });
    expect(challenged.ok).toBe(true);
    if (!challenged.ok) throw new Error(`${challenged.error.code}: ${challenged.error.message}`);
    expect(challenged.state.seats[challenger.seatIndex]?.resources.influence).toBe(V2_MAX_INFLUENCE - 1);

    const prepared = mutableState(challenged.state);
    const { drawnCard } = setupNoMatchDiscard(prepared, seat);
    const result = reduceV2(prepared, actionFor(prepared, seat, 'CHOOSE_DISCARD', { cardId: drawnCard }), {
      now: 2_000,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);

    expect(result.state.seats[seat]?.resources.influence).toBe(1);
    expect(result.state.seats[challenger.seatIndex]?.resources.influence).toBe(V2_MAX_INFLUENCE);
    const judged = result.events.find((event) => event.type === 'CLAIM_JUDGED');
    expect(judged?.payload.outcome).toBe('FALSE');
    expect(() => assertV2Invariants(result.state)).not.toThrow();
  });

  it('voids the claim when the claimant is eliminated during resolution', () => {
    const state = startV2();
    const seat = state.activeSeat;
    const mutable = mutableState(state);
    const claimant = mutable.seats[seat];
    if (!claimant) throw new Error('No claimant');
    claimant.resources.resolve = 1;

    const declared = reduceV2(mutable, actionFor(mutable, seat, 'DECLARE_CLAIM', { claimType: 'DISCARD' }), {
      now: 2_000,
    });
    expect(declared.ok).toBe(true);
    if (!declared.ok) throw new Error(`${declared.error.code}: ${declared.error.message}`);

    const prepared = mutableState(declared.state);
    const preparedClaimant = prepared.seats[seat];
    if (!preparedClaimant) throw new Error('No claimant');
    const handCard = preparedClaimant.hand.find((cardId) => cardId !== JOKER_ID);
    if (!handCard) throw new Error('No hand card');
    const rank = cardRank(handCard);
    if (!rank) throw new Error('No rank');

    for (const cardId of [...preparedClaimant.hand]) {
      if (cardId === handCard) continue;
      preparedClaimant.hand = preparedClaimant.hand.filter((entry) => entry !== cardId);
      prepared.discard.push({ cardId, fromSeat: seat, reason: 'ABILITY', at: 1, pairId: null });
    }

    const drawnIndex = prepared.deck.findIndex((cardId) => cardRank(cardId) === rank);
    if (drawnIndex === -1) throw new Error('No matching deck card');
    const [drawnCard] = prepared.deck.splice(drawnIndex, 1);
    if (!drawnCard) throw new Error('No drawn card');
    prepared.phase = 'AWAITING_MATCH';
    prepared.source = 'DECK';
    prepared.drawn = { cardId: drawnCard, from: 'DECK', targetSeat: null };
    prepared.pending = { type: 'MATCH', options: [handCard] };
    if (prepared.claim) prepared.claim.drawnCard = drawnCard;

    const result = reduceV2(prepared, actionFor(prepared, seat, 'CHOOSE_MATCH', { cardId: handCard }), {
      now: 2_000,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);

    expect(result.state.claim).toBeNull();
    expect(result.state.seats[seat]?.status).toBe('ELIMINATED');
    expect(result.state.seats[seat]?.resources.resolve).toBe(1);
    const judged = result.events.find((event) => event.type === 'CLAIM_JUDGED');
    expect(judged?.payload.outcome).toBe('VOID');
    expect(() => assertV2Invariants(result.state)).not.toThrow();
  });

  it('voids the claim when a Joker theft ends the game before judgment', () => {
    const state = startV2();
    const mutable = mutableState(state);
    const active = mutable.seats.filter((seat) => seat.status === 'ACTIVE');
    if (active.length < 3) throw new Error('Need at least three active seats');
    const claimant = active[0];
    const target = active[1];
    if (!claimant || !target) throw new Error('No contenders');

    // Move the Joker into the target's hand, then scrap every other card zone.
    let jokerFound = false;
    for (const seat of mutable.seats) {
      const jokerIndex = seat.hand.indexOf(JOKER_ID);
      if (jokerIndex !== -1) {
        seat.hand.splice(jokerIndex, 1);
        jokerFound = true;
      }
    }
    const deckJokerIndex = mutable.deck.indexOf(JOKER_ID);
    if (deckJokerIndex !== -1) {
      mutable.deck.splice(deckJokerIndex, 1);
      jokerFound = true;
    }
    if (!jokerFound) throw new Error('Joker not found');
    target.hand.push(JOKER_ID);

    for (const seat of mutable.seats) {
      if (seat.status !== 'ACTIVE' || seat.seatIndex === claimant.seatIndex || seat.seatIndex === target.seatIndex) {
        continue;
      }
      for (const cardId of [...seat.hand]) {
        mutable.discard.push({ cardId, fromSeat: seat.seatIndex, reason: 'ELIMINATION', at: 1, pairId: null });
      }
      seat.hand = [];
      seat.status = 'ELIMINATED';
      seat.eliminatedAt = 1;
      seat.eliminationReason = 'ZERO_CARDS';
    }

    for (const cardId of [...target.hand]) {
      if (cardId === JOKER_ID) continue;
      target.hand = target.hand.filter((entry) => entry !== cardId);
      mutable.discard.push({ cardId, fromSeat: target.seatIndex, reason: 'ELIMINATION', at: 1, pairId: null });
    }
    for (const cardId of [...mutable.deck]) {
      mutable.discard.push({ cardId, fromSeat: -1, reason: 'ELIMINATION', at: 1, pairId: null });
    }
    mutable.deck = [];
    mutable.source = 'HAND';
    mutable.phase = 'AWAITING_TARGET';
    mutable.activeSeat = claimant.seatIndex;
    mutable.jokerHolderSeat = target.seatIndex;
    mutable.jokerCustody = [
      { seq: 1, fromSeat: null, toSeat: target.seatIndex, reason: 'DEAL', turnNumber: mutable.turnNumber, at: 1_000 },
    ];
    mutable.showdown = null;
    mutable.pending = null;
    mutable.drawn = null;

    const declared = reduceV2(
      mutable,
      actionFor(mutable, claimant.seatIndex, 'DECLARE_CLAIM', { claimType: 'KEEP' }),
      { now: 2_000 },
    );
    expect(declared.ok).toBe(true);
    if (!declared.ok) throw new Error(`${declared.error.code}: ${declared.error.message}`);

    const result = reduceV2(
      declared.state,
      actionFor(declared.state, claimant.seatIndex, 'DRAW_FROM_HAND', { targetSeat: target.seatIndex }),
      { now: 2_000 },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);

    expect(result.state.phase).toBe('GAME_OVER');
    expect(result.state.endReason).toBe('LAST_WITH_JOKER');
    expect(result.state.winnerSeat).toBe(claimant.seatIndex);
    expect(result.state.claim).toBeNull();
    const judged = result.events.find((event) => event.type === 'CLAIM_JUDGED');
    expect(judged?.payload.outcome).toBe('VOID');
    expect(judged?.payload.reason).toBe('GAME_OVER');
    expect(() => assertV2Invariants(result.state)).not.toThrow();
  });

  it('keeps the claim live through the mandatory draw and judges at resolution completion', () => {
    const state = startV2();
    const seat = state.activeSeat;
    const declared = reduceV2(state, actionFor(state, seat, 'DECLARE_CLAIM', { claimType: 'DISCARD' }), {
      now: 2_000,
    });
    expect(declared.ok).toBe(true);
    if (!declared.ok) throw new Error(`${declared.error.code}: ${declared.error.message}`);

    const draw = reduceV2(declared.state, actionFor(declared.state, seat, 'DRAW_FROM_DECK'), { now: 2_000 });
    expect(draw.ok).toBe(true);
    if (!draw.ok) throw new Error(`${draw.error.code}: ${draw.error.message}`);

    if (!draw.state.claim) {
      expect(draw.events.some((event) => event.type === 'CLAIM_JUDGED')).toBe(true);
      expect(() => assertV2Invariants(draw.state)).not.toThrow();
      return;
    }

    expect(draw.state.claim.drawnCard).not.toBeNull();
    if (draw.state.phase === 'AWAITING_DISCARD') {
      const option = draw.state.pending?.type === 'DISCARD' ? draw.state.pending.options[0] : undefined;
      if (!option) throw new Error('No discard option');
      const choice = reduceV2(draw.state, actionFor(draw.state, seat, 'CHOOSE_DISCARD', { cardId: option }), {
        now: 2_000,
      });
      expect(choice.ok).toBe(true);
      if (!choice.ok) throw new Error(`${choice.error.code}: ${choice.error.message}`);
      expect(choice.state.claim).toBeNull();
      expect(choice.events.some((event) => event.type === 'CLAIM_JUDGED')).toBe(true);
      expect(() => assertV2Invariants(choice.state)).not.toThrow();
    } else if (draw.state.phase === 'AWAITING_MATCH') {
      const option = draw.state.pending?.type === 'MATCH' ? draw.state.pending.options[0] : undefined;
      if (!option) throw new Error('No match option');
      const choice = reduceV2(draw.state, actionFor(draw.state, seat, 'CHOOSE_MATCH', { cardId: option }), {
        now: 2_000,
      });
      expect(choice.ok).toBe(true);
      if (!choice.ok) throw new Error(`${choice.error.code}: ${choice.error.message}`);
      expect(choice.state.claim).toBeNull();
      expect(choice.events.some((event) => event.type === 'CLAIM_JUDGED')).toBe(true);
      expect(() => assertV2Invariants(choice.state)).not.toThrow();
    }
  });

  it('produces identical state and events for identical claim/challenge sequences', () => {
    const run = () => {
      const start = startV2();
      const seat = start.activeSeat;
      const declared = reduceV2(start, actionFor(start, seat, 'DECLARE_CLAIM', { claimType: 'KEEP' }), {
        now: 2_000,
      });
      if (!declared.ok) throw new Error(`${declared.error.code}: ${declared.error.message}`);
      const challenger = activeOpponent(declared.state, seat);
      const challenged = reduceV2(
        declared.state,
        actionFor(declared.state, challenger.seatIndex, 'CHALLENGE'),
        { now: 2_000 },
      );
      if (!challenged.ok) throw new Error(`${challenged.error.code}: ${challenged.error.message}`);
      return challenged;
    };

    const first = run();
    const second = run();
    expect(first.state).toEqual(second.state);
    expect(first.events).toEqual(second.events);
  });
});

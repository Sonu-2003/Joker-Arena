import { describe, expect, it } from 'vitest';
import { createV2Game, reduceV2 } from '../src/v2/v2engine.js';
import { assertV2Invariants, V2InvariantError } from '../src/v2/v2invariants.js';
import { redactV2Events, redactV2State } from '../src/v2/v2redact.js';
import { ALL_CARDS, JOKER_ID, rankOf } from '../src/index.js';
import type { CardId } from '../src/index.js';
import type { V2Action, V2CreateGameInput, V2GameEvent, V2GameState } from '../src/v2/v2types.js';

type DeepMutable<T> = T extends readonly (infer U)[]
  ? DeepMutable<U>[]
  : T extends object
    ? { -readonly [K in keyof T]: DeepMutable<T[K]> }
    : T;

type MutableV2GameState = DeepMutable<V2GameState>;

const FOUR_PLAYERS = [
  { id: 'p0', name: 'Mara' },
  { id: 'p1', name: 'Cass' },
  { id: 'p2', name: 'Theo' },
  { id: 'p3', name: 'Iris' },
] as const;

const SIX_PLAYERS = [
  ...FOUR_PLAYERS,
  { id: 'p4', name: 'Noor' },
  { id: 'p5', name: 'Ravi' },
] as const;

function inputFor(
  players: readonly { id: string; name: string }[],
  seed = 'v2-negotiation-seed',
): V2CreateGameInput {
  return {
    players: players.map((player) => ({ ...player })),
    seed,
    tableId: 'v2-negotiation-table',
    now: 1_000,
  };
}

function startV2(
  input: Partial<V2CreateGameInput> = {},
  players: readonly { id: string; name: string }[] = FOUR_PLAYERS,
): V2GameState {
  const result = createV2Game({ ...inputFor(players), ...input });
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
  return result.state;
}

/** Deterministically scans seeds for a start state satisfying a predicate. */
function findState(
  predicate: (state: V2GameState) => boolean,
  players: readonly { id: string; name: string }[] = FOUR_PLAYERS,
): V2GameState {
  for (let index = 0; index < 300; index += 1) {
    const state = startV2({ seed: `v2-negotiation-${index}` }, players);
    if (predicate(state)) return state;
  }
  throw new Error('No deterministic seed satisfied the negotiation fixture predicate');
}

function mutableOf(state: V2GameState): MutableV2GameState {
  return structuredClone(state) as unknown as MutableV2GameState;
}

function mutableSeat(state: MutableV2GameState, seatIndex: number): MutableV2GameState['seats'][number] {
  const seat = state.seats[seatIndex];
  if (!seat) throw new Error(`Missing seat ${seatIndex}`);
  return seat;
}

function actionFor(
  state: V2GameState,
  seatIndex: number,
  type:
    | 'PROPOSE_NEGOTIATION'
    | 'RESPOND_NEGOTIATION'
    | 'DRAW_FROM_DECK'
    | 'DRAW_FROM_HAND'
    | 'CHOOSE_MATCH'
    | 'CHOOSE_DISCARD'
    | 'DECLARE_CLAIM'
    | 'PLAY_ABILITY'
    | 'FORFEIT',
  extra: {
    targetSeat?: number;
    offeredCardId?: CardId;
    requestedCardId?: CardId;
    proposalId?: string;
    response?: 'ACCEPT' | 'DECLINE';
    returnCardId?: CardId;
    cardId?: CardId;
    claimType?: 'KEEP' | 'DISCARD' | 'DISCARD_TARGET';
    ability?: 'ACE' | 'KING' | 'QUEEN' | 'JACK';
  } = {},
): V2Action {
  const seat = state.seats[seatIndex];
  if (!seat?.playerId) throw new Error(`No player at seat ${seatIndex}`);
  const base = { playerId: seat.playerId, expectedVersion: state.version };
  switch (type) {
    case 'PROPOSE_NEGOTIATION':
      return {
        ...base,
        type,
        targetSeat: extra.targetSeat ?? 0,
        offeredCardId: extra.offeredCardId ?? JOKER_ID,
        requestedCardId: extra.requestedCardId ?? JOKER_ID,
      };
    case 'RESPOND_NEGOTIATION':
      return {
        ...base,
        type,
        proposalId: extra.proposalId ?? 'missing',
        response: extra.response ?? 'ACCEPT',
        ...(extra.returnCardId === undefined ? {} : { returnCardId: extra.returnCardId }),
      };
    case 'DRAW_FROM_HAND':
      return { ...base, type, targetSeat: extra.targetSeat ?? 0 };
    case 'CHOOSE_MATCH':
    case 'CHOOSE_DISCARD':
      return { ...base, type, cardId: extra.cardId ?? JOKER_ID };
    case 'DECLARE_CLAIM':
      return {
        ...base,
        type,
        claimType: extra.claimType ?? 'DISCARD',
        ...(extra.cardId === undefined ? {} : { cardId: extra.cardId }),
      };
    case 'PLAY_ABILITY':
      return {
        ...base,
        type,
        ability: extra.ability ?? 'ACE',
        ...(extra.targetSeat === undefined ? {} : { targetSeat: extra.targetSeat }),
      };
    default:
      return { ...base, type };
  }
}

function attempt(
  state: V2GameState,
  action: V2Action,
  now = 2_000,
):
  | { ok: true; state: V2GameState; events: readonly V2GameEvent[] }
  | { ok: false; code: string; message: string } {
  const result = reduceV2(state, action, { now });
  if (!result.ok) return { ok: false, code: result.error.code, message: result.error.message };
  return { ok: true, state: result.state, events: result.events };
}

function act(
  state: V2GameState,
  action: V2Action,
  now = 2_000,
): { state: V2GameState; events: readonly V2GameEvent[] } {
  const result = attempt(state, action, now);
  if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
  assertV2Invariants(result.state);
  return { state: result.state, events: result.events };
}

function failure(
  state: V2GameState,
  action: V2Action,
  now = 2_000,
): { code: string; message: string } {
  const result = attempt(state, action, now);
  if (result.ok) throw new Error('Expected the negotiation action to be rejected');
  return { code: result.code, message: result.message };
}

function nonJoker(hand: readonly CardId[]): CardId | undefined {
  return hand.find((cardId) => cardId !== JOKER_ID);
}

interface Pair {
  readonly fromSeat: number;
  readonly targetSeat: number;
  readonly offeredCardId: CardId;
  readonly requestedCardId: CardId;
}

function pickPair(state: V2GameState): Pair {
  const fromSeat = state.activeSeat;
  const offeredCardId = nonJoker(state.seats[fromSeat]?.hand ?? []);
  if (!offeredCardId) throw new Error('The active seat has no negotiable card');
  for (const seat of state.seats) {
    if (seat.status !== 'ACTIVE' || seat.seatIndex === fromSeat) continue;
    const requestedCardId = nonJoker(seat.hand);
    if (requestedCardId) return { fromSeat, targetSeat: seat.seatIndex, offeredCardId, requestedCardId };
  }
  throw new Error('No active target with a negotiable card');
}

function proposalAction(state: V2GameState, pair: Pair): V2Action {
  return actionFor(state, pair.fromSeat, 'PROPOSE_NEGOTIATION', {
    targetSeat: pair.targetSeat,
    offeredCardId: pair.offeredCardId,
    requestedCardId: pair.requestedCardId,
  });
}

function responseAction(
  state: V2GameState,
  seatIndex: number,
  proposalId: string,
  response: 'ACCEPT' | 'DECLINE',
  returnCardId?: CardId,
): V2Action {
  return actionFor(state, seatIndex, 'RESPOND_NEGOTIATION', {
    proposalId,
    response,
    ...(returnCardId === undefined ? {} : { returnCardId }),
  });
}

function proposeAndCommit(state: V2GameState, pair: Pair): {
  state: V2GameState;
  events: readonly V2GameEvent[];
  proposalId: string;
} {
  const proposal = act(state, proposalAction(state, pair));
  const negotiation = proposal.state.negotiations.at(-1);
  if (!negotiation) throw new Error('The proposal did not persist');
  return { state: proposal.state, events: proposal.events, proposalId: negotiation.proposalId };
}

/**
 * Completes the active seat's draw-and-discard so that `afterDiscard` runs the
 * frozen v2.2 pipeline: claim judgement -> consented negotiation execution ->
 * reservation expiry -> victory check. Returns the resulting state and every
 * event emitted during the cycle.
 */
function drawThenDiscard(
  state: V2GameState,
  seatIndex: number,
): { state: V2GameState; events: readonly V2GameEvent[] } {
  let current = state;
  const collected: V2GameEvent[] = [];

  if (current.phase === 'AWAITING_DRAW') {
    const drawn = act(current, actionFor(current, seatIndex, 'DRAW_FROM_DECK'));
    current = drawn.state;
    collected.push(...drawn.events);
  } else if (current.phase !== 'AWAITING_TARGET') {
    throw new Error(`Cannot draw in phase ${current.phase}`);
  }

  if (current.phase === 'AWAITING_MATCH' && current.pending?.type === 'MATCH') {
    const option = current.pending.options[0];
    if (!option) throw new Error('No match option');
    const chosen = act(current, actionFor(current, seatIndex, 'CHOOSE_MATCH', { cardId: option }));
    current = chosen.state;
    collected.push(...chosen.events);
  } else if (current.phase === 'AWAITING_DISCARD' && current.pending?.type === 'DISCARD') {
    const option = current.pending.options[0];
    if (!option) throw new Error('No discard option');
    const chosen = act(current, actionFor(current, seatIndex, 'CHOOSE_DISCARD', { cardId: option }));
    current = chosen.state;
    collected.push(...chosen.events);
  } else if (current.phase !== 'AWAITING_DRAW') {
    // A match resolution already ran `afterDiscard` (and thus execution) and
    // advanced the turn; nothing further is needed.
    throw new Error(`Unexpected phase ${current.phase} after draw`);
  }
  // If the phase is AWAITING_DRAW after the draw, a matched draw already ran
  // `afterDiscard` (execution included) and advanced the turn.
  return { state: current, events: collected };
}

/**
 * Redistributes the cards currently held by active seats. The Joker never moves
 * between seats (custody is unchanged); callers must keep it in its holder hand.
 * Sizes stay within the active-hand invariant bounds (1..6).
 */
function setHands(mutable: MutableV2GameState, specialSeat: number, desired: CardId[]): void {
  const occupied = mutable.seats.filter((seat) => seat.status === 'ACTIVE');
  const pool = occupied.flatMap((seat) => [...seat.hand]);
  const jokerSeat = occupied.find((seat) => seat.hand.includes(JOKER_ID))?.seatIndex;
  const wanted = [...desired];
  const wantedSet = new Set(wanted);
  if (wantedSet.size !== wanted.length) throw new Error('A desired hand contains a duplicate card');
  if (wanted.length < 1 || wanted.length > 6) throw new Error('The desired hand is outside 1..6 cards');
  if (jokerSeat === specialSeat && !wantedSet.has(JOKER_ID)) {
    throw new Error('The desired hand would move the Joker out of its holder seat');
  }
  if (wantedSet.has(JOKER_ID) && jokerSeat !== specialSeat) {
    throw new Error('The desired hand would move the Joker without custody');
  }
  for (const cardId of wanted) {
    if (!pool.includes(cardId)) throw new Error(`Card ${cardId} is not in an active hand`);
  }

  const others = occupied.filter((seat) => seat.seatIndex !== specialSeat);
  let rest = pool.filter((cardId) => !wantedSet.has(cardId));
  const allocations = new Map<number, CardId[]>();
  for (const seat of others) allocations.set(seat.seatIndex, []);
  if (jokerSeat !== undefined && jokerSeat !== specialSeat) {
    rest = rest.filter((cardId) => cardId !== JOKER_ID);
    allocations.get(jokerSeat)?.push(JOKER_ID);
  }
  let cursor = 0;
  for (const cardId of rest) {
    let placed = false;
    for (let step = 0; step < others.length; step += 1) {
      const seat = others[(cursor + step) % others.length];
      if (!seat) continue;
      const allocation = allocations.get(seat.seatIndex);
      if (!allocation || allocation.length >= 6) continue;
      allocation.push(cardId);
      cursor = (cursor + step + 1) % others.length;
      placed = true;
      break;
    }
    if (!placed) throw new Error('Could not redistribute the hand cards');
  }
  for (const seat of others) {
    const allocation = allocations.get(seat.seatIndex) ?? [];
    if (allocation.length === 0) throw new Error(`Seat ${seat.seatIndex} would be left with no cards`);
    mutableSeat(mutable, seat.seatIndex).hand = allocation;
  }
  mutableSeat(mutable, specialSeat).hand = wanted;
}

/** Moves every remaining deck card into the discard pile so source becomes HAND. */
function emptyDeckIntoDiscard(mutable: MutableV2GameState): void {
  for (const cardId of mutable.deck) {
    mutable.discard.push({ cardId, fromSeat: 0, reason: 'NO_MATCH', at: 1_000, pairId: null });
  }
  mutable.deck = [];
  mutable.source = 'HAND';
  mutable.phase = 'AWAITING_TARGET';
}

function putOnTopOfDeck(mutable: MutableV2GameState, cardId: CardId): void {
  if (!mutable.deck.includes(cardId)) throw new Error(`Card ${cardId} is not in the deck`);
  mutable.deck = [...mutable.deck.filter((candidate) => candidate !== cardId), cardId];
}

/** Finds a hand card that has a same-rank copy still in the deck. */
function deckMatchedHandCard(state: V2GameState): { handCard: CardId; deckCard: CardId } | null {
  const hands = state.seats.flatMap((seat) => [...seat.hand]);
  for (const deckCard of state.deck) {
    if (deckCard === JOKER_ID) continue;
    const rank = rankOf(deckCard);
    const handCard = hands.find((cardId) => cardId !== JOKER_ID && rankOf(cardId) === rank);
    if (handCard) return { handCard, deckCard };
  }
  return null;
}

describe('v2 negotiation', () => {
  it('charges one Influence at proposal and swaps exactly one card per side on acceptance', () => {
    const state = startV2();
    const pair = pickPair(state);
    const influenceBefore = state.seats[pair.fromSeat]?.resources.influence ?? 0;

    const { state: proposed, events: proposalEvents, proposalId } = proposeAndCommit(state, pair);
    const open = proposed.negotiations.find((entry) => entry.proposalId === proposalId);
    expect(open).toMatchObject({
      fromSeat: pair.fromSeat,
      toSeat: pair.targetSeat,
      offeredCard: pair.offeredCardId,
      requestedCard: pair.requestedCardId,
      status: 'PENDING',
      turnNumber: state.turnNumber,
    });
    expect(proposed.seats[pair.fromSeat]?.resources.influence).toBe(influenceBefore - 1);
    expect(proposed.seats[pair.fromSeat]?.hand).toContain(pair.offeredCardId);
    expect(proposed.seats[pair.targetSeat]?.hand).toContain(pair.requestedCardId);
    // N-10: negotiating never enters a blocking AWAITING_NEGOTIATION phase.
    expect(proposed.phase).toBe(state.phase);
    expect(proposed.phase).not.toBe('AWAITING_NEGOTIATION');
    // The Joker's custody and holder are untouched by negotiation.
    expect(proposed.jokerHolderSeat).toBe(state.jokerHolderSeat);
    expect(proposed.jokerCustody).toEqual(state.jokerCustody);

    // N-7: the proposal itself is participant-private (one event per participant).
    const proposedEvents = proposalEvents.filter((event) => event.type === 'NEGOTIATION_PROPOSED');
    expect(proposedEvents).toHaveLength(2);
    expect(proposedEvents.every((event) => event.visibility === 'PRIVATE')).toBe(true);
    expect(new Set(proposedEvents.map((event) => event.seat))).toEqual(
      new Set([pair.fromSeat, pair.targetSeat]),
    );
    expect(proposalEvents.some((event) => event.visibility === 'PUBLIC')).toBe(false);

    // Consent records consent but moves no cards and emits no public EXCHANGE.
    const consented = act(
      proposed,
      responseAction(proposed, pair.targetSeat, proposalId, 'ACCEPT', pair.requestedCardId),
    );
    const consentedNegotiation = consented.state.negotiations.find(
      (entry) => entry.proposalId === proposalId,
    );
    expect(consentedNegotiation?.status).toBe('CONSENTED');
    expect(consented.state.seats[pair.fromSeat]?.hand).toContain(pair.offeredCardId);
    expect(consented.state.seats[pair.targetSeat]?.hand).toContain(pair.requestedCardId);
    // D-1: the cost is charged once at proposal; consent charges nothing.
    expect(consented.state.seats[pair.fromSeat]?.resources.influence).toBe(influenceBefore - 1);
    expect(consented.events.some((event) => event.type === 'EXCHANGE')).toBe(false);
    expect(
      consented.events.some((event) => event.type === 'NEGOTIATION_CONSENTED'),
    ).toBe(true);

    // Execution happens after claim judgement, during turn resolution.
    const executed = drawThenDiscard(consented.state, pair.fromSeat);
    const resolved = executed.state.negotiations.find((entry) => entry.proposalId === proposalId);
    expect(resolved?.status).toBe('ACCEPTED');
    expect(executed.state.seats[pair.fromSeat]?.hand).not.toContain(pair.offeredCardId);
    expect(executed.state.seats[pair.fromSeat]?.hand).toContain(pair.requestedCardId);
    expect(executed.state.seats[pair.targetSeat]?.hand).not.toContain(pair.requestedCardId);
    expect(executed.state.seats[pair.targetSeat]?.hand).toContain(pair.offeredCardId);
    // D-1: the cost is charged once at proposal; execution charges nothing.
    expect(executed.state.seats[pair.fromSeat]?.resources.influence).toBe(influenceBefore - 1);
    expect(executed.state.seats[pair.targetSeat]?.resources.influence).toBe(
      state.seats[pair.targetSeat]?.resources.influence,
    );

    const exchange = executed.events.find((event) => event.type === 'EXCHANGE');
    expect(exchange?.visibility).toBe('PUBLIC');
    expect(exchange?.payload).toMatchObject({
      proposalId,
      fromSeat: pair.fromSeat,
      toSeat: pair.targetSeat,
    });
    expect(exchange?.payload).not.toHaveProperty('offeredCard');
    expect(exchange?.payload).not.toHaveProperty('requestedCard');
  });

  it('keeps a declined proposal private and never refunds the proposal Influence', () => {
    const state = startV2();
    const pair = pickPair(state);
    const influenceBefore = state.seats[pair.fromSeat]?.resources.influence ?? 0;
    const { state: proposed, proposalId } = proposeAndCommit(state, pair);

    const declined = act(
      proposed,
      responseAction(proposed, pair.targetSeat, proposalId, 'DECLINE'),
    );
    expect(declined.state.negotiations.find((entry) => entry.proposalId === proposalId)?.status).toBe(
      'DECLINED',
    );
    expect(declined.state.seats[pair.fromSeat]?.resources.influence).toBe(influenceBefore - 1);
    expect(declined.state.seats[pair.fromSeat]?.hand).toContain(pair.offeredCardId);
    expect(declined.state.seats[pair.targetSeat]?.hand).toContain(pair.requestedCardId);
    expect(declined.events.some((event) => event.type === 'EXCHANGE')).toBe(false);

    const declineEvents = declined.events.filter((event) => event.type === 'NEGOTIATION_DECLINED');
    expect(declineEvents).toHaveLength(2);
    expect(declineEvents.every((event) => event.visibility === 'PRIVATE')).toBe(true);
    expect(new Set(declineEvents.map((event) => event.seat))).toEqual(
      new Set([pair.fromSeat, pair.targetSeat]),
    );
  });

  it('blocks a second proposal by the same player in the same turn', () => {
    const state = startV2();
    const pair = pickPair(state);
    const { state: proposed, proposalId } = proposeAndCommit(state, pair);

    const declined = act(
      proposed,
      responseAction(proposed, pair.targetSeat, proposalId, 'DECLINE'),
    );
    const otherTarget = declined.state.seats.find(
      (seat) =>
        seat.status === 'ACTIVE' &&
        seat.seatIndex !== pair.fromSeat &&
        seat.seatIndex !== pair.targetSeat &&
        nonJoker(seat.hand) !== undefined,
    );
    if (!otherTarget) throw new Error('No second target');
    const second = attempt(
      declined.state,
      actionFor(declined.state, pair.fromSeat, 'PROPOSE_NEGOTIATION', {
        targetSeat: otherTarget.seatIndex,
        offeredCardId: pair.offeredCardId,
        requestedCardId: nonJoker(otherTarget.hand) ?? JOKER_ID,
      }),
    );
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.code).toBe('ILLEGAL_ACTION');
  });

  it('blocks self-targeting, empty seats, and eliminated seats', () => {
    const state = startV2();
    const pair = pickPair(state);

    const self = failure(
      state,
      actionFor(state, pair.fromSeat, 'PROPOSE_NEGOTIATION', {
        targetSeat: pair.fromSeat,
        offeredCardId: pair.offeredCardId,
        requestedCardId: pair.offeredCardId,
      }),
    );
    expect(self.code).toBe('TARGET_INVALID');

    const emptySeat = state.seats.find((seat) => seat.status === 'EMPTY');
    if (!emptySeat) throw new Error('No empty seat');
    const empty = failure(
      state,
      actionFor(state, pair.fromSeat, 'PROPOSE_NEGOTIATION', {
        targetSeat: emptySeat.seatIndex,
        offeredCardId: pair.offeredCardId,
        requestedCardId: pair.offeredCardId,
      }),
    );
    expect(empty.code).toBe('TARGET_INVALID');

    // Eliminate the target, then try to negotiate with it.
    const forfeit = act(
      state,
      actionFor(state, pair.targetSeat, 'FORFEIT'),
    );
    const eliminated = attempt(
      forfeit.state,
      actionFor(forfeit.state, pair.fromSeat, 'PROPOSE_NEGOTIATION', {
        targetSeat: pair.targetSeat,
        offeredCardId: pair.offeredCardId,
        requestedCardId: pair.requestedCardId,
      }),
    );
    expect(eliminated.ok).toBe(false);
    if (eliminated.ok) return;
    expect(eliminated.code).toBe('TARGET_INVALID');
  });

  it('rejects the Joker as an offered or requested card', () => {
    const jokerState = findState(
      (state) => state.seats[state.activeSeat]?.hand.includes(JOKER_ID) ?? false,
    );
    const fromSeat = jokerState.activeSeat;
    const target = jokerState.seats.find(
      (seat) => seat.status === 'ACTIVE' && seat.seatIndex !== fromSeat && nonJoker(seat.hand),
    );
    if (!target) throw new Error('No target');

    const offeredJoker = failure(
      jokerState,
      actionFor(jokerState, fromSeat, 'PROPOSE_NEGOTIATION', {
        targetSeat: target.seatIndex,
        offeredCardId: JOKER_ID,
        requestedCardId: nonJoker(target.hand) ?? JOKER_ID,
      }),
    );
    expect(offeredJoker.code).toBe('ILLEGAL_ACTION');

    const requestedJoker = failure(
      jokerState,
      actionFor(jokerState, fromSeat, 'PROPOSE_NEGOTIATION', {
        targetSeat: target.seatIndex,
        offeredCardId: jokerState.seats[fromSeat]?.hand.find((cardId) => cardId !== JOKER_ID) ?? JOKER_ID,
        requestedCardId: JOKER_ID,
      }),
    );
    expect(requestedJoker.code).toBe('ILLEGAL_ACTION');
  });

  it('does not let a Joker-only holder negotiate', () => {
    const jokerState = findState(
      (state) => state.seats[state.activeSeat]?.hand.includes(JOKER_ID) ?? false,
      SIX_PLAYERS,
    );
    const fromSeat = jokerState.activeSeat;
    const mutable = mutableOf(jokerState);
    setHands(mutable, fromSeat, [JOKER_ID]);
    mutable.activeSeat = fromSeat;
    mutable.phase = 'AWAITING_DRAW';
    mutable.source = 'DECK';
    mutable.pending = null;
    mutable.drawn = null;
    mutable.claim = null;

    const target = mutable.seats.find(
      (seat) => seat.status === 'ACTIVE' && seat.seatIndex !== fromSeat && nonJoker(seat.hand),
    );
    if (!target) throw new Error('No target');
    assertV2Invariants(mutable as unknown as V2GameState);

    const result = failure(
      mutable as unknown as V2GameState,
      actionFor(mutable as unknown as V2GameState, fromSeat, 'PROPOSE_NEGOTIATION', {
        targetSeat: target.seatIndex,
        offeredCardId: JOKER_ID,
        requestedCardId: nonJoker(target.hand) ?? JOKER_ID,
      }),
    );
    expect(result.code).toBe('ILLEGAL_ACTION');
  });

  it('requires the offered and requested cards to be in the named hands', () => {
    const state = startV2();
    const pair = pickPair(state);
    const otherCard = ALL_CARDS.map((card) => card.id).find(
      (cardId) =>
        cardId !== JOKER_ID &&
        !state.seats[pair.fromSeat]?.hand.includes(cardId) &&
        !state.seats[pair.targetSeat]?.hand.includes(cardId),
    );
    if (!otherCard) throw new Error('No third card');

    const notOffered = failure(
      state,
      actionFor(state, pair.fromSeat, 'PROPOSE_NEGOTIATION', {
        targetSeat: pair.targetSeat,
        offeredCardId: otherCard,
        requestedCardId: pair.requestedCardId,
      }),
    );
    expect(notOffered.code).toBe('CARD_NOT_IN_HAND');

    const notRequested = failure(
      state,
      actionFor(state, pair.fromSeat, 'PROPOSE_NEGOTIATION', {
        targetSeat: pair.targetSeat,
        offeredCardId: pair.offeredCardId,
        requestedCardId: otherCard,
      }),
    );
    expect(notRequested.code).toBe('CARD_NOT_IN_HAND');
  });

  it('rejects an acceptance that returns a different card and keeps the proposal open', () => {
    const state = startV2();
    const pair = pickPair(state);
    const { state: proposed, proposalId } = proposeAndCommit(state, pair);
    const alternative = proposed.seats[pair.targetSeat]?.hand.find(
      (cardId) => cardId !== JOKER_ID && cardId !== pair.requestedCardId,
    );
    if (!alternative) throw new Error('No alternative return card');

    const wrong = failure(
      proposed,
      responseAction(proposed, pair.targetSeat, proposalId, 'ACCEPT', alternative),
    );
    expect(wrong.code).toBe('ILLEGAL_ACTION');
    expect(proposed.negotiations.find((entry) => entry.proposalId === proposalId)?.status).toBe(
      'PENDING',
    );

    const missing = failure(
      proposed,
      responseAction(proposed, pair.targetSeat, proposalId, 'ACCEPT'),
    );
    expect(missing.code).toBe('ILLEGAL_ACTION');
  });

  it('cancels a consented exchange without card movement when the proposer has no Influence at execution', () => {
    const state = startV2();
    const pair = pickPair(state);
    const { state: proposed, proposalId } = proposeAndCommit(state, pair);

    // Proposer goes broke before consent: consent still records (influence is
    // revalidated at execution, not at consent).
    const mutable = mutableOf(proposed);
    mutableSeat(mutable, pair.fromSeat).resources.influence = 0;
    const noInfluence = mutable as unknown as V2GameState;
    assertV2Invariants(noInfluence);

    const beforeTargetHand = [...(noInfluence.seats[pair.targetSeat]?.hand ?? [])];

    const consented = act(
      noInfluence,
      responseAction(noInfluence, pair.targetSeat, proposalId, 'ACCEPT', pair.requestedCardId),
    );
    expect(consented.state.negotiations.find((entry) => entry.proposalId === proposalId)?.status).toBe(
      'CONSENTED',
    );
    expect(consented.state.seats[pair.fromSeat]?.resources.influence).toBe(0);
    expect(consented.state.seats[pair.fromSeat]?.hand).toContain(pair.offeredCardId);
    expect(consented.state.seats[pair.targetSeat]?.hand).toEqual(beforeTargetHand);
    expect(consented.events.some((event) => event.type === 'EXCHANGE')).toBe(false);

    // Execution during turn resolution cancels without card movement. The
    // ordinary draw/discard cycle still runs, so we assert the negotiation's
    // own cards did not move rather than comparing the whole hand.
    const executed = drawThenDiscard(consented.state, pair.fromSeat);
    const cancelled = executed.state.negotiations.find((entry) => entry.proposalId === proposalId);
    expect(cancelled?.status).toBe('CANCELLED');
    expect(executed.state.seats[pair.fromSeat]?.resources.influence).toBe(0);
    expect(executed.state.seats[pair.fromSeat]?.hand).toContain(pair.offeredCardId);
    expect(executed.state.seats[pair.targetSeat]?.hand).toEqual(beforeTargetHand);
    expect(executed.events.some((event) => event.type === 'EXCHANGE')).toBe(false);
    const cancellation = executed.events.find((event) => event.type === 'NEGOTIATION_CANCELLED');
    expect(cancellation?.payload.reason).toBe('INSUFFICIENT_INFLUENCE');
  });

  it('cancels an open proposal when a participant is eliminated', () => {
    const state = startV2();
    const pair = pickPair(state);
    const { state: proposed, proposalId } = proposeAndCommit(state, pair);
    const influenceAfterProposal = proposed.seats[pair.fromSeat]?.resources.influence;

    const forfeit = act(proposed, actionFor(proposed, pair.targetSeat, 'FORFEIT'));
    const cancelled = forfeit.state.negotiations.find((entry) => entry.proposalId === proposalId);
    expect(cancelled?.status).toBe('CANCELLED');
    expect(forfeit.state.seats[pair.fromSeat]?.resources.influence).toBe(influenceAfterProposal);
    expect(forfeit.state.seats[pair.targetSeat]?.hand).toEqual([]);
    expect(forfeit.events.some((event) => event.type === 'EXCHANGE')).toBe(false);
    const cancellation = forfeit.events.find((event) => event.type === 'NEGOTIATION_CANCELLED');
    expect(cancellation?.payload.reason).toBe('ELIMINATION');
    expect(cancellation?.payload.at).toBe(2_000);
  });

  it('timestamps negotiation cancellation at showdown entry with the action time', () => {
    // N-9/N-14: entering the Final Showdown cancels every open proposal. The
    // cancellation must carry the action timestamp, not the old sentinel 0.
    const state = startV2({}, FOUR_PLAYERS);
    const pair = pickPair(state);
    const { state: proposed, proposalId } = proposeAndCommit(state, pair);
    const others = proposed.seats.filter(
      (seat) =>
        seat.status === 'ACTIVE' &&
        seat.seatIndex !== pair.fromSeat &&
        seat.seatIndex !== pair.targetSeat,
    );
    const [first, second] = others;
    if (!first || !second) throw new Error('Need two non-participants');

    const afterFirst = act(proposed, actionFor(proposed, first.seatIndex, 'FORFEIT'), 6_000);
    expect(afterFirst.state.phase).not.toBe('SHOWDOWN_SETUP');

    const now = 6_543;
    const afterSecond = act(
      afterFirst.state,
      actionFor(afterFirst.state, second.seatIndex, 'FORFEIT'),
      now,
    );
    expect(afterSecond.state.phase).toBe('SHOWDOWN_SETUP');
    expect(afterSecond.state.negotiations.find((entry) => entry.proposalId === proposalId)?.status).toBe(
      'CANCELLED',
    );
    const cancellations = afterSecond.events.filter((event) => event.type === 'NEGOTIATION_CANCELLED');
    expect(cancellations.length).toBeGreaterThan(0);
    for (const event of cancellations) {
      expect(event.payload).toMatchObject({ reason: 'SHOWDOWN', at: now });
    }
  });

  it('expires a proposal at the end of the proposer turn without a refund', () => {
    const state = startV2();
    const pair = pickPair(state);
    const { state: proposed, proposalId } = proposeAndCommit(state, pair);
    const influenceAfterProposal = proposed.seats[pair.fromSeat]?.resources.influence;

    let current = proposed;
    let allEvents: V2GameEvent[] = [];
    let guard = 0;
    while (current.seats[pair.fromSeat]?.status === 'ACTIVE' && current.activeSeat === pair.fromSeat) {
      if (guard++ > 10) throw new Error('The turn did not advance');
      if (current.phase === 'AWAITING_DRAW') {
        const drawn = act(current, actionFor(current, current.activeSeat, 'DRAW_FROM_DECK'));
        current = drawn.state;
        allEvents = [...allEvents, ...drawn.events];
        continue;
      }
      if (current.phase === 'AWAITING_MATCH' && current.pending?.type === 'MATCH') {
        const option = current.pending.options[0];
        if (!option) throw new Error('No match option');
        const chosen = act(current, actionFor(current, current.activeSeat, 'CHOOSE_MATCH', { cardId: option }));
        current = chosen.state;
        allEvents = [...allEvents, ...chosen.events];
        continue;
      }
      if (current.phase === 'AWAITING_DISCARD' && current.pending?.type === 'DISCARD') {
        const option = current.pending.options[0];
        if (!option) throw new Error('No discard option');
        const chosen = act(current, actionFor(current, current.activeSeat, 'CHOOSE_DISCARD', { cardId: option }));
        current = chosen.state;
        allEvents = [...allEvents, ...chosen.events];
        continue;
      }
      throw new Error(`Unexpected phase ${current.phase}`);
    }

    const expired = current.negotiations.find((entry) => entry.proposalId === proposalId);
    expect(expired?.status).toBe('EXPIRED');
    expect(current.seats[pair.fromSeat]?.resources.influence).toBe(influenceAfterProposal);
    expect(current.seats[pair.fromSeat]?.hand).toContain(pair.offeredCardId);
    expect(current.seats[pair.targetSeat]?.hand).toContain(pair.requestedCardId);

    const expiryEvents = allEvents.filter((event) => event.type === 'NEGOTIATION_EXPIRED');
    expect(expiryEvents).toHaveLength(2);
    expect(expiryEvents.every((event) => event.visibility === 'PRIVATE')).toBe(true);
    expect(new Set(expiryEvents.map((event) => event.seat))).toEqual(
      new Set([pair.fromSeat, pair.targetSeat]),
    );
  });

  it('orders claim judgement before negotiation expiry and the next turn', () => {
    const state = startV2();
    const pair = pickPair(state);
    const claim = act(
      state,
      actionFor(state, pair.fromSeat, 'DECLARE_CLAIM', { claimType: 'DISCARD' }),
    );
    const { state: proposed, proposalId } = proposeAndCommit(claim.state, pair);

    let current = proposed;
    const allEvents: V2GameEvent[] = [];
    let guard = 0;
    while (current.negotiations.find((entry) => entry.proposalId === proposalId)?.status === 'PENDING') {
      if (guard++ > 10) throw new Error('The turn did not advance');
      if (current.phase === 'AWAITING_DRAW') {
        const drawn = act(current, actionFor(current, current.activeSeat, 'DRAW_FROM_DECK'));
        current = drawn.state;
        allEvents.push(...drawn.events);
        continue;
      }
      if (current.phase === 'AWAITING_MATCH' && current.pending?.type === 'MATCH') {
        const option = current.pending.options[0];
        if (!option) throw new Error('No match option');
        const chosen = act(current, actionFor(current, current.activeSeat, 'CHOOSE_MATCH', { cardId: option }));
        current = chosen.state;
        allEvents.push(...chosen.events);
        continue;
      }
      if (current.phase === 'AWAITING_DISCARD' && current.pending?.type === 'DISCARD') {
        const option = current.pending.options[0];
        if (!option) throw new Error('No discard option');
        const chosen = act(current, actionFor(current, current.activeSeat, 'CHOOSE_DISCARD', { cardId: option }));
        current = chosen.state;
        allEvents.push(...chosen.events);
        continue;
      }
      throw new Error(`Unexpected phase ${current.phase}`);
    }

    const judgeIndex = allEvents.findIndex((event) => event.type === 'CLAIM_JUDGED');
    const expiryIndex = allEvents.findIndex((event) => event.type === 'NEGOTIATION_EXPIRED');
    const turnEndIndex = allEvents.findIndex((event) => event.type === 'TURN_ENDED');
    expect(judgeIndex).toBeGreaterThanOrEqual(0);
    expect(expiryIndex).toBeGreaterThan(judgeIndex);
    expect(turnEndIndex).toBeGreaterThan(expiryIndex);
  });

  it('reserves the offered card from discard and match options', () => {
    const state = findState((candidate) => deckMatchedHandCard(candidate) !== null);
    const match = deckMatchedHandCard(state);
    if (!match) throw new Error('No deck-matched hand card');
    const fromSeat = state.activeSeat;
    const rank = rankOf(match.handCard);
    const fillers = state.seats
      .flatMap((seat) => [...seat.hand])
      .filter(
        (cardId) =>
          cardId !== JOKER_ID &&
          cardId !== match.handCard &&
          rankOf(cardId) !== rank &&
          cardId !== match.deckCard,
      )
      .slice(0, 4);
    if (fillers.length < 4) throw new Error('Not enough fillers');
    const holderJoker = state.seats[fromSeat]?.hand.includes(JOKER_ID);
    const desired = holderJoker ? [JOKER_ID, match.handCard, ...fillers.slice(0, 3)] : [match.handCard, ...fillers];

    const mutable = mutableOf(state);
    setHands(mutable, fromSeat, desired);
    mutable.activeSeat = fromSeat;
    mutable.phase = 'AWAITING_DRAW';
    mutable.source = 'DECK';
    putOnTopOfDeck(mutable, match.deckCard);
    const prepared = mutable as unknown as V2GameState;
    assertV2Invariants(prepared);

    const target = prepared.seats.find(
      (seat) => seat.status === 'ACTIVE' && seat.seatIndex !== fromSeat && nonJoker(seat.hand),
    );
    if (!target) throw new Error('No target');
    const pair = {
      fromSeat,
      targetSeat: target.seatIndex,
      offeredCardId: match.handCard,
      requestedCardId: nonJoker(target.hand) ?? JOKER_ID,
    };
    const { state: proposed, proposalId } = proposeAndCommit(prepared, pair);

    const drawn = act(proposed, actionFor(proposed, fromSeat, 'DRAW_FROM_DECK'));
    expect(drawn.state.phase).toBe('AWAITING_DISCARD');
    if (drawn.state.pending?.type !== 'DISCARD') throw new Error('No discard pending');
    expect(drawn.state.pending.options).not.toContain(match.handCard);
    expect(drawn.state.pending.options).toContain(match.deckCard);

    const reservedDiscard = failure(
      drawn.state,
      actionFor(drawn.state, fromSeat, 'CHOOSE_DISCARD', { cardId: match.handCard }),
    );
    expect(reservedDiscard.code).toBe('CARD_NOT_AN_OPTION');

    const done = act(
      drawn.state,
      actionFor(drawn.state, fromSeat, 'CHOOSE_DISCARD', { cardId: match.deckCard }),
    );
    expect(done.state.negotiations.find((entry) => entry.proposalId === proposalId)?.status).toBe(
      'EXPIRED',
    );
    expect(done.state.seats[fromSeat]?.hand).toContain(match.handCard);
  });

  it('releases a declined reservation so the offered card is discardable again', () => {
    // N-14: cancellation/decline must release the reservation. This reuses the
    // unmatched-draw setup: while pending the offered card is excluded from the
    // discard options, but after a decline it is legal again.
    const state = findState((candidate) => deckMatchedHandCard(candidate) !== null);
    const match = deckMatchedHandCard(state);
    if (!match) throw new Error('No deck-matched hand card');
    const fromSeat = state.activeSeat;
    const rank = rankOf(match.handCard);
    const fillers = state.seats
      .flatMap((seat) => [...seat.hand])
      .filter(
        (cardId) =>
          cardId !== JOKER_ID &&
          cardId !== match.handCard &&
          cardId !== match.deckCard &&
          rankOf(cardId) !== rank,
      )
      .slice(0, 4);
    if (fillers.length < 4) throw new Error('Not enough fillers');
    const holderJoker = state.seats[fromSeat]?.hand.includes(JOKER_ID);
    const desired = holderJoker
      ? [JOKER_ID, match.handCard, ...fillers.slice(0, 3)]
      : [match.handCard, ...fillers];

    const mutable = mutableOf(state);
    setHands(mutable, fromSeat, desired);
    mutable.activeSeat = fromSeat;
    mutable.phase = 'AWAITING_DRAW';
    mutable.source = 'DECK';
    const topCard = mutable.deck.find(
      (cardId) =>
        cardId !== JOKER_ID &&
        mutable.seats[fromSeat]?.hand.every((held) => rankOf(held) !== rankOf(cardId)),
    );
    if (!topCard) throw new Error('No unmatched top deck card');
    putOnTopOfDeck(mutable, topCard);
    const prepared = mutable as unknown as V2GameState;
    assertV2Invariants(prepared);

    const target = prepared.seats.find(
      (seat) => seat.status === 'ACTIVE' && seat.seatIndex !== fromSeat && nonJoker(seat.hand),
    );
    if (!target) throw new Error('No target');
    const pair = {
      fromSeat,
      targetSeat: target.seatIndex,
      offeredCardId: match.handCard,
      requestedCardId: nonJoker(target.hand) ?? JOKER_ID,
    };
    const { state: proposed, proposalId } = proposeAndCommit(prepared, pair);
    const declined = act(
      proposed,
      responseAction(proposed, target.seatIndex, proposalId, 'DECLINE'),
    );
    expect(declined.state.negotiations.find((entry) => entry.proposalId === proposalId)?.status).toBe(
      'DECLINED',
    );

    const drawn = act(declined.state, actionFor(declined.state, fromSeat, 'DRAW_FROM_DECK'));
    expect(drawn.state.phase).toBe('AWAITING_DISCARD');
    if (drawn.state.pending?.type !== 'DISCARD') throw new Error('No discard pending');
    expect(drawn.state.pending.options).toContain(match.handCard);
    const releasedDiscard = act(
      drawn.state,
      actionFor(drawn.state, fromSeat, 'CHOOSE_DISCARD', { cardId: match.handCard }),
    );
    expect(releasedDiscard.state.discard.some((entry) => entry.cardId === match.handCard)).toBe(true);
  });

  it('reserves the requested card from hand theft', () => {
    const state = findState(
      (candidate) => {
        const target = candidate.seats.find(
          (seat) =>
            seat.status === 'ACTIVE' &&
            seat.seatIndex !== candidate.activeSeat &&
            !seat.hand.includes(JOKER_ID) &&
            nonJoker(seat.hand) !== undefined,
        );
        return target !== undefined;
      },
      SIX_PLAYERS,
    );
    const fromSeat = state.activeSeat;
    const target = state.seats.find(
      (seat) =>
        seat.status === 'ACTIVE' &&
        seat.seatIndex !== fromSeat &&
        !seat.hand.includes(JOKER_ID) &&
        nonJoker(seat.hand) !== undefined,
    );
    if (!target) throw new Error('No target');
    const requestedCardId = nonJoker(target.hand);
    if (!requestedCardId) throw new Error('No requested card');

    const mutable = mutableOf(state);
    emptyDeckIntoDiscard(mutable);
    mutable.activeSeat = fromSeat;
    setHands(mutable, target.seatIndex, [requestedCardId]);
    const prepared = mutable as unknown as V2GameState;
    assertV2Invariants(prepared);

    const offeredCardId = nonJoker(prepared.seats[fromSeat]?.hand ?? []);
    if (!offeredCardId) throw new Error('No offered card');
    const pair = {
      fromSeat,
      targetSeat: target.seatIndex,
      offeredCardId,
      requestedCardId,
    };
    const { state: proposed } = proposeAndCommit(prepared, pair);

    const blocked = failure(
      proposed,
      actionFor(proposed, fromSeat, 'DRAW_FROM_HAND', { targetSeat: target.seatIndex }),
    );
    expect(blocked.code).toBe('TARGET_INVALID');
    expect(proposed.seats[target.seatIndex]?.hand).toEqual([requestedCardId]);

    const alternative = proposed.seats.find(
      (seat) =>
        seat.status === 'ACTIVE' &&
        seat.seatIndex !== fromSeat &&
        seat.seatIndex !== target.seatIndex &&
        !seat.hand.includes(JOKER_ID) &&
        nonJoker(seat.hand) !== undefined,
    );
    if (!alternative) throw new Error('No alternative target');
    const stolen = act(
      proposed,
      actionFor(proposed, fromSeat, 'DRAW_FROM_HAND', { targetSeat: alternative.seatIndex }),
    );
    expect(stolen.state.seats[target.seatIndex]?.hand).toEqual([requestedCardId]);
  });

  it('reserves an ability card from being played', () => {
    const state = startV2();
    const fromSeat = state.activeSeat;
    const pool = state.seats.flatMap((seat) => [...seat.hand]);
    const ace = ALL_CARDS.map((card) => card.id).find(
      (cardId) => cardId.startsWith('A') && cardId !== JOKER_ID && pool.includes(cardId),
    );
    if (!ace) throw new Error('No Ace in an active hand');

    // Find a non-Ace hand card with a same-rank copy still in the deck.
    let matchHandCard: CardId | undefined;
    let matchDeckCard: CardId | undefined;
    for (const deckCard of state.deck) {
      if (deckCard === JOKER_ID) continue;
      const rank = rankOf(deckCard);
      const handCard = pool.find(
        (cardId) =>
          cardId !== JOKER_ID && cardId !== ace && !cardId.startsWith('A') && rankOf(cardId) === rank,
      );
      if (handCard) {
        matchHandCard = handCard;
        matchDeckCard = deckCard;
        break;
      }
    }
    if (!matchHandCard || !matchDeckCard) throw new Error('No non-Ace deck match');

    const fillers = pool.filter(
      (cardId) =>
        cardId !== JOKER_ID &&
        cardId !== ace &&
        cardId !== matchHandCard &&
        !cardId.startsWith('A'),
    );
    if (fillers.length < 3) throw new Error('Not enough fillers');
    const holderJoker = state.seats[fromSeat]?.hand.includes(JOKER_ID);
    const desired = holderJoker
      ? [JOKER_ID, ace, matchHandCard, ...fillers.slice(0, 2)]
      : [ace, matchHandCard, ...fillers.slice(0, 3)];

    const mutable = mutableOf(state);
    setHands(mutable, fromSeat, desired);
    mutable.activeSeat = fromSeat;
    mutable.phase = 'AWAITING_DRAW';
    mutable.source = 'DECK';
    putOnTopOfDeck(mutable, matchDeckCard);
    const prepared = mutable as unknown as V2GameState;
    assertV2Invariants(prepared);

    const target = prepared.seats.find(
      (seat) => seat.status === 'ACTIVE' && seat.seatIndex !== fromSeat && nonJoker(seat.hand),
    );
    if (!target) throw new Error('No target');
    const pair = {
      fromSeat,
      targetSeat: target.seatIndex,
      offeredCardId: ace,
      requestedCardId: nonJoker(target.hand) ?? JOKER_ID,
    };
    const { state: proposed } = proposeAndCommit(prepared, pair);
    const matchState = mutableOf(proposed);
    matchState.deck = matchState.deck.filter((cardId) => cardId !== matchDeckCard);
    matchState.drawn = { cardId: matchDeckCard, from: 'DECK', targetSeat: null };
    matchState.phase = 'AWAITING_MATCH';
    matchState.pending = { type: 'MATCH', options: [matchHandCard] };
    const awaitingMatch = matchState as unknown as V2GameState;
    assertV2Invariants(awaitingMatch);

    const blocked = failure(
      awaitingMatch,
      actionFor(awaitingMatch, fromSeat, 'PLAY_ABILITY', { ability: 'ACE' }),
    );
    expect(blocked.code).toBe('ILLEGAL_ACTION');
    expect(awaitingMatch.seats[fromSeat]?.resources.resolve).toBe(
      proposed.seats[fromSeat]?.resources.resolve,
    );
    expect(awaitingMatch.seats[fromSeat]?.hand).toContain(ace);
  });

  it('allows the target to consent while the proposer resolves the draw, swapping after claim judgement', () => {
    const state = findState((candidate) => deckMatchedHandCard(candidate) !== null);
    const match = deckMatchedHandCard(state);
    if (!match) throw new Error('No deck-matched hand card');
    const fromSeat = state.activeSeat;
    const rank = rankOf(match.handCard);
    const fillers = state.seats
      .flatMap((seat) => [...seat.hand])
      .filter(
        (cardId) =>
          cardId !== JOKER_ID &&
          cardId !== match.handCard &&
          cardId !== match.deckCard &&
          rankOf(cardId) !== rank,
      )
      .slice(0, 4);
    if (fillers.length < 4) throw new Error('Not enough fillers');
    const holderJoker = state.seats[fromSeat]?.hand.includes(JOKER_ID);
    const desired = holderJoker
      ? [JOKER_ID, match.handCard, ...fillers.slice(0, 3)]
      : [match.handCard, ...fillers];

    const mutable = mutableOf(state);
    setHands(mutable, fromSeat, desired);
    mutable.activeSeat = fromSeat;
    mutable.phase = 'AWAITING_DRAW';
    mutable.source = 'DECK';
    const topCard = mutable.deck.find(
      (cardId) =>
        cardId !== JOKER_ID &&
        mutable.seats[fromSeat]?.hand.every((held) => rankOf(held) !== rankOf(cardId)),
    );
    if (!topCard) throw new Error('No unmatched top deck card');
    putOnTopOfDeck(mutable, topCard);
    const prepared = mutable as unknown as V2GameState;
    assertV2Invariants(prepared);

    const target = prepared.seats.find(
      (seat) => seat.status === 'ACTIVE' && seat.seatIndex !== fromSeat && nonJoker(seat.hand),
    );
    if (!target) throw new Error('No target');
    const pair = {
      fromSeat,
      targetSeat: target.seatIndex,
      offeredCardId: match.handCard,
      requestedCardId: nonJoker(target.hand) ?? JOKER_ID,
    };
    const { state: proposed, proposalId } = proposeAndCommit(prepared, pair);
    const drawn = act(proposed, actionFor(proposed, fromSeat, 'DRAW_FROM_DECK'));
    expect(drawn.state.phase).toBe('AWAITING_DISCARD');

    // Consent records consent but moves no cards yet.
    const consented = act(
      drawn.state,
      responseAction(drawn.state, target.seatIndex, proposalId, 'ACCEPT', pair.requestedCardId),
    );
    expect(consented.state.phase).toBe('AWAITING_DISCARD');
    expect(consented.state.seats[fromSeat]?.hand).toContain(pair.offeredCardId);
    expect(consented.state.seats[target.seatIndex]?.hand).toContain(pair.requestedCardId);
    expect(consented.state.negotiations.find((entry) => entry.proposalId === proposalId)?.status).toBe(
      'CONSENTED',
    );
    expect(consented.events.some((event) => event.type === 'EXCHANGE')).toBe(false);

    // Discarding completes the turn: execution swaps the cards post-judgement.
    const discardPending = consented.state.pending;
    if (discardPending?.type !== 'DISCARD') throw new Error('No discard pending');
    const discardOption = discardPending.options[0];
    if (!discardOption) throw new Error('No discard option');
    const executed = act(
      consented.state,
      actionFor(consented.state, fromSeat, 'CHOOSE_DISCARD', { cardId: discardOption }),
    );
    expect(executed.state.phase).toBe('AWAITING_DRAW');
    expect(executed.state.seats[fromSeat]?.hand).toContain(pair.requestedCardId);
    expect(executed.state.seats[fromSeat]?.hand).not.toContain(pair.offeredCardId);
    expect(executed.state.negotiations.find((entry) => entry.proposalId === proposalId)?.status).toBe(
      'ACCEPTED',
    );
    expect(executed.events.some((event) => event.type === 'EXCHANGE')).toBe(true);
  });

  it('enforces one open proposal per player pair while accepting distinct pairs structurally', () => {
    const state = startV2();
    const pair = pickPair(state);
    const mutable = mutableOf(state);

    const injectedFromTarget = pair.targetSeat;
    const injectedOffered = nonJoker(state.seats[pair.targetSeat]?.hand ?? []);
    if (!injectedOffered) throw new Error('No reverse card');
    mutable.negotiations.push({
      proposalId: 'injected-reverse',
      fromSeat: injectedFromTarget,
      toSeat: pair.fromSeat,
      offeredCard: injectedOffered,
      requestedCard: pair.offeredCardId,
      status: 'PENDING',
      turnNumber: state.turnNumber,
      createdAt: 1_000,
    });
    const injected = mutable as unknown as V2GameState;
    assertV2Invariants(injected);

    const blocked = failure(injected, proposalAction(injected, pair));
    expect(blocked.code).toBe('ILLEGAL_ACTION');

    // Distinct, disjoint pairs are a legal collection shape (N-6).
    const six = findState(
      (candidate) => {
        const active = candidate.seats.filter((seat) => seat.status === 'ACTIVE');
        return active.filter((seat) => nonJoker(seat.hand)).length >= 4;
      },
      SIX_PLAYERS,
    );
    const activeSeats = six.seats.filter((seat) => seat.status === 'ACTIVE' && nonJoker(seat.hand));
    const first = activeSeats[0];
    const second = activeSeats[1];
    const third = activeSeats[2];
    const fourth = activeSeats[3];
    if (!first || !second || !third || !fourth) throw new Error('Not enough active seats');
    const firstOffered = nonJoker(first.hand);
    const secondRequested = nonJoker(second.hand);
    const thirdOffered = nonJoker(third.hand);
    const fourthRequested = nonJoker(fourth.hand);
    if (!firstOffered || !secondRequested || !thirdOffered || !fourthRequested) {
      throw new Error('Missing structural negotiation cards');
    }
    const twoPairs = mutableOf(six);
    twoPairs.negotiations.push(
      {
        proposalId: 'pair-one',
        fromSeat: first.seatIndex,
        toSeat: second.seatIndex,
        offeredCard: firstOffered,
        requestedCard: secondRequested,
        status: 'PENDING',
        turnNumber: six.turnNumber,
        createdAt: 1_000,
      },
      {
        proposalId: 'pair-two',
        fromSeat: third.seatIndex,
        toSeat: fourth.seatIndex,
        offeredCard: thirdOffered,
        requestedCard: fourthRequested,
        status: 'PENDING',
        turnNumber: six.turnNumber,
        createdAt: 1_000,
      },
    );
    assertV2Invariants(twoPairs as unknown as V2GameState);
    expect(
      (twoPairs as unknown as V2GameState).negotiations.filter((entry) => entry.status === 'PENDING'),
    ).toHaveLength(2);
  });

  it('rejects responses from a non-target, a stale id, and a resolved proposal', () => {
    const state = startV2();
    const pair = pickPair(state);
    const { state: proposed, proposalId } = proposeAndCommit(state, pair);
    const outsider = proposed.seats.find(
      (seat) =>
        seat.status === 'ACTIVE' &&
        seat.seatIndex !== pair.fromSeat &&
        seat.seatIndex !== pair.targetSeat,
    );
    if (!outsider) throw new Error('No outsider');

    const nonTarget = failure(
      proposed,
      responseAction(proposed, outsider.seatIndex, proposalId, 'DECLINE'),
    );
    expect(nonTarget.code).toBe('WRONG_PHASE');

    const stale = failure(
      proposed,
      responseAction(proposed, pair.targetSeat, 'missing-proposal', 'DECLINE'),
    );
    expect(stale.code).toBe('WRONG_PHASE');

    const declined = act(
      proposed,
      responseAction(proposed, pair.targetSeat, proposalId, 'DECLINE'),
    );
    const afterDecline = failure(
      declined.state,
      responseAction(declined.state, pair.targetSeat, proposalId, 'ACCEPT', pair.requestedCardId),
    );
    expect(afterDecline.code).toBe('WRONG_PHASE');
  });

  it('does not reveal proposal existence to a non-target', () => {
    // N-7/N-10: an outsider must not be able to tell an existing proposal that
    // belongs to other players apart from a fabricated or unknown id. The
    // rejection must be identical in code and message.
    const state = startV2();
    const pair = pickPair(state);
    const { state: proposed, proposalId } = proposeAndCommit(state, pair);
    const outsider = proposed.seats.find(
      (seat) =>
        seat.status === 'ACTIVE' &&
        seat.seatIndex !== pair.fromSeat &&
        seat.seatIndex !== pair.targetSeat,
    );
    if (!outsider) throw new Error('No outsider');

    const existing = failure(
      proposed,
      responseAction(proposed, outsider.seatIndex, proposalId, 'ACCEPT', pair.requestedCardId),
    );
    const fabricated = failure(
      proposed,
      responseAction(
        proposed,
        outsider.seatIndex,
        'fabricated-proposal-id',
        'ACCEPT',
        pair.requestedCardId,
      ),
    );
    expect(existing).toEqual(fabricated);

    // The proposer is a participant but is still not the named responder; the
    // same neutral rejection keeps the response gate uniform.
    const proposerAttempt = failure(
      proposed,
      responseAction(proposed, pair.fromSeat, proposalId, 'DECLINE'),
    );
    expect(proposerAttempt).toEqual(fabricated);

    // The named target still gets the real proposal and can resolve it.
    const declined = act(
      proposed,
      responseAction(proposed, pair.targetSeat, proposalId, 'DECLINE'),
    );
    expect(
      declined.state.negotiations.find((entry) => entry.proposalId === proposalId)?.status,
    ).toBe('DECLINED');
  });

  it('keeps declined and expired proposals participant-private in state and events', () => {
    const state = startV2();
    const pair = pickPair(state);
    const { state: proposed, proposalId } = proposeAndCommit(state, pair);
    const outsider = proposed.seats.find(
      (seat) =>
        seat.status === 'ACTIVE' &&
        seat.seatIndex !== pair.fromSeat &&
        seat.seatIndex !== pair.targetSeat,
    );
    if (!outsider) throw new Error('No outsider');

    const fromView = redactV2State(proposed, pair.fromSeat);
    expect(fromView.negotiations).toHaveLength(1);
    expect(fromView.negotiations[0]).toMatchObject({
      proposalId,
      offeredCard: pair.offeredCardId,
      requestedCard: pair.requestedCardId,
      status: 'PENDING',
    });
    const targetView = redactV2State(proposed, pair.targetSeat);
    expect(targetView.negotiations[0]?.offeredCard).toBe(pair.offeredCardId);
    const outsiderView = redactV2State(proposed, outsider.seatIndex);
    expect(outsiderView.negotiations).toEqual([]);
    const spectatorView = redactV2State(proposed, null);
    expect(spectatorView.negotiations).toEqual([]);

    const declined = act(
      proposed,
      responseAction(proposed, pair.targetSeat, proposalId, 'DECLINE'),
    );
    expect(redactV2State(declined.state, pair.fromSeat).negotiations[0]?.status).toBe('DECLINED');
    expect(redactV2State(declined.state, outsider.seatIndex).negotiations).toEqual([]);
    expect(redactV2State(declined.state, null).negotiations).toEqual([]);
    expect(redactV2Events(declined.events, outsider.seatIndex)).toEqual([]);
    expect(redactV2Events(declined.events, null)).toEqual([]);
    expect(redactV2Events(declined.events, pair.fromSeat).length).toBeGreaterThan(0);
  });

  it('keeps an open proposal hidden from a removed non-participant', () => {
    // N-7: a seat removed by a forced removal is still a non-participant and must
    // not see the open proposal in either the state projection or the event feed.
    const state = startV2();
    const pair = pickPair(state);
    const { state: proposed, events: proposalEvents, proposalId } = proposeAndCommit(state, pair);
    const outsider = proposed.seats.find(
      (seat) =>
        seat.status === 'ACTIVE' &&
        seat.seatIndex !== pair.fromSeat &&
        seat.seatIndex !== pair.targetSeat,
    );
    if (!outsider) throw new Error('No outsider');

    const forfeit = act(proposed, actionFor(proposed, outsider.seatIndex, 'FORFEIT'));
    expect(forfeit.state.seats[outsider.seatIndex]?.status).toBe('LEFT');
    expect(forfeit.state.negotiations.find((entry) => entry.proposalId === proposalId)?.status).toBe(
      'PENDING',
    );

    expect(redactV2State(forfeit.state, outsider.seatIndex).negotiations).toEqual([]);
    const removedEvents = redactV2Events(proposalEvents, outsider.seatIndex);
    expect(removedEvents.some((event) => event.type.startsWith('NEGOTIATION'))).toBe(false);
    // The participants still see their open proposal.
    expect(redactV2State(forfeit.state, pair.fromSeat).negotiations).toHaveLength(1);
    expect(redactV2State(forfeit.state, pair.targetSeat).negotiations).toHaveLength(1);
  });

  it('publishes accepted exchanges without card identities, only after execution', () => {
    const state = startV2();
    const pair = pickPair(state);
    const { state: proposed, proposalId } = proposeAndCommit(state, pair);

    // Consent: private, no public EXCHANGE yet.
    const consented = act(
      proposed,
      responseAction(proposed, pair.targetSeat, proposalId, 'ACCEPT', pair.requestedCardId),
    );
    expect(consented.state.negotiations.find((entry) => entry.proposalId === proposalId)?.status).toBe(
      'CONSENTED',
    );
    expect(consented.events.some((event) => event.type === 'EXCHANGE')).toBe(false);

    // Execution during turn resolution emits the public EXCHANGE.
    const executed = drawThenDiscard(consented.state, pair.fromSeat);
    const outsider = executed.state.seats.find(
      (seat) =>
        seat.status === 'ACTIVE' &&
        seat.seatIndex !== pair.fromSeat &&
        seat.seatIndex !== pair.targetSeat,
    );
    if (!outsider) throw new Error('No outsider');

    for (const viewer of [outsider.seatIndex, null]) {
      const events = redactV2Events(executed.events, viewer);
      const exchange = events.find((event) => event.type === 'EXCHANGE');
      expect(exchange).toBeDefined();
      expect(exchange?.visibility).toBe('PUBLIC');
      expect(exchange?.payload).toMatchObject({
        proposalId,
        fromSeat: pair.fromSeat,
        toSeat: pair.targetSeat,
      });
      expect(exchange?.payload).not.toHaveProperty('offeredCard');
      expect(exchange?.payload).not.toHaveProperty('requestedCard');
      const serialized = JSON.stringify(exchange?.payload);
      expect(serialized).not.toContain(pair.offeredCardId);
      expect(serialized).not.toContain(pair.requestedCardId);

      const negotiations = redactV2State(executed.state, viewer).negotiations;
      expect(negotiations).toHaveLength(1);
      expect(negotiations[0]).toMatchObject({
        proposalId,
        fromSeat: pair.fromSeat,
        toSeat: pair.targetSeat,
        status: 'ACCEPTED',
        offeredCard: null,
        requestedCard: null,
      });
    }

    const participantView = redactV2State(executed.state, pair.fromSeat).negotiations[0];
    expect(participantView?.offeredCard).toBe(pair.offeredCardId);
    expect(participantView?.requestedCard).toBe(pair.requestedCardId);
  });

  it('executes the swap only after claim judgement: CLAIM_JUDGED precedes EXCHANGE', () => {
    const state = startV2();
    const pair = pickPair(state);

    const { state: proposed, proposalId } = proposeAndCommit(state, pair);
    const claim = act(
      proposed,
      actionFor(proposed, pair.fromSeat, 'DECLARE_CLAIM', { claimType: 'DISCARD' }),
    );
    expect(claim.state.claim).not.toBeNull();
    expect(claim.state.phase).toBe(proposed.phase);

    // Consent records consent but does not move cards or emit EXCHANGE yet.
    const consented = act(
      claim.state,
      responseAction(claim.state, pair.targetSeat, proposalId, 'ACCEPT', pair.requestedCardId),
    );
    expect(consented.state.negotiations.find((entry) => entry.proposalId === proposalId)?.status).toBe(
      'CONSENTED',
    );
    expect(consented.state.seats[pair.fromSeat]?.hand).toContain(pair.offeredCardId);
    expect(consented.state.seats[pair.targetSeat]?.hand).toContain(pair.requestedCardId);
    expect(consented.events.some((event) => event.type === 'EXCHANGE')).toBe(false);

    // Turn resolution: claim judgement runs before negotiation execution.
    // The declared claim may pay out or penalise Influence; top the proposer back
    // up so the exchange is guaranteed to execute and the ordering is observable
    // (this test isolates ordering, not the claim payout).
    const topped = mutableOf(consented.state);
    mutableSeat(topped, pair.fromSeat).resources.influence = 3;
    assertV2Invariants(topped);
    const executed = drawThenDiscard(topped as unknown as V2GameState, pair.fromSeat);
    const judgeIndex = executed.events.findIndex((event) => event.type === 'CLAIM_JUDGED');
    const exchangeIndex = executed.events.findIndex((event) => event.type === 'EXCHANGE');
    expect(judgeIndex).toBeGreaterThanOrEqual(0);
    expect(exchangeIndex).toBeGreaterThan(judgeIndex);
    expect(executed.state.negotiations.find((entry) => entry.proposalId === proposalId)?.status).toBe(
      'ACCEPTED',
    );
    expect(executed.state.seats[pair.fromSeat]?.hand).toContain(pair.requestedCardId);
    expect(executed.state.seats[pair.fromSeat]?.hand).not.toContain(pair.offeredCardId);
  });

  it('cancels a consented exchange when Influence changes between consent and execution', () => {
    const state = startV2();
    const pair = pickPair(state);
    const { state: proposed, proposalId } = proposeAndCommit(state, pair);

    const consented = act(
      proposed,
      responseAction(proposed, pair.targetSeat, proposalId, 'ACCEPT', pair.requestedCardId),
    );
    expect(consented.state.negotiations.find((entry) => entry.proposalId === proposalId)?.status).toBe(
      'CONSENTED',
    );

    // Proposer loses Influence between consent and execution: revalidation at
    // execution cancels without refund or card movement.
    const broke = mutableOf(consented.state);
    mutableSeat(broke, pair.fromSeat).resources.influence = 0;
    assertV2Invariants(broke);

    const executed = drawThenDiscard(broke as unknown as V2GameState, pair.fromSeat);
    const cancelled = executed.state.negotiations.find((entry) => entry.proposalId === proposalId);
    expect(cancelled?.status).toBe('CANCELLED');
    expect(executed.events.some((event) => event.type === 'EXCHANGE')).toBe(false);
    const cancellation = executed.events.find((event) => event.type === 'NEGOTIATION_CANCELLED');
    expect(cancellation?.payload.reason).toBe('INSUFFICIENT_INFLUENCE');
    expect(executed.state.seats[pair.fromSeat]?.hand).toContain(pair.offeredCardId);
    expect(executed.state.seats[pair.targetSeat]?.hand).toContain(pair.requestedCardId);
  });

  it('cancels a consented exchange when forced removal happens between consent and execution', () => {
    const state = startV2({}, FOUR_PLAYERS);
    const pair = pickPair(state);
    const { state: proposed, proposalId } = proposeAndCommit(state, pair);

    const consented = act(
      proposed,
      responseAction(proposed, pair.targetSeat, proposalId, 'ACCEPT', pair.requestedCardId),
    );
    expect(consented.state.negotiations.find((entry) => entry.proposalId === proposalId)?.status).toBe(
      'CONSENTED',
    );
    expect(consented.state.seats[pair.fromSeat]?.hand).toContain(pair.offeredCardId);

    // Forced removal of the target cancels the open (consented) proposal and
    // releases its reservation without moving cards.
    const forfeited = act(
      consented.state,
      actionFor(consented.state, pair.targetSeat, 'FORFEIT'),
    );
    expect(forfeited.state.seats[pair.targetSeat]?.status).toBe('LEFT');
    expect(forfeited.state.negotiations.find((entry) => entry.proposalId === proposalId)?.status).toBe(
      'CANCELLED',
    );
    expect(forfeited.events.some((event) => event.type === 'EXCHANGE')).toBe(false);
    expect(forfeited.state.seats[pair.fromSeat]?.hand).toContain(pair.offeredCardId);
    const cancellation = forfeited.events.find((event) => event.type === 'NEGOTIATION_CANCELLED');
    expect(cancellation?.payload.reason).toBe('ELIMINATION');
  });

  it('cannot execute a consented exchange once the Final Showdown begins', () => {
    const state = startV2({}, FOUR_PLAYERS);
    const pair = pickPair(state);
    const { state: proposed, proposalId } = proposeAndCommit(state, pair);

    const consented = act(
      proposed,
      responseAction(proposed, pair.targetSeat, proposalId, 'ACCEPT', pair.requestedCardId),
    );
    expect(consented.state.negotiations.find((entry) => entry.proposalId === proposalId)?.status).toBe(
      'CONSENTED',
    );
    expect(consented.state.seats[pair.fromSeat]?.hand).toContain(pair.offeredCardId);

    // Two non-participants forfeit, leaving exactly two active seats -> showdown.
    const others = consented.state.seats.filter(
      (seat) =>
        seat.status === 'ACTIVE' &&
        seat.seatIndex !== pair.fromSeat &&
        seat.seatIndex !== pair.targetSeat,
    );
    const [first, second] = others;
    if (!first || !second) throw new Error('Need two non-participants');
    const afterFirst = act(consented.state, actionFor(consented.state, first.seatIndex, 'FORFEIT'), 5_000);
    expect(afterFirst.state.phase).not.toBe('SHOWDOWN_SETUP');
    const now = 5_500;
    const afterSecond = act(afterFirst.state, actionFor(afterFirst.state, second.seatIndex, 'FORFEIT'), now);
    expect(afterSecond.state.phase).toBe('SHOWDOWN_SETUP');

    // Consent never executes at showdown entry: cancelled, no exchange, no move.
    expect(afterSecond.state.negotiations.find((entry) => entry.proposalId === proposalId)?.status).toBe(
      'CANCELLED',
    );
    expect(afterSecond.events.some((event) => event.type === 'EXCHANGE')).toBe(false);
    expect(afterSecond.state.seats[pair.fromSeat]?.hand).toContain(pair.offeredCardId);
    expect(afterSecond.state.seats[pair.targetSeat]?.hand).toContain(pair.requestedCardId);
    const cancellation = afterSecond.events.find((event) => event.type === 'NEGOTIATION_CANCELLED');
    expect(cancellation?.payload).toMatchObject({ reason: 'SHOWDOWN', at: now });
  });

  it('treats CONSENTED proposals as open for reservation and pair limits', () => {
    const state = startV2();
    const pair = pickPair(state);
    const { state: proposed, proposalId } = proposeAndCommit(state, pair);

    const consented = act(
      proposed,
      responseAction(proposed, pair.targetSeat, proposalId, 'ACCEPT', pair.requestedCardId),
    );
    expect(consented.state.negotiations.find((entry) => entry.proposalId === proposalId)?.status).toBe(
      'CONSENTED',
    );

    // The offered card remains reserved while consented: cannot be re-offered.
    const reservedOffer = failure(
      consented.state,
      actionFor(consented.state, pair.fromSeat, 'PROPOSE_NEGOTIATION', {
        targetSeat: pair.targetSeat,
        offeredCardId: pair.offeredCardId,
        requestedCardId: pair.requestedCardId,
      }),
    );
    expect(reservedOffer.code).toBe('ILLEGAL_ACTION');

    // The same pair cannot hold a second open proposal while one is CONSENTED.
    const duplicatePair = failure(
      consented.state,
      actionFor(consented.state, pair.fromSeat, 'PROPOSE_NEGOTIATION', {
        targetSeat: pair.targetSeat,
        offeredCardId: pair.offeredCardId,
        requestedCardId: pair.requestedCardId,
      }),
    );
    expect(duplicatePair.code).toBe('ILLEGAL_ACTION');
  });

  it('does not expose CONSENTED proposals or consent events to uninvolved players', () => {
    const state = startV2();
    const pair = pickPair(state);
    const { state: proposed, proposalId } = proposeAndCommit(state, pair);
    const outsider = proposed.seats.find(
      (seat) =>
        seat.status === 'ACTIVE' &&
        seat.seatIndex !== pair.fromSeat &&
        seat.seatIndex !== pair.targetSeat,
    );
    if (!outsider) throw new Error('No outsider');

    const consented = act(
      proposed,
      responseAction(proposed, pair.targetSeat, proposalId, 'ACCEPT', pair.requestedCardId),
    );

    // Outsiders and spectators see no open negotiation.
    expect(redactV2State(consented.state, outsider.seatIndex).negotiations).toEqual([]);
    expect(redactV2State(consented.state, null).negotiations).toEqual([]);
    expect(
      redactV2Events(consented.events, outsider.seatIndex).some((e) => e.type.startsWith('NEGOTIATION')),
    ).toBe(false);
    expect(redactV2Events(consented.events, null).length).toBe(0);

    // Participants see the CONSENTED proposal with card details.
    expect(redactV2State(consented.state, pair.fromSeat).negotiations).toHaveLength(1);
    expect(redactV2State(consented.state, pair.targetSeat).negotiations).toHaveLength(1);
    const fromView = redactV2State(consented.state, pair.fromSeat).negotiations[0];
    expect(fromView?.status).toBe('CONSENTED');
    expect(fromView?.offeredCard).toBe(pair.offeredCardId);
    expect(fromView?.requestedCard).toBe(pair.requestedCardId);
  });

  it('rejects a proposal outside the pre-draw window', () => {
    const state = startV2();
    const pair = pickPair(state);
    const mutable = mutableOf(state);
    mutable.phase = 'AWAITING_DISCARD';
    mutable.pending = {
      type: 'DISCARD',
      options: [...(state.seats[pair.fromSeat]?.hand ?? [])].filter((cardId) => cardId !== JOKER_ID),
    };
    const result = failure(mutable as unknown as V2GameState, proposalAction(mutable as unknown as V2GameState, pair));
    expect(result.code).toBe('WRONG_PHASE');
  });

  it('is deterministic for a scripted proposal and acceptance', () => {
    const run = (): { state: V2GameState; events: Record<string, unknown>[] } => {
      const state = startV2();
      const pair = pickPair(state);
      const proposal = act(state, proposalAction(state, pair));
      const negotiation = proposal.state.negotiations.at(-1);
      if (!negotiation) throw new Error('No proposal');
      const accepted = act(
        proposal.state,
        responseAction(proposal.state, pair.targetSeat, negotiation.proposalId, 'ACCEPT', pair.requestedCardId),
      );
      return {
        state: accepted.state,
        events: accepted.events.map((event) => ({ ...event, payload: { ...event.payload } })),
      };
    };

    const first = run();
    const second = run();
    expect(second.state).toEqual(first.state);
    expect(second.events).toEqual(first.events);
  });

  it('detects negotiation invariant violations', () => {
    const state = startV2();
    const pair = pickPair(state);
    const { state: proposed, proposalId } = proposeAndCommit(state, pair);
    const open = proposed.negotiations.find((entry) => entry.proposalId === proposalId);
    if (!open) throw new Error('No open proposal');

    const duplicatePair = mutableOf(proposed);
    duplicatePair.negotiations.push({
      ...open,
      proposalId: 'duplicate-pair',
      turnNumber: open.turnNumber + 1,
    });
    expect(() => assertV2Invariants(duplicatePair as unknown as V2GameState)).toThrow(V2InvariantError);

    const duplicateTurn = mutableOf(proposed);
    duplicateTurn.negotiations.push({
      ...open,
      proposalId: 'duplicate-turn',
      status: 'DECLINED',
    });
    expect(() => assertV2Invariants(duplicateTurn as unknown as V2GameState)).toThrow(V2InvariantError);

    const missingCard = mutableOf(proposed);
    const missingSeat = mutableSeat(missingCard, open.fromSeat);
    missingSeat.hand = missingSeat.hand.filter((cardId) => cardId !== open.offeredCard);
    expect(() => assertV2Invariants(missingCard as unknown as V2GameState)).toThrow(V2InvariantError);

    const pendingSlot = mutableOf(proposed);
    pendingSlot.pending = { type: 'NEGOTIATION', negotiation: open };
    expect(() => assertV2Invariants(pendingSlot as unknown as V2GameState)).toThrow(V2InvariantError);

    const duplicateReservation = mutableOf(proposed);
    const thirdSeat = duplicateReservation.seats.find(
      (seat) => seat.status === 'ACTIVE' && seat.seatIndex !== open.fromSeat && seat.seatIndex !== open.toSeat,
    );
    if (!thirdSeat) throw new Error('No third seat');
    const thirdCard = nonJoker(thirdSeat.hand);
    if (!thirdCard) throw new Error('No third card');
    duplicateReservation.negotiations.push({
      proposalId: 'duplicate-reservation',
      fromSeat: thirdSeat.seatIndex,
      toSeat: open.toSeat,
      offeredCard: thirdCard,
      requestedCard: open.requestedCard,
      status: 'PENDING',
      turnNumber: open.turnNumber,
      createdAt: 1_000,
    });
    expect(() => assertV2Invariants(duplicateReservation as unknown as V2GameState)).toThrow(
      V2InvariantError,
    );

    // A reservation naming the Joker is rejected before any hand-membership check.
    const jokerState = findState(
      (candidate) => candidate.seats[candidate.activeSeat]?.hand.includes(JOKER_ID) ?? false,
    );
    const jokerPair = pickPair(jokerState);
    const jokerProposal = proposeAndCommit(jokerState, jokerPair);
    const jokerReservation = mutableOf(jokerProposal.state);
    jokerReservation.negotiations[0] = { ...jokerReservation.negotiations[0]!, offeredCard: JOKER_ID };
    expect(() => assertV2Invariants(jokerReservation as unknown as V2GameState)).toThrow(V2InvariantError);

    const terminalPending = mutableOf(proposed);
    terminalPending.phase = 'GAME_OVER';
    terminalPending.status = 'FINISHED';
    expect(() => assertV2Invariants(terminalPending as unknown as V2GameState)).toThrow(
      V2InvariantError,
    );
  });
});

/**
 * v2 ruleset engine core for Joker's Table.
 *
 * Implements the approved v2.2 gameplay baseline behind the namespace-isolated
 * `V2GameState` / `V2Action` surface: deterministic creation and dealing, the
 * core turn/phase flow, retained actions, victory handling including Final
 * Showdown entry, and invariant-checked commits.
 */

import { SEAT_COUNT, activeSeats, createSeats, dealGame, nextSeatIndex } from '../deal.js';
import { findMatchingCards, isJoker, JOKER_ID, rankOf, RANKS, type CardId } from '../cards.js';
import { commitSeed, generateSeed, normalizeSeed, SeededRng, shuffleInPlace, toHex } from '../rng.js';
import { assertV2Invariants } from './v2invariants.js';
import type {
  V2Action,
  V2AbilityId,
  V2ActiveClaim,
  V2CreateGameInput,
  V2CreateGameResult,
  V2DiscardEntry,
  V2EndReason,
  V2ErrorCode,
  V2EventType,
  V2GameConfig,
  V2GameError,
  V2GameEvent,
  V2GameState,
  V2JokerCustodyEntry,
  V2JokerCustodyReason,
  V2Negotiation,
  V2ReduceOptions,
  V2ReduceResult,
} from './v2types.js';
import {
  isV2NormalEndReason,
  V2_CHALLENGE_COST,
  V2_CLAIM_COST,
  V2_FALSE_CLAIM_INFLUENCE_PENALTY,
  V2_MAX_INFLUENCE,
  V2_MAX_RESOLVE,
  V2_NEGOTIATION_COST,
  V2_RULESET_ID,
  V2_START_INFLUENCE,
  V2_START_RESOLVE,
  V2_TRUE_CLAIM_RESOLVE_GAIN,
} from './v2types.js';

const PRESENTATION_GRACE_SECONDS = 3;

const DEFAULT_CONFIG = {
  minPlayers: 4,
  maxPlayers: 8,
  turnSeconds: 45,
  jokerSeeding: true,
} satisfies V2GameConfig;

const V2_ABILITY_COSTS: Record<V2AbilityId, number> = {
  ACE: 1,
  KING: 2,
  QUEEN: 1,
  JACK: 1,
};
export { V2_ABILITY_COSTS };

/**
 * The six approved random events are encoded as a twelve-card event deck (two
 * copies of each event) that is shuffled from a dedicated deterministic stream.
 * The event deck is a presentation catalogue, not part of the 53-card game deck,
 * so its tokens deliberately reuse rank identities without entering the
 * playable zones tracked by the invariants.
 *
 * Rank → event mapping (see `drawEventFromDeck`):
 *   2 → BOUNTY, 3 → DEBT, 4 → GUARD, 5 → WARD, 6 → COURT, 7 → FATE.
 */
const EVENT_DECK_TEMPLATE: readonly CardId[] = [
  '2C', '2D',
  '3C', '3D',
  '4C', '4D',
  '5C', '5D',
  '6C', '6D',
  '7C', '7D',
];

/**
 * Builds the shuffled event deck from a derived stream so the main gameplay RNG
 * cursor is untouched and every deal stays deterministic for a given seed.
 */
function buildEventDeck(seed: Uint8Array): CardId[] {
  const eventRng = new SeededRng(seed, 1_000_000);
  return shuffleInPlace([...EVENT_DECK_TEMPLATE], eventRng);
}

type DeepMutable<T> = T extends readonly (infer U)[]
  ? DeepMutable<U>[]
  : T extends object
    ? { -readonly [K in keyof T]: DeepMutable<T[K]> }
    : T;

type V2Draft = DeepMutable<V2GameState>;

class Recorder {
  private next: number;
  readonly events: V2GameEvent[] = [];

  constructor(state: V2GameState) {
    this.next = state.eventSeq + 1;
  }

  emit(type: V2EventType, visibility: 'PUBLIC' | 'PRIVATE', seat: number | null, payload: Record<string, unknown>): void {
    this.events.push({ seq: this.next, type, visibility, seat, payload });
    this.next += 1;
  }

  get lastSeq(): number {
    return this.next - 1;
  }
}

class Rejection extends Error {
  readonly code: V2ErrorCode;

  constructor(code: V2ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

function rejection(code: V2ErrorCode, message: string): V2GameError {
  return { code, message };
}

function draftOf(state: V2GameState): V2Draft {
  return structuredClone(state) as V2Draft;
}

function seatAt(state: V2Draft, seatIndex: number) {
  const seat = state.seats[seatIndex];
  if (!seat) throw new Error(`Missing seat ${seatIndex}`);
  return seat;
}

function deadline(now: number, config: V2GameConfig): number {
  return now + (config.turnSeconds + PRESENTATION_GRACE_SECONDS) * 1000;
}

function nextActive(state: V2Draft, from: number): number {
  return nextSeatIndex(from, (seat) => seat.status === 'ACTIVE', state.seats);
}

/** Highest-ranked non-Joker among the given cards, used by GUARD protection. */
function highestRanked(cards: readonly CardId[]): CardId | null {
  let best: CardId | null = null;
  for (const cardId of cards) {
    if (isJoker(cardId)) continue;
    if (best === null || rankIndex(cardId) > rankIndex(best)) best = cardId;
  }
  return best;
}

/** WARD protects its seat from Influence loss until that seat's next turn. */
function influenceLossBlocked(state: V2Draft, seatIndex: number): boolean {
  return state.eventWardSeat === seatIndex;
}

/** Applies an Influence loss unless WARD absorbs it; returns the actual loss. */
function loseInfluence(
  state: V2Draft,
  seat: V2Draft['seats'][number],
  amount: number,
): number {
  if (influenceLossBlocked(state, seat.seatIndex)) return 0;
  const before = seat.resources.influence;
  seat.resources.influence = Math.max(0, before - amount);
  return before - seat.resources.influence;
}

function removeCard(hand: CardId[], cardId: CardId): boolean {
  const index = hand.indexOf(cardId);
  if (index === -1) return false;
  hand.splice(index, 1);
  return true;
}

function pushDiscard(
  state: V2Draft,
  cardId: CardId,
  fromSeat: number,
  reason: V2DiscardEntry['reason'],
  at: number,
  pairId: string | null,
): void {
  state.discard.push({ cardId, fromSeat, reason, at, pairId });
}

/**
 * Cards reserved by an open negotiation (N-5). A reserved card may not be
 * discarded, played as an ability, offered as a match, or stolen until the
 * proposal resolves.
 */
function reservedCardsForSeat(state: V2Draft, seatIndex: number): Set<CardId> {
  const reserved = new Set<CardId>();
  for (const negotiation of state.negotiations) {
    if (!isOpenNegotiation(negotiation)) continue;
    if (negotiation.fromSeat === seatIndex) reserved.add(negotiation.offeredCard);
    if (negotiation.toSeat === seatIndex) reserved.add(negotiation.requestedCard);
  }
  return reserved;
}

function isReservedForSeat(state: V2Draft, seatIndex: number, cardId: CardId): boolean {
  return reservedCardsForSeat(state, seatIndex).has(cardId);
}

/** Non-Joker, non-reserved cards a seat may legally discard. */
function legalHandDiscards(state: V2Draft, seatIndex: number): CardId[] {
  const reserved = reservedCardsForSeat(state, seatIndex);
  return seatAt(state, seatIndex).hand.filter((cardId) => !isJoker(cardId) && !reserved.has(cardId));
}

function hasUnreservedHandCard(state: V2Draft, seatIndex: number): boolean {
  const reserved = reservedCardsForSeat(state, seatIndex);
  return seatAt(state, seatIndex).hand.some((cardId) => !reserved.has(cardId));
}

function negotiationPairKey(first: number, second: number): string {
  return first < second ? `${first}-${second}` : `${second}-${first}`;
}

function negotiationPayload(negotiation: V2Negotiation, at: number): Record<string, unknown> {
  return {
    proposalId: negotiation.proposalId,
    fromSeat: negotiation.fromSeat,
    toSeat: negotiation.toSeat,
    offeredCard: negotiation.offeredCard,
    requestedCard: negotiation.requestedCard,
    turnNumber: negotiation.turnNumber,
    at,
  };
}

/**
 * N-7: proposals, declines, expiries and cancellations are participant-only.
 * A single private event is emitted per participant because the event filter
 * addresses a private event to exactly one seat.
 */
function emitNegotiationToParticipants(
  recorder: Recorder,
  type: V2EventType,
  negotiation: V2Negotiation,
  payload: Record<string, unknown>,
): void {
  for (const seat of new Set([negotiation.fromSeat, negotiation.toSeat])) {
    recorder.emit(type, 'PRIVATE', seat, payload);
  }
}

function cancelNegotiation(
  negotiation: DeepMutable<V2Negotiation>,
  reason: string,
  recorder: Recorder,
  at: number,
): void {
  negotiation.status = 'CANCELLED';
  emitNegotiationToParticipants(recorder, 'NEGOTIATION_CANCELLED', negotiation, {
    ...negotiationPayload(negotiation, at),
    reason,
  });
}

/**
 * N-6/N-14: both `PENDING` (unanswered) and `CONSENTED` (accepted, awaiting
 * the post-judgement execution window) are open proposals. Forced removal,
 * showdown entry or game over cancels either and releases reservations.
 */
function isOpenNegotiation(negotiation: V2Negotiation): boolean {
  return negotiation.status === 'PENDING' || negotiation.status === 'CONSENTED';
}

/** N-9/N-14: forced removal cancels every open proposal involving the seat. */
function cancelNegotiationsInvolving(
  state: V2Draft,
  seatIndex: number,
  reason: string,
  recorder: Recorder,
  at: number,
): void {
  for (const negotiation of state.negotiations) {
    if (!isOpenNegotiation(negotiation)) continue;
    if (negotiation.fromSeat !== seatIndex && negotiation.toSeat !== seatIndex) continue;
    cancelNegotiation(negotiation, reason, recorder, at);
  }
}

function cancelAllPendingNegotiations(
  state: V2Draft,
  reason: string,
  recorder: Recorder,
  at: number,
): void {
  for (const negotiation of state.negotiations) {
    if (!isOpenNegotiation(negotiation)) continue;
    cancelNegotiation(negotiation, reason, recorder, at);
  }
}

// ts-ignore: function is a skeleton — no event effects implemented until D-3/D-10 approval
/**
 * Draw one card from the event deck using the seeded RNG cursor.
 * Returns the card ID, or null if the event deck is empty.
 * Consumes from the eventDrawIndex and advances the rngCursor deterministically.
 * This is a skeleton — no event effects are applied until the event catalogue
 * (D-10) and selection mechanics (D-3) are approved by the owner.
 */
/** N-4: proposals expire at the end of the proposer's turn. */
function expireNegotiationsForSeat(
  state: V2Draft,
  seatIndex: number,
  recorder: Recorder,
  at: number,
): void {
  for (const negotiation of state.negotiations) {
    if (!isOpenNegotiation(negotiation) || negotiation.fromSeat !== seatIndex) continue;
    negotiation.status = 'EXPIRED';
    emitNegotiationToParticipants(recorder, 'NEGOTIATION_EXPIRED', negotiation, negotiationPayload(negotiation, at));
  }
}

function recordJokerCustody(
  state: V2Draft,
  fromSeat: number | null,
  toSeat: number | null,
  reason: V2JokerCustodyReason,
  at: number,
): void {
  if (fromSeat === toSeat) return;
  state.jokerCustody.push({
    seq: state.jokerCustody.length + 1,
    fromSeat,
    toSeat,
    reason,
    turnNumber: state.turnNumber,
    at,
  });
}

function eliminateSeat(
  state: V2Draft,
  seatIndex: number,
  reason: 'ZERO_CARDS' | 'JOKER_TAKEN' | 'FORFEIT',
  recorder: Recorder,
  at: number,
): CardId[] {
  const seat = seatAt(state, seatIndex);
  // N-9/N-14: a forced removal invalidates every proposal that reserved one of
  // this seat's cards. Reservations are released before the cards move and the
  // Influence already charged is not refunded.
  cancelNegotiationsInvolving(state, seatIndex, 'ELIMINATION', recorder, at);
  const discarded = [...seat.hand];
  for (const cardId of discarded) {
    pushDiscard(state, cardId, seatIndex, reason === 'FORFEIT' ? 'FORFEIT' : 'ELIMINATION', at, null);
  }
  seat.hand = [];
  seat.status = reason === 'FORFEIT' ? 'LEFT' : 'ELIMINATED';
  seat.eliminatedAt = at;
  seat.eliminationReason = reason;
  if (state.jokerHolderSeat === seatIndex) {
    recordJokerCustody(state, seatIndex, null, 'ELIMINATION', at);
    state.jokerHolderSeat = null;
  }

  if (state.claim) {
    const challengerIndex = state.claim.challengers.indexOf(seatIndex);
    if (challengerIndex !== -1) state.claim.challengers.splice(challengerIndex, 1);
  }

  recorder.emit('PLAYER_ELIMINATED', 'PUBLIC', null, {
    seat: seatIndex,
    reason,
    discardedCards: discarded,
  });
  return discarded;
}

function revealedHands(state: V2Draft): Array<{ seat: number; status: string; hand: CardId[] }> {
  return state.seats
    .filter((seat) => seat.status !== 'EMPTY')
    .map((seat) => ({ seat: seat.seatIndex, status: seat.status, hand: [...seat.hand] }));
}

function gameOverPayload(state: V2Draft): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    winnerSeat: state.winnerSeat,
    reason: state.endReason,
    hands: revealedHands(state),
    jokerHolderSeat: state.jokerHolderSeat,
    seed: state.seed,
  };
  // D-4 clarification (owner-approved 2026-12-09): the custody history is
  // disclosed only for a normally completed game. ABANDONED — and any unknown
  // terminal reason — fails closed and omits it from the terminal payload. The
  // internal append-only log is never altered.
  if (isV2NormalEndReason(state.endReason)) {
    payload.jokerCustody = state.jokerCustody.map((entry) => ({ ...entry }));
  }
  return payload;
}

/**
 * Voids a live claim without judging it (game over, showdown entry, claimant
 * elimination). The claim declaration and challenge Influence are not refunded.
 */
function voidClaim(state: V2Draft, recorder: Recorder, reason: string): void {
  const claim = state.claim;
  if (!claim) return;
  const claimantSeat = state.seats.find((seat) => seat.playerId === claim.playerId)?.seatIndex ?? null;
  state.claim = null;
  recorder.emit('CLAIM_JUDGED', 'PUBLIC', null, {
    claimId: claim.claimId,
    seat: claimantSeat,
    type: claim.type,
    cardId: claim.cardId,
    outcome: 'VOID',
    reason,
    challengers: [...claim.challengers],
  });
}

/**
 * Judges the live claim against the final resolution, as required by v2.2 §2.5.
 * The claim is judged after abilities have altered the resolution and after the
 * claimant's zero-card elimination check, but before victory/turn advancement.
 */
function judgeClaim(state: V2Draft, recorder: Recorder, at: number): void {
  const claim = state.claim;
  if (!claim) return;

  const claimant = state.seats.find((seat) => seat.playerId === claim.playerId);
  if (
    !claimant ||
    claimant.status !== 'ACTIVE' ||
    state.phase === 'GAME_OVER' ||
    state.phase.startsWith('SHOWDOWN')
  ) {
    voidClaim(state, recorder, 'NOT_ACTIVE');
    return;
  }

  state.claim = null;

  const recentDiscards = state.discard.slice(claim.discardStart);
  const drawnCard = claim.drawnCard;
  let truthful: boolean;
  if (claim.type === 'KEEP') {
    truthful = drawnCard !== null && claimant.hand.includes(drawnCard);
  } else if (claim.type === 'DISCARD') {
    truthful =
      drawnCard !== null &&
      recentDiscards.some((entry) => entry.cardId === drawnCard && entry.fromSeat === claimant.seatIndex);
  } else {
    truthful =
      claim.cardId !== null &&
      recentDiscards.some((entry) => entry.cardId === claim.cardId && entry.fromSeat === claimant.seatIndex);
  }

  const claimantResolveBefore = claimant.resources.resolve;
  const claimantInfluenceBefore = claimant.resources.influence;
  const challengerDeltas: Array<{ seat: number; influenceBefore: number; influenceAfter: number }> = [];

  if (truthful) {
    claimant.resources.resolve = Math.min(
      V2_MAX_RESOLVE,
      claimant.resources.resolve + V2_TRUE_CLAIM_RESOLVE_GAIN,
    );
    // The challenge cost (V2_CHALLENGE_COST) was already paid at declaration and
    // is not refunded, but v2.2 §2.4/L-4 define no additional judgment-time
    // penalty for a challenger on a proven-true claim.
    for (const seatIndex of claim.challengers) {
      const challenger = state.seats[seatIndex];
      if (!challenger || challenger.status !== 'ACTIVE') continue;
      challengerDeltas.push({
        seat: seatIndex,
        influenceBefore: challenger.resources.influence,
        influenceAfter: challenger.resources.influence,
      });
    }
  } else {
    loseInfluence(state, claimant, V2_FALSE_CLAIM_INFLUENCE_PENALTY);
    for (const seatIndex of claim.challengers) {
      const challenger = state.seats[seatIndex];
      if (!challenger || challenger.status !== 'ACTIVE') continue;
      const before = challenger.resources.influence;
      challenger.resources.influence = Math.min(V2_MAX_INFLUENCE, challenger.resources.influence + 1);
      challengerDeltas.push({ seat: seatIndex, influenceBefore: before, influenceAfter: challenger.resources.influence });
    }
  }

  recorder.emit('CLAIM_JUDGED', 'PUBLIC', null, {
    claimId: claim.claimId,
    seat: claimant.seatIndex,
    type: claim.type,
    cardId: claim.cardId,
    drawnCard,
    truthful,
    outcome: truthful ? 'TRUE' : 'FALSE',
    at,
    claimantResolve: { before: claimantResolveBefore, after: claimant.resources.resolve },
    claimantInfluence: { before: claimantInfluenceBefore, after: claimant.resources.influence },
    challengers: challengerDeltas,
  });
}

function endGame(
  state: V2Draft,
  recorder: Recorder,
  winnerSeat: number | null,
  reason: V2EndReason,
  at: number,
): void {
  if (state.phase === 'GAME_OVER') return;

  if (winnerSeat !== null && state.drawn && state.drawn.cardId !== JOKER_ID) {
    seatAt(state, winnerSeat).hand.push(state.drawn.cardId);
    state.drawn = null;
  }

  voidClaim(state, recorder, 'GAME_OVER');
  cancelAllPendingNegotiations(state, 'GAME_OVER', recorder, at);
  state.phase = 'GAME_OVER';
  state.status = reason === 'ABANDONED' ? 'ABANDONED' : 'FINISHED';
  state.winnerSeat = winnerSeat;
  state.endReason = reason;
  state.pending = null;
  state.deadlineAt = null;
  recorder.emit('GAME_OVER', 'PUBLIC', null, gameOverPayload(state));
}

function enterShowdown(state: V2Draft, recorder: Recorder, at: number): void {
  if (state.phase === 'GAME_OVER' || state.phase.startsWith('SHOWDOWN')) return;
  const active = activeSeats(state.seats);
  if (active.length !== 2) return;
  voidClaim(state, recorder, 'SHOWDOWN');
  cancelAllPendingNegotiations(state, 'SHOWDOWN', recorder, at);
  const contenders = active.map((seat) => seat.seatIndex);
  state.phase = 'SHOWDOWN_SETUP';
  state.showdown = { contenders, secretChoices: {} };
  state.pending = null;
  recorder.emit('SHOWDOWN_STARTED', 'PUBLIC', null, {
    contenders,
    jokerHolderSeat: state.jokerHolderSeat,
    turnNumber: state.turnNumber,
  });
}

/**
 * Terminal-victory check for the approved v2.2 rules: an empty active field
 * resolves as a draw, a single remaining contender resolves through the survival
 * path, and two contenders transition into the Final Showdown.
 */
function checkVictory(state: V2Draft, recorder: Recorder, at: number): boolean {
  if (state.phase === 'GAME_OVER') return true;

  const active = activeSeats(state.seats);

  if (active.length === 0) {
    endGame(state, recorder, null, 'DRAW', at);
    return true;
  }

  if (active.length === 1) {
    const winner = active[0];
    if (!winner) return false;

    if (winner.hand.includes(JOKER_ID)) {
      state.jokerHolderSeat = winner.seatIndex;
      endGame(state, recorder, winner.seatIndex, 'LAST_WITH_JOKER', at);
      return true;
    }

    const deckIndex = state.deck.indexOf(JOKER_ID);
    if (deckIndex !== -1) {
      state.deck.splice(deckIndex, 1);
      seatAt(state, winner.seatIndex).hand.push(JOKER_ID);
      recordJokerCustody(state, null, winner.seatIndex, 'CODA', at);
      state.jokerHolderSeat = winner.seatIndex;
      recorder.emit('JOKER_TRANSFERRED', 'PUBLIC', null, {
        fromSeat: null,
        toSeat: winner.seatIndex,
        reason: 'CODA',
      });
      endGame(state, recorder, winner.seatIndex, 'LAST_WITH_JOKER', at);
      return true;
    }

    for (const seat of state.seats) {
      if (seat.seatIndex === winner.seatIndex) continue;
      const jokerIndex = seat.hand.indexOf(JOKER_ID);
      if (jokerIndex === -1) continue;
      seat.hand.splice(jokerIndex, 1);
      seatAt(state, winner.seatIndex).hand.push(JOKER_ID);
      recordJokerCustody(state, seat.seatIndex, winner.seatIndex, 'CODA', at);
      state.jokerHolderSeat = winner.seatIndex;
      recorder.emit('JOKER_TRANSFERRED', 'PUBLIC', null, {
        fromSeat: seat.seatIndex,
        toSeat: winner.seatIndex,
        reason: 'CODA',
      });
      endGame(state, recorder, winner.seatIndex, 'LAST_WITH_JOKER', at);
      return true;
    }

    endGame(state, recorder, null, 'DRAW', at);
    return true;
  }

  if (active.length === 2) {
    enterShowdown(state, recorder, at);
    return false;
  }

  return false;
}

/**
 * Records a contender's secret Final Showdown selection (owner-approved D-6/S-3:
 * simultaneous secret submissions; neither choice is revealed until both have
 * submitted). When the second contender submits, the reveal phase opens and the
 * showdown resolves immediately.
 */
function submitShowdownChoice(
  state: V2Draft,
  seatIndex: number,
  cardId: CardId,
  recorder: Recorder,
  at: number,
): void {
  const showdown = state.showdown;
  if (!showdown) throw new Rejection('WRONG_PHASE', 'No Final Showdown is open');
  if (state.phase !== 'SHOWDOWN_SETUP') throw new Rejection('WRONG_PHASE', 'The Final Showdown is not accepting choices');
  if (!showdown.contenders.includes(seatIndex)) {
    throw new Rejection('ILLEGAL_ACTION', 'Only the two Final Showdown contenders may submit a choice');
  }
  if (Object.hasOwn(showdown.secretChoices, seatIndex)) {
    throw new Rejection('ILLEGAL_ACTION', 'The contender already submitted a Final Showdown choice');
  }
  const seat = seatAt(state, seatIndex);
  if (isJoker(cardId)) {
    if (state.jokerHolderSeat !== seatIndex) throw new Rejection('ILLEGAL_ACTION', 'Only the Joker holder may select the Joker');
  } else if (!seat.hand.includes(cardId)) {
    throw new Rejection('ILLEGAL_ACTION', 'The selected Final Showdown card is not in the contender hand');
  }
  showdown.secretChoices = { ...showdown.secretChoices, [seatIndex]: cardId };

  const submitted = Object.keys(showdown.secretChoices).length;
  if (submitted >= showdown.contenders.length) {
    state.phase = 'SHOWDOWN_REVEAL';
    resolveShowdown(state, recorder, at);
  }
}

function rankIndex(cardId: CardId): number {
  const rank = rankOf(cardId);
  return rank === null ? -1 : RANKS.indexOf(rank);
}

/**
 * Resolves the Final Showdown from the revealed choices (owner-approved D-6/S-5/S-6:
 * Joker-holder advantage, rank-only comparison, no card loss and no Resolve spend).
 */
function resolveShowdown(state: V2Draft, recorder: Recorder, at: number): void {
  const showdown = state.showdown;
  if (!showdown) throw new Error('No Final Showdown is open');
  const holder = state.jokerHolderSeat;
  const [first, second] = showdown.contenders;
  if (first === undefined || second === undefined) throw new Error('A Final Showdown needs two contenders');
  const firstChoice = showdown.secretChoices[first] ?? null;
  const secondChoice = showdown.secretChoices[second] ?? null;

  let winner: number | null = null;
  if (firstChoice === JOKER_ID) {
    // Only the Joker holder may select the Joker (validated on submission).
    winner = first;
  } else if (secondChoice === JOKER_ID) {
    winner = second;
  } else if (firstChoice !== null && secondChoice !== null) {
    const firstRank = rankIndex(firstChoice);
    const secondRank = rankIndex(secondChoice);
    if (firstRank > secondRank) winner = first;
    else if (secondRank > firstRank) winner = second;
    else winner = holder; // S-5: equivalent selections resolve to the Joker holder (null = tie).
  }

  if (winner === null) {
    endShowdownDraw(state, recorder, at);
    return;
  }

  recorder.emit('SHOWDOWN_RESOLVED', 'PUBLIC', null, {
    winnerSeat: winner,
    contenders: [...showdown.contenders],
    choices: { ...showdown.secretChoices },
  });
  endGame(state, recorder, winner, 'SHOWDOWN', at);
}

/**
 * Ends a tied Final Showdown as a normal game draw (owner-approved D-6/S-1: the tie
 * resolves to `GAME_OVER` with `endReason: 'DRAW'`; no internal rematch). The
 * contenders keep their cards and resources (S-6), so no hand or custody changes.
 */
function endShowdownDraw(state: V2Draft, recorder: Recorder, at: number): void {
  const showdown = state.showdown;
  if (!showdown) throw new Error('No Final Showdown is open');
  recorder.emit('SHOWDOWN_RESOLVED', 'PUBLIC', null, {
    winnerSeat: null,
    contenders: [...showdown.contenders],
    choices: { ...showdown.secretChoices },
  });
  endGame(state, recorder, null, 'DRAW', at);
}

/**
 * A contender forfeits the Final Showdown (owner-approved D-6/S-4): the remaining
 * contender wins via the survival path and the Joker custody transfers to the
 * survivor, ending the game with the normal `SHOWDOWN` end reason.
 */
function forfeitShowdown(state: V2Draft, seatIndex: number, recorder: Recorder, at: number): void {
  const showdown = state.showdown;
  if (!showdown) throw new Error('No Final Showdown is open');
  const survivor = showdown.contenders.find((seat) => seat !== seatIndex);
  if (survivor === undefined) throw new Error('The forfeiting seat is not a Final Showdown contender');

  const seat = seatAt(state, seatIndex);
  const heldJoker = seat.hand.includes(JOKER_ID);
  if (heldJoker) {
    // Detach the Joker before elimination so custody is transferred once, from the
    // forfeiting contender straight to the survivor (no intermediate null holder).
    removeCard(seat.hand, JOKER_ID);
    state.jokerHolderSeat = null;
  }
  eliminateSeat(state, seatIndex, 'FORFEIT', recorder, at);
  if (heldJoker) {
    const survivorSeat = seatAt(state, survivor);
    recordJokerCustody(state, seatIndex, survivor, 'FORFEIT', at);
    survivorSeat.hand.push(JOKER_ID);
    state.jokerHolderSeat = survivor;
    recorder.emit('JOKER_TRANSFERRED', 'PUBLIC', null, { fromSeat: seatIndex, toSeat: survivor, reason: 'FORFEIT' });
  }
  recorder.emit('SHOWDOWN_RESOLVED', 'PUBLIC', null, {
    winnerSeat: survivor,
    contenders: [...showdown.contenders],
    choices: { ...showdown.secretChoices },
    reason: 'FORFEIT',
  });
  endGame(state, recorder, survivor, 'SHOWDOWN', at);
}

function startNextTurn(state: V2Draft, recorder: Recorder, at: number): void {
  const from = state.activeSeat;
  // N-4/N-12: claim judgement and end-of-turn resolution have already run when
  // this is reached; expire the outgoing proposer's open proposals before the
  // victory check and before the next turn begins.
  expireNegotiationsForSeat(state, from, recorder, at);

  // GUARD ends with the guarded seat's turn.
  if (state.eventGuardSeat === from) state.eventGuardSeat = null;

  let next = nextActive(state, from);

  // FATE skips exactly the seat that followed the event's active player.
  if (state.eventSkipSeat !== null) {
    const skipped = state.eventSkipSeat;
    state.eventSkipSeat = null;
    if (next === skipped) {
      const afterSkipped = nextActive(state, skipped);
      if (afterSkipped !== -1) next = afterSkipped;
    }
  }

  if (next === -1) {
    checkVictory(state, recorder, at);
    if (state.phase !== 'GAME_OVER') endGame(state, recorder, null, 'DRAW', at);
    return;
  }

  recorder.emit('TURN_ENDED', 'PUBLIC', null, { seat: from, nextSeat: next });

  if (next <= from) state.round += 1;
  // WARD ends when the warded seat's next turn begins, before a new event fires.
  if (
    state.eventWardSeat !== null &&
    state.eventWardSeat === next &&
    state.eventWardTurn !== state.turnNumber
  ) {
    state.eventWardSeat = null;
    state.eventWardTurn = null;
  }
  state.activeSeat = next;
  state.turnNumber += 1;
  state.source = state.deck.length > 0 ? 'DECK' : 'HAND';
  state.phase = state.deck.length > 0 ? 'AWAITING_DRAW' : 'AWAITING_TARGET';
  state.drawn = null;
  state.pending = null;
  state.deadlineAt = deadline(at, state.config);

  // Random events: at most one event per round, from round 2 onward. An event
  // stays active for the round it was drawn on; the next round boundary clears
  // it before the following event may trigger. `eventTriggerRound` records the
  // last round that produced an event so a single event cannot re-fire.
  if (state.eventActiveRound !== null && state.round > state.eventActiveRound) {
    state.eventActiveRound = null;
    state.eventExpireRound = null;
  }
  if (
    state.eventActiveRound === null &&
    state.eventTriggerRound !== null &&
    state.round > state.eventTriggerRound
  ) {
    const eventDrawResult = drawEventFromDeck(state);
    if (eventDrawResult.eventType !== null) {
      applyEventEffect(state, eventDrawResult.eventType, recorder);
      state.eventActiveRound = state.round;
      state.eventTriggerRound = state.round;
    }
  }

  recorder.emit('TURN_STARTED', 'PUBLIC', null, {
    seat: next,
    source: state.source,
    deadlineAt: state.deadlineAt,
    turnNumber: state.turnNumber,
  });
}

function afterDiscard(state: V2Draft, recorder: Recorder, at: number): void {
  const seat = seatAt(state, state.activeSeat);
  if (seat.hand.length === 0) {
    eliminateSeat(state, seat.seatIndex, 'ZERO_CARDS', recorder, at);
  }
  judgeClaim(state, recorder, at);
  // N-12: claim judgement -> negotiation execution -> reservation expiry ->
  // victory check. Consented swaps execute here, never before claim judgement.
  executeConsentedNegotiations(state, recorder, at);
  expireNegotiationsForSeat(state, state.activeSeat, recorder, at);
  if (checkVictory(state, recorder, at)) return;
  if (state.phase === 'GAME_OVER') return;
  if (state.phase.startsWith('SHOWDOWN')) return;
  startNextTurn(state, recorder, at);
}

function discardPair(
  state: V2Draft,
  seatIndex: number,
  drawnCard: CardId,
  chosenCard: CardId,
  recorder: Recorder,
  at: number,
): void {
  const seat = seatAt(state, seatIndex);
  if (!removeCard(seat.hand, chosenCard)) throw new Error('Chosen match left the hand');

  const pairId = `pair-${state.turnNumber}-${state.version + 1}-${recorder.lastSeq + 1}`;
  pushDiscard(state, drawnCard, seatIndex, 'MATCH', at, pairId);
  pushDiscard(state, chosenCard, seatIndex, 'MATCH', at, pairId);
  state.drawn = null;

  recorder.emit('MATCH_DISCARDED', 'PUBLIC', null, {
    seat: seatIndex,
    drawnCard,
    chosenCard,
    pairId,
  });

  afterDiscard(state, recorder, at);
}

function resolveNormalDraw(
  state: V2Draft,
  seatIndex: number,
  drawnCard: CardId,
  recorder: Recorder,
  at: number,
): void {
  // N-5: reserved cards are unavailable as matches, discards, or ability cards.
  const legal = legalHandDiscards(state, seatIndex);
  // GUARD protects one high non-Joker card from this turn's forced discard.
  const guarded =
    state.eventGuardSeat === seatIndex ? highestRanked(legal) : null;
  const discardable = guarded === null ? legal : legal.filter((cardId) => cardId !== guarded);
  const matches = findMatchingCards(discardable, drawnCard);

  if (matches.length === 0) {
    state.phase = 'AWAITING_DISCARD';
    state.pending = {
      type: 'DISCARD',
      options: [...discardable, drawnCard],
    };
    return;
  }

  const firstMatch = matches[0];
  if (matches.length === 1 && firstMatch !== undefined) {
    discardPair(state, seatIndex, drawnCard, firstMatch, recorder, at);
    return;
  }

  state.phase = 'AWAITING_MATCH';
  state.pending = { type: 'MATCH', options: matches };
}

function openJokerDiscard(state: V2Draft, seatIndex: number, recorder: Recorder, at: number): void {
  const options = legalHandDiscards(state, seatIndex);
  if (options.length === 0) {
    judgeClaim(state, recorder, at);
    startNextTurn(state, recorder, at);
    return;
  }
  state.phase = 'AWAITING_DISCARD';
  state.pending = { type: 'DISCARD', options };
}

function drawFromDeck(state: V2Draft, seatIndex: number, recorder: Recorder, at: number): void {
  const card = state.deck.pop();
  if (card === undefined) throw new Error('Deck draw on an empty deck');
  state.drawn = { cardId: card, from: 'DECK', targetSeat: null };
  if (state.claim) state.claim.drawnCard = card;

  recorder.emit('CARD_DRAWN', 'PRIVATE', seatIndex, {
    cardId: card,
    from: 'DECK',
    targetSeat: null,
    deckCount: state.deck.length,
  });

  if (!isJoker(card)) {
    resolveNormalDraw(state, seatIndex, card, recorder, at);
    return;
  }

  seatAt(state, seatIndex).hand.push(card);
  state.drawn = null;
  const previousHolder = state.jokerHolderSeat;
  recordJokerCustody(state, previousHolder, seatIndex, 'DECK_DRAW', at);
  state.jokerHolderSeat = seatIndex;

  recorder.emit('JOKER_DRAWN', 'PUBLIC', null, {
    seat: seatIndex,
    previousHolderSeat: null,
    source: 'DECK',
  });

  if (checkVictory(state, recorder, at)) return;
  if (state.phase.startsWith('SHOWDOWN')) return;
  openJokerDiscard(state, seatIndex, recorder, at);
}

function drawFromHand(
  state: V2Draft,
  seatIndex: number,
  targetSeat: number,
  recorder: Recorder,
  at: number,
  rng: SeededRng,
): void {
  const target = seatAt(state, targetSeat);
  if (target.status !== 'ACTIVE') throw new Error('Target is not active');
  if (targetSeat === seatIndex) throw new Error('Self-target');
  // N-5/N-9: reserved cards cannot be stolen; if every card is reserved there
  // is no legal hand-draw target.
  const reserved = reservedCardsForSeat(state, targetSeat);
  const available = target.hand.filter((cardId) => !reserved.has(cardId));
  if (available.length === 0) throw new Rejection('TARGET_INVALID', 'Target has no unreserved cards');

  const index = rng.nextInt(available.length);
  const card = available[index];
  if (card === undefined) throw new Error('Target hand index out of bounds');
  if (!removeCard(target.hand, card)) throw new Error('Target card left the hand');

  state.drawn = { cardId: card, from: 'HAND', targetSeat };
  if (state.claim) state.claim.drawnCard = card;

  recorder.emit('CARD_DRAWN', 'PRIVATE', seatIndex, {
    cardId: card,
    from: 'HAND',
    targetSeat,
    targetHandCount: target.hand.length,
  });

  if (isJoker(card)) {
    seatAt(state, seatIndex).hand.push(card);
    state.drawn = null;
    const previousHolder = state.jokerHolderSeat;
    recordJokerCustody(state, previousHolder, seatIndex, 'HAND_THEFT', at);
    state.jokerHolderSeat = seatIndex;

    recorder.emit('JOKER_DRAWN', 'PUBLIC', null, {
      seat: seatIndex,
      previousHolderSeat: targetSeat,
      source: 'HAND',
    });

    eliminateSeat(state, targetSeat, 'JOKER_TAKEN', recorder, at);

    if (checkVictory(state, recorder, at)) return;
    if (state.phase.startsWith('SHOWDOWN')) return;
    openJokerDiscard(state, seatIndex, recorder, at);
    return;
  }

  if (target.hand.length === 0) {
    eliminateSeat(state, targetSeat, 'ZERO_CARDS', recorder, at);
  }

  resolveNormalDraw(state, seatIndex, card, recorder, at);
}

function chooseMatch(
  state: V2Draft,
  seatIndex: number,
  cardId: CardId,
  recorder: Recorder,
  at: number,
): void {
  const pending = state.pending;
  const drawn = state.drawn;
  if (!pending || pending.type !== 'MATCH' || !drawn) throw new Error('No match choice is pending');
  if (!pending.options.includes(cardId)) throw new Error('Card is not a match option');
  if (isReservedForSeat(state, seatIndex, cardId)) throw new Error('That card is reserved by a negotiation');

  discardPair(state, seatIndex, drawn.cardId, cardId, recorder, at);
}

function chooseDiscard(
  state: V2Draft,
  seatIndex: number,
  cardId: CardId,
  recorder: Recorder,
  at: number,
): void {
  const pending = state.pending;
  if (!pending || pending.type !== 'DISCARD') throw new Error('No discard choice is pending');
  if (!pending.options.includes(cardId)) throw new Error('Card is not a discard option');
  if (isJoker(cardId)) throw new Error('The Joker cannot be discarded');
  if (isReservedForSeat(state, seatIndex, cardId)) throw new Error('That card is reserved by a negotiation');

  const seat = seatAt(state, seatIndex);
  const drawn = state.drawn;

  if (drawn && drawn.cardId === cardId) {
    pushDiscard(state, cardId, seatIndex, 'NO_MATCH', at, null);
    state.drawn = null;
  } else {
    if (!removeCard(seat.hand, cardId)) throw new Error('Discard left the hand');
    if (drawn) seat.hand.push(drawn.cardId);
    pushDiscard(state, cardId, seatIndex, 'NO_MATCH', at, null);
    state.drawn = null;
  }

  recorder.emit('CARD_DISCARDED', 'PUBLIC', null, {
    seat: seatIndex,
    cardId,
    reason: 'NO_MATCH',
  });

  afterDiscard(state, recorder, at);
}

function forfeit(state: V2Draft, seatIndex: number, recorder: Recorder, at: number): void {
  const seat = seatAt(state, seatIndex);
  const wasActive = state.activeSeat === seatIndex;
  const wasClaimant = state.claim?.playerId === seat.playerId;
  const heldJoker = seat.hand.includes(JOKER_ID);
  let receiver = -1;

  if (heldJoker) {
    receiver = nextActive(state, seatIndex);
    removeCard(seat.hand, JOKER_ID);
    state.jokerHolderSeat = null;
  }

  eliminateSeat(state, seatIndex, 'FORFEIT', recorder, at);

  if (wasClaimant) judgeClaim(state, recorder, at);

  if (heldJoker) {
    if (receiver === -1) {
      recordJokerCustody(state, seatIndex, null, 'FORFEIT', at);
      state.drawn = { cardId: JOKER_ID, from: 'DECK', targetSeat: null };
      endGame(state, recorder, null, 'ABANDONED', at);
      return;
    }
    const receiverSeat = seatAt(state, receiver);
    recordJokerCustody(state, seatIndex, receiver, 'FORFEIT', at);
    receiverSeat.hand.push(JOKER_ID);
    state.jokerHolderSeat = receiver;
    recorder.emit('JOKER_TRANSFERRED', 'PUBLIC', null, {
      fromSeat: seatIndex,
      toSeat: receiver,
      reason: 'FORFEIT',
    });
  }

  if (activeSeats(state.seats).length === 0) {
    endGame(state, recorder, null, 'ABANDONED', at);
    return;
  }

  if (checkVictory(state, recorder, at)) return;

  if (wasActive) startNextTurn(state, recorder, at);
}

/**
 * N-1/N-2/N-5/N-6/N-11/N-13: a strict one-for-one proposal. The proposer names
 * one of their own cards and one target card; both are reserved immediately and
 * one Influence is charged immediately (D-1). Only the active player may propose,
 * at most once per turn and at most one open proposal per player pair.
 */
function proposeNegotiation(
  state: V2Draft,
  seatIndex: number,
  targetSeat: number,
  offeredCardId: CardId,
  requestedCardId: CardId,
  recorder: Recorder,
  at: number,
): void {
  if (targetSeat === seatIndex) throw new Rejection('TARGET_INVALID', 'You cannot negotiate with yourself');
  const proposer = seatAt(state, seatIndex);
  const target = state.seats[targetSeat];
  if (!target || target.status !== 'ACTIVE') {
    throw new Rejection('TARGET_INVALID', 'Choose an active opponent');
  }
  if (isJoker(offeredCardId)) throw new Rejection('ILLEGAL_ACTION', 'The Joker cannot be offered');
  if (isJoker(requestedCardId)) throw new Rejection('ILLEGAL_ACTION', 'The Joker cannot be requested');
  if (!proposer.hand.includes(offeredCardId)) {
    throw new Rejection('CARD_NOT_IN_HAND', 'The offered card is not in your hand');
  }
  if (!target.hand.includes(requestedCardId)) {
    throw new Rejection('CARD_NOT_IN_HAND', 'The requested card is not in the target hand');
  }
  if (isReservedForSeat(state, seatIndex, offeredCardId)) {
    throw new Rejection('ILLEGAL_ACTION', 'The offered card is already reserved');
  }
  if (isReservedForSeat(state, targetSeat, requestedCardId)) {
    throw new Rejection('ILLEGAL_ACTION', 'The requested card is already reserved');
  }
  if (proposer.resources.influence < V2_NEGOTIATION_COST) {
    throw new Rejection('RESOURCE_EXHAUSTED', 'Not enough Influence to propose a negotiation');
  }
  if (state.negotiations.some((entry) => entry.fromSeat === seatIndex && entry.turnNumber === state.turnNumber)) {
    throw new Rejection('ILLEGAL_ACTION', 'You have already proposed a negotiation this turn');
  }
  const pairKey = negotiationPairKey(seatIndex, targetSeat);
  if (
    state.negotiations.some(
      (entry) => isOpenNegotiation(entry) && negotiationPairKey(entry.fromSeat, entry.toSeat) === pairKey,
    )
  ) {
    throw new Rejection('ILLEGAL_ACTION', 'This player pair already has an open proposal');
  }

  proposer.resources.influence -= V2_NEGOTIATION_COST;
  const negotiation: V2Negotiation = {
    proposalId: `neg-${state.turnNumber}-${state.version + 1}-${state.negotiations.length + 1}`,
    fromSeat: seatIndex,
    toSeat: targetSeat,
    offeredCard: offeredCardId,
    requestedCard: requestedCardId,
    status: 'PENDING',
    turnNumber: state.turnNumber,
    createdAt: at,
  };
  state.negotiations.push(negotiation);
  emitNegotiationToParticipants(recorder, 'NEGOTIATION_PROPOSED', negotiation, negotiationPayload(negotiation, at));
}

/**
 * Target-side response (N-2/N-7/N-8/N-14). Acceptance records consent only:
 * the atomic swap is deferred to the post-judgement/pre-victory negotiation
 * execution window (`executeConsentedNegotiations`), so an exchange can never
 * happen before claim judgement. A failed execution-time revalidation cancels
 * the proposal with no refund and no card movement.
 */
function respondNegotiation(
  state: V2Draft,
  seatIndex: number,
  proposalId: string,
  response: 'ACCEPT' | 'DECLINE',
  returnCardId: CardId | undefined,
  recorder: Recorder,
  at: number,
): void {
  const negotiation = state.negotiations.find(
    (entry) => entry.proposalId === proposalId && entry.status === 'PENDING',
  );
  // N-7/N-10 privacy: a caller who is not the named target must not be able to
  // distinguish an existing proposal from an unknown or stale id. Both cases
  // produce the same externally observable rejection, so proposal existence is
  // never a side channel. Only the named target proceeds to the real handling.
  if (!negotiation || negotiation.toSeat !== seatIndex) {
    throw new Rejection('WRONG_PHASE', 'No open proposal matches that id');
  }

  if (response === 'DECLINE') {
    negotiation.status = 'DECLINED';
    emitNegotiationToParticipants(recorder, 'NEGOTIATION_DECLINED', negotiation, negotiationPayload(negotiation, at));
    return;
  }

  if (returnCardId !== negotiation.requestedCard) {
    throw new Rejection('ILLEGAL_ACTION', 'Acceptance must return the requested card');
  }

  // Record consent only. No card movement, no refund, no public EXCHANGE yet.
  // Execution-time revalidation (N-8/N-9) happens in executeConsentedNegotiations.
  negotiation.status = 'CONSENTED';

  // N-7: consent is private to the participants; exchanged card identities are
  // never disclosed, and the public EXCHANGE waits until the swap executes.
  emitNegotiationToParticipants(recorder, 'NEGOTIATION_CONSENTED', negotiation, negotiationPayload(negotiation, at));
}

/**
 * N-10/N-12: executes every `CONSENTED` negotiation after claim judgement and
 * before the victory check. Revalidates both participants, card ownership and
 * availability, Influence, and all N-8/N-9 constraints. The swap is atomic:
 * both card movements happen or neither. Failed execution cancels with no
 * refund and no partial hand modification. Successful proposals become
 * `ACCEPTED` and emit the public `EXCHANGE` event only after the exchange.
 */
function executeConsentedNegotiations(
  state: V2Draft,
  recorder: Recorder,
  at: number,
): void {
  for (const negotiation of state.negotiations) {
    if (negotiation.status !== 'CONSENTED') continue;

    const proposer = state.seats[negotiation.fromSeat];
    const target = state.seats[negotiation.toSeat];
    const proposerInfluence = proposer?.resources.influence ?? 0;
    const executable =
      proposer !== undefined &&
      target !== undefined &&
      proposer.status === 'ACTIVE' &&
      target.status === 'ACTIVE' &&
      proposerInfluence >= V2_NEGOTIATION_COST &&
      proposer.hand.includes(negotiation.offeredCard) &&
      target.hand.includes(negotiation.requestedCard) &&
      !isJoker(negotiation.offeredCard) &&
      !isJoker(negotiation.requestedCard);

    if (!executable) {
      cancelNegotiation(
        negotiation,
        proposerInfluence < V2_NEGOTIATION_COST ? 'INSUFFICIENT_INFLUENCE' : 'CARD_UNAVAILABLE',
        recorder,
        at,
      );
      continue;
    }

    // Atomic 1-for-1 swap: either both movements happen or neither.
    removeCard(proposer.hand, negotiation.offeredCard);
    removeCard(target.hand, negotiation.requestedCard);
    proposer.hand.push(negotiation.requestedCard);
    target.hand.push(negotiation.offeredCard);
    negotiation.status = 'ACCEPTED';

    // N-7: the exchange is public for its occurrence and participants only; the
    // exchanged card identities never appear in this event.
    recorder.emit('EXCHANGE', 'PUBLIC', null, {
      proposalId: negotiation.proposalId,
      fromSeat: negotiation.fromSeat,
      toSeat: negotiation.toSeat,
      turnNumber: negotiation.turnNumber,
      at,
    });
  }
}

function abilityCost(ability: V2AbilityId): number {
  return ability === 'KING' ? 2 : 1;
}

function findAbilityCard(
  hand: readonly CardId[],
  ability: V2AbilityId,
  reserved: ReadonlySet<CardId>,
): CardId | null {
  const rank = ability.charAt(0);
  const card = hand.find((cardId) => !isJoker(cardId) && !reserved.has(cardId) && cardId.startsWith(rank));
  return card ?? null;
}

function consumeAbility(
  state: V2Draft,
  seatIndex: number,
  ability: V2AbilityId,
  recorder: Recorder,
  at: number,
): CardId | null {
  const seat = seatAt(state, seatIndex);
  // N-5: an ability card reserved by a pending negotiation cannot be played.
  const cardId = findAbilityCard(seat.hand, ability, reservedCardsForSeat(state, seatIndex));
  if (!cardId) return null;
  if (!removeCard(seat.hand, cardId)) return null;
  pushDiscard(state, cardId, seatIndex, 'ABILITY', at, null);
  recorder.emit('ABILITY_USED', 'PUBLIC', null, { seat: seatIndex, ability, cardId });
  return cardId;
}

function commit(state: V2GameState, draft: V2Draft, recorder: Recorder): V2ReduceResult {
  draft.version = state.version + 1;
  draft.eventSeq = recorder.lastSeq;
  const next = draft as unknown as V2GameState;
  assertV2Invariants(next);
  return { ok: true, state: next, events: recorder.events };
}

export function createV2Game(input: V2CreateGameInput): V2CreateGameResult {
  const now = input.now ?? 0;
  const players = input.players;

  if (players.length < DEFAULT_CONFIG.minPlayers || players.length > DEFAULT_CONFIG.maxPlayers) {
    return { ok: false, error: { code: 'INVALID_CONFIG', message: 'A v2 table needs 4 to 8 players' } };
  }

  const config: V2GameConfig = { ...DEFAULT_CONFIG, ...input.config };
  if (
    config.minPlayers < 4 ||
    config.maxPlayers > SEAT_COUNT ||
    config.minPlayers > config.maxPlayers ||
    ![30, 45, 60, 90].includes(config.turnSeconds)
  ) {
    return { ok: false, error: { code: 'INVALID_CONFIG', message: 'Invalid v2 table configuration' } };
  }

  let seed: Uint8Array;
  try {
    seed = normalizeSeed(input.seed ?? generateSeed());
  } catch (error) {
    return { ok: false, error: { code: 'INVALID_SEED', message: error instanceof Error ? error.message : 'Invalid seed' } };
  }

  let seats;
  try {
    const created = createSeats(players);
    seats = created.map((seat) => ({
      ...seat,
      resources:
        seat.status === 'EMPTY'
          ? { resolve: 0, influence: 0 }
          : { resolve: V2_START_RESOLVE, influence: V2_START_INFLUENCE },
    }));
  } catch (error) {
    return { ok: false, error: { code: 'INVALID_PLAYERS', message: error instanceof Error ? error.message : 'Invalid players' } };
  }

  const rng = new SeededRng(seed);
  let dealt;
  try {
    dealt = dealGame(seats, config, rng);
  } catch (error) {
    return { ok: false, error: { code: 'INVALID_PLAYERS', message: error instanceof Error ? error.message : 'Deal failed' } };
  }

  const source = dealt.deck.length > 0 ? 'DECK' : 'HAND';
  const initialJokerHolderSeat = dealt.jokerHolderSeat === -1 ? null : dealt.jokerHolderSeat;
  const initialJokerCustody: V2JokerCustodyEntry[] =
    initialJokerHolderSeat === null
      ? []
      : [
          {
            seq: 1,
            fromSeat: null,
            toSeat: initialJokerHolderSeat,
            reason: 'DEAL',
            turnNumber: 1,
            at: now,
          },
        ];
  const state: V2GameState = {
    ruleset: V2_RULESET_ID,
    schemaVersion: 2,
    tableId: input.tableId ?? 'local-table',
    status: 'PLAYING',
    config,
    seats: dealt.seats.map((seat) => ({
      ...seat,
      resources:
        seat.status === 'EMPTY'
          ? { resolve: 0, influence: 0 }
          : { resolve: V2_START_RESOLVE, influence: V2_START_INFLUENCE },
    })),
    dealerSeat: dealt.dealerSeat,
    firstSeat: dealt.firstSeat,
    activeSeat: dealt.firstSeat,
    round: 1,
    turnNumber: 1,
    phase: source === 'DECK' ? 'AWAITING_DRAW' : 'AWAITING_TARGET',
    source,
    deck: dealt.deck,
    discard: [],
    jokerHolderSeat: initialJokerHolderSeat,
    jokerCustody: initialJokerCustody,
    drawn: null,
    pending: null,
    claim: null,
    negotiations: [],
    showdown: null,
    deadlineAt: deadline(now, config),
    version: 0,
    eventSeq: 0,
    eventDeck: buildEventDeck(seed),
    eventDrawIndex: 0,
    eventTriggerRound: 1,
    eventActiveRound: null,
    eventExpireRound: null,
    eventGuardSeat: null,
    eventWardSeat: null,
    eventWardTurn: null,
    eventSkipSeat: null,
    seed: toHex(seed),
    seedCommit: commitSeed(seed),
    rngCursor: rng.cursor,
    winnerSeat: null,
    endReason: null,
    createdAt: now,
  };

  const recorder = new Recorder(state);
  for (const seat of state.seats) {
    if (seat.status !== 'EMPTY') {
      recorder.emit('HAND_DEALT', 'PRIVATE', seat.seatIndex, { seat: seat.seatIndex, hand: [...seat.hand] });
    }
  }
  recorder.emit('GAME_STARTED', 'PUBLIC', null, {
    config,
    dealerSeat: state.dealerSeat,
    firstSeat: state.firstSeat,
    seedCommit: state.seedCommit,
  });
  recorder.emit('TURN_STARTED', 'PUBLIC', null, {
    seat: state.activeSeat,
    source: state.source,
    deadlineAt: state.deadlineAt,
    turnNumber: state.turnNumber,
  });

  const started: V2GameState = { ...state, eventSeq: recorder.lastSeq };
  try {
    assertV2Invariants(started);
  } catch (error) {
    return {
      ok: false,
      error: { code: 'ILLEGAL_ACTION', message: error instanceof Error ? error.message : 'Start-game invariant failed' },
    };
  }
  return { ok: true, state: started, events: recorder.events };
}

export function reduceV2(state: V2GameState, action: V2Action, options: V2ReduceOptions = {}): V2ReduceResult {
  if (action.expectedVersion !== state.version) {
    return { ok: false, error: { code: 'STALE_STATE', message: `Expected version ${state.version}` } };
  }
  if (state.phase === 'GAME_OVER') {
    return { ok: false, error: { code: 'WRONG_PHASE', message: 'The game is over' } };
  }

  const actor = state.seats.find((seat) => seat.playerId === action.playerId);
  if (!actor) {
    return { ok: false, error: { code: 'NOT_IN_TABLE', message: 'Player is not at this table' } };
  }
  if (actor.status !== 'ACTIVE') {
    return { ok: false, error: { code: 'ILLEGAL_ACTION', message: 'Eliminated players cannot act' } };
  }

  const at = options.now ?? 0;

  try {
    const draft = draftOf(state);
    const recorder = new Recorder(state);
    const seatIndex = draft.seats.find((seat) => seat.playerId === action.playerId)?.seatIndex;
    if (seatIndex === undefined) {
      return { ok: false, error: { code: 'NOT_IN_TABLE', message: 'Player is not at this table' } };
    }

    if (action.type === 'FORFEIT') {
      if (draft.phase.startsWith('SHOWDOWN')) {
        forfeitShowdown(draft, seatIndex, recorder, at);
      } else {
        forfeit(draft, seatIndex, recorder, at);
      }
      return commit(state, draft, recorder);
    }

    if (action.type === 'SUBMIT_SHOWDOWN_CHOICE') {
      if (!draft.phase.startsWith('SHOWDOWN')) {
        return { ok: false, error: { code: 'WRONG_PHASE', message: 'A showdown choice can only be submitted during the Final Showdown' } };
      }
      submitShowdownChoice(draft, seatIndex, action.cardId, recorder, at);
      return commit(state, draft, recorder);
    }

    if (action.type === 'CHALLENGE') {
      const claim = draft.claim;
      if (!claim) {
        return { ok: false, error: { code: 'WRONG_PHASE', message: 'No claim is open to challenge' } };
      }
      if (draft.phase.startsWith('SHOWDOWN')) {
        return { ok: false, error: { code: 'WRONG_PHASE', message: 'Claims cannot be challenged during the showdown' } };
      }
      if (action.claimId !== undefined && action.claimId !== claim.claimId) {
        return { ok: false, error: { code: 'ILLEGAL_ACTION', message: 'That claim is not open' } };
      }
      if (claim.playerId === action.playerId) {
        return { ok: false, error: { code: 'ILLEGAL_ACTION', message: 'You cannot challenge your own claim' } };
      }
      if (claim.challengers.includes(seatIndex)) {
        return { ok: false, error: { code: 'ILLEGAL_ACTION', message: 'You have already challenged this claim' } };
      }
      const challenger = seatAt(draft, seatIndex);
      if (challenger.resources.influence < V2_CHALLENGE_COST) {
        return { ok: false, error: { code: 'RESOURCE_EXHAUSTED', message: 'Not enough Influence to challenge' } };
      }
      challenger.resources.influence -= V2_CHALLENGE_COST;
      const claimantSeat = draft.seats.find((seat) => seat.playerId === claim.playerId)?.seatIndex ?? null;
      draft.claim = { ...claim, challengers: [...claim.challengers, seatIndex] };
      recorder.emit('CHALLENGE', 'PUBLIC', null, {
        claimId: claim.claimId,
        challengerSeat: seatIndex,
        claimantSeat,
        influenceAfter: challenger.resources.influence,
      });
      return commit(state, draft, recorder);
    }

    if (action.type === 'RESPOND_NEGOTIATION') {
      if (draft.phase.startsWith('SHOWDOWN')) {
        return { ok: false, error: { code: 'WRONG_PHASE', message: 'Negotiations cannot be resolved during the showdown' } };
      }
      if (action.response !== 'ACCEPT' && action.response !== 'DECLINE') {
        return { ok: false, error: { code: 'ILLEGAL_ACTION', message: 'Unknown negotiation response' } };
      }
      respondNegotiation(
        draft,
        seatIndex,
        action.proposalId,
        action.response,
        action.returnCardId,
        recorder,
        at,
      );
      return commit(state, draft, recorder);
    }

    if (draft.phase.startsWith('SHOWDOWN')) {
      // During the Final Showdown only secret submissions and forfeits are legal;
      // every other action (including normal turn actions) is out of phase.
      return { ok: false, error: { code: 'WRONG_PHASE', message: 'Only a showdown submission or a forfeit may be resolved during the Final Showdown' } };
    }

    if (draft.activeSeat !== seatIndex) {
      return { ok: false, error: { code: 'NOT_YOUR_TURN', message: 'Wait for your turn' } };
    }

    const rng = new SeededRng(normalizeSeed(state.seed), state.rngCursor);

    switch (action.type) {
      case 'DRAW_FROM_DECK': {
        if (state.phase !== 'AWAITING_DRAW') {
          return { ok: false, error: { code: 'WRONG_PHASE', message: 'A deck draw is not legal now' } };
        }
        if (state.deck.length === 0) {
          return { ok: false, error: { code: 'DECK_EMPTY', message: 'Draw from a hand instead' } };
        }
        drawFromDeck(draft, seatIndex, recorder, at);
        break;
      }
      case 'DRAW_FROM_HAND': {
        if (state.phase !== 'AWAITING_TARGET') {
          return { ok: false, error: { code: 'WRONG_PHASE', message: 'A hand draw is not legal now' } };
        }
        if (state.deck.length > 0) {
          return { ok: false, error: { code: 'DECK_NOT_EMPTY', message: 'Draw from the deck first' } };
        }
        const target = draft.seats[action.targetSeat];
        if (
          !target ||
          target.status !== 'ACTIVE' ||
          target.seatIndex === seatIndex ||
          !hasUnreservedHandCard(draft, action.targetSeat)
        ) {
          return { ok: false, error: { code: 'TARGET_INVALID', message: 'Choose an active opponent with available cards' } };
        }
        drawFromHand(draft, seatIndex, action.targetSeat, recorder, at, rng);
        break;
      }
      case 'CHOOSE_MATCH': {
        if (state.phase !== 'AWAITING_MATCH') {
          return { ok: false, error: { code: 'WRONG_PHASE', message: 'There is no match to choose' } };
        }
        if (!state.pending || state.pending.type !== 'MATCH' || !state.pending.options.includes(action.cardId)) {
          return { ok: false, error: { code: 'CARD_NOT_AN_OPTION', message: 'Choose one of the offered matches' } };
        }
        chooseMatch(draft, seatIndex, action.cardId, recorder, at);
        break;
      }
      case 'CHOOSE_DISCARD': {
        if (state.phase !== 'AWAITING_DISCARD') {
          return { ok: false, error: { code: 'WRONG_PHASE', message: 'There is no discard to choose' } };
        }
        if (!state.pending || state.pending.type !== 'DISCARD' || !state.pending.options.includes(action.cardId)) {
          return { ok: false, error: { code: 'CARD_NOT_AN_OPTION', message: 'Choose one of the offered discards' } };
        }
        if (isJoker(action.cardId)) {
          return { ok: false, error: { code: 'ILLEGAL_ACTION', message: 'The Joker cannot be discarded' } };
        }
        chooseDiscard(draft, seatIndex, action.cardId, recorder, at);
        break;
      }
      case 'DECLARE_CLAIM': {
        if (draft.phase !== 'AWAITING_DRAW' && draft.phase !== 'AWAITING_TARGET') {
          return { ok: false, error: { code: 'WRONG_PHASE', message: 'A claim can only be declared before the draw' } };
        }
        if (draft.claim) {
          return { ok: false, error: { code: 'ILLEGAL_ACTION', message: 'A claim has already been declared this turn' } };
        }
        const claimType = action.claimType;
        if (claimType !== 'KEEP' && claimType !== 'DISCARD' && claimType !== 'DISCARD_TARGET') {
          return { ok: false, error: { code: 'ILLEGAL_ACTION', message: 'Unknown claim type' } };
        }
        const claimant = seatAt(draft, seatIndex);
        if (claimant.resources.influence < V2_CLAIM_COST) {
          return { ok: false, error: { code: 'RESOURCE_EXHAUSTED', message: 'Not enough Influence to declare a claim' } };
        }
        let cardId: CardId | null = null;
        if (claimType === 'DISCARD_TARGET') {
          if (!action.cardId) {
            return { ok: false, error: { code: 'ILLEGAL_ACTION', message: 'Name the card you claim to discard' } };
          }
          if (!claimant.hand.includes(action.cardId)) {
            return { ok: false, error: { code: 'CARD_NOT_IN_HAND', message: 'The claimed card is not in your hand' } };
          }
          if (isJoker(action.cardId)) {
            return { ok: false, error: { code: 'ILLEGAL_ACTION', message: 'The Joker cannot be claimed for discard' } };
          }
          cardId = action.cardId;
        }
        claimant.resources.influence -= V2_CLAIM_COST;
        const claim: DeepMutable<V2ActiveClaim> = {
          claimId: `claim-${draft.turnNumber}-${state.version + 1}`,
          playerId: action.playerId,
          type: claimType,
          cardId,
          challengers: [],
          discardStart: draft.discard.length,
          drawnCard: null,
        };
        draft.claim = claim;
        recorder.emit('CLAIM_MADE', 'PUBLIC', null, {
          claimId: claim.claimId,
          seat: seatIndex,
          type: claimType,
          cardId,
          influenceAfter: claimant.resources.influence,
        });
        break;
      }
      case 'PROPOSE_NEGOTIATION': {
        // N-10: the active player may negotiate in the pre-draw social window;
        // there is no blocking AWAITING_NEGOTIATION phase.
        if (draft.phase !== 'AWAITING_DRAW' && draft.phase !== 'AWAITING_TARGET') {
          return { ok: false, error: { code: 'WRONG_PHASE', message: 'A negotiation can only be proposed before the draw' } };
        }
        if (draft.seats[action.targetSeat] === undefined) {
          return { ok: false, error: { code: 'TARGET_INVALID', message: 'Choose an active opponent' } };
        }
        proposeNegotiation(
          draft,
          seatIndex,
          action.targetSeat,
          action.offeredCardId,
          action.requestedCardId,
          recorder,
          at,
        );
        break;
      }
      case 'PLAY_ABILITY': {
        const ability = action.ability;
        const cost = abilityCost(ability);
        const seat = seatAt(draft, seatIndex);
        if (seat.resources.resolve < cost) {
          return { ok: false, error: { code: 'RESOURCE_EXHAUSTED', message: 'Not enough Resolve to play the ability' } };
        }
        const consumed = consumeAbility(draft, seatIndex, ability, recorder, at);
        if (!consumed) {
          return { ok: false, error: { code: 'ILLEGAL_ACTION', message: 'The ability card is not available' } };
        }
        seat.resources.resolve -= cost;

        if (ability === 'ACE') {
          const drawn = draft.drawn;
          if (draft.phase !== 'AWAITING_MATCH' || !drawn || !draft.pending || draft.pending.type !== 'MATCH') {
            return { ok: false, error: { code: 'WRONG_PHASE', message: 'The Ace can only counter a pending match' } };
          }
          draft.phase = 'AWAITING_DISCARD';
          draft.pending = {
            type: 'DISCARD',
            options: [...legalHandDiscards(draft, seatIndex), drawn.cardId],
          };
        } else if (ability === 'JACK') {
          const drawn = draft.drawn;
          if (draft.phase !== 'AWAITING_DISCARD' || !drawn) {
            return { ok: false, error: { code: 'WRONG_PHASE', message: 'The Jack can only retain a drawn card' } };
          }
          seatAt(draft, seatIndex).hand.push(drawn.cardId);
          draft.drawn = null;
          judgeClaim(draft, recorder, at);
          startNextTurn(draft, recorder, at);
        } else if (ability === 'QUEEN') {
          const pending = draft.pending;
          if (draft.phase !== 'AWAITING_DISCARD' || !pending || pending.type !== 'DISCARD') {
            return { ok: false, error: { code: 'WRONG_PHASE', message: 'The Queen can only protect a discard option' } };
          }
          const protectedCard = action.targetCard;
          if (!protectedCard || !pending.options.includes(protectedCard)) {
            return { ok: false, error: { code: 'ILLEGAL_ACTION', message: 'The Queen can protect only an offered discard option' } };
          }
          const remaining = pending.options.filter((cardId) => cardId !== protectedCard);
          if (remaining.length === 0) {
            return { ok: false, error: { code: 'ILLEGAL_ACTION', message: 'The Queen cannot protect the last legal discard' } };
          }
          draft.pending = { type: 'DISCARD', options: remaining };
        } else {
          if (draft.phase !== 'AWAITING_DRAW') {
            return { ok: false, error: { code: 'WRONG_PHASE', message: 'The King can only redirect a deck draw' } };
          }
          if (draft.deck.length === 0) {
            return { ok: false, error: { code: 'DECK_EMPTY', message: 'The King requires a deck card to redirect' } };
          }
          const target = draft.seats[action.targetSeat ?? -1];
          if (
            !target ||
            target.status !== 'ACTIVE' ||
            target.seatIndex === seatIndex ||
            !hasUnreservedHandCard(draft, target.seatIndex)
          ) {
            return { ok: false, error: { code: 'TARGET_INVALID', message: 'The King needs an active opponent with available cards' } };
          }
          drawFromHand(draft, seatIndex, action.targetSeat ?? -1, recorder, at, rng);
        }
        break;
      }
    }

    draft.rngCursor = rng.cursor;
    return commit(state, draft, recorder);
  } catch (error) {
    if (error instanceof Rejection) {
      return { ok: false, error: rejection(error.code, error.message) };
    }
    throw error;
  }
}

/** Draw one card from the event deck using the seeded RNG cursor.
 * Returns the card ID, or null if the event deck is empty.
 * Consumes from the eventDrawIndex and advances the rngCursor deterministically.
 */
function drawEventFromDeck(state: V2Draft): { cardId: CardId | null; eventType: string | null } {
  if (state.eventDrawIndex >= state.eventDeck.length) {
    return { cardId: null, eventType: null };
  }
  const cardId = state.eventDeck[state.eventDrawIndex];
  state.eventDrawIndex += 1;
  // Determine event type from card rank modulo 6:
  //   0 → BOUNTY, 1 → DEBT, 2 → GUARD, 3 → WARD, 4 → COURT, 5 → FATE
  const r = rankOf(cardId as CardId);
  // rankOf returns Rank | null; map to rank index safely
  const rankIdx = r != null ? (RANKS.indexOf(r) as number) : -1;
  const eventMod = rankIdx >= 0 ? rankIdx % 6 : 0;
  const eventTypes: readonly string[] = ['BOUNTY', 'DEBT', 'GUARD', 'WARD', 'COURT', 'FATE'];
  const eventType: string = eventTypes[eventMod] as string;
  return { cardId: cardId as CardId, eventType };
}

/** Apply the effect of a drawn event.
 * Events are: BOUNTY, DEBT, GUARD, WARD, COURT, FATE
 */
function applyEventEffect(
  state: V2Draft,
  eventType: string,
  recorder: Recorder,
): void {
  const activeSeat = state.activeSeat;
  const actor = state.seats[activeSeat];
  if (!actor) return;

  switch (eventType) {
    case 'BOUNTY': {
      // Active player gains +1 Influence (cap 3).
      actor.resources.influence = Math.min(V2_MAX_INFLUENCE, actor.resources.influence + 1);
      recorder.emit('EVENT_APPLIED', 'PUBLIC', activeSeat, {
        event: 'BOUNTY',
        playerSeat: activeSeat,
        influenceGained: 1,
        influenceAfter: actor.resources.influence,
      });
      break;
    }
    case 'DEBT': {
      // Active player loses 1 Influence (floor 0), unless WARD absorbs it.
      const lost = loseInfluence(state, actor, 1);
      recorder.emit('EVENT_APPLIED', 'PUBLIC', activeSeat, {
        event: 'DEBT',
        playerSeat: activeSeat,
        influenceLost: lost,
        influenceAfter: actor.resources.influence,
        ...(lost === 0 ? { immuneToInfluenceLoss: true } : {}),
      });
      break;
    }
    case 'GUARD': {
      // The active player's highest legal hand card is protected from this
      // turn's forced discard. The marker clears when their turn ends.
      state.eventGuardSeat = activeSeat;
      state.eventExpireRound = state.turnNumber; // expires at end of turn
      recorder.emit('EVENT_APPLIED', 'PUBLIC', activeSeat, {
        event: 'GUARD',
        playerSeat: activeSeat,
        guardExclude: true,
        duration: 'until end of turn',
      });
      break;
    }
    case 'WARD': {
      // The active player is immune to Influence loss until their next turn
      // begins. `startNextTurn` clears the marker at that boundary.
      state.eventWardSeat = activeSeat;
      state.eventWardTurn = state.turnNumber;
      state.eventExpireRound = state.turnNumber + 1;
      recorder.emit('EVENT_APPLIED', 'PUBLIC', activeSeat, {
        event: 'WARD',
        playerSeat: activeSeat,
        immuneToInfluenceLoss: true,
        duration: 'until start of next turn',
      });
      break;
    }
    case 'COURT': {
      // The active player's next ACTIVE neighbour loses 1 Influence (floor 0).
      // The choice is deterministic: no hidden information is consulted.
      let targetSeat: number | null = null;
      let next = activeSeat;
      do {
        next = (next + 1) % 8;
        if (state.seats[next]?.status === 'ACTIVE') {
          targetSeat = next;
          break;
        }
      } while (next !== activeSeat);

      if (targetSeat !== null) {
        const target = state.seats[targetSeat];
        if (target) {
          const lost = loseInfluence(state, target, 1);
          recorder.emit('EVENT_APPLIED', 'PUBLIC', activeSeat, {
            event: 'COURT',
            playerSeat: activeSeat,
            targetSeat,
            influenceLost: lost,
            targetInfluenceAfter: target.resources.influence,
            ...(lost === 0 ? { immuneToInfluenceLoss: true } : {}),
          });
        }
      }
      break;
    }
    case 'FATE': {
      // The next ACTIVE seat after this one is skipped at the turn boundary.
      const skipped = nextActive(state, activeSeat);
      state.eventSkipSeat = skipped === -1 ? null : skipped;
      state.eventExpireRound = state.turnNumber;
      recorder.emit('EVENT_APPLIED', 'PUBLIC', activeSeat, {
        event: 'FATE',
        playerSeat: activeSeat,
        skipNextSeat: true,
        duration: 'next turn boundary only',
      });
      break;
    }
  }
}

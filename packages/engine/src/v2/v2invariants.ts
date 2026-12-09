/**
 * v2 ruleset invariant checks (server-bug detector) for the approved v2.2
 * gameplay baseline. Mirrors the v1 invariant philosophy: a violation is a
 * server bug, never a player error.
 */

import { SEAT_COUNT } from '../deal.js';
import { ALL_CARDS, findMatchingCards, isJoker, JOKER_ID } from '../cards.js';
import type { CardId } from '../cards.js';
import type { V2GameState } from './v2types.js';

export class V2InvariantError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'V2InvariantError';
  }
}

function fail(message: string): never {
  throw new V2InvariantError(message);
}

function allCardLocations(state: V2GameState): Map<CardId, string> {
  const locations = new Map<CardId, string>();

  const place = (cardId: CardId, location: string): void => {
    if (locations.has(cardId)) {
      fail(`Card ${cardId} is in two zones: ${locations.get(cardId) ?? ''} and ${location}`);
    }
    locations.set(cardId, location);
  };

  for (const cardId of state.deck) place(cardId, 'DECK');
  for (const seat of state.seats) {
    for (const cardId of seat.hand) place(cardId, `HAND:${seat.seatIndex}`);
  }
  for (const entry of state.discard) {
    place(entry.cardId, `DISCARD:${entry.fromSeat}`);
    if (isJoker(entry.cardId)) fail('The Joker is in the discard pile');
  }
  if (state.drawn) place(state.drawn.cardId, 'LIMBO');

  return locations;
}

/** Server-bug detector for the v2 ruleset. */
export function assertV2Invariants(state: V2GameState): void {
  if (state.seats.length !== SEAT_COUNT) fail('The v2 seat ring must contain exactly 8 slots');

  const locations = allCardLocations(state);
  if (locations.size !== ALL_CARDS.length) {
    fail(`Expected ${ALL_CARDS.length} cards in play, found ${locations.size}`);
  }
  for (const card of ALL_CARDS) {
    if (!locations.has(card.id)) fail(`Card ${card.id} is missing from every zone`);
  }

  const occupied = state.seats.filter((seat) => seat.status !== 'EMPTY');
  const active = occupied.filter((seat) => seat.status === 'ACTIVE');

  for (const seat of state.seats) {
    if (seat.status === 'EMPTY') {
      if (seat.hand.length !== 0 || seat.playerId !== null) fail(`Empty seat ${seat.seatIndex} is not empty`);
      continue;
    }
    if (seat.playerId === null) fail(`Occupied seat ${seat.seatIndex} has no player`);
    if (seat.status === 'ACTIVE') {
      if (seat.hand.length < 1) fail(`Active seat ${seat.seatIndex} has no cards`);
      if (seat.hand.length > 6) fail(`Active seat ${seat.seatIndex} has more than 6 cards`);
      if (seat.resources.resolve < 0 || seat.resources.resolve > 2) fail(`Seat ${seat.seatIndex} has an invalid Resolve value`);
      if (seat.resources.influence < 0 || seat.resources.influence > 3) fail(`Seat ${seat.seatIndex} has an invalid Influence value`);
    } else if (seat.hand.length !== 0) {
      fail(`Non-active seat ${seat.seatIndex} still has cards`);
    }
  }

  const jokerSeat = occupied.find((seat) => seat.hand.includes(JOKER_ID))?.seatIndex ?? null;
  const jokerInDeck = state.deck.includes(JOKER_ID);
  const jokerInLimbo = state.drawn?.cardId === JOKER_ID;
  const expectedHolder = jokerSeat;
  if (state.jokerHolderSeat !== expectedHolder && !(state.jokerHolderSeat === null && (jokerInDeck || jokerInLimbo))) {
    fail(`jokerHolderSeat ${state.jokerHolderSeat} does not match custody ${expectedHolder}`);
  }

  let custodySeat: number | null = null;
  for (let index = 0; index < state.jokerCustody.length; index += 1) {
    const entry = state.jokerCustody[index];
    if (!entry) fail('Missing Joker custody entry');
    if (entry.seq !== index + 1) fail('Joker custody history is not sequential');
    if (entry.fromSeat !== custodySeat) fail('Joker custody history is not continuous');
    if (entry.fromSeat === entry.toSeat) fail('Joker custody history contains a no-op transition');
    if (entry.turnNumber < 1) fail('Joker custody history has an invalid turn number');
    for (const seatIndex of [entry.fromSeat, entry.toSeat]) {
      if (seatIndex === null) continue;
      const seat = state.seats[seatIndex];
      if (!seat || seat.status === 'EMPTY') fail('Joker custody history names an invalid seat');
    }
    custodySeat = entry.toSeat;
  }
  if (custodySeat !== state.jokerHolderSeat) {
    fail(`Joker custody history ends at ${custodySeat}, not the current holder ${state.jokerHolderSeat}`);
  }

  if (state.phase === 'AWAITING_DRAW') {
    if (state.deck.length === 0) fail('AWAITING_DRAW with an empty deck');
    if (state.source !== 'DECK') fail('AWAITING_DRAW must use the deck');
    if (!active.some((seat) => seat.seatIndex === state.activeSeat)) fail('Active seat is not active');
  }
  if (state.phase === 'AWAITING_TARGET') {
    if (state.deck.length !== 0) fail('AWAITING_TARGET with a non-empty deck');
    if (state.source !== 'HAND') fail('AWAITING_TARGET must use hands');
    if (!active.some((seat) => seat.seatIndex === state.activeSeat)) fail('Active seat is not active');
  }
  if (state.phase === 'AWAITING_MATCH') {
    if (!state.drawn) fail('AWAITING_MATCH without a drawn card');
    if (!state.pending || state.pending.type !== 'MATCH') fail('AWAITING_MATCH without MATCH pending');
    if (state.pending.options.length < 1) fail('AWAITING_MATCH needs at least one match');
    const hand = state.seats[state.activeSeat]?.hand ?? [];
    for (const option of state.pending.options) {
      if (!hand.includes(option)) fail(`Match option ${option} is not in the active hand`);
      if (!findMatchingCards(hand, state.drawn.cardId).includes(option)) {
        fail(`Match option ${option} does not match ${state.drawn.cardId}`);
      }
    }
  }
  if (state.phase === 'AWAITING_DISCARD') {
    if (!state.pending || state.pending.type !== 'DISCARD') fail('AWAITING_DISCARD without DISCARD pending');
    if (state.pending.options.length === 0) fail('AWAITING_DISCARD has no legal discards');
    const hand = state.seats[state.activeSeat]?.hand ?? [];
    for (const option of state.pending.options) {
      if (isJoker(option)) fail('The Joker is offered as a discard');
      if (!hand.includes(option) && state.drawn?.cardId !== option) {
        fail(`Discard option ${option} is in no legal zone`);
      }
    }
  }
  if (state.phase !== 'AWAITING_DISCARD' && state.pending?.type === 'DISCARD') {
    fail('A DISCARD pending choice exists outside AWAITING_DISCARD');
  }
  if (state.phase !== 'AWAITING_MATCH' && state.pending?.type === 'MATCH') {
    fail('A MATCH pending choice exists outside AWAITING_MATCH');
  }

  if (state.claim) {
    const claim = state.claim;
    const claimant = state.seats.find((seat) => seat.playerId === claim.playerId);
    if (!claimant) fail('Claim has no claimant');
    if (claimant.status !== 'ACTIVE') fail('Claimant is not active');
    if (claimant.seatIndex !== state.activeSeat) fail('Claim is not held by the active seat');
    if (claim.discardStart < 0 || claim.discardStart > state.discard.length) {
      fail('Claim discard boundary is invalid');
    }
    if (claim.drawnCard !== null && !ALL_CARDS.some((card) => card.id === claim.drawnCard)) {
      fail('Claim records an unknown drawn card');
    }
    if (claim.type === 'DISCARD_TARGET') {
      const claimedCard = claim.cardId;
      if (claimedCard === null) fail('DISCARD_TARGET claim has no card');
      if (isJoker(claimedCard)) fail('DISCARD_TARGET claim names the Joker');
      const inHand = claimant.hand.includes(claimedCard);
      const discarded = state.discard
        .slice(claim.discardStart)
        .some((entry) => entry.cardId === claimedCard && entry.fromSeat === claimant.seatIndex);
      if (!inHand && !discarded) fail('DISCARD_TARGET card is in no legal zone');
    } else if (claim.cardId !== null) {
      fail('Only DISCARD_TARGET claims name a card');
    }
    if ((state.phase === 'AWAITING_DRAW' || state.phase === 'AWAITING_TARGET') && claim.drawnCard !== null) {
      fail('Claim has a drawn card before the draw');
    }
    if ((state.phase === 'AWAITING_MATCH' || state.phase === 'AWAITING_DISCARD') && claim.drawnCard === null) {
      fail('Claim has no drawn card during resolution');
    }
    const seen = new Set<number>();
    for (const seatIndex of claim.challengers) {
      if (seatIndex === claimant.seatIndex) fail('Claimant challenged their own claim');
      if (seen.has(seatIndex)) fail('Duplicate challenger');
      seen.add(seatIndex);
      const challenger = state.seats[seatIndex];
      if (!challenger || challenger.status !== 'ACTIVE') fail('Challenger is not active');
    }
  }

  const proposalIds = new Set<string>();
  const proposalTurns = new Set<string>();
  const openPairs = new Set<string>();
  const reservedCards = new Set<CardId>();
  const negotiationStatuses = new Set([
    'PENDING',
    'CONSENTED',
    'ACCEPTED',
    'DECLINED',
    'EXPIRED',
    'CANCELLED',
  ]);
  for (const negotiation of state.negotiations) {
    if (proposalIds.has(negotiation.proposalId)) fail('Duplicate negotiation proposal id');
    proposalIds.add(negotiation.proposalId);
    if (!Number.isInteger(negotiation.fromSeat) || !Number.isInteger(negotiation.toSeat)) {
      fail('Negotiation names a non-integer seat');
    }
    if (negotiation.fromSeat === negotiation.toSeat) fail('A negotiation cannot target its proposer');
    const from = state.seats[negotiation.fromSeat];
    const to = state.seats[negotiation.toSeat];
    if (!from || !to || from.status === 'EMPTY' || to.status === 'EMPTY') {
      fail('Negotiation names an invalid seat');
    }
    if (!negotiationStatuses.has(negotiation.status)) fail('Negotiation has an unknown status');
    if (!ALL_CARDS.some((card) => card.id === negotiation.offeredCard)) fail('Negotiation offers an unknown card');
    if (!ALL_CARDS.some((card) => card.id === negotiation.requestedCard)) fail('Negotiation requests an unknown card');
    if (isJoker(negotiation.offeredCard) || isJoker(negotiation.requestedCard)) {
      fail('A negotiation names the Joker');
    }
    if (negotiation.turnNumber < 1) fail('Negotiation has an invalid turn number');
    const turnKey = `${negotiation.fromSeat}:${negotiation.turnNumber}`;
    if (proposalTurns.has(turnKey)) fail('A seat made more than one proposal in the same turn');
    proposalTurns.add(turnKey);

    const isOpen = negotiation.status === 'PENDING' || negotiation.status === 'CONSENTED';
    if (
      isOpen &&
      (state.phase === 'GAME_OVER' || state.phase.startsWith('SHOWDOWN'))
    ) {
      fail('An open negotiation survived into a terminal phase');
    }
    if (!isOpen) continue;
    if (from.status !== 'ACTIVE') fail('Negotiation proposer is not active');
    if (to.status !== 'ACTIVE') fail('Negotiation target is not active');
    if (!from.hand.includes(negotiation.offeredCard)) fail('Offered negotiation card is not in the proposer hand');
    if (!to.hand.includes(negotiation.requestedCard)) fail('Requested negotiation card is not in the target hand');
    if (reservedCards.has(negotiation.offeredCard) || reservedCards.has(negotiation.requestedCard)) {
      fail('A card is reserved by more than one negotiation');
    }
    reservedCards.add(negotiation.offeredCard);
    reservedCards.add(negotiation.requestedCard);
    const pairKey = negotiation.fromSeat < negotiation.toSeat
      ? `${negotiation.fromSeat}-${negotiation.toSeat}`
      : `${negotiation.toSeat}-${negotiation.fromSeat}`;
    if (openPairs.has(pairKey)) fail('A player pair has more than one open proposal');
    openPairs.add(pairKey);
  }
  if (state.pending?.type === 'NEGOTIATION') {
    fail('Negotiation must not occupy the single pending slot');
  }
  if (state.pending && (state.pending.type === 'MATCH' || state.pending.type === 'DISCARD')) {
    for (const option of state.pending.options) {
      if (reservedCards.has(option)) fail('A reserved card is offered as a pending option');
    }
  }

  if (state.phase.startsWith('SHOWDOWN')) {
    if (!state.showdown) fail('A Final Showdown phase requires showdown state');
    const contenders = state.showdown.contenders;
    if (contenders.length !== 2) fail('A Final Showdown requires exactly two contenders');
    const contenderSet = new Set(contenders);
    for (const seatIndex of contenders) {
      const seat = state.seats[seatIndex];
      if (!seat || seat.status !== 'ACTIVE') fail('A Final Showdown contender must be active');
    }
    if (state.jokerHolderSeat !== null && !contenderSet.has(state.jokerHolderSeat)) {
      fail('The Joker holder must be a Final Showdown contender');
    }
    for (const [seatKey, cardId] of Object.entries(state.showdown.secretChoices)) {
      const seatIndex = Number(seatKey);
      const seat = state.seats[seatIndex];
      if (!seat) fail('A Final Showdown secret choice names an invalid seat');
      if (isJoker(cardId)) {
        if (state.jokerHolderSeat !== seatIndex) fail('Only the Joker holder may select the Joker');
      } else if (!seat.hand.includes(cardId)) {
        fail('A Final Showdown secret choice is not in the contender hand');
      }
    }
  }

  if (state.phase === 'GAME_OVER') {
    if (state.endReason === 'LAST_WITH_JOKER') {
      if (state.winnerSeat === null) fail('Winner is missing');
      if (active.length !== 1) fail('A decisive game over must leave one active seat');
      const winner = state.seats[state.winnerSeat];
      if (!winner || winner.status !== 'ACTIVE') fail('Winner is not the active seat');
      if (!winner.hand.includes(JOKER_ID)) fail('Winner does not hold the Joker');
    }
    if (state.endReason === 'SHOWDOWN') {
      if (state.winnerSeat === null) fail('A showdown must name a winner');
    }
    // A zero-active draw is the normal case. A Final Showdown tie (owner-approved
    // D-6/S-1) ends as `DRAW` while both contenders keep their cards (S-6), so the
    // zero-active rule does not apply once a showdown has been recorded.
    if (state.endReason === 'DRAW' && state.showdown === null && active.length !== 0) {
      fail('A draw must leave zero active seats');
    }
    if (state.endReason === 'ABANDONED' && state.winnerSeat !== null) fail('An abandoned table has no winner');
  } else if (state.winnerSeat !== null || state.endReason !== null) {
    fail('A live game cannot have a result');
  }

  if (state.phase !== 'GAME_OVER' && active.length < 1) fail('A live game must have an active player');
  if (state.jokerHolderSeat !== null) {
    const holder = state.seats[state.jokerHolderSeat];
    if (!holder || holder.status !== 'ACTIVE') fail('Joker holder is not active');
  }
}

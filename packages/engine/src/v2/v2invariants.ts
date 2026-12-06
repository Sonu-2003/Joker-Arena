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
    if (state.endReason === 'DRAW' && active.length !== 0) fail('A draw must leave zero active seats');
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

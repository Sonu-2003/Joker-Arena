import { ALL_CARDS, findMatchingCards, isJoker, JOKER_ID } from './cards.js';
import type { CardId } from './cards.js';
import type { GameState } from './types.js';

export class InvariantError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvariantError';
  }
}

function fail(message: string): never {
  throw new InvariantError(message);
}

function allCardLocations(state: GameState): Map<CardId, string> {
  const locations = new Map<CardId, string>();

  const place = (cardId: CardId, location: string): void => {
    if (locations.has(cardId)) {
      fail(`Card ${cardId} is in two zones: ${locations.get(cardId)} and ${location}`);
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

/**
 * Server-bug detector. A violation is never a player error: it means a reducer
 * branch moved a card twice, leaked the Joker, or ended the game incorrectly.
 */
export function assertInvariants(state: GameState): void {
  if (state.seats.length !== 8) fail('The seat ring must contain exactly 8 slots');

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
    if (state.pending.options.length < 2) fail('AWAITING_MATCH needs at least two matches');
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

  if (state.phase === 'GAME_OVER') {
    if (state.endReason === 'LAST_WITH_JOKER') {
      if (state.winnerSeat === null) fail('Winner is missing');
      if (active.length !== 1) fail('A decisive game over must leave one active seat');
      if (active[0]?.seatIndex !== state.winnerSeat) fail('Winner is not the active seat');
      if (!active[0]?.hand.includes(JOKER_ID)) fail('Winner does not hold the Joker');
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

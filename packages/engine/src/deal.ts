import { createDeck, JOKER_ID, type CardId } from './cards.js';
import { pick, SeededRng, shuffleInPlace } from './rng.js';
import type { GameConfig, NewPlayer, Seat } from './types.js';

export const SEAT_COUNT = 8;
export const HAND_SIZE = 5;

export function isOccupied(seat: Seat): boolean {
  return seat.status !== 'EMPTY';
}

export function activeSeats(seats: readonly Seat[]): Seat[] {
  return seats.filter((seat) => seat.status === 'ACTIVE');
}

/** Next seat clockwise, wrapping 7 → 0. `exclusive` skips the starting seat. */
export function nextSeatIndex(from: number, predicate: (seat: Seat) => boolean, seats: readonly Seat[]): number {
  for (let step = 1; step < SEAT_COUNT; step += 1) {
    const index = (from + step) % SEAT_COUNT;
    const seat = seats[index];
    if (seat && predicate(seat)) return index;
  }
  return -1;
}

export function createSeats(players: readonly NewPlayer[]): Seat[] {
  const seats: Seat[] = Array.from({ length: SEAT_COUNT }, (_, seatIndex) => ({
    seatIndex,
    playerId: null,
    name: '',
    avatarSeed: '',
    status: 'EMPTY',
    hand: [],
    eliminatedAt: null,
    eliminationReason: null,
  }));

  const usedIds = new Set<string>();
  const usedSeats = new Set<number>();
  const explicitSeats = players.some((player) => player.seatIndex !== undefined);

  for (const player of players) {
    if (!player.id || usedIds.has(player.id)) throw new Error('Player IDs must be unique and non-empty');
    if (!player.name.trim()) throw new Error('Player names must be non-empty');
    usedIds.add(player.id);

    let seatIndex = player.seatIndex;
    if (seatIndex === undefined) {
      if (explicitSeats) throw new Error('Provide either a seat for every player or for none');
      seatIndex = usedSeats.size;
    }
    if (!Number.isInteger(seatIndex) || seatIndex < 0 || seatIndex >= SEAT_COUNT) {
      throw new Error(`Seat index out of range: ${seatIndex}`);
    }
    if (usedSeats.has(seatIndex)) throw new Error(`Duplicate seat: ${seatIndex}`);
    usedSeats.add(seatIndex);

    const seat = seats[seatIndex];
    if (!seat) throw new Error(`Missing seat ${seatIndex}`);
    seats[seatIndex] = {
      ...seat,
      playerId: player.id,
      name: player.name.trim(),
      avatarSeed: player.avatarSeed ?? player.id,
      status: 'ACTIVE',
    };
  }

  return seats;
}

export interface DealResult {
  readonly deck: CardId[];
  readonly seats: Seat[];
  readonly dealerSeat: number;
  readonly firstSeat: number;
  readonly jokerHolderSeat: number;
}

/**
 * Shuffle, deal round-robin clockwise from the dealer, then guarantee that the
 * Joker starts in a hand when seeding is enabled.
 */
export function dealGame(
  seatsInput: readonly Seat[],
  config: GameConfig,
  rng: SeededRng,
): DealResult {
  const seats = seatsInput.map((seat) => ({
    ...seat,
    hand: [...seat.hand],
    status: seat.status === 'EMPTY' ? ('EMPTY' as const) : ('ACTIVE' as const),
    eliminatedAt: null,
    eliminationReason: null,
  }));

  const occupied = seats.filter(isOccupied);
  if (occupied.length < config.minPlayers || occupied.length > config.maxPlayers) {
    throw new Error(`Expected ${config.minPlayers}-${config.maxPlayers} players`);
  }

  const deck = shuffleInPlace(createDeck(), rng);
  const dealerSeat = pick(occupied, rng).seatIndex;

  const dealOrder: number[] = [];
  for (let step = 1; step <= SEAT_COUNT; step += 1) {
    const index = (dealerSeat + step) % SEAT_COUNT;
    const seat = seats[index];
    if (seat && isOccupied(seat)) dealOrder.push(index);
  }

  for (let round = 0; round < HAND_SIZE; round += 1) {
    for (const index of dealOrder) {
      const seat = seats[index];
      const card = deck.pop();
      if (!seat || card === undefined) throw new Error('Deal ran out of cards');
      seat.hand.push(card);
    }
  }

  let jokerHolderSeat = seats.find((seat) => seat.hand.includes(JOKER_ID))?.seatIndex ?? -1;

  if (config.jokerSeeding && jokerHolderSeat === -1) {
    const jokerIndex = deck.indexOf(JOKER_ID);
    if (jokerIndex === -1) throw new Error('The Joker is missing from the deck');
    const joker = deck.splice(jokerIndex, 1)[0];
    if (joker === undefined) throw new Error('The Joker could not be removed from the deck');

    const holder = pick(occupied, rng);
    const handIndex = rng.nextInt(holder.hand.length);
    const swapped = holder.hand[handIndex];
    if (swapped === undefined) throw new Error('Joker seeding hand index out of bounds');
    holder.hand[handIndex] = joker;
    deck.push(swapped);
    shuffleInPlace(deck, rng);
    jokerHolderSeat = holder.seatIndex;
  }

  if (config.jokerSeeding && jokerHolderSeat === -1) {
    throw new Error('Joker seeding failed to place the Joker in a hand');
  }

  const firstSeat = nextSeatIndex(dealerSeat, isOccupied, seats);
  if (firstSeat === -1) throw new Error('No first player found');

  return {
    deck,
    seats,
    dealerSeat,
    firstSeat,
    jokerHolderSeat,
  };
}

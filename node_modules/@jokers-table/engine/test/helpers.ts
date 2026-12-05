import {
  ALL_CARDS,
  assertInvariants,
  commitSeed,
  createGame,
  normalizeSeed,
  reduce,
  SeededRng,
  toHex,
} from '../src/index.js';
import type {
  CardId,
  CreateGameInput,
  DiscardEntry,
  DrawnCard,
  EndReason,
  GameAction,
  GameConfig,
  GameState,
  PendingChoice,
  Phase,
  ReduceResult,
  Seat,
  SeatStatus,
} from '../src/index.js';

export type ActionIntent =
  | { type: 'DRAW_FROM_DECK' }
  | { type: 'DRAW_FROM_HAND'; targetSeat: number }
  | { type: 'CHOOSE_MATCH'; cardId: CardId }
  | { type: 'CHOOSE_DISCARD'; cardId: CardId }
  | { type: 'FORFEIT' };

export const PLAYERS = [
  { id: 'p0', name: 'Mara' },
  { id: 'p1', name: 'Cass' },
  { id: 'p2', name: 'Theo' },
  { id: 'p3', name: 'Iris' },
  { id: 'p4', name: 'Rook' },
  { id: 'p5', name: 'Vale' },
  { id: 'p6', name: 'Nyx' },
  { id: 'p7', name: 'Sable' },
] as const;

export function startGame(
  playerCount = 3,
  seed = 'test-seed-0',
  config: Partial<GameConfig> = {},
): GameState {
  const result = createGame({
    players: PLAYERS.slice(0, playerCount),
    seed,
    tableId: 'test-table',
    now: 1_000,
    config,
  } satisfies CreateGameInput);
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
  return result.state;
}

export function attempt(
  state: GameState,
  playerId: string,
  intent: ActionIntent,
  now = 1_000,
): ReduceResult {
  const action = {
    ...intent,
    playerId,
    expectedVersion: state.version,
  } as GameAction;
  return reduce(state, action, { now });
}

export function act(state: GameState, playerId: string, intent: ActionIntent, now = 1_000): GameState {
  const result = attempt(state, playerId, intent, now);
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
  return result.state;
}

export function playerOf(state: GameState, seatIndex: number): string {
  const playerId = state.seats[seatIndex]?.playerId;
  if (!playerId) throw new Error(`No player at seat ${seatIndex}`);
  return playerId;
}

export function activePlayer(state: GameState): string {
  return playerOf(state, state.activeSeat);
}

export interface BuildStateOptions {
  readonly players?: number;
  readonly occupied?: readonly number[];
  readonly activeSeat: number;
  readonly hands: Readonly<Record<number, readonly CardId[]>>;
  readonly eliminated?: readonly number[];
  readonly eliminatedReasons?: Readonly<Record<number, 'ZERO_CARDS' | 'JOKER_TAKEN' | 'FORFEIT'>>;
  readonly discard?: readonly DiscardEntry[];
  readonly discardCards?: readonly CardId[];
  readonly drawn?: DrawnCard | null;
  readonly pending?: PendingChoice | null;
  readonly phase: Phase;
  readonly source?: 'DECK' | 'HAND';
  readonly deck?: readonly CardId[];
  /** Cards in draw order; drawOrder[0] is the next card off the deck. */
  readonly drawOrder?: readonly CardId[];
  /** Move every unused card to the public discard, leaving an empty deck. */
  readonly discardRemainder?: boolean;
  readonly jokerHolderSeat?: number | null;
  readonly seed?: string;
  readonly rngCursor?: number;
  readonly dealerSeat?: number;
  readonly firstSeat?: number;
  readonly round?: number;
  readonly turnNumber?: number;
  readonly version?: number;
  readonly eventSeq?: number;
  readonly winnerSeat?: number | null;
  readonly endReason?: EndReason | null;
  readonly config?: Partial<GameConfig>;
  readonly now?: number;
}

/**
 * Builds a fully valid table for a focused rule test. All 53 cards are
 * distributed across hands, deck, discard, and limbo; invariants run at the end.
 */
export function buildState(options: BuildStateOptions): GameState {
  const playerCount = options.players ?? 3;
  const occupied = options.occupied ?? Array.from({ length: playerCount }, (_, index) => index);
  const eliminated = new Set(options.eliminated ?? []);
  const used = new Set<CardId>();

  const seats: Seat[] = Array.from({ length: 8 }, (_, seatIndex) => {
    const isOccupied = occupied.includes(seatIndex);
    if (!isOccupied) {
      return {
        seatIndex,
        playerId: null,
        name: '',
        avatarSeed: '',
        status: 'EMPTY' as SeatStatus,
        hand: [],
        eliminatedAt: null,
        eliminationReason: null,
      };
    }
    const status: SeatStatus = eliminated.has(seatIndex) ? 'ELIMINATED' : 'ACTIVE';
    const hand = status === 'ACTIVE' ? [...(options.hands[seatIndex] ?? [])] : [];
    for (const cardId of hand) {
      if (used.has(cardId)) throw new Error(`Duplicate card in hands: ${cardId}`);
      used.add(cardId);
    }
    return {
      seatIndex,
      playerId: `p${seatIndex}`,
      name: `Player ${seatIndex}`,
      avatarSeed: `avatar-${seatIndex}`,
      status,
      hand,
      eliminatedAt: status === 'ELIMINATED' ? 1 : null,
      eliminationReason: status === 'ELIMINATED' ? (options.eliminatedReasons?.[seatIndex] ?? 'ZERO_CARDS') : null,
    };
  });

  const discard: DiscardEntry[] = [...(options.discard ?? [])];
  for (const cardId of options.discardCards ?? []) {
    discard.push({ cardId, fromSeat: 0, reason: 'NO_MATCH', at: 1, pairId: null });
  }
  for (const entry of discard) {
    if (used.has(entry.cardId)) throw new Error(`Duplicate card in discard: ${entry.cardId}`);
    used.add(entry.cardId);
  }

  if (options.drawn) {
    if (used.has(options.drawn.cardId)) throw new Error(`Drawn card already in play: ${options.drawn.cardId}`);
    used.add(options.drawn.cardId);
  }

  const remaining = ALL_CARDS.map((card) => card.id).filter((cardId) => !used.has(cardId));

  if (options.discardRemainder) {
    if (options.deck !== undefined) {
      throw new Error('discardRemainder cannot be combined with an explicit deck');
    }
    const top = new Set(options.drawOrder ?? []);
    const toDiscard = remaining.filter((cardId) => !top.has(cardId));
    if (toDiscard.includes('JOKER')) {
      throw new Error('The Joker cannot be moved to the discard; put it in a hand');
    }
    for (const cardId of toDiscard) {
      discard.push({ cardId, fromSeat: 0, reason: 'NO_MATCH', at: 1, pairId: null });
    }
    remaining.splice(
      0,
      remaining.length,
      ...remaining.filter((cardId) => top.has(cardId)),
    );
  }

  let deck: CardId[];
  if (options.deck !== undefined) {
    if (options.drawOrder !== undefined) throw new Error('Pass deck or drawOrder, not both');
    deck = [...options.deck];
    const deckSet = new Set(deck);
    const leftovers = remaining.filter((cardId) => !deckSet.has(cardId));
    if (leftovers.length > 0) throw new Error(`Deck is missing ${leftovers.length} cards`);
    if (deck.length !== remaining.length) throw new Error('Deck contains duplicates or foreign cards');
  } else if (options.drawOrder !== undefined) {
    const top = [...options.drawOrder];
    for (const cardId of top) {
      if (!remaining.includes(cardId)) throw new Error(`Draw-order card is already in play: ${cardId}`);
    }
    const rest = remaining.filter((cardId) => !top.includes(cardId));
    deck = [...rest, ...top.reverse()];
  } else {
    deck = remaining;
  }

  const seedBytes = normalizeSeed(options.seed ?? 'test-seed');
  const seed = toHex(seedBytes);
  const phase = options.phase;
  const source =
    options.source ?? (phase === 'AWAITING_TARGET' ? 'HAND' : phase === 'AWAITING_DRAW' ? 'DECK' : deck.length > 0 ? 'DECK' : 'HAND');
  const jokerHolderSeat =
    options.jokerHolderSeat !== undefined
      ? options.jokerHolderSeat
      : (seats.find((seat) => seat.hand.includes('JOKER'))?.seatIndex ?? null);

  const endReason = options.endReason ?? null;
  const state: GameState = {
    schemaVersion: 1,
    tableId: 'test-table',
    status: phase === 'GAME_OVER' ? (endReason === 'ABANDONED' ? 'ABANDONED' : 'FINISHED') : 'PLAYING',
    config: {
      minPlayers: 3,
      maxPlayers: 8,
      turnSeconds: 45,
      jokerSeeding: true,
      ...options.config,
    },
    seats,
    dealerSeat: options.dealerSeat ?? 2,
    firstSeat: options.firstSeat ?? 0,
    activeSeat: options.activeSeat,
    round: options.round ?? 1,
    turnNumber: options.turnNumber ?? 1,
    phase,
    source,
    deck,
    discard,
    jokerHolderSeat,
    drawn: options.drawn ?? null,
    pending: options.pending ?? null,
    deadlineAt: (options.now ?? 1_000) + 48_000,
    version: options.version ?? 0,
    eventSeq: options.eventSeq ?? 0,
    seed,
    seedCommit: commitSeed(seedBytes),
    rngCursor: options.rngCursor ?? 0,
    winnerSeat: options.winnerSeat ?? null,
    endReason,
    createdAt: 1_000,
  };

  assertInvariants(state);
  return state;
}

/** Finds a seed whose first RNG call picks `wanted` from a range. */
export function seedPicking(wanted: number, maxExclusive: number, cursor = 0): string {
  for (let i = 0; i < 10_000; i += 1) {
    const seed = normalizeSeed(`pick-${wanted}-${maxExclusive}-${i}`);
    const rng = new SeededRng(seed, cursor);
    if (rng.nextInt(maxExclusive) === wanted) return toHex(seed);
  }
  throw new Error('No seed found');
}

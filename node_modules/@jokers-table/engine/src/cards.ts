/**
 * The single 53-card catalogue. Card IDs are the ASCII identities from the
 * specification: "<RANK><SUIT>" plus "JOKER". Suits are display-only; rules
 * compare rank equality only.
 */

export const SUITS = ['C', 'D', 'H', 'S'] as const;
export type Suit = (typeof SUITS)[number];

export const RANKS = [
  'A',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
] as const;
export type Rank = (typeof RANKS)[number];

export type CardId = string;

export interface StandardCard {
  readonly id: CardId;
  readonly rank: Rank;
  readonly suit: Suit;
  readonly isJoker: false;
  readonly label: string;
  readonly shortLabel: string;
}

export interface JokerCard {
  readonly id: 'JOKER';
  readonly rank: null;
  readonly suit: null;
  readonly isJoker: true;
  readonly label: string;
  readonly shortLabel: string;
}

export type Card = StandardCard | JokerCard;

export const SUIT_SYMBOL: Record<Suit, string> = {
  C: '♣',
  D: '♦',
  H: '♥',
  S: '♠',
};

export const SUIT_NAME: Record<Suit, string> = {
  C: 'clubs',
  D: 'diamonds',
  H: 'hearts',
  S: 'spades',
};

export const RANK_NAME: Record<Rank, string> = {
  A: 'ace',
  '2': 'two',
  '3': 'three',
  '4': 'four',
  '5': 'five',
  '6': 'six',
  '7': 'seven',
  '8': 'eight',
  '9': 'nine',
  '10': 'ten',
  J: 'jack',
  Q: 'queen',
  K: 'king',
};

export const JOKER_ID = 'JOKER';

function makeStandardCard(rank: Rank, suit: Suit): StandardCard {
  return Object.freeze({
    id: `${rank}${suit}`,
    rank,
    suit,
    isJoker: false,
    label: `${RANK_NAME[rank]} of ${SUIT_NAME[suit]}`,
    shortLabel: `${rank}${SUIT_SYMBOL[suit]}`,
  });
}

export const JOKER: JokerCard = Object.freeze({
  id: JOKER_ID,
  rank: null,
  suit: null,
  isJoker: true,
  label: 'The Joker',
  shortLabel: '★',
});

export const STANDARD_CARDS: readonly StandardCard[] = Object.freeze(
  SUITS.flatMap((suit) => RANKS.map((rank) => makeStandardCard(rank, suit))),
);

export const ALL_CARDS: readonly Card[] = Object.freeze([...STANDARD_CARDS, JOKER]);

const CARD_BY_ID = new Map<CardId, Card>(ALL_CARDS.map((card) => [card.id, card]));

export function cardById(id: CardId): Card {
  const card = CARD_BY_ID.get(id);
  if (!card) throw new Error(`Unknown card: ${id}`);
  return card;
}

export function isCardId(id: unknown): id is CardId {
  return typeof id === 'string' && CARD_BY_ID.has(id);
}

export function isJoker(id: CardId): boolean {
  return id === JOKER_ID;
}

export function rankOf(id: CardId): Rank | null {
  return cardById(id).rank;
}

export function suitOf(id: CardId): Suit | null {
  return cardById(id).suit;
}

/** Rank-only equality. The Joker never matches a normal card, or itself for play. */
export function cardsMatch(a: CardId, b: CardId): boolean {
  if (isJoker(a) || isJoker(b)) return false;
  return rankOf(a) === rankOf(b);
}

/** Cards in `hand` that match the rank of `drawn`. The drawn card is not in the hand. */
export function findMatchingCards(hand: readonly CardId[], drawn: CardId): CardId[] {
  if (isJoker(drawn)) return [];
  return hand.filter((card) => cardsMatch(card, drawn));
}

/** Pure display helper. The authoritative hand is never sorted. */
export function sortCardsForDisplay(cards: readonly CardId[]): CardId[] {
  return [...cards].sort((a, b) => {
    if (isJoker(a)) return 1;
    if (isJoker(b)) return -1;
    const rankDiff = RANKS.indexOf(cardById(a).rank as Rank) - RANKS.indexOf(cardById(b).rank as Rank);
    if (rankDiff !== 0) return rankDiff;
    return SUITS.indexOf(cardById(a).suit as Suit) - SUITS.indexOf(cardById(b).suit as Suit);
  });
}

export function createDeck(): CardId[] {
  return ALL_CARDS.map((card) => card.id);
}

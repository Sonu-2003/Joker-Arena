export const SUITS = ['clubs', 'diamonds', 'hearts', 'spades'] as const;

export type Suit = (typeof SUITS)[number];

export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;

export type Rank = (typeof RANKS)[number];

export type StandardCard = {
  id: string;
  kind: 'standard';
  rank: Rank;
  suit: Suit;
};

export type JokerCard = {
  id: 'JOKER';
  kind: 'joker';
};

export type Card = StandardCard | JokerCard;

export const JOKER: JokerCard = { id: 'JOKER', kind: 'joker' };

export const SUIT_SYMBOL: Record<Suit, string> = {
  clubs: '♣',
  diamonds: '♦',
  hearts: '♥',
  spades: '♠',
};

export const SUIT_LABEL: Record<Suit, string> = {
  clubs: 'clubs',
  diamonds: 'diamonds',
  hearts: 'hearts',
  spades: 'spades',
};

export const RANK_LABEL: Record<Rank, string> = {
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

export const DECK: Card[] = [
  ...SUITS.flatMap((suit) =>
    RANKS.map<StandardCard>((rank) => ({
      id: `${rank}${suit[0]?.toUpperCase() ?? ''}`,
      kind: 'standard',
      rank,
      suit,
    })),
  ),
  JOKER,
];

const CARD_BY_ID = new Map(DECK.map((card) => [card.id, card]));

export function cardById(id: string): Card {
  const card = CARD_BY_ID.get(id);
  if (!card) throw new Error(`Unknown card: ${id}`);
  return card;
}

export function createDeck(): Card[] {
  return [...DECK];
}

export function isRed(card: Card): boolean {
  return card.kind === 'standard' && (card.suit === 'hearts' || card.suit === 'diamonds');
}

export function cardLabel(card: Card): string {
  if (card.kind === 'joker') return 'The Joker';
  return `${RANK_LABEL[card.rank]} of ${SUIT_LABEL[card.suit]}`;
}

export function shortLabel(card: Card): string {
  if (card.kind === 'joker') return 'Joker';
  return `${card.rank}${SUIT_SYMBOL[card.suit]}`;
}

export function rankOf(card: Card): Rank | null {
  return card.kind === 'standard' ? card.rank : null;
}

export function cardsMatch(a: Card, b: Card): boolean {
  return a.kind === 'standard' && b.kind === 'standard' && a.rank === b.rank;
}

export function sortHand(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => {
    if (a.kind === 'joker') return 1;
    if (b.kind === 'joker') return -1;
    const rankDiff = RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank);
    if (rankDiff !== 0) return rankDiff;
    return SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit);
  });
}

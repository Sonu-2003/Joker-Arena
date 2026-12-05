import { cardById, createDeck, type Card, JOKER } from '../game/cards';

export type SeatStatus = 'active' | 'eliminated' | 'offline' | 'ready' | 'waiting';
export type VoiceState = 'speaking' | 'on' | 'off';

export type Player = {
  id: string;
  name: string;
  sigilSeed: string;
  cardCount: number;
  status: SeatStatus;
  isHost: boolean;
  isYou: boolean;
  voice: VoiceState;
  connected: boolean;
};

export type MockTable = {
  code: string;
  round: number;
  turn: number;
  deckCount: number;
  hand: Card[];
  discard: Card[];
  players: Player[];
};

export const MOCK_CODE = '7K3M9Q2A';

export const MOCK_GUESTS: Player[] = [
  {
    id: 'mara',
    name: 'Mara Voss',
    sigilSeed: 'mara-voss',
    cardCount: 6,
    status: 'active',
    isHost: true,
    isYou: false,
    voice: 'speaking',
    connected: true,
  },
  {
    id: 'cassian',
    name: 'Cassian Reed',
    sigilSeed: 'cassian-reed',
    cardCount: 4,
    status: 'active',
    isHost: false,
    isYou: false,
    voice: 'on',
    connected: true,
  },
  {
    id: 'ines',
    name: 'Ines Duarte',
    sigilSeed: 'ines-duarte',
    cardCount: 5,
    status: 'active',
    isHost: false,
    isYou: false,
    voice: 'off',
    connected: true,
  },
  {
    id: 'theo',
    name: 'Theo Marchand',
    sigilSeed: 'theo-marchand',
    cardCount: 0,
    status: 'eliminated',
    isHost: false,
    isYou: false,
    voice: 'off',
    connected: true,
  },
  {
    id: 'jun',
    name: 'Jun Park',
    sigilSeed: 'jun-park',
    cardCount: 3,
    status: 'offline',
    isHost: false,
    isYou: false,
    voice: 'off',
    connected: false,
  },
];

const INITIAL_HAND_IDS = ['JOKER', '7C', '7D', 'KH', '2S', '9H'];
const INITIAL_DISCARD_IDS = ['4H', '9S', 'QD', '3C', '8H', '9D', '2C', 'JC'];

export const INITIAL_HAND: Card[] = INITIAL_HAND_IDS.map(cardById);
export const INITIAL_DISCARD: Card[] = INITIAL_DISCARD_IDS.map(cardById);

export function createDrawQueue(hand: Card[], discard: Card[]): Card[] {
  const inPlay = new Set([...hand, ...discard].map((card) => card.id));
  const available = createDeck().filter((card) => !inPlay.has(card.id));
  let state = 0x1a2b3c4d;

  const next = () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };

  for (let i = available.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    const a = available[i];
    const b = available[j];
    if (a && b) {
      available[i] = b;
      available[j] = a;
    }
  }

  return available;
}

export function createMockTable(profileName: string, sigilSeed: string, code: string): MockTable {
  const hand = [...INITIAL_HAND];
  const discard = [...INITIAL_DISCARD];

  return {
    code,
    round: 3,
    turn: 14,
    deckCount: 17,
    hand,
    discard,
    players: [
      ...MOCK_GUESTS,
      {
        id: 'you',
        name: profileName,
        sigilSeed,
        cardCount: hand.length,
        status: 'active',
        isHost: false,
        isYou: true,
        voice: 'off',
        connected: true,
      },
    ],
  };
}

export const LOBBY_GUESTS: Player[] = [
  {
    id: 'mara',
    name: 'Mara Voss',
    sigilSeed: 'mara-voss',
    cardCount: 0,
    status: 'ready',
    isHost: false,
    isYou: false,
    voice: 'speaking',
    connected: true,
  },
  {
    id: 'cassian',
    name: 'Cassian Reed',
    sigilSeed: 'cassian-reed',
    cardCount: 0,
    status: 'ready',
    isHost: false,
    isYou: false,
    voice: 'on',
    connected: true,
  },
  {
    id: 'ines',
    name: 'Ines Duarte',
    sigilSeed: 'ines-duarte',
    cardCount: 0,
    status: 'ready',
    isHost: false,
    isYou: false,
    voice: 'off',
    connected: true,
  },
  {
    id: 'theo',
    name: 'Theo Marchand',
    sigilSeed: 'theo-marchand',
    cardCount: 0,
    status: 'waiting',
    isHost: false,
    isYou: false,
    voice: 'off',
    connected: true,
  },
  {
    id: 'jun',
    name: 'Jun Park',
    sigilSeed: 'jun-park',
    cardCount: 0,
    status: 'ready',
    isHost: false,
    isYou: false,
    voice: 'off',
    connected: true,
  },
];

export { JOKER };

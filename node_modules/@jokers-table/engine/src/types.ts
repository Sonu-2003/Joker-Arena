import type { CardId } from './cards.js';

export type GameStatus = 'PLAYING' | 'FINISHED' | 'ABANDONED';

export type Phase =
  | 'AWAITING_DRAW'
  | 'AWAITING_TARGET'
  | 'AWAITING_MATCH'
  | 'AWAITING_DISCARD'
  | 'GAME_OVER';

export type Source = 'DECK' | 'HAND';

export type SeatStatus = 'EMPTY' | 'ACTIVE' | 'ELIMINATED' | 'LEFT';

export type EliminationReason = 'ZERO_CARDS' | 'JOKER_TAKEN' | 'FORFEIT' | 'KICKED';

export type EndReason = 'LAST_WITH_JOKER' | 'DRAW' | 'ABANDONED';

export type DiscardReason = 'MATCH' | 'NO_MATCH' | 'ELIMINATION' | 'FORFEIT';

export type PendingType = 'MATCH' | 'DISCARD';

export interface GameConfig {
  readonly minPlayers: number;
  readonly maxPlayers: number;
  readonly turnSeconds: number;
  readonly jokerSeeding: boolean;
}

export interface NewPlayer {
  readonly id: string;
  readonly name: string;
  readonly avatarSeed?: string;
  /** Optional fixed seat 0..7. Assigned automatically when omitted. */
  readonly seatIndex?: number;
}

export interface Seat {
  readonly seatIndex: number;
  readonly playerId: string | null;
  readonly name: string;
  readonly avatarSeed: string;
  readonly status: SeatStatus;
  /** Acquisition order. Never sorted by the engine. */
  readonly hand: readonly CardId[];
  readonly eliminatedAt: number | null;
  readonly eliminationReason: EliminationReason | null;
}

export interface DiscardEntry {
  readonly cardId: CardId;
  readonly fromSeat: number;
  readonly reason: DiscardReason;
  readonly at: number;
  readonly pairId: string | null;
}

export interface DrawnCard {
  readonly cardId: CardId;
  readonly from: Source;
  readonly targetSeat: number | null;
}

export interface PendingChoice {
  readonly type: PendingType;
  readonly options: readonly CardId[];
}

export interface GameState {
  readonly schemaVersion: 1;
  readonly tableId: string;
  readonly status: GameStatus;
  readonly config: GameConfig;
  readonly seats: readonly Seat[];
  readonly dealerSeat: number;
  readonly firstSeat: number;
  readonly activeSeat: number;
  readonly round: number;
  readonly turnNumber: number;
  readonly phase: Phase;
  readonly source: Source;
  readonly deck: readonly CardId[];
  readonly discard: readonly DiscardEntry[];
  readonly jokerHolderSeat: number | null;
  readonly drawn: DrawnCard | null;
  readonly pending: PendingChoice | null;
  readonly deadlineAt: number | null;
  readonly version: number;
  readonly eventSeq: number;
  /** Server-side secret. Never included in a redacted view before game over. */
  readonly seed: string;
  readonly seedCommit: string;
  readonly rngCursor: number;
  readonly winnerSeat: number | null;
  readonly endReason: EndReason | null;
  readonly createdAt: number;
}

export type EventType =
  | 'GAME_STARTED'
  | 'REMATCH_STARTED'
  | 'HAND_DEALT'
  | 'TURN_STARTED'
  | 'CARD_DRAWN'
  | 'JOKER_DRAWN'
  | 'JOKER_TRANSFERRED'
  | 'PLAYER_ELIMINATED'
  | 'MATCH_DISCARDED'
  | 'CARD_DISCARDED'
  | 'TURN_ENDED'
  | 'GAME_OVER'
  | 'FORFEIT';

export type EventVisibility = 'PUBLIC' | 'PRIVATE';

export interface GameEvent {
  readonly seq: number;
  readonly type: EventType;
  readonly visibility: EventVisibility;
  /** Private recipient seat, or null for public events. */
  readonly seat: number | null;
  readonly payload: Record<string, unknown>;
}

export type ErrorCode =
  | 'NOT_IN_TABLE'
  | 'NOT_YOUR_TURN'
  | 'WRONG_PHASE'
  | 'STALE_STATE'
  | 'ILLEGAL_ACTION'
  | 'CARD_NOT_IN_HAND'
  | 'CARD_NOT_AN_OPTION'
  | 'TARGET_INVALID'
  | 'DECK_NOT_EMPTY'
  | 'DECK_EMPTY'
  | 'INVALID_PLAYERS'
  | 'INVALID_CONFIG'
  | 'INVALID_SEED';

export interface GameError {
  readonly code: ErrorCode;
  readonly message: string;
}

export interface ActionBase {
  readonly playerId: string;
  readonly expectedVersion: number;
  readonly requestId?: string;
}

export type GameAction =
  | (ActionBase & { readonly type: 'DRAW_FROM_DECK' })
  | (ActionBase & { readonly type: 'DRAW_FROM_HAND'; readonly targetSeat: number })
  | (ActionBase & { readonly type: 'CHOOSE_MATCH'; readonly cardId: CardId })
  | (ActionBase & { readonly type: 'CHOOSE_DISCARD'; readonly cardId: CardId })
  | (ActionBase & { readonly type: 'FORFEIT' });

export type ReduceResult =
  | { readonly ok: true; readonly state: GameState; readonly events: readonly GameEvent[] }
  | { readonly ok: false; readonly error: GameError };

export type CreateGameResult = ReduceResult;
export type RestartResult = ReduceResult;

export interface CreateGameInput {
  readonly players: readonly NewPlayer[];
  readonly config?: Partial<GameConfig>;
  readonly seed?: Uint8Array | string;
  readonly tableId?: string;
  readonly now?: number;
}

export interface RestartOptions {
  readonly seed?: Uint8Array | string;
  readonly now?: number;
  readonly tableId?: string;
}

export interface ReduceOptions {
  readonly now?: number;
}

export interface RedactedSeat {
  readonly seatIndex: number;
  readonly name: string;
  readonly status: SeatStatus;
  readonly handCount: number;
  readonly isDealer: boolean;
  readonly isActive: boolean;
  readonly eliminationReason: EliminationReason | null;
}

export interface RedactedState {
  readonly schemaVersion: 1;
  readonly tableId: string;
  readonly status: GameStatus;
  readonly phase: Phase;
  readonly activeSeat: number;
  readonly dealerSeat: number;
  readonly firstSeat: number;
  readonly round: number;
  readonly turnNumber: number;
  readonly source: Source;
  readonly deckCount: number;
  readonly discard: readonly DiscardEntry[];
  readonly seats: readonly RedactedSeat[];
  /** Only the holder (or everyone after game over) sees this. */
  readonly jokerHolderSeat: number | null;
  readonly deadlineAt: number | null;
  readonly version: number;
  readonly seedCommit: string;
  /** Revealed at game over, otherwise null. */
  readonly seed: string | null;
  readonly winnerSeat: number | null;
  readonly endReason: EndReason | null;
  /** Populated only after game over, when every remaining hand is revealed. */
  readonly revealedHands: ReadonlyArray<{
    readonly seat: number;
    readonly status: SeatStatus;
    readonly hand: readonly CardId[];
  }> | null;
  readonly you: { readonly seatIndex: number; readonly hand: readonly CardId[] } | null;
  /** Only the active player sees their own legal choices. */
  readonly pending: PendingChoice | null;
  /** Only the active drawer sees the card in limbo. */
  readonly drawn: DrawnCard | null;
}

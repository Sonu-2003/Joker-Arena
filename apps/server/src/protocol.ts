import type { GameEvent, RedactedState } from '@jokers-table/engine';

/**
 * Client → room messages. Every game action is idempotent through the engine's
 * version/expectedVersion contract; `requestId` lets the server de-duplicate retries.
 * Actions are intents — the server assigns the acting player and state version.
 */
export type ClientAction =
  | { readonly type: 'DRAW_FROM_DECK' }
  | { readonly type: 'DRAW_FROM_HAND'; readonly targetSeat: number }
  | { readonly type: 'CHOOSE_MATCH'; readonly cardId: string }
  | { readonly type: 'CHOOSE_DISCARD'; readonly cardId: string }
  | { readonly type: 'FORFEIT' };

export type ClientMessage =
  | { type: 'JOIN'; requestId: string; name: string }
  | { type: 'READY'; requestId: string; seat: number; ready: boolean }
  | { type: 'START'; requestId: string }
  | { type: 'ACTION'; requestId: string; action: ClientAction }
  | { type: 'LEAVE'; requestId: string; seat: number };

/** Room → client messages. State is always redacted per viewer before leaving the server. */
export type ServerMessage =
  | { type: 'WELCOME'; code: string; seat: number; isHost: boolean }
  | { type: 'PLAYER_JOINED'; seat: number; name: string }
  | { type: 'PLAYER_LEFT'; seat: number; reason: string }
  | { type: 'READY'; seat: number; ready: boolean }
  | { type: 'STATE'; state: RedactedState }
  | { type: 'EVENT'; event: GameEvent }
  | { type: 'GAME_OVER'; state: RedactedState }
  | { type: 'ERROR'; code: string; message: string };

export const ROOM_PHASES = ['LOBBY', 'PLAYING', 'FINISHED'] as const;
export type RoomPhase = (typeof ROOM_PHASES)[number];

export interface RoomOptions {
  readonly code: string;
  readonly maxPlayers: number;
  readonly turnSeconds: number;
  readonly jokerSeeding: boolean;
}

import type {
  V2AbilityId,
  V2ClaimType,
  V2NegotiationResponse,
  V2RedactedEvent,
  V2RedactedState,
} from '@jokers-table/engine/v2';

/**
 * Client → server v2 intents. The server always supplies the acting
 * `playerId` and validates `version` against the authoritative state, so a
 * client can never act as another seat or apply an action to stale state.
 */
export type V2ClientAction =
  | { readonly type: 'DRAW_FROM_DECK' }
  | { readonly type: 'DRAW_FROM_HAND'; readonly targetSeat: number }
  | { readonly type: 'CHOOSE_MATCH'; readonly cardId: string }
  | { readonly type: 'CHOOSE_DISCARD'; readonly cardId: string }
  | { readonly type: 'FORFEIT' }
  | { readonly type: 'SUBMIT_SHOWDOWN_CHOICE'; readonly cardId: string }
  | {
      readonly type: 'PLAY_ABILITY';
      readonly ability: V2AbilityId;
      readonly targetSeat?: number;
      readonly targetCard?: string;
    }
  | { readonly type: 'DECLARE_CLAIM'; readonly claimType: V2ClaimType; readonly cardId?: string }
  | { readonly type: 'CHALLENGE'; readonly claimId?: string }
  | {
      readonly type: 'PROPOSE_NEGOTIATION';
      readonly targetSeat: number;
      readonly offeredCardId: string;
      readonly requestedCardId: string;
    }
  | {
      readonly type: 'RESPOND_NEGOTIATION';
      readonly proposalId: string;
      readonly response: V2NegotiationResponse;
      readonly returnCardId?: string;
    };

export type V2ClientMessage =
  | {
      readonly type: 'JOIN';
      readonly requestId: string;
      readonly name: string;
      /** Opaque token issued on the first admission; reclaims the same seat. */
      readonly reconnectToken?: string;
      /** Watch without taking a seat (viewer is always spectator-redacted). */
      readonly spectator?: boolean;
    }
  | { readonly type: 'READY'; readonly requestId: string; readonly seat: number; readonly ready: boolean }
  | { readonly type: 'START'; readonly requestId: string }
  | {
      readonly type: 'ACTION';
      readonly requestId: string;
      /** The state version the client acted on. Stale intents are rejected. */
      readonly version: number;
      readonly action: V2ClientAction;
    }
  | { readonly type: 'LEAVE'; readonly requestId: string; readonly seat: number };

/** Room → client messages. State is redacted for the receiving viewer first. */
export type V2ServerMessage =
  | {
      readonly type: 'WELCOME';
      readonly code: string;
      readonly seat: number;
      readonly isHost: boolean;
      readonly spectator: boolean;
      readonly reconnectToken: string | null;
    }
  | { readonly type: 'PLAYER_JOINED'; readonly seat: number; readonly name: string }
  | { readonly type: 'PLAYER_LEFT'; readonly seat: number; readonly reason: string }
  | { readonly type: 'PRESENCE'; readonly seat: number; readonly connected: boolean }
  | { readonly type: 'READY'; readonly seat: number; readonly ready: boolean }
  | { readonly type: 'STATE'; readonly state: V2RedactedState }
  | { readonly type: 'EVENT'; readonly event: V2RedactedEvent }
  | { readonly type: 'GAME_OVER'; readonly state: V2RedactedState }
  | { readonly type: 'ERROR'; readonly code: string; readonly message: string };

export const V2_ROOM_PHASES = ['LOBBY', 'PLAYING', 'FINISHED'] as const;
export type V2RoomPhase = (typeof V2_ROOM_PHASES)[number];

export interface V2RoomOptions {
  readonly code: string;
  readonly maxPlayers: number;
  readonly turnSeconds: number;
  readonly jokerSeeding: boolean;
  readonly reconnectGraceMs?: number;
}

export const V2_MIN_PLAYERS = 4;
export const V2_MAX_PLAYERS = 8;
export const V2_DEFAULT_TURN_SECONDS = 45;
export const V2_DEFAULT_RECONNECT_GRACE_MS = 30_000;

/**
 * Namespace-isolated type layer for the v2 Joker's Table ruleset core.
 *
 * The v2 core implements the gameplay baseline approved in "Gameplay Redesign
 * v2.2" behind this independent type/state/action/event surface so the legacy
 * v1 engine remains a untouched reference implementation. Where the approved
 * v2.2 design froze values or left decisions open, those boundaries are recorded
 * here without inventing rulings.
 */

import type { CardId } from '../cards.js';

export const V2_RULESET_ID = 'v2';

/** Approved v2.2 resource economy defaults (design-baseline values). */
export const V2_START_RESOLVE = 2;
export const V2_START_INFLUENCE = 3;
export const V2_MAX_RESOLVE = 2;
export const V2_MAX_INFLUENCE = 3;

/**
 * Approved v2.2 claim/challenge economy (design-baseline values).
 * Claim declaration and challenge each cost 1 Influence; a true claim restores
 * 1 Resolve (cap 2); a false claim costs the claimant 1 Influence (floor 0).
 */
export const V2_CLAIM_COST = 1;
export const V2_CHALLENGE_COST = 1;
export const V2_TRUE_CLAIM_RESOLVE_GAIN = 1;
export const V2_FALSE_CLAIM_INFLUENCE_PENALTY = 1;

/**
 * Owner-approved D-1 (2026-12-09): one Influence is charged when a negotiation
 * is proposed and is never refunded on decline, expiry, or cancellation.
 */
export const V2_NEGOTIATION_COST = 1;

export interface V2GameConfig {
  readonly minPlayers: number;
  readonly maxPlayers: number;
  readonly turnSeconds: number;
  readonly jokerSeeding: boolean;
}

export interface V2NewPlayer {
  readonly id: string;
  readonly name: string;
  readonly avatarSeed?: string;
  readonly seatIndex?: number;
}

export type V2Phase =
  | 'AWAITING_DRAW'
  | 'AWAITING_TARGET'
  | 'AWAITING_MATCH'
  | 'AWAITING_DISCARD'
  | 'AWAITING_CLAIM'
  | 'AWAITING_NEGOTIATION'
  | 'SHOWDOWN_SETUP'
  | 'SHOWDOWN_REVEAL'
  | 'SHOWDOWN_RESOLVE'
  | 'SHOWDOWN_END'
  | 'GAME_OVER';

export type V2SeatStatus = 'EMPTY' | 'ACTIVE' | 'ELIMINATED' | 'LEFT';

export type V2EliminationReason = 'ZERO_CARDS' | 'JOKER_TAKEN' | 'FORFEIT' | 'KICKED';

export type V2EndReason = 'LAST_WITH_JOKER' | 'SHOWDOWN' | 'DRAW' | 'ABANDONED';

/**
 * End reasons that represent a normally completed game. `ABANDONED` is
 * deliberately excluded: the owner-approved D-4 clarification (2026-12-09)
 * restricts Joker custody disclosure to normal completion, so abandonment must
 * never reveal the history. The list is an allowlist so an unknown/future reason
 * fails closed.
 */
export type V2NormalEndReason = Exclude<V2EndReason, 'ABANDONED'>;

export const V2_NORMAL_END_REASONS: readonly V2NormalEndReason[] = [
  'LAST_WITH_JOKER',
  'SHOWDOWN',
  'DRAW',
];

export function isV2NormalEndReason(value: unknown): value is V2NormalEndReason {
  return typeof value === 'string' && (V2_NORMAL_END_REASONS as readonly string[]).includes(value);
}

export type V2DiscardReason = 'MATCH' | 'NO_MATCH' | 'ABILITY' | 'ELIMINATION' | 'FORFEIT';

export interface V2Resources {
  readonly resolve: number;
  readonly influence: number;
}

export interface V2Seat {
  readonly seatIndex: number;
  readonly playerId: string | null;
  readonly name: string;
  readonly avatarSeed: string;
  readonly status: V2SeatStatus;
  readonly hand: readonly CardId[];
  readonly resources: V2Resources;
  readonly eliminatedAt: number | null;
  readonly eliminationReason: V2EliminationReason | null;
}

export interface V2DiscardEntry {
  readonly cardId: CardId;
  readonly fromSeat: number;
  readonly reason: V2DiscardReason;
  readonly at: number;
  readonly pairId: string | null;
}

export interface V2DrawnCard {
  readonly cardId: CardId;
  readonly from: 'DECK' | 'HAND';
  readonly targetSeat: number | null;
}

export type V2JokerCustodyReason = 'DEAL' | 'DECK_DRAW' | 'HAND_THEFT' | 'FORFEIT' | 'CODA' | 'ELIMINATION';

/**
 * One chronological Joker custody transition. The array is append-only during a
 * game and is revealed only through the terminal GAME_OVER projection.
 */
export interface V2JokerCustodyEntry {
  /** 1-based position in the custody log. */
  readonly seq: number;
  /** Previous holder; null when the Joker came from the deck or an unknown zone. */
  readonly fromSeat: number | null;
  /** New holder; null when custody is lost to an abandoned table. */
  readonly toSeat: number | null;
  readonly reason: V2JokerCustodyReason;
  readonly turnNumber: number;
  readonly at: number;
}

export type V2ClaimType = 'KEEP' | 'DISCARD' | 'DISCARD_TARGET';

export interface V2Claim {
  readonly claimId: string;
  readonly playerId: string;
  readonly type: V2ClaimType;
  readonly cardId: CardId | null;
}

/**
 * A claim that is live for the current turn. The claim window opens at
 * declaration (before the mandatory draw) and closes when resolution completes,
 * so the claim must persist alongside the MATCH/DISCARD pending choice rather
 * than occupying the single `pending` slot.
 */
export interface V2ActiveClaim extends V2Claim {
  readonly challengers: readonly number[];
  /** Discard-pile length at declaration; judgment only inspects later discards. */
  readonly discardStart: number;
  /** The card actually drawn this turn (set when the draw resolves). */
  readonly drawnCard: CardId | null;
}

/**
 * Negotiation lifecycle (owner-approved N-2/N-14):
 *
 * `PENDING` → proposal is open, both cards reserved, Influence charged.
 * `CONSENTED` → the named target has accepted and supplied the return card;
 *               consent is recorded privately; no card movement yet.
 * `ACCEPTED`  → the atomic swap executed at the post-judgement/pre-victory
 *               negotiation execution window; public `EXCHANGE` emitted.
 * `DECLINED` / `EXPIRED` / `CANCELLED` → resolved without card movement.
 *
 * Consent is deferred: `RESPOND_NEGOTIATION ACCEPT` records `CONSENTED` only.
 * The actual exchange happens later in `executeConsentedNegotiations`, which
 * runs after claim judgement and before the victory check (frozen v2.2 loop,
 * edge 4 / edge 37 / N-10 / N-12).
 */
export type V2NegotiationStatus = 'PENDING' | 'CONSENTED' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'CANCELLED';

export type V2NegotiationResponse = 'ACCEPT' | 'DECLINE';

/**
 * One card-for-card negotiation proposal (owner-approved N-1/N-2/N-5):
 * a strict 1-for-1 exchange that reserves both named cards until it resolves.
 * Proposals live in the `negotiations` collection, never in the single
 * `pending` slot, so distinct player pairs can hold proposals simultaneously.
 *
 * Lifecycle: `PENDING` (open, reserved) → `CONSENTED` (target accepted,
 * return card supplied, consent recorded privately, no movement) →
 * `ACCEPTED` (atomic swap executed post-judgement/pre-victory) or a terminal
 * status (`DECLINED` / `EXPIRED` / `CANCELLED`) with no card movement.
 */
export interface V2Negotiation {
  readonly proposalId: string;
  readonly fromSeat: number;
  readonly toSeat: number;
  /** The proposer's own card, reserved while the proposal is pending. */
  readonly offeredCard: CardId;
  /** The target's card the proposer asked for, reserved while pending. */
  readonly requestedCard: CardId;
  readonly status: V2NegotiationStatus;
  /** Turn on which the proposal was made; used for per-turn limits and expiry. */
  readonly turnNumber: number;
  readonly createdAt: number;
}

export interface V2MatchPending {
  readonly type: 'MATCH';
  readonly options: readonly CardId[];
}

export interface V2DiscardPending {
  readonly type: 'DISCARD';
  readonly options: readonly CardId[];
}

export interface V2ClaimPending {
  readonly type: 'CLAIM';
  readonly claim: V2Claim;
  readonly challenged: boolean;
}

export interface V2NegotiationPending {
  readonly type: 'NEGOTIATION';
  readonly negotiation: V2Negotiation;
}

export type V2Pending = V2MatchPending | V2DiscardPending | V2ClaimPending | V2NegotiationPending;

export interface V2ShowdownState {
  readonly contenders: readonly number[];
  readonly secretChoices: Readonly<Record<number, CardId>>;
}

export interface V2GameState {
  readonly ruleset: typeof V2_RULESET_ID;
  readonly schemaVersion: 2;
  readonly tableId: string;
  readonly status: 'PLAYING' | 'FINISHED' | 'ABANDONED';
  readonly config: V2GameConfig;
  readonly seats: readonly V2Seat[];
  readonly dealerSeat: number;
  readonly firstSeat: number;
  readonly activeSeat: number;
  readonly round: number;
  readonly turnNumber: number;
  readonly phase: V2Phase;
  readonly source: 'DECK' | 'HAND';
  readonly deck: readonly CardId[];
  readonly discard: readonly V2DiscardEntry[];
  readonly jokerHolderSeat: number | null;
  /** Complete custody log; withheld from every projection until GAME_OVER. */
  readonly jokerCustody: readonly V2JokerCustodyEntry[];
  readonly drawn: V2DrawnCard | null;
  readonly pending: V2Pending | null;
  readonly claim: V2ActiveClaim | null;
  /** All negotiation proposals ever made this game, including resolved history. */
  readonly negotiations: readonly V2Negotiation[];
  readonly showdown: V2ShowdownState | null;
  readonly deadlineAt: number | null;
  readonly version: number;
  readonly eventSeq: number;
  readonly seed: string;
  readonly seedCommit: string;
  readonly rngCursor: number;
  readonly eventDeck: readonly CardId[];
  readonly eventDrawIndex: number;
  readonly eventTriggerRound: number | null;
  /** Round on which the current event was triggered, or null if no event is pending. */
  readonly eventActiveRound: number | null;
  /** Round on which the current active event was triggered. */
  readonly eventExpireRound: number | null;
  /** Seat whose forced discard is protected by GUARD until its turn ends. */
  readonly eventGuardSeat: number | null;
  /** Seat protected from Influence loss by WARD until its next turn begins. */
  readonly eventWardSeat: number | null;
  /** Turn on which WARD was applied, so it expires at that seat's next turn. */
  readonly eventWardTurn: number | null;
  /** Seat FATE will skip at the next turn boundary. */
  readonly eventSkipSeat: number | null;
  /** Round at which the current event effect expires, or null. */
  readonly winnerSeat: number | null;
  readonly endReason: V2EndReason | null;
  readonly createdAt: number;
}

export type V2EventType =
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
  | 'FORFEIT'
  | 'ABILITY_USED'
  | 'CLAIM_MADE'
  | 'CLAIM_JUDGED'
  | 'CHALLENGE'
  | 'NEGOTIATION_PROPOSED'
  | 'NEGOTIATION_CONSENTED'
  | 'NEGOTIATION_DECLINED'
  | 'NEGOTIATION_EXPIRED'
  | 'NEGOTIATION_CANCELLED'
  | 'EXCHANGE'
  | 'EVENT_APPLIED'
  | 'SHOWDOWN_STARTED'
  | 'SHOWDOWN_RESOLVED';

export type V2EventVisibility = 'PUBLIC' | 'PRIVATE';

export interface V2GameEvent {
  readonly seq: number;
  readonly type: V2EventType;
  readonly visibility: V2EventVisibility;
  readonly seat: number | null;
  readonly payload: Record<string, unknown>;
}

export type V2ErrorCode =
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
  | 'INVALID_SEED'
  | 'RESOURCE_EXHAUSTED';

export interface V2GameError {
  readonly code: V2ErrorCode;
  readonly message: string;
}

export type V2AbilityId = 'ACE' | 'KING' | 'QUEEN' | 'JACK';

export interface V2ActionBase {
  readonly playerId: string;
  readonly expectedVersion: number;
  readonly requestId?: string;
}

export type V2Action =
  | (V2ActionBase & { readonly type: 'DRAW_FROM_DECK' })
  | (V2ActionBase & { readonly type: 'DRAW_FROM_HAND'; readonly targetSeat: number })
  | (V2ActionBase & { readonly type: 'CHOOSE_MATCH'; readonly cardId: CardId })
  | (V2ActionBase & { readonly type: 'CHOOSE_DISCARD'; readonly cardId: CardId })
  | (V2ActionBase & { readonly type: 'FORFEIT' })
  | (V2ActionBase & { readonly type: 'SUBMIT_SHOWDOWN_CHOICE'; readonly cardId: CardId })
  | (V2ActionBase & { readonly type: 'PLAY_ABILITY'; readonly ability: V2AbilityId; readonly targetSeat?: number; readonly targetCard?: CardId })
  | (V2ActionBase & { readonly type: 'DECLARE_CLAIM'; readonly claimType: V2ClaimType; readonly cardId?: CardId })
  | (V2ActionBase & { readonly type: 'CHALLENGE'; readonly claimId?: string })
  | (V2ActionBase & {
      readonly type: 'PROPOSE_NEGOTIATION';
      readonly targetSeat: number;
      readonly offeredCardId: CardId;
      readonly requestedCardId: CardId;
    })
  | (V2ActionBase & {
      readonly type: 'RESPOND_NEGOTIATION';
      readonly proposalId: string;
      readonly response: V2NegotiationResponse;
      readonly returnCardId?: CardId;
    });

export type V2ReduceResult =
  | { readonly ok: true; readonly state: V2GameState; readonly events: readonly V2GameEvent[] }
  | { readonly ok: false; readonly error: V2GameError };

export interface V2CreateGameInput {
  readonly players: readonly V2NewPlayer[];
  readonly config?: Partial<V2GameConfig>;
  readonly seed?: Uint8Array | string;
  readonly tableId?: string;
  readonly now?: number;
}

export type V2CreateGameResult = V2ReduceResult;

export interface V2RestartOptions {
  readonly seed?: Uint8Array | string;
  readonly now?: number;
  readonly tableId?: string;
}

export type V2RestartResult = V2ReduceResult;

export interface V2ReduceOptions {
  readonly now?: number;
}

/**
 * v2 hidden-information contract: viewer-specific projections.
 *
 * The policy here is fail-closed. Every field whose visibility is still recorded
 * as unresolved in the committed design set is withheld unless an already
 * approved rule requires it:
 *
 * - D-2 claim format (owner-approved 2026-12-08): a claim's named card is hidden
 *   from everyone except the claimant while the claim is active, and becomes
 *   public in the CLAIM_JUDGED event at judgment.
 * - D-4 Joker custody (owner-approved 2026-12-08; disclosure clarified
 *   2026-12-09): the holder identity is shown only to the holder (and to
 *   everyone after game over, matching the legacy reveal); transfers are
 *   announced without any participant identities; the full custody history is
 *   disclosed only for normal completion (`LAST_WITH_JOKER`, `DRAW`,
 *   `SHOWDOWN`) and never for `ABANDONED`.
 * - D-6 showdown: secret choices are shown only to their owner until the reveal
 *   phase.
 * - N-7 negotiation visibility (owner-approved 2026-12-09): open, declined,
 *   expired and cancelled proposals are participant-only; an accepted exchange
 *   is public for its occurrence and participants, with exchanged card
 *   identities withheld from non-participants.
 * - D-10 event catalogue: event payloads are withheld entirely until the
 *   catalogue is specified.
 *
 * These defaults are provisional policy, not final design approval. Redaction is
 * pure: no input state or event is mutated.
 */

import type { CardId } from '../cards.js';
import type {
  V2ClaimType,
  V2DiscardEntry,
  V2DrawnCard,
  V2EliminationReason,
  V2EndReason,
  V2EventType,
  V2EventVisibility,
  V2GameEvent,
  V2GameState,
  V2JokerCustodyEntry,
  V2NegotiationStatus,
  V2Phase,
  V2Resources,
  V2SeatStatus,
} from './v2types.js';
import { V2_RULESET_ID, isV2NormalEndReason } from './v2types.js';

export interface V2RedactedSeat {
  readonly seatIndex: number;
  readonly name: string;
  readonly status: V2SeatStatus;
  readonly handCount: number;
  readonly isDealer: boolean;
  readonly isActive: boolean;
  readonly eliminationReason: V2EliminationReason | null;
}

export interface V2RedactedClaim {
  readonly claimId: string;
  readonly seat: number | null;
  readonly type: V2ClaimType;
  /**
   * Named claim card. D-2 (owner-approved 2026-12-08): withheld from every viewer
   * except the claimant while the claim is active; revealed publicly through the
   * CLAIM_JUDGED event at judgment.
   */
  readonly cardId: CardId | null;
  readonly challengers: readonly number[];
}

export interface V2RedactedPendingMatch {
  readonly type: 'MATCH';
  readonly options: readonly CardId[];
}

export interface V2RedactedPendingDiscard {
  readonly type: 'DISCARD';
  readonly options: readonly CardId[];
}

/**
 * Only the active viewer's own MATCH/DISCARD choice is exposed. Claim and
 * negotiation pending shapes are withheld until their visibility is approved.
 */
export type V2RedactedPending = V2RedactedPendingMatch | V2RedactedPendingDiscard;

export interface V2RedactedShowdown {
  readonly contenders: readonly number[];
  readonly secretChoices: Readonly<Record<number, CardId>>;
}

/**
 * A negotiated exchange as seen by one viewer. Participants see every entry
 * (including private declines/expiries) with card identities; non-participants
 * see only accepted exchanges and never the card identities.
 */
export interface V2RedactedNegotiation {
  readonly proposalId: string;
  readonly fromSeat: number;
  readonly toSeat: number;
  readonly status: V2NegotiationStatus;
  readonly turnNumber: number;
  readonly createdAt: number;
  readonly offeredCard: CardId | null;
  readonly requestedCard: CardId | null;
}

export interface V2RedactedRevealedHand {
  readonly seat: number;
  readonly status: V2SeatStatus;
  readonly hand: readonly CardId[];
}

export interface V2RedactedYou {
  readonly seatIndex: number;
  readonly hand: readonly CardId[];
  readonly resources: V2Resources;
}

/**
 * The only v2 state shape a client may receive. Opponent hands, other seats'
 * resources, the seed before game over, private draws, and unresolved claim /
 * negotiation / event fields never enter this object.
 */
export interface V2RedactedState {
  readonly ruleset: typeof V2_RULESET_ID;
  readonly schemaVersion: 2;
  readonly tableId: string;
  readonly status: V2GameState['status'];
  readonly phase: V2Phase;
  readonly activeSeat: number;
  readonly dealerSeat: number;
  readonly firstSeat: number;
  readonly round: number;
  readonly turnNumber: number;
  readonly source: V2GameState['source'];
  readonly deckCount: number;
  readonly discard: readonly V2DiscardEntry[];
  readonly seats: readonly V2RedactedSeat[];
  readonly jokerHolderSeat: number | null;
  /**
   * Complete custody log. D-4 clarification (owner-approved 2026-12-09): exposed
   * only for a normally completed game (`LAST_WITH_JOKER`, `DRAW`, `SHOWDOWN`).
   * `ABANDONED` and unknown terminal reasons always return null.
   */
  readonly jokerCustody: readonly V2JokerCustodyEntry[] | null;
  readonly deadlineAt: number | null;
  readonly version: number;
  readonly seedCommit: string;
  readonly seed: string | null;
  readonly winnerSeat: number | null;
  readonly endReason: V2EndReason | null;
  readonly revealedHands: readonly V2RedactedRevealedHand[] | null;
  readonly you: V2RedactedYou | null;
  readonly pending: V2RedactedPending | null;
  readonly drawn: V2DrawnCard | null;
  readonly claim: V2RedactedClaim | null;
  readonly negotiations: readonly V2RedactedNegotiation[];
  readonly showdown: V2RedactedShowdown | null;
}

export interface V2RedactedEvent {
  readonly seq: number;
  readonly type: V2EventType;
  readonly visibility: V2EventVisibility;
  readonly seat: number | null;
  readonly payload: Record<string, unknown>;
}

type Payload = Record<string, unknown>;

function resolveViewer(state: V2GameState, viewerSeat: number | null): V2GameState['seats'][number] | null {
  if (viewerSeat === null || !Number.isInteger(viewerSeat) || viewerSeat < 0) return null;
  const seat = state.seats[viewerSeat];
  if (!seat || seat.status === 'EMPTY') return null;
  return seat;
}

function redactedPending(pending: V2GameState['pending']): V2RedactedPending | null {
  if (!pending) return null;
  if (pending.type === 'MATCH' || pending.type === 'DISCARD') {
    return { type: pending.type, options: [...pending.options] };
  }
  return null;
}

function redactedClaim(state: V2GameState, viewerIndex: number | null): V2RedactedClaim | null {
  const claim = state.claim;
  if (!claim) return null;
  const seat = state.seats.find((candidate) => candidate.playerId === claim.playerId)?.seatIndex ?? null;
  const isClaimant = seat !== null && viewerIndex !== null && seat === viewerIndex;
  return {
    claimId: claim.claimId,
    seat,
    type: claim.type,
    cardId: isClaimant ? claim.cardId : null,
    challengers: [...claim.challengers],
  };
}

function redactedShowdown(
  showdown: NonNullable<V2GameState['showdown']>,
  viewerIndex: number | null,
  phase: V2Phase,
): V2RedactedShowdown {
  const revealed =
    phase === 'SHOWDOWN_REVEAL' || phase === 'SHOWDOWN_RESOLVE' || phase === 'SHOWDOWN_END' || phase === 'GAME_OVER';
  const secretChoices: Record<number, CardId> = {};
  for (const [seatKey, cardId] of Object.entries(showdown.secretChoices)) {
    const seat = Number(seatKey);
    if (!revealed && seat !== viewerIndex) continue;
    secretChoices[seat] = cardId;
  }
  return { contenders: [...showdown.contenders], secretChoices };
}

function redactedNegotiations(state: V2GameState, viewerIndex: number | null): V2RedactedNegotiation[] {
  return state.negotiations
    .filter(
      (negotiation) =>
        negotiation.status === 'ACCEPTED' ||
        (viewerIndex !== null &&
          (negotiation.fromSeat === viewerIndex || negotiation.toSeat === viewerIndex)),
    )
    .map((negotiation) => {
      const participant =
        viewerIndex !== null &&
        (negotiation.fromSeat === viewerIndex || negotiation.toSeat === viewerIndex);
      return {
        proposalId: negotiation.proposalId,
        fromSeat: negotiation.fromSeat,
        toSeat: negotiation.toSeat,
        status: negotiation.status,
        turnNumber: negotiation.turnNumber,
        createdAt: negotiation.createdAt,
        offeredCard: participant ? negotiation.offeredCard : null,
        requestedCard: participant ? negotiation.requestedCard : null,
      };
    });
}

function redactedRevealedHands(state: V2GameState): V2RedactedRevealedHand[] {
  return state.seats
    .filter((seat) => seat.status !== 'EMPTY')
    .map((seat) => ({ seat: seat.seatIndex, status: seat.status, hand: [...seat.hand] }));
}

/**
 * Projects a v2 state for one viewer. `viewerSeat === null` is a spectator: all
 * private state is withheld. An empty or out-of-range seat is also treated as a
 * spectator so a private event can never be addressed to a non-player.
 */
export function redactV2State(state: V2GameState, viewerSeat: number | null): V2RedactedState {
  const viewer = resolveViewer(state, viewerSeat);
  const viewerIndex = viewer?.seatIndex ?? null;
  const isOver = state.phase === 'GAME_OVER';
  // D-4 clarification (owner-approved 2026-12-09): terminal phase alone is not
  // authorization. Custody history is disclosed only for normal completion.
  const disclosesCustody = isOver && isV2NormalEndReason(state.endReason);
  const isViewerActive = viewer?.status === 'ACTIVE' && viewer.seatIndex === state.activeSeat;

  const seats: V2RedactedSeat[] = state.seats
    .filter((seat) => seat.status !== 'EMPTY')
    .map((seat) => ({
      seatIndex: seat.seatIndex,
      name: seat.name,
      status: seat.status,
      handCount: seat.hand.length,
      isDealer: seat.seatIndex === state.dealerSeat,
      isActive: seat.status === 'ACTIVE' && seat.seatIndex === state.activeSeat && state.phase !== 'GAME_OVER',
      eliminationReason: seat.eliminationReason,
    }));

  return {
    ruleset: V2_RULESET_ID,
    schemaVersion: 2,
    tableId: state.tableId,
    status: state.status,
    phase: state.phase,
    activeSeat: state.activeSeat,
    dealerSeat: state.dealerSeat,
    firstSeat: state.firstSeat,
    round: state.round,
    turnNumber: state.turnNumber,
    source: state.source,
    deckCount: state.deck.length,
    discard: state.discard.map((entry) => ({ ...entry })),
    seats,
    jokerHolderSeat:
      isOver || (viewerIndex !== null && viewerIndex === state.jokerHolderSeat)
        ? state.jokerHolderSeat
        : null,
    jokerCustody: disclosesCustody ? state.jokerCustody.map((entry) => ({ ...entry })) : null,
    deadlineAt: state.deadlineAt,
    version: state.version,
    seedCommit: state.seedCommit,
    seed: isOver ? state.seed : null,
    winnerSeat: state.winnerSeat,
    endReason: state.endReason,
    revealedHands: isOver ? redactedRevealedHands(state) : null,
    you: viewer
      ? {
          seatIndex: viewer.seatIndex,
          hand: [...viewer.hand],
          resources: { ...viewer.resources },
        }
      : null,
    pending: isViewerActive ? redactedPending(state.pending) : null,
    drawn: isViewerActive && state.drawn ? { ...state.drawn } : null,
    claim: redactedClaim(state, viewerIndex),
    negotiations: redactedNegotiations(state, viewerIndex),
    showdown: state.showdown ? redactedShowdown(state.showdown, viewerIndex, state.phase) : null,
  };
}

function pickNumber(payload: Payload, key: string): number | null {
  const value = payload[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function pickString(payload: Payload, key: string): string | null {
  const value = payload[key];
  return typeof value === 'string' ? value : null;
}

function pickBoolean(payload: Payload, key: string): boolean | null {
  const value = payload[key];
  return typeof value === 'boolean' ? value : null;
}

function pickStringArray(payload: Payload, key: string): string[] {
  const value = payload[key];
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function pickNumberArray(payload: Payload, key: string): number[] {
  const value = payload[key];
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is number => typeof item === 'number' && Number.isFinite(item));
}

function redactedShowdownChoices(value: unknown): Record<number, string> {
  if (!value || typeof value !== 'object') return {};
  const choices: Record<number, string> = {};
  for (const [seatKey, cardId] of Object.entries(value as Payload)) {
    const seat = Number(seatKey);
    if (Number.isInteger(seat) && typeof cardId === 'string') choices[seat] = cardId;
  }
  return choices;
}

function redactedConfig(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') return {};
  const config = value as Payload;
  return {
    minPlayers: pickNumber(config, 'minPlayers'),
    maxPlayers: pickNumber(config, 'maxPlayers'),
    turnSeconds: pickNumber(config, 'turnSeconds'),
    jokerSeeding: pickBoolean(config, 'jokerSeeding'),
  };
}

function redactedRevealedHandPayloads(value: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    if (!item || typeof item !== 'object') return { seat: null, status: null, hand: [] };
    const hand = item as Payload;
    return {
      seat: pickNumber(hand, 'seat'),
      status: pickString(hand, 'status'),
      hand: pickStringArray(hand, 'hand'),
    };
  });
}

function redactedJokerCustody(value: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    if (!item || typeof item !== 'object') {
      return { seq: null, fromSeat: null, toSeat: null, reason: null, turnNumber: null, at: null };
    }
    const entry = item as Payload;
    return {
      seq: pickNumber(entry, 'seq'),
      fromSeat: pickNumber(entry, 'fromSeat'),
      toSeat: pickNumber(entry, 'toSeat'),
      reason: pickString(entry, 'reason'),
      turnNumber: pickNumber(entry, 'turnNumber'),
      at: pickNumber(entry, 'at'),
    };
  });
}

/**
 * Claim judgement normally carries `{ seat, influenceBefore, influenceAfter }`
 * objects; void judgements carry bare seat numbers. Only seat identities are
 * public, never resource values.
 */
function redactedChallengerSeats(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const seats: number[] = [];
  for (const item of value) {
    if (typeof item === 'number' && Number.isFinite(item)) {
      seats.push(item);
      continue;
    }
    if (item && typeof item === 'object') {
      const seat = (item as Payload).seat;
      if (typeof seat === 'number' && Number.isFinite(seat)) seats.push(seat);
    }
  }
  return seats;
}

/**
 * Builds an event payload from an explicit allowlist. Raw payloads are never
 * spread, so an unexpected property added by a future caller cannot leak.
 */
function redactedEventPayload(event: V2GameEvent, viewerIndex: number | null): Record<string, unknown> {
  const payload = event.payload;

  switch (event.type) {
    case 'GAME_STARTED':
    case 'REMATCH_STARTED':
      return {
        config: redactedConfig(payload.config),
        dealerSeat: pickNumber(payload, 'dealerSeat'),
        firstSeat: pickNumber(payload, 'firstSeat'),
        seedCommit: pickString(payload, 'seedCommit'),
      };
    case 'HAND_DEALT':
      return {
        seat: pickNumber(payload, 'seat'),
        hand: pickStringArray(payload, 'hand'),
      };
    case 'TURN_STARTED':
      return {
        seat: pickNumber(payload, 'seat'),
        source: pickString(payload, 'source'),
        deadlineAt: pickNumber(payload, 'deadlineAt'),
        turnNumber: pickNumber(payload, 'turnNumber'),
      };
    case 'CARD_DRAWN':
      return {
        cardId: pickString(payload, 'cardId'),
        from: pickString(payload, 'from'),
        targetSeat: pickNumber(payload, 'targetSeat'),
        deckCount: pickNumber(payload, 'deckCount'),
        targetHandCount: pickNumber(payload, 'targetHandCount'),
      };
    case 'JOKER_DRAWN': {
      const holder = pickNumber(payload, 'seat');
      const holderView = viewerIndex !== null && holder === viewerIndex;
      return {
        source: pickString(payload, 'source'),
        // D-4 (owner-approved 2026-12-08): the holder sees their own identity;
        // the previous holder is never revealed to anyone.
        seat: holderView ? holder : null,
      };
    }
    case 'JOKER_TRANSFERRED': {
      // D-4 (owner-approved 2026-12-08): the transfer is publicly announced, but
      // no participant identity (fromSeat/toSeat/previousHolderSeat) is exposed.
      // The receiving player learns their own holder identity privately via the
      // viewer-specific state projection; the previous holder is never exposed.
      return {
        reason: pickString(payload, 'reason'),
      };
    }
    case 'PLAYER_ELIMINATED':
      return {
        seat: pickNumber(payload, 'seat'),
        reason: pickString(payload, 'reason'),
        discardedCards: pickStringArray(payload, 'discardedCards'),
      };
    case 'MATCH_DISCARDED':
      return {
        seat: pickNumber(payload, 'seat'),
        drawnCard: pickString(payload, 'drawnCard'),
        chosenCard: pickString(payload, 'chosenCard'),
        pairId: pickString(payload, 'pairId'),
      };
    case 'CARD_DISCARDED':
      return {
        seat: pickNumber(payload, 'seat'),
        cardId: pickString(payload, 'cardId'),
        reason: pickString(payload, 'reason'),
      };
    case 'TURN_ENDED':
      return {
        seat: pickNumber(payload, 'seat'),
        nextSeat: pickNumber(payload, 'nextSeat'),
      };
    case 'GAME_OVER': {
      // Hands and the seed are revealed only through this terminal event.
      const reason = pickString(payload, 'reason');
      // D-4 clarification (owner-approved 2026-12-09): custody history is
      // disclosed only for a normally completed game. ABANDONED and unknown
      // terminal reasons fail closed and expose null.
      return {
        winnerSeat: pickNumber(payload, 'winnerSeat'),
        reason,
        hands: redactedRevealedHandPayloads(payload.hands),
        jokerHolderSeat: pickNumber(payload, 'jokerHolderSeat'),
        jokerCustody: isV2NormalEndReason(reason) ? redactedJokerCustody(payload.jokerCustody) : null,
        seed: pickString(payload, 'seed'),
      };
    }
    case 'FORFEIT':
      return {
        seat: pickNumber(payload, 'seat'),
        reason: pickString(payload, 'reason'),
      };
    case 'ABILITY_USED':
      return {
        seat: pickNumber(payload, 'seat'),
        ability: pickString(payload, 'ability'),
        cardId: pickString(payload, 'cardId'),
      };
    case 'CLAIM_MADE':
      return {
        claimId: pickString(payload, 'claimId'),
        seat: pickNumber(payload, 'seat'),
        type: pickString(payload, 'type'),
        // D-2 (owner-approved 2026-12-08): the named card is hidden from everyone
        // except the claimant while the claim is active.
        cardId:
          viewerIndex !== null && pickNumber(payload, 'seat') === viewerIndex
            ? pickString(payload, 'cardId')
            : null,
      };
    case 'CLAIM_JUDGED':
      return {
        claimId: pickString(payload, 'claimId'),
        seat: pickNumber(payload, 'seat'),
        type: pickString(payload, 'type'),
        truthful: pickBoolean(payload, 'truthful'),
        outcome: pickString(payload, 'outcome'),
        reason: pickString(payload, 'reason'),
        at: pickNumber(payload, 'at'),
        challengers: redactedChallengerSeats(payload.challengers),
        // D-2 (owner-approved 2026-12-08): the named card becomes public at
        // judgment and stays in the (public) judged-claim history.
        cardId: pickString(payload, 'cardId'),
        // The drawn card itself stays private (A-4) unless separately approved.
        drawnCard: null,
      };
    case 'CHALLENGE':
      return {
        claimId: pickString(payload, 'claimId'),
        challengerSeat: pickNumber(payload, 'challengerSeat'),
        claimantSeat: pickNumber(payload, 'claimantSeat'),
      };
    case 'NEGOTIATION_PROPOSED':
    case 'NEGOTIATION_CONSENTED':
    case 'NEGOTIATION_DECLINED':
    case 'NEGOTIATION_EXPIRED':
    case 'NEGOTIATION_CANCELLED': {
      // N-7: participant-only. Even if a caller mislabels one of these events
      // PUBLIC, a non-participant gets an empty payload.
      const fromSeat = pickNumber(payload, 'fromSeat');
      const toSeat = pickNumber(payload, 'toSeat');
      const participant =
        viewerIndex !== null && (fromSeat === viewerIndex || toSeat === viewerIndex);
      if (!participant) return {};
      return {
        proposalId: pickString(payload, 'proposalId'),
        fromSeat,
        toSeat,
        offeredCard: pickString(payload, 'offeredCard'),
        requestedCard: pickString(payload, 'requestedCard'),
        turnNumber: pickNumber(payload, 'turnNumber'),
        at: pickNumber(payload, 'at'),
        reason: pickString(payload, 'reason'),
      };
    }
    case 'EXCHANGE':
      // N-7: the accepted exchange is public for occurrence and participants;
      // card identities are never part of this payload.
      return {
        proposalId: pickString(payload, 'proposalId'),
        fromSeat: pickNumber(payload, 'fromSeat'),
        toSeat: pickNumber(payload, 'toSeat'),
        turnNumber: pickNumber(payload, 'turnNumber'),
        at: pickNumber(payload, 'at'),
      };
    case 'EVENT_APPLIED': {
      // The six opaque random events are now implemented. Their public
      // presentation fields are exposed through an allowlist; an unknown or
      // malformed event name still fails closed (the D-10 handshake). Other
      // seats' resource totals are never disclosed — only the viewer's own
      // resulting total is returned.
      const eventName = pickString(payload, 'event');
      const publicEvents = new Set(['BOUNTY', 'DEBT', 'GUARD', 'WARD', 'COURT', 'FATE']);
      if (eventName === null || !publicEvents.has(eventName)) return {};
      const playerSeat = pickNumber(payload, 'playerSeat');
      const targetSeat = pickNumber(payload, 'targetSeat');
      const ownResult = viewerIndex !== null && playerSeat === viewerIndex;
      const ownTargetResult = viewerIndex !== null && targetSeat === viewerIndex;
      return {
        event: eventName,
        playerSeat,
        targetSeat,
        duration: pickString(payload, 'duration'),
        influenceGained: pickNumber(payload, 'influenceGained'),
        influenceLost: pickNumber(payload, 'influenceLost'),
        influenceAfter: ownResult ? pickNumber(payload, 'influenceAfter') : null,
        targetInfluenceAfter: ownTargetResult ? pickNumber(payload, 'targetInfluenceAfter') : null,
        guardExclude: pickBoolean(payload, 'guardExclude'),
        immuneToInfluenceLoss: pickBoolean(payload, 'immuneToInfluenceLoss'),
        skipNextSeat: pickBoolean(payload, 'skipNextSeat'),
      };
    }
    case 'SHOWDOWN_RESOLVED':
      // E5 (owner-approved): revealed selections stay public in the terminal
      // record. This event is only emitted after the reveal or at game over.
      return {
        winnerSeat: pickNumber(payload, 'winnerSeat'),
        contenders: pickNumberArray(payload, 'contenders'),
        choices: redactedShowdownChoices(payload.choices),
        reason: pickString(payload, 'reason'),
      };
    case 'SHOWDOWN_STARTED': {
      const holder = pickNumber(payload, 'jokerHolderSeat');
      const holderView = viewerIndex !== null && holder === viewerIndex;
      return {
        contenders: pickNumberArray(payload, 'contenders'),
        turnNumber: pickNumber(payload, 'turnNumber'),
        jokerHolderSeat: holderView ? holder : null,
      };
    }
    default:
      return {};
  }
}

/**
 * Filters and redacts a batch of v2 events for one viewer. Private events are
 * delivered only to their addressed seat; every surviving payload is rebuilt
 * from an allowlist so restricted fields cannot pass through.
 */
export function redactV2Events(
  events: readonly V2GameEvent[],
  viewerSeat: number | null,
): V2RedactedEvent[] {
  const viewerIndex =
    viewerSeat !== null && Number.isInteger(viewerSeat) && viewerSeat >= 0 ? viewerSeat : null;

  return events
    .filter(
      (event) =>
        event.visibility === 'PUBLIC' || (viewerIndex !== null && event.seat === viewerIndex),
    )
    .map((event) => ({
      seq: event.seq,
      type: event.type,
      visibility: event.visibility,
      seat: event.seat,
      payload: redactedEventPayload(event, viewerIndex),
    }));
}

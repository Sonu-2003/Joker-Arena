import type { CardId } from './cards.js';
import type { GameEvent, GameState, RedactedSeat, RedactedState } from './types.js';

/**
 * The only shape a client may receive. Opponent hands, the seed before game
 * over, and other players' private draw/pending data never enter this object.
 */
export function redactState(state: GameState, viewerSeat: number | null): RedactedState {
  const viewer = viewerSeat === null ? null : (state.seats[viewerSeat] ?? null);
  const isViewerActive = viewer?.status === 'ACTIVE' && viewer.seatIndex === state.activeSeat;
  const isOver = state.phase === 'GAME_OVER';

  const seats: RedactedSeat[] = state.seats
    .filter((seat) => seat.status !== 'EMPTY')
    .map((seat) => ({
      seatIndex: seat.seatIndex,
      name: seat.name,
      status: seat.status,
      handCount: seat.hand.length,
      isDealer: seat.seatIndex === state.dealerSeat,
      isActive: seat.seatIndex === state.activeSeat && state.phase !== 'GAME_OVER',
      eliminationReason: seat.eliminationReason,
    }));

  return {
    schemaVersion: 1,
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
      isOver || (viewerSeat !== null && viewerSeat === state.jokerHolderSeat)
        ? state.jokerHolderSeat
        : null,
    deadlineAt: state.deadlineAt,
    version: state.version,
    seedCommit: state.seedCommit,
    seed: isOver ? state.seed : null,
    winnerSeat: state.winnerSeat,
    endReason: state.endReason,
    revealedHands: isOver
      ? state.seats
          .filter((seat) => seat.status !== 'EMPTY')
          .map((seat) => ({ seat: seat.seatIndex, status: seat.status, hand: [...seat.hand] }))
      : null,
    you:
      viewer && viewer.status !== 'EMPTY'
        ? { seatIndex: viewer.seatIndex, hand: [...viewer.hand] }
        : null,
    pending:
      isViewerActive && state.pending
        ? { type: state.pending.type, options: [...state.pending.options] }
        : null,
    drawn: isViewerActive && state.drawn ? { ...state.drawn } : null,
  };
}

/** Private events are addressed to exactly one seat. Everything else is public. */
export function redactEvents(events: readonly GameEvent[], viewerSeat: number | null): GameEvent[] {
  return events
    .filter((event) => event.visibility === 'PUBLIC' || event.seat === viewerSeat)
    .map((event) => ({
      seq: event.seq,
      type: event.type,
      visibility: event.visibility,
      seat: event.seat,
      payload: { ...event.payload } as Record<string, unknown>,
    }));
}

/** Test and replay helper: every private hand is visible only after game over. */
export function hiddenCardIds(state: GameState, viewerSeat: number | null): CardId[] {
  const own = viewerSeat === null ? [] : (state.seats[viewerSeat]?.hand ?? []);
  return state.seats
    .filter((seat) => seat.seatIndex !== viewerSeat)
    .flatMap((seat) => seat.hand)
    .filter((cardId) => !own.includes(cardId));
}

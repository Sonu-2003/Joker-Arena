import { findMatchingCards, isJoker, JOKER_ID, type CardId } from './cards.js';
import { activeSeats, createSeats, dealGame, nextSeatIndex, SEAT_COUNT } from './deal.js';
import { assertInvariants } from './invariants.js';
import { commitSeed, generateSeed, normalizeSeed, SeededRng, toHex } from './rng.js';
import type {
  CreateGameInput,
  CreateGameResult,
  DiscardEntry,
  ErrorCode,
  GameAction,
  GameConfig,
  GameEvent,
  GameError,
  GameState,
  ReduceOptions,
  ReduceResult,
  RestartOptions,
  RestartResult,
} from './types.js';

const PRESENTATION_GRACE_SECONDS = 3;
const DEFAULT_CONFIG: GameConfig = {
  minPlayers: 3,
  maxPlayers: 8,
  turnSeconds: 45,
  jokerSeeding: true,
};

type DeepMutable<T> = T extends readonly (infer U)[]
  ? DeepMutable<U>[]
  : T extends object
    ? { -readonly [K in keyof T]: DeepMutable<T[K]> }
    : T;

type DraftState = DeepMutable<GameState>;

class Recorder {
  private next: number;
  readonly events: GameEvent[] = [];

  constructor(state: GameState) {
    this.next = state.eventSeq + 1;
  }

  emit(
    type: GameEvent['type'],
    visibility: GameEvent['visibility'],
    seat: number | null,
    payload: Record<string, unknown>,
  ): void {
    this.events.push({ seq: this.next, type, visibility, seat, payload });
    this.next += 1;
  }

  get lastSeq(): number {
    return this.next - 1;
  }
}

class Rejection extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

function rejection(code: ErrorCode, message: string): GameError {
  return { code, message };
}

function draftOf(state: GameState): DraftState {
  return structuredClone(state) as DraftState;
}

function seatAt(state: DraftState, seatIndex: number) {
  const seat = state.seats[seatIndex];
  if (!seat) throw new Error(`Missing seat ${seatIndex}`);
  return seat;
}

function deadline(now: number, config: GameConfig): number {
  return now + (config.turnSeconds + PRESENTATION_GRACE_SECONDS) * 1000;
}

function nextActive(state: DraftState, from: number): number {
  return nextSeatIndex(from, (seat) => seat.status === 'ACTIVE', state.seats);
}

function removeCard(hand: CardId[], cardId: CardId): boolean {
  const index = hand.indexOf(cardId);
  if (index === -1) return false;
  hand.splice(index, 1);
  return true;
}

function pushDiscard(
  state: DraftState,
  cardId: CardId,
  fromSeat: number,
  reason: DiscardEntry['reason'],
  at: number,
  pairId: string | null,
): void {
  state.discard.push({ cardId, fromSeat, reason, at, pairId });
}

function eliminateSeat(
  state: DraftState,
  seatIndex: number,
  reason: 'ZERO_CARDS' | 'JOKER_TAKEN' | 'FORFEIT',
  recorder: Recorder,
  at: number,
): CardId[] {
  const seat = seatAt(state, seatIndex);
  const discarded = [...seat.hand];
  for (const cardId of discarded) {
    pushDiscard(state, cardId, seatIndex, reason === 'FORFEIT' ? 'FORFEIT' : 'ELIMINATION', at, null);
  }
  seat.hand = [];
  seat.status = reason === 'FORFEIT' ? 'LEFT' : 'ELIMINATED';
  seat.eliminatedAt = at;
  seat.eliminationReason = reason;
  if (state.jokerHolderSeat === seatIndex) state.jokerHolderSeat = null;

  recorder.emit('PLAYER_ELIMINATED', 'PUBLIC', null, {
    seat: seatIndex,
    reason,
    discardedCards: discarded,
  });
  return discarded;
}

function revealedHands(state: DraftState): Array<{ seat: number; status: string; hand: CardId[] }> {
  return state.seats
    .filter((seat) => seat.status !== 'EMPTY')
    .map((seat) => ({ seat: seat.seatIndex, status: seat.status, hand: [...seat.hand] }));
}

function gameOverPayload(state: DraftState): Record<string, unknown> {
  return {
    winnerSeat: state.winnerSeat,
    reason: state.endReason,
    hands: revealedHands(state),
    jokerHolderSeat: state.jokerHolderSeat,
    seed: state.seed,
  };
}

function endGame(
  state: DraftState,
  recorder: Recorder,
  winnerSeat: number | null,
  reason: GameState['endReason'],
): void {
  if (state.phase === 'GAME_OVER') return;

  if (winnerSeat !== null && state.drawn && state.drawn.cardId !== JOKER_ID) {
    seatAt(state, winnerSeat).hand.push(state.drawn.cardId);
    state.drawn = null;
  }

  state.phase = 'GAME_OVER';
  state.status = reason === 'ABANDONED' ? 'ABANDONED' : 'FINISHED';
  state.winnerSeat = winnerSeat;
  state.endReason = reason;
  state.pending = null;
  state.deadlineAt = null;
  recorder.emit('GAME_OVER', 'PUBLIC', null, gameOverPayload(state));
}

/**
 * Victory is idempotent and checked after every elimination, Joker transfer,
 * and discard. The coda is a recovery path for a one-player-no-Joker state.
 */
function checkVictory(state: DraftState, recorder: Recorder): boolean {
  if (state.phase === 'GAME_OVER') return true;

  const active = activeSeats(state.seats);

  if (active.length === 0) {
    endGame(state, recorder, null, 'DRAW');
    return true;
  }

  if (active.length > 1) return false;

  const winner = active[0];
  if (!winner) return false;

  if (winner.hand.includes(JOKER_ID)) {
    state.jokerHolderSeat = winner.seatIndex;
    endGame(state, recorder, winner.seatIndex, 'LAST_WITH_JOKER');
    return true;
  }

  const deckIndex = state.deck.indexOf(JOKER_ID);
  if (deckIndex !== -1) {
    state.deck.splice(deckIndex, 1);
    seatAt(state, winner.seatIndex).hand.push(JOKER_ID);
    state.jokerHolderSeat = winner.seatIndex;
    recorder.emit('JOKER_TRANSFERRED', 'PUBLIC', null, {
      fromSeat: null,
      toSeat: winner.seatIndex,
      reason: 'CODA',
    });
    endGame(state, recorder, winner.seatIndex, 'LAST_WITH_JOKER');
    return true;
  }

  for (const seat of state.seats) {
    if (seat.seatIndex === winner.seatIndex) continue;
    const jokerIndex = seat.hand.indexOf(JOKER_ID);
    if (jokerIndex === -1) continue;
    seat.hand.splice(jokerIndex, 1);
    seatAt(state, winner.seatIndex).hand.push(JOKER_ID);
    state.jokerHolderSeat = winner.seatIndex;
    recorder.emit('JOKER_TRANSFERRED', 'PUBLIC', null, {
      fromSeat: seat.seatIndex,
      toSeat: winner.seatIndex,
      reason: 'CODA',
    });
    endGame(state, recorder, winner.seatIndex, 'LAST_WITH_JOKER');
    return true;
  }

  endGame(state, recorder, null, 'DRAW');
  return true;
}

function startNextTurn(state: DraftState, recorder: Recorder, at: number): void {
  const from = state.activeSeat;
  const next = nextActive(state, from);
  if (next === -1) {
    checkVictory(state, recorder);
    if (state.phase !== 'GAME_OVER') endGame(state, recorder, null, 'DRAW');
    return;
  }

  recorder.emit('TURN_ENDED', 'PUBLIC', null, { seat: from, nextSeat: next });

  if (next <= from) state.round += 1;
  state.activeSeat = next;
  state.turnNumber += 1;
  state.source = state.deck.length > 0 ? 'DECK' : 'HAND';
  state.phase = state.deck.length > 0 ? 'AWAITING_DRAW' : 'AWAITING_TARGET';
  state.drawn = null;
  state.pending = null;
  state.deadlineAt = deadline(at, state.config);

  recorder.emit('TURN_STARTED', 'PUBLIC', null, {
    seat: next,
    source: state.source,
    deadlineAt: state.deadlineAt,
    turnNumber: state.turnNumber,
  });
}

function afterDiscard(state: DraftState, recorder: Recorder, at: number): void {
  const seat = seatAt(state, state.activeSeat);
  if (seat.hand.length === 0) {
    eliminateSeat(state, seat.seatIndex, 'ZERO_CARDS', recorder, at);
  }
  if (checkVictory(state, recorder)) return;
  startNextTurn(state, recorder, at);
}

function discardPair(
  state: DraftState,
  seatIndex: number,
  drawnCard: CardId,
  chosenCard: CardId,
  recorder: Recorder,
  at: number,
): void {
  const seat = seatAt(state, seatIndex);
  if (!removeCard(seat.hand, chosenCard)) throw new Error('Chosen match left the hand');

  const pairId = `pair-${state.turnNumber}-${state.version + 1}-${recorder.lastSeq + 1}`;
  pushDiscard(state, drawnCard, seatIndex, 'MATCH', at, pairId);
  pushDiscard(state, chosenCard, seatIndex, 'MATCH', at, pairId);
  state.drawn = null;

  recorder.emit('MATCH_DISCARDED', 'PUBLIC', null, {
    seat: seatIndex,
    drawnCard,
    chosenCard,
    pairId,
  });

  afterDiscard(state, recorder, at);
}

function resolveNormalDraw(
  state: DraftState,
  seatIndex: number,
  drawnCard: CardId,
  recorder: Recorder,
  at: number,
): void {
  const hand = seatAt(state, seatIndex).hand;
  const matches = findMatchingCards(hand, drawnCard);

  if (matches.length === 0) {
    state.phase = 'AWAITING_DISCARD';
    state.pending = {
      type: 'DISCARD',
      options: [...hand.filter((cardId) => !isJoker(cardId)), drawnCard],
    };
    return;
  }

  const firstMatch = matches[0];
  if (matches.length === 1 && firstMatch !== undefined) {
    discardPair(state, seatIndex, drawnCard, firstMatch, recorder, at);
    return;
  }

  state.phase = 'AWAITING_MATCH';
  state.pending = { type: 'MATCH', options: matches };
}

function openJokerDiscard(state: DraftState, seatIndex: number, recorder: Recorder, at: number): void {
  const hand = seatAt(state, seatIndex).hand;
  const options = hand.filter((cardId) => !isJoker(cardId));
  if (options.length === 0) {
    startNextTurn(state, recorder, at);
    return;
  }
  state.phase = 'AWAITING_DISCARD';
  state.pending = { type: 'DISCARD', options };
}

function drawFromDeck(
  state: DraftState,
  seatIndex: number,
  recorder: Recorder,
  at: number,
): void {
  const card = state.deck.pop();
  if (card === undefined) throw new Error('Deck draw on an empty deck');
  state.drawn = { cardId: card, from: 'DECK', targetSeat: null };

  recorder.emit('CARD_DRAWN', 'PRIVATE', seatIndex, {
    cardId: card,
    from: 'DECK',
    targetSeat: null,
    deckCount: state.deck.length,
  });

  if (!isJoker(card)) {
    resolveNormalDraw(state, seatIndex, card, recorder, at);
    return;
  }

  seatAt(state, seatIndex).hand.push(card);
  state.drawn = null;
  state.jokerHolderSeat = seatIndex;

  recorder.emit('JOKER_DRAWN', 'PUBLIC', null, {
    seat: seatIndex,
    previousHolderSeat: null,
    source: 'DECK',
  });

  if (checkVictory(state, recorder)) return;
  openJokerDiscard(state, seatIndex, recorder, at);
}

function drawFromHand(
  state: DraftState,
  seatIndex: number,
  targetSeat: number,
  recorder: Recorder,
  at: number,
  rng: SeededRng,
): void {
  const target = seatAt(state, targetSeat);
  if (target.status !== 'ACTIVE') throw new Error('Target is not active');
  if (targetSeat === seatIndex) throw new Error('Self-target');
  if (target.hand.length === 0) throw new Error('Target has no cards');

  const index = rng.nextInt(target.hand.length);
  const card = target.hand[index];
  if (card === undefined) throw new Error('Target hand index out of bounds');
  target.hand.splice(index, 1);

  state.drawn = { cardId: card, from: 'HAND', targetSeat };

  recorder.emit('CARD_DRAWN', 'PRIVATE', seatIndex, {
    cardId: card,
    from: 'HAND',
    targetSeat,
    targetHandCount: target.hand.length,
  });

  if (isJoker(card)) {
    seatAt(state, seatIndex).hand.push(card);
    state.drawn = null;
    state.jokerHolderSeat = seatIndex;

    recorder.emit('JOKER_DRAWN', 'PUBLIC', null, {
      seat: seatIndex,
      previousHolderSeat: targetSeat,
      source: 'HAND',
    });

    eliminateSeat(state, targetSeat, 'JOKER_TAKEN', recorder, at);

    if (checkVictory(state, recorder)) return;
    openJokerDiscard(state, seatIndex, recorder, at);
    return;
  }

  if (target.hand.length === 0) {
    // The drawer still resolves the drawn card. Victory is checked after that
    // resolution, so the literal double-elimination line can produce a draw.
    eliminateSeat(state, targetSeat, 'ZERO_CARDS', recorder, at);
  }

  resolveNormalDraw(state, seatIndex, card, recorder, at);
}

function chooseMatch(
  state: DraftState,
  seatIndex: number,
  cardId: CardId,
  recorder: Recorder,
  at: number,
): void {
  const pending = state.pending;
  const drawn = state.drawn;
  if (!pending || pending.type !== 'MATCH' || !drawn) throw new Error('No match choice is pending');
  if (!pending.options.includes(cardId)) throw new Error('Card is not a match option');

  discardPair(state, seatIndex, drawn.cardId, cardId, recorder, at);
}

function chooseDiscard(
  state: DraftState,
  seatIndex: number,
  cardId: CardId,
  recorder: Recorder,
  at: number,
): void {
  const pending = state.pending;
  if (!pending || pending.type !== 'DISCARD') throw new Error('No discard choice is pending');
  if (!pending.options.includes(cardId)) throw new Error('Card is not a discard option');
  if (isJoker(cardId)) throw new Error('The Joker cannot be discarded');

  const seat = seatAt(state, seatIndex);
  const drawn = state.drawn;

  if (drawn && drawn.cardId === cardId) {
    pushDiscard(state, cardId, seatIndex, 'NO_MATCH', at, null);
    state.drawn = null;
  } else {
    if (!removeCard(seat.hand, cardId)) throw new Error('Discard left the hand');
    if (drawn) seat.hand.push(drawn.cardId);
    pushDiscard(state, cardId, seatIndex, 'NO_MATCH', at, null);
    state.drawn = null;
  }

  recorder.emit('CARD_DISCARDED', 'PUBLIC', null, {
    seat: seatIndex,
    cardId,
    reason: 'NO_MATCH',
  });

  afterDiscard(state, recorder, at);
}

function forfeit(
  state: DraftState,
  seatIndex: number,
  recorder: Recorder,
  at: number,
): void {
  const seat = seatAt(state, seatIndex);
  const wasActive = state.activeSeat === seatIndex;
  const heldJoker = seat.hand.includes(JOKER_ID);
  let receiver = -1;

  if (heldJoker) {
    receiver = nextActive(state, seatIndex);
    removeCard(seat.hand, JOKER_ID);
    state.jokerHolderSeat = null;
  }

  eliminateSeat(state, seatIndex, 'FORFEIT', recorder, at);

  if (heldJoker) {
    if (receiver === -1) {
      // The table is void. Keep the unique Joker accounted for in limbo so card
      // conservation still holds; nobody may act on this state again.
      state.drawn = { cardId: JOKER_ID, from: 'DECK', targetSeat: null };
      endGame(state, recorder, null, 'ABANDONED');
      return;
    }
    const receiverSeat = seatAt(state, receiver);
    receiverSeat.hand.push(JOKER_ID);
    state.jokerHolderSeat = receiver;
    recorder.emit('JOKER_TRANSFERRED', 'PUBLIC', null, {
      fromSeat: seatIndex,
      toSeat: receiver,
      reason: 'FORFEIT',
    });
  }

  if (activeSeats(state.seats).length === 0) {
    endGame(state, recorder, null, 'ABANDONED');
    return;
  }

  if (checkVictory(state, recorder)) return;

  if (wasActive) startNextTurn(state, recorder, at);
}

function commit(state: GameState, draft: DraftState, recorder: Recorder): ReduceResult {
  draft.version = state.version + 1;
  draft.eventSeq = recorder.lastSeq;
  const next = draft as unknown as GameState;
  assertInvariants(next);
  return { ok: true, state: next, events: recorder.events };
}

export function createGame(input: CreateGameInput): CreateGameResult {
  const now = input.now ?? 0;
  const players = input.players;

  if (players.length < DEFAULT_CONFIG.minPlayers || players.length > DEFAULT_CONFIG.maxPlayers) {
    return { ok: false, error: { code: 'INVALID_CONFIG', message: 'A table needs 3 to 8 players' } };
  }

  const config: GameConfig = { ...DEFAULT_CONFIG, ...input.config };
  if (
    config.minPlayers < 3 ||
    config.maxPlayers > SEAT_COUNT ||
    config.minPlayers > config.maxPlayers ||
    ![30, 45, 60, 90].includes(config.turnSeconds)
  ) {
    return { ok: false, error: { code: 'INVALID_CONFIG', message: 'Invalid table configuration' } };
  }

  let seed: Uint8Array;
  try {
    seed = normalizeSeed(input.seed ?? generateSeed());
  } catch (error) {
    return {
      ok: false,
      error: { code: 'INVALID_SEED', message: error instanceof Error ? error.message : 'Invalid seed' },
    };
  }

  let seats;
  try {
    seats = createSeats(players);
  } catch (error) {
    return {
      ok: false,
      error: {
        code: 'INVALID_PLAYERS',
        message: error instanceof Error ? error.message : 'Invalid players',
      },
    };
  }

  const rng = new SeededRng(seed);
  let dealt;
  try {
    dealt = dealGame(seats, config, rng);
  } catch (error) {
    return {
      ok: false,
      error: {
        code: 'INVALID_PLAYERS',
        message: error instanceof Error ? error.message : 'Deal failed',
      },
    };
  }

  const source = dealt.deck.length > 0 ? 'DECK' : 'HAND';
  const state: GameState = {
    schemaVersion: 1,
    tableId: input.tableId ?? 'local-table',
    status: 'PLAYING',
    config,
    seats: dealt.seats,
    dealerSeat: dealt.dealerSeat,
    firstSeat: dealt.firstSeat,
    activeSeat: dealt.firstSeat,
    round: 1,
    turnNumber: 1,
    phase: source === 'DECK' ? 'AWAITING_DRAW' : 'AWAITING_TARGET',
    source,
    deck: dealt.deck,
    discard: [],
    jokerHolderSeat: dealt.jokerHolderSeat === -1 ? null : dealt.jokerHolderSeat,
    drawn: null,
    pending: null,
    deadlineAt: deadline(now, config),
    version: 0,
    eventSeq: 0,
    seed: toHex(seed),
    seedCommit: commitSeed(seed),
    rngCursor: rng.cursor,
    winnerSeat: null,
    endReason: null,
    createdAt: now,
  };

  const recorder = new Recorder(state);
  for (const seat of state.seats) {
    if (seat.status !== 'EMPTY') {
      recorder.emit('HAND_DEALT', 'PRIVATE', seat.seatIndex, {
        seat: seat.seatIndex,
        hand: [...seat.hand],
      });
    }
  }
  recorder.emit('GAME_STARTED', 'PUBLIC', null, {
    config,
    dealerSeat: state.dealerSeat,
    firstSeat: state.firstSeat,
    seedCommit: state.seedCommit,
  });
  recorder.emit('TURN_STARTED', 'PUBLIC', null, {
    seat: state.activeSeat,
    source: state.source,
    deadlineAt: state.deadlineAt,
    turnNumber: state.turnNumber,
  });

  const started: GameState = { ...state, eventSeq: recorder.lastSeq };
  try {
    assertInvariants(started);
  } catch (error) {
    return {
      ok: false,
      error: {
        code: 'ILLEGAL_ACTION',
        message: error instanceof Error ? error.message : 'Start-game invariant failed',
      },
    };
  }
  return { ok: true, state: started, events: recorder.events };
}

export function restartGame(state: GameState, options: RestartOptions = {}): RestartResult {
  if (state.phase !== 'GAME_OVER') {
    return { ok: false, error: { code: 'WRONG_PHASE', message: 'A rematch starts after the game ends' } };
  }

  const now = options.now ?? 0;
  let seed: Uint8Array;
  try {
    seed = normalizeSeed(options.seed ?? generateSeed());
  } catch (error) {
    return {
      ok: false,
      error: { code: 'INVALID_SEED', message: error instanceof Error ? error.message : 'Invalid seed' },
    };
  }

  const seats = state.seats.map((seat) =>
    seat.playerId === null
      ? seat
      : {
          ...seat,
          status: 'ACTIVE' as const,
          hand: [] as CardId[],
          eliminatedAt: null,
          eliminationReason: null,
        },
  );

  const rng = new SeededRng(seed);
  let dealt;
  try {
    dealt = dealGame(seats, state.config, rng);
  } catch (error) {
    return {
      ok: false,
      error: {
        code: 'INVALID_PLAYERS',
        message: error instanceof Error ? error.message : 'Rematch deal failed',
      },
    };
  }

  const source = dealt.deck.length > 0 ? 'DECK' : 'HAND';
  const draft: DraftState = {
    ...(structuredClone(state) as DraftState),
    tableId: options.tableId ?? state.tableId,
    status: 'PLAYING',
    seats: dealt.seats.map((seat) => ({ ...seat, hand: [...seat.hand] })),
    dealerSeat: dealt.dealerSeat,
    firstSeat: dealt.firstSeat,
    activeSeat: dealt.firstSeat,
    round: 1,
    turnNumber: 1,
    phase: source === 'DECK' ? 'AWAITING_DRAW' : 'AWAITING_TARGET',
    source,
    deck: dealt.deck,
    discard: [],
    jokerHolderSeat: dealt.jokerHolderSeat === -1 ? null : dealt.jokerHolderSeat,
    drawn: null,
    pending: null,
    deadlineAt: deadline(now, state.config),
    version: state.version + 1,
    seed: toHex(seed),
    seedCommit: commitSeed(seed),
    rngCursor: rng.cursor,
    winnerSeat: null,
    endReason: null,
  };

  const recorder = new Recorder(state);
  recorder.emit('REMATCH_STARTED', 'PUBLIC', null, {
    seedCommit: draft.seedCommit,
    dealerSeat: draft.dealerSeat,
  });
  for (const seat of draft.seats) {
    if (seat.status !== 'EMPTY') {
      recorder.emit('HAND_DEALT', 'PRIVATE', seat.seatIndex, {
        seat: seat.seatIndex,
        hand: [...seat.hand],
      });
    }
  }
  recorder.emit('TURN_STARTED', 'PUBLIC', null, {
    seat: draft.activeSeat,
    source: draft.source,
    deadlineAt: draft.deadlineAt,
    turnNumber: draft.turnNumber,
  });
  draft.eventSeq = recorder.lastSeq;

  try {
    assertInvariants(draft as unknown as GameState);
  } catch (error) {
    return {
      ok: false,
      error: {
        code: 'ILLEGAL_ACTION',
        message: error instanceof Error ? error.message : 'Rematch invariant failed',
      },
    };
  }

  return { ok: true, state: draft as unknown as GameState, events: recorder.events };
}

export function reduce(state: GameState, action: GameAction, options: ReduceOptions = {}): ReduceResult {
  if (action.expectedVersion !== state.version) {
    return {
      ok: false,
      error: { code: 'STALE_STATE', message: `Expected version ${state.version}` },
    };
  }

  if (state.phase === 'GAME_OVER') {
    return { ok: false, error: { code: 'WRONG_PHASE', message: 'The game is over' } };
  }

  const actor = state.seats.find((seat) => seat.playerId === action.playerId);
  if (!actor) {
    return { ok: false, error: { code: 'NOT_IN_TABLE', message: 'Player is not at this table' } };
  }
  if (actor.status !== 'ACTIVE') {
    return { ok: false, error: { code: 'ILLEGAL_ACTION', message: 'Eliminated players cannot act' } };
  }

  const at = options.now ?? 0;

  try {
    const draft = draftOf(state);
    const recorder = new Recorder(state);
    const seatIndex = draft.seats.find((seat) => seat.playerId === action.playerId)?.seatIndex;
    if (seatIndex === undefined) throw new Rejection('NOT_IN_TABLE', 'Player is not at this table');

    if (action.type === 'FORFEIT') {
      forfeit(draft, seatIndex, recorder, at);
      return commit(state, draft, recorder);
    }

    if (draft.activeSeat !== seatIndex) {
      return { ok: false, error: { code: 'NOT_YOUR_TURN', message: 'Wait for your turn' } };
    }

    const rng = new SeededRng(normalizeSeed(state.seed), state.rngCursor);

    switch (action.type) {
      case 'DRAW_FROM_DECK': {
        if (state.phase !== 'AWAITING_DRAW') {
          return { ok: false, error: { code: 'WRONG_PHASE', message: 'A deck draw is not legal now' } };
        }
        if (state.deck.length === 0) {
          return { ok: false, error: { code: 'DECK_EMPTY', message: 'Draw from a hand instead' } };
        }
        drawFromDeck(draft, seatIndex, recorder, at);
        break;
      }
      case 'DRAW_FROM_HAND': {
        if (state.phase !== 'AWAITING_TARGET') {
          return { ok: false, error: { code: 'WRONG_PHASE', message: 'A hand draw is not legal now' } };
        }
        if (state.deck.length > 0) {
          return { ok: false, error: { code: 'DECK_NOT_EMPTY', message: 'Draw from the deck first' } };
        }
        const target = draft.seats[action.targetSeat];
        if (!target || target.status !== 'ACTIVE' || target.seatIndex === seatIndex || target.hand.length === 0) {
          return { ok: false, error: { code: 'TARGET_INVALID', message: 'Choose an active opponent with cards' } };
        }
        drawFromHand(draft, seatIndex, action.targetSeat, recorder, at, rng);
        break;
      }
      case 'CHOOSE_MATCH': {
        if (state.phase !== 'AWAITING_MATCH') {
          return { ok: false, error: { code: 'WRONG_PHASE', message: 'There is no match to choose' } };
        }
        if (!state.pending || state.pending.type !== 'MATCH' || !state.pending.options.includes(action.cardId)) {
          return { ok: false, error: { code: 'CARD_NOT_AN_OPTION', message: 'Choose one of the offered matches' } };
        }
        chooseMatch(draft, seatIndex, action.cardId, recorder, at);
        break;
      }
      case 'CHOOSE_DISCARD': {
        if (state.phase !== 'AWAITING_DISCARD') {
          return { ok: false, error: { code: 'WRONG_PHASE', message: 'There is no discard to choose' } };
        }
        if (!state.pending || state.pending.type !== 'DISCARD' || !state.pending.options.includes(action.cardId)) {
          return { ok: false, error: { code: 'CARD_NOT_AN_OPTION', message: 'Choose one of the offered discards' } };
        }
        if (isJoker(action.cardId)) {
          return { ok: false, error: { code: 'ILLEGAL_ACTION', message: 'The Joker cannot be discarded' } };
        }
        chooseDiscard(draft, seatIndex, action.cardId, recorder, at);
        break;
      }
    }

    draft.rngCursor = rng.cursor;
    return commit(state, draft, recorder);
  } catch (error) {
    if (error instanceof Rejection) {
      return { ok: false, error: rejection(error.code, error.message) };
    }
    throw error;
  }
}

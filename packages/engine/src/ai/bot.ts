/**
 * Deterministic single-player AI for the v2 Joker's Table ruleset.
 *
 * Design contract:
 * - A bot never reads hidden information. `decideBotIntent` takes a
 *   `V2RedactedState` produced for the bot's own seat, so opponent hands,
 *   private resources, sealed showdown choices and unresolved claim cards are
 *   structurally absent.
 * - Every action is a plain `V2Action` resolved through the same `reduceV2`
 *   function the multiplayer server uses. The bot cannot mutate state directly.
 * - All variation comes from a seeded `SeededRng` derived from the game seed and
 *   the current version, so replays are reproducible. No `Math.random()` or
 *   `Date.now()` participates in a decision.
 */

import type { CardId } from '../cards.js';
import { isJoker, JOKER_ID, rankOf, RANKS } from '../cards.js';
import { normalizeSeed, SeededRng } from '../rng.js';
import type {
  V2Action,
  V2AbilityId,
  V2ClaimType,
  V2CreateGameInput,
  V2GameEvent,
  V2GameState,
  V2NewPlayer,
} from '../v2/v2types.js';
import { redactV2State, type V2RedactedState } from '../v2/v2redact.js';
import { reduceV2 } from '../v2/v2engine.js';

/** The intent surface the bot can produce. `PROPOSE_NEGOTIATION` is omitted:
 *  naming a hidden card would be a blind guess, so the AI only *answers*
 *  exchanges instead of originating them. */
export type BotIntent =
  | { readonly type: 'DRAW_FROM_DECK' }
  | { readonly type: 'DRAW_FROM_HAND'; readonly targetSeat: number }
  | { readonly type: 'CHOOSE_MATCH'; readonly cardId: CardId }
  | { readonly type: 'CHOOSE_DISCARD'; readonly cardId: CardId }
  | { readonly type: 'DECLARE_CLAIM'; readonly claimType: V2ClaimType; readonly cardId?: CardId }
  | { readonly type: 'CHALLENGE'; readonly claimId?: string }
  | {
      readonly type: 'PLAY_ABILITY';
      readonly ability: V2AbilityId;
      readonly targetSeat?: number;
      readonly targetCard?: CardId;
    }
  | {
      readonly type: 'RESPOND_NEGOTIATION';
      readonly proposalId: string;
      readonly response: 'ACCEPT' | 'DECLINE';
      readonly returnCardId?: CardId;
    }
  | { readonly type: 'SUBMIT_SHOWDOWN_CHOICE'; readonly cardId: CardId }
  | { readonly type: 'FORFEIT' };

export type BotStepResult = {
  readonly state: V2GameState;
  readonly events: readonly V2GameEvent[];
  /** True when the step committed one bot action. */
  readonly acted: boolean;
  /** True when the bot cannot continue until the human acts or responds. */
  readonly waitingForHuman: boolean;
  /** Present only when no action (primary or fallback) could be resolved. */
  readonly error?: string;
};

/** Rank order used for every "is this card better?" comparison. Jokers: -1. */
function rankValue(cardId: CardId): number {
  const rank = rankOf(cardId);
  return rank === null ? -1 : RANKS.indexOf(rank);
}

function lowestByRank(cards: readonly CardId[]): CardId | null {
  let best: CardId | null = null;
  for (const card of cards) {
    if (best === null || rankValue(card) < rankValue(best)) best = card;
  }
  return best;
}

function activeOpponents(view: V2RedactedState, seat: number) {
  return view.seats
    .filter((entry) => entry.status === 'ACTIVE' && entry.seatIndex !== seat && entry.handCount > 0)
    .slice()
    .sort((a, b) => a.handCount - b.handCount || a.seatIndex - b.seatIndex);
}

/**
 * Core priority policy. The order is deliberate:
 *  1. sealed showdown selection (highest card; the Joker holder takes the Joker)
 *  2. answer an open exchange
 *  3. pre-draw challenge, then a conservative KEEP claim
 *  4. match the forced pair
 *  5. discard the drawn card unless a weaker hand card can be shed instead
 *  6. draw from the deck, or steal from the smallest opposing hand
 */
export function decideBotIntent(view: V2RedactedState, seat: number, rng: SeededRng): BotIntent {
  const you = view.you;
  if (!you || you.seatIndex !== seat) return { type: 'FORFEIT' };

  // 1. Final Showdown: choose in secret. Holding the Joker is a guaranteed win.
  if (view.phase === 'SHOWDOWN_SETUP' && view.showdown?.contenders.includes(seat)) {
    if (view.jokerHolderSeat === seat && you.hand.includes(JOKER_ID)) {
      return { type: 'SUBMIT_SHOWDOWN_CHOICE', cardId: JOKER_ID };
    }
    const nonJoker = you.hand.filter((card) => !isJoker(card));
    const best = nonJoker.slice().sort((a, b) => rankValue(b) - rankValue(a) || a.localeCompare(b))[0];
    if (best !== undefined) return { type: 'SUBMIT_SHOWDOWN_CHOICE', cardId: best };
    return { type: 'FORFEIT' };
  }

  // 2. Answer an exchange addressed to this bot.
  const proposal = view.negotiations.find(
    (entry) => entry.status === 'PENDING' && entry.toSeat === seat,
  );
  if (proposal) {
    const wanted = proposal.requestedCard;
    if (!wanted) return { type: 'RESPOND_NEGOTIATION', proposalId: proposal.proposalId, response: 'DECLINE' };
    const offered = proposal.offeredCard;
    const acceptable =
      offered !== null && !isJoker(offered) && rankValue(offered) >= rankValue(wanted);
    return acceptable
      ? {
          type: 'RESPOND_NEGOTIATION',
          proposalId: proposal.proposalId,
          response: 'ACCEPT',
          returnCardId: wanted,
        }
      : { type: 'RESPOND_NEGOTIATION', proposalId: proposal.proposalId, response: 'DECLINE' };
  }

  const preDraw = view.phase === 'AWAITING_DRAW' || view.phase === 'AWAITING_TARGET';
  if (preDraw) {
    const influence = you.resources.influence;
    // 3a. Challenge a suspicious opposing claim only while it is still open.
    if (
      view.claim !== null &&
      view.claim.seat !== seat &&
      !view.claim.challengers.includes(seat) &&
      influence >= 1 &&
      rng.nextInt(100) < 25
    ) {
      return {
        type: 'CHALLENGE',
        ...(view.claim.claimId ? { claimId: view.claim.claimId } : {}),
      };
    }
    // 3b. A conservative KEEP claim: only when Influence is comfortable. The
    // discard policy below then keeps the drawn card so the claim stays true.
    if (view.claim === null && influence >= 2 && rng.nextInt(100) < 20) {
      return { type: 'DECLARE_CLAIM', claimType: 'KEEP' };
    }
  }

  // 4. A forced match: every option shares the drawn rank, so pick the weakest
  // identity deterministically. (A one-card hand cannot be saved by the Ace.)
  if (view.phase === 'AWAITING_MATCH') {
    const options = view.pending?.type === 'MATCH' ? view.pending.options : [];
    const choice = lowestByRank(options);
    return choice ? { type: 'CHOOSE_MATCH', cardId: choice } : { type: 'FORFEIT' };
  }

  // 5. Discard: keep a truthful KEEP claim alive, otherwise keep the better of
  // the drawn card and the weakest hand card.
  if (view.phase === 'AWAITING_DISCARD') {
    const options = view.pending?.type === 'DISCARD' ? view.pending.options : [];
    if (options.length === 0) return { type: 'FORFEIT' };
    const drawn = view.drawn?.cardId ?? null;
    const handOptions = options.filter((cardId) => you.hand.includes(cardId));
    const keepClaim = view.claim?.seat === seat && view.claim.type === 'KEEP';
    const drawnOffered = drawn !== null && options.includes(drawn);

    if (keepClaim && drawnOffered && handOptions.length > 0) {
      const shed = lowestByRank(handOptions);
      if (shed) return { type: 'CHOOSE_DISCARD', cardId: shed };
    }
    if (drawnOffered && drawn) {
      const shed = lowestByRank(handOptions);
      if (shed !== null && rankValue(shed) < rankValue(drawn)) {
        return { type: 'CHOOSE_DISCARD', cardId: shed };
      }
      return { type: 'CHOOSE_DISCARD', cardId: drawn };
    }
    const shed = lowestByRank(options);
    return shed ? { type: 'CHOOSE_DISCARD', cardId: shed } : { type: 'FORFEIT' };
  }

  // 6. Draw.
  if (view.phase === 'AWAITING_DRAW' && view.deckCount > 0) {
    return { type: 'DRAW_FROM_DECK' };
  }
  if (view.phase === 'AWAITING_TARGET' || view.phase === 'AWAITING_DRAW') {
    const target = activeOpponents(view, seat)[0];
    if (target) return { type: 'DRAW_FROM_HAND', targetSeat: target.seatIndex };
  }

  return { type: 'FORFEIT' };
}

/** Builds a full `V2Action` (player identity + optimistic version) from an intent. */
export function toV2Action(state: V2GameState, seat: number, intent: BotIntent): V2Action {
  const playerId = state.seats[seat]?.playerId;
  if (!playerId) throw new Error(`Seat ${seat} has no player`);
  return { playerId, expectedVersion: state.version, ...intent } as V2Action;
}

/**
 * Fallback intents tried only when the primary decision is rejected (for
 * example a hand-draw target whose every card is reserved by an exchange).
 * They are ordered from most to least useful; `FORFEIT` is the final resort.
 */
function fallbackIntents(view: V2RedactedState, seat: number): BotIntent[] {
  const intents: BotIntent[] = [];
  if (view.phase === 'AWAITING_DRAW' && view.deckCount > 0) {
    intents.push({ type: 'DRAW_FROM_DECK' });
  }
  if (view.phase === 'AWAITING_TARGET' || view.phase === 'AWAITING_DRAW') {
    for (const target of activeOpponents(view, seat)) {
      intents.push({ type: 'DRAW_FROM_HAND', targetSeat: target.seatIndex });
    }
  }
  if (view.phase === 'AWAITING_MATCH' && view.pending?.type === 'MATCH') {
    for (const cardId of view.pending.options) intents.push({ type: 'CHOOSE_MATCH', cardId });
  }
  if (view.phase === 'AWAITING_DISCARD' && view.pending?.type === 'DISCARD') {
    for (const cardId of view.pending.options) intents.push({ type: 'CHOOSE_DISCARD', cardId });
  }
  if (view.phase === 'SHOWDOWN_SETUP' && view.showdown?.contenders.includes(seat)) {
    for (const cardId of view.you?.hand ?? []) {
      intents.push({ type: 'SUBMIT_SHOWDOWN_CHOICE', cardId });
    }
  }
  intents.push({ type: 'FORFEIT' });
  return intents;
}

/** Deterministic per-version decision stream, isolated from the gameplay RNG. */
function decisionRng(state: V2GameState, seat: number): SeededRng {
  const cursor = 10_000 + (state.version + 1) * 17 + seat;
  return new SeededRng(normalizeSeed(state.seed), cursor);
}

/**
 * A claim can be challenged by any active seat while it is open, so this is an
 * out-of-turn obligation rather than part of the active seat's turn policy. The
 * bot reads only its own redacted view and must pay the Influence to challenge.
 */
function botChallenger(state: V2GameState, humanSeat: number): number | null {
  const claim = state.claim;
  if (!claim) return null;
  const claimantSeat =
    state.seats.find((seat) => seat.playerId === claim.playerId)?.seatIndex ?? -1;

  for (const seat of state.seats) {
    if (seat.status !== 'ACTIVE') continue;
    if (seat.seatIndex === claimantSeat) continue;
    if (claim.challengers.includes(seat.seatIndex)) continue;
    // The human decides for themselves; only automated seats react.
    if (seat.seatIndex === humanSeat) continue;

    const view = redactV2State(state, seat.seatIndex);
    if (!view.you || view.you.resources.influence < 1) continue;
    const rng = decisionRng(state, seat.seatIndex);
    if (rng.nextInt(100) < 25) return seat.seatIndex;
  }
  return null;
}

/**
 * Resolves the highest-priority pending bot obligation. Exactly one engine
 * action is committed per call so the UI can present each beat.
 */
export function botStep(
  state: V2GameState,
  humanSeat: number,
  options: { readonly now?: number } = {},
): BotStepResult {
  if (state.phase === 'GAME_OVER') {
    return { state, events: [], acted: false, waitingForHuman: false };
  }

  const now = options.now ?? 0;

  // The showdown is a simultaneous obligation: bots seal their choices first,
  // then the table waits for the human. This must run before the human-turn
  // check because a sealed choice is legal regardless of `activeSeat`.
  if (state.phase === 'SHOWDOWN_SETUP' && state.showdown) {
    const contender = state.showdown.contenders.find(
      (seat) => seat !== humanSeat && !Object.hasOwn(state.showdown?.secretChoices ?? {}, seat),
    );
    if (contender !== undefined) return applyBotIntent(state, contender, humanSeat, now);
    return { state, events: [], acted: false, waitingForHuman: isHumanInputRequired(state, humanSeat) };
  }

  // Answering an exchange is legal at any time, including during the human's
  // turn: the proposer's turn is exactly when the response is needed.
  const pending = state.negotiations.find(
    (entry) => entry.status === 'PENDING' && entry.toSeat !== humanSeat,
  );
  if (pending) return applyBotIntent(state, pending.toSeat, humanSeat, now);

  // Challenges are also legal outside the challenger's turn, so automated seats
  // react to an open claim before the claimant's next beat.
  const challenger = botChallenger(state, humanSeat);
  if (challenger !== null && state.claim) {
    const claimId = state.claim.claimId;
    const challenge = reduceV2(
      state,
      toV2Action(state, challenger, { type: 'CHALLENGE', claimId }),
      { now },
    );
    if (challenge.ok) {
      return {
        state: challenge.state,
        events: challenge.events,
        acted: true,
        waitingForHuman: isHumanInputRequired(challenge.state, humanSeat),
      };
    }
    // A claim that closed between the scan and the action simply falls through.
  }

  if (isHumanInputRequired(state, humanSeat)) {
    return { state, events: [], acted: false, waitingForHuman: true };
  }

  if (state.activeSeat >= 0 && state.activeSeat !== humanSeat) {
    return applyBotIntent(state, state.activeSeat, humanSeat, now);
  }

  return { state, events: [], acted: false, waitingForHuman: false };
}

function applyBotIntent(
  state: V2GameState,
  seat: number,
  humanSeat: number,
  now: number,
): BotStepResult {
  const view = redactV2State(state, seat);
  const intent = decideBotIntent(view, seat, decisionRng(state, seat));
  const primary = reduceV2(state, toV2Action(state, seat, intent), { now });
  if (primary.ok) {
    return {
      state: primary.state,
      events: primary.events,
      acted: true,
      waitingForHuman: isHumanInputRequired(primary.state, humanSeat),
    };
  }

  for (const fallback of fallbackIntents(view, seat)) {
    const result = reduceV2(state, toV2Action(state, seat, fallback), { now });
    if (result.ok) {
      return {
        state: result.state,
        events: result.events,
        acted: true,
        waitingForHuman: isHumanInputRequired(result.state, humanSeat),
      };
    }
  }

  return {
    state,
    events: [],
    acted: false,
    waitingForHuman: false,
    error: primary.error.message,
  };
}

/**
 * True when the game cannot advance without the human: their turn, a sealed
 * showdown choice, or an exchange awaiting their answer. Eliminated humans are
 * never prompted — the bots play the table out.
 */
export function isHumanInputRequired(state: V2GameState, humanSeat: number): boolean {
  if (state.phase === 'GAME_OVER') return false;
  const human = state.seats[humanSeat];
  if (!human || human.status !== 'ACTIVE') return false;

  if (state.phase === 'SHOWDOWN_SETUP') {
    const showdown = state.showdown;
    if (
      showdown &&
      showdown.contenders.includes(humanSeat) &&
      !Object.hasOwn(showdown.secretChoices, humanSeat)
    ) {
      return true;
    }
    return false;
  }

  if (state.negotiations.some((entry) => entry.status === 'PENDING' && entry.toSeat === humanSeat)) {
    return true;
  }

  return state.activeSeat === humanSeat;
}

export interface SinglePlayerOptions {
  readonly playerCount: 4 | 6 | 7 | 8;
  readonly humanSeat: number;
  readonly humanName?: string;
  readonly seed?: string | Uint8Array;
  readonly tableId?: string;
  readonly now?: number;
}

/**
 * Builds a `createV2Game` input with the human in the requested seat and a bot
 * in every other seat. Seats are contiguous from 0 so the deposited seat ring
 * matches the redacted table view.
 */
export function createSinglePlayerInput(options: SinglePlayerOptions): V2CreateGameInput {
  const { playerCount, humanSeat } = options;
  if (![4, 6, 7, 8].includes(playerCount)) {
    throw new Error('Single-player tables support 4, 6, 7 or 8 players');
  }
  if (!Number.isInteger(humanSeat) || humanSeat < 0 || humanSeat >= playerCount) {
    throw new Error(`Human seat ${humanSeat} is outside the ${playerCount}-seat table`);
  }

  const players: V2NewPlayer[] = [];
  for (let index = 0; index < playerCount; index += 1) {
    const human = index === humanSeat;
    players.push({
      id: `player-${index}`,
      name: human ? (options.humanName?.trim() || 'You') : `House Seat ${index + 1}`,
      avatarSeed: human ? 'human' : `bot-${index}`,
      seatIndex: index,
    });
  }

  return {
    players,
    ...(options.seed !== undefined ? { seed: options.seed } : {}),
    tableId: options.tableId ?? 'single-player-table',
    now: options.now ?? 0,
    config: {
      minPlayers: 4,
      maxPlayers: 8,
      turnSeconds: 45,
      jokerSeeding: true,
    },
  };
}

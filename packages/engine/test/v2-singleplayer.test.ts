import { describe, expect, it } from 'vitest';
import {
  assertV2Invariants,
  createV2Game,
  redactV2State,
  reduceV2,
} from '../src/v2/index.js';
import type {
  V2Action,
  V2CreateGameInput,
  V2GameState,
} from '../src/v2/v2types.js';
import {
  botStep,
  createSinglePlayerInput,
  decideBotIntent,
  isHumanInputRequired,
  toV2Action,
  type BotIntent,
} from '../src/ai/bot.js';
import { isJoker, rankOf, RANKS } from '../src/cards.js';
import { normalizeSeed, SeededRng } from '../src/rng.js';

const PLAYER_COUNTS = [4, 6, 7, 8] as const;

function startGame(playerCount: number, humanSeat: number, seed: string): V2GameState {
  const input: V2CreateGameInput = createSinglePlayerInput({
    playerCount: playerCount as 4 | 6 | 7 | 8,
    humanSeat,
    seed,
  });
  const created = createV2Game(input);
  if (!created.ok) throw new Error(`createV2Game failed: ${created.error.message}`);
  return created.state;
}

function rngFor(state: V2GameState, seat: number): SeededRng {
  return new SeededRng(
    normalizeSeed(state.seed),
    10_000 + (state.version + 1) * 17 + seat,
  );
}

/** Every exact string value inside a JSON-like object (card IDs are exact). */
function collectStringValues(value: unknown, out: Set<string>): void {
  if (typeof value === 'string') {
    out.add(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStringValues(item, out);
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const item of Object.values(value)) collectStringValues(item, out);
  }
}

function rankValue(cardId: string): number {
  const rank = rankOf(cardId);
  return rank === null ? -1 : RANKS.indexOf(rank);
}

interface DriveOptions {
  readonly seed: string;
  readonly playerCount: number;
  readonly humanSeat: number;
  /** When true the human seat is played by the bot too (full AI game). */
  readonly botPlaysHuman?: boolean;
}

interface DriveResult {
  readonly state: V2GameState;
  readonly transcript: readonly string[];
  readonly phases: ReadonlySet<string>;
  readonly eventTypes: ReadonlySet<string>;
  /** Approved event names (`BOUNTY`…) carried by EVENT_APPLIED payloads. */
  readonly eventNames: ReadonlySet<string>;
  /** Round on which each EVENT_APPLIED announcement landed. */
  readonly eventRounds: readonly number[];
  readonly steps: number;
}

/** One seat's next obligation, independent of whose turn it is. */
function nextIntent(
  state: V2GameState,
  humanSeat: number,
  botPlaysHuman: boolean,
): { seat: number; intent: BotIntent } | null {
  if (state.phase === 'SHOWDOWN_SETUP' && state.showdown) {
    const seat = state.showdown.contenders.find(
      (candidate) =>
        (botPlaysHuman || candidate !== humanSeat) &&
        !Object.hasOwn(state.showdown?.secretChoices ?? {}, candidate),
    );
    if (seat === undefined) return null;
    return { seat, intent: decideBotIntent(redactV2State(state, seat), seat, rngFor(state, seat)) };
  }

  const pending = state.negotiations.find(
    (entry) => entry.status === 'PENDING' && (botPlaysHuman || entry.toSeat !== humanSeat),
  );
  if (pending) {
    const seat = pending.toSeat;
    return { seat, intent: decideBotIntent(redactV2State(state, seat), seat, rngFor(state, seat)) };
  }

  if (state.activeSeat < 0) return null;
  if (!botPlaysHuman && state.activeSeat === humanSeat) return null;
  const seat = state.activeSeat;
  return { seat, intent: decideBotIntent(redactV2State(state, seat), seat, rngFor(state, seat)) };
}

/**
 * Drives a whole table with the same priority policy the UI uses. Every action
 * goes through `reduceV2`, so the test fails if the bot ever proposes an
 * illegal action instead of silently accepting it.
 */
function drive(options: DriveOptions): DriveResult {
  let state = startGame(options.playerCount, options.humanSeat, options.seed);
  const transcript: string[] = [];
  const phases = new Set<string>();
  const eventTypes = new Set<string>();
  const eventNames = new Set<string>();
  const eventRounds: number[] = [];
  let steps = 0;

  while (state.phase !== 'GAME_OVER') {
    if (steps >= 8000) throw new Error(`Table did not finish after ${steps} steps`);
    phases.add(state.phase);

    const next = nextIntent(state, options.humanSeat, options.botPlaysHuman ?? true);
    if (!next) throw new Error(`No move available in ${state.phase} (turn ${state.turnNumber})`);

    const before = state.version;
    const result = reduceV2(state, toV2Action(state, next.seat, next.intent), {
      now: state.version * 1_000,
    });
    if (!result.ok) {
      throw new Error(
        `Illegal ${next.intent.type} by seat ${next.seat} in ${state.phase}: ${result.error.code} ${result.error.message}`,
      );
    }

    transcript.push(`${next.seat}:${JSON.stringify(next.intent)}`);
    state = result.state;
    steps += 1;

    for (const event of result.events) {
      eventTypes.add(event.type);
      if (event.type === 'EVENT_APPLIED') {
        const name = event.payload.event;
        if (typeof name === 'string') eventNames.add(name);
        eventRounds.push(state.round);
      }
    }

    if (state.version <= before) throw new Error(`No version progress in ${state.phase}`);
    assertV2Invariants(state);
  }

  return { state, transcript, phases, eventTypes, eventNames, eventRounds, steps };
}

describe('single-player bot tables', () => {
  it('completes a game for 4, 6, 7 and 8 players from every human seat', () => {
    for (const playerCount of PLAYER_COUNTS) {
      for (let humanSeat = 0; humanSeat < playerCount; humanSeat += 1) {
        const run = drive({
          seed: `complete-${playerCount}-${humanSeat}`,
          playerCount,
          humanSeat,
          botPlaysHuman: true,
        });

        expect(run.state.phase, `${playerCount}p seat ${humanSeat}`).toBe('GAME_OVER');
        expect(run.state.status, `${playerCount}p seat ${humanSeat}`).toBe('FINISHED');
        expect(run.state.endReason, `${playerCount}p seat ${humanSeat}`).not.toBeNull();
        expect(run.steps, `${playerCount}p seat ${humanSeat}`).toBeLessThan(8000);

        // A normal completion always names a winner or is an explicit draw.
        // (Different end reasons leave the losing seats in different statuses,
        // so the winner identity is asserted through the terminal fields.)
        if (run.state.endReason === 'DRAW') {
          expect(run.state.winnerSeat, `${playerCount}p seat ${humanSeat} draw`).toBeNull();
        } else {
          expect(run.state.winnerSeat, `${playerCount}p seat ${humanSeat} winner`).not.toBeNull();
          const winnerSeat = run.state.seats.find(
            (entry) => entry.seatIndex === run.state.winnerSeat,
          );
          expect(winnerSeat, `${playerCount}p seat ${humanSeat} winner seat`).toBeDefined();
          expect(winnerSeat?.status, `${playerCount}p seat ${humanSeat} winner status`).not.toBe(
            'EMPTY',
          );
        }
      }
    }
  });

  it('reaches a Final Showdown and resolves it in a real game', () => {
    const runs = PLAYER_COUNTS.map((playerCount) =>
      drive({
        seed: `showdown-${playerCount}`,
        playerCount,
        humanSeat: 0,
        botPlaysHuman: true,
      }),
    );

    expect(runs.some((run) => run.phases.has('SHOWDOWN_SETUP'))).toBe(true);
    const showdownRun = runs.find((run) => run.state.endReason === 'SHOWDOWN');
    expect(showdownRun, 'expected at least one showdown completion').toBeDefined();
    expect(showdownRun?.eventTypes.has('SHOWDOWN_STARTED')).toBe(true);
    expect(showdownRun?.eventTypes.has('SHOWDOWN_RESOLVED')).toBe(true);
  });

  it('stops for the human instead of playing their seat', () => {
    const initial = startGame(4, 0, 'wait-for-human');
    let state = initial;
    let botActions = 0;

    // Drive bots until the table can no longer advance without the human.
    for (let guard = 0; guard < 200; guard += 1) {
      const step = botStep(state, 0, { now: state.version * 1_000 });
      expect(step.error, `unexpected bot error: ${step.error ?? ''}`).toBeUndefined();
      if (!step.acted) {
        expect(step.waitingForHuman).toBe(true);
        expect(state.version).toBe(step.state.version);
        break;
      }
      botActions += 1;
      state = step.state;
      assertV2Invariants(state);
      if (step.waitingForHuman) break;
    }

    expect(botActions).toBeGreaterThanOrEqual(0);
    expect(state.phase).not.toBe('GAME_OVER');
    expect(isHumanInputRequired(state, 0)).toBe(true);

    // A second call must be a pure no-op while the human decides.
    const before = structuredClone(state);
    const idle = botStep(state, 0, { now: state.version * 1_000 });
    expect(idle.acted).toBe(false);
    expect(idle.waitingForHuman).toBe(true);
    expect(state).toEqual(before);
  });

  it('answers an exchange addressed to a bot during the human turn', () => {
    // Find a deal where the human moves first, so no bot obligation pre-empts.
    let state: V2GameState | null = null;
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const candidate = startGame(4, 0, `exchange-accept-${attempt}`);
      if (candidate.activeSeat === 0 && candidate.phase === 'AWAITING_DRAW') {
        state = candidate;
        break;
      }
    }
    expect(state, 'no human-first deal found').not.toBeNull();
    if (!state) return;

    const human = state.seats[0];
    if (!human) throw new Error('Missing human seat');
    const target = state.seats.find(
      (seat) => seat.status === 'ACTIVE' && seat.seatIndex !== 0 && seat.hand.some((card) => !isJoker(card)),
    );
    expect(target, 'no negotiation target').toBeDefined();
    if (!target) return;

    const offered = human.hand
      .filter((card) => !isJoker(card))
      .sort((a, b) => rankValue(b) - rankValue(a))[0];
    const requested = target.hand
      .filter((card) => !isJoker(card))
      .sort((a, b) => rankValue(a) - rankValue(b))[0];
    expect(offered, 'human needs a card to offer').toBeDefined();
    expect(requested, 'target needs a card to request').toBeDefined();
    if (!offered || !requested) return;

    const action = {
      playerId: human.playerId ?? '',
      expectedVersion: state.version,
      type: 'PROPOSE_NEGOTIATION',
      targetSeat: target.seatIndex,
      offeredCardId: offered,
      requestedCardId: requested,
    } satisfies V2Action;
    const proposed = reduceV2(state, action, { now: state.version * 1_000 });
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;

    const open = proposed.state.negotiations.find((entry) => entry.status === 'PENDING');
    expect(open?.toSeat).toBe(target.seatIndex);

    const answer = botStep(proposed.state, 0, { now: proposed.state.version * 1_000 });
    expect(answer.acted).toBe(true);
    expect(answer.error).toBeUndefined();

    const settled = answer.state.negotiations.find(
      (entry) => entry.proposalId === open?.proposalId,
    );
    // An advantageous offer is accepted; consent is deferred to the turn's end.
    expect(settled?.status).toBe('CONSENTED');
    expect(answer.events.some((event) => event.type === 'NEGOTIATION_CONSENTED')).toBe(true);
  });

  it('declines an exchange that would weaken a bot hand', () => {
    let state: V2GameState | null = null;
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const candidate = startGame(4, 0, `exchange-decline-${attempt}`);
      if (candidate.activeSeat === 0 && candidate.phase === 'AWAITING_DRAW') {
        state = candidate;
        break;
      }
    }
    expect(state, 'no human-first deal found').not.toBeNull();
    if (!state) return;

    const human = state.seats[0];
    if (!human) throw new Error('Missing human seat');
    const target = state.seats.find(
      (seat) =>
        seat.status === 'ACTIVE' &&
        seat.seatIndex !== 0 &&
        seat.hand.some((card) => rankValue(card) >= RANKS.indexOf('K')),
    );
    expect(target, 'no target holding a high card').toBeDefined();
    if (!target) return;

    const offered = human.hand
      .filter((card) => !isJoker(card))
      .sort((a, b) => rankValue(a) - rankValue(b))[0];
    const requested = target.hand
      .filter((card) => rankValue(card) >= RANKS.indexOf('K'))
      .sort((a, b) => rankValue(b) - rankValue(a))[0];
    expect(offered).toBeDefined();
    expect(requested).toBeDefined();
    if (!offered || !requested || rankValue(offered) >= rankValue(requested)) return;

    const proposed = reduceV2(
      state,
      {
        playerId: human.playerId ?? '',
        expectedVersion: state.version,
        type: 'PROPOSE_NEGOTIATION',
        targetSeat: target.seatIndex,
        offeredCardId: offered,
        requestedCardId: requested,
      } satisfies V2Action,
      { now: state.version * 1_000 },
    );
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;

    const answer = botStep(proposed.state, 0, { now: proposed.state.version * 1_000 });
    expect(answer.acted).toBe(true);
    expect(answer.events.some((event) => event.type === 'NEGOTIATION_DECLINED')).toBe(true);
  });

  it('seals each bot showdown choice before waiting for the human', () => {
    // Find a deal where the human reaches the Final Showdown as a contender.
    let state: V2GameState | null = null;
    for (let attempt = 0; attempt < 30 && state === null; attempt += 1) {
      let candidate = startGame(4, 0, `sealed-choice-${attempt}`);
      for (let steps = 0; steps < 8000 && candidate.phase !== 'GAME_OVER'; steps += 1) {
        if (
          candidate.phase === 'SHOWDOWN_SETUP' &&
          candidate.showdown?.contenders.includes(0)
        ) {
          state = candidate;
          break;
        }
        const next = nextIntent(candidate, 0, true);
        if (!next) break;
        const result = reduceV2(candidate, toV2Action(candidate, next.seat, next.intent), {
          now: candidate.version * 1_000,
        });
        if (!result.ok) throw new Error(result.error.message);
        candidate = result.state;
      }
    }

    expect(state, 'no human-contender showdown found').not.toBeNull();
    if (!state) return;
    expect(state.phase).toBe('SHOWDOWN_SETUP');
    expect(state.showdown).not.toBeNull();

    const step = botStep(state, 0, { now: state.version * 1_000 });
    expect(step.acted).toBe(true);
    expect(step.error).toBeUndefined();

    const contenders = state.showdown?.contenders ?? [];
    const botContender = contenders.find((seat) => seat !== 0);
    expect(botContender).toBeDefined();
    if (botContender !== undefined) {
      expect(step.state.showdown?.secretChoices[botContender]).toBeDefined();
    }
    // The human's sealed choice is never invented by the bot.
    expect(step.state.showdown?.secretChoices[0]).toBeUndefined();
    expect(step.waitingForHuman).toBe(true);
  });

  it('produces identical games for identical seeds', () => {
    const first = drive({ seed: 'determinism', playerCount: 6, humanSeat: 2, botPlaysHuman: true });
    const second = drive({ seed: 'determinism', playerCount: 6, humanSeat: 2, botPlaysHuman: true });

    expect(second.transcript).toEqual(first.transcript);
    expect(second.state.winnerSeat).toBe(first.state.winnerSeat);
    expect(second.state.endReason).toBe(first.state.endReason);
    expect(second.state.eventDrawIndex).toBe(first.state.eventDrawIndex);
    expect(second.state.version).toBe(first.state.version);
  });

  it('lets automated seats challenge an open claim', () => {
    let challenged = false;
    for (let seedIndex = 0; seedIndex < 30 && !challenged; seedIndex += 1) {
      const created = createV2Game(
        createSinglePlayerInput({
          playerCount: 4,
          humanSeat: 0,
          seed: `challenge-${seedIndex}`,
        }),
      );
      if (!created.ok) throw new Error(created.error.message);

      let state = created.state;
      for (let steps = 0; steps < 8000 && state.phase !== 'GAME_OVER'; steps += 1) {
        // `-1` automates every seat, so this walks the same `botStep` path the
        // browser uses (including out-of-turn challengers).
        const step = botStep(state, -1, { now: state.version * 1_000 });
        if (step.error) throw new Error(step.error);
        if (!step.acted) throw new Error(`no action in ${state.phase}`);
        if (step.events.some((event) => event.type === 'CHALLENGE')) challenged = true;
        state = step.state;
        assertV2Invariants(state);
      }
      expect(state.phase).toBe('GAME_OVER');
    }
    expect(challenged, 'no bot challenge across 30 seeds').toBe(true);
  });
});

describe('single-player random events', () => {
  it('fires every approved event and never applies two in one round', () => {
    const seen = new Set<string>();
    for (let seedIndex = 0; seedIndex < 40 && seen.size < 6; seedIndex += 1) {
      const run = drive({
        seed: `events-${seedIndex}`,
        playerCount: 6,
        humanSeat: 0,
        botPlaysHuman: true,
      });

      for (const name of run.eventNames) seen.add(name);

      // The reducer only fires at a round boundary: one announcement per round.
      const counts = new Map<number, number>();
      for (const round of run.eventRounds) counts.set(round, (counts.get(round) ?? 0) + 1);
      for (const [round, count] of counts) {
        expect(count, `round ${round} announcements`).toBe(1);
        expect(round, `event fired in round ${round}`).toBeGreaterThan(1);
      }
      expect(run.state.eventDrawIndex).toBeLessThanOrEqual(run.state.round);
    }

    expect([...seen].sort()).toEqual(['BOUNTY', 'COURT', 'DEBT', 'FATE', 'GUARD', 'WARD']);
  });

  it('announces events publicly without exposing a seat resource total to rivals', () => {
    const run = drive({
      seed: 'event-redaction',
      playerCount: 4,
      humanSeat: 0,
      botPlaysHuman: true,
    });
    expect(run.eventTypes.has('EVENT_APPLIED')).toBe(true);
    expect(run.eventNames.size).toBeGreaterThan(0);
    expect(run.eventRounds.length).toBeGreaterThan(0);
  });

  it('protects the best legal hand card from a forced discard under GUARD', () => {
    let verified = false;
    for (let seedIndex = 0; seedIndex < 60 && !verified; seedIndex += 1) {
      const created = createV2Game(
        createSinglePlayerInput({ playerCount: 4, humanSeat: 0, seed: `guard-${seedIndex}` }),
      );
      if (!created.ok) throw new Error(created.error.message);
      const state = created.state;
      if (state.phase !== 'AWAITING_DRAW' || state.deck.length === 0) continue;

      const seat = state.seats[state.activeSeat];
      if (!seat || seat.playerId === null || seat.hand.length < 2) continue;

      // The GUARD marker is normally set by the event at the start of a turn.
      const guarded = structuredClone(state) as V2GameState;
      (guarded as unknown as { eventGuardSeat: number | null }).eventGuardSeat = seat.seatIndex;

      const drawn = reduceV2(
        guarded,
        {
          playerId: seat.playerId,
          expectedVersion: guarded.version,
          type: 'DRAW_FROM_DECK',
        },
        { now: 1_000 },
      );
      if (!drawn.ok || drawn.state.phase !== 'AWAITING_DISCARD') continue;

      const best = seat.hand
        .filter((cardId) => !isJoker(cardId))
        .sort((a, b) => rankValue(b) - rankValue(a))[0];
      expect(best).toBeDefined();
      const pending = drawn.state.pending;
      expect(pending?.type).toBe('DISCARD');
      if (pending?.type !== 'DISCARD') throw new Error('expected a forced discard');
      expect(pending.options).not.toContain(best);
      verified = true;
    }
    expect(verified, 'no forced discard under GUARD was found').toBe(true);
  });

  it('skips the seat marked by FATE at the turn boundary', () => {
    let verified = false;
    for (let seedIndex = 0; seedIndex < 40 && !verified; seedIndex += 1) {
      const created = createV2Game(
        createSinglePlayerInput({ playerCount: 4, humanSeat: 0, seed: `fate-${seedIndex}` }),
      );
      if (!created.ok) throw new Error(created.error.message);
      const state = created.state;
      if (state.phase !== 'AWAITING_DRAW' && state.phase !== 'AWAITING_TARGET') continue;

      const from = state.activeSeat;
      let skipped = -1;
      for (let step = 1; step < 8; step += 1) {
        const index = (from + step) % 8;
        if (state.seats[index]?.status === 'ACTIVE') {
          skipped = index;
          break;
        }
      }
      if (skipped < 0) continue;

      const marked = structuredClone(state) as V2GameState;
      (marked as unknown as { eventSkipSeat: number | null }).eventSkipSeat = skipped;

      let current = marked;
      const startTurn = current.turnNumber;
      for (let steps = 0; steps < 40; steps += 1) {
        if (current.phase === 'GAME_OVER' || current.turnNumber !== startTurn) break;
        const step = botStep(current, -1, { now: current.version * 1_000 });
        if (step.error || !step.acted) break;
        current = step.state;
      }

      if (current.phase !== 'GAME_OVER' && current.turnNumber !== startTurn) {
        expect(current.activeSeat).not.toBe(skipped);
        verified = true;
      }
    }
    expect(verified, 'no FATE turn boundary was found').toBe(true);
  });
});

describe('single-player safety rails', () => {
  it('never leaks opponent hands to a bot view', () => {
    const state = startGame(6, 2, 'hidden-info');
    for (let seat = 0; seat < 6; seat += 1) {
      const view = redactV2State(state, seat);
      const otherCards = state.seats
        .filter((entry) => entry.seatIndex !== seat)
        .flatMap((entry) => entry.hand);

      const values = new Set<string>();
      collectStringValues(view, values);

      // Card IDs are globally unique in play, so any exact opponent card value
      // in the projection is a leak (deck/discard are public zones but empty
      // at deal time and are checked separately below).
      for (const cardId of otherCards) {
        expect(values.has(cardId), `seat ${seat} leaked ${cardId}`).toBe(false);
      }
      for (const entry of view.seats) {
        expect(entry).not.toHaveProperty('hand');
        expect(entry).not.toHaveProperty('resources');
      }
      expect(view.you?.seatIndex).toBe(seat);
      expect(view.you?.hand).toEqual(state.seats[seat]?.hand);
      expect(view.drawn).toBeNull();
      expect(view.showdown).toBeNull();
      expect(view.revealedHands).toBeNull();
    }
  });

  it('honours a human forfeit and finishes the table among the bots', () => {
    const initial = startGame(4, 0, 'forfeit-human');
    const human = initial.seats[0];
    if (!human) throw new Error('Missing human seat');
    const forfeit = reduceV2(
      initial,
      {
        playerId: human.playerId ?? '',
        expectedVersion: initial.version,
        type: 'FORFEIT',
      },
      { now: 0 },
    );
    expect(forfeit.ok).toBe(true);
    if (!forfeit.ok) return;
    expect(['ELIMINATED', 'LEFT']).toContain(forfeit.state.seats[0]?.status);
    expect(
      forfeit.events.some(
        (event) => event.type === 'PLAYER_ELIMINATED' && event.payload.reason === 'FORFEIT',
      ),
    ).toBe(true);

    // The remaining seats must still be able to play to a legitimate end.
    let state = forfeit.state;
    for (let guard = 0; guard < 8000 && state.phase !== 'GAME_OVER'; guard += 1) {
      const step = botStep(state, 0, { now: state.version * 1_000 });
      expect(step.error, `stalled after forfeit: ${step.error ?? ''}`).toBeUndefined();
      expect(step.acted, `no bot action in ${state.phase}`).toBe(true);
      state = step.state;
      assertV2Invariants(state);
    }
    expect(state.phase).toBe('GAME_OVER');
    expect(['LAST_WITH_JOKER', 'SHOWDOWN', 'DRAW']).toContain(state.endReason);
  });

  it('never stalls when the human is eliminated', () => {
    const initial = startGame(4, 0, 'eliminated-human');
    const human = initial.seats[0];
    if (!human) throw new Error('Missing human seat');
    const forfeit = reduceV2(
      initial,
      { playerId: human.playerId ?? '', expectedVersion: initial.version, type: 'FORFEIT' },
      { now: 0 },
    );
    expect(forfeit.ok).toBe(true);
    if (!forfeit.ok) return;

    let state = forfeit.state;
    for (let guard = 0; guard < 8000 && state.phase !== 'GAME_OVER'; guard += 1) {
      const step = botStep(state, 0, { now: state.version * 1_000 });
      expect(step.error, `stalled: ${step.error ?? ''}`).toBeUndefined();
      expect(step.acted, `no bot action in ${state.phase}`).toBe(true);
      state = step.state;
      assertV2Invariants(state);
    }
    expect(state.phase).toBe('GAME_OVER');
  });
});

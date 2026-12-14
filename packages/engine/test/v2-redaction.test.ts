import { describe, expect, it } from 'vitest';
import { createV2Game } from '../src/v2/v2engine.js';
import { redactV2Events, redactV2State } from '../src/v2/v2redact.js';
import { ALL_CARDS } from '../src/index.js';
import type { V2CreateGameInput, V2EndReason, V2GameEvent, V2GameState } from '../src/v2/v2types.js';

type DeepMutable<T> = T extends readonly (infer U)[]
  ? DeepMutable<U>[]
  : T extends object
    ? { -readonly [K in keyof T]: DeepMutable<T[K]> }
    : T;

const CARD_IDS = ALL_CARDS.map((card) => card.id);

function cardAt(index: number): string {
  const cardId = CARD_IDS[index];
  if (!cardId) throw new Error(`No card at index ${index}`);
  return cardId;
}

const BASE_INPUT: V2CreateGameInput = {
  players: [
    { id: 'p0', name: 'Mara' },
    { id: 'p1', name: 'Cass' },
    { id: 'p2', name: 'Theo' },
    { id: 'p3', name: 'Iris' },
  ],
  seed: 'v2-redaction-seed',
  tableId: 'v2-redaction-table',
  now: 1_000,
};

function startV2(): V2GameState {
  const result = createV2Game(BASE_INPUT);
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
  return result.state;
}

function mutable(state: V2GameState): DeepMutable<V2GameState> {
  return structuredClone(state) as unknown as DeepMutable<V2GameState>;
}

function seatOf(state: V2GameState, seatIndex: number): V2GameState['seats'][number] {
  const seat = state.seats[seatIndex];
  if (!seat) throw new Error(`No seat ${seatIndex}`);
  return seat;
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

function event(
  type: V2GameEvent['type'],
  visibility: V2GameEvent['visibility'],
  seat: number | null,
  payload: Record<string, unknown>,
): V2GameEvent {
  return { seq: 1, type, visibility, seat, payload };
}

const CUSTODY_FIXTURE = [
  { seq: 1, fromSeat: null, toSeat: 0, reason: 'DEAL' as const, turnNumber: 1, at: 1_000 },
  { seq: 2, fromSeat: 0, toSeat: 1, reason: 'FORFEIT' as const, turnNumber: 2, at: 1_500 },
];

/**
 * Builds a terminal state. `reason` is intentionally typed loosely so the
 * fail-closed tests can supply an unsupported reason.
 */
function terminalState(
  reason: V2EndReason | null,
  status: V2GameState['status'],
  options: { eliminatedSeat?: number } = {},
): V2GameState {
  const draft = mutable(startV2());
  draft.jokerCustody = CUSTODY_FIXTURE.map((entry) => ({ ...entry }));
  draft.phase = 'GAME_OVER';
  draft.status = status;
  draft.endReason = reason;
  draft.winnerSeat = reason === 'DRAW' || reason === 'ABANDONED' || reason === null ? null : 1;
  if (options.eliminatedSeat !== undefined) {
    const seat = draft.seats[options.eliminatedSeat];
    if (!seat) throw new Error(`No seat ${options.eliminatedSeat}`);
    seat.status = 'ELIMINATED';
    seat.hand = [];
    seat.eliminatedAt = 1;
    seat.eliminationReason = 'ZERO_CARDS';
  }
  return draft as unknown as V2GameState;
}

const EVENT_ALLOWLIST: Record<V2GameEvent['type'], readonly string[]> = {
  GAME_STARTED: ['config', 'dealerSeat', 'firstSeat', 'seedCommit'],
  REMATCH_STARTED: ['config', 'dealerSeat', 'firstSeat', 'seedCommit'],
  HAND_DEALT: ['seat', 'hand'],
  TURN_STARTED: ['seat', 'source', 'deadlineAt', 'turnNumber'],
  CARD_DRAWN: ['cardId', 'from', 'targetSeat', 'deckCount', 'targetHandCount'],
  JOKER_DRAWN: ['source', 'seat'],
  JOKER_TRANSFERRED: ['reason'],
  PLAYER_ELIMINATED: ['seat', 'reason', 'discardedCards'],
  MATCH_DISCARDED: ['seat', 'drawnCard', 'chosenCard', 'pairId'],
  CARD_DISCARDED: ['seat', 'cardId', 'reason'],
  TURN_ENDED: ['seat', 'nextSeat'],
  GAME_OVER: ['winnerSeat', 'reason', 'hands', 'jokerHolderSeat', 'jokerCustody', 'seed'],
  FORFEIT: ['seat', 'reason'],
  ABILITY_USED: ['seat', 'ability', 'cardId'],
  CLAIM_MADE: ['claimId', 'seat', 'type', 'cardId'],
  CLAIM_JUDGED: [
    'claimId',
    'seat',
    'type',
    'truthful',
    'outcome',
    'reason',
    'at',
    'challengers',
    'cardId',
    'drawnCard',
  ],
  CHALLENGE: ['claimId', 'challengerSeat', 'claimantSeat'],
  NEGOTIATION_PROPOSED: [
    'proposalId',
    'fromSeat',
    'toSeat',
    'offeredCard',
    'requestedCard',
    'turnNumber',
    'at',
    'reason',
  ],
  NEGOTIATION_CONSENTED: [
    'proposalId',
    'fromSeat',
    'toSeat',
    'offeredCard',
    'requestedCard',
    'turnNumber',
    'at',
  ],
  NEGOTIATION_DECLINED: [
    'proposalId',
    'fromSeat',
    'toSeat',
    'offeredCard',
    'requestedCard',
    'turnNumber',
    'at',
    'reason',
  ],
  NEGOTIATION_EXPIRED: [
    'proposalId',
    'fromSeat',
    'toSeat',
    'offeredCard',
    'requestedCard',
    'turnNumber',
    'at',
    'reason',
  ],
  NEGOTIATION_CANCELLED: [
    'proposalId',
    'fromSeat',
    'toSeat',
    'offeredCard',
    'requestedCard',
    'turnNumber',
    'at',
    'reason',
  ],
  EXCHANGE: ['proposalId', 'fromSeat', 'toSeat', 'turnNumber', 'at'],
  EVENT_APPLIED: [
    'event',
    'playerSeat',
    'targetSeat',
    'duration',
    'influenceGained',
    'influenceLost',
    'influenceAfter',
    'targetInfluenceAfter',
    'guardExclude',
    'immuneToInfluenceLoss',
    'skipNextSeat',
  ],
  SHOWDOWN_STARTED: ['contenders', 'turnNumber', 'jokerHolderSeat'],
  SHOWDOWN_RESOLVED: ['winnerSeat', 'contenders', 'choices', 'reason'],
};

const PROBE_PAYLOAD: Record<string, unknown> = {
  secret: 'LEAK',
  effect: 'LEAK',
  config: { minPlayers: 4, maxPlayers: 8, turnSeconds: 45, jokerSeeding: true, hidden: 'LEAK' },
  dealerSeat: 2,
  firstSeat: 0,
  seedCommit: 'commit',
  seat: 0,
  hand: [cardAt(0)],
  hands: [{ seat: 0, status: 'ACTIVE', hand: [cardAt(0)] }],
  source: 'DECK',
  deadlineAt: 2_000,
  turnNumber: 3,
  cardId: cardAt(0),
  from: 'DECK',
  targetSeat: 1,
  deckCount: 10,
  targetHandCount: 4,
  previousHolderSeat: 1,
  toSeat: 1,
  reason: 'FORFEIT',
  discardedCards: [cardAt(1)],
  drawnCard: cardAt(1),
  chosenCard: cardAt(2),
  pairId: 'pair-1',
  nextSeat: 1,
  winnerSeat: 0,
  ability: 'ACE',
  claimId: 'claim-1',
  type: 'DISCARD_TARGET',
  influenceAfter: 2,
  truthful: true,
  outcome: 'TRUE',
  at: 12,
  challengerSeat: 1,
  claimantSeat: 0,
  challengers: [{ seat: 1, influenceBefore: 3, influenceAfter: 2 }],
  claimantResolve: { before: 1, after: 2 },
  claimantInfluence: { before: 3, after: 2 },
  contenders: [0, 1],
  jokerHolderSeat: 0,
  jokerCustody: [{ seq: 1, fromSeat: null, toSeat: 0, reason: 'DEAL', turnNumber: 1, at: 12 }],
  seed: 'seed',
};

describe('v2 state redaction', () => {
  it('hides opponent hands and private resources from a seat view', () => {
    const state = startV2();
    const viewer = seatOf(state, 0);
    const redacted = redactV2State(state, 0);

    expect(redacted.you?.seatIndex).toBe(0);
    expect(redacted.you?.hand).toEqual(viewer.hand);
    expect(redacted.you?.resources).toEqual(viewer.resources);

    for (const seat of redacted.seats) {
      expect(seat).not.toHaveProperty('hand');
      expect(seat).not.toHaveProperty('resources');
      expect(seat).not.toHaveProperty('playerId');
      expect(seat.handCount).toBe(seatOf(state, seat.seatIndex).hand.length);
    }

    const json = JSON.stringify(redacted);
    for (const seat of state.seats) {
      if (seat.status === 'EMPTY' || seat.seatIndex === 0) continue;
      for (const cardId of seat.hand) {
        expect(json).not.toContain(`"${cardId}"`);
      }
    }
    expect(redacted.seed).toBeNull();
    expect(redacted.revealedHands).toBeNull();
  });

  it('withholds all private state from a spectator', () => {
    const state = startV2();
    const redacted = redactV2State(state, null);

    expect(redacted.you).toBeNull();
    expect(redacted.pending).toBeNull();
    expect(redacted.drawn).toBeNull();
    expect(redacted.seed).toBeNull();
    expect(redacted.revealedHands).toBeNull();
    expect(redacted.jokerHolderSeat).toBeNull();
    expect(redacted.claim).toBeNull();
    expect(redacted.showdown).toBeNull();
  });

  it('treats an empty or out-of-range viewer seat as a spectator', () => {
    const state = startV2();
    for (const seatIndex of [-1, 7, 99]) {
      const redacted = redactV2State(state, seatIndex);
      expect(redacted.you).toBeNull();
      expect(redacted.jokerHolderSeat).toBeNull();
    }
  });

  it('shows the Joker holder only to the holder and after game over', () => {
    const draft = mutable(startV2());
    draft.jokerHolderSeat = 2;
    const state = draft as unknown as V2GameState;

    expect(redactV2State(state, 2).jokerHolderSeat).toBe(2);
    expect(redactV2State(state, 1).jokerHolderSeat).toBeNull();
    expect(redactV2State(state, null).jokerHolderSeat).toBeNull();

    draft.phase = 'GAME_OVER';
    draft.status = 'FINISHED';
    draft.winnerSeat = 2;
    draft.endReason = 'LAST_WITH_JOKER';
    expect(redactV2State(state, 1).jokerHolderSeat).toBe(2);
  });

  it('withholds the complete Joker custody history from every viewer during active play', () => {
    const draft = mutable(startV2());
    draft.jokerCustody = [
      { seq: 1, fromSeat: null, toSeat: 0, reason: 'DEAL', turnNumber: 1, at: 1_000 },
      { seq: 2, fromSeat: 0, toSeat: 1, reason: 'FORFEIT', turnNumber: 2, at: 1_500 },
    ];
    const state = draft as unknown as V2GameState;

    for (const viewer of [0, 1, 2, 3, null]) {
      expect(redactV2State(state, viewer).jokerCustody).toBeNull();
    }

    const json = JSON.stringify(redactV2State(state, 0));
    expect(json).not.toContain('"DEAL"');
    expect(json).not.toContain('"FORFEIT"');
  });

  it('keeps the custody history hidden through showdown phases and reveals it at GAME_OVER', () => {
    const draft = mutable(startV2());
    draft.jokerCustody = [
      { seq: 1, fromSeat: null, toSeat: 0, reason: 'DEAL', turnNumber: 1, at: 1_000 },
      { seq: 2, fromSeat: 0, toSeat: 1, reason: 'FORFEIT', turnNumber: 2, at: 1_500 },
    ];
    draft.showdown = { contenders: [0, 1], secretChoices: {} };

    for (const phase of ['SHOWDOWN_SETUP', 'SHOWDOWN_REVEAL'] as const) {
      draft.phase = phase;
      const state = draft as unknown as V2GameState;
      expect(redactV2State(state, 0).jokerCustody).toBeNull();
      expect(redactV2State(state, null).jokerCustody).toBeNull();
    }

    draft.phase = 'GAME_OVER';
    draft.status = 'FINISHED';
    draft.winnerSeat = 1;
    draft.endReason = 'SHOWDOWN';
    const over = draft as unknown as V2GameState;
    const expected = draft.jokerCustody;

    for (const viewer of [0, 1, 2, 3, null]) {
      expect(redactV2State(over, viewer).jokerCustody).toEqual(expected);
    }
    expect(redactV2State(over, 0).jokerCustody).not.toBe(over.jokerCustody);
  });

  it('reveals custody history for every normal completion reason', () => {
    for (const reason of ['LAST_WITH_JOKER', 'DRAW', 'SHOWDOWN'] as const) {
      const state = terminalState(reason, 'FINISHED');
      for (const viewer of [0, 1, 2, 3, null]) {
        expect(redactV2State(state, viewer).jokerCustody, `${reason} viewer ${viewer}`).toEqual(
          state.jokerCustody,
        );
      }
    }
  });

  it('hides custody history for an ABANDONED game from active, eliminated, and spectator viewers', () => {
    const state = terminalState('ABANDONED', 'ABANDONED', { eliminatedSeat: 3 });
    for (const viewer of [0, 1, 2, 3, null]) {
      const redacted = redactV2State(state, viewer);
      expect(redacted.jokerCustody, `viewer ${viewer}`).toBeNull();
      // Other terminal disclosures must remain intact.
      expect(redacted.seed).toBe(state.seed);
      expect(redacted.revealedHands).not.toBeNull();
      expect(redacted.endReason).toBe('ABANDONED');
      expect(redacted.winnerSeat).toBeNull();
    }
  });

  it('fails closed for unknown or missing terminal reasons', () => {
    const unknown = terminalState('FUTURE_REASON' as V2EndReason, 'FINISHED');
    const missing = terminalState(null, 'FINISHED');
    for (const state of [unknown, missing]) {
      for (const viewer of [0, 1, null]) {
        expect(redactV2State(state, viewer).jokerCustody).toBeNull();
      }
    }
  });

  it('reveals the seed and every hand only after game over', () => {
    const created = startV2();
    expect(redactV2State(created, 0).seed).toBeNull();
    expect(redactV2State(created, 0).revealedHands).toBeNull();

    const draft = mutable(created);
    draft.phase = 'GAME_OVER';
    draft.status = 'FINISHED';
    draft.winnerSeat = 0;
    draft.endReason = 'LAST_WITH_JOKER';
    const state = draft as unknown as V2GameState;

    const redacted = redactV2State(state, 0);
    expect(redacted.seed).toBe(state.seed);
    expect(redacted.revealedHands).not.toBeNull();
    expect(redacted.revealedHands).toHaveLength(4);
    for (const revealed of redacted.revealedHands ?? []) {
      expect(revealed.hand).toEqual(seatOf(state, revealed.seat).hand);
    }
  });

  it('shows pending options and the drawn card only to the active viewer', () => {
    const draft = mutable(startV2());
    const actorSeat = 1;
    draft.activeSeat = actorSeat;
    draft.phase = 'AWAITING_DISCARD';
    draft.pending = { type: 'DISCARD', options: [cardAt(0)] };
    draft.drawn = { cardId: cardAt(1), from: 'DECK', targetSeat: null };
    const state = draft as unknown as V2GameState;

    const active = redactV2State(state, actorSeat);
    expect(active.pending).toEqual({ type: 'DISCARD', options: [cardAt(0)] });
    expect(active.drawn).toEqual({ cardId: cardAt(1), from: 'DECK', targetSeat: null });

    for (const viewer of [0, 2, null]) {
      const redacted = redactV2State(state, viewer);
      expect(redacted.pending).toBeNull();
      expect(redacted.drawn).toBeNull();
    }
  });

  it('redacts the named claim card while keeping claim identity public', () => {
    const created = startV2();
    const claimant = seatOf(created, 0);
    if (!claimant.playerId) throw new Error('No claimant player id');

    const draft = mutable(created);
    draft.claim = {
      claimId: 'claim-test',
      playerId: claimant.playerId,
      type: 'DISCARD_TARGET',
      cardId: cardAt(0),
      challengers: [1, 2],
      discardStart: 0,
      drawnCard: cardAt(1),
    };
    const state = draft as unknown as V2GameState;

    expect(redactV2State(state, 3).claim).toEqual({
      claimId: 'claim-test',
      seat: 0,
      type: 'DISCARD_TARGET',
      cardId: null,
      challengers: [1, 2],
    });
    expect(redactV2State(state, 0).claim).toEqual({
      claimId: 'claim-test',
      seat: 0,
      type: 'DISCARD_TARGET',
      cardId: cardAt(0),
      challengers: [1, 2],
    });
    expect(redactV2State(state, 1).claim).toEqual({
      claimId: 'claim-test',
      seat: 0,
      type: 'DISCARD_TARGET',
      cardId: null,
      challengers: [1, 2],
    });
    const claimJson = JSON.stringify(redactV2State(state, 3).claim);
    expect(claimJson).not.toContain(`"${cardAt(0)}"`);
    expect(claimJson).not.toContain(`"${cardAt(1)}"`);
  });

  it('keeps showdown secret choices private until the reveal', () => {
    const draft = mutable(startV2());
    draft.phase = 'SHOWDOWN_SETUP';
    draft.showdown = { contenders: [0, 1], secretChoices: { 0: cardAt(0), 1: cardAt(1) } };
    const setup = draft as unknown as V2GameState;

    expect(redactV2State(setup, 0).showdown).toEqual({
      contenders: [0, 1],
      secretChoices: { 0: cardAt(0) },
    });
    expect(redactV2State(setup, 1).showdown).toEqual({
      contenders: [0, 1],
      secretChoices: { 1: cardAt(1) },
    });
    expect(redactV2State(setup, 2).showdown).toEqual({ contenders: [0, 1], secretChoices: {} });
    expect(redactV2State(setup, null).showdown).toEqual({ contenders: [0, 1], secretChoices: {} });

    const revealedDraft = mutable(setup);
    revealedDraft.phase = 'SHOWDOWN_REVEAL';
    const revealed = revealedDraft as unknown as V2GameState;
    expect(redactV2State(revealed, 2).showdown).toEqual({
      contenders: [0, 1],
      secretChoices: { 0: cardAt(0), 1: cardAt(1) },
    });
    expect(redactV2State(revealed, null).showdown).toEqual({
      contenders: [0, 1],
      secretChoices: { 0: cardAt(0), 1: cardAt(1) },
    });
  });

  it('keeps revealed showdown choices available in the terminal game record', () => {
    const draft = mutable(startV2());
    draft.phase = 'GAME_OVER';
    draft.status = 'FINISHED';
    draft.winnerSeat = 0;
    draft.endReason = 'SHOWDOWN';
    draft.showdown = { contenders: [0, 1], secretChoices: { 0: cardAt(0), 1: cardAt(1) } };
    const over = draft as unknown as V2GameState;

    expect(redactV2State(over, 0).showdown).toEqual({
      contenders: [0, 1],
      secretChoices: { 0: cardAt(0), 1: cardAt(1) },
    });
    expect(redactV2State(over, 1).showdown).toEqual({
      contenders: [0, 1],
      secretChoices: { 0: cardAt(0), 1: cardAt(1) },
    });
    expect(redactV2State(over, 2).showdown).toEqual({
      contenders: [0, 1],
      secretChoices: { 0: cardAt(0), 1: cardAt(1) },
    });
    expect(redactV2State(over, null).showdown).toEqual({
      contenders: [0, 1],
      secretChoices: { 0: cardAt(0), 1: cardAt(1) },
    });
  });

  it('exposes public counters and copies the discard without aliasing', () => {
    const state = startV2();
    const redacted = redactV2State(state, 0);

    expect(redacted.deckCount).toBe(state.deck.length);
    expect(redacted.version).toBe(state.version);
    expect(redacted.seedCommit).toBe(state.seedCommit);
    expect(redacted.discard).toEqual(state.discard);
    expect(redacted.discard).not.toBe(state.discard);
  });

  it('does not mutate the state it projects', () => {
    const draft = mutable(startV2());
    draft.claim = {
      claimId: 'claim-purity',
      playerId: seatOf(draft as unknown as V2GameState, 0).playerId ?? '',
      type: 'KEEP',
      cardId: null,
      challengers: [1],
      discardStart: 0,
      drawnCard: null,
    };
    draft.phase = 'AWAITING_DISCARD';
    draft.pending = { type: 'DISCARD', options: [cardAt(0)] };
    draft.drawn = { cardId: cardAt(1), from: 'DECK', targetSeat: null };
    const state = draft as unknown as V2GameState;
    const before = structuredClone(state);

    deepFreeze(state);
    const redacted = redactV2State(state, 0);

    expect(state).toEqual(before);
    expect(redacted.you?.hand).not.toBe(seatOf(state, 0).hand);
    expect(redacted.you?.resources).not.toBe(seatOf(state, 0).resources);
  });
});

describe('v2 event redaction', () => {
  it('delivers private events only to the addressed seat', () => {
    const privateEvent = event('CARD_DRAWN', 'PRIVATE', 2, {
      cardId: cardAt(0),
      from: 'DECK',
    });

    expect(redactV2Events([privateEvent], 2)).toHaveLength(1);
    expect(redactV2Events([privateEvent], 1)).toHaveLength(0);
    expect(redactV2Events([privateEvent], null)).toHaveLength(0);
  });

  it('never forwards payload properties outside each event allowlist', () => {
    for (const [type, allowed] of Object.entries(EVENT_ALLOWLIST)) {
      const [redacted] = redactV2Events(
        [event(type as V2GameEvent['type'], 'PUBLIC', null, { ...PROBE_PAYLOAD })],
        0,
      );
      expect(redacted, `missing output for ${type}`).toBeDefined();
      if (!redacted) continue;
      const unexpected = Object.keys(redacted.payload).filter((key) => !allowed.includes(key));
      expect(unexpected, `unexpected payload properties for ${type}`).toEqual([]);
    }
  });

  it('publishes only the approved fields of random-event announcements', () => {
    const applied = event('EVENT_APPLIED', 'PUBLIC', 0, {
      event: 'BOUNTY',
      playerSeat: 0,
      influenceGained: 1,
      influenceAfter: 3,
      secret: 'LEAK',
      hands: [{ seat: 0, status: 'ACTIVE', hand: [cardAt(0)] }],
    });
    expect(redactV2Events([applied], 0)[0]?.payload).toEqual({
      event: 'BOUNTY',
      playerSeat: 0,
      targetSeat: null,
      duration: null,
      influenceGained: 1,
      influenceLost: null,
      influenceAfter: 3,
      targetInfluenceAfter: null,
      guardExclude: null,
      immuneToInfluenceLoss: null,
      skipNextSeat: null,
    });
    // Another seat learns the announcement but never the actor's resource total.
    expect(redactV2Events([applied], 1)[0]?.payload.influenceAfter).toBeNull();
    expect(redactV2Events([applied], 1)[0]?.payload).not.toHaveProperty('secret');
    // Unknown event names still fail closed.
    expect(
      redactV2Events([event('EVENT_APPLIED', 'PUBLIC', 0, { event: 'FUTURE', playerSeat: 0 })], 0)[0]
        ?.payload,
    ).toEqual({});
  });

  it('never forwards the custody log outside GAME_OVER', () => {
    const custody = [{ seq: 1, fromSeat: null, toSeat: 0, reason: 'DEAL', turnNumber: 1, at: 12 }];
    for (const type of Object.keys(EVENT_ALLOWLIST) as V2GameEvent['type'][]) {
      if (type === 'GAME_OVER') continue;
      const [redacted] = redactV2Events([event(type, 'PUBLIC', null, { jokerCustody: custody })], 0);
      expect(redacted?.payload ?? {}, `custody leaked through ${type}`).not.toHaveProperty('jokerCustody');
    }
  });

  it('reveals custody through normal GAME_OVER events', () => {
    const custody = CUSTODY_FIXTURE.map((entry) => ({ ...entry }));
    for (const reason of ['LAST_WITH_JOKER', 'DRAW', 'SHOWDOWN'] as const) {
      const over = event('GAME_OVER', 'PUBLIC', null, { reason, jokerCustody: custody, seed: 'seed' });
      expect(redactV2Events([over], 0)[0]?.payload.jokerCustody, reason).toEqual(custody);
    }
  });

  it('withholds custody from ABANDONED GAME_OVER events for every viewer', () => {
    const custody = CUSTODY_FIXTURE.map((entry) => ({ ...entry }));
    const over = event('GAME_OVER', 'PUBLIC', null, {
      winnerSeat: null,
      reason: 'ABANDONED',
      hands: [],
      jokerHolderSeat: null,
      jokerCustody: custody,
      seed: 'seed',
    });
    for (const viewer of [0, 1, 2, 3, null]) {
      const payload = redactV2Events([over], viewer)[0]?.payload;
      expect(payload?.jokerCustody, `viewer ${viewer}`).toBeNull();
      expect(payload?.seed).toBe('seed');
      expect(payload?.reason).toBe('ABANDONED');
      expect(JSON.stringify(payload)).not.toContain('DEAL');
    }
  });

  it('fails closed for unknown GAME_OVER event reasons', () => {
    const over = event('GAME_OVER', 'PUBLIC', null, {
      reason: 'FUTURE_REASON',
      jokerCustody: CUSTODY_FIXTURE,
      seed: 'seed',
    });
    expect(redactV2Events([over], 0)[0]?.payload.jokerCustody).toBeNull();
  });

  it('fails closed for malformed or unknown event types', () => {
    const failClosed = ['EVENT_APPLIED'] as const;
    for (const type of failClosed) {
      const [redacted] = redactV2Events(
        [event(type, 'PUBLIC', null, { secret: 'LEAK', effect: 'LEAK' })],
        0,
      );
      expect(redacted?.payload, `payload for ${type}`).toEqual({});
    }

    const unknown = event('UNKNOWN_EVENT' as V2GameEvent['type'], 'PUBLIC', null, {
      secret: 'LEAK',
      hand: [cardAt(0)],
    });
    expect(redactV2Events([unknown], 0)[0]?.payload).toEqual({});
  });

  it('strips resource values and unresolved card fields from claim events', () => {
    const claimMade = event('CLAIM_MADE', 'PUBLIC', null, {
      claimId: 'claim-1',
      seat: 0,
      type: 'DISCARD_TARGET',
      cardId: cardAt(0),
      influenceAfter: 2,
      secret: 'LEAK',
    });
    const [made] = redactV2Events([claimMade], 0);
    expect(made?.payload).toEqual({
      claimId: 'claim-1',
      seat: 0,
      type: 'DISCARD_TARGET',
      cardId: cardAt(0),
    });
    expect(made?.payload).not.toHaveProperty('influenceAfter');
    expect(made?.payload).not.toHaveProperty('secret');

    const hiddenFromOthers = redactV2Events([claimMade], 1)[0];
    expect(hiddenFromOthers?.payload).toEqual({
      claimId: 'claim-1',
      seat: 0,
      type: 'DISCARD_TARGET',
      cardId: null,
    });

    const spectatorMade = redactV2Events([claimMade], null)[0];
    expect(spectatorMade?.payload).toEqual({
      claimId: 'claim-1',
      seat: 0,
      type: 'DISCARD_TARGET',
      cardId: null,
    });

    const judged = event('CLAIM_JUDGED', 'PUBLIC', null, {
      claimId: 'claim-1',
      seat: 0,
      type: 'DISCARD_TARGET',
      cardId: cardAt(0),
      drawnCard: cardAt(1),
      truthful: true,
      outcome: 'TRUE',
      at: 12,
      claimantResolve: { before: 1, after: 2 },
      claimantInfluence: { before: 3, after: 2 },
      challengers: [{ seat: 1, influenceBefore: 3, influenceAfter: 2 }],
      secret: 'LEAK',
    });
    const [judgedOut] = redactV2Events([judged], 0);
    expect(judgedOut?.payload).toEqual({
      claimId: 'claim-1',
      seat: 0,
      type: 'DISCARD_TARGET',
      truthful: true,
      outcome: 'TRUE',
      reason: null,
      at: 12,
      challengers: [1],
      cardId: cardAt(0),
      drawnCard: null,
    });
    const judgedJson = JSON.stringify(judgedOut?.payload);
    expect(judgedJson).toContain(`"${cardAt(0)}"`);
    expect(judgedJson).not.toContain(`"${cardAt(1)}"`);
    expect(judgedJson).not.toContain('LEAK');
    expect(judgedJson).not.toContain('before');
    expect(judgedJson).not.toContain('after');

    const challenge = event('CHALLENGE', 'PUBLIC', null, {
      claimId: 'claim-1',
      challengerSeat: 1,
      claimantSeat: 0,
      influenceAfter: 2,
      secret: 'LEAK',
    });
    expect(redactV2Events([challenge], 0)[0]?.payload).toEqual({
      claimId: 'claim-1',
      challengerSeat: 1,
      claimantSeat: 0,
    });
  });

  it('reveals Joker identities in events only to the holder', () => {
    const drawn = event('JOKER_DRAWN', 'PUBLIC', null, {
      seat: 2,
      previousHolderSeat: 1,
      source: 'HAND',
      secret: 'LEAK',
    });
    expect(redactV2Events([drawn], 2)[0]?.payload).toEqual({ source: 'HAND', seat: 2 });
    expect(redactV2Events([drawn], 1)[0]?.payload).toEqual({ source: 'HAND', seat: null });
    expect(redactV2Events([drawn], null)[0]?.payload).toEqual({ source: 'HAND', seat: null });

    const transferred = event('JOKER_TRANSFERRED', 'PUBLIC', null, {
      fromSeat: 0,
      toSeat: 2,
      reason: 'FORFEIT',
      secret: 'LEAK',
    });
    for (const viewer of [0, 1, 2, null]) {
      expect(redactV2Events([transferred], viewer)[0]?.payload).toEqual({ reason: 'FORFEIT' });
    }

    const started = event('SHOWDOWN_STARTED', 'PUBLIC', null, {
      contenders: [0, 1],
      jokerHolderSeat: 0,
      turnNumber: 5,
      secret: 'LEAK',
    });
    expect(redactV2Events([started], 0)[0]?.payload).toEqual({
      contenders: [0, 1],
      turnNumber: 5,
      jokerHolderSeat: 0,
    });
    expect(redactV2Events([started], 1)[0]?.payload).toEqual({
      contenders: [0, 1],
      turnNumber: 5,
      jokerHolderSeat: null,
    });
  });

  it('keeps revealed showdown selections public in the terminal record (E5)', () => {
    const resolved = event('SHOWDOWN_RESOLVED', 'PUBLIC', null, {
      winnerSeat: 0,
      contenders: [0, 1],
      choices: { 0: cardAt(0), 1: cardAt(1) },
      reason: 'FORFEIT',
      secret: 'LEAK',
      hand: [cardAt(2)],
    });
    for (const viewer of [0, 1, 2, null]) {
      expect(redactV2Events([resolved], viewer)[0]?.payload).toEqual({
        winnerSeat: 0,
        contenders: [0, 1],
        choices: { 0: cardAt(0), 1: cardAt(1) },
        reason: 'FORFEIT',
      });
    }
  });

  it('keeps public discard and elimination data', () => {
    const eliminated = event('PLAYER_ELIMINATED', 'PUBLIC', null, {
      seat: 1,
      reason: 'JOKER_TAKEN',
      discardedCards: [cardAt(0)],
      secret: 'LEAK',
    });
    expect(redactV2Events([eliminated], 0)[0]?.payload).toEqual({
      seat: 1,
      reason: 'JOKER_TAKEN',
      discardedCards: [cardAt(0)],
    });

    const matched = event('MATCH_DISCARDED', 'PUBLIC', null, {
      seat: 0,
      drawnCard: cardAt(0),
      chosenCard: cardAt(1),
      pairId: 'pair-1',
      secret: 'LEAK',
    });
    expect(redactV2Events([matched], 1)[0]?.payload).toEqual({
      seat: 0,
      drawnCard: cardAt(0),
      chosenCard: cardAt(1),
      pairId: 'pair-1',
    });

    const discarded = event('CARD_DISCARDED', 'PUBLIC', null, {
      seat: 0,
      cardId: cardAt(0),
      reason: 'NO_MATCH',
      secret: 'LEAK',
    });
    expect(redactV2Events([discarded], 1)[0]?.payload).toEqual({
      seat: 0,
      cardId: cardAt(0),
      reason: 'NO_MATCH',
    });
  });

  it('reveals hands and seed through the terminal event only', () => {
    const over = event('GAME_OVER', 'PUBLIC', null, {
      winnerSeat: 0,
      reason: 'LAST_WITH_JOKER',
      hands: [
        { seat: 0, status: 'ACTIVE', hand: [cardAt(0)] },
        { seat: 1, status: 'ELIMINATED', hand: [] },
      ],
      jokerHolderSeat: 0,
      jokerCustody: [
        { seq: 1, fromSeat: null, toSeat: 0, reason: 'DEAL', turnNumber: 1, at: 1_000 },
        { seq: 2, fromSeat: 0, toSeat: 1, reason: 'FORFEIT', turnNumber: 2, at: 2_000 },
      ],
      seed: 'seed',
      secret: 'LEAK',
    });
    expect(redactV2Events([over], 1)[0]?.payload).toEqual({
      winnerSeat: 0,
      reason: 'LAST_WITH_JOKER',
      hands: [
        { seat: 0, status: 'ACTIVE', hand: [cardAt(0)] },
        { seat: 1, status: 'ELIMINATED', hand: [] },
      ],
      jokerHolderSeat: 0,
      jokerCustody: [
        { seq: 1, fromSeat: null, toSeat: 0, reason: 'DEAL', turnNumber: 1, at: 1_000 },
        { seq: 2, fromSeat: 0, toSeat: 1, reason: 'FORFEIT', turnNumber: 2, at: 2_000 },
      ],
      seed: 'seed',
    });
  });

  it('sanitizes game-start payloads to known public fields', () => {
    const started = event('GAME_STARTED', 'PUBLIC', null, {
      config: { minPlayers: 4, maxPlayers: 8, turnSeconds: 45, jokerSeeding: true, hidden: 'LEAK' },
      dealerSeat: 2,
      firstSeat: 0,
      seedCommit: 'commit',
      secret: 'LEAK',
    });
    expect(redactV2Events([started], 0)[0]?.payload).toEqual({
      config: { minPlayers: 4, maxPlayers: 8, turnSeconds: 45, jokerSeeding: true },
      dealerSeat: 2,
      firstSeat: 0,
      seedCommit: 'commit',
    });
  });

  it('does not mutate the events it redacts', () => {
    const events = [
      event('CLAIM_MADE', 'PUBLIC', null, {
        claimId: 'claim-1',
        seat: 0,
        type: 'KEEP',
        cardId: cardAt(0),
        influenceAfter: 2,
      }),
      event('CARD_DRAWN', 'PRIVATE', 1, { cardId: cardAt(1), from: 'DECK' }),
    ];
    const before = structuredClone(events);

    deepFreeze(events);
    const redacted = redactV2Events(events, 1);

    expect(events).toEqual(before);
    expect(redacted[1]?.payload).not.toBe(events[1]?.payload);
  });

  it('returns new collections rather than aliasing input arrays', () => {
    const state = startV2();
    const redacted = redactV2State(state, 0);
    expect(redacted.seats).not.toBe(state.seats);
    expect(redacted.you?.hand).not.toBe(seatOf(state, 0).hand);
    expect(redacted.you?.resources).not.toBe(seatOf(state, 0).resources);

    const events = [event('HAND_DEALT', 'PRIVATE', 0, { seat: 0, hand: [cardAt(0)] })];
    const output = redactV2Events(events, 0);
    expect(output).not.toBe(events);
    expect(output[0]?.payload).not.toBe(events[0]?.payload);
    expect(output[0]?.payload.hand).not.toBe(events[0]?.payload.hand);
  });
});

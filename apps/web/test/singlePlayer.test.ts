import { describe, expect, it } from 'vitest';
import {
  createV2Game,
  redactV2Events,
  redactV2State,
} from '@jokers-table/engine/v2';
import { botStep, createSinglePlayerInput } from '@jokers-table/engine/ai';
import { parseRoute } from '../src/app/router';
import { eventLine } from '../src/screens/table/TableSurface';
import type { MultiplayerEvent } from '../src/lib/multiplayer';

const PLAYER_COUNTS = [4, 6, 7, 8] as const;

function announcement(payload: Record<string, unknown>): MultiplayerEvent {
  return {
    seq: 1,
    type: 'EVENT_APPLIED',
    visibility: 'PUBLIC',
    seat: 0,
    payload,
  };
}

/**
 * Plays the human seat with the same bot policy the UI uses for rivals. This is
 * the fastest way to prove the browser-side loop (`createV2Game` → `botStep` →
 * `reduceV2`) reaches a real terminal state for every table size.
 */
function playSolo(playerCount: (typeof PLAYER_COUNTS)[number], seed: string) {
  const created = createV2Game(
    createSinglePlayerInput({ playerCount, humanSeat: 0, seed, humanName: 'You' }),
  );
  if (!created.ok) throw new Error(created.error.message);

  let state = created.state;
  const events = [...created.events];
  let steps = 0;

  while (state.phase !== 'GAME_OVER') {
    if (steps >= 8000) throw new Error(`solo ${playerCount}p table stalled`);
    // `-1` marks "no human seat", so the same policy drives every chair.
    const step = botStep(state, -1, { now: state.version * 1_000 });
    if (step.error) throw new Error(step.error);
    if (!step.acted) throw new Error(`no action in ${state.phase}`);
    events.push(...step.events);
    state = step.state;
    steps += 1;
  }

  return { state, events, steps };
}

describe('single-player route', () => {
  it('opens the solo table from /single-player', () => {
    const route = parseRoute('/single-player');
    expect(route).toEqual({ name: 'singlePlayer', config: { playerCount: 4, humanSeat: 0 } });
  });
});

describe('browser-side solo loop', () => {
  it('finishes a legitimate game at every supported table size', () => {
    for (const playerCount of PLAYER_COUNTS) {
      const { state, events, steps } = playSolo(playerCount, `web-solo-${playerCount}`);

      expect(state.phase, `${playerCount}p`).toBe('GAME_OVER');
      expect(state.status, `${playerCount}p`).toBe('FINISHED');
      expect(state.endReason, `${playerCount}p`).not.toBeNull();
      expect(steps, `${playerCount}p`).toBeLessThan(8000);

      const view = redactV2State(state, 0);
      expect(view.phase).toBe('GAME_OVER');
      expect(view.seats).toHaveLength(playerCount);
      expect(events.some((event) => event.type === 'GAME_OVER')).toBe(true);
    }
  });

  it('shows the human their own hand and never a rival hand', () => {
    const created = createV2Game(
      createSinglePlayerInput({ playerCount: 6, humanSeat: 2, seed: 'web-hidden' }),
    );
    if (!created.ok) throw new Error(created.error.message);

    const view = redactV2State(created.state, 2);
    const mine = created.state.seats[2]?.hand ?? [];
    expect(view.you?.hand).toEqual(mine);
    expect(view.seats).toHaveLength(6);

    const serialized = JSON.stringify(view);
    for (const seat of created.state.seats) {
      if (seat.seatIndex === 2) continue;
      for (const cardId of seat.hand) {
        expect(serialized.includes(cardId), `leaked ${cardId}`).toBe(false);
      }
    }
  });

  it('filters announcements through the viewer before display', () => {
    const { state, events } = playSolo(6, 'web-announcements-0');
    const view = redactV2State(state, 0);
    const visible = redactV2Events(events, 0);
    const applied = visible.filter((event) => event.type === 'EVENT_APPLIED');

    // Announcing is public; the reducer emits at most one per round.
    expect(applied.length).toBeGreaterThan(0);
    for (const event of applied) {
      expect(['BOUNTY', 'DEBT', 'GUARD', 'WARD', 'COURT', 'FATE']).toContain(
        event.payload.event,
      );
      // A rival's Influence total is never in the human's payload.
      if (event.payload.playerSeat !== 0) {
        expect(event.payload.influenceAfter).toBeNull();
      }
    }
    const lines = visible
      .map((event) => eventLine(event, view.seats, 0))
      .filter((line): line is string => line !== null);
    expect(lines.some((line) => line.includes('Influence') || line.includes('turn'))).toBe(true);
  });
});

describe('random-event announcements in the table log', () => {
  const seats = [
    { seatIndex: 0, name: 'You', status: 'ACTIVE', handCount: 5, isDealer: false, isActive: true, eliminationReason: null },
    { seatIndex: 1, name: 'Vesper', status: 'ACTIVE', handCount: 5, isDealer: false, isActive: false, eliminationReason: null },
  ];

  it('describes every approved event from the viewer’s perspective', () => {
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ event: 'BOUNTY', playerSeat: 0, influenceGained: 1, influenceAfter: 2 }, 'BOUNTY'],
      [{ event: 'DEBT', playerSeat: 0, influenceLost: 1, influenceAfter: 0 }, 'DEBT'],
      [{ event: 'GUARD', playerSeat: 0, guardExclude: true, duration: 'until end of turn' }, 'GUARD'],
      [{ event: 'WARD', playerSeat: 0, immuneToInfluenceLoss: true, duration: 'until start of next turn' }, 'WARD'],
      [{ event: 'COURT', playerSeat: 0, targetSeat: 1, influenceLost: 1, targetInfluenceAfter: 1 }, 'COURT'],
      [{ event: 'FATE', playerSeat: 0, skipNextSeat: true, duration: 'next turn boundary only' }, 'FATE'],
    ];

    for (const [payload, label] of cases) {
      const line = eventLine(announcement(payload), seats, 0);
      expect(line, label).not.toBeNull();
      expect(line, label).toContain(label);
    }
  });

  it('never names a hidden hand even for COURT and FATE', () => {
    for (const event of ['COURT', 'FATE', 'GUARD', 'WARD'] as const) {
      const line = eventLine(
        announcement({ event, playerSeat: 1, targetSeat: 0, duration: 'until end of turn' }),
        seats,
        0,
      );
      expect(line).not.toBeNull();
      expect(line).not.toContain('?');
    }
  });

  it('stays silent for unknown events instead of leaking the payload', () => {
    const line = eventLine(announcement({ event: 'FUTURE', secret: 'LEAK' }), seats, 0);
    expect(line).toBeNull();
  });
});

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  canStartTable,
  hostSeatOf,
  removePlayer,
  sortBySeat,
  upsertPlayer,
  type LobbyPlayer,
} from '../src/state/lobbyRoster';

const MIN_PLAYERS = 4;

function player(seat: number, overrides: Partial<LobbyPlayer> = {}): LobbyPlayer {
  return {
    seat,
    name: `Player ${seat}`,
    ready: false,
    isHost: false,
    connected: true,
    ...overrides,
  };
}

describe('lobby roster host identity', () => {
  it('keeps the room creator as host when another player joins', () => {
    const roster = upsertPlayer([player(0, { isHost: true })], player(1));
    expect(hostSeatOf(roster)).toBe(0);
    expect(roster.find((entry) => entry.isHost)?.seat).toBe(0);
  });

  it('does not promote the third or fourth joiner to host', () => {
    let roster = upsertPlayer([player(0, { isHost: true })], player(1));
    roster = upsertPlayer(roster, player(2));
    roster = upsertPlayer(roster, player(3));
    expect(hostSeatOf(roster)).toBe(0);
    expect(roster.filter((entry) => entry.isHost)).toHaveLength(1);
  });

  it('does not hand the host role to a joiner in a recycled lower seat', () => {
    // Host was seat 1 after seat 0 left; a new player takes free seat 0.
    const roster = upsertPlayer([player(1, { isHost: true }), player(2)], player(0));
    expect(hostSeatOf(roster)).toBe(1);
    expect(roster.find((entry) => entry.seat === 0)?.isHost).toBe(false);
  });

  it('keeps the server-designated host after a reconnect WELCOME', () => {
    const before = [player(0, { isHost: true }), player(1), player(2)];
    // Reconnect WELCOME repeats the same seat with the server-provided flag.
    const roster = upsertPlayer(before, player(0, { isHost: true, connected: true }));
    expect(hostSeatOf(roster)).toBe(0);
    // A non-host reconnect must not gain the flag.
    const after = upsertPlayer(roster, player(1, { isHost: false }));
    expect(hostSeatOf(after)).toBe(0);
  });

  it('reflects the server-promoted host after the host leaves', () => {
    // Server drops seat 0 and re-advertises seat 1 as host via PLAYER_JOINED.
    const afterLeave = removePlayer([player(0, { isHost: true }), player(1), player(2)], 0);
    expect(hostSeatOf(afterLeave)).toBeNull();
    const promoted = upsertPlayer(afterLeave, player(1, { isHost: true }));
    expect(hostSeatOf(promoted)).toBe(1);
    expect(promoted.map((entry) => entry.seat)).toEqual([1, 2]);
  });

  it('keeps the roster ordered by seat without re-electing a host', () => {
    const roster = sortBySeat([player(3), player(1, { isHost: true }), player(2)]);
    expect(roster.map((entry) => entry.seat)).toEqual([1, 2, 3]);
    expect(hostSeatOf(roster)).toBe(1);
  });
});

describe('lobby Start gating', () => {
  function readyRoster(hostSeat: number, size = MIN_PLAYERS): LobbyPlayer[] {
    return Array.from({ length: size }, (_, seat) =>
      player(seat, { ready: true, isHost: seat === hostSeat }),
    );
  }

  it('enables Start only for the actual host when everyone is ready', () => {
    const roster = readyRoster(0);
    expect(canStartTable(roster, 0, MIN_PLAYERS)).toBe(true);
    expect(canStartTable(roster, 1, MIN_PLAYERS)).toBe(false);
    expect(canStartTable(roster, null, MIN_PLAYERS)).toBe(false);
  });

  it('refuses to start below the four-player minimum or before all are ready', () => {
    expect(canStartTable(readyRoster(0, 3), 0, MIN_PLAYERS)).toBe(false);
    const notReady = readyRoster(0).map((entry, index) =>
      index === 2 ? { ...entry, ready: false } : entry,
    );
    expect(canStartTable(notReady, 0, MIN_PLAYERS)).toBe(false);
  });

  it('follows the promoted host after the original host leaves', () => {
    const roster = readyRoster(1).filter((entry) => entry.seat !== 0);
    // Rebuild with seat 1 as host and four ready seats (1..4).
    const promoted = [
      player(1, { ready: true, isHost: true }),
      player(2, { ready: true }),
      player(3, { ready: true }),
      player(4, { ready: true }),
    ];
    expect(canStartTable(roster, 1, MIN_PLAYERS)).toBe(false); // only 3 seated
    expect(canStartTable(promoted, 1, MIN_PLAYERS)).toBe(true);
    expect(canStartTable(promoted, 2, MIN_PLAYERS)).toBe(false);
  });
});

describe('landing page copy', () => {
  it('advertises four to eight players', () => {
    const source = readFileSync(
      fileURLToPath(new URL('../src/screens/LandingScreen.tsx', import.meta.url)),
      'utf8',
    );
    expect(source).toContain('<dd>4 - 8</dd>');
    expect(source).not.toContain('<dd>3 - 8</dd>');
  });
});

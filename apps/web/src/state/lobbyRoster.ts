/**
 * Pure lobby-roster helpers. Host identity is authoritative on the server:
 * the roster only carries the server-provided `isHost` flag, and nothing here
 * re-elects a host from seat numbers.
 */

export interface LobbyPlayer {
  readonly seat: number;
  readonly name: string;
  readonly ready: boolean;
  readonly isHost: boolean;
  readonly connected: boolean;
}

/** Keeps the roster ordered by seat without touching host flags. */
export function sortBySeat(players: readonly LobbyPlayer[]): readonly LobbyPlayer[] {
  return [...players].sort((a, b) => a.seat - b.seat);
}

/**
 * Adds or updates one roster entry. The host flag is copied from `next` so a
 * server host re-advertisement (which reuses PLAYER_JOINED) is respected.
 */
export function upsertPlayer(
  players: readonly LobbyPlayer[],
  next: LobbyPlayer,
): readonly LobbyPlayer[] {
  const existing = players.find((player) => player.seat === next.seat);
  if (!existing) return sortBySeat([...players, next]);
  return sortBySeat(
    players.map((player) =>
      player.seat === next.seat
        ? {
            ...player,
            name: next.name || player.name,
            ready: next.ready,
            isHost: next.isHost,
            connected: next.connected,
          }
        : player,
    ),
  );
}

export function removePlayer(
  players: readonly LobbyPlayer[],
  seat: number,
): readonly LobbyPlayer[] {
  return sortBySeat(players.filter((player) => player.seat !== seat));
}

/** The server-designated host seat, or null when no host is known yet. */
export function hostSeatOf(players: readonly LobbyPlayer[]): number | null {
  return players.find((player) => player.isHost)?.seat ?? null;
}

/**
 * The Start control is enabled only for the server-designated host once the
 * table has the minimum seated players and everyone is ready.
 */
export function canStartTable(
  roster: readonly LobbyPlayer[],
  mySeat: number | null,
  minPlayers: number,
): boolean {
  const hostSeat = hostSeatOf(roster);
  const youAreHost = mySeat !== null && mySeat >= 0 && hostSeat === mySeat;
  const allReady = roster.length >= minPlayers && roster.every((player) => player.ready);
  return youAreHost && allReady;
}

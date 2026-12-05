export type SeatPosition = {
  x: number;
  y: number;
};

/**
 * Opponent positions around the table. The local player is always at the
 * bottom of the ellipse, so opponents are distributed from the lower-left
 * clockwise around the top.
 */
export function opponentPositions(totalPlayers: number): SeatPosition[] {
  const count = Math.max(0, totalPlayers - 1);
  const positions: SeatPosition[] = [];
  const step = 360 / Math.max(totalPlayers, 3);

  for (let i = 0; i < count; i += 1) {
    const angle = (90 + (i + 1) * step) * (Math.PI / 180);
    positions.push({
      x: 50 + Math.cos(angle) * 42,
      y: 49 + Math.sin(angle) * 34,
    });
  }

  return positions;
}

export function formatRoomCode(value: string): string {
  return value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase();
}

export function formatTimer(seconds: number): string {
  const safe = Math.max(0, Math.min(99, Math.round(seconds)));
  return `0:${String(safe).padStart(2, '0')}`;
}

export function formatDb(value: number): string {
  if (value <= -60) return 'Silent';
  return `${value > 0 ? '+' : ''}${value.toFixed(0)} dB`;
}

export function playerInitial(name: string): string {
  return name.trim().charAt(0).toUpperCase() || '?';
}

export function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

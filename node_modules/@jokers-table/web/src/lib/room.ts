export type RoomMeta = {
  code: string;
  name: string;
  seats: number;
  spectators: boolean;
  voice: boolean;
  host: string;
  createdAt: number;
};

const PREFIX = 'jokers-table.room.';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function key(code: string): string {
  return `${PREFIX}${code}`;
}

export function generateRoomCode(): string {
  const bytes = new Uint8Array(8);

  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  let code = '';
  for (const byte of bytes) {
    code += ALPHABET[byte % ALPHABET.length] ?? 'A';
  }
  return code;
}

export function saveRoomMeta(meta: RoomMeta): void {
  try {
    window.sessionStorage.setItem(key(meta.code), JSON.stringify(meta));
  } catch {
    // Session storage can be unavailable; the preview still works.
  }
}

export function readRoomMeta(code: string): RoomMeta | null {
  try {
    const raw = window.sessionStorage.getItem(key(code));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RoomMeta>;
    if (!parsed.code) return null;

    return {
      code: parsed.code,
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name : 'The back room',
      seats: typeof parsed.seats === 'number' ? parsed.seats : 8,
      spectators: parsed.spectators ?? false,
      voice: parsed.voice ?? false,
      host: typeof parsed.host === 'string' ? parsed.host : 'Host',
      createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function inviteLink(code: string): string {
  if (typeof window === 'undefined') return `/join?code=${code}`;
  return `${window.location.origin}/join?code=${code}`;
}

export function inviteText(code: string): string {
  return `Join my Joker's Table — code ${code}\n${inviteLink(code)}`;
}

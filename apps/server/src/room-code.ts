const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_LENGTH = 6;

/** Generates a human-friendly, unambiguous room code (no 0/O/1/I). */
export function generateRoomCode(length: number = ROOM_CODE_LENGTH): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let code = '';
  for (const byte of bytes) {
    code += ROOM_CODE_ALPHABET.charAt(byte % ROOM_CODE_ALPHABET.length);
  }
  return code;
}

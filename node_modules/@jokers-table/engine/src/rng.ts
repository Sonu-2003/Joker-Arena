import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';

/**
 * Deterministic, serializable randomness.
 *
 * The reducer never calls a CSPRNG. A 32-byte seed is generated once by the
 * server (see `generateSeed`), and a counter-based HMAC-SHA256 stream turns it
 * into unbiased integers. `cursor` counts 32-bit words consumed, so the whole
 * stream can be recreated from `{ seed, cursor }` during replay.
 */

const TWO_POW_32 = 0x1_0000_0000;
const BLOCK_WORDS = 8;

export interface CryptoLike {
  getRandomValues<T extends ArrayBufferView>(array: T): T;
}

export function generateSeed(): Uint8Array {
  const webCrypto = (globalThis as { crypto?: CryptoLike }).crypto;
  if (!webCrypto || typeof webCrypto.getRandomValues !== 'function') {
    throw new Error('A cryptographically secure random source is unavailable');
  }
  return webCrypto.getRandomValues(new Uint8Array(32));
}

export function toHex(bytes: Uint8Array): string {
  let out = '';
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
  return out;
}

export function fromHex(hex: string): Uint8Array {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]*$/i.test(hex)) {
    throw new Error('Invalid hexadecimal string');
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function utf8(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

/**
 * Accepts an explicit 32-byte seed, or hashes a string for deterministic tests
 * and tools. Production callers should pass `generateSeed()`.
 */
export function normalizeSeed(seed: Uint8Array | string): Uint8Array {
  if (seed instanceof Uint8Array) {
    if (seed.length !== 32) throw new Error('Seed must be exactly 32 bytes');
    return new Uint8Array(seed);
  }
  if (/^[0-9a-f]{64}$/i.test(seed)) return fromHex(seed);
  return sha256(utf8(seed));
}

export function commitSeed(seed: Uint8Array): string {
  return toHex(sha256(seed));
}

export class SeededRng {
  readonly seed: Uint8Array;
  cursor: number;

  private block = 0;
  private buffer = new Uint32Array(BLOCK_WORDS);
  private offset = BLOCK_WORDS;

  constructor(seed: Uint8Array, cursor = 0) {
    if (seed.length !== 32) throw new Error('Seed must be exactly 32 bytes');
    if (!Number.isSafeInteger(cursor) || cursor < 0) throw new Error('Invalid RNG cursor');
    this.seed = new Uint8Array(seed);
    this.cursor = 0;
    this.block = Math.floor(cursor / BLOCK_WORDS);
    this.offset = BLOCK_WORDS;
    this.refill();
    this.offset = cursor % BLOCK_WORDS;
    this.cursor = cursor;
  }

  private refill(): void {
    if (this.offset < BLOCK_WORDS) return;
    const counter = new Uint8Array(8);
    new DataView(counter.buffer).setBigUint64(0, BigInt(this.block), false);
    const block = hmac(sha256, this.seed, counter);
    const view = new DataView(block.buffer, block.byteOffset, block.byteLength);
    for (let i = 0; i < BLOCK_WORDS; i += 1) {
      this.buffer[i] = view.getUint32(i * 4, false);
    }
    this.block += 1;
    this.offset = 0;
  }

  nextUint32(): number {
    this.refill();
    const word = this.buffer[this.offset];
    if (word === undefined) throw new Error('RNG buffer failed to refill');
    this.offset += 1;
    this.cursor += 1;
    return word >>> 0;
  }

  /** Uniform integer in [0, maxExclusive), with rejection sampling (no modulo bias). */
  nextInt(maxExclusive: number): number {
    if (!Number.isSafeInteger(maxExclusive) || maxExclusive <= 0) {
      throw new Error('maxExclusive must be a positive integer');
    }
    if (maxExclusive > TWO_POW_32) throw new Error('Range exceeds the RNG word size');
    const limit = TWO_POW_32 - (TWO_POW_32 % maxExclusive);
    for (;;) {
      const word = this.nextUint32();
      if (word < limit) return word % maxExclusive;
    }
  }
}

export function shuffleInPlace<T>(items: T[], rng: SeededRng): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = rng.nextInt(i + 1);
    const a = items[i];
    const b = items[j];
    if (a === undefined || b === undefined) throw new Error('Shuffle index out of bounds');
    items[i] = b;
    items[j] = a;
  }
  return items;
}

export function pick<T>(items: readonly T[], rng: SeededRng): T {
  if (items.length === 0) throw new Error('Cannot pick from an empty list');
  const item = items[rng.nextInt(items.length)];
  if (item === undefined) throw new Error('Pick index out of bounds');
  return item;
}

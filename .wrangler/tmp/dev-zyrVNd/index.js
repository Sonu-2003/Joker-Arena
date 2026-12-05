var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// apps/server/src/room-code.ts
var ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
var ROOM_CODE_LENGTH = 8;
function generateRoomCode(length = ROOM_CODE_LENGTH) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let code = "";
  for (const byte of bytes) {
    code += ROOM_CODE_ALPHABET.charAt(byte % ROOM_CODE_ALPHABET.length);
  }
  return code;
}
__name(generateRoomCode, "generateRoomCode");

// apps/server/src/do.ts
import { DurableObject } from "cloudflare:workers";

// packages/engine/src/cards.ts
var SUITS = ["C", "D", "H", "S"];
var RANKS = [
  "A",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "J",
  "Q",
  "K"
];
var SUIT_SYMBOL = {
  C: "\u2663",
  D: "\u2666",
  H: "\u2665",
  S: "\u2660"
};
var SUIT_NAME = {
  C: "clubs",
  D: "diamonds",
  H: "hearts",
  S: "spades"
};
var RANK_NAME = {
  A: "ace",
  "2": "two",
  "3": "three",
  "4": "four",
  "5": "five",
  "6": "six",
  "7": "seven",
  "8": "eight",
  "9": "nine",
  "10": "ten",
  J: "jack",
  Q: "queen",
  K: "king"
};
var JOKER_ID = "JOKER";
function makeStandardCard(rank, suit) {
  return Object.freeze({
    id: `${rank}${suit}`,
    rank,
    suit,
    isJoker: false,
    label: `${RANK_NAME[rank]} of ${SUIT_NAME[suit]}`,
    shortLabel: `${rank}${SUIT_SYMBOL[suit]}`
  });
}
__name(makeStandardCard, "makeStandardCard");
var JOKER = Object.freeze({
  id: JOKER_ID,
  rank: null,
  suit: null,
  isJoker: true,
  label: "The Joker",
  shortLabel: "\u2605"
});
var STANDARD_CARDS = Object.freeze(
  SUITS.flatMap((suit) => RANKS.map((rank) => makeStandardCard(rank, suit)))
);
var ALL_CARDS = Object.freeze([...STANDARD_CARDS, JOKER]);
var CARD_BY_ID = new Map(ALL_CARDS.map((card) => [card.id, card]));
function cardById(id) {
  const card = CARD_BY_ID.get(id);
  if (!card) throw new Error(`Unknown card: ${id}`);
  return card;
}
__name(cardById, "cardById");
function isJoker(id) {
  return id === JOKER_ID;
}
__name(isJoker, "isJoker");
function rankOf(id) {
  return cardById(id).rank;
}
__name(rankOf, "rankOf");
function cardsMatch(a, b) {
  if (isJoker(a) || isJoker(b)) return false;
  return rankOf(a) === rankOf(b);
}
__name(cardsMatch, "cardsMatch");
function findMatchingCards(hand, drawn) {
  if (isJoker(drawn)) return [];
  return hand.filter((card) => cardsMatch(card, drawn));
}
__name(findMatchingCards, "findMatchingCards");
function createDeck() {
  return ALL_CARDS.map((card) => card.id);
}
__name(createDeck, "createDeck");

// node_modules/@noble/hashes/utils.js
function isBytes(a) {
  return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in a && a.BYTES_PER_ELEMENT === 1;
}
__name(isBytes, "isBytes");
var atitle = /* @__PURE__ */ __name((title) => title ? `"${title}" ` : "", "atitle");
function anumber(n, title = "") {
  if (typeof n !== "number")
    throw new TypeError(atitle(title) + "expected number, got " + typeof n);
  if (!Number.isSafeInteger(n) || n < 0)
    throw new RangeError(atitle(title) + "expected integer >= 0, got " + n);
  return n;
}
__name(anumber, "anumber");
function abytes(value, length, title = "") {
  if (isBytes(value) && (length === void 0 || value.length === length))
    return value;
  if (length !== void 0)
    anumber(length, "length");
  const bytes = isBytes(value);
  const ofLen = length !== void 0 ? ` of length ${length}` : "";
  const got = bytes ? `length=${value.length}` : `type=${typeof value}`;
  const message = atitle(title) + "expected Uint8Array" + ofLen + ", got " + got;
  if (!bytes)
    throw new TypeError(message);
  throw new RangeError(message);
}
__name(abytes, "abytes");
function ahash(h) {
  if (typeof h !== "function" || typeof h.create !== "function")
    throw new TypeError("expected hash wrapped by utils.createHasher");
  anumber(h.outputLen);
  anumber(h.blockLen);
  if (h.outputLen < 1 || h.blockLen < 1)
    throw new Error("hash blockLen / outputLen must be >= 1");
}
__name(ahash, "ahash");
var aobject = /* @__PURE__ */ __name((value, label) => {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new TypeError((label === "object" ? "" : `"${label}" `) + "expected object, got type=" + typeof value);
}, "aobject");
var aopts = /* @__PURE__ */ __name((value, label) => {
  aobject(value, label);
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null)
    throw new TypeError(`"${label}" expected plain object`);
  if (Object.hasOwn(value, "__proto__"))
    throw new TypeError(`"${label}.__proto__" is not allowed`);
}, "aopts");
function aexists(instance, checkFinished = true) {
  if (instance.destroyed)
    throw new Error("hash was destroyed");
  if (checkFinished && instance.finished)
    throw new Error("digest() was already called");
}
__name(aexists, "aexists");
function aoutput(out, instance) {
  abytes(out, void 0, "output");
  const min = instance.outputLen;
  if (!(out.length >= min)) {
    throw new RangeError('"output" expected length >= ' + min);
  }
}
__name(aoutput, "aoutput");
function clean(...arrays) {
  for (let i = 0; i < arrays.length; i++) {
    arrays[i].fill(0);
  }
}
__name(clean, "clean");
function createView(arr) {
  return new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
}
__name(createView, "createView");
function rotr(word, shift) {
  return word << 32 - shift | word >>> shift;
}
__name(rotr, "rotr");
function checkOpts(defaults, opts, title = "opts") {
  aopts(defaults, "defaults");
  if (opts !== void 0)
    aopts(opts, title);
  const merged = Object.assign(/* @__PURE__ */ Object.create(null), defaults, opts);
  return merged;
}
__name(checkOpts, "checkOpts");
function createHasher(hashCons, info = {}) {
  if (typeof hashCons !== "function")
    throw new TypeError('"hashCons" expected function, got type=' + typeof hashCons);
  info = checkOpts({}, info, "info");
  const hashC = /* @__PURE__ */ __name((msg, opts) => hashCons(opts).update(msg).digest(), "hashC");
  const tmp = hashCons(void 0);
  hashC.outputLen = tmp.outputLen;
  hashC.blockLen = tmp.blockLen;
  hashC.canXOF = tmp.canXOF;
  hashC.create = (opts) => hashCons(opts);
  Object.assign(hashC, info);
  return Object.freeze(hashC);
}
__name(createHasher, "createHasher");
var oidNist = /* @__PURE__ */ __name((suffix) => ({
  // Current NIST hashAlgs suffixes used here fit in one DER subidentifier octet.
  // Larger suffix values would need base-128 OID encoding and a different length byte.
  oid: Uint8Array.from([6, 9, 96, 134, 72, 1, 101, 3, 4, 2, suffix])
}), "oidNist");

// node_modules/@noble/hashes/hmac.js
var _HMAC = class {
  static {
    __name(this, "_HMAC");
  }
  oHash;
  iHash;
  blockLen;
  outputLen;
  canXOF = false;
  finished = false;
  destroyed = false;
  constructor(hash, key) {
    ahash(hash);
    abytes(key, void 0, "key");
    this.iHash = hash.create();
    if (typeof this.iHash.update !== "function")
      throw new Error("expected Hash instance");
    this.blockLen = this.iHash.blockLen;
    this.outputLen = this.iHash.outputLen;
    const blockLen = this.blockLen;
    const pad = new Uint8Array(blockLen);
    pad.set(key.length > blockLen ? hash.create().update(key).digest() : key);
    for (let i = 0; i < pad.length; i++)
      pad[i] ^= 54;
    this.iHash.update(pad);
    this.oHash = hash.create();
    for (let i = 0; i < pad.length; i++)
      pad[i] ^= 54 ^ 92;
    this.oHash.update(pad);
    clean(pad);
  }
  update(buf) {
    aexists(this);
    this.iHash.update(buf);
    return this;
  }
  digestInto(out) {
    aexists(this);
    aoutput(out, this);
    this.finished = true;
    const buf = out.subarray(0, this.outputLen);
    this.iHash.digestInto(buf);
    this.oHash.update(buf);
    this.oHash.digestInto(buf);
    this.destroy();
  }
  digest() {
    const out = new Uint8Array(this.oHash.outputLen);
    this.digestInto(out);
    return out;
  }
  _cloneInto(to) {
    to ||= Object.create(Object.getPrototypeOf(this), {});
    const { oHash, iHash, finished, destroyed, blockLen, outputLen, canXOF } = this;
    to = to;
    to.finished = finished;
    to.destroyed = destroyed;
    to.blockLen = blockLen;
    to.outputLen = outputLen;
    to.canXOF = canXOF;
    to.oHash = oHash._cloneInto(to.oHash);
    to.iHash = iHash._cloneInto(to.iHash);
    return to;
  }
  clone() {
    return this._cloneInto();
  }
  destroy() {
    this.destroyed = true;
    this.oHash.destroy();
    this.iHash.destroy();
  }
};
var hmac = /* @__PURE__ */ (() => {
  const hmac_ = /* @__PURE__ */ __name(((hash, key, message) => new _HMAC(hash, key).update(message).digest()), "hmac_");
  hmac_.create = (hash, key) => new _HMAC(hash, key);
  return hmac_;
})();

// node_modules/@noble/hashes/_u64.js
var fromNumH = /* @__PURE__ */ __name((n) => n / 2 ** 32 | 0, "fromNumH");
var fromNumL = /* @__PURE__ */ __name((n) => n >>> 0, "fromNumL");
function setU64FromNum(view, byteOffset, n, isLE) {
  const h = fromNumH(n);
  const l = fromNumL(n);
  view.setUint32(byteOffset, isLE ? l : h, isLE);
  view.setUint32(byteOffset + 4, isLE ? h : l, isLE);
}
__name(setU64FromNum, "setU64FromNum");

// node_modules/@noble/hashes/_md.js
function Chi(a, b, c) {
  return a & b ^ ~a & c;
}
__name(Chi, "Chi");
function Maj(a, b, c) {
  return a & b ^ a & c ^ b & c;
}
__name(Maj, "Maj");
var HashMD = class {
  static {
    __name(this, "HashMD");
  }
  blockLen;
  outputLen;
  canXOF = false;
  padOffset;
  isLE;
  // For partial updates less than block size
  buffer;
  view;
  finished = false;
  length = 0;
  pos = 0;
  destroyed = false;
  constructor(blockLen, outputLen, padOffset, isLE) {
    this.blockLen = blockLen;
    this.outputLen = outputLen;
    this.padOffset = padOffset;
    this.isLE = isLE;
    this.buffer = new Uint8Array(blockLen);
    this.view = createView(this.buffer);
  }
  update(data) {
    aexists(this);
    abytes(data);
    const { view, buffer, blockLen } = this;
    const len = data.length;
    let processed = false;
    for (let pos = 0; pos < len; ) {
      const take = Math.min(blockLen - this.pos, len - pos);
      if (take === blockLen) {
        const dataView = createView(data);
        for (; blockLen <= len - pos; pos += blockLen)
          this.process(dataView, pos);
        processed = true;
        continue;
      }
      buffer.set(pos === 0 && take === len ? data : data.subarray(pos, pos + take), this.pos);
      this.pos += take;
      pos += take;
      if (this.pos === blockLen) {
        this.process(view, 0);
        this.pos = 0;
        processed = true;
      }
    }
    this.length += data.length;
    if (processed)
      this.roundClean();
    return this;
  }
  digestInto(out) {
    aexists(this);
    aoutput(out, this);
    this.finished = true;
    const { buffer, view, blockLen, isLE } = this;
    let { pos } = this;
    buffer[pos++] = 128;
    buffer.fill(0, pos);
    if (this.padOffset > blockLen - pos) {
      this.process(view, 0);
      buffer.fill(0);
    }
    setU64FromNum(view, blockLen - 8, this.length * 8, isLE);
    this.process(view, 0);
    this.roundClean();
    const oview = out === buffer ? view : createView(out);
    const len = this.outputLen;
    const outLen = len / 4;
    const state = this.get();
    if (len % 4 || outLen > state.length)
      throw new Error("invalid outputLen");
    for (let i = 0; i < outLen; i++)
      oview.setUint32(4 * i, state[i], isLE);
  }
  digest() {
    const { buffer, outputLen } = this;
    this.digestInto(buffer);
    const res = buffer.slice(0, outputLen);
    this.destroy();
    return res;
  }
  _cloneIntoMeta(to) {
    const { buffer, length, finished, destroyed, pos } = this;
    to.destroyed = destroyed;
    to.finished = finished;
    to.length = length;
    to.pos = pos;
    if (pos)
      to.buffer.set(buffer);
    return to;
  }
  clone() {
    return this._cloneInto();
  }
};
var SHA256_IV = /* @__PURE__ */ Uint32Array.from([
  1779033703,
  3144134277,
  1013904242,
  2773480762,
  1359893119,
  2600822924,
  528734635,
  1541459225
]);

// node_modules/@noble/hashes/sha2.js
var SHA256_K = /* @__PURE__ */ Uint32Array.from([
  1116352408,
  1899447441,
  3049323471,
  3921009573,
  961987163,
  1508970993,
  2453635748,
  2870763221,
  3624381080,
  310598401,
  607225278,
  1426881987,
  1925078388,
  2162078206,
  2614888103,
  3248222580,
  3835390401,
  4022224774,
  264347078,
  604807628,
  770255983,
  1249150122,
  1555081692,
  1996064986,
  2554220882,
  2821834349,
  2952996808,
  3210313671,
  3336571891,
  3584528711,
  113926993,
  338241895,
  666307205,
  773529912,
  1294757372,
  1396182291,
  1695183700,
  1986661051,
  2177026350,
  2456956037,
  2730485921,
  2820302411,
  3259730800,
  3345764771,
  3516065817,
  3600352804,
  4094571909,
  275423344,
  430227734,
  506948616,
  659060556,
  883997877,
  958139571,
  1322822218,
  1537002063,
  1747873779,
  1955562222,
  2024104815,
  2227730452,
  2361852424,
  2428436474,
  2756734187,
  3204031479,
  3329325298
]);
var SHA256_W = /* @__PURE__ */ new Uint32Array(64);
var SHA2_32B = class extends HashMD {
  static {
    __name(this, "SHA2_32B");
  }
  // We cannot use array here since array allows indexing by variable
  // which means optimizer/compiler cannot use registers.
  // Numeric initializers matter: starting the fields as `undefined` changes
  // V8's field representation and makes sha256 3x slower (measured).
  A = 0;
  B = 0;
  C = 0;
  D = 0;
  E = 0;
  F = 0;
  G = 0;
  H = 0;
  constructor(outputLen, IV) {
    super(64, outputLen, 8, false);
    this.A = IV[0] | 0;
    this.B = IV[1] | 0;
    this.C = IV[2] | 0;
    this.D = IV[3] | 0;
    this.E = IV[4] | 0;
    this.F = IV[5] | 0;
    this.G = IV[6] | 0;
    this.H = IV[7] | 0;
  }
  get() {
    const { A, B, C, D, E, F, G, H } = this;
    return [A, B, C, D, E, F, G, H];
  }
  // prettier-ignore
  set(A, B, C, D, E, F, G, H) {
    this.A = A | 0;
    this.B = B | 0;
    this.C = C | 0;
    this.D = D | 0;
    this.E = E | 0;
    this.F = F | 0;
    this.G = G | 0;
    this.H = H | 0;
  }
  _cloneInto(to) {
    (to ||= new this.constructor()).set(...this.get());
    return this._cloneIntoMeta(to);
  }
  process(view, offset) {
    for (let i = 0; i < 16; i++, offset += 4)
      SHA256_W[i] = view.getUint32(offset, false);
    for (let i = 16; i < 64; i++) {
      const W15 = SHA256_W[i - 15];
      const W2 = SHA256_W[i - 2];
      const s0 = rotr(W15, 7) ^ rotr(W15, 18) ^ W15 >>> 3;
      const s1 = rotr(W2, 17) ^ rotr(W2, 19) ^ W2 >>> 10;
      SHA256_W[i] = s1 + SHA256_W[i - 7] + s0 + SHA256_W[i - 16] | 0;
    }
    let { A, B, C, D, E, F, G, H } = this;
    for (let i = 0; i < 64; i++) {
      const sigma1 = rotr(E, 6) ^ rotr(E, 11) ^ rotr(E, 25);
      const T1 = H + sigma1 + Chi(E, F, G) + SHA256_K[i] + SHA256_W[i] | 0;
      const sigma0 = rotr(A, 2) ^ rotr(A, 13) ^ rotr(A, 22);
      const T2 = sigma0 + Maj(A, B, C) | 0;
      H = G;
      G = F;
      F = E;
      E = D + T1 | 0;
      D = C;
      C = B;
      B = A;
      A = T1 + T2 | 0;
    }
    A = A + this.A | 0;
    B = B + this.B | 0;
    C = C + this.C | 0;
    D = D + this.D | 0;
    E = E + this.E | 0;
    F = F + this.F | 0;
    G = G + this.G | 0;
    H = H + this.H | 0;
    this.set(A, B, C, D, E, F, G, H);
  }
  roundClean() {
    clean(SHA256_W);
  }
  destroy() {
    this.destroyed = true;
    this.set(0, 0, 0, 0, 0, 0, 0, 0);
    clean(this.buffer);
  }
};
var _SHA256 = class extends SHA2_32B {
  static {
    __name(this, "_SHA256");
  }
  constructor() {
    super(32, SHA256_IV);
  }
};
var sha256 = /* @__PURE__ */ createHasher(
  () => new _SHA256(),
  /* @__PURE__ */ oidNist(1)
);

// packages/engine/src/rng.ts
var TWO_POW_32 = 4294967296;
var BLOCK_WORDS = 8;
function generateSeed() {
  const webCrypto = globalThis.crypto;
  if (!webCrypto || typeof webCrypto.getRandomValues !== "function") {
    throw new Error("A cryptographically secure random source is unavailable");
  }
  return webCrypto.getRandomValues(new Uint8Array(32));
}
__name(generateSeed, "generateSeed");
function toHex(bytes) {
  let out = "";
  for (const byte of bytes) out += byte.toString(16).padStart(2, "0");
  return out;
}
__name(toHex, "toHex");
function fromHex(hex) {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]*$/i.test(hex)) {
    throw new Error("Invalid hexadecimal string");
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}
__name(fromHex, "fromHex");
function utf8(value) {
  return new TextEncoder().encode(value);
}
__name(utf8, "utf8");
function normalizeSeed(seed) {
  if (seed instanceof Uint8Array) {
    if (seed.length !== 32) throw new Error("Seed must be exactly 32 bytes");
    return new Uint8Array(seed);
  }
  if (/^[0-9a-f]{64}$/i.test(seed)) return fromHex(seed);
  return sha256(utf8(seed));
}
__name(normalizeSeed, "normalizeSeed");
function commitSeed(seed) {
  return toHex(sha256(seed));
}
__name(commitSeed, "commitSeed");
var SeededRng = class {
  static {
    __name(this, "SeededRng");
  }
  seed;
  cursor;
  block = 0;
  buffer = new Uint32Array(BLOCK_WORDS);
  offset = BLOCK_WORDS;
  constructor(seed, cursor = 0) {
    if (seed.length !== 32) throw new Error("Seed must be exactly 32 bytes");
    if (!Number.isSafeInteger(cursor) || cursor < 0) throw new Error("Invalid RNG cursor");
    this.seed = new Uint8Array(seed);
    this.cursor = 0;
    this.block = Math.floor(cursor / BLOCK_WORDS);
    this.offset = BLOCK_WORDS;
    this.refill();
    this.offset = cursor % BLOCK_WORDS;
    this.cursor = cursor;
  }
  refill() {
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
  nextUint32() {
    this.refill();
    const word = this.buffer[this.offset];
    if (word === void 0) throw new Error("RNG buffer failed to refill");
    this.offset += 1;
    this.cursor += 1;
    return word >>> 0;
  }
  /** Uniform integer in [0, maxExclusive), with rejection sampling (no modulo bias). */
  nextInt(maxExclusive) {
    if (!Number.isSafeInteger(maxExclusive) || maxExclusive <= 0) {
      throw new Error("maxExclusive must be a positive integer");
    }
    if (maxExclusive > TWO_POW_32) throw new Error("Range exceeds the RNG word size");
    const limit = TWO_POW_32 - TWO_POW_32 % maxExclusive;
    for (; ; ) {
      const word = this.nextUint32();
      if (word < limit) return word % maxExclusive;
    }
  }
};
function shuffleInPlace(items, rng) {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = rng.nextInt(i + 1);
    const a = items[i];
    const b = items[j];
    if (a === void 0 || b === void 0) throw new Error("Shuffle index out of bounds");
    items[i] = b;
    items[j] = a;
  }
  return items;
}
__name(shuffleInPlace, "shuffleInPlace");
function pick(items, rng) {
  if (items.length === 0) throw new Error("Cannot pick from an empty list");
  const item = items[rng.nextInt(items.length)];
  if (item === void 0) throw new Error("Pick index out of bounds");
  return item;
}
__name(pick, "pick");

// packages/engine/src/deal.ts
var SEAT_COUNT = 8;
var HAND_SIZE = 5;
function isOccupied(seat) {
  return seat.status !== "EMPTY";
}
__name(isOccupied, "isOccupied");
function activeSeats(seats) {
  return seats.filter((seat) => seat.status === "ACTIVE");
}
__name(activeSeats, "activeSeats");
function nextSeatIndex(from, predicate, seats) {
  for (let step = 1; step < SEAT_COUNT; step += 1) {
    const index = (from + step) % SEAT_COUNT;
    const seat = seats[index];
    if (seat && predicate(seat)) return index;
  }
  return -1;
}
__name(nextSeatIndex, "nextSeatIndex");
function createSeats(players) {
  const seats = Array.from({ length: SEAT_COUNT }, (_, seatIndex) => ({
    seatIndex,
    playerId: null,
    name: "",
    avatarSeed: "",
    status: "EMPTY",
    hand: [],
    eliminatedAt: null,
    eliminationReason: null
  }));
  const usedIds = /* @__PURE__ */ new Set();
  const usedSeats = /* @__PURE__ */ new Set();
  const explicitSeats = players.some((player) => player.seatIndex !== void 0);
  for (const player of players) {
    if (!player.id || usedIds.has(player.id)) throw new Error("Player IDs must be unique and non-empty");
    if (!player.name.trim()) throw new Error("Player names must be non-empty");
    usedIds.add(player.id);
    let seatIndex = player.seatIndex;
    if (seatIndex === void 0) {
      if (explicitSeats) throw new Error("Provide either a seat for every player or for none");
      seatIndex = usedSeats.size;
    }
    if (!Number.isInteger(seatIndex) || seatIndex < 0 || seatIndex >= SEAT_COUNT) {
      throw new Error(`Seat index out of range: ${seatIndex}`);
    }
    if (usedSeats.has(seatIndex)) throw new Error(`Duplicate seat: ${seatIndex}`);
    usedSeats.add(seatIndex);
    const seat = seats[seatIndex];
    if (!seat) throw new Error(`Missing seat ${seatIndex}`);
    seats[seatIndex] = {
      ...seat,
      playerId: player.id,
      name: player.name.trim(),
      avatarSeed: player.avatarSeed ?? player.id,
      status: "ACTIVE"
    };
  }
  return seats;
}
__name(createSeats, "createSeats");
function dealGame(seatsInput, config, rng) {
  const seats = seatsInput.map((seat) => ({
    ...seat,
    hand: [...seat.hand],
    status: seat.status === "EMPTY" ? "EMPTY" : "ACTIVE",
    eliminatedAt: null,
    eliminationReason: null
  }));
  const occupied = seats.filter(isOccupied);
  if (occupied.length < config.minPlayers || occupied.length > config.maxPlayers) {
    throw new Error(`Expected ${config.minPlayers}-${config.maxPlayers} players`);
  }
  const deck = shuffleInPlace(createDeck(), rng);
  const dealerSeat = pick(occupied, rng).seatIndex;
  const dealOrder = [];
  for (let step = 1; step <= SEAT_COUNT; step += 1) {
    const index = (dealerSeat + step) % SEAT_COUNT;
    const seat = seats[index];
    if (seat && isOccupied(seat)) dealOrder.push(index);
  }
  for (let round = 0; round < HAND_SIZE; round += 1) {
    for (const index of dealOrder) {
      const seat = seats[index];
      const card = deck.pop();
      if (!seat || card === void 0) throw new Error("Deal ran out of cards");
      seat.hand.push(card);
    }
  }
  let jokerHolderSeat = seats.find((seat) => seat.hand.includes(JOKER_ID))?.seatIndex ?? -1;
  if (config.jokerSeeding && jokerHolderSeat === -1) {
    const jokerIndex = deck.indexOf(JOKER_ID);
    if (jokerIndex === -1) throw new Error("The Joker is missing from the deck");
    const joker = deck.splice(jokerIndex, 1)[0];
    if (joker === void 0) throw new Error("The Joker could not be removed from the deck");
    const holder = pick(occupied, rng);
    const handIndex = rng.nextInt(holder.hand.length);
    const swapped = holder.hand[handIndex];
    if (swapped === void 0) throw new Error("Joker seeding hand index out of bounds");
    holder.hand[handIndex] = joker;
    deck.push(swapped);
    shuffleInPlace(deck, rng);
    jokerHolderSeat = holder.seatIndex;
  }
  if (config.jokerSeeding && jokerHolderSeat === -1) {
    throw new Error("Joker seeding failed to place the Joker in a hand");
  }
  const firstSeat = nextSeatIndex(dealerSeat, isOccupied, seats);
  if (firstSeat === -1) throw new Error("No first player found");
  return {
    deck,
    seats,
    dealerSeat,
    firstSeat,
    jokerHolderSeat
  };
}
__name(dealGame, "dealGame");

// packages/engine/src/invariants.ts
var InvariantError = class extends Error {
  static {
    __name(this, "InvariantError");
  }
  constructor(message) {
    super(message);
    this.name = "InvariantError";
  }
};
function fail(message) {
  throw new InvariantError(message);
}
__name(fail, "fail");
function allCardLocations(state) {
  const locations = /* @__PURE__ */ new Map();
  const place = /* @__PURE__ */ __name((cardId, location) => {
    if (locations.has(cardId)) {
      fail(`Card ${cardId} is in two zones: ${locations.get(cardId)} and ${location}`);
    }
    locations.set(cardId, location);
  }, "place");
  for (const cardId of state.deck) place(cardId, "DECK");
  for (const seat of state.seats) {
    for (const cardId of seat.hand) place(cardId, `HAND:${seat.seatIndex}`);
  }
  for (const entry of state.discard) {
    place(entry.cardId, `DISCARD:${entry.fromSeat}`);
    if (isJoker(entry.cardId)) fail("The Joker is in the discard pile");
  }
  if (state.drawn) place(state.drawn.cardId, "LIMBO");
  return locations;
}
__name(allCardLocations, "allCardLocations");
function assertInvariants(state) {
  if (state.seats.length !== 8) fail("The seat ring must contain exactly 8 slots");
  const locations = allCardLocations(state);
  if (locations.size !== ALL_CARDS.length) {
    fail(`Expected ${ALL_CARDS.length} cards in play, found ${locations.size}`);
  }
  for (const card of ALL_CARDS) {
    if (!locations.has(card.id)) fail(`Card ${card.id} is missing from every zone`);
  }
  const occupied = state.seats.filter((seat) => seat.status !== "EMPTY");
  const active = occupied.filter((seat) => seat.status === "ACTIVE");
  for (const seat of state.seats) {
    if (seat.status === "EMPTY") {
      if (seat.hand.length !== 0 || seat.playerId !== null) fail(`Empty seat ${seat.seatIndex} is not empty`);
      continue;
    }
    if (seat.playerId === null) fail(`Occupied seat ${seat.seatIndex} has no player`);
    if (seat.status === "ACTIVE") {
      if (seat.hand.length < 1) fail(`Active seat ${seat.seatIndex} has no cards`);
      if (seat.hand.length > 6) fail(`Active seat ${seat.seatIndex} has more than 6 cards`);
    } else if (seat.hand.length !== 0) {
      fail(`Non-active seat ${seat.seatIndex} still has cards`);
    }
  }
  const jokerSeat = occupied.find((seat) => seat.hand.includes(JOKER_ID))?.seatIndex ?? null;
  const jokerInDeck = state.deck.includes(JOKER_ID);
  const jokerInLimbo = state.drawn?.cardId === JOKER_ID;
  const expectedHolder = jokerSeat;
  if (state.jokerHolderSeat !== expectedHolder && !(state.jokerHolderSeat === null && (jokerInDeck || jokerInLimbo))) {
    fail(`jokerHolderSeat ${state.jokerHolderSeat} does not match custody ${expectedHolder}`);
  }
  if (state.phase === "AWAITING_DRAW") {
    if (state.deck.length === 0) fail("AWAITING_DRAW with an empty deck");
    if (state.source !== "DECK") fail("AWAITING_DRAW must use the deck");
    if (!active.some((seat) => seat.seatIndex === state.activeSeat)) fail("Active seat is not active");
  }
  if (state.phase === "AWAITING_TARGET") {
    if (state.deck.length !== 0) fail("AWAITING_TARGET with a non-empty deck");
    if (state.source !== "HAND") fail("AWAITING_TARGET must use hands");
    if (!active.some((seat) => seat.seatIndex === state.activeSeat)) fail("Active seat is not active");
  }
  if (state.phase === "AWAITING_MATCH") {
    if (!state.drawn) fail("AWAITING_MATCH without a drawn card");
    if (!state.pending || state.pending.type !== "MATCH") fail("AWAITING_MATCH without MATCH pending");
    if (state.pending.options.length < 2) fail("AWAITING_MATCH needs at least two matches");
    const hand = state.seats[state.activeSeat]?.hand ?? [];
    for (const option of state.pending.options) {
      if (!hand.includes(option)) fail(`Match option ${option} is not in the active hand`);
      if (!findMatchingCards(hand, state.drawn.cardId).includes(option)) {
        fail(`Match option ${option} does not match ${state.drawn.cardId}`);
      }
    }
  }
  if (state.phase === "AWAITING_DISCARD") {
    if (!state.pending || state.pending.type !== "DISCARD") fail("AWAITING_DISCARD without DISCARD pending");
    if (state.pending.options.length === 0) fail("AWAITING_DISCARD has no legal discards");
    const hand = state.seats[state.activeSeat]?.hand ?? [];
    for (const option of state.pending.options) {
      if (isJoker(option)) fail("The Joker is offered as a discard");
      if (!hand.includes(option) && state.drawn?.cardId !== option) {
        fail(`Discard option ${option} is in no legal zone`);
      }
    }
  }
  if (state.phase !== "AWAITING_DISCARD" && state.pending?.type === "DISCARD") {
    fail("A DISCARD pending choice exists outside AWAITING_DISCARD");
  }
  if (state.phase !== "AWAITING_MATCH" && state.pending?.type === "MATCH") {
    fail("A MATCH pending choice exists outside AWAITING_MATCH");
  }
  if (state.phase === "GAME_OVER") {
    if (state.endReason === "LAST_WITH_JOKER") {
      if (state.winnerSeat === null) fail("Winner is missing");
      if (active.length !== 1) fail("A decisive game over must leave one active seat");
      if (active[0]?.seatIndex !== state.winnerSeat) fail("Winner is not the active seat");
      if (!active[0]?.hand.includes(JOKER_ID)) fail("Winner does not hold the Joker");
    }
    if (state.endReason === "DRAW" && active.length !== 0) fail("A draw must leave zero active seats");
    if (state.endReason === "ABANDONED" && state.winnerSeat !== null) fail("An abandoned table has no winner");
  } else if (state.winnerSeat !== null || state.endReason !== null) {
    fail("A live game cannot have a result");
  }
  if (state.phase !== "GAME_OVER" && active.length < 1) fail("A live game must have an active player");
  if (state.jokerHolderSeat !== null) {
    const holder = state.seats[state.jokerHolderSeat];
    if (!holder || holder.status !== "ACTIVE") fail("Joker holder is not active");
  }
}
__name(assertInvariants, "assertInvariants");

// packages/engine/src/engine.ts
var PRESENTATION_GRACE_SECONDS = 3;
var DEFAULT_CONFIG = {
  minPlayers: 3,
  maxPlayers: 8,
  turnSeconds: 45,
  jokerSeeding: true
};
var Recorder = class {
  static {
    __name(this, "Recorder");
  }
  next;
  events = [];
  constructor(state) {
    this.next = state.eventSeq + 1;
  }
  emit(type, visibility, seat, payload) {
    this.events.push({ seq: this.next, type, visibility, seat, payload });
    this.next += 1;
  }
  get lastSeq() {
    return this.next - 1;
  }
};
var Rejection = class extends Error {
  static {
    __name(this, "Rejection");
  }
  code;
  constructor(code, message) {
    super(message);
    this.code = code;
  }
};
function rejection(code, message) {
  return { code, message };
}
__name(rejection, "rejection");
function draftOf(state) {
  return structuredClone(state);
}
__name(draftOf, "draftOf");
function seatAt(state, seatIndex) {
  const seat = state.seats[seatIndex];
  if (!seat) throw new Error(`Missing seat ${seatIndex}`);
  return seat;
}
__name(seatAt, "seatAt");
function deadline(now, config) {
  return now + (config.turnSeconds + PRESENTATION_GRACE_SECONDS) * 1e3;
}
__name(deadline, "deadline");
function nextActive(state, from) {
  return nextSeatIndex(from, (seat) => seat.status === "ACTIVE", state.seats);
}
__name(nextActive, "nextActive");
function removeCard(hand, cardId) {
  const index = hand.indexOf(cardId);
  if (index === -1) return false;
  hand.splice(index, 1);
  return true;
}
__name(removeCard, "removeCard");
function pushDiscard(state, cardId, fromSeat, reason, at, pairId) {
  state.discard.push({ cardId, fromSeat, reason, at, pairId });
}
__name(pushDiscard, "pushDiscard");
function eliminateSeat(state, seatIndex, reason, recorder, at) {
  const seat = seatAt(state, seatIndex);
  const discarded = [...seat.hand];
  for (const cardId of discarded) {
    pushDiscard(state, cardId, seatIndex, reason === "FORFEIT" ? "FORFEIT" : "ELIMINATION", at, null);
  }
  seat.hand = [];
  seat.status = reason === "FORFEIT" ? "LEFT" : "ELIMINATED";
  seat.eliminatedAt = at;
  seat.eliminationReason = reason;
  if (state.jokerHolderSeat === seatIndex) state.jokerHolderSeat = null;
  recorder.emit("PLAYER_ELIMINATED", "PUBLIC", null, {
    seat: seatIndex,
    reason,
    discardedCards: discarded
  });
  return discarded;
}
__name(eliminateSeat, "eliminateSeat");
function revealedHands(state) {
  return state.seats.filter((seat) => seat.status !== "EMPTY").map((seat) => ({ seat: seat.seatIndex, status: seat.status, hand: [...seat.hand] }));
}
__name(revealedHands, "revealedHands");
function gameOverPayload(state) {
  return {
    winnerSeat: state.winnerSeat,
    reason: state.endReason,
    hands: revealedHands(state),
    jokerHolderSeat: state.jokerHolderSeat,
    seed: state.seed
  };
}
__name(gameOverPayload, "gameOverPayload");
function endGame(state, recorder, winnerSeat, reason) {
  if (state.phase === "GAME_OVER") return;
  if (winnerSeat !== null && state.drawn && state.drawn.cardId !== JOKER_ID) {
    seatAt(state, winnerSeat).hand.push(state.drawn.cardId);
    state.drawn = null;
  }
  state.phase = "GAME_OVER";
  state.status = reason === "ABANDONED" ? "ABANDONED" : "FINISHED";
  state.winnerSeat = winnerSeat;
  state.endReason = reason;
  state.pending = null;
  state.deadlineAt = null;
  recorder.emit("GAME_OVER", "PUBLIC", null, gameOverPayload(state));
}
__name(endGame, "endGame");
function checkVictory(state, recorder) {
  if (state.phase === "GAME_OVER") return true;
  const active = activeSeats(state.seats);
  if (active.length === 0) {
    endGame(state, recorder, null, "DRAW");
    return true;
  }
  if (active.length > 1) return false;
  const winner = active[0];
  if (!winner) return false;
  if (winner.hand.includes(JOKER_ID)) {
    state.jokerHolderSeat = winner.seatIndex;
    endGame(state, recorder, winner.seatIndex, "LAST_WITH_JOKER");
    return true;
  }
  const deckIndex = state.deck.indexOf(JOKER_ID);
  if (deckIndex !== -1) {
    state.deck.splice(deckIndex, 1);
    seatAt(state, winner.seatIndex).hand.push(JOKER_ID);
    state.jokerHolderSeat = winner.seatIndex;
    recorder.emit("JOKER_TRANSFERRED", "PUBLIC", null, {
      fromSeat: null,
      toSeat: winner.seatIndex,
      reason: "CODA"
    });
    endGame(state, recorder, winner.seatIndex, "LAST_WITH_JOKER");
    return true;
  }
  for (const seat of state.seats) {
    if (seat.seatIndex === winner.seatIndex) continue;
    const jokerIndex = seat.hand.indexOf(JOKER_ID);
    if (jokerIndex === -1) continue;
    seat.hand.splice(jokerIndex, 1);
    seatAt(state, winner.seatIndex).hand.push(JOKER_ID);
    state.jokerHolderSeat = winner.seatIndex;
    recorder.emit("JOKER_TRANSFERRED", "PUBLIC", null, {
      fromSeat: seat.seatIndex,
      toSeat: winner.seatIndex,
      reason: "CODA"
    });
    endGame(state, recorder, winner.seatIndex, "LAST_WITH_JOKER");
    return true;
  }
  endGame(state, recorder, null, "DRAW");
  return true;
}
__name(checkVictory, "checkVictory");
function startNextTurn(state, recorder, at) {
  const from = state.activeSeat;
  const next = nextActive(state, from);
  if (next === -1) {
    checkVictory(state, recorder);
    if (state.phase !== "GAME_OVER") endGame(state, recorder, null, "DRAW");
    return;
  }
  recorder.emit("TURN_ENDED", "PUBLIC", null, { seat: from, nextSeat: next });
  if (next <= from) state.round += 1;
  state.activeSeat = next;
  state.turnNumber += 1;
  state.source = state.deck.length > 0 ? "DECK" : "HAND";
  state.phase = state.deck.length > 0 ? "AWAITING_DRAW" : "AWAITING_TARGET";
  state.drawn = null;
  state.pending = null;
  state.deadlineAt = deadline(at, state.config);
  recorder.emit("TURN_STARTED", "PUBLIC", null, {
    seat: next,
    source: state.source,
    deadlineAt: state.deadlineAt,
    turnNumber: state.turnNumber
  });
}
__name(startNextTurn, "startNextTurn");
function afterDiscard(state, recorder, at) {
  const seat = seatAt(state, state.activeSeat);
  if (seat.hand.length === 0) {
    eliminateSeat(state, seat.seatIndex, "ZERO_CARDS", recorder, at);
  }
  if (checkVictory(state, recorder)) return;
  startNextTurn(state, recorder, at);
}
__name(afterDiscard, "afterDiscard");
function discardPair(state, seatIndex, drawnCard, chosenCard, recorder, at) {
  const seat = seatAt(state, seatIndex);
  if (!removeCard(seat.hand, chosenCard)) throw new Error("Chosen match left the hand");
  const pairId = `pair-${state.turnNumber}-${state.version + 1}-${recorder.lastSeq + 1}`;
  pushDiscard(state, drawnCard, seatIndex, "MATCH", at, pairId);
  pushDiscard(state, chosenCard, seatIndex, "MATCH", at, pairId);
  state.drawn = null;
  recorder.emit("MATCH_DISCARDED", "PUBLIC", null, {
    seat: seatIndex,
    drawnCard,
    chosenCard,
    pairId
  });
  afterDiscard(state, recorder, at);
}
__name(discardPair, "discardPair");
function resolveNormalDraw(state, seatIndex, drawnCard, recorder, at) {
  const hand = seatAt(state, seatIndex).hand;
  const matches = findMatchingCards(hand, drawnCard);
  if (matches.length === 0) {
    state.phase = "AWAITING_DISCARD";
    state.pending = {
      type: "DISCARD",
      options: [...hand.filter((cardId) => !isJoker(cardId)), drawnCard]
    };
    return;
  }
  const firstMatch = matches[0];
  if (matches.length === 1 && firstMatch !== void 0) {
    discardPair(state, seatIndex, drawnCard, firstMatch, recorder, at);
    return;
  }
  state.phase = "AWAITING_MATCH";
  state.pending = { type: "MATCH", options: matches };
}
__name(resolveNormalDraw, "resolveNormalDraw");
function openJokerDiscard(state, seatIndex, recorder, at) {
  const hand = seatAt(state, seatIndex).hand;
  const options = hand.filter((cardId) => !isJoker(cardId));
  if (options.length === 0) {
    startNextTurn(state, recorder, at);
    return;
  }
  state.phase = "AWAITING_DISCARD";
  state.pending = { type: "DISCARD", options };
}
__name(openJokerDiscard, "openJokerDiscard");
function drawFromDeck(state, seatIndex, recorder, at) {
  const card = state.deck.pop();
  if (card === void 0) throw new Error("Deck draw on an empty deck");
  state.drawn = { cardId: card, from: "DECK", targetSeat: null };
  recorder.emit("CARD_DRAWN", "PRIVATE", seatIndex, {
    cardId: card,
    from: "DECK",
    targetSeat: null,
    deckCount: state.deck.length
  });
  if (!isJoker(card)) {
    resolveNormalDraw(state, seatIndex, card, recorder, at);
    return;
  }
  seatAt(state, seatIndex).hand.push(card);
  state.drawn = null;
  state.jokerHolderSeat = seatIndex;
  recorder.emit("JOKER_DRAWN", "PUBLIC", null, {
    seat: seatIndex,
    previousHolderSeat: null,
    source: "DECK"
  });
  if (checkVictory(state, recorder)) return;
  openJokerDiscard(state, seatIndex, recorder, at);
}
__name(drawFromDeck, "drawFromDeck");
function drawFromHand(state, seatIndex, targetSeat, recorder, at, rng) {
  const target = seatAt(state, targetSeat);
  if (target.status !== "ACTIVE") throw new Error("Target is not active");
  if (targetSeat === seatIndex) throw new Error("Self-target");
  if (target.hand.length === 0) throw new Error("Target has no cards");
  const index = rng.nextInt(target.hand.length);
  const card = target.hand[index];
  if (card === void 0) throw new Error("Target hand index out of bounds");
  target.hand.splice(index, 1);
  state.drawn = { cardId: card, from: "HAND", targetSeat };
  recorder.emit("CARD_DRAWN", "PRIVATE", seatIndex, {
    cardId: card,
    from: "HAND",
    targetSeat,
    targetHandCount: target.hand.length
  });
  if (isJoker(card)) {
    seatAt(state, seatIndex).hand.push(card);
    state.drawn = null;
    state.jokerHolderSeat = seatIndex;
    recorder.emit("JOKER_DRAWN", "PUBLIC", null, {
      seat: seatIndex,
      previousHolderSeat: targetSeat,
      source: "HAND"
    });
    eliminateSeat(state, targetSeat, "JOKER_TAKEN", recorder, at);
    if (checkVictory(state, recorder)) return;
    openJokerDiscard(state, seatIndex, recorder, at);
    return;
  }
  if (target.hand.length === 0) {
    eliminateSeat(state, targetSeat, "ZERO_CARDS", recorder, at);
  }
  resolveNormalDraw(state, seatIndex, card, recorder, at);
}
__name(drawFromHand, "drawFromHand");
function chooseMatch(state, seatIndex, cardId, recorder, at) {
  const pending = state.pending;
  const drawn = state.drawn;
  if (!pending || pending.type !== "MATCH" || !drawn) throw new Error("No match choice is pending");
  if (!pending.options.includes(cardId)) throw new Error("Card is not a match option");
  discardPair(state, seatIndex, drawn.cardId, cardId, recorder, at);
}
__name(chooseMatch, "chooseMatch");
function chooseDiscard(state, seatIndex, cardId, recorder, at) {
  const pending = state.pending;
  if (!pending || pending.type !== "DISCARD") throw new Error("No discard choice is pending");
  if (!pending.options.includes(cardId)) throw new Error("Card is not a discard option");
  if (isJoker(cardId)) throw new Error("The Joker cannot be discarded");
  const seat = seatAt(state, seatIndex);
  const drawn = state.drawn;
  if (drawn && drawn.cardId === cardId) {
    pushDiscard(state, cardId, seatIndex, "NO_MATCH", at, null);
    state.drawn = null;
  } else {
    if (!removeCard(seat.hand, cardId)) throw new Error("Discard left the hand");
    if (drawn) seat.hand.push(drawn.cardId);
    pushDiscard(state, cardId, seatIndex, "NO_MATCH", at, null);
    state.drawn = null;
  }
  recorder.emit("CARD_DISCARDED", "PUBLIC", null, {
    seat: seatIndex,
    cardId,
    reason: "NO_MATCH"
  });
  afterDiscard(state, recorder, at);
}
__name(chooseDiscard, "chooseDiscard");
function forfeit(state, seatIndex, recorder, at) {
  const seat = seatAt(state, seatIndex);
  const wasActive = state.activeSeat === seatIndex;
  const heldJoker = seat.hand.includes(JOKER_ID);
  let receiver = -1;
  if (heldJoker) {
    receiver = nextActive(state, seatIndex);
    removeCard(seat.hand, JOKER_ID);
    state.jokerHolderSeat = null;
  }
  eliminateSeat(state, seatIndex, "FORFEIT", recorder, at);
  if (heldJoker) {
    if (receiver === -1) {
      state.drawn = { cardId: JOKER_ID, from: "DECK", targetSeat: null };
      endGame(state, recorder, null, "ABANDONED");
      return;
    }
    const receiverSeat = seatAt(state, receiver);
    receiverSeat.hand.push(JOKER_ID);
    state.jokerHolderSeat = receiver;
    recorder.emit("JOKER_TRANSFERRED", "PUBLIC", null, {
      fromSeat: seatIndex,
      toSeat: receiver,
      reason: "FORFEIT"
    });
  }
  if (activeSeats(state.seats).length === 0) {
    endGame(state, recorder, null, "ABANDONED");
    return;
  }
  if (checkVictory(state, recorder)) return;
  if (wasActive) startNextTurn(state, recorder, at);
}
__name(forfeit, "forfeit");
function commit(state, draft, recorder) {
  draft.version = state.version + 1;
  draft.eventSeq = recorder.lastSeq;
  const next = draft;
  assertInvariants(next);
  return { ok: true, state: next, events: recorder.events };
}
__name(commit, "commit");
function createGame(input) {
  const now = input.now ?? 0;
  const players = input.players;
  if (players.length < DEFAULT_CONFIG.minPlayers || players.length > DEFAULT_CONFIG.maxPlayers) {
    return { ok: false, error: { code: "INVALID_CONFIG", message: "A table needs 3 to 8 players" } };
  }
  const config = { ...DEFAULT_CONFIG, ...input.config };
  if (config.minPlayers < 3 || config.maxPlayers > SEAT_COUNT || config.minPlayers > config.maxPlayers || ![30, 45, 60, 90].includes(config.turnSeconds)) {
    return { ok: false, error: { code: "INVALID_CONFIG", message: "Invalid table configuration" } };
  }
  let seed;
  try {
    seed = normalizeSeed(input.seed ?? generateSeed());
  } catch (error) {
    return {
      ok: false,
      error: { code: "INVALID_SEED", message: error instanceof Error ? error.message : "Invalid seed" }
    };
  }
  let seats;
  try {
    seats = createSeats(players);
  } catch (error) {
    return {
      ok: false,
      error: {
        code: "INVALID_PLAYERS",
        message: error instanceof Error ? error.message : "Invalid players"
      }
    };
  }
  const rng = new SeededRng(seed);
  let dealt;
  try {
    dealt = dealGame(seats, config, rng);
  } catch (error) {
    return {
      ok: false,
      error: {
        code: "INVALID_PLAYERS",
        message: error instanceof Error ? error.message : "Deal failed"
      }
    };
  }
  const source = dealt.deck.length > 0 ? "DECK" : "HAND";
  const state = {
    schemaVersion: 1,
    tableId: input.tableId ?? "local-table",
    status: "PLAYING",
    config,
    seats: dealt.seats,
    dealerSeat: dealt.dealerSeat,
    firstSeat: dealt.firstSeat,
    activeSeat: dealt.firstSeat,
    round: 1,
    turnNumber: 1,
    phase: source === "DECK" ? "AWAITING_DRAW" : "AWAITING_TARGET",
    source,
    deck: dealt.deck,
    discard: [],
    jokerHolderSeat: dealt.jokerHolderSeat === -1 ? null : dealt.jokerHolderSeat,
    drawn: null,
    pending: null,
    deadlineAt: deadline(now, config),
    version: 0,
    eventSeq: 0,
    seed: toHex(seed),
    seedCommit: commitSeed(seed),
    rngCursor: rng.cursor,
    winnerSeat: null,
    endReason: null,
    createdAt: now
  };
  const recorder = new Recorder(state);
  for (const seat of state.seats) {
    if (seat.status !== "EMPTY") {
      recorder.emit("HAND_DEALT", "PRIVATE", seat.seatIndex, {
        seat: seat.seatIndex,
        hand: [...seat.hand]
      });
    }
  }
  recorder.emit("GAME_STARTED", "PUBLIC", null, {
    config,
    dealerSeat: state.dealerSeat,
    firstSeat: state.firstSeat,
    seedCommit: state.seedCommit
  });
  recorder.emit("TURN_STARTED", "PUBLIC", null, {
    seat: state.activeSeat,
    source: state.source,
    deadlineAt: state.deadlineAt,
    turnNumber: state.turnNumber
  });
  const started = { ...state, eventSeq: recorder.lastSeq };
  try {
    assertInvariants(started);
  } catch (error) {
    return {
      ok: false,
      error: {
        code: "ILLEGAL_ACTION",
        message: error instanceof Error ? error.message : "Start-game invariant failed"
      }
    };
  }
  return { ok: true, state: started, events: recorder.events };
}
__name(createGame, "createGame");
function reduce(state, action, options = {}) {
  if (action.expectedVersion !== state.version) {
    return {
      ok: false,
      error: { code: "STALE_STATE", message: `Expected version ${state.version}` }
    };
  }
  if (state.phase === "GAME_OVER") {
    return { ok: false, error: { code: "WRONG_PHASE", message: "The game is over" } };
  }
  const actor = state.seats.find((seat) => seat.playerId === action.playerId);
  if (!actor) {
    return { ok: false, error: { code: "NOT_IN_TABLE", message: "Player is not at this table" } };
  }
  if (actor.status !== "ACTIVE") {
    return { ok: false, error: { code: "ILLEGAL_ACTION", message: "Eliminated players cannot act" } };
  }
  const at = options.now ?? 0;
  try {
    const draft = draftOf(state);
    const recorder = new Recorder(state);
    const seatIndex = draft.seats.find((seat) => seat.playerId === action.playerId)?.seatIndex;
    if (seatIndex === void 0) throw new Rejection("NOT_IN_TABLE", "Player is not at this table");
    if (action.type === "FORFEIT") {
      forfeit(draft, seatIndex, recorder, at);
      return commit(state, draft, recorder);
    }
    if (draft.activeSeat !== seatIndex) {
      return { ok: false, error: { code: "NOT_YOUR_TURN", message: "Wait for your turn" } };
    }
    const rng = new SeededRng(normalizeSeed(state.seed), state.rngCursor);
    switch (action.type) {
      case "DRAW_FROM_DECK": {
        if (state.phase !== "AWAITING_DRAW") {
          return { ok: false, error: { code: "WRONG_PHASE", message: "A deck draw is not legal now" } };
        }
        if (state.deck.length === 0) {
          return { ok: false, error: { code: "DECK_EMPTY", message: "Draw from a hand instead" } };
        }
        drawFromDeck(draft, seatIndex, recorder, at);
        break;
      }
      case "DRAW_FROM_HAND": {
        if (state.phase !== "AWAITING_TARGET") {
          return { ok: false, error: { code: "WRONG_PHASE", message: "A hand draw is not legal now" } };
        }
        if (state.deck.length > 0) {
          return { ok: false, error: { code: "DECK_NOT_EMPTY", message: "Draw from the deck first" } };
        }
        const target = draft.seats[action.targetSeat];
        if (!target || target.status !== "ACTIVE" || target.seatIndex === seatIndex || target.hand.length === 0) {
          return { ok: false, error: { code: "TARGET_INVALID", message: "Choose an active opponent with cards" } };
        }
        drawFromHand(draft, seatIndex, action.targetSeat, recorder, at, rng);
        break;
      }
      case "CHOOSE_MATCH": {
        if (state.phase !== "AWAITING_MATCH") {
          return { ok: false, error: { code: "WRONG_PHASE", message: "There is no match to choose" } };
        }
        if (!state.pending || state.pending.type !== "MATCH" || !state.pending.options.includes(action.cardId)) {
          return { ok: false, error: { code: "CARD_NOT_AN_OPTION", message: "Choose one of the offered matches" } };
        }
        chooseMatch(draft, seatIndex, action.cardId, recorder, at);
        break;
      }
      case "CHOOSE_DISCARD": {
        if (state.phase !== "AWAITING_DISCARD") {
          return { ok: false, error: { code: "WRONG_PHASE", message: "There is no discard to choose" } };
        }
        if (!state.pending || state.pending.type !== "DISCARD" || !state.pending.options.includes(action.cardId)) {
          return { ok: false, error: { code: "CARD_NOT_AN_OPTION", message: "Choose one of the offered discards" } };
        }
        if (isJoker(action.cardId)) {
          return { ok: false, error: { code: "ILLEGAL_ACTION", message: "The Joker cannot be discarded" } };
        }
        chooseDiscard(draft, seatIndex, action.cardId, recorder, at);
        break;
      }
    }
    draft.rngCursor = rng.cursor;
    return commit(state, draft, recorder);
  } catch (error) {
    if (error instanceof Rejection) {
      return { ok: false, error: rejection(error.code, error.message) };
    }
    throw error;
  }
}
__name(reduce, "reduce");

// packages/engine/src/redact.ts
function redactState(state, viewerSeat) {
  const viewer = viewerSeat === null ? null : state.seats[viewerSeat] ?? null;
  const isViewerActive = viewer?.status === "ACTIVE" && viewer.seatIndex === state.activeSeat;
  const isOver = state.phase === "GAME_OVER";
  const seats = state.seats.filter((seat) => seat.status !== "EMPTY").map((seat) => ({
    seatIndex: seat.seatIndex,
    name: seat.name,
    status: seat.status,
    handCount: seat.hand.length,
    isDealer: seat.seatIndex === state.dealerSeat,
    isActive: seat.seatIndex === state.activeSeat && state.phase !== "GAME_OVER",
    eliminationReason: seat.eliminationReason
  }));
  return {
    schemaVersion: 1,
    tableId: state.tableId,
    status: state.status,
    phase: state.phase,
    activeSeat: state.activeSeat,
    dealerSeat: state.dealerSeat,
    firstSeat: state.firstSeat,
    round: state.round,
    turnNumber: state.turnNumber,
    source: state.source,
    deckCount: state.deck.length,
    discard: state.discard.map((entry) => ({ ...entry })),
    seats,
    jokerHolderSeat: isOver || viewerSeat !== null && viewerSeat === state.jokerHolderSeat ? state.jokerHolderSeat : null,
    deadlineAt: state.deadlineAt,
    version: state.version,
    seedCommit: state.seedCommit,
    seed: isOver ? state.seed : null,
    winnerSeat: state.winnerSeat,
    endReason: state.endReason,
    revealedHands: isOver ? state.seats.filter((seat) => seat.status !== "EMPTY").map((seat) => ({ seat: seat.seatIndex, status: seat.status, hand: [...seat.hand] })) : null,
    you: viewer && viewer.status !== "EMPTY" ? { seatIndex: viewer.seatIndex, hand: [...viewer.hand] } : null,
    pending: isViewerActive && state.pending ? { type: state.pending.type, options: [...state.pending.options] } : null,
    drawn: isViewerActive && state.drawn ? { ...state.drawn } : null
  };
}
__name(redactState, "redactState");
function redactEvents(events, viewerSeat) {
  return events.filter((event) => event.visibility === "PUBLIC" || event.seat === viewerSeat).map((event) => ({
    seq: event.seq,
    type: event.type,
    visibility: event.visibility,
    seat: event.seat,
    payload: { ...event.payload }
  }));
}
__name(redactEvents, "redactEvents");

// apps/server/src/room.ts
function failure(code, message) {
  return { ok: false, error: { code, message } };
}
__name(failure, "failure");
function gameError(code, message) {
  return { code, message };
}
__name(gameError, "gameError");
var MIN_PLAYERS = 3;
var TableRoom = class {
  static {
    __name(this, "TableRoom");
  }
  code;
  maxPlayers;
  turnSeconds;
  jokerSeeding;
  phase = "LOBBY";
  sessions = /* @__PURE__ */ new Map();
  game = null;
  hostSeat;
  seenActions = /* @__PURE__ */ new Set();
  now;
  constructor(options) {
    this.code = options.code;
    this.maxPlayers = options.maxPlayers;
    this.turnSeconds = options.turnSeconds;
    this.jokerSeeding = options.jokerSeeding;
    this.now = options.now ?? (() => Date.now());
    this.hostSeat = -1;
  }
  get status() {
    return this.phase;
  }
  get currentGame() {
    return this.game;
  }
  get host() {
    return this.hostSeat;
  }
  /** Live sessions ordered by seat — the lobby roster source for the gateway. */
  get sessionsList() {
    return Array.from(this.sessions.values()).sort((a, b) => a.seat - b.seat);
  }
  /** Removes a seat and promotes a new host when the host leaves the lobby. */
  dropSession(seat) {
    this.sessions.delete(seat);
    if (this.hostSeat === seat) {
      const next = this.sessionsList[0];
      this.hostSeat = next ? next.seat : -1;
    }
  }
  createRoom(hostName) {
    const join = this.joinLocked(hostName);
    if (join.ok) this.hostSeat = join.session.seat;
    return join;
  }
  join(name) {
    if (this.phase !== "LOBBY") {
      return failure("WRONG_PHASE", "The room is not accepting joins");
    }
    const join = this.joinLocked(name);
    if (join.ok && this.hostSeat === -1) this.hostSeat = join.session.seat;
    return join;
  }
  joinLocked(name) {
    const taken = new Set(this.sessions.keys());
    const free = Array.from({ length: SEAT_COUNT }, (_, index) => index).filter(
      (index) => index < this.maxPlayers && !taken.has(index)
    );
    const seat = free[0];
    if (seat === void 0) {
      return failure("TABLE_FULL", "The table is full");
    }
    const playerId = `player-${seat}-${Date.now()}`;
    this.sessions.set(seat, { seat, playerId, name, ready: false, connected: true });
    return { ok: true, session: this.sessions.get(seat) };
  }
  readyState(seat, ready) {
    const session = this.sessions.get(seat);
    if (!session) {
      return failure("NOT_IN_TABLE", "The player is not seated");
    }
    if (this.phase !== "LOBBY") {
      return failure("WRONG_PHASE", "The room is not in the lobby");
    }
    session.ready = ready;
    return { ok: true, ready };
  }
  start(hostSeat) {
    if (this.phase !== "LOBBY") {
      return failure("WRONG_PHASE", "Only a lobby can start");
    }
    const host = this.sessions.get(hostSeat);
    if (!host || hostSeat !== this.hostSeat) {
      return failure("TARGET_INVALID", "Only the host can start");
    }
    const occupied = Array.from(this.sessions.keys()).sort((a, b) => a - b);
    if (occupied.length < Math.min(MIN_PLAYERS, this.maxPlayers)) {
      return failure("INVALID_PLAYERS", `A game needs at least ${MIN_PLAYERS} players`);
    }
    if (occupied.length > this.maxPlayers) {
      return failure("INVALID_PLAYERS", "Too many players for this table");
    }
    for (const seat of occupied) {
      const session = this.sessions.get(seat);
      if (!session) {
        return failure("TARGET_INVALID", "Missing session");
      }
      if (!session.ready) {
        return failure("ILLEGAL_ACTION", "Players must be ready before start");
      }
    }
    const players = occupied.map(
      (seat) => ({
        id: this.sessions.get(seat)?.playerId ?? `player-${seat}`,
        name: this.sessions.get(seat)?.name ?? `Player ${seat}`,
        seatIndex: seat
      })
    );
    const result = createGame({
      players,
      config: {
        minPlayers: MIN_PLAYERS,
        maxPlayers: this.maxPlayers,
        turnSeconds: this.turnSeconds,
        jokerSeeding: this.jokerSeeding
      },
      seed: generateSeed(),
      tableId: this.code,
      now: this.now()
    });
    if (!result.ok) {
      return failure(result.error.code, result.error.message);
    }
    this.game = result.state;
    this.phase = "PLAYING";
    return { ok: true, state: result.state, events: result.events };
  }
  /** Applies a game action. Rejections never mutate the stored game state. */
  act(seat, action, requestId) {
    if (this.phase !== "PLAYING" || !this.game) {
      return { ok: true, applied: false, error: gameError("WRONG_PHASE", "The game is not running") };
    }
    const session = this.sessions.get(seat);
    if (!session) {
      return { ok: true, applied: false, error: gameError("NOT_IN_TABLE", "The player is not seated") };
    }
    const dedupeKey = `${session.playerId}:${requestId}`;
    if (this.seenActions.has(dedupeKey)) {
      return { ok: true, applied: false, error: gameError("ILLEGAL_ACTION", "Duplicate request") };
    }
    this.seenActions.add(dedupeKey);
    const version = this.game.version;
    const result = reduce(this.game, { ...action, playerId: session.playerId, expectedVersion: version }, {
      now: this.now()
    });
    if (!result.ok) {
      return { ok: true, applied: false, error: result.error };
    }
    this.game = result.state;
    if (result.state.phase === "GAME_OVER") this.phase = "FINISHED";
    const redacted = redactState(result.state, seat);
    return { ok: true, applied: true, state: result.state, events: result.events, redacted };
  }
  /**
   * The server-side forfeit path used by LEAVE and by disconnect handling.
   * Returns the applied update so the gateway can broadcast it, or null.
   */
  runForfeit(seat, playerId) {
    if (this.phase !== "PLAYING" || !this.game) return null;
    const result = reduce(this.game, { type: "FORFEIT", playerId, expectedVersion: this.game.version }, {
      now: this.now()
    });
    if (!result.ok) return null;
    this.game = result.state;
    this.dropSession(seat);
    this.phase = result.state.phase === "GAME_OVER" ? "FINISHED" : "PLAYING";
    return { state: result.state, events: result.events };
  }
  /**
   * Mark a seat offline; during play the engine resolves the forfeit and the
   * resulting update is returned for broadcast. In the lobby the seat drops.
   */
  disconnect(seat) {
    const session = this.sessions.get(seat);
    if (!session) return null;
    if (this.phase === "PLAYING" && this.game) {
      return this.runForfeit(seat, session.playerId);
    }
    this.dropSession(seat);
    return null;
  }
  /** Turn expiry policy: a missed deadline forfeits the active seat. */
  sweepExpired(now) {
    if (this.phase !== "PLAYING" || !this.game) return false;
    if (this.game.phase === "GAME_OVER") return false;
    if (this.game.deadlineAt === null || this.game.deadlineAt > now) return false;
    const seat = this.game.activeSeat;
    const playerId = this.game.seats[seat]?.playerId;
    if (!playerId) return false;
    const ok = this.runForfeit(seat, playerId);
    return ok !== null;
  }
  snapshotFor(seat) {
    if (!this.game) return null;
    return redactState(this.game, seat);
  }
  redactFor(seat, state) {
    return redactState(state, seat);
  }
  redactEventsFor(events, viewerSeat) {
    return redactEvents(events, viewerSeat);
  }
  getPhase() {
    return this.phase;
  }
  /**
   * Intentional leave: during play the engine resolves the forfeit (returned
   * for broadcast); in the lobby the seat simply drops.
   */
  leave(seat) {
    const session = this.sessions.get(seat);
    if (!session) return null;
    if (this.phase === "PLAYING" && this.game) {
      return this.runForfeit(seat, session.playerId);
    }
    this.dropSession(seat);
    return null;
  }
};

// apps/server/src/gateway.ts
function errorMessage(code, message) {
  return { type: "ERROR", code, message };
}
__name(errorMessage, "errorMessage");
var RoomHub = class {
  static {
    __name(this, "RoomHub");
  }
  clients = /* @__PURE__ */ new Map();
  room;
  code;
  constructor(room, code) {
    this.room = room;
    this.code = code;
  }
  attach(id, send) {
    const client = { id, send, seat: -1, playerId: "", name: "" };
    this.clients.set(id, client);
    return client;
  }
  detach(id, reason = "DISCONNECT") {
    const client = this.clients.get(id);
    if (!client) return;
    this.clients.delete(id);
    const seat = client.seat;
    const update = seat >= 0 ? this.room.disconnect(seat) : null;
    if (seat >= 0) {
      for (const otherId of this.joinedClientIds()) {
        this.deliver(otherId, { type: "PLAYER_LEFT", seat, reason });
      }
    }
    if (update) {
      this.broadcastUpdate(update.state, update.events);
      return;
    }
    if (this.room.getPhase() === "FINISHED") {
      this.pushGameOver();
    }
  }
  handleMessage(id, raw) {
    const client = this.clients.get(id);
    if (!client) {
      return [errorMessage("NOT_IN_TABLE", "Unknown socket")];
    }
    let message;
    try {
      const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
      message = parsed;
    } catch {
      return [errorMessage("ILLEGAL_ACTION", "Malformed message")];
    }
    switch (message.type) {
      case "JOIN": {
        if (client.seat >= 0) {
          return [errorMessage("ILLEGAL_ACTION", "Already seated at this table")];
        }
        const join = this.room.join(message.name);
        if (!join.ok) {
          return [errorMessage(join.error.code, join.error.message)];
        }
        const session = join.session;
        this.clients.set(id, { ...client, seat: session.seat, playerId: session.playerId, name: session.name });
        this.deliver(id, {
          type: "WELCOME",
          code: this.code,
          seat: session.seat,
          isHost: session.seat === this.room.host
        });
        for (const other of this.room.sessionsList) {
          if (other.seat === session.seat) continue;
          this.deliver(id, { type: "PLAYER_JOINED", seat: other.seat, name: other.name });
          this.deliver(id, { type: "READY", seat: other.seat, ready: other.ready });
        }
        for (const otherId of this.joinedClientIds()) {
          if (otherId === id) continue;
          const other = this.clients.get(otherId);
          if (other) this.deliver(otherId, { type: "PLAYER_JOINED", seat: session.seat, name: session.name });
        }
        return [];
      }
      case "READY": {
        if (client.seat !== message.seat) {
          return [errorMessage("NOT_IN_TABLE", "The player is not seated")];
        }
        const state = this.room.readyState(message.seat, message.ready);
        if (!state.ok) {
          return [errorMessage(state.error.code, state.error.message)];
        }
        for (const otherId of this.joinedClientIds()) {
          const other = this.clients.get(otherId);
          if (other) this.deliver(otherId, { type: "READY", seat: message.seat, ready: message.ready });
        }
        return [];
      }
      case "START": {
        const client2 = this.clients.get(id);
        if (!client2 || client2.seat !== this.room.host) {
          return [errorMessage("TARGET_INVALID", "Only the host can start")];
        }
        const start = this.room.start(this.room.host);
        if (!start.ok) {
          return [errorMessage(start.error.code, start.error.message)];
        }
        this.broadcastUpdate(start.state, start.events);
        if (this.room.getPhase() === "FINISHED") {
          this.pushGameOver();
        }
        return [];
      }
      case "ACTION": {
        if (client.seat < 0) {
          return [errorMessage("NOT_IN_TABLE", "The player must join before acting")];
        }
        const result = this.room.act(client.seat, { ...message.action, playerId: client.playerId, expectedVersion: this.room.currentGame?.version ?? 0 }, message.requestId);
        if (!result.applied) {
          return [errorMessage(result.error.code, result.error.message)];
        }
        this.broadcastUpdate(result.state, result.events);
        if (this.room.getPhase() === "FINISHED") {
          this.pushGameOver();
        }
        return [];
      }
      case "LEAVE": {
        if (client.seat !== message.seat) {
          return [errorMessage("NOT_IN_TABLE", "The player is not seated")];
        }
        this.detach(id, "LEAVE");
        return [];
      }
      default:
        return [errorMessage("ILLEGAL_ACTION", "Unsupported message type")];
    }
  }
  sendTo(id, message) {
    this.deliver(id, message);
  }
  deliver(id, message) {
    this.clients.get(id)?.send(message);
  }
  /** Only seats that actually joined may receive lobby or game broadcasts. */
  joinedClientIds() {
    const ids = [];
    for (const clientId of Array.from(this.clients.keys())) {
      const client = this.clients.get(clientId);
      if (client && client.seat >= 0) ids.push(clientId);
    }
    return ids;
  }
  broadcastUpdate(state, events) {
    const isOver = state.phase === "GAME_OVER";
    for (const clientId of this.joinedClientIds()) {
      const client = this.clients.get(clientId);
      if (!client) continue;
      for (const event of redactEvents(events, client.seat)) {
        this.deliver(clientId, { type: "EVENT", event });
      }
      const redacted = redactState(state, client.seat);
      if (isOver) {
        this.deliver(clientId, { type: "GAME_OVER", state: redacted });
      } else {
        this.deliver(clientId, { type: "STATE", state: redacted });
      }
    }
  }
  pushGameOver() {
    const state = this.room.currentGame;
    if (!state) return;
    for (const clientId of this.joinedClientIds()) {
      const client = this.clients.get(clientId);
      if (!client) continue;
      this.deliver(clientId, { type: "GAME_OVER", state: redactState(state, client.seat) });
    }
  }
};

// apps/server/src/do.ts
var TableRoomDO = class extends DurableObject {
  static {
    __name(this, "TableRoomDO");
  }
  hubs = /* @__PURE__ */ new Map();
  constructor(_ctx, _env) {
    super(_ctx, _env);
  }
  /**
   * The room code arrives in the request URL (`/api/rooms/:code`); stub props
   * are a fallback only. The first connection may carry `?seats=` from room
   * creation to size the table (clamped to the rules range 3–8).
   */
  hubFor(request) {
    const url = new URL(request.url);
    const fromUrl = url.pathname.match(/^\/api\/rooms\/([A-Z2-9]+)$/)?.[1];
    const code = fromUrl ?? this.ctx.props.code ?? "room";
    let hub = this.hubs.get(code);
    if (!hub) {
      const rawSeats = url.searchParams.get("seats");
      const requested = rawSeats === null ? Number.NaN : Number(rawSeats);
      const maxPlayers = Number.isFinite(requested) ? Math.min(8, Math.max(3, Math.trunc(requested))) : 8;
      const room = new TableRoom({ code, maxPlayers, turnSeconds: 45, jokerSeeding: true });
      hub = new RoomHub(room, code);
      this.hubs.set(code, hub);
    }
    return hub;
  }
  get hub() {
    const code = this.ctx.props.code ?? "room";
    let hub = this.hubs.get(code);
    if (!hub) {
      const room = new TableRoom({ code, maxPlayers: 8, turnSeconds: 45, jokerSeeding: true });
      hub = new RoomHub(room, code);
      this.hubs.set(code, hub);
    }
    return hub;
  }
  async fetch(request) {
    const upgrade = request.headers.get("upgrade");
    if (upgrade?.toLowerCase() === "websocket") {
      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];
      if (!client || !server) {
        return new Response("WebSocketPair unavailable", { status: 500 });
      }
      const hub = this.hubFor(request);
      const socketId = crypto.randomUUID();
      server.addEventListener("open", () => {
        hub.attach(socketId, (message) => server.send(JSON.stringify(message)));
      });
      server.addEventListener("message", (event) => {
        void this.handleMessage(hub, socketId, event.data);
      });
      server.addEventListener("close", () => {
        hub.detach(socketId);
      });
      server.addEventListener("error", () => {
        server.close();
      });
      server.accept();
      return new Response(null, { status: 101, webSocket: client });
    }
    return new Response("Not Found", { status: 404 });
  }
  async handleMessage(hub, id, data) {
    const messages = hub.handleMessage(id, data);
    for (const message of messages) {
      hub.sendTo(id, message);
    }
  }
};

// apps/server/src/index.ts
var ROOM_PATH_PATTERN = /^\/api\/rooms\/([A-Z2-9]+)$/;
function clampSeats(value) {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return 8;
  return Math.min(8, Math.max(3, Math.trunc(parsed)));
}
__name(clampSeats, "clampSeats");
var src_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/api/rooms") {
      let seats = 8;
      try {
        const body = await request.json();
        seats = clampSeats(body.maxPlayers ?? body.seats ?? 8);
      } catch {
        seats = 8;
      }
      const code = generateRoomCode();
      return Response.json(
        { code, endpoint: `/api/rooms/${code}?seats=${seats}` },
        { status: 201 }
      );
    }
    const match = url.pathname.match(ROOM_PATH_PATTERN);
    if (match?.[1]) {
      const stub = env.ROOMS.get(env.ROOMS.idFromName(match[1]));
      return stub.fetch(request);
    }
    return new Response("Not Found", { status: 404 });
  }
};

// node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-LtRyIM/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = src_default;

// node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-LtRyIM/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  TableRoomDO,
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=index.js.map

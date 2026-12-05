# Formal Game-State Specification

**Version:** 0.1 · **Updated:** 2026-12-06
**Status:** normative. Implements the official rules plus the rulings in [Rules & edge cases](rules.md).
**Scope:** the pure rules engine. Transport, auth, UI, and voice are described elsewhere.

## 1. Model

The engine is a deterministic reducer:

```
reduce(state, action, rng) → (state', events[]) | Rejection(code, message)
```

`state` is immutable; `rng` is a seeded stream owned by the table; `events` are ordered and each
has a monotonically increasing sequence number. The reducer never reads the clock, never uses
`Math.random`, and never performs I/O.

## 2. Table state

A table is a value with these fields. Types are given in a schema language for precision; this is
not implementation code.

```json
{
  "schemaVersion": 1,
  "tableId": "string",
  "code": "string (8 chars, Crockford base32)",
  "createdAt": 0,
  "status": "LOBBY | PLAYING | FINISHED | ABANDONED",
  "config": {
    "minPlayers": 3,
    "maxPlayers": 8,
    "turnSeconds": 45,
    "reconnectGraceSeconds": 90,
    "jokerSeeding": true,
    "autoActionPolicy": "V1"
  },
  "seats": ["Seat (8 slots, fixed index 0..7)"],
  "dealerSeat": 0,
  "firstSeat": 0,
  "activeSeat": 0,
  "round": 1,
  "turnNumber": 1,
  "phase": "LOBBY | DEALING | AWAITING_DRAW | AWAITING_TARGET | AWAITING_MATCH | AWAITING_DISCARD | GAME_OVER | ABANDONED",
  "source": "DECK | HAND | null",
  "deck": ["CardId (bottom → top; draw from the end)"],
  "discard": ["DiscardEntry (oldest → newest)"],
  "jokerHolderSeat": "integer | null",
  "drawn": {
    "cardId": "CardId",
    "from": "DECK | HAND",
    "targetSeat": "integer | null"
  },
  "pending": {
    "type": "MATCH | DISCARD | TARGET",
    "options": ["CardId | integer"]
  },
  "deadlineAt": "epoch ms | null",
  "version": 0,
  "eventSeq": 0,
  "seedCommit": "hex SHA-256",
  "winnerSeat": "integer | null",
  "endReason": "LAST_WITH_JOKER | DRAW | ABANDONED | null",
  "lastActionId": "string | null"
}
```

### Seat

```json
{
  "seatIndex": 0,
  "playerId": "string | null",
  "displayName": "string",
  "avatarSeed": "string",
  "status": "EMPTY | ACTIVE | ELIMINATED | LEFT",
  "connected": true,
  "hand": ["CardId (acquisition order)"],
  "isHost": false,
  "voiceEnabled": false,
  "joinedAt": 0,
  "eliminatedAt": "epoch ms | null",
  "eliminationReason": "ZERO_CARDS | JOKER_TAKEN | FORFEIT | KICKED | null",
  "botControlled": false,
  "lastSeenAt": 0
}
```

### DiscardEntry

```json
{
  "cardId": "CardId",
  "fromSeat": 0,
  "reason": "MATCH | NO_MATCH | ELIMINATION | FORFEIT",
  "at": 0,
  "pairId": "string | null"
}
```

`seedSecret` is **not** part of the public state. It is stored server-side and revealed at game
over. The engine receives the seed only when it needs to initialize the RNG.

## 3. Phases

| Phase | Meaning | Legal actions |
|---|---|---|
| `LOBBY` | Seats fill; settings and readiness | `SET_READY`, `UPDATE_SETTINGS`, `START_GAME`, `KICK`, `TRANSFER_HOST`, `LEAVE` |
| `DEALING` | Transient: shuffle, seed Joker, deal, choose first | none (server completes synchronously) |
| `AWAITING_DRAW` | Active player must draw from the deck | `DRAW_FROM_DECK`, `FORFEIT` |
| `AWAITING_TARGET` | Active player must choose an opponent to draw from | `DRAW_FROM_HAND`, `FORFEIT` |
| `AWAITING_MATCH` | Drawn card matches; choose which card to pair | `CHOOSE_MATCH`, `FORFEIT` |
| `AWAITING_DISCARD` | No match; choose one non-Joker to discard | `CHOOSE_DISCARD`, `FORFEIT` |
| `GAME_OVER` | Winner or draw; hands revealed | `REMATCH`, `LEAVE` |
| `ABANDONED` | Expired or voided | none |

`RESOLVING` and `TURN_END` are internal steps inside a single action. They are never observable
phase values; the resulting event carries the outcome. This avoids a client seeing a half-resolved
turn.

## 4. Actions

Every action carries `playerId`, `requestId` (UUID), and `expectedVersion`. The server adds the
table identity and timestamp. Actions are idempotent by `(tableId, requestId)`.

| Action | Payload | Guard | Effect |
|---|---|---|---|
| `SET_READY` | `ready: boolean` | lobby, seat occupied, not host-only | Seat readiness |
| `UPDATE_SETTINGS` | partial config | lobby, host | Validate 3–8, 30/45/60/90 s |
| `START_GAME` | — | lobby, host, 3–8 occupied, all non-host ready | Shuffle, seed Joker, deal, first turn |
| `KICK` | `seat` | lobby or host power, host, target not host | Remove target, free seat |
| `TRANSFER_HOST` | `seat` | lobby or game, host, target active/occupied | Move host flag |
| `DRAW_FROM_DECK` | — | `AWAITING_DRAW`, active, deck non-empty | Draw top card → resolve |
| `DRAW_FROM_HAND` | `targetSeat` | `AWAITING_TARGET`, active, target active with ≥1 card | Draw random card → resolve |
| `CHOOSE_MATCH` | `cardId` | `AWAITING_MATCH`, active, card in options | Discard pair → check |
| `CHOOSE_DISCARD` | `cardId` | `AWAITING_DISCARD`, active, card in options, not Joker | Discard one → check |
| `FORFEIT` | — | playing, active or any | Eliminate, transfer Joker, check |
| `LEAVE` | — | lobby / game over | Remove from seat; host transfer |
| `REMATCH` | — | game over, host | Return to lobby, keep seats |
| `CHAT_SEND` | `text` | any, rate-limited | Broadcast only; not state |
| `VOICE_*` | SDP/ICE/control | any, voice enabled | Relay only; not state |

`PING` is a transport-level auto-response and does not enter the reducer.

### Rejections

Stable error codes: `NOT_IN_TABLE`, `NOT_YOUR_TURN`, `WRONG_PHASE`, `STALE_STATE`,
`ILLEGAL_ACTION`, `CARD_NOT_IN_HAND`, `CARD_NOT_AN_OPTION`, `TARGET_INVALID`, `DECK_NOT_EMPTY`,
`DECK_EMPTY`, `TABLE_FULL`, `GAME_ALREADY_STARTED`, `NOT_HOST`, `RATE_LIMITED`, `MESSAGE_TOO_LARGE`,
`SESSION_INVALID`. A rejection never mutates state.

## 5. Events

Every state change emits one or more events. The event envelope is:

```json
{
  "seq": 42,
  "type": "CARD_DRAWN",
  "at": 0,
  "visibility": "PUBLIC | PRIVATE | PLAYER",
  "playerId": "string | null",
  "payload": {}
}
```

| Event | Visibility | Payload |
|---|---|---|
| `TABLE_CREATED` | public | code, host seat |
| `PLAYER_JOINED` | public | seat, name, avatar seed |
| `PLAYER_LEFT` | public | seat, reason |
| `READY_CHANGED` | public | seat, ready |
| `SETTINGS_CHANGED` | public | config diff |
| `HOST_CHANGED` | public | seat |
| `GAME_STARTED` | public | config, commit, first seat |
| `HAND_DEALT` | player | seat, hand (5 cards) |
| `TURN_STARTED` | public | seat, source, deadline, turn number |
| `CARD_DRAWN` | player + public split | public: source, target seat, deck count; private: card ID |
| `JOKER_DRAWN` | public | drawer seat, previous holder seat (if any), source |
| `PLAYER_ELIMINATED` | public | seat, reason, discarded cards |
| `MATCH_DISCARDED` | public | seat, drawn card, chosen card, pair ID |
| `CARD_DISCARDED` | public | seat, card, reason |
| `TURN_ENDED` | public | seat, next seat |
| `GAME_OVER` | public | winner seat, reason, hands, seed |
| `AUTO_ACTION` | public | seat, action, reason |
| `FORFEIT` | public | seat, joker transfer |
| `REMATCH_STARTED` | public | new commit, dealer |
| `TABLE_EXPIRED` | public | — |

Private card identity is sent only to the drawer. The public `CARD_DRAWN` event carries source,
target, and counts but not the card. When the card is discarded, the public discard event reveals
it. This split is deliberate; a single private card in a public payload is a security bug.

## 6. Invariants

The reducer asserts these after every action. A violation is a server bug, not a player action.

| ID | Invariant |
|---|---|
| I-01 | Exactly 53 distinct card IDs exist across deck + hands + discard + limbo. |
| I-02 | Each card ID is in exactly one zone. |
| I-03 | Exactly one Joker exists. |
| I-04 | With `jokerSeeding: true`, the Joker is in an active hand or limbo, never the deck or discard after the deal. |
| I-05 | With `jokerSeeding: false`, the Joker is in an active hand, limbo, or the deck; never the discard. |
| I-06 | Every active player has at least one card. |
| I-07 | Every eliminated player has zero cards. |
| I-08 | The discard pile contains no Joker. |
| I-09 | If active players = 1, that player holds the Joker and `phase = GAME_OVER`. |
| I-10 | If `phase` is a play phase, `activeSeat` is an active player. |
| I-11 | `source = DECK` iff the deck is non-empty at turn start; otherwise `source = HAND`. |
| I-12 | `pending.options` contains exactly the legal choices for the current phase. |
| I-13 | Hand size is 0–6; active hands are 1–6. |
| I-14 | `version` and `eventSeq` are strictly increasing. |
| I-15 | No two seats share an occupied `playerId`; no two seats share a `seatIndex`. |
| I-16 | `jokerHolderSeat` matches the seat whose hand contains the Joker, or null if the Joker is in the deck/limbo. |
| I-17 | A game-over winner is the only active player and holds the Joker, except a `DRAW`/`ABANDONED` result. |

## 7. Transition table

`E` = eliminate, `D` = discard, `V` = victory check, `A` = advance turn.

| From | Action | Preconditions | To | Effects |
|---|---|---|---|---|
| `LOBBY` | `START_GAME` | host, 3–8 occupied, ready | `AWAITING_DRAW` | Shuffle, seed, deal, pick first, emit `GAME_STARTED` |
| `AWAITING_DRAW` | `DRAW_FROM_DECK` | deck non-empty | `AWAITING_MATCH` / `AWAITING_DISCARD` / `GAME_OVER` | Draw, resolve, V, A |
| `AWAITING_TARGET` | `DRAW_FROM_HAND` | target valid | `AWAITING_MATCH` / `AWAITING_DISCARD` / `GAME_OVER` | Draw, target E if zero, Joker E/transfer, resolve, V, A |
| `AWAITING_MATCH` | `CHOOSE_MATCH` | option valid | advance / `GAME_OVER` | D pair, E if zero, V, A |
| `AWAITING_DISCARD` | `CHOOSE_DISCARD` | option valid, non-Joker | advance / `GAME_OVER` | D one, E if zero, V, A |
| any play | `FORFEIT` | active or any player | advance / `GAME_OVER` | E leaver, transfer Joker, V, A |
| `GAME_OVER` | `REMATCH` | host | `LOBBY` | Reset hands/deck/discard, keep seats |
| any | expiry alarm | table idle > 24 h | `ABANDONED` | Delete storage after event |

Matching and discarding are mutually exclusive resolutions: a turn either matches a pair or
discards one card, never both.

## 8. Resolution algorithm

### Draw from deck

1. Remove the top card from `deck`; put it in `drawn` with `from = DECK`.
2. If it is the Joker: set `jokerHolderSeat = activeSeat`; emit `JOKER_DRAWN`; go to **After Joker**.
3. If it is normal: compute matches = cards in the active hand with the same rank, excluding the
   drawn card. Go to **Normal resolution**.

### Draw from hand

1. Validate the target is active, not self, and has ≥1 card.
2. Choose index `i` uniformly from `0..target.hand.length-1`; remove that card; put it in `drawn`
   with `from = HAND`, `targetSeat = target`.
3. If the drawn card is the Joker: eliminate the target once with reason `JOKER_TAKEN` (even if it
   was their last card), discard their remaining cards, set `jokerHolderSeat = activeSeat`, emit
   `JOKER_DRAWN` then `PLAYER_ELIMINATED`. Go to **After Joker**.
4. Otherwise, if the target's hand is now empty: eliminate the target (`ZERO_CARDS`), emit
   `PLAYER_ELIMINATED`, then go to **Normal resolution**.
5. Otherwise go to **Normal resolution**.

### Normal resolution

1. Compute matches = active hand cards (excluding drawn) with the same rank.
2. If matches = 0: set `phase = AWAITING_DISCARD`; `pending.options` = every non-Joker card in the
   active hand, including the drawn card. Stop and wait.
3. If matches = 1: emit `MATCH_DISCARDED`; move the drawn card and the match to discard with the
   same `pairId`. Go to **After discard**.
4. If matches ≥ 2: set `phase = AWAITING_MATCH`; `pending.options` = match card IDs. Stop and wait.

### Choose match

1. Validate the chosen card is in `pending.options`.
2. Move the drawn card and the chosen card to discard with one `pairId`.
3. Emit `MATCH_DISCARDED`.
4. Go to **After discard**.

### Choose discard

1. Validate the chosen card is in the active hand and is not the Joker.
2. Move it to discard with reason `NO_MATCH`.
3. Emit `CARD_DISCARDED`.
4. Go to **After discard**.

### After discard

1. If the active hand is empty: eliminate the active player (`ZERO_CARDS`), emit
   `PLAYER_ELIMINATED`.
2. Run **Victory check**.
3. If not over, advance to the next active seat clockwise and start a new turn.

### After Joker

1. If the draw was from a hand, the previous holder was eliminated in the draw step.
2. Set `jokerHolderSeat = activeSeat`.
3. Run **Victory check**. If the game is over, stop; no discard.
4. If the game continues, apply the rule-8 discard: set `phase = AWAITING_DISCARD`;
   `pending.options` = every non-Joker card in the active hand, excluding the Joker. Stop and wait.
   *(This is the recommended interpretation of [E-03](rules.md#e-03-does-drawing-the-joker-force-a-discard).)*
5. After the discard, run **After discard** (which checks victory again and advances).

### Victory check

1. Let `active` = seats with `status = ACTIVE`.
2. If `active.length = 1`:
   - If that player holds the Joker: `phase = GAME_OVER`, `winnerSeat = seat`,
     `endReason = LAST_WITH_JOKER`; emit `GAME_OVER`.
   - Else: apply the coda: if the Joker is in the deck, move it to the player's hand and win; if it
     is in an eliminated hand (invariant breach), transfer it and win; if no Joker exists, the game
     is `DRAW`.
3. If `active.length = 0`: `phase = GAME_OVER`, `winnerSeat = null`, `endReason = DRAW`.
4. Otherwise continue.

### Advance

1. Starting at `activeSeat + 1`, find the next seat with `status = ACTIVE`, wrapping at 8.
2. Increment `round` when the search wraps past seat 7.
3. `turnNumber++`; `phase = AWAITING_DRAW` if deck non-empty, else `AWAITING_TARGET`.
4. Set `source`, `deadlineAt = now + turnSeconds`, `drawn = null`, `pending = null`.
5. Emit `TURN_STARTED`.

## 9. Determinism and replay

The engine must be reproducible from:

```
{ schemaVersion, config, seed, actionLog }
```

Rules:

- The deck is an array ordered bottom → top. Shuffle in place, draw from the end.
- Hands are ordered by acquisition. Never sort the authoritative hand; sort a copy for display.
- Discard is ordered by event sequence.
- All randomness comes from one seeded stream. No `Math.random`, no clock, no `crypto` inside the
  reducer.
- The action log records every state-changing action, including auto-actions, with `requestId`,
  `playerId`, `type`, payload, and the resulting `version`.
- Chat and voice are not in the replay.
- State hash: canonical JSON (sorted object keys, no whitespace, no volatile fields such as
  `connected`, `lastSeenAt`, `deadlineAt`) → SHA-256. Compare after every replay action.

### Commit-reveal

1. At `START_GAME`, generate a 32-byte seed with the server's CSPRNG.
2. Publish `seedCommit = SHA-256(seed)` in the lobby/game-start event.
3. Use the seed to initialize the PRNG and shuffle.
4. At `GAME_OVER`, reveal `seed` and the full action log.
5. A verifier replays the log and checks the final hash and the commit.

This proves the shuffle and the draw sequence were fixed before play. It does not prevent a
malicious server from refusing to reveal; publish the transcript to make refusal visible.

## 10. Worked examples

### Example A — opening (3 players)

Seats 0, 1, 2. Deal 5 each; deck has 38. Dealer seat 2; first seat 0. Seat 0 draws from the deck,
gets 7♥. Seat 0 holds 7♣ already. One match → both 7s go to discard. Seat 0 now has 4 cards. Turn
advances to seat 1.

### Example B — Joker theft

Seat 1 holds the Joker and three other cards. Seat 2 chooses seat 1 and draws a random card; it is
the Joker. Seat 1 is eliminated and their three remaining cards are discarded face-up. Seat 2
becomes the holder. If seat 0 is still active, victory is not met; seat 2 must discard one
non-Joker (recommended E-03). If seat 0 was already out, seat 2 wins immediately and does not
discard.

### Example C — last two eliminate each other

Seat 0 has 9♣, seat 1 has 9♦, and both are the last active players. Seat 0 draws seat 1's last
card. Seat 1 is eliminated (zero cards). Seat 0 now has 9♣ + 9♦, matches, and discards both,
reaching zero. Both are eliminated. With Joker seeding this cannot happen, because one of the two
must hold the Joker and cannot reach zero. Without seeding, the result is `DRAW`.

### Example D — deck exhaustion

Deck has one card. Seat 2 draws it; deck is now empty. Seat 2 resolves normally. Seat 3's turn
starts with `source = HAND` and must choose an active opponent. From then on, every turn uses hand
draws; the deck never refills.

## 11. Validation checklist

Before the engine is considered complete:

- [ ] 53-card conservation and one-zone checks after every action.
- [ ] Joker uniqueness and custody checks after deal, draw, theft, forfeit, elimination.
- [ ] Zero-card elimination on both self-discard and last-card theft.
- [ ] Victory check after every elimination and Joker transfer.
- [ ] No action mutates state when rejected.
- [ ] Same seed + same log ⇒ same hash across 1,000 replays.
- [ ] Every phase has a test for legal and illegal actions.
- [ ] Every edge case in [Rules](rules.md#7-unresolved-edge-cases) has a named test.

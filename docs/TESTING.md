# Testing

**Status:** Phase 3 engine + multiplayer server test suites complete and green.
**Version:** 0.1 · **Updated:** 2026-12-06

## Phase 3 engine results (final audit)

| Check | Command | Result |
|---|---|---|
| Unit + integration engine tests | `npm test -w @jokers-table/engine` | **60/60 passed, 0 failed, 0 skipped** (Vitest, 10 files) |
| TypeScript typecheck (engine + web) | `npm run typecheck -w @jokers-table/engine` | **Pass** |
| Production build | `npm run build -w @jokers-table/engine` | **Pass** |

## Phase 3 multiplayer server results

| Check | Command | Result |
|---|---|---|
| Lobby / lifecycle / action / redaction / disconnect server tests | `npm test -w @jokers-table/server` | **19/19 passed, 0 failed, 0 skipped** (Vitest, 2 files) |
| TypeScript typecheck (server) | `npm run typecheck -w @jokers-table/server` | **Pass** |

Multiplayer coverage at the room/hub level: create/host seat, join assignment and full-table handling,
ready flags, host start rules (≥ 3 players, all ready), lobby-phase rejection, deck draw application,
duplicate-action rejection, duplicate-join rejection, ready-spoofing rejection, non-host start
rejection, malformed-message rejection, late-joiner roster sync, host promotion on lobby leave,
not-your-turn rejection, redacted view (own hand only, no seed pre-game-over, hand counts only for
opponents), game-over reveal, disconnect-forfeit broadcast, and lobby disconnect handling.

## Phase 3 live verification (real Worker + Durable Object)

Run against `wrangler dev --local` with three independent WebSocket clients (scripted devices):

| Check | Result |
|---|---|
| `POST /api/rooms` → 201, 8-char code; `GET /`, `GET /lobby/:code` SPA 200 | **Pass** |
| JOIN ×3 distinct seats, host flags, READY, host START → STATE to all | **Pass** |
| Redaction: disjoint private hands, seed hidden, counts-only seat views | **Pass** |
| Foreign (off-turn) action rejected `NOT_YOUR_TURN` | **Pass** |
| Full games played over the wire to `GAME_OVER` (77 and 80 actions, `LAST_WITH_JOKER`), seed + hands revealed | **Pass ×2** |
| Lobby disconnect → `PLAYER_LEFT` broadcast; reconnect admitted; late joiner roster sync | **Pass** |

The live run caught and fixed three real bugs the unit suite could not: SPA routes returning the
Worker's 404 (fixed with `run_worker_first`), DO returning the accepted server socket in the 101
response, and hub attach deferred to a socket `open` event that pair sockets may not fire.

Not covered live: manual multi-tab browser playtest (UI verified by typecheck/build; scripted clients
speak the identical protocol), DO eviction/persistence (documented follow-up), public-internet latency.

## Executed coverage areas

- **Cards / deck:** 53 cards, 52 standard + 1 Joker, 13 per suit, 4 per rank, ASCII IDs, rank-only
  matching, Joker never matches.
- **Deal / distribution:** 3–8 players deal 5 each, deck remainder, no duplicates; Joker seeding
  paths; clockwise first turn; fixed seats; no-reshuffle behaviour.
- **Shuffle:** deterministic per seed, seed-sensitive, uniform (4-card chi-square).
- **Matching / discard:** single match auto-resolve, multiple match choice, mandatory, discard options
  exclude Joker, drawn card eligible, hand-discard keeps drawn card, drawn-discard keeps hand.
- **Joker:** transfer, previous-holder elimination, immediate victory before discard, Joker-only
  holder shedding an ordinary card.
- **Elimination / victory:** self-match to zero, last-card theft, forfeit with/without Joker, coda,
  one `GAME_OVER` only.
- **Turns:** clockwise, round increment, deck→hand switch, skip eliminated, not-your-turn, target
  validation.
- **Security / redaction:** opponent hands and seed hidden pre-game-over, pending/drawn private to
  active player, private events filtered, rejection purity, stale version rejection, version
  monotonic.

## Edge cases verified

All required edge cases were exercised through tests: initial five-card deal, deck draw, hand draw
after deck exhaustion, pair match/discard, Joker transfer, zero-card elimination, turn progression
with skipping, and single-active-Joker victory.

## Known gaps (documented, not blocking Phase 3)

- Voice quality, social cheating, real-network conditions, Safari/iOS quirks, balance — not engine
  scope; tracked in [Testing strategy](quality/testing.md).
- Shuffle statistics in nightly/slow lane; property tests (fast-check) not yet added beyond the
  current deterministic suites.

## Commands

- `npm test` — engine + multiplayer server unit tests (Vitest, workspaces).
- `npm run typecheck` — engine + web + server typecheck.
- `npm run build` — engine typecheck + web production build.
- `npx wrangler deploy --dry-run` — validate the Worker + Durable Object + assets deployment shape.

---

This document is the Phase 3 testing record. The broader test strategy remains in
[quality/testing.md](quality/testing.md).

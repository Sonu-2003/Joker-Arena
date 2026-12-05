# Changelog

**Version:** 0.1.0 · **Updated:** 2026-12-06

## 2026-12-06 — Phase 3 completed: live multiplayer end-to-end

### Added — client integration (`@jokers-table/web`)

- Lobby screen consumes the live roster: server ready flags, host-only start, automatic move to the
  table when the deal starts.
- Table screen is fully server-driven from the redacted snapshot (mock deal removed): deck/hand
  draws, match/discard choices from server `pending`, drawn-card display, forfeit, eliminations,
  game-over result.
- Provider tracks roster, latest snapshot, seat, and host; `act()` helper sends intents with fresh
  idempotency keys.

### Fixed — transport, server hardening, deployment (found via live `wrangler dev` testing)

- Client: `http(s)` → `ws(s)` URL normalisation; connect resolves on admission only.
- Server: `WELCOME.isHost`; late-joiner roster sync; READY spoofing, duplicate JOIN, non-host start,
  and malformed-JSON rejection; host promotion on lobby leave; disconnect-forfeit state broadcast;
  8-character room codes; creation seat-count honoured; DO room code from request URL.
- Durable Object: return the client socket (not the accepted server socket) in the 101 response;
  attach hub clients synchronously instead of on `open`.
- `wrangler.toml`: `[assets] run_worker_first = ["/api/*"]` so SPA routes serve the app.

### Tests & live verification

- `npm test` — **79/79 pass** (60 engine + 19 server).
- `npm run typecheck`, `npm run build`, `npx wrangler deploy --dry-run` — pass.
- Live E2E (real Worker + DO, 3 WebSocket clients): room creation, join/ready/start, redaction,
  invalid-turn rejection, two complete games to `GAME_OVER`, disconnect/reconnect — **passed**.

## 2026-12-06 — Phase 3 complete: Joker's Table rules engine

### Added — `@jokers-table/engine` (`packages/engine`)

- Card catalogue: 53 cards (52 standard + Joker), ASCII IDs, rank-only matching.
- Seeded RNG: CSPRNG seed, HMAC-SHA256 counter stream, unbiased integer sampling, Fisher–Yates
  shuffle, seed commit (SHA-256).
- Deal: round-robin from clockwise-next dealer, 5 cards per player (3–8 players), remainder in deck,
  Joker seeding with swap-and-reshuffle, first turn clockwise from dealer.
- Game state, phases, actions, events, stable rejection codes.
- Reducer: deck draw, hand draw, match choose, discard choose, forfeit, turn advance, victory + coda,
  restart/rematch, end-of-game.
- Invariants: card conservation, one-zone-per-card, Joker custody, pending legality, victory
  soundness.
- Redaction: client view and event stream privacy.

### Fixed during Phase 3 verification

- Seeded RNG block-buffer initialisation.
- Turn-ring lookup (excluded the starting seat itself; deal order must wrap to include the dealer).
- No-match discard option set excluded the Joker.
- Forfeit Joker receiver selection.
- Normal-draw resolution ordering around last-card elimination.

### Tests

- 60 engine unit tests across 10 files: cards, shuffle, deal, matching, joker, elimination, turns,
  victory, security, restart. All green.

### Gates

- `npm run typecheck` — pass.
- `npm test` — 60/60 pass, 0 fail, 0 skip.
- `npm run build` — pass.

## 2026-12-06 — Phase 3 real-time multiplayer server delivered

### Added — `@jokers-table/server` (`apps/server`)

- Cloudflare Worker + `TableRoomDO` (one Durable Object per room code) with `TableRoom` (lobby and
  authoritative game state) and `RoomHub` (WebSocket message dispatch and redacted broadcast fan-out).
- Protocol messages: client intents (`JOIN`, `READY`, `START`, `ACTION`, `LEAVE`) and server replies
  (`WELCOME`, `PLAYER_JOINED`, `PLAYER_LEFT`, `READY`, `STATE`, `EVENT`, `GAME_OVER`, `ERROR`).
- Server-authoritative enforcement: engine validates every action (phase, turn, version, legality,
  Joker, elimination); server assigns `playerId`/`expectedVersion` itself and de-duplicates retries by
  `playerId:requestId`; outgoing state/events are redacted per viewer before fan-out.

### Added — deployment wiring

- `wrangler.toml`: Worker entry (`apps/server/src/index.ts`), static assets from
  `apps/web/dist` (SPA fallback), `ROOMS` Durable Object binding, `[exports.TableRoomDO]` SQLite
  object export.
- Root scripts: `dev:multiplayer`, and `test`/`typecheck` now include `@jokers-table/server`.

### Tests

- 14 new server tests across 2 files: lobby lifecycle, start/ready rules, action legality, redaction,
  game over, disconnect handling, invalid turns, duplicate rejection, pre-game phase rejection.

### Gates

- `npm test` — 74/74 pass (60 engine + 14 server).
- `npm run typecheck` — pass (engine + web + server).
- `npm run build` — pass.
- `npx wrangler deploy --dry-run` — pass (Worker + DO + assets).

## 2026-12-06 — Phase 3 client realtime transport delivered

### Added — `@jokers-table/web` realtime client

- `src/lib/multiplayer.ts`: typed client protocol mirroring the server (`ClientMessage`,
  `ServerMessage`, `ClientAction`) and `MultiplayerClient` (create/join/connect, intents, close,
  auto-reconnect with exponential backoff).
- `src/state/multiplayer.tsx`: `MultiplayerProvider` + `useMultiplayer` (connection status, room
  phase, error, create/join/send/close actions).
- `src/App.tsx`: provider mounted around the router.

### Changed — `@jokers-table/server`

- `ACTION` now carries a client-intent `ClientAction`; the server assigns `playerId` and
  `expectedVersion` authoritatively before invoking the engine.

## 0.1.0 — Phase 1 frontend shipped

- Premium React 19 + Vite 8 + TypeScript 7 frontend for Joker's Table; mock multiplayer only.

---

See [PROGRESS](PROGRESS.md) and [ENGINE-STATUS](ENGINE-STATUS.md).

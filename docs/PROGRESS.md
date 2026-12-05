# Project Progress

**Status:** Phase 3 complete — rules engine verified, real-time multiplayer server delivered. Phase 1
shipped; Phase 2 began the engine; Phase 3 finished the engine and delivered the server-authoritative
multiplayer layer. **Phase 4 (local table with bots) has not started.**

**Version:** 0.0.0 · **Updated:** 2026-12-06

## Phase 1 — Premium React frontend

**State:** complete and verified.

- Design tokens, base styles, UI primitives, card system, avatars, atmosphere, brand, dialogs,
  header, table components, landing/create/join/lobby/table/not-found screens, app shell, routing,
  providers, audio engine.
- `npm run typecheck` and `npm run build` pass; desktop/mobile QA clean (no console errors, no
  horizontal overflow at 390 px).
- Mock table data only; no fake multiplayer, no rule enforcement in UI components.

## Phase 2 — Engine foundations

**State:** engine workspace scaffolded and in progress.

- `packages/engine` created (cards, RNG, deal, state, reducer, redaction, invariants).
- Open rulings resolved from the spec before implementation (Joker seeding, Joker-draw discard,
  hand-draw targeting) and encoded as fixed decisions.

## Phase 3 — Rules engine (complete)

**State:** complete and verified on 2026-12-06.

- Full deterministic reducer implemented in `packages/engine/src`.
- 60 engine unit tests green; strict typecheck green; production build green.
- Final Phase 3 completion audit passed (tests, typecheck, build, rule audit, edge cases).
- Persistent status: [ENGINE-STATUS](ENGINE-STATUS.md).

### Engine milestones delivered in Phase 3

1. Deck integrity: 53 cards, unique IDs, Joker custody, conservation across zones.
2. Deal: 5 cards per player for 3–8, remainder in deck, Joker seeding, clockwise first turn.
3. Turn lifecycle: draw from deck → draw from hand, match/discard, advance, skip eliminated, round/turn counters.
4. Joker: no rank match, transfer on theft, previous holder eliminated, immediate victory check.
5. Elimination: zero cards, last-card theft, forfeit, discard of remaining cards.
6. Victory: last active holder wins, coda path, draw/void branches.
7. Security: redaction, private events, stale-version rejection, no mutation on rejection.

## Phase 3 — Real-time multiplayer server (delivered)

**State:** complete and verified on 2026-12-06 (server), with client integration and live
verification completed in the follow-up session recorded below.

- `apps/server` workspace added: Cloudflare Worker entry, `TableRoomDO` (one Durable Object per room
  code), `TableRoom` (lobby bookkeeping + engine-driven game state), and `RoomHub` (socket dispatch
  and redacted fan-out).
- Runtime: Worker + Durable Object + static assets in a single Worker
  (`wrangler.toml`: `main = "apps/server/src/index.ts"`, `[assets]`, `[durable_objects]`, `[exports]`).
- Room lifecycle: create/host seat, join by code, ready flags, host start, 3–8 players, lobby phases.
- Game sync: intents → engine `reduce` → redacted `STATE`/`EVENT` broadcasts, `GAME_OVER` on end.
- Anti-cheat/purity: server assigns `playerId` + `expectedVersion`, de-duplicates by
  `playerId:requestId`, rejects illegal turns/phases via engine errors, redacts before fan-out.
- Disconnect handling: socket close forfeits the seat via the engine.
- Turn-timeout sweep (`TableRoom.sweepExpired`) is available server-side; the alarm wiring is the
  follow-up in the DO layer.

## Phase 3 — Client integration + live verification (completed)

**State:** complete and verified on 2026-12-06.

Already complete before this session: the pure engine, the multiplayer server (room/hub/DO/Worker),
the typed client transport + provider, and Create/Join screens calling the server.

Completed in this session (remaining Phase 3 work only; nothing rebuilt):

- **Lobby screen wired to the server:** real roster (late-joiner sync), server ready flags, host-only
  start (≥3 players, all ready), phase-driven navigation to the table. Fixed the session's
  compile-breaking incomplete edit.
- **Table screen is server-driven** (mock deal/queue/pair logic removed): renders the redacted
  snapshot (own hand, counts-only opponents, deck/discard, drawn card, pending choices), sends
  `DRAW_FROM_DECK` / `DRAW_FROM_HAND` / `CHOOSE_MATCH` / `CHOOSE_DISCARD` / `FORFEIT` intents,
  shows turn, eliminations, and the game-over result.
- **Transport fixes:** WebSocket URL scheme normalisation (`http→ws`, `https→wss`); connect resolves
  only on server admission (`WELCOME`) and rejects otherwise; typed redacted-state shapes.
- **Server hardening:** `WELCOME` carries `isHost`; roster/ready sync to late joiners; READY
  ownership checked before applying (no spoofing); duplicate JOIN rejected; non-host start rejected
  at room level; host promotion when the lobby host leaves; disconnect/leave forfeits now broadcast
  the resulting state; malformed JSON rejected; room codes are 8 characters (matches the web UX);
  host seat-count at creation is honoured (`?seats=`, clamped 3–8); DO derives the room code from the
  request URL.
- **DO socket fix (found by live testing):** accept the server socket and return the client socket
  in the 101 response; attach the hub client synchronously (pair sockets may not fire `open`, which
  silently dropped the first JOIN).
- **Deployment fix (found by live testing):** `[assets] run_worker_first = ["/api/*"]` so SPA routes
  (`/lobby/:code`, `/table/:code`) serve the app instead of the Worker's 404.

Verification highlights:

- Unit/integration: **79/79 green** (60 engine + 19 server; 1 previously flaky gateway test made
  deterministic, 5 new server tests).
- Typecheck (engine+web+server), production build, `wrangler deploy --dry-run`: **pass**.
- **Live E2E against `wrangler dev` (real Worker + DO): passed** — HTTP room creation, 3 WebSocket
  clients joining/ready/start, redaction invariants, invalid-turn rejection, two complete games
  played to `GAME_OVER` over the wire (77 and 80 actions), lobby disconnect broadcast + reconnect.

Known limitations (documented follow-ups, not Phase 3 blockers):

- DO state is in-memory per instance: no SQLite persistence, no WebSocket hibernation, no alarm
  wiring yet (turn-timeout sweep exists server-side). A DO eviction loses the room.
- Mid-game page refresh cannot reclaim a seat: disconnect forfeits by design; lobby rejoin works.
- Voice is out of scope for this release.
- Live verification used scripted WebSocket clients + `wrangler dev`; a manual 3-browser-tab playtest
  was not performed in this environment (UI is typecheck/build-verified and protocol-identical to the
  live-tested clients).

**Phase 3 is genuinely complete** against its scope (engine + server-authoritative multiplayer +
client integration, live-verified). Phase 4 has not started.

## Phase 4 — Local table (not started)

**State:** not started. Next milestone (M2) consumes `@jokers-table/engine` for the local bot table.

## Exit criteria for Phase 3 (all met)

- Required engine tests green: deck integrity, distribution, pair detection, pair removal, discard
  selection, Joker transfer, player elimination, zero-card elimination, turn progression, winner
  detection.
- Workspace typecheck passes.
- Production build passes.
- No failing, skipped, or pending engine tests.
- Real-time multiplayer server delivered: room lifecycle, action validation through the engine, redacted
  broadcasts, disconnect handling, and multiplayer integration tests green; `wrangler deploy --dry-run`
  passes with the Worker + DO + assets config.
- Phase 4 has not started.

---

See [ENGINE-STATUS](ENGINE-STATUS.md) and [Testing](TESTING.md) for current details.

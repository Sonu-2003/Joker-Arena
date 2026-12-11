# Multiplayer Architecture

**Version:** 0.1 · **Updated:** 2026-12-06
**Read with:** [Architecture](../ARCHITECTURE.md) · [Security](security.md) · [Turns](../specs/turns.md)

## 1. Topology

One Durable Object (DO) per table, addressed by table code. The DO is the single writer for that
table's state. Clients never talk to each other about game state; they talk to the DO. Voice is a
separate peer-to-peer plane.

**Implementation status (2026-12-06):** the Worker gateway (`apps/server/src/index.ts`), the
`TableRoomDO`, the `TableRoom` authority, and the `RoomHub` socket dispatch are implemented in
`apps/server` (19 server tests green), the web lobby/table screens consume the live protocol, and
the full flow was verified live against `wrangler dev` with three WebSocket clients playing complete
games (see [Testing](../TESTING.md)). Socket model: the DO accepts the server side of a
`WebSocketPair` with `server.accept()`, returns the client side in the 101 response, attaches hub
clients synchronously (pair sockets may not fire `open`), and derives the room code from the request
URL. The DO currently keeps room state in memory; SQLite persistence, WebSocket hibernation wiring,
and alarm-based turn timeouts remain follow-ups in the DO layer. See [PROGRESS](../PROGRESS.md).

**Implementation status (2026-12-12, v2):** the paragraph above describes the V1 path and is kept as
historical provenance. The live path is the isolated v2 stack: `apps/server/src/v2protocol.ts`
(client/server contracts), `v2room.ts` (authoritative lobby + engine adapter: 4–8 players, seat
tokens, stale-version and duplicate-request rejection, forfeit and reconnect grace) and
`v2gateway.ts` (socket hub: per-viewer redaction, spectator projection, event fan-out).
`do.ts` wires `TableRoomDO` to `V2RoomHub` and runs an alarm-based grace sweep. The web client
(`apps/web/src/lib/multiplayer.ts`, `state/multiplayer.tsx`, lobby/table screens) sends versioned
actions and renders the full v2 loop: private hand and drawn card, public counts, claims and
challenges, participant-private negotiation with deferred execution, secret Final Showdown, and
terminal reveal/custody. Engine suite 158, server suite 31; see [TESTING](../TESTING.md).

```
                       Cloudflare edge
  ┌──────────────────────────────────────────────────────────┐
  │  Pages (static SPA)                                      │
  │  Pages Function /api/*  ─────────────┐                   │
  │    session cookie, origin, rate limit │                   │
  └───────────────────────────────────────┼──────────────────┘
                                          │  fetch(env.TABLE_ROOM.idFromName(code))
                                          ▼
                              ┌────────────────────────┐
                              │ Durable Object         │
                              │ TableRoom (per code)   │
                              │  SQLite + WebSockets   │
                              └───────────┬────────────┘
                                          │ broadcast (redacted)
                    ┌─────────────────────┼─────────────────────┐
                    ▼                     ▼                     ▼
                 Client A              Client B              Client C
                    └──────────── WebRTC voice (mesh) ───────┘
```

## 2. Why Durable Objects

| Requirement | How the DO meets it |
|---|---|
| One authoritative writer per table | A DO instance is single-threaded and serialized |
| Cheap idle tables | WebSocket Hibernation API keeps sockets without billing duration |
| Deterministic turn order | All actions arrive in one place; no cross-region ordering problem |
| Per-table isolation | State, storage, and alarms are scoped to one object |
| Free-tier viable | 100k requests/day and 13k GB-s/day on the Workers Free plan |
| Timers | `alarm()` is a built-in scheduled wake-up |

Alternatives considered and rejected:

- **PartyKit** — good DX, but another platform and pricing tier to evaluate; DO is the same
  primitive with one fewer vendor.
- **Supabase Realtime** — row-level broadcast is not a single-writer state machine; you would build
  the authority yourself anyway.
- **Colyseus / Node server** — needs an always-on host; free tiers sleep or expire.
- **Firebase** — client-writable by default, poor fit for hidden information.

## 3. Storage schema (SQLite in the DO)

```sql
CREATE TABLE meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
-- rows: schemaVersion, code, createdAt, status, seedCommit, seedSecret, lastSeq, version

CREATE TABLE snapshot (
  id      INTEGER PRIMARY KEY CHECK (id = 1),
  version INTEGER NOT NULL,
  state   TEXT NOT NULL          -- full authoritative JSON, never leaves the DO
);

CREATE TABLE events (
  seq       INTEGER PRIMARY KEY,
  type      TEXT NOT NULL,
  at        INTEGER NOT NULL,
  payload   TEXT NOT NULL        -- public payload only
);

CREATE TABLE idempotency (
  requestId  TEXT PRIMARY KEY,
  playerId   TEXT NOT NULL,
  result     TEXT NOT NULL,      -- stored ack or rejection
  createdAt  INTEGER NOT NULL
);

CREATE TABLE seats (
  seatIndex  INTEGER PRIMARY KEY,
  playerId   TEXT UNIQUE,        -- null when empty
  sessionId  TEXT,
  displayName TEXT,
  status     TEXT NOT NULL,
  joinedAt   INTEGER
);
```

Design choices:

- **One snapshot row, overwritten.** Simpler than event sourcing every action; the event log is
  for replay and post-game reveal, not for rebuild during play.
- **Events are append-only.** Trim to the last N (e.g. 200) for live clients; keep the whole log
  until game over for the fairness transcript.
- **Idempotency rows expire** after 24 h or at table deletion.
- **No hand contents in `events`.** Private payloads are not persisted in the shared log; they are
  sent and forgotten, or stored in a per-player private log only if replay needs them. The
  authoritative snapshot is the source of truth.
- **Bounded writes per action.** Snapshot update + 1–3 event rows + 1 idempotency row. Target ≤ 5
  row writes per action; the free tier allows 100k/day.

If the write budget becomes tight, batch event rows or snapshot every N actions and replay from
the last snapshot plus actions. Do not exceed the plan without measuring first; see
[Deployment](../ops/deployment.md).

## 4. WebSocket lifecycle

Use the **Hibernation API** so an idle table costs no duration:

```ts
// Conceptual shape, not implementation
this.ctx.acceptWebSocket(server);
server.serializeAttachment({ playerId, seatIndex, sessionId });
```

- `webSocketMessage()` — parse, validate, route to the action pipeline.
- `webSocketClose()` — mark `connected = false`; do not delete the seat; schedule reconnect grace.
- `webSocketError()` — same as close, log once.
- `alarm()` — turn deadline, reconnect grace, table expiry.
- On wake, load the snapshot and rebuild in-memory caches; re-arm the next alarm.

### Connection handshake

```
Client → WSS /api/tables/:code/ws?ticket=<short-lived>
Gateway → validate session + ticket + origin, forward with x-player-id
DO → verify player belongs to table, accept WebSocket, attach metadata
DO → SNAPSHOT { state, you.hand, seq, serverNow }
```

The ticket is a short-lived HMAC (≤ 60 s) minted by the gateway after cookie validation. It stops
a leaked WebSocket URL from being reusable and keeps the DO from trusting a raw cookie. See
[Security](security.md#33-session-and-identity).

### Message size and rate

- Max frame: **4 KB** for actions, **8 KB** for voice SDP.
- Max 20 actions per 10 s per player; 5 chat messages per 10 s.
- Exceeding either closes the socket with code `4008` after one warning.
- Server pings every 25 s; a client that misses two is marked disconnected.

## 5. Protocol

All messages are JSON with a small discriminated union. Versioned with `v: 1`.

### Client → server

```json
{ "v": 1, "kind": "ACTION", "requestId": "uuid", "stateVersion": 42,
  "type": "DRAW_FROM_HAND", "payload": { "targetSeat": 3 } }
```

```json
{ "v": 1, "kind": "HELLO", "lastSeq": 118 }
```

```json
{ "v": 1, "kind": "PING", "t": 1765000000000 }
```

```json
{ "v": 1, "kind": "VOICE_SIGNAL", "to": "playerId", "data": { "type": "offer", "sdp": "..." } }
```

### Server → client

```json
{ "v": 1, "kind": "SNAPSHOT", "seq": 119, "state": { }, "serverNow": 1765000000000 }
```

```json
{ "v": 1, "kind": "EVENT", "seq": 120, "type": "CARD_DRAWN",
  "visibility": "PLAYER", "payload": { "cardId": "7H" } }
```

```json
{ "v": 1, "kind": "ACK", "requestId": "uuid", "stateVersion": 43 }
```

```json
{ "v": 1, "kind": "REJECT", "requestId": "uuid", "code": "STALE_STATE",
  "message": "State moved on", "stateVersion": 43 }
```

```json
{ "v": 1, "kind": "PONG", "t": 1765000000000, "serverNow": 1765000000005 }
```

- The server never sends a `REJECT` for an idempotent replay; it returns the stored `ACK`.
- Unknown `kind` or `type` is rejected, never ignored silently.
- Every event carries `seq`. The client applies in order and requests a snapshot on a gap.
- Private payloads are addressed to one socket. The DO must not broadcast a frame containing
  another player's card ID; redaction happens before fan-out.

## 6. Broadcasting and redaction

For each state change, the DO computes one redacted view per **viewer class**:

1. The acting player (own hand + options).
2. Each other active player (own hand + public state).
3. Eliminated players and spectators (public state only).

Fan-out is per socket, not one shared frame, because hands differ. With ≤ 8 seats this is trivial.
The redactor is a pure function with snapshot tests; it is the main anti-cheat control.

## 7. Reconnect and resume

- The client stores `playerId`, `tableCode`, and its session cookie (HttpOnly).
- On load, it calls `POST /api/tables/:code/session` to mint a new WS ticket, then opens the socket
  and sends `HELLO { lastSeq }`.
- The DO verifies membership, closes any older socket for the same player, and sends a snapshot.
- If the player is bot-controlled, the snapshot includes `botControlled: true`; the human can
  reclaim at the start of the next turn.
- Turn deadlines are absolute server time. A reconnecting player sees the remaining time, not a
  fresh 45 seconds.
- If the table is finished, the DO returns the result snapshot and offers rematch.

## 8. Table codes and discovery

- Code: 8 characters from Crockford base32 (no `I`, `L`, `O`, `U`), e.g. `7K3M9Q2A`.
- Generated from the CSPRNG; collision-checked against live DO IDs.
- Join by code + optional 4-digit PIN for private tables (host choice).
- No public lobby in v1. A “recent tables” list is local storage only.
- Codes are not secrets; the PIN and session are. Rate-limit join attempts to 10/min/IP.

## 9. Lifecycle

```
create → lobby → dealing → playing → finished → (rematch → lobby) | (expire → deleted)
```

| Transition | Trigger | Storage |
|---|---|---|
| create | `POST /api/tables` | `meta`, initial `snapshot` |
| lobby | joins/leaves/ready | `seats` |
| dealing | `START_GAME` | snapshot, `seedCommit`, first events |
| playing | actions | snapshot + events per action |
| finished | victory/draw | reveal seed, keep event log |
| rematch | host | reset snapshot, new seed |
| expire | 24 h idle/finished, or empty | delete all rows, close sockets |

Finished tables keep the transcript for 24 h so players can review the reveal, then are deleted.
No long-term storage in v1.

## 10. Scaling and limits

- Each table is independent; there is no global lock.
- The binding constraint is DO duration and row writes, not concurrency. Hibernation keeps idle
  tables near zero duration.
- 20 concurrent active tables is a conservative target for the free plan; measure with real
  traffic.
- WebSocket messages are billed at 20:1 against requests on the free plan; a 4-player game with
  ~60 actions and ~200 events is well under 100k/day even at several tables.
- If limits are hit, degrade: disable new table creation and voice first, let live games finish.

## 11. Failure handling

| Failure | Detection | Response |
|---|---|---|
| Gateway cannot reach DO | fetch error / timeout | 503 with retry-after; client backs off |
| DO throws mid-action | uncaught exception | reject action, reload snapshot, log; no partial write |
| Snapshot write fails | storage error | reject with `PERSISTENCE_ERROR`; client retries same `requestId` |
| Socket half-open | ping timeout | mark disconnected, keep seat, timer continues |
| Duplicate socket | second `HELLO` for same player | close older with `4001` |
| Alarm missed | next message shows past deadline | run timeout resolution before handling the message |
| Clock skew | client/server offset | server time is authoritative; client offsets its countdown |
| Partition during broadcast | send throws per socket | mark that socket disconnected; others continue |

## 12. Local development

- `wrangler dev` runs the Worker and DO locally with a SQLite file.
- The SPA runs on Vite and proxies `/api` to `wrangler dev`.
- A dev-only “seed override” lets tests force a shuffle; it is compiled out of production and
  guarded by an env flag.
- Integration tests use `@cloudflare/vitest-pool-workers` to exercise the real DO runtime.
- A single-process mode is not the production path and must not be used to justify client-authority
  shortcuts.

## 13. Open questions

- **Pages Function WebSocket proxying.** Confirm it forwards upgrades cleanly in production. If
  not, use a standalone Worker on `api.example.com` and keep Pages for static assets. Decide at M3
  with a real deploy, not in advance.
- **Private event persistence.** If the fairness transcript must include private draws, store them
  in an encrypted per-player log and reveal at game over. Weigh storage cost; default is public-only
  transcript plus seed.
- **Multi-region.** DOs are single-region per object. For a global audience, accept the latency
  (turn-based, tolerant) rather than shard a single table.

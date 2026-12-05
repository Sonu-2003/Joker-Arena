# Joker's Table — Architecture

**Version:** 0.1 · **Updated:** 2026-12-06
**Read with:** [GDD](GDD.md) · [Multiplayer](architecture/multiplayer.md) · [Security](architecture/security.md) · [Folder structure](architecture/folder-structure.md)

## 1. Shape

A static React client, a thin Cloudflare Worker gateway, and one authoritative Durable Object per
table. Voice is peer-to-peer and never passes through the game server.

```
┌──────────────────────────── Browser ────────────────────────────┐
│  React 19 SPA (Pages)                                           │
│  ├─ screens: landing, lobby, table, results, settings           │
│  ├─ table store: server-synced snapshot + events                 │
│  ├─ audio engine: Web Audio buses, procedural SFX, ambience      │
│  └─ voice mesh: RTCPeerConnection per voice peer                 │
└───────────────┬───────────────────────────────┬──────────────────┘
                │ HTTPS + WSS                    │ WebRTC (DTLS-SRTP)
                ▼                                ▼
┌──────────────────────── Cloudflare ─────────────────────────────┐
│  Pages Function / Worker gateway                                │
│  ├─ session cookie validation, origin check, rate limit          │
│  ├─ creates/joins tables, returns TURN credentials                │
│  └─ forwards WebSocket upgrade to the table DO                   │
│                          │                                       │
│                          ▼                                       │
│  Durable Object: TableRoom (one per table code)                  │
│  ├─ authoritative rules reducer                                   │
│  ├─ redacted per-player views                                     │
│  ├─ SQLite snapshot + event log + idempotency keys                │
│  ├─ WebSocket Hibernation API                                     │
│  └─ alarms: turn timeout, table expiry                            │
└──────────────────────────────────────────────────────────────────┘
                ▲
                │ signaling only (SDP/ICE), relayed by the DO
                └──────────── Browser ◄──── WebRTC mesh ────► Browser
```

**Why this shape.** Turn-based card games need a single writer, not a distributed consensus. A
Durable Object gives exactly one serialized authority per table, survives hibernation, and keeps
all state for a table in one place. The client is a renderer and an input device. Voice is a
separate media plane because relaying audio through the game server would be expensive and
unnecessary for 3–8 friends.

## 2. Stack decisions

| Layer | Choice | Version checked | Why | Alternatives rejected |
|---|---|---|---|---|
| UI | React | 19.3.1 | Mature, typed, testable, small enough with Vite | Svelte (less familiar), Solid (ecosystem) |
| Language | TypeScript | 7.0.2 | Shared protocol and engine types; native compiler speed | Plain JS (unsafe protocol) |
| Build | Vite | 8.4.1 | Fast dev server, small output, first-class TS | Webpack (slow), Parcel |
| Animation | `motion` (Framer Motion) | 15.0.1 | Layout/exit animations for overlays and seats; `LazyMotion` keeps it small | GSAP (license/weight), CSS-only (harder exits) |
| Styling | CSS Modules + custom properties | native | Bespoke art direction; zero runtime; no utility-class soup | Tailwind (possible, not needed), component libraries |
| State | Custom external store + `useSyncExternalStore` | native | One table, server snapshot, no library | Redux (weight), Zustand (optional but unnecessary) |
| Validation | Valibot | 1.6.0 | Tiny, typed, shared schemas; server validates every message | Zod (larger), hand-written guards (error-prone) |
| Tests | Vitest + fast-check | 5.1.2 / 4.11.0 | Fast unit/property tests; deterministic engine | Jest (slower, heavier) |
| E2E | Playwright | 1.65.2 | Multi-context multiplayer tests; a11y and visual checks | Cypress (single-origin friction) |
| Server | Cloudflare Workers + Durable Objects (SQLite) | Wrangler 4.171.0 | Free tier, per-table isolation, hibernation, alarms | Supabase, PartyKit, Colyseus, Firebase |
| Hosting | Cloudflare Pages | current | Free static hosting, preview deploys, 20k files | Vercel, Netlify |
| Voice | Native WebRTC mesh | browser API | Free, no media server, viable with PTT at 8 | LiveKit (free tier too small), Daily (paid) |
| Audio | Web Audio API | browser API | Buses, ducking, procedural SFX, no dependency | Howler.js, Tone.js |

**Version policy.** New project, so pin the versions above in `package.json` and the lockfile.
TypeScript 7 is the current stable; if a tool in the chain lags, pin TypeScript 6.x for that tool
rather than downgrading the whole project. Re-check versions at M0 and before launch.

## 3. Runtime responsibilities

### Client

- Renders a snapshot plus an ordered event stream.
- Sends **intents only**: `CREATE_TABLE`, `JOIN_TABLE`, `READY`, `START_GAME`, `DRAW_FROM_DECK`,
  `DRAW_FROM_HAND`, `CHOOSE_MATCH`, `CHOOSE_DISCARD`, `CHAT_SEND`, `VOICE_*`, `REMATCH`.
- Never mutates authoritative state optimistically. It may animate a pending state, but the
  settled state comes from the server event.
- Owns presentation: layout, motion, audio, voice mesh, local settings, reconnect UX.
- Holds only its own hand. Opponent hands are never sent.

### Gateway (Pages Function or Worker)

- Validates the signed session cookie and the request origin.
- Applies IP/session rate limits and message-size caps.
- Maps a table code to a Durable Object and forwards the WebSocket upgrade.
- Issues short-lived TURN credentials (server-side secret; never in the client bundle).
- Serves health checks and, later, public table discovery.

### TableRoom Durable Object

- Loads state from SQLite on wake; re-arms the next alarm.
- Validates every action against the current state and the acting player.
- Runs the pure rules reducer; assigns sequence numbers; persists atomically.
- Broadcasts redacted events: public state to everyone, private hand only to its owner.
- Runs turn timers and table expiry with alarms.
- Relays voice signaling messages without inspecting media.
- Keeps a replayable action log and a commit-reveal seed for provable fairness.

### Pure rules engine (`packages/engine`)

- No DOM, no Workers APIs, no network, no `Math.random`, no `Date.now`.
- Input: state + action + RNG draw. Output: new state + events, or a typed rejection.
- Deterministic: same seed + same action log ⇒ same state hash.
- Shared by the server (authority), tests (property/fuzz), and optionally the client (legal-move
  hints only, never trusted).
- Phase 3 status (2026-12-06): implemented in `packages/engine` (cards, RNG, deal, state, reducer,
  redaction, invariants) and verified — 60/60 engine unit tests green, typecheck and build pass. See
  [ENGINE-STATUS](ENGINE-STATUS.md) and [PROGRESS](PROGRESS.md).
- Phase 3 multiplayer server status (2026-12-06): implemented in `apps/server` (Worker entry,
  `TableRoomDO`, `TableRoom`, `RoomHub`) on top of the engine — lobby lifecycle, server-side action
  validation, redacted fan-out, disconnect handling, and multiplayer tests all green; `wrangler deploy
  --dry-run` passes. See [Multiplayer](architecture/multiplayer.md) and [PROGRESS](PROGRESS.md).

## 4. Data flow

### Create and join

```
Client A ──POST /api/tables──► Gateway ──► DO.create(host A) ──► code + host seat
Client B ──POST /api/tables/:code/join──► Gateway ──► DO.join(B) ──► seat + snapshot
Client B ──WSS /api/tables/:code/ws──► Gateway ──► DO WebSocket (hibernatable)
```

### Action

```
Client ──ACTION{requestId, stateVersion, type, payload}──► DO
DO: auth → schema → turn guard → rules reducer → persist → seq++ → broadcast
Client ◄──EVENT{seq, type, public/private payload, serverNow}──
```

### Reconnect

```
Client ──HELLO{sessionId, lastSeq}──► DO
DO: validate → attach socket → SNAPSHOT{state, own hand, seq, serverNow}
```

A snapshot is small (53 cards + 8 seats + discard + log tail), so the server always sends a fresh
snapshot rather than replaying a long event history. Events after the snapshot keep the client in
sync.

## 5. State ownership and redaction

| Data | Server | Owner client | Other players | Spectators |
|---|---|---|---|---|
| Own hand | yes | yes | no | no |
| Opponent hand counts | yes | yes | yes | yes |
| Deck order / remaining cards | yes | no | no | no |
| Deck count | yes | yes | yes | yes |
| Discard pile (ordered) | yes | yes | yes | yes |
| Joker holder identity | yes | only if self | no (deduce) | no |
| Turn, phase, deadline | yes | yes | yes | yes |
| Eliminated hands (discarded) | yes | public | public | public |
| Seed / full log | yes | after game over | after game over | after game over |

Redaction is a server function with its own snapshot tests. A single leaked card ID is a security
bug, not a UI bug.

## 6. Performance budgets

Target: 60 fps at 1080p on the development machine (8 GB RAM, integrated graphics), and a playable
experience on a mid-range phone.

| Budget | Target | Measurement |
|---|---|---|
| Initial JS (gzip) | ≤ 180 KB | `rollup-plugin-visualizer`, CI size check |
| CSS (gzip) | ≤ 40 KB | build output |
| Fonts | ≤ 150 KB total, 2 families + 1 mono | subset, WOFF2, self-hosted |
| LCP (desktop) | < 2.0 s | Lighthouse CI |
| INP | < 200 ms | Web Vitals / trace |
| CLS | < 0.1 | Lighthouse |
| Frame time during deal | p95 < 16.7 ms | Chrome performance trace |
| Action round-trip p95 | < 300 ms same region | server timestamps + client RTT |
| Memory after 50 table opens | < 250 MB, no growth trend | DevTools heap snapshots |
| Particle count | ≤ 120 visible | runtime cap |
| Audio nodes | pooled; no unbounded one-shots | DevTools |

Techniques: DOM cards with `transform`/`opacity` only; `content-visibility` for offscreen panels;
`contain: layout style paint` on card containers; custom FLIP for hand reordering; one canvas for
particles; pause animation and audio when the tab is hidden; no WebGL; no large blurred layers
animated per frame.

## 7. Dependency policy

- Every dependency must justify its weight and have a permissive license (MIT/ISC/Apache-2.0/OFL/CC0).
- No paid APIs, no subscriptions, no paid asset packs, no analytics SaaS by default.
- Runtime dependencies target: React, React DOM, `motion`, `valibot`. Everything else is dev-only.
- No UI component library. Native `<dialog>`, buttons, and CSS carry the interface.
- No icon library; custom inline SVG for suits, Joker, and interface icons.
- No state library unless profiling shows a need.
- Lockfile committed; `npm audit` and Dependabot in CI.
- Fonts self-hosted via Fontsource or copied WOFF2; no Google Fonts request at runtime.

## 8. Failure modes

| Failure | Behavior |
|---|---|
| Client loses socket | Reconnect overlay, exponential backoff, snapshot on return |
| DO hibernates | WebSocket survives; state reloads from SQLite; alarm re-arms |
| DO crashes mid-action | SQLite transaction is the commit point; client retries with same `requestId` |
| Duplicate action | Idempotency table returns the stored result; no double draw |
| Stale action | Reject `STALE_STATE`, send fresh snapshot |
| Turn timer fires late | Auto-action checks phase/version; if the turn already advanced, no-op |
| All players disconnect | Table persists for 24 h; expiry alarm deletes it |
| Voice peer fails | Keep game audio; show “voice reconnecting”; retry ICE, then recreate peer |
| TURN unavailable | Direct/STUN only; show a warning if relay is required but missing |
| Free tier exhausted | Feature flags disable voice/new tables; existing games finish |

## 9. Architecture decisions to revisit

- **Pages Functions vs standalone Worker.** Prefer same-origin Pages Functions for cookies and
  CORS simplicity. If WebSocket proxying through a Function is unstable, move the gateway to a
  standalone Worker on a custom subdomain and keep Pages for static assets.
- **SQLite write budget.** One snapshot row + event rows + idempotency row per action. If writes
  approach the free limit, snapshot every N actions and replay from the last snapshot.
- **Voice topology.** Mesh is the free MVP. Re-evaluate at 8 players with real `getStats()` data.
- **Spectator mode.** Public-only state is the default. If live spectating is requested, add a
  delay and a separate voice channel.

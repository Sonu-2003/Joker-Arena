# Development Milestones

**Version:** 0.1 · **Updated:** 2026-12-06
**Assumption:** one developer, part-time-to-full-time, roughly 12 weeks. Dates are relative
(“week 1”), not calendar promises.
**Read with:** [GDD](../GDD.md) · [Testing](../quality/testing.md) · [Deployment](../ops/deployment.md)

## 1. Sequencing logic

Build the **headless truth** first, then the **local table**, then the **network**, then the
**premium layer**. Every milestone ends with something playable or provable, and nothing is polished
before it is correct.

```
M0 foundations
 └─ M1 engine ──► M2 local table ──► M3 multiplayer ──► M4 premium ──► M5 voice
                                                          └─► M6 hardening ──► M7 launch
```

The engine (M1) has no UI dependency, so it can be tested exhaustively before a pixel exists. The
local table (M2) proves the UX with bots. Multiplayer (M3) changes transport, not rules. Polish (M4)
is additive and can be cut. Voice (M5) is optional and isolated. Hardening (M6) is where the free
tier and security are proven, not assumed.

## 2. M0 — Foundations (week 1)

**Goal:** a repo that builds, tests, and deploys an empty shell.

Scope:

- npm workspaces: `apps/web`, `apps/server`, `packages/engine`, `packages/protocol`.
- TypeScript strict config, ESLint, Prettier, Vitest, Playwright.
- Vite app with routing and a placeholder screen.
- Worker with `/health` and a DO stub.
- CI: lint, typecheck, unit, build, size check, docs check.
- Design tokens file (colour, type, spacing, motion) and base styles.
- Deploy the shell to Pages + Worker.
- Re-verify all dependency versions and Cloudflare free-tier limits.

Exit criteria:

- `npm run check` passes on a clean clone.
- A production URL serves the shell and `/health` returns 200.
- CI is green and required for merge.
- Docs checker passes.

Risk: toolchain churn (TypeScript 7 / Vite 8). Pin versions; if a plugin lags, pin the compatible
older major for that tool only.

## 3. M1 — Rules engine (weeks 2–3)

**Goal:** a deterministic, fully tested headless game.

Scope:

- 53-card catalogue, rank/suit helpers.
- Seeded Fisher-Yates with unbiased ranges; PRNG adapter.
- Deal + Joker seeding.
- Reducer: lobby, deal, draw (deck/hand), match, discard, Joker theft, elimination, victory, coda,
  forfeit, turn advance.
- Invariants and canonical state hash.
- Redaction function with per-viewer projection.
- Replay from `{ seed, actionLog }`.
- Property tests, edge-case tests `E-01…E-24`, shuffle statistics.
- A CLI harness: play a random game to completion, print the log and hash.

Exit criteria:

- All invariants hold over 10,000 random games.
- Same seed + log ⇒ same hash, in Node and in a Worker.
- Shuffle passes chi-square.
- Every edge case has a named test.
- A 3-player and an 8-player random game both terminate with a legal result in 100% of runs.
- No `Math.random`, `Date.now`, or I/O in the engine (lint rule or grep test).

Demo: run 1,000 games headlessly, report win/loss/draw rates and average length by player count.

Risk: rule ambiguity. The blocking questions in [Rules](../specs/rules.md#9-decision-checklist)
must be answered before this milestone starts. Recommended defaults are documented; confirm them.

## 4. M2 — Local table (weeks 4–5)

**Goal:** play a full game against bots in the browser, with the real UI shape.

Scope:

- Table screen: ellipse seats, hand fan, deck stack, discard, prompt bar.
- Cards: face, back, Joker, selection/locked/dim states.
- Client store over the engine (local mode), same reducer as the server.
- Bots using the timeout policy, with a short thinking delay.
- Lobby and results screens, in-memory only.
- Responsive layout at 1280, 900, 768, 360; keyboard navigation.
- Basic deal, draw, discard, and elimination animation (not final art).
- Settings: audio volume, motion, text size.
- A11y baseline: focus order, dialogs, live region.

Exit criteria:

- A complete 3-player game is playable with mouse and keyboard.
- A complete 8-player game is playable at 1366×768 with no overlap.
- 360×640 portrait: hand and prompt reachable, no horizontal scroll.
- Reduced motion removes flights and particles.
- No client rule logic that contradicts the engine (bots use the engine).

Demo: play a game on a laptop and a phone-sized window.

Risk: layout at 8 players. Solve with compact plaques and the relative-position ring; do not shrink
cards below legibility.

## 5. M3 — Multiplayer (weeks 6–8)

**Goal:** 3–8 humans in different browsers, server-authoritative, reconnecting.

Scope:

- Session cookie, WS ticket, origin checks, rate limits.
- Pages Function/Worker gateway and WS upgrade to the DO.
- DO: SQLite schema, snapshot load/save, event log, idempotency, alarms.
- Protocol: ACTION, SNAPSHOT, EVENT, ACK, REJECT, PING/PONG, HELLO.
- Redacted broadcast per viewer.
- Lobby join/leave/ready/start/kick, table codes.
- Turn timers and auto-actions; reconnect grace and bot takeover.
- Reconnect with snapshot and remaining time.
- Integration tests with `vitest-pool-workers`; multi-context E2E.
- Staging deploy with two environments.

Exit criteria:

- 8 Playwright contexts complete a game against staging.
- Killing a client mid-turn and reconnecting restores the correct hand and timer.
- Duplicate and stale actions are rejected without mutation.
- No frame sent to one player contains another's card ID (automated).
- Hibernation wake restores state (integration test).
- Timeout auto-action is legal and logged.
- Load smoke: 20 tables × 4 bots for 5 minutes without errors.

Demo: two laptops and a phone in a real game.

Risk: Pages Functions WebSocket proxying. Test early in the milestone; if it fails, switch the
gateway to a standalone Worker (routing change only).

## 6. M4 — Premium polish (weeks 9–10)

**Goal:** it looks and sounds like the brief, not like a prototype.

Scope:

- Final Joker SVG, card faces, card back, table felt, sigils.
- Final typography, spacing, colour tuning, light and vignette.
- Full choreography: deal, draw, match, discard, Joker transfer, elimination, victory.
- Ambient particles and light drift, capped and pausable.
- Audio engine: buses, SFX variants, ambient music, ducking (voice later), settings.
- Copy pass and i18n structure.
- Results with seed reveal and verify link.
- Accessibility pass: contrast, screen reader, gamepad, 200% zoom.

Exit criteria:

- Visual review against the art direction (no generic dashboard, no purple gradients).
- 60 fps during deal and Joker reveal on the dev machine.
- Bundle ≤ 180 KB JS gzip, CSS ≤ 40 KB.
- Lighthouse LCP < 2.0 s, INP < 200 ms on preview.
- Every animation skippable; reduced motion complete.
- Audio ducks and mixes without clipping; levels match the loudness targets.
- Axe: zero serious/critical on all screens.

Demo: a recorded 3-minute game showing the full feel.

Risk: scope creep in art. The Joker and the table are the priorities; avatars and particles are
secondary and cuttable.

## 7. M5 — Voice beta (week 11)

**Goal:** opt-in PTT voice for a table of friends.

Scope:

- Voice consent dialog and disclosure.
- `getUserMedia`, PTT gate, Opus settings, per-peer volume.
- Perfect negotiation, STUN, TURN credentials, relay-only mode.
- Signaling relay through the DO with validation and caps.
- Voice roster; gallery separation for eliminated players.
- Ducking integration.
- Device picker and mic meter.
- Fake-media E2E and a manual browser/network matrix.

Exit criteria:

- 4-player PTT call works in Chrome, Firefox, Safari (desktop) on the same network.
- A TURN-only call connects behind a restrictive NAT.
- Eliminated players are removed from active voice.
- No TURN secret in the bundle.
- Signaling floods are rate-limited.
- Voice failure never blocks the game.

Demo: a real remote game with voice.

Risk: 8-player mesh quality. If it fails, cap voice at 6 and document the SFU path. Voice can ship
as beta/flagged if needed.

## 8. M6 — Hardening (week 12)

**Goal:** prove the free tier, the security model, and the failure paths.

Scope:

- Fuzz and property suites in CI nightly.
- Full security checklist: CSP, cookies, origin, XSS, redaction, forged actions.
- Fairness verifier page and transcript fixture.
- k6 load and soak; measure DO duration and row writes against budget.
- Degraded-mode flags and alerts.
- Error boundaries, offline/reconnect UX, table expiry.
- Cross-browser matrix, iOS Safari, Android Chrome.
- Manual a11y pass with a screen reader.

Exit criteria:

- A 45-minute 8-player soak with no memory growth or missed alarms.
- Measured usage per game fits the capacity model with 40% headroom.
- Degraded mode verified: new tables blocked, live games finish.
- Security checklist complete; no high/critical dependency issues.
- Replay of 100 random production games matches hashes.

Demo: a load report and a security summary.

Risk: the free tier does not fit the ambition. Decide with data: lower the concurrency target,
enable Workers Paid ($5/month), or move to the VM fallback. Do not silently overrun.

## 9. M7 — Launch (week 12+)

**Goal:** real players, a feedback loop, and a stable first week.

Scope:

- Production deploy with a custom domain if chosen.
- Invite beta (10–30 players), then open.
- Privacy page, how-to-play, support mailto.
- Daily ops routine: errors, usage, one transcript.
- Triage: rules confusion, balance, bugs; a short changelog.

Exit criteria:

- 20 concurrent tables observed without errors.
- No hand leak, no stuck table, no unhandled rejection in a week.
- Player can learn from the UI alone (5 first-time sessions observed).
- Rematch and reconnect used successfully by real players.

Post-launch backlog (not v1): accounts, ranked, spectator delay, tournament mode, SFU voice,
localization, additional table themes.

## 10. Cut list (in order)

If time runs short, cut in this order:

1. Ambient particles and light drift.
2. Custom sigils (use initials in a crest).
3. Open-mic mode (keep PTT).
4. Chat emotes.
5. Spectator mode.
6. Voice (ship the game without it).
7. Advanced stats on results.

Never cut: redaction, server authority, reconnect, timeout handling, keyboard access, reduced
motion, the Joker art.

## 11. Dependency graph

```
M0 ──► M1 ──► M2 ──► M3 ──► M6 ──► M7
             │       │
             └───────┴──► M4
                         │
                         └──► M5 (depends on M3 signaling + M4 audio)
```

- M4 can start once M2 is stable; it does not need multiplayer.
- M5 needs M3 (signaling) and M4 (audio buses/ducking).
- M6 needs everything that ships.

## 12. Time budget (solo, part-time)

| Milestone | Weeks | Confidence |
|---|---|---|
| M0 | 1 | high |
| M1 | 2 | medium (rules ambiguity) |
| M2 | 2 | medium (responsive 8-player) |
| M3 | 3 | low–medium (DO + WS + reconnect) |
| M4 | 2 | medium (art direction) |
| M5 | 1 | low (mesh quality) |
| M6 | 1 | medium |
| M7 | ongoing | — |

Total ≈ 12 weeks to a hardened beta. Voice and premium polish are the most likely to slip; both are
cuttable without breaking the core promise.

## 13. Milestone review checklist

At the end of each milestone:

- [ ] The demo works on the target machine.
- [ ] CI is green; no quarantined tests older than a day.
- [ ] Docs updated to match reality (one fact, one home).
- [ ] The next milestone’s risks are written down.
- [ ] Something is deployed, even if internal.
- [ ] No hidden work carried as “we’ll fix it later” without an issue.

# Testing Strategy

**Version:** 0.1 · **Updated:** 2026-12-06
**Read with:** [Game state](../specs/game-state.md) · [Rules](../specs/rules.md) · [Security](../architecture/security.md)

## 1. What must be true

The game is small but has three properties that must never break:

1. **Fairness.** The same seed and actions always produce the same game, and no player sees
   another's hand.
2. **Legality.** No action can corrupt state or skip a rule, including duplicates, stale messages,
   and timeouts.
3. **Legibility.** A human can follow the table from public state, on any supported device, with
   keyboard, touch, and assistive tech.

Everything below serves those three properties. Tests are not counted for coverage theatre; each
test names the failure it prevents.

## 2. Pyramid

```
        ┌──────────────────────┐
        │  Manual / exploratory │  voice matrix, feel, balance
        ├──────────────────────┤
        │  E2E (Playwright)     │  3–8 clients, reconnect, a11y
        ├──────────────────────┤
        │  Integration (DO)     │  storage, idempotency, redaction
        ├──────────────────────┤
        │  Property / invariant │  random games, shuffle, replay
        ├──────────────────────┤
        │  Unit (engine)        │  cards, deal, turn, victory
        └──────────────────────┘
```

Target: ~70% of tests are engine unit/property tests (fast, deterministic), ~20% integration,
~10% E2E. Do not chase a coverage number; chase the invariants.

## 3. Tooling

| Layer | Tool | Why |
|---|---|---|
| Unit/property | Vitest 5 + fast-check 4 | Fast, TS-native, shrinking |
| Integration | `@cloudflare/vitest-pool-workers` | Runs the real DO/SQLite runtime |
| E2E | Playwright 1.65 | Multi-context, mobile emulation, traces |
| A11y | `@axe-core/playwright` + manual | Automated baseline plus human pass |
| Load | k6 (WebSocket) | Protocol-level concurrency |
| Visual | Playwright screenshots | Key frames only; tolerate AA noise |
| Lint/types | ESLint, `tsc --noEmit` | Catch classes of bugs before runtime |
| Docs | `game-docs` checker + lychee-style link check | Keep the spec true |

## 4. Engine unit tests

Deterministic, no clock, no network, injected RNG.

| Area | Cases |
|---|---|
| Cards | 53 unique IDs, 13 per suit, one Joker, rank parsing, labels |
| Deal | 3–8 players, 5 each, round-robin order, remainder in deck, no duplicates |
| Joker seeding | off/dealt/in-deck paths; holder uniform; hand size preserved |
| Shuffle | deterministic for a seed; different seeds differ; no mutation |
| Draw | deck top, hand random index, target validation, last-card elimination |
| Match | zero/one/multiple matches; mandatory; option set correctness |
| Discard | eligible set excludes Joker; drawn card eligible; exactly one removed |
| Joker draw | theft, prior holder elimination, discard-after, immediate victory |
| Elimination | self, theft, forfeit, kick; cards discarded; seat status |
| Victory | last with Joker, last without (coda), zero active (draw), once only |
| Turn | clockwise, skip eliminated, wrap, round increment, deck→hand switch |
| Lobby | ready, settings validation, host powers, join/full/kick |
| Redaction | own hand only; public event has no card; spectator sees no hand |
| Errors | every rejection code, no mutation on reject |

Each rules edge case `E-01 … E-24` gets a named test. The test name includes the ID so a failing
rule is traceable to the spec.

## 5. Property tests

Use fast-check with a seeded runner so failures reproduce.

### P-01 Card conservation

For any generated action sequence:

```
multiset(deck + all hands + discard + limbo) == all 53 cards
```

### P-02 One zone per card

No card ID appears twice across zones at any step.

### P-03 Joker uniqueness and custody

- Exactly one Joker exists.
- It is never in `DISCARD`.
- With seeding on, it is in an active hand or limbo after the deal.
- `jokerHolderSeat` matches the hand that contains it.

### P-04 Elimination and hand size

- Eliminated ⇒ hand length 0.
- Active ⇒ hand length ≥ 1.
- Hand length ≤ 6 always.

### P-05 Victory soundness

- `GAME_OVER` with a winner ⇒ exactly one active seat and it holds the Joker.
- `DRAW` ⇒ zero active seats and no winner.
- No `GAME_OVER` event twice.

### P-06 Determinism

Same seed + same action log ⇒ identical canonical state hash, across 1,000 generated games and
across Node/Workers.

### P-07 Rejection purity

For any illegal action, state hash before == after and `version` unchanged.

### P-08 Redaction

For any state and any viewer, the serialized frame contains no card ID from another active hand,
and no deck order. Run over generated games, not hand-built fixtures.

### P-09 Turn fairness

Over one round, every active seat acts exactly once; eliminated seats never act.

### P-10 Monotonic versions

`version` and `eventSeq` strictly increase on every accepted action; never decrease or repeat.

## 6. Shuffle statistics

| Test | Sample | Pass |
|---|---|---|
| 4-card permutations | 24,000 | each of 24 within ~1,000 ± 3σ; chi-square < 41.6 (df 23, p < 0.01) |
| 53-card position uniformity | 100,000 | per-card mean position ≈ 26, 95% CI covers 26 for all |
| Joker position pre-seed | 100,000 | uniform over 53 |
| Joker holder post-seed | 100,000 | uniform over occupied seats |
| Seed sensitivity | 1,000 pairs | distinct seeds ⇒ different first 10 cards ≥ 99.9% |

These run in a nightly/slow lane, not on every commit, because they are statistical.

## 7. Integration tests (Durable Object)

Run the real Worker + DO + SQLite in the Workers test pool.

| Test | Assertion |
|---|---|
| Create → join → start | codes unique, seats correct, snapshot present |
| Two clients act | single writer serializes; second stale action rejected |
| Duplicate `requestId` | one mutation, stored ack returned |
| Concurrent same action | one wins, other `STALE_STATE`/`WRONG_PHASE` |
| Snapshot after each action | reload from SQLite matches in-memory hash |
| Hibernation wake | evict/reload, state and alarm restored |
| Alarm timeout | auto-action legal, `AUTO_ACTION` event, next turn |
| Reconnect | same player, correct hand, no timer reset |
| Second socket | older closed `4001`, one active |
| Forfeit with Joker | transfer event, next active, no crash |
| Table expiry | rows deleted, sockets closed |
| Broadcast redaction | each client's frames contain only its hand |
| Rate limit | 21st action in 10 s rejected/closed |
| Oversized frame | rejected, no state change |
| Malformed JSON | rejected, socket survives or closes cleanly |

## 8. E2E (Playwright)

Run against a preview build with `wrangler dev`. Use one browser context per player.

### E2E-01 Three-player full game

- Create, join two guests, start.
- Play a scripted seed with forced draws (dev seed override).
- Assert: deal, a match, a discard, a Joker theft, an elimination, victory.
- Assert the winner screen shows the Joker and the seed.

### E2E-02 Eight-player smoke

- 8 contexts, start, one full round.
- Assert: 8 plaques, correct counts, no overlap at 1366×768, turn advances correctly.

### E2E-03 Reconnect

- Player 2 closes the context mid-game.
- Reopen with the same storage state; assert snapshot, remaining timer, bot reclaim.
- Assert no other player saw their hand.

### E2E-04 Timeout

- Use the test clock / a 5 s table setting.
- Do nothing; assert auto-action and `AUTO_ACTION` copy.

### E2E-05 Reduced motion and keyboard

- `reducedMotion: 'reduce'`; play a turn with keyboard only.
- Assert focus order, visible focus, no flight animations, prompt text correct.

### E2E-06 Mobile portrait

- 360×640 device; assert hand and prompt visible, no horizontal scroll, touch targets ≥ 44 px.

### E2E-07 Leave and kick

- Guest leaves mid-game; assert forfeit, Joker transfer if held, seat ghosted.
- Host kicks a disconnected seat after grace.

### E2E-08 Rematch

- Finish a game; host rematches; assert new seed, same seats, lobby state.

Flaky policy: retries = 1 in CI, 0 locally. A flaky test is quarantined with an issue the same day;
it is not ignored.

## 9. Accessibility tests

Automated:

- `axe-core` on landing, lobby, table, results, settings, dialogs — zero serious/critical.
- Colour-contrast assertions on tokens and card faces.
- Focus trap in dialogs; focus restored on close.
- All interactive elements reachable by keyboard; no `div` with `onClick`.
- Live-region announcements: spy on the region text during a scripted game.
- `prefers-reduced-motion` and 200% zoom screenshots.

Manual each milestone:

- Screen reader pass (NVDA on Windows, VoiceOver on macOS/iOS).
- Keyboard-only full game.
- Colour-blind simulation (deuteranopia, protanopia, tritanopia).
- Switch/gamepad if available.
- 200% zoom at 1280×720 and 360×640.

## 10. Performance tests

| Test | Method | Budget |
|---|---|---|
| Bundle size | build + `rollup-plugin-visualizer` | JS ≤ 180 KB gzip |
| CSS size | build output | ≤ 40 KB gzip |
| LCP/INP/CLS | Lighthouse CI on preview | LCP < 2.0 s, INP < 200 ms, CLS < 0.1 |
| Deal frame time | Playwright trace, 8 players | p95 < 16.7 ms |
| Joker reveal | trace | no long task > 50 ms |
| Memory | 50 table open/close cycles | < 250 MB, no upward trend |
| Particles | runtime cap | ≤ 120 |
| Audio nodes | DevTools during reveal | ≤ 48 |
| Reconnect time | E2E timing | < 2 s to interactive |

Run the frame and memory tests on the target machine (8 GB RAM, integrated graphics), not a CI
runner with different characteristics. CI checks budgets; the dev machine checks feel.

## 11. Load and soak

Use k6 with the WS protocol against a staging deployment.

| Scenario | Load | Pass |
|---|---|---|
| Many tables | 20 tables × 4 players, 5 min | no errors, p95 action < 400 ms |
| Burst | 50 joins in 10 s | rate limits hold, no 500s |
| Long game | 1 table × 8 players, 45 min | no memory growth, alarms fire correctly |
| Idle hibernation | 5 tables idle 30 min, then act | wake < 500 ms, state intact |
| Duplicate flood | 100 same `requestId` | one mutation |
| Reconnect storm | 30 reconnects in 10 s | old sockets closed, no duplicate actors |

Watch DO duration, row reads/writes, and request counts against the free-tier budget in
[Deployment](../ops/deployment.md).

## 12. Security tests

- Redaction property test (P-08) as a release gate.
- Fuzz the action parser with random JSON and oversized payloads; no crash, no mutation.
- Forged `playerId`, `seat`, `version`, `requestId`: rejected.
- Origin/CSRF: cross-origin POST rejected; WS from wrong origin rejected.
- XSS payloads in display name and chat render as text; CSP blocks inline script.
- TURN secret absent from the built bundle (grep + test).
- Cookie flags: `HttpOnly`, `Secure`, `SameSite`, `__Host-` prefix.
- WS ticket expired/replayed: rejected.
- Dependency audit: no high/critical at release.

## 13. Fairness verification tests

- Replay every completed game in CI nightly: seed + log ⇒ published hash.
- Tamper a log (change one action): hash mismatch.
- Tamper the seed: commit mismatch.
- Cross-runtime: replay in Node and in a Worker; hashes equal.
- Publish a small fixture transcript in the repo for external verification.

## 14. Test data and fixtures

- `fixtures/seeds.json`: 20 seeds with expected first deals and winner for regression.
- `fixtures/games/`: short action logs covering each edge case `E-01…E-24`.
- `fixtures/redaction/`: state + expected per-viewer frames.
- A dev-only seed override (`?seed=…`) compiled behind an env flag; it must not exist in
  production. A CI test asserts the flag is absent from the production bundle.

## 15. CI pipeline

```
PR:
  lint → typecheck → unit + property (fast) → build → bundle size
      → integration (DO) → E2E (3-player, a11y) → redaction gate → docs check

main:
  same, plus deploy preview, Lighthouse, visual diff

nightly:
  shuffle statistics → 10k random games → replay all fixtures
      → cross-runtime hash → load smoke (staging)

release:
  full E2E at 8 players → security checklist → manual a11y → voice matrix
```

Gates: a redaction failure, a determinism failure, or a broken invariant blocks merge regardless of
other results.

## 16. Definition of done per rule

A rule is done when:

1. The spec states it, including edge cases.
2. A unit test exercises the happy path.
3. A property or invariant test covers the general case.
4. An integration test proves the server enforces it.
5. The UI communicates the outcome.
6. The docs link the rule to its test name.

## 17. Known coverage gaps

- Voice quality and echo are manual; automated fake media proves plumbing, not experience.
- Social cheating (collusion, screen share) is untestable by design.
- Real network conditions (packet loss, 3G) are approximated; do a small field test before launch.
- Safari/iOS WebSocket and WebRTC quirks need a real-device pass each milestone.
- Balance is not a test; use the bot simulation and playtests, not assertions.

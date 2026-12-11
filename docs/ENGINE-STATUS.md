# Engine Status — Phase 3 (Rules Engine) and v2 redesign

**Status:** v1 (Phase 3) complete and verified. The v2 ruleset core is in progress behind an isolated
namespace: Batch 1 complete, Batch 2 partially complete. Engine suite 86/86 green; server suite 19/19
green; engine typecheck green. Server typecheck retains a
pre-existing missing `@cloudflare/workers-types` baseline failure.
**Update 2026-12-08:** Batch 1.5 (v2 redaction) is complete; engine suite is 106/106 and server
typecheck now passes. The historical status text above is retained.
**Update 2026-12-12:** the v2 ruleset is complete through the full game loop and is wired into the
server and web client (`v2engine`, `v2room`, `v2gateway`). Engine suite 158/158, server suite 31/31,
all three package typechecks green. Random Events (D-3/D-10), rematch (R-1…R-6) and D-8/D-9 closure
remain unimplemented by design; see `docs/design/v2-remaining-decision-register.md`.
**Version:** 0.1 · **Updated:** 2026-12-07

## Scope

The headless, deterministic rules engine for Joker's Table lives in `packages/engine` and imports
nothing from the React app. It owns card rules, deck, Joker custody, turn lifecycle, elimination,
victory, restart, events, validation, and redaction. The UI owns presentation only. The server
(`apps/server`) drives this engine as the single authority.

## Implemented modules

| Module | Responsibility |
|---|---|
| `src/cards.ts` | 53-card catalogue (52 standard + Joker), ASCII IDs, rank-only matching |
| `src/rng.ts` | CSPRNG seed generation, HMAC-SHA256 counter stream, unbiased `nextInt` with rejection sampling, Fisher-Yates shuffle, seed commit |
| `src/deal.ts` | 8-slot seat ring, round-robin deal from the clockwise-next dealer, 5 cards each, Joker seeding with swap-and-reshuffle |
| `src/types.ts` | State, actions, phases, events, errors, redacted view contracts |
| `src/invariants.ts` | Server-bug assertions (card conservation, Joker custody, pending legality, victory) |
| `src/engine.ts` | `createGame`, `reduce`, `restartGame`, turn resolution, victory/coda, forfeit, events |
| `src/redact.ts` | Private/public redaction for a client view and event stream |
| `src/index.ts` | Public engine API |

### v2 ruleset core (in progress)

| Module | Responsibility |
|---|---|
| `src/v2/v2types.ts` | Namespace-isolated v2 state, action, event, phase and error contracts |
| `src/v2/v2state.ts` | State factory surface (`createV2Game`) |
| `src/v2/v2engine.ts` | Deterministic v2 reducer, core phases, ability and claim/challenge mechanics, victory/Showdown entry |
| `src/v2/v2invariants.ts` | v2 server-bug invariant checks |
| `src/v2/v2redact.ts` | Pure viewer-specific state/event redaction with fail-closed defaults for unresolved visibility |
| `src/v2/index.ts` | v2 public entry surface (not re-exported from the v1 `src/index.ts`) |

### v2 completion status

- **Batch 1 — foundation:** complete. Types, state factory, deterministic reducer, core phases,
  invariants and eight foundation tests.
- **Batch 2 — abilities:** complete for the current scope. Ace, King, Queen and Jack implemented with
  Resolve costs and five ability tests; `enterShowdown()` clears `state.pending`.
- **Batch 2 — claims and challenges:** complete. Pre-draw `KEEP` / `DISCARD` / `DISCARD_TARGET` claims
  (1 Influence, max one per turn), paid challenges (1 Influence, one per claimant per claim per turn),
  judgment at resolution completion using the final action, Resolve/Influence caps and floors, and
  voiding on game end or claimant elimination; thirteen tests.
- **Batch 1.5 — redaction (2026-12-08):** complete. `redactV2State` / `redactV2Events` provide pure,
  viewer-specific state projections and per-type event payload allowlists; unresolved visibility
  (D-2, D-4, D-6, N-7, D-10) is fail-closed. Twenty tests in `v2-redaction.test.ts`; engine suite
  106/106. Server and web sources are unchanged.
- **Server-side v2 redaction boundary (2026-12-08) — blocked, not implemented.** The server is v1-only:
  `apps/server/src/{gateway,room,protocol}.ts` import v1 `redactState` / `redactEvents` and store a v1
  `GameState`. `@jokers-table/engine` exposes only its v1 root export, so `redactV2State` /
  `redactV2Events` are unreachable from the server package. There is no v2 room, session, protocol or
  delivery path; creating one would be a new networking architecture, which is out of scope. No server
  source was changed and no integration was attempted.
- **Verification:** engine 86/86, server 19/19, engine typecheck green.
- **Updated 2026-12-08:** engine 106/106, server 19/19, engine typecheck green, server typecheck
  green, web typecheck green.
- **Known issue:** server typecheck fails on the missing `@cloudflare/workers-types` type library
  (pre-existing baseline; not introduced by v2).
- **Correction 2026-12-08:** the server typecheck failure above is not reproducible; the command
  exits 0. The historical note is retained.
- **Pending:** negotiation, random events, showdown resolution, remaining Batch 2 work and Batch 3
  verification.

## Resolved rulings (from `docs/specs/rules.md`)

- Joker seeding on by default (initial holder guaranteed).
- Joker draw forces a rule-8 discard **after** the victory check.
- Drawer chooses the hand-draw target; the card is drawn uniformly at random from that hand.
- Matching is mandatory; player chooses one match when several exist.
- No reshuffle of the discard pile.
- Zero cards eliminates, including last-card theft; Joker holder cannot reach zero.

## Verification commands

- Typecheck: `npm run typecheck`
- Unit tests: `npm test` (Vitest, `packages/engine`)
- Build: `npm run build`

## Exit criteria met for Phase 3

- Deck integrity, distribution, deal, shuffle determinism, pair detection/removal, discard choice,
  Joker transfer/theft, elimination, zero-card elimination, turn progression, winner detection,
  rematch, redaction, rejection immutability.
- Workspace typecheck and production build pass.

## Next phase

Complete the remaining v2 Batch 2 mechanics (negotiation, random events, showdown resolution),
then Batch 3 verification. Phase 4 — local table with bots (milestones M2) — remains not started and
will use this engine.

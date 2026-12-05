# Project Progress

**Status:** Phase 3 (rules engine) verified complete. Phase 1 shipped; Phase 2 began the engine;
Phase 3 finished it. **Phase 4 (local table with bots) has not started.**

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

## Phase 4 — Local table (not started)

**State:** not started. Next milestone (M2) consumes `@jokers-table/engine` for the local bot table.

## Exit criteria for Phase 3 (all met)

- Required engine tests green: deck integrity, distribution, pair detection, pair removal, discard
  selection, Joker transfer, player elimination, zero-card elimination, turn progression, winner
  detection.
- Workspace typecheck passes.
- Production build passes.
- No failing, skipped, or pending engine tests.

---

See [ENGINE-STATUS](ENGINE-STATUS.md) and [Testing](TESTING.md) for current details.

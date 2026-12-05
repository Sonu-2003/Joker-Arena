# Changelog

**Version:** 0.1.0 · **Updated:** 2026-12-06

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

## 0.1.0 — Phase 1 frontend shipped

- Premium React 19 + Vite 8 + TypeScript 7 frontend for Joker's Table; mock multiplayer only.

---

See [PROGRESS](PROGRESS.md) and [ENGINE-STATUS](ENGINE-STATUS.md).

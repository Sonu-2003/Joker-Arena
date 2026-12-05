# Engine Status — Phase 3 (Rules Engine)

**Status:** complete and verified — 60/60 engine unit tests green, workspace typecheck green, production build green.
**Version:** 0.1 · **Updated:** 2026-12-06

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

Phase 4 — local table with bots (milestones M2) — uses this engine and replaces the mock table state.

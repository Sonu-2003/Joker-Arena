# Joker's Table — Design & Architecture Docs

**Status:** design package for approval. No implementation code has been written.
**Version:** 0.1 · **Updated:** 2026-12-06

## Read in this order

| # | Document | What it answers |
|---|---|---|
| 1 | [GDD](GDD.md) | What the game is, who it is for, the pillars, the loop, the direction |
| 2 | [Rules & edge cases](specs/rules.md) | The canonical ruleset, house rulings, and every unresolved edge case |
| 3 | [Game state specification](specs/game-state.md) | Formal state model, phases, actions, events, invariants |
| 4 | [Card & deck model](specs/cards-and-deck.md) | 53-card composition, IDs, shuffle, deal, serialization |
| 5 | [Turn management](specs/turns.md) | Seat ring, turn phases, timers, auto-actions, reconnect |
| 6 | [Elimination & victory](specs/elimination-victory.md) | Elimination causes, Joker custody, victory checks |
| 7 | [Architecture](ARCHITECTURE.md) | System shape, tech choices, data flow, budgets |
| 8 | [Multiplayer](architecture/multiplayer.md) | Workers + Durable Objects, protocol, lifecycle, scaling |
| 9 | [Security & anti-cheat](architecture/security.md) | Threat model, trust boundaries, controls, limitations |
| 10 | [Voice](architecture/voice.md) | WebRTC mesh, signaling, PTT, TURN, moderation |
| 11 | [Folder structure](architecture/folder-structure.md) | Repository layout, dependency policy, build |
| 12 | [UI/UX wireframes](design/ui-ux.md) | Screens, table layout, responsive rules, accessibility |
| 13 | [Animation & sound](design/animation-audio.md) | Motion tokens, card choreography, audio buses, mix |
| 14 | [Testing](quality/testing.md) | Unit, property, integration, E2E, load, security |
| 15 | [Deployment](ops/deployment.md) | Free-first Cloudflare plan, limits, alternatives, guardrails |
| 16 | [Milestones](plan/milestones.md) | Build order, exit criteria, risks |

## Approval gates

The rules contain real gaps that must be settled before the engine is built. They are collected in
[Rules & edge cases](specs/rules.md#7-unresolved-edge-cases) and repeated as decisions to confirm in
the [GDD open questions](GDD.md#open-questions). The three that block implementation are:

1. **Joker seeding** — the official deal can leave the Joker in the central deck, which can make
   rule 14 impossible to satisfy. Recommendation: guarantee an initial holder.
2. **Joker draw resolution** — whether drawing the Joker still forces a rule-8 discard.
3. **Hand-draw targeting** — whether the drawer chooses the victim or the victim is random.

Everything else can ship with the recommended house rulings.

## Skill basis

This package was produced after inspecting the installed skills at `.agents/skills/` and reading:

- `router` — routing rules and ownership.
- `card-game` — zones, one-zone-per-card, seeded shuffle, invariant tests.
- `game-ui-ux` — screen stack, focus, safe areas, event-driven HUD, accessibility.
- `game-feel` — feedback tiers, easing, reduced motion, shake/flash limits.
- `audio-design` — buses, dB sliders, loudness, ducking, SFX variation.
- `performance-optimization` — budgets, measurement, pooling, GC discipline.
- `game-docs` — GDD structure, one-fact-one-home, decision log.

There is **no installed skill for React, TypeScript, Vite, browser WebRTC, or Cloudflare Durable
Objects**. Those sections use current vendor documentation and version checks, and that gap is
stated rather than hidden.

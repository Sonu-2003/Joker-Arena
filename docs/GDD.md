# Joker's Table — Game Design Document

**Version:** 0.1 · **Updated:** 2026-12-06 · [Systems](#systems-map) · [Decisions](#decisions) · [Change log](#change-log) · [Architecture](ARCHITECTURE.md)

## Summary

Joker's Table is a premium browser-based social elimination card game for 3–8 players. Everyone
starts with five cards from a shuffled 53-card deck. The Joker is the only card that cannot be
shed, and the only card that protects its holder from being eliminated. Players draw, match ranks,
and discard under pressure while the table watches every hand count. The last active player wins —
but only if they are holding the Joker.

The fantasy is a private, after-hours card salon: low light, lacquered wood, gold foil, burgundy
felt, and the feeling that everyone at the table is lying by omission. The game is social first.
The rules are small enough to teach in a minute; the read on who holds the Joker lasts all night.

## At a glance

| | |
|---|---|
| Genre and camera | Turn-based social elimination card game; fixed cinematic table view (2D DOM/CSS) |
| Audience | 18–35, social-strategy players; groups of 3–8 friends; casual-to-core |
| Platforms and input | Desktop and mobile browsers; mouse, touch, keyboard, gamepad |
| Session | 10–25 minutes per game; rematches from the same table |
| Engine | React 19 + TypeScript 7 + Vite 8; Cloudflare Workers + Durable Objects; WebRTC |
| Scope | Premium browser MVP, free-first, solo build over roughly 12 weeks |
| References | Old Maid / Russian Roulette social tension; Balatro tactility; private high-stakes poker salon |

## Pillars

1. **The Joker is the only safe card.** Every rule pushes toward holding it and every hand draw
   threatens to take it. Losing the Joker is death; having it is temporary invincibility.
2. **Hidden hands, public consequences.** You see only your own cards. Hand counts, draws,
   discards, eliminations, and the Joker's transfer are public. The game is played in the gap.
3. **A salon, not a dashboard.** The interface is a place, not a control panel. Cards, light,
   sound, and seating carry state. No generic app chrome, no default component-library look.
4. **One minute to learn, a table to master.** Draw, match, discard. The depth is in timing,
   target choice, decoy cards, and reading the room.

## Core loop

```
read the table → draw → match or discard → watch what changes → next player
```

- **Seconds:** hover a card, read the hand counts, choose the deck or a victim, see the drawn card,
  choose a match or a discard. Every action produces a visible, audible consequence.
- **Minutes:** the deck thins, hands shrink, the Joker changes hands, players are eliminated, the
  table narrows to two. The last two turns are the emotional peak.
- **Session and between sessions:** one game is a complete story. Rematch keeps the seats and
  starts a new deal. No meta-progression, no currencies, no grind. The social memory is the
  progression.

## Systems map

| Feature | Status | Summary | Deep dive |
|---|---|---|---|
| Rules engine | designed | Pure, deterministic reducer over 53 cards; server-authoritative | [Game state](specs/game-state.md) |
| Card & deck model | designed | Standard 52 + one Joker; rank matching; seeded shuffle | [Cards & deck](specs/cards-and-deck.md) |
| Turn management | designed | Clockwise seat ring; draw → resolve → discard → check | [Turns](specs/turns.md) |
| Joker & elimination | designed | Theft eliminates the previous holder; zero cards eliminates anyone else | [Elimination & victory](specs/elimination-victory.md) |
| Table lifecycle | designed | Create, invite, ready, deal, play, results, rematch | [Multiplayer](architecture/multiplayer.md) |
| Multiplayer server | designed | One Durable Object per table; WebSocket hibernation; SQLite | [Multiplayer](architecture/multiplayer.md) |
| Anti-cheat & security | designed | Redacted views, server validation, commit-reveal, rate limits | [Security](architecture/security.md) |
| Voice comms | designed | WebRTC mesh with push-to-talk; optional TURN (beta) | [Voice](architecture/voice.md) |
| Table UI/UX | designed | Cinematic salon, seat ring, hand fan, action prompts | [UI/UX](design/ui-ux.md) |
| Motion & audio | designed | Card choreography, Joker reveal, adaptive ambience | [Animation & sound](design/animation-audio.md) |
| Quality | designed | Property tests, invariants, 8-client E2E, load, a11y | [Testing](quality/testing.md) |
| Deployment | designed | Cloudflare Pages + Workers/DO free tier, optional TURN | [Deployment](ops/deployment.md) |

## Rules at a glance

The canonical text, interpretations, and open questions live in [Rules & edge cases](specs/rules.md).
This is the short version for design discussion.

1. 3–8 players; shuffle 53 cards; deal 5 each round-robin; do not auto-remove pairs.
2. On your turn, draw from the central deck. Once it is empty, draw a random card from another
   active player's hand.
3. A normal drawn card that matches a rank in your hand must discard that pair. If several cards
   match, you choose which one.
4. If nothing matches, discard one non-Joker card of your choice, including the drawn card.
5. The Joker cannot be discarded voluntarily. If you draw it from another player, that player is
   eliminated and you become the holder.
6. Zero cards means elimination. The last active player wins only if they hold the Joker.
7. Turns go clockwise and skip eliminated players.

**The inversion that must be taught clearly:** shedding your last card does not win the game; it
removes you from it. The Joker is the only card that lets you survive having nothing else.

## Direction

### Tone and narrative

A private salon after midnight. The host is never seen. The other players are guests who know more
than they say. Copy is short, dry, and slightly theatrical: “The table is set.” “Draw.” “The Joker
changes hands.” “You are out.” No exclamation marks, no mascots, no jokes that undercut the tension.

### Art

- **Palette:** ink `#08070A`, charcoal `#141216`, smoke `#1E1B22`, burgundy `#4B1220`,
  oxblood `#6A1B2A`, gold `#C9A227`, champagne `#E8D7A8`, ivory `#F4EEE2`, ash `#9A8F9E`.
- **Materials:** lacquered wood, brushed gold, velvet, wax seals, foil-stamped card backs.
- **Light:** warm key light from the table centre, cool rim light, soft vignette, slow dust motes.
- **Cards:** ivory face, hairline gold border, elegant serif indices, custom suit pips. Back:
  burgundy art-deco lattice with a restrained mask motif. Joker: asymmetric line-art mask with a
  single gold tear, no clip-art.
- **Avatars:** deterministic “house sigils” — geometric crests with a monogram, generated from the
  player's seed. No photographs, no generic illustrated faces.
- **Forbidden:** purple SaaS gradients, glassmorphism, neon, rounded Material buttons, dashboard
  grids, emoji-heavy reactions, confetti storms.

### Audio

A low, warm ambient bed (drone, filtered noise, sparse cello/piano) at 60–70 BPM; tactile card and
wood sounds; a restrained gold shimmer for the Joker. No EDM, no stock “casino” loop. Music ducks
under voice. Full plan in [Animation & sound](design/animation-audio.md).

### Game feel

Slow, deliberate, weighty. Cards land with a soft tap; the Joker reveal is the only moment allowed
to take the screen. Feedback tiers follow `game-feel`: small for hover and UI, medium for draw and
discard, large for Joker theft, elimination, and victory. Reduced-motion mode is a first-class
setting, not an afterthought.

### Accessibility

- Text at least 18 px at 1080p on desktop, 26 px on TV/console-style viewing; scales to 200%.
- Text contrast ≥ 4.5:1; large text and key visuals ≥ 3:1.
- Colour is never the only signal: icons, labels, shapes, and text carry state.
- Full keyboard and gamepad navigation; focus visible; modals trap focus.
- Reduced motion, reduced flashing, and screen-reader announcements for turn, draw, discard,
  elimination, and victory.
- No flashing above three per second (WCAG 2.3.1).

### Localization

English first, but no hard-coded strings in components. Copy lives in typed dictionaries; layout
uses containers that size to content (German is roughly 30% longer). Card ranks use localised
labels; codes and table IDs stay Latin.

## Game-level acceptance

- A first-time player can complete a 3-player game without reading the full rules, using the
  in-context prompts.
- 3–8 players can play a complete game in one browser session with no server restart.
- A full 8-player game runs at 60 fps on the development machine's integrated graphics at 1080p.
- No player ever receives another player's hand in any server message, including reconnect and
  spectator paths.
- A disconnected player can reconnect within 90 seconds and resume with the correct hand and turn.
- The free-tier deployment supports at least 20 concurrent tables and 200 completed games/day
  without exceeding Cloudflare's free limits (see [Deployment](ops/deployment.md)).

## Milestones

Detailed exit criteria are in [Milestones](plan/milestones.md).

1. **M0 — Foundations:** repo, workspace, CI, design tokens, docs.
2. **M1 — Rules engine:** cards, shuffle, deal, reducer, invariants, replay.
3. **M2 — Local table:** hot-seat UI, hand fan, prompts, responsive layout.
4. **M3 — Multiplayer:** Workers + DO, auth, WebSocket, reconnect, timers.
5. **M4 — Premium polish:** Joker art, avatars, choreography, audio, accessibility.
6. **M5 — Voice beta:** WebRTC mesh, PTT, TURN, ducking.
7. **M6 — Hardening:** security, fuzz, load, soak, observability.
8. **M7 — Launch:** production deploy, invite beta, feedback loop.

## Decisions

| ID | Date | Decision | Alternatives considered | Why | Affects |
|---|---|---|---|---|---|
| D-001 | 2026-12-06 | React 19 + TypeScript 7 + Vite 8 | Svelte, Solid, vanilla | Team familiarity, ecosystem, typed protocol sharing | Web |
| D-002 | 2026-12-06 | Server-authoritative Durable Object per table | Supabase Realtime, PartyKit, Colyseus | Per-table isolation, hibernation, free tier, single writer | Multiplayer |
| D-003 | 2026-12-06 | One 53-card deck, rank-only matching | Suit matching, multiple decks | Matches the brief; simplest teachable rule | Rules |
| D-004 | 2026-12-06 | DOM/CSS cards, no WebGL | PixiJS, canvas, three.js | 53 cards max; crisp typography; low GPU cost | UI |
| D-005 | 2026-12-06 | `motion` (Framer Motion) used narrowly | CSS/WAAPI only; GSAP | Layout/exit animations for overlays; cards use custom FLIP | UI |
| D-006 | 2026-12-06 | Web Audio custom engine | Howler.js, Tone.js | Bus control, procedural SFX, ducking, no dependency | Audio |
| D-007 | 2026-12-06 | WebRTC full mesh with push-to-talk | LiveKit SFU, no voice | Free, 8-player viable when only one speaks | Voice |
| D-008 | 2026-12-06 | Commit-reveal shuffle | Trust the server | Cheap, verifiable, no paid service | Security |
| D-009 | 2026-12-06 | No accounts for MVP; signed guest session | OAuth-only, email/password | Lowest friction, no PII, no auth vendor | Security |
| D-010 | 2026-12-06 | Joker seeding house rule *(pending approval)* | Literal deal; coda rule | Prevents rule-14 deadlock and zero-winner games | Rules |

## Open questions

### Blocking (must answer before the engine is built)

1. **Joker seeding.** The literal deal can leave the Joker in the central deck. If the last two
   active players eliminate each other, or the last player never draws the Joker, rule 14 has no
   legal outcome. **Recommended:** after the deal, if the Joker is in the deck, swap it with a
   uniformly random card from a uniformly random hand and reshuffle the deck. Keeps 5-card hands
   and 53 cards. See [E-01](specs/rules.md#e-01-the-joker-can-start-in-the-central-deck).
2. **Joker draw and the rule-8 discard.** Does drawing the Joker still force you to discard a
   non-Joker? **Recommended:** yes, after resolving the theft/transfer and checking victory. It
   preserves the card economy and the “Joker costs you decoys” tension. See
   [E-03](specs/rules.md#e-03-does-drawing-the-joker-force-a-discard).
3. **Hand-draw targeting.** Does the drawer choose the victim, or is the victim random?
   **Recommended:** the drawer chooses an active opponent, then the card is uniformly random.
   Agency makes the turn interesting; randomness protects hidden information. See
   [E-04](specs/rules.md#e-04-who-chooses-the-hand-draw-target).

### House rulings to confirm (non-blocking)

4. First player is chosen at random; deal is round-robin clockwise from the dealer.
5. Turn timer is 45 seconds; timeout auto-plays a documented action.
6. Disconnect grace is 90 seconds, then a simple bot plays until reconnect.
7. A player who forfeits while holding the Joker transfers it to the next active player.
8. Eliminated players' remaining cards are discarded face-up.
9. Eliminated players and spectators see public state only; they do not see live hands.
10. No reshuffle of the discard pile when the deck empties.

### Risks

- **Balance at 3 players.** The deck has 38 cards at 3 players, so hand-draws may start late and
  games may run long. Find out with the bot simulation in M1; tune presentation, not rules.
- **Voice mesh at 8 players.** 28 peer connections is the ceiling. If `getStats()` shows CPU or
  packet loss problems, cap voice at 4–6 or move to an SFU. Find out in M5.
- **Free-tier duration.** Durable Object duration is the tightest limit, not requests. Measure
  per-table wall time and keep hibernation working; see [Deployment](ops/deployment.md).
- **Social cheating.** Voice collusion and screen sharing cannot be prevented. Provide a
  tournament mode with voice off and delayed spectating if competitive play is requested.

## Change log

**0.1 (2026-12-06):** first draft. Rules interpreted, edge cases catalogued, architecture chosen,
free-first deployment budgeted.

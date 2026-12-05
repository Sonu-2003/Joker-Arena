# UI/UX Wireframes & Interaction Spec

**Version:** 0.1 · **Updated:** 2026-12-06
**Read with:** [GDD](../GDD.md) · [Animation & sound](animation-audio.md) · [Game UI rules](../../.agents/skills/game-ui-ux/SKILL.md)

## 1. Design intent

The interface is a **room**, not a dashboard. The table is always the stage; menus appear as
objects on or above it (a leather folio, a brass plaque, a wax-sealed card). Chrome is dark and
quiet so the ivory cards and the Joker carry the eye.

Three rules drive every screen:

1. **The table is always visible or one deliberate action away.** No full-page wizards.
2. **State is shown, not told.** Hand counts sit on seats; the deck shows its count; the turn is a
   pool of light. Text labels back up the visual state.
3. **One primary action at a time.** The active player sees exactly one prompted choice; everyone
   else sees “Mara is choosing.”

## 2. Information architecture

```
Landing
 ├─ Create table ──► Lobby (host)
 ├─ Join with code ──► Lobby (guest)
 └─ How to play (dialog)
Lobby ──► Table ──► Results ──► Lobby (rematch)
Table
 ├─ Rules drawer (overlay)
 ├─ Settings dialog
 ├─ Voice panel (popover)
 └─ Chat tray (collapsible)
```

No page reloads. Routes exist for direct links (`/t/CODE`), but the table is a single view.

## 3. Screen: Landing

**Feeling:** arriving at a private club. Nearly black, a single warm pool of light on an unmarked
card back, the title in a fine serif with a hairline gold rule.

```
┌────────────────────────────────────────────────────────────┐
│                                                      ⚙ ?  │
│                                                            │
│                    JOKER'S TABLE                           │
│              ───────  ♦  ───────                           │
│         A game of nerve, luck, and the card                │
│              everyone wants to hold.                       │
│                                                            │
│              ┌──────────────────────┐                      │
│              │   Create a table     │                      │
│              └──────────────────────┘                      │
│                                                            │
│         ┌───────────┐   ┌───────────┐                      │
│         │ Join code │   │ How to    │                      │
│         │ [______]  │   │ play      │                      │
│         └───────────┘   └───────────┘                      │
│                                                            │
│           3–8 players · 10–25 minutes · free               │
└────────────────────────────────────────────────────────────┘
```

- One H1, one primary button, secondary actions quieter.
- The card back is a subtle looping light animation (12 s cycle), paused for reduced motion.
- Name field appears in a small dialog when creating or joining, not on the landing itself.
- Footer: “Voice is peer-to-peer and opt-in.” and a privacy link.
- Keyboard: focus starts on Create; `?` opens How to play; `Enter` activates.

## 4. Screen: Lobby

**Feeling:** the table before the deal. Empty chairs, a dealer chip, a deck squared on the felt.

```
┌────────────────────────────────────────────────────────────┐
│  ← Leave          TABLE 7K3M9Q2A  [copy]        ⚙  ?  🔊   │
│                                                            │
│                    ┌──────────────┐                        │
│                    │   DEALER     │                        │
│                    │    ○         │                        │
│                    └──────────────┘                        │
│                                                            │
│        ┌────────┐                    ┌────────┐            │
│        │ Mara   │        TABLE       │ Cass   │            │
│        │ HOST ✓ │        ▓▓▓▓        │ ready  │            │
│        └────────┘                    └────────┘            │
│                                                            │
│                 ┌────────┐    ┌────────┐                   │
│                 │ Theo   │    │  +     │                   │
│                 │ waiting│    │ invite │                   │
│                 └────────┘    └────────┘                   │
│                                                            │
│   Settings: 3–8 players · 45s turns · voice [on/off]       │
│   ┌──────────────────────────────────────────────────┐     │
│   │        Deal the cards  (host, needs 3)           │     │
│   └──────────────────────────────────────────────────┘     │
└────────────────────────────────────────────────────────────┘
```

- Seats appear at their ring positions as players join, with the house sigil and a name plaque.
- The host's plaque carries a small gold key. Ready state is a filled/hollow wax dot, not color
  alone (“Ready” / “Waiting” text).
- Settings are a folio overlay, host-only: turn timer (30/45/60/90), voice allowed, private PIN.
- The deal button is disabled with a reason (“Needs 3 players”), never silently inert.
- Invite: copy code, copy link, native share where available.
- Kick: host opens a seat context menu; confirmation names the player.
- Chat is a quiet tray at the bottom; emote stickers are a fixed set.

## 5. Screen: Table

### 5.1 Geometry

The table is an ellipse in the centre of the viewport. Seats are placed on the ellipse. Hand fan
is anchored to the viewport bottom, not the ellipse, so it stays reachable on every screen size.

```
┌──────────────────────────────────────────────────────────────┐
│ ◂ Table  7K3M9Q2A      Turn 12 · Deck 9     ⚙ ? 🔊 1:24     │  top bar
│                                                              │
│              ┌────────┐            ┌────────┐                │
│              │ Cass   │            │ Theo   │                │  seats 1,2
│              │ 4 ▮▮▮▮ │            │ 2 ▮▮   │  (counts)      │
│              └────────┘            └────────┘                │
│   ┌────────┐        ╭──────────────────────╮      ┌────────┐ │
│   │ Mara   │        │                      │      │ Ines   │ │
│   │ 5 ▮▮▮▮▮│        │     ╭────────╮       │      │ 3 ▮▮▮ │ │  seats 0,3
│   └────────┘        │     │ DECK   │       │      └────────┘ │
│                     │     │  9     │       │                │
│   ┌────────┐        │     ╰────────╯       │      ┌────────┐ │
│   │ Ravi   │        │   DISCARD  7H 7H     │      │ Jun    │ │
│   │ 1 ▮    │        │   ▓ ▓ ▓ ▓ ▓ ▓ ▓      │      │ 4 ▮▮▮▮ │ │  seats 4,5
│   └────────┘        ╰──────────────────────╯      └────────┘ │
│                                                              │
│              ┌────────────────────────────────┐              │
│              │   Mara draws from the deck     │              │  prompt bar
│              └────────────────────────────────┘              │
│                                                              │
│      ╭────────────────────────────────────────────╮          │
│      │  [A♠] [7♣] [7♦] [2♥] [K♥] [★ JOKER]        │          │  hand fan
│      ╰────────────────────────────────────────────╯          │
└──────────────────────────────────────────────────────────────┘
```

- **Top bar:** table code (copy on click), turn number, deck count, timer, settings, rules, voice,
  chat.
- **Seat plaque:** sigil, name, hand count as pips + number, connection dot, voice activity ring,
  Joker aura for the holder (only visible to the holder during play; the table sees a neutral
  “safe” glow when someone is known to hold it via a public transfer).
- **Active seat:** a pool of warm light under the plaque, a slow breathing halo, and the timer arc.
- **DECK:** a squared stack with the count; it is the only clickable target in `AWAITING_DRAW`.
  Hover lifts the top card; click draws.
- **DISCARD:** a fanned, overlapping pile of recent cards, newest on the right. Hover spreads the
  last five; click opens the full discard log.
- **Prompt bar:** plain-language instruction plus the legal affordance. It is announced to screen
  readers and never blocks the table.
- **Hand fan:** the player's own cards, sorted by rank then suit, with the Joker pinned to the right
  and visually distinct. Cards overlap; hover/focus raises one. Hand count is never truncated
  (max 6).

### 5.2 Seating for 3–8

The ellipse is divided evenly, with the local player always at the bottom centre.

| Players | Layout |
|---|---|
| 3 | bottom (you), upper-left, upper-right |
| 4 | bottom, left, top, right |
| 5 | bottom, lower-left, upper-left, upper-right, lower-right |
| 6 | bottom, lower-left, upper-left, top, upper-right, lower-right |
| 7 | 6 layout + one at top-left/right split |
| 8 | bottom, lower-left, left, upper-left, top, upper-right, right, lower-right |

Positions are computed from seat index relative to the local seat, so the ring rotates for each
player. Plaques are anchored by a percentage position on the ellipse with a transform origin at
the table centre; they do not reflow the layout.

Seat plaque sizes step down at 6+ players (compact mode): hide the sigil caption, keep name,
count, and status. Never hide the count or the turn indicator.

### 5.3 Turn prompts by phase

| Phase | Prompt bar | Affordance |
|---|---|---|
| Not your turn | “Cass is choosing.” | Seats and deck inert; hand visible but not selectable |
| `AWAITING_DRAW` | “Draw from the deck.” | Deck pulses; click/tap or `Space` |
| `AWAITING_TARGET` | “Choose a hand to draw from.” | Opponent plaques lift and show a draw cursor; unavailable seats dim |
| `AWAITING_MATCH` | “You drew 7♥. Match it.” | Drawn card floats above the fan; legal cards glow; click one |
| `AWAITING_DISCARD` | “No match. Discard one card.” | Legal cards lift; Joker is locked with a small “cannot discard” note |
| `GAME_OVER` | “Mara wins.” | Hand revealed; result overlay |

The drawn card is shown face-up to the drawer in a dedicated slot between the deck and the fan, so
the player never has to hunt for it.

### 5.4 Selection and confirmation

- Single click selects; a second click (or the primary button) confirms. On touch, tap selects and
  a bottom sheet confirms, to avoid accidental discards.
- The Joker is never selectable for discard; attempting shows a short, non-punitive explanation.
- Illegal targets are visibly dimmed *and* disabled, with an accessible reason.
- No drag-and-drop required for core play. DnD may be added as an enhancement, with a click
  fallback.

### 5.5 Timer

- An arc around the active plaque plus a numeric countdown in the top bar.
- Turns amber at 10 s, oxblood at 5 s, with a single soft tick per second under the last five (not
  a siren).
- The auto-action is described in the prompt at ≤ 10 s: “Timeout draws from the deck.”
- Timer pauses visually for the 3 s presentation grace; server deadline is unchanged.

## 6. Screen: Results

```
┌──────────────────────────────────────────────────────────────┐
│                                                              │
│                     MARA WINS                                │
│                 ───────  ★  ───────                          │
│            The last hand at the table.                       │
│                                                              │
│      ┌──────────┐  ┌──────────┐  ┌──────────┐                │
│      │  Mara    │  │  Cass    │  │  Theo    │                │
│      │  ★ JOKER │  │ out      │  │ out      │                │
│      │  2 cards │  │ 0 cards  │  │ 0 cards  │                │
│      └──────────┘  └──────────┘  └──────────┘                │
│                                                              │
│   Fair deal: commit 3f9a…  [verify]    Seed revealed  [copy] │
│                                                              │
│   ┌────────────────────┐   ┌────────────────────┐            │
│   │  Rematch (host)    │   │  Leave table       │            │
│   └────────────────────┘   └────────────────────┘            │
└──────────────────────────────────────────────────────────────┘
```

- Reveal sequence: last discard settles → Joker lifts and turns face-up → winner plaque brightens
  → all hands fan face-up → title. Total ≤ 3.5 s, skippable.
- Shows the seed commitment, the revealed seed, and a “Verify” link to a static replay page.
- Draw result shows the table, not a winner; copy says “No one left holding the Joker.”
- Rematch keeps seats; non-hosts see “Waiting for the host.”
- A “Play again with new players” path returns to the lobby and frees seats.

## 7. Screen: Settings

Native `<dialog>`, centred, 480 px max, sections:

- **Audio:** master, music, SFX, voice sliders in dB steps; mute; “test sound”.
- **Motion:** full / reduced / none; screen shake; particles.
- **Display:** text size (100/125/150/200%), high contrast, colour-blind-safe suits.
- **Voice:** input device, output device, PTT mode, relay-only, mic test.
- **Privacy:** what is stored; clear local data.
- **Accessibility:** screen-reader announcements, keyboard help.

Settings persist locally and apply live. Every slider has a numeric value and keyboard control.

## 8. Dialogs and overlays

| Overlay | Trigger | Behaviour |
|---|---|---|
| How to play | `?`, first visit | 3 panels, one screen each; “Deal me in” closes |
| Rules drawer | top bar | Side sheet on desktop, full screen on mobile |
| Match choice | multiple matches | Small sheet above the fan; drawn card fixed |
| Discard confirm | touch only | Bottom sheet with card preview |
| Kicked/left | server event | Modal with reason, return to landing |
| Reconnect | socket drop | Non-blocking banner + overlay after 5 s |
| Table expired | alarm | Modal, return to landing |
| Voice consent | Enable voice | Disclosure + Enable / Relay only / Not now |

All dialogs use the native element, trap focus, restore focus on close, and close on `Esc` unless
the action is irreversible.

## 9. Responsive rules

| Breakpoint | Layout |
|---|---|
| ≥ 1280 px | Full ellipse, 8 seats, side rules drawer |
| 900–1279 px | Full ellipse, compact plaques, hand fan 6 cards |
| 600–899 px (landscape phone/tablet) | Ellipse compressed; top/bottom seats near edges; hand fan scrolls horizontally |
| < 600 px (portrait phone) | Table becomes a vertical arc; opponents in a scrollable carousel at the top; hand fan pinned bottom; prompt bar above the fan |

- Safe areas respected with `env(safe-area-inset-*)`.
- Touch targets ≥ 44 × 44 px; card hit areas extend beyond the visible card.
- The hand fan never covers the discard or the prompt.
- Landscape is recommended for 6–8 players; portrait works but condenses to a carousel.
- No horizontal page scroll at any width.

## 10. Accessibility

- **Focus order:** top bar → active prompt → deck/discard → seats clockwise from you → hand fan →
  chat/voice. Arrow keys move within the seat ring and the fan; `Enter`/`Space` activates.
- **Gamepad:** left stick moves focus, A activates, B cancels, shoulder buttons cycle hand cards,
  Start opens settings.
- **Screen reader:** live region announces turn changes, draws (“You drew the seven of hearts”),
  discards, eliminations, Joker transfers, and the winner. Opponent draws announce only source.
- **Contrast:** text ≥ 4.5:1; card rank/suit ≥ 4.5:1 on ivory; focus ring ≥ 3:1 against both felt
  and cards. Gold is decorative, never the only cue.
- **Colour independence:** suits carry shape and letter; ready/active/eliminated carry text and
  icon; the timer carries a number.
- **Motion:** reduced motion removes deal flights, shake, and particles; retains opacity fades
  ≤ 120 ms. No flashing > 3 Hz.
- **Zoom:** 200% text with no clipping; the layout reflows rather than scaling the table into
  uselessness.
- **Audio:** all critical game information also appears as text; no audio-only cues.

## 11. Copy voice

Short, dry, slightly theatrical. Examples:

- “The table is set.”
- “Draw.”
- “Choose a hand.”
- “The Joker changes hands.”
- “Cass is out.”
- “No one left holding the Joker.”
- “Mara takes the table.”

Avoid: “Oops!”, “Uh oh”, “Awesome!”, exclamation marks, emoji in system copy, gambling language
(“bet”, “pot”, “cash out”).

## 12. Component inventory

| Component | Notes |
|---|---|
| `SeatPlaque` | sigil, name, count, status, timer arc, voice ring |
| `HandFan` | 1–6 cards, keyboard navigation, pinned Joker |
| `PlayingCard` | face/back, rank + pip, selected/locked/dim states |
| `JokerCard` | bespoke art, aura, reveal animation |
| `DeckStack` | count, hover lift, draw affordance |
| `DiscardPile` | overlap, spread on hover, log link |
| `TurnPrompt` | phase copy + primary action + timer note |
| `Sigil` | deterministic SVG from avatar seed |
| `WaxButton` | primary/secondary/quiet, focus ring, loading |
| `Folio` | settings/rules overlay |
| `Toast` | reconnect, copy, errors; polite live region |
| `VoicePanel` | roster, PTT, meters, per-peer volume |
| `ChatTray` | messages, emote set, rate-limit notice |

## 13. Wireframe acceptance

- Every screen is usable with keyboard only, at 200% zoom, and with reduced motion.
- The active player can always identify the one legal action without reading the rules.
- A spectator can follow the game from public state alone (counts, discard, turns, eliminations).
- No overlay is required to understand the current turn.
- At 8 players on a 1366 × 768 laptop, no plaque overlaps another and no card is cut off.
- At 360 × 640 portrait, the hand and prompt are both reachable without scrolling the page.

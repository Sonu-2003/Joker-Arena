# Animation & Sound Plan

**Version:** 0.1 · **Updated:** 2026-12-06
**Read with:** [UI/UX](ui-ux.md) · [Audio design skill](../../.agents/skills/audio-design/SKILL.md) · [Game feel skill](../../.agents/skills/game-feel/SKILL.md)

## 1. Feel targets

- **Weight, not speed.** Cards have mass. A draw is a deliberate reach, not a snap.
- **One loud moment at a time.** The Joker reveal is the only event allowed to take the screen.
- **Silence is a tool.** The room tone drops for a beat before a Joker turn.
- **Never punish the impatient.** Every animation is skippable by acting; the logical state is
  already committed.

Frame budget: 60 fps at 1080p on integrated graphics. Animate only `transform` and `opacity` on the
compositor. No animated `filter: blur()` over large areas, no per-frame layout reads, no WebGL.

## 2. Motion tokens

| Token | Duration | Easing | Use |
|---|---|---|---|
| `instant` | 80 ms | linear | press feedback, focus ring |
| `quick` | 140 ms | `cubic-bezier(.2,.8,.2,1)` | hover, selection lift |
| `base` | 220 ms | `cubic-bezier(.2,.8,.2,1)` | card move, prompt swap |
| `slow` | 360 ms | `cubic-bezier(.16,1,.3,1)` | seat transition, overlay |
| `heavy` | 520 ms | `cubic-bezier(.16,1,.3,1)` | elimination, Joker transfer |
| `reveal` | 900 ms | `cubic-bezier(.22,1,.36,1)` | Joker face-up, winner |
| `ambient` | 8–12 s | linear/ease-in-out | light drift, dust, breathing halo |

Distances: card lift 18 px, plaque lift 8 px, prompt slide 12 px. Never animate more than 24 px for
UI chrome.

### Reduced motion

| Full | Reduced |
|---|---|
| Card flight across table | 120 ms opacity crossfade in place |
| Seat plaque FLIP reposition | none; instant |
| Joker 3D flip + aura burst | fade to face-up + 1.04 scale |
| Screen shake | none |
| Particles | none |
| Ambient light drift | static gradient |

`prefers-reduced-motion` sets the default; the settings dialog overrides both ways. Motion never
carries information that text does not.

## 3. Card choreography

### Deal

```
for each of 5 rounds, clockwise from dealer:
  card leaves deck (back visible)
  arc over the table (bezier, 320 ms, 40 ms stagger per seat)
  lands with 2° settle rotation and a soft tap
```

- 3 players: ~1.9 s total. 8 players: ~2.8 s. Skippable with any input; skip collapses to all
  hands dealt with a 200 ms fade.
- The Joker is not visually special during the deal, even if dealt; that would leak it.

### Draw from deck

1. Deck top card lifts 6 px and tilts toward the drawer (140 ms).
2. It travels to the draw slot in front of the fan (280 ms, arc).
3. It flips face-up (180 ms), visible to the drawer only.
4. The table sees the deck count decrement and a small motion trail; no face is shown.

### Draw from a hand

1. The target plaque pulses a thin gold ring; the target's count decrements with a single pip
   falling away.
2. A card back travels from the target to the drawer's draw slot (360 ms).
3. It flips face-up to the drawer.
4. Everyone else sees the back and the counts only.

### Match

1. Drawn card and chosen card slide together (180 ms) and align edges.
2. They rotate as a pair and drop onto the discard (240 ms), landing with a leathery tap.
3. The hand closes the gap with a FLIP (220 ms).
4. A brief, small light bloom on the discard; no confetti.

### Discard

1. Selected card lifts and rotates slightly (120 ms).
2. It slides to the discard and settles (260 ms).
3. If it was the drawn card, it moves from the draw slot directly.
4. Hand reflows with FLIP.

### Joker transfer (the centrepiece)

1. **Time stop.** Room tone ducks −12 dB over 300 ms; ambient particles slow; other animations
   finish quickly.
2. The Joker leaves the previous holder's hand and lifts to table centre (520 ms, `heavy`).
3. It rotates face-up in 3D (Y-axis, 900 ms, `reveal`) with a restrained gold rim light.
4. The previous holder's plaque desaturates and dims; their remaining cards fan out and fall to the
   discard (staggered 60 ms).
5. The Joker travels to the new holder and settles into their fan (520 ms).
6. A single low string note and a soft gold shimmer; the room tone returns.
7. If this ends the game, the victory sequence takes over from step 3.

Total ~3.2 s, skippable after step 3. No screen shake, no flash, no particle burst — the restraint is
the drama.

### Elimination (non-Joker)

- Plaque dims to 40%, name gets a hairline strike, status becomes “Out” in text.
- Remaining cards fan and fall to the discard, face-up, staggered 50 ms.
- A low, dry wood tap per card, thinning out.
- No red flash. No “game over” stinger per player.

### Victory

1. All motion settles.
2. The winner's plaque brightens (400 ms); a warm pool of light widens under it.
3. The Joker lifts from the winner's hand and floats face-up above the table (900 ms).
4. Remaining hands fan face-up in a wave from the winner outward (60 ms stagger).
5. Title fades in with a hairline gold rule (360 ms).
6. A resolved minor chord, then silence.

### Turn handoff

- The pool of light travels along the ellipse from the old seat to the new one (320 ms).
- The new plaque's timer arc draws from 0 to full (220 ms) as the countdown starts.
- No banner, no sound sting; a soft tick on arrival only if the user enabled UI sounds.

## 4. Ambient layer

- A slow radial gradient behind the table, drifting ±3% over 12 s. CSS only.
- Dust motes: one canvas, ≤ 120 particles, 30 fps cap, paused when the tab is hidden.
- Candle-like warmth flicker on the table edge: a CSS opacity/transform loop at 0.02 amplitude.
- No animated grain overlay; grain is a static tile.
- All ambient motion stops in reduced-motion and when the tab is hidden.

## 5. Screen shake and feedback tiers

Following `game-feel`, use trauma-based shake with a hard cap.

| Event | Tier | Feedback |
|---|---|---|
| Hover/focus | small | 2–4 px lift, 80–140 ms |
| Select card | small | 18 px lift, shadow grows |
| Draw | medium | card arc, soft tap, deck recoil 2 px |
| Discard | medium | card slide, tap, small bloom |
| Match | medium | pair snap, double tap |
| Joker transfer | large | time-stop, 3D flip, duck, shake trauma 0.25 for 180 ms |
| Elimination | large | plaque dim, card fall cascade |
| Victory | large | light pool, reveal, chord |
| Error/rejection | small | prompt shake 4 px, no sound or a dry click |

Shake: `trauma` decays at 1.6/s; offset = `maxOffset * trauma²`; max offset 8 px; rotation ≤ 0.3°.
Never shake the hand fan or the prompt. Disabled in reduced motion.

## 6. Audio architecture

### Buses

```
                     ┌────────────┐
  music sources ────►│ music bus  │──┐
  ambience ─────────►│ amb bus    │──┤
  sfx one-shots ────►│ sfx bus    │──┼──► master gain ──► compressor ──► destination
  UI ticks ─────────►│ ui bus     │──┤
  voice (remote) ───►│ voice bus  │──┘
                     └────────────┘
```

- **music** — 0.35 default, ducks to 0.12 under speech.
- **amb** — 0.25, ducks to 0.10 under speech.
- **sfx** — 0.6, ducks to 0.4 under speech.
- **ui** — 0.35, never ducks.
- **voice** — 0.9, never ducked; feeds the analyser that triggers ducking.
- Master compressor: threshold −18 dB, ratio 4:1, attack 10 ms, release 250 ms, to catch stacked
  SFX without pumping.
- Sliders in dB (−60 to 0), not linear percentages, per `audio-design`.

### Loudness targets

| Source | Target |
|---|---|
| Music bed | −24 LUFS integrated, true peak ≤ −6 dBTP |
| Ambience | −30 LUFS |
| SFX one-shots | −18 LUFS short-term, peak ≤ −3 dBTP |
| UI ticks | −26 LUFS |
| Voice | governed by WebRTC AGC; receiver gain unity |

Normalise assets offline with a loudness tool; do not rely on runtime gain to fix a hot file.

### Ducking

- Voice analyser RMS above threshold for 120 ms → target duck.
- Ramp down 250 ms, hold while speech continues, release 600 ms with a 150 ms hysteresis.
- Music −9 dB, ambience −12 dB, SFX −3.5 dB.
- Ducking is per-received-speaker aggregate, not per-peer, to avoid pumping.
- If voice is disabled, no analyser runs and no ducking occurs.

## 7. Sound design

### Palette

Warm, close, analog. Recorded foley where possible; synthesized tones for UI and the Joker.

| Event | Sound | Notes |
|---|---|---|
| Card deal | soft card-on-felt tick | 3 variations, round-robin, ±5% pitch |
| Draw | card slide + light snap | 3 variations |
| Match | double tap, tighter | pair identity |
| Discard | single tap + low wood body | weight |
| Deck empty | dry knock | once, informational |
| Turn start | single low tick (optional) | off by default |
| Timer ≤ 10 s | soft clock tick | 1/s, no alarm |
| Timeout | dry click + paper slide | automatic action |
| Joker transfer | low string swell + gold shimmer | 2.8 s, the signature sound |
| Elimination | wood block + airy fall | no thud |
| Victory | minor-to-major chord, cello + piano | 4 s tail |
| Rejection | single dry click | never harsh |
| UI hover | none | silence is premium |
| UI press | muted tick | only if UI sounds enabled |

### Music

- One ambient cue, 90–120 s loop, seamless; sparse cello, felt piano, low drone, filtered noise.
- Stems: drone, harmony, texture. Layer by tension: more players eliminated → harmony thins,
  drone rises slightly.
- A short “last two” cue (8 bars) that plays once when two active players remain.
- No percussion. No melody that competes with speech.
- Duck the whole bed under voice and under the Joker reveal.

### Generation and licensing

- Music and stingers: composed/rendered locally with free tools (e.g. a DAW or a small synth
  script). No paid sample packs.
- Foley: recorded or sourced from CC0 libraries; record provenance in `docs/ASSETS.md` with source
  URL, license, and date.
- UI tones: synthesized with Web Audio oscillators and envelopes; no files.
- All audio compressed to Opus or AAC at 96–128 kbps for music, 64 kbps mono for SFX; total audio
  budget ≤ 4 MB for the initial load, with the last-two cue lazy-loaded.

## 8. Audio engine rules

- Create the `AudioContext` on the first user gesture; resume before first sound.
- Unlock and preload only the initial set; lazy-load the rest.
- Pool one-shots; cap concurrent SFX at 8; drop the oldest.
- Randomize pitch ±5% and pick from variants to avoid repetition (no machine-gun ticks).
- Stop and suspend on `visibilitychange`; resume on return with a 200 ms fade.
- Master mute sets gain to 0 but keeps the graph alive; do not recreate nodes on unmute.
- Persist sliders and mute locally.
- Never autoplay music with sound on before a gesture; show “Tap to enable sound” if the context
  is suspended.

## 9. Synchronisation

- Game sounds are triggered by **server events**, not by local intent, so all clients hear the
  outcome, not the guess.
- Local UI sounds (select, hover) are immediate and client-only.
- The visual animation leads the sound by 0–40 ms for impact; for card taps, sound lands on contact.
- Multiple rapid events queue: each event gets its sound, but a burst collapses to one variant to
  avoid noise (e.g. three eliminations in one action).
- The turn timer tick is client-side and stops on phase change.

## 10. Accessibility

- Every sound has a visual counterpart; no information is audio-only.
- Subtitles/captions are not needed for SFX (they are decorative), but a “sound cues” text log is
  available in settings for players who want it.
- Respect `prefers-reduced-motion` for visuals and offer “reduce audio intensity” (lowers SFX and
  disables ambience) separately.
- No startling sounds above the loudness targets; no sudden full-scale transients.
- Voice chat has per-peer volume and mute; music ducking is automatic but can be disabled.

## 11. Performance budgets

| Item | Budget |
|---|---|
| Concurrent audio nodes | ≤ 48 active |
| One-shot pool | 16 voices, 8 concurrent |
| Audio memory | ≤ 24 MB decoded |
| Audio thread CPU | < 3% on the dev machine |
| Canvas particles | ≤ 120, 30 fps cap |
| Animation frame time | p95 < 16.7 ms during deal and reveal |
| Layout thrash | zero forced reflows in animation loops |

Measure with a Chrome performance trace during a scripted 8-player deal and a Joker reveal. If the
reveal drops frames, simplify the aura before touching the card motion.

## 12. Test plan

| Test | Method |
|---|---|
| Motion tokens applied | visual regression at key frames |
| Reduced motion | Playwright with `reducedMotion: 'reduce'`; no flights/particles |
| Sound triggers | unit test event → cue map; fake AudioContext |
| Ducking | synthetic speech analyser; assert gain ramp targets |
| Pool cap | fire 50 events; assert ≤ 8 voices |
| Tab hidden | assert suspend/stop and no timers running |
| Loudness | offline measurement of rendered stems |
| Frame budget | trace assertions on a scripted sequence |
| No autoplay | fresh load makes no sound until gesture |

## 13. Open questions

- Does the ambient loop need a second cue for longer games (> 20 min)? Decide after playtests.
- Is the 3.2 s Joker sequence too long for repeat play? Add a “quick reveal” preference if so.
- Should the last-two cue be per-game or per-table streak? Default per-game.
- Mobile speaker quality makes low drones inaudible; test on a phone and consider a mid-range
  layer.

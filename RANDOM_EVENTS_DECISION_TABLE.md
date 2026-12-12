# JOKER'S TABLE V2 — Random Events Decision Table

**Status:** Phase 2 — Decision review before implementation  
**Repository:** `redesign/gameplay-v2` (commit `4b879e1`)  
**Date:** Sun Dec 13 2026

---
## Legend

| Symbol | Meaning |
|---|---|
| ✅ **APPROVED** | Owner-approved; safe to implement |
| ⚠️ **PROPOSED** | Proposed but not approved; requires owner review |
| ❌ **CONTRADICTORY** | Conflicting sources; resolution required before implementation |
| 📝 **DEFERRED** | Deliberately postponed to later batch |
| 🚫 **BLOCKED** | Cannot implement without prior decision |

---
## A. Event Catalogue Decisions

### D-3 — Event Selection Mechanics
| Field | Status |
|---|---|
| **ID** | D-3 |
| **Status** | ❌ CONTRADICTORY |
| **Source conflict** | `v2.2 §2.7` claims "actual catalogue, curated" but lists only category names; `phase0-design-lock.md §3.2` marks **Pending** |
| **What exists** | Only the concept of a "seeded event deck" using the same deterministic RNG stream as the game; no catalogue entries, no trigger schedule, no frequency cap |
| **RNG stream** | The game uses a single `SeededRng` cursor (`state.rngCursor`) shared across deck shuffling, card draws, and any future event draws. Sharing point must be defined. |
| **Trigger condition** | Unspecified — "after each completed round (all active seats have taken a turn)" is proposed in §B1, but not approved |
| **Frequency cap** | Unspecified — "at most one event per round" is proposed in §B1, but not approved |
| **First event draw** | Proposed: "no event on the first round" (§B1); but "first round" definition unclear (round 1 after deal? after first full cycle of turns?) |
| **Implementation gap** | No `drawEventFromDeck()` function, no `eventDeck` in state, no RNG cursor consumption model, no trigger detection |

**Exact question requiring approval:**
> "What is the event selection mechanics? Specifically: (1) When does an event draw occur — after each full round of turns, after each player's turn, or on some other trigger? (2) How is the event deck seeded and how is the RNG cursor consumed? (3) What is the frequency cap — at most one event per round, or something else? (4) What happens when the event deck is exhausted — reshuffle, discard, or no more events?"

---
### D-10 — Concrete Event Catalogue
| Field | Status |
|---|---|
| **ID** | D-10 |
| **Status** | ⚠️ PROPOSED |
| **Catalogue source** | `v2-critical-decisions.md §B1` and `spec-v22.md §2.7` |
| **Names listed** | BOUNTY, DEBT, GUARD, WARD, COURT, FATE |
| **Approval level** | Names alone are **not** approved mechanics — "The owner must ratify, replace, or reject them" (§B1) |
| **Per-event details** | Trigger, target selection, exact effect, duration, stacking, Joker interaction, RNG all **unapproved** |
| **Common rules proposed** (§B1) | - After each completed round (all active seats have taken a turn)<br>- No event on the first round<br>- No event during showdown<br>- At most one event per round<br>- Events ignored after GAME_OVER<br>- Events resolve at a clean boundary<br>- Events may grant Influence (+1, cap 3) but may not grant Resolve<br>- Force-except Joker for discards |
| **Target selection proposed** (§B1) | Deterministic: the active player, or an explicit player choice; no second random target roll |
| **Implementation gap** | No catalogue entries with full effect definitions, no trigger logic, no target selection model, no duration/stacking rules, no Joker-interaction rules |

**Exact question requiring approval:**
> "Ratify the proposed event catalogue (§B1) as-is, replace it with a different catalogue, or reject random events entirely? If ratifying: which events exactly, with what precise effects, durations, and interaction rules?"

---
### F3 — Public Seat Identities in Events
| Field | Status |
|---|---|
| **ID** | F3 |
| **Status** | ⚠️ PROPOSED |
| **Question** | Should event payloads reveal player seat identities? |
| **Proposed** | "Public seat identities, hidden card identities" |
| **Implementation impact** | Event payloads would include `fromSeat` or identifying information |
| **Redaction impact** | Would need to reconcile with D-4 (holder identity private; custody disclosure only at GAME_OVER) |

**Exact question requiring approval:**
> "Should random event effects publicly announce which seat is affected (e.g., 'COURT: Seat 3 loses 1 Influence') or keep seat identities private? This affects both the event payload and the redaction layer."

---
### F4 — Event Payload Privacy
| Field | Status |
|---|---|
| **ID** | F4 |
| **Status** | ⚠️ PROPOSED |
| **Question** | Should event payloads be fail-closed (private by default) or public (all effects visible)? |
| **Proposed** | "Fail-closed: all event payloads public; private payloads require a later ruling" |
| **Contrast** | Current `EVENT_APPLIED` redacts to `{}` (fail-closed) — this proposal would reverse that |
| **Implementation impact** | Would require per-event visibility rulings, possibly a `V2EventVisibility` flag per event type |

**Exact question requiring approval:**
> "Should `EVENT_APPLIED` payloads be public (revealing full effect details) or private (fail-closed, `{}` until explicitly approved otherwise)? This is a foundational privacy decision affecting all future event implementations."

---
## B. Proposed Event Catalogue (from `v2-implementation-spec.md §6` and `v2-remaining-decision-register.md §B1`)

These six events are listed as **PROPOSED** (not approved). The owner must ratify, replace, or reject each one.

| ID | Name | Trigger | Effect | Duration | Stacking | Joker Interaction | RNG |
|---|---|---|---|---|---|---|---|
| **BOUNTY** | Round boundary draw | Active player | +1 Influence (cap 3) | Instant | None | No interaction | Event-deck draw only |
| **DEBT** | Round boundary draw | Active player | −1 Influence (floor 0) | Instant | None | No interaction | Event-deck draw only |
| **GUARD** | Round boundary draw | Active player | Next forced discard may exclude one non-Joker hand card | Until end of current turn | Non-stacking; refresh only | Cannot protect Joker (already excluded) | Event-deck draw only |
| **WARD** | Round boundary draw | Active player | Immune to Influence loss | Until start of target's next turn | Non-stacking; refresh only | No interaction | Event-deck draw only |
| **COURT** | Round boundary draw | Active player chooses one other ACTIVE seat | Chosen seat loses 1 Influence (floor 0) | Instant | None | No Joker-custody interaction | No random target; deterministic choice |
| **FATE** | Round boundary draw | Active player | No resource/card change; skip next ACTIVE seat at turn boundary | Affects immediately following turn start only | None | No interaction | Event-deck draw only |

**Common proposed rules:**
- After each completed round (all active seats have taken a turn)
- No event on the first round
- No event during showdown
- At most one event per round
- Events ignored after GAME_OVER
- Events resolve at a clean boundary (not mid-resolution)
- Events may grant Influence (+1, cap 3) but may not grant Resolve
- Force-except Joker for discards

---
## C. Implementation Readiness

| Decision | Status | Can Implement? |
|---|---|---|
| D-3 event selection mechanics | ❌ CONTRADICTORY | **No** — needs approval on trigger, frequency, RNG sharing |
| D-10 concrete event catalogue | ⚠️ PROPOSED | **No** — needs approval on catalogue ratification |
| F3 public seat identities | ⚠️ PROPOSED | **No** — needs approval on privacy model |
| F4 event payload privacy | ⚠️ PROPOSED | **No** — needs approval on public vs private payloads |
| BOUNTY effect | ⚠️ PROPOSED | **No** — depends on D-3/D-10 ratification |
| DEBT effect | ⚠️ PROPOSED | **No** depends on D-10 ratification |
| GUARD effect | ⚠️ PROPOSED | **No** depends on D-3/D-10/F3 ratification |
| WARD effect | ⚠️ PROPOSED | **No** depends on F4 ratification |
| COURT effect | ⚠️ PROPOSED | **No** depends on D-3/D-10/F3 ratification |
| FATE effect | ⚠️ PROPOSED | **No** depends on D-3/D-10 ratification |

**Bottom line:** No random events are currently approved for implementation. All require owner disposition before code changes.

---
## D. EVENT_APPLIED Infrastructure Status

| Component | Status |
|---|---|
| `EVENT_APPLIED` in `V2EventType` | ✅ Exists |
| `EVENT_APPLIED` redaction → `{}` | ✅ Implemented (fail-closed) |
| Event selection/draw logic | ❌ Not implemented |
| Event resolution/reducer | ❌ Not implemented |
| Server protocol handler | ❌ Not implemented |
| Frontend display | ❌ Not implemented |
| Tests for event application | ❌ Not implemented |

**Current behaviour:** When `EVENT_APPLIED` is dispatched, the redaction layer returns `{}` (empty payload), effectively making it a no-op. This is intentional fail-closed behaviour until D-3 and D-10 are resolved.

---
## E. What *Can* Be Implemented Now (without approval)

The following infrastructure work can proceed independently of the event catalogue approval, as it does not introduce competitive outcomes or reveal private information:

1. **Event draw framework** — A skeleton `drawEventFromDeck()` function and `eventDeck` array in state, with RNG cursor consumption that can be switched on/off
2. **Event application reducer** — A `applyEventEffect()` function that dispatches per-event handlers, currently no-ops with clear TODO markers
3. **Server protocol** — A `SUBMIT_EVENT_APPLIED` action type and gateway handler that validates the action and forwards to the reducer, currently rejecting with `WRONG_PHASE`
4. **Frontend skeleton** — An "Event" UI panel that shows "No events implemented yet" with a link to the design register, rather than revealing undefined behaviour
5. **Redaction updates** — Per-event visibility rules that can be enabled once D-4/F3/F4 are approved

These are **enabling infrastructure** only — they do not implement any actual event effects, do not change game outcomes, and do not reveal private information. They provide the foundation for when events are approved.

**These CAN be implemented now:**
- ✅ Event draw framework skeleton
- ✅ Event application reducer with per-event handler slots
- ✅ Server `SUBMIT_EVENT_APPLIED` action and phase gate
- ✅ Frontend "events not implemented" UI
- ✅ Redaction placeholder policy

**These CANNOT be implemented without approval:**
- ❌ BOUNTY/DEBT influence gain/loss (D-3/D-10 unapproved)
- ❌ GUARD/WARD discard/Influence immunity effects (D-3/D-10/F3/F4 unapproved)
- ❌ COURT target seat influence loss (D-3/D-10/F3 unapproved)
- ❌ FATE turn-skip logic (D-3/D-10 unapproved)
- ❌ Any event that changes game state or reveals private info

---
## F. Priority Order for Resolution

Based on the implementation readiness order from `v2-remaining-decision-register.md §258–259`:

1. **D-3** — Resolve event selection mechanics (trigger, frequency, RNG sharing)
2. **D-10** — Ratify or replace the event catalogue
3. **F3/F4** — Public seat identities and payload privacy
4. **Individual event effects** — BOUNTY, DEBT, GUARD, WARD, COURT, FATE

Until D-3 and D-10 are resolved, no event effects can be safely implemented.
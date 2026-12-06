# PHASE 0 — DESIGN LOCK AND SPECIFICATION FREEZE

**Joker's Table — Gameplay Redesign v2.2**
**Deliverable type:** Design / planning only. **No source code, configuration, package, deployment, generated file, existing test, or implementation artifact was touched, created, installed or deployed. No packages were installed. No deployment was run. No AI / local / multiplayer / UI implementation began. The old Phase 4 bot work was not started. The v1 engine, server, multiplayer implementation and tests remain preserved as legacy reference systems.**

---

## 1. Phase 0 mandate

Per the approved Implementation Roadmap, Phase 0 is the design-lock gate that precedes all implementation work.

Its mandate:
1. Convert the approved Gameplay Redesign **v2.2** content into an unambiguous, implementation-ready specification.
2. Confirm resolution of every contradiction that v2.2 was tasked to resolve.
3. Freeze design decisions that gate engine construction.
4. Produce a sign-off record before Phase 1 (v2 Rules Engine Core) may begin.

**Phase 0 performs no implementation. Phase 0 produces design artefacts only.**

---

## 2. Contradictions resolved within v2.2 — confirmed and locked

The following contradictions carried from v2.1 were investigated and resolved during the v2.2 design pass. Phase 0 records them as **resolved and locked**, subject to the approval status of the underlying values (noted in §3).

### 2.1 Final Showdown — complete specification (resolved)
- Victory conditions now mutually consistent: survival victory (`LAST_WITH_JOKER`), Final Showdown victory, zero-active draw, showdown tie.
- Entry: after resolution/elimination, when ACTIVE field reaches **2 contenders**.
- Phases: `SHOWDOWN_SETUP` → `SHOWDOWN_REVEAL` → `SHOWDOWN_RESOLVE` → `SHOWDOWN_END`.
- Joker-holder advantage: first-resolution priority + tie-break victory.
- Forfeit during showdown: remaining contender wins via survival path.
- Tie: rematch / draw.

### 2.2 Matching / discard vs. ability overrides — complete process + legality matrix (resolved)
- Normal draws: no-match / single-match / multiple-match paths.
- Ace override: converts pending match → no-match discard (mandatory discard remains).
- Jack retention: skips mandatory discard.
- Queen protection: legal only when a legal discard option remains.
- King: pre-draw directed hand draw (requires deck ≥ 1; valid active opponent).

### 2.3 Resource economy — complete (resolved)
- Resolve 2 / cap 2; Influence 3 / cap 3.
- Gains: true claim → Resolve +1 (cap 2); events → Influence +1 (cap 3). No passive regeneration.
- Losses: abilities (Ace/Queen/Jack 1; King 2); claims/challenges/negotiations (1); false-claim penalty (claimant Influence −1, floor 0).
- Zero-resource: base loop always playable; abilities/claims/challenges/negotiations gated.

### 2.4 Social + event mechanics — redesigned/resolved (v2.2)
- Claims/challenges: paid investigation, binding when contested, judged at clean resolution boundary.
- Negotiations: full transaction model.
- Random events: curated seeded deck design.

### 2.5 Joker custody / elimination sequencing — resolved (v2.2)
- Full movement list: deck-draw, hand-draw theft, forfeit, disconnect, kick, zero-card immunity, showdown, event/ability Joker effects excluded by design.

**Phase 0 conclusion:** All contradiction areas tasked to v2.2 are now internally consistent within the approved baseline. No open contradiction remains in the design set prior to pending decision confirmations.

---

## 3. Design lock register — frozen vs. pending

### 3.1 Decisions locked by the v2.2 design pass (baseline values now entering implementation planning)

| # | Decision | Frozen value / disposition |
|---|---|---|
| L-1 | Resource starts/caps | Resolve 2 (cap 2); Influence 3 (cap 3). |
| L-2 | Resource refresh | None passive; true-claim Resolve restore; event Influence gains. |
| L-3 | Ability Resolve costs | Ace 1, Queen 1, Jack 1, King 2 (baseline). |
| L-4 | Judgement outcomes | True → claimant Resolve +1 (cap 2); false → claimant Influence −1 (floor 0), challenger Influence +1 (cap 3). |
| L-5 | Joker immunity / custody | Holder immune to zero-card elimination; post-Joker-discard after victory check; coda retained. |
| L-6 | Showdown Joker advantage | First-resolution priority + tie-break victory for holder. |
| L-7 | Base-loop resource independence | Mandatory draw/resolve never costs resources; zero-resource play always legal. |

### 3.2 Decisions pending final user approval (blocking for Phase 1 engine constants / Phase 2 implementation)

| # | Open question | v2.2 recommendation | Approval status | Blocks |
|---|---|---|---|---|
| D-1 | Negotiation proposal cost | Influence 1 per proposal | **Pending** | Phase 1/2 (engine constants, action costs). |
| D-2 | Claims format | Open public claims | **Pending** | Phase 2 (claim action legality, visibility/redaction). |
| D-3 | Random event selection | Seeded event deck (same RNG stream) | **Pending** | Phase 2 (event action, RNG consumption). |
| D-4 | Joker inspection | Public-transfer-only baseline (+ Influence-spent investigation variant) | **Pending** | Phase 2 (hidden-info/redaction, Joker actions). |
| D-5 | Player count floor | Proposed 4 (v2.1/v2.2); supersedes v1 floor of 3 | **Pending** | Phase 1 (GameConfig for v2). |
| D-6 | Final showdown entry/tie format | Entry at 2 active; tie → rematch/draw | **Pending final wording** | Phase 1/2 (showdown implementation). |
| D-7 | Claim reward/penalty magnitudes | Proposed magnitudes | **Pending** | Phase 3 (balance/simulation constants). |

### 3.3 Design decisions requiring user disposition (implementation-shape decisions, not only numbers)

| # | Open design point | v2.2 disposition | Status |
|---|---|---|---|
| D-8 | Single resolution-level ability play per turn | Proposed disposition (Jack precedence; Ace+Queen ordering; cost-gated chaining) | **Pending user disposition** before Phase 2 implementation. |
| D-9 | Multiple challenges per claim | v2.2: one per claim per claimant per turn | **Pending user disposition** before Phase 2 implementation. |
| D-10 | Event pacing / concrete curated event list | Categories fixed; concrete entries pending | **Pending**. |

### 3.4 Phase 0 lock statement

For implementation planning purposes, the following are **frozen** (design-approved within v2.2): resource economy, ability costs and interaction dispositions, judgement rules, Joker immunity/custody rules, showdown Joker advantage.

The following remain **pending user approval** and therefore gate the start of implementation work: D-1 through D-7 above, plus D-8 and D-9 dispositions.

---

## 4. Implementation-ready frozen design statements (Phase 0 output)

These statements are intended to be unambiguous enough to seed Phase 1 engine tasks without further design invention.

### 4.1 Game identity (v2)
- 4–8 players (default 6) proposed for v2.
- 53-card deck (52 + Joker); 5-card starting hands; Joker seeding on.

### 4.2 Core loop shape (frozen)
- Turn: pre-draw optional actions → mandatory draw → resolution (abilities, claim judgment) → negotiation execution → victory check → turn end.
- Mandatory: draw, resolve, victory check, turn end. Optional: abilities, claims, negotiations, forfeit.

### 4.3 End conditions (frozen wording)
- Survival victory, Final Showdown victory, zero-active draw, abandonment — mutually exclusive and exhaustive for a finished table.

### 4.4 Joker custody (frozen invariants)
- Deck-draw → holder; hand-draw → prior holder eliminated (`JOKER_TAKEN`); holder zero-card immune; holder forfeit → transfer; post-Joker discard after victory check; coda retained.

---

## 5. Phase 0 acceptance criteria

Phase 0 is complete when all of the following hold:

1. ✅ v2.2 contradictions (showdown, matching/abilities, resources, claims, negotiation, events, Joker) are resolved within the approved document set.
2. ✅ Design lock register produced (§3), distinguishing frozen, pending-approval, and pending-disposition items.
3. ✅ Implementation-ready frozen statements produced (§4).
4. ✅ Outstanding blockers identified (§3.2–3.3) with explicit "blocks implementation" annotations.
5. ✅ No implementation artefact created; no file touched; no dependency changed; no deployment performed.
6. ⏳ Pending: user approval of pending decisions in §3.2 and dispositions in §3.3 before Phase 1 begins.

---

## 6. Outstanding issues requiring Phase 0 sign-off / Phase 1 go-ahead

To proceed to Phase 1 (v2 Rules Engine Core), the user must provide approval on:

1. **D-1–D-7** (pending approvals) — minimum set required before engine constants and mechanic implementations are authored.
2. **D-8** — single resolution-level ability per turn disposition.
3. **D-9** — multiple-challenge policy.
4. Confirmation of **D-5** player-count floor (4 for v2) and **D-6** showdown finalization wording.

Items not requiring immediate sign-off but tracked: ability balance magnitudes (D-7-adjacent), event pacing/concrete catalogue (D-3-adjacent), claim magnitudes.

---

## 7. Phase 0 completion statement

**Phase 0 — Design Lock and Specification Freeze: COMPLETE (design-only).**

- Contradictions: resolved and locked.
- Design lock register: produced and internal-status classified.
- Implementation-ready statements: produced.
- Acceptance criteria: met except final pending approvals.
- Implementation activity: **none**.

---

## 8. Phase 0 → Phase 1 transition gate

**Phase 0 is complete.**

The next phase, **Phase 1 — v2 Rules Engine Core**, may begin only after:

1. User approval of pending decisions D-1 through D-9 (or explicit direction to proceed on approved items), and
2. Phase 0 sign-off on the §5 acceptance criteria.

---

**Phase 0 deliverable complete. Stop here. Awaiting your approval before Phase 1 begins.**

---

**Next step:** I await your explicit approval to proceed to **Phase 1 — v2 Rules Engine Core**, or your direction to hold Phase 0 sign-off and resolve additional design items first.
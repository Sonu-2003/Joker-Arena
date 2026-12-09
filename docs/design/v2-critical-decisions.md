# Joker's Table v2 — Critical Decisions for Remaining Engine Mechanics

**Status:** PROPOSED decision sheet, with four OWNER-APPROVED visibility rulings recorded 2026-12-08.
The D-4 Joker custody-disclosure contract is additionally **FROZEN** (disclosure scope clarified
2026-12-09). **Not canonical** for any other line.
**Update 2026-12-09 (Batch 2I):** the Final Showdown contract (D-6/S-1…S-6/E4/E5) and the Negotiation
contract (D-1/N-1…N-14) are **OWNER-APPROVED** and are recorded in §1 and §3 below. **Not canonical**
for any other line.
**Branch:** `redesign/gameplay-v2` · **Checkpoint:** `1796588` (Complete v2 redaction layer)
**Purpose:** collect only the decisions that genuinely block implementing Negotiation, Random Events,
Final Showdown, Restart/rematch, and the remaining ability/challenge rule corrections.
**Rule for this document:** recommendations are defaults, not rulings. A decision is closed only when
the owner records an explicit value/disposition against its ID.

---

## 0. Baseline classification

### 0.1 Explicitly specified / frozen (reuse, do not re-decide)

| Area | Frozen rule | Source |
|---|---|---|
| Economy | Resolve start 2 / cap 2; Influence start 3 / cap 3; hard caps, floor 0 | `spec-v22.md` §2.4; `phase0-design-lock.md` §3.1 |
| Ability costs | Ace 1, Queen 1, Jack 1, King 2 Resolve; ability card consumed | `spec-v22.md` §2.3–2.4 |
| Ability legality matrix | Ace/King/Queen/Jack situations; Ace overrides match; Jack skips discard | `spec-v22.md` §2.2–2.3 |
| Claims judgement (L-4) | True claim → claimant +1 Resolve; false → claimant −1 Influence, each challenger +1 Influence | `phase0-design-lock.md` §3.1 L-4 |
| Claim timing | Judge at resolution completion; void if game ends / claimant eliminated first | `spec-v22.md` §2.5 |
| Joker custody | Draw → holder; hand-draw theft eliminates prior holder; holder cannot reach zero | `spec-v22.md` §2.8 |
| Showdown entry | Exactly 2 ACTIVE, not `GAME_OVER`; Joker-only holder eligible; no Resolve spend to select | `spec-v22.md` §2.1; edges 43, 50 |
| Showdown resolution | **Owner-approved 2026-12-09 (Batch 2I):** tie → `GAME_OVER`/`endReason:'DRAW'`; equal rank = rank only; simultaneous secret submission; forfeit ends `SHOWDOWN`; Joker holder may select Joker; no card loss/Resolve spend; E4/E5 approved | Adopted from owner ruling |
| Events constraints | Seeded deterministic deck; same RNG stream; clean boundary; ignore after game over; Influence only, never Resolve; discard excludes Joker | `spec-v22.md` §2.7; edges 14, 15, 26, 38 |
| Determinism | Server-authoritative, seeded, replayable | `spec-v22.md` §1 |

### 0.2 Existing implementation assumptions (NOT formally approved)

| Assumption | Where | Risk |
|---|---|---|
| Open public claims; `CLAIM_MADE` public and includes `cardId` | `v2engine.ts`, `v2redact.ts` | D-2 named-card lifecycle now OWNER-APPROVED (2026-12-08); the broader claim format is still not separately ruled |
| Player floor 4 / max 8 | `createV2Game` | D-5 unresolved |
| One challenge per seat per claim; multiple distinct challengers allowed | `judgeClaim()` | D-9 unresolved |
| No single-resolution-ability limit | `reduceV2` | D-8 unresolved; multiple Queens / Queen→Jack possible |
| L-4 claim magnitudes hard-coded | `v2types.ts`, `judgeClaim()` | D-7 says balance-pending |
| Showdown entry only; resolution absent | `enterShowdown()` | D-6 now **OWNER-APPROVED 2026-12-09** (adopt S-1…S-6/E4/E5); implementation pending |
| `restartV2` absent | `v2/index.ts` | Not exported; **DEFERRED** (R-1…R-6) |
| Negotiation types/phase only; no actions | `v2types.ts`, `reduceV2` | D-1/N-1…N-14 now **OWNER-APPROVED 2026-12-09**; implementation pending |
| `restartV2` absent | `v2/index.ts` | Not exported |

### 0.3 Unresolved owner decisions are enumerated in §1–§5 below.

### 0.4 Contradictory statements (must be resolved, not averaged)

1. **D-1 / D-3 / D-7 / D-8 / D-9:** `spec-v22.md` states a decision; `phase0-design-lock.md` §3 marks it pending.
2. **D-6 tie:** "rematch" vs "`DRAW`" both appear (`spec-v22.md` §2.1, edge 17; `ui-ux.md` §6 rematch).
   **RESOLVED 2026-12-09 (Batch 2I):** owner approved tie → `DRAW`; no automatic internal rematch.
3. **N-6:** "multiple simultaneous proposals permitted" (§2.6) vs "sequential" (edge 21).
   **RESOLVED 2026-12-09 (Batch 2I):** owner approved sequential proposals.
4. **D-8:** "at most one resolution-level ability per turn" (§2.3) vs no enforcement and no Phase 0 disposition.
   **OPEN — owner disposition pending (Batch 2I).**

### 0.5 Owner-approved visibility rulings (2026-12-08)

These four rulings are **OWNER-APPROVED** and supersede the corresponding PROPOSED recommendations
below. All other statuses remain as recorded.

1. **D-4 — holder identity is PRIVATE.** Only the current holder may identify themselves from state;
   other active players and spectators never receive the holder's seat identity during play.
2. **D-4 — transfers are announced anonymously.** No `fromSeat`, `toSeat`, `previousHolderSeat`, or
   equivalent identity fields reach other players; the receiver may learn their own identity privately.
3. **D-4 — post-game custody history is revealed in full.** Chronological sequence and all identities
   only after genuine game termination. **Clarified and FROZEN 2026-12-09:** genuine termination means
   normal completion (`LAST_WITH_JOKER`, `DRAW`, or a normal `SHOWDOWN` victory); `ABANDONED` never
   discloses the custody history. Canonical statement: `v2-hidden-information-contract.md` §0.
4. **D-2 — named claim card lifecycle.** Hidden while the claim is active; public at claim judgment and
   thereafter; never exposed through unrelated events before judgment.

---

## 1. NEGOTIATION (priority 1)

**Why first:** `AWAITING_NEGOTIATION`, `V2Negotiation`, and `NEGOTIATION_PROPOSED` exist, but the
transaction model is structurally incomplete. The current type
`{ proposalId, fromSeat, toSeat, offeredCards, status }` cannot express a return card, expiry,
multiple proposals, reservation, or rollback.

### D-1 — Proposal cost, charge timing, refunds

- **Question:** Is 1 Influence charged at proposal, at execution, or both? Refunded on decline, expiry, or cancellation? Cap proposals per turn?
- **Refs:** `spec-v22.md` §2.4 (proposal 1 Influence loss), §2.6 (cost Influence 1); `phase0-design-lock.md` §3.2 D-1 **Pending**.
- **Update 2026-12-09 (Batch 2I):** **OWNER-APPROVED.** Charge 1 Influence at proposal; no refund on decline, expiry, or cancellation; one proposal per player per turn. Implementation pending.
- **Recommended default:** Charge 1 Influence at proposal; no refund on decline/expiry/cancel; one proposal per player per turn.
- **Alternatives → consequence:**
  - Charge at execution → proposal spam is free; needs reservation to stop abuse.
  - Refund on decline/expiry → refund event + resource journal; reduces bluff cost.
  - Multiple proposals per turn → per-proposal cost and duplicate-pair rules become mandatory.
- **Blocks:** all negotiation actions.

### N-1 … N-14 — Negotiation contract

**Update 2026-12-09 (Batch 2I): ALL N-1…N-14 ARE OWNER-APPROVED.** The historical **BLOCKED** wording is
retained for provenance and is superseded by the owner approvals. See
`v2-remaining-decision-register.md`.

**Negotiation state/action minimum once closed:** negotiated collection (not the single `pending`),
`PROPOSE_NEGOTIATION` / `RESPOND_NEGOTIATION` (accept/decline), expiry hook at turn end, reservation
checks in discard/ability paths, atomic swap, `NEGOTIATION_PROPOSED`/`EXCHANGE` redaction.

**Negotiation verdict:** owner-approved 2026-12-09 (Batch 2I); implementation remains pending a later batch.

| ID | Exact question | Recommended default (PROPOSED) | Alternative → consequence |
|---|---|---|---|
| **N-1** | Does proposer name the requested return card, target chooses it, or multi-card? | Strict 1-for-1; proposer names one of their own cards and requests one target card. | Target-chooses → acceptance action must carry `returnCard`; multi-card → new offer shape and reservation set. |
| **N-2** | On accept, who supplies the return card and when? | Accept carries `returnCardId` chosen by target from their hand; validated at execution. | Auto-pick → non-deterministic/ambiguous consent; propose-time return → target cannot consent to specific card. |
| **N-3** | Refund policy on decline/expiry/cancel? | No refund (matches "proposal cost"). | Refund → extra refund event, rollback path, weaker bluff cost. |
| **N-4** | Expiry clock: turn deadline, fixed seconds, or proposer turn end? | Expire at end of proposer's turn (turn-based, clock-free testable). | Fixed seconds → wall-clock dependency; deadline-based → couples to `deadlineAt` handling. |
| **N-5** | Are offered cards reserved at proposal or acceptance? Can proposer use them meanwhile? | Reserve both offered and requested cards at proposal; reserved cards cannot be discarded/played, including abilities. | Reserve at accept → card can vanish; no reservation → invalidation/rollback everywhere. |
| **N-6** | Multiple simultaneous proposals per target, or sequential? | Sequential: at most one open proposal per pair; multiple pairs may be open. | Simultaneous → negotiations collection, per-pair ordering, more tests; contradicts edge 21. |
| **N-7** | Is a proposal public, participant-only, or revealed on acceptance? | Participant-only until accepted, then public `EXCHANGE`; decline/expiry stays participant-only. | Public proposal → leaks offers and hand info; fully private forever → no accountability on execution. |
| **N-8** | What if proposer Influence changes before acceptance? | Revalidate at execution; if <1 Influence, proposal fails and is cancelled without refund. | Auto-deduct again → double charge; allow negative → violates floor. |
| **N-9** | What if a reserved card is stolen/discarded before acceptance? | Reservation blocks discard/ability/steal; any forced removal invalidates and cancels the proposal. | No invalidation → trade impossible cards; partial rollback → inconsistent state. |
| **N-10** | Phase window: pre-draw, post-draw, post-resolution, or all? | Post-judgement, pre-victory, active player only; do not enter a blocking `AWAITING_NEGOTIATION` phase. | Blocking phase → turn stalls if target idle; "all phases" → interacts with pending overlays. |
| **N-11** | Card limits per side; can a Joker-only holder negotiate? | Exactly 1 each side; no Joker; a seat whose only card is the Joker cannot negotiate. | ≥1 unbounded → multi-card shape; Joker allowed → custody invariant breaks. |
| **N-12** | Exact ordering when a claim is pending? | Claim judgment completes first, then negotiation, then victory. | Negotiation first → claim state/card may change; undefined ordering. |
| **N-13** | Can the active player target themselves? | No self-target. | Self-target → no-op exchange and cost abuse. |
| **N-14** | Rollback scope on invalidation? | Cancel proposal and release reservations; no Influence refund; no card movement (nothing executed yet). | Refund + card rollback → transaction journal; at acceptance, atomic swap only. |

---

## 2. RANDOM EVENTS (priority 2)

Only the `EVENT_APPLIED` event type exists; no catalogue, trigger, or effect. Both D-3 and D-10 must
close together or events remain unimplementable.

### D-3 — Event selection mechanics

- **Question:** How are events selected and paced — which trigger, which RNG point, how often, and with what cap?
- **Refs:** `spec-v22.md` §2.7 (seeded deck, same stream), edge 49 (frequency cap); `phase0-design-lock.md` §3.2 D-3 **Pending**.
- **Recommended default:** Draw one event per completed round from a fixed seeded event deck using the existing `SeededRng` cursor; no event on turn 1; no event during showdown; hard cap one event per round.
- **Alternatives → consequence:**
  - Per-turn draw → high variance, more RNG consumption, pacing risk.
  - On-draw/on-discard trigger → couples events to resolution internals; harder clean-boundary rule.
  - Separate RNG stream → breaks single deterministic stream guarantee.

### D-10 — Concrete event catalogue and effects

- **Question:** What are the exact event IDs, effects, targets, durations, stacking, and exclusions for `BOUNTY`, `DEBT`, `GUARD`, `WARD`, `COURT`, `FATE`?
- **Refs:** `spec-v22.md` §2.7 (names only); `phase0-design-lock.md` §3.3 D-10 **Pending**.
- **Recommended default:** Define **six minimal, deterministic, single-resolution events**, one per category:
  - `BOUNTY`: active player gains +1 Influence (cap 3).
  - `DEBT`: active player loses 1 Influence (floor 0).
  - `GUARD`: active player's next forced discard may exclude one card this turn.
  - `WARD`: active player is immune to Influence loss until their next turn.
  - `COURT`: reveal the discard top publicly (already public) and let active player draw 1 from deck? *(avoid — requires deck interaction)* → instead: active player chooses one opponent to lose 1 Influence (floor 0).
  - `FATE`: no resource change; draw the next event immediately? *(avoid recursion)* → instead: rotate the active seat to the next player after resolution.
- **Alternatives → consequence:**
  - Full bespoke effects per category → large design + test surface; deferred.
  - Random target selection → needs explicit targeting rule and redaction.
  - Stacking/duration effects → require a status-effect subsystem not present in v2 state.
- **Blocks:** all event implementation.

> **Note:** the above `COURT`/`FATE` suggestions are illustrative minimums, not approved. Owner may replace them. The decision required is the *effect set*, not these exact examples.

---

## 3. FINAL SHOWDOWN (priority 3)

**Update 2026-12-09 (Batch 2I):** FINAL SHOWDOWN is **OWNER-APPROVED**. Entry is implemented; reveal/resolve/end are not; implementation of the approved contract remains pending a later batch.

**Update 2026-12-09 (Batch 2J):** the approved contract is now **implemented** in the engine (secret submissions, reveal gate, rank comparison with Joker-holder advantage, tie → `DRAW`, showdown victory → `SHOWDOWN`, showdown forfeit → `SHOWDOWN` with custody transfer). The Batch 2I line above is retained as history.

Entry is implemented; reveal/resolve/end are not. D-6 must close before any showdown action exists.

### D-6 — Showdown resolution rules

- **Question:** Resolve the tie, equal-rank definition, selection timing, forfeit end reason, and Joker-only eligibility into executable rules.
- **Refs:** `spec-v22.md` §2.1 ("complete" spec, tie "rematch/draw"), edges 17, 29, 43, 50; `phase0-design-lock.md` §3.2 D-6 **Pending final wording**.
- **Update 2026-12-09 (Batch 2I):** **OWNER-APPROVED.** Adopt S-1…S-6 as the executable Final Showdown contract, plus E4/E5.
- **Recommended defaults (PROPOSED, now superseded):**

| Sub-ID | Question | Recommended default | Alternative → consequence |
|---|---|---|---|
| **S-1** | Tie outcome: rematch or `DRAW`? | Tie → `GAME_OVER` with `endReason: 'DRAW'`; no automatic rematch inside the engine. | Rematch → new mini-round state machine, extra phases/tests; `DRAW` simplest and matches zero-active precedent. **APPROVED 2026-12-09 (Batch 2I):** tie → `GAME_OVER` with `endReason: 'DRAW'`. |
| **S-2** | Equal-rank definition: rank only or rank+suit? | Rank only (matches v1 `cardsMatch` semantics). | Rank+suit → fewer ties, but contradicts existing matching semantics. **APPROVED 2026-12-09 (Batch 2I):** equal rank = rank only. |
| **S-3** | Secret selection timing: simultaneous or sequential? | Simultaneous: both contenders submit; reveal only when both submitted (server holds hidden choices). | Sequential → second player sees first? must hide; ordering/turn logic added. **APPROVED 2026-12-09 (Batch 2I):** both submit independently; neither revealed until both submitted. |
| **S-4** | Forfeit end reason: `SHOWDOWN` or `LAST_WITH_JOKER`? | `SHOWDOWN` if a showdown had started; Joker transfers to survivor if forfeiter held it. | `LAST_WITH_JOKER` → conflicts with "showdown started" state; choose one. **APPROVED 2026-12-09 (Batch 2I):** forfeit after showdown begins ends with `SHOWDOWN`; Joker transfers to survivor. |
| **S-5** | Joker holder selection and comparison? | Joker holder may select Joker; Joker beats any standard card; equal rank → Joker holder wins. | Joker excluded → contradicts §2.1 eligibility. **APPROVED 2026-12-09 (Batch 2I):** holder may select Joker; Joker beats standard; equivalent selections → holder wins. |
| **S-6** | Does the losing contender's card/resources change? | No card loss; no Resolve spend; showdown is a single comparison. | Card loss → custody/conservation and elimination side effects. **APPROVED 2026-12-09 (Batch 2I):** no card loss, no Resolve spend; single comparison. |

- **Blocks:** `SHOWDOWN_REVEAL`/`RESOLVE`/`END`, `SHOWDOWN_RESOLVED` event, showdown redaction finalization.

**Update 2026-12-09 (Batch 2I):** these **BLOCKED** items are now **OWNER-APPROVED** and moved out of the
BLOCKED state (see the adopted contract above).

---

## 4. RESTART / REMATCH (priority 4)

`restartV2` is absent. v1 `restartGame` is the precedent: requires `GAME_OVER`, keeps seats, resets
players to ACTIVE with empty hands, redeals, keeps `tableId`, advances `version`, emits
`REMATCH_STARTED` + private `HAND_DEALT` + `TURN_STARTED`. Reuse it unless the owner rules otherwise.

### R-1 … R-6 — Restart semantics

| ID | Exact question | Recommended default (PROPOSED) | Alternative → consequence |
|---|---|---|---|
| **R-1** | Is `restartV2` in scope at all? | Yes — mirror v1 `restartGame` for API parity. | Omit → no rematch path; caller must recreate game (new table). |
| **R-2** | Who may trigger a rematch and when? | Any seated player may request only after `GAME_OVER`; host/server confirms start. Engine accepts any valid player. | Host-only in engine → engine needs host identity not in v2 state. |
| **R-3** | Are seats/players kept? | Keep seats and players; empty seats stay empty; eliminated players restored ACTIVE. | Fresh seating → new create flow, loses continuity (`ui-ux.md` says keep seats). |
| **R-4** | Fresh seed and dealer handling? | New seed + new commit; redeal; dealer/first seat recomputed by existing deal logic. | Reuse seed → identical game; fixed dealer → unfair repetition. |
| **R-5** | Version/eventSeq/tableId continuity? | Retain `tableId`; `version = old + 1`; reset `eventSeq`/round/turn/pending/resources to start values. | Reset version to 0 → breaks optimistic concurrency; new tableId → breaks room continuity. |
| **R-6** | Showdown-tie interaction? | A tie ends as `DRAW` (S-1); rematch is a full new game via R-1, not a replay of the showdown. | Showdown-only rematch → extra state machine; must define card conservation. |

- **Blocks:** `restartV2` export, `REMATCH_STARTED` handling, rematch UI/server hooks.

---

## 5. ABILITY AND CHALLENGE RULE CORRECTIONS

### D-8 — Single resolution-level ability per turn

- **Question:** Is "at most one resolution-level ability play per turn" binding? Which abilities does it cover, and how is Queen→Jack treated?
- **Refs:** `spec-v22.md` §2.3; `phase0-design-lock.md` §3.3 D-8 **Pending user disposition**; current `reduceV2` does not enforce.
- **Recommended default:** Not binding. Keep cost-gating only (one King + one resolution ability is already unaffordable at Resolve 2 without a true-claim restore); do not add a per-turn marker.
- **Alternatives → consequence:**
  - Binding → add `resolutionAbilityUsed` flag to state, guard Ace/Queen/Jack, add tests; Queen→Jack becomes illegal.
  - Ace+Queen chaining allowed (current) → more tactical depth, no new state.
- **Blocks:** nothing structurally; changes ability legality and tests.

### D-9 — Multiple challenges per claim

- **Question:** Are multiple *distinct* challengers allowed on one claim, and do all pay/judge together?
- **Refs:** `spec-v22.md` §2.5 ("one per claim per claimant per turn"); `phase0-design-lock.md` §3.3 D-9 **Pending**; current code allows multiple distinct challengers.
- **Recommended default:** Allow multiple distinct challengers; each pays 1 Influence; each is judged together (current behavior). One challenge per challenger per claim.
- **Alternatives → consequence:**
  - Single challenger only → first-wins race, needs lock/ordering; simpler payout.
  - No challenge cap per claimant → repeat challenges drained; must add per-turn history.
- **Blocks:** claim/challenge finalization; redaction of challenger list.

### D-2 — Claim format and visibility

- **Question:** Are claims open public, private, or action-expressed? Is the named `DISCARD_TARGET` card public? Is challenge visibility public?
- **Refs:** `spec-v22.md` §2.5 (behaviour only, no visibility); `phase0-design-lock.md` §3.2 D-2; `docs/design/v2-hidden-information-contract.md` C4; owner ruling 2026-12-08.
- **OWNER RULING (2026-12-08) — named-card lifecycle:** a claim's named card is **hidden from other players while the claim is active**, becomes **public at claim judgment**, and remains public thereafter. It must not be exposed through unrelated events before judgment. Claim existence, claimant identity, claim type, challengers, and judgment outcome remain public as previously specified. *(Historical recommendation retained: open public claim declaration; named card hidden; challengers public after payment.)*
- **Still open:** the broader claim format (open/public/private/action-expressed) was not separately ruled in this batch; do not treat the named-card ruling as closing it.
- **Alternatives → consequence (historical):**
  - Fully private → new redaction rules, bluff information changes.
  - Named card public from declaration → stronger verification, less bluff space; now contrary to the ruling.
- **Blocks:** named-card visibility is closed; broader claim-format questions remain.

### D-4 — Joker custody and inspection

- **Question:** Public-transfer-only, or add an Influence-paid investigation action? What is the holder-visibility rule?
- **Refs:** `spec-v22.md` §2.8 (transfer flows); `phase0-design-lock.md` §3.2 D-4; `docs/design/v2-hidden-information-contract.md` B1–B5; owner rulings 2026-12-08.
- **OWNER RULINGS (2026-12-08) — visibility:**
  1. The current holder's identity is **PRIVATE**. Only the current holder can identify themselves from game state; other active players and spectators never receive the holder's seat identity during an active game.
  2. A Joker transfer is **publicly announced**, but **both player identities remain hidden**. Do not reveal `fromSeat`, `toSeat`, `previousHolderSeat`, or equivalents. The receiving player may receive their own holder information privately. The previous holder is never exposed.
  3. After **genuine game termination**, reveal the **complete chronological custody history**, including all involved player identities. Never reveal it prematurely. **Clarified and FROZEN 2026-12-09:** genuine termination means normal completion (`LAST_WITH_JOKER`, `DRAW`, or a normal `SHOWDOWN` victory); `ABANDONED` never discloses the custody history. Canonical statement: `v2-hidden-information-contract.md` §0.
- **Historical recommendation retained:** public-transfer-only baseline; holder identity private to holder until game over (current fail-closed policy).
- **Still open:** whether an Influence-paid Joker *inspection action* exists was **not** addressed by these rulings. Do not treat D-4 as approving an investigation action.
- **Blocks:** holder/transfer/custody visibility is closed; the inspection-action variant remains unresolved.

### D-7 — Claim reward/penalty magnitudes

- **Question:** Are L-4 magnitudes final implementation constants or Phase 3 balance values?
- **Refs:** `phase0-design-lock.md` §3.1 L-4 (frozen) vs §3.2 D-7 (pending); current code hard-codes L-4.
- **Recommended default:** Treat L-4 as final implementation constants; centralize them (already are) and revisit only in balance tuning.
- **Alternatives → consequence:**
  - Balance-tunable now → externalize config, add tuning tests; delays mechanics.
- **Blocks:** nothing structural; claim values already implemented.

### D-5 (carried, not blocking these four mechanics)

Player-count floor 4/max 8 is already enforced. If the owner changes it, only `createV2Game` config and
tests change. Listed for completeness because it remains unresolved.

### Cross-cutting blocker — hidden-information contract (`v2-implementation-spec.md` §9)

D-2 (named-card lifecycle) and D-4 (holder/transfer/custody visibility) were **owner-approved on
2026-12-08** and are no longer blocking; the D-4 custody-disclosure contract was **frozen on
2026-12-09** (`v2-hidden-information-contract.md` §0). N-7 (negotiation) and D-6/S-3 (showdown secrecy
timing) remain open. Closing N-7 and confirming S-3 closes the contract without new engine mechanics.

---

## 6. Approval summary — what must be ruled before implementation

Ordered by dependency. Each line needs an explicit owner value/disposition; recommendations are not
approvals.

### Must close before Negotiation
- [x] **D-1** cost + refund/charge timing — **APPROVED 2026-12-09** (Batch 2I: charge at proposal; no refund; one proposal per player per turn)
- [x] **N-1** proposal structure — **APPROVED 2026-12-09** (strict 1-for-1)
- [x] **N-2** acceptance payload — **APPROVED 2026-12-09** (accept carries target's chosen `returnCardId`)
- [x] **N-3** refunds — **APPROVED 2026-12-09** (no refund)
- [x] **N-4** expiry clock — **APPROVED 2026-12-09** (proposer's turn end)
- [x] **N-5** reservation — **APPROVED 2026-12-09**
- [x] **N-6** concurrency/order — **APPROVED 2026-12-09** (sequential; one open proposal per pair)
- [x] **N-7** visibility — **APPROVED 2026-12-09** (participant-only until accepted; accepted exchange public for occurrence + participants)
- [x] **N-8** resource revalidation — **APPROVED 2026-12-09**
- [x] **N-9** card-movement invalidation — **APPROVED 2026-12-09**
- [x] **N-10** phase window — **APPROVED 2026-12-09** (no blocking negotiation phase)
- [x] **N-11** card limits / Joker-only hands — **APPROVED 2026-12-09**
- [x] **N-12** claim interaction ordering — **APPROVED 2026-12-09**
- [x] **N-13** self-target — **APPROVED 2026-12-09** (no self-target)
- [x] **N-14** rollback scope — **APPROVED 2026-12-09**

### Must close before Random Events
- [ ] **D-3** selection/trigger/RNG/frequency
- [ ] **D-10** concrete catalogue + effects + targets + durations

### Must close before Final Showdown
- [x] **D-6 / S-1** tie = `DRAW` — **APPROVED 2026-12-09** (Batch 2I)
- [x] **D-6 / S-2** equal-rank definition — **APPROVED 2026-12-09** (rank only)
- [x] **D-6 / S-3** selection timing — **APPROVED 2026-12-09** (simultaneous; both submitted → reveal)
- [x] **D-6 / S-4** forfeit end reason — **APPROVED 2026-12-09** (`SHOWDOWN`; Joker transfers)
- [x] **D-6 / S-5/S-6** Joker comparison + no card/resource loss — **APPROVED 2026-12-09**
- [x] **E4 / E5** showdown visibility — **APPROVED 2026-12-09** (nothing before reveal; revealed choices public in terminal record)

### Must close before Restart/rematch
- [ ] **R-1** restart in scope
- [ ] **R-2** who may trigger
- [ ] **R-3** seat continuity
- [ ] **R-4** seed/dealer handling
- [ ] **R-5** version/tableId continuity
- [ ] **R-6** tie/rematch interaction

### Must close before ability/challenge finalization
- [ ] **D-8** single-resolution-ability limit
- [ ] **D-9** multiple-challenger policy
- [x] **D-2** named-card lifecycle — **APPROVED 2026-12-08** (broader claim format still open)
- [x] **D-4** holder/transfer/custody visibility — **APPROVED 2026-12-08** (inspection-action variant not ruled; custody disclosure restricted to normal completion, `ABANDONED` hidden — clarified and **FROZEN 2026-12-09**; canonical `v2-hidden-information-contract.md` §0)
- [ ] **D-7** claim magnitudes final vs balance
- [ ] **§9** hidden-information contract (depends on D-2/D-4/N-7/S-3)

### Recommended implementation order after approval
1. Hidden-information contract (§9) — unblocks claim/negotiation/showdown redaction; custody portion **FROZEN 2026-12-09**.
2. **Final Showdown resolution** — **APPROVED 2026-12-09** (D-6/S-1…S-6/E4/E5); unblocks game completion.
3. Negotiation — **APPROVED 2026-12-09** (D-1/N-1…N-14); now precedes random events in recommended order.
4. Random events (D-3 + D-10).
5. `restartV2` (R-1…R-6).
6. Ability/challenge corrections (D-8, D-9) + visibility finalization (D-2, D-4).
7. Batch verification (determinism, invariants, simulation) — then server/web integration.

---

**No engine source, tests, configuration, server or frontend was modified. No mechanic implemented.

**Update 2026-12-09 (Batch 2I):** D-6 (with S-1…S-6/E4/E5) and D-1 (with N-1…N-14) are **OWNER-APPROVED** and are recorded in §1 and §3 above. D-3, D-7, D-8, D-9, D-2-format, D-5, A6, R-1…R-6 and D-4-inspection remain open or deferred. This file is PROPOSED and requires owner approval before use.

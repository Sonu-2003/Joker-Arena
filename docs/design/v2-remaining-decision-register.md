# Joker's Table v2 — Remaining Decision Register

**Status:** LIVE DECISION REGISTER. **Updated Batch 2I (2026-12-09).**
Final Showdown and Negotiation are **owner-approved**; Random Events are **proposed**; Restart/rematch
and Joker inspection are **deferred**. **Scope:** design documentation only; no mechanic implemented.

**Status vocabulary:** **APPROVED** · **PROPOSED** · **DEFERRED** · **CONTRADICTORY**.

> **Implementation status (2026-12-12, v2 integration):** the v2 engine and its server/web
> integration are implemented: v2 full loop (draw → match/discard → claims/challenges → deferred
> negotiation → victory/showdown), Joker custody, redaction, reconnect and stale-action rejection.
> Engine suite: 158 tests; server suite: 31 tests (four-player start, full terminal game, spectator
> privacy, negotiation privacy, stale/duplicate actions, reconnect grace). Negotiation and the Final
> Showdown follow the approved contract above.
>
> **Still unimplemented / unresolved (deliberately not invented):** Random Events (D-3
> CONTRADICTORY, D-10 PROPOSED — no catalogue, triggers, effects or RNG draw point; `EVENT_APPLIED`
> payloads stay `{}`), D-8/D-9 closure (cost gating only, no per-turn resolution-ability flag), the
> D-4 Influence-paid inspection variant, and R-1…R-6 restart/rematch. D-5 is implemented as 4–8
> players with a UI default of 6; no alternate player-count ruling was approved. A displayed turn
> deadline is not enforced by an automatic forfeit rule (only the reconnect grace forfeits).

**Purpose:** one concise index of every gameplay decision, its status, and what it gates. It records what
exists in code today so no open item is mistaken for an approval, and it does **not** invent approvals.

**Canonical references (do not duplicate):**
- Joker custody disclosure (D-4) — **FROZEN**: `v2-hidden-information-contract.md` §0.
- Named claim card lifecycle (D-2) — **FROZEN/approved**: `v2-hidden-information-contract.md` §7 C4.
- Detailed decision text: `v2-critical-decisions.md`, `v2-implementation-spec.md`, `phase0-design-lock.md`,
  `spec-v22.md`, `v2-hidden-information-contract.md`, `v2-owner-decision-review.md`.

> **Provenance note:** this register supersedes the Batch 2G “outstanding” framing. The Batch 2G decision
> questions and recommendations are retained below; statuses are updated in place. Nothing previously
> approved or frozen is reopened.

> **Historical sources:** `phase0-design-lock.md` and `spec-v22.md` retain **Pending** wording for the
> decisions later approved in Batch 2I; those statuses are historical provenance and are not rewritten here.

---

## Owner approvals recorded 2026-12-09 (Batch 2I)

### Final Showdown — APPROVED

D-6 and S-1 through S-6, plus E4/E5, are **OWNER-APPROVED** as the executable Final Showdown contract.

| ID | Approved value |
|---|---|
| **D-6** | Adopt S-1…S-6 as the executable Final Showdown contract. |
| **S-1** | A tie ends the game with `DRAW`. No automatic internal rematch. |
| **S-2** | Equal rank means rank only, irrespective of suit. |
| **S-3** | Both contenders submit secret choices independently; neither choice is revealed until both have submitted. |
| **S-4** | A forfeit after showdown begins ends with `SHOWDOWN`; Joker custody transfers to the surviving contender. |
| **S-5** | The Joker holder may select the Joker; the Joker beats every standard card; if both selections are equivalent under the comparison rules, the Joker holder wins. |
| **S-6** | No card loss and no Resolve expenditure during showdown selection or comparison. |
| **E4** | Eliminated players and spectators see no secret selections before the reveal. |
| **E5** | Revealed selections remain publicly available in the terminal game record. |

### Negotiation — APPROVED

D-1 and N-1 through N-14 are **OWNER-APPROVED**. They are **not implemented** in this batch.

| ID | Approved value |
|---|---|
| **D-1** | Charge 1 Influence at proposal; no refund on decline/expiry/cancel; one proposal per player per turn. |
| **N-1** | Strict 1-for-1: the proposer names one of their own offered cards and requests one target card. |
| **N-2** | On acceptance the target supplies the return card; the accept action carries the target's chosen `returnCardId`, validated at execution. |
| **N-3** | No refund on decline, expiry, or cancellation. |
| **N-4** | Expiry at the end of the proposer's turn (turn-based, not wall-clock). |
| **N-5** | Reserve both offered and requested cards at proposal; reserved cards cannot be discarded or played (including abilities) until the proposal resolves. |
| **N-6** | **Sequential:** at most one open proposal per player pair; multiple distinct pairs may be open simultaneously. |
| **N-7** | Participant-only until accepted; declined/expired proposals stay participant-private; an accepted `EXCHANGE` publishes its occurrence and participants. |
| **N-8** | Revalidate Influence at execution; if the proposer has <1 Influence the proposal fails and is cancelled without refund. |
| **N-9** | Reservation blocks discard/ability/steal; any forced removal invalidates and cancels the proposal with no partial rollback. |
| **N-10** | Post-judgement, pre-victory, active player only. Do **not** enter a blocking `AWAITING_NEGOTIATION` phase. |
| **N-11** | Exactly one card per side; the Joker cannot be offered or requested; a Joker-only holder cannot negotiate. |
| **N-12** | Claim judgement completes first, then negotiation, then victory checking. |
| **N-13** | No self-target. |
| **N-14** | On invalidation, cancel the proposal and release reservations; no Influence refund; no card movement (nothing executed). At acceptance the swap is atomic. |

---

## Frozen / closed — do not reopen

- D-4 holder identity private; transfer identities hidden; **custody disclosure (normal completion only,
  `ABANDONED`/unknown hidden)** — owner-approved 2026-12-08, frozen 2026-12-09.
- D-2 named-card lifecycle (hidden while active, public at judgment) — owner-approved 2026-12-08.
- Contract items recorded APPROVED in `v2-hidden-information-contract.md`: A2 (opponent hands hidden),
  A5 (discard public), A7 (elimination public), C1/C2 (claim existence/claimant public), C5 (challengers
  public), C6 (judgment outcome public), G1/G2 (seed commit/reveal), F1 (event occurrence public),
  F2 (event effects public — principle only), E1–E3 (showdown secrecy/simultaneous reveal/own choice).

---

## A. Negotiation — APPROVED (implementation pending)

**Source detail:** `v2-critical-decisions.md` §1; `v2-implementation-spec.md` §5; `spec-v22.md` §2.6.
**Existing implementation:** negotiation types and `AWAITING_NEGOTIATION` phase exist, but there is **no**
negotiation action, cost constant, reducer branch, reservation, or expiry. `NEGOTIATION_PROPOSED` and
`EXCHANGE` redact to `{}` (fail-closed). Approved values are recorded above.

**Contradictions recorded (not silently resolved):**
- **N-6** — `spec-v22.md` §2.6 says "multiple simultaneous proposals permitted," while edge 21 says
  "sequential, each costs." The owner chose **sequential**; this is an explicit override of the
  simultaneous wording for the v2 implementation.
- **N-10** — the `AWAITING_NEGOTIATION` phase is declared in `V2Phase`, but the owner chose **no blocking
  negotiation phase**. The phase remains declared but must not be entered.
- **D-1** — v2.2 §2.4/§2.6 specify the cost while Phase 0 marked it Pending; now closed by owner approval.

| ID | Status |
|---|---|
| D-1, N-1…N-14 | **APPROVED (2026-12-09)** |

**Implementation note (Batch 2K.2) — deferred consent, resolved interpretation:**
N-2/N-8/N-14 use the phrase "at execution". Read together with N-10, N-12, edge 4 and edge 37
(`spec-v22.md`) and the frozen core loop (`phase0-design-lock.md` §4.2: "resolution (abilities, claim
judgment) → negotiation execution → victory check"), "execution" is the *post-judgement negotiation
execution step*, not the target's response action. Implemented as:
- `RESPOND_NEGOTIATION ACCEPT` validates the return card and records consent (`CONSENTED`); it moves no
  cards and emits no public `EXCHANGE`.
- After `judgeClaim`, `executeConsentedNegotiations` revalidates (N-8/N-9) and performs the atomic swap,
  marking `ACCEPTED` and emitting the public `EXCHANGE`.
- `PENDING` and `CONSENTED` are both open for reservation, pair-limit and turn-limit purposes; decline,
  expiry, cancellation and showdown/game-over cleanup release them. `AWAITING_NEGOTIATION` stays unused.
This resolves the wording as an interpretation of the approved decisions; no new decision was made and
no contradiction remains.

---

## B. Random events — PROPOSED (not approved)

**Source detail:** `v2-critical-decisions.md` §2; `v2-implementation-spec.md` §6; `spec-v22.md` §2.7.
**Existing implementation:** only the `EVENT_APPLIED` event type exists. No catalogue, trigger, effect,
targeting, duration, or RNG draw point. `EVENT_APPLIED` redacts to `{}` (fail-closed).

**Contradiction:** `spec-v22.md` §2.7 claims an "actual catalogue, curated" but lists only category names,
and `phase0-design-lock.md` marks D-3/D-10 **Pending**. This remains **CONTRADICTORY** until the catalogue
is ratified.

| ID | Status | Note |
|---|---|---|
| **D-3** | **CONTRADICTORY** | Seeded-deck intent exists; selection timing/frequency unimplemented and disputed. |
| **D-10** | **PROPOSED** | Full proposed catalogue is in §B1 below; names alone are **not** approved mechanics. |
| **F3** | **PROPOSED** | Public seat identities, hidden card identities. |
| **F4** | **PROPOSED** | Fail-closed: all event payloads public; private payloads require a later ruling. |

### B1. Proposed event catalogue (PROPOSED — not approved)

**Common rules (also proposed):** after each completed round (all active seats have taken a turn) the
engine draws one event from a seeded event deck using the existing `SeededRng` cursor on the single game
stream; no event on the first round; no event during showdown; at most one event per round; events are
ignored after `GAME_OVER`; events resolve at a clean boundary and never grant Resolve; any forced discard
excludes the Joker; no event may move or expose Joker custody. Proposed deck: a balanced multiset (for
example, two copies of each of the six events). Target selection is deterministic (the active player, or
an explicit player choice); no event uses a second random target roll.

| ID | Trigger | Eligible target | Exact effect | Duration | Stacking | Joker interaction | RNG |
|---|---|---|---|---|---|---|---|
| **BOUNTY** | Round boundary draw | Active player | Active player gains +1 Influence (cap 3). | Instant | None | No interaction | Event-deck draw only |
| **DEBT** | Round boundary draw | Active player | Active player loses 1 Influence (floor 0). | Instant | None | No interaction | Event-deck draw only |
| **GUARD** | Round boundary draw | Active player | Active player's next forced discard this turn may exclude one non-Joker hand card. | Until end of current turn | Non-stacking; refresh only | Cannot protect the Joker (already excluded) | Event-deck draw only |
| **WARD** | Round boundary draw | Active player | Active player is immune to Influence loss. | Until start of the target's next turn | Non-stacking; refresh only | No interaction | Event-deck draw only |
| **COURT** | Round boundary draw | Active player chooses one other ACTIVE seat (deterministic; sole opponent if only one) | Chosen seat loses 1 Influence (floor 0). | Instant | None | No Joker-custody interaction | Event-deck draw only; no random target |
| **FATE** | Round boundary draw | Active player | No resource/card change; turn order skips the next ACTIVE seat, advancing one extra position at the next turn boundary. | Affects the immediately following turn start only | None | No interaction | Event-deck draw only |

> The six effects above are **illustrative proposed minimums**. The owner must ratify, replace, or reject
> them; the names alone are not approved mechanics.

---

## C. Final Showdown — APPROVED (implemented)

**Source detail:** `v2-critical-decisions.md` §3; `v2-implementation-spec.md` §7; `spec-v22.md` §2.1;
`v2-hidden-information-contract.md` §7 E.
**Existing implementation (Batch 2J):** complete lifecycle. Exactly two ACTIVE seats enter `SHOWDOWN_SETUP`
(`pending`/claim cleared, `SHOWDOWN_STARTED` emitted); contenders submit secret choices independently via
`SUBMIT_SHOWDOWN_CHOICE` (server-held, revealed only when both submitted); the comparison resolves rank-only
with Joker-holder advantage (S-5), a tie ends as `DRAW` (S-1), and a showdown victory ends `SHOWDOWN`. A
contender forfeit during the showdown ends `SHOWDOWN`, transferring Joker custody to the survivor (S-4).
`SHOWDOWN_RESOLVED` carries the revealed choices; `SHOWDOWN_REVEAL`/`RESOLVE`/`END` remain declared phases
that a single atomic resolution passes through. No card loss or Resolve spend occurs (S-6).

| ID | Status | Approved value |
|---|---|---|
| **D-6** | **APPROVED (2026-12-09)** | Adopt S-1…S-6 as the executable contract. |
| **S-1** | **APPROVED** | Tie → `DRAW`; no automatic internal rematch. |
| **S-2** | **APPROVED** | Equal rank = rank only. |
| **S-3** | **APPROVED** | Independent simultaneous secret choices; reveal only when both submitted. |
| **S-4** | **APPROVED** | Forfeit after showdown begins ends `SHOWDOWN`; Joker transfers to survivor. |
| **S-5** | **APPROVED** | Holder may select Joker; Joker beats standard; equivalent selections → holder wins. |
| **S-6** | **APPROVED** | No card loss, no Resolve spend. |
| **E4** | **APPROVED** | Eliminated/spectators see nothing before reveal. |
| **E5** | **APPROVED** | Revealed selections remain public in the terminal record. |

---

## D. Restart / rematch — DEFERRED

**Source detail:** `v2-critical-decisions.md` §4; v1 `restartGame` precedent.
**Existing implementation:** `restartV2` is **absent** (not exported); `V2RestartOptions`/`V2RestartResult`
types exist but no reducer path or `REMATCH_STARTED` emission. **Deferred to server/multiplayer integration.**

| ID | Status |
|---|---|
| R-1…R-6 | **DEFERRED** |

---

## E. Ability / challenge corrections — PROPOSED (closure recommended)

**Source detail:** `v2-critical-decisions.md` §5; `v2-implementation-spec.md` §8; `spec-v22.md` §2.3/§2.5.
**Existing implementation:** D-7 magnitudes implemented as L-4 constants; D-8 **not enforced**; D-9 is one
challenge per seat per claim with multiple distinct challengers allowed.

| ID | Status | Closure recommendation |
|---|---|---|
| **D-7** | **PROPOSED** | Close as final implementation constants (L-4); balance tuning deferred to Phase 3. |
| **D-8** | **PROPOSED** | Close as cost-gating only: no per-turn resolution-ability flag; Queen→Jack allowed. *(Alternative: enforce a binding one-flag limit.)* |
| **D-9** | **PROPOSED** | Close as current behaviour: multiple distinct challengers allowed; one per seat per claim; each pays; judged together. |

**Contradiction recorded:** D-8 — `spec-v22.md` §2.3 states "at most one resolution-level ability play per
turn" while `phase0-design-lock.md` leaves disposition pending and the code does not enforce it.

---

## F. Other remaining rules and privacy decisions — PROPOSED / DEFERRED

**Source detail:** `v2-critical-decisions.md` §5 (D-2/D-4/D-5); `v2-hidden-information-contract.md` §7.

| ID | Status | Closure recommendation / note |
|---|---|---|
| **D-2 (broader format)** | **PROPOSED** | Close as open public claims; named-card lifecycle already frozen. |
| **D-4 (inspection variant)** | **DEFERRED** | No Influence-paid inspection action in the first engine; additive later. |
| **D-5** | **PROPOSED** | Close as 4–8 players, default 6 (code already enforces min 4 / max 8). |
| **A1** | **PROPOSED** | Confirm owner-only hand during play; reveal at `GAME_OVER`. |
| **A3** | **PROPOSED** | Confirm hand counts public. |
| **A4** | **PROPOSED** | Confirm drawn card drawer-only; public via discard/match. |
| **A6** | **PROPOSED** | Confirm resources private during play and after `GAME_OVER`. |
| **C3** | **PROPOSED** | Confirm claim type public. |
| **C7** | **PROPOSED** | Confirm judged-claim events retained public. |
| **G3** | **PROPOSED** | Confirm all hands revealed only at `GAME_OVER`. |
| **G4** | **PROPOSED** | Confirm spectators receive the same post-game disclosure as players. |

---

## Implementation readiness order

Showdown is no longer a design blocker; it is now the **first implementation task** because the engine
currently cannot terminate a 2-active game. Negotiation is approved but implementation-pending; events
remain unapproved.

1. **Implement Final Showdown** (D-6/S-1…S-6, E4/E5) — unblocks game completion.
2. **Implement Negotiation** (D-1/N-1…N-14) — approved, state model still to be built.
3. **Resolve/implement Random Events** (D-3 is still CONTRADICTORY; D-10 PROPOSED).
4. **Close/implement D-8 and D-9** (PROPOSED closure recommendations); D-7 at balance time.
5. **Confirm remaining privacy** (D-2 format, D-5, A1/A3/A4/A6/C3/C7/G3/G4).
6. **Restart/rematch and inspection** (DEFERRED) at server/multiplayer integration.
7. **Batch 3 verification** — determinism, invariants, simulation, full redaction matrix.

**Status summary:** APPROVED — Final Showdown (D-6/S-1…S-6/E4/E5) and Negotiation (D-1/N-1…N-14).
PROPOSED — D-10, F3, F4, D-7, D-8, D-9, D-2 format, D-5, A1/A3/A4/A6/C3/C7/G3/G4.
DEFERRED — R-1…R-6, D-4 inspection. CONTRADICTORY — D-3.

# Joker's Table v2 — Proposed Implementation Specification

**Status:** PROPOSED — reconciliation draft for owner approval, with four OWNER-APPROVED visibility rulings recorded 2026-12-08 (§4.4). The D-4 Joker custody-disclosure contract is additionally **FROZEN** (disclosure scope clarified 2026-12-09; canonical `v2-hidden-information-contract.md` §0). This document does **not** approve any other pending decision and does **not** authorize implementation.
**Prepared:** 2026-12-08
**Repository:** `D:\Joker-Arena`
**Branch:** `redesign/gameplay-v2`
**HEAD:** `f397b71914149f0878a9c7c83c90d718b24498da`
**Ruleset baseline named by the owner:** Gameplay Redesign v2.2

> **Reading rule:** where this document says **BLOCKED**, no implementable ruling exists. Where it says **Contradictory**, the source documents disagree with each other and the owner must choose. No value has been invented, inferred, or silently promoted from a recommendation.

---

## 1. Purpose and scope

This specification is the proposed single home for:

1. The authoritative v2 rules that are already frozen.
2. The decision register D-1 through D-10.
3. The negotiation rulings N-1 through N-14.
4. Random-event rules.
5. Final Showdown rules.
6. The hidden-information (redaction) contract.
7. The verified implementation baseline and proposed build order.

It is a **reconciliation artifact**, not a new ruleset. It preserves the original design documents and records their conflicts rather than resolving them.

### 1.1 What this document may not be used for

- It may not be cited as owner approval.
- It may not be used to justify implementing negotiation, random events, showdown resolution, or v2 server/frontend integration.
- It may not replace `spec-v22.md`, `phase0-design-lock.md`, `phase1-design.md`, `phase2-design.md`, `roadmap.md`, or `v21-ruleset.md`.

### 1.2 Authority order (from the owner authorization message)

1. Gameplay Redesign v2.2 — canonical gameplay rules.
2. Phase 0 — design locks and decision register.
3. Phase 1 — v2 engine architecture.
4. Phase 2 — mechanic specifications.
5. Original v1 implementation and documentation — legacy reference only.

v2.2 takes precedence where v1 conflicts. The authorization message itself sits in the temp workspace (`user-messages.md`, seq 574) and is **not committed**.

---

## 2. Source inventory

### 2.1 Committed sources

| Document | Bytes | SHA-256 |
|---|---:|---|
| `docs/design/batch0-reconciliation.md` | 93,272 | `D24960DCDDB3CDFAA3EB9212314A313EB666FFEE85D7DDF77B62A0301ACC580D` |
| `docs/design/phase0-design-lock.md` | 10,267 | `218AE1AEE69A1CC090AF97E1B62A86A974484D10D15C8C21628F378978946AC0` |
| `docs/design/phase2-design.md` | 8,307 | `1960C17EEE4EADA71E5458BD2518E4FDF30C21247A9157AEBCDB4C496C2739FD` |
| `docs/design/spec-v22.md` | 15,762 | `AB562DA66EB53B177A992D4CBC69406C1DCC2C51444991FE43FE18CDBC809A5F` |
| `docs/design/v21-ruleset.md` | 17,105 | `276DFAC8F6E00F6929B05BA4B84CE802817D2DF84EB216DBDF7550B425B27B13` |

### 2.2 Recovered but uncommitted sources

Byte-exact copies were preserved at `C:\Users\hp\AppData\Local\Temp\opencode\design-preserved-20261208\`.

| Document | Bytes | SHA-256 |
|---|---:|---|
| `roadmap.md` | 21,443 | `08803AF0076220146F89E4738FC63BE244391418D4320FC6CC2BEFF08DB66F2E` |
| `phase1-design.md` | 9,963 | `A10D70E45E7F3FD83C875006A9F4B6C342A71D9F19F5B786BF7A0D332E992AF1` |
| `v2-audit.md` | 23,113 | `861E2FC9A9CDE7B493BFE0ADC78C820469F78DE16C67AD848791098C170306F0` |
| `batch0-reasoning.md` | 14,898 | `F8969B4A17F58996F5927BFF8A7EB0174A89652E8FF2D5172B8BD6D3CF8E15EA` |

### 2.3 Known source-quality defects

- `batch0-reconciliation.md` is a concatenated transcript containing raw markers such as `===== seq=422 ... =====`; it is an archive, not a controlled specification.
- The four files in §2.2 are absent from version control even though committed documents cite the roadmap and Phase 1 design as approved inputs.
- No committed canonical implementation specification exists. This document is the proposed replacement, but it is not yet approved.

---

## 3. Already-frozen rules (explicitly approved)

These are the only gameplay values the committed documents label **frozen/locked**, and the owner authorization explicitly approves Phase 0. They are recorded here as implementation constants.

| ID | Rule | Frozen value | Source |
|---|---|---|---|
| L-1 | Resource starts/caps | Resolve 2 (cap 2); Influence 3 (cap 3) | `phase0-design-lock.md` §3.1 |
| L-2 | Resource refresh | No passive regen; true claim restores Resolve; events may grant Influence | §3.1 |
| L-3 | Ability Resolve costs | Ace 1, Queen 1, Jack 1, King 2 | §3.1 |
| L-4 | Judgement outcomes | True → claimant Resolve +1 (cap 2); false → claimant Influence −1 (floor 0), challenger Influence +1 (cap 3) | §3.1 |
| L-5 | Joker immunity/custody | Holder immune to zero-card elimination; post-Joker discard after victory check; coda retained | §3.1 |
| L-6 | Showdown Joker advantage | First-resolution priority + tie-break victory for the holder | §3.1 |
| L-7 | Base-loop independence | Mandatory draw/resolve never costs resources; zero-resource play always legal | §3.1 |

Additional rules explicitly stated as resolved in v2.2:

- 53-card deck (52 + Joker); five-card hands; Joker seeding.
- Victory conditions: `LAST_WITH_JOKER`, `SHOWDOWN`, `DRAW`, `ABANDONED`.
- Claims/challenges: no withdrawal once challenged; challenge costs 1 Influence; judgement at resolution completion using the final action; judgement void if the claimant is eliminated first.
- Negotiation intent: one target, Influence 1, card-for-card, Joker excluded, one outstanding exchange per pair per turn, cancel on elimination, rollback on invalidation.
- Random events: curated seeded deck on the same RNG stream; `BOUNTY`, `DEBT`, `GUARD`, `WARD`, `COURT`, `FATE`.
- Joker custody: deck-draw → holder; hand-draw theft → prior holder eliminated (`JOKER_TAKEN`); forfeit/disconnect/kick transfer paths; ability/event Joker effects excluded.

**Caveat:** “resolved in v2.2” is not the same as “formally closed in the Phase 0 register.” The contradictions in §4 exist precisely because the two sources disagree.

---

## 4. Decision register D-1 through D-10

### 4.1 Status legend

| Code | Meaning |
|---|---|
| **1 — Explicitly approved** | Frozen/locked in a committed document and covered by the owner's approval of that document set. |
| **2 — Approved in principle, not formally recorded** | The design text recommends or describes it, and the owner approved the design package generally, but no per-decision reconciliation record closes it. |
| **3 — Unresolved** | Only a recommendation or open question exists; no finalized value. |
| **4 — Contradictory** | Two committed sources state incompatible statuses or values. |

Originally no D-item below was classified **1**. **Update 2026-12-08:** D-2 (named-card lifecycle)
and D-4 (holder/transfer/custody visibility) were explicitly owner-approved; see §4.4.
**Update 2026-12-09 (Batch 2I):** D-1 and D-6 (with S-1…S-6/E4/E5) are owner-approved; D-7/D-8/D-9
remain proposed pending owner confirmation; D-3/D-10 remain contradictory/proposed; R-1…R-6 are
deferred. See `v2-remaining-decision-register.md`.

### 4.2 Matrix

| ID | Existing approved wording | Current implementation assumption | Explicit approval evidence | Final status | Remaining ambiguity | Implementation consequence |
|---|---|---|---|---|---|---|
| **D-1** | **Owner-approved 2026-12-09 (Batch 2I):** charge 1 Influence at proposal; no refund on decline/expiry/cancel; one proposal per player per turn. Historical: v2.2 §2.4/§2.6 specified the cost; Phase 0 §3.2 marked it Pending. | None. No negotiation action, cost constant, or reducer branch exists yet. | **Owner ruling 2026-12-09** (see `v2-remaining-decision-register.md`). | **1 — Explicitly approved (2026-12-09)** | None for the cost model; implementation remains pending. | Negotiation may now be implemented. |
| **D-2** | Named-card lifecycle **owner-approved 2026-12-08**: hidden while the claim is active, public at judgment and thereafter, never exposed through unrelated events. Broader claim format still has no approved wording (v2.1 §4 recommends open public claims; v2.2 §2.5 describes behaviour only). | Claims implemented as **open public** claims; three types; `CLAIM_MADE` is `PUBLIC`; `v2redact.ts` hides `cardId` while the claim is active and publishes it in `CLAIM_JUDGED`, keeping `drawnCard` private. | **Owner ruling 2026-12-08** for named-card lifecycle (see §4.4). | **1 — Explicitly approved** for named-card lifecycle; **3 — Unresolved** for broader claim format | Claim format (open/private/action-expressed); challenge visibility. | Named-card lifecycle implemented; claim-format implementation remains provisional. |
| **D-3** | No approved wording for selection beyond “seeded event deck” recommendation. v2.2 §2.7 claims an “actual catalogue, curated” but lists only six category names. Phase 0 §3.2 marks **Pending**. | None. Only the `EVENT_APPLIED` event type exists. | None. | **4 — Contradictory** (v2.2 claims a catalogue; no entries exist; Phase 0 pending) | Selection source, RNG stream sharing, trigger points, frequency cap. | Events cannot be implemented. |
| **D-4** | Holder/transfer/custody visibility **owner-approved 2026-12-08** (disclosure scope clarified 2026-12-09): holder identity private; transfers announced with all identities hidden; full chronological custody history revealed only after a **normally completed** game (`LAST_WITH_JOKER`/`DRAW`/`SHOWDOWN`), never after `ABANDONED`. Inspection-action variant still has no approved wording (v2.1 §4). | `jokerHolderSeat` is stored; no v2 inspection action; `v2redact.ts` hides holder from non-holders and **does not expose `JOKER_TRANSFERRED.fromSeat`**; the complete custody history is stored and disclosed only at a normally completed `GAME_OVER`; `ABANDONED` withholds it. | **Owner ruling 2026-12-08**, clarified and frozen 2026-12-09 (see §4.4; canonical `v2-hidden-information-contract.md` §0). | **1 — Explicitly approved & FROZEN** for holder/transfer/custody visibility; **3 — Unresolved** for the investigation-action variant | Whether an Influence-paid inspection action exists. | Redaction is finalized for visibility; inspection-action implementation remains provisional. |
| **D-5** | v2.2 §1 says 4–8 players, default 6, and explicitly says values “remain proposed and are flagged for approval.” Phase 0 §3.2 marks **Pending**. | Enforced `minPlayers = 4`, `maxPlayers = 8`; `createV2Game` rejects fewer than 4. | None. General authorization does not close a value v2.2 labels proposed. | **3 — Unresolved** | Floor 4 vs legacy 3; default 6; max 8. | Code currently assumes 4. A different floor requires a config/test change. |
| **D-6** | **Owner-approved 2026-12-09 (Batch 2I):** adopt S-1…S-6 as the executable Final Showdown contract. Historical: v2.2 §2.1 gave a “complete” spec; Phase 0 §3.2 marked it Pending final wording. | Entry only: 2 active → `SHOWDOWN_SETUP`; pending/claim cleared; `SHOWDOWN_STARTED` emitted. No reveal/resolve/end/tie/rematch. | **Owner ruling 2026-12-09** (S-1…S-6 adopted; see `v2-remaining-decision-register.md` §"Final Showdown — APPROVED"). | **1 — Explicitly approved (2026-12-09)** for the adopted executable contract; historical wording retained. | None for the adopted values; implementation remains pending. | Showdown resolution is now a design-approved work item. |
| **D-7** | Phase 0 §3.1 **L-4** freezes true +1 Resolve (cap 2), false claimant −1 Influence (floor 0), challenger +1 Influence (cap 3). Phase 0 §3.2 **D-7** marks magnitudes **Pending**. | Implemented exactly as L-4: constants and `judgeClaim()`. | L-4 is explicitly frozen and covered by the owner's Phase 0 approval. D-7 says pending. | **4 — Contradictory** (L-4 frozen vs D-7 pending) | Whether L-4 is final for implementation or still a Phase 3 balance value. | Code already encodes L-4. If treated as balance-tunable, values must be centralized. |
| **D-8** | v2.2 §2.3 states “at most one resolution-level ability play per turn (design decision).” Phase 0 §3.3 marks **Pending user disposition**. | **Not enforced.** No per-turn resolution-ability marker. Multiple Queens are possible; Queen→Jack is possible. Ace+Queen ordering works via phases. | None for disposition. | **4 — Contradictory** (v2.2 states a decision; Phase 0 says pending disposition) | Whether the limit is binding; whether it covers Ace/Queen/Jack only; how Queen→Jack is treated; enforcement point. | If binding, the reducer needs a new guard and tests. |
| **D-9** | v2.2 §2.5 states “one per claim per claimant per turn (design decision).” Phase 0 §3.3 marks **Pending user disposition**. | Implemented: one challenge per seat per claim; multiple distinct challengers allowed via `claim.challengers`. | None for disposition. | **4 — Contradictory** (v2.2 states a decision; Phase 0 says pending disposition) | Whether multiple distinct challengers are allowed; whether all challengers pay and are judged together. | Code already assumes multiple distinct challengers. |
| **D-10** | No approved wording. v2.2 §2.7 names `BOUNTY`, `DEBT`, `GUARD`, `WARD`, `COURT`, `FATE`; Phase 0 §3.3 says concrete entries **Pending**. | None. | None. | **3 — Unresolved** | Full catalogue: IDs, names, triggers, target selection, effects, durations, exclusions, frequency/pacing. | Events cannot be implemented. |

### 4.3 Register conclusions

- **2** of 10 decisions have an explicit owner-approved visibility ruling: D-2 (named-card lifecycle only) and D-4 (holder/transfer/custody visibility only).
- **1** is explicitly owner-approved as a package: D-6 (Final Showdown executable contract, adopted 2026-12-09).
- **1** is explicitly owner-approved: D-1 (negotiation cost model, 2026-12-09).
- **4** remain contradictory: D-3, D-7, D-8, D-9 — historical wording retained; disposition pending per Batch 2I.
- **2** remain fully unresolved: D-5, D-10. D-2 and D-4 are partially resolved (see §4.4).

**Update 2026-12-09 (Batch 2I):** D-6 (with S-1…S-6 and E4/E5) and D-1 (with N-1…N-14) are **owner-approved** and closed for design purposes; implementation remains pending. See `v2-remaining-decision-register.md`. No decision beyond the Batch 2I approvals is closed by this document.

### 4.4 Owner rulings recorded 2026-12-08

Status: **OWNER-APPROVED**. These four rulings supersede the corresponding PROPOSED recommendations in
`docs/design/v2-critical-decisions.md` and `docs/design/v2-hidden-information-contract.md`. They do not
approve any other line.

**Update 2026-12-09 (Batch 2I):** the following decisions were owner-approved in the Batch 2I owner
decision closure (design-only; no implementation):

- **D-6 / S-1…S-6 / E4 / E5 — APPROVED:** the Final Showdown executable contract is adopted as: tie →
  `GAME_OVER` with `endReason: 'DRAW'` (S-1); equal-rank = rank only (S-2); both contenders submit secret
  choices independently, revealed only when both have submitted (S-3); forfeit after showdown begins ends with
  `SHOWDOWN`, Joker custody transfers to the survivor (S-4); the Joker holder may select the Joker, which
  beats every standard card, with equivalent selections resolving to the holder (S-5); no card loss and no
  Resolve expenditure during showdown selection or comparison (S-6); eliminated players and spectators see no
  secret selections before the reveal (E4); revealed selections remain publicly available in the terminal game
  record (E5).
- **D-1 / N-1…N-14 — APPROVED:** the negotiation contract is adopted as: charge 1 Influence at proposal,
  no refund on decline/expiry/cancellation, one proposal per player per turn (D-1); strict 1-for-1
  propositions with the proposer naming one of their own cards and requesting one target card (N-1);
  acceptance carries the target's chosen `returnCardId`, validated at execution (N-2); reserve offered and
  requested cards at proposal, block discard/ability/steal until resolution, cancel with no partial rollback on
  forced removal (N-5); sequential proposals with at most one open proposal per player pair (N-6);
  participant-only visibility until acceptance; accepted `EXCHANGE` public for occurrence + participants, with
  exchanged card identities private (N-7/N-2); revalidate Influence at execution; expiry at proposer's turn end;
  post-judgement/pre-victory active-player window with no blocking negotiation phase; claim judgement before
  negotiation; no self-target (N-3…N-14).

The full decision tables with exact wording are in `docs/design/v2-remaining-decision-register.md`. These
approvals do not approve the broader claim format (D-2), the investigation-action variant (D-4), the player
count (D-5), random events (D-3/D-10/F3/F4), ability/challenge items (D-7/D-8/D-9), restart/rematch (R-1…R-6),
or post-game resource disclosure (A6).

| # | Decision | Ruling | Scope limit |
|---|---|---|---|
| 1 | D-4 holder identity | The current Joker holder's identity is **PRIVATE**. Only the current holder can identify themselves through game state; other active players and spectators never receive the holder's seat identity during an active game. | Visibility only; does not approve an inspection action. |
| 2 | D-4 transfer events | A Joker transfer is **publicly announced**, but **both player identities stay hidden**. Do not reveal `fromSeat`, `toSeat`, `previousHolderSeat`, or equivalents. The receiving player may receive their own holder information privately. The previous holder is never exposed. | Implemented: `JOKER_TRANSFERRED` exposes only the transfer reason; no participant identity. |
| 3 | D-4 post-game custody history | Reveal the **complete chronological Joker custody history** after a **normally completed** game, with all involved player identities. **Clarified and FROZEN 2026-12-09:** normal completion means `LAST_WITH_JOKER`, `DRAW`, or a normal `SHOWDOWN` victory; `ABANDONED` never discloses it. Never expose it prematurely. Canonical: `v2-hidden-information-contract.md` §0. | Terminal disclosure only; normal completion only. |
| 4 | D-2 named claim card | While a claim is active the named card is **hidden from other players**; at claim judgment it becomes **public** and remains public thereafter. Preserve existing claim-outcome and challenger visibility. Do not expose the card through unrelated events before judgment. | Named-card lifecycle only; does not close the broader claim format. |

Implementation consequence summary (updated by Batch 2E):

- `v2redact.ts` — keeps the holder-only gate on `jokerHolderSeat`; withholds `fromSeat`/`toSeat`/`previousHolderSeat` on Joker events from all non-receivers; publishes the claim `cardId` in `CLAIM_JUDGED` while keeping `CLAIM_MADE` hidden and `drawnCard` private; exposes a post-game custody-history timeline only at a normally completed `GAME_OVER` (`LAST_WITH_JOKER`/`DRAW`/`SHOWDOWN`) and withholds it for `ABANDONED` and unknown reasons (owner clarification 2026-12-09).
- Tests — active-player and spectator Joker-identity tests, a non-holder `fromSeat === null`/`toSeat === null` transfer assertion, a receiver-sees-own-identity assertion, a "named card hidden while active, public in `CLAIM_JUDGED`" test, and a "custody history absent during play, complete after normal game over" test, plus ABANDONED and unknown-reason fail-closed tests.

---

## 5. Negotiation rulings N-1 through N-14

### 5.1 What v2.2 actually commits to

`spec-v22.md` §2.6:

> Proposal: active player → one target; cost Influence 1; card-for-card mutual consent exchange (each ≥1 card; Joker excluded).
> Accept/reject/expiry; multiple simultaneous proposals permitted with per-pair limits; duplicate reservation prevented (one outstanding exchange per pair per turn); cancellation on elimination; resource availability at execution; Joker exclusion; rollback on invalidation; public/private information boundaries.

Edge cases: 20 (eliminated target illegal), 21 (multiple proposals sequential, each costs), 37 (exchange while claim pending → sequential), 42 (negotiator eliminated → cancel), 52 (duplicate reservation prevented).

### 5.2 Structural state gap

The current `V2Negotiation` type is:

```ts
{ proposalId, fromSeat, toSeat, offeredCards, status }
```

It cannot represent the specified transaction model because:

- It has no requested/return card, so “card-for-card” is only half-modelled.
- It has no expiry field.
- It lives in a single `pending` slot, so multiple simultaneous proposals are impossible.
- There is no per-pair or per-turn history.
- There is no reservation or rollback journal.

### 5.3 Matrix

**Update 2026-12-09 (Batch 2I):** all N-1…N-14 rows below are **OWNER-APPROVED**. The historical
"BLOCKED" markers are retained in the design-column wording for provenance and are superseded by the owner
approvals recorded in `v2-remaining-decision-register.md`. No recommendation was retroactively promoted.

| ID | Question | Design wording available | Status | Implementation consequence |
|---|---|---|---|---|
| **N-1** | Proposal structure: does the proposer name a requested card, or does the target choose what to return? Is it strictly one-for-one or multi-card? | “card-for-card mutual consent exchange (each ≥1 card)” | **APPROVED 2026-12-09 (Batch 2I)** — adopted: strict 1-for-1; proposer names one of their own cards and requests one target card. | The type must change before any action can be validated; this is now design-approved. |
| **N-2** | Acceptance payload: on accept, who supplies the return card, and when is it chosen? | None | **APPROVED 2026-12-09 (Batch 2I)** — adopted: accept carries the target's chosen `returnCardId`, validated at execution. | Needs a new action shape and validation; design-approved. |
| **N-3** | Refund policy: is the 1 Influence refunded on decline, expiry, or cancellation? | §2.4 treats proposal as an Influence loss; no refund wording | **APPROVED 2026-12-09 (Batch 2I)** — adopted: no refund. | Determines whether a refund path and event are needed; owner decided none are. |
| **N-4** | Expiry clock: turn deadline, fixed seconds, or end of proposer's turn? | “expiry” only | **APPROVED 2026-12-09 (Batch 2I)** — adopted: end of proposer's turn (turn-based, clock-free testable). | Determines whether expiry is time-based or turn-based and whether it is testable without a clock; owner decided turn-based. |
| **N-5** | Reservation: are offered cards locked at proposal or acceptance? Can the proposer still use them for abilities? | “duplicate reservation prevented” | **APPROVED 2026-12-09 (Batch 2I)** — adopted: reserve offered and requested cards at proposal; reserved cards cannot be discarded/played, including abilities, until resolution. | Determines whether hand mutations must check reservations; design-approved with reservation model. |
| **N-6** | Concurrency: can a target hold multiple live proposals? Simultaneous or strictly sequential? What order? | “multiple simultaneous proposals permitted” vs edge 21 “sequential” | **APPROVED 2026-12-09 (Batch 2I)** — adopted: sequential; at most one open proposal per player pair; multiple distinct pairs may be open. | The single `pending` slot must become a collection; design-approved. |
| **N-7** | Visibility: is a proposal public, participant-only, or revealed on acceptance? | “public/private information boundaries” only | **APPROVED 2026-12-09 (Batch 2I)** — adopted: participant-only until accepted; declined/expired proposals stay participant-private; accepted `EXCHANGE` public for occurrence + participants, exchanged card identities private. | Requires the hidden-information contract (§9); owner approved. |
| **N-8** | Resource revalidation: what if the proposer's Influence changes before acceptance? | “resource availability at execution” | **APPROVED 2026-12-09 (Batch 2I)** — adopted: revalidate at execution; if <1 Influence, proposal fails and is cancelled without refund. | Needs an execution-time check and failure mode; design-approved. |
| **N-9** | Card movement: what if an offered/reserved card is stolen or discarded before acceptance? | “rollback on invalidation” | **APPROVED 2026-12-09 (Batch 2I)** — adopted: reservation blocks discard/ability/steal; any forced removal invalidates and cancels the proposal with no partial rollback. | Needs invalidation triggers and rollback scope; design-approved. |
| **N-10** | Phase window: pre-draw, post-draw, post-resolution, or all? | Phase 0 §4.2 and edge 4 place negotiation after judgement and before victory; `AWAITING_NEGOTIATION` is never entered | **APPROVED 2026-12-09 (Batch 2I)** — adopted: post-judgement, pre-victory, active player only; no blocking negotiation phase. | Determines which phases accept the action and whether the phase is used; owner approved no blocking phase. |
| **N-11** | Card limits: upper bound per side? Can a Joker-only holder negotiate? | “each ≥1 card; Joker excluded” | **APPROVED 2026-12-09 (Batch 2I)** — adopted: exactly one card per side; no Joker; a Joker-only holder cannot negotiate. | Needs explicit minimum/maximum and Joker-only exclusion; design-approved. |
| **N-12** | Claim interaction: exact ordering when a claim is pending | Edge 37: “sequential ordering” | **APPROVED 2026-12-09 (Batch 2I)** — adopted: claim judgement completes first, then negotiation, then victory checking. | Needs a defined order and a test; design-approved. |
| **N-13** | Self-target: confirm negotiation cannot target the active player | Not stated | **APPROVED 2026-12-09 (Batch 2I)** — adopted: no self-target. | Needs confirmation; design-approved. |
| **N-14** | Rollback scope: Influence only, or Influence plus reservations/card offers? | “rollback on invalidation” | **APPROVED 2026-12-09 (Batch 2I)** — adopted: on invalidation, cancel + release reservations; no Influence refund; no card movement. At acceptance the swap is atomic. | Determines the transaction journal design; design-approved. |

**Negotiation verdict:** design-approved (Batch 2I owner approval). Implementation must not begin until the
Batch 2G verification suite is re-run against the approved contract and the implementation work itself is
started in a later batch.

**Implementation note (Batch 2K.2):** the negotiation contract is implemented with deferred consent. The
target's `RESPOND_NEGOTIATION ACCEPT` records consent (`CONSENTED`) only; the atomic swap and public
`EXCHANGE` execute after `judgeClaim` and before the victory check (`executeConsentedNegotiations`). This
reads N-2/N-8/N-14's "at execution" together with N-10/N-12, edge 4/37 and the frozen loop
(`phase0-design-lock.md` §4.2). See `v2-remaining-decision-register.md` §A for the resolved interpretation.

---

## 6. Random events

### 6.1 What is fixed

- Events are drawn from a curated seeded deck using the same deterministic RNG stream (`phase0` §2.4; `spec-v22.md` §2.7).
- Category names: `BOUNTY`, `DEBT`, `GUARD`, `WARD`, `COURT`, `FATE`.
- Events resolve at a clean boundary, not mid-resolution (edge 26).
- Events are ignored after game over (edge 15).
- Events may grant Influence (+1, cap 3) but may not grant Resolve (edge 38).
- Events that force a discard must exclude the Joker (edge 14).
- Event frequency is capped by design (edge 49).

### 6.2 What is BLOCKED

| Item | Status |
|---|---|
| Concrete event IDs, names, per-event effects | **BLOCKED (D-3, D-10)** |
| Trigger schedule (per turn, per round, on draw, on discard) | **BLOCKED** |
| Target selection for each event | **BLOCKED** |
| Duration and stacking rules | **BLOCKED** |
| Exact RNG draw point and cursor consumption | **BLOCKED** |
| Frequency cap value | **BLOCKED** |
| Interaction table with abilities, claims, Joker, showdown | **BLOCKED** |

**Events verdict:** not implementable.

---

## 7. Final Showdown

### 7.1 What is specified

From `spec-v22.md` §2.1 and `phase0-design-lock.md` §2.1:

- **Entry:** after resolution/elimination/victory check, when exactly 2 seats are ACTIVE and phase is not `GAME_OVER`.
- **Eligibility:** both contenders ACTIVE with ≥1 card; a Joker-only holder is eligible.
- **Phases:** `SHOWDOWN_SETUP` → `SHOWDOWN_REVEAL` → `SHOWDOWN_RESOLVE` → `SHOWDOWN_END`.
- **Setup:** each contender secretly selects one card from their own hand; server-held hidden state, redacted per viewer; Joker holder may select the Joker.
- **Reveal:** simultaneous public reveal.
- **Resolution:** uses revealed choices; Joker holder has first-resolution priority and tie-break victory.
- **Tie:** equal-rank selections → Joker holder wins; otherwise rematch/draw.
- **Forfeit:** remaining contender wins via survival path; Joker transfers if held by the forfeiter.
- **Resources:** secret choice does not spend Resolve (edge 50).
- **Entry while `AWAITING_DISCARD`:** resolve the discard first, then enter (edge 43).

### 7.2 Current implementation

- `enterShowdown()` sets `SHOWDOWN_SETUP`, clears `pending` and voids the claim, emits `SHOWDOWN_STARTED`.
- `SUBMIT_SHOWDOWN_CHOICE` records a contender's secret choice; the second submission opens the reveal and
  resolves atomically (Batch 2J). `SHOWDOWN_REVEAL`, `SHOWDOWN_RESOLVE`, `SHOWDOWN_END` remain declared
  phases that the single atomic resolution passes through.
- `V2ShowdownState` holds `contenders` and `secretChoices`.
- Resolution covers: rank-only comparison, Joker beats standard, equivalent selections → Joker holder,
  tie → `DRAW`, showdown victory → `SHOWDOWN`, and showdown forfeit → `SHOWDOWN` with custody transfer.
  No card loss or Resolve spend occurs (S-6).

### 7.3 APPROVED items and remaining ambiguity

**Update 2026-12-09 (Batch 2I):** the following FINAL SHOWDOWN items are **OWNER-APPROVED** and moved
out of the BLOCKED state:

| Item | Status |
|---|---|
| Tie: rematch vs `DRAW` (D-6 / S-1) | **APPROVED 2026-12-09** — tie → `GAME_OVER` with `endReason: 'DRAW'`; no automatic internal rematch. |
| Equal-rank definition (rank only vs rank+suit) (D-6 / S-2) | **APPROVED 2026-12-09** — equal rank means rank only. |
| Secret-selection timing (sequential vs simultaneous) (D-6 / S-3) | **APPROVED 2026-12-09** — both contenders submit independently; neither revealed until both have submitted. |
| Forfeit end reason (`LAST_WITH_JOKER` vs `SHOWDOWN`) (D-6 / S-4) | **APPROVED 2026-12-09** — forfeit after showdown begins ends with `SHOWDOWN`; Joker transfers to survivor. |
| Joker comparison + no card/resource loss (D-6 / S-5, S-6) | **APPROVED 2026-12-09** — holder may select Joker; Joker beats standard; equivalent selections → holder wins; no card loss, no Resolve spend. |
| Redaction of `secretChoices` before reveal (depends on §9) | **APPROVED 2026-12-09** — E4: eliminated players/spectators see no secret selections before reveal; E5: revealed choices remain public in terminal record. |

**Showdown verdict:** implemented (Batch 2J) against the owner-approved D-6/S-1…S-6/E4/E5 contract; entry,
secret submission, reveal gate, comparison, terminal reasons and forfeit custody transfer are in the engine.

---

## 8. Claims and challenges (implemented, but not fully approved)

This section records the current behaviour so the spec is complete; it does **not** approve the unresolved format/magnitude items.

| Rule | Current behaviour | Decision dependency |
|---|---|---|
| Claim types | `KEEP`, `DISCARD`, `DISCARD_TARGET` | D-2 |
| Declaration window | Before the mandatory draw | v2.2 turn sequence |
| Cost | 1 Influence | L-4/D-7 |
| Limit | One claim per turn | v2.2 edge 3 |
| Challenge cost | 1 Influence | L-4/D-7 |
| Challenge limit | One per seat per claim; multiple distinct challengers allowed | D-9 |
| Judgement timing | Resolution completion, using the final action after abilities | v2.2 §2.5 |
| True claim | Claimant Resolve +1 (cap 2) | L-4 vs D-7 |
| False claim | Claimant Influence −1 (floor 0); each challenger +1 (cap 3) | L-4 vs D-7 |
| Voiding | Game over or claimant elimination before judgement; Influence not refunded | v2.2 §2.5 |
| Visibility | Public claim and challenge events | D-2 |

---

## 9. Hidden-information (redaction) contract — PARTIALLY RESOLVED

> **Update (2026-12-08):** a v2 redaction module now exists at `packages/engine/src/v2/v2redact.ts`
> (implemented in the v2 redaction batch, HEAD `1796588`), so the historical sentence below — recorded
> before that module existed — is retained for context only. The contract is only **partially** closed:
> D-2 (named-card lifecycle) and D-4 (holder/transfer/custody visibility) are owner-approved (§4.4);
> D-6/S-3, N-7, and D-10 remain open. See `docs/design/v2-hidden-information-contract.md`.

**Update (2026-12-09, Batch 2G):** the D-4 custody-disclosure contract is **FROZEN** (normal completion
only; `ABANDONED` hidden; canonical `v2-hidden-information-contract.md` §0).

> **Update (2026-12-09, Batch 2I):** D-6/S-3 (showdown secrecy timing), N-7 (negotiation visibility), and
> the custody-frozen items are now closed by owner approvals; see §4.4 and `v2-remaining-decision-register.md`.

*Historical text (pre-redaction):* "No v2 redaction module exists (`packages/engine/src/v2/v2redact.ts` is absent). The design set scatters visibility intent across documents but never freezes a contract."

### 9.1 Scattered intent

| Information | Stated intent | Source |
|---|---|---|
| Own hand | Visible to owner only; counts public | `v21-ruleset.md` / `roadmap.md` |
| Discard | Public | `v21-ruleset.md` |
| Joker holder identity | Private, deduced; holder view/game over only — **owner-approved 2026-12-08** | `v21-ruleset.md`; §4.4 |
| Drawn card | Private to drawer | `v21-ruleset.md` |
| Resources | Private to owner | `roadmap.md` §4.3 |
| Claims | Public; named card hidden while active, public at judgment — **owner-approved 2026-12-08** | `roadmap.md` §4.3; §4.4 |
| Negotiations | Participant-scoped | `roadmap.md` §4.3 |
| Showdown choices | Server-held until reveal | `roadmap.md` §4.3; `spec-v22.md` §2.1 |

### 9.2 Why it is now PARTIALLY closed / still blocked

- **Update (2026-12-08):** D-4 and the D-2 named-card lifecycle are now owner-approved (§4.4).
- **Update (2026-12-09, Batch 2G):** the D-4 custody-disclosure contract is **FROZEN** (normal completion
  only; `ABANDONED` hidden; canonical `v2-hidden-information-contract.md` §0).
- **Update (2026-12-09, Batch 2I):** D-6/S-3 (showdown secrecy timing, adopted in the Final Showdown
  contract) and N-7 (negotiation visibility, adopted in the negotiation contract) are now **owner-approved**;
  implementation of the corresponding mechanics remains pending a later batch.

- A redaction layer exists (`v2redact.ts`) and is aligned with the owner D-2/D-4 rulings: `JOKER_TRANSFERRED` exposes no participant identity, the claim `cardId` is hidden while active and public in `CLAIM_JUDGED`, and `drawnCard` remains private. The complete Joker custody history is stored and disclosed only at a normally completed `GAME_OVER` (`LAST_WITH_JOKER`/`DRAW`/`SHOWDOWN`); `ABANDONED` and unknown reasons withhold it (frozen 2026-12-09; canonical `v2-hidden-information-contract.md` §0).
- There is still no committed event-visibility policy for `EVENT_APPLIED` (random events: D-3/D-10 remain
  open) and no committed policy for spectators during negotiation (N-7 adopted participant-only; spectator
  handling remains part of post-adoption implementation work).

**Redaction verdict:** the owner-approved D-2/D-4/D-6/N-7 items can be implemented; random events and
post-adoption implementation work remain pending. The custody contract is frozen.

---

## 10. Verified implementation baseline

Verified on 2026-12-08; the engine suite was re-verified on 2026-12-09 (Batch 2G) and again after the Final Showdown implementation (Batch 2J).

| Check | Command | Result |
|---|---|---|
| Engine tests | `npm run test -w @jokers-table/engine` | **125/125 passed** (14 files) — re-verified 2026-12-09 (Batch 2J; was 117/117) |
| Engine typecheck | `npm run typecheck -w @jokers-table/engine` | **Passed** (exit 0) — re-verified 2026-12-09 |
| Server tests | `npm run test -w @jokers-table/server` | **19/19 passed** (2 files) — re-verified 2026-12-09 |
| Server typecheck | `npm run typecheck -w @jokers-table/server` | **Passed** (exit 0) — re-verified 2026-12-09 |

### 10.1 Implemented v2 surface

| Area | State |
|---|---|
| Types/state/reducer/invariants | Implemented |
| Ace/King/Queen/Jack | Implemented; D-8 not enforced |
| Claims/challenges/judgement/voiding | Implemented; D-2 named-card lifecycle now owner-approved; D-2 format / D-7 / D-9 still open |
| Showdown entry | Implemented; exactly two ACTIVE seats enter `SHOWDOWN_SETUP` |
| Negotiation | Approved for implementation (D-1/N-1…N-14, **2026-12-09**); state model and actions not yet implemented |
| Random events | Event type only; design not approved (D-3/D-10 open) |
| Showdown resolution | Implemented (Batch 2J) — secret submissions, reveal gate, rank comparison, Joker-holder advantage, tie → `DRAW`, victory/forfeit → `SHOWDOWN` |
| v2 redaction | Implemented (`v2redact.ts`); aligned with owner D-2/D-4 rulings; custody history stored and disclosed only on normal completion (`LAST_WITH_JOKER`/`DRAW`/`SHOWDOWN`), withheld for `ABANDONED` (owner clarification 2026-12-09) |
| `restartV2` | Absent — deferred (R-1…R-6) |

### 10.2 Working tree after verification

The 2026-12-08 snapshot showed 22 entries, all under `node_modules` (Vitest cache). As of Batch 2G the
working tree intentionally carries the uncommitted Batch 2E/2F engine, test, and documentation changes;
verification only dirtied the Vitest caches, which were restored with a scoped
`git restore -- node_modules/.vitest-cache packages/engine/node_modules/.vite`. No unrelated project
file was modified by verification.

---

## 11. v1 preservation statement

- The v1 engine remains at `packages/engine/src/` and is still the package entry point.
- The server imports only the v1 engine.
- v2 remains isolated under `packages/engine/src/v2/`.
- No v1 file, test, or export was changed during reconciliation.

---

## 12. Proposed implementation order (subject to approval)

Implementation does not start at step 1; approval does.

1. **Owner closes the remaining open D-items and N-items in writing** — D-3, D-10, D-7, D-8, D-9, D-2 format, D-5, A6, R-1…R-6, D-4 inspection; D-1 and N-1…N-14 were closed by owner approval 2026-12-09.
2. **Approve and commit this specification** (after correcting any owner changes), plus decide the custody of the four uncommitted design artifacts.
3. **Design and approve the hidden-information contract** (§9), because claims, negotiation, Joker inspection, and showdown all depend on it — custody contract frozen 2026-12-09.
4. **Implement Final Showdown resolution** (approved D-6/S-1…S-6/E4/E5), including the selection action, reveal gate, comparison, and terminal reason.
5. **Implement negotiation** (approved D-1/N-1…N-14), including:
   - `PROPOSE_NEGOTIATION` / `RESPOND_NEGOTIATION`;
   - an approved cost/refund/expiry model;
   - a negotiations collection rather than the single `pending` slot;
   - per-pair/duplicate reservation;
   - cancellation/rollback;
   - redaction;
   - deterministic and invariant tests.
5. **Implement random events** after D-3/D-10 are closed.
6. **Implement Final Showdown resolution** after D-6 is closed.
7. **Add `restartV2`** if the Phase 1 API commitment is retained.
8. **Batch 3 verification** (determinism, invariants, simulation).
9. **Only then** server/frontend v2 integration.

Steps after step 1 are explicitly out of scope until approval; implementation has not started.

---

## 13. Owner approval checklist

The owner must supply a value/disposition for each line. **Update 2026-12-09 (Batch 2I):** D-1, N-1…N-14,
D-6 (with S-1…S-6/E4/E5) are marked approved above; implementation is still pending. Lines not marked below
remain require owner disposition; the approval markers do not authorize implementation.

### 13.1 Decisions

- [ ] D-1 negotiation cost and refund/charge timing
- [x] D-2 named-card lifecycle — **APPROVED 2026-12-08** (broader claim format still open)
- [ ] D-2 claim format (open/private/action-expressed) — still open
- [ ] D-3 event selection mechanics
- [x] D-4 holder/transfer/custody visibility — **APPROVED 2026-12-08**, custody-disclosure contract **FROZEN 2026-12-09** (inspection-action variant not ruled)
- [ ] D-4 Joker inspection / investigation variant — still open
- [ ] D-5 player floor/default/maximum
- [x] D-6 showdown executable contract — **APPROVED 2026-12-09** (adopt S-1…S-6; tie → `DRAW`; equal rank = rank only; simultaneous secret submission; forfeit ends `SHOWDOWN`; Joker holder may select Joker; no card loss/Resolve spend; E4/E5 approved). Implementation pending.
- [ ] D-7 claim magnitudes final vs balance-tunable
- [ ] D-8 single-resolution-ability rule
- [ ] D-9 multiple-challenge policy
- [ ] D-10 concrete event catalogue and pacing

### 13.2 Negotiation

- [x] D-1 negotiation cost and refund/charge timing — **APPROVED 2026-12-09** (charge at proposal; no refund; one proposal per player per turn)
- [x] N-1 proposal structure — **APPROVED 2026-12-09** (strict 1-for-1; proposer names one of their own cards and requests one target card)
- [x] N-2 acceptance payload — **APPROVED 2026-12-09** (accept carries target's chosen `returnCardId`, validated at execution)
- [x] N-3 refunds — **APPROVED 2026-12-09** (no refund on decline/expiry/cancel)
- [x] N-4 expiry — **APPROVED 2026-12-09** (end of proposer's turn)
- [x] N-5 reservation — **APPROVED 2026-12-09** (reserve offered+requested at proposal; reserved cards blocked until resolution)
- [x] N-6 concurrency/order — **APPROVED 2026-12-09** (sequential; at most one open proposal per player pair)
- [x] N-7 visibility — **APPROVED 2026-12-09** (participant-only until accepted; accepted `EXCHANGE` public for occurrence + participants, identities private)
- [x] N-8 resource revalidation — **APPROVED 2026-12-09** (revalidate at execution; fail without refund if <1 Influence)
- [x] N-9 card-movement invalidation — **APPROVED 2026-12-09** (reservation blocks discard/ability/steal; forced removal cancels with no partial rollback)
- [x] N-10 phase window — **APPROVED 2026-12-09** (post-judgement, pre-victory, active player only; no blocking negotiation phase)
- [x] N-11 card limits / Joker-only hands — **APPROVED 2026-12-09** (exactly one card per side; no Joker; Joker-only holder cannot negotiate)
- [x] N-12 claim interaction ordering — **APPROVED 2026-12-09** (claim judgement → negotiation → victory checking)
- [x] N-13 self-target — **APPROVED 2026-12-09** (no self-target)
- [x] N-14 rollback scope — **APPROVED 2026-12-09** (cancel + release reservations; no refund; no card movement; atomic swap at acceptance)

### 13.3 Cross-cutting

- [ ] Hidden-information contract (§9) — custody portion **FROZEN 2026-12-09**; remaining privacy items open
- [ ] Custody of `roadmap.md`, `phase1-design.md`, `v2-audit.md`, `batch0-reasoning.md`
- [ ] Whether `restartV2` remains in scope — **DEFERRED** (R-1…R-6)
- [ ] Whether this document is accepted as the canonical specification

---

## 14. Proposal status

- **Created:** `docs/design/v2-implementation-spec.md` (this file).
- **Modified:** none.
- **Deleted:** none.
- **Committed/pushed:** none.
- **Implementation started:** none.

**This document is a proposal. It is not approval. STOP and await owner disposition.**

**Update 2026-12-09 (Batch 2I):** design approvals were recorded against this specification (D-1; D-6 with
S-1…S-6/E4/E5; N-1…N-14) and are now owner-approved; the document still requires final acceptance of the
remaining open items before implementation may begin.

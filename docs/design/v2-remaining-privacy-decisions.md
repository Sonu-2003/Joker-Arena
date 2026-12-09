# Joker's Table v2 — Remaining Hidden-Information Decisions

**Status:** OWNER-DECISION CHECKLIST / read-only report. **Batch 2D.** No source, test, server, frontend,
package, or deployment file was modified, created, installed or deployed. No mechanic was implemented.

**Branch:** `redesign/gameplay-v2` · **Checkpoint:** `1796588` (Complete v2 redaction layer) · **HEAD at batch start:** `1796588fe7f4eeaade26186a3c68a33395c11c33`

> **Batch 2G update (2026-12-09):** the Joker custody-history disclosure ruling below is now **FROZEN and
> implemented** (Batch 2E/2F). Canonical statement: `v2-hidden-information-contract.md` §0. The
> "implementation blocked" statuses in this Batch 2D report are historical; the affected rows are annotated
> inline and the original wording is retained for provenance.

**Scope:** inventory of every remaining unresolved / proposed / contradictory visibility decision, plus the
minimum architectural changes required before approved privacy rules can be finished.

**Default posture:** **fail-closed.** A field that is not explicitly cleared by an **OWNER-APPROVED** ruling
stays withheld from non-owners and spectators.

---

## 1. Already-approved rulings (owner, recorded 2026-12-08)

| # | Decision | Subject | Status |
|---|---|---|---|
| 1 | **D-4** | Joker holder identity is **PRIVATE**; only the holder may identify themselves. | **OWNER-APPROVED** |
| 2 | **D-4** | Joker transfers are publicly announced; `fromSeat` / `toSeat` / `previousHolderSeat` are never exposed; receiver may learn own identity privately. | **OWNER-APPROVED** |
| 3 | **D-4** | Full chronological Joker custody history is revealed after genuine game over, with all identities; never prematurely. | **OWNER-APPROVED; FROZEN 2026-12-09; implemented** (normal completion only; `ABANDONED` hidden; canonical §0). Historical Batch 2D status: implementation blocked. |
| 4 | **D-2** | Named claim card is **hidden while the claim is active**; becomes **public at claim judgment**; never leaked through unrelated events before judgment. | **OWNER-APPROVED** (lifecycle only; broader claim format still open). |

Implementation status after Batch 2C (historical): rulings 1–2 verified and aligned in `packages/engine/src/v2/v2redact.ts`
(`JOKER_DRAWN` / `JOKER_TRANSFERRED` allowlists fixed; tests updated and passing). Ruling 3 was blocked at that
point (no custody history stored). Ruling 4 implemented in redaction (`CLAIM_MADE` hidden except claimant;
`CLAIM_JUDGED` reveals named card; state claim card withheld from all but claimant while active).

**Batch 2G update (2026-12-09):** ruling 3 is now **implemented** (Batch 2E/2F). The custody log is stored
append-only in `V2GameState` and disclosed only on normal completion (`LAST_WITH_JOKER`/`DRAW`/`SHOWDOWN`);
`ABANDONED` and unknown reasons withhold it. It is **FROZEN** (canonical `v2-hidden-information-contract.md` §0).

---

## 2. Remaining decisions requiring owner approval

For each item: Decision ID, exact question, current documented rule, existing implementation behaviour,
recommended default, alternatives and consequences, dependencies.

### A. Player information (contract §7)

| ID | Question | Current documented rule | Existing implementation behaviour | Recommended default | Alternatives → consequences | Depends on |
|---|---|---|---|---|---|---|
| **A1** | Who may see a player's own hand? | PROPOSED (contract §7 A1): owner-only during play; revealed to all at game over. | `V2RedactedState.you.hand` = own hand only; `HAND_DEALT` PRIVATE to addressed seat; `revealedHands` only at `GAME_OVER`. | **Owner-only during play; reveal at `GAME_OVER`.** | Mid-game reveal → destroys bluffing, invalidates hidden info. Post-game reveal → audit-only. | Owner sign-off. |
| **A3** | Are hand counts public? | PROPOSED (A3): public. | `V2RedactedSeat.handCount` public in seat projection. | **Public** (recommended). | Hiding counts → unplayable elimination/Joker tracking. | — |
| **A4** | Who sees the drawn card? | PROPOSED (A4): drawer only; card public only via public discard/match. | `V2RedactedPending`/`drawn` only to active viewer; `CARD_DRAWN` PRIVATE to drawer; `GAME_OVER` hands reveal. | **Drawer only (recommended).** | Drawer leak pre-resolution → Ace/Jack/King bluff space nullified. | Owner sign-off. |
| **A6** | Are resources public? Post-game disclosure? | APPROVED private-owner during play; post-game disclosure **UNRESOLVED**. | `you.resources` own-only; redacted seats carry no resources; no post-game resource field. | **Private to owner during play; private after `GAME_OVER` (recommended — no gameplay value in post-game totals); owner may request post-mortem variant.** | Public totals → opponents compute exact ability/challenge capacity. | Owner sign-off on post-game policy. |

### C. Claims (D-2 lineage) — broader format still open

| ID | Question | Current documented rule | Existing implementation behaviour | Recommended default | Alternatives → consequences | Depends on |
|---|---|---|---|---|---|---|
| **C3** | Is claim type public? | PROPOSED (C3): public. | `V2RedactedClaim.type` public; `CLAIM_MADE`/`CLAIM_JUDGED` include type. | **Public** (recommended). | Hiding type → claims meaningless. | Owner sign-off. |
| **C7** | Does claim history remain public after resolution? | PROPOSED (C7); retention wording open. | Events (`CLAIM_MADE`, `CLAIM_JUDGED`) retained with approved visibility (judged card now public via ruling 4). No separate retention policy. | **Keep judged-claim events public; retain log entries; pre-judgment hidden card stays hidden (approved lifecycle).** | Retiring old entries → retroactive information loss vs audit needs. | Owner sign-off on retention. |

### D. Negotiation (N-7 lineage) — still blocked

| ID | Question | Current documented rule | Existing implementation behaviour | Recommended default | Alternatives → consequences | Depends on |
|---|---|---|---|---|---|---|
| **D1** | Proposal visibility: table-wide or participants-only? | **CONTRADICTORY** (v2.1 participant-scoped vs `spec-v22.md` §2.6 “public/private boundaries”; N-7 BLOCKED). | `v2redact.ts` returns `{}` for `NEGOTIATION_PROPOSED` (fail-closed); `V2Negotiation` has no visibility policy. | **Participants only until resolution; declined/expired stay private; accepted exchange occurrence public.** (recommended) | Public proposal → leaks intent/collusion surface. Fully private → no accountability. | Owner ruling (N-7). |
| **D2** | Do rejected/expired proposals become public? | PROPOSED: no; stay participant-private. | Fail-closed `{}` until N-7 closed. | **No — stay private (recommended).** | Revealing failures → intent leak/discouragement. | N-7. |
| **D3** | Do successful exchanges become public? | PROPOSED: yes for occurrence + participants. | Fail-closed `{}`. | **Yes for occurrence + participants (recommended).** | No accountability on execution. | N-7 + D-3. |
| **D4** | Are exchanged card identities public? | UNRESOLVED. | Fail-closed. | **No — card identities private; reveal at game over / export only if ever in scope (recommended).** | Public identities → hand-composition leak. | N-7/D-4-adjacent. |
| **D5** | Spectator negotiation visibility? | PROPOSED. | Fail-closed. | **Never proposal details (recommended).** | Information farming via spectral observers. | N-7 + spectator policy. |

### E. Final Showdown (D-6 / S-3 visibility) — mechanics still blocked

| ID | Question | Current documented rule | Existing implementation behaviour | Recommended default | Alternatives → consequences | Depends on |
|---|---|---|---|---|---|---|
| **E4** | Do eliminated players or spectators see showdown choices? | PROPOSED (E4): nothing before reveal; everything at/after reveal. | `redactV2State` `showdown.secretChoices`: owner-only until `SHOWDOWN_REVEAL`/`RESOLVE`/`SHOWDOWN_END`/`GAME_OVER`; contenders only. | **Nothing before reveal; full simultaneous public reveal at `SHOWDOWN_REVEAL` (recommended).** | Early/late reveal breaks simultaneity or stalls resolution. | Owner disposition (D-6/S-3). |
| **E5** | What happens to revealed choices after resolution? | PROPOSED (E5): keep public in terminal record. | `SHOWDOWN_RESOLVED` redaction = `{}` (fail-closed; event unimplemented). | **Keep revealed choices public in terminal record (recommended).** | Re-hiding → inconsistent history. | D-6/S-3. |

### F. Random events (D-10)

| ID | Question | Current documented rule | Existing implementation behaviour | Recommended default | Alternatives → consequences | Depends on |
|---|---|---|---|---|---|---|
| **F3** | Affected player identities public? | PROPOSED: public seat identities; never hidden card identities. | Only `EVENT_APPLIED` type exists; redaction `{}`. | **Public seat identities; hidden card identities (recommended).** | Hidden targets → accountability loss. | D-10. |
| **F4** | Are private event payloads supported? | PROPOSED: transport supports PRIVATE; default all payloads PUBLIC; private-only requires explicit D-10 ruling. | `V2EventVisibility` supports PUBLIC/PRIVATE; redaction fail-closed. | **Fail-closed: all current event payloads PUBLIC (recommended).** | Private-only later → allowlist per event type. | D-10. |

### G. Seed / game-over disclosure

| ID | Question | Current documented rule | Existing implementation behaviour | Recommended default | Alternatives → consequences | Depends on |
|---|---|---|---|---|---|---|
| **G3** | When are all hands revealed? | PROPOSED (design-specified): only at `GAME_OVER`, simultaneously. | `redactV2State`: `revealedHands` only when `phase === 'GAME_OVER'`; `seed` only then. | **At `GAME_OVER` (recommended).** | Early reveal → invalidates play. | Owner sign-off. |
| **G4** | What do spectators see at game over? | PROPOSED (G4): same post-game disclosure as players. | Redaction treats spectator same as player for `GAME_OVER` (public event/state). | **Same full post-game disclosure as players (recommended).** | Inconsistent result screens. | Owner sign-off. |

---

## 3. Contradictions between documents and implementation

1. **X-1 (D-2):** `spec-v22.md` "open public claims"; Phase 0 D-2 **Pending**; `v2redact.ts` hid `cardId`. → **RESOLVED by owner ruling 2026-12-08** (C4: hidden while active, public at judgment). Broader claim format (open/private/action-expressed) remains open.
2. **X-2 (D-4):** v2.1 holder-private vs D-4 "public-transfer" vs code hiding `toSeat` but exposing `fromSeat`. → **RESOLVED by owner ruling 2026-12-08** (B4: identities never exposed; transfer publicly announced). **Batch 2C fixed the redaction leak.**
3. **X-3 (N-7/D-1):** v2.1 participant-scoped vs v2.2 “public/private boundaries”; N-7 BLOCKED. → **Still open** (D1 status **CONTRADICTORY**).
4. **X-4 (D-10):** “events public” principle vs field-level allowlist; `EVENT_APPLIED` `{}`. → **Still open** (F4).
5. **Stale implementation claims:** `v2-implementation-spec.md` §10.1/§10.2 once described redaction as *absent* / “not yet aligned” and engine tests as 86/86 (13 files) — superseded by Batch 2C reality (redaction implemented; 106/106 passed) and now by Batch 2G (117/117 across 14 files; `v2-implementation-spec.md` §10 corrected). Recorded here for accuracy, not as a new decision.

---

## 4. Recommended defaults (NOT owner-approved — fail-closed until ruled)

- A1: owner-only hands / reveal at game over.
- A3: hand counts public.
- A4: drawn card drawer-only.
- A6: resources private even after game over (post-game open).
- C3: claim type public. C7: judged claims public; retention per log policy.
- D1–D5: negotiation participant-only until resolution; declines private; accepts public.
- E4–E5: showdown secrecy until simultaneous reveal; revealed choices stay public.
- F3: event targets public by seat; F4: default public payloads.
- G3: hands reveal only at `GAME_OVER`; G4: spectators get full post-game disclosure.

None of the above may be treated as approved.

---

## 5. Architectural dependencies for approved privacy rules not yet implementable

1. **Joker custody history (owner-approved R3 — now implemented & frozen 2026-12-09):** the required data
   now exists in `V2GameState.jokerCustody` and is projected through `V2RedactedState.jokerCustody` and the
   terminal `GAME_OVER` payload. Disclosure is gated on normal completion only; `ABANDONED` and unknown
   reasons withhold it. Reported by Batch 2C; implemented in Batch 2E/2F; frozen by Batch 2G (canonical §0).

2. **Broader claim format (open):** owner ruling covered only the named-card lifecycle; open/private/action-expressed
   declaration visibility remains undecided and must not be conflated with the approved lifecycle.

3. **Investigation-action variant (open):** D-4 ruling covered visibility only; Influence-paid Joker inspection
   remains unruled.

---

## 6. Final owner approval checklist — remaining items

### Player information
- [ ] A1 own-hand visibility (owner-only during play; reveal at game over)
- [ ] A3 hand counts public
- [ ] A4 drawn card private to drawer; revealed via public discard/match
- [ ] A6 post-game resource disclosure (private / public)

### Claims
- [ ] C1 claim existence public — **APPROVED**
- [ ] C2 claimant identity public — **APPROVED**
- [ ] C3 claim type public
- [ ] C5 challenger identities public — **APPROVED**
- [ ] C6 judgment outcome public — **APPROVED** (named card public at judgment per C4)
- [ ] C7 claim history retention

### Negotiation
- [ ] D1 proposal visibility (participants-only vs table-wide)
- [ ] D2 rejected/expired proposals public?
- [ ] D3 successful exchanges public?
- [ ] D4 exchanged card identities public?
- [ ] D5 spectator negotiation visibility?

### Showdown
- [ ] E1 choices secret before reveal — **APPROVED** (visibility wording)
- [ ] E2 own choice visible — **APPROVED**
- [ ] E3 simultaneous public reveal — **APPROVED** (phase rule)
- [ ] E4 eliminated players/spectators see choices?
- [ ] E5 revealed choices after resolution?

### Random events
- [ ] F1 occurrence public — **APPROVED**
- [ ] F2 effects public — **APPROVED** (principle)
- [ ] F3 affected identities public?
- [ ] F4 private payloads permitted?

### Seed / game over
- [ ] G1 seed hidden during play — **APPROVED**
- [ ] G2 seed public at game over — **APPROVED**
- [ ] G3 all hands revealed only at game over
- [ ] G4 spectators receive full post-game disclosure

### Custody history (approved & frozen 2026-12-09)
- [x] R3 complete chronological Joker custody history post-game — **OWNER-APPROVED & FROZEN 2026-12-09; implemented** (normal completion only; `ABANDONED` hidden; canonical `v2-hidden-information-contract.md` §0)

---

**No engine source, tests, server, frontend, package configuration, or dependencies were modified in Batch 2D. No mechanic was implemented. No commit, push, deploy, reset, or deletion was performed. This document is a decision-inventory report and requires owner disposition before any further design change.** *(Batch 2G reconciliation 2026-12-09: the R3 custody-disclosure ruling was frozen; no source or mechanic changed in Batch 2G.)*

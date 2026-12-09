# Joker's Table v2 — Owner Decision Review

**Status:** PROPOSED — AWAITING OWNER APPROVAL
**Deliverable type:** Design review / decision ballot. **No implementation, source change, test change, package change, deployment, or commit was performed.**
**Branch:** `redesign/gameplay-v2` · **Checkpoint:** `1796588`
**Update 2026-12-09 (Batch 2I):** the Final Showdown package (D-6/S-1…S-6/E4/E5) and the Negotiation package
(D-1/N-1…N-14) were owner-approved via the Batch 2I decision closure; the ballots below are annotated
accordingly. This review remains the historical owner-facing ballot and no implementation began.

---

## 1. Purpose

This review consolidates every remaining unresolved hidden-information / privacy decision into a single
owner-decision ballot. It does **not** invent rules, does **not** promote proposed defaults to approved, and does
**not** modify any existing document or code.

Previously owner-approved rulings (FINAL, not to be reopened):

1. **D-4** — Joker holder identity is private during gameplay.
2. **D-4** — Joker transfers are publicly announced, but both player identities remain hidden.
3. **D-4** — Complete chronological Joker custody history is revealed only after a **normally completed**
   game (`LAST_WITH_JOKER`/`DRAW`/`SHOWDOWN`); `ABANDONED` never discloses it. **FROZEN 2026-12-09**
   (canonical `v2-hidden-information-contract.md` §0).
4. **D-2** — Named claim card hidden while active; public at judgment.

Approved in the redaction layer during Batch 2C: holder-only Joker identity disclosure and identity-free
transfers; named-card hidden-while-active / public-at-judgment. The D-4 custody-disclosure contract is
**FROZEN as of 2026-12-09** and is therefore out of scope for this ballot.

---

## 2. Decision ballot

### A. Player information

| ID | Exact question | Design refs | Approved rule | Proposed default | Alternatives (consequences) | Deps |
|---|---|---|---|---|---|---|
| **A1** | Who may see a player's own hand? | Contract §7 A1; `spec-v22.md` §2.1 (game-over reveal); redaction `you.hand` | None | Owner-only during play; reveal to all at game over | (a) Owner-only / reveal at `GAME_OVER` — recommended; (b) always owner-only — weakens post-game audit; (c) public mid-game — breaks hidden info | None (owner sign-off required) |
| **A3** | Are opponent hand counts public? | Contract §7 A3; redaction `handCount` | None | **Public** | (a) Public — recommended; (b) private — unplayable tracking | — |
| **A4** | Who sees the drawn card? | Contract §7 A4; `spec-v22.md` §2.1/§2.2; redaction `drawn`, `CARD_DRAWN` PRIVATE | None | **Drawer only; public via discard/match** | (a) Drawer-only — recommended; (b) public at draw — Ace/Jack/King bluff space invalidated | — |
| **A6** | Resource visibility after game over? | Contract §7 A6 / §6; redaction owner-only | Private during play (approved); post-game **unresolved** | Private even after `GAME_OVER` (recommended) | (a) Private — recommended; (b) public post-game — post-mortem variant | Owner sign-off on post-game policy |

### B. Claims

| ID | Exact question | Design refs | Approved rule | Proposed default | Alternatives (consequences) | Deps |
|---|---|---|---|---|---|---|
| **C3** | Is claim type visible? | Contract §7 C3; redaction `claim.type`, `CLAIM_MADE`/`JUDGED` | None | **Public** | (a) Public — recommended; (b) hidden — claims meaningless | — |
| **C7** | Claim history retention after resolution? | Contract §7 C7; events `CLAIM_MADE`/`CLAIM_JUDGED` | Judged events public; named card public at judgment (approved C4) | Keep judged-claim events public; retention per log policy | (a) Retain public judged entries — recommended; (b) purge — audit loss | Owner sign-off |

> **D-2 broader claim format** (open vs private vs action-expressed claim declaration): separate from the
> approved named-card lifecycle; still requires owner disposition.

### C. Negotiation (priority gate for next mechanic)

**Update 2026-12-09 (Batch 2I):** **OWNER-APPROVED.** The owner approved the negotiation contract (D-1/N-1…N-14) recorded in `v2-remaining-decision-register.md`. The items below are annotated with their final owner status.

| ID | Exact question | Design refs | Approved rule | Proposed default | Alternatives (consequences) | Deps |
|---|---|---|---|---|---|---|
| **N-7 / D1** | Proposal visibility: participants-only vs table-wide? | Contract §7 D1; `v2-implementation-spec.md` §9; **APPROVED 2026-12-09** (Batch 2I) | **Participants only until resolution; declines/expiries private; accepted exchange public** | (a) Participant-only — approved (Batch 2I); (b) public proposal — not approved; (c) fully private — not approved | Negotiation design approved (Batch 2I); implementation pending |
| **D2** | Are rejected/expired proposals public? | Contract §7 D2 | **APPROVED 2026-12-09** (Batch 2I) | **No — stay private** | Public → intent leak | N-7 |
| **D3** | Are successful exchanges public? | Contract §7 D3; `EXCHANGE` redaction `{}` | **APPROVED 2026-12-09** (Batch 2I) | **Yes — occurrence + participants public** | No accountability | N-7/D-3 |
| **D4** | Are exchanged card identities public? | Contract §7 D4; `EXCHANGE` redaction `{}` | **APPROVED 2026-12-09** (Batch 2I) | **No — identities private; game-over/export-only if ever** | Public → hand-composition leak | N-7 |
| **D5** | Spectator negotiation visibility? | Contract §5, §7 D5 | None | **Never proposal details** | Spectral info farming | N-7/spectator policy |

### D. Final Showdown (visibility gate)

| ID | Exact question | Design refs | Approved rule | Proposed default | Alternatives (consequences) | Deps |
|---|---|---|---|---|---|---|
| **E4** | When do eliminated players / spectators see showdown choices? | Contract §7 E4; redaction `showdown.secretChoices` | **APPROVED 2026-12-09** (Batch 2I) — nothing before reveal; full simultaneous public reveal at `SHOWDOWN_REVEAL` | **Nothing before reveal; full simultaneous public reveal at `SHOWDOWN_REVEAL`** | Early/late reveal breaks simultaneity | D-6/S-3 |
| **E5** | Post-resolution secret-choice retention? | Contract §7 E5; `SHOWDOWN_RESOLVED` redaction `{}` | **APPROVED 2026-12-09** (Batch 2I) | **Keep revealed choices public in terminal record** | Re-hiding → inconsistent history | D-6/S-3 |

### E. Random events (visibility gate)

| ID | Exact question | Design refs | Approved rule | Proposed default | Alternatives (consequences) | Deps |
|---|---|---|---|---|---|---|
| **F3** | Affected-player identity visibility? | Contract §7 F3; redaction fail-closed | None | **Public seat identities; hidden card identities** | Hidden targets → accountability loss | D-10 |
| **F4** | Private event payload visibility? | Contract §7 F4; `V2EventVisibility` | None | **Fail-closed: all current event payloads public** | Private-only later → allowlist per event | D-10 |

### F. Game-over information

| ID | Exact question | Design refs | Approved rule | Proposed default | Alternatives (consequences) | Deps |
|---|---|---|---|---|---|---|
| **G3** | When are all hands revealed? | Contract §6; redaction `revealedHands` | G2 seed public at game over; G3 proposed | **At `GAME_OVER`, simultaneously** | Early reveal invalidates play | — |
| **G4** | Spectator post-game visibility? | Contract §5, §6 G4 | None | **Same full post-game disclosure as players** | Inconsistent result screens | — |

---

## 3. Contradictions still open (summary)

- **X-3** — Negotiation visibility: v2.1 participant-scoped vs v2.2 “public/private boundaries” vs N-7 BLOCKED. **RESOLVED 2026-12-09 (Batch 2I):** owner approved the negotiation contract including N-7 and D-1; the negotiation visibility is therefore **APPROVED**, not contradictory.
- **X-4** — Event payload privacy principle vs field-level allowlist. (F4 open.)

Resolved by owner ruling (2026-12-08) and implemented/blocked respectively: X-1 (D-2) → resolved; X-2 (D-4) → resolved + redaction fixed in Batch 2C.

---

## 4. Required approvals summary (ballot)

Owner must answer **yes / no / alternative value** for each pending line. Until then, fail-closed stands.

1. A1 — own-hand visibility policy.
2. A3 — hand counts public? (recommended: yes)
3. A4 — drawn-card visibility policy. (recommended: drawer-only)
4. A6 — post-game resource disclosure. (recommended: private)
5. C3 — claim type public? (recommended: yes)
6. C7 — claim history retention policy.
7. D-2 broader format (open/private/action-expressed).
8. N-7 / D1 — proposal visibility. (recommended: participants-only)
9. D2 — rejected proposals public?
10. D3 — accepted exchanges public?
11. D4 — exchanged card identities public?
12. D5 — spectator negotiation visibility?
13. E4 — eliminated/spectator showdown choice reveal timing.
14. E5 — post-resolution secret retention.
15. F3 — affected-player identity visibility.
16. F4 — private event payloads permitted?
17. G3 — hand reveal timing.
18. G4 — spectator post-game visibility.

---

## 5. Final approval checklist (answerable directly)

- [ ] A1 own-hand visibility (owner-only / reveal-at-game-over / alternative)
- [ ] A3 opponent hand counts (public / private / alternative)
- [ ] A4 drawn-card visibility (drawer-only / public / alternative)
- [ ] A6 post-game resource disclosure (private / public / alternative)
- [ ] C3 claim type visibility (public / private / alternative)
- [ ] C7 claim history retention (retain / purge / alternative)
- [ ] D-2 broader claim format (open / private / action-expressed / alternative)
- [x] N-7 / D1 **APPROVED 2026-12-09** (Batch 2I) proposal visibility (participants-only / table-wide / alternative)
- [ ] D2 rejected/expired proposal visibility (public / private / alternative)
- [ ] D3 accepted exchange visibility (public / private / alternative)
- [ ] D4 exchanged card identity visibility (public / private / alternative)
- [ ] D5 spectator negotiation visibility (participant-only / public / alternative)
- [x] E4 showdown choice reveal timing (eliminated/spectator handling)
- [x] E5 post-resolution secret-choice retention (public / private / alternative)
- [ ] F3 affected-player identity visibility (public / private / alternative)
- [ ] F4 private event payload support (yes / no / alternative)
- [ ] G3 hand reveal timing (at game over / alternative)
- [ ] G4 spectator post-game visibility (same-as-players / alternative)

---

## 6. Gate assessment — can future gameplay systems proceed after required approvals?

- **Negotiation** can proceed past the hidden-information gate once **N-7 / D1** (and supporting D2–D5) were owner-approved (Batch 2I); the design items behind them (D-1/N-1…N-14) were design-approved and their implementation remains pending.
- **Random events** can proceed past the hidden-information gate once **D-10 / F3–F4** (and **D-3**) are owner-approved.
- **Final showdown** can proceed past the hidden-information gate once **D-6 / S-3** (and E4–E5) were owner-approved (Batch 2I); the design items behind them (D-6/S-1…S-6/E4/E5) were design-approved and their implementation remains pending.
- The three systems are all additionally gated by the owner-approval of the underlying D-items in `phase2-design.md` §4.

**Conclusion:** after the approvals listed in §5 are recorded, the hidden-information boundary can close and the
three future gameplay systems may advance to their own mechanic-design gates.

---

**This document is PROPOSED — AWAITING OWNER APPROVAL. No owner approval has been recorded here. No existing
document was modified; the new file is untracked. No source, test, package, server, or frontend change was made. No
commit, push, deploy, reset, or deletion was performed.**

---

**Stop after creating the owner decision review. No implementation work may begin before the approvals above
are recorded.**

# Joker's Table v2 — Hidden-Information Contract

**Status:** FROZEN for the D-4 Joker custody-disclosure contract (owner-approved 2026-12-08; disclosure
scope clarified and frozen 2026-12-09). All other lines remain PROPOSED / UNRESOLVED / CONTRADICTORY as
marked.
**Branch:** `redesign/gameplay-v2` · **Batch:** 2A contract (historical) · **Frozen by:** Batch 2G
**Canonical custody reference:** §0 of this file.

> **Owner rulings recorded 2026-12-08 (APPROVED):**
> 1. **D-4** — Joker holder identity is PRIVATE; only the holder may identify themselves.
> 2. **D-4** — Joker transfers are publicly announced but both identities stay hidden.
> 3. **D-4** — Full chronological Joker custody history is revealed after genuine game over. *(Clarified 2026-12-09: “genuine game over” means normal completion — `LAST_WITH_JOKER`, `DRAW`, or a normal `SHOWDOWN` victory. `ABANDONED` never discloses the custody history to any viewer. **FROZEN 2026-12-09 — see §0.**)*
> 4. **D-2** — A claim's named card is hidden while active and becomes public at judgment.
> All other lines in this document remain PROPOSED/UNRESOLVED/CONTRADICTORY as marked.
**Authority:** No decision in this file is approved by the author. Every recommendation requires the
owner's explicit sign-off. Existing `v2redact.ts` behaviour is **not** treated as approval.

---

## 0. Canonical frozen contract — Joker custody disclosure (D-4)

**Status: FROZEN / OWNER-APPROVED.** Owner ruling 2026-12-08; disclosure scope clarified and frozen
2026-12-09. This section is the single canonical statement of the Joker custody-disclosure contract;
other design documents cross-reference it rather than restating it. The historical recommendations in
§4–§10 remain as provenance and do not override this section.

| Game phase / terminal reason | Custody history |
|---|---|
| Active gameplay (all non-terminal phases) | **Hidden** |
| `SHOWDOWN_SETUP` | **Hidden** |
| `SHOWDOWN_REVEAL` | **Hidden** |
| Normal completion — `LAST_WITH_JOKER` | **Full chronological history disclosed** |
| Normal completion — `DRAW` | **Full chronological history disclosed** |
| Normal completion — `SHOWDOWN` | **Full chronological history disclosed** |
| `ABANDONED` | **Hidden** |
| Unknown / unsupported terminal reason | **Hidden (fail closed)** |

Additional frozen rules:

1. Joker holder identity remains private during gameplay; only the holder may identify themselves.
2. Transfers are publicly announced without identifying either participant; no `fromSeat`, `toSeat`,
   or `previousHolderSeat` leaks through transfer events.
3. Internal custody history remains intact and append-only regardless of disclosure.
4. Complete custody history is revealed only following normal game completion. The terminal phase
   (`GAME_OVER`) alone is **not** authorization; the authoritative `endReason` must be one of the three
   normal-completion reasons. Unknown or missing reasons fail closed.
5. Other legitimate `GAME_OVER` disclosures (seed, hands, winner, final holder) are unaffected.

Implementation reference: `packages/engine/src/v2/v2types.ts` (`V2_NORMAL_END_REASONS`,
`isV2NormalEndReason`), `v2engine.ts` (`gameOverPayload`), `v2redact.ts` (`redactV2State`,
`redactV2Events`). Regression coverage: `packages/engine/test/v2-redaction.test.ts` and
`v2-foundation.test.ts`.

---

## 1. Purpose and scope

This contract defines **who may see what** in v2, so that claims (D-2), Joker custody (D-4),
negotiation (N-7), Final Showdown secrecy (D-6 / S-3), resources, random events (D-10), and
seed/game-over disclosure can be implemented without ad-hoc visibility guesses.

In scope: visibility and disclosure only.
Out of scope: tie/rematch mechanics, concrete event catalogue, negotiation transaction rules,
showdown resolution arithmetic, any engine/server/web change.

Default posture: **fail-closed.** If a field is not explicitly cleared below, it is withheld from
non-owners and spectators.

---

## 2. Information classification

| Class | Meaning | Default |
|---|---|---|
| **PUBLIC** | Every connected client, including spectators | Visible |
| **OWNER-PRIVATE** | Only the owning seat (and the server) | Hidden from others |
| **PARTICIPANT-PRIVATE** | Only named participants in a transaction (and the server) | Hidden from others |
| **ACTIVE-PRIVATE** | Only the seat currently acting | Hidden from others |
| **POST-GAME** | Withheld during play, revealed only after `GAME_OVER` | Hidden until terminal |
| **SERVER-ONLY** | Never sent to any client until a release event | Withheld |

---

## 3. State visibility matrix

Recommended projection. `Self` = owner seat; `Other` = another seated player; `Spec` = spectator;
`Over` = after `GAME_OVER`.

| Field | Self | Other | Spec | Over | Status ref |
|---|---|---|---|---|---|
| Seat name, seat index, status | Visible | Visible | Visible | Visible | A7 |
| Hand count | Visible | Visible | Visible | Visible | A3 |
| Elimination reason / at | Visible | Visible | Visible | Visible | A7 |
| Own hand | Visible | Hidden | Hidden | Visible (all hands) | A1, G3 |
| Opponent hands | Hidden | Hidden | Hidden | Visible (all hands) | A2, G3 |
| Resources (Resolve / Influence) | Visible | Hidden | Hidden | Visible? | A6 |
| Drawn card | Visible if acting | Hidden | Hidden | Visible via reveal | A4 |
| Pending MATCH/DISCARD options | Visible if acting | Hidden | Hidden | n/a | A4 |
| Discard pile entries | Visible | Visible | Visible | Visible | A5 |
| Deck count | Visible | Visible | Visible | Visible | — |
| `jokerHolderSeat` | Visible if holder | Hidden | Hidden | Visible | B1, B3 (OWNER-APPROVED) |
| `seedCommit` | Visible | Visible | Visible | Visible | G1 |
| `seed` | Hidden | Hidden | Hidden | Visible | G1, G2 |
| Active claim (existence/seat/type) | Visible | Visible | Visible | Visible (history) | C1, C2, C3, C7 |
| Claim named card | Hidden (active) | Hidden (active) | Hidden (active) | Public at judgment and thereafter | C4 (OWNER-APPROVED) |
| Claim challengers | Visible | Visible | Visible | Visible | C5 |
| Negotiation proposal | Participant | Hidden | Hidden | Per closure | D1 |
| `showdown.contenders` | Visible | Visible | Visible | Visible | E1 |
| `showdown.secretChoices` | Own only | Hidden | Hidden | Visible | E1, E2, E3, E4 |

> `resources` after game over is marked `?` because no committed document specifies post-game resource
> disclosure. Recommendation: keep resources private even after game over (no gameplay value), unless
> the owner wants a full post-mortem. See A6.

---

## 4. Event visibility matrix

Recommended delivery. Payload lists are the fields a recipient may see; everything else is stripped.

| Event | Declared visibility | Recipients | Visible payload (recommended) | Spectator | Ref |
|---|---|---|---|---|---|
| `GAME_STARTED` | PUBLIC | All | config, dealerSeat, firstSeat, seedCommit | Yes | G1 |
| `REMATCH_STARTED` | PUBLIC | All | config, dealerSeat, firstSeat, seedCommit | Yes | G1 |
| `HAND_DEALT` | PRIVATE | Addressed seat | seat, hand | No | A1 |
| `TURN_STARTED` | PUBLIC | All | seat, source, deadlineAt, turnNumber | Yes | — |
| `CARD_DRAWN` | PRIVATE | Drawer | cardId, from, targetSeat, deckCount, targetHandCount | No | A4 |
| `JOKER_DRAWN` | PUBLIC | All | source only to non-holders; `seat` only to the holder; `previousHolderSeat` withheld from everyone | No identity | B3, B4 (OWNER-APPROVED) |
| `JOKER_TRANSFERRED` | PUBLIC | All | reason only to non-holders; **no** `fromSeat`/`toSeat` to anyone except the receiver's own identity | No identity | B3, B4 (OWNER-APPROVED) |
| `PLAYER_ELIMINATED` | PUBLIC | All | seat, reason, discardedCards | Yes | A7 |
| `MATCH_DISCARDED` | PUBLIC | All | seat, drawnCard, chosenCard, pairId | Yes | A5 |
| `CARD_DISCARDED` | PUBLIC | All | seat, cardId, reason | Yes | A5 |
| `TURN_ENDED` | PUBLIC | All | seat, nextSeat | Yes | — |
| `GAME_OVER` | PUBLIC | All | winnerSeat, reason, hands, jokerHolderSeat, seed | Yes | G2, G3 |
| `FORFEIT` | PUBLIC | All | seat, reason | Yes | A7 |
| `ABILITY_USED` | PUBLIC | All | seat, ability, cardId | Yes | — |
| `CLAIM_MADE` | PUBLIC | All | claimId, seat, type, cardId hidden while active (C4 OWNER-APPROVED) | Yes (existence) | C1–C4 |
| `CLAIM_JUDGED` | PUBLIC | All | claimId, seat, type, truthful, outcome, reason, at, challengers; named cardId public at judgment | Yes | C6 |
| `CHALLENGE` | PUBLIC | All | claimId, challengerSeat, claimantSeat | Yes | C5 |
| `NEGOTIATION_PROPOSED` | PARTICIPANT/PRIVATE | Participants | Approve D1–D5 first; default `{}` | No | D1–D5 |
| `EXCHANGE` | PUBLIC or PARTICIPANT | TBD | Occurrence + participants; card identities per D3/D4 | TBD | D3, D4 |
| `EVENT_APPLIED` | PUBLIC | All | Per D-10 closure; default `{}` | TBD | F1–F4 |
| `SHOWDOWN_STARTED` | PUBLIC | All | contenders, turnNumber; jokerHolderSeat only to holder | Yes (identity hidden) | B1, E1 |
| `SHOWDOWN_RESOLVED` | PUBLIC | All | Per D-6 closure; default `{}` | TBD | E5 |

> **Owner-approved effect (2026-12-08):** a transfer may be announced, but `fromSeat`, `toSeat`,
> `previousHolderSeat`, and equivalents must not be delivered to other players. Only the receiving
> player may learn their own holder identity privately. The prior holder is never exposed.
>
> **Current implementation gap:** `JOKER_TRANSFERRED` exposes `fromSeat` to everyone while hiding
> `toSeat`. That now conflicts with the owner-approved ruling and must be corrected in a future batch
> (see §8, X-2, and §9). No code was changed by this document.

---

## 5. Spectator policy

Recommended baseline:

1. A spectator (`viewerSeat === null`, or empty/out-of-range seat) receives **PUBLIC** state and
   **PUBLIC** events only.
2. Spectators never receive: hands, resources, drawn cards, pending options, private events, the Joker
   holder's identity during an active game, a claim's named card while the claim is active, negotiation
   details, showdown secret choices, or the seed before game over.
3. Spectators **do** see: seat names/status/counts, discard pile, deck count, active/dealer seats,
   claim existence/type/challengers, showdown contenders, and all later PUBLIC events.
4. Spectators never occupy a seat; a private event addressed to a non-player is never delivered.
5. After `GAME_OVER`, spectators receive the same post-game disclosure as players (§6).

Status: PROPOSED (spectator policy has no explicit committed wording). Gaps to decide: whether
spectators may see claims/negotiations at all, and whether late joiners get history.

---

## 6. Game-over disclosure policy

Recommended:

| Item | During play | At `GAME_OVER` |
|---|---|---|
| Seed | Hidden (only `seedCommit` public) | Revealed publicly |
| All hands | Hidden | Revealed publicly |
| Joker final holder | Hidden except holder | Revealed publicly |
| Winner / end reason | n/a | Public |
| Custody history | Event-by-event as approved | Revealed in full: chronological sequence with all identities, **normal completion only** (`LAST_WITH_JOKER`/`DRAW`/`SHOWDOWN`); withheld for `ABANDONED` (OWNER-APPROVED; clarified 2026-12-09; **FROZEN — canonical §0**) |
| Resources | Private | Private (recommended) |
| Secret showdown choices | Own only | Revealed publicly (already public at `SHOWDOWN_REVEAL`) |
| Claim history | Public per C1–C7 | Public |

Status: seed and hand reveal are PROPOSED here but strongly design-specified (`spec-v22.md` §2.1;
`v2.1-ruleset.md` §K "seed revealed at game over"; `ui-ux.md` §6 "all hands fan face-up"). The full
chronological custody history is **OWNER-APPROVED** (2026-12-08) and must be revealed only after
genuine termination. **Clarified and FROZEN 2026-12-09:** genuine termination means normal completion
(`LAST_WITH_JOKER`, `DRAW`, or a normal `SHOWDOWN` victory); an `ABANDONED` game never discloses the
custody history. Canonical statement: §0.
**Update 2026-12-09 (Batch 2I):** the Final Showdown secrecy timing (E1–E5) and negotiation visibility
(D1–D5) were **OWNER-APPROVED** under the adopted contracts recorded in
`v2-critical-decisions.md` §3 and §1 and consolidated in
`v2-remaining-decision-register.md`. No further visibility ruling is required before those mechanics
proceed to implementation.

---

## 7. Decision register

Status tokens: **APPROVED**, **PROPOSED**, **UNRESOLVED**, **CONTRADICTORY**.
"APPROVED" is used only where a committed document states the visibility rule and no pending D-item
contradicts it. All other lines are recommendations awaiting the owner.

### A. Player information

| ID | Exact question | References | Contradiction | Recommended default | Gameplay / security consequence | Status |
|---|---|---|---|---|---|---|
| **A1** | Who may see a player's own hand? | `v2.1-ruleset.md` §K; `v2redact.ts` `you.hand`; `HAND_DEALT` PRIVATE | None | Owner only during play; revealed to all at game over | Revealing hands mid-game destroys bluffing; post-game reveal supports audit | **PROPOSED** |
| **A2** | Who may see opponent hands? | `v2.1-ruleset.md` §K (legacy hidden info); `v2redact.ts` | None | Nobody until game over; only counts public | Any leak trivialises claims/abilities and the Joker game | **APPROVED** (fundamental hidden-information rule; no doc proposes revealing) |
| **A3** | Are hand counts public? | `v2redact.ts` `handCount`; no explicit design statement | None | Public | Counts are core to elimination/Joker tracking; hiding them is unplayable | **PROPOSED** |
| **A4** | Who sees the drawn card? | `spec-v22.md` §2.2; `v2.1-ruleset.md` §E.4 ("resolution record public"); `CARD_DRAWN` PRIVATE; `v2redact.ts` `drawn` | None | Drawer only; card becomes public only when discarded/matched by a public event | Leaking the draw before resolution nullifies Ace/Jack/King bluff space | **PROPOSED** |
| **A5** | Is the discard pile public? | `v2.1-ruleset.md` §E.4; `v2redact.ts` `discard` | None | Public | Discard is the audit trail for claims; hiding it breaks verification | **APPROVED** |
| **A6** | Are resources (Resolve/Influence) public? | `v2.1-ruleset.md` §K ("resources per-seat private to owner") | None | Owner only; no public totals; private even after game over unless owner wants post-mortem | Public resources let opponents compute exact ability/challenge capacity; private preserves bluff | **APPROVED** for private-owner; post-game disclosure **UNRESOLVED** |
| **A7** | Is elimination status public? | `v2.1-ruleset.md` §K (events public); `PLAYER_ELIMINATED` PUBLIC | None | Public: seat, reason, and eliminated cards | Elimination must be public for turn order and victory; hiding it is incoherent | **APPROVED** |

### B. Joker information (D-4)

| ID | Exact question | References | Contradiction | Recommended default | Gameplay / security consequence | Status |
|---|---|---|---|---|---|---|
| **B1** | Is the Joker holder identity public or private? | `phase0-design-lock.md` §3.2 D-4; `v2.1-ruleset.md` §K; `v2redact.ts` holder-only | **Resolved by owner ruling 2026-12-08.** Historical conflict: v2.1 said private; D-4 recommended "public-transfer-only baseline (+ investigation variant)". | **PRIVATE.** Only the current holder can identify themselves from game state; other active players and spectators never receive the holder's seat identity during play. Revealed after game termination. | Public holder removes the central bluff/risk; private holder is the design's pressure source | **APPROVED** (D-4, 2026-12-08) |
| **B2** | What can the Joker holder see? | `spec-v22.md` §2.8; `v2redact.ts` holder-only fields; owner ruling 1 | None | Own custody (their hand), and their **own** identity in `JOKER_DRAWN`/`JOKER_TRANSFERRED`; `previousHolderSeat` is never revealed to anyone | Holder must know they hold it to play around immunity/victory | **APPROVED** (D-4, 2026-12-08) |
| **B3** | What can non-holders see? | `v2.1-ruleset.md` §K; owner ruling 1 | **Resolved by owner ruling 2026-12-08.** Historical: D-4 "public-transfer" vs private holder. | That a Joker transfer occurred; **not** the holder/receiver identity | Partial information preserves tension; identities leak strategy | **APPROVED** (D-4, 2026-12-08) |
| **B4** | Do Joker transfer events expose identities? | `v2redact.ts` `JOKER_DRAWN`/`JOKER_TRANSFERRED`; `v2engine.ts` emits; owner ruling 2 | **Resolved by owner ruling 2026-12-08.** Current code hides `toSeat` but exposes `fromSeat`; that leak must be corrected. | Transfer is publicly announced, but `fromSeat`, `toSeat`, `previousHolderSeat`, and equivalents are hidden from other players. The receiver may receive their own identity privately. The previous holder is never exposed. | Exposing `fromSeat` identifies the prior holder and can chain-reconstruct custody | **APPROVED** (D-4, 2026-12-08) |
| **B5** | Does game over reveal Joker custody history? | `GAME_OVER` payload; owner ruling 3 | **Resolved by owner ruling 2026-12-08; disclosure scope clarified and frozen 2026-12-09.** Historical: no wording for history. | Reveal the **complete chronological custody history** with all involved identities only after a **normally completed** game (`LAST_WITH_JOKER`, `DRAW`, or a normal `SHOWDOWN` victory); never after `ABANDONED`; never earlier. Canonical: §0. | Full history supports audit/replay; premature or abandonment disclosure collapses the hidden-info game | **APPROVED & FROZEN** (D-4, 2026-12-08; clarified/frozen 2026-12-09) |

### C. Claims (D-2)

| ID | Exact question | References | Contradiction | Recommended default | Gameplay / security consequence | Status |
|---|---|---|---|---|---|---|
| **C1** | Is claim existence public? | `v2.1-ruleset.md` §E.5 ("Claim made (public event)"); `phase0-design-lock.md` D-2 pending; `CLAIM_MADE` PUBLIC | D-2 pending vs v2.1 public | Public | Claims are social pressure; hiding existence removes challenges | **APPROVED** (existence) / D-2 format pending |
| **C2** | Is claimant identity public? | `v2.1-ruleset.md` §E.5; `CLAIM_MADE`/`CLAIM_JUDGED` seat | None | Public | Challenges require knowing who claimed | **APPROVED** |
| **C3** | Is claim type public? | `v2.1-ruleset.md` §E.1; `v2redact.ts` `claim.type` | D-2 pending | Public | Type is needed to judge relevance; hiding it makes claims meaningless | **PROPOSED** |
| **C4** | Is the named `DISCARD_TARGET` card public? | `phase0-design-lock.md` D-2; `v2redact.ts` `cardId: null`; `CLAIM_MADE`/`CLAIM_JUDGED`; owner ruling 4 | **Resolved by owner ruling 2026-12-08.** Historical: v2.1 "open public claims" could imply a public named card; current code hides it. | **Lifecycle:** hidden from other players while the claim is active; becomes public at claim judgment and remains public thereafter. Never leaked through unrelated events before judgment. | Public named card strongly alters bluff/verification; hidden-then-judged preserves deception while allowing post-hoc audit | **APPROVED** (D-2, 2026-12-08) |
| **C5** | Are challenger identities public? | `v2.1-ruleset.md` §E.5 ("challenge (public event)"); `CHALLENGE` PUBLIC | None | Public after payment | Public challengers create social accountability; hiding them enables silent collusion | **APPROVED** |
| **C6** | Is the judgment outcome public? | `v2.1-ruleset.md` §E.5; `CLAIM_JUDGED` PUBLIC; owner ruling 4 | None | Public: truthful, outcome, reason, challenger seats, timestamp; the named card becomes public at judgment (C4 APPROVED) | Outcome must be public for fairness and resource auditing | **APPROVED** |
| **C7** | Does claim history remain public after resolution? | `CLAIM_MADE`/`CLAIM_JUDGED`; event log | No explicit retention rule | Keep claim existence/type/outcome/challengers public in the event log; the named card is hidden before judgment and public from judgment onward (C4 APPROVED) | History supports dispute resolution; the approved lifecycle keeps pre-judgment cards secret without retroactive leaks | **PROPOSED** |

### D. Negotiation (N-7)

| ID | Exact question | References | Contradiction | Recommended default | Gameplay / security consequence | Status |
|---|---|---|---|---|---|---|
| **D1** | Are proposals visible table-wide or participants-only? | `phase0-design-lock.md` D-1; `spec-v22.md` §2.6; `v2.1-ruleset.md` §K ("participant-scoped"); N-7 | N-7 explicitly BLOCKED; v2.1 says participant-scoped | Participants only until resolution; no `AWAITING_NEGOTIATION` broadcast of offers | Public offers reveal hand intent and enable table-wide collusion counterplay; private protects negotiation | **RESOLVED 2026-12-09** — **APPROVED** (Batch 2I: participant-only until accepted; accepted `EXCHANGE` public for occurrence + participants; declined/expired private; exchanged card identities private) |
| **D2** | Do rejected/expired proposals become public? | `v2.1-ruleset.md` §K; N-7 | No wording | No; they remain participant-private forever | Revealing failures leaks intent and discourages negotiation | **APPROVED 2026-12-09** (Batch 2I: declined/expired proposals stay participant-private) |
| **D3** | Do successful exchanges become public? | `spec-v22.md` §2.6; N-7; `EXCHANGE` event | No wording | Yes for occurrence + participants; card identities per D4 | Public occurrence preserves accountability and card-conservation audit | **APPROVED 2026-12-09** (Batch 2I) |
| **D4** | Are exchanged card identities public? | `spec-v22.md` §2.6; N-7 | No wording | No by default; only participants know the cards; reveal at game over if exported | Public card identities would leak hand composition and undermine future bluffs | **APPROVED 2026-12-09** (Batch 2I: exchanged card identities private) |
| **D5** | What can spectators observe? | spectator policy §5; N-7 | No wording | Never proposal details or card identities; accepted-exchange occurrence per D3 | Spectral negotiation visibility invites information farming | **PROPOSED** (spectator policy) |

> Current `v2redact.ts` returns `{}` for `NEGOTIATION_PROPOSED` and `EXCHANGE` — correct fail-closed
> behaviour until N-7 is closed.

### E. Final Showdown (D-6 / S-3)

| ID | Exact question | References | Contradiction | Recommended default | Gameplay / security consequence | Status |
|---|---|---|---|---|---|---|
| **E1** | Do showdown choices remain secret before reveal? | `spec-v22.md` §2.1 ("server-held hidden state, redacted per viewer"); D-6 | D-6 pending final wording, now resolved 2026-12-09 | Yes; `secretChoices` withheld from everyone except the owner until the reveal phase | Leaking choices lets the second contender counter-pick | **APPROVED** (visibility wording; D-6 mechanics **OWNER-APPROVED 2026-12-09** via Batch 2I) |
| **E2** | Is a player's own choice visible to them? | `v2redact.ts`; `v2-redaction.test.ts` | None | Yes, owner sees only their own choice before reveal | Players must confirm their selection | **APPROVED** |
| **E3** | When do all choices become public? | `spec-v22.md` §2.1 ("simultaneous reveal; public") | D-6 pending | At `SHOWDOWN_REVEAL`, simultaneously, to everyone including spectators | Early reveal breaks simultaneity; late reveal stalls resolution | **APPROVED** (phase rule) |
| **E4** | Do eliminated players or spectators see choices? | `spec-v22.md` §2.1; spectator policy §5 | None explicit | Nothing before reveal; everything at/after `SHOWDOWN_REVEAL` | Consistent with public reveal; no leak during setup | **APPROVED 2026-12-09** (Batch 2I: E4 adopted — nothing before reveal; full simultaneous public reveal) |
| **E5** | What happens to revealed information after resolution? | `SHOWDOWN_RESOLVED`; game-over policy §6 | No wording; event currently `{}` | Keep revealed choices public in the terminal record; do not re-hide | Supports audit/replay; re-hiding creates inconsistent history | **APPROVED 2026-12-09** (Batch 2I: E5 adopted — revealed selections remain public in terminal record) |

> Tie/rematch mechanics (S-1, S-2, S-4, S-5) are deliberately **not** decided here.

### F. Random events (D-10)

| ID | Exact question | References | Contradiction | Recommended default | Gameplay / security consequence | Status |
|---|---|---|---|---|---|---|
| **F1** | Is event occurrence public? | `spec-v22.md` §2.7; `v2.1-ruleset.md` §K ("events public") | None | Public | Players must know an event fired to react; hidden events are untestable | **APPROVED** (occurrence) |
| **F2** | Are event effects public? | `v2.1-ruleset.md` §K; D-10 pending | D-10 catalogue pending | Public, subject to the finalized catalogue | Effects change resources/state; secrecy would make state unauditable | **APPROVED** (principle) / catalogue pending |
| **F3** | Are affected player identities public? | `v2.1-ruleset.md` §K; D-10 | No wording | Public seat identities; never hidden card identities | Public targets preserve accountability; hidden cards protect hand info | **PROPOSED** |
| **F4** | Are private event payloads supported? | `V2GameEvent.visibility`; D-10 | No wording | Transport supports PRIVATE, but default all event payloads PUBLIC; private-only events require explicit D-10 ruling | Allows targeted secrets later without committing now; fail-closed until ruled | **PROPOSED** |

> No concrete event catalogue is defined here; that remains D-10.

### G. Seed and game-over disclosure

| ID | Exact question | References | Contradiction | Recommended default | Gameplay / security consequence | Status |
|---|---|---|---|---|---|---|
| **G1** | Is the seed visible during the game? | `v2.1-ruleset.md` §1, §K; `seedCommit` in state/events | None | Hidden; only `seedCommit` is public | Revealing the seed mid-game exposes future draws and breaks determinism-as-fairness | **APPROVED** (commit-reveal) |
| **G2** | Is the seed visible after game over? | `v2.1-ruleset.md` §K ("seed revealed at game over"); `GAME_OVER` payload | None | Public at `GAME_OVER` | Enables replay/verification of fairness | **APPROVED** |
| **G3** | When are all hands revealed? | `spec-v22.md` §2.1; `ui-ux.md` §6; `GAME_OVER` payload | None | Only at `GAME_OVER`, simultaneously | Early reveal invalidates play; terminal reveal supports audit | **PROPOSED** (explicit in spec/UI) |
| **G4** | What do spectators see at game over? | spectator policy §5 | None | Same post-game disclosure as players (seed, hands, final holder, winner) | Consistent, auditable result screen | **PROPOSED** |

---

## 8. Contradictions and unresolved questions

### 8.1 Contradictions (must be resolved, not averaged)

- **X-1 — D-2 claim named card. RESOLVED (owner ruling 2026-12-08).** Historical context retained:
  `v2.1-ruleset.md` recommended "open public claims"; Phase 0 marked D-2 pending; code hid `cardId`.
  The owner ruled the named card is hidden while active and public at judgment (see C4).
  *Claim format itself (open/private/action-expressed) is still not separately ruled.*
- **X-2 — D-4 Joker identity vs transfer events. RESOLVED (owner ruling 2026-12-08).** Historical
  context retained: v2.1 §K said holder identity private; D-4 recommended "public-transfer-only";
  `v2redact.ts` hides `toSeat` but exposes `fromSeat` on `JOKER_TRANSFERRED`, identifying the prior
  holder. The owner ruled holder identity private and both transfer identities hidden. The `fromSeat`
  leak is now an implementation gap to fix, not an open design question.
- **X-3 — N-7 negotiation visibility.** v2.1 §K says participant-scoped; `spec-v22.md` §2.6 only says
  "public/private information boundaries"; N-7 is BLOCKED. Intent points private, but not approved.
  **RESOLVED 2026-12-09 (Batch 2I):** owner approved the negotiation contract including N-7 (participant-only
  until accepted; accepted `EXCHANGE` public for occurrence + participants; declined/expired private;
  exchanged card identities private).
- **X-4 — D-10 event payload privacy.** v2.1 §K says events public; D-10 catalogue pending; current
  `EVENT_APPLIED` returns `{}`. "Public" is a principle, not a field-level allowlist.

### 8.2 Unresolved questions (no committed wording)

- Post-game resource disclosure (A6).
- Claim history retention (C7); the named card's lifecycle is now approved (C4).
- Spectator negotiation visibility (D5) — proposal details remain private; accepted-exchange occurrence
  visibility approved 2026-12-09 (Batch 2I).
- Whether private-only event payloads are ever permitted (F4).
- Spectator policy as a whole has no explicit committed wording (section 5).

### 8.3 Implementation observations that are *not* approval

- `v2redact.ts` hides `cardId` on claims (not yet public at judgment as the approved C4 lifecycle requires), hides holder identity, hides showdown choices, and returns `{}` for negotiation/events/showdown-resolution. The D-2/D-4 gaps are implementation work; the rest remain provisional.
- `redactV2State` returns `claim` unconditionally, so a **spectator** would see claim existence/type/
  challengers (card hidden). The spectator test only checks a fresh state where `claim` is null, so this
  path is not explicitly covered.
- `redactV2State` exposes `eliminationReason` publicly; consistent with A7.
- `drawn` and `pending` are shown only when the viewer is the active seat; consistent with A4.

---

## 9. Implementation consequences for `v2redact.ts` (documentation only — no change made)

| If owner closes… | Required change | Type impact | Test impact |
|---|---|---|---|
| **D-2** named-card lifecycle (**OWNER-APPROVED**) | `CLAIM_MADE`: `cardId: null` while active. `CLAIM_JUDGED`: populate the named `cardId` at judgment; keep `drawnCard` hidden unless separately approved. Do not expose the card in unrelated events. | `V2RedactedClaim.cardId` and the `CLAIM_JUDGED` allowlist become `CardId \| null` (currently literal `null`). | Update claim tests; add "hidden while active, public in `CLAIM_JUDGED`" and spectator tests. |
| **D-4** holder private (**OWNER-APPROVED**) | Keep the holder-only gate on `jokerHolderSeat`; other players and spectators receive `null` during play. | None. | Rewrite/extend Joker visibility tests for active players and spectators. |
| **D-4** transfer anonymity (**OWNER-APPROVED**) | **Fix `JOKER_TRANSFERRED`:** withhold `fromSeat` and `toSeat` from non-receivers; never expose `previousHolderSeat`. `JOKER_DRAWN` keeps the holder-only gate on `seat` and withholds `previousHolderSeat` from everyone. | None. | Add non-holder transfer tests asserting `fromSeat === null` and `toSeat === null`; receiver sees own identity; `previousHolderSeat` never present. |
| **D-4** post-game custody history (**OWNER-APPROVED & FROZEN**; scope clarified 2026-12-09; canonical §0) | Expose a full chronological custody log only at a **normally completed** `GAME_OVER` (`LAST_WITH_JOKER`/`DRAW`/`SHOWDOWN`); `ABANDONED` and unknown reasons withhold it. Add it to the terminal payload/state and redaction allowlist. | New redacted field / `GAME_OVER` payload field. | Add tests that history is absent during play and complete with all identities after normal completion; add ABANDONED and unknown-reason fail-closed tests. |
| **N-7** participant/private | Add allowlists for `NEGOTIATION_PROPOSED` / `EXCHANGE` keyed to participants | None | Add participant/spectator negotiation tests |
| **D-6/S-3** simultaneous reveal | Keep phase-based reveal; add `SHOWDOWN_RESOLVED` allowlist | None | Add reveal-phase spectator test |
| **D-10** catalogue | Add `EVENT_APPLIED` allowlist | None | Add event redaction tests |
| **A6** public post-game resources | Add a post-game resource field | New redacted field | Add post-game resource test |
| **C1–C7** spectator claims | Add explicit claim visibility branch (currently unconditional); named card follows approved C4 lifecycle | None | Add spectator-with-claim test |

Cross-cutting: all new payload builders must continue to use explicit allowlists (no raw spread), and
`redactV2Events` must keep filtering by `PUBLIC` or addressed seat.

---

## 10. Explicit owner approval checklist

Mark each. Until marked **APPROVED**, the line stays fail-closed.

### Player information
- [ ] A1 own-hand visibility (owner-only during play; reveal at game over)
- [ ] A2 opponent hands hidden until game over
- [ ] A3 hand counts public
- [ ] A4 drawn card private to drawer; revealed only via public discard/match
- [ ] A5 discard pile public
- [ ] A6 resources owner-private (confirm post-game policy: private / public)
- [ ] A7 elimination status public

### Joker (D-4)
- [x] B1 holder identity **private** vs **public-transfer** — **APPROVED 2026-12-08: PRIVATE**
- [x] B2 holder sees own custody — **APPROVED 2026-12-08**
- [x] B3 non-holders see event occurrence without holder identity — **APPROVED 2026-12-08**
- [x] B4 hide both `fromSeat` and `toSeat` from non-participants (fix X-2) — **APPROVED 2026-12-08**
- [x] B5 game-over custody history: final holder only / full history — **APPROVED 2026-12-08: full chronological history**; **clarified and FROZEN 2026-12-09: normal completion only, `ABANDONED` hidden; canonical §0**

### Claims (D-2)
- [ ] C1 claim existence public
- [ ] C2 claimant identity public
- [ ] C3 claim type public
- [x] C4 named card: **hidden** vs **public** vs **revealed at judgment** — **APPROVED 2026-12-08: hidden while active, public at judgment and thereafter**
- [ ] C5 challenger identities public
- [ ] C6 judgment outcome public (named card public at judgment per C4)
- [ ] C7 claim history retention

### Negotiation (N-7)
- [ ] D1 proposals participant-only vs table-wide
- [ ] D2 rejected/expired proposals stay private
- [ ] D3 accepted exchange occurrence public
- [ ] D4 exchanged card identities public vs private
- [ ] D5 spectator negotiation visibility

### Final Showdown (D-6 / S-3 visibility only)
- [ ] E1 choices secret before reveal
- [ ] E2 own choice visible to owner
- [ ] E3 simultaneous public reveal at `SHOWDOWN_REVEAL`
- [ ] E4 eliminated players/spectators see choices only at reveal
- [ ] E5 revealed choices remain public after resolution
- [ ] (Tie/rematch mechanics deferred; do not decide here)

### Random events (D-10)
- [ ] F1 event occurrence public
- [ ] F2 event effects public (pending catalogue)
- [ ] F3 affected seat identities public; card identities hidden
- [ ] F4 private event payloads permitted? (yes/no)

### Seed and game over
- [ ] G1 seed hidden during play (commit public)
- [ ] G2 seed public at game over
- [ ] G3 all hands revealed only at game over
- [ ] G4 spectators receive full post-game disclosure

---

**No engine source, tests, configuration, server or frontend was modified. No mechanic implemented.
The D-4 custody-disclosure contract in §0 is FROZEN / OWNER-APPROVED (owner ruling 2026-12-08;
disclosure scope clarified and frozen 2026-12-09). Every other section remains PROPOSED and requires
owner approval before it may be treated as canonical.**

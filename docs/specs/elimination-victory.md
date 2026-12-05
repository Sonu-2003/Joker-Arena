# Elimination & Victory Logic

**Version:** 0.1 · **Updated:** 2026-12-06
**Read with:** [Rules](rules.md) · [Game state](game-state.md) · [Turns](turns.md)

## 1. The central inversion

Most shedding games reward emptying your hand. Joker's Table punishes it. **Zero cards eliminates
you.** The Joker is the only card that cannot be shed, so it is the only guaranteed life. The game
is therefore a fight over custody of the Joker, not a race to empty a hand.

A non-Joker player must keep at least one card at all times. A Joker holder can never reach zero,
because the Joker never leaves their hand voluntarily. They can only be eliminated by another
player drawing the Joker out of their hand.

## 2. Elimination causes

| Cause | Trigger | Who is eliminated | Cards |
|---|---|---|---|
| `ZERO_CARDS` | A player's hand reaches zero after a discard | That player | None left |
| `ZERO_CARDS` | A player's last card is drawn by another player | The target | None left |
| `JOKER_TAKEN` | Another player draws the Joker from their hand | Previous holder | Remaining non-Jokers discarded |
| `FORFEIT` | Player leaves or concedes | The leaver | Non-Jokers discarded; Joker transfers |
| `KICKED` | Host removes a player (lobby, or as a last resort) | The kicked player | Non-Jokers discarded; Joker transfers |

An eliminated seat is `ELIMINATED`, `hand = []`, and is skipped by turn order forever. It remains
visible as a ghost seat until the game ends. The seat is not refilled mid-game.

## 3. Order of operations

Elimination is checked at fixed points, never “at the end of the turn” in a vague sense.

### 3.1 After a draw from a hand

1. The card leaves the target's hand and enters `LIMBO`.
2. If the drawn card is the Joker: eliminate the target once with reason `JOKER_TAKEN` — even if it
   was their last card, so a single elimination event covers both causes. Discard their remaining
   cards face-up, then make the drawer the holder. Continue to step 3.
3. Otherwise, if the target's hand is now empty: eliminate the target by `ZERO_CARDS`. They have no
   remaining cards to discard.
4. For a normal draw, continue the drawer's resolution (match/discard) unless the game is over.

A single action can therefore eliminate the target before the drawer resolves anything. This is
intentional: taking someone's last card is lethal.

### 3.2 After a discard

1. Remove the card(s) from the drawer's hand.
2. If the drawer's hand is now empty: eliminate the drawer by `ZERO_CARDS`.
3. Discard their remaining cards (none).
4. Run the victory check.
5. If the game continues, advance from the eliminated seat.

### 3.3 Joker theft

1. The Joker leaves the previous holder's hand.
2. The previous holder is eliminated by `JOKER_TAKEN`.
3. Their remaining cards are discarded face-up.
4. The drawer becomes the holder.
5. Run the victory check **before** any rule-8 discard.

If the thief is now the only active player, the game ends immediately. They do not discard a
non-Joker first. This preserves the drama of the theft and avoids a pointless post-victory action.

### 3.4 Forfeit

1. Mark the leaver `LEFT` and eliminate them.
2. Discard their non-Joker cards face-up.
3. If they held the Joker, transfer it to the next active player clockwise. The receiver is not
   eliminated and does not discard. Emit a public `JOKER_TRANSFERRED` event.
4. If no other active player exists, the game is `ABANDONED` (void, no winner).
5. Run the victory check and advance if needed.

If the leaver did not hold the Joker, the Joker remains wherever it is; no transfer.

## 4. Joker custody

The Joker is a unique card with special custody rules.

- It is never in the discard pile during play.
- It is never voluntarily discarded, matched, or chosen as a rule-8 discard.
- It is always in exactly one place: an active hand, `LIMBO` during a draw, or the deck (only
  before it is first drawn if seeding is disabled).
- With seeding enabled, it starts in an active hand and never returns to the deck.
- `jokerHolderSeat` is derived from the hand that contains it, not stored independently. The stored
  field is a cache that must match.

### Transfer matrix

| Situation | Joker goes to | Previous holder |
|---|---|---|
| Drawn from the deck (no holder yet) | Drawer | — |
| Drawn from a hand | Drawer | Eliminated |
| Holder forfeits | Next active clockwise | Eliminated (leaver) |
| Holder is kicked | Next active clockwise | Eliminated (kicked) |
| Holder reaches zero cards | Impossible | — |
| Last active player does not hold it | Coda: deck → last player; eliminated hand → last player | — |

## 5. Victory

### 5.1 Condition

The game ends when exactly one `ACTIVE` player remains **and** that player holds the Joker.

```
activePlayers = seats where status = ACTIVE
if activePlayers.length == 1:
    if seat.hand contains JOKER: WIN
    else: CODA
if activePlayers.length == 0: DRAW
```

Victory is checked after every elimination and every Joker transfer, and again after a discard.
The check is idempotent; it must not fire twice.

### 5.2 Coda (recovery path)

With Joker seeding, a one-player-without-Joker state should be impossible. If it occurs:

1. If the Joker is in the deck, move it to the last player's hand and declare them the winner.
2. If the Joker is in an eliminated player's hand (invariant breach), transfer it to the last
   player and declare them the winner.
3. If the Joker cannot be found, the game is a `DRAW`, with a server error log and a seed reveal.

The coda is a safety net, not a normal rule. It exists because the literal rules permit states
that rule 14 cannot resolve.

### 5.3 Zero active players

If the last two players eliminate each other, the result is a `DRAW`:

- No winner, no rating change.
- Reveal hands, seed, and action log.
- Offer a rematch.
- Log the state for the balance review.

With seeding this is prevented, because the Joker holder cannot reach zero. Keep the branch anyway;
defensive code is cheaper than a stuck table.

### 5.4 Winner presentation

The winner is the last active player holding the Joker. The result screen reveals:

- The winner's seat and avatar.
- The Joker, face-up and animated.
- All hands (or what remains) for the table's post-mortem.
- The seed commitment and the revealed seed.
- A rematch button for the host.

## 6. Worked examples

### A — Taking the last card (normal)

Seat 1 has one card, 8♠. Seat 3 chooses seat 1 and draws it. Seat 1 is eliminated by `ZERO_CARDS`.
Seat 3 now has 8♠ plus their hand. If 8♠ matches, seat 3 discards the pair; otherwise seat 3
discards one non-Joker. The turn advances from seat 3.

### B — Taking the last card that is the Joker

Seat 1 has only the Joker. Seat 3 draws from seat 1. Seat 1 is eliminated by `JOKER_TAKEN`; there
are no other cards to discard. Seat 3 becomes the holder. If seat 3 is now the only active player,
seat 3 wins immediately. Otherwise seat 3 discards one non-Joker and play continues.

### C — Joker holder with one decoy

Seat 2 holds the Joker and 4♣. Seat 5 draws from seat 2. If the random card is 4♣, seat 2 is left
with only the Joker and survives; seat 5 resolves 4♣. If the random card is the Joker, seat 2 is
eliminated and seat 5 becomes the holder. This is the central tension: decoys dilute the theft
chance, but rule 8 keeps stripping them away.

### D — Self-elimination

Seat 4 has 6♦ and no Joker. Seat 4 draws 6♣ from the deck, matches, and discards both. Seat 4 has
zero cards and is eliminated. The turn advances to the next active seat, skipping seat 4.

### E — Double elimination (seeding disabled)

Seat 0 has 9♣, seat 1 has 9♦, and they are the last two. Seat 0 draws seat 1's last card, seat 1 is
eliminated, seat 0 matches and discards both, and seat 0 is eliminated. Zero active players →
`DRAW`. With seeding, one of them would hold the Joker and could not reach zero, so the game would
end with that player as the winner.

### F — Forfeit with the Joker

Seat 6 holds the Joker and forfeits. Seat 6 is eliminated; their non-Jokers are discarded. The
Joker transfers to seat 7 (next active clockwise). Seat 7 is not eliminated. If seat 7 is the only
active player, seat 7 wins.

## 7. Invariants specific to elimination

| ID | Invariant |
|---|---|
| EV-01 | An `ELIMINATED` seat has `hand.length = 0`. |
| EV-02 | An `ACTIVE` seat has `hand.length ≥ 1`. |
| EV-03 | The Joker is never in `DISCARD`. |
| EV-04 | The Joker is in an `ACTIVE` hand, `LIMBO`, or (seeding disabled) the deck. |
| EV-05 | If `phase = GAME_OVER` and `endReason = LAST_WITH_JOKER`, exactly one seat is `ACTIVE` and it holds the Joker. |
| EV-06 | If `endReason = DRAW`, zero seats are `ACTIVE` and `winnerSeat = null`. |
| EV-07 | An eliminated player never acts again; their seat is skipped. |
| EV-08 | A forfeit with the Joker always transfers it to an active seat or voids the game. |
| EV-09 | Victory is emitted at most once per game. |
| EV-10 | Eliminating a player and transferring the Joker are one atomic event group. |

## 8. Test matrix

| Test | Expected |
|---|---|
| Draw last normal card from target | Target eliminated; drawer resolves |
| Draw Joker from target with decoys | Target eliminated; decoys discarded; drawer holder |
| Draw Joker from target with only Joker | Target eliminated; drawer holder; game-over check |
| Self-match to zero | Drawer eliminated; next active |
| Joker holder discards non-Joker | Hand = Joker (+ others); not eliminated |
| Joker holder "reaches zero" attempt | Rejected/ignored; invariant holds |
| Last two same rank, seeding on | One holds Joker; cannot both die |
| Last two same rank, seeding off | Draw |
| Forfeit with Joker | Transfer to next active; no receiver elimination |
| Forfeit without Joker | No transfer |
| Last active without Joker | Coda awards Joker and win |
| Zero active | Draw; no winner |
| Victory check after theft | Fires before discard |
| Victory check twice | Only one `GAME_OVER` |

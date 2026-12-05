# Rules & Edge Cases

**Version:** 0.1 · **Updated:** 2026-12-06
**Status:** canonical ruleset for approval. House rulings are marked **[ASSUMPTION]**.
**Read with:** [Game state](game-state.md) · [Cards & deck](cards-and-deck.md) · [Turns](turns.md) · [Elimination & victory](elimination-victory.md)

## 1. Official rules (as supplied)

1. Support 3 to 8 players.
2. Shuffle the 53-card deck.
3. Deal five cards to every player in round-robin order.
4. Do not automatically remove matching pairs at the beginning.
5. Players draw from the central deck first.
6. Once the central deck is empty, players draw one random card from another active player's hand.
7. If a normal drawn card matches the rank of one card in the player's hand, discard those two cards.
8. If no matching card exists, discard one non-Joker card of the player's choice, including the newly drawn card.
9. If multiple matching cards exist, choose one matching card.
10. The Joker cannot be discarded voluntarily.
11. If a player draws the Joker from another player, its previous holder is immediately eliminated.
12. The player who receives the Joker becomes its new holder.
13. A player reaching zero cards is eliminated.
14. The game ends when only one active player remains, and that player must hold the Joker.
15. Eliminated players' remaining cards are discarded.

Turns proceed clockwise, skipping eliminated players.

## 2. Terms

- **Active player:** a player who has not been eliminated, including a disconnected player whose
  seat is still in the game.
- **Holder:** the active player currently holding the Joker.
- **Normal card:** any of the 52 standard cards. The Joker is not normal and has no rank or suit.
- **Match:** a normal drawn card and a card already in the drawer's hand with the same rank. Suits
  are irrelevant. The drawn card cannot match itself.
- **Zone:** exactly one of `DECK`, a player's `HAND`, `DISCARD`, or `LIMBO` (the drawn card while
  it is being resolved).
- **Turn:** from the moment a player becomes active until the next active player is chosen.
- **Round:** one full clockwise pass through the active seats.

## 3. Canonical interpretations

These are the readings the engine will implement. Each is a decision the brief leaves implicit.

| ID | Interpretation | Status |
|---|---|---|
| R-01 | The Joker has no rank or suit and never matches a normal card. | fixed |
| R-02 | Matching is mandatory. A player cannot decline a match to discard the drawn card instead. | fixed |
| R-03 | With multiple matching cards, the player chooses exactly one; the drawn card plus that card are discarded. | fixed |
| R-04 | With no match, the player discards exactly one non-Joker card, which may be the drawn card. | fixed |
| R-05 | The Joker can never be voluntarily discarded, matched, or placed in the discard pile during play. | fixed |
| R-06 | A draw from a hand is uniformly random from the target's current hand. | fixed |
| R-07 | The discard pile is public and ordered. Every discarded card is face-up. | **[ASSUMPTION]** |
| R-08 | Hand counts are public; hand contents are private. | fixed |
| R-09 | The deck is never reshuffled from the discard pile. Once empty, it stays empty. | **[ASSUMPTION]** |
| R-10 | Eliminated players' remaining cards are discarded face-up. | **[ASSUMPTION]** |
| R-11 | Zero cards means immediate elimination, including when the last card is drawn away by another player. | fixed |
| R-12 | Victory is checked immediately after every draw resolution, discard, Joker transfer, and elimination. | fixed |
| R-13 | A player who forfeits or is removed while holding the Joker transfers it to the next active player clockwise; the leaver is eliminated. | **[ASSUMPTION]** |
| R-14 | A player who disconnects remains active; a timeout bot plays their turns after the grace period. | **[ASSUMPTION]** |
| R-15 | The first player is chosen at random; the deal is round-robin clockwise from a random dealer. | **[ASSUMPTION]** |

## 4. Turn resolution order

The order matters because a Joker draw can eliminate a player, end the game, and change the card
economy in the same turn.

1. **Turn start.** The active seat is chosen; the draw source is `DECK` if the central deck has at
   least one card, otherwise `HAND`.
2. **Draw.** Either the top deck card, or a uniformly random card from a chosen active opponent's
   hand. The card enters `LIMBO` and is visible to the drawer.
3. **Joker check (first).** If the drawn card is the Joker: when it came from a hand, eliminate the
   previous holder with reason `JOKER_TAKEN` — even if it was their last card, so exactly one
   elimination event is emitted — and discard their remaining cards. The drawer becomes the new
   holder. Check victory. If the drawer is now the only active player, the game ends **before** any
   discard.
4. **Target elimination check (normal cards).** If the draw was from a hand and the target now has
   zero cards, eliminate the target (`ZERO_CARDS`). They have no remaining cards.
5. **Match check.** If the drawn card is normal and matches at least one card in the drawer's
   hand:
   - One match: discard the drawn card and that card.
   - Multiple matches: the drawer chooses one matching card; discard the drawn card and the chosen
     card.
   - No voluntary discard.
6. **No-match discard.** If the drawn card is normal and matches nothing, the drawer discards one
   non-Joker card of choice, including the drawn card. If the drawn card is the Joker and the game
   has not ended, **[ASSUMPTION]** the drawer still discards one non-Joker card of choice.
7. **Drawer elimination check.** If the drawer now has zero cards, eliminate them and discard their
   remaining cards (none).
8. **Victory check.** If exactly one active player remains, they must hold the Joker. If so, they
   win. If not, apply the coda in [E-02](#e-02-the-last-player-does-not-hold-the-joker).
9. **Advance.** The next active seat clockwise becomes active, skipping eliminated players.

## 5. Draw source rules

- **Deck non-empty:** only a deck draw is legal. A hand draw is rejected.
- **Deck empty:** only a hand draw is legal. The player chooses an active opponent; the server
  picks a uniformly random card from that opponent's hand.
- **Deck has exactly one card:** the player draws it; the deck becomes empty; the next player uses
  hand draws.
- **Deck empty and only one opponent:** that opponent is the only legal target.
- **Deck empty and the only opponent has only the Joker:** the draw takes the Joker, eliminates the
  opponent, and ends the game with the drawer as winner.
- **Deck empty and no other active player:** the game should already be over. If it is not, apply
  the coda in [E-02](#e-02-the-last-player-does-not-hold-the-joker).

## 6. Visibility rules

| Information | Visibility |
|---|---|
| Own hand | owner only |
| Opponent hand contents | never, until discarded or game over |
| Hand counts | public |
| Deck count | public |
| Discard pile and order | public |
| Draw source and target | public |
| Drawn card | drawer only, until it is discarded or the Joker transfer makes it public |
| Joker holder | holder only; the table may deduce it |
| Elimination and cause | public |
| Turn, phase, deadline | public |
| Seed and full action log | revealed at game over |

The draw from a hand is announced as “Player A drew from Player B.” The card identity is private to
A. If A discards it, it becomes public in the discard pile. If A keeps it, it stays hidden.

## 7. Unresolved edge cases

Each entry states the gap, why it matters, the recommended ruling, and whether it blocks
implementation. “Blocking” means the engine cannot be made deterministic without an answer.

### E-01 The Joker can start in the central deck

**Gap.** The deal can leave the Joker in the deck. Rule 11 only covers drawing the Joker from
another player. Rule 14 requires the last active player to hold the Joker. If the Joker is still in
the deck when only one player remains, the game cannot end legally.

**Why it matters.** With 3 players, 38 of 53 cards remain in the deck after the deal, so the Joker
is in the deck about 72% of the time. The deadlock is not exotic; it is the common case.

**Recommended ruling.** **Joker seeding [ASSUMPTION].** After the deal, if the Joker is in the
central deck, swap it with a uniformly random card from a uniformly random player's hand, then
reshuffle the central deck. Hand sizes stay at five, the deck stays at 53 total, and an initial
holder is guaranteed. If the Joker was dealt to a player, nothing changes.

**Alternative.** A coda: if only one active player remains without the Joker, they draw from the
deck until they get it and cannot be eliminated during the coda. This preserves the literal deal
but does not fix the zero-active-player case below.

**Blocks implementation:** yes.

### E-02 The last player does not hold the Joker

**Gap.** Even with a Joker in play, rule 14 can be read as “the last player must already hold the
Joker,” which is not a state the rules guarantee.

**Why it matters.** Without seeding, the last player may be Joker-less while the Joker sits in the
deck. The game has no defined next action.

**Recommended ruling.** Apply victory only when the last active player holds the Joker. If they do
not and the Joker is in the deck, they draw it and win (coda). If the Joker is in an eliminated
player's hand — which should be impossible — transfer it to the last active player and win. With
Joker seeding, this is a recovery path, not a normal path.

**Blocks implementation:** yes, because the recovery path must be coded even if seeding is chosen.

### E-03 Does drawing the Joker force a discard?

**Gap.** Rule 7 only applies to a “normal drawn card.” Rule 8 applies when “no matching card
exists” and says to discard a non-Joker, “including the newly drawn card.” The Joker cannot be
discarded, but a different non-Joker could be.

**Why it matters.** It changes the holder's hand size and the number of decoys protecting the
Joker. It also changes the feel of the best moment in the game.

**Recommended ruling.** **[ASSUMPTION]** Resolve the Joker theft/transfer and check victory first.
If the game continues, the drawer discards one non-Joker card of choice. This is the literal
reading of rule 8 and preserves the “the Joker costs you a decoy” tension. If the Joker draw
eliminates the last opponent, the game ends immediately and no discard occurs.

**Alternative.** Treat the Joker draw as a special resolution that ends the turn with no discard.
This makes the Joker stronger and shortens games.

**Blocks implementation:** yes.

### E-04 Who chooses the hand-draw target?

**Gap.** Rule 6 says “draw one random card from another active player's hand.” It does not say
whether the drawer chooses the player, the player is random, or both are random.

**Why it matters.** Target choice is the main strategic decision once the deck is empty: attack the
player with one card, fish for the Joker, or avoid a player you think holds it.

**Recommended ruling.** **[ASSUMPTION]** The drawer chooses an active opponent; the server draws a
uniformly random card from that hand. The card is not chosen by the drawer.

**Alternative.** The server chooses both the target and the card uniformly. This is more random and
less strategic; it also makes the turn feel like a slot machine.

**Blocks implementation:** yes.

### E-05 Drawing a player's last card eliminates them

**Gap.** Rule 13 says zero cards eliminates a player, but rule 6 does not explicitly say that
taking their last card triggers it.

**Recommended ruling.** Yes. The target is eliminated immediately when the drawn card leaves their
hand, before the drawer resolves their own match/discard. Their remaining cards are none. This is a
core threat and should be surfaced in the UI.

**Blocks implementation:** no, but the engine must implement it.

### E-06 Two players eliminated by one action

**Gap.** If A has one card, B has one card of the same rank, and A draws B's last card, A must
discard the matching pair. Both players reach zero. With only two active players, the game has no
winner.

**Why it matters.** It is reachable in the literal rules. It is the strongest argument for Joker
seeding: the Joker holder cannot reach zero, so if the Joker is always held, only one of the last
two can be eliminated by this line.

**Recommended ruling.** With Joker seeding, this line cannot eliminate both last players. As a
fallback, if zero active players remain, the game is a **draw**: no winner, no rating change,
rematch offered. Log the state and reveal the seed.

**Blocks implementation:** yes, for the fallback.

### E-07 Forfeit or removal while holding the Joker

**Gap.** Rule 15 says an eliminated player's cards are discarded, but the Joker cannot be discarded
and must remain in play. The rules do not cover leaving, kicking, or disconnecting permanently.

**Recommended ruling.** **[ASSUMPTION]** A forfeit/kick eliminates the leaver. Their non-Joker
cards are discarded face-up. The Joker transfers to the next active player clockwise, with a public
event, and does not eliminate the receiver. If no other active player exists, the game is void and
no winner is recorded.

**Alternative.** Return the Joker to the deck and reshuffle. This changes the seed mid-game and
breaks replay; avoid.

**Blocks implementation:** no, but it must be specified before launch.

### E-08 Timeouts and AFK players

**Gap.** No turn timer is defined. Online play needs one or a single AFK player stalls the table.

**Recommended ruling.** **[ASSUMPTION]** 45 seconds per decision. At 35 seconds, warn. On timeout,
auto-play a documented action: draw from the deck if available; otherwise target the active
opponent with the most cards (tie: next clockwise); choose the first matching card; discard the
drawn card if legal, otherwise the highest-rank non-Joker. Log as `AUTO_ACTION` with reason
`TIMEOUT`. Private tables may choose 30/45/60/90 seconds in the lobby.

**Blocks implementation:** no.

### E-09 Disconnect, reconnect, and bot takeover

**Gap.** The rules assume all players are present. A dropped connection must not freeze or
unfairly eliminate a player.

**Recommended ruling.** **[ASSUMPTION]** 90-second reconnect grace. The seat remains active and
the turn timer keeps running. If the grace expires, a simple bot plays until the player returns;
the human can reclaim the seat at the start of any turn. If all players disconnect, pause the
timer and persist the table for 24 hours.

**Blocks implementation:** no, but it affects the turn architecture.

### E-10 Eliminated and spectator visibility

**Gap.** Eliminated players and spectators could leak live hands over voice.

**Recommended ruling.** **[ASSUMPTION]** Eliminated players and spectators receive public state
only. They never see live hands. Their elimination discards are already public, so they learn
nothing extra. Put them in a separate “gallery” voice channel or mute them from the active table
voice by default; the host may allow gallery chat.

**Blocks implementation:** no, but it is a security requirement.

### E-11 Face-up or face-down elimination discards

**Gap.** Rule 15 says remaining cards are discarded but not whether they are revealed.

**Recommended ruling.** **[ASSUMPTION]** Face-up, ordered, public. It is dramatic, it preserves a
single public discard pile, and it prevents eliminated players from holding secret information
that active players do not have.

**Blocks implementation:** no.

### E-12 Deck exhaustion mid-turn

**Gap.** The rules say “once the central deck is empty,” but a player can empty it by drawing the
last card.

**Recommended ruling.** The draw source is evaluated at the start of each turn. If the deck had
one card and it was drawn, the deck is now empty and the next player uses hand draws. The current
turn resolves normally.

**Blocks implementation:** no.

### E-13 No reshuffle

**Gap.** Many card games reshuffle the discard pile when the draw pile empties. These rules do not
say to.

**Recommended ruling.** **[ASSUMPTION]** No reshuffle. The discard pile is out of play. Once the
deck is empty, all draws come from hands. This preserves the endgame pressure and the public
information in the discard.

**Blocks implementation:** no.

### E-14 Multiple matches and match choice

**Gap.** Rule 9 says choose one matching card but does not say whether the player may decline.

**Recommended ruling.** Matching is mandatory. With one match, auto-resolve it (with an animation
and a short confirmation if the player wants to inspect). With multiple matches, show a choice
modal; the drawn card is fixed and cannot be selected as the match. The chosen card and the drawn
card go to the discard together.

**Blocks implementation:** no.

### E-15 Hand size cap

**Gap.** No hand cap is stated. The rules imply a maximum of six after a draw, because the player
then discards at least one.

**Recommended ruling.** No separate cap is needed. Starting at five, a draw makes six, and the
resolution returns the hand to five or four. If a future rule adds extra draws, cap at six and
define overdraw; not in v1.

**Blocks implementation:** no.

### E-16 Target with zero cards

**Gap.** Rule 6 says draw from another active player's hand, but an active player with zero cards
is eliminated and should not be a target.

**Recommended ruling.** Only active players with at least one card are legal targets. A player
reaches zero and is eliminated in the same event that removes their last card; they cannot be
targeted afterward.

**Blocks implementation:** no.

### E-17 Joker holder with only the Joker

**Gap.** The rules do not say whether a player may hold only the Joker.

**Recommended ruling.** Yes. The Joker holder is never eliminated for having zero non-Joker cards;
they have one card, the Joker. On their turn they draw a normal card, cannot match (no other card),
and must discard it, returning to Joker-only. This is a legitimate and tense endgame state.

**Blocks implementation:** no.

### E-18 First player and dealer

**Gap.** No starting player is defined.

**Recommended ruling.** **[ASSUMPTION]** Choose a random dealer; deal round-robin clockwise; the
first turn is the seat clockwise from the dealer. Show a dealer chip in the lobby and deal
animation. Alternatively, choose the first player directly at random. Either is fair; pick one and
keep it consistent in the replay.

**Blocks implementation:** no, but the replay needs it.

### E-19 Minimum players mid-game

**Gap.** The game supports 3–8, but players can leave mid-game.

**Recommended ruling.** A table needs 3 players to start. Once started, it continues with 2 active
players and ends when 1 remains. If active players fall to 1, apply victory/coda. If 0, draw/void.

**Blocks implementation:** no.

### E-20 Rematch and seat changes

**Gap.** No rematch procedure is defined.

**Recommended ruling.** After results, the host can start a rematch with the same seats and a new
seed. Players may leave or swap seats in the lobby; the host can fill empty seats. No mid-game
joins.

**Blocks implementation:** no.

### E-21 Draw card visibility

**Gap.** The rules do not say who sees a card drawn from a hand.

**Recommended ruling.** The drawer sees it. Other players see only the source and the result. If
it is discarded, it becomes public. If it is kept, it stays hidden. A Joker transfer is public
because the previous holder is eliminated.

**Blocks implementation:** no, but redaction depends on it.

### E-22 Suits, rank order, and duplicates

**Gap.** The rules say “matches the rank,” not whether suits matter or how many copies exist.

**Recommended ruling.** One standard 52-card deck plus one Joker. Four suits per rank, so up to
four copies of a rank exist across hands and deck. Matching is rank-only. A hand can hold up to
four of a rank; a fifth is impossible. Rank order is irrelevant to legality; use A, 2–10, J, Q, K
only for display and deterministic sorting.

**Blocks implementation:** no.

### E-23 Chat, emotes, and voice

**Gap.** Social features are not in the rules.

**Recommended ruling.** Text chat and a fixed emote set are optional, rate-limited, and never carry
game actions. Voice is opt-in, push-to-talk by default, and never recorded. See
[Voice](../architecture/voice.md).

**Blocks implementation:** no.

### E-24 Host powers

**Gap.** The host role is not defined.

**Recommended ruling.** The host can start the game, choose table settings, kick a player in the
lobby, mute a player, transfer host, and start a rematch. The host cannot see hands, change rules
mid-game, or alter the seed.

**Blocks implementation:** no.

## 8. Recommended ruling summary

If all recommendations are accepted, the v1 ruleset is:

- 3–8 players; 53 cards; 5 each; random dealer; first turn clockwise from the dealer.
- Joker seeding guarantees an initial holder.
- Turn: draw from deck until empty, then choose an opponent and draw a random card from their hand.
- Normal draw: mandatory match (choose one if several), otherwise discard one non-Joker of choice.
- Joker draw: eliminate the previous holder if it came from a hand; become the holder; check
  victory; if the game continues, discard one non-Joker.
- Zero cards eliminates; the Joker holder cannot reach zero; the last active player must hold the
  Joker.
- Elimination discards are face-up; the discard is public; no reshuffle.
- 45-second timer; 90-second reconnect grace; bot takeover; forfeit transfers the Joker.
- Eliminated players and spectators see public state only.

## 9. Decision checklist

| # | Question | Recommendation | Blocks build? |
|---|---|---|---|
| 1 | Guarantee an initial Joker holder? | Yes, Joker seeding | yes |
| 2 | Does a Joker draw force a discard? | Yes, after victory check | yes |
| 3 | Who chooses the hand-draw target? | Drawer chooses player, card random | yes |
| 4 | Does taking a last card eliminate? | Yes, immediately | no |
| 5 | What if the last two eliminate each other? | Draw/void (prevented by seeding) | yes |
| 6 | Forfeit while holding the Joker? | Transfer to next active | no |
| 7 | Eliminated cards face-up? | Yes | no |
| 8 | Reshuffle discard when deck empties? | No | no |
| 9 | Turn timer? | 45 s with auto-action | no |
| 10 | Spectators see hands? | No | no |

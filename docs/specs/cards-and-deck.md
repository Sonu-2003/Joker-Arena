# Card & Deck Data Model

**Version:** 0.1 · **Updated:** 2026-12-06
**Read with:** [Rules](rules.md) · [Game state](game-state.md)

## 1. Composition

One deck, 53 physical cards: 52 standard cards plus one Joker.

| Suit | Symbol | Ranks | Count |
|---|---|---|---|
| Clubs | ♣ | A, 2, 3, 4, 5, 6, 7, 8, 9, 10, J, Q, K | 13 |
| Diamonds | ♦ | A, 2, 3, 4, 5, 6, 7, 8, 9, 10, J, Q, K | 13 |
| Hearts | ♥ | A, 2, 3, 4, 5, 6, 7, 8, 9, 10, J, Q, K | 13 |
| Spades | ♠ | A, 2, 3, 4, 5, 6, 7, 8, 9, 10, J, Q, K | 13 |
| Joker | ★ | — | 1 |
| **Total** | | | **53** |

There are four copies of each rank across different suits. The Joker has no rank and no suit.
Matching is rank-only; suits are cosmetic for rules and useful for display, logging, and tests.

## 2. Card identity

Each card face is unique, so the face ID is the instance ID. This keeps zones and logs readable.

```
CardId = "A♣" | "2♣" | ... | "K♠" | "JOKER"
```

For machine-readable IDs, use ASCII:

```
CardId = "<RANK><SUIT>" | "JOKER"
RANK   = "A" | "2".."10" | "J" | "Q" | "K"
SUIT   = "C" | "D" | "H" | "S"
```

Examples: `AS` (ace of spades), `10H` (ten of hearts), `JOKER`.

### Card record

```json
{
  "id": "10H",
  "rank": "10",
  "suit": "H",
  "isJoker": false,
  "label": "Ten of Hearts",
  "shortLabel": "10♥"
}
```

```json
{
  "id": "JOKER",
  "rank": null,
  "suit": null,
  "isJoker": true,
  "label": "The Joker",
  "shortLabel": "★"
}
```

`label` is localisable; `shortLabel` is display. Neither is used for rules.

### Rank order

Display and deterministic sorting use:

```
A, 2, 3, 4, 5, 6, 7, 8, 9, 10, J, Q, K
```

Aces are low for display only. Rules never compare rank order; they compare equality.

## 3. Zones

Every card is in exactly one zone:

| Zone | Representation | Visibility |
|---|---|---|
| `DECK` | ordered array, bottom → top; draw from the end | server only |
| `HAND` | ordered array per seat, acquisition order | owner only |
| `DISCARD` | ordered array of `DiscardEntry` | public |
| `LIMBO` | the single `drawn` card while resolving | drawer only |

Moving a card is always remove-then-append, never copy. A card in two zones is an invariant
failure. The Joker never enters `DISCARD` during play.

## 4. Dealing

Input: 3–8 seats, 53-card deck, `jokerSeeding` flag.

1. Shuffle the 53-card deck with the seeded Fisher-Yates procedure.
2. Deal five cards to every player in round-robin order, beginning with the seat clockwise from
   the dealer. Each card is appended to the recipient's hand.
3. If `jokerSeeding` is true and the Joker is still in the deck:
   - Choose a uniformly random occupied seat.
   - Choose a uniformly random card in that hand.
   - Swap that card with the Joker; place the swapped card into the deck.
   - Reshuffle the central deck.
   - The chosen seat is the initial holder.
4. If the Joker was dealt to a hand, that seat is the initial holder.
5. Record `jokerHolderSeat`.
6. Choose the first active seat: the seat clockwise from the dealer. Set `source = DECK` if the
   deck is non-empty, else `HAND`.
7. Emit one private `HAND_DEALT` event per player and a public `GAME_STARTED` event with the seed
   commit.

### Why seeding

The literal deal leaves the Joker in the deck 13/53 to 38/53 of the time depending on player count.
That creates the rule-14 deadlock and the zero-winner double elimination. Seeding keeps five-card
hands, keeps 53 cards, and guarantees the Joker is held from the first turn. It is marked
**[ASSUMPTION]** pending approval.

### Deal distribution

With seeding, the Joker is equally likely to start with any occupied seat (1/n). The remaining 52
cards are distributed uniformly subject to hand sizes. The swapped card is shuffled back, so no
player can infer its position from the deal.

## 5. Shuffle

Requirements:

- Uniform over all 53! permutations.
- Unbiased integer range; no modulo bias.
- Deterministic given the seed.
- Auditable after the game via commit-reveal.

Procedure (conceptual, not code):

1. Generate a 32-byte seed from the server CSPRNG at game start.
2. Publish `commit = SHA-256(seed)` before dealing.
3. Derive a deterministic byte stream from the seed (HMAC-SHA256 counter mode or an audited
   ChaCha20 implementation).
4. For `i` from `n-1` down to `1`:
   - Draw an unbiased integer `j` in `[0, i]` using rejection sampling.
   - Swap `deck[i]` and `deck[j]`.
5. Store the seed server-side; reveal it at game over.

Do not use `Math.random`, `Array.sort` with a random comparator, or a modulo of a random integer.

### Testing the shuffle

- 4-card deck, 24,000 shuffles: each of the 24 orders should be near 1,000. Chi-square above
  about 41.6 at 23 degrees of freedom indicates bias at p < 0.01.
- 53-card deck: each card's position distribution should be near uniform; test a large sample with
  a chi-square or per-position confidence interval.
- Joker position: uniform over 53 before seeding; uniform over occupied seats after seeding.

## 6. Drawing

### From the deck

- Precondition: `deck.length > 0`.
- Take `deck[deck.length - 1]`.
- Remove it from the deck.
- Put it in `drawn` with `from = DECK`.
- The card is visible to the active player only.

### From a hand

- Precondition: deck empty; target active, not self, `hand.length > 0`.
- Choose `i` uniformly in `[0, hand.length - 1]`.
- Remove `hand[i]`; append it to `drawn`.
- The card is visible to the drawer only.
- If the target's hand is now empty, eliminate the target immediately.

Hand order is acquisition order and is never sorted in authoritative state. The UI may sort a
copy for display. This makes the random index reproducible.

## 7. Discarding

A discard moves one or two cards from `HAND`/`LIMBO` to `DISCARD` and records:

```json
{
  "cardId": "10H",
  "fromSeat": 2,
  "reason": "MATCH | NO_MATCH | ELIMINATION | FORFEIT",
  "at": 1765000000000,
  "pairId": "pair-42"
}
```

- A match discards the drawn card and the chosen matching card with the same `pairId`.
- A no-match discard moves one non-Joker card.
- An elimination discard moves every remaining non-Joker card of the eliminated player.
- The Joker is never discarded during play.

The discard pile is public and ordered. It is the table's memory: every card that has left a hand
is visible, except cards still hidden in hands and the deck.

## 8. Serialization

### Snapshot

The server stores a JSON snapshot of the table state plus the event log. The snapshot contains
hands and deck order and is **never** sent to a client. The client receives a redacted projection.

### Redacted view

```json
{
  "tableId": "...",
  "code": "7K3M9Q2A",
  "status": "PLAYING",
  "phase": "AWAITING_DISCARD",
  "activeSeat": 2,
  "source": "HAND",
  "deckCount": 0,
  "discard": [{ "cardId": "10H", "fromSeat": 0, "reason": "MATCH" }],
  "seats": [
    { "seatIndex": 0, "name": "Mara", "status": "ACTIVE", "handCount": 4, "connected": true },
    { "seatIndex": 1, "name": "Cass", "status": "ELIMINATED", "handCount": 0, "connected": true },
    { "seatIndex": 2, "name": "Theo", "status": "ACTIVE", "handCount": 6, "connected": true }
  ],
  "you": { "seatIndex": 2, "hand": ["AS", "7C", "7D", "2H", "KH", "JOKER"] },
  "pending": { "type": "DISCARD", "options": ["AS", "7C", "7D", "2H", "KH"] },
  "deadlineAt": 1765000045000,
  "version": 42
}
```

`you.hand` is present only for the owning player. A spectator gets no `you` hand and no `pending`
options that reveal hidden cards; they see only public state.

### Versioning

`schemaVersion` increments only for breaking persisted-state changes. The server migrates old
snapshots on load or abandons tables older than the retention window. Event payloads carry their
own version in the envelope.

## 9. Assets

| Asset | Format | Notes |
|---|---|---|
| Card face frame | SVG/CSS | one frame, rank/suit drawn with text and SVG pips |
| Suit pips | SVG | custom, single colour, currentColor |
| Card back | SVG | burgundy lattice, gold hairline, mask motif |
| Joker illustration | SVG (primary) | custom line art, gold foil accents, scales cleanly |
| Table felt | CSS + SVG noise | no large raster; tileable grain |
| Avatars | generated SVG | deterministic house sigils from `avatarSeed` |
| Fonts | WOFF2 | OFL: display serif + UI sans + mono for codes |

The Joker is the only bespoke illustration. It should be authored as SVG so it stays crisp at
4K, ships in a few KB, and can be animated with masks and gradients without a raster pipeline.
If a generated raster is used for concept exploration, the final asset must be vector-traced or
re-authored and its provenance recorded.

## 10. Validation checklist

- [ ] 53 unique IDs; 13 per suit; ranks complete; exactly one Joker.
- [ ] Deal produces 5 per player for 3–8 players; remainder = 53 − 5n.
- [ ] No duplicate card in any hand, deck, or discard.
- [ ] Joker in exactly one zone; never discard.
- [ ] Shuffle uniform (chi-square) and deterministic for a seed.
- [ ] Same seed + same actions ⇒ same deck/hand/discard order.
- [ ] Hand order is acquisition order; display sorting is a separate pure function.
- [ ] Redacted view contains no opponent card IDs in any field, including errors and logs.

# Turn Management Architecture

**Version:** 0.1 · **Updated:** 2026-12-06
**Read with:** [Game state](game-state.md) · [Rules](rules.md) · [Elimination & victory](elimination-victory.md)

## 1. Seat ring

Seats are fixed slots `0..7` arranged clockwise around the table. A seat is `EMPTY`, `ACTIVE`,
`ELIMINATED`, or `LEFT`. Only `ACTIVE` seats take turns.

```
        0
   7         1
 6             2
   5         3
        4
```

- **Dealer:** chosen uniformly at random at game start. The dealer chip is visible in the lobby.
- **First player:** the next `ACTIVE` seat clockwise from the dealer.
- **Direction:** clockwise, seat index increasing, wrapping `7 → 0`.
- **Skipping:** `ELIMINATED` and `LEFT` seats are skipped. `ACTIVE` but disconnected seats are
  **not** skipped; their timer and bot keep the game moving.
- **Round:** increments each time the search wraps past seat 7.
- **Rematch:** new random dealer and new seed; seats are kept.

The seat ring is fixed for the whole game. A player cannot change seats mid-game. Empty seats can
be filled only in the lobby.

## 2. Turn lifecycle

```
TURN_STARTED
   │
   ├─ deck non-empty ──► AWAITING_DRAW ──DRAW_FROM_DECK──┐
   │                                                     │
   └─ deck empty ─────► AWAITING_TARGET ──DRAW_FROM_HAND─┤
                                                         ▼
                                                   RESOLVE DRAW
                                                         │
                         ┌───────────────────────────────┼──────────────────────────┐
                         │                               │                          │
                   no match                         one match                 multiple matches
                         │                               │                          │
                         ▼                               ▼                          ▼
                 AWAITING_DISCARD                 discard pair               AWAITING_MATCH
                         │                               │                          │
                         │                               │                    CHOOSE_MATCH
                         └───────────────┬───────────────┴──────────────────────────┘
                                         ▼
                                   AFTER DISCARD
                                         │
                              ┌──────────┴──────────┐
                              │                     │
                        zero cards              still active
                              │                     │
                              ▼                     ▼
                        ELIMINATE              VICTORY CHECK
                              │                     │
                              └──────────┬──────────┘
                                         ▼
                                   TURN_ENDED
                                         │
                                         ▼
                                   next ACTIVE seat
```

`RESOLVE DRAW` and `AFTER DISCARD` are synchronous steps inside one server action. The client only
ever observes the phase before the action and the events after it.

## 3. Phase responsibilities

| Phase | Who acts | What the client shows | Server waits for |
|---|---|---|---|
| `AWAITING_DRAW` | active player | Deck glowing, “Draw” prompt, deck count | `DRAW_FROM_DECK` or timeout |
| `AWAITING_TARGET` | active player | Seats highlighted, hand counts, “Choose a hand” | `DRAW_FROM_HAND` or timeout |
| `AWAITING_MATCH` | active player | Drawn card + matching cards, choice modal | `CHOOSE_MATCH` or timeout |
| `AWAITING_DISCARD` | active player | Hand with eligible cards, Joker locked | `CHOOSE_DISCARD` or timeout |
| `GAME_OVER` | no one | Winner, Joker, revealed hands, rematch | `REMATCH` / `LEAVE` |

The client never decides the next phase. It renders the server's phase and offers only the
server-provided options.

## 4. Timers

### Values

| Timer | Default | Range | Notes |
|---|---|---|---|
| Decision | 45 s | 30/45/60/90 s in private tables | Applies to draw, target, match, discard |
| Presentation grace | 3 s | fixed | Added to the server deadline so deal/draw animations do not eat the clock |
| Reconnect grace | 90 s | fixed | After this, bot control |
| Table expiry | 24 h | fixed | Idle or finished table deletion |
| Alarm slack | 250 ms | fixed | Avoids racing a player action at the deadline |

`deadlineAt = turnStartedAt + presentationGrace + turnSeconds`. The client starts the visible
countdown after the turn animation completes; the server enforces the absolute deadline.

### Alarm strategy

- One alarm per table at a time: the earliest of turn deadline, reconnect grace, and expiry.
- Set the alarm at `TURN_STARTED`; delete it when the player acts; set the next one at the next
  turn.
- On alarm: reload state, check `phase`, `version`, and `deadlineAt`.
  - If the deadline is in the future, re-arm and return (clock skew or early wake).
  - If the turn already advanced, no-op.
  - Otherwise run the auto-action through the same reducer as a human action, tagged
    `AUTO_ACTION` / `TIMEOUT`.
- `setAlarm` is a SQLite row write on the free plan; one per turn is acceptable. Avoid one per
  action.

### Timeout policy (v1)

The auto-action is deterministic and documented in the UI.

| Phase | Choice |
|---|---|
| `AWAITING_DRAW` | Draw from the deck |
| `AWAITING_TARGET` | Target the active opponent with the most cards; tie → next clockwise; card is random |
| `AWAITING_MATCH` | Choose the first option in canonical rank/suit order |
| `AWAITING_DISCARD` | Discard the drawn card if it is legal and not the Joker; otherwise the highest-rank non-Joker; tie → suit order C, D, H, S |

The auto-action is logged with `reason = TIMEOUT`, the options considered, and the choice. It is
part of the replay.

### Pause

If **all** connected players drop, pause at the next turn boundary: clear the turn alarm, set
`pausedAt`, and keep the phase. The first reconnect resumes with a fresh 45-second timer and a
“Table resumed” event. Pausing is not allowed while at least one player is connected, to prevent
timer abuse. If no one returns within 24 hours, the table is abandoned and deleted.

## 5. Disconnect and reconnect

| Event | Effect |
|---|---|
| Socket closes | `connected = false`; seat stays `ACTIVE`; timer continues |
| Reconnect within grace | Replace the old socket; `connected = true`; send snapshot; no timer reset |
| Grace expires | `botControlled = true`; bot uses the timeout policy with a 1.2 s presentation delay |
| Human returns while bot-controlled | Reclaim at the start of the next turn; `botControlled = false` |
| Human returns mid-turn | They may act immediately if it is their turn; bot yields |
| Player leaves voluntarily | Treated as forfeit; see [Elimination](elimination-victory.md) |
| Host disconnects | Host powers stay with the seat; if the host leaves, transfer to the next occupied seat |

A reconnect does not reveal anything new: the snapshot contains only that player's hand and public
state. The old socket is closed with code `4001` (“replaced”) so two tabs cannot both act.

## 6. Action pipeline

```
receive(message)
  → size/rate/schema check
  → session identity check
  → table membership check
  → requestId dedupe
  → expectedVersion check
  → phase/turn guard
  → payload guard (card in hand, target active, option legal)
  → reducer (synchronous, no awaits)
  → invariant assertions
  → persist state + events + idempotency row (transaction)
  → broadcast redacted events to each socket
  → set/delete alarm
  → ack to sender
```

Rules:

- **Single writer.** The Durable Object serializes actions. The reducer itself is synchronous.
- **No optimistic mutation.** The client may show a pending animation but must not remove a card
  until the server event confirms it.
- **Idempotency.** A repeated `requestId` returns the stored result and does not act twice.
- **Versioning.** `expectedVersion` must equal the current version; otherwise `STALE_STATE` and a
  fresh snapshot.
- **Atomic persistence.** The state snapshot, events, and idempotency record commit together. If
  persistence fails, the in-memory state is reloaded from storage and the action is rejected with
  `PERSISTENCE_ERROR`.
- **No interleaving.** Do not `await` network or storage between validation and mutation. If the
  storage API forces an await, use the platform's concurrency guard for the critical section.

## 7. Event ordering

For one action, events are emitted in causal order. A Joker draw and a normal draw differ:

```
Joker draw from a hand:
CARD_DRAWN (private to drawer; public split)
JOKER_DRAWN
PLAYER_ELIMINATED (previous holder, JOKER_TAKEN)
[rule-8 discard events, if the game continues]
GAME_OVER or TURN_ENDED
TURN_STARTED (next)

Normal draw from a hand:
CARD_DRAWN (private to drawer; public split)
PLAYER_ELIMINATED (target, ZERO_CARDS — only if their last card was taken)
MATCH_DISCARDED or CARD_DISCARDED
PLAYER_ELIMINATED (drawer, ZERO_CARDS — only if they emptied their own hand)
GAME_OVER or TURN_ENDED
TURN_STARTED (next)
```

The client applies events in `seq` order. If a gap is detected, it requests a snapshot. Animations
may queue, but the logical state is applied immediately so the next prompt is correct.

## 8. Latency and presentation

- The client measures `serverNow` from each event and maintains a clock offset.
- The countdown uses `performance.now()` and the offset; it does not trust the local wall clock.
- A local action is locked until the server ack or a 5-second timeout. On timeout, retry with the
  same `requestId`.
- Animations are driven by events, not by a timer that guesses the outcome.
- If an event arrives during an animation, queue it; do not drop it. A fast player can act before
  the previous animation ends; the UI should compress or skip non-essential motion.
- The 3-second presentation grace is invisible to the countdown; it exists so the first decision
  is not penalised by the deal animation.

## 9. Turn edge cases

| Case | Behavior |
|---|---|
| Deck empties on this draw | Current turn resolves; next turn uses `HAND` |
| Target's last card taken | Target eliminated immediately; drawer continues resolving |
| Drawer matches and reaches zero | Drawer eliminated; next active advances from their seat |
| Drawer draws Joker and is now sole active | Game over immediately; no discard |
| Drawer draws Joker, game continues | Drawer discards one non-Joker (recommended E-03) |
| Active player forfeits | Eliminate, transfer Joker, advance from their seat |
| Next seat is eliminated | Skip |
| Next seat is disconnected | Do not skip; timer/bot applies |
| All remaining seats eliminated | Draw/void (prevented by seeding) |
| Timeout at the same moment as an action | First valid commit wins; the other gets `STALE_STATE`/`WRONG_PHASE` |
| Rematch requested by non-host | Reject `NOT_HOST` |
| Action after game over | Reject `WRONG_PHASE` |

## 10. Test hooks

The engine takes an injected clock and RNG, so tests can:

- Advance to a deadline without waiting.
- Force a specific shuffle or hand-draw index.
- Replay an action log and compare hashes.
- Simulate 8 clients, random disconnects, and duplicate actions.
- Assert that every timeout produces a legal action and a `TURN_STARTED` event.

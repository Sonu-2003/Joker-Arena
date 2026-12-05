# Security & Anti-Cheat Architecture

**Version:** 0.1 · **Updated:** 2026-12-06
**Read with:** [Multiplayer](multiplayer.md) · [Game state](../specs/game-state.md)

## 1. Threat model

| # | Threat | Impact | Likelihood | Primary control |
|---|---|---|---|---|
| T-01 | Client reads another player's hand | Game ruined | High if client-authoritative | Server redaction; hands never sent |
| T-02 | Client sends illegal or forged actions | Cheating | High | Server-side validation + turn guards |
| T-03 | Replay or duplicate action | Double draw/discard | Medium | Idempotency by `requestId` |
| T-04 | Stale action applied out of order | State corruption | Medium | `expectedVersion` + single writer |
| T-05 | Session hijack / seat theft | Account takeover | Medium | Signed HttpOnly cookie, short-lived WS ticket, socket replacement |
| T-06 | Table code brute force | Uninvited join | Medium | Rate limits, optional PIN, code entropy |
| T-07 | Server manipulates shuffle | Unfair game | Low but unprovable | Commit-reveal + replayable log |
| T-08 | XSS via names or chat | Session theft | Medium | Escape by default, CSP, length caps |
| T-09 | CSRF on state-changing HTTP | Forced actions | Medium | SameSite + Origin check + POST-only |
| T-10 | DoS via message flood or huge payloads | Cost/outage | Medium | Size caps, rate limits, connection caps |
| T-11 | Voice IP disclosure | Privacy | Certain with P2P | Consent, disclosure, TURN option |
| T-12 | Collusion / screen share | Social cheating | High, unpreventable | Tournament mode, voice off, delayed spectate |
| T-13 | Free-tier exhaustion | Outage | Medium | Budget alarms, feature degradation |
| T-14 | Secrets in client bundle | TURN abuse, forgery | Medium | Server-only secrets, scoped credentials |

**Out of scope for v1:** account recovery, payments, ranked integrity, law-enforcement requests,
and preventing a player from photographing their own screen.

## 2. Trust boundaries

```
Untrusted: browser, all client input, voice media, display names, chat
        │
        ▼  HTTPS/WSS, session cookie, origin check, schema validation
Semi-trusted: Cloudflare edge (Pages Function)
        │
        ▼  internal binding, short-lived ticket
Trusted: Durable Object + pure engine + SQLite
```

- The client is an **input device and renderer**. It is never an authority.
- The gateway is a **filter**, not a decision-maker. It does not know the rules.
- The DO is the only place that decides legality and outcome.
- The engine is pure and testable; if it cannot be reasoned about, it cannot be trusted.

## 3. Core controls

### 3.1 Server authority

Every action is validated server-side in this order:

1. Frame size and rate.
2. Session and table membership.
3. `requestId` dedupe.
4. `expectedVersion` equality.
5. Phase and turn ownership.
6. Payload shape (Valibot schema).
7. Payload legality (card in hand, target active, option in `pending.options`).
8. Reducer, invariant assertions, atomic persist, broadcast.

A failure at any step rejects without mutation. The client cannot “try again with a different card”
inside one request; each request is one intent.

### 3.2 Redaction

- Opponent hands are never serialized into any outbound frame.
- The public event for a draw carries `{ source, targetSeat, deckCount }`, not the card.
- Private events are sent only to the owning socket.
- Error messages never echo hidden state; `CARD_NOT_IN_HAND` is generic and constant-time enough.
- Snapshot tests assert that a serialized frame for a non-owner contains no card IDs from that
  hand. This is a release gate, not a nice-to-have.

### 3.3 Session and identity

No accounts in v1. Identity is a **guest session**:

```
POST /api/session
  → generate 128-bit sessionId + 256-bit token
  → Set-Cookie: __Host-jt_session=<signed>; HttpOnly; Secure; SameSite=Lax; Path=/
  → store hash(sessionId) + display name in KV or DO
```

- The cookie is signed (HMAC) and HttpOnly; JavaScript cannot read it.
- The WS ticket is `HMAC(playerId|tableCode|exp)` valid for 60 s, minted after cookie validation.
- The DO trusts only the ticket, not a raw cookie.
- A player identity is `(sessionId, tableCode)`. Reconnecting with the same cookie reattaches.
- Losing the cookie loses the seat after the grace period; the bot continues, and the seat can be
  reclaimed only by the same cookie. There is no email recovery in v1, and this is disclosed.
- Display names: 1–20 visible characters, trimmed, escaped, no control characters, profanity
  filter optional and client-side only (server stores raw, renders escaped).

### 3.4 CSRF and origin

- All state-changing HTTP is `POST` with `Content-Type: application/json`.
- Reject requests whose `Origin` is not the app origin (allow-list per environment).
- `SameSite=Lax` on the session cookie; the WS handshake also checks `Origin`.
- No CORS wildcard. `Access-Control-Allow-Origin` is the exact app origin.

### 3.5 Input validation

- Valibot schemas shared between client and server for message shapes.
- Hard caps: name 20 chars, chat 200 chars, table code 8, payload object depth 4, JSON ≤ 4 KB.
- Unknown fields are rejected, not ignored, on action payloads.
- Numbers are finite integers in range; no `NaN`, no `Infinity`, no float seats.
- Card IDs must match the 53-card enum.

### 3.6 Rate limiting

| Scope | Limit | Action |
|---|---|---|
| Session → actions | 20 / 10 s | warn, then close `4008` |
| Session → chat | 5 / 10 s | drop excess |
| IP → create table | 5 / hour | 429 |
| IP → join attempt | 10 / min | 429 |
| IP → WS connect | 30 / min | 429 |
| Table → sockets | 16 (2 per seat) | close extras |

Limits are enforced at the gateway where possible (cheap) and in the DO for per-table accuracy.
Use Cloudflare's built-in rate limiting rules in production; keep the in-code limit as a backstop.

### 3.7 Transport

- HTTPS/WSS only; HSTS with `includeSubDomains`.
- TLS terminated at Cloudflare; no mixed content.
- CSP: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' wss:; media-src 'self' blob:; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`.
  Inline styles are required by CSS-in-JS-free custom properties and Framer Motion transforms;
  keep the policy as tight as the build allows and audit at M6.
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy` limits
  camera/mic to self.
- No third-party scripts in production. No analytics by default.

## 4. Fair shuffle and provable replay

### Commit-reveal

1. At `START_GAME`, the DO generates `seed` (32 bytes, `crypto.getRandomValues`).
2. `commit = SHA-256(seed)` is broadcast and stored before any card leaves the deck.
3. The engine shuffles deterministically from `seed`.
4. At `GAME_OVER`, the DO reveals `seed` and the public action log.
5. Anyone can replay: same seed + same actions ⇒ same final state hash.

This does not prove the server didn't choose a favorable seed, but it proves the shuffle was fixed
before play and the game was not retroactively altered. For a free social game, that is the right
cost/benefit. A future tournament mode can add player-contributed entropy:
`seed = HMAC(serverSeed, clientSeeds…)`, committed before reveal.

### Replay verifier

- Pure engine, no network, runnable in a test or a browser.
- Input: `{ schemaVersion, config, seed, actionLog }`.
- Output: final state hash + event hash.
- The server publishes the expected hashes at game over; the verifier compares.
- Keep the verifier small enough to audit and version it with the engine.

### What is not hidden

The seed reveals the whole shuffle, so at game over every hand is derivable. That is intended:
post-game transparency. During play, only the redacted view is available.

## 5. DoS and cost abuse

- Frame caps and rate limits above.
- One socket per seat (plus a short overlap during reconnect).
- Table creation requires a valid session; optional Cloudflare Turnstile on create if abuse appears
  (free, but adds friction; off by default).
- Voice signaling is capped per player (e.g. 40 SDP/ICE messages per minute).
- Feature flags: if daily requests or DO duration cross 80% of the free budget, disable new table
  creation and voice, keep live games playable. See [Deployment](../ops/deployment.md).
- Alarms are one per table; avoid per-action alarms.

## 6. Voice security

- Media is DTLS-SRTP, encrypted peer-to-peer; the server never sees audio.
- Signaling passes through the DO but only SDP/ICE; validate shape, cap size, never log SDP bodies.
- TURN credentials are short-lived HMACs minted server-side from a secret; never embed the secret.
- P2P exposes IP addresses to other players. This is disclosed before enabling voice, and a
  relay-only mode is offered for privacy (all media through TURN, higher latency and bandwidth).
- Push-to-talk is the default; open mic is opt-in per table.
- Mute/kick is a host power; the server enforces “kicked player is removed from the voice roster”
  and stops relaying their signaling.
- No recording, no transcription, no server-side audio processing in v1.

## 7. Privacy and data

- No accounts, no email, no phone. Display name + session cookie only.
- No analytics SDK. Optional privacy-friendly aggregate counters (e.g. games completed) stored in
  the DO, not per-user.
- Event logs are deleted with the table (24 h after finish).
- IPs are visible to Cloudflare (transport) and to peers in P2P voice (disclosed). The app does not
  store IPs.
- A short privacy page states exactly this: what is stored, for how long, and that voice is P2P.

## 8. Abuse and moderation

- Chat: rate-limited, escaped, length-capped; a client-side profanity filter is a preference, not a
  security control.
- Host can kick from the lobby and mute in voice. Mid-game kick is allowed only for a disconnected
  seat after grace, to avoid griefing.
- No global bans in v1; table codes and private groups are the boundary.
- Report path: a mailto link, not an in-app ticket system.

## 9. Security testing

| Test | Tool | Gate |
|---|---|---|
| Redaction: no opponent card IDs in any frame | Vitest snapshot + property test | CI blocking |
| Forged action rejected | Vitest per action/phase | CI blocking |
| Replay/duplicate request idempotent | Integration with DO | CI blocking |
| Stale version rejected | Integration | CI blocking |
| Rate limits | k6 / custom WS load | pre-launch |
| XSS in name/chat | Playwright payload set | CI blocking |
| CSP violations | Playwright console listener | CI blocking |
| Dependency vulnerabilities | `npm audit`, Dependabot | CI warning, blocking on high |
| Secret leakage in bundle | grep build output for TURN secret | CI blocking |
| Fairness replay | verifier vs 1,000 games | CI blocking |

## 10. Residual risks

- **Social cheating is unpreventable.** Voice collusion, screen sharing, and a second device cannot
  be stopped. Offer a competitive mode later with voice off and delayed spectating.
- **Guest sessions are not accounts.** Clearing cookies loses the seat. Disclose it.
- **P2P voice reveals IPs.** Disclose it and offer relay-only.
- **A malicious server can still cheat before commit.** Commit-reveal bounds it but does not
  eliminate it. Player-contributed entropy is the upgrade path.
- **Free-tier limits are hard ceilings.** Degrade gracefully; do not promise unlimited play.

# Free-First Deployment Plan

**Version:** 0.1 · **Updated:** 2026-12-06
**Read with:** [Architecture](../ARCHITECTURE.md) · [Multiplayer](../architecture/multiplayer.md) · [Voice](../architecture/voice.md)

## 1. Target

Ship and run Joker's Table with **no recurring bill** for a small audience, and degrade gracefully
when limits approach. “Free” means free tiers and open-source software, not “unlimited”. Every
limit below is treated as a hard boundary with a budget and an alarm.

Primary target: **20 concurrent active tables**, **200 completed games/day**, voice optional.
That is roughly 100–400 players/day for a social game, which is the launch ambition.

## 2. Chosen platform

| Layer | Service | Plan | Why |
|---|---|---|---|
| Static SPA | Cloudflare Pages | Free | Global CDN, preview deploys, 500 builds/month |
| API gateway | Pages Functions (or a Worker) | Free | Same origin, cookie and WS upgrade |
| Table authority | Durable Objects (SQLite) | Free | Single writer, hibernation, alarms |
| DNS/TLS | Cloudflare | Free | Included with the domain |
| Voice relay | Metered Open Relay (TURN) | Free 20 GB/month | Only when P2P fails |
| Source/CI | GitHub + Actions | Free | 2,000 min/month private, unlimited public |
| Fonts | OFL fonts, self-hosted | Free | No runtime request |
| Assets | Original SVG/CSS/CC0 | Free | No paid packs |
| Errors | Console + `wrangler tail` | Free | No SaaS dependency |

Optional, only if needed: a cheap domain (~$10/year, the one non-zero cost) or a free
`*.pages.dev` subdomain.

## 3. Limits that matter

Verified from current Cloudflare documentation at design time. **Re-verify at M0 and before
launch**; plans change.

| Resource | Free limit | Our budget |
|---|---|---|
| Workers requests | 100,000/day | ≤ 60,000 (60%) |
| Workers CPU | 10 ms/request | actions are < 2 ms |
| Durable Object requests | 100,000/day | ≤ 60,000 |
| DO duration | 13,000 GB-s/day | ≤ 6,000 (≈ 46 table-hours at 128 MB) |
| DO SQLite rows read | 5,000,000/day | ≤ 2,500,000 |
| DO SQLite rows written | 100,000/day | ≤ 60,000 |
| DO storage | 5 GB | ≤ 1 GB |
| Pages builds | 500/month | ≤ 100 |
| Pages files | 20,000 | < 200 |
| Pages file size | 25 MiB | assets < 1 MiB |

**WebSocket billing:** messages are billed at **20:1** against requests on the Workers free plan.
A 4-player game with ~60 actions and ~200 events is ~4,000 request-equivalents, so ~15 games/day
per 60k budget if every byte counted naively. In practice hibernation and event batching keep this
far lower; measure, don't assume.

**The tightest constraint is DO row writes (100k/day), not requests.** Design for ≤ 5 writes per
action and one alarm per turn:

| Write | Per action | Notes |
|---|---|---|
| snapshot row update | 1 | single row |
| event rows | 1–3 | batch when possible |
| idempotency row | 1 | expire after 24 h |
| alarm | 0–1 | one per turn, not per action |

At 60 actions/game × 5 writes = 300 writes/game → ~200 games/day fits in 60k writes. Alarm writes
are on top; one per turn (~40/game) → 8k. Acceptable, but monitor.

**DO duration:** 13,000 GB-s/day at 128 MB ≈ 101,562 object-seconds ≈ 28 object-hours/day if
always awake. Hibernation must work, or a handful of tables exhausts the day. Budget 6,000 GB-s and
alert at 50%.

## 4. Architecture for free

```
Pages (static)  ──►  Pages Function /api/*  ──►  Durable Object per table
      │                     │                          │
      │                     └── session cookie          └── SQLite (snapshot, events, idempotency)
      │
      └── voice: P2P mesh, signaling via DO, TURN only when needed
```

- **Same-origin** avoids CORS and cookie `SameSite` complications.
- **Pages Functions** proxy the WebSocket upgrade to the DO. If this proves unreliable (test at
  M3), move the gateway to a standalone Worker on `api.<domain>` and keep Pages for assets. This is
  a routing change, not a rewrite.
- **No separate database.** SQLite in the DO is the database. No Supabase/Redis/Postgres.
- **No queue.** Alarms handle timers; events are written inline. If a queue becomes necessary for
  email/notifications, none exist in v1.

## 5. Cost guardrails

### Budgets as code

A daily cron Worker (free) reads a counter in the DO or a KV key and logs usage. It cannot read
Cloudflare's billing API on the free plan, so approximate:

- Increment a global counter per table action and per game.
- At 80% of the estimated daily action budget, set `FEATURE_FLAGS.degraded = true`.
- Degraded mode: block new table creation, disable voice, keep live games playable.
- At 95%, block new joins to existing lobby tables; let playing tables finish.

### Feature flags

| Flag | Default | Degraded |
|---|---|---|
| `allowCreateTable` | on | off |
| `allowVoice` | on | off |
| `allowNewJoins` | on | off (lobby only) |
| `maxTables` | 20 | existing count |
| `voiceMaxPlayers` | 8 | 6 or off |

Flags live in a KV key or a `meta` row; flipping them takes effect on the next request.

### Alerts

- Cloudflare dashboard notification at 50% and 80% of Workers requests (manual setup; free).
- A daily summary Worker writes to the log; check `wrangler tail` during launch week.
- A simple uptime check (free external pinger) on `/health`.

## 6. Deploy pipeline

```
push → GitHub Actions
  ├─ check (lint, types, unit, build, size, docs)
  ├─ preview deploy (Pages) on PR
  └─ on main: deploy Pages + Worker/DO, run smoke E2E against production URL
```

- `wrangler deploy` for the Worker/DO; `wrangler pages deploy` or Pages Git integration for the SPA.
- Migrations: `wrangler d1` is not used; DO SQLite schema is created on first wake with
  `PRAGMA user_version` checks inside the DO. No external migration tool.
- Secrets: `wrangler secret put SESSION_SECRET`, `TURN_SECRET`. Never in `wrangler.toml` or the
  repo.
- Environment separation: `staging` and `production` Workers with separate DO namespaces and
  secrets. Staging can share the free quota; keep load tests short.
- Rollback: keep the last two deploys; `wrangler rollback` for the Worker; Pages keeps prior
  deployments.

### wrangler.toml shape (implemented 2026-12-06, validated by `wrangler deploy --dry-run`)

```toml
name = "jokers-table"
main = "apps/server/src/index.ts"
compatibility_date = "2025-09-23"

[build]
command = "npm run build"

[assets]
directory = "./apps/web/dist"
not_found_handling = "single-page-application"
run_worker_first = ["/api/*"]

[durable_objects]
bindings = [{ name = "ROOMS", class_name = "TableRoomDO" }]

[exports.TableRoomDO]
type = "durable-object"
storage = "sqlite"
```

## 7. Domain and TLS

- Start on `*.pages.dev` and `*.workers.dev` (free).
- Add a custom domain later (the only paid item) if the game finds an audience.
- TLS and HTTP/3 are automatic. HSTS enabled at the zone.
- `pages.dev` and `workers.dev` are on the public suffix list; cookies must be scoped carefully.
  Same-origin through Pages Functions avoids a cross-site cookie entirely.

## 8. Voice on a budget

- P2P by default: **$0**.
- TURN: Metered Open Relay free tier, 20 GB/month. At 32 kbps, 20 GB ≈ 1,400 hours of relayed
  audio total. Relay only when direct fails, so most traffic is free.
- Credentials are minted server-side with a 1 h TTL; no secret in the client.
- If TURN quota is exhausted, relay-only peers fail; direct peers continue. Show a clear message.
- Voice is the first feature to disable in degraded mode because it is the largest variable cost.

## 9. Storage and retention

- One snapshot row per table (≤ 32 KB), events capped per game, idempotency rows 24 h.
- Delete tables 24 h after finish or 24 h after the last action. A storage alarm on wake handles
  expiry; a daily sweep Worker deletes any stragglers.
- Target < 1 GB total; at ~40 KB/table that is ~25,000 retained tables, far above the daily rate.
- No backups on the free plan. Acceptable for ephemeral social games; the fairness transcript is
  published at game over if players want a copy.

## 10. Capacity model

Assumptions: 4 players/table, 15 min/game, 40 turns/game, ~5 writes/action, ~1 alarm/turn.

| Metric | Per game | 200 games/day |
|---|---|---|
| Actions | ~60 | 12,000 |
| DO row writes | ~300 | 60,000 (**at 60% budget**) |
| DO requests | ~400 | 80,000 (**above 60% target**) |
| WebSocket msgs (20:1) | ~250 | 50,000 equiv |
| DO duration | ~4 min active | ~13 object-hours |

The request estimate is the risk. Mitigations:

- Batch events per action into one row write when possible.
- Use hibernation so idle time is not billed.
- Keep the client from polling; everything is event-driven.
- Reduce snapshot frequency if writes become the bottleneck (snapshot every 3 actions + replay).

Re-measure after M3 with real traffic. If 200 games/day does not fit, the honest options are:
reduce concurrency target, add a cheap paid plan (Workers Paid $5/month), or move the authority to
a free-tier VM (Oracle/other) with a persistent Node process. Choose with data, not optimism.

## 11. Alternatives considered

| Option | Free fit | Verdict |
|---|---|---|
| Cloudflare Workers + DO | Strong, but row-write ceiling | **Chosen** |
| PartyKit | Generous dev, production pricing unclear | Revisit if DO limits bite |
| Vercel + serverless functions | No durable WebSocket state | Reject |
| Netlify functions | Same | Reject |
| Supabase Realtime | Free tier pauses idle projects; no single-writer engine | Reject |
| Render/Fly free VMs | Sleep, cold starts, limited hours | Possible fallback for a Node authority |
| Oracle Cloud free ARM | Generous but ops burden and capacity risk | Fallback only |
| Self-hosted on a home machine | Not reliable, no TLS story | Reject for public |

The fallback if Cloudflare limits are hit: a single small Node/Bun process with SQLite on a free
VM, using the same engine and protocol, one process handling all tables with in-memory state and a
write-ahead log. The client changes only the base URL. This is why the engine is pure and the
protocol is transport-agnostic.

## 12. Observability on free

- Structured logs (`console.log` JSON) visible in `wrangler tail` and the dashboard.
- Log: table created, game started, action rejected (code only), game over, alarm fired, error.
  Never log hands, SDP, cookies, or secrets.
- `/health` returns build SHA, environment, and a coarse status (no secrets).
- Client error boundary reports to a local toast; no third-party error SaaS in v1.
- A public status page is optional and manual (a static page updated by hand).

## 13. Launch checklist

- [ ] Re-verify all free-tier limits against current docs.
- [ ] Production secrets set; staging separate.
- [ ] CSP, HSTS, cookie flags verified in a real browser.
- [ ] `wrangler tail` shows no hand/card IDs in logs.
- [ ] Redaction E2E passes against production.
- [ ] Bundle size, Lighthouse, and a11y budgets pass on the deployed URL.
- [ ] 8-player game completes; Joker reveal runs at 60 fps.
- [ ] Reconnect works across a real network drop.
- [ ] TURN credentials mint and a relay-only call connects.
- [ ] Degraded-mode flag tested (create blocked, live game continues).
- [ ] Table expiry deletes storage.
- [ ] Privacy page and voice disclosure live.
- [ ] Rollback tested (`wrangler rollback`, Pages previous deploy).
- [ ] Daily usage counter and alert thresholds set.

## 14. Post-launch operations

- **Daily:** check errors, usage vs budget, and one completed-game transcript.
- **Weekly:** dependency updates, replay a random game, review reject rate (a spike means a client
  bug or an attack).
- **Monthly:** re-check free-tier terms, prune stale tables, review bundle size.
- **On incident:** flip degraded flags first, then investigate; the game must remain playable for
  tables already in progress.

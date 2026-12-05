# Folder Structure & Repository Layout

**Version:** 0.1 · **Updated:** 2026-12-06
**Read with:** [Architecture](../ARCHITECTURE.md) · [Milestones](../plan/milestones.md)

## 1. Principles

- **One fact, one home.** The rules engine lives once and is imported by server, client hints, and
  tests. No copy-pasted card logic.
- **Pure core, thin shell.** `engine` has no DOM, network, clock, or randomness beyond an injected
  stream. Everything else wraps it.
- **Shared types, not shared state.** Protocol and card types are shared; runtime state is not.
- **Feature folders on the client.** A screen and its components, hooks, styles, and tests live
  together.
- **Zero-cost boundaries.** Workspaces are for separation and testability, not for publishing.
- **No generated code in the repo** except lockfiles and the docs index.

## 2. Top level

```
neon-rift/
├─ .agents/                    # installed skills (not app code)
├─ .github/
│  └─ workflows/
│     ├─ ci.yml                # lint, typecheck, unit, build, size, a11y
│     └─ deploy.yml            # Pages + Worker on main
├─ docs/                       # this package
├─ packages/
│  ├─ engine/                  # pure rules engine (no I/O)
│  ├─ protocol/                # message schemas + shared types
│  └─ ui/                      # optional shared primitives (design system)
├─ apps/
│  ├─ web/                     # React SPA (Vite)
│  └─ server/                  # Worker + Durable Object
├─ scripts/                    # dev/ops scripts (checks, seed tools)
├─ package.json                # workspace root, scripts, devDeps
├─ package-lock.json
├─ tsconfig.base.json
├─ .editorconfig
├─ .gitignore
├─ .npmrc                      # save-exact, engine-strict
├─ README.md
└─ LICENSE
```

`pnpm` is not installed on the target machine; use **npm workspaces**. If `pnpm` is adopted later,
the layout does not change.

## 3. `packages/engine`

```
packages/engine/
├─ src/
│  ├─ index.ts                 # public API: createGame, reduce, replay, hashState
│  ├─ cards.ts                 # 53-card catalogue, rank/suit helpers
│  ├─ shuffle.ts               # seeded Fisher-Yates + PRNG adapter
│  ├─ deal.ts                  # deal + Joker seeding
│  ├─ reduce.ts                # action dispatch
│  ├─ actions/
│  │  ├─ draw.ts
│  │  ├─ match.ts
│  │  ├─ discard.ts
│  │  ├─ forfeit.ts
│  │  └─ lobby.ts
│  ├─ eliminate.ts             # elimination + Joker custody
│  ├─ victory.ts               # victory check + coda
│  ├─ turn.ts                  # seat ring + advance
│  ├─ redact.ts                # per-viewer projection (shared with server)
│  ├─ invariants.ts            # assertions + dev checks
│  ├─ events.ts                # event constructors + ordering
│  ├─ hash.ts                  # canonical JSON + SHA-256
│  └─ types.ts                 # state, action, event types
├─ test/
│  ├─ cards.test.ts
│  ├─ shuffle.property.test.ts # fast-check + chi-square
│  ├─ deal.test.ts
│  ├─ reduce.test.ts           # every phase, legal + illegal
│  ├─ eliminate.test.ts
│  ├─ victory.test.ts
│  ├─ invariants.test.ts       # 10k random games
│  ├─ replay.test.ts           # seed + log ⇒ hash
│  └─ redact.test.ts           # no hidden card leaks
├─ package.json
└─ tsconfig.json
```

The engine is dependency-free except for a PRNG and hash utility. It must run in Node, Workers,
and the browser.

## 4. `packages/protocol`

```
packages/protocol/
├─ src/
│  ├─ index.ts
│  ├─ messages.ts              # client↔server union
│  ├─ schemas.ts               # Valibot schemas per message/action
│  ├─ errors.ts                # stable error codes
│  ├─ codes.ts                 # table code alphabet + generation
│  └─ version.ts               # protocol version constant
└─ test/
   └─ schemas.test.ts
```

Both `apps/web` and `apps/server` import this. Schemas are the single source of validation; the
engine assumes validated input.

## 5. `apps/server`

```
apps/server/
├─ src/
│  ├─ index.ts                 # Worker fetch handler + routes
│  ├─ routes/
│  │  ├─ session.ts            # POST /api/session
│  │  ├─ tables.ts             # create, join, session ticket
│  │  └─ turn.ts               # TURN credentials
│  ├─ gateway.ts               # origin, cookie, rate limit, WS upgrade
│  ├─ room.ts                  # Durable Object: TableRoom
│  ├─ storage.ts               # SQLite queries, snapshot, idempotency
│  ├─ broadcast.ts             # per-viewer fan-out
│  ├─ alarms.ts                # deadline, grace, expiry
│  ├─ auth.ts                  # cookie sign/verify, WS ticket
│  └─ env.ts                   # typed bindings
├─ test/
│  ├─ room.integration.test.ts # vitest-pool-workers
│  ├─ gateway.test.ts
│  └─ idempotency.test.ts
├─ wrangler.toml
├─ tsconfig.json
└─ package.json
```

- Worker and DO live together; the DO class is exported from `index.ts`.
- No rule logic here. The room orchestrates; the engine decides.
- `room.ts` is the only file that touches both WebSockets and storage.

## 6. `apps/web`

```
apps/web/
├─ public/
│  ├─ favicon.svg
│  ├─ fonts/                   # self-hosted WOFF2 (OFL)
│  └─ og.png
├─ src/
│  ├─ main.tsx
│  ├─ App.tsx                  # router + providers
│  ├─ app/
│  │  ├─ routes.tsx
│  │  └─ providers.tsx         # settings, audio, voice, socket
│  ├─ screens/
│  │  ├─ Landing/
│  │  ├─ Lobby/
│  │  ├─ Table/
│  │  ├─ Results/
│  │  ├─ Settings/
│  │  └─ NotFound/
│  ├─ features/
│  │  ├─ table/                # seat ring, hand fan, prompts
│  │  ├─ cards/                # Card, CardBack, Joker, pip SVGs
│  │  ├─ chat/
│  │  ├─ voice/                # VoiceTransport, PTT, meter
│  │  ├─ reveal/               # Joker and elimination choreography
│  │  └─ results/
│  ├─ net/
│  │  ├─ socket.ts             # connect, backoff, seq handling
│  │  ├─ store.ts              # external store + useSyncExternalStore
│  │  ├─ actions.ts            # intent senders
│  │  └─ clock.ts              # server offset
│  ├─ audio/
│  │  ├─ engine.ts             # AudioContext, buses
│  │  ├─ sfx.ts
│  │  ├─ music.ts
│  │  └─ duck.ts
│  ├─ design/
│  │  ├─ tokens.css            # colour, type, spacing, motion
│  │  ├─ base.css
│  │  └─ themes.css
│  ├─ components/              # Button, Dialog, Meter, Sigil, Toast
│  ├─ lib/                     # pure helpers (format, sort, guards)
│  ├─ i18n/                    # typed copy dictionaries
│  └─ test/                    # setup, fixtures, fake socket
├─ e2e/
│  ├─ solo.spec.ts             # 3-bot game
│  ├─ multiplayer.spec.ts      # 2+ contexts
│  ├─ a11y.spec.ts
│  └─ fixtures/
├─ index.html
├─ vite.config.ts
├─ tsconfig.json
└─ package.json
```

### Rules for the web app

- Screens compose features; features do not import screens.
- `net/store.ts` is the only writer of server state. Components read via hooks.
- No component imports `engine` internals except pure helpers like card sorting and legal-hint
  display. Hints are advisory; the server decides.
- Styles are CSS Modules co-located with components, plus `design/tokens.css` for globals.
- Assets are SVG or CSS; no large raster backgrounds. Fonts are subset and self-hosted.
- `e2e/` is excluded from the app build.

## 7. Shared UI (`packages/ui`)

Optional and deliberately small: only primitives reused across screens that need identical
behavior (dialog, focus ring, button, meter). If a component is used once, it stays in its feature.
Do not grow this into a component library; the art direction is bespoke.

## 8. Scripts

```
scripts/
├─ check-docs.mjs              # wrapper for the game-docs checker
├─ check-bundle-size.mjs       # fails CI over budget
├─ gen-cards.mjs               # regenerates card catalogue from a spec
└─ seed-demo.mjs               # deterministic demo state for screenshots
```

Scripts are Node ESM, no build step, and must run on the target machine.

## 9. Configuration

- `tsconfig.base.json`: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
  `verbatimModuleSyntax`, path aliases `@engine/*`, `@protocol/*`, `@ui/*`.
- ESLint flat config with `typescript-eslint`, `react-hooks`, `jsx-a11y`.
- Prettier with project settings; formatting is not debated in review.
- `.npmrc`: `save-exact=true`, `engine-strict=true`.
- Node version pinned via `.nvmrc` (current LTS) and `engines`.
- Env vars: `PUBLIC_APP_ORIGIN`, `TURN_SECRET`, `SESSION_SECRET`, `ENVIRONMENT`. Secrets only in
  Wrangler secrets, never in the repo.

## 10. Dependency policy

Runtime dependencies (target):

| Package | Why |
|---|---|
| `react`, `react-dom` | UI |
| `motion` | overlay/seat layout animation, used narrowly |
| `valibot` | shared validation |

Dev-only: TypeScript, Vite, Vitest, fast-check, Playwright, `@cloudflare/vitest-pool-workers`,
Wrangler, ESLint, Prettier, `rollup-plugin-visualizer`, `axe-core`.

Rules:

- No UI kit, icon pack, state library, CSS framework, date library, or lodash.
- Every addition needs a one-line justification in the PR and a license check.
- Prefer platform APIs: `<dialog>`, `fetch`, `WebSocket`, `RTCPeerConnection`, `AudioContext`,
  `Intl`, `structuredClone`.
- Lockfile committed; `npm audit` in CI; Dependabot grouped weekly.

## 11. Build and outputs

- `npm run dev` — Vite dev server + `wrangler dev` via `concurrently` (or two terminals).
- `npm run build` — engine/protocol typecheck, Vite build to `apps/web/dist`.
- `npm run preview` — serve the build locally with the Worker.
- `npm run test` — Vitest across workspaces.
- `npm run test:e2e` — Playwright against a preview build.
- `npm run check` — lint + typecheck + unit + docs check + bundle size.
- CI runs `check` on PRs; `deploy` runs on `main` after checks pass.

Output budgets: JS ≤ 180 KB gzip, CSS ≤ 40 KB gzip, fonts ≤ 150 KB. The build fails if exceeded.

## 12. What not to add

- A `src/utils/` junk drawer. Put pure helpers in `lib/` with a name that says what they do.
- Barrel files that re-export everything; they hurt tree-shaking and hide dependencies.
- A global mutable singleton for game state. The store is explicit and injected.
- A second copy of card rules on the client “for convenience”.
- Generated card images when SVG/CSS will do.
- A backend-for-frontend beyond the gateway; the DO is already the backend.

# Terminal 2 Mobil — project guide

An original mobile-first management/shop game with a dark minimalist cyberpunk UI, delivered as an installable PWA.

## Hard constraints
- Framework-free: HTML, CSS, vanilla JS ES modules. No build step. No runtime dependencies. `package.json` only holds scripts.
- Everything deployable lives in `public/` (Cloudflare Pages output dir). Use relative paths only (no leading `/`).
- `public/js/core/*` must not touch DOM/window directly; inject storage, time, schedulers. Exception: `core/lifecycle.js` is browser glue.
- Mobile-first: touch targets >= 44px, no hover-only interactions, `viewport-fit=cover` + safe-area insets, `touch-action: manipulation`, no body overscroll, works in portrait. Desktop >= 900px shows a left sidebar instead of the bottom tab bar.
- Do not copy content from any existing game.

## Module map
- `public/index.html`, `manifest.webmanifest`, `sw.js`, `_headers`, `icons/`
- `public/css/` tokens (variables), base, layout, components
- `public/js/config.js` — GAME_VERSION, SAVE_SCHEMA (2), TICK_MS, AUTOSAVE_MS, SAVE_KEY
- `public/js/main.js` — bootstrap (load/new game, clock, lifecycle, UI, SW registration), `ctx.act(fn,args)`, `window.__t2m` debug aid (`store`, `act`, `simulate(ms)`)
- `public/js/core/` — `events`, `state` (initial state + store), `clock` (fixed-step), `save` (versioned envelope), `lifecycle` (visibility glue), `rng` (seeded mulberry32, state in `state.rng.s`), `log`, `inventory` (stash helpers + scrap), `shop` (stock/price/unstock/upgrades/offers actions), `scavenge` (startRun + stepScavenge), `customers` (arrivals, buyer decisions, seller offers), `sim` (`simulate(state, dt)` runs the systems per tick), `migrations` (schema migrations map)
- `public/js/data/` — `items`, `customers` (archetypes), `scavenge` (run tiers), `balance` (all tunables)
- `public/js/ui/` — `dom` (h helper), `router` (hash tabs), `toast`, `format`, `live` (signature-based region rendering), `sheet` (bottom sheet), `stocksheet` (stock/price sheet), `views/*` (`{id,label,icon,render(container,ctx)}`; render may return a cleanup fn). Tabs: shop, inventory (Stash), scavenge, stats, settings
- `scripts/` — `serve.mjs`, `screenshots.mjs`, `make-icons.mjs`, `pw.mjs` (Playwright loader), `balance.mjs` (headless 10-minute bot sim)
- `tests/` — `node:test` unit tests for core (`game.test.js` covers M1 rules, migration, SHELL coverage)
- `docs/` — `M1-SPEC.md`, `DECISIONS.md`, `TESTING.md`

## State shape (schema 2)
`meta, time{ticks,playTimeMs}, economy{credits,lifetimeEarned,lifetimeSpent}, inventory{capacity,stacks[{itemId,qty}]}, shop{reputation,shelves[null|{itemId,qty,price}]}, scavenge{active|null}, customers{nextArrivalMs,offers[],nextOfferId}, upgrades{shelf,stash}, stats{...}, rng{s}, log[]`. Migration 1->2 lives in `core/migrations.js`.

## Conventions
- Core stays DOM-free so it runs under `node --test`.
- Data-driven content (items, customers, ...) lives in `public/js/data/`.
- Any change to the state shape REQUIRES: bump `SAVE_SCHEMA`, add a migration in `core/migrations.js` (`{ N: state => stateN+1 }`), and add a test.
- Game rules = actions `(state,args,{rng}) -> {ok}|{ok:false,error}` (mutate only on success) and systems `(state,dt,{rng,fx})`; UI runs actions via `ctx.act`. All randomness goes through the seeded rng in state.
- Views must not rebuild DOM per tick: use `ui/live.js` regions (signature -> rebuild, `patch` for volatile values).
- Tunables live in `data/balance.js`; re-run `node scripts/balance.mjs` after changing economy data.
- Every new `.js`/`.css` file under `public/` must be added to the SW `SHELL` (a test enforces it).
- Bump the version in `config.js` and `sw.js` (VERSION) together when shipping; add new files to the SW `SHELL` list.

## Commands
- `npm run serve` — serve `public/` on PORT (default 8080)
- `npm test` — unit tests
- `node scripts/balance.mjs [seed] [runs]` — headless balance sim
- `npm run shots` — Playwright screenshots + smoke checks + interactive gameplay flow (SHOTS_DIR overrides output; SKIP_SERVER=1 to use a running server); exits non-zero on console errors
- `npm run icons` — regenerate PNG icons from SVGs

## Deployment
Cloudflare **Workers with static assets** (Workers Builds Git integration on the private repo; Cloudflare's GitHub app pulls it, no secrets in GitHub). `wrangler.toml`: name `terminal2mobil`, `[assets] directory = "./public"`, no Worker script. Build command empty, deploy command `npx wrangler deploy`. `public/_headers` is honoured by Workers static assets.
- Production branch: `main` (permanent). Claude develops on its session branch, verifies (tests + screenshots + e2e), then merges into `main` (fast-forward preferred) and confirms the deploy. Other branches get preview builds only.
- Live URL: https://terminal2mobil.aouraghmostefa90.workers.dev (confirmed 2026-12-12). Verify by fetching it (host is on the session environment allowlist) and with the Cloudflare check on the main commit.
- Validate config locally: `npx wrangler deploy --dry-run` (no auth needed).
- On each release bump `GAME_VERSION` in `public/js/config.js` AND `VERSION` in `public/sw.js` together.

## Clock rule
The clock pauses when the page is hidden (visibilitychange/pagehide/freeze) and a save is written immediately. Resume only when visible again; paused time is never caught up. There is NO offline progression. Frame deltas are capped (maxFrameMs).

## Milestones
- M0 Foundation & playable shell: approved by user after real-device test (2026-12-12)
- M1 The Shop Comes Alive: deployed and verified live (v0.2.0); awaiting user phone test
- M2: not started — requires user approval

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
- `public/js/config.js` — GAME_VERSION, SAVE_SCHEMA, TICK_MS, AUTOSAVE_MS, SAVE_KEY
- `public/js/main.js` — bootstrap (load/new game, clock, lifecycle, UI, SW registration)
- `public/js/core/` — `events` (pub/sub), `state` (initial state + store), `clock` (fixed-step), `save` (versioned envelope, import/export, migrations), `lifecycle` (visibility glue)
- `public/js/ui/` — `dom` (h helper), `router` (hash tabs), `toast`, `format`, `views/*` (`{id,label,icon,render(container,ctx)}`; render may return a cleanup fn)
- `public/js/data/` — data-driven game content goes here (empty in M0)
- `scripts/` — `serve.mjs`, `screenshots.mjs`, `make-icons.mjs`, `pw.mjs` (Playwright loader)
- `tests/` — `node:test` unit tests for core

## Conventions
- Core stays DOM-free so it runs under `node --test`.
- Data-driven content (items, customers, ...) lives in `public/js/data/`.
- Any change to the state shape REQUIRES: bump `SAVE_SCHEMA`, add a migration in `main.js` migrations map (`{ N: state => stateN+1 }`), and add a test.
- Bump the version in `config.js` and `sw.js` (VERSION) together when shipping; add new files to the SW `SHELL` list.

## Commands
- `npm run serve` — serve `public/` on PORT (default 8080)
- `npm test` — unit tests
- `npm run shots` — Playwright screenshots + smoke checks (SHOTS_DIR overrides output; SKIP_SERVER=1 to use a running server); exits non-zero on console errors
- `npm run icons` — regenerate PNG icons from SVGs

## Deployment
Cloudflare **Workers with static assets** (Workers Builds Git integration on the private repo; Cloudflare's GitHub app pulls it, no secrets in GitHub). `wrangler.toml`: name `terminal2mobil`, `[assets] directory = "./public"`, no Worker script. Build command empty, deploy command `npx wrangler deploy`. `public/_headers` is honoured by Workers static assets.
- Production branch: `main` (permanent). Claude develops on its session branch, verifies (tests + screenshots + e2e), then merges into `main` (fast-forward preferred) and confirms the deploy. Other branches get preview builds only.
- Live URL: `https://terminal2mobil.<account-subdomain>.workers.dev` (record the exact URL here once confirmed). Verify by fetching the live URL (host must be on the session environment allowlist) and/or the Cloudflare check run on the main commit.
- Validate config locally: `npx wrangler deploy --dry-run` (no auth needed).
- On each release bump `GAME_VERSION` in `public/js/config.js` AND `VERSION` in `public/sw.js` together.

## Clock rule
The clock pauses when the page is hidden (visibilitychange/pagehide/freeze) and a save is written immediately. Resume only when visible again; paused time is never caught up. There is NO offline progression. Frame deltas are capped (maxFrameMs).

## Milestones
- M0 Foundation & playable shell: implemented and verified locally; awaiting user phone test
- M1 Gameplay: not started — requires user approval

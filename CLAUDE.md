# Terminal 2 Mobil — project guide

An original mobile-first management/shop game inside a megastructure, played through a phosphor-green terminal UI (T2M-OS) with a map and an Uplink to remote locations. Delivered as an installable PWA.

## Hard constraints
- Framework-free: HTML, CSS, vanilla JS ES modules. No build step. No runtime dependencies. `package.json` only holds scripts.
- Everything deployable lives in `public/` (Cloudflare Pages output dir). Use relative paths only (no leading `/`).
- `public/js/core/*` must not touch DOM/window directly; inject storage, time, schedulers. Exception: `core/lifecycle.js` is browser glue.
- Mobile-first: touch targets >= 44px, no hover-only interactions, `viewport-fit=cover` + safe-area insets, `touch-action: manipulation`, no body overscroll, landscape-first (portrait phones get the rotate overlay). Desktop >= 900px shows a left sidebar instead of the bottom tab bar.
- Do not copy content from any existing game.

## Module map
- `public/index.html`, `manifest.webmanifest`, `sw.js`, `_headers`, `icons/`
- `public/css/` tokens (variables), base (incl. CRT layer), layout (status bar, tab bar/rail, `main--full`), components, map (Agent A)
- `public/js/config.js` — GAME_VERSION, SAVE_SCHEMA (6), TICK_MS, AUTOSAVE_MS, SAVE_KEY
- `public/js/main.js` — bootstrap (load/new game, clock, lifecycle, UI, SW registration), `ctx.act(fn,args)`, `window.__t2m` debug aid (`store`, `act`, `simulate(ms)`)
- `public/js/core/` — `events`, `state` (initial state + store), `clock` (fixed-step), `save` (versioned envelope), `lifecycle` (visibility glue), `rng` (seeded mulberry32, state in `state.rng.s`), `log`, `inventory` (stash helpers + scrap), `shop` (stock/price/unstock/upgrades/offers actions), `scavenge` (startRun + stepScavenge), `customers` (arrivals, buyer decisions, seller offers), `sim` (`simulate(state, dt)` runs the systems per tick), `uplink` (connect via an in-range Neural Terminal: `{terminalId,channelId}` or `{id}`; linkInfo, disconnect, enforceRange, listNetworks), `movement` (DEFAULT_PLAYER, canEnter, travelCost (0, extension point), playerLocation, enterSpine/exitSpine/moveTo; every move calls uplink.enforceRange), `terminals` (inRange, terminalsInRange, terminalStatus, routeTo), `datum` (DATUM ledger: record, recordModification, machineHistory, contributionsOf, eventsWhere, infraValue, mergeDatum, exportDatum, ensureDatum), `migrations` (schema migrations map)
- `public/js/data/` — `items`, `customers` (archetypes), `scavenge` (run tiers), `balance` (all tunables), `locations` (megastructure locations + destination ids), `map` (grid, sectors, corridors), `spines` (physical Spines + access points, CORRIDOR_INFO), `facilities` (FACILITY_TYPES: shape + abbr + interaction), `terminals` (Neural Terminals: own id/code/name, area+room+pos, channels{code,location|null,iface}; exactly one per room, `terminalForRoom`), `datum` (EVENT_KINDS catalogue, SUBJECT_KINDS, DATUM_MAX_EVENTS, subjectRef), `interiors/{index,<spineId>}` (interior = sector rect x scale: halls, rooms, doors, gates, facilities, links; `roomAt` hit test, `roomById`)
- `public/js/ui/` — `dom` (h helper), `router` (hash tabs + legacy aliases), `toast`, `format`, `live` (signature-based region rendering), `sheet` (bottom sheet), `stocksheet` (list-item/price sheet), `prefs` (UI prefs in `t2m.prefs`, CRT toggle), `uplink/registry` (`registerDestination`), `uplink/handshake` (UI-only ~1.2 s sequence), `destinations/{scavenge,shop,placeholder}` (RADIO bodies, chosen by channel.iface), `terminals/panel` (`renderTerminalPanel(host, terminalId, ctx)`, compact top-right column), `rooms/operations` (`registerRoomOperation` registry for future room ops; none registered), `map/{viewport,gestures,declutter,mapview,interior,transition}` + `views/map` (`#/map/<spineId>/<nodeId|roomId>` selects a node or room; tapping anywhere in a room selects it and opens its terminal panel), `facilities/card` (`renderFacilityCard(container, facilityId, ctx)`, handlers keyed by FACILITY_TYPES[type].interaction), `views/*` (`{id,label,icon,render(container,ctx)}`; render may return a cleanup fn). Tabs: STAT, INV, DATA, MAP, RADIO; `#/sys` is a menu opened from the status bar. Legacy hashes alias (shop->radio, inventory->inv, scavenge->radio, stats->stat, settings->sys). Routing: first hash segment = view id, `ctx.routeParam()` = remainder (`#/map` megastructure, `#/map/<spineId>` interior). `ctx.uplink.request(id)` navigates to RADIO and runs the handshake.
- `scripts/` — `serve.mjs`, `screenshots.mjs`, `make-icons.mjs`, `pw.mjs` (Playwright loader), `balance.mjs` (headless 10-minute bot sim)
- `tests/` — `node:test` unit tests for core (`game.test.js` M1 rules + SHELL coverage, `uplink.test.js` uplink/codex/migrations 2->3 with fixtures in `tests/fixtures/`, `map.test.js` viewport + declutter, `movement.test.js`, `terminals.test.js` proximity + migration 4->5, `datum.test.js` ledger/merge/hooks/migration 5->6)
- `docs/` — `M1-SPEC.md`, `M1.1-SPEC.md`, `MOD0004-SPEC.md`, `MOD0005-SPEC.md`, `MOD0006-SPEC.md`, `MOD0007-SPEC.md`, `DECISIONS.md`, `TESTING.md`, `screenshots/`

## State shape (schema 6)
`meta, time{ticks,playTimeMs}, economy{credits,lifetimeEarned,lifetimeSpent}, inventory{capacity,stacks[{itemId,qty}]}, shop{reputation,shelves[null|{itemId,qty,price}]}, scavenge{active|null}, customers{nextArrivalMs,offers[],nextOfferId}, upgrades{shelf,stash}, uplink{active,lastId,connections,terminal,channel}, world{discovered[]}, player{area:'macro'|<spineId>, node}, codex{items{[id]:{firstSeenMs,found}}}, datum{v,actor,origin,lc,seq,events[],machines{},contributions{},infra{}}, stats{...}, rng{s}, log[]`. Migrations 1->2 ... 5->6 live in `core/migrations.js`. Before a migrated save is first written, the raw old envelope is kept at `t2m.save.pre-v<SAVE_SCHEMA>` (now `pre-v6`). UI calls `shop.shelves` "listings".

## Conventions
- Core stays DOM-free so it runs under `node --test`.
- Data-driven content (items, customers, ...) lives in `public/js/data/`.
- Any change to the state shape REQUIRES: bump `SAVE_SCHEMA`, add a migration in `core/migrations.js` (`{ N: state => stateN+1 }`), and add a test.
- Game rules = actions `(state,args,{rng}) -> {ok}|{ok:false,error}` (mutate only on success) and systems `(state,dt,{rng,fx})`; UI runs actions via `ctx.act`. All randomness goes through the seeded rng in state.
- Views must not rebuild DOM per tick: use `ui/live.js` regions (signature -> rebuild, `patch` for volatile values).
- Tunables live in `data/balance.js`; re-run `node scripts/balance.mjs` after changing economy data.
- Uplink is physical: a link needs a Neural Terminal in range (same room or on its node). New network destination = entry in `data/locations.js` + a channel on a terminal in `data/terminals.js` (`iface: '<id>'`) + a module calling `registerDestination({id, render})` imported by `views/radio.js` (unregistered ifaces show the placeholder). Terminal identity (NT-0417) stays separate from network IDs (SN-01). The uplink gates interaction only; `simulate()` always runs every system.
- New Spine = entry in `data/spines.js` (sector + access points) + `data/interiors/<id>.js` + register in `data/interiors/index.js` + exactly one Neural Terminal per room in `data/terminals.js` (a test enforces it). Terminal ids/codes are persistent: never rename or reuse them. Future room operations (power, repair, upgrades) register via `ui/rooms/operations.js`. Physical IDs (MS-1, MS1-GW) are separate from Uplink IDs (SN-01, SZ-03). New facility type = `data/facilities.js` + a handler in `ui/facilities/card.js`.
- DATUM records only what gameplay actually does: add an event kind to `data/datum.js#EVENT_KINDS` and one `record(state, {kind, subject:'<kind>:<id>', data})` call in the successful branch of an action. DATUM must never consume `state.rng` or change gameplay (`node scripts/balance.mjs` output must stay identical). Events are immutable, ids `<origin>:<seq>`, ordered by Lamport `lc`; counters are per-origin (G-Counter), infra register is LWW — keep `mergeDatum` idempotent/commutative/associative.
- Map labels live in the screen-space overlay (fixed size at every zoom) and go through `ui/map/declutter.js`; never put text in the transformed world group.
- Landscape-first: phones are used in landscape (fullscreen PWA, 56px icon rail, 28px status bar via `(orientation: landscape) and (max-height: 540px)`); touch phones in portrait see the full-screen rotate overlay (`#rotate`, CSS-only visibility). Manifest `orientation: landscape`; orientation lock is attempted on the first gesture when installed. Verify new UI at 800x360 and 915x412.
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
- Standing approval (user, 2026-12-13): always merge implemented mods into `main` once fully verified (tests + shots + upgrade check). Starting a new milestone still requires user approval.
- Production branch: `main` (permanent). Claude develops on its session branch, verifies (tests + screenshots + e2e), then merges into `main` (fast-forward preferred) and confirms the deploy. Other branches get preview builds only.
- Live URL: https://terminal2mobil.aouraghmostefa90.workers.dev (confirmed 2026-12-12). Verify by fetching it (host is on the session environment allowlist) and with the Cloudflare check on the main commit.
- Validate config locally: `npx wrangler deploy --dry-run` (no auth needed).
- On each release bump `GAME_VERSION` in `public/js/config.js` AND `VERSION` in `public/sw.js` together.

## Clock rule
The clock pauses when the page is hidden (visibilitychange/pagehide/freeze) and a save is written immediately. Resume only when visible again; paused time is never caught up. There is NO offline progression. Frame deltas are capped (maxFrameMs).

## Milestones
- M0 Foundation & playable shell: approved by user after real-device test (2026-12-12)
- M1 The Shop Comes Alive: complete (v0.2.0)
- M1.1 Terminal & Uplink: approved by user 2026-12-13, merged to main (v0.3.0)
- Mod0004 Spine Access & Interiors: approved by user 2026-12-13, merged to main (v0.4.0); see ModReport0004.md
- Mod0005 Map Instrument & Physical Uplink: merged to main (v0.5.0, user-approved); see ModReport0005.md
- Mod0006 DATUM Foundation: merged to main (v0.6.0, user-approved); see ModReport0006.md
- Mod0007 Room Interaction & Neural Terminal Expansion: merged to main (v0.7.0, user-approved); see ModReport0007.md
- M2: not started — requires user approval

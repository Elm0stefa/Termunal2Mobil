# ModReport0004 — Navigable Megastructure: Spine Access & Interior Maps

**Version:** 0.4.0 · **Save schema:** 4 · **Branch:** `claude/mod0004-spine-access` (based on `main` @ a1400a0, M1.1) · **Status:** pending review. Not merged into `main`; production is untouched.

## Summary
The MAP is now navigable.

- **Megastructure map:**
  - Tapping a Spine region or a corridor highlights it and shows a minimal label (for example `HB-2 · HABITATION STACKS · KNOWN`). Tapping empty space clears the selection.
  - Corridors are selectable, with codes CD-01 to CD-11. There is no security.
- **Spine access points:** physical markers (`MS1-GW`, `MS1-GE`, `MS1-GN`, `MS1-GS`). They are drawn as bracket glyphs, distinct from regions and from Uplink IDs (SN-01, SZ-03 are unchanged).
  - Selecting one opens a compact confirmation (ENTER / CANCEL).
  - ENTER plays a smooth zoom (about 0.6 s) into the Market Spine. The macro silhouette is held in place: same proportions and orientation, nothing rotates or reflows.
  - `◂ MEGASTRUCTURE` zooms back out.
- **Market Spine interior (MS-1):** data-driven, green monochrome. It has a concourse, two lift shafts, 9 bays, 4 gates mapped back to the access points, and 5 facilities:

| ID | Shape | Facility | Interaction (reuses existing systems only) |
|---|---|---|---|
| SH-01 | square | Relay Stall (Shop) | Live listings, offers and reputation; UPLINK SN-01 |
| ST-01 | hexagon | Locker Bank (Storage) | Stash used/capacity; OPEN INV |
| RC-01 | circle | Reclaim Hopper (Recycling) | Junk value; SCRAP ALL JUNK (existing scrap action); OPEN INV |
| SM-01 | diamond | Slag Furnace (Smelter) | Information only: shows OFFLINE, with no new mechanic |
| SC-01 | triangle | Salvage Dispatch (Scavenging) | Active run progress; UPLINK SZ-03 |

- **Player location:**
  - Persisted in the save (`player {area,node}`). Shown with a `YOU` marker on both maps; inside a Spine, the macro marker reads `YOU · IN MS-1`.
  - **MOVE HERE** and gate exits are instant. `core/movement.js#travelCost()` returns `{timeMs:0, energy:0}` as the extension point for future costs.
- **Landscape-first:**
  - The manifest sets `orientation: landscape`, and an orientation lock is attempted on the first gesture when the app is installed.
  - On touch phones in portrait, a full-screen ROTATE DEVICE overlay appears.
  - Landscape phones get the compact status bar and left rail. Desktop (≥900×541) keeps the sidebar and info panel.

## Changed files
**New**
- `public/js/data/facilities.js` — FACILITY_TYPES (abbreviation, shape, interaction)
- `public/js/data/spines.js` — SPINES, ACCESS_POINTS, CORRIDOR_INFO
- `public/js/data/interiors/index.js`, `public/js/data/interiors/market_spine.js`
- `public/js/core/movement.js` — canEnter / enterSpine / exitSpine / moveTo / playerLocation / travelCost
- `public/js/ui/map/interior.js` (interior renderer), `public/js/ui/map/transition.js` (zoom transition), `public/js/ui/map/gestures.js` (shared pan/pinch/tap)
- `public/js/ui/facilities/card.js` — facility cards
- `tests/movement.test.js`, `tests/fixtures/save-v3-m11.json` (a real 0.3.0 export)
- `docs/MOD0004-SPEC.md`, `docs/screenshots/mod0004/*`, `ModReport0004.md`

**Modified**
- Versioning and save:
  - `public/js/config.js` (0.4.0, SAVE_SCHEMA 4) and `public/sw.js` (0.4.0, new files in SHELL)
  - `public/js/core/state.js` (player) and `public/js/core/migrations.js` (3→4)
- App shell:
  - `public/manifest.webmanifest` (landscape)
  - `public/js/main.js` (rotate overlay, orientation lock)
  - `public/js/ui/router.js` (`ctx.routeParam()` for `#/map/<spineId>`)
- Map:
  - `public/js/ui/map/viewport.js` (fitRect, lerpView/easing, hit-test helpers)
  - `public/js/ui/map/mapview.js` (access markers, selection, max zoom 8)
  - `public/js/ui/views/map.js`
- CSS: `public/css/layout.css`, `public/css/components.css`, `public/css/map.css`
- Tests: `tests/game.test.js`, `tests/save.test.js`, `tests/state.test.js`, `tests/uplink.test.js`, `tests/map.test.js`
- Scripts: `scripts/screenshots.mjs` (Mod0004 flow, landscape 915×412 and 800×360, portrait rotate, desktop interior, offline interior)
- Docs: `CLAUDE.md`, `README.md`, `docs/DECISIONS.md`, `docs/TESTING.md`

The megastructure map data and geometry (`data/map.js`, `data/locations.js`) are **unchanged**. Balance data is unchanged.

## Architecture decisions (full text in docs/DECISIONS.md)
- **D19:** Physical Spines and access points (`MS-1`, `MS1-GW`) are separate from Uplink IDs (`SN-01`). The Uplink still gates interaction only.
- **D20:** Interior = sector rectangle × scale (Market Spine sector 20×7 → 80×28 local, scale 4), with `macro = origin + local/scale`. This keeps the silhouette and orientation identical across the zoom transition.
- **D21:** Movement lives in a DOM-free core module with a `travelCost()` extension point (0 for now). Actions follow the existing `(state,args) → {ok}` convention.
- **D22:** Save schema 4 adds `player {area,node}`. The 3→4 migration defaults the player to `macro / ms1_gw`. The raw old save is kept at `t2m.save.pre-v4`.
- **D23:** Landscape-first, using a manifest orientation, a best-effort `screen.orientation.lock`, and a CSS-only rotate overlay. Desktop media queries are scoped to `(min-width:900px) and (min-height:541px)` so landscape phones get the compact layout.

## Test results (all run on the final code)
- `npm test`: **84 / 84 pass**. This includes 25 movement tests, 15 map/viewport tests, the 3→4 migration on a real 0.3.0 save, and the SW SHELL coverage check.
- `npm run shots`: **exit 0, 195 ok checks, 0 console errors**. It covers:
  - selecting regions, corridors and access points
  - access confirm → transition → interior
  - facility cards, MOVE HERE, gate exit and back navigation
  - persistence across reload
  - M1.1 flows (uplink, shop, scavenge)
  - 915×412, 800×360, desktop 1280×800 and the portrait rotate overlay
  - the offline interior
- The map harness at 915×412, 800×360 and 1280×800 also passed. It checked silhouette alignment across the transition, clearing a selection by tapping empty space, and pick priority between access points, corridors and sectors.
- **Real same-origin upgrade 0.3.0 → 0.4.0** (Playwright, landscape, `origin/main` served first, then this branch at the same origin): **13 / 13 ok**.
  - Only the `t2m-shell-0.4.0` cache remains.
  - Credits, stash, listings, upgrades and the last Uplink are preserved.
  - The player defaults to MS1-GW, the save is rewritten as schema 4, and the `pre-v4` backup is kept.
  - Entering MS-1 and moving to SH-01 persists across an offline reload.
  - The interior renders offline, the RADIO uplink works offline, and there are no console errors.

## Preview URL
Expected branch alias: https://claude-mod0004-spine-access-terminal2mobil.aouraghmostefa90.workers.dev (status at push time is in the hand-off message). If it returns "Page not found", the Worker's **non-production branch builds** are disabled. In Cloudflare → Workers → `terminal2mobil` → Settings → Builds, enable non-production branch builds (deploy command `npx wrangler versions upload`) and keep the production branch `main`. Production (https://terminal2mobil.aouraghmostefa90.workers.dev) still serves 0.3.0.

## Screenshots (`docs/screenshots/mod0004/`)
`1-megastructure` · `2-spine-selected` · `3-corridor-selected` · `4-access-confirm` · `5-transition` · `6-interior-landscape` · `7-facility-card` · `8-back-to-macro` · `9-interior-800x360` · `10-interior-desktop` · `portrait-rotate`

## Known limitations
- Only one Spine (MS-1 Market Spine) has an interior. Other sectors are selectable but have no access points yet.
- On iOS Safari, orientation lock isn't available; the rotate overlay is the fallback. On Android, the lock only applies to the installed PWA.
- On very small landscape heights, the macro HUD chip can sit over the top grid labels. The status bar's SYS button overhangs its 40px bar by about 4px.
- Hall labels are hidden when a hall is too narrow on screen (the lift shafts at the default zoom).
- The Smelter is information-only by design (no new mechanic in scope).
- Movement is instant; travel costs, security, multiple floors and exploration are out of scope.

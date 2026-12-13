# Mod0004 — Navigable Megastructure: Spine Access & Interior Maps (spec)

Branch `claude/mod0004-spine-access` (from `main` @ M1.1). Version **0.4.0**. All CLAUDE.md rules apply. Do **not** change `data/map.js` geometry, Uplink destinations/IDs (SN-01, SZ-03), M1 gameplay or balance.

## 0. Contract (written by lead — do not change signatures)
- `data/spines.js` — `SPINES` (Market Spine MS-1 wraps sector `market_spine`, 4 access points MS1-GW/GE/GN/GS on corridor junctions), `spineById`, `spineBySector`, `ACCESS_POINTS`, `accessById`, `CORRIDOR_INFO` (codes/names for existing corridors).
- `data/facilities.js` — `FACILITY_TYPES` (shop SH square, recycling RC circle, smelter SM diamond, scavenging SC triangle, storage ST hexagon; `interaction` id), `facilityType`.
- `data/interiors/market_spine.js` + `data/interiors/index.js` — interior (80×28 local units = sector 20×7 × scale 4, origin x22 y9): halls, rooms, doors, gates (match access points), facilities (SH-01, ST-01, RC-01, SM-01, SC-01), links (movement graph). `interiorById`, `toMacro(interior, p)`, `nodeIn(interior, id)`.
- `core/movement.js` — `DEFAULT_PLAYER {area:'macro', node:'ms1_gw'}`, `canEnter`, `travelCost` (0/0; future extension point), `playerLocation(state)` → `{area,node,code,label,macro{x,y},local?,spineId,spineCode?}`, actions `enterSpine(state,{accessId})`, `exitSpine(state,{gateId})`, `moveTo(state,{node})`.
- **Routing:** router treats the first hash segment as the view id; `ctx.routeParam()` returns the rest. `#/map` = megastructure; `#/map/<spineId>` = interior view. (Agent B implements in router/main.)
- **Facility card:** `ui/facilities/card.js` exports `renderFacilityCard(container, facilityId, ctx) -> cleanup` (Agent B). Agent A hosts it inside the interior's compact card.

## 1. Selection on the megastructure map (Agent A)
- Pick priority on tap: player marker / location markers / access markers (28px radius) → corridors (≤ 12px from polyline, screen space) → sectors (point inside rect) → empty = clear.
- Selected sector: highlight its complete shape (bright outline + faint fill, glow); selected corridor: highlight the full polyline. Minimal floating label chip near the shape: `MS-1 · MARKET SPINE · KNOWN` / `CD-05 · DOCK STEM · OPEN`. No big panel for regions/corridors.
- Existing Uplink location markers and their info card stay exactly as in M1.1.
- Access markers: new distinct glyph (e.g. gate bracket `[ ]` / notched square outline with a tick into the sector), label `MS1-GW`, separate layer. Selecting one opens a **compact access confirmation** (small card): access code + name, `→ MS-1 MARKET SPINE`, sector status, facility count, ENTER / CANCEL (ENTER disabled with reason from `canEnter`).
- Player marker: distinct "YOU" chevron/crosshair glyph at `playerLocation(state).macro`, always on top; label `YOU · MS1-GW` (or `YOU · IN MS-1`). Updates on state change.

## 2. Transition & interior (Agent A)
- ENTER → `ctx.act(enterSpine,{accessId})` → animate the macro viewport (≈450 ms, ease-in-out, rAF) to fit the Spine's sector rect → crossfade (≈150 ms) to the interior view, whose viewport fits the same rect at the same screen position (same pad), so the silhouette doesn't jump → `location.hash = '#/map/<spineId>'`.
- Back: `◂ MEGASTRUCTURE` button (top-left) returns to the macro view zoomed on the Spine, then animates out to the home view. This is a *view* change only; the player stays inside. Leaving physically = select a gate → card with `EXIT VIA MS1-GW` → `exitSpine` → macro view, player at that access point.
- Opening the MAP tab: show the area the player is in (`#/map` → if player.area is a spine and no explicit macro request this session, open its interior). Reload on `#/map/market_spine` shows the interior.
- Interior rendering (`ui/map/interior.js`): its own viewport (pan/zoom/pinch like the macro map, reuse viewport.js), silhouette outline = the sector rect (thick), halls (concourse, lift shafts) drawn as walkable bands, rooms as outlined bays with labels, doors as gaps/ticks, gates as edge notches with codes, facility markers drawn by **shape + abbreviation only** (square/circle/diamond/triangle/hexagon, text `SH`), code label `SH-01`, player marker. Green monochrome only (no new category colours; amber stays reserved for selection reticle/warnings as in M1.1).
- Selecting a facility → compact card: name, code, type, room, description, `MOVE HERE` (instant, `moveTo`) or `YOU ARE HERE`, then `renderFacilityCard(...)` content. Selecting a gate → card with `EXIT VIA <code>` and `MOVE HERE`. Empty tap clears.
- Interior header strip: `MS-1 · MARKET SPINE · INTERIOR` + player location.

## 3. Facility interactions (Agent B, `ui/facilities/card.js`) — reuse existing systems only
- **SH (shop):** listings summary (stocked n/m, pending offers, reputation) + `UPLINK SN-01` (calls `ctx.uplink.request('shop_network')`).
- **ST (storage):** stash used/capacity + `OPEN INV`.
- **RC (recycling):** scrap value hint + `SCRAP ALL JUNK` (calls existing `scrapItem` for each junk stack; disabled when none) + `OPEN INV`.
- **SM (smelter):** status `OFFLINE — furnace cold` (information only, clearly unavailable).
- **SC (scavenging):** active run status/progress + `UPLINK SZ-03`.

## 4. Save — schema 4 (Agent B)
`player: { area, node }` (default `DEFAULT_PLAYER`). Migration 3→4 adds the default; chains 1→2→3→4; generic `.pre-v4` backup already handled by save.js. Commit a real v3 fixture `tests/fixtures/save-v3-m11.json` exported from the current 0.3.0 build (main). Unit tests: movement (enter/exit/move/canEnter errors/playerLocation macro mapping/travelCost zero), migration with fixtures, data integrity (every access gate exists in its interior and `toMacro(gate.pos)` equals `access.pos`; facilities inside their rooms; interior size == sector rect × scale; every facility type exists).

## 5. Landscape-first (Agent B)
- `manifest.webmanifest`: `"orientation": "landscape"`.
- On first user gesture, if `screen.orientation?.lock` exists and display-mode is standalone/fullscreen, try `lock('landscape')` (catch silently).
- Rotate screen: on touch phones in portrait (`(orientation: portrait) and (pointer: coarse) and (max-width: 820px)`), full-screen overlay `ROTATE DEVICE — T2M-OS requires landscape` with a rotate glyph; app hidden behind it; nothing else changes. Desktop never sees it.
- Landscape phone layout (`(orientation: landscape) and (max-height: 540px)`): left rail (icons + short labels, ≥44px rows) instead of bottom tabs, compact status bar (≤40px), content uses width (2-column panels where natural). Map fills the remaining area. Verify 800×360, 915×412, 1280×800; no overflow; touch targets ≥44px; safe-area insets.

## 6. Tests & screenshots (Agent B, after A lands)
`scripts/screenshots.mjs`: mobile runs in **landscape** (Pixel 7 landscape + 800×360); add a portrait check that shows the rotate screen; keep all M1.1 checks (adapted); add: select sector (highlight + label chip), select corridor, select access marker → confirm → ENTER → transition → interior visible with `[data-interior]`, facility select → card → MOVE HERE → player marker moved (macro coords consistent), facility actions (UPLINK SN-01 navigates to RADIO), gate EXIT → macro + player at access, back button, reload persistence of player location, migration from v3 fixture, offline interior. Screenshots: megastructure, selected Spine, access confirmation, mid-transition, interior (mobile landscape + desktop).
Data attributes (Agent A provides): `[data-region]`, `[data-corridor]`, `[data-access]`, `[data-player]` (+`data-x`,`data-y` macro), `.mapview[data-selected-kind][data-selected]`, `[data-interior]`, `[data-facility][data-shape]`, `[data-gate]`; buttons named ENTER, CANCEL, MOVE HERE, EXIT VIA …, ◂ MEGASTRUCTURE.

## 7. Out of scope
World builder, editors, floors/levels, exploration/surveying, map trading/forgery, travel costs/timers, security/alarms/defences/corridor construction, new economy mechanics.

# Decision log

1. **D1 — Framework-free PWA.** HTML/CSS/vanilla ES modules, no build step or runtime deps. Keeps the project simple, fast, and deployable as static files.
2. **D2 — Cloudflare Pages via Git integration, private repo.** Output dir `public`, no build command. Push to deploy.
3. **D3 — No offline progression; clock pauses.** The fixed-step clock pauses when the page is hidden/closed and never catches up. Frame deltas are capped. Fair, simple, and exploit-free.
4. **D4 — Versioned saves + manual export/import.** Save envelope `{format, schema, gameVersion, savedAt, state}` with step-wise migrations; newer schemas are rejected; corrupt data is preserved under `.corrupt`; imports keep a single `.backup`. Manual export/import protects against browser storage loss.
5. **D5 — Network-first service worker.** Online users always get the latest deploy; the cache is only an offline fallback. Old caches are deleted on activate.
6. **D6 — Core is DOM-free.** `js/core/*` takes injected storage/time/scheduler so it is unit-tested under `node --test`.

## D7 — `main` is the permanent production branch
Cloudflare Pages deploys production from `main`. Claude works on a session branch, verifies changes, then merges into `main` and confirms the deploy. The user does not manage GitHub manually.

## D8 — Cloudflare Workers static assets instead of Pages
Cloudflare's dashboard now steers new Git-connected projects to Workers. A static-assets-only Worker serves `public/` exactly like Pages (same `_headers`, free tier, auto-deploy on push to `main`). Config lives in `wrangler.toml` (`[assets] directory`). Supersedes the Pages specifics of D2.

## D9 — Seeded RNG stored in game state
All randomness uses mulberry32 whose single uint32 state lives in `state.rng.s`. Simulations are deterministic and reproducible (tests, balance script), and a save/load or export/import continues the exact same sequence.

## D10 — Actions vs systems split
Player-driven rules are actions `(state,args,{rng}) -> {ok,...}|{ok:false,error}` that mutate only on success; time-driven rules are systems stepped by `simulate(state, dt)`. The UI calls actions through `ctx.act`, which wraps `store.update` and toasts errors. Core stays DOM-free and testable.

## D11 — Signature-based view rendering
The store emits `state:changed` ten times a second. Views are split into regions; each rebuilds its DOM only when a cheap signature of its slice changes, and volatile values (progress bars, countdowns, credits, button enabled state) are patched in place. This keeps taps and focused inputs working while the clock runs. The stock sheet lives outside the views and holds its own local state.

## D12 — Uplink gates interaction, not simulation
`simulate()` runs every system regardless of connection (customers, offers, scavenge runs). Being linked only decides which destination you can operate in RADIO (and INV listing needs SN-01). Balance is unchanged from M1; there is still no offline progression.

## D13 — Destination registry
A location in `data/locations.js` names a `destination` id; `ui/uplink/registry.js` maps ids to render modules. Adding a destination = data entry + `registerDestination`, no router/shell changes. Scavenge Zone and Shop Network bodies were moved out of the old views, not duplicated.

## D14 — SVG map with a pure viewport
The map is one inline SVG whose world group is transformed by a DOM-free viewport (zoom/pan clamping, unit-tested). Pointer Events drive pan/pinch/wheel; no per-frame DOM rebuilds.

## D15 — Schema 3 + pre-migration backup
Schema 3 adds `uplink`, `world`, `codex`. Migration 2->3 never touches existing values and seeds the codex from stash + listings. The first time a migrated save is loaded, the raw old envelope is kept under `t2m.save.pre-v3`. Real 0.1.0 and 0.2.0 exports are committed as test fixtures.

## D16 — CRT effects are a UI preference
Scanlines/vignette/glow are a CSS overlay toggled by `crt-off` on `<html>`, stored in `localStorage t2m.prefs` (not in the save). Handshake flicker is brief and disabled under `prefers-reduced-motion`.

## D17 — Map home view and touch reach (lead review)
`reset()` centres on the midpoint of reachable destinations and zooms toward "cover" (capped at 1.7× fit) so phones show both destinations without empty space; max zoom is 4× fit (8× showed nothing recognisable). Fit zoom keeps a 60px pad so markers never sit under the overlay controls; the legend collapses behind a KEY button on phones. A faint outer grid continues past the charted area.

## D18 — Recovery copies are never overwritten
If a stored save cannot be parsed or migrated, `load()` keeps the raw original under `t2m.save.corrupt` (or `.corrupt.2`, `.3`, … if an earlier, different copy exists) and never rewrites the main key itself. Together with `.pre-v3` this means a failed migration cannot destroy progress.

## D19 — Physical Spines are separate from Uplink IDs
Enterable regions (Spines: MS-1, access points MS1-GW/GE/GN/GS) describe where the operator physically is. Uplink destinations (SN-01, SZ-03) describe remote connections. They never share IDs or gate each other; facilities merely offer shortcuts (e.g. the SH stall has an UPLINK SN-01 button). `simulate()` is unaffected by location.

## D20 — Interior = scaled sector geometry
An interior is the sector rect times an integer scale (Market Spine: 20x7 x4 = 80x28 local units, same silhouette and orientation). Gates map exactly onto access points (`macro = origin + local/scale`), so player positions inside and outside agree and the macro<->interior transition does not jump. Data-integrity tests enforce the invariants.

## D21 — Movement module with a travelCost extension point
`core/movement.js` owns enter/exit/move and `canEnter`. Movement is instant; every action returns `cost: travelCost(...)` which is `{timeMs:0, energy:0}` today. Timed travel or energy later changes that single function (and the interior `links` graph supplies edges), not the call sites.

## D22 — Schema 4: player location
`state.player = {area, node}` (`area` is `'macro'` or a spine id; `node` is an access id on the macro map or a gate/facility id inside). Migration 3->4 only adds the default (`macro`/`ms1_gw`). A real 0.3.0 export is committed as `tests/fixtures/save-v3-m11.json`; the raw old save is kept as `t2m.save.pre-v4`. Damaged player records fall back to the default in `playerLocation`.

## D23 — Landscape-first with a rotate overlay
The game is designed for phones held sideways: manifest `orientation: landscape`, an orientation-lock attempt on the first gesture when installed, and a CSS-only full-screen rotate overlay for touch phones in portrait (`(orientation: portrait) and (pointer: coarse) and (max-width: 820px)`). Landscape phones (`max-height: 540px`) get a left rail, a 40px status bar (the SYS button keeps a 44px hit area by overhanging the bar) and two-column panels. Desktop is unchanged.


## D24 — Physical Uplink: Neural Terminals
An Uplink now needs a physical Neural Terminal in range. Terminals (`data/terminals.js`) have their own identity (`NT-0417 Kestrel`), separate from network destinations (`SN-01`); they live in an area/room at a local position and list channels `{code, location|null, iface}`. "In range" means the player stands on the terminal node or on any node in the same room (`core/terminals.js#inRange`), which is reusable for any future Spine or level. A link is the pair `(terminal, channel)`; `state.uplink.active` still holds the network location id (null for local facility channels) so M1.1 code keeps working. Every move re-checks range (`enforceRange`), so walking away cuts the link. The simulation is unaffected: the link still gates interaction only (D12).

## D25 — Interface routing by channel
The interface that RADIO shows after linking is chosen by `channel.iface` through the existing destination registry (`registerDestination`). Shop (`shop`) and Scavenge (`scavenge`) reuse the M1.1 bodies unchanged. An unregistered iface (today `forge` on NT-0630 Cinder) shows `ui/destinations/placeholder.js`. A future bar, black market or door interface is therefore one channel entry plus one module.

## D26 — Schema 5
`uplink` gains `terminal` and `channel`. Migration 4->5 closes any stored link (it would have no physical terminal) and keeps everything else, including the player location and `lastId`. A real 0.4.0 export is committed as `tests/fixtures/save-v4-mod4.json`; the raw old save is kept as `t2m.save.pre-v5`.

## D27 — Map instrument: screen-space labels with declutter, compact chrome
Labels stay in the untransformed overlay at a fixed screen size at every zoom (0.25x-8x). A pure greedy `declutter()` (`ui/map/declutter.js`) places labels in priority order and hides the ones that collide. It runs only when the view or selection changes. The order is: fixed obstacles (HUD) first, then YOU > selected > access > locations > sector names (code fallback) > corridor codes (only from 2.5x home, or when selected) > rulers. The interior also treats glyphs as obstacles. Chrome on landscape phones: the PWA runs fullscreen (no Android status bar), with a 28px status bar, a 56px icon rail, and 30px map controls with 44px hit areas. Selections on the macro map use a single bottom strip with one symbol action (no ✕ or CANCEL; tapping empty map dismisses it). This supersedes the 40px bar and big card in D23.

## D28 — DATUM: append-only ledger with CRDT-style summaries
DATUM (`core/datum.js`, catalogue in `data/datum.js`) records what gameplay actually does: uplink link/cut, access enter/exit, scavenge dispatch/return, shop sale/purchase, and infrastructure modifications (the shelf and stash upgrades). It has no UI and adds no rewards or lore.
- Events are immutable `{id:'<origin>:<seq>', lc, origin, seq, t, kind, actor, subject:'<kind>:<id>', data}`. A Lamport clock gives a total order `(lc, origin, seq)` across replicas.
- The ledger is capped at 500 events (oldest pruned). Machine histories and contribution records are per-origin counters (G-Counter) with first/last stamps, so they stay exact after pruning.
- Infrastructure modifications are recorded as `infra.modify` events plus a last-writer-wins register `infra[subject][field] = {value, lc, origin}`.
- `mergeDatum` (union of events by id, per-origin max, LWW) is idempotent, commutative and associative, which is the basis for future multiplayer and shared-world sync. Transport and identity issuance are not built.
- The actor id is derived deterministically from `meta.createdAt` (no rng use). `record` never throws, and every hook is a no-op on a missing or damaged datum. Gameplay output is identical with or without DATUM (balance sim diff is empty).
- Schema 6; migration 5->6 adds `datum` with a single `datum.genesis` event. `ensureDatum` repairs the shape on load.

## D29 — Rooms are selectable; one Neural Terminal per room
- Tapping anywhere inside a room rect selects it (`data/interiors/index.js#roomAt`).
- Hit priority: glyphs (gate, facility, terminal) first, then the room, then hall or empty space, which clears the selection. Room selection never moves the player and never touches macro corridors or Spines.
- Every room owns exactly one terminal (`terminalForRoom`; a unit test enforces it). Existing ids and codes are kept (Kestrel NT-0417, Magpie NT-0522, Cinder NT-0630); only their positions moved, to the door-side corner the user drew.
- New `bay` terminals (NT-0401 Wren, NT-0433 Heron, NT-0448 Lark, NT-0462 Finch, NT-0505 Rook, NT-0514 Tally) have no channels and show NO SERVICES.
- Identity is data, and saves store only ids, so there is no schema change (still 6) and DATUM records are untouched.
- Future room operations (power, repair, terminal upgrades) plug into `ui/rooms/operations.js#registerRoomOperation`. No operations are registered.
- The terminal panel became a narrow top-right column (`clamp(140px, 18%, 170px)`), so the plan docks into a larger area.

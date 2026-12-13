# Mod0005 — Map Instrument & Physical Uplink (spec)

Version 0.5.0 · save schema 5 · branch `claude/keen-gauss-2xn8jw`. The green monochrome palette only: annotation colours in the user's drawings are NOT UI colours.

## 0. Contract (already written by lead — do not change semantics)
- `data/terminals.js`: TERMINALS (physical Neural Terminals: id, code `NT-0417`, proper name, class, area, room, local pos, facility, channels[{id,code,label,location|null,iface}]), `terminalById`, `terminalsIn(area)`, `channelOf`.
  - Kestrel NT-0417 (bay N2, stall → SN-01 `shop`), Magpie NT-0522 (bay S4, dispatch → SZ-03 `scavenge`), Cinder NT-0630 (bay S3, forge → FC-01 local channel, iface `forge` = placeholder).
- `core/terminals.js`: `inRange(state, tid)` (player on the terminal node or any node in the same room), `terminalsInRange`, `terminalStatus` ('linked'|'in_range'|'out_of_range'|'unknown'), `routeTo(state, locationId)`.
- `core/uplink.js`: `connect(state,{terminalId,channelId})` or `connect(state,{id})` (routes via an in-range terminal; error 'No Neural Terminal in range.'), `linkInfo(state)` → {terminal, channel, location|null}, `disconnect`, `enforceRange(state)` (drops link when out of range).
- `core/movement.js`: every successful move calls `enforceRange`; result has `linkLost`.
- `data/interiors/index.js#nodeIn` also resolves terminals of that interior → terminals are movable-to nodes (`moveTo({node:'nt_kestrel'})`).
- State: `uplink {active, lastId, connections, terminal, channel}`; migration 4→5 closes any stored link (`active/terminal/channel = null`), keeps everything else. `pre-v5` backup is automatic (save.js).

## 1. Annotation reading (the three reference screenshots)
Screenshot 1 — macro map @100% (red/blue/purple):
- R1 Android system status bar → hidden: installed app runs fullscreen.
- R2 left rail → compact.
- R3 map controls (+ − ⌖ KEY) → smaller.
- R4 access card: the ✕ is redundant (arrow) — remove ✕ and CANCEL.
- Blue dashed line along the bottom → the access confirmation becomes a thin bottom strip spanning the map stage, not a big card.
- P5 map → should fill the stage (too much dead margin at home view).

Screenshot 2 — macro @368% (yellow): Y3 same chrome compaction (system bar, app status bar, rail, controls); Y2 the labels at this zoom are the REFERENCE label size — keep exactly this screen size at every zoom (25 %–800 %), declutter; Y1 card → compact strip.

Screenshot 3 — interior (pink): top chrome compact (system bar, app bar, interior bar truncates "YOU: M…"); rail compact; P2 the plan is too small — fill the space; facility card too big, overlaps the controls row and clips the YOU marker. (The round purple button top-right is the user's screen-annotation tool, not app UI.)

## 2. Layout / chrome (Agent A)
- Manifest `display: fullscreen` with `display_override: ["fullscreen","standalone"]`; in main.js orientation-lock block, also `document.documentElement.requestFullscreen({navigationUI:'hide'})` on the first gesture when installed (best-effort, errors swallowed, never in a browser tab). Safe-area insets still respected.
- Landscape phones (`(orientation: landscape) and (max-height: 540px)`): app status bar ≤ 28 px tall (SYS fits inside it, no overhang); rail ≈ 56 px wide, icon + tiny 3–4 letter code (STAT/INV/DATA/MAP/RAD), items still ≥ 44 px tall.
- Map controls: visual ≤ 32 px, hit area ≥ 44 px (pseudo-element/padding), compact column at the right edge; KEY becomes a symbol (e.g. `≡` / `?`) with aria-label.
- HUD chip (ZOOM/SEL) smaller (≤ 10 px font, one line).
- Home view fills the stage (small pad); desktop unchanged in spirit (sidebar + info panel), but also benefits from fill.

## 3. Access strip (Agent A)
Selecting an access point shows a single-line bottom strip across the map stage (height ≈ 44 px, safe-area aware): `⌸ MS1-GW ▸ MS-1 · ◆5 · K` + one symbol ENTER button (`⏎`, aria-label "Enter MS-1"). No ✕, no CANCEL: tapping empty map / another target dismisses. Same strip style for region/corridor/location selection info (replaces the old compact cards on macro). Locked/sealed → the ENTER button is disabled with a short code (`SEALED`).

## 4. Screen-space labels (Agent A)
Labels already live in the untransformed overlay. Add:
- Fixed screen size (match screenshot 2) at every zoom incl. 25 %/50 % (allow `minZoom` to reach 0.25 of home; keep pan/zoom behaviour).
- Greedy declutter per frame (signature-cached, no per-frame DOM rebuild): measure label boxes (approximate width = chars × advance), place in priority order YOU > selected > access points > locations (SN-01…) > sector names > corridor codes; hide any label whose box intersects an already-placed one. Sector names fall back to codes, then hide.
- Interior: same rules (YOU > selected > gates > facilities/terminals > rooms > halls).

## 5. Interior (Agent A, with B's panel)
- Compact interior bar: `◂` back button (44 px) + short strip `MS-1 · YOU SH-01` (no truncation at 800×360).
- Plan fills the stage; when a card/panel is open the plan docks into the remaining space; the panel never overlaps the controls or the YOU marker.
- Facility card compact (≤ 34 % width in landscape, tight type).
- Terminals rendered on the plan: glyph distinct from the facility shapes (small screen/antenna glyph with `NT`), label = code (`NT-0417`); selectable (`data-terminal="<id>"`); selecting opens the terminal panel from `ui/terminals/panel.js#renderTerminalPanel(host, terminalId, ctx)` (Agent B) in the same compact host as the facility card.
- Route `#/map/<spineId>/<nodeId>` opens the interior with that node selected (used by RADIO "LOCATE").

## 6. Physical Uplink UI (Agent B)
- `ui/terminals/panel.js#renderTerminalPanel(host, tid, ctx)` → cleanup fn. Compact: terminal logo (inline SVG glyph) + `NT-0417 · KESTREL`; status line (`◉ LINKED` / `○ IN RANGE` / `× OUT OF RANGE`); channels list (code + label, one `⇌` LINK button each); out of range → `▸ MOVE` (moveTo terminal node) instead; LINK runs an inline short handshake (≈ 1 s, reuse handshake line style, skippable) then `◉ LINK ESTABLISHED` + `▶ OPEN` (→ `#/radio`) + `⨯ CUT` (disconnect). Live via ui/live.js regions.
- `ctx.uplink.request(locationId)` (main.js): if `routeTo` finds no terminal → toast "No Neural Terminal in range" and do not navigate; otherwise keep the existing handshake → `connect({id})`. Add `ctx.uplink.requestTerminal(tid, channelId)`.
- RADIO: when linked, header shows terminal glyph + code/name + channel + LINKED; body = `getDestination(channel.iface)`; unregistered iface → `ui/destinations/placeholder.js` ("INTERFACE NOT INSTALLED · FC-01 FURNACE CONTROL"). Directory: CONNECT only enabled when a terminal in range routes to it; otherwise a `LOCATE NT-0417` button → `#/map/market_spine/nt_kestrel`. Shop/Scavenge bodies unchanged.
- HUD link indicator: `LINK: NT-0417›SN-01` (short).
- Facility cards: SH-01/SC-01 "UPLINK …" buttons now point at their terminal (select/locate it), not a remote connect.
- Moving away while linked → link drops (core); show a toast "Uplink lost — out of range".

## 7. Tests
- Unit (B): terminals proximity (same room, node itself, other room, other area, macro), connect gating both forms, local channel, enforceRange on move/exit, migration 4→5 with a real 0.4.0 save fixture (`tests/fixtures/save-v4-mod4.json`), state shape schema 5, SHELL coverage.
- Shots (A in the MOD0005-A block, B in the MOD0005-B block of scripts/screenshots.mjs; screenshot names `mod5-*`): 800×360, 915×412, 1280×800; label font-size identical at 25/50/100/368/800 %, no visible label overlap; strip present/one ENTER/no ✕/CANCEL; status bar ≤ 28 px; map stage fill ratio; interior plan width fill; panel doesn't cover controls/YOU; terminal proximity, link/cut, RADIO routing (shop, scavenge, placeholder), link drop on move; offline.

## 8. Out of scope
Specialised forge/bar/black-market/door interfaces; travel costs/time/energy; exploration, surveying, map trading, forgery, World Builder; security.

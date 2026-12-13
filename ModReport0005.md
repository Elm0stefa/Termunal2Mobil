# ModReport0005 — Map Instrument & Physical Uplink

**Version:** 0.5.0 · **Save schema:** 5 · **Dev branch:** `claude/keen-gauss-2xn8jw` (from `main` @ 5bee261, Mod0004) · **Merged to `main`:** yes, with the user's explicit approval for this instruction ("merge and deploy production for me to test").

## Summary
### 1. Reference screenshots → changes
The three annotated references are kept in `docs/screenshots/mod0005/ref{1,2,3}-annotated.jpg`.

| Annotation | Element | Change |
|---|---|---|
| S1 red 1 · S2 yellow 3 · S3 pink 1 | Android system status bar | The installed PWA runs **fullscreen**: manifest `display: fullscreen` + `display_override`, and `requestFullscreen({navigationUI:'hide'})` on the first gesture (installed app only). |
| S2 yellow 3 · S3 pink 1 | App status bar | 40 → **28 px**. SYS now fits inside the bar and keeps a 44 px hit area. |
| S1 red 2 · S2 yellow 3 · S3 pink rail | Left rail | 104 → **56 px**: an icon plus a tiny code (STAT/INV/DATA/MAP/RAD). Items stay ≥ 44 px tall. |
| S1 red 3 · S2 yellow 3 · S3 pink controls | Map controls | Now a compact column of **30 px** buttons, each with a 44 px hit area. KEY became `≡` (Legend). The HUD chip is smaller. |
| S1 red 4 (arrow to ✕) · blue dashed line · S2 yellow 1 | Access confirmation | Now a **single bottom strip**, `⌸ MS1-GW ▸ MS-1 · ◆5 · K`, with one `⏎` enter button. ✕ and CANCEL are removed; tapping empty map dismisses the strip. Regions, corridors and locations use the same strip. |
| S1 purple 5 | Map area | The home view fills the stage (small padding). |
| S2 yellow 2 | Labels | Labels keep this screen size at every zoom; see §3. |
| S3 pink 2 | Interior plan | The plan fills the stage. When a card is open, the plan docks beside it. |
| S3 pink card | Facility card | Compact: ≤ 30 % width, 11 px body text, no ✕, description hidden on landscape phones. It never covers the controls or the YOU marker. |
| S3 pink top strip ("YOU: M…" truncated) | Interior bar | Now `◂` plus a short strip, `MS-1 · YOU SH-01`, with no truncation at 800×360. |

The round button at the top right of screenshot 3 is the user's screen-annotation tool, not app UI, so it was left alone.

### 2. Map
- The megastructure geometry, zones, Spines, corridors, Uplink IDs and navigation are unchanged.
- You can now zoom out to **25 %** (and 50 %); the maximum stays 800 %.
- Pan, pinch and wheel behave as before.

### 3. Screen-space labels
- Labels live in the untransformed overlay at a fixed pixel size (verified identical at 25/50/100/368/800 %).
- A pure greedy `declutter()` places labels in priority order and hides any label that collides with one already placed. It only recomputes when the view or selection changes. The priority order is:
  1. the HUD (fixed obstacle)
  2. YOU
  3. the selected item
  4. access points
  5. locations
  6. sector names (falling back to their codes)
  7. corridor codes (only from 2.5× home zoom, or when that corridor is selected)
  8. rulers
- The interior uses the same approach, with the facility and terminal glyphs treated as obstacles.

### 4. Physical Uplink
- **Neural Terminals** are physical objects in the Market Spine. Each has its own identity:

| Terminal | Location | Channel | Interface |
|---|---|---|---|
| NT-0417 **Kestrel** | Bay N2 (Relay Stall) | SN-01 Shop Network | existing Shop gameplay |
| NT-0522 **Magpie** | Bay S4 (Salvage Dispatch) | SZ-03 Scavenge Zone | existing Scavenge gameplay |
| NT-0630 **Cinder** | Bay S3 (Slag Furnace) | FC-01 Furnace Control (local) | placeholder: "INTERFACE NOT INSTALLED" |

- **Proximity:** you can link only while standing on the terminal or anywhere in the same bay. Walking away cuts the link and shows the toast "Uplink lost — out of range".
- **Terminal panel** (tap the `NT` glyph on the interior plan):
  - logo glyph, `NT-0417 · KESTREL` and its class;
  - a status line: `◉ LINKED`, `○ IN RANGE` or `× OUT OF RANGE`;
  - the list of channels, each with a `⇌` LINK button;
  - LINK runs a short inline handshake, then shows `◉ LINK ESTABLISHED` with `▶ OPEN` and `⨯ CUT`;
  - when you are out of range, it offers `▸ MOVE` instead.
- **RADIO:**
  - The header shows the terminal, the channel and LINKED.
  - The body is chosen by the channel's interface type.
  - In the directory, CONNECT is enabled only when an in-range terminal can reach the network. Otherwise a `LOCATE NT-0417` button opens the interior with that terminal selected.
- **HUD:** `LINK: NT-0417›SN-01`.
- **Facility cards:** SH-01 and SC-01 offer LINK when you are in range, or LOCATE otherwise.

## Changed files
**New**
- `public/js/data/terminals.js`, `public/js/core/terminals.js`
- `public/js/ui/terminals/panel.js`, `public/js/ui/destinations/placeholder.js`, `public/js/ui/map/declutter.js`
- `tests/terminals.test.js`, `tests/fixtures/save-v4-mod4.json` (a real 0.4.0 export)
- `docs/MOD0005-SPEC.md`, `docs/screenshots/mod0005/*`, `ModReport0005.md`

**Modified**
- Core and versioning:
  - `public/js/core/uplink.js`, `movement.js`, `state.js`, `migrations.js`
  - `public/js/config.js` (0.5.0, schema 5), `public/sw.js` (0.5.0, SHELL)
  - `public/js/data/interiors/index.js` (terminals are movable nodes)
- App shell: `public/manifest.webmanifest`, `public/js/main.js`
- Map: `public/js/ui/map/{mapview,interior,viewport,transition}.js`, `public/js/ui/views/map.js`
- RADIO and uplink: `public/js/ui/views/radio.js`, `public/js/ui/uplink/handshake.js`, `public/js/ui/facilities/card.js`
- CSS: `public/css/{layout,map,components}.css`
- Tests: `tests/{game,map,movement,save,state,uplink}.test.js`
- Scripts: `scripts/screenshots.mjs`
- Docs: `CLAUDE.md`, `docs/DECISIONS.md`

## Architecture decisions (full text in docs/DECISIONS.md)
- **D24 Physical Uplink:**
  - Terminal identity is separate from network IDs. A link is the pair (terminal, channel).
  - The room-based `inRange` check is reusable for any Spine or level.
  - `enforceRange` runs after every move. The simulation is unaffected (the link gates interaction only).
- **D25 Interface routing:** `channel.iface` selects the module through the existing `registerDestination` registry. Unregistered interfaces show the placeholder, so a bar, black market or door later is one channel entry plus one module.
- **D26 Schema 5:** `uplink.terminal` and `uplink.channel` are added. Migration 4→5 closes any stored link (it has no physical terminal) and keeps everything else. A `pre-v5` backup is kept.
- **D27 Map instrument:** screen-space labels with declutter, plus the compact fullscreen chrome described above (supersedes the 40 px bar and big card in D23).

## Test results (run by the lead on the final code)
- `npm test`: **102 / 102 pass**. This covers terminal proximity and connect gating (both forms), the local channel, link drops on moveTo and exitSpine, the 4→5 migration on a real 0.4.0 save, the declutter and viewport tests, and SHELL coverage.
- `npm run shots`: **exit 0, 309 ok checks, 0 console errors.** It covers:
  - Layout at 915×412, 800×360 and 1280×800:
    - status bar ≤ 28 px, rail ≤ 60 px, control hit areas ≥ 44 px;
    - label size identical across zooms, no visible label overlap;
    - the strip has one button and no ✕ or CANCEL, and an empty tap dismisses it;
    - the interior plan fills ≥ 80 % of the width, and the card is ≤ 30 % and clear of the controls and YOU.
  - Terminals: out of range → MOVE → in range → LINK → established → OPEN → Shop; Magpie → Scavenge run; Cinder → placeholder.
  - RADIO: LOCATE goes to the interior with the terminal selected.
  - The link drops on a move, survives a reload while in range, and works offline.
  - All M1.1 and Mod0004 flows still pass.
- **Real same-origin upgrade 0.4.0 → 0.5.0** (production `main` served first, then this build at the same origin): **13 / 13 ok**.
  - Only the 0.5.0 cache remains.
  - Progress is preserved and the stored link is closed.
  - The player location is preserved, the save is rewritten as schema 5, and the `pre-v5` backup is kept.
  - SN-01 routes through Kestrel. The interior shows 5 facilities and 3 terminals offline.
  - The link survives an offline reload, the RADIO shop works offline, and there are no console errors.
- Two checks failed once ("a sale happened", "state restored after reload") while two agents' test servers ran at the same time. They pass on every solo run, and the core sale logic sells on all 300 seeds tested.

## URLs
- Preview (branch alias): https://claude-keen-gauss-2xn8jw-terminal2mobil.aouraghmostefa90.workers.dev. Its status is in the hand-off message; non-production branch builds may be disabled in Cloudflare.
- Production: https://terminal2mobil.aouraghmostefa90.workers.dev. Its deploy status is in the hand-off message.

## Screenshots (`docs/screenshots/mod0005/`)
- Map and layout: `a1-macro-home`, `a2-access-strip`, `a3-macro-368`, `a4-macro-25`, `a5-interior`, `a6-interior-card`, `a7-800x360-interior`, `a8-desktop`
- Terminals and RADIO: `b1-terminal-out-of-range`, `b2-terminal-in-range`, `b3-link-established`, `b4-radio-shop`, `b5-radio-placeholder`, `b6-radio-locate`, `b7-desktop-radio-linked`
- References: `ref1-3-annotated`

## Deviations from the references and known limitations
- **Behaviour change (intended):** you can no longer link from anywhere. After the update, walk into MS-1 and go to bay N2 (Kestrel) or S4 (Magpie). The RADIO LOCATE button takes you there. Stored links are closed by the migration.
- Fullscreen applies to the **installed** app only. Browsers do not allow it in a normal tab. On Android, the Chrome version determines whether the `fullscreen` display mode is honoured on an existing install. Reinstalling (remove and add to the home screen again) applies the new manifest for certain.
- At the default interior zoom, terminal codes (NT-0417…) are hidden by declutter. The NT glyphs stay visible, and the codes appear when you zoom in or select a terminal.
- The NT glyph sits inside each bay beside its facility. Physical placement is data-driven (`data/terminals.js`) and easy to move.
- The macro home view uses a "cover" fit. On near-square desktop windows the far right (Pump Works) can be cropped at home zoom, which zooming out reveals. Landscape phones show the full width.
- Specialised forge, bar, black-market and door interfaces are deliberately placeholders, per the instruction.
- CUT/DISCONNECT keep the existing M1.1 red "danger" style, and locked/sealed states keep amber. No new category colours were introduced.

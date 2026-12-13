# ModReport0007 — Room Interaction & Neural Terminal Expansion

**Version:** 0.7.0 · **Save schema:** 6 (unchanged, no migration needed) · **Branch:** `claude/keen-gauss-2xn8jw` → merged into `main` (standing approval).

## Implementation summary
How the references were read (kept in `docs/screenshots/mod0007/ref{1,2}-annotated.jpg`):
- **Image 1, red outlines:** all nine bays are clickable anywhere inside their square.
- **Image 1, blue sketches:** one terminal per bay, placed in the corner nearest the bay's door. North bays get bottom-right, south bays get top-left beside the bay label. The crossed-out terminal in N2 moved to its drawn spot; S3 and S4's terminals moved to theirs. No duplicates were created.
- **Image 2:** the panel shrank from the yellow box to the purple dashed column at the top right.
- **Circled numbers:** these only number the instruction sections.

**Room interaction**
- Tapping anywhere in a bay selects it, with a brighter outline and a subtle fill (`data-room-selected`).
- Hit order: gate, facility or terminal glyph first, then the room, then hall or empty floor (which clears the selection).
- Selecting a room never moves the player and never triggers macro corridor or Spine interactions.
- A route like `#/map/market_spine/bay_s4` opens the interior with that room selected.

**Terminal per room**
- Selecting a room opens its terminal's panel. The panel also links to the room's facility (`◆ SC-01 Salvage Dispatch ›`), and the facility card links back (`◂ NT-xxxx`).
- MOVE (when out of range), LINK, OPEN and CUT work as before.
- The six new bay terminals show NO SERVICES.

**Compact panel**
- Width is `clamp(140px, 18%, 170px)`, about half the old 340 px, docked at the top right beside the controls. The plan docks into a larger area.
- It shows, stacked:
  - `NT · BAY S4`
  - glyph with `NT-0522` / `MAGPIE`
  - `DISPATCH`
  - status
  - channel code and label
  - `▶ OPEN` / `⨯ CUT` (44 px tall)
  - facility link
- Decorative boxes and the duplicate "LINK ESTABLISHED" line are gone.

**Room operations registry:** `ui/rooms/operations.js` provides `registerRoomOperation({id, label, available, run})` and `roomOperations()`. The panel renders available operations as buttons. **None are registered.** Power, repair and upgrades will plug in here later.

## Room and terminal identity structure
- **Rooms:** `data/interiors/market_spine.js` (geometry unchanged). Lookup helpers are `roomAt(interior, point)` and `roomById` in `data/interiors/index.js`.
- **Terminals:** `data/terminals.js`, exactly one per room (`terminalForRoom(area, roomId)`). Each has a persistent `id` and `code`, a proper `name`, a `class`, `area`, `room`, local `pos` and `channels`. Physical IDs (NT-xxxx) stay separate from network IDs (SN-01, SZ-03).

| Bay | Terminal | Class | Channels |
|---|---|---|---|
| N1 | NT-0401 Wren (new) | bay | — |
| N2 | NT-0417 Kestrel (kept, repositioned) | stall | SN-01 Shop Network |
| N3 | NT-0433 Heron (new) | bay | — |
| N4 | NT-0448 Lark (new) | bay | — |
| N5 | NT-0462 Finch (new) | bay | — |
| S1 | NT-0505 Rook (new) | bay | — |
| S2 | NT-0514 Tally (new) | bay | — |
| S3 | NT-0630 Cinder (kept, repositioned) | forge | FC-01 Furnace Control (placeholder) |
| S4 | NT-0522 Magpie (kept, repositioned) | dispatch | SZ-03 Scavenge Zone |

**Persistence:** saves only store ids (`player.node`, `uplink.terminal`) and DATUM subjects (`terminal:<id>`). Moving a terminal's position therefore needs no migration, and existing DATUM records stay valid and untouched. Linking and cutting continue to be recorded.

## Changed files
- **New:** `public/js/ui/rooms/operations.js`, `docs/MOD0007-SPEC.md`, `docs/screenshots/mod0007/*`, `ModReport0007.md`
- **Modified:**
  - data: `public/js/data/terminals.js`, `public/js/data/interiors/index.js`
  - UI: `public/js/ui/map/interior.js`, `public/js/ui/views/map.js`, `public/js/ui/terminals/panel.js`
  - CSS: `public/css/map.css`, `public/css/components.css`
  - versioning: `public/js/config.js`, `public/sw.js` (0.7.0, SHELL), `public/js/core/state.js` (default version string)
  - tests: `tests/{terminals,datum,game,movement,save,uplink}.test.js`
  - scripts: `scripts/screenshots.mjs`
  - docs: `CLAUDE.md`, `docs/DECISIONS.md` (D29)

## Test results (run by the lead on the final code)
- **`npm test`: 127 / 127 pass.** New tests cover:
  - every room has exactly one terminal, inside its rect;
  - ids and codes are unique, and existing identities are unchanged;
  - `roomAt` hits and misses (inside, edges, halls, gaps);
  - range for the new terminals;
  - linking to a terminal with no channels fails cleanly;
  - DATUM link and cut events are still recorded;
  - the operations registry (empty by default; an operation appears only when available).
- **`npm run shots`: exit 0, 357 ok checks, 0 console errors.**
  - At 915×412 and 800×360:
    - taps at the centre and corners of every bay select only that bay, with the right terminal code;
    - an empty-hall tap clears the selection;
    - the macro view is not triggered;
    - the panel is ≤ 19 % of the width and clear of the controls and YOU;
    - OPEN and CUT work.
  - Persistence, offline use and the desktop layout also pass.
  - All earlier M1.1 and Mod0004–0006 flows pass.
- **`node scripts/balance.mjs`:** unchanged.
- **Real same-origin upgrade 0.6.0 → 0.7.0** (production `main` first, then this build): **10 / 10 ok**.
  - Only the 0.7.0 cache remains.
  - Progress, location and the live NT-0522 link are preserved, and the existing DATUM records are byte-identical.
  - The route selects bay N1 and its panel shows NT-0401. MOVE goes to NT-0401, which cuts the link by range, and the cut is recorded in DATUM.
  - After an offline reload the player is still at NT-0401 and all 9 terminals render. No console errors.

## Screenshots (`docs/screenshots/mod0007/`)
- 915×412 and 800×360: `plan`, `room-n2`, `panel-in-range`, `panel-linked`, `bay-no-services`, `cleared`
- Desktop: `desktop-plan`, `desktop-panel`
- References: `ref1-annotated`, `ref2-annotated`

## Deployment
Fast-forwarded into `main`. Production is https://terminal2mobil.aouraghmostefa90.workers.dev; whether 0.7.0 is being served is reported in the hand-off message. No production configuration was changed.

## Remaining limitations
- **N3 hit area:** N3 is narrow (about 45 px at 915 wide). Most of it is covered by its terminal glyph, so a room tap there mostly lands on the terminal, which opens the same panel.
- **Double-tap zoom:** two taps closer than 32 px within 320 ms count as a double-tap zoom. This is existing gesture behaviour.
- **Terminal code labels:** they yield to bay labels in declutter. At the default zoom some codes (for example NT-0514) show on the concourse edge and others are hidden. They always show when the terminal is selected.
- **Position tweak:** the S-bay terminals sit at y = 17.9 rather than the drawn 18.5, so they stay clear of the facility glyphs at 800×360.
- **Out of scope:** bay terminals have no services yet. Room operations (power, repair, upgrades) are only a registry. Construction, new uplink technologies and sync are not implemented.

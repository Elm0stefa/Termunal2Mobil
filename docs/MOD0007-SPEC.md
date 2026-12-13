# Mod0007 — Room Interaction & Neural Terminal Expansion (spec)

Version 0.7.0. Save schema stays at 6: there is no state-shape change, so no migration. Green monochrome only; annotation colours are not UI colours.

## Reference reading
- **Image 1, red outlines:** all 9 bays (N1–N5, S1–S4) are clickable anywhere inside the rectangle.
- **Image 1, blue sketches:** one terminal per bay, placed at the door-side corner. North bays get bottom-right; south bays get top-left, right of the bay label. N2's old top-right terminal is crossed out and moved down to bottom-right. S3 and S4's existing terminals move to the drawn top-left spots. No duplicates are created.
- **Circled 1, 2, 3:** these only number the instruction sections.
- **Image 2:** the yellow box is the current panel. The purple dashed box is the target: a narrow column at the top right, about half the current width, beside the control column.

## Contract (lead, done)
- `data/terminals.js`:
  - 9 terminals, exactly one per room.
  - Existing ids and codes are kept (Kestrel NT-0417 N2, Magpie NT-0522 S4, Cinder NT-0630 S3), with their positions moved.
  - New `class:'bay'` terminals have no channels: Wren NT-0401 N1, Heron NT-0433 N3, Lark NT-0448 N4, Finch NT-0462 N5, Rook NT-0505 S1, Tally NT-0514 S2.
  - `terminalForRoom(area, roomId)`.
- `data/interiors/index.js`: `roomAt(interior, localPoint)` (hit detection) and `roomById`.
- Proximity is unchanged (same room). Ids are persistent because they are data, and the save only stores the player node and uplink terminal ids.

## UI (Agent)
1. **Room selection.**
   - A tap anywhere inside a room rectangle selects the room (`roomAt`).
   - Hit priority: gate, facility or terminal glyph first (exact hit), then room, then hall or empty (which clears).
   - It never triggers a corridor or Spine interaction and never moves the player.
   - The selection state is a clear room highlight: a brighter outline plus a subtle fill on the room rect, with `data-room-selected`.
   - Routes: `#/map/<spine>/<roomId>` selects a room, the same way node routes do.
2. **Room panel** = the compact terminal panel for `terminalForRoom(room)`, headed with the room (`BAY S4`).
   - The room's facility, if any, appears as a one-line link that opens the facility card.
   - Selecting the terminal glyph shows the same panel.
   - Add an extensible room-operations registry: `ui/rooms/operations.js#registerRoomOperation({id, label, available(state, room, terminal), run(ctx, room, terminal)})` plus `roomOperations(state, room, terminal)`. The panel renders available operations as buttons. **None are registered** (future: power, repair, upgrade).
   - A bay terminal with no channels shows `NO SERVICES`.
   - MOVE (when out of range) moves to the terminal node, as today.
3. **Compact panel (Image 2).**
   - About 150–170 CSS px wide at 915×412 (≤ 19 % of the stage), anchored at the top right beside the control column.
   - Height is driven by content, with no wasted spacing.
   - It shows, stacked:
     - `NT · BAY S4`
     - the glyph with `NT-0522` / `MAGPIE`
     - the class (`DISPATCH`)
     - the status (`◉ LINKED`)
     - the channel (`SZ-03 Scavenge Zone`), plus the one-line terminal description in small text
     - the `▶ OPEN` and `⨯ CUT` buttons, side by side and ≥ 44 px tall
   - Remove the decorative boxes and redundant lines.
   - The plan docks into the larger remaining area, so the map gets bigger.
   - The facility card uses the same narrow width.
4. Desktop and 800×360 are verified. Labels go through declutter; glyphs are obstacles.

## Tests
- **Unit tests:**
  - every room has exactly one terminal, located inside its rect;
  - codes and ids are unique and existing identities are unchanged;
  - `roomAt` hits and misses: inside, edges, halls, the gap between rooms;
  - range is the same per room for the new terminals;
  - connect to a bay terminal with no channels fails cleanly;
  - DATUM link/cut events still record on the existing terminals;
  - the operations registry is empty by default, and a registered op appears only when `available` is true.
- **Shots:**
  - tap the centre and corners of every room, each selects that room only, with its terminal panel and code;
  - an empty-hall tap clears;
  - no corridor or Spine is triggered (the macro view stays unchanged);
  - panel width ≤ 19 % and clear of the controls and YOU;
  - OPEN and CUT work;
  - the selection and the player-at-new-terminal persist across a reload;
  - offline;
  - screenshots `mod7-*`.
- **Regression:** `npm test`, `npm run shots`, `node scripts/balance.mjs` unchanged, and a 0.6.0 → 0.7.0 upgrade (run by the lead).

## Out of scope
Repair, power, upgrades, new uplink technology, construction or destruction, new infrastructure categories, economy, governance, sync.

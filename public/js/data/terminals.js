// Neural Terminals (data only). A terminal is a PHYSICAL object placed inside an area (a Spine interior);
// its identity (id/code/name) is separate from the network destinations it can reach (locations.js ids).
//
// Proximity: the player is in range when standing on the terminal node itself, or on any node in the same
// room (core/terminals.js#inRange). Works for any area that registers an interior in data/interiors/index.js.
//
// channels: what a terminal can link to.
//   location: a locations.js id (remote network, shown as the Uplink link) or null (local facility channel)
//   iface:    the destination interface module id the RADIO host renders after linking
//             (ui/uplink/registry.js#registerDestination). Unregistered ifaces get a placeholder.
//
// To add a terminal: an entry here (area + room + local pos). To add a new interface: a channel with a new
// iface id + a module calling registerDestination({ id: iface, render }).
export const TERMINAL_CLASSES = {
  stall:    { abbr: 'ST', label: 'Stall terminal' },
  dispatch: { abbr: 'DP', label: 'Dispatch terminal' },
  forge:    { abbr: 'FG', label: 'Forge terminal' },
  bay:      { abbr: 'BY', label: 'Bay terminal' },   // a room's own terminal with no services yet
  // reserved for later instructions (no interface yet): bar, black_market, door
};

export const TERMINALS = [
  {
    id: 'nt_kestrel', code: 'NT-0417', name: 'Kestrel', kind: 'neural', class: 'stall',
    area: 'market_spine', room: 'bay_n2', pos: { x: 26, y: 6.5 }, facility: 'sh_01',
    desc: 'Stall-side neural port, patched into the Shop Network relay.',
    channels: [{ id: 'sn', code: 'SN-01', label: 'Shop Network', location: 'shop_network', iface: 'shop' }],
  },
  {
    id: 'nt_magpie', code: 'NT-0522', name: 'Magpie', kind: 'neural', class: 'dispatch',
    area: 'market_spine', room: 'bay_s4', pos: { x: 65.5, y: 17.9 }, facility: 'sc_01',
    desc: 'Crew-board terminal. Carries the long link out to the Collapse Ring.',
    channels: [{ id: 'sz', code: 'SZ-03', label: 'Scavenge Zone', location: 'scavenge_zone', iface: 'scavenge' }],
  },
  {
    id: 'nt_cinder', code: 'NT-0630', name: 'Cinder', kind: 'neural', class: 'forge',
    area: 'market_spine', room: 'bay_s3', pos: { x: 47, y: 17.9 }, facility: 'sm_01',
    desc: 'Furnace control port. Local channel only.',
    channels: [{ id: 'fc', code: 'FC-01', label: 'Furnace Control', location: null, iface: 'forge' }],
  },
  // Mod0007: every room has exactly one terminal. Bay terminals carry no channels yet (future operations
  // such as power restoration, repairs or upgrades attach here). Placement: door-side corner of the bay
  // (north bays bottom-right, south bays top-left beside the bay label).
  { id: 'nt_wren',  code: 'NT-0401', name: 'Wren',  kind: 'neural', class: 'bay', area: 'market_spine', room: 'bay_n1', pos: { x: 11, y: 6.5 },   facility: null, desc: 'Bay terminal.', channels: [] },
  { id: 'nt_heron', code: 'NT-0433', name: 'Heron', kind: 'neural', class: 'bay', area: 'market_spine', room: 'bay_n3', pos: { x: 34, y: 6.5 },   facility: null, desc: 'Bay terminal.', channels: [] },
  { id: 'nt_lark',  code: 'NT-0448', name: 'Lark',  kind: 'neural', class: 'bay', area: 'market_spine', room: 'bay_n4', pos: { x: 57, y: 6.5 },   facility: 'st_01', desc: 'Bay terminal.', channels: [] },
  { id: 'nt_finch', code: 'NT-0462', name: 'Finch', kind: 'neural', class: 'bay', area: 'market_spine', room: 'bay_n5', pos: { x: 75, y: 6.5 },   facility: null, desc: 'Bay terminal.', channels: [] },
  { id: 'nt_rook',  code: 'NT-0505', name: 'Rook',  kind: 'neural', class: 'bay', area: 'market_spine', room: 'bay_s1', pos: { x: 7.5, y: 17.9 }, facility: null, desc: 'Bay terminal.', channels: [] },
  { id: 'nt_tally', code: 'NT-0514', name: 'Tally', kind: 'neural', class: 'bay', area: 'market_spine', room: 'bay_s2', pos: { x: 28.5, y: 17.9 }, facility: 'rc_01', desc: 'Bay terminal.', channels: [] },
];

export const terminalById = (id) => TERMINALS.find((t) => t.id === id) || null;
export const terminalsIn = (area) => TERMINALS.filter((t) => t.area === area);
// Room <-> terminal association (exactly one terminal per room; tests enforce it).
export const terminalForRoom = (area, roomId) => TERMINALS.find((t) => t.area === area && t.room === roomId) || null;
export const channelOf = (t, channelId) => (t && t.channels.find((c) => c.id === channelId)) || null;

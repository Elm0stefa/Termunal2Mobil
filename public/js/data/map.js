// Megastructure map data (pure data). World units = grid cells. Locations live in data/locations.js.
export const GRID = { w: 48, h: 32, cell: 1 };

// status: known (surveyed) | unknown (unsurveyed, hatched) | sealed (blast-locked). kind: styling/texture hint.
export const SECTORS = [
  { id: 'archive', code: 'AR-S', label: 'ARCHIVE', rect: { x: 2, y: 3, w: 9, h: 8 }, status: 'sealed', kind: 'vault' },
  { id: 'spire', code: 'SP-U', label: 'SPIRE', rect: { x: 18, y: 1, w: 9, h: 6 }, status: 'unknown', kind: 'tower' },
  { id: 'orbital_dock', code: 'OD-0', label: 'ORBITAL DOCK', rect: { x: 28, y: 1, w: 9, h: 6 }, status: 'unknown', kind: 'dock' },
  { id: 'reactor_core', code: 'RC-9', label: 'REACTOR CORE', rect: { x: 39, y: 2, w: 7, h: 6 }, status: 'sealed', kind: 'reactor' },
  { id: 'habitation', code: 'HB-2', label: 'HABITATION STACKS', rect: { x: 12, y: 8, w: 9, h: 7 }, status: 'known', kind: 'stacks' },
  { id: 'market_spine', code: 'MS-1', label: 'MARKET SPINE', rect: { x: 22, y: 9, w: 20, h: 7 }, status: 'known', kind: 'spine' },
  { id: 'maintenance', code: 'LT-4', label: 'MAINT LATTICE', rect: { x: 1, y: 13, w: 3, h: 17 }, status: 'unknown', kind: 'lattice' },
  { id: 'collapse_ring', code: 'CR-3', label: 'COLLAPSE RING', rect: { x: 5, y: 16, w: 13, h: 12 }, status: 'known', kind: 'ring' },
  { id: 'coolant_trench', code: 'CT-6', label: 'COOLANT TRENCH', rect: { x: 20, y: 18, w: 11, h: 5 }, status: 'unknown', kind: 'trench' },
  { id: 'freight_shaft', code: 'FS-7', label: 'FREIGHT SHAFT', rect: { x: 19, y: 24, w: 10, h: 6 }, status: 'known', kind: 'shaft' },
  { id: 'void_a', code: '----', label: 'VOID', rect: { x: 30, y: 18, w: 4, h: 12 }, status: 'unknown', kind: 'void' },
  { id: 'pump_works', code: 'PW-5', label: 'PUMP WORKS', rect: { x: 35, y: 21, w: 10, h: 9 }, status: 'known', kind: 'works' },
  { id: 'void_b', code: '----', label: 'VOID', rect: { x: 43, y: 9, w: 4, h: 10 }, status: 'unknown', kind: 'void' },
];

export const CORRIDORS = [
  { id: 'spine_main', points: [[22, 12], [14, 12], [14, 18]], status: 'open' },
  { id: 'spine_east', points: [[42, 12], [44, 12], [44, 20], [40, 20], [40, 21]], status: 'open' },
  { id: 'ring_link', points: [[11, 16], [11, 14], [16, 14], [16, 15]], status: 'collapsed' },
  { id: 'spire_stem', points: [[22, 9], [22, 6]], status: 'open' },
  { id: 'dock_stem', points: [[32, 9], [32, 6]], status: 'open' },
  { id: 'reactor_run', points: [[42, 11], [42, 8], [43, 8]], status: 'collapsed' },
  { id: 'freight_main', points: [[27, 16], [27, 18], [27, 24]], status: 'open' },
  { id: 'trench_cut', points: [[20, 20], [17, 20], [17, 24], [19, 26]], status: 'open' },
  { id: 'pump_feed', points: [[29, 27], [35, 27]], status: 'collapsed' },
  { id: 'archive_gate', points: [[6, 11], [6, 16]], status: 'collapsed' },
  { id: 'lattice_rail', points: [[3, 14], [3, 28], [5, 28]], status: 'open' },
];

// Small structural marks for texture. k: pylon | vent | node
export const DETAILS = [
  { k: 'pylon', x: 14, y: 10 }, { k: 'pylon', x: 18, y: 10 }, { k: 'pylon', x: 14, y: 13 }, { k: 'pylon', x: 18, y: 13 },
  { k: 'pylon', x: 25, y: 11 }, { k: 'pylon', x: 29, y: 11 }, { k: 'pylon', x: 33, y: 11 }, { k: 'pylon', x: 37, y: 11 },
  { k: 'pylon', x: 25, y: 14 }, { k: 'pylon', x: 29, y: 14 }, { k: 'pylon', x: 33, y: 14 }, { k: 'pylon', x: 37, y: 14 },
  { k: 'vent', x: 8, y: 19 }, { k: 'vent', x: 15, y: 19 }, { k: 'vent', x: 8, y: 25 }, { k: 'vent', x: 15, y: 25 },
  { k: 'vent', x: 12, y: 22 }, { k: 'vent', x: 22, y: 27 }, { k: 'vent', x: 26, y: 27 },
  { k: 'vent', x: 38, y: 24 }, { k: 'vent', x: 42, y: 24 }, { k: 'vent', x: 38, y: 28 }, { k: 'vent', x: 42, y: 28 },
  { k: 'node', x: 6, y: 5 }, { k: 'node', x: 9, y: 8 }, { k: 'node', x: 20, y: 3 }, { k: 'node', x: 25, y: 5 },
  { k: 'node', x: 30, y: 3 }, { k: 'node', x: 35, y: 5 }, { k: 'node', x: 42, y: 5 }, { k: 'node', x: 23, y: 20 },
  { k: 'node', x: 28, y: 20 }, { k: 'node', x: 2, y: 20 }, { k: 'node', x: 2, y: 26 }, { k: 'node', x: 45, y: 14 },
];

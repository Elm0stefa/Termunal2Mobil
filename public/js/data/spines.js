// Physical Spines (enterable megastructure regions). Data only.
// A Spine wraps an existing map SECTOR (data/map.js — geometry unchanged) and adds access points + an interior.
// Physical IDs (MS-1, MS1-GW …) are deliberately separate from Uplink destination IDs (SN-01, SZ-03).
// access[].pos: macro grid point on the sector edge where an existing corridor meets it.
// access[].gate: id of the matching gate inside the interior.
export const SPINES = [
  {
    id: 'market_spine', sectorId: 'market_spine', code: 'MS-1', name: 'Market Spine', interior: 'market_spine',
    desc: 'A long trade concourse. Stalls, lockers and reclaim plants line its bays.',
    access: [
      { id: 'ms1_gw', code: 'MS1-GW', name: 'West Gate',  pos: { x: 22, y: 12 }, gate: 'g_w', status: 'open', corridor: 'spine_main' },
      { id: 'ms1_ge', code: 'MS1-GE', name: 'East Gate',  pos: { x: 42, y: 12 }, gate: 'g_e', status: 'open', corridor: 'spine_east' },
      { id: 'ms1_gn', code: 'MS1-GN', name: 'Dock Lift',  pos: { x: 32, y: 9 },  gate: 'g_n', status: 'open', corridor: 'dock_stem' },
      { id: 'ms1_gs', code: 'MS1-GS', name: 'Freight Lift', pos: { x: 27, y: 16 }, gate: 'g_s', status: 'open', corridor: 'freight_main' },
    ],
  },
];
export const spineById = (id) => SPINES.find((s) => s.id === id) || null;
export const spineBySector = (sectorId) => SPINES.find((s) => s.sectorId === sectorId) || null;
export const ACCESS_POINTS = SPINES.flatMap((s) => s.access.map((a) => ({ ...a, spineId: s.id })));
export const accessById = (id) => ACCESS_POINTS.find((a) => a.id === id) || null;

// Optional display names/codes for existing corridors (geometry stays in data/map.js).
export const CORRIDOR_INFO = {
  spine_main: { code: 'CD-01', name: 'Spine Main' }, spine_east: { code: 'CD-02', name: 'Spine East' },
  ring_link: { code: 'CD-03', name: 'Ring Link' }, spire_stem: { code: 'CD-04', name: 'Spire Stem' },
  dock_stem: { code: 'CD-05', name: 'Dock Stem' }, reactor_run: { code: 'CD-06', name: 'Reactor Run' },
  freight_main: { code: 'CD-07', name: 'Freight Main' }, trench_cut: { code: 'CD-08', name: 'Trench Cut' },
  pump_feed: { code: 'CD-09', name: 'Pump Feed' }, archive_gate: { code: 'CD-10', name: 'Archive Gate' },
  lattice_rail: { code: 'CD-11', name: 'Lattice Rail' },
};

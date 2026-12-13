// Market Spine interior. Local units: the macro sector rect (x22 y9 w20 h7) × scale 4 → 80 × 28.
// Same silhouette, proportions and orientation as on the megastructure map.
// macro = origin + local / scale.
export const MARKET_SPINE = {
  id: 'market_spine', sectorId: 'market_spine', scale: 4, origin: { x: 22, y: 9 }, size: { w: 80, h: 28 },
  // halls: walkable connective space (rect); rooms: bays (rect); labels optional.
  halls: [
    { id: 'concourse', label: 'CONCOURSE', rect: { x: 0, y: 10, w: 80, h: 5 } },
    { id: 'dock_shaft', label: 'DOCK LIFT', rect: { x: 38, y: 0, w: 4, h: 10 } },
    { id: 'freight_shaft', label: 'FREIGHT LIFT', rect: { x: 18, y: 15, w: 4, h: 13 } },
  ],
  rooms: [
    { id: 'bay_n1', label: 'N1', rect: { x: 2, y: 2, w: 12, h: 7 } },
    { id: 'bay_n2', label: 'N2', rect: { x: 16, y: 2, w: 13, h: 7 } },
    { id: 'bay_n3', label: 'N3', rect: { x: 31, y: 2, w: 6, h: 7 } },
    { id: 'bay_n4', label: 'N4', rect: { x: 43, y: 2, w: 17, h: 7 } },
    { id: 'bay_n5', label: 'N5', rect: { x: 62, y: 2, w: 16, h: 7 } },
    { id: 'bay_s1', label: 'S1', rect: { x: 2, y: 16, w: 15, h: 10 } },
    { id: 'bay_s2', label: 'S2', rect: { x: 23, y: 16, w: 17, h: 10 } },
    { id: 'bay_s3', label: 'S3', rect: { x: 42, y: 16, w: 16, h: 10 } },
    { id: 'bay_s4', label: 'S4', rect: { x: 60, y: 16, w: 18, h: 10 } },
  ],
  // doors: short openings from a room into a hall (for drawing + future pathing)
  doors: [
    { room: 'bay_n1', at: { x: 8, y: 9 } }, { room: 'bay_n2', at: { x: 22, y: 9 } }, { room: 'bay_n3', at: { x: 34, y: 9 } },
    { room: 'bay_n4', at: { x: 51, y: 9 } }, { room: 'bay_n5', at: { x: 70, y: 9 } },
    { room: 'bay_s1', at: { x: 9, y: 15 } }, { room: 'bay_s2', at: { x: 31, y: 15 } }, { room: 'bay_s3', at: { x: 50, y: 15 } },
    { room: 'bay_s4', at: { x: 69, y: 15 } },
  ],
  // gates: on the silhouette edge, matching SPINES[].access (macro point = origin + pos/scale).
  gates: [
    { id: 'g_w', access: 'ms1_gw', code: 'MS1-GW', pos: { x: 0, y: 12 } },
    { id: 'g_e', access: 'ms1_ge', code: 'MS1-GE', pos: { x: 80, y: 12 } },
    { id: 'g_n', access: 'ms1_gn', code: 'MS1-GN', pos: { x: 40, y: 0 } },
    { id: 'g_s', access: 'ms1_gs', code: 'MS1-GS', pos: { x: 20, y: 28 } },
  ],
  facilities: [
    { id: 'sh_01', code: 'SH-01', type: 'shop',       name: 'Relay Stall',      room: 'bay_n2', pos: { x: 22, y: 5 },
      desc: 'A trading stall wired into the Shop Network relay.' },
    { id: 'st_01', code: 'ST-01', type: 'storage',    name: 'Locker Bank',      room: 'bay_n4', pos: { x: 51, y: 5 },
      desc: 'Rented lockers. Your stash is kept here.' },
    { id: 'rc_01', code: 'RC-01', type: 'recycling',  name: 'Reclaim Hopper',   room: 'bay_s2', pos: { x: 31, y: 21 },
      desc: 'Feeds scrap back into the market for a few credits.' },
    { id: 'sm_01', code: 'SM-01', type: 'smelter',    name: 'Slag Furnace',     room: 'bay_s3', pos: { x: 50, y: 21 },
      desc: 'A cold furnace. Nobody has lit it in years.' },
    { id: 'sc_01', code: 'SC-01', type: 'scavenging', name: 'Salvage Dispatch', room: 'bay_s4', pos: { x: 69, y: 21 },
      desc: 'Crew board for runs into the Collapse Ring.' },
  ],
  // movement graph (undirected). Instant today; future travel time/energy reads these edges.
  links: [
    ['g_w', 'concourse'], ['g_e', 'concourse'], ['g_n', 'concourse'], ['g_s', 'concourse'],
    ['sh_01', 'concourse'], ['st_01', 'concourse'], ['rc_01', 'concourse'], ['sm_01', 'concourse'], ['sc_01', 'concourse'],
  ],
};

// Megastructure locations (data only). Add a location here + a destination module to extend the Uplink.
// pos: grid cell (map world units, see data/map.js GRID). discovered/accessible are defaults;
// state.world.discovered can reveal more at runtime. destination: id of a registered destination module, or null.
export const LOCATIONS = [
  {
    id: 'scavenge_zone', code: 'SZ-03', name: 'Scavenge Zone', type: 'zone', sector: 'collapse_ring',
    pos: { x: 11, y: 21 }, freq: '118.40', discovered: true, accessible: true, destination: 'scavenge',
    requires: null, services: ['Salvage operations', 'Recovery drones'],
    desc: 'A collapsed industrial ring. Salvage crews strip what the structure has shed.',
  },
  {
    id: 'shop_network', code: 'SN-01', name: 'Shop Network', type: 'network', sector: 'market_spine',
    pos: { x: 30, y: 12 }, freq: '204.75', discovered: true, accessible: true, destination: 'shop',
    requires: null, services: ['Remote listings', 'Client requests', 'Incoming offers'],
    desc: 'A relay node on the Market Spine. Settlements trade through it without ever meeting.',
  },
  {
    id: 'pump_works', code: 'PW-12', name: 'Deep Pump Works', type: 'facility', sector: 'pump_works',
    pos: { x: 40, y: 25 }, freq: '311.10', discovered: true, accessible: false, destination: null,
    requires: { note: 'No uplink route. Relay damaged.' }, services: [],
    desc: 'Heavy machinery still hums below the floor plates. Signal is too weak to hold a link.',
  },
  {
    id: 'signal_spire', code: 'SP-??', name: 'Unidentified Signal', type: 'relay', sector: 'spire',
    pos: { x: 22, y: 4 }, freq: '???.??', discovered: false, accessible: false, destination: null,
    requires: { note: 'Signal not resolved.' }, services: [],
    desc: 'A repeating carrier tone from high in the structure.',
  },
  {
    id: 'sealed_archive', code: 'AR-??', name: 'Sealed Archive', type: 'facility', sector: 'archive',
    pos: { x: 5, y: 7 }, freq: '???.??', discovered: false, accessible: false, destination: null,
    requires: { note: 'Sector sealed.' }, services: [],
    desc: 'Blast doors. Old markings. No response.',
  },
];
export const locationById = (id) => LOCATIONS.find((l) => l.id === id) || null;

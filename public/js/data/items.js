// Item catalogue. rarity: common | uncommon | rare. category: junk | component | gadget | data.
export const ITEMS = [
  { id: 'rebar_hook', name: 'Bent Rebar Hook', category: 'junk', rarity: 'common', base: 4, desc: 'Twisted steel, good for hanging things.' },
  { id: 'neon_frag', name: 'Neon Tube Fragment', category: 'junk', rarity: 'common', base: 6, desc: 'Still glows faintly when shaken.' },
  { id: 'cap_strip', name: 'Burnt Capacitor Strip', category: 'component', rarity: 'common', base: 8, desc: 'Mostly scorched, a few good cells.' },
  { id: 'datachip_cracked', name: 'Cracked Datachip', category: 'data', rarity: 'common', base: 12, desc: 'Half the sectors are readable.' },
  { id: 'copper_coil', name: 'Copper Coil Bundle', category: 'component', rarity: 'common', base: 15, desc: 'Tangled but unbroken windings.' },
  { id: 'battery_cell', name: 'Battery Cell', category: 'component', rarity: 'common', base: 18, desc: 'Holds a respectable charge.' },
  { id: 'comm_handset', name: 'Old Comm Handset', category: 'gadget', rarity: 'uncommon', base: 32, desc: 'Crackles, but it connects.' },
  { id: 'servo_motor', name: 'Servo Motor', category: 'component', rarity: 'uncommon', base: 36, desc: 'Smooth torque, barely used.' },
  { id: 'optic_lens', name: 'Salvaged Optic Lens', category: 'component', rarity: 'uncommon', base: 44, desc: 'Clean glass from a street camera.' },
  { id: 'drone_rotor', name: 'Rusty Drone Rotor', category: 'gadget', rarity: 'uncommon', base: 28, desc: 'Needs a new bearing.' },
  { id: 'memory_beads', name: 'Memory Bead Strand', category: 'data', rarity: 'uncommon', base: 48, desc: 'Someone\'s old photos, maybe.' },
  { id: 'pirate_board', name: 'Pirate Radio Board', category: 'gadget', rarity: 'uncommon', base: 56, desc: 'Tuned to frequencies nobody admits to.' },
  { id: 'chrome_rig', name: 'Chrome Wrist Rig', category: 'gadget', rarity: 'rare', base: 115, desc: 'Polished alloy forearm interface.' },
  { id: 'enc_shard', name: 'Encrypted Shard', category: 'data', rarity: 'rare', base: 150, desc: 'Locked tight. Worth something to somebody.' },
  { id: 'holo_core', name: 'Holo Projector Core', category: 'gadget', rarity: 'rare', base: 180, desc: 'Projects a tiny, flickering skyline.' },
];

const BY_ID = new Map(ITEMS.map((i) => [i.id, i]));
export const itemById = (id) => BY_ID.get(id) || null;
export const itemsByRarity = (rarity) => ITEMS.filter((i) => i.rarity === rarity);

// Player location + movement (DOM-free). Movement is instant today; travelCost() is the single
// extension point for future timed travel / energy costs (both 0 now — do not add costs here yet).
//
// state.player = { area: 'macro' | <spineId>, node: <access id (macro) | gate/facility id (interior)> }
import { accessById, spineById, ACCESS_POINTS } from '../data/spines.js';
import { interiorById, nodeIn, toMacro } from '../data/interiors/index.js';
import { SECTORS } from '../data/map.js';
import { enforceRange } from './uplink.js';
import { record } from './datum.js';

export const DEFAULT_PLAYER = Object.freeze({ area: 'macro', node: 'ms1_gw' });

const sectorStatus = (id) => (SECTORS.find((s) => s.id === id) || {}).status || 'unknown';

// Is a Spine enterable through this access point? -> { ok } | { ok:false, error }
export function canEnter(state, { accessId }) {
  const a = accessById(accessId);
  if (!a) return { ok: false, error: 'Unknown access point.' };
  const spine = spineById(a.spineId);
  if (!spine || !interiorById(spine.interior)) return { ok: false, error: 'No interior survey for this Spine.' };
  if (a.status !== 'open') return { ok: false, error: `${a.code} is sealed.` };
  if (sectorStatus(spine.sectorId) !== 'known') return { ok: false, error: `${spine.code} is not surveyed.` };
  return { ok: true, spine, access: a };
}

// Future: route-based time/energy. Returns the cost of a move; always free for now.
export function travelCost(/* state, from, to */) {
  return { timeMs: 0, energy: 0 };
}

// Where is the player? Includes macro-map coordinates (interior positions map exactly onto the macro map).
export function playerLocation(state) {
  const p = state.player || DEFAULT_PLAYER;
  if (p.area === 'macro') {
    const a = accessById(p.node) || accessById(DEFAULT_PLAYER.node);
    return { area: 'macro', node: a.id, code: a.code, label: `${a.code} ${a.name}`, macro: { ...a.pos }, spineId: null };
  }
  const spine = spineById(p.area);
  const interior = spine && interiorById(spine.interior);
  const n = interior && nodeIn(interior, p.node);
  if (!n) return playerLocation({ player: DEFAULT_PLAYER });
  return {
    area: spine.id, node: n.id, code: n.code, label: `${n.code} ${n.name || accessById(n.access)?.name || 'Gate'}`,
    local: { ...n.pos }, macro: toMacro(interior, n.pos), spineId: spine.id, spineCode: spine.code,
  };
}

// --- actions (mutate only on success) ---
export function enterSpine(state, { accessId }) {
  const chk = canEnter(state, { accessId });
  if (!chk.ok) return chk;
  const interior = interiorById(chk.spine.interior);
  const gate = interior.gates.find((g) => g.access === accessId);
  state.player = { area: chk.spine.id, node: gate.id };
  record(state, { kind: 'access.enter', subject: `access:${accessId}`, data: { spine: chk.spine.id } });
  return { ok: true, spineId: chk.spine.id, node: gate.id, cost: travelCost(state), linkLost: enforceRange(state) };
}

export function exitSpine(state, { gateId } = {}) {
  const p = state.player;
  if (!p || p.area === 'macro') return { ok: false, error: 'Not inside a Spine.' };
  const interior = interiorById(spineById(p.area)?.interior);
  const gid = gateId || (interior.gates.find((g) => g.id === p.node) || interior.gates[0]).id;
  const gate = interior.gates.find((g) => g.id === gid);
  if (!gate) return { ok: false, error: 'Unknown gate.' };
  record(state, { kind: 'access.exit', subject: `access:${gate.access}`, data: { spine: p.area } });
  state.player = { area: 'macro', node: gate.access };
  return { ok: true, node: gate.access, cost: travelCost(state), linkLost: enforceRange(state) };
}

// Move within the current area: macro -> another open access point; interior -> any gate/facility/terminal.
// Every move re-checks terminal range: walking away from the linked Neural Terminal drops the Uplink.
export function moveTo(state, { node }) {
  const p = state.player || { ...DEFAULT_PLAYER };
  if (p.area === 'macro') {
    const a = accessById(node);
    if (!a || a.status !== 'open') return { ok: false, error: 'Unknown or sealed access point.' };
    state.player = { area: 'macro', node };
    return { ok: true, cost: travelCost(state), linkLost: enforceRange(state) };
  }
  const interior = interiorById(spineById(p.area)?.interior);
  if (!interior || !nodeIn(interior, node)) return { ok: false, error: 'Unknown location.' };
  state.player = { area: p.area, node };
  return { ok: true, cost: travelCost(state), linkLost: enforceRange(state) };
}

export const openAccessPoints = () => ACCESS_POINTS.filter((a) => a.status === 'open');

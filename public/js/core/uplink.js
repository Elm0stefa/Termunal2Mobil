// Uplink: fictional remote-connection system (DOM-free). Connection = which destination the player can operate.
// Simulation systems run regardless of connection (no balance change); the connection gates interaction only.
import { LOCATIONS, locationById } from '../data/locations.js';
import { pushLog } from './log.js';

export function isDiscovered(state, id) {
  const l = locationById(id);
  return !!l && (l.discovered || (state.world?.discovered || []).includes(id));
}

// 'connected' | 'available' | 'locked' | 'unknown'
export function locationStatus(state, id) {
  const l = locationById(id);
  if (!l || !isDiscovered(state, id)) return 'unknown';
  if (state.uplink?.active === id) return 'connected';
  if (!l.accessible || !l.destination) return 'locked';
  return 'available';
}

export const listNetworks = (state) =>
  LOCATIONS.filter((l) => isDiscovered(state, l.id)).map((l) => ({ ...l, status: locationStatus(state, l.id) }));

export const activeLocation = (state) => (state.uplink?.active ? locationById(state.uplink.active) : null);

export function connect(state, { id }) {
  const l = locationById(id);
  const st = locationStatus(state, id);
  if (st === 'unknown') return { ok: false, error: 'No such signal.' };
  if (st === 'locked') return { ok: false, error: l.requires?.note || 'No uplink route.' };
  if (st === 'connected') return { ok: true, already: true };
  state.uplink.active = id;
  state.uplink.lastId = id;
  state.uplink.connections += 1;
  pushLog(state, 'info', `Uplink established: ${l.code} ${l.name}`);
  return { ok: true };
}

export function disconnect(state) {
  const l = activeLocation(state);
  if (!l) return { ok: false, error: 'No active uplink.' };
  state.uplink.active = null;
  pushLog(state, 'info', `Uplink closed: ${l.code} ${l.name}`);
  return { ok: true };
}

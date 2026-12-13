// Uplink: fictional remote-connection system (DOM-free). Connection = which destination the player can operate.
// Simulation systems run regardless of connection (no balance change); the connection gates interaction only.
import { LOCATIONS, locationById } from '../data/locations.js';
import { pushLog } from './log.js';
import { terminalById, channelOf } from '../data/terminals.js';
import { inRange, routeTo } from './terminals.js';
import { record } from './datum.js';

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

// A link = (physical Neural Terminal, channel). state.uplink.active keeps the network location id
// (null for a local facility channel) so M1.1 code paths keep working.
// connect(state, { terminalId, channelId })  explicit terminal channel
// connect(state, { id })                      network location; routed through an in-range terminal
export function connect(state, { id, terminalId, channelId } = {}) {
  let t, c;
  if (terminalId) {
    t = terminalById(terminalId);
    if (!t) return { ok: false, error: 'Unknown terminal.' };
    c = channelId ? channelOf(t, channelId) : t.channels[0];
    if (!c) return { ok: false, error: 'No such channel.' };
    if (!inRange(state, t.id)) return { ok: false, error: `${t.code} out of range.` };
  } else {
    const st = locationStatus(state, id);
    if (st === 'unknown') return { ok: false, error: 'No such signal.' };
    if (st === 'locked') return { ok: false, error: locationById(id).requires?.note || 'No uplink route.' };
    const r = routeTo(state, id);
    if (!r) return { ok: false, error: 'No Neural Terminal in range.' };
    t = r.terminal; c = r.channel;
  }
  const u = state.uplink;
  if (u.terminal === t.id && u.channel === c.id) return { ok: true, already: true };
  if (c.location) {
    const st = locationStatus(state, c.location);
    if (st === 'unknown' || st === 'locked') return { ok: false, error: 'No uplink route.' };
  }
  u.terminal = t.id; u.channel = c.id; u.active = c.location || null;
  if (c.location) u.lastId = c.location;
  u.connections += 1;
  pushLog(state, 'info', `Uplink established: ${t.code} ${t.name} > ${c.code} ${c.label}`);
  record(state, { kind: 'uplink.link', subject: `terminal:${t.id}`, data: { channel: c.id, location: c.location || null } });
  return { ok: true, terminal: t.id, channel: c.id };
}

// Current link -> { terminal, channel, location } | null
export function linkInfo(state) {
  const u = state.uplink;
  const t = u && terminalById(u.terminal);
  const c = t && channelOf(t, u.channel);
  return t && c ? { terminal: t, channel: c, location: c.location ? locationById(c.location) : null } : null;
}

export function disconnect(state) {
  const u = state.uplink;
  if (!u || (!u.active && !u.terminal)) return { ok: false, error: 'No active uplink.' };
  const li = linkInfo(state);
  if (u.terminal) record(state, { kind: 'uplink.cut', subject: `terminal:${u.terminal}`, data: { channel: u.channel, cause: 'manual' } });
  u.active = null; u.terminal = null; u.channel = null;
  pushLog(state, 'info', `Uplink closed${li ? `: ${li.terminal.code} ${li.channel.code}` : ''}`);
  return { ok: true };
}

// Drop the link when the player is no longer near its terminal (called after every movement).
export function enforceRange(state) {
  const u = state.uplink;
  if (!u || (!u.terminal && !u.active)) return false;
  if (u.terminal && inRange(state, u.terminal)) return false;
  if (u.terminal) record(state, { kind: 'uplink.cut', subject: `terminal:${u.terminal}`, data: { channel: u.channel, cause: 'range' }, contributes: false });
  u.active = null; u.terminal = null; u.channel = null;
  pushLog(state, 'info', 'Uplink lost: out of terminal range.');
  return true;
}

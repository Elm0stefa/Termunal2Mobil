// Neural Terminal proximity (DOM-free). Reusable for any area with an interior.
import { terminalById, terminalsIn } from '../data/terminals.js';
import { interiorById } from '../data/interiors/index.js';
import { spineById } from '../data/spines.js';

// Room of an interior node (facility/terminal have one; gates/halls do not).
function roomOf(area, nodeId) {
  const t = terminalById(nodeId);
  if (t && t.area === area) return t.room;
  const interior = interiorById(spineById(area)?.interior || area);
  const f = interior && interior.facilities.find((x) => x.id === nodeId);
  return (f && f.room) || null;
}

export function inRange(state, terminalId) {
  const t = terminalById(terminalId);
  const p = state.player;
  if (!t || !p || p.area !== t.area) return false;
  if (p.node === t.id) return true;
  const r = roomOf(p.area, p.node);
  return !!r && r === t.room;
}

// Terminals the player can link through right now.
export const terminalsInRange = (state) => (state.player ? terminalsIn(state.player.area).filter((t) => inRange(state, t.id)) : []);

// 'linked' | 'in_range' | 'out_of_range' | 'unknown'
export function terminalStatus(state, terminalId) {
  if (!terminalById(terminalId)) return 'unknown';
  if (state.uplink?.terminal === terminalId) return 'linked';
  return inRange(state, terminalId) ? 'in_range' : 'out_of_range';
}

// First in-range terminal offering a channel to a network location (used by RADIO's CONNECT).
export function routeTo(state, locationId) {
  for (const t of terminalsInRange(state)) {
    const c = t.channels.find((x) => x.location === locationId);
    if (c) return { terminal: t, channel: c };
  }
  return null;
}

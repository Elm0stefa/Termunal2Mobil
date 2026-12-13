import { itemById } from '../data/items.js';
import { BALANCE } from '../data/balance.js';
import { pushLog } from './log.js';

export const used = (state) => state.inventory.stacks.reduce((n, s) => n + s.qty, 0);
export const free = (state) => Math.max(0, state.inventory.capacity - used(state));
export const qtyOf = (state, itemId) => { const s = state.inventory.stacks.find((x) => x.itemId === itemId); return s ? s.qty : 0; };

// Codex: records first sighting + total found. Defensive if the codex is missing.
export function noteCodex(state, itemId, qty) {
  if (!state.codex) state.codex = { items: {} };
  const e = state.codex.items[itemId];
  if (e) e.found += qty; else state.codex.items[itemId] = { firstSeenMs: state.time.playTimeMs, found: qty };
}

// Adds up to qty (limited by free space). Returns number actually added.
export function addItem(state, itemId, qty = 1) {
  const n = Math.max(0, Math.min(qty, free(state)));
  if (n === 0) return 0;
  const st = state.inventory.stacks.find((x) => x.itemId === itemId);
  if (st) st.qty += n; else state.inventory.stacks.push({ itemId, qty: n });
  noteCodex(state, itemId, n);
  return n;
}

// Removes exactly qty or nothing. Returns true on success.
export function removeItem(state, itemId, qty = 1) {
  const i = state.inventory.stacks.findIndex((x) => x.itemId === itemId);
  if (i < 0 || qty < 1 || state.inventory.stacks[i].qty < qty) return false;
  state.inventory.stacks[i].qty -= qty;
  if (state.inventory.stacks[i].qty === 0) state.inventory.stacks.splice(i, 1);
  return true;
}

export const scrapValue = (item) => Math.floor(item.base * BALANCE.SCRAP_RATE);

export function scrapItem(state, { itemId, qty = 1 }) {
  const item = itemById(itemId);
  if (!item) return { ok: false, error: 'Unknown item.' };
  if (!Number.isInteger(qty) || qty < 1) return { ok: false, error: 'Pick a quantity.' };
  if (qtyOf(state, itemId) < qty) return { ok: false, error: 'Not enough in the stash.' };
  removeItem(state, itemId, qty);
  const gain = scrapValue(item) * qty;
  state.economy.credits += gain;
  state.economy.lifetimeEarned += gain;
  pushLog(state, 'info', `Scrapped ${qty}x ${item.name} for ¤${gain}`);
  return { ok: true, gain };
}

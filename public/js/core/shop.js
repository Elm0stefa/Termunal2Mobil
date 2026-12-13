import { itemById } from '../data/items.js';
import { BALANCE } from '../data/balance.js';
import { qtyOf, removeItem, addItem, free } from './inventory.js';
import { pushLog } from './log.js';
import { record, recordModification } from './datum.js';

const validPrice = (p) => Number.isInteger(p) && p >= 1 && p <= BALANCE.PRICE_MAX;
const slotOk = (state, slot) => Number.isInteger(slot) && slot >= 0 && slot < state.shop.shelves.length;

export function stockShelf(state, { slot, itemId, qty, price }) {
  if (!slotOk(state, slot)) return { ok: false, error: 'No such shelf.' };
  if (!itemById(itemId)) return { ok: false, error: 'Unknown item.' };
  if (!Number.isInteger(qty) || qty < 1) return { ok: false, error: 'Pick a quantity.' };
  if (!validPrice(price)) return { ok: false, error: `Price must be 1 to ${BALANCE.PRICE_MAX}.` };
  const cur = state.shop.shelves[slot];
  if (cur && cur.itemId !== itemId) return { ok: false, error: 'That shelf holds a different item.' };
  if (qtyOf(state, itemId) < qty) return { ok: false, error: 'Not enough in the stash.' };
  removeItem(state, itemId, qty);
  if (cur) { cur.qty += qty; cur.price = price; } else state.shop.shelves[slot] = { itemId, qty, price };
  return { ok: true };
}

export function setPrice(state, { slot, price }) {
  if (!slotOk(state, slot) || !state.shop.shelves[slot]) return { ok: false, error: 'That shelf is empty.' };
  if (!validPrice(price)) return { ok: false, error: `Price must be 1 to ${BALANCE.PRICE_MAX}.` };
  state.shop.shelves[slot].price = price;
  return { ok: true };
}

export function unstock(state, { slot }) {
  if (!slotOk(state, slot) || !state.shop.shelves[slot]) return { ok: false, error: 'That shelf is empty.' };
  const sh = state.shop.shelves[slot];
  if (free(state) < sh.qty) return { ok: false, error: 'Not enough stash space to take it back.' };
  addItem(state, sh.itemId, sh.qty);
  state.shop.shelves[slot] = null;
  return { ok: true };
}

export function upgradeInfo(state, kind) {
  const cfg = kind === 'shelf' ? BALANCE.SHELF_UPGRADE : BALANCE.STASH_UPGRADE;
  const n = state.upgrades[kind];
  return { n, max: cfg.max, maxed: n >= cfg.max, cost: cfg.base * 2 ** n };
}
export const upgradeCost = (state, kind) => upgradeInfo(state, kind).cost;

export function buyUpgrade(state, { kind }) {
  if (kind !== 'shelf' && kind !== 'stash') return { ok: false, error: 'Unknown upgrade.' };
  const info = upgradeInfo(state, kind);
  if (info.maxed) return { ok: false, error: 'Already at maximum.' };
  if (state.economy.credits < info.cost) return { ok: false, error: 'Not enough credits.' };
  state.economy.credits -= info.cost;
  state.economy.lifetimeSpent += info.cost;
  state.upgrades[kind] += 1;
  const before = kind === 'shelf' ? state.shop.shelves.length : state.inventory.capacity;
  if (kind === 'shelf') { state.shop.shelves.push(null); pushLog(state, 'upgrade', `New shelf slot built (${state.shop.shelves.length} total)`); }
  else { state.inventory.capacity += BALANCE.STASH_UPGRADE.add; pushLog(state, 'upgrade', `Stash expanded to ${state.inventory.capacity}`); }
  recordModification(state, { subject: kind === 'shelf' ? 'facility:sh_01' : 'facility:st_01', field: kind === 'shelf' ? 'slots' : 'capacity', from: before, to: kind === 'shelf' ? state.shop.shelves.length : state.inventory.capacity, cause: 'upgrade' });
  return { ok: true };
}

export function acceptOffer(state, { id }) {
  const i = state.customers.offers.findIndex((o) => o.id === id);
  if (i < 0) return { ok: false, error: 'That offer is gone.' };
  const o = state.customers.offers[i];
  const item = itemById(o.itemId);
  if (state.economy.credits < o.price) return { ok: false, error: 'Not enough credits.' };
  if (free(state) < o.qty) return { ok: false, error: 'Stash is full.' };
  state.economy.credits -= o.price;
  state.economy.lifetimeSpent += o.price;
  addItem(state, o.itemId, o.qty);
  state.customers.offers.splice(i, 1);
  state.stats.offersAccepted += 1;
  record(state, { kind: 'shop.purchase', subject: 'location:shop_network', data: { itemId: o.itemId, qty: o.qty, price: o.price } });
  pushLog(state, 'offer', `Bought ${o.qty}x ${item.name} for ¤${o.price}`);
  return { ok: true };
}

export function declineOffer(state, { id }) {
  const i = state.customers.offers.findIndex((o) => o.id === id);
  if (i < 0) return { ok: false, error: 'That offer is gone.' };
  state.customers.offers.splice(i, 1);
  return { ok: true };
}

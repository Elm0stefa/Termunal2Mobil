import { ARCHETYPES } from '../data/customers.js';
import { ITEMS, itemById } from '../data/items.js';
import { BALANCE } from '../data/balance.js';
import { pushLog } from './log.js';
import { record } from './datum.js';

export function arrivalInterval(rep, rng) {
  const base = BALANCE.ARRIVAL_BASE_MS * (1.3 - rep / 125);
  const j = rng.float(BALANCE.ARRIVAL_JITTER[0], BALANCE.ARRIVAL_JITTER[1]);
  return Math.max(BALANCE.ARRIVAL_MIN_MS, base * j);
}

export function willingness(item, arch, rng) {
  const cat = arch.affinity[item.category] ?? 1;
  const rar = arch.rarityAffinity[item.rarity] ?? 1;
  return item.base * arch.tolerance * cat * rar * rng.float(BALANCE.WILLING_JITTER[0], BALANCE.WILLING_JITTER[1]);
}

// One buyer visit. Mutates state; returns a short result for tests.
export function buyerVisit(state, arch, rng) {
  const shop = state.shop;
  const stocked = shop.shelves.map((sh, slot) => (sh ? { sh, slot } : null)).filter(Boolean);
  if (stocked.length === 0) {
    state.stats.customersLost += 1;
    pushLog(state, 'lost', `CLIENT ${arch.name} dropped — no listings`);
    return { sold: false, reason: 'empty' };
  }
  const cands = [];
  for (const { sh, slot } of stocked) {
    const w = willingness(itemById(sh.itemId), arch, rng);
    if (sh.price <= w) cands.push({ sh, slot, surplus: w - sh.price });
  }
  if (cands.length === 0) {
    state.stats.customersLost += 1;
    shop.reputation = Math.max(0, shop.reputation - 1);
    pushLog(state, 'lost', `CLIENT ${arch.name} dropped — prices too high`);
    return { sold: false, reason: 'price' };
  }
  const best = Math.max(...cands.map((c) => c.surplus));
  const top = cands.filter((c) => c.surplus === best);
  const pick = top.length > 1 ? rng.pick(top) : top[0];
  const item = itemById(pick.sh.itemId);
  const price = pick.sh.price;
  pick.sh.qty -= 1;
  if (pick.sh.qty <= 0) shop.shelves[pick.slot] = null;
  state.economy.credits += price;
  state.economy.lifetimeEarned += price;
  state.stats.itemsSold += 1;
  state.stats.customersServed += 1;
  shop.reputation = Math.min(BALANCE.REP_MAX, shop.reputation + 1);
  record(state, { kind: 'shop.sale', subject: 'location:shop_network', data: { itemId: item.id, price } });
  pushLog(state, 'sale', `CLIENT ${arch.name} bought ${item.name} ¤${price}`);
  return { sold: true, slot: pick.slot, price };
}

export function sellerVisit(state, rng) {
  const item = rng.weighted(ITEMS, (i) => BALANCE.OFFER_RARITY_WEIGHTS[i.rarity] || 0);
  const price = Math.max(1, Math.round(item.base * rng.float(BALANCE.OFFER_PRICE[0], BALANCE.OFFER_PRICE[1])));
  const c = state.customers;
  c.offers.push({ id: c.nextOfferId++, itemId: item.id, qty: 1, price, expiresMs: state.time.playTimeMs + BALANCE.OFFER_TTL_MS });
  pushLog(state, 'offer', `INCOMING OFFER: ${item.name} ¤${price}`);
}

export function stepCustomers(state, dtMs, { rng }) {
  const c = state.customers;
  const now = state.time.playTimeMs;
  for (let i = c.offers.length - 1; i >= 0; i--) {
    if (c.offers[i].expiresMs <= now) {
      pushLog(state, 'info', `Offer withdrawn: ${itemById(c.offers[i].itemId).name}`);
      c.offers.splice(i, 1);
    }
  }
  c.nextArrivalMs -= dtMs;
  while (c.nextArrivalMs <= 0) {
    if (c.offers.length < BALANCE.MAX_OFFERS && rng.next() < BALANCE.SELLER_CHANCE) sellerVisit(state, rng);
    else buyerVisit(state, rng.weighted(ARCHETYPES, (a) => a.weight), rng);
    c.nextArrivalMs += arrivalInterval(state.shop.reputation, rng);
  }
}

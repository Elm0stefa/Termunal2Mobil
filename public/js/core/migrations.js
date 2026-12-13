import { BALANCE } from '../data/balance.js';
import { DEFAULT_PLAYER } from './movement.js';
import { ensureDatum, record } from './datum.js';

// Pure state migrations, { fromSchema: state => nextState }.
export function v1ToV2(old) {
  return {
    meta: old.meta,
    time: old.time,
    economy: { credits: old.economy.credits, lifetimeEarned: 0, lifetimeSpent: 0 },
    inventory: { capacity: BALANCE.START_CAPACITY, stacks: [] },
    shop: { reputation: BALANCE.START_REP, shelves: Array.from({ length: BALANCE.START_SLOTS }, () => null) },
    scavenge: { active: null },
    customers: { nextArrivalMs: BALANCE.START_ARRIVAL_MS, offers: [], nextOfferId: 1 },
    upgrades: { shelf: 0, stash: 0 },
    stats: { itemsSold: 0, customersServed: 0, customersLost: 0, itemsScavenged: 0, runsCompleted: 0, offersAccepted: 0 },
    rng: { s: (Date.parse(old.meta && old.meta.createdAt) >>> 0) || 1 },
    log: [],
  };
}

// 2 -> 3: add uplink/world/codex. Existing values are never touched; codex is seeded from stash + listings.
export function v2ToV3(old) {
  const now = (old.time && old.time.playTimeMs) || 0;
  const items = {};
  const seen = (itemId, qty) => {
    if (!itemId || !(qty > 0)) return;
    if (items[itemId]) items[itemId].found += qty; else items[itemId] = { firstSeenMs: now, found: qty };
  };
  for (const st of (old.inventory && old.inventory.stacks) || []) seen(st.itemId, st.qty);
  for (const sh of (old.shop && old.shop.shelves) || []) if (sh) seen(sh.itemId, sh.qty);
  return {
    ...old,
    uplink: old.uplink || { active: null, lastId: null, connections: 0 },
    world: old.world || { discovered: [] },
    codex: old.codex || { items },
  };
}
// 3 -> 4: physical player location (Mod0004). Everything else untouched.
export function v3ToV4(old) {
  return { ...old, player: old.player || { ...DEFAULT_PLAYER } };
}
// 4 -> 5: physical Uplink (Mod0005). A link now needs an in-range Neural Terminal, so any stored link is
// closed; lastId/connections and everything else are kept.
export function v4ToV5(old) {
  const u = old.uplink || { active: null, lastId: null, connections: 0 };
  return { ...old, uplink: { ...u, active: null, terminal: null, channel: null } };
}
// 5 -> 6: DATUM foundation (Mod0006). Adds the record plus a genesis event; everything else untouched.
export function v5ToV6(old) {
  const s = { ...old };
  if (!s.datum) {
    ensureDatum(s);
    record(s, { kind: 'datum.genesis', subject: `actor:${s.datum.actor}` });
  } else ensureDatum(s);
  return s;
}
export const migrations = { 1: v1ToV2, 2: v2ToV3, 3: v3ToV4, 4: v4ToV5, 5: v5ToV6 };

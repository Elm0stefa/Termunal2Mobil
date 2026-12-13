import { BALANCE } from '../data/balance.js';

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
export const migrations = { 1: v1ToV2 };

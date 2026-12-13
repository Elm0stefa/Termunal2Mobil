// Headless balance check: simulates 10 minutes with a simple bot. Usage: node scripts/balance.mjs [seed] [runs]
import { createInitialState } from '../public/js/core/state.js';
import { createRng } from '../public/js/core/rng.js';
import { simulate } from '../public/js/core/sim.js';
import { startRun } from '../public/js/core/scavenge.js';
import { stockShelf, acceptOffer, buyUpgrade, upgradeInfo } from '../public/js/core/shop.js';
import { free } from '../public/js/core/inventory.js';
import { RUNS } from '../public/js/data/scavenge.js';
import { itemById } from '../public/js/data/items.js';

const TICK = 100;
const MARKS = [2, 5, 10];
const BOT_EVERY_MS = 6000;

function bot(state, rng) {
  // upgrades, funded by earnings (not the starting capital)
  for (const kind of ['shelf', 'stash']) {
    const info = upgradeInfo(state, kind);
    if (!info.maxed && state.economy.credits >= info.cost + 100 && state.economy.lifetimeEarned >= info.cost) {
      if (buyUpgrade(state, { kind }).ok) return kind;
    }
  }
  // accept profitable offers
  for (const o of [...state.customers.offers]) {
    if (o.price <= itemById(o.itemId).base * 0.7 && free(state) > 2) acceptOffer(state, { id: o.id });
  }
  // stock free slots at 1.1x base, most valuable first
  state.shop.shelves.forEach((sh, slot) => {
    if (sh) return;
    const best = [...state.inventory.stacks].sort((a, b) => itemById(b.itemId).base - itemById(a.itemId).base)[0];
    if (best) stockShelf(state, { slot, itemId: best.itemId, qty: best.qty, price: Math.max(1, Math.round(itemById(best.itemId).base * 1.1)) });
  });
  // best affordable scavenge (keep a small reserve)
  if (!state.scavenge.active) {
    for (const run of [...RUNS].reverse()) {
      if (state.economy.credits >= run.fee + 100 && startRun(state, { runId: run.id }).ok) break;
    }
  }
  return null;
}

function runOnce(seed) {
  const state = createInitialState({ now: seed });
  const rng = createRng(state.rng);
  const rows = [];
  let firstUpgrade = null;
  const total = 10 * 60 * 1000;
  for (let t = 0; t < total; t += TICK) {
    const up = t % BOT_EVERY_MS === 0 ? bot(state, rng) : null; // a human reacts every few seconds
    if (up && firstUpgrade === null) firstUpgrade = t / 60000;
    simulate(state, TICK, { rng });
    const min = (t + TICK) / 60000;
    if (MARKS.includes(min)) rows.push({ min, credits: state.economy.credits, rep: state.shop.reputation, sold: state.stats.itemsSold, lost: state.stats.customersLost, earned: state.economy.lifetimeEarned, shelves: state.shop.shelves.length, cap: state.inventory.capacity, ups: state.upgrades.shelf + state.upgrades.stash });
  }
  return { rows, firstUpgrade };
}

const seed0 = Number(process.argv[2] || 1234567);
const n = Number(process.argv[3] || 5);
const KEYS = ['credits', 'rep', 'sold', 'lost', 'earned', 'ups'];
const agg = MARKS.map(() => ({ credits: 0, rep: 0, sold: 0, lost: 0, earned: 0, ups: 0 }));
let fu = [];
for (let i = 0; i < n; i++) {
  const r = runOnce(seed0 + i * 7919);
  r.rows.forEach((row, k) => { for (const key of KEYS) agg[k][key] += row[key] / n; });
  fu.push(r.firstUpgrade);
  if (i === 0) for (const row of r.rows) console.log(`seed ${seed0}: ${row.min} min  credits=${Math.round(row.credits)} rep=${row.rep} sold=${row.sold} lost=${row.lost} shelves=${row.shelves} cap=${row.cap}`);
}
console.log(`\nAverage of ${n} seeds:`);
MARKS.forEach((m, k) => console.log(`  ${String(m).padStart(2)} min: credits=${Math.round(agg[k].credits)} rep=${agg[k].rep.toFixed(1)} sold=${agg[k].sold.toFixed(1)} lost=${agg[k].lost.toFixed(1)} earned=${Math.round(agg[k].earned)} upgrades=${agg[k].ups.toFixed(1)}`));
console.log(`  first upgrade (min): ${fu.map((x) => (x === null ? 'never' : x.toFixed(1))).join(', ')}`);

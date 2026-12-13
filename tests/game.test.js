import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createRng } from '../public/js/core/rng.js';
import { createInitialState } from '../public/js/core/state.js';
import { addItem, removeItem, used, free, scrapItem } from '../public/js/core/inventory.js';
import { stockShelf, setPrice, unstock, buyUpgrade, upgradeCost, acceptOffer, declineOffer } from '../public/js/core/shop.js';
import { buyerVisit, stepCustomers, arrivalInterval } from '../public/js/core/customers.js';
import { startRun } from '../public/js/core/scavenge.js';
import { simulate } from '../public/js/core/sim.js';
import { v1ToV2, v2ToV3, migrations } from '../public/js/core/migrations.js';
import { createSaveManager } from '../public/js/core/save.js';
import { ARCHETYPES } from '../public/js/data/customers.js';
import { ITEMS } from '../public/js/data/items.js';
import { RUNS } from '../public/js/data/scavenge.js';
import { memoryStorage } from './helpers.js';

const fresh = (seed = 42) => createInitialState({ now: seed });
const R = (st) => createRng(st.rng);
const arch = (id) => ARCHETYPES.find((a) => a.id === id);

test('data sanity', () => {
  assert.ok(ITEMS.length >= 15);
  assert.equal(new Set(ITEMS.map((i) => i.id)).size, ITEMS.length);
  assert.ok(Math.abs(ARCHETYPES.reduce((n, a) => n + a.weight, 0) - 1) < 1e-9);
  assert.equal(RUNS.length, 3);
});

test('rng is deterministic and state persists in the box', () => {
  const a = createRng({ s: 7 }), b = createRng({ s: 7 });
  const seqA = Array.from({ length: 5 }, () => a.next()), seqB = Array.from({ length: 5 }, () => b.next());
  assert.deepEqual(seqA, seqB);
  assert.ok(seqA.every((x) => x >= 0 && x < 1));
  const box = { s: 7 }; const r = createRng(box); r.next(); r.next();
  const r2 = createRng({ s: 7 }); r2.next(); r2.next();
  assert.equal(box.s, r2.state());
  const resumed = createRng(box);
  assert.equal(resumed.next(), r2.next());
  const ints = Array.from({ length: 200 }, () => a.int(2, 4));
  assert.ok(ints.every((n) => n >= 2 && n <= 4) && new Set(ints).size === 3);
  assert.equal(a.weighted(['x', 'y'], (v) => (v === 'y' ? 1 : 0)), 'y');
});

test('inventory add/remove/capacity/overflow', () => {
  const s = fresh();
  assert.equal(addItem(s, 'rebar_hook', 5), 5);
  assert.equal(addItem(s, 'rebar_hook', 20), 15, 'only free space is used');
  assert.equal(used(s), 20); assert.equal(free(s), 0);
  assert.equal(addItem(s, 'neon_frag', 1), 0);
  assert.equal(s.inventory.stacks.length, 1);
  assert.equal(removeItem(s, 'rebar_hook', 21), false);
  assert.equal(removeItem(s, 'rebar_hook', 20), true);
  assert.equal(s.inventory.stacks.length, 0);
  assert.equal(removeItem(s, 'rebar_hook', 1), false);
});

test('scrap pays floor(base*0.4) and validates', () => {
  const s = fresh(); addItem(s, 'battery_cell', 3); // base 18 -> 7
  const c0 = s.economy.credits;
  assert.deepEqual(scrapItem(s, { itemId: 'battery_cell', qty: 2 }), { ok: true, gain: 14 });
  assert.equal(s.economy.credits, c0 + 14);
  assert.equal(s.economy.lifetimeEarned, 14);
  assert.equal(scrapItem(s, { itemId: 'battery_cell', qty: 5 }).ok, false);
  assert.equal(scrapItem(s, { itemId: 'nope', qty: 1 }).ok, false);
  assert.equal(scrapItem(s, { itemId: 'battery_cell', qty: 0 }).ok, false);
  assert.equal(used(s), 1);
});

test('stock / setPrice / unstock validation', () => {
  const s = fresh(); addItem(s, 'battery_cell', 5); addItem(s, 'servo_motor', 1);
  assert.equal(stockShelf(s, { slot: 9, itemId: 'battery_cell', qty: 1, price: 10 }).ok, false);
  assert.equal(stockShelf(s, { slot: 0, itemId: 'battery_cell', qty: 1, price: 0 }).ok, false);
  assert.equal(stockShelf(s, { slot: 0, itemId: 'battery_cell', qty: 1, price: 1.5 }).ok, false);
  assert.equal(stockShelf(s, { slot: 0, itemId: 'battery_cell', qty: 1, price: 100000 }).ok, false);
  assert.equal(stockShelf(s, { slot: 0, itemId: 'battery_cell', qty: 6, price: 10 }).ok, false);
  assert.equal(used(s), 6, 'failed actions do not mutate');
  assert.equal(stockShelf(s, { slot: 0, itemId: 'battery_cell', qty: 2, price: 20 }).ok, true);
  assert.deepEqual(s.shop.shelves[0], { itemId: 'battery_cell', qty: 2, price: 20 });
  assert.equal(used(s), 4);
  assert.equal(stockShelf(s, { slot: 0, itemId: 'servo_motor', qty: 1, price: 50 }).ok, false, 'different item in slot');
  assert.equal(stockShelf(s, { slot: 0, itemId: 'battery_cell', qty: 1, price: 25 }).ok, true);
  assert.deepEqual(s.shop.shelves[0], { itemId: 'battery_cell', qty: 3, price: 25 });
  assert.equal(setPrice(s, { slot: 0, price: 30 }).ok, true);
  assert.equal(s.shop.shelves[0].price, 30);
  assert.equal(setPrice(s, { slot: 1, price: 30 }).ok, false);
  assert.equal(setPrice(s, { slot: 0, price: -1 }).ok, false);
  // unstock needs space for all
  addItem(s, 'rebar_hook', free(s) - 2);
  assert.equal(unstock(s, { slot: 0 }).ok, false);
  assert.ok(s.shop.shelves[0]);
  removeItem(s, 'rebar_hook', 5);
  assert.equal(unstock(s, { slot: 0 }).ok, true);
  assert.equal(s.shop.shelves[0], null);
  assert.equal(unstock(s, { slot: 0 }).ok, false);
});

test('buyer: sensible price sells, absurd price loses and drops rep, empty shelves no rep change', () => {
  const s = fresh(); const rng = R(s);
  const rep0 = s.shop.reputation;
  assert.equal(buyerVisit(s, arch('drifter'), rng).reason, 'empty');
  assert.equal(s.shop.reputation, rep0);
  assert.equal(s.stats.customersLost, 1);

  s.shop.shelves[0] = { itemId: 'battery_cell', qty: 2, price: 5 }; // far below base 18
  const c0 = s.economy.credits;
  assert.equal(buyerVisit(s, arch('drifter'), rng).sold, true);
  assert.equal(s.economy.credits, c0 + 5);
  assert.equal(s.shop.shelves[0].qty, 1);
  assert.equal(s.stats.itemsSold, 1); assert.equal(s.stats.customersServed, 1);
  assert.equal(s.shop.reputation, rep0 + 1);
  buyerVisit(s, arch('drifter'), rng);
  assert.equal(s.shop.shelves[0], null, 'slot cleared at qty 0');
  assert.equal(s.economy.lifetimeEarned, 10);

  s.shop.shelves[1] = { itemId: 'battery_cell', qty: 1, price: 5000 };
  const rep1 = s.shop.reputation;
  assert.equal(buyerVisit(s, arch('collector'), rng).reason, 'price');
  assert.equal(s.shop.reputation, rep1 - 1);
  assert.equal(s.shop.shelves[1].qty, 1);
  s.shop.reputation = 0;
  buyerVisit(s, arch('collector'), rng);
  assert.equal(s.shop.reputation, 0, 'rep floors at 0');
  s.shop.reputation = 100; s.shop.shelves[1].price = 1;
  buyerVisit(s, arch('collector'), rng);
  assert.equal(s.shop.reputation, 100, 'rep caps at 100');
});

test('buyer picks the best surplus shelf', () => {
  const s = fresh(); const rng = R(s);
  s.shop.shelves[0] = { itemId: 'battery_cell', qty: 1, price: 17 };
  s.shop.shelves[1] = { itemId: 'battery_cell', qty: 1, price: 1 };
  const r = buyerVisit(s, arch('collector'), rng);
  assert.equal(r.slot, 1);
});

test('arrival interval scales with reputation and respects the minimum', () => {
  const mean = (rep) => { const r = createRng({ s: 1 }); let t = 0; for (let i = 0; i < 400; i++) t += arrivalInterval(rep, r); return t / 400; };
  assert.ok(mean(0) > mean(50));
  assert.ok(mean(50) > mean(100));
  const r = createRng({ s: 3 });
  for (let i = 0; i < 200; i++) assert.ok(arrivalInterval(100, r) >= 3000);
});

test('stepCustomers counts down and spawns visitors', () => {
  const s = fresh(); const rng = R(s);
  s.customers.nextArrivalMs = 1000;
  stepCustomers(s, 500, { rng });
  assert.equal(s.customers.nextArrivalMs, 500);
  assert.equal(s.stats.customersLost, 0);
  stepCustomers(s, 600, { rng });
  assert.ok(s.stats.customersLost === 1 || s.customers.offers.length === 1);
  assert.ok(s.customers.nextArrivalMs > 0);
});

function withOffer(s, price = 20) {
  s.customers.offers.push({ id: s.customers.nextOfferId++, itemId: 'servo_motor', qty: 1, price, expiresMs: s.time.playTimeMs + 25000 });
  return s.customers.offers[0].id;
}

test('seller offers: accept / decline / expiry / funds / space', () => {
  const s = fresh();
  let id = withOffer(s);
  const c0 = s.economy.credits;
  assert.equal(acceptOffer(s, { id }).ok, true);
  assert.equal(s.economy.credits, c0 - 20); assert.equal(s.economy.lifetimeSpent, 20);
  assert.equal(used(s), 1); assert.equal(s.stats.offersAccepted, 1);
  assert.equal(acceptOffer(s, { id }).ok, false, 'gone');

  id = withOffer(s);
  assert.equal(declineOffer(s, { id }).ok, true);
  assert.equal(s.customers.offers.length, 0);

  id = withOffer(s, 100); s.economy.credits = 50;
  assert.equal(acceptOffer(s, { id }).ok, false);
  assert.equal(s.customers.offers.length, 1);
  s.economy.credits = 500; addItem(s, 'rebar_hook', free(s));
  assert.equal(acceptOffer(s, { id }).ok, false, 'no space');

  // expiry
  s.time.playTimeMs = s.customers.offers[0].expiresMs;
  s.customers.nextArrivalMs = 1e9;
  stepCustomers(s, 100, { rng: R(s) });
  assert.equal(s.customers.offers.length, 0);
});

test('scavenge: start validation, progress only via simulate, completion loot', () => {
  const s = fresh(7);
  assert.equal(startRun(s, { runId: 'nope' }).ok, false);
  s.economy.credits = 10;
  assert.equal(startRun(s, { runId: 'deep' }).ok, false, 'fee too high');
  s.economy.credits = 500;
  assert.equal(startRun(s, { runId: 'deep' }).ok, true);
  assert.equal(s.economy.credits, 470); assert.equal(s.economy.lifetimeSpent, 30);
  assert.equal(startRun(s, { runId: 'quick' }).ok, false, 'one at a time');
  assert.equal(s.scavenge.active.elapsedMs, 0);
  s.customers.nextArrivalMs = 1e9;
  const fx = [];
  for (let t = 0; t < 19900; t += 100) fx.push(...simulate(s, 100));
  assert.ok(s.scavenge.active && s.scavenge.active.elapsedMs === 19900);
  assert.equal(used(s), 0);
  fx.push(...simulate(s, 100));
  assert.equal(s.scavenge.active, null);
  assert.equal(s.stats.runsCompleted, 1);
  assert.ok(used(s) >= 2 && used(s) <= 3);
  assert.equal(s.stats.itemsScavenged, used(s));
  assert.equal(fx.length, 1); assert.equal(fx[0].type, 'scavenge');
  assert.ok(s.log.some((e) => e.type === 'scavenge'));
});

test('scavenge: refuses on full stash; overflow is discarded and reported', () => {
  const s = fresh(9);
  addItem(s, 'rebar_hook', 20);
  assert.equal(startRun(s, { runId: 'quick' }).ok, false);
  removeItem(s, 'rebar_hook', 1);
  assert.equal(startRun(s, { runId: 'risky' }).ok, true);
  addItem(s, 'rebar_hook', 1); // fill up while the run is active
  s.customers.nextArrivalMs = 1e9;
  let fx = [];
  for (let t = 0; t < 45000; t += 100) fx.push(...simulate(s, 100));
  assert.equal(used(s), 20);
  assert.equal(s.stats.itemsScavenged, 0);
  assert.match(fx[0].text, /lost/);
  assert.equal(fx[0].kind, 'warn');
});

test('simulation is deterministic for a given seed', () => {
  const run = () => {
    const s = fresh(1234); s.shop.shelves[0] = { itemId: 'battery_cell', qty: 50, price: 15 };
    startRun(s, { runId: 'quick' });
    for (let i = 0; i < 3000; i++) simulate(s, 100);
    return JSON.stringify(s);
  };
  assert.equal(run(), run());
});

test('upgrades: cost doubles, max 5, effects', () => {
  const s = fresh(); s.economy.credits = 1e6;
  assert.equal(upgradeCost(s, 'shelf'), 250);
  assert.equal(upgradeCost(s, 'stash'), 200);
  assert.equal(buyUpgrade(s, { kind: 'shelf' }).ok, true);
  assert.equal(s.shop.shelves.length, 4); assert.equal(upgradeCost(s, 'shelf'), 500);
  assert.equal(buyUpgrade(s, { kind: 'stash' }).ok, true);
  assert.equal(s.inventory.capacity, 30); assert.equal(upgradeCost(s, 'stash'), 400);
  for (let i = 0; i < 4; i++) assert.equal(buyUpgrade(s, { kind: 'shelf' }).ok, true);
  assert.equal(s.shop.shelves.length, 8);
  assert.equal(buyUpgrade(s, { kind: 'shelf' }).ok, false, 'max');
  assert.equal(buyUpgrade(s, { kind: 'bogus' }).ok, false);
  const t = fresh(); t.economy.credits = 100;
  assert.equal(buyUpgrade(t, { kind: 'stash' }).ok, false);
  assert.equal(t.economy.credits, 100);
});

const V1 = () => ({ meta: { createdAt: '2026-01-02T03:04:05.000Z', version: '0.1.0' }, time: { ticks: 10, playTimeMs: 1000 }, economy: { credits: 321 }, inventory: { items: [] }, flags: {} });

test('migration v1 -> v2 produces a full v2 state', () => {
  const s = v1ToV2(V1());
  assert.equal(s.economy.credits, 321);
  assert.equal(s.time.playTimeMs, 1000);
  assert.deepEqual(s.inventory, { capacity: 20, stacks: [] });
  assert.equal(s.shop.shelves.length, 3);
  assert.equal(s.rng.s, Date.parse('2026-01-02T03:04:05.000Z') >>> 0);
  assert.deepEqual(Object.keys(s).sort(), Object.keys(fresh()).filter((k) => !['uplink', 'world', 'codex', 'player', 'datum'].includes(k)).sort());
});

test('a real v1 save string imports and loads, then runs', () => {
  const str = JSON.stringify({ format: 't2m-save', schema: 1, gameVersion: '0.1.0', savedAt: '2026-01-02T00:00:00.000Z', state: V1() });
  const m = createSaveManager({ storage: memoryStorage({ 't2m.save': str }), schema: 6, gameVersion: '0.6.0', migrations });
  const loaded = m.load();
  assert.ok(loaded); assert.equal(loaded.economy.credits, 321);
  assert.equal(m.importString(str).shop.reputation, 10);
  for (let i = 0; i < 100; i++) simulate(loaded, 100);
  assert.equal(loaded.time.ticks, 110);
});

test('mid-game v2 save round-trips and the sim continues identically', () => {
  const s = fresh(77); s.shop.shelves[0] = { itemId: 'battery_cell', qty: 9, price: 15 };
  startRun(s, { runId: 'deep' });
  for (let i = 0; i < 400; i++) simulate(s, 100);
  const m = createSaveManager({ storage: memoryStorage(), schema: 6, gameVersion: '0.6.0', migrations });
  m.save(s);
  const back = m.load();
  assert.deepEqual(back, s);
  for (let i = 0; i < 300; i++) { simulate(s, 100); simulate(back, 100); }
  assert.deepEqual(back, s);
  assert.deepEqual(m.importString(m.exportString(s)), s);
});

test('log is capped at 40 entries', () => {
  const s = fresh(); s.customers.nextArrivalMs = 0;
  const rng = R(s);
  for (let i = 0; i < 100; i++) { s.customers.nextArrivalMs = 0; stepCustomers(s, 1, { rng }); }
  assert.ok(s.log.length <= 40);
});

test('SHELL lists every .js/.css file under public/', () => {
  const root = new URL('../public/', import.meta.url).pathname;
  const files = [];
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(js|css)$/.test(f) && f !== 'sw.js') files.push(relative(root, p)); } };
  walk(root);
  const sw = readFileSync(join(root, 'sw.js'), 'utf8');
  const shell = new Set([...sw.slice(sw.indexOf('const SHELL'), sw.indexOf('];')).matchAll(/'([^']+)'/g)].map((m) => m[1]));
  const missing = files.filter((f) => !shell.has(f));
  assert.deepEqual(missing, []);
  for (const f of shell) if (f !== './') assert.ok(statSync(join(root, f)).isFile(), `${f} in SHELL must exist`);
  const cfg = readFileSync(join(root, 'js/config.js'), 'utf8');
  assert.equal(cfg.match(/GAME_VERSION = '([^']+)'/)[1], sw.match(/VERSION = '([^']+)'/)[1], 'GAME_VERSION and sw VERSION match');
});

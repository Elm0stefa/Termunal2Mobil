import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createInitialState } from '../public/js/core/state.js';
import { connect, disconnect, locationStatus, listNetworks, activeLocation, isDiscovered } from '../public/js/core/uplink.js';
import { addItem } from '../public/js/core/inventory.js';
import { v1ToV2, v2ToV3, migrations } from '../public/js/core/migrations.js';
import { createSaveManager } from '../public/js/core/save.js';
import { simulate } from '../public/js/core/sim.js';
import { memoryStorage } from './helpers.js';

const fixture = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');
const mgr = (storage) => createSaveManager({ storage, key: 't2m.save', schema: 5, gameVersion: '0.5.0', migrations });

test('uplink: statuses and network list', () => {
  const s = createInitialState({ now: 1 });
  assert.equal(locationStatus(s, 'shop_network'), 'available');
  assert.equal(locationStatus(s, 'pump_works'), 'locked');
  assert.equal(locationStatus(s, 'signal_spire'), 'unknown');
  assert.equal(locationStatus(s, 'nope'), 'unknown');
  assert.equal(isDiscovered(s, 'signal_spire'), false);
  const ids = listNetworks(s).map((l) => l.id);
  assert.deepEqual(ids, ['scavenge_zone', 'shop_network', 'pump_works']);
  s.world.discovered.push('signal_spire');
  assert.equal(locationStatus(s, 'signal_spire'), 'locked');
});

const at = (s, node, area = 'market_spine') => { s.player = { area, node }; return s; };

test('uplink: connect / switch / disconnect', () => {
  const s = at(createInitialState({ now: 1 }), 'nt_kestrel');
  assert.equal(activeLocation(s), null);
  assert.equal(disconnect(s).ok, false);
  assert.equal(connect(s, { id: 'shop_network' }).ok, true);
  assert.equal(s.uplink.active, 'shop_network'); assert.equal(s.uplink.connections, 1);
  assert.equal(locationStatus(s, 'shop_network'), 'connected');
  assert.equal(connect(s, { id: 'shop_network' }).already, true);
  assert.equal(s.uplink.connections, 1);
  assert.equal(connect(s, { id: 'scavenge_zone' }).error, 'No Neural Terminal in range.');
  at(s, 'nt_magpie');
  assert.equal(connect(s, { id: 'scavenge_zone' }).ok, true);
  assert.equal(s.uplink.active, 'scavenge_zone'); assert.equal(s.uplink.connections, 2);
  assert.equal(activeLocation(s).code, 'SZ-03');
  assert.equal(disconnect(s).ok, true);
  assert.equal(s.uplink.active, null); assert.equal(s.uplink.lastId, 'scavenge_zone');
});

test('uplink: locked and unknown refuse without mutating', () => {
  const s = at(createInitialState({ now: 1 }), 'nt_kestrel');
  const r = connect(s, { id: 'pump_works' });
  assert.equal(r.ok, false); assert.match(r.error, /Relay damaged/);
  assert.equal(connect(s, { id: 'signal_spire' }).ok, false);
  assert.equal(connect(s, { id: 'zzz' }).ok, false);
  assert.deepEqual(s.uplink, { active: null, lastId: null, connections: 0, terminal: null, channel: null });
});

test('uplink does not gate simulation: customers and runs proceed while disconnected', () => {
  const s = createInitialState({ now: 3 });
  s.scavenge.active = { runId: 'quick', elapsedMs: 0, durationMs: 8000 };
  for (let i = 0; i < 120; i++) simulate(s, 100);
  assert.equal(s.scavenge.active, null);
  assert.equal(s.stats.runsCompleted, 1);
  assert.ok(s.stats.customersLost + s.customers.offers.length >= 1);
});

test('codex updates inside addItem and tolerates a missing codex', () => {
  const s = createInitialState({ now: 1 });
  s.time.playTimeMs = 500;
  addItem(s, 'battery_cell', 2);
  s.time.playTimeMs = 900;
  addItem(s, 'battery_cell', 1);
  assert.deepEqual(s.codex.items.battery_cell, { firstSeenMs: 500, found: 3 });
  addItem(s, 'servo_motor', 99); // limited by free space; found counts what was added
  assert.equal(s.codex.items.servo_motor.found, 17);
  s.inventory.capacity = 100; delete s.codex;
  addItem(s, 'rebar_hook', 1);
  assert.equal(s.codex.items.rebar_hook.found, 1);
});

test('migration 2 -> 3 on the committed 0.2.0 fixture keeps everything and seeds the codex', () => {
  const env = JSON.parse(fixture('save-v2-m1.json'));
  assert.equal(env.schema, 2);
  const before = JSON.parse(JSON.stringify(env.state));
  const out = v2ToV3(env.state);
  assert.deepEqual(env.state, before, 'input not mutated');
  for (const k of Object.keys(before)) assert.deepEqual(out[k], before[k], `${k} untouched`);
  assert.deepEqual(out.uplink, { active: null, lastId: null, connections: 0 });
  assert.deepEqual(out.world, { discovered: [] });
  const ids = new Set([...before.inventory.stacks.map((x) => x.itemId), ...before.shop.shelves.filter(Boolean).map((x) => x.itemId)]);
  assert.deepEqual(new Set(Object.keys(out.codex.items)), ids);
  for (const st of before.inventory.stacks) assert.ok(out.codex.items[st.itemId].found >= st.qty);
  assert.equal(out.codex.items[before.inventory.stacks[0].itemId].firstSeenMs, before.time.playTimeMs);
});

test('v2 fixture loads via the save manager, backs up pre-v5, then runs', () => {
  const raw = fixture('save-v2-m1.json');
  const st = memoryStorage({ 't2m.save': raw });
  const m = mgr(st);
  const s = m.load();
  assert.ok(s); assert.ok(s.codex && s.uplink && s.world);
  assert.equal(st.getItem('t2m.save.pre-v5'), raw);
  m.save(s);
  const s2 = m.load();
  assert.equal(st.getItem('t2m.save.pre-v5'), raw, 'backup is not overwritten by later loads');
  assert.deepEqual(s2, s);
  for (let i = 0; i < 300; i++) simulate(s, 100);
  assert.ok(s.time.ticks > 300);
});

test('v1 fixture chains 1 -> 2 -> 3 -> 4 -> 5', () => {
  const raw = fixture('save-v1-m0.json');
  const st = memoryStorage({ 't2m.save': raw });
  const s = mgr(st).load();
  assert.ok(s);
  assert.equal(s.economy.credits, JSON.parse(raw).state.economy.credits);
  assert.deepEqual(s.codex, { items: {} });
  assert.deepEqual(s.uplink, { active: null, lastId: null, connections: 0, terminal: null, channel: null });
  assert.equal(st.getItem('t2m.save.pre-v5'), raw);
  assert.deepEqual(v2ToV3(v1ToV2(JSON.parse(raw).state)).codex, { items: {} });
});

test('no backup written for a current-schema save', () => {
  const st = memoryStorage(); const m = mgr(st);
  m.save(createInitialState());
  m.load();
  assert.equal(st.getItem('t2m.save.pre-v5'), null);
});

test('v3 export/import round-trip', () => {
  const m = mgr(memoryStorage());
  const s = createInitialState({ now: 9 });
  addItem(s, 'enc_shard', 1); connect(s, { id: 'scavenge_zone' });
  assert.deepEqual(m.importString(m.exportString(s)), s);
});

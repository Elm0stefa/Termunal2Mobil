import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createInitialState } from '../public/js/core/state.js';
import {
  createDatum, deriveActorId, ensureDatum, record, recordModification, machineHistory, contributionsOf,
  eventsWhere, infraValue, mergeDatum, exportDatum,
} from '../public/js/core/datum.js';
import { DATUM_MAX_EVENTS, EVENT_KINDS, subjectRef, parseRef } from '../public/js/data/datum.js';
import { connect, disconnect } from '../public/js/core/uplink.js';
import { enterSpine, exitSpine, moveTo } from '../public/js/core/movement.js';
import { startRun, stepScavenge } from '../public/js/core/scavenge.js';
import { buyerVisit } from '../public/js/core/customers.js';
import { ARCHETYPES } from '../public/js/data/customers.js';
import { acceptOffer, buyUpgrade, stockShelf } from '../public/js/core/shop.js';
import { addItem } from '../public/js/core/inventory.js';
import { createRng } from '../public/js/core/rng.js';
import { simulate } from '../public/js/core/sim.js';
import { migrations, v5ToV6 } from '../public/js/core/migrations.js';
import { createSaveManager } from '../public/js/core/save.js';
import { memoryStorage } from './helpers.js';

const fixture = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');
const fresh = () => createInitialState({ now: 1000 });
const mgr = (storage) => createSaveManager({ storage, key: 't2m.save', schema: 6, gameVersion: '0.6.0', migrations });
const atKestrel = (s) => { s.player = { area: 'market_spine', node: 'nt_kestrel' }; return s; };

test('catalogue helpers', () => {
  assert.equal(subjectRef('terminal', 'nt_kestrel'), 'terminal:nt_kestrel');
  assert.deepEqual(parseRef('location:shop_network'), { kind: 'location', id: 'shop_network' });
  assert.ok(EVENT_KINDS['datum.genesis'] && EVENT_KINDS['infra.modify'].infra);
});

test('initial state has datum with a deterministic actor id and one genesis event', () => {
  const a = fresh(), b = fresh();
  assert.equal(a.datum.actor, b.datum.actor);
  assert.equal(a.datum.actor, deriveActorId(a));
  assert.match(a.datum.actor, /^P-[0-9a-z]+$/);
  assert.equal(a.datum.events.length, 1);
  assert.equal(a.datum.events[0].kind, 'datum.genesis');
  assert.equal(a.datum.events[0].subject, `actor:${a.datum.actor}`);
  assert.equal(a.datum.events[0].id, `${a.datum.origin}:1`);
  assert.notEqual(createInitialState({ now: 5000 }).datum.actor, a.datum.actor);
});

test('record: order, ids, lc/seq, counters, data copied', () => {
  const s = fresh(); s.time.playTimeMs = 250;
  const data = { x: 1 };
  const e1 = record(s, { kind: 'shop.sale', subject: 'location:shop_network', data });
  data.x = 99;
  const e2 = record(s, { kind: 'shop.sale', subject: 'location:shop_network' });
  const d = s.datum;
  assert.equal(e1.id, `${d.origin}:2`); assert.equal(e2.id, `${d.origin}:3`);
  assert.deepEqual([e1.lc, e1.seq, e2.lc, e2.seq], [2, 2, 3, 3]);
  assert.equal(e1.t, 250); assert.deepEqual(e1.data, { x: 1 }); assert.deepEqual(e2.data, {});
  assert.equal(d.lc, 3);
  const h = machineHistory(s, 'location:shop_network');
  assert.equal(h.count, 2); assert.deepEqual(h.byKind, { 'shop.sale': 2 });
  assert.deepEqual(h.events.map((e) => e.id), [e1.id, e2.id]);
  assert.equal(h.first.lc, 2); assert.equal(h.last.lc, 3);
  assert.deepEqual(contributionsOf(s), { actor: d.actor, count: 2, byKind: { 'shop.sale': 2 } });
});

test('record: unknown kind ignored; genesis does not contribute; explicit actor tracked', () => {
  const s = fresh();
  assert.equal(record(s, { kind: 'nope', subject: 'x:y' }), null);
  assert.equal(s.datum.events.length, 1);
  assert.equal(contributionsOf(s).count, 0);
  record(s, { kind: 'shop.sale', subject: 'location:shop_network', actor: 'P-other' });
  assert.equal(contributionsOf(s, 'P-other').count, 1);
  assert.equal(contributionsOf(s).count, 0);
});

test('record: damaged or missing datum is a no-op and never throws', () => {
  const s = fresh();
  const snap = JSON.stringify({ ...s, datum: null });
  for (const bad of [undefined, null, 5, { events: 'x' }, { ...s.datum, lc: 'NaN' }, { ...s.datum, machines: null }]) {
    const t = { ...s, datum: bad };
    assert.equal(record(t, { kind: 'shop.sale', subject: 'a:b' }), null);
  }
  assert.equal(record(null, { kind: 'shop.sale', subject: 'a:b' }), null);
  assert.equal(JSON.stringify({ ...s, datum: null }), snap);
  assert.equal(machineHistory({}, 'a:b').count, 0);
  assert.deepEqual(eventsWhere({}, {}), []);
});

test('ensureDatum repairs shape, keeps data, creates when missing', () => {
  const s = fresh();
  record(s, { kind: 'shop.sale', subject: 'location:shop_network' });
  const keep = JSON.stringify(s.datum);
  ensureDatum(s);
  assert.equal(JSON.stringify(s.datum), keep, 'healthy datum untouched');
  s.datum.lc = 'x'; s.datum.events = null; s.datum.machines = 3;
  ensureDatum(s);
  assert.equal(s.datum.lc, 0); assert.deepEqual(s.datum.events, []); assert.deepEqual(s.datum.machines, {});
  assert.ok(record(s, { kind: 'shop.sale', subject: 'a:b' }));
  const m = { meta: { createdAt: 'z' } };
  ensureDatum(m);
  assert.equal(m.datum.actor, deriveActorId(m));
});

test('pruning at the cap drops the oldest events but keeps counters', () => {
  const s = fresh();
  for (let i = 0; i < DATUM_MAX_EVENTS + 25; i++) record(s, { kind: 'shop.sale', subject: 'location:shop_network', data: { i } });
  assert.equal(s.datum.events.length, DATUM_MAX_EVENTS);
  assert.equal(s.datum.events[0].lc, 1 + 25 + 1, 'oldest 26 (genesis + 25 sales) dropped');
  const h = machineHistory(s, 'location:shop_network');
  assert.equal(h.count, DATUM_MAX_EVENTS + 25);
  assert.equal(h.events.length, DATUM_MAX_EVENTS);
  assert.equal(contributionsOf(s).count, DATUM_MAX_EVENTS + 25);
  assert.equal(machineHistory(s, `actor:${s.datum.actor}`).count, 1, 'genesis counter survives pruning');
});

test('eventsWhere filters; infraValue is last-writer-wins', () => {
  const s = fresh();
  record(s, { kind: 'shop.sale', subject: 'location:shop_network', data: { price: 5 } });
  recordModification(s, { subject: 'facility:sh_01', field: 'slots', from: 3, to: 4, cause: 'upgrade' });
  recordModification(s, { subject: 'facility:sh_01', field: 'slots', from: 4, to: 5, cause: 'upgrade' });
  assert.equal(eventsWhere(s, { kind: 'shop.sale' }).length, 1);
  assert.equal(eventsWhere(s, { subject: 'facility:sh_01' }).length, 2);
  assert.equal(eventsWhere(s, { actor: s.datum.actor }).length, 4);
  assert.equal(eventsWhere(s, { sinceLc: 2 }).length, 2);
  assert.equal(infraValue(s, 'facility:sh_01', 'slots', 0), 5);
  assert.equal(infraValue(s, 'facility:sh_01', 'nothing', 'fb'), 'fb');
  assert.deepEqual(s.datum.infra['facility:sh_01'].slots, { value: 5, lc: 4, origin: s.datum.origin });
});

// ---- merge ----
function lcg(seed) { let x = seed >>> 0; return () => ((x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 2 ** 32); }
const KINDS = ['shop.sale', 'uplink.link', 'access.enter', 'scavenge.return', 'shop.purchase'];
const SUBJ = ['location:shop_network', 'terminal:nt_kestrel', 'access:ms1_gw', 'location:scavenge_zone'];
function gen(origin, seed, n) {
  const r = lcg(seed);
  const st = { time: { playTimeMs: 0 }, datum: createDatum({ actor: origin }) };
  st.datum.lc = Math.floor(r() * 5);
  for (let i = 0; i < n; i++) {
    st.time.playTimeMs += Math.floor(r() * 1000);
    if (r() < 0.2) recordModification(st, { subject: 'facility:sh_01', field: r() < 0.5 ? 'slots' : 'capacity', from: 0, to: Math.floor(r() * 9), cause: 'upgrade' });
    else record(st, { kind: KINDS[Math.floor(r() * KINDS.length)], subject: SUBJ[Math.floor(r() * SUBJ.length)], actor: r() < 0.3 ? 'P-guest' : undefined });
  }
  return st.datum;
}
const norm = (d) => JSON.parse(JSON.stringify({ lc: d.lc, events: d.events, machines: d.machines, contributions: d.contributions, infra: d.infra }));

test('mergeDatum: idempotent, commutative, associative over multi-origin ledgers', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const n = seed % 5 === 0 ? 260 : 3 + (seed % 17); // some runs exceed the cap once combined
    const a = gen('A', seed, n), b = gen('B', seed * 7, n + 3), c = gen('C', seed * 13, n + 1);
    assert.deepEqual(norm(mergeDatum(a, a)), norm(a), 'idempotent');
    assert.deepEqual(norm(mergeDatum(mergeDatum(a, b), b)), norm(mergeDatum(a, b)), 'idempotent re-merge');
    assert.deepEqual(norm(mergeDatum(a, b)), norm(mergeDatum(b, a)), 'commutative');
    assert.deepEqual(norm(mergeDatum(mergeDatum(a, b), c)), norm(mergeDatum(a, mergeDatum(b, c))), 'associative');
    assert.deepEqual(norm(mergeDatum(mergeDatum(a, b), c)), norm(mergeDatum(mergeDatum(c, a), b)), 'order independent');
  }
});

test('mergeDatum: no duplicates, totally ordered, capped, counters per-origin max, inputs untouched, local identity kept', () => {
  const a = gen('A', 3, 40), b = gen('B', 4, 40);
  const ja = JSON.stringify(a), jb = JSON.stringify(b);
  const m = mergeDatum(a, b);
  assert.equal(JSON.stringify(a), ja); assert.equal(JSON.stringify(b), jb);
  assert.equal(new Set(m.events.map((e) => e.id)).size, m.events.length);
  for (let i = 1; i < m.events.length; i++) {
    const p = m.events[i - 1], q = m.events[i];
    assert.ok([p.lc, p.origin, p.seq] < [q.lc, q.origin, q.seq] || p.lc < q.lc || (p.lc === q.lc && p.origin <= q.origin));
  }
  assert.equal(m.events.length, 80);
  assert.equal(m.actor, 'A'); assert.equal(m.origin, 'A'); assert.equal(m.seq, a.seq);
  assert.equal(m.lc, Math.max(a.lc, b.lc));
  const ms = { datum: m };
  const total = machineHistory(ms, 'location:shop_network').count;
  assert.equal(total, machineHistory({ datum: a }, 'location:shop_network').count + machineHistory({ datum: b }, 'location:shop_network').count);
  // per-origin max: a stale copy of A merged into A's later state changes nothing
  const old = JSON.parse(JSON.stringify(a));
  record({ time: { playTimeMs: 0 }, datum: a }, { kind: 'shop.sale', subject: 'location:shop_network' });
  assert.deepEqual(norm(mergeDatum(a, old)), norm(a));
  const big = mergeDatum(gen('A', 1, 300), gen('B', 2, 300));
  assert.equal(big.events.length, DATUM_MAX_EVENTS);
  assert.equal(machineHistory({ datum: big }, 'location:shop_network').count > 0, true);
});

test('mergeDatum: infra LWW by (lc, origin), tie broken by origin', () => {
  const mk = (origin, lc, value) => { const d = createDatum({ actor: origin }); d.lc = lc - 1; const st = { time: { playTimeMs: 0 }, datum: d }; recordModification(st, { subject: 'facility:sh_01', field: 'slots', from: 0, to: value, cause: 't' }); return st.datum; };
  const a = mk('A', 5, 'a5'), b = mk('B', 5, 'b5'), c = mk('A', 9, 'a9');
  assert.equal(infraValue({ datum: mergeDatum(a, b) }, 'facility:sh_01', 'slots'), 'b5', 'tie -> larger origin');
  assert.equal(infraValue({ datum: mergeDatum(b, a) }, 'facility:sh_01', 'slots'), 'b5');
  assert.equal(infraValue({ datum: mergeDatum(b, c) }, 'facility:sh_01', 'slots'), 'a9', 'larger lc wins');
  assert.equal(infraValue({ datum: mergeDatum(c, b) }, 'facility:sh_01', 'slots'), 'a9');
});

test('exportDatum is a JSON-safe snapshot without local seq/actor', () => {
  const s = fresh();
  const x = exportDatum(s);
  assert.deepEqual(Object.keys(x).sort(), ['contributions', 'events', 'infra', 'lc', 'machines', 'origin', 'v']);
  assert.deepEqual(JSON.parse(JSON.stringify(x)), x);
  x.events.length = 0;
  assert.equal(s.datum.events.length, 1, 'snapshot is a copy');
  assert.equal(exportDatum({}), null);
});

// ---- hooks ----
const last = (s, kind) => s.datum.events.filter((e) => e.kind === kind).pop();

test('hook uplink.link / uplink.cut(manual)', () => {
  const s = atKestrel(fresh());
  assert.equal(connect(s, { id: 'shop_network' }).ok, true);
  const l = last(s, 'uplink.link');
  assert.equal(l.subject, 'terminal:nt_kestrel'); assert.deepEqual(l.data, { channel: 'sn', location: 'shop_network' });
  const n = s.datum.events.length;
  assert.equal(connect(s, { id: 'shop_network' }).already, true);
  assert.equal(s.datum.events.length, n, 'already-linked records nothing');
  disconnect(s);
  const c = last(s, 'uplink.cut');
  assert.equal(c.subject, 'terminal:nt_kestrel'); assert.deepEqual(c.data, { channel: 'sn', cause: 'manual' });
  assert.equal(contributionsOf(s).byKind['uplink.cut'], 1);
  assert.equal(disconnect(s).ok, false);
  assert.equal(last(s, 'uplink.cut'), c, 'failed disconnect records nothing');
});

test('hook uplink.cut(range) is recorded but not a contribution; access.enter/exit', () => {
  const s = fresh();
  assert.equal(enterSpine(s, { accessId: 'ms1_gw' }).ok, true);
  const en = last(s, 'access.enter');
  assert.equal(en.subject, 'access:ms1_gw'); assert.deepEqual(en.data, { spine: 'market_spine' });
  moveTo(s, { node: 'nt_kestrel' });
  connect(s, { id: 'shop_network' });
  const r = exitSpine(s, { gateId: 'g_s' });
  assert.equal(r.linkLost, true);
  const ex = last(s, 'access.exit');
  assert.equal(ex.subject, 'access:ms1_gs'); assert.deepEqual(ex.data, { spine: 'market_spine' });
  const cut = last(s, 'uplink.cut');
  assert.deepEqual(cut.data, { channel: 'sn', cause: 'range' }); assert.equal(cut.actor, s.datum.actor);
  assert.equal(contributionsOf(s).byKind['uplink.cut'], undefined);
  assert.equal(contributionsOf(s).byKind['access.exit'], 1);
  assert.equal(enterSpine(s, { accessId: 'nope' }).ok, false);
});

test('hooks scavenge.dispatch / scavenge.return', () => {
  const s = atKestrel(fresh());
  assert.equal(startRun(s, { runId: 'quick' }).ok, true);
  let d = last(s, 'scavenge.dispatch');
  assert.equal(d.subject, 'location:scavenge_zone'); assert.deepEqual(d.data, { run: 'quick', via: null });
  assert.equal(startRun(s, { runId: 'quick' }).ok, false);
  assert.equal(s.datum.events.filter((e) => e.kind === 'scavenge.dispatch').length, 1);
  const rng = createRng(s.rng);
  stepScavenge(s, 100000, { rng });
  const r = last(s, 'scavenge.return');
  assert.equal(r.subject, 'location:scavenge_zone'); assert.equal(r.data.run, 'quick');
  assert.equal(r.data.items, s.stats.itemsScavenged);
  s.player = { area: 'market_spine', node: 'nt_magpie' };
  connect(s, { terminalId: 'nt_magpie' });
  startRun(s, { runId: 'quick' });
  d = last(s, 'scavenge.dispatch');
  assert.equal(d.data.via, 'nt_magpie');
});

test('hooks shop.sale / shop.purchase / infra.modify (shelf and stash upgrades)', () => {
  const s = fresh();
  addItem(s, 'rebar_hook', 2);
  assert.equal(stockShelf(s, { slot: 0, itemId: 'rebar_hook', qty: 2, price: 1 }).ok, true);
  const rng = createRng(s.rng);
  const res = buyerVisit(s, ARCHETYPES[0], rng);
  assert.equal(res.sold, true);
  const sale = last(s, 'shop.sale');
  assert.equal(sale.subject, 'location:shop_network'); assert.deepEqual(sale.data, { itemId: 'rebar_hook', price: 1 });
  const lost = s.datum.events.length;
  s.shop.shelves[0] = null; buyerVisit(s, ARCHETYPES[0], rng);
  assert.equal(s.datum.events.length, lost, 'lost customer records nothing');

  s.customers.offers.push({ id: 7, itemId: 'neon_frag', qty: 1, price: 5, expiresMs: 1e9 });
  assert.equal(acceptOffer(s, { id: 7 }).ok, true);
  const p = last(s, 'shop.purchase');
  assert.equal(p.subject, 'location:shop_network'); assert.deepEqual(p.data, { itemId: 'neon_frag', qty: 1, price: 5 });
  assert.equal(acceptOffer(s, { id: 7 }).ok, false);

  s.economy.credits = 100000;
  buyUpgrade(s, { kind: 'shelf' });
  let m = last(s, 'infra.modify');
  assert.equal(m.subject, 'facility:sh_01'); assert.deepEqual(m.data, { field: 'slots', from: 3, to: 4, cause: 'upgrade' });
  assert.equal(infraValue(s, 'facility:sh_01', 'slots'), 4);
  const cap = s.inventory.capacity;
  buyUpgrade(s, { kind: 'stash' });
  m = last(s, 'infra.modify');
  assert.equal(m.subject, 'facility:st_01'); assert.equal(m.data.field, 'capacity'); assert.equal(m.data.from, cap); assert.equal(m.data.to, s.inventory.capacity);
  assert.equal(infraValue(s, 'facility:st_01', 'capacity'), s.inventory.capacity);
  const n = s.datum.events.length;
  assert.equal(buyUpgrade(s, { kind: 'bogus' }).ok, false);
  assert.equal(s.datum.events.length, n);
  assert.equal(contributionsOf(s).byKind['infra.modify'], 2);
});

function session(s) {
  const A = (fn, args) => fn(s, args);
  const rng = createRng(s.rng);
  A(enterSpine, { accessId: 'ms1_gw' }); A(moveTo, { node: 'nt_kestrel' });
  A(connect, { id: 'shop_network' });
  addItem(s, 'rebar_hook', 6); addItem(s, 'neon_frag', 6);
  A(stockShelf, { slot: 0, itemId: 'rebar_hook', qty: 6, price: 3 });
  A(stockShelf, { slot: 1, itemId: 'neon_frag', qty: 6, price: 5 });
  A(startRun, { runId: 'quick' });
  for (let i = 0; i < 3000; i++) {
    simulate(s, 100, { rng });
    if (i === 900) { s.economy.credits += 500; A(buyUpgrade, { kind: 'shelf' }); A(buyUpgrade, { kind: 'stash' }); for (const o of [...s.customers.offers]) A(acceptOffer, { id: o.id }); }
    if (i === 1500) { A(moveTo, { node: 'sc_01' }); A(startRun, { runId: 'deep' }); }
    if (i === 2000) A(exitSpine, { gateId: 'g_s' });
  }
  return s;
}

test('DATUM never changes gameplay: same economy, stats and rng with or without datum', () => {
  const withD = session(fresh());
  const without = fresh(); delete without.datum;
  session(without);
  assert.ok(withD.datum.events.length > 10, 'session produced records');
  assert.equal(without.datum, undefined);
  const strip = (s) => JSON.stringify({ ...s, datum: undefined });
  assert.equal(strip(withD), strip(without));
  assert.deepEqual(withD.rng, without.rng);
  assert.deepEqual(withD.economy, without.economy);
});

// ---- migration ----
test('v5ToV6 on the real 0.5.0 fixture: progress preserved, datum + genesis added, pre-v6 backup', () => {
  const raw = fixture('save-v5-mod5.json');
  const old = JSON.parse(raw);
  assert.equal(old.schema, 5); assert.equal(old.gameVersion, '0.5.0');
  const st = memoryStorage({ 't2m.save': raw });
  const m = mgr(st);
  const s = m.load();
  assert.ok(s);
  for (const k of Object.keys(old.state)) assert.deepEqual(s[k], old.state[k], `${k} preserved`);
  assert.equal(s.datum.events.length, 1);
  const g = s.datum.events[0];
  assert.equal(g.kind, 'datum.genesis'); assert.equal(g.t, old.state.time.playTimeMs);
  assert.equal(s.datum.actor, deriveActorId(old.state));
  assert.equal(st.getItem('t2m.save.pre-v6'), raw);
  m.save(s);
  assert.deepEqual(m.load().datum, s.datum, 'round-trips');
  assert.equal(st.getItem('t2m.save.pre-v6'), raw, 'backup kept');
  // keeps playing, and hooks fire on the migrated save
  assert.equal(s.uplink.terminal, 'nt_kestrel', 'fixture link survived');
  assert.equal(disconnect(s).ok, true);
  assert.equal(connect(s, { id: 'shop_network' }).ok, true);
  assert.ok(last(s, 'uplink.link') && last(s, 'uplink.cut'));
  for (let i = 0; i < 300; i++) simulate(s, 100);
  assert.ok(s.time.ticks > old.state.time.ticks);
});

test('v5ToV6 is pure on a datum-less save and keeps an existing datum', () => {
  const old = JSON.parse(fixture('save-v5-mod5.json')).state;
  const copy = JSON.stringify(old);
  v5ToV6(old);
  assert.equal(JSON.stringify(old), copy, 'input not mutated');
  const withDatum = { ...old, datum: createDatum({ actor: 'P-x' }) };
  assert.equal(v5ToV6(withDatum).datum.events.length, 0, 'existing datum not re-genesised');
});

test('chain from the v2/v3/v4/v5 fixtures reaches schema 6 with datum', () => {
  for (const f of ['save-v2-m1.json', 'save-v3-m11.json', 'save-v4-mod4.json', 'save-v5-mod5.json']) {
    const st = memoryStorage({ 't2m.save': fixture(f) });
    const s = mgr(st).load();
    assert.ok(s, f);
    assert.equal(s.datum.events[0].kind, 'datum.genesis', f);
    assert.equal(st.getItem('t2m.save.pre-v6'), fixture(f), f);
    for (let i = 0; i < 50; i++) simulate(s, 100);
  }
});

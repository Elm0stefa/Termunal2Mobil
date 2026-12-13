import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createInitialState } from '../public/js/core/state.js';
import { DEFAULT_PLAYER, canEnter, travelCost, playerLocation, enterSpine, exitSpine, moveTo, openAccessPoints } from '../public/js/core/movement.js';
import { SPINES, ACCESS_POINTS, accessById, spineById, spineBySector, CORRIDOR_INFO } from '../public/js/data/spines.js';
import { FACILITY_TYPES, facilityType } from '../public/js/data/facilities.js';
import { INTERIORS, interiorById, toMacro, nodeIn } from '../public/js/data/interiors/index.js';
import { SECTORS, CORRIDORS } from '../public/js/data/map.js';
import { LOCATIONS } from '../public/js/data/locations.js';
import { v3ToV4, v1ToV2, v2ToV3, migrations } from '../public/js/core/migrations.js';
import { createSaveManager } from '../public/js/core/save.js';
import { renderFacilityCard, findFacility } from '../public/js/ui/facilities/card.js';
import { memoryStorage } from './helpers.js';

const fresh = () => createInitialState({ now: 1 });
const fixture = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');
const inside = (r, p) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

// ---- state ----
test('initial state has the default player location at MS1-GW on the macro map', () => {
  const s = fresh();
  assert.deepEqual(s.player, { area: 'macro', node: 'ms1_gw' });
  assert.notEqual(s.player, DEFAULT_PLAYER, 'state gets its own copy');
  const loc = playerLocation(s);
  assert.deepEqual([loc.area, loc.code, loc.macro, loc.spineId], ['macro', 'MS1-GW', { x: 22, y: 12 }, null]);
});

// ---- canEnter ----
test('canEnter: ok, unknown access, sealed access, unsurveyed sector, missing interior', () => {
  const s = fresh();
  assert.equal(canEnter(s, { accessId: 'ms1_ge' }).ok, true);
  assert.match(canEnter(s, { accessId: 'nope' }).error, /Unknown access/);
  const a = accessById('ms1_gn'); a.status = 'sealed';
  try { assert.match(canEnter(s, { accessId: 'ms1_gn' }).error, /MS1-GN is sealed/); } finally { a.status = 'open'; }
  const sec = SECTORS.find((x) => x.id === 'market_spine'); sec.status = 'unknown';
  try { assert.match(canEnter(s, { accessId: 'ms1_gw' }).error, /MS-1 is not surveyed/); } finally { sec.status = 'known'; }
  const sp = spineById('market_spine'); const keep = sp.interior; sp.interior = 'missing';
  try { assert.match(canEnter(s, { accessId: 'ms1_gw' }).error, /No interior survey/); } finally { sp.interior = keep; }
});

test('travelCost is free (extension point)', () => {
  assert.deepEqual(travelCost(fresh(), 'a', 'b'), { timeMs: 0, energy: 0 });
  assert.deepEqual(travelCost(), { timeMs: 0, energy: 0 });
});

// ---- actions ----
test('enterSpine places the player on the matching gate; refused entry does not mutate', () => {
  const s = fresh();
  const bad = enterSpine(s, { accessId: 'zzz' });
  assert.equal(bad.ok, false);
  assert.deepEqual(s.player, { area: 'macro', node: 'ms1_gw' });
  const r = enterSpine(s, { accessId: 'ms1_gn' });
  assert.equal(r.ok, true);
  assert.deepEqual(s.player, { area: 'market_spine', node: 'g_n' });
  assert.deepEqual(r.cost, { timeMs: 0, energy: 0 });
  const loc = playerLocation(s);
  assert.deepEqual([loc.area, loc.code, loc.spineId, loc.spineCode], ['market_spine', 'MS1-GN', 'market_spine', 'MS-1']);
  assert.deepEqual(loc.local, { x: 40, y: 0 });
  assert.deepEqual(loc.macro, { x: 32, y: 9 });
});

test('moveTo inside an interior: facilities and gates; unknown nodes are refused', () => {
  const s = fresh();
  assert.equal(moveTo(s, { node: 'sh_01' }).ok, false); // macro: not an access id
  assert.deepEqual(s.player, { area: 'macro', node: 'ms1_gw' });
  enterSpine(s, { accessId: 'ms1_gw' });
  assert.equal(moveTo(s, { node: 'sh_01' }).ok, true);
  assert.deepEqual(s.player, { area: 'market_spine', node: 'sh_01' });
  const loc = playerLocation(s);
  assert.deepEqual([loc.code, loc.label], ['SH-01', 'SH-01 Relay Stall']);
  assert.deepEqual(loc.macro, { x: 22 + 22 / 4, y: 9 + 5 / 4 });
  assert.equal(moveTo(s, { node: 'ms1_gw' }).ok, false, 'macro access id is not an interior node');
  assert.equal(moveTo(s, { node: 'nope' }).error, 'Unknown location.');
  assert.deepEqual(s.player, { area: 'market_spine', node: 'sh_01' });
  assert.equal(moveTo(s, { node: 'g_e' }).ok, true);
});

test('moveTo on the macro map: only open access points', () => {
  const s = fresh();
  assert.equal(moveTo(s, { node: 'ms1_gs' }).ok, true);
  assert.equal(s.player.node, 'ms1_gs');
  assert.equal(moveTo(s, { node: 'zzz' }).ok, false);
  const a = accessById('ms1_ge'); a.status = 'sealed';
  try { assert.equal(moveTo(s, { node: 'ms1_ge' }).ok, false); } finally { a.status = 'open'; }
  assert.equal(s.player.node, 'ms1_gs');
});

test('exitSpine: via current gate, via chosen gate, and refused outside', () => {
  const s = fresh();
  assert.equal(exitSpine(s, {}).ok, false);
  assert.deepEqual(s.player, { area: 'macro', node: 'ms1_gw' });
  enterSpine(s, { accessId: 'ms1_gn' });
  moveTo(s, { node: 'rc_01' });
  assert.equal(exitSpine(s, { gateId: 'bogus' }).ok, false);
  assert.deepEqual(s.player, { area: 'market_spine', node: 'rc_01' });
  const r = exitSpine(s, { gateId: 'g_e' });
  assert.equal(r.ok, true); assert.equal(r.node, 'ms1_ge');
  assert.deepEqual(s.player, { area: 'macro', node: 'ms1_ge' });
  assert.deepEqual(playerLocation(s).macro, { x: 42, y: 12 });
  enterSpine(s, { accessId: 'ms1_gs' });
  assert.equal(exitSpine(s).node, 'ms1_gs', 'defaults to the current gate');
});

test('playerLocation falls back to the default for a damaged player record', () => {
  for (const player of [{ area: 'nowhere', node: 'x' }, { area: 'market_spine', node: 'bogus' }, { area: 'macro', node: 'bogus' }, undefined]) {
    const s = fresh(); s.player = player;
    const loc = playerLocation(s);
    assert.equal(loc.code, 'MS1-GW');
    assert.equal(loc.area, 'macro');
  }
});

test('movement does not touch economy, inventory or the rng', () => {
  const s = fresh(); const before = JSON.stringify({ ...s, player: null, datum: null });
  enterSpine(s, { accessId: 'ms1_gw' }); moveTo(s, { node: 'sc_01' }); exitSpine(s, { gateId: 'g_s' });
  assert.equal(JSON.stringify({ ...s, player: null, datum: null }), before);
  assert.equal(openAccessPoints().length, 4);
});

// ---- data integrity ----
test('data: every access point has a gate in its interior whose macro position equals access.pos', () => {
  for (const sp of SPINES) {
    const interior = interiorById(sp.interior);
    assert.ok(interior, `${sp.id} has an interior`);
    assert.equal(interior.sectorId, sp.sectorId);
    for (const a of sp.access) {
      const gate = interior.gates.find((g) => g.id === a.gate);
      assert.ok(gate, `${a.id}: gate ${a.gate}`);
      assert.equal(gate.access, a.id); assert.equal(gate.code, a.code);
      assert.deepEqual(toMacro(interior, gate.pos), a.pos, `${a.id} macro pos`);
      assert.equal(accessById(a.id).spineId, sp.id);
    }
    assert.equal(interior.gates.length, sp.access.length, 'no orphan gates');
    assert.equal(spineBySector(sp.sectorId), sp);
  }
  assert.equal(ACCESS_POINTS.length, new Set(ACCESS_POINTS.map((a) => a.id)).size, 'access ids unique');
});

test('data: access points sit on the sector edge where their corridor meets it', () => {
  for (const a of ACCESS_POINTS) {
    const sector = SECTORS.find((x) => x.id === spineById(a.spineId).sectorId);
    const r = sector.rect;
    assert.ok(inside(r, a.pos), `${a.id} inside sector rect`);
    const onEdge = a.pos.x === r.x || a.pos.x === r.x + r.w || a.pos.y === r.y || a.pos.y === r.y + r.h;
    assert.ok(onEdge, `${a.id} on the edge`);
    const cd = CORRIDORS.find((c) => c.id === a.corridor);
    assert.ok(cd, `${a.id} corridor ${a.corridor} exists`);
  }
});

test('data: interior size == sector rect x scale; origin == rect origin', () => {
  for (const interior of Object.values(INTERIORS)) {
    const sector = SECTORS.find((x) => x.id === interior.sectorId);
    assert.ok(sector, 'sector exists');
    assert.deepEqual(interior.origin, { x: sector.rect.x, y: sector.rect.y });
    assert.deepEqual(interior.size, { w: sector.rect.w * interior.scale, h: sector.rect.h * interior.scale });
  }
});

test('data: halls/rooms/facilities/gates lie within the interior; facilities inside their rooms', () => {
  for (const interior of Object.values(INTERIORS)) {
    const whole = { x: 0, y: 0, w: interior.size.w, h: interior.size.h };
    const within = (r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= whole.w && r.y + r.h <= whole.h;
    for (const r of [...interior.halls, ...interior.rooms]) assert.ok(within(r.rect), `${r.id} within interior`);
    const ids = [...interior.halls, ...interior.rooms, ...interior.gates, ...interior.facilities].map((x) => x.id);
    assert.equal(ids.length, new Set(ids).size, 'interior ids unique');
    for (const g of interior.gates) {
      assert.ok(inside(whole, g.pos), `${g.id} inside`);
      assert.ok(g.pos.x === 0 || g.pos.x === whole.w || g.pos.y === 0 || g.pos.y === whole.h, `${g.id} on silhouette edge`);
    }
    for (const f of interior.facilities) {
      const room = interior.rooms.find((r) => r.id === f.room);
      assert.ok(room, `${f.id} room ${f.room}`);
      assert.ok(inside(room.rect, f.pos), `${f.id} inside ${f.room}`);
      assert.equal(nodeIn(interior, f.id), f);
      assert.ok(f.code.startsWith(facilityType(f.type).abbr), `${f.code} code matches type abbr`);
    }
    for (const d of interior.doors) assert.ok(interior.rooms.some((r) => r.id === d.room), `door room ${d.room}`);
    // links reference real nodes (halls, gates, facilities); every gate/facility is connected
    const known = new Set(ids);
    for (const [a, b] of interior.links) { assert.ok(known.has(a), `link ${a}`); assert.ok(known.has(b), `link ${b}`); }
    const linked = new Set(interior.links.flat());
    for (const n of [...interior.gates, ...interior.facilities]) assert.ok(linked.has(n.id), `${n.id} is in the movement graph`);
  }
});

test('data: every facility type exists with an interaction handler; codes are globally unique', () => {
  const all = Object.values(INTERIORS).flatMap((i) => i.facilities);
  for (const f of all) assert.ok(FACILITY_TYPES[f.type], `${f.id} type ${f.type}`);
  assert.equal(new Set(all.map((f) => f.code)).size, all.length);
  for (const [k, t] of Object.entries(FACILITY_TYPES)) {
    assert.ok(t.abbr && t.shape && t.label && t.interaction, `${k} type fields`);
    assert.equal(facilityType(k), t);
  }
  assert.equal(facilityType('zzz'), null);
  assert.equal(findFacility('sh_01').code, 'SH-01');
  assert.equal(findFacility('nope'), null);
  assert.equal(typeof renderFacilityCard, 'function');
});

test('data: physical Spine ids are separate from Uplink destination ids; corridors named', () => {
  const codes = new Set(LOCATIONS.map((l) => l.code));
  for (const sp of SPINES) { assert.ok(!codes.has(sp.code)); for (const a of sp.access) assert.ok(!codes.has(a.code)); }
  for (const c of CORRIDORS) assert.ok(CORRIDOR_INFO[c.id], `corridor ${c.id} has info`);
});

// ---- migration 3 -> 4 ----
test('v3ToV4 adds the default player and leaves everything else alone', () => {
  const env = JSON.parse(fixture('save-v3-m11.json'));
  assert.equal(env.schema, 3); assert.equal(env.gameVersion, '0.3.0');
  const before = JSON.parse(JSON.stringify(env.state));
  const out = v3ToV4(env.state);
  assert.deepEqual(env.state, before, 'input not mutated');
  assert.deepEqual(out.player, { area: 'macro', node: 'ms1_gw' });
  for (const k of Object.keys(before)) assert.deepEqual(out[k], before[k], `${k} untouched`);
  assert.deepEqual(v3ToV4({ ...before, player: { area: 'macro', node: 'ms1_ge' } }).player, { area: 'macro', node: 'ms1_ge' }, 'existing player kept');
});

test('v3 fixture (real 0.3.0 export) loads via the save manager, keeps progress, backs up pre-v6, then moves', () => {
  const raw = fixture('save-v3-m11.json');
  const old = JSON.parse(raw).state;
  assert.ok(old.uplink.connections >= 1 && old.shop.shelves.some(Boolean) && old.upgrades.shelf === 1, 'fixture has real progress');
  const st = memoryStorage({ 't2m.save': raw });
  const m = createSaveManager({ storage: st, key: 't2m.save', schema: 6, gameVersion: '0.7.0', migrations });
  const s = m.load();
  assert.ok(s);
  assert.deepEqual(s.player, { area: 'macro', node: 'ms1_gw' });
  assert.deepEqual(s.shop, old.shop); assert.deepEqual(s.uplink, { ...old.uplink, active: null, terminal: null, channel: null }); assert.deepEqual(s.codex, old.codex);
  assert.equal(st.getItem('t2m.save.pre-v6'), raw);
  assert.equal(enterSpine(s, { accessId: 'ms1_gw' }).ok, true);
  m.save(s);
  assert.deepEqual(m.load().player, { area: 'market_spine', node: 'g_w' });
  assert.equal(st.getItem('t2m.save.pre-v6'), raw, 'backup kept');
});

test('v1 and v2 fixtures chain all the way to schema 6', () => {
  for (const f of ['save-v1-m0.json', 'save-v2-m1.json']) {
    const st = memoryStorage({ 't2m.save': fixture(f) });
    const s = createSaveManager({ storage: st, key: 't2m.save', schema: 6, gameVersion: '0.7.0', migrations }).load();
    assert.ok(s, f);
    assert.deepEqual(s.player, { area: 'macro', node: 'ms1_gw' }, f);
    assert.ok(s.codex && s.uplink && s.world, f);
  }
  const v1 = JSON.parse(fixture('save-v1-m0.json')).state;
  assert.deepEqual(v3ToV4(v2ToV3(v1ToV2(v1))).player, DEFAULT_PLAYER);
});

test('a v4 save with a player inside a Spine round-trips', () => {
  const m = createSaveManager({ storage: memoryStorage(), key: 't2m.save', schema: 6, gameVersion: '0.7.0', migrations });
  const s = fresh(); enterSpine(s, { accessId: 'ms1_gs' }); moveTo(s, { node: 'st_01' });
  m.save(s);
  assert.deepEqual(m.load(), s);
  assert.deepEqual(m.importString(m.exportString(s)).player, { area: 'market_spine', node: 'st_01' });
});

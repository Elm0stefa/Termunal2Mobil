import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createInitialState } from '../public/js/core/state.js';
import { TERMINALS, terminalById, terminalsIn, channelOf, terminalForRoom } from '../public/js/data/terminals.js';
import { inRange, terminalsInRange, terminalStatus, routeTo } from '../public/js/core/terminals.js';
import { connect, disconnect, linkInfo, enforceRange, activeLocation } from '../public/js/core/uplink.js';
import { moveTo, exitSpine, enterSpine } from '../public/js/core/movement.js';
import { nodeIn, interiorById, roomAt, roomById } from '../public/js/data/interiors/index.js';
import { v4ToV5, migrations } from '../public/js/core/migrations.js';
import { createSaveManager } from '../public/js/core/save.js';
import { simulate } from '../public/js/core/sim.js';
import { registerRoomOperation, unregisterRoomOperation, roomOperations, allRoomOperations } from '../public/js/ui/rooms/operations.js';
import { memoryStorage } from './helpers.js';

const fresh = () => createInitialState({ now: 1 });
const at = (s, node, area = 'market_spine') => { s.player = { area, node }; return s; };
const fixture = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');

test('terminal data: nine terminals, nodeIn resolves them, local channel has no location', () => {
  assert.deepEqual(TERMINALS.slice(0, 3).map((t) => t.code), ['NT-0417', 'NT-0522', 'NT-0630'], 'existing identities first');
  assert.equal(TERMINALS.length, 9);
  assert.equal(terminalsIn('market_spine').length, 9);
  assert.equal(terminalsIn('macro').length, 0);
  const interior = interiorById('market_spine');
  for (const t of TERMINALS) assert.ok(nodeIn(interior, t.id), t.id);
  assert.equal(channelOf(terminalById('nt_cinder'), 'fc').location, null);
  assert.equal(channelOf(terminalById('nt_cinder'), 'zz'), null);
});

test('proximity: node itself, same room, other room, gate/hall, other area, macro', () => {
  const s = fresh();
  assert.equal(inRange(s, 'nt_kestrel'), false, 'macro');
  at(s, 'nt_kestrel'); assert.equal(inRange(s, 'nt_kestrel'), true, 'node itself');
  at(s, 'sh_01'); assert.equal(inRange(s, 'nt_kestrel'), true, 'same room (facility)');
  assert.equal(inRange(s, 'nt_magpie'), false, 'other room');
  assert.equal(inRange(s, 'nt_cinder'), false);
  at(s, 'sc_01'); assert.equal(inRange(s, 'nt_magpie'), true);
  at(s, 'sm_01'); assert.equal(inRange(s, 'nt_cinder'), true); assert.equal(inRange(s, 'nt_kestrel'), false);
  at(s, 'g_w'); assert.equal(terminalsInRange(s).length, 0, 'gate');
  s.player = { area: 'ghost', node: 'nt_kestrel' }; assert.equal(inRange(s, 'nt_kestrel'), false, 'other area');
  s.player = { area: 'macro', node: 'ms1_gw' }; assert.equal(inRange(s, 'nt_kestrel'), false);
  assert.equal(inRange(s, 'nope'), false);
  assert.deepEqual(at(s, 'nt_magpie') && terminalsInRange(s).map((t) => t.id), ['nt_magpie']);
});

test('terminalStatus and routeTo', () => {
  const s = at(fresh(), 'sh_01');
  assert.equal(terminalStatus(s, 'nt_kestrel'), 'in_range');
  assert.equal(terminalStatus(s, 'nt_magpie'), 'out_of_range');
  assert.equal(terminalStatus(s, 'zzz'), 'unknown');
  assert.equal(routeTo(s, 'shop_network').terminal.id, 'nt_kestrel');
  assert.equal(routeTo(s, 'scavenge_zone'), null);
  connect(s, { terminalId: 'nt_kestrel' });
  assert.equal(terminalStatus(s, 'nt_kestrel'), 'linked');
});

test('connect gating: terminal form', () => {
  const s = at(fresh(), 'sh_01');
  assert.equal(connect(s, { terminalId: 'zz' }).error, 'Unknown terminal.');
  assert.equal(connect(s, { terminalId: 'nt_kestrel', channelId: 'zz' }).error, 'No such channel.');
  assert.match(connect(s, { terminalId: 'nt_magpie', channelId: 'sz' }).error, /NT-0522 out of range/);
  assert.deepEqual(s.uplink, { active: null, lastId: null, connections: 0, terminal: null, channel: null });
  const r = connect(s, { terminalId: 'nt_kestrel', channelId: 'sn' });
  assert.deepEqual(r, { ok: true, terminal: 'nt_kestrel', channel: 'sn' });
  assert.equal(s.uplink.active, 'shop_network'); assert.equal(s.uplink.connections, 1);
  assert.equal(activeLocation(s).code, 'SN-01');
  const li = linkInfo(s);
  assert.deepEqual([li.terminal.code, li.channel.code, li.location.id], ['NT-0417', 'SN-01', 'shop_network']);
  assert.equal(connect(s, { terminalId: 'nt_kestrel', channelId: 'sn' }).already, true);
  assert.equal(s.uplink.connections, 1, 'already linked does not recount');
  assert.equal(connect(s, { terminalId: 'nt_kestrel' }).already, true, 'default channel = first');
});

test('connect gating: location form routes through an in-range terminal', () => {
  const s = fresh();
  assert.equal(connect(s, { id: 'shop_network' }).error, 'No Neural Terminal in range.');
  at(s, 'nt_magpie');
  assert.equal(connect(s, { id: 'shop_network' }).error, 'No Neural Terminal in range.', 'wrong terminal');
  assert.equal(connect(s, { id: 'pump_works' }).ok, false);
  assert.equal(connect(s, { id: 'nope' }).error, 'No such signal.');
  assert.equal(connect(s, { id: 'scavenge_zone' }).ok, true);
  assert.deepEqual([s.uplink.terminal, s.uplink.channel, s.uplink.active], ['nt_magpie', 'sz', 'scavenge_zone']);
  // switching terminals replaces the link
  at(s, 'nt_kestrel');
  assert.equal(connect(s, { id: 'shop_network' }).ok, true);
  assert.deepEqual([s.uplink.terminal, s.uplink.active, s.uplink.connections], ['nt_kestrel', 'shop_network', 2]);
});

test('local channel: active stays null but linkInfo is set; disconnect clears everything', () => {
  const s = at(fresh(), 'nt_cinder');
  assert.equal(connect(s, { terminalId: 'nt_cinder', channelId: 'fc' }).ok, true);
  assert.equal(s.uplink.active, null); assert.equal(s.uplink.lastId, null);
  assert.equal(activeLocation(s), null);
  const li = linkInfo(s);
  assert.equal(li.channel.code, 'FC-01'); assert.equal(li.location, null);
  assert.equal(disconnect(s).ok, true);
  assert.deepEqual([s.uplink.active, s.uplink.terminal, s.uplink.channel], [null, null, null]);
  assert.equal(linkInfo(s), null);
  assert.equal(disconnect(s).ok, false);
  connect(s, { terminalId: 'nt_cinder' });
  assert.equal(disconnect(s).ok, true, 'local-only link can be cut');
});

test('enforceRange: moveTo within room keeps the link, leaving drops it (result.linkLost)', () => {
  const s = at(fresh(), 'nt_kestrel');
  connect(s, { terminalId: 'nt_kestrel' });
  assert.equal(enforceRange(s), false);
  let r = moveTo(s, { node: 'sh_01' });
  assert.deepEqual([r.ok, r.linkLost], [true, false]); assert.equal(s.uplink.terminal, 'nt_kestrel');
  r = moveTo(s, { node: 'sc_01' });
  assert.deepEqual([r.ok, r.linkLost], [true, true]);
  assert.deepEqual([s.uplink.active, s.uplink.terminal, s.uplink.channel], [null, null, null]);
  assert.equal(s.uplink.lastId, 'shop_network', 'lastId kept');
  assert.equal(enforceRange(s), false, 'nothing to drop');
  assert.ok(s.log.some((e) => /Uplink lost/.test(e.text || e.msg || JSON.stringify(e))));
});

test('enforceRange: exitSpine and failed moves', () => {
  const s = at(fresh(), 'nt_magpie');
  connect(s, { terminalId: 'nt_magpie' });
  assert.equal(moveTo(s, { node: 'nowhere' }).ok, false);
  assert.equal(s.uplink.terminal, 'nt_magpie', 'failed move keeps link');
  const r = exitSpine(s, {});
  assert.equal(r.ok, true); assert.equal(r.linkLost, true);
  assert.equal(s.uplink.terminal, null);
  assert.equal(linkInfo(s), null);
});

test('terminals are movable-to nodes; local link to a node in range works through the spine', () => {
  const s = fresh();
  assert.equal(enterSpine(s, { accessId: 'ms1_gs' }).ok, true);
  assert.equal(moveTo(s, { node: 'nt_kestrel' }).ok, true);
  assert.deepEqual(s.player, { area: 'market_spine', node: 'nt_kestrel' });
  assert.equal(connect(s, { id: 'shop_network' }).ok, true);
});

test('simulation keeps running regardless of link', () => {
  const s = at(fresh(), 'nt_kestrel');
  connect(s, { terminalId: 'nt_kestrel' });
  for (let i = 0; i < 100; i++) simulate(s, 100);
  assert.equal(s.uplink.terminal, 'nt_kestrel', 'time passing never drops the link');
});

test('migration 4 -> 5: v4ToV5 closes the link, keeps counters', () => {
  const before = { uplink: { active: 'shop_network', lastId: 'shop_network', connections: 3 }, economy: { credits: 9 } };
  const out = v4ToV5(before);
  assert.deepEqual(out.uplink, { active: null, lastId: 'shop_network', connections: 3, terminal: null, channel: null });
  assert.equal(out.economy.credits, 9);
  assert.equal(before.uplink.active, 'shop_network', 'input not mutated');
  assert.deepEqual(v4ToV5({}).uplink, { active: null, lastId: null, connections: 0, terminal: null, channel: null });
});

test('v4 fixture (real 0.4.0 save) loads, keeps progress, closes the link, backs up pre-v6', () => {
  const raw = fixture('save-v4-mod4.json');
  const old = JSON.parse(raw);
  assert.equal(old.schema, 4); assert.equal(old.gameVersion, '0.4.0');
  assert.equal(old.state.uplink.active, 'shop_network', 'fixture had a live link');
  const st = memoryStorage({ 't2m.save': raw });
  const m = createSaveManager({ storage: st, key: 't2m.save', schema: 6, gameVersion: '0.7.0', migrations });
  const s = m.load();
  assert.ok(s);
  for (const k of ['economy', 'inventory', 'shop', 'stats', 'codex', 'time', 'player', 'world', 'upgrades', 'rng']) assert.deepEqual(s[k], old.state[k], `${k} preserved`);
  assert.deepEqual(s.uplink, { ...old.state.uplink, active: null, terminal: null, channel: null });
  assert.equal(s.uplink.connections, old.state.uplink.connections);
  assert.equal(linkInfo(s), null);
  assert.equal(st.getItem('t2m.save.pre-v6'), raw);
  // player stood in the Kestrel room: connect works again immediately
  assert.equal(connect(s, { id: 'shop_network' }).ok, true);
  m.save(s);
  assert.equal(m.load().uplink.terminal, 'nt_kestrel');
  assert.equal(st.getItem('t2m.save.pre-v6'), raw, 'backup kept');
  for (let i = 0; i < 200; i++) simulate(s, 100);
  assert.ok(s.time.ticks > old.state.time.ticks);
});

// ---- Mod0007: one terminal per room, roomAt, bay terminals, operations registry ----
const MS = interiorById('market_spine');

test('mod7: every room has exactly one terminal, inside its rect; ids/codes unique; identities unchanged', () => {
  for (const r of MS.rooms) {
    const ts = TERMINALS.filter((t) => t.area === 'market_spine' && t.room === r.id);
    assert.equal(ts.length, 1, `${r.id} has exactly one terminal`);
    const { x, y } = ts[0].pos;
    assert.ok(x > r.rect.x && x < r.rect.x + r.rect.w && y > r.rect.y && y < r.rect.y + r.rect.h, `${ts[0].code} inside ${r.id}`);
    assert.equal(terminalForRoom('market_spine', r.id), ts[0]);
  }
  assert.equal(TERMINALS.length, MS.rooms.length);
  assert.equal(new Set(TERMINALS.map((t) => t.id)).size, TERMINALS.length);
  assert.equal(new Set(TERMINALS.map((t) => t.code)).size, TERMINALS.length);
  const id = (i) => { const t = terminalById(i); return [t.code, t.name, t.room]; };
  assert.deepEqual(id('nt_kestrel'), ['NT-0417', 'Kestrel', 'bay_n2']);
  assert.deepEqual(id('nt_magpie'), ['NT-0522', 'Magpie', 'bay_s4']);
  assert.deepEqual(id('nt_cinder'), ['NT-0630', 'Cinder', 'bay_s3']);
  assert.equal(terminalForRoom('market_spine', 'nope'), null);
});

test('mod7: roomAt hits inside/edges, misses halls and the gaps between rooms', () => {
  assert.equal(roomAt(MS, { x: 8, y: 5 }).id, 'bay_n1');
  assert.equal(roomAt(MS, { x: 70, y: 21 }).id, 'bay_s4');
  assert.equal(roomAt(MS, { x: 2, y: 2 }).id, 'bay_n1', 'corner is inside');
  assert.equal(roomAt(MS, { x: 14, y: 9 }).id, 'bay_n1', 'far corner (inclusive edge)');
  for (const r of MS.rooms) assert.equal(roomAt(MS, { x: r.rect.x + r.rect.w / 2, y: r.rect.y + r.rect.h / 2 }).id, r.id, `centre of ${r.id}`);
  assert.equal(roomAt(MS, { x: 40, y: 12 }), null, 'concourse');
  assert.equal(roomAt(MS, { x: 40, y: 4 }), null, 'dock shaft');
  assert.equal(roomAt(MS, { x: 20, y: 20 }), null, 'freight shaft');
  assert.equal(roomAt(MS, { x: 15, y: 5 }), null, 'gap between N1 and N2');
  assert.equal(roomAt(MS, { x: -1, y: -1 }), null, 'outside');
  assert.equal(roomById(MS, 'bay_s2').label, 'S2');
  assert.equal(roomById(MS, 'zz'), null);
});

test('mod7: range is per room for the new terminals; bay terminal has no channels and connect fails cleanly', () => {
  const s = fresh();
  at(s, 'nt_wren'); assert.equal(inRange(s, 'nt_wren'), true, 'node itself');
  at(s, 'bay_n1'); assert.equal(inRange(s, 'nt_wren'), false, 'room id is not a node');
  at(s, 'concourse'); assert.equal(inRange(s, 'nt_wren'), false);
  at(s, 'st_01'); assert.equal(inRange(s, 'nt_lark'), true, 'same room as the facility');
  assert.equal(inRange(s, 'nt_heron'), false);
  at(s, 'rc_01'); assert.equal(inRange(s, 'nt_tally'), true);
  assert.equal(inRange(s, 'nt_rook'), false);
  at(s, 'nt_rook'); assert.equal(terminalStatus(s, 'nt_rook'), 'in_range');
  assert.deepEqual(terminalById('nt_rook').channels, []);
  const before = JSON.stringify(s.uplink), evBefore = s.datum.events.length;
  const r = connect(s, { terminalId: 'nt_rook' });
  assert.equal(r.ok, false); assert.ok(r.error);
  assert.equal(connect(s, { terminalId: 'nt_rook', channelId: 'x' }).ok, false);
  assert.equal(JSON.stringify(s.uplink), before, 'state untouched');
  assert.equal(s.datum.events.length, evBefore, 'no DATUM event on a failed connect');
});

test('mod7: DATUM link/cut still record on the existing terminals', () => {
  const s = at(fresh(), 'nt_magpie');
  assert.equal(connect(s, { terminalId: 'nt_magpie', channelId: 'sz' }).ok, true);
  assert.equal(disconnect(s).ok, true);
  const kinds = s.datum.events.map((e) => `${e.kind}:${e.subject}`);
  assert.deepEqual(kinds.filter((k) => k.startsWith('uplink.')), ['uplink.link:terminal:nt_magpie', 'uplink.cut:terminal:nt_magpie']);
});

test('mod7: room operations registry is empty by default; ops appear only while available', () => {
  assert.deepEqual(allRoomOperations(), []);
  const s = at(fresh(), 'nt_wren'), room = roomById(MS, 'bay_n1'), t = terminalById('nt_wren');
  assert.deepEqual(roomOperations(s, room, t), []);
  let ran = null;
  registerRoomOperation({ id: 'test.power', label: 'POWER', available: (st, r) => r.id === 'bay_n1' && st.economy.credits > 0, run: (ctx, r, tt) => { ran = [r.id, tt.id]; } });
  try {
    assert.deepEqual(roomOperations(s, room, t).map((o) => o.id), ['test.power']);
    assert.deepEqual(roomOperations(s, roomById(MS, 'bay_n2'), terminalById('nt_kestrel')), [], 'not available in another room');
    s.economy.credits = 0; assert.deepEqual(roomOperations(s, room, t), []);
    s.economy.credits = 5; roomOperations(s, room, t)[0].run({}, room, t); assert.deepEqual(ran, ['bay_n1', 'nt_wren']);
    assert.throws(() => registerRoomOperation({ id: 'bad' }));
  } finally { unregisterRoomOperation('test.power'); }
  assert.deepEqual(allRoomOperations(), []);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createSaveManager } from '../public/js/core/save.js';
import { createInitialState } from '../public/js/core/state.js';
import { memoryStorage } from './helpers.js';

const mgr = (storage, over = {}) => createSaveManager({ storage, key: 't2m.save', schema: 3, gameVersion: '0.3.0', ...over });

test('save/load round-trip', () => {
  const st = memoryStorage(); const m = mgr(st);
  const s = createInitialState({ now: 5 }); s.economy.credits = 123;
  m.save(s);
  assert.deepEqual(m.load(), s);
  const env = JSON.parse(st.getItem('t2m.save'));
  assert.equal(env.format, 't2m-save'); assert.equal(env.schema, 3); assert.equal(env.gameVersion, '0.3.0');
  assert.ok(!Number.isNaN(Date.parse(env.savedAt)));
});

test('load returns null when empty', () => assert.equal(mgr(memoryStorage()).load(), null));

test('export/import round-trip', () => {
  const m = mgr(memoryStorage()); const s = createInitialState();
  const str = m.exportString(s);
  assert.ok(str.includes('\n'), 'pretty printed');
  assert.deepEqual(m.importString(str), s);
});

test('malformed JSON import error', () => {
  assert.throws(() => mgr(memoryStorage()).importString('{nope'), /not valid JSON/);
  assert.throws(() => mgr(memoryStorage()).importString('   '), /empty/);
});

test('wrong format error', () => {
  const m = mgr(memoryStorage());
  assert.throws(() => m.importString(JSON.stringify({ format: 'other', schema: 1, state: {} })), /not a Terminal 2 Mobil save/);
  assert.throws(() => m.importString('[]'), /Not a valid save/);
});

test('missing fields error', () => {
  const m = mgr(memoryStorage());
  assert.throws(() => m.importString(JSON.stringify({ format: 't2m-save', schema: 1 })), /missing its game state/);
  assert.throws(() => m.importString(JSON.stringify({ format: 't2m-save', state: {} })), /schema/);
});

test('newer schema rejected', () => {
  const m = mgr(memoryStorage());
  assert.throws(() => m.importString(JSON.stringify({ format: 't2m-save', schema: 4, state: {} })), /newer version/);
});

test('migration path runs step by step', () => {
  const migrations = { 1: (s) => ({ ...s, v2: true }), 2: (s) => ({ ...s, v3: true }) };
  const st = memoryStorage({ 't2m.save': JSON.stringify({ format: 't2m-save', schema: 1, state: { a: 1 } }) });
  const m = mgr(st, { schema: 3, migrations });
  assert.deepEqual(m.load(), { a: 1, v2: true, v3: true });
});

test('missing migration step fails', () => {
  const m = mgr(memoryStorage(), { schema: 3, migrations: {} });
  assert.throws(() => m.importString(JSON.stringify({ format: 't2m-save', schema: 1, state: {} })), /cannot be upgraded/);
});

test('corrupt storage -> null and .corrupt copy', () => {
  const st = memoryStorage({ 't2m.save': '{broken' });
  assert.equal(mgr(st).load(), null);
  assert.equal(st.getItem('t2m.save.corrupt'), '{broken');
});

test('import keeps single backup slot', () => {
  const st = memoryStorage(); const m = mgr(st);
  const a = createInitialState(); a.economy.credits = 1; m.save(a);
  const before = st.getItem('t2m.save');
  const b = createInitialState(); b.economy.credits = 2;
  m.commitImport(m.importString(m.exportString(b)));
  assert.equal(st.getItem('t2m.save.backup'), before);
  assert.equal(m.load().economy.credits, 2);
  const c = createInitialState(); c.economy.credits = 3;
  const mid = st.getItem('t2m.save');
  m.commitImport(c);
  assert.equal(st.getItem('t2m.save.backup'), mid);
});

test('clear removes save', () => {
  const st = memoryStorage(); const m = mgr(st); m.save(createInitialState()); m.clear();
  assert.equal(m.load(), null);
});

test('failed migration keeps the original save and never overwrites an earlier recovery copy', () => {
  const v2 = JSON.stringify({ format: 't2m-save', schema: 2, gameVersion: '0.2.0', savedAt: new Date().toISOString(), state: { economy: { credits: 42 } } });
  const st = memoryStorage({ 't2m.save': v2, 't2m.save.corrupt': 'older-incident' });
  const boom = mgr(st, { migrations: { 2: () => { throw new Error('migration bug'); } } });
  assert.equal(boom.load(), null);
  assert.equal(st.getItem('t2m.save.corrupt'), 'older-incident');
  assert.equal(st.getItem('t2m.save.corrupt.2'), v2);
  assert.equal(st.getItem('t2m.save'), v2, 'load() itself never rewrites the main key');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, createStore } from '../public/js/core/state.js';

test('initial state shape (schema 6)', () => {
  const s = createInitialState({ now: 0, version: '9.9.9' });
  assert.deepEqual(Object.keys(s).sort(), ['codex', 'customers', 'datum', 'economy', 'inventory', 'log', 'meta', 'player', 'rng', 'scavenge', 'shop', 'stats', 'time', 'upgrades', 'uplink', 'world']);
  assert.equal(s.economy.credits, 500);
  assert.deepEqual(s.inventory, { capacity: 20, stacks: [] });
  assert.equal(s.shop.shelves.length, 3);
  assert.equal(s.shop.reputation, 10);
  assert.deepEqual(s.upgrades, { shelf: 0, stash: 0 });
  assert.deepEqual(s.uplink, { active: null, lastId: null, connections: 0, terminal: null, channel: null });
  assert.deepEqual(s.world, { discovered: [] });
  assert.deepEqual(s.codex, { items: {} });
  assert.equal(s.meta.createdAt, '1970-01-01T00:00:00.000Z');
});

test('store update mutates/returns and emits state:changed', () => {
  const store = createStore(createInitialState());
  let n = 0;
  store.events.on('state:changed', () => n++);
  store.update((s) => { s.economy.credits += 5; });
  assert.equal(store.get().economy.credits, 505);
  store.update((s) => ({ ...s, extra: 1 }));
  assert.equal(store.get().extra, 1);
  assert.equal(n, 2);
});

test('events off stops delivery', async () => {
  const { createEvents } = await import('../public/js/core/events.js');
  const e = createEvents(); let n = 0; const f = () => n++;
  e.on('x', f); e.emit('x'); e.off('x', f); e.emit('x');
  assert.equal(n, 1);
});

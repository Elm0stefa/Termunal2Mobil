import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, createStore } from '../public/js/core/state.js';

test('initial state shape', () => {
  const s = createInitialState({ now: 0, version: '9.9.9' });
  assert.deepEqual(s, {
    meta: { createdAt: '1970-01-01T00:00:00.000Z', version: '9.9.9' },
    time: { ticks: 0, playTimeMs: 0 },
    economy: { credits: 500 },
    inventory: { items: [] },
    flags: {},
  });
});

test('store update mutates/returns and emits state:changed', () => {
  const store = createStore(createInitialState());
  let n = 0;
  store.events.on('state:changed', () => n++);
  store.update((s) => { s.economy.credits += 5; });
  assert.equal(store.get().economy.credits, 505);
  store.update((s) => ({ ...s, flags: { a: 1 } }));
  assert.equal(store.get().flags.a, 1);
  assert.equal(n, 2);
});

test('events off stops delivery', async () => {
  const { createEvents } = await import('../public/js/core/events.js');
  const e = createEvents(); let n = 0; const f = () => n++;
  e.on('x', f); e.emit('x'); e.off('x', f); e.emit('x');
  assert.equal(n, 1);
});

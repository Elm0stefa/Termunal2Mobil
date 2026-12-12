// Game state + store. DOM-free. Changing the shape REQUIRES bumping SAVE_SCHEMA + a migration.
import { createEvents } from './events.js';

export function createInitialState({ now = Date.now(), version = '0.1.0' } = {}) {
  return {
    meta: { createdAt: new Date(now).toISOString(), version },
    time: { ticks: 0, playTimeMs: 0 },
    economy: { credits: 500 },
    inventory: { items: [] },
    flags: {},
  };
}

export function createStore(initial, events = createEvents()) {
  let state = initial;
  return {
    events,
    get: () => state,
    // fn may mutate the draft in place or return a new state object.
    update(fn) {
      const result = fn(state);
      if (result !== undefined) state = result;
      events.emit('state:changed', state);
      return state;
    },
    replace(next) {
      state = next;
      events.emit('state:changed', state);
    },
  };
}

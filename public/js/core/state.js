// Game state + store. DOM-free. Changing the shape REQUIRES bumping SAVE_SCHEMA + a migration.
import { createEvents } from './events.js';
import { BALANCE } from '../data/balance.js';
import { DEFAULT_PLAYER } from './movement.js';
import { createDatum, deriveActorId, record } from './datum.js';

export function createInitialState({ now = Date.now(), version = '0.6.0' } = {}) {
  const state = {
    meta: { createdAt: new Date(now).toISOString(), version },
    time: { ticks: 0, playTimeMs: 0 },
    economy: { credits: BALANCE.START_CREDITS, lifetimeEarned: 0, lifetimeSpent: 0 },
    inventory: { capacity: BALANCE.START_CAPACITY, stacks: [] },
    shop: { reputation: BALANCE.START_REP, shelves: Array.from({ length: BALANCE.START_SLOTS }, () => null) },
    scavenge: { active: null },
    customers: { nextArrivalMs: BALANCE.START_ARRIVAL_MS, offers: [], nextOfferId: 1 },
    upgrades: { shelf: 0, stash: 0 },
    uplink: { active: null, lastId: null, connections: 0, terminal: null, channel: null },
    world: { discovered: [] },
    player: { ...DEFAULT_PLAYER },
    codex: { items: {} },
    stats: { itemsSold: 0, customersServed: 0, customersLost: 0, itemsScavenged: 0, runsCompleted: 0, offersAccepted: 0 },
    rng: { s: (now >>> 0) || 1 },
    log: [],
  };
  state.datum = createDatum({ actor: deriveActorId(state) });
  record(state, { kind: 'datum.genesis', subject: `actor:${state.datum.actor}` });
  return state;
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

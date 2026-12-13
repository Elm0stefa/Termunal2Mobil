import { createRng } from './rng.js';
import { stepScavenge } from './scavenge.js';
import { stepCustomers } from './customers.js';

// Advance the game by one step of dtMs. Returns UI effects ([{type,text,kind}]).
export function simulate(state, dtMs, { rng = createRng(state.rng) } = {}) {
  const fx = [];
  state.time.ticks += 1;
  state.time.playTimeMs += dtMs;
  stepScavenge(state, dtMs, { rng, fx });
  stepCustomers(state, dtMs, { rng });
  return fx;
}

import { runById } from '../data/scavenge.js';
import { itemsByRarity } from '../data/items.js';
import { free, addItem } from './inventory.js';
import { pushLog } from './log.js';
import { record } from './datum.js';

export function startRun(state, { runId }) {
  const run = runById(runId);
  if (!run) return { ok: false, error: 'Unknown run.' };
  if (state.scavenge.active) return { ok: false, error: 'A run is already in progress.' };
  if (state.economy.credits < run.fee) return { ok: false, error: 'Not enough credits for the fee.' };
  if (free(state) < 1) return { ok: false, error: 'Stash is full. Make room first.' };
  state.economy.credits -= run.fee;
  state.economy.lifetimeSpent += run.fee;
  state.scavenge.active = { runId, elapsedMs: 0, durationMs: run.durationMs };
  record(state, { kind: 'scavenge.dispatch', subject: 'location:scavenge_zone', data: { run: runId, via: (state.uplink && state.uplink.terminal) || null } });
  return { ok: true };
}

// System: advances the active run by dt. Pushes UI effects to fx.
export function stepScavenge(state, dtMs, { rng, fx = [] }) {
  const a = state.scavenge.active;
  if (!a) return;
  a.elapsedMs += dtMs;
  if (a.elapsedMs < a.durationMs) return;
  const run = runById(a.runId);
  state.scavenge.active = null;
  state.stats.runsCompleted += 1;
  const rolls = rng.int(run.rolls[0], run.rolls[1]);
  let got = 0, lost = 0;
  const names = [];
  for (let i = 0; i < rolls; i++) {
    const rarity = rng.weighted(run.table, (r) => r.weight).rarity;
    const item = rng.pick(itemsByRarity(rarity));
    if (addItem(state, item.id, 1) === 1) { got++; names.push(item.name); } else lost++;
  }
  state.stats.itemsScavenged += got;
  record(state, { kind: 'scavenge.return', subject: 'location:scavenge_zone', data: { run: a.runId, items: got } });
  let text = `${run.name} done: +${got} item${got === 1 ? '' : 's'}${names.length ? ' (' + names.join(', ') + ')' : ''}`;
  if (lost) text += `, ${lost} left behind (stash full)`;
  pushLog(state, 'scavenge', text);
  fx.push({ type: 'scavenge', text: `Recovered +${got} item${got === 1 ? '' : 's'} → INV` + (lost ? `, ${lost} lost: stash full` : ''), kind: lost ? 'warn' : 'info' });
}

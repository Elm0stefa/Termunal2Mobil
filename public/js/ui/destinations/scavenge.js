// Destination: Scavenge Zone (SZ-03). Crew dispatch, recovery progress, drone telemetry.
import { h } from '../dom.js';
import { mountRegions, panel } from '../live.js';
import { registerDestination } from '../uplink/registry.js';
import { RUNS, runById } from '../../data/scavenge.js';
import { money, seconds } from '../format.js';
import { startRun } from '../../core/scavenge.js';
import { free } from '../../core/inventory.js';

const lootHint = (run) => run.table.map((t) => `${t.rarity} ${t.weight}%`).join(' · ');

export function renderScavenge(container, ctx) {
  const root = h('div', { class: 'dest dest--scavenge', dataset: { dest: 'scavenge' } });
  container.append(root);
  let bar, remain, tele;
  const active = {
    sig: (s) => (s.scavenge.active ? s.scavenge.active.runId : ''),
    build(s) {
      const a = s.scavenge.active;
      if (!a) return panel('Recovery status', h('p', { class: 'hint' }, 'CREW STANDBY. Dispatch a crew below.'),
        h('ul', { class: 'telemetry' }, h('li', {}, 'DRONES: 3 docked'), h('li', {}, 'SIGNAL: nominal')));
      bar = h('div', { class: 'meter__fill', id: 'run-bar' });
      remain = h('span', { id: 'run-remain' });
      tele = h('li', { id: 'run-tele' });
      return panel('Recovery in progress',
        h('div', { class: 'meter-label' }, h('span', {}, runById(a.runId).name), remain),
        h('div', { class: 'meter' }, bar),
        h('ul', { class: 'telemetry' }, h('li', {}, 'DRONES: 3 deployed'), tele));
    },
    patch(s) {
      const a = s.scavenge.active;
      if (!a) return;
      const pct = Math.min(100, (a.elapsedMs / a.durationMs) * 100);
      bar.style.width = pct + '%';
      remain.textContent = seconds(a.durationMs - a.elapsedMs);
      tele.textContent = `SWEEP: ${Math.floor(pct)}% · recovered → INV on completion`;
    },
  };
  const cards = {
    sig: null,
    build() {
      return panel('Dispatch crew', h('ul', { class: 'list' }, RUNS.map((run) =>
        h('li', { class: 'card' },
          h('div', { class: 'card__top' }, h('span', { class: 'card__name' }, run.name), h('span', { class: 'card__meta' }, `${run.durationMs / 1000}s · ${run.fee ? money(run.fee) : 'free'}`)),
          h('div', { class: 'card__sub' }, run.desc),
          h('div', { class: 'card__sub' }, `${run.rolls[0]}-${run.rolls[1]} finds · ${lootHint(run)}`),
          h('div', { class: 'btns' }, h('button', { class: 'btn btn--primary', type: 'button', dataset: { run: run.id }, onclick: () => ctx.act(startRun, { runId: run.id }) }, 'Dispatch'))))));
    },
    patch(s, el) {
      const busy = !!s.scavenge.active;
      for (const b of el.querySelectorAll('[data-run]')) {
        const run = runById(b.dataset.run);
        b.disabled = busy || s.economy.credits < run.fee || free(s) < 1;
      }
    },
  };
  return mountRegions(ctx, root, [active, cards]);
}

export default registerDestination({ id: 'scavenge', render: renderScavenge });

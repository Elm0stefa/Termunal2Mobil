import { h } from '../dom.js';
import { mountRegions, panel } from '../live.js';
import { RUNS, runById } from '../../data/scavenge.js';
import { money, seconds } from '../format.js';
import { startRun } from '../../core/scavenge.js';
import { free } from '../../core/inventory.js';

const lootHint = (run) => run.table.map((t) => `${t.rarity} ${t.weight}%`).join(' · ');

export default {
  id: 'scavenge',
  label: 'Scavenge',
  icon: '◈',
  render(container, ctx) {
    let bar, remain;
    const active = {
      sig: (s) => (s.scavenge.active ? s.scavenge.active.runId : ''),
      build(s) {
        const a = s.scavenge.active;
        if (!a) return panel('Current run', h('p', { class: 'hint' }, 'Idle. Pick a run below.'));
        bar = h('div', { class: 'meter__fill', id: 'run-bar' });
        remain = h('span', { id: 'run-remain' });
        return panel('Current run', h('div', { class: 'meter-label' }, h('span', {}, runById(a.runId).name), remain), h('div', { class: 'meter' }, bar));
      },
      patch(s) {
        const a = s.scavenge.active;
        if (!a) return;
        bar.style.width = Math.min(100, (a.elapsedMs / a.durationMs) * 100) + '%';
        remain.textContent = seconds(a.durationMs - a.elapsedMs);
      },
    };
    const cards = {
      sig: null,
      build() {
        return panel('Runs', h('ul', { class: 'list' }, RUNS.map((run) =>
          h('li', { class: 'card' },
            h('div', { class: 'card__top' }, h('span', { class: 'card__name' }, run.name), h('span', { class: 'card__meta' }, `${run.durationMs / 1000}s · ${run.fee ? money(run.fee) : 'free'}`)),
            h('div', { class: 'card__sub' }, run.desc),
            h('div', { class: 'card__sub' }, `${run.rolls[0]}-${run.rolls[1]} finds · ${lootHint(run)}`),
            h('div', { class: 'btns' }, h('button', { class: 'btn btn--primary', type: 'button', dataset: { run: run.id }, onclick: () => ctx.act(startRun, { runId: run.id }) }, 'Start'))))));
      },
      patch(s, el) {
        const busy = !!s.scavenge.active;
        for (const b of el.querySelectorAll('[data-run]')) {
          const run = runById(b.dataset.run);
          b.disabled = busy || s.economy.credits < run.fee || free(s) < 1;
        }
      },
    };
    return mountRegions(ctx, container, [active, cards]);
  },
};

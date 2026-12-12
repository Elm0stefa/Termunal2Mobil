import { h } from '../dom.js';
import { formatCredits, formatDuration } from '../format.js';
import { GAME_VERSION } from '../../config.js';

export default {
  id: 'stats',
  label: 'Stats',
  icon: '▥',
  render(container, ctx) {
    const rows = {};
    const row = (k, label) => {
      rows[k] = h('dd', {}, '');
      return [h('dt', {}, label), rows[k]];
    };
    container.append(
      h('section', { class: 'panel' },
        h('header', { class: 'panel__head' }, h('span', { class: 'panel__title' }, 'Stats')),
        h('dl', { class: 'kv' },
          row('credits', 'Credits'), row('play', 'Play time'), row('created', 'Save created'),
          row('ver', 'Game version'), row('clock', 'Clock'))));
    const update = () => {
      const s = ctx.store.get();
      rows.credits.textContent = formatCredits(s.economy.credits);
      rows.play.textContent = formatDuration(s.time.playTimeMs);
      rows.created.textContent = new Date(s.meta.createdAt).toLocaleString();
      rows.ver.textContent = GAME_VERSION;
      rows.clock.textContent = ctx.clock.isRunning() ? 'RUNNING' : 'PAUSED';
    };
    update();
    const off = ctx.store.events.on('state:changed', update);
    const off2 = ctx.events.on('clock:changed', update);
    return () => { off(); off2(); };
  },
};

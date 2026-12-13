import { h } from '../dom.js';
import { panel } from '../live.js';
import { formatCredits, formatDuration } from '../format.js';
import { GAME_VERSION } from '../../config.js';

export default {
  id: 'stats',
  label: 'Stats',
  icon: '▥',
  render(container, ctx) {
    const rows = {};
    const row = (k, label) => { rows[k] = h('dd', { id: 'stat-' + k }, ''); return [h('dt', {}, label), rows[k]]; };
    container.append(
      panel('Business',
        h('dl', { class: 'kv' },
          row('credits', 'Credits'), row('rep', 'Reputation'), row('sold', 'Items sold'), row('served', 'Customers served'), row('lost', 'Customers lost'),
          row('earned', 'Lifetime earned'), row('spent', 'Lifetime spent'), row('runs', 'Runs completed'), row('found', 'Items scavenged'), row('offers', 'Offers accepted'))),
      panel('System',
        h('dl', { class: 'kv' }, row('play', 'Play time'), row('created', 'Save created'), row('ver', 'Game version'), row('clock', 'Clock'))));
    const update = () => {
      const s = ctx.store.get();
      rows.credits.textContent = formatCredits(s.economy.credits);
      rows.rep.textContent = `${s.shop.reputation}/100`;
      rows.sold.textContent = s.stats.itemsSold;
      rows.served.textContent = s.stats.customersServed;
      rows.lost.textContent = s.stats.customersLost;
      rows.earned.textContent = formatCredits(s.economy.lifetimeEarned);
      rows.spent.textContent = formatCredits(s.economy.lifetimeSpent);
      rows.runs.textContent = s.stats.runsCompleted;
      rows.found.textContent = s.stats.itemsScavenged;
      rows.offers.textContent = s.stats.offersAccepted;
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

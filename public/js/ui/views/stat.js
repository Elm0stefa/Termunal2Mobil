import { h } from '../dom.js';
import { panel } from '../live.js';
import { formatCredits, formatDuration, seconds } from '../format.js';
import { runById } from '../../data/scavenge.js';
import { locationById } from '../../data/locations.js';
import { BALANCE } from '../../data/balance.js';
import { used } from '../../core/inventory.js';
import { activeLocation } from '../../core/uplink.js';

const MAX_SLOTS = BALANCE.START_SLOTS + BALANCE.SHELF_UPGRADE.max;

export default {
  id: 'stat',
  label: 'STAT',
  icon: '◧',
  render(container, ctx) {
    const cells = {};
    const row = (k, label) => { cells[k] = h('dd', { id: 'stat-' + k }); return [h('dt', {}, label), cells[k]]; };
    cells.credits = h('span', { class: 'big amber', id: 'stat-credits' });
    const repFill = h('div', { class: 'meter__fill' });
    const repText = h('span', { id: 'stat-rep' });
    container.append(
      h('div', { class: 'page-title' }, h('span', {}, 'STATUS'), h('span', {}, 'T2M-OS')),
      panel('Operator',
        h('div', { class: 'meter-label' }, h('span', { class: 'dim' }, 'CREDITS'), cells.credits),
        h('div', { class: 'meter-label' }, h('span', { class: 'dim' }, 'REPUTATION'), repText),
        h('div', { class: 'meter', role: 'progressbar', 'aria-label': 'Reputation' }, repFill),
        h('dl', { class: 'kv' }, row('play', 'Play time'))),
      panel('Financials', h('dl', { class: 'kv' }, row('earned', 'Lifetime earned'), row('spent', 'Lifetime spent'), row('net', 'Net'))),
      panel('Progression', h('dl', { class: 'kv' }, row('slots', 'Listing slots'), row('cap', 'Stash'), row('upg', 'Upgrades (slot/stash)'))),
      panel('Operations', h('dl', { class: 'kv' }, row('run', 'Scavenge run'), row('listed', 'Listings stocked'), row('offers', 'Pending offers'), row('link', 'Uplink'), row('last', 'Last link'))),
      panel('Counters', h('dl', { class: 'kv' },
        row('sold', 'Items sold'), row('served', 'Clients served'), row('lost', 'Clients lost'), row('runs', 'Runs completed'), row('found', 'Items recovered'), row('acc', 'Offers accepted'), row('conn', 'Connections'))),
      panel('System', h('dl', { class: 'kv' }, row('clock', 'Clock'))));
    const update = () => {
      const s = ctx.store.get();
      const set = (k, v) => { cells[k].textContent = v; };
      set('credits', formatCredits(s.economy.credits));
      repText.textContent = `${s.shop.reputation}/100`;
      repFill.style.width = s.shop.reputation + '%';
      set('play', formatDuration(s.time.playTimeMs));
      set('earned', formatCredits(s.economy.lifetimeEarned));
      set('spent', formatCredits(s.economy.lifetimeSpent));
      const net = s.economy.lifetimeEarned - s.economy.lifetimeSpent;
      set('net', (net < 0 ? '-' : '+') + formatCredits(Math.abs(net)));
      set('slots', `${s.shop.shelves.length}/${MAX_SLOTS}`);
      set('cap', `${used(s)}/${s.inventory.capacity}`);
      set('upg', `${s.upgrades.shelf} / ${s.upgrades.stash}`);
      const a = s.scavenge.active;
      set('run', a ? `${runById(a.runId).name} · ${seconds(a.durationMs - a.elapsedMs)}` : 'idle');
      set('listed', `${s.shop.shelves.filter(Boolean).length}/${s.shop.shelves.length}`);
      set('offers', String(s.customers.offers.length));
      const loc = activeLocation(s);
      set('link', loc ? `${loc.code} CONNECTED` : 'NONE');
      const last = s.uplink && s.uplink.lastId ? locationById(s.uplink.lastId) : null;
      set('last', last ? last.code : '—');
      set('sold', s.stats.itemsSold); set('served', s.stats.customersServed); set('lost', s.stats.customersLost);
      set('runs', s.stats.runsCompleted); set('found', s.stats.itemsScavenged); set('acc', s.stats.offersAccepted);
      set('conn', s.uplink ? s.uplink.connections : 0);
      set('clock', ctx.clock.isRunning() ? 'RUNNING' : 'HALTED');
    };
    update();
    const off = ctx.store.events.on('state:changed', update);
    const off2 = ctx.events.on('clock:changed', update);
    return () => { off(); off2(); };
  },
};

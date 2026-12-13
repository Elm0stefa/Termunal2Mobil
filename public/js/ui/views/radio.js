import { h, clear } from '../dom.js';
import { panel } from '../live.js';
import { listNetworks, activeLocation, disconnect } from '../../core/uplink.js';
import { getDestination } from '../uplink/registry.js';
import '../destinations/scavenge.js';
import '../destinations/shop.js';

const STATUS = { connected: ['CONNECTED', 'ok'], available: ['AVAILABLE', 'ok'], locked: ['NO ROUTE', 'warn'], unknown: ['UNKNOWN', ''] };

export default {
  id: 'radio',
  label: 'RADIO',
  icon: '≋',
  render(container, ctx) {
    const host = h('div', { class: 'region', id: 'radio-host' });
    container.append(host);
    let switching = false;
    let cleanup = null;
    let lastSig;

    const directory = (s, { current } = {}) => {
      const nets = listNetworks(s);
      return panel(current ? 'Switch network' : 'Network directory',
        current ? h('div', { class: 'btns' }, h('button', { class: 'btn', type: 'button', id: 'btn-back', onclick: () => { switching = false; build(); } }, 'Back')) : null,
        h('p', { class: 'hint' }, current ? `Linked: ${current.code}. Pick another network to switch.` : 'LINK: NONE. Pick a network to open an uplink.'),
        h('ul', { class: 'list', id: 'directory' }, nets.map((l) => {
          const [txt, kind] = STATUS[l.status];
          const here = l.status === 'connected';
          const disabled = l.status === 'locked' || here;
          return h('li', { class: 'card dir__row', dataset: { net: l.id, status: l.status } },
            h('div', { class: 'region', style: 'gap:4px' },
              h('div', { class: 'dir__id' }, h('span', { class: 'dir__code' }, l.code), h('span', { class: 'card__name' }, l.name)),
              h('div', { class: 'dir__freq' }, `${l.freq} MHz · ${l.type}`),
              l.status === 'locked' ? h('div', { class: 'card__sub warn' }, (l.requires && l.requires.note) || 'No route.') : null,
              h('div', {}, h('span', { class: 'tag' + (kind ? ' tag--' + kind : '') }, txt))),
            h('button', { class: 'btn btn--primary', type: 'button', disabled, dataset: { connect: l.id }, onclick: () => {
              if (here) return;
              switching = false;
              ctx.uplink.request(l.id);
            } }, 'Connect'));
        })));
    };

    function build() {
      const s = ctx.store.get();
      if (cleanup) { cleanup(); cleanup = null; }
      clear(host);
      const loc = activeLocation(s);
      if (!loc || switching) { host.append(directory(s, { current: loc })); return; }
      const dest = getDestination(loc.destination);
      host.append(
        h('div', { class: 'dest-bar', dataset: { link: loc.id } },
          h('div', { class: 'dest-bar__id' }, h('span', { class: 'dest-bar__code' }, `LINK ${loc.code} · ${loc.freq} MHz`), h('span', { class: 'dest-bar__name' }, loc.name.toUpperCase())),
          h('div', { class: 'dest-bar__btns' },
            h('button', { class: 'btn', type: 'button', id: 'btn-switch', onclick: () => { switching = true; build(); } }, 'Switch'),
            h('button', { class: 'btn btn--danger', type: 'button', id: 'btn-disconnect', onclick: () => ctx.act(disconnect) }, 'Disconnect'))));
      const body = h('div', { class: 'region', id: 'dest-body' });
      host.append(body);
      if (dest) cleanup = dest.render(body, ctx);
      else body.append(panel('No interface', h('p', { class: 'hint' }, 'This node has no registered interface.')));
    }

    const sigOf = (s) => (s.uplink && s.uplink.active) + '|' + JSON.stringify(listNetworks(s).map((l) => l.status));
    build();
    lastSig = sigOf(ctx.store.get());
    const off = ctx.store.events.on('state:changed', (s) => {
      const sig = sigOf(s);
      if (sig !== lastSig) { lastSig = sig; switching = false; build(); }
    });
    return () => { off(); if (cleanup) cleanup(); };
  },
};

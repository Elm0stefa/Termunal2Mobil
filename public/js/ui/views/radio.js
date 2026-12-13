import { h, clear } from '../dom.js';
import { panel } from '../live.js';
import { listNetworks, linkInfo, disconnect } from '../../core/uplink.js';
import { routeTo } from '../../core/terminals.js';
import { TERMINALS } from '../../data/terminals.js';
import { terminalGlyph } from '../terminals/panel.js';
import { renderPlaceholder } from '../destinations/placeholder.js';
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
        h('p', { class: 'hint' }, current ? `Linked: ${current.terminal.code}›${current.channel.code}. Pick another network to switch.` : 'LINK: NONE. A link needs a Neural Terminal within range.'),
        h('ul', { class: 'list', id: 'directory' }, nets.map((l) => {
          const [txt, kind] = STATUS[l.status];
          const here = l.status === 'connected';
          const route = l.status === 'available' ? routeTo(s, l.id) : null;
          const offer = TERMINALS.find((t) => t.channels.some((c) => c.location === l.id));
          const disabled = l.status === 'locked' || here || !route;
          return h('li', { class: 'card dir__row', dataset: { net: l.id, status: l.status, route: route ? route.terminal.id : '' } },
            h('div', { class: 'region', style: 'gap:4px' },
              h('div', { class: 'dir__id' }, h('span', { class: 'dir__code' }, l.code), h('span', { class: 'card__name' }, l.name)),
              h('div', { class: 'dir__freq' }, `${l.freq} MHz · ${l.type}`),
              l.status === 'locked' ? h('div', { class: 'card__sub warn' }, (l.requires && l.requires.note) || 'No route.') : null,
              h('div', {}, h('span', { class: 'tag' + (kind ? ' tag--' + kind : '') }, txt))),
            l.status === 'available' && !route && offer
              ? h('button', { class: 'btn btn--primary', type: 'button', dataset: { locate: offer.id }, onclick: () => { location.hash = `#/map/${offer.area}/${offer.id}`; } }, `Locate ${offer.code}`)
              : h('button', { class: 'btn btn--primary', type: 'button', disabled, dataset: { connect: l.id }, onclick: () => {
                if (here || !route) return;
                switching = false;
                ctx.uplink.request(l.id);
              } }, 'Connect'));
        })));
    };

    function build() {
      const s = ctx.store.get();
      if (cleanup) { cleanup(); cleanup = null; }
      clear(host);
      const li = linkInfo(s);
      if (!li || switching) { host.append(directory(s, { current: li })); return; }
      const { terminal, channel, location: loc } = li;
      const dest = getDestination(channel.iface);
      host.append(
        h('div', { class: 'dest-bar', dataset: { link: loc ? loc.id : channel.id, terminal: terminal.id, channel: channel.id } },
          h('div', { class: 'dest-bar__lead' },
            h('span', { class: 'dest-bar__glyph' }, terminalGlyph(30)),
            h('div', { class: 'dest-bar__id' },
              h('span', { class: 'dest-bar__code' }, `${terminal.code} · ${terminal.name.toUpperCase()} › ${channel.code} · ◉ LINKED`),
              h('span', { class: 'dest-bar__name' }, channel.label.toUpperCase()))),
          h('div', { class: 'dest-bar__btns' },
            h('button', { class: 'btn', type: 'button', id: 'btn-switch', onclick: () => { switching = true; build(); } }, 'Switch'),
            h('button', { class: 'btn btn--danger', type: 'button', id: 'btn-disconnect', onclick: () => ctx.act(disconnect) }, 'Disconnect'))));
      const body = h('div', { class: 'region', id: 'dest-body' });
      host.append(body);
      if (dest) cleanup = dest.render(body, ctx);
      else cleanup = renderPlaceholder(body, ctx, li);
    }

    const sigOf = (s) => `${s.uplink.terminal}|${s.uplink.channel}|` + JSON.stringify(listNetworks(s).map((l) => { const r = routeTo(s, l.id); return [l.status, r ? r.terminal.id : '']; }));
    build();
    lastSig = sigOf(ctx.store.get());
    const off = ctx.store.events.on('state:changed', (s) => {
      const sig = sigOf(s);
      if (sig !== lastSig) { lastSig = sig; switching = false; build(); }
    });
    return () => { off(); if (cleanup) cleanup(); };
  },
};

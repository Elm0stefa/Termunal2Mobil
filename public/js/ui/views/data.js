import { h } from '../dom.js';
import { mountRegions, panel } from '../live.js';
import { ITEMS } from '../../data/items.js';
import { money, formatDuration } from '../format.js';
import { listNetworks } from '../../core/uplink.js';

const CATS = ['all', 'junk', 'component', 'gadget', 'data'];
const STATUS_TAG = { connected: ['CONNECTED', 'ok'], available: ['AVAILABLE', 'ok'], locked: ['NO ROUTE', 'warn'], unknown: ['UNKNOWN', ''] };

export default {
  id: 'data',
  label: 'DATA',
  icon: '▦',
  render(container, ctx) {
    let filter = 'all';
    const codex = {
      sig: (s) => filter + JSON.stringify(s.codex ? s.codex.items : {}),
      build(s) {
        const known = (s.codex && s.codex.items) || {};
        const n = Object.keys(known).length;
        const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Category filter' }, CATS.map((c) =>
          h('button', { class: 'chip' + (c === filter ? ' is-on' : ''), type: 'button', dataset: { filter: c }, 'aria-pressed': String(c === filter),
            onclick: () => { filter = c; ctx.store.events.emit('state:changed', ctx.store.get()); } }, c)));
        const pool = filter === 'all' ? [...ITEMS.filter((i) => known[i.id]), ...ITEMS.filter((i) => !known[i.id])] : ITEMS.filter((i) => known[i.id] && i.category === filter);
        const cards = pool.map((i) => {
          const e = known[i.id];
          if (!e) return h('li', { class: "card codex--unknown", dataset: { codex: 'unknown' } },
            h('div', { class: 'card__top' }, h('span', { class: 'card__name' }, 'UNKNOWN SIGNATURE'), h('span', { class: 'card__meta' }, '??? · ¤???')));
          return h('li', { class: 'card', dataset: { codex: i.id } },
            h('div', { class: 'card__top' }, h('span', { class: 'card__name r-' + i.rarity }, i.name), h('span', { class: 'card__meta' }, money(i.base))),
            h('div', { class: 'card__sub' }, `${i.category} · ${i.rarity}`),
            h('div', {}, i.desc),
            h('div', { class: 'card__sub' }, `FIRST SEEN ${formatDuration(e.firstSeenMs)} · FOUND ×${e.found}`));
        });
        return panel('Item codex',
          h('div', { class: 'meter-label' }, h('span', { class: 'dim' }, 'CATALOGUE'), h('span', { id: 'codex-known' }, `KNOWN ${n}/${ITEMS.length}`)),
          chips,
          cards.length ? h('ul', { class: 'list', id: 'codex-list' }, cards) : h('p', { class: 'hint' }, 'No entries in this category yet.'));
      },
    };
    const locs = {
      sig: (s) => JSON.stringify(listNetworks(s).map((l) => [l.id, l.status])),
      build(s) {
        return panel('Locations', h('ul', { class: 'list', id: 'loc-list' }, listNetworks(s).map((l) => {
          const [txt, kind] = STATUS_TAG[l.status] || STATUS_TAG.unknown;
          return h('li', { class: 'card', dataset: { loc: l.id } },
            h('div', { class: 'card__top' }, h('span', { class: 'card__name' }, `${l.code} · ${l.name}`), h('span', { class: 'tag' + (kind ? ' tag--' + kind : '') }, txt)),
            h('div', { class: 'card__sub' }, `${l.type} · ${l.sector.replace(/_/g, ' ')} · ${l.freq} MHz`),
            h('div', {}, l.desc));
        })));
      },
    };
    return mountRegions(ctx, container, [codex, locs]);
  },
};

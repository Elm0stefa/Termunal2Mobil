import { h, clear } from '../dom.js';
import { mountMap, coordText } from '../map/mapview.js';
import { locationById } from '../../data/locations.js';
import { locationStatus } from '../../core/uplink.js';

const STATUS_TEXT = { connected: 'CONNECTED', available: 'AVAILABLE', locked: 'NO ROUTE', unknown: 'UNKNOWN SIGNAL' };
const SECTOR_NAMES = {
  collapse_ring: 'COLLAPSE RING', market_spine: 'MARKET SPINE', pump_works: 'PUMP WORKS', spire: 'SPIRE', archive: 'ARCHIVE',
};

export default {
  id: 'map',
  label: 'MAP',
  icon: '⌗',
  render(container, ctx) {
    let selected = null;
    let cardSig = null;

    const mapHost = h('div', { class: 'mapview__map' });
    const card = h('aside', { class: 'mapview__card', 'aria-live': 'polite' });
    const root = h('div', { class: 'mapview', 'data-has-selection': 'false' }, mapHost, card);
    container.append(root);

    const getState = () => ctx.store.get();

    const buildCard = (s) => {
      clear(card);
      if (!selected) {
        card.append(
          h('div', { class: 'mapcard__empty' },
            h('div', { class: 'mapcard__kicker' }, '[ NO SIGNAL SELECTED ]'),
            h('p', {}, 'Tap a marker to read its signal. Drag to pan, pinch or scroll to zoom.')));
        return;
      }
      const l = locationById(selected);
      const st = locationStatus(s, selected);
      const unknown = st === 'unknown';
      const active = st === 'connected';
      const title = unknown ? 'UNKNOWN SIGNAL' : l.name;
      const code = unknown ? l.code.replace(/-.*/, '-??') : l.code;

      const head = h('header', { class: 'mapcard__head' },
        h('div', { class: 'mapcard__titles' },
          h('div', { class: 'mapcard__kicker' }, `[ ${code} ]`),
          h('h2', { class: 'mapcard__name' }, title)),
        h('button', { class: 'mapcard__close', type: 'button', 'aria-label': 'Deselect', onclick: () => api.select(null, true) }, '✕'));

      const kv = h('dl', { class: 'mapcard__kv' },
        h('dt', {}, 'TYPE'), h('dd', {}, unknown ? '???' : l.type.toUpperCase()),
        h('dt', {}, 'SECTOR'), h('dd', {}, unknown ? 'UNRESOLVED' : (SECTOR_NAMES[l.sector] || l.sector.toUpperCase())),
        h('dt', {}, 'STATUS'), h('dd', { class: `mapcard__status mapcard__status--${st}` }, STATUS_TEXT[st]),
        h('dt', {}, 'COORDS'), h('dd', {}, coordText(l.pos)),
        h('dt', {}, 'FREQ'), h('dd', {}, unknown ? '???.??' : `${l.freq} MHz`));

      const desc = h('p', { class: 'mapcard__desc' }, unknown ? (l.requires?.note || 'Signal not resolved.') : l.desc);
      const services = !unknown && l.services.length
        ? h('ul', { class: 'mapcard__services' }, l.services.map((x) => h('li', {}, x))) : null;

      let action;
      if (active) {
        action = h('div', { class: 'mapcard__action' },
          h('div', { class: 'mapcard__connected' }, '● CONNECTED'),
          h('button', { class: 'mapcard__btn', type: 'button', onclick: () => { location.hash = '#/radio'; } }, 'OPEN RADIO'));
      } else {
        let reason = null;
        let disabled = false;
        let label = 'ESTABLISH UPLINK';
        if (!ctx.uplink) { disabled = true; label = 'UPLINK OFFLINE'; }
        else if (st === 'unknown') { disabled = true; reason = l.requires?.note || 'Signal not resolved.'; }
        else if (st === 'locked') { disabled = true; reason = l.requires?.note || 'No uplink route.'; }
        action = h('div', { class: 'mapcard__action' },
          h('button', {
            class: 'mapcard__btn mapcard__btn--primary', type: 'button', disabled: disabled || null,
            onclick: () => { if (!disabled) ctx.uplink.request(selected); },
          }, label),
          reason ? h('div', { class: 'mapcard__reason' }, reason) : null);
      }
      card.append(...[head, kv, desc, services, action].filter(Boolean));
    };

    const sigOf = (s) => {
      if (!selected) return 'none';
      return `${selected}|${locationStatus(s, selected)}|${ctx.uplink ? 1 : 0}`;
    };
    const syncCard = () => {
      const s = getState();
      const sig = sigOf(s);
      if (sig === cardSig) return;
      cardSig = sig;
      root.dataset.hasSelection = selected ? 'true' : 'false';
      root.dataset.selected = selected || '';
      buildCard(s);
    };

    const api = {
      select(id, fromCard) {
        selected = id;
        if (fromCard) map.select(id);
        syncCard();
      },
    };
    const map = mountMap(mapHost, {
      getState,
      selectedId: null,
      onSelect: (id) => { selected = id; syncCard(); },
    });
    syncCard();

    const off = ctx.store.events.on('state:changed', () => { map.refresh(); syncCard(); });
    return () => { off(); map.destroy(); root.remove(); };
  },
};

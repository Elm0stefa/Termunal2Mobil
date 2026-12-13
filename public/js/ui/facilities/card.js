// Facility interaction card (hosted by the interior map's compact card).
// Handlers are keyed by FACILITY_TYPES[type].interaction and reuse existing systems only.
import { h } from '../dom.js';
import { mountRegions } from '../live.js';
import { INTERIORS } from '../../data/interiors/index.js';
import { facilityType } from '../../data/facilities.js';
import { itemById } from '../../data/items.js';
import { runById } from '../../data/scavenge.js';
import { scrapItem, scrapValue, used } from '../../core/inventory.js';
import { money, seconds } from '../format.js';
import { terminalById } from '../../data/terminals.js';
import { inRange } from '../../core/terminals.js';

export function findFacility(id) {
  for (const interior of Object.values(INTERIORS)) {
    const f = interior.facilities.find((x) => x.id === id);
    if (f) return f;
  }
  return null;
}

const btn = (label, onclick, attrs = {}) => h('button', { class: 'btn btn--primary', type: 'button', onclick, ...attrs }, label);
const line = (k, v, id) => [h('dt', {}, k), h('dd', id ? { id } : {}, v)];
const kv = (...rows) => h('dl', { class: 'kv' }, rows.flat());
// Uplink buttons point at the facility's physical Neural Terminal: link directly when in range, else locate it.
function terminalBtn(ctx, tid, act) {
  const t = terminalById(tid);
  const go = () => {
    if (inRange(ctx.store.get(), tid)) ctx.uplink.requestTerminal(tid);
    else location.hash = `#/map/${t.area}/${tid}`;
  };
  return {
    sig: (s) => (inRange(s, tid) ? '1' : '0') + (s.uplink.terminal || ''),
    build: (s) => h('div', { class: 'btns' },
      btn(inRange(s, tid) ? `LINK ${t.channels[0].code}` : `LOCATE ${t.code}`, go, { dataset: { facAct: act } })),
  };
}
const openInv = () => { location.hash = '#/inv'; };

const junkStacks = (s) => s.inventory.stacks
  .map((st) => ({ st, item: itemById(st.itemId) }))
  .filter((x) => x.item && x.item.category === 'junk');

const HANDLERS = {
  shop(ctx) {
    const stats = {
      sig: (s) => `${s.shop.shelves.filter(Boolean).length}/${s.shop.shelves.length}|${s.customers.offers.length}|${s.shop.reputation}`,
      build(s) {
        return kv(
          line('LISTINGS', `${s.shop.shelves.filter(Boolean).length}/${s.shop.shelves.length} stocked`),
          line('PENDING OFFERS', String(s.customers.offers.length)),
          line('REPUTATION', `${s.shop.reputation}/100`));
      },
    };
    return [stats, terminalBtn(ctx, 'nt_kestrel', 'uplink-shop')];
  },
  storage(ctx) {
    let fill, text;
    return [{
      sig: null,
      build() {
        fill = h('div', { class: 'meter__fill' });
        text = h('span', {});
        return [
          h('div', { class: 'meter-label' }, h('span', { class: 'dim' }, 'STASH'), text),
          h('div', { class: 'meter', role: 'progressbar', 'aria-label': 'Stash usage' }, fill),
          h('div', { class: 'btns' }, btn('OPEN INV', openInv, { dataset: { facAct: 'open-inv' } })),
        ];
      },
      patch(s) {
        const u = used(s);
        text.textContent = `${u}/${s.inventory.capacity}`;
        fill.style.width = `${Math.min(100, (u / s.inventory.capacity) * 100)}%`;
      },
    }];
  },
  recycling(ctx) {
    let hint, scrapBtn;
    return [{
      sig: null,
      build() {
        hint = h('p', { class: 'hint' });
        scrapBtn = btn('SCRAP ALL JUNK', () => {
          for (const { st } of junkStacks(ctx.store.get())) ctx.act(scrapItem, { itemId: st.itemId, qty: st.qty });
        }, { dataset: { facAct: 'scrap-junk' } });
        return [hint, h('div', { class: 'btns' }, scrapBtn, btn('OPEN INV', openInv, { dataset: { facAct: 'open-inv' } }))];
      },
      patch(s) {
        const junk = junkStacks(s);
        const total = junk.reduce((n, x) => n + scrapValue(x.item) * x.st.qty, 0);
        const qty = junk.reduce((n, x) => n + x.st.qty, 0);
        hint.textContent = qty ? `${qty} junk in stash · pays ${money(total)}` : 'No junk in the stash.';
        scrapBtn.disabled = qty === 0;
      },
    }];
  },
  smelter() {
    return [{
      sig: null,
      build: () => [h('div', { class: 'tag tag--warn', dataset: { facStatus: 'offline' } }, 'OFFLINE — furnace cold'), h('p', { class: 'hint' }, 'No operator interface here. Furnace control: NT-0630 Cinder (local channel FC-01).')],
    }];
  },
  scavenging(ctx) {
    let bar, remain;
    return [{
      sig: (s) => (s.scavenge.active ? s.scavenge.active.runId : ''),
      build(s) {
        const a = s.scavenge.active;
        const body = [];
        if (a) {
          bar = h('div', { class: 'meter__fill' });
          remain = h('span', {});
          body.push(h('div', { class: 'meter-label' }, h('span', {}, `RUN: ${runById(a.runId).name}`), remain), h('div', { class: 'meter' }, bar));
        } else { bar = remain = null; body.push(h('p', { class: 'hint' }, 'CREW STANDBY. No run active.')); }
        return body;
      },
      patch(s) {
        const a = s.scavenge.active;
        if (!a || !bar) return;
        bar.style.width = `${Math.min(100, (a.elapsedMs / a.durationMs) * 100)}%`;
        remain.textContent = seconds(a.durationMs - a.elapsedMs);
      },
    }, terminalBtn(ctx, 'nt_magpie', 'uplink-scav')];
  },
};

// container: element to fill. Returns cleanup.
export function renderFacilityCard(container, facilityId, ctx) {
  const fac = findFacility(facilityId);
  const type = fac && facilityType(fac.type);
  const handler = type && HANDLERS[type.interaction];
  const root = h('div', { class: 'facard', dataset: { facard: facilityId, interaction: type ? type.interaction : '' } });
  container.append(root);
  if (!handler) {
    root.append(h('p', { class: 'hint' }, 'No interface available.'));
    return () => root.remove();
  }
  const off = mountRegions(ctx, root, handler(ctx));
  return () => { off(); root.remove(); };
}

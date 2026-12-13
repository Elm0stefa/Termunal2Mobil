import { h, clear } from '../dom.js';
import { mountMap, coordText } from '../map/mapview.js';
import { mountInterior } from '../map/interior.js';
import { SPINE_FIT_PAD, ZOOM_MS, FADE_MS, reducedMotion, wait } from '../map/transition.js';
import { locationById } from '../../data/locations.js';
import { SECTORS } from '../../data/map.js';
import { spineById, accessById } from '../../data/spines.js';
import { interiorById } from '../../data/interiors/index.js';
import { facilityType } from '../../data/facilities.js';
import { locationStatus } from '../../core/uplink.js';
import { DEFAULT_PLAYER, canEnter, enterSpine, exitSpine, moveTo, playerLocation } from '../../core/movement.js';

// "Macro request" memory: once the player asks for the megastructure (Back / Exit) the MAP tab stops auto-opening the
// interior for the rest of the session (module state resets on reload).
let macroRequested = false;

const STATUS_TEXT = { connected: 'CONNECTED', available: 'AVAILABLE', locked: 'NO ROUTE', unknown: 'UNKNOWN SIGNAL' };
const SECTOR_NAMES = {
  collapse_ring: 'COLLAPSE RING', market_spine: 'MARKET SPINE', pump_works: 'PUMP WORKS', spire: 'SPIRE', archive: 'ARCHIVE',
};

const cardModule = () => import('../facilities/card.js').then((m) => m.renderFacilityCard).catch(() => null);
const rectOfSpine = (spine) => SECTORS.find((x) => x.id === spine.sectorId).rect;
const cap = (t) => String(t || '').toUpperCase();

export default {
  id: 'map',
  label: 'MAP',
  icon: '⌗',
  render(container, ctx) {
    const getState = () => ctx.store.get();
    const param = ctx.routeParam ? ctx.routeParam() : (location.hash.split('/')[2] ?? '');
    const route = String(param || '').split(/[?#]/)[0];

    // which area do we show?
    let spineId = route && spineById(route) ? route : null;
    if (!spineId && !route && !macroRequested) {
      const p = getState().player || DEFAULT_PLAYER;
      if (p.area !== 'macro' && spineById(p.area)) {
        spineId = p.area;
        history.replaceState(null, '', `#/map/${spineId}`);
      }
    }

    let sel = null;           // macro: location|access|region|corridor; interior: facility|gate
    let cardSig = null;
    let compactSig = null;
    let dead = false;
    let busy = false;
    let facCleanup = null;
    let macro = null, inter = null, layerM = null, layerI = null;

    const stage = h('div', { class: 'mapview__map' });
    const compact = h('aside', { class: 'mapview__compact', 'aria-live': 'polite', hidden: true });
    stage.append(compact);
    const card = h('aside', { class: 'mapview__card', 'aria-live': 'polite' });
    const root = h('div', { class: 'mapview', 'data-has-selection': 'false', 'data-selected-kind': '', 'data-selected': '', 'data-area': spineId ? 'interior' : 'macro' }, stage, card);
    container.append(root);
    const newLayer = (cls = '') => { const l = h('div', { class: `mapview__layer ${cls}` }); stage.insertBefore(l, compact); return l; };

    // ---------------- location info card (unchanged M1.1 behaviour) ----------------
    const locId = () => (sel && sel.kind === 'location' ? sel.id : null);
    const buildCard = (s) => {
      clear(card);
      const selected = locId();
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
        h('button', { class: 'mapcard__close', type: 'button', 'aria-label': 'Deselect', onclick: () => select(null, true) }, '✕'));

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
    const syncCard = () => {
      const s = getState();
      const id = locId();
      const sig = id ? `${id}|${locationStatus(s, id)}|${ctx.uplink ? 1 : 0}` : 'none';
      root.dataset.hasSelection = id ? 'true' : 'false';
      root.dataset.selectedKind = sel?.kind || '';
      root.dataset.selected = sel?.id || '';
      if (sig === cardSig) return;
      cardSig = sig;
      buildCard(s);
    };

    // ---------------- compact cards (access confirmation / facility / gate) ----------------
    const closeFacCard = () => { if (facCleanup) { try { facCleanup(); } catch { /* ignore */ } facCleanup = null; } };
    // keep the card on the side of the map away from the selected marker
    const placeCompact = () => {
      const m = macro || inter, p = m && m.selScreen && m.selScreen(), sz = m && m.size && m.size();
      if (inter && inter.docked()) return; // keep the side while docked (avoids flip-flop)
      compact.dataset.side = p && sz && p.x > sz.w * 0.5 ? 'left' : 'right';
    };
    const showCompact = (...kids) => { closeFacCard(); clear(compact); compact.append(...kids.filter(Boolean)); placeCompact(); compact.hidden = false; if (inter) inter.dock({ side: compact.dataset.side, w: compact.offsetWidth }); };
    const hideCompact = () => { closeFacCard(); clear(compact); compact.hidden = true; if (inter) inter.dock(null); };
    const cHead = (kicker, title) => h('header', { class: 'mapcard__head' },
      h('div', { class: 'mapcard__titles' }, h('div', { class: 'mapcard__kicker' }, `[ ${kicker} ]`), h('h2', { class: 'mapcard__name' }, title)),
      h('button', { class: 'mapcard__close', type: 'button', 'aria-label': 'Close', onclick: () => select(null, true) }, '✕'));

    function buildAccess(s) {
      const a = accessById(sel.id);
      const spine = spineById(a.spineId), inter = interiorById(spine.interior);
      const chk = canEnter(s, { accessId: a.id });
      const sector = SECTORS.find((x) => x.id === spine.sectorId);
      showCompact(
        cHead(a.code, a.name),
        h('div', { class: 'mapcard__dest' }, `→ ${spine.code} ${spine.name.toUpperCase()}`),
        h('dl', { class: 'mapcard__kv mapcard__kv--compact' },
          h('dt', {}, 'SECTOR'), h('dd', {}, cap(sector.status)),
          h('dt', {}, 'FACILITIES'), h('dd', {}, String(inter ? inter.facilities.length : 0))),
        h('div', { class: 'mapcard__action' },
          h('button', { class: 'mapcard__btn mapcard__btn--primary', type: 'button', disabled: !chk.ok || busy || null, onclick: () => doEnter(a.id) }, 'ENTER'),
          h('button', { class: 'mapcard__btn', type: 'button', onclick: () => select(null, true) }, 'CANCEL'),
          !chk.ok ? h('div', { class: 'mapcard__reason' }, chk.error) : null));
    }

    function buildInterior(s) {
      const spine = spineById(spineId), int = interiorById(spine.interior);
      const loc = playerLocation(s);
      const inside = loc.area === spineId;
      const node = int.facilities.find((f) => f.id === sel.id) || int.gates.find((g) => g.id === sel.id);
      const here = inside && loc.node === node.id;
      const moveBtn = h('button', { class: 'mapcard__btn' + (here ? '' : ' mapcard__btn--primary'), type: 'button', disabled: (here || !inside) || null,
        onclick: () => { ctx.act(moveTo, { node: node.id }); } }, here ? 'YOU ARE HERE' : 'MOVE HERE');
      const notIn = !inside ? h('div', { class: 'mapcard__reason' }, `Not inside ${spine.code}. Enter through an access point.`) : null;
      if (sel.kind === 'gate') {
        const gate = node;
        const acc = accessById(gate.access);
        const exitBtn = h('button', { class: 'mapcard__btn mapcard__btn--primary', type: 'button', disabled: !inside || null, onclick: () => doExit(gate.id) }, `EXIT VIA ${gate.code}`);
        showCompact(
          cHead(gate.code, acc ? acc.name : 'Gate'),
          h('div', { class: 'mapcard__dest' }, `GATE · ${spine.code} ${spine.name.toUpperCase()}`),
          h('div', { class: 'mapcard__action' }, exitBtn, moveBtn, notIn));
        return;
      }
      const ty = facilityType(node.type);
      const room = int.rooms.find((r) => r.id === node.room);
      const fHost = h('div', { class: 'mapcard__facility', 'data-facility-card': node.id });
      showCompact(
        cHead(node.code, node.name),
        h('div', { class: 'mapcard__dest' }, `${ty ? ty.label.toUpperCase() : cap(node.type)}${room ? ` · BAY ${room.label}` : ''}`),
        h('p', { class: 'mapcard__desc' }, node.desc),
        h('div', { class: 'mapcard__action' }, moveBtn, notIn),
        fHost);
      const myId = node.id;
      cardModule().then((fn) => {
        if (dead || !compact.contains(fHost) || sel?.id !== myId) return;
        if (!fn) { fHost.append(h('div', { class: 'mapcard__reason mapcard__reason--dim' }, 'Facility systems unavailable.')); return; }
        try { const c = fn(fHost, myId, ctx); if (typeof c === 'function') facCleanup = c; }
        catch { fHost.append(h('div', { class: 'mapcard__reason mapcard__reason--dim' }, 'Facility systems unavailable.')); }
      });
    }

    function syncCompact() {
      const s = getState();
      let sig = 'none';
      if (spineId && sel && (sel.kind === 'facility' || sel.kind === 'gate')) {
        const loc = playerLocation(s);
        sig = `${sel.kind}:${sel.id}|${loc.area === spineId ? loc.node : '-'}`;
      } else if (!spineId && sel && sel.kind === 'access') {
        const chk = canEnter(s, { accessId: sel.id });
        sig = `access:${sel.id}|${chk.ok ? 1 : chk.error}|${busy ? 1 : 0}`;
      }
      if (sig === compactSig) return;
      compactSig = sig;
      if (sig === 'none') { hideCompact(); return; }
      if (sel.kind === 'access') buildAccess(s); else buildInterior(s);
    }
    const syncAll = () => { syncCard(); syncCompact(); };

    // ---------------- selection ----------------
    function select(next, fromUser) {
      sel = next || null;
      if (macro) macro.select(sel);
      if (inter) inter.select(sel);
      syncAll();
    }
    const onSelect = (s) => { sel = s; syncAll(); };

    // ---------------- mounting ----------------
    function mountMacro(layer, opts = {}) {
      return mountMap(layer, { getState, onSelect, ...opts });
    }
    function mountInt(layer) {
      const spine = spineById(spineId);
      return mountInterior(layer, { spine, interior: interiorById(spine.interior), getState, onSelect, onBack: () => leaveInterior() });
    }

    // ---------------- transitions ----------------
    const fade = async (outEl, inEl) => {
      inEl.style.opacity = '0'; inEl.style.transition = `opacity ${FADE_MS}ms linear`; outEl.style.transition = `opacity ${FADE_MS}ms linear`;
      void inEl.offsetWidth;
      inEl.style.opacity = '1'; outEl.style.opacity = '0';
      await wait(FADE_MS + 20);
    };
    async function doEnter(accessId) {
      if (busy) return;
      const res = ctx.act(enterSpine, { accessId });
      if (!res.ok) return;
      macroRequested = false;
      const spine = spineById(res.spineId);
      busy = true; root.classList.add('is-busy');
      sel = null; macro.select(null); syncAll();
      if (!reducedMotion()) {
        await macro.animateTo(macro.fitRect(rectOfSpine(spine), SPINE_FIT_PAD), ZOOM_MS);
        if (dead) return;
        spineId = spine.id;
        layerI = newLayer('mapview__layer--in');
        inter = mountInt(layerI);
        await fade(layerM, layerI);
        if (dead) return;
      }
      location.hash = `#/map/${spine.id}`;
    }
    async function leaveInterior() {
      if (busy) return;
      macroRequested = true;
      const spine = spineById(spineId);
      if (reducedMotion() || !spine) { location.hash = '#/map'; return; }
      busy = true; root.classList.add('is-busy');
      sel = null; inter.select(null); syncAll();
      await inter.animateTo(inter.homeView(), 120);
      if (dead) return;
      layerM = newLayer('mapview__layer--under');
      macro = mountMacro(layerM, { startRect: rectOfSpine(spine) });
      await fade(layerI, layerM);
      if (dead) return;
      await macro.animateHome(ZOOM_MS);
      if (dead) return;
      location.hash = '#/map';
    }
    function doExit(gateId) {
      if (busy) return;
      const res = ctx.act(exitSpine, { gateId });
      if (res.ok) leaveInterior();
    }

    // ---------------- initial mount ----------------
    if (spineId) { layerI = newLayer(); inter = mountInt(layerI); }
    else { layerM = newLayer(); macro = mountMacro(layerM); }
    syncAll();

    const off = ctx.store.events.on('state:changed', () => { macro?.refresh(); inter?.refresh(); syncAll(); });
    return () => {
      dead = true; off(); closeFacCard();
      macro?.destroy(); inter?.destroy();
      root.remove();
    };
  },
};

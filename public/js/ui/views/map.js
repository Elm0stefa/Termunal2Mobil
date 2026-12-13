import { h, clear } from '../dom.js';
import { mountMap, coordText, sectorChip, corridorChip } from '../map/mapview.js';
import { mountInterior } from '../map/interior.js';
import { SPINE_INSETS, ZOOM_MS, FADE_MS, reducedMotion, wait } from '../map/transition.js';
import { locationById } from '../../data/locations.js';
import { SECTORS, CORRIDORS } from '../../data/map.js';
import { spineById, accessById } from '../../data/spines.js';
import { interiorById, nodeIn, roomById } from '../../data/interiors/index.js';
import { terminalById, terminalForRoom, TERMINALS } from '../../data/terminals.js';
import { facilityType } from '../../data/facilities.js';
import { locationStatus } from '../../core/uplink.js';
import { routeTo } from '../../core/terminals.js';
import { DEFAULT_PLAYER, canEnter, enterSpine, exitSpine, moveTo, playerLocation } from '../../core/movement.js';

// "Macro request" memory: once the player asks for the megastructure (Back / Exit) the MAP tab stops auto-opening the
// interior for the rest of the session (module state resets on reload).
let macroRequested = false;

const STATUS_TEXT = { connected: 'CONNECTED', available: 'AVAILABLE', locked: 'NO ROUTE', unknown: 'UNKNOWN SIGNAL' };
const SECTOR_NAMES = {
  collapse_ring: 'COLLAPSE RING', market_spine: 'MARKET SPINE', pump_works: 'PUMP WORKS', spire: 'SPIRE', archive: 'ARCHIVE',
};

// Terminal panel (Agent B's ui/terminals/panel.js). Guarded so the map keeps working if it is unavailable.
const panelModule = () => import('../terminals/panel.js').then((m) => m.renderTerminalPanel).catch(() => null);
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
    const [route, routeNode] = String(param || '').split(/[?#]/)[0].split('/');

    // which area do we show?  #/map/<spineId>[/<nodeId>]  (nodeId = facility / gate / terminal pre-selected)
    let spineId = route && spineById(route) ? route : null;
    if (!spineId && !route && !macroRequested) {
      const p = getState().player || DEFAULT_PLAYER;
      if (p.area !== 'macro' && spineById(p.area)) {
        spineId = p.area;
        history.replaceState(null, '', `#/map/${spineId}`);
      }
    }

    let sel = null;           // macro: location|access|region|corridor; interior: facility|gate|terminal
    if (spineId && routeNode) {
      const int0 = interiorById(spineById(spineId).interior), n0 = int0 && nodeIn(int0, routeNode);
      if (int0 && roomById(int0, routeNode)) sel = { kind: 'room', id: routeNode };
      else if (n0) sel = { kind: int0.gates.some((g) => g.id === n0.id) ? 'gate' : int0.facilities.some((f) => f.id === n0.id) ? 'facility' : 'terminal', id: n0.id };
    }
    let cardSig = null;
    let compactSig = null;
    let dead = false;
    let busy = false;
    let facCleanup = null;
    let macro = null, inter = null, layerM = null, layerI = null;

    const stage = h('div', { class: 'mapview__map' });
    const compact = h('aside', { class: 'mapview__compact', 'aria-live': 'polite', hidden: true });
    const strip = h('aside', { class: 'mapstrip', 'aria-live': 'polite', hidden: true });
    stage.append(compact, strip);
    const root = h('div', { class: 'mapview', 'data-has-selection': 'false', 'data-selected-kind': '', 'data-selected': '', 'data-area': spineId ? 'interior' : 'macro' }, stage);
    container.append(root);
    const newLayer = (cls = '') => { const l = h('div', { class: `mapview__layer ${cls}` }); stage.insertBefore(l, compact); return l; };
    const hideStrip = () => { clear(strip); strip.hidden = true; };
    const showStrip = (txt, btn) => { clear(strip); strip.append(h('span', { class: 'mapstrip__txt' }, txt), btn || null); strip.hidden = false; };

    // root data attributes (tests / CSS hooks); location info lives in the bottom strip
    const syncCard = () => {
      root.dataset.hasSelection = sel && sel.kind === 'location' ? 'true' : 'false';
      root.dataset.selectedKind = sel?.kind || '';
      root.dataset.selected = sel?.id || '';
    };

    // ---------------- compact cards (access confirmation / facility / gate) ----------------
    const closeFacCard = () => { if (facCleanup) { try { facCleanup(); } catch { /* ignore */ } facCleanup = null; } };
    const showCompact = (...kids) => { closeFacCard(); clear(compact); compact.append(...kids.filter(Boolean)); compact.hidden = false; if (inter) inter.dock({ w: compact.offsetWidth }); };
    const hideCompact = () => { closeFacCard(); clear(compact); compact.hidden = true; if (inter) inter.dock(null); };
    const cHead = (kicker, title) => h('header', { class: 'mapcard__head' },
      h('div', { class: 'mapcard__titles' }, h('div', { class: 'mapcard__kicker' }, `[ ${kicker} ]`), title ? h('h2', { class: 'mapcard__name' }, title) : null)); // no ✕: tapping the empty plan dismisses

    // macro: one-line bottom strip (access point / region / corridor). Tapping empty map dismisses it.
    function buildStrip(s) {
      if (sel.kind === 'access') {
        const a = accessById(sel.id);
        const spine = spineById(a.spineId), int = interiorById(spine.interior);
        const chk = canEnter(s, { accessId: a.id });
        const sector = SECTORS.find((x) => x.id === spine.sectorId);
        const flag = chk.ok ? '' : ` · ${a.status === 'sealed' ? 'SEALED' : 'LOCKED'}`;
        const btn = h('button', {
          class: 'mapstrip__go', type: 'button', 'aria-label': `Enter ${spine.code}`, 'data-enter': a.id, title: chk.ok ? `Enter ${spine.name}` : chk.error,
          disabled: !chk.ok || busy || null, onclick: () => doEnter(a.id),
        }, '⏎');
        showStrip(`⌸ ${a.code} ▸ ${spine.code} · ◆${int ? int.facilities.length : 0} · ${cap(sector.status)[0]}${flag}`, btn);
      } else if (sel.kind === 'location') {
        const l = locationById(sel.id), stt = locationStatus(s, l.id);
        const nt = TERMINALS.find((t) => t.channels.some((c) => c.location === l.id));
        const btn = (aria, glyph, fn) => h('button', { class: 'mapstrip__go', type: 'button', 'aria-label': aria, 'data-loc-action': l.id, onclick: fn }, glyph);
        if (stt === 'unknown') { showStrip(`? UNKNOWN SIGNAL · ${l.code.replace(/-.*/, '-??')}`); return; }
        let act = null, tail = '';
        if (stt === 'connected') { act = btn(`Open radio ${l.code}`, '▶', () => { location.hash = '#/radio'; }); tail = ' · LINKED'; }
        else if (stt === 'locked' || !nt) { tail = ` · ${stt === 'locked' ? 'LOCKED' : 'NO NT'}`; }
        else if (routeTo(s, l.id)) { act = btn(`Link ${l.code}`, '⇌', () => ctx.uplink.request(l.id)); tail = ` · ${nt.code}`; }
        else { act = btn(`Locate ${nt.code}`, '⌖', () => { location.hash = `#/map/${nt.area}/${nt.id}`; }); tail = ` · ${nt.code}`; }
        showStrip(`◉ ${l.code} ${l.name.toUpperCase()}${tail}`, act);
      } else if (sel.kind === 'region') {
        showStrip(`▭ ${sectorChip(SECTORS.find((x) => x.id === sel.id))}`);
      } else if (sel.kind === 'corridor') {
        showStrip(`⌇ ${corridorChip(CORRIDORS.find((x) => x.id === sel.id))}`);
      }
    }

    function buildInterior(s) {
      const spine = spineById(spineId), int = interiorById(spine.interior);
      const loc = playerLocation(s);
      const inside = loc.area === spineId;
      if (sel.kind === 'terminal' || sel.kind === 'room') {
        // room panel = the compact panel of the room's terminal (a room always has exactly one)
        const t = sel.kind === 'terminal' ? terminalById(sel.id) : terminalForRoom(spine.interior, sel.id);
        if (!t) { hideCompact(); return; }
        const pHost = h('div', { class: 'mapcard__terminal', 'data-terminal-panel': t.id, 'data-room-panel': t.room });
        showCompact(pHost);
        const key = sel.kind + sel.id;
        panelModule().then((fn) => {
          if (dead || !compact.contains(pHost) || sel?.kind + sel?.id !== key) return;
          if (!fn) { pHost.append(h('div', { class: 'mapcard__reason mapcard__reason--dim' }, `${t.code} · ${t.name.toUpperCase()} — terminal systems unavailable.`)); return; }
          try { const c = fn(pHost, t.id, ctx, { onFacility: (id) => select({ kind: 'facility', id }, true) }); if (typeof c === 'function') facCleanup = c; }
          catch { pHost.append(h('div', { class: 'mapcard__reason mapcard__reason--dim' }, 'Terminal systems unavailable.')); }
        });
        return;
      }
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
      const backTo = room ? terminalForRoom(spine.interior, room.id) : null;
      const fHost = h('div', { class: 'mapcard__facility', 'data-facility-card': node.id });
      showCompact(
        cHead(node.code, node.name),
        h('div', { class: 'mapcard__dest' }, `${ty ? ty.label.toUpperCase() : cap(node.type)}${room ? ` · BAY ${room.label}` : ''}`),
        h('p', { class: 'mapcard__desc' }, node.desc),
        h('div', { class: 'mapcard__action' }, moveBtn, notIn),
        backTo ? h('button', { class: 'mapcard__btn mapcard__btn--back', type: 'button', 'data-room-back': room.id, onclick: () => select({ kind: 'terminal', id: backTo.id }, true) }, `◂ ${backTo.code}`) : null,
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
      } else if (spineId && sel && (sel.kind === 'terminal' || sel.kind === 'room')) {
        sig = `${sel.kind}:${sel.id}`; // the panel is live (ui/live) — never rebuilt on state changes
      } else if (!spineId && sel && sel.kind === 'access') {
        const chk = canEnter(s, { accessId: sel.id });
        sig = `access:${sel.id}|${chk.ok ? 1 : chk.error}|${busy ? 1 : 0}`;
      } else if (!spineId && sel && sel.kind === 'location') {
        sig = `location:${sel.id}|${locationStatus(s, sel.id)}|${routeTo(s, sel.id) ? 1 : 0}`;
      } else if (!spineId && sel && (sel.kind === 'region' || sel.kind === 'corridor')) {
        sig = `${sel.kind}:${sel.id}`;
      }
      if (sig === compactSig) return;
      compactSig = sig;
      if (sig === 'none') { hideCompact(); hideStrip(); return; }
      if (spineId) buildInterior(s); else buildStrip(s);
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
      return mountInterior(layer, { spine, interior: interiorById(spine.interior), getState, onSelect, onBack: () => leaveInterior(), selected: sel });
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
        await macro.animateTo(macro.fitRect(rectOfSpine(spine), SPINE_INSETS), ZOOM_MS);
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

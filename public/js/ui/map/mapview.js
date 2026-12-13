// Inline-SVG map with pan / pinch / wheel zoom. API: mountMap(container, { getState, onSelect, selected, startRect }).
// Selection is { kind: 'location'|'access'|'region'|'corridor', id } | null (onSelect receives it).
// World layer (grid, sectors, corridors, details) is one transformed <g>; labels, rulers and markers live in a
// screen-space overlay so they keep a constant size at any zoom.
import { GRID, SECTORS, CORRIDORS, DETAILS } from '../../data/map.js';
import { LOCATIONS, locationById } from '../../data/locations.js';
import { locationStatus } from '../../core/uplink.js';
import { createViewport, distToPolyline, pointInRect } from './viewport.js';
import { attachGestures } from './gestures.js';
import { animateView, SPINE_FIT_PAD } from './transition.js';
import { ACCESS_POINTS, spineById, CORRIDOR_INFO } from '../../data/spines.js';
import { playerLocation } from '../../core/movement.js';

const NS = 'http://www.w3.org/2000/svg';
const sv = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  for (const c of kids) if (c != null) el.append(c);
  return el;
};
const html = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

const PICK_R = 28, PICK_PLAYER = 22, PICK_CORRIDOR = 12;
const pad2 = (n) => String(n).padStart(2, '0');
export const coordText = (p) => `X${p.x} Y${p.y}`;

let uid = 0;
// Home view centres on the reachable destinations (midpoint of accessible locations).
function homePoint() {
  const pts = LOCATIONS.filter((l) => l.accessible && l.destination);
  if (!pts.length) return null;
  const xs = pts.map((l) => l.pos.x + 0.5), ys = pts.map((l) => l.pos.y + 0.5);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

export const sectorChip = (s) => `${s.code} · ${s.label} · ${s.status.toUpperCase()}`;
export const corridorChip = (c) => { const i = CORRIDOR_INFO[c.id] || { code: 'CD-??', name: c.id.replace(/_/g, ' ') }; return `${i.code} · ${i.name.toUpperCase()} · ${c.status.toUpperCase()}`; };
const accessSector = (a) => { const sp = spineById(a.spineId); return sp && SECTORS.find((x) => x.id === sp.sectorId); };
// Unit vector from an access point into its sector.
function inward(a) {
  const r = accessSector(a)?.rect;
  if (!r) return { x: 0, y: 0 };
  if (a.pos.x <= r.x) return { x: 1, y: 0 };
  if (a.pos.x >= r.x + r.w) return { x: -1, y: 0 };
  if (a.pos.y <= r.y) return { x: 0, y: 1 };
  return { x: 0, y: -1 };
}
const RET_PATH = 'M-14 -8V-14H-8M8 -14H14V-8M14 8V14H8M-8 14H-14V8';

export function mountMap(container, { getState, onSelect, selected: selectedInit = null, selectedId = null, startRect = null } = {}) {
  const id = ++uid;
  const vp = createViewport({ worldW: GRID.w, worldH: GRID.h, screenW: container.clientWidth || 1, screenH: container.clientHeight || 1, minZoom: 1, maxZoom: 8, homeMaxZoom: 1.7, home: homePoint(), pad: 60 });
  let touched = false; // until the user moves the map, resizes re-home it
  let sel = selectedInit || (selectedId ? { kind: 'location', id: selectedId } : null);
  let destroyed = false;
  let anim = null;
  let playerSig = '';
  let player = null; // { x, y, label }
  let raf = 0;
  let statusSig = '';
  let cursor = null;

  container.classList.add('map');
  container.dataset.selected = '';
  if (startRect) { vp.setState(vp.fitRect(startRect, SPINE_FIT_PAD)); touched = true; }

  // ---------- SVG ----------
  const hatchId = `map-hatch-${id}`;
  const svg = sv('svg', { class: 'map__svg', width: '100%', height: '100%', role: 'img', 'aria-label': 'Megastructure map' });
  svg.style.touchAction = 'none';
  const defs = sv('defs', {},
    sv('pattern', { id: hatchId, width: 0.7, height: 0.7, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
      sv('line', { x1: 0, y1: 0, x2: 0, y2: 0.7, class: 'map__hatchline' })));
  const world = sv('g', { class: 'map__world', 'data-zoom': '1.00' });
  const overlay = sv('g', { class: 'map__overlay' });
  svg.append(defs, world, overlay);

  // grid: one path per density (few nodes)
  const gridPath = (step, cls) => {
    let d = '';
    for (let x = 0; x <= GRID.w; x += step) d += `M${x} 0V${GRID.h}`;
    for (let y = 0; y <= GRID.h; y += step) d += `M0 ${y}H${GRID.w}`;
    return sv('path', { d, class: cls });
  };
  // faint outer field so the structure seems to continue beyond the charted area
  const OX = 24, OY = 24;
  let od = '';
  for (let x = -OX; x <= GRID.w + OX; x += 2) od += `M${x} ${-OY}V${GRID.h + OY}`;
  for (let y = -OY; y <= GRID.h + OY; y += 2) od += `M${-OX} ${y}H${GRID.w + OX}`;
  world.append(
    sv('path', { d: od, class: 'map__grid map__grid--outer' }),
    sv('rect', { x: 0, y: 0, width: GRID.w, height: GRID.h, class: 'map__floor' }),
    gridPath(1, 'map__grid map__grid--minor'),
    gridPath(8, 'map__grid map__grid--major'),
  );

  const sectorEls = [];
  for (const s of SECTORS) {
    const r = s.rect;
    const g = sv('g', { class: `map__sector map__sector--${s.status} map__sector--${s.kind}`, 'data-sector': s.id, 'data-region': s.id });
    g.append(sv('rect', { x: r.x, y: r.y, width: r.w, height: r.h, class: 'map__sector-box' }));
    if (s.status !== 'known') g.append(sv('rect', { x: r.x, y: r.y, width: r.w, height: r.h, fill: `url(#${hatchId})`, class: 'map__sector-hatch' }));
    world.append(g);
    if (s.kind === 'void') continue;
    const t = sv('text', { class: `map__label map__label--${s.status}`, 'text-anchor': 'start' });
    overlay.append(t);
    sectorEls.push({ s, t });
  }
  for (const c of CORRIDORS) {
    world.append(sv('polyline', { points: c.points.map((p) => p.join(',')).join(' '), class: `map__corridor map__corridor--${c.status}`, fill: 'none', 'data-corridor': c.id }));
  }
  for (const d of DETAILS) {
    if (d.k === 'pylon') world.append(sv('rect', { x: d.x - 0.22, y: d.y - 0.22, width: 0.44, height: 0.44, class: 'map__detail map__detail--pylon' }));
    else if (d.k === 'vent') world.append(sv('circle', { cx: d.x, cy: d.y, r: 0.3, class: 'map__detail map__detail--vent' }));
    else world.append(sv('path', { d: `M${d.x - 0.3} ${d.y}H${d.x + 0.3}M${d.x} ${d.y - 0.3}V${d.y + 0.3}`, class: 'map__detail map__detail--node' }));
  }
  world.append(sv('rect', { x: 0, y: 0, width: GRID.w, height: GRID.h, class: 'map__frame' }));
  // selection highlights (full shape of the selected region / corridor)
  const hlRect = sv('rect', { class: 'map__hl map__hl--region', 'data-hl': 'region' });
  const hlLine = sv('polyline', { class: 'map__hl map__hl--corridor', fill: 'none', 'data-hl': 'corridor' });
  hlRect.style.display = 'none'; hlLine.style.display = 'none';
  world.append(hlRect, hlLine);

  // rulers (screen space)
  const rulerX = [], rulerY = [];
  for (let x = 0; x <= GRID.w; x += 4) { const t = sv('text', { class: 'map__ruler', 'text-anchor': 'middle' }); t.textContent = pad2(x); overlay.append(t); rulerX.push({ v: x, t }); }
  for (let y = 0; y <= GRID.h; y += 4) { const t = sv('text', { class: 'map__ruler', 'text-anchor': 'start' }); t.textContent = pad2(y); overlay.append(t); rulerY.push({ v: y, t }); }

  // markers
  const markers = new Map();
  for (const l of LOCATIONS) {
    const g = sv('g', { class: 'map__marker', 'data-loc': l.id, 'data-status': 'unknown' },
      sv('circle', { r: 10, class: 'map__ring' }),
      sv('circle', { r: 16, class: 'map__ring map__ring--outer' }),
      sv('rect', { x: -5, y: -5, width: 10, height: 10, class: 'map__glyph' }),
      sv('text', { class: 'map__q', 'text-anchor': 'middle', y: 5 }, '?'),
      sv('text', { class: 'map__mlabel', x: 14, y: 4 }),
      sv('circle', { r: PICK_R, class: 'map__hit' }));
    g.querySelector('.map__q').textContent = '?';
    overlay.append(g);
    markers.set(l.id, { l, g, label: g.querySelector('.map__mlabel') });
  }
  // access points: bracket glyph + inward tick, own layer (distinct from Uplink location markers)
  const accessLayer = sv('g', { class: 'map__access-layer' });
  const accessEls = new Map();
  for (const a of ACCESS_POINTS) {
    const d = inward(a);
    const g = sv('g', { class: 'map__access', 'data-access': a.id, 'data-status': a.status },
      sv('path', { class: 'map__access-glyph', d: 'M-3 -7H-8V7H-3M3 -7H8V7H3', fill: 'none' }),
      sv('path', { class: 'map__access-tick', d: `M0 0L${d.x * 12} ${d.y * 12}`, fill: 'none' }),
      sv('circle', { r: 1.8, class: 'map__access-dot' }),
      sv('text', { class: 'map__access-label', x: 11, y: 18 }, a.code),
      sv('circle', { r: PICK_R, class: 'map__hit' }));
    accessLayer.append(g);
    accessEls.set(a.id, { a, g });
  }
  overlay.append(accessLayer);
  const reticle = sv('path', { class: 'map__reticle', d: RET_PATH, fill: 'none' });
  reticle.style.display = 'none';
  overlay.append(reticle);
  // player marker: always the last (top-most) overlay node
  const playerEl = sv('g', { class: 'map__player', 'data-player': '1', 'data-x': '', 'data-y': '' },
    sv('circle', { r: 6, class: 'map__player-ring' }),
    sv('path', { class: 'map__player-glyph', d: 'M0 -4L-7 -16H7Z' }),
    sv('path', { class: 'map__player-cross', d: 'M-10 0H-6M6 0H10M0 4V8', fill: 'none' }),
    sv('text', { class: 'map__player-label', x: 11, y: -12 }));
  overlay.append(playerEl);

  // ---------- HTML overlays ----------
  const chip = html('div', 'map__selchip');
  chip.style.display = 'none';
  let chipW = 0, chipText = '';
  const hud = html('div', 'map__hud');
  const hudZoom = html('span', 'map__hud-zoom'), hudCur = html('span', 'map__hud-cur'), hudSel = html('span', 'map__hud-sel');
  hud.append(hudZoom, hudCur, hudSel);
  const mkBtn = (cls, label, aria, fn) => {
    const b = html('button', `map__btn ${cls}`, label);
    b.type = 'button'; b.setAttribute('aria-label', aria);
    b.addEventListener('click', fn);
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.addEventListener('dblclick', (e) => e.stopPropagation());
    return b;
  };
  const controls = html('div', 'map__controls');
  controls.append(
    mkBtn('map__btn--zin', '+', 'Zoom in', () => { touched = true; vp.zoomAt(1.5); schedule(); }),
    mkBtn('map__btn--zout', '−', 'Zoom out', () => { touched = true; vp.zoomAt(1 / 1.5); schedule(); }),
    mkBtn('map__btn--reset', '⌖', 'Recenter', () => reset()));
  controls.lastChild.append(html('span', 'map__btn-txt', ' RECENTER'));
  controls.append(mkBtn('map__btn--key', 'KEY', 'Toggle legend', () => tl.classList.toggle('is-key')));
  const legend = html('div', 'map__legend');
  for (const [k, t] of [['available', 'AVAILABLE'], ['locked', 'NO ROUTE'], ['unknown', 'UNKNOWN'], ['connected', 'CONNECTED']]) {
    legend.append(html('span', `map__chip map__chip--${k}`, t));
  }
  const tl = html('div', 'map__tl');
  tl.append(hud, legend);
  container.append(svg, chip, tl, controls);

  // ---------- state / render ----------
  const statuses = () => {
    const s = getState();
    const o = {};
    for (const l of LOCATIONS) o[l.id] = locationStatus(s, l.id);
    return o;
  };
  function refreshPlayer() {
    const loc = playerLocation(getState());
    const sig = `${loc.area}|${loc.node}`;
    if (sig === playerSig) return;
    playerSig = sig;
    const label = loc.area === 'macro' ? `YOU · ${loc.code}` : `YOU · IN ${loc.spineCode}`;
    player = { x: loc.macro.x, y: loc.macro.y, label };
    playerEl.setAttribute('data-x', String(Math.round(loc.macro.x * 100) / 100));
    playerEl.setAttribute('data-y', String(Math.round(loc.macro.y * 100) / 100));
    playerEl.setAttribute('data-area', loc.area);
    playerEl.querySelector('.map__player-label').textContent = label;
    schedule();
  }
  function refresh() {
    if (destroyed) return;
    refreshPlayer();
    const st = statuses();
    const sig = LOCATIONS.map((l) => l.id + ':' + st[l.id]).join('|');
    if (sig === statusSig) return;
    statusSig = sig;
    for (const { l, g, label } of markers.values()) {
      const s = st[l.id];
      g.setAttribute('data-status', s);
      label.textContent = s === 'unknown' ? 'UNKNOWN SIGNAL' : l.code;
    }
  }

  function schedule() { if (!raf && !destroyed) raf = requestAnimationFrame(frame); }
  function renderNow() { if (raf) { cancelAnimationFrame(raf); raf = 0; } frame(); }
  function frame() {
    raf = 0;
    if (destroyed) return;
    const st = vp.state();
    const [a, , , , e, f] = vp.matrix();
    world.setAttribute('transform', `matrix(${a} 0 0 ${a} ${e} ${f})`);
    world.setAttribute('data-zoom', st.zoom.toFixed(2));
    for (const { s, t } of sectorEls) {
      const p = vp.toScreen(s.rect.x, s.rect.y);
      const w = s.rect.w * st.scale;
      const small = w < 92;
      const txt = small ? s.code : s.label;
      if (t.textContent !== txt) t.textContent = txt;
      t.setAttribute('x', (p.x + 5).toFixed(1));
      t.setAttribute('y', (p.y + 13).toFixed(1));
      const hide = w < 34 || s.rect.h * st.scale < 20 || p.x > st.screenW || p.y > st.screenH || p.x + w < 0;
      t.setAttribute('visibility', hide ? 'hidden' : 'visible');
    }
    const stepX = st.scale * 4 < 26 ? 8 : 4;
    for (const { v, t } of rulerX) {
      const p = vp.toScreen(v, 0);
      t.setAttribute('x', p.x.toFixed(1)); t.setAttribute('y', 11);
      t.setAttribute('visibility', (v % stepX === 0 && p.x > 14 && p.x < st.screenW - 14) ? 'visible' : 'hidden');
    }
    for (const { v, t } of rulerY) {
      const p = vp.toScreen(0, v);
      t.setAttribute('x', 4); t.setAttribute('y', (p.y + 3).toFixed(1));
      t.setAttribute('visibility', (p.y > 24 && p.y < st.screenH - 10 && p.x > -2) ? 'visible' : 'hidden');
    }
    for (const { l, g } of markers.values()) {
      const p = vp.toScreen(l.pos.x + 0.5, l.pos.y + 0.5);
      g.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
    }
    for (const { a, g } of accessEls.values()) {
      const p = vp.toScreen(a.pos.x, a.pos.y);
      g.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
    }
    if (player) {
      const p = vp.toScreen(player.x, player.y);
      playerEl.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
    }
    updateReticle();
    updateChip();
    hudZoom.textContent = `ZOOM ${Math.round(st.zoom * 100)}%`;
  }
  const selMarkerPos = () => {
    if (!sel) return null;
    if (sel.kind === 'location') { const m = markers.get(sel.id); return m && vp.toScreen(m.l.pos.x + 0.5, m.l.pos.y + 0.5); }
    if (sel.kind === 'access') { const m = accessEls.get(sel.id); return m && vp.toScreen(m.a.pos.x, m.a.pos.y); }
    return null;
  };
  function updateReticle() {
    const p = selMarkerPos();
    if (!p) { reticle.style.display = 'none'; return; }
    reticle.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
    reticle.style.display = '';
  }
  const sectorOf = (id) => SECTORS.find((s) => s.id === id);
  const corridorOf = (id) => CORRIDORS.find((c) => c.id === id);
  // Floating label chip next to the selected region / corridor.
  function updateChip() {
    if (!sel || (sel.kind !== 'region' && sel.kind !== 'corridor')) { chip.style.display = 'none'; return; }
    const st = vp.state();
    let x, y, below;
    if (sel.kind === 'region') {
      const r = sectorOf(sel.id).rect, a = vp.toScreen(r.x, r.y), b = vp.toScreen(r.x + r.w, r.y + r.h);
      x = a.x; y = a.y - 30; below = b.y + 6;
    } else {
      const pts = corridorOf(sel.id).points.map(([px, py]) => vp.toScreen(px, py));
      let best = 0, bl = -1;
      for (let i = 0; i < pts.length - 1; i++) { const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y); if (l > bl) { bl = l; best = i; } }
      x = (pts[best].x + pts[best + 1].x) / 2 + 8; y = (pts[best].y + pts[best + 1].y) / 2 - 36; below = y + 56;
    }
    if (y < 30) y = Math.min(below, st.screenH - 32);
    x = Math.max(4, Math.min(x, st.screenW - chipW - 4));
    y = Math.max(4, Math.min(y, st.screenH - 30));
    chip.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
    chip.style.display = '';
  }
  function updateHud() {
    let t = 'SEL --';
    if (sel?.kind === 'location') t = `SEL ${coordText(locationById(sel.id).pos)}`;
    else if (sel?.kind === 'access') t = `SEL ${coordText(accessEls.get(sel.id).a.pos)}`;
    else if (sel?.kind === 'region') t = `SEL ${sectorOf(sel.id).code}`;
    else if (sel?.kind === 'corridor') t = `SEL ${(CORRIDOR_INFO[sel.id] || { code: sel.id }).code}`;
    hudSel.textContent = t;
    hudCur.textContent = cursor ? `CUR ${coordText(cursor)}` : '';
  }

  const same = (a, b) => (a ? a.kind + ':' + a.id : '') === (b ? b.kind + ':' + b.id : '');
  function select(next, fromUser = false) {
    if (next && next.kind === 'location' && !markers.has(next.id)) next = null;
    if (next && next.kind === 'access' && !accessEls.has(next.id)) next = null;
    if (next && next.kind === 'region' && !sectorOf(next.id)) next = null;
    if (next && next.kind === 'corridor' && !corridorOf(next.id)) next = null;
    const changed = !same(next, sel);
    sel = next || null;
    container.dataset.selected = sel?.kind === 'location' ? sel.id : '';
    container.dataset.selectedKind = sel?.kind || '';
    container.dataset.selectedId = sel?.id || '';
    for (const { l, g } of markers.values()) g.classList.toggle('is-selected', sel?.kind === 'location' && l.id === sel.id);
    for (const { a, g } of accessEls.values()) g.classList.toggle('is-selected', sel?.kind === 'access' && a.id === sel.id);
    for (const g of world.querySelectorAll('.map__sector')) g.classList.toggle('is-selected', sel?.kind === 'region' && g.dataset.region === sel.id);
    for (const g of world.querySelectorAll('.map__corridor')) g.classList.toggle('is-selected', sel?.kind === 'corridor' && g.dataset.corridor === sel.id);
    if (sel?.kind === 'region') {
      const r = sectorOf(sel.id).rect;
      for (const [k, v] of Object.entries({ x: r.x, y: r.y, width: r.w, height: r.h })) hlRect.setAttribute(k, v);
      hlRect.style.display = '';
    } else hlRect.style.display = 'none';
    if (sel?.kind === 'corridor') {
      hlLine.setAttribute('points', corridorOf(sel.id).points.map((p) => p.join(',')).join(' '));
      hlLine.style.display = '';
    } else hlLine.style.display = 'none';
    if (sel?.kind === 'region' || sel?.kind === 'corridor') {
      chipText = sel.kind === 'region' ? sectorChip(sectorOf(sel.id)) : corridorChip(corridorOf(sel.id));
      chip.textContent = chipText;
      chip.style.display = ''; chip.style.transform = 'translate(-999px,0)';
      chipW = chip.offsetWidth || chipText.length * 7 + 16;
    }
    updateReticle(); updateChip(); updateHud();
    if (fromUser && onSelect && (changed || sel)) onSelect(sel);
  }
  function reset() { cancelAnim(); vp.reset(); schedule(); }
  function cancelAnim() { if (anim) { anim.cancel(); anim = null; } }
  function animateTo(target, ms) {
    cancelAnim(); touched = true;
    const a = animateView(vp, target, ms, renderNow);
    anim = a;
    return a.promise.then((ok) => { if (anim === a) anim = null; return ok; });
  }

  // ---------- picking (priority: markers -> corridors -> sectors -> empty) ----------
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  function pick(p) {
    let best = null, bd = Infinity;
    const consider = (kind, id, d, lim) => { if (d <= lim && d < bd - 0.01) { bd = d; best = { kind, id }; } };
    if (player) { const q = vp.toScreen(player.x, player.y); consider('player', 'player', dist(p, { x: q.x, y: q.y - 11 }), PICK_PLAYER); }
    for (const m of markers.values()) consider('location', m.l.id, dist(p, vp.toScreen(m.l.pos.x + 0.5, m.l.pos.y + 0.5)), PICK_R);
    for (const m of accessEls.values()) consider('access', m.a.id, dist(p, vp.toScreen(m.a.pos.x, m.a.pos.y)), PICK_R);
    // a far-ish access marker must not swallow a corridor / sector underneath the tap
    const strongAccess = best && best.kind === 'access' && bd <= 16;
    if (best && (best.kind !== 'access' || strongAccess)) return best;
    const accessFallback = best;
    let cb = null, cd = PICK_CORRIDOR;
    for (const c of CORRIDORS) {
      const d = distToPolyline(p, c.points.map(([x, y]) => vp.toScreen(x, y)));
      if (d <= cd) { cd = d; cb = c.id; }
    }
    if (cb) return { kind: 'corridor', id: cb };
    const w = vp.toWorld(p.x, p.y);
    let sb = null, sa = Infinity;
    for (const s of SECTORS) if (pointInRect(w, s.rect) && s.rect.w * s.rect.h < sa) { sa = s.rect.w * s.rect.h; sb = s.id; }
    return sb ? { kind: 'region', id: sb } : accessFallback;
  }

  const detach = attachGestures(svg, vp, {
    isLocked: () => !!anim,
    onTouch: () => { touched = true; },
    onChange: schedule,
    onHover: (p) => {
      if (!p) { cursor = null; updateHud(); return; }
      const w = vp.toWorld(p.x, p.y);
      cursor = (w.x >= 0 && w.y >= 0 && w.x < GRID.w && w.y < GRID.h) ? { x: Math.floor(w.x), y: Math.floor(w.y) } : null;
      updateHud();
    },
    onTap: (p) => {
      const hit = pick(p);
      if (!hit || hit.kind === 'player') { if (sel) select(null, true); return; }
      select(hit, true);
    },
  });

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
    const w = container.clientWidth, h = container.clientHeight;
    if (w > 0 && h > 0) { vp.setScreen(w, h); if (!touched) vp.reset(); schedule(); }
  }) : null;
  ro?.observe(container);

  refresh();
  select(sel);
  renderNow();

  return {
    select: (s) => select(typeof s === 'string' ? { kind: 'location', id: s } : s, false),
    selScreen: () => selMarkerPos(),
    size: () => ({ w: container.clientWidth, h: container.clientHeight }),
    reset,
    refresh,
    zoomBy: (f) => { vp.zoomAt(f); schedule(); },
    viewport: vp,
    fitRect: (rect, pad = SPINE_FIT_PAD) => vp.fitRect(rect, pad),
    homeView: () => vp.homeView(),
    animateTo,
    animateHome: (ms) => animateTo(vp.homeView(), ms),
    isAnimating: () => !!anim,
    destroy() {
      destroyed = true;
      cancelAnim(); detach();
      if (raf) cancelAnimationFrame(raf);
      ro?.disconnect();
      container.classList.remove('map');
      svg.remove(); tl.remove(); controls.remove(); chip.remove();
    },
  };
}

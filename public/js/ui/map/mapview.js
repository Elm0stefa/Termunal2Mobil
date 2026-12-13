// Inline-SVG map with pan / pinch / wheel zoom. API: mountMap(container, { getState, onSelect, selectedId }).
// World layer (grid, sectors, corridors, details) is one transformed <g>; labels, rulers and markers live in a
// screen-space overlay so they keep a constant size at any zoom.
import { GRID, SECTORS, CORRIDORS, DETAILS } from '../../data/map.js';
import { LOCATIONS, locationById } from '../../data/locations.js';
import { locationStatus } from '../../core/uplink.js';
import { createViewport } from './viewport.js';

const NS = 'http://www.w3.org/2000/svg';
const sv = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  for (const c of kids) if (c != null) el.append(c);
  return el;
};
const html = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

const TAP_MOVE = 8, TAP_MS = 300, DBL_MS = 320, DBL_DIST = 32, PICK_R = 28;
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

export function mountMap(container, { getState, onSelect, selectedId = null } = {}) {
  const id = ++uid;
  const vp = createViewport({ worldW: GRID.w, worldH: GRID.h, screenW: container.clientWidth || 1, screenH: container.clientHeight || 1, minZoom: 1, maxZoom: 4, homeMaxZoom: 1.7, home: homePoint(), pad: 60 });
  let touched = false; // until the user moves the map, resizes re-home it
  let selected = selectedId;
  let destroyed = false;
  let raf = 0;
  let statusSig = '';
  let cursor = null;

  container.classList.add('map');
  container.dataset.selected = selected || '';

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
    const g = sv('g', { class: `map__sector map__sector--${s.status} map__sector--${s.kind}`, 'data-sector': s.id });
    g.append(sv('rect', { x: r.x, y: r.y, width: r.w, height: r.h, class: 'map__sector-box' }));
    if (s.status !== 'known') g.append(sv('rect', { x: r.x, y: r.y, width: r.w, height: r.h, fill: `url(#${hatchId})`, class: 'map__sector-hatch' }));
    world.append(g);
    if (s.kind === 'void') continue;
    const t = sv('text', { class: `map__label map__label--${s.status}`, 'text-anchor': 'start' });
    overlay.append(t);
    sectorEls.push({ s, t });
  }
  for (const c of CORRIDORS) {
    world.append(sv('polyline', { points: c.points.map((p) => p.join(',')).join(' '), class: `map__corridor map__corridor--${c.status}`, fill: 'none' }));
  }
  for (const d of DETAILS) {
    if (d.k === 'pylon') world.append(sv('rect', { x: d.x - 0.22, y: d.y - 0.22, width: 0.44, height: 0.44, class: 'map__detail map__detail--pylon' }));
    else if (d.k === 'vent') world.append(sv('circle', { cx: d.x, cy: d.y, r: 0.3, class: 'map__detail map__detail--vent' }));
    else world.append(sv('path', { d: `M${d.x - 0.3} ${d.y}H${d.x + 0.3}M${d.x} ${d.y - 0.3}V${d.y + 0.3}`, class: 'map__detail map__detail--node' }));
  }
  world.append(sv('rect', { x: 0, y: 0, width: GRID.w, height: GRID.h, class: 'map__frame' }));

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
  const reticle = sv('path', { class: 'map__reticle', d: 'M-14 -8V-14H-8M8 -14H14V-8M14 8V14H8M-8 14H-14V8', fill: 'none' });
  reticle.style.display = 'none';
  overlay.append(reticle);

  // ---------- HTML overlays ----------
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
  container.append(svg, tl, controls);

  // ---------- state / render ----------
  const statuses = () => {
    const s = getState();
    const o = {};
    for (const l of LOCATIONS) o[l.id] = locationStatus(s, l.id);
    return o;
  };
  function refresh() {
    if (destroyed) return;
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

  function scheduleFlag() { if (!raf && !destroyed) raf = requestAnimationFrame(frame); }
  function schedule() {
    world.setAttribute('data-zoom', vp.state().zoom.toFixed(2));
    scheduleFlag();
  }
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
    updateReticle();
    hudZoom.textContent = `ZOOM ${Math.round(st.zoom * 100)}%`;
  }
  function updateReticle() {
    const m = selected && markers.get(selected);
    if (!m) { reticle.style.display = 'none'; return; }
    const p = vp.toScreen(m.l.pos.x + 0.5, m.l.pos.y + 0.5);
    reticle.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
    reticle.style.display = '';
  }
  function updateHud() {
    const m = selected && locationById(selected);
    hudSel.textContent = m ? `SEL ${coordText(m.pos)}` : 'SEL --';
    hudCur.textContent = cursor ? `CUR ${coordText(cursor)}` : '';
  }

  function select(sid, fromUser = false) {
    const next = sid && markers.has(sid) ? sid : null;
    const changed = next !== selected;
    selected = next;
    container.dataset.selected = selected || '';
    for (const { l, g } of markers.values()) g.classList.toggle('is-selected', l.id === selected);
    updateReticle(); updateHud();
    if (fromUser && changed && onSelect) onSelect(selected);
    else if (fromUser && !changed && onSelect && selected) onSelect(selected);
  }
  function reset() { vp.reset(); schedule(); }

  // ---------- pointer input ----------
  const pts = new Map();
  let gesture = null; // { startX,startY,t, moved, pinched }
  let lastTap = null;
  const local = (e) => { const r = svg.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const dist2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const pickMarker = (p) => {
    let best = null, bd = PICK_R;
    for (const m of markers.values()) {
      const q = vp.toScreen(m.l.pos.x + 0.5, m.l.pos.y + 0.5);
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d <= bd) { bd = d; best = m.l.id; }
    }
    return best;
  };

  svg.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const p = local(e);
    pts.set(e.pointerId, p);
    try { svg.setPointerCapture(e.pointerId); } catch { /* synthetic ids */ }
    if (pts.size === 1) gesture = { sx: p.x, sy: p.y, t: performance.now(), moved: false, pinched: false };
    else if (gesture) gesture.pinched = true;
    e.preventDefault();
  });
  svg.addEventListener('pointermove', (e) => {
    const p = local(e);
    if (e.pointerType === 'mouse' && !pts.size) {
      const w = vp.toWorld(p.x, p.y);
      cursor = (w.x >= 0 && w.y >= 0 && w.x < GRID.w && w.y < GRID.h) ? { x: Math.floor(w.x), y: Math.floor(w.y) } : null;
      updateHud();
    }
    const prev = pts.get(e.pointerId);
    if (!prev) return;
    if (pts.size === 1 && gesture) {
      if (!gesture.moved && Math.hypot(p.x - gesture.sx, p.y - gesture.sy) > TAP_MOVE) gesture.moved = true;
      if (gesture.moved) { touched = true; vp.panBy(p.x - prev.x, p.y - prev.y); schedule(); }
      pts.set(e.pointerId, p);
    } else if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      const oldMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, oldD = dist2(a, b);
      pts.set(e.pointerId, p);
      const [c, d] = [...pts.values()];
      const mid = { x: (c.x + d.x) / 2, y: (c.y + d.y) / 2 }, nd = dist2(c, d);
      if (gesture) gesture.moved = true;
      touched = true; vp.panBy(mid.x - oldMid.x, mid.y - oldMid.y);
      if (oldD > 0 && nd > 0) vp.zoomAt(nd / oldD, mid.x, mid.y);
      schedule();
    } else pts.set(e.pointerId, p);
  });
  const endPointer = (e, cancelled) => {
    if (!pts.has(e.pointerId)) return;
    const p = local(e);
    pts.delete(e.pointerId);
    try { svg.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (!gesture) return;
    if (pts.size > 0) return; // still part of a multi-touch
    const g = gesture; gesture = null;
    if (cancelled || g.moved || g.pinched) { lastTap = null; return; }
    const now = performance.now();
    if (now - g.t > TAP_MS) return;
    // double tap / click -> zoom x2
    if (lastTap && now - lastTap.t < DBL_MS && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < DBL_DIST) {
      lastTap = null; touched = true; vp.zoomAt(2, p.x, p.y); schedule(); return;
    }
    lastTap = { t: now, x: p.x, y: p.y };
    const hit = pickMarker(p);
    if (hit) select(hit, true); else if (selected) select(null, true);
  };
  svg.addEventListener('pointerup', (e) => endPointer(e, false));
  svg.addEventListener('pointercancel', (e) => endPointer(e, true));
  svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !pts.size) { cursor = null; updateHud(); } });
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = local(e);
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    touched = true;
    vp.zoomAt(Math.exp(-dy * 0.0015), p.x, p.y);
    schedule();
  }, { passive: false });

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
    const w = container.clientWidth, h = container.clientHeight;
    if (w > 0 && h > 0) { vp.setScreen(w, h); if (!touched) vp.reset(); schedule(); }
  }) : null;
  ro?.observe(container);

  refresh();
  select(selected);
  schedule();

  return {
    select: (sid) => select(sid, false),
    reset,
    refresh,
    zoomBy: (f) => { vp.zoomAt(f); schedule(); },
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      ro?.disconnect();
      container.classList.remove('map');
      svg.remove(); tl.remove(); controls.remove();
    },
  };
}

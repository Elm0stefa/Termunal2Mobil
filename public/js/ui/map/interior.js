// Spine interior map (schematic floor plan). API: mountInterior(container, { spine, interior, getState, onSelect, onBack }).
// Local units (data/interiors/*.js) -> one transformed <g>; labels, gates, facilities and the player live in a
// screen-space overlay so they keep a constant size at any zoom. Selection = { kind: 'facility'|'gate'|'terminal'|'room', id } | null.
import { facilityType } from '../../data/facilities.js';
import { nodeIn, roomAt } from '../../data/interiors/index.js';
import { playerLocation } from '../../core/movement.js';
import { createViewport } from './viewport.js';
import { terminalsIn } from '../../data/terminals.js';
import { declutter, textBox, onScreen } from './declutter.js';
import { attachGestures } from './gestures.js';
import { animateView, SPINE_INSETS } from './transition.js';

const NS = 'http://www.w3.org/2000/svg';
const sv = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  for (const c of kids) if (c != null) el.append(c);
  return el;
};
const html = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const PICK_R = 28;
const RET_PATH = 'M-16 -10V-16H-10M10 -16H16V-10M16 10V16H10M-10 16H-16V10';

// Facility glyph outlines, centred on 0,0 (~26px). Shape = type; the abbreviation sits inside.
const SHAPES = {
  square: () => sv('rect', { x: -12, y: -12, width: 24, height: 24, class: 'int__shape' }),
  circle: () => sv('circle', { r: 13, class: 'int__shape' }),
  diamond: () => sv('path', { d: 'M0 -16L16 0L0 16L-16 0Z', class: 'int__shape' }),
  triangle: () => sv('path', { d: 'M0 -15L15 12H-15Z', class: 'int__shape' }),
  hexagon: () => sv('path', { d: 'M13 0L6.5 -11.5H-6.5L-13 0L-6.5 11.5H6.5Z', class: 'int__shape' }),
};
const outward = (g, size) => {
  if (g.pos.x <= 0) return { x: -1, y: 0 };
  if (g.pos.x >= size.w) return { x: 1, y: 0 };
  if (g.pos.y <= 0) return { x: 0, y: -1 };
  return { x: 0, y: 1 };
};

export function mountInterior(container, { spine, interior, getState, onSelect, onBack, selected = null } = {}) {
  const vp = createViewport({ worldW: interior.size.w, worldH: interior.size.h, screenW: container.clientWidth || 1, screenH: container.clientHeight || 1, minZoom: 0.25, maxZoom: 8, pad: 0 });
  let touched = false, destroyed = false, raf = 0, anim = null, sel = selected, playerSig = '', player = null, labelSig = '';
  const vis = (el, on) => { if (el._v !== on) { el._v = on; el.setAttribute('visibility', on ? 'visible' : 'hidden'); } };
  const homeView = () => vp.fitRect({ x: 0, y: 0, w: interior.size.w, h: interior.size.h }, { ...SPINE_INSETS, t: 52 }); // top: clear of the back/strip bar
  const applyHome = () => { vp.setState(homeView()); };
  container.classList.add('map', 'interior');
  container.dataset.interior = spine.id;

  const svg = sv('svg', { class: 'map__svg int__svg', width: '100%', height: '100%', role: 'img', 'aria-label': `${spine.name} interior` });
  svg.style.touchAction = 'none';
  const world = sv('g', { class: 'int__world' });
  const overlay = sv('g', { class: 'map__overlay' });
  svg.append(world, overlay);

  // ----- world layer -----
  const { w: W, h: H } = interior.size;
  let gd = '';
  for (let x = 0; x <= W; x += 4) gd += `M${x} 0V${H}`;
  for (let y = 0; y <= H; y += 4) gd += `M0 ${y}H${W}`;
  world.append(
    sv('rect', { x: 0, y: 0, width: W, height: H, class: 'int__floor', 'data-silhouette-fill': '1' }),
    sv('path', { d: gd, class: 'map__grid map__grid--minor int__grid' }));
  for (const hl of interior.halls) world.append(sv('rect', { x: hl.rect.x, y: hl.rect.y, width: hl.rect.w, height: hl.rect.h, class: 'int__hall', 'data-hall': hl.id }));
  const roomEls = new Map();
  for (const r of interior.rooms) { const el = sv('rect', { x: r.rect.x, y: r.rect.y, width: r.rect.w, height: r.rect.h, class: 'int__room', 'data-room': r.id }); world.append(el); roomEls.set(r.id, el); }
  for (const d of interior.doors) world.append(sv('rect', { x: d.at.x - 1.5, y: d.at.y, width: 3, height: 1, class: 'int__door', 'data-door': d.room }));
  world.append(sv('rect', { x: 0, y: 0, width: W, height: H, class: 'int__sil', 'data-silhouette': spine.id }));
  for (const g of interior.gates) {
    const o = outward(g, interior.size), vert = o.x !== 0;
    world.append(sv('line', {
      x1: vert ? g.pos.x : g.pos.x - 1.8, y1: vert ? g.pos.y - 1.8 : g.pos.y,
      x2: vert ? g.pos.x : g.pos.x + 1.8, y2: vert ? g.pos.y + 1.8 : g.pos.y, class: 'int__gapcut',
    }));
  }

  // ----- overlay layer -----
  const labels = [];
  for (const hl of interior.halls) { const t = sv('text', { class: 'int__label int__label--hall', 'text-anchor': 'start' }, hl.label); overlay.append(t); labels.push({ t, rect: hl.rect, dx: 6, dy: -6, bottom: true, minW: hl.label.length * 8 + 12, text: hl.label, prio: 5, fs: 9, ls: 0.1 }); } // bottom-left: keeps clear of gate labels
  for (const r of interior.rooms) { const t = sv('text', { class: 'int__label int__label--room', 'text-anchor': 'start' }, r.label); overlay.append(t); labels.push({ t, rect: r.rect, dx: 5, dy: 12, text: r.label, prio: 4, fs: 10, ls: 0.1 }); }

  const gateEls = new Map();
  for (const gt of interior.gates) {
    const o = outward(gt, interior.size);
    const ang = Math.atan2(o.y, o.x) * 180 / Math.PI;
    let lx = 0, ly = 0, anchor = 'middle';
    if (o.x < 0) { lx = 16; ly = 4; anchor = 'start'; } else if (o.x > 0) { lx = -16; ly = 4; anchor = 'end'; } else if (o.y < 0) { ly = 26; } else { ly = -16; }
    const g = sv('g', { class: 'int__gate', 'data-gate': gt.id, 'data-access': gt.access },
      sv('path', { d: 'M-6 -9H3V9H-6', fill: 'none', class: 'int__gate-glyph', transform: `rotate(${ang})` }),
      sv('circle', { r: 1.8, class: 'int__gate-dot' }),
      sv('text', { class: 'int__gate-label', x: lx, y: ly, 'text-anchor': anchor }, gt.code),
      sv('circle', { r: PICK_R, class: 'map__hit' }));
    overlay.append(g);
    gateEls.set(gt.id, { gt, g, lab: g.querySelector('.int__gate-label'), lx, ly, anchor });
  }
  const facEls = new Map();
  for (const f of interior.facilities) {
    const ty = facilityType(f.type) || { abbr: '??', shape: 'square' };
    const g = sv('g', { class: 'int__fac', 'data-facility': f.id, 'data-type': f.type, 'data-shape': ty.shape },
      (SHAPES[ty.shape] || SHAPES.square)(),
      sv('text', { class: 'int__abbr', 'text-anchor': 'middle', y: ty.shape === 'triangle' ? 8 : 4 }, ty.abbr),
      sv('text', { class: 'int__code', 'text-anchor': 'middle', y: 30 }, f.code),
      sv('circle', { r: PICK_R, class: 'map__hit' }));
    overlay.append(g);
    facEls.set(f.id, { f, g, lab: g.querySelector('.int__code') });
  }
  // Neural Terminals: small screen + antenna glyph with 'NT' (distinct from the facility shapes).
  const termEls = new Map();
  for (const t of terminalsIn(spine.id)) {
    const g = sv('g', { class: 'int__term', 'data-terminal': t.id, 'data-class': t.class },
      sv('path', { d: 'M0 -6V-11', class: 'int__tant', fill: 'none' }),
      sv('circle', { cy: -12.5, r: 1.8, class: 'int__tdot' }),
      sv('rect', { x: -10, y: -6, width: 20, height: 13, rx: 1.5, class: 'int__tshape' }),
      sv('text', { class: 'int__tabbr', 'text-anchor': 'middle', y: 3.5 }, 'NT'),
      sv('text', { class: 'int__code', 'text-anchor': 'middle', y: -18 }, t.code),
      sv('circle', { r: PICK_R, class: 'map__hit' }));
    overlay.append(g);
    termEls.set(t.id, { t, g, lab: g.querySelector('.int__code') });
  }
  const reticle = sv('path', { class: 'map__reticle', d: RET_PATH, fill: 'none' });
  reticle.style.display = 'none';
  overlay.append(reticle);
  const playerEl = sv('g', { class: 'map__player int__player', 'data-player': '1', 'data-x': '', 'data-y': '' },
    sv('path', { class: 'map__player-glyph', d: 'M0 -18L-7 -30H7Z' }),
    sv('text', { class: 'map__player-label', x: 10, y: -22 }, 'YOU'));
  playerEl.style.display = 'none';
  overlay.append(playerEl);

  // ----- HTML overlays -----
  const back = html('button', 'int__back', '◂');
  back.type = 'button'; back.setAttribute('aria-label', 'Back to megastructure');
  back.addEventListener('click', () => onBack && onBack());
  back.addEventListener('pointerdown', (e) => e.stopPropagation());
  const strip = html('div', 'int__strip');
  const bar = html('div', 'int__bar');
  bar.append(back, strip);
  const mkBtn = (cls, label, aria, fn) => {
    const b = html('button', `map__btn ${cls}`);
    b.append(html('span', 'map__btn-vis', label));
    b.type = 'button'; b.setAttribute('aria-label', aria);
    b.addEventListener('click', fn);
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.addEventListener('dblclick', (e) => e.stopPropagation());
    return b;
  };
  const controls = html('div', 'map__controls int__controls');
  controls.append(
    mkBtn('map__btn--zin', '+', 'Zoom in', () => { touched = true; vp.zoomAt(1.5); schedule(); }),
    mkBtn('map__btn--zout', '−', 'Zoom out', () => { touched = true; vp.zoomAt(1 / 1.5); schedule(); }),
    mkBtn('map__btn--reset', '⌖', 'Recenter', () => reset()));
  container.append(svg, bar, controls);

  // ----- state / render -----
  const nodePos = (id) => { const n = nodeIn(interior, id); return n && n.pos; };
  function refresh() {
    if (destroyed) return;
    const loc = playerLocation(getState());
    const inside = loc.area === spine.id;
    const sig = `${inside ? loc.node : '-'}`;
    if (sig === playerSig) return;
    playerSig = sig;
    strip.textContent = `${spine.code} · ${inside ? 'YOU ' + loc.code : 'OUTSIDE'}`;
    player = inside ? { node: loc.node, pos: loc.local } : null;
    playerEl.style.display = inside ? '' : 'none';
    if (inside) {
      playerEl.setAttribute('data-x', String(Math.round(loc.macro.x * 100) / 100));
      playerEl.setAttribute('data-y', String(Math.round(loc.macro.y * 100) / 100));
    }
    for (const { f, g } of facEls.values()) g.classList.toggle('is-here', inside && f.id === loc.node);
    for (const { gt, g } of gateEls.values()) g.classList.toggle('is-here', inside && gt.id === loc.node);
    for (const { t, g } of termEls.values()) g.classList.toggle('is-here', inside && t.id === loc.node);
    labelSig = '';
    schedule();
  }
  function schedule() { if (!raf && !destroyed) raf = requestAnimationFrame(frame); }
  function renderNow() { if (raf) { cancelAnimationFrame(raf); raf = 0; } frame(); }
  const place = (el, pos) => { const p = vp.toScreen(pos.x, pos.y); el.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`); return p; };
  function frame() {
    raf = 0;
    if (destroyed) return;
    const st = vp.state();
    const [a, , , , e, f] = vp.matrix();
    world.setAttribute('transform', `matrix(${a} 0 0 ${a} ${e} ${f})`);
    for (const { t, rect, dx, dy, bottom } of labels) {
      const p = vp.toScreen(rect.x, rect.y);
      t.setAttribute('x', (p.x + dx).toFixed(1)); t.setAttribute('y', (p.y + dy + (bottom ? rect.h * st.scale : 0)).toFixed(1));
    }
    for (const { gt, g } of gateEls.values()) place(g, gt.pos);
    for (const { f: fc, g } of facEls.values()) place(g, fc.pos);
    for (const { t, g } of termEls.values()) place(g, t.pos);
    if (player) place(playerEl, player.pos);
    const sp = selPos();
    placeLabels(st);
    if (sp) { reticle.setAttribute('transform', `translate(${sp.x.toFixed(1)} ${sp.y.toFixed(1)})`); reticle.style.display = ''; } else reticle.style.display = 'none';
  }

  // Greedy declutter, priority: YOU > selected > gates > facilities/terminals > rooms > halls (see declutter.js).
  function placeLabels(st) {
    const sig = `${st.scale.toFixed(4)}|${st.tx.toFixed(1)}|${st.ty.toFixed(1)}|${st.screenW}|${st.screenH}|${sel ? sel.kind + sel.id : ''}|${playerSig}`;
    if (sig === labelSig) return;
    labelSig = sig;
    const W = st.screenW, H = st.screenH, items = [];
    const isSel = (id) => sel && sel.id === id;
    if (player) { const p = vp.toScreen(player.pos.x, player.pos.y); items.push({ id: 'you', prio: 0, boxes: [onScreen(textBox('YOU', p.x + 10, p.y - 22, { fs: 10, adv: 0.64 }), W, H)] }); }
    for (const { gt, lx, ly, anchor } of gateEls.values()) {
      const p = vp.toScreen(gt.pos.x, gt.pos.y);
      items.push({ id: 'g:' + gt.id, prio: isSel(gt.id) ? 1 : 2, boxes: [onScreen(textBox(gt.code, p.x + lx, p.y + ly, { fs: 10, anchor }), W, H)] });
    }
    for (const { f } of facEls.values()) { const p = vp.toScreen(f.pos.x, f.pos.y); items.push({ id: 'f:' + f.id, prio: isSel(f.id) ? 1 : 3, boxes: [onScreen(textBox(f.code, p.x, p.y + 30, { fs: 10, anchor: 'middle' }), W, H)] }); }
    for (const { t } of termEls.values()) { const p = vp.toScreen(t.pos.x, t.pos.y); items.push({ id: 't:' + t.id, prio: isSel(t.id) ? 1 : 4.5, boxes: [onScreen(textBox(t.code, p.x, p.y - 18, { fs: 10, anchor: 'middle' }), W, H)] }); }
    labels.forEach((L, i) => {
      const { rect, dx, dy, bottom, minW = 30, text, prio, fs, ls } = L;
      const p = vp.toScreen(rect.x, rect.y), w = rect.w * st.scale, hh = rect.h * st.scale;
      const b = (w < minW || hh < 18) ? null : onScreen(textBox(text, p.x + dx, p.y + dy + (bottom ? hh : 0), { fs, ls }), W, H);
      items.push({ id: 'l:' + i, prio, boxes: [b] });
    });
    // glyphs are obstacles too (placed before any label)
    for (const { f } of facEls.values()) { const p = vp.toScreen(f.pos.x, f.pos.y); items.push({ id: 'fg:' + f.id, prio: 0.5, boxes: [{ x: p.x - 17, y: p.y - 17, w: 34, h: 34 }] }); }
    for (const { t } of termEls.values()) { const p = vp.toScreen(t.pos.x, t.pos.y); items.push({ id: 'tg:' + t.id, prio: 0.5, boxes: [{ x: p.x - 11, y: p.y - 15, w: 22, h: 23 }] }); }
    const res = declutter(items);
    vis(playerEl.querySelector('.map__player-label'), res.get('you') >= 0);
    for (const { gt, lab } of gateEls.values()) vis(lab, res.get('g:' + gt.id) >= 0);
    for (const { f, lab } of facEls.values()) vis(lab, res.get('f:' + f.id) >= 0);
    for (const { t, lab } of termEls.values()) vis(lab, res.get('t:' + t.id) >= 0);
    labels.forEach((L, i) => vis(L.t, res.get('l:' + i) >= 0));
  }
  function selPos() {
    if (!sel) return null;
    const pos = nodePos(sel.id);
    return pos ? vp.toScreen(pos.x, pos.y) : null;
  }

  const same = (a, b) => (a ? a.kind + ':' + a.id : '') === (b ? b.kind + ':' + b.id : '');
  function select(next, fromUser = false) {
    if (next && !(next.kind === 'facility' ? facEls : next.kind === 'terminal' ? termEls : next.kind === 'room' ? roomEls : gateEls).has(next.id)) next = null;
    const changed = !same(next, sel);
    sel = next || null;
    container.dataset.selectedKind = sel?.kind || '';
    container.dataset.selectedId = sel?.id || '';
    for (const { f, g } of facEls.values()) g.classList.toggle('is-selected', sel?.kind === 'facility' && f.id === sel.id);
    for (const { gt, g } of gateEls.values()) g.classList.toggle('is-selected', sel?.kind === 'gate' && gt.id === sel.id);
    for (const { t, g } of termEls.values()) g.classList.toggle('is-selected', sel?.kind === 'terminal' && t.id === sel.id);
    // room highlight: a selected room, or the room of a selected terminal
    const selRoom = sel?.kind === 'room' ? sel.id : sel?.kind === 'terminal' ? termEls.get(sel.id).t.room : '';
    container.dataset.selectedRoom = selRoom || '';
    for (const [id, el] of roomEls) { const on = id === selRoom; el.classList.toggle('is-selected', on); if (on) el.setAttribute('data-room-selected', '1'); else el.removeAttribute('data-room-selected'); }
    schedule();
    if (fromUser && onSelect && (changed || sel)) onSelect(sel);
  }
  function reset() { cancelAnim(); undockMemo = null; docked = null; applyHome(); schedule(); }
  // Card docking: shrink/shift the plan into the screen area the card leaves free so every marker stays tappable.
  let docked = null, undockMemo = null;
  function dock(d) {
    const st = vp.state();
    if (!d) {
      if (!docked) return;
      docked = null;
      const m = undockMemo; undockMemo = null;
      if (m) animateTo({ zoom: m.zoom, tx: m.tx, ty: m.ty, scale: st.scale / st.zoom * m.zoom }, 180);
      return;
    }
    if (!undockMemo) undockMemo = vp.getState();
    docked = d;
    // the card sits at the right, beside the control column: plan = the stage minus (controls + card), clear of the top bar
    const target = vp.fitRect({ x: 0, y: 0, w: W, h: H }, { l: 10, r: 52 + d.w + 10, t: 52, b: 10 });
    if (target.scale >= st.scale) { target.zoom = st.zoom; target.scale = st.scale; target.tx = st.tx; target.ty = st.ty; }
    animateTo(target, 180);
  }
  function cancelAnim() { if (anim) { anim.cancel(); anim = null; } }
  function animateTo(target, ms) {
    cancelAnim(); touched = true;
    const an = animateView(vp, target, ms, renderNow);
    anim = an;
    return an.promise.then((ok) => { if (anim === an) anim = null; return ok; });
  }

  function pick(p) {
    let best = null, bd = PICK_R;
    for (const { f } of facEls.values()) { const q = vp.toScreen(f.pos.x, f.pos.y); const d = Math.hypot(q.x - p.x, q.y - p.y); if (d <= bd) { bd = d; best = { kind: 'facility', id: f.id }; } }
    for (const { gt } of gateEls.values()) { const q = vp.toScreen(gt.pos.x, gt.pos.y); const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = { kind: 'gate', id: gt.id }; } }
    for (const { t } of termEls.values()) { const q = vp.toScreen(t.pos.x, t.pos.y); const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = { kind: 'terminal', id: t.id }; } }
    if (best) return best;
    // no exact glyph hit: the room under the finger (never a hall / empty floor, never a corridor or spine action)
    const wp = vp.toWorld(p.x, p.y), room = roomAt(interior, wp);
    return room ? { kind: 'room', id: room.id } : null;
  }
  const detach = attachGestures(svg, vp, {
    isLocked: () => !!anim,
    onTouch: () => { touched = true; },
    onChange: schedule,
    onTap: (p) => { const hit = pick(p); if (hit) select(hit, true); else if (sel) select(null, true); },
  });
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
    const w = container.clientWidth, h = container.clientHeight;
    if (w > 0 && h > 0) { vp.setScreen(w, h); if (!touched) applyHome(); schedule(); }
  }) : null;
  ro?.observe(container);

  applyHome();
  refresh();
  select(sel);
  renderNow();

  return {
    select: (s) => select(s, false),
    selScreen: () => selPos(),
    size: () => ({ w: container.clientWidth, h: container.clientHeight }),
    refresh, reset, animateTo, dock, docked: () => docked,
    viewport: vp,
    homeView,
    isAnimating: () => !!anim,
    destroy() {
      destroyed = true;
      cancelAnim(); detach();
      if (raf) cancelAnimationFrame(raf);
      ro?.disconnect();
      container.classList.remove('map', 'interior');
      delete container.dataset.interior;
      svg.remove(); bar.remove(); controls.remove();
    },
  };
}

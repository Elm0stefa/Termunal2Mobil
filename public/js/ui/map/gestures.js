// Shared pointer gestures for map-like SVG views: one-finger pan, two-finger pinch, wheel zoom, double-tap zoom,
// and a tap callback (with the M1.1 thresholds). Used by mapview.js and interior.js.
const TAP_MOVE = 8, TAP_MS = 300, DBL_MS = 320, DBL_DIST = 32;

// opts: { onTap(p), onChange(), onTouch(), onHover(p|null), isLocked() }
export function attachGestures(svg, vp, { onTap = () => {}, onChange = () => {}, onTouch = () => {}, onHover = null, isLocked = () => false } = {}) {
  const pts = new Map();
  let gesture = null; // { sx, sy, t, moved, pinched }
  let lastTap = null;
  const local = (e) => { const r = svg.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const dist2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  const down = (e) => {
    if (isLocked()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const p = local(e);
    pts.set(e.pointerId, p);
    try { svg.setPointerCapture(e.pointerId); } catch { /* synthetic ids */ }
    if (pts.size === 1) gesture = { sx: p.x, sy: p.y, t: performance.now(), moved: false, pinched: false };
    else if (gesture) gesture.pinched = true;
    e.preventDefault();
  };
  const move = (e) => {
    const p = local(e);
    if (e.pointerType === 'mouse' && !pts.size && onHover) onHover(p);
    const prev = pts.get(e.pointerId);
    if (!prev) return;
    if (pts.size === 1 && gesture) {
      if (!gesture.moved && Math.hypot(p.x - gesture.sx, p.y - gesture.sy) > TAP_MOVE) gesture.moved = true;
      if (gesture.moved) { onTouch(); vp.panBy(p.x - prev.x, p.y - prev.y); onChange(); }
      pts.set(e.pointerId, p);
    } else if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      const oldMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, oldD = dist2(a, b);
      pts.set(e.pointerId, p);
      const [c, d] = [...pts.values()];
      const mid = { x: (c.x + d.x) / 2, y: (c.y + d.y) / 2 }, nd = dist2(c, d);
      if (gesture) gesture.moved = true;
      onTouch(); vp.panBy(mid.x - oldMid.x, mid.y - oldMid.y);
      if (oldD > 0 && nd > 0) vp.zoomAt(nd / oldD, mid.x, mid.y);
      onChange();
    } else pts.set(e.pointerId, p);
  };
  const end = (e, cancelled) => {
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
    if (lastTap && now - lastTap.t < DBL_MS && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < DBL_DIST) {
      lastTap = null; onTouch(); vp.zoomAt(2, p.x, p.y); onChange(); return;
    }
    lastTap = { t: now, x: p.x, y: p.y };
    onTap(p);
  };
  const up = (e) => end(e, false);
  const cancel = (e) => end(e, true);
  const leave = (e) => { if (e.pointerType === 'mouse' && !pts.size && onHover) onHover(null); };
  const wheel = (e) => {
    e.preventDefault();
    if (isLocked()) return;
    const p = local(e);
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    onTouch();
    vp.zoomAt(Math.exp(-dy * 0.0015), p.x, p.y);
    onChange();
  };
  svg.addEventListener('pointerdown', down);
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', cancel);
  svg.addEventListener('pointerleave', leave);
  svg.addEventListener('wheel', wheel, { passive: false });
  return () => {
    svg.removeEventListener('pointerdown', down); svg.removeEventListener('pointermove', move);
    svg.removeEventListener('pointerup', up); svg.removeEventListener('pointercancel', cancel);
    svg.removeEventListener('pointerleave', leave); svg.removeEventListener('wheel', wheel);
  };
}

// Pure viewport math for the map (DOM-free). World units = grid cells; screen units = CSS px.
// zoom is RELATIVE to "fit" (1 = whole world fits the screen). scale = px per world unit = fit * zoom.
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const insets = (p) => (typeof p === 'number' ? { l: p, r: p, t: p, b: p } : { l: p.l || 0, r: p.r || 0, t: p.t || 0, b: p.b || 0 });
// Macro map: the user may zoom out to 25% of the fitted view.
export const MIN_ZOOM_MACRO = 0.25;

export function createViewport({ worldW, worldH, screenW = 1, screenH = 1, minZoom = 1, maxZoom = 8, margin = 96, homeMaxZoom = 1, home = null, pad = 0, insetR = 0 } = {}) {
  // insetR: screen px on the right kept clear (control column): home view centres / covers in the remaining width.
  // pad: screen px kept clear on each side at fit zoom (e.g. for overlay controls).
  // home: world point reset() centres on (default: world centre).
  // homeMaxZoom > 1: reset() zooms toward "cover" (fills a tall/wide screen) up to this factor, centred on the world.
  let sw = Math.max(1, screenW);
  let sh = Math.max(1, screenH);
  let zoom = 1;
  let tx = 0;
  let ty = 0;

  const fitScale = () => Math.min(Math.max(1, sw - 2 * pad) / worldW, Math.max(1, sh - 2 * pad) / worldH);
  const scale = () => fitScale() * zoom;

  function clampPan() {
    const W = worldW * scale();
    const H = worldH * scale();
    const mx = Math.min(margin, W / 2, sw / 2);
    const my = Math.min(margin, H / 2, sh / 2);
    // the world rectangle must keep at least mx/my px overlapping the screen
    tx = clamp(tx, mx - W, sw - mx);
    ty = clamp(ty, my - H, sh - my);
  }

  function center(z = 1) {
    zoom = clamp(z, minZoom, maxZoom);
    const hx = home ? home.x : worldW / 2, hy = home ? home.y : worldH / 2;
    tx = (sw - insetR) / 2 - hx * scale();
    ty = sh / 2 - hy * scale();
    clampPan();
  }
  const homeZoom = () => Math.min(homeMaxZoom, Math.max((sw - insetR) / worldW, sh / worldH) / fitScale());
  center();

  const api = {
    zoomAt(factor, sx = sw / 2, sy = sh / 2) {
      const next = clamp(zoom * factor, minZoom, maxZoom);
      const r = next / zoom;
      tx = sx - (sx - tx) * r;
      ty = sy - (sy - ty) * r;
      zoom = next;
      clampPan();
      return api.state();
    },
    panBy(dx, dy) { tx += dx; ty += dy; clampPan(); return api.state(); },
    setScreen(w, h) {
      const nw = Math.max(1, w);
      const nh = Math.max(1, h);
      if (nw === sw && nh === sh) return api.state();
      // keep the world point at screen centre fixed
      const cw = api.toWorld(sw / 2, sh / 2);
      sw = nw; sh = nh;
      tx = sw / 2 - cw.x * scale();
      ty = sh / 2 - cw.y * scale();
      clampPan();
      return api.state();
    },
    reset() { center(homeZoom()); return api.state(); },
    fit() { center(); return api.state(); },
    toWorld(sx, sy) { const s = scale(); return { x: (sx - tx) / s, y: (sy - ty) / s }; },
    toScreen(wx, wy) { const s = scale(); return { x: wx * s + tx, y: wy * s + ty }; },
    matrix() { const s = scale(); return [s, 0, 0, s, tx, ty]; },
    state() { return { zoom, scale: scale(), tx, ty, screenW: sw, screenH: sh, worldW, worldH, minZoom, maxZoom }; },
    // Compact view (what an animator interpolates). setState clamps zoom and pan.
    getState() { return { zoom, tx, ty }; },
    setState(v) {
      zoom = clamp(v.zoom, minZoom, maxZoom);
      tx = v.tx; ty = v.ty;
      clampPan();
      return api.state();
    },
    // Pure: the view {zoom,tx,ty,scale} that centres world rect {x,y,w,h} on screen, `p` px clear on every side.
    // p: number (same on every side) or insets { l, r, t, b } (e.g. a right inset keeps the control column clear).
    fitRect(rect, p = pad) {
      const i = insets(p);
      const f = Math.max(1e-6, Math.min(Math.max(1, sw - i.l - i.r) / rect.w, Math.max(1, sh - i.t - i.b) / rect.h));
      const cx = i.l + Math.max(1, sw - i.l - i.r) / 2, cy = i.t + Math.max(1, sh - i.t - i.b) / 2;
      return { zoom: f / fitScale(), scale: f, tx: cx - (rect.x + rect.w / 2) * f, ty: cy - (rect.y + rect.h / 2) * f };
    },
    // Pure: the home view (what reset() produces) without applying it.
    homeView() {
      const z = clamp(homeZoom(), minZoom, maxZoom), s = fitScale() * z;
      const hx = home ? home.x : worldW / 2, hy = home ? home.y : worldH / 2;
      return { zoom: z, scale: s, tx: (sw - insetR) / 2 - hx * s, ty: sh / 2 - hy * s };
    },
  };
  return api;
}

// ---- pure helpers for animation + picking ----
export const easeInOut = (t) => { const x = clamp(t, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };

// Interpolate between two views {zoom,tx,ty,scale} on the same screen {sw,sh}. Scale is interpolated geometrically
// and the world point under the screen centre linearly, so a zoom looks like a camera move (no drift).
export function lerpView(a, b, t, sw, sh) {
  const k = clamp(t, 0, 1);
  if (k <= 0) return { zoom: a.zoom, tx: a.tx, ty: a.ty };
  if (k >= 1) return { zoom: b.zoom, tx: b.tx, ty: b.ty };
  const scale = a.scale * Math.pow(b.scale / a.scale, k);
  const cax = (sw / 2 - a.tx) / a.scale, cay = (sh / 2 - a.ty) / a.scale;
  const cbx = (sw / 2 - b.tx) / b.scale, cby = (sh / 2 - b.ty) / b.scale;
  const cx = cax + (cbx - cax) * k, cy = cay + (cby - cay) * k;
  return { zoom: a.zoom * (scale / a.scale), tx: sw / 2 - cx * scale, ty: sh / 2 - cy * scale };
}

// Distance from point p to the polyline pts ([[x,y],...] or [{x,y}]) — screen/world agnostic.
export function distToPolyline(p, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i].x != null ? [pts[i].x, pts[i].y] : pts[i];
    const [bx, by] = pts[i + 1].x != null ? [pts[i + 1].x, pts[i + 1].y] : pts[i + 1];
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 ? clamp(((p.x - ax) * dx + (p.y - ay) * dy) / l2, 0, 1) : 0;
    best = Math.min(best, Math.hypot(p.x - (ax + t * dx), p.y - (ay + t * dy)));
  }
  return best;
}
export const pointInRect = (p, r) => p.x >= r.x && p.y >= r.y && p.x <= r.x + r.w && p.y <= r.y + r.h;

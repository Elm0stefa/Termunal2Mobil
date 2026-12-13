// Pure viewport math for the map (DOM-free). World units = grid cells; screen units = CSS px.
// zoom is RELATIVE to "fit" (1 = whole world fits the screen). scale = px per world unit = fit * zoom.
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function createViewport({ worldW, worldH, screenW = 1, screenH = 1, minZoom = 1, maxZoom = 8, margin = 96, homeMaxZoom = 1, home = null, pad = 0 } = {}) {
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
    tx = sw / 2 - hx * scale();
    ty = sh / 2 - hy * scale();
    clampPan();
  }
  const homeZoom = () => Math.min(homeMaxZoom, Math.max(sw / worldW, sh / worldH) / fitScale());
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
  };
  return api;
}

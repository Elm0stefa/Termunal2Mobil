import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createViewport } from '../public/js/ui/map/viewport.js';
import { GRID, SECTORS, CORRIDORS } from '../public/js/data/map.js';
import { LOCATIONS } from '../public/js/data/locations.js';

const mk = (o = {}) => createViewport({ worldW: 48, worldH: 32, screenW: 480, screenH: 640, minZoom: 1, maxZoom: 8, ...o });
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} !~ ${b}`);

test('reset fits and centres the world', () => {
  const v = mk();
  const s = v.state();
  near(s.zoom, 1); near(s.scale, 10);
  near(s.tx, 0); near(s.ty, (640 - 320) / 2);
  const c = v.toScreen(24, 16);
  near(c.x, 240); near(c.y, 320);
});

test('zoom is clamped to [min,max]', () => {
  const v = mk();
  v.zoomAt(100); near(v.state().zoom, 8);
  v.zoomAt(0.0001); near(v.state().zoom, 1);
  v.zoomAt(0.5); near(v.state().zoom, 1);
});

test('zoomAt keeps the world point under the cursor fixed', () => {
  const v = mk();
  v.zoomAt(2);
  const sx = 200, sy = 300;
  const w = v.toWorld(sx, sy);
  v.zoomAt(1.7, sx, sy);
  const back = v.toScreen(w.x, w.y);
  near(back.x, sx, 1e-6); near(back.y, sy, 1e-6);
  near(v.state().zoom, 3.4);
});

test('toWorld / toScreen are inverse', () => {
  const v = mk();
  v.zoomAt(3, 100, 100); v.panBy(-37, 21);
  for (const [x, y] of [[0, 0], [10.5, 3.25], [47, 31]]) {
    const s = v.toScreen(x, y), w = v.toWorld(s.x, s.y);
    near(w.x, x); near(w.y, y);
  }
});

test('panBy moves by delta and is clamped so the world cannot leave the screen', () => {
  const v = mk();
  v.zoomAt(4);
  const t0 = v.state();
  v.panBy(10, -5);
  near(v.state().tx, t0.tx + 10); near(v.state().ty, t0.ty - 5);
  v.panBy(1e6, 1e6);
  const hi = v.state();
  assert.ok(hi.tx < hi.screenW && hi.ty < hi.screenH);
  assert.ok(hi.tx > 0 && hi.ty > 0 === true);
  v.panBy(-1e7, -1e7);
  const lo = v.state();
  assert.ok(lo.tx + 48 * lo.scale > 0 && lo.ty + 32 * lo.scale > 0, 'some world remains visible');
  assert.ok(lo.tx + 48 * lo.scale >= 80, 'keeps a margin visible');
});

test('reset / fit recentre after zoom and pan', () => {
  const v = mk();
  v.zoomAt(5, 10, 10); v.panBy(-300, 200);
  v.reset();
  const s = v.state();
  near(s.zoom, 1); near(s.tx, 0); near(s.ty, 160);
  v.zoomAt(2); v.fit();
  near(v.state().zoom, 1);
});

test('setScreen keeps the centre point and refits scale', () => {
  const v = mk();
  v.zoomAt(2);
  const before = v.toWorld(240, 320);
  v.setScreen(1000, 600);
  const s = v.state();
  near(s.screenW, 1000);
  near(s.scale, Math.min(1000 / 48, 600 / 32) * 2);
  const after = v.toWorld(500, 300);
  near(after.x, before.x, 1e-6); near(after.y, before.y, 1e-6);
  v.setScreen(0, 0); // never degenerate
  assert.ok(Number.isFinite(v.state().scale) && v.state().scale > 0);
});

test('matrix reflects scale and translation', () => {
  const v = mk();
  v.zoomAt(2);
  const [a, b, c, d, e, f] = v.matrix();
  const s = v.state();
  near(a, s.scale); near(d, s.scale); near(b, 0); near(c, 0); near(e, s.tx); near(f, s.ty);
});

test('map data: >=10 sectors, locations sit inside their sector, corridors in bounds', () => {
  assert.ok(SECTORS.length >= 10);
  const ids = new Set(SECTORS.map((s) => s.id));
  assert.equal(ids.size, SECTORS.length);
  for (const s of SECTORS) {
    assert.ok(s.rect.x >= 0 && s.rect.y >= 0 && s.rect.x + s.rect.w <= GRID.w && s.rect.y + s.rect.h <= GRID.h, s.id);
    assert.ok(['known', 'unknown', 'sealed'].includes(s.status));
  }
  for (const l of LOCATIONS) {
    const s = SECTORS.find((x) => x.id === l.sector);
    assert.ok(s, `sector for ${l.id}`);
    assert.ok(l.pos.x >= s.rect.x && l.pos.x < s.rect.x + s.rect.w && l.pos.y >= s.rect.y && l.pos.y < s.rect.y + s.rect.h, `${l.id} inside ${s.id}`);
  }
  for (const c of CORRIDORS) for (const [x, y] of c.points) assert.ok(x >= 0 && x <= GRID.w && y >= 0 && y <= GRID.h, c.id);
});

test('homeMaxZoom: reset fills a tall screen up to the cap, centred', async () => {
  const { createViewport } = await import('../public/js/ui/map/viewport.js');
  const v = createViewport({ worldW: 48, worldH: 32, screenW: 400, screenH: 700, homeMaxZoom: 2 });
  const s = v.reset();
  assert.ok(s.zoom > 1 && s.zoom <= 2, 'zoomed toward cover');
  const c = v.toWorld(200, 350);
  assert.ok(Math.abs(c.x - 24) < 0.01 && Math.abs(c.y - 16) < 0.01, 'centred on world');
});

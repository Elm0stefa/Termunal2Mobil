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

// ---- Mod0004: fitRect / getState / setState / lerpView / picking helpers ----
import { easeInOut, lerpView, distToPolyline, pointInRect } from '../public/js/ui/map/viewport.js';

test('fitRect centres the rect and leaves `pad` px on the limiting axis', () => {
  const v = createViewport({ worldW: 48, worldH: 32, screenW: 800, screenH: 360, minZoom: 1, maxZoom: 8, pad: 60 });
  const r = { x: 22, y: 9, w: 20, h: 7 };
  const f = v.fitRect(r, 64);
  near(f.scale, Math.min((800 - 128) / 20, (360 - 128) / 7));
  const before = v.getState();
  v.setState(f);
  const tl = v.toScreen(r.x, r.y), br = v.toScreen(r.x + r.w, r.y + r.h);
  near((tl.x + br.x) / 2, 400, 1e-6); near((tl.y + br.y) / 2, 180, 1e-6);
  near(tl.y, 64, 1e-6); near(360 - br.y, 64, 1e-6); // height is the limiting axis
  assert.notDeepEqual(before, v.getState());
  near(v.state().scale, f.scale, 1e-9);
});

test('fitRect is pure and getState/setState round-trips', () => {
  const v = mk();
  v.zoomAt(2, 100, 100);
  const s0 = v.getState();
  v.fitRect({ x: 0, y: 0, w: 5, h: 5 }, 10);
  assert.deepEqual(v.getState(), s0);
  v.panBy(-20, 15);
  const s1 = v.getState();
  v.reset(); v.setState(s1);
  near(v.getState().zoom, s1.zoom); near(v.getState().tx, s1.tx); near(v.getState().ty, s1.ty);
  v.setState({ zoom: 99, tx: 0, ty: 0 });
  near(v.getState().zoom, 8);
});

test('interior fit at pad P matches macro fitRect of the same sector (no jump)', () => {
  const sw = 915, sh = 412, P = 64, rect = { x: 22, y: 9, w: 20, h: 7 };
  const macro = createViewport({ worldW: 48, worldH: 32, screenW: sw, screenH: sh, minZoom: 1, maxZoom: 8, pad: 60 });
  const inner = createViewport({ worldW: 80, worldH: 28, screenW: sw, screenH: sh, minZoom: 1, maxZoom: 8, pad: P });
  macro.setState(macro.fitRect(rect, P)); inner.reset();
  const a = macro.toScreen(rect.x, rect.y), b = macro.toScreen(rect.x + rect.w, rect.y + rect.h);
  const c = inner.toScreen(0, 0), d = inner.toScreen(80, 28);
  near(a.x, c.x, 1e-6); near(a.y, c.y, 1e-6); near(b.x, d.x, 1e-6); near(b.y, d.y, 1e-6);
});

test('easeInOut is monotone with fixed endpoints; lerpView hits both ends and keeps scale monotone', () => {
  near(easeInOut(0), 0); near(easeInOut(1), 1); near(easeInOut(0.5), 0.5);
  let prev = -1;
  for (let i = 0; i <= 20; i++) { const e = easeInOut(i / 20); assert.ok(e >= prev); prev = e; }
  const v = createViewport({ worldW: 48, worldH: 32, screenW: 800, screenH: 360, pad: 60, maxZoom: 8 });
  const a = { ...v.getState(), scale: v.state().scale };
  const b = v.fitRect({ x: 22, y: 9, w: 20, h: 7 }, 64);
  const e0 = lerpView(a, b, 0, 800, 360), e1 = lerpView(a, b, 1, 800, 360);
  near(e0.tx, a.tx); near(e1.tx, b.tx); near(e1.zoom, b.zoom);
  let last = a.scale;
  for (let i = 1; i <= 10; i++) {
    const m = lerpView(a, b, i / 10, 800, 360);
    const sc = m.zoom * (a.scale / a.zoom);
    assert.ok(sc >= last - 1e-9); last = sc;
  }
});

test('picking helpers: distToPolyline and pointInRect', () => {
  near(distToPolyline({ x: 5, y: 3 }, [[0, 0], [10, 0]]), 3);
  near(distToPolyline({ x: -4, y: 3 }, [[0, 0], [10, 0]]), 5);
  near(distToPolyline({ x: 10, y: 5 }, [[0, 0], [10, 0], [10, 10]]), 0);
  assert.ok(pointInRect({ x: 1, y: 1 }, { x: 0, y: 0, w: 2, h: 2 }));
  assert.ok(!pointInRect({ x: 3, y: 1 }, { x: 0, y: 0, w: 2, h: 2 }));
});

// ---- Mod0005: min zoom, insets, label declutter ----
import { declutter, textBox, intersects, onScreen } from '../public/js/ui/map/declutter.js';
import { MIN_ZOOM_MACRO } from '../public/js/ui/map/viewport.js';

test('macro viewport can zoom out to 25% of fit and no further', () => {
  const v = createViewport({ worldW: GRID.w, worldH: GRID.h, screenW: 860, screenH: 384, minZoom: MIN_ZOOM_MACRO, maxZoom: 8 });
  near(MIN_ZOOM_MACRO, 0.25);
  v.zoomAt(0.5); near(v.state().zoom, 0.5);
  v.zoomAt(0.0001); near(v.state().zoom, 0.25);
  v.zoomAt(1000); near(v.state().zoom, 8);
  // the (small) world stays reachable: it keeps overlapping the screen after a hard pan
  v.zoomAt(0.0001); v.panBy(1e5, 1e5);
  const tl = v.toScreen(0, 0);
  assert.ok(tl.x < 860 && tl.y < 384);
});

test('fitRect accepts insets and centres in the remaining area', () => {
  const v = createViewport({ worldW: 80, worldH: 28, screenW: 800, screenH: 332, minZoom: 0.25, pad: 0 });
  const f = v.fitRect({ x: 0, y: 0, w: 80, h: 28 }, { l: 10, r: 56, t: 10, b: 10 });
  near(f.scale, (800 - 66) / 80);                      // width-limited
  near(f.tx, 10, 1e-6);                                 // flush with the left inset
  near(f.ty + 14 * f.scale, 10 + (332 - 20) / 2, 1e-6); // vertically centred
  assert.equal(v.fitRect({ x: 0, y: 0, w: 80, h: 28 }, 10).scale, v.fitRect({ x: 0, y: 0, w: 80, h: 28 }, { l: 10, r: 10, t: 10, b: 10 }).scale);
});

test('declutter: priority order wins, overlapping lower-priority labels are hidden', () => {
  const box = (x, y, w = 40, h = 12) => ({ x, y, w, h });
  const res = declutter([
    { id: 'low', prio: 5, boxes: [box(10, 10)] },
    { id: 'you', prio: 0, boxes: [box(20, 12)] },   // overlaps low
    { id: 'far', prio: 3, boxes: [box(200, 200)] },
    { id: 'sel', prio: 1, boxes: [box(60, 14)] },    // overlaps you? 20..60 vs 60.. -> touches only (pad 2 => hidden)
  ]);
  assert.equal(res.get('you'), 0);
  assert.equal(res.get('low'), -1);
  assert.equal(res.get('far'), 0);
  assert.equal(res.get('sel'), -1);
});

test('declutter: alternatives fall back (name -> code -> hidden) and null boxes are skipped', () => {
  const placed = { id: 'blocker', prio: 0, boxes: [{ x: 0, y: 0, w: 100, h: 12 }] };
  const a = declutter([placed, { id: 's', prio: 4, boxes: [{ x: 0, y: 0, w: 90, h: 12 }, { x: 0, y: 14, w: 30, h: 12 }] }]);
  assert.equal(a.get('s'), 1);
  const b = declutter([placed, { id: 's', prio: 4, boxes: [{ x: 0, y: 0, w: 90, h: 12 }, { x: 0, y: 2, w: 30, h: 12 }] }]);
  assert.equal(b.get('s'), -1);
  const c = declutter([{ id: 's', prio: 4, boxes: [null, { x: 5, y: 5, w: 10, h: 10 }] }]);
  assert.equal(c.get('s'), 1);
});

test('declutter: result is independent of input order for distinct priorities, stable for ties', () => {
  const items = [
    { id: 'a', prio: 2, boxes: [{ x: 0, y: 0, w: 30, h: 10 }] },
    { id: 'b', prio: 2, boxes: [{ x: 5, y: 0, w: 30, h: 10 }] },
    { id: 'c', prio: 1, boxes: [{ x: 100, y: 0, w: 30, h: 10 }] },
  ];
  const r1 = declutter(items), r2 = declutter([...items].reverse());
  assert.equal(r1.get('a'), 0); assert.equal(r1.get('b'), -1); assert.equal(r1.get('c'), 0);
  assert.equal(r2.get('c'), 0); assert.equal(r2.get('b'), 0); assert.equal(r2.get('a'), -1); // tie -> input order
});

test('declutter helpers: textBox anchors, intersects, onScreen', () => {
  const s = textBox('ABCD', 100, 50, { fs: 10, ls: 0, adv: 0.6 });
  near(s.w, 24); near(s.x, 100); near(s.y, 40); near(s.h, 12);
  near(textBox('ABCD', 100, 50, { fs: 10, ls: 0, adv: 0.6, anchor: 'middle' }).x, 88);
  near(textBox('ABCD', 100, 50, { fs: 10, ls: 0, adv: 0.6, anchor: 'end' }).x, 76);
  assert.ok(intersects({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 }));
  assert.ok(!intersects({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 }));
  assert.equal(onScreen({ x: -50, y: 5, w: 10, h: 10 }, 100, 100), null);
  assert.ok(onScreen({ x: 95, y: 5, w: 10, h: 10 }, 100, 100));
});

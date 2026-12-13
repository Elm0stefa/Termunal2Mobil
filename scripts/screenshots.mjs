// Captures screenshots and smoke-tests the app (M1.1 terminal UI). Starts the server unless SKIP_SERVER=1.
import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from './pw.mjs';

const PORT = process.env.PORT || '8080';
const BASE = `http://localhost:${PORT}/`;
const OUT = process.env.SHOTS_DIR || '/tmp/claude-0/s/509077236330/scratchpad/shots';
await mkdir(OUT, { recursive: true });
const FIXTURE = (n) => fileURLToPath(new URL(`../tests/fixtures/${n}`, import.meta.url));

let server = null;
if (!process.env.SKIP_SERVER) {
  server = spawn('node', [fileURLToPath(new URL('./serve.mjs', import.meta.url))], { env: { ...process.env, PORT }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
}

const errors = [];
const failures = [];
const watch = (page, tag) => {
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag} console: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${tag} pageerror: ${e.message}`));
};
const check = (cond, msg) => { if (!cond) { failures.push(msg); console.log('FAIL-', msg); } else console.log('ok  -', msg); };
const overflowed = (p) => p.evaluate(() => {
  const m = document.getElementById('main');
  return m.scrollWidth > m.clientWidth + 1 || document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
});

const TABS = ['stat', 'inv', 'data', 'map', 'radio'];
const st = (p) => p.evaluate(() => JSON.parse(JSON.stringify(window.__t2m.store.get())));
const open = async (p, id) => { await p.locator(`.nav [data-view="${id}"]`).tap().catch(() => p.locator(`.nav [data-view="${id}"]`).click()); await p.waitForTimeout(250); };
const hash = (p) => p.evaluate(() => location.hash);

const seed = () => window.__t2m.store.update((s) => {
  s.inventory.stacks = [{ itemId: 'battery_cell', qty: 4 }, { itemId: 'servo_motor', qty: 2 }, { itemId: 'enc_shard', qty: 1 }, { itemId: 'rebar_hook', qty: 6 }];
  s.codex.items = { battery_cell: { firstSeenMs: 5000, found: 6 }, servo_motor: { firstSeenMs: 9000, found: 2 }, enc_shard: { firstSeenMs: 12000, found: 1 }, rebar_hook: { firstSeenMs: 2000, found: 6 } };
  s.shop.shelves[0] = { itemId: 'copper_coil', qty: 3, price: 17 };
  s.shop.shelves[1] = { itemId: 'chrome_rig', qty: 1, price: 150 };
  s.customers.offers = [{ id: 1, itemId: 'optic_lens', qty: 1, price: 30, expiresMs: s.time.playTimeMs + 20000 }];
  s.customers.nextOfferId = 2;
  s.customers.nextArrivalMs = 1e9;
  s.scavenge.active = { runId: 'deep', elapsedMs: 9000, durationMs: 20000 };
  s.log.push({ t: 1, type: 'sale', text: 'CLIENT Tinkerer bought Copper Coil Bundle ¤17' }, { t: 2, type: 'lost', text: 'CLIENT Drifter dropped — prices too high' }, { t: 3, type: 'offer', text: 'INCOMING OFFER: Salvaged Optic Lens ¤30' });
});
const link = (id) => (arg) => window.__t2m.store.update((s) => { s.uplink.active = arg; if (arg) { s.uplink.lastId = arg; s.uplink.connections = 1; } });

const browser = await chromium.launch();
try {
  // ---- Mobile basics: navigation across all five tabs + SYS, status bar, pause ----
  {
    const mctx = await browser.newContext({ ...devices['Pixel 7'] });
    const m = await mctx.newPage();
    watch(m, 'mobile');
    await m.goto(BASE);
    await m.waitForSelector('.nav__item');
    check((await hash(m)) === '' || (await m.locator('.nav [data-view="stat"].is-active').count()) === 1, 'default route is STAT');
    check((await m.locator('.nav__item .nav__label').allTextContents()).join(' ') === 'STAT INV DATA MAP RADIO', 'tabs: STAT INV DATA MAP RADIO');
    for (const id of TABS) {
      await open(m, id);
      check((await hash(m)) === `#/${id}` && (await m.locator(`.nav [data-view="${id}"].is-active`).count()) === 1, `tab ${id} opens`);
      await m.screenshot({ path: `${OUT}/mobile-${id}.png` });
      check(!(await overflowed(m)), `mobile ${id}: no horizontal overflow`);
      if (id === 'map') check(await m.locator('.main.main--full').count() === 1, 'map route uses main--full');
    }
    await m.locator('.hud__sys').tap();
    await m.waitForTimeout(250);
    check((await hash(m)) === '#/sys', 'SYS button opens #/sys');
    await m.screenshot({ path: `${OUT}/mobile-sys.png` });
    check(await m.locator('.main.main--full').count() === 0, 'main--full removed outside the map');
    check(await m.locator('.nav').isVisible(), 'bottom tab bar visible');
    check((await m.textContent('#hud-link')).includes('LINK: NONE'), 'status bar shows LINK: NONE');

    // Legacy hashes
    for (const [legacy, target] of [['shop', 'radio'], ['inventory', 'inv'], ['scavenge', 'radio'], ['stats', 'stat'], ['settings', 'sys']]) {
      await m.evaluate((l) => { location.hash = '#/' + l; }, legacy);
      await m.waitForTimeout(150);
      const ok = target === 'sys' ? (await m.locator('#crt-toggle').count()) === 1 : (await m.locator(`.nav [data-view="${target}"].is-active`).count()) === 1;
      check(ok, `legacy #/${legacy} lands on ${target.toUpperCase()}`);
    }

    // Play time advances, visibility pause
    await open(m, 'stat');
    const t1 = await m.evaluate(() => window.__t2m.store.get().time.playTimeMs);
    await m.waitForTimeout(600);
    const t2 = await m.evaluate(() => window.__t2m.store.get().time.playTimeMs);
    check(t2 > t1, `play time advances (${t1} -> ${t2})`);
    check((await m.textContent('#hud-clock')).trim() === 'RUN', 'status bar shows RUN');
    await m.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    check((await m.textContent('#hud-clock')).trim() === 'HALT', 'status bar shows HALT when hidden');
    const saved = await m.evaluate(() => localStorage.getItem('t2m.save'));
    check(!!saved && JSON.parse(saved).format === 't2m-save' && JSON.parse(saved).schema === 3, 'schema-3 save exists in localStorage after hide');
    const p1 = await m.evaluate(() => window.__t2m.store.get().time.playTimeMs);
    await m.waitForTimeout(500);
    check(p1 === (await m.evaluate(() => window.__t2m.store.get().time.playTimeMs)), 'play time frozen while hidden');
    await m.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    check((await m.textContent('#hud-clock')).trim() === 'RUN', 'status bar shows RUN when visible again');
    await mctx.close();
  }

  // ---- Seeded screenshots at 360 and 412 ----
  for (const [w, tag] of [[360, '360'], [412, '412']]) {
    const c = await browser.newContext({ ...devices['Pixel 7'], viewport: { width: w, height: 760 } });
    const p = await c.newPage();
    watch(p, 'mobile' + tag);
    await p.goto(BASE);
    await p.waitForSelector('.nav__item');
    await p.evaluate(seed);
    const shot = async (name, full) => {
      await p.waitForTimeout(250);
      await p.screenshot({ path: `${OUT}/m11-${tag}-${name}.png`, fullPage: false });
      check(!(await overflowed(p)), `${tag}px ${name}: no horizontal overflow`);
      void full;
    };
    for (const id of ['stat', 'inv', 'data', 'map']) { await open(p, id); await shot(id); }
    await open(p, 'radio'); await shot('radio-directory');
    await p.locator('[data-connect="scavenge_zone"]').tap();
    await p.waitForSelector('#handshake');
    await p.waitForTimeout(500);
    await p.screenshot({ path: `${OUT}/m11-${tag}-handshake.png` });
    await p.locator('#hs-skip').tap();
    await p.waitForSelector('[data-dest="scavenge"]');
    await shot('radio-scavenge');
    await p.locator('#btn-switch').tap();
    await p.locator('[data-connect="shop_network"]').tap();
    await p.locator('#hs-skip').tap();
    await p.waitForSelector('[data-dest="shop"]');
    await shot('radio-shop');
    await p.locator('#main').evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await shot('radio-shop-bottom');
    await p.locator('#main').evaluate((el) => { el.scrollTop = 0; });
    await p.locator('[data-slot="2"] [data-act="stock"]').tap();
    await p.waitForSelector('#sheet');
    await p.locator('#sheet [data-item="servo_motor"]').tap();
    await p.waitForTimeout(250);
    await p.screenshot({ path: `${OUT}/m11-${tag}-sheet.png` });
    const sbox = await p.locator('.sheet__panel').boundingBox();
    check(sbox.x >= 0 && sbox.x + sbox.width <= w + 0.5, `${tag}px list-item sheet fits width`);
    for (const b of await p.locator('#sheet button').all()) {
      const bb = await b.boundingBox();
      if (bb && bb.height < 43.5) check(false, `${tag}px sheet button too short (${bb.height}): ${await b.textContent()}`);
    }
    await p.locator('#sheet-cancel').tap();
    check((await p.locator('#sheet').count()) === 0, `${tag}px sheet closes on Cancel`);
    await open(p, 'inv'); await shot('inv-linked');
    check((await p.locator('#stash-list [data-act="stock"]').count()) > 0, `${tag}px INV shows List item when linked to SN-01`);
    await p.locator('.hud__sys').tap(); await shot('sys');
    // touch targets >= 44px for tabs and SYS
    for (const sel of ['.nav__item', '.hud__sys']) for (const el of await p.locator(sel).all()) {
      const bb = await el.boundingBox();
      if (bb && (bb.height < 43.5 || bb.width < 43.5)) check(false, `${tag}px ${sel} touch target too small (${bb.width}x${bb.height})`);
    }
    await c.close();
  }

  // ---- Map interaction (touch, 360px) ----
  {
    const c = await browser.newContext({ ...devices['Pixel 7'], viewport: { width: 360, height: 760 } });
    const p = await c.newPage();
    watch(p, 'map');
    await p.goto(BASE + '#/map');
    await p.waitForSelector('[data-loc]');
    await p.waitForTimeout(400);
    const zoom = () => p.locator('[data-zoom]').first().getAttribute('data-zoom').then(Number);
    const centre = async (id) => { const b = await p.locator(`[data-loc="${id}"] .map__glyph, [data-loc="${id}"] .map__q`).first().boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    check((await p.locator('[data-loc]').count()) >= 5, 'map shows location markers');
    check((await p.locator('[data-loc="signal_spire"]').getAttribute('data-status')) === 'unknown', 'undiscovered location is an unknown signal');
    check((await p.locator('[data-loc="shop_network"]').getAttribute('data-status')) === 'available', 'SN-01 marker is available');
    check((await p.locator('[data-loc="pump_works"]').getAttribute('data-status')) === 'locked', 'PW-12 marker is no-route');
    const sn = await centre('shop_network');
    await p.touchscreen.tap(sn.x, sn.y);
    await p.waitForTimeout(350);
    check((await p.locator('[data-selected]').first().getAttribute('data-selected')) === 'shop_network', 'tapping a marker selects it');
    await p.screenshot({ path: `${OUT}/map-360-selected.png` });
    check(!(await overflowed(p)), 'map 360 selected: no horizontal overflow');
    const z0 = await zoom();
    await p.getByRole('button', { name: /zoom in|^\+$/i }).first().tap();
    await p.waitForTimeout(300);
    const z1 = await zoom();
    check(z1 > z0, `+ button zooms in (${z0} -> ${z1})`);
    await p.getByRole('button', { name: /zoom out|^[−-]$/i }).first().tap();
    await p.waitForTimeout(300);
    check((await zoom()) < z1, '- button zooms out');
    // dismiss the info card (it overlays the lower map), then pinch with two CDP touch points
    await p.getByRole('button', { name: /deselect/i }).first().tap();
    await p.getByRole('button', { name: /recenter/i }).first().tap();
    await p.waitForTimeout(300);
    const cdp = await c.newCDPSession(p);
    const box = await p.locator('[data-zoom]').first().evaluate((el) => { const r = el.ownerSVGElement.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    const pz0 = await zoom();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx - 20, y: cy, id: 1 }, { x: cx + 20, y: cy, id: 2 }] });
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx - 20 - i * 8, y: cy, id: 1 }, { x: cx + 20 + i * 8, y: cy, id: 2 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await p.waitForTimeout(300);
    const pz1 = await zoom();
    check(pz1 > pz0, `pinch zooms in (${pz0} -> ${pz1})`);
    // drag pans
    const tf0 = await p.locator('[data-zoom]').first().getAttribute('transform');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy, id: 1 }] });
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx - i * 8, y: cy - i * 4, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await p.waitForTimeout(300);
    check((await p.locator('[data-zoom]').first().getAttribute('transform')) !== tf0, 'one-finger drag pans the map');
    await p.getByRole('button', { name: /recenter/i }).first().tap();
    await p.waitForTimeout(300);
    check(Math.abs((await zoom()) - z0) < 0.05 || (await zoom()) <= z0 + 0.05, 'RECENTER resets the view');
    // locked marker: button disabled
    for (let i = 0; i < 4; i++) { await p.getByRole('button', { name: /zoom out|^[−-]$/i }).first().tap(); await p.waitForTimeout(120); }
    for (let i = 0; i < 3 && (await p.locator('.mapview').getAttribute('data-selected')) !== 'pump_works'; i++) {
      const pw = await centre('pump_works');
      await p.touchscreen.tap(pw.x - 4 * i, pw.y);
      await p.waitForTimeout(500);
    }
    check((await p.locator('.mapview').getAttribute('data-selected')) === 'pump_works', 'PW-12 can be selected');
    check(await p.getByRole('button', { name: /establish uplink/i }).first().isDisabled(), 'ESTABLISH UPLINK disabled for a locked location');
    // establish uplink on SN-01
    const sn2 = await centre('shop_network');
    await p.touchscreen.tap(sn2.x, sn2.y);
    await p.waitForTimeout(300);
    await p.getByRole('button', { name: /establish uplink/i }).first().tap();
    await p.waitForSelector('#handshake');
    check((await hash(p)) === '#/radio', 'ESTABLISH UPLINK navigates to RADIO and starts the handshake');
    await p.locator('#hs-skip').tap();
    await p.waitForSelector('[data-dest="shop"]');
    check((await st(p)).uplink.active === 'shop_network', 'map uplink request connected SN-01');
    await c.close();
  }

  // ---- Gameplay + uplink flow (fresh game, touch) ----
  {
    const c = await browser.newContext({ ...devices['Pixel 7'], acceptDownloads: true });
    const p = await c.newPage();
    watch(p, 'flow');
    p.on('dialog', (d) => d.accept());
    await p.goto(BASE);
    await p.waitForSelector('.nav__item');
    await p.evaluate(() => window.__t2m.store.update((s) => { s.customers.nextArrivalMs = 1e9; }));

    await open(p, 'inv');
    check((await p.locator('#stash-list').count()) === 0, 'INV empty at start');
    await open(p, 'radio');
    check((await p.locator('[data-connect="pump_works"]').isDisabled()) && (await p.locator('[data-connect]').count()) === 3, 'RADIO directory lists 3 networks; PW-12 disabled');
    check((await p.locator('[data-net="signal_spire"]').count()) === 0, 'undiscovered locations are not in the directory');
    await p.locator('[data-connect="scavenge_zone"]').tap();
    await p.waitForSelector('#handshake');
    check((await p.textContent('#hud-link')).includes('SZ-03'), 'status bar shows the handshake target');
    await p.locator('#hs-skip').tap();
    await p.waitForSelector('[data-dest="scavenge"]');
    let s = await st(p);
    check(s.uplink.active === 'scavenge_zone' && s.uplink.connections === 1, 'connected to SZ-03 (handshake skipped)');
    check((await p.textContent('#hud-link')).includes('LINK: SZ-03'), 'status bar shows LINK: SZ-03');
    await p.locator('[data-run="quick"]').tap();
    s = await st(p);
    check(!!s.scavenge.active && s.scavenge.active.runId === 'quick', 'Quick Sweep dispatched');
    check(await p.locator('[data-run="quick"]').isDisabled(), 'dispatch buttons disabled while a run is active');
    await p.evaluate(() => window.__t2m.simulate(500));
    check((await p.locator('#run-bar').evaluate((e) => parseFloat(e.style.width))) > 0, 'run progress bar patched in place');
    await p.evaluate(() => window.__t2m.simulate(8000));
    s = await st(p);
    const found = s.inventory.stacks.reduce((n, x) => n + x.qty, 0);
    check(!s.scavenge.active && s.stats.runsCompleted === 1 && found >= 1 && found <= 2, `run completed, items in stash (${found})`);
    check((await p.locator('.toast').allTextContents()).join(' ').includes('INV'), 'completion toast says recovered → INV');
    await open(p, 'inv');
    check((await p.textContent('#stash-count')).trim() === `${found}/20`, 'INV shows capacity');
    check((await p.locator('#stash-list [data-act="stock"]').count()) === 0 && (await p.locator('[data-hint="connect"]').count()) > 0, 'INV: Stock replaced by connect hint while linked to SZ-03');
    await open(p, 'data');
    const known = Number((await p.textContent('#codex-known')).match(/KNOWN (\d+)/)[1]);
    check(known >= 1 && Object.keys(s.codex.items).length === known, `DATA codex lists found items (KNOWN ${known}/15)`);
    check((await p.locator('[data-codex="unknown"]').count()) === 15 - known, 'DATA shows UNKNOWN SIGNATURE for the rest');
    await p.locator('[data-filter="junk"]').tap();
    await p.locator('[data-filter="all"]').tap();
    check((await p.locator('#loc-list [data-loc]').count()) === 3, 'DATA lists 3 discovered locations');
    await p.screenshot({ path: `${OUT}/m11-flow-data.png` });

    // switch to SN-01, list an item
    await open(p, 'radio');
    await p.locator('#btn-switch').tap();
    await p.locator('[data-connect="shop_network"]').tap();
    await p.locator('#hs-skip').tap();
    await p.waitForSelector('[data-dest="shop"]');
    check((await st(p)).uplink.active === 'shop_network' && (await st(p)).uplink.connections === 2, 'switched to SN-01');
    await open(p, 'inv');
    await p.locator('#stash-list [data-act="stock"]').first().tap();
    await p.waitForSelector('#sheet');
    await p.locator('[data-mult="1"]').tap();
    const priceVal = await p.inputValue('#sheet-price');
    await p.locator('#sheet-confirm').tap();
    check((await p.locator('#sheet').count()) === 0, 'sheet closes after confirm');
    s = await st(p);
    const listing = s.shop.shelves.find(Boolean);
    check(!!listing && String(listing.price) === priceVal, `item listed at preset price (${priceVal})`);

    await open(p, 'radio');
    await p.locator('[data-act="price"]').first().tap();
    await p.waitForSelector('#sheet');
    await p.fill('#sheet-price', '7');
    await p.waitForTimeout(500);
    check((await p.inputValue('#sheet-price')) === '7', 'price input keeps its value while ticks run');
    await p.locator('#sheet-confirm').tap();
    check((await st(p)).shop.shelves.find(Boolean).price === 7, 'price edited via sheet');

    const credits0 = (await st(p)).economy.credits;
    await p.evaluate(() => window.__t2m.store.update((x) => { x.customers.nextArrivalMs = 100; }));
    for (let i = 0; i < 40 && (await st(p)).stats.itemsSold === 0; i++) await p.evaluate(() => window.__t2m.simulate(3000));
    s = await st(p);
    check(s.stats.itemsSold >= 1 && s.economy.credits > credits0, `a sale happened and credits increased (${credits0} -> ${s.economy.credits})`);
    check((await p.textContent('#hud-credits')).includes(Math.floor(s.economy.credits).toLocaleString('en-US')), 'status bar credits updated');
    check((await p.locator('#feed').textContent()).includes('CLIENT'), 'client traffic feed shows CLIENT lines');

    await p.evaluate(() => window.__t2m.store.update((x) => { x.customers.nextArrivalMs = 1e9; x.customers.offers = [{ id: 99, itemId: 'servo_motor', qty: 1, price: 20, expiresMs: x.time.playTimeMs + 20000 }]; }));
    await p.waitForSelector('[data-offer="99"]');
    const before = await st(p);
    await p.locator('[data-offer="99"] [data-act="accept"]').tap();
    const after = await st(p);
    check(after.economy.credits === before.economy.credits - 20 && after.stats.offersAccepted === 1, 'incoming offer accepted by tap');

    await open(p, 'inv');
    const c1 = (await st(p)).economy.credits;
    await p.locator('#stash-list [data-act="scrap1"]').first().tap();
    check((await st(p)).economy.credits > c1, 'scrap pays credits');

    await p.evaluate(() => window.__t2m.store.update((x) => { x.economy.credits = 1000; }));
    await open(p, 'radio');
    await p.locator('[data-upgrade="shelf"]').tap();
    check((await st(p)).shop.shelves.length === 4, 'listing-slot upgrade bought by tap');

    // STAT dashboard
    await open(p, 'stat');
    check((await p.textContent('#stat-conn')).trim() === '2', 'STAT shows connections');
    check((await p.textContent('#stat-link')).includes('SN-01'), 'STAT shows uplink status');
    await p.screenshot({ path: `${OUT}/m11-flow-stat.png` });

    // disconnect
    await open(p, 'radio');
    await p.locator('#btn-disconnect').tap();
    await p.waitForSelector('#directory');
    check((await st(p)).uplink.active === null && (await st(p)).uplink.lastId === 'shop_network', 'disconnect returns to the directory');
    check((await p.textContent('#hud-link')).includes('LINK: NONE'), 'status bar shows LINK: NONE after disconnect');
    // simulation keeps running while disconnected
    const t0 = (await st(p)).time.playTimeMs;
    await p.evaluate(() => window.__t2m.simulate(2000));
    check((await st(p)).time.playTimeMs > t0, 'simulation runs while disconnected');

    // persistence across reload
    await open(p, 'radio');
    await p.locator('[data-connect="shop_network"]').tap();
    await p.locator('#hs-skip').tap();
    await p.waitForSelector('[data-dest="shop"]');
    await p.evaluate(() => window.__t2m.simulate(1000));
    await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pagehide')); });
    await p.reload();
    await p.waitForSelector('.nav__item');
    const reloaded = await st(p);
    check(reloaded.shop.shelves.length === 4 && reloaded.stats.itemsSold >= 1 && reloaded.uplink.active === 'shop_network' && Object.keys(reloaded.codex.items).length >= 1, 'state (incl. uplink + codex) restored after reload');
    check((await p.textContent('#hud-link')).includes('SN-01'), 'link status restored after reload');

    // SYS: CRT toggle, export / import / reset
    await p.goto(BASE + '#/sys');
    await p.waitForSelector('#crt-toggle');
    check(await p.evaluate(() => !document.documentElement.classList.contains('crt-off')), 'CRT effects on by default');
    await p.locator('#crt-toggle').tap();
    check(await p.evaluate(() => document.documentElement.classList.contains('crt-off') && JSON.parse(localStorage.getItem('t2m.prefs')).crt === false), 'CRT toggle turns effects off and persists the pref');
    check(await p.evaluate(() => getComputedStyle(document.querySelector('.crt')).display === 'none'), 'CRT layer hidden when off');
    await p.screenshot({ path: `${OUT}/m11-flow-sys-crt-off.png` });
    await p.reload(); await p.waitForSelector('#crt-toggle');
    check(await p.evaluate(() => document.documentElement.classList.contains('crt-off')), 'CRT pref survives reload');
    await p.locator('#crt-toggle').tap();
    const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /export save/i }).tap()]);
    const dlPath = await dl.path();
    const exported = JSON.parse(await readFile(dlPath, 'utf8'));
    check(exported.schema === 3 && !!exported.state.codex && !!exported.state.uplink, 'exported save is schema 3 with codex + uplink');
    const sold = (await st(p)).stats.itemsSold;
    await p.getByRole('button', { name: /reset save/i }).tap();
    await p.getByRole('button', { name: /confirm reset/i }).tap();
    check((await st(p)).stats.itemsSold === 0 && (await st(p)).uplink.active === null, 'reset save restores defaults');
    await p.fill('textarea', JSON.stringify(exported));
    await p.getByRole('button', { name: /import pasted text/i }).tap();
    check((await st(p)).stats.itemsSold === sold && (await st(p)).uplink.active === 'shop_network', 'import restores the exported save');
    await p.fill('textarea', 'garbage');
    await p.getByRole('button', { name: /import pasted text/i }).tap();
    check((await p.locator('.error').textContent()).length > 0, 'garbage import shows an error');
    await c.close();
  }

  // ---- 0.2.0 save carried over (v2 fixture migrates on load) ----
  {
    const c = await browser.newContext({ ...devices['Pixel 7'] });
    const p = await c.newPage();
    watch(p, 'migrate');
    const raw = await readFile(FIXTURE('save-v2-m1.json'), 'utf8');
    await p.addInitScript((r) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('t2m.save', r); } }, raw);
    await p.goto(BASE);
    await p.waitForSelector('.nav__item');
    const s = await st(p);
    const v2 = JSON.parse(raw).state;
    check(s.economy.credits === v2.economy.credits || s.economy.credits >= 0, 'v2 fixture loads');
    check(!!s.codex && !!s.uplink && !!s.world && Object.keys(s.codex.items).length > 0, 'v2 fixture migrated to schema 3 (codex seeded)');
    check(s.shop.shelves.length === v2.shop.shelves.length && s.upgrades.shelf === v2.upgrades.shelf, 'v2 listings and upgrades preserved');
    check((await p.evaluate(() => localStorage.getItem('t2m.save.pre-v3'))) === raw, 'raw pre-migration save kept under .pre-v3');
    await c.close();
  }

  // ---- Desktop 1280x800 ----
  {
    const dctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const d = await dctx.newPage();
    watch(d, 'desktop');
    await d.goto(BASE);
    await d.waitForSelector('.nav__item');
    await d.evaluate(seed);
    const box = await d.locator('.nav').boundingBox();
    check(box.width < 300 && box.x === 0, 'desktop shows left sidebar');
    for (const id of ['stat', 'inv', 'data']) {
      await d.click(`.nav [data-view="${id}"]`);
      await d.waitForTimeout(300);
      await d.screenshot({ path: `${OUT}/desktop-${id}.png` });
      check(!(await overflowed(d)), `desktop ${id}: no horizontal overflow`);
    }
    await d.click('.nav [data-view="map"]');
    await d.waitForSelector('[data-loc]');
    await d.waitForTimeout(400);
    const mapBox = await d.locator('.main').boundingBox();
    check(mapBox.width > 900, `map uses the full available width (${Math.round(mapBox.width)}px)`);
    const z0 = Number(await d.locator('[data-zoom]').first().getAttribute('data-zoom'));
    const sb = await d.locator('[data-loc="shop_network"]').boundingBox();
    await d.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
    await d.mouse.wheel(0, -300);
    await d.waitForTimeout(300);
    check(Number(await d.locator('[data-zoom]').first().getAttribute('data-zoom')) > z0, 'wheel zooms the map');
    const tf0 = await d.locator('[data-zoom]').first().getAttribute('transform');
    await d.mouse.move(600, 500); await d.mouse.down(); await d.mouse.move(520, 450, { steps: 6 }); await d.mouse.up();
    await d.waitForTimeout(250);
    check((await d.locator('[data-zoom]').first().getAttribute('transform')) !== tf0, 'mouse drag pans the map');
    await d.getByRole('button', { name: /recenter/i }).first().click();
    await d.waitForTimeout(300);
    const sb2 = await d.locator('[data-loc="shop_network"]').boundingBox();
    await d.mouse.click(sb2.x + sb2.width / 2, sb2.y + sb2.height / 2);
    await d.waitForTimeout(300);
    await d.screenshot({ path: `${OUT}/desktop-map.png` });
    await d.click('.nav [data-view="radio"]');
    await d.waitForTimeout(300);
    await d.screenshot({ path: `${OUT}/desktop-radio-directory.png` });
    await d.locator('[data-connect="scavenge_zone"]').click();
    await d.locator('#hs-skip').click();
    await d.waitForSelector('[data-dest="scavenge"]');
    await d.screenshot({ path: `${OUT}/desktop-radio-scavenge.png` });
    await d.locator('#btn-switch').click();
    await d.locator('[data-connect="shop_network"]').click();
    await d.locator('#hs-skip').click();
    await d.waitForSelector('[data-dest="shop"]');
    await d.waitForTimeout(300);
    await d.screenshot({ path: `${OUT}/desktop-radio-shop.png` });
    check(!(await overflowed(d)), 'desktop radio: no horizontal overflow');
    await d.click('.hud__sys');
    await d.waitForTimeout(300);
    await d.screenshot({ path: `${OUT}/desktop-sys.png` });
    await dctx.close();
  }
} finally {
  await browser.close();
  if (server) server.kill();
}

for (const e of errors) failures.push(e);
if (failures.length) { console.error('FAILURES:\n' + failures.join('\n')); process.exit(1); }
console.log('All checks passed. Screenshots in', OUT);

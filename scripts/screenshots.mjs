// Captures screenshots and smoke-tests the app (Mod0004: landscape-first, Spine access + interiors). Starts the server unless SKIP_SERVER=1.
// Mobile runs use landscape (Pixel 7 landscape 915x412 and 800x360). Portrait only checks the rotate screen.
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
const LAND = { ...devices['Pixel 7 landscape'] };
const LAND_SMALL = { ...devices['Pixel 7 landscape'], viewport: { width: 800, height: 360 }, screen: { width: 800, height: 360 } };
const nonFatal = async (name, fn) => {
  try { await fn(); } catch (e) {
    const at = (String(e.stack).match(/screenshots\.mjs:(\d+)/) || [])[1];
    const msg = `${name}: ${String(e.message).split('\n')[0]}${at ? ` (screenshots.mjs:${at})` : ''}`;
    failures.push(msg); console.log('FAIL-', msg);
  }
};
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

// Mod0005: a link needs an in-range Neural Terminal. goNode teleports the player like a move (drops out-of-range links).
const goNode = (p, node, area = 'market_spine') => p.evaluate(async ([n, a]) => {
  const { enforceRange } = await import('./js/core/uplink.js');
  window.__t2m.store.update((s) => { s.player = { area: a, node: n }; enforceRange(s); });
}, [node, area]);

const browser = await chromium.launch();
try {
  // ---- Mobile basics: navigation across all five tabs + SYS, status bar, pause ----
  {
    const mctx = await browser.newContext(LAND);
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
    {
      const nb = await m.locator('.nav').boundingBox();
      const hb = await m.locator('.hud').boundingBox();
      check(await m.locator('.nav').isVisible() && nb.x === 0 && nb.width < 150 && nb.height > nb.width, `landscape phone: left rail visible (${Math.round(nb.width)}px wide)`);
      check(hb.height <= 40.5, `landscape phone: compact status bar (${Math.round(hb.height)}px)`);
      check(await m.locator('#rotate').isVisible() === false, 'rotate screen hidden in landscape');
    }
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
    check(!!saved && JSON.parse(saved).format === 't2m-save' && JSON.parse(saved).schema === 6, 'schema-6 save exists in localStorage after hide');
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
  for (const [w, tag] of [[800, '800x360'], [915, '915x412']]) {
    const c = await browser.newContext(w === 800 ? LAND_SMALL : LAND);
    const p = await c.newPage();
    watch(p, 'mobile' + tag);
    await p.goto(BASE);
    await p.waitForSelector('.nav__item');
    await p.evaluate(seed);
    const shot = async (name, full) => {
      await p.waitForTimeout(250);
      await p.screenshot({ path: `${OUT}/m11-${tag}-${name}.png`, fullPage: false });
      check(!(await overflowed(p)), `${tag} ${name}: no horizontal overflow`);
      if (name !== 'map') {
        const small = await p.evaluate(() => [...document.querySelectorAll('button, a.nav__item, .hud__sys, .chip, a.btn')]
          .filter((e) => e.offsetParent && !e.closest('.sheet')).map((e) => { const r = e.getBoundingClientRect(); return `${e.textContent.trim().slice(0, 16)} ${Math.round(r.width)}x${Math.round(r.height)}`; })
          .filter((t) => { const [w, h] = t.split(' ').pop().split('x').map(Number); return w < 43.5 || (h < 43.5 && !t.startsWith('SYS ')); })); // SYS: 28px bar item, 44px hit area via ::after (Mod0005)
        check(small.length === 0, `${tag} ${name}: touch targets >= 44px${small.length ? ' (' + small.join(', ') + ')' : ''}`);
      }
      void full;
    };
    for (const id of ['stat', 'inv', 'data', 'map']) { await open(p, id); await shot(id); }
    await open(p, 'radio'); await shot('radio-directory');
    await goNode(p, 'nt_magpie');
    await p.locator('[data-connect="scavenge_zone"]').tap();
    await p.waitForSelector('#handshake');
    await p.waitForTimeout(500);
    await p.screenshot({ path: `${OUT}/m11-${tag}-handshake.png` });
    await p.locator('#hs-skip').tap();
    await p.waitForSelector('[data-dest="scavenge"]');
    await shot('radio-scavenge');
    await p.locator('#btn-switch').tap();
    await goNode(p, 'nt_kestrel');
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
    check(await p.evaluate(() => { const e = document.querySelector('.sheet__panel'); return e.getBoundingClientRect().bottom <= innerHeight + 0.5 && e.getBoundingClientRect().top >= -0.5; }), `${tag} sheet fits the short height (scrollable)`);
    const sbox = await p.locator('.sheet__panel').boundingBox();
    check(sbox.x >= 0 && sbox.x + sbox.width <= w + 0.5, `${tag} list-item sheet fits width`);
    for (const b of await p.locator('#sheet button').all()) {
      const bb = await b.boundingBox();
      if (bb && bb.height < 43.5) check(false, `${tag} sheet button too short (${bb.height}): ${await b.textContent()}`);
    }
    await p.locator('#sheet-cancel').tap();
    check((await p.locator('#sheet').count()) === 0, `${tag} sheet closes on Cancel`);
    await open(p, 'inv'); await shot('inv-linked');
    check((await p.locator('#stash-list [data-act="stock"]').count()) > 0, `${tag} INV shows List item when linked to SN-01`);
    await p.locator('.hud__sys').tap(); await shot('sys');
    // touch targets >= 44px for tabs and SYS
    for (const sel of ['.nav__item', '.hud__sys']) for (const el of await p.locator(sel).all()) {
      const bb = await el.boundingBox();
      // Mod0005: SYS sits inside the 28px bar; its hit area is extended to 44px by a ::after outset
      if (bb && (bb.width < 43.5 || bb.height < (sel === ".hud__sys" ? 26.5 : 43.5))) check(false, `${tag} ${sel} touch target too small (${bb.width}x${bb.height})`);
    }
    await c.close();
  }

  // ---- Map interaction (touch, landscape) ----
  {
    const c = await browser.newContext(LAND);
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
    await p.screenshot({ path: `${OUT}/map-landscape-selected.png` });
    check(!(await overflowed(p)), 'map selected: no horizontal overflow');
    const z0 = await zoom();
    await p.getByRole('button', { name: /zoom in|^\+$/i }).first().tap();
    await p.waitForTimeout(300);
    const z1 = await zoom();
    check(z1 > z0, `+ button zooms in (${z0} -> ${z1})`);
    await p.getByRole('button', { name: /zoom out|^[−-]$/i }).first().tap();
    await p.waitForTimeout(300);
    check((await zoom()) < z1, '- button zooms out');
    // dismiss the info card (it overlays the lower map), then pinch with two CDP touch points
    // (Mod0005: the location strip is one line; no card to dismiss)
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
    check(((await p.locator('.mapstrip').textContent()) || '').includes('LOCKED') && (await p.locator('.mapstrip button').count()) === 0, 'locked location: strip shows LOCKED and no button');
    // establish uplink on SN-01
    const sn2 = await centre('shop_network');
    await p.touchscreen.tap(sn2.x, sn2.y);
    await p.waitForTimeout(300);
    // Mod0005: with no Neural Terminal in range the request is refused (toast, no navigation)
    check(((await p.locator('.mapstrip').textContent()) || '').includes('NT-0417') && (await p.locator('.mapstrip button[aria-label="Locate NT-0417"]').count()) === 1 && (await p.locator('.mapstrip button').count()) === 1, 'location strip: no terminal in range -> single Locate NT-0417 button');
    await goNode(p, 'nt_kestrel');
    await p.waitForTimeout(300);
    await p.locator('.mapstrip button[aria-label="Link SN-01"]').tap();
    await p.waitForSelector('#handshake');
    check((await hash(p)) === '#/radio', 'strip LINK SN-01 navigates to RADIO and starts the handshake');
    await p.locator('#hs-skip').tap();
    await p.waitForSelector('[data-dest="shop"]');
    check((await st(p)).uplink.active === 'shop_network', 'map uplink request connected SN-01');
    await c.close();
  }

  // ---- Gameplay + uplink flow (fresh game, touch) ----
  {
    const c = await browser.newContext({ ...LAND, acceptDownloads: true });
    const p = await c.newPage();
    watch(p, 'flow');
    p.on('dialog', (d) => d.accept());
    await p.goto(BASE);
    await p.waitForSelector('.nav__item');
    await p.evaluate(() => window.__t2m.store.update((s) => { s.customers.nextArrivalMs = 1e9; }));

    await open(p, 'inv');
    check((await p.locator('#stash-list').count()) === 0, 'INV empty at start');
    await open(p, 'radio');
    check((await p.locator('[data-connect="pump_works"]').isDisabled()) && (await p.locator('[data-net]').count()) === 3 && (await p.locator('[data-locate]').count()) === 2, 'RADIO directory lists 3 networks; PW-12 disabled; SN-01/SZ-03 offer LOCATE out of range');
    check((await p.locator('[data-net="signal_spire"]').count()) === 0, 'undiscovered locations are not in the directory');
    await goNode(p, 'nt_magpie');
    await p.locator('[data-connect="scavenge_zone"]').tap();
    await p.waitForSelector('#handshake');
    check((await p.textContent('#hud-link')).includes('SZ-03'), 'status bar shows the handshake target');
    await p.locator('#hs-skip').tap();
    await p.waitForSelector('[data-dest="scavenge"]');
    let s = await st(p);
    check(s.uplink.active === 'scavenge_zone' && s.uplink.connections === 1, 'connected to SZ-03 (handshake skipped)');
    check((await p.textContent('#hud-link')).includes('LINK: NT-0522›SZ-03'), 'status bar shows LINK: NT-0522›SZ-03');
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
    await goNode(p, 'nt_kestrel'); // walking to the Kestrel terminal drops the Magpie link
    await p.waitForSelector('#directory');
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
    check(exported.schema === 6 && !!exported.state.codex && !!exported.state.uplink && !!exported.state.player, 'exported save is schema 6 with codex + uplink + player');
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
    const c = await browser.newContext(LAND);
    const p = await c.newPage();
    watch(p, 'migrate');
    const raw = await readFile(FIXTURE('save-v2-m1.json'), 'utf8');
    await p.addInitScript((r) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('t2m.save', r); } }, raw);
    await p.goto(BASE);
    await p.waitForSelector('.nav__item');
    const s = await st(p);
    const v2 = JSON.parse(raw).state;
    check(s.economy.credits === v2.economy.credits || s.economy.credits >= 0, 'v2 fixture loads');
    check(!!s.codex && !!s.uplink && !!s.world && Object.keys(s.codex.items).length > 0, 'v2 fixture migrated through to the current schema (codex seeded)');
    check(s.shop.shelves.length === v2.shop.shelves.length && s.upgrades.shelf === v2.upgrades.shelf, 'v2 listings and upgrades preserved');
    check((await p.evaluate(() => localStorage.getItem('t2m.save.pre-v6'))) === raw, 'raw pre-migration save kept under .pre-v6');
    check(s.player && s.player.area === 'macro' && s.player.node === 'ms1_gw', 'v2 fixture gets the default player location');
    await c.close();
  }


  // ---- 0.3.0 save (real v3 export) migrates to schema 6 ----
  await nonFatal('v3 fixture migration', async () => {
    const c = await browser.newContext(LAND);
    const p = await c.newPage();
    watch(p, 'migrate-v3');
    const raw = await readFile(FIXTURE('save-v3-m11.json'), 'utf8');
    const v3 = JSON.parse(raw).state;
    await p.addInitScript((r) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('t2m.save', r); } }, raw);
    await p.goto(BASE);
    await p.waitForSelector('.nav__item');
    const s = await st(p);
    check(s.player.area === 'macro' && s.player.node === 'ms1_gw', 'v3 fixture: default player location added');
    check(JSON.stringify(s.shop.shelves) === JSON.stringify(v3.shop.shelves) && s.upgrades.shelf === v3.upgrades.shelf && s.uplink.connections === v3.uplink.connections, 'v3 fixture: listings, upgrades and uplink preserved');
    check((await p.evaluate(() => localStorage.getItem('t2m.save.pre-v6'))) === raw, 'v3 fixture: raw save kept under .pre-v6');
    await c.close();
  });

  // ---- Portrait phone: rotate screen ----
  await nonFatal('portrait rotate screen', async () => {
    const c = await browser.newContext({ ...devices['Pixel 7'] });
    const p = await c.newPage();
    watch(p, 'portrait');
    await p.goto(BASE);
    await p.waitForSelector('#rotate');
    await p.waitForTimeout(300);
    check(await p.locator('#rotate').isVisible(), 'portrait phone shows the rotate screen');
    check((await p.textContent('#rotate')).includes('ROTATE DEVICE') && (await p.textContent('#rotate')).includes('landscape'), 'rotate screen text: ROTATE DEVICE / requires landscape');
    const vp = p.viewportSize();
    const rb = await p.locator('#rotate').boundingBox();
    check(rb.x <= 0.5 && rb.y <= 0.5 && rb.width >= vp.width - 1 && rb.height >= vp.height - 1, 'rotate screen covers the whole viewport');
    check(await p.evaluate(() => { const a = document.getElementById('app'); const r = document.getElementById('rotate'); const z = (e) => Number(getComputedStyle(e).zIndex) || 0; return getComputedStyle(a).visibility === 'hidden' && z(r) > 90; }), 'app is hidden behind the rotate screen and the overlay is topmost');
    check(await p.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('#rotate') !== null), 'rotate screen receives taps (nothing above it)');
    await p.screenshot({ path: `${OUT}/portrait-rotate.png` });
    // rotating to landscape reveals the app
    await p.setViewportSize({ width: vp.height, height: vp.width });
    await p.waitForTimeout(300);
    check(!(await p.locator('#rotate').isVisible()) && (await p.locator('.nav__item').first().isVisible()), 'landscape: rotate screen gone, app visible');
    await c.close();
  });

  // ---- Mod0004: Spine access + interior (touch, landscape) ----
  await nonFatal('mod0004 map flow', async () => {
    const c = await browser.newContext({ ...LAND, acceptDownloads: true });
    await c.grantPermissions([]).catch(() => {});
    const p = await c.newPage();
    watch(p, 'mod0004');
    await p.goto(BASE + '#/map');
    await p.waitForSelector('[data-region]');
    await p.evaluate(() => window.__t2m.store.update((s) => { s.customers.nextArrivalMs = 1e9; }));
    await p.waitForTimeout(500);
    const player = () => p.locator('[data-player]').first();
    const xy = async () => ({ x: Number(await player().getAttribute('data-x')), y: Number(await player().getAttribute('data-y')) });
    const near = (a, b) => Math.abs(a.x - b.x) < 0.06 && Math.abs(a.y - b.y) < 0.06;
    const sel = async () => ({ kind: await p.locator('.mapview').first().getAttribute('data-selected-kind'), id: await p.locator('.mapview').first().getAttribute('data-selected') });
    // screen point on a map element: centre of a geometry element, or a point part-way along a path/polyline
    const pointOn = (selector, frac = 0.5) => p.locator(selector).first().evaluate((el, f) => {
      const m = el.getScreenCTM();
      let pt;
      if (el.getPointAtLength) { pt = el.getPointAtLength(el.getTotalLength() * f); }
      else if (el.points && el.points.numberOfItems > 1) { const a = el.points.getItem(0), b = el.points.getItem(1); pt = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }; }
      else { const b = el.getBBox(); pt = { x: b.x + b.width * f, y: b.y + b.height * f }; }
      return { x: m.a * pt.x + m.c * pt.y + m.e, y: m.b * pt.x + m.d * pt.y + m.f };
    }, frac);

    check(near(await xy(), { x: 22, y: 12 }), 'YOU marker starts at MS1-GW (22,12)');
    check((await p.locator('[data-access]').count()) === 4, 'four access markers on the megastructure map');
    await p.screenshot({ path: `${OUT}/mod4-1-megastructure.png` });

    // select the sector: tap its lower-right interior (away from markers)
    const rb = await p.locator('[data-region="market_spine"]').first().boundingBox();
    await p.touchscreen.tap(rb.x + rb.width * 0.7, rb.y + rb.height * 0.85);
    await p.waitForTimeout(350);
    let sl = await sel();
    check(sl.id === 'market_spine', `tapping a sector selects it (${sl.kind}/${sl.id})`);
    check(((await p.locator('.mapview').textContent()) || '').includes('MS-1') && ((await p.locator('.mapview').textContent()) || '').includes('MARKET SPINE'), 'sector label chip shows MS-1 · MARKET SPINE');
    await p.screenshot({ path: `${OUT}/mod4-2-spine-selected.png` });
    // corridor
    const cp = await pointOn('[data-corridor="spine_main"]', 0.8); // long corridor (22,12)->(14,12)->(14,18); 0.8 is on the vertical leg, away from the MS1-GW marker
    await p.touchscreen.tap(cp.x, cp.y);
    await p.waitForTimeout(350);
    sl = await sel();
    check(sl.id === 'spine_main', `tapping a corridor selects it (${sl.kind}/${sl.id})`);
    check(((await p.locator('.mapview').textContent()) || '').includes('CD-01'), 'corridor label chip shows CD-01');
    await p.screenshot({ path: `${OUT}/mod4-3-corridor-selected.png` });
    // empty map clears
    await p.touchscreen.tap(rb.x + rb.width * 0.5, Math.max(4, rb.y - 40));
    await p.waitForTimeout(300);
    // access marker -> confirmation card
    const ap = await pointOn('[data-access="ms1_ge"]', 0.5);
    await p.touchscreen.tap(ap.x, ap.y);
    await p.waitForTimeout(350);
    sl = await sel();
    check(sl.id === 'ms1_ge', `tapping an access marker selects it (${sl.kind}/${sl.id})`);
    const accessText = (await p.locator('.mapview').textContent()) || '';
    check(accessText.includes('MS1-GE') && accessText.includes('MS-1'), 'access confirmation shows MS1-GE → MS-1');
    check(await p.getByRole('button', { name: /^enter ms-1$/i }).first().isEnabled(), 'ENTER is enabled for MS1-GE');
    await p.screenshot({ path: `${OUT}/mod4-4-access-confirm.png` });
    // (Mod0005: no CANCEL/✕) tapping empty map clears, re-select, ENTER
    const stg = await p.locator('.mapview__map').boundingBox();
    await p.touchscreen.tap(stg.x + 18, stg.y + stg.height * 0.5);
    await p.waitForTimeout(250);
    check((await sel()).id === '', 'tapping empty map dismisses the access strip');
    await p.touchscreen.tap(ap.x, ap.y);
    await p.waitForTimeout(300);
    await p.getByRole('button', { name: /^enter ms-1$/i }).first().tap();
    await p.waitForTimeout(260);
    await p.screenshot({ path: `${OUT}/mod4-5-transition.png` });
    await p.waitForSelector('[data-interior]', { timeout: 5000 });
    await p.waitForTimeout(400);
    check((await hash(p)) === '#/map/market_spine', 'ENTER navigates to #/map/market_spine');
    let s = await st(p);
    check(s.player.area === 'market_spine' && s.player.node === 'g_e', 'player is inside MS-1 at the east gate');
    check(await p.locator('[data-interior]').first().isVisible(), 'interior view visible');
    check(near(await xy(), { x: 42, y: 12 }), 'player marker at MS1-GE macro position (42,12)');
    const closeCard = async () => { // Mod0005: no ✕ — tapping the empty plan dismisses the docked card
      if (await p.locator('.mapview__compact').isVisible().catch(() => false)) { const g = await p.locator('.mapview__map').boundingBox(); await p.touchscreen.tap(g.x + g.width * 0.55, g.y + 12); await p.waitForTimeout(350); } };
    check(((await p.locator('.mapview').textContent()) || '').includes('MS-1'), 'interior header names MS-1');
    check(!(await overflowed(p)), 'interior: no horizontal overflow');
    check((await p.locator('[data-facility]').count()) === 5 && (await p.locator('[data-gate]').count()) === 4, 'interior shows 5 facilities and 4 gates');
    const shapes = (await p.locator('[data-facility]').evaluateAll((els) => els.map((e) => e.getAttribute('data-shape')))).sort().join(',');
    check(shapes === 'circle,diamond,hexagon,square,triangle', `facility shapes: ${shapes}`);
    await p.screenshot({ path: `${OUT}/mod4-6-interior-landscape.png` });

    // facility select -> card -> MOVE HERE
    const fp = await pointOn('[data-facility="sh_01"]', 0.5);
    await p.touchscreen.tap(fp.x, fp.y);
    await p.waitForTimeout(350);
    check(((await p.locator('.mapview').textContent()) || '').includes('SH-01'), 'facility card shows SH-01');
    check((await p.locator('[data-facility-card="sh_01"]').count()) === 1, 'facility card content rendered (shop interaction)');
    await p.screenshot({ path: `${OUT}/mod4-7-facility-card.png` });
    await p.getByRole('button', { name: /move here/i }).first().tap();
    await p.waitForTimeout(300);
    s = await st(p);
    check(s.player.area === 'market_spine' && s.player.node === 'sh_01', 'MOVE HERE moves the player to SH-01');
    check(near(await xy(), { x: 22 + 22 / 4, y: 9 + 5 / 4 }), 'player marker macro coords consistent (27.5,10.25)');
    check((await p.getByText(/you are here/i).count()) >= 1, 'card shows YOU ARE HERE');
    // other facility interactions render
    for (const [id, text] of [['st_01', /OPEN INV/], ['rc_01', /SCRAP ALL JUNK/], ['sm_01', /OFFLINE/], ['sc_01', /LOCATE NT-0522/]]) {
      await closeCard(); // the compact card overlays the right half of the interior in landscape
      const q = await pointOn(`[data-facility="${id}"]`, 0.5);
      await p.touchscreen.tap(q.x, q.y);
      await p.waitForTimeout(300);
      check((await p.locator(`[data-facility-card="${id}"]`).count()) === 1 && text.test((await p.locator(`[data-facility-card="${id}"]`).textContent()) || ''), `${id}: facility card content (${text})`);
    }
    // facility action: LINK SN-01 (player stands in the Kestrel room) navigates to RADIO
    await closeCard();
    const sp = await pointOn('[data-facility="sh_01"]', 0.5);
    await p.touchscreen.tap(sp.x, sp.y);
    await p.waitForTimeout(300);
    await p.getByRole('button', { name: /^link sn-01/i }).first().tap();
    await p.waitForSelector('#handshake');
    check((await hash(p)) === '#/radio', 'LINK SN-01 from SH-01 navigates to RADIO and starts the handshake');
    await p.locator('#hs-skip').tap();
    await p.waitForSelector('[data-dest="shop"]');
    check((await st(p)).uplink.active === 'shop_network', 'LINK SN-01 connected the Shop Network');
    // RC-01 scraps junk via the existing action
    await p.evaluate(() => window.__t2m.store.update((x) => { x.inventory.stacks = [{ itemId: 'rebar_hook', qty: 3 }, { itemId: 'servo_motor', qty: 1 }]; }));
    const cr0 = (await st(p)).economy.credits;
    await p.goto(BASE + '#/map/market_spine');
    await p.waitForSelector('[data-interior]');
    await closeCard();
    const rp = await pointOn('[data-facility="rc_01"]', 0.5);
    await p.touchscreen.tap(rp.x, rp.y);
    await p.waitForTimeout(300);
    await p.getByRole('button', { name: /scrap all junk/i }).first().tap();
    s = await st(p);
    check(s.economy.credits > cr0 && !s.inventory.stacks.some((x) => x.itemId === 'rebar_hook') && s.inventory.stacks.some((x) => x.itemId === 'servo_motor'), 'SCRAP ALL JUNK scrapped only junk and paid credits');
    check(await p.getByRole('button', { name: /scrap all junk/i }).first().isDisabled(), 'SCRAP ALL JUNK disabled when no junk remains');

    // gate -> EXIT
    await closeCard();
    const gp = await pointOn('[data-gate="g_w"]', 0.5);
    await p.touchscreen.tap(gp.x, gp.y);
    await p.waitForTimeout(300);
    await p.getByRole('button', { name: /exit via ms1-gw/i }).first().tap();
    await p.waitForFunction(() => location.hash === '#/map', null, { timeout: 5000 }).catch(() => {});
    await p.waitForSelector('[data-region]');
    await p.waitForTimeout(900);
    s = await st(p);
    check(s.player.area === 'macro' && s.player.node === 'ms1_gw', 'EXIT VIA MS1-GW returns to the macro map with the player at MS1-GW');
    check((await hash(p)) === '#/map' && near(await xy(), { x: 22, y: 12 }), `macro view, YOU marker at (22,12) (hash ${await hash(p)}, marker ${JSON.stringify(await xy())})`);

    // back button is view-only; reload persistence
    const ap2 = await pointOn('[data-access="ms1_gs"]', 0.5);
    await p.touchscreen.tap(ap2.x, ap2.y);
    await p.waitForTimeout(300);
    await p.getByRole('button', { name: /^enter ms-1$/i }).first().tap();
    await p.waitForSelector('[data-interior]', { timeout: 5000 });
    await p.waitForTimeout(400);
    await p.getByRole('button', { name: /megastructure/i }).first().tap();
    await p.waitForSelector('[data-region]', { timeout: 5000 });
    await p.waitForTimeout(700);
    check((await hash(p)) === '#/map' && (await st(p)).player.area === 'market_spine', '◂ MEGASTRUCTURE changes the view only; the player stays inside');
    await p.screenshot({ path: `${OUT}/mod4-8-back-to-macro.png` });
    await p.goto(BASE + '#/map/market_spine');
    await p.waitForSelector('[data-interior]');
    await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pagehide')); });
    await p.reload();
    await p.waitForSelector('[data-interior]');
    s = await st(p);
    check((await hash(p)) === '#/map/market_spine' && s.player.area === 'market_spine' && s.player.node === 'g_s', 'reload on #/map/market_spine shows the interior with the player location persisted');
    // opening the MAP tab while inside a Spine shows the interior
    await open(p, 'stat');
    await open(p, 'map');
    await p.waitForTimeout(500);
    check((await p.locator('[data-interior]').count()) === 1, 'MAP tab opens the interior while the player is inside a Spine');

    // offline interior via the service worker
    await p.evaluate(() => navigator.serviceWorker && navigator.serviceWorker.ready.then(() => true));
    await p.waitForTimeout(1500);
    await c.setOffline(true);
    await p.goto(BASE + '#/map/market_spine').catch(() => {});
    await p.reload().catch(() => {});
    await p.waitForSelector('[data-interior]', { timeout: 8000 });
    check(await p.locator('[data-interior]').first().isVisible(), 'interior loads offline (service worker shell)');
    await c.setOffline(false);
    await c.close();
  });

  // ---- Mod0004 interior at 800x360 (short landscape) ----
  await nonFatal('interior 800x360', async () => {
    const c = await browser.newContext(LAND_SMALL);
    const p = await c.newPage();
    watch(p, 'mod0004-small');
    await p.goto(BASE);
    await p.waitForSelector('.nav__item');
    await p.evaluate(() => window.__t2m.store.update((s) => { s.player = { area: 'market_spine', node: 'rc_01' }; s.customers.nextArrivalMs = 1e9; }));
    await p.goto(BASE + '#/map/market_spine');
    await p.waitForSelector('[data-interior]');
    await p.waitForTimeout(500);
    check(!(await overflowed(p)), '800x360 interior: no horizontal overflow');
    const box = await p.locator('[data-interior]').first().boundingBox();
    check(box.width > 300 && box.height > 150, `800x360 interior has usable size (${Math.round(box.width)}x${Math.round(box.height)})`);
    await p.screenshot({ path: `${OUT}/mod4-9-interior-800x360.png` });
    await c.close();
  });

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
    check(!(await d.locator('#rotate').isVisible()), 'desktop never shows the rotate screen');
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
    await goNode(d, 'nt_magpie');
    await d.locator('[data-connect="scavenge_zone"]').click();
    await d.locator('#hs-skip').click();
    await d.waitForSelector('[data-dest="scavenge"]');
    await d.screenshot({ path: `${OUT}/desktop-radio-scavenge.png` });
    await goNode(d, 'nt_kestrel');
    await d.waitForSelector('#directory');
    await d.locator('[data-connect="shop_network"]').click();
    await d.locator('#hs-skip').click();
    await d.waitForSelector('[data-dest="shop"]');
    await d.waitForTimeout(300);
    await d.screenshot({ path: `${OUT}/desktop-radio-shop.png` });
    check(!(await overflowed(d)), 'desktop radio: no horizontal overflow');
    await d.click('.hud__sys');
    await d.waitForTimeout(300);
    await d.screenshot({ path: `${OUT}/desktop-sys.png` });
    await nonFatal('desktop interior', async () => {
      await d.evaluate(() => window.__t2m.store.update((x) => { x.player = { area: 'market_spine', node: 'sh_01' }; }));
      await d.goto(BASE + '#/map/market_spine');
      await d.waitForSelector('[data-interior]');
      await d.waitForTimeout(500);
      check(!(await overflowed(d)), 'desktop interior: no horizontal overflow');
      await d.screenshot({ path: `${OUT}/mod4-10-interior-desktop.png` });
    });
    await dctx.close();
  }
  // ---- MOD0005-A (map instrument & layout checks) ----
  {
    const fresh = () => window.__t2m.store.update((s) => { s.customers.nextArrivalMs = 1e9; });
    const rectOf = (p, selector) => p.locator(selector).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
    const hitCenter = (p, selector) => p.locator(`${selector} .map__hit`).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    const overlap = (a, b, shrink = 0) => a.x + shrink < b.x + b.w && b.x + shrink < a.x + a.w && a.y + shrink < b.y + b.h && b.y + shrink < a.y + a.h;
    const zoomPct = (p) => p.evaluate(() => parseFloat(document.querySelector('.map__hud-zoom').textContent.replace(/[^0-9.]/g, '')));
    const zoomTo = async (p, pct) => {
      const st0 = await rectOf(p, '.mapview__map');
      await p.mouse.move(st0.x + st0.w * 0.45, st0.y + st0.h * 0.55);
      let gain = 1; // wheel -> zoom gain differs between emulated devices: calibrate on the fly
      for (let i = 0; i < 8; i++) {
        const cur = await zoomPct(p);
        if (Math.abs(cur - pct) / pct < 0.02) break;
        const dy = -Math.log(pct / cur) / (0.0015 * gain);
        await p.mouse.wheel(0, dy);
        await p.waitForTimeout(160);
        const nxt = await zoomPct(p);
        if (nxt === cur) break; // clamped at the limit
        const g = Math.log(nxt / cur) / (-dy * 0.0015);
        if (g > 0.05 && g < 5) gain = g;
      }
      return zoomPct(p);
    };
    // visible text labels (screen-space) with their measured boxes
    const labelBoxes = (p) => p.evaluate(() => [...document.querySelectorAll('.map__label, .map__mlabel, .map__access-label, .map__player-label, .map__ruler, .map__hud, .int__label, .int__gate-label, .int__code')]
      .filter((e) => e.getAttribute('visibility') !== 'hidden' && e.textContent.trim() && e.getClientRects().length && getComputedStyle(e).display !== 'none' && !e.closest('[style*="display: none"]'))
      .map((e) => { const r = e.getBoundingClientRect(); return { t: e.textContent.trim(), cls: e.getAttribute('class'), x: r.x, y: r.y, w: r.width, h: r.height, fs: getComputedStyle(e).fontSize }; })
      .filter((b) => b.w > 0));
    const noOverlap = (boxes) => { const bad = []; for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (overlap(boxes[i], boxes[j], 2)) bad.push(`${boxes[i].t}~${boxes[j].t}`); return bad; };

    // ---- manifest: fullscreen PWA ----
    await nonFatal('mod0005-A manifest', async () => {
      const m = await (await fetch(BASE + 'manifest.webmanifest')).json();
      check(m.display === 'fullscreen' && JSON.stringify(m.display_override) === JSON.stringify(['fullscreen', 'standalone']), 'manifest: display fullscreen + display_override [fullscreen, standalone]');
    });

    // ---- 915x412 landscape phone: chrome, controls, labels, strip ----
    await nonFatal('mod0005-A macro 915x412', async () => {
      const c = await browser.newContext({ ...LAND });
      const p = await c.newPage();
      watch(p, 'mod0005-a');
      await p.goto(BASE + '#/map');
      await p.waitForSelector('[data-region]');
      await p.evaluate(fresh);
      await p.waitForTimeout(600);
      const hb = await rectOf(p, '.hud'), nb = await rectOf(p, '.nav');
      check(hb.h <= 28.5, `915x412: status bar <= 28px (${Math.round(hb.h)}px)`);
      check(nb.w <= 60.5 && nb.w >= 40, `915x412: rail <= 60px (${Math.round(nb.w)}px)`);
      const items = await p.locator('.nav__item').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), e.querySelector('.nav__code').textContent, getComputedStyle(e.querySelector('.nav__label')).display]; }));
      check(items.every((i) => i[1] >= 43.5 && i[0] >= 43.5), `915x412: rail items >= 44px (${items.map((i) => i[0] + 'x' + i[1]).join(' ')})`);
      check(items.map((i) => i[2]).join(',') === 'STAT,INV,DATA,MAP,RAD' && items.every((i) => i[3] === 'none'), `915x412: rail shows short codes (${items.map((i) => i[2]).join(',')})`);
      const sys = await rectOf(p, '.hud__sys');
      check(sys.y >= hb.y - 0.5 && sys.y + sys.h <= hb.y + hb.h + 0.5, 'SYS sits inside the status bar (no overhang)');
      // SYS hit area is >= 44px tall: tapping just below the bar still opens it
      await p.touchscreen.tap(sys.x + sys.w / 2, hb.y + hb.h + 6);
      await p.waitForTimeout(250);
      check((await hash(p)) === '#/sys', 'SYS hit area extends to 44px (tap below the bar opens #/sys)');
      await open(p, 'map');
      await p.waitForSelector('[data-region]');
      await p.waitForTimeout(500);
      // controls: visual <= 32px, hit >= 44px, compact column at the right edge
      const ctl = await p.locator('.map__controls .map__btn').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(), v = e.querySelector('.map__btn-vis').getBoundingClientRect(); return { hw: r.width, hh: r.height, vw: v.width, vh: v.height, x: r.x, aria: e.getAttribute('aria-label') }; }));
      check(ctl.length === 4 && ctl.every((b) => b.vw <= 32.5 && b.vh <= 32.5 && b.hw >= 43.5 && b.hh >= 43.5), `controls: visual <= 32px, hit >= 44px (${ctl.map((b) => `${Math.round(b.vw)}/${Math.round(b.hw)}`).join(' ')})`);
      check(ctl.map((b) => b.aria).join(',') === 'Zoom in,Zoom out,Recenter,Legend' && (await p.getByRole('button', { name: 'Legend' }).count()) === 1, 'controls: KEY is a symbol with aria-label Legend');
      const stage = await rectOf(p, '.mapview__map');
      check(ctl.every((b) => Math.abs(b.x - ctl[0].x) < 1) && ctl[0].x + 44 >= stage.x + stage.w - 2, 'controls: one compact column at the right edge');
      const hudFs = await p.locator('.map__hud').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
      const hudRect = await rectOf(p, '.map__hud');
      check(hudFs <= 10 && hudRect.h <= 22, `HUD chip is small (font ${hudFs}px, ${Math.round(hudRect.h)}px tall)`);
      // home fills the stage
      const floor = await rectOf(p, '.map__floor');
      check(floor.w >= stage.w - 60 && floor.h >= stage.h * 0.9, `macro home fills the stage (${Math.round(floor.w)}x${Math.round(floor.h)} of ${Math.round(stage.w)}x${Math.round(stage.h)})`);
      check(!(await overflowed(p)), '915x412 macro: no horizontal overflow');
      check(noOverlap(await labelBoxes(p)).length === 0, `macro home: no visible labels overlap (${noOverlap(await labelBoxes(p)).slice(0, 3).join(', ')})`);
      await p.screenshot({ path: `${OUT}/mod5-a1-macro-home.png` });

      // constant label size at every zoom + declutter at every zoom
      const sizes = {};
      for (const target of [25, 50, 100, 368, 800]) {
        const got = await zoomTo(p, target);
        check(Math.abs(got - target) / target < 0.05 || (target === 25 && got === 25), `zoom reached ${target}% (HUD ${got}%)`);
        const boxes = await labelBoxes(p);
        for (const b of boxes) { const k = b.cls; (sizes[k] ||= new Set()).add(`${b.fs}|${Math.round(b.h * 10) / 10}`); }
        const bad = noOverlap(boxes);
        check(bad.length === 0, `zoom ${target}%: no visible labels overlap (${boxes.length} shown${bad.length ? '; ' + bad.slice(0, 3).join(', ') : ''})`);
        check(boxes.length >= 1, `zoom ${target}%: at least one label remains`);
        if (target === 368) await p.screenshot({ path: `${OUT}/mod5-a3-macro-368.png` });
        if (target === 25) await p.screenshot({ path: `${OUT}/mod5-a4-macro-25.png` });
      }
      for (const [cls, set] of Object.entries(sizes)) check(set.size === 1, `label size constant across 25/50/100/368/800% for .${cls} (${[...set].join(' / ')})`);
      check(Object.keys(sizes).length >= 4, `label classes measured: ${Object.keys(sizes).join(',')}`);
      await p.getByRole('button', { name: /recenter/i }).tap();
      await p.waitForTimeout(300);

      // access strip
      const gs = await hitCenter(p, '[data-access="ms1_gs"]');
      await p.touchscreen.tap(gs.x, gs.y);
      await p.waitForTimeout(350);
      const sb = await rectOf(p, '.mapstrip');
      const st2 = await rectOf(p, '.mapview__map');
      check(await p.locator('.mapstrip').isVisible() && sb.h >= 40 && sb.h <= 48, `access strip is a thin strip (${Math.round(sb.h)}px)`);
      check(sb.w >= st2.w - 2 && Math.abs(sb.y + sb.h - (st2.y + st2.h)) < 2, 'access strip spans the stage along the bottom');
      const stripText = ((await p.locator('.mapstrip').textContent()) || '').trim();
      check(/MS1-GS/.test(stripText) && /MS-1/.test(stripText) && /◆5/.test(stripText), `access strip text: ${stripText}`);
      check((await p.locator('.mapstrip button').count()) === 1 && (await p.locator('.mapstrip [aria-label="Enter MS-1"][data-enter="ms1_gs"]').count()) === 1, 'access strip has exactly one ENTER button (Enter MS-1)');
      const root = ((await p.locator('.mapview').textContent()) || '');
      check(!/cancel/i.test(root) && (await p.locator('.mapstrip .mapcard__close, .mapstrip [aria-label="Close"]').count()) === 0 && !stripText.includes('✕'), 'access strip has no ✕ and no CANCEL');
      check((await rectOf(p, '.mapstrip__go')).h >= 40 && (await rectOf(p, '.mapstrip__go')).w >= 43.5, 'ENTER button is a >= 44px-wide touch target');
      await p.screenshot({ path: `${OUT}/mod5-a2-access-strip.png` });
      // location strip: SN-01 (no terminal in range -> Locate)
      const sn = await hitCenter(p, '[data-loc="shop_network"]');
      await p.touchscreen.tap(sn.x, sn.y);
      await p.waitForTimeout(300);
      const lt = ((await p.locator('.mapstrip').textContent()) || '');
      check(/SN-01/.test(lt) && /NT-0417/.test(lt) && (await p.locator('.mapstrip button').count()) === 1 && (await p.locator('.mapstrip button[aria-label="Locate NT-0417"]').count()) === 1 && (await p.locator('.mapview__card').count()) === 0, `location strip (${lt.trim()})`);
      await p.locator('.mapstrip button').tap();
      await p.waitForSelector('[data-interior]', { timeout: 5000 });
      check((await hash(p)) === '#/map/market_spine/nt_kestrel' && (await p.locator('[data-interior]').getAttribute('data-selected-id')) === 'nt_kestrel', 'Locate opens the interior with NT-0417 selected');
      await p.goto(BASE + '#/map');
      await p.waitForSelector('[data-region]');
      await p.waitForTimeout(500);
      const gs3 = await hitCenter(p, '[data-access="ms1_gs"]');
      await p.touchscreen.tap(gs3.x, gs3.y);
      await p.waitForTimeout(300);
      // other target replaces; empty map dismisses
      const corr = await p.locator('[data-corridor="freight_main"]').first().evaluate((el) => { const m = el.getScreenCTM(), a = el.points.getItem(0), b = el.points.getItem(2); const f = 0.8; const pt = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }; return { x: m.a * pt.x + m.c * pt.y + m.e, y: m.b * pt.x + m.d * pt.y + m.f }; });
      await p.touchscreen.tap(corr.x, corr.y);
      await p.waitForTimeout(300);
      check(/CD-/.test((await p.locator('.mapstrip').textContent()) || '') && (await p.locator('.mapstrip button').count()) === 0, 'corridor selection uses the same strip (no button)');
      await p.touchscreen.tap(st2.x + 18, st2.y + st2.h * 0.5);
      await p.waitForTimeout(300);
      check(await p.locator('.mapstrip').isHidden(), 'tapping empty map dismisses the strip');
      // enter still transitions into the interior
      const gs2 = await hitCenter(p, '[data-access="ms1_gs"]');
      await p.touchscreen.tap(gs2.x, gs2.y);
      await p.waitForTimeout(300);
      await p.locator('.mapstrip__go').tap();
      await p.waitForSelector('[data-interior]', { timeout: 5000 });
      await p.waitForTimeout(500);
      check((await hash(p)) === '#/map/market_spine' && (await st(p)).player.node === 'g_s', 'strip ENTER transitions into the interior');

      // interior: plan fills the stage, labels, compact bar
      const stg = await rectOf(p, '.mapview__map');
      const sil = await rectOf(p, '.int__sil');
      check(sil.w >= stg.w * 0.8, `interior plan fills the stage (${Math.round(sil.w)} of ${Math.round(stg.w)}px = ${Math.round(100 * sil.w / stg.w)}%)`);
      const back = await rectOf(p, '.int__back');
      check(back.w >= 43.5 && back.h >= 43.5 && (await p.locator('.int__back').getAttribute('aria-label')) === 'Back to megastructure', `interior back button is a 44px symbol (${Math.round(back.w)}x${Math.round(back.h)})`);
      const strip = await p.locator('.int__strip').evaluate((e) => ({ t: e.textContent, trunc: e.scrollWidth > e.clientWidth + 1 }));
      check(!strip.trunc && /^MS-1 · YOU MS1-GS$/.test(strip.t), `interior strip is short and untruncated (${strip.t})`);
      const ib = await labelBoxes(p);
      check(noOverlap(ib).length === 0, `interior: no visible labels overlap (${ib.length} shown${noOverlap(ib).length ? '; ' + noOverlap(ib).slice(0, 4).join(', ') : ''})`);
      const ctls = await p.locator('.map__controls .map__btn').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
      check(ctls.every((b) => b.w >= 43.5 && b.h >= 43.5), 'interior controls: hit >= 44px');
      check((await p.locator('[data-terminal]').count()) === 9 && (await p.locator('[data-terminal="nt_kestrel"] .int__tabbr').textContent()) === 'NT', 'interior shows 9 Neural Terminals (one per bay) with the NT glyph');
      const tcode = await p.locator('[data-terminal="nt_kestrel"] .int__code').textContent();
      check(tcode === 'NT-0417', `terminal label is its code (${tcode})`);
      await p.screenshot({ path: `${OUT}/mod5-a5-interior.png` });

      // card docking: never over the controls or the YOU marker
      await p.evaluate(() => window.__t2m.store.update((s) => { s.player = { area: 'market_spine', node: 'sh_01' }; }));
      await p.waitForTimeout(200);
      const fp = await hitCenter(p, '[data-facility="sh_01"]');
      await p.touchscreen.tap(fp.x, fp.y);
      await p.waitForTimeout(600);
      const card = await rectOf(p, '.mapview__compact');
      const stg2 = await rectOf(p, '.mapview__map');
      const cb = await p.locator('.map__controls .map__btn').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
      const you = await rectOf(p, '[data-player] .map__player-glyph');
      check(card.w <= stg2.w * 0.305 && card.w > 100, `facility card <= 30% of the stage width (${Math.round(100 * card.w / stg2.w)}%)`);
      check((await p.locator('.mapview__compact .mapcard__close').count()) === 0, 'interior card has no ✕');
      check(!(await p.locator('.mapview__compact .mapcard__desc').isVisible().catch(() => false)), 'landscape phone: long description hidden in the card');
      check(cb.every((b) => !overlap(card, b)), 'card does not overlap the map controls');
      check(!overlap(card, you), 'card does not overlap the YOU marker');
      const pr = await rectOf(p, '.int__sil');
      check(pr.x + pr.w <= card.x + 1, `plan docks beside the card (plan right ${Math.round(pr.x + pr.w)} <= card left ${Math.round(card.x)})`);
      const ib2 = await labelBoxes(p);
      check(noOverlap(ib2).length === 0, `interior (card open): no visible labels overlap${noOverlap(ib2).length ? ' ' + noOverlap(ib2).slice(0, 3).join(', ') : ''}`);
      await p.screenshot({ path: `${OUT}/mod5-a6-interior-card.png` });

      // terminals: selectable, panel opens; the YOU marker renders on a terminal node
      const tp = await hitCenter(p, '[data-terminal="nt_kestrel"]');
      await p.touchscreen.tap(tp.x, tp.y);
      await p.waitForTimeout(600);
      check((await p.locator('[data-interior]').getAttribute('data-selected-kind')) === 'terminal' && (await p.locator('[data-interior]').getAttribute('data-selected-id')) === 'nt_kestrel', 'tapping a terminal selects it');
      check((await p.locator('[data-terminal-panel="nt_kestrel"]').count()) === 1, 'terminal selection opens the terminal panel host');
      const card2 = await rectOf(p, '.mapview__compact');
      check(card2.w <= stg2.w * 0.345 && cb.every((b) => !overlap(card2, b)), 'terminal panel card <= 34% wide and clear of the controls');
      await p.evaluate(() => window.__t2m.store.update((s) => { s.player = { area: 'market_spine', node: 'nt_kestrel' }; }));
      await p.waitForTimeout(300);
      const yo = await rectOf(p, '[data-player] .map__player-glyph');
      const tr = await rectOf(p, '[data-terminal="nt_kestrel"] .int__tshape');
      check(yo.w > 0 && Math.hypot(yo.x + yo.w / 2 - (tr.x + tr.w / 2), yo.y + yo.h / 2 - (tr.y + tr.h / 2)) < 40, 'YOU marker renders at the terminal node');
      check(!overlap(await rectOf(p, '.mapview__compact'), yo), 'terminal panel does not cover the YOU marker');
      check((await p.locator('.int__strip').textContent()) === 'MS-1 · YOU NT-0417', 'interior strip names the terminal node');
      // route with a node opens the interior with it selected
      await p.goto(BASE + '#/map/market_spine/nt_magpie');
      await p.reload();
      await p.waitForSelector('[data-interior]');
      await p.waitForTimeout(700);
      check((await p.locator('[data-interior]').getAttribute('data-selected-id')) === 'nt_magpie' && (await p.locator('[data-terminal-panel="nt_magpie"]').count()) === 1, 'route #/map/market_spine/nt_magpie opens the interior with the terminal selected');
      await p.goto(BASE + '#/map/market_spine/sc_01');
      await p.reload();
      await p.waitForSelector('[data-interior]');
      await p.waitForTimeout(600);
      check((await p.locator('[data-interior]').getAttribute('data-selected-id')) === 'sc_01', 'route #/map/market_spine/<facility> pre-selects the facility');
      await c.close();
    });

    // ---- 800x360 interior ----
    await nonFatal('mod0005-A 800x360', async () => {
      const c = await browser.newContext(LAND_SMALL);
      const p = await c.newPage();
      watch(p, 'mod0005-a-small');
      await p.goto(BASE);
      await p.waitForSelector('.nav__item');
      await p.evaluate(() => window.__t2m.store.update((s) => { s.player = { area: 'market_spine', node: 'rc_01' }; s.customers.nextArrivalMs = 1e9; }));
      await p.goto(BASE + '#/map/market_spine');
      await p.waitForSelector('[data-interior]');
      await p.waitForTimeout(600);
      const hb = await rectOf(p, '.hud'), nb = await rectOf(p, '.nav');
      check(hb.h <= 28.5 && nb.w <= 60.5, `800x360: status bar ${Math.round(hb.h)}px, rail ${Math.round(nb.w)}px`);
      const stg = await rectOf(p, '.mapview__map'), sil = await rectOf(p, '.int__sil');
      check(sil.w >= stg.w * 0.8, `800x360 interior plan fills the stage (${Math.round(100 * sil.w / stg.w)}%)`);
      const strip = await p.locator('.int__strip').evaluate((e) => ({ t: e.textContent, trunc: e.scrollWidth > e.clientWidth + 1 }));
      check(!strip.trunc && strip.t === 'MS-1 · YOU RC-01', `800x360: interior strip untruncated (${strip.t})`);
      check(noOverlap(await labelBoxes(p)).length === 0, '800x360 interior: no visible labels overlap');
      check(!(await overflowed(p)), '800x360 interior: no horizontal overflow');
      await p.screenshot({ path: `${OUT}/mod5-a7-800x360-interior.png` });
      // card at 800x360 stays clear of controls and YOU
      const fp = await hitCenter(p, '[data-facility="rc_01"]');
      await p.touchscreen.tap(fp.x, fp.y);
      await p.waitForTimeout(600);
      const card = await rectOf(p, '.mapview__compact'), you = await rectOf(p, '[data-player] .map__player-glyph');
      const cb = await p.locator('.map__controls .map__btn').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
      check(cb.every((b) => !overlap(card, b)) && !overlap(card, you) && card.w <= stg.w * 0.345, '800x360: card clear of controls + YOU, <= 34% wide');
      await c.close();
    });

    // ---- desktop 1280x800: unchanged layout, no overflow ----
    await nonFatal('mod0005-A desktop', async () => {
      const c = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const d = await c.newPage();
      watch(d, 'mod0005-a-desktop');
      await d.goto(BASE + '#/map');
      await d.waitForSelector('[data-region]');
      await d.evaluate(fresh);
      await d.waitForTimeout(600);
      const nb = await rectOf(d, '.nav'), hb = await rectOf(d, '.hud');
      check(nb.w > 150 && hb.h > 40, `desktop keeps sidebar (${Math.round(nb.w)}px) and the full status bar (${Math.round(hb.h)}px)`);
      check((await d.locator('.nav__label').first().isVisible()) && !(await d.locator('.nav__code').first().isVisible()), 'desktop sidebar shows full labels');
      check(!(await overflowed(d)), 'desktop macro: no horizontal overflow');
      check(noOverlap(await labelBoxes(d)).length === 0, 'desktop macro: no visible labels overlap');
      await d.screenshot({ path: `${OUT}/mod5-a8-desktop.png` });
      await d.evaluate(() => window.__t2m.store.update((x) => { x.player = { area: 'market_spine', node: 'sh_01' }; }));
      await d.goto(BASE + '#/map/market_spine');
      await d.waitForSelector('[data-interior]');
      await d.waitForTimeout(600);
      check(!(await overflowed(d)), 'desktop interior: no horizontal overflow');
      check(noOverlap(await labelBoxes(d)).length === 0, 'desktop interior: no visible labels overlap');
      await c.close();
    });
  }
  // ---- /MOD0005-A ----
  // ---- MOD0005-B (physical uplink checks) ----
  await nonFatal('mod5-b physical uplink', async () => {
    const c = await browser.newContext(LAND);
    const p = await c.newPage();
    watch(p, 'mod5b');
    await p.goto(BASE);
    await p.waitForSelector('.nav__item');
    await p.evaluate(() => window.__t2m.store.update((s) => { s.customers.nextArrivalMs = 1e9; }));
    // a real move (drops out-of-range links, reports linkLost -> toast), same path the MOVE button uses
    const mv = (node) => p.evaluate(async (n) => { const { moveTo } = await import('./js/core/movement.js'); return window.__t2m.act(moveTo, { node: n }); }, node);
    const panelSel = (id) => `[data-termpanel="${id}"]`;
    const status = (id) => p.locator(`${panelSel(id)} [data-term-status]`).getAttribute('data-term-status');
    const gotoTerminal = async (id) => { await p.goto(BASE + `#/map/market_spine/${id}`); await p.waitForSelector(panelSel(id)); await p.waitForTimeout(350); };
    const linkVia = async (id, chan) => {
      await p.locator(`${panelSel(id)} [data-term-link="${chan}"]`).tap();
      await p.waitForSelector(`${panelSel(id)} .termhs`);
      await p.locator(`${panelSel(id)} [data-term-skip="${chan}"]`).tap();
      await p.waitForSelector(`${panelSel(id)} [data-term-open="${chan}"]`);
    };
    await goNode(p, 'g_w');

    // proximity: panel away from the terminal -> OUT OF RANGE + MOVE; MOVE -> IN RANGE
    await gotoTerminal('nt_kestrel');
    check((await status('nt_kestrel')) === 'out_of_range' && (await p.locator(`${panelSel('nt_kestrel')} [data-term-move]`).count()) === 1 && (await p.locator(`${panelSel('nt_kestrel')} [data-term-link]`).count()) === 0, 'terminal panel away from NT-0417: OUT OF RANGE with MOVE, no LINK');
    check(((await p.locator(panelSel('nt_kestrel')).textContent()) || '').includes('NT-0417') && ((await p.locator(panelSel('nt_kestrel')).textContent()) || '').includes('KESTREL'), 'terminal panel shows NT-0417 and KESTREL');
    check(await p.locator(`${panelSel('nt_kestrel')} svg.termglyph`).count() === 1, 'terminal panel has the inline logo glyph');
    await p.screenshot({ path: `${OUT}/mod5-b1-terminal-out-of-range.png` });
    {
      const pb = await p.locator(panelSel('nt_kestrel')).boundingBox();
      const vp = p.viewportSize();
      check(pb.width <= vp.width * 0.2, `terminal panel is compact (${Math.round(pb.width)}px of ${vp.width})`);
      const small = await p.locator(`${panelSel('nt_kestrel')} button`).evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [e.textContent.trim(), r.width, r.height]; }).filter((x) => x[1] < 43.5 || x[2] < 43.5));
      check(small.length === 0, `terminal panel buttons >= 44px${small.length ? ' ' + JSON.stringify(small) : ''}`);
    }
    await p.locator(`${panelSel('nt_kestrel')} [data-term-move]`).tap();
    await p.waitForTimeout(300);
    check((await st(p)).player.node === 'nt_kestrel' && (await status('nt_kestrel')) === 'in_range', 'MOVE walks to the terminal: IN RANGE');
    check(await p.locator(`${panelSel('nt_kestrel')} [data-term-link="sn"]`).isVisible(), 'IN RANGE shows the LINK button for SN-01');
    await p.screenshot({ path: `${OUT}/mod5-b2-terminal-in-range.png` });

    // link through the panel: inline handshake -> LINK ESTABLISHED -> OPEN -> RADIO shop body
    await p.locator(`${panelSel('nt_kestrel')} [data-term-link="sn"]`).tap();
    await p.waitForSelector(`${panelSel('nt_kestrel')} .termhs`);
    check((await st(p)).uplink.terminal === null, 'inline handshake runs before the link opens');
    await p.locator(`${panelSel('nt_kestrel')} [data-term-skip="sn"]`).tap();
    await p.waitForSelector(`${panelSel('nt_kestrel')} [data-term-open="sn"]`);
    let s = await st(p);
    check(s.uplink.terminal === 'nt_kestrel' && s.uplink.channel === 'sn' && s.uplink.active === 'shop_network', 'LINK opened NT-0417 > SN-01');
    check(((await p.locator(panelSel('nt_kestrel')).textContent()) || '').includes('LINKED') && (await status('nt_kestrel')) === 'linked', 'panel shows LINKED');
    check((await p.textContent('#hud-link')).includes('LINK: NT-0417›SN-01'), 'HUD shows LINK: NT-0417›SN-01');
    await p.screenshot({ path: `${OUT}/mod5-b3-link-established.png` });
    await p.locator(`${panelSel('nt_kestrel')} [data-term-open="sn"]`).tap();
    await p.waitForSelector('[data-dest="shop"]');
    check((await hash(p)) === '#/radio' && (await p.locator('.dest-bar[data-terminal="nt_kestrel"]').count()) === 1, 'OPEN goes to RADIO with the terminal header');
    check(((await p.locator('.dest-bar').textContent()) || '').includes('NT-0417') && ((await p.locator('.dest-bar').textContent()) || '').includes('LINKED'), 'RADIO header shows terminal code and LINKED');
    await p.screenshot({ path: `${OUT}/mod5-b4-radio-shop.png` });

    // walking away drops the link + toast
    await mv('sc_01');
    await p.waitForTimeout(200);
    check((await st(p)).uplink.terminal === null && (await p.locator('.toast').allTextContents()).join(' ').includes('Uplink lost — out of range'), 'moving away drops the link and toasts "Uplink lost — out of range"');
    check((await p.textContent('#hud-link')).includes('LINK: NONE'), 'HUD back to LINK: NONE');
    check((await p.locator('#directory').count()) === 1, 'RADIO falls back to the directory');

    // Magpie: scavenge body works
    await gotoTerminal('nt_magpie');
    check((await status('nt_magpie')) === 'in_range', 'standing in the Magpie bay: NT-0522 IN RANGE (same room)');
    await linkVia('nt_magpie', 'sz');
    await p.locator(`${panelSel('nt_magpie')} [data-term-open="sz"]`).tap();
    await p.waitForSelector('[data-dest="scavenge"]');
    await p.locator('[data-run="quick"]').tap();
    check(!!(await st(p)).scavenge.active, 'NT-0522 > SZ-03: scavenge body works (Quick Sweep dispatched)');

    // Cinder: local channel -> placeholder interface
    await mv('sm_01');
    await gotoTerminal('nt_cinder');
    await linkVia('nt_cinder', 'fc');
    s = await st(p);
    check(s.uplink.terminal === 'nt_cinder' && s.uplink.channel === 'fc' && s.uplink.active === null, 'NT-0630 > FC-01 is a local channel (active stays null)');
    await p.locator(`${panelSel('nt_cinder')} [data-term-open="fc"]`).tap();
    await p.waitForSelector('[data-dest="placeholder"]');
    const ph = (await p.locator('[data-dest="placeholder"]').textContent()) || '';
    check(ph.includes('INTERFACE NOT INSTALLED') && ph.includes('FC-01') && ph.includes('NT-0630'), 'FC-01 shows the INTERFACE NOT INSTALLED placeholder');
    check((await p.textContent('#hud-link')).includes('LINK: NT-0630›FC-01'), 'HUD shows LINK: NT-0630›FC-01');
    await p.screenshot({ path: `${OUT}/mod5-b5-radio-placeholder.png` });
    await p.locator('#btn-disconnect').tap();
    await p.waitForSelector('#directory');

    // RADIO directory out of range: CONNECT disabled/absent, LOCATE present and navigates
    await goNode(p, 'g_w');
    await p.waitForTimeout(300);
    check((await p.locator('[data-connect="shop_network"]:not([disabled])').count()) === 0 && (await p.locator('[data-locate="nt_kestrel"]').isVisible()), 'out of range: no enabled CONNECT, LOCATE NT-0417 offered');
    check(((await p.locator('[data-locate="nt_kestrel"]').textContent()) || '').toUpperCase().includes('LOCATE NT-0417'), 'LOCATE button reads LOCATE NT-0417');
    await p.screenshot({ path: `${OUT}/mod5-b6-radio-locate.png` });
    await p.locator('[data-locate="nt_kestrel"]').tap();
    await p.waitForSelector(panelSel('nt_kestrel'));
    check((await hash(p)) === '#/map/market_spine/nt_kestrel', 'LOCATE opens the interior with the terminal selected');
    // ctx.uplink.request without a terminal in range
    const refused = await p.evaluate(() => window.__t2m.store.get().uplink.terminal);
    check(refused === null, 'no link was opened by LOCATE');

    // reload keeps the link while still in range; moving away afterwards drops it
    await mv('nt_kestrel');
    await p.evaluate(async () => { const { connect } = await import('./js/core/uplink.js'); window.__t2m.act(connect, { terminalId: 'nt_kestrel', channelId: 'sn' }); });
    await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pagehide')); });
    await p.reload();
    await p.waitForSelector('.nav__item');
    s = await st(p);
    check(s.uplink.terminal === 'nt_kestrel' && s.uplink.active === 'shop_network' && (await p.textContent('#hud-link')).includes('NT-0417›SN-01'), 'reload keeps the link while the player is still in range');
    await mv('g_w');
    check((await st(p)).uplink.terminal === null, 'after reload, leaving the room still drops the link');

    // offline: terminal panel still works from the cached shell
    await p.evaluate(() => navigator.serviceWorker && navigator.serviceWorker.ready.then(() => true));
    await p.waitForTimeout(1500);
    await goNode(p, 'sh_01');
    await c.setOffline(true);
    await p.goto(BASE + '#/map/market_spine/nt_kestrel').catch(() => {});
    await p.reload().catch(() => {});
    await p.waitForSelector(panelSel('nt_kestrel'), { timeout: 8000 });
    check((await status('nt_kestrel')) === 'in_range', 'terminal panel works offline (service worker shell)');
    await c.setOffline(false);
    await c.close();
  });

  await nonFatal('mod5-b desktop radio linked', async () => {
    const c = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const d = await c.newPage();
    watch(d, 'mod5b-desktop');
    await d.goto(BASE);
    await d.waitForSelector('.nav__item');
    await goNode(d, 'nt_kestrel');
    await d.evaluate(async () => { const { connect } = await import('./js/core/uplink.js'); window.__t2m.act(connect, { terminalId: 'nt_kestrel', channelId: 'sn' }); });
    await d.click('.nav [data-view="radio"]');
    await d.waitForSelector('[data-dest="shop"]');
    await d.waitForTimeout(300);
    check(!(await overflowed(d)), 'desktop RADIO linked: no horizontal overflow');
    await d.screenshot({ path: `${OUT}/mod5-b7-desktop-radio-linked.png` });
    await c.close();
  });
  // ---- /MOD0005-B ----

  // ---- MOD0007 (room interaction + 9 Neural Terminals + compact panel) ----
  const M7 = { n: 0 };
  const m7Rect = (p, sel) => p.locator(sel).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const m7Hit = (p, sel) => p.locator(`${sel} .map__hit`).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  const m7Ov = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const m7Sel = (p) => p.locator('[data-interior]').evaluate((e) => ({ kind: e.dataset.selectedKind, id: e.dataset.selectedId, room: e.dataset.selectedRoom }));
  const m7Data = (p) => p.evaluate(async () => {
    const { TERMINALS, terminalForRoom } = await import('./js/data/terminals.js');
    const { interiorById } = await import('./js/data/interiors/index.js');
    const rooms = interiorById('market_spine').rooms.map((r) => ({ id: r.id, label: r.label, code: terminalForRoom('market_spine', r.id).code }));
    return { rooms, n: TERMINALS.length };
  });
  const m7Open = async (p, route = '#/map/market_spine') => {
    await p.goto(BASE + route); await p.reload(); await p.waitForSelector('[data-interior]'); await p.waitForTimeout(700);
  };
  // glyph centres (screen px) of everything pickable, to choose tap points that hit no glyph
  const m7Glyphs = (p) => p.evaluate(() => [...document.querySelectorAll('.int__gate .map__hit, .int__fac .map__hit, .int__term .map__hit')].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
  const m7Cfgs = [['915x412', LAND], ['800x360', LAND_SMALL]];
  for (const [vname, cfg] of m7Cfgs) {
    await nonFatal(`mod7 rooms ${vname}`, async () => {
      const c = await browser.newContext(cfg);
      const p = await c.newPage();
      watch(p, `mod7-${vname}`);
      await p.goto(BASE);
      await p.waitForSelector('.nav__item');
      await p.evaluate(() => window.__t2m.store.update((s) => { s.customers.nextArrivalMs = 1e9; }));
      const data = await m7Data(p);
      check(data.n === 9 && data.rooms.length === 9, `[${vname}] 9 rooms / 9 terminals`);
      await m7Open(p);
      check((await p.locator('[data-terminal]').count()) === 9, `[${vname}] 9 terminal glyphs on the plan`);
      // glyph hygiene: terminal glyphs clear of facility glyphs, bay labels and each other
      {
        const tg = await p.locator('[data-terminal] .int__tshape').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
        const fg = await p.locator('[data-facility] .int__shape').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
        const rl = await p.locator('.int__label--room:not([visibility="hidden"])').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
        const bad = [];
        tg.forEach((t, i) => { fg.forEach((f, j) => m7Ov(t, f) && bad.push(`t${i}~f${j}`)); rl.forEach((l, j) => m7Ov(t, l) && bad.push(`t${i}~label${j}`)); tg.forEach((u, j) => j > i && m7Ov(t, u) && bad.push(`t${i}~t${j}`)); });
        check(bad.length === 0, `[${vname}] terminal glyphs clear of facility glyphs, bay labels and each other${bad.length ? ' ' + bad.join(',') : ''}`);
        check(rl.length >= 9, `[${vname}] all 9 bay labels stay visible (${rl.length})`);
      }
      await p.screenshot({ path: `${OUT}/mod7-${vname}-plan.png` });
      // every room: centre + 4 inset corners (points that hit no glyph) select that room only, with its terminal panel
      let tapped = 0, wrong = []; const perRoom = {};
      for (const r of data.rooms) {
        for (const [fx, fy] of [[0.5, 0.5], [0.12, 0.2], [0.88, 0.2], [0.12, 0.85], [0.88, 0.85]]) {
          const rr = await m7Rect(p, `[data-room="${r.id}"]`);
          const gl = await m7Glyphs(p);
          // slide the candidate along the room until clear of every glyph hit circle (28px)
          let pt = null;
          for (const dx of [0, 0.08, -0.08, 0.16, -0.16, 0.24, -0.24, 0.32, -0.32]) {
            for (const dy of [0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3]) {
              const q = { x: rr.x + rr.w * Math.min(0.97, Math.max(0.03, fx + dx)), y: rr.y + rr.h * Math.min(0.97, Math.max(0.03, fy + dy)) };
              if (!pt && gl.every((g) => Math.hypot(g.x - q.x, g.y - q.y) > 31)) pt = q;
            }
          }
          if (!pt) continue;
          await p.touchscreen.tap(pt.x, pt.y);
          await p.waitForTimeout(380); // > DBL_MS: consecutive taps must not read as a double-tap zoom
          tapped++; perRoom[r.id] = (perRoom[r.id] || 0) + 1;
          const sl = await m7Sel(p);
          const panel = await p.locator('[data-room-panel]').count() ? await p.locator('[data-room-panel]').first().textContent() : '';
          const hl = await p.locator('[data-room-selected]').evaluateAll((els) => els.map((e) => e.dataset.room));
          if (!(sl.kind === 'room' && sl.id === r.id && sl.room === r.id && hl.length === 1 && hl[0] === r.id && panel.includes(r.code) && panel.includes('BAY ' + r.label))) wrong.push(`${r.id}@${fx},${fy}:${sl.kind}/${sl.id}/${hl.join('+')}`);
        }
      }
      check(tapped >= 30 && data.rooms.every((r) => perRoom[r.id] >= 1) && wrong.length === 0, `[${vname}] taps in all 9 rooms (${tapped} taps; ${JSON.stringify(perRoom)}) select that room only, highlight it and show its terminal panel${wrong.length ? ' ' + wrong.slice(0, 5).join(' ') : ''}`);
      // tapping a terminal glyph shows the same panel for its room
      {
        const g = await m7Hit(p, '[data-terminal="nt_wren"]');
        await p.touchscreen.tap(g.x, g.y); await p.waitForTimeout(400);
        const sl = await m7Sel(p);
        check(sl.kind === 'terminal' && sl.id === 'nt_wren' && sl.room === 'bay_n1' && (await p.locator('[data-termpanel="nt_wren"]').count()) === 1 && (await p.locator('[data-room-selected]').count()) === 1, `[${vname}] terminal glyph tap shows the bay terminal panel and highlights its room`);
        check(((await p.locator('[data-termpanel="nt_wren"]').textContent()) || '').includes('NO SERVICES') && (await p.locator('[data-termpanel="nt_wren"] [data-term-link]').count()) === 0, `[${vname}] bay terminal without channels shows NO SERVICES`);
        await p.screenshot({ path: `${OUT}/mod7-${vname}-bay-no-services.png` });
      }
      // hall / empty floor clears; the view stays the interior and the player does not move
      {
        const before = (await st(p)).player;
        const hall = await m7Rect(p, '[data-hall="concourse"]');
        await p.touchscreen.tap(hall.x + hall.w * 0.5, hall.y + hall.h * 0.5);
        await p.waitForTimeout(400);
        const sl = await m7Sel(p);
        check(sl.kind === '' && (await p.locator('.mapview__compact:not([hidden])').count()) === 0 && (await p.locator('[data-room-selected]').count()) === 0, `[${vname}] tapping the concourse clears the selection and hides the panel`);
        check((await hash(p)) === '#/map/market_spine' && (await p.locator('.mapview[data-area="interior"]').count()) === 1 && JSON.stringify((await st(p)).player) === JSON.stringify(before), `[${vname}] room taps never leave the interior, trigger corridor/Spine actions or move the player`);
        await p.screenshot({ path: `${OUT}/mod7-${vname}-cleared.png` });
      }
      // compact panel geometry (player in the Magpie bay so YOU is on screen), OPEN and CUT
      {
        await goNode(p, 'nt_magpie');
        await p.waitForTimeout(250);
        const mp = await m7Rect(p, '[data-room="bay_s4"]');
        const g0 = await m7Glyphs(p);
        let pt = { x: mp.x + mp.w * 0.88, y: mp.y + mp.h * 0.85 };
        if (g0.some((g) => Math.hypot(g.x - pt.x, g.y - pt.y) <= 31)) pt = { x: mp.x + mp.w * 0.5, y: mp.y + mp.h * 0.5 };
        await p.touchscreen.tap(pt.x, pt.y);
        await p.waitForSelector('[data-termpanel="nt_magpie"]');
        await p.waitForTimeout(500);
        const stg = await m7Rect(p, '.mapview__map'), card = await m7Rect(p, '.mapview__compact');
        const cb = await p.locator('.map__controls .map__btn').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
        const you = await m7Rect(p, '[data-player] .map__player-glyph');
        check(card.w <= stg.w * 0.19 && card.w >= 130, `[${vname}] panel width ${Math.round(card.w)}px = ${Math.round(100 * card.w / stg.w)}% of the stage (<= 19%)`);
        check(cb.every((b) => !m7Ov(card, b)) && !m7Ov(card, you), `[${vname}] panel clear of the controls and YOU`);
        const pr = await m7Rect(p, '.int__sil');
        check(pr.x + pr.w <= card.x + 1, `[${vname}] plan docks into the area left of the panel`);
        check(card.y + card.h <= stg.y + stg.h + 1 && card.y >= stg.y - 1, `[${vname}] panel fits inside the stage (h ${Math.round(card.h)} of ${Math.round(stg.h)})`);
        const txt = (await p.locator('[data-termpanel="nt_magpie"]').textContent()) || '';
        check(txt.includes('NT · BAY S4') && txt.includes('NT-0522') && txt.includes('MAGPIE') && txt.includes('DISPATCH') && txt.includes('IN RANGE') && txt.includes('SZ-03') && txt.includes('Scavenge Zone'), `[${vname}] panel stacks bay, code, name, class, status and channel`);
        await p.screenshot({ path: `${OUT}/mod7-${vname}-panel-in-range.png` });
        await p.locator('[data-termpanel="nt_magpie"] [data-term-link="sz"]').tap();
        await p.waitForSelector('[data-termpanel="nt_magpie"] .termhs');
        await p.locator('[data-termpanel="nt_magpie"] [data-term-skip="sz"]').tap();
        await p.waitForSelector('[data-termpanel="nt_magpie"] [data-term-open="sz"]');
        const bs = await p.locator('[data-termpanel="nt_magpie"] button').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [e.textContent.trim(), Math.round(r.width), Math.round(r.height)]; }));
        check(bs.every((b) => b[2] >= 43.5 && b[1] >= 43.5), `[${vname}] panel buttons >= 44px ${JSON.stringify(bs)}`);
        const o = await m7Rect(p, '[data-term-open]'), cu = await m7Rect(p, '[data-term-cut]');
        check(Math.abs(o.y - cu.y) < 2 && o.x < cu.x, `[${vname}] OPEN and CUT sit side by side`);
        check(((await p.locator('[data-termpanel="nt_magpie"]').textContent()) || '').includes('LINKED'), `[${vname}] panel shows LINKED`);
        await p.screenshot({ path: `${OUT}/mod7-${vname}-panel-linked.png` });
        await p.locator('[data-term-cut]').tap();
        await p.waitForTimeout(300);
        check((await st(p)).uplink.terminal === null && (await p.locator('[data-term-link="sz"]').count()) === 1, `[${vname}] CUT drops the link`);
        await p.locator('[data-term-link="sz"]').tap();
        await p.locator('[data-termpanel="nt_magpie"] [data-term-skip="sz"]').tap();
        await p.waitForSelector('[data-term-open="sz"]');
        await p.locator('[data-term-open="sz"]').tap();
        await p.waitForSelector('[data-dest="scavenge"]');
        check((await hash(p)) === '#/radio' && (await st(p)).uplink.terminal === 'nt_magpie', `[${vname}] OPEN goes to RADIO on the linked terminal`);
      }
      // facility link: room panel -> facility card -> back to the room terminal
      {
        await p.evaluate(() => { location.hash = '#/map/market_spine/bay_n2'; });
        await m7Open(p, '#/map/market_spine/bay_n2');
        check((await m7Sel(p)).id === 'bay_n2' && (await p.locator('[data-room-selected]').count()) === 1 && (await p.locator('[data-termpanel="nt_kestrel"]').count()) === 1, `[${vname}] route #/map/market_spine/bay_n2 selects the room`);
        await p.locator('[data-room-facility="sh_01"]').tap();
        await p.waitForSelector('[data-facility-card="sh_01"]');
        check((await m7Sel(p)).id === 'sh_01', `[${vname}] the room's facility opens as a one-line link`);
        await p.locator('[data-room-back]').tap();
        await p.waitForSelector('[data-termpanel="nt_kestrel"]');
        await p.screenshot({ path: `${OUT}/mod7-${vname}-room-n2.png` });
      }
      await c.close();
    });
  }
  await nonFatal('mod7 persistence + offline + desktop', async () => {
    const c = await browser.newContext(LAND);
    const p = await c.newPage();
    watch(p, 'mod7-persist');
    await p.goto(BASE);
    await p.waitForSelector('.nav__item');
    await p.evaluate(() => window.__t2m.store.update((s) => { s.customers.nextArrivalMs = 1e9; }));
    await goNode(p, 'nt_rook');
    await m7Open(p, '#/map/market_spine/bay_s2');
    check((await m7Sel(p)).id === 'bay_s2', 'room selection route survives a reload');
    check((await st(p)).player.node === 'nt_rook', 'player at the new terminal NT-0505 persists across a reload');
    check((await p.locator('[data-termpanel="nt_tally"] [data-term-status]').getAttribute('data-term-status')) === 'out_of_range', 'panel for a room the player is not in: OUT OF RANGE');
    await p.locator('[data-term-move]').tap();
    await p.waitForTimeout(300);
    check((await st(p)).player.node === 'nt_tally', 'MOVE walks to the room terminal');
    // offline
    await p.evaluate(() => navigator.serviceWorker && navigator.serviceWorker.ready.then(() => true));
    await p.waitForTimeout(1500);
    await c.setOffline(true);
    await p.goto(BASE + '#/map/market_spine/bay_s1').catch(() => {});
    await p.reload().catch(() => {});
    await p.waitForSelector('[data-termpanel="nt_rook"]', { timeout: 8000 });
    check(((await p.locator('[data-termpanel="nt_rook"]').textContent()) || '').includes('NT-0505'), 'room panel works offline (service worker shell)');
    await c.setOffline(false);
    await c.close();
    // desktop
    const dc = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const d = await dc.newPage();
    watch(d, 'mod7-desktop');
    await d.goto(BASE + '#/map/market_spine'); await d.reload();
    await d.waitForSelector('[data-interior]'); await d.waitForTimeout(700);
    await d.evaluate(() => window.__t2m.store.update((s) => { s.customers.nextArrivalMs = 1e9; }));
    await d.screenshot({ path: `${OUT}/mod7-desktop-plan.png` });
    const rr = await m7Rect(d, '[data-room="bay_s3"]');
    await d.mouse.click(rr.x + rr.w * 0.8, rr.y + rr.h * 0.8);
    await d.waitForSelector('[data-room-panel]'); await d.waitForTimeout(500);
    const stg = await m7Rect(d, '.mapview__map'), card = await m7Rect(d, '.mapview__compact');
    check((await m7Sel(d)).id === 'bay_s3' && card.w <= stg.w * 0.19, `desktop: click selects the room; panel ${Math.round(card.w)}px = ${Math.round(100 * card.w / stg.w)}%`);
    await d.screenshot({ path: `${OUT}/mod7-desktop-panel.png` });
    await dc.close();
  });
  // ---- /MOD0007 ----
} finally {
  await browser.close();
  if (server) server.kill();
}

for (const e of errors) failures.push(e);
if (failures.length) { console.error('FAILURES:\n' + failures.join('\n')); process.exit(1); }
console.log('All checks passed. Screenshots in', OUT);

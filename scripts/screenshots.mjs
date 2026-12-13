// Captures screenshots and smoke-tests the app. Starts the server unless SKIP_SERVER=1.
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from './pw.mjs';

const PORT = process.env.PORT || '8080';
const BASE = `http://localhost:${PORT}/`;
const OUT = process.env.SHOTS_DIR || '/tmp/claude-0/s/509077236330/scratchpad/shots';
await mkdir(OUT, { recursive: true });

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
const check = (cond, msg) => { if (!cond) failures.push(msg); else console.log('ok  -', msg); };

const browser = await chromium.launch();
try {
  // Mobile
  const mctx = await browser.newContext({ ...devices['Pixel 7'] });
  const m = await mctx.newPage();
  watch(m, 'mobile');
  await m.goto(BASE);
  await m.waitForSelector('.nav__item');
  for (const id of ['shop', 'inventory', 'scavenge', 'stats', 'settings']) {
    await m.click(`.nav [data-view="${id}"]`);
    await m.waitForTimeout(1200);
    await m.screenshot({ path: `${OUT}/mobile-${id}.png` });
  }
  // Layout sanity: no horizontal overflow, nav visible
  const overflow = await m.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  check(!overflow, 'no horizontal overflow on mobile');
  check(await m.locator('.nav').isVisible(), 'bottom tab bar visible');

  // Play time advances
  await m.click('.nav [data-view="stats"]');
  const t1 = await m.evaluate(() => window.__t2m.store.get().time.playTimeMs);
  await m.waitForTimeout(600);
  const t2 = await m.evaluate(() => window.__t2m.store.get().time.playTimeMs);
  check(t2 > t1, `play time advances (${t1} -> ${t2})`);

  // Visibility pause
  await m.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  check((await m.textContent('#hud-clock')).trim() === 'PAUSED', 'clock indicator shows PAUSED when hidden');
  const saved = await m.evaluate(() => localStorage.getItem('t2m.save'));
  check(!!saved && JSON.parse(saved).format === 't2m-save', 'save exists in localStorage after hide');
  const p1 = await m.evaluate(() => window.__t2m.store.get().time.playTimeMs);
  await m.waitForTimeout(500);
  const p2 = await m.evaluate(() => window.__t2m.store.get().time.playTimeMs);
  check(p1 === p2, 'play time frozen while hidden');
  await m.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  check((await m.textContent('#hud-clock')).trim() === 'RUNNING', 'clock indicator shows RUNNING when visible again');
  await mctx.close();

  // ---- M1 gameplay: seeded-state screenshots at 360px and 412px ----
  const seed = () => window.__t2m.store.update((s) => {
    s.inventory.stacks = [{ itemId: 'battery_cell', qty: 4 }, { itemId: 'servo_motor', qty: 2 }, { itemId: 'enc_shard', qty: 1 }, { itemId: 'rebar_hook', qty: 6 }];
    s.shop.shelves[0] = { itemId: 'copper_coil', qty: 3, price: 17 };
    s.shop.shelves[1] = { itemId: 'chrome_rig', qty: 1, price: 150 };
    s.customers.offers = [{ id: 1, itemId: 'optic_lens', qty: 1, price: 30, expiresMs: s.time.playTimeMs + 20000 }];
    s.customers.nextOfferId = 2;
    s.customers.nextArrivalMs = 1e9;
    s.scavenge.active = { runId: 'deep', elapsedMs: 9000, durationMs: 20000 };
    s.log.push({ t: 1, type: 'sale', text: 'Tinkerer bought Copper Coil Bundle for ¤17' }, { t: 2, type: 'lost', text: 'Drifter left — prices too high' }, { t: 3, type: 'offer', text: 'A seller offers Salvaged Optic Lens for ¤30' });
  });
  for (const [w, tag] of [[360, '360'], [412, '412']]) {
    const c = await browser.newContext({ ...devices['Pixel 7'], viewport: { width: w, height: 760 } });
    const p = await c.newPage();
    watch(p, 'mobile' + tag);
    await p.goto(BASE);
    await p.waitForSelector('.nav__item');
    await p.evaluate(seed);
    for (const id of ['shop', 'inventory', 'scavenge', 'stats']) {
      await p.locator(`.nav [data-view="${id}"]`).tap();
      await p.waitForTimeout(400);
      await p.screenshot({ path: `${OUT}/m1-${tag}-${id}.png`, fullPage: false });
      const ov = await p.evaluate(() => { const m = document.getElementById('main'); return m.scrollWidth > m.clientWidth || document.documentElement.scrollWidth > document.documentElement.clientWidth; });
      check(!ov, `${tag}px ${id}: no horizontal overflow`);
      if (id === 'shop') {
        await p.locator('#main').evaluate((el) => { el.scrollTop = el.scrollHeight; });
        await p.screenshot({ path: `${OUT}/m1-${tag}-shop-bottom.png` });
      }
    }
    await p.locator('.nav [data-view="shop"]').tap();
    await p.locator('[data-slot="2"] [data-act="stock"]').tap();
    await p.waitForSelector('#sheet');
    await p.locator('#sheet [data-item="servo_motor"]').tap();
    await p.waitForTimeout(300);
    await p.screenshot({ path: `${OUT}/m1-${tag}-sheet.png` });
    const sbox = await p.locator('.sheet__panel').boundingBox();
    check(sbox.x >= 0 && sbox.x + sbox.width <= w + 0.5, `${tag}px stock sheet fits width`);
    for (const b of await p.locator('#sheet button').all()) {
      const bb = await b.boundingBox();
      if (bb && bb.height < 43.5) check(false, `${tag}px sheet button too short (${bb.height}): ${await b.textContent()}`);
    }
    await p.locator('#sheet-cancel').tap();
    check((await p.locator('#sheet').count()) === 0, `${tag}px sheet closes on Cancel`);
    await c.close();
  }

  // ---- M1 interactive smoke flow (fresh game, touch) ----
  {
    const c = await browser.newContext({ ...devices['Pixel 7'] });
    const p = await c.newPage();
    watch(p, 'flow');
    await p.goto(BASE);
    await p.waitForSelector('.nav__item');
    const st = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__t2m.store.get())));
    await p.evaluate(() => window.__t2m.store.update((s) => { s.customers.nextArrivalMs = 1e9; })); // quiet until we stock

    await p.locator('.nav [data-view="scavenge"]').tap();
    await p.locator('[data-run="quick"]').tap();
    let s = await st();
    check(!!s.scavenge.active && s.scavenge.active.runId === 'quick', 'Quick Sweep started by tap');
    check(await p.locator('[data-run="quick"]').isDisabled(), 'start buttons disabled while a run is active');
    await p.evaluate(() => window.__t2m.simulate(500));
    check((await p.locator('#run-bar').evaluate((e) => parseFloat(e.style.width))) > 0, 'run progress bar patched in place');
    await p.evaluate(() => window.__t2m.simulate(8000));
    s = await st();
    check(!s.scavenge.active && s.stats.runsCompleted === 1, 'run completed after simulated time');
    const found = s.inventory.stacks.reduce((n, x) => n + x.qty, 0);
    check(found >= 1 && found <= 2, `items landed in stash (${found})`);
    check(await p.locator('.toast').count() > 0, 'completion toast shown');

    await p.locator('.nav [data-view="inventory"]').tap();
    check((await p.textContent('#stash-count')).trim() === `${found}/20`, 'stash view shows capacity');
    await p.locator('#stash-list [data-act="stock"]').first().tap();
    await p.waitForSelector('#sheet');
    await p.locator('[data-mult="1"]').tap();
    const priceVal = await p.inputValue('#sheet-price');
    await p.locator('#sheet-confirm').tap();
    check((await p.locator('#sheet').count()) === 0, 'sheet closes after confirm');
    s = await st();
    const shelf = s.shop.shelves.find(Boolean);
    check(!!shelf && String(shelf.price) === priceVal, `shelf stocked at preset price (${priceVal})`);

    // taps keep working while the clock runs: open the sheet, wait, input value survives ticks
    await p.locator('.nav [data-view="shop"]').tap();
    await p.locator('[data-act="price"]').first().tap();
    await p.waitForSelector('#sheet');
    await p.fill('#sheet-price', '7');
    await p.waitForTimeout(500);
    check((await p.inputValue('#sheet-price')) === '7', 'price input keeps its value while ticks run');
    await p.locator('#sheet-confirm').tap();
    s = await st();
    check(s.shop.shelves.find(Boolean).price === 7, 'price edited via sheet');

    // sales: cheap price, advance time until something sells
    const credits0 = s.economy.credits;
    await p.evaluate(() => window.__t2m.store.update((st2) => { st2.customers.nextArrivalMs = 100; }));
    for (let i = 0; i < 40 && (await st()).stats.itemsSold === 0; i++) await p.evaluate(() => window.__t2m.simulate(3000));
    s = await st();
    check(s.stats.itemsSold >= 1 && s.economy.credits > credits0, `a sale happened and credits increased (${credits0} -> ${s.economy.credits})`);
    check((await p.textContent('#hud-credits')).includes(Math.floor(s.economy.credits).toLocaleString('en-US')), 'HUD credits updated');

    // walk-in offer accept
    await p.evaluate(() => window.__t2m.store.update((st2) => { st2.customers.nextArrivalMs = 1e9; st2.customers.offers = [{ id: 99, itemId: 'servo_motor', qty: 1, price: 20, expiresMs: st2.time.playTimeMs + 20000 }]; }));
    await p.waitForSelector('[data-offer="99"]');
    const before = await st();
    await p.locator('[data-offer="99"] [data-act="accept"]').tap();
    const after = await st();
    check(after.economy.credits === before.economy.credits - 20 && after.stats.offersAccepted === 1, 'walk-in offer accepted by tap');

    // scrap
    await p.locator('.nav [data-view="inventory"]').tap();
    const c1 = (await st()).economy.credits;
    await p.locator('#stash-list [data-act="scrap1"]').first().tap();
    check((await st()).economy.credits > c1, 'scrap pays credits');

    // upgrade
    await p.evaluate(() => window.__t2m.store.update((st2) => { st2.economy.credits = 1000; }));
    await p.locator('.nav [data-view="shop"]').tap();
    await p.locator('[data-upgrade="shelf"]').tap();
    check((await st()).shop.shelves.length === 4, 'shelf upgrade bought by tap');

    // persistence across reload
    await p.evaluate(() => window.__t2m.simulate(1000));
    await p.reload();
    await p.waitForSelector('.nav__item');
    const reloaded = await st();
    check(reloaded.shop.shelves.length === 4 && reloaded.stats.itemsSold >= 1, 'game state restored after reload');
    await p.screenshot({ path: `${OUT}/m1-flow-shop.png` });
    check(!(await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)), 'no overflow after flow');
    await c.close();
  }

  // Desktop
  const dctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const d = await dctx.newPage();
  watch(d, 'desktop');
  await d.goto(BASE);
  await d.waitForSelector('.nav__item');
  await d.waitForTimeout(500);
  await d.screenshot({ path: `${OUT}/desktop-shop.png` });
  const box = await d.locator('.nav').boundingBox();
  check(box.width < 300 && box.x === 0, 'desktop shows left sidebar');
  await d.click('.nav [data-view="settings"]');
  await d.waitForTimeout(300);
  await d.screenshot({ path: `${OUT}/desktop-settings.png` });
  await dctx.close();
} finally {
  await browser.close();
  if (server) server.kill();
}

for (const e of errors) failures.push(e);
if (failures.length) { console.error('FAILURES:\n' + failures.join('\n')); process.exit(1); }
console.log('All checks passed. Screenshots in', OUT);

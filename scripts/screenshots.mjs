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
  for (const id of ['shop', 'inventory', 'market', 'stats', 'settings']) {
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

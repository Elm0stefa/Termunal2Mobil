// Renders SVG icons to PNG with Playwright (preinstalled globally).
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from './pw.mjs';

const dir = fileURLToPath(new URL('../public/icons/', import.meta.url));
const jobs = [['icon.svg', 'icon-192.png', 192], ['icon.svg', 'icon-512.png', 512], ['icon-maskable.svg', 'icon-maskable-512.png', 512]];
const browser = await chromium.launch();
try {
  for (const [src, out, size] of jobs) {
    const svg = await readFile(dir + src, 'utf8');
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
    await writeFile(dir + out, await page.screenshot({ type: 'png' }));
    await page.close();
    console.log('wrote', out);
  }
} finally { await browser.close(); }

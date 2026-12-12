// Loads Playwright (installed globally, not a dependency). ESM ignores NODE_PATH, so use require.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
function load() {
  try { return require('playwright'); } catch { /* fall through */ }
  for (const p of (process.env.NODE_PATH || '').split(':').filter(Boolean)) {
    try { return require(p + '/playwright'); } catch { /* next */ }
  }
  throw new Error('Playwright not found (install globally or set NODE_PATH).');
}
export const { chromium, devices } = load();

import { GAME_VERSION, SAVE_SCHEMA, TICK_MS, AUTOSAVE_MS, SAVE_KEY } from './config.js';
import { createEvents } from './core/events.js';
import { createInitialState, createStore } from './core/state.js';
import { createClock } from './core/clock.js';
import { createSaveManager } from './core/save.js';
import { wireLifecycle } from './core/lifecycle.js';
import { h } from './ui/dom.js';
import { createRouter } from './ui/router.js';
import { formatCredits } from './ui/format.js';
import { toast } from './ui/toast.js';
import shop from './ui/views/shop.js';
import inventory from './ui/views/inventory.js';
import market from './ui/views/market.js';
import stats from './ui/views/stats.js';
import settings from './ui/views/settings.js';

const views = [shop, inventory, market, stats, settings];
const events = createEvents();
const migrations = {}; // { 1: (state) => stateForSchema2, ... }
const saves = createSaveManager({ storage: window.localStorage, key: SAVE_KEY, schema: SAVE_SCHEMA, gameVersion: GAME_VERSION, migrations });

const loaded = saves.load();
const store = createStore(loaded || createInitialState({ version: GAME_VERSION }));
if (!loaded) saves.save(store.get());

const clock = createClock({
  tickMs: TICK_MS,
  now: () => performance.now(),
  scheduler: (cb) => requestAnimationFrame(cb),
  cancel: (id) => cancelAnimationFrame(id),
  onTick: (ms) => store.update((s) => { s.time.ticks += 1; s.time.playTimeMs += ms; }),
});

let swRegPromise = null;
const ctx = {
  store, clock, events, saves,
  resetGame() {
    saves.clear();
    store.replace(createInitialState({ version: GAME_VERSION }));
    saves.save(store.get());
  },
  swReg: () => swRegPromise,
};

// Shell
const credits = h('span', { class: 'hud__credits', id: 'hud-credits' });
const clockInd = h('span', { class: 'hud__clock', id: 'hud-clock' });
const main = h('main', { class: 'main', id: 'main' });
const link = (v) => h('a', { class: 'nav__item', href: `#/${v.id}`, 'data-view': v.id }, h('span', { class: 'nav__icon', 'aria-hidden': 'true' }, v.icon), h('span', { class: 'nav__label' }, v.label));
const nav = h('nav', { class: 'nav', 'aria-label': 'Main' }, views.map(link));
const app = document.getElementById('app');
app.append(
  h('header', { class: 'hud' }, h('h1', { class: 'hud__title' }, 'TERMINAL 2 MOBIL'), h('div', { class: 'hud__right' }, credits, clockInd)),
  nav, main);

function renderHud() {
  credits.textContent = formatCredits(store.get().economy.credits);
  const running = clock.isRunning();
  clockInd.textContent = running ? 'RUNNING' : 'PAUSED';
  clockInd.classList.toggle('is-running', running);
  clockInd.dataset.state = running ? 'running' : 'paused';
}
store.events.on('state:changed', renderHud);
events.on('clock:changed', renderHud);

const router = createRouter({ views, container: main, navs: [nav], ctx, defaultId: 'shop' });
router.render();
renderHud();

// Clock + lifecycle. No offline progression: time while hidden/closed is never simulated.
const onClockChange = () => { renderHud(); events.emit('clock:changed'); };
wireLifecycle({ clock, save: () => saves.save(store.get()), onChange: onClockChange });
if (document.visibilityState === 'visible') clock.start();
onClockChange();
setInterval(() => { if (clock.isRunning()) saves.save(store.get()); }, AUTOSAVE_MS);

if (loaded === null && localStorage.getItem(SAVE_KEY + '.corrupt')) toast('Save was damaged; a copy was kept. Starting new game.', 'warn', 6000);

if ('serviceWorker' in navigator) {
  swRegPromise = navigator.serviceWorker.register('./sw.js').catch(() => null);
}
window.__t2m = { store, clock }; // debugging aid

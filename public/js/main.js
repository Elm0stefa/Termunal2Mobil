import { GAME_VERSION, SAVE_SCHEMA, TICK_MS, AUTOSAVE_MS, SAVE_KEY } from './config.js';
import { createEvents } from './core/events.js';
import { createInitialState, createStore } from './core/state.js';
import { createClock } from './core/clock.js';
import { createRng } from './core/rng.js';
import { simulate } from './core/sim.js';
import { migrations } from './core/migrations.js';
import { createSaveManager } from './core/save.js';
import { wireLifecycle } from './core/lifecycle.js';
import { h } from './ui/dom.js';
import { createRouter } from './ui/router.js';
import { formatCredits } from './ui/format.js';
import { toast } from './ui/toast.js';
import { loadPrefs, applyPrefs } from './ui/prefs.js';
import { createHandshake } from './ui/uplink/handshake.js';
import { connect, locationStatus, activeLocation } from './core/uplink.js';
import { locationById } from './data/locations.js';
import stat from './ui/views/stat.js';
import inv from './ui/views/inv.js';
import data from './ui/views/data.js';
import map from './ui/views/map.js';
import radio from './ui/views/radio.js';
import sys from './ui/views/sys.js';

const tabs = [stat, inv, data, map, radio];
const views = [...tabs, sys];
applyPrefs(loadPrefs());
const events = createEvents();
const saves = createSaveManager({ storage: window.localStorage, key: SAVE_KEY, schema: SAVE_SCHEMA, gameVersion: GAME_VERSION, migrations });

const loaded = saves.load();
const store = createStore(loaded || createInitialState({ version: GAME_VERSION }));
if (!loaded) saves.save(store.get());

const clock = createClock({
  tickMs: TICK_MS,
  now: () => performance.now(),
  scheduler: (cb) => requestAnimationFrame(cb),
  cancel: (id) => cancelAnimationFrame(id),
  onTick: (ms) => runSteps(1, ms),
});

// Advance the simulation by n fixed steps inside one store update. Surfaces effects as toasts.
function runSteps(n, ms = TICK_MS) {
  store.update((s) => {
    const rng = createRng(s.rng);
    for (let i = 0; i < n; i++) {
      for (const fx of simulate(s, ms, { rng })) toast(fx.text, fx.kind || 'info');
    }
  });
}

let swRegPromise = null;
const handshake = createHandshake({ events });
const ctx = {
  store, clock, events, saves,
  resetGame() {
    saves.clear();
    store.replace(createInitialState({ version: GAME_VERSION }));
    saves.save(store.get());
  },
  swReg: () => swRegPromise,
  // Run an action (state, args, {rng}) -> {ok, error?}; toasts errors. Returns the result.
  act(fn, args) {
    let res = { ok: false, error: 'No result' };
    store.update((s) => { res = fn(s, args, { rng: createRng(s.rng) }); });
    if (!res.ok) toast(res.error || 'Not possible', 'warn');
    return res;
  },
  // Uplink UI entry point: used by RADIO and the MAP info panel. Opens RADIO and runs the handshake.
  uplink: {
    request(id) {
      const st = locationStatus(store.get(), id);
      if (st === 'locked' || st === 'unknown') {
        const l = locationById(id);
        toast((l && l.requires && l.requires.note) || 'No uplink route.', 'warn');
        return false;
      }
      if (location.hash !== '#/radio') location.hash = '#/radio';
      if (st === 'connected') return true;
      return handshake.start(id, (lid) => ctx.act(connect, { id: lid }));
    },
    isBusy: () => handshake.isBusy(),
  },
};

// Shell
const credits = h('span', { class: 'hud__credits', id: 'hud-credits' });
const clockInd = h('span', { class: 'hud__clock', id: 'hud-clock' });
const linkInd = h('span', { class: 'hud__link', id: 'hud-link' });
const sysBtn = h('a', { class: 'hud__sys', href: '#/sys', 'data-view': 'sys', 'aria-label': 'System menu' }, 'SYS');
const main = h('main', { class: 'main', id: 'main' });
const badge = h('span', { class: 'nav__badge', id: 'radio-badge', hidden: true, 'aria-label': 'Pending offers' });
const link = (v) => h('a', { class: 'nav__item', href: `#/${v.id}`, 'data-view': v.id }, h('span', { class: 'nav__icon', 'aria-hidden': 'true' }, v.icon), h('span', { class: 'nav__label' }, v.label), v.id === 'radio' ? badge : null);
const nav = h('nav', { class: 'nav', 'aria-label': 'Main' }, tabs.map(link));
const hud = h('header', { class: 'hud' }, h('div', { class: 'hud__left' }, h('span', { class: 'hud__mark' }, 'T2M-OS'), linkInd), h('div', { class: 'hud__right' }, credits, clockInd, sysBtn));
const app = document.getElementById('app');
app.append(hud, nav, main);
document.body.append(h('div', { class: 'crt', 'aria-hidden': 'true' }));
// Landscape-first: shown by CSS only on touch phones held in portrait (see layout.css). Desktop never sees it.
document.body.append(h('div', { class: 'rotate', id: 'rotate', role: 'alert' },
  h('div', { class: 'rotate__glyph', 'aria-hidden': 'true' }),
  h('div', { class: 'rotate__title' }, 'ROTATE DEVICE'),
  h('div', { class: 'rotate__sub' }, 'T2M-OS requires landscape. Turn your phone sideways to continue.')));
// Best-effort orientation lock on the first gesture (only possible when installed/fullscreen). Fails silently.
{
  const tryLock = () => {
    window.removeEventListener('pointerdown', tryLock, true);
    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: fullscreen)').matches;
    try {
      const p = standalone && screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape');
      if (p && p.catch) p.catch(() => {});
    } catch { /* unsupported */ }
  };
  window.addEventListener('pointerdown', tryLock, true);
}

let lastCredits = store.get().economy.credits;
let route = null;
function renderHud() {
  const s = store.get();
  const c = s.economy.credits;
  credits.textContent = formatCredits(c);
  if (c !== lastCredits) {
    lastCredits = c;
    credits.classList.remove('pulse'); void credits.offsetWidth; credits.classList.add('pulse');
  }
  const running = clock.isRunning();
  clockInd.textContent = running ? 'RUN' : 'HALT';
  clockInd.classList.toggle('is-running', running);
  clockInd.dataset.state = running ? 'running' : 'paused';
  const loc = activeLocation(s);
  const busy = handshake.busyId();
  const bl = busy ? locationById(busy) : null;
  linkInd.replaceChildren(h('span', { class: 'dot', 'aria-hidden': 'true' }), bl ? `LINK: ${bl.code}…` : `LINK: ${loc ? loc.code : 'NONE'}`);
  linkInd.classList.toggle('is-linked', !!loc && !busy);
  linkInd.classList.toggle('is-busy', !!busy);
  linkInd.dataset.link = loc ? loc.id : '';
  const viewingShop = route === 'radio' && s.uplink.active === 'shop_network';
  badge.hidden = !(s.customers.offers.length > 0 && !viewingShop);
}
store.events.on('state:changed', renderHud);
events.on('clock:changed', renderHud);
events.on('uplink:changed', renderHud);

const router = createRouter({
  views, container: main, navs: [nav, hud], ctx, defaultId: 'stat',
  onChange: (id) => { route = id; main.classList.toggle('main--full', id === 'map'); },
});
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
// Debugging / test aid. simulate(ms) steps the game forward without waiting in real time.
window.__t2m = { store, clock, act: (fn, args) => ctx.act(fn, args), simulate: (ms) => runSteps(Math.round(ms / TICK_MS)) };

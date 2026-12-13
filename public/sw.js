const VERSION = '0.7.0';
const CACHE = `t2m-shell-${VERSION}`;
const SHELL = [
  './', 'index.html', 'manifest.webmanifest',
  'css/tokens.css', 'css/base.css', 'css/layout.css', 'css/components.css', 'css/map.css',
  'js/config.js', 'js/main.js',
  'js/core/events.js', 'js/core/state.js', 'js/core/clock.js', 'js/core/save.js', 'js/core/lifecycle.js',
  'js/core/rng.js', 'js/core/log.js', 'js/core/inventory.js', 'js/core/shop.js', 'js/core/scavenge.js', 'js/core/customers.js', 'js/core/sim.js', 'js/core/migrations.js', 'js/core/uplink.js', 'js/core/movement.js',
  'js/core/terminals.js', 'js/core/datum.js', 'js/data/datum.js',
  'js/data/terminals.js',
  'js/data/items.js', 'js/data/customers.js', 'js/data/scavenge.js', 'js/data/balance.js', 'js/data/locations.js', 'js/data/map.js', 'js/data/spines.js', 'js/data/facilities.js', 'js/data/interiors/index.js', 'js/data/interiors/market_spine.js',
  'js/ui/dom.js', 'js/ui/router.js', 'js/ui/toast.js', 'js/ui/format.js', 'js/ui/live.js', 'js/ui/sheet.js', 'js/ui/stocksheet.js', 'js/ui/prefs.js',
  'js/ui/uplink/registry.js', 'js/ui/uplink/handshake.js', 'js/ui/destinations/scavenge.js', 'js/ui/destinations/shop.js',
  'js/ui/map/viewport.js', 'js/ui/map/mapview.js', 'js/ui/map/gestures.js', 'js/ui/map/interior.js', 'js/ui/map/transition.js', 'js/ui/map/declutter.js', 'js/ui/facilities/card.js', 'js/ui/terminals/panel.js', 'js/ui/rooms/operations.js', 'js/ui/destinations/placeholder.js',
  'js/ui/views/stat.js', 'js/ui/views/inv.js', 'js/ui/views/data.js', 'js/ui/views/map.js', 'js/ui/views/radio.js', 'js/ui/views/sys.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Network-first: online users always get the latest deploy; cache is the offline fallback.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    } catch (err) {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') {
        const shell = await caches.match('index.html');
        if (shell) return shell;
      }
      throw err;
    }
  })());
});

import { clear } from './dom.js';

// Legacy hashes from <= 0.2.0 keep working.
export const ALIASES = { shop: 'radio', inventory: 'inv', scavenge: 'radio', stats: 'stat', settings: 'sys' };

export function createRouter({ views, container, navs, ctx, defaultId, aliases = ALIASES, onChange = () => {} }) {
  let current = null;
  // '#/map/market_spine' -> ['map', 'market_spine']. First segment = view id, remainder = route param.
  function parts() {
    const raw = location.hash.replace(/^#\/?/, '');
    const i = raw.indexOf('/');
    return i < 0 ? [raw, ''] : [raw.slice(0, i), raw.slice(i + 1)];
  }
  function idFromHash() {
    const [first] = parts();
    const id = aliases[first] || first;
    return views.some((v) => v.id === id) ? id : defaultId;
  }
  const routeParam = () => (views.some((v) => v.id === (aliases[parts()[0]] || parts()[0])) ? parts()[1] : '');
  function render() {
    const id = idFromHash();
    const view = views.find((v) => v.id === id);
    if (current && current.cleanup) current.cleanup();
    clear(container);
    container.scrollTop = 0;
    onChange(id);
    const result = view.render(container, ctx);
    current = { id, cleanup: typeof result === 'function' ? result : null };
    for (const nav of navs) for (const a of nav.querySelectorAll('[data-view]')) {
      const on = a.dataset.view === id;
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    }
    document.title = `${view.label} · Terminal 2 Mobil`;
  }
  window.addEventListener('hashchange', render);
  ctx.routeParam = routeParam;
  return { render, routeParam, current: () => current && current.id };
}

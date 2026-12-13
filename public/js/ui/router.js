import { clear } from './dom.js';

// Legacy hashes from <= 0.2.0 keep working.
export const ALIASES = { shop: 'radio', inventory: 'inv', scavenge: 'radio', stats: 'stat', settings: 'sys' };

export function createRouter({ views, container, navs, ctx, defaultId, aliases = ALIASES, onChange = () => {} }) {
  let current = null;
  function idFromHash() {
    const raw = location.hash.replace(/^#\/?/, '');
    const id = aliases[raw] || raw;
    return views.some((v) => v.id === id) ? id : defaultId;
  }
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
  return { render, current: () => current && current.id };
}

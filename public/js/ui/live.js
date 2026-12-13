// Region-based live rendering. Each region rebuilds its DOM only when its cheap signature changes;
// patch() updates volatile values in place. Taps/inputs survive the 10/s state:changed stream.
import { h, clear } from './dom.js';

// regions: [{ sig(state) -> string|null (null = build once), build(state) -> Node|Node[], patch?(state, el), class? }]
export function mountRegions(ctx, container, regions) {
  const hosts = regions.map((r) => {
    const el = h('div', { class: r.class || 'region' });
    container.append(el);
    return { r, el, last: undefined };
  });
  const update = () => {
    const s = ctx.store.get();
    for (const x of hosts) {
      const sig = x.r.sig ? x.r.sig(s) : null;
      if (x.last === undefined || sig !== x.last) {
        x.last = sig;
        clear(x.el);
        const out = x.r.build(s);
        for (const n of [].concat(out)) if (n) x.el.append(n);
      }
      if (x.r.patch) x.r.patch(s, x.el);
    }
  };
  update();
  const off = ctx.store.events.on('state:changed', update);
  return off;
}
export const panel = (title, ...children) =>
  h('section', { class: 'panel' }, h('header', { class: 'panel__head' }, h('span', { class: 'panel__title' }, title)), ...children);

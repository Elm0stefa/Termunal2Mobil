import { h } from './dom.js';

// Bottom sheet. content: Node[]; dismiss by backdrop tap, Escape, route change, or close().
export function openSheet({ title, content, onClose }) {
  closeSheet();
  const close = () => { if (current && current.el === el) closeSheet(); };
  const backdrop = h('div', { class: 'sheet__backdrop', onclick: close });
  const panel = h('div', { class: 'sheet__panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'sheet__title' }, title), ...content);
  const el = h('div', { class: 'sheet', id: 'sheet' }, backdrop, panel);
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  window.addEventListener('keydown', onKey);
  window.addEventListener('hashchange', close);
  document.body.append(el);
  current = { el, onClose, cleanup: () => { window.removeEventListener('keydown', onKey); window.removeEventListener('hashchange', close); } };
  return { close, el };
}
let current = null;
export function closeSheet() {
  if (!current) return;
  const c = current; current = null;
  c.cleanup(); c.el.remove();
  if (c.onClose) c.onClose();
}

import { h } from './dom.js';
let host;
export function toast(msg, kind = 'info', ms = 3500) {
  if (!host) { host = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.append(host); }
  const t = h('div', { class: 'toast toast--' + kind }, msg);
  host.append(t);
  setTimeout(() => t.remove(), ms);
}

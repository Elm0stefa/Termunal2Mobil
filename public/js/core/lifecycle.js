// Browser glue (DOM access allowed). Pauses clock + saves when the page is hidden; no offline progression.
export function wireLifecycle({ clock, save, doc = document, win = window, onChange = () => {} }) {
  const hide = () => { clock.pause(); save(); onChange(); };
  const show = () => { if (doc.visibilityState === 'visible') { clock.resume(); onChange(); } };
  doc.addEventListener('visibilitychange', () => (doc.visibilityState === 'hidden' ? hide() : show()));
  win.addEventListener('pagehide', hide);
  win.addEventListener('pageshow', show);
  doc.addEventListener('freeze', hide);
  doc.addEventListener('resume', show);
}

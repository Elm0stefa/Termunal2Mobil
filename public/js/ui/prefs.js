// UI preferences (not part of the save). Stored under localStorage 't2m.prefs'.
const KEY = 't2m.prefs';
const DEFAULTS = { crt: true };
export function loadPrefs(storage = window.localStorage) {
  try { return { ...DEFAULTS, ...JSON.parse(storage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; }
}
export function savePrefs(prefs, storage = window.localStorage) {
  try { storage.setItem(KEY, JSON.stringify(prefs)); } catch { /* ignore */ }
}
export function applyPrefs(prefs) {
  document.documentElement.classList.toggle('crt-off', !prefs.crt);
}
export function setCrt(on) {
  const p = { ...loadPrefs(), crt: !!on };
  savePrefs(p); applyPrefs(p);
  return p;
}

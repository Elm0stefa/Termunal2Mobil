export const pad = (n) => String(n).padStart(2, '0');
export function formatDuration(ms) {
  const s = Math.floor(ms / 1000);
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}
export const formatCredits = (n) => '¤ ' + Math.floor(n).toLocaleString('en-US');
export function stamp(d = new Date()) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}
export const money = (n) => '¤' + Math.floor(n).toLocaleString('en-US');
export const seconds = (ms) => Math.max(0, Math.ceil(ms / 1000)) + 's';

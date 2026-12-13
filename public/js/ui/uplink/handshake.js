// Connection handshake: a UI-only ~1.2 s sequence. Tap anywhere / SKIP finishes instantly.
// Only on completion does the caller's onDone run (which performs the real connect action).
import { h } from '../dom.js';
import { locationById } from '../../data/locations.js';

const TOTAL_MS = 1200;

export function createHandshake({ events } = {}) {
  let busy = null; // { id, finish }
  const emit = () => events && events.emit('uplink:changed');

  function start(id, onDone) {
    const loc = locationById(id);
    if (!loc || busy) return false;
    return run(id, `UPLINK → ${loc.code}`, loc.code, [
      [0, `SCANNING ${loc.freq} MHz…`],
      [200, 'CARRIER FOUND'],
      [450, 'HANDSHAKE…'],
      [750, 'LINK ESTABLISHED', 'is-ok'],
      [900, `${loc.code} · ${loc.name.toUpperCase()}`, 'is-final'],
      [1050, `SERVICES: ${loc.services.length ? loc.services.join(' · ') : 'NONE'}`],
    ], onDone);
  }

  // Physical form: link through a Neural Terminal channel (location may be null = local facility channel).
  function startLink(terminal, channel, onDone) {
    if (!terminal || !channel || busy) return false;
    const loc = channel.location ? locationById(channel.location) : null;
    return run(`${terminal.id}:${channel.id}`, `LINK → ${terminal.code}›${channel.code}`, `${terminal.code}›${channel.code}`, [
      [0, `${terminal.code} · ${terminal.name.toUpperCase()}`],
      [200, loc ? `SCANNING ${loc.freq} MHz…` : 'LOCAL CHANNEL…'],
      [450, 'HANDSHAKE…'],
      [750, 'LINK ESTABLISHED', 'is-ok'],
      [900, `${channel.code} · ${channel.label.toUpperCase()}`, 'is-final'],
    ], onDone);
  }

  function run(id, title, label, lines, onDone) {
    const crtOn = !document.documentElement.classList.contains('crt-off');
    const box = h('div', { class: 'handshake__lines', 'aria-live': 'polite' });
    const skip = h('button', { class: 'btn', type: 'button', id: 'hs-skip' }, 'Skip');
    const overlay = h('div', { class: 'handshake' + (crtOn ? ' is-flicker' : ''), id: 'handshake', role: 'dialog', 'aria-label': 'Establishing uplink' },
      h('div', { class: 'handshake__box' }, h('div', { class: 'field-label' }, title), box,
        h('div', { class: 'handshake__foot' }, h('span', { class: 'hint' }, 'Tap anywhere to skip'), skip)));
    document.body.append(overlay);
    const timers = [];
    let done = false;
    const show = (l) => box.append(h('div', { class: l[2] || '' }, l[1]));
    const finish = () => {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      for (let i = box.children.length; i < lines.length; i++) show(lines[i]);
      overlay.remove();
      busy = null;
      emit();
      onDone(id);
    };
    for (const l of lines) { if (l[0] === 0) show(l); else timers.push(setTimeout(() => { if (!done) show(l); }, l[0])); }
    timers.push(setTimeout(finish, TOTAL_MS));
    overlay.addEventListener('click', finish);
    busy = { id, label, finish };
    emit();
    return true;
  }
  return { start, startLink, busyLabel: () => (busy ? busy.label : null), isBusy: () => !!busy, busyId: () => (busy ? busy.id : null), skip: () => busy && busy.finish() };
}

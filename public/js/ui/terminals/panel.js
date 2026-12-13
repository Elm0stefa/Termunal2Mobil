// Neural Terminal panel (hosted by the interior map's compact card). Shows the terminal, its range status and
// channels; LINK runs a short inline handshake, then the real connect action. Live via ui/live.js regions.
import { h } from '../dom.js';
import { mountRegions } from '../live.js';
import { terminalById, TERMINAL_CLASSES } from '../../data/terminals.js';
import { terminalStatus } from '../../core/terminals.js';
import { connect, disconnect } from '../../core/uplink.js';
import { moveTo } from '../../core/movement.js';
import { locationById } from '../../data/locations.js';
import { interiorById, roomById } from '../../data/interiors/index.js';
import { roomOperations } from '../rooms/operations.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

// Inline terminal glyph: a small screen on a stand with an antenna. Stroke uses currentColor.
export function terminalGlyph(size = 28) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('class', 'termglyph');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.6');
  svg.setAttribute('stroke-linecap', 'square');
  svg.innerHTML = '<rect x="3" y="8" width="18" height="11"/><path d="M8 22h8M12 19v3M12 8V3M9 5.5Q12 2 15 5.5"/><path d="M7 12h4M7 15h7" stroke-width="1.2"/>';
  return svg;
}

const STATUS = {
  linked: ['◉ LINKED', 'ok'],
  in_range: ['○ IN RANGE', 'ok'],
  out_of_range: ['× OUT OF RANGE', 'warn'],
  unknown: ['? UNKNOWN', ''],
};

const HS_MS = 1000;

// opts: { onFacility(id) } — open the room's facility card (defaults to the map route).
export function renderTerminalPanel(host, terminalId, ctx, opts = {}) {
  const t = terminalById(terminalId);
  const root = h('div', { class: 'termpanel', dataset: { termpanel: terminalId } });
  host.append(root);
  if (!t) {
    root.append(h('p', { class: 'hint' }, 'Unknown terminal.'));
    return () => root.remove();
  }
  const cls = TERMINAL_CLASSES[t.class];
  const interior = interiorById(t.area), room = interior ? roomById(interior, t.room) : null;
  const fac = interior && t.facility ? interior.facilities.find((f) => f.id === t.facility) : null;
  const opsOf = (s) => (room ? roomOperations(s, room, t) : []);
  let pending = null; // { channelId } while the inline handshake runs
  let timers = [];
  let hsFinish = null;

  const refresh = () => ctx.store.events.emit('state:changed', ctx.store.get());
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };

  function startLink(channel) {
    if (pending) return;
    pending = { channelId: channel.id };
    refresh();
    const box = root.querySelector('.termhs__lines');
    const lines = [
      [0, 'HANDSHAKE…'],
      [350, channel.location ? `CARRIER ${locationById(channel.location).freq} MHz` : 'LOCAL CHANNEL'],
      [700, 'LINK ESTABLISHED', 'is-ok'],
    ];
    const show = (l) => box && box.append(h('div', { class: l[2] || '' }, l[1]));
    const finish = () => {
      if (!pending) return;
      clearTimers();
      pending = null; hsFinish = null;
      const res = ctx.act(connect, { terminalId: t.id, channelId: channel.id });
      if (!res.ok) refresh();
    };
    hsFinish = finish;
    for (const l of lines) { if (l[0] === 0) show(l); else timers.push(setTimeout(() => show(l), l[0])); }
    timers.push(setTimeout(finish, HS_MS));
  }

  const head = {
    sig: null,
    build: () => [
      h('div', { class: 'termpanel__kicker' }, `NT · ${room ? 'BAY ' + room.label : 'TERMINAL'}`),
      h('div', { class: 'termpanel__head' },
        terminalGlyph(26),
        h('div', { class: 'termpanel__id' },
          h('div', { class: 'termpanel__code' }, t.code),
          h('div', { class: 'termpanel__name' }, t.name.toUpperCase()))),
      t.class === 'bay' ? null : h('div', { class: 'termpanel__class' }, cls ? t.class.toUpperCase() : t.class),
    ],
  };

  const body = {
    sig: (s) => `${terminalStatus(s, t.id)}|${s.uplink.terminal || ''}|${s.uplink.channel || ''}|${pending ? pending.channelId : ''}|${opsOf(s).map((o) => o.id).join(',')}`,
    build(s) {
      const st = terminalStatus(s, t.id);
      const [txt, kind] = STATUS[st];
      const out = [h('div', { class: 'termpanel__status' }, h('span', { class: 'tag tag--' + (kind || 'ok'), dataset: { termStatus: st } }, txt))];
      if (st === 'out_of_range') out.push(h('button', { class: 'btn btn--primary termbtn', type: 'button', dataset: { termMove: t.id }, onclick: () => ctx.act(moveTo, { node: t.id }) }, '▸ MOVE'));
      if (!t.channels.length) out.push(h('div', { class: 'termpanel__none', dataset: { termNone: t.id } }, 'NO SERVICES'));
      for (const c of t.channels) {
        const here = s.uplink.terminal === t.id && s.uplink.channel === c.id;
        const label = h('div', { class: 'termchan__id' }, h('span', { class: 'termchan__code' }, c.code), h('span', { class: 'termchan__label' }, c.label));
        if (pending && pending.channelId === c.id) {
          out.push(h('div', { class: 'termchan is-pending', dataset: { termChan: c.id } }, label,
            h('div', { class: 'termhs', onclick: () => hsFinish && hsFinish() },
              h('div', { class: 'termhs__lines', 'aria-live': 'polite' }),
              h('button', { class: 'btn termbtn', type: 'button', dataset: { termSkip: c.id }, onclick: (e) => { e.stopPropagation(); hsFinish && hsFinish(); } }, 'SKIP'))));
        } else if (here) {
          out.push(h('div', { class: 'termchan is-linked', dataset: { termChan: c.id } }, label,
            h('div', { class: 'btns' },
              h('button', { class: 'btn btn--primary termbtn', type: 'button', dataset: { termOpen: c.id }, onclick: () => { location.hash = '#/radio'; } }, '▶ OPEN'),
              h('button', { class: 'btn btn--danger termbtn', type: 'button', dataset: { termCut: c.id }, onclick: () => ctx.act(disconnect) }, '⨯ CUT'))));
        } else {
          out.push(h('div', { class: 'termchan', dataset: { termChan: c.id } }, label,
            st === 'out_of_range' ? null
              : h('button', { class: 'btn btn--primary termbtn', type: 'button', dataset: { termLink: c.id }, 'aria-label': `Link ${c.code}`, onclick: () => startLink(c) }, '⇌ LINK')));
        }
      }
      out.push(h('p', { class: 'termpanel__desc' }, t.desc));
      const ops = opsOf(s);
      if (ops.length) out.push(h('div', { class: 'btns termpanel__ops' }, ops.map((op) => h('button', { class: 'btn termbtn', type: 'button', dataset: { roomOp: op.id }, onclick: () => op.run(ctx, room, t) }, op.label))));
      if (fac) out.push(h('button', { class: 'termpanel__fac', type: 'button', dataset: { roomFacility: fac.id }, onclick: () => (opts.onFacility ? opts.onFacility(fac.id) : (location.hash = `#/map/${t.area}/${fac.id}`)) }, `◆ ${fac.code} ${fac.name} ›`));
      return out;
    },
  };

  const off = mountRegions(ctx, root, [head, body]);
  return () => { off(); clearTimers(); pending = null; root.remove(); };
}

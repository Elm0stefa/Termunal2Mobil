// Placeholder interface for a channel whose iface module is not installed yet (e.g. FC-01 forge control).
import { h } from '../dom.js';
import { panel } from '../live.js';
import { terminalGlyph } from '../terminals/panel.js';

export function renderPlaceholder(container, ctx, link) {
  const { terminal, channel } = link;
  const root = h('div', { class: 'dest dest--placeholder', dataset: { dest: 'placeholder', iface: channel.iface } },
    panel('Interface',
      h('div', { class: 'placeholder' },
        terminalGlyph(40),
        h('div', { class: 'placeholder__title' }, 'INTERFACE NOT INSTALLED'),
        h('div', { class: 'placeholder__chan' }, `${channel.code} · ${channel.label.toUpperCase()}`),
        h('div', { class: 'dim' }, `${terminal.code} · ${terminal.name.toUpperCase()}`),
        h('p', { class: 'hint' }, 'Link is open, but no operator interface exists for this channel yet.'))));
  container.append(root);
  return () => root.remove();
}

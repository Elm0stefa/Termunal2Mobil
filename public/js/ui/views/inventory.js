import { h } from '../dom.js';

export default {
  id: 'inventory',
  label: 'Inventory',
  icon: '▤',
  render(container) {
    container.append(
      h('section', { class: 'panel' },
        h('header', { class: 'panel__head' }, h('span', { class: 'panel__title' }, 'Inventory')),
        h('div', { class: 'offline' },
          h('div', { class: 'offline__tag' }, 'OFFLINE'),
          h('p', {}, 'Inventory module coming in M1.'),
          h('p', { class: 'dim' }, '> awaiting uplink_')))
    );
  },
};

import { h } from '../dom.js';
import { mountRegions, panel } from '../live.js';
import { openStockSheet } from '../stocksheet.js';
import { itemById } from '../../data/items.js';
import { money } from '../format.js';
import { used } from '../../core/inventory.js';
import { scrapItem, scrapValue } from '../../core/inventory.js';
import { toast } from '../toast.js';

function targetSlot(s, itemId) {
  const shelves = s.shop.shelves;
  const same = shelves.findIndex((x) => x && x.itemId === itemId);
  return same >= 0 ? same : shelves.findIndex((x) => !x);
}

export default {
  id: 'inventory',
  label: 'Stash',
  icon: '▤',
  render(container, ctx) {
    let fill, label;
    const meter = {
      sig: null,
      build() {
        fill = h('div', { class: 'meter__fill' });
        label = h('span', { id: 'stash-count' });
        return panel('Capacity', h('div', { class: 'meter-label' }, h('span', {}, 'Stash'), label), h('div', { class: 'meter' }, fill));
      },
      patch(s) {
        const u = used(s), cap = s.inventory.capacity;
        label.textContent = `${u}/${cap}`;
        fill.style.width = Math.min(100, (u / cap) * 100) + '%';
        fill.parentElement.classList.toggle('meter--warn', u >= cap);
      },
    };
    const list = {
      sig: (s) => JSON.stringify(s.inventory.stacks) + (s.shop.shelves.map((x) => !x).join()),
      build(s) {
        const stacks = s.inventory.stacks;
        if (stacks.length === 0) return panel('Items', h('p', { class: 'hint' }, 'Nothing here yet. Head to the Scavenge tab to find some salvage.'));
        return panel('Items', h('ul', { class: 'list', id: 'stash-list' }, stacks.map((st) => {
          const it = itemById(st.itemId);
          return h('li', { class: 'card', dataset: { item: st.itemId } },
            h('div', { class: 'card__top' },
              h('span', { class: 'card__name r-' + it.rarity }, `${it.name} ×${st.qty}`),
              h('span', { class: 'card__meta' }, money(it.base))),
            h('div', { class: 'card__sub' }, `${it.category} · ${it.rarity}`),
            h('div', { class: 'btns' },
              h('button', { class: 'btn btn--primary', type: 'button', dataset: { act: 'stock' }, onclick: () => {
                const slot = targetSlot(ctx.store.get(), st.itemId);
                if (slot < 0) { toast('No free shelf. Unstock one or buy a slot.', 'warn'); return; }
                openStockSheet(ctx, { slot, itemId: st.itemId });
              } }, 'Stock'),
              h('button', { class: 'btn', type: 'button', dataset: { act: 'scrap1' }, onclick: () => ctx.act(scrapItem, { itemId: st.itemId, qty: 1 }) }, `Scrap 1 (${money(scrapValue(it))})`),
              st.qty > 1 ? h('button', { class: 'btn', type: 'button', dataset: { act: 'scrapall' }, onclick: () => ctx.act(scrapItem, { itemId: st.itemId, qty: st.qty }) }, `Scrap all (${money(scrapValue(it) * st.qty)})`) : null));
        })));
      },
    };
    return mountRegions(ctx, container, [meter, list]);
  },
};

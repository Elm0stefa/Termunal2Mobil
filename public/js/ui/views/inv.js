import { h } from '../dom.js';
import { mountRegions, panel } from '../live.js';
import { openStockSheet } from '../stocksheet.js';
import { itemById } from '../../data/items.js';
import { money } from '../format.js';
import { used, scrapItem, scrapValue } from '../../core/inventory.js';
import { toast } from '../toast.js';

function targetSlot(s, itemId) {
  const shelves = s.shop.shelves;
  const same = shelves.findIndex((x) => x && x.itemId === itemId);
  return same >= 0 ? same : shelves.findIndex((x) => !x);
}
const onShop = (s) => s.uplink && s.uplink.active === 'shop_network';

export default {
  id: 'inv',
  label: 'INV',
  icon: '▤',
  render(container, ctx) {
    let fill, label;
    const meter = {
      sig: null,
      build() {
        fill = h('div', { class: 'meter__fill' });
        label = h('span', { id: 'stash-count' });
        return panel('Stash capacity', h('div', { class: 'meter-label' }, h('span', {}, 'STASH'), label), h('div', { class: 'meter' }, fill));
      },
      patch(s) {
        const u = used(s), cap = s.inventory.capacity;
        label.textContent = `${u}/${cap}`;
        fill.style.width = Math.min(100, (u / cap) * 100) + '%';
        fill.parentElement.classList.toggle('meter--warn', u >= cap);
      },
    };
    const list = {
      sig: (s) => JSON.stringify(s.inventory.stacks) + s.shop.shelves.map((x) => !x).join() + (onShop(s) ? 'L' : 'N'),
      build(s) {
        const stacks = s.inventory.stacks;
        if (stacks.length === 0) return panel('Items', h('p', { class: 'hint' }, 'Empty. Connect to SZ-03 via RADIO to recover salvage.'));
        const linked = onShop(s);
        return panel('Items', h('ul', { class: 'list', id: 'stash-list' }, stacks.map((st) => {
          const it = itemById(st.itemId);
          return h('li', { class: 'card', dataset: { item: st.itemId } },
            h('div', { class: 'card__top' },
              h('span', { class: 'card__name r-' + it.rarity }, `${it.name} ×${st.qty}`),
              h('span', { class: 'card__meta' }, money(it.base))),
            h('div', { class: 'card__sub' }, `${it.category} · ${it.rarity}`),
            h('div', { class: 'btns' },
              linked
                ? h('button', { class: 'btn btn--primary', type: 'button', dataset: { act: 'stock' }, onclick: () => {
                  const slot = targetSlot(ctx.store.get(), st.itemId);
                  if (slot < 0) { toast('No free listing slot. Delist one or buy a slot.', 'warn'); return; }
                  openStockSheet(ctx, { slot, itemId: st.itemId });
                } }, 'List item')
                : h('span', { class: 'hint', style: 'flex:1 1 100%', dataset: { hint: 'connect' } }, 'Connect to SN-01 via RADIO to list items'),
              h('button', { class: 'btn', type: 'button', dataset: { act: 'scrap1' }, onclick: () => ctx.act(scrapItem, { itemId: st.itemId, qty: 1 }) }, `Scrap 1 ${money(scrapValue(it))}`),
              st.qty > 1 ? h('button', { class: 'btn', type: 'button', dataset: { act: 'scrapall' }, onclick: () => ctx.act(scrapItem, { itemId: st.itemId, qty: st.qty }) }, `Scrap all ${money(scrapValue(it) * st.qty)}`) : null));
        })));
      },
    };
    return mountRegions(ctx, container, [meter, list]);
  },
};

import { h } from '../dom.js';
import { mountRegions, panel } from '../live.js';
import { openStockSheet } from '../stocksheet.js';
import { itemById } from '../../data/items.js';
import { money, seconds } from '../format.js';
import { buyUpgrade, acceptOffer, declineOffer, unstock, upgradeInfo } from '../../core/shop.js';

export default {
  id: 'shop',
  label: 'Shop',
  icon: '▣',
  render(container, ctx) {
    const shelvesRegion = {
      sig: (s) => JSON.stringify(s.shop.shelves),
      build(s) {
        return panel('Shelves', h('ul', { class: 'list' }, s.shop.shelves.map((sh, slot) => {
          if (!sh) {
            return h('li', { class: 'card card--empty', dataset: { slot } },
              h('div', { class: 'card__top' }, h('span', { class: 'dim' }, `Shelf ${slot + 1} · empty`)),
              h('div', { class: 'btns' }, h('button', { class: 'btn btn--primary', type: 'button', dataset: { act: 'stock' }, onclick: () => openStockSheet(ctx, { slot }) }, '+ Stock')));
          }
          const it = itemById(sh.itemId);
          return h('li', { class: 'card', dataset: { slot } },
            h('div', { class: 'card__top' },
              h('span', { class: 'card__name r-' + it.rarity }, `${it.name} ×${sh.qty}`),
              h('span', { class: 'card__meta' }, `${money(sh.price)} · ${Math.round((sh.price / it.base) * 100)}%`)),
            h('div', { class: 'btns' },
              h('button', { class: 'btn', type: 'button', dataset: { act: 'price' }, onclick: () => openStockSheet(ctx, { slot }) }, 'Price'),
              h('button', { class: 'btn', type: 'button', dataset: { act: 'unstock' }, onclick: () => ctx.act(unstock, { slot }) }, 'Unstock')));
        })));
      },
    };

    let repFill, repText, nextText, warnText;
    const statusRegion = {
      sig: null,
      build() {
        repFill = h('div', { class: 'meter__fill' });
        repText = h('span', {});
        nextText = h('span', { class: 'dim' });
        warnText = h('p', { class: 'hint warn', hidden: true }, 'Shelves are empty: customers will leave. Stock something.');
        return panel('Reputation',
          h('div', { class: 'meter-label' }, h('span', {}, 'Rep'), repText),
          h('div', { class: 'meter', role: 'progressbar', 'aria-label': 'Reputation' }, repFill),
          h('div', { class: 'meter-label' }, h('span', { class: 'dim' }, 'Next customer'), nextText),
          warnText);
      },
      patch(s) {
        repFill.style.width = s.shop.reputation + '%';
        repText.textContent = `${s.shop.reputation}/100`;
        nextText.textContent = '~' + seconds(s.customers.nextArrivalMs);
        warnText.hidden = s.shop.shelves.some(Boolean);
      },
    };

    const offersRegion = {
      sig: (s) => JSON.stringify(s.customers.offers.map((o) => [o.id, o.itemId, o.price])),
      build(s) {
        const offers = s.customers.offers;
        return panel('Walk-in offers', offers.length === 0
          ? h('p', { class: 'hint' }, 'No sellers right now. They show up now and then.')
          : h('ul', { class: 'list' }, offers.map((o) => {
            const it = itemById(o.itemId);
            return h('li', { class: 'card', dataset: { offer: o.id } },
              h('div', { class: 'card__top' },
                h('span', { class: 'card__name r-' + it.rarity }, it.name + (o.qty > 1 ? ` ×${o.qty}` : '')),
                h('span', { class: 'card__meta' }, money(o.price))),
              h('div', { class: 'card__sub' }, `Worth about ${money(it.base)} · leaves in `, h('span', { dataset: { ttl: o.id } })),
              h('div', { class: 'btns' },
                h('button', { class: 'btn btn--primary', type: 'button', dataset: { act: 'accept' }, onclick: () => ctx.act(acceptOffer, { id: o.id }) }, 'Accept'),
                h('button', { class: 'btn', type: 'button', dataset: { act: 'decline' }, onclick: () => ctx.act(declineOffer, { id: o.id }) }, 'Decline')));
          })));
      },
      patch(s, el) {
        for (const o of s.customers.offers) {
          const t = el.querySelector(`[data-ttl="${o.id}"]`);
          if (t) t.textContent = seconds(o.expiresMs - s.time.playTimeMs);
        }
      },
    };

    const feedRegion = {
      sig: (s) => JSON.stringify(s.log.slice(-15)),
      build(s) {
        const items = s.log.slice(-15).reverse();
        return panel('Activity', items.length === 0
          ? h('p', { class: 'hint' }, 'Quiet so far. Customers will show up soon.')
          : h('ul', { class: 'feed', id: 'feed' }, items.map((e) => h('li', { class: 't-' + e.type }, e.text))));
      },
    };

    const upgradesRegion = {
      sig: (s) => JSON.stringify(s.upgrades),
      build(s) {
        const btn = (kind, label) => {
          const info = upgradeInfo(s, kind);
          return h('button', { class: 'btn', type: 'button', dataset: { upgrade: kind, cost: info.maxed ? '' : info.cost }, onclick: () => ctx.act(buyUpgrade, { kind }) },
            h('span', {}, `${label} (${info.n}/${info.max})`), h('br'), h('span', { class: 'dim' }, info.maxed ? 'MAX' : money(info.cost)));
        };
        return panel('Upgrades', h('div', { class: 'btns' }, btn('shelf', '+1 shelf slot'), btn('stash', '+10 stash')));
      },
      patch(s, el) {
        for (const b of el.querySelectorAll('[data-upgrade]')) {
          const cost = b.dataset.cost;
          b.disabled = cost === '' || s.economy.credits < Number(cost);
        }
      },
    };

    return mountRegions(ctx, container, [statusRegion, shelvesRegion, offersRegion, feedRegion, upgradesRegion]);
  },
};

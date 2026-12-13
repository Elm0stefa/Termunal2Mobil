// Destination: Shop Network (SN-01). Remote listings, incoming offers, client traffic, upgrades.
import { h } from '../dom.js';
import { mountRegions, panel } from '../live.js';
import { registerDestination } from '../uplink/registry.js';
import { openStockSheet } from '../stocksheet.js';
import { itemById } from '../../data/items.js';
import { money, seconds } from '../format.js';
import { buyUpgrade, acceptOffer, declineOffer, unstock, upgradeInfo } from '../../core/shop.js';

export function renderShop(container, ctx) {
  const root = h('div', { class: 'dest dest--shop', dataset: { dest: 'shop' } });
  container.append(root);

  const listings = {
    sig: (s) => JSON.stringify(s.shop.shelves),
    build(s) {
      return panel('Listings', h('div', { class: 'ledger' }, s.shop.shelves.map((sh, slot) => {
        const no = h('span', { class: 'ledger__no' }, String(slot + 1).padStart(2, '0'));
        if (!sh) {
          return h('div', { class: 'ledger__row ledger__row--empty', dataset: { slot } }, no, h('span', { class: 'ledger__main' }, 'slot'),
            h('span', { class: 'ledger__val' }),
            h('div', { class: 'btns' }, h('button', { class: 'btn btn--primary', type: 'button', dataset: { act: 'stock' }, onclick: () => openStockSheet(ctx, { slot }) }, '+ List item')));
        }
        const it = itemById(sh.itemId);
        return h('div', { class: 'ledger__row', dataset: { slot } }, no,
          h('span', { class: 'ledger__main r-' + it.rarity }, `${it.name} ×${sh.qty}`),
          h('span', { class: 'ledger__val' }, `${money(sh.price)} · ${Math.round((sh.price / it.base) * 100)}%`),
          h('div', { class: 'btns' },
            h('button', { class: 'btn', type: 'button', dataset: { act: 'price' }, onclick: () => openStockSheet(ctx, { slot }) }, 'Price'),
            h('button', { class: 'btn', type: 'button', dataset: { act: 'unstock' }, onclick: () => ctx.act(unstock, { slot }) }, 'Delist')));
      })));
    },
  };

  let repFill, repText, nextText, warnText;
  const status = {
    sig: null,
    build() {
      repFill = h('div', { class: 'meter__fill' });
      repText = h('span', {});
      nextText = h('span', { class: 'dim' });
      warnText = h('p', { class: 'hint warn', hidden: true }, 'No listings: clients will drop. List something.');
      return panel('Network standing',
        h('div', { class: 'meter-label' }, h('span', {}, 'Reputation'), repText),
        h('div', { class: 'meter', role: 'progressbar', 'aria-label': 'Reputation' }, repFill),
        h('div', { class: 'meter-label' }, h('span', { class: 'dim' }, 'Next client'), nextText),
        warnText);
    },
    patch(s) {
      repFill.style.width = s.shop.reputation + '%';
      repText.textContent = `${s.shop.reputation}/100`;
      nextText.textContent = '~' + seconds(s.customers.nextArrivalMs);
      warnText.hidden = s.shop.shelves.some(Boolean);
    },
  };

  const offers = {
    sig: (s) => JSON.stringify(s.customers.offers.map((o) => [o.id, o.itemId, o.price])),
    build(s) {
      const list = s.customers.offers;
      return panel('Incoming offers', list.length === 0
        ? h('p', { class: 'hint' }, 'No offers on the wire. They arrive now and then.')
        : h('ul', { class: 'list' }, list.map((o) => {
          const it = itemById(o.itemId);
          return h('li', { class: 'card', dataset: { offer: o.id } },
            h('div', { class: 'card__top' },
              h('span', { class: 'card__name r-' + it.rarity }, it.name + (o.qty > 1 ? ` ×${o.qty}` : '')),
              h('span', { class: 'card__meta' }, money(o.price))),
            h('div', { class: 'card__sub' }, `Worth about ${money(it.base)} · expires in `, h('span', { dataset: { ttl: o.id } })),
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

  const traffic = {
    sig: (s) => JSON.stringify(s.log.slice(-15)),
    build(s) {
      const items = s.log.slice(-15).reverse();
      return panel('Client traffic', items.length === 0
        ? h('p', { class: 'hint' }, 'Quiet so far. Clients will connect soon.')
        : h('ul', { class: 'feed', id: 'feed' }, items.map((e) => h('li', { class: 't-' + e.type }, e.text))));
    },
  };

  const upgrades = {
    sig: (s) => JSON.stringify(s.upgrades),
    build(s) {
      const btn = (kind, label) => {
        const info = upgradeInfo(s, kind);
        return h('button', { class: 'btn', type: 'button', dataset: { upgrade: kind, cost: info.maxed ? '' : info.cost }, onclick: () => ctx.act(buyUpgrade, { kind }) },
          h('span', {}, `${label} (${info.n}/${info.max})`), h('br'), h('span', { class: 'dim' }, info.maxed ? 'MAX' : money(info.cost)));
      };
      return panel('Upgrades', h('div', { class: 'btns' }, btn('shelf', '+1 listing slot'), btn('stash', '+10 stash')));
    },
    patch(s, el) {
      for (const b of el.querySelectorAll('[data-upgrade]')) {
        const cost = b.dataset.cost;
        b.disabled = cost === '' || s.economy.credits < Number(cost);
      }
    },
  };

  return mountRegions(ctx, root, [status, listings, offers, traffic, upgrades]);
}

export default registerDestination({ id: 'shop', render: renderShop });

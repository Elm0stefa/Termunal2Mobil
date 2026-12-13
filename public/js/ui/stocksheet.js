import { h } from './dom.js';
import { openSheet, closeSheet } from './sheet.js';
import { itemById } from '../data/items.js';
import { BALANCE } from '../data/balance.js';
import { money } from './format.js';
import { qtyOf } from '../core/inventory.js';
import { stockShelf, setPrice as setShelfPrice } from '../core/shop.js';

const clampPrice = (p) => Math.min(BALANCE.PRICE_MAX, Math.max(1, Math.round(p) || 1));

// Opens the stock / price sheet. opts: { slot, itemId? }. If the slot already holds an item, edit it (price + add more).
export function openStockSheet(ctx, { slot, itemId = null }) {
  const s0 = ctx.store.get();
  const cur = s0.shop.shelves[slot];
  const lockedItem = cur ? cur.itemId : itemId;
  const editing = !!cur;
  let id = lockedItem;
  let qty = 1, price = 1;
  const stash = () => ctx.store.get().inventory.stacks;
  const maxQty = () => (id ? qtyOf(ctx.store.get(), id) : 0);
  const minQty = () => (editing ? 0 : 1);

  const pickHost = h('div', { class: 'pick' });
  const summary = h('div', { class: 'card__sub' });
  const qtyInput = h('input', { class: 'input', type: 'text', inputmode: 'numeric', pattern: '[0-9]*', 'aria-label': 'Quantity', id: 'sheet-qty' });
  const priceInput = h('input', { class: 'input', type: 'text', inputmode: 'numeric', pattern: '[0-9]*', 'aria-label': 'Price', id: 'sheet-price' });
  const pctLabel = h('div', { class: 'hint' });
  const presets = h('div', { class: 'presets' });
  const confirmBtn = h('button', { class: 'btn btn--accent', type: 'button', id: 'sheet-confirm' }, 'Confirm');

  const base = () => (id ? itemById(id).base : 1);
  const setQty = (n) => { qty = Math.max(minQty(), Math.min(maxQty(), n)); refresh(); };
  const setPrice = (n) => { price = clampPrice(n); refresh(); };

  function buildPicker() {
    pickHost.replaceChildren();
    if (lockedItem) return;
    const st = stash();
    if (st.length === 0) { pickHost.append(h('p', { class: 'hint' }, 'Your stash is empty. Recover salvage at SZ-03 first.')); return; }
    for (const stack of st) {
      const it = itemById(stack.itemId);
      pickHost.append(h('button', { class: 'btn' + (stack.itemId === id ? ' is-selected' : ''), type: 'button', dataset: { item: stack.itemId },
        onclick: () => { id = stack.itemId; qty = 1; price = clampPrice(it.base); buildPicker(); refresh(); } },
        h('span', { class: 'r-' + it.rarity }, it.name), h('span', { class: 'dim' }, `x${stack.qty} · ${money(it.base)}`)));
    }
  }

  function buildPresets() {
    presets.replaceChildren();
    for (const m of [0.8, 1, 1.25, 1.5]) {
      const p = clampPrice(base() * m);
      presets.append(h('button', { class: 'btn', type: 'button', dataset: { mult: String(m) }, onclick: () => setPrice(p) }, h('span', {}, `×${m}`), h('span', { class: 'dim' }, money(p))));
    }
  }

  function updateConfirm() {
    confirmBtn.disabled = !id || (qty < 1 && !editing) || (editing && qty === 0 && cur.price === price);
    confirmBtn.textContent = editing && qty === 0 ? 'Set price' : 'Confirm';
  }

  function refresh() {
    const it = id ? itemById(id) : null;
    if (it) {
      summary.textContent = `${it.name} · suggested ${money(it.base)} · in stash: ${maxQty()}`;
      summary.className = 'card__sub r-' + it.rarity;
    } else summary.textContent = 'Pick an item from your stash.';
    if (document.activeElement !== qtyInput) qtyInput.value = String(qty);
    if (document.activeElement !== priceInput) priceInput.value = String(price);
    pctLabel.textContent = it ? `${Math.round((price / it.base) * 100)}% of base value` : '';
    updateConfirm();
    buildPresetsOnce();
  }
  let presetFor = null;
  function buildPresetsOnce() { if (presetFor !== id) { presetFor = id; buildPresets(); } }

  qtyInput.addEventListener('input', () => { const n = parseInt(qtyInput.value.replace(/\D/g, ''), 10); qty = Math.max(minQty(), Math.min(maxQty(), Number.isFinite(n) ? n : minQty())); updateConfirm(); });
  qtyInput.addEventListener('blur', refresh);
  priceInput.addEventListener('input', () => { const n = parseInt(priceInput.value.replace(/\D/g, ''), 10); price = clampPrice(Number.isFinite(n) ? n : 1); const it = id && itemById(id); if (it) pctLabel.textContent = `${Math.round((price / it.base) * 100)}% of base value`; updateConfirm(); });
  priceInput.addEventListener('blur', refresh);

  const confirm = () => {
    if (!id) return;
    let res;
    if (editing && qty === 0) res = ctx.act(setShelfPrice, { slot, price });
    else res = ctx.act(stockShelf, { slot, itemId: id, qty, price });
    if (res.ok) closeSheet();
  };
  confirmBtn.addEventListener('click', confirm);

  if (cur) { id = cur.itemId; qty = 0; price = cur.price; }
  else if (id) { qty = Math.min(1, maxQty()) || 1; price = clampPrice(itemById(id).base); }

  buildPicker();
  const title = editing ? `Listing ${slot + 1} · price` : `List item · slot ${slot + 1}`;
  const sheet = openSheet({
    title,
    content: [
      pickHost, summary,
      h('div', { class: 'field-label' }, editing ? 'Add more from stash' : 'Quantity'),
      h('div', { class: 'stepper' },
        h('button', { class: 'btn', type: 'button', 'aria-label': 'Less', id: 'qty-dec', onclick: () => setQty(qty - 1) }, '−'),
        qtyInput,
        h('button', { class: 'btn', type: 'button', 'aria-label': 'More', id: 'qty-inc', onclick: () => setQty(qty + 1) }, '+'),
        h('button', { class: 'btn btn--wide', type: 'button', id: 'qty-all', onclick: () => setQty(maxQty()) }, 'All')),
      h('div', { class: 'field-label' }, 'Price each'),
      h('div', { class: 'stepper' },
        h('button', { class: 'btn btn--wide', type: 'button', id: 'price-dec', onclick: () => setPrice(Math.min(price - 1, price * 0.9)) }, '−10%'),
        priceInput,
        h('button', { class: 'btn btn--wide', type: 'button', id: 'price-inc', onclick: () => setPrice(Math.max(price + 1, price * 1.1)) }, '+10%')),
      pctLabel, presets,
      h('div', { class: 'sheet__foot' },
        h('button', { class: 'btn', type: 'button', id: 'sheet-cancel', onclick: () => closeSheet() }, 'Cancel'),
        confirmBtn),
    ],
  });
  refresh();
  return sheet;
}

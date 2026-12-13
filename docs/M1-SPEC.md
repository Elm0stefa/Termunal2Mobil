# M1 — The Shop Comes Alive (spec)

Goal: the first playable loop. **Scavenge → stash → stock shelves at a price → customers buy → credits → upgrades.** Plus walk-in sellers (the player buys). Out of scope: manufacturing, crafting, research, multiplayer, extra locations.

All rules from CLAUDE.md apply (framework-free, core DOM-free, relative paths, mobile-first, clock pauses when hidden, no offline progression).

## 1. Architecture

```
public/js/data/items.js        ITEMS: [{id, name, category, rarity, base, desc}]
public/js/data/customers.js    ARCHETYPES: [{id, name, weight, tolerance, affinity:{category:mult}, rarityAffinity:{rarity:mult}}]
public/js/data/scavenge.js     RUNS: [{id, name, desc, durationMs, fee, rolls:[min,max], table:[{rarity, weight}]}]
public/js/data/balance.js      tunables (arrival timing, rep, offers, upgrades, capacities, scrap rate)
public/js/core/rng.js          mulberry32; createRng(seedState) -> {next():float[0,1), int(a,b), pick(arr), weighted(arr, w=>…), state()}
public/js/core/inventory.js    pure helpers/actions on state: used(state), free(state), addItem, removeItem, scrapItem
public/js/core/shop.js         actions: stockShelf, setPrice, unstock, buyUpgrade, acceptOffer, declineOffer, upgradeCost
public/js/core/scavenge.js     actions: startRun; system: stepScavenge
public/js/core/customers.js    system: stepCustomers (arrivals, buy decisions, offers expiry)
public/js/core/log.js          pushLog(state, type, text) — keeps last 40 entries
public/js/core/sim.js          simulate(state, dtMs, {rng}) — calls systems in order; the clock's onTick calls this inside store.update
```
- Actions signature: `action(state, args, {rng}) -> {ok:true, ...} | {ok:false, error:'human readable'}`; they mutate `state` only on success. UI calls them via `ctx.act(fn, args)` (defined in main.js) which wraps `store.update`, shows a toast on error and returns the result.
- RNG state lives in `state.rng.s` (uint32) so runs are deterministic and survive save/load. `createRng` reads and writes it back.
- Item lookup: `itemById(id)` exported from data/items.js.

## 2. State — SAVE_SCHEMA 2

```
meta, time                          (unchanged)
economy:   { credits, lifetimeEarned, lifetimeSpent }
inventory: { capacity: 20, stacks: [{ itemId, qty }] }          // replaces v1 items:[]
shop:      { reputation: 10, shelves: [null|{ itemId, qty, price }] }   // length = slot count (start 3)
scavenge:  { active: null|{ runId, elapsedMs, durationMs } }
customers: { nextArrivalMs, offers: [{ id, itemId, qty, price, expiresMs }] , nextOfferId }
upgrades:  { shelf: 0, stash: 0 }
stats:     { itemsSold, customersServed, customersLost, itemsScavenged, runsCompleted, offersAccepted }
rng:       { s }
log:       [{ t: playTimeMs, type: 'sale'|'lost'|'scavenge'|'offer'|'upgrade'|'info', text }]
```
Migration `1 -> 2` (in main.js migrations map; also unit-tested): keep meta/time/credits; v1 `inventory.items` (always empty) -> `stacks: []`; fill every new field with initial values; seed rng from `Date.parse(meta.createdAt)`. `createInitialState` produces the v2 shape directly. Shelved items do NOT count against stash capacity; stash capacity counts total units (sum of qty).

## 3. Content (original)

Items (≈15), categories `junk | component | gadget | data`, rarity `common | uncommon | rare`. Example set (tune names/values freely, keep original):
Bent Rebar Hook (junk, c, 4) · Cracked Datachip (data, c, 12) · Burnt Capacitor Strip (component, c, 8) · Neon Tube Fragment (junk, c, 6) · Copper Coil Bundle (component, c, 15) · Battery Cell (component, c, 18) · Old Comm Handset (gadget, u, 40) · Servo Motor (component, u, 45) · Salvaged Optic Lens (component, u, 55) · Rusty Drone Rotor (gadget, u, 35) · Memory Bead Strand (data, u, 60) · Pirate Radio Board (gadget, u, 70) · Chrome Wrist Rig (gadget, r, 140) · Encrypted Shard (data, r, 180) · Holo Projector Core (gadget, r, 220).

Scavenge runs (intensity tiers in the same district — NOT new locations):
- Quick Sweep — 8 s, free, 1–2 rolls, mostly common.
- Deep Sweep — 20 s, ¤20 fee, 2–3 rolls, common/uncommon.
- Risky Dive — 45 s, ¤60 fee, 2–4 rolls, uncommon with a rare chance.
One run at a time. Fee paid at start. Runs progress only on game ticks (so they pause with the clock). On completion: loot is added up to free stash space; overflow is discarded and reported. `startRun` refuses if a run is active, credits < fee, or stash is full.

Customer archetypes (weights sum to 1): Bargain Hunter (tolerance 0.9), Tinkerer (1.15, components ×1.25), Collector (1.3, rare ×1.4, junk ×0.6), Data Broker (1.2, data ×1.4), Drifter (1.05). Plus walk-in **Seller** chance per arrival.

## 4. Rules

- **Arrivals:** interval = `ARRIVAL_BASE_MS * (1.3 - rep/125)` × jitter U(0.7,1.3), min 3000 ms (base 10000). `nextArrivalMs` counts down by dt.
- **Seller visit:** with p=0.15 (if `offers.length < 2`) the visitor is a Seller instead: offer one random item (weighted toward common/uncommon), qty 1, price = round(base × U(0.5,0.8)), expires after 25 s of play time. Accept: needs credits and 1 free stash unit; pays credits, adds item, `lifetimeSpent`, stats. Expired offers disappear with a log line.
- **Buyer visit:** if all shelves empty -> customersLost++, log "left — empty shelves", no rep change. Otherwise for each stocked shelf compute `willing = base × tolerance × catAffinity × rarityAffinity × U(0.85,1.15)`; candidates = shelves with `price <= willing`; pick the candidate with the best `willing - price` surplus (ties random). Buy qty 1: credits += price, shelf qty -1 (slot -> null at 0), lifetimeEarned, itemsSold, customersServed, rep +1 (max 100), log "<Archetype> bought <Item> for ¤p". No candidate -> customersLost++, rep −1 (min 0), log "<Archetype> left — prices too high".
- **Stocking:** `stockShelf(state,{slot, itemId, qty, price})` moves qty from stash to an empty slot (or same item already in that slot: adds qty, updates price). Price integer ≥1, ≤ 99999. `setPrice(state,{slot, price})`. `unstock(state,{slot})` returns qty to stash only if space for all of it, else error.
- **Scrap:** `scrapItem(state,{itemId, qty})` sells from stash for `floor(base × 0.4)` each (no customer needed) — guarantees no soft-lock.
- **Upgrades:** shelf slot: cost `250 × 2^n`, max 5 purchases (3 → 8 slots). Stash: +10 capacity, cost `200 × 2^n`, max 5. Log + stats.
- Starting credits stay 500.

## 5. UI (mobile-first, existing terminal look)

Tabs become: **Shop · Stash · Scavenge · Stats · Settings** (ids `shop`, `inventory`, `scavenge`, `stats`, `settings`; drop `market`; unknown hashes already fall back to shop).
- **Shop:** reputation meter + next-customer hint; Shelves panel (each slot: item, rarity colour, qty, price vs base as % e.g. "¤18 · 120%", buttons Price / Unstock; empty slot → "+ Stock" opens the stock sheet); Walk-in offers panel (item, price, value hint, countdown, Accept/Decline); Activity feed (latest ~15 log entries, newest first); Upgrades panel (two buttons with cost, disabled when unaffordable/maxed).
- **Stash:** capacity meter `used/capacity`; list of stacks (name, rarity colour, category, qty, base value); per stack actions Stock and Scrap (¤x each, with qty choice 1/all). Empty state hint pointing to Scavenge.
- **Scavenge:** three run cards (duration, fee, expected loot hint); active run shows a progress bar + remaining seconds and disables starting; completion toast "+N items" (+ overflow warning).
- **Stock / price sheet:** bottom sheet (`ui/sheet.js`, dismiss by backdrop tap or Cancel). Pick item (when opened from an empty slot) → quantity stepper (−, +, All) → price stepper: −10% / +10% buttons, presets ×0.8 ×1.0 ×1.25 ×1.5 of base, and a numeric input (`inputmode="numeric"`). Shows suggested ¤base. Confirm button ≥44px.
- HUD credits briefly pulse on change (CSS class).
- **Rendering rule (important):** the store emits `state:changed` every tick (10/s). Views must NOT rebuild the DOM every tick (it would eat taps and reset inputs). Each view computes a cheap structural signature (e.g. JSON of the slice it lists) and rebuilds only when it changes; volatile values (progress bars, countdowns, credits) are patched in place. The sheet must stay usable while the game runs.
- Touch targets ≥44px, no hover-only affordances, fits 360px wide without horizontal scroll; desktop sidebar unchanged.

## 6. Versioning / offline
`GAME_VERSION` and sw.js `VERSION` → `0.2.0`. Add every new file to the SW `SHELL` list. Add a test that every `.js`/`.css` file under `public/` is listed in `SHELL` (guards offline support).

## 7. Tests (node:test)
rng determinism; inventory add/remove/capacity/overflow; scrap; stock/unstock/setPrice validation; buyer decision (cheap price sells, absurd price loses + rep drop, empty shelves no rep change) using a seeded rng; arrivals timing scales with rep; seller offer accept/decline/expiry/insufficient funds/no space; scavenge start validation, progress only via simulate, completion loot + overflow; upgrades cost/max; migration v1→v2 (a real v1 envelope string imports and loads); full save round-trip of a mid-game v2 state; SHELL coverage. Keep all M0 tests passing (update where the shape changed).

## 8. Balance check
`scripts/balance.mjs`: headless sim of 10 minutes play with a simple bot (always runs the best affordable scavenge, stocks free slots at 1.1× base, accepts profitable offers, buys upgrades when affordable). Print credits/rep/sales at 2, 5, 10 min. Targets: first upgrade affordable by ~3–5 min; credits trend upward; rep rises; no soft-lock.

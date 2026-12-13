# Mod0006 — DATUM Foundation (spec)

Version 0.6.0 · save schema 6 · branch `claude/keen-gauss-2xn8jw`. Core only (DOM-free). No new UI, no economy/rewards/governance/hacking/guilds/enhancements, and no invented lore: DATUM only records what the existing gameplay actually does.

## 1. What DATUM is
DATUM is the megastructure's persistent record. It has four parts:
- **Machine histories:** what happened at or through each machine (terminal, facility, access point, network location).
- **Contribution records:** who did it, per actor.
- **Historical events:** an append-only event ledger.
- **Infrastructure modifications:** recorded changes to infrastructure properties, with a current-value register.

### Sync-ready design (future multiplayer / shared world)
| Part | Data structure | Merge rule |
|---|---|---|
| Events | Immutable records with globally unique ids `<origin>:<seq>` | Union by id (grow-only set) |
| Ordering | Lamport clock `lc` | Total order `(lc, origin, seq)` |
| Machine histories, contributions | Per-origin counters (G-Counter CRDT) | Per-origin `max` |
| Infrastructure register | Last-writer-wins on `(lc, origin)` | Larger `(lc, origin)` wins |

Counters and the register survive event pruning, so a history stays accurate after old events are dropped.

## 2. Files
- `public/js/data/datum.js`: the catalogue (data-driven), with no lore.
  - `DATUM_MAX_EVENTS = 500`.
  - `SUBJECT_KINDS = { terminal, facility, access, location, actor }`.
  - `EVENT_KINDS`: `{ [kind]: { label, contributes: boolean, infra?: true } }` for the kinds in §4, plus `'datum.genesis'`.
  - `subjectRef(kind, id)` returns `` `${kind}:${id}` ``; `parseRef(ref)` returns `{kind, id}`.
- `public/js/core/datum.js` (DOM-free, pure, no rng consumption, no Date.now). Exports:
  - `createDatum({ actor, origin })` returns `{ v:1, actor, origin, lc:0, seq:0, events:[], machines:{}, contributions:{}, infra:{} }`.
  - `deriveActorId(state)`: deterministic, e.g. `'P-' + base36(fnv1a(meta.createdAt + '|' + rngSeedAtCreation-or-createdAt))`. It must NOT consume `state.rng`. `origin` = actor for now.
  - `record(state, { kind, subject, data = {}, actor = datum.actor })` appends one event and returns it, or null for an unknown kind.
    - Steps: increment `lc` and `seq`; event = `{ id: origin+':'+seq, lc, origin, seq, t: state.time.playTimeMs, kind, actor, subject, data }`; push it; prune events to `DATUM_MAX_EVENTS` (drop the oldest).
    - Bump `machines[subject].n[origin]`, and set `first`/`last` (`t` + `lc`, min/max).
    - Bump `byKind[kind][origin]` in the machine history.
    - If `EVENT_KINDS[kind].contributes`, bump `contributions[actor].n[origin]` and `byKind`.
    - `data` must be plain JSON (shallow-copied).
  - `recordModification(state, { subject, field, from, to, cause, actor })` records kind `'infra.modify'` with `data {field, from, to, cause}` and updates `infra[subject][field] = { value: to, lc, origin }` (LWW).
  - Read API, all derived and none mutating:
    - `machineHistory(state, ref)` returns `{ ref, count, byKind:{kind:count}, first, last, events: [...] }`, where `events` are the retained events for `ref` in order.
    - `contributionsOf(state, actor = datum.actor)` returns `{ actor, count, byKind }`.
    - `eventsWhere(state, { kind?, subject?, actor?, sinceLc? })`.
    - `infraValue(state, ref, field, fallback)`.
    - Counts sum over origins.
  - `mergeDatum(local, remote)` returns a NEW datum (inputs untouched):
    - events: union by id, sorted by `(lc, origin, seq)`, then pruned;
    - counters: per-origin max;
    - infra: LWW by `(lc, origin)`;
    - `lc = max`; `seq`, `actor` and `origin` stay local.
    - It must be idempotent, commutative and associative for counters, events and infra. Test this.
  - `exportDatum(state)` returns a compact JSON-safe snapshot (`v`, origin, `lc`, events, machines, contributions, infra) for future sync.
- `public/js/core/state.js`: `createInitialState` adds `datum` and records one `'datum.genesis'` event (subject `actor:<id>`, no data).
- `public/js/core/migrations.js`: `v5ToV6(old)` adds `datum` if missing (derived actor id) plus a genesis event with `t = old.time.playTimeMs`. Everything else is untouched.
- `public/js/config.js`: `SAVE_SCHEMA = 6`, `GAME_VERSION = '0.6.0'`. `public/sw.js`: `VERSION '0.6.0'`, and add the new files to `SHELL`.

## 3. Robustness
- Every hook is a no-op if `state.datum` is missing or damaged. `record` guards and never throws into gameplay.
- `ensureDatum(state)` repairs the shape (missing maps or arrays, a non-numeric `lc`/`seq`) and is called on load. Wherever `save.load` / `main.js` already normalises state, call it there; otherwise run it from migrations' final step. Keep the existing save conventions (`pre-v6` backup is automatic).
- Gameplay results (credits, rng stream, balance) must be byte-identical with or without DATUM. `node scripts/balance.mjs` must give the same numbers before and after.

## 4. Hooks (existing actions only; minimal, one line each)
| kind | where | subject | data | contributes |
|---|---|---|---|---|
| `uplink.link` | `core/uplink.js#connect` on success (not `already`) | `terminal:<tid>` | `{channel, location}` | yes |
| `uplink.cut` | `disconnect` and `enforceRange` (cause `'manual'` / `'range'`) | `terminal:<tid>` | `{channel, cause}` | yes for manual, no for range (use `actor` = player either way) |
| `access.enter` / `access.exit` | `movement.enterSpine` / `exitSpine` | `access:<accessId>` | `{spine}` | yes |
| `scavenge.dispatch` | `scavenge.startRun` | `location:scavenge_zone` | `{run, via: linked terminal id or null}` | yes |
| `scavenge.return` | `stepScavenge` on completion | `location:scavenge_zone` | `{run, items: count}` | yes |
| `shop.sale` | `customers.buyerVisit` on a sale | `location:shop_network` | `{itemId, price}` | yes |
| `shop.purchase` | `shop.acceptOffer` | `location:shop_network` | `{itemId, qty, price}` | yes |
| `infra.modify` | `shop.buyUpgrade`: shelf → subject `facility:sh_01`, field `slots`; stash → `facility:st_01`, field `capacity`; `cause:'upgrade'` | — | `{field, from, to, cause}` | yes |

Do not hook per-tick systems beyond these. Do not add new gameplay.

## 5. Tests (`tests/datum.test.js`, plus updates)
- `record` order, ids, `lc`/`seq`, pruning at the cap keeps counters, unknown kind ignored, damaged datum is a no-op.
- `machineHistory`, `contributionsOf`, `eventsWhere`, and `infraValue` LWW.
- `mergeDatum`:
  - idempotent (`merge(a,a)` equals `a`), commutative, associative on random event sets from two or three origins;
  - no duplicates; counters per-origin max; LWW tie-break by origin; inputs not mutated.
- Hooks fire with the right subject/data for each §4 row, and do not change gameplay. Compare a simulated session's economy and rng state with DATUM enabled against a deep clone where `datum` is deleted: identical.
- Migration 5→6 on a REAL 0.5.0 save fixture (`tests/fixtures/save-v5-mod5.json`, recorded from production or `origin/main`): progress preserved, `datum` added, genesis present, `pre-v6` backup. The full chain from the v2/v3/v4 fixtures to 6 also works.
- State shape: schema 6. Existing tests are updated for 0.6.0 / schema 6 / `pre-v6`.

## 6. Out of scope
UI for DATUM (beyond nothing), economy or rewards for contributions, governance, hacking or forensics, guilds, body enhancements, network sync transport, and any historical lore or pre-seeded infrastructure content.

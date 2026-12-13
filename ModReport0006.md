# ModReport0006 — DATUM Foundation

**Version:** 0.6.0 · **Save schema:** 6 · **Branch:** `claude/keen-gauss-2xn8jw` → merged into `main` (automatic merge after verification, as instructed).

## Implementation
DATUM is the megastructure's persistent record. It is a core-only, DOM-free foundation with no UI.

| Part | What it is |
|---|---|
| Historical events | An append-only ledger of immutable events |
| Machine histories | Per-subject counts by event kind, with first/last stamps, for terminals, facilities, access points and network locations. Retained events can be read per machine. |
| Player contribution records | Per-actor counts by kind |
| Infrastructure modifications | `infra.modify` events plus a current-value register per subject and field |

**What gets recorded:** only real gameplay actions, each hooked with one line in the success path of an existing action. No lore or pre-seeded content was added.

| Event | Source | Subject |
|---|---|---|
| `uplink.link` | `uplink.connect` | `terminal:<id>` |
| `uplink.cut` | manual disconnect, or walking out of range (`cause: 'range'`; recorded, but not counted as a contribution) | `terminal:<id>` |
| `access.enter` / `access.exit` | entering and leaving a Spine | `access:<id>` |
| `scavenge.dispatch` / `scavenge.return` | start and completion of a run | `location:scavenge_zone`, with the terminal used |
| `shop.sale` / `shop.purchase` | a client buys a listing; an incoming offer is accepted | `location:shop_network` |
| `infra.modify` | shelf upgrade (`facility:sh_01.slots`), stash upgrade (`facility:st_01.capacity`) | as listed |
| `datum.genesis` | new game, or the migration | `actor:<id>` |

## Architecture
See D28 in `docs/DECISIONS.md` and the full spec in `docs/MOD0006-SPEC.md`.
- **Files:**
  - `public/js/data/datum.js`: the catalogue (`EVENT_KINDS`, `SUBJECT_KINDS`, `DATUM_MAX_EVENTS = 500`, `subjectRef`/`parseRef`).
  - `public/js/core/datum.js`:
    - writing: `record`, `recordModification`;
    - reading: `machineHistory`, `contributionsOf`, `eventsWhere`, `infraValue`;
    - sync: `mergeDatum`, `exportDatum`;
    - repair: `ensureDatum`, `deriveActorId`.
  - Extending it means adding an event kind to the catalogue and one `record()` call.
- **Ready for multiplayer sync:**
  - Event ids are `<origin>:<seq>`, unique without coordination.
  - A Lamport clock `lc` gives a total order `(lc, origin, seq)`.
  - Machine histories and contributions are per-origin counters (G-Counter CRDT), so they stay exact after old events are pruned and merge with a per-origin max.
  - The infrastructure register is last-writer-wins on `(lc, origin)`.
  - `mergeDatum` unions events by id. It is tested as idempotent, commutative and associative across three generated replicas, including above the event cap. `exportDatum` produces the snapshot a future sync transport would send.
- **Safety:**
  - `record` never throws, and every hook is a no-op if `datum` is missing or damaged. `ensureDatum` repairs the shape on load.
  - DATUM never consumes the game RNG.
  - Gameplay is byte-identical: `node scripts/balance.mjs` output is unchanged, and a 3000-tick session produces identical state with DATUM present or removed.

## Migrations
- **Schema 5 → 6 (`v5ToV6`):** adds `datum` with a deterministic actor id (from `meta.createdAt`) and one `datum.genesis` event at the save's current play time. Everything else is untouched.
- The raw old save is kept at `t2m.save.pre-v6`.
- The chain from the committed real-save fixtures of v2, v3, v4 and v5 (new: `tests/fixtures/save-v5-mod5.json`, recorded from 0.5.0) all reaches schema 6.

## Tests (run by the lead on the final code)
- `npm test`: **122 / 122 pass**. The 20 new tests in `tests/datum.test.js` cover the ledger, pruning, the read API, the merge properties, every hook, gameplay identity and the migrations.
- `npm run shots`: **exit 0, 309 ok checks, 0 console errors.** All M1.1, Mod0004 and Mod0005 flows pass unchanged.
- `node scripts/balance.mjs`: output identical before and after.
- **Real same-origin upgrade 0.5.0 → 0.6.0** (production `main` served first, then this build at the same address): **15 / 15 ok**.
  - Only the 0.6.0 cache remains.
  - Progress and the player location are preserved.
  - DATUM is added with its genesis event, the save is rewritten as schema 6, and the `pre-v6` backup is kept.
  - A link through NT-0417 lands in Kestrel's machine history and the player's contributions.
  - The DATUM history survives an offline reload, the RADIO shop works offline, and there are no console errors.

## Deployment
Fast-forwarded into `main`. Production: https://terminal2mobil.aouraghmostefa90.workers.dev. The deploy status (0.6.0 served or not) is given in the hand-off message. No production configuration was changed.

## Remaining limitations
- **No sync transport:** network sync, identity issuance and conflict resolution between players are not built. `mergeDatum` and `exportDatum` are the foundation for them.
- **Actor id:** it is derived from the save's creation time. That is unique enough for a single player, but a future shared world should have a server-issued id. The id field is already separate from `origin` to allow that.
- **No absolute time:** events carry play time (`t`) and Lamport order, but no wall-clock time. Adding a wall clock is an injected-clock change for when sync is designed.
- **Event cap:** only the last 500 raw events are kept. Older detail survives only as counts and first/last stamps.
- **No DATUM UI:** it isn't visible in the game yet (out of scope). It is included in the SYS save export.
- **Infrastructure register:** it records upgrades but does not drive gameplay. Shelves and stash capacity still come from their existing state.

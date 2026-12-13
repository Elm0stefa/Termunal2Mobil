# Decision log

1. **D1 — Framework-free PWA.** HTML/CSS/vanilla ES modules, no build step or runtime deps. Keeps the project simple, fast, and deployable as static files.
2. **D2 — Cloudflare Pages via Git integration, private repo.** Output dir `public`, no build command. Push to deploy.
3. **D3 — No offline progression; clock pauses.** The fixed-step clock pauses when the page is hidden/closed and never catches up. Frame deltas are capped. Fair, simple, and exploit-free.
4. **D4 — Versioned saves + manual export/import.** Save envelope `{format, schema, gameVersion, savedAt, state}` with step-wise migrations; newer schemas are rejected; corrupt data is preserved under `.corrupt`; imports keep a single `.backup`. Manual export/import protects against browser storage loss.
5. **D5 — Network-first service worker.** Online users always get the latest deploy; the cache is only an offline fallback. Old caches are deleted on activate.
6. **D6 — Core is DOM-free.** `js/core/*` takes injected storage/time/scheduler so it is unit-tested under `node --test`.

## D7 — `main` is the permanent production branch
Cloudflare Pages deploys production from `main`. Claude works on a session branch, verifies changes, then merges into `main` and confirms the deploy. The user does not manage GitHub manually.

## D8 — Cloudflare Workers static assets instead of Pages
Cloudflare's dashboard now steers new Git-connected projects to Workers. A static-assets-only Worker serves `public/` exactly like Pages (same `_headers`, free tier, auto-deploy on push to `main`). Config lives in `wrangler.toml` (`[assets] directory`). Supersedes the Pages specifics of D2.

## D9 — Seeded RNG stored in game state
All randomness uses mulberry32 whose single uint32 state lives in `state.rng.s`. Simulations are deterministic and reproducible (tests, balance script), and a save/load or export/import continues the exact same sequence.

## D10 — Actions vs systems split
Player-driven rules are actions `(state,args,{rng}) -> {ok,...}|{ok:false,error}` that mutate only on success; time-driven rules are systems stepped by `simulate(state, dt)`. The UI calls actions through `ctx.act`, which wraps `store.update` and toasts errors. Core stays DOM-free and testable.

## D11 — Signature-based view rendering
The store emits `state:changed` ten times a second. Views are split into regions; each rebuilds its DOM only when a cheap signature of its slice changes, and volatile values (progress bars, countdowns, credits, button enabled state) are patched in place. This keeps taps and focused inputs working while the clock runs. The stock sheet lives outside the views and holds its own local state.

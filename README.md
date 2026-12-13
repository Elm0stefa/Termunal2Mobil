# Terminal 2 Mobil

A mobile-first management game with a dark cyberpunk terminal look. Framework-free PWA (HTML/CSS/vanilla JS), no build step. Current state: M1 playable loop. Scavenge salvage, stock shelves at your own prices, customers buy, buy walk-in offers, upgrade the shop.

```
npm run serve   # http://localhost:8080 (serves public/)
npm test        # unit tests (node:test)
npm run shots   # Playwright screenshots + smoke test
npm run icons   # regenerate PNG icons
node scripts/balance.mjs  # headless 10-minute economy simulation
```

Deploy: Cloudflare Pages, output directory `public`, no build command. See `CLAUDE.md`, `docs/DECISIONS.md`, `docs/TESTING.md`.

## Play
Live build (deployed from `main` by Cloudflare Workers): https://terminal2mobil.aouraghmostefa90.workers.dev

# Terminal 2 Mobil

A mobile-first management game with a dark cyberpunk terminal look. Framework-free PWA (HTML/CSS/vanilla JS), no build step. Current state: M1.1. A phosphor terminal (T2M-OS) with a megastructure map. Open an Uplink to a location from RADIO (or the MAP) to operate it: dispatch crews at the Scavenge Zone (SZ-03), list items and trade at the Shop Network (SN-01).

```
npm run serve   # http://localhost:8080 (serves public/)
npm test        # unit tests (node:test)
npm run shots   # Playwright screenshots + smoke test
npm run icons   # regenerate PNG icons
node scripts/balance.mjs  # headless 10-minute economy simulation
```

Deploy: Cloudflare Pages, output directory `public`, no build command. See `CLAUDE.md`, `docs/DECISIONS.md`, `docs/TESTING.md`.

## Navigation
Bottom tabs (left rail on desktop): **STAT** dashboard, **INV** stash, **DATA** item codex + locations, **MAP** pan/zoom megastructure map, **RADIO** network directory and connected destination. **SYS** (status bar) holds save export/import/reset, CRT effects toggle and update check. Old `#/shop`, `#/scavenge`, etc. links still work.

## Play
Live build (deployed from `main` by Cloudflare Workers): https://terminal2mobil.aouraghmostefa90.workers.dev

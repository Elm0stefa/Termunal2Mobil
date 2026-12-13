# Terminal 2 Mobil

A mobile-first management game with a dark cyberpunk terminal look. Framework-free PWA (HTML/CSS/vanilla JS), no build step. Current state: Mod0004 (v0.4.0, pending review) on top of M1.1. A phosphor terminal (T2M-OS) with a megastructure map. Open an Uplink to a location from RADIO (or the MAP) to operate it: dispatch crews at the Scavenge Zone (SZ-03), list items and trade at the Shop Network (SN-01).

```
npm run serve   # http://localhost:8080 (serves public/)
npm test        # unit tests (node:test)
npm run shots   # Playwright screenshots + smoke test
npm run icons   # regenerate PNG icons
node scripts/balance.mjs  # headless 10-minute economy simulation
```

Deploy: Cloudflare Pages, output directory `public`, no build command. See `CLAUDE.md`, `docs/DECISIONS.md`, `docs/TESTING.md`.

## Navigation
**Landscape-first:** phones are meant to be held sideways. In landscape the tabs sit in a left rail under a compact status bar; touch phones in portrait show a ROTATE DEVICE screen. Desktop uses the same rail/sidebar layout.

Tabs: **STAT** dashboard, **INV** stash, **DATA** item codex + locations, **MAP** pan/zoom megastructure map (tap a sector, corridor or access marker; ENTER a Spine such as MS-1 Market Spine to walk its interior, use its facilities, and EXIT via a gate; `#/map/market_spine` opens the interior), **RADIO** network directory and connected destination. **SYS** (status bar) holds save export/import/reset, CRT effects toggle and update check. Old `#/shop`, `#/scavenge`, etc. links still work.

## Play
Live build (deployed from `main` by Cloudflare Workers): https://terminal2mobil.aouraghmostefa90.workers.dev

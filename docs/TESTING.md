# Phone test checklist (M1.1, v0.3.0)

Open the deployed URL in Chrome on Android. Close and reopen the app once (or SYS -> Check for update) to get 0.3.0. Your 0.2.0 save upgrades automatically (a raw copy is kept as `t2m.save.pre-v3`).

## Navigation
1. Bottom tabs read STAT, INV, DATA, MAP, RADIO; the status bar shows T2M-OS, LINK, credits, RUN and SYS. Everything fits 360-412px wide, no sideways scroll, tabs and SYS are easy to tap.
2. Tap SYS: the system menu opens; BACK returns. Old links such as `/#/shop` land on RADIO.
3. Desktop (>= 900px): left rail replaces the tab bar; MAP uses the whole area.

## Map
4. MAP: drag pans, two-finger pinch zooms, double-tap zooms in, + / - / RECENTER buttons work, the page itself never scrolls or bounces.
5. Tap SN-01 / SZ-03: info card shows; tap PW-12: ESTABLISH UPLINK is disabled with a reason; unknown signals show as `?`. Tap empty space or the X to deselect.

## Uplink
6. Select SN-01 on the map, ESTABLISH UPLINK: RADIO opens, handshake lines play (~1 s), LINK: SN-01 shows in the status bar. Tap during the handshake (or SKIP) to finish instantly.
7. RADIO with no link lists networks with CONNECT buttons (PW-12 disabled: NO ROUTE). DISCONNECT returns to the directory; SWITCH lets you connect to another network.
8. Close and reopen the app: the link is still established.

## Scavenge Zone (SZ-03)
9. Connect to SZ-03, dispatch Quick Sweep (free). Progress bar and telemetry run; dispatch buttons disable. Leaving RADIO does not stop the run. A toast says `Recovered +N -> INV` and items appear in INV and in DATA.

## Shop Network (SN-01)
10. In INV, with no SN-01 link, items show a hint instead of a List item button; Scrap still works. Connect to SN-01: List item opens the sheet (quantity, price, presets); the listing appears under Listings with its price and % of base.
11. Clients arrive about every 10 s; Client traffic shows `CLIENT <name> bought ... / dropped`. Credits rise on sales. Listings stay active even while you are linked elsewhere.
12. Incoming offers: Accept buys into INV (needs credits and space), Decline removes, they expire after ~25 s. RADIO shows a small dot while offers are pending.
13. Upgrades: +1 listing slot and +10 stash buy and disable at max / when unaffordable.

## DATA and STAT
14. DATA: KNOWN n/15, category chips filter, undiscovered items read UNKNOWN SIGNATURE, found items show first seen and total found; LOCATIONS lists SZ-03, SN-01, PW-12.
15. STAT: credits, reputation, financials, progression (slots, stash, upgrades), operations (run, listings, offers, link), counters.

## SYS
16. Export save downloads a file; Copy to clipboard; Import from file / pasted text restores state; garbage shows an error; Reset (tap twice) restores defaults.
17. CRT effects toggle removes scanlines/vignette/glow and stays off after reload.

## Retained from M0 / M1
18. Switch to another app for ~10 s and return: play time did not jump; status bar showed HALT while away; runs and clients paused.
19. Close and fully reopen: credits, stash, listings, upgrades, uplink, codex persisted.
20. Airplane mode: the app still opens and plays.
21. Save carried over from 0.2.0: credits, stash, listings and upgrades match what you had; DATA already lists the items you held.

## Report back
Device + Android/Chrome version, failing step numbers, screenshots if possible, and whether the handshake / map gestures feel right.

## Where to test
https://terminal2mobil.aouraghmostefa90.workers.dev (production build from `main`).

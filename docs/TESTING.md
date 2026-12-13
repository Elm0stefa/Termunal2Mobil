# Phone test checklist (Mod0004, v0.4.0)

Open the deployed URL in Chrome on Android. Close and reopen the app once (or SYS -> Check for update) to get 0.4.0. Your 0.3.0 save upgrades automatically (a raw copy is kept as `t2m.save.pre-v4`); you start at MS1-GW.

## Mod0004: landscape and Spine access (do these first, phone held sideways)
A. Hold the phone in portrait: a full-screen ROTATE DEVICE screen covers everything. Turn it sideways: the game appears. (If installed from the home screen, the app should open in landscape.)
B. Landscape: tabs are in a left rail, the status bar is thin, SYS is easy to tap. STAT, INV, DATA, RADIO (directory, handshake, SZ-03, SN-01) and SYS show two columns, nothing scrolls sideways, every button is comfortable to tap. Open the list-item sheet: it fits the short screen and scrolls.
C. MAP: tap the Market Spine: the whole shape highlights with a MS-1 label chip. Tap a corridor line: it highlights with a CD-xx chip. Tap empty space: selection clears. The YOU marker shows at MS1-GW.
D. Tap an access marker (MS1-GE): a small card shows MS1-GE -> MS-1, ENTER / CANCEL. ENTER zooms into the Spine and fades to the interior.
E. Interior: pan and zoom with fingers; halls, bays, gates (MS1-xx) and facility shapes (SH square, ST hexagon, RC circle, SM diamond, SC triangle) are visible. Tap SH-01: card with MOVE HERE; after moving the YOU marker is there. UPLINK SN-01 opens RADIO and connects.
F. RC-01: SCRAP ALL JUNK scraps only junk (disabled when none). ST-01: stash level + OPEN INV. SM-01: OFFLINE. SC-01: run status + UPLINK SZ-03.
G. Tap a gate: EXIT VIA ... returns to the megastructure with YOU at that access point. The back button (MEGASTRUCTURE) changes the view only: you stay inside.
H. Close and reopen: your position (and the interior if you were inside) is restored. Airplane mode: the interior still opens.

## Retained checks (adapt to the landscape layout; the bottom tab bar is now the left rail)

## Navigation
1. Tabs (left rail) read STAT, INV, DATA, MAP, RADIO; the status bar shows T2M-OS, LINK, credits, RUN and SYS. Everything fits 800x360 to 915x412 landscape, no sideways scroll, tabs and SYS are easy to tap.
2. Tap SYS: the system menu opens; BACK returns. Old links such as `/#/shop` land on RADIO.
3. Desktop (tall windows >= 900px): sidebar; MAP uses the whole area; no rotate screen.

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
21. Save carried over from 0.3.0 (or 0.2.0): credits, stash, listings, upgrades and uplink match what you had; DATA already lists the items you held.

## Report back
Device + Android/Chrome version, failing step numbers, screenshots if possible, and whether the handshake / map gestures feel right.

## Where to test
https://terminal2mobil.aouraghmostefa90.workers.dev (production build from `main`).

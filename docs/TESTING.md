# Phone test checklist

Open the deployed URL in Chrome on Android, then:

1. Page loads; header shows TERMINAL 2 MOBIL, credits 500, RUNNING.
2. Install: Chrome menu -> Add to Home screen / Install app.
3. Launch from the home screen icon; it opens full screen (no browser bar).
4. Tap each tab (Shop, Inventory, Market, Stats, Settings); layout fits, tab bar visible, no sideways scroll.
5. Stats: play time counts up each second.
6. Switch to another app for ~10 s, return: play time did NOT jump (header briefly PAUSED while away).
7. Close the app fully and reopen: credits/play time/created date persisted.
8. Settings -> Export save: a `t2m-save-YYYYMMDD-HHMM.json` file downloads. Also try Copy to clipboard.
9. Settings -> Reset save (tap twice). State returns to defaults.
10. Settings -> Import from file, pick the exported file, confirm: state restored.
11. Paste import: paste the copied JSON into the box, Import pasted text. Also try garbage text: a readable error appears.
12. Airplane mode: close and reopen the app; it still opens.
13. Rotate / open on desktop (>= 900px wide): sidebar replaces the bottom tab bar.
14. Settings -> Check for update works without errors.

## Report back
Device + Android/Chrome version, which step numbers failed, what you saw (screenshot if possible), and whether the issue is repeatable.

## Where to test
Open https://terminal2mobil.aouraghmostefa90.workers.dev in Chrome on Android (production build from `main`).

# Phone test checklist (M1, v0.2.0)

Open the deployed URL in Chrome on Android. If you had the old version installed, close and reopen the app once (or Settings -> Check for update). Your old M0 save upgrades automatically.

## Basics (from M0)
1. Page loads; header shows TERMINAL 2 MOBIL, credits, RUNNING. Install via Add to Home screen; it opens full screen.
2. Tabs: Shop, Stash, Scavenge, Stats, Settings. Every tab fits the screen, tab bar visible, no sideways scroll.
3. Switch to another app for ~10 s, return: play time (Stats) did NOT jump; header showed PAUSED while away. Scavenge runs and customers also paused.
4. Close the app fully and reopen: credits, stash, shelves, upgrades persisted.
5. Settings -> Export save downloads a file; Copy to clipboard works; Reset save (tap twice) restores defaults; Import from file / pasted text restores state; garbage text shows a readable error.
6. Airplane mode: close and reopen the app; it still opens and plays.
7. Desktop (>= 900px): sidebar replaces the bottom tab bar.

## Scavenge
8. Scavenge tab: tap Quick Sweep (free). A progress bar and seconds counter run; Start buttons are disabled meanwhile.
9. When it finishes a toast says "+N items" and the items appear in Stash.
10. Try Deep Sweep (fee is charged at start) and Risky Dive. With a full stash the run refuses to start; overflow loot is reported if the stash fills mid-run.

## Stash, stocking and pricing
11. Stash tab: capacity meter matches the item total; each stack shows name (rarity colour), category, qty, base value.
12. Tap Stock on a stack: bottom sheet opens. Try the quantity -, +, All buttons; the -10% / +10% buttons; the x0.8 / x1 / x1.25 / x1.5 presets; typing a price in the numeric field (number keyboard appears). The sheet stays usable while the game runs. Tap outside or Cancel closes it. Confirm stocks the shelf.
13. Shop tab: the shelf shows item, qty, price and % of base value. Price reopens the sheet to change price (or add more); Unstock returns items to the stash (refuses if the stash is full).

## Watching sales
14. Customers arrive every ~10 s. The Activity feed shows sales ("bought ... for") and misses ("prices too high", "empty shelves"). Credits pulse in the header on each change.
15. Price too high costs reputation; sales raise it. Leave shelves empty: customers leave without a rep penalty. Higher reputation means faster arrivals.

## Walk-in offers
16. Sometimes a Seller appears under Walk-in offers with a countdown. Accept buys the item into your stash (needs credits and space); Decline removes it; it expires after ~25 s of play.

## Scrap and upgrades
17. Stash -> Scrap 1 / Scrap all pays 40% of base value immediately.
18. Shop -> Upgrades: +1 shelf slot (250, doubling) and +10 stash (200, doubling). Buttons disable when you cannot afford them or at max.
19. Stats tab shows items sold, customers served/lost, reputation, lifetime earned/spent, runs completed.

## Report back
Device + Android/Chrome version, which step numbers failed, what you saw (screenshot if possible), and whether the issue is repeatable. Also note whether the pacing feels right (too slow / too fast to earn the first upgrade).

## Where to test
https://terminal2mobil.aouraghmostefa90.workers.dev (production build from `main`).

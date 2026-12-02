# Campaign Ledger 0.9.0: full test run, 28 Nov 2026

Run in the WoW world against TESTING.md. The GM checks ran as macros: `tests/ledger-run.js`, `ledger-run-2.js` and `ledger-run-3.js`, one section at a time, on four test characters ("Ledger A" to "Ledger D", owned by Test Player).

The player checks ran in a second browser logged in as Test Player. The world was snapshotted first and restored afterwards:
- 68 settings put back, and 2 settings the run created reset to their defaults;
- world time and roster flags put back;
- the test characters deleted;
- 86 chat messages and 30 session-log events deleted.

`node tests/logic.test.mjs`: 26 groups pass.

## Results

| Section | Result | Notes |
|---|---|---|
| 0 Overview | Pass | It has four cards: charter, party, professions, For the GM. Every fact on the charter card has a tooltip. The failed-death-save alert shows. All 6 tabs render, and the old tab names (renown, perks, clocks, rumors, log, ending) still open. |
| 2 Roster | Pass | Fallen status works. Starting renown is +3 and is logged. |
| 3 Awards and log | Pass | Fallen D is skipped. The log keeps before/after. An award with no characters is refused. |
| 4 Approvals and perks | Pass | Approve and reject work. A rejected perk stays rejected after a re-check. Huojin Readiness gives advantage on initiative. Charm of An'she: Request and Use, and it is available again after +1. |
| 5 Rank-down | Pass | The loss is queued, and the effect stays until approved. |
| 6 Undo | Pass | Score, effect and queue all come back, and the log entry is struck through. |
| 7 Starting-faction bonus | Pass | Paid once. Undo takes it back. |
| 8 Parent and negative ranks | Pass | Unfriendly at −5, Hostile at −10. Horde follows the best subfaction (B: Thunder Bluff 26, Revered). |
| 9 Party renown settings | Pass | Include fallen, highest, lowest. |
| 10 Market | Pass | Buy 2 makes one stack. Buying more than the stock is refused. |
| 11 Clocks, calendar, dawn | Pass | Set day; +/−; outcome roll; fill; Dawn moves the clock to the dawn hour, adds a day and fires the hook. |
| 12 Death saves (House Rules Engine) | Pass, after a fix | Healing, a short rest and stabilizing keep the failures. A long rest clears them. |
| 13 Player view | Pass | Tabs: Overview, Factions, Market, Charter, Clocks & rumors. No GM card and no pen. No renown numbers. Met factions only. Negative ranks are red with their sentence. The locked line says "Needs Revered". The GM-only vendor and hidden clocks don't show, and clocks can't be clicked. Request posts to chat. A met-faction rank card is public; a hidden one is whispered to the GM only. Rumors show no truth or notes. |
| 14 Your own factions | Pass | Custom standalone faction with discounts and perks. Uses return at dawn. A subfaction at 10 makes the parent Honored. Deleting removes the faction and its perks. |
| 16 Training | Pass | Lump fee taken. Shown on the Party tab. Finishing waits for approval. Approving adds the language. |
| 17 Rival factions | Pass | Half loss. Joint expeditions shares the rank without changing the score or queueing perks. Back to Rivalry works. |
| 18 House rules | Pass | Rival loss and its undo. Opposed sides: Revered on one side gives Hated on the other, by design; clearing the setting restores the rank. Vendor refuses a Hostile party and charges +10% to an Unfriendly one. Bounty clock appears once. Charter territory +1 and its queued perks come and go. |
| 20 Transaction undo | Pass | Undo of a buy, a partial sale and a whole-stack sale. Undo is refused when the item's quantity was set to 0. |
| 21 Restock, dawn rolls, ending, bounty | Pass | Restock to Full. "Restocks at dawn" off is honoured. A dawn roll writes an unposted front-news rumor. Ending +12 gives Scarred, and the override works. A filled bounty sends hunters, writes a wanted rumor and resets the clock. |

Not run:
- 1 Load and 19 Survives reloads and updates: these need modules switched on and off.
- 15 With and without Campaign Professions.
- 18 Presets, Induct and Class renown: dialog-only.
- 21 Charter dues and missed turns: covered by the unit tests.

## Fixed during the run

- **House Rules Engine, Lingering death saves** (`house-rules-engine/scripts/death.mjs`). The rule blocked every lowering of failed death saves, so the Ledger's Party-tab pips and sheet edits couldn't clear them. It now keeps failures only when dnd5e clears them itself, which comes with healing or with successes (stabilize, natural 20). A change to the failures alone goes through.

## Notes

- The test run's dawns also ran Professions' satchel countdown on every character. No real character had perishable lots, so nothing changed.
- The Test Player console showed four Foundry-core errors before its reload: an update arrived for a document the client didn't have (`#handleUpdateDocuments`). They didn't come back after the reload, through the rest of the run or the restore, so they look tied to the GM reload mid-run.
- An old rumor in the world shows "heard January 7th, 0". It was posted before the Hearth calendar was set up. Edit its date or repost it.

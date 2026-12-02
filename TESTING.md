# Campaign Ledger test checklist (0.9.0)

Run this in a test world (or a copy of your world) on Foundry v14 with dnd5e 6.0.6. You need one GM login and one player login, ideally in a second browser. Keep the console open (F12) on both.

Setup for the whole run: four characters, each owned by a player user (call them A, B, C, D). Give A 50 gp.

## 0. Overview (0.9.0)
- [ ] The window opens on **Overview**. Cards: the charter (when granted; for the GM a "no charter yet" card otherwise), the party, professions (with Campaign Professions), and "For the GM".
- [ ] Charter card: treasury with a +/− trend after a few treasury entries, income, costs, net (red when negative), next turn. **Hover every number: each has a tooltip saying where it comes from.**
- [ ] Pen on the charter card: rename it and pick a crest image or colour. The card, the Charter House heading and the Hearth's charter panel all show it.
- [ ] Alerts appear at the top when they apply: arrears, missed dues, dues due today or tomorrow (and the treasury can't cover them with auto-pay), bitter hirelings (GM), a threat one step from striking, a character with 2+ failed death saves, perk requests waiting (GM). Their links open the right tab.
- [ ] Party card: every roster character with an HP bar (red when down), failed death saves and training.
- [ ] Professions card: each character's professions and rank (tooltip: points to the next rank), "can craft now" count and names (tooltip: what's missing for the rest), materials by category, reagents and haul.
- [ ] Old links still work: the Hearth's "Rumor board" and "more in the Ledger" buttons open Clocks & rumors and Factions.

## 1. Load
- [ ] Enable Campaign Ledger and WoW Book Port 1.2.0 only. Reload. **Console shows no errors or warnings from campaign-ledger.**
- [ ] The atlas-book button is in the token controls. It opens the window.
- [ ] Top strip shows a date and time. GM tabs (0.9.0): Overview, Party, Factions, Market, Charter, Clocks & rumors, Records. The window opens on Overview.
- [ ] Factions tab (renown section) lists Alliance and Horde with eight subfactions each, then eight other factions. The line under the toolbar names the book as the data source.
- [ ] Disable WoW Book Port and reload: a warning says no faction data is loaded, nothing errors. Re-enable it.
- [ ] Enable Campaign Homebrew 0.2.0. Tick "Archived" on the Factions tab (renown section): the EXAMPLE faction appears, greyed.

## 2. Roster
- [ ] Party tab shows A to D with HP, exhaustion, coin and conditions. Apply a condition and damage on a sheet; the row updates.
- [ ] Set D to Fallen. The row dims.
- [ ] Add an unowned character with "Add to roster", then remove it with the minus icon.
- [ ] Pen next to A's "Start": choose Orgrimmar under Horde, tick the starting renown box. A shows "Start: Orgrimmar", the log has "+3 Orgrimmar, Starting renown".

## 3. Awards and the log
- [ ] Factions tab (renown section) → Award renown: Orgrimmar, 3, Whole party, reason "Test". A is 6, B and C are 3, D is 0 (fallen). Party column shows Friendly.
- [ ] Records tab (log) shows the entry with the in-game date, reason and before → after for each character.
- [ ] Award −2 to B only. B drops to 1 and shows Neutral.
- [ ] Click +1 on the Thunder Bluff row: A, B and C gain 1. Shift-click +2: the dialog opens pre-filled.
- [ ] Try to award with nobody ticked and Whole party unticked: a warning, nothing changes.

## 4. Approval queue and perks
- [ ] After step 3 the strip shows "Approvals: N" in orange. Factions tab (perks section) lists the gains. **A's sheet has no new effects yet.**
- [ ] Approve one and reject one for A. The approved perk appears under A; the rejected one does not return after "Re-check perks".
- [ ] Award B 10 with Huojin and approve everything. B's sheet has an effect "Huojin: Huojin Readiness", and B's Initiative rolls with Advantage.
- [ ] Award B 25 with Thunder Bluff and approve. Under B, Charm of An'she shows Request. Press it: "Requested", 3 / 3, Use. Press Use twice: 1 / 3.
- [ ] Award B +1 Thunder Bluff: the charm goes back to Request.

## 5. Rank-down
- [ ] Award B −5 with Huojin. Two losses are queued (Huojin Readiness, Horde: Honored if no other subfaction is at 10). **The effect is still on B's sheet.**
- [ ] Approve the Huojin loss: the effect is gone. Reject another loss: B keeps that perk.

## 6. Undo
- [ ] Undo the −5 Huojin award. B is back to 10, the effect is back on the sheet, the queue has nothing left from it, the log line is struck through.
- [ ] Award C 10 with Darkspear Tribe, approve one of its perks, leave the others waiting, then undo. C is at 0, the approved perk is gone, the waiting ones are gone.
- [ ] Undo the step 4 "+1 Thunder Bluff": Charm of An'she is "Requested" at 1 / 3 again.

## 7. Starting-faction bonus
- [ ] Award A 10 with Darkspear Tribe. The log shows a second, italic line: A, Orgrimmar +3 (1 for reaching 3, 2 for reaching 10).
- [ ] Award A −8 then +8 with Darkspear Tribe: no second bonus.
- [ ] Undo the first Darkspear award: Orgrimmar loses the 3 as well.

## 8. Parent factions and negative ranks
- [ ] The Horde row shows a rank and no numbers. With one subfaction at 10+ a character shows Honored.
- [ ] Award the party −5 with Steamwheedle Cartel: Unfriendly, in red. −10: Hostile.
- [ ] Change "Negative ranks" in settings to `Unfriendly:-3:10`: Hostile disappears and the label updates.

## 9. Party renown settings
- [ ] Award D 12 with Argent Dawn. Party stays Neutral.
- [ ] Turn on "Include fallen characters": the party score becomes 3 (Friendly). Switch method to Highest: Honored. Lowest: Neutral. Put both settings back.

## 10. Market
- [ ] Market tab → New vendor. Name it, set faction Thunder Bluff, tick Open.
- [ ] Drag a longsword from the sidebar and a potion from a compendium onto the drop area. Both appear with base prices.
- [ ] Set multiplier 1.2: the final prices rise 20%. Set an override of 5 on the sword: final becomes 5 gp less any discount.
- [ ] Raise the party to Honored with Thunder Bluff: finals show −10%. Tick "No rank adj." on a line: its discount disappears.
- [ ] Set "Needs rank" Revered on the potion: a lock appears.
- [ ] Customer A → Customer buys: the locked line is disabled. Buy 2 swords: review shows the total; A's coins drop by exactly that with correct change; A has one stack of 2.
- [ ] Set stock 1 on the sword and try to buy 2: refused.
- [ ] Try to buy something A can't afford: refused with both amounts shown, nothing changes.
- [ ] Customer sells: sell 1 sword. A gains half its price; the stack drops by 1.
- [ ] Records tab (log) → Transactions lists each one.

## 11. Clocks, calendar, dawn
- [ ] Flag button: set today as day 5. The strip shows "Day 5".
- [ ] New clock "Alliance advance", 6 segments, GM only, roll `1d6`, outcomes `1-2:-1, 3-5:0, 6:+1`. New clock "Blight", 4 segments, players can see, no outcomes.
- [ ] Click segments, use − and +, apply an amount of 3 and −2.
- [ ] Roll the Alliance clock a few times: a GM-whispered roll, moving −1, 0 or +1. Roll Blight: a public roll that adds its total.
- [ ] Fill Blight: red border and a chat line.
- [ ] Use a dawn-limited perk (give someone Earthen Ring 25, approve, Use the Blessing). Press Dawn: the world clock is at the next 06:00, the day count is up by one, the use is back, a "Dawn breaks" card is posted.
- [ ] In the console before pressing Dawn: `Hooks.once("campaign-ledger.dawn", i => console.log("dawn", i))`. It logs.

## 12. Death saves
- [ ] With the House Rules Engine active and "Lingering death saves" on, the Ledger steps aside: its own "Failed death saves last" setting does nothing, and the Party and Overview cards show the sheet's own failed saves (the engine keeps them until a long rest).
- [ ] Drop C to 0 HP and fail two death saves. Party tab shows two red pips.
- [ ] Heal C. **The sheet shows two failures again** and the pips stay.
- [ ] Give C a short rest: still two. A long rest from the sheet: cleared.
- [ ] Click a pip to set one failure, then the bed icon to clear it.

## 13. Player view (second browser, logged in as A's player)
- [ ] Tabs: Overview, Factions, Market, Charter (once granted), Clocks & rumors. The Overview has no "For the GM" card, no edit pen and no GM-only alerts.
- [ ] The button opens the window. Tabs: Renown, Perks, Market, Clocks. No Party, Log or approvals.
- [ ] Renown shows only met factions, with a rank and a hint. **No numbers anywhere.** Mark a faction met as GM: it appears without a reload.
- [ ] Perks shows only A's approved perks. Use and Request work and post to chat.
- [ ] Market shows the open vendor with final prices; the locked item shows "Needs Revered" (or is absent if you untick "Players see locked items"). Tick GM only: the vendor disappears.
- [ ] Clocks shows Blight only, and it can't be clicked.
- [ ] As GM award A renown that changes a rank with a met faction: a public card with rank names. With a hidden faction: only the GM sees a whisper.
- [ ] Player console shows no errors.

## 14. Your own factions
- [ ] Renown → New faction: "Blight Wardens", standalone, discounts 5 / 10 / 15 / 20, perks:
  `Friendly | Safe Camp | Rest at any Warden camp.` and `Honored | Purging Flame | Burn a blighted plant safely. | uses 2 dawn`
- [ ] Award it, approve, use Purging Flame, press Dawn: uses return.
- [ ] Make a parent with one subfaction; award the subfaction 10: the parent shows Honored.
- [ ] Delete a faction of yours: it leaves the list and its perks leave the characters.

## 15. With and without Campaign Professions
- [ ] Still disabled: no Professions tab, no console errors.
- [ ] Enable Campaign Professions: a Professions tab lists each character's professions and haul slots. Change a profession in the Profession Journal; reopen the tab and it matches.
- [ ] Disable it again and reload: the tab is gone, nothing errors.

## 16. Training
- [ ] Settings: Training cost = A lump sum, Training cost (GP) = 3.
- [ ] Give A Orgrimmar 3 and approve its Training perk. Factions tab (perks section) → Start training: the list shows Orcish, Orcish Sign Language, Vulpera, Leatherworker's Tools (minus anything A knows). Pick Vulpera. A pays 3 gp; chat shows the start.
- [ ] Try Start training on another training perk for A: refused (one at a time).
- [ ] Press Dawn: 1 / 30. Untick "With the trainer", Dawn again: still 1. Tick it again.
- [ ] Party tab shows "Vulpera 1/30" under A.
- [ ] +7 and + Day up to 30: a GM whisper, and the queue shows "A learns Vulpera". The sheet doesn't have it yet.
- [ ] Approve: Vulpera is in A's custom languages; chat announces it; "Learned through training: Vulpera" appears.
- [ ] Train Orcish and approve: the sheet lists Orc as a language. Train Leatherworker's Tools and approve: A is proficient.
- [ ] × on Vulpera in the learned line: it leaves the sheet.
- [ ] Set Training cost to A cost per day, 0.5 GP. Give C exactly 2 gp and start C's training: + Day 10 adds only 4 days, and you get a whisper. The Records tab (log)'s transactions show each day.
- [ ] Stop a lump-fee training at 10/30: the refund box offers two thirds of the fee.
- [ ] Give C Kirin Tor 3: Favors of the Kirin Tor → Start training lists every tool and a language box. Starting spends a favor; Stop with "Give the favor back" returns it.
- [ ] As a player (second browser): Start training works for your own character; the day controls and Stop don't appear.

## 17. Rival factions
- [ ] Factions tab (renown section) shows a Relic Rivals box set to Rivalry.
- [ ] Award B 12 with the Reliquary. Then +1 Explorers' League (whole party): a prompt names B. "Skip them" awards everyone else. Repeat with "Award anyway" and "Cancel".
- [ ] Switch Relic Rivals to Joint expeditions: both rows get a link icon, and B shows Honored with both. B's own Explorers' League number is unchanged, and no Explorers' League perks are queued for B.
- [ ] A vendor tagged Explorers' League now prices for the party using the shared score.
- [ ] Switch back to Rivalry: B's Explorers' League rank comes from their own score again. With the rival-loss house rule on (default: half), the +12 Reliquary award already cost B 6 there, so B shows Unfriendly; with "No automatic loss" B shows Neutral.

## 18. House rules
- [ ] **Presets.** Award dialog → Size "Major deed (+3)": the award is +3 and the log reason starts "Major deed".
- [ ] **Rival loss.** Award C +7 Reliquary: the log shows an italic line, Explorers' League −3, and C is Unfriendly there. Undo: both return. In Joint expeditions there is no loss.
- [ ] **Opposed sides.** A character who is Honored with a Horde subfaction shows Hostile (with a scales icon) on every Alliance row; their Alliance numbers are unchanged. Clear the "Opposed sides" setting: the Alliance rows return to their own ranks. Put `horde:alliance` back.
- [ ] **Vendor refusal.** Tag a vendor with a faction the party is Hostile with: the GM view warns and both transaction buttons are refused; the player price list says they refuse to deal. Raise the party to Unfriendly: prices show +10% and trading works.
- [ ] **Bounty.** Drop the party to −25 with a faction: a GM whisper, and a "Bounty: ..." clock on the Clocks & rumors tab. Raise and drop again: no second clock.
- [ ] **Player wording.** In the player view a negative rank is red and followed by its sentence (for example "Prices are higher and no work is offered").
- [ ] **Charter.** Give a character 2 with a faction, then set Charter territory to it: they show Friendly with "2+1", and Friendly perks are queued. Set it to "Nowhere yet": the rank and the queued perks go away.
- [ ] **Induct.** Add a new character, click the handshake: met factions are pre-filled with half the party's score. Change one number, Apply: one log entry per changed faction, reason "Joined the party".
- [ ] **Class renown.** Pen next to "Start" → tick Druid: +3 Cenarion Circle in the log; reopen and the box is ticked and locked. Undo it in the Log and the box is free again.

## 19. Survives reloads and updates
- [ ] Reload the world: scores, perks, queue, vendors, clocks, day, log, training and the rivalry era are all still there.
- [ ] Replace the `campaign-ledger` folder with a fresh copy and reload: same.

## 20. Transaction undo and the log archive (0.4.0)
- [ ] A (50 gp) buys 2 longswords from a vendor with 5 in stock. Records tab (log) → Transactions → Undo → Yes: A has exactly 50 gp again, the swords are gone, stock is 5, the row is struck through, the GM gets a whispered "Undone" line.
- [ ] A buys 2, sells 1, then undo the sale: the coins are taken back and A has 2 swords.
- [ ] Sell A's whole stack, then undo: the stack comes back.
- [ ] Buy 1, set the sword's quantity to 0 on the sheet, then undo: refused, nothing changes.
- [ ] Training fees show no Undo button.
- [ ] The Records tab (log) ends with the archive line and **Download the full log**, which saves a JSON file with every award and transaction.
- [ ] (Console) more than 300 awards: the oldest move to the archive and the latest 240 stay.

## 21. Charter, rumors, ending, restock, dawn rolls, bounty hunters (0.5.0)
- [ ] Market: give a line a stock count of 1: Full becomes 1. Set Full to 3. Dawn: the line is back to 3 and you're whispered "Vendors restock". A rare line at 0 of 1 waits 7 dawns.
- [ ] Untick "Restocks at dawn" on the vendor: nothing refills at the next Dawn.
- [ ] New clock "Alliance advance", outcomes 1-2:-1, 3-5:0, 6:+1, roll at dawn every 1, writes news. Dawn: the roll is whispered (players see only "privately rolled"), and an unposted front-news rumor appears on the Clocks & rumors tab (rumors).
- [ ] Charter tab: Grant the charter (10 gp tax, 2 days). Add a Roomy Forge as Ready. Two Dawns: turn 1 is Missed, a public debt notice, 11 gp arrears, turn 2 shows 5 gp upkeep, and a whispered charter event.
- [ ] Pay from a character: the purse drops by 26 gp, the turn says "Paid by", the arrears and the warning go away.
- [ ] A third missed turn in a row: the public "patience is gone" card and a GM whisper about a consequence.
- [ ] Add a facility as Being built: it turns Ready at the Dawn after its size's days.
- [ ] Edit the event table, set one line's weight high: Roll an event picks it. A line with "(draw a rumor)" also posts a rumor. The bullhorn shares an event publicly.
- [ ] Rumors: New rumor (text, source, Partly true), post it with the eye (public card), Draw one. A player sees posted rumors only, with no truth or notes.
- [ ] Records tab (ending): add +12: Scarred. Pick Stand as your call: "your call; the score says Scarred". Give a clock a weight: its points join the score. With Campaign Atlas, region blight levels add in.
- [ ] A bounty clock at 5/6 → +: a whispered briefing with a hunter leader and difficulty, an unposted wanted-poster rumor, the clock back to 0 with "hunters sent 1×". Fill it again: Hard.
- [ ] Player login: tabs are Renown, Perks, Market, Charter (once granted), Rumors, Clocks. No Ending.

Unit tests: `node tests/logic.test.mjs` (21 groups, including rival loss, opposed-side mirroring, charter +1, training costs, restock, dawn rolls, ending tiers and charter turns).

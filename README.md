# Campaign Ledger (v0.10.0)

Faction renown, vendors and a GM dashboard for the campaign. Standalone and code-only: it has no compendiums and never writes to one. Built for Foundry v14 and dnd5e 6.0.6.

**Status:** 0.5.0 (charter, rumors, ending, restock, dawn rolls, bounty hunters) was tested on 14 November 2026; see section 21 of `TESTING.md` and "Checked in Foundry". 0.4.0 was run through `TESTING.md` on 14 November 2026 in Foundry 14.369 with dnd5e 6.0.6 (world "WoW Campaign"), as GM and as a player. See "Checked in Foundry" at the end for what was clicked by hand and what was driven through the ledger's own functions.

## Look (0.10.0)

The Ledger, its dialogs and the Charter House's side panel follow the player's look. The Charter House **map** keeps its own parchment look in any theme, and chat cards keep Foundry's chat look. Each player picks their own look (Custom Sheets: **Your look** in the Game Settings sidebar, or the sheet's settings); a player who hasn't picked one gets D&D Beyond dark. Without Custom Sheets, the campaign's dark look. The buttons, tabs, cards, fields and dialogs come from the shared UI kit (`styles/ui-kit.css`, copied in from `shared-ui` by `Install-Modules.ps1`: don't edit the copy).

## Install
1. Copy the `campaign-ledger` folder into Foundry's `Data/modules/` folder.
2. For the book's factions, also update **WoW Book Port** to 1.4.0: copy its new `module.json`, `README.md` and `data/` folder into the installed `wow-bestiary-port` folder. Don't replace its `packs` folder.
3. Optional: update **Campaign Homebrew** to 0.2.1 the same way (`module.json`, `README.md`, `data/`).
4. Restart Foundry, open the world, enable **Campaign Ledger** (and the others) under Manage Modules.
5. Open it with the atlas-book button in the token controls on the left toolbar.

Campaign Professions is not needed. If it is active, a read-only Professions tab appears.

## First session setup
1. **Party tab.** Characters owned by a player are on the roster automatically. Use the pen next to "Start" to set each character's starting subfaction; tick the box there to also award the book's starting renown (3).
2. **Flag button (top strip).** Set which campaign day today is. The date and time themselves are Foundry's world clock.
3. **Renown tab.** Click the eye on each faction the party has met. Archive factions you don't use (pen, then Archived) or tick "In play only".
4. **Module settings.** Check the party renown method and the negative rank thresholds.

## How it works

### Factions and renown
- **Where factions come from.** Book factions are read from WoW Book Port (`data/factions.json`). Your own factions come from Campaign Homebrew's data file or from **New faction** on the Renown tab. Any active module can supply factions by declaring a data file in its `module.json` (see "Faction data files").
- **Ranks** come from the book: Friendly 3, Honored 10, Revered 25, Exalted 50. A score below 3 shows as "Neutral" (your label; the book has none).
- **Negative ranks (house rule).** Scores can go below 0. Defaults: Unfriendly at -3, Hostile at -10, Hated at -25. What they do is under "House rules" below.
- **Parent factions.** The Horde and the Alliance have no score. Their rank is the best subfaction rank, and can't show Exalted until the Ambassador requirement is met (50 with the six named subfactions). Their three perks unlock from subfaction scores as the book says.
- **Starting-faction bonus (book rule, automatic).** The first time a character reaches 3 / 10 / 25 / 50 with another subfaction on the same side, their starting subfaction gains 1 / 2 / 3 / 5. It appears in the log as a linked line and is undone with the award.
- **Personal renown** is stored on each character. **Party renown** is calculated, never awarded: average (rounded down), lowest or highest of the characters who count.
- **Roster.** Active, Fallen or Retired. Whole-party awards go to active characters only. Fallen characters keep their renown and history and count toward party renown only if the setting is on. A replacement character joins the roster as soon as a player owns it.
- **Awarding.** *Award renown* opens one dialog: faction, amount (negative allowed), whole party or chosen characters, reason. The +1 / +2 / −1 links on each faction row award the whole party at once; Shift-click opens the dialog pre-filled.
- **Log and undo.** Every award is logged with the in-game date. Undo reverses the scores, any starting-faction bonus, and every perk change that came from that award, whether it was still waiting or already approved.
- **Discovery.** Factions start hidden. Players only see factions marked as met.
- **Player view.** Rank name plus a hint (Just started, About halfway, Close to the next rank), for their own characters and for the party. No numbers, thresholds or log.

### Perks and approval
- A rank change never touches a character. It puts each gained or lost perk in **Perks → Waiting for approval**. Approve applies it; Reject on a gain means the character doesn't get it, and on a loss means they keep it.
- **Three kinds of perk:**
  - *Effect*: a clear numeric or on/off bonus, applied as an Active Effect tagged to this module and removed cleanly when the perk is lost.
  - *Uses / Request*: counters. "Request" perks (most of the book's Revered and Exalted perks) can be requested once and become available again when renown with that faction increases. Charms with charges show their uses after the request.
  - *Narrative*: contacts, titles, training, passage. Shown as text.
- **Automated as effects:** Obsidian Warders Honored (Advantage on Initiative and Perception), Huojin Honored (Advantage on Initiative), Huojin Revered (Blessing of Health), Tushui Revered (Blessing of Understanding), Argent Dawn Revered (immune to Poisoned and Poison damage).
- **Players** can press Use and Request on their own characters' perks. You can give uses back and reset requests.
- **Dawn rule.** Perk uses that would return on a long rest return at dawn. Turn the setting off to use long rests instead.
- **Re-check perks** compares everyone's perks with their current ranks and queues any difference. Use it after editing faction data.

### Training
Twenty-three Friendly perks say "spend 30 days with a trainer to learn ...". The book points to a Training sidebar for the details, but that sidebar was never printed, so cost and interruptions are house rules you control in settings.
- **Start**: on the Perks tab, a held training perk has **Start training**. Pick from what that perk teaches; the list leaves out anything the character already knows. Explorers' League and Reliquary training let you type any language; a Kirin Tor favor teaches any language or tool and uses one favor.
- **Who**: players can start their own characters' training. Everything after that is yours.
- **One at a time**: a character trains one thing at a time.
- **Days**: each Dawn adds a day for characters marked **With the trainer**. Untick it when they leave town; days already done are kept. You can also add a day, a week, or take a day back.
- **Cost** (setting): free, a cost per day, or one fee when training starts. Per-day costs are paid as each day counts, with change-making; a day the character can't pay for doesn't count, and you get a whisper. Fees appear in the Log tab's transactions (a fee a player pays when starting shows in the chat message instead).
- **Finishing**: after the last day, learning goes into the approval queue. Approve adds it to the sheet: a language the system knows (Common, Dwarvish, Orc, Draconic...) goes in the language list; WoW languages (Taur-ahe, Zandali...) go in the custom languages; tools and skills become proficient. Reject ends the training without it.
- **Stop**: ends training without learning. With a fee, you can refund the share for the unused days; a Kirin Tor favor can be given back.
- **Corrections**: each character's "Learned through training" line has an × that takes it back off the sheet. Only what the ledger added is removed.
- **Losing the perk**: knowledge already learned stays (it's yours once learned). If the perk is lost mid-training, days stop counting until it's held again.

### Rival factions
The chapter's Relic Rivals section covers the Explorers' League and the Reliquary. The book port marks them as a rival pair, and the Renown tab has a switch for their era:
- **Rivalry (mutually hostile)**: the default. When an award would raise renown for a character who already has renown with the other one, you choose to skip them, award anyway, or cancel. Renown losses are never blocked.
- **Joint expeditions**: "a character's Renown Score with either faction applies to both". Ranks, hints and prices for both use the higher of the two scores (a link icon marks them). Perks still come from the character's own score, so nobody gets the same perks twice.
- The book's "Mutually Hostile Factions" sidebar was never printed, so the ledger doesn't invent consequences for the hostility itself; that part is yours to play.
- You can add your own rival pairs in a data file (see "Faction data files").

### House rules (yours, where the book is silent)
Each of these is a setting or a switch, so you can change or turn off any of them.
- **Bad standing ladder.** Unfriendly (-3): prices up 10%, no work offered. Hostile (-10): that faction's vendors refuse service, members are Hostile by default, prices up 25%. Hated (-25): attacked on sight, and a bounty is posted. The ledger automates the markup, the vendor refusal (by party standing) and the bounty clock; the sentences show as a tooltip for you and under the rank for players.
- **Bounty clock.** The first time a character or the party falls to Hated with a faction, a GM-only clock "Bounty: <faction>" appears (6 segments; roll 1d6, a 5 or 6 fills one). One per faction, and it is never removed for you.
- **Rival losses.** In a rivalry era, gaining renown with one of a mutually hostile pair costs half that (rounded down) with the other, as a linked log line that undo reverses. Losing renown with one never raises the other. No loss during joint expeditions.
- **Opposed sides (Horde and Alliance).** No scores change. A character's rank with their stronger side is how the whole other side treats them: Friendly means Unfriendly there, Honored means Hostile, Revered or Exalted means Hated. A faction on the other side uses whichever is worse, its own score or the mirror; a scales icon marks a mirrored rank. If a character is equal with both sides, nothing is mirrored. The party's rank is mirrored the same way, so Alliance vendors refuse a Horde party at Honored. Mirrored standing does not start bounty clocks or remove perks.
- **Charter territory.** Pick the faction whose territory holds the charter (Renown tab). Every active character counts as +1 with it, shown as "+1" beside the score. It counts for ranks and perks, is never written into scores, and moves when the charter moves.
- **Induct** (handshake icon on the Party tab). For a new or replacement character: a dialog lists each faction the party has met, pre-filled with half the party's score, for you to edit. Each change is logged as "Joined the party" and can be undone.
- **Class renown.** The starting-faction dialog has tick boxes for the book's +3 (Druid, Mage, shaman Barbarian). Each is awarded once and logged.
- **Award sizes.** The award dialog offers Favor +1, Quest +2, Major deed +3, Slight -1, Offense -3, Betrayal -10, or a custom amount. The preset's name goes into the log reason.

### Market
- **Vendors** have a name, hub, faction, buy-back rate, a hidden price multiplier, an Open switch, a GM-only switch, and a choice of whether players see locked items.
- **Stock**: drag any item from the sidebar or a compendium onto the drop area. Each line has an optional price override in GP, an optional stock count (blank is unlimited), a required rank, and "No rank adj." for goods sold at a fixed price.
- **Price** = the override if set, otherwise the item's price × the vendor's multiplier; then the party's rank with the vendor's faction adjusts it. Book discounts: Honored 10% (mundane, Common, Uncommon), Revered 15% (up to Rare), Exalted 25% (up to Very Rare). Negative ranks add your markup.
- **Rank-gated and Revered-only goods**: set "Needs rank" on the line.
- **Transactions** are yours to run: pick a customer, then *Customer buys* or *Customer sells*. You review the total before it happens. Coins are taken largest first, a larger coin is broken when needed, and change comes back as gold, silver and copper. Items stack. Every transaction is logged.
- **Undo a transaction** (Log tab, Undo on a purchase or sale): the items and coins go back, and counted vendor stock is restored. If the character's purse hasn't changed since, it returns to exactly the coins they had; otherwise the total is paid or taken back with change. It is refused, with nothing changed, if the character no longer has what was bought or can't pay back a sale. Training fees and refunds can't be undone this way.
- **Restock at dawn** (0.5.0): a line with a stock count also has a **Full** level (set automatically the first time you give it a count). At each Dawn it refills by the item's rarity: by default common and mundane items fill up every dawn, uncommon +1 every 3 dawns, rare +1 every 7, very rare +1 every 14, legendary and artifacts never (setting). Untick **Restocks at dawn** on a vendor to stop it. You're whispered what came back.
- **Players** see a read-only price list for open, non-GM-only vendors with final prices.

### Dashboard
- **Top strip**: date, Dawn, campaign day, approvals waiting.
- **Party**: status, HP, exhaustion, failed death saves, coin, conditions.
- **Failed death saves (house rule).** The ledger remembers failures and puts them back on the sheet when the system clears them after healing. A dnd5e long rest clears them; so do the bed buttons. Click a pip to correct the count.
- **Clocks**: name and size are yours; each is GM-only or player-visible. Click a segment, use −/+, apply an amount, or roll. A roll either adds its total or, with outcomes such as `1-2:-1, 3-5:0, 6:+1`, moves the clock by the matching step (this is the Alliance clock). A GM-only clock's roll is now whispered (0.5.0 fix: it used to post publicly).
- **Clocks that roll themselves** (0.5.0): in a clock's pencil dialog, **Roll at dawn every** N days rolls it at Dawn. For the Alliance clock: 7, outcomes `1-2:-1, 3-5:0, 6:+1`, and tick **writes front news**, so each roll leaves an unposted rumor ("The Alliance has lost ground on the front", from a random sailor, merchant, refugee...) on the Rumors tab for you to edit and post. **Counts toward the ending** gives the clock points on the Ending tab.
- **Bounty hunters** (0.5.0): when a bounty clock fills, you're whispered a briefing: a hunter leader, a suggested encounter difficulty (Medium the first time, then Hard, then Deadly) and where the party is (from the Atlas). An unposted "wanted posters" rumor is written, and the clock starts again from 0.
- **Charter** (0.5.0): the party's shared bastion, granted with **Grant the charter** (name, tax per bastion turn, days per turn, Atlas region).
  - **Bastion turns**: a turn opens when the charter is granted and falls due after its days. Dawn closes a turn: unpaid, it's **missed** and its tax and upkeep move to **arrears** with interest (10%, setting). One missed turn posts a public debt notice; two or more in a row also whisper you to pick a real consequence (seize a facility, a hireling leaves...). **Pay** takes tax, upkeep and arrears from one character's purse.
  - **Facilities**: the campaign's trimmed list (Forge, Larder/Smokehouse, Alchemy Bench, Tannery, Infirmary, Barracks/Hiring Hall, Trophy Hall, Stable, Vault, War Table, and the basic rooms) or your own, with a size (the base rules' cost and build time are shown), state (Planned, Being built, Ready, Damaged, Seized) and upkeep. A facility being built becomes Ready at dawn after its size's days. Upkeep counts from the next turn once a facility is Ready or Damaged.
  - **Charter events** (GM only): one is rolled at the start of each turn from an editable table (weight, lowest blight level, text). Mostly mundane, plus charter ones (the tax collector, an audit, an old debt, an inheritance claim); blight events join only when the charter's region reaches their level. "(draw a rumor)" in an event also posts a rumor. The bullhorn shares an event with the players.
  - Players see the charter, its turns and facilities, not the events or the region if they haven't discovered it.
- **Rumors** (0.5.0): the news hub. Write rumors with a source and a truth (True, Partly true, False, Slanted: GM only). **Post** one (the eye) to show it to the players with a chat card, or **Draw one** to post a random unposted rumor. Front news, bounty posters and charter visitors add rumors here too. Players see only posted rumors, with source and date, never the truth.
- **Ending** (GM only, 0.5.0): how devastated the world is at the awakening. The score adds every Atlas region's blight level, clocks you mark as counting, and your own entries (points with a reason: positive is worse). Tiers default to Stand ≤ 10, Scarred ≤ 20, Fallen ≤ 30, Consumed (setting). Pick a tier yourself to override the score. Clocks that write front news are listed as coloring the ending without counting.
- **Dawn** advances Foundry's world clock to the next dawn, restores dawn-limited perk uses, posts a chat card and fires a hook. Since 0.5.0 it also restocks vendors, rolls the clocks that are due, and moves the charter on (turns, builds, the turn's event). With Campaign Professions 0.2.1 or later active, it also runs the professions dawn (perishables count down). Because world time really moves, the dnd5e calendar, effect durations and dawn-recharge items follow.
- **Log**: awards and transactions, each with undo. Past 300 entries the oldest move to an archive (archived entries can't be undone); **Download the full log** saves everything, archive included, as a JSON file.
- **Professions** (only with Campaign Professions active): each character's professions and haul slots, read only.

## Settings
| Setting | Default | What it does |
| --- | --- | --- |
| Party renown method | Average | Average (rounded down), lowest or highest |
| Include fallen characters in party renown | Off | Fallen count toward party renown |
| Name for standing below the first rank | Neutral | Label for scores from 0 to 2 |
| Negative ranks (house rule) | Unfriendly:-3:10, Hostile:-10:25, Hated:-25:50 | Label:score:markup%. Blank for none |
| What each negative rank means | three sentences | One per negative rank, separated by semicolons |
| Vendors refuse service at | Second negative rank | Party standing at which a faction's vendors stop dealing |
| A bounty clock starts at | Third negative rank | Creates a GM-only clock the first time someone falls that far |
| Rival factions: loss when gaining with the other | Half | None, half or the same amount |
| Opposed sides | horde:alliance | Pairs of parent ids; blank for none |
| Award sizes | Favor:+1, Quest:+2, ... | Name:amount presets for the award dialog |
| Discounts follow the book's rarity limits | On | Off applies a rank's discount to everything |
| Announce rank changes in chat | On | Public card for met factions; GM whisper for hidden ones |
| Dawn rule for perks | On | Long-rest perk uses return at dawn |
| Dawn hour | 6 | Hour the Dawn button advances to |
| Training cost | Free | Free, a cost per day, or a lump sum when training starts |
| Training cost (GP) | 0 | The amount for the option above; fractions are fine (0.5 = 5 sp) |
| Dawn counts a training day | On | Dawn adds a day for characters with their trainer |
| Failed death saves last until a long rest | On | Keeps failures across healing |
| Vendor restock at dawn | common:1:all, uncommon:3:1, rare:7:1, veryRare:14:1, legendary:0:0, artifact:0:0 | rarity:every N dawns:amount (or all) |
| Charter: interest on missed dues (%) | 10 | Added when a missed turn moves to arrears |
| Ending tiers (GM only) | Stand:10, Scarred:20, Fallen:30, Consumed | Name:highest score, mildest first |

## Faction data files
A module supplies factions by adding this to its `module.json` and shipping the file:

```json
"flags": { "campaign-ledger": { "factions": "data/factions.json" } }
```

`campaign-homebrew/data/factions.json` has a commented example of every perk kind. Faction ids must be unique across all files. A file can define its own `ranks`, `discounts` and `crossRenown`; without them it uses the first loaded file that has them (the book). Numeric perks need `changes` in Foundry v14's format: `{ "key": "system.attributes.init.roll.mode", "type": "add", "value": 1 }`. After editing a file, press the import button on the Renown tab, then Re-check perks.

A training perk adds `"training": { "days": 30, "options": [{ "type": "language", "key": "", "label": "Taur-ahe" }, { "type": "tool", "key": "herb", "label": "Herbalism Kit" }], "any": [], "consumesUse": false }`. Language keys are dnd5e keys (`orc`, `dwarvish`) or `""` for a custom language; tool and skill keys are dnd5e keys (`herb`, `his`). `"any": ["language", "tool"]` lets the player name any language or pick any tool.

A rival pair is a top-level `"rivalries"` entry: `{ "id", "label", "factions": [a, b], "exclusive": true, "default": "rivalry", "eras": [{ "key": "rivalry", "label", "shared": false }, { "key": "joint", "label", "shared": true }] }`. In an era with `"shared": true` the higher score counts for both.

Factions made with **New faction** live in the world, not in a module. Their perks can be narrative, uses or request; for Active Effects use a data file.

## The Charter House (0.6.0; expansion 0.7.0; hirelings and thieves 0.8.0; threats 0.8.1; the collector 0.8.2)
The party's charter drawn as a plot in the Horde capital, in Forgotten Adventures' painted top-down art. Open it from the token controls (the rook), or **Open the Charter House** on the Charter tab. GMs always see it; players once the charter is granted.

- **The plot:** red rock behind a spiked palisade on a city street. The charter starts as **one run-down room** (broken furniture, cobwebs, a broken wall) with five lots staked out around it for expansion.
- **Rooms you can tell apart by their furniture:** great hall, kitchen, larder and smokehouse, forge, alchemy bench, tannery yard, infirmary, barracks and hiring hall, trophy hall, stable (with wolves), vault, war table, bedrooms, storeroom, courtyard and parlor. Each one is a Ledger facility, so upkeep, states and the Charter tab stay in step.
- **States you can see:** planned (a blueprint on a staked lot), being built (scaffolding and a progress bar), ready, damaged (darkened, rubble), seized (dimmed, chains).
- **Click an empty lot** (GM) to plan a room or start building it, paid from the treasury or not. **Click a room** for its details: state, size, upkeep, income, who works there, what Campaign Professions keeps there; GMs rename it, set its income and state, start a repair or an enlargement, or tear it down.
- **Treasury:** the charter's own money with a book of every entry. Anyone can put money in from their own character (a player's goes through the GM); the GM takes money out. **Pay dues from the treasury**, or tick the box to pay them by itself on the day they fall due.
- **Income:** each room can earn so much a turn (half while damaged); it goes into the treasury when each bastion turn ends.
- **Projects:** repairs, enlargements (cramped to roomy to vast) and custom work, each a number of days that move on at each Dawn, paid from the treasury or not. The run-down room's repair turns it into the great hall.
- **Threats:** Ledger clocks marked for the charter (what a full one does: see below). Raiders gather in the street, thieves lurk by a room, fire and collapse show in their room, blight creeps in (purple). Hidden threats are GM only, on the map too.
- **People:** hirelings with a job, a room and a wage (wages are added to each turn's upkeep), shown at work.
- **The dawn** (the Ledger's Dawn button) finishes builds and projects, pays dues from the treasury if asked, takes in income, closes turns and rolls the next event.

### Expansion (0.7.0)
- **Buy land.** Click a plot for sale at the edge of the map (GM): the plot to the east or west (600 gp, 3 days, two lots each) or the land behind (900 gp, 5 days, three lots). It's a project paid from the treasury; when it finishes the map grows and the new lots can be built on.
- **Grounds and defences** (the **Land and grounds** tab, GM). Each is a project:

  | Ground | Cost | Days | Does |
  |---|---|---|---|
  | Stone wall | 400 gp | 20 | Replaces the palisade. +1 defence |
  | Fortified gate | 200 gp | 10 | +1 defence |
  | Watchtower | 300 gp | 15 | +1 defence, and raid threats are shown to the players (map and Threats list) |
  | Well | 80 gp | 5 | A fire that would grow is put out on a d6 of 1–2 |
  | Herb garden | 120 gp | 10 | +2 gp income a turn |
  | Training yard | 150 gp | 10 | Retrain a skill or fighting style in downtime (GM's call) |
  | Shrine | 100 gp | 5 | Once per bastion turn, one character rerolls a failed death save |

  A barracks at tier 3 adds +1 defence. A vault at tier 2 or more holds back thieves on a d6 of 1–2 even if the defence is lower.
- **Threats against the defences.** **Advance** on a charter threat rolls a d6 in chat first: raiders are held off on a roll at or under the defence, thieves under the defence or the vault, fire under the well. If it holds, the clock doesn't move. Blight and collapse always advance. A full clock doesn't roll.
- **Room tiers (1 to 3).** Every room type has three tiers, each listed in the room's panel with what it does (for example kitchen: a Cooking station, then +1, then +2 and meals feed twice as many). Tier 2 costs half the room's build cost and days, tier 3 the full cost. With Campaign Professions 0.5.1, crafting at the charter's station gets +1 at tier 2 and +2 at tier 3. The forge becomes the great forge at tier 3, and each tier adds furniture you can see.
- **Bigger rooms.** A ready room can be extended into an empty lot next to it that's the same size along the shared edge. It costs the difference between the two sizes and becomes one room across both lots, a size larger.
- **No memorial** (0.7.0): the memorial room and the list of the fallen were dropped. The roster's Fallen status is unchanged.
- **Styles.** Each room can have its own floor, banner colour (red, black, blue, green, purple, yellow) and look (orc, troll, tauren, goblin, Forsaken, blood elf). Players can change a room's style too (it goes through the GM).

### Hirelings and thieves (0.8.0)
- **Jobs.** A hireling either **works in a room** (staff) or is a **guard**. Staff in a kitchen, forge, alchemy bench or tannery give +1 at its station in Campaign Professions (on top of the room's tier). Staff in the vault hold thieves off on one more. Guards add +1 each against thieves, at most +2. Guards with no room stand inside the gate on the map.
- **Loyalty, 0 to 5** (Bitter 1, Grumbling 2, Steady 3, Loyal 4, Devoted 5). New hires start Steady. When a bastion turn closes, a paid turn raises everyone's loyalty by 1 and a missed one lowers it by 1, so Steady hirelings turn Bitter after two missed turns and leave after three. At 0 they walk out (announced in chat). Grumbling hirelings still work; **bitter ones don't** (no station bonus, no guard bonus) and may let thieves in. The GM can raise or lower anyone's loyalty with − and + on the People tab, or set it in the hireling's dialog.
- **Drill hall:** a ready barracks at tier 2 or more makes all wages a quarter cheaper (counted in the dues).
- **When thieves strike.** Advancing a thieves clock first rolls a d6 against the charter's thieves defence: the walls and gate, the vault's number, and guards. When the clock fills, the thieves rob the treasury: a d4 tenths of it. A ready vault keeps it all safe, **unless a bitter hireling lets them in**: then the take is doubled, the vault doesn't help, and that hireling leaves with them. The robbery goes in the treasury's book and to chat, and the clock starts over.
- **Events that do something.** Charter event lines can carry tags: `(thieves)` advances the thieves clock, or starts a hidden 4-segment one; `(one hireling -1)` makes a random hireling less loyal; `(all hirelings +1)` makes them all more loyal. Tags are hidden when the event is shown. The default table now includes thieves at the door, someone watching the charter, a hireling grumbling and the hirelings toasting the charter.

### When threats strike (0.8.1)
Every charter threat now does something when its clock fills (the Threats tab says what, for the GM). Damaged rooms earn half and need a repair project.

| Threat | When the clock fills | Then |
|---|---|---|
| Raiders | A room is damaged; they grab a d4 twentieths of the treasury (nothing if a vault is ready); a guard is wounded, or with no guards a hireling is scared (loyalty −1) | The clock starts over |
| Thieves | They rob a d4 tenths of the treasury; a vault keeps it safe unless a bitter hireling lets them in (0.8.0) | The clock starts over |
| Fire | Its room (or a random ready one) is damaged and half the goods stored there burn (larder, vault or storeroom in Campaign Professions). With no well it spreads to one more room | The clock is removed |
| Collapse | Its room is damaged; everyone working there is hurt (loyalty −1) | The clock is removed |
| Blight | Its room is damaged; hirelings working there fall sick (loyalty −1); food in the larder turns ripe without anyone noticing (the GM is told) | The clock starts over |

A threat's own room is hit first; if it's not ready, a random ready room is. The event tag `(damage a room)` damages a random ready room (the default "minor accident" event uses it).

### Unpaid dues: the collector (0.8.2)
After **two missed turns in a row**, the GM gets a pop-up and a GM-only chat card with four buttons:
- **Seize a room:** pick one, or at random. It's chained shut (no use, no upkeep) until the arrears are paid off; any payment that clears them (a character, the treasury, or auto-pay) hands every seized room back in the state it was in.
- **A hireling leaves:** pick one, or at random.
- **Add interest:** the interest setting's percentage (10 by default) on top of the arrears.
- **Let it go.**

The card then shows what was done instead of the buttons. Missed turns also cost hirelings 1 loyalty each (changed from 2 in 0.8.2, so Steady hirelings are Bitter after two missed turns and gone after three).

Art credit: `assets/charter/CREDITS.txt` (Forgotten Adventures, free tier, private use).

## Roll tables (0.5.2)
- **Rumors → Import from a table:** pick any roll table in the world or a compendium; each result becomes an unposted rumor. Truth and source come along when the result carries them (`flags.campaign-ledger.rumor = { truth, source }`, as Campaign Homebrew's rumor tables do), and the result's weight carries over. Rumors already on the board are skipped.
- **Charter → Load from a table:** replaces the charter's event table with a roll table's results: weight from the result, the lowest blight level from `flags.campaign-ledger.event.minBlight`. It asks before replacing.

## For other modules and macros
```js
const ledger = game.modules.get("campaign-ledger").api;
await ledger.award({ factionId: "orgrimmar", amount: 2, actorIds: "party", reason: "Cleared the camp" });
await ledger.undo(logId);
ledger.rank(actor, "orgrimmar");        // { index, key, label, score }
ledger.partyRank("horde");              // { index, key, label }
await ledger.clocks.change("Alliance advance", 1);   // also .set, .roll, .get, .list, .create
await ledger.dawn();                    // { advance: false } skips moving the clock
ledger.today();                         // { time, day, date, clock, text }
ledger.training.state(actor);           // { active, history }; also start, addDays, setPresent, cancel, choices
await ledger.rivalries.setEra("relic-rivals", "joint");
ledger.effectiveScore(actor, "reliquary");   // counts a shared era
await ledger.rumors.save({ text: "…", source: "a sailor", truth: "partial" });   // also .list, .post(id), .draw()
ledger.charter();                       // the charter; ledger.charterEvent() rolls an event (GM)
ledger.ending();                        // the ending tracker's score and tier (GM)
await ledger.market.restock(dawnNumber); // what the Dawn button runs
await ledger.training.startExternal(actor, { module, trainer, label, days, costCp, payload });  // 0.5.1: training for another module (Campaign Professions' trainers); approval fires trainingComplete with { external }
await ledger.market.log({ vendorName, actorId, actorName, mode, lines, totalCp });   // 0.5.1: record a sale another module made (GM)
ledger.charterHouse.open();             // 0.6.0: also buildRoom, updateRoom, addProject, treasury, payFromTreasury, savePerson, saveThreat, threats (GM)
```

Hooks (all `Hooks.callAll`): `campaign-ledger.ready`, `.award (entry)`, `.undo (entry)`, `.rankChange ({ actorId, factionId, from, to })` with `actorId: null` for the party, `.perkResolved (item)`, `.clockChange (clock, previous)`, `.clockFilled (clock)`, `.transaction (tx)`, `.trainingStart (record)`, `.trainingComplete (record)`, `.rivalryEra ({ id, era })`, `.dawn ({ time, day, date, previous, advanced, resets, training })`.

Campaign Professions (0.2.1 or later) listens for `campaign-ledger.dawn`, so the ledger's Dawn also counts satchels down and spoils perishables. The Profession Journal then hides its own Dawn button.

## Where data is kept
- On each character (flags): renown scores, starting subfaction, held perks and counters, training in progress and history, roster status, carried death save failures.
- In world settings: award log, approval queue, vendors, transactions, clocks, campaign day, faction visibility, rivalry eras and your own factions; since 0.5.0 also the charter, rumors, the ending tracker, the charter event table and a dawn counter.

Both live in the world, so they survive module updates and reloads. To update the module, replace the `campaign-ledger` folder.

## Assumptions and things to check

**Book rules I had to interpret**
- **Parent rank.** The book gives the Horde and Alliance perks, not a rank. I show the best subfaction's rank, capped below Exalted until Ambassador is earned.
- **"Starting faction."** Taken from what you set on the Party tab. The first-time markers are only recorded once a starting subfaction is set.
- **Request perks with charges** (Charm of An'she, Banshee, Terror, Clockwerk): one request per renown increase, and the charges refill only with a new request.
- **Darkspear Honored** is modelled as a request with one use. The Religion check is yours to call.
- **Gnomeregan Revered, Ironforge Revered and Valdrakken Revered** state no request or use limit, so they are text.
- **Explorers' League and Reliquary** are two factions with an era switch. In joint expeditions the higher score counts for ranks and prices of both; perks come only from the character's own score.
- **Kirin Tor favors**: the counter's maximum is the character's current score.
- **Discounts** are read as limits by rarity, so a Rare item gets no discount at Honored.

**Sidebars that were never printed**
- The chapter links to **Training** and **Mutually Hostile Factions** sidebars, but the links lead nowhere and the sidebars aren't in the published chapter. The training tracker uses the perks' own wording (30 days, what can be learned) plus your house rules: cost from settings, one training at a time, days kept when interrupted, a day counts at dawn only with the trainer, refunds for unused days of a lump fee. Hostility between rivals has no automated consequence.
- Losing a training perk doesn't remove what was learned. Rejecting a finished training ends it; start again to retry.
- **Blessing of Health and Blessing of Understanding** numbers (+2 to the ability, maximum 22) come from the Dungeon Master's Guide. Check them against your copy.

**Left as text on purpose**
- Bastion bonuses for individual characters' own bastions. The party charter's bonus is the Charter territory switch.
- Dark Talons Honored (unarmed strikes only), Gilneas Honored (+2 to skinning, which Campaign Professions rolls), Argent Dawn Friendly and Cenarion Revered (conditional Advantage).
- Perk text in the data file is a short summary of each perk, not the book's full wording.

**Technical limits**
- **Player secrecy is at the interface level, by choice.** Players' screens never show numbers or hidden factions, but Foundry sends every world setting to every player, so a player who opens the browser console could read scores, the log, hidden faction names and GM-only clocks. Ryan accepted this on 14 November 2026 (the same model as Campaign Atlas).
- A character brought back after three failed death saves starts with none.
- The award log and the transaction list keep their latest 300 entries each; older ones move to an archive setting that is written rarely. The Log tab shows the latest 150 awards and 40 transactions.
- The existing `.zip` files in your WoW folder were not rebuilt.

**Verified against sources**: scene control buttons, world time and the calendar (Foundry v14 API pages); Active Effect change format, currency, death saves, rest hook, item price and rarity (dnd5e 6.0.6 source). **Not verified in a running Foundry**: everything visual and every click.

## Checked in Foundry
**0.5.0**, 14 November 2026, same setup. With real clicks as GM: the market's Full column (set automatically from the first count, then changed by hand) and a Dawn refilling a mundane line while a rare one waited; a New clock set to roll every dawn with front news, rolling at two Dawns and writing two unposted rumors; granting the charter, adding a Roomy Forge, a Dawn that closed turn 1 unpaid (debt notice, 11 gp arrears with 10% interest, turn 2 with the Forge's upkeep, a whispered event), paying 26 gp from a character's purse, sharing the event; a new rumor typed in, posting one, and Draw one (a fast Save-then-Draw lost the new rumor until rumor and charter writes were queued); an Ending entry (+12, Scarred) and your-call tier; a bounty clock filled with + (briefing, wanted-poster rumor, clock back to 0). As the player: Charter (no events, no pay, region hidden) and Rumors (posted only, no truth) tabs, no Ending tab, and GM-only rolls showing only as "privately rolled". Dropdowns in dialogs and the tier picker were set directly.

**0.4.0:**
14 November 2026, Foundry 14.369, dnd5e 6.0.6, with WoW Book Port 1.4.0, Campaign Homebrew, Campaign Professions and Campaign Atlas active. One GM login and one player login.

**Clicked by hand:** opening the window from the toolbar; the Party tab (roster, Fallen status, starting subfaction with the starting renown box); the Award dialog (+3 Orgrimmar to the whole party: A 6, B 3, C 3, D 0 as fallen, party Friendly); Approve, Reject and Approve all on the Perks tab; the Renown tab's met eye (the faction appeared in the player's open window); the Log tab's transaction Undo; tab switching in both logins.

**Driven through the ledger's own functions** (the same ones its buttons call), with results checked: effect perks (Huojin Readiness, initiative with advantage), a Revered charm, rank-down losses waiting for approval, award undo with perks, the starting-faction bonus and its undo, negative ranks, the party renown settings, vendors, stock limits, rank locks, purchases and sales with every undo case, clocks and rolls, Dawn (24 hours, the hook, training days), training with a lump fee through to the learned language, the rivalry eras, rival loss and its undo, the bounty clock, failed death saves surviving healing, the log archive, and everything surviving a reload. The player view (tabs, rank hints with no numbers, visible clocks only, the market price list) was read from the player login.

**Not run:** making your own faction (section 14), the class-renown and Induct dialogs, Use and Request clicks on perks, a per-day training cost, and the shortcut keys. Dropdowns inside dialogs were set directly because the test browser can't drive a native dropdown.

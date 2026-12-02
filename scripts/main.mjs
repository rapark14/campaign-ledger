/**
 * Campaign Ledger: faction renown, vendors and a GM dashboard.
 * Standalone. Reads faction data from any active module that declares it; never writes to a compendium.
 */
import * as L from "./logic.mjs";
import { MODULE_ID, registerSettings, loadFactions, registry, listFactions, faction, factionName, isMet, isDerived, score, roster, activeRoster } from "./store.mjs";
import { today } from "./time.mjs";
import * as R from "./renown.mjs";
import * as M from "./market.mjs";
import * as W from "./world.mjs";
import * as T from "./training.mjs";
import { setRivalryEra, rivalryEra, effScore } from "./store.mjs";
import { CampaignLedger, awardDialog } from "./app.mjs";
import * as N from "./news.mjs";
import * as C from "./charter.mjs";
import { CharterHouse } from "./charterhouse.mjs";

/**
 * Hooks this module fires (all with Hooks.callAll):
 *   campaign-ledger.ready         ()                        Faction data is loaded and the API is usable.
 *   campaign-ledger.award         (entry)                   A renown award was applied. entry is the log record.
 *   campaign-ledger.undo          (entry)                   A log entry was undone.
 *   campaign-ledger.rankChange    ({ actorId, factionId, from, to })   actorId is null for the party's rank.
 *   campaign-ledger.perkResolved  (queueItem)               The GM approved or rejected a perk change.
 *   campaign-ledger.clockChange   (clock, previousValue)
 *   campaign-ledger.clockFilled   (clock)
 *   campaign-ledger.transaction   (transaction)
 *   campaign-ledger.trainingStart     ({ actorId, id, perkKey, option, days, ... })
 *   campaign-ledger.trainingComplete  ({ actorId, id, perkKey, option, applied, ... })   After the GM approves.
 *   campaign-ledger.rivalryEra    ({ id, era })             A rivalry's era was changed.
 *   campaign-ledger.dawn          ({ time, day, date, previous, advanced, resets, training })
 */
const HOOKS = Object.freeze({
  ready: `${MODULE_ID}.ready`, award: `${MODULE_ID}.award`, undo: `${MODULE_ID}.undo`, rankChange: `${MODULE_ID}.rankChange`,
  perkResolved: `${MODULE_ID}.perkResolved`, clockChange: `${MODULE_ID}.clockChange`, clockFilled: `${MODULE_ID}.clockFilled`,
  transaction: `${MODULE_ID}.transaction`, dawn: `${MODULE_ID}.dawn`, trainingStart: `${MODULE_ID}.trainingStart`,
  trainingComplete: `${MODULE_ID}.trainingComplete`, rivalryEra: `${MODULE_ID}.rivalryEra`
});

function findPerkData(key) {
  const [fid, pid] = String(key).split("__");
  return faction(fid)?.perks.find(p => p.id === pid) ?? null;
}

function buildApi() {
  return {
    hooks: HOOKS,
    /** Open the dashboard, optionally on a tab ("party", "renown", "perks", "market", "clocks", "log"). */
    open: tab => CampaignLedger.open(tab),
    /** Open the award dialog (GM). */
    awardDialog,
    /** award({ factionId, amount, actorIds: [ids] | "party", reason }) -> log entry (GM). */
    award: R.award,
    /** undo(logId) -> boolean (GM). */
    undo: R.undo,
    /** score(actor, factionId) -> the character's own number. effectiveScore also counts a shared rivalry era. */
    score,
    effectiveScore: effScore,
    /** rank(actor, factionId) -> { index, key, label, score }. */
    rank: R.rankOf,
    /** partyRank(factionId) -> { index, key, label }. */
    partyRank: R.partyRankOf,
    /** factions() -> [{ id, name, kind, parent, met, derived, source }]. */
    factions: () => listFactions({ archived: true }).map(f => ({ id: f.id, name: factionName(f), kind: f.kind, parent: f.parent, met: isMet(f.id),
      derived: isDerived(f), source: f.source.id })),
    faction,
    roster: () => roster().map(a => a.id),
    activeRoster: () => activeRoster().map(a => a.id),
    reloadFactions: async () => { await loadFactions(); CampaignLedger.refresh(); return registry.factions.size; },
    recheckPerks: R.recheckAll,
    clocks: {
      /** list() -> clocks. get(idOrName) -> clock. */
      list: () => foundry.utils.deepClone(W.clocks()),
      get: idOrName => foundry.utils.deepClone(W.getClock(idOrName)),
      /** change(idOrName, amount), set(idOrName, value), roll(idOrName) (GM). */
      change: (idOrName, amount) => W.changeClock(idOrName, { delta: amount }),
      set: (idOrName, value) => W.changeClock(idOrName, { set: value }),
      roll: W.rollClock,
      create: W.saveClock
    },
    /** dawn({ advance: true }) -> info (GM). */
    dawn: W.dawn,
    /** today() -> { time, day, date, clock, text }. */
    today,
    training: {
      /** state(actor) -> { active, history }. start(actor, perkKey, { type, key, label }). addDays(actor, n). cancel(actor, { refundCp, returnFavor }). */
      state: T.state,
      start: T.start,
      /** startExternal(actor, { module, trainer, label, days, costCp, payload }): training for another module (Campaign Professions). */
      startExternal: T.startExternal,
      addDays: T.addDays,
      setPresent: T.setPresent,
      cancel: T.cancel,
      choices: (actor, perkKey) => T.choices(actor, findPerkData(perkKey))
    },
    rivalries: {
      /** list() -> [{ id, label, factions, era }]. setEra(id, key). */
      list: () => registry.rivalries.map(r => ({ id: r.id, label: r.label, factions: [...r.factions], era: rivalryEra(r).key, eras: r.eras.map(e => e.key) })),
      setEra: async (id, key) => { await setRivalryEra(id, key); Hooks.callAll(HOOKS.rivalryEra, { id, era: key }); }
    },
    market: { vendors: () => foundry.utils.deepClone(M.vendors()), priceList: id => M.priceList(M.getVendor(id)), transact: M.transact, restock: M.restockAll,
      /** log(tx): add a transaction record another module made (GM), e.g. bulk materials sold. */
      log: tx => (game.user.isGM ? M.logTransaction({ id: foundry.utils.randomID(), ts: Date.now(), ...tx }) : null) },
    /** rumors: list(), save({ text, source, truth, note }), post(id), unpost(id), remove(id), draw() (GM). */
    rumors: { list: () => foundry.utils.deepClone(N.rumors()), save: N.saveRumor, post: id => N.postRumor(id, true), draw: N.drawRumor,
      /** unpost(id): take it off the board. remove(id): delete it (GM). */
      unpost: id => N.postRumor(id, false), remove: N.deleteRumor },
    /** charter(): the charter. charterEvent(): roll a charter event (GM). ending(): the ending tracker's state (GM). */
    charter: () => foundry.utils.deepClone(C.charter()),
    charterEvent: C.rollEvent,
    /** The Charter House (0.6.0): open(), and the charter's plot actions for macros (GM). */
    charterHouse: { open: () => CharterHouse.open(), buildRoom: C.buildRoom, updateRoom: C.updateRoom, addProject: C.addProject, treasury: C.treasury,
      payFromTreasury: C.payFromTreasury, savePerson: C.savePerson, saveThreat: C.saveThreat, threats: C.threats,
      stationBonus: L.stationBonus, thievesStrike: C.thievesStrike, nudgeLoyalty: C.nudgeLoyalty },
    ending: () => (game.user.isGM ? N.endingContext() : null),
    logic: L
  };
}

/* The shared UI kit (styles/ui-kit.css): any window or dialog with the class "cui-app" gets the kit's frame and root
   on its content, so the player's look (the --ui-* tokens) and the kit's buttons, fields and text apply inside it. */
if ( !globalThis.__cuiFrameHook ) {
  globalThis.__cuiFrameHook = true;
  Hooks.on("renderApplicationV2", (app, element) => {
    const el = element instanceof HTMLElement ? element : app.element;
    if ( !el?.classList?.contains("cui-app") ) return;
    el.querySelector(":scope > .window-content")?.classList.add("cui", "cui-window");
  });
}

Hooks.once("init", () => {
  registerSettings(() => { CampaignLedger.refresh(); CharterHouse.refresh(); });
  game.modules.get(MODULE_ID).api = buildApi();
});

Hooks.once("ready", async () => {
  await loadFactions();
  CampaignLedger.refresh();
  Hooks.callAll(HOOKS.ready);
});

Hooks.on("getSceneControlButtons", controls => {
  let granted = false;
  try { granted = !!C.charter().granted; } catch(err) { granted = false; }
  const tools = [
    { name: MODULE_ID, title: "Campaign Ledger", icon: "fa-solid fa-book-atlas", button: true, visible: true, onChange: () => CampaignLedger.open(), open: () => CampaignLedger.open() },
    { name: `${MODULE_ID}-charter-house`, title: "Charter House", icon: "fa-solid fa-chess-rook", button: true, visible: game.user.isGM || granted, onChange: () => CharterHouse.open(), open: () => CharterHouse.open() }
  ];
  if ( !Array.isArray(controls) ) {
    const tokens = controls.tokens ?? controls.token;
    if ( !tokens ) return;
    tokens.tools ??= {};
    for ( const t of tools ) { const { open, ...tool } = t; tool.order = Object.keys(tokens.tools).length; tokens.tools[tool.name] = tool; }
    return;
  }
  for ( const t of tools ) { const { open, ...tool } = t; controls.find(c => c.name === "token")?.tools.push({ ...tool, onClick: open }); }
});

Hooks.on("updateActor", (actor, changes, options, userId) => {
  if ( actor.type !== "character" ) return;
  W.onUpdateActor(actor, changes, options);
  CampaignLedger.refresh();
});

Hooks.on("dnd5e.restCompleted", (actor, result) => { W.onRestCompleted(actor, result); });

// Bounty hunters: a bounty clock filling (on the GM's client that changed it) sends them.
Hooks.on(HOOKS.clockFilled, clock => { if ( game.user.isGM && clock?.bountyFor ) N.onClockFilled(clock); });

for ( const hook of ["createActor", "deleteActor", "updateWorldTime", "updateUser"] ) Hooks.on(hook, () => CampaignLedger.refresh());
Hooks.on("updateSetting", s => { if ( s.key === "campaign-professions.storage" ) CharterHouse.refresh(); });
// Campaign Atlas 0.14: the spreading threat renamed or switched off.
Hooks.on("campaign-atlas.features", () => { CampaignLedger.refresh(); CharterHouse.refresh(); });
Hooks.on("house-rules-engine.threat", () => { CampaignLedger.refresh(); CharterHouse.refresh(); });

/* The collector's consequence buttons on the GM's missed-dues notice. */
Hooks.on("renderChatMessageHTML", (message, html) => {
  const box = html.querySelector(".cl-consequence");
  if ( !box ) return;
  if ( !game.user.isGM ) { box.remove(); return; }
  box.querySelectorAll("[data-cl-consequence]").forEach(b => b.addEventListener("click", async ev => {
    ev.preventDefault();
    const kind = b.dataset.clConsequence;
    const esc = foundry.utils.escapeHTML;
    let pick = {};
    if ( kind === "seize" || kind === "hireling" ) {
      const list = kind === "seize" ? C.seizable().map(r => [r.id, r.label]) : (C.charter().people ?? []).map(p => [p.id, `${p.name} (${L.LOYALTY_LABELS[L.loyalty(p)]})`]);
      if ( !list.length ) return ui.notifications.warn(kind === "seize" ? "There's no room the collector can seize." : "The charter has no hirelings.");
      const value = await foundry.applications.api.DialogV2.prompt({ classes: ["cui-app", "cui-dialog"],
        window: { title: kind === "seize" ? "Seize a room" : "A hireling leaves" },
        content: `<div class="form-group"><label>${kind === "seize" ? "Room" : "Who"}</label><select name="id"><option value="">At random</option>${list.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("")}</select></div>`,
        ok: { label: kind === "seize" ? "Seize it" : "They leave", callback: (e, button) => button.form.elements.id.value },
        rejectClose: false
      });
      if ( value === null || value === undefined ) return;
      pick = kind === "seize" ? { roomId: value || null } : { personId: value || null };
    }
    const line = await C.consequence(kind, pick);
    if ( !line ) return;
    const content = message.content.replace(/<div class="cl-consequence">[\s\S]*?<\/div>/, `<p><b>Done:</b> ${esc(String(line))}</p>`);
    await message.update({ content });
  }));
});

for ( const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"] ) {
  Hooks.on(hook, effect => { if ( effect.parent?.type === "character" ) CampaignLedger.refresh(); });
}

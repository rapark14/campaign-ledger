/**
 * The Campaign Ledger window: one dashboard for the GM, a limited view for players.
 */
import * as L from "./logic.mjs";
import { tt } from "./threat.mjs";
import {
  MODULE_ID, S, load, save, esc, registry, faction, ranksOf, discountsOf, isDerived, factionState, factionName, isMet, setFactionState,
  listFactions, subsOf, findPerk, aflag, roster, activeRoster, scoringRoster, status, STATUSES, score, partyScoreFor, rankIndexFor,
  partyRankIndex, labelFor, perkStates, negRanks, loadFactions, effScore, sharedWith, rivalryEra, setRivalryEra,
  baseRankIndexFor, basePartyRankIndex, charterFaction, charterBonus, standingEffect, opposedPairs, setAflags
} from "./store.mjs";
import * as T from "./training.mjs";
import { today } from "./time.mjs";
import * as R from "./renown.mjs";
import * as M from "./market.mjs";
import * as W from "./world.mjs";
import * as N from "./news.mjs";
import * as C from "./charter.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;
const TPL = name => `modules/${MODULE_ID}/templates/${name}.hbs`;

const RECOVERY_LABELS = { dawn: "Back at dawn", longRest: "Back on a long rest", request: "Refills with a new request", manual: "GM restores it", never: "Never returns" };

/* -------------------------------------------- */
/*  Dialog helpers                              */
/* -------------------------------------------- */

async function formDialog(title, content, { label = "Save", icon = "fa-solid fa-floppy-disk", width = 460 } = {}) {
  return DialogV2.prompt({ classes: ["cui-app", "cui-dialog"],
    window: { title },
    content: `<div class="campaign-ledger-dialog cui">${content}</div>`,
    rejectClose: false,
    position: { width },
    ok: {
      label, icon,
      callback: (event, button) => {
        const out = {};
        for ( const el of button.form.elements ) {
          if ( !el.name ) continue;
          if ( el.type === "checkbox" ) out[el.name] = el.checked;
          else if ( el.type === "radio" ) { if ( el.checked ) out[el.name] = el.value; }
          else if ( el.type === "number" ) out[el.name] = el.value === "" ? null : Number(el.value);
          else out[el.name] = el.value;
        }
        return out;
      }
    }
  });
}

async function confirm(title, html) {
  return DialogV2.confirm({ classes: ["cui-app", "cui-dialog"], window: { title }, content: `<div class="campaign-ledger-dialog cui">${html}</div>`, rejectClose: false });
}

function opts(entries, selected) {
  return entries.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(selected ?? "") ? "selected" : ""}>${esc(l)}</option>`).join("");
}

function row(label, control, hint = "") {
  return `<div class="form-group"><label>${label}</label>${control}${hint ? `<p class="hint">${hint}</p>` : ""}</div>`;
}

/** Every roll table the GM can use: the world's, then each compendium's. [[uuid, label], ...] */
async function tableChoices() {
  const out = game.tables.contents.map(t => [t.uuid, t.name]).sort((a, b) => a[1].localeCompare(b[1]));
  for ( const pack of game.packs.filter(p => p.documentName === "RollTable") ) {
    const idx = await pack.getIndex();
    for ( const e of idx ) out.push([e.uuid ?? `Compendium.${pack.collection}.RollTable.${e._id}`, `${e.name} (${pack.title})`]);
  }
  return out;
}

/** Ask for a roll table and return its results as plain objects, or null. */
async function pickTableResults(title, hint, guess) {
  const choices = await tableChoices();
  if ( !choices.length ) { ui.notifications.warn("There are no roll tables in the world or in any compendium."); return null; }
  const pre = choices.find(([, l]) => guess.test(l))?.[0];
  const d = await formDialog(title, `<p class="hint">${hint}</p>${row("Table", `<select name="table">${opts(choices, pre)}</select>`)}`, { label: "Import", icon: "fa-solid fa-file-import", width: 520 });
  if ( !d?.table ) return null;
  const table = await fromUuid(d.table);
  if ( !table ) { ui.notifications.error("That table couldn't be loaded."); return null; }
  return { name: table.name, results: table.results.contents.map(r => ({ name: r.name, description: r.description, text: r.text, weight: r.weight, flags: r.flags })) };
}

/** <optgroup>s of factions that have their own score. */
function scoredFactionOptions(selected) {
  const groups = new Map();
  for ( const f of listFactions() ) {
    if ( isDerived(f) ) continue;
    const g = f.kind === "sub" ? factionName(faction(f.parent)) : "Other factions";
    if ( !groups.has(g) ) groups.set(g, []);
    groups.get(g).push([f.id, factionName(f)]);
  }
  return [...groups.entries()].map(([g, list]) => `<optgroup label="${esc(g)}">${opts(list, selected)}</optgroup>`).join("");
}

/* -------------------------------------------- */
/*  Dialogs                                     */
/* -------------------------------------------- */

export async function awardDialog({ factionId = "", amount = 1 } = {}) {
  if ( !game.user.isGM ) return;
  const options = scoredFactionOptions(factionId);
  if ( !options ) return ui.notifications.warn("There are no factions to award renown with yet.");
  const presets = parsePresets();
  const people = roster().map(a => `<label class="cui-check cl-check"><input type="checkbox" name="actor-${a.id}"> ${esc(a.name)}${status(a) === "active" ? "" : ` <em>(${STATUSES[status(a)].toLowerCase()})</em>`}</label>`).join("");
  const content = `
    ${row("Faction", `<select name="factionId">${options}</select>`)}
    ${presets.length ? row("Size", `<select name="preset"><option value="">Custom amount (below)</option>${presets.map((p, i) => `<option value="${i}">${esc(p.name)} (${p.amount > 0 ? "+" : ""}${p.amount})</option>`).join("")}</select>`) : ""}
    ${row("Amount", `<input type="number" name="amount" value="${Number(amount) || 1}" step="1">`, "Used when Size is Custom. Negative numbers take renown away.")}
    <fieldset><legend>Recipients</legend>
      <label class="cui-check cl-check"><input type="checkbox" name="party" checked> <strong>Whole party</strong> (each active character gets the amount)</label>
      <p class="hint">Or untick it and pick characters:</p>
      <div class="cl-checks">${people || "<em>No characters on the roster.</em>"}</div>
    </fieldset>
    ${row("Reason", `<input type="text" name="reason" placeholder="Cleared the raider camp">`)}`;
  const d = await formDialog("Award renown", content, { label: "Award", icon: "fa-solid fa-award" });
  if ( !d ) return;
  const preset = d.preset !== "" && d.preset !== undefined ? presets[Number(d.preset)] : null;
  if ( preset ) {
    d.amount = preset.amount;
    d.reason = d.reason ? `${preset.name}: ${d.reason}` : preset.name;
  }
  if ( !d.amount ) return;
  const picked = Object.entries(d).filter(([k, v]) => k.startsWith("actor-") && v).map(([k]) => k.slice(6));
  if ( !d.party && !picked.length ) return ui.notifications.warn("Pick at least one character, or tick Whole party.");
  const actorIds = await checkRivals(d.factionId, d.amount, d.party ? "party" : picked);
  if ( !actorIds ) return;
  return R.award({ factionId: d.factionId, amount: d.amount, actorIds, reason: d.reason });
}

/**
 * The book: a character can't increase their Renown Score with both factions of an exclusive pair (Explorers'
 * League and Reliquary). Ask before raising renown for someone who already has renown with the rival.
 * @returns {Promise<string[]|"party"|null>} who to award, or null to cancel
 */
export async function checkRivals(factionId, amount, actorIds) {
  const f = faction(factionId);
  const rival = (f?.exclusiveWith ?? []).map(faction).filter(Boolean);
  if ( !rival.length || amount <= 0 ) return actorIds;
  const targets = actorIds === "party" ? activeRoster() : actorIds.map(id => game.actors.get(id)).filter(Boolean);
  const clash = targets.filter(a => rival.some(r => score(a, r.id) > 0));
  if ( !clash.length ) return actorIds;
  const choice = await DialogV2.wait({ classes: ["cui-app", "cui-dialog"],
    window: { title: "Rival faction" }, rejectClose: false, position: { width: 460 },
    content: `<div class="campaign-ledger-dialog cui"><p>${clash.map(a => `<strong>${esc(a.name)}</strong>`).join(", ")} already ${clash.length === 1 ? "has" : "have"} renown with ${rival.map(r => esc(factionName(r))).join(" / ")}. The book says a character can't increase their Renown Score with both.</p></div>`,
    buttons: [
      { action: "skip", label: clash.length === targets.length ? "Award nobody" : "Skip them", icon: "fa-solid fa-user-slash", default: true },
      { action: "all", label: "Award anyway", icon: "fa-solid fa-award" },
      { action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark" }
    ]
  });
  if ( choice === "all" ) return actorIds;
  if ( choice !== "skip" ) return null;
  const keep = targets.filter(a => !clash.includes(a)).map(a => a.id);
  return keep.length ? keep : null;
}

/** Award sizes from the setting: [{ name, amount }]. */
export function parsePresets() {
  const out = [];
  for ( const part of String(S("awardPresets") ?? "").split(",") ) {
    const i = part.lastIndexOf(":");
    const name = i > 0 ? part.slice(0, i).trim() : "";
    const amount = Math.round(Number(part.slice(i + 1)));
    if ( name && Number.isFinite(amount) && amount !== 0 ) out.push({ name, amount });
  }
  return out;
}

/**
 * Bring a new or replacement character into the party's standing. Pre-filled with half the party's score for
 * each faction the party has met; the GM edits the numbers before anything is applied.
 */
async function inductDialog(actor) {
  const met = listFactions().filter(f => !isDerived(f) && isMet(f.id));
  if ( !met.length ) return ui.notifications.info("The party hasn't met any factions yet, so there is nothing to share.");
  const rows = met.map(f => {
    const have = score(actor, f.id);
    const party = partyScoreFor(f.id);
    const suggest = Math.max(have, Math.floor(party / 2));
    return `<tr><td>${esc(factionName(f))}</td><td>${party}</td><td>${have}</td><td><input type="number" name="set-${f.id}" value="${suggest}" step="1"></td></tr>`;
  }).join("");
  const content = `<p>Set <strong>${esc(actor.name)}</strong>'s renown with the factions the party has met. The suggestion is half the party's score, never lower than what they already have. Each change is logged as "Joined the party" and can be undone.</p>
    <table class="cui-table cl-table"><thead><tr><th>Faction</th><th>Party</th><th>Now</th><th>Set to</th></tr></thead><tbody>${rows}</tbody></table>`;
  const d = await formDialog(`Induct: ${actor.name}`, content, { label: "Apply", icon: "fa-solid fa-handshake", width: 520 });
  if ( !d ) return;
  let n = 0;
  for ( const f of met ) {
    const target = d[`set-${f.id}`];
    if ( target === null || target === undefined ) continue;
    const delta = Math.round(target) - score(actor, f.id);
    if ( !delta ) continue;
    await R.award({ factionId: f.id, amount: delta, actorIds: [actor.id], reason: "Joined the party", quiet: true });
    n++;
  }
  if ( n ) await R.say(`<p><strong>${esc(actor.name)}</strong> takes up the party's standing with ${n} faction${n === 1 ? "" : "s"}.</p>`, { gmOnly: true });
}

async function trainDialog(actor, perkKey) {
  const { faction: f, perk } = findPerk(perkKey);
  if ( !perk?.training ) return;
  const c = T.choices(actor, perk);
  const opts = [];
  c.options.forEach((o, i) => opts.push([`opt-${i}`, `${o.label} (${T.TYPE_LABELS[o.type]})`]));
  if ( c.anyLanguage ) opts.push(["anylang", "A language (type its name below)"]);
  c.tools.forEach(o => opts.push([`tool-${o.key}`, `${o.label} (tool proficiency)`]));
  if ( !opts.length ) return ui.notifications.info(`${actor.name} already knows everything ${perk.name} can teach.`);
  const content = `
    <p><strong>${esc(actor.name)}</strong> trains with ${esc(factionName(f))} for ${perk.training.days} days.${perk.training.consumesUse ? " This uses one favor." : ""}</p>
    ${row("Learn", `<select name="pick">${opts.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("")}</select>`)}
    ${c.anyLanguage ? row("Language name", `<input type="text" name="language" placeholder="Taur-ahe">`, "Only for \"A language\". A name the system knows (Elvish, Dwarvish...) is added as that language; anything else goes in the custom list.") : ""}
    <p class="hint">Cost: ${esc(T.costLabel())}. Days count while the character is with their trainer; they are kept if training is interrupted.</p>`;
  const d = await formDialog(`Training: ${perk.name}`, content, { label: "Start training", icon: "fa-solid fa-graduation-cap" });
  if ( !d?.pick ) return;
  let option;
  if ( d.pick.startsWith("opt-") ) option = c.options[Number(d.pick.slice(4))];
  else if ( d.pick.startsWith("tool-") ) option = c.tools.find(o => o.key === d.pick.slice(5));
  else {
    const name = String(d.language ?? "").trim();
    if ( !name ) return ui.notifications.warn("Type the language's name.");
    option = { type: "language", key: languageKey(name), label: name };
  }
  return T.start(actor, perkKey, option);
}

/** A system language key for a typed name, or "" for a custom language. */
function languageKey(name) {
  const want = name.toLowerCase();
  const walk = (obj) => {
    for ( const [key, v] of Object.entries(obj ?? {}) ) {
      const label = typeof v === "string" ? v : v?.label;
      if ( key === want || (label && game.i18n.localize(label).toLowerCase() === want) ) return key;
      const inner = typeof v === "object" ? walk(v.children) : null;
      if ( inner ) return inner;
    }
    return null;
  };
  const found = walk(CONFIG.DND5E?.languages);
  return found && !["standard", "exotic"].includes(found) ? found : "";
}

async function homeDialog(actor) {
  const parents = listFactions().filter(f => isDerived(f) && subsOf(f.id).length);
  if ( !parents.length && !listFactions().some(f => f.classBonus) ) return ui.notifications.info("No factions with subfactions are loaded.");
  const home = aflag(actor, "home", {});
  const start = registry.startingRenown;
  const classFactions = listFactions().filter(f => f.classBonus);
  const given = aflag(actor, "classBonus", {});
  const log = S("log");
  const content = `
    <p>A character's starting subfaction gains bonus renown the first time they reach each rank with another subfaction on the same side (book rule).</p>
    ${parents.map(p => row(esc(factionName(p)), `<select name="home-${p.id}">${opts([["", "None"], ...subsOf(p.id).map(s => [s.id, factionName(s)])], home[p.id])}</select>`)).join("")}
    ${start ? `<label class="cui-check cl-check"><input type="checkbox" name="starting"> Also award the starting renown (${start}) with each newly chosen subfaction</label>` : ""}
    ${classFactions.length ? `<fieldset><legend>Class renown (book)</legend>${classFactions.map(f => {
      const got = given[f.id] && !log.find(e => e.id === given[f.id])?.undone && log.some(e => e.id === given[f.id]);
      return `<label class="cui-check cl-check"><input type="checkbox" name="class-${f.id}" ${got ? "checked disabled" : ""}> ${esc(f.classBonus.label)}: +${f.classBonus.amount} with ${esc(factionName(f))}${got ? " (given; undo it in the Log)" : ""}</label>`;
    }).join("")}</fieldset>` : ""}`;
  const d = await formDialog(`Starting faction: ${actor.name}`, content);
  if ( !d ) return;
  for ( const f of classFactions ) {
    if ( !d[`class-${f.id}`] ) continue;
    const entry = await R.award({ factionId: f.id, amount: f.classBonus.amount, actorIds: [actor.id], reason: `Class renown: ${f.classBonus.label}` });
    if ( entry ) await setAflags(actor, { classBonus: { ...aflag(actor, "classBonus", {}), [f.id]: entry.id } });
  }
  for ( const p of parents ) {
    const next = d[`home-${p.id}`] ?? "";
    if ( next !== (home[p.id] ?? "") ) await R.setHome(actor, p.id, next, { starting: !!d.starting });
  }
}

async function factionDialog(f = null) {
  const custom = !f || f.source.kind === "custom";
  const st = f ? factionState(f.id) : { met: false, alias: "", archived: false };
  const ranks = f ? ranksOf(f) : registry.ranks;
  const raw = f && custom ? (S("customFactions").find(c => c.id === f.id) ?? {}) : {};
  const parents = listFactions({ archived: true }).filter(p => isDerived(p) && p.id !== f?.id).map(p => [p.id, factionName(p)]);
  const disc = Object.fromEntries((raw.discounts ?? []).map(d => [d.rank, d.percent]));
  let content;
  if ( custom ) {
    content = `
      ${row("Name", `<input type="text" name="name" value="${esc(raw.name ?? "")}" placeholder="The Dustwatch">`)}
      ${row("Type", `<select name="kind">${opts([["standalone", "Standalone faction"], ["sub", "Subfaction of..."], ["parent", "Parent (no score; perks from its subfactions)"]], raw.kind ?? "standalone")}</select>`)}
      ${row("Parent", `<select name="parent">${opts([["", "None"], ...parents], raw.parent)}</select>`, "Only used for a subfaction.")}
      ${row("Description", `<input type="text" name="description" value="${esc(raw.description ?? "")}">`)}
      <fieldset><legend>Vendor discount by party rank (%)</legend>
        <div class="cl-grid">${ranks.map(r => `<label>${esc(r.label)} <input type="number" name="disc-${r.key}" value="${disc[r.key] ?? ""}" min="0" max="100" placeholder="0"></label>`).join("")}</div>
        <p class="hint">Leave all blank to use the loaded book discounts.</p>
      </fieldset>
      <div class="form-group stacked"><label>Perks, one per line: Rank | Name | Text | extra</label>
        <textarea name="perks" rows="6" placeholder="Friendly | Safe Passage | The rangers escort you through the pass.&#10;Honored | Scout's Eye | Reroll one Survival check. | uses 1 dawn">${esc(L.formatPerkLines(raw.perks ?? [], ranks))}</textarea>
        <p class="hint">extra is optional: <code>request</code>, or <code>uses 2 dawn</code> (dawn, longRest, manual, never). For a parent, perks unlock when any subfaction reaches the rank. Numeric bonuses (Active Effects) need a data file; see the README.</p>
      </div>`;
  } else {
    content = `
      <p><strong>${esc(f.name)}</strong> comes from ${esc(f.source.label)}. Its ranks and perks are read from that module; here you can rename or hide it for this world.</p>
      ${f.description ? `<p class="hint">${esc(f.description)}</p>` : ""}
      ${f.notes.length ? `<ul class="hint">${f.notes.map(n => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
      ${row("Name in this world", `<input type="text" name="alias" value="${esc(st.alias)}" placeholder="${esc(f.name)}">`, "Blank uses the original name.")}
      <details><summary>Perks (${f.perks.length})</summary><ul class="cl-perk-ref">${f.perks.map(p => `<li><strong>${esc(labelForPerk(p, ranks))}: ${esc(p.name)}.</strong> ${esc(p.text)}${p.note ? ` <em>${esc(p.note)}</em>` : ""}</li>`).join("")}</ul></details>`;
  }
  content += `
    <label class="cui-check cl-check"><input type="checkbox" name="met" ${st.met ? "checked" : ""}> The party has met this faction (players can see it)</label>
    <label class="cui-check cl-check"><input type="checkbox" name="archived" ${st.archived ? "checked" : ""}> Archived (hidden from lists; scores are kept)</label>`;
  const d = await formDialog(f ? `Faction: ${factionName(f)}` : "New faction", content, { width: 560 });
  if ( !d ) return;
  let id = f?.id;
  if ( custom ) {
    if ( !String(d.name ?? "").trim() ) return ui.notifications.warn("A faction needs a name.");
    const list = load("customFactions");
    id ??= `c-${foundry.utils.randomID(8).toLowerCase()}`;
    const kind = d.kind === "sub" && !d.parent ? "standalone" : d.kind;
    const discounts = ranks.map(r => ({ rank: r.key, percent: Number(d[`disc-${r.key}`]) || 0 })).filter(x => x.percent > 0);
    let perks = L.parsePerkLines(d.perks, ranks);
    if ( kind === "parent" ) perks = perks.map(p => ({ ...p, prereq: { anySub: ranks.find(r => r.key === p.rank).min } }));
    const data = { id, name: d.name.trim(), kind, parent: kind === "sub" ? d.parent : "", description: d.description ?? "", perks };
    if ( discounts.length ) data.discounts = discounts;
    const i = list.findIndex(c => c.id === id);
    if ( i >= 0 ) list[i] = data;
    else list.push(data);
    await save("customFactions", list);
    await loadFactions();
  }
  await setFactionState(id, { met: !!d.met, archived: !!d.archived, alias: custom ? "" : String(d.alias ?? "").trim() });
  if ( custom ) await R.recheckAll();
}

function opposedLabel() {
  return opposedPairs().map(([a, b]) => `${factionName(faction(a))} and ${factionName(faction(b))}`).join("; ");
}

function labelForPerk(perk, ranks) {
  return ranks.find(r => r.key === perk.rank)?.label ?? perk.rank;
}

async function clockDialog(clock = null) {
  const c = clock ?? { name: "", size: 6, playerVisible: false, formula: "1d6", bands: "", note: "", rollEvery: 0, news: false, endingWeight: 0 };
  const content = `
    ${row("Name", `<input type="text" name="name" value="${esc(c.name)}" placeholder="The war front">`)}
    ${row("Segments", `<input type="number" name="size" value="${c.size}" min="1" max="60">`)}
    <label class="cui-check cl-check"><input type="checkbox" name="playerVisible" ${c.playerVisible ? "checked" : ""}> Players can see this clock</label>
    ${row("Roll", `<input type="text" name="formula" value="${esc(c.formula)}">`, "Dice for the clock's Roll button.")}
    ${row("Roll outcomes", `<input type="text" name="bands" value="${esc(c.bands)}" placeholder="1-2:-1, 3-5:0, 6:+1">`, "Optional. Each range moves the clock by its step. Leave blank to add the roll's total.")}
    ${row("Note", `<input type="text" name="note" value="${esc(c.note)}" placeholder="GM only">`)}
    ${row("Roll at dawn every", `<input type="number" name="rollEvery" value="${Number(c.rollEvery) || 0}" min="0" step="1">`, "Days (dawns). 0 = only when you press Roll. A war front, for example: 7, with outcomes 1-2:-1, 3-5:0, 6:+1.")}
    <label class="cui-check cl-check"><input type="checkbox" name="news" ${c.news ? "checked" : ""}> Each roll writes front news to the rumor board (unposted, for you to post)</label>
    ${row("Counts toward the ending", `<input type="number" name="endingWeight" value="${Number(c.endingWeight) || 0}" step="0.5">`, "Points per filled segment on the Ending tab. 0 = doesn't count.")}`;
  const d = await formDialog(clock ? `Clock: ${clock.name}` : "New clock", content);
  if ( !d ) return;
  d.rollEvery = Math.max(0, Math.round(Number(d.rollEvery) || 0));
  d.endingWeight = Number(d.endingWeight) || 0;
  // A clock newly set to roll at dawn starts counting from today.
  if ( d.rollEvery && !(clock?.rollEvery) ) d.lastRolled = Number(S("dawnCount")) || 0;
  if ( d.bands && !L.parseBands(d.bands).length ) ui.notifications.warn("The roll outcomes couldn't be read, so the roll's total will be added. Use the form 1-2:-1, 3-5:0, 6:+1.");
  return W.saveClock({ ...d, id: clock?.id });
}

async function tradeDialog(vendor, actor, mode) {
  let rows;
  let lines;
  if ( mode === "buy" ) {
    lines = M.priceList(vendor).lines;
    if ( !lines.length ) return ui.notifications.info(`${vendor.name} has no stock.`);
    rows = lines.map(l => `<tr class="${l.locked || l.soldOut ? "cl-dim" : ""}"><td>${esc(l.name)}${l.locked ? ` <em>(needs ${esc(l.requiredLabel)})</em>` : ""}${l.soldOut ? " <em>(sold out)</em>" : ""}</td>
      <td>${l.finalLabel}</td><td>${l.qtyLabel === "" ? "∞" : l.qtyLabel}</td>
      <td><input type="number" name="q-${l.id}" value="0" min="0" ${l.qtyLabel === "" ? "" : `max="${l.qty}"`} ${l.locked || l.soldOut ? "disabled" : ""}></td></tr>`).join("");
  } else {
    lines = M.sellList(vendor, actor);
    if ( !lines.length ) return ui.notifications.info(`${actor.name} has nothing ${vendor.name} will buy.`);
    rows = lines.map(l => `<tr><td>${esc(l.name)}</td><td>${l.unitLabel}</td><td>${l.have}</td>
      <td><input type="number" name="q-${l.id}" value="0" min="0" max="${l.have}"></td></tr>`).join("");
  }
  const wealth = L.formatCp(L.walletCp(actor.system.currency, M.coinValues()));
  const title = mode === "buy" ? `${actor.name} buys from ${vendor.name}` : `${actor.name} sells to ${vendor.name}`;
  const content = `<p>${esc(actor.name)} carries <strong>${wealth}</strong>.${mode === "sell" ? ` ${esc(vendor.name)} pays ${Math.round(vendor.sellRate * 100)}% of an item's price.` : ""}</p>
    <table class="cui-table cl-table"><thead><tr><th>Item</th><th>${mode === "buy" ? "Price each" : "Pays each"}</th><th>${mode === "buy" ? "Stock" : "Carried"}</th><th>Qty</th></tr></thead><tbody>${rows}</tbody></table>`;
  const d = await formDialog(title, content, { label: "Review", icon: "fa-solid fa-scale-balanced", width: 560 });
  if ( !d ) return;
  const key = mode === "buy" ? "stockId" : "itemId";
  const picked = lines.map(l => ({ [key]: l.id, qty: Math.floor(Number(d[`q-${l.id}`]) || 0), name: l.name, unit: mode === "buy" ? l.finalCp : l.unitCp }))
    .filter(l => l.qty > 0);
  if ( !picked.length ) return;
  const total = picked.reduce((s, l) => s + (l.unit * l.qty), 0);
  const ok = await confirm(title, `<ul>${picked.map(l => `<li>${l.qty} × ${esc(l.name)}: ${L.formatCp(l.unit * l.qty)}</li>`).join("")}</ul>
    <p><strong>Total: ${L.formatCp(total)}</strong> ${mode === "buy" ? "taken from" : "paid to"} ${esc(actor.name)} (carries ${wealth}).</p>`);
  if ( !ok ) return;
  return M.transact({ vendorId: vendor.id, actorId: actor.id, mode, lines: picked });
}

/* -------------------------------------------- */
/*  The window                                  */
/* -------------------------------------------- */

export class CampaignLedger extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "campaign-ledger-app",
    classes: ["campaign-ledger", "cui-app"],
    window: { title: "Campaign Ledger", icon: "fa-solid fa-book-atlas", resizable: true },
    position: { width: 860, height: 680 },
    actions: {
      switchTab: CampaignLedger.onTab,
      dawn: CampaignLedger.onDawn,
      setDay: CampaignLedger.onSetDay,
      award: CampaignLedger.onAward,
      quickAward: CampaignLedger.onQuickAward,
      toggleMet: CampaignLedger.onToggleMet,
      editFaction: CampaignLedger.onEditFaction,
      newFaction: CampaignLedger.onNewFaction,
      deleteFaction: CampaignLedger.onDeleteFaction,
      recheck: CampaignLedger.onRecheck,
      reloadData: CampaignLedger.onReloadData,
      undo: CampaignLedger.onUndo,
      undoTx: CampaignLedger.onUndoTx,
      downloadLog: CampaignLedger.onDownloadLog,
      approve: CampaignLedger.onApprove,
      reject: CampaignLedger.onReject,
      approveAll: CampaignLedger.onApproveAll,
      usePerk: CampaignLedger.onUsePerk,
      unusePerk: CampaignLedger.onUnusePerk,
      requestPerk: CampaignLedger.onRequestPerk,
      releasePerk: CampaignLedger.onReleasePerk,
      setHome: CampaignLedger.onSetHome,
      addToRoster: CampaignLedger.onAddToRoster,
      removeFromRoster: CampaignLedger.onRemoveFromRoster,
      deathPip: CampaignLedger.onDeathPip,
      clearDeath: CampaignLedger.onClearDeath,
      clearAllDeath: CampaignLedger.onClearAllDeath,
      openSheet: CampaignLedger.onOpenSheet,
      newVendor: CampaignLedger.onNewVendor,
      deleteVendor: CampaignLedger.onDeleteVendor,
      removeStock: CampaignLedger.onRemoveStock,
      refreshStock: CampaignLedger.onRefreshStock,
      trade: CampaignLedger.onTrade,
      newClock: CampaignLedger.onNewClock,
      editClock: CampaignLedger.onEditClock,
      deleteClock: CampaignLedger.onDeleteClock,
      clockSegment: CampaignLedger.onClockSegment,
      clockStep: CampaignLedger.onClockStep,
      clockApply: CampaignLedger.onClockApply,
      clockRoll: CampaignLedger.onClockRoll,
      trainStart: CampaignLedger.onTrainStart,
      trainDay: CampaignLedger.onTrainDay,
      trainCancel: CampaignLedger.onTrainCancel,
      unlearn: CampaignLedger.onUnlearn,
      induct: CampaignLedger.onInduct,
      grantCharter: CampaignLedger.onGrantCharter,
      addFacility: CampaignLedger.onAddFacility,
      removeFacility: CampaignLedger.onRemoveFacility,
      payCharter: CampaignLedger.onPayCharter,
      rollCharterEvent: CampaignLedger.onRollCharterEvent,
      shareCharterEvent: CampaignLedger.onShareCharterEvent,
      editCharterEvents: CampaignLedger.onEditCharterEvents,
      openCharterHouse: () => import("./charterhouse.mjs").then(m => m.CharterHouse.open()),
      newRumor: CampaignLedger.onNewRumor,
      editRumor: CampaignLedger.onEditRumor,
      deleteRumor: CampaignLedger.onDeleteRumor,
      postRumor: CampaignLedger.onPostRumor,
      unpostRumor: CampaignLedger.onUnpostRumor,
      drawRumor: CampaignLedger.onDrawRumor,
      importRumors: CampaignLedger.onImportRumors,
      loadCharterEvents: CampaignLedger.onLoadCharterEvents,
      addEndingEntry: CampaignLedger.onAddEndingEntry,
      editCharterIdentity: CampaignLedger.onEditCharterIdentity,
      openProfessions: () => game.modules.get("campaign-professions")?.api?.open?.(),
      removeEndingEntry: CampaignLedger.onRemoveEndingEntry
    }
  };

  static PARTS = {
    header: { template: TPL("header") },
    overview: { template: TPL("overview"), scrollable: [""] },
    party: { template: TPL("party"), scrollable: [""] },
    renown: { template: TPL("renown"), scrollable: [""] },
    perks: { template: TPL("perks"), scrollable: [""] },
    market: { template: TPL("market"), scrollable: [""] },
    clocks: { template: TPL("clocks"), scrollable: [""] },
    charter: { template: TPL("charter"), scrollable: [""] },
    rumors: { template: TPL("rumors"), scrollable: [""] },
    ending: { template: TPL("ending"), scrollable: [""] },
    log: { template: TPL("log"), scrollable: [""] },
    professions: { template: TPL("professions"), scrollable: [""] }
  };

  static instance = null;

  /** Tabs merged in 0.9.0: links to the old ones (the Hearth's, chat cards') still land in the right place. */
  static TAB_ALIASES = { renown: "factions", perks: "factions", clocks: "world", rumors: "world", log: "records", ending: "records", professions: "overview" };

  static open(tab = null) {
    this.instance ??= new this();
    if ( tab ) this.instance.tab = CampaignLedger.TAB_ALIASES[tab] ?? tab;
    this.instance.render({ force: true });
    return this.instance;
  }

  static refresh = foundry.utils.debounce(() => {
    const app = CampaignLedger.instance;
    if ( app?.rendered ) app.render();
  }, 80);

  tab = null;
  vendorId = null;
  customerId = null;
  showArchived = false;
  onlyInPlay = false;

  /* ------------------ Context ------------------ */

  async _prepareContext(options) {
    const isGM = game.user.isGM;
    const prof = isGM ? W.professionsPanel() : null;
    const granted = !!C.charter().granted;
    // Tabs (0.9.0): an Overview first, and related parts share a tab: Factions (renown + perks), World (clocks +
    // rumors), Records (log + ending). [id, label, icon, parts]
    const defs = isGM
      ? [["overview", "Overview", "fa-gauge", ["overview"]], ["party", "Party", "fa-users", ["party"]], ["factions", "Factions", "fa-flag", ["renown", "perks"]],
        ["market", "Market", "fa-store", ["market"]], ["charter", "Charter", "fa-landmark", ["charter"]], ["world", "Clocks & rumors", "fa-clock", ["clocks", "rumors"]],
        ["records", "Records", "fa-list", ["log", "ending"]]]
      : [["overview", "Overview", "fa-gauge", ["overview"]], ["factions", "Factions", "fa-flag", ["renown", "perks"]], ["market", "Market", "fa-store", ["market"]],
        ...(granted ? [["charter", "Charter", "fa-landmark", ["charter"]]] : []), ["world", "Clocks & rumors", "fa-clock", ["clocks", "rumors"]]];
    this.tab = CampaignLedger.TAB_ALIASES[this.tab] ?? this.tab;
    if ( !defs.some(d => d[0] === this.tab) ) this.tab = defs[0][0];
    const pending = isGM ? S("queue").filter(q => q.status === "pending").length : 0;
    const now = today();
    const activeParts = new Set(defs.find(d => d[0] === this.tab)[3]);
    const ctx = {
      isGM, date: now, hasDay: now.day !== null, pendingCount: pending, hasPending: pending > 0,
      tabs: defs.map(([id, label, icon]) => ({ id, label, icon, active: id === this.tab, badge: id === "factions" && pending ? pending : "" })),
      show: Object.fromEntries(Object.keys(CampaignLedger.PARTS).filter(k => k !== "header").map(k => [k, activeParts.has(k)])),
      problems: isGM ? registry.problems : [], noData: isGM && !registry.sources.length && !registry.factions.size
    };
    if ( ctx.show.overview ) ctx.ov = this.#overviewContext(isGM);
    if ( ctx.show.party ) Object.assign(ctx, this.#partyContext());
    if ( ctx.show.renown ) Object.assign(ctx, isGM ? this.#renownContext() : this.#playerRenownContext());
    if ( ctx.show.perks ) Object.assign(ctx, this.#perksContext(isGM));
    if ( ctx.show.market ) Object.assign(ctx, isGM ? this.#marketContext() : this.#playerMarketContext());
    if ( ctx.show.clocks ) Object.assign(ctx, this.#clocksContext(isGM));
    if ( ctx.show.log ) Object.assign(ctx, this.#logContext());
    if ( ctx.show.charter ) {
      Object.assign(ctx, C.charterContext(isGM));
      if ( isGM ) ctx.charterPayers = activeRoster().map(a => ({ id: a.id, name: a.name, wealth: L.formatCp(L.walletCp(a.system.currency, M.coinValues())) }));
    }
    if ( ctx.show.rumors ) {
      const list = N.visibleRumors(isGM).map(r => ({ ...r, truthLabel: N.TRUTH[r.truth] ?? "Unsure" }));
      Object.assign(ctx, { rumorList: list, hasRumors: list.length > 0, rumorPool: N.rumors().filter(r => !r.posted).length,
        rumorPosted: N.rumors().filter(r => r.posted).length });
    }
    if ( ctx.show.ending && isGM ) Object.assign(ctx, N.endingContext());
    if ( ctx.show.professions ) ctx.professions = prof;
    return ctx;
  }

  /** The Overview tab: the charter at a glance, the party, professions, and what needs the GM. Every number has a tooltip. */
  #overviewContext(isGM) {
    const gp = cp => L.formatCp(Math.round(Number(cp) || 0));
    const alerts = [];
    const out = { alerts };
    const c = C.charter();
    if ( c.granted ) {
      const now = Number(S("dawnCount")) || 0;
      const income = L.charterIncomeCp(c), upkeep = L.charterUpkeepCp(c), tax = Math.round((Number(c.taxGp) || 0) * 100);
      const net = income - upkeep - tax;
      const open = (c.turns ?? []).find(t => t.open);
      const days = open ? Math.max(0, open.dueDawn - now) : null;
      const due = L.amountDue(c);
      const book = (c.book ?? []).slice(-6);
      const before = book.length > 1 ? Number(book[0].balanceCp) - Number(book[0].cp || 0) : null;
      const delta = before === null ? null : (Number(c.treasuryCp) || 0) - before;
      const people = c.people ?? [];
      const bitter = people.filter(L.disloyal);
      const lowest = people.length ? Math.min(...people.map(L.loyalty)) : null;
      const threats = C.threats().filter(k => isGM || k.playerVisible).filter(k => !k.archived);
      const near = threats.filter(k => (Number(k.value) || 0) >= (Number(k.size) || 6) - 1);
      const building = (c.facilities ?? []).filter(f => f.state === "building").map(f => f.name);
      const projects = (c.projects ?? []).filter(p => !p.done && p.status !== "done").map(p => p.name ?? p.label ?? "Project");
      const streak = L.missStreak(c.turns);
      out.charter = {
        name: c.name || "The charter", crest: c.crest || "", color: c.crestColor || "#8a1c1c",
        sub: [c.grantedDate ? `granted ${c.grantedDate}` : "", `bastion turn every ${c.turnDays} days`].filter(Boolean).join(" · "),
        treasury: gp(c.treasuryCp), treasuryTip: "Coin in the charter's treasury. Rooms' income goes in; dues, projects and wages can be paid from it.",
        trend: delta === null || !delta ? "" : `${delta > 0 ? "+" : "−"}${gp(Math.abs(delta))}`, trendClass: delta > 0 ? "cl-good" : "cl-bad",
        income: gp(income), tax: gp(tax), upkeep: gp(upkeep), costs: gp(tax + upkeep), turnDays: c.turnDays,
        net: `${net < 0 ? "−" : "+"}${gp(Math.abs(net))}`, netBad: net < 0,
        turn: !open ? "No turn open" : open.paid ? `Paid · ends in ${days} day${days === 1 ? "" : "s"}` : `${gp(due)} due ${days ? `in ${days} day${days === 1 ? "" : "s"}` : "today"}`,
        turnTip: open ? `Bastion turn ${open.n}: tax and upkeep fall due at dawn on day ${open.dueDawn}.` : "The next turn opens at dawn.",
        hirelings: people.length ? `${people.length}${bitter.length ? ` · ${bitter.length} bitter` : lowest !== null ? ` · ${L.LOYALTY_LABELS[lowest].toLowerCase()} at worst` : ""}` : "",
        hirelingTip: "Loyalty drops when wages go unpaid; bitter hirelings may help thieves or leave.",
        threats: threats.length ? `${threats.length}${near.length ? ` · ${near.length} about to strike` : ""}` : "", threatDanger: near.length > 0,
        underway: [...building, ...projects].slice(0, 3).join(", ") + ([...building, ...projects].length > 3 ? "…" : "")
      };
      if ( c.arrearsCp ) alerts.push({ level: "bad", icon: "fa-triangle-exclamation", text: `The charter owes ${gp(c.arrearsCp)} in arrears.`, tab: "charter", go: "Pay" });
      if ( streak >= 1 && due > 0 ) alerts.push({ level: streak >= 2 ? "bad" : "warn", icon: "fa-scroll", text: streak >= 2 ? `Dues missed ${streak} turns running: the collector may seize property.` : "Last turn's dues were missed.", tab: "charter", go: "Charter" });
      if ( open && !open.paid && days !== null && days <= 1 ) alerts.push({ level: "warn", icon: "fa-coins", text: `${gp(due)} in dues falls due ${days ? "tomorrow" : "today"}${c.autoPay && Number(c.treasuryCp) < due ? ", and the treasury can't cover it" : ""}.`, tab: "charter", go: "Charter" });
      if ( bitter.length && isGM ) alerts.push({ level: "warn", icon: "fa-face-angry", text: `${bitter.map(p => p.name).join(", ")} ${bitter.length === 1 ? "is" : "are"} bitter about unpaid wages.` });
      for ( const k of near ) alerts.push({ level: "bad", icon: "fa-skull", text: `${k.name} is about to strike (${k.value} of ${k.size}).` });
    }
    // The party.
    const party = W.partyStatus().map(m => {
      const tr = T.summary(game.actors.get(m.id));
      return { ...m, down: m.hp <= 0 || m.status !== "active", training: tr ? `${tr.label} ${tr.done}/${tr.days}` : "" };
    });
    out.party = party;
    const down = party.filter(m => m.hp <= 0).length;
    out.partySub = party.length ? `${party.length} on the roster${down ? ` · ${down} down` : ""}` : "";
    for ( const m of party ) if ( m.deathFails >= 2 ) alerts.push({ level: "bad", icon: "fa-heart-crack", text: `${m.name} has ${m.deathFails} failed death saves.` });
    // Professions (Campaign Professions 0.x with its overview API).
    const prof = game.modules.get("campaign-professions");
    if ( prof?.active && prof.api?.overview ) {
      out.professions = party.map(m => prof.api.overview(m.id)).filter(Boolean).map(o => ({
        name: o.name, profs: o.profs, recipes: o.recipes.length, oneRecipe: o.recipes.length === 1, craftable: o.craftable,
        readyNames: o.recipes.filter(r => r.ready).slice(0, 3).map(r => r.name).join(", "),
        craftTip: o.recipes.filter(r => !r.ready).slice(0, 4).map(r => `${r.name}: needs ${r.missing.join(", ")}`).join("\n") || "Everything known can be made now.",
        materials: Object.entries(o.materials).map(([k, v]) => `${k} ${v}`).join(", "), haul: o.haul ? `${o.haul.used}/${o.haul.cap} carried` : "",
        reagents: o.reagents, oneReagent: o.reagents === 1 }));
    }
    if ( isGM ) {
      const clocks = W.clocks().filter(k => !k.archived && !k.charterThreat && (Number(k.value) || 0) >= (Number(k.size) || 6) - 1);
      out.gm = { approvals: S("queue").filter(q => q.status === "pending").length, clocks: clocks.map(k => `${k.name} (${k.value}/${k.size})`).join(", "),
        rumorPool: N.rumors().filter(r => !r.posted).length, rumorPosted: N.rumors().filter(r => r.posted).length };
      if ( out.gm.approvals ) alerts.push({ level: "info", icon: "fa-inbox", text: `${out.gm.approvals} perk request${out.gm.approvals === 1 ? "" : "s"} waiting for you.`, tab: "factions", go: "Review" });
    }
    return out;
  }

  static async onEditCharterIdentity() {
    if ( !game.user.isGM ) return;
    const c = C.charter();
    const content = `<div class="form-group"><label>Name</label><input type="text" name="name" value="${esc(c.name || "")}"></div>
      <div class="form-group"><label>Crest image</label><div class="form-fields"><input type="text" name="crest" value="${esc(c.crest || "")}" placeholder="An image path, or leave blank for a shield">
        <button class="cui-btn" type="button" data-pick-crest title="Browse"><i class="fa-solid fa-folder-open"></i></button></div></div>
      <div class="form-group"><label>Crest colour</label><input type="color" name="color" value="${esc(c.crestColor || "#8a1c1c")}"></div>
      <p class="hint">Shown on the Ledger's overview, the Charter House and the Hearth.</p>`;
    const data = await foundry.applications.api.DialogV2.prompt({ classes: ["cui-app", "cui-dialog"], window: { title: "The charter's name and crest", icon: "fa-solid fa-shield-halved" }, content, rejectClose: false,
      render: (event, dialog) => dialog.element.querySelector("[data-pick-crest]")?.addEventListener("click", () => {
        const input = dialog.element.querySelector("[name=crest]");
        new foundry.applications.apps.FilePicker.implementation({ type: "image", current: input.value, callback: path => { input.value = path; } }).render(true);
      }),
      ok: { label: "Save", icon: "fa-solid fa-check", callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object } });
    if ( data ) await C.setIdentity(data);
  }

  #partyContext() {
    const parents = listFactions().filter(f => isDerived(f));
    const members = W.partyStatus().map(m => {
      const actor = game.actors.get(m.id);
      const home = aflag(actor, "home", {});
      const homes = parents.map(p => faction(home[p.id])).filter(Boolean).map(factionName);
      return { ...m, statusOptions: Object.entries(STATUSES).map(([value, label]) => ({ value, label, selected: value === m.status })),
        homeLabel: homes.join(", ") || "Not set", dim: m.status !== "active", conditionText: m.conditions.join(", "), training: T.summary(actor) };
    });
    const onRoster = new Set(members.map(m => m.id));
    return {
      members, hasMembers: members.length > 0, hasParents: parents.some(p => subsOf(p.id).length),
      others: game.actors.filter(a => a.type === "character" && !onRoster.has(a.id)).map(a => ({ id: a.id, name: a.name })),
      persistDeath: S("persistDeathSaves")
    };
  }

  #methodLabel() {
    const n = scoringRoster().length;
    const m = { average: "average", lowest: "lowest", highest: "highest" }[S("partyMethod")] ?? "average";
    return `Party renown: ${m} of ${n} character${n === 1 ? "" : "s"}${S("includeFallen") ? " (active and fallen)" : " (active only)"}`;
  }

  #renownContext() {
    const people = roster();
    const counts = new Set(scoringRoster().map(a => a.id));
    let factions = listFactions({ archived: this.showArchived });
    if ( this.onlyInPlay ) {
      const inPlay = f => isMet(f.id) || people.some(a => score(a, f.id) !== 0);
      factions = factions.filter(f => inPlay(f) || (isDerived(f) && subsOf(f.id).some(inPlay)));
    }
    const rows = factions.map(f => {
      const derived = isDerived(f);
      const st = factionState(f.id);
      const pidx = partyRankIndex(f);
      return {
        id: f.id, name: factionName(f), sub: f.kind === "sub", derived, met: st.met, archived: st.archived, custom: f.source.kind === "custom",
        sourceLabel: f.source.label, tip: [f.description, f.species ? `Peoples: ${f.species}` : "", ...f.notes].filter(Boolean).join("\n"),
        shared: sharedWith(f.id).map(id => factionName(faction(id))).join(", "), charter: charterFaction() === f.id,
        partyScore: derived ? "" : partyScoreFor(f.id), partyRank: labelFor(pidx, f), partyNeg: pidx < 0, partyRanked: pidx > 0,
        partyMirrored: pidx !== basePartyRankIndex(f), partyEffect: standingEffect(pidx),
        cells: people.map(a => {
          const idx = rankIndexFor(a, f);
          const home = f.kind === "sub" && aflag(a, "home", {})[f.parent] === f.id;
          return { score: derived ? "" : score(a, f.id), rank: labelFor(idx, f), neg: idx < 0, ranked: idx > 0, home, dim: !counts.has(a.id),
            bonus: derived ? 0 : charterBonus(a, f.id), mirrored: idx !== baseRankIndexFor(a, f), effect: standingEffect(idx) };
        })
      };
    });
    return {
      members: people.map(a => ({ id: a.id, name: a.name, dim: !counts.has(a.id), statusLabel: status(a) === "active" ? "" : STATUSES[status(a)] })),
      factionRows: rows, hasFactions: rows.length > 0, methodLabel: this.#methodLabel(), showArchived: this.showArchived, onlyInPlay: this.onlyInPlay,
      sources: registry.sources.map(s => `${s.label} (${s.count})`).join("; ") || "none",
      charterOptions: [{ value: "", label: "Nowhere yet", selected: !charterFaction() },
        ...listFactions().filter(f => !isDerived(f)).map(f => ({ value: f.id, label: factionName(f), selected: f.id === charterFaction() }))],
      opposed: registry.loaded ? opposedLabel() : "",
      rivalries: registry.rivalries.map(r => {
        const era = rivalryEra(r);
        return { id: r.id, label: r.label, note: [r.note, era.note].filter(Boolean).join(" "),
          eras: r.eras.map(e => ({ key: e.key, label: e.label, selected: e.key === era.key })) };
      })
    };
  }

  #hint(scoreValue, f, idx = 0) {
    if ( idx < 0 ) return standingEffect(idx) || L.HINTS.low;
    if ( isDerived(f) ) return "";
    return L.HINTS[L.progressHint(scoreValue, ranksOf(f), negRanks())];
  }

  #playerRenownContext() {
    const met = listFactions().filter(f => isMet(f.id));
    const mine = roster().filter(a => a.isOwner);
    const partyRows = met.map(f => ({ name: factionName(f), sub: f.kind === "sub", rank: labelFor(partyRankIndex(f), f),
      neg: partyRankIndex(f) < 0, hint: this.#hint(partyScoreFor(f.id), f, partyRankIndex(f)) }));
    const chars = mine.map(a => ({
      name: a.name, statusLabel: status(a) === "active" ? "" : STATUSES[status(a)],
      rows: met.map((f, i) => ({ name: factionName(f), sub: f.kind === "sub", rank: labelFor(rankIndexFor(a, f), f), neg: rankIndexFor(a, f) < 0,
        hint: this.#hint(effScore(a, f.id), f, rankIndexFor(a, f)), partyRank: partyRows[i].rank, partyNeg: partyRows[i].neg, partyHint: partyRows[i].hint }))
    }));
    return { playerChars: chars, hasChars: chars.length > 0, partyRows, hasMet: met.length > 0 };
  }

  #heldPerks(actor, isGM) {
    const out = [];
    for ( const [key, st] of Object.entries(perkStates(actor)) ) {
      if ( !st?.held ) continue;
      const { faction: f, perk } = findPerk(key);
      if ( !perk ) continue;
      const max = perk.uses ? L.usesMax(perk, score(actor, f.id)) : 0;
      const spent = Math.min(max, Number(st.spent) || 0);
      const needsRequest = perk.request && !st.requested;
      out.push({
        key, actorId: actor.id, name: perk.name, factionName: factionName(f), rankLabel: labelForPerk(perk, ranksOf(f)), text: perk.text,
        note: isGM ? perk.note : "", auto: perk.changes.length > 0, hasUses: !!perk.uses && (!perk.request || !!st.requested), max, left: max - spent,
        canUse: !!perk.uses && !needsRequest && spent < max, canUnuse: isGM && spent > 0,
        recovery: perk.uses ? RECOVERY_LABELS[(perk.uses.recovery === "longRest" && S("dawnRule")) ? "dawn" : perk.uses.recovery] : "",
        isRequest: perk.request, requested: !!st.requested, canRequest: perk.request && !st.requested, rankIndex: perk.rankIndex,
        ...this.#trainingFor(actor, key, perk, isGM)
      });
    }
    return out.sort((a, b) => a.factionName.localeCompare(b.factionName) || a.rankIndex - b.rankIndex);
  }

  #trainingFor(actor, key, perk, isGM) {
    if ( !perk.training ) return {};
    const active = T.summary(actor);
    const mine = active?.perkKey === key ? active : null;
    const c = T.choices(actor, perk);
    const left = c.options.length + c.tools.length + (c.anyLanguage ? 1 : 0);
    return { hasTraining: true, trainingActive: mine, canTrain: !active && left > 0 && (isGM || actor.isOwner),
      trainingBusy: !!active && !mine, trainingDone: !active && !left };
  }

  #perksContext(isGM) {
    const queue = isGM ? S("queue").filter(q => q.status === "pending").map(q => {
      const { faction: f, perk } = findPerk(q.perkKey);
      if ( q.action === "train" ) {
        const actor = game.actors.get(q.actorId);
        const r = actor ? T.state(actor).active : null;
        return { id: q.id, actorName: actor?.name ?? "(deleted character)", train: true, perkName: r?.option.label ?? "(training no longer active)",
          factionName: r?.factionName ?? (f ? factionName(f) : ""), rankLabel: r ? `${r.days} days of training` : "",
          text: r ? (r.external ? `Approving finishes the training: ${r.external.module === "campaign-professions" ? "Campaign Professions raises the rank" : "the module that asked for it applies it"}. Rejecting ends the training without it.`
            : `Approving adds this ${T.TYPE_LABELS[r.option.type]} to the character sheet. Rejecting ends the training without it.`) : "",
          note: "", auto: false, hasUses: false, created: q.created };
      }
      return { id: q.id, actorName: game.actors.get(q.actorId)?.name ?? "(deleted character)", grant: q.action === "grant",
        perkName: perk?.name ?? q.perkKey, factionName: f ? factionName(f) : "", rankLabel: perk ? labelForPerk(perk, ranksOf(f)) : "",
        text: perk?.text ?? "This perk's data is no longer loaded.", note: perk?.note ?? "", auto: (perk?.changes.length ?? 0) > 0,
        hasUses: !!perk?.uses, created: q.created };
    }) : [];
    const chars = (isGM ? roster() : roster().filter(a => a.isOwner)).map(a => {
      const perks = this.#heldPerks(a, isGM);
      const learned = T.state(a).history.filter(h => h.status === "learned").map(h => ({ id: h.id, label: h.option.label,
        typeLabel: T.TYPE_LABELS[h.option.type], factionName: h.factionName, finished: h.finished, added: !!h.applied?.added }));
      return { id: a.id, name: a.name, perks, hasPerks: perks.length > 0, statusLabel: status(a) === "active" ? "" : STATUSES[status(a)],
        learned, hasLearned: learned.length > 0 };
    });
    return { queue, hasQueue: queue.length > 0, perkChars: chars, hasPerkChars: chars.length > 0 };
  }

  #marketContext() {
    const all = M.vendors();
    if ( !all.some(v => v.id === this.vendorId) ) this.vendorId = all[0]?.id ?? null;
    const vendor = all.find(v => v.id === this.vendorId) ?? null;
    const ctx = { vendors: all.map(v => ({ id: v.id, label: `${v.name}${v.hub ? ` (${v.hub})` : ""}${v.open ? "" : " [closed]"}${v.gmOnly ? " [GM only]" : ""}`,
      selected: v.id === this.vendorId })), hasVendors: all.length > 0, vendor: null };
    if ( !vendor ) return ctx;
    const list = M.priceList(vendor);
    const ranks = list.faction ? ranksOf(list.faction) : [];
    const customers = activeRoster();
    if ( !customers.some(a => a.id === this.customerId) ) this.customerId = customers[0]?.id ?? null;
    ctx.vendor = {
      ...vendor, sellPct: Math.round(vendor.sellRate * 100), restock: vendor.restock !== false,
      factionOptions: [{ value: "", label: "No faction (no rank pricing)", selected: !vendor.factionId },
        ...listFactions().map(f => ({ value: f.id, label: `${f.kind === "sub" ? "— " : ""}${factionName(f)}`, selected: f.id === vendor.factionId }))],
      hasFaction: !!list.faction, rankLabel: list.rankLabel, factionLabel: list.factionLabel, refused: list.refused,
      lines: list.lines.map(l => ({ ...l, override: l.overrideGp ?? "",
        rankOptions: [{ value: 0, label: "Any", selected: !l.minRank }, ...ranks.map((r, i) => ({ value: i + 1, label: r.label, selected: l.minRank === i + 1 }))],
        adjust: l.discountPct ? `-${l.discountPct}%` : (l.markupPct ? `+${l.markupPct}%` : "") })),
      hasLines: list.lines.length > 0,
      customers: customers.map(a => ({ id: a.id, name: a.name, selected: a.id === this.customerId })), hasCustomers: customers.length > 0,
      recent: S("transactions").filter(t => t.vendorId === vendor.id).slice(-8).reverse().map(t => this.#txRow(t))
    };
    ctx.vendor.hasRecent = ctx.vendor.recent.length > 0;
    return ctx;
  }

  #txRow(t) {
    return { id: t.id, date: t.date, who: t.actorName, vendor: t.vendorName, verb: { buy: "bought", sell: "sold", training: "paid for", refund: "was refunded" }[t.mode] ?? t.mode,
      items: t.lines.map(l => `${l.qty} × ${l.name}`).join(", "), total: L.formatCp(t.totalCp),
      undone: !!t.undone, undoneAt: t.undoneAt ?? "", canUndo: game.user.isGM && !t.undone && ["buy", "sell"].includes(t.mode) && !!t.walletBefore };
  }

  #playerMarketContext() {
    const shops = M.vendors().filter(v => v.open && !v.gmOnly).map(v => {
      const list = M.priceList(v);
      const lines = list.lines.filter(l => !l.locked || v.showLocked).map(l => ({ name: l.name, img: l.img, price: l.locked ? "" : l.finalLabel,
        locked: l.locked, requiredLabel: list.factionMet ? l.requiredLabel : "higher standing", soldOut: l.soldOut, qtyLabel: l.qtyLabel }));
      return { name: v.name, hub: v.hub, factionLabel: list.factionMet ? list.factionLabel : "", rankLabel: list.factionMet ? list.rankLabel : "",
        sellPct: Math.round(v.sellRate * 100), lines, hasLines: lines.length > 0, refused: list.refused };
    });
    return { shops, hasShops: shops.length > 0 };
  }

  #clocksContext(isGM) {
    const list = W.clocks().filter(c => isGM || c.playerVisible).map(c => ({
      ...c, full: c.value >= c.size, segments: Array.from({ length: c.size }, (_, i) => ({ n: i + 1, on: i < c.value })),
      rollLabel: c.bands && L.parseBands(c.bands).length ? `${c.formula} (${c.bands})` : `${c.formula} (adds the total)`,
      dawnLabel: Number(c.rollEvery) ? `rolls every ${c.rollEvery} dawn${Number(c.rollEvery) === 1 ? "" : "s"}${c.news ? ", writes news" : ""}` : "",
      endingLabel: Number(c.endingWeight) ? `counts ×${c.endingWeight} toward the ending` : "",
      bountyLabel: c.bountyFor ? `bounty${c.huntersSent ? `, hunters sent ${c.huntersSent}×` : ""}` : ""
    }));
    return { clocks: list, hasClocks: list.length > 0 };
  }

  #logContext() {
    const entries = S("log").slice(-150).reverse().map(e => {
      const f = faction(e.factionId);
      const lines = e.changes.map(c => {
        const cf = faction(c.factionId);
        return { name: game.actors.get(c.actorId)?.name ?? "(deleted character)", before: c.before, after: c.after, auto: !!c.auto,
          autoLabel: c.auto === "rival" ? "Rival faction loss" : "Starting-faction bonus",
          faction: c.auto ? (cf ? factionName(cf) : c.factionId) : "", delta: (c.after - c.before) > 0 ? `+${c.after - c.before}` : `${c.after - c.before}` };
      });
      return { id: e.id, date: e.date, by: e.by, faction: f ? factionName(f) : e.factionId, amount: e.amount > 0 ? `+${e.amount}` : `${e.amount}`,
        negative: e.amount < 0, target: e.target === "party" ? "Whole party" : "Selected", reason: e.reason, lines, undone: !!e.undone, undoneAt: e.undoneAt ?? "" };
    });
    const tx = S("transactions").slice(-40).reverse().map(t => this.#txRow(t));
    const archived = (S("logArchive") ?? []).length + (S("transactionsArchive") ?? []).length;
    return { entries, hasEntries: entries.length > 0, tx, hasTx: tx.length > 0, archived,
      older: S("log").length > 150 ? S("log").length - 150 : 0 };
  }

  /* ------------------ Listeners ------------------ */

  async _onRender(context, options) {
    await super._onRender?.(context, options);
    const el = this.element;
    const on = (selector, event, fn) => el.querySelectorAll(selector).forEach(node => node.addEventListener(event, fn));

    on("[data-change='status']", "change", ev => {
      const actor = game.actors.get(ev.currentTarget.dataset.actorId);
      if ( actor ) R.setStatus(actor, ev.currentTarget.value);
    });
    on("[data-change='filter']", "change", ev => {
      this[ev.currentTarget.name] = ev.currentTarget.checked;
      this.render();
    });
    on("[data-change='pickVendor']", "change", ev => {
      this.vendorId = ev.currentTarget.value;
      this.render();
    });
    on("[data-change='pickCustomer']", "change", ev => { this.customerId = ev.currentTarget.value; });
    on("[data-change='vendor']", "change", ev => {
      const t = ev.currentTarget;
      let value = t.type === "checkbox" ? t.checked : t.value;
      if ( t.name === "sellPct" ) return M.saveVendor({ id: this.vendorId, sellRate: (Number(value) || 0) / 100 });
      if ( t.name === "multiplier" ) value = Number(value) > 0 ? Number(value) : 1;
      return M.saveVendor({ id: this.vendorId, [t.name]: value });
    });
    on("[data-change='trainPresent']", "change", ev => {
      const actor = game.actors.get(ev.currentTarget.closest("[data-actor-id]")?.dataset.actorId);
      if ( actor ) T.setPresent(actor, ev.currentTarget.checked);
    });
    on("[data-change='charter']", "change", async ev => {
      await save("charter", { factionId: ev.currentTarget.value });
      const n = await R.recheckAll();
      if ( n ) ui.notifications.info(`The charter's move changes ${n} perk${n === 1 ? "" : "s"}; see the approval queue.`);
    });
    on("[data-change='rivalryEra']", "change", async ev => {
      const id = ev.currentTarget.dataset.rivalryId;
      const key = ev.currentTarget.value;
      await setRivalryEra(id, key);
      Hooks.callAll(`${MODULE_ID}.rivalryEra`, { id, era: key });
      const r = registry.rivalries.find(x => x.id === id);
      const era = r?.eras.find(e => e.key === key);
      if ( r && era ) await R.say(`<p><strong>${esc(r.label)}</strong> is now in the era: ${esc(era.label)}.</p>`, { gmOnly: true });
    });
    on("[data-change='stock']", "change", ev => {
      const t = ev.currentTarget;
      const stockId = t.closest("[data-stock-id]")?.dataset.stockId;
      let value;
      if ( t.type === "checkbox" ) value = t.checked;
      else if ( t.name === "minRank" ) value = Number(t.value) || 0;
      else value = t.value === "" ? null : Number(t.value);
      if ( stockId ) M.updateStock(this.vendorId, stockId, { [t.name]: value });
    });
    on("[data-change='facilityState']", "change", ev => {
      const id = ev.currentTarget.closest("[data-facility-id]")?.dataset.facilityId;
      if ( id ) C.updateFacility(id, { state: ev.currentTarget.value });
    });
    on("[data-change='endingOverride']", "change", ev => N.setEndingOverride(ev.currentTarget.value));
    on(".cl-drop", "dragover", ev => ev.preventDefault());
    on(".cl-drop", "drop", async ev => {
      ev.preventDefault();
      if ( !game.user.isGM || !this.vendorId ) return;
      const TE = foundry.applications.ux.TextEditor.implementation;
      const data = TE.getDragEventData(ev);
      if ( data?.type !== "Item" || !data.uuid ) return ui.notifications.warn("Drop an item from the sidebar or a compendium.");
      await M.addStock(this.vendorId, data.uuid);
    });
  }

  /* ------------------ Actions ------------------ */

  static #actor(target) {
    return game.actors.get(target.closest("[data-actor-id]")?.dataset.actorId);
  }

  static #data(target, key) {
    return target.closest(`[data-${key}]`)?.dataset[key.replace(/-([a-z])/g, (m, c) => c.toUpperCase())];
  }

  static onTab(event, target) {
    this.tab = CampaignLedger.TAB_ALIASES[target.dataset.tab] ?? target.dataset.tab;
    this.render();
  }

  static async onDawn() {
    if ( !game.user.isGM ) return;
    const ok = await confirm("Dawn", "<p>Advance the world clock to the next dawn? Dawn-limited perk uses come back, and other modules are told a new day has begun.</p>");
    if ( ok ) await W.dawn();
  }

  static async onSetDay() {
    if ( !game.user.isGM ) return;
    const now = today();
    const d = await formDialog("Campaign day", `<p>The date and time come from Foundry's world clock (${esc(now.date)}, ${now.clock}). Change them with the calendar or time controls. Here you set which campaign day today is.</p>
      ${row("Today is day", `<input type="number" name="day" value="${now.day ?? 1}" min="1">`)}`);
    if ( d?.day ) await W.setDay(d.day);
  }

  static async onAward() {
    return awardDialog();
  }

  static async onQuickAward(event, target) {
    const factionId = CampaignLedger.#data(target, "faction-id");
    const amount = Number(target.dataset.amount) || 1;
    if ( event.shiftKey ) return awardDialog({ factionId, amount });
    const actorIds = await checkRivals(factionId, amount, "party");
    if ( !actorIds ) return;
    return R.award({ factionId, amount, actorIds, reason: "Quick award" });
  }

  static async onToggleMet(event, target) {
    if ( !game.user.isGM ) return;
    const id = CampaignLedger.#data(target, "faction-id");
    await setFactionState(id, { met: !isMet(id) });
  }

  static async onEditFaction(event, target) {
    if ( game.user.isGM ) await factionDialog(faction(CampaignLedger.#data(target, "faction-id")));
  }

  static async onNewFaction() {
    if ( game.user.isGM ) await factionDialog();
  }

  static async onDeleteFaction(event, target) {
    if ( !game.user.isGM ) return;
    const f = faction(CampaignLedger.#data(target, "faction-id"));
    if ( !f || f.source.kind !== "custom" ) return;
    const ok = await confirm("Delete faction", `<p>Delete ${esc(factionName(f))}? Characters keep their scores in case you recreate it, but its perks stop applying.</p>`);
    if ( !ok ) return;
    for ( const actor of roster() ) {
      for ( const [key, st] of Object.entries(perkStates(actor)) ) if ( st?.held && key.startsWith(`${f.id}__`) ) await R.revokePerk(actor, key);
    }
    await save("queue", load("queue").filter(q => !q.perkKey.startsWith(`${f.id}__`)));
    await save("customFactions", load("customFactions").filter(c => c.id !== f.id));
    await loadFactions();
    CampaignLedger.refresh();
  }

  static async onRecheck() {
    const n = await R.recheckAll();
    ui.notifications.info(n ? `${n} perk change${n === 1 ? "" : "s"} added to the approval queue.` : "Perks are up to date.");
  }

  static async onReloadData() {
    if ( !game.user.isGM ) return;
    await loadFactions();
    ui.notifications.info(`Faction data reloaded: ${registry.factions.size} factions.`);
    CampaignLedger.refresh();
  }

  static async onUndo(event, target) {
    const id = CampaignLedger.#data(target, "log-id");
    const ok = await confirm("Undo award", "<p>Undo this award? Scores, any starting-faction bonus and every perk change that came from it are reversed.</p>");
    if ( ok ) await R.undo(id);
  }

  static async onUndoTx(event, target) {
    const id = target.closest("[data-tx-id]")?.dataset.txId;
    const ok = await confirm("Undo transaction", "<p>Undo this transaction? The coins go back, the items go back, and counted vendor stock is restored. It is refused if the character no longer has what was bought, or can't pay back a sale.</p>");
    if ( ok ) await M.undoTransaction(id);
  }

  /** Save the whole award log and every transaction, including archived ones, as a JSON file. */
  static onDownloadLog() {
    if ( !game.user.isGM ) return;
    const all = { exported: new Date().toISOString(), world: game.world.id, log: [...S("logArchive"), ...S("log")],
      transactions: [...S("transactionsArchive"), ...S("transactions")] };
    const save = foundry.utils.saveDataToFile ?? globalThis.saveDataToFile;
    save(JSON.stringify(all, null, 1), "application/json", `${game.world.id}-ledger-log-${new Date().toISOString().slice(0, 10)}.json`);
  }

  static async onApprove(event, target) {
    await R.resolveQueue(CampaignLedger.#data(target, "queue-id"), true);
  }

  static async onReject(event, target) {
    await R.resolveQueue(CampaignLedger.#data(target, "queue-id"), false);
  }

  static async onApproveAll() {
    if ( await confirm("Approve all", "<p>Approve every waiting perk change?</p>") ) await R.resolveAll(true);
  }

  static async onUsePerk(event, target) {
    await R.usePerk(CampaignLedger.#actor(target), CampaignLedger.#data(target, "perk-key"), 1);
  }

  static async onUnusePerk(event, target) {
    if ( game.user.isGM ) await R.usePerk(CampaignLedger.#actor(target), CampaignLedger.#data(target, "perk-key"), -1);
  }

  static async onRequestPerk(event, target) {
    await R.setRequested(CampaignLedger.#actor(target), CampaignLedger.#data(target, "perk-key"), true);
  }

  static async onReleasePerk(event, target) {
    await R.setRequested(CampaignLedger.#actor(target), CampaignLedger.#data(target, "perk-key"), false);
  }

  static async onSetHome(event, target) {
    const actor = CampaignLedger.#actor(target);
    if ( actor && game.user.isGM ) await homeDialog(actor);
  }

  static async onAddToRoster() {
    const id = this.element.querySelector("select[name='addActor']")?.value;
    const actor = game.actors.get(id);
    if ( actor ) await R.setOnRoster(actor, true);
  }

  static async onRemoveFromRoster(event, target) {
    const actor = CampaignLedger.#actor(target);
    if ( !actor ) return;
    const ok = await confirm("Remove from roster", `<p>Take ${esc(actor.name)} off the roster? Their renown and history stay on the character. To keep them listed, mark them Fallen or Retired instead.</p>`);
    if ( ok ) await R.setOnRoster(actor, false);
  }

  static async onDeathPip(event, target) {
    const actor = CampaignLedger.#actor(target);
    if ( !actor || !game.user.isGM ) return;
    const n = Number(target.dataset.n) || 0;
    await W.setDeathFails(actor, W.deathFails(actor) === n ? n - 1 : n);
  }

  static async onClearDeath(event, target) {
    const actor = CampaignLedger.#actor(target);
    if ( actor && game.user.isGM ) await W.setDeathFails(actor, 0);
  }

  static async onClearAllDeath() {
    if ( !game.user.isGM ) return;
    if ( !(await confirm("Long rest", "<p>Clear failed death saves for everyone on the roster?</p>")) ) return;
    for ( const a of roster() ) if ( W.deathFails(a) || a.system.attributes?.death?.failure ) await W.setDeathFails(a, 0);
  }

  static onOpenSheet(event, target) {
    CampaignLedger.#actor(target)?.sheet.render(true);
  }

  static async onNewVendor() {
    const { presetDialog } = await import("./vendor-presets.mjs");
    const factions = listFactions({ archived: false }).filter(f => !isDerived(f)).map(f => ({ id: f.id, name: factionName(f) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const v = await presetDialog({ factions, saveVendor: M.saveVendor, addStock: M.addStock, updateStock: M.updateStock, getVendor: M.getVendor });
    if ( !v ) return;
    this.vendorId = v.id;
    this.render();
  }

  static async onDeleteVendor() {
    const v = M.getVendor(this.vendorId);
    if ( v && await confirm("Delete vendor", `<p>Delete ${esc(v.name)} and its stock list?</p>`) ) await M.deleteVendor(v.id);
  }

  static async onRemoveStock(event, target) {
    await M.removeStock(this.vendorId, CampaignLedger.#data(target, "stock-id"));
  }

  static async onRefreshStock() {
    await M.refreshStock(this.vendorId);
  }

  static async onTrade(event, target) {
    const vendor = M.getVendor(this.vendorId);
    const actor = game.actors.get(this.element.querySelector("select[name='customer']")?.value ?? this.customerId);
    if ( !vendor || !actor ) return ui.notifications.warn("Pick a vendor and a customer.");
    await tradeDialog(vendor, actor, target.dataset.mode);
  }

  static async onNewClock() {
    if ( game.user.isGM ) await clockDialog();
  }

  static async onEditClock(event, target) {
    if ( game.user.isGM ) await clockDialog(W.getClock(CampaignLedger.#data(target, "clock-id")));
  }

  static async onDeleteClock(event, target) {
    const c = W.getClock(CampaignLedger.#data(target, "clock-id"));
    if ( c && await confirm("Delete clock", `<p>Delete the clock ${esc(c.name)}?</p>`) ) await W.deleteClock(c.id);
  }

  static async onClockSegment(event, target) {
    if ( !game.user.isGM ) return;
    const c = W.getClock(CampaignLedger.#data(target, "clock-id"));
    const n = Number(target.dataset.n) || 0;
    if ( c ) await W.changeClock(c.id, { set: c.value === n ? n - 1 : n });
  }

  static async onClockStep(event, target) {
    await W.changeClock(CampaignLedger.#data(target, "clock-id"), { delta: Number(target.dataset.delta) || 0 });
  }

  static async onClockApply(event, target) {
    const card = target.closest("[data-clock-id]");
    const amount = Number(card.querySelector("input[name='amount']")?.value) || 0;
    if ( amount ) await W.changeClock(card.dataset.clockId, { delta: amount });
  }

  static async onInduct(event, target) {
    const actor = CampaignLedger.#actor(target);
    if ( actor && game.user.isGM ) await inductDialog(actor);
  }

  static async onTrainStart(event, target) {
    const actor = CampaignLedger.#actor(target);
    if ( actor ) await trainDialog(actor, CampaignLedger.#data(target, "perk-key"));
  }

  static async onTrainDay(event, target) {
    const actor = CampaignLedger.#actor(target);
    if ( actor ) await T.addDays(actor, Number(target.dataset.days) || 1);
  }

  static async onTrainCancel(event, target) {
    const actor = CampaignLedger.#actor(target);
    const r = actor ? T.summary(actor) : null;
    if ( !r || !game.user.isGM ) return;
    const due = r.refundDue;
    const content = `<p>Stop ${esc(actor.name)}'s training in <strong>${esc(r.label)}</strong> (${r.done} of ${r.days} days)? Nothing is learned.</p>
      ${due ? `<label class="cui-check cl-check"><input type="checkbox" name="refund" checked> Refund ${L.formatCp(due)} for the unused days</label>` : ""}
      ${r.usedFavor ? `<label class="cui-check cl-check"><input type="checkbox" name="favor" checked> Give the favor back</label>` : ""}`;
    const d = await formDialog("Stop training", content, { label: "Stop training", icon: "fa-solid fa-ban" });
    if ( d ) await T.cancel(actor, { refundCp: d.refund ? due : 0, returnFavor: !!d.favor });
  }

  static async onUnlearn(event, target) {
    const actor = CampaignLedger.#actor(target);
    const id = CampaignLedger.#data(target, "history-id");
    const h = actor ? T.state(actor).history.find(x => x.id === id) : null;
    if ( !h ) return;
    const ok = await confirm("Remove learned", `<p>Take <strong>${esc(h.option.label)}</strong> off ${esc(actor.name)}'s sheet? Only what the ledger added is removed.</p>`);
    if ( ok ) await T.unlearn(actor, id);
  }

  static async onClockRoll(event, target) {
    await W.rollClock(CampaignLedger.#data(target, "clock-id"));
  }

  /* ------------------ Charter ------------------ */

  static async onGrantCharter() {
    if ( !game.user.isGM ) return;
    const c = C.charter();
    let zones = [];
    try { zones = game.modules.get("campaign-atlas")?.active ? (game.modules.get("campaign-atlas").api.data()?.zones ?? []) : []; } catch(err) { zones = []; }
    const content = `
      ${row("Name", `<input type="text" name="name" value="${esc(c.name)}">`)}
      ${row("Tax per bastion turn (GP)", `<input type="number" name="taxGp" value="${c.taxGp}" min="0" step="any">`, "Owed to the granting authority, every turn, from the start.")}
      ${row("Days per bastion turn", `<input type="number" name="turnDays" value="${c.turnDays}" min="1">`, "7 by the base rules; stretch it to 30 for monthly.")}
      ${row("Region (Campaign Atlas)", `<select name="zoneId">${opts([["", "None"], ...zones.map(z => [z.id, z.name])], c.zoneId)}</select>`, tt("Blight events join the charter's event table as this region's blight rises."))}`;
    const d = await formDialog(c.granted ? `Charter: ${c.name}` : "Grant the charter", content, { label: c.granted ? "Save" : "Grant", icon: "fa-solid fa-scroll" });
    if ( d ) await C.grant(d);
  }

  static async onAddFacility() {
    if ( !game.user.isGM ) return;
    const names = [...Object.keys(C.CATALOG.special).map(n => [n, `${n} (special)`]), ...Object.keys(C.CATALOG.basic).map(n => [n, `${n} (basic)`]), ["", "Something else (name below)"]];
    const sizes = Object.entries(L.FACILITY_SIZES).map(([k, s]) => [k, `${s.label}: ${s.buildGp} gp, ${s.days} days to build, ${s.upkeepGp} gp upkeep`]);
    const content = `
      ${row("Facility", `<select name="pick">${opts(names, "Forge")}</select>`)}
      ${row("Or name it", `<input type="text" name="custom" placeholder="Shrine to your god">`)}
      ${row("Size", `<select name="size">${opts(sizes, "cramped")}</select>`, "The base bastion rules' space. Building cost isn't taken automatically.")}
      ${row("State", `<select name="state">${opts(Object.entries(C.STATES).filter(([k]) => k !== "seized"), "planned")}</select>`, "Being built finishes by itself at dawn after the size's days.")}
      ${row("Upkeep per turn (GP)", `<input type="number" name="upkeepGp" value="" min="0" step="any" placeholder="from the size">`, "Basic facilities usually cost nothing.")}
      ${row("Note", `<input type="text" name="note" value="">`)}`;
    const d = await formDialog("Add a facility", content, { label: "Add", icon: "fa-solid fa-plus" });
    if ( !d ) return;
    const name = String(d.custom || d.pick || "").trim();
    if ( !name ) return ui.notifications.warn("Pick or name a facility.");
    const basic = C.CATALOG.basic[name] !== undefined;
    const upkeep = d.upkeepGp === null || d.upkeepGp === undefined || d.upkeepGp === "" ? (basic ? 0 : L.FACILITY_SIZES[d.size]?.upkeepGp ?? 0) : d.upkeepGp;
    await C.addFacility({ name, kind: basic ? "basic" : "special", size: d.size, state: d.state, upkeepGp: upkeep, note: d.note });
  }

  static async onRemoveFacility(event, target) {
    const id = CampaignLedger.#data(target, "facility-id");
    const f = C.charter().facilities.find(x => x.id === id);
    if ( f && await confirm("Remove facility", `<p>Remove ${esc(f.name)} from the charter?</p>`) ) await C.removeFacility(id);
  }

  static async onPayCharter() {
    const actorId = this.element.querySelector("select[name='charterPayer']")?.value;
    const actor = game.actors.get(actorId);
    if ( !actor ) return;
    const due = L.formatCp(L.amountDue(C.charter()));
    if ( await confirm("Pay the charter", `<p>Take <strong>${due}</strong> from ${esc(actor.name)} for tax, upkeep and any arrears?</p>`) ) await C.pay(actorId);
  }

  static async onRollCharterEvent() {
    await C.rollEvent();
  }

  static async onShareCharterEvent(event, target) {
    await C.shareEvent(CampaignLedger.#data(target, "event-id"));
  }

  static async onEditCharterEvents() {
    if ( !game.user.isGM ) return;
    const d = await formDialog("Charter event table", `<p class="hint">One event per line: weight | lowest ${tt("blight")} level of the charter's region | text. Weight 0 turns a line off. Tags: "(draw a rumor)" posts a random rumor too; "(thieves)" advances the thieves clock or starts a hidden one; "(one hireling -1)" makes one hireling less loyal; "(all hirelings +1)" makes them all more loyal. "(damage a room)" damages a random ready room. Clear it all to go back to the default table.</p>
      <textarea name="events" rows="16">${esc(C.eventText())}</textarea>`, { width: 640 });
    if ( !d ) return;
    const text = String(d.events ?? "").trim();
    if ( text && !C.parseEvents(text).length ) return ui.notifications.warn("No line could be read. Use: 2 | 0 | The tax collector visits.");
    await game.settings.set(MODULE_ID, "charterEvents", text);
  }

  static async onLoadCharterEvents() {
    if ( !game.user.isGM ) return;
    const t = await pickTableResults("Charter events from a table", "Each result becomes a line: its weight, the lowest " + tt("blight") + " level it needs (Campaign Homebrew's tables carry it), and its text. This replaces the current event table.", /charter event/i);
    if ( !t ) return;
    const text = L.eventLinesFromResults(t.results);
    if ( !C.parseEvents(text).length ) return ui.notifications.warn(`${t.name} has no results with text.`);
    if ( !(await confirm("Replace the event table", `<p>Replace the charter's event table with the ${C.parseEvents(text).length} events from <strong>${esc(t.name)}</strong>?</p>`)) ) return;
    await game.settings.set(MODULE_ID, "charterEvents", text);
    ui.notifications.info(`The charter's events now come from ${t.name}.`);
  }

  /* ------------------ Rumors ------------------ */

  static async #rumorDialog(r = null) {
    const content = `
      ${row("Rumor", `<textarea name="text" rows="3">${esc(r?.text ?? "")}</textarea>`)}
      ${row("Heard from", `<input type="text" name="source" value="${esc(r?.source ?? "")}" list="cl-sources" placeholder="a sailor"><datalist id="cl-sources">${L.RUMOR_SOURCES.map(s => `<option value="${esc(s)}">`).join("")}</datalist>`)}
      ${row("Truth (GM only)", `<select name="truth">${opts(Object.entries(N.TRUTH), r?.truth ?? "")}</select>`)}
      ${row("GM note", `<input type="text" name="note" value="${esc(r?.note ?? "")}">`)}`;
    const d = await formDialog(r ? "Edit rumor" : "New rumor", content, { width: 520 });
    if ( d ) await N.saveRumor({ ...d, id: r?.id });
  }

  static async onNewRumor() {
    if ( game.user.isGM ) await CampaignLedger.#rumorDialog();
  }

  static async onEditRumor(event, target) {
    const r = N.rumors().find(x => x.id === CampaignLedger.#data(target, "rumor-id"));
    if ( r && game.user.isGM ) await CampaignLedger.#rumorDialog(r);
  }

  static async onDeleteRumor(event, target) {
    const id = CampaignLedger.#data(target, "rumor-id");
    if ( await confirm("Delete rumor", "<p>Delete this rumor?</p>") ) await N.deleteRumor(id);
  }

  static async onPostRumor(event, target) {
    await N.postRumor(CampaignLedger.#data(target, "rumor-id"), true);
  }

  static async onUnpostRumor(event, target) {
    await N.postRumor(CampaignLedger.#data(target, "rumor-id"), false);
  }

  static async onImportRumors() {
    if ( !game.user.isGM ) return;
    const t = await pickTableResults("Import rumors", "Each result becomes an unposted rumor. Truth and source come along when the table has them (Campaign Homebrew's rumor tables do). Rumors already on the board are skipped.", /rumou?r/i);
    if ( !t ) return;
    const list = L.rumorsFromResults(t.results, N.rumors().map(r => r.text));
    const n = await N.importRumors(list);
    ui.notifications.info(n ? `${n} rumor${n === 1 ? "" : "s"} added from ${t.name}, unposted.` : `Nothing new in ${t.name}.`);
  }

  static async onDrawRumor() {
    if ( game.user.isGM ) await N.drawRumor();
  }

  /* ------------------ Ending ------------------ */

  static async onAddEndingEntry() {
    const delta = Number(this.element.querySelector("input[name='endingDelta']")?.value) || 0;
    const reason = this.element.querySelector("input[name='endingReason']")?.value ?? "";
    if ( !delta ) return ui.notifications.warn("Give the entry some points (negative is better for the world).");
    await N.addEndingEntry(delta, reason);
  }

  static async onRemoveEndingEntry(event, target) {
    await N.removeEndingEntry(CampaignLedger.#data(target, "entry-id"));
  }
}

export { factionDialog, clockDialog };

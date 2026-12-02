/**
 * Settings, the faction registry and per-actor data for the Campaign Ledger.
 * World settings and actor flags live in the world database, so they survive module updates.
 */
import * as L from "./logic.mjs";

export const MODULE_ID = L.MODULE_ID;

/* -------------------------------------------- */
/*  Settings                                    */
/* -------------------------------------------- */

export const S = key => game.settings.get(MODULE_ID, key);

/** A private copy of a stored list or object, safe to change. */
export function load(key) {
  return foundry.utils.deepClone(S(key));
}

/**
 * Run read-change-write steps on the same stored list one at a time, so a quick second click starts from the
 * first one's result instead of an older copy.
 */
const queues = {};
export function serial(key, fn) {
  queues[key] = (queues[key] ?? Promise.resolve()).then(fn).catch(err => console.error(`${MODULE_ID} | ${key}`, err));
  return queues[key];
}

export async function save(key, value) {
  if ( !game.user.isGM ) return null;
  return game.settings.set(MODULE_ID, key, value);
}

/** How many entries the award log and the transaction list keep before the oldest move to their archive. */
export const KEEP = { log: 300, transactions: 300 };

/**
 * Save a growing list. Past its limit, the oldest entries move to "<key>Archive" (written rarely, so the
 * setting that changes with every award stays small). Archived entries can't be undone.
 */
export async function saveTrimmed(key, list) {
  const keep = KEEP[key] ?? 300;
  if ( list.length > keep ) {
    const cut = list.length - Math.floor(keep * 0.8);
    const archive = load(`${key}Archive`) ?? [];
    for ( const e of list.slice(0, cut) ) {
      const slim = { ...e, archived: true };
      for ( const l of slim.lines ?? [] ) { delete l.itemData; }
      delete slim.walletBefore;
      delete slim.walletAfter;
      archive.push(slim);
    }
    await save(`${key}Archive`, archive);
    list = list.slice(cut);
  }
  return save(key, list);
}

export function esc(s) {
  return foundry.utils.escapeHTML ? foundry.utils.escapeHTML(String(s ?? "")) : String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
}

export function isLeadGM() {
  return !!game.users.activeGM?.isSelf;
}

export function negRanks() {
  return L.parseNegativeRanks(S("negativeRanks"));
}

export function registerSettings(onChange) {
  const cfg = (key, data) => game.settings.register(MODULE_ID, key, { scope: "world", config: true, onChange, ...data });
  const store = (key, type, def) => game.settings.register(MODULE_ID, key, { scope: "world", config: false, type, default: def, onChange });

  cfg("partyMethod", { name: "Party renown method", hint: "How party renown is calculated from the players who count. It is never awarded directly.",
    type: String, default: "average", choices: { average: "Average (rounded down)", lowest: "Lowest member", highest: "Highest member" } });
  cfg("includeFallen", { name: "Include fallen characters in party renown", hint: "Off: only active characters count. On: fallen characters count too. Retired characters never count.",
    type: Boolean, default: false });
  cfg("unrankedLabel", { name: "Name for standing below the first rank", hint: "The book has no name for a score below Friendly.",
    type: String, default: "Neutral" });
  cfg("negativeRanks", { name: "Negative ranks (house rule)", hint: "Label:score:markup%, mildest first. A character holds a rank when their score is at or below its score. Markup raises prices at that faction's vendors. Leave blank for none.",
    type: String, default: "Unfriendly:-3:10, Hostile:-10:25, Hated:-25:50" });
  cfg("negativeEffects", { name: "What each negative rank means (house rule)", hint: "One sentence per negative rank, mildest first, separated by semicolons. Shown to you and to players.",
    type: String, default: "Prices are higher and no work is offered; Vendors refuse service and members are Hostile by default; Attacked on sight, and a bounty is posted" });
  cfg("refuseAt", { name: "Vendors refuse service at", hint: "The negative rank (party standing) at which a faction's vendors stop dealing with the party.",
    type: Number, default: 2, choices: { 0: "Never", 1: "First negative rank", 2: "Second negative rank", 3: "Third negative rank" } });
  cfg("bountyAt", { name: "A bounty clock starts at", hint: "When a character or the party first falls to this negative rank with a faction, a GM-only bounty clock is created.",
    type: Number, default: 3, choices: { 0: "Never", 1: "First negative rank", 2: "Second negative rank", 3: "Third negative rank" } });
  cfg("rivalLoss", { name: "Rival factions: loss when gaining with the other (house rule)", hint: "For mutually hostile pairs in their rivalry era. Rounded down.",
    type: String, default: "half", choices: { none: "No automatic loss", half: "Lose half the amount", full: "Lose the same amount" } });
  cfg("opposedSides", { name: "Opposed sides (house rule)", hint: "Pairs of parent faction ids, written a:b and separated by commas. A character's rank with their stronger side sets how the whole other side treats them. Blank for none.",
    type: String, default: "" });
  // Campaign words (1 Dec, campaign-agnostic pass): neutral by default; the WoW world keeps its own.
  cfg("frontSide", { name: "Front clocks track", hint: "Who a front clock's news is about, e.g. \"The Alliance\". Front news reads \"<this> has lost ground on the front.\"",
    type: String, default: "The enemy" });
  cfg("charterPlace", { name: "Where the charter's plot is", hint: "Shown in the Charter House, e.g. \"the Horde capital\".", type: String, default: "the capital" });
  cfg("awardPresets", { name: "Award sizes", hint: "Name:amount, separated by commas. Offered in the award dialog.",
    type: String, default: "Favor:+1, Quest:+2, Major deed:+3, Slight:-1, Offense:-3, Betrayal:-10" });
  cfg("rarityLimits", { name: "Discounts follow the book's rarity limits", hint: "On: each rank's discount only reaches the rarity the book allows. Off: the rank's discount applies to everything.",
    type: Boolean, default: true });
  cfg("announceRanks", { name: "Announce rank changes in chat", hint: "A public card with rank names only, for factions the party has met. Hidden factions are whispered to the GM.",
    type: Boolean, default: true });
  cfg("dawnRule", { name: "Dawn rule for perks", hint: "Perk uses that would return on a long rest return at dawn instead.",
    type: Boolean, default: true });
  cfg("dawnHour", { name: "Dawn hour", hint: "Hour of the day the Dawn button advances to. The dnd5e calendar's sunrise is 6 on a 24-hour day.",
    type: Number, default: 6 });
  cfg("trainingCostMode", { name: "Training cost", hint: "The book gives no cost for its 30-day training. Per day is paid at each counted day; a lump sum is paid when training starts.",
    type: String, default: "none", choices: { none: "Free", perDay: "A cost per day", lump: "A lump sum when training starts" } });
  cfg("trainingCostGp", { name: "Training cost (GP)", hint: "The amount for the option above: per day, or the whole fee. Fractions are fine (0.5 = 5 sp).",
    type: Number, default: 0 });
  cfg("trainingAtDawn", { name: "Dawn counts a training day", hint: "The Dawn button adds one training day for each character marked as with their trainer.",
    type: Boolean, default: true });
  cfg("persistDeathSaves", { name: "Failed death saves last until a long rest", hint: "The ledger remembers failed death saves and puts them back on the sheet when the system clears them. A dnd5e long rest or the Clear button removes them.",
    type: Boolean, default: true });

  cfg("restockRules", { name: "Vendor restock at dawn", hint: "rarity:every:amount, separated by commas. Every = dawns between restocks (0 = never); amount = units, or all to fill up. Only lines with a stock count and a Full level restock. Mundane items count as common.",
    type: String, default: L.RESTOCK_DEFAULT });
  cfg("charterInterest", { name: "Charter: interest on missed dues (%)", hint: "Added to a missed turn's tax and upkeep when it moves to arrears.", type: Number, default: 10 });
  cfg("endingTiers", { name: "Ending tiers (GM only)", hint: "Name:highest score, mildest first; the last has no number. The score adds region blight levels, clocks you mark as counting, and your own entries on the Ending tab.",
    type: String, default: L.ENDING_TIERS_DEFAULT });

  store("factionState", Object, {});
  store("dawnCount", Number, 0);
  store("rumors", Array, []);
  store("ending", Object, { entries: [], override: "" });
  game.settings.register(MODULE_ID, "charterEvents", { scope: "world", config: false, type: String, default: "", onChange });
  game.settings.register(MODULE_ID, "customFactions", { scope: "world", config: false, type: Array, default: [],
    onChange: () => loadFactions().then(() => onChange?.()) });
  store("log", Array, []);
  store("queue", Array, []);
  store("vendors", Array, []);
  store("transactions", Array, []);
  store("logArchive", Array, []);
  store("transactionsArchive", Array, []);
  store("clocks", Array, []);
  store("calendar", Object, { start: null });
  store("rivalryState", Object, {});
  store("charter", Object, { factionId: "" });
}

/* -------------------------------------------- */
/*  Faction registry                            */
/* -------------------------------------------- */

export const registry = {
  loaded: false,
  factions: new Map(),
  sources: [],
  problems: [],
  ranks: L.FALLBACK_RANKS.map(r => ({ ...r })),
  discounts: [],
  crossRenown: null,
  startingRenown: 0,
  rivalries: []
};

function slug(s) {
  return String(s ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function normalizePerk(raw, index, ranks) {
  const rank = slug(raw.rank);
  const kind = ["narrative", "effect", "uses", "request"].includes(raw.kind) ? raw.kind : "narrative";
  const perk = {
    id: slug(raw.id) || `perk-${index + 1}`, rank, name: String(raw.name ?? "Perk"), text: String(raw.text ?? ""), kind,
    note: String(raw.note ?? ""), request: !!raw.request || kind === "request", prereq: raw.prereq ?? null, uses: null, changes: []
  };
  if ( raw.uses && (raw.uses.max === "score" || Number(raw.uses.max) > 0) ) {
    const recovery = ["dawn", "longRest", "request", "manual", "never"].includes(raw.uses.recovery) ? raw.uses.recovery : "manual";
    perk.uses = { max: raw.uses.max === "score" ? "score" : Number(raw.uses.max), recovery };
  }
  if ( Array.isArray(raw.changes) ) {
    perk.changes = raw.changes.filter(c => c?.key).map(c => ({ key: String(c.key), type: String(c.type ?? "add"), value: c.value }));
  }
  if ( raw.training && (raw.training.options?.length || raw.training.any?.length) ) {
    perk.training = {
      days: Math.max(1, Math.round(Number(raw.training.days) || 30)),
      options: (raw.training.options ?? []).filter(o => ["language", "tool", "skill"].includes(o?.type) && (o.key || o.label))
        .map(o => ({ type: o.type, key: String(o.key ?? ""), label: String(o.label ?? o.key) })),
      any: (raw.training.any ?? []).filter(a => ["language", "tool"].includes(a)),
      consumesUse: !!raw.training.consumesUse
    };
  }
  perk.rankIndex = L.indexOfRank(rank, ranks);
  return perk;
}

function normalizeFaction(raw, { file = {}, source }) {
  const id = slug(raw.id);
  if ( !id ) return null;
  const ranks = raw.ranks ? L.normalizeRanks(raw.ranks) : null;
  const kind = ["parent", "sub", "standalone"].includes(raw.kind) ? raw.kind : (raw.parent ? "sub" : "standalone");
  const scheme = ranks ?? (file.ranks ? L.normalizeRanks(file.ranks) : null);
  const f = {
    id, name: String(raw.name ?? id), kind, parent: kind === "sub" ? slug(raw.parent) : "",
    description: String(raw.description ?? ""), species: String(raw.species ?? ""),
    notes: Array.isArray(raw.notes) ? raw.notes.map(String) : [],
    exclusiveWith: Array.isArray(raw.exclusiveWith) ? raw.exclusiveWith.map(slug) : [],
    example: !!raw.example, ranks: scheme, discounts: raw.discounts ?? file.discounts ?? null,
    crossRenown: raw.crossRenown ?? file.crossRenown ?? null, source,
    classBonus: raw.classBonus?.amount ? { label: String(raw.classBonus.label ?? "Class"), amount: Number(raw.classBonus.amount) || 0 } : null, rawPerks: raw.perks ?? [], perks: []
  };
  const general = kind === "parent" ? [] : (file.generalPerks ?? []);
  f.rawPerks = [...general, ...(Array.isArray(raw.perks) ? raw.perks : [])];
  return f;
}

async function fetchJson(path) {
  const url = foundry.utils.getRoute ? foundry.utils.getRoute(path) : path;
  const res = await fetch(url, { cache: "no-cache" });
  if ( !res.ok ) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

/**
 * Read faction data from every active module that declares it in its module.json:
 *   "flags": { "campaign-ledger": { "factions": "data/factions.json" } }
 * then add the factions created in the dashboard.
 */
export async function loadFactions() {
  const factions = new Map();
  const sources = [];
  const problems = [];
  let scheme = null;
  let discounts = null;
  let cross = null;
  let starting = 0;
  const rivalries = [];

  for ( const mod of game.modules ) {
    if ( !mod.active ) continue;
    const declared = mod.flags?.[MODULE_ID]?.factions;
    if ( !declared ) continue;
    for ( const rel of (Array.isArray(declared) ? declared : [declared]) ) {
      const path = `modules/${mod.id}/${String(rel).replace(/^\/+/, "")}`;
      try {
        const file = await fetchJson(path);
        const source = { id: mod.id, label: file.label ?? mod.title, kind: file.source === "book" ? "book" : "homebrew" };
        sources.push({ ...source, path, count: file.factions?.length ?? 0 });
        if ( file.ranks && !scheme ) scheme = L.normalizeRanks(file.ranks);
        if ( file.discounts && !discounts ) discounts = file.discounts;
        if ( file.crossRenown && !cross ) cross = file.crossRenown;
        if ( file.startingRenown && !starting ) starting = Number(file.startingRenown) || 0;
        for ( const r of file.rivalries ?? [] ) {
          const eras = (r.eras ?? []).filter(e => e?.key).map(e => ({ key: slug(e.key), label: String(e.label ?? e.key), shared: !!e.shared, note: String(e.note ?? "") }));
          const ids = (r.factions ?? []).map(slug).filter(Boolean);
          if ( !r.id || ids.length < 2 ) { problems.push(`${path}: a rivalry needs an id and two factions.`); continue; }
          if ( !eras.length ) eras.push({ key: "rivalry", label: "Rivalry", shared: false, note: "" });
          rivalries.push({ id: slug(r.id), label: String(r.label ?? r.id), factions: ids, exclusive: r.exclusive !== false,
            default: eras.some(e => e.key === slug(r.default)) ? slug(r.default) : eras[0].key, note: String(r.note ?? ""), eras, source: mod.id });
        }
        for ( const raw of file.factions ?? [] ) {
          const f = normalizeFaction(raw, { file, source });
          if ( !f ) { problems.push(`${path}: a faction has no id.`); continue; }
          if ( factions.has(f.id) ) { problems.push(`${path}: faction id "${f.id}" is already used; skipped.`); continue; }
          factions.set(f.id, f);
        }
      } catch(err) {
        problems.push(`${path}: ${err.message}`);
        console.error(`${MODULE_ID} | Couldn't read faction data from ${path}`, err);
      }
    }
  }

  for ( const raw of S("customFactions") ?? [] ) {
    const f = normalizeFaction(raw, { source: { id: "world", label: "Created in this world", kind: "custom" } });
    if ( !f || factions.has(f.id) ) continue;
    factions.set(f.id, f);
  }

  registry.ranks = scheme ?? L.FALLBACK_RANKS.map(r => ({ ...r }));
  registry.discounts = discounts ?? [];
  registry.crossRenown = cross;
  registry.startingRenown = starting;
  for ( const f of factions.values() ) {
    if ( f.kind === "sub" && !factions.has(f.parent) ) {
      problems.push(`Faction "${f.name}" names a parent "${f.parent}" that isn't loaded; treated as standalone.`);
      f.kind = "standalone";
      f.parent = "";
    }
    const ranks = f.ranks ?? registry.ranks;
    f.perks = f.rawPerks.map((p, i) => normalizePerk(p, i, ranks)).sort((a, b) => a.rankIndex - b.rankIndex);
    delete f.rawPerks;
  }
  registry.rivalries = rivalries.filter(r => {
    const missing = r.factions.filter(id => !factions.has(id));
    if ( missing.length ) problems.push(`Rivalry "${r.label}" names factions that aren't loaded: ${missing.join(", ")}.`);
    return !missing.length;
  });
  for ( const f of factions.values() ) {
    f.exclusiveWith = [...new Set([...f.exclusiveWith, ...registry.rivalries.filter(r => r.exclusive && r.factions.includes(f.id))
      .flatMap(r => r.factions.filter(id => id !== f.id))])];
  }
  registry.factions = factions;
  registry.sources = sources;
  registry.problems = problems;
  registry.loaded = true;
  return registry;
}

export function faction(id) {
  return registry.factions.get(id) ?? null;
}

export function ranksOf(f) {
  return f?.ranks ?? registry.ranks;
}

export function discountsOf(f) {
  return f?.discounts ?? registry.discounts ?? [];
}

export function crossTableOf(parent) {
  return parent?.crossRenown ?? registry.crossRenown ?? null;
}

export function subsOf(parentId) {
  return [...registry.factions.values()].filter(f => f.kind === "sub" && f.parent === parentId);
}

export function isDerived(f) {
  return f?.kind === "parent";
}

export function factionState(id) {
  const st = S("factionState")?.[id] ?? {};
  const f = faction(id);
  return { met: !!st.met, alias: st.alias ?? "", archived: st.archived ?? !!f?.example };
}

export function factionName(f) {
  if ( !f ) return "Unknown faction";
  return factionState(f.id).alias || f.name;
}

export function isMet(id) {
  return factionState(id).met;
}

export async function setFactionState(id, patch) {
  const all = load("factionState") ?? {};
  all[id] = { ...factionState(id), ...patch };
  return save("factionState", all);
}

/**
 * Factions in display order: each parent followed by its subfactions, then the rest by name.
 */
export function listFactions({ archived = false } = {}) {
  const all = [...registry.factions.values()].filter(f => archived || !factionState(f.id).archived);
  const byName = (a, b) => factionName(a).localeCompare(factionName(b));
  const out = [];
  for ( const p of all.filter(f => f.kind === "parent").sort(byName) ) {
    out.push(p, ...all.filter(f => f.kind === "sub" && f.parent === p.id).sort(byName));
  }
  out.push(...all.filter(f => f.kind === "sub" && !out.includes(f)).sort(byName));
  out.push(...all.filter(f => f.kind === "standalone").sort(byName));
  return out;
}

export function perkKey(factionId, perkId) {
  return `${factionId}__${perkId}`;
}

export function findPerk(key) {
  const [fid, pid] = String(key).split("__");
  const f = faction(fid);
  const perk = f?.perks.find(p => p.id === pid) ?? null;
  return { faction: f, perk };
}

/* -------------------------------------------- */
/*  Actors                                      */
/* -------------------------------------------- */

export function aflag(actor, key, fallback) {
  return foundry.utils.deepClone(actor?.getFlag(MODULE_ID, key) ?? fallback);
}

export async function setAflags(actor, data, options = {}) {
  const update = {};
  for ( const [k, v] of Object.entries(data) ) update[`flags.${MODULE_ID}.${k}`] = v;
  return actor.update(update, options);
}

export const STATUSES = { active: "Active", fallen: "Fallen", retired: "Retired" };

export function status(actor) {
  const s = actor?.getFlag(MODULE_ID, "status");
  return STATUSES[s] ? s : "active";
}

/** Player characters on the roster: characters owned by a player, unless the GM added or removed them by hand. */
export function roster() {
  return game.actors.filter(a => a.type === "character" && (a.getFlag(MODULE_ID, "roster") ?? a.hasPlayerOwner))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function activeRoster() {
  return roster().filter(a => status(a) === "active");
}

/** Characters whose renown counts toward party renown. */
export function scoringRoster() {
  const fallen = S("includeFallen");
  return roster().filter(a => status(a) === "active" || (fallen && status(a) === "fallen"));
}

/** A character's own recorded score with a faction. */
export function score(actor, factionId) {
  return Number(actor?.getFlag(MODULE_ID, "renown")?.[factionId] ?? 0) || 0;
}

/* -------------------------------------------- */
/*  Rivalries                                   */
/* -------------------------------------------- */

export function rivalryEra(rivalry) {
  const key = S("rivalryState")?.[rivalry.id];
  return rivalry.eras.find(e => e.key === key) ?? rivalry.eras.find(e => e.key === rivalry.default) ?? rivalry.eras[0];
}

export async function setRivalryEra(id, key) {
  const all = load("rivalryState") ?? {};
  all[id] = key;
  return save("rivalryState", all);
}

/** Factions whose score currently counts for this one (a rivalry in a shared era), not including itself. */
export function sharedWith(factionId) {
  const out = [];
  for ( const r of registry.rivalries ) {
    if ( r.factions.includes(factionId) && rivalryEra(r).shared ) out.push(...r.factions.filter(id => id !== factionId));
  }
  return [...new Set(out)];
}

/**
 * The score that counts for ranks, hints and prices. In a shared era (the book's joint expeditions) a score with
 * either faction applies to both, so the higher one counts. Perks still come from the character's own score.
 */
export function effScore(actor, factionId) {
  const own = ownScore(actor, factionId);
  const partners = sharedWith(factionId);
  return partners.length ? Math.max(own, ...partners.map(id => ownScore(actor, id))) : own;
}

/* -------------------------------------------- */
/*  Charter bonus and opposed sides             */
/* -------------------------------------------- */

/** Faction whose territory holds the party's charter (the book's Bastion bonus), or "". */
export function charterFaction() {
  return S("charter")?.factionId ?? "";
}

/** +1 for active roster characters with the faction whose territory holds the charter. Never written into scores. */
export function charterBonus(actor, factionId) {
  if ( !factionId || charterFaction() !== factionId || !actor ) return 0;
  const onRoster = !!(actor.getFlag(MODULE_ID, "roster") ?? actor.hasPlayerOwner);
  return L.charterBonusFor({ isCharterFaction: true, onRoster, active: status(actor) === "active" });
}

/** The character's Renown Score as the rules see it: recorded score plus the charter bonus. Perks use this. */
export function ownScore(actor, factionId) {
  return score(actor, factionId) + charterBonus(actor, factionId);
}

export function subScores(actor, parentId) {
  const out = {};
  for ( const s of subsOf(parentId) ) out[s.id] = ownScore(actor, s.id);
  return out;
}

/** Pairs of opposed parent factions from the setting, limited to loaded parents. */
export function opposedPairs() {
  const out = [];
  for ( const part of String(S("opposedSides") ?? "").split(",") ) {
    const [a, b] = part.split(":").map(x => x.trim().toLowerCase());
    if ( a && b && a !== b && isDerived(faction(a)) && isDerived(faction(b)) ) out.push([a, b]);
  }
  return out;
}

export function oppositeOf(parentId) {
  for ( const [a, b] of opposedPairs() ) {
    if ( a === parentId ) return b;
    if ( b === parentId ) return a;
  }
  return "";
}

/**
 * Mirrored standing (house rule). A character's rank with their stronger side is how the whole other side sees
 * them: first rank -> first negative rank, and so on. A faction on the other side uses whichever is worse.
 * sideRank(parentId) gives the un-mirrored rank with a side.
 */
function mirror(f, base, sideRank) {
  const side = f.kind === "parent" ? f.id : f.parent;
  const other = side ? oppositeOf(side) : "";
  if ( !other ) return base;
  return L.mirrorRank(base, sideRank(side), sideRank(other), negRanks().length);
}

/** What a negative rank means, from the GM's setting. */
export function standingEffect(index) {
  if ( index >= 0 ) return "";
  const list = String(S("negativeEffects") ?? "").split(";").map(x => x.trim()).filter(Boolean);
  return list[Math.min(-index, list.length) - 1] ?? "";
}

export function partyScoreFor(factionId) {
  return L.partyScore(scoringRoster().map(a => effScore(a, factionId)), S("partyMethod"));
}

export function partySubScores(parentId) {
  const out = {};
  for ( const s of subsOf(parentId) ) out[s.id] = partyScoreFor(s.id);
  return out;
}

/** Rank from scores alone, before opposed sides are considered. */
export function baseRankIndexFor(actor, f) {
  if ( !f ) return 0;
  const neg = negRanks();
  if ( isDerived(f) ) return L.derivedRankIndex(f, subScores(actor, f.id), ranksOf(f), neg);
  return L.rankIndex(effScore(actor, f.id), ranksOf(f), neg);
}

export function rankIndexFor(actor, f) {
  if ( !f ) return 0;
  return mirror(f, baseRankIndexFor(actor, f), id => baseRankIndexFor(actor, faction(id)));
}

export function basePartyRankIndex(f) {
  if ( !f ) return 0;
  const neg = negRanks();
  if ( isDerived(f) ) return L.derivedRankIndex(f, partySubScores(f.id), ranksOf(f), neg);
  return L.rankIndex(partyScoreFor(f.id), ranksOf(f), neg);
}

export function partyRankIndex(f) {
  if ( !f ) return 0;
  return mirror(f, basePartyRankIndex(f), id => basePartyRankIndex(faction(id)));
}

export function labelFor(index, f) {
  return L.rankLabel(index, ranksOf(f), negRanks(), S("unrankedLabel") || "Neutral");
}

/** Every perk key a character currently qualifies for. */
export function eligibleKeys(actor) {
  const out = new Set();
  const neg = negRanks();
  for ( const f of registry.factions.values() ) {
    const ctx = isDerived(f) ? { subScores: subScores(actor, f.id) } : { score: ownScore(actor, f.id) };
    for ( const pid of L.eligiblePerkIds(f, { ...ctx, ranks: ranksOf(f), negRanks: neg }) ) out.add(perkKey(f.id, pid));
  }
  return out;
}

export function perkStates(actor) {
  return aflag(actor, "perks", {});
}

export function heldKeys(actor) {
  return new Set(Object.entries(perkStates(actor)).filter(([, v]) => v?.held).map(([k]) => k));
}


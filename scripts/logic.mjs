/**
 * Pure rules for the Campaign Ledger. No Foundry globals here, so this file can be tested on its own
 * (see tests/logic.test.mjs).
 */

export const MODULE_ID = "campaign-ledger";

/** Used only when no active module supplies a rank scheme. Thresholds are the generic renown steps. */
export const FALLBACK_RANKS = [
  { key: "rank1", label: "Rank 1", min: 3 },
  { key: "rank2", label: "Rank 2", min: 10 },
  { key: "rank3", label: "Rank 3", min: 25 },
  { key: "rank4", label: "Rank 4", min: 50 }
];

export const RARITY_ORDER = ["", "common", "uncommon", "rare", "veryRare", "legendary", "artifact"];

export const COIN_CP = { pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 };
const COIN_ORDER = ["pp", "gp", "ep", "sp", "cp"];

export const HINTS = {
  start: "Just started",
  half: "About halfway",
  close: "Close to the next rank",
  max: "Highest rank",
  low: "Out of favor"
};

/* -------------------------------------------- */
/*  Ranks                                       */
/* -------------------------------------------- */

/** Sort and clean a list of positive ranks: [{ key, label, min }]. */
export function normalizeRanks(ranks) {
  const out = (Array.isArray(ranks) ? ranks : [])
    .map(r => ({ key: String(r.key ?? r.label ?? "").trim().toLowerCase().replace(/\s+/g, "-"), label: String(r.label ?? r.key ?? ""),
      min: Number(r.min) }))
    .filter(r => r.key && Number.isFinite(r.min) && r.min > 0)
    .sort((a, b) => a.min - b.min);
  return out.length ? out : FALLBACK_RANKS.map(r => ({ ...r }));
}

/**
 * Parse the GM's negative ranks. Format: "Label:score:markup%, ..." e.g. "Unfriendly:-3:0, Hostile:-10:10".
 * A character holds a negative rank when their score is at or below its score.
 * Returns [{ key, label, max, markup }] sorted from mildest to worst.
 */
export function parseNegativeRanks(str) {
  const out = [];
  for ( const part of String(str ?? "").split(",") ) {
    const [label, max, markup] = part.split(":").map(s => s.trim());
    const m = Number(max);
    if ( !label || !Number.isFinite(m) || m >= 0 ) continue;
    out.push({ key: label.toLowerCase().replace(/\s+/g, "-"), label, max: m, markup: Math.max(0, Number(markup) || 0) });
  }
  return out.sort((a, b) => b.max - a.max);
}

/**
 * Rank index for a score. 0 = unranked, 1..n = positive ranks, -1..-m = negative ranks.
 */
export function rankIndex(score, ranks, negRanks = []) {
  const s = Number(score) || 0;
  let pos = 0;
  for ( const r of ranks ) if ( s >= r.min ) pos++;
  if ( pos ) return pos;
  let neg = 0;
  for ( const r of negRanks ) if ( s <= r.max ) neg++;
  return neg ? -neg : 0;
}

export function rankLabel(index, ranks, negRanks = [], unranked = "Neutral") {
  if ( index > 0 ) return ranks[Math.min(index, ranks.length) - 1]?.label ?? unranked;
  if ( index < 0 ) return negRanks[Math.min(-index, negRanks.length) - 1]?.label ?? unranked;
  return unranked;
}

export function rankKey(index, ranks, negRanks = []) {
  if ( index > 0 ) return ranks[Math.min(index, ranks.length) - 1]?.key ?? "";
  if ( index < 0 ) return negRanks[Math.min(-index, negRanks.length) - 1]?.key ?? "";
  return "";
}

/** Index (1-based) of a rank key in a scheme, or 0 when unknown. */
export function indexOfRank(key, ranks) {
  return ranks.findIndex(r => r.key === key) + 1;
}

/**
 * Vague progress toward the next rank, safe to show players: "start", "half", "close", "max" or "low".
 */
export function progressHint(score, ranks, negRanks = []) {
  const s = Number(score) || 0;
  const idx = rankIndex(s, ranks, negRanks);
  if ( idx < 0 || s < 0 ) return "low";
  const lo = idx ? ranks[idx - 1].min : 0;
  const hi = ranks[idx]?.min;
  if ( hi === undefined ) return "max";
  const f = (s - lo) / (hi - lo);
  if ( f < 1 / 3 ) return "start";
  if ( f < 2 / 3 ) return "half";
  return "close";
}

/* -------------------------------------------- */
/*  Parent factions (no score of their own)     */
/* -------------------------------------------- */

/** Is a perk prerequisite satisfied by these subfaction scores? prereq: { anySub: n } or { allSubs: n, subs: [...] } */
export function prereqMet(prereq, subScores) {
  if ( !prereq ) return false;
  const scores = subScores ?? {};
  if ( prereq.anySub !== undefined && prereq.anySub !== null ) {
    return Object.values(scores).some(s => (Number(s) || 0) >= prereq.anySub);
  }
  if ( prereq.allSubs !== undefined && prereq.allSubs !== null ) {
    const ids = prereq.subs?.length ? prereq.subs : Object.keys(scores);
    return ids.length > 0 && ids.every(id => (Number(scores[id]) || 0) >= prereq.allSubs);
  }
  return false;
}

/**
 * Rank of a parent faction, taken from its best subfaction. If the parent has a perk at some rank that needs
 * every listed subfaction (the book's Ambassador), the parent can't show that rank until the perk's
 * prerequisite is met.
 */
export function derivedRankIndex(parent, subScores, ranks, negRanks = []) {
  const values = Object.values(subScores ?? {});
  if ( !values.length ) return 0;
  let best = Math.max(...values.map(s => rankIndex(s, ranks, negRanks)));
  const gates = (parent?.perks ?? []).filter(p => p.prereq?.allSubs !== undefined && p.prereq?.allSubs !== null)
    .map(p => ({ idx: indexOfRank(p.rank, ranks), prereq: p.prereq }))
    .filter(g => g.idx > 0)
    .sort((a, b) => a.idx - b.idx);
  for ( const g of gates ) {
    if ( best >= g.idx && !prereqMet(g.prereq, subScores) ) best = g.idx - 1;
  }
  return best;
}

/**
 * Ids of the perks a character qualifies for with one faction.
 * @param {object} faction      Faction data with perks.
 * @param {object} ctx          { score, subScores, ranks, negRanks }
 */
export function eligiblePerkIds(faction, { score = 0, subScores = {}, ranks, negRanks = [] }) {
  const out = [];
  const idx = rankIndex(score, ranks, negRanks);
  for ( const perk of faction?.perks ?? [] ) {
    if ( perk.prereq ) {
      if ( prereqMet(perk.prereq, subScores) ) out.push(perk.id);
    } else {
      const need = indexOfRank(perk.rank, ranks);
      if ( need > 0 && idx >= need ) out.push(perk.id);
    }
  }
  return out;
}

/* -------------------------------------------- */
/*  Starting-faction bonus (book rule)          */
/* -------------------------------------------- */

/**
 * The first time a score with another subfaction on the same side reaches each rank threshold, the
 * character's starting subfaction gains a bonus.
 * @returns {{ thresholds: number[], bonus: number }}
 */
export function crossRenown({ before, after, reached = [], ranks, table }) {
  if ( !table || after <= before ) return { thresholds: [], bonus: 0 };
  const hit = ranks.filter(r => before < r.min && after >= r.min && !reached.includes(r.min) && Number(table[r.key]) > 0);
  return { thresholds: hit.map(r => r.min), bonus: hit.reduce((s, r) => s + Number(table[r.key]), 0) };
}

/* -------------------------------------------- */
/*  Party renown                                */
/* -------------------------------------------- */

export function partyScore(scores, method = "average") {
  const list = (scores ?? []).map(s => Number(s) || 0);
  if ( !list.length ) return 0;
  if ( method === "lowest" ) return Math.min(...list);
  if ( method === "highest" ) return Math.max(...list);
  return Math.floor(list.reduce((a, b) => a + b, 0) / list.length);
}

/* -------------------------------------------- */
/*  Perk reconciliation                         */
/* -------------------------------------------- */

/**
 * Compare what a character qualifies for with what they hold and what is already waiting for approval.
 * All inputs are Sets of perk keys; overrides is { key: "declined" | "kept" | "" }.
 */
export function reconcilePerks({ eligible, held, pendingGrant, pendingRevoke, overrides = {} }) {
  const out = { grant: [], revoke: [], dropGrant: [], dropRevoke: [], clearOverride: [] };
  for ( const key of eligible ) {
    if ( pendingRevoke.has(key) ) out.dropRevoke.push(key);
    if ( overrides[key] === "kept" ) out.clearOverride.push(key);
    if ( !held.has(key) && !pendingGrant.has(key) && overrides[key] !== "declined" ) out.grant.push(key);
  }
  for ( const key of pendingGrant ) if ( !eligible.has(key) ) out.dropGrant.push(key);
  for ( const key of held ) {
    if ( eligible.has(key) ) continue;
    if ( !pendingRevoke.has(key) && overrides[key] !== "kept" ) out.revoke.push(key);
  }
  for ( const [key, v] of Object.entries(overrides) ) {
    if ( v === "declined" && !eligible.has(key) ) out.clearOverride.push(key);
  }
  return out;
}

/* -------------------------------------------- */
/*  Prices                                      */
/* -------------------------------------------- */

/**
 * Discount percent for a party rank.
 * @param {number} rankIdx          Party rank index with the vendor's faction.
 * @param {object[]} discounts      [{ rank, percent, maxRarity? }]
 * @param {object[]} ranks          The faction's rank scheme.
 * @param {string} rarity           Item rarity key ("" for mundane).
 * @param {boolean} enforceRarity   Apply the maxRarity limits.
 */
export function discountPercent({ rankIdx, discounts = [], ranks, rarity = "", enforceRarity = true }) {
  if ( rankIdx <= 0 ) return 0;
  const itemRarity = Math.max(0, RARITY_ORDER.indexOf(rarity ?? ""));
  let best = 0;
  for ( const d of discounts ) {
    const need = indexOfRank(d.rank, ranks);
    if ( !need || rankIdx < need ) continue;
    if ( enforceRarity && d.maxRarity !== undefined && d.maxRarity !== null ) {
      const cap = RARITY_ORDER.indexOf(d.maxRarity);
      if ( cap >= 0 && itemRarity > cap ) continue;
    }
    best = Math.max(best, Number(d.percent) || 0);
  }
  return best;
}

/** Markup percent for a negative party rank. */
export function markupPercent(rankIdx, negRanks = []) {
  if ( rankIdx >= 0 ) return 0;
  return negRanks[Math.min(-rankIdx, negRanks.length) - 1]?.markup ?? 0;
}

/**
 * Final price in copper. A GM override replaces the item's price and the vendor multiplier; the rank
 * adjustment (discount or markup) is then applied unless the line is marked noDiscount.
 */
export function finalPriceCp({ baseCp = 0, overrideCp = null, multiplier = 1, discountPct = 0, markupPct = 0, noDiscount = false }) {
  const hasOverride = overrideCp !== null && overrideCp !== undefined && overrideCp !== "" && Number.isFinite(Number(overrideCp));
  let p = hasOverride ? Number(overrideCp) : (Number(baseCp) || 0) * (Number(multiplier) > 0 ? Number(multiplier) : 1);
  if ( !noDiscount ) p = p * (1 - (Number(discountPct) || 0) / 100) * (1 + (Number(markupPct) || 0) / 100);
  return Math.max(0, Math.round(p));
}

export function sellPriceCp(baseCp, rate) {
  return Math.max(0, Math.floor((Number(baseCp) || 0) * Math.min(1, Math.max(0, Number(rate) || 0))));
}

/* -------------------------------------------- */
/*  Coins                                       */
/* -------------------------------------------- */

export function cleanWallet(wallet) {
  const out = {};
  for ( const k of COIN_ORDER ) out[k] = Math.max(0, Math.floor(Number(wallet?.[k]) || 0));
  return out;
}

export function walletCp(wallet, values = COIN_CP) {
  return COIN_ORDER.reduce((s, k) => s + (Math.floor(Number(wallet?.[k]) || 0) * (values[k] ?? 0)), 0);
}

/**
 * Add an amount in copper, as gold, silver and copper (no platinum or electrum is handed out).
 */
export function addCoins(wallet, amountCp, values = COIN_CP) {
  const out = cleanWallet(wallet);
  let left = Math.max(0, Math.round(amountCp));
  for ( const k of ["gp", "sp", "cp"] ) {
    const n = Math.floor(left / values[k]);
    out[k] += n;
    left -= n * values[k];
  }
  return out;
}

/**
 * Pay a cost in copper from a wallet. Coins are spent largest first without overpaying; if that leaves a
 * remainder, the smallest coin that covers it is broken and change comes back as gold, silver and copper.
 * @returns {{ ok: boolean, wallet: object }}
 */
export function payCoins(wallet, costCp, values = COIN_CP) {
  const out = cleanWallet(wallet);
  let left = Math.max(0, Math.round(costCp));
  if ( walletCp(out, values) < left ) return { ok: false, wallet: out };
  for ( const k of COIN_ORDER ) {
    const n = Math.min(out[k], Math.floor(left / values[k]));
    out[k] -= n;
    left -= n * values[k];
  }
  if ( left > 0 ) {
    const k = [...COIN_ORDER].reverse().find(c => out[c] > 0 && values[c] > left);
    if ( !k ) return { ok: false, wallet: cleanWallet(wallet) };
    out[k] -= 1;
    return { ok: true, wallet: addCoins(out, values[k] - left, values) };
  }
  return { ok: true, wallet: out };
}

export function formatCp(cp) {
  let left = Math.max(0, Math.round(Number(cp) || 0));
  if ( !left ) return "0 gp";
  const parts = [];
  for ( const k of ["gp", "sp", "cp"] ) {
    const n = Math.floor(left / COIN_CP[k]);
    if ( n ) parts.push(`${n.toLocaleString("en-US")} ${k}`);
    left -= n * COIN_CP[k];
  }
  return parts.join(" ");
}

/* -------------------------------------------- */
/*  Clocks                                      */
/* -------------------------------------------- */

export function clampClock(value, size) {
  return Math.min(Math.max(0, Math.round(Number(value) || 0)), Math.max(1, Math.round(Number(size) || 1)));
}

/**
 * Parse outcome bands for a clock roll: "1-2:-1, 3-5:0, 6:+1" -> [{ min, max, delta }].
 */
export function parseBands(str) {
  const out = [];
  for ( const part of String(str ?? "").split(",") ) {
    const m = part.trim().match(/^(-?\d+)(?:\s*-\s*(-?\d+))?\s*:\s*([+-]?\d+)$/);
    if ( !m ) continue;
    const a = Number(m[1]);
    const b = m[2] !== undefined ? Number(m[2]) : a;
    out.push({ min: Math.min(a, b), max: Math.max(a, b), delta: Number(m[3]) });
  }
  return out;
}

/** How far a roll total moves a clock. With no bands, the total itself is added. */
export function rollDelta(total, bands) {
  if ( !bands?.length ) return total;
  return bands.find(b => total >= b.min && total <= b.max)?.delta ?? 0;
}

/* -------------------------------------------- */
/*  Time                                        */
/* -------------------------------------------- */

/** Seconds from a time of day to the next dawn (always more than 0). */
export function secondsToNextDawn(secondOfDay, dawnSecond, secondsPerDay) {
  const d = ((dawnSecond - secondOfDay) % secondsPerDay + secondsPerDay) % secondsPerDay;
  return d === 0 ? secondsPerDay : d;
}

export function dayNumber(worldTime, startTime, secondsPerDay) {
  return Math.floor((worldTime - startTime) / secondsPerDay) + 1;
}

/* -------------------------------------------- */
/*  Perk uses                                   */
/* -------------------------------------------- */

/** Maximum uses of a perk. "score" means the character's Renown Score with the faction. */
export function usesMax(perk, score = 0) {
  const m = perk?.uses?.max;
  if ( m === "score" ) return Math.max(0, Number(score) || 0);
  return Math.max(0, Number(m) || 0);
}

/** Does a perk's counter come back at dawn? Long-rest recovery counts when the dawn house rule is on. */
export function resetsAtDawn(perk, dawnRule = true) {
  const r = perk?.uses?.recovery;
  return r === "dawn" || (dawnRule && r === "longRest");
}

/* -------------------------------------------- */
/*  Perk lines (dashboard faction editor)       */
/* -------------------------------------------- */

/**
 * Parse the faction editor's perk list. One perk per line:
 *   Rank | Name | Text | extra
 * extra is optional: "request", "uses 3 dawn" (recovery: dawn, longRest, manual, never) or "request uses 3".
 */
export function parsePerkLines(text, ranks) {
  const out = [];
  const seen = {};
  for ( const raw of String(text ?? "").split("\n") ) {
    const parts = raw.split("|").map(s => s.trim());
    if ( parts.length < 2 || !parts[0] || !parts[1] ) continue;
    const want = parts[0].toLowerCase();
    const rank = ranks.find(r => r.key === want || r.label.toLowerCase() === want);
    if ( !rank ) continue;
    seen[rank.key] = (seen[rank.key] ?? 0) + 1;
    const perk = { id: seen[rank.key] > 1 ? `${rank.key}-${seen[rank.key]}` : rank.key, rank: rank.key, name: parts[1], text: parts[2] ?? "", kind: "narrative" };
    const extra = (parts[3] ?? "").toLowerCase();
    const uses = extra.match(/uses\s+(\d+)(?:\s+(dawn|longrest|manual|never))?/);
    if ( /\brequest\b/.test(extra) ) { perk.kind = "request"; perk.request = true; }
    if ( uses ) {
      const rec = { dawn: "dawn", longrest: "longRest", manual: "manual", never: "never" }[uses[2]] ?? (perk.request ? "request" : "manual");
      perk.uses = { max: Number(uses[1]), recovery: rec };
      if ( !perk.request ) perk.kind = "uses";
    }
    out.push(perk);
  }
  return out;
}

export function formatPerkLines(perks, ranks) {
  return (perks ?? []).map(p => {
    const label = ranks.find(r => r.key === p.rank)?.label ?? p.rank;
    const extra = [p.request ? "request" : "", p.uses ? `uses ${p.uses.max}${p.uses.recovery && p.uses.recovery !== "request" ? ` ${p.uses.recovery}` : ""}` : ""]
      .filter(Boolean).join(" ");
    return [label, p.name, p.text ?? "", extra].join(" | ").replace(/\s\|\s$/, "");
  }).join("\n");
}

/* -------------------------------------------- */
/*  House rules (pure parts, unit-tested)       */
/* -------------------------------------------- */

/** Rival loss: gaining renown with one of a mutually hostile pair costs this much with the other (rounded down). */
export function rivalLossAmount(amount, mode = "half") {
  const rate = { half: 0.5, full: 1 }[mode] ?? 0;
  return amount > 0 ? Math.floor(amount * rate) : 0;
}

/**
 * Opposed sides: a rank with the stronger side is how the other side sees you (first rank -> first negative rank,
 * and so on, capped at the last negative rank). A faction uses whichever is worse, its own rank or the mirror.
 * Nothing is mirrored if the character is at least as strong with this side as with the other.
 */
export function mirrorRank(base, sideIdx, otherIdx, negCount) {
  if ( !negCount || otherIdx <= 0 || otherIdx <= sideIdx ) return base;
  return Math.min(base, -Math.min(otherIdx, negCount));
}

/** Charter territory: +1 for active roster characters with the faction whose territory holds the charter. */
export function charterBonusFor({ isCharterFaction = false, onRoster = false, active = false } = {}) {
  return isCharterFaction && onRoster && active ? 1 : 0;
}

/** A lump training fee's refund if training stops now: the share for unused days, rounded down. */
export function lumpRefund(paidCp, days, done) {
  if ( !paidCp || !days ) return 0;
  return Math.floor(paidCp * Math.max(0, days - done) / days);
}

/* -------------------------------------------- */
/*  Vendor restock at dawn                      */
/* -------------------------------------------- */

/** rarity:every:amount. every = dawns between restocks (0 = never); amount = units, or "all" to fill up. */
export const RESTOCK_DEFAULT = "common:1:all, uncommon:3:1, rare:7:1, veryRare:14:1, legendary:0:0, artifact:0:0";

export function parseRestock(str) {
  const out = {};
  for ( const part of String(str ?? "").split(",") ) {
    const m = part.trim().match(/^([a-zA-Z]+)\s*:\s*(\d+)\s*:\s*(all|\d+)$/i);
    if ( m ) out[m[1]] = { every: Number(m[2]), amount: m[3].toLowerCase() === "all" ? "all" : Number(m[3]) };
  }
  return Object.keys(out).length ? out : parseRestock(RESTOCK_DEFAULT);
}

/**
 * Restock one counted stock line at a dawn. Lines with unlimited stock or no "full" level never change.
 * The timer runs from the last restock, or from when the line was last full.
 * @returns {{ line: object, added: number }}
 */
export function restockLine(line, dawn, rules) {
  const out = { ...line };
  const counted = out.qty !== null && out.qty !== undefined && out.qty !== "";
  const full = Number(out.full);
  if ( !counted || !Number.isFinite(full) || out.full === null || out.full === "" || full <= 0 ) return { line: out, added: 0 };
  const qty = Number(out.qty) || 0;
  if ( qty >= full ) { out.restockedAt = dawn; return { line: out, added: 0 }; }
  const rule = rules[out.rarity || "common"] ?? rules.common ?? { every: 0, amount: 0 };
  if ( !rule.every ) return { line: out, added: 0 };
  if ( dawn - (Number(out.restockedAt) || 0) < rule.every ) return { line: out, added: 0 };
  const added = rule.amount === "all" ? full - qty : Math.min(Number(rule.amount) || 0, full - qty);
  out.qty = qty + added;
  out.restockedAt = dawn;
  return { line: out, added };
}

/** Is a clock due for its dawn roll? */
export function rollDue(clock, dawn) {
  const every = Math.max(0, Math.round(Number(clock?.rollEvery) || 0));
  return every > 0 && dawn - (Number(clock.lastRolled) || 0) >= every;
}

/* -------------------------------------------- */
/*  Rumors, news and bounty hunters             */
/* -------------------------------------------- */

export const RUMOR_SOURCES = ["a sailor", "a merchant", "a refugee", "a soldier on leave", "a traveler", "the tax collector", "a caravan guard"];

/** What the front looks like after a front clock's roll moves by delta. `side` is who the clock tracks ("The enemy" by
 *  default; the Ledger's "frontSide" setting, "The Alliance" in the WoW world). */
export function frontNews(delta, side = "The enemy") {
  if ( delta < 0 ) return `${side} has lost ground on the front.`;
  if ( delta > 0 ) return `${side} has pushed back on the front.`;
  return "The front is holding; neither side has moved.";
}

/** Pick one item; rnd returns [0, 1). Entries may carry a weight (default 1). */
export function weightedPick(list, rnd = Math.random) {
  const items = (list ?? []).filter(x => (Number(x?.weight ?? 1) || 0) > 0);
  if ( !items.length ) return null;
  const total = items.reduce((s, x) => s + (Number(x.weight ?? 1) || 1), 0);
  let r = rnd() * total;
  for ( const x of items ) { r -= Number(x.weight ?? 1) || 1; if ( r < 0 ) return x; }
  return items.at(-1);
}

/** How hard the bounty hunters hit, by how many times they've been sent. */
export function hunterDifficulty(times) {
  return ["Medium", "Hard", "Deadly"][Math.min(2, Math.max(0, (Number(times) || 1) - 1))];
}

/* -------------------------------------------- */
/*  The ending (GM)                             */
/* -------------------------------------------- */

export const ENDING_TIERS_DEFAULT = "Stand:10, Scarred:20, Fallen:30, Consumed";

/** "Stand:10, Scarred:20, Fallen:30, Consumed" -> [{ name, max }], the last with max Infinity. */
export function parseTiers(str) {
  const out = [];
  for ( const part of String(str ?? "").split(",") ) {
    const m = part.trim().match(/^([^:]+?)\s*(?::\s*(-?\d+))?$/);
    if ( m && m[1] ) out.push({ name: m[1].trim(), max: m[2] === undefined ? Infinity : Number(m[2]) });
  }
  if ( out.length < 2 ) return parseTiers(ENDING_TIERS_DEFAULT);
  out.sort((a, b) => a.max - b.max);
  return out;
}

export function endingTier(score, tiers) {
  return tiers.find(t => score <= t.max) ?? tiers.at(-1);
}

/** The devastation score: blight levels, clocks that count, and the GM's own entries. */
export function endingScore({ blight = [], clocks = [], entries = [] } = {}) {
  const b = blight.reduce((s, n) => s + (Number(n) || 0), 0);
  const c = clocks.reduce((s, k) => s + Math.round((Number(k.value) || 0) * (Number(k.weight) || 0)), 0);
  const e = entries.reduce((s, x) => s + (Number(x.delta) || 0), 0);
  return { blight: b, clocks: c, entries: e, total: b + c + e };
}

/* -------------------------------------------- */
/*  The charter (bastion)                       */
/* -------------------------------------------- */

export const FACILITY_SIZES = {
  cramped: { label: "Cramped", buildGp: 500, days: 20, upkeepGp: 2 },
  roomy:   { label: "Roomy",   buildGp: 1000, days: 45, upkeepGp: 5 },
  vast:    { label: "Vast",    buildGp: 3000, days: 125, upkeepGp: 10 }
};

/** Upkeep owed per bastion turn: every facility that is built (ready or damaged) and not seized. */
export function upkeepCp(facilities = []) {
  return facilities.filter(f => f.state === "ready" || f.state === "damaged")
    .reduce((s, f) => s + Math.round((Number(f.upkeepGp) || 0) * 100), 0);
}

/** Consecutive missed turns, counting back from the newest closed turn. */
export function missStreak(turns = []) {
  let n = 0;
  for ( const t of [...turns].reverse() ) {
    if ( t.open ) continue;
    if ( t.missed ) n++;
    else break;
  }
  return n;
}

/**
 * Advance the charter to a dawn. An open turn that falls due unpaid is closed as missed: what it owed moves
 * to arrears with interest. Then a new turn opens. Returns { charter, closed, opened }.
 */
export function advanceCharter(charter, dawn, { upkeep = 0, interestPct = 0 } = {}) {
  const c = cloneData(charter);
  const closed = [];
  let opened = null;
  if ( !c.granted ) return { charter: c, closed, opened };
  c.turns ??= [];
  let guard = 0;
  let open = c.turns.find(t => t.open);
  while ( open && dawn >= open.dueDawn && guard++ < 52 ) {
    open.open = false;
    if ( !open.paid ) {
      open.missed = true;
      const owed = (open.taxCp + open.upkeepCp);
      c.arrearsCp = Math.round((Number(c.arrearsCp) || 0) + owed * (1 + (Number(interestPct) || 0) / 100));
    }
    closed.push({ ...open });
    opened = { n: open.n + 1, open: true, startDawn: open.dueDawn, dueDawn: open.dueDawn + c.turnDays,
      taxCp: Math.round((Number(c.taxGp) || 0) * 100), upkeepCp: upkeep, paid: false, missed: false };
    c.turns.push(opened);
    open = opened;
  }
  if ( !c.turns.length ) {
    opened = { n: 1, open: true, startDawn: dawn, dueDawn: dawn + c.turnDays, taxCp: Math.round((Number(c.taxGp) || 0) * 100),
      upkeepCp: upkeep, paid: false, missed: false };
    c.turns.push(opened);
  }
  return { charter: c, closed, opened };
}

/** What paying the open turn costs now: its tax and upkeep plus any arrears. */
export function amountDue(charter) {
  const open = charter?.turns?.find(t => t.open && !t.paid);
  return (open ? open.taxCp + open.upkeepCp : 0) + (Number(charter?.arrearsCp) || 0);
}

function cloneData(o) {
  return JSON.parse(JSON.stringify(o ?? {}));
}

/* -------------------------------------------- */
/*  Roll tables (Campaign Homebrew ships some)  */
/* -------------------------------------------- */

/** A table result's plain text. r: { name, description, text } */
export function resultText(r) {
  return String(r?.name || r?.description || r?.text || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

const TRUTHS = ["true", "partial", "false", "slanted"];

/**
 * Rumors from a roll table's results. A result's flags["campaign-ledger"].rumor may hold { truth, source };
 * its weight carries over. Texts already on the board are skipped.
 */
export function rumorsFromResults(results, existing = []) {
  const have = new Set(existing.map(t => String(t).trim().toLowerCase()));
  const out = [];
  for ( const r of results ?? [] ) {
    const text = resultText(r);
    if ( !text || have.has(text.toLowerCase()) ) continue;
    have.add(text.toLowerCase());
    const meta = r?.flags?.["campaign-ledger"]?.rumor ?? {};
    const truth = TRUTHS.includes(String(meta.truth)) ? String(meta.truth) : "";
    out.push({ text, source: String(meta.source ?? "").trim(), truth, weight: Math.max(1, Number(r?.weight) || 1) });
  }
  return out;
}

/** Charter event lines ("weight | min blight | text") from a roll table's results. flags["campaign-ledger"].event.minBlight */
export function eventLinesFromResults(results) {
  return (results ?? []).map(r => {
    const text = resultText(r);
    if ( !text ) return null;
    const min = Math.max(0, Math.min(5, Number(r?.flags?.["campaign-ledger"]?.event?.minBlight) || 0));
    return `${Math.max(0, Number(r?.weight ?? 1) || 0)} | ${min} | ${text}`;
  }).filter(Boolean).join("\n");
}

/* -------------------------------------------- */
/*  The Charter House (the charter's plot)      */
/* -------------------------------------------- */

/** The plot in the capital, in grid squares (the street is drawn below it). */
export const PLOT = { w: 26, h: 14 };

/** Where rooms can stand: the starting room in the middle and five lots staked out around it. */
export const DEFAULT_LOTS = [
  { id: "hall", x: 9, y: 5, w: 8, h: 6, label: "The charter" },
  { id: "north", x: 9, y: 1, w: 8, h: 4, label: "North lot" },
  { id: "nw", x: 2, y: 1, w: 7, h: 5, label: "North-west lot" },
  { id: "sw", x: 2, y: 6, w: 7, h: 5, label: "South-west lot" },
  { id: "ne", x: 17, y: 1, w: 7, h: 5, label: "North-east lot" },
  { id: "se", x: 17, y: 6, w: 7, h: 5, label: "South-east lot" }
];

/** The lot (or room) under a point in squares, or null. */
export function lotAt(lots, x, y) {
  return (lots ?? []).find(l => x >= l.x && x < l.x + l.w && y >= l.y && y < l.y + l.h) ?? null;
}

/** Hireling wages per bastion turn, in copper. rate: 0.75 with a drill hall (barracks tier 2+). */
export function wagesCp(people = [], rate = 1) {
  return Math.round(people.reduce((s, p) => s + Math.round((Number(p.wageGp) || 0) * 100), 0) * rate);
}

/** The wage rate: a quarter cheaper with a ready barracks at tier 2 or more. */
export function wageRate(charter) {
  const b = (charter?.rooms ?? []).find(r => r.type === "barracks" && (Number(r.tier) || 1) >= 2 && roomState(r, charter?.facilities ?? []) === "ready");
  return b ? 0.75 : 1;
}

/** Everything the charter owes each turn besides tax: facility upkeep and hireling wages. */
export function charterUpkeepCp(charter) {
  return upkeepCp(charter?.facilities ?? []) + wagesCp(charter?.people ?? [], wageRate(charter));
}

/* ---------- Hirelings: jobs and loyalty ---------- */

export const JOBS = { staff: "Works in a room", guard: "Guard" };
export const LOYALTY = { start: 3, max: 5, paid: 1, missed: -1, works: 2 };
export const LOYALTY_LABELS = ["Gone", "Bitter", "Grumbling", "Steady", "Loyal", "Devoted"];
/** Rooms a staff hireling makes better at crafting (+1 at the station). */
export const STAFF_CRAFT = ["kitchen", "forge", "alchemy", "tannery"];

export const job = p => p?.job === "guard" ? "guard" : "staff";
export function loyalty(p) {
  const raw = p?.loyalty;
  const v = raw === null || raw === undefined || raw === "" ? LOYALTY.start : Number(raw);
  return Number.isFinite(v) ? Math.max(0, Math.min(LOYALTY.max, Math.round(v))) : LOYALTY.start;
}
/** Does the hireling actually work? Grumbling (2) or better. */
export const working = p => loyalty(p) >= LOYALTY.works;
/** Would they help thieves? Bitter (1) or worse. */
export const disloyal = p => loyalty(p) <= 1;

/** Is a room staffed: someone with the staff job, working, assigned there. */
export function staffed(room, people = []) {
  return !!room && people.some(p => job(p) === "staff" && p.roomId === room.id && working(p));
}

/** Guards on duty add to the defence against thieves: +1 each, at most +2. */
export function guardBonus(people = []) {
  return Math.min(2, people.filter(p => job(p) === "guard" && working(p)).length);
}

/** The crafting bonus at a charter room's station: its tier (+0 to +2) and +1 if it's staffed. */
export function stationBonus(room, people = []) {
  if ( !room ) return 0;
  const tier = Math.max(0, Math.min(2, (Number(room.tier) || 1) - 1));
  return tier + (STAFF_CRAFT.includes(room.type) && staffed(room, people) ? 1 : 0);
}

/**
 * Loyalty after bastion turns close: +1 for each paid turn, -2 for each missed one. Hirelings at 0 leave.
 * Returns { people, left: [names], changed: [{ name, from, to }] }.
 */
export function loyaltyAfterTurns(people = [], turns = []) {
  const left = [], changed = [], kept = [];
  for ( const p of people ) {
    const from = loyalty(p);
    let to = from;
    for ( const t of turns ) to = Math.max(0, Math.min(LOYALTY.max, to + (t.paid ? LOYALTY.paid : t.missed ? LOYALTY.missed : 0)));
    if ( to !== from ) changed.push({ name: p.name, from, to });
    if ( to <= 0 ) left.push(p.name); else kept.push({ ...p, loyalty: to });
  }
  return { people: kept, left, changed };
}

/** What a full threat clock does, for the panels. */
export const THREAT_FULL = {
  raid: "Raiders break in: a room is damaged, they grab a d4 twentieths of the treasury (none from a vault), and a guard is wounded or a hireling scared. They come back: the clock starts over.",
  thieves: "Thieves rob the treasury: a d4 tenths of it. A vault keeps it safe unless a bitter hireling lets them in. The clock starts over.",
  fire: "The fire takes its room (or a random one): damaged, half the goods stored there burned. Without a well it spreads to one more room. Then it's out: the clock is removed.",
  collapse: "Its room (or a random one) falls in: damaged, and whoever works there is hurt. The clock is removed.",
  blight: "The blight takes its room (or a random one): damaged, food in the larder turns ripe without anyone noticing, and hirelings working there fall sick. It keeps creeping: the clock starts over.",
  other: "Nothing happens by itself; it's yours to decide."
};

/** Rooms that can be damaged: ready ones. */
export function damageable(rooms = [], facilities = []) {
  return rooms.filter(r => roomState(r, facilities) === "ready");
}

/** Pick a room to hit: the threat's own room if it can be damaged, else a random ready one (or null). */
export function strikeTarget(rooms = [], facilities = [], roomId = null, rnd = Math.random, exclude = []) {
  const list = damageable(rooms, facilities).filter(r => !exclude.includes(r.id));
  const own = list.find(r => r.id === roomId);
  if ( own ) return own;
  return list.length ? list[Math.floor(rnd() * list.length)] : null;
}

/** Raiders grab what they can: a d4 twentieths of the treasury (5% a point), nothing if the vault is ready. */
export function raidLootCp(treasuryCp, { roll = 1, vault = false } = {}) {
  if ( vault ) return 0;
  return Math.floor(Math.max(0, Number(treasuryCp) || 0) * Math.max(1, Math.min(4, Number(roll) || 1)) * 5 / 100);
}

/** Fire burns half the stored lots (rounded up), chosen at random. Returns { kept, burned }. */
export function burnLots(lots = [], rnd = Math.random) {
  const order = lots.map(l => ({ l, k: rnd() })).sort((a, b) => a.k - b.k).map(x => x.l);
  const n = Math.ceil(lots.length / 2);
  const burned = order.slice(0, n);
  return { kept: lots.filter(l => !burned.includes(l)), burned };
}

/** Which Campaign Professions store a room holds: the larder's perishables, or the vault's (also a storeroom's) goods. */
export function storeOf(room) {
  return room?.type === "larder" ? "larder" : ["vault", "storeroom"].includes(room?.type) ? "vault" : null;
}

/**
 * Thieves strike the treasury. roll: a d4, each point a tenth of the treasury. A ready vault keeps it all safe,
 * unless an insider (a bitter hireling) opens it; an insider also doubles the take. Returns copper stolen.
 */
export function theftCp(treasuryCp, { roll = 1, vault = false, insider = false } = {}) {
  const t = Math.max(0, Number(treasuryCp) || 0);
  if ( vault && !insider ) return 0;
  const pct = Math.min(100, Math.max(1, Number(roll) || 1) * 10 * (insider ? 2 : 1));
  return Math.floor(t * pct / 100);
}

/** A room's state: its facility's state, or the room's own (the starting room has no facility). */
export function roomState(room, facilities = []) {
  if ( room?.facilityId ) return facilities.find(f => f.id === room.facilityId)?.state ?? "planned";
  return room?.state ?? "ready";
}

/** Income each turn from rooms that are working (Ready; Damaged ones earn half). */
export function incomeCp(rooms = [], facilities = []) {
  return rooms.reduce((s, r) => {
    const st = roomState(r, facilities);
    const gp = Number(r.incomeGp) || 0;
    if ( st === "ready" ) return s + Math.round(gp * 100);
    if ( st === "damaged" ) return s + Math.round(gp * 50);
    return s;
  }, 0);
}

/** How far along a project is at a dawn: { days, total, left, pct, done }. */
export function projectProgress(p, dawn) {
  const total = Math.max(1, Math.round(Number(p?.days) || 1));
  const days = Math.max(0, Math.min(total, (Number(dawn) || 0) - (Number(p?.startDawn) || 0)));
  return { days, total, left: total - days, pct: Math.round((days / total) * 100), done: days >= total };
}

/** A facility being built: progress from its start dawn to its ready dawn. */
export function buildProgress(f, dawn) {
  if ( !f?.readyDawn ) return null;
  const start = Number(f.startDawn ?? f.readyDawn - (FACILITY_SIZES[f.size]?.days ?? 20));
  return projectProgress({ days: f.readyDawn - start, startDawn: start }, dawn);
}

/** The next size up for an upgrade, or null at the largest. */
export function nextSize(size) {
  const order = Object.keys(FACILITY_SIZES);
  const i = order.indexOf(size);
  return i >= 0 && i < order.length - 1 ? order[i + 1] : null;
}

/** A money-book entry (newest last, 80 kept): returns { treasuryCp, book } to merge into the charter. */
export function bookEntry(charter, { cp, text, date = "", by = "" }) {
  const treasuryCp = Math.round((Number(charter?.treasuryCp) || 0) + (Number(cp) || 0));
  const book = [...(charter?.book ?? []), { cp: Math.round(Number(cp) || 0), text: String(text ?? ""), date, by, balanceCp: treasuryCp }].slice(-80);
  return { treasuryCp, book };
}

/* -------------------------------------------- */
/*  Charter expansion (0.7.0)                   */
/* -------------------------------------------- */

/** Land next door that can be bought: where it lies (in squares, the base plot is 0,0 to 26,14), its lots and price. */
export const PARCELS = {
  east: { label: "The plot to the east", rect: { x: 26, y: 0, w: 12, h: 14 }, costGp: 600, days: 3,
    lots: [{ id: "e1", x: 28, y: 1, w: 8, h: 5, label: "East lot" }, { id: "e2", x: 28, y: 6, w: 8, h: 5, label: "South-east yard lot" }] },
  west: { label: "The plot to the west", rect: { x: -12, y: 0, w: 12, h: 14 }, costGp: 600, days: 3,
    lots: [{ id: "w1", x: -10, y: 1, w: 8, h: 5, label: "West lot" }, { id: "w2", x: -10, y: 6, w: 8, h: 5, label: "South-west yard lot" }] },
  back: { label: "The land behind", rect: { x: 0, y: -7, w: 26, h: 7 }, costGp: 900, days: 5,
    lots: [{ id: "b1", x: 2, y: -6, w: 7, h: 5, label: "Back lot, west" }, { id: "b2", x: 9, y: -6, w: 8, h: 5, label: "Back lot" }, { id: "b3", x: 17, y: -6, w: 7, h: 5, label: "Back lot, east" }] }
};

/** The area the charter owns: the base plot plus the parcels bought. */
export function ownedRect(owned = []) {
  let x0 = 0, y0 = 0, x1 = PLOT.w, y1 = PLOT.h;
  for ( const k of owned ) {
    const r = PARCELS[k]?.rect;
    if ( !r ) continue;
    x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** What the map shows: the owned area, a strip of each parcel still for sale, and the street. */
export function viewRect(owned = [], { strip = 3, street = 2.4 } = {}) {
  const o = ownedRect(owned);
  let x0 = o.x, x1 = o.x + o.w, y0 = o.y;
  if ( !owned.includes("west") ) x0 -= strip;
  if ( !owned.includes("east") ) x1 += strip;
  if ( !owned.includes("back") ) y0 -= strip;
  return { x: x0, y: y0, w: x1 - x0, h: (o.y + o.h + street) - y0 };
}

/** Every lot the charter can build on: the base plot's and those on bought land. */
export function allLots(baseLots, owned = []) {
  return [...(baseLots ?? []), ...owned.flatMap(k => (PARCELS[k]?.lots ?? []).map(l => ({ ...l, parcel: k })))];
}

/** Two lots side by side (sharing a whole edge) can be joined into one big room. Returns the joined rectangle or null. */
export function joinRects(a, b) {
  if ( !a || !b ) return null;
  const sameRow = a.y === b.y && a.h === b.h && (a.x + a.w === b.x || b.x + b.w === a.x);
  const sameCol = a.x === b.x && a.w === b.w && (a.y + a.h === b.y || b.y + b.h === a.y);
  if ( !sameRow && !sameCol ) return null;
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: sameRow ? a.w + b.w : a.w, h: sameCol ? a.h + b.h : a.h };
}

/** Improvements outside the rooms: cost, days, and what they do. */
export const GROUNDS = {
  stoneWall: { label: "Stone wall", costGp: 400, days: 20, defence: 1, text: "Replaces the palisade. +1 defence." },
  gate: { label: "Fortified gate", costGp: 200, days: 10, defence: 1, text: "Iron-bound gate. +1 defence." },
  tower: { label: "Watchtower", costGp: 300, days: 15, defence: 1, text: "+1 defence, and players see raiders coming: raid threats are shown to everyone." },
  well: { label: "Well", costGp: 80, days: 5, fireDefence: 2, text: "Water on hand: a fire threat that would grow is put out on a d6 roll of 1 or 2." },
  garden: { label: "Herb garden", costGp: 120, days: 10, incomeGp: 2, text: "+2 gp income a turn from herbs and vegetables." },
  training: { label: "Training yard", costGp: 150, days: 10, text: "Practice dummies and targets: a character can spend downtime here to retrain a skill or a fighting style (GM's call)." },
  shrine: { label: "Shrine", costGp: 100, days: 5, text: "A place of the ancestors: once per bastion turn, one character can reroll a failed death save (mark it on use)." }
};

/** The charter's defence: what holds back raiders and thieves. */
export function defence(grounds = [], rooms = []) {
  let d = grounds.reduce((s, g) => s + (GROUNDS[g]?.defence ?? 0), 0);
  if ( rooms.some(r => r.type === "barracks" && (Number(r.tier) || 1) >= 3) ) d += 1;
  return d;
}

/** A threat advance against the charter's defences: raiders and thieves are held off on a d6 at or under defence; fire on the well's number. */
export function threatHeld(kind, roll, { defence: d = 0, fire = 0, vault = 0, guards = 0, thieves = null } = {}) {
  if ( kind === "raid" ) return roll <= d;
  if ( kind === "thieves" ) return roll <= (thieves ?? Math.min(5, Math.max(d, vault) + guards));
  if ( kind === "fire" ) return roll <= fire;
  return false;
}

/** What upgrading a room to a tier costs: tier 2 is half the build cost, tier 3 the full build cost. Days likewise. */
export function tierCost(size, tier) {
  const s = FACILITY_SIZES[size] ?? FACILITY_SIZES.cramped;
  const f = tier >= 3 ? 1 : 0.5;
  return { costGp: Math.round(s.buildGp * f), days: Math.max(1, Math.round(s.days * f)) };
}

/** What each room does at each tier (1 to 3). The crafting bonus is applied by Campaign Professions at the charter's station. */
export const ROOM_TIERS = {
  hall: ["The heart of the charter; long rests here count as safe.", "Feasting hall: once per turn a feast gives everyone who stays Well Fed until the next dawn.", "Hall of the warband: +1 to renown awards made here once per turn (GM)."],
  kitchen: ["Cook meals here (a station for Cooking).", "Well-stocked: +1 to Cooking checks here.", "Master's kitchen: +2 to Cooking checks here; meals feed twice as many."],
  larder: ["Meat and fish stored here don't spoil.", "Smokehouse: +1 to Cooking checks with stored meat; stored lots keep their full value.", "Cold cellar: stored lots sell for a quarter more."],
  forge: ["Repair all gear free (Campaign Professions' Forge button); a station for Blacksmithing.", "Master forge: +1 to Blacksmithing checks here.", "Great forge: +2 to Blacksmithing checks here; repairs also restore broken armor in an hour."],
  alchemy: ["A station for Alchemy.", "Distillery: +1 to Alchemy checks here.", "Laboratory: +2 to Alchemy checks here."],
  tannery: ["A station for Leatherworking.", "Vats and frames: +1 to Leatherworking checks here.", "Master tannery: +2 to Leatherworking checks here."],
  infirmary: ["Long rests here are easier (the rest standard drops a step).", "Healers' ward: a long rest here restores all Hit Point Dice.", "House of healing: a long rest here also removes one level of Exhaustion or one disease."],
  barracks: ["Hirelings and replacement recruits come from here.", "Drill hall: hirelings' wages are a quarter cheaper.", "Garrison: +1 defence."],
  trophy: ["Shows off the hunt.", "Hall of trophies: once per turn, +1 to a rumor or renown roll (GM).", "Legendary hall: visitors talk; +1 renown with the charter's faction each turn a new trophy is hung (GM)."],
  stable: ["Mounts are kept and cared for.", "Kennels: a mount here is rested and ready (no exhaustion from forced marches).", "Wolf pens: journeys from the capital take a day less per stage (GM)."],
  vault: ["Gold here is safe from theft, unless someone inside helps.", "Strongroom: a thieves threat that would grow is held off on a d6 roll of 1 or 2.", "Hidden vault: the treasury can't be seized for unpaid dues."],
  wartable: ["Shows the regions and the blight (Campaign Atlas).", "Spymaster's table: once per turn, learn whether a rumor is true (GM).", "Command table: once per turn, the GM tells you the next front news before it happens."],
  bedrooms: ["Beds for the party; long rests count as safe.", "Comfortable: a long rest here grants temporary Hit Points equal to your level at the next dawn.", "Fine quarters: as tier 2, and you start the day with Heroic Inspiration once per turn."],
  storeroom: ["Holds materials (Campaign Professions' Vault storage).", "Shelved and dry: stored lots never spoil.", "Warehouse: stored lots sell for a quarter more."],
  courtyard: ["Open ground inside the walls.", "Paved yard: +1 defence against raiders who reach the walls (GM).", "Parade ground: once per turn, rally: advantage on the next Initiative roll for everyone present."],
  parlor: ["A place to receive guests.", "Reception room: advantage on the first Persuasion check with a visitor here.", "Embassy room: +1 renown with a faction whose envoy you receive here (GM)."],
  other: ["A room.", "Improved.", "Fine."]
};

/** The crafting bonus a room gives at its tier (0, +1, +2) for the professions that use it as a station. */
export const tierBonus = tier => Math.max(0, Math.min(2, (Number(tier) || 1) - 1));

/** Income each turn: the rooms' plus the grounds' (the herb garden). */
export function charterIncomeCp(charter) {
  const grounds = (charter?.grounds ?? []).reduce((s, g) => s + Math.round((GROUNDS[g]?.incomeGp ?? 0) * 100), 0);
  return incomeCp(charter?.rooms ?? [], charter?.facilities ?? []) + grounds;
}

/** What holds threats back for this charter: { defence, fire, vault }. */
export function charterDefences(charter) {
  const rooms = charter?.rooms ?? [];
  const vaultRoom = rooms.find(r => r.type === "vault" && roomState(r, charter?.facilities ?? []) === "ready");
  const people = charter?.people ?? [];
  const d = defence(charter?.grounds ?? [], rooms);
  const vault = vaultRoom ? ((Number(vaultRoom.tier) || 1) >= 2 ? 2 : 0) + (staffed(vaultRoom, people) ? 1 : 0) : 0;
  const guards = guardBonus(people);
  return { defence: d, fire: (charter?.grounds ?? []).includes("well") ? 2 : 0, vault, guards,
    thieves: Math.min(5, Math.max(d, vault) + guards), vaultReady: !!vaultRoom };
}

/** The empty lots a room could be extended into (side by side, the same size along the shared edge). */
export function extendable(room, lots, rooms) {
  if ( !room || (room.lotIds?.length ?? 1) > 1 || room.joinLot ) return [];
  const mine = lots.find(l => l.id === room.lotId);
  const used = new Set(rooms.flatMap(r => [...(r.lotIds ?? [r.lotId]), r.joinLot].filter(Boolean)));
  return lots.filter(l => !used.has(l.id) && l.id !== "hall" && joinRects(mine, l));
}

/* -------------------------------------------- */
/*  The floor plan's look (0.12.0)              */
/* -------------------------------------------- */

/** Building styles for the Charter House plan, one per world. Colours: dark look, then light ("…L"). */
export const PLAN_STYLES = {
  timber: { label: "Timber hall", ground: "#3a4a2e", groundL: "#c9d3b0", floor: "#8a5a34", floorL: "#d9b98f", wall: "#4a2e18", wallL: "#6b4526", street: "#5b5046", streetL: "#b9ada0", font: "Georgia, serif" },
  stone: { label: "Stone keep", ground: "#3d4246", groundL: "#c8ccd0", floor: "#6f7377", floorL: "#d5d7d9", wall: "#2b2f33", wallL: "#5d6166", street: "#4a4c4f", streetL: "#b0b2b4", font: "Georgia, serif" },
  elven: { label: "Elven", ground: "#2f4a3f", groundL: "#c7dccf", floor: "#6c8a6e", floorL: "#dbe8d6", wall: "#c9b48a", wallL: "#a08a5c", street: "#4f5a4c", streetL: "#bfc7b6", font: "\"Palatino Linotype\", serif" },
  dwarven: { label: "Dwarven", ground: "#3f3229", groundL: "#cfc0b0", floor: "#7a5d44", floorL: "#d8c2a7", wall: "#1f1a16", wallL: "#4a3c30", street: "#4b3f36", streetL: "#b5a595", font: "\"Arial Narrow\", sans-serif" },
  gothic: { label: "Gothic", ground: "#2a2630", groundL: "#c9c3cf", floor: "#4d4554", floorL: "#cfc8d6", wall: "#141117", wallL: "#3a3340", street: "#3a3640", streetL: "#aaa4b0", font: "Georgia, serif" },
  desert: { label: "Desert", ground: "#8a6a3e", groundL: "#ead8b3", floor: "#c9a26a", floorL: "#f1dfbd", wall: "#7a5a30", wallL: "#a5834f", street: "#9c8460", streetL: "#d6c39f", font: "Georgia, serif" }
};

/** Emblems for the charter's banner (Font Awesome icons), or "crest" for the charter's own crest image. */
export const EMBLEMS = { "fa-crown": "Crown", "fa-paw": "Wolf's paw", "fa-dragon": "Dragon", "fa-hammer": "Anvil and hammer", "fa-tree": "Tree", "fa-sun": "Sun", "fa-moon": "Moon",
  "fa-skull": "Skull", "fa-shield-halved": "Shield", "fa-feather": "Feather", "fa-fire": "Flame", "fa-gem": "Gem", "fa-anchor": "Anchor", "fa-star": "Star", "fa-eye": "Eye", "fa-bolt": "Lightning" };

/** The charter's look with defaults filled in: { style, emblem, bg, street }. */
export function planLook(look = {}) {
  return { style: PLAN_STYLES[look?.style] ? look.style : "timber", emblem: look?.emblem === "crest" || EMBLEMS[look?.emblem] ? look.emblem : "fa-crown",
    bg: String(look?.bg ?? ""), street: String(look?.street ?? "") };
}

/* -------------------------------------------- */
/*  The herb garden (0.12.0)                    */
/* -------------------------------------------- */

/**
 * Herbalists grow herbs they've gathered. Beds by the garden's tier; what each rarity needs and gives.
 * yield: herbs on a harvest on top of the cutting coming back; a near miss (within 5) gives the cutting and half.
 */
export const GARDEN = {
  beds: [2, 4, 6],
  rarity: {
    common: { label: "Common", tier: 1, days: 3, dc: 10, yield: 2 },
    uncommon: { label: "Uncommon", tier: 2, days: 5, dc: 13, yield: 1 },
    rare: { label: "Rare", tier: 3, days: 7, dc: 16, yield: 1 }
  },
  upgrade: { 2: { costGp: 150, days: 7 }, 3: { costGp: 300, days: 14 } },
  nearMiss: 5
};

/** The garden with its beds made up to its tier: { tier, beds: [{ state: "empty"|"growing"|"ripe"|"spoiled", … }] }. */
export function gardenOf(g) {
  const tier = Math.max(1, Math.min(3, Number(g?.tier) || 1));
  const beds = (Array.isArray(g?.beds) ? g.beds : []).map(b => ({ state: "empty", ...b })).slice(0, GARDEN.beds[tier - 1]);
  while ( beds.length < GARDEN.beds[tier - 1] ) beds.push({ state: "empty" });
  return { tier, beds };
}

/** Can a garden of this tier grow a herb of this rarity? */
export const gardenGrows = (tier, rarity) => !!GARDEN.rarity[rarity] && GARDEN.rarity[rarity].tier <= (Number(tier) || 1);

/** A bed's growth: { days, total, pct, left }. */
export function bedProgress(bed, dawn) {
  const total = Math.max(1, Number(bed?.days) || 1);
  const days = Math.max(0, Math.min(total, (Number(dawn) || 0) - (Number(bed?.plantedDawn) || 0)));
  return { days, total, pct: Math.round(100 * days / total), left: total - days };
}


/**
 * One dawn for the garden (pure). Growing beds that have had their days turn ripe; the rest may spoil: a d20 at or
 * under 1 + the threat's level, rerolled once if a gardener tends them. roll() gives a d20. Returns { garden, ripe, spoiled }.
 */
export function gardenDawn(g, dawn, { threatLevel = 0, gardener = false, roll = () => Math.ceil(Math.random() * 20), spoilNote = "Rot at dawn" } = {}) {
  const out = gardenOf(cloneData(g));
  const ripe = [], spoiled = [];
  const at = 1 + Math.max(0, Math.min(5, Number(threatLevel) || 0));
  out.beds.forEach((b, i) => {
    if ( b.state !== "growing" ) return;
    if ( bedProgress(b, dawn).left <= 0 ) { b.state = "ripe"; ripe.push(i); return; }
    let r = roll();
    if ( r <= at && gardener ) r = roll();
    if ( r <= at ) { b.state = "spoiled"; b.note = spoilNote; spoiled.push(i); }
  });
  return { garden: out, ripe, spoiled };
}

/** What a harvest roll gives: { result: "success"|"near"|"fail", herbs } (herbs counts the cutting that comes back). */
export function harvestOutcome(total, rarity) {
  const R = GARDEN.rarity[rarity] ?? GARDEN.rarity.common;
  if ( total >= R.dc ) return { result: "success", herbs: 1 + R.yield };
  if ( total >= R.dc - GARDEN.nearMiss ) return { result: "near", herbs: 1 + Math.floor(R.yield / 2) };
  return { result: "fail", herbs: 0 };
}

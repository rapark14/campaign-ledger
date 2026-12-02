/**
 * Party status, failed death saves, campaign clocks, the Dawn button and the read-only professions panel.
 */
import * as L from "./logic.mjs";
import { MODULE_ID, S, load, save, esc, isLeadGM, roster, status, STATUSES, setAflags } from "./store.mjs";
import { today, secondsUntilDawn, dayParts } from "./time.mjs";
import { say, resetUses } from "./renown.mjs";
import { coinValues } from "./market.mjs";
import * as T from "./training.mjs";

const PROF = "campaign-professions";

/* -------------------------------------------- */
/*  Party status                                */
/* -------------------------------------------- */

function conditionNames(actor) {
  const out = [];
  for ( const id of actor.statuses ?? [] ) {
    const def = CONFIG.statusEffects?.find(s => s.id === id);
    out.push(game.i18n.localize(def?.name ?? def?.label ?? id));
  }
  return out.sort();
}

export function deathFails(actor) {
  return Math.min(3, Math.max(0, Number(actor?.getFlag(MODULE_ID, "deathFails") ?? 0) || 0));
}

export function partyStatus() {
  const values = coinValues();
  return roster().map(a => {
    const hp = a.system.attributes?.hp ?? {};
    const max = Number(hp.effectiveMax ?? hp.max ?? 0) || 0;
    const value = Number(hp.value ?? 0) || 0;
    const fails = S("persistDeathSaves") && !engineDeathSaves() ? deathFails(a) : (Number(a.system.attributes?.death?.failure ?? 0) || 0);
    return {
      id: a.id, name: a.name, img: a.img, status: status(a), statusLabel: STATUSES[status(a)],
      hp: value, hpMax: max, hpTemp: Number(hp.temp ?? 0) || 0, hpPct: max ? Math.min(100, Math.round((value / max) * 100)) : 0,
      down: value <= 0, exhaustion: Number(a.system.attributes?.exhaustion ?? 0) || 0, conditions: conditionNames(a),
      wealth: L.formatCp(L.walletCp(a.system.currency, values)), deathFails: fails,
      pips: [1, 2, 3].map(n => ({ n, on: n <= fails }))
    };
  });
}

/* -------------------------------------------- */
/*  Failed death saves (house rule)             */
/* -------------------------------------------- */

const SYNC = { [MODULE_ID]: { deathSync: true } };

/** The House Rules Engine owns failed death saves when its "Lingering death saves" rule is on; the ledger steps aside. */
export const engineDeathSaves = () => !!game.modules.get("house-rules-engine")?.active
  && !!game.modules.get("house-rules-engine")?.api?.enabled?.("lingeringDeathSaves");

/** Set the carried failures and the sheet together. */
export async function setDeathFails(actor, n) {
  const v = Math.min(3, Math.max(0, Math.round(Number(n) || 0)));
  return actor.update({ [`flags.${MODULE_ID}.deathFails`]: v, "system.attributes.death.failure": v }, SYNC);
}

/**
 * The system clears failed death saves when a character is healed or stabilizes. When that happens, put the
 * carried failures back. Runs on one GM client only.
 */
export async function onUpdateActor(actor, changes, options) {
  if ( !isLeadGM() || !S("persistDeathSaves") || actor.type !== "character" || engineDeathSaves() ) return;
  if ( options?.[MODULE_ID]?.deathSync ) return;
  const fail = foundry.utils.getProperty(changes, "system.attributes.death.failure");
  if ( fail === undefined || fail === null ) return;
  const carried = deathFails(actor);
  if ( fail > carried ) return setAflags(actor, { deathFails: Math.min(3, fail) }, SYNC);
  if ( fail < carried ) {
    // Three failures means the character died; if they are back, the slate is clean.
    if ( carried >= 3 ) return setAflags(actor, { deathFails: 0 }, SYNC);
    return actor.update({ "system.attributes.death.failure": carried }, SYNC);
  }
}

/** A dnd5e rest finished on this client. A long rest clears carried failures and, with the dawn rule off, long-rest perks. */
export async function onRestCompleted(actor, result) {
  if ( !result?.longRest || actor?.type !== "character" || !actor.isOwner ) return;
  if ( S("persistDeathSaves") && !engineDeathSaves() && (deathFails(actor) || actor.system.attributes?.death?.failure) ) await setDeathFails(actor, 0);
  if ( !S("dawnRule") ) await resetUses(perk => perk.uses?.recovery === "longRest", [actor]);
}

/* -------------------------------------------- */
/*  Clocks                                      */
/* -------------------------------------------- */

export function clocks() {
  return S("clocks") ?? [];
}

export function getClock(idOrName) {
  return clocks().find(c => c.id === idOrName) ?? clocks().find(c => c.name === idOrName) ?? null;
}

export async function saveClock(data) {
  if ( !game.user.isGM ) return null;
  const list = load("clocks");
  const i = list.findIndex(c => c.id === data.id);
  const base = i >= 0 ? list[i] : { id: foundry.utils.randomID(), value: 0 };
  const size = Math.min(60, Math.max(1, Math.round(Number(data.size ?? base.size ?? 6) || 6)));
  const clock = { ...base, ...data, id: base.id, name: String(data.name ?? base.name ?? "Clock").trim() || "Clock", size,
    value: L.clampClock(data.value ?? base.value ?? 0, size), playerVisible: !!(data.playerVisible ?? base.playerVisible),
    formula: String(data.formula ?? base.formula ?? "1d6").trim() || "1d6", bands: String(data.bands ?? base.bands ?? "").trim(),
    note: String(data.note ?? base.note ?? "") };
  if ( i >= 0 ) list[i] = clock;
  else list.push(clock);
  await save("clocks", list);
  return clock;
}

export async function deleteClock(id) {
  await save("clocks", load("clocks").filter(c => c.id !== id));
}

/** Change a clock by an amount, or set it. Fires the clockChange hook, and clockFilled when it fills. */
export async function changeClock(idOrName, { delta = null, set = null } = {}) {
  if ( !game.user.isGM ) return null;
  const list = load("clocks");
  const target = getClock(idOrName);
  const clock = list.find(c => c.id === target?.id);
  if ( !clock ) return null;
  const before = clock.value;
  clock.value = L.clampClock(set !== null && set !== undefined ? set : before + (Number(delta) || 0), clock.size);
  if ( clock.value === before ) return clock;
  await save("clocks", list);
  Hooks.callAll(`${MODULE_ID}.clockChange`, { ...clock }, before);
  if ( clock.value >= clock.size && before < clock.size ) {
    Hooks.callAll(`${MODULE_ID}.clockFilled`, { ...clock });
    await say(`<p>The clock <strong>${esc(clock.name)}</strong> is full.</p>`, { gmOnly: !clock.playerVisible });
  }
  return clock;
}

/** Roll a clock's die. With outcome bands the roll picks a step; without, the total is added. */
export async function rollClock(idOrName) {
  if ( !game.user.isGM ) return null;
  const clock = getClock(idOrName);
  if ( !clock ) return null;
  let roll;
  try { roll = await new Roll(clock.formula || "1d6").evaluate(); }
  catch(err) { ui.notifications.error(`"${clock.formula}" isn't a valid roll formula.`); return null; }
  const bands = L.parseBands(clock.bands);
  const delta = L.rollDelta(roll.total, bands);
  const after = L.clampClock(clock.value + delta, clock.size);
  const moved = delta > 0 ? `+${delta}` : `${delta}`;
  const data = { flavor: `<div class="campaign-ledger-chat"><strong>${esc(clock.name)}</strong>: ${delta ? `${moved}, now ${after}/${clock.size}` : `no change (${clock.value}/${clock.size})`}</div>` };
  // A GM-only clock's roll is whispered. In Foundry 14 the roll mode decides who sees a roll, not a whisper list.
  if ( !clock.playerVisible ) data.whisper = ChatMessage.getWhisperRecipients("GM").map(u => u.id);
  await roll.toMessage(data, { rollMode: clock.playerVisible ? "publicroll" : "gmroll" });
  await changeClock(clock.id, { delta });
  return { total: roll.total, delta, value: after };
}

/* -------------------------------------------- */
/*  Calendar and dawn                           */
/* -------------------------------------------- */

/** Make the current world time count as the given day number (default: Day 1). */
export async function setDay(day = 1) {
  if ( !game.user.isGM ) return;
  const p = dayParts();
  const dayStart = Math.floor(game.time.worldTime / p.perDay) * p.perDay;
  await save("calendar", { ...(load("calendar") ?? {}), start: dayStart - ((Math.max(1, Math.round(day)) - 1) * p.perDay) });
}

/**
 * Advance to the next dawn. Resets dawn-limited perk uses and fires the "campaign-ledger.dawn" hook.
 * @param {object} [o]
 * @param {boolean} [o.advance=true]   Move Foundry's world time to the next dawn.
 */
export async function dawn({ advance = true } = {}) {
  if ( !game.user.isGM ) { ui.notifications.warn("Only the GM can call the dawn."); return null; }
  const before = today();
  if ( advance ) await game.time.advance(secondsUntilDawn());
  const count = (Number(S("dawnCount")) || 0) + 1;
  await save("dawnCount", count);
  const rule = S("dawnRule");
  const resets = await resetUses(perk => L.resetsAtDawn(perk, rule));
  const training = await T.dawnDay();
  const now = today();
  const info = { time: now.time, day: now.day, date: now.date, previous: before.time, advanced: !!advance, resets, training, dawn: count };
  Hooks.callAll(`${MODULE_ID}.dawn`, info);
  await say(`<h3>Dawn breaks</h3><p>${esc(now.text)}.</p>${resets.length ? `<p>${resets.length} renown perk use${resets.length === 1 ? "" : "s"} restored.</p>` : ""}${training.length ? `<p>A day of training for ${training.length} character${training.length === 1 ? "" : "s"}.</p>` : ""}`);
  await dawnExtras(count);
  return info;
}

/** Vendors restock, clocks due at dawn are rolled, and the charter moves on. Loaded on demand (they import this file). */
async function dawnExtras(count) {
  try {
    const [M, N, C] = await Promise.all([import("./market.mjs"), import("./news.mjs"), import("./charter.mjs")]);
    const restocked = await M.restockAll(count);
    if ( restocked.length ) await say(`<h3>Vendors restock</h3>${restocked.map(r => `<p><strong>${esc(r.vendor)}</strong>: ${r.lines.map(esc).join(", ")}.</p>`).join("")}`, { gmOnly: true });
    await N.dawnRolls(count);
    await C.dawnCharter(count);
  } catch(err) {
    console.error(`${MODULE_ID} | Dawn: restock, clock rolls or the charter failed`, err);
    ui.notifications.error("Campaign Ledger: part of the dawn (restock, clock rolls or the charter) failed. See the console.");
  }
}

/* -------------------------------------------- */
/*  Professions panel (read only)               */
/* -------------------------------------------- */

/**
 * Read Campaign Professions data if that module is active. Never writes to it. Returns null when the module
 * is missing or its data can't be read.
 */
export function professionsPanel() {
  const mod = game.modules.get(PROF);
  if ( !mod?.active ) return null;
  try {
    const PL = mod.api?.logic ?? {};
    let base = 10;
    let thresholds = null;
    try { base = Number(game.settings.get(PROF, "haulBase")) || 0; } catch(err) { /* setting not registered */ }
    try { thresholds = PL.parseThresholds?.(game.settings.get(PROF, "thresholds")) ?? null; } catch(err) { /* ignore */ }
    const rows = roster().map(a => {
      const profs = a.getFlag(PROF, "professions") ?? [];
      const lots = a.getFlag(PROF, "satchel") ?? [];
      const reagents = a.items.filter(i => i.getFlag(PROF, "reagent")).reduce((n, i) => n + Number(i.system.quantity ?? 1), 0);
      const used = typeof PL.haulUsed === "function" ? PL.haulUsed(lots, reagents) : null;
      const cap = typeof PL.haulCapacity === "function"
        ? PL.haulCapacity(base, a.system.abilities?.str?.mod ?? 0, Number(a.getFlag(PROF, "haulBonus") ?? 0)) : null;
      return {
        name: a.name, statusLabel: STATUSES[status(a)],
        haul: used === null || cap === null ? "?" : `${used}/${cap}`, haulFull: used !== null && cap !== null && used >= cap,
        profs: profs.map(p => {
          const need = (typeof PL.threshold === "function" && thresholds) ? PL.threshold(p.rank, thresholds) : null;
          return { label: PL.PROFESSIONS?.[p.key]?.label ?? p.key, rank: PL.RANKS?.[p.rank]?.label ?? `Rank ${p.rank}`,
            points: need === null ? `${p.points ?? 0}` : `${p.points ?? 0}/${need}` };
        })
      };
    });
    return { rows, version: mod.version };
  } catch(err) {
    console.warn(`${MODULE_ID} | Couldn't read Campaign Professions data; its panel is hidden.`, err);
    return null;
  }
}

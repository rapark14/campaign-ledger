/**
 * Training with faction trainers. The book's Friendly perks say "spend 30 days with a trainer to learn ..."; the
 * Training sidebar they point to was never printed, so cost and interruptions are house rules set in the module
 * settings. A character trains one thing at a time; days are kept if training is interrupted.
 *
 * Actor flag "training": { active: TrainingRecord | null, history: HistoryRecord[] }
 */
import * as L from "./logic.mjs";
import { MODULE_ID, S, load, save, esc, findPerk, aflag, setAflags, perkStates, factionName, roster } from "./store.mjs";
import { today } from "./time.mjs";
import { say } from "./renown.mjs";
import { coinValues, logTransaction } from "./market.mjs";

const TYPE_LABELS = { language: "language", tool: "tool proficiency", skill: "skill proficiency", profession: "profession rank" };

function needGM() {
  if ( game.user.isGM ) return true;
  ui.notifications.warn("Only the GM can do that.");
  return false;
}

function splitSemi(str) {
  return String(str ?? "").split(";").map(s => s.trim()).filter(Boolean);
}

/** The actor's stored (not prepared) system data, so updates don't copy derived values. */
function source(actor) {
  return actor._source?.system ?? actor.system;
}

export function state(actor) {
  const t = aflag(actor, "training", {});
  return { active: t.active ?? null, history: Array.isArray(t.history) ? t.history : [] };
}

async function setState(actor, next) {
  return setAflags(actor, { training: { active: next.active ?? null, history: next.history ?? [] } });
}

export function toolLabel(key) {
  try {
    const label = globalThis.dnd5e?.documents?.Trait?.keyLabel?.(key, { trait: "tool" });
    if ( label && label !== key ) return label;
  } catch(err) { /* fall back to the key */ }
  return key.charAt(0).toUpperCase() + key.slice(1);
}

export function optionLabel(o) {
  return o.type === "tool" && !o.label ? toolLabel(o.key) : (o.label || o.key);
}

/** Does the character already have this language or proficiency? */
export function knows(actor, o) {
  const sys = actor.system ?? {};
  if ( o.type === "language" ) {
    const value = sys.traits?.languages?.value;
    const has = value instanceof Set ? value.has(o.key) : (Array.isArray(value) && value.includes(o.key));
    if ( o.key && has ) return true;
    return splitSemi(sys.traits?.languages?.custom).some(c => c.toLowerCase() === String(o.label).toLowerCase());
  }
  if ( o.type === "tool" ) return Number(sys.tools?.[o.key]?.value ?? 0) >= 1;
  if ( o.type === "skill" ) return Number(sys.skills?.[o.key]?.value ?? 0) >= 1;
  return false;
}

/** What a character can still learn from a perk. */
export function choices(actor, perk) {
  const t = perk?.training;
  if ( !t ) return { options: [], anyLanguage: false, tools: [] };
  const options = t.options.filter(o => !knows(actor, o)).map(o => ({ ...o, label: optionLabel(o) }));
  const tools = t.any.includes("tool")
    ? Object.keys(CONFIG.DND5E?.tools ?? {}).map(key => ({ type: "tool", key, label: toolLabel(key) })).filter(o => !knows(actor, o))
      .sort((a, b) => a.label.localeCompare(b.label))
    : [];
  return { options, anyLanguage: t.any.includes("language"), tools };
}

export function costGp() {
  return Math.max(0, Number(S("trainingCostGp")) || 0);
}

export function costLabel() {
  const mode = S("trainingCostMode");
  const cp = Math.round(costGp() * 100);
  if ( mode === "none" || !cp ) return "Free";
  return mode === "perDay" ? `${L.formatCp(cp)} per day` : `${L.formatCp(cp)} when training starts`;
}

async function pay(actor, cp, record, what) {
  const values = coinValues();
  const paid = L.payCoins(L.cleanWallet(actor.system.currency), cp, values);
  if ( !paid.ok ) return false;
  const update = {};
  for ( const k of ["pp", "gp", "ep", "sp", "cp"] ) update[`system.currency.${k}`] = paid.wallet[k];
  await actor.update(update);
  // Players can't write the world's transaction log; their fee shows in the start message instead.
  if ( game.user.isGM ) await logTransaction({ id: foundry.utils.randomID(), ts: Date.now(), date: today().text, vendorId: "", vendorName: `Training: ${record.factionName}`,
    actorId: actor.id, actorName: actor.name, mode: "training", lines: [{ name: what, qty: 1, unitCp: cp }], totalCp: cp });
  return true;
}

async function refund(actor, cp, record) {
  if ( cp <= 0 ) return;
  const update = {};
  const wallet = L.addCoins(L.cleanWallet(actor.system.currency), cp, coinValues());
  for ( const k of ["pp", "gp", "ep", "sp", "cp"] ) update[`system.currency.${k}`] = wallet[k];
  await actor.update(update);
  await logTransaction({ id: foundry.utils.randomID(), ts: Date.now(), date: today().text, vendorId: "", vendorName: `Training: ${record.factionName}`,
    actorId: actor.id, actorName: actor.name, mode: "refund", lines: [{ name: `Refund: ${record.option.label}`, qty: 1, unitCp: cp }], totalCp: cp });
}

/**
 * Start training. Players can start their own characters' training; the GM can start anyone's.
 * @param {Actor} actor
 * @param {string} perkKey
 * @param {{ type: string, key: string, label: string }} option
 */
export async function start(actor, perkKey, option) {
  if ( !actor || !(game.user.isGM || actor.isOwner) ) return null;
  const { faction: f, perk } = findPerk(perkKey);
  const st = perkStates(actor)[perkKey];
  if ( !perk?.training || !st?.held ) { ui.notifications.warn("That training perk isn't held."); return null; }
  const current = state(actor);
  if ( current.active ) { ui.notifications.warn(`${actor.name} is already training (${current.active.option.label}).`); return null; }
  const o = { type: option.type, key: String(option.key ?? ""), label: String(option.label ?? "").trim() };
  if ( o.type === "tool" && !o.label ) o.label = toolLabel(o.key);
  if ( !o.label ) { ui.notifications.warn("Choose what to learn."); return null; }
  const allowed = perk.training.options.some(x => x.type === o.type && x.key === o.key && x.label === o.label)
    || (o.type === "language" && perk.training.any.includes("language"))
    || (o.type === "tool" && perk.training.any.includes("tool") && o.key in (CONFIG.DND5E?.tools ?? {}));
  if ( !allowed ) { ui.notifications.warn(`${perk.name} can't teach ${o.label}.`); return null; }
  if ( knows(actor, o) ) { ui.notifications.warn(`${actor.name} already knows ${o.label}.`); return null; }

  const record = { id: foundry.utils.randomID(), perkKey, factionName: factionName(f), perkName: perk.name, option: o, days: perk.training.days,
    done: 0, present: true, status: "training", started: today().text, paidCp: 0, usedFavor: false };

  if ( perk.training.consumesUse ) {
    const states = perkStates(actor);
    const max = L.usesMax(perk, Number(actor.getFlag(MODULE_ID, "renown")?.[f.id] ?? 0));
    const spent = Number(states[perkKey].spent) || 0;
    if ( spent >= max ) { ui.notifications.warn(`${actor.name} has no ${perk.name} left.`); return null; }
    states[perkKey].spent = spent + 1;
    await setAflags(actor, { perks: states });
    record.usedFavor = true;
  }
  if ( S("trainingCostMode") === "lump" && costGp() > 0 ) {
    const cp = Math.round(costGp() * 100);
    if ( !(await pay(actor, cp, record, `Training fee: ${o.label}`)) ) {
      if ( record.usedFavor ) {
        const states = perkStates(actor);
        states[perkKey].spent = Math.max(0, (Number(states[perkKey].spent) || 0) - 1);
        await setAflags(actor, { perks: states });
      }
      ui.notifications.warn(`${actor.name} can't pay the ${L.formatCp(cp)} training fee.`);
      return null;
    }
    record.paidCp = cp;
  }
  await setState(actor, { ...current, active: record });
  const fee = record.paidCp ? `, ${L.formatCp(record.paidCp)} paid` : "";
  await say(`<p><strong>${esc(actor.name)}</strong> begins training with ${esc(record.factionName)} to learn <strong>${esc(o.label)}</strong> (${record.days} days${record.usedFavor ? ", one favor" : ""}${fee}).</p>`, { actor });
  Hooks.callAll(`${MODULE_ID}.trainingStart`, { actorId: actor.id, ...foundry.utils.deepClone(record) });
  return record;
}

/**
 * Training another module asks for (Campaign Professions' trainers): the same tracker, Dawn days and approval queue,
 * but no faction perk. When the GM approves, the "trainingComplete" hook carries { external: { module, payload } }
 * for that module to act on; the ledger itself changes nothing on the sheet.
 * @param {Actor} actor
 * @param {{ module: string, trainer: string, label: string, days: number, costCp?: number, payload?: object }} o
 */
export async function startExternal(actor, { module, trainer, label, days, costCp = 0, payload = {} }) {
  if ( !actor || !(game.user.isGM || actor.isOwner) ) return null;
  const current = state(actor);
  if ( current.active ) { ui.notifications.warn(`${actor.name} is already training (${current.active.option.label}).`); return null; }
  const record = { id: foundry.utils.randomID(), perkKey: null, external: { module, payload }, factionName: String(trainer || "a trainer"),
    perkName: "Profession training", option: { type: "profession", key: String(payload?.key ?? ""), label: String(label) },
    days: Math.max(1, Math.round(Number(days) || 1)), done: 0, present: true, status: "training", started: today().text, paidCp: 0, usedFavor: false };
  if ( costCp > 0 ) {
    if ( !(await pay(actor, costCp, record, `Training fee: ${record.option.label}`)) ) {
      ui.notifications.warn(`${actor.name} can't pay the ${L.formatCp(costCp)} training fee.`);
      return null;
    }
    record.paidCp = costCp;
  }
  await setState(actor, { ...current, active: record });
  await say(`<p><strong>${esc(actor.name)}</strong> begins training with ${esc(record.factionName)}: <strong>${esc(record.option.label)}</strong> (${record.days} day${record.days === 1 ? "" : "s"}${record.paidCp ? `, ${L.formatCp(record.paidCp)} paid` : ""}).</p>`, { actor });
  Hooks.callAll(`${MODULE_ID}.trainingStart`, { actorId: actor.id, ...foundry.utils.deepClone(record) });
  return record;
}

/** Mark whether the character is with their trainer (only then does Dawn count a day). */
export async function setPresent(actor, present) {
  if ( !needGM() ) return;
  const s = state(actor);
  if ( !s.active ) return;
  s.active.present = !!present;
  await setState(actor, s);
}

/**
 * Add (or with a negative number, take back) training days. GM only. A per-day cost is paid for each day added;
 * a day that can't be paid for isn't counted. When the last day is done, learning goes to the approval queue.
 * @returns {Promise<number>} days actually added
 */
export async function addDays(actor, n = 1, { quiet = false } = {}) {
  if ( !needGM() ) return 0;
  const s = state(actor);
  const r = s.active;
  if ( !r || r.status !== "training" ) return 0;
  n = Math.round(Number(n) || 0);
  if ( n < 0 ) {
    r.done = Math.max(0, r.done + n);
    await setState(actor, s);
    return n;
  }
  let added = 0;
  const perDay = S("trainingCostMode") === "perDay" ? Math.round(costGp() * 100) : 0;
  for ( let i = 0; i < n && r.done < r.days; i++ ) {
    if ( perDay ) {
      if ( !(await pay(actor, perDay, r, `Training day: ${r.option.label}`)) ) {
        await say(`<p>${esc(actor.name)} can't pay ${L.formatCp(perDay)} for a day of training (${esc(r.option.label)}); the day isn't counted.</p>`, { gmOnly: true });
        break;
      }
      r.paidCp += perDay;
    }
    r.done += 1;
    added += 1;
  }
  if ( r.done >= r.days ) {
    r.status = "awaiting";
    const queue = load("queue");
    queue.push({ id: foundry.utils.randomID(), actorId: actor.id, perkKey: r.perkKey, action: "train", trainingId: r.id, logId: "training",
      status: "pending", created: today().text });
    await save("queue", queue);
    await say(`<p>${esc(actor.name)} has finished ${r.days} days of training for <strong>${esc(r.option.label)}</strong>. It's waiting for your approval.</p>`, { gmOnly: true });
  }
  await setState(actor, s);
  if ( added && !quiet && r.status === "training" ) ui.notifications.info(`${actor.name}: ${r.option.label}, day ${r.done} of ${r.days}.`);
  return added;
}

/** Dawn: one day for every character with an active training who is with their trainer and still holds the perk. */
export async function dawnDay() {
  if ( !S("trainingAtDawn") ) return [];
  const out = [];
  for ( const actor of roster() ) {
    const r = state(actor).active;
    if ( !r || r.status !== "training" || !r.present || (!r.external && !perkStates(actor)[r.perkKey]?.held) ) continue;
    if ( await addDays(actor, 1, { quiet: true }) ) out.push({ actorId: actor.id, option: r.option.label });
  }
  return out;
}

/** Amount a lump-sum fee would refund if training stopped now (unused days, rounded down). */
export function refundDue(record) {
  if ( S("trainingCostMode") !== "lump" ) return 0;
  return L.lumpRefund(record?.paidCp, record?.days, record?.done);
}

/** Stop training without learning. GM only. */
export async function cancel(actor, { refundCp = 0, returnFavor = false } = {}) {
  if ( !needGM() ) return;
  const s = state(actor);
  const r = s.active;
  if ( !r ) return;
  await refund(actor, Math.max(0, Math.round(refundCp)), r);
  if ( returnFavor && r.usedFavor ) {
    const states = perkStates(actor);
    if ( states[r.perkKey] ) {
      states[r.perkKey].spent = Math.max(0, (Number(states[r.perkKey].spent) || 0) - 1);
      await setAflags(actor, { perks: states });
    }
  }
  await save("queue", load("queue").filter(q => !(q.action === "train" && q.trainingId === r.id && q.status === "pending")));
  s.history.push({ ...r, status: "cancelled", finished: today().text });
  s.active = null;
  await setState(actor, s);
}

async function applyOption(actor, o) {
  const src = source(actor);
  if ( o.type === "language" ) {
    if ( o.key ) {
      const list = [...(src.traits?.languages?.value ?? [])];
      if ( list.includes(o.key) ) return { added: false };
      await actor.update({ "system.traits.languages.value": [...list, o.key] });
      return { added: true };
    }
    const custom = splitSemi(src.traits?.languages?.custom);
    if ( custom.some(c => c.toLowerCase() === o.label.toLowerCase()) ) return { added: false };
    await actor.update({ "system.traits.languages.custom": [...custom, o.label].join("; ") });
    return { added: true };
  }
  if ( o.type === "tool" ) {
    const prev = src.tools?.[o.key];
    if ( Number(prev?.value ?? 0) >= 1 ) return { added: false };
    if ( prev ) await actor.update({ [`system.tools.${o.key}.value`]: 1 });
    else await actor.update({ [`system.tools.${o.key}`]: { value: 1, ability: CONFIG.DND5E?.tools?.[o.key]?.ability ?? "int" } });
    return { added: true, prev: prev ? Number(prev.value ?? 0) : null };
  }
  if ( o.type === "skill" ) {
    const prev = Number(src.skills?.[o.key]?.value ?? 0);
    if ( prev >= 1 ) return { added: false };
    await actor.update({ [`system.skills.${o.key}.value`]: 1 });
    return { added: true, prev };
  }
  return { added: false };
}

async function revertOption(actor, o, applied) {
  if ( !applied?.added ) return;
  const src = source(actor);
  if ( o.type === "language" ) {
    if ( o.key ) {
      const list = [...(src.traits?.languages?.value ?? [])].filter(k => k !== o.key);
      return actor.update({ "system.traits.languages.value": list });
    }
    const custom = splitSemi(src.traits?.languages?.custom).filter(c => c.toLowerCase() !== o.label.toLowerCase());
    return actor.update({ "system.traits.languages.custom": custom.join("; ") });
  }
  if ( o.type === "tool" ) return actor.update({ [`system.tools.${o.key}.value`]: applied.prev ?? 0 });
  if ( o.type === "skill" ) return actor.update({ [`system.skills.${o.key}.value`]: applied.prev ?? 0 });
}

/** Called by the approval queue for "train" items. */
export async function resolve(item, approve) {
  const actor = game.actors.get(item.actorId);
  if ( !actor ) return;
  const s = state(actor);
  const r = s.active;
  if ( !r || r.id !== item.trainingId ) return;
  if ( approve ) {
    const applied = await applyOption(actor, r.option);
    const fresh = state(actor);
    fresh.history.push({ ...r, status: "learned", finished: today().text, applied });
    fresh.active = null;
    await setState(actor, fresh);
    await say(`<p><strong>${esc(actor.name)}</strong> has learned <strong>${esc(r.option.label)}</strong> (${TYPE_LABELS[r.option.type]}) from ${esc(r.factionName)}.</p>`, { actor });
    Hooks.callAll(`${MODULE_ID}.trainingComplete`, { actorId: actor.id, ...foundry.utils.deepClone(r), applied });
  } else {
    s.history.push({ ...r, status: "rejected", finished: today().text });
    s.active = null;
    await setState(actor, s);
  }
}

/** Take a learned language or proficiency back off the sheet (GM correction). Only what the ledger added is removed. */
export async function unlearn(actor, historyId) {
  if ( !needGM() ) return;
  const s = state(actor);
  const h = s.history.find(x => x.id === historyId && x.status === "learned");
  if ( !h ) return;
  await revertOption(actor, h.option, h.applied);
  const fresh = state(actor);
  const target = fresh.history.find(x => x.id === historyId);
  target.status = "removed";
  target.removed = today().text;
  await setState(actor, fresh);
}

/** One line for dashboards: "Orcish 12/30" plus flags. */
export function summary(actor) {
  const r = state(actor).active;
  if ( !r ) return null;
  return { ...r, label: r.option.label, typeLabel: TYPE_LABELS[r.option.type], pct: Math.round((r.done / r.days) * 100),
    awaiting: r.status === "awaiting", perkLost: !r.external && !perkStates(actor)[r.perkKey]?.held, refundDue: refundDue(r) };
}

export { TYPE_LABELS };

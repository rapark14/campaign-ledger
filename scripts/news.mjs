/**
 * The rumor board, front news from clocks rolled at dawn, bounty hunters, and the ending tracker (GM).
 */
import * as L from "./logic.mjs";
import { threat } from "./threat.mjs";
import { MODULE_ID, S, load, save, serial, esc, roster, faction, factionName } from "./store.mjs";
import { today } from "./time.mjs";
import { say } from "./renown.mjs";
import * as W from "./world.mjs";

const rid = () => foundry.utils.randomID();
const dateText = () => { try { return today().text; } catch(err) { return ""; } };

/* -------------------------------------------- */
/*  Rumors                                      */
/* -------------------------------------------- */

export const TRUTH = { "": "Unsure", true: "True", partial: "Partly true", false: "False", slanted: "Slanted" };

export function rumors() {
  return S("rumors") ?? [];
}

/** Players see posted rumors only, without the truth. */
export function visibleRumors(isGM) {
  return rumors().filter(r => isGM || r.posted).slice().sort((a, b) => (b.postedAt ?? b.created ?? 0) - (a.postedAt ?? a.created ?? 0));
}

export function saveRumor(data) {
  return serial("rumors", () => saveRumorNow(data));
}

async function saveRumorNow(data) {
  if ( !game.user.isGM ) return null;
  const list = load("rumors");
  const i = list.findIndex(r => r.id === data.id);
  const base = i >= 0 ? list[i] : { id: rid(), created: Date.now(), posted: false };
  const r = { ...base, ...data, id: base.id, text: String(data.text ?? base.text ?? "").trim(), source: String(data.source ?? base.source ?? "").trim(),
    truth: String(data.truth ?? base.truth ?? ""), note: String(data.note ?? base.note ?? "") };
  if ( !r.text ) return null;
  if ( i >= 0 ) list[i] = r;
  else list.push(r);
  await save("rumors", list);
  return r;
}

/** Add many unposted rumors at once (from a roll table). Returns how many were added. */
export function importRumors(list) {
  return serial("rumors", async () => {
    if ( !game.user.isGM ) return 0;
    const all = load("rumors");
    const fresh = L.rumorsFromResults(list.map(r => ({ name: r.text, weight: r.weight, flags: { "campaign-ledger": { rumor: r } } })), all.map(r => r.text));
    for ( const r of fresh ) all.push({ id: rid(), created: Date.now(), posted: false, note: "", ...r });
    if ( fresh.length ) await save("rumors", all);
    return fresh.length;
  });
}

export function deleteRumor(id) {
  return serial("rumors", async () => { if ( game.user.isGM ) await save("rumors", load("rumors").filter(r => r.id !== id)); });
}

/** Post a rumor for the players (with a chat card), or take it back down. */
export function postRumor(id, posted = true) {
  return serial("rumors", () => postRumorNow(id, posted));
}

async function postRumorNow(id, posted) {
  if ( !game.user.isGM ) return;
  const list = load("rumors");
  const r = list.find(x => x.id === id);
  if ( !r ) return;
  r.posted = !!posted;
  if ( posted ) { r.postedAt = Date.now(); r.postedDate = dateText(); }
  await save("rumors", list);
  if ( posted ) await say(`<h3>A rumor goes around</h3><p>“${esc(r.text)}”</p>${r.source ? `<p class="cui-sub cl-sub">Heard from ${esc(r.source)}.</p>` : ""}`);
}

/** Post a random rumor that hasn't been posted yet. */
export function drawRumor() {
  return serial("rumors", async () => {
    const pick = L.weightedPick(rumors().filter(r => !r.posted));
    if ( !pick ) { ui.notifications.info("No unposted rumors to draw from. Write some first."); return null; }
    await postRumorNow(pick.id, true);
    return pick;
  });
}

/* -------------------------------------------- */
/*  Clocks rolled at dawn (the Alliance clock)  */
/* -------------------------------------------- */

/** Roll every clock that is due. A clock marked for news also writes an unposted rumor about the front. */
export async function dawnRolls(dawn) {
  const rolled = [];
  for ( const c of W.clocks() ) {
    if ( !L.rollDue(c, dawn) ) continue;
    const res = await W.rollClock(c.id);
    await W.saveClock({ ...W.getClock(c.id), lastRolled: dawn });
    if ( !res ) continue;
    rolled.push(c.name);
    if ( c.news ) {
      await saveRumor({ text: L.frontNews(res.delta, String(game.settings.get("campaign-ledger", "frontSide") || "The enemy")), source: L.RUMOR_SOURCES[Math.floor(Math.random() * 5)], truth: "true",
        note: `${c.name} rolled ${res.total} at dawn (${res.delta > 0 ? "+" : ""}${res.delta}, now ${res.value}/${c.size}). Post it when someone could plausibly have heard; edit it to make it old, partial or slanted.` });
    }
  }
  return rolled;
}

/* -------------------------------------------- */
/*  Bounty hunters                              */
/* -------------------------------------------- */

const HUNTERS = [
  ["Grezka Two-Knives", "a scarred orc tracker with two trained wolves"],
  ["Vell the Patient", "a quiet troll who leaves warnings carved in trees"],
  ["The Sorrel Sisters", "three goblin sisters with a net launcher and no manners"],
  ["Maddoc Ironhide", "a dwarf who keeps a ledger of every head he's taken"],
  ["Ash-Eye", "a tauren hunter who never misses twice"],
  ["Lissa Crane", "a human duelist with a forged writ and a smile"]
];

function partyLevel() {
  const levels = roster().map(a => Number(a.system.details?.level) || 0).filter(n => n > 0);
  return levels.length ? Math.round(levels.reduce((s, n) => s + n, 0) / levels.length) : null;
}

/** A bounty clock filled: brief the GM, write a rumor, and start the clock again. */
export async function onClockFilled(clock) {
  if ( !game.user.isGM || !clock?.bountyFor ) return;
  const times = (Number(clock.huntersSent) || 0) + 1;
  const f = faction(clock.bountyFor);
  const fname = f ? factionName(f) : clock.bountyFor;
  const [name, look] = HUNTERS[Math.floor(Math.random() * HUNTERS.length)];
  const lvl = partyLevel();
  let where = "";
  try { const z = game.modules.get("campaign-atlas")?.active ? game.modules.get("campaign-atlas").api.partyZone() : null; if ( z?.name ) where = z.name; }
  catch(err) { /* no atlas */ }
  await W.saveClock({ ...W.getClock(clock.id), huntersSent: times });
  await W.changeClock(clock.id, { set: 0 });
  await saveRumor({ text: `Wanted posters with the party's faces have gone up in ${fname} country.`, source: "a traveler", truth: "true",
    note: `Bounty hunters were sent (${times === 1 ? "first time" : `${times} times now`}).` });
  await say(`<h3>Bounty hunters: ${esc(fname)}</h3>
    <p>The bounty clock is full${times > 1 ? ` again (${times} times now)` : ""}. Hunters have caught up with the party${where ? ` in ${esc(where)}` : ""}.</p>
    <p><strong>Leader:</strong> ${esc(name)}, ${esc(look)}.</p>
    <p><strong>Suggested:</strong> a ${L.hunterDifficulty(times)} encounter${lvl ? ` for a level ${lvl} party of ${roster().length}` : ""}, at a moment of their choosing (camp, a crossing, a crowded market).</p>
    <p class="cui-sub cl-sub">The clock starts again from 0. An unposted rumor about wanted posters is on the Rumors tab.</p>`, { gmOnly: true });
}

/* -------------------------------------------- */
/*  The ending (GM)                             */
/* -------------------------------------------- */

export function endingState() {
  return { entries: [], override: "", ...(S("ending") ?? {}) };
}

export function endingContext() {
  const st = endingState();
  const tiers = L.parseTiers(S("endingTiers"));
  let zones = [];
  try { zones = game.modules.get("campaign-atlas")?.active ? (game.modules.get("campaign-atlas").api.data()?.zones ?? []) : []; }
  catch(err) { zones = []; }
  const T = threat();
  const blight = T.on ? zones.map(z => ({ name: z.name, level: Math.max(0, Math.min(5, Number(z.blight) || 0)) })) : [];
  const counted = W.clocks().filter(c => Number(c.endingWeight)).map(c => ({ name: c.name, value: c.value, size: c.size, weight: Number(c.endingWeight) }));
  const score = L.endingScore({ blight: blight.map(b => b.level), clocks: counted, entries: st.entries });
  const byScore = L.endingTier(score.total, tiers);
  const tier = st.override ? (tiers.find(t => t.name === st.override) ?? byScore) : byScore;
  const front = W.clocks().filter(c => c.news).map(c => ({ name: c.name, value: c.value, size: c.size }));
  return {
    endingScore: score, endingTier: tier.name, endingByScore: byScore.name, endingOverridden: !!st.override && st.override !== byScore.name,
    endingTiers: tiers.map(t => ({ name: t.name, max: t.max === Infinity ? "" : t.max, current: t.name === tier.name })),
    tierOptions: [{ value: "", label: "Follow the score", selected: !st.override }, ...tiers.map(t => ({ value: t.name, label: t.name, selected: st.override === t.name }))],
    endingBlight: blight, hasEndingBlight: blight.length > 0, threatOn: T.on, threatName: T.name, threatNoun: T.noun, endingClocks: counted.map(c => ({ ...c, points: Math.round(c.value * c.weight) })),
    hasEndingClocks: counted.length > 0, endingEntries: [...st.entries].reverse().map(e => ({ ...e, deltaLabel: e.delta > 0 ? `+${e.delta}` : `${e.delta}` })),
    hasEndingEntries: st.entries.length > 0, frontClocks: front, hasFront: front.length > 0
  };
}

export async function addEndingEntry(delta, reason) {
  if ( !game.user.isGM || !Number(delta) ) return;
  const st = endingState();
  st.entries = [...st.entries, { id: rid(), delta: Math.round(Number(delta)), reason: String(reason ?? "").trim(), date: dateText(), ts: Date.now() }];
  await save("ending", st);
}

export async function removeEndingEntry(id) {
  if ( !game.user.isGM ) return;
  const st = endingState();
  st.entries = st.entries.filter(e => e.id !== id);
  await save("ending", st);
}

export async function setEndingOverride(name) {
  if ( !game.user.isGM ) return;
  await save("ending", { ...endingState(), override: String(name ?? "") });
}

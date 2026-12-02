/**
 * The party's charter (the campaign's bastion): facilities, tax and upkeep each bastion turn, missed
 * payments, and charter events. One charter for the whole party. Players see it once it is granted.
 */
import * as L from "./logic.mjs";
import { threat, tt } from "./threat.mjs";
import { MODULE_ID, S, load, save, serial, esc, roster } from "./store.mjs";
import { today } from "./time.mjs";
import { say } from "./renown.mjs";
import { coinValues } from "./market.mjs";
import { drawRumor } from "./news.mjs";
import * as W from "./world.mjs";

const rid = () => foundry.utils.randomID();
const dateText = () => { try { return today().text; } catch(err) { return ""; } };

/** Facilities from the campaign's trimmed bastion list. */
export const CATALOG = {
  special: {
    "Forge": "Repair and craft weapons and armor; less equipment wear",
    "Larder/Smokehouse": "Preserves harvested meat, unlocks cooking recipes, less spoilage",
    "Alchemy Bench": "Crafts potions, processes harvested materials",
    "Tannery": "Turns hides into armor and goods to sell",
    "Infirmary": "Easier long rests here; treats lingering injuries",
    "Barracks/Hiring Hall": "Hirelings and replacement recruits",
    "Trophy Hall": "Shows off kills; a small renown or rumor bonus",
    "Stable": "Mounts; faster travel between regions",
    "Vault": "Keeps gold safe from theft, maybe from tax seizure",
    "War Table": "Shows the regions and the blight; tracks faction standing"
  },
  basic: { "Bedrooms": "", "Kitchen": "", "Storeroom": "", "Courtyard": "", "Parlor": "" }
};

export const STATES = { planned: "Planned", building: "Being built", ready: "Ready", damaged: "Damaged", seized: "Seized" };

export const EVENTS_DEFAULT = [
  "4 | 0 | A quiet turn. Nothing goes wrong.",
  "2 | 0 | A traveler asks for a night's shelter and pays in news. (draw a rumor)",
  "1 | 0 | A minor accident damages one room; it needs repairs. (damage a room)",
  "2 | 0 | Thieves try the doors at night. (thieves)",
  "1 | 0 | Someone has been watching the charter from across the street. (thieves)",
  "1 | 0 | A hireling is caught grumbling about the pay and the food. (one hireling -1)",
  "1 | 0 | The hirelings drink to the charter's health on their own coin. (all hirelings +1)",
  "1 | 0 | A merchant offers a good price on supplies, this turn only.",
  "1 | 0 | A lost animal wanders in and won't leave.",
  "2 | 0 | The tax collector visits early, asks pointed questions, and passes on what they heard. (draw a rumor)",
  "1 | 0 | An auditor from the capital arrives to inspect the charter's books.",
  "1 | 0 | A debt collector says the charter owes an old debt from its last holder.",
  "1 | 0 | A stranger claims the charter by inheritance and takes it to the magistrate.",
  "1 | 3 | The well water tastes sweet and wrong for a day.",
  "1 | 3 | A hireling falls sick after eating market meat.",
  "1 | 4 | Purple mold creeps along the cellar wall."
].join("\n");

/** "weight | min blight | text" lines. */
export function parseEvents(text) {
  return String(text ?? "").split(/\r?\n/).map(line => {
    const p = line.split("|").map(s => s.trim());
    if ( p.length < 3 || !p[2] ) return null;
    return { weight: Math.max(0, Number(p[0]) || 0), minBlight: Math.max(0, Number(p[1]) || 0), text: p.slice(2).join(" | ") };
  }).filter(Boolean);
}

export function charter() {
  return { factionId: "", granted: false, name: "The charter", turnDays: 7, taxGp: 10, zoneId: "", arrearsCp: 0, turns: [],
    facilities: [], events: [], treasuryCp: 0, book: [], projects: [], people: [], autoPay: false, ...(S("charter") ?? {}) };
}

async function store(c) {
  return save("charter", c);
}

const dawnNow = () => Number(S("dawnCount")) || 0;

function charterBlight(c) {
  if ( !c.zoneId ) return 0;
  try { return Number(game.modules.get("campaign-atlas")?.api?.zoneBlight?.(c.zoneId)) || 0; } catch(err) { return 0; }
}

function atlasZones() {
  try { return game.modules.get("campaign-atlas")?.active ? (game.modules.get("campaign-atlas").api.data()?.zones ?? []) : []; }
  catch(err) { return []; }
}

/* -------------------------------------------- */
/*  Context for the Charter tab                 */
/* -------------------------------------------- */

export function charterContext(isGM) {
  const c = charter();
  const now = dawnNow();
  const turns = (c.turns ?? []).slice(-8).reverse().map(t => {
    const days = t.dueDawn - now;
    return { ...t, taxLabel: L.formatCp(t.taxCp), upkeepLabel: L.formatCp(t.upkeepCp),
      dueLabel: t.open ? (days > 0 ? `in ${days} day${days === 1 ? "" : "s"}` : "today") : (t.closedDate || ""),
      statusLabel: t.paid ? `Paid${t.paidBy ? ` by ${t.paidBy}` : ""}` : (t.missed ? "Missed" : "Due") };
  });
  const open = (c.turns ?? []).find(t => t.open);
  const streak = L.missStreak(c.turns);
  const facilities = (c.facilities ?? []).map(f => ({ ...f, stateLabel: STATES[f.state] ?? f.state,
    sizeLabel: L.FACILITY_SIZES[f.size]?.label ?? "", purpose: tt(CATALOG.special[f.name] ?? ""),
    readyIn: f.state === "building" && f.readyDawn ? Math.max(0, f.readyDawn - now) : null,
    stateOptions: Object.entries(STATES).map(([value, label]) => ({ value, label, selected: value === f.state })) }));
  const zone = atlasZones().find(z => z.id === c.zoneId);
  const events = isGM ? [...(c.events ?? [])].reverse().slice(0, 10).map(e => ({ ...e, text: eventPlain(e.text) })) : [];
  return {
    charter: c, charterGranted: !!c.granted, charterFacilities: facilities, hasFacilities: facilities.length > 0,
    charterTurns: turns, hasTurns: turns.length > 0, charterOpenPaid: !!open?.paid, charterHasOpen: !!open,
    charterDue: L.formatCp(L.amountDue(c)), charterArrears: c.arrearsCp ? L.formatCp(c.arrearsCp) : "",
    charterUpkeep: L.formatCp(L.charterUpkeepCp(c)), charterTax: L.formatCp(Math.round((Number(c.taxGp) || 0) * 100)),
    charterStreak: streak, charterWarn: streak === 1 && L.amountDue(c) > 0, charterDanger: streak >= 2 && L.amountDue(c) > 0, charterZone: zone?.name ?? "",
    charterBlight: isGM ? charterBlight(c) : 0, threatOn: threat().on, threatNoun: threat().noun, threatName: threat().name, charterEvents: events, hasCharterEvents: events.length > 0
  };
}

/* -------------------------------------------- */
/*  GM actions                                  */
/* -------------------------------------------- */

async function grantNow({ name, taxGp, turnDays, zoneId }) {
  if ( !game.user.isGM ) return;
  const c = charter();
  Object.assign(c, { name: String(name || "The charter").trim(), taxGp: Math.max(0, Number(taxGp) || 0),
    turnDays: Math.max(1, Math.round(Number(turnDays) || 7)), zoneId: zoneId ?? "" });
  if ( !c.granted ) {
    c.granted = true;
    c.grantedDate = dateText();
    layout(c);
    const r = L.advanceCharter(c, dawnNow(), { upkeep: L.charterUpkeepCp(c) });
    await store(r.charter);
    return say(`<h3>${esc(c.name)}</h3><p>The charter is granted: one run-down room, and taxes owed from the start (${L.formatCp(Math.round(c.taxGp * 100))} every ${c.turnDays} days).</p>`);
  }
  // Editing: an open, unpaid turn takes the new tax.
  const open = c.turns.find(t => t.open && !t.paid);
  if ( open ) open.taxCp = Math.round(c.taxGp * 100);
  return store(c);
}

async function addFacilityNow({ name, kind, size, state, upkeepGp, note, days }) {
  if ( !game.user.isGM || !name ) return;
  const c = charter();
  const f = { id: rid(), name: String(name).trim(), kind: kind || (CATALOG.basic[name] !== undefined ? "basic" : "special"), size: size || "cramped",
    state: state || "planned", upkeepGp: Math.max(0, Number(upkeepGp) || 0), note: String(note ?? "") };
  if ( f.state === "building" ) { f.startDawn = dawnNow(); f.readyDawn = dawnNow() + Math.max(1, Math.round(Number(days) || L.FACILITY_SIZES[f.size]?.days || 20)); }
  c.facilities = [...(c.facilities ?? []), f];
  await store(c);
  return f;
}

async function updateFacilityNow(id, patch) {
  if ( !game.user.isGM ) return;
  const c = charter();
  const f = c.facilities.find(x => x.id === id);
  if ( !f ) return;
  if ( patch.state === "building" && f.state !== "building" ) { f.startDawn = dawnNow(); f.readyDawn = dawnNow() + (L.FACILITY_SIZES[f.size]?.days ?? 20); }
  Object.assign(f, patch);
  await store(c);
}

async function removeFacilityNow(id) {
  if ( !game.user.isGM ) return;
  const c = charter();
  c.facilities = c.facilities.filter(x => x.id !== id);
  c.rooms = (c.rooms ?? []).filter(r => r.facilityId !== id);
  await store(c);
}

/** Pay the open turn (and any arrears) from one character's purse. */
async function payNow(actorId) {
  if ( !game.user.isGM ) return;
  const c = charter();
  const open = c.turns.find(t => t.open && !t.paid);
  const due = L.amountDue(c);
  const actor = game.actors.get(actorId);
  if ( !open && !c.arrearsCp ) return ui.notifications.info("Nothing is owed right now.");
  if ( !actor ) return;
  const values = coinValues();
  const res = L.payCoins(actor.system.currency, due, values);
  if ( !res.ok ) return ui.notifications.warn(`${actor.name} can't pay ${L.formatCp(due)} (carries ${L.formatCp(L.walletCp(actor.system.currency, values))}).`);
  const update = {};
  for ( const k of ["pp", "gp", "ep", "sp", "cp"] ) update[`system.currency.${k}`] = res.wallet[k];
  await actor.update(update);
  if ( open ) Object.assign(open, { paid: true, paidBy: actor.name, paidDate: dateText(), paidCp: due });
  c.arrearsCp = 0;
  const back = releaseSeized(c);
  await store(c);
  if ( back.length ) await say(`<h3>${esc(c.name)}</h3><p>The debt is cleared: the collector hands back the ${back.map(esc).join(" and the ")}.</p>`);
  await say(`<h3>${esc(c.name)}: dues paid</h3><p>${esc(actor.name)} pays ${L.formatCp(due)} in tax and upkeep${open ? ` for turn ${open.n}` : " (arrears)"}.</p>`);
}

export async function rollEvent({ announce = false } = {}) {
  if ( !game.user.isGM ) return null;
  const c = charter();
  const lvl = charterBlight(c);
  const table = parseEvents(eventText()).filter(e => lvl >= e.minBlight);
  const pick = L.weightedPick(table);
  if ( !pick ) { ui.notifications.warn("The charter event table is empty."); return null; }
  const ev = { id: rid(), date: dateText(), text: pick.text, blight: pick.minBlight > 0 };
  c.events = [...(c.events ?? []), ev].slice(-40);
  await store(c);
  await say(`<h3>${esc(c.name)}: charter event</h3><p>${esc(eventPlain(pick.text))}</p>${pick.minBlight ? `<p class="cui-sub cl-sub">A ${esc(threat().noun)} event (region at ${esc(threat().noun)} ${lvl}).</p>` : ""}<p class="cui-sub cl-sub">GM only. Share it from the Charter tab if the players should know.</p>`, { gmOnly: true });
  if ( /\(draw a rumor\)/i.test(pick.text) ) await drawRumor();
  if ( /\(thieves\)/i.test(pick.text) ) await thievesStir();
  if ( /\(one hireling -1\)/i.test(pick.text) ) await nudgeLoyalty(-1, { one: true });
  if ( /\(all hirelings \+1\)/i.test(pick.text) ) await nudgeLoyalty(1);
  if ( /\(damage a room\)/i.test(pick.text) ) await mutate(async c => {
    const r = L.strikeTarget(c.rooms, c.facilities);
    if ( !r ) return false;
    await say(`<p>The ${esc(damageRoom(c, r))} is damaged.</p>`, { gmOnly: true });
  });
  return ev;
}

export async function shareEvent(id) {
  const ev = charter().events?.find(e => e.id === id);
  if ( ev ) await say(`<h3>${esc(charter().name)}</h3><p>${esc(eventPlain(ev.text))}</p>`);
}

/** An event's text without its tags: (draw a rumor), (thieves), (one hireling -1), (all hirelings +1), (damage a room). */
export const eventPlain = text => String(text ?? "").replace(/\s*\((draw a rumor|thieves|one hireling -1|all hirelings \+1|damage a room)\)/gi, "").trim();

export function eventText() {
  return S("charterEvents") || EVENTS_DEFAULT;
}

/* -------------------------------------------- */
/*  Dawn                                        */
/* -------------------------------------------- */

/** Finish builds and projects, pay dues from the treasury if asked, close turns that fall due, take in income, and roll the next event. */
export async function dawnCharter(dawn) {
  const c = charter();
  if ( !c.granted ) return;
  layout(c);
  const done = [];
  for ( const f of c.facilities ?? [] ) {
    if ( f.state === "building" && f.readyDawn && dawn >= f.readyDawn ) { f.state = "ready"; done.push(f.name); }
  }
  // Projects (repairs, upgrades, custom work) that are finished.
  const finished = [];
  for ( const p of c.projects ?? [] ) {
    if ( p.status !== "active" || !L.projectProgress(p, dawn).done ) continue;
    p.status = "done";
    p.doneDate = dateText();
    finishProject(c, p);
    finished.push(p.name);
  }
  // Auto-pay: on the dawn a turn falls due, pay it from the treasury if there's enough.
  let autoPaid = 0;
  const open = c.turns.find(t => t.open && !t.paid);
  if ( c.autoPay && open && dawn >= open.dueDawn ) {
    const due = L.amountDue(c);
    if ( due > 0 && (Number(c.treasuryCp) || 0) >= due ) {
      Object.assign(c, L.bookEntry(c, { cp: -due, text: `Dues for turn ${open.n} (paid automatically)`, date: dateText() }));
      const t = c.turns.find(x => x.n === open.n);
      Object.assign(t, { paid: true, paidBy: "the treasury", paidDate: dateText(), paidCp: due });
      c.arrearsCp = 0;
      autoPaid = due;
      const back = releaseSeized(c);
      if ( back.length ) await say(`<h3>${esc(c.name)}</h3><p>The debt is cleared: the collector hands back the ${back.map(esc).join(" and the ")}.</p>`);
    }
  }
  const garden = growGarden(c, dawn);
  const r = L.advanceCharter(c, dawn, { upkeep: L.charterUpkeepCp(c), interestPct: S("charterInterest") });
  const d = dateText();
  for ( const t of r.closed ) { const row = r.charter.turns.find(x => x.n === t.n); if ( row ) row.closedDate = d; }
  // Income for each turn that ended.
  let income = 0;
  if ( r.closed.length ) {
    income = L.charterIncomeCp(r.charter) * r.closed.length;
    if ( income > 0 ) Object.assign(r.charter, L.bookEntry(r.charter, { cp: income, text: `Income for turn ${r.closed.at(-1).n}`, date: d }));
  }
  // Hirelings' loyalty: paid turns raise it, missed ones lower it; at 0 they leave.
  let loyal = null;
  if ( r.closed.length && (r.charter.people ?? []).length ) {
    loyal = L.loyaltyAfterTurns(r.charter.people, r.closed);
    r.charter.people = loyal.people;
  }
  await store(r.charter);
  if ( loyal?.left.length ) await say(`<h3>${esc(c.name)}: hirelings leave</h3><p>${loyal.left.map(esc).join(", ")} ${loyal.left.length === 1 ? "has" : "have"} had enough of going unpaid and ${loyal.left.length === 1 ? "is" : "are"} gone.</p>`);
  const sour = (loyal?.changed ?? []).filter(x => x.to < x.from && x.to > 0);
  if ( sour.length ) await say(`<h3>${esc(c.name)}: unpaid hirelings</h3><p>${sour.map(x => `${esc(x.name)} is ${L.LOYALTY_LABELS[x.to].toLowerCase()}`).join("; ")}.${sour.some(x => x.to <= 1) ? " A bitter hireling might help thieves." : ""}</p>`, { gmOnly: true });
  if ( done.length || finished.length ) await say(`<h3>${esc(c.name)}</h3><p>Finished: ${[...done, ...finished].map(esc).join(", ")}.</p>`);
  if ( garden ) await say(`<h3>${esc(c.name)}: the herb garden</h3><p>${garden}</p>`);
  if ( autoPaid ) await say(`<h3>${esc(c.name)}</h3><p>The treasury pays this turn's dues: ${L.formatCp(autoPaid)}.</p>`);
  if ( income ) await say(`<h3>${esc(c.name)}</h3><p>The charter's rooms bring in ${L.formatCp(income)}.</p>`);
  if ( !r.closed.length ) return;
  const streak = L.missStreak(r.charter.turns);
  const missed = r.closed.filter(t => t.missed);
  if ( missed.length && streak === 1 ) {
    await say(`<h3>${esc(c.name)}: debt notice</h3><p>A debt notice is nailed to the door: turn ${missed.at(-1).n}'s tax and upkeep went unpaid. ${L.formatCp(r.charter.arrearsCp)} is now owed on top of this turn's dues.</p>`);
  } else if ( missed.length && streak >= 2 ) {
    await say(`<h3>${esc(c.name)}: the collector's patience is gone</h3><p>${streak} turns unpaid. ${L.formatCp(r.charter.arrearsCp)} in arrears.</p>`);
    await say(`<h3>${esc(c.name)}: consequence (GM)</h3><p>${streak} missed turns in a row, ${L.formatCp(r.charter.arrearsCp)} in arrears. Pick what the collector does:</p>
      <div class="cl-consequence">
        <button class="cui-btn" type="button" data-cl-consequence="seize"><i class="fa-solid fa-lock"></i> Seize a room</button>
        <button class="cui-btn" type="button" data-cl-consequence="hireling"><i class="fa-solid fa-person-walking-arrow-right"></i> A hireling leaves</button>
        <button class="cui-btn" type="button" data-cl-consequence="interest"><i class="fa-solid fa-percent"></i> Add ${S("charterInterest") || 10}% interest</button>
        <button class="cui-btn" type="button" data-cl-consequence="none"><i class="fa-solid fa-hand"></i> Let it go</button>
      </div><p class="cui-sub cl-sub">A seized room comes back when the arrears are paid off.</p>`, { gmOnly: true });
    ui.notifications.warn(`${c.name}: ${streak} turns of dues unpaid. Pick a consequence in chat.`, { permanent: true });
  }
  if ( r.opened ) await rollEvent();
}

/** What a finished project does to the charter (mutates c). */
function finishProject(c, p) {
  const room = (c.rooms ?? []).find(r => r.id === p.roomId);
  const f = room?.facilityId ? c.facilities.find(x => x.id === room.facilityId) : null;
  if ( p.kind === "repair" ) {
    if ( f ) f.state = "ready";
    else if ( room ) { room.state = "ready"; if ( room.lotId === "hall" && (!room.label || room.label === "The charter") ) room.label = "Great hall"; }
  }
  if ( p.kind === "upgrade" && f ) {
    const next = L.nextSize(f.size);
    if ( next ) { f.size = next; f.upkeepGp = L.FACILITY_SIZES[next].upkeepGp; }
  }
  if ( p.kind === "land" && p.parcel && !c.land.includes(p.parcel) ) c.land.push(p.parcel);
  if ( p.kind === "ground" && p.ground && !c.grounds.includes(p.ground) ) c.grounds.push(p.ground);
  if ( p.kind === "gardenTier" ) { const g = L.gardenOf(c.garden); c.garden = L.gardenOf({ tier: g.tier + 1, beds: g.beds }); }
  if ( p.kind === "tier" && room ) room.tier = Math.min(3, (Number(room.tier) || 1) + 1);
  if ( p.kind === "join" && room && room.joinLot ) {
    room.lotIds = [room.lotId, room.joinLot];
    delete room.joinLot;
    if ( f ) { const next = L.nextSize(f.size); if ( next ) { f.size = next; f.upkeepGp = L.FACILITY_SIZES[next].upkeepGp; } }
  }
}

/* -------------------------------------------- */
/*  The Charter House                           */
/* -------------------------------------------- */

/** Give a granted charter its plot: the lots, and the one run-down room it starts with (mutates c). */
export function layout(c) {
  if ( !c ) return c;
  c.lots ??= L.DEFAULT_LOTS.map(l => ({ ...l }));
  c.rooms ??= [{ id: "hall", lotId: "hall", type: "hall", state: "rundown", facilityId: null, label: "The charter", incomeGp: 0 }];
  c.treasuryCp ??= 0; c.book ??= []; c.projects ??= []; c.people ??= []; c.land ??= []; c.grounds ??= [];
  return c;
}

const mutate = fn => serial("charter", async () => {
  if ( !game.user.isGM ) return null;
  const c = layout(charter());
  const out = await fn(c);
  if ( out === false ) return null;
  await store(c);
  return out ?? true;
});

/** Build a room on an empty lot: a new facility, planned or started (and paid from the treasury if asked). */
export const buildRoom = ({ lotId, type, name, size = "cramped", start = false, pay = false, upkeepGp = null }) => mutate(async c => {
  const lot = c.lots.find(l => l.id === lotId);
  if ( !lot || c.rooms.some(r => r.lotId === lotId) ) return false;
  const cost = Math.round((L.FACILITY_SIZES[size]?.buildGp ?? 0) * 100);
  if ( start && pay ) {
    if ( (Number(c.treasuryCp) || 0) < cost ) { ui.notifications.warn(`The treasury has ${L.formatCp(c.treasuryCp)}; building costs ${L.formatCp(cost)}.`); return false; }
    Object.assign(c, L.bookEntry(c, { cp: -cost, text: `Building: ${name}`, date: dateText() }));
  }
  const f = { id: rid(), name, kind: CATALOG.basic[name] !== undefined ? "basic" : "special", size, state: start ? "building" : "planned",
    upkeepGp: upkeepGp ?? (L.FACILITY_SIZES[size]?.upkeepGp ?? 0), note: "" };
  if ( start ) { f.startDawn = dawnNow(); f.readyDawn = dawnNow() + (L.FACILITY_SIZES[size]?.days ?? 20); }
  c.facilities.push(f);
  c.rooms.push({ id: rid(), lotId, type, facilityId: f.id, label: name, incomeGp: 0 });
  return f;
});

/** Start building a planned room. */
export const startRoom = (roomId, { pay = false } = {}) => mutate(async c => {
  const room = c.rooms.find(r => r.id === roomId);
  const f = room && c.facilities.find(x => x.id === room.facilityId);
  if ( !f || f.state !== "planned" ) return false;
  const cost = Math.round((L.FACILITY_SIZES[f.size]?.buildGp ?? 0) * 100);
  if ( pay ) {
    if ( (Number(c.treasuryCp) || 0) < cost ) { ui.notifications.warn(`The treasury has ${L.formatCp(c.treasuryCp)}; building costs ${L.formatCp(cost)}.`); return false; }
    Object.assign(c, L.bookEntry(c, { cp: -cost, text: `Building: ${f.name}`, date: dateText() }));
  }
  Object.assign(f, { state: "building", startDawn: dawnNow(), readyDawn: dawnNow() + (L.FACILITY_SIZES[f.size]?.days ?? 20) });
});

/** Change a room: its label, income, note, or state (the starting room keeps its own state; others set their facility's). */
export const updateRoom = (roomId, patch) => mutate(async c => {
  const room = c.rooms.find(r => r.id === roomId);
  if ( !room ) return false;
  for ( const k of ["label", "incomeGp", "note"] ) if ( patch[k] !== undefined ) room[k] = k === "incomeGp" ? Math.max(0, Number(patch.incomeGp) || 0) : String(patch[k]);
  if ( patch.state ) {
    const f = room.facilityId && c.facilities.find(x => x.id === room.facilityId);
    if ( f ) {
      if ( patch.state === "building" && f.state !== "building" ) Object.assign(f, { startDawn: dawnNow(), readyDawn: dawnNow() + (L.FACILITY_SIZES[f.size]?.days ?? 20) });
      f.state = patch.state;
    } else room.state = patch.state;
  }
  if ( patch.label && room.facilityId ) { const f = c.facilities.find(x => x.id === room.facilityId); if ( f ) f.name = String(patch.label); }
});

/** Tear a room down (its facility goes too). The starting room can't be removed. */
export const removeRoom = roomId => mutate(async c => {
  const room = c.rooms.find(r => r.id === roomId);
  if ( !room || room.lotId === "hall" ) return false;
  c.rooms = c.rooms.filter(r => r.id !== roomId);
  if ( room.facilityId ) c.facilities = c.facilities.filter(f => f.id !== room.facilityId);
  c.projects = c.projects.filter(p => p.roomId !== roomId || p.status !== "active");
});

/** Pay a cost from the treasury into the book, or refuse. Mutates c; returns false if it can't. */
function spend(c, costGp, text) {
  const cost = Math.round((Number(costGp) || 0) * 100);
  if ( !cost ) return true;
  if ( (Number(c.treasuryCp) || 0) < cost ) { ui.notifications.warn(`The treasury has ${L.formatCp(c.treasuryCp)}; this costs ${L.formatCp(cost)}.`); return false; }
  Object.assign(c, L.bookEntry(c, { cp: -cost, text, date: dateText() }));
  return true;
}
const project = (c, data) => c.projects.push({ id: rid(), startDawn: dawnNow(), status: "active", startDate: dateText(), ...data });
const busy = (c, test) => c.projects.some(p => p.status === "active" && test(p));

/** Buy the land next door: a project that clears it for building. */
export const buyLand = (parcel, { pay = true } = {}) => mutate(async c => {
  const P = L.PARCELS[parcel];
  if ( !P || c.land.includes(parcel) || busy(c, p => p.kind === "land" && p.parcel === parcel) ) return false;
  if ( pay && !spend(c, P.costGp, `Land: ${P.label}`) ) return false;
  project(c, { kind: "land", parcel, name: `Buy ${P.label.toLowerCase()}`, days: P.days, costCp: P.costGp * 100, paid: pay });
});

/** Build a grounds feature (wall, gate, tower, well, garden, training yard, shrine). */
export const buildGround = (key, { pay = true } = {}) => mutate(async c => {
  const G = L.GROUNDS[key];
  if ( !G || c.grounds.includes(key) || busy(c, p => p.kind === "ground" && p.ground === key) ) return false;
  if ( pay && !spend(c, G.costGp, `Grounds: ${G.label}`) ) return false;
  project(c, { kind: "ground", ground: key, name: `Build: ${G.label}`, days: G.days, costCp: G.costGp * 100, paid: pay });
});

/** Upgrade a room to its next tier. */
export const upgradeTier = (roomId, { pay = true } = {}) => mutate(async c => {
  const room = c.rooms.find(r => r.id === roomId);
  const f = room?.facilityId ? c.facilities.find(x => x.id === room.facilityId) : null;
  const tier = Number(room?.tier) || 1;
  if ( !room || tier >= 3 || busy(c, p => p.roomId === roomId) ) return false;
  const t = L.tierCost(f?.size ?? "cramped", tier + 1);
  if ( pay && !spend(c, t.costGp, `Tier ${tier + 1}: ${room.label}`) ) return false;
  project(c, { kind: "tier", roomId, name: `${room.label}: tier ${tier + 1}`, days: t.days, costCp: t.costGp * 100, paid: pay });
});

/** Extend a room into the empty lot next to it (it becomes one big room, a size larger). */
export const extendRoom = (roomId, lotId, { pay = true } = {}) => mutate(async c => {
  const room = c.rooms.find(r => r.id === roomId);
  const lots = L.allLots(c.lots, c.land);
  if ( !room || !L.extendable(room, lots, c.rooms).some(l => l.id === lotId) || busy(c, p => p.roomId === roomId) ) return false;
  const f = room.facilityId ? c.facilities.find(x => x.id === room.facilityId) : null;
  const next = L.nextSize(f?.size ?? "cramped") ?? "vast";
  const costGp = Math.max(0, (L.FACILITY_SIZES[next]?.buildGp ?? 0) - (L.FACILITY_SIZES[f?.size ?? "cramped"]?.buildGp ?? 0));
  if ( pay && !spend(c, costGp, `Extend: ${room.label}`) ) return false;
  room.joinLot = lotId;
  project(c, { kind: "join", roomId, name: `${room.label}: extended`, days: Math.round((L.FACILITY_SIZES[next]?.days ?? 20) / 2), costCp: costGp * 100, paid: pay });
});

/* -------------------------------------------- */
/*  The look and the herb garden (0.12.0)       */
/* -------------------------------------------- */

/** The plan's look for the whole charter (GM): { style, emblem, bg, street }. */
export const setLook = look => mutate(async c => { c.look = L.planLook({ ...L.planLook(c.look), ...look }); });

const SPOIL_NOTES = ["Rot at dawn", "Frost at dawn", "Pests got at it", "Wilted overnight"];

/** One dawn in the garden (mutates c): ripe beds and spoiled ones. Returns a line for chat, or "". */
function growGarden(c, dawn) {
  if ( !c.grounds?.includes("garden") ) return "";
  const lvl = threat().on ? charterBlight(c) : 0;
  const gardener = (c.people ?? []).some(p => p.roomId === "garden" && L.working(p));
  const note = lvl > 0 && Math.random() < 0.5 ? tt("The blight got into it") : SPOIL_NOTES[Math.floor(Math.random() * SPOIL_NOTES.length)];
  const r = L.gardenDawn(c.garden, dawn, { threatLevel: lvl, gardener, spoilNote: note });
  c.garden = r.garden;
  const name = i => esc(r.garden.beds[i].herb?.name ?? "a herb");
  const parts = [];
  if ( r.ripe.length ) parts.push(`Ripe: ${r.ripe.map(i => `${name(i)} (bed ${i + 1})`).join(", ")}.`);
  if ( r.spoiled.length ) parts.push(`Spoiled: ${r.spoiled.map(i => `${name(i)} (bed ${i + 1}, ${esc(r.garden.beds[i].note.toLowerCase())})`).join(", ")}.`);
  return parts.join(" ");
}

/** Upgrade the garden a tier (more beds, rarer herbs). */
export const upgradeGarden = ({ pay = true } = {}) => mutate(async c => {
  const g = L.gardenOf(c.garden);
  if ( !c.grounds.includes("garden") || g.tier >= 3 || busy(c, p => p.kind === "gardenTier") ) return false;
  const U = L.GARDEN.upgrade[g.tier + 1];
  if ( pay && !spend(c, U.costGp, `Herb garden: tier ${g.tier + 1}`) ) return false;
  project(c, { kind: "gardenTier", name: `Herb garden: tier ${g.tier + 1}`, days: U.days, costCp: U.costGp * 100, paid: pay });
});

/** Plant a herb in an empty bed: { bed (index), herb { name, rarity, tier, each }, by }. */
export const gardenPlant = ({ bed, herb, by = "" }) => mutate(async c => {
  const g = L.gardenOf(c.garden), b = g.beds[Number(bed)];
  const R = L.GARDEN.rarity[herb?.rarity];
  if ( !c.grounds.includes("garden") || !b || b.state !== "empty" || !R || !L.gardenGrows(g.tier, herb.rarity) ) return false;
  g.beds[Number(bed)] = { state: "growing", herb: { name: String(herb.name || "Herbs"), rarity: herb.rarity, tier: Number(herb.tier) || 1, each: Number(herb.each) || 1 },
    plantedDawn: dawnNow(), days: R.days, by: String(by ?? "") };
  c.garden = g;
});

/** Empty a bed after a harvest (it must be ripe) or clear a spoiled one. */
export const gardenEmpty = ({ bed, from = ["ripe", "spoiled"] }) => mutate(async c => {
  const g = L.gardenOf(c.garden), b = g.beds[Number(bed)];
  if ( !b || !from.includes(b.state) ) return false;
  g.beds[Number(bed)] = { state: "empty" };
  c.garden = g;
});

/** Move a threat on. Raiders, thieves and fire meet the charter's defences: a d6 roll at or under them holds the advance. */
export async function stepThreat(id, delta) {
  if ( !game.user.isGM ) return null;
  const k = W.getClock(id);
  if ( !k ) return null;
  const kind = k.charterThreat?.kind;
  if ( delta > 0 && k.value >= k.size ) return k;
  if ( delta > 0 && ["raid", "thieves", "fire"].includes(kind) ) {
    const d = L.charterDefences(layout(charter()));
    const limit = kind === "fire" ? d.fire : kind === "thieves" ? d.thieves : d.defence;
    if ( limit > 0 ) {
      const roll = await new Roll("1d6").evaluate();
      const held = L.threatHeld(kind, roll.total, d);
      const what = kind === "fire" ? "The well's water" : kind === "thieves" ? (d.guards ? "The guards" : "Locks and walls") : "The walls";
      await roll.toMessage({ flavor: `<div class="campaign-ledger-chat"><strong>${esc(k.name)}</strong>: ${held ? `${what} hold. No advance.` : "it gets through."} <span class="cui-sub cl-sub">(${limit} or less holds)</span></div>` },
        { rollMode: k.playerVisible ? "publicroll" : "gmroll" });
      if ( held ) return k;
    }
  }
  const after = await W.changeClock(id, { delta });
  if ( delta > 0 && after && after.value >= after.size ) {
    if ( kind === "thieves" ) await thievesStrike(after);
    else if ( ["raid", "fire", "collapse", "blight"].includes(kind) ) await threatStrike(after);
  }
  return after;
}

/** Damage a room in place (mutates c): its facility, or the room itself. Returns its label. */
function damageRoom(c, room) {
  const f = room.facilityId ? c.facilities.find(x => x.id === room.facilityId) : null;
  if ( f ) f.state = "damaged"; else room.state = "damaged";
  return room.label || "a room";
}

/** A stored batch in words: "Grom's meat (tier 2)". */
const lotText = l => `${l.owner ? `${l.owner}'s ` : ""}${l.cat ?? "goods"}${l.tier ? ` (tier ${l.tier})` : ""}`;

/** Professions storage, if that module is on: { get, set }. */
function professionsStore() {
  if ( !game.modules.get("campaign-professions")?.active ) return null;
  try {
    return { get: () => ({ larder: [], vault: [], ...(game.settings.get("campaign-professions", "storage") ?? {}) }),
      set: v => game.settings.set("campaign-professions", "storage", v) };
  } catch(err) { return null; }
}

/**
 * A full raid, fire, collapse or blight clock does its damage (see L.THREAT_FULL), posts it to chat and either
 * starts over (raid, blight) or is removed (fire, collapse).
 */
export async function threatStrike(k) {
  if ( !game.user.isGM ) return null;
  const kind = k.charterThreat?.kind;
  const roll = kind === "raid" ? await new Roll("1d4").evaluate() : null;
  const store = professionsStore();
  const goods = store?.get();
  let lines = [], gmLines = [], touchedStore = false;
  await mutate(async c => {
    const d = L.charterDefences(c);
    const hit = [];
    const first = L.strikeTarget(c.rooms, c.facilities, k.charterThreat?.roomId);
    if ( first ) hit.push(first);
    if ( kind === "fire" && !(c.grounds ?? []).includes("well") ) {
      const second = L.strikeTarget(c.rooms, c.facilities, null, Math.random, hit.map(r => r.id));
      if ( second ) hit.push(second);
    }
    const names = hit.map(r => damageRoom(c, r));
    const hurt = (who, by) => { who.loyalty = Math.max(0, L.loyalty(who) - by); return who; };
    const left = [];
    if ( kind === "raid" ) {
      lines.push(names.length ? `Raiders broke through and smashed up the <b>${esc(names[0])}</b>; it needs repairs.` : "Raiders broke through, but found nothing worth smashing.");
      const loot = L.raidLootCp(c.treasuryCp, { roll: roll.total, vault: d.vaultReady });
      if ( loot > 0 ) { Object.assign(c, L.bookEntry(c, { cp: -loot, text: "Carried off by raiders", date: dateText() })); lines.push(`They carried off <b>${L.formatCp(loot)}</b> from the treasury.`); }
      else if ( d.vaultReady ) lines.push("The vault held: the treasury is safe.");
      const guards = c.people.filter(p => L.job(p) === "guard" && L.working(p));
      const victim = guards.length ? guards[Math.floor(Math.random() * guards.length)] : c.people.length ? c.people[Math.floor(Math.random() * c.people.length)] : null;
      if ( victim ) { hurt(victim, 1); lines.push(guards.length ? `${esc(victim.name)} was wounded holding them off.` : `${esc(victim.name)} was badly scared.`); if ( L.loyalty(victim) <= 0 ) left.push(victim); }
    }
    if ( kind === "fire" ) {
      lines.push(names.length ? `Fire swept through the <b>${names.map(esc).join("</b> and the <b>")}</b>${names.length > 1 ? " (there was no well to fight it)" : ""}. ${names.length > 1 ? "They need" : "It needs"} repairs.` : "A fire broke out, but burned itself out on bare ground.");
      for ( const r of hit ) {
        const where = L.storeOf(r);
        if ( !where || !goods?.[where]?.length ) continue;
        const { kept, burned } = L.burnLots(goods[where]);
        goods[where] = kept; touchedStore = true;
        lines.push(`${burned.length} stored ${burned.length === 1 ? "batch" : "batches"} burned: ${burned.map(l => esc(lotText(l))).join(", ")}.`);
      }
    }
    if ( kind === "collapse" ) {
      lines.push(names.length ? `The <b>${esc(names[0])}</b> came down in a cloud of dust; it needs repairs.` : "Something gave way, but nothing important fell.");
      for ( const p of c.people.filter(p => hit[0] && p.roomId === hit[0].id) ) { hurt(p, 1); lines.push(`${esc(p.name)} was hurt.`); if ( L.loyalty(p) <= 0 ) left.push(p); }
    }
    if ( kind === "blight" ) {
      lines.push(tt(names.length ? `The blight took the <b>${esc(names[0])}</b>: rot in the beams. It needs repairs.` : "The blight crept in, but found nothing to take."));
      for ( const p of c.people.filter(p => hit[0] && p.roomId === hit[0].id) ) { hurt(p, 1); lines.push(`${esc(p.name)} fell sick.`); if ( L.loyalty(p) <= 0 ) left.push(p); }
      if ( goods?.larder?.length ) {
        const fresh = goods.larder.filter(l => !l.ripe);
        for ( const l of fresh ) { l.ripe = true; l.noticed = false; }
        if ( fresh.length ) { touchedStore = true; gmLines.push(`${fresh.length} ${fresh.length === 1 ? "batch" : "batches"} in the larder turned ripe (unnoticed): ${fresh.map(l => esc(lotText(l))).join(", ")}.`); }
      }
    }
    if ( left.length ) { c.people = c.people.filter(p => !left.includes(p)); lines.push(`${left.map(p => esc(p.name)).join(", ")} ${left.length === 1 ? "has" : "have"} had enough and left.`); }
  });
  if ( touchedStore && store ) await store.set(goods);
  if ( ["fire", "collapse"].includes(kind) ) await W.deleteClock(k.id); else await W.changeClock(k.id, { set: 0 });
  const title = { raid: "raided", fire: "fire", collapse: "collapse", blight: `the ${threat().noun}` }[kind];
  const html = `<div class="campaign-ledger-chat"><h3>${esc(charter().name)}: ${title}</h3>${lines.map(l => `<p>${l}</p>`).join("")}</div>`;
  if ( roll ) await roll.toMessage({ flavor: html }); else await say(html.replace(/^<div class="campaign-ledger-chat">|<\/div>$/g, ""));
  if ( gmLines.length ) await say(`<h3>${esc(charter().name)}: the ${esc(threat().noun)} (GM)</h3>${gmLines.map(l => `<p>${l}</p>`).join("")}`, { gmOnly: true });
  return { lines, gmLines };
}

/** An event stirs up thieves: advance the thieves clock (with the defence roll), or start a hidden one. */
export async function thievesStir() {
  if ( !game.user.isGM ) return null;
  let k = threats().find(t => t.kind === "thieves");
  if ( !k ) {
    await saveThreat({ name: "Thieves watching the charter", kind: "thieves", size: 4, playerVisible: false, note: "Started by a charter event." });
    k = threats().find(t => t.kind === "thieves");
  }
  return k ? stepThreat(k.id, 1) : null;
}

/** Raise or lower hirelings' loyalty: one at random, or everyone. Anyone at 0 leaves. */
export const nudgeLoyalty = (delta, { one = false, id = null } = {}) => mutate(async c => {
  if ( !c.people.length ) return false;
  const pick = id ? c.people.filter(p => p.id === id) : one ? [c.people[Math.floor(Math.random() * c.people.length)]] : c.people;
  const left = [];
  for ( const p of pick ) {
    p.loyalty = Math.max(0, Math.min(L.LOYALTY.max, L.loyalty(p) + delta));
    if ( p.loyalty <= 0 ) left.push(p);
  }
  c.people = c.people.filter(p => !left.includes(p));
  if ( one && pick[0] ) await say(`<p>${esc(pick[0].name)} is ${L.LOYALTY_LABELS[L.loyalty(pick[0])].toLowerCase()}.</p>`, { gmOnly: true });
  if ( left.length ) await say(`<h3>${esc(c.name)}</h3><p>${left.map(p => esc(p.name)).join(", ")} walked out.</p>`);
});

/**
 * The thieves clock is full: they rob the treasury. A d4 tenths of it; a ready vault keeps it safe unless a bitter
 * hireling (loyalty 1 or less) lets them in, who doubles the take and leaves with them. The clock starts over.
 */
export async function thievesStrike(k) {
  if ( !game.user.isGM ) return null;
  const roll = await new Roll("1d4").evaluate();
  let report = null;
  await mutate(async c => {
    const d = L.charterDefences(c);
    const bitter = c.people.filter(L.disloyal);
    const insider = bitter.length ? bitter[Math.floor(Math.random() * bitter.length)] : null;
    const stolen = L.theftCp(c.treasuryCp, { roll: roll.total, vault: d.vaultReady, insider: !!insider });
    if ( stolen > 0 ) Object.assign(c, L.bookEntry(c, { cp: -stolen, text: insider ? `Stolen by thieves, let in by ${insider.name}` : "Stolen by thieves", date: dateText() }));
    if ( insider ) c.people = c.people.filter(p => p.id !== insider.id);
    report = { stolen, insider: insider?.name ?? null, vault: d.vaultReady, empty: !(Number(c.treasuryCp) || 0) && !stolen };
  });
  await W.changeClock(k.id, { set: 0 });
  if ( !report ) return null;
  const name = esc(charter().name);
  const text = report.stolen
    ? `Thieves broke in during the night and got away with <b>${L.formatCp(report.stolen)}</b> from the treasury.${report.insider ? ` ${esc(report.insider)} is gone too${report.vault ? ", and the vault was opened with a key" : ""}.` : ""}`
    : report.vault ? "Thieves broke in during the night, but the vault held. They left with nothing but scratches on the door."
    : "Thieves broke in during the night and found the treasury empty.";
  await roll.toMessage({ flavor: `<div class="campaign-ledger-chat"><h3>${name}: robbed</h3><p>${text}</p></div>` });
  return report;
}

/** Start a project: a repair, an upgrade or custom work, paid from the treasury if asked. */
export const addProject = ({ kind = "custom", roomId = null, name, days = 7, costGp = 0, pay = false }) => mutate(async c => {
  const cost = Math.round((Number(costGp) || 0) * 100);
  if ( pay && cost ) {
    if ( (Number(c.treasuryCp) || 0) < cost ) { ui.notifications.warn(`The treasury has ${L.formatCp(c.treasuryCp)}; this costs ${L.formatCp(cost)}.`); return false; }
    Object.assign(c, L.bookEntry(c, { cp: -cost, text: `Project: ${name}`, date: dateText() }));
  }
  c.projects.push({ id: rid(), kind, roomId, name: String(name || "A project"), days: Math.max(1, Math.round(Number(days) || 1)), costCp: cost,
    paid: !!pay || !cost, startDawn: dawnNow(), status: "active", startDate: dateText() });
});

export const cancelProject = id => mutate(async c => { c.projects = c.projects.filter(p => p.id !== id); });

/** Finish a project now (GM), with its effect. */
export const finishProjectNow = id => mutate(async c => {
  const p = c.projects.find(x => x.id === id);
  if ( !p || p.status !== "active" ) return false;
  p.status = "done"; p.doneDate = dateText();
  finishProject(c, p);
});

/** Money in or out of the treasury, with a line in the book. */
export const treasury = ({ cp, text, by = "" }) => mutate(async c => {
  if ( cp < 0 && (Number(c.treasuryCp) || 0) + cp < 0 ) { ui.notifications.warn(`The treasury only has ${L.formatCp(c.treasuryCp)}.`); return false; }
  Object.assign(c, L.bookEntry(c, { cp, text, by, date: dateText() }));
});

/** Pay the open turn's dues (and arrears) from the treasury. */
export const payFromTreasury = () => mutate(async c => {
  const open = c.turns.find(t => t.open && !t.paid);
  const due = L.amountDue(c);
  if ( !due ) { ui.notifications.info("Nothing is owed right now."); return false; }
  if ( (Number(c.treasuryCp) || 0) < due ) { ui.notifications.warn(`The treasury has ${L.formatCp(c.treasuryCp)}; ${L.formatCp(due)} is due.`); return false; }
  Object.assign(c, L.bookEntry(c, { cp: -due, text: open ? `Dues for turn ${open.n}` : "Arrears", date: dateText() }));
  if ( open ) Object.assign(open, { paid: true, paidBy: "the treasury", paidDate: dateText(), paidCp: due });
  c.arrearsCp = 0;
  const back = releaseSeized(c);
  if ( back.length ) await say(`<h3>${esc(c.name)}</h3><p>The debt is cleared: the collector hands back the ${back.map(esc).join(" and the ")}.</p>`);
  await say(`<h3>${esc(c.name)}: dues paid</h3><p>The treasury pays ${L.formatCp(due)} in tax and upkeep${open ? ` for turn ${open.n}` : " (arrears)"}.</p>`);
});

export const setAutoPay = on => mutate(async c => { c.autoPay = !!on; });

/** Give back every seized room (mutates c): its state from before. Returns their labels. */
function releaseSeized(c) {
  const back = [];
  for ( const f of c.facilities ?? [] ) {
    if ( f.state !== "seized" ) continue;
    f.state = f.stateBeforeSeized || "ready";
    delete f.stateBeforeSeized;
    back.push((c.rooms ?? []).find(r => r.facilityId === f.id)?.label || f.name);
  }
  return back;
}

/** Rooms the collector can seize: built facilities that aren't already seized. */
export function seizable() {
  const c = layout(charter());
  return (c.rooms ?? []).filter(r => { const f = r.facilityId && c.facilities.find(x => x.id === r.facilityId); return f && ["ready", "damaged"].includes(f.state); });
}

/**
 * The collector's consequences for missed dues (from the GM's chat buttons). kind: "seize" (roomId, or random),
 * "hireling" (personId, or random), "interest", "none". Returns a line saying what happened, or null.
 */
export const consequence = (kind, { roomId = null, personId = null } = {}) => mutate(async c => {
  let line = null;
  if ( kind === "seize" ) {
    const list = (c.rooms ?? []).filter(r => { const f = r.facilityId && c.facilities.find(x => x.id === r.facilityId); return f && ["ready", "damaged"].includes(f.state); });
    const room = list.find(r => r.id === roomId) ?? list[Math.floor(Math.random() * list.length)];
    if ( !room ) { ui.notifications.warn("There's no room the collector can seize."); return false; }
    const f = c.facilities.find(x => x.id === room.facilityId);
    f.stateBeforeSeized = f.state; f.state = "seized";
    line = `The collector seizes the ${esc(room.label || f.name)}. Chains on the door: it's closed until the arrears are paid off.`;
  } else if ( kind === "hireling" ) {
    const p = c.people.find(x => x.id === personId) ?? c.people[Math.floor(Math.random() * c.people.length)];
    if ( !p ) { ui.notifications.warn("The charter has no hirelings."); return false; }
    c.people = c.people.filter(x => x.id !== p.id);
    line = `${esc(p.name)} hasn't been paid and walks out.`;
  } else if ( kind === "interest" ) {
    const pct = Number(S("charterInterest")) || 10;
    const add = Math.round((Number(c.arrearsCp) || 0) * pct / 100);
    c.arrearsCp = (Number(c.arrearsCp) || 0) + add;
    line = `The collector adds ${pct}% interest: ${L.formatCp(add)}. ${L.formatCp(c.arrearsCp)} is now owed.`;
  } else return "The collector lets it go, this time.";
  await say(`<h3>${esc(c.name)}</h3><p>${line}</p>`);
  return line.replace(/<[^>]+>/g, "");
});

/** Hirelings: add, change or remove. */
export const savePerson = data => mutate(async c => {
  const i = c.people.findIndex(p => p.id === data.id);
  const p = { id: data.id || rid(), name: String(data.name || "A hireling").trim(), role: String(data.role ?? ""), roomId: data.roomId || null,
    wageGp: Math.max(0, Number(data.wageGp) || 0), token: data.token || "orc",
    job: data.job === "guard" ? "guard" : "staff", loyalty: L.loyalty({ loyalty: data.loyalty ?? c.people[i]?.loyalty }) };
  if ( i >= 0 ) c.people[i] = p; else c.people.push(p);
});
export const removePerson = id => mutate(async c => { c.people = c.people.filter(p => p.id !== id); });

/** Threats are Ledger clocks marked for the charter: { kind, roomId }. */
export const THREAT_KINDS = { raid: "Raiders", thieves: "Thieves", blight: "Blight", fire: "Fire", collapse: "Collapse", other: "Other" };
export function threats() {
  return W.clocks().filter(k => k.charterThreat).map(k => ({ ...k, kind: k.charterThreat.kind ?? "other", roomId: k.charterThreat.roomId ?? null }));
}
export async function saveThreat({ id, name, kind = "other", size = 6, playerVisible = false, roomId = null, note = "" }) {
  if ( !game.user.isGM ) return null;
  return W.saveClock({ id, name: name || tt(THREAT_KINDS[kind] ?? "") || "Threat", size, playerVisible, note, charterThreat: { kind, roomId } });
}

export { roster };

export const grant = (...args) => serial("charter", () => grantNow(...args));

/** The charter's name and crest (GM): shown on the Ledger's overview, the Charter House and the Hearth. */
export const setIdentity = ({ name, crest, color } = {}) => serial("charter", async () => {
  if ( !game.user.isGM ) return;
  const c = charter();
  if ( name !== undefined ) c.name = String(name).trim() || "The charter";
  if ( crest !== undefined ) c.crest = String(crest ?? "").trim();
  if ( color !== undefined ) c.crestColor = /^#[0-9a-f]{6}$/i.test(String(color)) ? color : "#8a1c1c";
  await store(c);
});
export const addFacility = (...args) => serial("charter", () => addFacilityNow(...args));
export const updateFacility = (...args) => serial("charter", () => updateFacilityNow(...args));
export const removeFacility = (...args) => serial("charter", () => removeFacilityNow(...args));
export const pay = (...args) => serial("charter", () => payNow(...args));
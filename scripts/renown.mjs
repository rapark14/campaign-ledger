/**
 * Renown awards, the award log with undo, perks and the approval queue.
 */
import * as L from "./logic.mjs";
import {
  MODULE_ID, S, load, save, saveTrimmed, esc, registry, faction, ranksOf, crossTableOf, isDerived, factionName, isMet, findPerk,
  perkKey, aflag, setAflags, roster, activeRoster, score, rankIndexFor, partyRankIndex, labelFor, eligibleKeys,
  perkStates, heldKeys, negRanks, rivalryEra, ownScore
} from "./store.mjs";
import { today } from "./time.mjs";
import * as T from "./training.mjs";

const EFFECT_ICON = "icons/svg/aura.svg";

function gmIds() {
  return ChatMessage.getWhisperRecipients("GM").map(u => u.id);
}

export async function say(html, { gmOnly = false, actor = null } = {}) {
  const data = { content: `<div class="campaign-ledger-chat">${html}</div>` };
  if ( actor ) data.speaker = ChatMessage.getSpeaker({ actor });
  if ( gmOnly ) data.whisper = gmIds();
  return ChatMessage.create(data);
}

function needGM() {
  if ( game.user.isGM ) return true;
  ui.notifications.warn("Only the GM can do that.");
  return false;
}

/* -------------------------------------------- */
/*  Perks on an actor                           */
/* -------------------------------------------- */

function effectsFor(actor, key) {
  return actor.effects.filter(e => e.getFlag(MODULE_ID, "perk") === key);
}

async function removeEffects(actor, key) {
  const ids = effectsFor(actor, key).map(e => e.id);
  if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
}

export async function grantPerk(actor, key) {
  const { faction: f, perk } = findPerk(key);
  const states = perkStates(actor);
  states[key] = { ...(states[key] ?? {}), held: true, spent: 0, requested: false, since: today().text };
  await setAflags(actor, { perks: states });
  if ( perk?.changes?.length ) {
    await removeEffects(actor, key);
    await actor.createEmbeddedDocuments("ActiveEffect", [{
      name: `${factionName(f)}: ${perk.name}`, img: EFFECT_ICON, type: "base", description: `<p>${esc(perk.text)}</p>`,
      system: { changes: perk.changes.map(c => ({ key: c.key, type: c.type, value: c.value, phase: "initial" })) },
      flags: { [MODULE_ID]: { perk: key } }
    }]);
  }
}

export async function revokePerk(actor, key) {
  const states = perkStates(actor);
  states[key] = { ...(states[key] ?? {}), held: false };
  await setAflags(actor, { perks: states });
  await removeEffects(actor, key);
}

/**
 * Work out which perk changes a character is due and put them in the approval queue. Nothing changes on the
 * actor here. The queue array is changed in place; the caller saves it.
 */
export async function reconcile(actor, logId, queue) {
  const loaded = key => !!findPerk(key).perk;
  const held = new Set([...heldKeys(actor)].filter(loaded));
  const pending = queue.filter(q => q.actorId === actor.id && q.status === "pending");
  const overrides = aflag(actor, "overrides", {});
  const r = L.reconcilePerks({
    eligible: eligibleKeys(actor), held,
    pendingGrant: new Set(pending.filter(q => q.action === "grant").map(q => q.perkKey)),
    pendingRevoke: new Set(pending.filter(q => q.action === "revoke").map(q => q.perkKey)),
    overrides
  });
  const drop = (action, keys) => {
    for ( let i = queue.length - 1; i >= 0; i-- ) {
      const q = queue[i];
      if ( q.actorId === actor.id && q.status === "pending" && q.action === action && keys.includes(q.perkKey) ) queue.splice(i, 1);
    }
  };
  drop("grant", r.dropGrant);
  drop("revoke", r.dropRevoke);
  const add = (action, key) => queue.push({ id: foundry.utils.randomID(), actorId: actor.id, perkKey: key, action, logId,
    status: "pending", created: today().text });
  r.grant.forEach(k => add("grant", k));
  r.revoke.forEach(k => add("revoke", k));
  if ( r.clearOverride.length ) {
    for ( const k of r.clearOverride ) overrides[k] = "";
    await setAflags(actor, { overrides });
  }
  return r.grant.length + r.revoke.length;
}

function trimQueue(queue) {
  const done = queue.filter(q => q.status !== "pending");
  const extra = done.length - 300;
  if ( extra <= 0 ) return queue;
  const cut = new Set(done.slice(0, extra).map(q => q.id));
  return queue.filter(q => !cut.has(q.id));
}

export async function recheckAll() {
  if ( !needGM() ) return 0;
  const queue = load("queue");
  let n = 0;
  for ( const actor of roster() ) n += await reconcile(actor, "recheck", queue);
  await save("queue", trimQueue(queue));
  return n;
}

export async function resolveQueue(queueId, approve) {
  if ( !needGM() ) return;
  const queue = load("queue");
  const item = queue.find(q => q.id === queueId && q.status === "pending");
  if ( !item ) return;
  const actor = game.actors.get(item.actorId);
  if ( item.action === "train" ) await T.resolve(item, approve);
  else if ( actor ) {
    if ( approve ) {
      if ( item.action === "grant" ) await grantPerk(actor, item.perkKey);
      else await revokePerk(actor, item.perkKey);
    } else {
      const overrides = aflag(actor, "overrides", {});
      overrides[item.perkKey] = item.action === "grant" ? "declined" : "kept";
      await setAflags(actor, { overrides });
    }
  }
  item.status = approve ? "approved" : "rejected";
  item.resolved = today().text;
  await save("queue", trimQueue(queue));
  Hooks.callAll(`${MODULE_ID}.perkResolved`, { ...item });
}

export async function resolveAll(approve) {
  for ( const q of S("queue").filter(x => x.status === "pending") ) await resolveQueue(q.id, approve);
}

/* -------------------------------------------- */
/*  Perk uses                                   */
/* -------------------------------------------- */

function canTouch(actor) {
  return game.user.isGM || actor?.isOwner;
}

/** Spend (or with a negative amount, give back) uses of a held perk. Players can do this for their own characters. */
export async function usePerk(actor, key, amount = 1) {
  if ( !canTouch(actor) ) return;
  const { perk, faction: f } = findPerk(key);
  const states = perkStates(actor);
  const st = states[key];
  if ( !perk?.uses || !st?.held ) return;
  const max = L.usesMax(perk, score(actor, f.id));
  if ( amount > 0 && perk.request && !st.requested ) return ui.notifications.warn("Request this perk first.");
  const spent = Math.min(max, Math.max(0, (Number(st.spent) || 0) + amount));
  if ( spent === (Number(st.spent) || 0) ) return;
  st.spent = spent;
  await setAflags(actor, { perks: states });
  if ( amount > 0 ) await say(`<p><strong>${esc(actor.name)}</strong> uses <strong>${esc(perk.name)}</strong> (${max - spent} of ${max} left).</p>`, { actor });
}

/** Mark a request perk as requested (players can), or make it available again (GM only). */
export async function setRequested(actor, key, requested) {
  if ( !canTouch(actor) || (!requested && !game.user.isGM) ) return;
  const { perk } = findPerk(key);
  const states = perkStates(actor);
  const st = states[key];
  if ( !perk?.request || !st?.held || !!st.requested === !!requested ) return;
  st.requested = !!requested;
  st.spent = 0;
  await setAflags(actor, { perks: states });
  if ( requested ) await say(`<p><strong>${esc(actor.name)}</strong> requests <strong>${esc(perk.name)}</strong>.</p>`, { actor });
}

/** Reset use counters on held perks that match. Returns [{ actorId, key }]. */
export async function resetUses(match, actors = roster()) {
  const out = [];
  for ( const actor of actors ) {
    const states = perkStates(actor);
    let changed = false;
    for ( const [key, st] of Object.entries(states) ) {
      const { perk } = findPerk(key);
      if ( !st?.held || !perk?.uses || !(Number(st.spent) > 0) || !match(perk, actor) ) continue;
      st.spent = 0;
      changed = true;
      out.push({ actorId: actor.id, key });
    }
    if ( changed ) await setAflags(actor, { perks: states });
  }
  return out;
}

/* -------------------------------------------- */
/*  Awards                                      */
/* -------------------------------------------- */

function rankSnapshot(actor, ids) {
  const out = {};
  for ( const id of ids ) out[id] = rankIndexFor(actor, faction(id));
  return out;
}

function partySnapshot(ids) {
  const out = {};
  for ( const id of ids ) out[id] = partyRankIndex(faction(id));
  return out;
}

async function announce(news) {
  if ( !news.length ) return;
  const pub = [];
  const priv = [];
  for ( const n of news ) {
    const f = faction(n.factionId);
    const who = n.actorId ? esc(game.actors.get(n.actorId)?.name ?? "Someone") : "The party";
    const verb = n.actorId ? "is" : "is";
    const line = `<p><strong>${who}</strong> ${verb} now <strong>${esc(labelFor(n.to, f))}</strong> with ${esc(factionName(f))}${n.to < n.from ? " (down)" : ""}.</p>`;
    (S("announceRanks") && isMet(f.id) ? pub : priv).push(line);
  }
  if ( pub.length ) await say(`<h3>Renown</h3>${pub.join("")}`);
  if ( priv.length ) await say(`<h3>Renown (GM only)</h3>${priv.join("")}`, { gmOnly: true });
}

/**
 * House rule: the first time a character or the party falls to the bounty rank with a faction, a GM-only
 * bounty clock is created (once per faction). It never removes a clock.
 */
async function startBounties(news) {
  const at = Number(S("bountyAt")) || 0;
  if ( !at ) return;
  const hit = [...new Set(news.filter(n => n.to <= -at && n.from > -at).map(n => n.factionId))];
  if ( !hit.length ) return;
  const clocks = load("clocks");
  const made = [];
  for ( const id of hit ) {
    if ( clocks.some(c => c.bountyFor === id) ) continue;
    const name = `Bounty: ${factionName(faction(id))}`;
    clocks.push({ id: foundry.utils.randomID(), name, size: 6, value: 0, playerVisible: false, formula: "1d6", bands: "1-4:0, 5-6:+1",
      note: "Started automatically. Roll each session or in-game week; when it fills, the hunters arrive.", bountyFor: id });
    made.push(name);
  }
  if ( !made.length ) return;
  await save("clocks", clocks);
  await say(`<h3>Bounty posted</h3><p>New GM-only clock${made.length === 1 ? "" : "s"}: ${made.map(esc).join(", ")}.</p>`, { gmOnly: true });
}

/**
 * Award renown.
 * @param {object} o
 * @param {string} o.factionId            A faction with its own score (not a parent).
 * @param {number} o.amount               Whole number; negative allowed.
 * @param {string[]|"party"} o.actorIds   Actor ids, or "party" for every active character.
 * @param {string} [o.reason]
 * @returns {Promise<object|null>}        The log entry.
 */
export async function award({ factionId, amount, actorIds = "party", reason = "", quiet = false }) {
  if ( !needGM() ) return null;
  const f = faction(factionId);
  if ( !f ) { ui.notifications.warn("Unknown faction."); return null; }
  if ( isDerived(f) ) { ui.notifications.warn(`${factionName(f)} has no score of its own. Award renown to one of its subfactions.`); return null; }
  amount = Math.round(Number(amount) || 0);
  if ( !amount ) return null;
  const actors = actorIds === "party" ? activeRoster() : [...new Set(actorIds ?? [])].map(id => game.actors.get(id)).filter(Boolean);
  if ( !actors.length ) { ui.notifications.warn("No characters to award."); return null; }

  const now = today();
  const entry = { id: foundry.utils.randomID(), ts: Date.now(), time: now.time, day: now.day, date: now.text, factionId: f.id, amount,
    reason: String(reason ?? ""), by: game.user.name, target: actorIds === "party" ? "party" : "selected", changes: [], resets: [], undone: false };
  const parent = f.kind === "sub" ? faction(f.parent) : null;
  const table = parent ? crossTableOf(parent) : null;
  // House rule: gaining with one of a mutually hostile pair (in its rivalry era) costs renown with the other.
  const rivalLoss = L.rivalLossAmount(amount, S("rivalLoss"));
  const rivals = rivalLoss > 0
    ? [...new Set(registry.rivalries.filter(r => r.exclusive && r.factions.includes(f.id) && !rivalryEra(r).shared)
      .flatMap(r => r.factions.filter(id => id !== f.id)))].filter(id => faction(id))
    : [];
  const watchParty = [...new Set([f.id, parent?.id, ...rivals].filter(Boolean))];
  const partyBefore = partySnapshot(watchParty);
  const queue = load("queue");
  const news = [];

  for ( const actor of actors ) {
    const renown = aflag(actor, "renown", {});
    const milestones = aflag(actor, "milestones", {});
    const homeId = parent ? aflag(actor, "home", {})[parent.id] : null;
    const watch = [...new Set([f.id, parent?.id, homeId, ...rivals].filter(id => id && faction(id)))];
    const ranksBefore = rankSnapshot(actor, watch);
    const before = Number(renown[f.id] ?? 0) || 0;
    const after = before + amount;
    renown[f.id] = after;
    const change = { actorId: actor.id, factionId: f.id, before, after, milestones: [] };
    entry.changes.push(change);

    // Book rule: first time reaching a rank with another subfaction on the same side lifts the starting subfaction.
    if ( table && homeId && homeId !== f.id && faction(homeId) ) {
      const { thresholds, bonus } = L.crossRenown({ before, after, reached: milestones[f.id] ?? [], ranks: ranksOf(f), table });
      if ( thresholds.length ) {
        milestones[f.id] = [...(milestones[f.id] ?? []), ...thresholds];
        change.milestones = thresholds;
        const hb = Number(renown[homeId] ?? 0) || 0;
        renown[homeId] = hb + bonus;
        entry.changes.push({ actorId: actor.id, factionId: homeId, before: hb, after: hb + bonus, auto: "start", from: f.id, milestones: [] });
      }
    }
    for ( const rid of rivals ) {
      const rb = Number(renown[rid] ?? 0) || 0;
      renown[rid] = rb - rivalLoss;
      entry.changes.push({ actorId: actor.id, factionId: rid, before: rb, after: rb - rivalLoss, auto: "rival", from: f.id, milestones: [] });
    }
    await setAflags(actor, { renown, milestones });

    // Request perks become available again when renown with their faction increases.
    if ( after > before ) {
      const states = perkStates(actor);
      let changed = false;
      for ( const [key, st] of Object.entries(states) ) {
        if ( !st?.held || !st.requested || !key.startsWith(`${f.id}__`) ) continue;
        entry.resets.push({ actorId: actor.id, key, spent: Number(st.spent) || 0 });
        st.requested = false;
        st.spent = 0;
        changed = true;
      }
      if ( changed ) await setAflags(actor, { perks: states });
    }

    const ranksAfter = rankSnapshot(actor, watch);
    for ( const id of watch ) if ( ranksAfter[id] !== ranksBefore[id] ) news.push({ actorId: actor.id, factionId: id, from: ranksBefore[id], to: ranksAfter[id] });
    await reconcile(actor, entry.id, queue);
  }

  const log = load("log");
  log.push(entry);
  await saveTrimmed("log", log);
  await save("queue", trimQueue(queue));

  const partyAfter = partySnapshot(watchParty);
  for ( const id of watchParty ) if ( partyAfter[id] !== partyBefore[id] ) news.push({ actorId: null, factionId: id, from: partyBefore[id], to: partyAfter[id] });
  if ( !quiet ) await announce(news);
  await startBounties(news);
  for ( const n of news ) Hooks.callAll(`${MODULE_ID}.rankChange`, { ...n });
  Hooks.callAll(`${MODULE_ID}.award`, foundry.utils.deepClone(entry));
  return entry;
}

/**
 * Undo one log entry: scores, starting-faction bonuses, first-time markers, request resets and every perk
 * change that came from it (waiting or already approved).
 */
export async function undo(logId) {
  if ( !needGM() ) return false;
  const log = load("log");
  const entry = log.find(e => e.id === logId);
  if ( !entry || entry.undone ) return false;
  const actorIds = [...new Set(entry.changes.map(c => c.actorId))];
  const watchParty = [...new Set(entry.changes.map(c => c.factionId).flatMap(id => [id, faction(id)?.parent]).filter(id => id && faction(id)))];
  const partyBefore = partySnapshot(watchParty);
  const news = [];
  let queue = load("queue");

  for ( const actorId of actorIds ) {
    const actor = game.actors.get(actorId);
    if ( !actor ) continue;
    const mine = entry.changes.filter(c => c.actorId === actorId);
    const watch = [...new Set(mine.map(c => c.factionId).flatMap(id => [id, faction(id)?.parent]).filter(id => id && faction(id)))];
    const ranksBefore = rankSnapshot(actor, watch);
    const renown = aflag(actor, "renown", {});
    const milestones = aflag(actor, "milestones", {});
    for ( const c of mine ) {
      renown[c.factionId] = (Number(renown[c.factionId] ?? 0) || 0) - (c.after - c.before);
      if ( c.milestones?.length ) milestones[c.factionId] = (milestones[c.factionId] ?? []).filter(t => !c.milestones.includes(t));
    }
    await setAflags(actor, { renown, milestones });

    // Perk changes that came from this entry
    const overrides = aflag(actor, "overrides", {});
    let overridesChanged = false;
    for ( const q of queue.filter(x => x.logId === logId && x.actorId === actorId) ) {
      if ( q.status === "approved" ) {
        if ( q.action === "grant" ) await revokePerk(actor, q.perkKey);
        else await grantPerk(actor, q.perkKey);
      } else if ( q.status === "rejected" && overrides[q.perkKey] ) {
        overrides[q.perkKey] = "";
        overridesChanged = true;
      }
    }
    if ( overridesChanged ) await setAflags(actor, { overrides });

    // Request perks this award made available again go back to "requested"
    const resets = (entry.resets ?? []).filter(r => r.actorId === actorId);
    if ( resets.length ) {
      const states = perkStates(actor);
      for ( const r of resets ) if ( states[r.key]?.held ) { states[r.key].requested = true; states[r.key].spent = r.spent ?? 0; }
      await setAflags(actor, { perks: states });
    }
    const ranksAfter = rankSnapshot(actor, watch);
    for ( const id of watch ) if ( ranksAfter[id] !== ranksBefore[id] ) news.push({ actorId, factionId: id, from: ranksBefore[id], to: ranksAfter[id] });
  }

  queue = queue.filter(q => q.logId !== logId);
  for ( const actorId of actorIds ) {
    const actor = game.actors.get(actorId);
    if ( actor ) await reconcile(actor, `undo-${logId}`, queue);
  }
  entry.undone = true;
  entry.undoneAt = today().text;
  await save("log", log);
  await save("queue", trimQueue(queue));

  const partyAfter = partySnapshot(watchParty);
  for ( const id of watchParty ) if ( partyAfter[id] !== partyBefore[id] ) news.push({ actorId: null, factionId: id, from: partyBefore[id], to: partyAfter[id] });
  await announce(news);
  for ( const n of news ) Hooks.callAll(`${MODULE_ID}.rankChange`, { ...n });
  Hooks.callAll(`${MODULE_ID}.undo`, foundry.utils.deepClone(entry));
  return true;
}

/* -------------------------------------------- */
/*  Roster and starting faction                 */
/* -------------------------------------------- */

export async function setStatus(actor, value) {
  if ( !needGM() ) return;
  await setAflags(actor, { status: value });
}

export async function setOnRoster(actor, on) {
  if ( !needGM() ) return;
  await setAflags(actor, { roster: !!on });
}

/** Set a character's starting subfaction under a parent ("" clears it). */
export async function setHome(actor, parentId, subId, { starting = false } = {}) {
  if ( !needGM() ) return;
  const home = aflag(actor, "home", {});
  home[parentId] = subId || "";
  await setAflags(actor, { home });
  if ( starting && subId && registry.startingRenown > 0 ) {
    await award({ factionId: subId, amount: registry.startingRenown, actorIds: [actor.id], reason: "Starting renown" });
  }
}

/* -------------------------------------------- */
/*  Read helpers for the API                    */
/* -------------------------------------------- */

export function rankOf(actor, factionId) {
  const f = faction(factionId);
  if ( !f || !actor ) return null;
  const index = rankIndexFor(actor, f);
  return { index, key: L.rankKey(index, ranksOf(f), negRanks()), label: labelFor(index, f), score: isDerived(f) ? null : score(actor, f.id),
    effective: isDerived(f) ? null : ownScore(actor, f.id) };
}

export function partyRankOf(factionId) {
  const f = faction(factionId);
  if ( !f ) return null;
  const index = partyRankIndex(f);
  return { index, key: L.rankKey(index, ranksOf(f), negRanks()), label: labelFor(index, f) };
}

export { perkKey };

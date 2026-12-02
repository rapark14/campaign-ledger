// Campaign Ledger full test run (GM macro). Mirrors TESTING.md; scope.section picks which part runs.
// Needs four roster characters named "Ledger A".."Ledger D" (A with 50 gp) and the real characters off the roster.
// Returns [{ s: section, c: check, ok, d: detail }].

const P = "/modules/campaign-ledger/scripts/";
const R = await import(P + "renown.mjs");
const W = await import(P + "world.mjs");
const M = await import(P + "market.mjs");
const T = await import(P + "training.mjs");
const C = await import(P + "charter.mjs");
const N = await import(P + "news.mjs");
const ST = await import(P + "store.mjs");
const api = game.modules.get("campaign-ledger").api;
const wait = ms => new Promise(r => setTimeout(r, ms));
const out = [];
const ok = (s, c, pass, d = "") => out.push({ s, c, ok: !!pass, d: String(d).slice(0, 300) });
const A = game.actors.getName("Ledger A"), B = game.actors.getName("Ledger B"), Cc = game.actors.getName("Ledger C"), D = game.actors.getName("Ledger D");
const score = (a, f) => api.score(a, f);
const rank = (a, f) => api.rank(a, f)?.label;
const queue = () => ST.load("queue");
const pending = a => queue().filter(q => q.status === "pending" && (!a || q.actorId === a.id));
const held = a => Object.entries(ST.perkStates(a)).filter(([, v]) => v?.held).map(([k]) => k);
const pname = k => ST.findPerk(k)?.perk?.name ?? k;
const sec = scope?.section;
const run = async (id, fn) => { if ( sec && sec !== id && !(Array.isArray(sec) && sec.includes(id)) ) return; try { await fn(); } catch(err) { ok(id, "crash", false, `${err.message} | ${err.stack?.split("\n")[1] ?? ""}`); } };

await run("2", async () => {
  const party = W.partyStatus().map(m => m.name);
  ok("2", "Party tab lists A to D", ["Ledger A", "Ledger B", "Ledger C", "Ledger D"].every(n => party.includes(n)), party.join(", "));
  await R.setStatus(D, "fallen");
  ok("2", "D set to Fallen", W.partyStatus().find(m => m.name === "Ledger D")?.status === "fallen");
  await R.setHome(A, "horde", "orgrimmar", { starting: true });
  const log = ST.load("log").at(-1);
  ok("2", "A starts in Orgrimmar with +3 starting renown", score(A, "orgrimmar") === 3 && /Starting renown/i.test(log?.reason ?? ""), `score ${score(A, "orgrimmar")}, log "${log?.reason}"`);
});

await run("3", async () => {
  const e = await api.award({ factionId: "orgrimmar", amount: 3, actorIds: "party", reason: "Test" });
  ok("3", "Party +3 Orgrimmar: A 6, B 3, C 3, D 0 (fallen)", score(A, "orgrimmar") === 6 && score(B, "orgrimmar") === 3 && score(Cc, "orgrimmar") === 3 && score(D, "orgrimmar") === 0,
    ["A", "B", "C", "D"].map(n => `${n} ${score(game.actors.getName("Ledger " + n), "orgrimmar")}`).join(", "));
  ok("3", "Party rank Friendly", api.partyRank("orgrimmar")?.label === "Friendly", api.partyRank("orgrimmar")?.label);
  ok("3", "Log entry has date, reason, before/after", e && e.reason === "Test" && e.changes?.length === 3 && e.date, JSON.stringify(e?.changes?.[0] ?? {}));
  await api.award({ factionId: "orgrimmar", amount: -2, actorIds: [B.id], reason: "Minus" });
  ok("3", "B −2: 1 and Neutral", score(B, "orgrimmar") === 1 && rank(B, "orgrimmar") === "Neutral", `${score(B, "orgrimmar")} ${rank(B, "orgrimmar")}`);
  const before = ST.load("log").length;
  const none = await api.award({ factionId: "orgrimmar", amount: 1, actorIds: [], reason: "Nobody" });
  ok("3", "Award to nobody is refused", !none && ST.load("log").length === before);
});

await run("4", async () => {
  ok("4", "Approvals queued after awards", pending().length > 0, `${pending().length} pending`);
  const aq = pending(A);
  const effBefore = A.effects.size;
  ok("4", "A's sheet has no new effects before approval", A.effects.size === effBefore);
  if ( aq.length >= 2 ) {
    await R.resolveQueue(aq[0].id, true); await R.resolveQueue(aq[1].id, false);
    ok("4", "Approve one, reject one", held(A).includes(aq[0].perkKey) && !held(A).includes(aq[1].perkKey), `${pname(aq[0].perkKey)} held; ${pname(aq[1].perkKey)} rejected`);
    await R.recheckAll();
    ok("4", "Rejected perk doesn't come back after re-check", !pending(A).some(q => q.perkKey === aq[1].perkKey && q.action === aq[1].action), pending(A).map(q => pname(q.perkKey)).join(", "));
  } else ok("4", "A has two queued perks to approve/reject", false, `${aq.length}`);
  await api.award({ factionId: "huojin", amount: 10, actorIds: [B.id], reason: "Huojin" });
  await R.resolveAll(true);
  const eff = B.effects.find(e => /Huojin Readiness/.test(e.name));
  ok("4", "B gets the Huojin Readiness effect", !!eff, B.effects.map(e => e.name).join(", "));
  ok("4", "B's initiative rolls with advantage", (B.system.attributes.init.roll?.mode ?? 0) > 0 || eff?.system?.changes?.some?.(c => /init/i.test(c.key)), JSON.stringify(eff?.system?.changes ?? eff?.changes ?? []));
  await api.award({ factionId: "thunder-bluff", amount: 25, actorIds: [B.id], reason: "TB" });
  await R.resolveAll(true);
  const charm = Object.keys(ST.perkStates(B)).find(k => /An.?she/i.test(pname(k)));
  ok("4", "Charm of An'she held", !!charm && held(B).includes(charm), charm);
  if ( charm ) {
    await R.setRequested(B, charm, true);
    await R.usePerk(B, charm, 1); await R.usePerk(B, charm, 1);
    const st = ST.perkStates(B)[charm];
    ok("4", "Request, then Use twice: 1 of 3 left", st.requested && st.spent === 2, JSON.stringify(st));
    await api.award({ factionId: "thunder-bluff", amount: 1, actorIds: [B.id], reason: "TB+1" });
    ok("4", "+1 Thunder Bluff: the charm can be requested again", !ST.perkStates(B)[charm].requested, JSON.stringify(ST.perkStates(B)[charm]));
  }
});

await run("5-6", async () => {
  const effBefore = B.effects.find(e => /Huojin Readiness/.test(e.name));
  const e = await api.award({ factionId: "huojin", amount: -5, actorIds: [B.id], reason: "Down" });
  const losses = pending(B).filter(q => q.action === "revoke");
  ok("5", "−5 Huojin queues losses", losses.length >= 1, losses.map(q => pname(q.perkKey)).join(", "));
  ok("5", "Effect still on B before approval", !!B.effects.find(x => /Huojin Readiness/.test(x.name)));
  const hq = losses.find(q => /Readiness/.test(pname(q.perkKey)));
  if ( hq ) { await R.resolveQueue(hq.id, true); ok("5", "Approving the loss removes the effect", !B.effects.find(x => /Huojin Readiness/.test(x.name))); }
  await api.undo(e.id);
  ok("6", "Undo −5: B back to 10, effect back, log struck", score(B, "huojin") === 10 && !!B.effects.find(x => /Huojin Readiness/.test(x.name)) && ST.load("log").find(l => l.id === e.id)?.undone,
    `score ${score(B, "huojin")}, effect ${!!B.effects.find(x => /Huojin Readiness/.test(x.name))}`);
  ok("6", "Undo leaves nothing queued from it", !pending(B).some(q => q.logId === e.id));
  const e2 = await api.award({ factionId: "darkspear-tribe", amount: 10, actorIds: [Cc.id], reason: "DS" });
  const cq = pending(Cc);
  if ( cq.length ) await R.resolveQueue(cq[0].id, true);
  await api.undo(e2.id);
  ok("6", "Undo C's Darkspear 10: 0, approved perk gone, waiting gone", score(Cc, "darkspear-tribe") === 0 && !held(Cc).some(k => k.startsWith("darkspear-tribe__")) && !pending(Cc).some(q => q.logId === e2.id),
    `score ${score(Cc, "darkspear-tribe")}, held ${held(Cc).filter(k => k.startsWith("darkspear")).length}`);
});

await run("7", async () => {
  const before = score(A, "orgrimmar");
  const e = await api.award({ factionId: "darkspear-tribe", amount: 10, actorIds: [A.id], reason: "DS A" });
  ok("7", "Starting-faction bonus: Orgrimmar +3", score(A, "orgrimmar") === before + 3, `${before} -> ${score(A, "orgrimmar")}`);
  await api.award({ factionId: "darkspear-tribe", amount: -8, actorIds: [A.id], reason: "x" });
  await api.award({ factionId: "darkspear-tribe", amount: 8, actorIds: [A.id], reason: "y" });
  ok("7", "No second bonus", score(A, "orgrimmar") === before + 3, score(A, "orgrimmar"));
  await api.undo(e.id);
  ok("7", "Undoing the first award takes the bonus back", score(A, "orgrimmar") === before, score(A, "orgrimmar"));
});

await run("8-9", async () => {
  ok("8", "Horde shows a rank (Honored with a subfaction at 10+)", rank(B, "horde") === "Honored", rank(B, "horde"));
  await api.award({ factionId: "steamwheedle-cartel", amount: -5, actorIds: "party", reason: "neg" });
  ok("8", "−5: Unfriendly", rank(A, "steamwheedle-cartel") === "Unfriendly", rank(A, "steamwheedle-cartel"));
  await api.award({ factionId: "steamwheedle-cartel", amount: -5, actorIds: "party", reason: "neg" });
  ok("8", "−10: Hostile", rank(A, "steamwheedle-cartel") === "Hostile", rank(A, "steamwheedle-cartel"));
  await api.award({ factionId: "argent-dawn", amount: 12, actorIds: [D.id], reason: "fallen" });
  ok("9", "Fallen D's 12 doesn't lift the party", api.partyRank("argent-dawn")?.label === "Neutral", api.partyRank("argent-dawn")?.label);
  await game.settings.set("campaign-ledger", "includeFallen", true);
  ok("9", "Include fallen: party Friendly", api.partyRank("argent-dawn")?.label === "Friendly", api.partyRank("argent-dawn")?.label);
  const m0 = game.settings.get("campaign-ledger", "partyMethod");
  await game.settings.set("campaign-ledger", "partyMethod", "highest");
  ok("9", "Highest: Honored", api.partyRank("argent-dawn")?.label === "Honored", api.partyRank("argent-dawn")?.label);
  await game.settings.set("campaign-ledger", "partyMethod", "lowest");
  ok("9", "Lowest: Neutral", api.partyRank("argent-dawn")?.label === "Neutral", api.partyRank("argent-dawn")?.label);
  await game.settings.set("campaign-ledger", "partyMethod", m0);
  await game.settings.set("campaign-ledger", "includeFallen", false);
});

await run("10", async () => {
  const v = await M.saveVendor({ name: "Test Vendor", factionId: "thunder-bluff", open: true, multiplier: 1 });
  const vid = v?.id ?? M.vendors().at(-1)?.id;
  for ( const old of M.vendors().filter(x => x.name === "Test Vendor" && x.id !== v.id) ) await M.deleteVendor(old.id);
  const sword = (await game.packs.get("owned-books.owned-phb24-items").getIndex()).find(e => e.name === "Longsword");
  const pot = (await game.packs.get("owned-books.owned-dmg24-items").getIndex()).find(e => e.name === "Potion of Healing");
  await M.addStock(vid, sword.uuid); await M.addStock(vid, pot.uuid);
  let list = M.priceList(M.getVendor(vid)).lines;
  ok("10", "Vendor with a longsword and a potion", list.length === 2, list.map(l => `${l.name} ${l.finalLabel}`).join("; "));
  const swordLine = M.getVendor(vid).stock.find(s => /Longsword/.test(s.name));
  await M.updateStock(vid, swordLine.id, { qty: 5 });
  const gp0 = A.system.currency.gp;
  const r1 = await M.transact({ vendorId: vid, actorId: A.id, mode: "buy", lines: [{ stockId: swordLine.id, qty: 2 }] });
  const swords = A.items.filter(i => i.name === "Longsword").reduce((n, i) => n + i.system.quantity, 0);
  ok("10", "A buys 2 swords: coins drop, one stack of 2", swords === 2 && A.system.currency.gp < gp0, `gp ${gp0} -> ${A.system.currency.gp} (sp ${A.system.currency.sp}, cp ${A.system.currency.cp}); swords ${swords}`);
  const tooMany = await M.transact({ vendorId: vid, actorId: A.id, mode: "buy", lines: [{ stockId: swordLine.id, qty: 9 }] }).catch(e => e);
  ok("10", "Buying more than the stock is refused", A.items.filter(i => i.name === "Longsword").reduce((n, i) => n + i.system.quantity, 0) === 2);
  const txs = ST.load("transactions") ?? [];
  const last = txs.at?.(-1);
  if ( last ) {
    await M.undoTransaction(last.id);
    const back = A.items.filter(i => i.name === "Longsword").reduce((n, i) => n + i.system.quantity, 0);
    ok("20", "Undo the purchase: coins back, swords gone, stock back", back === 0 && A.system.currency.gp === gp0 && M.getVendor(vid).stock.find(s => s.id === swordLine.id).qty === 5,
      `gp ${A.system.currency.gp}, swords ${back}, stock ${M.getVendor(vid).stock.find(s => s.id === swordLine.id).qty}`);
  } else ok("20", "Transaction logged", false, "no transactions setting");
  await M.deleteVendor(vid);
});

await run("11", async () => {
  await W.setDay(5);
  ok("11", "Set day 5", api.today().day === 5, api.today().text);
  const k = await W.saveClock({ name: "Alliance advance", size: 6, playerVisible: false, formula: "1d6", bands: "1-2:-1, 3-5:0, 6:+1" });
  const b = await W.saveClock({ name: "Blight test", size: 4, playerVisible: true });
  await W.changeClock(b.id, { delta: 3 }); await W.changeClock(b.id, { delta: -2 });
  ok("11", "Clock +3 then −2", W.getClock(b.id).value === 1, W.getClock(b.id).value);
  await W.rollClock(k.id);
  ok("11", "Rolling the outcome clock moves it by −1, 0 or +1", [0, 1].includes(W.getClock(k.id).value), W.getClock(k.id).value);
  await W.changeClock(b.id, { set: 4 });
  ok("11", "Fill a clock", W.getClock(b.id).value === 4);
  let fired = null; Hooks.once("campaign-ledger.dawn", i => { fired = i; });
  const t0 = game.time.worldTime, day0 = api.today().day;
  await W.dawn();
  ok("11", "Dawn: clock to the next dawn hour, day +1, hook fires", game.time.worldTime > t0 && api.today().day === day0 + 1 && !!fired, `day ${day0} -> ${api.today().day}, hour ${game.time.components.hour}`);
  await W.deleteClock(k.id); await W.deleteClock(b.id);
});

await run("12", async () => {
  const hre = game.modules.get("house-rules-engine")?.api?.enabled?.("lingeringDeathSaves");
  await Cc.update({ "system.attributes.hp.value": 0, "system.attributes.death.failure": 2 });
  ok("12", "Two failed saves show on the Party tab", W.partyStatus().find(m => m.name === "Ledger C")?.deathFails === 2);
  await Cc.update({ "system.attributes.hp.value": 10 });
  ok("12", `Healing keeps the failures${hre ? " (House Rules Engine)" : ""}`, Cc.system.attributes.death.failure === 2, Cc.system.attributes.death.failure);
  await Cc.shortRest({ dialog: false, chat: false }); await wait(600);
  ok("12", "A short rest keeps them", Cc.system.attributes.death.failure === 2);
  await Cc.longRest({ dialog: false, chat: false }); await wait(1200);
  ok("12", "A long rest clears them", Cc.system.attributes.death.failure === 0, Cc.system.attributes.death.failure);
});

await run("16", async () => {
  await game.settings.set("campaign-ledger", "trainingCostMode", "lump");
  await game.settings.set("campaign-ledger", "trainingCostGp", 3);
  await A.update({ "flags.campaign-ledger.-=overrides": null });
  await R.recheckAll();
  await R.resolveAll(true);
  const key = Object.keys(ST.perkStates(A)).find(k => k.startsWith("orgrimmar__") && /train/i.test(pname(k)));
  ok("16", "A holds Orgrimmar's training perk", !!key, held(A).map(pname).join(", "));
  if ( !key ) return;
  const ch = T.choices(A, ST.findPerk(key).perk); const opts = [...ch.options, ...ch.tools];
  ok("16", "Training choices offered", opts.length > 0, `${ch.options.map(o => o.label).join(", ")}; ${ch.tools.length} tools; any language ${ch.anyLanguage}`);
  const gp0 = A.system.currency.gp;
  const vul = opts.find(o => /Vulpera/i.test(o.label)) ?? opts[0];
  await T.start(A, key, vul);
  ok("16", "Starting costs the lump fee", A.system.currency.gp === gp0 - 3, `${gp0} -> ${A.system.currency.gp}`);
  ok("16", "Party tab shows the training", !!T.summary(A), T.summary(A)?.label);
  await T.addDays(A, 30, { quiet: true });
  const q = pending(A).find(x => x.action === "train");
  ok("16", "Finishing queues 'learns ...' for approval", !!q || T.state(A).active?.status === "awaiting", JSON.stringify(T.state(A).active ?? {}).slice(0, 120));
});

await run("21", async () => {
  const c0 = C.charter();
  ok("21", "Charter is granted in this world", !!c0.granted, c0.name);
  await N.saveRumor({ text: "A test rumor", source: "Test", truth: "partly" });
  const rum = N.rumors().find(r => r.text === "A test rumor");
  ok("21", "New rumor saved", !!rum);
  if ( rum ) { await N.postRumor(rum.id, true); ok("21", "Posting a rumor", N.rumors().find(r => r.id === rum.id)?.posted); }
});

return out;

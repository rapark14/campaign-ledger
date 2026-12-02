// Campaign Ledger full test run, part 2 (GM macro): rivals, house rules, sell/undo edge cases, restock, dawn rolls, ending, bounties.
// Run after ledger-run.js on the same four test characters. Returns [{ s, c, ok, d }].

const P = "/modules/campaign-ledger/scripts/";
const R = await import(P + "renown.mjs");
const W = await import(P + "world.mjs");
const M = await import(P + "market.mjs");
const N = await import(P + "news.mjs");
const ST = await import(P + "store.mjs");
const api = game.modules.get("campaign-ledger").api;
const out = [];
const ok = (s, c, pass, d = "") => out.push({ s, c, ok: !!pass, d: String(d).slice(0, 300) });
const A = game.actors.getName("Ledger A"), B = game.actors.getName("Ledger B"), Cc = game.actors.getName("Ledger C");
const score = (a, f) => api.score(a, f);
const rank = (a, f) => api.rank(a, f)?.label;
const pending = a => ST.load("queue").filter(q => q.status === "pending" && (!a || q.actorId === a.id));
const swords = a => a.items.filter(i => i.name === "Longsword").reduce((n, i) => n + i.system.quantity, 0);
const lastTx = () => ST.load("transactions").at(-1);
const sec = scope?.section;
const run = async (id, fn) => { if ( sec && !(Array.isArray(sec) ? sec.includes(id) : sec === id) ) return; try { await fn(); } catch(err) { ok(id, "crash", false, `${err.message} | ${err.stack?.split("\n")[1] ?? ""}`); } };

await run("17", async () => {
  const rv = api.rivalries.list().find(r => r.id === "relic-rivals");
  ok("17", "Relic Rivals set to Rivalry", rv?.era === "rivalry", rv?.era);
  const el0 = score(B, "explorers-league");
  await api.award({ factionId: "reliquary", amount: 12, actorIds: [B.id], reason: "Rel" });
  const loss = Math.floor(12 * 0.5);
  ok("17", `Rival loss: B loses ${loss} with the Explorers' League`, score(B, "explorers-league") === el0 - loss, `${el0} -> ${score(B, "explorers-league")} (${rank(B, "explorers-league")})`);
  await api.rivalries.setEra("relic-rivals", "joint");
  ok("17", "Joint expeditions: B Honored with both", rank(B, "reliquary") === "Honored" && rank(B, "explorers-league") === "Honored", `${rank(B, "reliquary")} / ${rank(B, "explorers-league")}`);
  ok("17", "B's own Explorers' League number unchanged", score(B, "explorers-league") === el0 - loss, score(B, "explorers-league"));
  await R.recheckAll();
  ok("17", "No Explorers' League perks queued for B", !pending(B).some(q => q.perkKey.startsWith("explorers-league__")), pending(B).map(q => q.perkKey).join(", "));
  await api.rivalries.setEra("relic-rivals", "rivalry");
  ok("17", "Back to Rivalry: B Unfriendly with the Explorers' League", rank(B, "explorers-league") === "Unfriendly", rank(B, "explorers-league"));
});

await run("18", async () => {
  const el0 = score(Cc, "explorers-league");
  const e = await api.award({ factionId: "reliquary", amount: 7, actorIds: [Cc.id], reason: "Rel C" });
  ok("18", "Rival loss: C +7 Reliquary costs 3 with the Explorers' League", score(Cc, "explorers-league") === el0 - 3 && rank(Cc, "explorers-league") === "Unfriendly", `${score(Cc, "explorers-league")} ${rank(Cc, "explorers-league")}`);
  await api.undo(e.id);
  ok("18", "Undo returns both", score(Cc, "explorers-league") === el0 && score(Cc, "reliquary") === 0, `${score(Cc, "explorers-league")} / ${score(Cc, "reliquary")}`);
  ok("18", "Opposed sides: B (Revered Thunder Bluff) is Hostile on Alliance rows", rank(B, "alliance") === "Hostile", rank(B, "alliance"));
  const opp = game.settings.get("campaign-ledger", "opposedSides");
  await game.settings.set("campaign-ledger", "opposedSides", "");
  ok("18", "Clear Opposed sides: Alliance back to its own rank", rank(B, "alliance") !== "Hostile", rank(B, "alliance"));
  await game.settings.set("campaign-ledger", "opposedSides", opp);

  const v = await M.saveVendor({ name: "Goblin Vendor", factionId: "steamwheedle-cartel", open: true, multiplier: 1 });
  const sword = (await game.packs.get("owned-books.owned-phb24-items").getIndex()).find(x => x.name === "Longsword");
  await M.addStock(v.id, sword.uuid);
  ok("18", "Hostile party: the vendor refuses", M.priceList(M.getVendor(v.id)).refused, M.priceList(M.getVendor(v.id)).rankLabel);
  const r = await M.transact({ vendorId: v.id, actorId: A.id, mode: "buy", lines: [{ stockId: M.getVendor(v.id).stock[0].id, qty: 1 }] });
  ok("18", "Buying is refused", !r && swords(A) === 0);
  await api.award({ factionId: "steamwheedle-cartel", amount: 5, actorIds: "party", reason: "up" });
  const pl = M.priceList(M.getVendor(v.id));
  ok("18", "Unfriendly party: prices +10% and trading works", !pl.refused && pl.lines[0].markupPct === 10, `${pl.rankLabel}, markup ${pl.lines[0].markupPct}%, ${pl.lines[0].finalLabel}`);
  await M.deleteVendor(v.id);

  const bounty = () => W.clocks().filter(k => k.bountyFor === "steamwheedle-cartel");
  await api.award({ factionId: "steamwheedle-cartel", amount: -20, actorIds: "party", reason: "down" });
  ok("18", "−25: a bounty clock appears", bounty().length === 1, `${score(A, "steamwheedle-cartel")} ${rank(A, "steamwheedle-cartel")}; ${bounty().map(k => k.name).join(", ")}`);
  await api.award({ factionId: "steamwheedle-cartel", amount: 20, actorIds: "party", reason: "up" });
  await api.award({ factionId: "steamwheedle-cartel", amount: -20, actorIds: "party", reason: "down again" });
  ok("18", "Raise and drop again: no second clock", bounty().length === 1, bounty().length);

  const ch0 = foundry.utils.deepClone(game.settings.get("campaign-ledger", "charter"));
  await api.award({ factionId: "earthen-ring", amount: 2, actorIds: [Cc.id], reason: "charter" });
  await game.settings.set("campaign-ledger", "charter", { ...ch0, factionId: "earthen-ring" });
  await R.recheckAll();
  ok("18", "Charter territory: C at 2 shows Friendly", rank(Cc, "earthen-ring") === "Friendly", rank(Cc, "earthen-ring"));
  ok("18", "Friendly perks queued for C", pending(Cc).some(q => q.perkKey.startsWith("earthen-ring__")), pending(Cc).map(q => q.perkKey).join(", "));
  await game.settings.set("campaign-ledger", "charter", { ...ch0, factionId: "" });
  await R.recheckAll();
  ok("18", "Nowhere yet: rank and queued perks go away", rank(Cc, "earthen-ring") === "Neutral" && !pending(Cc).some(q => q.perkKey.startsWith("earthen-ring__")), `${rank(Cc, "earthen-ring")}; ${pending(Cc).map(q => q.perkKey).join(", ")}`);
  await game.settings.set("campaign-ledger", "charter", ch0);
});

await run("20", async () => {
  const v = await M.saveVendor({ name: "Smith", factionId: "", open: true, multiplier: 1 });
  const sword = (await game.packs.get("owned-books.owned-phb24-items").getIndex()).find(x => x.name === "Longsword");
  await M.addStock(v.id, sword.uuid);
  const line = M.getVendor(v.id).stock[0];
  await M.updateStock(v.id, line.id, { qty: 5 });
  const gp0 = A.system.currency.gp;
  await M.transact({ vendorId: v.id, actorId: A.id, mode: "buy", lines: [{ stockId: line.id, qty: 2 }] });
  const gpBought = A.system.currency.gp;
  const item = A.items.find(i => i.name === "Longsword");
  await M.transact({ vendorId: v.id, actorId: A.id, mode: "sell", lines: [{ itemId: item.id, qty: 1 }] });
  ok("20", "Sell 1 of 2", swords(A) === 1 && A.system.currency.gp > gpBought, `swords ${swords(A)}, gp ${A.system.currency.gp}`);
  await M.undoTransaction(lastTx().id);
  ok("20", "Undo the sale: coins taken back, 2 swords", swords(A) === 2 && A.system.currency.gp === gpBought, `swords ${swords(A)}, gp ${A.system.currency.gp}`);
  const it2 = A.items.find(i => i.name === "Longsword");
  await M.transact({ vendorId: v.id, actorId: A.id, mode: "sell", lines: [{ itemId: it2.id, qty: 2 }] });
  ok("20", "Sell the whole stack", swords(A) === 0);
  await M.undoTransaction(lastTx().id);
  ok("20", "Undo: the stack comes back", swords(A) === 2, swords(A));
  // Put A back to where the part started: undo the purchase.
  const buy = ST.load("transactions").filter(t => t.mode === "buy" && !t.undone && t.actorId === A.id).at(-1);
  await M.undoTransaction(buy.id);
  ok("20", "Undo the purchase too: A back to the start", swords(A) === 0 && A.system.currency.gp === gp0, `swords ${swords(A)}, gp ${A.system.currency.gp}`);
  await M.transact({ vendorId: v.id, actorId: A.id, mode: "buy", lines: [{ stockId: line.id, qty: 1 }] });
  const tx = lastTx();
  await A.items.find(i => i.name === "Longsword").update({ "system.quantity": 0 });
  const gp1 = A.system.currency.gp;
  const res = await M.undoTransaction(tx.id);
  ok("20", "Quantity set to 0, then undo: refused, nothing changes", !res && A.system.currency.gp === gp1 && !ST.load("transactions").find(t => t.id === tx.id).undone, `gp ${gp1} -> ${A.system.currency.gp}`);
  await A.deleteEmbeddedDocuments("Item", A.items.filter(i => i.name === "Longsword").map(i => i.id));
  await A.update({ "system.currency.gp": gp0 });

  // Restock.
  await M.updateStock(v.id, line.id, { qty: 1, full: 3 });
  await api.dawn();
  ok("21", "Dawn restocks a common line to Full", M.getVendor(v.id).stock[0].qty === 3, M.getVendor(v.id).stock[0].qty);
  await M.saveVendor({ id: v.id, restock: false });
  await M.updateStock(v.id, line.id, { qty: 0 });
  await api.dawn();
  ok("21", "Restocks at dawn off: nothing refills", M.getVendor(v.id).stock[0].qty === 0, M.getVendor(v.id).stock[0].qty);
  await M.deleteVendor(v.id);
});

await run("21", async () => {
  const k = await W.saveClock({ name: "Alliance advance (test)", size: 6, value: 2, playerVisible: false, formula: "1d6", bands: "1-2:-1, 3-5:0, 6:+1", rollEvery: 1, news: true });
  const before = N.rumors().length;
  await api.dawn();
  const fresh = N.rumors().slice(before);
  ok("21", "Dawn roll writes an unposted front-news rumor", fresh.length >= 1 && fresh.every(r => !r.posted), fresh.map(r => r.text).join(" | "));
  await W.deleteClock(k.id);

  const e0 = foundry.utils.deepClone(N.endingState());
  await N.addEndingEntry(12, "test");
  const ec = N.endingContext();
  ok("21", "Ending +12: Scarred", ec.endingTier === "Scarred", `${ec.endingTier} (${ec.endingScore.total})`);
  await N.setEndingOverride("Stand");
  ok("21", "Override Stand", N.endingContext().endingTier === "Stand" && N.endingContext().endingOverridden, N.endingContext().endingTier);
  await ST.save("ending", e0);

  const b = W.clocks().find(x => x.bountyFor === "steamwheedle-cartel");
  if ( b ) {
    const r0 = N.rumors().length;
    await W.changeClock(b.id, { set: b.size - 1 });
    await W.changeClock(b.id, { delta: 1 });
    const after = W.getClock(b.id);
    ok("21", "Bounty filled: wanted poster, clock back to 0, hunters sent 1×", after.value === 0 && after.huntersSent === 1 && N.rumors().length > r0,
      `value ${after.value}, sent ${after.huntersSent}, rumor "${N.rumors().at(-1)?.text?.slice(0, 80)}"`);
  } else ok("21", "Bounty clock exists", false);
});

return out;

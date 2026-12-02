// Campaign Ledger full test run, part 3 (GM macro): your own factions (section 14), the same steps the faction editor takes.
const P = "/modules/campaign-ledger/scripts/";
const R = await import(P + "renown.mjs");
const L = await import(P + "logic.mjs");
const ST = await import(P + "store.mjs");
const api = game.modules.get("campaign-ledger").api;
const out = [];
const ok = (s, c, pass, d = "") => out.push({ s, c, ok: !!pass, d: String(d).slice(0, 300) });
const A = game.actors.getName("Ledger A");
const sec = scope?.section;
try {
  const ranks = ST.registry.ranks;
  const mk = async data => { const list = ST.load("customFactions"); list.push(data); await ST.save("customFactions", list); await ST.loadFactions(); await ST.setFactionState(data.id, { met: true }); };
  const perks = L.parsePerkLines("Friendly | Safe Camp | Rest at any Warden camp.\nHonored | Purging Flame | Burn a blighted plant safely. | uses 2 dawn", ranks);
  const disc = [["friendly", 5], ["honored", 10], ["revered", 15], ["exalted", 20]].map(([rank, percent]) => ({ rank, percent }));
  await mk({ id: "c-testwardens", name: "Blight Wardens", kind: "standalone", parent: "", description: "", perks, discounts: disc });
  ok("14", "Blight Wardens loads with 2 perks", ST.faction("c-testwardens")?.perks.length === 2, ST.faction("c-testwardens")?.perks.map(p => `${p.name} (${p.rank})`).join(", "));
  await api.award({ factionId: "c-testwardens", amount: 10, actorIds: [A.id], reason: "Wardens" });
  await R.resolveAll(true);
  const key = "c-testwardens__" + ST.faction("c-testwardens").perks.find(p => p.name === "Purging Flame").id;
  ok("14", "A holds Purging Flame", ST.perkStates(A)[key]?.held, Object.keys(ST.perkStates(A)).filter(k => k.startsWith("c-test")).join(", "));
  await R.usePerk(A, key, 1);
  ok("14", "Use Purging Flame: 1 spent", ST.perkStates(A)[key]?.spent === 1);
  await api.dawn();
  ok("14", "Dawn: the use comes back", (ST.perkStates(A)[key]?.spent ?? 0) === 0, JSON.stringify(ST.perkStates(A)[key]));

  await mk({ id: "c-testparent", name: "Test League", kind: "parent", parent: "", description: "", perks: [] });
  await mk({ id: "c-testsub", name: "Test Lodge", kind: "sub", parent: "c-testparent", description: "", perks: [] });
  await api.award({ factionId: "c-testsub", amount: 10, actorIds: [A.id], reason: "sub" });
  ok("14", "Subfaction at 10: the parent shows Honored", api.rank(A, "c-testparent")?.label === "Honored", api.rank(A, "c-testparent")?.label);

  // Delete, as the editor's delete button does.
  for ( const fid of ["c-testwardens", "c-testsub", "c-testparent"] ) {
    for ( const [k, st] of Object.entries(ST.perkStates(A)) ) if ( st?.held && k.startsWith(`${fid}__`) ) await R.revokePerk(A, k);
    await ST.save("queue", ST.load("queue").filter(q => !q.perkKey.startsWith(`${fid}__`)));
    await ST.save("customFactions", ST.load("customFactions").filter(c => c.id !== fid));
  }
  await ST.loadFactions();
  ok("14", "Deleted: gone from the list, perks off A", !ST.faction("c-testwardens") && !Object.entries(ST.perkStates(A)).some(([k, v]) => k.startsWith("c-test") && v?.held),
    api.factions().filter(f => f.id.startsWith("c-test")).map(f => f.id).join(", "));
} catch(err) { ok("14", "crash", false, `${err.message} | ${err.stack?.split("\n")[1] ?? ""}`); }
return out;

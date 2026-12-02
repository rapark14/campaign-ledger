// Run with:  node tests/logic.test.mjs   (from the module folder; needs Node 18+). Not loaded by Foundry.
import assert from "node:assert/strict";
import * as L from "../scripts/logic.mjs";

const ranks = L.normalizeRanks([{ key: "friendly", label: "Friendly", min: 3 }, { key: "honored", label: "Honored", min: 10 },
  { key: "revered", label: "Revered", min: 25 }, { key: "exalted", label: "Exalted", min: 50 }]);
const neg = L.parseNegativeRanks("Unfriendly:-3:0, Hostile:-10:10, Hated:-25:25");
let n = 0;
const t = (name, fn) => { fn(); n++; console.log(`ok - ${name}`); };

t("rank index and labels", () => {
  assert.deepEqual([0, 2, 3, 9, 10, 24, 25, 49, 50, 99].map(s => L.rankIndex(s, ranks, neg)), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  assert.deepEqual([-1, -2, -3, -9, -10, -25, -80].map(s => L.rankIndex(s, ranks, neg)), [0, 0, -1, -1, -2, -3, -3]);
  assert.equal(L.rankLabel(2, ranks, neg), "Honored");
  assert.equal(L.rankLabel(-2, ranks, neg), "Hostile");
  assert.equal(L.rankLabel(0, ranks, neg, "Neutral"), "Neutral");
  assert.equal(L.rankIndex(-5, ranks, []), 0);
});

t("progress hints never expose numbers", () => {
  assert.equal(L.progressHint(0, ranks, neg), "start");
  assert.equal(L.progressHint(2, ranks, neg), "close");
  assert.equal(L.progressHint(3, ranks, neg), "start");
  assert.equal(L.progressHint(6, ranks, neg), "half");
  assert.equal(L.progressHint(9, ranks, neg), "close");
  assert.equal(L.progressHint(50, ranks, neg), "max");
  assert.equal(L.progressHint(-4, ranks, neg), "low");
});

const horde = { perks: [
  { id: "honored", rank: "honored", prereq: { anySub: 10 } }, { id: "revered", rank: "revered", prereq: { anySub: 25 } },
  { id: "ambassador", rank: "exalted", prereq: { allSubs: 50, subs: ["a", "b"] } }] };

t("parent rank comes from the best subfaction, Exalted gated by the Ambassador rule", () => {
  assert.equal(L.derivedRankIndex(horde, { a: 0, b: 0, c: 0 }, ranks, neg), 0);
  assert.equal(L.derivedRankIndex(horde, { a: 12, b: 0, c: 3 }, ranks, neg), 2);
  assert.equal(L.derivedRankIndex(horde, { a: 60, b: 30, c: 0 }, ranks, neg), 3);
  assert.equal(L.derivedRankIndex(horde, { a: 60, b: 50, c: 0 }, ranks, neg), 4);
  assert.equal(L.derivedRankIndex(horde, {}, ranks, neg), 0);
  assert.deepEqual(L.eligiblePerkIds(horde, { subScores: { a: 26, b: 0 }, ranks }), ["honored", "revered"]);
  assert.deepEqual(L.eligiblePerkIds(horde, { subScores: { a: 50, b: 50 }, ranks }), ["honored", "revered", "ambassador"]);
});

t("perk eligibility by score", () => {
  const f = { perks: [{ id: "friendly", rank: "friendly" }, { id: "honored", rank: "honored" }, { id: "x", rank: "nope" }] };
  assert.deepEqual(L.eligiblePerkIds(f, { score: 2, ranks }), []);
  assert.deepEqual(L.eligiblePerkIds(f, { score: 10, ranks }), ["friendly", "honored"]);
});

t("starting-faction bonus: first time only, per threshold", () => {
  const table = { friendly: 1, honored: 2, revered: 3, exalted: 5 };
  assert.deepEqual(L.crossRenown({ before: 0, after: 3, ranks, table }), { thresholds: [3], bonus: 1 });
  assert.deepEqual(L.crossRenown({ before: 2, after: 26, ranks, table }), { thresholds: [3, 10, 25], bonus: 6 });
  assert.deepEqual(L.crossRenown({ before: 2, after: 12, reached: [3], ranks, table }), { thresholds: [10], bonus: 2 });
  assert.deepEqual(L.crossRenown({ before: 12, after: 5, ranks, table }), { thresholds: [], bonus: 0 });
  assert.deepEqual(L.crossRenown({ before: 0, after: 60, ranks, table: null }), { thresholds: [], bonus: 0 });
});

t("party score methods", () => {
  assert.equal(L.partyScore([3, 10, 12, 4], "average"), 7);
  assert.equal(L.partyScore([3, 10, 12, 4], "lowest"), 3);
  assert.equal(L.partyScore([3, 10, 12, 4], "highest"), 12);
  assert.equal(L.partyScore([], "average"), 0);
  assert.equal(L.partyScore([9, 10], "average"), 9);
});

t("perk reconciliation", () => {
  const S = (...a) => new Set(a);
  let r = L.reconcilePerks({ eligible: S("a", "b"), held: S("a"), pendingGrant: S(), pendingRevoke: S() });
  assert.deepEqual(r.grant, ["b"]); assert.deepEqual(r.revoke, []);
  r = L.reconcilePerks({ eligible: S(), held: S("a"), pendingGrant: S("b"), pendingRevoke: S() });
  assert.deepEqual(r.revoke, ["a"]); assert.deepEqual(r.dropGrant, ["b"]);
  r = L.reconcilePerks({ eligible: S("a"), held: S("a"), pendingGrant: S(), pendingRevoke: S("a") });
  assert.deepEqual(r.dropRevoke, ["a"]); assert.deepEqual(r.grant, []);
  r = L.reconcilePerks({ eligible: S("a"), held: S(), pendingGrant: S(), pendingRevoke: S(), overrides: { a: "declined" } });
  assert.deepEqual(r.grant, []);
  r = L.reconcilePerks({ eligible: S(), held: S("a"), pendingGrant: S(), pendingRevoke: S(), overrides: { a: "kept", z: "declined" } });
  assert.deepEqual(r.revoke, []); assert.deepEqual(r.clearOverride, ["z"]);
});

const discounts = [{ rank: "honored", percent: 10, maxRarity: "uncommon" }, { rank: "revered", percent: 15, maxRarity: "rare" },
  { rank: "exalted", percent: 25, maxRarity: "veryRare" }];

t("discounts follow rank and the book's rarity limits", () => {
  const d = (rankIdx, rarity, enforceRarity = true) => L.discountPercent({ rankIdx, discounts, ranks, rarity, enforceRarity });
  assert.equal(d(1, ""), 0);
  assert.equal(d(2, ""), 10);
  assert.equal(d(2, "uncommon"), 10);
  assert.equal(d(2, "rare"), 0);
  assert.equal(d(3, "rare"), 15);
  assert.equal(d(3, "veryRare"), 0);
  assert.equal(d(4, "veryRare"), 25);
  assert.equal(d(4, "legendary"), 0);
  assert.equal(d(4, "legendary", false), 25);
  assert.equal(d(-2, ""), 0);
  assert.equal(L.markupPercent(-2, neg), 10);
  assert.equal(L.markupPercent(-9, neg), 25);
  assert.equal(L.markupPercent(1, neg), 0);
});

t("final price: override wins, then rank adjusts", () => {
  assert.equal(L.finalPriceCp({ baseCp: 5000 }), 5000);
  assert.equal(L.finalPriceCp({ baseCp: 5000, multiplier: 1.2 }), 6000);
  assert.equal(L.finalPriceCp({ baseCp: 5000, multiplier: 1.2, discountPct: 10 }), 5400);
  assert.equal(L.finalPriceCp({ baseCp: 5000, multiplier: 3, overrideCp: 200000, discountPct: 15 }), 170000);
  assert.equal(L.finalPriceCp({ baseCp: 5000, overrideCp: 200000, discountPct: 15, noDiscount: true }), 200000);
  assert.equal(L.finalPriceCp({ baseCp: 5000, overrideCp: 0, discountPct: 15 }), 0);
  assert.equal(L.finalPriceCp({ baseCp: 1000, markupPct: 25 }), 1250);
  assert.equal(L.sellPriceCp(1050, 0.5), 525);
});

t("coins: exact payment, change-making, refusal", () => {
  assert.deepEqual(L.payCoins({ gp: 10 }, 250).wallet, { pp: 0, gp: 7, ep: 0, sp: 5, cp: 0 });
  assert.deepEqual(L.payCoins({ gp: 1, sp: 3 }, 50).wallet, { pp: 0, gp: 0, ep: 0, sp: 8, cp: 0 });
  assert.deepEqual(L.payCoins({ pp: 1 }, 1).wallet, { pp: 0, gp: 9, ep: 0, sp: 9, cp: 9 });
  assert.deepEqual(L.payCoins({ pp: 2, gp: 3, ep: 1, sp: 4, cp: 7 }, 2397).wallet, { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 });
  assert.equal(L.payCoins({ gp: 1 }, 101).ok, false);
  assert.deepEqual(L.payCoins({ gp: 1 }, 101).wallet, { pp: 0, gp: 1, ep: 0, sp: 0, cp: 0 });
  assert.deepEqual(L.payCoins({ ep: 3 }, 70).wallet, { pp: 0, gp: 0, ep: 1, sp: 3, cp: 0 });
  for ( let i = 0; i < 2000; i++ ) {
    const w = { pp: i % 3, gp: (i * 7) % 11, ep: (i * 5) % 4, sp: (i * 3) % 13, cp: (i * 11) % 17 };
    const total = L.walletCp(w);
    const cost = (i * 37) % (total + 40);
    const r = L.payCoins(w, cost);
    assert.equal(r.ok, cost <= total);
    assert.equal(L.walletCp(r.wallet), r.ok ? total - cost : total);
    assert.ok(Object.values(r.wallet).every(v => Number.isInteger(v) && v >= 0));
  }
  assert.deepEqual(L.addCoins({ gp: 1 }, 1234), { pp: 0, gp: 13, ep: 0, sp: 3, cp: 4 });
  assert.equal(L.formatCp(123456), "1,234 gp 5 sp 6 cp");
  assert.equal(L.formatCp(0), "0 gp");
});

t("clocks and roll bands", () => {
  assert.equal(L.clampClock(9, 6), 6);
  assert.equal(L.clampClock(-2, 6), 0);
  const bands = L.parseBands("1-2:-1, 3-5:0, 6:+1");
  assert.deepEqual([1, 2, 3, 5, 6].map(x => L.rollDelta(x, bands)), [-1, -1, 0, 0, 1]);
  assert.equal(L.rollDelta(4, []), 4);
  assert.deepEqual(L.parseBands("nonsense"), []);
});

t("dawn and day counting", () => {
  const day = 86400;
  assert.equal(L.secondsToNextDawn(0, 6 * 3600, day), 6 * 3600);
  assert.equal(L.secondsToNextDawn(6 * 3600, 6 * 3600, day), day);
  assert.equal(L.secondsToNextDawn(20 * 3600, 6 * 3600, day), 10 * 3600);
  assert.equal(L.dayNumber(0, 0, day), 1);
  assert.equal(L.dayNumber(day * 3 + 5, 0, day), 4);
  assert.equal(L.resetsAtDawn({ uses: { recovery: "longRest" } }, true), true);
  assert.equal(L.resetsAtDawn({ uses: { recovery: "longRest" } }, false), false);
  assert.equal(L.resetsAtDawn({ uses: { recovery: "dawn" } }, false), true);
  assert.equal(L.resetsAtDawn({ uses: { recovery: "request" } }, true), false);
  assert.equal(L.usesMax({ uses: { max: "score" } }, 7), 7);
});

t("faction editor perk lines round-trip", () => {
  const perks = L.parsePerkLines("Friendly | Safe Passage | Escort through the pass.\nhonored | Scout's Eye | Reroll. | uses 2 dawn\nRevered | Favor | Ask a favor. | request\nBogus | X | Y", ranks);
  assert.equal(perks.length, 3);
  assert.deepEqual(perks[1].uses, { max: 2, recovery: "dawn" });
  assert.equal(perks[1].kind, "uses");
  assert.equal(perks[2].request, true);
  assert.deepEqual(L.parsePerkLines(L.formatPerkLines(perks, ranks), ranks), perks);
});

t("rival loss: half or all of a gain, rounded down; never on a loss", () => {
  assert.equal(L.rivalLossAmount(7, "half"), 3);
  assert.equal(L.rivalLossAmount(1, "half"), 0);
  assert.equal(L.rivalLossAmount(7, "full"), 7);
  assert.equal(L.rivalLossAmount(7, "none"), 0);
  assert.equal(L.rivalLossAmount(-5, "full"), 0);
});

t("opposed sides: the stronger side sets how the other side sees you", () => {
  // three negative ranks: Unfriendly -1, Hostile -2, Hated -3
  assert.equal(L.mirrorRank(0, 0, 1, 3), -1, "Friendly with the Horde: Unfriendly with the Alliance");
  assert.equal(L.mirrorRank(0, 0, 2, 3), -2, "Honored: Hostile");
  assert.equal(L.mirrorRank(0, 0, 3, 3), -3, "Revered: Hated");
  assert.equal(L.mirrorRank(0, 0, 4, 3), -3, "Exalted is capped at the last negative rank");
  assert.equal(L.mirrorRank(-3, 0, 1, 3), -3, "a worse own rank wins");
  assert.equal(L.mirrorRank(2, 2, 2, 3), 2, "equal with both sides: nothing mirrored");
  assert.equal(L.mirrorRank(1, 0, 0, 3), 1, "no standing with the other side: nothing mirrored");
  assert.equal(L.mirrorRank(0, 0, 2, 0), 0, "no negative ranks configured: nothing mirrored");
  assert.equal(L.mirrorRank(1, 0, 2, 1), -1, "only one negative rank: capped there");
});

t("charter territory: +1 only for active roster characters with the charter's faction", () => {
  assert.equal(L.charterBonusFor({ isCharterFaction: true, onRoster: true, active: true }), 1);
  assert.equal(L.charterBonusFor({ isCharterFaction: false, onRoster: true, active: true }), 0);
  assert.equal(L.charterBonusFor({ isCharterFaction: true, onRoster: false, active: true }), 0);
  assert.equal(L.charterBonusFor({ isCharterFaction: true, onRoster: true, active: false }), 0);
  // the bonus counts toward rank without touching the stored score
  assert.equal(L.rankIndex(2 + L.charterBonusFor({ isCharterFaction: true, onRoster: true, active: true }), ranks, neg), 1);
});

t("training costs: per-day payments stop when the purse runs out; lump refunds by unused days", () => {
  // 2 gp, 0.5 gp a day, ten days asked for: four are paid for
  let wallet = { pp: 0, gp: 2, ep: 0, sp: 0, cp: 0 };
  let paidDays = 0;
  for ( let d = 0; d < 10; d++ ) {
    const p = L.payCoins(wallet, 50);
    if ( !p.ok ) break;
    wallet = p.wallet;
    paidDays++;
  }
  assert.equal(paidDays, 4);
  assert.equal(L.walletCp(wallet), 0);
  assert.equal(L.lumpRefund(300, 30, 10), 200, "stopped at 10/30: two thirds back");
  assert.equal(L.lumpRefund(300, 30, 30), 0);
  assert.equal(L.lumpRefund(100, 30, 1), 96, "rounded down");
  assert.equal(L.lumpRefund(0, 30, 5), 0);
  assert.equal(L.lumpRefund(300, 0, 0), 0);
});

t("vendor restock at dawn follows rarity", () => {
  const rules = L.parseRestock(L.RESTOCK_DEFAULT);
  assert.deepEqual(rules.common, { every: 1, amount: "all" });
  const sword = { qty: 1, full: 4, rarity: "", restockedAt: 0 };
  assert.deepEqual(L.restockLine(sword, 1, rules), { line: { ...sword, qty: 4, restockedAt: 1 }, added: 3 }, "mundane counts as common: refilled");
  const ring = { qty: 0, full: 2, rarity: "rare", restockedAt: 3 };
  assert.equal(L.restockLine(ring, 9, rules).added, 0, "six dawns is not enough for a rare item");
  assert.deepEqual(L.restockLine(ring, 10, rules).line, { ...ring, qty: 1, restockedAt: 10 });
  assert.equal(L.restockLine({ qty: 0, full: 1, rarity: "legendary" }, 99, rules).added, 0, "legendary never restocks");
  assert.equal(L.restockLine({ qty: null, full: 3 }, 5, rules).added, 0, "unlimited stock is left alone");
  assert.equal(L.restockLine({ qty: 2, full: null }, 5, rules).added, 0, "no full level, no restock");
  assert.equal(L.restockLine({ qty: 3, full: 3, restockedAt: 0 }, 5, rules).line.restockedAt, 5, "a full line restarts its timer");
  assert.deepEqual(L.parseRestock("nonsense"), rules);
});

t("dawn rolls, news, picks and bounty hunters", () => {
  assert.equal(L.rollDue({ rollEvery: 7, lastRolled: 0 }, 6), false);
  assert.equal(L.rollDue({ rollEvery: 7, lastRolled: 0 }, 7), true);
  assert.equal(L.rollDue({ rollEvery: 0 }, 99), false);
  assert.match(L.frontNews(-1), /lost ground/);
  assert.match(L.frontNews(0), /holding/);
  assert.equal(L.weightedPick([{ id: "a", weight: 1 }, { id: "b", weight: 3 }], () => 0.3).id, "b");
  assert.equal(L.weightedPick([{ id: "a", weight: 1 }, { id: "b", weight: 3 }], () => 0.1).id, "a");
  assert.equal(L.weightedPick([], () => 0), null);
  assert.deepEqual([1, 2, 3, 9].map(L.hunterDifficulty), ["Medium", "Hard", "Deadly", "Deadly"]);
});

t("the ending: score and tiers", () => {
  const tiers = L.parseTiers(L.ENDING_TIERS_DEFAULT);
  assert.deepEqual(tiers.map(x => x.name), ["Stand", "Scarred", "Fallen", "Consumed"]);
  assert.equal(L.endingTier(10, tiers).name, "Stand");
  assert.equal(L.endingTier(11, tiers).name, "Scarred");
  assert.equal(L.endingTier(400, tiers).name, "Consumed");
  const sc = L.endingScore({ blight: [1, 3, 0], clocks: [{ value: 4, weight: 0.5 }], entries: [{ delta: 5 }, { delta: -2 }] });
  assert.deepEqual(sc, { blight: 4, clocks: 2, entries: 3, total: 9 });
  assert.equal(L.parseTiers("x").length, 4, "unreadable tiers fall back to the default");
});

t("the charter: turns, missed payments, arrears and upkeep", () => {
  const facilities = [{ state: "ready", upkeepGp: 5 }, { state: "building", upkeepGp: 10 }, { state: "damaged", upkeepGp: 2 }];
  assert.equal(L.upkeepCp(facilities), 700);
  let c = { granted: true, turnDays: 7, taxGp: 10, turns: [], arrearsCp: 0 };
  let r = L.advanceCharter(c, 3, { upkeep: 0 });
  assert.equal(r.opened.n, 1);
  assert.equal(r.opened.dueDawn, 10);
  c = r.charter;
  r = L.advanceCharter(c, 9);
  assert.equal(r.closed.length, 0, "not due yet");
  r = L.advanceCharter(c, 10, { upkeep: 500, interestPct: 10 });
  assert.equal(r.closed[0].missed, true);
  assert.equal(r.charter.arrearsCp, 1100, "10 gp tax missed, plus 10% interest");
  assert.equal(r.opened.upkeepCp, 500);
  assert.equal(L.amountDue(r.charter), 1000 + 500 + 1100);
  c = r.charter;
  c.turns.find(x => x.open).paid = true;
  c.arrearsCp = 0;
  r = L.advanceCharter(c, 17);
  assert.equal(r.closed[0].missed, false);
  assert.equal(L.missStreak(r.charter.turns), 0);
  r = L.advanceCharter(r.charter, 31);
  assert.equal(r.closed.length, 2, "two turns passed unpaid");
  assert.equal(L.missStreak(r.charter.turns), 2);
  assert.equal(L.advanceCharter({ granted: false }, 5).opened, null);
});

t("the Charter House: lots, rooms, income, wages, projects and the money book", () => {
  assert.equal(L.lotAt(L.DEFAULT_LOTS, 10, 6)?.id, "hall");
  assert.equal(L.lotAt(L.DEFAULT_LOTS, 3, 2)?.id, "nw");
  assert.equal(L.lotAt(L.DEFAULT_LOTS, 0.5, 13), null, "the street side is no lot");
  const facilities = [{ id: "f1", state: "ready", upkeepGp: 2 }, { id: "f2", state: "damaged", upkeepGp: 5 }, { id: "f3", state: "building", upkeepGp: 10 }];
  const rooms = [{ id: "hall", state: "rundown", incomeGp: 4 }, { id: "a", facilityId: "f1", incomeGp: 3 }, { id: "b", facilityId: "f2", incomeGp: 4 }, { id: "c", facilityId: "f3", incomeGp: 9 }];
  assert.equal(L.roomState(rooms[0], facilities), "rundown");
  assert.equal(L.roomState(rooms[1], facilities), "ready");
  assert.equal(L.roomState({ facilityId: "gone" }, facilities), "planned");
  assert.equal(L.incomeCp(rooms, facilities), 300 + 200, "ready pays in full, damaged half, run-down and building nothing");
  assert.equal(L.wagesCp([{ wageGp: 1 }, { wageGp: 0.5 }]), 150);
  assert.equal(L.charterUpkeepCp({ facilities, people: [{ wageGp: 1 }] }), 700 + 100);
  assert.deepEqual(L.projectProgress({ days: 10, startDawn: 3 }, 7), { days: 4, total: 10, left: 6, pct: 40, done: false });
  assert.equal(L.projectProgress({ days: 10, startDawn: 3 }, 20).done, true);
  assert.equal(L.buildProgress({ size: "cramped", startDawn: 0, readyDawn: 20 }, 5).pct, 25);
  assert.equal(L.nextSize("cramped"), "roomy");
  assert.equal(L.nextSize("vast"), null);
  let c = L.bookEntry({ treasuryCp: 1000 }, { cp: 500, text: "Income" });
  c = L.bookEntry(c, { cp: -200, text: "Repairs" });
  assert.equal(c.treasuryCp, 1300);
  assert.deepEqual(c.book.map(b => b.balanceCp), [1500, 1300]);
});

t("charter expansion: land, joined lots, defences, tiers and income", () => {
  assert.deepEqual(L.ownedRect([]), { x: 0, y: 0, w: 26, h: 14 });
  assert.deepEqual(L.ownedRect(["east", "back"]), { x: 0, y: -7, w: 38, h: 21 });
  const v = L.viewRect(["east"]);
  assert.equal(v.x, -3, "a strip of the west plot for sale shows");
  assert.equal(v.y, -3, "and of the land behind");
  assert.equal(v.x + v.w, 38, "nothing to the east: it's owned");
  assert.equal(L.allLots(L.DEFAULT_LOTS, ["back"]).length, 9);
  const a = { x: 28, y: 1, w: 8, h: 5 }, b = { x: 28, y: 6, w: 8, h: 5 };
  assert.deepEqual(L.joinRects(a, b), { x: 28, y: 1, w: 8, h: 10 });
  assert.equal(L.joinRects(a, { x: 2, y: 1, w: 7, h: 5 }), null, "not side by side");
  const lots = L.allLots(L.DEFAULT_LOTS, []);
  const rooms = [{ id: "r", lotId: "nw" }, { id: "s", lotId: "sw" }];
  assert.deepEqual(L.extendable(rooms[0], lots, rooms).map(l => l.id), [], "its neighbour is taken");
  assert.deepEqual(L.extendable({ id: "x", lotId: "ne" }, lots, rooms).map(l => l.id), ["se"]);
  assert.equal(L.defence(["stoneWall", "gate", "well"], [{ type: "barracks", tier: 3 }]), 3);
  assert.equal(L.threatHeld("raid", 2, { defence: 2 }), true);
  assert.equal(L.threatHeld("raid", 3, { defence: 2 }), false);
  assert.equal(L.threatHeld("thieves", 2, { defence: 0, vault: 2 }), true);
  assert.equal(L.threatHeld("fire", 2, { fire: 2 }), true);
  assert.equal(L.threatHeld("blight", 1, { defence: 6 }), false, "walls don't stop the blight");
  assert.deepEqual(L.tierCost("cramped", 2), { costGp: 250, days: 10 });
  assert.deepEqual(L.tierCost("roomy", 3), { costGp: 1000, days: 45 });
  assert.equal(L.tierBonus(3), 2);
  const charter = { rooms: [{ id: "a", facilityId: "f", incomeGp: 1, type: "vault", tier: 2 }], facilities: [{ id: "f", state: "ready" }], grounds: ["garden", "well"] };
  assert.equal(L.charterIncomeCp(charter), 100 + 200);
  assert.deepEqual(L.charterDefences(charter), { defence: 0, fire: 2, vault: 2, guards: 0, thieves: 2, vaultReady: true });
});

t("roll tables: rumors and charter events from table results", () => {
  const results = [
    { name: "The mine isn't empty.", weight: 2, flags: { "campaign-ledger": { rumor: { truth: "true", source: "a drunk" } } } },
    { name: "", description: "<p>Raiders <em>eat</em> their dead.</p>", weight: 1, flags: { "campaign-ledger": { rumor: { truth: "nonsense" } } } },
    { name: "Already here.", weight: 1 },
    { name: "  ", weight: 1 }
  ];
  const r = L.rumorsFromResults(results, ["already here."]);
  assert.equal(r.length, 2);
  assert.deepEqual(r[0], { text: "The mine isn't empty.", source: "a drunk", truth: "true", weight: 2 });
  assert.equal(r[1].text, "Raiders eat their dead.");
  assert.equal(r[1].truth, "", "unknown truth values become Unsure");
  const lines = L.eventLinesFromResults([{ name: "Quiet.", weight: 4 }, { name: "Purple mold.", weight: 1, flags: { "campaign-ledger": { event: { minBlight: 4 } } } }, { name: "" }]);
  assert.equal(lines, "4 | 0 | Quiet.\n1 | 4 | Purple mold.");
});

t("hirelings and thieves: loyalty, staff, guards, wages, theft", () => {
  assert.equal(L.loyalty({}), 3, "new hirelings are steady");
  assert.equal(L.loyalty({ loyalty: 0 }), 0);
  assert.equal(L.loyalty({ loyalty: "9" }), 5);
  assert.equal(L.job({}), "staff");
  const forge = { id: "r1", type: "forge", tier: 2 };
  assert.equal(L.stationBonus(forge, []), 1);
  assert.equal(L.stationBonus(forge, [{ roomId: "r1" }]), 2, "staffed forge adds +1");
  assert.equal(L.stationBonus(forge, [{ roomId: "r1", loyalty: 1 }]), 1, "bitter staff don't work");
  assert.equal(L.stationBonus(forge, [{ roomId: "r1", job: "guard" }]), 1, "a guard isn't staff");
  assert.equal(L.stationBonus({ id: "r2", type: "parlor", tier: 3 }, [{ roomId: "r2" }]), 2, "staff only help crafting rooms");
  assert.equal(L.guardBonus([{ job: "guard" }, { job: "guard" }, { job: "guard" }]), 2, "guards cap at +2");
  assert.equal(L.guardBonus([{ job: "guard", loyalty: 1 }]), 0);
  const r = L.loyaltyAfterTurns([{ name: "A", loyalty: 1 }, { name: "B" }, { name: "C", loyalty: 5 }], [{ missed: true }]);
  assert.deepEqual(r.left, ["A"]);
  assert.deepEqual(r.people.map(p => p.loyalty), [2, 4]);
  assert.equal(L.loyaltyAfterTurns([{ name: "B" }], [{ paid: true }, { paid: true }, { paid: true }]).people[0].loyalty, 5, "capped at 5");
  const c = { rooms: [{ id: "b", facilityId: "f", type: "barracks", tier: 2 }], facilities: [{ id: "f", state: "ready", upkeepGp: 2 }], people: [{ wageGp: 4 }] };
  assert.equal(L.wageRate(c), 0.75);
  assert.equal(L.wagesCp(c.people, L.wageRate(c)), 300);
  assert.equal(L.theftCp(1000, { roll: 3 }), 300);
  assert.equal(L.theftCp(1000, { roll: 3, vault: true }), 0, "the vault holds");
  assert.equal(L.theftCp(1000, { roll: 3, vault: true, insider: true }), 600, "an insider opens it and doubles the take");
  assert.equal(L.theftCp(1000, { roll: 4, insider: true }), 800);
  const d = L.charterDefences({ rooms: [{ id: "v", facilityId: "g", type: "vault", tier: 2 }], facilities: [{ id: "g", state: "ready" }], grounds: ["gate"], people: [{ roomId: "v" }, { job: "guard" }] });
  assert.equal(d.vault, 3); assert.equal(d.guards, 1); assert.equal(d.thieves, 4);
  assert.equal(L.threatHeld("thieves", 4, d), true); assert.equal(L.threatHeld("thieves", 5, d), false);
  assert.equal(L.threatHeld("raid", 2, d), false, "guards and vault don't stop raiders");
});

t("full threats: targets, raid loot, fire burning stores", () => {
  const rooms = [{ id: "h", type: "hall", state: "rundown" }, { id: "a", facilityId: "fa", type: "larder" }, { id: "b", facilityId: "fb", type: "forge" }, { id: "c", facilityId: "fc", type: "vault" }];
  const facilities = [{ id: "fa", state: "ready" }, { id: "fb", state: "damaged" }, { id: "fc", state: "ready" }];
  assert.deepEqual(L.damageable(rooms, facilities).map(r => r.id), ["a", "c"], "only ready rooms");
  assert.equal(L.strikeTarget(rooms, facilities, "c").id, "c", "its own room first");
  assert.equal(L.strikeTarget(rooms, facilities, "b", () => 0).id, "a", "a damaged room falls back to a random ready one");
  assert.equal(L.strikeTarget(rooms, facilities, null, () => 0, ["a"]).id, "c", "exclude");
  assert.equal(L.strikeTarget([], []), null);
  assert.equal(L.raidLootCp(1000, { roll: 4 }), 200);
  assert.equal(L.raidLootCp(1000, { roll: 1 }), 50);
  assert.equal(L.raidLootCp(1000, { roll: 4, vault: true }), 0);
  const lots = [{ id: 1 }, { id: 2 }, { id: 3 }];
  const b = L.burnLots(lots, () => 0.5);
  assert.equal(b.burned.length, 2); assert.equal(b.kept.length, 1);
  assert.deepEqual(L.burnLots([]), { kept: [], burned: [] });
  assert.equal(L.storeOf({ type: "larder" }), "larder"); assert.equal(L.storeOf({ type: "storeroom" }), "vault"); assert.equal(L.storeOf({ type: "forge" }), null);
  for ( const k of ["raid", "thieves", "fire", "collapse", "blight", "other"] ) assert.ok(L.THREAT_FULL[k]);
});

t("herb garden: beds by tier, growth, spoiling, harvest", () => {
  assert.equal(L.gardenOf({}).beds.length, 2);
  assert.equal(L.gardenOf({ tier: 3 }).beds.length, 6);
  assert.equal(L.gardenOf({ tier: 1, beds: [{ state: "ripe" }, {}, { state: "growing" }] }).beds.length, 2, "extra beds trimmed");
  assert.ok(L.gardenGrows(1, "common")); assert.ok(!L.gardenGrows(1, "uncommon")); assert.ok(L.gardenGrows(2, "uncommon"));
  assert.ok(!L.gardenGrows(3, "veryRare")); assert.ok(L.gardenGrows(3, "rare"));
  const g = { tier: 2, beds: [{ state: "growing", plantedDawn: 10, days: 3 }, { state: "growing", plantedDawn: 12, days: 5 }, { state: "empty" }, { state: "ripe" }] };
  assert.deepEqual(L.bedProgress(g.beds[0], 11), { days: 1, total: 3, pct: 33, left: 2 });
  let r = L.gardenDawn(g, 13, { roll: () => 10 });
  assert.deepEqual(r.ripe, [0]); assert.deepEqual(r.spoiled, []); assert.equal(r.garden.beds[0].state, "ripe");
  assert.equal(g.beds[0].state, "growing", "input untouched");
  r = L.gardenDawn(g, 12, { roll: () => 1 });
  assert.deepEqual(r.spoiled, [0, 1]);
  r = L.gardenDawn(g, 12, { roll: () => 3, threatLevel: 2 });
  assert.deepEqual(r.spoiled, [0, 1], "the threat makes spoiling likelier (1 + level)");
  const seq = [1, 15, 1, 15]; let i = 0;
  r = L.gardenDawn(g, 12, { roll: () => seq[i++], gardener: true });
  assert.deepEqual(r.spoiled, [], "a gardener rerolls once");
  assert.deepEqual(L.harvestOutcome(10, "common"), { result: "success", herbs: 3 });
  assert.deepEqual(L.harvestOutcome(6, "common"), { result: "near", herbs: 2 });
  assert.deepEqual(L.harvestOutcome(4, "common"), { result: "fail", herbs: 0 });
  assert.deepEqual(L.harvestOutcome(12, "uncommon"), { result: "near", herbs: 1 });
  assert.deepEqual(L.harvestOutcome(16, "rare"), { result: "success", herbs: 2 });
});

t("plan look defaults", () => {
  assert.deepEqual(L.planLook(), { style: "timber", emblem: "fa-crown", bg: "", street: "" });
  assert.equal(L.planLook({ style: "gothic", emblem: "crest" }).emblem, "crest");
  assert.equal(L.planLook({ style: "nope", emblem: "fa-nope" }).style, "timber");
  assert.equal(Object.keys(L.EMBLEMS).length, 16);
});

console.log(`\n${n} groups passed`);

/**
 * Vendors, price lists and GM-run transactions.
 * Stock lines cache the item's name, image, price and rarity, so players can read a price list for
 * items in compendiums they can't open.
 */
import * as L from "./logic.mjs";
import {
  MODULE_ID, S, load, save, saveTrimmed, esc, faction, ranksOf, discountsOf, factionName, isMet, partyRankIndex, labelFor, negRanks
} from "./store.mjs";
import { today } from "./time.mjs";
import { say } from "./renown.mjs";

/** Copper value of each coin, from the system's currency table. */
export function coinValues() {
  const out = { ...L.COIN_CP };
  const cfg = globalThis.CONFIG?.DND5E?.currencies ?? {};
  for ( const k of Object.keys(out) ) {
    const conv = Number(cfg[k]?.conversion);
    if ( conv > 0 ) out[k] = Math.round(100 / conv);
  }
  return out;
}

export function itemBaseCp(item) {
  const price = item?.system?.price;
  if ( !price ) return 0;
  return Math.max(0, Math.round((Number(price.value) || 0) * (coinValues()[price.denomination] ?? 100)));
}

function isPhysical(item) {
  return !!item?.system && ("quantity" in item.system) && ("price" in item.system);
}

export function vendors() {
  return S("vendors") ?? [];
}

export function getVendor(id) {
  return vendors().find(v => v.id === id) ?? null;
}

function cleanVendor(v) {
  return {
    id: v.id ?? foundry.utils.randomID(), name: String(v.name ?? "New vendor").trim() || "New vendor", hub: String(v.hub ?? ""),
    factionId: v.factionId ?? "", open: v.open ?? false, gmOnly: v.gmOnly ?? false,
    sellRate: Math.min(1, Math.max(0, Number(v.sellRate ?? 0.5) || 0)), multiplier: Number(v.multiplier) > 0 ? Number(v.multiplier) : 1,
    showLocked: v.showLocked ?? true, restock: v.restock ?? true, stock: Array.isArray(v.stock) ? v.stock : [],
    // Made from a preset (vendor-presets.mjs): { kind, quality, size, personality }, for reference only.
    preset: v.preset ?? null
  };
}

export async function saveVendor(data) {
  const list = load("vendors");
  const i = list.findIndex(v => v.id === data.id);
  const v = cleanVendor(i >= 0 ? { ...list[i], ...data } : data);
  if ( i >= 0 ) list[i] = v;
  else list.push(v);
  await save("vendors", list);
  return v;
}

export async function deleteVendor(id) {
  await save("vendors", load("vendors").filter(v => v.id !== id));
}

function stockFromItem(item, uuid) {
  return { id: foundry.utils.randomID(), uuid, name: item.name, img: item.img, baseCp: itemBaseCp(item), rarity: item.system?.rarity ?? "",
    overrideGp: null, qty: null, minRank: 0, noDiscount: false };
}

/** Add an item to a vendor's stock by UUID (world item or any compendium). */
export async function addStock(vendorId, uuid) {
  const item = await fromUuid(uuid);
  if ( !item || item.documentName !== "Item" ) { ui.notifications.warn("Drop an item here."); return; }
  if ( !isPhysical(item) ) { ui.notifications.warn(`${item.name} isn't something a vendor can sell (no price or quantity).`); return; }
  const list = load("vendors");
  const v = list.find(x => x.id === vendorId);
  if ( !v ) return;
  if ( v.stock.some(s => s.uuid === uuid) ) { ui.notifications.info(`${item.name} is already in stock.`); return; }
  v.stock.push(stockFromItem(item, uuid));
  await save("vendors", list);
}

export async function updateStock(vendorId, stockId, patch) {
  const list = load("vendors");
  const line = list.find(x => x.id === vendorId)?.stock.find(s => s.id === stockId);
  if ( !line ) return;
  // Setting a count for the first time also sets the level the line restocks to.
  const emptyFull = line.full === null || line.full === undefined || line.full === "";
  if ( "qty" in patch && Number(patch.qty) > 0 && emptyFull && !("full" in patch) ) patch.full = patch.qty;
  // The restock timer starts from today, not from the first dawn of the campaign.
  if ( ("qty" in patch || "full" in patch) && (line.restockedAt === undefined || line.restockedAt === null) ) patch.restockedAt = Number(S("dawnCount")) || 0;
  Object.assign(line, patch);
  await save("vendors", list);
}

/**
 * Restock every vendor at a dawn. Each counted line with a "full" level refills by its rarity's rule
 * (setting: every so many dawns, by so many units). Returns [{ vendor, lines: ["+2 Longsword"] }].
 */
export async function restockAll(dawn) {
  if ( !game.user.isGM ) return [];
  const rules = L.parseRestock(S("restockRules"));
  const list = load("vendors");
  const report = [];
  let changed = false;
  for ( const v of list ) {
    if ( v.restock === false ) continue;
    const lines = [];
    v.stock = (v.stock ?? []).map(line => {
      const r = L.restockLine(line, dawn, rules);
      if ( r.added ) lines.push(`+${r.added} ${line.name}`);
      if ( r.added || r.line.restockedAt !== line.restockedAt ) changed = true;
      return r.line;
    });
    if ( lines.length ) report.push({ vendor: v.name, lines });
  }
  if ( changed ) await save("vendors", list);
  return report;
}

export async function removeStock(vendorId, stockId) {
  const list = load("vendors");
  const v = list.find(x => x.id === vendorId);
  if ( !v ) return;
  v.stock = v.stock.filter(s => s.id !== stockId);
  await save("vendors", list);
}

/** Re-read names, images, prices and rarities from the source items. */
export async function refreshStock(vendorId) {
  const list = load("vendors");
  const v = list.find(x => x.id === vendorId);
  if ( !v ) return;
  let missing = 0;
  for ( const line of v.stock ) {
    const item = await fromUuid(line.uuid).catch(() => null);
    if ( !item ) { missing++; continue; }
    Object.assign(line, { name: item.name, img: item.img, baseCp: itemBaseCp(item), rarity: item.system?.rarity ?? "" });
  }
  await save("vendors", list);
  if ( missing ) ui.notifications.warn(`${missing} stock item(s) could not be found at their source; their saved details were kept.`);
}

function overrideCp(line) {
  const g = line.overrideGp;
  if ( g === null || g === undefined || g === "" || !Number.isFinite(Number(g)) ) return null;
  return Math.round(Number(g) * 100);
}

/**
 * A vendor's price list with final prices for the party's current rank.
 * Every viewer gets the same prices; lines carry flags the GM view uses.
 */
export function priceList(vendor) {
  const f = faction(vendor.factionId);
  const idx = f ? partyRankIndex(f) : 0;
  const ranks = f ? ranksOf(f) : [];
  const markupPct = f ? L.markupPercent(idx, negRanks()) : 0;
  const lines = vendor.stock.map(line => {
    const discountPct = f ? L.discountPercent({ rankIdx: idx, discounts: discountsOf(f), ranks, rarity: line.rarity, enforceRarity: S("rarityLimits") }) : 0;
    const finalCp = L.finalPriceCp({ baseCp: line.baseCp, overrideCp: overrideCp(line), multiplier: vendor.multiplier, discountPct, markupPct,
      noDiscount: !!line.noDiscount });
    const minRank = f ? Math.min(Number(line.minRank) || 0, ranks.length) : 0;
    const locked = minRank > 0 && idx < minRank;
    return { ...line, minRank, locked, requiredLabel: minRank > 0 ? ranks[minRank - 1].label : "", discountPct: line.noDiscount ? 0 : discountPct,
      markupPct: line.noDiscount ? 0 : markupPct, finalCp, finalLabel: L.formatCp(finalCp), baseLabel: L.formatCp(line.baseCp),
      soldOut: line.qty !== null && line.qty !== undefined && line.qty !== "" && Number(line.qty) <= 0,
      qtyLabel: (line.qty === null || line.qty === undefined || line.qty === "") ? "" : String(line.qty),
      fullLabel: (line.full === null || line.full === undefined || line.full === "") ? "" : String(line.full) };
  });
  const refuseAt = Number(S("refuseAt")) || 0;
  return { vendor, faction: f, rankIndex: idx, rankLabel: f ? labelFor(idx, f) : "", factionLabel: f ? factionName(f) : "",
    refused: !!f && refuseAt > 0 && idx <= -refuseAt,
    factionMet: f ? isMet(f.id) : false, lines };
}

/** What a vendor would pay for each sellable item a character carries. */
export function sellList(vendor, actor) {
  return actor.items.filter(i => isPhysical(i) && Number(i.system.quantity ?? 0) > 0 && itemBaseCp(i) > 0)
    .map(i => {
      const unitCp = L.sellPriceCp(itemBaseCp(i), vendor.sellRate);
      return { id: i.id, name: i.name, img: i.img, have: Number(i.system.quantity ?? 1), unitCp, unitLabel: L.formatCp(unitCp) };
    })
    .filter(r => r.unitCp > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function setWallet(actor, wallet) {
  const update = {};
  for ( const k of ["pp", "gp", "ep", "sp", "cp"] ) update[`system.currency.${k}`] = wallet[k];
  return actor.update(update);
}

async function giveItem(actor, line, qty) {
  const src = await fromUuid(line.uuid).catch(() => null);
  if ( !src ) throw new Error(`${line.name} could not be found at its source (${line.uuid}).`);
  const stack = actor.items.find(i => i.getFlag(MODULE_ID, "source") === line.uuid && i.name === src.name);
  if ( stack ) {
    await stack.update({ "system.quantity": Number(stack.system.quantity ?? 1) + qty });
    return stack.id;
  }
  const data = src.toObject();
  delete data._id;
  data.system ??= {};
  data.system.quantity = qty;
  foundry.utils.setProperty(data, `flags.${MODULE_ID}.source`, line.uuid);
  if ( line.uuid.startsWith("Compendium.") ) foundry.utils.setProperty(data, "_stats.compendiumSource", line.uuid);
  const [made] = await actor.createEmbeddedDocuments("Item", [data]);
  return made?.id ?? null;
}

export async function logTransaction(tx) {
  const list = load("transactions");
  list.push(tx);
  await saveTrimmed("transactions", list);
  Hooks.callAll(`${MODULE_ID}.transaction`, foundry.utils.deepClone(tx));
}

/**
 * Run a transaction (GM only).
 * @param {object} o
 * @param {string} o.vendorId
 * @param {string} o.actorId
 * @param {"buy"|"sell"} o.mode          "buy": the character buys from the vendor. "sell": the character sells to the vendor.
 * @param {object[]} o.lines             buy: [{ stockId, qty }]   sell: [{ itemId, qty }]
 * @returns {Promise<object|null>}       The transaction record.
 */
export async function transact({ vendorId, actorId, mode, lines }) {
  if ( !game.user.isGM ) { ui.notifications.warn("Only the GM can run transactions."); return null; }
  const vendor = getVendor(vendorId);
  const actor = game.actors.get(actorId);
  if ( !vendor || !actor ) return null;
  const wanted = (lines ?? []).map(l => ({ ...l, qty: Math.floor(Number(l.qty) || 0) })).filter(l => l.qty > 0);
  if ( !wanted.length ) { ui.notifications.warn("Nothing selected."); return null; }
  if ( priceList(vendor).refused ) {
    ui.notifications.warn(`${vendor.name} refuses to deal with the party: its standing with ${factionName(faction(vendor.factionId))} is too low.`);
    return null;
  }
  const values = coinValues();
  const wallet = L.cleanWallet(actor.system.currency);
  const now = today();
  const tx = { id: foundry.utils.randomID(), ts: Date.now(), date: now.text, vendorId, vendorName: vendor.name, actorId, actorName: actor.name,
    mode, lines: [], totalCp: 0 };

  if ( mode === "buy" ) {
    const list = priceList(vendor);
    for ( const w of wanted ) {
      const line = list.lines.find(l => l.id === w.stockId);
      if ( !line ) continue;
      if ( line.locked ) { ui.notifications.warn(`${line.name} needs ${line.requiredLabel} with ${list.factionLabel}.`); return null; }
      if ( line.qtyLabel !== "" && w.qty > Number(line.qty) ) { ui.notifications.warn(`Only ${line.qty} × ${line.name} in stock.`); return null; }
      tx.lines.push({ stockId: line.id, uuid: line.uuid, name: line.name, qty: w.qty, unitCp: line.finalCp });
      tx.totalCp += line.finalCp * w.qty;
    }
    if ( !tx.lines.length ) return null;
    const paid = L.payCoins(wallet, tx.totalCp, values);
    if ( !paid.ok ) {
      ui.notifications.warn(`${actor.name} can't afford that: ${L.formatCp(tx.totalCp)} needed, ${L.formatCp(L.walletCp(wallet, values))} carried.`);
      return null;
    }
    for ( const l of tx.lines ) {
      try { l.itemId = await giveItem(actor, l, l.qty); }
      catch(err) { ui.notifications.error(`${err.message} Nothing was charged.`); return null; }
    }
    tx.walletBefore = wallet;
    tx.walletAfter = L.cleanWallet(paid.wallet);
    await setWallet(actor, paid.wallet);
    const all = load("vendors");
    const v = all.find(x => x.id === vendorId);
    for ( const l of tx.lines ) {
      const s = v?.stock.find(x => x.id === l.stockId);
      if ( s && s.qty !== null && s.qty !== undefined && s.qty !== "" ) { s.qty = Math.max(0, Number(s.qty) - l.qty); l.limited = true; }
    }
    await save("vendors", all);
  } else {
    const offers = sellList(vendor, actor);
    for ( const w of wanted ) {
      const offer = offers.find(o => o.id === w.itemId);
      if ( !offer ) continue;
      const qty = Math.min(w.qty, offer.have);
      tx.lines.push({ itemId: offer.id, name: offer.name, qty, unitCp: offer.unitCp, itemData: actor.items.get(offer.id)?.toObject() ?? null });
      tx.totalCp += offer.unitCp * qty;
    }
    if ( !tx.lines.length ) return null;
    await takeItems(actor, tx.lines);
    tx.walletBefore = wallet;
    tx.walletAfter = L.cleanWallet(L.addCoins(wallet, tx.totalCp, values));
    await setWallet(actor, tx.walletAfter);
  }

  await logTransaction(tx);
  const verb = mode === "buy" ? "buys" : "sells";
  const prep = mode === "buy" ? "from" : "to";
  const items = tx.lines.map(l => `${l.qty} × ${esc(l.name)}`).join(", ");
  await say(`<h3>${esc(vendor.name)}</h3><p><strong>${esc(actor.name)}</strong> ${verb} ${items} ${prep} ${esc(vendor.name)} for <strong>${L.formatCp(tx.totalCp)}</strong>.</p>`,
    { gmOnly: vendor.gmOnly, actor });
  return tx;
}

/**
 * Take each line's quantity off the actor's items, in one update and one delete however many lines there are.
 * Lines naming the same item add up, and an item that reaches 0 is removed, as taking them one by one would.
 * @param {number} [fallback]  Quantity assumed for an item without one (a missing item is skipped).
 */
async function takeItems(actor, lines, fallback = 0) {
  const take = new Map();
  for ( const l of lines ) if ( actor.items.get(l.itemId) ) take.set(l.itemId, (take.get(l.itemId) ?? 0) + l.qty);
  const updates = [], deletes = [];
  for ( const [id, qty] of take ) {
    const left = Number(actor.items.get(id).system.quantity ?? fallback) - qty;
    if ( left <= 0 ) deletes.push(id);
    else updates.push({ _id: id, "system.quantity": left });
  }
  if ( updates.length ) await actor.updateEmbeddedDocuments("Item", updates);
  if ( deletes.length ) await actor.deleteEmbeddedDocuments("Item", deletes);
}

/**
 * Undo a purchase or sale (GM only). Coins go back exactly as they were if the character's purse hasn't changed
 * since; otherwise the total is paid back or taken back with change. A purchase is refused if the character no
 * longer has what was bought, and a sale if they can't pay the money back. Vendor stock that was counted is restored.
 */
export async function undoTransaction(txId) {
  if ( !game.user.isGM ) { ui.notifications.warn("Only the GM can undo transactions."); return null; }
  const list = load("transactions");
  const tx = list.find(t => t.id === txId);
  if ( !tx || tx.undone ) return null;
  if ( !["buy", "sell"].includes(tx.mode) || !tx.walletBefore ) {
    ui.notifications.warn("This transaction can't be undone (it was made by an older version, or it is a training fee).");
    return null;
  }
  const actor = game.actors.get(tx.actorId);
  if ( !actor ) { ui.notifications.warn(`${tx.actorName} no longer exists.`); return null; }
  const values = coinValues();
  const wallet = L.cleanWallet(actor.system.currency);
  const untouched = JSON.stringify(wallet) === JSON.stringify(L.cleanWallet(tx.walletAfter));

  if ( tx.mode === "buy" ) {
    for ( const l of tx.lines ) {
      const item = actor.items.get(l.itemId);
      if ( !item || Number(item.system.quantity ?? 1) < l.qty ) {
        ui.notifications.warn(`${actor.name} no longer has ${l.qty} × ${l.name}, so the purchase can't be undone. Nothing changed.`);
        return null;
      }
    }
    await takeItems(actor, tx.lines, 1);
    await setWallet(actor, untouched ? L.cleanWallet(tx.walletBefore) : L.addCoins(wallet, tx.totalCp, values));
    const all = load("vendors");
    const v = all.find(x => x.id === tx.vendorId);
    let restocked = false;
    for ( const l of tx.lines ) {
      const s = l.limited ? v?.stock.find(x => x.id === l.stockId) : null;
      if ( s && s.qty !== null && s.qty !== undefined && s.qty !== "" ) { s.qty = Number(s.qty) + l.qty; restocked = true; }
    }
    if ( restocked ) await save("vendors", all);
  } else {
    let purse;
    if ( untouched ) purse = L.cleanWallet(tx.walletBefore);
    else {
      const paid = L.payCoins(wallet, tx.totalCp, values);
      if ( !paid.ok ) {
        ui.notifications.warn(`${actor.name} can't pay back ${L.formatCp(tx.totalCp)}, so the sale can't be undone. Nothing changed.`);
        return null;
      }
      purse = paid.wallet;
    }
    // Sold items go back in one update and one create, however many lines (totals per item, as line by line).
    const add = new Map(), make = new Map();
    for ( const l of tx.lines ) {
      if ( actor.items.get(l.itemId) ) add.set(l.itemId, (add.get(l.itemId) ?? 0) + l.qty);
      else if ( l.itemData ) {
        const data = make.get(l.itemId) ?? foundry.utils.deepClone(l.itemData);
        data.system ??= {};
        data.system.quantity = (make.has(l.itemId) ? data.system.quantity : 0) + l.qty;
        make.set(l.itemId, data);
      }
    }
    const updates = [...add].map(([id, qty]) => ({ _id: id, "system.quantity": Number(actor.items.get(id).system.quantity ?? 0) + qty }));
    if ( updates.length ) await actor.updateEmbeddedDocuments("Item", updates);
    if ( make.size ) await actor.createEmbeddedDocuments("Item", [...make.values()], { keepId: true });
    await setWallet(actor, purse);
  }

  tx.undone = true;
  tx.undoneAt = today().text;
  await save("transactions", list);
  const what = tx.lines.map(l => `${l.qty} × ${esc(l.name)}`).join(", ");
  await say(`<p>Undone: <strong>${esc(actor.name)}</strong> ${tx.mode === "buy" ? "returns" : "takes back"} ${what} (${esc(tx.vendorName)}, ${L.formatCp(tx.totalCp)}).</p>`,
    { gmOnly: true, actor });
  Hooks.callAll(`${MODULE_ID}.transactionUndo`, foundry.utils.deepClone(tx));
  return tx;
}

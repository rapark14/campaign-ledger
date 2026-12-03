// Vendor presets (GM): make a vendor from the kind of merchant they are, then tune it by quality, size, personality and
// faction. Stock is drawn from the item compendiums in play (Owned Books, the content modules and dnd5e's own), staples
// first, then a random fill that fits the kind and the quality's rarity cap. Everything stays editable afterwards.

import { MODULE_ID, esc } from "./store.mjs";

const RARITY = ["common", "uncommon", "rare", "veryRare", "legendary", "artifact"];
const rarityIndex = r => Math.max(0, RARITY.indexOf(String(r || "common")));
const sub = e => e.system?.type?.value ?? "";
const magic = e => rarityIndex(e.system?.rarity) > 0 || /\+\d/.test(e.name);

/** What each kind of merchant sells: staples (by name) and a filter for the rest. */
export const KINDS = {
  smith: { label: "Smith (weapons)", name: "Smithy", staples: ["Dagger", "Handaxe", "Mace", "Shortsword", "Longsword", "Battleaxe", "Warhammer", "Spear", "Greataxe", "Greatsword"],
    test: e => e.type === "weapon" && /M$/.test(sub(e)) },
  armorer: { label: "Armorer", name: "Armorer", staples: ["Leather Armor", "Studded Leather Armor", "Chain Shirt", "Scale Mail", "Breastplate", "Chain Mail", "Shield"],
    test: e => e.type === "equipment" && ["light", "medium", "heavy", "shield"].includes(sub(e)) },
  bowyer: { label: "Bowyer and fletcher", name: "Bowyer", staples: ["Shortbow", "Longbow", "Light Crossbow", "Heavy Crossbow", "Sling", "Arrows (20)", "Bolts (20)", "Quiver"],
    test: e => (e.type === "weapon" && /R$/.test(sub(e))) || (e.type === "consumable" && sub(e) === "ammo") },
  alchemist: { label: "Alchemist", name: "Alchemist", staples: ["Potion of Healing", "Antitoxin", "Alchemist's Fire", "Acid", "Oil", "Alchemist's Supplies"],
    test: e => (e.type === "consumable" && ["potion", "poison"].includes(sub(e))) || /alchemist|acid|antitoxin|oil \(|vial/i.test(e.name) },
  herbalist: { label: "Herbalist and healer", name: "Herbalist", staples: ["Healer's Kit", "Herbalism Kit", "Potion of Healing", "Antitoxin"],
    test: e => /herb|healer|antitoxin|healing|remedy|salve|poultice/i.test(e.name) && e.type !== "spell" },
  general: { label: "General goods", name: "General Store", staples: ["Backpack", "Bedroll", "Rope", "Torch", "Rations", "Waterskin", "Tinderbox", "Lantern", "Oil", "Crowbar", "Explorer's Pack", "Mess Kit"],
    test: e => !magic(e) && (["container"].includes(e.type) || (e.type === "loot" && !["gem", "art"].includes(sub(e))) || (e.type === "equipment" && ["trinket", "clothing"].includes(sub(e))) || (e.type === "consumable" && ["food", "ammo", ""].includes(sub(e)))) },
  outfitter: { label: "Tailor and outfitter", name: "Outfitter", staples: ["Traveler's Clothes", "Fine Clothes", "Costume", "Backpack", "Pouch", "Weaver's Tools"],
    test: e => (e.type === "equipment" && sub(e) === "clothing") || /clothes|cloak|robe|boots|gloves|pouch|costume/i.test(e.name) && !magic(e) },
  magic: { label: "Magic shop", name: "Curiosities and Charms", staples: ["Potion of Healing", "Spell Scroll (Cantrip)", "Spell Scroll (Level 1)", "Bag of Holding"],
    test: e => magic(e) && ["equipment", "consumable", "weapon", "container", "tool", "loot"].includes(e.type) },
  curio: { label: "Jeweler and curio dealer", name: "Curio Dealer", staples: [],
    test: e => !/poison|venom|sap|essence|toxin|ichor|blood|armor|mail/i.test(e.name)
      && ((e.type === "loot" && ["gem", "art"].includes(sub(e))) || (e.type === "equipment" && sub(e) === "ring") || /amulet|necklace|ring|gem|pearl|statuette|idol|bracelet|brooch|chalice|figurine|carving|tapestry/i.test(e.name)) },
  scribe: { label: "Scribe and bookseller", name: "Scriptorium", staples: ["Ink (1-ounce bottle)", "Ink Pen", "Paper", "Parchment", "Book", "Calligrapher's Supplies", "Map", "Spell Scroll (Cantrip)"],
    test: e => /ink|paper|parchment|book|scroll|map|calligraph|cartographer|sealing wax/i.test(e.name) && e.type !== "spell" },
  tinker: { label: "Tinker (tools and devices)", name: "Tinker's Workshop", staples: ["Tinker's Tools", "Thieves' Tools", "Smith's Tools", "Carpenter's Tools", "Hunting Trap", "Ball Bearings", "Caltrops", "Lock", "Spyglass"],
    test: e => e.type === "tool" || /trap|lock|spyglass|clockwork|gear|device|gadget|grenade|bomb/i.test(e.name) },
  stable: { label: "Stable and wagoner", name: "Stables", staples: ["Riding Horse", "Pony", "Mule", "Saddle, Riding", "Saddlebags", "Feed (per day)", "Cart", "Wagon"],
    test: e => /horse|pony|mule|camel|saddle|feed|cart|wagon|sled|bit and bridle|barding|kodo|wolf|raptor/i.test(e.name) && e.type !== "spell" },
  tavern: { label: "Innkeeper and tavern", name: "The Tavern", staples: ["Ale (mug)", "Common Wine (bottle)", "Fine Wine (bottle)", "Bread (loaf)", "Cheese (wedge)", "Rations"],
    test: e => (e.type === "consumable" && sub(e) === "food") || /ale|wine|mead|bread|cheese|meat|stew|ration|brew/i.test(e.name) && !magic(e) && e.type !== "spell" },
  blackmarket: { label: "Black market", name: "A Quiet Back Room", staples: ["Thieves' Tools", "Poisoner's Kit", "Basic Poison", "Disguise Kit", "Forgery Kit", "Caltrops"],
    test: e => (e.type === "consumable" && sub(e) === "poison") || /poison|thieves|disguise|forgery|lockpick|smoke|caltrops|garrote|stolen/i.test(e.name) || magic(e) }
};

export const QUALITY = {
  shabby: { label: "Shabby (cheap, common only)", mult: 0.9, maxRarity: 0 },
  standard: { label: "Standard", mult: 1, maxRarity: 1 },
  fine: { label: "Fine (pricier, up to rare)", mult: 1.25, maxRarity: 2 },
  exceptional: { label: "Exceptional (dear, up to very rare)", mult: 1.5, maxRarity: 3 }
};
export const SIZE = { stall: { label: "Stall (about 8 lines)", n: 8 }, shop: { label: "Shop (about 16)", n: 16 }, emporium: { label: "Emporium (about 30)", n: 30 } };
export const PERSONALITY = {
  fair: { label: "Fair", mult: 1, sellRate: 0.5 },
  greedy: { label: "Greedy (marks up, pays little)", mult: 1.15, sellRate: 0.35 },
  generous: { label: "Generous (cheaper, pays well)", mult: 0.9, sellRate: 0.6 },
  shrewd: { label: "Shrewd (fair prices, pays little)", mult: 1, sellRate: 0.4 },
  desperate: { label: "Desperate (cheap, buys anything)", mult: 0.85, sellRate: 0.55 }
};

/** Item compendiums to draw from: Owned Books, the content modules and dnd5e, not the old world copies or pilots. */
function sourcePacks() {
  return game.packs.filter(p => p.documentName === "Item" && !p.collection.startsWith("world.") && (game.user.isGM || p.visible));
}

let cache = null;
async function catalog() {
  if ( cache ) return cache;
  const fields = ["type", "system.type.value", "system.rarity", "system.price", "system.quantity"];
  const seen = new Map();
  // Owned books first, so a book's copy wins over the SRD's.
  const packs = sourcePacks().sort((a, b) => (a.collection.startsWith("dnd5e.") ? 1 : 0) - (b.collection.startsWith("dnd5e.") ? 1 : 0));
  // All packs' indexes at once, then read in that order.
  const indexes = await Promise.all(packs.map(p => p.getIndex({ fields })));
  for ( const [n, p] of packs.entries() ) {
    const idx = indexes[n];
    for ( const e of idx ) {
      if ( !["weapon", "equipment", "consumable", "tool", "loot", "container"].includes(e.type) ) continue;
      if ( !(Number(e.system?.price?.value) > 0) ) continue;
      const key = e.name.toLowerCase();
      if ( !seen.has(key) ) seen.set(key, { name: e.name, uuid: e.uuid ?? `Compendium.${p.collection}.Item.${e._id}`, type: e.type, system: e.system });
    }
  }
  cache = [...seen.values()];
  return cache;
}

const shuffle = a => { for ( let i = a.length - 1; i > 0; i-- ) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** Pick the stock: [{ uuid, name, rarity }], staples first. */
export async function pickStock({ kind, quality = "standard", size = "shop" }) {
  const k = KINDS[kind];
  if ( !k ) return [];
  const all = await catalog();
  const cap = QUALITY[quality]?.maxRarity ?? 1;
  const want = SIZE[size]?.n ?? 16;
  const fits = e => k.test(e) && rarityIndex(e.system?.rarity) <= cap;
  const byName = new Map(all.map(e => [e.name.toLowerCase(), e]));
  const out = [];
  for ( const s of k.staples ) {
    const e = byName.get(s.toLowerCase());
    if ( e && rarityIndex(e.system?.rarity) <= cap && !out.includes(e) ) out.push(e);
  }
  for ( const e of shuffle(all.filter(fits)) ) {
    if ( out.length >= want ) break;
    if ( !out.includes(e) ) out.push(e);
  }
  return out.slice(0, Math.max(want, Math.min(out.length, k.staples.length)));
}

/** Counts by rarity for a limited stock line (common: plenty; rarer: one or two). */
function countFor(rarity, quality) {
  const r = rarityIndex(rarity);
  const roll = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  if ( r === 0 ) return quality === "shabby" ? roll(1, 3) : roll(3, 6);
  if ( r === 1 ) return roll(1, 2);
  return 1;
}

/** The dialog: kind, name, quality, size, personality, faction. Returns the new vendor or null. */
export async function presetDialog({ factions = [], saveVendor, addStock, updateStock, getVendor }) {
  const sel = (name, obj, def) => `<select name="${name}">${Object.entries(obj).map(([k, v]) => `<option value="${k}" ${k === def ? "selected" : ""}>${esc(v.label)}</option>`).join("")}</select>`;
  const content = `<div class="cl-dialog">
    <p class="hint">Pick the kind of merchant and tune it. The stock is drawn from your item compendiums (staples first, then a random fill),
      with limited counts that restock at dawn. Edit anything afterwards.</p>
    <div class="form-group"><label>Kind</label>${sel("kind", KINDS, "general")}</div>
    <div class="form-group"><label>Name</label><input type="text" name="name" placeholder="Blank: named after the kind"></div>
    <div class="form-group"><label>Quality</label>${sel("quality", QUALITY, "standard")}</div>
    <div class="form-group"><label>Size</label>${sel("size", SIZE, "shop")}</div>
    <div class="form-group"><label>Personality</label>${sel("personality", PERSONALITY, "fair")}</div>
    <div class="form-group"><label>Faction</label><select name="factionId"><option value="">None (no faction prices)</option>
      ${factions.map(f => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join("")}</select></div>
    <div class="form-group"><label class="checkbox"><input type="checkbox" name="open"> Open to players now</label></div>
  </div>`;
  const { DialogV2 } = foundry.applications.api;
  const d = await DialogV2.wait({ classes: ["cui-app", "cui-dialog"], window: { title: "New vendor", icon: "fa-solid fa-store" }, position: { width: 480 }, content, rejectClose: false,
    buttons: [{ action: "preset", label: "Make vendor", icon: "fa-solid fa-wand-magic-sparkles", default: true,
      callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object },
      { action: "blank", label: "Blank vendor", icon: "fa-solid fa-store" }] });
  if ( d === "blank" ) return saveVendor({ name: "New vendor" });
  if ( !d || typeof d !== "object" ) return null;
  const k = KINDS[d.kind], q = QUALITY[d.quality], p = PERSONALITY[d.personality];
  const name = String(d.name ?? "").trim() || k.name;
  const v = await saveVendor({ name, factionId: d.factionId || "", open: !!d.open, multiplier: Math.round(q.mult * p.mult * 100) / 100, sellRate: p.sellRate,
    preset: { kind: d.kind, quality: d.quality, size: d.size, personality: d.personality } });
  const picks = await pickStock({ kind: d.kind, quality: d.quality, size: d.size });
  for ( const e of picks ) await addStock(v.id, e.uuid);
  // Limited counts so the vendor can sell out and restock at dawn.
  for ( const line of getVendor(v.id)?.stock ?? [] ) await updateStock(v.id, line.id, { qty: countFor(line.rarity, d.quality) });
  ui.notifications.info(`${name}: ${picks.length} lines of stock.`);
  return getVendor(v.id);
}

/**
 * The Charter House's art: Forgotten Adventures' free top-down assets (private use), room types and how each is
 * furnished, and the canvas drawing of the plot. Positions are in grid squares; the canvas scales them.
 */
import { MODULE_ID } from "./store.mjs";

const BASE = `modules/${MODULE_ID}/assets/charter/`;

/** Natural size of each asset, in squares. Textures cover 5 x 5 squares. */
export const ASSETS = {
  alch: [1, 1], anvil: [1, 2], bandage: [1, 1], banner: [3, 1], bannerM: [2, 1], barrel: [1, 1], bedroll: [1, 2], bedroll2: [1, 2],
  bench: [2, 1], bones: [1, 2], brazier: [1.1, 1.1], campfire: [1, 1], cauldron: [1, 1], chains: [1, 1], chairBroken: [1, 1], chest: [1, 1],
  cookpit: [2, 1], crate: [1, 1], crate2: [1, 1], debris: [1, 2], drum: [1, 1], dummy: [1, 1], fireplace: [1, 2], firewood: [3, 1],
  forge: [2, 2], gold: [2, 2], gold3: [3, 3], hay: [2, 1], headBear: [1, 1], lumber: [3, 1], map: [2, 1], meat: [1, 2],
  pelt: [4, 3], pelt2: [4, 3], pots: [1, 1], quench: [2, 1], rack: [1, 2], rubble: [1, 1], rubble2: [1, 1], rug: [3, 3], shelf: [3, 1],
  skulls: [1, 1], spike: [1, 1], stake: [1, 1], stoolBroken: [1, 1], strongbox: [1, 1], table: [2, 1], table2: [2, 1], tableBroken: [2, 1],
  tan: [3, 3], tentB: [2, 3], tools: [1, 1], torch: [1, 1], trough: [2, 1], tusk: [1, 1], urn: [1, 1],
  wallBroken: [1, 1], wallI: [3, 1], web: [1, 1], web2: [2, 2], well: [2, 2], wheelbarrow: [1, 2], pal4: [4, 1],
  platform: [4, 4], gate: [2, 1], forgeBig: [3, 3], grindstone: [1, 1], armorStand: [1, 1], target: [1, 1], cauldronBig: [2, 2], cabbage: [1, 1],
  artichoke: [1, 1], altar: [2, 1], lamp: [1, 1], coffin: [1, 2], horn: [1, 1], bannerBlack: [3, 1], bannerBlue: [3, 1], bannerGreen: [3, 1],
  bannerPurple: [3, 1], bannerYellow: [3, 1], sign: [2, 1], ladder: [1, 2]
};
export const TEXTURES = ["groundRed", "street", "flagWarm", "stoneWarm", "yard", "floorWood", "floorWood2", "soil", "floorB", "floorD"];
export const TOKENS = { orc: "Orc", orcF: "Orc (woman)", goblin: "Goblin", troll: "Troll", worker: "Worker", smith: "Smith", cook: "Cook", healer: "Healer",
  raider: "Raider", thief: "Thief", collector: "Tax collector", wolf: "Wolf" };
const GLOW = new Set(["fireplace", "forge", "brazier", "campfire", "cookpit", "torch"]);

const cache = new Map();
function load(src) {
  if ( cache.has(src) ) return cache.get(src);
  const p = new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  cache.set(src, p);
  return p;
}
const images = {};
/** Load every image once. */
export async function preload() {
  const jobs = [...Object.keys(ASSETS), ...TEXTURES].map(async k => { images[k] = await load(`${BASE}${k}.webp`); });
  for ( const k of Object.keys(TOKENS) ) jobs.push((async () => { images[`tok:${k}`] = await load(`${BASE}tokens/${k}.webp`); })());
  await Promise.all(jobs);
  return images;
}

/* -------------------------------------------- */
/*  Room types and furnishing                   */
/* -------------------------------------------- */

const F = (k, x, y, w, h, o = {}) => ({ k, x, y, w, h, ...o });
const row = (k, n, x0, y, dx, w, h, o) => Array.from({ length: n }, (_, i) => F(k, x0 + i * dx, y, w, h, o));

/**
 * Room types. facility: the Ledger facility it is (null for the starting room). open: drawn as a yard without walls.
 * floor: texture. items(w, h, extra): furniture in the room's interior, in squares.
 */
export const ROOM_TYPES = {
  hall: { label: "Great hall", facility: null, floor: "floorWood",
    items: (w, h) => [F("rug", w / 2 - 1.65, h / 2 - 1.65, 3.3, 3.3), F("table2", w / 2 - 1, h / 2 - 0.5, 2, 1), F("bench", w / 2 - 1, h / 2 - 1.3, 2, 0.8), F("bench", w / 2 - 1, h / 2 + 0.5, 2, 0.8),
      F("fireplace", 0.05, h / 2 - 1, 1, 2), F("firewood", 0.3, h - 0.85, 2, 0.66), F("headBear", w / 2 - 0.5, 0.05, 1, 1), F("shelf", w - 2.6, 0.12, 2.4, 0.8),
      F("rack", w - 0.95, h / 2 - 0.9, 0.8, 1.8), F("drum", w - 1.1, h - 1.1, 0.9, 0.9), F("urn", 1.15, 0.3, 0.8, 0.8), F("pelt2", w - 2.9, h - 1.75, 2, 1.5)] },
  rundown: { label: "The charter", facility: null, floor: "floorWood2", dark: 0.7,
    items: (w, h) => [F("debris", w - 2.3, 0.4, 1, 2, { rot: 20 }), F("debris", 1.4, h - 2.1, 1, 2, { rot: 100 }), F("fireplace", 0.05, h / 2 - 1, 1, 2),
      F("firewood", 0.3, h - 0.85, 2, 0.66, { dark: 0.8 }), F("tableBroken", w / 2 - 1.2, h / 2 - 0.8, 2, 1), F("chairBroken", w / 2 + 1, h / 2 - 1, 1, 1, { rot: 30 }),
      F("stoolBroken", w / 2 - 2, h / 2 + 0.5, 1, 1), F("bedroll", w - 1.4, h - 2.3, 1, 2, { dark: 0.8 }), F("crate2", 0.5, 0.4, 1, 1, { dark: 0.75 }),
      F("pots", 1.5, 0.3, 0.8, 0.8, { dark: 0.8 }), F("headBear", w / 2 - 0.5, 0.05, 1, 1, { dark: 0.8 }), F("web2", 0, 0, 2, 2), F("web", w - 1, 0, 1, 1, { flip: true }),
      F("web", w - 1, h - 1, 1, 1, { rot: 90 })] },
  kitchen: { label: "Kitchen", facility: "Kitchen", floor: "stoneWarm",
    items: (w, h) => [F("cookpit", 0.3, 0.3, 2, 1), F("meat", 2.6, 0.3, 1, 2), F("cauldron", 0.4, 1.5, 0.9, 0.9), F("table2", w / 2 - 0.6, h / 2 - 0.2, 2, 1),
      F("crate", 0.3, h - 1.1, 0.9, 0.9), F("crate2", 1.3, h - 1.1, 0.9, 0.9), F("barrel", 0.3, h - 2.1, 0.9, 0.9), F("pots", w - 1, h - 1, 0.8, 0.8),
      F("pots", w - 1, 0.3, 0.8, 0.8), F("firewood", w - 3.4, 0.25, 2.2, 0.75)] },
  larder: { label: "Larder and smokehouse", facility: "Larder/Smokehouse", floor: "flagWarm",
    items: (w, h) => [...row("meat", Math.min(4, Math.floor((w - 1) / 1.1)), 0.3, 0.3, 1.1, 1, 2), ...row("crate", 3, 0.3, h - 1.1, 1, 0.9, 0.9),
      F("crate2", 3.3, h - 1.1, 0.9, 0.9), F("barrel", w - 1.1, h - 1.1, 0.9, 0.9), F("barrel", w - 1.1, h - 2.1, 0.9, 0.9), F("hay", w - 2.3, 0.4, 2, 1), F("firewood", w / 2 - 1.2, h / 2 - 0.2, 2.4, 0.8)] },
  forge: { label: "Forge", facility: "Forge", floor: "flagWarm",
    items: (w, h, x = {}) => [(x.tier ?? 1) >= 3 ? F("forgeBig", 0.3, 0.3, 2.6, 2.6) : F("forge", 0.5, 0.4, 2, 2), F("anvil", 3.1, 1.4, 1, 2), F("tools", 2.6, 0.5, 0.7, 0.7), F("quench", w - 2.2, h - 1.15, 1.8, 0.9),
      F("barrel", w - 1.1, 0.3, 0.9, 0.9), F("crate", w - 1.1, 1.3, 0.9, 0.9), F("firewood", 0.3, h - 1, 2.4, 0.8), F("rack", w - 1, 2.3, 0.8, 1.8)] },
  alchemy: { label: "Alchemy bench", facility: "Alchemy Bench", floor: "stoneWarm",
    items: (w, h) => [F("alch", 0.4, 0.4, 1, 1), F("alch", 1.6, 0.4, 1, 1), F("cauldron", w / 2 - 0.5, h / 2 - 0.4, 1, 1), F("shelf", w - 2.7, 0.12, 2.4, 0.8),
      F("pots", w - 1, h - 1, 0.8, 0.8), F("pots", w - 1.9, h - 1, 0.8, 0.8), F("urn", 0.4, h - 1, 0.8, 0.8), F("table", w / 2 - 1, h - 1.3, 2, 1), F("bones", 0.3, 1.6, 0.8, 1.6)] },
  tannery: { label: "Tannery yard", facility: "Tannery", floor: "yard", open: true,
    items: (w, h) => [F("tan", 0.3, 0.3, 3, 3), F("hay", w - 2.4, 0.4, 2, 1), F("bones", w - 1.6, 1.6, 1, 2, { rot: 90 }), F("pelt2", 3.6, h - 1.8, 2, 1.5),
      F("trough", 0.5, h - 1.1, 1.8, 0.9), F("barrel", w - 1.1, h - 1.1, 0.9, 0.9)] },
  infirmary: { label: "Infirmary", facility: "Infirmary", floor: "floorWood2",
    items: (w, h) => [...row("bedroll2", Math.floor((w - 0.4) / 1.4), 0.4, 0.3, 1.4, 1, 2), ...row("bandage", Math.floor((w - 0.4) / 1.4), 0.55, 2.4, 1.4, 0.6, 0.6),
      F("table", w / 2 - 1, h - 1.2, 2, 1), F("cauldron", w - 1.1, h - 1.1, 0.9, 0.9), F("pots", 0.3, h - 1, 0.8, 0.8)] },
  barracks: { label: "Barracks and hiring hall", facility: "Barracks/Hiring Hall", floor: "floorWood2",
    items: (w, h) => [...row("bedroll", Math.floor((w - 1.3) / 1.6), 0.4, 0.3, 1.6, 1, 2), ...row("chest", Math.floor((w - 1.3) / 1.6), 0.55, 2.45, 1.6, 0.7, 0.7),
      F("rack", w - 1, 0.3, 0.8, 1.8), F("table", w / 2 - 1, h - 1.2, 2, 1)] },
  trophy: { label: "Trophy hall", facility: "Trophy Hall", floor: "floorWood",
    items: (w, h) => [F("rug", w / 2 - 1.5, h / 2 - 1.4, 3, 3), F("banner", w / 2 - 1.5, 0.05, 3, 1), F("headBear", 0.6, 0.05, 1, 1), F("headBear", w - 1.6, 0.05, 1, 1),
      F("skulls", 0.3, h - 1, 0.9, 0.9), F("skulls", w - 1.2, h - 1, 0.9, 0.9), F("tusk", 0.3, h / 2 - 0.5, 1, 1), F("tusk", w - 1.3, h / 2 - 0.5, 1, 1, { flip: true }),
      F("pelt", w / 2 - 1.5, h / 2 - 1, 3, 2.25), F("rack", w - 1, 1.2, 0.8, 1.8)] },
  stable: { label: "Stable", facility: "Stable", floor: "yard", open: true,
    items: (w, h) => [F("hay", 0.4, 0.4, 2, 1), F("hay", 0.4, 1.5, 2, 1), F("trough", w - 2.3, 0.4, 1.8, 0.9), F("barrel", w - 1.1, h - 1.1, 0.9, 0.9),
      F("tok:wolf", w / 2 - 1.2, h / 2 - 0.6, 2, 2), F("tok:wolf", w / 2 + 0.6, h / 2 - 1, 2, 2, { rot: 160 })] },
  vault: { label: "Vault", facility: "Vault", floor: "stoneWarm",
    items: (w, h) => [F("gold", w / 2 - 1, h / 2 - 1, 2, 2), F("strongbox", 0.4, 0.4, 0.9, 0.9), F("strongbox", 1.4, 0.4, 0.9, 0.9), F("chest", w - 1.2, 0.4, 0.9, 0.9),
      F("chest", w - 1.2, 1.4, 0.9, 0.9), F("gold3", w - 2.6, h - 2.1, 2, 2), F("chains", 0.4, h - 1, 0.8, 0.8), F("crate", 1.4, h - 1.1, 0.9, 0.9)] },
  wartable: { label: "War table", facility: "War Table", floor: "floorWood",
    items: (w, h) => [F("table", w / 2 - 1.6, h / 2 - 0.8, 3.2, 1.6), F("map", w / 2 - 1.2, h / 2 - 0.6, 2.4, 1.2), F("bench", w / 2 - 1.2, h / 2 + 0.9, 2.4, 0.8),
      F("banner", w / 2 - 1.5, 0.05, 3, 1), F("brazier", 0.3, h - 1.3), F("brazier", w - 1.4, h - 1.3), F("shelf", 0.3, 0.12, 2.4, 0.8)] },
  bedrooms: { label: "Bedrooms", facility: "Bedrooms", floor: "floorWood2",
    items: (w, h) => [...row("bedroll2", Math.floor((w - 0.4) / 1.8), 0.5, 0.3, 1.8, 1, 2), ...row("chest", Math.floor((w - 0.4) / 1.8), 1.6, 0.5, 1.8, 0.7, 0.7),
      F("rug", w / 2 - 1.2, h - 2.6, 2.4, 2.4), F("urn", w - 1, h - 1, 0.8, 0.8)] },
  storeroom: { label: "Storeroom", facility: "Storeroom", floor: "flagWarm",
    items: (w, h) => [...row("crate", Math.floor(w - 1), 0.3, 0.3, 1, 0.9, 0.9), ...row("crate2", 3, 0.3, 1.3, 1, 0.9, 0.9), ...row("barrel", 3, w - 3.2, h - 1.1, 1, 0.9, 0.9),
      F("lumber", 0.3, h - 1.1, 2.6, 0.9), F("chest", w - 1.2, 1.4, 0.9, 0.9), F("firewood", w / 2 - 1.2, h / 2, 2.4, 0.8)] },
  courtyard: { label: "Courtyard", facility: "Courtyard", floor: "yard", open: true,
    items: (w, h) => [F("well", w / 2 - 1, h / 2 - 1, 2, 2), F("dummy", 0.6, h - 1.4, 1, 1), F("brazier", 0.3, 0.3), F("brazier", w - 1.4, 0.3), F("hay", w - 2.4, h - 1.2, 2, 1)] },
  parlor: { label: "Parlor", facility: "Parlor", floor: "floorWood",
    items: (w, h) => [F("rug", w / 2 - 1.5, h / 2 - 1.5, 3, 3), F("table2", w / 2 - 1, h / 2 - 0.5, 2, 1), F("bench", w / 2 - 1, h / 2 - 1.3, 2, 0.8), F("bench", w / 2 - 1, h / 2 + 0.5, 2, 0.8),
      F("pelt2", 0.3, 0.3, 2, 1.5), F("urn", w - 1, 0.3, 0.8, 0.8), F("drum", w - 1.1, h - 1.1, 0.9, 0.9)] },
  other: { label: "Room", facility: null, floor: "flagWarm",
    items: (w, h) => [F("crate", 0.3, 0.3, 0.9, 0.9), F("barrel", w - 1.1, 0.3, 0.9, 0.9), F("table", w / 2 - 1, h / 2 - 0.5, 2, 1)] }
};


/** Extra furniture as a room is upgraded: tier 2 adds the first list, tier 3 both. */
const TIER_ITEMS = {
  hall: [(w, h) => [F("horn", w / 2 - 0.2, h / 2 - 0.2, 0.5, 0.5), F("brazier", 1.2, h - 1.3)], (w, h) => [F("banner", 1.6, 0.05, 2.6, 0.9), F("armorStand", w - 1, 0.9, 0.9, 0.9)]],
  kitchen: [(w, h) => [F("cauldronBig", w - 2.3, h / 2 - 0.9, 1.8, 1.8)], (w, h) => [F("meat", 3.6, 0.3, 1, 2), F("crate2", 2.3, h - 1.1, 0.9, 0.9)]],
  larder: [(w, h) => [F("meat", w - 3.4, 2.2, 1, 2)], (w, h) => [F("barrel", w - 2.1, h - 1.1, 0.9, 0.9), F("crate", 0.3, h - 2.1, 0.9, 0.9)]],
  forge: [(w, h) => [F("grindstone", 2.6, 1.5, 0.9, 0.9), F("armorStand", w / 2 + 0.4, h - 1.2, 0.9, 0.9)], (w, h) => [F("anvil", 4.4, 1.4, 1, 2), F("armorStand", w / 2 - 0.8, h - 1.2, 0.9, 0.9), F("banner", w / 2 - 1, 0.02, 2.2, 0.8)]],
  alchemy: [(w, h) => [F("cauldronBig", w - 2.3, h / 2 - 0.9, 1.8, 1.8)], (w, h) => [F("alch", 2.8, 0.4, 1, 1), F("shelf", 0.3, h - 0.95, 2.4, 0.8)]],
  tannery: [(w, h) => [F("tan", 3.6, 0.3, 2.6, 2.6)], (w, h) => [F("pelt", w / 2 - 1, h / 2 - 0.8, 2.4, 1.8)]],
  infirmary: [(w, h) => [F("cauldron", w - 2.1, h - 1.1, 0.9, 0.9), F("lamp", 0.3, h - 2, 0.8, 0.8)], (w, h) => [F("altar", w / 2 - 1, h - 2.4, 2, 1)]],
  barracks: [(w, h) => [F("armorStand", w - 2, h - 1.2, 0.9, 0.9)], (w, h) => [F("target", 0.3, h - 1.2, 0.9, 0.9), F("rack", w - 1, h - 2.2, 0.8, 1.8)]],
  trophy: [(w, h) => [F("skulls", w / 2 - 0.5, h - 1, 0.9, 0.9)], (w, h) => [F("bones", 1.4, h - 1.8, 0.8, 1.6), F("armorStand", w - 2.4, h - 1.2, 0.9, 0.9)]],
  stable: [(w, h) => [F("hay", w - 2.4, h - 1.2, 2, 1)], (w, h) => [F("tok:wolf", 0.6, h - 2.2, 2, 2, { rot: 40 })]],
  vault: [(w, h) => [F("strongbox", 2.4, 0.4, 0.9, 0.9)], (w, h) => [F("gold", 0.5, h / 2 - 0.6, 1.6, 1.6), F("chains", w - 1.2, h - 1, 0.8, 0.8)]],
  wartable: [(w, h) => [F("lamp", w / 2 - 2.4, h / 2 - 0.4, 0.8, 0.8)], (w, h) => [F("armorStand", w - 1.2, 1.3, 0.9, 0.9), F("bannerM", w / 2 - 1, h - 1, 2, 0.9)]],
  bedrooms: [(w, h) => [F("pelt2", 0.4, h - 1.8, 2, 1.5)], (w, h) => [F("lamp", w - 1, h - 2, 0.8, 0.8)]],
  storeroom: [(w, h) => [F("crate2", 3.3, 1.3, 0.9, 0.9)], (w, h) => [F("wheelbarrow", w - 1.3, h / 2 - 1, 1, 2)]],
  courtyard: [(w, h) => [F("target", w - 1.2, h / 2, 0.9, 0.9)], (w, h) => [F("lamp", 0.3, h / 2, 0.8, 0.8), F("lamp", w - 1, h / 2 - 1, 0.8, 0.8)]],
  parlor: [(w, h) => [F("lamp", 0.3, h - 1, 0.8, 0.8)], (w, h) => [F("bannerM", w / 2 - 1, 0.05, 2, 0.9)]],
  other: [() => [], () => []]
};

/** A few pieces that give a room a culture (style only). */
const THEME_ITEMS = {
  orc: (w, h) => [F("drum", 0.3, h - 2.1, 0.8, 0.8), F("skulls", 1.2, h - 1.1, 0.8, 0.8)],
  troll: (w, h) => [F("bones", 0.4, h - 2.6, 0.7, 1.4), F("horn", 1.3, h - 1, 0.6, 0.6), F("pots", 0.3, h - 1, 0.7, 0.7)],
  tauren: (w, h) => [F("pelt2", 0.3, h - 1.7, 1.8, 1.4), F("drum", 2.2, h - 1, 0.8, 0.8)],
  goblin: (w, h) => [F("crate", 0.3, h - 1.1, 0.8, 0.8), F("gold", 1.2, h - 1.3, 1, 1), F("barrel", 0.3, h - 2, 0.8, 0.8)],
  forsaken: (w, h) => [F("coffin", 0.3, h - 2.2, 0.9, 1.8), F("web", w - 1, h - 1, 1, 1, { rot: 90 }), F("skulls", 1.3, h - 1, 0.7, 0.7)],
  bloodelf: (w, h) => [F("lamp", 0.3, h - 1, 0.8, 0.8), F("urn", 1.2, h - 1, 0.7, 0.7)]
};
const BANNER_KEYS = { red: "banner", black: "bannerBlack", blue: "bannerBlue", green: "bannerGreen", purple: "bannerPurple", yellow: "bannerYellow" };

/** Everything in a room: its type's furniture, tier extras, style (banner colour and theme). */
export function furnish(typeKey, w, h, { tier = 1, style = {} } = {}) {
  const t = ROOM_TYPES[typeKey] ?? ROOM_TYPES.other;
  const extra = TIER_ITEMS[typeKey] ?? TIER_ITEMS.other;
  let items = [...t.items(w, h, { tier })];
  if ( tier >= 2 ) items.push(...extra[0](w, h));
  if ( tier >= 3 ) items.push(...extra[1](w, h));
  if ( style.theme && THEME_ITEMS[style.theme] ) items.push(...THEME_ITEMS[style.theme](w, h));
  const banner = BANNER_KEYS[style.banner] ?? "banner";
  if ( banner !== "banner" ) items = items.map(it => (it.k === "banner" || it.k === "bannerM") ? { ...it, k: banner } : it);
  return items;
}

/** The room type for a Ledger facility name (a facility added from the Charter tab gets the right look). */
export function typeForFacility(name) {
  const n = String(name ?? "").toLowerCase();
  for ( const [k, t] of Object.entries(ROOM_TYPES) ) if ( t.facility && t.facility.toLowerCase() === n ) return k;
  if ( /larder|smoke/.test(n) ) return "larder";
  if ( /barrack|hiring/.test(n) ) return "barracks";
  if ( /war/.test(n) ) return "wartable";
  return "other";
}

/* -------------------------------------------- */
/*  Drawing                                     */
/* -------------------------------------------- */

export const STREET = 2.4;
export { F as furnitureItem };

function pattern(ctx, key, px) {
  const img = images[key];
  if ( !img ) return "#6b3a24";
  const p = ctx.createPattern(img, "repeat");
  p.setTransform(new DOMMatrix().scale((5 * px) / img.width));
  return p;
}

function drawItem(ctx, it, ox, oy, px, extra = {}) {
  const img = images[it.k];
  if ( !img ) return;
  const [nw, nh] = it.k.startsWith("tok:") ? [1, 1] : (ASSETS[it.k] ?? [1, 1]);
  const w = (it.w ?? nw) * px, h = (it.h ?? nh) * px;
  const x = (ox + it.x) * px, y = (oy + it.y) * px;
  ctx.save();
  ctx.globalAlpha = (extra.alpha ?? 1) * (it.alpha ?? 1);
  const dark = (it.dark ?? 1) * (extra.dark ?? 1);
  if ( dark !== 1 ) ctx.filter = `brightness(${dark})`;
  if ( it.shadow ) { ctx.shadowColor = "rgba(0,0,0,0.75)"; ctx.shadowBlur = px * 0.25; ctx.shadowOffsetX = px * 0.08; ctx.shadowOffsetY = px * 0.12; }
  ctx.translate(x + w / 2, y + h / 2);
  if ( it.rot ) ctx.rotate((it.rot * Math.PI) / 180);
  if ( it.flip ) ctx.scale(-1, 1);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
}

/** Thick red-stone walls around a rectangle, with a door gap. */
function drawWalls(ctx, r, px, { alpha = 1, door = "s", broken = false, sides = "nsew" } = {}) {
  const img = images.wallI;
  if ( !img ) return;
  const seg = (x, y, len, vertical) => {
    for ( let i = 0; i < len; i += 3 ) {
      const l = Math.min(3, len - i);
      ctx.save();
      ctx.globalAlpha = alpha;
      if ( vertical ) {
        ctx.translate((x) * px, (y + i) * px);
        ctx.rotate(Math.PI / 2);
        ctx.drawImage(img, 0, 0, img.width * (l / 3), img.height, 0, -px / 2, l * px, px);
      } else ctx.drawImage(img, 0, 0, img.width * (l / 3), img.height, (x + i) * px, (y - 0.5) * px, l * px, px);
      ctx.restore();
    }
  };
  const run = (x, y, len, vertical, gap) => {
    if ( gap === null ) return seg(x, y, len, vertical);
    seg(x, y, gap, vertical);
    if ( vertical ) seg(x, y + gap + 1, len - gap - 1, vertical); else seg(x + gap + 1, y, len - gap - 1, vertical);
  };
  const g = side => (side === door ? Math.floor((side === "n" || side === "s" ? r.w : r.h) / 2) : null);
  if ( sides.includes("n") ) run(r.x, r.y, r.w, false, g("n"));
  if ( sides.includes("s") ) run(r.x, r.y + r.h, r.w, false, g("s"));
  if ( sides.includes("w") ) run(r.x, r.y, r.h, true, g("w"));
  if ( sides.includes("e") ) run(r.x + r.w, r.y, r.h, true, g("e"));
  if ( broken ) {
    // A broken stretch of the south wall, its stones fallen into the yard.
    for ( const [dx, dy] of [[r.w - 2.4, r.h - 0.5], [r.w - 1.5, r.h - 0.3]] ) drawItem(ctx, { k: "rubble2", x: dx, y: dy, w: 1, h: 1 }, r.x, r.y, px, { alpha });
    for ( const [dx, dy] of [[r.w - 2.8, r.h + 0.6], [r.w - 1.9, r.h + 1.1], [r.w - 1.2, r.h + 0.5], [r.w - 3.3, r.h + 1.3]] ) drawItem(ctx, { k: "rubble", x: dx, y: dy, w: 0.9, h: 0.9 }, r.x, r.y, px);
  }
}

/** Which side a lot's door faces: toward the starting room. */
export function doorSide(lot, hall) {
  if ( !hall || lot.id === hall.id ) return "s";
  if ( lot.y + lot.h <= hall.y ) return "s";
  if ( lot.x + lot.w <= hall.x ) return "e";
  if ( lot.x >= hall.x + hall.w ) return "w";
  return "n";
}

/**
 * Draw the charter. scene: { view, owned, forSale, wall, gate, tower, grounds, cells, threats, collector, guards }.
 * All positions are plot squares; the view's corner is moved to the canvas origin. Returns glowing points.
 */
export function drawScene(ctx, scene, px) {
  const v = scene.view;
  const glows = [];
  ctx.save();
  ctx.clearRect(0, 0, v.w * px, v.h * px);
  ctx.translate(-v.x * px, -v.y * px);
  const o = scene.owned;
  const streetY = o.y + o.h;
  // Ground, and the street along the front.
  ctx.fillStyle = pattern(ctx, "groundRed", px); ctx.fillRect(v.x * px, v.y * px, v.w * px, (streetY - v.y) * px);
  ctx.fillStyle = pattern(ctx, "street", px); ctx.fillRect(v.x * px, streetY * px, v.w * px, (v.y + v.h - streetY) * px);
  // Land still for sale: darker, staked, with a sign.
  for ( const p of scene.forSale ?? [] ) {
    const r = p.rect;
    ctx.save(); ctx.fillStyle = "rgba(20,8,4,0.42)"; ctx.fillRect(r.x * px, r.y * px, r.w * px, r.h * px);
    ctx.setLineDash([px * 0.3, px * 0.2]); ctx.lineWidth = 2; ctx.strokeStyle = "rgba(240,220,170,0.55)"; ctx.strokeRect(r.x * px + 3, r.y * px + 3, r.w * px - 6, r.h * px - 6); ctx.restore();
    const sx = p.key === "west" ? o.x - 2.7 : p.key === "east" ? o.x + o.w + 0.4 : o.x + o.w / 2 - 1.2, sy = p.key === "back" ? o.y - 2.3 : o.y + o.h / 2 - 0.6;
    drawItem(ctx, { k: "sign", x: sx, y: sy, w: 2.4, h: 1.2, shadow: true }, 0, 0, px);
    for ( const [dx, dy] of [[0, -1.6], [0, 1.8], [1.6, 0]] ) drawItem(ctx, { k: "stake", x: sx + 0.8 + (p.key === "back" ? dy : dx), y: sy + (p.key === "back" ? dx : dy), w: 0.7, h: 0.7 }, 0, 0, px);
  }
  // Grounds features in the yard (drawn before rooms and walls).
  const slots = groundSlots(o);
  for ( const g of scene.grounds ?? [] ) {
    const at = slots[g];
    if ( !at ) continue;
    if ( g === "garden" ) {
      ctx.save(); ctx.fillStyle = pattern(ctx, "soil", px); ctx.beginPath(); ctx.roundRect(at.x * px, at.y * px, at.w * px, at.h * px, px * 0.3); ctx.fill(); ctx.restore();
      for ( let i = 0; i < Math.floor(at.w - 0.4); i++ ) for ( let j = 0; j < 2; j++ ) drawItem(ctx, { k: (i + j) % 3 ? "cabbage" : "artichoke", x: at.x + 0.3 + i, y: at.y + 0.15 + j * 0.9, w: 0.8, h: 0.8 }, 0, 0, px);
    }
    if ( g === "well" ) drawItem(ctx, { k: "well", x: at.x, y: at.y, w: 1.8, h: 1.8 }, 0, 0, px);
    if ( g === "shrine" ) { drawItem(ctx, { k: "altar", x: at.x, y: at.y + 0.4, w: 2, h: 1 }, 0, 0, px); drawItem(ctx, { k: "lamp", x: at.x - 0.6, y: at.y, w: 0.7, h: 0.7 }, 0, 0, px); drawItem(ctx, { k: "lamp", x: at.x + 2, y: at.y, w: 0.7, h: 0.7 }, 0, 0, px); }
    if ( g === "training" ) { drawItem(ctx, { k: "dummy", x: at.x, y: at.y, w: 0.9, h: 0.9 }, 0, 0, px); drawItem(ctx, { k: "dummy", x: at.x + 1.2, y: at.y + 0.6, w: 0.9, h: 0.9 }, 0, 0, px); drawItem(ctx, { k: "target", x: at.x + 2.4, y: at.y, w: 0.9, h: 0.9 }, 0, 0, px); drawItem(ctx, { k: "rack", x: at.x + 3.3, y: at.y, w: 0.6, h: 1.4 }, 0, 0, px); }
  }
  const hall = scene.cells.find(c => c.lot.id === "hall")?.lot;
  for ( const cell of scene.cells ) drawCell(ctx, cell, scene, px, hall, glows);
  // The boundary: palisade or stone wall, the gate and the tower.
  drawBoundary(ctx, scene, px, glows);
  for ( const th of scene.threats ?? [] ) drawThreat(ctx, th, scene, px, glows);
  // Guards with no room stand inside the gate.
  (scene.guards ?? []).forEach((t, i) => drawItem(ctx, { k: `tok:${t in TOKENS ? t : "orc"}`, x: o.x + o.w / 2 + (i % 2 ? 0.8 : -1.8) + Math.floor(i / 2) * 1.1 * (i % 2 ? 1 : -1), y: o.y + o.h - 2.4, w: 1, h: 1 }, 0, 0, px));
  if ( scene.collector ) drawItem(ctx, { k: "tok:collector", x: o.x + o.w / 2 + 0.2, y: streetY + 0.5, w: 1, h: 1 }, 0, 0, px);
  ctx.restore();
  return glows;
}

/** Where the yard features go, along the front of the owned area. */
export function groundSlots(o) {
  const y = o.y + o.h - 2.9;
  return { garden: { x: o.x + 2.2, y, w: 5.2, h: 1.9 }, well: { x: o.x + 8.8, y: y + 0.05 }, shrine: { x: o.x + o.w - 9.4, y: y + 0.1 },
    training: { x: o.x + o.w - 6.8, y: y + 0.1 } };
}

function drawCell(ctx, cell, scene, px, hall, glows) {
  const { lot, room, state } = cell;
  if ( !room ) return drawLot(ctx, lot, px);
  const t = ROOM_TYPES[cell.type] ?? ROOM_TYPES.other;
  if ( state === "planned" ) return drawPlanned(ctx, lot, px);
  const building = state === "building";
  const floor = cell.style?.floor || t.floor;
  ctx.save(); ctx.globalAlpha = building ? 0.5 : 1;
  ctx.fillStyle = pattern(ctx, floor, px);
  if ( t.dark && !cell.style?.floor ) ctx.filter = `brightness(${t.dark})`;
  if ( t.open ) { ctx.beginPath(); ctx.roundRect(lot.x * px + 4, lot.y * px + 4, lot.w * px - 8, lot.h * px - 8, px * 0.6); ctx.fill(); }
  else ctx.fillRect(lot.x * px, lot.y * px, lot.w * px, lot.h * px);
  ctx.restore();
  if ( building ) {
    for ( const it of [F("lumber", 0.4, lot.h - 1.2, 3, 1), F("wheelbarrow", lot.w - 1.5, 0.4, 1, 2), F("firewood", 0.4, 0.4, 2.4, 0.8), F("ladder", lot.w / 2, lot.h / 2 - 1, 1, 2, { rot: 30 })] ) drawItem(ctx, it, lot.x, lot.y, px);
  } else {
    // A room on two joined lots is furnished as two halves (the tier extras and theme once, in the first).
    const halves = cell.halves?.length ? cell.halves : [{ x: lot.x, y: lot.y, w: lot.w, h: lot.h }];
    halves.forEach((half, i) => {
      const style = i ? { ...(cell.style ?? {}), theme: "" } : (cell.style ?? {});
      for ( const it of furnish(cell.type, half.w, half.h, { tier: i ? Math.min(2, cell.tier ?? 1) : (cell.tier ?? 1), style }) ) {
        drawItem(ctx, it, half.x, half.y, px, { dark: state === "seized" ? 0.55 : 1 });
        const [nw, nh] = it.k.startsWith("tok:") ? [1, 1] : (ASSETS[it.k] ?? [1, 1]);
        if ( (GLOW.has(it.k) || it.k === "forgeBig") && state !== "seized" ) glows.push({ x: half.x + it.x + (it.w ?? nw) / 2, y: half.y + it.y + (it.h ?? nh) / 2, r: it.k.startsWith("forge") ? 2.2 : 1.5 });
      }
    });
  }
  if ( t.open ) for ( const [dx, dy] of [[-0.4, -0.4], [lot.w - 0.6, -0.4], [-0.4, lot.h - 0.6], [lot.w - 0.6, lot.h - 0.6]] ) drawItem(ctx, { k: "spike", x: dx, y: dy, w: 1, h: 1 }, lot.x, lot.y, px);
  else drawWalls(ctx, lot, px, { alpha: building ? 0.55 : 1, door: doorSide(lot, hall), broken: state === "rundown" });
  if ( state === "damaged" || state === "seized" ) {
    ctx.fillStyle = state === "seized" ? "rgba(70,0,0,0.32)" : "rgba(0,0,0,0.22)";
    ctx.fillRect(lot.x * px, lot.y * px, lot.w * px, lot.h * px);
    const bits = state === "seized" ? [F("chains", lot.w / 2 - 0.5, lot.h / 2 - 0.5, 1, 1)] : [F("rubble", 1, 1.2, 0.9, 0.9), F("rubble2", lot.w - 2, lot.h - 1.8, 1, 1), F("debris", lot.w / 2, 1, 1, 2, { rot: 60 }), F("web", 0, 0, 1, 1)];
    for ( const it of bits ) drawItem(ctx, it, lot.x, lot.y, px);
  }
  (cell.people ?? []).forEach((p, i) => drawItem(ctx, { k: `tok:${p.token in TOKENS ? p.token : "orc"}`, x: 1.2 + (i % 4) * 1.4, y: lot.h - 1.9 - Math.floor(i / 4) * 1.1, w: 1, h: 1 }, lot.x, lot.y, px));
}

function drawBoundary(ctx, scene, px, glows) {
  const o = scene.owned;
  const gateX = o.x + o.w / 2 - 1.5, gateW = 3, front = o.y + o.h - 1;
  if ( scene.wall === "stone" ) {
    drawWalls(ctx, { x: o.x, y: o.y, w: o.w, h: o.h - 0.6 }, px, { door: "none", sides: "new" });
    const seg = (x0, x1) => { for ( let x = x0; x < x1; x += 3 ) drawWalls(ctx, { x, y: o.y + o.h - 0.6, w: Math.min(3, x1 - x), h: 0 }, px, { door: "none", sides: "n" }); };
    seg(o.x, gateX); seg(gateX + gateW, o.x + o.w);
  } else {
    drawWalls(ctx, { x: o.x, y: o.y, w: o.w, h: o.h - 0.6 }, px, { door: "none", sides: "new", alpha: 1 });
    for ( let x = o.x + 0.2; x < o.x + o.w - 0.2; x += 4 ) {
      if ( x + 4 > gateX && x < gateX + gateW ) continue;
      drawItem(ctx, { k: "pal4", x, y: front, w: Math.min(4, o.x + o.w - 0.2 - x), h: 1 }, 0, 0, px);
    }
  }
  if ( scene.gate ) {
    drawItem(ctx, { k: "gate", x: gateX + 0.5, y: front, w: 2, h: 1 }, 0, 0, px);
    for ( const x of [gateX - 0.2, gateX + gateW - 0.6] ) drawItem(ctx, { k: "lamp", x, y: front - 0.9, w: 0.8, h: 0.8 }, 0, 0, px);
  }
  for ( const x of [gateX - 0.5, gateX + gateW - 0.5] ) drawItem(ctx, { k: "spike", x, y: front, w: 1, h: 1 }, 0, 0, px);
  if ( scene.tower ) {
    const tx = o.x + o.w - 3.1, ty = o.y + o.h - 3.3;
    drawItem(ctx, { k: "platform", x: tx, y: ty, w: 3, h: 3, shadow: true }, 0, 0, px);
    drawItem(ctx, { k: "brazier", x: tx + 0.95, y: ty + 0.95, w: 1.1, h: 1.1 }, 0, 0, px);
    drawItem(ctx, { k: "ladder", x: tx - 0.7, y: ty + 0.9, w: 0.8, h: 1.6 }, 0, 0, px);
    drawItem(ctx, { k: scene.towerBanner ?? "bannerM", x: tx + 0.5, y: ty - 0.4, w: 2, h: 0.8 }, 0, 0, px);
    glows.push({ x: tx + 1.5, y: ty + 1.5, r: 2.2 });
  }
}

function drawLot(ctx, lot, px) {
  ctx.save();
  ctx.fillStyle = "rgba(240,210,150,0.06)";
  ctx.fillRect(lot.x * px, lot.y * px, lot.w * px, lot.h * px);
  ctx.setLineDash([px * 0.25, px * 0.18]); ctx.lineWidth = 2; ctx.strokeStyle = "rgba(240,220,170,0.6)";
  ctx.strokeRect(lot.x * px + 3, lot.y * px + 3, lot.w * px - 6, lot.h * px - 6);
  ctx.restore();
  for ( const [dx, dy] of [[-0.3, -0.3], [lot.w - 0.5, -0.3], [-0.3, lot.h - 0.5], [lot.w - 0.5, lot.h - 0.5]] ) drawItem(ctx, { k: "stake", x: dx, y: dy, w: 0.8, h: 0.8 }, lot.x, lot.y, px);
}

function drawPlanned(ctx, lot, px) {
  ctx.save();
  ctx.fillStyle = "rgba(70,110,170,0.16)"; ctx.fillRect(lot.x * px, lot.y * px, lot.w * px, lot.h * px);
  ctx.setLineDash([px * 0.3, px * 0.15]); ctx.lineWidth = 2.5; ctx.strokeStyle = "rgba(210,228,255,0.85)";
  ctx.strokeRect(lot.x * px + 3, lot.y * px + 3, lot.w * px - 6, lot.h * px - 6);
  ctx.restore();
  drawItem(ctx, { k: "map", x: lot.w / 2 - 1.2, y: lot.h / 2 - 0.6, w: 2.4, h: 1.2 }, lot.x, lot.y, px);
  for ( const [dx, dy] of [[-0.3, -0.3], [lot.w - 0.5, -0.3], [-0.3, lot.h - 0.5], [lot.w - 0.5, lot.h - 0.5]] ) drawItem(ctx, { k: "stake", x: dx, y: dy, w: 0.8, h: 0.8 }, lot.x, lot.y, px);
}

function drawThreat(ctx, th, scene, px, glows) {
  const o = scene.owned, plot = { w: o.x + o.w, h: o.y + o.h, x: o.x };
  const frac = th.size ? th.value / th.size : 0;
  if ( frac <= 0 ) return;
  const lot = th.roomId ? scene.cells.find(c => c.room?.id === th.roomId)?.lot : null;
  if ( th.kind === "raid" ) {
    const n = Math.max(1, Math.ceil(frac * 4));
    for ( let i = 0; i < n; i++ ) drawItem(ctx, { k: "tok:raider", x: o.x + 1.5 + i * 1.3, y: plot.h + 0.4 + (i % 2) * 0.6, w: 1.1, h: 1.1, rot: 15 * i }, 0, 0, px);
  } else if ( th.kind === "thieves" ) {
    const at = lot ? { x: lot.x + lot.w - 1.2, y: lot.y + lot.h + 0.2 } : { x: plot.w - 3, y: plot.h - 2.2 };
    drawItem(ctx, { k: "tok:thief", x: at.x, y: at.y, w: 1, h: 1 }, 0, 0, px);
  } else if ( th.kind === "blight" ) {
    const cx = lot ? lot.x + lot.w * 0.75 : plot.w - 1.5, cy = lot ? lot.y + lot.h * 0.75 : plot.h - 2;
    const r = (lot ? Math.max(lot.w, lot.h) * 0.6 : 7) * Math.max(0.25, frac);
    const g = ctx.createRadialGradient(cx * px, cy * px, 0, cx * px, cy * px, r * px);
    g.addColorStop(0, "rgba(120,40,160,0.65)"); g.addColorStop(0.6, "rgba(110,30,150,0.35)"); g.addColorStop(1, "rgba(100,20,140,0)");
    ctx.fillStyle = g; ctx.fillRect((cx - r) * px, (cy - r) * px, 2 * r * px, 2 * r * px);
  } else if ( th.kind === "fire" && lot ) {
    for ( const [dx, dy] of [[1, 1], [lot.w - 2, lot.h / 2], [lot.w / 2, lot.h - 1.6]].slice(0, Math.ceil(frac * 3)) ) {
      drawItem(ctx, { k: "campfire", x: dx, y: dy, w: 1.2, h: 1.2 }, lot.x, lot.y, px);
      glows.push({ x: lot.x + dx + 0.6, y: lot.y + dy + 0.6, r: 2 });
    }
  } else if ( th.kind === "collapse" && lot ) {
    for ( const [dx, dy] of [[1, 1], [lot.w - 2, 1.5], [2, lot.h - 1.5], [lot.w / 2, lot.h / 2]].slice(0, Math.ceil(frac * 4)) ) drawItem(ctx, { k: "rubble", x: dx, y: dy, w: 1, h: 1 }, lot.x, lot.y, px);
  }
}

/** Labels and highlights, drawn on top every frame. */
export function drawOverlay(ctx, scene, px, { hover, selected, labels, glows, t }) {
  const v = scene.view;
  ctx.save();
  ctx.translate(-v.x * px, -v.y * px);
  for ( const g of glows ?? [] ) {
    const a = 0.16 + 0.07 * Math.sin(t / 180 + g.x * 3 + g.y);
    const grad = ctx.createRadialGradient(g.x * px, g.y * px, 0, g.x * px, g.y * px, g.r * px);
    grad.addColorStop(0, `rgba(255,170,70,${a})`); grad.addColorStop(1, "rgba(255,140,40,0)");
    ctx.fillStyle = grad; ctx.fillRect((g.x - g.r) * px, (g.y - g.r) * px, 2 * g.r * px, 2 * g.r * px);
  }
  const areas = [...scene.cells.map(c => ({ id: c.lot.id, rect: c.lot, label: c.label, color: c.labelColor, progress: c.progress })),
    ...(scene.forSale ?? []).map(p => ({ id: `parcel:${p.key}`, rect: clip(p.rect, v), label: p.short ?? p.label, color: "#ffcf7a", vertical: p.key !== "back" }))];
  for ( const a of areas ) {
    const r = a.rect;
    const isSel = selected === a.id, isHover = hover === a.id;
    if ( isSel || isHover ) {
      ctx.save(); ctx.lineWidth = isSel ? 4 : 2.5; ctx.strokeStyle = isSel ? "#f2c14e" : "rgba(242,193,78,0.7)";
      ctx.strokeRect(r.x * px + 2, r.y * px + 2, r.w * px - 4, r.h * px - 4); ctx.restore();
    }
    if ( labels || isSel || isHover ) plate(ctx, (r.x + r.w / 2) * px, (a.vertical ? r.y + r.h / 2 + 1.2 : r.y + 0.25) * px, a.label, a.color, px);
    if ( a.progress ) {
      const x = r.x * px + 6, y = (r.y + r.h) * px - 10, w = r.w * px - 12;
      ctx.fillStyle = "#1e1510"; ctx.fillRect(x, y, w, 7);
      ctx.fillStyle = "#e0a83a"; ctx.fillRect(x + 1, y + 1, (w - 2) * a.progress.pct / 100, 5);
    }
  }
  if ( labels && scene.groundLabels ) {
    const slots = groundSlots(scene.owned);
    for ( const g of scene.grounds ?? [] ) { const at = slots[g]; if ( at ) plate(ctx, (at.x + (at.w ?? 2) / 2) * px, (at.y + (at.h ?? 2) - 0.1) * px, scene.groundLabels[g], "#e9d3a4", px); }
  }
  if ( scene.collector && labels ) plate(ctx, (scene.owned.x + scene.owned.w / 2 + 0.7) * px, (scene.owned.y + scene.owned.h + 1.6) * px, "The tax collector", "#ffcf7a", px);
  ctx.restore();
}

/** The part of a rectangle inside the view. */
function clip(r, v) {
  const x0 = Math.max(r.x, v.x), y0 = Math.max(r.y, v.y), x1 = Math.min(r.x + r.w, v.x + v.w), y1 = Math.min(r.y + r.h, v.y + v.h);
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}
export { clip as clipRect };

function plate(ctx, x, y, text, color = "#f6e7c8", px) {
  if ( !text ) return;
  ctx.save();
  ctx.font = `bold ${Math.round(px * 0.3)}px Georgia, serif`;
  const w = ctx.measureText(text).width + px * 0.4, h = px * 0.46;
  ctx.fillStyle = "rgba(30,21,16,0.85)"; ctx.strokeStyle = "#a8742f"; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y, w, h, 5); ctx.fill(); ctx.stroke();
  ctx.fillStyle = color; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + h / 2 + 1);
  ctx.restore();
}

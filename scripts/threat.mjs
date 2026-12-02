/**
 * The spreading threat's name, from Campaign Atlas 0.14's campaign features ("Blight" in the WoW world; Corruption,
 * Shadow… elsewhere; or switched off). Without the Atlas, or with an older one, it is Corruption, switched on.
 */
// Generically the threat is Corruption (without the Atlas, or with one older than 0.14).
const LEVELS = ["None", "Tainted", "Festering", "Spreading", "Rampant", "Consumed"];
const DEFAULT = { on: true, name: "Corruption", adjective: "Corrupted", names: LEVELS, noun: "corruption" };

export function threat() {
  try {
    // House Rules Engine's "A spreading threat" rule first, then the Atlas (0.14), then the default.
    const h = game.modules.get("house-rules-engine");
    const ht = h?.active ? h.api?.threat?.() : null;
    if ( ht ) return { ...DEFAULT, ...ht };
    const a = game.modules.get("campaign-atlas");
    const b = a?.active ? a.api?.features?.()?.blight : null;
    return b ? { ...DEFAULT, ...b, noun: String(b.name).toLowerCase() } : DEFAULT;
  } catch(err) { return DEFAULT; }
}

/** Reword fixed text that names the blight to use the world's own name for it. */
export function tt(text) {
  const t = threat();
  if ( t.name === "Blight" && t.adjective === "Blighted" ) return text;
  const adj = t.adjective;
  return String(text ?? "")
    .replace(/\bBlighted\b/g, adj).replace(/\bblighted\b/g, adj.toLowerCase())
    .replace(/\bBlight\b/g, t.name).replace(/\bblight\b/g, t.noun);
}

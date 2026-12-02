/**
 * The Charter House drawn as a clean floor plan (0.12.0, "Campaign-Agnostic Pass - Design.md", step 3): rooms as
 * shapes with an icon, a name and their state; the yard (herb garden, well, shrine, training yard, watchtower); the
 * wall and gate with the charter's banner; land for sale; threats and hirelings as badges. Drawn in SVG from the
 * Charter House's scene, in the world's building style, light or dark to follow the player's look.
 *
 * Everything clickable carries data-hit: a lot id, "parcel:<key>" or "garden".
 */
import * as L from "./logic.mjs";
import { tt } from "./threat.mjs";
import { esc } from "./store.mjs";

/** An icon for each kind of room. */
export const ROOM_ICONS = { hall: "fa-fire-flame-curved", rundown: "fa-house-chimney-crack", kitchen: "fa-utensils", larder: "fa-drumstick-bite", forge: "fa-hammer",
  alchemy: "fa-flask", tannery: "fa-scissors", infirmary: "fa-kit-medical", barracks: "fa-people-group", trophy: "fa-trophy", stable: "fa-horse", vault: "fa-vault",
  wartable: "fa-chess-knight", bedrooms: "fa-bed", storeroom: "fa-boxes-stacked", courtyard: "fa-tree", parlor: "fa-couch", other: "fa-door-open" };
const THREAT_ICONS = { raid: "fa-skull-crossbones", thieves: "fa-mask", blight: "fa-virus", fire: "fa-fire", collapse: "fa-house-crack", other: "fa-triangle-exclamation" };
const BED_COLOURS = { growing: "#5f8f3e", ripe: "#9bc53d", empty: "#6b4a2c", spoiled: "#5a4a40" };

/** Where the yard's features stand on the base plot (squares). The gate is in the middle of the front wall. */
const GATE_X = 13;
const YARD = { garden: { x: 0.7, y: 11.75 }, well: { x: 9.3, y: 12.35 }, shrine: { x: 17.0, y: 11.45 }, training: { x: 19.6, y: 11.45 } };

/** Initials for a name ("Mossa Brightleaf" → "MB"). */
const initials = name => String(name ?? "?").split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join("") || "?";

/** A Font Awesome icon in the plan, centred at x,y and `size` squares tall. */
function fa(name, x, y, size, fill) {
  // Drawn at 20px and scaled down: Chromium paints sub-pixel font sizes in a foreignObject out of place.
  const k = size / 20;
  return `<g transform="translate(${x - size} ${y - size}) scale(${k})" style="pointer-events:none"><foreignObject width="40" height="40" style="overflow:visible"><div xmlns="http://www.w3.org/1999/xhtml" style="width:40px;height:40px;display:flex;align-items:center;justify-content:center;font-size:20px;line-height:1;color:${fill}"><i class="fa-solid ${name}"></i></div></foreignObject></g>`;
}

/** A red tag with an icon and a few words, its top-left at x,y. */
function tag(x, y, icon, text, fill = "#c53131") {
  const w = 0.95 + String(text).length * 0.21;
  return `<g style="pointer-events:none"><rect x="${x}" y="${y}" width="${w}" height="0.7" rx="0.35" fill="${fill}"/>${fa(icon, x + 0.36, y + 0.35, 0.4, "#fff")}
    <text x="${x + 0.68}" y="${y + 0.36}" font-size="0.38" fill="#fff" dominant-baseline="central">${esc(text)}</text></g>`;
}

/**
 * The plan as SVG markup.
 * @param scene   the Charter House's scene (#buildScene)
 * @param opts    { light, selected, gm }
 */
export function planSVG(scene, { light = false, selected = null, gm = false } = {}) {
  const c = scene.c, v = scene.view, o = scene.owned;
  const look = L.planLook(c.look);
  const S = L.PLAN_STYLES[look.style];
  const col = k => S[light ? `${k}L` : k];
  const banner = /^#[0-9a-f]{6}$/i.test(String(c.crestColor ?? "")) ? c.crestColor : "#8a1c1c";
  const text = light ? "#1b1b1b" : "#f1ece3", onFloor = light ? "#1b1b1b" : "#ffffff", muted = light ? "#5c5a56" : "#c8bfae";
  const halo = light ? "#1b6fd1" : "#9fd0ff";
  const wall = col("wall"), floor = col("floor"), ground = col("ground");
  const front = o.y + o.h;
  const hasBg = !!look.bg;
  let s = `<defs>
    <pattern id="ch-hatch" width="0.6" height="0.6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="0.6" height="0.6" fill="${floor}" opacity="0.55"/><line x1="0" y1="0" x2="0" y2="0.6" stroke="${wall}" stroke-width="0.12" opacity="0.7"/></pattern>
    <pattern id="ch-grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" stroke="${text}" stroke-opacity="0.07" stroke-width="0.04"/></pattern>
    <pattern id="ch-sale" width="0.8" height="0.8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="0.8" stroke="${text}" stroke-opacity="0.14" stroke-width="0.25"/></pattern>
  </defs>`;
  // The ground, or the GM's own background image under everything.
  if ( hasBg ) s += `<image href="${esc(look.bg)}" x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" preserveAspectRatio="xMidYMid slice"/>`;
  else s += `<rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="${ground}"/><rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="url(#ch-grid)"/>`;
  // Land for sale.
  for ( const p of scene.forSale ?? [] ) {
    const r = clip(p.rect, v);
    if ( r.w <= 0 || r.h <= 0 ) continue;
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2, vertical = r.w < r.h;
    s += `<g data-hit="parcel:${p.key}">${selected === `parcel:${p.key}` ? `<rect x="${r.x + 0.05}" y="${r.y + 0.05}" width="${r.w - 0.1}" height="${r.h - 0.1}" fill="none" stroke="${halo}" stroke-width="0.14"/>` : ""}
      <rect class="shape" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="url(#ch-sale)" stroke="${text}" stroke-opacity="0.35" stroke-width="0.06" stroke-dasharray="0.3 0.25"/>
      <text x="${cx}" y="${cy}" font-size="0.6" fill="${text}" fill-opacity="0.8" text-anchor="middle" dominant-baseline="central" ${vertical ? `transform="rotate(-90 ${cx} ${cy})"` : ""}>${esc(p.short)}</text></g>`;
  }
  // The street along the front.
  s += `<rect x="${v.x}" y="${front}" width="${v.w}" height="${v.y + v.h - front}" fill="${col("street")}"/>`;
  if ( look.street ) s += `<text x="${GATE_X - 7}" y="${front + 1.6}" font-size="0.6" fill="${text}" fill-opacity="0.6" text-anchor="middle">${esc(look.street)}</text>`;
  // The wall: a palisade (dashed) or a stone wall (solid, doubled).
  if ( scene.wall === "stone" ) s += `<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" fill="none" stroke="${wall}" stroke-width="0.45"/><rect x="${o.x + 0.3}" y="${o.y + 0.3}" width="${o.w - 0.6}" height="${o.h - 0.6}" fill="none" stroke="${wall}" stroke-opacity="0.45" stroke-width="0.08"/>`;
  else s += `<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" fill="none" stroke="${wall}" stroke-width="0.35" stroke-dasharray="0.5 0.18"/>`;
  // The gate: a gap with two posts and two doors (iron-bound once fortified), labelled.
  const gx = GATE_X - 1.6;
  s += `<rect x="${gx + 0.4}" y="${front - 0.4}" width="2.4" height="0.8" fill="${hasBg ? "transparent" : ground}"/>
    <rect x="${gx}" y="${front - 0.75}" width="0.6" height="1.5" rx="0.1" fill="${wall}"/><rect x="${gx + 2.6}" y="${front - 0.75}" width="0.6" height="1.5" rx="0.1" fill="${wall}"/>
    <path d="M${gx + 0.65} ${front} L${gx + 1.3} ${front - 0.65} M${gx + 2.55} ${front} L${gx + 1.9} ${front - 0.65}" stroke="${scene.gate ? "#6d6f73" : floor}" stroke-width="${scene.gate ? 0.38 : 0.3}" stroke-linecap="round"/>
    <rect x="${GATE_X - 0.95}" y="${front - 1.55}" width="1.9" height="0.62" rx="0.31" fill="${hasBg ? (light ? "#fff" : "#000") : ground}" fill-opacity="${hasBg ? 0.6 : 1}" stroke="${text}" stroke-opacity="0.35" stroke-width="0.04"/>
    <text x="${GATE_X}" y="${front - 1.23}" font-size="0.42" font-weight="700" fill="${text}" text-anchor="middle" dominant-baseline="central">${scene.gate ? "Gate ✦" : "Gate"}</text>`;
  // The charter's banner on a pole beside the gate, with its emblem (or its crest image).
  const emblem = look.emblem === "crest" && c.crest ? `<image href="${esc(c.crest)}" x="0.32" y="0.3" width="1.1" height="1.1" preserveAspectRatio="xMidYMid meet"/>` : fa(look.emblem === "crest" ? "fa-crown" : look.emblem, 0.87, 0.95, 0.55, "#fff");
  s += `<g transform="translate(${GATE_X + 2.0} ${front - 2.8})" style="pointer-events:none"><rect x="0" y="0" width="0.12" height="3.1" fill="${wall}"/>
    <path d="M0.12 0.15 h1.5 v1.6 l-0.75 0.45 l-0.75 -0.45 z" fill="${banner}" stroke="${wall}" stroke-width="0.05"/>${emblem}</g>`;
  // The yard.
  const grounds = new Set(scene.grounds ?? []);
  const label = (x, y, t) => `<text x="${x}" y="${y}" font-size="0.42" fill="${muted}" text-anchor="middle" style="pointer-events:none">${esc(t)}</text>`;
  if ( grounds.has("well") ) {
    const w = YARD.well;
    s += `<g style="pointer-events:none"><circle cx="${w.x}" cy="${w.y}" r="0.65" fill="${wall}"/><circle cx="${w.x}" cy="${w.y}" r="0.42" fill="#3f86c4"/><circle cx="${w.x - 0.14}" cy="${w.y - 0.12}" r="0.1" fill="#bfe1ff" opacity="0.8"/></g>${label(w.x, w.y + 1.05, "Well")}`;
  }
  if ( grounds.has("shrine") ) {
    const p = YARD.shrine;
    s += `<rect x="${p.x}" y="${p.y}" width="2" height="1.4" rx="0.2" fill="${floor}" stroke="${wall}" stroke-width="0.1"/>${fa("fa-place-of-worship", p.x + 1, p.y + 0.7, 0.5, onFloor)}${label(p.x + 1, p.y + 1.95, "Shrine")}`;
  }
  if ( grounds.has("training") ) {
    const p = YARD.training;
    s += `<rect x="${p.x}" y="${p.y}" width="3.2" height="1.4" rx="0.2" fill="${ground}" fill-opacity="0.5" stroke="${wall}" stroke-width="0.08" stroke-dasharray="0.25 0.15"/>
      ${fa("fa-bullseye", p.x + 0.8, p.y + 0.7, 0.45, text)}${fa("fa-person", p.x + 1.7, p.y + 0.7, 0.45, text)}${fa("fa-bullseye", p.x + 2.5, p.y + 0.7, 0.45, text)}${label(p.x + 1.6, p.y + 1.95, "Training yard")}`;
  }
  if ( scene.tower ) {
    const tx = o.x + o.w - 1.2, ty = front - 1.2;
    s += `<circle cx="${tx}" cy="${ty}" r="1.05" fill="${floor}" stroke="${wall}" stroke-width="0.25"/>${fa("fa-tower-observation", tx, ty, 0.6, onFloor)}${label(tx - 0.2, ty - 1.35, "Watchtower")}`;
  }
  if ( grounds.has("garden") ) s += gardenSVG(scene, { selected, wall, muted, halo });
  // Rooms and empty lots.
  for ( const cell of scene.cells ) s += cell.room ? roomSVG(cell, scene, { light, selected, wall, floor, text, onFloor, halo, banner, font: S.font, bg: hasBg }) : lotSVG(cell, { selected, text, halo, gm, wash: hasBg ? (light ? "#fff" : "#000") : null });
  // Along the street: raiders, threats to the whole charter, the tax collector. Guards stand by the gate.
  let sx = GATE_X + 4.2;
  const sy = front + 0.85;
  for ( const t of scene.threats ?? [] ) {
    if ( t.roomId && scene.cells.some(cl => cl.room?.id === t.roomId) ) continue;
    const words = `${tt(t.kind === "other" ? t.name : (THREAT_NAMES[t.kind] ?? t.name))} ${t.value}/${t.size}`;
    s += tag(sx, sy, THREAT_ICONS[t.kind] ?? THREAT_ICONS.other, words);
    sx += 1.25 + words.length * 0.21;
  }
  if ( scene.collector ) s += tag(sx, sy, "fa-user-tie", "The tax collector", "#a8651a");
  (scene.guardNames ?? []).forEach((n, i) => { s += person(GATE_X - 2.3 - i * 0.75, front + 0.95, n, banner); });
  return `<svg class="ch-plan" viewBox="${v.x} ${v.y} ${v.w} ${v.h}" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">${s}</svg>`;
}
const THREAT_NAMES = { raid: "Raiders", thieves: "Thieves", blight: "Blight", fire: "Fire", collapse: "Collapse" };

/** A hireling as a small circle with initials (the name as its tooltip). */
function person(x, y, name, fill) {
  return `<g><title>${esc(name)}</title><circle cx="${x}" cy="${y}" r="0.32" fill="${fill}" stroke="#fff" stroke-width="0.05"/><text x="${x}" y="${y + 0.01}" font-size="0.28" fill="#fff" text-anchor="middle" dominant-baseline="central">${esc(initials(name))}</text></g>`;
}

function lotSVG(cell, { selected, text, halo, gm, wash }) {
  const l = cell.lot, cx = l.x + l.w / 2, cy = l.y + l.h / 2;
  return `<g data-hit="${esc(l.id)}">${selected === l.id ? `<rect x="${l.x - 0.05}" y="${l.y - 0.05}" width="${l.w + 0.1}" height="${l.h + 0.1}" rx="0.3" fill="none" stroke="${halo}" stroke-width="0.14"/>` : ""}
    <rect class="shape" x="${l.x + 0.15}" y="${l.y + 0.15}" width="${l.w - 0.3}" height="${l.h - 0.3}" rx="0.25" fill="${wash ?? text}" fill-opacity="${wash ? 0.5 : 0.04}" stroke="${text}" stroke-opacity="0.45" stroke-width="0.07" stroke-dasharray="0.25 0.2"/>
    ${fa("fa-plus", cx, cy - 0.6, 0.75, text)}<text x="${cx}" y="${cy + 0.75}" font-size="0.5" fill="${text}" fill-opacity="0.8" text-anchor="middle">${gm ? "Build here" : "Empty lot"}</text></g>`;
}

function roomSVG(cell, scene, k) {
  const ext = !!cell.room.extensionOf;
  const l = cell.lot;
  const x = l.x + 0.15, y = l.y + 0.15, w = l.w - 0.3, h = l.h - 0.3, cx = l.x + l.w / 2, cy = l.y + l.h / 2;
  const st = ext ? "building" : cell.state;
  const hitId = ext ? (scene.cells.find(q => q.room?.id === cell.room.extensionOf)?.lot.id ?? l.id) : l.id;
  const planned = st === "planned";
  const fill = st === "building" ? "url(#ch-hatch)" : planned ? "none" : k.floor;
  const ink = planned ? k.text : k.onFloor;
  const name = ext ? `${cell.room.label ?? "Room"}: extending` : (cell.room.label || "Room");
  const sub = ext ? "Being built"
    : st === "ready" ? `Tier ${cell.tier}` : st === "building" ? (cell.progress ? `Being built · ${cell.progress.days} of ${cell.progress.total} days` : "Being built")
    : st === "planned" ? "Planned" : st === "damaged" ? "Needs repairs" : st === "seized" ? "Seized for unpaid dues" : st === "rundown" ? "One run-down room" : st;
  const icon = ROOM_ICONS[cell.type] ?? ROOM_ICONS.other;
  const sel = k.selected === hitId;
  let g = `<g data-hit="${esc(hitId)}">`;
  if ( sel ) g += `<rect x="${x - 0.22}" y="${y - 0.22}" width="${w + 0.44}" height="${h + 0.44}" rx="0.3" fill="none" stroke="${k.halo}" stroke-width="0.14"/>`;
  g += `<rect class="shape" x="${x}" y="${y}" width="${w}" height="${h}" rx="0.15" fill="${fill}" fill-opacity="${planned ? 0 : (k.bg ? 0.85 : 0.92)}"
    stroke="${st === "damaged" ? "#e2463e" : k.wall}" stroke-width="${planned ? 0.1 : 0.28}" ${planned ? `stroke-dasharray="0.35 0.22"` : ""}/>`;
  if ( st === "rundown" ) g += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="0.15" fill="#000" fill-opacity="0.22"/>`;
  if ( st === "seized" ) g += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#000" fill-opacity="0.45"/>`;
  // The spreading threat creeping into the room.
  const blight = (scene.threats ?? []).find(t => t.kind === "blight" && t.roomId === cell.room.id && t.value > 0);
  if ( blight ) g += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="0.15" fill="#7a2fa0" fill-opacity="${(0.12 + 0.4 * blight.value / Math.max(1, blight.size)).toFixed(2)}"/>`;
  const small = h < 3.2;
  g += `<rect x="${cx - 0.75}" y="${cy - (small ? 1.35 : 1.55)}" width="1.5" height="1.5" rx="0.35" fill="${planned ? "none" : (k.light ? "rgba(255,255,255,.55)" : "rgba(0,0,0,.25)")}" stroke="${k.text}" stroke-opacity="${planned ? 0.5 : 0}" stroke-width="0.06"/>
    ${fa(st === "seized" ? "fa-lock" : icon, cx, cy - (small ? 0.6 : 0.8), 0.85, ink)}
    <text x="${cx}" y="${cy + (small ? 0.55 : 0.45)}" font-size="0.62" font-weight="700" fill="${ink}" text-anchor="middle" style="font-family:${esc(k.font)}">${esc(fit(name, w))}</text>
    <text x="${cx}" y="${cy + (small ? 1.15 : 1.2)}" font-size="0.42" fill="${ink}" fill-opacity="0.85" text-anchor="middle">${esc(sub)}</text>`;
  if ( cell.progress && st !== "ready" ) g += `<rect x="${cx - 1.8}" y="${cy + 1.5}" width="3.6" height="0.28" rx="0.14" fill="rgba(0,0,0,.35)"/><rect x="${cx - 1.8}" y="${cy + 1.5}" width="${(3.6 * cell.progress.pct / 100).toFixed(2)}" height="0.28" rx="0.14" fill="${k.banner}"/>`;
  else if ( cell.progress ) g += `<rect x="${x + 0.3}" y="${y + h - 0.5}" width="${w - 0.6 - Math.min(4, cell.people?.length ?? 0) * 0.75}" height="0.22" rx="0.11" fill="rgba(0,0,0,.35)"/><rect x="${x + 0.3}" y="${y + h - 0.5}" width="${((w - 0.6 - Math.min(4, cell.people?.length ?? 0) * 0.75) * cell.progress.pct / 100).toFixed(2)}" height="0.22" rx="0.11" fill="${k.banner}"/>`;
  // Tags down the top-left corner: damaged, then each threat on the room.
  let ty = y + 0.2;
  if ( st === "damaged" ) { g += tag(x + 0.2, ty, "fa-house-crack", "Damaged"); ty += 0.8; }
  for ( const t of (scene.threats ?? []).filter(t => t.roomId === cell.room.id && !ext) ) {
    g += tag(x + 0.2, ty, THREAT_ICONS[t.kind] ?? THREAT_ICONS.other, `${tt(THREAT_NAMES[t.kind] ?? t.name)} ${t.value}/${t.size}`);
    ty += 0.8;
  }
  (cell.people ?? []).slice(0, 4).forEach((p, i) => { g += person(x + w - 0.5 - i * 0.75, y + h - 0.5, p.name, k.banner); });
  return g + `</g>`;
}

/** Shorten a name that wouldn't fit a room's width (about 0.34 squares a letter at this size). */
function fit(name, w) {
  const max = Math.max(6, Math.floor((w - 0.4) / 0.34));
  return name.length > max ? `${name.slice(0, max - 1)}…` : name;
}

function gardenSVG(scene, { selected, wall, muted, halo }) {
  const g = L.gardenOf(scene.c.garden), p = YARD.garden;
  const w = 0.4 + g.beds.length * 1.05, h = 1.6;
  let s = `<g data-hit="garden">${selected === "garden" ? `<rect x="${p.x - 0.2}" y="${p.y - 0.2}" width="${w + 0.4}" height="${h + 0.4}" rx="0.3" fill="none" stroke="${halo}" stroke-width="0.14"/>` : ""}
    <rect class="shape" x="${p.x}" y="${p.y}" width="${w}" height="${h}" rx="0.2" fill="#3f5f2e" stroke="${wall}" stroke-width="0.1"/>`;
  g.beds.forEach((b, i) => {
    const bx = p.x + 0.2 + i * 1.05;
    s += `<rect x="${bx}" y="${p.y + 0.2}" width="0.9" height="1.2" rx="0.12" fill="${BED_COLOURS[b.state] ?? BED_COLOURS.empty}"><title>${esc(bedTitle(b))}</title></rect>`;
    const icon = b.state === "ripe" ? ["fa-leaf", "#f4ffe0"] : b.state === "growing" ? ["fa-seedling", "#e0f2c8"] : b.state === "spoiled" ? ["fa-xmark", "#e7b9a8"] : null;
    if ( icon ) s += fa(icon[0], bx + 0.45, p.y + 0.8, 0.36, icon[1]);
  });
  const gardener = (scene.c.people ?? []).find(x => x.roomId === "garden");
  if ( gardener ) s += person(p.x + w + 0.6, p.y + 0.4, gardener.name, scene.c.crestColor || "#8a1c1c");
  return s + `<text x="${p.x + w / 2}" y="${p.y - 0.22}" font-size="0.42" fill="${muted}" text-anchor="middle">Herb garden · tier ${g.tier}</text></g>`;
}
const bedTitle = b => b.state === "empty" ? "Empty bed" : `${b.herb?.name ?? "A herb"}: ${b.state === "growing" ? "growing" : b.state}`;

/** The part of a rectangle inside the view. */
function clip(r, v) {
  const x0 = Math.max(r.x, v.x), y0 = Math.max(r.y, v.y), x1 = Math.min(r.x + r.w, v.x + v.w), y1 = Math.min(r.y + r.h, v.y + v.h);
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

/** Is the colour behind an element light? (follows the player's look) */
export function looksLight(el) {
  const m = String(getComputedStyle(el).backgroundColor).match(/[\d.]+/g);
  if ( !m || m.length < 3 ) return false;
  const [r, g, b] = m.map(Number);
  return (0.299 * r + 0.587 * g + 0.114 * b) > 150;
}

/**
 * The Charter House: the party's charter drawn as a floor plan of its plot (charter-plan.mjs, in the world's building
 * style), with its rooms, yard and herb garden, money, projects, threats and people. GMs build and run it; players see it once it is granted and can put
 * money into the treasury. The data is the Ledger's charter (one source of truth with the Charter tab).
 */
import * as L from "./logic.mjs";
import { threat, tt } from "./threat.mjs";
import { MODULE_ID, S, esc } from "./store.mjs";
import * as C from "./charter.mjs";
import * as W from "./world.mjs";
import * as Art from "./charter-art.mjs";
import * as Plan from "./charter-plan.mjs";
import { coinValues } from "./market.mjs";

const { ApplicationV2, DialogV2 } = foundry.applications.api;
const SOCKET = `module.${MODULE_ID}`;
const dawnNow = () => Number(S("dawnCount")) || 0;
const gp = cp => L.formatCp(cp);
const opts = (entries, sel) => entries.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(sel ?? "") ? "selected" : ""}>${esc(l)}</option>`).join("");
const row = (label, control, hint = "") => `<div class="form-group"><label>${label}</label>${control}${hint ? `<p class="hint">${hint}</p>` : ""}</div>`;
const STATE_LABEL = { planned: "Planned", building: "Being built", ready: "Ready", damaged: "Damaged", seized: "Seized", rundown: "Run-down" };

async function ask(title, content, { label = "Save", icon = "fa-solid fa-check", width = 440 } = {}) {
  return DialogV2.prompt({ classes: ["cui-app", "cui-dialog"], window: { title }, content: `<div class="campaign-ledger-dialog cui">${content}</div>`, rejectClose: false, position: { width },
    ok: { label, icon, callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object } });
}
const confirm = (title, html) => DialogV2.confirm({ classes: ["cui-app", "cui-dialog"], window: { title }, content: `<div class="campaign-ledger-dialog cui">${html}</div>`, rejectClose: false });

/** Coins to add to a wallet for an amount in copper (gp, then sp, then cp). */
function coinsFor(cp) {
  const v = coinValues();
  const g = Math.floor(cp / v.gp), rest = cp - g * v.gp, s = Math.floor(rest / v.sp);
  return { gp: g, sp: s, cp: rest - s * v.sp };
}

export class CharterHouse extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "campaign-ledger-charter-house", classes: ["campaign-ledger", "ch-app", "cui-app"],
    window: { title: "Charter House", icon: "fa-solid fa-chess-rook", resizable: true },
    position: { width: 1280, height: 800 }
  };

  static instance = null;
  static open() {
    this.instance ??= new CharterHouse();
    return this.instance.render({ force: true });
  }
  static refresh() {
    const app = this.instance;
    if ( app?.rendered ) { app.#redraw(); app.#renderPanel(); }
  }

  tab = "overview";
  selected = null;
  planting = null;
  grower = null;
  #scene = null;

  async _renderHTML() {
    const c = C.charter();
    if ( !c.granted ) return `<div class="ch-empty"><p>${game.user.isGM ? "The party has no charter yet. Grant it from the Ledger's Charter tab: one run-down room in the capital, with taxes owed from the start." : "No charter yet."}</p></div>`;
    return `<div class="ch-root">
      <div class="ch-map"><div class="ch-plan-host"></div>
        <div class="ch-mapbar">
          <span class="ch-chip"><i class="fa-solid fa-coins"></i> <b data-ch-treasury></b></span>
          <span class="ch-chip" data-ch-dues></span>
        </div>
        <div class="ch-legend"><span><i class="fa-regular fa-square"></i> Planned</span><span><i class="fa-solid fa-hammer"></i> Being built</span>
          <span class="ch-bad"><i class="fa-solid fa-house-crack"></i> Damaged</span><span><i class="fa-solid fa-lock"></i> Seized</span><span><i class="fa-solid fa-plus"></i> Empty lot</span></div>
      </div>
      <aside class="ch-side"><nav class="cui-tabs ch-tabs"></nav><div class="ch-panel"></div></aside>
    </div>`;
  }

  _replaceHTML(html, content) {
    content.innerHTML = html;
    const host = content.querySelector(".ch-plan-host");
    if ( !host ) return;
    host.addEventListener("click", ev => this.#select(ev.target.closest("[data-hit]")?.dataset.hit ?? null));
    content.addEventListener("click", ev => this.#onAction(ev));
    content.addEventListener("change", ev => this.#onChange(ev));
    this.#redraw();
    this.#renderPanel();
  }

  /* ---------------- scene ---------------- */

  #buildScene() {
    const c = C.layout(C.charter());
    const gm = game.user.isGM, dawn = dawnNow();
    const owned = c.land ?? [];
    const lots = L.allLots(c.lots, owned);
    const lotById = id => lots.find(l => l.id === id);
    const used = new Set();
    const cells = [];
    for ( const room of c.rooms ) {
      const ids = room.lotIds ?? [room.lotId];
      const rects = ids.map(lotById).filter(Boolean);
      if ( !rects.length ) continue;
      ids.forEach(i => used.add(i));
      const lot = rects.length === 2 ? { id: room.lotId, label: rects[0].label, ...L.joinRects(rects[0], rects[1]) } : { ...rects[0] };
      const f = room.facilityId ? c.facilities.find(x => x.id === room.facilityId) : null;
      const state = L.roomState(room, c.facilities);
      const type = room.type === "hall" ? (state === "rundown" ? "rundown" : "hall") : room.type;
      const project = c.projects.find(p => p.roomId === room.id && p.status === "active");
      const progress = state === "building" && f ? L.buildProgress(f, dawn) : project ? L.projectProgress(project, dawn) : null;
      let label = room.label || Art.ROOM_TYPES[type]?.label || "Room", color = "#f6e7c8";
      const tier = Number(room.tier) || 1;
      if ( state === "planned" ) { label = `Planned: ${label}`; color = "#cfe2ff"; }
      else if ( state === "building" ) { label = `${label}: being built (${progress?.pct ?? 0}%)`; color = "#ffcf7a"; }
      else if ( state === "damaged" ) { label = `${label}: damaged`; color = "#ff9a8a"; }
      else if ( state === "seized" ) { label = `${label}: seized`; color = "#ff9a8a"; }
      else if ( state === "rundown" ) label = `${label}: one run-down room`;
      else if ( tier > 1 ) label = `${label} ${"★".repeat(tier - 1)}`;
      if ( project && state !== "building" && project.kind !== "join" ) label += ` (${project.name.replace(`${room.label}: `, "")}: ${progress.pct}%)`;
      cells.push({ lot, halves: rects.length === 2 ? rects : null, room, facility: f, type, state, progress: project?.kind === "join" ? null : progress, label, labelColor: color, tier,
        style: room.style ?? {}, people: c.people.filter(p => p.roomId === room.id) });
      if ( room.joinLot && lotById(room.joinLot) ) {
        used.add(room.joinLot);
        cells.push({ lot: { ...lotById(room.joinLot) }, room: { id: `${room.id}:ext`, extensionOf: room.id }, type, state: "building", progress, label: `${room.label}: extending (${progress?.pct ?? 0}%)`, labelColor: "#ffcf7a" });
      }
    }
    for ( const lot of lots ) if ( !used.has(lot.id) ) cells.push({ lot, room: null, label: gm ? "Empty lot: click to build" : "Empty lot", labelColor: "#e9d3a4" });
    const forSale = Object.entries(L.PARCELS).filter(([k]) => !owned.includes(k)).map(([key, P]) => {
      const pending = c.projects.find(p => p.kind === "land" && p.parcel === key && p.status === "active");
      return { key, rect: P.rect, label: P.label, short: pending ? `Being bought (${L.projectProgress(pending, dawn).pct}%)` : `For sale: ${P.costGp} gp` };
    });
    const grounds = c.grounds ?? [];
    const tower = grounds.includes("tower");
    const threats = C.threats().filter(t => gm || t.playerVisible || (tower && t.kind === "raid"));
    const open = c.turns?.find(t => t.open && !t.paid);
    const collector = (Number(c.arrearsCp) || 0) > 0 || (open && open.dueDawn - dawn <= 1);
    return { c, view: L.viewRect(owned), owned: L.ownedRect(owned), lots, cells, forSale, grounds, wall: grounds.includes("stoneWall") ? "stone" : "palisade",
      gate: grounds.includes("gate"), tower, groundLabels: Object.fromEntries(Object.entries(L.GROUNDS).map(([k, g]) => [k, g.label])), threats, collector,
      guardNames: c.people.filter(p => L.job(p) === "guard" && !p.roomId).slice(0, 4).map(p => p.name) };
  }

  #redraw() {
    const host = this.element?.querySelector(".ch-plan-host");
    if ( !host ) return;
    this.#scene = this.#buildScene();
    host.innerHTML = Plan.planSVG(this.#scene, { light: Plan.looksLight(this.element.querySelector(".ch-map")), selected: this.selected, gm: game.user.isGM });
    const c = this.#scene.c;
    const t = this.element.querySelector("[data-ch-treasury]");
    if ( t ) t.textContent = gp(c.treasuryCp);
    const d = this.element.querySelector("[data-ch-dues]");
    if ( d ) {
      const due = L.amountDue(c), open = c.turns?.find(x => x.open && !x.paid);
      const days = open ? open.dueDawn - dawnNow() : null;
      d.innerHTML = due ? `<i class="fa-solid fa-scroll"></i> ${gp(due)} due${days !== null ? (days > 0 ? ` in ${days} day${days === 1 ? "" : "s"}` : " today") : ""}` : `<i class="fa-solid fa-check"></i> Dues paid`;
      d.classList.toggle("ch-warn", !!c.arrearsCp);
    }
  }

  /** Pick a room, lot, parcel or the garden on the plan (or nothing). */
  #select(id) {
    this.selected = id;
    this.planting = null;
    this.tab = "overview";
    this.#redraw();
    this.#renderPanel();
  }

  /* ---------------- panel ---------------- */

  #renderPanel() {
    const el = this.element;
    if ( !el || !this.#scene ) return;
    const gm = game.user.isGM;
    const tabs = [["overview", "Overview", "fa-house"], ["grounds", "Land and grounds", "fa-chess-rook"], ["treasury", "Treasury", "fa-coins"], ["projects", "Projects", "fa-hammer"],
      ["threats", "Threats", "fa-triangle-exclamation"], ["people", "People", "fa-users"]];
    el.querySelector(".ch-tabs").innerHTML = tabs.map(([k, l, i]) => `<a data-ch="tab" data-tab="${k}" class="cui-tab ${this.tab === k ? "active" : ""}"><i class="fa-solid ${i}"></i> ${l}</a>`).join("");
    const panel = el.querySelector(".ch-panel");
    panel.innerHTML = this.tab === "grounds" ? this.#grounds(gm) : this.tab === "treasury" ? this.#treasury(gm) : this.tab === "projects" ? this.#projects(gm) : this.tab === "threats" ? this.#threats(gm)
      : this.tab === "people" ? this.#people(gm) : this.#overview(gm);
  }

  #overview(gm) {
    const s = this.#scene, c = s.c;
    if ( this.selected?.startsWith("parcel:") ) return this.#parcelPanel(this.selected.slice(7), gm);
    if ( this.selected === "garden" && (c.grounds ?? []).includes("garden") ) return this.#gardenPanel(gm);
    const cell = this.selected ? s.cells.find(x => x.lot.id === this.selected && !x.room?.extensionOf) : null;
    if ( cell && !cell.room ) return this.#lotPanel(cell, gm);
    if ( cell ) return this.#roomPanel(cell, gm);
    const open = c.turns?.find(t => t.open);
    const upkeep = L.charterUpkeepCp(c), income = L.charterIncomeCp(c), tax = Math.round((Number(c.taxGp) || 0) * 100);
    const def = L.charterDefences(c);
    const net = income - upkeep - tax;
    return `<h2>${c.crest ? `<img class="cl-crest" src="${esc(c.crest)}" alt="" style="width:32px;height:32px;vertical-align:middle;margin-right:8px;border:none">` : ""}${esc(c.name)}</h2>
      <p class="cui-sub cl-sub">A plot in ${esc(String(game.settings.get("campaign-ledger", "charterPlace") || "the capital"))}${c.grantedDate ? `, granted ${esc(c.grantedDate)}` : ""}. Click a room or an empty lot.</p>
      <table class="ch-kv">
        <tr><td>Treasury</td><td><b>${gp(c.treasuryCp)}</b></td></tr>
        <tr><td>Every ${c.turnDays} days</td><td>tax ${gp(tax)}, upkeep and wages ${gp(upkeep)}</td></tr>
        <tr><td>Income per turn</td><td>${gp(income)}</td></tr>
        <tr><td>Net per turn</td><td class="${net < 0 ? "ch-bad" : "ch-good"}">${net < 0 ? "−" : "+"}${gp(Math.abs(net))}</td></tr>
        <tr><td>This turn</td><td>${open ? (open.paid ? "paid" : `${gp(L.amountDue(c))} due ${open.dueDawn - dawnNow() > 0 ? `in ${open.dueDawn - dawnNow()} days` : "today"}`) : "no turn open"}</td></tr>
        ${c.arrearsCp ? `<tr><td>Arrears</td><td class="ch-bad">${gp(c.arrearsCp)}</td></tr>` : ""}
        <tr><td>Rooms</td><td>${c.rooms.length} on ${s.lots.length} lots</td></tr>
        <tr><td>Defence</td><td>${def.defence}${def.defence ? ` (raiders held on a d6 of ${def.defence} or less)` : " (a palisade)"}${def.thieves ? `; thieves on ${def.thieves} or less` : ""}</td></tr>
        ${c.people.length ? `<tr><td>Hirelings</td><td>${c.people.length}${c.people.some(L.disloyal) ? ` <span class="ch-bad">(${c.people.filter(L.disloyal).length} bitter)</span>` : ""}</td></tr>` : ""}
      </table>
      ${gm ? `<div class="ch-buttons">
        <button class="cui-btn" type="button" data-ch="payTreasury"><i class="fa-solid fa-coins"></i> Pay dues from the treasury</button>
        <label class="cui-check cl-check"><input type="checkbox" data-ch-change="autoPay" ${c.autoPay ? "checked" : ""}> Pay dues from the treasury by itself on the day they fall due</label>
      </div>` : ""}
      ${gm && c.events?.length ? `<h3>Recent events (GM)</h3><ul class="ch-list">${c.events.slice(-3).reverse().map(e => `<li>${esc(C.eventPlain(e.text))} <span class="cui-sub cl-sub">${esc(e.date)}</span></li>`).join("")}</ul>` : ""}`;
  }

  #lotPanel(cell, gm) {
    const lot = cell.lot;
    if ( !gm ) return `<h2>Empty lot</h2><p class="cui-sub cl-sub">${lot.w} by ${lot.h} squares, staked out for a new room.</p>`;
    const types = Object.entries(Art.ROOM_TYPES).filter(([k]) => !["hall", "rundown"].includes(k)).map(([k, t]) => [k, t.label]);
    const sizes = Object.entries(L.FACILITY_SIZES).map(([k, v]) => [k, `${v.label}: ${v.buildGp} gp, ${v.days} days, upkeep ${v.upkeepGp} gp`]);
    return `<h2>Empty lot</h2><p class="cui-sub cl-sub">${esc(lot.label)}, ${lot.w} by ${lot.h} squares.</p>
      <form class="ch-form" data-ch-form="build" data-lot="${lot.id}">
        ${row("Room", `<select name="type">${opts(types, "forge")}</select>`)}
        ${row("Name", `<input type="text" name="name" placeholder="Leave blank for the room's name">`)}
        ${row("Size", `<select name="size">${opts(sizes, "cramped")}</select>`, "Sizes and costs follow the Ledger's bastion facilities.")}
        <div class="ch-buttons">
          <button class="cui-btn" type="button" data-ch="build" data-mode="plan"><i class="fa-solid fa-map"></i> Plan it</button>
          <button class="cui-btn" type="button" data-ch="build" data-mode="start"><i class="fa-solid fa-hammer"></i> Start building</button>
          <button class="cui-btn" type="button" data-ch="build" data-mode="pay"><i class="fa-solid fa-coins"></i> Start, paid from the treasury</button>
        </div>
      </form>`;
  }

  #roomPanel(cell, gm) {
    const { room, facility: f, state, type, progress } = cell;
    const c = this.#scene.c;
    const t = Art.ROOM_TYPES[type] ?? Art.ROOM_TYPES.other;
    const project = c.projects.find(p => p.roomId === room.id && p.status === "active");
    const size = f ? L.FACILITY_SIZES[f.size] : null;
    const next = f ? L.nextSize(f.size) : null;
    const storage = this.#storage(type);
    const purpose = f ? (C.CATALOG.special[f.name] ?? "") : (state === "rundown" ? "Where the charter starts: one room, run-down. Repair it to make it a great hall." : "The heart of the charter.");
    let html = `<h2>${esc(room.label || t.label)}</h2>
      <p class="cui-sub cl-sub">${esc(t.label)}${size ? `, ${esc(size.label.toLowerCase())}` : ""} · <b>${STATE_LABEL[state] ?? state}</b></p>
      ${purpose ? `<p>${esc(tt(purpose))}</p>` : ""}
      ${progress ? `<div class="ch-bar"><div style="width:${progress.pct}%"></div></div><p class="cui-sub cl-sub">${project ? esc(project.name) : "Building"}: day ${progress.days} of ${progress.total}.</p>` : ""}
      <table class="ch-kv">
        ${f ? `<tr><td>Upkeep</td><td>${gp(Math.round((f.upkeepGp || 0) * 100))} a turn</td></tr>` : ""}
        <tr><td>Income</td><td>${gp(Math.round((Number(room.incomeGp) || 0) * 100))} a turn${state === "damaged" ? " (half while damaged)" : ""}</td></tr>
        ${cell.people.length ? `<tr><td>Working here</td><td>${cell.people.map(p => `${esc(p.name)}${L.working(p) ? "" : " <span class=\"ch-bad\">(won't work)</span>"}`).join(", ")}</td></tr>` : ""}
        ${L.STAFF_CRAFT.includes(room.type) ? `<tr><td>Staffed</td><td>${L.staffed(room, c.people) ? `yes: +1 at its station` : "no: a hireling working here gives +1 at its station"}</td></tr>` : ""}
        ${room.type === "vault" ? `<tr><td>Staffed</td><td>${L.staffed(room, c.people) ? "yes: thieves are held off on one more" : "no: a hireling working here holds thieves off on one more"}</td></tr>` : ""}
        ${storage ? `<tr><td>Stored</td><td>${storage}</td></tr>` : ""}
      </table>`;
    // Tiers: what this room does now and next.
    const tiers = L.ROOM_TIERS[type === "rundown" ? "hall" : type] ?? L.ROOM_TIERS.other;
    const tier = Number(room.tier) || 1;
    html += `<h3>Tier ${tier} of 3</h3><ul class="ch-tiers">${tiers.map((tx, i) => `<li class="${i < tier ? "on" : ""}"><b>${i + 1}.</b> ${esc(tt(tx))}</li>`).join("")}</ul>`;
    if ( !gm ) return html;
    const states = f ? [["planned", "Planned"], ["building", "Being built"], ["ready", "Ready"], ["damaged", "Damaged"], ["seized", "Seized"]]
      : [["rundown", "Run-down"], ["ready", "Ready"], ["damaged", "Damaged"], ["seized", "Seized"]];
    html += `<form class="ch-form" data-ch-form="room" data-room="${room.id}">
        ${row("Name", `<input type="text" name="label" value="${esc(room.label ?? "")}">`)}
        ${row("Income a turn (gp)", `<input type="number" name="incomeGp" min="0" step="0.5" value="${Number(room.incomeGp) || 0}">`, "Paid into the treasury when each bastion turn ends.")}
        ${row("State", `<select name="state">${opts(states, state)}</select>`)}
        <div class="ch-buttons"><button class="cui-btn" type="button" data-ch="saveRoom"><i class="fa-solid fa-floppy-disk"></i> Save</button></div>
      </form><div class="ch-buttons">`;
    if ( state === "planned" ) html += `<button class="cui-btn" type="button" data-ch="startRoom" data-room="${room.id}"><i class="fa-solid fa-hammer"></i> Start building</button>
      <button class="cui-btn" type="button" data-ch="startRoom" data-room="${room.id}" data-pay="1"><i class="fa-solid fa-coins"></i> Start, paid from the treasury (${size?.buildGp ?? 0} gp)</button>`;
    if ( (state === "damaged" || state === "rundown") && !project ) html += `<button class="cui-btn" type="button" data-ch="project" data-kind="repair" data-room="${room.id}"><i class="fa-solid fa-trowel-bricks"></i> ${state === "rundown" ? "Repair the room" : "Repair"}</button>`;
    if ( state === "ready" && !project && tier < 3 ) {
      const t = L.tierCost(f?.size ?? "cramped", tier + 1);
      html += `<button class="cui-btn" type="button" data-ch="tier" data-room="${room.id}" data-pay="1"><i class="fa-solid fa-star"></i> Upgrade to tier ${tier + 1} (${t.costGp} gp from the treasury, ${t.days} days)</button>
        <button class="cui-btn" type="button" data-ch="tier" data-room="${room.id}"><i class="fa-solid fa-star"></i> Upgrade to tier ${tier + 1} (paid elsewhere)</button>`;
    }
    if ( (state === "ready" || state === "building") && !project && room.lotId !== "hall" ) {
      for ( const lot of L.extendable(room, this.#scene.lots, c.rooms) ) {
        const nextS = L.nextSize(f?.size ?? "cramped") ?? "vast";
        const cost = Math.max(0, (L.FACILITY_SIZES[nextS]?.buildGp ?? 0) - (L.FACILITY_SIZES[f?.size ?? "cramped"]?.buildGp ?? 0));
        html += `<button class="cui-btn" type="button" data-ch="extend" data-room="${room.id}" data-lot="${lot.id}" data-pay="1"><i class="fa-solid fa-up-right-and-down-left-from-center"></i> Extend into the ${esc(lot.label.toLowerCase())} (${cost} gp from the treasury)</button>`;
      }
    }
    if ( room.lotId !== "hall" ) html += `<button type="button" data-ch="removeRoom" data-room="${room.id}" class="cui-btn danger ch-danger"><i class="fa-solid fa-trash"></i> Tear it down</button>`;
    return html + `</div>`;
  }

  #parcelPanel(key, gm) {
    const P = L.PARCELS[key], c = this.#scene.c;
    if ( !P ) return "";
    const pending = c.projects.find(p => p.kind === "land" && p.parcel === key && p.status === "active");
    let html = `<h2>${esc(P.label)}</h2><p>${P.lots.length} more lot${P.lots.length === 1 ? "" : "s"} to build on. ${P.costGp} gp; ${P.days} days to clear it once bought.</p>`;
    if ( pending ) { const pr = L.projectProgress(pending, dawnNow()); return html + `<div class="ch-bar"><div style="width:${pr.pct}%"></div></div><p class="cui-sub cl-sub">Being bought: day ${pr.days} of ${pr.total}.</p>`; }
    if ( !gm ) return html + `<p class="cui-sub cl-sub">The GM buys land for the charter.</p>`;
    return html + `<div class="ch-buttons"><button class="cui-btn" type="button" data-ch="buyLand" data-parcel="${key}" data-pay="1"><i class="fa-solid fa-coins"></i> Buy it from the treasury (${gp(c.treasuryCp)} in it)</button>
      <button class="cui-btn" type="button" data-ch="buyLand" data-parcel="${key}"><i class="fa-solid fa-file-signature"></i> Buy it (paid elsewhere)</button></div>`;
  }

  #grounds(gm) {
    const c = this.#scene.c, dawn = dawnNow();
    const def = L.charterDefences(c);
    const built = new Set(c.grounds ?? []);
    const pending = Object.fromEntries(c.projects.filter(p => p.status === "active" && p.kind === "ground").map(p => [p.ground, L.projectProgress(p, dawn)]));
    const landRows = Object.entries(L.PARCELS).map(([k, P]) => {
      const owned = (c.land ?? []).includes(k);
      const pr = c.projects.find(p => p.kind === "land" && p.parcel === k && p.status === "active");
      return `<li><b>${esc(P.label)}</b> <span class="cui-sub cl-sub">${P.lots.length} lots, ${P.costGp} gp</span> ${owned ? `<span class="ch-good">owned</span>` : pr ? `<span class="cui-sub cl-sub">being bought (${L.projectProgress(pr, dawn).pct}%)</span>`
        : gm ? `<span class="ch-mini"><a data-ch="buyLand" data-parcel="${k}" data-pay="1" title="Buy it from the treasury"><i class="fa-solid fa-coins"></i></a> <a data-ch="buyLand" data-parcel="${k}" title="Buy it (paid elsewhere)"><i class="fa-solid fa-file-signature"></i></a></span>` : `<span class="cui-sub cl-sub">for sale</span>`}</li>`;
    }).join("");
    const groundRows = Object.entries(L.GROUNDS).map(([k, G]) => `<li><b>${esc(G.label)}</b> <span class="cui-sub cl-sub">${G.costGp} gp, ${G.days} days</span>
      ${built.has(k) ? `<span class="ch-good">built</span>` : pending[k] ? `<span class="cui-sub cl-sub">being built (${pending[k].pct}%)</span>`
        : gm ? `<span class="ch-mini"><a data-ch="ground" data-key="${k}" data-pay="1" title="Build it from the treasury"><i class="fa-solid fa-coins"></i></a> <a data-ch="ground" data-key="${k}" title="Build it (paid elsewhere)"><i class="fa-solid fa-hammer"></i></a></span>` : ""}
      <div class="cui-sub cl-sub">${esc(G.text)}</div></li>`).join("");
    return `<h2>Land and grounds</h2>
      <table class="ch-kv"><tr><td>Defence</td><td><b>${def.defence}</b>: raiders are held off on a d6 of ${def.defence || "nothing"}${def.defence ? " or less" : ""}</td></tr>
        <tr><td>Thieves</td><td>held off on a d6 of ${def.thieves || "nothing"}${def.thieves ? " or less" : ""}${def.vault > def.defence ? " (the vault)" : ""}${def.guards ? `, +${def.guards} from guards` : ""}. ${def.vaultReady ? "The vault keeps the treasury safe unless a bitter hireling lets them in." : "No vault: when they strike they take a d4 tenths of the treasury."}</td></tr>
        ${def.fire ? `<tr><td>Fire</td><td>put out on a d6 of ${def.fire} or less (the well)</td></tr>` : ""}</table>
      <h3>Land next door</h3><ul class="ch-list">${landRows}</ul>
      <h3>Grounds and defences</h3><ul class="ch-list">${groundRows}</ul>
      ${built.has("garden") ? `<p><a data-ch="pick" data-id="garden"><i class="fa-solid fa-seedling"></i> The herb garden: tier ${L.gardenOf(c.garden).tier} of 3</a></p>` : ""}
      ${gm ? this.#lookForm(c) : ""}`;
  }

  /** The plan's look for the whole charter (GM): building style, banner colour and emblem, own background. */
  #lookForm(c) {
    const look = L.planLook(c.look);
    const emblems = [...Object.entries(L.EMBLEMS), ...(c.crest ? [["crest", "The charter's crest image"]] : [])];
    return `<h3>The look</h3>
      <form class="ch-form" data-ch-form="look">
        ${row("Building style", `<select name="style">${opts(Object.entries(L.PLAN_STYLES).map(([k, v]) => [k, v.label]), look.style)}</select>`)}
        ${row("Banner colour", `<input type="color" name="color" value="${esc(/^#[0-9a-f]{6}$/i.test(String(c.crestColor ?? "")) ? c.crestColor : "#8a1c1c")}">`)}
        ${row("Emblem", `<select name="emblem">${opts(emblems, look.emblem)}</select>`, c.crest ? "" : "Set a crest image on the Ledger's Charter tab to use it here.")}
        ${row("Street name", `<input type="text" name="street" value="${esc(look.street)}" placeholder="Market Street">`, "Leave blank for none.")}
        ${row("Background image", `<div class="cui-row"><input type="text" name="bg" value="${esc(look.bg)}" placeholder="Leave blank for the drawn ground"><button type="button" class="cui-btn" data-ch="pickBg" title="Browse"><i class="fa-solid fa-file-image"></i></button></div>`,
          "Your own map of the plot (an Inkarnate export, for example), drawn under the rooms.")}
        <div class="ch-buttons"><button class="cui-btn" type="button" data-ch="look"><i class="fa-solid fa-palette"></i> Save the look</button></div>
      </form>`;
  }

  /** The herb garden: its beds, planting and harvesting (Campaign Professions), the gardener, the tier. */
  #gardenPanel(gm) {
    const c = this.#scene.c, g = L.gardenOf(c.garden), dawn = dawnNow();
    const P = gardenApi();
    const grows = Object.entries(L.GARDEN.rarity).filter(([k]) => L.gardenGrows(g.tier, k)).map(([, R]) => R.label.toLowerCase());
    const gardener = c.people.find(p => p.roomId === "garden");
    const growers = P ? this.#growers(P) : [];
    const who = growers.find(a => a.id === this.grower) ?? growers[0] ?? null;
    const can = !!(P && who);
    const bed = (b, i) => {
      const n = `<b>Bed ${i + 1}</b>`;
      const R = L.GARDEN.rarity[b.herb?.rarity] ?? L.GARDEN.rarity.common;
      if ( b.state === "empty" ) return `<div class="ch-bed">${n} <span class="cui-sub cl-sub">Empty</span>${can ? `<button class="cui-btn small" type="button" data-ch="plantOpen" data-bed="${i}">Plant…</button>` : ""}</div>`;
      if ( b.state === "ripe" ) return `<div class="ch-bed">${n} ${esc(b.herb?.name)} <span class="cui-sub cl-sub">${R.label.toLowerCase()} · ripe${b.by ? ` · planted by ${esc(b.by)}` : ""}</span>
        ${can ? `<button class="cui-btn small primary" type="button" data-ch="harvest" data-bed="${i}">Harvest (Herbalism DC ${R.dc})</button>` : ""}</div>`;
      if ( b.state === "growing" ) { const pr = L.bedProgress(b, dawn); return `<div class="ch-bed">${n} ${esc(b.herb?.name)} <span class="cui-sub cl-sub">${R.label.toLowerCase()} · ripe in ${pr.left} day${pr.left === 1 ? "" : "s"}${b.by ? ` · planted by ${esc(b.by)}` : ""}</span>
        <div class="ch-bar"><div style="width:${pr.pct}%"></div></div></div>`; }
      return `<div class="ch-bed ch-spoiled">${n} ${esc(b.herb?.name)} <span class="cui-sub cl-sub">Spoiled: ${esc(b.note ?? "")}</span>
        ${can || gm ? `<button class="cui-btn small" type="button" data-ch="clearBed" data-bed="${i}">Clear the bed</button>` : ""}</div>`;
    };
    let html = `<h2><i class="fa-solid fa-seedling ch-good"></i> Herb garden</h2>
      <p class="cui-sub cl-sub">Tier ${g.tier} of 3 · ${g.beds.length} beds · grows ${grows.length > 1 ? `${grows.slice(0, -1).join(", ")} and ${grows.at(-1)}` : grows[0]} herbs</p>
      <table class="ch-kv"><tr><td>Gardener</td><td>${gardener ? `${esc(gardener.name)}: rerolls a spoiled bed once${L.working(gardener) ? "" : ` <span class="ch-bad">(won't work)</span>`}` : "Nobody. A hireling set to work in the garden rerolls a spoiled bed once."}</td></tr>
        <tr><td>Surplus</td><td>+${L.GROUNDS.garden.incomeGp} gp a turn</td></tr></table>`;
    if ( !P ) html += `<p class="cui-sub cl-sub">Herbalists can grow herbs here with Campaign Professions active.</p>`;
    else if ( !who ) html += `<p class="cui-sub cl-sub">${gm ? "No character with Herbalism yet." : "Your character needs Herbalism to plant and harvest here."}</p>`;
    else if ( growers.length > 1 ) html += row("Herbalist", `<select data-ch-change="grower">${opts(growers.map(a => [a.id, a.name]), who.id)}</select>`);
    else html += `<p class="cui-sub cl-sub">Gardening as ${esc(who.name)}.</p>`;
    html += g.beds.map(bed).join("");
    if ( can && this.planting !== null && g.beds[this.planting]?.state === "empty" ) {
      const list = P.herbs(who);
      const choices = list.map(h => {
        const R = L.GARDEN.rarity[h.rarity];
        const ok = R && L.gardenGrows(g.tier, h.rarity);
        const why = !R ? "can't be grown" : !ok ? `needs a tier ${R.tier} garden` : `${R.days} days, DC ${R.dc}, yields ${R.yield} more`;
        return `<option value="${esc(h.lotId)}" ${ok ? "" : "disabled"}>${esc(h.name)} (${esc((L.GARDEN.rarity[h.rarity]?.label ?? h.rarity).toLowerCase())}, ${h.units} in the satchel): ${why}</option>`;
      });
      html += `<div class="ch-plant"><b>Plant bed ${this.planting + 1}</b>
        ${list.length ? `${row("Herb", `<select data-ch-plant-lot>${choices.join("")}</select>`, "One from the satchel is used as the cutting.")}
          <div class="ch-buttons"><button class="cui-btn primary" type="button" data-ch="plant" data-bed="${this.planting}"><i class="fa-solid fa-seedling"></i> Plant it</button></div>`
          : `<p class="cui-sub cl-sub">${esc(who.name)} has no herbs in the satchel. Gather some first.</p>`}</div>`;
    }
    if ( gm && g.tier < 3 ) {
      const pending = c.projects.find(p => p.status === "active" && p.kind === "gardenTier");
      const U = L.GARDEN.upgrade[g.tier + 1];
      const more = `${L.GARDEN.beds[g.tier]} beds${g.tier + 1 === 2 ? ", uncommon herbs" : ", rare herbs"}`;
      html += pending ? `<p class="cui-sub cl-sub">Being upgraded: ${L.projectProgress(pending, dawn).pct}%.</p>`
        : `<div class="ch-buttons"><button class="cui-btn" type="button" data-ch="gardenTier" data-pay="1"><i class="fa-solid fa-star"></i> Upgrade to tier ${g.tier + 1} (${more}): ${U.costGp} gp from the treasury, ${U.days} days</button>
          <button class="cui-btn" type="button" data-ch="gardenTier"><i class="fa-solid fa-star"></i> Upgrade to tier ${g.tier + 1} (paid elsewhere)</button></div>`;
    }
    return html;
  }

  /** Characters this user can garden with: their own (the GM: the players'), with Herbalism. */
  #growers(P) {
    const gm = game.user.isGM;
    return game.actors.filter(a => a.type === "character" && (gm ? a.hasPlayerOwner : a.isOwner) && P.herbalist(a));
  }

  /** What Campaign Professions keeps in this room (Larder, Vault or Storeroom). */
  #storage(type) {
    try {
      if ( !game.modules.get("campaign-professions")?.active ) return "";
      const s = game.settings.get("campaign-professions", "storage") ?? {};
      const list = type === "larder" ? s.larder : (type === "vault" || type === "storeroom") ? s.vault : null;
      if ( !list ) return "";
      return list.length ? `${list.length} batch${list.length === 1 ? "" : "es"} of materials` : "nothing yet";
    } catch(err) { return ""; }
  }

  #treasury(gm) {
    const c = this.#scene.c;
    const book = [...(c.book ?? [])].reverse().slice(0, 30);
    return `<h2>Treasury: ${gp(c.treasuryCp)}</h2>
      <p class="cui-sub cl-sub">The charter's own money. Dues, building and projects can be paid from it; rooms' income goes into it.</p>
      <div class="ch-buttons"><button class="cui-btn" type="button" data-ch="deposit"><i class="fa-solid fa-hand-holding-dollar"></i> Put money in</button>
        ${gm ? `<button class="cui-btn" type="button" data-ch="withdraw"><i class="fa-solid fa-money-bill-transfer"></i> Take money out</button>` : ""}</div>
      <h3>The book</h3>
      ${book.length ? `<table class="cui-table cl-table ch-book"><tbody>${book.map(b => `<tr><td>${esc(b.date || "")}</td><td>${esc(b.text)}${b.by ? ` <span class="cui-sub cl-sub">(${esc(b.by)})</span>` : ""}</td>
        <td class="${b.cp < 0 ? "ch-bad" : "ch-good"}">${b.cp < 0 ? "−" : "+"}${gp(Math.abs(b.cp))}</td><td class="cui-sub cl-sub">${gp(b.balanceCp)}</td></tr>`).join("")}</tbody></table>` : `<p class="cl-empty">Nothing yet.</p>`}`;
  }

  #projects(gm) {
    const c = this.#scene.c, dawn = dawnNow();
    const rooms = Object.fromEntries(c.rooms.map(r => [r.id, r.label]));
    const builds = c.facilities.filter(f => f.state === "building").map(f => ({ name: `Building: ${f.name}`, p: L.buildProgress(f, dawn) }));
    const active = c.projects.filter(p => p.status === "active");
    const done = c.projects.filter(p => p.status === "done").slice(-5).reverse();
    const bar = p => `<div class="ch-bar"><div style="width:${p.pct}%"></div></div>`;
    return `<h2>Projects</h2>
      ${gm ? `<div class="ch-buttons"><button class="cui-btn" type="button" data-ch="project" data-kind="custom"><i class="fa-solid fa-plus"></i> New project</button></div>` : ""}
      ${builds.length || active.length ? `<ul class="ch-list">
        ${builds.map(b => `<li><b>${esc(b.name)}</b> ${b.p ? `<span class="cui-sub cl-sub">day ${b.p.days} of ${b.p.total}</span>${bar(b.p)}` : ""}</li>`).join("")}
        ${active.map(p => { const pr = L.projectProgress(p, dawn); return `<li><b>${esc(p.name)}</b>${p.roomId ? ` <span class="cui-sub cl-sub">${esc(rooms[p.roomId] ?? "")}</span>` : ""}
          <span class="cui-sub cl-sub">day ${pr.days} of ${pr.total}${p.costCp ? `, ${gp(p.costCp)}${p.paid ? " paid" : " unpaid"}` : ""}</span>${bar(pr)}
          ${gm ? `<span class="ch-mini"><a data-ch="finishProject" data-id="${p.id}" title="Finish it now"><i class="fa-solid fa-flag-checkered"></i></a> <a data-ch="cancelProject" data-id="${p.id}" title="Cancel"><i class="fa-solid fa-xmark"></i></a></span>` : ""}</li>`; }).join("")}
      </ul>` : `<p class="cl-empty">Nothing under way. Work moves on at each Dawn.</p>`}
      ${done.length ? `<h3>Finished</h3><ul class="ch-list">${done.map(p => `<li>${esc(p.name)} <span class="cui-sub cl-sub">${esc(p.doneDate ?? "")}</span></li>`).join("")}</ul>` : ""}`;
  }

  #threats(gm) {
    const tower = (this.#scene.c.grounds ?? []).includes("tower");
    const list = C.threats().filter(t => gm || t.playerVisible || (tower && t.kind === "raid"));
    const rooms = Object.fromEntries(this.#scene.c.rooms.map(r => [r.id, r.label]));
    const pips = t => Array.from({ length: t.size }, (_, i) => `<span class="ch-pip ${i < t.value ? "on" : ""}"></span>`).join("");
    return `<h2>Threats</h2>
      <p class="cui-sub cl-sub">Clocks against the charter. Raiders gather at the gate${threat().on ? `, ${esc(threat().noun)} creeps in` : ""}, fire and collapse show in their room. When a clock fills, it strikes (see each one). ${gm ? "Hidden ones are yours alone." : ""}</p>
      ${gm ? `<div class="ch-buttons"><button class="cui-btn" type="button" data-ch="newThreat"><i class="fa-solid fa-plus"></i> New threat</button></div>` : ""}
      ${list.length ? `<ul class="ch-list">${list.map(t => `<li><b>${esc(t.name)}</b> <span class="cui-sub cl-sub">${esc(tt(C.THREAT_KINDS[t.kind] ?? t.kind))}${t.roomId ? `, ${esc(rooms[t.roomId] ?? "")}` : ""}${gm && !t.playerVisible ? ", hidden" : ""}</span>
        <div class="ch-pips">${pips(t)}</div>
        ${gm ? `<div class="cui-sub cl-sub">When full: ${esc(tt(L.THREAT_FULL[t.kind] ?? L.THREAT_FULL.other))}</div>` : ""}
        ${gm ? `<span class="ch-mini"><a data-ch="threatStep" data-id="${t.id}" data-d="-1" title="Back one"><i class="fa-solid fa-minus"></i></a>
          <a data-ch="threatStep" data-id="${t.id}" data-d="1" title="Forward one"><i class="fa-solid fa-plus"></i></a>
          <a data-ch="threatVisible" data-id="${t.id}" title="${t.playerVisible ? "Hide from players" : "Show players"}"><i class="fa-solid ${t.playerVisible ? "fa-eye" : "fa-eye-slash"}"></i></a>
          <a data-ch="threatRemove" data-id="${t.id}" title="Remove"><i class="fa-solid fa-trash"></i></a></span>` : ""}</li>`).join("")}</ul>` : `<p class="cl-empty">No threats${gm ? "" : " that you know of"}.</p>`}`;
  }

  #people(gm) {
    const c = this.#scene.c;
    const rooms = Object.fromEntries(c.rooms.map(r => [r.id, r.label]));
    const rate = L.wageRate(c), guards = L.guardBonus(c.people);
    const wages = L.wagesCp(c.people, rate);
    const pips = p => Array.from({ length: L.LOYALTY.max }, (_, i) => `<span class="ch-pip ${i < L.loyalty(p) ? "on" : ""}"></span>`).join("");
    const what = p => {
      if ( L.job(p) === "guard" ) return L.working(p) ? "on guard (+1 against thieves)" : "won't stand guard";
      if ( p.roomId === "garden" ) return L.working(p) ? "the herb garden (rerolls a spoiled bed once)" : "the herb garden, won't work";
      const room = c.rooms.find(r => r.id === p.roomId);
      if ( !room ) return "no room to work in";
      if ( !L.working(p) ) return `${esc(room.label)}, won't work`;
      return `${esc(room.label)}${L.STAFF_CRAFT.includes(room.type) ? " (+1 at its station)" : room.type === "vault" ? " (watching the vault)" : ""}`;
    };
    return `<h2>Hirelings</h2>
      <p class="cui-sub cl-sub">Wages ${gp(wages)} a turn${rate < 1 ? " (a quarter off: the drill hall)" : ""}, part of the dues. Each paid turn raises their loyalty by 1, each missed turn lowers it by 1; at 0 they leave. Grumbling hirelings still work; bitter ones don't, and may let thieves in.${guards ? ` Guards: +${guards} against thieves.` : ""}</p>
      ${gm ? `<div class="ch-buttons"><button class="cui-btn" type="button" data-ch="person"><i class="fa-solid fa-user-plus"></i> Hire someone</button></div>` : ""}
      ${c.people.length ? `<ul class="ch-list">${c.people.map(p => `<li><b>${esc(p.name)}</b> <span class="cui-sub cl-sub">${esc(p.role || L.JOBS[L.job(p)])}</span>
        <div class="cui-sub cl-sub">${what(p)} · ${gp(Math.round(p.wageGp * 100 * rate))} a turn</div>
        <div class="ch-pips" title="Loyalty ${L.loyalty(p)} of ${L.LOYALTY.max}">${pips(p)} <span class="cui-sub cl-sub ${L.disloyal(p) ? "ch-bad" : ""}">${L.LOYALTY_LABELS[L.loyalty(p)]}</span></div>
        ${gm ? `<span class="ch-mini"><a data-ch="loyalty" data-id="${p.id}" data-d="-1" title="Less loyal"><i class="fa-solid fa-minus"></i></a> <a data-ch="loyalty" data-id="${p.id}" data-d="1" title="More loyal"><i class="fa-solid fa-plus"></i></a>
          <a data-ch="person" data-id="${p.id}" title="Edit"><i class="fa-solid fa-pen"></i></a> <a data-ch="personRemove" data-id="${p.id}" title="Let go"><i class="fa-solid fa-trash"></i></a></span>` : ""}</li>`).join("")}</ul>`
        : `<p class="cl-empty">No one works here yet. Wages are added to each turn's upkeep.</p>`}`;
  }


  /* ---------------- actions ---------------- */

  async #onChange(ev) {
    const t = ev.target.closest("[data-ch-change]");
    if ( t?.dataset.chChange === "autoPay" ) await C.setAutoPay(t.checked);
    if ( t?.dataset.chChange === "grower" ) { this.grower = t.value; this.#renderPanel(); }
  }

  async #onAction(ev) {
    const a = ev.target.closest("[data-ch]");
    if ( !a ) return;
    const act = a.dataset.ch, d = a.dataset;
    const gm = game.user.isGM;
    if ( act === "tab" ) { this.tab = d.tab; return this.#renderPanel(); }
    if ( act === "pick" ) return this.#select(d.id);
    if ( act === "deposit" ) return this.#deposit();
    if ( act === "plantOpen" ) { this.planting = Number(d.bed); return this.#renderPanel(); }
    if ( ["plant", "harvest", "clearBed"].includes(act) ) return this.#garden(act, Number(d.bed));
    const form = a.closest("form");
    const data = form ? new foundry.applications.ux.FormDataExtended(form).object : {};
    if ( !gm ) return;
    switch ( act ) {
      case "build": {
        const t = Art.ROOM_TYPES[data.type];
        await C.buildRoom({ lotId: form.dataset.lot, type: data.type, name: String(data.name || "").trim() || t.facility || t.label, size: data.size,
          start: d.mode !== "plan", pay: d.mode === "pay" });
        return;
      }
      case "saveRoom": return C.updateRoom(form.dataset.room, { label: data.label, incomeGp: data.incomeGp, state: data.state });
      case "startRoom": return C.startRoom(d.room, { pay: !!d.pay });
      case "removeRoom": if ( await confirm("Tear it down", "<p>Remove this room and its facility from the charter?</p>") ) { this.selected = null; await C.removeRoom(d.room); } return;
      case "payTreasury": return C.payFromTreasury();
      case "withdraw": return this.#withdraw();
      case "project": return this.#newProject(d.kind, d.room);
      case "finishProject": return C.finishProjectNow(d.id);
      case "cancelProject": if ( await confirm("Cancel the project", "<p>Cancel it? Money already paid isn't returned.</p>") ) await C.cancelProject(d.id); return;
      case "newThreat": return this.#newThreat();
      case "threatStep": return C.stepThreat(d.id, Number(d.d));
      case "tier": return C.upgradeTier(d.room, { pay: !!d.pay });
      case "extend": return C.extendRoom(d.room, d.lot, { pay: !!d.pay });
      case "buyLand": return C.buyLand(d.parcel, { pay: !!d.pay });
      case "ground": return C.buildGround(d.key, { pay: !!d.pay });
      case "gardenTier": return C.upgradeGarden({ pay: !!d.pay });
      case "look": { await C.setIdentity({ color: data.color }); return C.setLook({ style: data.style, emblem: data.emblem, street: String(data.street ?? "").trim(), bg: String(data.bg ?? "").trim() }); }
      case "pickBg": {
        const input = form.querySelector('[name="bg"]');
        const FP = foundry.applications.apps?.FilePicker?.implementation ?? FilePicker;
        return new FP({ type: "image", current: input.value, callback: path => { input.value = path; } }).browse();
      }
      case "threatVisible": { const k = W.getClock(d.id); if ( k ) await W.saveClock({ ...k, playerVisible: !k.playerVisible }); return; }
      case "threatRemove": if ( await confirm("Remove the threat", "<p>Remove this threat and its clock?</p>") ) await W.deleteClock(d.id); return;
      case "person": return this.#person(d.id);
      case "personRemove": return C.removePerson(d.id);
      case "loyalty": return C.nudgeLoyalty(Number(d.d), { id: d.id });
    }
  }

  /** Plant, harvest or clear a bed. Herbs and the roll are Campaign Professions'; the bed is the charter's (the GM writes it). */
  async #garden(act, bed) {
    const P = gardenApi();
    const g = L.gardenOf(this.#scene.c.garden), b = g.beds[bed];
    if ( !b ) return;
    if ( !game.user.isGM && !game.users.activeGM ) return ui.notifications.warn("A GM has to be connected to tend the garden.");
    const send = (op, data) => game.user.isGM ? (op === "plant" ? C.gardenPlant(data) : C.gardenEmpty(data))
      : game.socket.emit(SOCKET, { type: "chGarden", op, ...data });
    if ( act === "clearBed" ) return send("empty", { bed, from: ["spoiled"] });
    const who = P ? (this.#growers(P).find(a => a.id === this.grower) ?? this.#growers(P)[0]) : null;
    if ( !who ) return;
    if ( act === "plant" ) {
      const lotId = this.element.querySelector("[data-ch-plant-lot]")?.value;
      const herb = P.herbs(who).find(h => h.lotId === lotId);
      if ( !herb || b.state !== "empty" ) return;
      if ( !L.gardenGrows(g.tier, herb.rarity) ) return ui.notifications.warn(`The garden can't grow ${herb.name} yet.`);
      const cut = await P.takeCutting(who, lotId);
      if ( !cut ) return;
      this.planting = null;
      await send("plant", { bed, herb: cut, by: who.name });
      return ui.notifications.info(`${who.name} plants ${cut.name} in bed ${bed + 1}.`);
    }
    if ( act === "harvest" && b.state === "ripe" ) {
      const R = L.GARDEN.rarity[b.herb?.rarity] ?? L.GARDEN.rarity.common;
      // The bed is emptied first, so two herbalists can't harvest the same bed.
      await send("empty", { bed, from: ["ripe"] });
      await P.harvest(who, b.herb, { dc: R.dc, outcome: total => L.harvestOutcome(total, b.herb?.rarity), where: `${this.#scene.c.name}'s herb garden` });
    }
  }

  async #newProject(kind, roomId) {
    const c = this.#scene.c;
    const room = roomId ? c.rooms.find(r => r.id === roomId) : null;
    const f = room?.facilityId ? c.facilities.find(x => x.id === room.facilityId) : null;
    const next = f ? L.nextSize(f.size) : null;
    const defaults = kind === "repair" ? { name: room?.lotId === "hall" && L.roomState(room, c.facilities) === "rundown" ? "Repair the charter's room" : `Repair: ${room?.label}`, days: room?.lotId === "hall" ? 10 : 7, cost: room?.lotId === "hall" ? 50 : 25 }
      : kind === "upgrade" ? { name: `Enlarge: ${room?.label}`, days: L.FACILITY_SIZES[next]?.days ?? 20, cost: Math.max(0, (L.FACILITY_SIZES[next]?.buildGp ?? 0) - (L.FACILITY_SIZES[f?.size]?.buildGp ?? 0)) }
      : { name: "", days: 7, cost: 0 };
    const r = await ask(kind === "custom" ? "New project" : defaults.name, `${row("Project", `<input type="text" name="name" value="${esc(defaults.name)}" placeholder="Reinforce the gate">`)}
      ${row("Days", `<input type="number" name="days" min="1" value="${defaults.days}">`, "It moves on at each Dawn.")}
      ${row("Cost (gp)", `<input type="number" name="cost" min="0" step="1" value="${defaults.cost}">`)}
      <label class="cui-check cl-check"><input type="checkbox" name="pay" ${defaults.cost ? "checked" : ""}> Pay it from the treasury now (${gp(c.treasuryCp)} in it)</label>`, { label: "Start", icon: "fa-solid fa-hammer" });
    if ( !r ) return;
    await C.addProject({ kind, roomId: room?.id ?? null, name: r.name || defaults.name || "A project", days: r.days, costGp: r.cost, pay: !!r.pay });
  }

  async #newThreat() {
    const rooms = [["", "The whole charter"], ...this.#scene.c.rooms.map(r => [r.id, r.label])];
    const r = await ask("New threat", `${row("Name", `<input type="text" name="name" placeholder="Raiders watching the walls">`)}
      ${row("Kind", `<select name="kind">${opts(Object.entries(C.THREAT_KINDS).filter(([k]) => k !== "blight" || threat().on).map(([k, v]) => [k, tt(v)]), "raid")}</select>`)}
      ${row("Where", `<select name="roomId">${opts(rooms, "")}</select>`, tt("Fire, collapse and thieves show at the room; blight creeps into it."))}
      ${row("Segments", `<input type="number" name="size" min="2" max="12" value="6">`)}
      <label class="cui-check cl-check"><input type="checkbox" name="playerVisible"> Players can see it</label>`, { label: "Add", icon: "fa-solid fa-plus" });
    if ( r ) await C.saveThreat({ ...r, size: Number(r.size) || 6, roomId: r.roomId || null, playerVisible: !!r.playerVisible });
  }

  async #person(id) {
    const c = this.#scene.c;
    const p = c.people.find(x => x.id === id) ?? { wageGp: 1, token: "orc" };
    const rooms = [["", "Nowhere in particular"], ...c.rooms.map(r => [r.id, r.label]), ...((c.grounds ?? []).includes("garden") ? [["garden", "The herb garden"]] : [])];
    const r = await ask(id ? "Edit hireling" : "Hire someone", `${row("Name", `<input type="text" name="name" value="${esc(p.name ?? "")}">`)}
      ${row("Title", `<input type="text" name="role" value="${esc(p.role ?? "")}" placeholder="Smith, cook, gate guard">`)}
      ${row("Job", `<select name="job">${opts(Object.entries(L.JOBS), L.job(p))}</select>`, "Staff in a crafting room give +1 at its station; in the vault, +1 against thieves. Guards: +1 against thieves each, at most +2.")}
      ${row("Works in", `<select name="roomId">${opts(rooms, p.roomId ?? "")}</select>`, "Guards with no room stand at the gate. A gardener rerolls a spoiled bed once.")}
      ${row("Loyalty", `<select name="loyalty">${opts(L.LOYALTY_LABELS.map((l, i) => [String(i), `${i}: ${l}`]).slice(1), String(L.loyalty(p)))}</select>`)}
      ${row("Wage a turn (gp)", `<input type="number" name="wageGp" min="0" step="0.5" value="${p.wageGp ?? 1}">`, "Added to each turn's upkeep.")}`, { label: "Save" });
    if ( r ) await C.savePerson({ ...r, token: p.token, id: p.id });
  }

  /** Put money in: from one of your own characters (a player's goes through the GM). */
  async #deposit() {
    const gm = game.user.isGM;
    const actors = game.actors.filter(a => a.type === "character" && (gm ? a.hasPlayerOwner || a.isOwner : a.isOwner));
    if ( !actors.length ) return ui.notifications.warn("You have no character to pay from.");
    if ( !gm && !game.users.activeGM ) return ui.notifications.warn("A GM has to be connected to take money into the treasury.");
    const v = coinValues();
    const r = await ask("Put money into the treasury", `${row("From", `<select name="actor">${opts(actors.map(a => [a.id, `${a.name} (${gp(L.walletCp(a.system.currency, v))})`]), actors[0].id)}</select>`)}
      ${row("Amount (gp)", `<input type="number" name="amount" min="0.01" step="0.01" value="10">`)}`, { label: "Pay in", icon: "fa-solid fa-coins" });
    if ( !r ) return;
    const actor = game.actors.get(r.actor);
    const cp = Math.round((Number(r.amount) || 0) * 100);
    if ( !actor || cp <= 0 ) return;
    const res = L.payCoins(actor.system.currency, cp, v);
    if ( !res.ok ) return ui.notifications.warn(`${actor.name} doesn't have ${gp(cp)}.`);
    const update = {};
    for ( const k of ["pp", "gp", "ep", "sp", "cp"] ) update[`system.currency.${k}`] = res.wallet[k];
    await actor.update(update);
    if ( gm ) await C.treasury({ cp, text: `Paid in by ${actor.name}`, by: game.user.name });
    else game.socket.emit(SOCKET, { type: "chDeposit", cp, actorName: actor.name, userName: game.user.name });
    ui.notifications.info(`${actor.name} puts ${gp(cp)} into the treasury.`);
  }

  async #withdraw() {
    const c = this.#scene.c;
    const actors = game.actors.filter(a => a.type === "character");
    if ( !actors.length ) return;
    const r = await ask("Take money out of the treasury", `${row("To", `<select name="actor">${opts(actors.map(a => [a.id, a.name]), actors[0].id)}</select>`)}
      ${row("Amount (gp)", `<input type="number" name="amount" min="0.01" step="0.01" value="10">`, `${gp(c.treasuryCp)} in the treasury.`)}
      ${row("For", `<input type="text" name="why" placeholder="Supplies for the trek">`)}`, { label: "Take out", icon: "fa-solid fa-money-bill-transfer" });
    if ( !r ) return;
    const actor = game.actors.get(r.actor);
    const cp = Math.round((Number(r.amount) || 0) * 100);
    if ( !actor || cp <= 0 ) return;
    if ( cp > (Number(c.treasuryCp) || 0) ) return ui.notifications.warn(`The treasury only has ${gp(c.treasuryCp)}.`);
    const ok = await C.treasury({ cp: -cp, text: `Taken out by ${actor.name}${r.why ? `: ${r.why}` : ""}`, by: game.user.name });
    if ( !ok ) return;
    const add = coinsFor(cp), cur = actor.system.currency;
    await actor.update({ "system.currency.gp": (cur.gp || 0) + add.gp, "system.currency.sp": (cur.sp || 0) + add.sp, "system.currency.cp": (cur.cp || 0) + add.cp });
  }
}

/** Campaign Professions' garden API, when it's active and new enough. */
function gardenApi() {
  const m = game.modules.get("campaign-professions");
  return m?.active ? m.api?.garden ?? null : null;
}

/** A player's deposit or garden work, recorded by the lead GM. */
export function onSocket(msg) {
  if ( !game.users.activeGM?.isSelf ) return;
  if ( msg?.type === "chGarden" ) return msg.op === "plant" ? C.gardenPlant({ bed: msg.bed, herb: msg.herb, by: msg.by }) : C.gardenEmpty({ bed: msg.bed, from: msg.from ?? ["spoiled"] });
  if ( msg?.type !== "chDeposit" ) return;
  const cp = Math.round(Number(msg.cp) || 0);
  if ( cp > 0 ) C.treasury({ cp, text: `Paid in by ${msg.actorName}`, by: msg.userName });
}

Hooks.once("ready", () => game.socket.on(SOCKET, onSocket));

/** The planet explorer: look, fly, drive and plan routes on any world, from the same desk as Mission Control. */
import { fitNow } from "../fit";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { type D3, dirOf, Globe } from "./globe";
import { Dust } from "./dust";
import { Afoot, SNACKS, Tune, type Use } from "./afoot";
import { Dogelon, getStock } from "./dogelons";
import { Rocks } from "./rocks";
import { SITES, type Site } from "./sites";
import { Structures } from "./structures";
import { type Moment, momentOf } from "../history";
import { telly as makeTelly } from "./telly";
import { gather } from "./files";
import { type Craft, makeRocket, makeRover } from "./kit";
import { angle, bearing, type How, type LonLat, type Route, toLL } from "./route";
import { ringGeo, Sky } from "./sky";
import { device } from "./lite";
import { Town } from "./town";
import { setNight } from "./brick";
import { Chat, type Extra, snapshot } from "./chat";
import type { Folk } from "./cast";
import { isToday, when } from "./launches";
import { STAGES, Voyage } from "./voyage";
import { helio, julian, type Spot, sunDir, WORLDS, type World, worldOf } from "./worlds";

const RAD = Math.PI / 180;
type Place = [name: string, code: string, lat: number, lon: number, size: number, origin: string];
const KIND: Record<string, string> = { AA: "Crater", MO: "Mountain", PL: "Plain", CH: "Canyon", CM: "Canyon", VA: "Valley", RI: "Rille", DO: "Ridge", PA: "Volcanic crater", TH: "Volcanic dome", TA: "Highland", FO: "Trough", RU: "Cliff", PM: "High plain", LF: "Landing site", ME: "Sea", OC: "Ocean", SI: "Bay", LC: "Lake", LA: "Lake", FA: "Bright spot", MA: "Dark spot", RE: "Region", LI: "Line", CR: "Corona", CA: "Chain of craters", CO: "Hills", LB: "Maze", UN: "Dunes", TE: "Tile-like ground", FL: "Flow", MN: "Mesa", SC: "Cliffs", VS: "Wrinkle ridge", ER: "Active volcano", PR: "Cape", PE: "Island", IN: "Island", RT: "Net of ridges", LG: "Large ring", AS: "Scar", FR: "Ground", AR: "Arc", FE: "Bright streak", FT: "Bright streak", SU: "Groove", AL: "Bright spot", LE: "Hummocky ground", CB: "Cavities", VI: "Wind streaks", FM: "River", SF: "Satellite crater" };
const HOW: How[] = [{ id: "walk", name: "Walk", max: 20, speed: 1.1, hours: 7 }, { id: "rover", name: "Rover", max: 25, speed: 4.2, hours: 10 }, { id: "hop", name: "Starship", max: 90, speed: 0, hours: 24, hop: true }];
const el = <K extends keyof HTMLElementTagNameMap>(t: K, c = "", s = "") => { const e = document.createElement(t); if (c) e.className = c; if (s) e.textContent = s; return e; };
export const deskKey = (label: string, lens: string, on: () => void) => { const b = el("button", `key ${lens}`); b.type = "button"; b.append(el("span", "", label)); b.addEventListener("click", on); return b; };
const dist = (m: number) => (m < 1000 ? `${Math.round(m)} m` : m < 1e5 ? `${(m / 1000).toFixed(1)} km` : m < 1e9 ? `${Math.round(m / 1000).toLocaleString("en")} km` : `${(m / 1e9).toFixed(2)}M km`);
const deg = (v: number, p: string, n: string) => `${Math.abs(v).toFixed(2)}° ${v >= 0 ? p : n}`;
const WIND = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
const wind = (b: number) => WIND[Math.round(b / 45) % 8]!;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const wrap = (l: number) => ((((l + 180) % 360) + 360) % 360) - 180;
type Mode = "look" | "fly" | "drive" | "walk";
export type ExplorerOptions = { host: HTMLElement; base: string; world?: string; spot?: string; /** open on the list of worlds */ pick?: boolean; onClose: () => void; onStars: () => void; onCraft?: () => void; sound?: () => boolean };

/** Smoothing edges is cheap on a strong graphics chip and slow on a small one, so ask which this is. */
const strongGpu = () => { try { const g = document.createElement("canvas").getContext("webgl2", { powerPreference: "high-performance" }), x = g?.getExtension("WEBGL_debug_renderer_info"), n = g && x ? String(g.getParameter(x.UNMASKED_RENDERER_WEBGL)) : ""; g?.getExtension("WEBGL_lose_context")?.loseContext(); return /nvidia|geforce|rtx|gtx|quadro|radeon (rx|pro)|\barc\b|apple/i.test(n) && !/llvmpipe|swiftshader/i.test(n); } catch { return false; } };
export function openExplorer(o: ExplorerOptions) {
  const root = el("div", "xp desk-app"), board = el("div", "xp-board"), canvas = el("canvas"), marks = el("div", "xp-marks"), desk = el("div", "desk xp-desk");
  root.append(board, desk);
  board.append(canvas, marks);
  o.host.append(root);
  const phone = matchMedia("(pointer: coarse)").matches || innerWidth < 760;
  const R = new THREE.WebGLRenderer({ canvas, antialias: phone || strongGpu(), stencil: true, powerPreference: "high-performance" });
  device.lite = phone; R.debug.checkShaderErrors = !!import.meta.env.VITE_DBG;
  R.autoClear = false;
  R.outputColorSpace = THREE.SRGBColorSpace;
  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 100), nextCam = new THREE.PerspectiveCamera(46, 1, 1, 1e6), skyCam = new THREE.PerspectiveCamera(46, 1, 0.01, 20);
  const pm = new THREE.PMREMGenerator(R), env = pm.fromScene(new RoomEnvironment(), 0.04).texture;

  let w: World = worldOf(o.world ?? "mars") ?? worldOf("mars")!, globe!: Globe, sky!: Sky, places: Place[] = [], gen = 0, dead = false;
  let mode: Mode = "look";
  /** Looking: a point on the ground, and the camera hung off it. */
  const view = { lon: 0, lat: 0, range: 1e7, head: 0, tilt: 0 };
  /** Driving and flying: a craft with a place, a heading and a speed. */
  const craft = { dir: [0, 0, 1] as D3, alt: 0, head: 0, pitch: 0, roll: 0, v: 0, vy: 0, ground: 0, up: true, camHead: 0, camPitch: 0.24, lag: 0, spin: 0, throttle: 0.5, boost: false, sit: null as number | null };
  let rover: Craft | null = null, rocket: Craft | null = null, lastCam: D3 = [0, 0, 1];
  const sun = new THREE.Vector3(0, 0, 1), sunTo = new THREE.Vector3();
  let hour = 10.4, realTime = false;
  let roverP: Promise<void> | null = null;
  const getRover = () => (roverP ??= makeRover(o.base).then((c) => { if (dead) return; rover = c; c.root.visible = false; actors.add(c.root); }).catch(() => { roverP = null; }));
  const lights = { key: new THREE.DirectionalLight(0xffffff, 3), hemi: new THREE.HemisphereLight(0xffffff, 0x442211, 0.7) };
  const extras = new THREE.Group(), actors = new THREE.Scene();
  let route: { r: Route; a: LonLat; b: LonLat; an: string; bn: string; how: How } | null = null;
  let line: Line2 | null = null, lineC: D3 = [0, 0, 0], lineLift = 0, ride = -1;
  let cloudM: THREE.Mesh | null = null, rings: THREE.Mesh | null = null;
  let town: Town | null = null, chat: Chat | null = null, perk = 0, eyeOff = false, voyage: Voyage | null = null, parked: Voyage | null = null;
  let built: Structures | null = null, dust: Dust | null = null, rocks: Rocks | null = null, free: D3 | null = null;
  let fly: { t: number; dur: number; a: typeof view; b: typeof view; hump: number; done?: () => void; to: Mode } | null = null;

  const enu = (d: D3) => { const c = Math.hypot(d[0], d[2]) || 1e-9, e: D3 = [d[2] / c, 0, -d[0] / c], n: D3 = [0, 0, 0]; n[0] = d[1] * e[2] - d[2] * e[1]; n[1] = d[2] * e[0] - d[0] * e[2]; n[2] = d[0] * e[1] - d[1] * e[0]; return { e, n, u: d }; };
  const fwd = (d: D3, head: number): D3 => { const { e, n } = enu(d), s = Math.sin(head * RAD), c = Math.cos(head * RAD); return [n[0] * c + e[0] * s, n[1] * c + e[1] * s, n[2] * c + e[2] * s]; };
  /** Slide along the globe and keep pointing the same way. */
  const slide = (d: D3, head: number, m: number): { d: D3; head: number } => {
    const f = fwd(d, head), a = m / w.R, c = Math.cos(a), s = Math.sin(a), n: D3 = [d[0] * c + f[0] * s, d[1] * c + f[1] * s, d[2] * c + f[2] * s], g: D3 = [f[0] * c - d[0] * s, f[1] * c - d[1] * s, f[2] * c - d[2] * s], b = enu(n);
    return { d: n, head: Math.atan2(g[0] * b.e[0] + g[1] * b.e[1] + g[2] * b.e[2], g[0] * b.n[0] + g[1] * b.n[1] + g[2] * b.n[2]) / RAD };
  };

  /* ------------------------------------------------------------------ the desk */
  const read = (label: string) => { const b = el("div", "read"), v = el("output"); b.append(el("span", "", label), v); return { b, v }; };
  const worldKey = el("button", "xp-world"), wPic = el("i"), wName = el("b"), wSub = el("span");
  worldKey.type = "button"; { const t = el("div"); t.append(wName, wSub); worldKey.append(wPic, t); }
  worldKey.addEventListener("click", () => sheet("worlds"));
  const keys = { look: deskKey("Look", "amber", () => setMode("look")), drive: deskKey("Drive", "green", () => (mode === "look" && w.kind === "rock" ? land(view.lon, view.lat) : setMode("drive"))), fly: deskKey("Fly", "blue", () => setMode("fly")), route: deskKey("Route", "red", () => sheet("route")), views: deskKey("Views", "white", () => sheet("views")) };
  const rd = { lat: read("Lat"), lon: read("Lon"), el: read("Ground"), alt: read("Height"), spd: read("Speed"), hdg: read("Heading") };
  const mWorld = el("div", "mod mod-world"), mKeys = el("div", "mod mod-keys"), mRead = el("div", "mod mod-read"), mTime = el("div", "mod mod-time");
  mWorld.append(worldKey);
  mKeys.append(keys.look, keys.drive, keys.fly, keys.route, keys.views);
  mRead.append(...Object.values(rd).map((x) => x.b));
  const time = el("input", "lever"), timeL = el("label", "", "Local time"), timeV = el("output"), nowB = deskKey("Real time", "white small", () => { realTime = !realTime; paint(); });
  time.type = "range"; time.min = "0"; time.max = "24"; time.step = "0.05"; time.value = String(hour); time.id = "xp-time"; timeL.htmlFor = "xp-time";
  time.addEventListener("input", () => { hour = +time.value; realTime = false; paint(); });
  { const t = el("div", "mod-top"); t.append(timeL, timeV); mTime.append(t, time, nowB); }
  const back = el("button", "xp-back", "Mission Control");
  back.type = "button"; back.addEventListener("click", () => o.onClose());
  const find = el("div", "xp-find"), box = el("input"), hits = el("ul");
  box.type = "search"; box.placeholder = "Find a place"; box.setAttribute("aria-label", "Find a place on this world"); box.autocomplete = "off"; box.spellcheck = false;
  find.append(box, hits); hits.hidden = true;
  const card = el("section", "xp-card"), panel = el("section", "xp-sheet"), note = el("p", "xp-note"), wait = el("div", "xp-wait"), waitName = el("b"), waitSay = el("span"), waitBar = el("div", "xp-bar"), waitFill = el("i"), waitGo = el("button", "", "Go now"), credit = el("p", "xp-credit");
  card.hidden = panel.hidden = true; note.setAttribute("role", "status");
  const stick = el("div", "xp-stick"), nub = el("i"), boost = el("button", "xp-boost", "Boost"), climb = el("div", "xp-climb"), upB = el("button", "", "Up"), dnB = el("button", "", "Down");
  stick.append(nub); boost.type = upB.type = dnB.type = "button"; climb.append(upB, dnB);
  board.append(back, find, card, panel, note, credit, stick, climb, boost, wait);
  desk.append(mWorld, mKeys, mRead, mTime);
  waitBar.setAttribute("role", "progressbar"); waitBar.append(waitFill); waitGo.type = "button"; wait.append(waitName, waitSay, waitBar, waitGo);

  /* ------------------------------------------------------------------ loading: nothing is shown until it is whole */
  let held: { from: number; most: number; part: number; base: number; quiet: number; done: () => void; files: boolean; /** still getting something else ready */ block?: boolean; /** drawing behind the cover, so nothing is new when it lifts */ warm?: number } | null = null;
  const showPart = (v: number) => { if (!held) return; held.part = Math.max(held.part, Math.min(1, v)); waitFill.style.transform = `scaleX(${held.part})`; waitBar.setAttribute("aria-valuenow", String(Math.round(held.part * 100))); };
  /** Cover the view. `base` is how much of the bar the files take; the rest is the ground being built. */
  const cover = (name: string, line: string, base: number, done: () => void) => {
    waitName.textContent = name; waitSay.textContent = line; waitGo.hidden = true; waitFill.style.transform = "scaleX(0)"; wait.classList.add("on");
    held = { from: performance.now(), most: 0, part: 0, base, quiet: 0, done, files: base > 0 };
  };
  const reveal = () => { const h = held; if (!h) return; held = null; showPart(1); wait.classList.remove("on"); h.done(); };
  waitGo.addEventListener("click", reveal);
  /** Called every frame while covered: lift the cover once all the ground is there. */
  const watchLoad = () => {
    const h = held; if (!h) return;
    const age = performance.now() - h.from;
    if (age > 25000) waitGo.hidden = false;
    if (h.files) { if (age > 90000) reveal(); return; }
    const left = globe.left; h.most = Math.max(h.most, left, 1);
    showPart(h.base + (1 - h.base) * 0.98 * (1 - left / h.most));
    // Only ever lifted on ground that is whole, all the way round.
    h.quiet = left === 0 ? h.quiet + 1 : 0;
    const set = !h.block && (mode === "look" || age > 20000 || ((built?.ready ?? true) && (town?.ready ?? true)));
    if (h.warm) { if (++h.warm > 5) reveal(); } else if ((h.quiet > 3 && set) || age > 90000) h.warm = 1;
  };

  let noteT = 0;
  const say = (t: string, ms = 5200) => { note.textContent = t; note.classList.add("on"); clearTimeout(noteT); noteT = window.setTimeout(() => note.classList.remove("on"), ms); };
  const paint = () => {
    for (const k of ["look", "fly", "drive"] as const) { keys[k].classList.toggle("lit", mode === k); keys[k].setAttribute("aria-pressed", String(mode === k)); }
    keys.drive.disabled = w.kind !== "rock";
    keys.route.classList.toggle("lit", !!route || panelOf === "route"); keys.views.classList.toggle("lit", panelOf === "views");
    nowB.classList.toggle("lit", realTime);
    const h = realTime ? localHour() : hour; timeV.textContent = `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.floor((h % 1) * 60)).padStart(2, "0")}`; if (realTime) time.value = String(h);
    root.dataset.mode = mode; boost.textContent = mode === "walk" ? "Run" : "Boost";
    wName.textContent = w.name; wSub.textContent = "Change world"; { const im = `url("${o.base}thumb/${w.id}.webp")`; if (wPic.style.backgroundImage !== im) wPic.style.backgroundImage = im; }
  };
  const here = (): LonLat => (mode === "look" ? [view.lon, view.lat] : toLL(craft.dir));
  const localHour = () => { const s = sunDir(w, julian(Date.now())), [lo] = toLL(s); return (((12 + (wrap(here()[0] - lo) / 15)) % 24) + 24) % 24; };

  /* ------------------------------------------------------------------ places */
  const flyTo = (lon: number, lat: number, range: number, tilt = 48, head = 0, done?: () => void, to: Mode = "look") => {
    if (mode !== "look") setMode("look", true);
    void globe.near(o.base, lon, lat);
    const b = { lon, lat, range, tilt, head: view.head + wrap(head - view.head) }, gap = angle([view.lon, view.lat], [lon, lat]);
    fly = { t: 0, dur: clamp(1 + gap * 0.9 + Math.abs(Math.log(range / view.range)) * 0.22, 1.1, 3.8), a: { ...view }, b, hump: Math.max(0, Math.log(Math.max(1, (gap * w.R * 1.6) / Math.max(view.range, range)))), done, to };
  };
  const showSpot = (s: { name: string; lon: number; lat: number; range: number; line: string; kind?: string; size?: number }) => {
    flyTo(s.lon, s.lat, s.range, w.kind === "rock" ? 52 : 40);
    const h = w.kind === "rock" ? globe.height(s.lon, s.lat, 400) / globe.ex : 0;
    card.replaceChildren();
    const x = el("button", "xp-x", "Close"); x.type = "button"; x.addEventListener("click", () => { card.hidden = true; });
    const facts = [s.kind, s.size ? dist(s.size * 1000) + " across" : "", deg(s.lat, "N", "S"), deg(s.lon, "E", "W"), w.kind === "rock" && w.src !== "made" ? `${Math.abs(Math.round(h)).toLocaleString("en")} m ${h < 0 ? "below" : "above"} average` : ""].filter(Boolean);
    const acts = el("div", "xp-acts");
    if (w.kind === "rock") acts.append(deskKey("Land here", "green", () => { card.hidden = true; const q = siteOf(s.name); if (q) visit(q); else land(s.lon, s.lat, undefined, undefined, s.name); }), deskKey("Route to here", "red", () => { card.hidden = true; plan.b = { name: s.name, at: [s.lon, s.lat] }; sheet("route"); }));
    else acts.append(deskKey(w.kind === "gas" ? "Dive in" : "Fly close", "blue", () => { card.hidden = true; land(s.lon, s.lat); }));
    { const ms = (siteOf(s.name)?.moments ?? []).map(momentOf).filter((m): m is Moment => !!m); if (ms.length) acts.append(deskKey("Watch what happened", "amber", () => watch(ms))); }
    card.append(x, el("h2", "", s.name), el("p", "facts", facts.join(", ")), el("p", "", s.line), acts);
    card.hidden = false; panel.hidden = true; panelOf = ""; paint();
  };
  /** Set down beside what is standing here, looking at it. */
  const visit = (q: Site) => { const s = slide(dirOf(q.lon, q.lat), q.stand[1], q.stand[0]), [lo, la] = toLL(s.d); gaze = q.stand[0] > 90 && w.kind === "rock" ? 1 : 0; if (built) built.visiting = q.name; land(lo, la, s.head + 180 - (q.stand[0] < 40 ? 17 : 7), undefined, q.name); const ms = (q.moments ?? []).map(momentOf).filter((m): m is Moment => !!m); tvKey?.remove(); tvKey = null; tag?.remove(); tag = null; if (q.kind === "Imagined" || q.line.startsWith("Planned")) { tag = el("p", "xp-tag", q.kind === "Imagined" && !q.line.startsWith("Planned") ? "Imagined. This is not really there." : "Planned. Not there yet."); board.append(tag); } if (ms.length) { tvKey = deskKey("Watch what happened here", "amber", () => watch(ms)); tvKey.classList.add("xp-tvkey"); board.append(tvKey); } };
  let tvKey: HTMLElement | null = null, tag: HTMLElement | null = null;
  const siteOf = (name: string) => SITES[w.id]?.find((q) => q.name === name);
  const placeSpot = (p: Place) => ({ name: p[0], lon: p[3], lat: p[2], range: clamp(p[4] * 2600, w.R * 0.012, w.R * 2.4), line: p[5] ? `Name: ${p[5].replace(/\.$/, "")}.` : "", kind: KIND[p[1]] ?? "Place", size: p[4] });
  const search = (q: string) => { const s = q.trim().toLowerCase(); if (!s) return w.spots.map((x) => ({ ...x, kind: siteOf(x.name)?.kind ?? "Worth seeing" })); const a = w.spots.filter((x) => x.name.toLowerCase().includes(s)), have = new Set(a.map((x) => x.name)); return [...a.map((x) => ({ ...x, kind: siteOf(x.name)?.kind ?? "Worth seeing" })), ...places.filter((p) => !have.has(p[0]) && p[0].toLowerCase().includes(s)).sort((x, y) => +!x[0].toLowerCase().startsWith(s) - +!y[0].toLowerCase().startsWith(s) || y[4] - x[4]).slice(0, 24).map(placeSpot)]; };
  const list = (ul: HTMLElement, q: string, pick: (s: ReturnType<typeof search>[number]) => void) => { const r = search(q); ul.replaceChildren(...(r.length ? r.map((s) => { const li = el("li"), b = el("button"); b.type = "button"; b.append(el("b", "", s.name), el("span", "", s.kind)); b.addEventListener("click", () => pick(s)); li.append(b); return li; }) : [el("li", "none", `Nothing on ${w.name} matches that.`)])); ul.hidden = false; };
  box.addEventListener("focus", () => list(hits, box.value, choose)); box.addEventListener("input", () => list(hits, box.value, choose));
  /** A little television, for the moments that happened where you are. */
  let telly: HTMLElement | null = null;
  const watch = (ms: Moment[], k = 0) => {
    telly?.remove(); telly = makeTelly(ms[k]!, () => { telly?.remove(); telly = null; }, ms.length > 1 ? deskKey("Next moment", "white small", () => watch(ms, (k + 1) % ms.length)) : undefined); board.append(telly);
  };
  const choose = (s: ReturnType<typeof search>[number]) => { hits.hidden = true; box.value = ""; box.blur(); showSpot(s); };
  board.addEventListener("pointerdown", (e) => { if (!find.contains(e.target as Node)) hits.hidden = true; });

  /* ------------------------------------------------------------------ sheets: worlds, route, views */
  let panelOf: "" | "worlds" | "route" | "views" = "";
  const plan: { a: { name: string; at: LonLat } | null; b: { name: string; at: LonLat } | null; how: How } = { a: null, b: null, how: HOW[1]! };
  const sheet = (k: typeof panelOf) => {
    if (panelOf === k || !k) { panelOf = ""; panel.hidden = true; paint(); return; }
    panelOf = k; panel.hidden = false; card.hidden = true; panel.className = `xp-sheet ${k}`; panel.replaceChildren();
    const x = el("button", "xp-x", "Close"); x.type = "button"; x.addEventListener("click", () => sheet("")); panel.append(x);
    if (k === "worlds") {
      panel.append(el("h2", "", "Where to?"));
      const wrapL = el("div", "xp-worlds"), groups = [...new Set(WORLDS.map((q) => q.group))];
      for (const g of groups) { const s = el("section"); s.append(el("h3", "", g)); const r = el("div"); for (const q of WORLDS.filter((v) => v.group === g)) { const b = el("button"), i = el("i"); b.type = "button"; i.style.backgroundImage = `url(${o.base}thumb/${q.id}.webp)`; b.append(i, el("span", "", q.name)); if (q.id === w.id) b.setAttribute("aria-current", "true"); b.addEventListener("click", () => { sheet(""); void go(q.id); }); r.append(b); } s.append(r); wrapL.append(s); }
      const st = el("section"); st.append(el("h3", "", "Beyond")); const r = el("div"), b = el("button"), i = el("i", "stars"); b.type = "button"; b.append(i, el("span", "", "The stars")); b.addEventListener("click", o.onStars); r.append(b); if (o.onCraft) { const v = el("button"), q = el("i"); v.type = "button"; q.style.backgroundImage = `url(${o.base}craft/thumb/iss.webp)`; v.append(q, el("span", "", "Spacecraft")); v.addEventListener("click", o.onCraft); r.append(v); } st.append(r); wrapL.append(st);
      panel.append(wrapL);
    } else if (k === "views") {
      panel.append(el("h2", "", "Views"));
      const row = (t: string, opts: [string, boolean, () => void][]) => { const d = el("div", "xp-row"); d.append(el("span", "", t)); const g = el("div"); for (const [n, on, fn] of opts) { const b = deskKey(n, "white small", () => { fn(); panelOf = ""; sheet("views"); }); b.classList.toggle("lit", on); b.setAttribute("aria-pressed", String(on)); g.append(b); } d.append(g); panel.append(d); };
      row("Map", [["World", globe.look === 0, () => { globe.look = 0; }], ["Heights", globe.look === 1, () => { globe.look = 1; }]]);
      if (w.kind === "rock") row("Relief", ([1, 2, 5] as const).map((n) => [n === 1 ? "True" : `${n} times`, globe.ex === n, () => { globe.ex = n; buildLine(); }]));
      row("Names", [["Show", names, () => { names = true; }], ["Hide", !names, () => { names = false; }]]);
      row("Grid", [["Show", globe.gridOn, () => { globe.gridOn = true; }], ["Hide", !globe.gridOn, () => { globe.gridOn = false; }]]);
      if (w.clouds) row("Clouds", [["Show", clouds, () => { clouds = true; }], ["Hide", !clouds, () => { clouds = false; }]]);
      panel.append(el("p", "small", w.src === "measured" ? `The shape of ${w.name} is measured from orbit. Ground smaller than ${dist(w.id === "moon" ? 14000 : w.id === "earth" ? 14000 : 7400)} is modelled, except at famous places, where the measurements are much finer.` : w.src === "relief" ? `The shape of ${w.name} is worked out from relief maps, so heights are close but not exact. Small detail is modelled.` : w.kind === "rock" ? `The picture of ${w.name} is real. Nobody has measured all its heights, so the hills here are modelled.` : "The colours are real. The cloud shapes are modelled."));
      if (w.id === "earth") panel.append(el("p", "small", "The towns and the people are imagined. The factories are real places, but where each wall and machine stands inside is a fair guess from public photos. Dogelon model by Edwin. Movement from Microsoft Rocketbox, MIT licence. Launch dates from The Space Devs."));
    } else routeSheet();
    paint();
  };
  let names = true, clouds = true;
  const routeSheet = () => {
    if (w.kind !== "rock") { panel.append(el("h2", "", "No roads here"), el("p", "", `${w.name} has no ground to cross. Take the rocket and fly.`)); return; }
    if (!plan.a) { const [lo, la] = here(); plan.a = { name: "Where I am", at: [lo, la] }; }
    panel.append(el("h2", "", "Plan a route"));
    const pick = (which: "a" | "b", label: string) => {
      const f = el("div", "xp-pick"), i = el("input"), u = el("ul"); u.hidden = true; i.type = "search"; i.value = plan[which]?.name ?? ""; i.placeholder = "Choose a place"; i.setAttribute("aria-label", label); i.autocomplete = "off";
      i.addEventListener("focus", () => { i.select(); list(u, "", take); }); i.addEventListener("input", () => list(u, i.value, take));
      const take = (s: Spot) => { plan[which] = { name: s.name, at: [s.lon, s.lat] }; u.hidden = true; panelOf = ""; sheet("route"); void solve(); };
      f.append(el("span", "", label), i, u); return f;
    };
    panel.append(pick("a", "From"), pick("b", "To"));
    const hs = el("div", "xp-hows"); for (const h of HOW) { const b = deskKey(h.name, "white small", () => { plan.how = h; panelOf = ""; sheet("route"); void solve(); }); b.classList.toggle("lit", plan.how === h); b.setAttribute("aria-pressed", String(plan.how === h)); hs.append(b); } panel.append(hs);
    const r = route;
    if (!plan.b) { panel.append(el("p", "small", "Routes follow the real shape of the ground and avoid slopes that are too steep.")); return; }
    if (!r) return;
    if (r.how.hop) { const P = el("div", "xp-pass"), a = el("div"), b = el("div"), c = el("div", "stub"), im = el("img"); im.src = `${o.base}people/face.webp`; im.alt = ""; a.append(el("span", "", "From"), el("b", "", r.an === "Where I am" ? nearest(...r.a) : r.an)); b.append(el("span", "", "To"), el("b", "", r.bn)); c.append(im, el("b", "", "Starship"), el("span", "", "Window seat")); P.append(c, a, b); panel.append(P); }
    const T = el("div", "xp-total"), days = r.r.hours / r.how.hours;
    const flight = Math.min(Math.PI * Math.sqrt(w.R / w.g), 2 * Math.sqrt((r.r.straight || 1) / w.g)) / 60;
    T.append(el("b", "", dist(r.r.dist)), el("span", "", r.how.hop ? `about ${Math.max(1, Math.round(flight))} minutes in the air` : days < 1 ? `${r.r.hours < 1 ? `${Math.max(1, Math.round(r.r.hours * 60))} minutes` : `${r.r.hours.toFixed(1)} hours`}` : `${Math.ceil(days).toLocaleString("en")} days, ${r.how.hours} hours a day`));
    panel.append(T);
    if (!r.r.ok) panel.append(el("p", "warn", `Too steep for ${r.how.id === "walk" ? "walking" : "the rover"} in places: up to ${Math.round(r.r.steep)}°. Take the rocket, or expect a hard climb.`));
    if (!r.how.hop) panel.append(profile(r.r), el("p", "small", `Climbs ${Math.round(r.r.up).toLocaleString("en")} m, drops ${Math.round(r.r.down).toLocaleString("en")} m. Steepest part ${Math.round(r.r.steep)}°. ${Math.round((r.r.dist / Math.max(r.r.straight, 1) - 1) * 100)}% longer than a straight line.`));
    const acts = el("div", "xp-acts"); acts.append(deskKey(r.how.hop ? "Board" : ride >= 0 ? "Stop" : "Ride it", "green", () => { if (ride >= 0) { ride = -1; sheet("route"); sheet("route"); } else startRide(); }), deskKey("Clear", "white", () => { route = null; plan.a = plan.b = null; ride = -1; buildLine(); sheet(""); })); panel.append(acts);
    const ol = el("ol", "xp-steps"); for (const s of steps(r)) ol.append(el("li", "", s)); panel.append(ol);
  };
  const profile = (r: Route) => {
    const W = 320, H = 74, lo = Math.min(...r.h), hi = Math.max(...r.h), k = Math.max(hi - lo, 60), acc = [0]; for (let i = 1; i < r.pts.length; i++) acc.push(acc[i - 1]! + angle(r.pts[i - 1]!, r.pts[i]!));
    const T = acc[acc.length - 1]! || 1, p = r.h.map((h, i) => `${((acc[i]! / T) * W).toFixed(1)},${(H - 6 - ((h - lo) / k) * (H - 14)).toFixed(1)}`).join(" ");
    const d = el("figure", "xp-prof"); d.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Height along the route"><polygon points="0,${H} ${p} ${W},${H}"/><polyline points="${p}"/></svg>`;
    d.append(el("figcaption", "", `${Math.round(hi).toLocaleString("en")} m at the top, ${Math.round(lo).toLocaleString("en")} m at the bottom`)); return d;
  };
  /** Turn-by-turn, told by the places you pass. */
  const steps = (r: NonNullable<typeof route>) => {
    if (r.how.hop) return [`Lift off from ${r.an === "Where I am" ? "here" : r.an}, heading ${wind(bearing(r.a, r.b))}.`, w.id === "earth" || w.id === "venus" ? "The booster lets go and flies itself home." : "No booster needed here. Starship lifts off alone.", "Engines off. Coast through space, with a window seat.", w.air ? "Fall belly first through the air, then flip upright." : "Turn tail first and light the engines.", `Land standing up at ${r.bn}.`];
    const P = r.r.pts, out: string[] = [], acc = [0]; for (let i = 1; i < P.length; i++) acc.push(acc[i - 1]! + angle(P[i - 1]!, P[i]!) * w.R);
    const tot = acc[acc.length - 1]!, legs = clamp(Math.round(tot / Math.max(tot / 7, 2000)), 1, 7), used = new Set([r.an, r.bn]);
    for (let k = 0; k < legs; k++) {
      const i0 = acc.findIndex((a) => a >= (tot * k) / legs), i1 = k === legs - 1 ? P.length - 1 : acc.findIndex((a) => a >= (tot * (k + 1)) / legs), dh = r.r.h[i1]! - r.r.h[i0]!, m = P[Math.round((i0 + i1) / 2)]!;
      let best: Place | null = null, bd = 1e9; for (const p of places) { if (used.has(p[0]) || p[4] * 1000 < tot * 0.004) continue; const q = (angle([p[3], p[2]], m) * w.R) / (p[4] * 500 + tot * 0.03); if (q < bd) { bd = q; best = p; } }
      let t = `${k ? "Continue" : "Head"} ${wind(bearing(P[i0]!, P[i1]!))} for ${dist(acc[i1]! - acc[i0]!)}`;
      if (best && bd < 1.6) { used.add(best[0]); const side = ((bearing(m, [best[3], best[2]]) - bearing(P[i0]!, P[i1]!) + 540) % 360) - 180; t += angle([best[3], best[2]], m) * w.R < best[4] * 420 ? `, across ${best[0]}` : `, with ${best[0]} on your ${side > 0 ? "right" : "left"}`; }
      if (Math.abs(dh) > 150) t += `, ${dh > 0 ? "climbing" : "dropping"} ${Math.round(Math.abs(dh)).toLocaleString("en")} m`;
      out.push(t + ".");
    }
    out.push(`Arrive at ${r.bn}.`); return out;
  };
  const solve = async () => {
    if (!plan.a || !plan.b) return;
    const g = gen, { a, b, how } = plan as { a: NonNullable<typeof plan.a>; b: NonNullable<typeof plan.b>; how: How };
    say("Working out the best way", 9000);
    await Promise.all([globe.near(o.base, ...a.at), globe.near(o.base, ...b.at)]);
    const r = await globe.route(a.at, b.at, how);
    if (dead || g !== gen) return;
    route = { r, a: a.at, b: b.at, an: a.name, bn: b.name, how }; ride = -1; note.classList.remove("on"); lineLift = 0;
    const mid = r.pts[r.pts.length >> 1]!; flyTo(mid[0], mid[1], clamp(r.straight * 1.5, w.R * 0.004, w.R * 3.2), 38);
    panelOf = ""; sheet("route");
  };
  /** Where the line was last laid close to the ground, and how fine that ground was. */
  let laid: { d: D3; z: number } | null = null;
  const buildLine = () => {
    if (line) { line.removeFromParent(); line.geometry.dispose(); (line.material as THREE.Material).dispose(); line = null; }
    if (!route) return;
    const pts: number[] = [], P = route.r.pts, tot = angle(route.a, route.b) || 1e-9;
    let c: D3 | null = null, run = 0;
    for (let i = 0; i < P.length; i++) {
      const a = P[i]!, b = P[Math.min(i + 1, P.length - 1)]!, A = dirOf(...a), B = dirOf(...b), len = angle(a, b) * w.R;
      let t = 0;
      do {
        const d: D3 = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t], l = Math.hypot(...d); d[0] /= l; d[1] /= l; d[2] /= l;
        const ll = toLL(d), f = clamp((run + angle(a, ll)) / tot, 0, 1), off = laid && !route.how.hop ? angle(ll, toLL(laid.d)) * w.R : 1e9, h = (off < 5000 ? globe.surface(ll[0], ll[1]) + 0.35 + Math.max(0, off - 400) * 0.0012 : globe.height(ll[0], ll[1], 60) + lineLift) + (route.how.hop ? Math.sin(f * Math.PI) * tot * w.R * 0.24 : 0), r = w.R + h;
        c ??= [d[0] * r, d[1] * r, d[2] * r]; pts.push(d[0] * r - c[0], d[1] * r - c[1], d[2] * r - c[2]);
        // Close to you it follows every bump. Far off, a few points are plenty.
        t += off < 1200 ? 6 / Math.max(len, 6) : off < 5000 ? 40 / Math.max(len, 40) : 0.334;
      } while (t < 0.999 && i < P.length - 1);
      run += angle(a, b);
    }
    lineC = c!;
    const g = new LineGeometry(); g.setPositions(pts);
    line = new Line2(g, new LineMaterial({ color: 0xffb52e, linewidth: phone ? 5 : 4, worldUnits: false })); line.frustumCulled = false; line.renderOrder = 20; globe.scene.add(line);
  };
  /* ------------------------------------------------------------------ on foot */
  const WHO = { fur: 0xe0a34a, hair: "tousle" as const, hairCol: 0x4a2412, tall: 1.5, round: 0.15, blazer: [0x2b4f9e, 0xffffff, "plain"] as [number, number, "plain"], wear: { top: ["shirt", 0xffffff] as [string, number], legs: ["jeans", 0x22304e] as [string, number], shoes: ["boots", 0x6b4428, 0x2a1c12] as [string, number, number] }, print: "orbit" as const, ink: [0xffd23e, 0xff5a36] as [number, number] };
  let me: Dogelon | null = null, meFor = "", afoot: Afoot | null = null, tune: Tune | null = null, useNow: Use | null = null, parkAt: { dir: D3; sit: number; head: number; a: number; s: number } | null = null;
  const walkS = { vy: 0, up: false, seat: null as null | { use: Use; back: D3; alt: number }, far: 1, run: 0, nap: 0, at: null as null | { t: import("./structures").Stood; alt: number } }, faceIm = new Image(); faceIm.src = `${o.base}people/face.webp`;
  const body = async () => { const suit = !w.air || w.id !== "earth", want = suit ? "suit" : "home"; if (me && meFor === want) return; const st = await getStock(o.base); if (dead) return; me?.dispose(); meFor = want; me = new Dogelon((suit ? { ...WHO, blazer: undefined, wear: { top: ["tee", 0xffffff], outer: ["spacesuit", 0xf3f1ea, 0x2b4f9e, 0xff7a1f], shoes: ["moon", 0xe9e6dd, 0x8f959c, 0x2b4f9e] }, gear: ["suit"] } : WHO) as ConstructorParameters<typeof Dogelon>[0], st, 7); me.root.visible = false; };
  const outKey = deskKey("Get out and walk", "amber", () => setMode("walk")), useKey = el("button", "xp-hail xp-use"), jumpB = el("button", "xp-jump", "Jump"); useKey.type = jumpB.type = "button"; outKey.classList.add("xp-out"); outKey.hidden = useKey.hidden = true; board.append(outKey, useKey, jumpB); let jump = false; jumpB.addEventListener("pointerdown", () => { jump = true; });
  const nearRover = () => !!parkAt && Math.hypot(...parkAt.dir.map((v, i) => v - craft.dir[i]!)) * w.R < 3.4;
  const stand = () => { const s = walkS.seat; if (!s) return; walkS.seat = null; craft.dir = s.back; craft.alt = s.alt; };
  const doUse = () => { if (walkS.seat) { stand(); return; } const u = useNow; if (!u) { if (nearRover()) setMode("drive"); return; }
    if (u.kind === "sit") { const p = afoot!.out(u.t, ...u.mark.at); walkS.seat = { use: u, back: craft.dir, alt: craft.alt }; craft.dir = p.d; craft.alt = p.alt; craft.head = u.t.head + u.mark.ry / RAD; craft.camHead = craft.head + 150; craft.lag = 3; return; }
    if (u.kind === "rest") { walkS.nap = 1; window.setTimeout(() => { const late = hour >= 17 || hour < 5; hour = late ? 7.5 : 20; realTime = false; time.value = String(hour); paint(); say(late ? "Good morning. You slept like a log." : "You meant to close your eyes for a minute. It is evening."); }, 900); window.setTimeout(() => { walkS.nap = 0; }, 1900); return; }
    if (u.kind === "tv") { if (afoot) { afoot.channel++; const n = town?.next; afoot.news = n ? `${n.rocket}, ${when(n)}` : ""; } return; }
    if (u.kind === "music") { if (tune) { tune.stop(); return; } if (!(o.sound?.() ?? true)) { say("The sound is off. Turn it on at the desk to hear this."); return; } tune = new Tune([...u.t.item.town!].reduce((a, c) => a + c.charCodeAt(0), 0), () => { tune = null; }); return; }
    if (u.kind === "snack") { say(SNACKS[Math.floor(Math.random() * SNACKS.length)]!); me?.play("cheer", 0.3, true); snackT = 1.6; return; }
    if (u.kind === "look") say(w.id === "earth" ? "You find Mars: a small, steady, orange dot. That's where the next ELON goes." : "You find Earth. Everybody you know is on that dot."); };
  let snackT = 0; useKey.addEventListener("click", doUse);
  const stepWalk = (dt: number) => {
    const a = axis(), mag = Math.min(1, Math.hypot(a.x, a.y)); if (chat) { craft.v = 0; if (mag > 0.3) hush(); return; } if (walkS.nap) { craft.v = 0; return; } snackT = Math.max(0, snackT - dt);
    if (walkS.seat) { craft.v = 0; if (mag > 0.4 || a.jump || jump) { jump = false; stand(); } else return; }
    const top = a.boost ? 5.2 : 2.3; craft.v += (mag * top - craft.v) * Math.min(1, dt * 9); if (craft.v < 0.03 && !mag) craft.v = 0;
    if (mag > 0.08) { const want = craft.camHead + Math.atan2(a.x, a.y) / RAD; craft.head += wrap(want - craft.head) * Math.min(1, dt * 11); }
    // The ground sharpens as it loads, and houses settle with it. Go along with them rather than being left in the air or under the floor.
    { const t = afoot?.on(craft.dir) ?? null; if (t) { if (walkS.at?.t === t && Math.abs(t.alt - walkS.at.alt) > 0.02) { craft.alt += t.alt - walkS.at.alt; craft.ground += t.alt - walkS.at.alt; } walkS.at = { t, alt: t.alt }; } else { walkS.at = null; } const g = soil(craft.dir), lost = t ? Math.abs(craft.alt - t.alt) > 14 : g > craft.alt + 0.5 || (!walkS.up && craft.alt - g > 9); if (lost) { craft.alt = craft.ground = t ? t.alt + 0.7 : g; walkS.up = !!t; walkS.vy = 0; } }
    const feet = craft.alt, go1 = (d: D3): boolean => { let q = d; const b = built?.hit(q, 0, 0.34, true); if (b) q = b; const c = town?.hit(q); if (c && Math.hypot(...c.map((v, i) => v - q[i]!)) * w.R < 1.4) q = c; if (parkAt) { const g = Math.hypot(...parkAt.dir.map((v, i) => v - q[i]!)) * w.R; if (g < 1.45) { const k = 1.45 / Math.max(g, 0.05), o2 = parkAt.dir, m: D3 = [o2[0] + (q[0] - o2[0]) * k, o2[1] + (q[1] - o2[1]) * k, o2[2] + (q[2] - o2[2]) * k], l = Math.hypot(...m); q = [m[0] / l, m[1] / l, m[2] / l]; } } const y = afoot ? afoot.step(q, feet, soil(q)) : soil(q); if (y === null) return false; craft.dir = q; craft.ground = y; return true; };
    const dist1 = craft.v * dt, n = Math.max(1, Math.ceil(dist1 / 0.09)); for (let i = 0; i < n; i++) { const m = dist1 / n; if (!go1(slide(craft.dir, craft.head, m).d)) { let ok = false; for (const t of [24, -24, 48, -48, 74, -74]) if (go1(slide(craft.dir, craft.head + t, m * Math.cos(t * RAD)).d)) { ok = true; break; } if (!ok) { craft.v *= 0.6; break; } } } if (!craft.v) { const y = afoot?.step(craft.dir, feet, soil(craft.dir)); if (y !== null && y !== undefined) craft.ground = y; else if (!afoot) craft.ground = soil(craft.dir); }
    if ((a.jump || jump) && !walkS.up) { walkS.up = true; walkS.vy = Math.min(3.4, 1.6 + Math.sqrt(w.g * 0.9)) ; if (afoot?.in) walkS.vy = Math.min(walkS.vy, 2.2); } jump = false;
    if (walkS.up) { walkS.vy -= Math.max(w.g, 1.2) * dt; craft.alt += walkS.vy * dt; if (craft.alt <= craft.ground) { craft.alt = craft.ground; walkS.up = false; walkS.vy = 0; } } else if (craft.ground < craft.alt - 0.6) { walkS.up = true; walkS.vy = 0; } else craft.alt += (craft.ground - craft.alt) * Math.min(1, dt * 16);
    craft.lag = Math.max(0, craft.lag - dt); if (!craft.lag && craft.v > 0.4) { const t = wrap(craft.head - craft.camHead); if (Math.abs(t) < 140) craft.camHead += t * Math.min(1, dt * 1.1); craft.camPitch += (0.16 - craft.camPitch) * Math.min(1, dt * 0.8); }
  };
  /** Where the camera hangs: over the shoulder outside, close in indoors, never through a wall. */
  const eyeWalk = (dt: number): { cam: D3; look: D3; up: D3 } => {
    const d = craft.dir, tall = me?.style.tall ?? 1.5, sat = !!walkS.seat, inn = !!afoot?.in, F = fwd(d, craft.camHead), S = fwd(d, craft.camHead + 90), P0 = at(d, craft.alt + (sat ? 0.45 : tall * 0.9)), side = inn ? 0.16 : 0.34, back = (inn ? 2.3 : 3.7) * (innerWidth < innerHeight ? 1.12 : 1), cp = craft.camPitch + (inn ? 0.06 : 0.02), c = Math.cos(cp), s = Math.sin(cp), P: D3 = [P0[0] + S[0] * side, P0[1] + S[1] * side, P0[2] + S[2] * side];
    const v: D3 = [0, 1, 2].map((i) => -F[i]! * back * c + d[i]! * back * s) as D3; let k = 1; for (let i = 1; i <= 18; i++) { const t = i / 18, q: D3 = [P[0] + v[0] * t, P[1] + v[1] * t, P[2] + v[2] * t], l = Math.hypot(...q), e: D3 = [q[0] / l, q[1] / l, q[2] / l]; if (afoot?.blocks(e, l - w.R, craft.alt) || l - w.R < globe.surface(...toLL(e)) + 0.25) { k = Math.max(0.06, (i - 1.6) / 18); break; } } if (built) k = Math.min(k, Math.max(0.06, built.sight(P, [P[0] + v[0], P[1] + v[1], P[2] + v[2]]) * 0.92));
    walkS.far = k < walkS.far ? walkS.far + (k - walkS.far) * Math.min(1, dt * 20) : walkS.far + (k - walkS.far) * Math.min(1, dt * 2.6); const f = Math.min(walkS.far, k + 0.05); const cam: D3 = [P[0] + v[0] * f, P[1] + v[1] * f, P[2] + v[2] * f]; if (me) me.root.visible = back * f > 0.72;
    return { cam, look: [P[0] + F[0] * 3 - d[0] * 3 * Math.tan(cp) * 0.9, P[1] + F[1] * 3 - d[1] * 3 * Math.tan(cp) * 0.9, P[2] + F[2] * 3 - d[2] * 3 * Math.tan(cp) * 0.9], up: d };
  };
  const afootOff = () => { useKey.hidden = true; useNow = null; };
  const startRide = () => { if (!route) return; if (route.how.hop) { climbIn(); return; } ride = 0; const p = route.r.pts[0]!; panel.hidden = true; panelOf = ""; land(p[0], p[1], bearing(p, route.r.pts[Math.min(4, route.r.pts.length - 1)]!), route.how.hop ? "fly" : "drive"); say(`Riding to ${route.bn}. Take the stick any time to drive yourself.`); };

  /* ------------------------------------------------------------------ modes */
  /** The closest thing with a name, for telling you where you are going. */
  const nearest = (lon: number, lat: number) => { let b = "", d = 0.09; for (const s of w.spots) { const a = angle([s.lon, s.lat], [lon, lat]); if (a < d) { d = a; b = s.name; } } for (const p of places) { const a = angle([p[3], p[2]], [lon, lat]); if (a < d * 0.6) { d = a; b = p[0]; } } return b || `${deg(lat, "N", "S")}, ${deg(lon, "E", "W")}`; };
  /** Worth more when the planet these moons circle hangs over the horizon this way. */
  const above = (d: D3, head: number) => { if (!w.hang) return 0; const { e, n } = enu(d), el = Math.asin(clamp(d[2], -1, 1)); if (el < 0.02 || el > 0.62) return 0; return Math.max(0, Math.cos(Math.atan2(e[2], n[2]) - head * RAD)) ** 8 * 1.5; };
  /** A good place to set down near a point: level ground, facing the best view rather than the nearest wall. */
  const pad = (lon: number, lat: number) => {
    const o0 = dirOf(lon, lat), H = (d: D3, st: number) => globe.height(...toLL(d), st), reach = Math.min(9000, w.R * 0.02);
    let best = { d: o0, s: -1e9, head: 0 };
    for (let k = 0; k < 64; k++) {
      const rr = k ? reach * Math.sqrt(k / 64) : 0, d = k ? slide(o0, (k * 137.508) % 360, rr).d : o0, h = H(d, 4);
      let slope = 0; for (const [m, t] of [[25, 3], [140, 1.6]] as const) for (let a = 0; a < 360; a += 60) slope = Math.max(slope, (Math.abs(H(slide(d, a, m).d, 4) - h) / m) * t);
      let view = -1e9, head = 0;
      if (slope < 0.75 || k === 0) for (let a = 0; a < 360; a += 24) {
        let wall = 0, lo = 0, hi = -1; for (const m of [80, 250, 800, 2500, 7000, 18000]) { const e = (H(slide(d, a, m).d, Math.max(4, m / 60)) - h - 2) / m - m / (2 * w.R); if (m < 1500) wall = Math.max(wall, e); else hi = Math.max(hi, e); lo = Math.min(lo, e); }
        const v = above(d, a) + Math.min(0.3, Math.max(0, hi)) * 2.2 + Math.min(0.25, -lo) * 1.2 - Math.max(0, wall - 0.05) * 6; if (v > view) { view = v; head = a; }
      }
      const s = view - slope * 2.4 - rr / reach * 0.12 - (globe.sea(...toLL(d)) ? 20 : 0); if (s > best.s) best = { d, s, head };
    }
    const [lo, la] = toLL(best.d); return { lon: lo, lat: la, head: best.head };
  };
  /** The nearest beach, facing the water. */
  const shore = (lon: number, lat: number) => {
    const o0 = dirOf(lon, lat), wetAt = (d: D3) => globe.sea(...toLL(d)), here0 = wetAt(o0);
    for (let r = 1500; r < 900_000; r *= 1.18) for (let k = 0; k < 20; k++) {
      const a = k * 18 + r % 17; if (wetAt(slide(o0, a, r).d) === here0) continue;
      let lo = r / 1.18, hi = r; for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (wetAt(slide(o0, a, m).d) === here0) lo = m; else hi = m; }
      const s = slide(o0, a, here0 ? hi + 70 : lo - 70), [x, y] = toLL(s.d); if (globe.sea(x, y)) continue; return { lon: x, lat: y, head: here0 ? s.head + 180 : s.head };
    }
    return null;
  };
  let swoop = 0;
  /** Arriving somewhere tall, you look up until you start to drive. */
  let gaze = 0;
  /** Looking closely at one thing: the camera circles it until you drive on. */
  let close: { key: string; yaw: number; pitch: number; far: number; min: number; spin: number; k: number } | null = null;
  const land = (lon: number, lat: number, head?: number, as?: Mode, name?: string, then?: () => void) => {
    const to: Mode = as ?? (w.kind === "rock" ? "drive" : "fly");
    if (w.kind !== "rock") { flyTo(lon, lat, w.R * 0.02, 72, head ?? 0, () => setMode(to), to); return; }
    if (mode !== "look") setMode("look", true);
    const g = gen, wrapUp = () => { if (then) { then(); return; } swoop = 1; if (ride < 0) say(to === "drive" ? (phone ? "Left stick drives. Drag the view to look around." : "W A S D to drive, Space to jump, Shift to boost. Drag to look around.") : phone ? "Left stick steers. Up and Down change height." : "W A S D to steer, E and Q to climb and drop, Shift to boost.", 7000); };
    fly = null; card.hidden = true;
    cover("Landing", `Building the ground at ${name ?? nearest(lon, lat)}`, 0.15, wrapUp);
    void Promise.all([globe.near(o.base, lon, lat), Promise.race([globe.sharp, new Promise((r) => setTimeout(r, 12000))]), to === "drive" ? getRover() : null]).catch(() => {}).then(() => {
      if (g !== gen || dead || !held) return;
      const p = head !== undefined ? { lon, lat, head } : (globe.ground.sea && (globe.sea(lon, lat) || (w.id === "titan" && Math.abs(lat) > 58)) && shore(lon, lat)) || pad(lon, lat);
      Object.assign(view, { lon: p.lon, lat: p.lat, head: p.head, range: 420, tilt: 72 });
      setMode(to, true); if (rocks) rocks.free = dirOf(p.lon, p.lat); free = dirOf(p.lon, p.lat); held.files = false; held.from = performance.now() - Math.min(6000, performance.now() - held.from);
    });
  };
  /** High up the horizon drops away, so the camera tips down to keep the world in view. */
  const restPitch = () => (mode === "fly" ? clamp(0.2 + Math.acos(w.R / (w.R + Math.max(0, craft.alt))) * 0.8, 0.2, 1.1) : 0.15);
  const setMode = (m: Mode, quiet = false) => {
    if (m === "drive" && w.kind !== "rock") { say(`${w.name} has no ground to drive on. Fly instead.`); m = "fly"; }
    if (m === mode && !quiet) return;
    if (m === "walk") { if (w.kind !== "rock") { say(`${w.name} has no ground to walk on.`); return; } if (mode === "look") { land(view.lon, view.lat); return; } if (mode === "fly") setMode("drive", true); }
    const was = mode; if (was === "walk") { stand(); walkS.nap = 0; tune?.stop(); if (me) me.root.visible = false; if (parkAt && m === "drive") { craft.dir = parkAt.dir; craft.head = parkAt.head; } parkAt = null; if (town) town.crew.afoot = false; }
    fly = null;
    if (m === "look") { const [lo, la] = toLL(craft.dir); if (was !== "look") { view.lon = lo; view.lat = la; view.head = craft.head; view.tilt = 62; view.range = Math.max(craft.alt * 1.5, w.kind === "rock" ? 900 : w.R * 0.05); } }
    else {
      if (was === "look") { craft.dir = dirOf(view.lon, view.lat); craft.head = view.head; craft.v = 0; void globe.near(o.base, view.lon, view.lat); }
      const g = globe.surface(...toLL(craft.dir));
      craft.vy = 0; craft.pitch = 0; craft.camHead = craft.head;
      if (m === "walk") { void body(); parkAt = { dir: craft.dir, sit: craft.sit ?? g, head: craft.head, a: tilt.a, s: tilt.s }; if (built && w.id === "earth") afoot ??= new Afoot(globe, built, o.base, faceIm); if (town) town.crew.afoot = true; for (const q of [-90, 90, 180, 0]) { const p = slide(craft.dir, craft.head + q, 1.9).d; if (!built?.hit(p, 0, 0.34)) { craft.dir = p; break; } } craft.v = 0; craft.alt = craft.ground = soil(craft.dir); craft.sit = null; craft.up = false; walkS.up = false; walkS.far = 0.4; close = null; mode = m; craft.camPitch = 0.16; craft.lag = 1; card.hidden = true; panel.hidden = true; panelOf = ""; ride = -1; eyeOff = true; say(phone ? "Left stick walks. Drag the view to look around. Walk up to a door and it opens." : "W A S D to walk, Shift to run, Space to jump, E to use things. Walk up to a door and it opens.", 7000); paint(); return; }
      craft.sit = null;
      if (m === "drive") { craft.alt = g; craft.up = false; void getRover(); }
      else { craft.alt = Math.max(g + (w.kind === "rock" ? 60 : w.R * 0.004), was === "look" ? g + clamp(view.range * 0.55, 60, w.R * 0.1) : craft.alt + 40); craft.v = 30; void (rocket ? 0 : makeRocket(o.base).then((c) => { rocket = c; if (dead) return; actors.add(c.root); })); }
      if (!quiet) say(m === "drive" ? (phone ? "Left stick drives. Drag the view to look around." : "W A S D to drive, Space to jump, Shift to boost. Drag to look around.") : phone ? "Left stick steers. Up and Down change height." : "W A S D to steer, E and Q to climb and drop, Shift to boost.");
    }
    if (m !== "drive") hush(); afootOff(); if (m === "look") { ride = -1; tvKey?.remove(); tvKey = null; tag?.remove(); tag = null; }
    close = null; mode = m; craft.camPitch = restPitch(); card.hidden = true; paint();
  };

  /* ------------------------------------------------------------------ travel between worlds */
  const go = async (id: string, spot?: string) => {
    const n = worldOf(id);
    if (!n) return;
    const g = ++gen;
    cover(n.name, n.fact, 0.75, () => {});
    if (globe) { globe.dispose(); }
    if (line) { line.geometry.dispose(); line = null; }
    route = null; plan.a = plan.b = null; ride = -1; card.hidden = true; panel.hidden = true; panelOf = ""; me?.dispose(); me = null; meFor = ""; afoot?.dispose(); afoot = null; parkAt = null; walkS.seat = null; tune?.stop(); rocks?.dispose(); rocks = null; dust?.dispose(); dust = null; hush(); town?.dispose(); town = null; endTrip(); hail.hidden = goKey.hidden = big.hidden = true; built?.dispose(); built = null; mode = "look"; fly = null;
    tvKey?.remove(); tvKey = null; tag?.remove(); tag = null; telly?.remove(); telly = null; w = n; places = []; marks.replaceChildren(); labels.clear();
    globe = new Globe(w, phone, R.capabilities.getMaxAnisotropy());
    const au = Math.hypot(...helio(w.sun, julian(Date.now()))) || 1;
    sky = new Sky(w, o.base, globe.air, w.id === "sun" ? 1 : au, globe.how, globe.skyTex);
    globe.scene.add(sky.veil);
    built = new Structures(globe, phone, w.kind === "gas" ? actors : undefined, o.base); built.onMeet = (t) => { if (!chat && !voyage) say(t, 10000); }; if (w.id === "earth") town = newTown();
    cloudM = rings = null; extras.clear(); globe.scene.add(extras);
    if (w.clouds) { const c = w.clouds, m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.FrontSide, uniforms: { m: { value: null }, s: globe.air.uSun!, o: { value: 1 }, t: { value: new THREE.Vector3(...(c.col ?? [1, 1, 1])) }, full: { value: c.col ? 1 : 0 } }, vertexShader: "varying vec2 u; varying vec3 n; void main(){ u = uv; n = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: "uniform sampler2D m; uniform vec3 s, t; uniform float o, full; varying vec2 u; varying vec3 n; void main(){ vec3 c = texture2D(m, u).rgb; float l = smoothstep(-.12, .7, dot(normalize(n), s)); float a = mix(smoothstep(.12, .85, c.r), 1., full); gl_FragColor = vec4(mix(vec3(1.), c, full) * t * (l * 1.02 + .015), a * o); }" });
      new THREE.TextureLoader().load(o.base + c.file, (t) => { t.colorSpace = THREE.NoColorSpace; t.wrapS = THREE.RepeatWrapping; m.uniforms.m!.value = t; });
      cloudM = new THREE.Mesh(new THREE.SphereGeometry(w.R + c.alt, 96, 64).rotateY(-Math.PI / 2), m); cloudM.renderOrder = 40; cloudM.frustumCulled = false; extras.add(cloudM); }
    if (w.ring) { const k = w.ring, m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { m: { value: null }, s: globe.air.uSun!, R: { value: w.R } }, vertexShader: "varying vec2 u; varying vec3 p; void main(){ u = uv; p = mat3(modelMatrix) * position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: "uniform sampler2D m; uniform vec3 s; uniform float R; varying vec2 u; varying vec3 p; void main(){ vec4 c = texture2D(m, vec2(u.x, .5)); float b = dot(p, s), d = length(p - s * b); float sh = b < 0. ? smoothstep(R * .985, R * 1.02, d) : 1.; gl_FragColor = vec4(c.rgb * (.08 + 1.05 * sh), c.a); }" });
      new THREE.TextureLoader().load(o.base + k.file, (t) => { m.uniforms.m!.value = t; }); rings = new THREE.Mesh(ringGeo(k.r0, k.r1).rotateX(-Math.PI / 2), m); rings.renderOrder = 45; rings.frustumCulled = false; extras.add(rings); }
    const first = w.spots.find((s) => s.name === spot);
    Object.assign(view, { lon: (first?.lon ?? w.spots[0]?.lon ?? 0) - 42, lat: 12, range: w.R * (w.ring ? 6.4 : 3.5) * (innerWidth < innerHeight ? 1.7 : 1), head: 0, tilt: 0 });
    credit.textContent = "";
    paint();
    void fetch(`${o.base}${w.id}-names.json`).then((r) => (r.ok ? r.json() : [])).then((p) => { if (g === gen) places = p; }).catch(() => {});
    let failed = false;
    const files = gather([...Globe.files(w, o.base), ...(w.clouds ? [o.base + w.clouds.file] : []), ...(w.ring ? [o.base + w.ring.file] : [])], (p) => { if (g === gen) showPart(p * 0.75); });
    // Everything sharp before you see it. If the line is very slow, open with the small files and let the rest follow.
    await globe.start(o.base).then(() => Promise.race([Promise.all([files, globe.sharp]), new Promise((r) => setTimeout(r, 25000))])).catch(() => { failed = true; });
    if (g !== gen || dead) return;
    if (w.kind === "rock") void getRover();
    const opened = () => { const q = first && siteOf(first.name); if (q) visit(q); else if (first) showSpot(first); else { flyTo(view.lon + 42, 8, view.range * 0.8, 0); say(failed ? `Some of ${n.name} did not load. Check your connection.` : w.fact, 7000); } };
    if (held) { held.done = opened; held.files = false; } else opened();
  };

  /* ------------------------------------------------------------------ hands on: drag, pinch, wheel, stick, keys */
  const ptr = new Map<number, { x: number; y: number; sx: number; sy: number; t: number; b: number }>();
  const keysDown = new Set<string>(), hand = { x: 0, y: 0, up: 0 };
  let pinch = 0, twist = 0;
  const grab = () => { fly = null; };
  canvas.addEventListener("pointerdown", (e) => { canvas.setPointerCapture(e.pointerId); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), b: e.button }); pinch = 0; if (mode === "look") grab(); });
  canvas.addEventListener("pointermove", (e) => {
    const p = ptr.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (close) { close.yaw += dx * 0.35; close.pitch = clamp(close.pitch + dy * 0.006, -0.05, 1.45); close.spin = 0; if (ptr.size >= 2) { const [a, b] = [...ptr.values()] as [typeof p, typeof p], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) close.far = clamp((close.far * pinch) / d, close.min, close.min * 9); pinch = d; } return; }
    if (mode !== "look") { craft.camHead -= dx * 0.28; craft.camPitch = clamp(craft.camPitch + dy * 0.005, -0.25, 1.3); craft.lag = 1.6; if (Math.abs(dx) + Math.abs(dy) > 1) eyeOff = true; return; }
    if (ptr.size >= 2) {
      const [a, b] = [...ptr.values()] as [typeof p, typeof p], d = Math.hypot(a.x - b.x, a.y - b.y), an = Math.atan2(b.y - a.y, b.x - a.x);
      if (pinch) { view.range = clamp((view.range * pinch) / d, 60, w.R * 9); view.head -= wrap((an - twist) / RAD); view.tilt = clamp(view.tilt - dy * 0.12, 0, 86); }
      pinch = d; twist = an; return;
    }
    if (p.b === 2 || e.shiftKey || e.ctrlKey) { view.head += dx * 0.3; view.tilt = clamp(view.tilt - dy * 0.25, 0, 86); return; }
    const m = Math.min((2 * view.range * Math.tan((camera.fov / 2) * RAD)) / canvas.clientHeight, (w.R * 2.2) / canvas.clientHeight), d0 = dirOf(view.lon, view.lat);
    const s1 = slide(d0, view.head + 90, -dx * m), s2 = slide(s1.d, view.head, dy * m), ll = toLL(s2.d); view.lon = ll[0]; view.lat = clamp(ll[1], -86, 86);
  });
  const lift = (e: PointerEvent) => {
    const p = ptr.get(e.pointerId); ptr.delete(e.pointerId); pinch = 0;
    if (p && e.type === "pointerup" && mode === "look" && performance.now() - p.t < 300 && Math.hypot(p.x - p.sx, p.y - p.sy) < 6) tap(e.clientX, e.clientY);
  };
  canvas.addEventListener("pointerup", lift); canvas.addEventListener("pointercancel", lift); canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); if (close) { close.far = clamp(close.far * Math.exp(clamp(e.deltaY, -120, 120) * 0.0022), close.min, close.min * 9); return; } if (mode !== "look") return; grab(); view.range = clamp(view.range * Math.exp(clamp(e.deltaY, -120, 120) * 0.0022), 60, w.R * 9); }, { passive: false });
  canvas.addEventListener("dblclick", (e) => { const h = hit(e.clientX, e.clientY); if (h) flyTo(h[0], h[1], view.range * 0.35, Math.max(view.tilt, 30), view.head); });
  /** Where on the ground a point on the screen is. */
  const hit = (cx: number, cy: number): LonLat | null => {
    const r = canvas.getBoundingClientRect(), v = new THREE.Vector3(((cx - r.left) / r.width) * 2 - 1, 1 - ((cy - r.top) / r.height) * 2, 0.5).unproject(camera).normalize(), c = lastCam, b = c[0] * v.x + c[1] * v.y + c[2] * v.z, q = c[0] ** 2 + c[1] ** 2 + c[2] ** 2 - (w.R + globe.height(view.lon, view.lat, 2000)) ** 2, d = b * b - q;
    if (d < 0) return null;
    const t = -b - Math.sqrt(d); return t > 0 ? toLL([c[0] + v.x * t, c[1] + v.y * t, c[2] + v.z * t]) : null;
  };
  const tap = (x: number, y: number) => {
    const h = hit(x, y);
    if (!h) { card.hidden = true; return; }
    let near: Place | null = null, bd = 1e9; for (const p of places) { const d = (angle([p[3], p[2]], h) * w.R) / Math.max(p[4] * 500, view.range * 0.02); if (d < 1 && p[4] < bd) { bd = p[4]; near = p; } }
    const s = near ? { ...placeSpot(near) } : { name: "Unnamed ground", lon: h[0], lat: h[1], range: view.range, line: "Nobody has named this spot yet." };
    showSpot({ ...s, range: Math.min(view.range, s.range) });
  };
  let sid = -1;
  const move = (e: PointerEvent) => { const r = stick.getBoundingClientRect(), q = r.width / 2, x = (e.clientX - r.left - q) / q, y = (e.clientY - r.top - q) / q, l = Math.max(1, Math.hypot(x, y)); hand.x = x / l; hand.y = -y / l; nub.style.transform = `translate(${hand.x * q * 0.6}px,${-hand.y * q * 0.6}px)`; };
  stick.addEventListener("pointerdown", (e) => { sid = e.pointerId; stick.setPointerCapture(sid); move(e); }); stick.addEventListener("pointermove", (e) => { if (e.pointerId === sid) move(e); });
  for (const t of ["pointerup", "pointercancel"] as const) stick.addEventListener(t, () => { sid = -1; hand.x = hand.y = 0; nub.style.transform = ""; });
  const holdB = (b: HTMLElement, on: () => void, off: () => void) => { b.addEventListener("pointerdown", (e) => { b.setPointerCapture(e.pointerId); on(); }); for (const t of ["pointerup", "pointercancel"] as const) b.addEventListener(t, off); };
  holdB(boost, () => { craft.boost = true; }, () => { craft.boost = false; }); holdB(upB, () => { hand.up = 1; }, () => { hand.up = 0; }); holdB(dnB, () => { hand.up = -1; }, () => { hand.up = 0; });
  const onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement) { if (e.key === "Escape") (e.target as HTMLInputElement).blur(); return; }
    if (e.type === "keydown") { if (e.key === "Escape") { if (chat) chat.leave(); else if (voyage) hurry(); else if (!panel.hidden) sheet(""); else if (!card.hidden) card.hidden = true; else if (close) close = null; else if (mode !== "look") setMode("look"); else o.onClose(); return; } keysDown.add(e.code); if (e.code === "KeyE" && !e.repeat && mode === "walk" && !chat) doUse(); if (e.code === "KeyG" && !e.repeat && !chat) { if (mode === "drive" && Math.abs(craft.v) < 6) setMode("walk"); else if (mode === "walk" && nearRover()) setMode("drive"); } if (e.code === "KeyF" && !e.repeat && !chat && town?.folk) talk(town.folk.id); if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault(); } else keysDown.delete(e.code);
    e.stopPropagation();
  };
  addEventListener("keydown", onKey, true); addEventListener("keyup", onKey, true);
  const axis = () => { const k = (a: string, b: string) => (keysDown.has(a) || keysDown.has(b) ? 1 : 0); return { x: clamp(hand.x + k("KeyD", "ArrowRight") - k("KeyA", "ArrowLeft"), -1, 1), y: clamp(hand.y + k("KeyW", "ArrowUp") - k("KeyS", "ArrowDown"), -1, 1), up: clamp(hand.up + k("KeyE", "PageUp") - k("KeyQ", "PageDown"), -1, 1), boost: craft.boost || keysDown.has("ShiftLeft") || keysDown.has("ShiftRight"), jump: keysDown.has("Space") }; };

  /* ------------------------------------------------------------------ moving */
  /** The ground under the wheels, or the road or factory floor laid on it. */
  const soil = (d: D3) => { const g = globe.surface(...toLL(d)); return built ? built.rise(d, g) : g; };
  const stepCraft = (dt: number) => {
    const a = axis(); if (close && (Math.abs(a.x) > 0.3 || Math.abs(a.y) > 0.3 || a.jump)) close = null;
    const G = (d: D3) => soil(d), hall = mode === "drive" && !!built?.indoors;
    if (ride >= 0 && route) {
      if (Math.abs(a.x) > 0.3 || Math.abs(a.y) > 0.3) { ride = -1; craft.v = Math.min(craft.v, 14); say("You have the stick."); }
      else {
        // The ride takes a minute or so however far it is.
        const P = route.r.pts, tot = Math.max(1, route.r.straight), vv = clamp(tot / 70, 9, 9e6); ride += (vv * dt) / tot; const f = clamp(ride, 0, 1), i = Math.min(P.length - 2, Math.floor(f * (P.length - 1))), t = f * (P.length - 1) - i, A = dirOf(...P[i]!), B = dirOf(...P[i + 1]!), d: D3 = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t], l = Math.hypot(...d);
        craft.dir = [d[0] / l, d[1] / l, d[2] / l]; const to = bearing(toLL(craft.dir), P[Math.min(P.length - 1, i + 2)]!); craft.head += wrap(to - craft.head) * Math.min(1, dt * 2.5); craft.v = vv; craft.spin += dt * 9;
        const g = G(craft.dir), hop = Math.sin(f * Math.PI) * angle(route.a, route.b) * w.R * 0.24;
        craft.alt = mode === "fly" ? g + hop + 4 : craft.alt + (g + Math.min(vv * 0.02, 900) * (vv > 60 ? 1 : 0) - craft.alt) * Math.min(1, dt * 5); craft.ground = g; craft.up = true; craft.pitch = mode === "fly" ? Math.cos(f * Math.PI) * 0.6 : 0;
        if (f >= 1) { ride = -1; craft.v = 0; say(`You made it to ${route.bn}.`); }
        return;
      }
    }
    if (mode === "drive") {
      const top = hall ? (a.boost ? 12 : 7) : (a.boost ? 60 : 24) * (perk > 0 ? 1.5 : 1), grip = craft.up ? 0.15 : 1;
      craft.v += (a.y * top - craft.v) * Math.min(1, dt * (hall ? 2.2 : a.y ? 0.9 : 0.6) * grip); if (Math.abs(craft.v) < 0.05 && !a.y) craft.v = 0;
      craft.head += a.x * dt * 78 * clamp(craft.v / 7, -1, 1) * (1 / (1 + Math.abs(craft.v) / 40)) * grip;
      // Compare where we were and where we are on the same ground, so ground that sharpens under the wheels never throws the rover.
      const was = G(craft.dir), s = slide(craft.dir, craft.head, craft.v * dt); craft.dir = s.d; craft.head = s.head;
      const bump = rocks?.hit(craft.dir, craft.alt - was) ?? town?.hit(craft.dir) ?? built?.hit(craft.dir, craft.alt - was); if (bump) { craft.dir = bump; craft.v *= Math.max(0, 1 - dt * 7); }
      const g = G(craft.dir); craft.ground = g;
      if (craft.up) { craft.vy -= Math.max(w.g, 2.4) * (keysDown.has("Space") ? 1 : 1.7) * dt; craft.alt += craft.vy * dt; if (craft.alt <= g) { craft.alt = g; craft.up = false; craft.vy = 0; } }
      else { const rise = (g - was) / Math.max(dt, 1e-3); if (a.jump && !hall) { craft.vy = Math.min(5, 2 + Math.sqrt(w.g * 5)); craft.up = true; craft.alt = g + 0.05; } else if (rise < craft.vy - w.g * dt * 3 - 2.4 && craft.v > 9) { craft.up = true; } else { craft.vy = clamp(rise, -14, 14); craft.alt = g; } }
      craft.spin += (craft.v * dt) / 0.34; craft.roll += (-a.x * clamp(craft.v / 24, -1, 1) * 0.1 - craft.roll) * Math.min(1, dt * 6);
    } else {
      const g = G(craft.dir), h = Math.max(4, craft.alt - g), base = clamp(h * 0.55, 45, w.R * 0.16) * (a.boost ? 3.4 : 1);
      craft.v += ((0.35 + a.y * 0.65 > 0 ? 0.35 + a.y * 0.65 : a.y * 0.3) * base - craft.v) * Math.min(1, dt * 1.6);
      craft.head += a.x * dt * 58; craft.roll += (-a.x * 0.6 - craft.roll) * Math.min(1, dt * 3.5); craft.pitch += (a.up * 0.55 - craft.pitch) * Math.min(1, dt * 3);
      const s = slide(craft.dir, craft.head, craft.v * dt); craft.dir = s.d; craft.head = s.head;
      craft.alt = clamp(craft.alt + a.up * base * 0.7 * dt, G(craft.dir) + 3.2, w.R * 3); craft.ground = g;
    }
    craft.lag = Math.max(0, craft.lag - dt);
    if (!craft.lag) { craft.camHead += wrap(craft.head - craft.camHead) * Math.min(1, dt * 2.6); craft.camPitch += (restPitch() - craft.camPitch) * Math.min(1, dt * 1.2); }
  };
  const at = (d: D3, alt: number): D3 => { const r = w.R + alt; return [d[0] * r, d[1] * r, d[2] * r]; };
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4();
  const place = (obj: THREE.Object3D, d: D3, alt: number, head: number, pitch: number, roll: number, cam: D3, lean?: [ahead: number, side: number]) => {
    const p = at(d, alt), f = fwd(d, head); let up = new THREE.Vector3(...d); const F = new THREE.Vector3(...f);
    if (lean) { const side = new THREE.Vector3().crossVectors(F, up); F.addScaledVector(up, lean[0]).normalize(); side.addScaledVector(up, lean[1]).normalize(); up = new THREE.Vector3().crossVectors(side, F).normalize(); }
    if (pitch) { const s = Math.sin(pitch), c = Math.cos(pitch), u2 = up.clone().multiplyScalar(c).addScaledVector(F, -s); F.multiplyScalar(c).addScaledVector(up, s); up = u2; }
    Z.copy(F).negate(); X.crossVectors(up, Z).normalize(); Y.crossVectors(Z, X);
    if (roll) { const c = Math.cos(roll), s = Math.sin(roll), x2 = X.clone().multiplyScalar(c).addScaledVector(Y, s); Y.multiplyScalar(c).addScaledVector(X, -s); X.copy(x2); }
    obj.quaternion.setFromRotationMatrix(M.makeBasis(X, Y, Z)); obj.position.set(p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]);
  };
  /** Six wheels, metres right of and ahead of the middle, in the order the rover carries them. */
  const WHEELS = [-0.884, 0.884].flatMap((x) => [0.884, -0.034, -0.952].map((z) => [x, z] as const)), GIVE = 0.2, tilt = { a: 0, s: 0 };
  /** Rest the rover on the ground you see: fit a slope through all six wheels, then lift it until none of them is under. */
  const settle = (cam: D3, dt: number) => {
    const H = WHEELS.map(([x, z]) => soil(slide(slide(craft.dir, craft.head, z).d, craft.head + 90, x).d)), mean = H.reduce((a, b) => a + b, 0) / 6;
    let zz = 0, xz = 0, xx = 0; const zm = -0.034; WHEELS.forEach(([x, z], i) => { zz += (z - zm) ** 2; xz += (z - zm) * (H[i]! - mean); xx += x * (H[i]! - mean); });
    const up = craft.up, k = Math.min(1, dt * (up ? 1.2 : 13)); tilt.a += ((up ? 0 : clamp(xz / zz, -1.2, 1.2)) - tilt.a) * k; tilt.s += ((up ? 0 : clamp(xx / (6 * 0.884 ** 2), -1, 1)) - tilt.s) * k;
    // Wheels move up and down on their arms. The body rides at the average, or higher if a wheel would run out of travel.
    const plane = WHEELS.map(([x, z]) => z * tilt.a + x * tilt.s), belly = soil(craft.dir) - 0.3;
    let low = mean - plane.reduce((a, b) => a + b, 0) / 6; H.forEach((h, i) => { low = Math.max(low, h - plane[i]! - GIVE); }); low = Math.max(low, belly);
    const want = up ? Math.max(craft.alt, low) : low, last = craft.sit ?? want;
    craft.sit = want > last ? last + (want - last) * Math.min(1, dt * 40) : last + (want - last) * Math.min(1, dt * (up ? 60 : 16));
    craft.sit = Math.max(craft.sit, low - 0.04);
    place(rover!.root, craft.dir, craft.sit, craft.head, up ? clamp(craft.vy * 0.03, -0.3, 0.3) : 0, 0, cam, [tilt.a, tilt.s]);
    const body = rover!.root.children[0]!, lean = craft.roll * 0.6; body.rotation.z = lean;
    rover!.wheels.forEach((q, i) => { const [x] = WHEELS[i]!; q.position.y = -0.17 + clamp(H[i]! - plane[i]! - craft.sit!, -GIVE, GIVE + 0.05) / 1.7 - (x / 1.7) * Math.sin(lean); q.rotation.x = -craft.spin; });
  };
  /** A soft shadow that hugs the ground, so you can see where the rover is and when it leaves it. */
  const SH = 7, shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, SH - 1, SH - 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, uniforms: { o: { value: 0.6 } }, vertexShader: "varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: "varying vec2 u; uniform float o; void main(){ float d = length(u * vec2(1., .92)); gl_FragColor = vec4(.03, .015, .01, o * smoothstep(1., .35, d)); }" }));
  shade.frustumCulled = false; shade.visible = false; shade.renderOrder = 5;
  const cast = (cam: D3, high: number, day: number) => {
    const q = shade.geometry.attributes.position!, big = 1.75 + Math.min(high, 12) * 0.12, g0 = at(craft.dir, craft.ground); (shade.material as THREE.ShaderMaterial).uniforms.o!.value = (0.25 + 0.4 * day) / (1 + high * 0.12);
    for (let j = 0, k = 0; j < SH; j++) for (let i = 0; i < SH; i++, k++) { const a = slide(slide(craft.dir, craft.head, (1 - (2 * j) / (SH - 1)) * big).d, craft.head + 90, ((2 * i) / (SH - 1) - 1) * big * 0.92).d, p = at(a, soil(a) + 0.03); q.setXYZ(k, p[0] - g0[0], p[1] - g0[1], p[2] - g0[2]); }
    q.needsUpdate = true; shade.position.set(g0[0] - cam[0], g0[1] - cam[1], g0[2] - cam[2]);
    if (shade.parent !== globe.scene) globe.scene.add(shade);
  };
  let parkTick = 0; const myShade = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.05).rotateX(-Math.PI / 2), (shade.material as THREE.ShaderMaterial).clone()); myShade.renderOrder = 5; myShade.frustumCulled = false; myShade.visible = false;
  const castMe = (cam: D3, day: number) => { if (myShade.parent !== globe.scene) globe.scene.add(myShade); (myShade.material as THREE.ShaderMaterial).uniforms.o!.value = (afoot?.in ? 0.34 : 0.25 + 0.4 * day) / (1 + Math.max(0, craft.alt - craft.ground) * 0.9); place(myShade, craft.dir, craft.ground + 0.025, craft.head, 0, 0, cam); };
  /* ------------------------------------------------------------------ people */
  const hail = el("button", "xp-hail"), goKey = deskKey("Practice launch", "red", () => { eyeOff = false; close = null; town?.launch(); }), big = el("p", "xp-count"); hail.type = "button"; hail.hidden = goKey.hidden = big.hidden = true; goKey.classList.add("xp-gokey"); big.setAttribute("role", "status"); board.append(hail, goKey, big);
  hail.addEventListener("click", () => { const f = town?.folk; if (f) talk(f.id); });
  const hush = () => { if (!chat) return; chat.dispose(); chat = null; town?.hush(); close = null; root.classList.remove("talking"); };
  const PAINT = ["#2f6fd0", "#e23d2e", "#21a67a", "#f2b53c", "#7a4bd0", "#f4efe4", "#d8592b"]; let coat = -1;
  const talk = (key: string) => {
    if ((mode !== "drive" && mode !== "walk") || !town) return; hush(); const f = town.talk(key), t = town.find(key); if (!f || !t) return; craft.v = 0; telly?.remove(); telly = null; card.hidden = true; panel.hidden = true; panelOf = ""; note.classList.remove("on");
    const tall = t.item.tall; close = { key, yaw: bearing(toLL(t.d), toLL(craft.dir)) + 52, pitch: 0.05, far: tall * 1.3 + 0.85, min: tall * 0.9, spin: 0, k: 0 };
    const more: Extra[] = [], works = key.startsWith("w:"); if (f.can) { const [label, what, they] = f.can; if (what !== "launch" || town.canLaunch) more.push({ label, on: () => { if (what === "boost") perk = 45; if (what === "paint") { coat = (coat + 1) % PAINT.length; rover?.paint?.(PAINT[coat]!); } if (what === "launch") { eyeOff = false; window.setTimeout(() => { hush(); town?.launch(); }, 3200); } if (what === "home") window.setTimeout(() => { hush(); plan.how = HOW[2]!; panelOf = ""; sheet("route"); }, 2600); return they; } }); }
    if (!works || town.next) more.push({ label: "When is the next launch?", on: () => { const n = town?.next; return !n ? "Nothing on the list from here right now. The board will show the next one." : isToday(n.at) ? `Today! ${n.rocket}, ${when(n).replace("today ", "")}. Don't go anywhere.` : `${n.rocket}, ${when(n)}. It is up on the board.`; } });
    more.push({ label: "Take a picture", on: () => { town?.cheer(); window.setTimeout(() => { if (dead) return; frame(0); snapshot(canvas, `${o.base}people/face.webp`, `With ${f.name} at ${town?.site?.name ?? w.name}`, board); }, 650); return "Say Dogelon!"; } });
    chat = new Chat(f, more, (on, b) => town?.speak(on, b), hush); board.append(chat.root); root.classList.add("talking"); hail.hidden = true;
  };
  let bigT = 0;
  const newTown = () => new Town({ globe, base: o.base, phone, built: () => built, say, sound: () => o.sound?.() ?? true, maxAniso: 4, meets: (d, alt) => mode !== "walk" || !afoot || afoot.same(d, alt), onNear: (f: Folk | null) => { if (f) hail.textContent = phone ? `Talk to ${f.name}` : `Talk to ${f.name} (F)`; hail.dataset.on = f ? "1" : ""; }, onLaunch: (s, t) => { if (s === "count" || s === "go") { big.textContent = t; big.hidden = false; big.classList.toggle("long", t.length > 3); big.style.animation = "none"; void big.offsetWidth; big.style.animation = ""; window.clearTimeout(bigT); bigT = window.setTimeout(() => { big.hidden = true; }, s === "go" ? 3500 : t.length > 3 ? 2600 : 1400); } else { eyeOff = false; say(t, 8000); } } });
  /* ------------------------------------------------------------------ the Starship flight */
  const trip = el("section", "xp-trip"), tBar = el("ol"), tH = el("b"), tV = el("b"), tL = el("b"), seat = deskKey("Window seat", "amber", () => { if (!voyage) return; voyage.inside = !voyage.inside; seat.firstElementChild!.textContent = voyage.inside ? "Outside" : "Window seat"; }), skip = deskKey("Skip", "white", () => hurry()); trip.hidden = true;
  { const n = el("div", "nums"), cell = (l: string, v: HTMLElement) => { const d = el("div"); d.append(el("span", "", l), v); n.append(d); }; cell("Height", tH); cell("Speed", tV); cell("Arrive in", tL); tBar.append(...STAGES.map((s) => el("li", "", s))); const k = el("div", "keys"); k.append(seat, skip); trip.append(tBar, n, k); } board.append(trip);
  /** Somewhere level and clear beside a place, for a pad. A famous place keeps its own ground to itself. */
  const clearing = (lon: number, lat: number): { d: D3; /** where you end up */ out: { d: D3; head: number }; site: Site | null } => {
    const s = (SITES[w.id] ?? []).find((q) => angle([q.lon, q.lat], [lon, lat]) * w.R < 1500) ?? null; if (!s) { const p = (globe.sea(lon, lat) ? shore(lon, lat) : null) ?? pad(lon, lat), d = dirOf(p.lon, p.lat), z = slide(d, p.head, 75); return { d, out: { d: z.d, head: z.head }, site: null }; }
    const c = dirOf(s.lon, s.lat); let best = { d: c, v: -1e9 }; for (const r of [s.stand[0] + 190, s.stand[0] + 300, 480]) for (let k = 0; k < 16; k++) { const a = s.stand[1] + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 22.5, d = slide(c, a, r).d, E = Math.sin(a * RAD) * r, N = Math.cos(a * RAD) * r; let v = -k * 2 - r * 0.04; for (const g of [0, 90, 180, 270]) if (globe.sea(...toLL(slide(d, g, 45).d))) v -= 200; for (const t of s.items) if (!t.flat && !t.escort) v -= Math.max(0, t.r + 62 - Math.hypot(t.at[0] - E, t.at[1] - N)) * 4; for (const l of s.roads ?? []) for (const q of l) v -= Math.max(0, 50 - Math.hypot(q[0] - E, q[1] - N)); if (v > best.v) best = { d, v }; }
    const z = slide(c, s.stand[1], s.stand[0]); return { d: best.d, out: { d: z.d, head: z.head + 180 - 7 }, site: s };
  };
  let arrive: ReturnType<typeof clearing> | null = null;
  const climbIn = () => {
    if (!route) return; const r = route; if (angle(r.a, r.b) * w.R < 1500) { say("That is close enough to drive."); return; } panel.hidden = true; panelOf = ""; const A = clearing(...r.a), [lo, la] = toLL(A.d); parked?.dispose(); parked = null;
    land(lo, la, bearing(r.a, r.b), "fly", "the launch pad", () => { seat.firstElementChild!.textContent = "Window seat"; trip.hidden = false; });
    // Both ends of the trip are made ready behind the cover, so nothing has to be built on the way down.
    const h = held, g = gen, ok = () => g === gen && !dead && held === h; if (!h) return; h.block = true; waitName.textContent = "Boarding"; waitSay.textContent = `Getting Starship and ${r.bn} ready`;
    void (async () => {
      await globe.near(o.base, ...r.b); while (ok() && h.files) await new Promise((q) => setTimeout(q, 40)); if (!ok()) return; arrive = clearing(...r.b); voyage?.dispose(); voyage = new Voyage(globe, o.base, { a: A.d, b: arrive.d, from: r.an, to: r.bn }, phone, env, say, o.sound?.() ?? true); root.classList.add("flying");
      await Promise.race([getRover(), new Promise((q) => setTimeout(q, 8000))]); if (arrive.site) { if (built) built.only = ""; await Promise.race([Promise.all([built?.prepare(arrive.site.name, ok), w.id === "earth" ? town?.prepare(arrive.site, ok) : null, voyage.room.ready]), new Promise((q) => setTimeout(q, 25000))]); } else if (town) { town.hold = null; }
    })().catch(() => {}).finally(() => { h.block = false; });
  };
  /** Straight to the landing, once the ground there is whole. */
  const hurry = () => { if (voyage?.skip()) { note.classList.remove("on"); cover("Coming down", `Building the ground at ${voyage.to}`, 0, () => {}); } };
  /** Step out at the other end. */
  const stepOut = () => {
    const v = voyage, a = arrive; if (!v || !a) return; voyage = null; parked = v; trip.hidden = true; root.classList.remove("flying"); route = null; plan.a = plan.b = null; buildLine(); craft.dir = a.out.d; craft.head = a.out.head; craft.v = 0; if (built && a.site) built.visiting = a.site.name; if (town) town.hold = null; mode = "fly"; setMode("drive", true); if (rocks) rocks.free = craft.dir; free = craft.dir; swoop = 1; gaze = a.site && a.site.stand[0] > 90 ? 1 : 0; say(`Welcome to ${v.to}. Your rover is ready.`, 6000);
  };
  const endTrip = () => { if (town) town.hold = null; voyage?.dispose(); parked?.dispose(); voyage = parked = null; trip.hidden = true; root.classList.remove("flying"); };
  const inspect = (key: string) => {
    const t = built?.find(key); if (!t) return;
    if (t.item.on) { if (t.item.note) say(t.item.note, 11000); return; }
    const r = Math.max(t.item.r, (t.item.tall ?? 2) * 0.6), [lo, la] = toLL(craft.dir), [x, y] = toLL(t.d);
    close = { key, yaw: bearing([x, y], [lo, la]), pitch: 0.3, far: r * 2.9 + 1.2, min: r * 0.9 + 0.5, spin: 1, k: 0 }; if (t.item.note) say(t.item.note, 9000);
  };
  const scatter = (cam: D3, day: number) => {
    const near = w.kind === "rock" && globe.ex === 1 && lastAlt < 260;
    if (near) if (!rocks) { rocks = new Rocks(globe, phone); rocks.free = free; rocks.keep = (d, r) => (built?.clear(d, r) ?? true) && ((voyage ?? parked)?.clear(d, r) ?? true); }
    rocks?.update(mode === "look" ? dirOf(view.lon, view.lat) : craft.dir, cam, near, globe.crag, day);
  };

  /* ------------------------------------------------------------------ names on the map */
  const labels = new Map<string, HTMLElement>();
  const V = new THREE.Vector3();
  const drawNames = (cam: D3) => {
    const W2 = canvas.clientWidth / 2, H2 = canvas.clientHeight / 2, alt = lastAlt, keep = new Set<string>(), boxes: [number, number, number, number][] = [];
    const put = (id: string, text: string, lon: number, lat: number, cls: string, up = 0) => {
      const d = dirOf(lon, lat), h = alt > w.R * 0.1 ? 0 : cls.startsWith("mk near") ? globe.surface(lon, lat) : globe.height(lon, lat, 3000), p = at(d, h + up), r: D3 = [p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]], l = Math.hypot(...r);
      if ((r[0] * d[0] + r[1] * d[1] + r[2] * d[2]) / l > -0.035 && !(l < 90 && cls.startsWith("mk near"))) return false;
      V.set(...r).project(camera); if (V.z > 1 || Math.abs(V.x) > 1.02 || Math.abs(V.y) > 0.96) return false;
      const x = (V.x + 1) * W2, y = (1 - V.y) * H2, ww = text.length * 7.4 * fitNow() + 18; for (const b of boxes) if (Math.abs(b[0] - x) < (b[2] + ww) / 2 && Math.abs(b[1] - y) < 25 * fitNow()) return false;
      boxes.push([x, y, ww, 24]); let e = labels.get(id); if (!e) { e = el("button", cls); (e as HTMLButtonElement).type = "button"; e.tabIndex = -1; e.append(el("i"), text); e.addEventListener("click", () => { const s = w.spots.find((q) => q.name === text); const pl = places.find((q) => q[0] === text); if (mode !== "look") { if (id[0] === "f") talk(id.slice(1)); else inspect(id.slice(1)); return; } if (s) showSpot({ ...s, kind: siteOf(s.name)?.kind }); else if (pl) showSpot(placeSpot(pl)); }); marks.append(e); labels.set(id, e); }
      e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; keep.add(id); return true;
    };
    if (route) { put("ra", route.an, ...route.a, "mk end"); put("rb", route.bn, ...route.b, "mk end"); }
    if (names && mode !== "drive" && mode !== "walk") {
      let n = 0; const max = phone ? 9 : 18;
      for (const s of w.spots) if (put("s" + s.name, s.name, s.lon, s.lat, "mk star")) n++;
      const lo = alt * 0.045, hi = alt * 2.2; for (const p of places) { if (n >= max) break; const m = p[4] * 1000; if (m > hi || m < lo) continue; if (w.spots.some((s) => s.name === p[0])) continue; if (put("p" + p[0] + p[2], p[0], p[3], p[2], "mk")) n++; }
    }
    if (town && names && !chat) for (const q of town.near) put("f" + q.key, q.name, q.lon, q.lat, "mk near folk", q.up);
    if (built && names && !chat && !(mode === "walk" && afoot?.in)) for (const q of built.near) put("b" + q.name + q.lon.toFixed(5), q.name, q.lon, q.lat, "mk near", q.up);
    for (const [k, e] of labels) if (!keep.has(k)) { e.remove(); labels.delete(k); }
  };

  /* ------------------------------------------------------------------ every frame */
  let seen: D3 | null = null; const roam: [number, number] = [0, 0];
  let tuck = 1, stare = 0, raise = 0, camLift = 0, last = performance.now(), lastAlt = 1e7, raf = 0, uiT = 0, good = 0, ratio = Math.min(devicePixelRatio || 1, 1.5), top = Math.min(devicePixelRatio || 1, 2); const low = Math.min(1, devicePixelRatio || 1), times: number[] = [];
  const size = () => { const W0 = board.clientWidth, H0 = board.clientHeight; R.setPixelRatio(ratio); R.setSize(W0, H0, false); camera.aspect = skyCam.aspect = W0 / Math.max(1, H0); camera.fov = skyCam.fov = W0 < H0 ? 58 : 46; };
  const ro = new ResizeObserver(size); ro.observe(board); size();
  const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    const gone = (now - last) / 1000, dt = Math.min(0.06, gone); last = now;
    if (!globe) return;
    // Draw as sharp as this device can keep up with. Judged on a typical frame, so one hiccup never costs sharpness, and it comes back when there is room.
    if (!held && !(window as unknown as { __full?: number }).__full && gone < 0.25) { times.push(gone); if (times.length >= 60) { times.sort((x, y) => x - y); const typical = times[30]!; times.length = 0; if (typical > 0.0285 && ratio > low) { top = Math.min(top, ratio * 0.97); ratio = Math.max(low, ratio * 0.87); good = 0; size(); } else if (typical > 0.036 && globe.ease < 1.5) { globe.ease += 0.15; } else if (typical < 0.0195 && ratio < top - 0.04 && ++good >= 4) { good = 0; ratio = Math.min(top, ratio * 1.1); size(); } } }
    frame(dt);
  };
  /** The camera for a view hung off a point on the ground. */
  const pose = (q: typeof view): { cam: D3; look: D3; up: D3 } => {
    const lim = clamp(90 - (q.range / w.R) * 22, 12, 86), tilt = Math.min(q.tilt, lim), d = dirOf(q.lon, q.lat), g = globe.height(q.lon, q.lat, Math.max(0.5, q.range * 0.002)), T = at(d, g), F = fwd(d, q.head), s = Math.sin(tilt * RAD), c = Math.cos(tilt * RAD), r = q.range;
    let cam: D3 = [T[0] + d[0] * r * c - F[0] * r * s, T[1] + d[1] * r * c - F[1] * r * s, T[2] + d[2] * r * c - F[2] * r * s]; const look = T, up: D3 = [F[0] * c + d[0] * s, F[1] * c + d[1] * s, F[2] * c + d[2] * s];
    const l = Math.hypot(...cam), cd: D3 = [cam[0] / l, cam[1] / l, cam[2] / l], cg = globe.height(...toLL(cd), Math.max(0.5, q.range * 0.002)) + Math.max(2.2, q.range * 0.03); if (l - w.R < cg) { const k = (w.R + cg) / l; cam = [cam[0] * k, cam[1] * k, cam[2] * k]; }
    return { cam, look, up };
  };
  /** What you will see when this flight ends. */
  const ahead = () => {
    if (voyage ? !voyage.soon || !arrive : !fly) return null;
    const { cam, look, up } = voyage ? pose({ lon: toLL(arrive!.out.d)[0], lat: toLL(arrive!.out.d)[1], head: arrive!.out.head, range: 60, tilt: 78 }) : pose(fly!.to === "drive" ? { ...fly!.b, range: 14, tilt: 78 } : fly!.b), h = Math.max(20, Math.hypot(...cam) - w.R);
    nextCam.fov = Math.min(90, camera.fov * 1.25); nextCam.aspect = camera.aspect; nextCam.near = 0.5; nextCam.far = Math.sqrt(2 * w.R * h + h * h) + w.R * 0.3;
    nextCam.up.set(...up); nextCam.lookAt(look[0] - cam[0], look[1] - cam[1], look[2] - cam[2]); nextCam.updateProjectionMatrix(); nextCam.updateMatrixWorld();
    return { cam, camera: nextCam };
  };
  const frame = (dt: number) => {
    let cam: D3, look: D3, up: D3, trek: ReturnType<Voyage["step"]> | null = null; if (chat && !close) hush(); perk = Math.max(0, perk - dt); if (voyage?.done) stepOut();
    if (voyage) {
      trek = voyage.step(held ? 0 : dt, !!w.air); ({ cam, look, up } = trek); const l = Math.hypot(...cam); craft.dir = [cam[0] / l, cam[1] / l, cam[2] / l]; craft.alt = l - w.R; craft.v = voyage.speed;
    } else if (mode === "look") {
      if (fly) {
        const f = fly; f.t = Math.min(1, f.t + dt / f.dur); const k = smooth(f.t), A = dirOf(f.a.lon, f.a.lat), B = dirOf(f.b.lon, f.b.lat), g = angle([f.a.lon, f.a.lat], [f.b.lon, f.b.lat]);
        // Pull out, cross over, drop in.
        const kk = f.hump > 0.1 ? smooth(clamp((f.t - 0.12) / 0.72, 0, 1)) : k; let d: D3; if (g < 1e-7) d = B; else { const s = Math.sin(g) || 1e-9, p = g > 3.1 ? 1 - kk : Math.sin((1 - kk) * g) / s, q = g > 3.1 ? kk : Math.sin(kk * g) / s; d = [A[0] * p + B[0] * q, A[1] * p + B[1] * q, A[2] * p + B[2] * q]; }
        const ll = toLL(d); view.lon = ll[0]; view.lat = ll[1]; view.range = clamp(Math.exp(Math.log(f.a.range) * (1 - k) + Math.log(f.b.range) * k + Math.sin(f.t * Math.PI) * f.hump), 60, w.R * 9); view.head = f.a.head + (f.b.head - f.a.head) * k; view.tilt = f.a.tilt + (f.b.tilt - f.a.tilt) * smooth(clamp(f.t * 1.4 - 0.4, 0, 1));
        if (f.t >= 1) { fly = null; f.done?.(); }
      }
      ({ cam, look, up } = pose(view));
    } else if (mode === "walk") {
      if (!held) { afoot?.update(dt, craft.dir, craft.alt); stepWalk(dt); } ({ cam, look, up } = eyeWalk(dt));
    } else {
      stepCraft(held ? 0 : dt);
      swoop = Math.max(0, swoop - dt / 2.4); const ch = craft.camHead, cp = craft.camPitch + 0.25 * swoop, back = (mode === "drive" ? 9.2 : 11.5) * (innerWidth < innerHeight ? 1.25 : 1) * (1 + 5 * swoop * swoop * (3 - 2 * swoop)), d = craft.dir, F = fwd(d, ch), P = at(d, (mode === "drive" ? craft.sit ?? craft.alt : craft.alt) + (mode === "drive" ? 1.7 : 1.4)), c = Math.cos(cp), s = Math.sin(cp);
      cam = [P[0] - F[0] * back * c + d[0] * back * s, P[1] - F[1] * back * c + d[1] * back * s, P[2] - F[2] * back * c + d[2] * back * s];
      const l = Math.hypot(...cam), cd: D3 = [cam[0] / l, cam[1] / l, cam[2] / l], cg = globe.surface(...toLL(cd)) + 1.6;
      // Rise over any ridge between you and the craft, so the ground never hides it.
      let lift = Math.max(0, cg - (l - w.R)); for (const t of [0.35, 0.6, 0.82]) { const q: D3 = [P[0] + (cam[0] - P[0]) * t, P[1] + (cam[1] - P[1]) * t, P[2] + (cam[2] - P[2]) * t], m = Math.hypot(...q); lift = Math.max(lift, (globe.surface(...toLL(q)) + 0.45 - (m - w.R)) / t); }
      camLift = lift > camLift ? camLift + (lift - camLift) * Math.min(1, dt * 12) : camLift + (lift - camLift) * Math.min(1, dt * 3); const k = 1 + Math.max(camLift, cg - (l - w.R)) / l; cam = [cam[0] * k, cam[1] * k, cam[2] * k];
      if (gaze && Math.abs(craft.v) > 4) gaze = 0; const lookUp = (raise += ((gaze ? 0.16 : 0) + clamp(0.05 - cp, 0, 0.45) * 1.5 - raise) * Math.min(1, dt * 2));
      if (mode === "drive" && built) { const s = built.sight(P, cam), want = s < 1 ? Math.max(0.3, s * 0.93) : 1; tuck = want < tuck ? tuck + (want - tuck) * Math.min(1, dt * 14) : tuck + (want - tuck) * Math.min(1, dt * 2.2); if (s < 1) tuck = Math.min(tuck, want); cam = [P[0] + (cam[0] - P[0]) * tuck, P[1] + (cam[1] - P[1]) * tuck, P[2] + (cam[2] - P[2]) * tuck]; }
      const on = 4 / (1 + Math.max(0, back * s + camLift - 2.4) * 0.6); look = [P[0] + d[0] * 0.8 + F[0] * on, P[1] + d[1] * 0.8 + F[1] * on, P[2] + d[2] * 0.8 + F[2] * on]; { const h = Math.tan(lookUp) * (back + on); look = [look[0] + d[0] * h, look[1] + d[1] * h, look[2] + d[2] * h]; } up = d;
    }
    if (close && mode !== "look") {
      const q = close, t = town?.find(q.key) ?? built?.find(q.key); if (!t) close = null; else {
        q.k = Math.min(1, q.k + dt / 1.3); q.yaw += q.spin * dt * 9; const e = smooth(q.k), room = !!chat && mode === "walk" && !!afoot?.in, pt = room ? Math.max(q.pitch, 0.34) : q.pitch, c = Math.cos(pt), s = Math.sin(pt), F = fwd(t.d, q.yaw), T = at(t.d, t.alt + (chat ? t.item.tall! * 0.66 : Math.min((t.item.tall ?? 2) * 0.48, q.far))), V1: D3 = [F[0] * c + t.d[0] * s, F[1] * c + t.d[1] * s, F[2] * c + t.d[2] * s]; let far = q.far; if (room) for (let i = 2; i <= 16; i++) { const k = (q.far * i) / 16, p: D3 = [T[0] + V1[0] * k, T[1] + V1[1] * k, T[2] + V1[2] * k], l = Math.hypot(...p); if (afoot!.blocks([p[0] / l, p[1] / l, p[2] / l], l - w.R, t.alt)) { far = Math.max(0.7, (q.far * (i - 1.4)) / 16); break; } }
        const g: D3 = [T[0] + V1[0] * far, T[1] + V1[1] * far, T[2] + V1[2] * far];
        const l = Math.hypot(...g), low = globe.surface(...toLL(g)) + 0.35, h = Math.max(1, (w.R + low) / l); if (built) { const s = built.sight(T, g); if (s < 1) for (let i = 0; i < 3; i++) g[i] = T[i]! + (g[i]! - T[i]!) * Math.max(0.15, s * 0.92); }
        for (let i = 0; i < 3; i++) { g[i]! *= h; cam[i] = cam[i]! + (g[i]! - cam[i]!) * e; look[i] = look[i]! + (T[i]! + t.d[i]! * q.far * (chat ? -0.2 : 0.07) - look[i]!) * e; } up = t.d;
      }
    }
    if (town?.eye && mode === "drive" && !close && !eyeOff && Math.abs(craft.v) < 4) { stare += (1 - stare) * Math.min(1, dt * 0.9); craft.camHead += wrap(bearing(toLL(craft.dir), toLL(town.eye)) - 9 - craft.camHead) * Math.min(1, dt * 1.1); craft.lag = 0.5; } else stare *= 1 - Math.min(1, dt * 1.5);
    if (town?.eye && stare > 0.002 && !trek && mode === "drive" && !close) { const e = town.eye, a = [look[0] - cam[0], look[1] - cam[1], look[2] - cam[2]], b = [e[0] - cam[0], e[1] - cam[1], e[2] - cam[2]], la = Math.hypot(...a), lb = Math.hypot(...b), k = smooth(stare), c0 = cam; look = [0, 1, 2].map((i) => c0[i]! + (a[i]! / la) * (1 - k) + (b[i]! / lb) * k) as D3; }
    if (town?.shake && !trek) { const t = performance.now() / 1000, l = Math.hypot(look[0] - cam[0], look[1] - cam[1], look[2] - cam[2]) * 0.12 * town.shake; look = [look[0] + Math.sin(t * 71) * l, look[1] + Math.sin(t * 83) * l, look[2] + Math.sin(t * 67) * l]; }
    { const e = town?.eye, full = mode === "walk" && !chat ? (camera.aspect < 1 ? (afoot?.in ? 74 : 66) : afoot?.in ? 64 : 54) : camera.aspect < 1 ? 58 : 46, far = e ? Math.hypot(e[0] - cam[0], e[1] - cam[1], e[2] - cam[2]) : 0, want = e && !trek && mode === "drive" && !close ? full + (clamp((2 * Math.atan((camera.aspect < 1 ? 260 : 190) / far)) / RAD, 9, full) - full) * smooth(stare) : full; if (Math.abs(camera.fov - want) > 0.01) camera.fov = skyCam.fov = Math.abs(camera.fov - want) < 0.05 ? want : camera.fov + (want - camera.fov) * Math.min(1, dt * 2.5); }
    lastCam = cam;
    const cl = Math.hypot(...cam), cu: D3 = [cam[0] / cl, cam[1] / cl, cam[2] / cl], cll = toLL(cu), ground = w.kind === "rock" || cl - w.R < w.R * 0.3 ? globe.height(cll[0], cll[1], Math.max(0.5, (cl - w.R) * 0.003)) : 0, agl = Math.max(0.5, cl - w.R - ground); lastAlt = agl;
    camera.position.set(0, 0, 0); camera.up.set(...up); camera.lookAt(look[0] - cam[0], look[1] - cam[1], look[2] - cam[2]);
    const flying = trek ? trek.high : mode === "fly" && agl > 60; camera.near = voyage ? (flying ? clamp(agl * 0.12, 1, w.R * 0.2) : 1) : close && mode !== "walk" ? 0.25 : mode === "walk" ? (afoot?.in ? 0.08 : 0.16) : mode !== "look" && !flying ? (built?.indoors ? 0.35 : 1) : clamp(agl * 0.12, 0.4, w.R * 0.2);
    const hz = Math.sqrt(Math.max(0, cl * cl - (w.R + Math.min(0, w.span[0])) ** 2)); camera.far = Math.max(hz + Math.sqrt(2 * w.R * Math.max(w.span[1], 2000) * globe.ex) * 1.5, w.ring ? cl + w.ring.r1 : 0, 4000) * 1.05; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    skyCam.quaternion.copy(camera.quaternion); skyCam.updateProjectionMatrix(); skyCam.updateMatrixWorld();
    // Light: a chosen time of day where you are, or the real one.
    const jd = julian(Date.now()), ll = here();
    if (realTime) sunTo.set(...sunDir(w, jd)); else { const d = dirOf(...ll), b = enu(d), a = ((hour - 12) / 12) * Math.PI, c = Math.cos(a), s = -Math.sin(a), t = 0.28; sunTo.set(d[0] * c + b.e[0] * s + b.n[0] * t, d[1] * c + b.e[1] * s + b.n[1] * t, d[2] * c + b.e[2] * s + b.n[2] * t).normalize(); }
    if (sun.distanceTo(sunTo) > 1.99) sun.x += 0.01; sun.lerp(sunTo, Math.min(1, dt * 3)).normalize();
    const el0 = sun.x * cu[0] + sun.y * cu[1] + sun.z * cu[2], A = globe.air; A.uSun!.value = sun; (A.uCamUp!.value as THREE.Vector3).set(...cu); A.uAltk!.value = Math.max(0, (cl - w.R) / 1000); A.uRk!.value = w.R / 1000;
    if (w.air) { A.uHk!.value = w.air.h; const thick = w.id === "mars" ? 0.2 + 0.12 * clamp(agl / 6e5, 0, 1) + 1.9 * Math.exp(-agl / 1600) : w.id === "titan" || w.id === "venus" ? 0.22 + 0.78 * Math.exp(-agl / 25000) : w.id === "earth" ? 1 - 0.5 * clamp(agl / 1.5e5, 0, 1) : 1; (A.uBeta!.value as THREE.Vector3).set(...w.air.tau).multiplyScalar(thick / w.air.h); }
    const inAir = w.air ? Math.exp(-(cl - w.R) / (w.air.h * 2200)) * clamp(w.air.tau[1] * 6, 0, 1) : 0, day = clamp(el0 * 4 + 0.4, 0, 1) * inAir;
    { const f = enu(cu); if (seen) { const m = [cu[0] - seen[0], cu[1] - seen[1], cu[2] - seen[2]], k = w.R / 1000; roam[0] += (m[0]! * f.e[0] + m[1]! * f.e[1] + m[2]! * f.e[2]) * k; roam[1] += (m[0]! * f.n[0] + m[1]! * f.n[1] + m[2]! * f.n[2]) * k; } seen = cu; sky.update(camera, sun, jd, w.kind === "star" ? 0 : 1, day, dt, f.e, f.n, roam); }
    lights.key.position.copy(sun).multiplyScalar(100); lights.key.intensity = 3.1 * clamp(el0 * 6 + 0.5, 0, 1); lights.hemi.position.set(...cu); lights.hemi.intensity = 0.25 + 1.1 * day; if (w.air) lights.hemi.color.setRGB(...w.air.col); else lights.hemi.color.set(0xb8c4dd);
    globe.scene.environmentIntensity = 0.12 + 0.3 * clamp(el0 + 0.3, 0, 1);
    globe.snap = !!held; globe.update(cam, camera, dt, ahead());
    watchLoad();
    if (cloudM && w.clouds) { const k = clamp((agl - w.clouds.see * 0.35) / (w.clouds.see * 0.65), 0, 1); cloudM.visible = clouds && k > 0; (cloudM.material as THREE.ShaderMaterial).uniforms.o!.value = k; cloudM.position.set(-cam[0], -cam[1], -cam[2]); }
    if (rings) rings.position.set(-cam[0], -cam[1], -cam[2]);
    if (route) { const need = Math.max(3, agl * (agl > 5e4 ? 0.012 : 0.004)); const low = mode === "drive" || mode === "walk", z = low ? globe.fine(...toLL(craft.dir)) : 0, stale = low ? !laid || laid.z !== z || Math.hypot(...laid.d.map((v, i) => v - craft.dir[i]!)) * w.R > 250 : !!laid; if (stale) laid = low ? { d: [...craft.dir] as D3, z } : null;
      if (!line || stale || need > lineLift * 2 || need < lineLift / 2.2) { lineLift = need; buildLine(); } if (line) line.visible = !voyage; if (line) { line.position.set(lineC[0] - cam[0], lineC[1] - cam[1], lineC[2] - cam[2]); const lm = line.material as LineMaterial; lm.resolution.set(canvas.width / ratio, canvas.height / ratio); lm.depthTest = agl > 5e4 || (mode !== "look" && agl < 80); } }
    { const q = built?.nearest(here()); if (q) { const d = dirOf(q.lon, q.lat), r = w.R + q.level!; (globe.shared.uSite!.value as THREE.Vector4).set(d[0] * r - cam[0], d[1] * r - cam[1], d[2] * r - cam[2], q.wide ?? 900); (globe.shared.uSiteCol!.value as THREE.Vector3).set(...q.ground!); } }
    scatter(cam, clamp(el0 * 8 + 0.4, 0, 1));
    if (built) built.high = craft.alt;
    if (built && globe.ex === 1) built.update(mode === "look" ? dirOf(view.lon, view.lat) : craft.dir, cam, agl, sun, clamp(el0 * 8 + 0.4, 0, 1), performance.now() / 1000);
    if (town) { setNight(1 - clamp(el0 * 5 + 0.3, 0, 1)); town.update(held ? 0 : dt, craft.dir, Math.abs(craft.v), cam, sun, clamp(el0 * 8 + 0.4, 0, 1), (!!voyage || mode !== "look") && globe.ex === 1 && (!!voyage || agl < 700), !!held); hail.hidden = !hail.dataset.on || !!chat || (mode !== "drive" && mode !== "walk") || !!held || !!walkS.seat; goKey.hidden = mode !== "drive" || !!chat || !!held || !town.canLaunch; }
    if (voyage) voyage.smokeStep(held ? 0 : dt, sun, clamp(el0 * 8 + 0.4, 0, 1)); else if (parked) { parked.rest(cam); parked.smokeStep(dt, sun, clamp(el0 * 8 + 0.4, 0, 1)); if (parked.far > 12_000) { parked.dispose(); parked = null; } }
    shade.visible = mode === "drive" && !!rover;
    outKey.hidden = mode !== "drive" || !!held || !!chat || !!voyage || Math.abs(craft.v) > 2.5 || !rover || craft.up; useNow = mode === "walk" && !chat && !walkS.seat && afoot ? afoot.use(craft.dir, craft.alt) : null; { const t = mode !== "walk" || chat || held ? "" : walkS.seat ? "Stand up" : useNow ? (useNow.kind === "music" && tune ? "Stop the music" : useNow.label) : nearRover() ? "Get in the rover" : ""; useKey.hidden = !t; if (t && useKey.dataset.t !== t) { useKey.dataset.t = t; useKey.textContent = phone ? t : `${t} (E)`; } } root.classList.toggle("napping", walkS.nap > 0);
    if (me && mode === "walk") { if (me.root.parent !== globe.scene) globe.scene.add(me.root); const sat = walkS.seat, V0 = craft.v; me.tempo = Math.min(2.7, Math.max(0.7, V0 / me.pace)); if (!snackT) me.play(sat ? "sit" : V0 > 0.12 ? "walk" : chat ? "talk" : "idle", 0.18); place(me.root, craft.dir, craft.alt - (sat ? 0.40 : 0), craft.head + 180, 0, 0, cam); me.update(dt); if (!sat) castMe(cam, clamp(el0 * 4, 0, 1)); } else if (me) me.root.visible = false; myShade.visible = mode === "walk" && !!me?.root.visible && !walkS.seat;
    if (rover && mode === "walk" && parkAt) { const p = parkAt; rover.root.visible = true; if (rover.rider) rover.rider.visible = false; if ((parkTick = (parkTick + 1) % 20) === 0) p.sit += (soil(p.dir) - 0.02 - p.sit) * (Math.abs(soil(p.dir) - p.sit) > 0.35 ? 1 : 0); place(rover.root, p.dir, p.sit, p.head, 0, 0, cam, [p.a, p.s]); }
    else if (rover) { if (rover.rider) rover.rider.visible = true; rover.root.visible = mode === "drive"; if (mode === "drive") { settle(cam, dt); cast(cam, Math.max(0, craft.sit! - craft.ground - 0.3), clamp(el0 * 4, 0, 1)); const n = el0 < 0.06 ? 60 : 0; rover.lamps.forEach((l) => { l.intensity = n; }); } }
    if (rocket) { rocket.root.visible = mode === "fly" && !voyage; if (rocket.root.visible) { place(rocket.root, craft.dir, craft.alt, craft.head, craft.pitch, craft.roll, cam); const p = 0.5 + 0.5 * axis().y + (axis().boost ? 0.9 : 0); rocket.flames.forEach((f) => f.scale.set(1, 1, 0.45 + p * 0.8 + Math.random() * 0.25)); } }
    if (mode === "drive" && rover && w.kind === "rock" && !built?.indoors && !globe.sea(...toLL(craft.dir))) {
      dust ??= new Dust(globe, w.g, !!w.air); const fd = fwd(craft.dir, craft.head);
      dust.update(dt, cam, [-0.884, 0.884].map((x) => at(slide(slide(craft.dir, craft.head, -1.05).d, craft.head + 90, x).d, craft.sit! + 0.12)), fd, craft.dir, craft.v, !craft.up, clamp(el0 * 4 + 0.15, 0.06, 1), canvas.height / (2 * Math.tan((camera.fov / 2) * RAD)));
    } else if (dust) dust.points.visible = false;
    if (parked && parked.body.parent !== globe.scene) globe.scene.add(parked.body); const own = voyage ? voyage.body : rover?.root.visible ? rover.root : rocket?.root.visible ? rocket.root : null;
    if (held && !held.warm) return;
    // Behind the cover, draw everything once, even what is out of view, so phones have it all in hand.
    const loose: THREE.Object3D[] = [], hid: THREE.Object3D[] = []; if (held?.warm === 1) { for (const r of [...(built?.roots() ?? []), ...(town?.roots() ?? []), ...(rover ? [(globe.scene.add(rover.root), rover.root)] : [])]) { if (!r.visible) { r.visible = true; hid.push(r); } } globe.scene.traverse((q) => { if (q.frustumCulled && (q as THREE.Mesh).isMesh) { q.frustumCulled = false; loose.push(q); } }); if (voyage) { R.compile(voyage.room.scene, voyage.room.eye); voyage.room.step(0.016, voyage.t, { free: true, seated: false, shake: 0, heat: 0, h: 0, left: 60, speed: "" }); } }
    R.clear(); R.render(sky.back, skyCam); R.clearDepth();
    globe.scene.add(lights.key, lights.hemi); globe.scene.environment = env;
    if (own && !flying) globe.scene.add(own);
    R.render(globe.scene, camera);
    if (own && flying) { actors.add(own); actors.environment = env; actors.environmentIntensity = globe.scene.environmentIntensity; actors.add(lights.key, lights.hemi); const n = camera.near, f = camera.far; camera.near = voyage ? 2 : w.kind === "gas" ? 1 : 0.4; camera.far = voyage ? 1500 : w.kind === "gas" ? 60_000 : 200; camera.updateProjectionMatrix(); R.clearDepth(); R.render(actors, camera); camera.near = n; camera.far = f; camera.updateProjectionMatrix(); }
    for (const q of loose) q.frustumCulled = true; for (const q of hid) q.visible = false;
    if (voyage && (voyage.inside || held?.warm)) { const e = voyage.room.eye; e.aspect = camera.aspect; e.fov = camera.aspect < 1 ? 74 : 56; e.updateProjectionMatrix(); R.clearDepth(); R.render(voyage.room.scene, e); }
    if (!voyage) drawNames(cam); else if (labels.size) { for (const e of labels.values()) e.remove(); labels.clear(); }
    if ((uiT += dt) > 0.12) {
      uiT = 0; if (voyage) { [...tBar.children].forEach((c, i) => { c.className = i < voyage!.stage ? "did" : i === voyage!.stage ? "now" : ""; }); tH.textContent = dist(Math.max(0, voyage.h)); tV.textContent = `${Math.round(Math.min(voyage.speed, Math.sqrt(w.g * Math.min(w.R, voyage.far2))) * 3.6).toLocaleString("en")} km/h`; tL.textContent = `${Math.ceil(voyage.left)} s`; } const gh = w.kind === "rock" ? globe.height(ll[0], ll[1], 20) / globe.ex : 0;
      rd.lat.v.textContent = deg(ll[1], "N", "S"); rd.lon.v.textContent = deg(ll[0], "E", "W"); rd.el.v.textContent = w.kind === "rock" ? `${Math.round(gh).toLocaleString("en")} m` : "none"; rd.alt.v.textContent = dist(mode === "drive" ? (craft.up ? Math.max(0, craft.alt - craft.ground) : 0) : agl); const v = mode === "look" ? 0 : Math.abs(craft.v) * 3.6; rd.spd.v.textContent = v > 36000 ? `${Math.round(v / 3600).toLocaleString("en")} km/s` : `${Math.round(v).toLocaleString("en")} km/h`; rd.hdg.v.textContent = `${String(Math.round((((mode === "look" ? view.head : craft.head) % 360) + 360) % 360) % 360).padStart(3, "0")}°`;
      if (realTime) paint();
      root.classList.toggle("busy", globe.busy > 6);
      credit.hidden = true;
    }
  };
  if (import.meta.env.DEV || import.meta.env.VITE_DBG) (window as unknown as { __xp?: object }).__xp = { R, get afoot() { return afoot; }, get me() { return me; }, walkS, doUse, get useNow() { return useNow; }, get sky() { return sky; }, inspect, get close() { return close; }, get town() { return town; }, get voyage() { return voyage; }, talk, climbIn, clearing, visit: (n: string) => { const q = siteOf(n); if (q) visit(q); }, get built() { return built; }, view, craft, get rover() { return rover; }, get cam() { return lastCam; }, get globe() { return globe; }, flyTo, land, go, setMode, showSpot, frame, plan, solve, startRide, hand, get route() { return route; }, get w() { return w; }, setHour: (h: number) => { hour = h; realTime = false; paint(); } };
  paint();
  void go(w.id, o.spot);
  if (o.pick) sheet("worlds");
  raf = requestAnimationFrame(tick);
  return {
    go,
    close: () => { dead = true; cancelAnimationFrame(raf); removeEventListener("keydown", onKey, true); removeEventListener("keyup", onKey, true); ro.disconnect(); globe?.dispose(); env.dispose(); pm.dispose(); rocks?.dispose(); dust?.dispose(); chat?.dispose(); me?.dispose(); me = null; afoot?.dispose(); afoot = null; tune?.stop(); town?.dispose(); endTrip(); built?.dispose(); R.dispose(); /* give the graphics connection back at once: a browser only allows about 16, and the board at home needs one */ R.forceContextLoss(); root.remove(); },
  };
}


/** Launch sites, rockets and buildings on Earth, at true size in metres, from published dimensions. */
import * as THREE from "three";
import { type Build, type Mat, Q } from "./shop";

const ring = (n: number, f: (a: number, i: number) => void) => { for (let i = 0; i < n; i++) f((i / n) * Math.PI * 2, i); };
/** Four legs and crossed bracing, the way a steel tower is really built: posts, floors, then diagonals. */
export function lattice(b: Build, k: Mat, w: number, d: number, h: number, step: number, post = 0.5, x = 0, y = 0, z = 0, top = 1) {
  const n = Math.max(1, Math.round(h / step)), s = h / n, W = (t: number) => (w / 2) * (1 - (1 - top) * t), D = (t: number) => (d / 2) * (1 - (1 - top) * t);
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, y0 = y + i * s, y1 = y0 + s, c0 = [[-W(t0), -D(t0)], [W(t0), -D(t0)], [W(t0), D(t0)], [-W(t0), D(t0)]] as const, c1 = [[-W(t1), -D(t1)], [W(t1), -D(t1)], [W(t1), D(t1)], [-W(t1), D(t1)]] as const;
    for (let q = 0; q < 4; q++) { const r = (q + 1) % 4, a = [x + c0[q]![0], y0, z + c0[q]![1]] as const, a2 = [x + c1[q]![0], y1, z + c1[q]![1]] as const, e = [x + c0[r]![0], y0, z + c0[r]![1]] as const, e2 = [x + c1[r]![0], y1, z + c1[r]![1]] as const; b.rod(k, post / 2, a, a2).rod(k, post / 3, a2, e2); if (i % 2) b.rod(k, post / 4, a, e2); else b.rod(k, post / 4, e, a2); }
  }
}
/** Steps going up in flights, with a handrail. */
const stairs = (b: Build, x: number, z: number, h: number, flight = 3.2, run = 3.4) => { for (let i = 0; i * flight < h; i++) { const s = i % 2 ? -1 : 1, y = i * flight; b.at(x, y + flight / 2, z + (i % 2) * 1.1, { rz: s * Math.atan2(flight, run) }, () => { b.box("grey", Math.hypot(flight, run), 0.1, 0.95); for (const q of [-1, 1]) b.box("yellow", Math.hypot(flight, run), 0.05, 0.05, 0, 1, q * 0.46); }); b.box("grey", 1.2, 0.1, 2.3, x + s * (run / 2 + 0.5), y + flight, z + 0.55); } };
/** Floodlights on a pole. */
const flood = (b: Build, x: number, z: number, h: number, face: number) => { b.tube("grey", 0.22, h, x, h / 2, z, { r2: 0.14 }); b.at(x, h, z, { ry: face }, () => { b.box("grey", 3.2, 0.14, 0.2); for (let i = -2; i <= 2; i++) b.box("lamp", 0.5, 0.42, 0.16, i * 0.62, 0.32, -0.12, { rx: 0.5 }); }); };
const truck = (b: Build, x: number, z: number, ry: number, k: Mat = "white") => b.at(x, 0, z, { ry }, () => { b.box(k, 1.9, 0.75, 4.9, 0, 0.85, 0).box(k, 1.75, 0.7, 1.9, 0, 1.55, -0.55).box("lens", 1.78, 0.5, 1.92, 0, 1.6, -0.55).box("dark", 1.95, 0.2, 4.95, 0, 0.5, 0); for (const X of [-0.85, 0.85]) for (const Z of [-1.55, 1.5]) b.tube("black", 0.4, 0.26, X, 0.4, Z, { rz: Q }).tube("alu", 0.22, 0.28, X, 0.4, Z, { rz: Q }); for (const X of [-0.7, 0.7]) b.box("lamp", 0.32, 0.18, 0.05, X, 0.95, -2.46); });
/** A liquid-gas tank standing on a skirt, with its pipes and ladder. */
const tank = (b: Build, k: Mat, r: number, h: number, x: number, z: number) => { b.tube(k, r, h, x, h / 2 + 1, z, { u: 3, v: Math.max(1, Math.round(h / 12)) }).ball(k, r, x, h + 1, z, 0, Q).tube("concrete", r * 1.1, 1, x, 0.5, z).box("grey", 0.5, h, 0.12, x + r + 0.14, h / 2 + 1, z).rod("steel", 0.18, [x - r - 0.3, 0.8, z], [x - r - 0.3, h * 0.9, z]); for (let y = 3; y < h; y += 4) b.ring("grey", r * 1.004, 0.06, x, y, z, { rx: Q }); };
/** Flat ground for things to stand on, with footings that go down into any slope. */
const slab = (b: Build, k: Mat, w: number, d: number, x = 0, z = 0, top = 0.25, deep = 7) => { const g = new THREE.BoxGeometry(w, deep, d), uv = g.attributes.uv!, p = g.attributes.position!, n = g.attributes.normal!; for (let i = 0; i < uv.count; i++) uv.setXY(i, (Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i)) / 16, (Math.abs(n.getY(i)) > 0.5 ? p.getZ(i) : p.getY(i)) / 16); b.add(k, g, x, top - deep / 2, z); };
/** An engine bell, mouth down. */
const bell = (b: Build, r: number, x: number, y: number, z: number, k: Mat = "dark") => b.spin(k, [[r * 0.28, r * 2.1], [r * 0.34, r * 1.7], [r * 0.6, r * 1.1], [r * 0.85, r * 0.5], [r, 0], [r * 0.94, 0], [r * 0.5, r * 1.1], [r * 0.2, r * 1.7]], x, y, z, { seg: r > 0.6 ? 28 : 18 });

/** The Super Heavy booster, standing on its engines. 9 m across, 72 m tall, 33 engines. */
export function booster(b: Build, y = 0) {
  b.tube("stain", 4.5, 69, 0, y + 37.5, 0, { u: 2, v: 5 }).tube("dark", 4.52, 3.4, 0, y + 2.6, 0, { open: true });
  ring(20, (a) => bell(b, 0.65, Math.cos(a) * 3.75, y, Math.sin(a) * 3.75)); ring(10, (a) => bell(b, 0.62, Math.cos(a) * 2.25, y + 0.1, Math.sin(a) * 2.25)); ring(3, (a) => bell(b, 0.62, Math.cos(a) * 0.85, y + 0.1, Math.sin(a) * 0.85));
  // Chines that hold batteries and gas bottles, and the wiring tunnel between them.
  ring(4, (a) => b.at(0, y, 0, { ry: a + 0.5 }, () => { b.box("stain", 1.5, 26, 1.1, 0, 15, 4.75).add("stain", new THREE.ConeGeometry(0.85, 4, 4), 0, 30, 4.7, { ry: Q / 2 }); })); b.box("grey", 0.5, 66, 0.35, 4.62, y + 38, 0);
  // Three grid fins, catch pins, and the open ring the ship pushes off from.
  ring(3, (a) => b.at(0, y + 66, 0, { ry: a }, () => { b.box("grey", 1.1, 1.6, 1.3, 0, 0, 4.9).box("steel", 4.6, 0.25, 0.3, 0, 1.6, 7.2).box("steel", 4.6, 0.25, 0.3, 0, -1.4, 7.2); for (const s of [-1, 1]) b.box("steel", 0.25, 3.1, 4.5, s * 2.3, 0.1, 7.3); for (let i = 1; i < 8; i++) { b.box("steel", 0.07, 2.9, 4.3, -2.3 + i * 0.575, 0.1, 7.3); b.box("steel", 4.5, 2.9, 0.07, 0, 0.1, 5.1 + i * 0.55); } b.tube("steel", 0.3, 1.4, 2.9, -2.2, 4.3, { rx: Q }); }));
  ring(22, (a) => b.box("stain", 0.5, 1.9, 0.3, Math.cos(a) * 4.4, y + 73, Math.sin(a) * 4.4, { ry: -a + Q })); b.ring("steel", 4.45, 0.14, 0, y + 74, 0, { rx: Q });
}
/** The Starship upper stage: steel on one side, black heat tiles on the other. 52 m tall. */
export function ship(b: Build, y = 0, engines = true) {
  const nose: [number, number][] = [[4.5, 0], [4.46, 2.5], [4.2, 6], [3.7, 9], [2.9, 12], [1.9, 14.6], [0.9, 16.4], [0.02, 17.2]], H = 34.5;
  const half = (k: Mat, from: number, r: number) => { const pts = ([[r, 0], [r, H]] as [number, number][]).concat(nose.slice(1).map(([a, h]) => [a * (r / 4.5), h + H])); b.add(k, new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(...p)), 32, from, Math.PI), 0, y, 0, { u: 3, v: 7 }); };
  half("stain", -Q, 4.5); half("tile", Q, 4.53);
  b.tube("dark", 4.42, 0.3, 0, y + 1.7, 0);
  if (engines) { ring(3, (a) => bell(b, 1.15, Math.cos(a) * 2.7, y - 0.9, Math.sin(a) * 2.7)); ring(3, (a) => bell(b, 0.62, Math.cos(a + 1) * 0.95, y - 0.3, Math.sin(a + 1) * 0.95)); }
  // Flaps: big ones at the tail, small ones on the nose.
  for (const s of [-1, 1]) { b.at(s * 4.5, y + 1.5, -0.6, {}, () => { b.flat("tile", [[0, 0], [s * 4.2, 0.6], [s * 4.4, 6], [s * 1.2, 12.5], [0, 13]], 0.35, 0, 0, -0.3); b.flat("stain", [[0, 0], [s * 4.2, 0.6], [s * 4.4, 6], [s * 1.2, 12.5], [0, 13]], 0.12, 0, 0, 0.06); b.tube("steel", 0.5, 13, 0, 6.5, 0); }); b.at(s * 3.95, y + 38.2, -0.9, { rz: s * 0.16 }, () => { b.flat("tile", [[0, 0], [s * 2.9, 0.5], [s * 2.8, 4], [s * 0.6, 7.6], [0, 7.8]], 0.3, 0, 0, -0.25); b.flat("stain", [[0, 0], [s * 2.9, 0.5], [s * 2.8, 4], [s * 0.6, 7.6], [0, 7.8]], 0.1, 0, 0, 0.06); b.tube("steel", 0.36, 7.6, 0, 3.8, 0); }); }
  b.box("grey", 2.3, 0.5, 0.1, 0, y + 31, 4.52).box("grey", 0.4, 30, 0.25, 2.4, y + 16, 3.86, { ry: 0.55 });
}
/** The launch and catch tower, 146 m tall, with the two arms that catch the rocket out of the air. */
export function tower(b: Build, arms: number, building = false) {
  slab(b, "concrete", 22, 22); lattice(b, "grey", 11.5, 11.5, building ? 146 : 146, 12, 1.5); for (let i = 1; i < 12; i++) b.box("grey", 12, 0.35, 12, 0, i * 12, 0);
  b.box("dark", 4, 140, 4, 0, 70, 0).tube("steel", 0.3, 12, 2, 152, 2).box("red", 0.6, 0.6, 0.6, 2, 158, 2); stairs(b, -3.4, 3.4, 60, 4, 4);
  for (const s of [-1, 1]) b.box("steel", 0.7, 138, 0.7, s * 5.9, 71, -6.1);
  for (let i = 0; i < 6; i++) b.box("lamp", 0.7, 0.4, 0.3, i % 2 ? 5.9 : -5.9, 20 + i * 22, -6.2);
  // The chopsticks ride up and down on a carriage.
  b.at(0, arms, -7, {}, () => { b.box("grey", 14, 9, 2.4, 0, 0, 0); for (const s of [-1, 1]) b.at(s * 5.6, 0, -1, { ry: s * 0.02 }, () => { lattice2(b, s, 27); }); });
  b.at(0, 84, -6, {}, () => { b.box("grey", 3, 3.4, 3, 0, 0, 0).box("steel", 1.7, 1.9, 5.6, 0, 0, -4); });
  b.rod("rope", 0.12, [-3, 145, -6], [-3, arms + 4, -7]).rod("rope", 0.12, [3, 145, -6], [3, arms + 4, -7]);
}
const lattice2 = (b: Build, s: number, len: number) => { b.box("grey", 1.1, 1.1, len, 0, 2.4, -len / 2).box("grey", 1.1, 1.1, len, 0, -2.6, -len / 2).box("steel", 0.8, 0.5, len * 0.62, -s * 1.1, 2.9, -len * 0.66); for (let i = 0; i < 7; i++) { const z0 = (-i * len) / 7, z1 = (-(i + 1) * len) / 7; b.rod("grey", 0.28, [0, i % 2 ? 2.4 : -2.6, z0], [0, i % 2 ? -2.6 : 2.4, z1]).rod("grey", 0.22, [0, -2.6, z1], [0, 2.4, z1]); } };
/** The stack on its pad, with the mount under it and the pit the fire goes into. */
export function starshipStack(b: Build) {
  slab(b, "concrete", 110, 84, 0, 0, 0.3, 9); trench(b); const Y = 13.4; b.part("rocket", () => { booster(b, Y); ship(b, Y + 72); });
  for (const [x, z, f] of [[-40, -34, 0.9], [40, -34, -0.9], [-40, 34, 2.3], [40, 34, -2.3]] as const) flood(b, x, z, 30, f + Math.PI);
}
export function tankFarm(b: Build) { slab(b, "concrete", 92, 40); for (let i = 0; i < 7; i++) { tank(b, i % 3 === 2 ? "steel" : "white", 4.6, i % 3 === 2 ? 26 : 30, -38 + i * 12.6, -8); tank(b, "white", 2.2, 16, -38 + i * 12.6, 8); } for (let i = 0; i < 4; i++) b.tube("steel", 0.35, 86, 0, 2.2 + i * 0.8, 15, { rz: Q }); for (let i = 0; i < 9; i++) b.box("grey", 0.35, 5, 0.9, -42 + i * 10.5, 2.5, 15); truck(b, -20, 17.5, Q, "white"); truck(b, 14, 17.8, Q, "red"); }
/** A tall assembly hall with its great door open a little. */
export function bay(b: Build, w: number, h: number, d: number, k: Mat, open: number, words: boolean) {
  slab(b, "concrete", w + 16, d + 22, 0, -4); b.box("facade", w, h, d, 0, h / 2, 0).box(k, w * 1.002, h * 0.06, d * 1.002, 0, h * 0.97, 0); for (let i = 0; i <= Math.round(w / 8); i++) b.box("grey", 0.35, h, 0.35, -w / 2 + (i * w) / Math.round(w / 8), h / 2, -d / 2 - 0.1); for (let y = 10; y < h; y += 10) b.box("grey", w + 0.3, 0.25, d + 0.3, 0, y, 0);
  b.box("black", w * 0.62, h * 0.86, 0.4, 0, h * 0.43, -d / 2 - 0.15); for (let i = 0; i < 9; i++) b.box("white", w * 0.62, (h * 0.86 * (1 - open)) / 9 - 0.2, 0.3, 0, h * 0.86 - ((i + 0.5) * h * 0.86 * (1 - open)) / 9, -d / 2 - 0.45);
  for (let i = -3; i <= 3; i++) b.box("lamp", 1.4, 0.3, 0.3, (i * w) / 8, h * 0.9, -d / 2 - 0.5); b.box("grey", w * 0.9, 2.4, d * 0.5, 0, h + 1.2, 0); if (words) for (let r = 0; r < 6; r++) for (let i = 0; i < 9; i++) b.box("window", (w / 11) * 0.8, 1.6, 0.12, -w / 2 + ((i + 1.5) * w) / 11, h * 0.9 - 0, d / 2 + 0.1 - 0);
  b.at(w / 2 + 0.6, 0, d / 4, {}, () => stairs(b, 1, 0, Math.min(h, 40)));
}
export function starfactory(b: Build) {
  slab(b, "asphalt", 330, 150, 0, -8); b.box("facade", 290, 20, 92, 0, 10, 0).box("white", 292, 1.2, 94, 0, 20.4, 0); for (let i = -13; i <= 13; i++) { b.box("grey", 0.5, 20, 0.5, i * 10.7, 10, -46.3); if (i % 3) b.box("window", 7.4, 3, 0.2, i * 10.7 + 5.3, 15, -46.2); } for (let i = 0; i < 5; i++) b.box("black", 12, 13, 0.4, -110 + i * 52, 6.5, -46.4); for (let i = 0; i < 18; i++) b.box("grey", 4, 2, 4, -130 + i * 15.3, 22, (i % 3) * 18 - 18);
  for (let i = 0; i < 22; i++) truck(b, -120 + i * 10.6 + (i % 4), -66 - (i % 2) * 7.5, Q * (i % 2 ? 1 : -1), (["white", "grey", "dark", "red", "white"] as const)[i % 5]);
}
/** Starhopper: the stubby first test ship from 2019. It now carries lights and cameras. */
export function hopper(b: Build) { b.tube("stain", 4.5, 13, 0, 9.5, 0, { u: 2, v: 1 }).ball("stain", 4.5, 0, 16, 0, 0, Q); ring(3, (a) => b.at(0, 0, 0, { ry: a }, () => { b.tube("stain", 1.1, 17, 0, 8.5, 6.2).add("stain", new THREE.ConeGeometry(1.1, 2.5, 24), 0, 18.2, 6.2).box("stain", 0.5, 9, 2.4, 0, 7, 5.2).tube("dark", 1.6, 0.5, 0, 0.25, 6.2); })); bell(b, 0.65, 0, 2, 0); b.tube("grey", 0.12, 6, 0, 22, 0).box("lamp", 1.6, 0.5, 0.4, 0, 24, 0); }

/* ------------------------------------------------------------------ other rockets */
type Stage = { r: number; h: number; k: Mat; r2?: number };
/** A rocket from the bottom up: stages, then its nose. */
function stack(b: Build, y: number, stages: Stage[], nose: { r: number; body: number; tip: number; k: Mat }, x = 0, z = 0) {
  let at = y; for (const s of stages) { b.tube(s.k, s.r, s.h, x, at + s.h / 2, z, { r2: s.r2, u: 2, v: Math.max(1, Math.round(s.h / (s.r * 6))) }); b.ring("grey", Math.min(s.r, s.r2 ?? s.r) * 1.004, 0.05, x, at + s.h, z, { rx: Q }); at += s.h; }
  const p: [number, number][] = [[nose.r, 0], [nose.r, nose.body]]; for (let i = 1; i <= 10; i++) { const t = i / 10; p.push([Math.max(0.01, nose.r * Math.sqrt(1 - t ** 2.1)), nose.body + nose.tip * t]); } b.spin(nose.k, p, x, at, z); return at + nose.body + nose.tip;
}
/** Falcon 9: 70 m tall. Sooty below, since this one has flown before. */
export function falcon(b: Build, y = 0, whole = true) {
  ring(8, (a) => bell(b, 0.46, Math.cos(a) * 1.25, y, Math.sin(a) * 1.25)); bell(b, 0.46, 0, y, 0); b.tube("dark", 1.9, 2, 0, y + 1.9, 0).tube("sooty", 1.83, 24, 0, y + 14.5, 0, { v: 2 }).tube("white", 1.83, 15, 0, y + 34, 0, { v: 2 });
  ring(4, (a) => b.at(0, y, 0, { ry: a + 0.78 }, () => { if (whole) b.flat("black", [[-0.5, 2], [0.5, 2], [0.35, 10.5], [0, 11.4], [-0.35, 10.5]], 0.35, 0, 0, 1.75); else { b.rod("black", 0.28, [0, 2.6, 1.9], [0, 0.2 - y + y, 8.4]).rod("dark", 0.2, [0, 9, 1.9], [0, 1.2, 7.2]).tube("grey", 0.75, 0.3, 0, 0.1, 8.5); } }));
  b.tube("black", 1.84, 5.4, 0, y + 44, 0); ring(4, (a) => b.at(0, y + 45.6, 0, { ry: a + 0.78 }, () => { if (whole) b.box("grey", 1.3, 1.6, 0.16, 0, -0.4, 1.96); else { b.box("steel", 1.4, 0.2, 1.8, 0, 0, 2.9); for (let i = 1; i < 6; i++) b.box("steel", 0.04, 0.24, 1.7, -0.7 + i * 0.233, 0, 2.9); } }));
  if (whole) { stack(b, y + 46.7, [{ r: 1.83, h: 9.6, k: "white" }, { r: 1.83, r2: 2.6, h: 1.2, k: "white" }], { r: 2.6, body: 6.6, tip: 5.6, k: "white" }); } b.box("grey", 0.3, 40, 0.24, 1.9, y + 24, 0);
}
/** The leaning arm that holds a Falcon up, then drops away. */
export function falconPad(b: Build) { slab(b, "concrete", 56, 90, 0, 8); b.box("dark", 9, 0.2, 60, 0, 0.35, 24); b.box("concrete", 15, 6, 15, 0, 3, 0).box("steel", 6.4, 1.4, 6.4, 0, 6.6, 0); b.part("rocket", () => { falcon(b, 7.4); }); b.at(0, 6, 4.6, { rx: 0.09 }, () => { lattice(b, "white", 3.4, 2.4, 58, 4.4, 0.4); b.box("grey", 4.6, 1, 4, 0, 46, -1).box("grey", 4, 1, 3.6, 0, 31, -1); b.cable("rope", 0.24, [[1.4, 2, 0], [1.9, 30, -0.4], [1.2, 50, -0.8], [0.6, 53, -3]]); }); for (const [x, z] of [[-26, -24], [26, -24], [-26, 34], [26, 34]] as const) { lattice(b, "grey", 3, 3, 72, 9, 0.35, x * 1.5, 0, z * 1.3, 0.3); flood(b, x, z, 24, Math.atan2(-x, -z) + Math.PI); } tank(b, "white", 5, 12, 38, 40); tank(b, "white", 3.4, 15, 24, 46); truck(b, -14, 34, 0.3); }
/** The hill both Apollo pads stand on: two banks of concrete 12.5 m high with the flame trench, 137 m long and 18 m wide, running north to south between them, and twin ramps the crawler climbs. */
const HILL = 12.5;
export function hill(b: Build) {
  const bank = (s: number) => { // one half: top, sloped sides, and a ramp down to the south
    const top = HILL, a = 9, e = 62, f = 98, n = -69, m = 69, r = 300, v: number[] = [], quad = (p: number[][]) => { const q = s > 0 ? p : [p[3]!, p[2]!, p[1]!, p[0]!]; for (const t of [0, 1, 2, 0, 2, 3]) v.push(s * q[t]![0]!, q[t]![1]!, q[t]![2]!); };
    quad([[a, top, m], [e, top, m], [e, top, n], [a, top, n]]); quad([[e, top, m], [f, -3, m + 8], [f, -3, n - 36], [e, top, n]]); quad([[a, top, n], [e, top, n], [f, -3, n - 36], [a, -3, n - 36]]); quad([[a, -3, m], [a, top, m], [a, top, n], [a, -3, n]]);
    quad([[a, -0.4, r], [34, -0.4, r], [34, top, m], [a, top, m]]); quad([[34, -0.4, r], [46, -3, r], [46, -3, m], [34, top, m]]); quad([[34, top, m], [f, -3, m + 8], [e, top, m], [e, top, m]]); quad([[a, -3, r], [a, -0.4, r], [a, top, m], [a, -3, m]]);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); const uv: number[] = []; for (let i = 0; i < v.length; i += 3) uv.push((v[i]! + v[i + 1]!) / 16, (v[i + 2]! + v[i + 1]!) / 16); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); b.add("concrete", g);
  };
  bank(1); bank(-1); b.box("iron", 18, 1, 136, 0, -0.3, 0); // the trench floor and its brick
  for (const s of [-1, 1]) b.box("stone", 0.5, HILL, 136, s * 9, HILL / 2, 0); b.box("concrete", 18, HILL + 2, 4, 0, HILL / 2 - 1, 71);
  b.at(0, 5.4, 4, { rx: 0.72 }, () => b.box("iron", 17.4, 1, 19)); b.at(0, 5.4, 12, { rx: -0.9 }, () => b.box("concrete", 17.4, 1, 15));
  for (const s of [-1, 1]) for (let i = 0; i < 2; i++) b.box("regolith", 11, 0.3, 236, s * 21.5, 0, 185 + i * 0, { rx: 0.0545 }); // river gravel on the ramps
  for (const s of [-1, 1]) for (let i = -4; i <= 4; i++) b.tube("yellow", 0.06, 1.2, s * 61, HILL + 0.6, i * 16).rod("yellow", 0.04, [s * 61, HILL + 1.1, i * 16 - 8], [s * 61, HILL + 1.1, i * 16 + 8]);
}
/** The big spheres of liquid hydrogen and oxygen stand well away from each other, for good reason. */
const sphere = (b: Build, r: number, x: number, z: number, legs: number) => { b.ball("white", r, x, r + 2.2, z).ring("grey", r * 1.003, 0.14, x, r + 2.2, z, { rx: Q }); ring(legs, (a) => b.tube("white", 0.5, r + 2, x + Math.cos(a) * r * 0.99, (r + 2) / 2, z + Math.sin(a) * r * 0.99)); b.box("grey", 2, r * 2, 1.6, x + r + 1.4, r + 1, z); stairs(b, x + r + 3.2, z, r * 2 - 2, 3.2, 3.2); b.box("concrete", r * 2.5, 0.6, r * 2.5, x, 0.1, z); };
const water = (b: Build, x: number, z: number) => b.at(x, 0, z, {}, () => { lattice(b, "white", 15, 15, 66, 11, 1.1, 0, 0, 0, 0.72); b.ball("white", 9.5, 0, 75, 0).tube("white", 9.5, 4, 0, 75, 0).ring("grey", 10.4, 0.2, 0, 73, 0, { rx: Q }).tube("white", 1.3, 68, 0, 34, 0).tube("white", 1.1, x > 0 ? 40 : 40, -22, 1.4, 0, { rz: Q }).tube("red", 0.2, 5, 0, 87, 0); });
/** Three masts 183 m tall with wires strung between them, so lightning strikes them and not the rocket. */
const masts = (b: Build) => { const P: [number, number][] = [[-96, 58], [96, 58], [4, -112]]; for (const [x, z] of P) { lattice(b, "grey", 13, 13, 150, 15, 1, x, 0, z, 0.16); b.tube("white", 0.75, 33, x, 166, z, { r2: 0.35 }).box("concrete", 18, 2, 18, x, 0.2, z); } for (let i = 0; i < 3; i++) { const [x0, z0] = P[i]!, [x1, z1] = P[(i + 1) % 3]!; b.cable("rope", 0.07, [[x0, 180, z0], [(x0 + x1) / 2, 171, (z0 + z1) / 2], [x1, 180, z1]]); } };
const padYard = (b: Build) => { sphere(b, 12.65, 205, -150, 15); sphere(b, 10.7, 165, -195, 9); sphere(b, 10.4, -185, -165, 9); b.cable("steel", 0.4, [[165, 2, -184], [120, 2, -120], [64, 4, -60], [60, HILL + 1, -40]]).cable("steel", 0.4, [[-185, 2, -154], [-120, 2, -110], [-64, 4, -60], [-60, HILL + 1, -40]]); for (let i = 0; i < 7; i++) tank(b, "white", 1.5, 9, -130 + i * 5, 70); b.box("facade", 40, 6, 16, -130, 3, 120).box("facade", 26, 5, 14, 130, 2.5, 120); ring(28, (a) => { const x = Math.cos(a) * 320, z = Math.sin(a) * 290; if (z < 250) b.tube("grey", 0.06, 2.6, x, 1.3, z); }); for (const [x, z] of [[-58, -58], [58, -58], [-58, 58], [58, 58]] as const) b.at(0, HILL, 0, {}, () => flood(b, x, z, 26, Math.atan2(-x, -z) + Math.PI)); };
/** Pad 39B's hill, tanks and lightning masts, and NASA's 98 m Moon rocket. The launcher tower itself is NASA's own model. */
export function sls(b: Build) {
  masts(b); padYard(b); water(b, 118, -62); const Y = HILL + 13.9;
  b.box("dark", 4.4, 62, 3.4, 0, Y + 34, -15.6); for (const [y, l] of [[22, 11], [40, 11], [58, 11.4], [74, 12.6], [86, 13]] as const) { b.box("grey", 2, 2.4, l, 1.6, Y + y, -15.6 + l / 2); b.cable("rope", 0.2, [[2.4, Y + y - 1, -14], [2.6, Y + y - 4, -8], [1, Y + y, -4.4]]); } b.box("white", 3.2, 3.4, 4, 1.6, Y + 86, -4.4);
  b.part("rocket", () => {
  // Orange tank, white boosters either side, and the capsule on top.
  b.tube("foam", 4.2, 61, 0, Y + 33, 0, { v: 4 }).spin("foam", [[4.2, 0], [3.9, 2], [2.75, 5.4]], 0, Y + 63.5, 0); for (let i = 0; i < 16; i++) b.box("foam", 0.34, 9, 0.34, Math.cos((i / 16) * 6.283) * 4.2, Y + 21, Math.sin((i / 16) * 6.283) * 4.2); b.tube("foam", 0.28, 54, -3, Y + 33, 3.1); for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]] as const) bell(b, 1.2, x, Y - 0.6, z);
  stack(b, Y + 68.6, [{ r: 2.75, r2: 2.55, h: 8.6, k: "white" }, { r: 2.55, h: 4, k: "white" }], { r: 2.55, body: 1, tip: 4.6, k: "white" }); b.tube("white", 0.45, 9, 0, Y + 90.4, 0).add("white", new THREE.ConeGeometry(0.5, 2.4, 20), 0, Y + 96, 0); ring(4, (a) => b.rod("white", 0.1, [Math.cos(a) * 1.4, Y + 84, Math.sin(a) * 1.4], [Math.cos(a) * 0.45, Y + 87, Math.sin(a) * 0.45]));
  for (const s of [-1, 1]) { b.tube("white", 1.86, 48, s * 6.3, Y + 25.5, 0, { v: 4 }).spin("white", [[1.86, 0], [1.2, 3], [0.02, 5.2]], s * 6.3, Y + 49.5, 0).spin("white", [[2.5, 0], [1.86, 3.4]], s * 6.3, Y - 0.6, 0).box("grey", 0.5, 44, 0.4, s * 6.3, Y + 26, 1.95); for (let i = 0; i < 6; i++) b.ring("dark", 1.87, 0.06, s * 6.3, Y + 4 + i * 8.4, 0, { rx: Q }); for (const y of [6, 43]) b.rod("grey", 0.2, [s * 4.1, Y + y, 0.6], [s * 4.7, Y + y, 0.6]).rod("grey", 0.2, [s * 4.1, Y + y, -0.6], [s * 4.7, Y + y, -0.6]); }
  });
}
/** Pad 39A today: the old shuttle tower, 106 m to the tip of its mast, beside a Falcon 9, with SpaceX's hangar at the foot of the ramp. */
export function pad39a(b: Build) {
  padYard(b); water(b, 118, -62); const H = HILL;
  b.box("concrete", 20, 1, 24, 0, H + 0.3, 0).box("steel", 7, 3, 7, 0, H + 2, 0); b.part("rocket", () => { falcon(b, H + 4.4); }); b.at(0, H + 2.6, 4.8, { rx: 0.09 }, () => { lattice(b, "white", 3.6, 2.6, 60, 4.4, 0.42); b.box("white", 4.8, 1, 4.2, 0, 46, -1).box("white", 4.2, 1, 3.8, 0, 31, -1); b.cable("rope", 0.24, [[1.4, 2, 0], [1.9, 30, -0.4], [1.2, 50, -0.8], [0.6, 53, -3]]); });
  for (const s of [-1, 1]) b.box("steel", 0.5, 0.5, 250, s * 3.2, H / 2 + 0.6, 190, { rx: 0.0545 });
  // The fixed tower: open steel, clad in black and white by SpaceX. The crew arm came off in February 2026.
  b.at(-26, H, -6, {}, () => { lattice(b, "grey", 12.2, 12.2, 75.3, 6.28, 0.9); for (let i = 1; i <= 12; i++) b.box("grey", 12.8, 0.3, 12.8, 0, i * 6.28, 0); b.box("black", 0.3, 50, 12.9, -6.5, 38, 0).box("black", 12.9, 50, 0.3, 0, 38, -6.5).box("white", 0.34, 9, 13, -6.5, 67, 0).box("white", 13, 9, 0.34, 0, 67, -6.5).box("dark", 4, 74, 4, 1, 37, 2); stairs(b, -3, 4, 70, 3.14, 4); b.box("grey", 8, 4, 8, 0, 77.3, 0).tube("white", 1.1, 14, 0, 85.5, 0, { r2: 0.7 }).tube("grey", 0.22, 9, 0, 97, 0); for (let i = 1; i < 6; i++) b.box("lamp", 0.5, 0.4, 0.3, 6.5, i * 13, 6.5); });
  // The hangar, where rockets are put together lying down.
  b.at(0, 0, 345, {}, () => { slab(b, "asphalt", 130, 110, 0, 0); b.box("facade", 76, 21, 84, 0, 10.5, 0).box("white", 77, 1.4, 85, 0, 21.4, 0).box("dark", 44, 17, 0.5, 0, 8.5, -42.2); for (let i = 0; i < 8; i++) b.box("white", 43, 1.9, 0.3, 0, 1.3 + i * 2.1, -42.5); for (let i = -4; i <= 4; i++) b.box("grey", 0.4, 21, 0.4, i * 9.3, 10.5, 42.3); for (let i = 0; i < 12; i++) truck(b, -62 + i * 5.2, 60, 0, (["white", "grey", "dark", "red"] as const)[i % 4]); });
}
/** A finished Starship mount with nothing on it yet. */
export function emptyMount(b: Build) { slab(b, "concrete", 90, 70); trench(b); }
/** Starbase's second pad and the new ones in Florida: a trench the fire turns along, with the mount sitting across it. */
function trench(b: Build) {
  for (const s of [-1, 1]) { b.box("concrete", 7, 9, 64, s * 12.5, 4.5, 0); b.at(s * 21, 4.2, 0, { rz: -s * 0.5 }, () => b.box("concrete", 12, 1, 64)); } b.box("iron", 18, 0.5, 62, 0, 0.5, 0); for (const s of [-1, 1]) b.at(0, 3.4, s * 6.5, { rx: s * 0.62 }, () => b.box("steel", 17.6, 0.8, 13)); b.box("steel", 17.6, 0.8, 2, 0, 6.9, 0);
  b.box("steel", 30, 3.2, 21, 0, 10.6, 0); b.box("dark", 11, 3.3, 11, 0, 10.7, 0); for (const x of [-13, 13]) for (const z of [-8.4, 8.4]) b.box("steel", 3, 9, 3, x, 4.7, z); ring(20, (a) => b.box("grey", 0.6, 1.3, 1.2, Math.cos(a) * 5.0, 12.8, Math.sin(a) * 5.0, { ry: -a + Q })); for (let i = -3; i <= 3; i++) b.tube("steel", 0.5, 46, 20 + i * 1.4, 1, 36, { rx: Q }); stairs(b, 18.5, 8, 11); stairs(b, -18.5, 8, 11);
}
/** Horizontal tanks in ranks: nitrogen, oxygen and methane, all far below freezing. */
export function bullets(b: Build, rows: number, across: number) {
  slab(b, "concrete", across * 6.4 + 14, rows * 38 + 10); for (let j = 0; j < rows; j++) for (let i = 0; i < across; i++) b.at((i - (across - 1) / 2) * 6.4, 0, (j - (rows - 1) / 2) * 38, {}, () => { b.tube("white", 2.1, 27, 0, 3.6, 0, { rx: Q, v: 3 }).ball("white", 2.1, 0, 3.6, 13.5).ball("white", 2.1, 0, 3.6, -13.5); for (const z of [-9, 9]) b.box("concrete", 3.4, 2, 1, 0, 1, z); b.tube("steel", 0.12, 3, 0.6, 7, -11).box("red", 0.4, 0.4, 0.4, 0.6, 8.4, -11).tube("steel", 0.2, 4, 0, 1.6, 15.4, { rx: Q }); });
  for (let j = 0; j < rows; j++) b.tube("steel", 0.4, across * 6.4, 0, 1.6, (j - (rows - 1) / 2) * 38 + 17.6, { rz: Q });
}
/** A crawler crane with its long white boom up, the kind that lifts whole rockets. */
export function crane(b: Build, h = 120) { for (const s of [-1, 1]) b.box("dark", 2, 2.4, 14, s * 5, 1.2, 0); b.box("red", 9, 3.4, 12, 0, 4.6, 2).box("white", 2.6, 2.6, 3, -4.4, 7.4, -4).box("grey", 8, 4, 4, 0, 6.6, 9); b.at(0, 6, -3, { rx: -0.16 }, () => lattice(b, "white", 3, 3, h, 6, 0.4, 0, 0, 0, 0.6)); const z = -3 - Math.sin(0.16) * h, y = 6 + Math.cos(0.16) * h; b.rod("rope", 0.08, [0, y, z], [0, 24, z - 1]).box("yellow", 1.4, 2.4, 1, 0, 23, z - 1).rod("rope", 0.07, [0, y, z], [0, 14, 9]); }
/** Starbase's first pad, taken apart and being rebuilt like the second. */
export function rebuild(b: Build) { slab(b, "concrete", 80, 70); for (const s of [-1, 1]) { b.box("concrete", 6, 7, 58, s * 12.5, 3.5, 0); for (let i = -9; i <= 9; i++) for (const q of [-2, 0, 2]) b.tube("iron", 0.06, 2.6, s * 12.5 + q, 8.2, i * 3); } b.box("iron", 18, 0.4, 56, 0, 0.5, 0); for (let i = 0; i < 6; i++) b.box(i % 2 ? "yellow" : "grey", 4, 3.4, 3, -32 + i * 5.2, 2, 28); b.at(-30, 0, -14, { ry: 0.6 }, () => crane(b, 96)); truck(b, 30, 22, 0.4, "yellow"); truck(b, 33, 12, 0.1); }
/** Launch Control: four floors, with big windows that lean toward the pads 5 km away. */
export function launchControl(b: Build) {
  slab(b, "asphalt", 150, 110, 0, 0); b.box("facade", 55, 23, 115, 0, 11.5, 0).box("white", 56, 1.2, 116, 0, 23.6, 0).box("concrete", 9, 14, 116, 27, 7, 0); for (const s of [-1, 0, 1]) b.at(28.4, 17.6, s * 30, { rz: 0.5 }, () => { b.box("lens", 0.5, 9.4, 26); for (let i = -6; i <= 6; i++) b.box("white", 0.8, 9.6, 0.5, 0.1, 0, i * 2.1); }); for (let y = 4; y < 20; y += 5) b.box("lens", 55.3, 1.6, 100, 0, y, 0); ring(5, (a) => b.tube("white", 0.08, 8, Math.cos(a) * 14, 28, Math.sin(a) * 30)); b.box("white", 90, 4, 5, -70, 14, 30); for (const x of [-45, -70, -95]) b.box("concrete", 1.4, 12, 4, x, 6, 30);
}
/** What surrounds the Assembly Building: the crawlerway, parked cars, the orbiter hangars and the countdown clock. */
export function complex39(b: Build) {
  b.box("asphalt", 330, 1, 320, 0, -0.35, 20); for (const s of [-1, 1]) for (let i = 0; i < 9; i++) b.box("regolith", 78, 0.7, 12, 205 + i * 78, -0.1, -34 + s * 13.5); b.box("grass", 0.01, 0.01, 0.01, 0, -3, 0); for (const z of [-34, 34]) b.box("asphalt", 60, 0.8, 26, 110, -0.2, z);
  for (let j = 0; j < 3; j++) b.at(-235, 0, -70 + j * 75, {}, () => { b.box("facade", 90, 29, 46, 0, 14.5, 0).box("white", 91, 1, 47, 0, 29.4, 0).box("dark", 0.5, 22, 34, 45.3, 11, 0).box("facade", 60, 13, 16, -8, 6.5, 30); for (let i = -3; i <= 3; i++) b.box("grey", 0.3, 29, 0.3, i * 13, 14.5, 23.2); });
  for (let j = 0; j < 5; j++) for (let i = 0; i < 24; i++) if ((i * 7 + j * 5) % 6) truck(b, -75 + i * 6.4, 205 + j * 13, 0, (["white", "grey", "dark", "red", "white", "greyBlue"] as const)[(i + j) % 6]);
  b.at(330, 0, 150, {}, () => { b.box("black", 8, 2.1, 0.6, 0, 2.6, 0).box("white", 8.6, 0.5, 1, 0, 1.3, 0); for (const x of [-3.2, -2.4, -0.9, -0.1, 1.5, 2.3]) b.box("lamp", 0.55, 1.2, 0.1, x + 0.4, 2.6, 0.33); b.tube("white", 0.14, 16, 9, 8, 0).box("flag", 4.6, 2.7, 0.05, 11.4, 14.4, 0); });
}
/** The low buildings round a deep-space dish: the control room, power, coolers and a fence. */
export function dishYard(b: Build) { slab(b, "concrete", 130, 110, 20, 10); b.box("facade", 38, 7, 20, 52, 3.5, -24).box("white", 39, 0.6, 21, 52, 7.2, -24).box("facade", 22, 5, 14, 60, 2.5, 14).box("grey", 10, 3.4, 6, 34, 1.7, 32); for (let i = 0; i < 5; i++) tank(b, "white", 1.1, 5, 24 + i * 3.6, 44); for (let i = 0; i < 7; i++) truck(b, 36 + i * 5.4, -8, 0, (["white", "grey", "white", "red"] as const)[i % 4]); flood(b, 30, -44, 14, 2.4); flood(b, 84, 34, 14, -1); for (let i = 0; i < 46; i++) { const a = (i / 46) * 6.283; b.tube("grey", 0.05, 2.4, 20 + Math.cos(a) * 88, 1.2, 10 + Math.sin(a) * 78); } }
/** What else stands on the plateau: the queens' small pyramids, rows of nobles' tombs, temples, and the long causeways down to the valley. */
export function plateau(b: Build) {
  const small = (x: number, n: number, w: number, h: number) => b.at(x, 0, -n, {}, () => { for (let i = 0; i < 9; i++) b.box("stone", w * (1 - i / 9.6), h / 9 + 0.1, w * (1 - i / 9.6), 0, (i + 0.5) * (h / 9), 0, { u: 2 }); });
  for (const [n, w, h] of [[45, 49, 22], [-6, 49, 20], [-56, 46, 19]] as const) small(178, n, w, h); for (const x of [-620, -580, -540]) small(x, -850, 34, x === -540 ? 20 : 15);
  // Flat-topped tombs in streets, west and east of the Great Pyramid.
  for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) if ((i * 5 + j * 3) % 8) b.box("stone", 24, 4.4 + ((i + j) % 3), 11, -170 - i * 33, 2.2, -96 + j * 24, { u: 2 }); for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) b.box("stone", 36, 5, 14, 240 + i * 46, 2.5, -70 + j * 30, { u: 2 });
  const way = (x0: number, n0: number, x1: number, n1: number) => { const dx = x1 - x0, dn = n1 - n0, L = Math.hypot(dx, dn); for (let i = 0; i < L / 20; i++) { const t = (i + 0.5) / (L / 20); b.box("stone", 8, 1.6, 20.4, x0 + dx * t, 0.2, -(n0 + dn * t), { ry: -Math.atan2(dx, dn) }); } }; way(-215, -355, 330, -470); way(-520, -770, -140, -790); way(190, 0, 330, 60);
  // The Sphinx's temple and Khafre's valley temple, built of huge blocks.
  for (const [x, n] of [[395, -425], [395, -478]] as const) b.at(x, 0, -n, {}, () => { for (const s of [-1, 1]) b.box("stone", 44, 9, 5, 0, 4.5, s * 20, { u: 3 }).box("stone", 5, 9, 44, s * 20, 4.5, 0, { u: 3 }); for (let i = -2; i <= 2; i++) for (const s of [-1, 1]) b.box("stone", 2.4, 7, 2.4, i * 6, 3.5, s * 8); }); b.at(-252, 0, 348, {}, () => { for (const s of [-1, 1]) b.box("stone", 50, 5, 5, 0, 2.5, s * 22).box("stone", 5, 6, 44, s * 23, 3, 0); });
}
/** Gagarin's Start: four great arms hold the rocket over a pit, then fall open like a flower. */
export function soyuz(b: Build) {
  slab(b, "concrete", 84, 60, 0, 12); b.box("dark", 34, 0.3, 34, 0, 0.35, -16); ring(16, (a) => b.box("grey", 2.2, 1.4, 3, Math.cos(a) * 8.6, 0.9, Math.sin(a) * 8.6, { ry: -a + Q })); const Y = 1;
  b.part("rocket", () => { stack(b, Y + 6, [{ r: 1.05, r2: 1.45, h: 14, k: "greyGreen" }, { r: 1.45, r2: 1.1, h: 6.5, k: "greyGreen" }, { r: 1.33, h: 6.7, k: "greyGreen" }], { r: 1.5, body: 7, tip: 3.2, k: "white" }); b.tube("white", 0.28, 5, 0, Y + 45.4, 0).add("white", new THREE.ConeGeometry(0.3, 1.2, 14), 0, Y + 48.4, 0);
  ring(4, (a) => b.at(0, Y, 0, { ry: a + 0.785 }, () => { b.at(0, 6, 2.2, { rx: -0.062 }, () => { b.tube("orange", 1.34, 7, 0, 3.4, 0).tube("greyGreen", 1.34, 12.6, 0, 13, 0, { r2: 0.3 }).tube("dark", 1.3, 0.7, 0, -0.3, 0); for (const x of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) bell(b, 0.34, x, -1, z); }); })); });
  ring(4, (a) => b.at(0, 0, 0, { ry: a }, () => { b.at(0, 1, 9, { rx: -0.27 }, () => { lattice(b, "green", 2.8, 2, 25, 3.2, 0.34, 0, 0, 0, 0.6); b.box("green", 2, 1, 3, 0, 25, -1).box("concrete", 3.6, 5, 4, 0, -1, 2.4); }); }));
  b.at(0, 0, 15, { rx: -0.06 }, () => { lattice(b, "green", 3, 3, 40, 4, 0.34); for (let i = 1; i < 6; i++) b.box("grey", 4, 0.2, 4, 0, i * 7, 0); }); for (const [x, z] of [[-34, -6], [34, -6], [-34, 36], [34, 36]] as const) lattice(b, "grey", 3.4, 3.4, 84, 9, 0.35, x, 0, z, 0.35);
}
/** Ariane 6 at Europe's spaceport in the rainforest: 62 m tall, with its white building rolled back. */
export function ariane(b: Build) { slab(b, "concrete", 120, 110, 0, 20); b.box("dark", 14, 0.2, 60, 0, 0.35, 0).box("steel", 17, 3, 17, 0, 1.6, 0); const Y = 3.4; b.part("rocket", () => { stack(b, Y, [{ r: 2.7, h: 30, k: "foam" }, { r: 2.7, h: 9.5, k: "white" }], { r: 2.7, body: 12, tip: 7.6, k: "white" }); bell(b, 1, 0, Y - 2, 0); ring(4, (a) => { const x = Math.cos(a + 0.785) * 4.45, z = Math.sin(a + 0.785) * 4.45; stack(b, Y, [{ r: 1.7, h: 11.6, k: "white" }], { r: 1.7, body: 0.3, tip: 3.6, k: "white" }, x, z); bell(b, 0.95, x, Y - 1.7, z); }); }); lattice(b, "white", 6, 6, 66, 6, 0.6, 0, 0, 9.5); for (const y of [22, 42, 54]) b.box("white", 1.6, 1.6, 7, 0, y, 5); b.at(0, 0, 74, {}, () => { b.box("white", 46, 88, 34, 0, 44, 0).box("black", 20, 76, 0.5, 0, 38, -17.1); for (let y = 11; y < 88; y += 11) b.box("grey", 46.3, 0.5, 34.3, 0, y, 0); }); for (const [x, z] of [[-40, -14], [40, -14], [-40, 40], [40, 40]] as const) lattice(b, "grey", 3, 3, 92, 11, 0.34, x, 0, z, 0.3); }
/** Three more, all on the same kind of pad: a clean tower, a trench and a rocket of their own. */
export function padRocket(b: Build, who: "longmarch" | "lvm3" | "h3") {
  slab(b, "concrete", 84, 76, 0, 8); b.box("dark", 12, 0.2, 54, 0, 0.35, -8).box("grey", 16, 6, 16, 0, 3, 0); const Y = 6.4; b.part("rocket", () => {
  if (who === "longmarch") { stack(b, Y, [{ r: 2.5, h: 33, k: "white" }, { r: 2.5, h: 9, k: "white" }], { r: 2.6, body: 7.4, tip: 5.4, k: "white" }); ring(4, (a) => { const x = Math.cos(a) * 4.3, z = Math.sin(a) * 4.3; stack(b, Y, [{ r: 1.68, h: 23.5, k: "white" }], { r: 1.68, body: 0.2, tip: 4, k: "white" }, x, z); b.ring("blueBand", 1.7, 0.12, x, Y + 20, z, { rx: Q }); for (const q of [-0.7, 0.7]) bell(b, 0.6, x + q, Y - 1, z); }); b.box("red", 0.1, 3, 4.4, 0, Y + 36, -2.55, { ry: Q }); }
  else if (who === "lvm3") { stack(b, Y, [{ r: 2, h: 21.4, k: "white" }, { r: 2, h: 8.5, k: "white" }], { r: 2.5, body: 5.4, tip: 5.2, k: "white" }); for (const s of [-1, 1]) { stack(b, Y, [{ r: 1.6, h: 21, k: "white" }], { r: 1.6, body: 0.2, tip: 4, k: "white" }, s * 3.75, 0); bell(b, 1.3, s * 3.75, Y - 1.8, 0); } for (const q of [-0.8, 0.8]) bell(b, 0.6, q, Y - 1, 0); }
  else { stack(b, Y, [{ r: 2.6, h: 37, k: "foam" }, { r: 2.6, h: 9, k: "white" }], { r: 2.6, body: 8, tip: 6.2, k: "white" }); for (const s of [-1, 1]) { stack(b, Y, [{ r: 1.25, h: 11.4, k: "white" }], { r: 1.25, body: 0.2, tip: 3, k: "white" }, s * 3.95, 0); bell(b, 0.85, s * 3.95, Y - 1.4, 0); } for (const q of [-1, 1]) bell(b, 0.85, q, Y - 1.4, 0); }
  });
  const red: Mat = who === "lvm3" ? "red" : who === "h3" ? "white" : "greyBlue"; lattice(b, red, 8, 8, who === "h3" ? 74 : 68, 6.5, 0.8, 0, 0, 11.5); for (let i = 1; i < 10; i++) b.box("grey", 8.3, 0.3, 8.3, 0, i * 6.5, 11.5); for (const y of [18, 32, 44]) b.box(red, 2, 1.8, 5.6, 0, y, 6); stairs(b, 7, 12, 30); for (const [x, z] of [[-32, -18], [32, -18], [-32, 36], [32, 36]] as const) { lattice(b, "grey", 3, 3, 86, 11, 0.34, x, 0, z, 0.3); flood(b, x * 0.8, z * 0.8, 20, Math.atan2(-x, -z) + Math.PI); } tank(b, "white", 4, 14, 36, 8); tank(b, "white", 4, 14, 36, 20); truck(b, -20, 30, 1.2);
}
/** Mars, the 70 m dish at Goldstone. It can hear a spacecraft beyond Pluto. */
export function bigDish(b: Build) {
  slab(b, "concrete", 64, 64); b.tube("concrete", 12, 11, 0, 5.5, 0, { seg: 40 }).tube("white", 12.6, 1.4, 0, 11.6, 0); b.box("white", 17, 9, 15, 0, 17, 0); for (const s of [-1, 1]) { b.rod("white", 0.7, [s * 11, 12, 8], [s * 10, 34, 0]).rod("white", 0.7, [s * 11, 12, -8], [s * 10, 34, 0]).rod("white", 0.5, [s * 11, 20, 5.2], [s * 11, 20, -5.2]); b.tube("grey", 2.2, 4, s * 10, 34, 0, { rz: Q }); } stairs(b, 13.5, -4, 12);
  b.at(0, 35, 0, { rx: -0.7 }, () => { b.dish("white", 35, 11, 0, 3, 0); for (let r = 0; r < 24; r++) { const a = (r / 24) * 6.283, c = Math.cos(a), s = Math.sin(a); b.rod("white", 0.22, [c * 6, -3, s * 6], [c * 34, 12.4, s * 34]).rod("white", 0.16, [c * 20, 1.6, s * 20], [c * 20, 5.8, s * 20]).rod("white", 0.16, [c * 12, -1, s * 12], [c * 20, 5.8, s * 20]); } for (const q of [12, 20, 28]) b.ring("white", q, 0.2, 0, -3 + (q - 6) * 0.55, 0, { rx: Q }); ring(4, (a) => b.rod("white", 0.45, [Math.cos(a) * 15, 5, Math.sin(a) * 15], [Math.cos(a) * 3, 30, Math.sin(a) * 3])); b.tube("white", 3.4, 2, 0, 30.6, 0).spin("white", [[3, 0], [2.2, 7], [0.9, 12]], 0, 3, 0).spin("white", [[2.2, 0], [1, 5]], 2.6, 3.4, 2).spin("white", [[2.2, 0], [1, 5]], -2.6, 3.4, 2); });
  b.box("facade", 24, 6, 12, 38, 3, 20).box("window", 20, 1.4, 0.1, 38, 3.6, 13.9); truck(b, 30, 4, 0.2);
}
/** Offices and labs, with the one famous building in front. */
export function campus(b: Build, who: "johnson" | "jpl") {
  slab(b, "asphalt", 210, 170, 0, 10, 0.2, 12); const block = (x: number, z: number, w: number, h: number, d: number) => { b.box("facade", w, h, d, x, h / 2, z).box("grey", w * 0.94, 1.2, d * 0.94, x, h + 0.5, z); for (let y = 2.4; y < h - 1; y += 3.9) { b.box("lens", w * 0.96, 1.7, 0.16, x, y, z - d / 2 - 0.02).box("lens", w * 0.96, 1.7, 0.16, x, y, z + d / 2 + 0.02); for (let i = 0; i < w / 7; i += 1) if ((i * 7 + Math.round(y) * 3) % 4 === 0) b.box("window", 2.6, 1.6, 0.2, x - w / 2 + 4 + i * 7, y, z - d / 2 - 0.03); } };
  if (who === "johnson") { block(0, 0, 76, 14, 52); block(-72, 26, 40, 36, 20); block(64, 44, 44, 12, 40); b.box("concrete", 36, 1.2, 10, 0, 5.4, -30); for (const x of [-15, -5, 5, 15]) b.box("concrete", 1, 5, 1, x, 2.5, -33); for (let i = 0; i < 9; i++) b.box("yellow", 1, 2.6, 8, -104 + i * 11, 1.2, -38); }
  else { block(0, 0, 60, 34, 22); block(52, 26, 44, 22, 30); block(-56, 24, 46, 18, 34); block(6, 52, 90, 12, 30); b.box("meatRed", 24, 3, 0.4, 0, 30, -11.4); b.at(40, 0, -26, {}, () => { b.tube("white", 0.5, 7, 0, 3.5, 0); b.at(0, 8, 0, { rx: -0.8 }, () => b.dish("white", 5.5, 1.6, 0, 0, 0)); }); }
  for (let i = 0; i < 22; i++) truck(b, -80 + i * 7.3, -58 - (i % 2) * 8, 0, (["white", "grey", "dark", "red", "white"] as const)[i % 5]); b.tube("white", 0.15, 16, -18, 8, -36).box("flag", 0.04, 2.6, 4.6, -18, 14.4, -38.4);
}
/** The three great pyramids, 4,500 years old, at their real spacing and size, stone course by stone course. */
export function pyramid(b: Build, base: number, h: number, cap: boolean) { const n = 46; for (let i = 0; i < n; i++) { const t = i / n, w = base * (1 - t) + 1, top = cap && t > 0.78; slab2(b, top ? "concrete" : "stone", w, h / n + 0.05, (i * h) / n + h / n / 2, top ? 0.5 : 0); } const g = new THREE.BoxGeometry(base, 12, base); b.add("stone", g, 0, -5.9, 0, { u: 6, v: 1 }); }
const slab2 = (b: Build, k: Mat, w: number, h: number, y: number, _s: number) => { const g = new THREE.BoxGeometry(w, h, w), uv = g.attributes.uv!, p = g.attributes.position!, n = g.attributes.normal!; for (let i = 0; i < uv.count; i++) uv.setXY(i, (Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i)) / 18 + y * 0.37, Math.abs(n.getY(i)) > 0.5 ? p.getZ(i) / 18 : (p.getY(i) + y) / 12); b.add(k, g, 0, y, 0); };
export function sphinx(b: Build) { b.box("stone", 19, 9, 46, 0, 4.5, 12).box("stone", 12, 5, 30, 0, 11, 14); for (const s of [-1, 1]) b.box("stone", 4.4, 4.4, 22, s * 6, 2.2, -21).ball("stone", 2.4, s * 6, 2.6, -32); b.box("stone", 11, 9, 8, 0, 12, -8).ball("stone", 4.4, 0, 18.4, -9.4); for (const s of [-1, 1]) b.at(s * 4.2, 16.4, -8, { rz: s * 0.28 }, () => b.box("stone", 3, 9, 4.6)); b.box("stone", 8.4, 3, 6.4, 0, 22, -8.4).box("stone", 1, 1.5, 0.8, 0, 18, -13.6); for (const s of [-1, 1]) b.box("dark", 1.1, 0.5, 0.3, s * 1.5, 19.2, -13.4); }

/** What lies between the buildings: roads with painted lines, grass, bushes and trees, fences and light poles. */
export function grounds(b: Build, plants: "palm" | "scrub" | "desert" | "none", roads: [number, number][][], keep: (readonly [number, number, number])[], stand: [number, number]) {
  let q = 91; const rnd = () => ((q = (q * 16807) % 2147483647) / 2147483647), segs: [number, number, number, number][] = [];
  for (const r of roads) for (let i = 0; i + 1 < r.length; i++) {
    const [x0, n0] = r[i]!, [x1, n1] = r[i + 1]!, dx = x1 - x0, dn = n1 - n0, L = Math.hypot(dx, dn), a = Math.atan2(dx, dn); segs.push([x0, n0, x1, n1]); const parts = Math.ceil(L / 40);
    for (let k = 0; k < parts; k++) { const t = (k + 0.5) / parts, l = L / parts; b.at(x0 + dx * t, 0, -(n0 + dn * t), { ry: -a }, () => { const g = new THREE.BoxGeometry(9, 1.6, l + 0.3), uv = g.attributes.uv!; for (let u = 0; u < uv.count; u++) uv.setXY(u, uv.getX(u), (uv.getY(u) * l) / 9); b.add("asphalt", g, 0, -0.62, 0); for (let m = 0; m < 4; m++) b.box("yellow", 0.16, 0.02, l / 8, 0, 0.19, -l / 2 + ((m + 0.5) * l) / 4); for (const s of [-1, 1]) b.box("white", 0.14, 0.02, l, s * 4.2, 0.19, 0); if (k % 2 === 0) { b.tube("grey", 0.1, 8, 6, 4, 0); b.box("grey", 1.8, 0.08, 0.1, 5.2, 8, 0).box("lamp", 0.6, 0.1, 0.26, 4.5, 7.94, 0); } }); }
  }
  if (plants === "none") return;
  const sx = Math.sin((stand[1] * Math.PI) / 180) * stand[0], sn = Math.cos((stand[1] * Math.PI) / 180) * stand[0];
  const free = (x: number, n: number, r: number) => { for (const [a, c, w] of keep) if (Math.hypot(x - a, n - c) < w * 1.15 + r + 6) return false; for (const [x0, n0, x1, n1] of segs) { const dx = x1 - x0, dn = n1 - n0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (n - n0) * dn) / (dx * dx + dn * dn))); if (Math.hypot(x - x0 - dx * t, n - n0 - dn * t) < 6 + r) return false; } return true; };
  /** Thick near where you arrive and thinner further out. */
  const spot = (far: number): [number, number] => { const a = rnd() * 6.283; if (rnd() < 0.6) { const r = 6 + 150 * rnd() ** 1.4; return [sx + Math.cos(a) * r, sn + Math.sin(a) * r]; } const r = far * Math.sqrt(rnd()); return [Math.cos(a) * r, Math.sin(a) * r]; };
  const blades = (x: number, n: number, h: number, w: number) => { for (let i = 0; i < 2; i++) { const g = new THREE.PlaneGeometry(w, h), nn = g.attributes.normal!; for (let q2 = 0; q2 < 4; q2++) nn.setXYZ(q2, 0, 1, 0); b.add("grass", g, x, h / 2 - 0.16, -n, { ry: (i * Math.PI) / 2 + x }); } };
  for (let i = 0; i < (plants === "desert" ? 500 : 2200); i++) { const [x, n] = spot(420); if (free(x, n, 0)) blades(x, n, 0.35 + rnd() * (plants === "desert" ? 0.3 : 0.55), 0.9 + rnd()); }
  /** A bush: many small sprays of leaves facing every way, lit as one round thing. */
  const bush = (x: number, n: number, r: number) => { const k = r > 0.9 ? 22 : 13; for (let i = 0; i < k; i++) { const a = rnd() * 6.283, e = Math.asin(rnd() * 0.95), c = Math.cos(e), px = Math.cos(a) * c, py = Math.sin(e), pz = Math.sin(a) * c, g = new THREE.PlaneGeometry(r * 1.25, r * 1.25).rotateX((rnd() - 0.5) * 2.2).rotateY(rnd() * 3.14).translate(px * r * 0.62, py * r * 0.62 + r * 0.22, pz * r * 0.62), nn = g.attributes.normal!, pp = g.attributes.position!; for (let q2 = 0; q2 < 4; q2++) { const X = pp.getX(q2), Y = pp.getY(q2) + r * 0.35, Z = pp.getZ(q2), L = Math.hypot(X, Y, Z) || 1; nn.setXYZ(q2, X / L, Y / L, Z / L); } b.add(plants === "desert" ? "sageLeaf" : "foliage", g, x, 0, -n); } };
  for (let i = 0; i < (plants === "desert" ? 120 : 230); i++) { const [x, n] = spot(520), r = 0.45 + rnd() * (plants === "desert" ? 0.5 : 1.0); if (free(x, n, r) && Math.hypot(x - sx, n - sn) > 7) bush(x, n, r); }
  if (plants === "palm") for (let i = 0; i < 46; i++) { const a = rnd() * 6.283, r = 120 + 420 * rnd(), x = Math.cos(a) * r, n = Math.sin(a) * r; if (!free(x, n, 6) || Math.hypot(x - sx, n - sn) < 14 || Math.abs(x * sn - n * sx) / Math.max(1, stand[0]) < 26) continue; const h = 6 + rnd() * 6, lean = (rnd() - 0.5) * 2.4; b.cable("bark", 0.2, [[x, -0.4, -n], [x + lean * 0.3, h * 0.5, -n], [x + lean, h, -n]]); for (let k = 0; k < 13; k++) { const c = (k / 13) * 6.283 + i, d = 0.25 + (k % 3) * 0.26; b.at(x + lean, h, -n, { ry: c }, () => b.at(0, 0, 0, { rx: d }, () => { b.add("frond", new THREE.PlaneGeometry(1.3, 3.6).rotateX(-Q), 0, 0, -1.8); })); } b.ball("bark", 0.34, x + lean, h - 0.1, -n); }
}

/**
 * Spacecraft NASA has no free model of, and the rockets that trades ride, built in metres from published sizes.
 * These are baked into public/worlds/craft by tools/craft. The app itself only loads the baked files.
 */
import * as THREE from "three";
import { booster, ship } from "./bases";
import { type Build, type Mat, Q } from "./shop";

const ring = (n: number, f: (a: number, i: number) => void) => { for (let i = 0; i < n; i++) f((i / n) * Math.PI * 2, i); };
/** A solar wing: hinged panels of cells in a frame, running out along x from `x0`. Cells face +y. */
function wing(b: Build, x0: number, dir: number, n: number, w: number, d: number, k: Mat = "cells", gap = 0.06) {
  for (let i = 0; i < n; i++) { const x = x0 + dir * (w / 2 + i * (w + gap)); b.add(k, new THREE.BoxGeometry(w, 0.03, d), x, 0.02, 0, { u: Math.max(1, Math.round(w / 0.9)), v: Math.max(1, Math.round(d / 0.9)) }).box("grey", w, 0.02, d, x, -0.015, 0); for (const s of [-1, 1]) b.box("alu", w, 0.06, 0.05, x, 0, s * (d / 2)).box("alu", 0.05, 0.06, d, x + s * (w / 2), 0, 0); if (i) for (const s of [-1, 1]) b.tube("steel", 0.035, 0.24, x - dir * (w / 2 + gap / 2), 0, s * d * 0.34, { rx: Q }); }
}
const thruster = (b: Build, x: number, y: number, z: number, rx: number, rz: number, r = 0.06) => b.at(x, y, z, { rx, rz }, () => b.spin("dark", [[r * 0.3, 0], [r * 0.45, r * 0.8], [r, r * 2.4], [r * 0.92, r * 2.4], [r * 0.3, r * 0.7]], 0, 0, 0, { seg: 16 }));
/** Gold or silver blanket, with taped seams, wrapped round a box. */
const wrap = (b: Build, k: Mat, w: number, h: number, d: number, x = 0, y = 0, z = 0) => { b.box(k, w, h, d, x, y, z); for (const s of [-1, 1]) for (const q of [-0.25, 0.25]) b.box("kapton", w * 1.004, 0.03, 0.012, x, y + q * h, z + s * d / 2).box("kapton", 0.012, h, 0.03, x + s * w / 2, y, z + q * d); };

/** SpaceX's Starlink V2 mini: a flat slab, two huge wings. 30 m tip to tip. Earth is down. */
export function starlink(b: Build) {
  b.box("white", 4.1, 0.16, 2.7).box("dark", 4.0, 0.05, 2.6, 0, 0.1, 0);
  // The four flat aerials that talk to homes, and the dishes that talk to ground stations.
  for (const x of [-1.42, -0.5]) for (const z of [-0.62, 0.62]) { b.box("white", 0.84, 0.05, 1.1, x, -0.11, z).box("grey", 0.76, 0.01, 1.02, x, -0.142, z); for (let i = 0; i < 6; i++) b.box("white", 0.7, 0.006, 0.015, x, -0.15, z - 0.42 + i * 0.168); }
  for (const z of [-0.8, 0, 0.8]) b.at(1.15 + (z ? 0 : 0.35), -0.16, z, { rx: Math.PI }, () => b.tube("grey", 0.05, 0.16, 0, 0.06, 0).dish("white", 0.3, 0.09, 0, 0.12, 0).tube("dark", 0.03, 0.16, 0, 0.26, 0));
  for (const [x, z] of [[1.85, 1.15], [1.85, -1.15], [-1.9, 0]] as const) b.tube("alu", 0.13, 0.2, x, -0.18, z).ball("lens", 0.11, x, -0.28, z, 0, Math.PI);
  // Ion engine, star cameras, stacking posts, and the hinge the wings fold out from.
  b.at(0, 0, 1.36, { rx: Q }, () => b.tube("dark", 0.2, 0.16, 0, 0.06, 0).ring("steel", 0.15, 0.02, 0, 0.14, 0, { rx: Q }).tube("glowBlue", 0.09, 0.02, 0, 0.14, 0));
  for (const s of [-1, 1]) b.tube("alu", 0.07, 0.24, s * 0.5, 0.2, -1.1, { rx: -0.6 }).tube("steel", 0.06, 0.3, s * 1.98, 0, 1.28).tube("steel", 0.06, 0.3, s * 1.98, 0, -1.28);
  b.rod("foil", 0.02, [-1.6, 0.14, 1], [1.6, 0.14, 1]).rod("dark", 0.02, [-1.6, 0.14, -0.4], [1.2, 0.14, 0.7]);
  for (const s of [-1, 1]) { b.rod("steel", 0.06, [s * 1.7, 0.12, 0], [s * 2.3, 0.72, 0]).box("grey", 0.16, 0.16, 3.9, s * 2.3, 0.74, 0); b.at(0, 0.74, 0, {}, () => wing(b, s * 2.4, s, 14, 0.86, 4.1, "cells", 0.03)); }
}
/** GPS III: a box of atomic clocks with a farm of corkscrew aerials facing Earth. Earth is down. 15 m across. */
export function gps(b: Build) {
  wrap(b, "kapton", 2.5, 3.0, 1.85); b.box("white", 2.52, 0.1, 1.88, 0, -1.5, 0).box("dark", 1.5, 2.1, 0.03, 0, 0.1, 0.94).box("dark", 1.5, 2.1, 0.03, 0, 0.1, -0.94);
  const horn = (x: number, z: number, h: number, r: number) => { b.tube("white", r, h, x, -1.55 - h / 2, z, { r2: r * 1.25 }).ball("white", r, x, -1.55 - h, z, Q, Math.PI).ring("alu", r * 1.26, 0.014, x, -1.57, z, { rx: Q }); const p: [number, number, number][] = []; for (let i = 0; i <= 40; i++) { const a = i * 0.9; p.push([x + Math.cos(a) * r * 1.13, -1.6 - (i / 40) * h * 0.92, z + Math.sin(a) * r * 1.13]); } b.cable("foil", 0.008, p); };
  ring(8, (a) => horn(Math.cos(a) * 0.72, Math.sin(a) * 0.66, 0.78, 0.1)); ring(4, (a) => horn(Math.cos(a + 0.78) * 0.27, Math.sin(a + 0.78) * 0.27, 0.86, 0.1));
  b.tube("grey", 0.05, 0.9, 1.08, -1.95, 0.72).tube("grey", 0.05, 0.7, -1.08, -1.85, -0.72).box("white", 0.34, 0.34, 0.1, 1.08, -2.3, 0.72); b.rod("steel", 0.03, [1.2, -1.5, -0.8], [1.9, -2.6, -1.2]).ball("white", 0.08, 1.9, -2.6, -1.2);
  b.at(0, 1.5, 0, {}, () => { b.spin("dark", [[0.1, 0], [0.12, 0.2], [0.3, 0.6], [0.27, 0.6], [0.1, 0.24]], 0, 0, 0); for (const x of [-1.1, 1.1]) for (const z of [-0.8, 0.8]) thruster(b, x, 0, z, 0, 0, 0.07); });
  for (const s of [-1, 1]) { b.tube("steel", 0.06, 1.3, s * 1.85, 0.3, 0, { rz: Q }).tube("grey", 0.16, 0.24, s * 1.32, 0.3, 0, { rz: Q }); b.at(0, 0.3, 0, { rx: 0.5 }, () => wing(b, s * 2.45, s, 3, 1.68, 2.3, "cellsBlue")); }
}
/** Intelsat 35e, one of Boeing's big television satellites: reflectors on its sides, 32 m of wings. Earth is down. */
export function intelsat(b: Build) {
  wrap(b, "foil", 2.3, 4.6, 2.3); b.box("white", 2.34, 3.6, 0.04, 0, 0.2, 1.16).box("white", 2.34, 3.6, 0.04, 0, 0.2, -1.16);
  // Shiny radiators are laid with little square mirrors.
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) b.box("steel", 2.0, 0.5, 0.02, 0, -1.3 + i * 0.58, s * 1.185);
  for (const s of [-1, 1]) for (const e of [-1, 1]) { b.rod("grey", 0.05, [s * 1.15, 1.2, e * 0.6], [s * 2.3, -1.5, e * 1.5]).rod("grey", 0.03, [s * 1.15, 0.2, e * 0.6], [s * 2.1, -1.0, e * 1.3]); b.at(s * 2.6, -1.9, e * 1.65, { rz: s * 0.52 + Math.PI, rx: e * 0.1 }, () => { b.dish("white", 1.25, 0.28, 0, 0, 0); ring(10, (a) => b.rod("dark", 0.02, [0, -0.1, 0], [Math.cos(a) * 1.15, 0.2, Math.sin(a) * 1.15])); b.ring("grey", 0.66, 0.03, 0, 0.02, 0, { rx: Q }); }); for (let i = 0; i < 5; i++) b.at(s * (0.55 + (i % 2) * 0.28), -2.45, e * (0.25 + i * 0.17), { rx: Math.PI, rz: s * 0.35 }, () => b.spin("foil", [[0.03, 0], [0.04, 0.1], [0.11, 0.4], [0.1, 0.4], [0.03, 0.1]], 0, 0, 0, { seg: 16 })); }
  b.tube("white", 0.3, 0.1, 0, -2.36, 0).dish("white", 0.34, 0.1, 0, -2.52, 0, { rx: Math.PI }).box("dark", 0.5, 0.3, 0.3, 0.9, -2.4, 0);
  b.at(0, 2.3, 0, {}, () => { b.spin("dark", [[0.09, 0], [0.12, 0.2], [0.34, 0.66], [0.3, 0.66], [0.09, 0.24]], 0, 0, 0).ring("alu", 0.6, 0.05, 0, 0.03, 0, { rx: Q }); for (const x of [-1, 1]) for (const z of [-1, 1]) thruster(b, x, 0, z, 0, 0); });
  for (const s of [-1, 1]) { b.at(0, 1.0, s * 1.15, { ry: -s * Q }, () => { b.tube("steel", 0.06, 2.1, 1.05, 0, 0, { rz: Q }).rod("steel", 0.03, [1.0, 0, 0], [2.1, 0, 0.9]).rod("steel", 0.03, [1.0, 0, 0], [2.1, 0, -0.9]); b.at(0, 0, 0, { rx: 0.35 * s }, () => wing(b, 2.15, 1, 4, 3.0, 2.7, "cells")); }); }
}
/** China's Tiangong: Tianhe down the middle, two labs making the crossbar of a T, and wings 55 m tip to tip. Forward is +z, Earth is down. */
export function tiangong(b: Build) {
  /** A pressurised hull along z, from `a` to `e`, with soft shoulders, handrails and a belt of small boxes. */
  const hull = (r: number, a: number, e: number, k: Mat = "white") => { const l = e - a; b.tube(k, r, l, 0, 0, (a + e) / 2, { rx: Q, u: 3, v: Math.max(1, Math.round(l / 3)) }); for (const z of [a, e]) b.ring("grey", r * 1.005, 0.05, 0, 0, z); for (let z = a + 1.2; z < e - 0.6; z += 1.5) b.ring("alu", r * 1.003, 0.025, 0, 0, z); ring(4, (q) => { const q2 = q + 0.62; b.rod("yellow", 0.025, [Math.cos(q2) * (r + 0.1), Math.sin(q2) * (r + 0.1), a + 0.4], [Math.cos(q2) * (r + 0.1), Math.sin(q2) * (r + 0.1), e - 0.4]); for (let z = a + 0.5; z < e; z += 1.1) b.rod("grey", 0.02, [Math.cos(q2) * r, Math.sin(q2) * r, z], [Math.cos(q2) * (r + 0.11), Math.sin(q2) * (r + 0.11), z]); }); };
  const taper = (k: Mat, r0: number, r1: number, a: number, e: number) => b.tube(k, r0, e - a, 0, 0, (a + e) / 2, { rx: Q, r2: r1, u: 3 });
  const port = (x: number, y: number, z: number, o: { rx?: number; rz?: number }) => b.at(x, y, z, o, () => b.tube("grey", 0.78, 0.5, 0, 0.2, 0).ring("steel", 0.62, 0.09, 0, 0.48, 0, { rx: Q }).tube("dark", 0.5, 0.04, 0, 0.47, 0)); void port;
  const roll = (s: number, w: number, l: number, n: number) => { b.box("alu", w + 0.3, 0.3, 0.5, 0, 0, s * 0.2); for (const e of [-1, 1]) for (let i = 0; i < n; i++) b.add("cells", new THREE.BoxGeometry(w / 2 - 0.15, 0.02, l / n - 0.04), e * (w / 4 + 0.05), 0.02, s * (0.5 + (i + 0.5) * (l / n)), { u: 2, v: 2 }).box("foil", w / 2 - 0.15, 0.012, l / n - 0.04, e * (w / 4 + 0.05), -0.02, s * (0.5 + (i + 0.5) * (l / n))); b.box("truss", 0.22, 0.22, l, 0, 0, s * (0.5 + l / 2), { v: l / 2 }).box("alu", w + 0.2, 0.16, 0.2, 0, 0, s * (l + 0.6)); };
  // Tianhe: the wide living quarters, the narrow work end, then the ball where everything joins.
  hull(2.1, -9.6, -2.2); taper("white", 1.4, 2.1, -2.2, -1.2); b.at(0, 0, 0, {}, () => hull(1.4, -1.2, 3.9)); b.ball("white", 1.55, 0, 0, 5.2).ring("grey", 1.56, 0.05, 0, 0, 5.2, { rx: Q }); ring(4, (a) => b.at(0, 0, 5.2, { rz: a }, () => b.tube("grey", 0.85, 0.5, 0, 1.55, 0))); b.at(0, 0, 5.2, { rx: Q }, () => b.tube("grey", 0.85, 0.6, 0, 1.55, 0));
  b.tube("grey", 1.5, 0.7, 0, 0, -9.95, { rx: Q }); for (const s of [-1, 1]) thruster(b, s * 1.7, 0, -9.9, -Q, 0, 0.22);
  b.box("red", 0.02, 0.9, 1.4, 2.11, 0.5, -6).box("yellow", 0.03, 0.2, 0.2, 2.11, 0.75, -5.5).box("red", 0.02, 0.9, 1.4, -2.11, 0.5, -6).box("yellow", 0.03, 0.2, 0.2, -2.11, 0.75, -6.5);
  for (const s of [-1, 1]) { b.rod("steel", 0.12, [s * 1.4, 0.3, 1.6], [s * 2.9, 0.3, 1.6]); b.at(s * 2.9, 0.3, 1.6, { ry: s * Q, rx: 0.15 }, () => roll(1, 3.0, 10, 16)); }
  for (const y of [1, -1]) b.rod("grey", 0.04, [0, 2.0 * y, -7.5], [0, 3.5 * y, -8]).at(0, 3.5 * y, -8, { rx: y > 0 ? 0 : Math.PI }, () => b.dish("white", 0.6, 0.18, 0, 0, 0).rod("grey", 0.02, [0, 0, 0], [0, 0.45, 0]));
  // Wentian and Mengtian, the two labs, 18 m each, with the big wings turning at their far ends.
  for (const s of [-1, 1]) b.at(0, 0, 5.2, { ry: s * Q }, () => { taper("white", 1.3, 2.1, 1.9, 2.8); hull(2.1, 2.8, 10.6); taper("white", 2.1, 1.5, 10.6, 11.5); hull(1.5, 11.5, 14.6); b.box("truss", 2.1, 2.1, 4.4, 0, 0, 16.8, { u: 1, v: 2 }); b.tube("foil", 0.9, 3.4, 0, 0, 16.4, { rx: Q }).tube("grey", 1.1, 0.5, 0, 0, 19, { rx: Q }); for (const q of [-1, 1]) b.at(0, 0, 19.6, { ry: q * Q, rz: 0.25 }, () => { b.rod("steel", 0.14, [0, 0, 0], [0, 0, 2.2]); b.at(0, 0, 2.2, {}, () => roll(1, 4.4, 24.4, 34)); });
    for (let i = 0; i < 9; i++) b.box(i % 3 ? "white" : "foil", 0.6, 0.24, 0.62, -0.8 + (i % 3) * 0.8, 2.12, 4 + Math.floor(i / 3) * 1.6); b.box("grey", 2.4, 0.1, 3.2, 0, -2.3, 8); });
  // The robot arm, 10 m long, bent at the elbow.
  b.ball("white", 0.28, 0.9, 1.5, 2.9).rod("white", 0.19, [0.9, 1.6, 2.9], [2.4, 4.4, 5.0]).ball("grey", 0.3, 2.4, 4.4, 5.0).rod("white", 0.19, [2.4, 4.4, 5.0], [5.4, 3.0, 7.6]).ball("grey", 0.26, 5.4, 3.0, 7.6).tube("dark", 0.24, 0.5, 5.6, 2.8, 7.8, { rx: 0.8, rz: -0.6 });
  // Shenzhou, which brings the crew, in front and below; Tianzhou, the cargo ship, behind.
  const shenzhou = () => { b.tube("greyGreen", 1.12, 2.4, 0, 1.6, 0, { r2: 0.9 }).tube("grey", 1.26, 2.1, 0, 3.9, 0, { r2: 1.12 }).tube("white", 1.25, 2.9, 0, 6.3, 0, { v: 2 }).tube("grey", 1.4, 0.4, 0, 7.9, 0, { r2: 1.25 }); b.spin("dark", [[0.1, 7.9], [0.34, 8.5], [0.3, 8.5], [0.08, 8.0]], 0, 0, 0); for (const s of [-1, 1]) b.at(0, 6.4, 0, { ry: 0 }, () => { b.rod("steel", 0.05, [s * 1.2, 0, 0], [s * 1.9, 0, 0]); b.at(0, 0, 0, { rx: Q }, () => wing(b, s * 1.9, s, 4, 1.7, 2.0, "cellsBlue")); }); };
  b.at(0, 0, 6.9, { rx: Q }, shenzhou); b.at(0, -1.6, 5.2, { rx: Math.PI }, shenzhou);
  b.at(0, 0, -10.2, { rx: -Q }, () => { b.tube("white", 1.67, 6.2, 0, 3.8, 0, { u: 3, v: 2 }).tube("grey", 1.0, 0.8, 0, 0.4, 0, { r2: 1.6 }).tube("white", 1.4, 2.8, 0, 8.3, 0).ring("grey", 1.68, 0.05, 0, 6.9, 0, { rx: Q }); ring(4, (a) => thruster(b, Math.cos(a) * 0.8, 9.7, Math.sin(a) * 0.8, 0, 0, 0.2)); for (const s of [-1, 1]) { b.rod("steel", 0.05, [s * 1.4, 8.2, 0], [s * 2.1, 8.2, 0]); b.at(0, 8.2, 0, { rx: Q }, () => wing(b, s * 2.1, s, 3, 1.9, 2.4, "cells")); } });
}
/** New Horizons: a gold wedge the size of a piano under a 2.1 m dish, with its nuclear battery out on one corner. Dish is up. */
export function newHorizons(b: Build) {
  const tri = [[-1.02, -0.5], [-0.62, -1.02], [0.3, -0.92], [1.0, -0.3], [1.0, 0.3], [0.3, 0.92], [-0.62, 1.02], [-1.02, 0.5]] as [number, number][];
  b.flat("foil", tri, 0.68, 0, 0.68, 0, { rx: Q }); b.flat("foil", tri.map(([x, z]) => [x * 1.02, z * 1.02]), 0.05, 0, 0.72, 0, { rx: Q }); b.flat("grey", tri.map(([x, z]) => [x * 1.02, z * 1.02]), 0.04, 0, 0.03, 0, { rx: Q });
  for (const [x, z] of tri) b.rod("kapton", 0.016, [x, 0.02, z], [x, 0.7, z]);
  // The dish, a smaller one, and a small aerial, stacked one in front of the other.
  ring(6, (a) => b.rod("grey", 0.022, [Math.cos(a) * 0.5, 0.7, Math.sin(a) * 0.5], [Math.cos(a) * 0.42, 0.98, Math.sin(a) * 0.42])); b.tube("grey", 0.45, 0.14, 0, 0.88, 0); b.dish("white", 1.05, 0.34, 0, 0.94, 0); ring(3, (a) => b.rod("grey", 0.014, [Math.cos(a) * 0.9, 1.19, Math.sin(a) * 0.9], [Math.cos(a) * 0.14, 1.66, Math.sin(a) * 0.14])); b.tube("white", 0.16, 0.06, 0, 1.68, 0).dish("white", 0.16, 0.05, 0, 1.72, 0).tube("grey", 0.025, 0.2, 0, 1.84, 0).tube("white", 0.06, 0.1, 0, 1.98, 0).tube("grey", 0.02, 0.24, 0, 1.06, 0);
  // The plutonium battery that has kept it alive since 2006.
  b.at(1.0, 0.36, 0, { rz: -Q }, () => { b.tube("grey", 0.2, 0.22, 0, 0.1, 0, { r2: 0.13 }).tube("dark", 0.14, 1.1, 0, 0.78, 0).tube("grey", 0.17, 0.05, 0, 0.24, 0).tube("grey", 0.17, 0.05, 0, 1.34, 0); ring(8, (a) => b.box("dark", 0.26, 1.04, 0.012, Math.cos(a) * 0.25, 0.78, Math.sin(a) * 0.25, { ry: -a })); });
  // Cameras and sensors: LORRI, the long-range eye, Ralph, Alice and the two that taste the solar wind.
  b.at(-0.2, 0.36, 1.0, { rx: Q }, () => b.tube("foil", 0.17, 0.5, 0, 0.2, 0).tube("black", 0.14, 0.02, 0, 0.46, 0).ring("grey", 0.155, 0.018, 0, 0.455, 0, { rx: Q })); b.box("kapton", 0.4, 0.36, 0.34, -1.12, 0.38, 0.12).tube("black", 0.08, 0.1, -1.34, 0.4, 0.12, { rz: Q }).box("grey", 0.3, 0.2, 0.16, -1.08, 0.3, -0.28).tube("black", 0.04, 0.06, -1.25, 0.3, -0.28, { rz: Q });
  b.at(-0.72, 0.72, -0.84, {}, () => b.tube("white", 0.13, 0.26, 0, 0.13, 0).ring("steel", 0.13, 0.014, 0, 0.26, 0, { rx: Q })); b.rod("grey", 0.03, [-0.8, 0.68, 0.84], [-1.0, 1.0, 1.0]).box("foil", 0.2, 0.16, 0.22, -1.02, 1.06, 1.02);
  for (const [x, z, r] of [[0.8, 0.62, 1], [0.8, -0.62, -1], [-0.9, 0.9, 1], [-0.9, -0.9, -1]] as const) { b.box("grey", 0.12, 0.1, 0.12, x, 0.62, z); thruster(b, x, 0.62, z + r * 0.06, r * Q, 0, 0.03); thruster(b, x, 0.67, z, 0, 0, 0.03); }
  b.tube("dark", 0.24, 0.06, 0, -0.02, 0).ring("alu", 0.46, 0.03, 0, -0.01, 0, { rx: Q }); for (const s of [-1, 1]) b.box("dark", 0.5, 0.4, 0.012, 0.15 * s, 0.34, s * 0.99, { ry: -0.11 * s });
}
/** Psyche: a van-sized body between two cross-shaped wings, each five panels. 24.8 m tip to tip. Dish looks along +z. */
export function psyche(b: Build) {
  wrap(b, "kapton", 2.3, 3.1, 2.4); b.box("white", 2.34, 2.3, 0.04, 0, 0, -1.21); for (let i = 0; i < 5; i++) b.box("steel", 2.1, 0.38, 0.02, 0, -0.9 + i * 0.45, -1.24);
  b.at(0, 0.2, 1.22, { rx: Q }, () => { b.tube("grey", 0.3, 0.2, 0, 0.08, 0).dish("white", 1.0, 0.3, 0, 0.16, 0); ring(3, (a) => b.rod("grey", 0.02, [Math.cos(a) * 0.8, 0.36, Math.sin(a) * 0.8], [Math.cos(a) * 0.1, 0.9, Math.sin(a) * 0.1])); b.tube("white", 0.14, 0.05, 0, 0.92, 0); });
  // Four Hall thrusters glowing blue, two on each side of the tail.
  for (const s of [-1, 1]) for (const z of [-0.5, 0.5]) b.at(s * 0.85, -1.58, z, { rx: Math.PI, rz: s * 0.25 }, () => b.tube("grey", 0.16, 0.14, 0, 0.05, 0).ring("steel", 0.12, 0.02, 0, 0.13, 0, { rx: Q }).ring("glowBlue", 0.075, 0.018, 0, 0.13, 0, { rx: Q }));
  // Two 2 m booms: one holds the gamma-ray detector, one the magnetometers.
  b.rod("dark", 0.045, [-0.7, 1.5, -0.6], [-1.0, 3.6, -0.9]).box("foil", 0.34, 0.42, 0.3, -1.02, 3.72, -0.92).rod("dark", 0.045, [0.7, 1.5, -0.6], [1.0, 3.6, -0.9]).box("white", 0.2, 0.2, 0.2, 1.02, 3.7, -0.92).box("white", 0.18, 0.18, 0.18, 0.88, 2.8, -0.78);
  for (const x of [-0.35, 0.35]) b.tube("black", 0.14, 0.42, x, 1.74, 0.5).ring("grey", 0.145, 0.016, x, 1.95, 0.5, { rx: Q }); b.tube("white", 0.12, 0.5, 0, 1.78, -0.1).ball("lens", 0.1, 0, 2.04, -0.1);
  for (const s of [-1, 1]) { b.tube("steel", 0.07, 1.9, s * 2.05, 0, 0, { rz: Q }).tube("grey", 0.16, 0.24, s * 1.22, 0, 0, { rz: Q }); b.at(0, 0, 0, { rx: Q }, () => { wing(b, s * 3.0, s, 4, 2.3, 2.35, "cells"); for (const q of [-1, 1]) b.at(s * 6.51, 0, q * 2.45, {}, () => { b.add("cells", new THREE.BoxGeometry(2.3, 0.03, 2.35), 0, 0.02, 0, { u: 3, v: 3 }).box("grey", 2.3, 0.02, 2.35, 0, -0.015, 0); for (const e of [-1, 1]) b.box("alu", 2.3, 0.06, 0.05, 0, 0, e * 1.175).box("alu", 0.05, 0.06, 2.35, e * 1.15, 0, 0); }); }); }
}
/** Starship, the ship that is meant to go to Mars. Nose is up. 52 m. */
export const starship = (b: Build) => { ship(b, 1.2); };
/** Super Heavy, which lifts it off the ground and then flies home. 72 m. */
export const superHeavy = (b: Build) => { booster(b); };
export const MADE: Record<string, (b: Build) => void> = { starlink, gps, intelsat, tiangong, "new-horizons": newHorizons, psyche, starship, "super-heavy": superHeavy };

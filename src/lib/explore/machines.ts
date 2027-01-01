/** The real machines people have set down on Mars, at their true sizes, from published drawings and photographs. */
import { type Build, Q } from "./shop";

/** One metal wheel with its tread. The axle runs along x. */
const wheel = (b: Build, r: number, wide: number, x: number, y: number, z: number, treads: number, curved = true) => b.at(x, y, z, {}, () => {
  b.tube("alu", r, wide, 0, 0, 0, { rz: Q, open: true, seg: 40 }); b.tube("dark", r * 0.97, wide * 0.99, 0, 0, 0, { rz: Q, open: true, seg: 40 });
  for (const s of [-1, 1]) b.ring("alu", r, r * 0.035, (s * wide) / 2, 0, 0, { ry: Q });
  for (let i = 0; i < treads; i++) { const a = (i / treads) * 6.283; b.at(0, 0, 0, { rx: a }, () => { if (curved) b.cable("alu", r * 0.022, [[-wide / 2, r, -r * 0.05], [0, r, r * 0.05], [wide / 2, r, -r * 0.05]]); else b.box("alu", wide, r * 0.05, r * 0.04, 0, r, 0); }); }
  // Springy spokes, bent the way the real titanium ones are, and the motor in the hub.
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; b.at(0, 0, 0, { rx: a }, () => b.cable("alu", r * 0.045, [[0, r * 0.2, 0], [wide * 0.1, r * 0.55, r * 0.22], [0, r * 0.97, r * 0.05]])); }
  b.tube("grey", r * 0.27, wide * 0.55, 0, 0, 0, { rz: Q }); b.tube("foil", r * 0.2, wide * 0.3, Math.sign(-x) * wide * 0.4, 0, 0, { rz: Q });
});

/** Curiosity and Perseverance share a body the size of a small car: 3 m long, 2.7 m wide, 2.2 m to the eyes. */
export function bigRover(b: Build, percy: boolean) {
  const wr = percy ? 0.263 : 0.25, ww = percy ? 0.33 : 0.4;
  // The frame and the warm box that holds the computers.
  b.box("white", 1.22, 0.42, 1.72, 0, 0.92, 0.06).box("grey", 1.28, 0.05, 1.8, 0, 1.15, 0.06).box("dark", 0.95, 0.08, 1.4, 0, 0.68, 0.06);
  for (const s of [-1, 1]) { b.box("foil", 0.02, 0.26, 1.2, s * 0.62, 0.9, 0.02); for (let i = 0; i < 6; i++) b.box("grey", 0.03, 0.4, 0.035, s * 0.63, 0.92, -0.7 + i * 0.3); b.cable("rope", 0.014, [[s * 0.64, 1.08, -0.75], [s * 0.66, 1.02, -0.2], [s * 0.64, 1.07, 0.4], [s * 0.63, 0.98, 0.86]]); b.cable("kapton", 0.011, [[s * 0.64, 1.04, -0.7], [s * 0.67, 0.96, 0], [s * 0.64, 1.0, 0.8]]); }
  // Deck: hatches, sundial, inlets, antennas and wiring.
  for (const [x, z, w, d] of [[-0.3, -0.35, 0.3, 0.28], [0.1, -0.1, 0.22, 0.2], [0.35, 0.3, 0.26, 0.4], [-0.35, 0.35, 0.34, 0.3]] as const) { b.box("white", w, 0.03, d, x, 1.19, z); for (const q of [-1, 1]) for (const k of [-1, 1]) b.tube("steel", 0.011, 0.014, x + q * (w / 2 - 0.025), 1.21, z + k * (d / 2 - 0.025)); }
  for (let i = 0; i < 3; i++) { b.tube("steel", 0.045, 0.06, 0.02 + i * 0.13, 1.21, -0.56); b.ring("dark", 0.045, 0.006, 0.02 + i * 0.13, 1.24, -0.56, { rx: Q }); }
  b.tube("white", 0.13, 0.28, 0.3, 1.32, 0.78).tube("grey", 0.135, 0.03, 0.3, 1.46, 0.78).tube("white", 0.022, 0.36, -0.42, 1.34, 0.74).box("white", 0.07, 0.012, 0.07, 0.48, 1.2, -0.3).tube("dark", 0.004, 0.06, 0.48, 1.23, -0.3);
  b.at(-0.48, 1.2, 0.42, {}, () => { b.tube("grey", 0.05, 0.16, 0, 0.08, 0).rod("grey", 0.025, [0, 0.16, 0], [0, 0.34, 0.05]); b.add("white", hex(0.16), 0, 0.42, 0.08, { rx: 0.6 }); });
  b.cable("rope", 0.012, [[-0.45, 1.2, 0.35], [-0.2, 1.215, 0.1], [0.05, 1.21, 0.5], [0.28, 1.21, 0.7]]).cable("rope", 0.01, [[0.5, 1.2, -0.55], [0.4, 1.215, -0.1], [0.45, 1.21, 0.5]]);
  // The nuclear battery hanging off the back, with its cooling fins.
  b.at(0, 1.02, 1.28, { rx: 0.52 }, () => { b.tube("white", 0.15, 0.62, 0, 0, 0); b.tube("grey", 0.12, 0.05, 0, 0.33, 0); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; b.box("white", 0.19, 0.58, 0.012, Math.cos(a) * 0.23, 0, Math.sin(a) * 0.23, { ry: -a }); } b.bolts("steel", 10, 0.11, 0.012, 0, 0.36, 0); });
  for (const s of [-1, 1]) { b.box("grey", 0.02, 0.5, 0.62, s * 0.36, 1.05, 1.2, { rx: 0.1 }); b.rod("alu", 0.018, [s * 0.3, 0.8, 0.9], [s * 0.2, 0.86, 1.3]); b.cable("steel", 0.012, [[s * 0.36, 1.25, 1.0], [s * 0.3, 1.3, 0.8], [s * 0.4, 1.2, 0.6]]); }
  // The neck and head. The big eye is the laser; the two square ones are the colour cameras.
  b.at(0.42, 1.17, -0.66, {}, () => {
    b.tube("white", 0.075, 0.16, 0, 0.08, 0).tube("white", 0.052, 0.62, 0, 0.44, 0).tube("grey", 0.07, 0.09, 0, 0.78, 0).cable("rope", 0.012, [[0.06, 0.05, 0.03], [0.065, 0.4, 0.04], [0.05, 0.78, 0.05]]);
    b.tube("grey", 0.012, 0.22, 0.13, 0.36, 0, { rz: Q }).tube("white", 0.018, 0.1, 0.22, 0.36, 0, { rx: Q });
    b.at(0, 0.95, 0, { ry: 0.35, rx: -0.06 }, () => { b.box("white", 0.42, 0.3, 0.3, 0, 0, 0).tube("black", 0.072, 0.04, 0, 0.03, -0.15, { rx: Q }).tube("lens", 0.058, 0.05, 0, 0.03, -0.155, { rx: Q }).ring("white", 0.08, 0.012, 0, 0.03, -0.16); for (const s of [-1, 1]) { b.box("grey", 0.075, 0.075, 0.1, s * 0.15, -0.09, -0.15); b.tube("lens", 0.024, 0.02, s * 0.15, -0.09, -0.205, { rx: Q }); b.box("dark", 0.05, 0.05, 0.07, s * 0.27, -0.1, -0.11); b.tube("lens", 0.014, 0.02, s * 0.27, -0.1, -0.15, { rx: Q }); } b.box("grey", 0.3, 0.02, 0.2, 0, 0.16, 0.01); if (percy) b.tube("dark", 0.006, 0.05, 0.19, 0.06, -0.16, { rx: Q }); });
  });
  // The arm: shoulder, elbow, and a turret full of tools.
  const sh = [-0.42, 0.95, -0.9] as const, el = [-0.34, 1.22, -1.55] as const, wr2 = [0.02, 0.72, -1.92] as const;
  b.tube("grey", 0.1, 0.24, sh[0], sh[1], sh[2]).rod("alu", 0.055, sh, el).tube("grey", 0.085, 0.2, el[0], el[1], el[2], { rz: Q }).rod("alu", 0.045, el, wr2).tube("grey", 0.075, 0.18, wr2[0], wr2[1], wr2[2]);
  b.cable("kapton", 0.014, [[sh[0] + 0.08, sh[1] + 0.08, sh[2]], [-0.28, 1.17, -1.2], [el[0] + 0.1, el[1] + 0.1, el[2]], [-0.1, 1.06, -1.78], [wr2[0], wr2[1] + 0.12, wr2[2]]]);
  b.at(wr2[0], wr2[1] - 0.04, wr2[2] - 0.06, {}, () => { b.tube("steel", 0.15, 0.2, 0, 0, -0.06, { rx: Q }); for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283 + 0.3; b.at(0, 0, -0.06, { rz: a }, () => { b.box(i % 2 ? "white" : "grey", 0.13, 0.17, 0.2, 0, 0.21, 0); b.tube(i === 0 ? "steel" : "dark", i === 0 ? 0.022 : 0.04, i === 0 ? 0.24 : 0.06, 0, 0.21, -0.14, { rx: Q }); b.bolts("steel", 6, 0.05, 0.007, 0, 0.3, 0); }); } });
  // Six wheels on rocking arms, so all of them stay on the ground.
  for (const s of [-1, 1]) {
    const X = s * 1.13, p = [s * 0.74, 0.86, 0.02] as const, bogie = [s * 0.92, 0.7, 0.55] as const, zf = -1.12, zm = 0.02, zb = 1.06;
    b.tube("steel", 0.085, 0.24, s * 0.68, p[1], p[2], { rz: Q }).rod("alu", 0.045, p, [s * 0.94, 0.78, -0.72]).rod("alu", 0.045, [s * 0.94, 0.78, -0.72], [X, 0.72, zf]).rod("alu", 0.045, p, bogie).tube("steel", 0.065, 0.16, bogie[0], bogie[1], bogie[2], { rz: Q }).rod("alu", 0.042, bogie, [s * 0.98, 0.62, zm]).rod("alu", 0.042, bogie, [s * 0.98, 0.72, zb]).rod("alu", 0.042, [s * 0.98, 0.72, zb], [X, 0.74, zb]);
    b.cable("rope", 0.011, [[s * 0.7, 0.92, 0], [s * 0.92, 0.85, -0.5], [X * 0.98, 0.79, zf]]).cable("rope", 0.011, [[s * 0.7, 0.9, 0.05], [s * 0.94, 0.78, 0.6], [X * 0.98, 0.8, zb]]);
    for (const z of [zf, zb]) { b.tube("grey", 0.06, 0.16, X, 0.66, z).rod("alu", 0.032, [X, 0.6, z], [s * 0.94, 0.5, z]).rod("alu", 0.032, [s * 0.94, 0.5, z], [s * 0.94, wr, z]); } b.rod("alu", 0.036, [s * 0.98, 0.62, zm], [s * 0.94, wr, zm]);
    for (const z of [zf, zm, zb]) wheel(b, wr, ww, X, wr, z, percy ? 48 : 24, percy);
  }
  b.rod("alu", 0.03, [-0.68, 1.2, 0.02], [0.68, 1.2, 0.02]);
}
import * as THREE from "three";
const hex = (r: number) => new THREE.CylinderGeometry(r, r, 0.03, 6);

/** Ingenuity: 1.8 kg, and the first thing ever to fly on another planet. Its blades are 1.2 m across. */
export function helicopter(b: Build) {
  b.box("foil", 0.136, 0.17, 0.136, 0, 0.27, 0).box("dark", 0.14, 0.02, 0.14, 0, 0.18, 0).tube("grey", 0.02, 0.2, 0, 0.45, 0).tube("dark", 0.032, 0.05, 0, 0.39, 0).tube("dark", 0.032, 0.05, 0, 0.49, 0);
  for (const [y, a, s] of [[0.4, 0.5, 1], [0.5, 1.9, -1]] as const) b.at(0, y, 0, { ry: a }, () => { for (const k of [-1, 1]) b.at(0, 0, 0, { ry: k > 0 ? 0 : Math.PI }, () => b.flat("black", [[0.04, -0.012], [0.14, -0.035], [0.3, -0.045], [0.52, -0.026], [0.6, -0.01], [0.6, 0.012], [0.5, 0.022], [0.2, 0.03], [0.04, 0.012]], 0.005, 0, 0, 0, { rx: Q + 0.16 * s })); });
  b.box("cells", 0.165, 0.008, 0.425, 0, 0.56, 0).box("grey", 0.17, 0.006, 0.43, 0, 0.553, 0).tube("grey", 0.008, 0.12, 0, 0.62, 0);
  for (const x of [-1, 1]) for (const z of [-1, 1]) { b.rod("dark", 0.006, [x * 0.06, 0.34, z * 0.06], [x * 0.2, 0.15, z * 0.2], 0.0045).rod("dark", 0.0045, [x * 0.2, 0.15, z * 0.2], [x * 0.235, 0.012, z * 0.235], 0.003).tube("dark", 0.016, 0.008, x * 0.235, 0.008, z * 0.235); }
  b.tube("lens", 0.012, 0.01, 0.03, 0.2, -0.07, { rx: Q });
}

/** The landing cocoon Spirit, Opportunity and Pathfinder bounced down in: four petals, opened flat, airbags pulled in. */
export function petals(b: Build, solar: boolean) {
  const r = 0.92, tri = (k: number): [number, number][] => [[-r * k, 0], [r * k, 0], [0, r * 1.62 * k]];
  b.at(0, 0.16, 0, { rx: -Q }, () => b.flat("grey", [[-r, -0.53], [r, -0.53], [0, 1.06]], 0.06));
  for (let i = 0; i < 3; i++) b.at(0, 0.2, 0, { ry: (i * 2 * Math.PI) / 3 + Math.PI }, () => b.at(0, 0, 0.53, { rx: Q - 0.1 }, () => {
    b.flat("grey", tri(1), 0.05, 0, 0, 0); b.flat(solar ? "cellsBlue" : "foil", tri(0.84), 0.012, 0, 0.07, -0.014); for (const s of [-1, 1]) b.rod("alu", 0.018, [s * r * 0.95, 0.02, -0.02], [0, r * 1.58, -0.02]); b.cable("rope", 0.012, [[-0.3, 0.05, -0.03], [-0.1, 0.5, -0.035], [0.05, 1.2, -0.03]]);
    for (let k = 0; k < 5; k++) b.add("airbag", squash(0.25 + 0.06 * Math.sin(k * 2.1), 0.5), -r * 0.8 + k * r * 0.4, r * 1.62 * (1 - Math.abs(k - 2) * 0.42) - 0.02, 0.06, { rx: Q });
  }));
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283 + 0.2; b.add("airbag", squash(0.28 + 0.08 * Math.sin(i * 1.7), 0.4), Math.cos(a) * 1.1, 0.08, Math.sin(a) * 1.1, { ry: i }); }
}
const squash = (r: number, k: number) => { const g = new THREE.SphereGeometry(r, 18, 12), p = g.attributes.position!; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 1 + 0.14 * Math.sin(x * 23 + z * 9) * Math.sin(z * 19 + y * 7); p.setXYZ(i, x * n * 1.2, y * k * n, z * n); } g.computeVertexNormals(); return g; };

/** Spirit and Opportunity: golf-cart sized, with a deck of solar cells shaped like a moth. */
export function twinRover(b: Build) {
  const deck: [number, number][] = [[-0.32, -0.62], [0.32, -0.62], [0.42, -0.3], [0.78, -0.42], [0.84, 0.16], [0.5, 0.3], [0.36, 0.72], [0.12, 0.88], [-0.12, 0.88], [-0.36, 0.72], [-0.5, 0.3], [-0.84, 0.16], [-0.78, -0.42], [-0.42, -0.3]];
  b.box("foil", 0.62, 0.26, 0.9, 0, 0.5, 0.05).box("grey", 0.66, 0.03, 0.94, 0, 0.37, 0.05);
  b.at(0, 0.68, 0, { rx: Q }, () => { b.flat("grey", deck, 0.02); }); b.at(0, 0.685, 0, { rx: Q }, () => b.flat("cells", deck.map(([x, z]) => [x * 0.95, z * 0.95]), 0.008, 0, 0, -0.006, { u: 3, v: 3 }));
  for (let i = 0; i < 11; i++) b.box("grey", 0.012, 0.012, 0.9, -0.3 + i * 0.06, 0.69, 0.1);
  b.tube("white", 0.06, 0.1, 0.15, 0.73, -0.42).tube("white", 0.035, 0.52, 0.15, 1.0, -0.42).tube("grey", 0.05, 0.06, 0.15, 1.27, -0.42);
  b.at(0.15, 1.36, -0.42, { ry: -0.3 }, () => { b.box("white", 0.34, 0.1, 0.1, 0, 0, 0); for (const s of [-1, 1]) { b.box("grey", 0.055, 0.06, 0.09, s * 0.14, 0, -0.06); b.tube("lens", 0.019, 0.02, s * 0.14, 0, -0.11, { rx: Q }); b.tube("lens", 0.013, 0.02, s * 0.07, 0.01, -0.055, { rx: Q }); } });
  b.tube("grey", 0.02, 0.28, -0.3, 0.83, -0.1).tube("white", 0.14, 0.02, -0.3, 0.98, -0.1, { rx: 0.5 }).tube("dark", 0.13, 0.005, -0.3, 0.992, -0.105, { rx: 0.5 }).tube("dark", 0.012, 0.42, 0.34, 0.89, 0.3).box("white", 0.08, 0.02, 0.08, -0.06, 0.7, 0.72).tube("dark", 0.004, 0.06, -0.06, 0.74, 0.72);
  b.rod("alu", 0.02, [-0.15, 0.46, -0.44], [-0.18, 0.58, -0.78]).rod("alu", 0.018, [-0.18, 0.58, -0.78], [0.02, 0.34, -0.94]).tube("steel", 0.055, 0.09, 0.02, 0.3, -0.96).box("grey", 0.07, 0.09, 0.07, 0.1, 0.3, -0.96).tube("dark", 0.03, 0.1, -0.06, 0.28, -0.96);
  for (const s of [-1, 1]) { const X = s * 0.53; b.rod("alu", 0.022, [s * 0.33, 0.45, -0.02], [s * 0.45, 0.4, -0.4]).rod("alu", 0.022, [s * 0.45, 0.4, -0.4], [X, 0.34, -0.62]).rod("alu", 0.022, [s * 0.33, 0.45, -0.02], [s * 0.44, 0.34, 0.3]).rod("alu", 0.02, [s * 0.44, 0.34, 0.3], [s * 0.46, 0.14, 0.0]).rod("alu", 0.02, [s * 0.44, 0.34, 0.3], [X, 0.34, 0.56]); for (const z of [-0.62, 0.56]) b.rod("alu", 0.018, [X, 0.34, z], [X - s * 0.07, 0.13, z]); for (const z of [-0.62, -0.02, 0.56]) wheel(b, 0.131, 0.16, X, 0.131, z, 20, false); }
}
/** Sojourner: the first rover on Mars, no bigger than a microwave oven. */
export function sojourner(b: Build) {
  b.box("foil", 0.3, 0.13, 0.46, 0, 0.18, 0).box("grey", 0.36, 0.015, 0.6, 0, 0.262, 0).box("cellsBlue", 0.345, 0.006, 0.585, 0, 0.272, 0).tube("dark", 0.006, 0.5, -0.14, 0.52, 0.2).tube("grey", 0.03, 0.06, 0, 0.17, 0.27, { rx: Q });
  for (const s of [-1, 1]) { b.rod("alu", 0.012, [s * 0.16, 0.18, 0.05], [s * 0.19, 0.17, -0.2]).rod("alu", 0.012, [s * 0.16, 0.18, 0.05], [s * 0.19, 0.17, 0.2]); for (const z of [-0.22, 0, 0.22]) wheel(b, 0.065, 0.075, s * 0.215, 0.065, z, 14, false); b.tube("lens", 0.012, 0.01, s * 0.06, 0.2, -0.235, { rx: Q }); }
}
/** Pathfinder's camera mast and weather boom, for the middle petal. */
export function pathfinder(b: Build) {
  petals(b, true);
  b.box("foil", 0.62, 0.34, 0.5, 0, 0.4, 0).tube("grey", 0.06, 0.06, 0.1, 0.6, 0).add("truss", new THREE.CylinderGeometry(0.06, 0.06, 0.62, 4, 1, true), 0.1, 0.92, 0, { u: 4, v: 6 }).tube("white", 0.075, 0.18, 0.1, 1.3, 0).tube("lens", 0.018, 0.02, 0.06, 1.3, -0.075, { rx: Q }).tube("lens", 0.018, 0.02, 0.14, 1.3, -0.075, { rx: Q });
  b.tube("white", 0.15, 0.02, -0.22, 0.74, 0.1, { rx: 0.45 }).tube("grey", 0.02, 0.2, -0.22, 0.64, 0.1).tube("grey", 0.01, 1, -0.25, 1.0, -0.2); for (let i = 0; i < 3; i++) b.add("orange", new THREE.ConeGeometry(0.03, 0.1, 10, 1, true), -0.2, 0.85 + i * 0.22, -0.2, { rz: Q });
  b.at(0.2, 0.25, -1.3, { rx: 0.1 }, () => { for (const s of [-1, 1]) b.box("alu", 0.06, 0.02, 1.5, s * 0.17, 0, 0); });
}

/** A round solar wing that opens like a paper fan. */
const fan = (b: Build, r: number, x: number, y: number, z: number, tilt: number) => b.at(x, y, z, { rz: tilt }, () => {
  const n = 10; for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, c = ((i + 1) / n) * 6.283, m = (a + c) / 2, t = Math.sin(Math.PI / n); b.at(0, i % 2 ? 0.012 : 0, 0, { rx: Q }, () => b.flat("cells", [[0, 0], [Math.cos(a) * r, Math.sin(a) * r], [Math.cos(c) * r, Math.sin(c) * r]], 0.008, 0, 0, 0, { u: 2, v: 2 })); b.rod("grey", 0.012, [0, 0.02, 0], [Math.cos(a) * r, 0.02, Math.sin(a) * r]); b.rod("foil", 0.008, [Math.cos(a) * r, 0.01, Math.sin(a) * r], [Math.cos(c) * r, 0.01, Math.sin(c) * r]); void m; void t; }
  b.tube("grey", 0.09, 0.05, 0, 0.02, 0);
});
/** InSight and Phoenix are sisters: a round deck on three legs with two fans of solar cells. */
export function insight(b: Build, polar: boolean) {
  b.tube("foil", 0.76, 0.26, 0, 0.92, 0, { seg: 12 }).tube("white", 0.78, 0.04, 0, 1.07, 0, { seg: 12 }).tube("dark", 0.7, 0.03, 0, 0.77, 0, { seg: 12 });
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; b.tube("dark", 0.05, 0.14, Math.cos(a) * 0.55, 0.7, Math.sin(a) * 0.55, { r2: 0.025 }); }
  for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.283 + Q, X = Math.cos(a), Z = Math.sin(a); b.rod("alu", 0.035, [X * 0.7, 0.9, Z * 0.7], [X * 1.24, 0.1, Z * 1.24]).rod("alu", 0.02, [X * 0.5 - Z * 0.35, 0.78, Z * 0.5 + X * 0.35], [X * 1.1, 0.3, Z * 1.1]).rod("alu", 0.02, [X * 0.5 + Z * 0.35, 0.78, Z * 0.5 - X * 0.35], [X * 1.1, 0.3, Z * 1.1]).spin("alu", [[0.001, 0], [0.15, 0.02], [0.16, 0.07], [0.05, 0.1]], X * 1.24, 0, Z * 1.24); }
  for (const s of [-1, 1]) { b.rod("grey", 0.035, [s * 0.7, 1.0, 0], [s * 1.0, 1.02, 0]); fan(b, 1.07, s * 2.0, 1.02, 0, -s * 0.03); }
  for (const [x, z, w, h, d] of [[-0.3, 0.3, 0.3, 0.2, 0.26], [0.32, 0.3, 0.26, 0.15, 0.3], [0.05, 0.42, 0.18, 0.26, 0.18], [-0.42, -0.1, 0.16, 0.1, 0.2]] as const) b.box(h > 0.18 ? "foil" : "white", w, h, d, x, 1.09 + h / 2, z);
  b.cable("rope", 0.011, [[-0.3, 1.1, 0.2], [0, 1.11, 0.05], [0.3, 1.1, 0.2]]).cable("rope", 0.009, [[-0.4, 1.1, -0.1], [-0.1, 1.11, -0.2], [0.25, 1.1, -0.3]]);
  // The arm, with its scoop, and a flag-sized name plate.
  b.tube("grey", 0.05, 0.16, 0.34, 1.16, -0.4).rod("alu", 0.028, [0.34, 1.22, -0.4], [0.3, 1.66, -1.05]).tube("grey", 0.045, 0.1, 0.3, 1.66, -1.05, { rz: Q }).rod("alu", 0.024, [0.3, 1.66, -1.05], [0.26, 0.95, -1.75]).box("steel", 0.1, 0.12, 0.16, 0.26, 0.88, -1.8, { rx: 0.5 }).box("grey", 0.06, 0.06, 0.08, 0.32, 1.35, -1.4);
  if (polar) { b.tube("white", 0.012, 1.1, -0.2, 1.62, -0.35).ring("white", 0.05, 0.006, -0.2, 2.2, -0.35).tube("white", 0.05, 0.84, 0.0, 1.5, -0.1).box("white", 0.24, 0.12, 0.12, 0, 1.98, -0.1); for (const s of [-1, 1]) b.tube("lens", 0.02, 0.02, s * 0.08, 1.98, -0.165, { rx: Q }); for (let i = 0; i < 4; i++) { b.box("steel", 0.06, 0.05, 0.12, -0.3 + i * 0.09, 1.34, 0.3); b.box("white", 0.07, 0.01, 0.13, -0.3 + i * 0.09, 1.4, 0.32, { rx: -0.8 }); } }
  else { b.tube("white", 0.045, 0.08, -0.15, 1.13, -0.5).tube("white", 0.035, 0.24, -0.42, 1.2, 0.18); }
}
/** InSight's quake detector under its wind dome, and the mole that tried to dig. */
export function quakes(b: Build) {
  b.spin("white", [[0.001, 0.36], [0.1, 0.35], [0.22, 0.29], [0.31, 0.18], [0.34, 0.07], [0.34, 0.05]]).spin("alu", [[0.34, 0.06], [0.36, 0.05], [0.42, 0.012], [0.44, 0.0]]).tube("grey", 0.03, 0.04, 0, 0.37, 0).ring("grey", 0.05, 0.008, 0, 0.42, 0);
  b.cable("foil", 0.02, [[0.3, 0.04, 0.1], [0.7, 0.02, 0.4], [1.0, 0.03, 0.9], [1.1, 0.35, 1.6]]);
  b.at(-1.25, 0, 0.1, {}, () => { b.tube("grey", 0.012, 0.4, -0.12, 0.2, 0).tube("grey", 0.012, 0.4, 0.12, 0.2, 0).box("white", 0.3, 0.05, 0.18, 0, 0.4, 0).tube("steel", 0.014, 0.16, 0.02, 0.06, 0.12, { rx: 0.3 }).cable("foil", 0.012, [[0.1, 0.36, 0], [0.5, 0.05, 0.4], [1.3, 0.03, 0.9]]); for (const s of [-1, 1]) b.box("grey", 0.05, 0.02, 0.26, s * 0.12, 0.01, 0); });
}
/** The Vikings: the first to work on Mars, in 1976. A six-sided body on three legs, 3 m across. */
export function viking(b: Build) {
  const body: [number, number][] = [[-0.62, -0.74], [0.62, -0.74], [0.95, -0.17], [0.34, 0.8], [-0.34, 0.8], [-0.95, -0.17]];
  b.at(0, 0.98, 0, { rx: Q }, () => b.flat("grey", body, 0.46)); b.at(0, 0.99, 0, { rx: Q }, () => b.flat("white", body.map(([x, z]) => [x * 1.02, z * 1.02]), 0.03));
  for (const [x, z] of body) b.tube("alu", 0.03, 0.48, x, 0.75, z);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.283 + Q, X = Math.cos(a), Z = Math.sin(a); b.rod("alu", 0.05, [X * 0.78, 0.88, Z * 0.78], [X * 1.28, 0.1, Z * 1.28]).rod("alu", 0.028, [X * 0.6 - Z * 0.4, 0.56, Z * 0.6 + X * 0.4], [X * 1.16, 0.3, Z * 1.16]).rod("alu", 0.028, [X * 0.6 + Z * 0.4, 0.56, Z * 0.6 - X * 0.4], [X * 1.16, 0.3, Z * 1.16]).spin("alu", [[0.001, 0], [0.14, 0.02], [0.155, 0.08], [0.05, 0.11]], X * 1.28, 0, Z * 1.28); b.at(-X * 0.6, 0.6, -Z * 0.6, {}, () => { for (let k = 0; k < 6; k++) { const q = (k / 6) * 6.283; b.tube("dark", 0.05, 0.16, Math.cos(q) * 0.12, -0.05, Math.sin(q) * 0.12, { r2: 0.03 }); } }); }
  // Wind covers over the two nuclear batteries, fuel tanks on the sides, and the dish that talked to Earth.
  for (const s of [-1, 1]) { b.tube("white", 0.24, 0.3, s * 0.52, 1.15, -0.18).ball("white", 0.24, s * 0.52, 1.3, -0.18, 0, Q).ball("foil", 0.29, s * 1.05, 0.76, 0.36).ring("alu", 0.3, 0.014, s * 1.05, 0.76, 0.36, { rx: Q }); }
  for (const s of [-1, 1]) { b.tube("grey", 0.1, 0.06, s * 0.41, 1.03, -0.56).tube("white", 0.075, 0.5, s * 0.41, 1.28, -0.56).tube("grey", 0.085, 0.08, s * 0.41, 1.55, -0.56).box("black", 0.03, 0.22, 0.03, s * 0.41, 1.38, -0.64); }
  b.tube("alu", 0.03, 0.75, 0.0, 1.38, 0.34).at(0, 1.78, 0.34, { rx: 0.75 }, () => { b.dish("white", 0.38, 0.11, 0, 0, 0).tube("grey", 0.02, 0.2, 0, 0.12, 0).tube("dark", 0.045, 0.03, 0, 0.22, 0); for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.283; b.rod("grey", 0.006, [Math.cos(a) * 0.3, 0.07, Math.sin(a) * 0.3], [0, 0.22, 0]); } });
  b.rod("alu", 0.025, [-0.85, 0.95, -0.1], [-1.5, 1.35, -0.3]).box("white", 0.1, 0.1, 0.06, -1.52, 1.36, -0.3).box("white", 0.24, 0.2, 0.2, 0, 1.1, -0.44).box("dark", 0.14, 0.05, 0.14, 0, 1.22, -0.44);
  // The sampling arm unrolled like a steel tape, out to where it dug.
  b.box("grey", 0.16, 0.14, 0.3, 0.1, 0.92, -0.78).rod("steel", 0.022, [0.1, 0.92, -0.9], [0.14, 0.2, -2.7]).tube("steel", 0.045, 0.26, 0.142, 0.16, -2.8, { rx: 1.2 }).box("steel", 0.06, 0.03, 0.2, 0.145, 0.09, -2.92);
  for (const [x, z, k] of [[-0.25, 0.1, "foil"], [0.3, 0.25, "grey"], [0.05, 0.05, "dark"]] as const) b.box(k, 0.22, 0.1, 0.18, x, 1.04, z); b.cable("rope", 0.013, [[-0.5, 1.02, 0.1], [0, 1.03, 0.3], [0.5, 1.02, 0.2]]).cable("rope", 0.013, [[-0.35, 1.02, -0.5], [0, 1.03, -0.15], [0.35, 1.02, -0.5]]);
  b.box("flag", 0.005, 0.1, 0.17, 0.79, 0.86, 0.28, { ry: 0.55 });
}
/** Zhurong, with four wings of blue cells like a butterfly. */
export function zhurong(b: Build) {
  b.box("foil", 0.86, 0.36, 1.24, 0, 0.66, 0).box("grey", 0.9, 0.04, 1.28, 0, 0.86, 0).tube("lens", 0.13, 0.02, -0.2, 0.89, 0.2).tube("lens", 0.13, 0.02, 0.2, 0.89, 0.2).tube("white", 0.17, 0.05, 0, 1.2, 0.45, { rx: 0.5 }).tube("grey", 0.025, 0.28, 0, 1.02, 0.42);
  for (const s of [-1, 1]) { b.at(s * 0.45, 0.9, -0.3, { rz: s * 0.1, ry: s * 0.25 }, () => b.flat("cellsBlue", [[0, -0.34], [s * 0.95, -0.52], [s * 1.18, -0.1], [s * 1.0, 0.24], [0, 0.3]], 0.02, 0, 0, 0, { rx: Q, u: 2, v: 2 })); b.at(s * 0.45, 0.9, 0.36, { rz: s * 0.06, ry: -s * 0.3 }, () => b.flat("cellsBlue", [[0, -0.26], [s * 0.8, -0.2], [s * 0.98, 0.16], [s * 0.7, 0.46], [0, 0.3]], 0.02, 0, 0, 0, { rx: Q, u: 2, v: 2 })); }
  b.tube("white", 0.045, 0.8, 0.0, 1.28, -0.5).tube("grey", 0.07, 0.08, 0, 1.68, -0.5).box("white", 0.44, 0.12, 0.14, 0, 1.78, -0.5); for (const s of [-1, 1]) { b.box("grey", 0.1, 0.1, 0.12, s * 0.15, 1.78, -0.54); b.tube("lens", 0.034, 0.02, s * 0.15, 1.78, -0.605, { rx: Q }); } b.box("dark", 0.1, 0.07, 0.1, 0, 1.79, -0.55);
  for (const s of [-1, 1]) { const X = s * 0.72; b.rod("alu", 0.032, [s * 0.44, 0.66, 0], [s * 0.6, 0.55, -0.5]).rod("alu", 0.032, [s * 0.6, 0.55, -0.5], [X - s * 0.1, 0.16, -0.72]).rod("alu", 0.032, [s * 0.44, 0.66, 0], [s * 0.58, 0.45, 0.45]).rod("alu", 0.03, [s * 0.58, 0.45, 0.45], [X - s * 0.1, 0.16, 0.02]).rod("alu", 0.03, [s * 0.58, 0.45, 0.45], [X - s * 0.1, 0.16, 0.74]); for (const z of [-0.72, 0.02, 0.74]) wheel(b, 0.15, 0.2, X, 0.15, z, 20, false); }
  b.box("red", 0.16, 0.1, 0.006, 0.28, 0.68, -0.625);
}
/** The platform Zhurong rolled down from. */
export function tianwen(b: Build) {
  b.box("foil", 2.0, 0.7, 2.0, 0, 1.15, 0).box("white", 2.1, 0.05, 2.1, 0, 1.52, 0).tube("dark", 0.28, 0.5, 0, 0.66, 0, { r2: 0.16 });
  for (const x of [-1, 1]) for (const z of [-1, 1]) { b.rod("alu", 0.06, [x * 0.95, 1.35, z * 0.95], [x * 1.75, 0.14, z * 1.75]).rod("alu", 0.035, [x * 1.0, 0.85, z * 0.4], [x * 1.55, 0.45, z * 1.55]).rod("alu", 0.035, [x * 0.4, 0.85, z * 1.0], [x * 1.55, 0.45, z * 1.55]).spin("alu", [[0.001, 0], [0.24, 0.03], [0.26, 0.1], [0.07, 0.14]], x * 1.75, 0, z * 1.75); b.ball("steel", 0.26, x * 0.62, 1.72, z * 0.62); }
  for (const s of [-1, 1]) b.at(s * 0.55, 1.48, -1.0, { rx: -0.52 }, () => { b.box("alu", 0.26, 0.04, 2.9, 0, 0, -1.42); for (let i = 0; i < 12; i++) b.box("grey", 0.24, 0.025, 0.03, 0, 0.03, -0.15 - i * 0.23); }); b.box("red", 0.5, 0.32, 0.01, 0, 1.15, -1.02);
}
/** What the landing left behind: a parachute and its cone-shaped back shell. */
export function chute(b: Build, r: number, stripes: boolean) {
  const g = new THREE.PlaneGeometry(r * 2, r * 2, 34, 34).rotateX(-Q), p = g.attributes.position!, idx: number[] = []; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z) / r; p.setXYZ(i, x * 0.8 + 0.5 * Math.sin(z * 1.1), Math.max(0.04, 0.3 + 0.28 * Math.sin(x * 1.7 + z * 0.6) * Math.sin(z * 1.3 - x * 0.4) + 0.12 * Math.sin(x * 5 + z * 3) - d * 0.28), z * 0.72 + 0.4 * Math.sin(x * 0.9)); } const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const k = [0, 1, 2].every((q) => { const a = ix.getX(i + q), u = (a % 35) / 34 - 0.5, v = Math.floor(a / 35) / 34 - 0.5; return Math.hypot(u, v) < 0.5; }); if (k) idx.push(ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)); } g.setIndex(idx); g.computeVertexNormals();
  g.setIndex(idx); g.computeVertexNormals(); b.add(stripes ? "chute" : "chutePlain", g);
  for (let i = 0; i < 9; i++) b.cable("rope", 0.012, [[r * 0.55, 0.1, -r * 0.4 + i * r * 0.1], [r * 0.95, 0.03, -r * 0.2 + i * r * 0.05 + 0.3 * Math.sin(i)], [r * 1.5, 0.35, 0]]);
  b.at(r * 1.55, 0.72, 0, { rz: 2.5 }, () => { const k = r * 0.27; b.spin("white", [[k, 0], [k * 0.78, k * 0.42], [k * 0.34, k * 0.74], [k * 0.34, k * 0.9], [0.001, k * 0.92]]).spin("kapton", [[k * 0.96, 0.01], [k * 0.74, k * 0.4], [0.001, k * 0.6]]).ring("dark", k, 0.03, 0, 0, 0, { rx: Q }); });
}

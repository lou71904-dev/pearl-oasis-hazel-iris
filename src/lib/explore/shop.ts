/**
 * The workshop: materials and small parts every machine and building is made from. One unit is one metre.
 * Up is y, forward is -z, right is x. Each material carries its own layers: paint, panel lines, rivets, then dust.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type Draw = (g: CanvasRenderingContext2D, n: number) => void;
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pic = (n: number, draw: Draw, colour = true) => { const c = document.createElement("canvas"); c.width = c.height = n; draw(c.getContext("2d")!, n); const t = new THREE.CanvasTexture(c); if (colour) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
/** Blotches, streaks and scratches, laid over whatever is already drawn. */
const worn = (g: CanvasRenderingContext2D, n: number, rgb: string, much: number) => {
  for (let i = 0; i < 70 * much; i++) { const x = rnd() * n, y = rnd() * n, r = n * (0.02 + rnd() * 0.13), q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${rgb},${0.10 + rnd() * 0.14})`); q.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); }
  for (let i = 0; i < 40 * much; i++) { g.strokeStyle = `rgba(${rgb},${rnd() * 0.3})`; g.lineWidth = 0.5 + rnd(); const x = rnd() * n, y = rnd() * n; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * n * 0.16, y + (rnd() - 0.5) * n * 0.16); g.stroke(); }
};
const fill = (g: CanvasRenderingContext2D, n: number, c: string) => { g.fillStyle = c; g.fillRect(0, 0, n, n); };
const panels = (g: CanvasRenderingContext2D, n: number, k: number, line: string, rivet: string) => {
  const s = n / k; g.strokeStyle = line; g.lineWidth = Math.max(1, n / 256);
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { g.strokeRect(i * s, j * s, s, s); g.fillStyle = rivet; for (let q = 0.08; q < 1; q += 0.14) for (const e of [0.05, 0.95]) { g.fillRect((i + q) * s, (j + e) * s, 1.6, 1.6); g.fillRect((i + e) * s, (j + q) * s, 1.6, 1.6); } }
};
export type Mat = "white" | "grey" | "dark" | "black" | "steel" | "alu" | "foil" | "kapton" | "cells" | "cellsBlue" | "tile" | "stain" | "truss" | "trussDark" | "concrete" | "asphalt" | "red" | "orange" | "glass" | "lamp" | "window" | "iron" | "rope" | "cloth" | "airbag" | "stone" | "lens" | "yellow" | "green" | "ice" | "glowBlue" | "flag" | "facade" | "chute" | "chutePlain";
let kit: Record<Mat, THREE.MeshStandardMaterial> | null = null;
/** Dust takes the colour of the world you are on. */
const DUST: Record<string, string> = { mars: "176,104,62", moon: "120,118,114", venus: "150,92,40", titan: "150,104,52", earth: "150,136,112" };
let dustOf = "";
export function mats(world: string): Record<Mat, THREE.MeshStandardMaterial> {
  const d = DUST[world] ?? "150,148,144";
  if (kit && dustOf === d) return kit;
  if (kit) for (const m of Object.values(kit)) { m.map?.dispose(); m.bumpMap?.dispose(); m.dispose(); }
  dustOf = d; seed = 7;
  const M = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.1, vertexColors: true, ...p });
  const painted = (c: string, k: number, much: number, line = "rgba(70,70,74,.55)") => pic(512, (g, n) => { fill(g, n, c); panels(g, n, k, line, "rgba(60,60,64,.5)"); worn(g, n, d, much); });
  const cells = (a: string, b: string, bus: string) => pic(512, (g, n) => { fill(g, n, "#0a0c14"); const k = 6, s = n / k; for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { const q = g.createLinearGradient(i * s, j * s, (i + 1) * s, (j + 1) * s); q.addColorStop(0, a); q.addColorStop(1, b); g.fillStyle = q; const m = 3, e = s * 0.1; g.beginPath(); g.moveTo(i * s + e, j * s + m); g.lineTo((i + 1) * s - e, j * s + m); g.lineTo((i + 1) * s - m, j * s + e); g.lineTo((i + 1) * s - m, (j + 1) * s - e); g.lineTo((i + 1) * s - e, (j + 1) * s - m); g.lineTo(i * s + e, (j + 1) * s - m); g.lineTo(i * s + m, (j + 1) * s - e); g.lineTo(i * s + m, j * s + e); g.fill(); g.strokeStyle = bus; g.lineWidth = 1; for (let q2 = 1; q2 < 9; q2++) { g.beginPath(); g.moveTo(i * s + m, (j + q2 / 9) * s); g.lineTo((i + 1) * s - m, (j + q2 / 9) * s); g.stroke(); } g.lineWidth = 2.4; for (const t of [0.33, 0.67]) { g.beginPath(); g.moveTo((i + t) * s, j * s); g.lineTo((i + t) * s, (j + 1) * s); g.stroke(); } } worn(g, n, d, 1.6); });
  const crinkle = (base: string, h: number, sat: number) => pic(512, (g, n) => { fill(g, n, base); for (let i = 0; i < 1500; i++) { g.fillStyle = `hsla(${h + rnd() * 14},${sat}%,${16 + rnd() * 62}%,.38)`; const x = rnd() * n, y = rnd() * n, r = 8 + rnd() * 26; g.beginPath(); g.moveTo(x, y); for (let q = 0; q < 3; q++) g.lineTo(x + (rnd() - 0.5) * r * 2, y + (rnd() - 0.5) * r * 2); g.fill(); } worn(g, n, d, 0.6); });
  const bumpy = (k: number, lo: number) => pic(256, (g, n) => { fill(g, n, "#808080"); for (let i = 0; i < k; i++) { const v = lo + rnd() * (255 - lo); g.fillStyle = `rgba(${v},${v},${v},.35)`; const x = rnd() * n, y = rnd() * n, r = 3 + rnd() * 16; g.beginPath(); g.moveTo(x, y); for (let q = 0; q < 3; q++) g.lineTo(x + (rnd() - 0.5) * r * 2, y + (rnd() - 0.5) * r * 2); g.fill(); } }, false);
  const lattice = (c: string) => pic(256, (g, n) => { g.clearRect(0, 0, n, n); g.strokeStyle = c; g.lineWidth = 20; g.strokeRect(0, 0, n, n); g.lineWidth = 13; g.beginPath(); g.moveTo(0, 0); g.lineTo(n, n); g.moveTo(n, 0); g.lineTo(0, n); g.stroke(); });
  const grain = (c: string, spread: number, k: number) => pic(512, (g, n) => { fill(g, n, c); for (let i = 0; i < k; i++) { const v = rnd() > 0.5 ? 255 : 0; g.fillStyle = `rgba(${v},${v},${v},${rnd() * spread})`; const r = 1 + rnd() * 4; g.fillRect(rnd() * n, rnd() * n, r, r); } worn(g, n, d, 1); });
  /** Seen from above: cloth panels running out from a vent, with rings of colour. */
  const canopy = (c: string, code: boolean) => pic(1024, (g, n) => { fill(g, n, "#e6dccb"); const R = n / 2, N = 80; g.translate(R, R); for (let i = 0; i < N; i++) { const a = (i / N) * 6.283, b2 = ((i + 1) / N) * 6.283; for (const [r0, r1, k] of [[0.10, 0.34, 1], [0.34, 0.44, 2], [0.50, 0.62, 3], [0.70, 0.97, 4]] as const) { if (code ? Math.sin(i * (1.3 + k) + k * 2.4) < 0.05 : k !== 2 && k !== 4 ? true : false) continue; g.fillStyle = c; g.beginPath(); g.arc(0, 0, r1 * R, a, b2); g.arc(0, 0, r0 * R, b2, a, true); g.fill(); } g.strokeStyle = "rgba(90,70,50,.35)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * R, Math.sin(a) * R); g.stroke(); } g.fillStyle = "#3a2c22"; g.beginPath(); g.arc(0, 0, R * 0.07, 0, 7); g.fill(); g.setTransform(1, 0, 0, 1, 0, 0); worn(g, n, d, 3); });
  const crumple = bumpy(900, 0);
  kit = {
    white: M({ map: painted("#d6d3cb", 3, 1.1), roughness: 0.55 }), grey: M({ map: painted("#8d9096", 4, 1), metalness: 0.35, roughness: 0.5 }), dark: M({ map: painted("#33363c", 4, 1.1, "rgba(0,0,0,.6)"), metalness: 0.3 }), black: M({ color: 0x0d0e11, roughness: 0.42 }),
    steel: M({ map: painted("#c3c8cd", 5, 0.5), metalness: 0.85, roughness: 0.3 }), alu: M({ map: grain("#a9adb2", 0.09, 1600), metalness: 0.7, roughness: 0.42 }),
    foil: M({ map: crinkle("#c58a2c", 32, 78), metalness: 0.8, roughness: 0.34, bumpMap: crumple, bumpScale: 2.4 }), kapton: M({ map: crinkle("#a89f92", 34, 12), metalness: 0.75, roughness: 0.3, bumpMap: crumple, bumpScale: 2.4 }),
    cells: M({ map: cells("#1b2350", "#0c1028", "rgba(190,200,220,.5)"), metalness: 0.3, roughness: 0.26, side: THREE.DoubleSide }), cellsBlue: M({ map: cells("#2a53bd", "#13256a", "rgba(215,225,240,.55)"), metalness: 0.3, roughness: 0.26, side: THREE.DoubleSide }),
    tile: M({ map: pic(512, (g, n) => { fill(g, n, "#08090b"); const s = n / 12; for (let j = -1; j < 15; j++) for (let i = -1; i < 13; i++) { const x = (i + (j % 2 ? 0.5 : 0)) * s, y = j * s * 0.87, v = 20 + rnd() * 18; g.fillStyle = `rgb(${v},${v},${v + 3})`; g.beginPath(); for (let k = 0; k < 6; k++) { const a = (k / 6) * 6.283 + 0.5236; g.lineTo(x + Math.cos(a) * s * 0.55, y + Math.sin(a) * s * 0.55); } g.fill(); } }), roughness: 0.75 }),
    stain: M({ map: pic(1024, (g, n) => { fill(g, n, "#c9cdd1"); for (let j = 0; j < 10; j++) { const y = (j * n) / 10, v = 196 + rnd() * 26; g.fillStyle = `rgba(${v},${v + 2},${v + 5},.7)`; g.fillRect(0, y, n, n / 10); g.fillStyle = "rgba(70,72,78,.6)"; g.fillRect(0, y, n, 2.4); g.fillStyle = "rgba(60,62,68,.35)"; for (let i = 0; i < n; i += 9) g.fillRect(i, y + 5, 2, 2); } for (let i = 0; i < 12; i++) { const x = rnd() * n, y = Math.floor(rnd() * 10) * (n / 10); g.fillStyle = "rgba(70,72,78,.5)"; g.fillRect(x, y, 2, n / 10); } for (let i = 0; i < 60; i++) { const x = rnd() * n, y = rnd() * n, l = 40 + rnd() * 240, q = g.createLinearGradient(0, y, 0, y + l); q.addColorStop(0, "rgba(120,104,84,.22)"); q.addColorStop(1, "rgba(120,104,84,0)"); g.fillStyle = q; g.fillRect(x, y, 2 + rnd() * 9, l); } }), metalness: 0.88, roughness: 0.27 }),
    truss: M({ map: lattice("#b9bdc2"), alphaTest: 0.35, side: THREE.DoubleSide, metalness: 0.4 }), trussDark: M({ map: lattice("#4a4038"), alphaTest: 0.35, side: THREE.DoubleSide, metalness: 0.35 }),
    concrete: M({ map: pic(512, (g, n) => { fill(g, n, "#a39f97"); g.strokeStyle = "rgba(60,58,54,.5)"; g.lineWidth = 2; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo((i * n) / 4, 0); g.lineTo((i * n) / 4, n); g.moveTo(0, (i * n) / 4); g.lineTo(n, (i * n) / 4); g.stroke(); } worn(g, n, "60,56,50", 1.6); worn(g, n, d, 1); }), roughness: 0.92, metalness: 0 }), asphalt: M({ map: grain("#3e3e40", 0.14, 5000), roughness: 0.95, metalness: 0 }),
    red: M({ map: painted("#b3281c", 3, 1) }), orange: M({ map: painted("#d4621c", 3, 1) }), yellow: M({ map: painted("#dcb02a", 3, 1) }), green: M({ color: 0x2f7a34, roughness: 0.85 }),
    glass: M({ color: 0xa8dcf0, transparent: true, opacity: 0.24, roughness: 0.05, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false }), lamp: M({ color: 0xfff2cf, emissive: 0xffdf9a, emissiveIntensity: 1.6 }), window: M({ color: 0x2c2410, emissive: 0xffc56a, emissiveIntensity: 0.9, roughness: 0.2 }), glowBlue: M({ color: 0x0a3040, emissive: 0x35e0ff, emissiveIntensity: 1.5 }),
    iron: M({ map: grain("#6e5240", 0.1, 2200), metalness: 0.35, roughness: 0.68 }), rope: M({ color: 0x26241f, roughness: 0.9 }), cloth: M({ color: 0xe8ddc8, roughness: 0.95, side: THREE.DoubleSide }), airbag: M({ map: grain("#cdbda4", 0.08, 1500), roughness: 0.95, bumpMap: bumpy(160, 40), bumpScale: 3 }),
    stone: M({ map: pic(512, (g, n) => { fill(g, n, "#b59a6c"); const r = 16, h = n / r; for (let j = 0; j < r; j++) for (let x = (j % 2) * -24; x < n; ) { const w = 34 + rnd() * 42, v = rnd() * 36 - 18; g.fillStyle = `rgb(${181 + v},${152 + v},${106 + v * 0.8})`; g.fillRect(x + 1, j * h + 1, w - 2, h - 2); g.fillStyle = "rgba(60,44,22,.45)"; g.fillRect(x, j * h + h - 3, w, 3); x += w; } worn(g, n, "90,70,40", 1.4); }), roughness: 0.96, metalness: 0 }),
    lens: M({ color: 0x0a1222, roughness: 0.06, metalness: 0.6 }), ice: M({ color: 0xcfeaf6, roughness: 0.18, transparent: true, opacity: 0.85 }),
    flag: M({ map: pic(512, (g, n) => { for (let i = 0; i < 13; i++) { g.fillStyle = i % 2 ? "#f2efe8" : "#a8202c"; g.fillRect(0, (i * n) / 13, n, n / 13 + 1); } g.fillStyle = "#22305e"; g.fillRect(0, 0, n * 0.4, (n * 7) / 13); g.fillStyle = "#fff"; for (let j = 0; j < 9; j++) for (let i = 0; i < (j % 2 ? 5 : 6); i++) { g.beginPath(); g.arc(n * (0.035 + i * 0.066 + (j % 2 ? 0.033 : 0)), n * (0.035 + j * 0.058), n * 0.011, 0, 7); g.fill(); } }), side: THREE.DoubleSide, roughness: 0.9 }),
    chute: M({ map: canopy("#d8642a", true), side: THREE.DoubleSide, roughness: 0.95 }), chutePlain: M({ map: canopy("#d8642a", false), side: THREE.DoubleSide, roughness: 0.95 }),
    facade: M({ map: painted("#cfd3d6", 8, 0.6), roughness: 0.6, metalness: 0.25 }),
  };
  return kit;
}

const Q = Math.PI / 2, E = new THREE.Euler(), K = new THREE.Quaternion(), P = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), M4 = new THREE.Matrix4();
type Opt = { rx?: number; ry?: number; rz?: number; u?: number; v?: number };
/** Undersides and the lowest parts see less sky, so they sit in soft shade. */
const shaded = (g: THREE.BufferGeometry, top: number) => { const p = g.attributes.position!, n = g.attributes.normal!, c = new Float32Array(p.count * 3), low = Math.min(top * 0.5, 1.6); for (let i = 0; i < p.count; i++) { const up = n.getY(i), h = Math.min(1, Math.max(0, p.getY(i) / low)), v = (0.62 + 0.38 * Math.min(1, up + 1)) * (0.72 + 0.28 * h); c[i * 3] = v; c[i * 3 + 1] = v * (0.985 + 0.015 * h); c[i * 3 + 2] = v * (0.97 + 0.03 * h); } g.setAttribute("color", new THREE.BufferAttribute(c, 3)); return g; };
/** Put parts together, then hand back one object with one mesh per material. */
export class Build {
  private by = new Map<Mat, THREE.BufferGeometry[]>(); private stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  /** Everything added inside `fn` sits in its own frame. */
  at(x: number, y: number, z: number, o: Opt, fn: () => void) { const m = new THREE.Matrix4().compose(P.set(x, y, z), K.setFromEuler(E.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)), ONE); this.stack.push(this.stack[this.stack.length - 1]!.clone().multiply(m)); fn(); this.stack.pop(); return this; }
  add(k: Mat, g: THREE.BufferGeometry, x = 0, y = 0, z = 0, o: Opt = {}) {
    let q = g.index ? g.toNonIndexed() : g; if (q !== g) g.dispose();
    if (!q.attributes.uv) q.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(q.attributes.position!.count * 2), 2)); if (!q.attributes.normal) q.computeVertexNormals();
    for (const n of Object.keys(q.attributes)) if (!["position", "normal", "uv"].includes(n)) q.deleteAttribute(n);
    const t = q.attributes.uv!; if (o.u || o.v) for (let i = 0; i < t.count; i++) t.setXY(i, t.getX(i) * (o.u ?? 1), t.getY(i) * (o.v ?? 1));
    q = q.applyMatrix4(M4.compose(P.set(x, y, z), K.setFromEuler(E.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)), ONE)).applyMatrix4(this.stack[this.stack.length - 1]!);
    const l = this.by.get(k); if (l) l.push(q); else this.by.set(k, [q]); return this;
  }
  /** A box with softened edges: real metal never has a razor corner. */
  box(k: Mat, w: number, h: number, d: number, x = 0, y = 0, z = 0, o: Opt = {}) {
    const b = Math.min(w, h, d) * 0.08, s = new THREE.Shape(), W = w / 2 - b, H = h / 2 - b; s.moveTo(-W, -H); s.lineTo(W, -H); s.lineTo(W, H); s.lineTo(-W, H); s.closePath();
    if (Math.min(w, h, d) < 0.02) return this.add(k, new THREE.BoxGeometry(w, h, d), x, y, z, o);
    const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2 }); g.translate(0, 0, -(d - 2 * b) / 2);
    // Wrap the picture at a steady size, whichever way a face looks.
    const p = g.attributes.position!, n = g.attributes.normal!, uv = g.attributes.uv!, S = 1 / Math.max(w, h, d); for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); if (ax > ay && ax > az) uv.setXY(i, p.getZ(i) * S + 0.5, p.getY(i) * S + 0.5); else if (ay > az) uv.setXY(i, p.getX(i) * S + 0.5, p.getZ(i) * S + 0.5); else uv.setXY(i, p.getX(i) * S + 0.5, p.getY(i) * S + 0.5); }
    return this.add(k, g, x, y, z, o);
  }
  tube(k: Mat, r: number, l: number, x = 0, y = 0, z = 0, o: Opt & { r2?: number; seg?: number; open?: boolean } = {}) { return this.add(k, new THREE.CylinderGeometry(o.r2 ?? r, r, l, o.seg ?? (r > 1 ? 48 : r > 0.15 ? 28 : 12), 1, o.open), x, y, z, o); }
  ball(k: Mat, r: number, x = 0, y = 0, z = 0, from = 0, to = Math.PI, o: Opt = {}) { return this.add(k, new THREE.SphereGeometry(r, r > 1 ? 48 : 20, r > 1 ? 28 : 12, 0, Math.PI * 2, from, to - from), x, y, z, o); }
  ring(k: Mat, r: number, t: number, x = 0, y = 0, z = 0, o: Opt = {}) { return this.add(k, new THREE.TorusGeometry(r, t, 10, r > 1 ? 64 : 28), x, y, z, o); }
  spin(k: Mat, pts: [number, number][], x = 0, y = 0, z = 0, o: Opt & { seg?: number } = {}) { return this.add(k, new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(...p)), o.seg ?? 48), x, y, z, o); }
  flat(k: Mat, pts: [number, number][], deep: number, x = 0, y = 0, z = 0, o: Opt = {}) { const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map((p) => new THREE.Vector2(...p))), { depth: deep, bevelEnabled: false }); return this.add(k, g, x, y, z, o); }
  /** A strut from one point to another. */
  rod(k: Mat, r: number, a: readonly [number, number, number], b: readonly [number, number, number], r2 = r) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), l = d.length(), g = new THREE.CylinderGeometry(r2, r, l, r > 0.2 ? 20 : 9); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); return this.add(k, g, ...(A.add(B).multiplyScalar(0.5).toArray() as [number, number, number])); }
  /** A cable that hangs or bends through points. */
  cable(k: Mat, r: number, pts: (readonly [number, number, number])[]) { return this.add(k, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), pts.length * 7, r, 6)); }
  /** A dish, open side up. */
  dish(k: Mat, r: number, deep: number, x: number, y: number, z: number, o: Opt = {}) { const p: [number, number][] = []; for (let i = 0; i <= 12; i++) { const t = (i / 12) * r; p.push([Math.max(1e-4, t), (t / r) ** 2 * deep]); } for (let i = 12; i >= 0; i--) { const t = (i / 12) * r; p.push([Math.max(1e-4, t), (t / r) ** 2 * deep - r * 0.03]); } return this.spin(k, p, x, y, z, o); }
  /** Fixings in a circle. */
  bolts(k: Mat, n: number, r: number, s: number, x: number, y: number, z: number, o: Opt = {}) { return this.at(x, y, z, o, () => { for (let i = 0; i < n; i++) { const a = (i / n) * 6.283; this.add(k, new THREE.CylinderGeometry(s, s, s, 6), Math.cos(a) * r, 0, Math.sin(a) * r); } }); }
  done(world: string) { const m = mats(world), g = new THREE.Group(); let top = 0.5; for (const l of this.by.values()) for (const q of l) { q.computeBoundingBox(); top = Math.max(top, q.boundingBox!.max.y); } for (const [k, l] of this.by) { const mesh = new THREE.Mesh(shaded(mergeGeometries(l)!, top), m[k]); l.forEach((q) => q.dispose()); if (k === "glass") mesh.renderOrder = 6; g.add(mesh); } this.by.clear(); return g; }
}
export { Q };

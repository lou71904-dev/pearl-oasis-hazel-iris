/**
 * The detailed layer beside the road: glass domes with parks and homes inside, a raised train line with
 * trains on it, trees and planters, lamp posts, screens, gantries, a glass tunnel and rock towers.
 * Everything is modelled here in code. Repeated pieces are instanced, so a phone can carry it.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { ArtLook } from "./spikeArt";
import type { Keepout } from "./spikeCity";

type RGB = [number, number, number];
export type RoadPoint = { x: number; y: number; z: number; nx: number; nz: number; hw: number };
type Mat = "solid" | "leaf" | "glow" | "glass" | "rock" | "screen";
type Spot = { x: number; y: number; z: number; ry?: number; s?: number; sy?: number };

const TAU = Math.PI * 2;
const mulberry = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const lin = (n: number, k = 1): RGB => {
  const c = new THREE.Color(n);
  return [c.r * k, c.g * k, c.b * k];
};
const WHITE = lin(0xece8e0), CONCRETE = lin(0xa89c90), STEEL = lin(0x5c6068), DARK = lin(0x24262c), WINDOW = lin(0x20303e);

/** Collects shaped pieces, one merged mesh per material. */
class Build {
  parts: Partial<Record<Mat, THREE.BufferGeometry[]>> = {};
  /** shade(y) darkens the foot of things, which stands in for contact shadow. */
  add(mat: Mat, g: THREE.BufferGeometry, col: RGB, m?: THREE.Matrix4, shade?: (x: number, y: number, z: number) => number) {
    if (g.index) g = g.toNonIndexed();
    if (m) g.applyMatrix4(m);
    const p = g.getAttribute("position");
    const c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const k = shade ? shade(p.getX(i), p.getY(i), p.getZ(i)) : 1;
      c.set([col[0] * k, col[1] * k, col[2] * k], i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    if (!g.getAttribute("uv")) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(p.count * 2), 2));
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv", "color"].includes(k)) g.deleteAttribute(k);
    (this.parts[mat] ??= []).push(g);
    return this;
  }
  box(mat: Mat, x: number, y: number, z: number, w: number, h: number, d: number, col: RGB, ry = 0) {
    return this.add(mat, new THREE.BoxGeometry(w, h, d), col, place(x, y, z, ry));
  }
  tube(mat: Mat, a: THREE.Vector3, b: THREE.Vector3, r: number, col: RGB, sides = 6, r2 = r) {
    const len = a.distanceTo(b);
    const g = new THREE.CylinderGeometry(r2, r, len, sides, 1);
    const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize()), ONE);
    return this.add(mat, g, col, m);
  }
  done(): Partial<Record<Mat, THREE.BufferGeometry>> {
    const out: Partial<Record<Mat, THREE.BufferGeometry>> = {};
    for (const [k, l] of Object.entries(this.parts) as [Mat, THREE.BufferGeometry[]][]) {
      out[k] = mergeGeometries(l)!;
      out[k]!.computeBoundingSphere();
      for (const g of l) g.dispose();
    }
    return out;
  }
}
const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const place = (x: number, y: number, z: number, ry = 0, s = 1, sy = s) =>
  new THREE.Matrix4().compose(v(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, ry), v(s, sy, s));

/* ---------- foliage ---------- */

/** Four pictures of leaves in one sheet: a leafy spray, a fir branch, a palm frond, a tuft of grass. */
const leafSheet = (size: number): THREE.CanvasTexture => {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const R = mulberry(5);
  const h = size / 2;
  const tone = (lo: number, hi: number) => {
    const k = Math.round(255 * (lo + (hi - lo) * R()));
    return `rgb(${k},${k},${Math.round(k * 0.82)})`;
  };
  const leaf = (x: number, y: number, a: number, l: number, w: number, col: string) => {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(l * 0.45, -w, l, 0);
    g.quadraticCurveTo(l * 0.45, w, 0, 0);
    g.fill();
    g.strokeStyle = "rgba(0,0,0,.16)";
    g.lineWidth = Math.max(0.6, size / 900);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(l * 0.9, 0);
    g.stroke();
    g.restore();
  };
  const cell = (cx: number, cy: number, draw: () => void) => {
    g.save();
    g.beginPath();
    g.rect(cx, cy, h, h);
    g.clip();
    g.translate(cx, cy);
    draw();
    g.restore();
  };
  // Darker leaves first, brighter ones on top.
  cell(0, 0, () => {
    for (let i = 0; i < 230; i++) {
      const t = i / 230;
      const a = R() * TAU, r = Math.sqrt(R()) * h * 0.36;
      leaf(h / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r, a + (R() - 0.5) * 1.6, h * (0.1 + R() * 0.06), h * 0.034, tone(0.3 + t * 0.35, 0.5 + t * 0.5));
    }
  });
  cell(h, 0, () => {
    g.strokeStyle = "#5a4a3a";
    g.lineWidth = h * 0.014;
    g.beginPath();
    g.moveTo(h / 2, h * 0.98);
    g.lineTo(h / 2, h * 0.04);
    g.stroke();
    for (let k = 0; k < 13; k++) {
      const y = h * (0.95 - k * 0.07), L = h * 0.46 * (1 - k / 15);
      for (const s of [-1, 1]) for (let i = 0; i < 24; i++) {
        const t = i / 24;
        const x = h / 2 + s * L * t, yy = y - L * t * 0.42;
        for (const q of [-1, 1]) leaf(x, yy, (s > 0 ? -0.4 : Math.PI + 0.4) + q * 0.8, h * 0.055 * (1 - t * 0.4), h * 0.008, tone(0.45, 1));
      }
    }
  });
  cell(0, h, () => {
    g.strokeStyle = "#cfc88a";
    g.lineWidth = h * 0.016;
    g.beginPath();
    g.moveTo(h / 2, h);
    g.lineTo(h / 2, h * 0.02);
    g.stroke();
    for (let i = 0; i < 46; i++) {
      const t = i / 46, y = h * (0.94 - t * 0.9), L = h * 0.45 * Math.sin(Math.PI * (0.16 + t * 0.78)) ** 0.7;
      for (const s of [-1, 1]) leaf(h / 2, y, s > 0 ? -0.55 : Math.PI + 0.55, L, h * 0.012, tone(0.55, 1));
    }
  });
  cell(h, h, () => {
    for (let i = 0; i < 90; i++) {
      const x = h * (0.12 + 0.76 * R());
      leaf(x, h, -Math.PI / 2 + (x / h - 0.5) * 1.1 + (R() - 0.5) * 0.4, h * (0.45 + R() * 0.48), h * 0.014, tone(0.45, 1));
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};
const UVCELL = { leafy: [0, 0.5], fir: [0.5, 0.5], palm: [0, 0], tuft: [0.5, 0] } as const;

/** A leaf card. Normals come from the crown, not the card, so a tree is lit like one soft shape. */
const card = (b: Build, at: THREE.Vector3, right: THREE.Vector3, up: THREE.Vector3, cell: keyof typeof UVCELL, col: RGB, normal: (p: THREE.Vector3) => THREE.Vector3, bend = 0) => {
  const [u0, v0] = UVCELL[cell];
  const rows = bend ? 4 : 1;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  const pt = (a: number, t: number) => at.clone().addScaledVector(right, a).addScaledVector(up, t).add(v(0, -bend * t * t, 0));
  for (let r = 0; r < rows; r++) {
    const t0 = r / rows, t1 = (r + 1) / rows;
    for (const [a, t] of [[-1, t0], [1, t0], [1, t1], [-1, t0], [1, t1], [-1, t1]] as const) {
      const p = pt(a, t);
      const n = normal(p);
      pos.push(p.x, p.y, p.z);
      nor.push(n.x, n.y, n.z);
      uv.push(u0 + 0.004 + (a * 0.5 + 0.5) * 0.492, v0 + 0.004 + t * 0.492);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  b.add("leaf", g, col);
};
const mixc = (a: RGB, b: RGB, t: number, k = 1): RGB => [(a[0] + (b[0] - a[0]) * t) * k, (a[1] + (b[1] - a[1]) * t) * k, (a[2] + (b[2] - a[2]) * t) * k];
const BARK = lin(0x6a4c38);

const leafyTree = (b: Build, R: () => number, o: THREE.Vector3, H: number, A: RGB, B: RGB, lite: boolean) => {
  const top = o.clone().add(v((R() - 0.5) * H * 0.12, H * 0.45, (R() - 0.5) * H * 0.12));
  b.tube("solid", o.clone().add(v(0, -0.5, 0)), top, H * 0.04, BARK, 6, H * 0.026);
  const blobs = lite ? 3 : 5;
  for (let i = 0; i < blobs; i++) {
    const a = (i / blobs) * TAU + R(), c = i === 0 ? o.clone().add(v(0, H * 0.78, 0)) : o.clone().add(v(Math.cos(a) * H * 0.22, H * (0.52 + R() * 0.18), Math.sin(a) * H * 0.22));
    b.tube("solid", top.clone().lerp(o, 0.15), c, H * 0.016, BARK, 4, H * 0.008);
    const r = H * (0.2 + R() * 0.07);
    for (let k = 0; k < (lite ? 7 : 13); k++) {
      const d = v(R() - 0.5, R() - 0.4, R() - 0.5).normalize();
      const at = c.clone().addScaledVector(d, r * 0.55);
      const n = d.clone().add(v((R() - 0.5) * 0.9, (R() - 0.5) * 0.9, (R() - 0.5) * 0.9)).normalize();
      const right = n.clone().cross(UP).normalize().multiplyScalar(r * 0.95), up = right.clone().normalize().cross(n).multiplyScalar(r * 1.9);
      const lit = 0.5 + 0.55 * Math.max(0, d.y) + 0.2 * ((at.y - o.y) / H);
      card(b, at.addScaledVector(up, -0.5), right, up, "leafy", mixc(A, B, R() * 0.7 * lit, lit), (p) => p.clone().sub(c).add(v(0, r * 0.4, 0)).normalize());
    }
  }
};
const firTree = (b: Build, R: () => number, o: THREE.Vector3, H: number, A: RGB, B: RGB, lite: boolean) => {
  b.tube("solid", o.clone().add(v(0, -0.5, 0)), o.clone().add(v(0, H * 0.95, 0)), H * 0.024, BARK, 5, H * 0.004);
  const rings = lite ? 6 : 9;
  for (let i = 0; i < rings; i++) {
    const t = i / rings, y = H * (0.12 + t * 0.84), L = H * (0.28 * (1 - t) ** 0.85 + 0.03), n = lite ? 5 : 7;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU + i * 0.9 + R() * 0.3, d = v(Math.cos(a), -0.32, Math.sin(a)).normalize();
      card(b, o.clone().add(v(0, y, 0)), v(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(L * 0.42), d.multiplyScalar(L), "fir", mixc(A, B, 0.15 + R() * 0.3 + t * 0.25, 0.6 + t * 0.5), (p) => p.clone().sub(o).setY((p.y - o.y) * 0.35 + H * 0.1).normalize());
    }
  }
};
const palmTree = (b: Build, R: () => number, o: THREE.Vector3, H: number, A: RGB, B: RGB, lite: boolean) => {
  const lean = v((R() - 0.5) * H * 0.3, H * 0.82, (R() - 0.5) * H * 0.3);
  let a0 = o.clone().add(v(0, -0.4, 0));
  for (let i = 1; i <= 5; i++) {
    const t = i / 5, p = o.clone().add(v(lean.x * t * t, lean.y * t, lean.z * t * t));
    b.tube("solid", a0, p, H * (0.034 - t * 0.012), mixc(BARK, CONCRETE, 0.3 + (i % 2) * 0.12), 6, H * (0.032 - t * 0.012));
    a0 = p;
  }
  const n = lite ? 9 : 13;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU + R() * 0.3, up = 0.15 + R() * 0.55, L = H * (0.42 + R() * 0.1);
    const d = v(Math.cos(a), up, Math.sin(a)).normalize().multiplyScalar(L);
    card(b, a0, v(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(L * 0.27), d, "palm", mixc(A, B, R() * 0.6, 0.75 + up * 0.5), () => v(Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3).normalize(), L * (0.55 + up * 0.5));
  }
};
const fungus = (b: Build, R: () => number, o: THREE.Vector3, H: number, A: RGB, B: RGB, lite: boolean) => {
  const col = R() < 0.6 ? A : B, seg = lite ? 10 : 24;
  const stem = [[0.12, -0.05], [0.09, 0.12], [0.07, 0.4], [0.085, 0.72], [0.12, 0.8]].map(([x, y]) => new THREE.Vector2(x! * H, y! * H));
  const m = new THREE.Matrix4().makeTranslation(o.x, o.y, o.z).multiply(new THREE.Matrix4().makeRotationZ((R() - 0.5) * 0.2));
  b.add("solid", new THREE.LatheGeometry(stem, seg), mixc(lin(0xf0e4d8), col, 0.15), m, (_x, y) => 0.45 + 0.6 * Math.min(1, (y - o.y) / (H * 0.5)));
  const cap: THREE.Vector2[] = [];
  const cn = lite ? 5 : 9;
  for (let i = 0; i <= cn; i++) { const t = i / cn; cap.push(new THREE.Vector2(H * 0.42 * Math.sin((1 - t) * Math.PI * 0.5) ** 0.8, H * (0.76 + 0.28 * Math.sin(t * Math.PI * 0.5)))); }
  b.add("solid", new THREE.LatheGeometry([new THREE.Vector2(H * 0.09, H * 0.8), new THREE.Vector2(H * 0.36, H * 0.74), ...cap], seg), col, m, (_x, y) => 0.55 + 0.6 * ((y - o.y) / H - 0.6));
  for (let i = 0; i < (lite ? 5 : 9); i++) {
    const a = R() * TAU, t = 0.2 + R() * 0.6, r = H * 0.42 * Math.sin((1 - t) * Math.PI * 0.5) ** 0.8;
    const s = new THREE.SphereGeometry(H * (0.03 + R() * 0.03), lite ? 5 : 8, lite ? 4 : 6);
    b.add("glow", s, mixc(B, lin(0xffffff), 0.4, 1.1), m.clone().multiply(new THREE.Matrix4().makeTranslation(Math.cos(a) * r, H * (0.76 + 0.28 * Math.sin(t * Math.PI * 0.5)), Math.sin(a) * r)));
  }
};
const crystal = (b: Build, R: () => number, o: THREE.Vector3, H: number, A: RGB, B: RGB) => {
  for (let i = 0; i < 7; i++) {
    const h = H * (i === 0 ? 1 : 0.3 + R() * 0.5), r = h * 0.13, a = R() * TAU, tilt = i === 0 ? 0.05 : 0.25 + R() * 0.45;
    const g = new THREE.LatheGeometry([new THREE.Vector2(r * 0.7, 0), new THREE.Vector2(r, h * 0.62), new THREE.Vector2(0, h)], 6).toNonIndexed();
    g.computeVertexNormals();
    const m = new THREE.Matrix4().compose(o.clone().add(v(Math.cos(a) * H * 0.08, -0.3, Math.sin(a) * H * 0.08)), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(a) * tilt, R() * 3, -Math.cos(a) * tilt)), ONE);
    const c = R() < 0.6 ? A : B;
    b.add(i % 3 === 2 ? "glow" : "solid", g, mixc(c, lin(0xffffff), 0.1, i % 3 === 2 ? 0.75 : 1), m, (_x, y) => 0.4 + 0.8 * Math.min(1.1, (y - o.y) / (H * 0.7)));
  }
};
const plant = (kind: ArtLook["flora"], b: Build, R: () => number, o: THREE.Vector3, H: number, art: ArtLook, lite: boolean) => {
  if (kind === "leafy") leafyTree(b, R, o, H, art.leaf, art.leafB, lite);
  else if (kind === "pine") firTree(b, R, o, H * 1.15, art.leaf, art.leafB, lite);
  else if (kind === "palm") palmTree(b, R, o, H * 1.1, art.leaf, art.leafB, lite);
  else if (kind === "fungus") fungus(b, R, o, H * 0.85, art.leaf, art.leafB, lite);
  else if (kind === "crystal") crystal(b, R, o, H * 0.85, art.leaf, art.leafB);
};
const bush = (b: Build, R: () => number, o: THREE.Vector3, r: number, art: ArtLook, n = 8) => {
  for (let i = 0; i < n; i++) {
    const a = R() * TAU, d = v(Math.cos(a), 0, Math.sin(a));
    const at = o.clone().addScaledVector(d, r * 0.5 * R());
    card(b, at.add(v(0, -0.1, 0)), v(-d.z, 0, d.x).multiplyScalar(r * 0.75), v(d.x * r * 0.35, r * (0.9 + R() * 0.5), d.z * r * 0.35), "tuft", mixc(art.leaf, art.leafB, R() * 0.8, 0.75 + R() * 0.3), () => v(d.x * 0.35, 1, d.z * 0.35).normalize());
  }
};
let rail: THREE.Vector3[] = [];
/** Lifts a camera over the raised train line when it would fly through it. */
export const clearRail = (at: THREE.Vector3) => {
  let d2 = 1e9, y = 0;
  for (const p of rail) { const d = (p.x - at.x) ** 2 + (p.z - at.z) ** 2; if (d < d2) { d2 = d; y = p.y; } }
  const near = Math.max(0, 1 - Math.sqrt(d2) / 26), k = near * near * (3 - 2 * near);
  if (at.y > y - 14) at.y = Math.max(at.y, at.y + (y + 9 - at.y) * Math.min(1, k * 1.6));
};
/** Homes and parks belong under glass even on worlds where only crystals grow outside. */
const PARK: ArtLook["flora"][] = ["leafy", "palm", "leafy", "pine"];
const GREEN = { leaf: lin(0x3c7a2e), leafB: lin(0x9ac24a) };

/* ---------- buildings ---------- */

const terraceHouse = (b: Build, R: () => number, x: number, y: number, z: number, w: number, d: number, floors: number, ry: number, art: ArtLook, lite: boolean) => {
  const c = Math.cos(ry), s = Math.sin(ry);
  const at = (a: number, h: number, q: number) => v(x + a * c + q * s, y + h, z - a * s + q * c);
  let ox = 0;
  for (let f = 0; f < floors; f++) {
    const k = 1 - f * 0.09 * (R() + 0.4), fw = w * k, fd = d * k, h = f * 3.4;
    const g = at(ox, h + 1.6, 0), p = at(ox, h + 3.25, 0);
    b.box("solid", g.x, g.y, g.z, fw * 0.92, 3.1, fd * 0.9, WINDOW, ry);
    b.box("solid", p.x, p.y, p.z, fw + 0.9, 0.42, fd + 0.9, WHITE, ry);
    // Rows of lit rooms between white fins.
    const n = Math.max(3, Math.round(fw / 2.6));
    for (const side of [-1, 1]) for (let i = 0; i < n; i++) {
      const a = (i + 0.5) / n * fw * 0.92 - fw * 0.46;
      const q = at(ox + a, h + 1.6, side * fd * 0.455);
      if (R() < 0.62) b.box("glow", q.x, q.y, q.z, (fw / n) * 0.62, 1.9, 0.06, R() < 0.8 ? lin(0xffc98a, 0.75) : lin(0xa8dcff, 0.7), ry);
      const e = at(ox + a + fw * 0.46 / n, h + 1.6, side * fd * 0.47);
      b.box("solid", e.x, e.y, e.z, 0.16, 3.1, 0.3, WHITE, ry);
    }
    if (!lite || f === floors - 1) for (let i = 0; i < 2; i++) {
      const e = at(ox + (R() - 0.5) * fw * 0.9, h + 3.5, (R() < 0.5 ? -1 : 1) * fd * 0.48);
      bush(b, R, e, 1, { ...art, ...GREEN }, lite ? 3 : 5);
    }
    ox += (R() - 0.5) * w * 0.12;
  }
};

const dome = (R: () => number, rad: number, art: ArtLook, lite: boolean): Build => {
  const b = new Build();
  const base = 5.5;
  // Drum: ribbed concrete, a walkway, a lit band and boxy airlocks.
  const drum = [[1.05, -7], [1.035, base * 0.72], [1.075, base * 0.75], [1.075, base], [0.99, base], [0.99, base - 0.5], [0, base - 0.5]].map(([x, y]) => new THREE.Vector2(x! * rad, y!));
  const seg = lite ? 40 : 72;
  b.add("solid", new THREE.LatheGeometry(drum.slice(0, 5), seg), CONCRETE, undefined, (_x, y) => 0.45 + 0.62 * Math.max(0, Math.min(1, (y + 1) / base)));
  b.add("glow", new THREE.CylinderGeometry(rad * 1.079, rad * 1.079, 0.28, seg, 1, true), lin(0xffd9a0, 1.5), place(0, base * 0.88, 0));
  for (let i = 0; i < (lite ? 20 : 36); i++) {
    const a = (i / (lite ? 20 : 36)) * TAU;
    b.box("solid", Math.cos(a) * rad * 1.05, base * 0.3, Math.sin(a) * rad * 1.05, 1.1, base * 1.0, 0.7, mixc(CONCRETE, WHITE, 0.25), -a);
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.4, x = Math.cos(a) * rad * 1.09, z = Math.sin(a) * rad * 1.09;
    b.box("solid", x, base * 0.55, z, 3.4, base * 1.15, 5.4, WHITE, -a);
    b.box("solid", x + Math.cos(a) * 1.72, base * 0.45, z + Math.sin(a) * 1.72, 0.2, base * 0.7, 3.2, DARK, -a);
    b.box("glow", x + Math.cos(a) * 1.78, base * 0.92, z + Math.sin(a) * 1.78, 0.14, 0.22, 3.4, lin(0x9fe4ff, 2.2), -a);
  }
  // Lawn with paths and a pond.
  const lawn = new THREE.CircleGeometry(rad * 0.99, seg);
  lawn.rotateX(-Math.PI / 2);
  b.add("solid", lawn, lin(0x5c8a34), place(0, base - 0.45, 0), (x, _y, z) => 0.8 + 0.25 * Math.sin(x * 0.9) * Math.cos(z * 0.7));
  for (let i = 0; i < 3; i++) b.box("solid", 0, base - 0.42, 0, rad * 1.9, 0.1, 1.8, lin(0xe4dccb), (i / 3) * Math.PI + 0.3);
  const plaza = new THREE.CylinderGeometry(rad * 0.16, rad * 0.16, 0.24, 28);
  b.add("solid", plaza, lin(0xe4dccb), place(0, base - 0.36, 0));
  const n = Math.round(rad / 5.6);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + 0.55, r = rad * (0.42 + R() * 0.16);
    const tall = Math.max(1, Math.round((Math.sqrt(1 - (r / rad) ** 2) * rad * 0.62 - 4) / 3.4 * (0.35 + R() * 0.6)));
    terraceHouse(b, R, Math.cos(a) * r, base - 0.4, Math.sin(a) * r, 8 + R() * 4, 6 + R() * 2, Math.min(5, tall), -a + Math.PI / 2, art, lite);
  }
  const trees = Math.round(rad * (lite ? 0.45 : 0.9));
  for (let i = 0; i < trees; i++) {
    const a = R() * TAU, r = rad * (R() < 0.55 ? 0.72 + R() * 0.18 : 0.2 + R() * 0.7);
    const room = Math.sqrt(Math.max(0, 1 - (r / rad) ** 2)) * rad * 0.68;
    plant(PARK[Math.floor(R() * PARK.length)]!, b, R, v(Math.cos(a) * r, base - 0.4, Math.sin(a) * r), Math.min(room, 4 + R() * 4), { ...art, ...GREEN }, true);
  }
  // The glass: a triangle lattice of real struts, and a skin that only shows at its edges.
  const shell = new THREE.IcosahedronGeometry(rad, lite ? 3 : 5);
  const p = shell.getAttribute("position");
  const seen = new Set<string>();
  const key = (q: THREE.Vector3) => `${q.x.toFixed(1)},${q.y.toFixed(1)},${q.z.toFixed(1)}`;
  const pt = (i: number) => v(p.getX(i), Math.max(0, p.getY(i)) * 0.72 + base, p.getZ(i));
  for (let i = 0; i < p.count; i += 3) {
    if (Math.max(p.getY(i), p.getY(i + 1), p.getY(i + 2)) <= 0.01) continue;
    const t = [pt(i), pt(i + 1), pt(i + 2)];
    for (let k = 0; k < 3; k++) {
      const a = t[k]!, c = t[(k + 1) % 3]!, id = [key(a), key(c)].sort().join("|");
      if (seen.has(id) || a.distanceTo(c) < 0.3) continue;
      seen.add(id);
      b.tube("solid", a, c, 0.085, lin(0xf2f0ea), 3);
    }
  }
  const skin = new THREE.SphereGeometry(rad * 0.996, lite ? 28 : 48, 14, 0, TAU, 0, Math.PI / 2);
  skin.scale(1, 0.72, 1);
  b.add("glass", skin, lin(0xbfe6ff), place(0, base, 0));
  return b;
};

const rockTower = (R: () => number, H: number, lite: boolean, art: ArtLook): Build => {
  const b = new Build();
  const n = 2 + Math.floor(R() * 3);
  for (let k = 0; k < n; k++) {
    const h = H * (k === 0 ? 1 : 0.35 + R() * 0.45), r0 = h * (0.16 + R() * 0.08), nu = lite ? 16 : 30, nv = lite ? 16 : 34;
    const ox = k === 0 ? 0 : (R() - 0.5) * H * 0.5, oz = k === 0 ? 0 : (R() - 0.5) * H * 0.5, ph = R() * 9;
    const pos: number[] = [], idx: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const t = j / nv, a = (i / nu) * TAU;
      // Hard beds stand out as ledges, soft ones are worn back. A cap of hard rock sits on top.
      const bed = Math.sin(t * 27 + ph) * 0.5 + Math.sin(t * 61 + ph * 2) * 0.28;
      const ledge = bed > 0.1 ? 1.08 : 0.9;
      const flute = 1 + 0.12 * Math.sin(a * 3 + ph + t * 1.5) + 0.07 * Math.sin(a * 7 - ph * 2 + t * 4) + 0.035 * Math.sin(a * 17 + t * 30);
      const foot = 1 + 1.25 * Math.max(0, 0.2 - t) ** 1.2 * 5;
      const cap = t > 0.9 ? 1.16 : 1;
      const r = t >= 1 ? 0 : r0 * (1.05 - 0.42 * t) * ledge * flute * foot * cap;
      pos.push(ox + Math.cos(a) * r, h * Math.min(1, t * 1.03) - 1.5, oz + Math.sin(a) * r);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      idx.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    b.add("rock", g, [1, 1, 1], undefined, (_x, y) => 0.5 + 0.5 * Math.min(1, (y + 1) / (H * 0.12)));
  }
  for (let i = 0; i < (lite ? 5 : 11); i++) {
    const a = R() * TAU, d = H * (0.24 + R() * 0.3), s = H * (0.02 + R() ** 2 * 0.07);
    const g = new THREE.IcosahedronGeometry(s, 1);
    const q = g.getAttribute("position");
    for (let j = 0; j < q.count; j++) { const f = 0.8 + 0.4 * Math.abs(Math.sin(q.getX(j) * 9.1 / s + q.getY(j) * 5.3 / s + i)); q.setXYZ(j, q.getX(j) * f, q.getY(j) * f * 0.7, q.getZ(j) * f); }
    g.computeVertexNormals();
    b.add("rock", g, [0.95, 0.95, 0.95], place(Math.cos(a) * d, s * 0.2, Math.sin(a) * d));
  }
  void art;
  return b;
};

const lampPost = (art: ArtLook): Build => {
  const b = new Build();
  b.add("solid", new THREE.CylinderGeometry(0.34, 0.46, 0.9, 10), CONCRETE, place(0, 0.3, 0));
  b.tube("solid", v(0, 0.6, 0), v(0, 8.4, 0), 0.13, STEEL, 8, 0.09);
  const arc: THREE.Vector3[] = [];
  for (let i = 0; i <= 5; i++) { const t = i / 5; arc.push(v(0, 8.4 + Math.sin(t * 1.5) * 1.1, t * 3.4)); }
  for (let i = 0; i < 5; i++) b.tube("solid", arc[i]!, arc[i + 1]!, 0.08, STEEL, 6);
  b.box("solid", 0, 9.42, 3.5, 0.62, 0.2, 1.7, DARK);
  b.box("glow", 0, 9.3, 3.5, 0.5, 0.05, 1.5, lin(0xfff0d8, 5));
  b.box("glow", 0, 2.6, 0.15, 0.1, 1.5, 0.06, [art.curbA[0] * 2.4, art.curbA[1] * 2.4, art.curbA[2] * 2.4]);
  // Pennant.
  b.box("solid", 0, 6.2, 0.85, 0.05, 2.6, 1.3, art.curbA);
  b.box("solid", 0, 7.55, 0.8, 0.09, 0.09, 1.5, STEEL);
  b.box("solid", 0, 5.4, 0.85, 0.07, 0.5, 1.3, art.curbB);
  return b;
};

const planter = (R: () => number, art: ArtLook, lite: boolean): Build => {
  const b = new Build();
  const r = 2.6;
  b.add("solid", new THREE.LatheGeometry([[2.45, -1.5], [2.9, 0.9], [2.9, 1.05], [2.6, 1.05], [2.6, 0.8]].map(([x, y]) => new THREE.Vector2((x! * r) / 2.6, y!)), lite ? 16 : 28), WHITE, undefined, (_x, y) => 0.55 + 0.5 * Math.min(1, Math.max(0, y)));
  b.add("glow", new THREE.TorusGeometry(2.93, 0.05, 6, lite ? 20 : 36), [art.wallB[0] * 1.8, art.wallB[1] * 1.8, art.wallB[2] * 1.8], new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0.62, 0));
  const soil = new THREE.CircleGeometry(2.6, 20);
  soil.rotateX(-Math.PI / 2);
  b.add("solid", soil, lin(0x4a3426), place(0, 0.82, 0));
  plant(art.flora, b, R, v(0, 0.8, 0), 6 + R() * 3, art, lite);
  for (let i = 0; i < 5; i++) { const a = R() * TAU; bush(b, R, v(Math.cos(a) * 1.6, 0.85, Math.sin(a) * 1.6), 1.1, art.flora === "crystal" || art.flora === "fungus" ? { ...art } : { ...art }, lite ? 3 : 6); }
  return b;
};

const cargo = (R: () => number, art: ArtLook): Build => {
  const b = new Build();
  const cols = [art.curbA, art.wallB, lin(0x2a6aa0), lin(0xd8d2c4), lin(0x3a7a58)];
  const crate = (x: number, y: number, z: number, ry: number, col: RGB) => {
    b.box("solid", x, y + 1.3, z, 6, 2.5, 2.4, col, ry);
    const c = Math.cos(ry), s = Math.sin(ry);
    for (let i = 0; i < 9; i++) { const a = -2.7 + i * 0.675; b.box("solid", x + a * c, y + 1.3, z - a * s, 0.16, 2.4, 2.56, mixc(col, DARK, 0.18), ry); }
    for (const e of [-1, 1]) for (const h of [0.08, 2.52]) b.box("solid", x + e * 2.95 * c, y + h, z - e * 2.95 * s, 0.22, 0.18, 2.6, STEEL, ry);
  };
  crate(0, 0, 0, 0.1, cols[Math.floor(R() * 5)]!);
  crate(0.6, 0, 3.2, 0.02, cols[Math.floor(R() * 5)]!);
  crate(0.2, 2.62, 1.4, 0.16, cols[Math.floor(R() * 5)]!);
  // Rover.
  const rx = 7.6;
  b.box("solid", rx, 1.5, 1, 2.4, 0.9, 4.6, WHITE, 0.3);
  b.box("solid", rx + 0.35, 2.35, 2.1, 2.2, 1.1, 2, WINDOW, 0.3);
  b.box("solid", rx + 0.35, 2.95, 2.1, 2.3, 0.14, 2.2, art.curbA, 0.3);
  for (const sx of [-1.3, 1.3]) for (const sz of [-1.7, 0, 1.7]) {
    const g = new THREE.CylinderGeometry(0.62, 0.62, 0.5, 14);
    g.rotateZ(Math.PI / 2);
    b.add("solid", g, DARK, place(rx, 0.62, 1, 0.3).multiply(new THREE.Matrix4().makeTranslation(sx, 0, sz)));
  }
  b.box("glow", rx + 0.72, 1.6, 3.28, 1.7, 0.16, 0.06, lin(0xfff2d8, 4), 0.3);
  return b;
};

/* ---------- screens ---------- */

export const ADS = ["To Mars", "Shiba Fuel", "Bone Bank", "Moon Milk", "Good Boy Radio", "Paw Power"] as const;
const adSheet = (art: ArtLook): THREE.CanvasTexture => {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext("2d")!;
  const css = (k: RGB) => `#${new THREE.Color(...k).getHexString()}`;
  const pal: [string, string, string][] = [["#e8492b", "#ffb52e", "#fff6e9"], ["#ffb52e", "#e8492b", "#1b0d12"], ["#14304a", "#35d0c8", "#fff6e9"], ["#f3ead8", "#8a5cd8", "#2a1838"], ["#2a1838", "#ff6aa8", "#fff6e9"], [css(art.curbA), "#1b0d12", "#fff6e9"]];
  const lines: [string, string][] = [["DOGELON", "Next stop, Mars"], ["SHIBA FUEL", "Burns clean. Barks loud."], ["BONE BANK", "Bury it somewhere safe"], ["MOON MILK", "Freeze dried daily"], ["GOOD BOY FM", "All howls, all night"], ["PAW POWER", "Ten hours per charge"]];
  const paw = (x: number, y: number, r: number, col: string) => {
    g.fillStyle = col;
    for (const [dx, dy, a, b] of [[0, 0.35, 0.55, 0.45], [-0.62, -0.15, 0.2, 0.28], [-0.23, -0.5, 0.2, 0.28], [0.23, -0.5, 0.2, 0.28], [0.62, -0.15, 0.2, 0.28]] as const) {
      g.beginPath();
      g.ellipse(x + dx * r, y + dy * r, a * r, b * r, 0, 0, TAU);
      g.fill();
    }
  };
  lines.forEach(([a, b], i) => {
    const x = (i % 2) * 512, y = Math.floor(i / 2) * 340, [bg, ac, ink] = pal[i]!;
    g.save();
    g.beginPath();
    g.rect(x, y, 512, 336);
    g.clip();
    g.fillStyle = bg;
    g.fillRect(x, y, 512, 336);
    g.fillStyle = ac;
    g.beginPath();
    g.moveTo(x + 330, y);
    g.lineTo(x + 512, y);
    g.lineTo(x + 512, y + 336);
    g.lineTo(x + 230, y + 336);
    g.fill();
    paw(x + 408, y + 168, 92, bg);
    g.fillStyle = ink;
    g.font = "italic 900 78px Kanit, Impact, sans-serif";
    g.textBaseline = "alphabetic";
    const w = g.measureText(a).width;
    g.save();
    g.translate(x + 26, y + 180);
    g.scale(Math.min(1, 300 / w), 1);
    g.fillText(a, 0, 0);
    g.restore();
    g.font = "600 27px Kanit, sans-serif";
    g.fillText(b, x + 28, y + 226, 250);
    g.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};
const screenFace = (b: Build, i: number, m: THREE.Matrix4, w: number, h: number) => {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.getAttribute("uv") as THREE.BufferAttribute;
  const u0 = (i % 2) * 0.5, v1 = 1 - Math.floor(i / 2) * (340 / 1024);
  for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) * 0.5, v1 - (1 - uv.getY(k)) * (336 / 1024));
  b.add("screen", g, [1, 1, 1], m);
};
const billboard = (i: number): Build => {
  const b = new Build();
  for (const x of [-3.6, 3.6]) {
    b.tube("solid", v(x, -2, -0.75), v(x, 9.6, -0.75), 0.24, STEEL, 8);
    b.tube("solid", v(x, 0, -3.2), v(x, 6.4, -0.75), 0.14, STEEL, 6);
  }
  b.box("solid", 0, 7.6, -0.18, 11.4, 7.4, 0.5, DARK);
  b.box("solid", 0, 3.7, 0.5, 11, 0.14, 1.3, STEEL);
  screenFace(b, i, place(0, 7.6, 0.09), 10.8, 7.0);
  for (const x of [-4, -1.35, 1.35, 4]) b.box("glow", x, 11.45, 0.55, 0.9, 0.12, 0.25, lin(0xfff2dc, 4));
  return b;
};

const gantry = (hw: number, art: ArtLook): Build => {
  const b = new Build();
  const W = hw + 5.6, y0 = 9.6;
  for (const s of [-1, 1]) {
    b.box("solid", s * W, 0.2, 0, 3.2, 1.8, 3.2, CONCRETE);
    for (const dx of [-0.8, 0.8]) for (const dz of [-0.8, 0.8]) b.tube("solid", v(s * W + dx, 1, dz), v(s * W + dx, y0 + 2, dz), 0.12, WHITE, 6);
    for (let k = 0; k < 6; k++) for (const dz of [-0.8, 0.8]) b.tube("solid", v(s * W - 0.8, 1 + k * 1.75, dz), v(s * W + 0.8, 1 + (k + 1) * 1.75, dz), 0.06, WHITE, 4);
    b.box("glow", s * (W - 0.95), 5, 0, 0.08, 7, 0.3, [art.wallB[0] * 2.6, art.wallB[1] * 2.6, art.wallB[2] * 2.6]);
  }
  for (const dy of [0, 2]) for (const dz of [-0.8, 0.8]) b.tube("solid", v(-W, y0 + dy, dz), v(W, y0 + dy, dz), 0.13, WHITE, 6);
  const n = Math.round(W / 1.2);
  for (let i = 0; i < n; i++) {
    const a = -W + (i / n) * W * 2, c = -W + ((i + 1) / n) * W * 2;
    for (const dz of [-0.8, 0.8]) b.tube("solid", v(a, y0 + (i % 2) * 2, dz), v(c, y0 + ((i + 1) % 2) * 2, dz), 0.055, WHITE, 4);
  }
  screenFace(b, 0, place(-hw * 0.42, y0 + 1.1, 1.05), 9.6, 4.2);
  screenFace(b, 5, place(hw * 0.42, y0 + 1.1, 1.05), 9.6, 4.2);
  for (const x of [-hw * 0.42, hw * 0.42]) b.box("solid", x, y0 + 1.1, 0.85, 10, 4.6, 0.3, DARK);
  for (let i = -3; i <= 3; i++) b.box("glow", i * hw * 0.26, y0 - 0.25, 0, 1, 0.1, 0.5, lin(0xfff2dc, 5));
  return b;
};

/** A giant coin with a paw on it, standing in a ring of light. */
const pawCoin = (art: ArtLook): Build => {
  const b = new Build();
  const gold = lin(0xf0b030), pale = lin(0xffdc80);
  b.add("solid", new THREE.LatheGeometry([[6.2, -3], [6.2, 0.5], [5.6, 0.9], [5.6, 1.6], [4.4, 1.6], [3.4, 2.3], [0, 2.3]].map(([x, y]) => new THREE.Vector2(x!, y!)), 40), WHITE, undefined, (_x, y) => 0.6 + 0.4 * Math.min(1, Math.max(0, y)));
  const ring = new THREE.TorusGeometry(5.7, 0.09, 6, 48);
  ring.rotateX(Math.PI / 2);
  b.add("glow", ring, [art.wallB[0] * 2.4, art.wallB[1] * 2.4, art.wallB[2] * 2.4], place(0, 1.25, 0));
  const disc = new THREE.CylinderGeometry(5, 5, 0.9, 56);
  disc.rotateX(Math.PI / 2);
  b.add("solid", disc, gold, place(0, 7.6, 0));
  b.add("solid", new THREE.TorusGeometry(4.85, 0.42, 12, 56), pale, place(0, 7.6, 0));
  for (const s of [-1, 1]) for (const [x, y, rx, ry] of [[0, -1.15, 1.75, 1.45], [-2.1, 0.75, 0.68, 0.92], [-0.78, 1.95, 0.7, 0.95], [0.78, 1.95, 0.7, 0.95], [2.1, 0.75, 0.68, 0.92]] as const) {
    const g = new THREE.SphereGeometry(1, 20, 12);
    g.scale(rx, ry, 0.42);
    b.add("solid", g, pale, place(x, 7.6 + y, s * 0.42));
  }
  return b;
};

export type Scenery = { update: (dt: number) => void; dispose: () => void };

export function buildScenery(o: {
  add: (x: THREE.Object3D) => void;
  own: <T extends { dispose: () => void }>(x: T) => T;
  /** Wraps a material so it takes this world's haze and grime. */
  finish: (m: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial, kind: "prop" | "rock" | "leaf") => THREE.Material;
  sample: (t: number, out: RoadPoint) => void;
  length: number;
  groundAt: (x: number, z: number) => number;
  keepouts: Keepout[];
  center: { x: number; z: number };
  radius: number;
  art: ArtLook;
  theme: string;
  haze: RGB;
  phone: boolean;
  high: boolean;
  /** Stretches with a jump, a fork or a start grid, where nothing may hang over the road. */
  busy: (t: number) => boolean;
  /** Where a gold paw monument should stand, if there is still room for it. */
  pawSpots: Keepout[];
}): Scenery {
  const { art, phone } = o;
  const R = mulberry(o.theme.split("").reduce((a, c) => a * 31 + c.charCodeAt(0), 7) | 0);
  const road: RoadPoint[] = [];
  const N = Math.ceil(o.length / 4);
  for (let i = 0; i < N; i++) {
    const p: RoadPoint = { x: 0, y: 0, z: 0, nx: 0, nz: 0, hw: 0 };
    o.sample(i / N, p);
    road.push(p);
  }
  const gap = (x: number, z: number) => {
    let g = 1e9;
    for (const p of road) g = Math.min(g, Math.hypot(p.x - x, p.z - z) - p.hw);
    return g;
  };
  const free = (x: number, z: number, r: number, margin: number) => {
    if (Math.hypot(x - o.center.x, z - o.center.z) + r > o.radius * 0.95) return false;
    if (gap(x, z) < r + margin) return false;
    return o.keepouts.every((k) => Math.hypot(k.x - x, k.z - z) > k.r + r + 1);
  };
  const lowest = (x: number, z: number, r: number) => {
    let y = o.groundAt(x, z);
    for (let i = 0; i < 8; i++) y = Math.min(y, o.groundAt(x + Math.cos((i / 8) * TAU) * r, z + Math.sin((i / 8) * TAU) * r));
    return y;
  };

  const sheet = o.own(leafSheet(phone ? 512 : 1024));
  const ads = o.own(adSheet(art));
  const std = (p: THREE.MeshStandardMaterialParameters) => o.own(o.high ? new THREE.MeshStandardMaterial({ vertexColors: true, ...p }) : new THREE.MeshLambertMaterial({ vertexColors: true, map: p.map ?? null, side: p.side ?? THREE.FrontSide, alphaTest: p.alphaTest ?? 0 }));
  const mats: Record<Mat, THREE.Material> = {
    solid: o.finish(std({ roughness: 0.62, metalness: 0.05 }), "prop"),
    leaf: o.finish(std({ roughness: 0.8, map: sheet, alphaTest: 0.42, side: THREE.DoubleSide }), "leaf"),
    rock: o.finish(std({ roughness: 0.95 }), "rock"),
    glow: o.own(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })),
    screen: o.own(new THREE.MeshBasicMaterial({ map: ads, color: new THREE.Color(1.15, 1.15, 1.15) })),
    glass: o.own(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uHaze: { value: new THREE.Vector3(...o.haze) } },
      vertexShader: "varying vec3 vN, vV; void main() { mat4 at = modelMatrix * instanceMatrix; vec4 w = at * vec4(position, 1.0); vN = normalize(mat3(at) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: `varying vec3 vN, vV; uniform vec3 uHaze;
        void main() {
          float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
          vec3 r = reflect(-normalize(vV), normalize(vN));
          float shine = smoothstep(0.965, 1.0, dot(normalize(r), normalize(vec3(0.5, 0.62, -0.6))));
          gl_FragColor = vec4(mix(vec3(0.62, 0.82, 0.95), uHaze, 0.35) + shine * 2.0, 0.05 + 0.42 * f * f * f + shine * 0.5);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })),
  };
  const put = (b: Build, spots: Spot[], name: string, shadow = true) => {
    if (!spots.length) return;
    const m = new THREE.Matrix4();
    for (const [k, geo] of Object.entries(b.done()) as [Mat, THREE.BufferGeometry][]) {
      o.own(geo);
      const mesh = new THREE.InstancedMesh(geo, mats[k], spots.length);
      spots.forEach((s, i) => mesh.setMatrixAt(i, m.copy(place(s.x, s.y, s.z, s.ry ?? 0, s.s ?? 1, s.sy ?? s.s ?? 1))));
      mesh.name = `scenery-${name}-${k}`;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      const solid = k === "solid" || k === "leaf" || k === "rock";
      mesh.castShadow = o.high && shadow && solid;
      mesh.receiveShadow = o.high && solid;
      if (k === "glass") mesh.renderOrder = 3;
      o.own({ dispose: () => mesh.dispose() });
      o.add(mesh);
    }
  };

  /* A glass tunnel on the longest clear stretch. */
  let tunnel: [number, number] | null = null;
  {
    const bend = (i: number) => {
      const a = road[(i - 5 + N) % N]!, b = road[(i + 5) % N]!;
      return Math.abs(a.nx * b.nz - a.nz * b.nx);
    };
    const span = Math.round((phone ? 100 : 130) / 4);
    let best = 0.34, at = -1;
    for (let i = Math.round(N * 0.1); i < N * 0.92 - span; i += 3) {
      let turn = 0, ok = true;
      for (let k = 0; k <= span && ok; k += 2) {
        const j = i + k, p = road[j]!;
        turn = Math.max(turn, bend(j));
        ok = !o.busy(j / N) && o.keepouts.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > q.r + p.hw + 8) && road.every((q, m) => Math.abs(m - j) < 24 || Math.abs(m - j) > N - 24 || Math.hypot(q.x - p.x, q.z - p.z) > p.hw + q.hw + 12);
      }
      if (ok && turn < best) { best = turn; at = i; }
    }
    if (at >= 0 && o.theme !== "station") {
      tunnel = [at, at + span];
      const b = new Build();
      const skin: number[] = [], nor: number[] = [], idx: number[] = [];
      const A = 14;
      const arc = (p: RoadPoint, k: number, grow = 0) => {
        const a = (k / A) * Math.PI, w = p.hw + 5.4 + grow, h = 11.5 + grow;
        return v(p.x + p.nx * Math.cos(a) * w, p.y - 0.6 + Math.sin(a) ** 0.72 * h, p.z + p.nz * Math.cos(a) * w);
      };
      for (let i = at; i <= at + span; i++) {
        const p = road[i]!;
        for (let k = 0; k <= A; k++) {
          const q = arc(p, k);
          skin.push(q.x, q.y, q.z);
          const n = q.clone().sub(v(p.x, p.y, p.z)).normalize();
          nor.push(n.x, n.y, n.z);
          if (i < at + span && k < A) { const c = (i - at) * (A + 1) + k; idx.push(c, c + 1, c + A + 1, c + 1, c + A + 2, c + A + 1); }
        }
        const rib = (i - at) % 3 === 0, end = i === at || i === at + span;
        if (rib || end) for (let k = 0; k < A; k++) b.tube("solid", arc(p, k), arc(p, k + 1), end ? 0.55 : 0.2, end ? art.curbA : WHITE, end ? 8 : 5);
        if ((i - at) % 3 === 1 && i < at + span) for (const k of [4, 10]) { const q = arc(p, k, -0.3), r = arc(road[i + 1]!, k, -0.3); b.tube("glow", q, r, 0.09, [art.wallB[0] * 2.4, art.wallB[1] * 2.4, art.wallB[2] * 2.4], 4); }
      }
      for (const k of [2, 5, 7, 9, 12]) for (let i = at; i < at + span; i += 3) b.tube("solid", arc(road[i]!, k), arc(road[Math.min(at + span, i + 3)]!, k), 0.12, WHITE, 4);
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(skin, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
      g.setIndex(idx);
      b.add("glass", g, [1, 1, 1]);
      put(b, [{ x: 0, y: 0, z: 0 }], "tunnel");
      for (let i = at; i <= at + span; i += 4) o.keepouts.push({ x: road[i]!.x, z: road[i]!.z, r: road[i]!.hw + 9 });
    }
  }
  const inTunnel = (i: number) => !!tunnel && i > tunnel[0] - 8 && i < tunnel[1] + 8;

  {
    const at = o.pawSpots.filter((p) => gap(p.x, p.z) > 9 && o.keepouts.every((k) => Math.hypot(k.x - p.x, k.z - p.z) > k.r + 5)).slice(0, 2);
    put(pawCoin(art), at.map((p) => {
      const near = road.reduce((a, q) => (Math.hypot(q.x - p.x, q.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z) ? q : a), road[0]!);
      return { x: p.x, z: p.z, y: lowest(p.x, p.z, 5) + 0.4, ry: Math.atan2(near.x - p.x, near.z - p.z) };
    }), "paw");
    for (const p of at) o.keepouts.push({ ...p, r: 8 });
  }

  /* Domes: the big thing you see from the road, so they come first. */
  {
    const want = phone ? 3 : 5;
    const R1 = 30, R2 = 21;
    const spots: Spot[][] = [[], []];
    let n = 0;
    for (let k = 0; k < 260 && n < want; k++) {
      const big = n % 2 === 0 ? 0 : 1, rad = big === 0 ? R1 : R2, out = rad * 1.12;
      const i = Math.floor(((k * 0.6180339) % 1) * N), p = road[i]!;
      const side = k % 2 ? 1 : -1, d = side * (p.hw + out + 11 + (k % 5) * 5);
      const x = p.x + p.nx * d, z = p.z + p.nz * d;
      if (!free(x, z, out, 8)) continue;
      spots[big]!.push({ x, y: lowest(x, z, out * 0.8) + 0.6, z, ry: R() * TAU });
      o.keepouts.push({ x, z, r: out + 2 });
      n++;
    }
    put(dome(R, R1, art, phone), spots[0]!, "domeA");
    put(dome(R, R2, art, phone), spots[1]!, "domeB");
  }

  /* Raised train line: the lap's own shape, rounded off and pushed outward, on flared columns. */
  const trains: { mesh: THREE.InstancedMesh; at: number; speed: number; n: number }[] = [];
  let line: THREE.Vector3[] = [];
  {
    const M = Math.ceil(N / 2);
    const w = Math.round(M * 0.055);
    const flat: THREE.Vector3[] = [];
    for (let i = 0; i < M; i++) {
      const c = v(0, 0, 0);
      let top = -1e9;
      for (let k = -w; k <= w; k++) {
        const p = road[(((i + k) * 2) % N + N) % N]!;
        c.x += p.x;
        c.z += p.z;
        top = Math.max(top, p.y);
      }
      c.multiplyScalar(1 / (2 * w + 1));
      const d = v(c.x - o.center.x, 0, c.z - o.center.z);
      const l = d.length() || 1;
      flat.push(v(c.x + (d.x / l) * 34, top, c.z + (d.z / l) * 34));
    }
    line = flat.map((p, i) => {
      let y = 0;
      for (let k = -8; k <= 8; k++) y += flat[(i + k + M) % M]!.y;
      return v(p.x, y / 17 + 13.5, p.z);
    });
    rail = line;
    const b = new Build();
    const right = (i: number) => {
      const a = line[(i - 1 + M) % M]!, c = line[(i + 1) % M]!;
      const l = Math.hypot(c.x - a.x, c.z - a.z) || 1;
      return v(-(c.z - a.z) / l, 0, (c.x - a.x) / l);
    };
    const shape: [number, number][] = [[-3.3, 0.55], [-3.3, -0.35], [-1.5, -1.7], [1.5, -1.7], [3.3, -0.35], [3.3, 0.55], [2.9, 0.55], [2.9, 0], [-2.9, 0], [-2.9, 0.55], [-3.3, 0.55]];
    const pos: number[] = [], idx: number[] = [];
    for (let e = 0; e < shape.length - 1; e++) {
      const s0 = pos.length / 3;
      for (let i = 0; i <= M; i++) {
        const p = line[i % M]!, r = right(i % M);
        for (const [x, y] of [shape[e]!, shape[e + 1]!]) pos.push(p.x + r.x * x, p.y + y, p.z + r.z * x);
        if (i < M) { const a = s0 + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
    }
    const deck = new THREE.BufferGeometry();
    deck.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    deck.setIndex(idx);
    deck.computeVertexNormals();
    // Which way the strip winds depends on which way round the lap runs.
    const cx = deck.getAttribute("normal") as THREE.BufferAttribute, r0 = right(0);
    if (cx.getX(0) * -r0.x + cx.getZ(0) * -r0.z < 0) { deck.setIndex(idx.map((_, i) => idx[i - (i % 3) + (2 - (i % 3))]!)); deck.computeVertexNormals(); }
    b.add("solid", deck, mixc(CONCRETE, WHITE, 0.45));
    for (const s of [-1, 1]) for (let i = 0; i < M; i++) {
      const a = line[i]!.clone().addScaledVector(right(i), s * 3.36), c = line[(i + 1) % M]!.clone().addScaledVector(right((i + 1) % M), s * 3.36);
      b.tube("glow", a, c, 0.09, lin(0x9fe8ff, 1.9), 3);
    }
    put(b, [{ x: 0, y: 0, z: 0 }], "line");
    const col = new Build();
    col.add("solid", new THREE.LatheGeometry([[1.5, -1], [1.25, 0.75], [1.35, 0.9], [2.9, 1]].map(([x, y]) => new THREE.Vector2(x!, y!)), 12), mixc(CONCRETE, WHITE, 0.3), undefined, (_x, y) => 0.55 + 0.45 * Math.max(0, y));
    const posts: Spot[] = [];
    let run = 99;
    for (let i = 0; i < M; i++) {
      const p = line[i]!;
      run += p.distanceTo(line[(i + 1) % M]!);
      if (run < 27 || gap(p.x, p.z) < 7 || o.keepouts.some((k) => k.r < 90 && Math.hypot(k.x - p.x, k.z - p.z) < k.r + 1)) continue;
      run = 0;
      const y = o.groundAt(p.x, p.z), h = p.y - 1.6 - y;
      if (h < 3) continue;
      posts.push({ x: p.x, y, z: p.z, s: 1, sy: h });
      o.keepouts.push({ x: p.x, z: p.z, r: 5 });
    }
    put(col, posts, "columns");
    const car = new Build();
    const body: THREE.Vector2[] = [[-1.55, 0.2], [-1.75, 1], [-1.7, 2.4], [-1.2, 3.2], [1.2, 3.2], [1.7, 2.4], [1.75, 1], [1.55, 0.2]].map(([x, y]) => new THREE.Vector2(x, y));
    const ex = new THREE.ExtrudeGeometry(new THREE.Shape(body), { depth: 13.4, bevelEnabled: true, bevelSize: 0.16, bevelThickness: 0.3, bevelSegments: 2, steps: 1 });
    ex.translate(0, 0, -6.7);
    car.add("solid", ex, WHITE);
    car.box("solid", 0, 2.05, 0, 3.72, 0.95, 12.2, WINDOW);
    car.box("solid", 0, 1.12, 0, 3.74, 0.3, 13.3, art.curbA);
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) car.box("glow", s * 1.87, 2.05, -5 + i * 2, 0.03, 0.6, 1.4, lin(0xffe2b0, 0.9));
    car.box("solid", 0, 0.1, 0, 2.6, 0.5, 12, DARK);
    const cars = 5;
    const parts = car.done();
    for (let k = 0; k < (phone ? 1 : 2); k++) for (const [key, geo] of Object.entries(parts) as [Mat, THREE.BufferGeometry][]) {
      if (k === 0) o.own(geo);
      const mesh = new THREE.InstancedMesh(geo, mats[key], cars);
      mesh.frustumCulled = false;
      mesh.userData.noLod = true;
      mesh.castShadow = o.high && key === "solid";
      mesh.name = "scenery-train";
      o.own({ dispose: () => mesh.dispose() });
      o.add(mesh);
      trains.push({ mesh, at: k * M * 0.5, speed: 30 + k * 6, n: cars });
    }
  }

  /* Beside the walls: lamps, planters, screens, cargo. Then rock towers behind them. */
  const lamps: Spot[] = [], trees: Spot[][] = [[], [], []], boards: Spot[][] = ADS.map(() => []), stacks: Spot[] = [], towers: Spot[][] = [[], [], []];
  const turnTo = (p: RoadPoint, side: number) => Math.atan2(-p.nx * side, -p.nz * side);
  const every = (m: number) => Math.max(1, Math.round(m / 4));
  let ad = 0;
  for (let i = 0; i < N; i++) {
    const p = road[i]!;
    const beside = (side: number, off: number, r: number, margin = 5.5) => {
      const d = side * (p.hw + off), x = p.x + p.nx * d, z = p.z + p.nz * d;
      if (!free(x, z, r, margin)) return null;
      return { x, z, y: o.groundAt(x, z) };
    };
    if (i % every(phone ? 46 : 34) === 0 && !inTunnel(i)) {
      const side = (i / every(phone ? 46 : 34)) % 2 ? 1 : -1, q = beside(side, 6.6, 0.2, 5.6);
      if (q) { lamps.push({ ...q, ry: turnTo(p, side) }); o.keepouts.push({ x: q.x, z: q.z, r: 0.8 }); }
    }
    if (i % every(phone ? 44 : 22) === 3) for (const side of [-1, 1]) if (R() < 0.72) {
      const q = beside(side, 9.6 + R() * 4, 3, 5.8);
      if (q) { trees[Math.floor(R() * 3)]!.push({ ...q, y: lowest(q.x, q.z, 2.6) + 0.25, ry: R() * TAU, s: 0.85 + R() * 0.4 }); o.keepouts.push({ x: q.x, z: q.z, r: 3.4 }); }
    }
    if (i % every(150) === 12 && !inTunnel(i)) {
      const side = R() < 0.5 ? 1 : -1, q = beside(side, 15, 6, 7);
      if (q) { boards[ad++ % ADS.length]!.push({ ...q, ry: turnTo(p, side) + side * 0.5 }); o.keepouts.push({ x: q.x, z: q.z, r: 7 }); }
    }
    if (i % every(190) === 30) {
      const side = R() < 0.5 ? 1 : -1, q = beside(side, 17, 8, 6);
      if (q) { stacks.push({ ...q, y: lowest(q.x, q.z, 6), ry: R() * TAU }); o.keepouts.push({ x: q.x, z: q.z, r: 9 }); }
    }
    if (i % every(phone ? 60 : 32) === 6) {
      const side = R() < 0.5 ? 1 : -1, big = R(), r = 5 + big * 6, q = beside(side, 20 + r + R() * 38, r, 9);
      if (q) { towers[Math.floor(R() * 3)]!.push({ ...q, y: lowest(q.x, q.z, r * 0.7), ry: R() * TAU, s: 0.55 + big * 0.95 }); o.keepouts.push({ x: q.x, z: q.z, r }); }
    }
  }
  put(lampPost(art), lamps, "lamps");
  trees.forEach((s, i) => put(planter(R, art, phone), s, `planter${i}`));
  boards.forEach((s, i) => put(billboard(i), s, `board${i}`));
  put(cargo(R, art), stacks, "cargo");
  if (o.theme !== "station" && o.theme !== "hyperlane") towers.forEach((s, i) => put(rockTower(R, 20 + i * 5, phone, art), s, `tower${i}`));
  /* Three gantries hang over the road where nothing else does. */
  {
    const spots: number[] = [];
    for (let k = 0; k < 200 && spots.length < 3; k++) {
      const i = Math.floor(N * (0.14 + 0.76 * ((k * 0.381966) % 1)));
      if (o.busy(i / N) || inTunnel(i) || spots.some((s) => Math.abs(s - i) < N * 0.16)) continue;
      const p = road[i]!;
      const legs = [-1, 1].every((s) => gap(p.x + p.nx * s * (p.hw + 6), p.z + p.nz * s * (p.hw + 6)) > 4.5 && o.keepouts.every((q) => Math.hypot(q.x - p.x - p.nx * s * (p.hw + 6), q.z - p.z - p.nz * s * (p.hw + 6)) > q.r + 1.5));
      if (!legs || line.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 26)) continue;
      spots.push(i);
      // Faces the racers coming toward it.
      put(gantry(p.hw, art), [{ x: p.x, y: p.y - 0.4, z: p.z, ry: Math.atan2(-p.nx, -p.nz) + Math.PI / 2 }], "gantry");
    }
  }

  const M = line.length;
  const cum = [0];
  for (let i = 0; i < M; i++) cum.push(cum[i]! + line[i]!.distanceTo(line[(i + 1) % M]!));
  const total = cum[M]!;
  const at = (s: number, out: THREE.Vector3) => {
    s = ((s % total) + total) % total;
    let lo = 0, hi = M;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m]! <= s) lo = m; else hi = m; }
    return out.lerpVectors(line[lo]!, line[(lo + 1) % M]!, (s - cum[lo]!) / Math.max(0.01, cum[lo + 1]! - cum[lo]!));
  };
  const a = v(0, 0, 0), c = v(0, 0, 0), mid = v(0, 0, 0), m4 = new THREE.Matrix4();
  for (const t of trains) t.at *= total / M;
  const step = (dt: number) => {
    for (const t of trains) {
      t.at += t.speed * dt;
      for (let i = 0; i < t.n; i++) {
        at(t.at - i * 14.6 - 5, a);
        at(t.at - i * 14.6 + 5, c);
        mid.addVectors(a, c).multiplyScalar(0.5);
        m4.lookAt(c, a, UP).setPosition(mid.x, mid.y + 0.25, mid.z);
        t.mesh.setMatrixAt(i, m4);
      }
      t.mesh.instanceMatrix.needsUpdate = true;
    }
  };
  step(0);
  return { update: step, dispose: () => {} };
}

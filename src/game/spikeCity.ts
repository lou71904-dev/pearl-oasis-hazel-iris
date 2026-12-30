/**
 * Generated architecture for the pack tracks. Replaces the old box-built city chunks.
 *
 * Every building is a smooth surface: lofted towers, domes, pods, arches, masts. A handful of
 * designs per world are built once and drawn as instances, so a whole city is a few dozen draw
 * calls and nothing to download. Windows, lit rooms and panel seams are drawn by the shader.
 */
import * as THREE from "three";
import { groundFieldFor } from "./spikeGround";

type RGB = [number, number, number];
export type BuildingKind =
  | "twist" | "bulge" | "tiers" | "sails" | "needle" | "arch" | "crystal" | "rocket"
  | "dome" | "pods" | "tanks" | "arena" | "vaults" | "mast";

export type CityStyle = {
  tall: BuildingKind[];
  low: BuildingKind[];
  /** Height multiplier for the tall buildings. */
  height: number;
  /** 1 = busy city, 0.5 = outpost. */
  density: number;
  glass: RGB;
  metal: RGB;
  /** Two window light colours and two accent light colours. */
  warm: RGB;
  cool: RGB;
  stripA: RGB;
  stripB: RGB;
  /** Share of windows that are lit. */
  lit: number;
};

/* ---------- surface shader pieces, used by spikeWorlds ---------- */

export const CITY_VERT_HEAD = /* glsl */ `
attribute vec2 aSurf;
attribute vec2 aSeed;
varying vec2 vCityUv;
flat varying vec2 vSurf;
flat varying vec2 vSeed;
varying float vCityY;`;
export const CITY_VERT = /* glsl */ `
vCityUv = uv;
vSurf = aSurf;
vSeed = aSeed;
vCityY = position.y;`;

export const CITY_FRAG_HEAD = /* glsl */ `
varying vec2 vCityUv;
flat varying vec2 vSurf;
flat varying vec2 vSeed;
varying float vCityY;
uniform vec3 uCGlass, uCMetal, uCWarm, uCCool, uCStripA, uCStripB;
uniform float uCLit;
float cHash(vec2 p) { return fract(sin(dot(p, vec2(41.31, 289.17))) * 43758.5453); }`;

export const CITY_SURFACE = /* glsl */ `
  float kind = floor(vSurf.x + 0.5);
  vec3 wN = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz) * (gl_FrontFacing ? 1.0 : -1.0);
  vec3 wT = normalize(cross(vec3(0.0, 1.0, 0.0), wN) + vec3(1e-4, 0.0, 0.0));
  vec3 wB = cross(wN, wT);
  vec4 grime = marsTri(vMarsW, wN, 0.07);
  vec3 strip = mix(uCStripA, uCStripB, step(0.62, vSeed.y));
  float dusty = 0.0;
  marsMetal = 0.0;
  if (kind < 0.5) {
    // Glazed wall: panes 1.2 m by 3 m. Rooms behind them are two or four panes wide.
    vec2 g = vCityUv / vec2(1.2, 3.0);
    float span = 2.0 + 2.0 * step(0.6, cHash(vec2(floor(vCityUv.y / 3.0), vSeed.x * 71.0)));
    vec2 g2 = vec2(g.x / span, g.y);
    vec2 id = floor(g2);
    vec2 f = fract(g);
    vec2 fr = fract(g2);
    vec2 w = fwidth(g);
    float blur = smoothstep(0.35, 1.1, max(w.x, w.y));
    vec2 lo = smoothstep(vec2(0.05, 0.17) - w, vec2(0.05, 0.17) + w, f);
    vec2 hi = 1.0 - smoothstep(vec2(0.95, 0.95) - w, vec2(0.95, 0.95) + w, f);
    float pane = mix(lo.x * lo.y * hi.x * hi.y, 0.74, blur);
    float r1 = cHash(id + vSeed.x * 91.0);
    float r2 = cHash(id.yx + vSeed.x * 37.0 + 5.0);
    float busy = 0.45 + 1.1 * cHash(vec2(id.y, vSeed.x * 53.0));
    float on = step(1.0 - uCLit * busy, r1);
    // Most rooms are dim, a few are bright, and curtains hide some of them.
    float r3 = cHash(id * 1.7 + vSeed.x * 19.0 + 2.0);
    vec3 lampCol = mix(uCWarm * uCWarm, uCCool, step(0.72, r2)) * (0.10 + 1.15 * r3 * r3 * r3);
    vec3 room = lampCol * 0.6;
    #ifdef CITY_ROOMS
      vec3 V = normalize(vMarsW - cameraPosition);
      vec3 ray = vec3(dot(V, wT), dot(V, wB), max(-dot(V, wN), 0.08));
      vec2 q = fr * 2.0 - 1.0;
      vec2 inv = 1.0 / (ray.xy + vec2(1e-4));
      vec2 k = abs(inv) - q * inv;
      float back = 1.5 / ray.z;
      float t = min(min(k.x, k.y), back);
      vec3 hit = vec3(q, 0.0) + ray * t;
      float ceil_ = smoothstep(0.9, 0.99, hit.y);
      float lampRow = ceil_ * smoothstep(0.25, 0.0, abs(fract(hit.z * 1.3) - 0.5));
      float wall = 0.32 + 0.4 * (1.0 - hit.z / 1.6);
      float desk = 1.0 - 0.55 * step(hit.y, -0.45 + 0.35 * step(0.5, cHash(id + floor(hit.x * 2.5)))) * step(1.2, hit.z);
      room = lampCol * mix((wall * desk + lampRow * 2.4), 0.6, clamp(blur + smoothstep(90.0, 200.0, distance(vMarsW, cameraPosition)), 0.0, 1.0));
    #endif
    float lit = mix(on, uCLit * 0.55, blur);
    room *= mix(1.0, 0.5 + 0.5 * step(0.25, fract(r3 * 13.0)) , step(f.y, 0.62));
    vec3 glass = uCGlass * (0.75 + 0.5 * mix(r2, 0.5, blur));
    vec3 frame = uCMetal * (0.55 + 0.3 * grime.b);
    diffuseColor.rgb = mix(frame, glass, pane);
    totalEmissiveRadiance += room * lit * pane * vSurf.y;
    marsRough = mix(0.5, 0.07 + 0.1 * r1 * (1.0 - blur) + 0.12 * blur, pane);
    marsMetal = mix(0.55, 0.92, pane);
    // Panes never sit perfectly flat, which is what makes real glass towers shimmer.
    marsBump = (wT * (r1 - 0.5) + wB * (r2 - 0.5)) * 0.05 * pane * (1.0 - blur);
    // Slab shadow under each floor line.
    diffuseColor.rgb *= 1.0 - 0.35 * smoothstep(0.80, 0.94, f.y) * (1.0 - blur);
    dusty = 0.25;
  } else if (kind < 1.5) {
    // Metal cladding with seams.
    vec2 g = vCityUv / vec2(3.2, 2.1);
    vec2 cell = floor(g);
    vec2 e = abs(fract(g) - 0.5);
    float w = max(fwidth(g.x), fwidth(g.y));
    float seam = smoothstep(0.485 - w, 0.497, max(e.x, e.y)) * (1.0 - smoothstep(0.12, 0.5, w));
    float tone = cHash(cell + vSeed.x * 17.0);
    diffuseColor.rgb = uCMetal * (0.72 + 0.3 * mix(tone, 0.5, smoothstep(0.2, 0.7, w)) + 0.35 * (grime.b - 0.5)) * (1.0 - seam * 0.6);
    marsRough = 0.42 + 0.25 * grime.b;
    marsMetal = 0.62;
    float port = step(0.93, tone) * step(e.x, 0.2) * step(e.y, 0.14) * vSurf.y;
    totalEmissiveRadiance += uCWarm * port * 1.2;
    dusty = 1.0;
  } else if (kind < 2.5) {
    // Light strip.
    diffuseColor.rgb = strip * 0.2;
    totalEmissiveRadiance += strip * 1.7 * vSurf.y;
    marsRough = 0.4;
  } else if (kind < 3.5) {
    // Structure: ribs, legs, trusses.
    diffuseColor.rgb = uCMetal * 0.34 * (0.7 + 0.6 * grime.b);
    marsRough = 0.55;
    marsMetal = 0.5;
    dusty = 0.7;
  } else {
    // Habitat glass: tinted, with greenery and light glowing through from inside.
    vec2 g = vCityUv / 2.6;
    g.x += 0.5 * mod(floor(g.y), 2.0);
    vec2 e = abs(fract(g) - 0.5);
    float w = max(fwidth(g.x), fwidth(g.y));
    float line = smoothstep(0.455 - w, 0.485, max(e.x, e.y)) * (1.0 - smoothstep(0.2, 0.8, w));
    float face = max(-dot(normalize(vMarsW - cameraPosition), wN), 0.0);
    vec3 inside = mix(uCWarm, uCCool, 0.25) * (0.10 + 0.55 * pow(face, 1.5)) * (0.55 + 0.9 * smoothstep(0.35, 0.7, grime.b));
    inside *= mix(vec3(1.0), vec3(0.55, 1.0, 0.5), 0.55 * smoothstep(9.0, 1.0, vCityY));
    diffuseColor.rgb = mix(uCGlass * 0.8, uCMetal * 0.5, line);
    totalEmissiveRadiance += inside * (1.0 - line) * vSurf.y * (0.35 + uCLit);
    marsRough = mix(0.06, 0.5, line);
    marsMetal = 0.75;
    dusty = 0.3;
  }
  float settle = smoothstep(0.45, 0.95, wN.y) * (0.35 + 0.7 * grime.b) + smoothstep(3.5, 0.0, vCityY) * 0.45;
  settle = clamp(settle * dusty * uRoofDust, 0.0, 0.85);
  diffuseColor.rgb = mix(diffuseColor.rgb, uDust, settle);
  marsRough = mix(marsRough, 0.95, settle);
  marsMetal *= 1.0 - settle;`;

/* ---------- modelling kit ---------- */

const GLASS = 0;
const METAL = 1;
const STRIP = 2;
const FRAME = 3;
const HABITAT = 4;
const TAU = Math.PI * 2;

type V3 = [number, number, number];
type Shape = (a: number) => number;
type Rnd = () => number;

export class Kit {
  pos: number[] = [];
  nrm: number[] = [];
  uv: number[] = [];
  surf: number[] = [];
  idx: number[] = [];
  /** fine 1 = close to the road, 0 = skyline. */
  constructor(readonly fine: number) {}

  seg(full: number, min = 8) {
    return Math.max(min, Math.round(full * (0.4 + 0.6 * this.fine)));
  }

  /** Parametric sheet, u and v in 0..1. Outside faces dv x du. Closed in u when `loop`. */
  sheet(nu: number, nv: number, f: (u: number, v: number) => V3, uvAt: (u: number, v: number) => [number, number], kind: number, glow = 1, loop = true) {
    const base = this.pos.length / 3;
    const row = nu + 1;
    const p: V3[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const at = f(i / nu, j / nv);
      p.push(at);
      this.pos.push(...at);
      this.uv.push(...uvAt(i / nu, j / nv));
      this.surf.push(kind, glow);
    }
    const n = new Float64Array(p.length * 3);
    const tri = (a: number, b: number, c: number) => {
      const [A, B, C] = [p[a]!, p[b]!, p[c]!];
      const x = (B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]);
      const y = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]);
      const z = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      if (x * x + y * y + z * z < 1e-14) return;
      this.idx.push(base + a, base + b, base + c);
      for (const k of [a, b, c]) {
        n[k * 3]! += x;
        n[k * 3 + 1]! += y;
        n[k * 3 + 2]! += z;
      }
    };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * row + i;
      tri(a, a + row, a + 1);
      tri(a + 1, a + row, a + row + 1);
    }
    if (loop) for (let j = 0; j <= nv; j++) for (let c = 0; c < 3; c++) {
      const a = (j * row) * 3 + c;
      const b = (j * row + nu) * 3 + c;
      n[a] = n[b] = n[a]! + n[b]!;
    }
    for (let k = 0; k < p.length; k++) {
      const l = Math.hypot(n[k * 3]!, n[k * 3 + 1]!, n[k * 3 + 2]!) || 1;
      this.nrm.push(n[k * 3]! / l, n[k * 3 + 1]! / l, n[k * 3 + 2]! / l);
    }
  }

  /** Turned profile of [radius, height] points. Hard edges between points unless `soft`. */
  lathe(pts: [number, number][], kind: number, o: { seg?: number; soft?: boolean; at?: [number, number]; glow?: number; shape?: Shape; yaw?: number } = {}) {
    const seg = o.seg ?? this.seg(36);
    const [cx, cz] = o.at ?? [0, 0];
    const big = Math.max(...pts.map((p) => p[0]));
    const around = Math.max(1, Math.round((TAU * big) / 2.4)) * 2.4;
    const run = [0];
    for (let i = 1; i < pts.length; i++) run.push(run[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
    const point = (r: number, y: number, u: number): V3 => {
      const a = u * TAU;
      const k = r * (o.shape ? o.shape(a) : 1);
      return [cx + Math.cos(a + (o.yaw ?? 0)) * k, y, cz + Math.sin(a + (o.yaw ?? 0)) * k];
    };
    if (o.soft) {
      const m = pts.length - 1;
      this.sheet(seg, m, (u, v) => {
        const p = pts[Math.round(v * m)]!;
        return point(p[0], p[1], u);
      }, (u, v) => [u * around, run[Math.round(v * m)]!], kind, o.glow ?? 1);
      return;
    }
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      this.sheet(seg, 1, (u, v) => (v < 0.5 ? point(a[0], a[1], u) : point(b[0], b[1], u)), (u, v) => [u * around, v < 0.5 ? run[i - 1]! : run[i]!], kind, o.glow ?? 1);
    }
  }

  tube(path: V3[], r: number | ((v: number) => number), kind: number, seg = 6, glow = 1) {
    const m = path.length - 1;
    const rad = typeof r === "number" ? () => r : r;
    const frames = path.map((_, i) => {
      const a = path[Math.max(0, i - 1)]!;
      const b = path[Math.min(m, i + 1)]!;
      const t = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      const n = new THREE.Vector3(0, 1, 0);
      if (Math.abs(t.y) > 0.92) n.set(1, 0, 0);
      n.addScaledVector(t, -n.dot(t)).normalize();
      return { n, b: new THREE.Vector3().crossVectors(n, t) };
    });
    let len = 0;
    const run = path.map((q, i) => (i ? (len += Math.hypot(q[0] - path[i - 1]![0], q[1] - path[i - 1]![1], q[2] - path[i - 1]![2])) : 0));
    const around = Math.max(1, Math.round((TAU * rad(0.5)) / 2.4)) * 2.4;
    this.sheet(seg, m, (u, v) => {
      const i = Math.round(v * m);
      const c = path[i]!;
      const fr = frames[i]!;
      const a = u * TAU;
      const k = rad(v);
      const x = Math.cos(a) * k;
      const y = Math.sin(a) * k;
      return [c[0] + fr.n.x * x + fr.b.x * y, c[1] + fr.n.y * x + fr.b.y * y, c[2] + fr.n.z * x + fr.b.z * y];
    }, (u, v) => [u * around, run[Math.round(v * m)]!], kind, glow);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("aSurf", new THREE.Float32BufferAttribute(this.surf, 2));
    g.setIndex(this.idx);
    return g;
  }
}

/** Plan outlines, radius as a function of angle. None of them has a square corner. */
const oval = (k: number): Shape => (a) => 1 / Math.hypot(Math.cos(a), Math.sin(a) / k);
const lobes = (n: number, depth: number): Shape => (a) => 1 + depth * Math.cos(a * n);
const soft4: Shape = (a) => (Math.abs(Math.cos(a)) ** 3.4 + Math.abs(Math.sin(a)) ** 3.4) ** (-1 / 3.4);
const round: Shape = () => 1;

type Tower = {
  shape: Shape;
  r: number;
  y0: number;
  h: number;
  /** Size, turn and sideways drift at height v in 0..1. */
  size?: (v: number) => number;
  turn?: (v: number) => number;
  drift?: (v: number) => [number, number];
  /** Tilts the roof line. */
  slant?: number;
  rows?: number;
};

const towerPoint = (t: Tower, a: number, v: number, out = 0): V3 => {
  const s = t.size?.(v) ?? 1;
  const w = t.turn?.(v) ?? 0;
  const [dx, dz] = t.drift?.(v) ?? [0, 0];
  const r = t.r * s * t.shape(a) + out;
  const y = t.y0 + t.h * v + (t.slant ?? 0) * Math.cos(a) * v ** 6;
  return [dx + Math.cos(a + w) * r, y, dz + Math.sin(a + w) * r];
};

const tower = (k: Kit, t: Tower, o: { kind?: number; glow?: number; bands?: number; ribs?: number; ribKind?: number; cap?: boolean } = {}) => {
  const seg = k.seg(44, 14);
  const rows = Math.max(3, Math.round((t.rows ?? 24) * (0.35 + 0.65 * k.fine)));
  const around = Math.max(4, Math.round((TAU * t.r) / 2.4)) * 2.4;
  k.sheet(seg, rows, (u, v) => towerPoint(t, u * TAU, v), (u, v) => [u * around, t.y0 + v * t.h], o.kind ?? GLASS, o.glow ?? 1);
  // Projecting ledges every few floors break up the wall and catch the light.
  const bands = Math.round((o.bands ?? 0) * (k.fine > 0.5 ? 1 : 0.5));
  for (let i = 1; i <= bands; i++) {
    const v = i / (bands + 1);
    const half = 0.42 / t.h;
    k.sheet(seg, 3, (u, q) => towerPoint(t, u * TAU, v + (q < 0.5 ? -half : half), q > 0.2 && q < 0.8 ? 0.55 : -0.05), (u, q) => [u * around, q], METAL, 0);
  }
  // Fins or light lines that follow the twist of the wall.
  const ribs = o.ribs ?? 0;
  for (let i = 0; i < ribs; i++) {
    const a = (i / ribs) * TAU;
    const wide = (o.ribKind === STRIP ? 0.16 : 0.3) / t.r;
    k.sheet(3, rows, (u, v) => towerPoint(t, a + (u - 0.5) * 2 * wide, v, u > 0.2 && u < 0.8 ? (o.ribKind === STRIP ? 0.22 : 0.62) : -0.1), (u, v) => [u, v * t.h], o.ribKind ?? METAL, 1, false);
  }
  if (o.cap !== false) {
    k.sheet(seg, 2, (u, v) => {
      const edge = towerPoint(t, u * TAU, 1);
      const [dx, dz] = t.drift?.(1) ?? [0, 0];
      const q = v < 0.4 ? 1 : v < 0.9 ? 0.94 : 0;
      const drop = v < 0.4 ? 0 : -0.9;
      return [dx + (edge[0] - dx) * q, (v > 0.9 ? t.y0 + t.h : edge[1]) + drop, dz + (edge[2] - dz) * q];
    }, (u, v) => [u * around, v * t.r], METAL, 0);
  }
};

/** Round plinth. Runs well below ground so slopes never show a gap. */
const plinth = (k: Kit, r: number, shape: Shape = round) => {
  k.lathe([[r * 1.16, -9], [r * 1.16, 0.7], [r * 1.12, 0.9]], METAL, { shape, glow: 0 });
  k.lathe([[r * 1.12, 0.9], [r * 1.1, 0.9]], STRIP, { shape, glow: 0.7 });
  k.lathe([[r * 1.1, 0.9], [r * 0.9, 1.3]], METAL, { shape, glow: 0 });
};

const mastTop = (k: Kit, y: number, h: number, at: [number, number] = [0, 0]) => {
  k.lathe([[0.5, y - 1], [0.32, y + h * 0.55], [0.12, y + h]], FRAME, { seg: 6, soft: true, at });
  k.lathe([[0.001, y + h - 0.2], [0.34, y + h + 0.15], [0.001, y + h + 0.5]], STRIP, { seg: 6, soft: true, at, glow: 1.4 });
};

const arcPts = (n: number, f: (v: number) => V3) => Array.from({ length: n + 1 }, (_, i) => f(i / n));

/** Dome of radius r with a glazed skin and ribs. */
const dome = (k: Kit, r: number, at: [number, number], y: number, squash = 0.78, kind = HABITAT) => {
  const n = k.seg(12, 6);
  k.lathe(Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * Math.PI * 0.5;
    return [Math.cos(a) * r, y + Math.sin(a) * r * squash] as [number, number];
  }), kind, { soft: true, at });
  if (k.fine < 0.5) return;
  const ribs = Math.max(6, Math.round(r * 0.9));
  for (let i = 0; i < ribs; i++) {
    const a = (i / ribs) * TAU;
    k.tube(arcPts(9, (v) => {
      const b = v * Math.PI * 0.48;
      const c = Math.cos(b) * r * 1.01;
      return [at[0] + Math.cos(a) * c, y + Math.sin(b) * r * squash * 1.01, at[1] + Math.sin(a) * c];
    }), 0.13, FRAME, 4);
  }
};

const BUILD: Record<BuildingKind, (k: Kit, R: Rnd) => void> = {
  twist: (k, R) => {
    const shape = [soft4, lobes(3, 0.1), oval(0.68)][Math.floor(R() * 3)]!;
    const h = 62 + R() * 58;
    const r = 8.5 + R() * 3;
    const turn = (0.7 + R() * 1.1) * (R() < 0.5 ? -1 : 1);
    plinth(k, r, shape);
    const t: Tower = { shape, r, y0: 1, h, size: (v) => 1 - 0.42 * v ** 1.5, turn: (v) => turn * v, slant: 2.5 + R() * 4 };
    tower(k, t, { bands: Math.round(h / 11), ribs: 4, ribKind: STRIP });
    tower(k, { ...t, r: r * 1.06, y0: 1, h: 7, size: () => 1, turn: () => 0, slant: 0, rows: 2 }, { kind: GLASS, glow: 1.5 });
    mastTop(k, h + 1, 12 + R() * 10);
  },
  bulge: (k, R) => {
    const h = 56 + R() * 44;
    const r = 8 + R() * 2.5;
    plinth(k, r);
    const size = (v: number) => 0.84 + 0.38 * Math.sin(Math.min(1, v * 1.12 + 0.06) * Math.PI) ** 0.8 - 0.62 * v ** 5;
    const t: Tower = { shape: round, r, y0: 1, h, size, rows: 28 };
    tower(k, t);
    // Crossing diagonals, like a structural diagrid.
    const n = k.fine > 0.5 ? 7 : 4;
    for (let i = 0; i < n; i++) for (const way of [-1, 1]) {
      k.tube(arcPts(k.seg(18, 8), (v) => towerPoint(t, (i / n) * TAU + way * v * 2.1, v * 0.97, 0.12)), way > 0 ? 0.2 : 0.16, way > 0 ? STRIP : METAL, 4, 0.8);
    }
    const top = r * size(1);
    k.lathe([[top, h + 1], [top * 0.75, h + 2.6], [top * 0.3, h + 3.8], [0.01, h + 4.2]], METAL, { soft: true });
    mastTop(k, h + 4, 9);
  },
  tiers: (k, R) => {
    const shape = R() < 0.5 ? lobes(3, 0.14) : oval(0.74);
    let y = 1;
    let r = 12 + R() * 4;
    const n = 4 + Math.floor(R() * 2);
    plinth(k, r, shape);
    for (let i = 0; i < n; i++) {
      const h = (10 + R() * 9) * (1 + i * 0.16);
      const yaw = i * 0.42;
      const t: Tower = { shape, r, y0: y, h, turn: () => yaw, size: (v) => 1 - 0.07 * v, rows: 5 };
      tower(k, t, { bands: Math.round(h / 9), cap: false });
      // Garden terrace with a glowing lip.
      const lip = r * 0.93;
      k.lathe([[lip, y + h - 0.1], [lip + 1.1, y + h + 0.3], [lip + 1.1, y + h + 1.1]], METAL, { shape, yaw, glow: 0 });
      k.lathe([[lip + 1.1, y + h + 1.1], [lip + 0.75, y + h + 1.15]], STRIP, { shape, yaw });
      k.lathe([[lip + 0.75, y + h + 0.6], [r * 0.3, y + h + 0.7]], METAL, { shape, yaw, glow: 0 });
      y += h + 0.6;
      r *= 0.76;
    }
    k.lathe([[r * 1.1, y - 0.5], [r * 0.95, y + 3], [r * 0.4, y + 6.5], [0.4, y + 9]], METAL, { soft: true });
    mastTop(k, y + 9, 14);
  },
  sails: (k, R) => {
    const h = 66 + R() * 46;
    const r = 9 + R() * 2;
    const lean = 4 + R() * 3;
    plinth(k, r * 1.25);
    const blade = (side: number, tall: number): Tower => ({
      shape: oval(0.42), r, y0: 1, h: tall, rows: 26,
      size: (v) => 1 - 0.55 * v ** 2.2,
      drift: (v) => [0, side * (4.6 + lean * Math.sin(v * Math.PI * 0.9) - 2.4 * v)],
      slant: side * 5,
    });
    const a = blade(1, h);
    const b = blade(-1, h * 0.82);
    tower(k, a, { ribs: 2, ribKind: STRIP });
    tower(k, b, { ribs: 2, ribKind: STRIP });
    for (const v of [0.3, 0.52, 0.72]) {
      const y = 1 + h * 0.82 * v;
      const z0 = a.drift!((y - 1) / a.h)[1];
      const z1 = b.drift!(v)[1];
      k.tube(arcPts(6, (q) => [0, y + Math.sin(q * Math.PI) * 0.8, z1 + (z0 - z1) * q]), 1.5, GLASS, k.seg(12, 6), 1.5);
    }
  },
  needle: (k, R) => {
    const h = 58 + R() * 44;
    plinth(k, 7);
    k.lathe(Array.from({ length: 11 }, (_, i) => [1.7 + 4.6 * (1 - i / 10) ** 3, 1 + (h * i) / 10] as [number, number]), METAL, { soft: true, seg: k.seg(20) });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      k.tube(arcPts(8, (v) => {
        const c = 1.85 + 4.6 * (1 - v) ** 3;
        return [Math.cos(a) * c, 1 + h * v, Math.sin(a) * c];
      }), 0.16, STRIP, 4);
    }
    const s = 8 + R() * 3;
    k.lathe([[1.6, h - 4], [s * 0.6, h - 1.4], [s, h + 0.8]], METAL, { soft: true });
    k.lathe([[s, h + 0.8], [s * 1.03, h + 1.1]], STRIP);
    k.lathe([[s * 1.03, h + 1.1], [s * 0.88, h + 4.9]], GLASS, { glow: 1.7 });
    k.lathe([[s * 0.88, h + 4.9], [s * 0.6, h + 6.4], [s * 0.18, h + 7.4], [0.6, h + 9]], METAL, { soft: true, glow: 0 });
    mastTop(k, h + 9, 16);
  },
  arch: (k, R) => {
    const r = 20 + R() * 9;
    const wide = 5.2;
    for (const s of [-1, 1]) k.lathe([[7.4, -9], [7.4, 0.8], [6.4, 1.3]], METAL, { at: [s * r, 0], glow: 0 });
    const n = k.seg(40, 16);
    const path = arcPts(n, (v) => {
      const a = v * Math.PI;
      return [Math.cos(a) * r, Math.sin(a) * r * 1.42, 0];
    });
    // Oval section that slims toward the crown.
    k.sheet(k.seg(22, 10), n, (u, v) => {
      const i = Math.round(v * n);
      const c = path[i]!;
      const a = v * Math.PI;
      const q = u * TAU;
      const s = 1 - 0.42 * Math.sin(a);
      const nx = Math.cos(a);
      const ny = Math.sin(a) / 1.2;
      const l = Math.hypot(nx, ny);
      const out = Math.cos(q) * wide * 0.72 * s;
      return [c[0] + (nx / l) * out, c[1] + (ny / l) * out, Math.sin(q) * wide * s];
    }, (u, v) => [u * 28.8, v * Math.PI * r * 1.2], GLASS, 1.1);
    for (const z of [-1, 1]) k.tube(arcPts(n, (v) => {
      const a = v * Math.PI;
      const s = 1 - 0.42 * Math.sin(a);
      return [Math.cos(a) * r, Math.sin(a) * r * 1.42, z * (wide * s + 0.1)];
    }), 0.24, STRIP, 5);
  },
  crystal: (k, R) => {
    const n = 5 + Math.floor(R() * 3);
    k.lathe([[11, -9], [10.5, 0.4], [6, 1.6], [0.01, 2]], FRAME, { soft: true });
    for (let i = 0; i < n; i++) {
      const lead = i === 0;
      const a = (i / Math.max(1, n - 1)) * TAU + R();
      const d = lead ? 0 : 4 + R() * 3.4;
      const h = lead ? 48 + R() * 34 : 16 + R() * 26;
      const r = lead ? 5.6 : 2.3 + R() * 1.7;
      const tilt = lead ? 0.04 : 0.16 + R() * 0.2;
      const sides = 6;
      const at = (q: number, y: number, rad: number): V3 => {
        const b = q * TAU + i;
        return [Math.cos(a) * (d + y * tilt) + Math.cos(b) * rad, y, Math.sin(a) * (d + y * tilt) + Math.sin(b) * rad];
      };
      // Separate faces so the facets stay crisp.
      for (let s = 0; s < sides; s++) {
        const u0 = s / sides;
        const u1 = (s + 1) / sides;
        k.sheet(1, 3, (u, v) => at(u < 0.5 ? u0 : u1, h * [0, 0.45, 0.82, 1][Math.round(v * 3)]!, r * [0.86, 1, 0.8, 0.02][Math.round(v * 3)]!), (u, v) => [(s + u) * 2.4 * Math.max(1, Math.round(r / 2.4)), v * h], s % 3 === 0 ? HABITAT : GLASS, s % 3 === 0 ? 1.8 : 0.8, false);
      }
      if (lead || R() < 0.4) k.tube([at(0, 0, r * 0.9), at(0, h * 0.45, r * 1.02), at(0, h * 0.82, r * 0.82), at(0, h, 0.02)], 0.15, STRIP, 4);
    }
  },
  rocket: (k, R) => {
    const h = 44 + R() * 14;
    const r = 4.2;
    k.lathe([[15, -9], [15, 0.5], [14.4, 0.9]], METAL, { glow: 0 });
    k.lathe([[14.4, 0.9], [14, 0.9]], STRIP);
    k.lathe([[14, 0.9], [0.01, 0.9]], FRAME);
    k.lathe([[r * 0.8, 4], [r, 5.5], [r, h * 0.72], [r * 0.93, h * 0.8], [r * 0.7, h * 0.9], [r * 0.35, h * 0.97], [0.01, h]], METAL, { soft: true, glow: 0 });
    k.lathe([[r * 1.01, h * 0.34], [r * 1.01, h * 0.34 + 1.2]], STRIP);
    k.lathe([[r * 1.01, h * 0.6], [r * 1.01, h * 0.6 + 3.4]], GLASS, { glow: 1.4 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.4;
      const c = Math.cos(a);
      const s = Math.sin(a);
      k.sheet(6, 8, (u, v) => {
        const q = u * TAU;
        const out = r * 0.8 + (3.6 * (1 - v) ** 1.6 + 0.3) * (0.5 + 0.5 * Math.cos(q));
        const thick = Math.sin(q) * 0.32;
        return [c * out - s * thick, 1.2 + v * 13, s * out + c * thick];
      }, (u, v) => [u * 3, v * 13], METAL, 0);
      k.lathe([[0.7, 4.4], [1.15, 2.2]], FRAME, { at: [Math.cos(a + 0.8) * 1.9, Math.sin(a + 0.8) * 1.9], seg: 10 });
    }
    // Service tower with swing arms.
    const legs: [number, number][] = [[9.2, -1.3], [9.2, 1.3], [11.4, 0]];
    for (const [x, z] of legs) k.tube([[x, 0, z], [x, h * 0.94, z]], 0.26, FRAME, 5);
    const steps = k.fine > 0.5 ? 14 : 6;
    for (let i = 0; i < steps; i++) for (let l = 0; l < 3; l++) {
      const a = legs[l]!;
      const b = legs[(l + 1) % 3]!;
      k.tube([[a[0], (h * 0.94 * i) / steps, a[1]], [b[0], (h * 0.94 * (i + 1)) / steps, b[1]]], 0.11, FRAME, 4);
    }
    for (const v of [0.45, 0.68]) k.tube([[9.4, h * v, 0], [r, h * v, 0]], 0.55, METAL, 8);
  },
  dome: (k, R) => {
    const r = 9 + R() * 5;
    k.lathe([[r * 1.1, -9], [r * 1.1, 1.4], [r * 1.02, 2.1]], METAL, { glow: 1 });
    k.lathe([[r * 1.02, 2.1], [r * 0.99, 2.2]], STRIP);
    dome(k, r, [0, 0], 2.1);
    k.lathe([[1.5, r * 0.78 + 1.9], [1.2, r * 0.78 + 3], [0.01, r * 0.78 + 3.3]], METAL, { soft: true, seg: 12 });
    const n = 2 + Math.floor(R() * 2);
    const turn = R() * TAU;
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU;
      const d = r * 1.75;
      const q = 3.4 + R() * 2;
      const at: [number, number] = [Math.cos(a) * d, Math.sin(a) * d];
      k.lathe([[q * 1.1, -9], [q * 1.1, 1], [q, 1.5]], METAL, { at, glow: 1 });
      dome(k, q, at, 1.5, 0.9, i % 2 ? METAL : HABITAT);
      // Airlock corridor.
      k.tube([[Math.cos(a) * r * 0.96, 1.9, Math.sin(a) * r * 0.96], [at[0] - Math.cos(a) * q * 0.9, 1.9, at[1] - Math.sin(a) * q * 0.9]], 1.25, METAL, k.seg(12, 6), 1);
    }
  },
  pods: (k, R) => {
    const n = 4 + Math.floor(R() * 3);
    k.lathe([[2.6, -9], [2.2, 5], [2.6, 22 + n * 1.5]], METAL, { soft: true, seg: k.seg(16) });
    k.lathe([[2.62, 1], [2.62, 1.5]], STRIP);
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + R() * 0.4;
      const y = 6 + i * 4.3;
      const len = 6.2 + R() * 2.2;
      const r = 2 + R() * 0.45;
      const dir: V3 = [Math.cos(a), 0, Math.sin(a)];
      const m = k.seg(12, 8);
      const along = (v: number): V3 => [dir[0] * (1.6 + len * v), y, dir[2] * (1.6 + len * v)];
      k.tube(arcPts(m, along), (v) => r * Math.min(1, Math.sqrt(Math.max(0, 1 - Math.max(0, (v - 0.72) / 0.28) ** 2)) + 0.001), METAL, k.seg(18, 8), 1);
      k.tube(arcPts(1, (v) => along(0.55 + v * 0.12)), r * 1.03, GLASS, k.seg(18, 8), 1.9);
      k.tube(arcPts(1, (v) => along(0.3 + v * 0.03)), r * 1.03, STRIP, k.seg(18, 8), 0.8);
    }
    const top = 22 + n * 1.5;
    dome(k, 3.6, [0, 0], top, 0.8);
    k.lathe([[2.6, top - 1.4], [3.7, top]], METAL, { soft: true });
    mastTop(k, top + 2.8, 8);
  },
  tanks: (k, R) => {
    k.lathe([[14, -9], [14, 0.5], [0.01, 0.6]], METAL, { glow: 0 });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.5;
      const at: [number, number] = [Math.cos(a) * 7.6, Math.sin(a) * 7.6];
      const r = 3.7 + R() * 0.9;
      if (i < 2) {
        const c = r + 2.4;
        k.lathe(Array.from({ length: k.seg(14, 8) + 1 }, (_, j, l = k.seg(14, 8)) => [Math.sin((j / l) * Math.PI) * r + 0.001, c - Math.cos((j / l) * Math.PI) * r] as [number, number]), METAL, { soft: true, at });
        k.lathe([[r * 1.02, c - 0.2], [r * 1.02, c + 0.2]], STRIP, { at, glow: 0.8 });
        for (let q = 0; q < 6; q++) {
          const b = (q / 6) * TAU;
          k.tube([[at[0] + Math.cos(b) * r * 0.98, 0, at[1] + Math.sin(b) * r * 0.98], [at[0] + Math.cos(b) * r * 0.98, c, at[1] + Math.sin(b) * r * 0.98]], 0.17, FRAME, 5);
        }
      } else {
        const h = 17 + R() * 9;
        k.lathe([[r * 0.8, 0.5], [r * 0.8, h], [r * 0.66, h + 1.5], [r * 0.3, h + 2.3], [0.01, h + 2.5]], METAL, { at });
        for (let y = 4; y < h; y += 5) k.lathe([[r * 0.83, y], [r * 0.83, y + 0.3]], STRIP, { at, glow: 0.7 });
      }
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU;
      k.tube(arcPts(10, (v) => [Math.cos(a + v * 1.9) * 9.2, 1.2 + Math.sin(v * Math.PI) * (5 + i * 1.2), Math.sin(a + v * 1.9) * 9.2]), 0.34, METAL, 6, 0);
    }
    const h = 27 + R() * 8;
    k.lathe([[1.3, 0], [0.75, h]], METAL, { soft: true, seg: 10, at: [1.5, 0], glow: 0 });
    k.lathe([[0.9, h], [0.95, h + 0.7]], STRIP, { seg: 10, at: [1.5, 0], glow: 1.4 });
  },
  arena: (k, R) => {
    const r = 15 + R() * 4;
    const shape = oval(0.76);
    const wave = 2.4 + R() * 1.6;
    k.lathe([[r * 1.06, -9], [r * 1.06, 0.8], [r, 1.2]], METAL, { shape, glow: 0 });
    const n = k.seg(64, 24);
    const edge = (a: number) => 10 + wave * Math.cos(a * 2);
    const ring = (u: number, s: number, y: number): V3 => [Math.cos(u * TAU) * r * s * shape(u * TAU), y, Math.sin(u * TAU) * r * s * shape(u * TAU)];
    // Leaning glass bowl under a saddle-shaped roof.
    k.sheet(n, 4, (u, v) => ring(u, 0.86 + 0.22 * v, 1.2 + (edge(u * TAU) - 1.2) * v), (u, v) => [u * 96, v * 9], GLASS, 1.5);
    k.sheet(n, 1, (u, v) => ring(u, 1.08 + v * 0.015, edge(u * TAU) + v * 0.7), (u, v) => [u * 96, v], STRIP);
    k.sheet(n, 6, (u, v) => {
      const s = 1.095 - 0.72 * v;
      return ring(u, s, edge(u * TAU) * (1 - v * 0.2) + 0.7 + 2.6 * Math.sin(v * Math.PI * 0.6));
    }, (u, v) => [u * 96, v * 12], METAL, 0);
    k.sheet(n, 3, (u, v) => ring(u, 0.375 * (1 - v) + 0.001, 10.4 + wave * 0.1 * Math.cos(u * TAU * 2) * (1 - v) + 1.2 * v), (u, v) => [u * 36, v * 5], HABITAT, 1.6);
    if (k.fine > 0.5) for (let i = 0; i < 20; i++) {
      const u = i / 20;
      k.tube([ring(u, 1.04, 0), ring(u, 1.14, edge(u * TAU) + 0.4), ring(u, 0.86, edge(u * TAU) + 2.3)], 0.2, FRAME, 4);
    }
  },
  vaults: (k, R) => {
    const n = 3;
    const len = 21 + R() * 7;
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 8.6;
      const l = len * (i === 1 ? 1 : 0.82);
      const r = i === 1 ? 4.5 : 3.8;
      // Half-buried tube with rounded ends.
      const m = k.seg(20, 10);
      k.tube(arcPts(m, (v) => [x, 0.4, (v - 0.5) * l]), (v) => {
        const e = Math.max(0, Math.abs(v - 0.5) * 2 - 0.72) / 0.28;
        return r * Math.sqrt(Math.max(0.0004, 1 - e * e));
      }, i === 1 ? HABITAT : METAL, k.seg(26, 12), 1);
      if (k.fine > 0.5) for (let j = -3; j <= 3; j++) k.tube(arcPts(12, (v) => [x + Math.cos(v * Math.PI) * r * 1.02, 0.4 + Math.sin(v * Math.PI) * r * 1.02, (j / 9) * l]), 0.15, j % 2 ? FRAME : STRIP, 4, 0.7);
    }
    k.tube([[-8.6, 1.6, 0], [8.6, 1.6, 0]], 1.4, METAL, k.seg(12, 6), 1);
    k.lathe([[2.4, 0], [2.1, 9], [2.6, 10.5]], METAL, { soft: true, at: [12.4, 5], seg: k.seg(16) });
    dome(k, 2.6, [12.4, 5], 10.5, 0.7);
  },
  mast: (k, R) => {
    const h = 40 + R() * 34;
    k.lathe([[5.2, -9], [5.2, 0.5], [0.01, 0.7]], METAL, { glow: 0 });
    const foot = (i: number, v: number): V3 => {
      const a = (i / 3) * TAU;
      const r = 0.6 + 3.2 * (1 - v) ** 1.5;
      return [Math.cos(a) * r, 0.5 + h * v, Math.sin(a) * r];
    };
    for (let i = 0; i < 3; i++) k.tube(arcPts(8, (v) => foot(i, v)), 0.2, FRAME, 5);
    const n = k.fine > 0.5 ? 13 : 6;
    for (let j = 0; j < n; j++) for (let i = 0; i < 3; i++) {
      k.tube([foot(i, j / n), foot((i + 1) % 3, (j + 1) / n)], 0.09, FRAME, 3);
      if (k.fine > 0.5) k.tube([foot(i, j / n), foot((i + 1) % 3, j / n)], 0.07, FRAME, 3);
    }
    for (let i = 0; i < 3; i++) {
      const a = R() * TAU;
      const v = 0.55 + i * 0.15;
      const r = 2 + R() * 1.3;
      const c: V3 = [Math.cos(a) * 1.7, 0.5 + h * v, Math.sin(a) * 1.7];
      // Dish facing outward.
      const m = 6;
      k.tube(arcPts(m, (q) => [c[0] + Math.cos(a) * q * q * r * 0.42, c[1], c[2] + Math.sin(a) * q * q * r * 0.42]), (q) => r * Math.max(0.03, q), METAL, k.seg(16, 8), 0);
      k.tube([c, [c[0] + Math.cos(a) * r * 0.8, c[1], c[2] + Math.sin(a) * r * 0.8]], 0.07, FRAME, 4);
    }
    k.lathe([[2, h * 0.5], [2.2, h * 0.5 + 0.3]], STRIP, { seg: 12 });
    mastTop(k, h, 6);
  },
};

/** Ground radius each design needs, before scaling. */
const FOOT: Record<BuildingKind, number> = {
  twist: 13, bulge: 12.5, tiers: 19, sails: 16, needle: 9, arch: 34, crystal: 13, rocket: 15,
  dome: 26, pods: 11, tanks: 14.5, arena: 21, vaults: 17, mast: 6,
};

/* ---------- layout ---------- */

const random = (seed: number): Rnd => {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export type Keepout = { x: number; z: number; r: number };

export function buildCity(style: CityStyle, o: {
  curve: THREE.Curve<THREE.Vector3>;
  halfWidthAt: (t: number) => number;
  /** Extra road ribbons that are not on the main lap. */
  branches: { x: number; z: number; hw: number }[];
  keepouts: Keepout[];
  center: { x: number; z: number };
  radius: number;
  seed: number;
  phone: boolean;
  shadows: boolean;
  material: THREE.Material;
}): { group: THREE.Group; count: number; spires: THREE.Vector3[]; dispose: () => void } {
  const R = random(o.seed);
  const field = groundFieldFor(o.curve);
  const len = o.curve.getLength();

  // Every stretch of road, so no footprint can reach one, whichever deck it is on.
  const CELL = 24;
  const roads = new Map<number, { x: number; z: number; hw: number }[]>();
  const key = (gx: number, gz: number) => (gx + 4096) * 8192 + gz + 4096;
  const addRoad = (x: number, z: number, hw: number) => {
    const k = key(Math.floor(x / CELL), Math.floor(z / CELL));
    const l = roads.get(k);
    if (l) l.push({ x, z, hw });
    else roads.set(k, [{ x, z, hw }]);
  };
  const n = Math.ceil(len / 3);
  const p = new THREE.Vector3();
  const lap: { x: number; z: number; hw: number; nx: number; nz: number }[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / n;
    o.curve.getPointAt(t, p);
    const tan = o.curve.getTangentAt(t);
    const l = Math.hypot(tan.x, tan.z) || 1;
    const hw = o.halfWidthAt(t);
    addRoad(p.x, p.z, hw);
    lap.push({ x: p.x, z: p.z, hw, nx: -tan.z / l, nz: tan.x / l });
  }
  for (const b of o.branches) addRoad(b.x, b.z, b.hw);
  /** Gap between a circle's edge and the nearest road edge. */
  const roadGap = (x: number, z: number, r: number) => {
    const reach = Math.ceil((r + 60) / CELL);
    const gx = Math.floor(x / CELL);
    const gz = Math.floor(z / CELL);
    let gap = 60;
    for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) {
      for (const s of roads.get(key(gx + a, gz + b)) ?? []) gap = Math.min(gap, Math.hypot(s.x - x, s.z - z) - s.hw - r);
    }
    return gap;
  };

  type Spot = { kind: BuildingKind; variant: number; x: number; z: number; y: number; s: number; yaw: number; near: boolean; seed: number };
  const spots: Spot[] = [];
  const taken: Keepout[] = o.keepouts.slice();
  const VARIANTS = o.phone ? 1 : 2;
  const nearM = o.phone ? 20 : 34;
  const tryAt = (kind: BuildingKind, x: number, z: number, s: number, minGap: number, yaw: number) => {
    const r = FOOT[kind] * s;
    if (Math.hypot(x - o.center.x, z - o.center.z) + r > o.radius * 0.93) return false;
    const gap = roadGap(x, z, r);
    if (gap < minGap) return false;
    for (const t of taken) if (Math.hypot(t.x - x, t.z - z) < t.r + r + 1.5) return false;
    // Sit on the lowest ground under the footprint. The plinth covers the rest of the slope.
    let low = Infinity;
    let top = -Infinity;
    for (let i = 0; i < 9; i++) {
      const a = (i / 8) * TAU;
      const d = i === 8 ? 0 : r * 0.7;
      const y = field.heightAtQuick(x + Math.cos(a) * d, z + Math.sin(a) * d);
      if (y < -40) return false;
      low = Math.min(low, y);
      top = Math.max(top, y);
    }
    if (top - low > 5.5) return false;
    taken.push({ x, z, r });
    spots.push({ kind, variant: Math.floor(R() * VARIANTS), x, z, y: low + (top - low) * 0.35, s, yaw, near: gap < nearM, seed: R() });
    return true;
  };
  const pick = <T,>(l: T[]) => l[Math.floor(R() * l.length)]!;
  const amount = style.density * (o.phone ? 0.6 : 1);

  // 1. Street front: mostly low buildings, facing the road.
  for (const side of [-1, 1]) {
    let i = Math.floor(R() * 8);
    while (i < lap.length) {
      const s = lap[i]!;
      const kind = R() < 0.62 ? pick(style.low) : R() < 0.35 ? "mast" as const : pick(style.tall);
      const scale = (style.low.includes(kind) ? 0.62 : 0.6) + R() * 0.26;
      const r = FOOT[kind] * scale;
      const d = s.hw + 14 + r + R() * 7;
      const ok = tryAt(kind, s.x + s.nx * d * side, s.z + s.nz * d * side, scale, 13, Math.atan2(-s.nx * side, -s.nz * side) + (R() - 0.5) * 0.5);
      i += Math.max(2, Math.round(((ok ? r * 2 + 5 : 9) + R() * 16) / amount / 3));
    }
  }
  // 2. Downtown clusters: the tallest towers, set back from the lap.
  const hubs = Array.from({ length: 5 }, () => {
    const s = pick(lap);
    const side = R() < 0.5 ? -1 : 1;
    const d = s.hw + 70 + R() * 60;
    return { x: s.x + s.nx * d * side, z: s.z + s.nz * d * side };
  });
  const wanted = Math.round(105 * amount);
  for (let tries = 0, placed = 0; tries < wanted * 9 && placed < wanted; tries++) {
    const h = pick(hubs);
    const a = R() * TAU;
    const d = 95 * R() ** 0.7;
    const core = 1 - d / 95;
    const kind = R() < 0.86 ? pick(style.tall) : pick(style.low);
    const s = (0.72 + 0.5 * core + R() * 0.28) * (style.tall.includes(kind) ? style.height : 0.8);
    if (tryAt(kind, h.x + Math.cos(a) * d, h.z + Math.sin(a) * d, s, 24, R() * TAU)) placed++;
  }
  // 3. Everything else out to the hills.
  const spread = Math.round(85 * amount);
  for (let tries = 0, placed = 0; tries < spread * 9 && placed < spread; tries++) {
    const a = R() * TAU;
    const d = o.radius * 0.9 * Math.sqrt(R());
    const kind = R() < 0.5 ? pick(style.tall) : R() < 0.2 ? "mast" as const : pick(style.low);
    if (tryAt(kind, o.center.x + Math.cos(a) * d, o.center.z + Math.sin(a) * d, (0.7 + R() * 0.5) * (style.tall.includes(kind) ? style.height * 0.9 : 0.9), 26, R() * TAU)) placed++;
  }

  /* --- one instanced mesh per design and detail level --- */
  const group = new THREE.Group();
  group.name = "worldCity";
  const lots = new Map<string, Spot[]>();
  for (const s of spots) {
    const k = `${s.kind}|${s.variant}|${s.near ? 1 : 0}`;
    const l = lots.get(k);
    if (l) l.push(s);
    else lots.set(k, [s]);
  }
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const roofs: { at: THREE.Vector3; rank: number }[] = [];
  const meshes: THREE.InstancedMesh[] = [];
  for (const [name, list] of lots) {
    const [kind, variant, near] = name.split("|") as [BuildingKind, string, string];
    const kit = new Kit(near === "1" ? (o.phone ? 0.55 : 1) : (o.phone ? 0 : 0.15));
    const code = [...kind].reduce((a, c) => a * 31 + c.charCodeAt(0), 7);
    // Same dice for both detail levels, so a design keeps its proportions.
    BUILD[kind](kit, random(o.seed * 101 + code + Number(variant) * 977));
    const geo = kit.geometry();
    geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap((s) => [s.seed, (s.seed * 7.31) % 1])), 2));
    const mesh = new THREE.InstancedMesh(geo, o.material, list.length);
    mesh.name = `city:${kind}`;
    geo.computeBoundingBox();
    const tall = geo.boundingBox!.max.y;
    for (const s of list) roofs.push({ at: new THREE.Vector3(s.x, s.y + tall * s.s * 0.97, s.z), rank: tall * s.s + (s.near ? 25 : 0) });
    list.forEach((s, i) => {
      q.setFromAxisAngle(up, s.yaw);
      mesh.setMatrixAt(i, m.compose(new THREE.Vector3(s.x, s.y, s.z), q, new THREE.Vector3(s.s, s.s, s.s)));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.castShadow = o.shadows && near === "1";
    mesh.receiveShadow = o.shadows;
    meshes.push(mesh);
    group.add(mesh);
  }
  group.userData.stats = {
    buildings: spots.length,
    near: spots.filter((s) => s.near).length,
    drawCalls: meshes.length,
    triangles: meshes.reduce((a, x) => a + (x.geometry.index!.count / 3) * x.count, 0),
    closestToRoadM: Math.min(...spots.map((s) => roadGap(s.x, s.z, FOOT[s.kind] * s.s))),
  };
  return {
    group,
    count: spots.length,
    spires: roofs.sort((a, b) => b.rank - a.rank).slice(0, 7).map((r) => r.at),
    dispose: () => {
      for (const x of meshes) {
        x.geometry.dispose();
        x.dispose();
      }
    },
  };
}

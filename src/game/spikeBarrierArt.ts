import * as THREE from "three";
import { OFFROAD_WALL_M } from "./spikeCourses";
import { newSweepFrame, resolveSweepApi, sweepFrame, sweepPoint, sweepTs, type SweepApi } from "./spikeSweep";

/**
 * Spike Art r3 A3 — theme-coloured LOW barriers for Track Mesh T4 + the wall-hit flash
 * material for Exhaust FX. READY TO WIRE, not placed on any track (T4 owns placement).
 *
 * - ≤ 1 m tall (Highway 0.82 m Jersey, Olympus 0.90 m stone rail, Belt 0.74 m neon rail),
 *   theme colours only — never white, no posts, no lamps.
 * - Two ways to use it (both one draw call):
 *   1. `buildBarrierStrip(curve, theme, opts)` — swept along the curve at the wall line
 *      (default lateral halfWidthAt(t) + OFFROAD_WALL_M = edge + 5.0 m, or your `offset(t, side)`), both sides, optional
 *      lap ranges. Follows Track Mesh's T1 `frameAt` (banked right/up) + `surfaceAt` (height)
 *      when present on curve.userData or passed in; falls back to the curve + a flat frame.
 *   2. `makeBarrierSegmentGeometry(theme)` (2 m, capped) + `barrierInstanceMatrices(...)` for
 *      an InstancedMesh.
 * - Textures: public/spike/barrier/{theme}_barrier(.png|_emissive.png), 1024×256,
 *   u along (4 m / repeat, seamless), v = height fraction. Generator:
 *   /workspace/spike-art-r3/a3_tex.py. Chevrons point along the direction of travel on both sides.
 * - The inner (road-facing) face sits exactly on the offset, so the collision wall and the
 *   visible face agree; the body extends outward.
 */
export type BarrierTheme = "highway" | "olympus" | "belt";

export const BARRIER_ALONG_M = 4;
/** Profile points (x = across, symmetric; y = up), bottom-inner → over the top → bottom-outer. */
const PROFILES: Record<BarrierTheme, [number, number][]> = {
  highway: [[0.32, 0], [0.32, 0.08], [0.2, 0.26], [0.11, 0.82], [-0.11, 0.82], [-0.2, 0.26], [-0.32, 0.08], [-0.32, 0]],
  olympus: [[0.25, 0], [0.25, 0.18], [0.18, 0.18], [0.18, 0.8], [0.23, 0.8], [0.23, 0.9], [-0.23, 0.9], [-0.23, 0.8], [-0.18, 0.8], [-0.18, 0.18], [-0.25, 0.18], [-0.25, 0]],
  belt: [[0.22, 0], [0.22, 0.08], [0.15, 0.1], [0.15, 0.62], [0.18, 0.64], [0.18, 0.74], [-0.18, 0.74], [-0.18, 0.64], [-0.15, 0.62], [-0.15, 0.1], [-0.22, 0.08], [-0.22, 0]],
};
/** How far the body is sunk below the road plane (hides ground-hug / bank gaps). */
const SINK_M = 0.25;

export const BARRIER_URL: Record<BarrierTheme, { map: string; emissive: string; mask: string }> = {
  highway: { map: "/spike/barrier/highway_barrier.png", emissive: "/spike/barrier/highway_barrier_emissive.png", mask: "/spike/barrier/highway_barrier_mask.png" },
  olympus: { map: "/spike/barrier/olympus_barrier.png", emissive: "/spike/barrier/olympus_barrier_emissive.png", mask: "/spike/barrier/olympus_barrier_mask.png" },
  belt: { map: "/spike/barrier/belt_barrier.png", emissive: "/spike/barrier/belt_barrier_emissive.png", mask: "/spike/barrier/belt_barrier_mask.png" },
};

/**
 * Optional colour override (Track Mesh / T4 can pass non-white theme colours). Every field is
 * optional; omitted fields keep the baked theme look (defaults below, all non-white).
 * - primary:   main body (Highway orange blocks, Olympus terracotta, Belt dark body)
 * - secondary: alternate blocks / trims (Highway charcoal blocks + foot, Olympus gold bands + key, Belt foot)
 * - accent:    reflective / glowing detail (Highway chevron stripe, Olympus glowing key, Belt neon) —
 *              recolours both albedo and emissive
 * - tint:      plain multiply over the whole albedo (material.color), applied last
 * Region weights come from public/spike/barrier/{theme}_barrier_mask.png (R/G/B = primary/secondary/
 * accent); the texture's own shading (grime, veins, joints) is kept by luminance ratio.
 */
export type BarrierColors = {
  primary?: THREE.ColorRepresentation;
  secondary?: THREE.ColorRepresentation;
  accent?: THREE.ColorRepresentation;
  tint?: THREE.ColorRepresentation;
};
/** The baked (default) theme colours — what you get with no override. None are white. */
export const BARRIER_DEFAULT_COLORS: Record<BarrierTheme, Required<Omit<BarrierColors, "tint">>> = {
  highway: { primary: 0xe8641a, secondary: 0x2a2c32, accent: 0xffc21a },
  olympus: { primary: 0xb0552f, secondary: 0xd9a530, accent: 0xd9a530 },
  belt: { primary: 0x141028, secondary: 0x0a0816, accent: 0xff48dc },
};
const LOOK: Record<BarrierTheme, { rough: number; metal: number; emissiveIntensity: number; fallback: number }> = {
  highway: { rough: 0.72, metal: 0.0, emissiveIntensity: 1.0, fallback: 0xe8641a },
  olympus: { rough: 0.62, metal: 0.05, emissiveIntensity: 1.0, fallback: 0xb8582e },
  belt: { rough: 0.35, metal: 0.3, emissiveIntensity: 1.6, fallback: 0x2a1f4a },
};
/** Additive wall-spark tints (Exhaust FX). */
export const WALL_FLASH_TINT: Record<BarrierTheme, number> = { highway: 0xffa23a, olympus: 0xffd36a, belt: 0x5ff8ff };

export function barrierHeightM(theme: BarrierTheme) {
  return Math.max(...PROFILES[theme].map((p) => p[1]));
}
export function barrierHalfDepthM(theme: BarrierTheme) {
  return Math.max(...PROFILES[theme].map((p) => Math.abs(p[0])));
}

type Ring = { p: THREE.Vector3; x: THREE.Vector3; y: THREE.Vector3; along: number };

/** Sweep a profile through rings; each profile edge is its own strip (crisp creases). */
function sweepProfile(rings: Ring[], theme: BarrierTheme, caps: boolean): { pos: number[]; nor: number[]; uv: number[]; idx: number[] } {
  const prof = PROFILES[theme].map(([x, y]) => [x, y] as [number, number]);
  prof[0] = [prof[0]![0], -SINK_M];
  prof[prof.length - 1] = [prof[prof.length - 1]![0], -SINK_M];
  const H = barrierHeightM(theme);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const w = new THREE.Vector3();
  const at = (r: Ring, x: number, y: number) => w.copy(r.p).addScaledVector(r.x, x).addScaledVector(r.y, y);
  for (let e = 0; e < prof.length - 1; e++) {
    const [ax, ay] = prof[e]!, [bx, by] = prof[e + 1]!;
    const base = pos.length / 3;
    for (const r of rings) {
      for (const [x, y] of [[ax, ay], [bx, by]] as const) {
        const q = at(r, x, y);
        pos.push(q.x, q.y, q.z);
        uv.push(r.along / BARRIER_ALONG_M, Math.max(0, y) / H);
        nor.push(0, 0, 0);
      }
    }
    for (let i = 0; i < rings.length - 1; i++) {
      const a0 = base + i * 2, b0 = a0 + 1, a1 = a0 + 2, b1 = a0 + 3;
      idx.push(a0, b0, a1, b0, b1, a1);
    }
  }
  if (caps && rings.length > 1) {
    const tris = THREE.ShapeUtils.triangulateShape(prof.map(([x, y]) => new THREE.Vector2(x, y)), []);
    for (const [ri, flip] of [[0, true], [rings.length - 1, false]] as const) {
      const r = rings[ri]!;
      const base = pos.length / 3;
      for (const [x, y] of prof) {
        const q = at(r, x, y);
        pos.push(q.x, q.y, q.z);
        uv.push((r.along / BARRIER_ALONG_M) + x * 0.5, Math.max(0, y) / H);
        nor.push(0, 0, 0);
      }
      // CCW in (x, y) ⇒ normal +Z (the end cap); the start cap wants CW (normal −Z)
      for (const [i, j, k] of tris) {
        const [x0, y0] = prof[i!]!, [x1, y1] = prof[j!]!, [x2, y2] = prof[k!]!;
        const ccw = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0) > 0;
        idx.push(...(ccw !== flip ? [base + i!, base + j!, base + k!] : [base + k!, base + j!, base + i!]));
      }
    }
  }
  return { pos, nor, uv, idx };
}

function toGeometry(d: { pos: number[]; nor: number[]; uv: number[]; idx: number[] }, theme: BarrierTheme) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(d.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(d.nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(d.uv, 2));
  g.setIndex(d.idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  g.userData.spikeBarrier = { theme, heightM: barrierHeightM(theme), halfDepthM: barrierHalfDepthM(theme) };
  return g;
}

export type BarrierStripOptions = SweepApi & {
  /** Optional colour override; recorded on geometry.userData.spikeBarrier.colors so the caller can
   *  hand it to makeBarrierMaterial(theme, loader, geo.userData.spikeBarrier.colors). */
  colors?: BarrierColors;
  /** Lateral (≥ 0) of the barrier's ROAD-FACING face for side ±1. Default halfWidthAt(t) + bandM (bandM default OFFROAD_WALL_M = 5.0 m, Unity-set wall). */
  offset?: (t: number, side: 1 | -1) => number;
  bandM?: number;
  sides?: (1 | -1)[];
  /** Lap ranges [t0, t1] (t1 may exceed 1 to wrap); each range gets end caps. Default whole lap. */
  ranges?: [number, number][];
  stepM?: number;
  /** "inner" (default): road-facing face on the offset. "center": profile centred on it. */
  align?: "inner" | "center";
  /**
   * Profile extrusion axis. "world" (default, T4): base on the banked surface at the offset, but
   * the profile stands along world up (0,1,0) with a horizontal across axis, so tops never lean on
   * banks. "banked": profile follows frameAt's banked up/right (R3 prep behaviour, leans on banks).
   */
  extrude?: "world" | "banked";
};
const WORLD_UP_B = new THREE.Vector3(0, 1, 0);
/** Across (X) and up (Y) axes for a ring: X = −right (horizontalised for "world"), Y = up. */
function ringAxes(f: { right: THREE.Vector3; up: THREE.Vector3 }, extrude: "world" | "banked" | undefined, x: THREE.Vector3, y: THREE.Vector3) {
  if (extrude === "banked") {
    x.copy(f.right).negate();
    y.copy(f.up);
  } else {
    x.set(-f.right.x, 0, -f.right.z);
    if (x.lengthSq() < 1e-10) x.set(-1, 0, 0);
    x.normalize();
    y.copy(WORLD_UP_B);
  }
}

/**
 * Barrier swept along the curve (both sides by default) → one BufferGeometry / one draw call.
 * Uses T1 frameAt (banked right/up) + surfaceAt (y) when present, else curve + flat frame.
 */
export function buildBarrierStrip(curve: THREE.Curve<THREE.Vector3>, theme: BarrierTheme, opts: BarrierStripOptions = {}): THREE.BufferGeometry {
  const api = resolveSweepApi(curve, opts);
  const len = curve.getLength();
  const bandM = opts.bandM ?? OFFROAD_WALL_M;
  const offset = opts.offset ?? ((t: number) => api.halfWidthAt(t) + bandM);
  const hd = opts.align === "center" ? 0 : barrierHalfDepthM(theme);
  const ranges = opts.ranges ?? [[0, 1]];
  const whole = ranges.length === 1 && ranges[0]![0] === 0 && ranges[0]![1] === 1;
  const all = { pos: [] as number[], nor: [] as number[], uv: [] as number[], idx: [] as number[] };
  const f = newSweepFrame();
  for (const side of opts.sides ?? [1, -1]) {
    for (const [t0, t1] of ranges) {
      const ts = sweepTs(len, t0, t1, opts.stepM ?? 1);
      const rings: Ring[] = [];
      let along = 0;
      let prev: THREE.Vector3 | null = null;
      for (const t of ts) {
        sweepFrame(curve, api, t, f);
        const lat = side * (offset(t, side as 1 | -1) + hd);
        const p = sweepPoint(api, f, t, lat, new THREE.Vector3());
        if (prev) along += p.distanceTo(prev);
        prev = p;
        // same basis on both sides (profiles are symmetric): X = −right, Y = up, Z = tangent;
        // u = metres along travel on both sides; the right wall's road face is seen mirrored, so
        // the +u chevrons read along travel on both walls (verified in the preview captures)
        const ax = new THREE.Vector3(), ay = new THREE.Vector3();
        ringAxes(f, opts.extrude, ax, ay);
        rings.push({ p, x: ax, y: ay, along });
      }
      const d = sweepProfile(rings, theme, !whole);
      // A 2 km lap is far too many vertices to spread into push (that overflows the stack).
      const base = all.pos.length / 3;
      all.pos = all.pos.concat(d.pos);
      all.nor = all.nor.concat(d.nor);
      all.uv = all.uv.concat(d.uv);
      for (const i of d.idx) all.idx.push(i + base);
    }
  }
  const g = toGeometry(all, theme);
  g.userData.spikeBarrier.banked = api.banked;
  g.userData.spikeBarrier.surface = !!api.surfaceAt;
  g.userData.spikeBarrier.colors = opts.colors ?? null;
  g.userData.spikeBarrier.extrude = opts.extrude ?? "world";
  return g;
}

/** Straight capped segment (default 4 m = one texture repeat, so both colour blocks show) for InstancedMesh: local Z along (−L/2..L/2), X across, Y up (y = 0 road plane). */
export function makeBarrierSegmentGeometry(theme: BarrierTheme, lengthM = BARRIER_ALONG_M): THREE.BufferGeometry {
  const n = Math.max(1, Math.round(lengthM));
  const rings: Ring[] = Array.from({ length: n + 1 }, (_, i) => {
    const z = -lengthM / 2 + (lengthM * i) / n;
    return { p: new THREE.Vector3(0, 0, z), x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), along: z + lengthM / 2 };
  });
  return toGeometry(sweepProfile(rings, theme, true), theme);
}

/** Instance matrices for segments end-to-end along the wall line (same frame rules as the strip). */
export function barrierInstanceMatrices(curve: THREE.Curve<THREE.Vector3>, theme: BarrierTheme, opts: BarrierStripOptions & { segmentM?: number } = {}): THREE.Matrix4[] {
  const api = resolveSweepApi(curve, opts);
  const len = curve.getLength();
  const seg = opts.segmentM ?? BARRIER_ALONG_M; // match makeBarrierSegmentGeometry (one full texture repeat)
  const bandM = opts.bandM ?? OFFROAD_WALL_M;
  const offset = opts.offset ?? ((t: number) => api.halfWidthAt(t) + bandM);
  const hd = opts.align === "center" ? 0 : barrierHalfDepthM(theme);
  const out: THREE.Matrix4[] = [];
  const f = newSweepFrame();
  const z = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3();
  for (const side of opts.sides ?? [1, -1]) {
    for (const [t0, t1] of opts.ranges ?? [[0, 1]]) {
      const n = Math.max(1, Math.floor(((t1 - t0) * len) / seg));
      for (let i = 0; i < n; i++) {
        const t = t0 + ((i + 0.5) / n) * (t1 - t0);
        sweepFrame(curve, api, t, f);
        const p = sweepPoint(api, f, t, side * (offset(t, side as 1 | -1) + hd), new THREE.Vector3());
        // same basis both sides (profile symmetric): local +Z (= +u) along travel
        ringAxes(f, opts.extrude, x, y);
        z.crossVectors(x, y).normalize();
        out.push(new THREE.Matrix4().makeBasis(x, y, z).setPosition(p));
      }
    }
  }
  return out;
}

/** Station only. Do not pass Highway BarrierColors — the mask would re-tint the teal art. */
export function makeStationBarrierMaterial(loader?: THREE.TextureLoader): THREE.MeshStandardMaterial {
  const l = loader ?? new THREE.TextureLoader();
  const setup = (t: THREE.Texture) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = 8;
    return t;
  };
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.55,
    metalness: 0.4,
    emissive: 0xffffff,
    emissiveIntensity: 1.3,
    map: setup(l.load("/spike/barrier/station_barrier.png")),
    emissiveMap: setup(l.load("/spike/barrier/station_barrier_emissive.png")),
  });
  mat.name = "spikeBarrier-station";
  mat.userData.fallback = 0x262a33;
  return mat;
}

/**
 * Barrier material (one per theme): bold albedo blocks + emissive chevron / key / neon stripe.
 * `colors` (optional) recolours primary / secondary / accent regions or tints the whole barrier;
 * without it the material is exactly the baked theme look (no shader patch). The same material
 * serves the swept strip and the InstancedMesh segments (barrierInstanceMatrices).
 */
export function makeBarrierMaterial(theme: BarrierTheme, loader?: THREE.TextureLoader, colors?: BarrierColors | null): THREE.MeshStandardMaterial {
  const look = LOOK[theme];
  const l = loader ?? new THREE.TextureLoader();
  const setup = (t: THREE.Texture) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = 8;
    return t;
  };
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: look.rough,
    metalness: look.metal,
    emissive: 0xffffff,
    emissiveIntensity: look.emissiveIntensity,
    map: setup(l.load(BARRIER_URL[theme].map)),
    emissiveMap: setup(l.load(BARRIER_URL[theme].emissive)),
  });
  mat.name = `spikeBarrier-${theme}`;
  mat.userData.fallback = look.fallback;
  if (colors) applyBarrierColors(mat, theme, l, colors);
  return mat;
}

const lumLin = (c: THREE.Color) => Math.max(1e-3, 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b);

/** Patch a barrier material with a colour override (see BarrierColors). Safe to call once per material. */
function applyBarrierColors(mat: THREE.MeshStandardMaterial, theme: BarrierTheme, loader: THREE.TextureLoader, colors: BarrierColors) {
  if (colors.tint !== undefined) mat.color.set(colors.tint);
  const def = BARRIER_DEFAULT_COLORS[theme];
  const has = { p: colors.primary !== undefined, s: colors.secondary !== undefined, a: colors.accent !== undefined };
  if (!has.p && !has.s && !has.a) return;
  // three.js Color.set() converts sRGB hex → linear working space, matching the shader's linear texel.
  const pick = (v: THREE.ColorRepresentation | undefined, d: THREE.ColorRepresentation) => new THREE.Color(v ?? d);
  const dP = new THREE.Color(def.primary), dS = new THREE.Color(def.secondary), dA = new THREE.Color(def.accent);
  const nP = pick(colors.primary, def.primary), nS = pick(colors.secondary, def.secondary), nA = pick(colors.accent, def.accent);
  const mask = loader.load(BARRIER_URL[theme].mask);
  mask.colorSpace = THREE.NoColorSpace;
  mask.wrapS = THREE.RepeatWrapping;
  mask.wrapT = THREE.ClampToEdgeWrapping;
  // colour per unit luminance: texel shading (lum ratio vs the baked default) × new colour
  const u = {
    spikeBMask: { value: mask },
    spikeBP: { value: nP.clone().multiplyScalar(1 / lumLin(dP)) },
    spikeBS: { value: nS.clone().multiplyScalar(1 / lumLin(dS)) },
    spikeBA: { value: nA.clone().multiplyScalar(1 / lumLin(dA)) },
    spikeBOn: { value: new THREE.Vector3(has.p ? 1 : 0, has.s ? 1 : 0, has.a ? 1 : 0) },
  };
  mat.userData.spikeBarrierColors = { ...colors };
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
uniform sampler2D spikeBMask; uniform vec3 spikeBP; uniform vec3 spikeBS; uniform vec3 spikeBA; uniform vec3 spikeBOn;
float spikeBLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }`)
      // includes are unresolved at onBeforeCompile time → replace with the expanded chunk text
      .replace("#include <map_fragment>", `${THREE.ShaderChunk.map_fragment}
#ifdef USE_MAP
{
  vec3 bm = texture2D(spikeBMask, vMapUv).rgb * spikeBOn;
  float bl = spikeBLum(diffuseColor.rgb);
  vec3 c = diffuseColor.rgb;
  c = mix(c, spikeBP * bl, bm.r);
  c = mix(c, spikeBS * bl, bm.g);
  c = mix(c, spikeBA * bl, bm.b);
  diffuseColor.rgb = c;
}
#endif`)
      .replace("#include <emissivemap_fragment>", `${THREE.ShaderChunk.emissivemap_fragment}
#ifdef USE_EMISSIVEMAP
if (spikeBOn.z > 0.5) totalEmissiveRadiance = spikeBA * spikeBLum(totalEmissiveRadiance);
#endif`);
  };
  mat.customProgramCacheKey = () => `spikeBarrierColors-${theme}-${+has.p}${+has.s}${+has.a}`;
}

let flashTex: THREE.DataTexture | null = null;
/** 64² star-burst: hot core + 6 soft streaks (shared by every theme). */
function flashTexture() {
  if (flashTex) return flashTex;
  const N = 64;
  const d = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / N * 2 - 1, y = (j + 0.5) / N * 2 - 1;
    const r = Math.hypot(x, y), a = Math.atan2(y, x);
    const core = Math.exp(-r * r * 18);
    const streak = Math.pow(Math.abs(Math.cos(a * 3)), 24) * Math.max(0, 1 - r) ** 1.5;
    const halo = Math.max(0, 1 - r) ** 2 * 0.35;
    const v = Math.min(1, core + streak * 0.9 + halo);
    const k = (j * N + i) * 4;
    d[k] = d[k + 1] = d[k + 2] = 255;
    d[k + 3] = Math.round(v * 255);
  }
  flashTex = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  flashTex.needsUpdate = true;
  return flashTex;
}

/**
 * Exhaust FX wall-hit flash: additive, theme-tinted, no depth write, not tone-mapped.
 * Use on a camera-facing quad / Sprite (or InstancedMesh of quads) at the contact point;
 * animate `opacity` (1 → 0 over ~0.15 s) and scale. `intensity` multiplies the tint.
 */
export function makeWallHitFlashMaterial(theme: BarrierTheme, intensity = 1.6): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    map: flashTexture(),
    color: new THREE.Color(WALL_FLASH_TINT[theme]).multiplyScalar(intensity),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  mat.name = `spikeWallFlash-${theme}`;
  return mat;
}

import * as THREE from "three";
import { ROAD_CURB_WIDTH_M } from "./buildKenneyTrack";
import { OFFROAD_WALL_M, OFFROAD_ZONES_M, type OffroadZone } from "./spikeCourses";
import { newSweepFrame, newSweepSample, resolveSweepApi, sweepFrame, sweepPoint, sweepTs, type SweepApi } from "./spikeSweep";

/**
 * Spike Art r3 A2 (+ Addendum G) — off-road DEPTH zones + multi-variant ground. READY TO WIRE,
 * not wired: spikeOffroad.ts (shared with Track Mesh) calls these once Track Mesh T2/T4 land.
 *
 * Off-road depth (distances from the road edge hw; Track Mesh surfaceAt reports the same
 * zones as `zone` / `edgeDist` with tunable widths):
 *   shoulder 0 → 1.5 m  lighter, firm, compacted   ({theme}_shoulder.png)
 *   medium 1.5 → 3 m    mid tone, some ruts         ({theme}_medium.png)
 *   deep   3 m → wall   dark, rough, churned ruts   ({theme}_deep.png), wall ≈ 5 m
 * All three are 512² seamless, ZONE_M (4 m) per repeat, mapped in strip metres; the band shader
 * blends them by edge distance with a noisy 0.6 m transition, adds the road-side rumble/kerb
 * trim from {theme}_band.png and darkens the last 0.8 m at the wall. Belt adds per-zone glow
 * (the neon grid fades out with depth; deep gets cracks + magenta embers).
 *
 * Ground: three world-mapped variants per theme — {theme}.png (A, 14 m, the current ground),
 * {theme}_ground_b.png (B) and {theme}_ground_c.png (C) — mixed by a world-space noise mask at
 * different scales/rotations so no single tile repeats into the distance; B is boosted within
 * ~40 m of the road (needs aRoadDist, see computeRoadDistanceAttribute).
 *
 * Generators: /workspace/spike-art-r3/a2_tex.py, a2b_tex.py (manifest offroad-art.json).
 *
 * Wiring sketch (spikeOffroad.ts, later):
 *   const geo = buildBandStrip(curve);                        // zones probed from surfaceAt if it reports them
 *   const band = new THREE.Mesh(geo, makeBandMaterial(theme, loader));   // 1 draw call
 *   computeRoadDistanceAttribute(groundGeo, curve);
 *   const gv = applyGroundVariation(groundMat, { theme, loader, antiTile: true });
 *   // setTheme: band.material = makeBandMaterial(t, loader); gv.setTheme(t)
 * Nothing white, nothing tall, no lamps.
 */
export type OffroadArtTheme = "highway" | "olympus" | "belt";
export type { OffroadZone };
/** Zone edges in metres from the road edge (hw). */
export type ZoneEdges = { shoulderEndM: number; mediumEndM: number; wallM: number };
/** From Track Mesh's OFFROAD_ZONES_M (outer limits past the local edge) + OFFROAD_WALL_M (Unity: 5.0 m). */
export const DEFAULT_ZONE_EDGES: ZoneEdges = { shoulderEndM: OFFROAD_ZONES_M.shoulder, mediumEndM: OFFROAD_ZONES_M.medium, wallM: OFFROAD_WALL_M };
/** Wall distance past hw (Addendum G: ≈ 5 m; Drive Feel / Track Mesh own the real value). */
export const DEFAULT_OFFROAD_BAND_M = DEFAULT_ZONE_EDGES.wallM;
export const BAND_ALONG_M = 6;
export const ZONE_M = 4;
export const GROUND_METRES: Record<OffroadArtTheme, { a: number; b: number; c: number }> = {
  highway: { a: 14, b: 20, c: 27 },
  olympus: { a: 14, b: 18, c: 23 },
  belt: { a: 14, b: 16, c: 21 },
};
/** @deprecated use GROUND_METRES[theme].b */
export const GROUND_B_METRES: Record<OffroadArtTheme, number> = { highway: 20, olympus: 18, belt: 16 };
const CURB_M = typeof ROAD_CURB_WIDTH_M === "number" ? ROAD_CURB_WIDTH_M : 0.4;
/** Road-side trim width taken from {theme}_band.png (its rumble/kerb column). */
const TRIM_M = 0.34;

const u = (th: OffroadArtTheme, f: string) => `/spike/offroad/${th}${f}.png`;
export const OFFROAD_ART_URL: Record<OffroadArtTheme, {
  band: string; bandEmissive?: string; shoulder: string; medium: string; deep: string;
  zoneEmissive?: [string, string, string]; groundA: string; groundB: string; groundC: string;
}> = {
  highway: { band: u("highway", "_band"), shoulder: u("highway", "_shoulder"), medium: u("highway", "_medium"), deep: u("highway", "_deep"), groundA: u("highway", ""), groundB: u("highway", "_ground_b"), groundC: u("highway", "_ground_c") },
  olympus: { band: u("olympus", "_band"), shoulder: u("olympus", "_shoulder"), medium: u("olympus", "_medium"), deep: u("olympus", "_deep"), groundA: u("olympus", ""), groundB: u("olympus", "_ground_b"), groundC: u("olympus", "_ground_c") },
  belt: {
    band: u("belt", "_band"), bandEmissive: u("belt", "_band_emissive"), shoulder: u("belt", "_shoulder"), medium: u("belt", "_medium"), deep: u("belt", "_deep"),
    zoneEmissive: [u("belt", "_shoulder_emissive"), u("belt", "_medium_emissive"), u("belt", "_deep_emissive")],
    groundA: u("belt", ""), groundB: u("belt", "_ground_b"), groundC: u("belt", "_ground_c"),
  },
};

const BAND_LOOK: Record<OffroadArtTheme, { fallback: number; rough: number; emissiveIntensity: number }> = {
  highway: { fallback: 0x8f6c48, rough: 0.97, emissiveIntensity: 0 },
  olympus: { fallback: 0xcdb27a, rough: 0.93, emissiveIntensity: 0 },
  belt: { fallback: 0x101326, rough: 0.6, emissiveIntensity: 1.1 },
};
/** Ground variant weights per theme (B, C strength; B near-road boost; emissive mix for Belt). */
const GV_LOOK: Record<OffroadArtTheme, { b: number; c: number; nearB: number; emissive: number }> = {
  highway: { b: 0.85, c: 0.75, nearB: 0.25, emissive: 0 },
  olympus: { b: 0.8, c: 0.7, nearB: 0.25, emissive: 0 },
  belt: { b: 0.75, c: 0.7, nearB: 0.2, emissive: 0.55 },
};

function loadTex(loader: THREE.TextureLoader | undefined, url: string, setup: (t: THREE.Texture) => void) {
  const tex = (loader ?? new THREE.TextureLoader()).load(url, (t) => { t.needsUpdate = true; });
  setup(tex);
  return tex;
}
const srgbRepeat = (t: THREE.Texture) => {
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
};

/* ------------------------------------------------------------------ */
/* Band (shoulder / medium / deep)                                     */
/* ------------------------------------------------------------------ */
export type BandStripOptions = SweepApi & {
  /** Zone edges (m from hw), fixed or per lap t. Default: probed from surfaceAt().zone when it
   *  reports zones, else DEFAULT_ZONE_EDGES. */
  zoneEdges?: ZoneEdges | ((t: number) => ZoneEdges);
  /** @deprecated → zoneEdges.wallM. Wall distance past hw. */
  bandM?: number;
  /** Lateral (≥ 0) of the strip's road-side edge for side ±1. Default hw(t) + curb. */
  inner?: (t: number, side: 1 | -1) => number;
  sides?: (1 | -1)[];
  /** Lap ranges [t0, t1] (t1 may exceed 1 to wrap). Default the whole lap. */
  ranges?: [number, number][];
  stepM?: number;
  /** Max spacing of across-rings (m) so banked/curved surfaces stay smooth. */
  acrossStepM?: number;
  drop?: number;
  skirt?: number;
};

const PROBE_SAMPLE = newSweepSample();
const ZONE_RANK: Record<OffroadZone, number> = { road: 0, shoulder: 1, medium: 2, deep: 3 };
/**
 * Read the zone edges at t from surfaceAt(t, lateral, out).zone (Track Mesh Addendum G; zones are
 * "road" | "shoulder" | "medium" | "deep" by edgeDist, upper limit inclusive). Bisects each
 * shoulder→medium and medium→deep transition to ~1 mm, measured as edgeDist (m past
 * halfWidthAt(t)). "deep" runs past the wall, so wallM stays OFFROAD_WALL_M.
 * Returns null when surfaceAt doesn't report zones (pre-Addendum-G curves).
 */
export function probeZoneEdges(api: SweepApi, hw: number, t: number, maxM = 9): ZoneEdges | null {
  const sa = api.surfaceAt;
  if (!sa) return null;
  const S = PROBE_SAMPLE;
  const rank = (d: number) => {
    sa(t, hw + d, S);
    return ZONE_RANK[S.zone] ?? -1;
  };
  if (typeof sa(t, hw + 0.05, S).zone !== "string" || rank(0.05) < 0) return null;
  const edge = (target: number, fallback: number) => {
    let lo = 0, hi = maxM;
    if (rank(hi) < target) return fallback;
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      if (rank(mid) >= target) hi = mid; else lo = mid;
    }
    return Math.round(((lo + hi) / 2) * 1000) / 1000;
  };
  return {
    shoulderEndM: edge(ZONE_RANK.medium, DEFAULT_ZONE_EDGES.shoulderEndM),
    mediumEndM: edge(ZONE_RANK.deep, DEFAULT_ZONE_EDGES.mediumEndM),
    wallM: DEFAULT_ZONE_EDGES.wallM,
  };
}

/**
 * Swept off-road strip on both sides (one geometry → one draw call), road edge → wall.
 * uv = (metres from hw, metres along); attribute aZone = (shoulderEnd, mediumEnd, wall) so the
 * band material blends shoulder / medium / deep per vertex (edges may vary along the lap).
 * Follows Track Mesh's banked frameAt + surfaceAt when present (flat fallback otherwise).
 */
export function buildBandStrip(curve: THREE.Curve<THREE.Vector3>, opts: BandStripOptions = {}): THREE.BufferGeometry {
  const api = resolveSweepApi(curve, opts);
  const len = curve.getLength();
  const ze = opts.zoneEdges;
  const fixed: ZoneEdges | null = ze && typeof ze !== "function" ? ze : opts.bandM ? { ...DEFAULT_ZONE_EDGES, wallM: opts.bandM } : null;
  let probed = false;
  const edgesAt = (t: number, hw: number): ZoneEdges => {
    if (typeof ze === "function") return ze(t);
    if (fixed) return fixed;
    const p = probeZoneEdges(api, hw, t);
    if (p) { probed = true; return p; }
    return DEFAULT_ZONE_EDGES;
  };
  const inner = opts.inner ?? ((t: number) => api.halfWidthAt(t) + CURB_M);
  const drop = opts.drop ?? 0.02;
  const skirt = opts.skirt ?? 0.35;
  const acrossStep = opts.acrossStepM ?? 0.8;
  const pos: number[] = [], uv: number[] = [], nor: number[] = [], zon: number[] = [], idx: number[] = [];
  const f = newSweepFrame();
  const p = new THREE.Vector3();
  for (const side of opts.sides ?? [1, -1]) {
    for (const [t0, t1] of opts.ranges ?? [[0, 1]]) {
      const ts = sweepTs(len, t0, t1, opts.stepM ?? 1);
      // across rings in edge-distance (shared count per range so quads line up)
      const hw0 = api.halfWidthAt(t0);
      const e0 = edgesAt(t0, hw0);
      const across: number[] = []; // fractions 0..1 between inner and wall, snapped to zone edges at t0
      const cuts = [0, e0.shoulderEndM, e0.mediumEndM, e0.wallM].map((d) => d);
      const innerD = inner(t0, side as 1 | -1) - hw0;
      for (let k = 0; k < cuts.length - 1; k++) {
        const a = Math.max(innerD, cuts[k]!), b = Math.max(a + 0.05, cuts[k + 1]!);
        const n = Math.max(1, Math.ceil((b - a) / acrossStep));
        for (let i = 0; i < n; i++) across.push(a + ((b - a) * i) / n);
      }
      across.push(Math.max(across[across.length - 1]! + 0.05, e0.wallM));
      const fr = across.map((d) => (d - across[0]!) / (across[across.length - 1]! - across[0]!));
      const ringN = fr.length + 2; // + 2 skirts
      const base = pos.length / 3;
      let along = 0;
      let prev: THREE.Vector3 | null = null;
      for (const t of ts) {
        sweepFrame(curve, api, t, f);
        const hw = api.halfWidthAt(t);
        const e = edgesAt(t, hw);
        const dIn = inner(t, side as 1 | -1) - hw;
        const dOut = Math.max(dIn + 0.2, e.wallM);
        const midD = (dIn + dOut) / 2;
        sweepPoint(api, f, t, side * (hw + midD), p);
        if (prev) along += p.distanceTo(prev);
        prev = p.clone();
        const ring = [-1, ...fr, 2];
        for (const fv of ring) {
          const skirtSide = fv < 0 ? 0 : fv > 1 ? 1 : -1;
          const fc = skirtSide >= 0 ? skirtSide : fv;
          const d = dIn + (dOut - dIn) * fc;
          sweepPoint(api, f, t, side * (hw + d), p);
          p.addScaledVector(f.up, -drop - (skirtSide >= 0 ? skirt : 0));
          pos.push(p.x, p.y, p.z);
          uv.push(d, along);
          nor.push(f.up.x, f.up.y, f.up.z);
          zon.push(e.shoulderEndM, e.mediumEndM, e.wallM);
        }
      }
      for (let i = 0; i < ts.length - 1; i++) {
        const r0 = base + i * ringN, r1 = r0 + ringN;
        for (let k = 0; k < ringN - 1; k++) {
          if (side < 0) idx.push(r0 + k, r1 + k, r0 + k + 1, r0 + k + 1, r1 + k, r1 + k + 1);
          else idx.push(r0 + k, r0 + k + 1, r1 + k, r0 + k + 1, r1 + k + 1, r1 + k);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("aZone", new THREE.Float32BufferAttribute(zon, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  g.userData.spikeBand = {
    zoneEdges: typeof ze === "function" ? "fn" : fixed ?? (probed ? "surfaceAt" : DEFAULT_ZONE_EDGES),
    banked: api.banked, surface: !!api.surfaceAt,
  };
  return g;
}

const BAND_COMMON = /* glsl */ `
uniform sampler2D spikeZMed;
uniform sampler2D spikeZDeep;
uniform sampler2D spikeZTrim;
uniform float spikeZTrimOn;
uniform float spikeZCurb;
varying vec3 vSpikeZone;
varying vec2 vSpikeZM;
float spikeZHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float spikeZNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(spikeZHash(i), spikeZHash(i + vec2(1.0, 0.0)), f.x), mix(spikeZHash(i + vec2(0.0, 1.0)), spikeZHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

/**
 * Band material: blends shoulder → medium → deep by edge distance (noisy 0.6 m transitions)
 * using the strip's aZone edges, adds the road-side rumble/kerb trim and a wall-foot shadow.
 * Belt: per-zone emissive glow (grid fades with depth).
 */
export function makeBandMaterial(theme: OffroadArtTheme | "europa" | "tranquility", loader?: THREE.TextureLoader): THREE.MeshStandardMaterial {
  const shoulder = theme === "europa" || theme === "tranquility";
  const look = shoulder
    ? { fallback: theme === "europa" ? 0x214656 : 0x363a40, rough: 0.9, emissiveIntensity: 0 }
    : BAND_LOOK[theme];
  const url = shoulder
    ? {
        band: `/spike/offroad/${theme}_band.png`,
        shoulder: `/spike/offroad/${theme}_shoulder.png`,
        medium: `/spike/offroad/${theme}_medium.png`,
        deep: `/spike/offroad/${theme}_deep.png`,
        zoneEmissive: undefined as [string, string, string] | undefined,
        bandEmissive: undefined as string | undefined,
      }
    : OFFROAD_ART_URL[theme];
  const zoneTex = (src: string) => loadTex(loader, src, (t) => { srgbRepeat(t); t.repeat.set(1 / ZONE_M, 1 / ZONE_M); });
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: look.rough, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  });
  mat.map = zoneTex(url.shoulder);
  const trim = loadTex(loader, url.band, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; });
  const uniforms: Record<string, THREE.IUniform> = {
    spikeZMed: { value: zoneTex(url.medium) },
    spikeZDeep: { value: zoneTex(url.deep) },
    spikeZTrim: { value: trim },
    spikeZTrimOn: { value: 1 },
    spikeZCurb: { value: CURB_M },
  };
  const ze = url.zoneEmissive;
  if (ze) {
    mat.emissive.set(0xffffff);
    mat.emissiveIntensity = look.emissiveIntensity;
    mat.emissiveMap = zoneTex(ze[0]);
    uniforms.spikeZEmMed = { value: zoneTex(ze[1]) };
    uniforms.spikeZEmDeep = { value: zoneTex(ze[2]) };
    uniforms.spikeZEmTrim = { value: loadTex(loader, url.bandEmissive!, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; }) };
  }
  const ZM = ZONE_M.toFixed(3), BA = BAND_ALONG_M.toFixed(3), TR = TRIM_M.toFixed(3);
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aZone;\nvarying vec3 vSpikeZone;\nvarying vec2 vSpikeZM;")
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvSpikeZone = aZone;\nvSpikeZM = uv;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${BAND_COMMON}${ze ? "\nuniform sampler2D spikeZEmMed;\nuniform sampler2D spikeZEmDeep;\nuniform sampler2D spikeZEmTrim;" : ""}`)
      .replace(
        "#include <map_fragment>",
        /* glsl */ `
        vec2 zuv = vSpikeZM / ${ZM};
        float zj = (spikeZNoise(vSpikeZM * vec2(1.6, 0.9)) - 0.5) * 0.5 + (spikeZNoise(vSpikeZM * 4.1 + 3.7) - 0.5) * 0.2;
        float ze = vSpikeZM.x + zj;
        float wMed = smoothstep(vSpikeZone.x - 0.3, vSpikeZone.x + 0.3, ze);
        float wDeep = smoothstep(vSpikeZone.y - 0.3, vSpikeZone.y + 0.3, ze);
        vec4 zS = texture2D(map, zuv);
        vec4 zM = texture2D(spikeZMed, zuv * 0.97 + vec2(0.31, 0.17));
        vec4 zD = texture2D(spikeZDeep, zuv * 1.03 + vec2(0.57, 0.43));
        vec4 zc = mix(mix(zS, zM, wMed), zD, wDeep);
        float tu = vSpikeZM.x - spikeZCurb;
        float wTrim = spikeZTrimOn * (1.0 - smoothstep(${TR} - 0.04, ${TR}, tu));
        vec2 trimUv = vec2(clamp(tu / ${TR}, 0.0, 1.0) * 0.12, vSpikeZM.y / ${BA});
        zc = mix(zc, texture2D(spikeZTrim, trimUv), wTrim);
        zc.rgb *= 1.0 - 0.3 * smoothstep(vSpikeZone.z - 0.8, vSpikeZone.z, vSpikeZM.x);
        diffuseColor *= zc;
        `,
      )
      .replace(
        "#include <emissivemap_fragment>",
        ze
          ? /* glsl */ `
        vec4 zeS = texture2D(emissiveMap, zuv);
        vec4 zeM = texture2D(spikeZEmMed, zuv * 0.97 + vec2(0.31, 0.17));
        vec4 zeD = texture2D(spikeZEmDeep, zuv * 1.03 + vec2(0.57, 0.43));
        vec4 zec = mix(mix(zeS, zeM, wMed), zeD, wDeep);
        zec = mix(zec, texture2D(spikeZEmTrim, trimUv), wTrim);
        totalEmissiveRadiance *= zec.rgb;
        `
          : "",
      );
  };
  mat.customProgramCacheKey = () => `spikeBand3z-${ze ? "em" : "plain"}`;
  mat.name = `spikeBand-${theme}`;
  mat.userData.fallback = look.fallback;
  mat.userData.uniforms = uniforms;
  return mat;
}

/* ------------------------------------------------------------------ */
/* Ground: three variants mixed by world noise                         */
/* ------------------------------------------------------------------ */
/**
 * Per-vertex distance (m, xz) from the ROAD EDGE (centre distance − halfWidthAt) as attribute
 * `aRoadDist`. Assumes the mesh sits at the identity transform (the offroad disc does).
 */
export function computeRoadDistanceAttribute(geo: THREE.BufferGeometry, curve: THREE.Curve<THREE.Vector3>, samples = 400, api: SweepApi = {}) {
  const r = resolveSweepApi(curve, api);
  const sx = new Float32Array(samples), sz = new Float32Array(samples), sh = new Float32Array(samples);
  const p = new THREE.Vector3();
  for (let i = 0; i < samples; i++) {
    curve.getPointAt(i / samples, p);
    sx[i] = p.x; sz[i] = p.z; sh[i] = r.halfWidthAt(i / samples);
  }
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const d = new Float32Array(pos.count);
  for (let v = 0; v < pos.count; v++) {
    const x = pos.getX(v), z = pos.getZ(v);
    let best = Infinity;
    for (let i = 0; i < samples; i++) {
      const dx = sx[i]! - x, dz = sz[i]! - z;
      const e = Math.sqrt(dx * dx + dz * dz) - sh[i]!;
      if (e < best) best = e;
    }
    d[v] = Math.max(0, best);
  }
  geo.setAttribute("aRoadDist", new THREE.BufferAttribute(d, 1));
  return d;
}

const GV_COMMON = /* glsl */ `
uniform sampler2D spikeGvTexB;
uniform sampler2D spikeGvTexC;
uniform float spikeGvScaleB;
uniform float spikeGvScaleC;
uniform float spikeGvStrB;
uniform float spikeGvStrC;
uniform float spikeGvNearB;
uniform float spikeGvNear;
uniform float spikeGvFade;
uniform float spikeGvEmissive;
varying vec2 vSpikeGvXZ;
varying float vSpikeGvRoad;
float spikeGvHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float spikeGvNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(spikeGvHash(i), spikeGvHash(i + vec2(1.0, 0.0)), f.x),
             mix(spikeGvHash(i + vec2(0.0, 1.0)), spikeGvHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float spikeGvFbm(vec2 p) { return spikeGvNoise(p) * 0.55 + spikeGvNoise(p * 2.13 + 5.7) * 0.3 + spikeGvNoise(p * 4.7 + 1.3) * 0.15; }
vec4 spikeGvTex(sampler2D t, vec2 xz, float sc, mat2 rot, vec2 off) {
  vec2 uv = rot * xz * sc + off;
  vec4 a = texture2D(t, uv);
  vec4 b = texture2D(t, mat2(0.8, -0.6, 0.6, 0.8) * uv * 0.61 + vec2(0.31, 0.77));
  return mix(a, b, smoothstep(0.4, 0.6, spikeGvNoise(xz * 0.05 + off * 9.0)));
}
`;
const AT_COMMON = /* glsl */ `
vec4 spikeGvAntiTile(sampler2D tex, vec2 uv) {
  vec4 a = texture2D(tex, uv);
  vec4 b = texture2D(tex, mat2(0.8, -0.6, 0.6, 0.8) * uv * 0.73 + vec2(0.37, 0.71));
  float n = spikeGvNoise(uv * 0.35) * 0.65 + spikeGvNoise(uv * 0.9 + 7.3) * 0.35;
  vec4 c = mix(a, b, smoothstep(0.38, 0.62, n));
  float macro = spikeGvNoise(uv * 0.12 + 3.1) * 0.6 + spikeGvNoise(uv * 0.31 + 11.7) * 0.4;
  c.rgb *= mix(0.86, 1.1, macro);
  return c;
}
`;
const GV_MIX = /* glsl */ `
float spikeNear = 1.0 - smoothstep(spikeGvNear - spikeGvFade, spikeGvNear, vSpikeGvRoad);
float spikeWB = smoothstep(0.40, 0.62, spikeGvFbm(vSpikeGvXZ * 0.028) + spikeNear * spikeGvNearB) * spikeGvStrB;
float spikeWC = smoothstep(0.46, 0.66, spikeGvFbm(vSpikeGvXZ * 0.019 + 17.3)) * spikeGvStrC;
vec4 spikeCB = spikeGvTex(spikeGvTexB, vSpikeGvXZ, spikeGvScaleB, mat2(0.96, -0.28, 0.28, 0.96), vec2(0.13, 0.41));
vec4 spikeCC = spikeGvTex(spikeGvTexC, vSpikeGvXZ, spikeGvScaleC, mat2(0.6, 0.8, -0.8, 0.6), vec2(0.71, 0.29));
`;

export type GroundVariationOptions = {
  theme: OffroadArtTheme;
  loader?: THREE.TextureLoader;
  /** B is boosted within nearM of the road edge (needs aRoadDist). */
  nearM?: number;
  fadeM?: number;
  /**
   * Also apply the v2 anti-tile blend to the base map. NOTE: spikeOffroad.ts's current
   * anti-tile patch replaces a line that only exists AFTER three resolves #include
   * <map_fragment>, so it is a no-op today; this option does it on the expanded chunk.
   */
  antiTile?: boolean;
};
export type GroundVariationHandle = {
  uniforms: Record<string, THREE.IUniform>;
  setTheme: (theme: OffroadArtTheme) => void;
  dispose: () => void;
};

/**
 * Patch a ground MeshStandardMaterial (chains any existing onBeforeCompile): the base map (A)
 * plus variants B and C are mixed by world-space fbm masks at different scales/rotations, so
 * no single tile repeats into the distance; B is boosted near the road. Expands the map /
 * emissive chunks itself (works with three r15x+). Without aRoadDist the near boost is uniform.
 */
export function applyGroundVariation(mat: THREE.MeshStandardMaterial, opts: GroundVariationOptions): GroundVariationHandle {
  const cache = new Map<string, THREE.Texture>();
  const get = (src: string) => cache.get(src) ?? (cache.set(src, loadTex(opts.loader, src, srgbRepeat)), cache.get(src)!);
  const set = (th: OffroadArtTheme) => {
    uniforms.spikeGvTexB!.value = get(OFFROAD_ART_URL[th].groundB);
    uniforms.spikeGvTexC!.value = get(OFFROAD_ART_URL[th].groundC);
    uniforms.spikeGvScaleB!.value = 1 / GROUND_METRES[th].b;
    uniforms.spikeGvScaleC!.value = 1 / GROUND_METRES[th].c;
    uniforms.spikeGvStrB!.value = GV_LOOK[th].b;
    uniforms.spikeGvStrC!.value = GV_LOOK[th].c;
    uniforms.spikeGvNearB!.value = GV_LOOK[th].nearB;
    uniforms.spikeGvEmissive!.value = GV_LOOK[th].emissive;
  };
  const uniforms: Record<string, THREE.IUniform> = {
    spikeGvTexB: { value: null }, spikeGvTexC: { value: null },
    spikeGvScaleB: { value: 0 }, spikeGvScaleC: { value: 0 },
    spikeGvStrB: { value: 0 }, spikeGvStrC: { value: 0 }, spikeGvNearB: { value: 0 },
    spikeGvNear: { value: opts.nearM ?? 40 }, spikeGvFade: { value: opts.fadeM ?? 14 },
    spikeGvEmissive: { value: 0 },
  };
  set(opts.theme);
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey?.bind(mat);
  const antiTile = !!opts.antiTile;
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.call(mat, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aRoadDist;\nvarying vec2 vSpikeGvXZ;\nvarying float vSpikeGvRoad;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvSpikeGvXZ = (modelMatrix * vec4(transformed, 1.0)).xz;\nvSpikeGvRoad = aRoadDist;");
    let mapChunk = THREE.ShaderChunk.map_fragment;
    let emChunk = THREE.ShaderChunk.emissivemap_fragment;
    if (antiTile) {
      mapChunk = mapChunk.replace("texture2D( map, vMapUv )", "spikeGvAntiTile( map, vMapUv )");
      emChunk = emChunk.replace("texture2D( emissiveMap, vEmissiveMapUv )", "spikeGvAntiTile( emissiveMap, vEmissiveMapUv )");
    }
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${GV_COMMON}\n${AT_COMMON}`)
      .replace("#include <map_fragment>", `${GV_MIX}\n${mapChunk}\ndiffuseColor.rgb = mix(mix(diffuseColor.rgb, spikeCB.rgb, spikeWB), spikeCC.rgb, spikeWC);`)
      .replace(
        "#include <emissivemap_fragment>",
        `${emChunk}\nif (spikeGvEmissive > 0.001) totalEmissiveRadiance = mix(mix(totalEmissiveRadiance, spikeCB.rgb * spikeGvEmissive, spikeWB), spikeCC.rgb * spikeGvEmissive, spikeWC);`,
      );
  };
  mat.customProgramCacheKey = () => `${prevKey ? prevKey() : ""}|spikeGroundVar3${antiTile ? "at" : ""}`;
  mat.needsUpdate = true;
  return {
    uniforms,
    setTheme: set,
    dispose: () => { for (const t of cache.values()) t.dispose(); },
  };
}

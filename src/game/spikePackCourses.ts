// R4 track packs: Comet Crevasse, Saturn Ring Run, Io Lava Rift.
// Centerlines, full widths and gap holes come from the Unity JSON. The curve is the same
// CatmullRom the rest of the race already drives; holes are a void in surfaceAt plus userData.packHoles.
import * as THREE from "three";
import { makeSurfaceApi, type SurfaceAt } from "./spikeCourses";
import comet from "./tracks/comet.json";
import saturn from "./tracks/saturn.json";
import io from "./tracks/io.json";
import station from "./tracks/station.json";
import europa from "./tracks/europa.json";
import starbridge from "./tracks/starbridge.json";
import valles from "./tracks/valles.json";
import tranquility from "./tracks/tranquility.json";
import ceres from "./tracks/ceres.json";
import hyperlane from "./tracks/hyperlane.json";
import vesta from "./tracks/vesta.json";
import horizon from "./tracks/horizon.json";

export const PACK_THEME_IDS = [
  "comet", "saturn", "io",
  "station", "europa", "starbridge", "valles", "tranquility",
  "ceres", "hyperlane", "vesta", "horizon",
] as const;
export type PackThemeId = (typeof PACK_THEME_IDS)[number];

export type PackHole = {
  id: string;
  t0: number;
  t1: number;
  tRamp0: number;
  tLand: number;
  tLandEnd: number;
  respawnT: number;
  lipY: number;
  landY: number;
  fallY: number;
  minSafe: number;
};

type Gap = {
  id: string;
  tRamp0: number;
  tLip: number;
  tGap0?: number;
  tGap1?: number;
  tLand?: number;
  tLandEnd?: number;
  tEaseEnd?: number;
  respawnT?: number;
  lipY: number;
  landY?: number;
  farEdgeY?: number;
  minSafeSpeed?: number;
  minClearSpeed?: number;
  hole?: boolean;
  tDropEnd?: number;
};

type MetaKicker = {
  id?: string;
  hole?: boolean;
  tRamp0: number;
  tLip: number;
  tDropEnd?: number;
};

type GripZone = { id: string; t0: number; t1: number; grip: number; blendM?: number; kind?: string };

type PackJson = {
  points: [number, number, number][];
  widths: number[];
  banks: number[];
  gripZones?: GripZone[];
  craters?: { static?: boolean }[];
  impactZones?: unknown;
  impactKeepOut?: unknown;
  impactLimits?: unknown;
  meta: {
    courseId: string;
    lapM: number;
    checkpoints?: number[];
    startZone?: { t0: number; t1: number };
    gaps?: Gap[] | null;
    kickers?: MetaKicker[];
  };
};

const PACKS: Record<PackThemeId, PackJson> = {
  comet: comet as unknown as PackJson,
  saturn: saturn as unknown as PackJson,
  io: io as unknown as PackJson,
  station: station as unknown as PackJson,
  europa: europa as unknown as PackJson,
  starbridge: starbridge as unknown as PackJson,
  valles: valles as unknown as PackJson,
  tranquility: tranquility as unknown as PackJson,
  ceres: ceres as unknown as PackJson,
  hyperlane: hyperlane as unknown as PackJson,
  vesta: vesta as unknown as PackJson,
  horizon: horizon as unknown as PackJson,
};

const PACK_SET = new Set<string>(PACK_THEME_IDS);
export const isPackTheme = (id: string | undefined | null): id is PackThemeId => !!id && PACK_SET.has(id);

const lerpArr = (arr: number[], t: number) => {
  const n = arr.length;
  const u = ((t % 1) + 1) % 1;
  const x = u * n;
  const i = Math.floor(x) % n;
  const f = x - Math.floor(x);
  const j = (i + 1) % n;
  return arr[i]! + (arr[j]! - arr[i]!) * f;
};

/** Metres along the lap where the driven line clips the shoulder. Extra half-width, metres. */
const GRAZE: Partial<Record<PackThemeId, [number, number, number][]>> = {
  io: [[500, 640, 5], [1450, 1600, 5]],
  tranquility: [[230, 360, 4], [800, 1050, 4], [1650, 1960, 4]],
  station: [[160, 400, 4], [460, 920, 5], [1280, 1460, 5]],
  hyperlane: [[1820, 2140, 8]],
  horizon: [[1450, 1660, 8], [2030, 2120, 5]],
  saturn: [[180, 280, 4], [1480, 1760, 5], [1940, 2280, 5]],
  comet: [[280, 360, 4], [1220, 1320, 6], [2160, 2260, 5]],
};

export function courseFromPack(id: PackThemeId): THREE.CatmullRomCurve3 {
  const pack = PACKS[id];
  const pts = pack.points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const curve = new THREE.CatmullRomCurve3(pts, true, "catmullrom", 0);
  curve.arcLengthDivisions = Math.max(400, Math.round((pack.meta.lapM || 800) / 0.25));
  // Tight corners (radius under 42 m) get extra asphalt so a 38 m/s line
  // stays inside the wall. Speed, grip and drift are unchanged.
  const RAD_N = 256;
  const cornerExtra = new Float32Array(RAD_N);
  const ra = new THREE.Vector3();
  const rb = new THREE.Vector3();
  const rc = new THREE.Vector3();
  const lapLen = pack.meta.lapM || curve.getLength() || 800;
  const chord = 6 / lapLen;
  for (let i = 0; i < RAD_N; i++) {
    const t = i / RAD_N;
    curve.getPointAt((t - chord + 1) % 1, ra);
    curve.getPointAt(t, rb);
    curve.getPointAt((t + chord) % 1, rc);
    const abx = rb.x - ra.x, aby = rb.y - ra.y, abz = rb.z - ra.z;
    const bcx = rc.x - rb.x, bcy = rc.y - rb.y, bcz = rc.z - rb.z;
    const acx = rc.x - ra.x, acy = rc.y - ra.y, acz = rc.z - ra.z;
    const cx = aby * acz - abz * acy;
    const cy = abz * acx - abx * acz;
    const cz = abx * acy - aby * acx;
    const area2 = Math.hypot(cx, cy, cz);
    const ab = Math.hypot(abx, aby, abz);
    const bc = Math.hypot(bcx, bcy, bcz);
    const ac = Math.hypot(acx, acy, acz);
    const radius = area2 < 1e-3 ? 1e6 : (ab * bc * ac) / (2 * area2);
    cornerExtra[i] = radius < 50 ? Math.min(10, (50 - radius) * 0.5) : 0;
  }
  const rawExtra = cornerExtra.slice();
  for (let i = 0; i < RAD_N; i++) {
    const a = rawExtra[(i - 1 + RAD_N) % RAD_N]!;
    const b = rawExtra[i]!;
    const c = rawExtra[(i + 1) % RAD_N]!;
    cornerExtra[i] = (a + b * 2 + c) / 4;
  }
  const hwAt = (t: number) => {
    const u = ((t % 1) + 1) % 1;
    const x = u * RAD_N;
    const i = Math.floor(x) % RAD_N;
    const f = x - Math.floor(x);
    const extra = cornerExtra[i]! + (cornerExtra[(i + 1) % RAD_N]! - cornerExtra[i]!) * f;
    // Shoulder grazes: the racing line is tighter than the asphalt at these metres.
    // Extra half-width only. Speed, jumps and the Vesta loop mesh are unchanged.
    const sm = u * lapLen;
    let graze = 0;
    const spans = GRAZE[id];
    if (spans) {
      for (const [a, b, e] of spans) if (sm >= a && sm <= b) graze = Math.max(graze, e);
    }
    return lerpArr(pack.widths, t) * 0.5 + extra + graze;
  };
  const bankAt = (t: number) => (lerpArr(pack.banks, t) * Math.PI) / 180;
  const surf = makeSurfaceApi(curve, bankAt, hwAt);
  const holes: PackHole[] = (pack.meta.gaps ?? [])
    .filter((g) => g && g.hole !== false && (g.tGap1 ?? 0) > (g.tGap0 ?? 0))
    .map((g) => {
      const t0 = g.tGap0 ?? g.tLip;
      const t1 = g.tGap1 ?? g.tLand ?? t0;
      return {
        id: g.id,
        t0,
        t1,
        tRamp0: g.tRamp0,
        tLand: g.tLand ?? t1,
        tLandEnd: g.tLandEnd ?? g.tEaseEnd ?? t1,
        respawnT: g.respawnT ?? g.tRamp0,
        lipY: g.lipY,
        landY: g.landY ?? g.farEdgeY ?? g.lipY,
        fallY: g.lipY - 6,
        minSafe: g.minSafeSpeed ?? g.minClearSpeed ?? 18,
      };
    });
  const holeAt = (t: number) => {
    const u = ((t % 1) + 1) % 1;
    return holes.find((h) => u >= h.t0 && u <= h.t1) ?? null;
  };
  const surfaceAt: SurfaceAt = (t, lateral, out) => {
    const o = surf.surfaceAt(t, lateral, out);
    if (holeAt(t)) o.y = -120;
    return o;
  };
  const kickers = [
    ...(pack.meta.gaps ?? [])
      .filter((g) => g && g.hole !== false && (g.tLandEnd ?? 0) > g.tRamp0)
      .map((g) => ({
        t0: g.tRamp0,
        tLip: g.tLip,
        tLand: g.tLand ?? g.tGap1 ?? g.tLip,
        t1: g.tLandEnd ?? g.tEaseEnd ?? g.tLip,
      })),
    ...(pack.meta.kickers ?? [])
      .filter((k) => k && k.hole === false)
      .map((k) => ({
        t0: k.tRamp0,
        tLip: k.tLip,
        tLand: k.tDropEnd ?? k.tLip,
        t1: k.tDropEnd ?? k.tLip,
      })),
  ];
  const checks = pack.meta.checkpoints?.slice() ?? [0.25, 0.5, 0.75];
  (curve as THREE.CatmullRomCurve3 & { userData: Record<string, unknown> }).userData = {
    pickupHints: checks,
    roadHalfWidth: 12,
    halfWidthAt: hwAt,
    startZone: pack.meta.startZone ?? { t0: 0.96, t1: 0.06 },
    surfaceAt,
    frameAt: surf.frameAt,
    bankAt,
    surfaceVersion: 4,
    kickers,
    checkpoints: checks,
    packHoles: holes,
    gripZones: (pack as { gripZones?: unknown[] }).gripZones ?? [],
    pack: pack as unknown as Record<string, unknown>,
    groundDeck: id === "station" ? "lowest" : "near",
  };
  return curve;
}

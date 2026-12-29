import * as THREE from "three";

/**
 * Track Mesh — 3D Spike courses (Grok round v1).
 *
 * One closed lap per theme, 700–800 m of centerline, each with a long straight,
 * an S-bend and a tight hairpin. Courses are authored as turtle paths (straights
 * + constant-radius arcs, so every bend radius is exact and tangents are
 * continuous), closed exactly by solving two straight lengths, then sampled
 * every ~4 m into the CatmullRomCurve3 everything else consumes (`trackCurve`).
 *
 * Public API kept from v0: `CourseId`, `courseFor(id)` returning a closed
 * `THREE.CatmullRomCurve3` with `userData.pickupHints`. New (additive):
 * `userData.halfWidthAt(t)`, `userData.roadHalfWidth`, `userData.course` (meta),
 * `baseHalfWidth`, `HALF_WIDTH_ZONES`, `WIDTH_BLEND_M`, `courseHalfWidthAt(id)`,
 * `halfWidthAtOf(curve)`, `courseMeta(id)`, `COURSE_ROAD_WIDTH`,
 * `COURSE_ROAD_HALF_WIDTH`, `COURSE_MAX_HALF_WIDTH`.
 * R3 T1 (additive): `userData.surfaceAt / frameAt / bankAt / surfaceVersion`, standalone
 * `surfaceAtOf(curve)` / `frameAtOf(curve)`, types `SurfaceSample` / `TrackFrame`.
 */
export type CourseId = "highway" | "olympus" | "belt";

/**
 * Road width zones. Ships are about 2 m across and nine of them race at once, so the
 * asphalt is 24 m (half 12). Hairpins and S-bends are 6/7 of that. The start is 9/7.
 * `baseHalfWidth` drives every zone: change this ONE line to rescale all roads.
 */
export const baseHalfWidth = 12.0;
/** Zone multipliers of `baseHalfWidth` (6/7 and 9/7 of the normal road). */
export const HALF_WIDTH_ZONES = { normal: 1, tight: 6 / 7, start: 9 / 7 } as const;
/** Length (m) of the smoothstep blend between width zones (no steps). */
export const WIDTH_BLEND_M = 30;
/** Start-zone extent (m) at full width. Covers 40 m behind a 9-car grid and 60 m past the line. */
export const START_ZONE_BEHIND_M = 57;
export const START_ZONE_AHEAD_M = 60;
/** Normal (straight) road width — legacy name kept for callers. */
export const COURSE_ROAD_WIDTH = baseHalfWidth * 2;
export const COURSE_ROAD_HALF_WIDTH = baseHalfWidth;
/** Widest point of any course (start straight). */
export const COURSE_MAX_HALF_WIDTH = baseHalfWidth * HALF_WIDTH_ZONES.start;

/** Straight of `s` metres, or an arc of radius `r` turning `a` degrees (+ = left, − = right). */
type Seg =
  | { s: number; tag?: SegTag }
  | { r: number; a: number; tag?: SegTag };
type SegTag = "main" | "straight" | "sbend" | "hairpin" | "sweeper";

type CourseDef = {
  label: string;
  segs: Seg[];
  /** Indices of two non-parallel straights whose lengths are solved to close the loop. */
  close: [number, number];
  /**
   * R3 T2 elevation as a GRADE profile: [segment, metres from segment start, grade (rise/run)].
   * Grade is linear between nodes (wraps), y = ∫grade, y(0) = 0. Two nodes at the same spot = a
   * grade step (only used by the kicker lip). Closure: a smooth correction is added over `closeGrade`.
   */
  grade: [number, number, number][];
  /** Segment range [first, last] whose grade absorbs the loop-closure correction (trapezoid weight). */
  closeGrade: [number, number];
  /** R3 T2 kicker: [segment, metres from segment start] where the ramp starts. */
  kicker?: [number, number];
  /** R3 T4 interior sector checkpoints: [segment, fraction along it]. 3 → 4 sectors. */
  checkpoints: [number, number][];
  /** 4 item-box rows: [segment index, fraction along that segment]. Straights / bend exits only. */
  hints: [number, number][];
};

const TAU = Math.PI * 2;

// Turtle frame: heading θ, forward = (cos θ, −sin θ) in (x, z). θ grows to the left
// (start heading +X, a left turn heads toward −Z). Total turning must be +360°.
const DEFS: Record<CourseId, CourseDef> = {
  // Space Highway — "speedway with a dent": long start straight, two fast left
  // sweepers, a right-left S along the top, then the road dives into the infield
  // for a tight right hairpin and climbs back out. Wide-open infield east of the dent.
  highway: {
    label: "Space Highway",
    segs: [
      { s: 110, tag: "main" }, // 0 start straight (after the line)
      { r: 40, a: 90, tag: "sweeper" }, // 1 east sweeper
      { s: 40, tag: "straight" }, // 2 east side
      { r: 40, a: 90, tag: "sweeper" }, // 3 top-right corner
      { s: 12, tag: "straight" }, // 4
      { r: 28, a: -50, tag: "sbend" }, // 5 S: right
      { r: 28, a: 50, tag: "sbend" }, // 6 S: left
      { s: 8, tag: "straight" }, // 7
      { r: 20, a: 90 }, // 8 dive into the infield
      { s: 30, tag: "straight" }, // 9 down
      { r: 19, a: -180, tag: "hairpin" }, // 10 hairpin (right)
      { s: 30, tag: "straight" }, // 11 back up
      { r: 20, a: 90 }, // 12 out of the dent
      { s: 12, tag: "straight" }, // 13 top-west (closure)
      { r: 40, a: 90, tag: "sweeper" }, // 14 top-left corner
      { s: 57, tag: "straight" }, // 15 west side (closure)
      { r: 40, a: 90, tag: "sweeper" }, // 16 bottom-left corner
      { s: 44, tag: "main" }, // 17 run-up to the line
    ],
    close: [13, 15],
    // Kicker on the start straight after the item row → long climb up the east side →
    // blind crest into the S (hides the road beyond) → dive into the dent, flat hairpin at the
    // bottom → climb out → west side runs back down to the line (closure).
    grade: [
      [0, 0, 0],
      [1, 6, 0], [1, 11, 0.09],
      [4, 0, 0.09], [4, 14, -0.09],
      [9, 26, -0.09], [10, 2, 0],
      [11, 2, 0], [11, 8, 0.08],
      [13, 0, 0.08], [13, 8, 0],
      [17, 0, 0],
    ],
    closeGrade: [14, 16],
    kicker: [0, 64.5],
    checkpoints: [[2, 0.45], [10, 0.5], [15, 0.45]],
    hints: [
      [0, 0.55],
      [4, 0.5],
      [11, 0.6],
      [15, 0.5],
    ],
  },
  // Olympus — "summit triangle": ridge straight, climbing sweeper, an outward
  // right-left switchback S, a cliff hairpin at the summit with an exit kink,
  // long descent back to the ridge.
  olympus: {
    label: "Olympus",
    segs: [
      { s: 100, tag: "main" }, // 0 ridge straight
      { r: 34, a: 120, tag: "sweeper" }, // 1 climbing sweeper
      { s: 150, tag: "straight" }, // 2 climb (closure)
      { r: 26, a: -55, tag: "sbend" }, // 3 switchback S: right
      { r: 26, a: 55, tag: "sbend" }, // 4 switchback S: left
      { s: 30, tag: "straight" }, // 5
      { r: 18, a: 180, tag: "hairpin" }, // 6 summit hairpin
      { s: 10, tag: "straight" }, // 7
      { r: 30, a: -60 }, // 8 exit kink
      { s: 170, tag: "straight" }, // 9 descent
      { r: 36, a: 120, tag: "sweeper" }, // 10 back onto the ridge
      { s: 35, tag: "main" }, // 11 run-up (closure)
    ],
    close: [2, 11],
    // Ridge dips after the start zone → long 10 % climb (sweeper + climb straight) → blind crest
    // into the switchback S → summit hairpin (flat) → 10 % descent with the kicker after the item
    // row → back up onto the ridge (closure).
    grade: [
      [0, 0, 0],
      [0, 52, 0], [0, 61, -0.1],
      [0, 90, -0.1], [1, 4, 0.1],
      [2, 145, 0.1], [3, 12, -0.03],
      [3, 20, -0.03], [4, 6, 0.08],
      [5, 22, 0.08], [6, 4, 0],
      [7, 0, 0], [7, 8, -0.1],
      [9, 88, -0.1], [9, 95, 0],
      [9, 140, 0], [9, 148, -0.1],
      [9, 168, -0.1],
      [11, 4, 0],
    ],
    closeGrade: [10, 10],
    kicker: [9, 97.5],
    checkpoints: [[2, 0.4], [6, 0.5], [10, 0.5]],
    hints: [
      [0, 0.55],
      [2, 0.45],
      [5, 0.5],
      [9, 0.55],
    ],
  },
  // Neon Belt — "grid hook": angular city blocks, tight 90° corners, a kinked
  // chicane S on the top run, a west hairpin that hooks back under the top run.
  belt: {
    label: "Neon Belt",
    segs: [
      { s: 110, tag: "main" }, // 0 main straight
      { r: 22, a: 90, tag: "sweeper" }, // 1
      { s: 90, tag: "straight" }, // 2 east side
      { r: 22, a: 90, tag: "sweeper" }, // 3
      { s: 30, tag: "straight" }, // 4 top run
      { r: 20, a: -55, tag: "sbend" }, // 5 chicane: right
      { r: 20, a: 55, tag: "sbend" }, // 6 chicane: left
      { s: 60, tag: "straight" }, // 7 top run (closure)
      { r: 19, a: 180, tag: "hairpin" }, // 8 west hairpin
      { s: 40, tag: "straight" }, // 9 hook back east
      { r: 22, a: -90 }, // 10 down
      { s: 40, tag: "straight" }, // 11 (closure)
      { r: 22, a: 90, tag: "sweeper" }, // 12 onto the main
      { s: 30, tag: "main" }, // 13 run-up
    ],
    close: [7, 11],
    // Kicker on the main straight after the item row → 10 % climb up the east side → blind crest
    // in the top-right corner → long gentle descent along the top run to a flat west hairpin →
    // flat hook → climb back to the main straight (closure).
    grade: [
      [0, 0, 0],
      [1, 0, 0], [1, 8, 0.1],
      [3, 0, 0.1], [3, 16, -0.05],
      [7, 145, -0.05], [7, 155, 0],
      [10, 34, 0], [11, 6, 0.06],
      [12, 26, 0.06], [12, 34, 0],
    ],
    closeGrade: [11, 12],
    kicker: [0, 59],
    checkpoints: [[2, 0.4], [8, 0.5], [11, 0.45]],
    hints: [
      [0, 0.5],
      [2, 0.55],
      [7, 0.45],
      [11, 0.5],
    ],
  },
};

export type CourseMeta = {
  id: CourseId;
  label: string;
  /** Centerline length (m). */
  length: number;
  /** Bounding box of the centerline in XZ (m). */
  bbox: { minX: number; maxX: number; minZ: number; maxZ: number; w: number; d: number; aspect: number };
  /** Smallest authored arc radius (m). */
  minRadius: number;
  /** Lap fractions (0..1) of named features, for QA cameras / other lanes. */
  features: {
    /** Longest straight: start / end / midpoint. */
    straight: { t0: number; t1: number; mid: number };
    sBend: { t0: number; t1: number };
    hairpin: { t0: number; t1: number; radius: number };
  };
  /** Segment table in lap fractions (debug). */
  segments: { tag: string; t0: number; t1: number; radius?: number; angle?: number }[];
  pickupHints: number[];
  /** Normal-road half width (= baseHalfWidth). Use halfWidthAt(t) for the local value. */
  roadHalfWidth: number;
  /** Min / max local half width on this lap. */
  halfWidthRange: [number, number];
  /** R3 T2: horizontal centreline length (m); `length` is the 3D length. */
  lengthHorizontal: number;
  /** R3 T2: elevation peak-to-peak (m) of the authored profile. */
  elevationP2P: number;
  /** R3 T2 kickers (lap fractions of the 3D curve) + authored geometry. */
  kickers: Kicker[];
  /** R3 T4 interior sector checkpoints (lap fractions, ascending). */
  checkpoints: number[];
};

/** R3 T2 kicker: ramp start t0, lip tLip, touchdown tLand (authored), end of the landing ease t1. */
export type Kicker = { t0: number; t1: number; tLip: number; tLand: number };

/**
 * R3 T2 kicker geometry (Unity-approved): 13° authored lip (≈11.6° effective); ground 0.8 m below the lip 12 m out with a
 * 18 % down-slope there (Unity 2026-10-09; ≈0.43 s of air at 26 m/s, g 30 m/s²); then eases to level over 25 m.
 * The lip top is rounded over `lipRoundM` (3 m); between lip and touchdown the ground stays under the
 * 26 m/s flight path, so the ship never clips it mid-air.
 */
export const KICKER = {
  rampM: 6,
  lipDeg: 13, // Unity 2026-10-09: authored 13° (≈11.6° effective after the 3 m lip rounding / spline)
  flightM: 12,
  dropM: 0.8,
  landGrade: -0.18, // Unity 2026-10-09: 15 % → 18 % (landing ramp only; impact ≈ 4 m/s)
  easeM: 25,
  /**
   * R3 (Rocket Ships pitch snap, Unity 2026-10-09): the lip top is rounded over this many metres AFTER the lip
   * (grade 12° → the flight-zone grade, linear) instead of a one-sample grade step. Launch angle
   * is 13° authored (≈11.6° effective after spline rounding); vertical R ≈ 11.5 m < v²/g, so ≥ ~19 m/s detaches at the lip;
   * the flight zone is re-solved so the ground is still `dropM` below the lip `flightM` out.
   */
  lipRoundM: 3,
} as const;
export const KICKER_LENGTH_M = KICKER.rampM + KICKER.flightM + KICKER.easeM;

/** R3 T3 bank targets (deg, tilted toward the inside of the turn) and ramp length (m, ≥ 8). */
export const BANK_DEG = { hairpin: 15, sbend: 8 } as const;
export const BANK_RAMP_M = 12;

type Built = { pts: THREE.Vector3[]; meta: CourseMeta; hw: Float32Array; bank: Float32Array };

const HW_LUT = 2048;

/** Width zones → smooth half-width lookup table (HW_LUT samples around the lap). */
function buildHalfWidthLut(segT: CourseMeta["segments"], total: number): Float32Array {
  const base = baseHalfWidth;
  const B = WIDTH_BLEND_M;
  type Zone = { s0: number; s1: number; hw: number };
  const zones: Zone[] = [];
  // Tight zones: each run of consecutive S-bend arcs, and each hairpin (full width
  // reached at the arc entry, released after the exit → blends live on the straights).
  for (let i = 0; i < segT.length; i++) {
    const tag = segT[i]!.tag;
    if (tag !== "sbend" && tag !== "hairpin") continue;
    let j = i;
    while (j + 1 < segT.length && segT[j + 1]!.tag === tag) j++;
    zones.push({ s0: segT[i]!.t0 * total, s1: segT[j]!.t1 * total, hw: base * HALF_WIDTH_ZONES.tight });
    i = j;
  }
  zones.push({ s0: -START_ZONE_BEHIND_M, s1: START_ZONE_AHEAD_M, hw: base * HALF_WIDTH_ZONES.start });
  const ss = (e0: number, e1: number, x: number) => {
    const u = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return u * u * (3 - 2 * u);
  };
  const out = new Float32Array(HW_LUT);
  for (let i = 0; i < HW_LUT; i++) {
    const s = (i / HW_LUT) * total;
    let up = 0;
    let down = 0;
    for (const z of zones) {
      // evaluate at s and its lap wraps so zones crossing t=0 work
      for (const sw of [s - total, s, s + total]) {
        const k = ss(z.s0 - B, z.s0, sw) * (1 - ss(z.s1, z.s1 + B, sw));
        const dlt = (z.hw - base) * k;
        if (dlt > up) up = dlt;
        if (dlt < down) down = dlt;
      }
    }
    out[i] = base + up + down;
  }
  return out;
}

/** Linear lookup into a half-width LUT at lap position t (wraps). */
function lutAt(lut: Float32Array, t: number): number {
  const n = lut.length;
  const f = (((t % 1) + 1) % 1) * n;
  const i = Math.floor(f) % n;
  const r = f - Math.floor(f);
  return lut[i]! + (lut[(i + 1) % n]! - lut[i]!) * r;
}

/**
 * Metres between Catmull-Rom control points. R3 T2: 4 → 0.5 so the kicker lip / landing and the
 * 70 m crests are represented by the spline (4 m rounded the lip into a 30 m crest = no launch).
 * The count is nudged (±5 %) so a control point sits exactly on the kicker lip.
 */
const SAMPLE_STEP = 0.5;
const INT_STEP = 0.25; // metres per curvature-integration step
/**
 * Easement length (m): the piecewise-constant curvature is box-filtered over this
 * window, i.e. every straight↔arc joint gets a linear curvature ramp (clothoid
 * transition). Peak radii stay exact because every arc is longer than this.
 */
const EASE_M = 8;

const segLen = (sg: Seg) => ("s" in sg ? sg.s : (Math.abs(sg.a) * Math.PI * sg.r) / 180);

type Path = { x: Float64Array; z: Float64Array; th: Float64Array; n: number; total: number };

/** Integrate the eased curvature profile of `segs` from the origin, heading +X. */
function integrate(segs: Seg[]): Path {
  const lens = segs.map(segLen);
  const total = lens.reduce((a, b) => a + b, 0);
  const n = Math.max(16, Math.round(total / INT_STEP));
  const h = total / n;
  // Cell-averaged curvature (exact overlap of each cell with each segment), so the
  // integrated turning is exactly the authored total and closure stays linear.
  const kRaw = new Float64Array(n);
  let acc = 0;
  for (const [k, sg] of segs.entries()) {
    const L = lens[k]!;
    const kv = "s" in sg ? 0 : Math.sign(sg.a) / sg.r;
    if (kv !== 0) {
      const a0 = acc / h;
      const a1 = (acc + L) / h;
      for (let i = Math.floor(a0); i < Math.min(n, Math.ceil(a1)); i++) {
        const ov = Math.min(a1, i + 1) - Math.max(a0, i);
        if (ov > 0) kRaw[i] = kRaw[i]! + kv * ov;
      }
    }
    acc += L;
  }
  // circular box filter → linear curvature ramps at every joint
  const w = Math.max(1, Math.round(EASE_M / h));
  const kap = new Float64Array(n);
  let run = 0;
  for (let j = -Math.floor(w / 2); j < w - Math.floor(w / 2); j++) run += kRaw[(j + n) % n]!;
  for (let i = 0; i < n; i++) {
    kap[i] = run / w;
    run += kRaw[(i + w - Math.floor(w / 2)) % n]! - kRaw[(i - Math.floor(w / 2) + n) % n]!;
  }
  const x = new Float64Array(n + 1);
  const z = new Float64Array(n + 1);
  const th = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    const dth = kap[i]! * h;
    const mid = th[i]! + dth / 2;
    x[i + 1] = x[i]! + Math.cos(mid) * h;
    z[i + 1] = z[i]! - Math.sin(mid) * h;
    th[i + 1] = th[i]! + dth;
  }
  return { x, z, th, n, total };
}

/** Heading (rad) of the authored path at the middle of segment `idx`. */
function headingAt(segs: Seg[], idx: number) {
  let th = 0;
  for (let i = 0; i < idx; i++) {
    const sg = segs[i]!;
    if (!("s" in sg)) th += (sg.a * Math.PI) / 180;
  }
  return th;
}

/**
 * Solve the two `close` straights so the eased loop ends exactly at the origin.
 * Changing a straight's length only translates everything after it (as long as it
 * stays longer than the easement), so this is a 2×2 linear solve, iterated.
 */
function closeLoop(def: CourseDef): Seg[] {
  const segs = def.segs.map((s) => ({ ...s }));
  const [ia, ib] = def.close;
  const ta = headingAt(segs, ia);
  const tb = headingAt(segs, ib);
  const ax = Math.cos(ta);
  const az = -Math.sin(ta);
  const bx = Math.cos(tb);
  const bz = -Math.sin(tb);
  const det = ax * bz - az * bx;
  if (Math.abs(det) < 1e-6) throw new Error("spikeCourses: closing straights are parallel");
  for (let it = 0; it < 4; it++) {
    const p = integrate(segs);
    const rx = -p.x[p.n]!;
    const rz = -p.z[p.n]!;
    if (Math.hypot(rx, rz) < 1e-6) break;
    const da = (rx * bz - rz * bx) / det;
    const db = (ax * rz - az * rx) / det;
    (segs[ia] as { s: number }).s += da;
    (segs[ib] as { s: number }).s += db;
  }
  for (const i of def.close) {
    const L = (segs[i] as { s: number }).s;
    if (!(L > EASE_M)) throw new Error(`spikeCourses: closing straight ${i} solved to ${L.toFixed(1)} m`);
  }
  return segs;
}

/** Grade nodes (+ kicker nodes) → absolute-metre sorted list. */
function gradeNodes(def: CourseDef, segStart: number[]): { s: number; g: number }[] {
  const out = def.grade.map(([sg, m, g]) => ({ s: segStart[sg]! + m, g }));
  if (def.kicker) {
    const k0 = segStart[def.kicker[0]]! + def.kicker[1];
    const lipG = Math.tan((KICKER.lipDeg * Math.PI) / 180);
    const F = KICKER.flightM;
    const R = KICKER.lipRoundM;
    // grade: lipG → gR over R (rounded top), gR → landGrade over F − R; total drop at F = dropM.
    const gR = (-KICKER.dropM - (R * lipG) / 2 - ((F - R) * KICKER.landGrade) / 2) / (F / 2);
    out.push(
      { s: k0, g: 0 },
      { s: k0 + KICKER.rampM, g: lipG },
      { s: k0 + KICKER.rampM + R, g: gR },
      { s: k0 + KICKER.rampM + F, g: KICKER.landGrade },
      { s: k0 + KICKER_LENGTH_M, g: 0 },
    );
  }
  out.sort((p, q) => p.s - q.s);
  return out;
}

/** Piecewise-linear periodic grade at s. */
function gradeAt(nodes: { s: number; g: number }[], total: number, s: number): number {
  const n = nodes.length;
  let i = n - 1;
  for (let k = 0; k < n; k++) if (nodes[k]!.s <= s) i = k;
  const A = nodes[i]!;
  const B = i + 1 < n ? nodes[i + 1]! : { s: nodes[0]!.s + total, g: nodes[0]!.g };
  let sa = A.s;
  let ss = s;
  if (ss < sa) ss += total;
  const span = B.s - sa;
  return span <= 1e-9 ? B.g : A.g + ((B.g - A.g) * (ss - sa)) / span;
}

function build(id: CourseId): Built {
  const def = DEFS[id] ?? DEFS.highway;
  const segs = closeLoop(def);
  const path = integrate(segs);
  const lens = segs.map(segLen);
  const total = path.total;
  const h = total / path.n;
  const segStart: number[] = [];
  {
    let acc0 = 0;
    for (const L of lens) {
      segStart.push(acc0);
      acc0 += L;
    }
  }

  // --- R3 T2: elevation from the grade profile on the integration grid ---
  const nodes = gradeNodes(def, segStart);
  const nG = path.n;
  const gBase = new Float64Array(nG);
  const wClose = new Float64Array(nG);
  const cs0 = segStart[def.closeGrade[0]]!;
  const cs1 = segStart[def.closeGrade[1]]! + lens[def.closeGrade[1]]!;
  const RAMP_W = 15;
  for (let i = 0; i < nG; i++) {
    const sm = (i + 0.5) * h;
    gBase[i] = gradeAt(nodes, total, sm);
    const w = Math.min(1, Math.max(0, (sm - cs0) / RAMP_W), Math.max(0, (cs1 - sm) / RAMP_W));
    wClose[i] = sm >= cs0 && sm <= cs1 ? w : 0;
  }
  let yEnd = 0;
  let wSum = 0;
  for (let i = 0; i < nG; i++) {
    yEnd += gBase[i]! * h;
    wSum += wClose[i]! * h;
  }
  const delta = wSum > 0 ? -yEnd / wSum : 0;
  const yS = new Float64Array(nG + 1); // y at s = i·h
  const s3 = new Float64Array(nG + 1); // 3D arc length at s = i·h
  for (let i = 0; i < nG; i++) {
    const g = gBase[i]! + delta * wClose[i]!;
    yS[i + 1] = yS[i]! + g * h;
    s3[i + 1] = s3[i]! + h * Math.sqrt(1 + g * g);
  }
  const total3 = s3[nG]!;
  const yAtS = (s: number) => {
    const f = ((((s / total) % 1) + 1) % 1) * nG;
    const j = Math.min(nG - 1, Math.floor(f));
    return yS[j]! + (yS[j + 1]! - yS[j]!) * (f - j);
  };
  /** Horizontal metres → 3D lap fraction t (the curve's getPointAt parameter). */
  const tOfS = (s: number) => {
    const w = (((s % total) + total) % total) / h;
    const j = Math.min(nG - 1, Math.floor(w));
    return (s3[j]! + (s3[j + 1]! - s3[j]!) * (w - j)) / total3;
  };
  /** 3D lap fraction t → horizontal metres (inverse of tOfS, binary search). */
  const sOfT = (t: number) => {
    const target = ((((t % 1) + 1) % 1) * total3);
    let lo = 0;
    let hi = nG;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (s3[mid]! <= target) lo = mid;
      else hi = mid;
    }
    const span = s3[lo + 1]! - s3[lo]! || 1;
    return (lo + (target - s3[lo]!) / span) * h;
  };
  let yMin = Infinity;
  let yMax = -Infinity;
  for (let i = 0; i <= nG; i++) {
    yMin = Math.min(yMin, yS[i]!);
    yMax = Math.max(yMax, yS[i]!);
  }

  // Control points every ~SAMPLE_STEP m of arc length (one lands exactly on the kicker lip).
  let nPts = Math.max(12, Math.round(total / SAMPLE_STEP));
  if (def.kicker) {
    const sLip = segStart[def.kicker[0]]! + def.kicker[1] + KICKER.rampM;
    let best = nPts;
    let bestErr = Infinity;
    for (let n = Math.round(nPts * 0.95); n <= Math.round(nPts * 1.05); n++) {
      const f = (sLip * n) / total;
      const err = Math.abs(f - Math.round(f));
      if (err < bestErr) {
        bestErr = err;
        best = n;
      }
    }
    nPts = best;
  }
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < nPts; i++) {
    const s = (i / nPts) * total;
    const f = s / h;
    const j = Math.min(path.n - 1, Math.floor(f));
    const r = f - j;
    const px = path.x[j]! + (path.x[j + 1]! - path.x[j]!) * r;
    const pz = path.z[j]! + (path.z[j + 1]! - path.z[j]!) * r;
    pts.push(new THREE.Vector3(px, yAtS(s), pz));
  }

  const segT: CourseMeta["segments"] = [];
  let acc = 0;
  segs.forEach((sg, k) => {
    const L = lens[k]!;
    segT.push({
      tag: sg.tag ?? ("s" in sg ? "straight" : "bend"),
      t0: tOfS(acc),
      t1: acc + L >= total - 1e-9 ? 1 : tOfS(acc + L),
      ...("s" in sg ? {} : { radius: sg.r, angle: sg.a }),
    });
    acc += L;
  });

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  const w = maxX - minX;
  const d = maxZ - minZ;

  // Main straight wraps the line: run-up (last seg) + first seg.
  const first = segT[0]!;
  const last = segT[segT.length - 1]!;
  const wraps = segs[0]!.tag === "main" && segs[segs.length - 1]!.tag === "main";
  const st0 = wraps ? last.t0 : first.t0;
  const st1 = first.t1;
  const stLen = wraps ? st1 + (1 - st0) : st1 - st0;
  const straight = { t0: st0, t1: st1, mid: (st0 + stLen / 2) % 1 };
  const sIdx = segs.findIndex((x) => x.tag === "sbend");
  let sEnd = sIdx;
  while (sEnd + 1 < segs.length && segs[sEnd + 1]!.tag === "sbend") sEnd++;
  const hIdx = segs.findIndex((x) => x.tag === "hairpin");
  let minRadius = Infinity;
  for (const sg of segs) if (!("s" in sg)) minRadius = Math.min(minRadius, sg.r);
  const hp = segs[hIdx] as { r: number } | undefined;

  const pickupHints = def.hints
    .map(([i, f]) => +tOfS(segStart[i]! + lens[i]! * f).toFixed(4))
    .sort((a, b) => a - b);
  const kickers: Kicker[] = def.kicker
    ? [
        (() => {
          const k0 = segStart[def.kicker[0]]! + def.kicker[1];
          return {
            t0: tOfS(k0),
            t1: tOfS(k0 + KICKER_LENGTH_M),
            tLip: tOfS(k0 + KICKER.rampM),
            tLand: tOfS(k0 + KICKER.rampM + KICKER.flightM),
          };
        })(),
      ]
    : [];
  const checkpoints = def.checkpoints.map(([i, f]) => tOfS(segStart[i]! + lens[i]! * f)).sort((a, b) => a - b);

  const meta: CourseMeta = {
    id,
    label: def.label,
    length: total3,
    lengthHorizontal: total,
    elevationP2P: yMax - yMin,
    kickers,
    checkpoints,
    bbox: { minX, maxX, minZ, maxZ, w, d, aspect: Math.max(w, d) / Math.max(1e-6, Math.min(w, d)) },
    minRadius,
    features: {
      straight,
      sBend: sIdx >= 0 ? { t0: segT[sIdx]!.t0, t1: segT[sEnd]!.t1 } : { t0: 0, t1: 0 },
      hairpin: hIdx >= 0 ? { t0: segT[hIdx]!.t0, t1: segT[hIdx]!.t1, radius: hp!.r } : { t0: 0, t1: 0, radius: 0 },
    },
    segments: segT,
    pickupHints,
    roadHalfWidth: COURSE_ROAD_HALF_WIDTH,
    halfWidthRange: [0, 0],
  };
  // Width zones are authored in horizontal metres (segment table in s); resample the LUT onto t.
  const segS = segs.map((_, k) => ({ tag: segT[k]!.tag, t0: segStart[k]! / total, t1: (segStart[k]! + lens[k]!) / total }));
  const hwS = buildHalfWidthLut(segS, total);
  const hw = new Float32Array(HW_LUT);
  for (let i = 0; i < HW_LUT; i++) hw[i] = lutAt(hwS, sOfT(i / HW_LUT) / total);
  // R3 T3 bank LUT on t: smoothstep ramps of BANK_RAMP_M centred on each banked arc's ends.
  const bank = new Float32Array(HW_LUT);
  {
    const arcs: { s0: number; s1: number; b: number }[] = [];
    segs.forEach((sg, k) => {
      if ("s" in sg) return;
      const tag = sg.tag;
      const deg = tag === "hairpin" ? BANK_DEG.hairpin : tag === "sbend" ? BANK_DEG.sbend : 0;
      if (!deg) return;
      // left turn (a > 0): inside = left → raise the right edge (bank > 0)
      arcs.push({ s0: segStart[k]!, s1: segStart[k]! + lens[k]!, b: Math.sign(sg.a) * ((deg * Math.PI) / 180) });
    });
    const ss = (e0: number, e1: number, x: number) => {
      const u = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
      return u * u * (3 - 2 * u);
    };
    const Rb = BANK_RAMP_M;
    for (let i = 0; i < HW_LUT; i++) {
      const s = sOfT(i / HW_LUT);
      let v = 0;
      for (const a of arcs)
        for (const sw of [s - total, s, s + total]) v += a.b * ss(a.s0 - Rb / 2, a.s0 + Rb / 2, sw) * (1 - ss(a.s1 - Rb / 2, a.s1 + Rb / 2, sw));
      bank[i] = v;
    }
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of hw) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  meta.halfWidthRange = [lo, hi];
  return { pts, meta, hw, bank };
}

const cache = new Map<CourseId, Built>();
const built = (id: CourseId) => {
  const key = (DEFS[id] ? id : "highway") as CourseId;
  let b = cache.get(key);
  if (!b) {
    b = build(key);
    cache.set(key, b);
  }
  return b;
};

/** Course metadata (length, bbox, features, hints) without building a curve. */
export function courseMeta(id: CourseId): CourseMeta {
  return built(id).meta;
}

/** Local road half width (m) at lap position t ∈ [0, 1) for a course (smooth, wraps). */
export type HalfWidthAt = (t: number) => number;

/** Per-course half-width function (same values as `trackCurve.userData.halfWidthAt`). */
export function courseHalfWidthAt(id: CourseId): HalfWidthAt {
  const lut = built(id).hw;
  return (t: number) => lutAt(lut, t);
}

export type CourseUserData = {
  pickupHints: number[];
  /** Normal-road half width (= baseHalfWidth); prefer halfWidthAt(t). */
  roadHalfWidth: number;
  /** Local half width at lap position t (0..1). */
  halfWidthAt: HalfWidthAt;
  /** Full-width start zone as lap fractions (t0 wraps past 0; see startZoneOf). */
  startZone: StartZone;
  course: CourseMeta;
  /** R3 T1: road surface at (t, lateral): height, normal, bank. See `SurfaceAt`. */
  surfaceAt: SurfaceAt;
  /** R3 T1: road frame at t (centreline pos, unit tangent, banked right, up). See `FrameAt`. */
  frameAt: FrameAt;
  /** R3 T1: road bank (rad, + = right edge up) at lap t. 0 everywhere until T3. */
  bankAt: (t: number) => number;
  /** Surface API version (1 = flat, T1; 3 = T2 elevation + T3 banking). Values change, signatures don't. */
  surfaceVersion: number;
  /** R3 T2: kicker ranges on this lap (lap fractions). Drive Feel G7 airtime; no checkpoint/hint inside. */
  kickers: Kicker[];
  /** R3 T4: interior sector checkpoints (ascending lap fractions); LapTracker requires them in order. */
  checkpoints: number[];
};

/** Full-width start zone: t0 = 1 − START_ZONE_BEHIND_M/total (wraps past 0), t1 = START_ZONE_AHEAD_M/total. */
export type StartZone = { t0: number; t1: number };
const startZoneForLength = (total: number): StartZone => ({
  t0: 1 - START_ZONE_BEHIND_M / total,
  t1: START_ZONE_AHEAD_M / total,
});

/**
 * Full-width start zone (28 m behind / 50 m ahead of the line) as lap fractions.
 * Reads `curve.userData.startZone` when present, else derives it from the curve length.
 * The zone wraps: t is inside when t >= t0 || t <= t1.
 */
export function startZoneOf(curve: unknown): StartZone {
  const ud = (curve as { userData?: { startZone?: StartZone } } | null)?.userData?.startZone;
  if (ud && Number.isFinite(ud.t0) && Number.isFinite(ud.t1)) return { t0: ud.t0, t1: ud.t1 };
  const len = (curve as { getLength?: () => number } | null)?.getLength?.();
  return startZoneForLength(typeof len === "number" && len > 0 ? len : 760);
}

/** Read halfWidthAt off any curve (falls back to a constant for non-course curves). */
export function halfWidthAtOf(curve: unknown, fallback = baseHalfWidth): HalfWidthAt {
  const f = (curve as { userData?: { halfWidthAt?: unknown } } | null)?.userData?.halfWidthAt;
  return typeof f === "function" ? (f as HalfWidthAt) : () => fallback;
}


// ---------------------------------------------------------------------------
// R3 T1 — surface API for the free-heading drive model (Drive Feel D1).
// ---------------------------------------------------------------------------

/**
 * Road surface at (t, lateral). Reuse one per racer (`out`) — no allocation at 60 Hz.
 * - `y`: world height of the road surface (asphalt top) at that point. Ship / rival
 *   pose height = `y + 0.55` (today's hover lift; spike3d/spikeRivals own that 0.55).
 * - `normal`: unit surface normal (cross-section is planar, so it is the same across the
 *   width at a given t). v1 = the pitched road up `normalize(right × tangent)`; it differs
 *   from world up only by the road grade (≤ ~1° today).
 * - `bankRad`: road bank at t (+ = right edge raised). v1 = 0.
 * - `edgeDist`: metres past the LOCAL road edge (`|lateral| − halfWidthAt(t)`); negative on the road.
 * - `zone`: off-road depth zone from `edgeDist` and `OFFROAD_ZONES_M` (Addendum G6):
 *   road (≤ 0) · shoulder (0..1.5] · medium (1.5..3.0] · deep (> 3.0, up to the wall at OFFROAD_WALL_M).
 */
export type OffroadZone = "road" | "shoulder" | "medium" | "deep";
export type SurfaceSample = {
  y: number;
  normal: THREE.Vector3;
  bankRad: number;
  zone: OffroadZone;
  edgeDist: number;
};

/**
 * Addendum G (Unity 2026-10-09): off-road depth zones, measured OUTWARD from the local road edge
 * `halfWidthAt(t)`. Each value is the OUTER limit (m past the edge) of that zone: shoulder 0..1.5,
 * medium 1.5..3.0, deep 3.0..5.0 (and beyond, if anything ever gets past the wall). Tunable.
 */
export const OFFROAD_ZONES_M = { shoulder: 1.5, medium: 3.0, deep: 5.0 } as const;
/**
 * Default wall offset (m past the local road edge). PROVISIONAL: pending Drive Feel D3 / Track Mesh T4
 * (D3's current OFFROAD_BAND_M may differ until they converge on one number).
 */
export const OFFROAD_WALL_M = 5.0;
/** Reference data only (Addendum G6): top-speed cap per zone. Drive Feel applies it; surfaceAt does not. */
export const OFFROAD_SPEED_CAP = { shoulder: 0.7, medium: 0.5, deep: 0.3 } as const;

/** Zone for a distance past the road edge (m; negative = on the road). Allocation-free. */
export function offroadZoneOf(edgeDist: number): OffroadZone {
  if (edgeDist <= 0) return "road";
  if (edgeDist <= OFFROAD_ZONES_M.shoulder) return "shoulder";
  if (edgeDist <= OFFROAD_ZONES_M.medium) return "medium";
  return "deep";
}
/**
 * Road frame at lap t (all unit vectors except `pos`):
 * - `pos`: centreline point (= `curve.getPointAt(t)`; lateral 0, surface height).
 * - `tangent`: direction of travel (= `getTangentAt(t)`, includes grade).
 * - `right`: banked right of travel. v1 = flat `normalize(tangent × worldUp)` → same sign
 *   as spike3d `lateral` and `trackEdgeInfo().lateral` (right.y = 0 exactly while bank = 0).
 * - `up`: `normalize(right × tangent)` = surface normal.
 * A point on the road: `pos + right · lateral` (that is exactly how surfaceAt gets y).
 */
export type TrackFrame = { pos: THREE.Vector3; tangent: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3 };
export type SurfaceAt = (t: number, lateral: number, out?: SurfaceSample) => SurfaceSample;
export type FrameAt = (t: number, out?: TrackFrame) => TrackFrame;

export const newSurfaceSample = (): SurfaceSample => ({
  y: 0,
  normal: new THREE.Vector3(0, 1, 0),
  bankRad: 0,
  zone: "road",
  edgeDist: -baseHalfWidth,
});
export const newTrackFrame = (): TrackFrame => ({
  pos: new THREE.Vector3(),
  tangent: new THREE.Vector3(1, 0, 0),
  right: new THREE.Vector3(0, 0, 1),
  up: new THREE.Vector3(0, 1, 0),
});

/** Arc-length spacing (m) of the surface frame LUT. Linear interp error on y ≪ 1 mm. */
export const SURFACE_LUT_STEP_M = 0.25;

/**
 * Frame LUT sampled exactly like the road strip / ship (`getPointAt(i/N)`, `getTangentAt(i/N)`),
 * so the arc-length parameterisation is identical to trackCurve's. Lookup is O(1).
 */
type FrameLut = { n: number; p: Float64Array; tg: Float64Array };

function buildFrameLut(curve: THREE.Curve<THREE.Vector3>): FrameLut {
  const len = curve.getLength();
  const n = Math.max(256, Math.round(len / SURFACE_LUT_STEP_M));
  const p = new Float64Array(n * 3);
  const tg = new Float64Array(n * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    curve.getPointAt(i / n, v);
    p[i * 3] = v.x;
    p[i * 3 + 1] = v.y;
    p[i * 3 + 2] = v.z;
    curve.getTangentAt(i / n, v).normalize();
    tg[i * 3] = v.x;
    tg[i * 3 + 1] = v.y;
    tg[i * 3 + 2] = v.z;
  }
  return { n, p, tg };
}

const ZERO_BANK = (_t: number) => 0;

/**
 * Build `frameAt` / `surfaceAt` for a curve + bank profile. Both share one LUT; neither
 * allocates when given `out`. Signatures are final: T2 (elevation) only changes the curve's
 * y, T3 (banking) only supplies a non-zero `bankAt` — no caller changes.
 */
export function makeSurfaceApi(
  curve: THREE.Curve<THREE.Vector3>,
  bankAt: (t: number) => number = ZERO_BANK,
  hwAt: HalfWidthAt = () => baseHalfWidth,
): { frameAt: FrameAt; surfaceAt: SurfaceAt } {
  let lut: FrameLut | null = null;
  // scratch (module-private per curve; never handed out)
  let tx = 0, ty = 0, tz = 0, rx = 0, ry = 0, rz = 0, ux = 0, uy = 0, uz = 0;
  let px = 0, py = 0, pz = 0, bank = 0;
  /** Fill the scratch frame at t (wraps). */
  const eval_ = (t: number) => {
    const L = lut ?? (lut = buildFrameLut(curve));
    const n = L.n;
    const f = (t - Math.floor(t)) * n;
    let i = Math.floor(f);
    const r = f - i;
    if (i >= n) i -= n;
    const j = i + 1 === n ? 0 : i + 1;
    const a = i * 3;
    const b = j * 3;
    const P = L.p;
    const T = L.tg;
    px = P[a]! + (P[b]! - P[a]!) * r;
    py = P[a + 1]! + (P[b + 1]! - P[a + 1]!) * r;
    pz = P[a + 2]! + (P[b + 2]! - P[a + 2]!) * r;
    tx = T[a]! + (T[b]! - T[a]!) * r;
    ty = T[a + 1]! + (T[b + 1]! - T[a + 1]!) * r;
    tz = T[a + 2]! + (T[b + 2]! - T[a + 2]!) * r;
    let l = Math.hypot(tx, ty, tz) || 1;
    tx /= l;
    ty /= l;
    tz /= l;
    // flat right = tangent × worldUp = (−tz, 0, tx)
    let r0x = -tz;
    let r0z = tx;
    l = Math.hypot(r0x, r0z);
    if (l < 1e-9) {
      r0x = 1;
      r0z = 0;
    } else {
      r0x /= l;
      r0z /= l;
    }
    // flat up = r0 × tangent
    const u0x = 0 * tz - r0z * ty;
    const u0y = r0z * tx - r0x * tz;
    const u0z = r0x * ty - 0 * tx;
    bank = bankAt(t);
    if (bank === 0) {
      rx = r0x;
      ry = 0;
      rz = r0z;
      ux = u0x;
      uy = u0y;
      uz = u0z;
    } else {
      // rotate the cross-section about the tangent: right edge up for bank > 0
      const c = Math.cos(bank);
      const s = Math.sin(bank);
      rx = r0x * c + u0x * s;
      ry = u0y * s;
      rz = r0z * c + u0z * s;
      ux = u0x * c - r0x * s;
      uy = u0y * c;
      uz = u0z * c - r0z * s;
    }
    l = Math.hypot(ux, uy, uz) || 1;
    ux /= l;
    uy /= l;
    uz /= l;
  };
  const frameAt: FrameAt = (t, out) => {
    const o = out ?? newTrackFrame();
    eval_(t);
    o.pos.set(px, py, pz);
    o.tangent.set(tx, ty, tz);
    o.right.set(rx, ry, rz);
    o.up.set(ux, uy, uz);
    return o;
  };
  const surfaceAt: SurfaceAt = (t, lateral, out) => {
    const o = out ?? newSurfaceSample();
    eval_(t);
    o.y = py + ry * lateral;
    o.normal.set(ux, uy, uz);
    o.bankRad = bank;
    const ed = Math.abs(lateral) - hwAt(t - Math.floor(t));
    o.edgeDist = ed;
    o.zone = offroadZoneOf(ed);
    return o;
  };
  return { frameAt, surfaceAt };
}

const apiCache = new WeakMap<object, { frameAt: FrameAt; surfaceAt: SurfaceAt }>();
const plainApi = (curve: THREE.Curve<THREE.Vector3>) => {
  let a = apiCache.get(curve);
  if (!a) {
    a = makeSurfaceApi(curve, ZERO_BANK, halfWidthAtOf(curve));
    apiCache.set(curve, a);
  }
  return a;
};

/** `surfaceAt` for any curve: the course's own (userData) when present, else a flat one built on demand. */
export function surfaceAtOf(curve: THREE.Curve<THREE.Vector3>): SurfaceAt {
  const f = (curve as { userData?: { surfaceAt?: unknown } }).userData?.surfaceAt;
  return typeof f === "function" ? (f as SurfaceAt) : plainApi(curve).surfaceAt;
}

/** `frameAt` for any curve: the course's own (userData) when present, else a flat one built on demand. */
export function frameAtOf(curve: THREE.Curve<THREE.Vector3>): FrameAt {
  const f = (curve as { userData?: { frameAt?: unknown } }).userData?.frameAt;
  return typeof f === "function" ? (f as FrameAt) : plainApi(curve).frameAt;
}

/**
 * Closed course for a theme. The returned curve is what spike3d names `trackCurve`.
 * `userData.pickupHints` (4 lap fractions) + `userData.roadHalfWidth` feed spikePickups.
 */
export function courseFor(id: CourseId): THREE.CatmullRomCurve3 {
  const b = built(id);
  const trackCurve = new THREE.CatmullRomCurve3(
    b.pts.map((p) => p.clone()),
    true,
    "catmullrom",
    0.5,
  );
  // ~190 control points on a 750 m lap: the default 200 arc-length divisions are
  // too coarse for getPointAt/getTangentAt (uneven ship speed). ≈0.4 m divisions.
  trackCurve.arcLengthDivisions = Math.max(200, Math.round(b.meta.length / 0.125));
  // R3 T1 surface API; T2/T3 values: y from the grade profile, bank from the BANK_DEG LUT.
  const bankAt = (t: number) => lutAt(b.bank, t);
  const hwAt = (t: number) => lutAt(b.hw, t);
  const surf = makeSurfaceApi(trackCurve, bankAt, hwAt);
  // Curve is not an Object3D — userData is not on the prototype.
  (trackCurve as THREE.CatmullRomCurve3 & { userData: CourseUserData }).userData = {
    pickupHints: b.meta.pickupHints.slice(),
    roadHalfWidth: b.meta.roadHalfWidth,
    halfWidthAt: hwAt,
    startZone: startZoneForLength(b.meta.length),
    course: b.meta,
    surfaceAt: surf.surfaceAt,
    frameAt: surf.frameAt,
    bankAt,
    surfaceVersion: 3,
    kickers: b.meta.kickers.map((k) => ({ ...k })),
    checkpoints: b.meta.checkpoints.slice(),
  };
  return trackCurve;
}

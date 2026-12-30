/**
 * Rocket Ships R2 + R3 (round 3 prep): pure ship-contact and rival-pose maths.
 *
 * No THREE objects, no allocation-heavy state, no imports from spike3d / spikeRivals —
 * Drive Feel wires these into `simStep` / `spikeRivals.update()` / `place()` once D1 lands
 * (see docs/rocket-ships-r2r3-prep.md).
 *
 * World conventions (= Drive Feel D1 `fd` in spike3d.ts):
 *   - heading ψ (`yaw` here): nose = (sin ψ, 0, cos ψ); a right turn DEcreases ψ.
 *   - ship right (road-right when aligned) = (−cos ψ, 0, sin ψ).
 *   - Ship model space (spikeShips SHIP_BOUNDS): −Z = nose, +Z = aft, +X = ship right.
 *     So a model-space box centre `centerZ` sits at world `pos − forward · centerZ`. That is
 *     the same for the player and for rivals: the rivalMount yaw π only undoes the rival
 *     group's lookAt(+Z = travel); once you describe a rival by its world heading ψ the
 *     model frame maps exactly like the player's.
 *
 * FAIRNESS (sim contact): every racer uses ONE shared contact box (CONTACT_HALF_LAT ×
 * CONTACT_HALF_LONG, centred on the ship origin) and equal mass, so the push is symmetric and
 * nobody gains from hull shape. The real per-ship wing/body boxes (SHIP_FOOTPRINT) are only
 * used by `separateRivals` / `visualOverlap` to keep wings from visibly interpenetrating.
 */
import { getShipBounds, getShipFootprint, SHIP_BOUNDS, type ShipContactBox, type ShipId } from "./spikeShips";

// ---------------------------------------------------------------------------
// shared constants

const allIds = Object.keys(SHIP_BOUNDS) as ShipId[];

/** Shared sim contact half-width = widest hull (player wingtip, 1.168 m). */
/** [opt A] 2026-10-14: GLB rockets are ≤ 1.02 m wide / ≤ 2.06 m long → shared box 1.10 × 2.16 m, centred, all ids (was the procedural max 1.168). */
export const CONTACT_HALF_LAT: number = 0.55; // was Math.max(...allIds.map((id) => getShipBounds(id).halfWidth)) = 1.168
/** Shared sim contact half-length = longest halfLength across ships (moth, 1.179 m). */
export const CONTACT_HALF_LONG: number = 1.08; // [opt A] was max halfLength = 1.179
/** [drive-feel wide-contact] 2026-10-21 (Unity): CZ + coinbase (Armstrong) GLBs are wider than the shared box → their
 *  contact half-width = measured GLB half-width (GLB_SHIP_SPECS bounds, rival visual scale 1): cz ±0.709, coinbase −0.728/+0.720.
 *  All other ids keep CONTACT_HALF_LAT 0.55. Length stays CONTACT_HALF_LONG for everyone. */
export const CONTACT_HALF_LAT_BY_ID: Readonly<Partial<Record<string, number>>> = { cz: 0.71, coinbase: 0.73 }; // [drive-feel wide-contact]
/** [drive-feel wide-contact] per-ship contact half-width (m). */
export function contactHalfLat(id: string | undefined): number { return (id && CONTACT_HALF_LAT_BY_ID[id]) || CONTACT_HALF_LAT; } // [drive-feel wide-contact]
/** Thin boxes are padded lengthwise to at least this full length (anti-tunnelling). */
export const CONTACT_MIN_LONG_M = 0.35;
/** Target post-contact separating speed (m/s) for a pure side-swipe, per ship. */
export const CONTACT_SHOVE_V = 3.6;
/** Restitution along the normal (0 = plastic, 1 = elastic). */
export const CONTACT_RESTITUTION = 0.2;
/**
 * How a bump feels. A side hit throws both ships apart, and harder the faster one swerved in. The one who was hit
 * moves more than the one who did the hitting. A hit from behind punches the front ship forward and only takes a
 * little off the ship behind. Heavy racers (slow to pull away) hold their line, light ones fly.
 */
export const BUMP = { SIDE_BASE: 3.0, SIDE_GAIN: 0.75, SIDE_MAX: 9.5, REAR_BOUNCE: 0.45, ATTACKER: 0.72, REAR_LOSS: 0.55 } as const;
const BUMP_MASS: Readonly<Partial<Record<string, number>>> = { saylor: 1.32, elon: 1.16, kraken: 1.12, robinhood: 1.08, dogelon: 1, cryptocom: 1, vitalik: 0.94, coinbase: 0.88, cz: 0.82 };
export const bumpMass = (id: string | undefined): number => (id && BUMP_MASS[id]) || 1;
/** Lateral decay (1/s) the shove speed is designed against (= spikeRivals KICK_DECAY 6.5). */
export const CONTACT_SHOVE_DECAY = 6.5;
/**
 * Player only (D1 grip 9/s kills the shove in ~0.1 s): on a contact set
 * `fd.knockT = max(fd.knockT, CONTACT_PLAYER_KNOCK_S)` so WALL_KNOCK_GRIP holds the shove briefly.
 * Harness: player side-swipe move 0.499 m with grip alone → 0.781 m with this.
 */
export const CONTACT_PLAYER_KNOCK_S = 0.08;
/** Suggested spikeRivals SEP_LAT_M: centre-to-centre lateral floor = shared width + 0.1 m. */
export const CONTACT_SEP_LAT_M: number = 2 * CONTACT_HALF_LAT + 0.1;
/** Visual wing overlap allowed by separateRivals (m). */
export const VISUAL_OVERLAP_MAX_M = 0.1;

// ---------------------------------------------------------------------------
// types

export interface ShipState {
  id: ShipId;
  /** World X / Z of the ship origin (hull centre). */
  x: number;
  z: number;
  /** Heading ψ (rad): nose = (sin ψ, cos ψ). */
  yaw: number;
  /** World planar velocity (m/s). */
  vx: number;
  vz: number;
  /** Heavier or lighter parts, times the racer's own weight. */
  mass?: number;
  /** Optional hull-centre height (used only for the event position). */
  y?: number;
}

export interface Vec2 {
  x: number;
  z: number;
}

/** Spark event for Exhaust FX: world contact point, unit normal A→B, impulse (Δv per ship, m/s). */
export interface ContactEvent {
  pos: { x: number; y: number; z: number };
  normal: Vec2;
  impulse: number;
}

export interface ShipContact {
  /** Unit normal from A to B (world XZ). */
  normalX: number;
  normalZ: number;
  /** Penetration depth along the normal (m). */
  depth: number;
  /** Positional corrections (world XZ, m) — 50/50, together they remove the overlap. */
  pushA: Vec2;
  pushB: Vec2;
  /** Velocity changes (world XZ, m/s) — equal mass, symmetric; zero when already separating fast enough. */
  dvA: Vec2;
  dvB: Vec2;
  /** "wing" = contact point is outboard of either ship's fuselage; else "body". */
  kind: "wing" | "body";
  event: ContactEvent;
}

/** An oriented box in world XZ. */
interface Obb {
  cx: number;
  cz: number;
  /** forward unit (nose) and right unit */
  fx: number;
  fz: number;
  rx: number;
  rz: number;
  hl: number; // half extent along forward
  hw: number; // half extent along right
}

// ---------------------------------------------------------------------------
// box helpers

const fwd = (yaw: number): Vec2 => ({ x: Math.sin(yaw), z: Math.cos(yaw) });

/** Model-space box (halfLat, halfLong, centerZ) → world OBB for a ship, padded to min length. */
function toObb(s: { x: number; z: number; yaw: number }, b: ShipContactBox, minLong = CONTACT_MIN_LONG_M): Obb {
  const f = fwd(s.yaw);
  const hl = Math.max(b.halfLong, minLong / 2);
  return {
    cx: s.x - f.x * b.centerZ,
    cz: s.z - f.z * b.centerZ,
    fx: f.x,
    fz: f.z,
    rx: -f.z,
    rz: f.x,
    hl,
    hw: b.halfLat,
  };
}

/** Half projection of a box on unit axis (ax, az). */
const radius = (o: Obb, ax: number, az: number) => o.hl * Math.abs(o.fx * ax + o.fz * az) + o.hw * Math.abs(o.rx * ax + o.rz * az);

/**
 * Separating-axis test. Returns null when separated, else the minimum-overlap axis
 * (oriented A→B) and depth.
 */
function satObb(a: Obb, b: Obb): { nx: number; nz: number; depth: number } | null {
  const dx = b.cx - a.cx;
  const dz = b.cz - a.cz;
  let best = Infinity;
  let bx = 0;
  let bz = 0;
  const axes: [number, number][] = [
    [a.fx, a.fz],
    [a.rx, a.rz],
    [b.fx, b.fz],
    [b.rx, b.rz],
  ];
  for (const [ax, az] of axes) {
    const d = dx * ax + dz * az;
    const o = radius(a, ax, az) + radius(b, ax, az) - Math.abs(d);
    if (o <= 0) return null;
    if (o < best - 1e-9) {
      best = o;
      const s = d >= 0 ? 1 : -1;
      bx = ax * s;
      bz = az * s;
    }
  }
  return { nx: bx, nz: bz, depth: best };
}

/** Midpoint of the overlap region (projected on normal + tangent) — good enough for sparks. */
function contactPoint(a: Obb, b: Obb, nx: number, nz: number): Vec2 {
  const tx = -nz;
  const tz = nx;
  const pa = a.cx * nx + a.cz * nz;
  const pb = b.cx * nx + b.cz * nz;
  const sN = ((pa + radius(a, nx, nz)) + (pb - radius(b, nx, nz))) / 2;
  const ta = a.cx * tx + a.cz * tz;
  const tb = b.cx * tx + b.cz * tz;
  const ra = radius(a, tx, tz);
  const rb = radius(b, tx, tz);
  const lo = Math.max(ta - ra, tb - rb);
  const hi = Math.min(ta + ra, tb + rb);
  const sT = lo <= hi ? (lo + hi) / 2 : (ta + tb) / 2;
  return { x: nx * sN + tx * sT, z: nz * sN + tz * sT };
}

/** Shared sim box for any racer (fairness: identical for every ship). */
export function sharedContactBox(): ShipContactBox {
  return { halfLat: CONTACT_HALF_LAT, halfLong: CONTACT_HALF_LONG, centerZ: 0 };
}

export interface ContactOptions {
  /** Override the shared box (harness A/B only; the game uses the default). */
  halfLat?: number;
  halfLong?: number;
  shoveV?: number;
  restitution?: number;
}

/**
 * R2: sim contact between two racers (OBB/SAT on the shared box). Returns null if apart.
 * Apply: A.pos += pushA, B.pos += pushB, A.vel += dvA, B.vel += dvB (or turn dv into
 * the rival's lateral kickVel — see the prep doc). Idempotent per frame: once the pair is
 * separating at ≥ the target speed, dv is zero, so it can run every frame without a cooldown.
 */
export function shipContact(a: ShipState, b: ShipState, opt: ContactOptions = {}): ShipContact | null {
  const halfLong = opt.halfLong ?? CONTACT_HALF_LONG;
  const A = toObb(a, { halfLat: opt.halfLat ?? contactHalfLat(a.id), halfLong, centerZ: 0 }); // [drive-feel wide-contact] per-ship width
  const B = toObb(b, { halfLat: opt.halfLat ?? contactHalfLat(b.id), halfLong, centerZ: 0 }); // [drive-feel wide-contact]
  const hit = satObb(A, B);
  if (!hit) return null;
  const { nx, nz, depth } = hit;
  const h = depth / 2;
  // velocity: equal mass → each ship gets half the relative-velocity change
  const vn = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz; // > 0 = separating
  // "side-ness" of the hit: how lateral the normal is in the average heading frame
  const latA = Math.abs(nx * A.rx + nz * A.rz);
  const latB = Math.abs(nx * B.rx + nz * B.rz);
  const side = Math.max(latA, latB);
  const closing = Math.max(0, -vn);
  // The speed they part at: a shove from the side, a punch from behind, a blend at an angle.
  const s2 = side * side;
  const shove = opt.shoveV !== undefined ? 2 * opt.shoveV : Math.min(BUMP.SIDE_MAX, 2 * BUMP.SIDE_BASE + closing * BUMP.SIDE_GAIN);
  const target = Math.max(shove * s2, (opt.restitution ?? BUMP.REAR_BOUNCE) * closing * (1 - s2));
  const J = Math.max(0, target - vn); // total change along n, shared out below
  // Lighter moves more, and so does the one who was hit.
  const mA = bumpMass(a.id) * (a.mass ?? 1), mB = bumpMass(b.id) * (b.mass ?? 1);
  const inA = a.vx * nx + a.vz * nz - Math.max(0, b.vx * nx + b.vz * nz), inB = -(b.vx * nx + b.vz * nz) - Math.max(0, -(a.vx * nx + a.vz * nz));
  let wA = mB / (mA + mB), wB = 1 - wA;
  if (s2 > 0.5) { if (inA > inB + 0.5) wA *= BUMP.ATTACKER; else if (inB > inA + 0.5) wB *= BUMP.ATTACKER; }
  else {
    // Nose to tail: the ship behind loses less than the one in front gains.
    const aBehind = nx * A.fx + nz * A.fz > 0;
    if (aBehind) wA *= BUMP.REAR_LOSS; else wB *= BUMP.REAR_LOSS;
  }
  const jA = J * wA, jB = J * wB, j = J / 2;
  const p = contactPoint(A, B, nx, nz);
  // wing vs body: outboard of either real fuselage at the contact point
  const outboard = (s: ShipState, o: Obb) => Math.abs((p.x - s.x) * o.rx + (p.z - s.z) * o.rz) > getShipFootprint(s.id).body.halfLat;
  const kind: "wing" | "body" = outboard(a, A) || outboard(b, B) ? "wing" : "body";
  const y = a.y !== undefined && b.y !== undefined ? (a.y + b.y) / 2 : (a.y ?? b.y ?? 0);
  return {
    normalX: nx,
    normalZ: nz,
    depth,
    pushA: { x: -nx * h, z: -nz * h },
    pushB: { x: nx * h, z: nz * h },
    dvA: { x: -nx * jA, z: -nz * jA },
    dvB: { x: nx * jB, z: nz * jB },
    kind,
    event: { pos: { x: p.x, y, z: p.z }, normal: { x: nx, z: nz }, impulse: j },
  };
}

// ---------------------------------------------------------------------------
// visual (real per-ship boxes)

/**
 * Worst visual penetration (m) between two ships' REAL footprints (wing↔wing, wing↔body,
 * body↔body; no length padding). 0 when no visible overlap.
 */
export function visualOverlap(a: ShipState, b: ShipState): { depth: number; nx: number; nz: number } {
  const fa = getShipFootprint(a.id);
  const fb = getShipFootprint(b.id);
  let best = { depth: 0, nx: 0, nz: 0 };
  for (const ba of [fa.wing, fa.body]) {
    for (const bb of [fb.wing, fb.body]) {
      const h = satObb(toObb(a, ba, 0), toObb(b, bb, 0));
      if (h && h.depth > best.depth) best = { depth: h.depth, nx: h.nx, nz: h.nz };
    }
  }
  return best;
}

/**
 * R2: push rivals apart until no pair's real wings/bodies overlap more than `maxOverlap`.
 * Mutates x/z in place (50/50 split, lateral to each pair's normal). Returns the worst
 * remaining overlap. Cheap: n ≤ 8 → ≤ 28 pairs × `iters`.
 */
export function separateRivals<T extends ShipState>(list: T[], maxOverlap = VISUAL_OVERLAP_MAX_M, iters = 8): number {
  const goal = maxOverlap * 0.5; // leave margin under the limit
  let worst = 0;
  for (let it = 0; it < iters; it++) {
    worst = 0;
    for (let i = 0; i < list.length; i++) {
      for (let k = i + 1; k < list.length; k++) {
        const a = list[i]!;
        const b = list[k]!;
        const o = visualOverlap(a, b);
        if (o.depth > worst) worst = o.depth;
        if (o.depth <= goal) continue;
        const h = (o.depth - goal) / 2 + 1e-4;
        a.x -= o.nx * h;
        a.z -= o.nz * h;
        b.x += o.nx * h;
        b.z += o.nz * h;
      }
    }
    if (worst <= goal) break;
  }
  // final measure
  worst = 0;
  for (let i = 0; i < list.length; i++) for (let k = i + 1; k < list.length; k++) worst = Math.max(worst, visualOverlap(list[i]!, list[k]!).depth);
  return worst;
}

// ---------------------------------------------------------------------------
// R3: rival pose

/** Structural match for spikeCourses `SurfaceSample` ({ y, normal: Vector3, bankRad }). */
export interface SurfaceLike {
  y: number;
  normal: { x: number; y: number; z: number };
  bankRad?: number;
}

export interface RivalPoseInput {
  /** Forward speed along the road (m/s). */
  speed: number;
  /** Lateral velocity (m/s, + = toward road-right, same sign as `lateral`). */
  latVel: number;
  /** Extra nose yaw while drifting (rad, + = nose toward road-right). */
  driftYaw?: number;
  /** T1 surfaceAt(t, lateral) sample at the rival. */
  surface: SurfaceLike;
  /** World heading of the road tangent at the rival (atan2(tangent.x, tangent.z)). */
  roadHeading: number;
  /** Hover lift above the surface (spikeRivals uses 0.55 on the group). */
  lift?: number;
  /** Previous smoothed pose (store per rival) + frame dt for smoothing. Omit to snap. */
  prev?: { yaw: number; roll: number; pitch: number } | null;
  dt?: number;
}

export interface RivalPose {
  /** Nose yaw relative to the road tangent (rad, + = nose toward road-right). */
  yaw: number;
  /** World nose heading ψ (rad, D1 convention) = roadHeading − yaw. */
  heading: number;
  /** Group height (surface.y + lift). */
  y: number;
  /** Roll (rad, + = right wing up), absolute vs level, from the surface normal at the ship's heading. */
  roll: number;
  /** Pitch (rad, + = nose up), absolute vs level. */
  pitch: number;
}

/** 1/s smoothing for roll/pitch (≈ 90 % in 0.25 s). Yaw uses YAW_RATE. */
export const POSE_ROLL_RATE = 9;
export const POSE_YAW_RATE = 12;
/** Below this speed the nose holds the road tangent (no atan2 blow-up at rest). */
export const POSE_MIN_SPEED = 1;

const wrapPi = (a: number) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;

/**
 * R3: rival nose + surface pose. Pure; keep `prev` per rival for smoothing.
 * Integration (rivalVisual under rivalMount yaw π, group yawed to the road tangent, level):
 *   vis.rotation.order = "YXZ"; vis.rotation.set(pose.pitch, −pose.yaw, pose.roll)
 * (verified in the harness against the real mount chain).
 */
export function rivalPose(inp: RivalPoseInput): RivalPose {
  const sp = Math.max(Math.abs(inp.speed), 1e-6);
  const fade = Math.min(1, Math.abs(inp.speed) / POSE_MIN_SPEED);
  const yawT = Math.atan2(inp.latVel, sp) * fade + (inp.driftYaw ?? 0);
  const heading = inp.roadHeading - yawT;
  // slope of the surface plane along the nose and along ship-right (level frame)
  const n = inp.surface.normal;
  const ny = Math.max(1e-3, n.y);
  const fx = Math.sin(heading);
  const fz = Math.cos(heading);
  const rx = -fz;
  const rz = fx;
  const pitchT = Math.atan(-(n.x * fx + n.z * fz) / ny);
  const rollT = Math.atan(-(n.x * rx + n.z * rz) / ny);
  let yaw = yawT;
  let roll = rollT;
  let pitch = pitchT;
  const p = inp.prev;
  if (p && inp.dt !== undefined) {
    const kY = 1 - Math.exp(-POSE_YAW_RATE * inp.dt);
    const kR = 1 - Math.exp(-POSE_ROLL_RATE * inp.dt);
    yaw = p.yaw + wrapPi(yawT - p.yaw) * kY;
    roll = p.roll + (rollT - p.roll) * kR;
    pitch = p.pitch + (pitchT - p.pitch) * kR;
  }
  return { yaw, heading: inp.roadHeading - yaw, y: inp.surface.y + (inp.lift ?? 0.55), roll, pitch };
}

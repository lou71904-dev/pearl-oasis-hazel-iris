/**
 * Exhaust FX — round 3 (prep). Self-contained, visual-only. Never writes drive state, no audio
 * (sfxBoost / sfxMiniTurbo stay empty; this module adds no sound at all).
 *
 *  E1  Surface leveller: hull / hardpoint / shield orientation from the track surface normal
 *      (Track Mesh T1 `surfaceAt(t, lateral) → { y, normal, bankRad }`) + drive heading ψ + optional
 *      visual roll. Replaces the world-up internals of spike3d `levelShipVisuals`.
 *  E2  Ground drift sparks: under the hull, tail side, outside of the drift. Gray < BLUE, then
 *      blue / orange / pink switching exactly at the drift-charge constants, with a burst per crossing.
 *  E3  Wall-scrape sparks on Drive Feel D3's `wallHit { angle, pos }` event, scaled by impact angle,
 *      spawned at the wingtip on the contact side.
 *
 * Conventions (same as spike3d / Rocket Ships): ship model −Z = nose, +Z = aft, +X = ship right,
 * fire leaves along +Z. Heading ψ is the world yaw of the NOSE with forward = (sin ψ, 0, cos ψ),
 * i.e. the same angle spike3d writes as `shipGroup.rotation.y = atan2(fx, fz)`.
 * World "right" of a nose direction f with up n is f × n (spike3d: `right.crossVectors(tangent, up)`),
 * lateral > 0 = right, steer > 0 = right, so driftDir = +1 is a right-hand drift (outside = left).
 *
 * Cost: E2 + E3 share ONE world-space spark pool = 2 draw calls (Points heads + LineSegments
 * streaks) while any spark is alive, 0 when idle. No instancing / merging needed (budget ≤ 80).
 */
import * as THREE from "three";
import { DRIFT_CHARGE_PINK, type WallHitEvent as D3WallHitEvent } from "./spikeFeelExtras";
import {
  courseFor,
  frameAtOf,
  newSurfaceSample,
  newTrackFrame,
  surfaceAtOf,
  type CourseId,
  type SurfaceAt,
  type SurfaceSample as T1SurfaceSample,
} from "./spikeCourses";
import type { ContactEvent as R2ContactEvent } from "./spikeShipContact";
import {
  PLAYER_SHIP_ID,
  getShipBounds,
  getShipFootprint,
  type ShipBounds,
  type ShipFootprint,
  type ShipId,
} from "./spikeShips";

type Vec3Like = { x: number; y: number; z: number };

// ---------------------------------------------------------------------------------------------
// T1 surface API (Track Mesh, landed in spikeCourses.ts):
//   surfaceAtOf(curve) → SurfaceAt = (t, lateral, out?) → { y, normal: Vector3, bankRad }
//   (course's userData.surfaceAt when present, else a flat one built on demand — never null).
// ---------------------------------------------------------------------------------------------
export type SurfaceSample = T1SurfaceSample;
export type SurfaceAtFn = SurfaceAt;

/** T1 `surfaceAt` for this curve (thin wrapper over spikeCourses.surfaceAtOf). */
export function getSurfaceAt(curve: THREE.Curve<THREE.Vector3>): SurfaceAtFn {
  return surfaceAtOf(curve);
}

// ---------------------------------------------------------------------------------------------
// Ship dims (Rocket Ships R1 SHIP_BOUNDS / SHIP_FOOTPRINT; fallbacks only if the lookup fails).
// ---------------------------------------------------------------------------------------------
export type ShipDims = {
  /** wingtip |x| (m). */
  halfWidth: number;
  /** aft-most Z (nozzle lips), +Z = aft. */
  tailZ: number;
  /** Z of the wing band centre (where a side wall contact happens). */
  wingCenterZ: number;
  /** hull centre height above the drive point / ground contact (spike3d HULL_Y = 0.55). */
  hullY: number;
};
export const SHIP_DIMS_FALLBACK: ShipDims = { halfWidth: 1.15, tailZ: 1.0, wingCenterZ: 0.6, hullY: 0.55 };

/** Ship-local dims from R1 (player model frame; −Z nose). Rivals under `rivalMount` (yaw π) negate Z — not needed here. */
export function shipDims(id: ShipId = PLAYER_SHIP_ID, hullY = SHIP_DIMS_FALLBACK.hullY): ShipDims {
  let b: ShipBounds | undefined;
  let f: ShipFootprint | undefined;
  try {
    b = getShipBounds(id);
    f = getShipFootprint(id);
  } catch {
    /* fall through */
  }
  if (!b) return { ...SHIP_DIMS_FALLBACK, hullY };
  return {
    halfWidth: b.halfWidth,
    tailZ: b.tailZ,
    wingCenterZ: f?.wing.centerZ ?? SHIP_DIMS_FALLBACK.wingCenterZ,
    hullY,
  };
}

// ---------------------------------------------------------------------------------------------
// E1 — surface leveller
// ---------------------------------------------------------------------------------------------
const _up = new THREE.Vector3();
const _nose = new THREE.Vector3();
const _aft = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _qRoll = new THREE.Quaternion();
const _zAxis = new THREE.Vector3(0, 0, 1);

/** World forward of heading ψ: (sin ψ, 0, cos ψ). */
export function headingForward(psi: number, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(Math.sin(psi), 0, Math.cos(psi));
}

/**
 * World quaternion for a −Z-nose / +Z-aft ship model sitting on a surface.
 * - up    = surface normal (world up when omitted / degenerate)
 * - nose  = the in-surface direction whose horizontal part is exactly ψ (yaw exact, pitch = grade along the nose)
 * - roll  = optional VISUAL roll (rad) about the nose, same sign as spike3d's tick bank
 *           (`shipGroup.rotation.z`; today's leveller applies it as −roll about local +Z).
 * The bank of the road itself comes from the normal, so pass only the extra lean (e.g. k·yawRate·speed).
 */
export function surfaceShipQuaternion(
  normal: Vec3Like | null | undefined,
  psi: number,
  rollRad = 0,
  out = new THREE.Quaternion(),
): THREE.Quaternion {
  if (normal) _up.set(normal.x, normal.y, normal.z);
  else _up.set(0, 1, 0);
  if (_up.lengthSq() < 1e-10) _up.set(0, 1, 0);
  _up.normalize();
  if (_up.y < 0) _up.negate(); // a surface normal for a drivable road always points up-ish
  // Nose = the surface-plane direction whose horizontal part is exactly heading ψ (keeps yaw exact;
  // pitch = the surface grade along the nose). = (horizontal right of ψ) × normal.
  headingForward(psi, _aft); // temp: flat forward
  _x.set(_aft.z, 0, -_aft.x); // flat forward × world up = (−fz·… ) → horizontal perpendicular
  _nose.crossVectors(_x, _up);
  if (_nose.dot(_aft) < 0) _nose.negate();
  if (_nose.lengthSq() < 1e-10) {
    // heading parallel to normal (wall-ride) — keep the yaw, ignore the surface
    headingForward(psi, _nose);
    _up.set(0, 1, 0);
  }
  _nose.normalize();
  _aft.copy(_nose).negate(); // local +Z
  _x.crossVectors(_up, _aft).normalize(); // local +X = ship right
  _y.crossVectors(_aft, _x).normalize(); // local +Y (= _up re-orthogonalised)
  _m.makeBasis(_x, _y, _aft);
  out.setFromRotationMatrix(_m);
  if (rollRad) out.multiply(_qRoll.setFromAxisAngle(_zAxis, -rollRad));
  return out;
}

export type LevelRig = {
  /** shipGroup (whatever transform tick/D1 gave it — we correct its children). */
  group: THREE.Object3D;
  hull: THREE.Object3D;
  hardpoints: THREE.Object3D;
  /** shield bubble + shards (positioned at hullY + 0.05, shards also rotated, as today). */
  shield?: THREE.Object3D | null;
  shieldShards?: THREE.Object3D | null;
  hullY: number;
};
export type LevelInput = {
  /** surfaceAt(t, lateral).normal; omit for world up (flat / pre-T1). */
  normal?: Vec3Like | null;
  /** drive heading ψ (rad, forward = (sin ψ, 0, cos ψ)). */
  heading: number;
  /** visual roll (rad), same sign as spike3d's bank. */
  roll?: number;
};

const _qWorld = new THREE.Quaternion();
const _qParentInv = new THREE.Quaternion();
const _off = new THREE.Vector3();
const _gScale = new THREE.Vector3();

/**
 * Drop-in for spike3d `levelShipVisuals` internals: sets hull / hardpoint (and shield) LOCAL
 * transforms so their WORLD frame = surfaceShipQuaternion(normal, ψ, roll), offset along the
 * surface normal by hullY. Plumes are children of the hardpoints → fire along hull +Z (aft face).
 * Returns the world quaternion it applied.
 */
export function applySurfaceLevel(rig: LevelRig, inp: LevelInput, outWorld = new THREE.Quaternion()): THREE.Quaternion {
  surfaceShipQuaternion(inp.normal, inp.heading, inp.roll ?? 0, outWorld);
  _qWorld.copy(outWorld);
  rig.group.updateWorldMatrix(true, false);
  rig.group.matrixWorld.decompose(_off, _qParentInv, _gScale);
  _qParentInv.invert();
  const place = (o: THREE.Object3D, y: number) => {
    _off.set(0, y, 0).applyQuaternion(_qWorld).applyQuaternion(_qParentInv);
    o.position.copy(_off);
  };
  rig.hull.quaternion.copy(_qParentInv).multiply(_qWorld);
  rig.hardpoints.quaternion.copy(rig.hull.quaternion);
  place(rig.hull, rig.hullY);
  place(rig.hardpoints, rig.hullY);
  if (rig.shield) place(rig.shield, rig.hullY + 0.05);
  if (rig.shieldShards) {
    place(rig.shieldShards, rig.hullY + 0.05);
    rig.shieldShards.quaternion.copy(rig.hull.quaternion);
  }
  return outWorld;
}

/**
 * Stateful E1 leveller for airtime (kickers / Drive Feel G7). Grounded and settled → exactly
 * applySurfaceLevel (E1 ±2° check unaffected). Airborne → the up vector eases from wherever it was
 * toward world up (hull follows the drive heading, level) instead of snapping to the surface below.
 * Landing → eases back onto the surface normal fast, then locks exact again.
 */
export const LEVELLER_AIR_KNOBS = {
  AIR_RATE: 3.0, // 1/s: up → world up while airborne
  LAND_RATE: 14, // 1/s: up → surface normal after touchdown
  LOCK_DEG: 0.5, // within this, snap exact (grounded)
} as const;
export function createSurfaceLeveller() {
  const upS = new THREE.Vector3(0, 1, 0);
  const target = new THREE.Vector3();
  let blending = false;
  let primed = false;
  return {
    apply(rig: LevelRig, inp: LevelInput & { airborne?: boolean; dt: number }, outWorld = new THREE.Quaternion()) {
      const n = inp.normal;
      if (inp.airborne) target.set(0, 1, 0);
      else if (n) target.set(n.x, n.y, n.z).normalize();
      else target.set(0, 1, 0);
      if (!primed) {
        upS.copy(target);
        primed = true;
      }
      if (inp.airborne) {
        blending = true;
        upS.lerp(target, 1 - Math.exp(-LEVELLER_AIR_KNOBS.AIR_RATE * inp.dt)).normalize();
      } else if (blending) {
        upS.lerp(target, 1 - Math.exp(-LEVELLER_AIR_KNOBS.LAND_RATE * inp.dt)).normalize();
        if (upS.angleTo(target) * (180 / Math.PI) < LEVELLER_AIR_KNOBS.LOCK_DEG) blending = false;
      }
      if (!blending) upS.copy(target);
      return applySurfaceLevel(rig, { normal: upS, heading: inp.heading, roll: inp.roll }, outWorld);
    },
    /** true while easing (airborne or just landed) — E1 checks should skip these frames. */
    blending: () => blending,
  };
}

/** Readouts matching spike3d shipPose(): hullPitchDeg (nose up +), hullRollDeg (about the nose), hullUpY. */
export function hullPoseReadout(hullWorldQ: THREE.Quaternion) {
  const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(hullWorldQ);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(hullWorldQ);
  const flatUp = new THREE.Vector3(0, 1, 0).addScaledVector(nose, -nose.y).normalize();
  const rollRad = Math.atan2(new THREE.Vector3().crossVectors(flatUp, up).dot(nose), flatUp.dot(up));
  const deg = 180 / Math.PI;
  return {
    hullPitchDeg: Math.asin(THREE.MathUtils.clamp(nose.y, -1, 1)) * deg,
    hullRollDeg: rollRad * deg,
    hullUpY: up.y,
    nose,
    up,
  };
}

/**
 * D1 writes `shipGroup.userData.bank = surfRoll + lean` (surface roll already inside). The leveller takes
 * the road tilt from the normal, so only the lean must be passed as `roll`: lean = bank − surfRoll, with
 * surfRoll computed exactly as D1 does (spike3d R3 D1 pose: −asin(n.x·cos ψ − n.z·sin ψ)).
 */
export function leanFromBank(bank: number, normal: Vec3Like | null | undefined, heading: number): number {
  if (!normal) return bank;
  const sr = -Math.asin(THREE.MathUtils.clamp(normal.x * Math.cos(heading) - normal.z * Math.sin(heading), -1, 1));
  return bank - sr;
}

// ---------------------------------------------------------------------------------------------
// Ship↔ship contact events (Rocket Ships R2, spikeShipContact.ts `ShipContact.event`).
// shipContact() only RETURNS the event, so this is the sink: Rocket Ships calls
// `emitShipContact(c.event)` from spikeRivals.ts on the first frame of a contact; spike3d subscribes.
// ---------------------------------------------------------------------------------------------
/** Same shape as spikeShipContact.ContactEvent (structural, so no import cycle). */
export type ShipContactEvent = { pos: Vec3Like; normal: { x: number; z: number }; impulse: number };
/** Compile-time check: Rocket Ships' ContactEvent is assignable to ours. */
export const acceptsShipContact = (e: R2ContactEvent): ShipContactEvent => e;
type ShipContactListener = (e: ShipContactEvent) => void;
const shipContactListeners = new Set<ShipContactListener>();
export function onShipContact(cb: ShipContactListener): () => void {
  shipContactListeners.add(cb);
  return () => {
    shipContactListeners.delete(cb);
  };
}
export function emitShipContact(e: ShipContactEvent): void {
  for (const cb of Array.from(shipContactListeners)) {
    try {
      cb(e);
    } catch (err) {
      console.warn("[spike] onShipContact listener failed", err);
    }
  }
}
/**
 * Contact-spark tuning (PROVISIONAL — retune after Rocket Ships' R2 wiring merges).
 * `impulse` = Δv per ship along the normal (m/s). Reference: a real side-swipe at 25 m/s ≈ 5.1
 * (Rocket Ships tests); a pure side contact from rest targets ≈ CONTACT_SHOVE_V 3.6; rear taps ≈ 0.6 × closing speed.
 * Rocket Ships' AVOID_LONG_M 7 / BLOCK_LAT 0.68 tune gives ~3.7 light contacts per ship per lap → keep those quiet.
 */
export const CONTACT_SPARK_IMPULSE_MIN = 1.0; // below: no sparks at all (light nudges)
export const CONTACT_SPARK_IMPULSE_FULL = 5.0; // at/above: full burst (real side-swipe)
export const CONTACT_SPARK_KNOBS = {
  IMPULSE_MIN: CONTACT_SPARK_IMPULSE_MIN,
  IMPULSE_FULL: CONTACT_SPARK_IMPULSE_FULL,
  COUNT_MAX: 44, // full burst
  RAMP_EXP: 2, // count = COUNT_MAX · x² (x = 0..1 between MIN and FULL) → just above MIN = 0–2 tiny sparks
  SPEED: [1.2, 7.5] as const, // spray speed light → full
  LIFE: [0.12, 0.45] as const, // light sparks die fast (read as "tiny")
  MAX_CAM_DIST: 40, // m: contacts farther from the camera spawn nothing
  /** Per-pair cooldown. Events carry no ship ids, so a "pair" = an earlier contact within PAIR_M (the pair moves together). */
  PAIR_COOLDOWN_S: 0.3,
  PAIR_M: 8,
} as const;

// ---------------------------------------------------------------------------------------------
// Course probe: road height under any world (x, z) via the course's own surfaceAt(t, lateral)
/** floor = surfaceAt(t, lateral).y + this (m). Spec: h ≥ −0.02. */
export const SURFACE_FLOOR_LIFT = 0.01;
export type CourseProbe = {
  /** road y under (x, z) from surfaceAt(t, lateral) at that point's own (t, lateral); null if no course. */
  groundAt(x: number, z: number): number | null;
  /** (t, lateral) of (x, z), searched from the last ship t (call setHint each frame). */
  locate(x: number, z: number): { t: number; lateral: number };
  setHint(x: number, z: number): void;
};
export function createCourseProbe(curve: THREE.Curve<THREE.Vector3>): CourseProbe {
  const fAt = frameAtOf(curve);
  const sAt = surfaceAtOf(curve);
  const L = curve.getLength();
  const fr = newTrackFrame();
  const ss = newSurfaceSample();
  const out = { t: 0, lateral: 0 };
  let hint = 0;
  let primed = false;
  const wrap = (t: number) => t - Math.floor(t);
  const refine = (x: number, z: number, t0: number) => {
    let t = t0;
    for (let k = 0; k < 4; k++) {
      fAt(t, fr);
      const th = Math.hypot(fr.tangent.x, fr.tangent.z) || 1;
      const along = ((x - fr.pos.x) * fr.tangent.x + (z - fr.pos.z) * fr.tangent.z) / th;
      t = wrap(t + along / L);
      if (Math.abs(along) < 0.02) break;
    }
    fAt(t, fr);
    const rl = Math.hypot(fr.right.x, fr.right.z) || 1;
    // surfaceAt lateral runs along the banked right; its horizontal part has length rl per metre
    out.t = t;
    out.lateral = ((x - fr.pos.x) * fr.right.x + (z - fr.pos.z) * fr.right.z) / (rl * rl);
    return out;
  };
  const coarse = (x: number, z: number) => {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < 512; i++) {
      fAt(i / 512, fr);
      const d = (fr.pos.x - x) ** 2 + (fr.pos.z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = i / 512;
      }
    }
    return best;
  };
  return {
    setHint(x, z) {
      if (!primed) {
        hint = coarse(x, z);
        primed = true;
      }
      const r = refine(x, z, hint);
      fAt(r.t, fr);
      // lost (respawn / warp): re-scan
      if ((fr.pos.x - x) ** 2 + (fr.pos.z - z) ** 2 > 40 * 40) hint = refine(x, z, coarse(x, z)).t;
      else hint = r.t;
    },
    locate(x, z) {
      return refine(x, z, hint);
    },
    groundAt(x, z) {
      const r = refine(x, z, hint);
      return sAt(r.t, r.lateral, ss).y;
    },
  };
}
/** Course of the running game: explicit, or found in the scene (spikeTrack root.userData.course.id). */
function findCourseId(root: THREE.Object3D | undefined): CourseId | null {
  let id: CourseId | null = null;
  root?.traverse((ob) => {
    if (id) return;
    const c = (ob.userData as { course?: { id?: unknown } } | undefined)?.course;
    if (c && (c.id === "highway" || c.id === "olympus" || c.id === "belt")) id = c.id;
  });
  return id;
}

// ---------------------------------------------------------------------------------------------
// Shared spark pool (world space, 2 draw calls while alive)
// ---------------------------------------------------------------------------------------------
type Rng = () => number;

class SparkPool {
  readonly cap: number;
  readonly pos: Float32Array;
  readonly vel: Float32Array;
  readonly col: Float32Array; // base colour
  readonly life: Float32Array; // remaining s
  readonly life0: Float32Array;
  readonly floor: Float32Array; // ground height per spark (bounce) at the anchor
  readonly floorSlope: Float32Array; // per spark [anchorX, anchorZ, dy/dx, dy/dz]: floor = plane of the road under the spawn
  readonly streak: Float32Array; // streak length factor (s of velocity)
  readonly surf: Uint8Array; // 1 = floor from groundAt(x, z) every frame (road surface under the spark itself)
  /** road height at a world (x, z), or null when unknown. Set by createExhaustR3 once the course is known. */
  groundAt: ((x: number, z: number) => number | null) | null = null;
  n = 0;
  readonly points: THREE.Points;
  readonly lines: THREE.LineSegments;
  private readonly pGeo = new THREE.BufferGeometry();
  private readonly lGeo = new THREE.BufferGeometry();
  private readonly pPos: Float32Array;
  private readonly pCol: Float32Array;
  private readonly lPos: Float32Array;
  private readonly lCol: Float32Array;
  private readonly tex: THREE.Texture | null;

  constructor(parent: THREE.Object3D, cap: number, size: number) {
    this.cap = cap;
    this.pos = new Float32Array(cap * 3);
    this.vel = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 3);
    this.life = new Float32Array(cap);
    this.life0 = new Float32Array(cap);
    this.floor = new Float32Array(cap);
    this.floorSlope = new Float32Array(cap * 4);
    this.streak = new Float32Array(cap);
    this.surf = new Uint8Array(cap);
    this.pPos = new Float32Array(cap * 3);
    this.pCol = new Float32Array(cap * 3);
    this.lPos = new Float32Array(cap * 6);
    this.lCol = new Float32Array(cap * 6);
    this.pGeo.setAttribute("position", new THREE.BufferAttribute(this.pPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.pGeo.setAttribute("color", new THREE.BufferAttribute(this.pCol, 3).setUsage(THREE.DynamicDrawUsage));
    this.lGeo.setAttribute("position", new THREE.BufferAttribute(this.lPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.lGeo.setAttribute("color", new THREE.BufferAttribute(this.lCol, 3).setUsage(THREE.DynamicDrawUsage));
    this.tex = makeSparkTexture();
    // Additive + colour fading to black = per-spark fade with stock materials.
    const pMat = new THREE.PointsMaterial({
      size,
      sizeAttenuation: true,
      vertexColors: true,
      map: this.tex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const lMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(this.pGeo, pMat);
    this.lines = new THREE.LineSegments(this.lGeo, lMat);
    for (const o of [this.points, this.lines]) {
      o.frustumCulled = false;
      o.renderOrder = 7;
      o.visible = false;
      parent.add(o);
    }
    this.points.name = "exhaustR3SparkHeads";
    this.lines.name = "exhaustR3SparkStreaks";
  }

  spawn(p: Vec3Like, v: Vec3Like, c: THREE.Color, life: number, floorY: number, streak: number, floorNormal?: Vec3Like | null, surfaceFloor = false) {
    let i: number;
    if (this.n < this.cap) i = this.n++;
    else {
      // pool full: recycle the oldest-looking (least life left)
      i = 0;
      for (let k = 1; k < this.cap; k++) if (this.life[k]! < this.life[i]!) i = k;
    }
    const i3 = i * 3;
    this.pos[i3] = p.x;
    this.pos[i3 + 1] = p.y;
    this.pos[i3 + 2] = p.z;
    this.vel[i3] = v.x;
    this.vel[i3 + 1] = v.y;
    this.vel[i3 + 2] = v.z;
    this.col[i3] = c.r;
    this.col[i3 + 1] = c.g;
    this.col[i3 + 2] = c.b;
    this.life[i] = life;
    this.life0[i] = life;
    this.floor[i] = floorY;
    const i4 = i * 4;
    const ny = floorNormal ? Math.max(0.2, floorNormal.y) : 1;
    this.floorSlope[i4] = p.x;
    this.floorSlope[i4 + 1] = p.z;
    this.floorSlope[i4 + 2] = floorNormal ? -floorNormal.x / ny : 0;
    this.floorSlope[i4 + 3] = floorNormal ? -floorNormal.z / ny : 0;
    this.streak[i] = streak;
    this.surf[i] = surfaceFloor ? 1 : 0;
  }

  update(dt: number, gravity: number, drag: number, bounce: number) {
    const { pos, vel, life } = this;
    // integrate + compact dead sparks
    let w = 0;
    for (let i = 0; i < this.n; i++) {
      const l = life[i]! - dt;
      if (l <= 0) continue;
      const i3 = i * 3;
      const k = Math.max(0, 1 - drag * dt);
      let vx = vel[i3]! * k;
      let vy = vel[i3 + 1]! * k - gravity * dt;
      let vz = vel[i3 + 2]! * k;
      const px = pos[i3]! + vx * dt;
      let py = pos[i3 + 1]! + vy * dt;
      const pz = pos[i3 + 2]! + vz * dt;
      const j4 = i * 4;
      const fs = this.floorSlope;
      let fl = this.floor[i]! + fs[j4 + 2]! * (px - fs[j4]!) + fs[j4 + 3]! * (pz - fs[j4 + 1]!);
      if (this.surf[i] && this.groundAt) {
        const gy = this.groundAt(px, pz);
        if (gy !== null) fl = gy + SURFACE_FLOOR_LIFT; // road under this spark (bank / grade / curve), h ≥ −0.02 clamp
      }
      if (py < fl) {
        py = fl + (fl - py) * bounce;
        vy = -vy * bounce;
        vx *= 0.7;
        vz *= 0.7;
      }
      const o3 = w * 3;
      pos[o3] = px;
      pos[o3 + 1] = py;
      pos[o3 + 2] = pz;
      vel[o3] = vx;
      vel[o3 + 1] = vy;
      vel[o3 + 2] = vz;
      this.col[o3] = this.col[i3]!;
      this.col[o3 + 1] = this.col[i3 + 1]!;
      this.col[o3 + 2] = this.col[i3 + 2]!;
      life[w] = l;
      this.life0[w] = this.life0[i]!;
      this.floor[w] = this.floor[i]!;
      const o4 = w * 4;
      fs[o4] = fs[j4]!;
      fs[o4 + 1] = fs[j4 + 1]!;
      fs[o4 + 2] = fs[j4 + 2]!;
      fs[o4 + 3] = fs[j4 + 3]!;
      this.streak[w] = this.streak[i]!;
      this.surf[w] = this.surf[i]!;
      w++;
    }
    this.n = w;
    // write GPU buffers
    for (let i = 0; i < w; i++) {
      const i3 = i * 3;
      const i6 = i * 6;
      const a = life[i]! / this.life0[i]!; // 1 → 0
      const fade = a * a * (3 - 2 * a); // smoothstep-ish tail fade
      const r = this.col[i3]! * fade;
      const g = this.col[i3 + 1]! * fade;
      const b = this.col[i3 + 2]! * fade;
      const px = pos[i3]!;
      const py = pos[i3 + 1]!;
      const pz = pos[i3 + 2]!;
      this.pPos[i3] = px;
      this.pPos[i3 + 1] = py;
      this.pPos[i3 + 2] = pz;
      this.pCol[i3] = r;
      this.pCol[i3 + 1] = g;
      this.pCol[i3 + 2] = b;
      const s = this.streak[i]!;
      this.lPos[i6] = px;
      this.lPos[i6 + 1] = py;
      this.lPos[i6 + 2] = pz;
      this.lPos[i6 + 3] = px - vel[i3]! * s;
      this.lPos[i6 + 4] = py - vel[i3 + 1]! * s;
      this.lPos[i6 + 5] = pz - vel[i3 + 2]! * s;
      this.lCol[i6] = r;
      this.lCol[i6 + 1] = g;
      this.lCol[i6 + 2] = b;
      this.lCol[i6 + 3] = r * 0.15;
      this.lCol[i6 + 4] = g * 0.15;
      this.lCol[i6 + 5] = b * 0.15;
    }
    this.pGeo.setDrawRange(0, w);
    this.lGeo.setDrawRange(0, w * 2);
    for (const g of [this.pGeo, this.lGeo]) {
      (g.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (g.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    }
    this.points.visible = this.lines.visible = w > 0;
  }

  dispose() {
    for (const o of [this.points, this.lines]) {
      o.parent?.remove(o);
      (o.material as THREE.Material).dispose();
    }
    this.pGeo.dispose();
    this.lGeo.dispose();
    this.tex?.dispose();
  }
}

function makeSparkTexture(): THREE.Texture | null {
  if (typeof document === "undefined") return null; // node tests
  const s = 32;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.3, "rgba(255,255,255,0.8)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------------------------------------
// E2 — ground drift sparks
// ---------------------------------------------------------------------------------------------
/** Drift-charge thresholds. BLUE/ORANGE are module-local consts in spike3d.ts → pass them in from there. */
export type DriftTiers = { blue: number; orange: number; pink?: number };
/** Spark colours = spike3d nozzle palette `.spark` (PAL_GRAY / PAL_BLUE / PAL_ORANGE / PAL_PINK). Read-only. */
export type TierSparkColors = { gray: THREE.ColorRepresentation; blue: THREE.ColorRepresentation; orange: THREE.ColorRepresentation; pink: THREE.ColorRepresentation };

/** 0 = not charging, 1 gray, 2 blue, 3 orange, 4 pink — same `>=` tests as spike3d updateExhaustFx / HUD pip. */
export function driftTierOf(charging: boolean, driftCharge: number, tiers: DriftTiers): 0 | 1 | 2 | 3 | 4 {
  if (!charging) return 0;
  const pink = tiers.pink ?? DRIFT_CHARGE_PINK;
  return driftCharge >= pink ? 4 : driftCharge >= tiers.orange ? 3 : driftCharge >= tiers.blue ? 2 : 1;
}

export type DriftSparkInput = {
  /** drift active (spike3d: `drifting`; spike3d's nozzle tint uses keys.drift && driftCharge > 0 && !boosting). */
  drifting: boolean;
  driftCharge: number;
  /** +1 right-hand drift, −1 left (steer sign at drift start). Sparks go on the OUTSIDE (−driftDir side). */
  driftDir: number;
  /** drive point (shipGroup.position). */
  shipPos: Vec3Like;
  /** ψ (forward = (sin ψ, 0, cos ψ)). */
  heading: number;
  /** road surface height under the ship. Default: shipPos.y − hullY. */
  groundY?: number;
  /** surface normal (T1); default world up. */
  normal?: Vec3Like | null;
  /** 0..1 speed for emission rate / spray speed. */
  speed01: number;
  /** world velocity of the ship (m/s). Optional: derived from the shipPos delta when omitted. */
  shipVel?: Vec3Like;
  /** over a kicker / in the air: no ground sparks (tier tracking continues). */
  airborne?: boolean;
};

export type GroundSparkOpts = {
  tiers: DriftTiers;
  colors: TierSparkColors;
  dims?: ShipDims;
  /** spawn lateral offset as a fraction of halfWidth (0.5 ≈ under the rear quarter of the hull). */
  lateralFrac?: number;
  /** spawn Z as a fraction of tailZ (aft). */
  tailFrac?: number;
  rng?: Rng;
};

const _f = new THREE.Vector3();
const _r = new THREE.Vector3();
const _n = new THREE.Vector3();
const _p = new THREE.Vector3();
const _v = new THREE.Vector3();
const _sv = new THREE.Vector3();
const _c = new THREE.Color();

// E2 knobs (sparks / s at speed01 = 1, by tier 1..4)
export const GROUND_SPARK_KNOBS = {
  RATE: [0, 30, 110, 140, 170] as const,
  /** fraction of the ship's velocity a spark keeps (so the shower hugs the hull instead of strobing behind). */
  INHERIT: 0.8,
  LIFE: [0.22, 0.38] as const,
  SPEED: [2.2, 5.5] as const, // m/s spray speed (backward + outward + up)
  BURST: 26,
  SIZE: 0.14,
  GRAY_DIM: 0.55,
} as const;

function makeGroundSparks(pool: SparkPool, o: GroundSparkOpts) {
  const dims = o.dims ?? shipDims();
  const latFrac = o.lateralFrac ?? 0.5;
  const tailFrac = o.tailFrac ?? 0.85;
  const rng = o.rng ?? Math.random;
  const cols = {
    1: new THREE.Color(o.colors.gray).multiplyScalar(GROUND_SPARK_KNOBS.GRAY_DIM),
    2: new THREE.Color(o.colors.blue),
    3: new THREE.Color(o.colors.orange),
    4: new THREE.Color(o.colors.pink),
  } as const;
  let acc = 0;
  let prevTier = 0;
  let lastTier: 0 | 1 | 2 | 3 | 4 = 0;
  let tierChanges: { tier: number; charge: number }[] = [];
  const shipV = new THREE.Vector3();
  const prevPos = new THREE.Vector3();
  let havePrev = false;

  let spawned = 0; // ground (drift) sparks ever spawned — QA proof of airborne suppression
  const emit = (inp: DriftSparkInput, tier: 1 | 2 | 3 | 4, burst: boolean) => {
    headingForward(inp.heading, _f);
    if (inp.normal) _n.set(inp.normal.x, inp.normal.y, inp.normal.z).normalize();
    else _n.set(0, 1, 0);
    _f.addScaledVector(_n, -_f.dot(_n)).normalize();
    _r.crossVectors(_f, _n).normalize(); // ship right
    const side = inp.driftDir >= 0 ? -1 : 1; // outside of the drift
    const gy = inp.groundY ?? inp.shipPos.y - dims.hullY;
    const sp = GROUND_SPARK_KNOBS.SPEED;
    const s01 = THREE.MathUtils.clamp(inp.speed01, 0, 1);
    _p.set(inp.shipPos.x, gy, inp.shipPos.z)
      .addScaledVector(_r, side * dims.halfWidth * latFrac)
      .addScaledVector(_f, -dims.tailZ * tailFrac)
      .addScaledVector(_n, 0.04);
    // spawn height from the road under the spawn point itself (surfaceAt at its own t / lateral), plane fallback
    const sy = pool.groundAt?.(_p.x, _p.z) ?? null;
    if (sy !== null) _p.y = sy + 0.04;
    const floorY = sy !== null ? sy + SURFACE_FLOOR_LIFT : _p.y - 0.02;
    _sv.copy(shipV).addScaledVector(_n, -shipV.dot(_n)); // inherited velocity follows the road plane (climbs / descents)
    const base = cols[tier];
    if (burst) {
      for (let k = 0; k < GROUND_SPARK_KNOBS.BURST; k++) {
        const a = (k / GROUND_SPARK_KNOBS.BURST) * Math.PI * 2 + rng() * 0.3;
        const spd = sp[1] * (0.8 + rng() * 0.6);
        _v.copy(_f).multiplyScalar(Math.cos(a) * spd).addScaledVector(_r, Math.sin(a) * spd).addScaledVector(_n, 1.5 + rng() * 2.5);
        _v.addScaledVector(_sv, GROUND_SPARK_KNOBS.INHERIT);
        _c.copy(base).lerp(WHITE, 0.25);
        pool.spawn(_p, _v, _c, 0.3 + rng() * 0.2, floorY, 0.035, _n, true);
        spawned++;
      }
      return;
    }
    const spd = THREE.MathUtils.lerp(sp[0], sp[1], s01) * (0.7 + rng() * 0.6);
    _v.copy(_f)
      .multiplyScalar(-spd * (0.6 + rng() * 0.4))
      .addScaledVector(_r, side * spd * (0.35 + rng() * 0.5))
      .addScaledVector(_n, 0.8 + rng() * 2.2);
    _v.addScaledVector(_sv, GROUND_SPARK_KNOBS.INHERIT);
    _c.copy(base);
    if (rng() < 0.25) _c.lerp(WHITE, 0.5); // hot flecks
    const l = GROUND_SPARK_KNOBS.LIFE;
    pool.spawn(_p, _v, _c, l[0] + rng() * (l[1] - l[0]), floorY, tier === 1 ? 0.02 : 0.04, _n, true);
    spawned++;
  };

  return {
    update(dt: number, inp: DriftSparkInput) {
      if (inp.shipVel) shipV.set(inp.shipVel.x, inp.shipVel.y, inp.shipVel.z);
      else if (havePrev && dt > 0) {
        shipV.set(inp.shipPos.x - prevPos.x, inp.shipPos.y - prevPos.y, inp.shipPos.z - prevPos.z).divideScalar(dt);
        if (shipV.lengthSq() > 60 * 60) shipV.set(0, 0, 0); // respawn / warp teleport
      } else shipV.set(0, 0, 0);
      prevPos.set(inp.shipPos.x, inp.shipPos.y, inp.shipPos.z);
      havePrev = true;
      const tier = driftTierOf(inp.drifting && inp.driftCharge > 0, inp.driftCharge, o.tiers);
      if (tier !== lastTier) tierChanges.push({ tier, charge: inp.driftCharge });
      lastTier = tier;
      if (tier === 0) {
        acc = 0;
        prevTier = 0;
        return;
      }
      if (inp.airborne) {
        acc = 0;
        prevTier = tier; // no burst on landing for a crossing that happened in the air
        return;
      }
      if (tier > prevTier && tier >= 2) emit(inp, tier, true); // burst at each tier crossing
      prevTier = tier;
      const rate = GROUND_SPARK_KNOBS.RATE[tier] * (0.35 + 0.65 * THREE.MathUtils.clamp(inp.speed01, 0, 1));
      acc += rate * dt;
      while (acc >= 1) {
        acc -= 1;
        emit(inp, tier, false);
      }
    },
    /** current tier (0..4) */
    tier: () => lastTier,
    spawned: () => spawned,
    /** current spark colour of the tier (null when not charging) */
    color: (): THREE.Color | null => (lastTier ? cols[lastTier] : null),
    /** debug: tier transitions seen since the last call */
    takeTierChanges() {
      const t = tierChanges;
      tierChanges = [];
      return t;
    },
  };
}
const WHITE = new THREE.Color(0xffffff);

// ---------------------------------------------------------------------------------------------
// E3 — wall scrape sparks
// ---------------------------------------------------------------------------------------------
/**
 * D3 event — Drive Feel's real type is `spikeFeelExtras.WallHitEvent`
 *   { angle (rad, 0 = graze), pos: Vector3, side (+1 = right wall), speedBefore, speedAfter }
 * delivered by `onWallHit(cb)`. We accept that shape directly; every field but angle/pos is optional
 * here so tests / older emitters still work. Extra optional `normal` = wall normal into the road.
 * pos: contact point if it is ≥ 0.5 m from the ship point; if it IS the ship point, `ship` moves the
 * spawn to the wingtip on the contact side (R1 halfWidth, wing band Z).
 */
export type WallHitEvent = Pick<D3WallHitEvent, "angle"> & {
  pos: Vec3Like;
  side?: number;
  speedBefore?: number;
  speedAfter?: number;
  normal?: Vec3Like;
};
/** Compile-time check: Drive Feel's event is assignable to ours. */
export const acceptsD3WallHit = (e: D3WallHitEvent): WallHitEvent => e;
export type WallShip = {
  pos: Vec3Like;
  heading: number;
  normal?: Vec3Like | null;
  groundY?: number;
  /** world velocity (m/s) after the hit; default heading · (speedAfter ?? speedBefore). Sparks keep part of it so a scrape trails from the wingtip. */
  vel?: Vec3Like;
};
export type WallSparkOpts = {
  /** hot → cool spark colours. Hook passes PAL_BOOST.spark / PAL_IDLE.spark from spike3d. */
  hot: THREE.ColorRepresentation;
  cool: THREE.ColorRepresentation;
  dims?: ShipDims;
  rng?: Rng;
};
export const WALL_SPARK_KNOBS = {
  COUNT: [10, 56] as const, // sparks per hit, graze → head-on (× sin θ curve)
  SPEED: [3.0, 9.5] as const,
  LIFE: [0.25, 0.55] as const,
  MIN_INTERVAL: 0.05, // s: per-frame scrape events are rate-limited, counts accumulate
  INHERIT: 0.6, // graze sparks keep this much of the ship velocity (head-on: scaled down by cos θ)
} as const;

function makeWallSparks(pool: SparkPool, o: WallSparkOpts) {
  const dims = o.dims ?? shipDims();
  const rng = o.rng ?? Math.random;
  const hot = new THREE.Color(o.hot);
  const cool = new THREE.Color(o.cool);
  let cooldown = 0;
  const wn = new THREE.Vector3();
  const tang = new THREE.Vector3();
  let lastSpawn = new THREE.Vector3();
  let lastSide = 0;

  /** Where sparks spawn + which side, given the event and (optionally) the ship pose. */
  const contact = (ev: WallHitEvent, ship?: WallShip) => {
    const n = ship?.normal;
    if (n) _n.set(n.x, n.y, n.z).normalize();
    else _n.set(0, 1, 0);
    headingForward(ship ? ship.heading : 0, _f);
    _f.addScaledVector(_n, -_f.dot(_n)).normalize();
    _r.crossVectors(_f, _n).normalize();
    let side = ev.side ?? 0;
    if (!side && ev.normal) side = -Math.sign(_r.x * ev.normal.x + _r.y * ev.normal.y + _r.z * ev.normal.z) || 1;
    if (!side && ship) {
      const dx = ev.pos.x - ship.pos.x;
      const dz = ev.pos.z - ship.pos.z;
      side = Math.sign(dx * _r.x + dz * _r.z) || 1;
    }
    if (!side) side = 1;
    const p = new THREE.Vector3(ev.pos.x, ev.pos.y, ev.pos.z);
    if (ship) {
      const dx = ev.pos.x - ship.pos.x;
      const dz = ev.pos.z - ship.pos.z;
      const isShipPoint = dx * dx + dz * dz < 0.25; // event carries the ship point → move to wingtip
      if (isShipPoint) {
        p.set(ship.pos.x, ship.pos.y, ship.pos.z)
          .addScaledVector(_r, side * dims.halfWidth)
          .addScaledVector(_f, -dims.wingCenterZ);
      }
    }
    // wall normal: event's, else pointing from the contact side back toward the ship
    if (ev.normal) wn.set(ev.normal.x, 0, ev.normal.z).normalize();
    else wn.copy(_r).multiplyScalar(-side).setY(0).normalize();
    return { p, side, f: _f.clone(), up: _n.clone() };
  };

  return {
    hit(ev: WallHitEvent, ship?: WallShip) {
      const s = THREE.MathUtils.clamp(Math.sin(Math.abs(ev.angle)), 0, 1);
      if (cooldown > 0 && s < 0.5) return 0; // sustained scrape: rate-limited (big hits always fire)
      cooldown = WALL_SPARK_KNOBS.MIN_INTERVAL;
      const { p, side, f, up } = contact(ev, ship);
      lastSpawn = p.clone();
      lastSide = side;
      let gy = ship?.groundY ?? (ship ? ship.pos.y - dims.hullY : p.y - 0.5);
      const fn = ship?.normal ?? null;
      if (fn && ship && fn.y > 0.2) gy += (-fn.x * (p.x - ship.pos.x) - fn.z * (p.z - ship.pos.z)) / fn.y; // road plane at the contact
      const C = WALL_SPARK_KNOBS.COUNT;
      const count = Math.round(C[0] + (C[1] - C[0]) * Math.pow(s, 0.8));
      const S = WALL_SPARK_KNOBS.SPEED;
      const spdMax = S[0] + (S[1] - S[0]) * s;
      const sp01 = THREE.MathUtils.clamp((ev.speedBefore ?? 20) / 26, 0.4, 1.2);
      // tangent along the wall, in the travel sense
      tang.copy(f).addScaledVector(wn, -f.dot(wn)).normalize();
      if (tang.lengthSq() < 1e-6) tang.crossVectors(up, wn).normalize();
      const sv = new THREE.Vector3();
      if (ship?.vel) sv.set(ship.vel.x, ship.vel.y, ship.vel.z);
      else sv.copy(f).multiplyScalar(ev.speedAfter ?? ev.speedBefore ?? 0);
      if (sv.dot(wn) < 0) sv.addScaledVector(wn, -sv.dot(wn));
      const inherit = WALL_SPARK_KNOBS.INHERIT * Math.cos(Math.abs(ev.angle));
      p.addScaledVector(wn, 0.05); // just off the wall face
      for (let k = 0; k < count; k++) {
        const spd = spdMax * sp01 * (0.45 + rng() * 0.75);
        // graze: mostly backward along the wall (sliding sparks); head-on: off the wall + up, fan
        const back = (1 - s) * (0.8 + rng() * 0.4);
        const off = 0.25 + s * (0.6 + rng() * 0.6);
        const fan = (rng() - 0.5) * (0.4 + s * 1.6);
        _v.copy(tang)
          .multiplyScalar(-back + fan)
          .addScaledVector(wn, off)
          .addScaledVector(up, 0.5 + rng() * (0.6 + s))
          .normalize()
          .multiplyScalar(spd)
          .addScaledVector(sv, inherit);
        _c.copy(hot).lerp(cool, rng() * 0.8);
        if (rng() < 0.3) _c.lerp(WHITE, 0.6);
        const L = WALL_SPARK_KNOBS.LIFE;
        pool.spawn(p, _v, _c, L[0] + rng() * (L[1] - L[0]) * (0.6 + 0.4 * s), gy + 0.02, 0.03, fn, true);
      }
      return count;
    },
    tick(dt: number) {
      cooldown = Math.max(0, cooldown - dt);
    },
    lastContact: () => ({ pos: lastSpawn.clone(), side: lastSide }),
  };
}

// ---------------------------------------------------------------------------------------------
// Public factory
// ---------------------------------------------------------------------------------------------
export type ExhaustR3Opts = {
  /** world-space parent for sparks (the scene). */
  parent: THREE.Object3D;
  tiers: DriftTiers;
  driftColors: TierSparkColors;
  wallHot: THREE.ColorRepresentation;
  wallCool: THREE.ColorRepresentation;
  /** default: Rocket Ships R1 bounds for the player ship. */
  dims?: ShipDims;
  maxSparks?: number;
  rng?: Rng;
  /** camera world position (contact-spark distance cull). */
  viewPos?: () => Vec3Like;
  /** fallback height for contact events with y = 0 (e.g. player ground y + hull height). */
  contactY?: () => number;
  /**
   * Course curve for per-spark road floors (surfaceAt at each spark's own t / lateral). Omit: found in the scene
   * (spikeTrack root.userData.course.id → courseFor(id), same geometry as spike3d's trackCurve). null = plane floors only.
   */
  course?: THREE.Curve<THREE.Vector3> | null;
};
export type ExhaustR3 = {
  /** E2 per-frame. */
  update(dt: number, drift: DriftSparkInput): void;
  /** E3: call from the `wallHit` subscription. Returns sparks spawned. */
  wallHit(ev: WallHitEvent, ship?: WallShip): number;
  /** Ship↔ship contact sparks (spikeShipContact event). Returns sparks spawned (0 if culled / duplicate). */
  shipContact(ev: ShipContactEvent): number;
  driftTier(): number;
  driftColor(): THREE.Color | null;
  takeTierChanges(): { tier: number; charge: number }[];
  lastWallContact(): { pos: THREE.Vector3; side: number };
  stats(): { sparks: number; drawCalls: number; course: string | null; groundSpawned: number };
  /** per-spark road-floor probe (null until the course is known) */
  probe(): CourseProbe | null;
  dispose(): void;
};

export const EXHAUST_R3_PHYS = { GRAVITY: 14, DRAG: 2.2, BOUNCE: 0.35 } as const;

export function createExhaustR3(o: ExhaustR3Opts): ExhaustR3 {
  const dims = o.dims ?? shipDims();
  const pool = new SparkPool(o.parent, o.maxSparks ?? 320, GROUND_SPARK_KNOBS.SIZE);
  const ground = makeGroundSparks(pool, { tiers: o.tiers, colors: o.driftColors, dims, rng: o.rng });
  const wall = makeWallSparks(pool, { hot: o.wallHot, cool: o.wallCool, dims, rng: o.rng });
  let disposed = false;
  const rng = o.rng ?? Math.random;
  const cHot = new THREE.Color(o.wallHot);
  const cCool = new THREE.Color(o.wallCool);
  let clock = 0;
  let probe: CourseProbe | null = null;
  let courseId: string | null = null;
  let nextFind = 0;
  const recent: { x: number; z: number; t: number }[] = [];
  const cp = new THREE.Vector3();
  const cv = new THREE.Vector3();
  const cc = new THREE.Color();
  const shipContact = (ev: ShipContactEvent): number => {
    if (disposed) return 0;
    const K = CONTACT_SPARK_KNOBS;
    const view = o.viewPos?.();
    if (view) {
      const dx = ev.pos.x - view.x;
      const dz = ev.pos.z - view.z;
      if (dx * dx + dz * dz > K.MAX_CAM_DIST * K.MAX_CAM_DIST) return 0;
    }
    const imp = Math.max(0, ev.impulse || 0);
    if (imp < K.IMPULSE_MIN) return 0; // light nudge: nothing (and doesn't start a cooldown)
    for (const r of recent) {
      if (clock - r.t < K.PAIR_COOLDOWN_S && Math.hypot(ev.pos.x - r.x, ev.pos.z - r.z) < K.PAIR_M) return 0;
    }
    recent.push({ x: ev.pos.x, z: ev.pos.z, t: clock });
    if (recent.length > 8) recent.shift();
    const x01 = THREE.MathUtils.clamp((imp - K.IMPULSE_MIN) / (K.IMPULSE_FULL - K.IMPULSE_MIN), 0, 1);
    const count = Math.round(K.COUNT_MAX * Math.pow(x01, K.RAMP_EXP));
    if (count <= 0) return 0;
    const nl = Math.hypot(ev.normal.x, ev.normal.z) || 1;
    const nx = ev.normal.x / nl;
    const nz = ev.normal.z / nl;
    const y = ev.pos.y || (o.contactY ? o.contactY() : 0.55);
    cp.set(ev.pos.x, y, ev.pos.z);
    const gy = y - dims.hullY;
    const sp = THREE.MathUtils.lerp(K.SPEED[0], K.SPEED[1], x01);
    const life = THREE.MathUtils.lerp(K.LIFE[0], K.LIFE[1], x01);
    for (let k = 0; k < count; k++) {
      const dir = k % 2 === 0 ? 1 : -1; // both ways along the normal (A→B and B→A)
      const spd = sp * (0.5 + rng() * 0.7);
      const tan = (rng() - 0.5) * 1.2; // spread along the contact line (perp to normal)
      cv.set(nx * dir - nz * tan, 0.6 + rng() * 1.2, nz * dir + nx * tan).normalize().multiplyScalar(spd);
      cc.copy(cHot).lerp(cCool, rng() * 0.8);
      if (rng() < 0.3) cc.lerp(WHITE, 0.6);
      pool.spawn(cp, cv, cc, life * (0.6 + rng() * 0.6), gy + 0.02, 0.012 + 0.02 * x01, null, true);
    }
    return count;
  };
  return {
    update(dt, drift) {
      if (disposed) return;
      const d = Math.min(Math.max(dt, 0), 0.05);
      clock += d;
      if (probe) probe.setHint(drift.shipPos.x, drift.shipPos.z);
      else if (o.course !== null && clock >= nextFind) {
        nextFind = clock + 1;
        const id = o.course ? null : findCourseId(o.parent);
        const curve = o.course ?? (id ? courseFor(id) : null);
        if (curve) {
          probe = createCourseProbe(curve);
          probe.setHint(drift.shipPos.x, drift.shipPos.z);
          pool.groundAt = probe.groundAt;
          courseId = id ?? "explicit";
        }
      }
      ground.update(d, drift);
      wall.tick(d);
      pool.update(d, EXHAUST_R3_PHYS.GRAVITY, EXHAUST_R3_PHYS.DRAG, EXHAUST_R3_PHYS.BOUNCE);
    },
    wallHit: (ev, ship) => (disposed ? 0 : wall.hit(ev, ship)),
    shipContact,
    driftTier: () => ground.tier(),
    driftColor: () => ground.color(),
    takeTierChanges: () => ground.takeTierChanges(),
    lastWallContact: () => wall.lastContact(),
    stats: () => ({ sparks: pool.n, drawCalls: pool.n > 0 ? 2 : 0, course: courseId, groundSpawned: ground.spawned() }),
    probe: () => probe,
    dispose() {
      if (disposed) return;
      disposed = true;
      pool.dispose();
    },
  };
}

// ---------------------------------------------------------------------------------------------
// E3 note — boost / MT plume (no change needed; verified in spike3d updateExhaustFx, Grok r1 block):
//   cruise len = 0.62 + speed01·0.16 + charge·0.12  → 0.62 parked … 0.78 at top speed (×mouthR·1.3 girth)
//   boost  len = 2.10 (hyper, speed01 > 0.82: 2.35); blue MT ×0.88 = 1.85
//   → boost ≈ 2.7× cruise at top speed. Heat: sheath uIntensity 1.1 → 1.4, core 1.05 → 1.5, palette IDLE → BOOST.
// ---------------------------------------------------------------------------------------------

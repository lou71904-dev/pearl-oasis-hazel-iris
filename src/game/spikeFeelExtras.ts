import * as THREE from "three";
import { trackEdgeInfo, type LapTracker } from "./spikeTrack";
import { OFFROAD_WALL_M } from "./spikeCourses";

/**
 * Drive Feel extras v1 — rocket start (countdown hook).
 *
 * Not wired yet: Track Mesh's spikeTrack.ts owns the countdown. Once it
 * exposes countdown state, call `rocket.update(...)` every frame during the
 * countdown and on the GO frame, then apply the returned action through the
 * player's existing startBoost path (engine rev only; never sfxBoost/sfxMiniTurbo).
 */

export const ROCKET_START_KNOBS = {
  /** Accel first pressed with ≤ this many seconds left before GO → rocket start. */
  WINDOW_S: 0.55,
  /** Accel held continuously since > this many seconds before GO. No stall: on a phone the finger is the throttle, so holding through 3-2-1 is normal. */
  EARLY_S: 1.35,
  BOOST_DURATION: 0.8,
  BOOST_MULT: 1.2, // +20% launch bump (was 1.45)
  STALL_S: 0.7, // accel ignored for this long after GO
} as const;

export type CountdownState = {
  /** True while the countdown is running (before GO). */
  counting: boolean;
  /** Seconds remaining until GO (≥ 0). */
  secondsLeft: number;
  /** True exactly on the frame the race goes green. */
  goThisFrame: boolean;
};

export type RocketStartAction =
  | { kind: "boost"; duration: number; mult: number; badge: string }
  | { kind: "stall"; seconds: number }
  | null;

export function createRocketStart() {
  const K = ROCKET_START_KNOBS;
  let pressedAt: number | null = null; // secondsLeft when accel went down (null = not held)
  let resolved = false;

  return {
    reset() {
      pressedAt = null;
      resolved = false;
    },
    /** Feed each frame. Returns an action once, on the GO frame. */
    update(cd: CountdownState, accelHeld: boolean): RocketStartAction {
      if (resolved && cd.counting) {
        // A new countdown (race restart) re-arms the rocket start.
        resolved = false;
        pressedAt = null;
      }
      if (resolved) return null;
      if (cd.counting) {
        if (accelHeld && pressedAt === null) pressedAt = cd.secondsLeft;
        if (!accelHeld) pressedAt = null;
        return null;
      }
      if (!cd.goThisFrame) return null;
      resolved = true;
      if (!accelHeld || pressedAt === null) return null;
      if (pressedAt > K.EARLY_S) return null;
      if (pressedAt <= K.WINDOW_S) {
        return { kind: "boost", duration: K.BOOST_DURATION, mult: K.BOOST_MULT, badge: "ROCKET START" };
      }
      return null;
    },
  };
}

// ---------------------------------------------------------------------------
// Pink "Ultra Mini-Turbo" third drift tier (cleared by Unity; blue/orange untouched).
// Charges after orange (DRIFT_CHARGE_ORANGE = 1.15 s); fires through the same
// startBoost path — engine rev only, never sfxBoost/sfxMiniTurbo.
// ---------------------------------------------------------------------------
export const DRIFT_CHARGE_PINK = 1.85; // s of drift charge (orange is 1.15)
export const DRIFT_MT_PINK = 1.3; // s boost (orange 0.95)
export const DRIFT_MT_MULT_PINK = 1.3; // × MAX_SPEED (orange 1.25); top of the +20–30% band
export const DRIFT_MT_PINK_BADGE = "ULTRA MINI-TURBO";
export const PINK_SPARK = 0xff5fd2;

// ---------------------------------------------------------------------------
// Off-road slowdown. Edge = road half-width from the spline centerline.
// Road is 4.05 wide (buildKenneyTrack roadWidth = TRACK_RADIUS·3) → half ≈ 2.03.
// Swap `createOffroadDistance(...)` for spikeTrack.ts's shared
// distance-to-centerline export in one line once it lands.
// ---------------------------------------------------------------------------
export const ROAD_HALF_WIDTH = 2.03;

// ---------------------------------------------------------------------------
// Road half-width adapter (Grok r1). Track Mesh is moving to a variable width:
// `halfWidthAt(t)` (t = lap position 0..1) + `baseHalfWidth`, exported next to
// trackCurve. Everything Drive Feel owns (steer limit, wall, off-road edge, rival
// line margins, grid, Coin Hunt bounds) reads the width through here.
// Until the export lands: constant ROAD_HALF_WIDTH (2.03) → today's numbers.
// ---------------------------------------------------------------------------
/** Full-steer reach past the road edge (today: limit 2.30 = 2.03 + 0.27). */
export const STEER_PAST_EDGE = 0.27;
/** Soft wall sits this far past the edge (today: 2.30 / 1.12 − 2.03 ≈ 0.0236), so the shoulder stays reachable at any width. */
export const WALL_PAST_EDGE = (ROAD_HALF_WIDTH + STEER_PAST_EDGE) / 1.12 - ROAD_HALF_WIDTH;
/**
 * r1 task 12 (variable-width courses only): the soft wall moves out to the steer limit, so the
 * 0.27 m shoulder past the asphalt edge is drivable (off-road cap 55% applies there) and the barrier bump
 * happens at the shoulder's outer edge instead of on the asphalt line. The 2.03 fallback keeps WALL_PAST_EDGE.
 */
export const SHOULDER_WALL_PAST_EDGE = STEER_PAST_EDGE; // barrier bump fires at the steer clamp (edge + 0.27)

export type RoadHalfWidthAt = (t: number) => number;
export type RoadWidthAdapter = {
  /** Road half-width at lap position t (0..1, wrapped). */
  at: RoadHalfWidthAt;
  /** True once Track Mesh's per-position width is in use. */
  variable: boolean;
  /** Track Mesh baseHalfWidth (or the fallback constant). */
  base: number;
  min: number;
  max: number;
  /** Where the width came from (QA / NOTES). */
  source: string;
};

/**
 * ONE-LINE SWITCH: when Track Mesh's export lands, return it here, e.g.
 * `return (t) => halfWidthAt(t);` (or `courseHalfWidthAt(id)`), keeping the null fallback.
 * Today it reads `trackCurve.userData.halfWidthAt` (Track Mesh spikeCourses v1 attaches it; same values as
 * `courseHalfWidthAt(id)` / `halfWidthAtOf(curve)`), so no import from Track Mesh is needed.
 */
function trackMeshHalfWidthAt(curve: THREE.Curve<THREE.Vector3>): { at: RoadHalfWidthAt; base?: number } | null {
  const ud = (curve as unknown as { userData?: { halfWidthAt?: unknown; baseHalfWidth?: unknown } }).userData;
  if (typeof ud?.halfWidthAt !== "function") return null;
  const fn = ud.halfWidthAt as RoadHalfWidthAt;
  const base = typeof ud.baseHalfWidth === "number" ? ud.baseHalfWidth : (ud as { roadHalfWidth?: unknown }).roadHalfWidth;
  return { at: fn, base: typeof base === "number" ? base : undefined };
}

// ---------------------------------------------------------------------------
// Drift edge hold (Grok r1): while drifting, steering INTO the near road edge
// fades out over the last SOFT_M before (halfWidth − KEEP_M), so a held drift
// arcs along the asphalt edge instead of grinding the soft wall + shoulder cap
// (which bled a held pink drift toward DRIFT_MIN_SPEED). Counter-steer, normal
// steering, STEER_RATE and every DRIFT_* constant are untouched.
// ---------------------------------------------------------------------------
export const DRIFT_EDGE_KNOBS = {
  KEEP_M: 0.15, // drift holds this far inside the edge at full lock
  SOFT_M: 0.6, // steer-into-edge authority ramps 1 → 0 over this band
} as const;

/** Multiplier for the drift steer increment (1 = untouched). */
export function driftEdgeSteerMul(lateral: number, steerInput: number, halfWidth: number): number {
  if (steerInput === 0 || lateral === 0 || Math.sign(steerInput) !== Math.sign(lateral)) return 1;
  const room = halfWidth - DRIFT_EDGE_KNOBS.KEEP_M - Math.abs(lateral);
  return Math.min(1, Math.max(0, room / DRIFT_EDGE_KNOBS.SOFT_M));
}

/** Build the width adapter for a course. Samples the source once (512 pts) for fast, smooth lookups. */
export function createRoadHalfWidthAt(curve: THREE.Curve<THREE.Vector3>): RoadWidthAdapter {
  const src = trackMeshHalfWidthAt(curve);
  if (!src) {
    const c = ROAD_HALF_WIDTH;
    return { at: () => c, variable: false, base: c, min: c, max: c, source: "fallback ROAD_HALF_WIDTH 2.03" };
  }
  const N = 512;
  const tab = new Float32Array(N);
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < N; i++) {
    const v = src.at(i / N);
    tab[i] = Number.isFinite(v) && v > 0 ? v : ROAD_HALF_WIDTH;
    min = Math.min(min, tab[i]!);
    max = Math.max(max, tab[i]!);
  }
  const at = (t: number) => {
    const x = (((t % 1) + 1) % 1) * N;
    const i = Math.floor(x) % N;
    const f = x - Math.floor(x);
    return tab[i]! * (1 - f) + tab[(i + 1) % N]! * f;
  };
  return { at, variable: true, base: src.base ?? min, min, max, source: "Track Mesh halfWidthAt(t)" };
}
export const OFFROAD_KNOBS = {
  RAMP: 0.15, // units past the edge to reach full effect (Unity: 55–60% cap inside the ±2.3 limit; was 0.4)
  MAX_SPEED_MUL: 0.5, // speed cap at full off-road (× MAX_SPEED). R3: 0.55 → 0.50 (Research docs/mk8-bar.md, Unity-approved 2026-10-09; all ships)
  DRAG: 40, // extra decel (units/s²) at full off-road, only while above the cap (was 14; reaches the cap in ~0.3 s)
  BOOST_IGNORES: true, // boosts / MTs punch through grass (MK-style)
} as const;

/** Horizontal distance from `pos` to the nearest centerline point (sampled + refined). */
export function createCenterlineDistance(curve: THREE.Curve<THREE.Vector3>, samples = 400) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < samples; i++) pts.push(curve.getPointAt(i / samples));
  const tmp = new THREE.Vector3();
  return (pos: THREE.Vector3): number => {
    let best = Infinity;
    let bestI = 0;
    for (let i = 0; i < pts.length; i++) {
      const dx = pts[i].x - pos.x;
      const dz = pts[i].z - pos.z;
      const d = dx * dx + dz * dz;
      if (d < best) {
        best = d;
        bestI = i;
      }
    }
    // Refine between neighbours for sub-sample accuracy.
    for (let k = -4; k <= 4; k++) {
      curve.getPointAt((((bestI + k / 5) / samples) % 1 + 1) % 1, tmp);
      const dx = tmp.x - pos.x;
      const dz = tmp.z - pos.z;
      best = Math.min(best, dx * dx + dz * dz);
    }
    return Math.sqrt(best);
  };
}

/** offroadDistance(pos): metres beyond the road edge (0 = on road). */
export function createOffroadDistance(curve: THREE.Curve<THREE.Vector3>, halfWidth = ROAD_HALF_WIDTH) {
  const dist = createCenterlineDistance(curve);
  return (pos: THREE.Vector3) => Math.max(0, dist(pos) - halfWidth);
}

/** Apply off-road drag + cap. Returns the new speed. */
export function applyOffroad(
  speed: number,
  offroadDist: number,
  dt: number,
  boosting: boolean,
  maxSpeed: number,
): number {
  const K = OFFROAD_KNOBS;
  if (offroadDist <= 0 || (boosting && K.BOOST_IGNORES)) return speed;
  const sev = Math.min(1, offroadDist / K.RAMP);
  const cap = maxSpeed * (1 - (1 - K.MAX_SPEED_MUL) * sev);
  const mag = Math.abs(speed);
  if (mag <= cap) return speed;
  return Math.sign(speed) * Math.max(cap, mag - K.DRAG * sev * dt);
}

/**
 * Shared-edge off-road distance (preferred): uses Track Mesh's `trackEdgeInfo`
 * from spikeTrack.ts so off-road slowdown and respawn agree on the same edge.
 * Requires `configureTrackEdge(curve, roadWidth)` (createSpikeTrack does it;
 * spike3d also calls it once with the buildKenneyTrack roadWidth).
 */
export const offroadDistance = (pos: THREE.Vector3, halfWidthAt?: RoadHalfWidthAt): number => {
  const e = trackEdgeInfo(pos);
  // Variable-width courses: edge at the local half-width; otherwise today's configured edge.
  const hw = halfWidthAt ? halfWidthAt(e.t) : e.halfWidth;
  return Math.max(0, Math.abs(e.lateral) - hw);
};

/**
 * Adapter for Track Mesh: turn a LapTracker into the rocket-start CountdownState.
 * Keep one instance per race; call once per frame before lap.update().
 */
export function createCountdownAdapter() {
  let prev: LapTracker["raceState"] | null = null;
  return (lap: LapTracker): CountdownState => {
    const state = lap.raceState;
    const go = prev === "countdown" && state === "racing";
    prev = state;
    return { counting: state === "countdown", secondsLeft: lap.countdownLeft, goThisFrame: go };
  };
}


// ---------------------------------------------------------------------------
// Drive Feel: mini-turbo event. Fires once per successful drift-release MT
// (after startBoost accepts it). FX keys off this instead of badge text.
// ---------------------------------------------------------------------------
export type MiniTurboTier = "blue" | "orange" | "pink";
type MiniTurboListener = (tier: MiniTurboTier) => void;
const miniTurboListeners = new Set<MiniTurboListener>();

/** Subscribe to player mini-turbo releases. Returns an unsubscribe function. */
export function onMiniTurbo(cb: MiniTurboListener): () => void {
  miniTurboListeners.add(cb);
  return () => {
    miniTurboListeners.delete(cb);
  };
}

/** Internal: called by spike3d.ts when a drift-release MT actually fires. */
export function emitMiniTurbo(tier: MiniTurboTier): void {
  for (const cb of Array.from(miniTurboListeners)) {
    try {
      cb(tier);
    } catch (err) {
      console.warn("[spike] onMiniTurbo listener failed", err);
    }
  }
}

// ---------------------------------------------------------------------------
// Drive Feel R3 D1–D4: free-heading kart (replaces the spline rail for the player).
// Knobs only; the step itself lives in spike3d.ts simStep (Drive Feel owns it).
// Research docs/mk8-bar.md may replace these numbers; locks (DRIFT_CHARGE_*, DRIFT_MT_*,
// DRIFT_MIN_SPEED, BOOST_COOLDOWN, COAST_DRAG) are NOT here and stay untouched.
// ---------------------------------------------------------------------------
export const FREE_DRIVE_KNOBS = {
  /** Keys use the same 80 ms / 140 ms clock ramp as hold-side touch. Analog axis is followed 1:1 (touch already ramped). */
  STEER_RAMP_S: 0.04,
  /** Yaw authority at full lock (rad/s) vs |speed|: 0 at rest, peak at YAW_PEAK_V, YAW_TOP at YAW_TOP_V. */
  /** Full lock turns tighter than the old 38 m/s cruise, so the faster ship still places. */
  YAW_ZERO_V: 3,
  YAW_PEAK: 1.7,
  YAW_PEAK_V: 16,
  /** At top speed the grip line is about a 40 m radius. Anything tighter wants a drift or the brakes. */
  YAW_TOP: 1.06,
  YAW_TOP_V: 42,
  /** Above YAW_TOP_V (boost): yaw × (YAW_TOP_V / v)^YAW_FAST_EXP. */
  YAW_FAST_EXP: 0.35,
  /** How fast the ship's travel follows its nose. Lower than about 20 reads as sliding, above all on a phone. */
  GRIP_RATE: 24,
  /** The nose has inertia: seconds to reach the asked turn rate, and to come back from it. */
  YAW_EASE_IN_S: 0.04,
  YAW_EASE_OUT_S: 0.028,
  /** Hands-off, the nose settles along the road at this rate (1/s). Gone by half lock, so it never fights a turn. */
  STRAIGHTEN_TOUCH: 2.4,
  STRAIGHTEN_KEYS: 1.1,
  /** While drifting (vel lags the nose → real slip angle). */
  DRIFT_GRIP_RATE: 3.2,
  /** Drift yaw (rad/s): driftDir·BASE + steer·TRIM (steer-in tighter, steer-out wider). */
  DRIFT_YAW_BASE: 1.15,
  DRIFT_YAW_TRIM: 0.4,
  /** Below this |speed| the drift yaw fades (keeps the drift from pirouetting near DRIFT_MIN_SPEED). */
  DRIFT_YAW_FULL_V: 16,
  /** G2 drift steering range: u = steer·driftDir ∈ [−1,1] → h = (u+1)/2 (0 = steer-out soft, 1 = steer-in hard).
   * Slip angle and path radius lerp soft → hard; travel turns at |v|/R, nose sits slip inside travel. */
  /** How fast the drift itself turns (rad/s): steer out, hands off, steer in. Out is nearly straight, so you can hold any
   * line round a corner; in is tighter than plain steering, which is the reason to drift. */
  DRIFT_TURN_OUT: 0.2,
  DRIFT_TURN_MID: 0.8,
  DRIFT_TURN_IN: 1.55,
  /** Drift turn follows the stick with this lag (s). */
  DRIFT_TURN_EASE_S: 0.06,
  DRIFT_SLIP_SOFT_DEG: 15,
  /** Neutral (h = 0.5) slip; the lerp is soft→MID on h 0..0.5 and MID→hard on 0.5..1. */
  DRIFT_SLIP_MID_DEG: 22,
  DRIFT_SLIP_HARD_DEG: 30,
  DRIFT_R_SOFT_M: 34,
  DRIFT_R_HARD_M: 18,
  /** Slip settles toward its target at this rate (1/s) (entry / steer changes). */
  DRIFT_SLIP_RATE: 7,
  /** Hard zone starts at h ≥ this; charge ×(1 + DRIFT_HARD_CHARGE_BONUS·ramp) on top of plain dt (neutral h = 0.5 → ×1 exactly). */
  DRIFT_HARD_FROM: 0.75,
  DRIFT_HARD_CHARGE_BONUS: 0.5,
  /** G4 acceleration (no boost): a(v) = ACCEL_A0·√(1 − v/top). 0→42 m/s in ≈ 2·42/A0 s. */
  ACCEL_A0: 34,
  ACCEL_FLOOR: 4,
  /** Tiny speed loss while the nose and the path disagree. Kept small so a held turn does not hook tighter as you slow. */
  SCRUB: 0.08,
  /** Road edge → drivable off-road band (m) → hard wall (hull edge stops here). R3: 3 → 5.0 = Track Mesh OFFROAD_WALL_M
   * (Unity 2026-10-09: wall where the deep zone ends). One source of truth. */
  OFFROAD_BAND_M: OFFROAD_WALL_M,
  /** G5 walls by impact angle (replaces the D3 continuous sin law for the first contact frame). */
  WALL_SLIDE_MAX_DEG: 25,
  WALL_HEAD_MIN_DEG: 55,
  WALL_SLIDE_KEEP: 0.92,
  WALL_MID_KEEP: 0.7,
  WALL_HEAD_KEEP: 0.4,
  WALL_MID_PUSH: 2,
  WALL_HEAD_BOUNCE: 4,
  WALL_HEAD_STEER_DAMP_S: 0.15,
  WALL_STEER_DAMP_MUL: 0.25,
  /** G6 off-road caps by surfaceAt zone (× top speed), reached over OFFROAD_CAP_RAMP_S; DRAG while above the cap. */
  OFFROAD_CAP_SHOULDER: 0.7,
  OFFROAD_CAP_MEDIUM: 0.5,
  OFFROAD_CAP_DEEP: 0.3,
  OFFROAD_CAP_RAMP_S: 0.15,
  OFFROAD_CAP_DRAG: 40,
  /** R3 slope block. G7 airtime: ballistic only off kicker lips (userData.kickers [t0,t1]); D5 elsewhere glued to surfaceAt. */
  GRAVITY: 30,
  /** Launch when the surface falls away below the ballistic path by more than this (m) in one step. */
  AIR_LAUNCH_EPS: 0.004, // 4 mm: no 1-frame hops at 15 m/s (Track Mesh: planted), still launches at 20 m/s
  /** In the air: yaw × AIR_STEER_MUL, speed −= AIR_STEER_DRAG·|steer|·dt (m/s²). No landing bonus. */
  AIR_STEER_MUL: 0.15,
  AIR_STEER_DRAG: 1.5,
  /** Visual group pitch easing in the air / just after landing (1/s). */
  AIR_PITCH_RATE: 8,
  LAND_PITCH_RATE: 40,
  LAND_PITCH_S: 0.05,
  /** G1 drift hop: Shift press on the ground → HOP_S hop of HOP_H; steer ×HOP_STEER_MUL in the hop; the drift direction is
   * the first steer during the hop or ≤ HOP_COMMIT_S after touchdown; charge starts on touchdown. */
  HOP_S: 0.24,
  HOP_H: 0.36,
  HOP_STEER_MUL: 0.8,
  HOP_COMMIT_S: 0.18,
  /** Banks add a little grip. A big multiplier made the same hold turn harder mid-corner. */
  BANK_GRIP: 0.35,
  /** Chase cam looks along the nose. Drift adds a small lean toward the slide so the cam does not swing. */
  CAM_VEL_BLEND: 0,
  CAM_SPEED_FOV: 6, // the view opens with speed, so going fast looks fast
  CAM_BOOST_FOV_KICK: 5,
  CAM_FOV_RATE_UP: 4, // was 6; softer kick-in
  CAM_FOV_RATE_DOWN: 2.5,
  CAM_GROUND_MARGIN: 1.0,
  /** Wall (pre-G D3, legacy knobs): share of the inward normal velocity reflected back out. */
  WALL_RESTITUTION: 0.25,
  /** Wall: speed *= 1 − WALL_SPEED_LOSS·sin(impact angle). Research mk8-bar (Unity-approved): head-on 0.5–0.65, graze 0.05–0.1. */
  WALL_SPEED_LOSS: 0.6,
  /** Wall: first contact frame of an impact loses at least this (graze floor, mk8-bar 0.05). Continued scraping uses the sin law only. */
  WALL_GRAZE_MIN_LOSS: 0.05,
  /** Wall: nose is turned this share of the impact angle toward the wall tangent (glance off). */
  WALL_DEFLECT: 0.45,
  /** Wall: grip is cut to this rate for WALL_KNOCK_S after a hit ≥ WALL_KNOCK_MIN_DEG so the bounce reads. */
  WALL_KNOCK_GRIP: 1.2,
  WALL_KNOCK_S: 0.35,
  WALL_KNOCK_MIN_DEG: 20,
  /** Min s between wall sfx / events (contact frames in between still resolve). */
  WALL_EVENT_COOLDOWN: 0.25,
  /** Rival contact (R2): grip drops to DRIFT_GRIP_RATE for this long after a contact hit, so a shove slides. */
  HIT_LOW_GRIP_S: 0.08,
  /** Visual hull roll (rad) per m/s² of lateral acceleration. Small, so the hull does not bob with every steer. */
  ROLL_PER_ACC: 0.0062,
  /** Projection guard: hinted trackEdgeInfo window (lap fraction). */
  PROJECT_MAX_DT: 0.02,
  /** The camera trails the nose a little, so you see the ship turn into the corner. */
  CAM_YAW_FOLLOW: 12,
  CAM_DRIFT_VEL_BLEND: 0.85,
  /** Camera tilt per rad/s of turn. */
  CAM_ROLL: 0.05,
  /** Camera kept this far inside the wall line (m). */
  CAM_WALL_MARGIN: 0.4,
} as const;

/** Full-lock yaw rate (rad/s) at |speed| v. 0 at rest (no crab / no spin in place). */
export function freeYawMax(v: number): number {
  const K = FREE_DRIVE_KNOBS;
  const a = Math.abs(v);
  if (a <= K.YAW_ZERO_V) return 0;
  if (a <= K.YAW_PEAK_V) {
    const x = (a - K.YAW_ZERO_V) / (K.YAW_PEAK_V - K.YAW_ZERO_V);
    return K.YAW_PEAK * x * x * (3 - 2 * x); // G3: smoothstep 0 @ 3 m/s → peak @ 10 m/s
  }
  if (a <= K.YAW_TOP_V) return K.YAW_PEAK + (K.YAW_TOP - K.YAW_PEAK) * ((a - K.YAW_PEAK_V) / (K.YAW_TOP_V - K.YAW_PEAK_V));
  return K.YAW_TOP * Math.pow(K.YAW_TOP_V / a, K.YAW_FAST_EXP);
}

/** D3 wall-hit event for Exhaust FX sparks (E3). angle = impact angle (rad, 0 = graze); side +1 = right wall. */
export type WallHitEvent = { angle: number; pos: THREE.Vector3; side: number; speedBefore: number; speedAfter: number };
type WallHitListener = (e: WallHitEvent) => void;
const wallHitListeners = new Set<WallHitListener>();
/** Subscribe to player wall hits. Returns an unsubscribe function. */
export function onWallHit(cb: WallHitListener): () => void {
  wallHitListeners.add(cb);
  return () => {
    wallHitListeners.delete(cb);
  };
}
/** Internal: spike3d.ts emits this on a wall contact (rate-limited by WALL_EVENT_COOLDOWN). */
export function emitWallHit(e: WallHitEvent): void {
  for (const cb of Array.from(wallHitListeners)) {
    try {
      cb(e);
    } catch (err) {
      console.warn("[spike] onWallHit listener failed", err);
    }
  }
}

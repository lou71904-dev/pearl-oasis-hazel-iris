/**
 * Track Mesh lane — race-loop features for the Three.js 3D Spike (preview only).
 * Lives OUTSIDE spike3d.ts so Spike Art (décor) / Drive Feel (rivals) can edit
 * that file in parallel. spike3d.ts only wires a handful of call-site lines.
 *
 *  1. Lap loop: start/finish gate at t=0, 3-2-1-GO, lap counter, final-lap cue,
 *     finish banner + results. `createLapTracker` is the HUD-facing API.
 *  2. Respawn: off-road / below-floor / stuck → fade, snap to nearest curve point.
 *  3. Blob shadows: one InstancedMesh (1 draw call), CanvasTexture radial gradient.
 *  4. Dash panels: glowing chevron quads on the straightest stretches (1 draw call).
 *  5. Landmarks: 3 large set pieces per theme, merged per material, off-road.
 *
 * Does not touch Mode-7 (rally.ts) or buildKenneyTrack.ts.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import * as Sfx from "./audio";
import {
  frameAtOf,
  halfWidthAtOf,
  newSurfaceSample,
  newTrackFrame,
  OFFROAD_WALL_M,
  surfaceAtOf,
  type HalfWidthAt,
  type Kicker,
} from "./spikeCourses";
import { buildBarrierStrip, makeBarrierMaterial, makeStationBarrierMaterial } from "./spikeBarrierArt";
import { gridSlot, RIVAL_KNOBS } from "./spikeRivals";

export type SpikeThemeId = "highway" | "olympus" | "belt";
export type RaceState = "countdown" | "racing" | "finished";

// ---------------------------------------------------------------------------
// Lap tracker (pure logic; no Three scene / DOM) — HUD hook surface
// ---------------------------------------------------------------------------

export type LapEvent =
  | { type: "countdown"; value: number } // 3, 2, 1
  | { type: "go" }
  | { type: "lap"; lap: number; lapTime: number; totalLaps: number } // lap = completed lap #
  | { type: "finalLap" }
  | { type: "finish"; totalTime: number; bestLap: number; lapTimes: number[] }
  | { type: "missed" };

export type LapEventType = LapEvent["type"];

export type LapTrackerOptions = {
  /** Laps in the race (default 3). */
  totalLaps?: number;
  /** Seconds of 3-2-1 (default 3). */
  countdownSeconds?: number;
  /** "READY" hold before the 3 (default 0.8 s). */
  readySeconds?: number;
  /** Curve param of the start/finish line (default 0). */
  startT?: number;
  /** QA: keep counting laps forever — never enter "finished" / lock input (default false). */
  noFinish?: boolean;
  /**
   * R3 T4: interior sector checkpoints (ascending lap fractions). Default: the curve's
   * `userData.checkpoints` (spikeCourses: 3 per course → 4 sectors); [] disables sectors.
   * A lap only counts when every checkpoint was crossed forward, in order, while on track.
   */
  checkpoints?: number[];
};

export type LapTracker = {
  /** Current lap, 1-based, clamped to totalLaps. */
  readonly lap: number;
  readonly totalLaps: number;
  readonly raceState: RaceState;
  /** Completed lap times in seconds (copy). */
  readonly lapTimes: number[];
  readonly currentLapTime: number;
  /** Race clock since GO (frozen at finish). */
  readonly totalTime: number;
  /** Best completed lap in seconds, or null. */
  readonly bestLap: number | null;
  /** Seconds left before GO (includes READY hold). */
  readonly countdownLeft: number;
  /** 3/2/1 during countdown, 0 once racing. -1 while READY. */
  readonly countdownValue: number;
  /** True during countdown and after finish. */
  readonly inputLocked: boolean;
  /** Unwrapped forward progress in laps (backward driving subtracts). */
  readonly progress: number;
  /** Completed laps (unclamped; can exceed totalLaps when noFinish is on). */
  readonly lapsCompleted: number;
  readonly noFinish: boolean;
  /** QA: toggle the no-finish mode at runtime (does not un-finish a finished race). */
  setNoFinish: (on: boolean) => void;
  /** R3 T4: next sector checkpoint index (0..checkpoints.length; = length → finish line next). */
  readonly sector: number;
  /** R3 T4: checkpoint lap fractions in use. */
  readonly checkpoints: readonly number[];
  /** R3 T4: line crossings that did NOT count (a sector was skipped, e.g. a Highway infield cut). */
  readonly invalidLaps: number;
  /** Pause the 3-2-1 until the loading screen releases it. Does not change a race already under way. */
  holdCountdown: (on: boolean) => void;
  /**
   * Feed the player's curve param once per frame. R3 T4: `onTrack` (default true) = the ship is
   * inside the walled band; checkpoints are only credited on small forward steps while on track.
   */
  update: (dt: number, t: number, onTrack?: boolean) => void;
  on: <K extends LapEventType>(type: K, fn: (e: Extract<LapEvent, { type: K }>) => void) => () => void;
  reset: () => void;
};

const wrapDelta = (d: number) => (d > 0.5 ? d - 1 : d < -0.5 ? d + 1 : d);
/** R3 T4: largest per-frame forward step (lap fraction) that can credit a checkpoint (≈23 m). */
const SECTOR_MAX_STEP = 0.03;

export function createLapTracker(
  _curve: THREE.Curve<THREE.Vector3>,
  opts: LapTrackerOptions = {},
): LapTracker {
  const totalLaps = Math.max(1, opts.totalLaps ?? 3);
  const countdownSeconds = opts.countdownSeconds ?? 3;
  const readySeconds = opts.readySeconds ?? 0.8;
  const startT = opts.startT ?? 0;
  let noFinish = opts.noFinish ?? false;
  const cpSrc =
    opts.checkpoints ?? (_curve as unknown as { userData?: { checkpoints?: number[] } }).userData?.checkpoints ?? [];
  const checkpoints = cpSrc
    .map((c) => ((((c - startT) % 1) + 1) % 1)) // relative to the line
    .filter((c) => c > 0.005 && c < 0.995)
    .sort((a, b) => a - b);
  let sector = 0; // next checkpoint to cross
  let invalidLaps = 0;
  const listeners = new Map<LapEventType, Set<(e: LapEvent) => void>>();

  let countdownHeld = false;
  let state: RaceState = "countdown";
  let countdownLeft = readySeconds + countdownSeconds;
  /** Wall-clock mark for the 3-2-1. Null while held, so a pause does not burn the count. */
  let countdownMark: number | null = null;
  let countdownWall: number | null = null;
  let lastCount = -1;
  let prevT = startT;
  let progress = 0;
  let lapsDone = 0;
  let lapTime = 0;
  let raceTime = 0;
  const lapTimes: number[] = [];

  const emit = (e: LapEvent) => {
    const set = listeners.get(e.type);
    if (!set) return;
    for (const fn of set) {
      try {
        fn(e);
      } catch {
        /* listener errors must not stop the race loop */
      }
    }
  };

  const countdownValue = () => {
    if (state !== "countdown") return 0;
    if (countdownLeft > countdownSeconds) return -1;
    return Math.max(1, Math.ceil(countdownLeft));
  };

  const tracker: LapTracker = {
    get lap() {
      return Math.min(lapsDone + 1, totalLaps);
    },
    totalLaps,
    get raceState() {
      return state;
    },
    get lapTimes() {
      return lapTimes.slice();
    },
    get currentLapTime() {
      return lapTime;
    },
    get totalTime() {
      return raceTime;
    },
    get bestLap() {
      return lapTimes.length ? Math.min(...lapTimes) : null;
    },
    get countdownLeft() {
      return Math.max(0, countdownLeft);
    },
    get countdownValue() {
      return countdownValue();
    },
    get inputLocked() {
      return state !== "racing";
    },
    get progress() {
      return progress;
    },
    get lapsCompleted() {
      return lapsDone;
    },
    get noFinish() {
      return noFinish;
    },
    get sector() {
      return sector;
    },
    get checkpoints() {
      return checkpoints.map((c) => (c + startT) % 1);
    },
    get invalidLaps() {
      return invalidLaps;
    },
    setNoFinish(on) {
      noFinish = !!on;
    },
    holdCountdown(on) {
      countdownHeld = !!on;
      if (on) countdownMark = null;
      if (on) countdownWall = null;
    },
    update(dt, t, onTrack = true) {
      if (state === "countdown") {
        // Signed offset from the line (negative = still behind it). Crossing t=0
        // therefore starts the lap; it does not complete one.
        prevT = t;
        progress = wrapDelta(t - startT);
        if (countdownHeld) {
          countdownMark = null;
          countdownWall = null;
          return;
        }
        const nowMs = performance.now();
        if (countdownWall == null) countdownWall = nowMs;
        if (countdownMark == null) countdownMark = nowMs;
        let step = (nowMs - countdownMark) / 1000;
        countdownMark = nowMs;
        if (!(step > 0)) step = 0;
        const paused = typeof document !== "undefined" && document.hidden;
        if (paused) step = 0;
        else step = Math.min(step, 0.1);
        countdownLeft = Math.max(0, countdownLeft - step);
        const v = countdownValue();
        if (v > 0 && v !== lastCount) {
          lastCount = v;
          emit({ type: "countdown", value: v });
        }
        if (countdownLeft <= 0 || nowMs - countdownWall >= 6000) {
          state = "racing";
          emit({ type: "go" });
        }
        return;
      }
      if (state !== "racing") return;
      raceTime += dt;
      lapTime += dt;
      const step = wrapDelta(t - prevT);
      const before = progress - lapsDone; // lap-relative position before the step
      progress += step;
      prevT = t;
      // R3 T4 sectors: credit the next checkpoint on a small forward on-track step that crosses it;
      // backing over the last credited one un-credits it. Teleport-sized jumps (projection snapping
      // across the infield, respawns) never credit.
      if (checkpoints.length) {
        const after = before + step;
        if (step > 0 && step <= SECTOR_MAX_STEP && onTrack) {
          while (sector < checkpoints.length && before < checkpoints[sector]! && after >= checkpoints[sector]!) sector++;
        } else if (step < 0) {
          while (sector > 0 && after < checkpoints[sector - 1]! && before >= checkpoints[sector - 1]!) sector--;
        }
      }
      // Only forward crossings of a *new* lap count (backwards over the line
      // drives progress negative, so crossing forward again only returns to 0).
      while (progress >= lapsDone + 1 && state === "racing") {
        if (sector < checkpoints.length) {
          // R3 T4: skipped a sector (shortcut / projection jump) → this crossing does not count.
          progress -= 1;
          invalidLaps += 1;
          sector = 0;
          emit({ type: "missed" });
          break;
        }
        sector = 0;
        lapsDone += 1;
        lapTimes.push(lapTime);
        emit({ type: "lap", lap: lapsDone, lapTime, totalLaps });
        lapTime = 0;
        if (lapsDone >= totalLaps && !noFinish) {
          state = "finished";
          emit({
            type: "finish",
            totalTime: raceTime,
            bestLap: Math.min(...lapTimes),
            lapTimes: lapTimes.slice(),
          });
        } else if (lapsDone === totalLaps - 1) {
          emit({ type: "finalLap" });
        }
      }
    },
    on(type, fn) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      const wrapped = fn as (e: LapEvent) => void;
      set.add(wrapped);
      return () => set!.delete(wrapped);
    },
    reset() {
      state = "countdown";
      countdownLeft = readySeconds + countdownSeconds;
      countdownMark = null;
      countdownWall = null;
      lastCount = -1;
      prevT = startT;
      progress = 0;
      lapsDone = 0;
      lapTime = 0;
      raceTime = 0;
      lapTimes.length = 0;
      sector = 0;
      invalidLaps = 0;
    },
  };
  return tracker;
}

export const formatRaceTime = (s: number | null | undefined) => {
  if (s == null || !isFinite(s)) return "--:--.--";
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  return `${m}:${sec.toFixed(2).padStart(5, "0")}`;
};

// ---------------------------------------------------------------------------
// Shared road-edge query (Track Mesh respawn + Drive Feel off-road slowdown)
// ---------------------------------------------------------------------------

export type TrackEdgeInfo = {
  /** Signed horizontal distance from the centerline (+ = right of travel, same sign as spike3d `lateral`). */
  lateral: number;
  /** LOCAL road half width at `t` (curve.userData.halfWidthAt; ≈5.14–7.71 at baseHalfWidth 6.0). */
  halfWidth: number;
  /** |lateral| > halfWidth — "past the edge" (legal; Drive Feel slows the ship). */
  offRoad: boolean;
  /** |lateral| > halfWidth + LOST_MARGIN (R3 T4: wall 5.0 + 0.5): truly lost. Respawn also needs it held ≥ 0.5 s. */
  lost: boolean;
  /** Lap progress 0..1 of the nearest centerline point. */
  t: number;
  /** R3 T1, hinted calls only: nearest sample sat on the ±maxDt window boundary (see TrackEdgeOptions). */
  windowEdge?: boolean;
};

const EDGE_SAMPLES = 512;
type EdgeState = { px: Float32Array; pz: Float32Array; hw: Float32Array; halfWidth: number; hint: number };
let edgeState: EdgeState | null = null;
/** Past-the-edge slack before the ship counts as lost (respawn after RESPAWN_RULES.lostSeconds). */
// Drive Feel R3 D3: the free kart can sit on the 3 m off-road band (wall at hw + 3 = hull edge, centre ≤ hw + 1.83),
// so "lost" must lie beyond the band (1.5 fired after 1 s of legal band driving). Track Mesh T4 owns the final retune.
// R3 wall → 5.0 (OFFROAD_WALL_M): legal centre reaches hw + 5 − 1.17 (player hull half-span) = hw + 3.83, so 3.5 would
// false-fire; 5.5 sits past the wall (free kart can't get there; only teleports / legacy rail). Track Mesh T4 owns the retune.
// R3 T4 (Track Mesh, final): wall at OFFROAD_WALL_M = 5.0 → lost = beyond the wall (+0.5 m), i.e. only
// reachable by a teleport / clipping through the barrier, so the hold drops 1.0 → 0.5 s.
export const LOST_MARGIN = OFFROAD_WALL_M + 0.5;
/** Exact respawn thresholds (Track Mesh owns respawn; Drive Feel owns the off-road slowdown). */
export const RESPAWN_RULES = {
  /** |lateral| > halfWidth + lostMargin … */
  lostMargin: LOST_MARGIN,
  /** … continuously for this long (R3 T4: 0.5 s — past the wall is never legal). */
  lostSeconds: 0.5,
  /** Ship y below the LOCAL road surface (surfaceAt under the ship, R3 T2/T3) minus this → immediate. */
  fallBelow: 3,
  /** Horizontal distance from centerline beyond this → out of world, immediate. */
  worldBounds: 40,
  /** Net backward curve progress with |speed| > wrongWayMinSpeed for this long. */
  wrongWaySeconds: 6.0, // Drive Feel R3 D6 (Unity 2026-10-09): respawn after 6 s wrong-way (was 3.0); banner at 1 s is spike3d's
  wrongWayMinSpeed: 1.0,
  /** Speed after the drop-in, as a fraction of top speed. */
  respawnSpeedFrac: 0.4,
  fadeOut: 0.28,
  fadeIn: 0.4,
} as const;
/** Fallback half width before a track is configured (TRACK_RADIUS 1.35 * 3 / 2). */
const DEFAULT_HALF_WIDTH = (1.35 * 3.0) / 2;

/**
 * Register the curve + road width that `trackEdgeInfo` measures against. createSpikeTrack calls this.
 * Grok round v1: when the curve carries `userData.halfWidthAt(t)` (spikeCourses), the LOCAL
 * half width is used and `roadWidth` is only the fallback for plain curves.
 */
export function configureTrackEdge(curve: THREE.Curve<THREE.Vector3>, roadWidth: number): void {
  const px = new Float32Array(EDGE_SAMPLES);
  const pz = new Float32Array(EDGE_SAMPLES);
  const hw = new Float32Array(EDGE_SAMPLES);
  const hwAt = halfWidthAtOf(curve, roadWidth / 2);
  const v = new THREE.Vector3();
  for (let i = 0; i < EDGE_SAMPLES; i++) {
    curve.getPointAt(i / EDGE_SAMPLES, v);
    px[i] = v.x;
    pz[i] = v.z;
    hw[i] = hwAt(i / EDGE_SAMPLES);
  }
  edgeState = { px, pz, hw, halfWidth: roadWidth / 2, hint: -1 };
}

/** Local road half width at lap position t from the configured edge (fallback before configure). */
export function trackHalfWidthAt(t: number): number {
  const st = edgeState;
  if (!st) return DEFAULT_HALF_WIDTH;
  const f = (((t % 1) + 1) % 1) * EDGE_SAMPLES;
  const i = Math.floor(f) % EDGE_SAMPLES;
  const r = f - Math.floor(f);
  return st.hw[i]! + (st.hw[(i + 1) % EDGE_SAMPLES]! - st.hw[i]!) * r;
}

/**
 * R3 T1: options for a section-local projection (free-heading drive model).
 * - `hintT`: lap fraction the caller was at last frame (its own `tParam`). The search follows
 *   the local distance minimum from there and never leaves ±`maxDt`, so it can never jump to
 *   another road section (hairpin leg, Highway dent, Belt hook) or across the infield. Does NOT read or write the shared
 *   window hint, so 8 racers can call it without fighting over it.
 * - `maxDt`: half-window in lap fraction (default `EDGE_HINT_MAX_DT` = 0.02 ≈ 15 m).
 * - `out`: object to fill instead of allocating one (60 Hz hot path).
 */
export type TrackEdgeOptions = { hintT?: number; maxDt?: number; out?: TrackEdgeInfo };
/** Default ±window (lap fraction) for hinted projections: 0.02 ≈ 15 m on a 750 m lap (26 m/s ≈ 0.43 m/frame). */
export const EDGE_HINT_MAX_DT = 0.02;

/**
 * Shared road-edge query. Projects `pos` (world XZ) onto the closest centerline
 * segment. Uses a windowed search around the last hit (full scan on first call
 * or when the window result is far off), so it is cheap to call every frame.
 *
 * R3 T1: pass `{ hintT }` to search only near that lap position (see `TrackEdgeOptions`);
 * the result then also carries `windowEdge` (true = the nearest point sat on the window
 * boundary, i.e. pos moved further than maxDt in one call or is closer to another section).
 * Calling with just `pos` behaves exactly as before.
 */
export function trackEdgeInfo(pos: THREE.Vector3, opts?: TrackEdgeOptions): TrackEdgeInfo {
  const st = edgeState;
  const o = opts?.out;
  const hinted = opts !== undefined && typeof opts.hintT === "number" && Number.isFinite(opts.hintT);
  if (!st) {
    const r = o ?? ({} as TrackEdgeInfo);
    r.lateral = 0;
    r.halfWidth = DEFAULT_HALF_WIDTH;
    r.offRoad = false;
    r.lost = false;
    r.t = hinted ? ((opts!.hintT! % 1) + 1) % 1 : 0;
    if (hinted) r.windowEdge = false;
    return r;
  }
  const N = EDGE_SAMPLES;
  const { px, pz } = st;
  let best = 0;
  let bestD = Infinity;
  let bestK = 0;
  const scan = (from: number, to: number) => {
    for (let k = from; k <= to; k++) {
      const i = ((k % N) + N) % N;
      const dx = px[i]! - pos.x;
      const dz = pz[i]! - pos.z;
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = i;
        bestK = k;
      }
    }
  };
  let lo = 0;
  let hi = N - 1;
  if (hinted) {
    const h = ((opts!.hintT! % 1) + 1) % 1;
    const w = Math.max(1, Math.min(N >> 1, Math.ceil(Math.max(0, opts!.maxDt ?? EDGE_HINT_MAX_DT) * N)));
    const c = Math.round(h * N);
    lo = c - w;
    hi = c + w;
    // Follow the LOCAL distance minimum from the hint (not the window-wide minimum): the ship
    // moves < 1 m/frame, so its own section's foot point is always the nearest local minimum,
    // even when another section (hairpin leg, dent, hook) is globally closer.
    const d2 = (k: number) => {
      const i = ((k % N) + N) % N;
      const dx = px[i]! - pos.x;
      const dz = pz[i]! - pos.z;
      return dx * dx + dz * dz;
    };
    let k = c;
    let dk = d2(k);
    const dn = d2(k + 1);
    const dp = d2(k - 1);
    const dir = dn < dk && dn <= dp ? 1 : dp < dk ? -1 : 0;
    if (dir !== 0) {
      for (;;) {
        const kn = k + dir;
        if (kn < lo || kn > hi) break;
        const dd = d2(kn);
        if (dd >= dk) break;
        k = kn;
        dk = dd;
      }
    }
    best = ((k % N) + N) % N;
    bestK = k;
    bestD = dk;
  } else {
    if (st.hint >= 0) scan(st.hint - 32, st.hint + 32);
    if (st.hint < 0 || bestD > 36) {
      bestD = Infinity;
      scan(0, N - 1);
    }
    st.hint = best;
  }
  // refine on the better of the two adjacent segments (hinted: only segments inside the window)
  let bestLat = 0;
  let bestT = best / N;
  let bestSeg = Infinity;
  for (let q = 0; q < 2; q++) {
    const k = bestK - 1 + q;
    if (hinted && (k < lo || k + 1 > hi)) continue;
    const a = ((k % N) + N) % N;
    const b = (a + 1) % N;
    const ax = px[a]!;
    const az = pz[a]!;
    const sx = px[b]! - ax;
    const sz = pz[b]! - az;
    const len2 = sx * sx + sz * sz || 1e-9;
    const u = THREE.MathUtils.clamp(((pos.x - ax) * sx + (pos.z - az) * sz) / len2, 0, 1);
    const cx = ax + sx * u;
    const cz = az + sz * u;
    const dx = pos.x - cx;
    const dz = pos.z - cz;
    const d = dx * dx + dz * dz;
    if (d < bestSeg) {
      bestSeg = d;
      const len = Math.sqrt(len2);
      // right = tangent × up = (-tz, 0, tx)
      bestLat = (dx * -sz + dz * sx) / len;
      bestT = (a + u) / N;
    }
  }
  if (bestSeg === Infinity) {
    // hinted window of 1 sample on each side and best on the boundary: point-distance fallback
    bestLat = 0;
    bestT = best / N;
  }
  const t = ((bestT % 1) + 1) % 1;
  const a = Math.abs(bestLat);
  const hw = trackHalfWidthAt(t);
  const r = o ?? ({} as TrackEdgeInfo);
  r.lateral = bestLat;
  r.halfWidth = hw;
  r.offRoad = a > hw;
  r.lost = a > hw + LOST_MARGIN;
  r.t = t;
  if (hinted) r.windowEdge = bestK <= lo || bestK >= hi;
  return r;
}

// ---------------------------------------------------------------------------
// Spike track features (scene + DOM)
// ---------------------------------------------------------------------------

export type SpikeTrackOptions = {
  scene: THREE.Scene;
  curve: THREE.CatmullRomCurve3;
  /** Full road width (spike3d: TRACK_RADIUS * 3.0 ≈ 4.05). */
  roadWidth: number;
  /** Overlay host (spike3d container; must be position:relative). */
  container: HTMLElement;
  /** Existing HUD top row; lap plate is inserted before `hudBefore`. */
  hudRow?: HTMLElement;
  hudBefore?: HTMLElement | null;
  getTheme: () => SpikeThemeId;
  /** Course id, when the art theme (highway / olympus / belt) is not the course. Station uses it for its own barrier. */
  getCourse?: () => string;
  /** Drive Feel boost hook. Return true if the boost was granted. */
  onDash?: (panelIndex: number) => boolean;
  /** Only play countdown/lap sfx once audio was unlocked by a gesture. */
  canSfx?: () => boolean;
  lap?: LapTrackerOptions;
  /**
   * Draw Track Mesh's own lap plate / countdown / FINISH callouts + their sfx
   * (default true). Pass false when another HUD (Arcade HUD spikeHud.ts) reads
   * `lap` instead; the respawn fade is always drawn.
   */
  hud?: boolean;
  /** Player top speed; respawn drops in at RESPAWN_RULES.respawnSpeedFrac × this (default 26). */
  topSpeed?: number;
};

export type SpikeTrackFrame = {
  /** Player curve param 0..1. */
  t: number;
  /** Player lateral offset from centerline (+ = right of tangent). */
  lateral: number;
  speed: number;
  /** Player world Y (shipGroup.position.y). */
  y: number;
  accelHeld: boolean;
  /** Player world position (shipGroup.position). Respawn measures it with trackEdgeInfo. */
  pos?: THREE.Vector3;
  /** Tube or branch. Do not reproject this pose onto the green centerline. */
  guided?: boolean;
};

export type SpikeTrackResult = {
  /** Non-null on the single frame the ship should be teleported. */
  respawn: { t: number; lateral: number; speed: number } | null;
};

export type ShadowCasterOpts = {
  /** World size of the blob at base hover (default 1.6). */
  size?: number;
  /** Elongation along the travel direction (default 1.4). */
  stretch?: number;
  /** Height above road that counts as "resting" (default 0.55). */
  baseHover?: number;
  /** Shadow darkness 0..1 at rest (default 0.62). */
  strength?: number;
};

export type SpikeTrack = {
  lap: LapTracker;
  readonly inputLocked: boolean;
  readonly respawning: boolean;
  /** Last respawn: reason "lost" | "fell" | "bounds" | "wrongWay" | "manual", and curve t. */
  readonly lastRespawn: { reason: string; t: number } | null;
  /** Call once per frame after the ship/rivals are positioned. */
  update: (dt: number, frame: SpikeTrackFrame) => SpikeTrackResult;
  addShadowCaster: (obj: THREE.Object3D, opts?: ShadowCasterOpts) => () => void;
  /** Force a respawn (debug / HUD). */
  requestRespawn: (reason?: string, at?: { t: number; speed: number }) => void;
  restartRace: () => void;
  /** Debug: dash panel + landmark layout. */
  readonly layout: {
    dashPanels: { t: number; lateral: number }[];
    /** edgeClearance = footprint gap (m) to the local road edge; infield = placed inside the loop. */
    landmarks: Record<SpikeThemeId, { name: string; x: number; z: number; radius: number; edgeClearance?: number; infield?: boolean }[]>;
  };
  dispose: () => void;
};

const SAMPLE_COUNT = 512;
/** Infield landmarks keep their whole footprint at least this far from the road edge. */
const INFIELD_EDGE_CLEAR_M = 8;
/** Outside landmarks: footprint ≥ 8.5 m from the local road edge (Unity: ≥ 8 m everywhere). */
const OUTFIELD_EDGE_CLEAR_M = 8.5;
const UP = new THREE.Vector3(0, 1, 0);
const ROAD_DECAL_Y = 0.012; // strip road: surface at +0, curbs/centre at +0.003

const HUD_GOLD = "#d08a32";
const HUD_GOLD_SOFT = "#f4d48a";
const HUD_FG = "#fff6e4";
const HUD_MUTED = "#9a9388";
const HUD_PLATE_BG = "linear-gradient(165deg, #1a1c26 0%, #0c0d14 55%, #090a10 100%)";
const HUD_PLATE_SHADOW =
  "0 0 0 1px rgba(0,0,0,0.85), 0 6px 18px rgba(0,0,0,0.55), inset 0 1px 0 rgba(244,212,138,0.12)";
const HUD_OUTLINE =
  "0 0 3px #000, 3px 3px 0 #000, -3px 3px 0 #000, 3px -3px 0 #000, -3px -3px 0 #000, 0 4px 0 #000, 0 8px 22px rgba(0,0,0,0.65)";
const HUD_FONT = '"Segoe UI", "Trebuchet MS", system-ui, sans-serif';
const HUD_MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

/**
 * `right` stays HORIZONTAL (tan × worldUp; projections / lateral / yaw). R3 T3: `bRight` / `bUp`
 * are the banked surface frame (spikeCourses frameAt) for placing things ON the road.
 */
type Sample = { p: THREE.Vector3; tan: THREE.Vector3; right: THREE.Vector3; bRight: THREE.Vector3; bUp: THREE.Vector3 };

export function createSpikeTrack(opts: SpikeTrackOptions): SpikeTrack {
  const { scene, curve, container } = opts;
  /** Local half width along the lap (spikeCourses halfWidthAt; constant fallback). */
  const hwAt: HalfWidthAt = halfWidthAtOf(curve, opts.roadWidth / 2);
  /** Widest point of the lap — conservative clearance for things that don't know their t. */
  let maxHalfWidth = 0;
  for (let i = 0; i < 256; i++) maxHalfWidth = Math.max(maxHalfWidth, hwAt(i / 256));
  const halfWidth = hwAt(0); // start/finish line (gate + checker span this)
  const R = RESPAWN_RULES;
  const respawnSpeed = (opts.topSpeed ?? 26) * R.respawnSpeedFrac;
  const trackLength = curve.getLength();
  const ownHud = opts.hud !== false;
  const canSfx = () => ownHud && (opts.canSfx ? opts.canSfx() : false);
  configureTrackEdge(curve, opts.roadWidth);

  const root = new THREE.Group();
  root.name = "spikeTrackFeatures";
  scene.add(root);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const g = <T extends THREE.BufferGeometry>(x: T) => (geos.push(x), x);
  const m = <T extends THREE.Material>(x: T) => (mats.push(x), x);
  const tx = <T extends THREE.Texture>(x: T) => (texs.push(x), x);

  // --- dense curve samples (nearest-point, road height, layout) ---
  const samples: Sample[] = [];
  const frameAt = frameAtOf(curve);
  const surfaceAt = surfaceAtOf(curve);
  const _fr = newTrackFrame();
  const _ss0 = newSurfaceSample();
  let minY = Infinity;
  const bbox = new THREE.Box3();
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const t = i / SAMPLE_COUNT;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(tan, UP);
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    else right.normalize();
    frameAt(t, _fr);
    samples.push({ p, tan, right, bRight: _fr.right.clone(), bUp: _fr.up.clone() });
    minY = Math.min(minY, p.y);
    bbox.expandByPoint(p);
  }
  const centroid = bbox.getCenter(new THREE.Vector3());
  const sampleHw = samples.map((_, i) => hwAt(i / SAMPLE_COUNT));
  centroid.y = 0;

  const nearestSample = (x: number, z: number, hint = -1, window = 40) => {
    let best = 0;
    let bestD = Infinity;
    const scan = (i: number) => {
      const s = samples[(i + SAMPLE_COUNT) % SAMPLE_COUNT]!;
      const dx = s.p.x - x;
      const dz = s.p.z - z;
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = (i + SAMPLE_COUNT) % SAMPLE_COUNT;
      }
    };
    if (hint >= 0) for (let k = -window; k <= window; k++) scan(hint + k);
    else for (let i = 0; i < SAMPLE_COUNT; i++) scan(i);
    return { index: best, dist: Math.sqrt(bestD) };
  };

  /** Distance (m) from (x, z) to the nearest LOCAL road edge (negative = on the road). */
  const distToRoadEdge = (x: number, z: number) => {
    // nearest centerline sample isn't always the nearest edge on a varying width;
    // take the min of (dist − local half width) over all samples.
    let best = Infinity;
    for (let i = 0; i < SAMPLE_COUNT; i++) {
      const sp = samples[i]!.p;
      const d = Math.hypot(sp.x - x, sp.z - z) - sampleHw[i]!;
      if (d < best) best = d;
    }
    return best;
  };

  /** Build a flat quad strip hugging the curve from t0 over `len` world units. */
  const roadStrip = (
    tCenter: number,
    len: number,
    width: number | ((t: number) => number),
    lateral: number,
    lift: number,
    segs = 4,
  ) => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    const dt = len / trackLength;
    const p = new THREE.Vector3();
    const tan = new THREE.Vector3();
    const r = new THREE.Vector3();
    for (let i = 0; i <= segs; i++) {
      const f = i / segs;
      const t = (((tCenter - dt / 2 + dt * f) % 1) + 1) % 1;
      // R3 T3: banked frame (right tilts with the road; lift along the banked up).
      frameAt(t, _fr);
      p.copy(_fr.pos);
      r.copy(_fr.right);
      tan.copy(_fr.up);
      const wAt = typeof width === "function" ? width(t) : width;
      for (const side of [-1, 1]) {
        const off = lateral + (side * wAt) / 2;
        positions.push(p.x + r.x * off + tan.x * lift, p.y + r.y * off + tan.y * lift, p.z + r.z * off + tan.z * lift);
        uvs.push(side < 0 ? 0 : 1, f);
      }
      if (i < segs) {
        const a = i * 2;
        // CCW seen from above (+Y normal): (R−L)×(fwd) = right×tan = +up
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  };

  /** Place a geometry in the curve frame at t (x = right, y = up, z = -tangent). */
  const curveFrameMatrix = (t: number, lateral = 0, lift = 0) => {
    const s = samples[Math.round(t * SAMPLE_COUNT) % SAMPLE_COUNT]!;
    const back = s.tan.clone().negate();
    // R3 T3: banked basis (x = banked right, y = banked up) — identical to before on level, unbanked road.
    const mtx = new THREE.Matrix4().makeBasis(s.bRight, s.bUp, back);
    mtx.setPosition(
      s.p.x + s.bRight.x * lateral + s.bUp.x * lift,
      s.p.y + s.bRight.y * lateral + s.bUp.y * lift,
      s.p.z + s.bRight.z * lateral + s.bUp.z * lift,
    );
    return mtx;
  };

  const canvasTex = (w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, srgb = true) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d")!;
    draw(ctx);
    const t = tx(new THREE.CanvasTexture(c));
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };

  // =========================================================================
  // 1. Start / finish: painted line, numbered grid, gantry + countdown lights
  // =========================================================================
  const gate = new THREE.Group();
  gate.name = "startFinishGate";
  root.add(gate);

  type StartHue = { dark: string; mid: string; ink: string; glow: string; lamp: number };
  const START_HUES: Record<string, StartHue> = {
    station: { dark: "#161820", mid: "#c4922a", ink: "#141208", glow: "#efc15a", lamp: 0xffb648 },
    io: { dark: "#1a120c", mid: "#c4842a", ink: "#140e08", glow: "#efb44a", lamp: 0xffa030 },
    europa: { dark: "#10181c", mid: "#1e7a8c", ink: "#061014", glow: "#3aa8b8", lamp: 0x2eb8c8 },
    tranquility: { dark: "#16140e", mid: "#b8923a", ink: "#120e08", glow: "#e8c868", lamp: 0xe8c060 },
    valles: { dark: "#1a120c", mid: "#c46a28", ink: "#140c08", glow: "#ef9a3a", lamp: 0xff8a28 },
    saturn: { dark: "#16140c", mid: "#c4922a", ink: "#121008", glow: "#efc15a", lamp: 0xffb648 },
    hyperlane: { dark: "#0e161a", mid: "#196882", ink: "#060c10", glow: "#2ea8c0", lamp: 0x2eb8c8 },
    horizon: { dark: "#16120c", mid: "#b88632", ink: "#120e08", glow: "#e8b45a", lamp: 0xe8a848 },
    starbridge: { dark: "#141018", mid: "#8a3d7a", ink: "#0c0810", glow: "#d868b0", lamp: 0xd860b8 },
    ceres: { dark: "#16140c", mid: "#b8862e", ink: "#121008", glow: "#e8b44a", lamp: 0xe8a838 },
    comet: { dark: "#10181c", mid: "#1e7a8c", ink: "#061014", glow: "#3aa8b8", lamp: 0x2eb8c8 },
    vesta: { dark: "#16120c", mid: "#c49228", ink: "#120e08", glow: "#efc050", lamp: 0xffb040 },
    highway: { dark: "#16161c", mid: "#c44a1e", ink: "#120806", glow: "#e89828", lamp: 0xff7a1a },
    olympus: { dark: "#161410", mid: "#2457b8", ink: "#0c1018", glow: "#d9a530", lamp: 0xd9a530 },
    belt: { dark: "#120c1c", mid: "#5a38a8", ink: "#0a0614", glow: "#2ad0d8", lamp: 0x2ad8e0 },
  };
  const courseId = (opts.getCourse?.() ?? opts.getTheme() ?? "highway").toLowerCase();
  const hue = START_HUES[courseId] ?? START_HUES[opts.getTheme()] ?? START_HUES.highway!;

  // Painted stripe: full local width, follows slope and curve, no white.
  const lineTex = canvasTex(1024, 256, (ctx) => {
    const W = 1024, H = 256;
    ctx.fillStyle = hue.dark;
    ctx.fillRect(0, 0, W, H);
    const cols = 24, rows = 5;
    const cw = W / cols, ch = H / rows;
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        ctx.fillStyle = (x + y) % 2 ? hue.dark : hue.mid;
        ctx.fillRect(x * cw, y * ch, cw + 0.5, ch + 0.5);
      }
    ctx.fillStyle = hue.glow;
    ctx.fillRect(0, 0, W, 14);
    ctx.fillRect(0, H - 14, W, 14);
  });
  const lineW = (t: number) => Math.max(2, hwAt(t) * 2);
  const strip = new THREE.Mesh(
    g(roadStrip(0, 3.6, lineW, 0, ROAD_DECAL_Y + 0.035, 16)),
    m(
      new THREE.MeshBasicMaterial({
        map: lineTex,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    ),
  );
  strip.name = "gateCheckerStrip";
  strip.renderOrder = 2;
  gate.add(strip);

  // Numbered Mario Kart-style boxes, one per grid slot, seated on the road.
  const GRID_N = 9;
  const boxDepth = Math.min(2.7, RIVAL_KNOBS.GRID_GAP_M * 0.78);
  const boxTexFor = (n: number) =>
    canvasTex(1024, 320, (ctx) => {
      const W = 1024, H = 320;
      ctx.fillStyle = hue.ink;
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = hue.mid;
      ctx.lineWidth = 10;
      ctx.strokeRect(8, 8, W - 16, H - 16);
      ctx.strokeStyle = hue.glow;
      ctx.lineWidth = 3;
      ctx.strokeRect(18, 18, W - 36, H - 36);
      // Number sits toward v=1 (front of the box, facing the line).
      ctx.fillStyle = hue.glow;
      ctx.font = "900 168px 'Segoe UI', 'Trebuchet MS', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 12;
      ctx.strokeStyle = hue.ink;
      ctx.strokeText(String(n), W / 2, 108);
      ctx.fillText(String(n), W / 2, 108);
    });
  const gridGroup = new THREE.Group();
  gridGroup.name = "startGridBoxes";
  const plateGroup = new THREE.Group();
  plateGroup.name = "startGridPlates";
  const plateTexFor = (n: number) =>
    canvasTex(256, 256, (ctx) => {
      const W = 256, H = 256;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = hue.ink;
      ctx.beginPath();
      const round = (ctx as CanvasRenderingContext2D & { roundRect?: (x: number, y: number, w: number, h: number, r: number) => void }).roundRect;
      if (round) {
        round.call(ctx, 28, 20, W - 56, H - 40, 22);
        ctx.fill();
        ctx.strokeStyle = hue.glow;
        ctx.lineWidth = 12;
        ctx.beginPath();
        round.call(ctx, 28, 20, W - 56, H - 40, 22);
        ctx.stroke();
      } else {
        ctx.fillRect(28, 20, W - 56, H - 40);
        ctx.strokeStyle = hue.glow;
        ctx.lineWidth = 12;
        ctx.strokeRect(28, 20, W - 56, H - 40);
      }
      ctx.fillStyle = hue.glow;
      ctx.font = "bold 168px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 12;
      ctx.strokeStyle = hue.ink;
      ctx.strokeText(String(n), W / 2, H / 2 + 8);
      ctx.fillText(String(n), W / 2, H / 2 + 8);
    });
  for (let slot = 0; slot < GRID_N; slot++) {
    const pose = gridSlot(slot, trackLength, hwAt, false);
    const h = hwAt(pose.t);
    const boxW = Math.min(h * 0.62, Math.max(3.4, 0.34 * h * 2 - 1.6));
    const mesh = new THREE.Mesh(
      g(roadStrip(pose.t, boxDepth, boxW, pose.lateral, ROAD_DECAL_Y + 0.04, 6)),
      m(
        new THREE.MeshBasicMaterial({
          map: boxTexFor(slot + 1),
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        }),
      ),
    );
    mesh.name = `gridBox-${slot + 1}`;
    mesh.renderOrder = 3;
    gridGroup.add(mesh);
    // Upright plate at the front of the stall, facing the chase cam (local +Z = -tangent).
    const plate = new THREE.Mesh(
      g(new THREE.PlaneGeometry(1.15, 0.95)),
      m(new THREE.MeshBasicMaterial({ map: plateTexFor(slot + 1), transparent: true, depthWrite: false, side: THREE.DoubleSide })),
    );
    plate.name = `gridPlate-${slot + 1}`;
    plate.renderOrder = 4;
    const frontBack = Math.max(0.8, pose.backM - boxDepth * 0.42);
    const frontT = (((-frontBack / trackLength) % 1) + 1) % 1;
    plate.applyMatrix4(curveFrameMatrix(frontT, pose.lateral, 0.62));
    plateGroup.add(plate);
  }
  gate.add(gridGroup);
  gate.add(plateGroup);

  // Grounded start gantry: legs just outside the asphalt, sign low enough for the chase cam,
  // countdown lights under the beam facing the grid. Signage is one short word per face.
  {
    const wScale = Math.max(1, Math.min(1.35, halfWidth / 8));
    const legW = 0.85 * wScale;
    const legD = 1.05 * wScale;
    const legInner = halfWidth + 1.15;
    const legX = legInner + legW / 2;
    const signBottom = 4.85;
    const signH = 1.7;
    const beamTop = signBottom + signH + 0.36;
    const sink = 1.6;
    const footY = (side: number) => surfaceAt(0, side * legX, _ss0).y - samples[0]!.p.y;
    const bodyGeos: THREE.BufferGeometry[] = [];
    const trimGeos: THREE.BufferGeometry[] = [];
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, list: THREE.BufferGeometry[]) => {
      const bg = new THREE.BoxGeometry(w, h, d);
      bg.translate(x, y, z);
      list.push(bg);
    };
    for (const side of [-1, 1]) {
      const x = side * legX;
      const fy = footY(side);
      const legH = beamTop - fy + sink;
      box(legW, legH, legD, x, beamTop - legH / 2, 0, bodyGeos);
      box(legW + 0.7, 0.55 + sink, legD + 0.7, x, fy + (0.55 - sink) / 2, 0, bodyGeos);
      box(legW + 0.36, 0.5, legD + 0.36, x, fy + 0.8, 0, bodyGeos);
      box(0.22, 2.8, 0.08, x, fy + 2.6, legD / 2 + 0.01, trimGeos);
      box(0.22, 2.8, 0.08, x, fy + 2.6, -legD / 2 - 0.01, trimGeos);
      box(legW + 0.4, 0.12, legD + 0.4, x, fy + 1.08, 0, trimGeos);
    }
    const span = legX * 2 + legW;
    box(span, signH + 0.42, 0.62, 0, signBottom + (signH + 0.42) / 2, 0, bodyGeos);
    box(span + 0.3, 0.26, 0.86, 0, beamTop + 0.13, 0, bodyGeos);
    box(span - 0.1, 0.09, 0.66, 0, signBottom + 0.03, 0, trimGeos);
    box(span + 0.32, 0.07, 0.88, 0, beamTop + 0.27, 0, trimGeos);
    // Light bar hood under the beam, facing the grid (+Z in the local frame).
    box(5.2, 0.18, 0.7, 0, signBottom - 0.28, 0.36, bodyGeos);
    box(5.3, 0.06, 0.74, 0, signBottom - 0.16, 0.36, trimGeos);
    for (const lx of [-1.55, 0, 1.55]) {
      box(0.82, 0.82, 0.28, lx, signBottom - 0.95, 0.68, bodyGeos);
      box(0.88, 0.88, 0.05, lx, signBottom - 0.95, 0.84, trimGeos);
    }

    const bodyMat = m(new THREE.MeshStandardMaterial({ color: 0x1b1e27, roughness: 0.5, metalness: 0.65 }));
    const trimMat = m(new THREE.MeshBasicMaterial({ color: hue.lamp }));
    const posts = new THREE.Mesh(g(mergeGeometries(bodyGeos)!), bodyMat);
    posts.name = "gateGantry";
    const trims = new THREE.Mesh(g(mergeGeometries(trimGeos)!), trimMat);
    trims.name = "gateGantryTrim";
    bodyGeos.concat(trimGeos).forEach((x) => x.dispose());

    const signW = Math.max(6, legInner * 2 - 0.35);
    const signPx = Math.min(4096, Math.round((176 * signW) / signH / 16) * 16);
    const makeSignTex = (word: string) =>
      canvasTex(signPx, 176, (ctx) => {
        ctx.fillStyle = hue.ink;
        ctx.fillRect(0, 0, signPx, 176);
        const sq = 16;
        for (let y = 0; y < 2; y++)
          for (let x = 0; x < signPx / sq; x++) {
            ctx.fillStyle = (x + y) % 2 ? hue.dark : hue.mid;
            ctx.fillRect(x * sq, y * sq, sq, sq);
            ctx.fillRect(x * sq, 176 - (2 - y) * sq, sq, sq);
          }
        ctx.fillStyle = hue.glow;
        ctx.font = "900 96px 'Segoe UI', 'Trebuchet MS', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineWidth = 12;
        ctx.strokeStyle = "#000";
        ctx.strokeText(word, signPx / 2, 90);
        ctx.fillText(word, signPx / 2, 90);
      });
    const frontGeo = new THREE.PlaneGeometry(signW, signH);
    frontGeo.translate(0, signBottom + 0.21 + signH / 2, 0.315);
    const backGeo = new THREE.PlaneGeometry(signW, signH);
    backGeo.rotateY(Math.PI);
    backGeo.translate(0, signBottom + 0.21 + signH / 2, -0.315);
    const signFront = new THREE.Mesh(g(frontGeo), m(new THREE.MeshBasicMaterial({ map: makeSignTex("START") })));
    signFront.name = "gateSignStart";
    const signBack = new THREE.Mesh(g(backGeo), m(new THREE.MeshBasicMaterial({ map: makeSignTex("FINISH") })));
    signBack.name = "gateSignFinish";

    const lightGroup = new THREE.Group();
    lightGroup.name = "gateCountLights";
    const lampOff = 0x2a2218;
    const lampRed = 0xff2a22;
    const lampGreen = 0x2cb84a;
    const lampMats: THREE.MeshBasicMaterial[] = [];
    const lampXs = [-1.55, 0, 1.55];
    const lampY = signBottom - 0.95;
    const lampZ = 1.08;
    for (let i = 0; i < 3; i++) {
      const mat = m(new THREE.MeshBasicMaterial({ color: lampOff, toneMapped: false }));
      lampMats.push(mat);
      const bulb = new THREE.Mesh(g(new THREE.CircleGeometry(0.38, 24)), mat);
      bulb.position.set(lampXs[i]!, lampY, lampZ);
      bulb.name = `gateLamp-${i}`;
      const halo = new THREE.Mesh(
        g(new THREE.CircleGeometry(0.52, 24)),
        m(new THREE.MeshBasicMaterial({ color: lampOff, toneMapped: false, transparent: true, opacity: 0.45, depthWrite: false })),
      );
      halo.position.set(lampXs[i]!, lampY, lampZ - 0.02);
      halo.userData.haloOf = i;
      lightGroup.add(halo);
      lightGroup.add(bulb);
    }
    const syncStartLights = () => {
      const state = lap.raceState;
      const v = lap.countdownValue;
      let nRed = 0;
      let green = false;
      if (state === "countdown") {
        if (v >= 3) nRed = 1;
        else if (v === 2) nRed = 2;
        else if (v === 1) nRed = 3;
      } else if (state === "racing" && lap.totalTime < 1.8) {
        green = true;
      }
      for (let i = 0; i < lampMats.length; i++) {
        const mat = lampMats[i]!;
        const col = green ? lampGreen : i < nRed ? lampRed : lampOff;
        mat.color.setHex(col);
      }
      lightGroup.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || mesh.userData.haloOf == null) return;
        const i = mesh.userData.haloOf as number;
        const mat = mesh.material as THREE.MeshBasicMaterial;
        const col = green ? lampGreen : i < nRed ? lampRed : lampOff;
        mat.color.setHex(col);
        mat.opacity = green || i < nRed ? 0.55 : 0.2;
      });
    };
    (gate.userData as { syncStartLights?: () => void }).syncStartLights = syncStartLights;

    gate.add(posts, trims, signFront, signBack, lightGroup);
    gate.userData.local = true;
    gate.userData.gantry = {
      legX, legInner, legW, legOuter: legX + legW / 2, span, signW, signBottom, signTop: signBottom + 0.21 + signH, beamTop,
      sinkBelowRoad: sink, wallM: OFFROAD_WALL_M, footY: [footY(-1), footY(1)],
    };
  }
  {
    const mtx = curveFrameMatrix(0, 0, 0);
    for (const child of gate.children) {
      if (child.name === "gateCheckerStrip" || child.name === "startGridBoxes" || child.name === "startGridPlates") continue;
      child.applyMatrix4(mtx);
    }
  }

  // =========================================================================
  // HUD: lap plate (inside existing HUD row) + center callouts + fade
  // =========================================================================
  const domOwned: HTMLElement[] = [];
  const lapPlate = document.createElement("div");
  Object.assign(lapPlate.style, {
    background: HUD_PLATE_BG,
    border: `3px solid ${HUD_GOLD}`,
    borderRadius: "6px",
    boxShadow: HUD_PLATE_SHADOW,
    color: HUD_FG,
    fontFamily: HUD_FONT,
    pointerEvents: "none",
    minWidth: "7rem",
    padding: "0.45rem 0.8rem 0.5rem",
    textAlign: "center",
  } as CSSStyleDeclaration);
  lapPlate.setAttribute("data-spike-lap", "1");
  const lapMain = document.createElement("p");
  Object.assign(lapMain.style, {
    margin: "0",
    fontSize: "clamp(1.15rem, 3.2vw, 1.55rem)",
    fontWeight: "800",
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    lineHeight: "0.95",
    color: HUD_FG,
    textShadow: "0 0 2px #000, 2px 2px 0 #000, -2px 2px 0 #000, 0 3px 10px rgba(0,0,0,0.75)",
  } as CSSStyleDeclaration);
  const lapTimeEl = document.createElement("p");
  Object.assign(lapTimeEl.style, {
    margin: "0.3rem 0 0",
    fontFamily: HUD_MONO,
    fontSize: "0.78rem",
    fontWeight: "700",
    fontVariantNumeric: "tabular-nums",
    color: HUD_GOLD_SOFT,
    textShadow: "0 1px 0 #000",
  } as CSSStyleDeclaration);
  const lapBestEl = document.createElement("p");
  Object.assign(lapBestEl.style, {
    margin: "0.15rem 0 0",
    fontSize: "0.58rem",
    fontWeight: "700",
    letterSpacing: "0.14em",
    textTransform: "uppercase",
    color: HUD_MUTED,
  } as CSSStyleDeclaration);
  lapPlate.append(lapMain, lapTimeEl, lapBestEl);
  if (opts.hudRow) {
    if (opts.hudBefore && opts.hudBefore.parentElement === opts.hudRow)
      opts.hudRow.insertBefore(lapPlate, opts.hudBefore);
    else opts.hudRow.appendChild(lapPlate);
  } else {
    // Default: left column, directly under the existing theme plate (top-centre is
    // taken by Item Juice's item slot, top-right by speed/boost).
    Object.assign(lapPlate.style, {
      position: "absolute",
      top: "calc(max(4.5vh, max(1.15rem, env(safe-area-inset-top))) + 5.4rem)",
      left: "max(4.5vw, max(1.15rem, env(safe-area-inset-left)))",
      zIndex: "3",
      textAlign: "left",
    } as CSSStyleDeclaration);
    container.appendChild(lapPlate);
  }
  domOwned.push(lapPlate);
  if (!ownHud) lapPlate.style.display = "none";

  const callout = document.createElement("div");
  Object.assign(callout.style, {
    position: "absolute",
    left: "50%",
    top: "30%",
    transform: "translate(-50%, -50%) scale(1)",
    zIndex: "4",
    pointerEvents: "none",
    fontFamily: HUD_FONT,
    fontSize: "clamp(3rem, 12vw, 6.5rem)",
    fontWeight: "900",
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    color: HUD_GOLD_SOFT,
    textShadow: HUD_OUTLINE,
    whiteSpace: "nowrap",
    opacity: "0",
    transition: "opacity 0.15s ease-out",
  } as CSSStyleDeclaration);
  callout.style.setProperty("-webkit-text-stroke", "2px #0a0b10");
  callout.setAttribute("data-spike-callout", "1");
  if (!ownHud) callout.style.visibility = "hidden";
  container.appendChild(callout);
  domOwned.push(callout);

  const results = document.createElement("div");
  Object.assign(results.style, {
    position: "absolute",
    left: "50%",
    top: "calc(30% + clamp(3rem, 9vw, 5rem))",
    transform: "translateX(-50%)",
    zIndex: "4",
    pointerEvents: "none",
    background: HUD_PLATE_BG,
    border: `3px solid ${HUD_GOLD}`,
    borderRadius: "6px",
    boxShadow: HUD_PLATE_SHADOW,
    color: HUD_FG,
    fontFamily: HUD_MONO,
    fontSize: "clamp(0.8rem, 2.4vw, 1.05rem)",
    fontWeight: "800",
    letterSpacing: "0.06em",
    padding: "0.5rem 1rem",
    whiteSpace: "nowrap",
    display: "none",
  } as CSSStyleDeclaration);
  results.setAttribute("data-spike-results", "1");
  container.appendChild(results);
  domOwned.push(results);

  const fade = document.createElement("div");
  Object.assign(fade.style, {
    position: "absolute",
    inset: "0",
    zIndex: "1",
    pointerEvents: "none",
    background: "#05060a",
    opacity: "0",
  } as CSSStyleDeclaration);
  container.appendChild(fade);
  domOwned.push(fade);

  let calloutTimer = 0;
  let calloutPulse = 0;
  const showCallout = (text: string, color: string, hold: number) => {
    callout.textContent = text;
    callout.style.color = color;
    callout.style.opacity = "1";
    calloutTimer = hold;
    calloutPulse = 1;
  };

  // =========================================================================
  // Lap tracker wiring
  // =========================================================================
  const lap = createLapTracker(curve, opts.lap);
  const unsubs: (() => void)[] = [];
  unsubs.push(
    lap.on("countdown", (e) => {
      showCallout(String(e.value), HUD_FG, 0.95);
      if (canSfx()) Sfx.sfxCountdown();
    }),
    lap.on("go", () => {
      showCallout("GO!", "#7ef0a0", 0.85);
      if (canSfx()) Sfx.sfxGo();
    }),
    lap.on("lap", (e) => {
      if (e.lap < e.totalLaps) {
        showCallout(`LAP ${e.lap + 1}/${e.totalLaps}`, HUD_FG, 1.1);
        if (canSfx()) Sfx.sfxLap();
      }
    }),
    lap.on("finalLap", () => {
      // Overrides the LAP n/N callout on the same frame.
      showCallout("FINAL LAP!", "#ff9a3a", 1.6);
      lapPlate.style.borderColor = "#ff9a3a";
    }),
    lap.on("finish", (e) => {
      showCallout("FINISH", HUD_GOLD_SOFT, Infinity);
      results.textContent = `TOTAL ${formatRaceTime(e.totalTime)}  ·  BEST LAP ${formatRaceTime(e.bestLap)}`;
      if (ownHud) results.style.display = "block";
      lapPlate.style.borderColor = HUD_GOLD_SOFT;
      if (canSfx()) Sfx.sfxFinish();
    }),
    lap.on("missed", () => {
      showCallout("MISSED GATE", "#ff9a3a", 1.4);
    }),
  );
  // READY hold
  showCallout("READY", HUD_GOLD_SOFT, (opts.lap?.readySeconds ?? 0.8) + 0.05);

  const updateLapHud = () => {
    lapMain.textContent = `LAP ${lap.lap}/${lap.totalLaps}`;
    const st = lap.raceState;
    lapTimeEl.textContent =
      st === "finished" ? formatRaceTime(lap.totalTime) : formatRaceTime(lap.currentLapTime);
    const best = lap.bestLap;
    lapBestEl.textContent =
      st === "finished" ? "Finished" : best != null ? `Best ${formatRaceTime(best)}` : st === "countdown" ? "Get ready" : "Lap time";
  };
  updateLapHud();

  // =========================================================================
  // 2. Respawn
  // =========================================================================
  type RespawnPhase = "none" | "out" | "in";
  let respawnPhase: RespawnPhase = "none";
  let respawnTimer = 0;
  let respawnPending = false;
  let lastRespawn: { reason: string; t: number } | null = null;
  let lostTimer = 0;
  let wrongWayTimer = 0;
  let prevT: number | null = null;
  let lastRespawnReason = "";
  const FADE_OUT = R.fadeOut;
  const FADE_IN = R.fadeIn;
  let respawnAt: { t: number; speed: number } | null = null;
  const beginRespawn = (reason: string, at?: { t: number; speed: number }) => {
    if (respawnPhase !== "none" || lap.raceState === "finished") return;
    respawnPhase = "out";
    respawnTimer = 0;
    lastRespawnReason = reason;
    respawnAt = at ?? null;
    lostTimer = 0;
    wrongWayTimer = 0;
  };

  // =========================================================================
  // 3. Blob shadows (one InstancedMesh, multiply-blended so tint→white = fade)
  // =========================================================================
  const MAX_SHADOWS = 24;
  const shadowTex = canvasTex(
    128,
    128,
    (ctx) => {
      const grd = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      grd.addColorStop(0, "rgb(0,0,0)");
      grd.addColorStop(0.35, "rgb(40,40,48)");
      grd.addColorStop(0.7, "rgb(170,170,178)");
      grd.addColorStop(1, "rgb(255,255,255)");
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, 128, 128);
    },
    false,
  );
  const shadowGeo = g(new THREE.PlaneGeometry(1, 1));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = m(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      color: 0xffffff,
      transparent: true,
      premultipliedAlpha: true,
      blending: THREE.MultiplyBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }),
  );
  const shadows = new THREE.InstancedMesh(shadowGeo, shadowMat, MAX_SHADOWS);
  shadows.name = "blobShadows";
  shadows.frustumCulled = false;
  shadows.renderOrder = 3;
  shadows.count = 0;
  shadows.setColorAt(0, new THREE.Color(1, 1, 1));
  root.add(shadows);
  type Caster = { obj: THREE.Object3D; hint: number; o: Required<ShadowCasterOpts> };
  const casters: Caster[] = [];
  const _wp = new THREE.Vector3();
  const _sm = new THREE.Matrix4();
  const _sq = new THREE.Quaternion();
  const _ss = new THREE.Vector3();
  const _sp = new THREE.Vector3();
  const _sc = new THREE.Color();
  const _yawM = new THREE.Matrix4();

  const updateShadows = () => {
    let n = 0;
    for (const c of casters) {
      if (n >= MAX_SHADOWS) break;
      if (!c.obj.parent || !c.obj.visible) continue;
      c.obj.getWorldPosition(_wp);
      const near = nearestSample(_wp.x, _wp.z, c.hint, c.hint >= 0 ? 24 : 0);
      c.hint = near.index;
      const s = samples[near.index]!;
      if (near.dist > hwAt(near.index / SAMPLE_COUNT) + 3) continue; // way off-road → no road plane under it
      // R3 T2/T3: road height under the caster (banked + sloped), not the centreline y.
      const latS = (_wp.x - s.p.x) * s.right.x + (_wp.z - s.p.z) * s.right.z;
      const roadY = surfaceAt(near.index / SAMPLE_COUNT, latS, _ss0).y;
      const extra = Math.max(0, _wp.y - roadY - c.o.baseHover);
      const k = THREE.MathUtils.clamp(1 - extra * 0.35, 0.35, 1);
      const strength = c.o.strength * THREE.MathUtils.clamp(1 - extra * 0.45, 0.1, 1);
      _sp.set(_wp.x, roadY + ROAD_DECAL_Y + 0.004, _wp.z);
      _yawM.makeBasis(s.bRight, s.bUp, s.tan.clone().negate());
      _sq.setFromRotationMatrix(_yawM);
      _ss.set(c.o.size * k, 1, c.o.size * c.o.stretch * k);
      _sm.compose(_sp, _sq, _ss);
      shadows.setMatrixAt(n, _sm);
      // multiply: white = no darkening; lerp tint toward white to fade.
      // Output is sRGB-encoded before the multiply blend, so pre-linearise the
      // darkness (display multiplier = 1 - strength at the blob centre).
      const v = Math.pow(1 - strength, 2.2);
      shadows.setColorAt(n, _sc.setRGB(v, v, v));
      // (texture is black→white; final = tex*tint, so center darkness = v)
      n++;
    }
    shadows.count = n;
    shadows.instanceMatrix.needsUpdate = true;
    if (shadows.instanceColor) shadows.instanceColor.needsUpdate = true;
  };
  // MeshBasic multiplies map by instance color; to fade toward white we need
  // tex + (1-tex)*v, i.e. mix(tex, 1, v). Patch the shader once (tiny chunk edit).
  shadowMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#if defined( USE_INSTANCING_COLOR ) || defined( USE_COLOR )
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3(1.0), vColor );
      #endif`,
    );
  };

  // =========================================================================
  // 4. Dash panels on the straightest stretches
  // =========================================================================
  const DASH_LEN = 2.8;
  const DASH_W = 1.7;
  const dashPanels: { t: number; lateral: number; inside: boolean; flash: number }[] = [];
  {
    // curvature score: heading change over ±W samples
    const W = 14;
    const score: number[] = samples.map((_, i) => {
      const a = samples[(i - W + SAMPLE_COUNT) % SAMPLE_COUNT]!.tan;
      const b = samples[(i + W) % SAMPLE_COUNT]!.tan;
      return Math.acos(THREE.MathUtils.clamp(a.x * b.x + a.z * b.z, -1, 1));
    });
    const order = score.map((s, i) => [s, i] as const).sort((x, y) => x[0] - y[0]);
    const picked: number[] = [];
    const tDist = (a: number, b: number) => Math.abs(wrapDelta(a - b));
    // R3 T2: never on a kicker (ramp → landing ease) or within 10 m of it.
    const kickers: Kicker[] = (curve as unknown as { userData?: { kickers?: Kicker[] } }).userData?.kickers ?? [];
    const kPad = 10 / trackLength;
    const onKicker = (t: number) =>
      kickers.some((k) => wrapDelta(t - k.t0) > -kPad - DASH_LEN / trackLength && wrapDelta(t - k.t1) < kPad);
    for (const [, i] of order) {
      const t = i / SAMPLE_COUNT;
      if (tDist(t, 0) < 0.08) continue; // keep the start line clean
      if (onKicker(t)) continue;
      if (picked.some((p) => tDist(p, t) < 0.22)) continue;
      picked.push(t);
      if (picked.length >= 3) break;
    }
    picked.sort((a, b) => a - b);
    const lanes = [0, -0.55, 0.55];
    picked.forEach((t, k) => dashPanels.push({ t, lateral: lanes[k % lanes.length]!, inside: false, flash: 0 }));
  }
  const dashTex = canvasTex(128, 256, (ctx) => {
    ctx.clearRect(0, 0, 128, 256);
    ctx.fillStyle = "rgba(20,30,40,0.55)";
    ctx.fillRect(0, 0, 128, 256);
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 120, 248);
    ctx.fillStyle = "#ffffff";
    // chevrons pointing +v (travel direction = canvas top after flipY)
    for (let k = 0; k < 3; k++) {
      const y = 40 + k * 76;
      ctx.beginPath();
      ctx.moveTo(14, y + 44);
      ctx.lineTo(64, y);
      ctx.lineTo(114, y + 44);
      ctx.lineTo(114, y + 70);
      ctx.lineTo(64, y + 26);
      ctx.lineTo(14, y + 70);
      ctx.closePath();
      ctx.fill();
    }
  });
  dashTex.wrapT = THREE.RepeatWrapping;
  const dashMat = m(
    new THREE.MeshBasicMaterial({
      map: dashTex,
      color: 0x4de8ff,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );
  const dashGeo = dashPanels.length
    ? g(mergeGeometries(dashPanels.map((p) => roadStrip(p.t, DASH_LEN, DASH_W, p.lateral, ROAD_DECAL_Y + 0.002, 4)))!)
    : null;
  const dashMesh = dashGeo ? new THREE.Mesh(dashGeo, dashMat) : null;
  if (dashMesh) {
    dashMesh.name = "dashPanels";
    dashMesh.renderOrder = 2;
    root.add(dashMesh);
  }
  const DASH_COLORS: Record<SpikeThemeId, number> = { highway: 0x4de8ff, olympus: 0xffc860, belt: 0xff4dd8 };
  let dashFlash = 0;

  // =========================================================================
  // 5. Landmarks (per theme, merged per material, lazily built)
  // =========================================================================
  type LmPart = { geo: THREE.BufferGeometry; mat: "body" | "trim" | "glow" };
  type LmDef = { name: string; dir: THREE.Vector2; dist: number; radius: number; build: () => LmPart[]; spin?: boolean };
  const landmarkLayout: Record<SpikeThemeId, { name: string; x: number; z: number; radius: number; edgeClearance?: number; infield?: boolean }[]> = {
    highway: [],
    olympus: [],
    belt: [],
  };
  const T = (geo: THREE.BufferGeometry, x = 0, y = 0, z = 0) => geo.translate(x, y, z);

  const LANDMARKS: Record<SpikeThemeId, { colors: { body: number; trim: number; glow: number }; defs: LmDef[] }> = {
    highway: {
      colors: { body: 0x2a3348, trim: 0x4de8ff, glow: 0xff5040 },
      defs: [
        {
          // Giant gateway arch beyond the start straight (east)
          name: "hw-gateway-arch",
          dir: new THREE.Vector2(1, 0.05),
          dist: 22,
          radius: 16,
          build: () => {
            const pts: THREE.Vector3[] = [];
            for (let i = 0; i <= 24; i++) {
              const a = (i / 24) * Math.PI;
              pts.push(new THREE.Vector3(Math.cos(a) * 14, Math.sin(a) * 26, 0));
            }
            const path = new THREE.CatmullRomCurve3(pts);
            return [
              { geo: new THREE.TubeGeometry(path, 48, 1.7, 10, false), mat: "body" },
              { geo: new THREE.TubeGeometry(path, 48, 1.85, 6, false).scale(1, 1, 0.22), mat: "trim" },
              { geo: T(new THREE.BoxGeometry(6, 2, 6), -14, 1, 0), mat: "body" },
              { geo: T(new THREE.BoxGeometry(4.4, 2, 4.4), -14, 3, 0), mat: "body" },
              { geo: T(new THREE.BoxGeometry(6, 2, 6), 14, 1, 0), mat: "body" },
              { geo: T(new THREE.BoxGeometry(4.4, 2, 4.4), 14, 3, 0), mat: "body" },
              { geo: T(new THREE.SphereGeometry(1.2, 12, 10), 0, 26.5, 0), mat: "glow" },
            ];
          },
        },
        {
          // Comms tower in the infield (Grok round v1): 3-tier stepped plinth,
          // chunky buttressed body, equipment deck, tilted dish, glowing beacon
          // ring + beacon. Dark body, cyan trim, red glow. Footprint 14 × 14 m.
          name: "hw-comms-tower",
          dir: new THREE.Vector2(0, 0),
          dist: 0,
          radius: 10, // half-diagonal of the 14 m base (9.9 m)
          build: () => {
            const parts: LmPart[] = [];
            // stepped base: 3 tiers, each with a cyan lip
            const tiers: [number, number][] = [
              [14, 2.2],
              [10.6, 2.4],
              [7.6, 2.4],
            ];
            let y = 0;
            for (const [w, h] of tiers) {
              parts.push({ geo: T(new THREE.BoxGeometry(w, h, w), 0, y + h / 2, 0), mat: "body" });
              y += h;
              parts.push({ geo: T(new THREE.BoxGeometry(w + 0.35, 0.28, w + 0.35), 0, y, 0), mat: "trim" });
            }
            const bodyY = y; // 7.0
            const bodyH = 15;
            // chunky octagonal body + 4 buttress fins
            parts.push({ geo: T(new THREE.CylinderGeometry(2.7, 3.4, bodyH, 8), 0, bodyY + bodyH / 2, 0), mat: "body" });
            for (let i = 0; i < 4; i++) {
              const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
              const fin = new THREE.BoxGeometry(0.9, 9, 2.6);
              fin.translate(0, 4.5, 3.6);
              fin.rotateY(a);
              parts.push({ geo: T(fin, 0, bodyY, 0), mat: "body" });
              const strip = new THREE.BoxGeometry(0.95, 7.5, 0.14);
              strip.translate(0, 4.6, 4.92);
              strip.rotateY(a);
              parts.push({ geo: T(strip, 0, bodyY, 0), mat: "trim" });
            }
            for (const ry of [bodyY + 9.5, bodyY + 12.5]) {
              parts.push({ geo: T(new THREE.TorusGeometry(3.05, 0.18, 6, 32).rotateX(Math.PI / 2), 0, ry, 0), mat: "trim" });
            }
            // equipment deck
            const deckY = bodyY + bodyH; // 22
            parts.push({ geo: T(new THREE.CylinderGeometry(5.2, 4.2, 2.6, 16), 0, deckY + 1.3, 0), mat: "body" });
            parts.push({ geo: T(new THREE.TorusGeometry(5.25, 0.2, 6, 40).rotateX(Math.PI / 2), 0, deckY + 2.5, 0), mat: "trim" });
            for (let i = 0; i < 6; i++) {
              const a = (i / 6) * Math.PI * 2;
              parts.push({ geo: T(new THREE.BoxGeometry(1.2, 0.5, 0.14).rotateY(-a), Math.cos(a) * 4.95, deckY + 1.2, Math.sin(a) * 4.95), mat: "glow" });
            }
            // upper mast + glowing beacon ring
            const mastY = deckY + 2.6;
            parts.push({ geo: T(new THREE.CylinderGeometry(1.4, 1.9, 6, 10), 0, mastY + 3, 0), mat: "body" });
            parts.push({ geo: T(new THREE.TorusGeometry(3.3, 0.42, 8, 40).rotateX(Math.PI / 2), 0, mastY + 4.2, 0), mat: "glow" });
            for (let i = 0; i < 4; i++) {
              const a = (i / 4) * Math.PI * 2;
              parts.push({ geo: T(new THREE.BoxGeometry(3.0, 0.22, 0.3).rotateY(-a), Math.cos(a) * 1.9, mastY + 4.2, Math.sin(a) * 1.9), mat: "body" });
            }
            parts.push({ geo: T(new THREE.CylinderGeometry(0.35, 0.6, 2.4, 8), 0, mastY + 7.2, 0), mat: "body" });
            parts.push({ geo: T(new THREE.SphereGeometry(0.85, 12, 8), 0, mastY + 8.7, 0), mat: "glow" });
            // tilted dish on an arm (faces +z, i.e. the loop centroid after yaw)
            const dishC = new THREE.Vector3(0, deckY + 5.6, 3.4);
            parts.push({ geo: T(new THREE.BoxGeometry(0.7, 0.7, 3.2), 0, deckY + 4.2, 1.7), mat: "body" });
            const dish = new THREE.SphereGeometry(4.0, 22, 8, 0, Math.PI * 2, 0, Math.PI * 0.32);
            dish.scale(1, 0.55, 1);
            dish.rotateX(Math.PI / 2 + 0.45); // bowl opens toward +z, tipped up
            parts.push({ geo: T(dish, dishC.x, dishC.y, dishC.z), mat: "body" });
            const rim = new THREE.TorusGeometry(3.4, 0.16, 6, 36);
            rim.rotateX(-0.45);
            parts.push({ geo: T(rim, dishC.x, dishC.y + 0.25, dishC.z + 1.6), mat: "trim" });
            parts.push({ geo: T(new THREE.CylinderGeometry(0.08, 0.08, 3.2, 6).rotateX(Math.PI / 2 - 0.45), 0, dishC.y + 0.7, dishC.z + 2.6), mat: "body" });
            parts.push({ geo: T(new THREE.SphereGeometry(0.45, 10, 8), 0, dishC.y + 1.3, dishC.z + 3.9), mat: "glow" });
            return parts;
          },
        },
        {
          // Neon skyline block (south-west, outside)
          name: "hw-skyline",
          dir: new THREE.Vector2(-0.7, -0.7),
          dist: 20,
          radius: 11,
          build: () => {
            const parts: LmPart[] = [];
            const towers = [
              [-6, 0, 5, 30],
              [0, -3, 6, 42],
              [6, 1, 4.5, 24],
              [2, 5, 4, 18],
              [-3, 6, 3.5, 22],
            ] as const;
            for (const [x, z, w, h] of towers) {
              parts.push({ geo: T(new THREE.BoxGeometry(w, h, w), x, h / 2, z), mat: "body" });
              parts.push({ geo: T(new THREE.BoxGeometry(w + 0.25, 0.35, w + 0.25), x, h, z), mat: "trim" });
              for (let y = 5; y < h - 2; y += 6)
                parts.push({ geo: T(new THREE.BoxGeometry(w + 0.1, 0.15, w + 0.1), x, y, z), mat: "trim" });
            }
            parts.push({ geo: T(new THREE.SphereGeometry(0.6, 8, 6), 0, 42.8, -3), mat: "glow" });
            return parts;
          },
        },
      ],
    },
    olympus: {
      colors: { body: 0x4a3c4c, trim: 0xffc860, glow: 0xff7a30 }, // dark stone, gold accent
      defs: [
        {
          // Giant column temple (north, outside)
          name: "ol-column-temple",
          dir: new THREE.Vector2(0.05, 1),
          dist: 24,
          radius: 17,
          build: () => {
            const parts: LmPart[] = [];
            const W = 24;
            const D = 14;
            for (let s = 0; s < 3; s++)
              parts.push({ geo: T(new THREE.BoxGeometry(W + 4 - s * 1.4, 0.8, D + 4 - s * 1.4), 0, 0.4 + s * 0.8, 0), mat: "body" });
            const colH = 14;
            for (let i = 0; i < 7; i++)
              for (const z of [-D / 2 + 1.2, D / 2 - 1.2]) {
                const x = -W / 2 + 1.2 + (i * (W - 2.4)) / 6;
                parts.push({ geo: T(new THREE.CylinderGeometry(0.85, 1.0, colH, 14), x, 2.4 + colH / 2, z), mat: "body" });
                parts.push({ geo: T(new THREE.BoxGeometry(2.2, 0.5, 2.2), x, 2.4 + colH + 0.25, z), mat: "trim" });
              }
            parts.push({ geo: T(new THREE.BoxGeometry(W + 1, 1.6, D + 1), 0, 2.4 + colH + 1.3, 0), mat: "body" });
            parts.push({ geo: T(new THREE.BoxGeometry(W + 1.3, 0.35, D + 1.3), 0, 2.4 + colH + 0.6, 0), mat: "trim" });
            // pediment: triangular prism along X
            const ped = new THREE.CylinderGeometry(D / 2 + 0.6, D / 2 + 0.6, W + 1, 3, 1);
            ped.rotateZ(Math.PI / 2);
            ped.rotateX(Math.PI / 2 + Math.PI);
            ped.scale(1, 0.55, 1);
            parts.push({ geo: T(ped, 0, 2.4 + colH + 2.1 + 1.6, 0), mat: "body" });
            parts.push({ geo: T(new THREE.SphereGeometry(1.1, 12, 10), 0, 2.4 + colH + 7.6, 0), mat: "glow" });
            return parts;
          },
        },
        {
          // Eternal-flame brazier (infield) — stepped plinth, fat fluted drum, fire bowl
          name: "ol-flame-brazier",
          dir: new THREE.Vector2(0, 0),
          dist: 0,
          radius: 7.5, // half-diagonal of the 10 m plinth (7.07 m)
          build: () => {
            const parts: LmPart[] = [
              { geo: T(new THREE.BoxGeometry(10, 1.6, 10), 0, 0.8, 0), mat: "body" },
              { geo: T(new THREE.BoxGeometry(8, 1.6, 8), 0, 2.4, 0), mat: "body" },
              { geo: T(new THREE.BoxGeometry(6.2, 1.6, 6.2), 0, 4.0, 0), mat: "body" },
              { geo: T(new THREE.BoxGeometry(6.5, 0.3, 6.5), 0, 4.85, 0), mat: "trim" },
              { geo: T(new THREE.CylinderGeometry(2.4, 2.8, 12, 16), 0, 10.8, 0), mat: "body" },
              { geo: T(new THREE.BoxGeometry(6.4, 1.3, 6.4), 0, 17.45, 0), mat: "body" },
              { geo: T(new THREE.BoxGeometry(6.7, 0.3, 6.7), 0, 18.2, 0), mat: "trim" },
              { geo: T(new THREE.CylinderGeometry(4.4, 2.4, 3, 16, 1, true), 0, 19.8, 0), mat: "trim" },
              { geo: T(new THREE.CylinderGeometry(4.2, 2.2, 2.8, 16), 0, 19.7, 0), mat: "body" },
              { geo: T(new THREE.ConeGeometry(3.2, 7, 10), 0, 24.6, 0), mat: "glow" },
              { geo: T(new THREE.TorusGeometry(4.4, 0.3, 6, 32).rotateX(Math.PI / 2), 0, 21.3, 0), mat: "glow" },
            ];
            // fluting: 8 gold ribs on the drum
            for (let i = 0; i < 8; i++) {
              const a = (i / 8) * Math.PI * 2;
              parts.push({ geo: T(new THREE.BoxGeometry(0.35, 11, 0.35), Math.cos(a) * 2.65, 10.8, Math.sin(a) * 2.65), mat: "trim" });
            }
            return parts;
          },
        },
        {
          // Twin stepped pylons (west, outside) — chunky tiers + gold pyramid caps
          name: "ol-twin-pylons",
          dir: new THREE.Vector2(-1, -0.2),
          dist: 20,
          radius: 11,
          build: () => {
            const parts: LmPart[] = [];
            for (const [z, s] of [
              [-5.5, 1.15],
              [5.5, 0.9],
            ] as const) {
              const tiers: [number, number][] = [
                [7.5, 3],
                [6, 7],
                [4.6, 9],
              ];
              let y = 0;
              for (const [w, h] of tiers) {
                parts.push({ geo: T(new THREE.BoxGeometry(w, h * s, w), 0, y + (h * s) / 2, z), mat: "body" });
                y += h * s;
                parts.push({ geo: T(new THREE.BoxGeometry(w + 0.3, 0.3, w + 0.3), 0, y, z), mat: "trim" });
              }
              parts.push({ geo: T(new THREE.ConeGeometry(3.3, 4, 4).rotateY(Math.PI / 4), 0, y + 2, z), mat: "trim" });
              parts.push({ geo: T(new THREE.TorusGeometry(2.2, 0.25, 6, 24).rotateX(Math.PI / 2), 0, y + 1, z), mat: "glow" });
            }
            return parts;
          },
        },
      ],
    },
    belt: {
      colors: { body: 0x1a1640, trim: 0xff4dd8, glow: 0x4de8ff },
      defs: [
        {
          // Giant ring gate (east, outside) facing the start straight
          name: "belt-ring-gate",
          dir: new THREE.Vector2(1, -0.1),
          dist: 22,
          radius: 17,
          build: () => [
            { geo: T(new THREE.TorusGeometry(15, 1.3, 10, 64).rotateY(Math.PI / 2), 0, 18, 0), mat: "body" },
            { geo: T(new THREE.TorusGeometry(15, 0.45, 6, 64).rotateY(Math.PI / 2), 0.9, 18, 0), mat: "trim" },
            { geo: T(new THREE.TorusGeometry(12.6, 0.3, 6, 64).rotateY(Math.PI / 2), 0, 18, 0), mat: "glow" },
            { geo: T(new THREE.BoxGeometry(7, 2, 7), 0, 1, 0), mat: "body" },
            { geo: T(new THREE.CylinderGeometry(2.2, 3.2, 3, 8), 0, 3.5, 0), mat: "body" },
          ],
        },
        {
          // Ringed planet hanging low over the south horizon
          name: "belt-ringed-planet",
          dir: new THREE.Vector2(-0.35, -1),
          dist: 55,
          radius: 26,
          build: () => [
            { geo: T(new THREE.SphereGeometry(13, 32, 20), 0, 34, 0), mat: "body" },
            { geo: T(new THREE.RingGeometry(17, 25, 64).rotateX(-Math.PI / 2 + 0.35).rotateZ(0.25), 0, 34, 0), mat: "trim" },
            { geo: T(new THREE.TorusGeometry(13.1, 0.25, 6, 64).rotateX(Math.PI / 2 - 0.35).rotateZ(0.25), 0, 34, 0), mat: "glow" },
          ],
        },
        {
          // Reactor tower (infield) — octagonal stepped tiers, glow bands, halo rings on top
          name: "belt-reactor-tower",
          dir: new THREE.Vector2(0, 0),
          dist: 0,
          radius: 6,
          build: () => {
            const parts: LmPart[] = [
              { geo: T(new THREE.CylinderGeometry(5.2, 5.6, 3, 8), 0, 1.5, 0), mat: "body" },
              { geo: T(new THREE.CylinderGeometry(4, 4.6, 6, 8), 0, 6, 0), mat: "body" },
              { geo: T(new THREE.CylinderGeometry(3, 3.6, 10, 8), 0, 14, 0), mat: "body" },
              { geo: T(new THREE.CylinderGeometry(3.8, 3.2, 2.4, 8), 0, 20.2, 0), mat: "body" },
              { geo: T(new THREE.TorusGeometry(5.5, 0.4, 8, 48).rotateX(Math.PI / 2), 0, 24, 0), mat: "trim" },
              { geo: T(new THREE.TorusGeometry(4.2, 0.26, 6, 48).rotateX(Math.PI / 2 - 0.3), 0, 22.6, 0), mat: "glow" },
              { geo: T(new THREE.SphereGeometry(2.1, 16, 12), 0, 23.2, 0), mat: "glow" },
            ];
            for (const [r, y] of [
              [5.25, 3],
              [4.1, 9],
              [3.15, 13],
              [3.05, 17],
            ] as const)
              parts.push({ geo: T(new THREE.CylinderGeometry(r, r, 0.35, 8), 0, y, 0), mat: "glow" });
            return parts;
          },
        },
      ],
    },
  };

  const landmarkGroups: Partial<Record<SpikeThemeId, THREE.Group>> = {};
  const spinners: THREE.Object3D[] = [];
  const glowMats: THREE.MeshBasicMaterial[] = [];

  /** Push a landmark out from the loop until its footprint clears road + décor. */
  const resolveLandmarkPos = (def: LmDef) => {
    const clearance = OUTFIELD_EDGE_CLEAR_M + def.radius; // from the local road edge; décor rows sit inside this
    const span = Math.max(bbox.max.x - bbox.min.x, bbox.max.z - bbox.min.z, 80);
    if (def.dist === 0) {
      // Infield only: a long thin lap's bbox corners sit outside the road.
      const inside = (x: number, z: number) => {
        let n = 0;
        for (let i = 0; i < samples.length; i++) {
          const a = samples[i]!.p;
          const b = samples[(i + 1) % samples.length]!.p;
          if ((a.z > z) !== (b.z > z)) {
            const xInt = a.x + ((z - a.z) * (b.x - a.x)) / (b.z - a.z || 1e-9);
            if (x < xInt) n++;
          }
        }
        return (n & 1) === 1;
      };
      let cx = 0;
      let cz = 0;
      for (const s of samples) {
        cx += s.p.x;
        cz += s.p.z;
      }
      cx /= samples.length;
      cz /= samples.length;
      // Grok round v1: footprint ≥ 8 m from the local road edge.
      const need = INFIELD_EDGE_CLEAR_M + def.radius;
      let bestX = cx;
      let bestZ = cz;
      let bestD = inside(cx, cz) ? distToRoadEdge(cx, cz) : -Infinity;
      const hunt = Math.min(span * 0.45, 160);
      const steps = 14;
      for (let ix = -steps; ix <= steps; ix++) {
        for (let iz = -steps; iz <= steps; iz++) {
          const x = cx + (hunt * ix) / steps;
          const z = cz + (hunt * iz) / steps;
          if (!inside(x, z)) continue;
          const d = distToRoadEdge(x, z);
          if (d > bestD) {
            bestD = d;
            bestX = x;
            bestZ = z;
          }
        }
      }
      if (bestD < need) console.warn(`[spikeTrack] infield landmark ${def.name} is tight to the road (${bestD.toFixed(1)}m)`);
      return new THREE.Vector2(bestX, bestZ);
    }
    const dir = def.dir.lengthSq() > 0 ? def.dir.clone().normalize() : new THREE.Vector2(1, 0);
    const reach = span * 0.9 + 40;
    let edge = 0;
    for (let d = 0; d < reach; d += 2) {
      const x = centroid.x + dir.x * d;
      const z = centroid.z + dir.y * d;
      if (distToRoadEdge(x, z) < 1) edge = d;
    }
    let d = edge + Math.max(def.dist, 2);
    const limit = edge + reach;
    while (d < limit) {
      const x = centroid.x + dir.x * d;
      const z = centroid.z + dir.y * d;
      if (distToRoadEdge(x, z) >= clearance) return new THREE.Vector2(x, z);
      d += 2;
    }
    return new THREE.Vector2(centroid.x + dir.x * d, centroid.z + dir.y * d);
  };

  const buildLandmarks = (theme: SpikeThemeId) => {
    const cfg = LANDMARKS[theme];
    const grp = new THREE.Group();
    grp.name = `landmarks-${theme}`;
    const body = m(new THREE.MeshStandardMaterial({ color: cfg.colors.body, roughness: 0.6, metalness: 0.25 }));
    const trim = m(new THREE.MeshBasicMaterial({ color: cfg.colors.trim, side: THREE.DoubleSide }));
    const glow = m(new THREE.MeshBasicMaterial({ color: cfg.colors.glow }));
    glow.userData.baseColor = cfg.colors.glow;
    glowMats.push(glow);
    const matFor = { body, trim, glow };
    // Static landmarks merged per material across the whole theme (≤3 draws);
    // spinning ones get their own group (≤3 more).
    const staticParts: Record<"body" | "trim" | "glow", THREE.BufferGeometry[]> = { body: [], trim: [], glow: [] };
    for (const def of cfg.defs) {
      const pos = resolveLandmarkPos(def);
      // face the loop centroid (so arches / rings present their face to the track)
      const yaw = Math.atan2(centroid.x - pos.x, centroid.z - pos.y);
      landmarkLayout[theme].push({
        name: def.name,
        x: +pos.x.toFixed(2),
        z: +pos.y.toFixed(2),
        radius: def.radius,
        edgeClearance: +(distToRoadEdge(pos.x, pos.y) - def.radius).toFixed(2),
        infield: def.dist === 0,
      });
      // R3 T2: sit on the LOCAL road height (hills ±12 m), not the lap minimum.
      const nb = nearestSample(pos.x, pos.y);
      const baseY = samples[nb.index]!.p.y - 0.4 - Math.abs(samples[nb.index]!.bRight.y) * sampleHw[nb.index]!;
      const parts = def.build();
      if (def.spin) {
        const sub = new THREE.Group();
        sub.name = def.name;
        for (const mt of ["body", "trim", "glow"] as const) {
          const list = parts.filter((p) => p.mat === mt).map((p) => p.geo);
          if (!list.length) continue;
          const merged = g(mergeGeometries(list)!);
          list.forEach((x) => x.dispose());
          sub.add(new THREE.Mesh(merged, matFor[mt]));
        }
        sub.position.set(pos.x, baseY, pos.y);
        sub.rotation.y = yaw + Math.PI / 2;
        sub.userData.baseYaw = sub.rotation.y;
        grp.add(sub);
        spinners.push(sub);
        continue;
      }
      const mtx = new THREE.Matrix4().makeRotationY(yaw);
      mtx.setPosition(pos.x, baseY, pos.y);
      for (const p of parts) {
        p.geo.applyMatrix4(mtx);
        staticParts[p.mat].push(p.geo);
      }
    }
    for (const mt of ["body", "trim", "glow"] as const) {
      const list = staticParts[mt];
      if (!list.length) continue;
      const merged = g(mergeGeometries(list)!);
      list.forEach((x) => x.dispose());
      const mesh = new THREE.Mesh(merged, matFor[mt]);
      mesh.name = `${grp.name}-${mt}`;
      grp.add(mesh);
    }
    root.add(grp);
    landmarkGroups[theme] = grp;
    return grp;
  };

  // QA / debug: course meta + layout for harness cameras (read-only).
  root.userData.course = (curve as unknown as { userData?: { course?: unknown } }).userData?.course ?? null;
  root.userData.landmarks = landmarkLayout;
  root.userData.gantry = gate.userData.gantry ?? null;
  root.userData.halfWidthAt0 = halfWidth;

  // =========================================================================
  // R3 T4: low theme barriers ON the collision wall (halfWidthAt + OFFROAD_WALL_M, both sides).
  // Spike Art's swept strip (inner face on the wall line ±0.02 m, banked + sloped via frameAt /
  // surfaceAt). NOT the instanced 4 m straight segments (they cut 0.55 m inside on Belt bends).
  // Built lazily per theme; never white (theme fallback colour if the textures fail).
  // =========================================================================
  type BarrierKey = SpikeThemeId | "station";
  const barrierMeshes: Partial<Record<BarrierKey, THREE.Mesh>> = {};
  // Station shares the Highway art theme, so a theme-only key would keep the orange Highway wall
  // after the course switches to Station (createSpikeTrack runs before setTheme("station")).
  const barrierKey = (th: SpikeThemeId): BarrierKey =>
    th === "highway" && opts.getCourse?.() === "station" ? "station" : th;
  const buildBarriers = (th: SpikeThemeId) => {
    const key = barrierKey(th);
    const station = key === "station";
    const geo = g(buildBarrierStrip(curve, th, matchMedia("(pointer: coarse)").matches ? { stepM: 2 } : {}));
    const manager = new THREE.LoadingManager();
    const mat = m(station ? makeStationBarrierMaterial(new THREE.TextureLoader(manager)) : makeBarrierMaterial(th, new THREE.TextureLoader(manager)));
    manager.onError = () => {
      mat.map = null;
      mat.emissiveMap = null;
      mat.color.setHex(mat.userData.fallback as number);
      mat.emissive.setHex(mat.userData.fallback as number);
      mat.emissiveIntensity = 0.25;
      mat.needsUpdate = true;
    };
    if (mat.map) tx(mat.map);
    if (mat.emissiveMap) tx(mat.emissiveMap);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = station ? "spikeBarrier-station" : `spikeBarrier-${th}`;
    mesh.userData.wallOffsetM = OFFROAD_WALL_M;
    root.add(mesh);
    barrierMeshes[key] = mesh;
    return mesh;
  };
  root.userData.barrierWallM = OFFROAD_WALL_M;

  let shownTheme: SpikeThemeId | null = null;
  let shownBarrier: BarrierKey | null = null;
  const syncTheme = () => {
    const th = opts.getTheme();
    const key = barrierKey(th);
    if (th === shownTheme && key === shownBarrier) return;
    shownTheme = th;
    shownBarrier = key;
    for (const k of Object.keys(landmarkGroups) as SpikeThemeId[]) landmarkGroups[k]!.visible = false;
    (landmarkGroups[th] ?? buildLandmarks(th)).visible = true;
    for (const k of Object.keys(barrierMeshes) as BarrierKey[]) barrierMeshes[k]!.visible = false;
    (barrierMeshes[key] ?? buildBarriers(th)).visible = true;
    dashMat.color.setHex(DASH_COLORS[th]);
  };
  // Pre-build all three so layout is inspectable and theme swaps don't hitch.
  (["highway", "olympus", "belt"] as const).forEach((th) => (buildLandmarks(th).visible = false));
  syncTheme();

  // =========================================================================
  // Per-frame update
  // =========================================================================
  let clock = 0;
  const _fp = new THREE.Vector3();
  /** World position for the frame: explicit pos, else rebuilt from (t, lateral). */
  const framePos = (f: SpikeTrackFrame) => {
    if (f.pos) return f.pos;
    const tt = ((f.t % 1) + 1) % 1;
    const s0 = samples[Math.floor(tt * SAMPLE_COUNT) % SAMPLE_COUNT]!;
    return _fp.set(s0.p.x + s0.right.x * f.lateral, surfaceAt(tt, f.lateral, _ss0).y, s0.p.z + s0.right.z * f.lateral);
  };
  const update = (dt: number, f: SpikeTrackFrame): SpikeTrackResult => {
    clock += dt;
    syncTheme();
    let respawn: SpikeTrackResult["respawn"] = null;

    // --- respawn triggers + fade state machine ---
    if (respawnPhase === "none" && lap.raceState === "racing") {
      const tSafe = ((f.t % 1) + 1) % 1;
      const holes = (curve as unknown as { userData?: { packHoles?: { t0: number; t1: number; fallY: number; respawnT: number; minSafe: number }[] } }).userData?.packHoles;
      const hole = holes?.find((h) => tSafe >= h.t0 && tSafe <= h.t1) ?? null;
      // R3 T2/T3: local (sloped + banked) surface height under the ship, not the lap minimum.
      const roadY = surfaceAt(tSafe, f.lateral, _ss0).y;
      const edge = trackEdgeInfo(framePos(f));
      // Brief off-road (e.g. full steer to ±2.3) is legal — only Drive Feel's slowdown applies.
      // A guided pose (loop, tube, branch) is already off the green spline on purpose.
      lostTimer = f.guided ? 0 : edge.lost ? lostTimer + dt : 0;
      const dT = prevT == null ? 0 : wrapDelta(tSafe - prevT);
      if (dT < 0 && Math.abs(f.speed) > R.wrongWayMinSpeed) wrongWayTimer += dt;
      else if (dT > 0) wrongWayTimer = 0;
      if (hole && f.y < hole.fallY) beginRespawn("fell", { t: hole.respawnT, speed: Math.max(hole.minSafe, (opts.topSpeed ?? 32) * 0.6) });
      else if (!f.guided && Math.abs(edge.lateral) > R.worldBounds) beginRespawn("bounds");
      else if (!f.guided && !hole && f.y < roadY - R.fallBelow) beginRespawn("fell");
      else if (!f.guided && lostTimer >= R.lostSeconds) beginRespawn("lost");
      else if (wrongWayTimer >= R.wrongWaySeconds) beginRespawn("wrongWay");
    } else if (respawnPhase === "none") {
      lostTimer = 0;
      wrongWayTimer = 0;
    }
    prevT = ((f.t % 1) + 1) % 1;
    if (respawnPhase === "out") {
      respawnTimer += dt;
      fade.style.opacity = String(Math.min(1, respawnTimer / FADE_OUT));
      if (respawnTimer >= FADE_OUT) {
        respawnPending = true;
        respawnPhase = "in";
        respawnTimer = 0;
      }
    } else if (respawnPhase === "in") {
      respawnTimer += dt;
      fade.style.opacity = String(Math.max(0, 1 - respawnTimer / FADE_IN));
      if (respawnTimer >= FADE_IN) {
        respawnPhase = "none";
        fade.style.opacity = "0";
      }
    }
    if (respawnPending) {
      respawnPending = false;
      // nearest curve point to where the ship actually is (shared edge query)
      const edge = trackEdgeInfo(framePos(f));
      const drop = respawnAt;
      respawnAt = null;
      respawn = {
        t: drop ? ((drop.t % 1) + 1) % 1 : edge.t,
        lateral: 0,
        speed: drop ? drop.speed : lap.raceState === "racing" ? respawnSpeed : 0,
      };
      showCallout("RESPAWN", HUD_MUTED, 0.7);
      lastRespawn = { reason: lastRespawnReason, t: respawn.t };
    }

    // --- laps (after respawn so the new t is fed next frame) ---
    // R3 T4: sectors only count while inside the walled band (+1 m slack for the hull / projection).
    const onTrack =
      respawn != null ||
      Math.abs(f.lateral) <= trackHalfWidthAt(((f.t % 1) + 1) % 1) + OFFROAD_WALL_M + 1.0;
    lap.update(dt, respawn ? respawn.t : f.t, onTrack);
    (gate.userData as { syncStartLights?: () => void }).syncStartLights?.();

    // --- dash panels ---
    if (lap.raceState === "racing" && respawnPhase === "none") {
      const s = f.t * trackLength;
      dashPanels.forEach((p, i) => {
        let ds = s - p.t * trackLength;
        ds = ((ds + trackLength / 2) % trackLength + trackLength) % trackLength - trackLength / 2;
        const over = Math.abs(ds) < DASH_LEN / 2 + 0.3 && Math.abs(f.lateral - p.lateral) < DASH_W / 2 + 0.35;
        if (over && !p.inside && f.speed > 0) {
          const ok = opts.onDash ? opts.onDash(i) : false;
          if (ok) dashFlash = 1;
        }
        p.inside = over;
      });
    }
    dashFlash = Math.max(0, dashFlash - dt * 2.5);
    dashTex.offset.y = -(clock * 1.6) % 1;
    dashMat.opacity = 0.75 + 0.2 * Math.sin(clock * 6) + dashFlash * 0.25;

    // --- landmarks ---
    for (const sp of spinners) sp.rotation.x = clock * 0.25;
    const blink = 0.55 + 0.45 * Math.max(0, Math.sin(clock * 3.2));
    for (const gm of glowMats) gm.color.setHex(gm.userData.baseColor as number).multiplyScalar(blink);

    // --- shadows ---
    updateShadows();

    // --- HUD ---
    if (calloutTimer !== Infinity) {
      calloutTimer -= dt;
      if (calloutTimer <= 0 && callout.style.opacity !== "0") callout.style.opacity = "0";
    }
    if (calloutPulse > 0) {
      calloutPulse = Math.max(0, calloutPulse - dt * 4);
      callout.style.transform = `translate(-50%, -50%) scale(${1 + calloutPulse * 0.25})`;
    }
    updateLapHud();

    return { respawn };
  };

  const api: SpikeTrack = {
    lap,
    get inputLocked() {
      // Locked while fading out; control returns at the drop-in (fade-in).
      return lap.inputLocked || respawnPhase === "out";
    },
    get respawning() {
      return respawnPhase !== "none";
    },
    get lastRespawn() {
      return lastRespawn;
    },
    update,
    addShadowCaster(obj, o = {}) {
      const c: Caster = {
        obj,
        hint: -1,
        o: {
          size: o.size ?? 1.6,
          stretch: o.stretch ?? 1.4,
          baseHover: o.baseHover ?? 0.55,
          strength: o.strength ?? 0.7,
        },
      };
      casters.push(c);
      return () => {
        const i = casters.indexOf(c);
        if (i >= 0) casters.splice(i, 1);
      };
    },
    requestRespawn(reason = "manual", at?: { t: number; speed: number }) {
      beginRespawn(reason, at);
    },
    restartRace() {
      lap.reset();
      results.style.display = "none";
      lapPlate.style.borderColor = HUD_GOLD;
      showCallout("READY", HUD_GOLD_SOFT, (opts.lap?.readySeconds ?? 0.8) + 0.05);
    },
    layout: {
      dashPanels: dashPanels.map((p) => ({ t: +p.t.toFixed(4), lateral: p.lateral })),
      landmarks: landmarkLayout,
    },
    dispose() {
      unsubs.forEach((u) => u());
      scene.remove(root);
      for (const x of geos) x.dispose();
      for (const x of mats) {
        (x as THREE.MeshBasicMaterial).map = null;
        x.dispose();
      }
      for (const x of texs) x.dispose();
      shadows.dispose();
      domOwned.forEach((el) => el.remove());
      casters.length = 0;
      spinners.length = 0;
      glowMats.length = 0;
    },
  };
  return api;
}

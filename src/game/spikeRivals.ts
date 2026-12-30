import * as THREE from "three";
// Rocket Ships R2/R3: shared contact box (fair, equal mass) + rival surface pose.
import { shipContact, rivalPose, contactHalfLat, CONTACT_HALF_LAT, CONTACT_HALF_LONG, CONTACT_SEP_LAT_M, type ShipState, type ContactEvent } from "./spikeShipContact"; // Rocket Ships
import { isRivalShipId, GLB_RIVAL_IDS, type ShipId } from "./spikeShips"; // Rocket Ships; [opt A] GLB ids
import { surfaceAtOf, newSurfaceSample, frameAtOf, newTrackFrame } from "./spikeCourses"; // Rocket Ships

/**
 * Drive Feel — competitive rival AI v2 (Grok r1) for 3D Spike mode.
 *
 * Each rival owns: unbounded spline progress (laps; 1.0 = one lap), speed,
 * lateral offset (same units/bounds as the player's `lateral`), a personal
 * skill / top-speed roll, drift charge, and its own boost timer + cooldown.
 *
 * v2 (Grok r1): the racing line is DERIVED FROM THE COURSE GEOMETRY at
 * creation time (`buildRacingLine`): a constrained minimum-curvature relaxation of
 * lateral offsets inside ±(roadHalfWidth − margin) → outside entry, apex clip,
 * track-out on every bend, straight chords through S-bends. No hardcoded
 * distances / lap fractions, so it follows whatever shape Track Mesh ships.
 * The same pass yields a corner table (entry/exit/direction/turn) used for
 * braking points and drift timing, and a corner-severity speed profile.
 *
 * Per frame: preview-compensated line tracking (lateral rate capped at the
 * player's steering authority) → avoidance → light rubber-band target speed →
 * corner-table drift / MT using the player's rules → occasional straight-line
 * boost → off-road cap (same `applyOffroad` as the player, via `c.offroad`) →
 * contact bumps → slipstream detection for the player. Coin Hunt: target the
 * nearest coin ahead that is laterally reachable at the rival's speed.
 *
 * Skill only changes precision (line error / noise, preview, braking point,
 * drift timing); TOP_SPEED_MUL_* and RB_* are unchanged from v1.
 *
 * Rival boosts are VISUAL ONLY (additive glow + stretch). This module never
 * touches audio.
 */

/** All tunables in one place (see docs/drive-feel-rivals-v1.md + artifacts/drive-feel/grok-r1/NOTES.md). */
export const RIVAL_KNOBS = {
  // --- grid / start (every slot is BEHIND the line; slot 0 is the pole car) ---
  GRID_GAP_M: 5.6, // metres between grid rows, behind the pole slot
  GRID_LATERAL: 0.62, // UNUSED since r1 (grid = gridLateral(): 3 width-derived columns, or ±GRID_COLUMN_FRAC·2.03 fallback); kept for knob compatibility
  /** Pole-car centre behind the line. The painted stripe is 4 m deep, so 1.4 m left the nose on it. */
  GRID_POLE_M: 4.8,
  // --- speed / skill (top speed + rubber band UNCHANGED from v1) ---
  TOP_SPEED_MUL_MIN: 1.0, // legacy v1 range; r1 task 10: speed now comes from DIFF_TABLE.topMul
  TOP_SPEED_MUL_MAX: 1.06, // still the racing-line slope bound (line geometry unchanged)
  SKILL_MIN: 0.78, // "normal" field (v1 range)
  SKILL_MAX: 1.0,
  /** Skill range per AI difficulty (precision of line / drift timing). */
  SKILL_BY_DIFFICULTY: { easy: [0.6, 0.84], normal: [0.88, 1.0], hard: [0.94, 1.0], legacy: [0.78, 1.0] } as Record<string, readonly [number, number]>,
  /**
   * r1 task 10 balance (Arcade HUD Easy / Med / Hard → aiDifficulty → c.difficulty).
   * topMul = cruise cap × player MAX_SPEED (MT boosts multiply this, exactly like the player's own MTs);
   * boostChance = straight-line boost rate (0 = rivals only get the MTs any player can earn);
   * catchUp = mild speed-up only for rivals FAR behind the player (never above CATCHUP_SPEED_CAP × MAX_SPEED).
   */
  DIFF_TABLE: {
    easy: { topMul: [0.88, 0.93], boostChance: 0.22, catchUpMul: 1.04, maxMtTier: "orange" },
    normal: { topMul: [0.99, 1.0], boostChance: 0.72, catchUpMul: 1.08, maxMtTier: "orange" },
    hard: { topMul: [1.0, 1.0], boostChance: 0.9, catchUpMul: 1.1 },
    /** DEV-only A/B baseline (?spikeAi=legacy): the pre-task-10 speeds / boosts / rubber band. */
    legacy: { topMul: [1.0, 1.06], boostChance: 0.2, catchUpMul: 1.1, rbBehindStartM: 12, rbBehindFullM: 90, speedCap: 9 },
  } as Record<string, { topMul: readonly [number, number]; boostChance: number; catchUpMul: number; rbBehindStartM?: number; rbBehindFullM?: number; speedCap?: number; maxMtTier?: "blue" | "orange" | "pink" }>,
  CATCHUP_SPEED_CAP: 1.0, // catch-up never lifts cruise above the player's MAX_SPEED
  /** Skill that maps to precision 0 (s01 = (skill − this) / (1 − this)). */
  SKILL_FLOOR: 0.6,
  ACCEL_MUL: 0.92, // × player ACCEL
  CORNER_SLOW: 0.05, // max fractional speed loss in the tightest corner of the course (× (1 − skill·0.5))
  BRAKE_RAMP_M: 22, // braking starts this far before the corner (anticipating rivals)
  // --- racing line (geometry-derived) ---
  LINE_SAMPLE_M: 1.0, // line resolution
  LINE_EDGE_MARGIN_M: 0.55, // line stays this far inside the road edge (ship half-width + safety)
  LINE_RELAX_SPANS_M: [16, 8, 4, 2] as readonly number[], // min-curvature relaxation spans (coarse → fine)
  LINE_RELAX_ITERS: 160,
  LINE_SMOOTH_ITERS: 6,
  LINE_USE_MIN: 0.72, // fraction of the usable width a precision-0 rival uses (1.0 at precision 1)
  LINE_NOISE_M: 0.42, // low-frequency line wander at precision 0 (→ ~0.02 at precision 1)
  LINE_NOISE_MIN_M: 0.02,
  LANE_BIAS_FRAC: 0.28, // personal lane preference on straights (× usable width), blended out in bends
  LAT_RESPONSE: 5.4, // 1/s lateral approach rate (× 0.6 + 0.4·skill)
  LAT_RATE_MAX: 3.0, // units/s — ≈ the player's own steer authority (STEER_RATE·RUBBER_GRIP + slip); not a cheat
  LINE_SLOPE_FRAC: 0.8, // line is built so it needs ≤ this share of LAT_RATE_MAX at top speed
  LINE_PREVIEW_MIN: 0.35, // preview (× 1/response) at precision 0 → 1.0 at precision 1 (lag compensation)
  // --- legacy lookahead (fallback when a course has no corners) ---
  LINE_LOOKAHEAD_M: 9,
  // --- drift / mini-turbo (player rules: DRIFT_MIN_SPEED, drag, blue/orange/pink charge) ---
  DRIFT_CORNER_MAX_R_M: 60, // centerline radius below which a bend counts as a drift corner
  DRIFT_CORNER_MIN_TURN: 0.7, // rad of total turn for a drift corner
  DRIFT_ENTRY_LEAD_S: 0.12, // start drifting this long before the corner (precision 1)
  DRIFT_EXIT_LEAD_S: 0.1, // release this long after the corner exit (track-out)
  DRIFT_TIMING_JITTER_S: 0.35, // ± entry/exit error at precision 0
  DRIFT_TIER_STRETCH_S: 0.22, // precision-1 rivals hold up to this long past the exit to reach the next tier
  DRIFT_SMART_SKILL: 0.5, // precision ≥ this: skip drifts whose MT the boost cooldown would drop
  DRIFT_ENTER_TURN: 0.32, // legacy fallback (rad over lookahead, × 1/skill)
  DRIFT_EXIT_TURN: 0.14,
  // --- rubber band (gap = rival − player, metres); light + rate-limited (UNCHANGED) ---
  RB_AHEAD_START_M: 15,
  RB_AHEAD_FULL_M: 70,
  RB_AHEAD_MUL: 0.95, // −5% at full lead
  RB_BEHIND_START_M: 22, // catch-up only once a rival is this far behind
  RB_BEHIND_FULL_M: 90,
  RB_BEHIND_MUL: 1.1, // legacy fallback only; per-difficulty DIFF_TABLE.catchUpMul (1.04–1.06) is what runs
  RB_RATE: 0.6, // 1/s smoothing of the applied multiplier (no visible surges)
  // --- straight-line boost (visual only; player BOOST_MULT/DURATION/COOLDOWN) ---
  BOOST_STRAIGHT_MAX_TURN: 0.12,
  BOOST_CHANCE_PER_S: 0.2, // × skill; ×1.6 when behind; 0 when leading big
  BOOST_EXTRA_COOLDOWN_MIN: 2.2, // s on top of BOOST_COOLDOWN
  BOOST_EXTRA_COOLDOWN_MAX: 4.5,
  // --- ship footprint (Rocket Ships 3D rivals: nozzles at z ≈ ±1.05 → ~2.15 m long; ~1 m beam) ---
  SHIP_WIDTH_M: 2 * CONTACT_HALF_LAT, // Rocket Ships R2: shared contact box width 2.336 (was 1.0)
  SHIP_LENGTH_M: 2 * CONTACT_HALF_LONG, // Rocket Ships R2: 2.358 (was 2.15)
  // --- lanes / separation (r1 task 7): personal lane around the line, ≥ ~1 ship width gap ---
  LANE_FRAC_MAX: 0.78, // 3 personal lanes at −this / 0 / +this × local usable width (≥ 2 ship widths apart on 3.0+ roads)
  LANE_JITTER_FRAC: 0.06, // per-rival offset inside its lane (× usable width)
  SEP_LAT_M: CONTACT_SEP_LAT_M, // Rocket Ships R2: 2.436 = shared width + 0.1 (was 2.1). hard separation: centre-to-centre lateral floor when longitudinally overlapping
  SEP_RATE: 2.6, // m/s max lateral separation correction
  FOLLOW_GAP_M: 2 * CONTACT_HALF_LONG + 1.0, // Rocket Ships R2: 3.358 (was 3.15). nose-to-tail target when stuck behind = ship length + 1 width
  FOLLOW_GAIN: 1.6, // (m/s) per metre of gap error
  LANE_WEIGHT_STRAIGHT: 1.0,
  LANE_WEIGHT_BEND: 0.62, // × (1 − 0.5·precision): precise rivals tighten onto the line in bends
  GRID_COLUMN_FRAC: 0.305, // fallback (no width data): 2 columns at ±this × 2.03 = ±0.62 (v1 grid)
  GRID_COLUMNS_WIDE: [1, -1, 0] as readonly number[], // r1 task 12: 3 staggered columns (slot i → column [i % 3]), same order as the lanes
  GRID_WIDE_FRAC: 0.5, // wide columns at ±this × local half-width (start zone 7.7 → ±3.85 m; ≤ 0.55·hw)
  // --- avoidance / contact ---
  AVOID_LONG_M: 4.5, // [opt A] 1.10×2.16 box (was 7).  Rocket Ships R2 (pack4 sim: field stuck 0.47 s/lap ≈ today's 0.36, 0 wing overlap; was 4.6). ≈ ship length + 1 width gap + margin
  AVOID_LAT: 2 * CONTACT_HALF_LAT + 0.35, // Rocket Ships R2: 2.686 (was 2.0). centre-to-centre lateral target = 1 ship width body + 1 width gap
  BLOCK_LAT: 0.72, // [opt A] Unity-approved 0.72 (pack sim 0.12 s stuck, overlap < 0.1); was 0.68.  Rocket Ships R2: follow test 2.336·0.68·1.4 ≈ 2.22 m (was 1.1 → 1.54 m with the 1.0 box). Rivals only. same-lane test for speed matching (× SHIP_WIDTH_M)
  // --- lean on the 3D rivalVisual (player feel: BANK_STEER 0.06 / WEIGHT_BANK 0.24) ---
  LEAN_DRIFT_ROLL: 0.26, // rad roll into a drift
  LEAN_DRIFT_YAW: 0.14, // rad nose-in while drifting
  LEAN_STEER_ROLL: 0.1, // rad at full lateral rate
  LEAN_STEER_YAW: 0.06,
  LEAN_KICK_ROLL: 0.075, // rad per unit/s of contact kick (clamped)
  LEAN_KICK_MAX: 0.42,
  LEAN_RATE: 9, // 1/s smoothing
  AVOID_PUSH: 0.42,
  AVOID_BEHIND_MUL: 0.3, // weight of avoidance for a car BEHIND (dLong < 0)
  AVOID_EDGE_M: 0.5, // avoidance / separation may push to (half-width − this) = hull stays on the road
  EDGE_HOLD_M: 0.45, // contact kicks never carry a ship centre past (half-width − this)
  BLOCK_SPEED_MATCH: 0.6,
  HIT_LONG_M: 2 * CONTACT_HALF_LONG + 0.47, // [opt A] margin 1 × 0.47.  Rocket Ships R2: broad phase only; shipContact() decides (was 1.7)
  HIT_LAT: 2 * CONTACT_HALF_LAT + 0.235, // [opt A] margin 0.5 × 0.47.  Rocket Ships R2: broad phase only (was 0.6)
  HIT_COOLDOWN: 0.45,
  HIT_LAT_KICK: 1.6, // lateral velocity impulse to the rival (units/s)
  HIT_PLAYER_NUDGE: 0.103, // instant lateral nudge applied to the player ([opt A] 0.22 × 0.47; legacy path)
  HIT_SPEED_MUL_BEHIND: 0.9, // for the car that ran into the other
  HIT_SPEED_MUL_FRONT: 0.97, // for the car that got hit
  HIT_BUMP_PUNCH_FRAC: 0.7, // × player BUMP_PUNCH (shared camera-shake path)
  KICK_DECAY: 6.5,
  // --- Coin Hunt ---
  COIN_PROBE_MIN_M: 0.6,
  COIN_PROBE_MAX_M: 34,
  COIN_PROBE_STEP_M: 2,
  COIN_REACH_FRAC: 0.8, // plan with this share of LAT_RATE_MAX
  COIN_REACH_SLACK: 0.4, // lateral slack (coin pickup radius 0.72)
  COIN_AVOID_MUL: 0.35, // softer avoidance while committed to a coin
  // --- item hits (spikeItems onRivalHit) ---
  ITEM_HIT_SPEED_MUL: 0.35, // rival speed × this when an item hits it
  // Drive Feel R3 (Item Juice I3 API): boostRival(i, sec, mult) envelope + hit window.
  ITEM_BOOST_EASE_IN_S: 0.15, // ramp 1 → mult
  ITEM_BOOST_EASE_OUT_S: 0.3, // ramp mult → 1 after the duration
  ITEM_HIT_SLOW_S: 0.9, // after hitRival: slowdown/spin window (= Item Juice SPIN_DURATION); boostRival ignored
  ITEM_HIT_LAT_KICK: 1.4,
  // --- slipstream (player drafting a rival) ---
  // Tuck in behind somebody and the air opens up: speed builds while you stay there, then it slings you past.
  SLIP_MAX_M: 24, // the wake reaches this far back
  SLIP_MIN_M: 1.6,
  SLIP_LAT: 1.5, // half the width of the wake at its start (m)
  SLIP_SPREAD: 0.035, // it widens by this much per metre back
  SLIP_MIN_SPEED_FRAC: 0.5, // player speed ≥ this × MAX_SPEED
  SLIP_CHARGE_S: 2.0, // seconds right on somebody's tail to fill it; up to twice that at the far end
  SLIP_ACTIVE_S: 0.2,
  SLIP_DECAY: 1.4, // charge lost per second once out of the wake
  SLIP_TOW_IN: 1.5, // how fast the pull builds and fades (1/s)
  SLIP_TOW_OUT: 2.4,
  SLIP_TOW_SPEED: 0.1, // top speed gained at full pull
  SLIP_TOW_ACCEL: 7, // m/s² at full pull
  SLIP_REST_S: 1.6, // after a slingshot, before the next one starts to build
  SLIP_PULL_OUT: 0.5, // pull out with at least this much charge and it still slings you, for less long
  SLIP_POP_DURATION: 1.05, // s — through the player's startBoost path
  SLIP_POP_MULT: 1.27,
  AI_TOW: 1.025, // a computer racer in somebody's wake
} as const;

export type RivalPersona = "aggressive" | "steady" | "risky" | "blocker";
const PERSONAS: readonly RivalPersona[] = ["aggressive", "steady", "risky", "blocker"];

/** Centre of grid slot `slot` behind the start line (m). Slot 0 is the pole car. */
export function gridBackM(slot: number): number {
  // Three across, each a little behind the one inside it.
  const row = Math.floor(Math.max(0, slot) / 3);
  const stag = (slot % 3) * RIVAL_KNOBS.GRID_GAP_M * 0.3;
  return RIVAL_KNOBS.GRID_POLE_M + row * RIVAL_KNOBS.GRID_GAP_M + stag;
}

/** How far the last car of a field sits behind the line. */
export function gridTailM(racers: number): number {
  return gridBackM(Math.max(0, racers - 1));
}

/** Grid pose. `t` wraps so the car is behind t=0. Lateral is a staggered column, or 0 when centered. */
export function gridSlot(
  slot: number,
  trackLength: number,
  halfAt: (t: number) => number,
  centered = false,
): { t: number; lateral: number; backM: number } {
  const backM = gridBackM(slot);
  const L = Math.max(1, trackLength);
  const t = (((-backM / L) % 1) + 1) % 1;
  const h = halfAt(t);
  const room = Math.max(0.4, h - 1.6);
  const col = centered ? 0 : [0, -1, 1][slot % 3]!;
  // Keep columns at least a contact-box apart when the start is wide enough.
  const minLat = CONTACT_SEP_LAT_M / 2 + 0.15;
  return { t, lateral: col * Math.min(Math.max(0.44 * h, minLat), room), backM };
}

/** Fisher–Yates shuffle of 0..count-1. */
export function shuffledGridSlots(count: number, rng: () => number): number[] {
  const slots = Array.from({ length: Math.max(0, count) }, (_, i) => i);
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const a = slots[i]!;
    slots[i] = slots[j]!;
    slots[j] = a;
  }
  return slots;
}

export type GridDeal = { seed: number; playerSlot: number; rivalSlots: number[] };

/**
 * Deal a fresh starting grid. The human gets a random slot (or `forcePlayerSlot` when
 * given). Rivals take the rest, also shuffled. Grand Prix uses the same random-per-race
 * deal — the cup has points, but no reverse-grid rule in this code.
 */
export function dealGridSlots(racerCount: number, seed?: number, forcePlayerSlot?: number): GridDeal {
  const n = Math.max(1, racerCount);
  const s = (seed ?? (Math.random() * 0x100000000)) >>> 0;
  const rng = mulberry32(s);
  const all = shuffledGridSlots(n, rng);
  let playerSlot = all[0] ?? 0;
  if (forcePlayerSlot != null && Number.isFinite(forcePlayerSlot)) {
    playerSlot = Math.max(0, Math.min(n - 1, Math.floor(forcePlayerSlot)));
  }
  const rivalSlots = all.filter((slot) => slot !== playerSlot);
  return { seed: s, playerSlot, rivalSlots };
}

export type RivalDifficulty = "easy" | "normal" | "hard" | "legacy"; // legacy = DEV-only A/B baseline

export type RivalDriveConsts = {
  maxSpeed: number;
  accel: number;
  /** Hard lateral clamp (same as the player's effective limit). */
  lateralMax: number;
  /** Legacy scale for lane bias / avoidance push (defaults to lateralMax). */
  lineScale?: number;
  /** Road half-width of this course (constant). Superseded by roadHalfWidthAt when given. */
  roadHalfWidth?: number;
  /** Road half-width at lap position t (spikeFeelExtras.createRoadHalfWidthAt → Track Mesh halfWidthAt). */
  roadHalfWidthAt?: (t: number) => number;
  /** Hard lateral clamp at lap position t (player rule: halfWidthAt(t) + 0.27). Defaults to lateralMax. */
  lateralMaxAt?: (t: number) => number;
  boostMult: number;
  boostDuration: number;
  boostCooldown: number;
  driftMinSpeed: number;
  driftSpeedDrag: number;
  driftChargeBlue: number;
  driftChargeOrange: number;
  driftMtBlue: number;
  driftMtOrange: number;
  driftMtMultBlue: number;
  driftMtMultOrange: number;
  /** Pink Ultra MT third tier (optional; same rules as the player). */
  driftChargePink?: number;
  driftMtPink?: number;
  driftMtMultPink?: number;
  /** OPTION (Drive Feel r1): player steer-authority multiplier at lap position t (rivals keep parity). */
  lateralRateMulAt?: (t: number) => number;
  /** AI difficulty: changes the skill (precision) range only, never speed. Default "normal" (= v1 range). */
  difficulty?: RivalDifficulty;
  /** Same off-road cap/drag as the player: (speed, metres past edge, dt, boosting) → speed. */
  offroad?: (speed: number, offroadDist: number, dt: number, boosting: boolean) => number;
  /** Online: where another player's machine says this racer is. Null = drive it here. */
  net?: (id: string) => NetDrive | null;
  /** Coin Hunt (legacy): lateral of the next live coin near this lap fraction, or null. */
  seekCoin?: (t: number) => number | null;
  /** Pack tracks: rewrite the racing-line target (ice, open edges, traffic, craters). */
  packSteer?: (info: { index: number; id: string; t: number; lat: number; speed: number; target: number; hw: number; boosting: boolean }) => number;
  /** Pack tracks: extra speed cap (ice, dust, craters) after the off-road rule. */
  packSpeed?: (info: { index: number; id: string; t: number; lat: number; speed: number; dt: number; boosting: boolean }) => number;
  /** Pack tracks: after placement, may rewrite progress/lateral/speed and the mesh (branches, tubes). */
  /** The racer the player picked: how heavy and how wide they are in a bump. */
  /** From the player's rocket parts. */
  playerMass?: number;
  slipRate?: number;
  playerId?: string;
  packPlace?: (r: { progress: number; lateral: number; speed: number; id: string; group: THREE.Group }, index: number) => void;
  /** Coin Hunt: lateral of the first live coin at least `aheadM` metres past lap fraction t (within ~38 m), or null. */
  seekCoinAhead?: (t: number, aheadM: number) => number | null;
};

/** One racer as its own machine drives it. `age` = seconds since it was there. */
export type NetDrive = { p: number; lat: number; v: number; lv: number; drift: number; boost: boolean; air: number; age: number };

export type RivalPlayerState = {
  /** Player tParam in [0,1); the field unwraps it internally. */
  t: number;
  speed: number;
  lateral: number;
  /**
   * R3 (Drive Feel D1, for Rocket Ships R2): the free kart's world state. x/z = position (m),
   * yaw = heading ψ (nose = (sin ψ, 0, cos ψ)), vx/vz = planar velocity (m/s). Optional so legacy callers compile.
   */
  world?: { x: number; z: number; yaw: number; vx: number; vz: number };
};

export type RivalPlayerHit = {
  lateralNudge: number;
  speedMul: number;
  punchFrac: number;
  /** R3 (R2 hook): world-space displacement (m) applied to the player this frame. When present, spike3d skips lateralNudge. */
  push?: { x: number; z: number };
  /** R3 (R2 hook): world-space velocity change (m/s) applied to the player (its nose component also changes speed). */
  dv?: { x: number; z: number };
  /** R3 (R2 hook): free-form contact tag (e.g. "side", "rear") for FX/telemetry. */
  event?: string;
  /** R3 (R2 hook): contact kind (e.g. "wing", "body"). */
  kind?: string;
  /** Rocket Ships R2: spark event for Exhaust FX (world point, normal A→B, impulse m/s). */
  contact?: ContactEvent;
};

export type RivalFrameResult = {
  hit: RivalPlayerHit | null;
  /** True once the player has drafted long enough; call startBoost then consumeSlipstream(). */
  slipstreamReady: boolean;
  /** 0..1: how long the slingshot lasts (less when the player pulled out early). */
  slipPower: number;
  /** Rocket Ships R2: every new contact this frame (player↔rival and rival↔rival) for Exhaust FX sparks. */
  contacts?: ContactEvent[];
};

export type RacePositionEntry = { id: string; lap: number; t: number; progress: number; isPlayer: boolean };
export type RacePositions = { position: number; total: number; order: RacePositionEntry[] };

export type RivalPickupEvent = { rivalIndex: number; rivalId: string; boxId: string | number; kind?: string };

export type RacingCorner = {
  /** Entry / exit along the centerline (metres from the start line; s1 may exceed L on wrap). */
  s0: number;
  s1: number;
  /** +1 = left (inside = −lateral), −1 = right. */
  dir: number;
  /** Total turn (rad). */
  turn: number;
  /** Tightest centerline radius in the corner (m). */
  minR: number;
};

export type RacingLine = {
  /** Samples per lap; sample i is at s = i · ds metres. */
  n: number;
  ds: number;
  /** Line lateral offset per sample (player `lateral` units = metres). */
  lat: Float32Array;
  /** Signed centerline curvature per sample (1/m, + = left). */
  kCenter: Float32Array;
  /** |curvature| of the line itself per sample (1/m). */
  kLine: Float32Array;
  /** Corner severity 0..1 with braking anticipation (BRAKE_RAMP_M). */
  sev: Float32Array;
  /** Corner severity 0..1, no anticipation. */
  sevRaw: Float32Array;
  corners: RacingCorner[];
  /** Narrowest usable half-width on the lap (road half-width − margin). */
  usable: number;
  /** Narrowest road half-width on the lap. */
  halfWidth: number;
  /** Per-sample road half-width / usable half-width (variable-width courses). */
  halfAt: Float32Array;
  usableAt: Float32Array;
};

type Rival = {
  id: string;
  group: THREE.Group;
  glow: THREE.Sprite;
  progress: number;
  speed: number;
  lateral: number;
  latVel: number;
  kickVel: number;
  laneBias: number;
  laneFrac: number;
  leanRoll: number;
  leanYaw: number;
  /** Rocket Ships R3: smoothed rivalPose() state (rad). */
  poseYaw: number; // Rocket Ships
  poseRoll: number; // Rocket Ships
  posePitch: number; // Rocket Ships
  poseLat: number; // Rocket Ships R3: lateral at the last place() → actual lateral rate (incl. clamps / separation / pushes)
  skill: number;
  prec: number;
  topMul: number;
  persona: RivalPersona;
  rbMul: number;
  boostTimer: number;
  boostCd: number;
  /** R3 item boost: remaining s, target mult, eased envelope 0..1, hit window s. */
  itemT: number;
  itemMul: number;
  itemEnv: number;
  hitT: number;
  boostMul: number;
  boostCdExtra: number;
  drifting: boolean;
  driftCharge: number;
  driftDir: number;
  driftCorner: number;
  driftExitS: number;
  skipCorner: number;
  jitterIn: number;
  jitterOut: number;
  noisePh: [number, number];
  noiseW: [number, number];
  /** Online: driven by another machine right now, and its height above the road. */
  net: boolean;
  air: number;
  lastPlayerHit: number;
  lastRivalHit: number;
  lineTarget: number;
  coinTarget: number | null;
  mt: { blue: number; orange: number; pink: number; dropped: number };
};

/** Today's road half-width (spikeFeelExtras ROAD_HALF_WIDTH); grid/width scaling reference. */
const ROAD_HALF_FALLBACK = 2.03;

const mulberry32 = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const smooth01 = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/**
 * Rubber-band speed multiplier from gap (rival − player, metres). Flat 1.0 in
 * [−RB_BEHIND_START, +RB_AHEAD_START], smoothstep to the extremes outside.
 */
export const rubberBandMul = (gapM: number, behindMul?: number, behindStartM?: number, behindFullM?: number): number => {
  const K = RIVAL_KNOBS;
  const bS = behindStartM ?? K.RB_BEHIND_START_M;
  const bF = behindFullM ?? K.RB_BEHIND_FULL_M;
  if (gapM > K.RB_AHEAD_START_M) {
    const f = smooth01((gapM - K.RB_AHEAD_START_M) / (K.RB_AHEAD_FULL_M - K.RB_AHEAD_START_M));
    return 1 + (K.RB_AHEAD_MUL - 1) * f;
  }
  if (gapM < -bS) {
    const f = smooth01((-gapM - bS) / (bF - bS));
    return 1 + ((behindMul ?? K.RB_BEHIND_MUL) - 1) * f;
  }
  return 1;
};

/**
 * Racing line from course geometry. Lateral offsets l_i (along right = tangent × up,
 * the player's `lateral` axis) are relaxed so each line point sits on the chord of its
 * ±span neighbours, clamped to ±(halfWidth − margin), coarse → fine spans. On any
 * bend that produces outside entry → apex clip → track-out; through an S it runs
 * the straightest chord. Purely a function of `curve` + width.
 */
export function buildRacingLine(
  curve: THREE.Curve<THREE.Vector3>,
  trackLength: number,
  halfWidth: number | ((t: number) => number),
  margin: number = RIVAL_KNOBS.LINE_EDGE_MARGIN_M,
  /** Max |d lateral / d s| (lateral rate ÷ speed) so the line is drivable with the player's steer authority. */
  maxSlope: number = Infinity,
): RacingLine {
  const K = RIVAL_KNOBS;
  const L = Math.max(1, trackLength);
  const n = Math.max(64, Math.round(L / K.LINE_SAMPLE_M));
  const ds = L / n;
  const halfAt = new Float32Array(n);
  const usableAt = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const h = typeof halfWidth === "function" ? halfWidth(i / n) : halfWidth;
    halfAt[i] = h;
    usableAt[i] = Math.max(0, h - margin);
  }
  let usable = Infinity;
  let halfMin = Infinity;
  for (let i = 0; i < n; i++) {
    usable = Math.min(usable, usableAt[i]!);
    halfMin = Math.min(halfMin, halfAt[i]!);
  }
  const cx = new Float64Array(n);
  const cz = new Float64Array(n);
  const nx = new Float64Array(n);
  const nz = new Float64Array(n);
  const th = new Float64Array(n);
  const p = new THREE.Vector3();
  const tg = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const u = i / n;
    curve.getPointAt(u, p);
    curve.getTangentAt(u, tg);
    const hl = Math.hypot(tg.x, tg.z) || 1;
    const tx = tg.x / hl;
    const tz = tg.z / hl;
    cx[i] = p.x;
    cz[i] = p.z;
    // right = tangent × up = (−tz, 0, tx)
    nx[i] = -tz;
    nz[i] = tx;
    th[i] = Math.atan2(tz, tx);
  }
  const wrap = (i: number) => ((i % n) + n) % n;
  const angDiff = (a: number, b: number) => {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  };
  // Signed centerline curvature (+ = left). atan2(tz, tx) grows clockwise seen from +Y,
  // which is a RIGHT turn in this frame (right = (−tz, tx)), so negate.
  const kCenter = new Float32Array(n);
  for (let i = 0; i < n; i++) kCenter[i] = -angDiff(th[wrap(i - 1)]!, th[wrap(i + 1)]!) / (2 * ds);

  // --- relaxation: minimum curvature (zero 4th difference of the line points), coarse → fine spans ---
  const lat = new Float64Array(n);
  const P = (j: number, out: { x: number; z: number }) => {
    const q = wrap(j);
    out.x = cx[q]! + nx[q]! * lat[q]!;
    out.z = cz[q]! + nz[q]! * lat[q]!;
    return out;
  };
  // Drivability: |l_i − l_{i+1}| ≤ maxSlope·ds, by symmetric pair projection (no sweep-direction bias).
  const dMax = maxSlope * ds;
  const limitSlope = () => {
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const diff = lat[j]! - lat[i]!;
        const ex = Math.abs(diff) - dMax;
        if (ex <= 0) continue;
        const m = 0.5 * ex * Math.sign(diff);
        lat[i] = Math.max(-usableAt[i]!, Math.min(usableAt[i]!, lat[i]! + m));
        lat[j] = Math.max(-usableAt[j]!, Math.min(usableAt[j]!, lat[j]! - m));
      }
    }
  };
  const a2 = { x: 0, z: 0 };
  const a1 = { x: 0, z: 0 };
  const b1 = { x: 0, z: 0 };
  const b2 = { x: 0, z: 0 };
  for (const spanM of K.LINE_RELAX_SPANS_M) {
    const k = Math.max(1, Math.round(spanM / ds));
    for (let it = 0; it < K.LINE_RELAX_ITERS; it++) {
      for (let i = 0; i < n; i++) {
        P(i - 2 * k, a2);
        P(i - k, a1);
        P(i + k, b1);
        P(i + 2 * k, b2);
        const mx = (-a2.x + 4 * a1.x + 4 * b1.x - b2.x) / 6;
        const mz = (-a2.z + 4 * a1.z + 4 * b1.z - b2.z) / 6;
        const px = cx[i]! + nx[i]! * lat[i]!;
        const pz = cz[i]! + nz[i]! * lat[i]!;
        const d = (mx - px) * nx[i]! + (mz - pz) * nz[i]!;
        lat[i] = Math.max(-usableAt[i]!, Math.min(usableAt[i]!, lat[i]! + 0.5 * d));
      }
      if (Number.isFinite(maxSlope)) limitSlope();
    }
  }
  // light smoothing so the apex contact is not a kink
  const tmp = new Float64Array(n);
  for (let it = 0; it < K.LINE_SMOOTH_ITERS; it++) {
    for (let i = 0; i < n; i++) tmp[i] = (lat[wrap(i - 2)]! + 2 * lat[wrap(i - 1)]! + 3 * lat[i]! + 2 * lat[wrap(i + 1)]! + lat[wrap(i + 2)]!) / 9;
    for (let i = 0; i < n; i++) lat[i] = Math.max(-usableAt[i]!, Math.min(usableAt[i]!, tmp[i]!));
  }
  const latOut = new Float32Array(n);
  for (let i = 0; i < n; i++) latOut[i] = lat[i]!;

  // --- line curvature ---
  const hx = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = wrap(i - 1);
    const b = wrap(i + 1);
    const dx = cx[b]! + nx[b]! * lat[b]! - (cx[a]! + nx[a]! * lat[a]!);
    const dz = cz[b]! + nz[b]! * lat[b]! - (cz[a]! + nz[a]! * lat[a]!);
    hx[i] = Math.atan2(dz, dx);
  }
  const kLine = new Float32Array(n);
  const w = Math.max(1, Math.round(3 / ds));
  for (let i = 0; i < n; i++) {
    const a = wrap(i - w);
    const b = wrap(i + w);
    kLine[i] = Math.abs(angDiff(hx[a]!, hx[b]!)) / (2 * w * ds);
  }
  let kMax = 1e-6;
  for (let i = 0; i < n; i++) kMax = Math.max(kMax, kLine[i]!);
  const sevRaw = new Float32Array(n);
  for (let i = 0; i < n; i++) sevRaw[i] = Math.min(1, kLine[i]! / kMax);
  // braking anticipation: backward ramp (two passes around the loop)
  const sev = new Float32Array(sevRaw);
  const drop = ds / Math.max(ds, K.BRAKE_RAMP_M);
  for (let pass = 0; pass < 2; pass++) {
    for (let j = n - 1; j >= 0; j--) sev[j] = Math.max(sev[j]!, sev[wrap(j + 1)]! - drop);
  }

  // --- corner table from centerline curvature ---
  const kMin = 1 / Math.max(1, K.DRIFT_CORNER_MAX_R_M);
  const corners: RacingCorner[] = [];
  // start the scan at a straight-ish sample so no corner is split by the seam
  let start = 0;
  for (let i = 0; i < n; i++) {
    if (Math.abs(kCenter[i]!) < kMin) {
      start = i;
      break;
    }
  }
  let cur: { i0: number; i1: number; dir: number; turn: number; kPeak: number } | null = null;
  const flush = () => {
    if (!cur) return;
    if (cur.turn >= K.DRIFT_CORNER_MIN_TURN) {
      corners.push({ s0: cur.i0 * ds, s1: cur.i1 * ds, dir: cur.dir, turn: cur.turn, minR: 1 / Math.max(1e-6, cur.kPeak) });
    }
    cur = null;
  };
  for (let k = 0; k < n; k++) {
    const i = start + k; // unwrapped index
    const kc = kCenter[wrap(i)]!;
    const dir = Math.sign(kc);
    if (Math.abs(kc) >= kMin) {
      if (cur && cur.dir === dir) {
        cur.i1 = i + 1;
        cur.turn += Math.abs(kc) * ds;
        cur.kPeak = Math.max(cur.kPeak, Math.abs(kc));
      } else {
        flush();
        cur = { i0: i, i1: i + 1, dir, turn: Math.abs(kc) * ds, kPeak: Math.abs(kc) };
      }
    } else flush();
  }
  flush();
  // normalise s0 into [0, L)
  for (const c of corners) {
    const off = Math.floor(c.s0 / L) * L;
    c.s0 -= off;
    c.s1 -= off;
  }
  corners.sort((a, b) => a.s0 - b.s0);
  return { n, ds, lat: latOut, kCenter, kLine, sev, sevRaw, corners, usable, halfWidth: halfMin, halfAt, usableAt };
}

const makeGlowTexture = (): THREE.Texture => {
  if (typeof document === "undefined") return new THREE.Texture();
  const size = 64;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(255,240,200,1)");
    g.addColorStop(0.35, "rgba(255,160,60,0.75)");
    g.addColorStop(1, "rgba(255,90,20,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
};

export type RivalDebugState = {
  index: number;
  id: string;
  skill: number;
  precision: number;
  topMul: number;
  persona: RivalPersona;
  progress: number;
  speed: number;
  lateral: number;
  lineLat: number;
  lineTarget: number;
  coinTarget: number | null;
  drifting: boolean;
  driftCharge: number;
  boosting: boolean;
  mt: { blue: number; orange: number; pink: number; dropped: number };
  laneFrac: number;
  leanRoll: number;
  leanYaw: number;
  /** Rocket Ships 3D rivalVisual rotation as written (null on billboard fallback). */
  visual: { rotZ: number; rotY: number } | null;
  /** R3 item boost (boostRival) state. */
  item: { t: number; env: number; mul: number; hitT: number; speed: number };
};

export type RivalField = {
  /** Call once per frame after the player's tParam/lateral are final. */
  update: (dt: number, nowS: number, player: RivalPlayerState, raceStarted: boolean) => RivalFrameResult;
  /** Reset slipstream charge after the pop fired through startBoost. */
  consumeSlipstream: () => void;
  /** The wake the player is in: pull 0..1, charge 0..1, and which rival makes it (-1 = none). */
  slip: { readonly tow: number; readonly charge: number; readonly on: number };
  /** For Spike Art speed lines: player is currently drafting a rival. */
  readonly slipstreamActive: boolean;
  /** Player position from the field's own unwrapped player progress (fallback until spikeTrack wires laps). */
  playerPosition: () => number;
  /** Race order from an explicit (lap, t). lapBase = number of the first lap (Track Mesh: probably 1). */
  getRacePositions: (playerLap: number, playerT: number, lapBase?: number) => RacePositions;
  /** Rival world states for pickup overlap tests (spikePickups.ts). */
  getRivalStates: () => { index: number; id: string; position: THREE.Vector3; progress: number; lateral: number; boosting: boolean; drifting: boolean }[];
  /** QA / ?spikeDebug: per-rival AI internals. */
  debugStates: () => RivalDebugState[];
  /** The geometry-derived racing line (QA overlays). */
  racingLine: RacingLine;
  /** Hook for later: spikePickups calls this when a rival drives through a box. */
  notifyRivalPickup: (rivalIndex: number, boxId: string | number, kind?: string) => void;
  onRivalPickup: (fn: (e: RivalPickupEvent) => void) => () => void;
  /** spikeItems.onRivalHit → slow + kick the rival, cancel its boost/drift. */
  hitRival: (rivalIndex: number, kind?: string) => void;
  /**
   * R3 (Item Juice I3): speed item for rival i: × mult for sec, eased in ~0.15 s / out ~0.3 s.
   * No stacking: duration = max(remaining, sec), mult = max(current, mult). Ignored while the rival
   * is in its hitRival slowdown/spin window. Rubber-band caps apply after the multiplier.
   */
  boostRival: (i: number, sec: number, mult: number) => void;
  /** Holds rival i back: speed × mult for sec. Ends any item boost. */
  /** Filming and tests: puts a rival somewhere. */
  debugStage: (i: number, s: { progress?: number; lateral?: number; speed?: number }) => void;
  dragRival: (i: number, sec: number, mult: number) => void;
  /** R3: true while rival i has an item boost (or a Space boost) running. */
  isRivalBoosting: (i: number) => boolean;
  /** R3: rival i's current speed (m/s, along the spine). */
  rivalSpeed: (i: number) => number;
  /** Driving persona for item timing (spikeItems). */
  personaOf: (i: number) => RivalPersona | undefined;
  /** Back to the grid (race restart). Pass a new slot list to re-deal the AI. */
  reset: (slots?: number[]) => void;
  /** Passes within 40 m this race (player or rival). */
  overtakes: () => number;
  total: () => number;
  /** Online: what to tell the others about rival i, and the player's own unwrapped laps. */
  netState: (i: number) => Omit<NetDrive, "age" | "air">;
  myProgress: () => number;
  isNet: (i: number) => boolean;
  dispose: () => void;
};

export function createRivalField(
  curve: THREE.Curve<THREE.Vector3>,
  trackLength: number,
  groups: THREE.Group[],
  c: RivalDriveConsts,
  ids: readonly string[] = [],
  seed = 1337,
  initialSlots?: number[],
): RivalField {
  const K = RIVAL_KNOBS;
  const rng = mulberry32(seed);
  const L = Math.max(1, trackLength);
  const up = new THREE.Vector3(0, 1, 0);
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  // Rocket Ships R3: vP / vR (flat road point / right) removed — place() and rivalWorld() use the banked frameAt.

  const fallbackHalf = c.roadHalfWidth ?? Math.min(c.lateralMax, ROAD_HALF_FALLBACK);
  const halfAtT = c.roadHalfWidthAt ?? (() => fallbackHalf);
  // Line slope bound: plan with LINE_SLOPE_FRAC of the steer rate at the fastest rival's top speed.
  const line = buildRacingLine(
    curve,
    L,
    halfAtT,
    K.LINE_EDGE_MARGIN_M,
    (K.LAT_RATE_MAX * K.LINE_SLOPE_FRAC) / Math.max(1, c.maxSpeed * K.TOP_SPEED_MUL_MAX),
  );
  const corners = line.corners;
  const [skillMin, skillMax] = K.SKILL_BY_DIFFICULTY[c.difficulty ?? "normal"] ?? [K.SKILL_MIN, K.SKILL_MAX];
  const diffRow = K.DIFF_TABLE[c.difficulty ?? "normal"] ?? K.DIFF_TABLE.normal!;
  const [topMin, topMax] = diffRow.topMul;

  const glowTex = makeGlowTexture();
  const glowMats: THREE.SpriteMaterial[] = [];
  const pickupListeners = new Set<(e: RivalPickupEvent) => void>();

  // Unwrapped player progress (laps), fed from tParam.
  let playerProgress = 0;
  let lastPlayerT: number | null = null;
  let slipCharge = 0;
  let slipActive = false;
  /** The wake the player sits in: pull 0..1, charge 0..1, and whose it is (-1 = nobody). */
  const slip = { tow: 0, charge: 0, on: -1 };
  let slipRest = 0;
  let overtakes = 0;
  let prevRank: string[] = [];

  const n = groups.length;
  // Rivals take the slots they were dealt (default 1..n; slot 0 is pole). spike3d shuffles per race.
  let rivalSlots = groups.map((_, i) => i + 1);
  if (initialSlots && initialSlots.length) rivalSlots = initialSlots.slice(0, groups.length);
  const gridProgress = (rivalIndex: number) => -gridBackM(rivalSlots[rivalIndex] ?? rivalIndex + 1) / L;
  const gridLateral = (rivalIndex: number) => gridSlot(rivalSlots[rivalIndex] ?? rivalIndex + 1, L, halfAtT).lateral;
  const precOf = (skill: number) => THREE.MathUtils.clamp((skill - K.SKILL_FLOOR) / (1 - K.SKILL_FLOOR), 0, 1);
  const rivals: Rival[] = groups.map((group, i) => {
    const mat = new THREE.SpriteMaterial({
      map: glowTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0,
    });
    glowMats.push(mat);
    const glow = new THREE.Sprite(mat);
    glow.scale.set(1.4, 0.9, 1);
    glow.position.set(0, 0.7, 0.9);
    glow.renderOrder = 2;
    group.add(glow);
    const spread = n > 1 ? i / (n - 1) : 0.5;
    const topMul = topMin + (topMax - topMin) * THREE.MathUtils.clamp(spread + (rng() - 0.5) * 0.25, 0, 1);
    const skill = skillMin + (skillMax - skillMin) * rng();
    const prec = precOf(skill);
    const slot = i;
    return {
      id: ids[i] ?? `rival-${i}`,
      group,
      glow,
      progress: gridProgress(slot),
      speed: 0,
      lateral: gridLateral(slot),
      latVel: 0,
      kickVel: 0,
      laneBias: (rng() * 2 - 1) * K.LANE_BIAS_FRAC * 0.25, // small personal jitter (× local usable width)
      // Evenly spread personal lanes, interleaved so grid neighbours start on different sides.
      laneFrac: n > 1 ? [1, -1, 0, 0.5, -0.5][i % 5]! * K.LANE_FRAC_MAX + ((i / Math.max(1, n - 1)) * 2 - 1) * K.LANE_JITTER_FRAC : 0,
      leanRoll: 0,
      leanYaw: 0,
      poseYaw: 0, // Rocket Ships
      poseRoll: 0, // Rocket Ships
      posePitch: 0, // Rocket Ships
      poseLat: 0, // Rocket Ships
      skill,
      prec,
      topMul,
      persona: PERSONAS[i % PERSONAS.length]!,
      rbMul: 1,
      boostTimer: 0,
      boostCd: rng() * 3,
      itemT: 0,
      itemMul: 1,
      itemEnv: 0,
      hitT: 0,
      boostMul: 1,
      boostCdExtra: 0,
      drifting: false,
      driftCharge: 0,
      driftDir: 0,
      driftCorner: -1,
      driftExitS: 0,
      skipCorner: -1,
      jitterIn: 0,
      jitterOut: 0,
      noisePh: [rng() * Math.PI * 2, rng() * Math.PI * 2],
      noiseW: [0.7 + rng() * 0.6, 1.6 + rng() * 0.9],
      net: false,
      air: 0,
      lastPlayerHit: -99,
      lastRivalHit: -99,
      lineTarget: 0,
      coinTarget: null,
      mt: { blue: 0, orange: 0, pink: 0, dropped: 0 },
    };
  });

  const frac = (p: number) => ((p % 1) + 1) % 1;

  // --- Rocket Ships R2/R3 helpers -------------------------------------------------------
  const surfAt = surfaceAtOf(curve); // Rocket Ships R3: T1 surface (T2 hills / T3 banking)
  const surfS = newSurfaceSample(); // Rocket Ships
  const frameAtR = frameAtOf(curve); // Rocket Ships R3: T3 banked road frame (pos, tangent, banked right, up)
  const rFrame = newTrackFrame(); // Rocket Ships
  const shipIdOf = (r: Rival): ShipId => (r.id === "dogelon" || isRivalShipId(r.id) || (GLB_RIVAL_IDS as readonly string[]).includes(r.id) ? (r.id as ShipId) : "elon");
  type WorldShip = ShipState & { rx: number; rz: number; tx: number; tz: number }; // Rocket Ships
  /** Rocket Ships R2: rival → world state (heading follows its velocity, as R3 draws it). */
  const rivalWorld = (r: Rival, out: WorldShip): WorldShip => {
    // Rocket Ships R3: position on the BANKED road (T1 contract: point = pos + right · lateral).
    const f = frameAtR(frac(r.progress), rFrame);
    const lv = r.latVel + r.kickVel;
    const th = Math.hypot(f.tangent.x, f.tangent.z) || 1; // horizontal tangent (drops grade)
    const tx = f.tangent.x / th;
    const tz = f.tangent.z / th;
    const rh2 = f.right.x * f.right.x + f.right.z * f.right.z || 1; // |banked right|² in XZ = cos²(bank)
    out.id = shipIdOf(r);
    out.x = f.pos.x + f.right.x * r.lateral;
    out.z = f.pos.z + f.right.z * r.lateral;
    out.yaw = Math.atan2(tx, tz) - Math.atan2(lv, Math.max(1, r.speed));
    out.vx = tx * r.speed + f.right.x * lv;
    out.vz = tz * r.speed + f.right.z * lv;
    out.rx = f.right.x / rh2; // XZ push → Δlateral along the banked right
    out.rz = f.right.z / rh2;
    out.tx = tx;
    out.tz = tz;
    return out; // end Rocket Ships R3 banked world state
  };
  /** Rocket Ships R2: apply a world push (m) / Δv (m/s) to a rival in road terms. */
  const applyToRival = (r: Rival, w: WorldShip, p: { x: number; z: number }, dv: { x: number; z: number }) => {
    if (r.net) return; // its own machine moves it
    r.lateral += p.x * w.rx + p.z * w.rz;
    r.progress += (p.x * w.tx + p.z * w.tz) / L;
    r.kickVel += dv.x * w.rx + dv.z * w.rz;
    r.speed = Math.max(0, r.speed + dv.x * w.tx + dv.z * w.tz);
  };
  const wA: WorldShip = { id: "elon", x: 0, z: 0, yaw: 0, vx: 0, vz: 0, rx: 0, rz: 0, tx: 0, tz: 0 }; // Rocket Ships
  const wB: WorldShip = { ...wA }; // Rocket Ships
  const contactEvents: ContactEvent[] = []; // Rocket Ships: drained into RivalFrameResult.contacts each frame
  // --- end Rocket Ships helpers ----------------------------------------------------------
  const wrapM = (d: number) => {
    if (d > L / 2) return d - L;
    if (d < -L / 2) return d + L;
    return d;
  };
  /** Linear sample of a per-lap array at s metres. */
  const sampleAt = (arr: Float32Array, sM: number) => {
    const x = ((((sM / line.ds) % line.n) + line.n) % line.n);
    const i0 = Math.floor(x);
    const f = x - i0;
    return arr[i0]! * (1 - f) + arr[(i0 + 1) % line.n]! * f;
  };
  /** Forward distance (m) from s to the corner entry, or negative if inside it. */
  const cornerAhead = (sM: number): { idx: number; dIn: number; dOut: number } | null => {
    if (!corners.length) return null;
    let best: { idx: number; dIn: number; dOut: number } | null = null;
    for (let k = 0; k < corners.length; k++) {
      const cn = corners[k]!;
      // distance to entry/exit in [−len, L)
      let dIn = cn.s0 - sM;
      while (dIn < -(cn.s1 - cn.s0)) dIn += L;
      while (dIn >= L - (cn.s1 - cn.s0)) dIn -= L;
      const dOut = dIn + (cn.s1 - cn.s0);
      if (dOut < 0) continue;
      if (!best || dIn < best.dIn) best = { idx: k, dIn, dOut };
    }
    return best;
  };

  /** Signed turn angle over lookahead; > 0 = left turn (inside = −lateral). Legacy fallback + straight test. */
  const turnAhead = (progress: number) => {
    curve.getTangentAt(frac(progress), vA).normalize();
    curve.getTangentAt(frac(progress + K.LINE_LOOKAHEAD_M / L), vB).normalize();
    const cross = vA.z * vB.x - vA.x * vB.z;
    return Math.atan2(cross, THREE.MathUtils.clamp(vA.dot(vB), -1, 1));
  };

  const startRivalBoost = (r: Rival, duration: number, mult: number) => {
    if (r.boostTimer > 0 || r.boostCd > 0 || r.speed < 2) return false;
    r.boostTimer = duration;
    r.boostMul = mult;
    return true;
  };

  /** r1 task 10: per-difficulty MT tier cap (easy/normal top out at orange; hard/legacy can pink). */
  const pinkAllowed = (diffRow.maxMtTier ?? "pink") === "pink";
  const releaseDrift = (r: Rival) => {
    r.drifting = false;
    const ch = r.driftCharge;
    let tier: "pink" | "orange" | "blue" | null = null;
    let ok = false;
    if (pinkAllowed && c.driftChargePink !== undefined && ch >= c.driftChargePink) {
      tier = "pink";
      ok = startRivalBoost(r, c.driftMtPink ?? c.driftMtOrange, c.driftMtMultPink ?? c.driftMtMultOrange);
    } else if (ch >= c.driftChargeOrange) {
      tier = "orange";
      ok = startRivalBoost(r, c.driftMtOrange, c.driftMtMultOrange);
    } else if (ch >= c.driftChargeBlue) {
      tier = "blue";
      ok = startRivalBoost(r, c.driftMtBlue, c.driftMtMultBlue);
    }
    if (tier) {
      if (ok) r.mt[tier] += 1;
      else r.mt.dropped += 1;
    }
    r.driftCharge = 0;
    r.driftCorner = -1;
  };

  const place = (r: Rival) => {
    const u = frac(r.progress);
    // Rocket Ships R3: T3 banked frame (was curve point + flat tangent × up) — x/z on the banked road.
    const fr = frameAtR(u, rFrame);
    r.group.position.copy(fr.pos).addScaledVector(fr.right, r.lateral); // Rocket Ships
    r.group.userData.spikeT = u;
    r.group.userData.spikeLat = r.lateral;
    // Rocket Ships R3: y from the T1 surface at (t, lateral); group LEVEL and yawed to the road tangent
    // (nothing reads its pitch); nose yaw / pitch / roll go on rivalVisual below.
    surfAt(u, r.lateral, surfS);
    const roadHeading = Math.atan2(fr.tangent.x, fr.tangent.z); // Rocket Ships
    // Rocket Ships R3: nose follows the ACTUAL lateral motion (latVel stays non-zero while the hull is clamped
    // at the edge or shoved by separation), not the AI's commanded latVel.
    const latRate = leanDt >= 1 ? 0 : THREE.MathUtils.clamp((r.lateral - r.poseLat) / Math.max(leanDt, 1e-3), -12, 12);
    r.poseLat = r.lateral;
    const poseIn = {
      speed: r.speed,
      latVel: latRate,
      driftYaw: r.drifting ? -r.driftDir * K.LEAN_DRIFT_YAW : 0, // old leanYaw was + = nose-left
      surface: surfS,
      roadHeading,
    };
    // Roll / pitch follow the (already smooth) T2/T3 surface exactly — smoothing them lagged 15° bank ramps by
    // up to ~6°. Only the yaw is smoothed; pitch/roll are then taken from the surface plane at that SAME smoothed
    // heading (second call: latVel 0 + driftYaw = smoothed yaw → yawT = smoothed yaw, no prev → unsmoothed tilt).
    const yawOnly = rivalPose({ ...poseIn, prev: leanDt >= 1 ? null : { yaw: r.poseYaw, roll: 0, pitch: 0 }, dt: leanDt }); // Rocket Ships
    const pose = rivalPose({ speed: r.speed, latVel: 0, driftYaw: yawOnly.yaw, surface: surfS, roadHeading }); // Rocket Ships
    r.poseYaw = pose.yaw;
    r.poseRoll = pose.roll;
    r.posePitch = pose.pitch;
    r.group.position.y = pose.y; // = surface y + 0.55 (was curve y + 0.55)
    if (pose.y < -20) {
      const holes = (curve as unknown as { userData?: { packHoles?: { t0: number; t1: number; lipY: number; landY: number }[] } }).userData?.packHoles;
      const h = holes?.find((g) => u >= g.t0 && u <= g.t1);
      if (h) {
        const k = (u - h.t0) / Math.max(1e-4, h.t1 - h.t0);
        r.group.position.y = h.lipY + Math.sin(Math.min(1, k) * Math.PI) * 1.4 + (h.landY - h.lipY) * k + 0.55;
      }
    }
    r.group.rotation.set(0, roadHeading, 0);
    r.group.up.copy(up);
    c.packPlace?.(r, rivals.indexOf(r));
    if (r.air > 0) r.group.position.y += r.air;
    // end Rocket Ships R3 group pose
    const boostVis = Math.max(r.boostTimer > 0 ? Math.min(1, r.boostTimer / 0.25) : 0, r.itemMul > 1 ? r.itemEnv : 0);
    (r.glow.material as THREE.SpriteMaterial).opacity = 0.85 * boostVis;
    r.glow.scale.set(1.4 + boostVis * 0.6, 0.9 + boostVis * 0.3, 1);
    // Lean (r1): drift roll + nose-in yaw, steer roll/yaw from lateral rate, bump roll from contact kicks.
    // Sign convention = the player's bank (steer left → +roll in the group frame).
    const steer = THREE.MathUtils.clamp(r.latVel / K.LAT_RATE_MAX, -1, 1); // + = moving right
    const roll =
      (r.drifting ? r.driftDir * K.LEAN_DRIFT_ROLL : 0) -
      steer * K.LEAN_STEER_ROLL -
      THREE.MathUtils.clamp(r.kickVel * K.LEAN_KICK_ROLL, -K.LEAN_KICK_MAX, K.LEAN_KICK_MAX);
    const yaw = (r.drifting ? r.driftDir * K.LEAN_DRIFT_YAW : 0) - steer * K.LEAN_STEER_YAW; // + = nose left
    const kL = Math.min(1, K.LEAN_RATE * leanDt);
    r.leanRoll += (roll - r.leanRoll) * kL;
    r.leanYaw += (yaw - r.leanYaw) * kL;
    const vis = r.group.userData.rivalVisual as THREE.Object3D | undefined;
    if (vis) {
      // Rocket Ships 3D rival: rivalVisual sits under "rivalMount" (yaw π), so its local Z is the group's −Z → negate roll.
      // Absolute writes each frame (never accumulated). Item Juice's bark wobble also writes rotation.z; it runs after us.
      // Rocket Ships R3: nose follows velocity (pose.yaw, + = road-right → −rotation.y under the π mount),
      // pitch/roll from the surface normal (+ roll = right wing up), plus the existing steer/drift/kick lean roll.
      vis.rotation.order = "YXZ"; // Rocket Ships
      vis.rotation.set(pose.pitch, -pose.yaw, pose.roll - r.leanRoll); // Rocket Ships
    } else {
      // Billboard fallback: sprite roll only (legacy look).
      for (const ch of r.group.children) {
        const spr = ch as THREE.Sprite;
        if (spr.isSprite && spr !== r.glow) spr.material.rotation = r.leanRoll * 0.55;
      }
    }
  };

  let leanDt = 1; // first placement snaps the lean
  rivals.forEach(place);

  /** Nearest laterally reachable live coin ahead (Coin Hunt). */
  const coinTargetFor = (r: Rival, avoidMax: number): number | null => {
    const t = frac(r.progress);
    if (c.seekCoinAhead) {
      const v = Math.max(4, r.speed);
      const rate = K.LAT_RATE_MAX * K.COIN_REACH_FRAC;
      let last: number | null = null;
      for (let d = K.COIN_PROBE_MIN_M; d <= K.COIN_PROBE_MAX_M; d += K.COIN_PROBE_STEP_M) {
        const lat = c.seekCoinAhead(t, d);
        if (lat == null) return null; // no live coin within the window past d
        if (lat === last) continue; // same coin as the previous probe (already rejected)
        last = lat;
        if (Math.abs(lat) > avoidMax) continue;
        const reach = rate * (d / v) + K.COIN_REACH_SLACK;
        if (Math.abs(lat - r.lateral) <= reach) return lat;
      }
      return null;
    }
    return c.seekCoin?.(t) ?? null;
  };

  /** Online: carry the last report forward to now, and ease out the difference. */
  const followNet = (r: Rival, d: NetDrive, dt: number) => {
    // No word yet: stay on the grid.
    if (!Number.isFinite(d.p)) { r.speed = r.latVel = r.kickVel = 0; return; }
    const age = Math.min(0.7, Math.max(0, d.age));
    // Silent for a while (phone locked, tunnel): roll to a stop instead of racing on.
    const v = d.age > 1.5 ? r.speed * Math.exp(-dt * 1.2) : d.v;
    const want = d.p + (d.v * age) / L;
    const err = (want - r.progress) * L;
    if (d.age > 1.5) r.progress += (v * dt) / L;
    else if (Math.abs(err) > 45) r.progress = want;
    else r.progress += (v * dt + err * Math.min(1, dt * 7)) / L;
    const wantLat = d.lat + d.lv * Math.min(0.22, age);
    r.lateral += Math.abs(wantLat - r.lateral) > 12 ? wantLat - r.lateral : (wantLat - r.lateral) * Math.min(1, dt * 10);
    r.speed = v;
    r.latVel = d.lv;
    r.kickVel = 0;
    r.lineTarget = r.lateral;
    r.air += (d.air - r.air) * Math.min(1, dt * 14);
    r.drifting = d.drift !== 0;
    r.driftDir = d.drift;
    r.boostTimer = d.boost ? 0.25 : 0;
    r.boostMul = d.boost ? c.boostMult : 1;
    r.itemT = r.itemEnv = r.hitT = 0;
    r.itemMul = 1;
  };

  const update: RivalField["update"] = (dt, nowS, player, raceStarted) => {
    // Unwrap player progress.
    if (lastPlayerT === null) playerProgress = player.t > 0.5 ? player.t - 1 : player.t;
    else {
      let d = player.t - lastPlayerT;
      if (d > 0.5) d -= 1;
      if (d < -0.5) d += 1;
      playerProgress += d;
    }
    lastPlayerT = player.t;

    let hit: RivalPlayerHit | null = null;
    contactEvents.length = 0; // Rocket Ships

    for (const r of rivals) {
      const drive = c.net?.(r.id) ?? null;
      if (r.net && !drive) { r.air = 0; r.boostTimer = 0; r.drifting = false; } // that player left: the computer takes the wheel
      r.net = !!drive;
      if (drive) { followNet(r, drive, dt); continue; }
      const sM = frac(r.progress) * L;
      const halfHere = sampleAt(line.halfAt, sM);
      // Narrowest usable width over the next ~1 s, so tapers (start straight 4.5 → 3.5) are met early.
      const vLook = Math.max(0, r.speed);
      const Wh = Math.min(sampleAt(line.usableAt, sM), sampleAt(line.usableAt, sM + vLook * 0.5), sampleAt(line.usableAt, sM + vLook));
      const avoidMax = Math.max(Wh, halfHere - K.AVOID_EDGE_M);
      const latMax = c.lateralMaxAt ? c.lateralMaxAt(frac(r.progress)) : c.lateralMax;
      const turn = turnAhead(r.progress);
      const absTurn = Math.abs(turn);
      const prec = r.prec;

      // --- racing line (geometry) with preview (lag compensation) ---
      const resp = K.LAT_RESPONSE * (0.6 + 0.4 * r.skill) * (r.drifting ? 1.2 : 1);
      const preview = (K.LINE_PREVIEW_MIN + (1 - K.LINE_PREVIEW_MIN) * prec) / resp;
      const lineUse = K.LINE_USE_MIN + (1 - K.LINE_USE_MIN) * prec;
      const sPrev = sM + Math.max(0, r.speed) * preview;
      const lineLat = sampleAt(line.lat, sPrev) * lineUse;
      const bend = Math.min(1, sampleAt(line.kLine, sPrev) * 40); // 0 straight … 1 at R ≤ 40 m
      const noiseAmp = K.LINE_NOISE_MIN_M + K.LINE_NOISE_M * Math.pow(1 - prec, 1.5);
      const noise =
        noiseAmp * (0.6 * Math.sin(nowS * r.noiseW[0] + r.noisePh[0]) + 0.4 * Math.sin(nowS * r.noiseW[1] + r.noisePh[1]));
      const laneW = THREE.MathUtils.lerp(K.LANE_WEIGHT_STRAIGHT, K.LANE_WEIGHT_BEND * (1 - 0.5 * prec), bend);
      let target = lineLat + (r.laneFrac * laneW + r.laneBias * (1 - bend)) * Wh + noise;
      target = THREE.MathUtils.clamp(target, -Wh, Wh);
      r.lineTarget = target;

      // Persona line. Avoidance below still refuses a wall or another hull.
      if (corners.length && raceStarted) {
        const ca0 = cornerAhead(sM);
        const cn0 = ca0 ? corners[ca0.idx] : null;
        if (cn0 && r.persona === "aggressive") {
          target = THREE.MathUtils.lerp(target, THREE.MathUtils.clamp(-cn0.dir * Wh * 0.78, -Wh, Wh), 0.62);
        } else if (cn0 && r.persona === "risky") {
          target = THREE.MathUtils.lerp(target, THREE.MathUtils.clamp(cn0.dir * Wh * 0.88, -Wh, Wh), 0.58);
        } else if (r.persona === "blocker") {
          target = THREE.MathUtils.lerp(target, lineLat, 0.35);
        }
      }

      // Overtake (inside / outside of the next corner) and defend a position.
      // Avoidance below still refuses to drive through another hull or a wall.
      if (raceStarted) {
        let ahead: { prog: number; lat: number } | null = null;
        let aheadD = 28;
        let threat: { lat: number } | null = null;
        let threatD = -22;
        const consider = (prog: number, lat: number) => {
          const dLong = wrapM((prog - r.progress) * L);
          if (dLong > 1.2 && dLong < aheadD && Math.abs(lat - r.lateral) < 5.5) {
            ahead = { prog, lat };
            aheadD = dLong;
          }
          if (dLong < -0.6 && dLong > threatD && Math.abs(lat - r.lateral) < 6.5) {
            threat = { lat };
            threatD = dLong;
          }
        };
        for (const o of rivals) if (o !== r) consider(o.progress, o.lateral);
        consider(playerProgress, player.lateral);
        if (ahead) {
          const ca = corners.length ? cornerAhead(sM) : null;
          const cn = ca ? corners[ca.idx] : null;
          const blocked = ahead as { lat: number };
          let side = Math.sign(r.lineTarget - blocked.lat) || (r.lateral >= blocked.lat ? 1 : -1);
          if (cn && r.persona === "aggressive") side = -cn.dir || side;
          else if (cn && r.persona === "risky") side = cn.dir || -side;
          else if (r.persona === "blocker") side = Math.sign(blocked.lat - r.lateral) || side;
          const gap = r.persona === "aggressive" ? K.AVOID_LAT * 0.85 : r.persona === "risky" ? K.AVOID_LAT + 1.15 : K.AVOID_LAT + 0.35;
          const want = THREE.MathUtils.clamp(blocked.lat + side * gap, -avoidMax, avoidMax);
          const mix = r.persona === "steady" ? 0.42 : r.persona === "aggressive" ? 0.9 : r.persona === "risky" ? 0.8 : 0.72;
          target = THREE.MathUtils.lerp(target, want, mix);
        }
        if (threat && (r.persona === "blocker" || r.persona === "aggressive")) {
          const defend = threat as { lat: number };
          const want = THREE.MathUtils.clamp(defend.lat, -avoidMax, avoidMax);
          target = THREE.MathUtils.lerp(target, want, r.persona === "blocker" ? 0.92 : 0.28);
        }
      }

      // --- Coin Hunt: nearest reachable coin ahead overrides the line ---
      r.coinTarget = c.seekCoinAhead || c.seekCoin ? coinTargetFor(r, avoidMax) : null;
      if (r.coinTarget != null) target = THREE.MathUtils.clamp(r.coinTarget, -avoidMax, avoidMax);

      // --- avoidance ---
      let blockerSpeed = Infinity;
      const avoidMul = r.coinTarget != null ? K.COIN_AVOID_MUL : 1;
      const avoid = (otherProg: number, otherLat: number, otherSpeed: number, otherId: string) => {
        const dLong = wrapM((otherProg - r.progress) * L);
        const dLat = otherLat - r.lateral;
        const padW = contactHalfLat(r.id) + contactHalfLat(otherId) - K.SHIP_WIDTH_M; // [drive-feel wide-contact] 0 for two normal ships
        const avoidLat = K.AVOID_LAT + padW; // [drive-feel wide-contact]
        if (Math.abs(dLong) < K.AVOID_LONG_M && Math.abs(dLat) < avoidLat) {
          // Cars ahead are dodged in full; cars behind only nudge (the leader keeps its line).
          const w =
            (1 - Math.abs(dLong) / K.AVOID_LONG_M) * (1 - Math.abs(dLat) / avoidLat) * (dLong >= 0 ? 1 : K.AVOID_BEHIND_MUL);
          let away = dLat === 0 ? (r.lateral >= 0 ? 1 : -1) : -Math.sign(dLat);
          // Precision rivals pass on the side of their racing line when there is room there.
          const lineSide = Math.sign(r.lineTarget - otherLat);
          if (prec >= K.DRIFT_SMART_SKILL && lineSide !== 0 && Math.abs(otherLat + lineSide * avoidLat) <= avoidMax) away = lineSide;
          if (Math.abs(r.lateral) > Wh * 0.7 && Math.sign(r.lateral) === away) away = -away;
          target += away * K.AVOID_PUSH * Wh * w * 2 * avoidMul;
          // Same lane, ahead and inside the follow window → hold a ~1 ship-width nose-to-tail gap.
          if (dLong > 0 && dLong < K.FOLLOW_GAP_M + 2.5 && Math.abs(dLat) < (K.SHIP_WIDTH_M + padW) * K.BLOCK_LAT * 1.4) // [drive-feel wide-contact] pair width
            blockerSpeed = Math.min(blockerSpeed, otherSpeed + (dLong - K.FOLLOW_GAP_M) * K.FOLLOW_GAIN);
        }
      };
      for (const o of rivals) if (o !== r) avoid(o.progress, o.lateral, o.speed, o.id); // [drive-feel wide-contact]
      avoid(playerProgress, player.lateral, player.speed, c.playerId ?? "dogelon");
      target = THREE.MathUtils.clamp(target, -avoidMax, avoidMax);
      if (c.packSteer) target = c.packSteer({ index: rivals.indexOf(r), id: r.id, t: frac(r.progress), lat: r.lateral, speed: r.speed, target, hw: halfHere, boosting: r.boostTimer > 0 });

      // --- lateral dynamics: rate-limited like a steering input (never past lateralMax) ---
      const personaRate = r.persona === "aggressive" || r.persona === "risky" ? 1 : 0.9;
      const rateMax = K.LAT_RATE_MAX * (c.lateralRateMulAt?.(frac(r.progress)) ?? 1) * (r.coinTarget != null ? 1 : 0.85 + 0.15 * prec) * personaRate;
      // r1 task 12: hold the grid column until the start (no pre-race lateral creep off the 3-column grid).
      r.latVel = raceStarted ? THREE.MathUtils.clamp((target - r.lateral) * resp * (r.coinTarget != null ? 1.6 : 1), -rateMax, rateMax) : 0;
      r.lateral += r.latVel * dt + r.kickVel * dt;
      r.kickVel *= Math.exp(-K.KICK_DECAY * dt);
      if (Math.abs(r.lateral) > latMax) {
        r.lateral = Math.sign(r.lateral) * latMax;
        r.kickVel = 0;
      }
      // Bumps don't shove a rival's hull off the road edge (it still drifts off on its own if the line says so).
      const edgeHold = Math.max(0, halfHere - K.EDGE_HOLD_M);
      if (Math.abs(r.lateral) > edgeHold && Math.abs(target) <= edgeHold && Math.sign(r.kickVel) === Math.sign(r.lateral)) {
        r.kickVel = 0;
        r.lateral = Math.sign(r.lateral) * edgeHold;
      }

      // --- R3 item boost envelope + hit window ---
      if (r.hitT > 0) r.hitT = Math.max(0, r.hitT - dt);
      if (r.itemT > 0) {
        r.itemT = Math.max(0, r.itemT - dt);
        r.itemEnv = Math.min(1, r.itemEnv + dt / K.ITEM_BOOST_EASE_IN_S);
      } else if (r.itemEnv > 0) {
        r.itemEnv = Math.max(0, r.itemEnv - dt / K.ITEM_BOOST_EASE_OUT_S);
        if (r.itemEnv === 0) r.itemMul = 1;
      }
      // --- boost timers (player semantics: cooldown starts after boost ends) ---
      if (r.boostTimer > 0) {
        r.boostTimer -= dt;
        if (r.boostTimer <= 0) {
          r.boostTimer = 0;
          r.boostMul = 1;
          r.boostCd = c.boostCooldown + r.boostCdExtra;
          r.boostCdExtra = 0;
        }
      } else if (r.boostCd > 0) {
        r.boostCd = Math.max(0, r.boostCd - dt);
      }

      // --- drift / mini-turbo: corner table timing, player's thresholds ---
      const v = Math.max(1, r.speed);
      if (corners.length) {
        const ca = cornerAhead(sM);
        if (!r.drifting) {
          if (raceStarted && ca && r.speed >= c.driftMinSpeed && ca.idx !== r.skipCorner) {
            const cn = corners[ca.idx]!;
            const entryBias = r.persona === "aggressive" ? 0.18 : r.persona === "risky" ? -0.12 : r.persona === "blocker" ? 0.04 : 0;
            const lead = v * Math.max(0.04, K.DRIFT_ENTRY_LEAD_S + r.jitterIn + entryBias);
            if (ca.dIn <= lead && ca.dOut > v * 0.3) {
              // planned hold: from now to the corner exit + track-out
              const exitLead = v * (K.DRIFT_EXIT_LEAD_S + r.jitterOut);
              const holdS = (ca.dOut + exitLead) / v;
              // MT would be dropped if a boost/cooldown is still running at release
              const busyS = r.boostTimer > 0 ? r.boostTimer + c.boostCooldown + r.boostCdExtra : r.boostCd;
              const smart = prec >= K.DRIFT_SMART_SKILL;
              if (holdS < c.driftChargeBlue + 0.05 || (smart && busyS > holdS)) {
                r.skipCorner = ca.idx; // not worth it: drag without a mini-turbo
              } else {
                r.drifting = true;
                r.driftDir = cn.dir;
                r.driftCharge = 0;
                r.driftCorner = ca.idx;
                r.driftExitS = (sM + ca.dOut + exitLead) % L;
              }
            }
          }
          if (ca && ca.idx !== r.skipCorner && ca.dIn > v * 1.5) {
            // re-roll timing error for the next corner (precision 1 → ~0)
            const j = K.DRIFT_TIMING_JITTER_S * (1 - prec);
            r.jitterIn = (rng() * 2 - 1) * j;
            r.jitterOut = (rng() * 2 - 1) * j;
          }
          if (ca && ca.idx === r.skipCorner && ca.dOut < 0.5) r.skipCorner = -1;
        } else {
          r.driftCharge += dt;
          const past = wrapM(sM - r.driftExitS) >= 0;
          if (r.speed < c.driftMinSpeed) releaseDrift(r);
          else if (past) {
            // precision rivals stretch a little to reach the next tier / clear a running cooldown
            const tiers = [c.driftChargeBlue, c.driftChargeOrange, pinkAllowed ? (c.driftChargePink ?? Infinity) : Infinity];
            const next = tiers.find((x) => x > r.driftCharge) ?? Infinity;
            const stretch = K.DRIFT_TIER_STRETCH_S * prec * (r.persona === "risky" ? 2.1 : r.persona === "aggressive" ? 1.35 : r.persona === "steady" ? 0.65 : 0.85);
            const overS = wrapM(sM - r.driftExitS) / v;
            const busy = r.boostTimer > 0 || r.boostCd > 0;
            const wantTier = next - r.driftCharge <= stretch - overS;
            const wantCd = busy && r.boostTimer <= 0 && r.boostCd <= stretch - overS;
            if (!(wantTier || wantCd) || overS > stretch) releaseDrift(r);
          }
        }
      } else {
        // Legacy lookahead fallback (course without corners).
        const enterTurn = K.DRIFT_ENTER_TURN / Math.max(0.5, r.skill);
        if (!r.drifting) {
          if (raceStarted && absTurn > enterTurn && r.speed >= c.driftMinSpeed) {
            r.drifting = true;
            r.driftDir = Math.sign(turn) || 1;
            r.driftCharge = 0;
          }
        } else if (absTurn < K.DRIFT_EXIT_TURN || r.speed < c.driftMinSpeed) releaseDrift(r);
        else r.driftCharge += dt;
      }

      // --- target speed (braking points from the line's severity profile) ---
      const gapM = (r.progress - playerProgress) * L;
      const rbTarget = rubberBandMul(gapM, diffRow.catchUpMul, diffRow.rbBehindStartM, diffRow.rbBehindFullM);
      r.rbMul += (rbTarget - r.rbMul) * Math.min(1, K.RB_RATE * dt);
      const sevBlend = r.persona === "risky" ? prec * 0.5 : r.persona === "aggressive" ? prec * 0.78 : prec;
      let sev = THREE.MathUtils.lerp(sampleAt(line.sevRaw, sM), sampleAt(line.sev, sM), sevBlend);
      if (r.persona === "risky") sev *= 0.62;
      else if (r.persona === "aggressive") sev *= 0.82;
      else if (r.persona === "steady") sev *= 0.7;
      const corner = 1 - K.CORNER_SLOW * (1 - r.skill * 0.5) * sev;
      // Cruise only. Catch-up can close a gap up to the player's top speed, never past it.
      const cruise = Math.min(c.maxSpeed * K.CATCHUP_SPEED_CAP, c.maxSpeed * r.topMul * r.rbMul);
      let targetSpeed = cruise * corner;

      // --- occasional straight-line boost (as if pressing Space) ---
      if (
        raceStarted &&
        r.boostTimer <= 0 &&
        r.boostCd <= 0 &&
        !r.drifting &&
        absTurn < K.BOOST_STRAIGHT_MAX_TURN &&
        r.speed > c.maxSpeed * 0.6
      ) {
        // precision rivals keep the boost for after a drift corner instead of wasting the cooldown into it
        const ca = corners.length ? cornerAhead(sM) : null;
        const saveForMt =
          r.persona !== "aggressive" &&
          r.persona !== "risky" &&
          ca != null &&
          prec >= K.DRIFT_SMART_SKILL &&
          ca.dIn > 0 &&
          ca.dIn < v * (c.boostDuration + c.boostCooldown + K.BOOST_EXTRA_COOLDOWN_MIN);
        const leadingBig = gapM > K.RB_AHEAD_START_M;
        const behind = gapM < -(diffRow.rbBehindStartM ?? K.RB_BEHIND_START_M);
        const personaBoost = r.persona === "steady" ? 0.35 : r.persona === "blocker" ? 0.55 : r.persona === "aggressive" ? 1.45 : 1.05;
        const chance = leadingBig || saveForMt ? 0 : diffRow.boostChance * r.skill * personaBoost * (behind ? 1.35 : 1);
        if (rng() < chance * dt && startRivalBoost(r, c.boostDuration, c.boostMult)) {
          // Same  cooldown as the player. No extra personal lockout.
          r.boostCdExtra = 0;
        }
      }
      const itemF = 1 + (r.itemMul - 1) * r.itemEnv;
      const boostF = r.boostTimer > 0 ? r.boostMul : 1;
      targetSpeed *= itemF * boostF;
      // The computer racers draft too, a little.
      let towed = false;
      for (const o of rivals) {
        const d = o === r ? 0 : wrapM((o.progress - r.progress) * L);
        if (d > K.FOLLOW_GAP_M && d < K.SLIP_MAX_M && Math.abs(o.lateral - r.lateral) < K.SLIP_LAT) { towed = true; break; }
      }
      const towF = towed && raceStarted ? K.AI_TOW : 1;
      targetSpeed *= towF;
      // A boost or an item may exceed cruise, up to the same multiplier the player gets. Catch-up may not.
      const speedCeil = c.maxSpeed * Math.max(boostF, itemF, towF);
      if (targetSpeed > speedCeil) targetSpeed = speedCeil;
      if (blockerSpeed < targetSpeed) targetSpeed = Math.max(blockerSpeed, 0);
      if (!raceStarted) targetSpeed = 0;

      const accelPersona = r.persona === "aggressive" ? 1.08 : r.persona === "risky" ? 1.04 : r.persona === "steady" ? 1 : 0.96;
      const accel = c.accel * K.ACCEL_MUL * accelPersona * boostF * itemF;
      if (r.speed < targetSpeed) r.speed = Math.min(targetSpeed, r.speed + accel * dt);
      else r.speed = Math.max(targetSpeed, r.speed - accel * 0.6 * dt);
      if (r.drifting) r.speed = Math.max(0, r.speed - c.driftSpeedDrag * dt);
      const runCeil = c.maxSpeed * Math.max(r.boostTimer > 0 ? r.boostMul : 1, r.itemEnv > 0 ? r.itemMul : 1, towF);
      if (r.speed > runCeil) r.speed = runCeil;
      if (c.offroad) r.speed = c.offroad(r.speed, Math.max(0, Math.abs(r.lateral) - halfHere), dt, r.boostTimer > 0);
      if (c.packSpeed) r.speed = c.packSpeed({ index: rivals.indexOf(r), id: r.id, t: frac(r.progress), lat: r.lateral, speed: r.speed, dt, boosting: r.boostTimer > 0 });

      r.progress += (r.speed * dt) / L;
    }

    // --- rival ↔ rival separation (r1): never sit inside each other; keep ≥ ~1 ship width where room allows ---
    for (let i = 0; i < rivals.length; i++) {
      for (let j = i + 1; j < rivals.length; j++) {
        const a = rivals[i]!;
        const b = rivals[j]!;
        const dLong = wrapM((b.progress - a.progress) * L);
        const dLat = b.lateral - a.lateral;
        const pairW = contactHalfLat(a.id) + contactHalfLat(b.id); // [drive-feel wide-contact] = SHIP_WIDTH_M for two normal ships
        const sepLat = K.SEP_LAT_M + pairW - K.SHIP_WIDTH_M; // [drive-feel wide-contact]
        if (Math.abs(dLong) >= K.SHIP_LENGTH_M + pairW * 0.5 || Math.abs(dLat) >= sepLat) continue;
        const s = dLat !== 0 ? Math.sign(dLat) : i % 2 === 0 ? 1 : -1;
        const need = (sepLat - Math.abs(dLat)) * 0.5;
        const step = Math.min(need, K.SEP_RATE * dt);
        const lim = (r: Rival) => Math.max(0, sampleAt(line.halfAt, frac(r.progress) * L) - K.AVOID_EDGE_M);
        const la = THREE.MathUtils.clamp(a.lateral - s * step, -lim(a), lim(a));
        const lb = THREE.MathUtils.clamp(b.lateral + s * step, -lim(b), lim(b));
        // If one side is pinned at the edge, the other takes the whole correction.
        const shortA = Math.abs(a.lateral - s * step - la), shortB = Math.abs(b.lateral + s * step - lb);
        if (!a.net) a.lateral = THREE.MathUtils.clamp(la - s * shortB, -lim(a), lim(a));
        if (!b.net) b.lateral = THREE.MathUtils.clamp(lb + s * shortA, -lim(b), lim(b));
        // Still nose-in-tail inside a ship width laterally → the rear ship cannot be faster than the front.
        if (Math.abs(b.lateral - a.lateral) < pairW) { // [drive-feel wide-contact]
          const behind = dLong > 0 ? a : b;
          const front = dLong > 0 ? b : a;
          if (!behind.net && behind.speed > front.speed) behind.speed = front.speed;
        }
      }
    }

    // --- rival ↔ rival contact (no audio) ---
    // Rocket Ships R2: shared-box OBB contact (equal mass, 50/50 push, side-swipe shove); replaces HIT_LAT/HIT_LONG kicks.
    for (let i = 0; i < rivals.length; i++) {
      for (let j = i + 1; j < rivals.length; j++) {
        const a = rivals[i]!;
        const b = rivals[j]!;
        if (Math.abs(wrapM((b.progress - a.progress) * L)) >= K.HIT_LONG_M) continue; // broad phase
        if (a.speed < 1 && b.speed < 1) continue;
        const ct = shipContact(rivalWorld(a, wA), rivalWorld(b, wB));
        if (!ct) continue;
        applyToRival(a, wA, ct.pushA, ct.dvA);
        applyToRival(b, wB, ct.pushB, ct.dvB);
        if (ct.event.impulse > 0) {
          a.lastRivalHit = b.lastRivalHit = nowS;
          contactEvents.push(ct.event);
        }
      }
    }
    // end Rocket Ships R2 rival ↔ rival

    // --- rival ↔ player contact + slipstream detection ---
    let drafting = 0;
    let wakeOf = -1;
    for (const r of rivals) {
      const dLong = wrapM((playerProgress - r.progress) * L); // >0: player ahead of rival
      const dLat = player.lateral - r.lateral;
      if (
        -dLong >= K.SLIP_MIN_M &&
        -dLong <= K.SLIP_MAX_M &&
        Math.abs(dLat) < K.SLIP_LAT - dLong * K.SLIP_SPREAD &&
        r.speed > c.maxSpeed * 0.4 &&
        player.speed >= c.maxSpeed * K.SLIP_MIN_SPEED_FRAC
      ) {
        const near = 1 - 0.5 * ((-dLong - K.SLIP_MIN_M) / (K.SLIP_MAX_M - K.SLIP_MIN_M));
        if (near > drafting) { drafting = near; wakeOf = rivals.indexOf(r); }
      }
      // Rocket Ships R2: with the D1 world state, shared-box contact + world push/Δv for the player.
      if (player.world) {
        if (hit || Math.abs(dLong) >= K.HIT_LONG_M) continue; // broad phase
        if (Math.abs(player.speed) < 1 && r.speed < 1) continue;
        const ct = shipContact({ id: (c.playerId ?? "dogelon") as ShipId, mass: c.playerMass, ...player.world }, rivalWorld(r, wB));
        if (!ct) continue;
        applyToRival(r, wB, ct.pushB, ct.dvB);
        const fresh = ct.event.impulse > 0 && nowS - r.lastPlayerHit >= K.HIT_COOLDOWN;
        if (ct.event.impulse > 0) contactEvents.push(ct.event);
        if (fresh) r.lastPlayerHit = nowS;
        const sideHit = Math.abs(ct.normalX * wB.rx + ct.normalZ * wB.rz) > 0.7;
        hit = {
          lateralNudge: 0,
          speedMul: 1, // equal mass: the rear-end speed trade comes from dv
          punchFrac: fresh ? THREE.MathUtils.clamp(ct.event.impulse / 5, 0.3, 1.5) : 0,
          push: ct.pushA,
          dv: ct.dvA,
          event: sideHit ? "side" : "rear",
          kind: ct.kind,
          contact: ct.event,
        };
        continue;
      }
      // end Rocket Ships R2 player contact; legacy test below runs only without player.world
      if (hit || Math.abs(dLong) >= K.HIT_LONG_M || Math.abs(dLat) >= K.HIT_LAT + contactHalfLat(r.id) - CONTACT_HALF_LAT) continue; // [drive-feel wide-contact]
      if (nowS - r.lastPlayerHit < K.HIT_COOLDOWN) continue;
      if (Math.abs(player.speed) < 1 && r.speed < 1) continue;
      r.lastPlayerHit = nowS;
      const s = dLat === 0 ? (r.lateral >= 0 ? -1 : 1) : Math.sign(dLat); // player's side
      r.kickVel -= s * K.HIT_LAT_KICK;
      const playerBehind = dLong < 0;
      r.speed *= playerBehind ? K.HIT_SPEED_MUL_FRONT : K.HIT_SPEED_MUL_BEHIND;
      hit = {
        lateralNudge: s * K.HIT_PLAYER_NUDGE,
        speedMul: playerBehind ? K.HIT_SPEED_MUL_BEHIND : K.HIT_SPEED_MUL_FRONT,
        punchFrac: K.HIT_BUMP_PUNCH_FRAC,
      };
    }
    slipRest = Math.max(0, slipRest - dt);
    let sling = 0;
    if (drafting && raceStarted) {
      if (slipRest <= 0) slipCharge = Math.min(K.SLIP_CHARGE_S, slipCharge + dt * drafting * (c.slipRate ?? 1));
      slip.on = wakeOf;
      if (slipCharge >= K.SLIP_CHARGE_S) sling = 1;
    } else {
      // Swerving out to pass cashes in what has built up.
      if (slip.on >= 0 && slipCharge >= K.SLIP_CHARGE_S * K.SLIP_PULL_OUT && raceStarted && player.speed > c.maxSpeed * K.SLIP_MIN_SPEED_FRAC) sling = slipCharge / K.SLIP_CHARGE_S;
      else slipCharge = Math.max(0, slipCharge - K.SLIP_DECAY * dt);
      slip.on = -1;
    }
    const pull = drafting && raceStarted ? drafting : 0;
    slip.tow += (pull - slip.tow) * (1 - Math.exp(-dt * (pull > slip.tow ? K.SLIP_TOW_IN : K.SLIP_TOW_OUT)));
    if (slip.tow < 0.002) slip.tow = 0;
    slip.charge = slipCharge / K.SLIP_CHARGE_S;
    slipActive = slipCharge >= K.SLIP_ACTIVE_S;

    leanDt = dt;
    if (raceStarted) {
      const rank = [{ id: "player", p: playerProgress }, ...rivals.map((r) => ({ id: r.id, p: r.progress }))].sort((a, b) => b.p - a.p);
      const ids = rank.map((e) => e.id);
      if (prevRank.length === ids.length) {
        const at = new Map(ids.map((id, i) => [id, i]));
        const progOf = (id: string) => (id === "player" ? playerProgress : rivals.find((r) => r.id === id)?.progress ?? 0);
        for (let i = 0; i < prevRank.length; i++) {
          for (let j = i + 1; j < prevRank.length; j++) {
            const a = prevRank[i]!;
            const b = prevRank[j]!;
            if ((at.get(a) ?? 0) > (at.get(b) ?? 0) && Math.abs(progOf(a) - progOf(b)) * L < 40) overtakes++;
          }
        }
      }
      prevRank = ids;
    }
    const holes = (curve as unknown as { userData?: { packHoles?: { t0: number; t1: number; tRamp0: number; tLandEnd: number; lipY: number; landY: number; minSafe: number }[] } }).userData?.packHoles;
    if (holes && holes.length) {
      for (const r of rivals) {
        const u = frac(r.progress);
        const h = holes.find((g) => u >= g.tRamp0 && u <= g.tLandEnd);
        if (h && !r.net) r.speed = Math.max(r.speed, h.minSafe + 2);
      }
    }
    for (const r of rivals) place(r);
    return { hit, slipstreamReady: sling > 0, slipPower: sling, contacts: contactEvents.slice() }; // Rocket Ships: contacts
  };

  const getRacePositions: RivalField["getRacePositions"] = (playerLap, playerT, lapBase = 1) => {
    const pp = playerLap - lapBase + frac(playerT);
    const order: RacePositionEntry[] = [
      { id: "player", lap: playerLap, t: frac(playerT), progress: pp, isPlayer: true },
      ...rivals.map((r) => ({
        id: r.id,
        lap: Math.floor(r.progress) + lapBase,
        t: frac(r.progress),
        progress: r.progress,
        isPlayer: false,
      })),
    ].sort((a, b) => b.progress - a.progress);
    return { position: order.findIndex((e) => e.isPlayer) + 1, total: order.length, order };
  };

  return {
    update,
    slip,
    consumeSlipstream: () => {
      slipCharge = 0;
      slip.charge = 0;
      slipRest = K.SLIP_REST_S;
      slipActive = false;
    },
    get slipstreamActive() {
      return slipActive;
    },
    playerPosition: () => {
      let ahead = 0;
      for (const r of rivals) if (r.progress > playerProgress) ahead++;
      return ahead + 1;
    },
    getRacePositions,
    getRivalStates: () =>
      rivals.map((r, index) => ({
        index,
        id: r.id,
        position: r.group.position,
        progress: r.progress,
        lateral: r.lateral,
        boosting: r.boostTimer > 0,
        drifting: r.drifting,
      })),
    debugStage: (i, s) => {
      const r = rivals[i];
      if (!r) return;
      Object.assign(r, s);
      if (s.lateral !== undefined) r.lineTarget = s.lateral;
      place(r);
    },
    debugStates: () =>
      rivals.map((r, index) => ({
        index,
        id: r.id,
        skill: r.skill,
        precision: r.prec,
        topMul: r.topMul,
        persona: r.persona,
        progress: r.progress,
        speed: r.speed,
        lateral: r.lateral,
        lineLat: sampleAt(line.lat, frac(r.progress) * L),
        lineTarget: r.lineTarget,
        coinTarget: r.coinTarget,
        drifting: r.drifting,
        driftCharge: r.driftCharge,
        boosting: r.boostTimer > 0,
        item: { t: r.itemT, env: r.itemEnv, mul: r.itemMul, hitT: r.hitT, speed: r.speed },
        mt: { ...r.mt },
        laneFrac: r.laneFrac,
        leanRoll: r.leanRoll,
        leanYaw: r.leanYaw,
        visual: (() => {
          const v = r.group.userData.rivalVisual as THREE.Object3D | undefined;
          return v ? { rotZ: v.rotation.z, rotY: v.rotation.y } : null;
        })(),
      })),
    racingLine: line,
    notifyRivalPickup: (rivalIndex, boxId, kind) => {
      const r = rivals[rivalIndex];
      if (!r) return;
      const e: RivalPickupEvent = { rivalIndex, rivalId: r.id, boxId, kind };
      pickupListeners.forEach((fn) => fn(e));
    },
    onRivalPickup: (fn) => {
      pickupListeners.add(fn);
      return () => pickupListeners.delete(fn);
    },
    netState: (i) => { const r = rivals[i]!; return { p: r.progress, lat: r.lateral, v: r.speed, lv: r.latVel + r.kickVel, drift: r.drifting ? r.driftDir : 0, boost: r.boostTimer > 0 || r.itemEnv > 0.3 && r.itemMul > 1 }; },
    myProgress: () => playerProgress,
    isNet: (i) => !!rivals[i]?.net,
    hitRival: (rivalIndex) => {
      const r = rivals[rivalIndex];
      if (!r || r.net) return;
      r.speed *= K.ITEM_HIT_SPEED_MUL;
      r.hitT = K.ITEM_HIT_SLOW_S;
      r.itemT = 0;
      r.itemEnv = 0;
      r.itemMul = 1;
      r.kickVel += (rng() < 0.5 ? -1 : 1) * K.ITEM_HIT_LAT_KICK;
      r.boostTimer = 0;
      r.boostMul = 1;
      r.drifting = false;
      r.driftCharge = 0;
      r.driftCorner = -1;
    },
    boostRival: (i, sec, mult) => {
      const r = rivals[i];
      if (!r || r.net || !(sec > 0) || !(mult > 0) || r.hitT > 0) return;
      const active = r.itemT > 0 || r.itemEnv > 0;
      r.itemT = Math.max(r.itemT, sec);
      r.itemMul = active ? Math.max(r.itemMul, mult) : mult;
    },
    dragRival: (i, sec, mult) => {
      const r = rivals[i];
      if (!r || r.net || r.hitT > 0) return;
      r.itemT = sec;
      r.itemMul = mult;
    },
    isRivalBoosting: (i) => {
      const r = rivals[i];
      return !!r && (r.itemT > 0 || r.boostTimer > 0);
    },
    rivalSpeed: (i) => rivals[i]?.speed ?? 0,
    personaOf: (i) => rivals[i]?.persona,
    reset: (slots?: number[]) => {
      if (slots && slots.length) rivalSlots = slots.slice(0, rivals.length);
      rivals.forEach((r, i) => {
        r.progress = gridProgress(i);
        r.lateral = gridLateral(i);
        r.speed = 0;
        r.latVel = 0;
        r.kickVel = 0;
        r.rbMul = 1;
        r.boostTimer = 0;
        r.boostCd = rng() * 3;
        r.boostCdExtra = 0;
        r.boostMul = 1;
        r.itemT = 0;
        r.itemMul = 1;
        r.itemEnv = 0;
        r.hitT = 0;
        r.drifting = false;
        r.driftCharge = 0;
        r.driftCorner = -1;
        r.skipCorner = -1;
        r.leanRoll = 0;
        r.leanYaw = 0;
        r.poseYaw = r.poseRoll = r.posePitch = 0; // Rocket Ships
        r.poseLat = r.lateral; // Rocket Ships
        r.mt = { blue: 0, orange: 0, pink: 0, dropped: 0 };
        place(r);
      });
      lastPlayerT = null;
      playerProgress = 0;
      slipCharge = 0;
      slipRest = slip.tow = slip.charge = 0;
      slip.on = -1;
      slipActive = false;
      overtakes = 0;
      prevRank = [];
    },
    overtakes: () => overtakes,
    total: () => rivals.length + 1,
    dispose: () => {
      pickupListeners.clear();
      for (const r of rivals) r.group.remove(r.glow);
      for (const m of glowMats) m.dispose();
      glowTex.dispose();
    },
  };
}

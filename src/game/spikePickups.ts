import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { inZone, resolveHalfWidthAt, resolveKickers, resolveStartZone } from "./spikeDecor3d";
import { newSweepFrame, newSweepSample, resolveSweepApi, sweepFrame } from "./spikeSweep";

/**
 * Spike pickups — MK-style item boxes + coins placed on the lap spline.
 *
 * Visual only + events: this module never chooses items or applies effects.
 *
 * API (stable; Item Juice builds bursts/effects on top of these events):
 *   const pk = createPickups({ scene, curve: trackCurve, lateralMax, theme });
 *   pk.update(dt, playerWorldPos, timeSeconds)   // once per frame, after ship moves
 *   pk.setTheme("highway" | "olympus" | "belt")
 *   pk.onBox(({ pos, index, t }) => ...)          // returns unsubscribe()
 *   pk.onCoin(({ pos, total, index, t }) => ...)  // returns unsubscribe()
 *   pk.getCoins()                                 // coins collected so far
 *   pk.group                                      // THREE.Object3D root (all pickups)
 *   pk.dispose()                                  // frees every geo/mat/texture
 * Payload `pos` is a fresh Vector3 clone of the pickup's world centre (safe to keep).
 * Boxes respawn after boxRespawn (3s), coins after coinRespawn (8s).
 * Draw calls (Spike Art v2): boxes 1 (InstancedMesh) + coins 1 (InstancedMesh,
 * single atlas material) + 2 halo Points = 4 total regardless of count. All GPU
 * resources are owned here and freed in dispose().
 * Layout (QA): group.userData.pickupLayout = { boxRows, coinLines, hintsUsed, ... }.
 */
export type PickupTheme = "highway" | "olympus" | "belt";

export type PickupEvent = {
  /** Index within its kind (box or coin). */
  index: number;
  /** World position of the pickup (fresh clone; safe to keep). */
  pos: THREE.Vector3;
  /** Lap fraction (0..1) the pickup sits at. */
  t: number;
};
export type CoinEvent = PickupEvent & { total: number };

export type PickupsHandle = {
  update: (dt: number, playerPos: THREE.Vector3, time: number, rivals?: { index: number; position: THREE.Vector3 }[]) => void;
  setTheme: (theme: PickupTheme) => void;
  dispose: () => void;
  /** Subscribe; returns an unsubscribe fn. */
  onCoin: (cb: (e: CoinEvent) => void) => () => void;
  onBox: (cb: (e: PickupEvent) => void) => () => void;
  onRivalBox: (cb: (e: PickupEvent & { rivalIndex: number }) => void) => () => void;
  /** Coins the player has collected. */
  getCoins: () => number;
  /** Coins each rival has taken, indexed like getRivalStates(). */
  getRivalCoins: () => number[];
  /** Coin Hunt: take up to `n` coins from rival `index`. Never goes below 0. */
  dropRivalCoins: (index: number, n: number) => number;
  /** Lateral of the next live coin just ahead of lap fraction t, or null. */
  coinLateralNear: (t: number) => number | null;
  /** Boxes collected so far (QA/debug). */
  getBoxes: () => number;
  /** Root Object3D holding all pickup meshes/halos. */
  group: THREE.Object3D;
  /** Drive Feel D6: Coin Hunt TIME UP — coins freeze in place, stay visible, become untouchable; getCoins() stops changing. */
  freezeCoins?: () => void;
};

export type PickupsOptions = {
  scene: THREE.Scene;
  /** Same closed spline spike3d drives on (trackCurve). */
  curve: THREE.Curve<THREE.Vector3>;
  /** Max |lateral| for coins, one value for the whole lap (legacy). See lateralMaxAt. */
  lateralMax?: number;
  /**
   * Per-lap-position coin lateral limit (t = lap fraction 0..1). When given it
   * OVERRIDES lateralMax and is read at each coin's own t. With neither, coins
   * use 0.6 × halfWidthAt(t). Coins always stay ≥ 0.45 m inside the edge.
   */
  lateralMaxAt?: (t: number) => number;
  /** Road half-width; pickups stay ≥0.45 inside the edge. Default curve.userData.roadHalfWidth ?? 2.025. */
  roadHalfWidth?: number;
  theme?: PickupTheme;
  /**
   * Explicit item-box rows (overrides defaults and pickupHints; `[]` = none).
   * Default: 8 rows per lap at any course length, evenly
   * spread (5 boxes each, 6 on the start straight), or at pickupHints
   * (missing rows are filled at the points farthest from other rows + start).
   */
  boxRows?: { t: number; count: number }[];
  /**
   * Explicit coin lines (overrides defaults; `[]` = none). Default: 5-coin lines,
   * count = clamp(round(8 * len / 104), 8, 12) per lap, placed in the gaps
   * between box rows with >= 15 m clear of any row (and 10 m of the start line).
   */
  coinLines?: { t: number; count: number; lateral: number; weave?: number }[];
  /**
   * Optional lap fractions (0..1) for default box rows (straights / hairpin
   * exits), e.g. from Track Mesh. Default: curve.userData.pickupHints. Ignored
   * when boxRows is given or when empty. Clamped to 0.03..0.97 (clear of
   * start/finish), deduped (>= min(40 m, len/8) apart), sorted; if more than 4
   * remain, 4 are picked spread evenly; if fewer, the rest are filled.
   */
  pickupHints?: number[];
  boxRespawn?: number;
  coinRespawn?: number;
};

// Spike Art v2: bigger, higher, brighter (reads from the chase cam).
const BOX_SIZE = 0.86;
const BOX_Y = 1.0; // above spline (ship rides at +0.55)
const BOX_RADIUS = 1.2; // pickup distance (3D, centre to ship)
/** Box rows keep at least this far inside the road edge (m). */
const BOX_EDGE_INSET = 1.0;
/** Box spacing across a row (m): capped so wide roads don't look sparse/edge-to-edge. */
const BOX_SPACING_MAX = 3.2;
/** Boxes per default row; the wide start straight gets one more. */
const BOX_ROW_COUNT = 5;
const BOX_ROW_COUNT_START = 6;
/** halfWidthAt(t) > this × base half-width ⇒ "start straight" (wide zone). */
const START_WIDE_RATIO = 1.15;
/** Coin spread target: widest coin of a pattern reaches this × halfWidthAt(t). */
const COIN_SPREAD_FRAC = 0.6;
/** Widest |lateral (+weave)| in DEFAULT_COIN_LINES (patterns are authored on a ±0.7 band). */
const COIN_PATTERN_MAX = 0.7;
const COIN_R = 0.46;
const COIN_THICK = 0.11;
const COIN_Y = 0.8;
const COIN_RADIUS = 0.92;
const COIN_SPACING = 1.5; // world units between coins on a line
const POP_TIME = 0.28;
const SPAWN_TIME = 0.35;

const DEFAULT_BOX_ROWS = [
  { t: 0.08, count: BOX_ROW_COUNT },
  { t: 0.19, count: BOX_ROW_COUNT },
  { t: 0.31, count: BOX_ROW_COUNT },
  { t: 0.42, count: BOX_ROW_COUNT },
  { t: 0.54, count: BOX_ROW_COUNT },
  { t: 0.66, count: BOX_ROW_COUNT },
  { t: 0.77, count: BOX_ROW_COUNT },
  { t: 0.89, count: BOX_ROW_COUNT },
];
const DEFAULT_COIN_LINES = [
  { t: 0.045, count: 6, lateral: 0.0 },
  { t: 0.19, count: 6, lateral: -0.6, weave: 0.35 },
  { t: 0.28, count: 6, lateral: 0.65 },
  { t: 0.44, count: 6, lateral: 0.0, weave: 0.7 },
  { t: 0.53, count: 6, lateral: -0.7 },
  { t: 0.69, count: 6, lateral: 0.55, weave: -0.35 },
  { t: 0.775, count: 6, lateral: -0.2, weave: 0.6 },
  { t: 0.94, count: 6, lateral: 0.7 },
];

/**
 * Course length the DEFAULT_* lap fractions were authored on (original ~104.3 m
 * CatmullRom loop). Coin-line count scales from this reference.
 */
const PICKUP_REF_TRACK_LEN = 104;
/** Fixed item-box rows per lap, on a short loop or a long city course. */
const BOX_ROWS_PER_LAP = 8;
/** Default coin lines per lap: min = the short-loop pattern, max so a long course is not sparse. */
const COIN_LINES_MIN = DEFAULT_COIN_LINES.length;
const COIN_LINES_MAX = 22;
/** Box rows stay inside this lap-fraction window (clear of start/finish). */
const BOX_T_MIN = 0.03;
const BOX_T_MAX = 0.97;
/** Hints closer than this (metres, capped at len/8) to a kept hint are dropped. */
const HINT_MIN_SEP_M = 40;
/** Minimum road distance (metres) between any coin and a box row. */
const COIN_BOX_CLEAR_M = 15;
/** Minimum road distance (metres) between any coin and the start/finish line. */
const COIN_START_CLEAR_M = 10;

/** Default rows are all 4 wide (start-straight rows bumped to 5 in createPickups). */
const rowCountAt = (_i: number) => BOX_ROW_COUNT;

/** Circular lap-fraction distance. */
const tDist = (a: number, b: number) => {
  const d = Math.abs((((a - b) % 1) + 1) % 1);
  return Math.min(d, 1 - d);
};

/**
 * Default box rows: 8 per lap. Without hints: the even spread above.
 * With hints: keep up to 8, and fill any missing row at the emptiest point.
 */
function defaultBoxRows(trackLen: number, hints?: number[]): { rows: { t: number; count: number }[]; hinted: number } {
  const raw = Array.isArray(hints)
    ? hints
        .filter((h) => typeof h === "number" && Number.isFinite(h))
        .map((h) => Math.min(BOX_T_MAX, Math.max(BOX_T_MIN, ((h % 1) + 1) % 1)))
        .sort((a, b) => a - b)
    : [];
  const minSep = Math.min(HINT_MIN_SEP_M, trackLen / 8) / trackLen;
  const uniq: number[] = [];
  for (const h of raw) {
    const last = uniq[uniq.length - 1];
    if (last === undefined || h - last >= minSep) uniq.push(h);
  }
  // wrap-around: last vs first across start/finish
  if (uniq.length > 1 && uniq[0]! + 1 - uniq[uniq.length - 1]! < minSep) uniq.pop();
  if (uniq.length === 0) return { rows: DEFAULT_BOX_ROWS.map((r) => ({ ...r })), hinted: 0 };
  let pick = uniq;
  if (uniq.length > BOX_ROWS_PER_LAP) {
    pick = [];
    for (let i = 0; i < BOX_ROWS_PER_LAP; i++) {
      pick.push(uniq[Math.round((i * (uniq.length - 1)) / (BOX_ROWS_PER_LAP - 1))]!);
    }
  }
  const hinted = pick.length;
  while (pick.length < BOX_ROWS_PER_LAP) {
    let best = 0.5;
    let bestD = -1;
    for (let t = BOX_T_MIN; t <= BOX_T_MAX + 1e-9; t += 0.0025) {
      const d = Math.min(tDist(t, 0), ...pick.map((p) => tDist(t, p)));
      if (d > bestD) {
        bestD = d;
        best = t;
      }
    }
    pick = [...pick, +best.toFixed(4)].sort((a, b) => a - b);
  }
  return { rows: pick.map((t, i) => ({ t, count: rowCountAt(i) })), hinted };
}

/**
 * Default coin lines: n = clamp(round(8 * len / 104), 8, 22) lines of 6.
 * (COIN_SPACING apart). Obstacles = box rows (clear COIN_BOX_CLEAR_M, capped
 * for very short laps) + the start line (COIN_START_CLEAR_M). Lines go in the
 * gaps between obstacles (largest-remainder by usable length, capped so lines
 * never overlap), spread evenly inside each gap. Lateral/weave cycle through
 * the classic patterns.
 */
function defaultCoinLines(
  trackLen: number,
  boxTs: number[],
  startZone: { t0: number; t1: number } | null = null,
): { t: number; count: number; lateral: number; weave?: number }[] {
  const n = Math.min(
    COIN_LINES_MAX,
    Math.max(COIN_LINES_MIN, Math.round((COIN_LINES_MIN * trackLen) / PICKUP_REF_TRACK_LEN)),
  );
  const perLine = DEFAULT_COIN_LINES[0]!.count;
  const lineLen = (perLine - 1) * COIN_SPACING; // metres from first to last coin
  const minGapBetween = COIN_SPACING * 4;
  const pat = (i: number) => {
    const d = DEFAULT_COIN_LINES[i % DEFAULT_COIN_LINES.length]!;
    return { count: d.count, lateral: d.lateral, ...(d.weave !== undefined ? { weave: d.weave } : {}) };
  };
  const scaleClear = Math.min(1, trackLen / ((boxTs.length + 1) * 4 * COIN_BOX_CLEAR_M));
  // Obstacles are intervals [a, b] (m) + clearance. Box rows: points. Start: the
  // whole start zone (t0 may wrap past 0 → a < 0), else ±COIN_START_CLEAR_M at 0.
  type Ob = { a: number; b: number; clear: number };
  const startOb: Ob = startZone
    ? {
        a: (startZone.t0 > startZone.t1 ? startZone.t0 - 1 : startZone.t0) * trackLen,
        b: startZone.t1 * trackLen,
        clear: 0,
      }
    : { a: 0, b: 0, clear: COIN_START_CLEAR_M * scaleClear };
  // shift into [startOb.a, startOb.a + len) so the lap is cut at the start zone
  const wrapM = (m: number) => {
    let v = m;
    while (v < startOb.a) v += trackLen;
    while (v >= startOb.a + trackLen) v -= trackLen;
    return v;
  };
  const obs: Ob[] = [
    startOb,
    ...[...new Set(boxTs.map((t) => wrapM((((t % 1) + 1) % 1) * trackLen)))]
      .filter((m) => m > startOb.b) // rows inside the zone are covered by it
      .map((m) => ({ a: m, b: m, clear: COIN_BOX_CLEAR_M * scaleClear })),
  ].sort((x, y) => x.a - y.a);
  const gaps = obs.map((o, i) => {
    const nx = i + 1 < obs.length ? obs[i + 1]! : { a: obs[0]!.a + trackLen, b: obs[0]!.b + trackLen, clear: obs[0]!.clear };
    const lo = o.b + o.clear;
    const hi = nx.a - nx.clear - lineLen;
    return { lo, hi, u: Math.max(0, hi - lo) };
  });
  const usable = gaps.map((g) => (g.hi >= g.lo ? g.u + lineLen : 0));
  const totalUse = usable.reduce((s, u) => s + u, 0);
  if (totalUse <= 0) return [];
  const cap = gaps.map((g) => (g.hi >= g.lo ? 1 + Math.floor(g.u / (lineLen + minGapBetween)) : 0));
  const quota = usable.map((u) => (n * u) / totalUse);
  const k = quota.map((q, i) => Math.min(cap[i]!, Math.floor(q)));
  let left = n - k.reduce((s, v) => s + v, 0);
  while (left > 0) {
    let best = -1;
    let bestR = -Infinity;
    for (let i = 0; i < k.length; i++) {
      if (k[i]! >= cap[i]!) continue;
      const r = quota[i]! - k[i]!;
      if (r > bestR) {
        bestR = r;
        best = i;
      }
    }
    if (best < 0) break;
    k[best]! += 1;
    left -= 1;
  }
  const starts: number[] = [];
  gaps.forEach((g, gi) => {
    const kk = k[gi]!;
    for (let j = 0; j < kk; j++) starts.push(kk === 1 ? (g.lo + g.hi) / 2 : g.lo + ((g.hi - g.lo) * j) / (kk - 1));
  });
  return starts
    .map((m) => (((m / trackLen) % 1) + 1) % 1)
    .sort((a, b) => a - b)
    .map((t, i) => ({ t, ...pat(i) }));
}

const THEME_TUNE: Record<
  PickupTheme,
  { boxEmissive: number; coinHalo: number; boxHaloBoost: number }
> = {
  highway: { boxEmissive: 1.0, coinHalo: 0xffd060, boxHaloBoost: 1.0 },
  olympus: { boxEmissive: 0.95, coinHalo: 0xffc860, boxHaloBoost: 0.95 },
  belt: { boxEmissive: 1.2, coinHalo: 0xffe080, boxHaloBoost: 1.2 },
};

type Slot = {
  base: THREE.Vector3;
  /** Surface normal at the slot (banked); hover offsets and coin tilt follow it. */
  n: THREE.Vector3;
  t: number;
  lat: number;
  phase: number;
  /** 0 active, 1 popping, 2 hidden, 3 spawning */
  state: 0 | 1 | 2 | 3;
  timer: number;
};

function makeCanvas(size: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  return { c, g };
}

const RAINBOW = ["#ff4a7a", "#ffa63a", "#ffe94a", "#4cff8a", "#45d2ff", "#8a5cff", "#ff4ad2"];

/** Rainbow beveled face with a big white '?' (albedo). Spike Art v2. */
function makeBoxColorTex(): THREE.CanvasTexture {
  const S = 256;
  const { c, g } = makeCanvas(S);
  const grad = g.createLinearGradient(0, 0, S, S);
  RAINBOW.forEach((col, i, a) => grad.addColorStop(i / (a.length - 1), col));
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  // Glassy pale core so the '?' sits in a bright window.
  const core = g.createRadialGradient(S / 2, S / 2, S * 0.05, S / 2, S / 2, S * 0.55);
  core.addColorStop(0, "rgba(255,255,255,0.65)");
  core.addColorStop(1, "rgba(255,255,255,0.05)");
  g.fillStyle = core;
  g.fillRect(0, 0, S, S);
  // Thick white rim + thin dark inner line (reads as a bevel at distance).
  g.lineWidth = 22;
  g.strokeStyle = "#ffffff";
  g.strokeRect(11, 11, S - 22, S - 22);
  g.lineWidth = 4;
  g.strokeStyle = "rgba(60,20,110,0.55)";
  g.strokeRect(25, 25, S - 50, S - 50);
  drawQuestion(g, S, "#ffffff", "rgba(50,10,100,0.95)");
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Emissive: rainbow rim + glowing '?' + faint face (box glows in any light). */
function makeBoxEmissiveTex(): THREE.CanvasTexture {
  const S = 256;
  const { c, g } = makeCanvas(S);
  const grad = g.createLinearGradient(0, 0, S, S);
  RAINBOW.forEach((col, i, a) => grad.addColorStop(i / (a.length - 1), col));
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  g.fillStyle = "rgba(0,0,0,0.5)";
  g.fillRect(24, 24, S - 48, S - 48);
  g.lineWidth = 22;
  g.strokeStyle = "rgba(255,255,255,0.85)";
  g.strokeRect(11, 11, S - 22, S - 22);
  g.shadowColor = "#ffffff";
  g.shadowBlur = 20;
  drawQuestion(g, S, "#ffffff", null);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawQuestion(
  g: CanvasRenderingContext2D,
  S: number,
  fill: string,
  stroke: string | null,
) {
  g.save();
  g.font = `900 ${Math.round(S * 0.72)}px "Arial Black", Arial, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  if (stroke) {
    g.lineWidth = S * 0.06;
    g.strokeStyle = stroke;
    g.lineJoin = "round";
    g.strokeText("?", S / 2, S * 0.54);
  }
  g.fillStyle = fill;
  g.fillText("?", S / 2, S * 0.54);
  g.restore();
}

/** Coin atlas (256×128): left half = face (rim + embossed Ð), right half = milled edge. */
function makeCoinFaceTex(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement("canvas");
  c.width = S * 2;
  c.height = S;
  const g = c.getContext("2d")!;
  const rg = g.createRadialGradient(S * 0.4, S * 0.35, S * 0.05, S / 2, S / 2, S / 2);
  rg.addColorStop(0, "#fffbd0");
  rg.addColorStop(0.55, "#ffcc33");
  rg.addColorStop(1, "#d08a10");
  g.fillStyle = rg;
  g.fillRect(0, 0, S, S);
  g.lineWidth = S * 0.08;
  g.strokeStyle = "#a86a08";
  g.beginPath();
  g.arc(S / 2, S / 2, S * 0.41, 0, Math.PI * 2);
  g.stroke();
  g.font = `900 ${Math.round(S * 0.56)}px "Arial Black", Arial, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#9a5e08";
  g.fillText("Ð", S / 2 + 3, S / 2 + 5);
  g.fillStyle = "#fff6b8";
  g.fillText("Ð", S / 2, S / 2 + 2);
  // milled edge
  g.fillStyle = "#f2b628";
  g.fillRect(S, 0, S, S);
  g.fillStyle = "#b07410";
  for (let x = S; x < S * 2; x += 8) g.fillRect(x, 0, 3, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Radial additive halo dot. */
function makeHaloTex(): THREE.CanvasTexture {
  const S = 128;
  const { c, g } = makeCanvas(S);
  const rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  rg.addColorStop(0, "rgba(255,255,255,1)");
  rg.addColorStop(0.18, "rgba(255,255,255,0.55)");
  rg.addColorStop(0.5, "rgba(255,255,255,0.14)");
  rg.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = rg;
  g.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPickups(opts: PickupsOptions): PickupsHandle {
  const { scene, curve } = opts;
  // Spike Art v2: road half-width per item t. Track Mesh halfWidthAt(t) when the
  // course exposes it (variable-width road), else opts.roadHalfWidth / userData / 2.025.
  const roadW = resolveHalfWidthAt(curve, opts.roadHalfWidth);
  const halfAt = (t: number) => (roadW.variable ? roadW.at(t) : (opts.roadHalfWidth ?? roadW.base));
  /** Coin lateral limit at t: lateralMaxAt(t) > lateralMax > 0.6 × halfWidthAt(t). */
  const coinLimitAt = (t: number) => {
    const tt = ((t % 1) + 1) % 1;
    if (opts.lateralMaxAt) {
      const v = opts.lateralMaxAt(tt);
      if (typeof v === "number" && Number.isFinite(v) && v > 0) return v;
    }
    if (typeof opts.lateralMax === "number" && opts.lateralMax > 0) return opts.lateralMax;
    return COIN_SPREAD_FRAC * halfAt(tt);
  };
  /** Coin clamp: the passed limit, never closer than 0.45 m to the edge. */
  const coinLatMax = (t: number) => Math.max(0.2, Math.min(coinLimitAt(t), halfAt(t) - 0.45));
  /** Pattern scale so the widest coin targets 0.6 × halfWidthAt(t) (then clamped). */
  const coinLatScale = (t: number) => Math.max(1, (COIN_SPREAD_FRAC * halfAt(t)) / COIN_PATTERN_MAX);
  /**
   * Box x-offsets for a row of `n` at t (k = index among default 4-box rows).
   * Odd counts: symmetric, centre box at 0. Even counts: staggered by half a
   * spacing, alternating left/right, so one box is exactly on the centreline:
   *   k even → [-2s, -s, 0, +s], k odd → [-s, 0, +s, +2s].
   * Spacing s ≤ BOX_SPACING_MAX and shrinks so the outer box stays ≥ BOX_EDGE_INSET
   * inside the local edge (|max offset| ≤ halfWidthAt(t) − 1 m).
   */
  const boxOffsets = (t: number, n: number, k: number): number[] => {
    if (n <= 1) return [0];
    const fit = Math.max(0.3, halfAt(t) - BOX_EDGE_INSET);
    if (n % 2 === 1) {
      const s = Math.min(BOX_SPACING_MAX, fit / ((n - 1) / 2));
      return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * s);
    }
    const s = Math.min(BOX_SPACING_MAX, fit / (n / 2));
    const shift = (k % 2 === 0 ? -0.5 : 0.5) * s;
    return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * s + shift);
  };
  /**
   * Start-straight detection (no hard-coded t), first hit wins:
   *  1. Track Mesh `startZoneOf(curve)` from spikeCourses (looked up defensively),
   *  2. curve.userData.startZone, or course.features.startStraight / startZone,
   *  3. fallback: halfWidthAt(t) > START_WIDE_RATIO × base half-width.
   * Zones may wrap across the lap line (t0 > t1 ⇒ inside when t >= t0 || t <= t1).
   */
  const startRange = resolveStartZone(curve);
  const startSource = startRange?.source ?? "none";
  /** 5-box row: inside the start zone OR local road > START_WIDE_RATIO × base (blend-out). */
  const isStartStraight = (t: number) =>
    (startRange !== null && inZone(t, startRange)) || (roadW.variable && halfAt(t) > START_WIDE_RATIO * roadW.base);

  const trackLenK = Math.max(1e-3, curve.getLength());
  // T4 kickers (Track Mesh userData.kickers, optional): default rows / coin lines / hints stay
  // out of t0..t1 (wrap-aware like startZoneOf); anything inside is shifted past t1 + KICK_CLEAR_M.
  const kickers = resolveKickers(curve);
  const KICK_CLEAR_M = 4;
  const pastKick = (t: number, spanM = 0) => {
    let tt = ((t % 1) + 1) % 1;
    for (let pass = 0; pass < 4; pass++) {
      const hit = kickers.find((k) => {
        for (let m = 0; m <= spanM + 1e-6; m += Math.max(0.5, spanM / 8 || 1)) if (inZone(tt + m / trackLenK, k)) return true;
        return false;
      });
      if (!hit) break;
      tt = (((hit.t1 + KICK_CLEAR_M / trackLenK) % 1) + 1) % 1;
    }
    return tt;
  };
  const hintsRaw =
    opts.pickupHints ?? (curve as unknown as { userData?: { pickupHints?: number[] } }).userData?.pickupHints;
  const hints = Array.isArray(hintsRaw) && kickers.length ? hintsRaw.map((h) => (typeof h === "number" ? pastKick(h) : h)) : hintsRaw;
  const boxRespawn = opts.boxRespawn ?? 3;
  const coinRespawn = opts.coinRespawn ?? 8;
  const trackLen = Math.max(1e-3, curve.getLength());

  /**
   * T4: Track Mesh frameAt / surfaceAt (banked; flat curve frame fallback). A slot sits at the
   * road point pos + right·lateral with y from surfaceAt(t, lateral), then hovers `lift` m along
   * the surface normal, so the hover is constant above hills and banks.
   */
  const sweepApi = resolveSweepApi(curve);
  const _fr = newSweepFrame();
  const _ss = newSweepSample();
  const sampleFrame = (t: number, lateral: number, lift: number, nOut?: THREE.Vector3) => {
    const tt = ((t % 1) + 1) % 1;
    sweepFrame(curve, sweepApi, tt, _fr);
    const p = _fr.pos.clone().addScaledVector(_fr.right, lateral);
    const n = nOut ?? new THREE.Vector3();
    if (sweepApi.surfaceAt) {
      const sa = sweepApi.surfaceAt(tt, lateral, _ss);
      p.y = sa.y;
      n.copy(sa.normal);
    } else n.copy(_fr.up);
    if (n.lengthSq() < 1e-8) n.set(0, 1, 0);
    n.normalize();
    p.addScaledVector(n, lift);
    return p;
  };

  // --- slots ---
  const boxes: Slot[] = [];
  const defRows0 = opts.boxRows ? null : defaultBoxRows(trackLen, hints);
  const defRows = defRows0 && kickers.length ? { ...defRows0, rows: defRows0.rows.map((r) => ({ ...r, t: pastKick(r.t) })) } : defRows0;
  // Default rows: 5 boxes, 6 on the start straight. Explicit overrides keep their counts.
  const boxRows =
    opts.boxRows ?? defRows!.rows.map((r) => ({ ...r, count: isStartStraight(r.t) ? BOX_ROW_COUNT_START : BOX_ROW_COUNT }));
  const coinLines0 = opts.coinLines ?? defaultCoinLines(trackLen, boxRows.map((r) => r.t), startRange);
  const coinLines = opts.coinLines || !kickers.length ? coinLines0 : coinLines0.map((l) => ({ ...l, t: pastKick(l.t, (l.count - 1) * COIN_SPACING) }));
  let evenRowK = 0;
  const rowOffsets = boxRows.map((row) => boxOffsets(row.t, row.count, row.count % 2 === 0 ? evenRowK++ : 0));
  boxRows.forEach((row, ri) => {
    const offs = rowOffsets[ri]!;
    for (let i = 0; i < row.count; i++) {
      const lat = offs[i]!;
      const n = new THREE.Vector3();
      boxes.push({
        base: sampleFrame(row.t, lat, BOX_Y, n),
        n,
        t: row.t,
        lat,
        phase: ri * 1.37 + i * 0.05,
        state: 0,
        timer: 0,
      });
    }
  });
  const coins: Slot[] = [];
  for (const line of coinLines) {
    for (let i = 0; i < line.count; i++) {
      const u = line.count === 1 ? 0 : i / (line.count - 1);
      const t = line.t + (i * COIN_SPACING) / trackLen;
      const cm = coinLatMax(t);
      const k = coinLatScale(t);
      const lat = THREE.MathUtils.clamp((line.lateral + (line.weave ?? 0) * Math.sin(u * Math.PI)) * k, -cm, cm);
      const n = new THREE.Vector3();
      coins.push({
        base: sampleFrame(t, lat, COIN_Y, n),
        n,
        t: ((t % 1) + 1) % 1,
        lat,
        phase: coins.length * 0.41,
        state: 0,
        timer: 0,
      });
    }
  }

  // --- shared resources ---
  const group = new THREE.Group();
  group.name = "spikePickups";
  scene.add(group);
  group.userData.pickupLayout = {
    trackLen: +trackLen.toFixed(1),
    hintsGiven: Array.isArray(hints) ? hints.slice() : null,
    hintsUsed: defRows ? defRows.hinted : null,
    boxRowsSource: opts.boxRows ? "override" : defRows!.hinted > 0 ? "pickupHints" : "even",
    coinLinesSource: opts.coinLines ? "override" : "auto",
    variableWidth: roadW.variable,
    boxRows: boxRows.map((r, i) => ({ t: +r.t.toFixed(4), m: +(r.t * trackLen).toFixed(1), count: r.count, halfWidth: +halfAt(r.t).toFixed(2), offsets: rowOffsets[i]!.map((v) => +v.toFixed(2)), startStraight: isStartStraight(r.t) })),
    startDetect: `${startRange ? `${startSource} {t0:${startRange.t0.toFixed(4)}, t1:${startRange.t1.toFixed(4)}} OR ` : ""}halfWidthAt > ${START_WIDE_RATIO}× base ${roadW.base}`,
    coinLimit: opts.lateralMaxAt ? "lateralMaxAt(t)" : typeof opts.lateralMax === "number" ? `lateralMax ${opts.lateralMax.toFixed(2)}` : "0.6 × halfWidthAt(t)",
    coinMaxAbsLat: +Math.max(0, ...coins.map((c) => Math.abs(c.lat))).toFixed(2),
    coinTargetAt60: coinLines.map((l) => +(COIN_SPREAD_FRAC * halfAt(l.t)).toFixed(2)),
    baseHalfWidth: roadW.base,
    coinLines: coinLines.map((l) => ({ t: +l.t.toFixed(4), m: +(l.t * trackLen).toFixed(1), count: l.count })),
    boxes: boxes.length,
    coins: coins.length,
    kickers: kickers.length,
    surface: !!sweepApi.surfaceAt,
  };
  /** QA: slot bases (hover reference: BOX_Y / COIN_Y along the surface normal). */
  group.userData.pickupSlots = {
    boxLift: BOX_Y, coinLift: COIN_Y,
    boxes: boxes.map((b) => ({ t: b.t, lat: b.lat, base: b.base.toArray() })),
    coins: coins.map((c) => ({ t: c.t, lat: c.lat, base: c.base.toArray() })),
  };

  const boxColorTex = makeBoxColorTex();
  const boxEmTex = makeBoxEmissiveTex();
  const coinFaceTex = makeCoinFaceTex();
  const haloTex = makeHaloTex();

  // Rounded box: one InstancedMesh, opaque standard material (reads at distance).
  const boxGeo = new RoundedBoxGeometry(BOX_SIZE, BOX_SIZE, BOX_SIZE, 2, BOX_SIZE * 0.12);
  const boxMat = new THREE.MeshStandardMaterial({
    map: boxColorTex,
    emissiveMap: boxEmTex,
    emissive: 0xffffff,
    emissiveIntensity: 1,
    roughness: 0.18,
    metalness: 0.05,
  });
  const boxMesh = new THREE.InstancedMesh(boxGeo, boxMat, Math.max(1, boxes.length));
  boxMesh.count = boxes.length;
  boxMesh.frustumCulled = false; // instances span the whole lap
  boxMesh.renderOrder = 3;
  boxMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(boxMesh);

  // Coin: single-material cylinder (caps → face half of atlas, side → edge half) = 1 draw call.
  const coinGeo = new THREE.CylinderGeometry(COIN_R, COIN_R, COIN_THICK, 24, 1);
  {
    const uv = coinGeo.getAttribute("uv") as THREE.BufferAttribute;
    const idx = coinGeo.getIndex()!;
    const side = new Uint8Array(uv.count);
    const g0 = coinGeo.groups[0]!;
    for (let i = g0.start; i < g0.start + g0.count; i++) side[idx.getX(i)] = 1;
    for (let i = 0; i < uv.count; i++) uv.setX(i, side[i] ? 0.5 + uv.getX(i) * 0.5 : uv.getX(i) * 0.5);
    coinGeo.clearGroups();
  }
  coinGeo.rotateX(Math.PI / 2); // faces ±Z; spin around Y
  const coinMat = new THREE.MeshStandardMaterial({
    map: coinFaceTex,
    emissiveMap: coinFaceTex,
    emissive: 0xffffff,
    emissiveIntensity: 0.6,
    roughness: 0.3,
    metalness: 0.35,
  });
  const coinMesh = new THREE.InstancedMesh(coinGeo, coinMat, Math.max(1, coins.length));
  coinMesh.count = coins.length;
  coinMesh.frustumCulled = false;
  coinMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(coinMesh);

  const makeHalo = (slots: Slot[], size: number) => {
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(Math.max(1, slots.length) * 3);
    const c = new Float32Array(Math.max(1, slots.length) * 3);
    slots.forEach((s, i) => s.base.toArray(p, i * 3));
    g.setAttribute("position", new THREE.BufferAttribute(p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("color", new THREE.BufferAttribute(c, 3).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, slots.length);
    const m = new THREE.PointsMaterial({
      map: haloTex,
      size,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    pts.renderOrder = 4;
    group.add(pts);
    return { g, m, pts };
  };
  const boxHalo = makeHalo(boxes, 3.0);
  const coinHalo = makeHalo(coins, 1.5);

  // --- events ---
  const coinCbs = new Set<(e: CoinEvent) => void>();
  const boxCbs = new Set<(e: PickupEvent) => void>();
  const rivalBoxCbs = new Set<(e: PickupEvent & { rivalIndex: number }) => void>();
  let coinTotal = 0;
  let boxTotal = 0;
  let tune = THEME_TUNE[opts.theme ?? "highway"];
  const coinHaloCol = new THREE.Color(tune.coinHalo);

  const setTheme = (theme: PickupTheme) => {
    tune = THEME_TUNE[theme];
    boxMat.emissiveIntensity = tune.boxEmissive;
    coinHaloCol.set(tune.coinHalo);
  };
  setTheme(opts.theme ?? "highway");

  // --- per-frame ---
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _qTilt = new THREE.Quaternion();
  const _UP = new THREE.Vector3(0, 1, 0);
  const _e = new THREE.Euler();
  const _s = new THREE.Vector3();
  const _p = new THREE.Vector3();
  const _col = new THREE.Color();
  const _hsl = new THREE.Color();

  /** Returns visual scale (0 hidden) and halo intensity for a slot, advancing state. */
  const step = (s: Slot, dt: number, respawn: number): [number, number] => {
    if (s.state === 1) {
      s.timer += dt;
      const k = s.timer / POP_TIME;
      if (k >= 1) {
        s.state = 2;
        s.timer = 0;
        return [0, 0];
      }
      // quick overshoot pop then collapse; halo flashes and fades
      const sc = k < 0.35 ? 1 + (k / 0.35) * 0.6 : 1.6 * (1 - (k - 0.35) / 0.65);
      return [Math.max(0, sc), 2.2 * (1 - k)];
    }
    if (s.state === 2) {
      s.timer += dt;
      if (s.timer >= respawn) {
        s.state = 3;
        s.timer = 0;
      }
      return [0, 0];
    }
    if (s.state === 3) {
      s.timer += dt;
      const k = Math.min(1, s.timer / SPAWN_TIME);
      if (k >= 1) s.state = 0;
      const ease = 1 - Math.pow(1 - k, 3);
      return [ease * (1 + 0.15 * Math.sin(k * Math.PI)), ease];
    }
    return [1, 1];
  };

    const rivalCoins: number[] = [];
    const noteRivalCoin = (index: number) => {
      while (rivalCoins.length <= index) rivalCoins.push(0);
      rivalCoins[index] = (rivalCoins[index] ?? 0) + 1;
    };
    const dropRivalCoins = (index: number, n: number) => {
      while (rivalCoins.length <= index) rivalCoins.push(0);
      const have = rivalCoins[index] ?? 0;
      const take = Math.max(0, Math.min(Math.floor(n), have));
      rivalCoins[index] = have - take;
      return take;
    };
    const coinLateralNear = (t: number) => {
      const tt = ((t % 1) + 1) % 1;
      let bestLat: number | null = null;
      let bestD = 0.05;
      for (const c of coins) {
        if (c.state !== 0) continue;
        let d = c.t - tt;
        if (d < -0.5) d += 1;
        if (d > 0.5) d -= 1;
        if (d > 0.004 && d < bestD) {
          bestD = d;
          bestLat = c.lat;
        }
      }
      return bestLat;
    };

    let coinsFrozenAt: number | null = null; // Drive Feel D6: TIME UP time (s); null = live
    const update = (dt: number, playerPos: THREE.Vector3, time: number, rivals?: { index: number; position: THREE.Vector3 }[]) => {
    const bPos = boxHalo.g.attributes.position as THREE.BufferAttribute;
    const bCol = boxHalo.g.attributes.color as THREE.BufferAttribute;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i]!;
      if (b.state === 0) {
        let who: number | "player" | null = null;
        let best = BOX_RADIUS;
        const pd = b.base.distanceTo(playerPos);
        if (pd < best) { who = "player"; best = pd; }
        if (rivals) {
          for (const r of rivals) {
            const d = b.base.distanceTo(r.position);
            if (d < best) { who = r.index; best = d; }
          }
        }
        if (who === "player") {
          b.state = 1;
          b.timer = 0;
          const ev: PickupEvent = { index: i, pos: b.base.clone(), t: b.t };
          boxTotal += 1;
          boxCbs.forEach((cb) => cb(ev));
        } else if (who !== null) {
          b.state = 1;
          b.timer = 0;
          const ev = { index: i, pos: b.base.clone(), t: b.t, rivalIndex: who };
          rivalBoxCbs.forEach((cb) => cb(ev));
        }
      }
      const [sc, glow] = step(b, dt, boxRespawn);
      const bob = Math.sin(time * 2.6 + b.phase) * 0.14;
      _p.copy(b.base).addScaledVector(b.n, bob); // bob along the surface normal; box spin stays upright
      // boxes in a row share a phase (synced spin → never clip each other)
      _e.set(0.32 + Math.sin(time * 0.9 + b.phase) * 0.1, time * 1.9 + b.phase, 0.22);
      _q.setFromEuler(_e);
      _s.setScalar(Math.max(1e-4, sc));
      _m.compose(_p, _q, _s);
      boxMesh.setMatrixAt(i, _m);
      // cycling pastel rainbow tint per box
      const hue = (time * 0.18 + i * 0.11) % 1;
      _hsl.setHSL(hue, 0.5, 0.86); // light tint keeps the rainbow face readable
      boxMesh.setColorAt(i, _hsl);
      _hsl.setHSL(hue, 1, 0.6); // saturated halo
      bPos.setXYZ(i, _p.x, _p.y, _p.z);
      _col.copy(_hsl).multiplyScalar(0.55 * glow * tune.boxHaloBoost * (0.85 + 0.15 * Math.sin(time * 5 + b.phase)));
      bCol.setXYZ(i, _col.r, _col.g, _col.b);
    }
    boxMesh.instanceMatrix.needsUpdate = true;
    if (boxMesh.instanceColor) boxMesh.instanceColor.needsUpdate = true;
    bPos.needsUpdate = true;
    bCol.needsUpdate = true;

    const cPos = coinHalo.g.attributes.position as THREE.BufferAttribute;
    const cCol = coinHalo.g.attributes.color as THREE.BufferAttribute;
    for (let i = 0; i < coins.length; i++) {
      const c = coins[i]!;
      if (c.state === 0 && coinsFrozenAt === null) { // Drive Feel D6: untouchable after TIME UP
        let who: number | "player" | null = null;
        let best = COIN_RADIUS;
        const pd = c.base.distanceTo(playerPos);
        if (pd < best) {
          who = "player";
          best = pd;
        }
        if (rivals) {
          for (const r of rivals) {
            const d = c.base.distanceTo(r.position);
            if (d < best) {
              who = r.index;
              best = d;
            }
          }
        }
        if (who === "player") {
          c.state = 1;
          c.timer = 0;
          coinTotal += 1;
          const ev: CoinEvent = { index: i, pos: c.base.clone(), t: c.t, total: coinTotal };
          coinCbs.forEach((cb) => cb(ev));
        } else if (who !== null) {
          c.state = 1;
          c.timer = 0;
          noteRivalCoin(who);
        }
      }
      const [sc, glow] = step(c, coinsFrozenAt !== null && c.state === 2 ? 0 : dt, coinRespawn); // Drive Feel D6: no respawns after TIME UP
      const popLift = c.state === 1 ? c.timer * 2.2 : 0; // coin hops up as it pops
      _p.copy(c.base).addScaledVector(c.n, Math.sin((coinsFrozenAt ?? time) * 3.1 + c.phase) * 0.06 + popLift); // Drive Feel D6: bob frozen
      const spin = c.state === 1 ? 14 : 3.2;
      _e.set(0, time * spin + c.phase, 0);
      _q.setFromEuler(_e);
      _qTilt.setFromUnitVectors(_UP, c.n); // coins tilt with the bank, spinning about the normal
      _q.premultiply(_qTilt);
      _s.setScalar(Math.max(1e-4, sc));
      _m.compose(_p, _q, _s);
      coinMesh.setMatrixAt(i, _m);
      cPos.setXYZ(i, _p.x, _p.y, _p.z);
      _col.copy(coinHaloCol).multiplyScalar(0.42 * glow);
      cCol.setXYZ(i, _col.r, _col.g, _col.b);
    }
    coinMesh.instanceMatrix.needsUpdate = true;
    cPos.needsUpdate = true;
    cCol.needsUpdate = true;
  };

  // Prime matrices so first frame isn't identity-stacked at origin.
  update(0, new THREE.Vector3(1e6, 1e6, 1e6), 0);

  let disposed = false;
  let lastTime = 0; // Drive Feel D6
  return {
    update: (dt, playerPos, time, rivals) => {
      lastTime = time; // Drive Feel D6
      if (!disposed) update(dt, playerPos, time, rivals);
    },
    setTheme,
    onCoin: (cb) => {
      coinCbs.add(cb);
      return () => coinCbs.delete(cb);
    },
    onBox: (cb) => {
      boxCbs.add(cb);
      return () => boxCbs.delete(cb);
    },
    onRivalBox: (cb) => {
      rivalBoxCbs.add(cb);
      return () => rivalBoxCbs.delete(cb);
    },
    getCoins: () => coinTotal,
    getRivalCoins: () => rivalCoins.slice(),
    dropRivalCoins,
    coinLateralNear,
    getBoxes: () => boxTotal,
    group,
    freezeCoins: () => { if (coinsFrozenAt === null) coinsFrozenAt = lastTime; }, // Drive Feel D6
    dispose: () => {
      if (disposed) return;
      disposed = true;
      coinCbs.clear();
      boxCbs.clear();
      rivalBoxCbs.clear();
      scene.remove(group);
      group.clear();
      boxMesh.dispose();
      coinMesh.dispose();
      boxGeo.dispose();
      coinGeo.dispose();
      boxMat.dispose();
      coinMat.dispose();
      boxHalo.g.dispose();
      boxHalo.m.dispose();
      coinHalo.g.dispose();
      coinHalo.m.dispose();
      boxColorTex.dispose();
      boxEmTex.dispose();
      coinFaceTex.dispose();
      haloTex.dispose();
    },
  };
}

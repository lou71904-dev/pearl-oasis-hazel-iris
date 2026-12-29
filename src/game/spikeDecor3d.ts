import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import * as SpikeCourses from "./spikeCourses";
import { barrierHalfDepthM } from "./spikeBarrierArt";
import { groundFieldFor } from "./spikeGround";
import { loadRacerBoard } from "./spikeRacerBoards";

/**
 * Spike Art v2 — themed, solid low-poly roadside props (MK8-style kit).
 *
 * - Every prop "kind" is ONE merged geometry drawn by ONE InstancedMesh.
 * - One MeshStandardMaterial per theme: albedo + emissive + rough/metal canvas
 *   atlases (generated at runtime, no files), vertex-colour tints per part.
 *   => draw calls = number of prop kinds in the theme (5–6).
 * - Placement is in metres along the lap, so counts scale with course length.
 *   Every candidate is checked against the WHOLE road (any part of the lap),
 *   the start/finish window and already-placed props (footprint circles).
 * - R3 T4 (wired): EVERY prop footprint stays ≥ halfWidthAt(t) (local) + OFFROAD_WALL_M + full
 *   barrier depth + 1.0 m from every stretch (roadHit), and sits on the shared terrain field
 *   (spikeGround: banked surfaceAt → barrier foot → far hills) at the lowest footprint height.
 *   Only the flush (0.08 m) kicker kerb paint sits in the shoulder beside the curb.
 * - R3 Addendum G: the main props are scaled up (Plan.big: gantries/arches/gates ≈ 3.6–3.8 m,
 *   columns/pylons/billboards ≈ 2.6–2.9 m) and stand BEYOND the off-road wall (hw + 5 m).
 *   Low runs / tyres / cones / blocks keep R2 offsets until T4 barriers land. R3 A1: ONE start-zone landmark per theme
 *   (Highway truss billboard gate ≈ 8 m, Olympus temple portico ≈ 9 m, Belt neon
 *   ring gate ≈ 8.9 m) spans the road ahead of the grid, hosted in the start mesh
 *   (0 extra draw calls). Its feet sit ≥ halfWidthAt + band 3 m + 1.5 m out. No lamps /
 *   white posts anywhere.
 */
export type DecorTheme = "highway" | "olympus" | "belt";

export type CourseDecor = {
  group: THREE.Group;
  dispose: () => void;
  /** City board. The race does not stream or swap LOD; tick is a no-op. */
  tick?: (cam: THREE.Vector3) => void;
  /** Resolves when every board piece is in the scene. */
  ready?: Promise<void>;
  /** Draw calls (InstancedMeshes) + instance counts per kind (QA/report). */
  stats: { drawCalls: number; instances: number; byKind: Record<string, number> };
};

/* ------------------------------------------------------------------ */
/* Course geometry constants (mirror spike3d / spikeOffroad)           */
/* ------------------------------------------------------------------ */
/** Fixed curb strip (buildKenneyTrack) — treated as road: props clear edge + curb. */
/** Minimum gap between the outer curb edge and any prop footprint. */
/**
 * Start/finish keep-out FALLBACK (metres before / after the line) — only used when
 * the course has no start zone (Track Mesh startZoneOf / userData.startZone).
 */
const START_BEFORE_M = 28;
const START_AFTER_M = 50;
/** T4: terrain heights come from spikeGround.groundFieldFor (shared with spikeOffroad.ts).
 *  Kept only for the landmark height stat (road surface − this ≈ old ground drop). */
const GROUND_DROP = 0.16;

/** Start zone {t0, t1} (lap fractions, may wrap) from Track Mesh, or null. */
export function resolveStartZone(curve: unknown): { t0: number; t1: number; source: string } | null {
  const norm = (z: unknown, source: string) => {
    const r = z as { t0?: unknown; t1?: unknown } | null | undefined;
    return r && typeof r.t0 === "number" && typeof r.t1 === "number" && Number.isFinite(r.t0) && Number.isFinite(r.t1)
      ? { t0: ((r.t0 % 1) + 1) % 1, t1: ((r.t1 % 1) + 1) % 1, source }
      : null;
  };
  const fn = (SpikeCourses as unknown as Record<string, unknown>).startZoneOf;
  if (typeof fn === "function") {
    try {
      const z = norm((fn as (c: unknown) => unknown)(curve), "spikeCourses.startZoneOf");
      if (z) return z;
    } catch {
      /* fall through */
    }
  }
  const ud = (curve as { userData?: { startZone?: unknown } } | null)?.userData;
  return norm(ud?.startZone, "curve.userData.startZone");
}

/** t (0..1) inside a possibly-wrapping zone. */
export function inZone(t: number, z: { t0: number; t1: number }): boolean {
  const tt = ((t % 1) + 1) % 1;
  return z.t0 <= z.t1 ? tt >= z.t0 && tt <= z.t1 : tt >= z.t0 || tt <= z.t1;
}

/**
 * Track Mesh jump kickers: `curve.userData.kickers = [{ t0, t1, tLip, tLand }]` (lap fractions;
 * t0..t1 covers lip + flight + full landing; may wrap past 0 like startZoneOf). Optional —
 * absent today → []. Invalid entries are dropped.
 */
export type Kicker = { t0: number; t1: number; tLip: number; tLand: number };
export function resolveKickers(curve: unknown): Kicker[] {
  const k = (curve as { userData?: { kickers?: unknown } } | null)?.userData?.kickers;
  if (!Array.isArray(k)) return [];
  const f = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  const w = (v: number) => ((v % 1) + 1) % 1;
  return k
    .filter((e): e is Kicker => !!e && f((e as Kicker).t0) && f((e as Kicker).t1) && f((e as Kicker).tLip))
    .map((e) => ({ t0: w(e.t0), t1: w(e.t1), tLip: w(e.tLip), tLand: f(e.tLand) ? w(e.tLand) : w(e.t1) }));
}
/** Décor taller than this is skipped inside a kicker's t0..t1 (lip, flight, landing). */
const KICK_MAX_PROP_H = 1.0;
/** Warning strips cover tLip ± this (m along the track). */
const KICK_WARN_HALF_M = 3;
const KICK_SEG_L = 3;
/** T4: flush kerb-paint height (the strip sits in the shoulder, so it stays low). */
const KICK_H = 0.08;

/** Low (0.22 m) kerb-like warning strip, local Z along the road, chevron top along +Z. */
function kickStripGeo(theme: DecorTheme, P: Builder) {
  const side = theme === "olympus" ? "gold" : theme === "belt" ? "panel" : "steelDark";
  const sideTint = theme === "olympus" ? 0xc9a040 : theme === "belt" ? 0x9a9ab8 : 0xffffff;
  const qTop = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
  const parts = [
    P(B(0.56, KICK_H + 0.2, KICK_SEG_L - 0.04), side, { at: [0, (KICK_H - 0.2) / 2, 0], tint: sideTint, uv: "box" }),
    P(new THREE.PlaneGeometry(KICK_SEG_L - 0.1, 0.5), "kickWarn", { at: [0, KICK_H + 0.005, 0], quat: qTop }),
  ];
  if (theme === "belt") {
    for (const x of [-0.285, 0.285]) parts.push(P(B(0.02, 0.05, KICK_SEG_L - 0.06), "glowCyan", { at: [x, KICK_H - 0.04, 0] }));
  }
  return merge(parts);
}

/* ------------------------------------------------------------------ */
/* Road half-width resolver (Track Mesh: variable-width road)          */
/* ------------------------------------------------------------------ */
/** Old single road half-width (TRACK_RADIUS*3/2). */
export const LEGACY_ROAD_HALF = 2.025;

type HalfWidthFn = (t: number) => number;

/**
 * Defensive lookup for Track Mesh's `halfWidthAt(t)` (t = lap fraction 0..1).
 * Checks, in order: curve.halfWidthAt, curve.userData.halfWidthAt,
 * curve.userData.course.halfWidthAt, `extra` (e.g. a module export). Constant
 * fallback: userData.roadHalfWidth → baseHalfWidth (curve/userData/course) →
 * `fallback` → 2.025. Bad values (NaN, <= 0) fall back to the constant.
 */
export function resolveHalfWidthAt(
  curve: unknown,
  fallback?: number,
  extra?: unknown,
): { at: HalfWidthFn; variable: boolean; base: number } {
  const c = (curve ?? {}) as Record<string, unknown>;
  const ud = (c.userData ?? {}) as Record<string, unknown>;
  const course = (ud.course ?? {}) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined);
  const base =
    num(ud.roadHalfWidth) ?? num(c.baseHalfWidth) ?? num(ud.baseHalfWidth) ?? num(course.baseHalfWidth) ??
    num(fallback) ?? LEGACY_ROAD_HALF;
  const fnOwner: [unknown, unknown][] = [
    [c.halfWidthAt, curve],
    [ud.halfWidthAt, ud],
    [course.halfWidthAt, course],
    [extra, undefined],
  ];
  for (const [f, self] of fnOwner) {
    if (typeof f !== "function") continue;
    const fn = f as (this: unknown, t: number) => unknown;
    try {
      const probe = num(fn.call(self, 0.5));
      if (probe === undefined) continue;
    } catch {
      continue;
    }
    return {
      variable: true,
      base,
      at: (t: number) => {
        try {
          return num(fn.call(self, ((t % 1) + 1) % 1)) ?? base;
        } catch {
          return base;
        }
      },
    };
  }
  return { at: () => base, variable: false, base };
}

/* ------------------------------------------------------------------ */
/* Deterministic RNG                                                   */
/* ------------------------------------------------------------------ */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ */
/* Canvas atlas                                                        */
/* ------------------------------------------------------------------ */
type Ctx = CanvasRenderingContext2D;
type Cell = {
  paint: (g: Ctx, s: number, r: () => number) => void;
  /** number = emissive is albedo × k; function = custom emissive paint (black bg). */
  glow?: number | ((g: Ctx, s: number, r: () => number) => void);
  rough?: number;
  metal?: number;
};

const CELL = 256;
const PAD = 8;
const INNER = CELL - PAD * 2;
const COLS = 4;

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, g: c.getContext("2d")! };
}

function blitPadded(dst: Ctx, src: HTMLCanvasElement, x0: number, y0: number) {
  const S = INNER;
  dst.drawImage(src, x0 + PAD, y0 + PAD);
  dst.drawImage(src, 0, 0, S, 1, x0 + PAD, y0, S, PAD);
  dst.drawImage(src, 0, S - 1, S, 1, x0 + PAD, y0 + PAD + S, S, PAD);
  dst.drawImage(src, 0, 0, 1, S, x0, y0 + PAD, PAD, S);
  dst.drawImage(src, S - 1, 0, 1, S, x0 + PAD + S, y0 + PAD, PAD, S);
  dst.drawImage(src, 0, 0, 1, 1, x0, y0, PAD, PAD);
  dst.drawImage(src, S - 1, 0, 1, 1, x0 + PAD + S, y0, PAD, PAD);
  dst.drawImage(src, 0, S - 1, 1, 1, x0, y0 + PAD + S, PAD, PAD);
  dst.drawImage(src, S - 1, S - 1, 1, 1, x0 + PAD + S, y0 + PAD + S, PAD, PAD);
}

type Atlas = {
  rect: (name: string) => [number, number, number, number];
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  ormMap: THREE.CanvasTexture;
};

function buildAtlas(cells: Record<string, Cell>, seed: number): Atlas {
  const names = Object.keys(cells);
  const rows = Math.ceil(names.length / COLS);
  const W = COLS * CELL;
  const H = rows * CELL;
  const alb = canvas(W, H);
  const emi = canvas(W, H);
  const orm = canvas(W, H);
  emi.g.fillStyle = "#000";
  emi.g.fillRect(0, 0, W, H);
  const tmp = canvas(INNER, INNER);
  const r = rng(seed);
  const index = new Map<string, number>();
  names.forEach((name, i) => {
    index.set(name, i);
    const cell = cells[name]!;
    const x0 = (i % COLS) * CELL;
    const y0 = Math.floor(i / COLS) * CELL;
    tmp.g.setTransform(1, 0, 0, 1, 0, 0);
    tmp.g.clearRect(0, 0, INNER, INNER);
    tmp.g.save();
    cell.paint(tmp.g, INNER, r);
    tmp.g.restore();
    blitPadded(alb.g, tmp.c, x0, y0);
    if (typeof cell.glow === "number") {
      blitPadded(emi.g, tmp.c, x0, y0);
      emi.g.fillStyle = `rgba(0,0,0,${1 - cell.glow})`;
      emi.g.fillRect(x0, y0, CELL, CELL);
    } else if (typeof cell.glow === "function") {
      tmp.g.setTransform(1, 0, 0, 1, 0, 0);
      tmp.g.fillStyle = "#000";
      tmp.g.fillRect(0, 0, INNER, INNER);
      tmp.g.save();
      cell.glow(tmp.g, INNER, r);
      tmp.g.restore();
      blitPadded(emi.g, tmp.c, x0, y0);
    }
    const ro = Math.round((cell.rough ?? 0.75) * 255);
    const me = Math.round((cell.metal ?? 0) * 255);
    orm.g.fillStyle = `rgb(255,${ro},${me})`;
    orm.g.fillRect(x0, y0, CELL, CELL);
  });
  const tex = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  return {
    rect: (name) => {
      const i = index.get(name);
      if (i === undefined) throw new Error(`decor atlas: no cell ${name}`);
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      const u0 = (col * CELL + PAD + 0.5) / W;
      const u1 = (col * CELL + PAD + INNER - 0.5) / W;
      const vTop = 1 - (row * CELL + PAD + 0.5) / H;
      const vBot = 1 - (row * CELL + PAD + INNER - 0.5) / H;
      return [u0, vBot, u1, vTop];
    },
    map: tex(alb.c, true),
    emissiveMap: tex(emi.c, true),
    ormMap: tex(orm.c, false),
  };
}

/* ---------- painters ---------- */
const fill = (col: string) => (g: Ctx, s: number) => {
  g.fillStyle = col;
  g.fillRect(0, 0, s, s);
};

function speckle(g: Ctx, s: number, r: () => number, n: number, light: string, dark: string, size = 2) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = r() < 0.5 ? light : dark;
    g.fillRect(r() * s, r() * s, size * (0.5 + r()), size * (0.5 + r()));
  }
}

function concrete(base: string) {
  return (g: Ctx, s: number, r: () => number) => {
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    speckle(g, s, r, 900, "rgba(255,255,255,0.10)", "rgba(0,0,0,0.12)");
    g.strokeStyle = "rgba(0,0,0,0.12)";
    g.lineWidth = 2;
    for (const y of [0.33, 0.66]) {
      g.beginPath();
      g.moveTo(0, s * y);
      g.lineTo(s, s * y);
      g.stroke();
    }
  };
}

/** Chevrons pointing right; board aspect `asp` (w/h) compensated. */
function chevrons(bg: string, fg: string, border: string | null, asp: number, dir: 1 | -1, count = 3) {
  return (g: Ctx, s: number) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, s, s);
    g.save();
    if (dir < 0) {
      g.translate(s, 0);
      g.scale(-1, 1);
    }
    g.scale(1 / asp, 1);
    const W = s * asp;
    const step = W / (count + 0.6);
    g.fillStyle = fg;
    for (let i = 0; i < count; i++) {
      const x = step * (0.55 + i);
      const w = step * 0.42;
      g.beginPath();
      g.moveTo(x, s * 0.14);
      g.lineTo(x + w, s * 0.14);
      g.lineTo(x + w + s * 0.36, s * 0.5);
      g.lineTo(x + w, s * 0.86);
      g.lineTo(x, s * 0.86);
      g.lineTo(x + s * 0.36, s * 0.5);
      g.closePath();
      g.fill();
    }
    g.restore();
    if (border) {
      g.strokeStyle = border;
      g.lineWidth = s * 0.06;
      g.strokeRect(s * 0.03, s * 0.03, s * 0.94, s * 0.94);
    }
  };
}

function text(g: Ctx, str: string, x: number, y: number, px: number, col: string, stroke?: string) {
  g.font = `900 ${px}px "Arial Black", "Arial Bold", Arial, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  if (stroke) {
    g.lineWidth = px * 0.14;
    g.strokeStyle = stroke;
    g.lineJoin = "round";
    g.strokeText(str, x, y);
  }
  g.fillStyle = col;
  g.fillText(str, x, y);
}

function marble(base: string, vein: string) {
  return (g: Ctx, s: number, r: () => number) => {
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    speckle(g, s, r, 400, "rgba(255,255,255,0.18)", "rgba(120,110,100,0.08)", 3);
    g.strokeStyle = vein;
    for (let i = 0; i < 9; i++) {
      g.lineWidth = 0.8 + r() * 2.2;
      g.beginPath();
      let x = r() * s;
      let y = 0;
      g.moveTo(x, y);
      while (y < s) {
        x += (r() - 0.5) * 40;
        y += 12 + r() * 22;
        g.lineTo(x, y);
      }
      g.stroke();
    }
  };
}

function meander(g: Ctx, s: number, y0: number, h: number, col: string) {
  const u = h / 5;
  g.strokeStyle = col;
  g.lineWidth = u * 0.9;
  g.lineCap = "square";
  for (let x = 0; x < s + 4 * u; x += 4 * u) {
    g.beginPath();
    g.moveTo(x, y0 + h - u * 0.5);
    g.lineTo(x, y0 + u * 0.5);
    g.lineTo(x + 3 * u, y0 + u * 0.5);
    g.lineTo(x + 3 * u, y0 + h - 1.5 * u);
    g.lineTo(x + 1.5 * u, y0 + h - 1.5 * u);
    g.lineTo(x + 1.5 * u, y0 + 2.2 * u);
    g.stroke();
    g.beginPath();
    g.moveTo(x, y0 + h - u * 0.5);
    g.lineTo(x + 4 * u, y0 + h - u * 0.5);
    g.stroke();
  }
}

function glowFill(col: string) {
  return {
    paint: fill(col),
    glow: 1,
    rough: 0.4,
  } satisfies Cell;
}

/* ------------------------------------------------------------------ */
/* Theme atlases                                                       */
/* ------------------------------------------------------------------ */
function highwayCells(): Record<string, Cell> {
  return {
    concrete: { paint: concrete("#c4bfb4"), rough: 0.92 },
    jersey: {
      rough: 0.7,
      paint: (g, s, r) => {
        concrete("#5c5955")(g, s, r);
        // 4 blocks along the 2 m segment (muted red / charcoal, no white); lower 26% dark concrete
        const top = s * 0.74;
        for (let i = 0; i < 4; i++) {
          g.fillStyle = i % 2 ? "#2c2f35" : "#b8282a";
          g.fillRect((i * s) / 4, 0, s / 4, top);
        }
        speckle(g, s, r, 260, "rgba(255,255,255,0.08)", "rgba(0,0,0,0.10)");
        g.fillStyle = "rgba(0,0,0,0.35)";
        g.fillRect(0, top, s, 4);
        const gr = g.createLinearGradient(0, top, 0, s);
        gr.addColorStop(0, "rgba(40,30,20,0.0)");
        gr.addColorStop(1, "rgba(40,30,20,0.35)");
        g.fillStyle = gr;
        g.fillRect(0, top, s, s - top);
      },
    },
    chevR: {
      paint: chevrons("#14161c", "#ffd21a", "#ff7a1a", 3, 1),
      glow: chevrons("#000", "#7a6408", "#5a2a06", 3, 1),
      rough: 0.5,
    },
    chevL: {
      paint: chevrons("#14161c", "#ffd21a", "#ff7a1a", 3, -1),
      glow: chevrons("#000", "#7a6408", "#5a2a06", 3, -1),
      rough: 0.5,
    },
    sign: {
      rough: 0.45,
      paint: (g, s) => {
        g.fillStyle = "#0d7a42";
        g.fillRect(0, 0, s, s);
        g.save();
        g.scale(1 / 3.4, 1);
        const W = s * 3.4;
        g.strokeStyle = "#ffd21a";
        g.lineWidth = s * 0.06;
        g.strokeRect(s * 0.08, s * 0.08, W - s * 0.16, s * 0.84);
        text(g, "DOGELON", W * 0.4, s * 0.38, s * 0.34, "#ffd21a");
        text(g, "ROCKET RALLY", W * 0.4, s * 0.72, s * 0.2, "#ff9a2a");
        g.fillStyle = "#ffd21a";
        g.beginPath();
        const ax = W * 0.8;
        g.moveTo(ax, s * 0.3);
        g.lineTo(ax + s * 0.42, s * 0.5);
        g.lineTo(ax, s * 0.7);
        g.closePath();
        g.fill();
        g.fillRect(ax - s * 0.34, s * 0.43, s * 0.36, s * 0.14);
        g.restore();
      },
      glow: 0.32,
    },
    tyre: {
      rough: 0.95,
      paint: (g, s) => {
        g.fillStyle = "#1a1a1d";
        g.fillRect(0, 0, s, s);
        g.fillStyle = "#ff7a1a";
        g.fillRect(0, s * 0.3, s, s * 0.4);
        g.fillStyle = "rgba(0,0,0,0.45)";
        for (let x = 0; x < s; x += s / 24) {
          g.fillRect(x, 0, 2, s * 0.3);
          g.fillRect(x, s * 0.7, 2, s * 0.3);
        }
      },
    },
    rubber: { paint: concrete("#222226"), rough: 0.95 },
    cone: {
      rough: 0.55,
      paint: (g, s) => {
        g.fillStyle = "#ff5a0a";
        g.fillRect(0, 0, s, s);
        g.fillStyle = "#ffc21a";
        g.fillRect(0, s * 0.3, s, s * 0.2);
        g.fillRect(0, s * 0.62, s, s * 0.1);
      },
      glow: (g, s) => {
        g.fillStyle = "#7a7a7a";
        g.fillRect(0, s * 0.3, s, s * 0.2);
        g.fillStyle = "#401600";
        g.fillRect(0, 0, s, s * 0.3);
      },
    },
    steel: {
      rough: 0.35,
      metal: 0.55,
      paint: (g, s, r) => {
        g.fillStyle = "#9aa4b2";
        g.fillRect(0, 0, s, s);
        for (let i = 0; i < 120; i++) {
          g.fillStyle = r() < 0.5 ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.10)";
          g.fillRect(0, r() * s, s, 1);
        }
      },
    },
    steelDark: { paint: concrete("#3b4452"), rough: 0.5, metal: 0.4 },
    hazard: {
      rough: 0.5,
      paint: (g, s) => {
        g.fillStyle = "#ffcc12";
        g.fillRect(0, 0, s, s);
        g.fillStyle = "#15161a";
        for (let x = -s; x < s * 2; x += s / 3) {
          g.beginPath();
          g.moveTo(x, s);
          g.lineTo(x + s / 6, s);
          g.lineTo(x + s / 6 + s, 0);
          g.lineTo(x + s, 0);
          g.closePath();
          g.fill();
        }
      },
      glow: 0.12,
    },
    glowAmber: glowFill("#ffae22"),
    glowRed: glowFill("#ff2a2a"),
  };
}

function olympusCells(): Record<string, Cell> {
  return {
    marble: { paint: marble("#d6ba86", "rgba(110,80,50,0.35)"), rough: 0.35 }, // warm sand stone (no white)
    stone: {
      rough: 0.9,
      paint: (g, s, r) => {
        g.fillStyle = "#d8c09a";
        g.fillRect(0, 0, s, s);
        speckle(g, s, r, 900, "rgba(255,245,220,0.18)", "rgba(90,60,30,0.14)", 3);
        g.strokeStyle = "rgba(90,64,36,0.45)";
        g.lineWidth = 3;
        for (let y = 0; y <= s; y += s / 3) {
          g.beginPath();
          g.moveTo(0, y);
          g.lineTo(s, y);
          g.stroke();
          const off = (y / (s / 3)) % 2 ? s / 4 : 0;
          for (let x = off; x < s; x += s / 2) {
            g.beginPath();
            g.moveTo(x, y);
            g.lineTo(x, y + s / 3);
            g.stroke();
          }
        }
      },
    },
    flute: {
      rough: 0.4,
      paint: (g, s, r) => {
        marble("#d2b682", "rgba(110,80,50,0.25)")(g, s, r);
        const n = 8;
        for (let i = 0; i < n; i++) {
          const x = (i * s) / n;
          const gr = g.createLinearGradient(x, 0, x + s / n, 0);
          gr.addColorStop(0, "rgba(70,55,45,0.45)");
          gr.addColorStop(0.18, "rgba(70,55,45,0.10)");
          gr.addColorStop(0.5, "rgba(255,255,255,0.18)");
          gr.addColorStop(0.82, "rgba(70,55,45,0.10)");
          gr.addColorStop(1, "rgba(70,55,45,0.45)");
          g.fillStyle = gr;
          g.fillRect(x, 0, s / n, s);
        }
      },
    },
    gold: {
      rough: 0.28,
      metal: 0.45,
      paint: (g, s) => {
        const gr = g.createLinearGradient(0, 0, s, s);
        gr.addColorStop(0, "#fff0a0");
        gr.addColorStop(0.35, "#f2c040");
        gr.addColorStop(0.7, "#c88a1c");
        gr.addColorStop(1, "#ffd860");
        g.fillStyle = gr;
        g.fillRect(0, 0, s, s);
      },
      glow: 0.3,
    },
    leaf: {
      rough: 0.8,
      paint: (g, s, r) => {
        g.fillStyle = "#24561f";
        g.fillRect(0, 0, s, s);
        for (let i = 0; i < 260; i++) {
          g.fillStyle = ["#3d7a2c", "#5c9c3a", "#7fc155", "#2f6624"][Math.floor(r() * 4)]!;
          g.save();
          g.translate(r() * s, r() * s);
          g.rotate(r() * Math.PI);
          g.beginPath();
          g.ellipse(0, 0, 9 + r() * 6, 3.5 + r() * 2, 0, 0, Math.PI * 2);
          g.fill();
          g.restore();
        }
      },
    },
    terracotta: {
      rough: 0.75,
      paint: (g, s, r) => {
        g.fillStyle = "#c9673a";
        g.fillRect(0, 0, s, s);
        speckle(g, s, r, 300, "rgba(255,200,150,0.12)", "rgba(80,30,10,0.12)", 3);
        g.fillStyle = "#1f130e";
        g.fillRect(0, s * 0.3, s, s * 0.05);
        g.fillRect(0, s * 0.62, s, s * 0.05);
        meander(g, s, s * 0.37, s * 0.23, "#1f130e");
        g.fillStyle = "#1f130e";
        g.fillRect(0, 0, s, s * 0.08);
      },
    },
    meanderGold: {
      rough: 0.4,
      metal: 0.2,
      paint: (g, s, r) => {
        marble("#d6ba86", "rgba(110,80,50,0.3)")(g, s, r);
        g.fillStyle = "#d9a530";
        g.fillRect(0, s * 0.25, s, s * 0.5);
        meander(g, s, s * 0.3, s * 0.4, "#ffe07a");
      },
      glow: (g, s) => {
        meander(g, s, s * 0.3, s * 0.4, "#6a5420");
      },
    },
    glowGold: glowFill("#ffd25a"),
    bronze: { paint: concrete("#6b4a2a"), rough: 0.45, metal: 0.4 },
  };
}

function beltCells(): Record<string, Cell> {
  const holo = (a: string, b: string, l1: string, l2: string, coin: boolean) =>
    (g: Ctx, s: number) => {
      const gr = g.createLinearGradient(0, 0, s, s);
      gr.addColorStop(0, a);
      gr.addColorStop(1, b);
      g.fillStyle = gr;
      g.fillRect(0, 0, s, s);
      g.save();
      g.scale(1 / 2, 1);
      const W = s * 2;
      g.strokeStyle = "rgba(255,255,255,0.18)";
      g.lineWidth = 2;
      for (let x = 0; x < W; x += 24) {
        g.beginPath();
        g.moveTo(x, s * 0.78);
        g.lineTo(W / 2 + (x - W / 2) * 3, s);
        g.stroke();
      }
      if (coin) {
        g.fillStyle = "#ffd84a";
        g.beginPath();
        g.arc(W * 0.2, s * 0.45, s * 0.24, 0, Math.PI * 2);
        g.fill();
        text(g, "Ð", W * 0.2, s * 0.47, s * 0.3, "#b0700c");
        text(g, l1, W * 0.62, s * 0.36, s * 0.26, "#ff5ce4", "rgba(40,0,60,0.6)");
        text(g, l2, W * 0.62, s * 0.64, s * 0.2, "#7ff8ff");
      } else {
        text(g, l1, W * 0.5, s * 0.38, s * 0.34, "#ff5ce4", "rgba(40,0,60,0.6)");
        text(g, l2, W * 0.5, s * 0.68, s * 0.2, "#ffe14a");
      }
      g.restore();
      g.fillStyle = "rgba(0,0,0,0.16)";
      for (let y = 0; y < s; y += 6) g.fillRect(0, y, s, 2);
    };
  return {
    panel: {
      rough: 0.4,
      metal: 0.5,
      paint: (g, s, r) => {
        g.fillStyle = "#1e1636";
        g.fillRect(0, 0, s, s);
        speckle(g, s, r, 300, "rgba(160,120,255,0.06)", "rgba(0,0,0,0.2)", 2);
        g.strokeStyle = "rgba(150,120,230,0.35)";
        g.lineWidth = 2;
        g.strokeRect(6, 6, s / 2 - 10, s / 2 - 10);
        g.strokeRect(s / 2 + 4, 6, s / 2 - 10, s - 12);
        g.strokeRect(6, s / 2 + 4, s / 2 - 10, s / 2 - 10);
      },
    },
    glowCyan: { paint: fill("#2ad8ee"), glow: (g, s) => fill("#3ff4ff")(g, s), rough: 0.3 },
    glowMagenta: { paint: fill("#e030c0"), glow: (g, s) => fill("#ff48dc")(g, s), rough: 0.3 },
    holoA: { paint: holo("#3a0d7a", "#0b4fa8", "DOGELON", "ROCKET RALLY", false), glow: 0.9, rough: 0.3 },
    holoB: { paint: holo("#a0127a", "#3a0d7a", "COIN HUNT", "NEON BELT", true), glow: 0.9, rough: 0.3 },
    chevR: {
      paint: chevrons("#120c22", "#ff48dc", null, 2.8, 1),
      glow: chevrons("#000", "#ff48dc", null, 2.8, 1),
      rough: 0.4,
    },
    chevL: {
      paint: chevrons("#120c22", "#ff48dc", null, 2.8, -1),
      glow: chevrons("#000", "#ff48dc", null, 2.8, -1),
      rough: 0.4,
    },
    chrome: {
      rough: 0.2,
      metal: 0.7,
      paint: (g, s) => {
        const gr = g.createLinearGradient(0, 0, 0, s);
        gr.addColorStop(0, "#b0b4e4");
        gr.addColorStop(0.5, "#5d6488");
        gr.addColorStop(1, "#959bcc");
        g.fillStyle = gr;
        g.fillRect(0, 0, s, s);
      },
    },
  };
}

/* ------------------------------------------------------------------ */
/* Geometry helpers                                                    */
/* ------------------------------------------------------------------ */
type PartOpts = {
  at?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number];
  quat?: THREE.Quaternion;
  tint?: number;
  /** "keep" = primitive's own UVs (text/wraps); "box" = per-face planar projection. */
  uv?: "keep" | "box";
};

type Builder = (geo: THREE.BufferGeometry, cell: string, o?: PartOpts) => THREE.BufferGeometry;

function makeBuilder(atlas: Atlas): Builder {
  return (src, cell, o = {}) => {
    const g = src.index ? src.toNonIndexed() : src;
    if (g !== src) src.dispose();
    for (const k of Object.keys(g.attributes)) {
      if (k !== "position" && k !== "normal" && k !== "uv") g.deleteAttribute(k);
    }
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    const pos = g.getAttribute("position") as THREE.BufferAttribute;
    const n = pos.count;
    let uv = g.getAttribute("uv") as THREE.BufferAttribute | undefined;
    if (o.uv === "box" || !uv) {
      g.computeBoundingBox();
      const bb = g.boundingBox!;
      const sz = new THREE.Vector3().subVectors(bb.max, bb.min);
      const inv = (v: number) => (v > 1e-6 ? 1 / v : 0);
      const ix = inv(sz.x), iy = inv(sz.y), iz = inv(sz.z);
      const arr = new Float32Array(n * 2);
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
      const nrm = new THREE.Vector3();
      for (let t = 0; t < n; t += 3) {
        a.fromBufferAttribute(pos, t);
        b.fromBufferAttribute(pos, t + 1);
        c.fromBufferAttribute(pos, t + 2);
        nrm.subVectors(c, b).cross(b.clone().sub(a));
        const ax = Math.abs(nrm.x), ay = Math.abs(nrm.y), az = Math.abs(nrm.z);
        for (let k = 0; k < 3; k++) {
          const p = k === 0 ? a : k === 1 ? b : c;
          let u: number, v: number;
          if (ax >= ay && ax >= az) {
            u = (p.z - bb.min.z) * iz;
            v = (p.y - bb.min.y) * iy;
          } else if (az >= ay) {
            u = (p.x - bb.min.x) * ix;
            v = (p.y - bb.min.y) * iy;
          } else {
            u = (p.x - bb.min.x) * ix;
            v = (p.z - bb.min.z) * iz;
          }
          arr[(t + k) * 2] = u;
          arr[(t + k) * 2 + 1] = v;
        }
      }
      uv = new THREE.BufferAttribute(arr, 2);
      g.setAttribute("uv", uv);
    }
    const [u0, v0, u1, v1] = atlas.rect(cell);
    for (let i = 0; i < n; i++) {
      const u = THREE.MathUtils.clamp(uv.getX(i), 0, 1);
      const v = THREE.MathUtils.clamp(uv.getY(i), 0, 1);
      uv.setXY(i, u0 + u * (u1 - u0), v0 + v * (v1 - v0));
    }
    const m = new THREE.Matrix4();
    const q = o.quat ?? new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.rot ?? [0, 0, 0])));
    m.compose(new THREE.Vector3(...(o.at ?? [0, 0, 0])), q, new THREE.Vector3(...(o.scale ?? [1, 1, 1])));
    g.applyMatrix4(m);
    const col = new THREE.Color(o.tint ?? 0xffffff);
    const ca = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      ca[i * 3] = col.r;
      ca[i * 3 + 1] = col.g;
      ca[i * 3 + 2] = col.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(ca, 3));
    return g;
  };
}

function merge(parts: THREE.BufferGeometry[]) {
  const g = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  if (!g) throw new Error("decor merge failed");
  g.computeBoundingSphere();
  return g;
}

const B = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

/** Thin box spanning a → b (glow edges on slanted faces). */
function strut(P: Builder, cell: string, a: THREE.Vector3, b: THREE.Vector3, t: number) {
  const d = new THREE.Vector3().subVectors(b, a);
  const len = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  return P(B(t, len, t), cell, { quat: q, at: [mid.x, mid.y, mid.z] });
}

/**
 * Kind = one merged geometry + footprint circles [x, z, r] in local space.
 * Local frame: +Y up, +Z = "facing" direction chosen at placement.
 */
type Kind = {
  name: string;
  geo: THREE.BufferGeometry;
  foot: [number, number, number][];
  /** Hosted variant: drawn inside kinds[host]'s InstancedMesh with aVariant = variant. */
  host?: string;
  variant?: number;
};

/* ---------- HIGHWAY ---------- */
function highwayKinds(P: Builder): Record<string, Kind> {
  // Jersey barrier: along-road, local Z = road direction, 2.0 m long.
  const prof = new THREE.Shape();
  [
    [-0.32, 0], [0.32, 0], [0.32, 0.08], [0.2, 0.26], [0.11, 0.8], [-0.11, 0.8], [-0.2, 0.26], [-0.32, 0.08],
  ].forEach(([x, y], i) => (i ? prof.lineTo(x!, y!) : prof.moveTo(x!, y!)));
  const ex = new THREE.ExtrudeGeometry(prof, { depth: 1.98, bevelEnabled: false, steps: 1 });
  ex.translate(0, 0, -0.99);
  const jersey = merge([
    P(ex, "jersey", { uv: "box" }),
    P(B(0.23, 0.035, 1.98), "steelDark", { at: [0, 0.81, 0] }),
    ...[-0.6, 0.6].flatMap((z) => [
      P(B(0.04, 0.07, 0.14), "glowAmber", { at: [0.165, 0.52, z], rot: [0, 0, 0.17] }),
      P(B(0.04, 0.07, 0.14), "glowAmber", { at: [-0.165, 0.52, z], rot: [0, 0, -0.17] }),
    ]),
  ]);

  // Low steel sign gantry over the shoulder; local X across, +Z faces traffic.
  const span = 2.7;
  const archParts: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) {
    archParts.push(
      P(B(0.42, 0.14, 0.42), "concrete", { at: [sx * span / 2, 0.07, 0], uv: "box" }),
      P(B(0.17, 2.25, 0.17), "steel", { at: [sx * span / 2, 1.2, 0], uv: "box" }),
      P(B(0.19, 0.5, 0.19), "hazard", { at: [sx * span / 2, 0.4, 0], uv: "box" }),
      P(B(0.15, 0.15, 0.15), "glowAmber", { at: [sx * span / 2, 2.42, 0] }),
    );
  }
  archParts.push(
    P(B(span + 0.3, 0.12, 0.12), "steel", { at: [0, 2.28, -0.06], uv: "box" }),
    P(B(span + 0.3, 0.09, 0.09), "steelDark", { at: [0, 1.66, -0.06], uv: "box" }),
  );
  for (let i = 0; i < 4; i++) {
    const x0 = -span / 2 + (i * span) / 4;
    const x1 = x0 + span / 4;
    archParts.push(
      strut(P, "steelDark", new THREE.Vector3(x0, 1.66, -0.06), new THREE.Vector3(x1, 2.28, -0.06), 0.05),
    );
  }
  archParts.push(
    P(B(2.3, 0.66, 0.06), "steelDark", { at: [0, 1.97, 0.05] }),
    P(new THREE.PlaneGeometry(2.24, 0.6), "sign", { at: [0, 1.97, 0.081] }),
    P(new THREE.PlaneGeometry(2.24, 0.6), "sign", { at: [0, 1.97, 0.019], rot: [0, Math.PI, 0] }),
  );
  const signArch = merge(archParts);

  // Chevron board (front = right arrows, back = left arrows). R3 no-white pass: short legs,
  // low board — top 0.91 m local → ≈ 1.73 m at the 1.9 big scale (< 2 m, no tall posts).
  const CHEV_Y = 0.62;
  const chevron = merge([
    P(B(0.07, 0.5, 0.07), "steelDark", { at: [-0.55, 0.25, -0.04] }),
    P(B(0.07, 0.5, 0.07), "steelDark", { at: [0.55, 0.25, -0.04] }),
    P(B(1.56, 0.58, 0.05), "steelDark", { at: [0, CHEV_Y, 0] }),
    P(new THREE.PlaneGeometry(1.5, 0.52), "chevR", { at: [0, CHEV_Y, 0.027] }),
    P(new THREE.PlaneGeometry(1.5, 0.52), "chevL", { at: [0, CHEV_Y, -0.027], rot: [0, Math.PI, 0] }),
  ]);

  // Tyre wall: 3 stacks, alternating orange / red painted bands (no white).
  const tyreParts: THREE.BufferGeometry[] = [];
  const stacks: [number, number, number][] = [[-0.38, 0.12, 3], [0.38, -0.08, 3], [0.05, -0.68, 4]];
  stacks.forEach(([x, z, n], si) => {
    for (let k = 0; k < n; k++) {
      tyreParts.push(
        P(new THREE.CylinderGeometry(0.34, 0.34, 0.25, 14, 1, true), "tyre", {
          at: [x, 0.125 + k * 0.25, z],
          tint: (k + si) % 2 ? 0xffffff : 0xff2626,
        }),
      );
    }
    const top = n * 0.25;
    tyreParts.push(
      P(new THREE.RingGeometry(0.15, 0.34, 14), "rubber", { at: [x, top, z], rot: [-Math.PI / 2, 0, 0] }),
      P(new THREE.CircleGeometry(0.15, 10), "rubber", { at: [x, top - 0.08, z], rot: [-Math.PI / 2, 0, 0], tint: 0x444444 }),
    );
  });
  const tyres = merge(tyreParts);

  // Cone trio.
  const coneParts: THREE.BufferGeometry[] = [];
  ([[-0.62, 0.22, 0.2], [0, 0, -0.3], [0.62, -0.2, 0.5]] as const).forEach(([x, z, ry]) => {
    coneParts.push(
      P(B(0.4, 0.05, 0.4), "rubber", { at: [x, 0.025, z], rot: [0, ry, 0] }),
      P(new THREE.ConeGeometry(0.17, 0.52, 12, 1, true), "cone", { at: [x, 0.31, z] }),
    );
  });
  const cones = merge(coneParts);

  return {
    jersey: { name: "hw-jersey", geo: jersey, foot: [[0, -0.66, 0.34], [0, 0, 0.34], [0, 0.66, 0.34]] },
    signArch: { name: "hw-signArch", geo: signArch, foot: [[-span / 2, 0, 0.35], [0, 0, 0.45], [span / 2, 0, 0.35]] },
    chevron: { name: "hw-chevron", geo: chevron, foot: [[-0.5, 0, 0.3], [0.5, 0, 0.3]] },
    tyres: { name: "hw-tyres", geo: tyres, foot: [[-0.38, 0.12, 0.4], [0.38, -0.08, 0.4], [0.05, -0.68, 0.4]] },
    cones: { name: "hw-cones", geo: cones, foot: [[-0.62, 0.22, 0.28], [0, 0, 0.28], [0.62, -0.2, 0.28]] },
  };
}

/* ---------- OLYMPUS ---------- */
function olympusKinds(P: Builder): Record<string, Kind> {
  // Marble balustrade segment, along-road (2.0 m), pier at +Z end.
  const vase = new THREE.LatheGeometry(
    [[0.06, 0], [0.085, 0.05], [0.05, 0.12], [0.1, 0.24], [0.06, 0.36], [0.085, 0.42]].map(
      ([r, y]) => new THREE.Vector2(r, y),
    ),
    8,
  );
  const balParts: THREE.BufferGeometry[] = [
    P(B(0.5, 0.18, 1.98), "stone", { at: [0, 0.09, 0], uv: "box" }),
    P(B(0.36, 0.08, 1.98), "marble", { at: [0, 0.22, 0], uv: "box" }),
    P(B(0.42, 0.11, 1.98), "marble", { at: [0, 0.72, 0], uv: "box" }),
    P(B(0.44, 0.035, 1.98), "gold", { at: [0, 0.79, 0] }),
    P(B(0.36, 0.92, 0.36), "stone", { at: [0, 0.46, 0.8], uv: "box" }),
    P(B(0.42, 0.07, 0.42), "gold", { at: [0, 0.95, 0.8] }),
  ];
  for (const z of [-0.78, -0.42, -0.06, 0.3]) {
    balParts.push(P(vase.clone(), "marble", { at: [0, 0.26, z] }));
  }
  vase.dispose();
  const balustrade = merge(balParts);

  // Broken fluted column stub + fallen drum.
  const column = merge([
    P(B(0.82, 0.22, 0.82), "marble", { at: [0, 0.11, 0], uv: "box" }),
    P(new THREE.CylinderGeometry(0.37, 0.41, 0.16, 16), "marble", { at: [0, 0.3, 0] }),
    P(new THREE.CylinderGeometry(0.335, 0.335, 0.06, 16), "gold", { at: [0, 0.41, 0] }),
    P(new THREE.CylinderGeometry(0.29, 0.31, 1.12, 16), "flute", { at: [0, 0.99, 0] }),
    P(new THREE.CylinderGeometry(0.285, 0.29, 0.22, 16), "flute", { at: [0.04, 1.6, 0], rot: [0.12, 0, 0.32] }),
    P(new THREE.DodecahedronGeometry(0.16, 0), "marble", { at: [-0.1, 1.72, 0.05], uv: "box" }),
    P(new THREE.CylinderGeometry(0.27, 0.27, 0.52, 16), "flute", { at: [0.72, 0.27, -0.42], rot: [0, 0.7, Math.PI / 2] }),
  ]);

  // Tumbled marble blocks with gold inlay.
  const blocks = merge([
    P(B(1.1, 0.6, 0.76), "marble", { at: [0, 0.3, 0], rot: [0, 0.12, 0], uv: "box" }),
    P(B(1.12, 0.06, 0.78), "meanderGold", { at: [0, 0.48, 0], rot: [0, 0.12, 0], uv: "box" }),
    P(B(0.72, 0.44, 0.6), "marble", { at: [0.12, 0.82, 0.02], rot: [0.04, -0.4, 0.05], uv: "box" }),
    P(B(0.56, 0.42, 0.5), "stone", { at: [-0.88, 0.21, -0.32], rot: [0, 0.55, 0], uv: "box" }),
  ]);

  // Laurel planter: marble base, terracotta urn (Greek key), gold rim, laurel ball.
  const urn = new THREE.LatheGeometry(
    [[0.001, 0], [0.18, 0], [0.27, 0.08], [0.34, 0.3], [0.3, 0.5], [0.36, 0.58], [0.39, 0.62]].map(
      ([r, y]) => new THREE.Vector2(r, y),
    ),
    16,
  );
  const leaf1 = new THREE.IcosahedronGeometry(0.42, 1);
  const planter = merge([
    P(B(0.74, 0.16, 0.74), "marble", { at: [0, 0.08, 0], uv: "box" }),
    P(B(0.8, 0.04, 0.8), "gold", { at: [0, 0.17, 0] }),
    P(urn, "terracotta", { at: [0, 0.19, 0] }),
    P(new THREE.TorusGeometry(0.385, 0.035, 6, 16), "gold", { at: [0, 0.81, 0], rot: [Math.PI / 2, 0, 0] }),
    P(leaf1, "leaf", { at: [0, 1.12, 0], scale: [1, 0.86, 1], uv: "box" }),
    P(new THREE.IcosahedronGeometry(0.27, 1), "leaf", { at: [0.24, 1.36, 0.06], uv: "box", tint: 0xcfe8b8 }),
    P(new THREE.IcosahedronGeometry(0.25, 1), "leaf", { at: [-0.2, 1.38, -0.08], uv: "box" }),
  ]);

  // Low segmental arch with gold trim over the shoulder; local X across, +Z faces traffic.
  const span = 2.3;
  const archParts: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) {
    archParts.push(
      P(B(0.58, 0.2, 0.58), "stone", { at: [sx * span / 2, 0.1, 0], uv: "box" }),
      P(B(0.44, 1.46, 0.44), "marble", { at: [sx * span / 2, 0.93, 0], uv: "box" }),
      P(B(0.56, 0.12, 0.56), "gold", { at: [sx * span / 2, 1.72, 0] }),
      P(new THREE.SphereGeometry(0.1, 8, 6), "glowGold", { at: [sx * span / 2, 1.06, 0.23] }),
    );
  }
  const archY = 1.78;
  archParts.push(
    P(new THREE.TorusGeometry(span / 2, 0.2, 4, 16, Math.PI), "marble", {
      at: [0, archY, 0], scale: [1, 0.58, 1.1], rot: [0, 0, 0], uv: "box",
    }),
    P(new THREE.TorusGeometry(span / 2 + 0.2, 0.045, 5, 18, Math.PI), "gold", { at: [0, archY, 0.2], scale: [1, 0.62, 1] }),
    P(new THREE.TorusGeometry(span / 2 + 0.2, 0.045, 5, 18, Math.PI), "gold", { at: [0, archY, -0.2], scale: [1, 0.62, 1] }),
    P(B(0.3, 0.38, 0.5), "gold", { at: [0, archY + (span / 2) * 0.58 + 0.04, 0] }),
    P(B(span + 0.7, 0.16, 0.5), "meanderGold", { at: [0, archY + (span / 2) * 0.58 + 0.28, 0], uv: "box" }),
  );
  const arch = merge(archParts);

  return {
    balustrade: { name: "ol-balustrade", geo: balustrade, foot: [[0, -0.66, 0.32], [0, 0, 0.32], [0, 0.7, 0.32]] },
    column: { name: "ol-column", geo: column, foot: [[0, 0, 0.55], [0.72, -0.42, 0.34]] },
    blocks: { name: "ol-blocks", geo: blocks, foot: [[0, 0, 0.66], [-0.88, -0.32, 0.38]] },
    planter: { name: "ol-planter", geo: planter, foot: [[0, 0, 0.48]] },
    arch: { name: "ol-arch", geo: arch, foot: [[-span / 2, 0, 0.4], [0, 0, 0.45], [span / 2, 0, 0.4]] },
  };
}

/* ---------- NEON BELT ---------- */
function beltKinds(P: Builder): Record<string, Kind> {
  // Neon rail, along-road (2.0 m).
  const rail = merge([
    P(B(0.44, 0.08, 1.98), "panel", { at: [0, 0.04, 0], tint: 0x8888aa, uv: "box" }),
    P(B(0.3, 0.46, 1.98), "panel", { at: [0, 0.31, 0], uv: "box" }),
    P(B(0.34, 0.05, 1.98), "glowCyan", { at: [0, 0.565, 0] }),
    P(B(0.02, 0.06, 1.9), "glowMagenta", { at: [0.155, 0.2, 0] }),
    P(B(0.02, 0.06, 1.9), "glowMagenta", { at: [-0.155, 0.2, 0] }),
  ]);

  // Neon frame gate over the shoulder; local X across, +Z faces traffic.
  const span = 2.8;
  const h = 2.3;
  const gateParts: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) {
    const glow = sx < 0 ? "glowCyan" : "glowMagenta";
    gateParts.push(
      P(B(0.52, 0.14, 0.52), "panel", { at: [sx * span / 2, 0.07, 0], uv: "box" }),
      P(B(0.28, h, 0.28), "panel", { at: [sx * span / 2, h / 2, 0], uv: "box" }),
    );
    for (const z of [-0.13, 0.13]) {
      gateParts.push(P(B(0.05, h - 0.2, 0.05), glow, { at: [sx * (span / 2 - 0.13), h / 2, z] }));
      gateParts.push(P(B(0.05, h - 0.2, 0.05), glow, { at: [sx * (span / 2 + 0.13), h / 2, z] }));
    }
  }
  gateParts.push(
    P(B(span + 0.28, 0.3, 0.28), "panel", { at: [0, h, 0], uv: "box" }),
    P(B(span - 0.2, 0.05, 0.05), "glowCyan", { at: [0, h - 0.17, 0.13] }),
    P(B(span - 0.2, 0.05, 0.05), "glowMagenta", { at: [0, h - 0.17, -0.13] }),
    P(B(span + 0.3, 0.05, 0.05), "glowMagenta", { at: [0, h + 0.17, 0.13] }),
    P(B(span + 0.3, 0.05, 0.05), "glowCyan", { at: [0, h + 0.17, -0.13] }),
    P(new THREE.OctahedronGeometry(0.2, 0), "glowMagenta", { at: [0, h + 0.45, 0], scale: [1, 1.3, 1] }),
  );
  const gate = merge(gateParts);

  // Glowing hex pylon with emissive edges.
  const pylon = (glow: string) => {
    const parts: THREE.BufferGeometry[] = [
      P(B(0.62, 0.12, 0.62), "panel", { at: [0, 0.06, 0], uv: "box" }),
      P(new THREE.CylinderGeometry(0.2, 0.3, 1.4, 6, 1), "panel", { at: [0, 0.82, 0], uv: "box" }),
      P(new THREE.CylinderGeometry(0.25, 0.21, 0.08, 6), glow, { at: [0, 1.56, 0] }),
      P(new THREE.OctahedronGeometry(0.15, 0), glow, { at: [0, 1.86, 0], scale: [1, 1.4, 1] }),
      P(new THREE.CylinderGeometry(0.31, 0.31, 0.05, 6), glow, { at: [0, 0.15, 0] }),
    ];
    for (let i = 0; i < 6; i++) {
      const th = (i * Math.PI) / 3;
      const a = new THREE.Vector3(Math.sin(th) * 0.305, 0.12, Math.cos(th) * 0.305);
      const b = new THREE.Vector3(Math.sin(th) * 0.205, 1.52, Math.cos(th) * 0.205);
      parts.push(strut(P, glow, a, b, 0.045));
    }
    return merge(parts);
  };

  // Holo billboard on a low stand; +Z face = holoA, back = holoB.
  const bb = merge([
    P(B(0.42, 0.08, 0.5), "panel", { at: [-0.8, 0.04, 0] }),
    P(B(0.42, 0.08, 0.5), "panel", { at: [0.8, 0.04, 0] }),
    P(B(0.12, 0.98, 0.12), "chrome", { at: [-0.8, 0.49, 0] }),
    P(B(0.12, 0.98, 0.12), "chrome", { at: [0.8, 0.49, 0] }),
    P(B(2.5, 1.3, 0.12), "panel", { at: [0, 1.6, 0], uv: "box" }),
    P(new THREE.PlaneGeometry(2.36, 1.16), "holoA", { at: [0, 1.6, 0.062] }),
    P(new THREE.PlaneGeometry(2.36, 1.16), "holoB", { at: [0, 1.6, -0.062], rot: [0, Math.PI, 0] }),
    P(B(2.54, 0.05, 0.14), "glowCyan", { at: [0, 2.26, 0] }),
    P(B(2.54, 0.05, 0.14), "glowCyan", { at: [0, 0.94, 0] }),
    P(B(0.05, 1.36, 0.14), "glowMagenta", { at: [-1.27, 1.6, 0] }),
    P(B(0.05, 1.36, 0.14), "glowMagenta", { at: [1.27, 1.6, 0] }),
  ]);

  // Neon chevron board. R3 no-white pass: short legs, low board — top 0.93 m local → ≈ 1.77 m
  // at the 1.9 big scale (< 2 m, no tall posts).
  const CHEV_Y = 0.62;
  const chevron = merge([
    P(B(0.09, 0.5, 0.09), "panel", { at: [-0.5, 0.25, -0.05] }),
    P(B(0.09, 0.5, 0.09), "panel", { at: [0.5, 0.25, -0.05] }),
    P(B(1.5, 0.56, 0.06), "panel", { at: [0, CHEV_Y, 0] }),
    P(new THREE.PlaneGeometry(1.44, 0.5), "chevR", { at: [0, CHEV_Y, 0.032] }),
    P(new THREE.PlaneGeometry(1.44, 0.5), "chevL", { at: [0, CHEV_Y, -0.032], rot: [0, Math.PI, 0] }),
    P(B(1.54, 0.04, 0.09), "glowCyan", { at: [0, CHEV_Y + 0.29, 0] }),
    P(B(1.54, 0.04, 0.09), "glowCyan", { at: [0, CHEV_Y - 0.29, 0] }),
  ]);

  return {
    rail: { name: "nb-rail", geo: rail, foot: [[0, -0.66, 0.3], [0, 0, 0.3], [0, 0.66, 0.3]] },
    gate: { name: "nb-gate", geo: gate, foot: [[-span / 2, 0, 0.38], [0, 0, 0.45], [span / 2, 0, 0.38]] },
    pylonC: { name: "nb-pylonCyan", geo: pylon("glowCyan"), foot: [[0, 0, 0.42]] },
    pylonM: { name: "nb-pylonMagenta", geo: pylon("glowMagenta"), foot: [[0, 0, 0.42]] },
    billboard: { name: "nb-billboard", geo: bb, foot: [[-0.8, 0, 0.36], [0, 0, 0.4], [0.8, 0, 0.36]] },
    chevron: { name: "nb-chevron", geo: chevron, foot: [[-0.5, 0, 0.3], [0.5, 0, 0.3]] },
  };
}


/* ------------------------------------------------------------------ */
/* Start-zone dressing: low grandstands + banner walls                 */
/* ------------------------------------------------------------------ */
/**
 * These props share the theme's atlas and material and are HOSTED inside an existing
 * InstancedMesh (Highway signArch, Olympus arch, Belt gate) as extra geometry
 * variants. The per-vertex `aPart` and per-instance `aVariant` attributes collapse
 * the parts that don't match (see `installVariantShader`), so 0 extra draw calls.
 * Nothing here is white: theme colours only, max height 2.5 m, no lamps or posts.
 */
const START_ASPECT = 4; // banner planes are 4:1
const STAND_L = 8; // along the road
/** R3 A1: 4 tiers (was 3) → back wall 3.3 m (≈ 3.3× ship height). */
const STAND_TIERS = 4;
const STAND_TIER_D = 0.95;
const STAND_D = STAND_TIERS * STAND_TIER_D + 0.3; // across (front face toward the road at +D/2)
const STAND_H = 3.3;
const WALL_L = 6;
const WALL_D = 0.7;
const WALL_H = 1.8;
/**
 * Addendum G: off-road depth zones run shoulder 0–1.5 / medium 1.5–3 / deep 3 m → wall at
 * ≈ hw + 5 m (Track Mesh owns the real widths). Big props and start dressing stand beyond it.
 */
const DECOR_WALL_M: number = typeof SpikeCourses.OFFROAD_WALL_M === "number" ? SpikeCourses.OFFROAD_WALL_M : 5;
/**
 * T4 décor clearance: every prop footprint stays ≥ halfWidthAt(t) (LOCAL, per sample) +
 * OFFROAD_WALL_M + full barrier depth (2 × barrierHalfDepthM(theme)) + this, from EVERY stretch
 * of the course (roadHit). Only the flush kicker kerb paint is exempt.
 */
const DECOR_CLEAR_EXTRA_M = 1.0;
/** Bend markers (chevron boards) step back this far so they clear the bend's low run. */
const MARKER_BEHIND_RUN_M = 1.6;
const decorClearM = (theme: DecorTheme) => DECOR_WALL_M + 2 * barrierHalfDepthM(theme) + DECOR_CLEAR_EXTRA_M;
/**
 * Inner face ≥ halfWidthAt(t) + this from the centreline. Unity's floor was 2.5 m; R3 moves
 * stands outside the off-road zones + wall (DECOR_WALL_M) + 1 m.
 */
/**
 * R3 A1 landmark: spans the road at LANDMARK_ALONG_M past the line (beyond the grid, so the
 * start-line chase cam frames it). Leg inner faces ≥ hw + wall (DECOR_WALL_M) + 1.5 m.
 */
const LANDMARK_ALONG_M = 30;
const LANDMARK_BAND_CLEAR_EXTRA = 0.2; // T4: leg inner faces ≥ hw + decorClearM(theme) + this
const LANDMARK_LEG_HALF = 1.0;
const LANDMARK_LEG_R = 1.15;
/**
 * R3: the LOW roadside kit (runs, tyres, cones, blocks) still uses R2 offsets past the curb,
 * i.e. inside the future off-road zones. When Track Mesh T4 places the real barriers, set this
 * to DECOR_WALL_M (+ a little) to push that kit out too (or drop the runs: T4 barriers replace
 * them). 0 = unchanged R2 layout. Big props (Plan.big) already stand beyond the wall.
 */
const DECOR_BAND_PUSH_M = 0;
/** Big props: inner footprint edge ≥ hw + DECOR_WALL_M + this. */
/** Near the gantry: Track Mesh legs' outer faces ≈ 9.95 m from the centreline. */
const GANTRY_LEG_OUTER = 9.95;
const GANTRY_LAT_MIN = 10.6;
/** Along-track gap left clear around the line (gantry ±3 m + margin). */
const LINE_GAP_M = 3.5;
/** Props whose along-range comes within this of the line also keep ≥ GANTRY_LAT_MIN. */
const GANTRY_ZONE_M = 8;

type StartPal = {
  crowdBg: string; seat: string; heads: string[]; crowdGlow?: number;
  a: { bg: string; band: string; txt: string; stroke: string; glow?: boolean };
  b: { bg: string; band: string; txt: string; stroke: string; glow?: boolean };
  accents: [string, string, string];
};
const START_PAL: Record<DecorTheme, StartPal> = {
  highway: {
    crowdBg: "#3a3e46", seat: "#2a2d33",
    heads: ["#d8262c", "#ff7a1a", "#ffb020", "#8a5a3c", "#c98a5a", "#22252b", "#b8402a"],
    a: { bg: "#c81e24", band: "#ffb020", txt: "#ffc23a", stroke: "#3a0a0a" },
    b: { bg: "#1d2128", band: "#ff7a1a", txt: "#ff8a2a", stroke: "#000000" },
    accents: ["#d8262c", "#ff7a1a", "#ffb020"],
  },
  olympus: {
    crowdBg: "#c9ad7e", seat: "#b8996a",
    heads: ["#2457b8", "#d9a530", "#3d7a2c", "#c9673a", "#8a2a2a", "#6b4a2a", "#1d3f86"],
    a: { bg: "#2457b8", band: "#d9a530", txt: "#ffd860", stroke: "#10264f" },
    b: { bg: "#2f6a2a", band: "#d9a530", txt: "#ffd860", stroke: "#12300f" },
    accents: ["#d9a530", "#2457b8", "#3d7a2c"],
  },
  belt: {
    crowdBg: "#1a1330", seat: "#120c22", crowdGlow: 0.55,
    heads: ["#3ff4ff", "#ff48dc", "#8a5cff", "#ffd84a", "#2ad8ee", "#e030c0", "#2a1f4a"],
    a: { bg: "#120c22", band: "#3ff4ff", txt: "#3ff4ff", stroke: "#05030c", glow: true },
    b: { bg: "#120c22", band: "#ff48dc", txt: "#ff48dc", stroke: "#05030c", glow: true },
    accents: ["#2ad8ee", "#e030c0", "#8a5cff"],
  },
};

function startCells(theme: DecorTheme): Record<string, Cell> {
  const pal = START_PAL[theme];
  const crowd = (glowOnly: boolean) => (g: Ctx, s: number, r: () => number) => {
    const asp = 2.1; // tier top is 2 m × 0.95 m
    g.fillStyle = glowOnly ? "#000" : pal.crowdBg;
    g.fillRect(0, 0, s, s);
    g.save();
    g.scale(1 / asp, 1);
    const W = s * asp;
    const rows = 3;
    for (let row = 0; row < rows; row++) {
      const y = ((row + 0.5) * s) / rows;
      if (!glowOnly) {
        g.fillStyle = pal.seat;
        g.fillRect(0, y + s * 0.07, W, s * 0.06);
      }
      for (let x = 10; x < W; x += 22 + r() * 10) {
        if (r() < 0.22) continue;
        const col = pal.heads[Math.floor(r() * pal.heads.length)]!;
        g.fillStyle = col;
        g.beginPath(); // torso
        g.ellipse(x, y + s * 0.06, 12, s * 0.06, 0, 0, Math.PI * 2);
        g.fill();
        if (!glowOnly) {
          g.fillStyle = r() < 0.5 ? "#8a5a3c" : "#c98a5a";
          g.beginPath(); // head
          g.arc(x, y - s * 0.035, 7.5, 0, Math.PI * 2);
          g.fill();
        }
        if (r() < 0.18) { // raised arm / scarf
          g.fillStyle = col;
          g.fillRect(x + 6, y - s * 0.12, 4, s * 0.1);
        }
      }
    }
    g.restore();
  };
  const banner = (b: StartPal["a"], word: string, glowOnly: boolean) => (g: Ctx, s: number) => {
    g.fillStyle = glowOnly ? "#000" : b.bg;
    g.fillRect(0, 0, s, s);
    g.save();
    g.scale(1 / START_ASPECT, 1);
    const W = s * START_ASPECT;
    g.fillStyle = b.band;
    g.fillRect(0, 0, W, s * 0.12);
    g.fillRect(0, s * 0.88, W, s * 0.12);
    if (!glowOnly) {
      g.fillStyle = "rgba(0,0,0,0.25)";
      for (let x = 0; x < W; x += s * 0.5) g.fillRect(x, s * 0.12, 3, s * 0.76); // panel seams
    }
    const px = word.length > 8 ? s * 0.46 : s * 0.56;
    text(g, word, W / 2, s * 0.53, px, b.txt, glowOnly ? undefined : b.stroke);
    g.restore();
  };
  const out: Record<string, Cell> = {
    stCrowd: { paint: crowd(false), rough: 0.85, ...(pal.crowdGlow ? { glow: (g: Ctx, s: number, r: () => number) => crowd(true)(g, s, r) } : {}) },
    stBannerA: { paint: banner(pal.a, "DOGELON", false), rough: 0.6, ...(pal.a.glow ? { glow: banner(pal.a, "DOGELON", true) } : {}) },
    stBannerB: { paint: banner(pal.b, "ROCKET RALLY", false), rough: 0.6, ...(pal.b.glow ? { glow: banner(pal.b, "ROCKET RALLY", true) } : {}) },
    // R3 kicker warning strip top: chevrons along travel (+u), theme colours, no white border
    kickWarn: theme === "highway"
      ? { paint: chevrons("#14161c", "#ff7a1a", null, 6, 1, 4), glow: chevrons("#000", "#5a2a06", null, 6, 1, 4), rough: 0.55 }
      : theme === "olympus"
        ? { paint: chevrons("#6e2a14", "#e0aa30", null, 6, 1, 4), glow: chevrons("#000", "#3a2a08", null, 6, 1, 4), rough: 0.5 }
        : { paint: chevrons("#0a0816", "#ff48dc", null, 6, 1, 4), glow: chevrons("#000", "#ff48dc", null, 6, 1, 4), rough: 0.4 },
  };
  pal.accents.forEach((c, i) => {
    out[`stAccent${i}`] = theme === "belt" ? glowFill(c) : { paint: fill(c), rough: 0.5 };
  });
  return out;
}

/** Grandstand (local X along road, +Z toward road) and banner wall. */
function startProps(theme: DecorTheme, P: Builder) {
  const body = theme === "olympus" ? "stone" : theme === "belt" ? "panel" : "concrete";
  const bodyTint = theme === "olympus" ? 0xf2e2c4 : theme === "belt" ? 0xffffff : 0x8a8c90;
  const plinth = theme === "olympus" ? "stone" : theme === "belt" ? "panel" : "steelDark";
  const plinthTint = theme === "olympus" ? 0xb8a07a : theme === "belt" ? 0x9a9ab8 : 0xffffff;
  const back = theme === "olympus" ? "marble" : theme === "belt" ? "panel" : "steelDark";
  const backTint = theme === "olympus" ? 0xe6cfa0 : 0xffffff; // marble tinted cream/sand
  const cap = theme === "olympus" ? "gold" : theme === "belt" ? "stAccent0" : "stAccent1";
  const acc = ["stAccent0", "stAccent1", "stAccent2"];

  // --- grandstand: 3 stepped tiers + back banner wall ---
  const sp: THREE.BufferGeometry[] = [];
  const front = STAND_D / 2 - 0.05;
  const tierD = STAND_TIER_D;
  sp.push(P(B(STAND_L, 0.3, STAND_D), plinth, { at: [0, 0.0, 0], tint: plinthTint, uv: "box" })); // sunk plinth
  for (let k = 0; k < STAND_TIERS; k++) {
    const top = 0.55 + k * 0.58;
    const z1 = front - tierD * k;
    const z0 = z1 - tierD;
    sp.push(P(B(STAND_L - 0.2, top, tierD + 0.02), body, { at: [0, top / 2, (z0 + z1) / 2], tint: bodyTint, uv: "box" }));
    sp.push(P(B(STAND_L - 0.16, 0.07, 0.08), acc[k % 3]!, { at: [0, top - 0.03, z1 + 0.02] })); // tier nosing
    for (let j = 0; j < 4; j++) {
      const x = -STAND_L / 2 + 0.1 + 0.95 + j * 1.95;
      sp.push(P(new THREE.PlaneGeometry(1.9, tierD - 0.06), "stCrowd", { at: [x, top + 0.012, (z0 + z1) / 2], rot: [-Math.PI / 2, 0, 0] }));
      const riser = (k ? 0.58 : top - 0.15) - 0.12;
      sp.push(P(new THREE.PlaneGeometry(1.9, riser), "stCrowd", { at: [x, top - 0.06 - riser / 2, z1 + 0.012] }));
    }
  }
  // back wall carrying the banners (top ≤ STAND_H)
  const bz = front - tierD * STAND_TIERS - 0.1;
  sp.push(P(B(STAND_L, STAND_H - 0.08, 0.2), back, { at: [0, (STAND_H - 0.08) / 2, bz], tint: backTint, uv: "box" }));
  sp.push(P(B(STAND_L + 0.06, 0.08, 0.26), cap, { at: [0, STAND_H - 0.04, bz] }));
  [-2.7, 0, 2.7].forEach((x, i) => {
    const cell = i === 1 ? "stBannerB" : "stBannerA";
    sp.push(P(new THREE.PlaneGeometry(2.56, 0.64), cell, { at: [x, STAND_H - 0.42, bz + 0.105] }));
    sp.push(P(new THREE.PlaneGeometry(2.56, 0.64), i === 1 ? "stBannerA" : "stBannerB", { at: [x, 1.4, bz - 0.105], rot: [0, Math.PI, 0] }));
  });
  // stepped end walls
  for (const sx of [-1, 1]) {
    const sh = new THREE.Shape();
    const pts: [number, number][] = [[-STAND_D / 2, 0], [STAND_D / 2, 0], [STAND_D / 2, 0.62]];
    for (let k = 0; k < STAND_TIERS; k++) {
      const z1 = front - tierD * k;
      const y = 0.62 + k * 0.58;
      pts.push([z1 - tierD, y], [z1 - tierD, y + 0.58]);
    }
    pts.push([-STAND_D / 2, STAND_H - 0.1]);
    pts.forEach(([z, y], i) => (i ? sh.lineTo(z, y) : sh.moveTo(z, y)));
    const ex = new THREE.ExtrudeGeometry(sh, { depth: 0.14, bevelEnabled: false, steps: 1 });
    ex.translate(0, 0, -0.07);
    // shape x → local z, extrude z → local x
    sp.push(P(ex, plinth, { at: [sx * (STAND_L / 2 + 0.02), 0, 0], rot: [0, -Math.PI / 2, 0], tint: plinthTint, uv: "box" }));
  }
  const stand = merge(sp);

  // --- banner wall ---
  const wp: THREE.BufferGeometry[] = [
    P(B(WALL_L, 0.3, WALL_D), plinth, { at: [0, 0.0, 0], tint: plinthTint, uv: "box" }),
    P(B(WALL_L - 0.1, WALL_H - 0.24, 0.26), back, { at: [0, 0.15 + (WALL_H - 0.24) / 2 - 0.06, 0], tint: backTint, uv: "box" }),
    P(B(WALL_L + 0.04, 0.09, 0.34), cap, { at: [0, WALL_H - 0.12, 0] }),
    P(B(WALL_L - 0.06, 0.06, 0.3), acc[2]!, { at: [0, 0.3, 0] }),
  ];
  [-1.5, 1.5].forEach((x, i) => {
    wp.push(P(new THREE.PlaneGeometry(2.84, 0.71), i ? "stBannerB" : "stBannerA", { at: [x, 0.98, 0.135] }));
    wp.push(P(new THREE.PlaneGeometry(2.84, 0.71), i ? "stBannerA" : "stBannerB", { at: [x, 0.98, -0.135], rot: [0, Math.PI, 0] }));
  });
  const wall = merge(wp);
  return { stand, wall };
}

/* ------------------------------------------------------------------ */
/* R3 A1 — start-zone landmark (≥ 2× ship height, spans the road)      */
/* ------------------------------------------------------------------ */
/**
 * Local frame: X across the road (legs at ±span/2), +Y up, +Z faces the grid.
 * y = 0 is ~0.28 m under the road surface at the centreline (placement sink);
 * footings run 4 m down so legs never float where the ground hug falls away or
 * Track Mesh T2 hills change the terrain. Theme colours only — nothing white.
 * Returns the merged geometry, its top (local y) and the extra leg x positions.
 */
function landmarkProps(theme: DecorTheme, P: Builder, span: number) {
  const parts: THREE.BufferGeometry[] = [];
  const hs = span / 2;
  const legs: number[] = [-hs, hs];
  const V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
  if (theme === "highway") {
    // Truss billboard gate: orange tower cores with charcoal chords + X bracing,
    // hazard bases, a 2.4 m "DOGELON / ROCKET RALLY" board across the top.
    const H = 7.7;
    for (const sx of [-1, 1]) {
      const x = sx * hs;
      parts.push(
        P(B(1.7, 4.3, 1.7), "concrete", { at: [x, -2.0, 0], tint: 0x9a9690, uv: "box" }),
        P(B(0.86, H, 0.86), "stAccent1", { at: [x, H / 2, 0], uv: "box" }),
        P(B(1.16, 1.5, 1.16), "hazard", { at: [x, 0.75, 0], uv: "box" }),
        P(B(1.2, 0.18, 1.2), "steelDark", { at: [x, H + 0.09, 0], uv: "box" }),
        P(B(0.5, 0.22, 0.5), "glowAmber", { at: [x, H + 0.29, 0] }),
      );
      for (const cx of [-0.5, 0.5]) for (const cz of [-0.5, 0.5]) {
        parts.push(P(B(0.16, H - 1.4, 0.16), "steelDark", { at: [x + cx, 1.5 + (H - 1.5) / 2, cz], uv: "box" }));
      }
      // X bracing on the road-facing / grid-facing faces
      for (let y = 1.5; y < H - 0.6; y += 1.2) {
        for (const cz of [-0.52, 0.52]) {
          parts.push(strut(P, "steelDark", V(x - 0.5, y, cz), V(x + 0.5, y + 1.2, cz), 0.08));
          parts.push(strut(P, "steelDark", V(x + 0.5, y, cz), V(x - 0.5, y + 1.2, cz), 0.08));
        }
        for (const cx of [-0.52, 0.52]) {
          parts.push(strut(P, "steelDark", V(x + cx, y, -0.5), V(x + cx, y + 1.2, 0.5), 0.08));
        }
      }
      // amber warning lights up the inner face (small, flush — not lamps)
      for (let y = 2.2; y < H - 1; y += 1.4) parts.push(P(B(0.12, 0.3, 0.06), "glowAmber", { at: [x - sx * 0.44, y, 0.3] }));
    }
    // header truss: two chords front + back, diagonals, board with banners
    const yT = H - 0.1, yB = H - 2.75;
    const L = span + 1.4;
    for (const z of [-0.62, 0.62]) {
      parts.push(
        P(B(L, 0.22, 0.22), "steelDark", { at: [0, yT, z], uv: "box" }),
        P(B(L, 0.22, 0.22), "steelDark", { at: [0, yB, z], uv: "box" }),
      );
    }
    const bays = Math.max(6, Math.round(span / 2.2));
    for (let i = 0; i < bays; i++) {
      const x0 = -L / 2 + (i * L) / bays, x1 = x0 + L / bays;
      parts.push(strut(P, "steelDark", V(x0, yB, -0.62), V(x1, yT, -0.62), 0.09));
    }
    const bw = span - 1.0, bh = 2.3, by = (yT + yB) / 2;
    parts.push(
      P(B(bw, bh, 0.24), "steelDark", { at: [0, by, 0], uv: "box" }),
      P(B(bw + 0.1, 0.12, 0.3), "glowAmber", { at: [0, by + bh / 2 + 0.03, 0] }),
      P(B(bw + 0.1, 0.12, 0.3), "glowAmber", { at: [0, by - bh / 2 - 0.03, 0] }),
    );
    const n = 3, pw = (bw - 0.4) / n;
    const ph = Math.min(bh - 0.25, pw / START_ASPECT);
    for (let i = 0; i < n; i++) {
      const x = -bw / 2 + 0.2 + pw * (i + 0.5);
      parts.push(P(new THREE.PlaneGeometry(pw - 0.12, ph), i === 1 ? "stBannerB" : "stBannerA", { at: [x, by, 0.125] }));
      parts.push(P(new THREE.PlaneGeometry(pw - 0.12, ph), i === 1 ? "stBannerA" : "stBannerB", { at: [x, by, -0.125], rot: [0, Math.PI, 0] }));
    }
    return { geo: merge(parts), legs };
  }
  if (theme === "olympus") {
    // Temple portico: paired fluted columns each side (sand-tinted marble, gold rings),
    // banner architrave, Greek-key frieze, terracotta-faced pediment, gold acroterion.
    const SAND = 0xfff2dc, CREAM = 0xfff8ea; // light warm tints over the (now sand) stone cells
    const colH = 4.3, plH = 0.7;
    const pair = 2.0;
    legs.push(-hs - pair, hs + pair);
    for (const x of legs) {
      parts.push(
        P(B(2.0, 4.3, 2.0), "stone", { at: [x, -2.0, 0], uv: "box" }),
        P(B(1.7, plH, 1.7), "marble", { at: [x, plH / 2, 0], tint: SAND, uv: "box" }),
        P(B(1.82, 0.1, 1.82), "gold", { at: [x, plH + 0.05, 0] }),
        P(new THREE.CylinderGeometry(0.72, 0.76, 0.3, 20), "marble", { at: [x, plH + 0.25, 0], tint: SAND }),
        P(new THREE.CylinderGeometry(0.56, 0.64, colH - 0.3, 20), "flute", { at: [x, plH + 0.4 + (colH - 0.3) / 2, 0], tint: CREAM }),
        P(new THREE.TorusGeometry(0.62, 0.06, 6, 20), "gold", { at: [x, plH + 0.45, 0], rot: [Math.PI / 2, 0, 0] }),
        P(new THREE.CylinderGeometry(0.78, 0.58, 0.32, 20), "marble", { at: [x, plH + colH + 0.1, 0], tint: SAND }),
        P(B(1.7, 0.26, 1.7), "gold", { at: [x, plH + colH + 0.39, 0] }),
      );
    }
    const yA = plH + colH + 0.52; // architrave base
    const L = span + 2 * pair + 2.4;
    const aH = 1.2;
    parts.push(
      P(B(L, aH, 1.6), "marble", { at: [0, yA + aH / 2, 0], tint: SAND, uv: "box" }),
      P(B(L + 0.1, 0.4, 1.7), "meanderGold", { at: [0, yA + aH + 0.2, 0], uv: "box" }),
      P(B(L + 0.6, 0.26, 2.0), "stone", { at: [0, yA + aH + 0.53, 0], uv: "box" }),
    );
    // banners on the architrave (front/back)
    const ph = aH - 0.24, pw = ph * START_ASPECT;
    for (const [i, x] of [-pw - 0.3, 0, pw + 0.3].entries()) {
      parts.push(P(new THREE.PlaneGeometry(pw, ph), i === 1 ? "stBannerA" : "stBannerB", { at: [x, yA + aH / 2, 0.805] }));
      parts.push(P(new THREE.PlaneGeometry(pw, ph), i === 1 ? "stBannerB" : "stBannerA", { at: [x, yA + aH / 2, -0.805], rot: [0, Math.PI, 0] }));
    }
    const yP = yA + aH + 0.66;
    const pedH = 1.25;
    const tri = new THREE.Shape();
    tri.moveTo(-(L + 0.4) / 2, 0); tri.lineTo((L + 0.4) / 2, 0); tri.lineTo(0, pedH); tri.lineTo(-(L + 0.4) / 2, 0);
    const ped = new THREE.ExtrudeGeometry(tri, { depth: 1.7, bevelEnabled: false, steps: 1 });
    ped.translate(0, 0, -0.85);
    parts.push(P(ped, "terracotta", { at: [0, yP, 0], uv: "box" }));
    const inner = new THREE.Shape();
    const iw = (L + 0.4) / 2 - 1.2, ihh = pedH - 0.4;
    inner.moveTo(-iw, 0); inner.lineTo(iw, 0); inner.lineTo(0, ihh); inner.lineTo(-iw, 0);
    for (const z of [0.86, -0.86]) {
      const sg = new THREE.ShapeGeometry(inner);
      parts.push(P(sg, "gold", { at: [0, yP + 0.18, z], rot: [0, z > 0 ? 0 : Math.PI, 0], uv: "box" }));
    }
    parts.push(P(new THREE.OctahedronGeometry(0.34, 0), "gold", { at: [0, yP + pedH + 0.22, 0], scale: [1, 1.5, 0.6] }));
    return { geo: merge(parts), legs };
  }
  // Belt: neon ring gate — hex pylons, segmented elliptic arch (panel core with cyan
  // front / magenta back tubes), hanging holo banner, magenta apex crystal.
  const pH = 2.8, apex = 8.0;
  for (const sx of [-1, 1]) {
    const x = sx * hs;
    const glow = sx < 0 ? "glowCyan" : "glowMagenta";
    parts.push(
      P(B(2.0, 4.3, 2.0), "panel", { at: [x, -2.0, 0], tint: 0x8888aa, uv: "box" }),
      P(new THREE.CylinderGeometry(0.78, 1.0, pH, 6), "panel", { at: [x, pH / 2, 0], uv: "box" }),
      P(new THREE.CylinderGeometry(1.04, 1.04, 0.1, 6), glow, { at: [x, 0.3, 0] }),
      P(new THREE.CylinderGeometry(0.84, 0.84, 0.12, 6), glow, { at: [x, pH - 0.1, 0] }),
    );
    for (let i = 0; i < 6; i++) {
      const th = (i * Math.PI) / 3;
      parts.push(strut(P, glow, V(x + Math.sin(th) * 1.0, 0.35, Math.cos(th) * 1.0), V(x + Math.sin(th) * 0.78, pH - 0.15, Math.cos(th) * 0.78), 0.07));
    }
  }
  const b = apex - pH;
  const seg = 30;
  const ell = (k: number, a: number, bb: number, z: number) => {
    const th = Math.PI - (k / seg) * Math.PI;
    return V(Math.cos(th) * a, pH + Math.sin(th) * bb, z);
  };
  for (let k = 0; k < seg; k++) {
    parts.push(strut(P, "panel", ell(k, hs, b, 0), ell(k + 1, hs, b, 0), 0.55));
    parts.push(strut(P, "glowCyan", ell(k, hs, b, 0.33), ell(k + 1, hs, b, 0.33), 0.13));
    parts.push(strut(P, "glowMagenta", ell(k, hs, b, -0.33), ell(k + 1, hs, b, -0.33), 0.13));
    parts.push(strut(P, k % 2 ? "glowMagenta" : "glowCyan", ell(k, hs - 0.3, b - 0.3, 0), ell(k + 1, hs - 0.3, b - 0.3, 0), 0.08));
  }
  // hanging holo sign under the apex
  const sw = 7.6, sh = sw / START_ASPECT + 0.2, sy = apex - 0.95 - sh / 2;
  parts.push(
    P(B(sw, sh, 0.22), "panel", { at: [0, sy, 0], uv: "box" }),
    P(new THREE.PlaneGeometry(sw - 0.2, sh - 0.2), "stBannerA", { at: [0, sy, 0.115] }),
    P(new THREE.PlaneGeometry(sw - 0.2, sh - 0.2), "stBannerB", { at: [0, sy, -0.115], rot: [0, Math.PI, 0] }),
    P(B(sw + 0.1, 0.07, 0.26), "glowCyan", { at: [0, sy + sh / 2, 0] }),
    P(B(sw + 0.1, 0.07, 0.26), "glowMagenta", { at: [0, sy - sh / 2, 0] }),
  );
  for (const sx of [-1, 1]) {
    const hx = sx * (sw / 2 - 0.4);
    const ty = pH + b * Math.sqrt(Math.max(0, 1 - (hx / hs) ** 2));
    parts.push(strut(P, "chrome", V(hx, sy + sh / 2, 0), V(hx, ty - 0.2, 0), 0.07));
  }
  parts.push(P(new THREE.OctahedronGeometry(0.42, 0), "glowMagenta", { at: [0, apex + 0.55, 0], scale: [1, 1.5, 1] }));
  return { geo: merge(parts), legs };
}

function withPart(g: THREE.BufferGeometry, part: number) {
  g.setAttribute("aPart", new THREE.BufferAttribute(new Float32Array(g.getAttribute("position").count).fill(part), 1));
  return g;
}

/** Collapse vertices whose part ≠ the instance's variant (degenerate → not rasterised). */
function installVariantShader(mat: THREE.MeshStandardMaterial) {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aPart;\nattribute float aVariant;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nif (abs(aPart - aVariant) > 0.5) transformed = vec3(0.0, -4000.0, 0.0);",
      );
  };
  mat.customProgramCacheKey = () => "spikeDecorVariant1";
}

/* ------------------------------------------------------------------ */
/* Layout                                                              */
/* ------------------------------------------------------------------ */
type Plan = {
  /** Continuous run on the outside of bends (+ short runs on straights). */
  run: string;
  /** Bend marker on the outside, behind the run (directional boards). Offsets in this
   * plan are metres PAST THE OUTER CURB EDGE at that point (hw(t) + curb + offset). */
  marker?: { kind: string; every: number; offset: number; directional: boolean };
  /** Apex props on the inside of bends. */
  apex: string[];
  /** Shoulder gantries on straights. */
  arch: { kind: string; every: number; offset: number };
  /** Short runs on straights. */
  straightRun: { every: number; segs: number };
  /** Scatter rows (metres between, offset band past the curb, facing). */
  scatter: { kinds: string[]; every: number; off: [number, number]; face: "road" | "traffic" | "along"; tilt?: number }[];
  /**
   * Addendum G "props > ~2.6 m": kind → scale. These kinds are placed BEYOND the off-road wall
   * (inner footprint ≥ hw + DECOR_WALL_M + BIG_CLEAR_M; plan offset adds a little jitter), so
   * the bigger size never sits in the drivable zones or blocks the racing line.
   */
  big?: Record<string, number>;
};

const PLANS: Record<DecorTheme, Plan> = {
  highway: {
    run: "jersey",
    marker: { kind: "chevron", every: 8, offset: 2.4, directional: true },
    apex: ["tyres", "cones"],
    arch: { kind: "signArch", every: 80, offset: 2.35 },
    straightRun: { every: 52, segs: 5 },
    scatter: [
      { kinds: ["tyres"], every: 36, off: [1.3, 2.4], face: "road" },
      { kinds: ["cones"], every: 26, off: [1.45, 2.0], face: "along" },
    ],
    big: { signArch: 1.45, chevron: 1.9 },
  },
  olympus: {
    run: "balustrade",
    marker: { kind: "planter", every: 11, offset: 1.8, directional: false },
    apex: ["column", "blocks"],
    arch: { kind: "arch", every: 95, offset: 2.15 },
    straightRun: { every: 72, segs: 5 },
    scatter: [
      { kinds: ["column"], every: 24, off: [1.3, 2.8], face: "road" },
      { kinds: ["planter"], every: 29, off: [0.9, 1.4], face: "road" },
      { kinds: ["blocks"], every: 38, off: [1.8, 3.2], face: "road" },
    ],
    big: { arch: 1.35, column: 1.6, planter: 1.5 },
  },
  belt: {
    run: "rail",
    marker: { kind: "chevron", every: 9, offset: 2.4, directional: true },
    apex: ["pylonC", "pylonM"],
    arch: { kind: "gate", every: 70, offset: 2.4 },
    straightRun: { every: 80, segs: 5 },
    scatter: [
      { kinds: ["pylonC", "pylonM"], every: 15, off: [1.0, 1.2], face: "road" },
      { kinds: ["billboard"], every: 52, off: [2.6, 3.0], face: "traffic", tilt: 0.5 },
    ],
    big: { gate: 1.35, pylonC: 1.4, pylonM: 1.4, billboard: 1.25, chevron: 1.9 },
  },
};

type Circle = { x: number; z: number; r: number; group: number };

export function buildCourseDecor(
  curve: THREE.Curve<THREE.Vector3>,
  theme: DecorTheme,
  onNeed?: (done: number, total: number) => void,
): CourseDecor {
  const len = Math.max(1, curve.getLength());
  const roadW = resolveHalfWidthAt(curve);
  const CLEAR = decorClearM(theme);
  const N = Math.max(64, Math.round(len));
  const step = len / N;
  const up = new THREE.Vector3(0, 1, 0);

  // --- centreline samples (1 m) ---
  const px = new Float32Array(N), py = new Float32Array(N), pz = new Float32Array(N);
  const tx = new Float32Array(N), tz = new Float32Array(N);
  const hw = new Float32Array(N); // road half-width per sample (variable-width road)
  const tmpP = new THREE.Vector3(), tmpT = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    curve.getPointAt(i / N, tmpP);
    curve.getTangentAt(i / N, tmpT);
    px[i] = tmpP.x; py[i] = tmpP.y; pz[i] = tmpP.z;
    const l = Math.hypot(tmpT.x, tmpT.z) || 1;
    tx[i] = tmpT.x / l; tz[i] = tmpT.z / l;
    hw[i] = roadW.at(i / N);
  }
  const idx = (m: number) => ((Math.round(m / step) % N) + N) % N;

  /** Nearest centreline sample (horizontal). */
  const nearest = (x: number, z: number) => {
    let best = Infinity, bi = 0;
    for (let i = 0; i < N; i++) {
      const dx = px[i]! - x, dz = pz[i]! - z;
      const d = dx * dx + dz * dz;
      if (d < best) { best = d; bi = i; }
    }
    return { d: Math.sqrt(best), i: bi };
  };
  /**
   * True if a circle (x, z, r) touches ANY stretch of the course: every sample is
   * tested against its own half-width + curb + gap, so a prop beside one section
   * can't sit on a neighbouring section that runs close (hairpin returns, S-bends).
   */
  const roadHit = (x: number, z: number, r: number, clear = CLEAR) => {
    for (let i = 0; i < N; i++) {
      const lim = hw[i]! + clear + r;
      const dx = px[i]! - x, dz = pz[i]! - z;
      if (dx * dx + dz * dz < lim * lim) return true;
    }
    return false;
  };
  // T4: one terrain rule shared with spikeOffroad's ground disc (banked surfaceAt → wall foot → far hills).
  const field = groundFieldFor(curve);
  const groundY = (x: number, z: number) => field.heightAt(x, z);
  const startZone = resolveStartZone(curve);
  const inStart = (i: number) => {
    if (startZone) return inZone(i / N, startZone);
    const m = i * step;
    return m < START_AFTER_M || m > len - START_BEFORE_M;
  };

  // --- signed curvature per sample over ±6 m (left turn > 0) ---
  const W = Math.max(1, Math.round(6 / step));
  const k = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = (i - W + N) % N, b = (i + W) % N;
    const cross = tz[a]! * tx[b]! - tx[a]! * tz[b]!; // (a × b).y
    const dot = tx[a]! * tx[b]! + tz[a]! * tz[b]!;
    k[i] = Math.atan2(cross, dot); // cross.y < 0 = right turn → left-positive
  }
  const BEND = 0.2;
  const isBend = Array.from(k, (v) => Math.abs(v) > BEND);
  type Region = { a: number; b: number; dir: number; apex: number };
  const regions: Region[] = [];
  {
    // start scanning from a straight sample so wrap-around regions stay whole
    let s0 = isBend.findIndex((v) => !v);
    if (s0 < 0) s0 = 0;
    let cur: Region | null = null;
    let gap = 0;
    for (let n = 0; n < N; n++) {
      const i = (s0 + n) % N;
      if (isBend[i]) {
        if (cur && gap <= Math.round(10 / step)) {
          cur.b = s0 + n;
        } else {
          if (cur) regions.push(cur);
          cur = { a: s0 + n, b: s0 + n, dir: 0, apex: s0 + n };
        }
        gap = 0;
      } else if (cur) gap++;
    }
    if (cur) regions.push(cur);
    for (const r of regions) {
      let sum = 0, best = 0;
      for (let j = r.a; j <= r.b; j++) {
        const v = k[j % N]!;
        sum += v;
        if (Math.abs(v) > best) { best = Math.abs(v); r.apex = j; }
      }
      r.dir = Math.sign(sum) || 1;
    }
  }
  const bendLen = regions.filter((r) => (r.b - r.a) * step >= 6);
  const inBend = new Uint8Array(N);
  for (const r of bendLen) for (let j = r.a - 6; j <= r.b + 6; j++) inBend[((j % N) + N) % N] = 1;

  // --- R3 A1 landmark plan (span from the local half-width; needs hw before kinds) ---
  let lmPlan: { along: number; lat: number; hwMax: number } | null = null;
  {
    const zB = startZone ? startZone.t1 * len : START_AFTER_M;
    const along = Math.min(LANDMARK_ALONG_M, zB - 4);
    if (along > LINE_GAP_M + LANDMARK_LEG_R + 1) {
      let hwMax = 0;
      for (let s2 = along - 3; s2 <= along + 3; s2 += 0.5) hwMax = Math.max(hwMax, hw[idx(s2)]!);
      lmPlan = { along, lat: hwMax + CLEAR + LANDMARK_BAND_CLEAR_EXTRA + LANDMARK_LEG_HALF, hwMax };
    }
  }

  // --- atlas, kinds, material ---
  const cells = { ...(theme === "olympus" ? olympusCells() : theme === "belt" ? beltCells() : highwayCells()), ...startCells(theme) };
  const atlas = buildAtlas(cells, theme === "olympus" ? 17 : theme === "belt" ? 29 : 7);
  const P = makeBuilder(atlas);
  const kinds: Record<string, Kind> = theme === "olympus" ? olympusKinds(P) : theme === "belt" ? beltKinds(P) : highwayKinds(P);
  for (const k of Object.values(kinds)) withPart(k.geo, 0);
  // Start dressing hosted in the theme's shoulder-gantry mesh (0 extra draw calls).
  const START_HOST = theme === "olympus" ? "arch" : theme === "belt" ? "gate" : "signArch";
  const STK = theme === "olympus" ? "ol" : theme === "belt" ? "nb" : "hw";
  {
    const sp = startProps(theme, P);
    const host = kinds[START_HOST]!;
    const lm = lmPlan ? landmarkProps(theme, P, lmPlan.lat * 2) : null;
    host.geo = merge([host.geo, withPart(sp.stand, 1), withPart(sp.wall, 2), ...(lm ? [withPart(lm.geo, 3)] : []), withPart(kickStripGeo(theme, P), 4)]);
    kinds.kickWarn = { name: `${STK}-kickWarn`, geo: host.geo, foot: [[0, -0.75, 0.28], [0, 0.75, 0.28]], host: START_HOST, variant: 4 };
    if (lm) {
      kinds.landmark = { name: `${STK}-landmark`, geo: host.geo, foot: lm.legs.map((x) => [x, 0, LANDMARK_LEG_R] as [number, number, number]), host: START_HOST, variant: 3 };
    }
    const standFoot: [number, number, number][] = [-3, -1, 1, 3].map((x) => [x, 0, STAND_D / 2 + 0.05] as [number, number, number]);
    const wallFoot: [number, number, number][] = [-2.25, -0.75, 0.75, 2.25].map((x) => [x, 0, 0.55] as [number, number, number]);
    kinds.startStand = { name: `${STK}-startStand`, geo: host.geo, foot: standFoot, host: START_HOST, variant: 1 };
    kinds.startWall = { name: `${STK}-startWall`, geo: host.geo, foot: wallFoot, host: START_HOST, variant: 2 };
  }
  const plan = PLANS[theme];
  const R = rng(theme === "olympus" ? 1231 : theme === "belt" ? 7771 : 4242);

  // --- placement ---
  const circles: Circle[] = [];
  /** QA: why candidates were rejected, per kind. */
  const rejects: Record<string, { road: number; start: number; overlap: number; kick: number }> = {};
  const rej = (k: string, why: "road" | "start" | "overlap" | "kick") => {
    (rejects[k] ??= { road: 0, start: 0, overlap: 0, kick: 0 })[why]++;
    return false;
  };
  // --- kickers: tall décor is skipped inside t0..t1 (same wrap as startZoneOf) ---
  const kickers = resolveKickers(curve);
  const inKick = (i: number) => kickers.some((kk) => inZone(i / N, kk));
  /** Prop top (m, its own part only) per kind, for the kicker height rule. */
  const kindTop: Record<string, number> = {};
  for (const [kn, kind] of Object.entries(kinds)) {
    const pp = kind.geo.getAttribute("position") as THREE.BufferAttribute;
    const pa = kind.geo.getAttribute("aPart") as THREE.BufferAttribute;
    const part = kind.variant ?? 0;
    let top = 0;
    for (let i = 0; i < pp.count; i++) if (Math.abs(pa.getX(i) - part) < 0.5) top = Math.max(top, pp.getY(i));
    kindTop[kn] = top;
  }
  const mats = new Map<string, THREE.Matrix4[]>();
  let groupId = 1;
  const basis = new THREE.Matrix4();
  const fwd = new THREE.Vector3(), xa = new THREE.Vector3();
  const mOut = new THREE.Matrix4();

  /** world XZ of a local footprint point under (pos, f). */
  const footWorld = (x: number, z: number, lx: number, lz: number, f: THREE.Vector3) => {
    xa.crossVectors(up, f).normalize();
    return [x + xa.x * lx + f.x * lz, z + xa.z * lx + f.z * lz] as const;
  };

  /**
   * Try to place `kind` at world (x, z), local +Z = f. Returns true if placed.
   * `group` lets run members touch each other.
   */
  const tryPlace = (kindName: string, x: number, z: number, f: THREE.Vector3, scale: number, group = 0, allowStart = false) => {
    const kind = kinds[kindName];
    if (!kind) return false;
    const g = group || groupId++;
    const world: Circle[] = [];
    for (const [lx, lz, r] of kind.foot) {
      const [wx, wz] = footWorld(x, z, lx * scale, lz * scale, f);
      const rr = r * scale;
      if (roadHit(wx, wz, rr, kindName === "kickWarn" ? 0 : CLEAR)) return rej(kindName, "road");
      const nr = nearest(wx, wz);
      if (!allowStart && inStart(nr.i)) return rej(kindName, "start");
      if (kickers.length && kindTop[kindName]! * scale > KICK_MAX_PROP_H && inKick(nr.i)) return rej(kindName, "kick");
      for (const c of circles) {
        if (c.group === g) continue;
        const dx = c.x - wx, dz = c.z - wz;
        if (dx * dx + dz * dz < (c.r + rr + 0.12) ** 2) return rej(kindName, "overlap");
      }
      world.push({ x: wx, z: wz, r: rr, group: g });
    }
    circles.push(...world);
    xa.crossVectors(up, f).normalize();
    basis.makeBasis(xa, up, f);
    mOut.copy(basis).scale(new THREE.Vector3(scale, scale, scale));
    // y: kicker kerb paint sits on the road plane; everything else on the terrain, at the LOWEST
    // of its centre + footprint heights (never floats on slopes / banks; sinks ≤ the local Δy).
    let gy = kindName === "kickWarn" ? field.surfaceYAt(x, z) - 0.03 : groundY(x, z);
    if (kindName !== "kickWarn") for (const c of world) gy = Math.min(gy, groundY(c.x, c.z));
    mOut.setPosition(x, gy - (allowStart ? 0.12 : 0.04), z);
    let list = mats.get(kindName);
    if (!list) mats.set(kindName, (list = []));
    list.push(mOut.clone());
    return true;
  };

  /** Frame at metre m: point, tangent (xz), right (xz). */
  const frameAt = (m: number) => {
    const i = idx(m);
    const t = new THREE.Vector3(tx[i]!, 0, tz[i]!);
    const right = new THREE.Vector3().crossVectors(t, up).normalize();
    return { i, x: px[i]!, z: pz[i]!, t, right };
  };
  /** Plan offsets are metres past the outer curb at m → distance from the centreline. */
  const edgeOff = (m: number, off: number) => hw[idx(m)]! + CLEAR + DECOR_BAND_PUSH_M + off;
  /** Footprint bounding radius of a kind (local, unscaled). */
  const footR = (kn: string) => Math.max(0, ...(kinds[kn]?.foot ?? []).map(([x, z, r]) => Math.hypot(x, z) + r));
  const bigScale = (kn: string) => plan.big?.[kn];
  /** Centre distance for a big prop: beyond the wall, footprint clear by BIG_CLEAR_M, small jitter. */
  const bigOff = (m: number, kn: string, off0: number, scale: number) =>
    hw[idx(m)]! + CLEAR + footR(kn) * scale + off0 * 0.35;
  const spot = (kindName: string, m: number, side: number, off0: number, face: "road" | "traffic" | "along", tilt = 0, scale = 1) => {
    const fr = frameAt(m);
    const bs = bigScale(kindName);
    if (bs) scale *= bs;
    const off = bs ? bigOff(m, kindName, off0, scale) : edgeOff(m, off0);
    const x = fr.x + fr.right.x * side * off;
    const z = fr.z + fr.right.z * side * off;
    if (face === "along") fwd.copy(fr.t);
    else if (face === "road") fwd.copy(fr.right).multiplyScalar(-side);
    else {
      // toward oncoming traffic, tilted toward the road by `tilt`
      fwd.copy(fr.t).multiplyScalar(-Math.cos(tilt)).addScaledVector(fr.right, -side * Math.sin(tilt)).normalize();
    }
    return tryPlace(kindName, x, z, fwd.clone(), scale);
  };

  /** Segments end-to-end along the offset path from m0 to m1. */
  const run = (kindName: string, m0: number, m1: number, side: number, off0: number) => {
    const g = groupId++;
    const SEG = 2.02;
    let acc = SEG / 2;
    let prev: [number, number] | null = null;
    let placed = 0;
    for (let m = m0; m <= m1; m += 0.25) {
      const fr = frameAt(m);
      const off = edgeOff(m, off0);
      const x = fr.x + fr.right.x * side * off;
      const z = fr.z + fr.right.z * side * off;
      if (prev) acc += Math.hypot(x - prev[0], z - prev[1]);
      prev = [x, z];
      if (acc >= SEG) {
        acc -= SEG;
        // orient along the local chord of the offset path
        const fb = frameAt(m + 1);
        const fa = frameAt(m - 1);
        const ob = edgeOff(m + 1, off0), oa = edgeOff(m - 1, off0);
        fwd.set(
          fb.x + fb.right.x * side * ob - (fa.x + fa.right.x * side * oa),
          0,
          fb.z + fb.right.z * side * ob - (fa.z + fa.right.z * side * oa),
        ).normalize();
        // centre is SEG/2 behind the current point
        const cx = x - fwd.x * (SEG / 2);
        const cz = z - fwd.z * (SEG / 2);
        if (tryPlace(kindName, cx, cz, fwd.clone(), 1, g)) placed++;
      }
    }
    return placed;
  };

  // 00) Kicker warning strips: low chevron kerbs just past the curb on both sides, tLip ± 3 m.
  let kickStrips = 0;
  for (const kk of kickers) {
    const g = groupId++;
    for (const side of [1, -1]) {
      for (let a = -KICK_WARN_HALF_M + KICK_SEG_L / 2; a <= KICK_WARN_HALF_M - KICK_SEG_L / 2 + 1e-6; a += KICK_SEG_L) {
        const m = kk.tLip * len + a;
        const fr = frameAt(m);
        // Hug the edge just clear of the road test (≈ hw + 0.8…1.3 m); step out on tight inner bends.
        for (let k = 0; k < 4; k++) {
          const off = hw[idx(m)]! + 0.3 + k * 0.15; // flush kerb paint on the shoulder, beside the curb
          if (tryPlace("kickWarn", fr.x + fr.right.x * side * off, fr.z + fr.right.z * side * off, fr.t.clone(), 1, g, true)) { kickStrips++; break; }
        }
      }
    }
  }

  // 0) Start zone: low grandstands + banner walls BESIDE the road (placed first so they
  //    win overlaps). Inner face ≥ hw(t) + 2.5 m over the prop's whole length; a clear
  //    gap of ±LINE_GAP_M at the line, and ≥ GANTRY_LAT_MIN m within ±GANTRY_ZONE_M.
  type StartProp = { kind: string; m0: number; m1: number; side: number; inner: number; gantryClear: number | null };
  const startPlaced: StartProp[] = [];
  // R3 A1: the landmark goes first so stands/walls work around its feet.
  let landmarkStat: Record<string, unknown> | null = null;
  if (lmPlan && kinds.landmark) {
    const fr = frameAt(lmPlan.along);
    const f = fr.t.clone().negate(); // front (+Z) faces the grid / oncoming racers
    const ok = tryPlace("landmark", fr.x, fr.z, f, 1, 0, true);
    // top above the road surface: geometry max y of part 3 − placement sink (0.16 + 0.12)
    const pa = kinds.landmark.geo.getAttribute("aPart") as THREE.BufferAttribute;
    const pp = kinds.landmark.geo.getAttribute("position") as THREE.BufferAttribute;
    let top = -Infinity, legMinX = Infinity;
    for (let i = 0; i < pp.count; i++) if (Math.abs(pa.getX(i) - 3) < 0.5) top = Math.max(top, pp.getY(i));
    for (const [lx] of kinds.landmark.foot) legMinX = Math.min(legMinX, Math.abs(lx));
    landmarkStat = {
      placed: ok, along: +lmPlan.along.toFixed(1), heightAboveRoadM: +(top - GROUND_DROP - 0.12).toFixed(2),
      span: +(lmPlan.lat * 2).toFixed(2), hwMax: +lmPlan.hwMax.toFixed(2),
      legInnerOverHw: +(legMinX - LANDMARK_LEG_HALF - lmPlan.hwMax).toFixed(2),
    };
  }
  if (startZone) {
    const zA = (startZone.t0 > startZone.t1 ? startZone.t0 - 1 : startZone.t0) * len;
    const zB = startZone.t1 * len;
    const GAP = 3;
    for (const side of [1, -1]) {
      const pattern = side > 0 ? ["startWall", "startStand", "startStand"] : ["startStand", "startWall", "startStand"];
      let m = zA + (side > 0 ? 2 : 4.5);
      let k = 0;
      let guard = 0;
      while (guard++ < 200) {
        const kn = pattern[k % pattern.length]!;
        const L = kn === "startStand" ? STAND_L : WALL_L;
        const D = kn === "startStand" ? STAND_D : WALL_D;
        if (m + L > zB - 1) break;
        if (m < LINE_GAP_M && m + L > -LINE_GAP_M) { m = LINE_GAP_M; continue; } // gantry gap
        let inner = 0;
        for (let s2 = m; s2 <= m + L; s2 += 0.5) inner = Math.max(inner, hw[idx(s2)]! + CLEAR + 0.3); // + footprint slack (wall foot r 0.55 > D/2)
        const nearGantry = m < GANTRY_ZONE_M && m + L > -GANTRY_ZONE_M;
        if (nearGantry) inner = Math.max(inner, GANTRY_LAT_MIN);
        const mc = m + L / 2;
        const fr = frameAt(mc);
        const lat = inner + D / 2;
        const x = fr.x + fr.right.x * side * lat;
        const z = fr.z + fr.right.z * side * lat;
        const f = fr.right.clone().multiplyScalar(-side); // face the road
        if (tryPlace(kn, x, z, f, 1, 0, true)) {
          startPlaced.push({ kind: kn, m0: m, m1: m + L, side, inner, gantryClear: nearGantry ? inner - GANTRY_LEG_OUTER : null });
          k++;
          m += L + GAP;
        } else m += 1;
      }
    }
  }

  // 1) Bends: outside run + markers, inside apex props.
  for (const r of bendLen) {
    const outside = r.dir > 0 ? 1 : -1; // left turn → outside is driver's right
    const m0 = (r.a - 5) * step;
    const m1 = (r.b + 5) * step;
    run(plan.run, m0, m1, outside, 0.8);
    if (plan.marker) {
      const mk = plan.marker;
      for (let m = m0 + 3; m <= m1 - 2; m += mk.every) {
        if (mk.directional) {
          // board faces traffic; arrows point into the turn
          const fr = frameAt(m);
          const mbs = bigScale(mk.kind) ?? 1;
          // T4: markers stand just behind the bend's low run (which now sits at the clearance line)
          const mo = (bigScale(mk.kind) ? bigOff(m, mk.kind, mk.offset, mbs) : edgeOff(m, mk.offset)) + MARKER_BEHIND_RUN_M;
          const x = fr.x + fr.right.x * outside * mo;
          const z = fr.z + fr.right.z * outside * mo;
          const n = fr.t.clone().multiplyScalar(-Math.cos(0.35)).addScaledVector(fr.right, -outside * Math.sin(0.35)).normalize();
          // right turn (dir<0) → right arrows → front face to traffic; left turn → back face.
          tryPlace(mk.kind, x, z, r.dir < 0 ? n : n.negate(), mbs);
        } else {
          spot(mk.kind, m, outside, mk.offset, "road");
        }
      }
    }
    const apexM = r.apex * step;
    plan.apex.forEach((kn, j) => {
      const m = apexM + (j - (plan.apex.length - 1) / 2) * 7;
      spot(kn, m, -outside, 1.35, "road", 0, 1);
    });
  }

  // 2) Straights: shoulder gantries (alternate sides) + short runs.
  {
    let side = 1;
    for (let m = plan.arch.every * 0.45; m < len; m += plan.arch.every) {
      for (let tryM = 0; tryM < 30; tryM += 3) {
        const mm = m + tryM;
        if (inBend[idx(mm)]) continue;
        if (spot(plan.arch.kind, mm, side, plan.arch.offset, "traffic")) break;
      }
      side = -side;
    }
    side = -1;
    for (let m = plan.straightRun.every * 0.3; m < len; m += plan.straightRun.every) {
      if (!inBend[idx(m)]) run(plan.run, m, m + plan.straightRun.segs * 2.02, side, 0.8);
      side = -side;
    }
  }

  // 3) Scatter rows, both sides, staggered.
  plan.scatter.forEach((row, ri) => {
    let n = 0;
    for (const side of [1, -1]) {
      const startM = row.every * (side > 0 ? 0.25 + ri * 0.13 : 0.75 + ri * 0.13);
      for (let m = startM; m < len; m += row.every * (0.85 + R() * 0.3)) {
        const kn = row.kinds[n++ % row.kinds.length]!;
        const off = row.off[0] + R() * (row.off[1] - row.off[0]);
        const sc = 0.92 + R() * 0.16;
        spot(kn, m, side, off, row.face, row.tilt ?? 0, sc);
      }
    }
  });

  // --- meshes ---
  const group = new THREE.Group();
  group.name = "spikeDecor3d";
  const mat = new THREE.MeshStandardMaterial({
    map: atlas.map,
    emissiveMap: atlas.emissiveMap,
    emissive: 0xffffff,
    emissiveIntensity: theme === "belt" ? 1.25 : 1,
    roughnessMap: atlas.ormMap,
    metalnessMap: atlas.ormMap,
    roughness: 1,
    metalness: 1,
    vertexColors: true,
  });
  installVariantShader(mat);
  const meshes: THREE.InstancedMesh[] = [];
  const byKind: Record<string, number> = {};
  let instances = 0;
  // hosted variants join their host's list (one InstancedMesh per host kind)
  const lists = new Map<string, { m: THREE.Matrix4; v: number }[]>();
  for (const [kn, list] of mats) {
    const kind = kinds[kn]!;
    const hk = kind.host ?? kn;
    let l = lists.get(hk);
    if (!l) lists.set(hk, (l = []));
    for (const m of list) l.push({ m, v: kind.variant ?? 0 });
    byKind[kind.name] = list.length;
    instances += list.length;
  }
  for (const [kn, list] of lists) {
    const kind = kinds[kn]!;
    const mesh = new THREE.InstancedMesh(kind.geo, mat, list.length);
    const va = new Float32Array(list.length);
    list.forEach((e, i) => {
      mesh.setMatrixAt(i, e.m);
      va[i] = e.v;
    });
    kind.geo.setAttribute("aVariant", new THREE.InstancedBufferAttribute(va, 1));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.name = kind.name;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    group.add(mesh);
    meshes.push(mesh);
  }
  // QA: coarse centreline (every ~4 m) so capture tools can frame cameras without the road mesh.
  group.userData.path = Array.from({ length: Math.floor(N / 4) }, (_, j) => [px[j * 4]!, py[j * 4]!, pz[j * 4]!]);
  // QA: prop heights (m, part 0 only, × big scale) — Addendum G "props > ~2.6 m".
  const kindHeightsM: Record<string, number> = {};
  for (const [kn, kind] of Object.entries(kinds)) {
    if (kind.host || !mats.has(kn)) continue;
    const pp = kind.geo.getAttribute("position") as THREE.BufferAttribute;
    const pa = kind.geo.getAttribute("aPart") as THREE.BufferAttribute;
    let top = 0;
    for (let i = 0; i < pp.count; i++) if (pa.getX(i) < 0.5) top = Math.max(top, pp.getY(i));
    kindHeightsM[kind.name] = +(top * (plan.big?.[kn] ?? 1)).toFixed(2);
  }
  group.userData.decorStats = { drawCalls: meshes.length, instances, byKind, kindHeightsM, bigScale: plan.big ?? {}, variableWidth: roadW.variable, baseHalfWidth: roadW.base, rejects,
    startZone: startZone ?? { fallbackM: [-START_BEFORE_M, START_AFTER_M] }, bends: bendLen.length,
    startDress: {
      host: kinds[START_HOST]!.name,
      stands: startPlaced.filter((p) => p.kind === "startStand").length,
      walls: startPlaced.filter((p) => p.kind === "startWall").length,
      minInnerOverHw: +(CLEAR + 0.3).toFixed(2),
      landmark: landmarkStat,
      wallM: DECOR_WALL_M,
      clearM: +CLEAR.toFixed(2),
      kickers: { count: kickers.length, warnStrips: kickStrips, maxPropHInside: KICK_MAX_PROP_H },
      minGantryClear: startPlaced.reduce((a, p) => (p.gantryClear === null ? a : Math.min(a, p.gantryClear)), Infinity),
      props: startPlaced.map((p) => ({ ...p, m0: +p.m0.toFixed(1), m1: +p.m1.toFixed(1), inner: +p.inner.toFixed(2), gantryClear: p.gantryClear === null ? null : +p.gantryClear.toFixed(2) })),
    } };

  let boardDead = false;
  const board = loadRacerBoard(group, curve, theme, () => boardDead, onNeed);

  return {
    group,
    stats: { drawCalls: meshes.length, instances, byKind },
    tick: (cam) => board.tick(cam),
    ready: board.ready,
    dispose: () => {
      boardDead = true;
      board.dispose();
      for (const mesh of meshes) mesh.dispose();
      for (const kn of Object.keys(kinds)) if (!kinds[kn]!.host) kinds[kn]!.geo.dispose();
      mat.dispose();
      atlas.map.dispose();
      atlas.emissiveMap.dispose();
      atlas.ormMap.dispose();
    },
  };
}

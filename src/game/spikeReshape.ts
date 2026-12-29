/**
 * Reworks the pack tracks before the race builds them.
 *
 * The packs are 10 m points joined by straight lines, mostly flat, and 24 m wide, so every lap could
 * be driven flat out. This rounds the road off, adds rolling ground, steeper banking, S-bends in the
 * long straights, a tighter road and boost pads on corner exits. Everything pinned to the lap (jumps,
 * checkpoints, hazards, traffic, branches) is moved with it.
 */
type V3 = [number, number, number];
type Any = Record<string, unknown>;
type Pack = {
  points: V3[];
  widths: number[];
  banks: number[];
  meta: Any & { lapM: number; gaps?: Any[] | null; kickers?: Any[]; startZone?: Any };
  branches?: (Any & { points: number[][]; fromT: number; toT: number })[];
  boostPads?: Any[];
  overpass?: Any;
};

type Shape = {
  /** Height of the rolling ground, metres, and the length of one roll. */
  swell: number;
  roll?: number;
  /** Radius of the added S-bends. 0 = leave the straights alone. */
  bends: number;
  width: number;
  bank: number;
  pads: number;
};

const SHAPES: Record<string, Shape> = {
  // The station's decks and walls are modelled in place, so its road keeps its line.
  station: { swell: 0, bends: 0, width: 1, bank: 1.15, pads: 5 },
  io: { swell: 5, bends: 74, width: 0.84, bank: 1.25, pads: 4 },
  europa: { swell: 8, bends: 80, width: 0.86, bank: 1.3, pads: 4 },
  tranquility: { swell: 8, bends: 74, width: 0.84, bank: 1.35, pads: 0 },
  valles: { swell: 10, bends: 70, width: 0.82, bank: 2, pads: 5 },
  saturn: { swell: 11, bends: 70, width: 0.8, bank: 1.4, pads: 5 },
  hyperlane: { swell: 9, roll: 520, bends: 86, width: 0.86, bank: 1.8, pads: 5 },
  horizon: { swell: 9, bends: 70, width: 0.82, bank: 1.3, pads: 4 },
  starbridge: { swell: 13, roll: 460, bends: 72, width: 0.8, bank: 1.9, pads: 5 },
  ceres: { swell: 10, bends: 68, width: 0.82, bank: 1.5, pads: 5 },
  comet: { swell: 11, bends: 58, width: 0.8, bank: 2.2, pads: 5 },
  vesta: { swell: 9, bends: 70, width: 0.82, bank: 1.3, pads: 5 },
};

const T_KEYS = new Set(["t", "t0", "t1", "tRamp0", "tLip", "tGap0", "tGap1", "tLand", "tLandEnd", "tEaseEnd", "tDropEnd", "respawnT", "fromT", "toT", "upperT", "lowerT"]);
const T_LISTS = new Set(["checkpoints", "excludeT", "upperRangeT", "lowerRangeT"]);

const smooth = (x: number, a: number, b: number) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/** Height added at each world position, per track. Statues and signs use it too. */
const lifts = new Map<string, (x: number, z: number) => number>();
export const trackLift = (theme: string, x: number, z: number) => lifts.get(theme)?.(x, z) ?? 0;

const cache = new Map<string, unknown>();

export function reshapePack<T>(id: string, source: T): T {
  const hit = cache.get(id);
  if (hit) return hit as T;
  const shape = SHAPES[id];
  if (!shape) return source;
  const pack = structuredClone(source) as unknown as Pack;
  const P = pack.points;
  const n = P.length;
  const oldS = [0];
  for (let i = 0; i < n; i++) {
    const a = P[i]!;
    const b = P[(i + 1) % n]!;
    oldS.push(oldS[i]! + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  const oldLen = oldS[n]!;
  const gaps = [...(pack.meta.gaps ?? []), ...(pack.meta.kickers ?? [])].filter((g): g is Any => !!g);
  const jumpSpans = gaps.map((g) => [Number(g.tRamp0) * oldLen, Number(g.tLandEnd ?? g.tEaseEnd ?? g.tDropEnd ?? g.tLip) * oldLen] as const);
  const inJump = (s: number, pad: number) => jumpSpans.some(([a, b]) => s > a - pad && s < b + pad);

  /* 1. Round off the polyline. Ramps and landings keep their exact edges. */
  const at = (i: number) => P[((i % n) + n) % n]!;
  type Node = { p: V3; old: number; w: number; b: number };
  const road: Node[] = [];
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const seg = oldS[i + 1]! - oldS[i]!;
    const cuts = Math.max(1, Math.ceil(seg / 2.6));
    const sharp = inJump(oldS[i]! + seg / 2, 6);
    for (let k = 0; k < cuts; k++) {
      const u = k / cuts;
      const spline = (q: 0 | 1 | 2) => {
        // Centripetal enough for near-even spacing, with tangents scaled to each segment.
        const m1 = ((c[q] - a[q]) / Math.max(0.01, seg + (oldS[i]! - (oldS[i - 1] ?? oldS[n - 1]! - oldLen)))) * seg;
        const next = oldS[((i + 1) % n) + 1]! - oldS[(i + 1) % n]!;
        const m2 = ((d[q] - b[q]) / Math.max(0.01, seg + next)) * seg;
        const u2 = u * u;
        const u3 = u2 * u;
        return (2 * u3 - 3 * u2 + 1) * b[q] + (u3 - 2 * u2 + u) * m1 + (3 * u2 - 2 * u3) * c[q] + (u3 - u2) * m2;
      };
      const y = sharp ? b[1] + (c[1] - b[1]) * u : spline(1);
      const lerp = (l: number[]) => l[i]! + (l[(i + 1) % n]! - l[i]!) * u;
      road.push({ p: [sharp ? b[0] + (c[0] - b[0]) * u : spline(0), y, sharp ? b[2] + (c[2] - b[2]) * u : spline(2)], old: oldS[i]! + seg * u, w: lerp(pack.widths), b: lerp(pack.banks) });
    }
  }
  const N = road.length;
  const node = (i: number) => road[((i % N) + N) % N]!;

  /* 2. S-bends where the road has nothing to say. */
  const forks = (pack.branches ?? []).map((b) => [b.fromT * oldLen, b.toT * oldLen] as const);
  const turnAt = (i: number) => {
    const a = node(i - 5).p;
    const b = node(i).p;
    const c = node(i + 5).p;
    const x1 = b[0] - a[0];
    const z1 = b[2] - a[2];
    const x2 = c[0] - b[0];
    const z2 = c[2] - b[2];
    return Math.atan2(x1 * z2 - z1 * x2, x1 * x2 + z1 * z2) / Math.max(1, (Math.hypot(x1, z1) + Math.hypot(x2, z2)) / 2);
  };
  if (shape.bends > 0) {
    /** Room to the nearest other stretch of road. */
    const room = (i: number) => {
      const a = node(i);
      let best = 1e9;
      for (let j = 0; j < N; j += 3) {
        const apart = Math.abs(node(j).old - a.old);
        if (Math.min(apart, oldLen - apart) < 130) continue;
        best = Math.min(best, Math.hypot(node(j).p[0] - a.p[0], node(j).p[2] - a.p[2]));
      }
      for (const br of pack.branches ?? []) for (const q of br.points) best = Math.min(best, Math.hypot(q[0]! - a.p[0], q[2]! - a.p[2]));
      return best;
    };
    const free = road.map((r, i) => r.old > 170 && r.old < oldLen - 120 && Math.abs(turnAt(i)) < 1 / 170 && !inJump(r.old, 34) && !forks.some(([a, b]) => r.old > a - 60 && r.old < b + 60));
    const moved = road.map((r) => [...r.p] as V3);
    for (let i = 0; i < N; ) {
      if (!free[i]) {
        i++;
        continue;
      }
      let j = i;
      while (j < N && free[j]) j++;
      const len = node(j - 1).old - node(i).old;
      if (len > 130) {
        const waves = Math.max(1, Math.round(len / 190));
        const L = len / waves;
        const size = Math.min(17, (L * L) / (4 * Math.PI * Math.PI * shape.bends));
        // Straighten out where another stretch of road is close or crosses.
        const near: number[] = [];
        for (let k = i; k < j; k++) near.push(smooth(room(k), 44, 84));
        const fit = near.map((_, k) => {
          let a = 0;
          let c = 0;
          for (let q = Math.max(0, k - 14); q <= Math.min(near.length - 1, k + 14); q++) {
            a += near[q]!;
            c++;
          }
          return Math.min(near[k]!, a / c);
        });
        for (let k = i; k < j; k++) {
          const u = (node(k).old - node(i).old) / len;
          const s = u * len;
          const ends = smooth(s, 0, Math.min(80, len * 0.3)) * smooth(len - s, 0, Math.min(80, len * 0.3));
          const a = node(k - 2).p;
          const b = node(k + 2).p;
          const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
          const off = Math.sin(u * waves * Math.PI * 2) * size * ends * fit[k - i]!;
          moved[k] = [road[k]!.p[0] - ((b[2] - a[2]) / l) * off, road[k]!.p[1], road[k]!.p[2] + ((b[0] - a[0]) / l) * off];
        }
      }
      i = j;
    }
    moved.forEach((p, i) => (road[i]!.p = p));
  }

  /* 3. Rolling ground. A field over the map, so stacked decks and branches rise together. */
  if (shape.swell > 0) {
    const k = (Math.PI * 2) / (shape.roll ?? 400);
    const seed = [...id].reduce((a, c) => a + c.charCodeAt(0), 0);
    const o = road[0]!.p;
    const raw = (x: number, z: number) => shape.swell * (0.62 * Math.sin(x * k + seed) + 0.5 * Math.sin(z * k * 0.92 + seed * 1.7) + 0.32 * Math.sin((x + z) * k * 0.63 + seed * 0.6));
    const base = raw(o[0], o[2]);
    // Level under the grid and through every jump, so take-off and landing stay as designed.
    const flats = jumpSpans.map(([a, b]) => {
      const mid = road.reduce((best, r) => (Math.abs(r.old - (a + b) / 2) < Math.abs(best.old - (a + b) / 2) ? r : best), road[0]!).p;
      return { x: mid[0], z: mid[2], r: (b - a) / 2 + 12 };
    });
    const lift = (x: number, z: number) => {
      let h = (raw(x, z) - base) * smooth(Math.hypot(x - o[0], z - o[2]), 95, 290);
      for (const f of flats) {
        const level = (raw(f.x, f.z) - base) * smooth(Math.hypot(f.x - o[0], f.z - o[2]), 95, 290);
        h += (level - h) * (1 - smooth(Math.hypot(x - f.x, z - f.z), f.r, f.r + 130));
      }
      return h;
    };
    lifts.set(id, lift);
    for (const r of road) r.p[1] += lift(r.p[0], r.p[2]);
    for (const b of pack.branches ?? []) for (const q of b.points) q[1]! += lift(q[0]!, q[2]!);
    const over = gaps.map((g) => road.reduce((best, r) => (Math.abs(r.old - Number(g.tLip) * oldLen) < Math.abs(best.old - Number(g.tLip) * oldLen) ? r : best), road[0]!).p);
    gaps.forEach((g, i) => {
      const up = lift(over[i]![0], over[i]![2]);
      for (const key of ["lipY", "landY", "farEdgeY"]) if (typeof g[key] === "number") g[key] = (g[key] as number) + up;
    });
  }

  /* 4. New lap lengths, and the map from old positions to new ones. */
  const newS = [0];
  for (let i = 0; i < N; i++) {
    const a = node(i).p;
    const b = node(i + 1).p;
    newS.push(newS[i]! + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  const len = newS[N]!;
  const mapT = (t: number) => {
    const whole = Math.floor(t);
    const s = (t - whole) * oldLen;
    let lo = 0;
    let hi = N;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (road[m]!.old <= s) lo = m;
      else hi = m;
    }
    const end = hi < N ? road[hi]!.old : oldLen;
    const u = (s - road[lo]!.old) / Math.max(1e-6, end - road[lo]!.old);
    return whole + (newS[lo]! + (newS[lo + 1]! - newS[lo]!) * u) / len;
  };
  const walk = (o: unknown) => {
    if (Array.isArray(o)) {
      for (const v of o) if (v && typeof v === "object") walk(v);
      return;
    }
    for (const [key, v] of Object.entries(o as Any)) {
      if (T_KEYS.has(key) && typeof v === "number") (o as Any)[key] = mapT(v);
      else if (T_LISTS.has(key) && Array.isArray(v)) (o as Any)[key] = v.map((x) => (typeof x === "number" ? mapT(x) : x));
      else if (v && typeof v === "object" && key !== "points" && key !== "ballistics") walk(v);
    }
  };
  walk(pack);

  /* 5. Width and banking. New bends get a bank that suits them. */
  const forkAt = (s: number) => {
    let w = 0;
    for (const [a, b] of forks) w = Math.max(w, smooth(s, a - 70, a - 25) * (1 - smooth(s, b + 25, b + 70)));
    return w;
  };
  const lean = road.map((r, i) => {
    if (id === "station" || inJump(r.old, 25)) return r.b * (id === "station" ? shape.bank : 1);
    // Right turns are positive here, and a positive bank lifts the right edge, so lean the other way.
    const want = Math.max(-15, Math.min(15, -turnAt(i) * 57.3 * 13));
    const old = Math.max(-17, Math.min(17, r.b * shape.bank));
    return Math.abs(old) > Math.abs(want) ? old : want;
  });
  const soft = lean.map((_, i) => {
    let a = 0;
    for (let k = -7; k <= 7; k++) a += lean[(i + k + N) % N]!;
    return a / 15;
  });
  pack.points = road.map((r) => r.p);
  pack.banks = soft;
  pack.widths = road.map((r) => {
    const start = Math.max(smooth(oldLen - r.old, 90, 40), 1 - smooth(r.old, 60, 150));
    const keep = Math.max(forkAt(r.old), start);
    return r.w * (shape.width + (1 - shape.width) * keep);
  });
  pack.meta.lapM = len;
  delete pack.meta.pointT;

  /* 6. Boost pads where a good exit deserves one. */
  if (shape.pads > 0) {
    const spots: { s: number; score: number; side: number }[] = [];
    for (let i = 0; i < N; i++) {
      const now = Math.abs(turnAt(i));
      const next = Math.abs(turnAt(i + 9));
      if (now > 1 / 120 && next < 1 / 200) {
        const s = newS[i]! + 34;
        if (s < 200 || s > len - 160 || inJump(node(i).old, 90) || forkAt(node(i).old) > 0) continue;
        spots.push({ s, score: now, side: Math.sign(turnAt(i)) });
      }
    }
    spots.sort((a, b) => b.score - a.score);
    const chosen: typeof spots = [];
    for (const p of spots) if (chosen.length < shape.pads && chosen.every((c) => Math.abs(c.s - p.s) > 170)) chosen.push(p);
    pack.boostPads = chosen.map((p, i) => ({ id: `${id}-exit${i}`, kind: "exit", t: p.s / len, t1: (p.s + 7) / len, lat: -p.side * 3.2, lenM: 7, widthM: 5.4 }));
  }
  cache.set(id, pack);
  return pack as unknown as T;
}

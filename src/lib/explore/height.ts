/**
 * Ground height anywhere on a world. Runs in the terrain worker and on the main thread, so what you see is what you drive on.
 * Measured heights where we have them, then finer and finer made-up ground below their resolution.
 */
export type Grid = { data: Uint16Array; w: number; h: number; min: number; q: number; lon: number; lat: number; /** degrees per cell */ d: number; wrap: boolean; ppd: number };
export type Ground = {
  R: number;
  /** Typical steepness of made-up ground, craters per cell size, and how dune-like it is. */
  rough: number; craters: number; dunes: number;
  /** Cloud tops instead of ground. */ clouds: boolean;
  seed: number;
  grids: Grid[];
};
const RAD = Math.PI / 180;
/** Add measurements. The whole-world map always comes first, and a sharper one takes the place of the first look. */
export function lay(G: Ground, g: Grid) { if (!g.wrap) G.grids.push(g); else if (G.grids[0]?.wrap) G.grids[0] = g; else G.grids.unshift(g); }

/** 16-bit steps, stored as the miss from left + up - upleft. */
export function unpack(px: Uint8ClampedArray, w: number, h: number): Uint16Array {
  const o = new Uint16Array(w * h);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      const z = (px[i * 4]! << 8) | px[i * 4 + 1]!, r = z & 1 ? -((z + 1) >> 1) : z >> 1;
      const l = x ? o[i - 1]! : 0, u = y ? o[i - w]! : 0, d = x && y ? o[i - w - 1]! : 0;
      o[i] = l + u - d + r;
    }
  return o;
}
const cub = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
function read(g: Grid, lon: number, lat: number): number {
  let x = (lon - g.lon) / g.d - 0.5, y = (g.lat - lat) / g.d - 0.5;
  const { w, h, data } = g;
  if (g.wrap) x = ((x % w) + w) % w;
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const X = (i: number) => (g.wrap ? (i + w) % w : i < 0 ? 0 : i >= w ? w - 1 : i), Y = (i: number) => (i < 0 ? 0 : i >= h ? h - 1 : i);
  const x0 = X(xi - 1), x1 = X(xi), x2 = X(xi + 1), x3 = X(xi + 2);
  const row = (j: number) => { const r = Y(j) * w; return cub(data[r + x0]!, data[r + x1]!, data[r + x2]!, data[r + x3]!, fx); };
  return g.min + g.q * cub(row(yi - 1), row(yi), row(yi + 1), row(yi + 2), fy);
}
/** Measured height, and how far apart the measurements are (metres). */
const out = { h: 0, res: 0 };
export function measured(G: Ground, lon: number, lat: number) {
  const base = G.grids[0];
  if (!base) { out.h = 0; out.res = G.R * 0.12; return out; }
  out.h = read(base, lon, lat);
  out.res = base.d * RAD * G.R;
  for (let i = 1; i < G.grids.length; i++) {
    const g = G.grids[i]!, x = (lon - g.lon) / (g.w * g.d), y = (g.lat - lat) / (g.h * g.d);
    if (x <= 0 || x >= 1 || y <= 0 || y >= 1) continue;
    // Melt the close-up into the wider map near its edge.
    const e = Math.min(1, Math.min(x, 1 - x, y, 1 - y) / 0.06), k = e * e * (3 - 2 * e);
    out.h += (read(g, lon, lat) - out.h) * k;
    out.res += (g.d * RAD * G.R - out.res) * k;
  }
  return out;
}
const hash = (x: number, y: number, z: number, s: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 ^ 0x5bd1e995) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
/** Neighbouring points nearly always share a cell, so the last cell at each size is kept: its corners, and the craters in it. */
type Cell = { x: number; y: number; z: number; s: number; v: Float64Array };
const cells = (n: number, size: number): Cell[] => Array.from({ length: n }, () => ({ x: NaN, y: 0, z: 0, s: 0, v: new Float64Array(size) }));
const corners = cells(64, 8), pits = cells(64, 41);
export function noise(x: number, y: number, z: number, s: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), m = corners[s & 63]!, q = m.v;
  if (m.x !== xi || m.y !== yi || m.z !== zi || m.s !== s) { m.x = xi; m.y = yi; m.z = zi; m.s = s; for (let i = 0; i < 8; i++) q[i] = hash(xi + (i & 1), yi + ((i >> 1) & 1), zi + (i >> 2), s); }
  let u = x - xi, v = y - yi, w = z - zi;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const a = q[0]! + (q[1]! - q[0]!) * u, b = q[2]! + (q[3]! - q[2]!) * u, c = q[4]! + (q[5]! - q[4]!) * u, d = q[6]! + (q[7]! - q[6]!) * u, e = a + (b - a) * v;
  return (e + (c + (d - c) * v - e) * w) * 2 - 1;
}
/** One size of crater, scattered on a grid of cells of size L. Returns height in units of the crater's own radius times depth. */
function crater(px: number, py: number, pz: number, L: number, s: number, chance: number) {
  const x = px / L, y = py / L, z = pz / L, xi = Math.floor(x - 0.5), yi = Math.floor(y - 0.5), zi = Math.floor(z - 0.5), m = pits[(s / 31) & 63]!, q = m.v;
  if (m.x !== xi || m.y !== yi || m.z !== zi || m.s !== s) {
    m.x = xi; m.y = yi; m.z = zi; m.s = s; let n = 0;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) {
      const a = xi + i, b = yi + j, c = zi + k, h = hash(a, b, c, s);
      if (h > chance) continue;
      const t = h / chance, o = 1 + n++ * 5;
      q[o] = a + 0.5 + (hash(a, b, c, s + 1) - 0.5) * 0.3; q[o + 1] = b + 0.5 + (hash(a, b, c, s + 2) - 0.5) * 0.3; q[o + 2] = c + 0.5 + (hash(a, b, c, s + 3) - 0.5) * 0.3;
      q[o + 3] = 0.16 + 0.2 * t * t; q[o + 4] = 0.35 + 0.65 * hash(a, b, c, s + 4);
    }
    q[0] = n;
  }
  let sum = 0;
  for (let i = 0, o = 1; i < q[0]!; i++, o += 5) {
    const dx = x - q[o]!, dy = y - q[o + 1]!, dz = z - q[o + 2]!, r = q[o + 3]!, e = dx * dx + dy * dy + dz * dz;
    if (e > 3.61 * r * r) continue;
    const d = Math.sqrt(e) / r;
    // Bowl, raised rim, then a skirt that fades to nothing.
    sum += (d < 1 ? (d * d - 1) * 0.34 + 0.07 * d * d : 0.07 * Math.max(0, 1 - (d - 1) / 0.9) ** 2) * r * L * q[o + 4]!;
  }
  return sum;
}
/** Colour variation picked up along the way, -1..1. */
export const tint = { v: 0 };
/** Full height in metres. `step` is how far apart the samples are: nothing finer than that is worked out. */
export function heightAt(G: Ground, lon: number, lat: number, step: number): number {
  const m = measured(G, lon, lat), la = lat * RAD, lo = lon * RAD, c = Math.cos(la), R = G.R;
  const x = R * c * Math.sin(lo), y = R * Math.sin(la), z = R * c * Math.cos(lo);
  let h = m.h, t = 0, tw = 0;
  if (G.clouds) {
    // Billowing cloud decks: stretched east to west by the wind.
    let a = R * 0.0042, L = R * 0.16, s = G.seed;
    const wx = noise(x / (R * 0.09), y / (R * 0.03), z / (R * 0.09), s + 90) * R * 0.02;
    while (L > step * 2 && L > 60) {
      const st = L > R * 0.006 ? 2.6 : 1.3, n = noise((x + wx) / L, (y * st + wx) / L, (z - wx) / L, s++);
      const p = (1 - Math.abs(n)) ** 2 - 0.45;
      h += p * a;
      if (L > step * 6) { t += n * 0.5; tw += 0.5; }
      a *= 0.56; L *= 0.47;
    }
    tint.v = tw ? t / tw : 0;
    return h;
  }
  const k = calmAt(G, x, y, z);
  acc.h = h; acc.t = 0; acc.tw = 0;
  ladder(G, x, y, z, m.res, step, k, 0, 0, 0);
  h = acc.h + dunes(G, x, y, z, step); t = acc.t; tw = acc.tw;
  tint.v = tw ? t / tw : 0;
  return h;
}

const calmAt = (G: Ground, x: number, y: number, z: number) => 0.55 + 0.45 * noise(x / (G.R * 0.05), y / (G.R * 0.05), z / (G.R * 0.05), G.seed + 7);
const acc = { h: 0, t: 0, tw: 0 };
/**
 * One fixed ladder of sizes for the whole world. Each fades in only where the measurements are too coarse to show it.
 * `part` 0 adds every rung, 1 only the wide ones, 2 only the rest: noise is wide from `bigN` metres and craters from `bigC`.
 */
function ladder(G: Ground, x: number, y: number, z: number, res: number, step: number, calm: number, part: 0 | 1 | 2, bigN: number, bigC: number) {
  let L = G.R * 0.21, s = G.seed;
  for (; L > step * 2 && L > 0.35; L *= 0.46, s++) {
    let on = (res * 2.1 - L) / (res * 1.1);
    if (on <= 0) continue;
    if (on > 1) on = 1;
    if (!part || (part === 1) === L >= bigN) {
      const n = noise(x / L, y / L, z / L, s);
      // Steepness falls as things get bigger; small stuff can be nearly as steep as it is wide.
      acc.h += (s & 1 ? n : (1 - Math.abs(n)) * 1.3 - 0.65) * on * L * G.rough * (0.03 + 0.1 / (1 + L / 420)) * (L < 24 ? 0.34 + (0.66 * L) / 24 : 1) * calm;
      if (L < 4000) { acc.t += n * on; acc.tw += 1.4 * on; }
    }
    if (G.craters && L < res && L > 3 && (!part || (part === 1) === L >= bigC)) acc.h += on * crater(x, y, z, L * 1.9, s * 31, 0.42 * G.craters);
  }
}
function dunes(G: Ground, x: number, y: number, z: number, step: number) {
  // Ridges 74 m apart need several points each. Any coarser and they turn into a crawling pattern, so they fade out first.
  const fade = Math.min(1, (13 - step) / 7);
  if (!G.dunes || fade <= 0) return 0;
  // The pattern hangs on the world, not on how finely we look, so every level of detail agrees where a dune is.
  const s = G.seed + 60, w = noise(x / 900, y / 900, z / 900, s) * 3.2, patch = Math.max(0, noise(x / 2600, y / 2600, z / 2600, s + 1) + G.dunes - 0.45);
  if (patch <= 0) return 0;
  const ph = (x * 0.6 + z * 0.35 + y * 0.72) / 74 + w, f = ph - Math.floor(ph);
  return fade * Math.min(1, patch * 3) * 4.2 * (f < 0.72 ? f / 0.72 : (1 - f) / 0.28);
}
/**
 * Heights and colour variation for a whole square of ground, `T` steps a side with one spare all round.
 * Anything wider than the square is worked out on a coarse grid and curved in between, which saves most of the work.
 */
export function square(G: Ground, lon0: number, lat1: number, d: number, T: number, H: Float32Array, V: Float32Array) {
  const M = T + 3, R = G.R, step = (d / T) * RAD * R, C = 32, K = C + 5, size = d * RAD * R;
  if (G.clouds) { for (let j = 0, k = 0; j < M; j++) { const la = Math.max(-90, Math.min(90, lat1 - ((j - 1) / T) * d)); for (let i = 0; i < M; i++, k++) { H[k] = heightAt(G, lon0 + ((i - 1) / T) * d, la, step); V[k] = tint.v; } } return; }
  const bigN = size * 0.32, bigC = size * 2.5, fine = G.grids.reduce((a, g) => Math.min(a, g.d), 99) < d / 14, F = 5, A = new Float64Array(K * K * F);
  for (let j = 0, o = 0; j < K; j++) for (let i = 0; i < K; i++, o += F) {
    const lon = lon0 + ((i - 2) / C) * d, lat = lat1 - ((j - 2) / C) * d, la = lat * RAD, lo = lon * RAD, c = Math.cos(la), x = R * c * Math.sin(lo), y = R * Math.sin(la), z = R * c * Math.cos(lo), m = measured(G, lon, Math.max(-90, Math.min(90, lat))), k = calmAt(G, x, y, z);
    acc.h = fine ? 0 : m.h; acc.t = 0; acc.tw = 0; const res = m.res;
    ladder(G, x, y, z, res, step, k, 1, bigN, bigC);
    A[o] = acc.h; A[o + 1] = acc.t; A[o + 2] = acc.tw; A[o + 3] = res; A[o + 4] = k;
  }
  const row = new Float64Array(K * F), w = [0, 0, 0, 0], bend = (t: number) => { w[0] = 0.5 * t * (-1 + t * (2 - t)); w[1] = 1 + 0.5 * t * t * (3 * t - 5); w[2] = 0.5 * t * (1 + t * (4 - 3 * t)); w[3] = 0.5 * t * t * (t - 1); };
  const sinLo = new Float64Array(M), cosLo = new Float64Array(M);
  for (let i = 0; i < M; i++) { const lo = (lon0 + ((i - 1) / T) * d) * RAD; sinLo[i] = Math.sin(lo); cosLo[i] = Math.cos(lo); }
  for (let j = 0, k = 0; j < M; j++) {
    const lat = Math.max(-90, Math.min(90, lat1 - ((j - 1) / T) * d)), la = lat * RAD, c = R * Math.cos(la), y = R * Math.sin(la), v = ((lat1 - lat) / d) * C + 2, j0 = Math.floor(v + 1e-9);
    bend(Math.max(0, v - j0));
    for (let q = 0; q < K * F; q++) row[q] = A[(j0 - 1) * K * F + q]! * w[0]! + A[j0 * K * F + q]! * w[1]! + A[(j0 + 1) * K * F + q]! * w[2]! + A[(j0 + 2) * K * F + q]! * w[3]!;
    for (let i = 0; i < M; i++, k++) {
      const u = ((i - 1) / T) * C + 2, i0 = Math.floor(u), o = (i0 - 1) * F; bend(u - i0);
      const at = (q: number) => row[o + q]! * w[0]! + row[o + F + q]! * w[1]! + row[o + 2 * F + q]! * w[2]! + row[o + 3 * F + q]! * w[3]!;
      const x = c * sinLo[i]!, z = c * cosLo[i]!; let res = at(3);
      acc.h = at(0); acc.t = at(1); acc.tw = at(2); const calm = at(4);
      if (fine) { const m = measured(G, lon0 + ((i - 1) / T) * d, lat); acc.h += m.h; res = m.res; }
      ladder(G, x, y, z, res, step, calm, 2, bigN, bigC);
      H[k] = acc.h + dunes(G, x, y, z, step); V[k] = acc.tw > 0.01 ? acc.t / acc.tw : 0;
    }
  }
}

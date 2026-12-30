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
export function noise(x: number, y: number, z: number, s: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let u = x - xi, v = y - yi, w = z - zi;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const a = hash(xi, yi, zi, s), b = hash(xi + 1, yi, zi, s), c = hash(xi, yi + 1, zi, s), d = hash(xi + 1, yi + 1, zi, s);
  const e = hash(xi, yi, zi + 1, s), f = hash(xi + 1, yi, zi + 1, s), g = hash(xi, yi + 1, zi + 1, s), k = hash(xi + 1, yi + 1, zi + 1, s);
  const p = a + (b - a) * u, q = c + (d - c) * u, r = e + (f - e) * u, t = g + (k - g) * u, m = p + (q - p) * v, n = r + (t - r) * v;
  return (m + (n - m) * w) * 2 - 1;
}
/** One size of crater, scattered on a grid of cells of size L. Returns height in units of the crater's own radius times depth. */
function crater(px: number, py: number, pz: number, L: number, s: number, chance: number) {
  const x = px / L, y = py / L, z = pz / L, xi = Math.floor(x - 0.5), yi = Math.floor(y - 0.5), zi = Math.floor(z - 0.5);
  let sum = 0;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) {
    const a = xi + i, b = yi + j, c = zi + k, h = hash(a, b, c, s);
    if (h > chance) continue;
    const t = h / chance, r = 0.16 + 0.2 * t * t;
    const dx = x - (a + 0.5 + (hash(a, b, c, s + 1) - 0.5) * 0.3), dy = y - (b + 0.5 + (hash(a, b, c, s + 2) - 0.5) * 0.3), dz = z - (c + 0.5 + (hash(a, b, c, s + 3) - 0.5) * 0.3);
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) / r;
    if (d > 1.9) continue;
    const worn = 0.35 + 0.65 * hash(a, b, c, s + 4);
    // Bowl, raised rim, then a skirt that fades to nothing.
    const bowl = d < 1 ? (d * d - 1) * 0.34 + 0.07 * d * d : 0.07 * Math.max(0, 1 - (d - 1) / 0.9) ** 2;
    sum += bowl * r * L * worn;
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
  const wide = noise(x / (R * 0.05), y / (R * 0.05), z / (R * 0.05), G.seed + 7), calm = 0.55 + 0.45 * wide;
  // One fixed ladder of sizes for the whole world. Each fades in only where the measurements are too coarse to show it.
  let L = R * 0.21, s = G.seed;
  while (L > step * 2 && L > 0.35) {
    let on = (m.res * 2.1 - L) / (m.res * 1.1);
    if (on <= 0) { L *= 0.46; s++; continue; }
    if (on > 1) on = 1;
    const n = noise(x / L, y / L, z / L, s);
    // Steepness falls as things get bigger; small stuff can be nearly as steep as it is wide.
    const a = on * L * G.rough * (0.03 + 0.1 / (1 + L / 420)) * (L < 24 ? 0.34 + (0.66 * L) / 24 : 1) * calm;
    h += (s & 1 ? n : (1 - Math.abs(n)) * 1.3 - 0.65) * a;
    if (G.craters && L < m.res && L > 3) h += on * crater(x, y, z, L * 1.9, s * 31, 0.42 * G.craters);
    if (L < 4000) { t += n * on; tw += 1.4 * on; }
    L *= 0.46; s++;
  }
  if (G.dunes && step < 40) {
    const w = noise(x / 900, y / 900, z / 900, s + 40) * 3.2, patch = Math.max(0, noise(x / 2600, y / 2600, z / 2600, s + 41) + G.dunes - 0.45);
    if (patch > 0) { const ph = (x * 0.6 + z * 0.35 + y * 0.72) / 74 + w, f = ph - Math.floor(ph); h += Math.min(1, patch * 3) * 4.2 * (f < 0.72 ? f / 0.72 : (1 - f) / 0.28); }
  }
  tint.v = tw ? t / tw : 0;
  return h;
}

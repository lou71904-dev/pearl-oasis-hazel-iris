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
  /** What the land is made of, which decides its shapes: mesas, ice ridges, lava, hills. */ land: Land;
  /** Metres below which there is liquid instead of ground, and the latitude it starts at. */ sea?: readonly [level: number, fromLat: number];
  grids: Grid[];
  /** Ground levelled by people: where, how wide in metres, and how high above the sea it really is. */ flats?: { d: [number, number, number]; r: number; /** left out: whatever height the middle already is */ h?: number; seen?: string; /** how far the levelling takes to fade out */ out: number; /** a town stands here, so keep it smooth */ town?: boolean; /** the nearest shore: which way, which way along it, and how far */ shore?: { to: number[]; along: number[]; m: number; lift: number } }[];
};
export type Land = "desert" | "lunar" | "lava" | "cracked" | "icehills" | "dunes" | "earth";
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
/** 1 where there is liquid. */
export const wet = { v: 0 };
const P3 = { x: 0, y: 0, z: 0 };
/** Full height in metres. `step` is how far apart the samples are: nothing finer than that is worked out. */
export function heightAt(G: Ground, lon: number, lat: number, step: number): number {
  const la = lat * RAD, lo = lon * RAD, c = Math.cos(la);
  return heightDir(G, c * Math.sin(lo), Math.sin(la), c * Math.cos(lo), lon, lat, step);
}
/** The same, for a direction already worked out. */
export function heightDir(G: Ground, dx: number, dy: number, dz: number, lon: number, lat: number, step: number): number {
  if (G.flats) plots(G);
  const R = G.R, x = R * dx, y = R * dy, z = R * dz;
  if (G.land === "earth") {
    // The height map has one point every 14 km, which makes square bays. Wander a little when reading it and the coast comes out ragged, as coasts are.
    const a = noise(x / 21000, y / 21000, z / 21000, 901) * 0.075 + noise(x / 7000, y / 7000, z / 7000, 902) * 0.034 + (step < 1200 ? noise(x / 2300, y / 2300, z / 2300, 903) * 0.012 : 0), b = noise(x / 21000, y / 21000, z / 21000, 911) * 0.075 + noise(x / 7000, y / 7000, z / 7000, 912) * 0.034 + (step < 1200 ? noise(x / 2300, y / 2300, z / 2300, 913) * 0.012 : 0);
    lon += a / Math.max(0.1, Math.cos(lat * RAD)); lat += b;
  }
  const m = measured(G, lon, lat), res = m.res;
  let h = m.h;
  wet.v = 0;
  if (G.clouds) {
    // Billowing cloud decks: stretched east to west by the wind.
    let a = R * 0.0042, L = R * 0.16, s = G.seed, t = 0, tw = 0;
    const wx = noise(x / (R * 0.09), y / (R * 0.03), z / (R * 0.09), s + 90) * R * 0.02;
    while (L > step * 2 && L > 60) {
      const st = L > R * 0.006 ? 2.6 : 1.3, n = noise((x + wx) / L, (y * st + wx) / L, (z - wx) / L, s++), f = Math.min(1, L / (2 * step) - 1);
      h += ((1 - Math.abs(n)) ** 2 - 0.45) * a * f;
      if (L > step * 6) { t += n * 0.5; tw += 0.5; }
      a *= 0.56; L *= 0.47;
    }
    tint.v = tw ? t / tw : 0;
    return h;
  }
  const calm = 0.55 + 0.45 * noise(x / (R * 0.05), y / (R * 0.05), z / (R * 0.05), G.seed + 7);
  let t = 0, tw = 0, L = R * 0.21, s = G.seed;
  // One fixed ladder of sizes for the whole world. Each fades in only where the measurements are too coarse to show it, and fades out before the samples are too far apart to draw it.
  for (; L > step * 2 && L > 0.35; L *= 0.46, s++) {
    let on = (res * 2.1 - L) / (res * 1.1);
    if (on <= 0) continue;
    if (on > 1) on = 1;
    const f = on * Math.min(1, L / (2 * step) - 1), n = noise(x / L, y / L, z / L, s);
    // Steepness falls as things get bigger; small stuff can be nearly as steep as it is wide.
    h += (s & 1 ? n : (1 - Math.abs(n)) * 1.3 - 0.65) * f * L * G.rough * (0.03 + 0.1 / (1 + L / 420)) * (L < 24 ? 0.34 + (0.66 * L) / 24 : 1) * calm;
    if (L < 4000) { t += n * f; tw += 1.4 * f; }
    if (G.craters && L < res && L > 3) h += f * crater(x, y, z, L * 1.9, s * 31, 0.42 * G.craters);
  }
  P3.x = x; P3.y = y; P3.z = z;
  h += shape(G, step, res) + dunes(G, x, y, z, step);
  // On Earth, land near sea level is plains and marsh. Keep the made-up hills for places that are high enough to have them.
  if (G.land === "earth" && m.h > -60) h = m.h + (h - m.h) * (0.045 + 0.955 * sm(60, 1100, m.h));
  tint.v = tw ? t / tw : 0;
  if (G.sea && Math.abs(lat) > G.sea[1]) {
    // A beach, then a flat surface.
    const k = Math.min(1, (Math.abs(lat) - G.sea[1]) / 4), lev = G.sea[0] - (1 - k) * (G.sea[1] > 0 ? 4000 : 0);
    if (G.sea[1] > 0) h -= 3600 * k; // a wide basin round the poles
    if (h < lev) { wet.v = 1; h = lev; } else if (h < lev + 60) h = lev + (h - lev) ** 2 / 60 * 0.6 + (h - lev) * 0.4;
  }
  if (G.flats) for (const f of G.flats) {
    const e = (dx - f.d[0]) ** 2 + (dy - f.d[1]) ** 2 + (dz - f.d[2]) ** 2, far = f.out / R; if (e > far * far) continue;
    // Water near a launch site stays water.
    const k = 1 - sm(f.r, wet.v ? f.r * 1.5 : f.out, Math.sqrt(e) * R); if (k <= 0) continue;
    const want = f.h! + (step < 90 ? noise(x / 170, y / 170, z / 170, 977) * (f.town ? 0.10 : 0.55) + (step < 9 ? noise(x / 19, y / 19, z / 19, 978) * (f.town ? 0.035 : 0.09) : 0) : 0); h += (want - h) * k; if (k > 0.3) wet.v = 0;
  }
  // The world map is too coarse to know where the beach is beside a launch pad, so those shores are drawn from charts.
  if (G.flats) for (const f of G.flats) {
    if (!f.shore) continue;
    const c = f.shore, px = (dx - f.d[0]) * R, py = (dy - f.d[1]) * R, pz = (dz - f.d[2]) * R; if (px * px + py * py + pz * pz > 9e8) continue;
    const a = px * c.to[0]! + py * c.to[1]! + pz * c.to[2]!, l = px * c.along[0]! + py * c.along[1]! + pz * c.along[2]!;
    const s = a - c.m - 60 * noise(x / 1900, y / 1900, z / 1900, 981) * Math.min(1, c.m / 600) - (step < 60 ? 7 * noise(x / 130, y / 130, z / 130, 982) : 0) - 5000 * sm(6000, 15000, Math.abs(l));
    if (s > 0) { wet.v = 1; h = 0; } else if (s > -c.lift && h > 0) { const t = -s / c.lift; h *= t * (2 - t); }
  }
  return h;
}
/** The height of a building plot is its own middle, worked out again whenever better measurements arrive. */
function plots(G: Ground) {
  for (const f of G.flats!) if (f.h === undefined || f.seen !== undefined) {
    const key = G.grids.length + ":" + (G.grids[0]?.d ?? 0) + ":" + (G.grids[G.grids.length - 1]?.lon ?? 0); if (f.seen === key) continue;
    const all = G.flats; G.flats = undefined; f.h = heightAt(G, Math.atan2(f.d[0], f.d[2]) / RAD, Math.asin(f.d[1]) / RAD, 60); G.flats = all; f.seen = key;
  }
}
const sm = (a: number, b: number, v: number) => { const t = v <= a ? 0 : v >= b ? 1 : (v - a) / (b - a); return t * t * (3 - 2 * t); };
const n3 = (L: number, s: number) => noise(P3.x / L, P3.y / L, P3.z / L, s);
/** The shapes that make one kind of land look different from another. Sizes run from a house to a small mountain. */
function shape(G: Ground, step: number, res: number): number {
  const s = G.seed + 200, on = Math.min(1, Math.max(0, (res - 700) / 2500));
  if (step > 1500 || on <= 0) return 0;
  const far = on * Math.min(1, Math.max(0, (1500 - step) / 900)), land = G.land;
  let h = 0;
  if (land === "desert" || land === "earth" || land === "dunes") {
    // Mesas and stepped canyon walls: smooth hills cut into flat benches with cliffs between.
    const area = sm(-0.25, 0.45, n3(17000, s + 1));
    if (area > 0) {
      const v = (n3(3100, s + 2) + 0.42 * n3(1150, s + 3) + 0.14 * n3(390, s + 4)) * 2.6 + 0.35, tall = land === "dunes" ? 45 : land === "earth" ? 80 : 95, b = Math.floor(v), f = v - b;
      const wall = step < 60 ? sm(0.70, 0.93, f + 0.03 * n3(47, s + 5)) : sm(0.6, 1, f);
      h += area * tall * (Math.max(0, b) + (b >= 0 ? wall : 0) + Math.max(0, f) * 0.10);
    }
  } else if (land === "lava") {
    // Overlapping flows with blunt edges, and a few steep cones.
    for (let i = 0; i < 3; i++) { const L = [4200, 1300, 380][i]!; if (L < step * 4) break; h += sm(-0.05, 0.05 + step / L, n3(L, s + 10 + i) + 0.25 * n3(L * 0.23, s + 14 + i)) * [46, 17, 6][i]!; }
    const c = n3(9000, s + 18); if (c > 0.42) { const p = (c - 0.42) / 0.4; h += 900 * p * p - (p > 0.72 ? (p - 0.72) * 1500 : 0); }
  } else if (land === "cracked") {
    // Long double ridges with a groove down the middle, crossing each other, on broken rafts of ice.
    for (let i = 0; i < 4; i++) {
      const L = [14000, 6100, 2300, 700][i]!, w = [0.030, 0.034, 0.045, 0.06][i]!, a = [190, 120, 52, 15][i]!; if (L * w < step) break;
      const k = i & 1 ? 0.35 : 2.4, n = Math.abs(noise((P3.x + P3.y * 0.6) / L, (P3.y * k) / L, (P3.z - P3.x * 0.4) / L, s + 20 + i) + 0.12 * n3(L * 0.2, s + 25 + i)) / w;
      if (n < 3) h += a * (Math.exp(-((n - 1) ** 2) * 2.2) - 0.35 * Math.exp(-n * n * 6));
    }
    h += Math.floor((n3(900, s + 30) + 1) * 3.5) * 9 * sm(0.05, 0.3, n3(9000, s + 31));
  } else if (land === "icehills") {
    // Blocks of ice as big as mountains, rising straight out of smooth plains.
    const area = sm(0.02, 0.4, n3(26000, s + 40));
    if (area > 0) { const r = 1 - Math.abs(n3(5200, s + 41)), q = 1 - Math.abs(n3(1900, s + 42)); h += area * (900 * r * r * r + 340 * r * q * q + (step < 200 ? 90 * (1 - Math.abs(n3(520, s + 43))) ** 2 : 0) - 320); }
    if (step < 40) h += 5 * (1 - Math.abs(n3(130, s + 44))) ** 3;
  } else {
    // Old, battered hills.
    const r = 1 - Math.abs(n3(6800, s + 50)); h += sm(0, 0.5, n3(30000, s + 51)) * 520 * r * r;
    if (step < 260) h += 26 * n3(900, s + 52);
  }
  return h * far;
}
function dunes(G: Ground, x: number, y: number, z: number, step: number) {
  // Ridges 74 m apart need several points each. Any coarser and they turn into a crawling pattern, so they fade out first.
  const fade = Math.min(1, (13 - step) / 7);
  if (!G.dunes || fade <= 0) return 0;
  // The pattern hangs on the world, not on how finely we look, so every level of detail agrees where a dune is.
  const s = G.seed + 60, w = noise(x / 900, y / 900, z / 900, s) * 3.2 + noise(x / 210, y / 210, z / 210, s + 2) * 0.35, patch = Math.max(0, noise(x / 2600, y / 2600, z / 2600, s + 1) + G.dunes - 0.45);
  if (patch <= 0) return 0;
  const ph = (x * 0.6 + z * 0.35 + y * 0.72) / 74 + w, f = ph - Math.floor(ph);
  return fade * Math.min(1, patch * 3) * 6.5 * (f < 0.72 ? sm(0, 1, f / 0.72) : 1 - sm(0, 1, (f - 0.72) / 0.28));
}

/** Ground close enough to touch: pictures of grain, pebbles, cracks and rock face, worked out here rather than photographed. They repeat without a seam. */
import type { Soil } from "./looks";
export const BAKE = 512;
type F = Float32Array;
const S = BAKE;
const maker = (seed: number) => {
  let q = seed; const rnd = () => ((q = (q * 16807) % 2147483647) / 2147483647);
  /** Smooth lumps, n across. */
  const lumps = (out: F, n: number, a: number, fold = 0) => {
    const g = Float32Array.from({ length: n * n }, rnd), k = n / S;
    for (let y = 0; y < S; y++) { const v = y * k, j = Math.floor(v), t0 = v - j, t = t0 * t0 * (3 - 2 * t0), r0 = (j % n) * n, r1 = ((j + 1) % n) * n;
      for (let x = 0; x < S; x++) { const u = x * k, i = Math.floor(u), f0 = u - i, f = f0 * f0 * (3 - 2 * f0), i1 = (i + 1) % n, w = ((g[r0 + i]! * (1 - f) + g[r0 + i1]! * f) * (1 - t) + (g[r1 + i]! * (1 - f) + g[r1 + i1]! * f) * t) * 2 - 1; out[y * S + x]! += a * (fold ? (1 - Math.abs(w)) ** fold - 0.5 : w); } }
  };
  /** Distance to the nearest and second nearest of scattered points: plates, pebbles and cracks. */
  const plates = (n: number, use: (i: number, near: number, second: number, id: number) => void) => {
    const px = Float32Array.from({ length: n * n }, rnd), py = Float32Array.from({ length: n * n }, rnd), id = Float32Array.from({ length: n * n }, rnd), k = n / S;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x * k, v = y * k, i = Math.floor(u), j = Math.floor(v); let a = 9, b = 9, w = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const c = ((j + dj + n) % n) * n + ((i + di + n) % n), d = Math.hypot(i + di + px[c]! - u, j + dj + py[c]! - v); if (d < a) { b = a; a = d; w = id[c]!; } else if (d < b) b = d; }
      use(y * S + x, a, b, w);
    }
  };
  const bumps = (H: F, T: F, count: number, r0: number, r1: number, pow: number, shape: (d: number, r: number) => number, dark: number) => {
    for (let i = 0; i < count; i++) { const cx = rnd() * S, cy = rnd() * S, r = r0 + (r1 - r0) * rnd() ** pow, e = 0.75 + rnd() * 0.5, R = Math.ceil(r * 1.9), t = (rnd() - 0.55) * dark;
      for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const d = Math.hypot(x * e, y / e) / r; if (d >= 1.8) continue; const p = ((Math.floor(cy + y) + S) % S) * S + ((Math.floor(cx + x) + S) % S); H[p]! += shape(d, r); if (d < 1) T[p]! += t * (1 - d * d); } }
  };
  return { lumps, plates, bumps };
};
const pebble = (d: number, r: number) => (d < 1 ? Math.sqrt(1 - d * d) * r * 0.55 : 0), pit = (d: number, r: number) => r * (d < 1 ? 0.34 * d * d - 0.24 : 0.10 * Math.max(0, 1 - (d - 1) / 0.8) ** 2);
/** Heights to slopes, tone and height, packed as a picture. `steep` sets the usual slope. */
const pack = (H: F, T: F, steep: number) => {
  let s2 = 0, lo = 1e9, hi = -1e9, tm = 0, t2 = 0; for (let i = 0; i < H.length; i++) { const h = H[i]!; if (h < lo) lo = h; if (h > hi) hi = h; tm += T[i]!; }
  tm /= H.length; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const p = y * S + x, a = H[y * S + ((x + 1) % S)]! - H[p]!, b = H[((y + 1) % S) * S + x]! - H[p]!; s2 += a * a + b * b; t2 += (T[p]! - tm) ** 2; }
  const k = steep / Math.sqrt(s2 / H.length / 2 + 1e-9), tk = 0.2 / Math.sqrt(t2 / H.length + 1e-9), o = new Uint8Array(S * S * 4), c = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const p = y * S + x, l = H[y * S + ((x + S - 1) % S)]!, r = H[y * S + ((x + 1) % S)]!, u = H[((y + S - 1) % S) * S + x]!, d = H[((y + 1) % S) * S + x]!; o[p * 4] = c(127.5 - (r - l) * 0.5 * k * 127); o[p * 4 + 1] = c(127.5 - (d - u) * 0.5 * k * 127); o[p * 4 + 2] = c(127.5 + (T[p]! - tm) * tk * 255); o[p * 4 + 3] = c(((H[p]! - lo) / (hi - lo)) * 255); }
  return o;
};
export function bakeSoil(kind: Soil): Uint8Array {
  const H = new Float32Array(S * S), T = new Float32Array(S * S), m = maker(11 + kind.length * 37 + kind.charCodeAt(0));
  if (kind === "cloud") { for (const [n, a] of [[4, 40], [8, 30], [16, 18], [32, 10], [64, 5], [128, 2.4]] as const) { m.lumps(H, n, a, 1.6); m.lumps(T, n, a * 0.02); } for (let i = 0; i < H.length; i++) T[i]! += H[i]! * 0.012; return pack(H, T, 0.28); }
  for (const [n, a] of [[4, 7], [8, 4.5], [16, 2.8], [32, 1.7], [64, 1.0], [128, 0.55], [256, 0.4]] as const) { m.lumps(H, n, a); m.lumps(T, n, 0.3 / Math.sqrt(n / 4)); }
  if (kind === "sand") { m.bumps(H, T, 520, 1.4, 9, 5, pebble, 0.9); m.lumps(H, 170, 0.6); }
  else if (kind === "regolith") { m.bumps(H, T, 260, 3, 44, 4, pit, 0.5); m.bumps(H, T, 1100, 1.1, 7, 6, pebble, 1.1); }
  else if (kind === "lava") { m.plates(9, (i, a, b, w) => { const c = Math.min(1, (b - a) * 7); H[i]! += c * 5 + w * 3; T[i]! += (w - 0.5) * 0.7 - (1 - c) * 0.9; }); m.bumps(H, T, 900, 1, 5, 3, (d, r) => (d < 1 ? -r * 0.35 * (1 - d * d) : 0), -0.6); }
  else if (kind === "ice") { m.plates(5, (i, a, b) => { const c = Math.exp(-(b - a) * 26); H[i]! -= c * 5; T[i]! -= c * 1.4; }); m.plates(17, (i, a, b, w) => { const c = Math.exp(-(b - a) * 14); H[i]! -= c * 1.1; T[i]! += (w - 0.5) * 0.3 - c * 0.5; }); m.bumps(H, T, 500, 1, 6, 5, pebble, -0.8); }
  else { m.lumps(H, 90, 1.6); m.lumps(H, 200, 1.4); m.lumps(T, 90, 0.35); m.bumps(H, T, 90, 1.5, 7, 4, pebble, 0.6); }
  return pack(H, T, 0.30);
}
/** Broken rock face. */
export function bakeCrag(kind: Soil): Uint8Array {
  const H = new Float32Array(S * S), T = new Float32Array(S * S), m = maker(71 + kind.length);
  for (const [n, a] of [[4, 18], [8, 13], [16, 8], [32, 4.4], [64, 2.2], [128, 1.1]] as const) { m.lumps(H, n, a, 1.4); m.lumps(T, n, 0.25 / Math.sqrt(n / 4)); }
  m.plates(7, (i, a, b, w) => { const c = Math.min(1, (b - a) * 5); H[i]! += w * 14 + c * 5; T[i]! += (w - 0.5) * 0.5 - (1 - c) * 0.7; });
  m.plates(23, (i, a, b, w) => { H[i]! += w * 3.4 + Math.min(1, (b - a) * 5) * 1.6; T[i]! += (w - 0.5) * 0.3; });
  return pack(H, T, 0.42);
}
/** Clouds as seen from the ground: soft shapes in red, thin streaks in green, and slow large lumps in blue. */
export function bakeSky(): Uint8Array {
  const m = maker(5), A = new Float32Array(S * S), B = new Float32Array(S * S), C = new Float32Array(S * S), o = new Uint8Array(S * S * 4);
  for (const [n, a] of [[4, 1], [8, 0.62], [16, 0.4], [32, 0.25], [64, 0.15], [128, 0.08], [256, 0.04]] as const) { m.lumps(A, n, a); m.lumps(B, n, a, 2); }
  m.lumps(C, 3, 1); m.lumps(C, 7, 0.5);
  const put = (F: F, c: number) => { let lo = 1e9, hi = -1e9; for (const v of F) { if (v < lo) lo = v; if (v > hi) hi = v; } for (let i = 0; i < F.length; i++) o[i * 4 + c] = Math.round(((F[i]! - lo) / (hi - lo)) * 255); };
  put(A, 0); put(B, 1); put(C, 2); for (let i = 3; i < o.length; i += 4) o[i] = 255; return o;
}

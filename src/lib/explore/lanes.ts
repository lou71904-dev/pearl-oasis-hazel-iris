/**
 * How rockets get between Earth and Mars. Every path is a real orbit: a curve with the Sun at its focus that joins
 * one planet today to the other planet on the day the rocket gets there. They go the same way round as the planets.
 */
export type Polar = { r: number; a: number; y: number };
export type Lane = { pts: [number, number, number][]; days: number; dv: number; near: number };
const MU = 0.01720209895 ** 2, KMS = 1731.456837; // AU^3/day^2, and km/s in one AU a day
const TAU = Math.PI * 2;

/** Launch and landing speeds, flight time and closest pass to the Sun, for one curve between the planets. */
function curve(A: Polar, B: Polar, sweep: number, p: number) {
  const ex = p / A.r - 1, s = Math.sin(sweep);
  if (Math.abs(s) < 0.02) return null;
  const ey = (p / B.r - 1 - ex * Math.cos(sweep)) / s, N = 180, h = Math.sqrt(MU * p);
  let days = 0, near = 9;
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * sweep, d = 1 + ex * Math.cos(t) + ey * Math.sin(t);
    if (d < 0.02) return null;
    const r = p / d; if (r > 4.2) return null; near = Math.min(near, r); days += ((r * r) / h) * (sweep / N) * (i && i < N ? 1 : 0.5);
  }
  const k = Math.sqrt(MU / p), dv = (t: number, r: number) => Math.hypot(k * (ex * Math.sin(t) - ey * Math.cos(t)), h / r - Math.sqrt(MU / r)) * KMS;
  return { p, ex, ey, h, days, near, out: dv(0, A.r), in: dv(sweep, B.r) };
}
/** The curve that takes exactly this many days. More push means a flatter, quicker one. */
function timed(A: Polar, B: Polar, sweep: number, days: number) {
  let last: ReturnType<typeof curve> = null, lo = 0;
  for (let p = 0.14; p < 40; p *= 1.09) {
    const c = curve(A, B, sweep, p);
    if (c && last && (last.days - days) * (c.days - days) <= 0) {
      lo = last.p; let hi = p, m = c; const up = last.days > days;
      for (let k = 0; k < 22; k++) { const q = (lo + hi) / 2, x = curve(A, B, sweep, q); if (!x) break; m = x; if (x.days > days === up) lo = q; else hi = q; }
      return m;
    }
    last = c;
  }
  return null;
}
/**
 * Leave `from` today and meet `to` where it will be. `classic` burns the least fuel. `shortcut` is the quickest trip a
 * very powerful rocket could make, tipped like asteroid 2001 CA21's old orbit, the idea in Souza's 2025 paper.
 */
export function lane(from: Polar, to: (days: number) => Polar, kind: "classic" | "shortcut"): Lane | null {
  const fast = kind === "shortcut";
  let best: ReturnType<typeof curve> = null, B = to(0), sweep = 0, score = Infinity, took = 0;
  for (let T = fast ? 28 : 120; T <= (fast ? 330 : 640); T += fast ? 2 : 6) {
    const b = to(T), sw = (((b.a - from.a) % TAU) + TAU) % TAU;
    if (Math.abs(Math.sin(sw)) < 0.03 || sw < 0.1) continue;
    const c = timed(from, b, sw, T); if (!c || c.near < (fast ? 0.43 : 0.7)) continue;
    const q = fast ? T + Math.max(0, c.out - 28) * 40 + Math.max(0, c.in - 31) * 40 : c.out + c.in;
    if (q < score) { score = q; best = c; B = b; sweep = sw; took = T; }
  }
  if (!best) return null;
  // Equal steps of time, so rockets hurry near the Sun and coast further out, as they really would.
  const M = 96, fine = 1200, at: number[] = [0], c = best, r = (t: number) => c.p / (1 + c.ex * Math.cos(t) + c.ey * Math.sin(t));
  for (let i = 1; i <= fine; i++) { const q = r(((i - 0.5) / fine) * sweep); at.push(at[i - 1]! + (q * q) / c.h); }
  const pts: Lane["pts"] = [], tilt = kind === "shortcut" ? Math.tan((4.9668 * Math.PI) / 180) : 0;
  for (let i = 0, j = 0; i <= M; i++) {
    const want = (at[fine]! * i) / M; while (j < fine && at[j + 1]! < want) j++;
    const u = Math.min(1, (j + (want - at[j]!) / Math.max(1e-9, at[j + 1]! - at[j]!)) / fine), t = u * sweep, q = r(t), a = from.a + t;
    // Join both planets' own heights, and lift the shortcut out of the crowd along the asteroid's tilted plane.
    const y = from.y + (B.y - from.y) * u + tilt * q * Math.sin(u * Math.PI);
    pts.push([Math.cos(a) * q, y, Math.sin(a) * q]);
  }
  return { pts, days: took, dv: best.out + best.in, near: best.near };
}

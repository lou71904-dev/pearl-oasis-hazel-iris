/** Point-to-point routes over real slopes. A* on a grid laid along the straight line between the two places. */
export type LonLat = [number, number];
export type How = { id: string; name: string; /** steepest it will climb, degrees */ max: number; /** m/s on the flat */ speed: number; /** hours a day it can travel */ hours: number; hop?: boolean };
export type Route = { pts: LonLat[]; h: number[]; dist: number; up: number; down: number; steep: number; hours: number; ok: boolean; straight: number };
const RAD = Math.PI / 180;
type V3 = [number, number, number];
export const toV = ([lo, la]: LonLat): V3 => { const c = Math.cos(la * RAD); return [c * Math.sin(lo * RAD), Math.sin(la * RAD), c * Math.cos(lo * RAD)]; };
export const toLL = (v: V3): LonLat => [Math.atan2(v[0], v[2]) / RAD, Math.asin(Math.max(-1, Math.min(1, v[1] / Math.hypot(...v)))) / RAD];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const angle = (a: LonLat, b: LonLat) => { const p = toV(a), q = toV(b); return Math.atan2(Math.hypot(...cross(p, q)), dot(p, q)); };
/** Compass direction from a to b, degrees. */
export const bearing = (a: LonLat, b: LonLat) => { const p = a[1] * RAD, q = b[1] * RAD, d = (b[0] - a[0]) * RAD; return ((Math.atan2(Math.sin(d) * Math.cos(q), Math.cos(p) * Math.sin(q) - Math.sin(p) * Math.cos(q) * Math.cos(d)) / RAD) + 360) % 360; };

export function findRoute(R: number, H: (lon: number, lat: number) => number, a: LonLat, b: LonLat, how: How): Route {
  const A = toV(a), B = toV(b), arc = angle(a, b), straight = arc * R;
  let n = cross(A, B);
  if (Math.hypot(...n) < 1e-9) n = cross(A, Math.abs(A[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
  n = norm(n);
  const e = cross(n, A);
  /** u runs along the straight line, v sideways, both in radians. */
  const at = (u: number, v: number): LonLat => { const c = Math.cos(u), s = Math.sin(u), cv = Math.cos(v), sv = Math.sin(v); return toLL([(A[0] * c + e[0] * s) * cv + n[0] * sv, (A[1] * c + e[1] * s) * cv + n[1] * sv, (A[2] * c + e[2] * s) * cv + n[2] * sv]); };
  let path: LonLat[] = [], ok = true;
  if (how.hop || arc < 1e-7) for (let i = 0; i <= 96; i++) path.push(at((arc * i) / 96, 0));
  else {
    const nu = 240, pad = 30, du = arc / (nu - 2 * pad), nv = 161, W = nu + 1, size = W * nv, h = new Float32Array(size).fill(NaN), mid = nv >> 1;
    const hh = (i: number) => { let v = h[i]!; if (v !== v) { const [lo, la] = at(((i % W) - pad) * du, (Math.floor(i / W) - mid) * du); v = h[i] = H(lo, la); } return v; };
    const start = mid * W + pad, goal = mid * W + nu - pad, cost = new Float32Array(size).fill(Infinity), from = new Int32Array(size).fill(-1), shut = new Uint8Array(size);
    // Binary heap of [estimate, cell].
    const hk: number[] = [], hv: number[] = [];
    const push = (k: number, v: number) => { let i = hk.length; hk.push(k); hv.push(v); while (i) { const p = (i - 1) >> 1; if (hk[p]! <= k) break; hk[i] = hk[p]!; hv[i] = hv[p]!; i = p; } hk[i] = k; hv[i] = v; };
    const pop = () => { const v = hv[0]!, k = hk.pop()!, w = hv.pop()!, L = hk.length; if (L) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= L) break; if (c + 1 < L && hk[c + 1]! < hk[c]!) c++; if (hk[c]! >= k) break; hk[i] = hk[c]!; hv[i] = hv[c]!; i = c; } hk[i] = k; hv[i] = w; } return v; };
    const step = du * R, gx = goal % W, gy = Math.floor(goal / W), lim = Math.tan(how.max * RAD);
    cost[start] = 0;
    push(0, start);
    while (hk.length) {
      const i = pop();
      if (i === goal) break;
      if (shut[i]) continue;
      shut[i] = 1;
      const x = i % W, y = Math.floor(i / W), hi = hh(i);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        if ((!dx && !dy) || (dx % 2 === 0 && dy % 2 === 0)) continue;
        const X = x + dx, Y = y + dy;
        if (X < 0 || X >= W || Y < 0 || Y >= nv) continue;
        const j = Y * W + X;
        if (shut[j]) continue;
        const d = Math.hypot(dx, dy) * step, s = (hh(j) - hi) / d, g = Math.abs(s) / lim;
        // The map is coarse, so a cell that is steep on average has far steeper bits inside it.
        const c = cost[i]! + d * (1 + 2.2 * Math.max(0, s) / lim + 3 * g * g + (g > 0.8 ? 60 * (g - 0.8) : 0));
        if (c < cost[j]!) { cost[j] = c; from[j] = i; push(c + Math.hypot(X - gx, Y - gy) * step, j); }
      }
    }
    const cells: number[] = [];
    for (let i = goal; i >= 0; i = from[i]!) cells.push(i);
    cells.reverse();
    let p = cells.map((i) => [(i % W) - pad, Math.floor(i / W) - mid] as [number, number]);
    // Take the grid's corners off.
    for (let k = 0; k < 3; k++) p = p.map((c, i) => (i && i < p.length - 1 ? [(p[i - 1]![0] + c[0] * 2 + p[i + 1]![0]) / 4, (p[i - 1]![1] + c[1] * 2 + p[i + 1]![1]) / 4] : c));
    path = p.map(([u, v]) => at(u * du, v * du));
    path[0] = a; path[path.length - 1] = b;
  }
  const hs = path.map((p) => H(p[0], p[1]));
  let dist = 0, up = 0, down = 0, steep = 0, time = 0;
  for (let i = 1; i < path.length; i++) {
    const d = angle(path[i - 1]!, path[i]!) * R, dh = hs[i]! - hs[i - 1]!, s = Math.atan2(Math.abs(dh), Math.max(d, 1)) / RAD;
    dist += Math.hypot(d, dh); if (dh > 0) up += dh; else down -= dh;
    steep = Math.max(steep, s);
    time += Math.hypot(d, dh) / (how.speed * Math.max(0.2, 1 - s / (how.max * 1.3)));
  }
  if (!how.hop && steep > how.max) ok = false;
  // A hop is a ballistic arc: speed for the range, not a cruise.
  return { pts: path, h: hs, dist, up, down, steep, hours: how.hop ? 0 : time / 3600, ok, straight };
}

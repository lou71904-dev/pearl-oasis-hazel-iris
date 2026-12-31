/// <reference lib="webworker" />
import { bakeCrag, bakeSky, bakeSoil } from "./bake";
import { type Ground, heightDir, lay, measured, tint, unpack, wet } from "./height";
import { findRoute } from "./route";

let G: Ground | null = null;
type V3 = [number, number, number];
/** Ask for one ring: a square sheet of ground, `M` cells wide, laid flat round the anchor and wrapped onto the world. */
export type RingAsk = { t: "ring"; f: number; gen: number; L: number; cx: number; cy: number; cell: number; M: number; Q: number; U: V3; E: V3; N: V3 };
export type RingMsg = { t: "ring"; f: number; gen: number; L: number; cx: number; cy: number; pos: Float32Array; to: Float32Array; tex: Uint8Array; o: V3 };
type Kept = { f: number; gen: number; cx: number; cy: number; H: Float32Array; V: Float32Array; W: Uint8Array; C: Float32Array };
const kept = new Map<number, Kept>(), RAD = Math.PI / 180;

function ring(a: RingAsk): RingMsg {
  const g = G!, { M, Q, cell, cx, cy, U, E, N } = a, R = g.R, T = M * Q, S = T + 3, t = cell / Q, half = M / 2, K = half + 1;
  const H = new Float32Array(S * S), V = new Float32Array(S * S), W = new Uint8Array(S * S), C = new Float32Array(K * K), d: V3 = [0, 0, 0];
  const dir = (u: number, v: number) => { const s = Math.hypot(u, v), th = Math.min(3.1, s / R), c = Math.cos(th), k = s > 1e-9 ? Math.sin(th) / s : 1 / R; d[0] = U[0] * c + (E[0] * u + N[0] * v) * k; d[1] = U[1] * c + (E[1] * u + N[1] * v) * k; d[2] = U[2] * c + (E[2] * u + N[2] * v) * k; };
  const height = (u: number, v: number, step: number) => { dir(u, v); return heightDir(g, d[0], d[1], d[2], Math.atan2(d[0], d[2]) / RAD, Math.asin(d[1] < -1 ? -1 : d[1] > 1 ? 1 : d[1]) / RAD, step); };
  // Move what we already know along with the ring, and only work out the strip that is new.
  const k = kept.get(a.L), same = k && k.f === a.f && k.gen === a.gen && k.H.length === H.length, sx = same ? (cx - k.cx) * Q : S, sy = same ? (cy - k.cy) * Q : S;
  const u0 = (cx - half) * cell, v0 = (cy - half) * cell;
  for (let j = 0; j < S; j++) {
    const oj = j + sy, row = same && oj >= 0 && oj < S, i0 = row ? Math.max(0, -sx) : S, i1 = row ? Math.min(S, S - sx) : S, p = j * S;
    if (row && i1 > i0) { const o = oj * S + sx; H.set(k.H.subarray(o + i0, o + i1), p + i0); V.set(k.V.subarray(o + i0, o + i1), p + i0); W.set(k.W.subarray(o + i0, o + i1), p + i0); }
    const v = v0 + (j - 1) * t;
    for (let i = 0; i < S; i++) { if (i >= i0 && i < i1) { i = i1 - 1; continue; } H[p + i] = height(u0 + (i - 1) * t, v, t); V[p + i] = tint.v; W[p + i] = wet.v; }
  }
  const cs = same ? (cx - k.cx) / 2 : K, ct = same ? (cy - k.cy) / 2 : K;
  for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) { const oi = i + cs, oj = j + ct; C[j * K + i] = same && oi >= 0 && oi < K && oj >= 0 && oj < K ? k.C[oj * K + oi]! : height(u0 + i * 2 * cell, v0 + j * 2 * cell, t * 2); }
  kept.set(a.L, { f: a.f, gen: a.gen, cx, cy, H, V, W, C });
  // The sheet itself, and where each point sits on the next coarser ring, so one can melt into the other.
  const n = M + 1, pos = new Float32Array(n * n * 4), to = new Float32Array(n * n * 4), D = new Float64Array(n * n * 3);
  dir(cx * cell, cy * cell); const mid = R + H[(half * Q + 1) * S + half * Q + 1]!, o: V3 = [d[0] * mid, d[1] * mid, d[2] * mid];
  for (let j = 0, q = 0; j < n; j++) for (let i = 0; i < n; i++, q++) {
    dir(u0 + i * cell, v0 + j * cell); const h = H[(j * Q + 1) * S + i * Q + 1]!, r = R + h; D[q * 3] = d[0]; D[q * 3 + 1] = d[1]; D[q * 3 + 2] = d[2];
    pos[q * 4] = r * d[0] - o[0]; pos[q * 4 + 1] = r * d[1] - o[1]; pos[q * 4 + 2] = r * d[2] - o[2]; pos[q * 4 + 3] = h;
    if (!(i & 1) && !(j & 1)) { const hc = C[(j >> 1) * K + (i >> 1)]!, rc = R + hc; to[q * 4] = rc * d[0] - o[0]; to[q * 4 + 1] = rc * d[1] - o[1]; to[q * 4 + 2] = rc * d[2] - o[2]; to[q * 4 + 3] = hc; }
  }
  for (let j = 0, q = 0; j < n; j++) for (let i = 0; i < n; i++, q++) {
    if (!(i & 1) && !(j & 1)) continue;
    // Halfway along the edge the coarser ring draws there.
    const A = (i & 1 ? (j & 1 ? q + 1 - n : q - 1) : q - n) * 4, B = (i & 1 ? (j & 1 ? q - 1 + n : q + 1) : q + n) * 4;
    for (let c = 0; c < 4; c++) to[q * 4 + c] = (to[A + c]! + to[B + c]!) / 2;
  }
  // Slopes along the sheet, then colour variation, then how sheltered the spot is. Zero there means liquid.
  const P = T + 1, tex = new Uint8Array(P * P * 4);
  for (let j = 0; j < P; j++) { const v = v0 + j * t;
    for (let i = 0; i < P; i++) {
      const p = (j + 1) * S + i + 1, q = (j * P + i) * 4, u = u0 + i * t; let a1 = (H[p + 1]! - H[p - 1]!) / (2 * t), b1 = (H[p + S]! - H[p - S]!) / (2 * t); const s = Math.hypot(u, v);
      if (s > R * 0.05) { const x = u / s, y = v / s, th = Math.min(3, s / R), gr = a1 * x + b1 * y, gt = ((b1 * x - a1 * y) * th) / Math.max(0.05, Math.sin(th)); a1 = gr * x - gt * y; b1 = gr * y + gt * x; }
      const l = Math.hypot(a1, b1, 1); tex[q] = 127.5 - (a1 / l) * 127 + 0.5; tex[q + 1] = 127.5 - (b1 / l) * 127 + 0.5; tex[q + 2] = 127.5 + Math.max(-1, Math.min(1, V[p]! * 1.6)) * 127;
      tex[q + 3] = W[p] ? 0 : Math.max(60, Math.min(255, 200 - ((H[p + 1]! + H[p - 1]! + H[p - S]! + H[p + S]! - 4 * H[p]!) / t) * 260));
    } }
  return { t: "ring", f: a.f, gen: a.gen, L: a.L, cx, cy, pos, to, tex, o };
}
/** Open a height file here, so the screen never stops for it. */
async function load(file: Blob, w: number, h: number) {
  const b = await createImageBitmap(file, { premultiplyAlpha: "none", colorSpaceConversion: "none" }), c = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true })!;
  c.drawImage(b, 0, 0); b.close();
  return unpack(c.getImageData(0, 0, w, h).data, w, h);
}
const me = self as unknown as Worker;
self.onmessage = (e: MessageEvent) => {
  const m = e.data;
  if (m.t === "world") G = m.ground;
  else if (m.t === "grid" && G) lay(G, m.grid);
  else if (m.t === "load") void load(m.blob, m.w, m.h).then((d) => me.postMessage({ t: "loaded", id: m.id, data: d }, [d.buffer]), () => me.postMessage({ t: "loaded", id: m.id, data: null }));
  else if (m.t === "bake") { const d = m.what === "sky" ? bakeSky() : m.what === "crag" ? bakeCrag(m.soil) : bakeSoil(m.soil); me.postMessage({ t: "baked", what: m.what, data: d }, [d.buffer]); }
  else if (m.t === "ring" && G) { const r = ring(m); me.postMessage(r, [r.pos.buffer, r.to.buffer, r.tex.buffer]); }
  else if (m.t === "route" && G) { const g = G; me.postMessage({ t: "route", id: m.id, route: findRoute(g.R, (lo, la) => measured(g, lo, la).h, m.a, m.b, m.how) }); }
};

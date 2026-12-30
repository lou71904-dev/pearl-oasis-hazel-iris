/// <reference lib="webworker" />
import { type Ground, heightAt, lay, measured, tint, unpack } from "./height";
import { findRoute } from "./route";

let G: Ground | null = null;
const N = 32, T = 128, RAD = Math.PI / 180;
export type ChunkMsg = { key: string; gen: number; pos: ArrayBuffer; up: ArrayBuffer; tex: ArrayBuffer; c: [number, number, number]; r: number; lo: number; hi: number };

/** One square of ground: a 32x32 mesh and a 128x128 picture of its slopes. */
function chunk(key: string, gen: number, z: number, x: number, y: number): ChunkMsg {
  const g = G!, d = 180 / 2 ** z, lon0 = -180 + x * d, lat1 = 90 - y * d, R = g.R, step = (d / T) * RAD * R;
  const M = T + 3, H = new Float32Array(M * M), V = new Float32Array(M * M);
  let lo = 1e9, hi = -1e9;
  for (let j = 0; j < M; j++) {
    const lat = Math.max(-90, Math.min(90, lat1 - ((j - 1) / T) * d));
    for (let i = 0; i < M; i++) { const h = heightAt(g, lon0 + ((i - 1) / T) * d, lat, step), k = j * M + i; H[k] = h; V[k] = tint.v; if (h < lo) lo = h; if (h > hi) hi = h; }
  }
  const clon = (lon0 + d / 2) * RAD, clat = (lat1 - d / 2) * RAD, mid = (lo + hi) / 2, cr = R + mid;
  const cx = cr * Math.cos(clat) * Math.sin(clon), cy = cr * Math.sin(clat), cz = cr * Math.cos(clat) * Math.cos(clon);
  const S = N + 1, count = S * S + 4 * S, pos = new Float32Array(count * 4), up = new Float32Array(count * 4), q = T / N, skirt = Math.max((hi - lo) * 0.1, (d * RAD * R) / 60);
  let far = 0;
  const vert = (o: number, i: number, j: number, drop: number) => {
    const lat = (lat1 - (j / N) * d) * RAD, lon = (lon0 + (i / N) * d) * RAD, c = Math.cos(lat), ux = c * Math.sin(lon), uy = Math.sin(lat), uz = c * Math.cos(lon);
    const h = H[(j * q + 1) * M + i * q + 1]!, r = R + h - drop, a = r * ux - cx, b = r * uy - cy, e = r * uz - cz;
    pos[o * 4] = a; pos[o * 4 + 1] = b; pos[o * 4 + 2] = e; pos[o * 4 + 3] = h;
    up[o * 4] = ux; up[o * 4 + 1] = uy; up[o * 4 + 2] = uz; up[o * 4 + 3] = drop;
    far = Math.max(far, a * a + b * b + e * e);
  };
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) vert(j * S + i, i, j, 0);
  for (let i = 0; i < S; i++) { const b = S * S; vert(b + i, i, 0, skirt); vert(b + S + i, i, N, skirt); vert(b + 2 * S + i, 0, i, skirt); vert(b + 3 * S + i, N, i, skirt); }
  // Slopes east and north in 0..255, then colour variation, then how sheltered the spot is.
  const tex = new Uint8Array((T + 1) * (T + 1) * 4);
  for (let j = 0; j <= T; j++) {
    const lat = lat1 - (j / T) * d, dx = Math.max(step * Math.cos(lat * RAD), step * 0.02);
    for (let i = 0; i <= T; i++) {
      const k = (j + 1) * M + i + 1, sx = (H[k + 1]! - H[k - 1]!) / (2 * dx), sy = (H[k - M]! - H[k + M]!) / (2 * step), l = Math.hypot(sx, sy, 1), o = (j * (T + 1) + i) * 4;
      tex[o] = 127.5 - (sx / l) * 127; tex[o + 1] = 127.5 - (sy / l) * 127; tex[o + 2] = 127.5 + Math.max(-1, Math.min(1, V[k]! * 1.6)) * 127;
      const cav = (H[k + 1]! + H[k - 1]! + H[k - M]! + H[k + M]! - 4 * H[k]!) / step;
      tex[o + 3] = Math.max(0, Math.min(255, 200 - cav * 260));
    }
  }
  return { key, gen, pos: pos.buffer, up: up.buffer, tex: tex.buffer, c: [cx, cy, cz], r: Math.sqrt(far), lo, hi };
}
/** Fetch and open a height file here, so the screen never stops for it. */
async function load(url: string, w: number, h: number) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url);
  const b = await createImageBitmap(await r.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" }), c = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true })!;
  c.drawImage(b, 0, 0); b.close();
  return unpack(c.getImageData(0, 0, w, h).data, w, h);
}
self.onmessage = (e: MessageEvent) => {
  const m = e.data;
  if (m.t === "world") G = m.ground;
  else if (m.t === "grid" && G) lay(G, m.grid);
  else if (m.t === "load") void load(m.url, m.w, m.h).then((d) => (self as unknown as Worker).postMessage({ t: "loaded", id: m.id, data: d }, [d.buffer]), () => (self as unknown as Worker).postMessage({ t: "loaded", id: m.id, data: null }));
  else if (m.t === "chunk" && G) { const c = chunk(m.key, m.gen, m.z, m.x, m.y); (self as unknown as Worker).postMessage({ t: "chunk", ...c }, [c.pos, c.up, c.tex]); }
  else if (m.t === "route" && G) { const g = G; (self as unknown as Worker).postMessage({ t: "route", id: m.id, route: findRoute(g.R, (lo, la) => measured(g, lo, la).h, m.a, m.b, m.how) }); }
};

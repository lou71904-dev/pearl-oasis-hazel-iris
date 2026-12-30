/** A whole world you can fall into: a quadtree of ground squares that sharpen as you come close, drawn around the camera so nothing shakes. */
import * as THREE from "three";
import type { ChunkMsg } from "./terrain.worker";
import { type Grid, type Ground, heightAt, lay, unpack } from "./height";
import type { World } from "./worlds";
import type { How, LonLat, Route } from "./route";

const RAD = Math.PI / 180;
export type D3 = [number, number, number];
export const dirOf = (lon: number, lat: number): D3 => { const c = Math.cos(lat * RAD); return [c * Math.sin(lon * RAD), Math.sin(lat * RAD), c * Math.cos(lon * RAD)]; };

/** Light scattered by air along a ray. Shared by the sky and by everything seen through the air. Distances in km. */
export const AIR = /* glsl */ `
  uniform vec3 uSun, uCamUp, uBeta, uAirCol; uniform float uRk, uAltk, uHk, uMie;
  vec4 air(vec3 rd, float tmax, int n){
    if (uHk <= 0.0) return vec4(0.0);
    float r = uRk + uAltk, mu = dot(uCamUp, rd), top = uHk * 8.0, t0 = 0.0, b = r * mu, c = (uAltk - top) * (r + uRk + top), dsc = b * b - c;
    if (dsc <= 0.0) return vec4(0.0);
    float s = sqrt(dsc), t1 = -b + s; if (t1 <= 0.0) return vec4(0.0);
    if (uAltk > top) t0 = max(0.0, -b - s);
    t1 = min(t1, tmax); if (t1 <= t0) return vec4(0.0);
    vec3 L = vec3(0.0), T = vec3(1.0); float od = 0.0, g = dot(rd, uSun);
    for (int i = 0; i < 12; i++) {
      if (i >= n) break;
      float a = float(i) / float(n), e = float(i + 1) / float(n); a *= a; e *= e;
      if (t0 > 0.0) { a = float(i) / float(n); e = float(i + 1) / float(n); }
      float ta = mix(t0, t1, a), tb = mix(t0, t1, e), t = 0.5 * (ta + tb), dt = tb - ta;
      float q = 2.0 * r * t * mu + t * t, alt = uAltk + q / (sqrt(max(r * r + q, 0.0)) + r), d = exp(-max(alt, 0.0) / uHk) * dt;
      float el = dot(normalize(uCamUp + rd * (t / r)), uSun);
      vec3 low = exp(-uBeta * uHk * 0.9 / max(el + 0.12, 0.035) * exp(-max(alt, 0.0) / uHk));
      od += d; T = exp(-uBeta * od);
      L += T * d * low * smoothstep(-0.16, 0.06, el);
    }
    float ph = 0.75 * (1.0 + g * g) + uMie * 0.35 * pow(max(g, 0.0), 6.0) + uMie * 2.2 * pow(max(g, 0.0), 90.0);
    vec3 col = L * uBeta * uAirCol * ph;
    return vec4(col, 1.0 - dot(T, vec3(0.3333)));
  }`;
const TONE = /* glsl */ `vec3 tone(vec3 c){ c *= 0.92; c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14); return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }`;
export const airUniforms = () => ({ uSun: { value: new THREE.Vector3(0, 0, 1) }, uCamUp: { value: new THREE.Vector3(0, 1, 0) }, uBeta: { value: new THREE.Vector3() }, uAirCol: { value: new THREE.Vector3() }, uRk: { value: 1 }, uAltk: { value: 1 }, uHk: { value: 0 }, uMie: { value: 0 } });

type Node = { key: string; z: number; x: number; y: number; c: D3; r: number; size: number; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null; asked: boolean; seen: number; kids: Node[] | null; lo: number; hi: number };
type Pic = { tex: THREE.Texture | null; state: 0 | 1 | 2; seen: number };

const VERT = /* glsl */ `
  attribute vec4 pos4, up4; uniform float uEx; uniform vec4 uRect; varying vec3 vP, vUp, vQ; varying vec2 vUv, vG; varying float vH; uniform vec3 uOff;
  void main(){
    vec3 p = pos4.xyz + up4.xyz * pos4.w * (uEx - 1.0); vUp = up4.xyz; vQ = uOff + pos4.xyz; vUv = uv; vG = uRect.xy + uv * uRect.zw; vH = pos4.w;
    vec4 w = modelMatrix * vec4(p, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uMap, uTile, uSlope, uNight; uniform vec4 uTileR; uniform float uHasTile, uEx, uLook, uLo, uHi, uClose, uTime, uKind, uGrid, uBright; uniform vec3 uDust, uRock;
  varying vec3 vP, vUp, vQ; varying vec2 vUv, vG; varying float vH; uniform float uSoil, uGain;
  ${AIR}
  // Soil grain: noise that repeats every 64 m, so it lines up from one square to the next.
  float h3(vec3 p, float m){ p = mod(p, m); return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  float n3(vec3 p, float m){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(mix(h3(i,m),h3(i+vec3(1,0,0),m),f.x),mix(h3(i+vec3(0,1,0),m),h3(i+vec3(1,1,0),m),f.x),f.y),mix(mix(h3(i+vec3(0,0,1),m),h3(i+vec3(1,0,1),m),f.x),mix(h3(i+vec3(0,1,1),m),h3(i+vec3(1,1,1),m),f.x),f.y),f.z); }
  ${TONE}
  vec3 ramp(float t){ t = clamp(t, 0.0, 1.0);
    vec3 a = vec3(.09,.12,.36), b = vec3(.10,.42,.62), c = vec3(.30,.62,.42), d = vec3(.88,.78,.38), e = vec3(.80,.38,.18), f = vec3(.97,.94,.92);
    return t < .2 ? mix(a,b,t*5.) : t < .4 ? mix(b,c,(t-.2)*5.) : t < .6 ? mix(c,d,(t-.4)*5.) : t < .8 ? mix(d,e,(t-.6)*5.) : mix(e,f,(t-.8)*5.); }
  float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hsh(i), hsh(i+vec2(1,0)), f.x), mix(hsh(i+vec2(0,1)), hsh(i+vec2(1,1)), f.x), f.y); }
  void main(){
    vec3 up = normalize(vUp), E = normalize(cross(vec3(0.0, 1.0, 0.0), up) + 1e-7), Nn = cross(up, E), V = normalize(-vP);
    vec4 s = texture2D(uSlope, (vec2(vUv.x, 1.0 - vUv.y) * 128.0 + 0.5) / 129.0); vec3 n = vec3((s.rg - 0.5) * 2.0, 0.0); n.z = sqrt(max(0.02, 1.0 - dot(n.xy, n.xy))); n.xy *= uEx; n = normalize(n);
    if (uKind > 0.5) n = normalize(vec3(n.xy * uClose * uClose, n.z));
    vec3 N = normalize(E * n.x + Nn * n.y + up * n.z);
    vec2 g = vG; g.x = g.x - floor(g.x);
    // Longitude wraps, so tell the sampler the true step or it draws a seam.
    vec3 alb = pow(textureGrad(uMap, g, dFdx(vG), dFdy(vG)).rgb, vec3(2.2)) * uGain;
    if (uHasTile > 0.5) alb = mix(alb, pow(texture2D(uTile, uTileR.xy + vUv * uTileR.zw).rgb, vec3(2.2)) * uBright, uHasTile - 0.5 > 0.0 ? 1.0 : 0.0);
    float var = (s.b - 0.5) * 2.0, steep = 1.0 - n.z, dist = length(vP);
    if (uKind > 1.5) {   // the Sun
      float a = ns(vG * vec2(900., 450.) + uTime * .05), b = ns(vG * vec2(260., 130.) - uTime * .02);
      vec3 c = mix(vec3(1.0, .22, .02), vec3(1.0, .86, .42), clamp(dot(alb, vec3(.4)) * 1.15 + (a - .5) * .35 + (b - .5) * .3 + var * .25, 0., 1.));
      float mu = max(dot(up, V), 0.0); gl_FragColor = vec4(tone(c * c * (.18 + 1.15 * mu)), 1.0); return;
    }
    if (uKind < 0.5 && uSoil > 0.5 && dist < 240.0) {
      float px = length(fwidth(vQ)), k = 1.0 - smoothstep(60.0, 240.0, dist), k2 = 1.0 - smoothstep(.03, .1, px), k3 = 1.0 - smoothstep(.008, .025, px); k *= 1.0 - smoothstep(.12, .4, px);
      float a = n3(vQ * 2.0, 128.0), b = k2 > 0.0 ? n3(vQ * 8.0, 512.0) : .5, c = k3 > 0.0 ? n3(vQ * 32.0, 2048.0) : .5;
      float gr = (a - .5) * .9 * k + (b - .5) * .7 * k2 + (c - .5) * .5 * k3, bump = (a - .5) * .06 * k + (b - .5) * .02 * k2 + (c - .5) * .005 * k3;
      vec3 q1 = dFdx(vP), q2 = dFdy(vP); float g1 = dFdx(bump), g2 = dFdy(bump); vec3 r1 = cross(q2, N), r2 = cross(N, q1); float dt = dot(q1, r1);
      N = normalize(N * abs(dt) - sign(dt) * (g1 * r1 + g2 * r2)); alb *= 1.0 + gr * .42;
    }
    if (uKind < 0.5) {
      // Closer in than any photo reaches: grain, bare rock on the steep bits, dust in the hollows.
      alb *= 1.0 + var * mix(0.10, 0.34, uClose);
      alb = mix(alb, alb * uRock, smoothstep(0.12, 0.42, steep) * 0.75 * uClose);
      alb = mix(alb, alb * uDust, smoothstep(0.72, 0.95, s.a) * 0.35 * uClose);
    } else alb *= 1.0 + var * 0.2 * uClose * uClose;
    if (uLook > 0.5) alb = pow(ramp((vH - uLo) / (uHi - uLo)), vec3(2.2)) * (0.85 + var * .1);
    float nl = dot(N, uSun), nv = max(dot(N, V), 0.05), day = smoothstep(-0.10, 0.12, dot(up, uSun)), lit;
    // Dusty ground throws light straight back, so a full Moon looks flat and bright to its edge.
    if (uKind > 0.5) lit = smoothstep(-0.35, 1.0, nl) * 1.05; else lit = mix(max(nl, 0.0), 1.9 * max(nl, 0.0) / (max(nl, 0.0) + nv + 0.12), 0.45);
    lit *= smoothstep(-0.03, 0.05, dot(up, uSun) + 0.02);
    float shade = mix(1.0, clamp(s.a * 1.15, 0.45, 1.12), uKind > 0.5 ? 0.35 * uClose * uClose : 0.75);
    vec3 sky = uHk > 0.0 ? uAirCol * (uBeta * uHk) * 0.55 * day : vec3(0.0);
    vec3 sunC = uHk > 0.0 ? exp(-uBeta * uHk * 0.7 / max(dot(up, uSun) + 0.12, 0.05)) : vec3(1.0);
    vec3 c = alb * shade * (sunC * lit * 1.75 + sky * (0.42 + 0.5 * dot(N, up)) + vec3(0.016, 0.020, 0.032));
    #ifdef CITY
      c += pow(texture2D(uNight, g).rgb, vec3(1.6)) * vec3(1.0, .82, .5) * (1.0 - day) * 1.6;
      float water = smoothstep(1.0, -40.0, vH) * (1.0 - uLook); vec3 H2 = normalize(uSun + V); c = mix(c, c * .75 + vec3(1.0, .93, .8) * pow(max(dot(up, H2), 0.0), 160.0) * 1.6 * day, water);
    #endif
    if (uGrid > 0.5) { vec2 gl = abs(fract(vG * vec2(36., 18.) + .5) - .5) / fwidth(vG * vec2(36., 18.)); c = mix(c, vec3(1.0, .72, .3), (1.0 - min(min(gl.x, gl.y), 1.0)) * .35); }
    // On a gas giant the haze belongs to the planet, not to each cloud top.
    vec4 a = air(-V, (uKind > 0.5 ? dist + vH / max(dot(up, V), 0.2) : dist) * 0.001, 6);
    c = c * (1.0 - a.a) + a.rgb;
    gl_FragColor = vec4(tone(c), 1.0);
  }`;

const blank = (r: number, g: number, b: number) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return t; };
/** Load a picture without stopping the screen while it opens. */
export const picture = async (url: string, signal?: AbortSignal): Promise<THREE.Texture> => {
  if (typeof createImageBitmap === "undefined") return new THREE.TextureLoader().loadAsync(url);
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(url);
  const t = new THREE.Texture(await createImageBitmap(await r.blob(), { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" }) as unknown as HTMLImageElement);
  t.flipY = false; t.needsUpdate = true; return t;
};
const pixels = async (url: string) => {
  const im = new Image();
  im.src = url;
  await im.decode();
  const c = document.createElement("canvas");
  c.width = im.naturalWidth; c.height = im.naturalHeight;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(im, 0, 0);
  return g.getImageData(0, 0, c.width, c.height).data;
};

export class Globe {
  readonly scene = new THREE.Scene();
  readonly ground: Ground;
  readonly air = airUniforms();
  /** Look: 0 photo, 1 heights. */
  look = 0; ex = 1; gridOn = false; live = true;
  /** How many live pictures have arrived, and whether the service gave up. */
  tiles = { got: 0, bad: 0 };
  busy = 0;
  private roots: Node[];
  private nodes = new Map<string, Node>();
  private pics = new Map<string, Pic>();
  private workers: Worker[] = [];
  private load: number[] = [];
  private gen = 1;
  private frame = 0;
  private map: THREE.Texture;
  private night: THREE.Texture | null = null;
  private index: THREE.BufferAttribute;
  private uvA: THREE.BufferAttribute;
  private mat: THREE.ShaderMaterial;
  private white = blank(255, 255, 255);
  private frustum = new THREE.Frustum();
  private want: { n: Node; p: number }[] = [];
  private routeCb = new Map<number, (r: Route) => void>();
  private maxZ: number;
  private picQ = 0;
  private sphere = new THREE.Sphere();
  dead = false;

  constructor(readonly w: World, readonly phone: boolean, private maxAniso: number) {
    this.ground = { R: w.R, rough: w.rough, craters: w.craters, dunes: w.dunes ?? 0, clouds: w.kind === "gas" || w.kind === "star", seed: w.id.length * 97 + w.id.charCodeAt(0), grids: [] };
    if (w.kind === "star") this.ground.clouds = true;
    this.maxZ = Math.max(4, Math.round(Math.log2((Math.PI * w.R) / (w.kind === "rock" ? 30 : 6000))));
    this.map = blank(...(w.tone as [number, number, number]));
    const N = 32, S = N + 1, idx: number[] = [], uv: number[] = [];
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) uv.push(i / N, 1 - j / N);
    for (let i = 0; i < S; i++) uv.push(i / N, 1);
    for (let i = 0; i < S; i++) uv.push(i / N, 0);
    for (let i = 0; i < S; i++) uv.push(0, 1 - i / N);
    for (let i = 0; i < S; i++) uv.push(1, 1 - i / N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * S + i, b = a + S; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const B = S * S;
    for (let i = 0; i < N; i++) {
      idx.push(i, i + 1, B + i, i + 1, B + i + 1, B + i);
      const a = N * S + i, b = B + S + i; idx.push(a, b, a + 1, a + 1, b, b + 1);
      const c = i * S, d = B + 2 * S + i; idx.push(c, d, c + S, c + S, d, d + 1);
      const e = i * S + N, f = B + 3 * S + i; idx.push(e, e + S, f, e + S, f + 1, f);
    }
    this.index = new THREE.BufferAttribute(new Uint16Array(idx), 1);
    this.uvA = new THREE.BufferAttribute(new Float32Array(uv), 2);
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, defines: w.id === "earth" ? { CITY: 1 } : {} });
    const a = w.air;
    if (a) { this.air.uHk.value = a.h; this.air.uBeta.value.set(...a.tau).divideScalar(a.h); this.air.uAirCol.value.set(...a.col); this.air.uMie.value = a.mie; }
    this.air.uRk.value = w.R / 1000;
    this.shared = { uMap: { value: this.map }, uNight: { value: this.white }, uEx: { value: 1 }, uLook: { value: 0 }, uLo: { value: w.span[0] }, uHi: { value: w.span[1] }, uTime: { value: 0 }, uKind: { value: w.kind === "star" ? 2 : w.kind === "gas" ? 1 : 0 }, uGrid: { value: 0 }, uGain: { value: w.gain ?? 1 }, uBright: { value: (w.live?.bright ?? 1) * (w.gain ?? 1) }, uDust: { value: new THREE.Vector3(...(w.dust ?? [1.12, 1.1, 1.06])) }, uRock: { value: new THREE.Vector3(...(w.rock ?? [0.7, 0.68, 0.7])) }, ...this.air };
    this.roots = [this.node(0, 0, 0), this.node(0, 1, 0)];
    const n = Math.min(phone ? 2 : 3, Math.max(2, (navigator.hardwareConcurrency || 4) - 1));
    for (let i = 0; i < n; i++) {
      const k = new Worker(new URL("./terrain.worker.ts", import.meta.url), { type: "module" });
      k.onmessage = (e) => { if (this.dead) return; if (e.data.t === "loaded") { this.fileCb.get(e.data.id)?.(e.data.data); this.fileCb.delete(e.data.id); } else if (e.data.t === "route") { this.routeCb.get(e.data.id)?.(e.data.route); this.routeCb.delete(e.data.id); } else { this.load[i]!--; this.take(e.data); } };
      k.postMessage({ t: "world", ground: this.ground });
      this.workers.push(k);
      this.load.push(0);
    }
  }
  private shared: Record<string, THREE.IUniform>;

  /** Colour first, then heights. Resolves when the world is ready to look at. */
  async start(base: string) {
    const w = this.w, big = !this.phone && w.big, tex = (u: string) => picture(base + u, this.stop.signal).then((t) => { t.wrapS = THREE.RepeatWrapping; t.anisotropy = Math.min(8, this.maxAniso); t.generateMipmaps = true; return t; });
    const wear = (t: THREE.Texture) => { if (this.dead) return t.dispose(); const o = this.map; this.shared.uMap!.value = this.map = t; o.dispose(); };
    const whole = (g: NonNullable<World["h"]>, u: string) => this.addGrid(base + u, { ...g, lon: -180, lat: 90, d: 360 / g.w, wrap: true, ppd: g.w / 360 });
    // A first look in one small download, then the sharp files one at a time behind it.
    await Promise.all([tex(`${w.id}-s.webp`).then(wear), w.s ? whole(w.s, `${w.id}-hs.webp`) : null]);
    void (async () => {
      const wait = () => new Promise((r) => setTimeout(r, 250));
      if (w.h) await whole(w.h, `${w.id}-h.webp`);
      if (this.dead) return;
      wear(await tex(`${w.map ?? w.id}.webp`));
      if (w.id === "earth" && !this.dead) this.shared.uNight!.value = this.night = await tex("earth-night.webp");
      if (!big) return;
      // The biggest picture only when you are close enough to see it, and NASA's own are not coming in.
      while (!this.dead && (this.alt > w.R * 0.5 || (this.live && this.tiles.got > 0) || (!!w.live && this.live && this.tiles.bad < 8))) await wait();
      if (!this.dead) wear(await tex(`${w.id}-8k.webp`));
    })().catch(() => {});
  }
  /** Height above the average surface, kept up to date by update(). */
  alt = 1e12;
  private fileCb = new Map<number, (d: Uint16Array | null) => void>(); private fileId = 0; private stop = new AbortController();
  private file(url: string, w: number, h: number): Promise<Uint16Array> {
    if (typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined") return pixels(url).then((p) => unpack(p, w, h));
    const id = ++this.fileId; return new Promise((ok, no) => { this.fileCb.set(id, (d) => (d ? ok(d) : no(new Error(url)))); this.workers[id % this.workers.length]!.postMessage({ t: "load", id, url: new URL(url, location.href).href, w, h }); });
  }
  private sites = new Set<string>();
  /** Bring in the close-up ground for a place, if there is one. */
  async near(base: string, lon: number, lat: number) {
    for (const s of this.w.sites ?? []) {
      const dw = s.w / s.ppd, dh = s.h / s.ppd;
      if (this.sites.has(s.id) || lon < s.lon - 0.5 || lon > s.lon + dw + 0.5 || lat > s.lat + 0.5 || lat < s.lat - dh - 0.5) continue;
      this.sites.add(s.id);
      await this.addGrid(`${base}sites/${this.w.id}-${s.id}.webp`, { ...s, d: 1 / s.ppd, wrap: false }).catch(() => this.sites.delete(s.id));
      this.redo(s.lon, s.lat, dw, dh);
    }
  }
  private async addGrid(url: string, g: Omit<Grid, "data">) {
    const grid: Grid = { min: g.min, q: g.q, w: g.w, h: g.h, lon: g.lon, lat: g.lat, d: g.d, wrap: g.wrap, ppd: g.ppd, data: await this.file(url, g.w, g.h) };
    if (this.dead) return;
    lay(this.ground, grid);
    for (const k of this.workers) k.postMessage({ t: "grid", grid });
    if (grid.wrap) this.redo(-180, 90, 360, 180);
  }
  /** Ground changed here: remake every square that touches it, keeping the old one up until the new one lands. */
  private redo(lon: number, lat: number, dw: number, dh: number) {
    this.gen++;
    for (const n of this.nodes.values()) {
      const d = 180 / 2 ** n.z, a = -180 + n.x * d, b = 90 - n.y * d;
      if (a < lon + dw && a + d > lon && b > lat - dh && b - d < lat) { n.asked = false; n.lo = 0; if (n.mesh) n.mesh.userData.old = true; }
    }
  }
  height(lon: number, lat: number, step = 0.5) { return heightAt(this.ground, lon, lat, step) * this.ex; }
  route(a: LonLat, b: LonLat, how: How) { const id = Math.random(); return new Promise<Route>((res) => { this.routeCb.set(id, res); this.workers[0]!.postMessage({ t: "route", id, a, b, how }); }); }

  private node(z: number, x: number, y: number): Node {
    const key = `${z}/${x}/${y}`, old = this.nodes.get(key);
    if (old) return old;
    const d = 180 / 2 ** z, u = dirOf(-180 + (x + 0.5) * d, 90 - (y + 0.5) * d), R = this.w.R, size = d * RAD * R;
    const n: Node = { key, z, x, y, c: [u[0] * R, u[1] * R, u[2] * R], r: size * 0.72, size, mesh: null, asked: false, seen: 0, kids: null, lo: 0, hi: 0 };
    this.nodes.set(key, n);
    return n;
  }
  private take(m: ChunkMsg) {
    const n = this.nodes.get(m.key);
    if (!n) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute("pos4", new THREE.BufferAttribute(new Float32Array(m.pos), 4));
    g.setAttribute("up4", new THREE.BufferAttribute(new Float32Array(m.up), 4));
    g.setAttribute("uv", this.uvA);
    g.setIndex(this.index);
    const t = new THREE.DataTexture(new Uint8Array(m.tex), 129, 129);
    // The picture includes both edges, so neighbours agree along the seam.
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.flipY = false;
    t.offset.set(0, 0);
    t.needsUpdate = true;
    const d = 180 / 2 ** n.z, mat = this.mat.clone();
    mat.uniforms = { ...this.shared, uSlope: { value: t }, uTile: { value: this.white }, uTileR: { value: new THREE.Vector4(0, 0, 1, 1) }, uHasTile: { value: 0 }, uOff: { value: new THREE.Vector3(...m.c.map((v) => ((v % 64) + 64) % 64)) }, uSoil: { value: d * RAD * this.w.R < 400 ? 1 : 0 }, uClose: { value: Math.min(1, Math.max(0, (n.z - 5) / 5)) }, uRect: { value: new THREE.Vector4((n.x * d) / 360, 1 - ((n.y + 1) * d) / 180, d / 360, d / 180) } };
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false;
    mesh.userData.c = m.c;
    if (n.mesh) this.drop(n);
    n.mesh = mesh; n.c = m.c; n.r = m.r; n.lo = m.lo; n.hi = m.hi;
    if (m.gen !== this.gen) { n.asked = n.asked && !mesh.userData.old; }
    this.scene.add(mesh);
  }
  private drop(n: Node) { const m = n.mesh; if (!m) return; m.removeFromParent(); m.geometry.deleteAttribute("uv"); m.geometry.setIndex(null); m.geometry.dispose(); (m.material.uniforms.uSlope!.value as THREE.Texture).dispose(); m.material.dispose(); n.mesh = null; }

  /** Real pictures from NASA's public map service, square for square with the ground. */
  private picture(n: Node) {
    const L = this.w.live, u = n.mesh!.material.uniforms;
    if (!L || !this.live || this.look) { u.uHasTile!.value = 0; return; }
    let z = Math.min(n.z, L.z), use: Pic | null = null;
    const top = z;
    for (; z >= Math.max(2, top - 4); z--) {
      const s = 2 ** (n.z - z), x = Math.floor(n.x / s), y = Math.floor(n.y / s), key = `${z}/${y}/${x}`;
      let p = this.pics.get(key);
      if (!p && z === top && this.picQ < 6 && this.tiles.bad < 8) { p = { tex: null, state: 0, seen: 0 }; this.pics.set(key, p); this.fetchPic(key, p); }
      if (p) p.seen = this.frame;
      if (p?.tex) { use = p; const f = 1 / s; u.uTile!.value = p.tex; u.uTileR!.value.set((n.x / s - x), 1 - (n.y / s - y) - f, f, f); break; }
    }
    // Below the map's own sharpness our 8K picture is as good.
    u.uHasTile!.value = use ? 1 : 0;
  }
  private fetchPic(key: string, p: Pic) {
    this.picQ++;
    const im = new Image();
    im.crossOrigin = "anonymous";
    const end = () => { this.picQ--; };
    im.onload = () => { end(); if (this.dead) return; const t = new THREE.Texture(im); t.anisotropy = 4; t.needsUpdate = true; p.tex = t; p.state = 1; this.tiles.got++; };
    im.onerror = () => { end(); p.state = 2; if (!this.tiles.got) this.tiles.bad++; };
    im.src = this.w.live!.url.replace("{k}", key);
  }

  update(cam: D3, camera: THREE.PerspectiveCamera, dt: number) {
    this.frame++; this.alt = Math.hypot(...cam) - this.w.R;
    const R = this.w.R, d = Math.hypot(...cam), low = R + Math.min(0, this.w.span[0]) * this.ex, sees = Math.sqrt(Math.max(0, d * d - low * low)) + Math.sqrt(Math.max(0, (R + this.w.span[1] * this.ex) ** 2 - low * low));
    this.shared.uEx!.value = this.ex; this.shared.uLook!.value = this.look; this.shared.uGrid!.value = this.gridOn ? 1 : 0; (this.shared.uTime!.value as number) += dt;
    this.shared.uTime!.value = (this.shared.uTime!.value as number);
    const m4 = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(m4);
    for (const c of this.scene.children) if (c.userData.c) c.visible = false;
    this.want.length = 0;
    const K = this.phone ? 0.52 : 0.42;
    const rel = (n: Node): D3 => [n.c[0] - cam[0], n.c[1] - cam[1], n.c[2] - cam[2]];
    const seen = (n: Node) => {
      const c = rel(n), r = n.r + Math.max(Math.abs(n.lo), Math.abs(n.hi)) * (this.ex - 1), l = Math.hypot(...c);
      if (l - r > sees) return false;
      this.sphere.center.set(...c); this.sphere.radius = r * 1.02;
      return this.frustum.intersectsSphere(this.sphere);
    };
    const ask = (n: Node, p: number) => { if (!n.asked) this.want.push({ n, p }); };
    const draw = (n: Node) => {
      const m = n.mesh!, c = m.userData.c as D3;
      m.visible = true; n.seen = this.frame;
      m.matrix.makeTranslation(c[0] - cam[0], c[1] - cam[1], c[2] - cam[2]);
      m.matrixWorldNeedsUpdate = true;
      this.picture(n);
    };
    const visit = (n: Node) => {
      n.seen = this.frame;
      const c = rel(n), near = Math.max(Math.hypot(...c) - n.r * 0.72, n.size * 0.02), p = n.size / near;
      if (!n.mesh || n.mesh.userData.old) ask(n, p * (n.mesh ? 1 : 4));
      if (p > K && n.z < this.maxZ) {
        n.kids ??= [0, 1, 2, 3].map((i) => this.node(n.z + 1, n.x * 2 + (i & 1), n.y * 2 + (i >> 1)));
        for (const k of n.kids) k.seen = this.frame;
        const vis = n.kids.filter(seen);
        if (n.kids.every((k) => k.mesh)) { vis.forEach(visit); return; }
        for (const k of n.kids) if (!k.mesh) ask(k, p * (vis.includes(k) ? 1 : 0.4));
      }
      if (n.mesh) draw(n);
    };
    for (const r of this.roots) visit(r);
    this.want.sort((a, b) => b.p - a.p);
    for (const { n } of this.want) {
      let k = 0;
      for (let i = 1; i < this.load.length; i++) if (this.load[i]! < this.load[k]!) k = i;
      if (this.load[k]! >= 3) break;
      n.asked = true; this.load[k]!++;
      this.workers[k]!.postMessage({ t: "chunk", key: n.key, gen: this.gen, z: n.z, x: n.x, y: n.y });
    }
    this.busy = this.want.length + this.load.reduce((a, b) => a + b, 0);
    if (this.frame % 90 === 0) this.tidy();
  }
  private tidy() {
    const keep = this.phone ? 260 : 480, l = [...this.nodes.values()].filter((n) => n.mesh && n.z > 2);
    if (l.length > keep) { l.sort((a, b) => a.seen - b.seen); for (const n of l.slice(0, l.length - keep)) { if (this.frame - n.seen < 60) break; this.drop(n); n.asked = false; } }
    const p = [...this.pics].filter(([, v]) => v.tex), max = this.phone ? 90 : 200;
    if (p.length > max) { p.sort((a, b) => a[1].seen - b[1].seen); for (const [k, v] of p.slice(0, p.length - max)) if (this.frame - v.seen > 60) { v.tex!.dispose(); this.pics.delete(k); } }
  }
  dispose() { this.stop.abort();
    this.dead = true;
    for (const k of this.workers) k.terminate();
    for (const n of this.nodes.values()) this.drop(n);
    for (const p of this.pics.values()) p.tex?.dispose();
    this.map.dispose(); this.night?.dispose(); this.white.dispose();
  }
}

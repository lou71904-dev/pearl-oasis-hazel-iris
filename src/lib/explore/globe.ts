/** A whole world you can fall into: a quadtree of ground squares that sharpen as you come close, drawn around the camera so nothing shakes. */
import * as THREE from "three";
import { drop, grab } from "./files";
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

type Node = { key: string; z: number; x: number; y: number; c: D3; r: number; size: number; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null; asked: boolean; seen: number; kids: Node[] | null; lo: number; hi: number; /** the last time the ground under it changed */ since: number; /** last frame it was the level of detail in use here, on screen or not */ cut: number; /** drawn as finer squares right now */ split: boolean };
type Pic = { tries?: number; tex: THREE.Texture | null; /** waiting, loading, here, or not there */ state: 0 | 1 | 2 | 3; seen: number; p: number };

const VERT = /* glsl */ `
  attribute vec4 pos4, up4; uniform float uEx; uniform vec4 uRect; varying vec3 vP, vUp, vQ; varying vec2 vUv, vG; varying float vH; uniform vec3 uOff;
  void main(){
    vec3 p = pos4.xyz + up4.xyz * pos4.w * (uEx - 1.0); vUp = up4.xyz; vQ = uOff + pos4.xyz; vUv = uv; vG = uRect.xy + uv * uRect.zw; vH = pos4.w;
    vec4 w = modelMatrix * vec4(p, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uMap, uTile, uSlope, uNight; uniform vec4 uTileR; uniform sampler2D uWas; uniform vec4 uWasR; uniform float uNew; uniform float uHasTile, uEx, uLook, uLo, uHi, uClose, uTime, uKind, uGrid, uBright; uniform vec3 uDust, uRock;
  varying vec3 vP, vUp, vQ; varying vec2 vUv, vG; varying float vH; uniform float uSoil, uGain;
  ${AIR}
  // Soil grain: one gravel picture that repeats within 64 m, so it lines up from one square to the next.
  uniform sampler2D uGrit;
  // Laid flat on whichever axis the land here faces most.
  uniform float uAxis;
  vec2 flat2(vec3 p){ return uAxis < .5 ? p.zy : uAxis < 1.5 ? p.xz : p.xy; }
  vec3 lean(vec4 g){ vec2 q = g.rg - .5; return uAxis < .5 ? vec3(0., q.y, q.x) : uAxis < 1.5 ? vec3(q.x, 0., q.y) : vec3(q.x, q.y, 0.); }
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
    vec2 g1 = dFdx(vG), g2 = dFdy(vG); vec3 alb = uHasTile < 1.0 ? pow(textureGrad(uMap, g, g1, g2).rgb, vec3(2.2)) * uGain : vec3(0.0);
if (uHasTile > 0.0) {
      vec3 ph = texture2D(uTile, uTileR.xy + vUv * uTileR.zw).rgb;
      if (uNew < 1.0) ph = mix(texture2D(uWas, uWasR.xy + vUv * uWasR.zw).rgb, ph, uNew);
      alb = mix(alb, pow(ph, vec3(2.2)) * uBright, uHasTile);
    }
    float var = (s.b - 0.5) * 2.0, steep = 1.0 - n.z, dist = length(vP);
    if (uKind > 1.5) {   // the Sun
      float a = ns(vG * vec2(900., 450.) + uTime * .05), b = ns(vG * vec2(260., 130.) - uTime * .02);
      vec3 c = mix(vec3(1.0, .22, .02), vec3(1.0, .86, .42), clamp(dot(alb, vec3(.4)) * 1.15 + (a - .5) * .35 + (b - .5) * .3 + var * .25, 0., 1.));
      float mu = max(dot(up, V), 0.0); gl_FragColor = vec4(tone(c * c * (.18 + 1.15 * mu)), 1.0); return;
    }
    if (uKind < 0.5 && uSoil > 0.5 && dist < 600.0) {
      vec2 gp = flat2(vQ); float k = 1.0 - smoothstep(150.0, 600.0, dist), kb = 1.0 - smoothstep(50.0, 200.0, dist), k2 = 1.0 - smoothstep(25.0, 90.0, dist);
      vec4 a = texture2D(uGrit, gp / 32.0), b = texture2D(uGrit, gp.yx / 8.0), c = k2 > 0.0 ? texture2D(uGrit, gp / 2.0) : vec4(.5);
      vec3 q = lean(a) * .5 * k + lean(b.grba) * .8 * kb + lean(c) * 1.5 * k2; q -= N * dot(q, N);
      N = normalize(N + q); alb *= 1.0 + (a.b - .5) * .55 * k + (b.b - .5) * .6 * kb + (c.b - .5) * 1.0 * k2;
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
    vec3 c = alb * shade * (sunC * lit * 1.75 + sky * (0.42 + 0.5 * dot(N, up)) + vec3(0.016, 0.020, 0.032) + (uHk > 0.0 ? uAirCol * 0.045 * day : vec3(0.0)));
    #ifdef CITY
      c += pow(texture2D(uNight, g).rgb, vec3(1.6)) * vec3(1.0, .82, .5) * (1.0 - day) * 1.6;
      float water = smoothstep(1.0, -40.0, vH) * (1.0 - uLook); vec3 H2 = normalize(uSun + V); c = mix(c, c * .75 + vec3(1.0, .93, .8) * pow(max(dot(up, H2), 0.0), 160.0) * 1.6 * day, water);
    #endif
    if (uGrid > 0.5) { vec2 gl = abs(fract(vG * vec2(36., 18.) + .5) - .5) / fwidth(vG * vec2(36., 18.)); c = mix(c, vec3(1.0, .72, .3), (1.0 - min(min(gl.x, gl.y), 1.0)) * .35); }
    // On a gas giant the haze belongs to the planet, not to each cloud top.
    vec4 a = air(-V, (uKind > 0.5 ? dist + vH / max(dot(up, V), 0.2) : dist) * 0.001, dist < 3000.0 ? 1 : dist < 60000.0 ? 3 : 6);
    c = c * (1.0 - a.a) + a.rgb;
    gl_FragColor = vec4(tone(c), 1.0);
  }`;

let gritTex: THREE.Texture | null = null;
/** Sand, grains and pebbles on a tile that repeats. Red and green lean the light, blue is light and dark. */
const gritPicture = () => {
  if (gritTex) return gritTex;
  const S = 256, H = new Float32Array(S * S), tone = new Float32Array(S * S);
  let q = 7; const rnd = () => ((q = (q * 16807) % 2147483647) / 2147483647);
  for (const [n, a] of [[4, 0.5], [8, 0.42], [16, 0.32], [32, 0.24], [64, 0.2], [128, 0.16]] as const) {
    const g = Float32Array.from({ length: n * n }, rnd), k = n / S;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x * k, v = y * k, i = Math.floor(u), j = Math.floor(v); let f = u - i, t = v - j; f = f * f * (3 - 2 * f); t = t * t * (3 - 2 * t); const at = (p: number, o: number) => g[(o % n) * n + (p % n)]!, w = (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - t) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * t - 0.5; H[y * S + x]! += (w * a * 26) / Math.sqrt(n); tone[y * S + x]! += w * a; }
  }
  for (let i = 0; i < 420; i++) {
    const cx = rnd() * S, cy = rnd() * S, r = 1.3 + 5.5 * rnd() ** 5, dark = (rnd() - 0.6) * 0.5, e = 0.7 + rnd() * 0.6, R = Math.ceil(r * 1.5);
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const d = Math.hypot(x * e, y / e) / r; if (d >= 1) continue; const p = ((Math.floor(cy + y) + S) % S) * S + ((Math.floor(cx + x) + S) % S), b = Math.sqrt(1 - d * d); H[p]! += b * r * 0.55; tone[p]! += dark * Math.min(1, b * 2); }
  }
  const o = new Uint8Array(S * S * 4), c = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const p = y * S + x, h = (a: number, b: number) => H[((b + S) % S) * S + ((a + S) % S)]!; o[p * 4] = c(127.5 - (h(x + 1, y) - h(x - 1, y)) * 46); o[p * 4 + 1] = c(127.5 - (h(x, y + 1) - h(x, y - 1)) * 46); o[p * 4 + 2] = c(127.5 + tone[p]! * 150); o[p * 4 + 3] = 255; }
  const t = new THREE.DataTexture(o, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 2; t.needsUpdate = true; return (gritTex = t);
};
const blank = (r: number, g: number, b: number) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return t; };
/** Load a picture without stopping the screen while it opens. */
export const picture = async (url: string, signal?: AbortSignal): Promise<THREE.Texture> => {
  if (typeof createImageBitmap === "undefined") return new THREE.TextureLoader().loadAsync(url);
  const b = await grab(url);
  if (signal?.aborted) throw new Error("closed");
  const t = new THREE.Texture(await createImageBitmap(b, { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" }) as unknown as HTMLImageElement);
  drop(url); t.flipY = false; t.needsUpdate = true; return t;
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
    this.shared = { uGrit: { value: gritPicture() }, uMap: { value: this.map }, uNight: { value: this.white }, uEx: { value: 1 }, uLook: { value: 0 }, uLo: { value: w.span[0] }, uHi: { value: w.span[1] }, uTime: { value: 0 }, uKind: { value: w.kind === "star" ? 2 : w.kind === "gas" ? 1 : 0 }, uGrid: { value: 0 }, uGain: { value: w.gain ?? 1 }, uBright: { value: (w.live?.bright ?? 1) * (w.gain ?? 1) }, uDust: { value: new THREE.Vector3(...(w.dust ?? [1.12, 1.1, 1.06])) }, uRock: { value: new THREE.Vector3(...(w.rock ?? [0.7, 0.68, 0.7])) }, ...this.air };
    this.roots = [this.node(0, 0, 0), this.node(0, 1, 0)];
    const n = Math.min(phone ? 4 : 6, Math.max(2, (navigator.hardwareConcurrency || 4) - 2));
    for (let i = 0; i < n; i++) {
      const k = new Worker(new URL("./terrain.worker.ts", import.meta.url), { type: "module" });
      k.onmessage = (e) => { if (this.dead) return; if (e.data.t === "loaded") { this.fileCb.get(e.data.id)?.(e.data.data); this.fileCb.delete(e.data.id); } else if (e.data.t === "route") { this.routeCb.get(e.data.id)?.(e.data.route); this.routeCb.delete(e.data.id); } else { this.load[i]!--; this.take(e.data); this.pump(); } };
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
    await Promise.all([tex(`${w.id}-s.webp`).then(wear), w.s ? whole(w.s, `${w.id}-hs.webp`) : null]);
    this.sharp = Promise.all([tex(`${w.map ?? w.id}.webp`).then(wear), w.h ? whole(w.h, `${w.id}-h.webp`) : null]).then(() => {}, () => {});
    void (async () => {
      const wait = () => new Promise((r) => setTimeout(r, 250));
      await this.sharp;
      if (this.dead) return;
      if (w.id === "earth" && !this.dead) this.shared.uNight!.value = this.night = await tex("earth-night.webp");
      if (!big) return;
      // The biggest picture only when you are close enough to see it, and NASA's own are not coming in.
      while (!this.dead && (this.alt > w.R * 0.5 || (this.live && this.tiles.got > 0) || (!!w.live && this.live && this.tiles.bad < 8))) await wait();
      if (!this.dead) wear(await tex(`${w.id}-8k.webp`));
    })().catch(() => {});
  }
  /** Done when the full colour map and the full heights are in. */
  sharp: Promise<void> = Promise.resolve();
  /** The big files a world opens with. */
  static files(w: World, base: string) { return [`${w.id}-s.webp`, w.s && `${w.id}-hs.webp`, `${w.map ?? w.id}.webp`, w.h && `${w.id}-h.webp`].filter((x): x is string => !!x).map((x) => base + x); }
  /** What the view in front of you still lacks: squares of ground, and photos. */
  left = 1; leftPics = 0; /** the same for the ground behind you */ leftRound = 0;
  /** Above 1, draws coarser ground. For machines that cannot keep up. */
  ease = 1;
  /** Height above the average surface, kept up to date by update(). */
  alt = 1e12;
  private fileCb = new Map<number, (d: Uint16Array | null) => void>(); private fileId = 0; private stop = new AbortController();
  private file(url: string, w: number, h: number): Promise<Uint16Array> {
    if (typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined") return pixels(url).then((p) => unpack(p, w, h));
    const id = ++this.fileId; return grab(url).then((blob) => new Promise((ok, no) => { drop(url); if (this.dead) return no(new Error("closed")); this.fileCb.set(id, (d) => (d ? ok(d) : no(new Error(url)))); this.workers[id % this.workers.length]!.postMessage({ t: "load", id, blob, w, h }); }));
  }
  private sites = new Set<string>();
  /** Bring in the close-up ground for a place, if there is one. */
  async near(base: string, lon: number, lat: number) {
    await Promise.all((this.w.sites ?? []).map(async (s) => {
      const dw = s.w / s.ppd, dh = s.h / s.ppd;
      if (this.sites.has(s.id) || lon < s.lon - 0.5 || lon > s.lon + dw + 0.5 || lat > s.lat + 0.5 || lat < s.lat - dh - 0.5) return;
      this.sites.add(s.id);
      await this.addGrid(`${base}sites/${this.w.id}-${s.id}.webp`, { ...s, d: 1 / s.ppd, wrap: false }).catch(() => this.sites.delete(s.id));
      this.redo(s.lon, s.lat, dw, dh);
    }));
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
      if (a < lon + dw && a + d > lon && b > lat - dh && b - d < lat) { n.asked = false; n.since = this.gen; if (n.mesh) n.mesh.userData.old = true; else this.guess(n); }
    }
  }
  height(lon: number, lat: number, step = 0.5) { return heightAt(this.ground, lon, lat, step) * this.ex; }
  /** How finely the ground here is drawn right now. */
  fine(lon: number, lat: number) { let n: Node | undefined = this.roots[lon < 0 ? 0 : 1], z = 0; while (n) { if (n.mesh && this.frame - n.cut < 2) z = n.z; if (!n.kids) break; const d: number = 180 / 2 ** (n.z + 1), i: number = Math.floor((lon + 180) / d) - n.x * 2, j: number = Math.floor((90 - lat) / d) - n.y * 2; n = n.kids[(i > 0 ? 1 : 0) + (j > 0 ? 2 : 0)]; } return z; }
  /** The height of the ground exactly as it is drawn right now, so wheels and rocks sit on what you see. */
  surface(lon: number, lat: number): number {
    let n: Node | undefined = this.roots[lon < 0 ? 0 : 1], best: Node | null = null;
    while (n) {
      // The level in use here, whether or not the camera happens to face it. Otherwise turning round would move the ground.
      if (n.mesh && this.frame - n.cut < 2) best = n;
      if (!n.kids) break;
      const d: number = 180 / 2 ** (n.z + 1), i: number = Math.floor((lon + 180) / d) - n.x * 2, j: number = Math.floor((90 - lat) / d) - n.y * 2;
      n = n.kids[(i > 0 ? 1 : 0) + (j > 0 ? 2 : 0)];
    }
    if (!best) return this.height(lon, lat);
    const d = 180 / 2 ** best.z, S = 33, p = (best.mesh!.geometry.attributes.pos4 as THREE.BufferAttribute).array, c = best.mesh!.userData.c as D3;
    const x = Math.min(31.9999, Math.max(0, ((lon + 180) / d - best.x) * 32)), y = Math.min(31.9999, Math.max(0, ((90 - lat) / d - best.y) * 32)), i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, A = (j * S + i) * 4, B = A + S * 4, w = u + v <= 1;
    // The same two triangles the screen draws.
    const at = (k: number) => (w ? p[A + k]! * (1 - u - v) + p[A + 4 + k]! * u + p[B + k]! * v : p[B + 4 + k]! * (u + v - 1) + p[A + 4 + k]! * (1 - v) + p[B + k]! * (1 - u));
    return Math.hypot(at(0) + c[0], at(1) + c[1], at(2) + c[2]) - this.w.R + at(3) * (this.ex - 1);
  }
  route(a: LonLat, b: LonLat, how: How) { const id = Math.random(); return new Promise<Route>((res) => { this.routeCb.set(id, res); this.workers[0]!.postMessage({ t: "route", id, a, b, how }); }); }

  private node(z: number, x: number, y: number): Node {
    const key = `${z}/${x}/${y}`, old = this.nodes.get(key);
    if (old) return old;
    const d = 180 / 2 ** z, u = dirOf(-180 + (x + 0.5) * d, 90 - (y + 0.5) * d), R = this.w.R, size = d * RAD * R;
    const n: Node = { key, z, x, y, c: [u[0] * R, u[1] * R, u[2] * R], r: size * 0.72, size, mesh: null, asked: false, seen: 0, kids: null, lo: 0, hi: 0, since: this.gen, cut: -9, split: false };
    this.guess(n);
    this.nodes.set(key, n);
    return n;
  }
  /** Roughly where a square will be before it is built, so we can tell whether you will see it. */
  private guess(n: Node) {
    const d = 180 / 2 ** n.z, lon = -180 + (n.x + 0.5) * d, lat = 90 - (n.y + 0.5) * d, u = dirOf(lon, lat), h = n.z > 3 ? heightAt(this.ground, lon, lat, n.size / 4) : 0, r = this.w.R + h;
    n.c = [u[0] * r, u[1] * r, u[2] * r]; n.r = n.size * 0.86; n.lo = n.hi = h;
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
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = this.phone ? 1 : 2; t.flipY = false;
    t.offset.set(0, 0);
    t.needsUpdate = true;
    const d = 180 / 2 ** n.z, mat = this.mat.clone();
    mat.uniforms = { ...this.shared, uSlope: { value: t }, uTile: { value: this.white }, uTileR: { value: new THREE.Vector4(0, 0, 1, 1) }, uHasTile: { value: 0 }, uWas: { value: this.white }, uWasR: { value: new THREE.Vector4(0, 0, 1, 1) }, uNew: { value: 1 }, uOff: { value: new THREE.Vector3(...m.c.map((v) => ((v % 64) + 64) % 64)) }, uAxis: { value: ((q) => (q[0]! > q[1]! && q[0]! > q[2]! ? 0 : q[1]! > q[2]! ? 1 : 2))(m.c.map(Math.abs)) }, uSoil: { value: d * RAD * this.w.R < 5000 ? 1 : 0 }, uClose: { value: Math.min(1, Math.max(0, (n.z - 5) / 5)) }, uRect: { value: new THREE.Vector4((n.x * d) / 360, 1 - ((n.y + 1) * d) / 180, d / 360, d / 180) } };
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false;
    mesh.userData.c = m.c; mesh.userData.born = this.frame;
    if (n.mesh) this.drop(n);
    n.mesh = mesh; n.c = m.c; n.r = m.r; n.lo = m.lo; n.hi = m.hi;
    // Built from heights that have since been replaced: fine to show for now, but it must be made again.
    if (m.gen < n.since) mesh.userData.old = true;
    this.scene.add(mesh);
  }
  private drop(n: Node) { const m = n.mesh; if (!m) return; m.removeFromParent(); m.geometry.deleteAttribute("uv"); m.geometry.setIndex(null); m.geometry.dispose(); (m.material.uniforms.uSlope!.value as THREE.Texture).dispose(); m.material.dispose(); n.mesh = null; }

  /** Real pictures from NASA's public map service, square for square with the ground. */
  private picture(n: Node, p: number, show: boolean, view = true) {
    const L = this.w.live, u = show ? n.mesh!.material.uniforms : null;
    if (!L || !this.live || this.look || this.tiles.bad >= 8) { if (u) u.uHasTile!.value = 0; return; }
    const get = (z: number) => { const s = 2 ** (n.z - z), key = `${z}/${Math.floor(n.y / s)}/${Math.floor(n.x / s)}`; let q = this.pics.get(key); if (!q) this.pics.set(key, (q = { tex: null, state: 0, seen: 0, p: 0 })); return q; };
    const want = (q: Pic, k: number) => { q.seen = this.frame; if (!q.state) q.p = Math.max(q.p, k); };
    let z = Math.min(n.z, L.z), use: Pic | null = null, top = -1;
    for (; z >= 2; z--) {
      const q = get(z);
      if (q.state === 3) continue;
      if (top < 0) { top = z; want(q, p); if (show && view && q.state < 2) this.leftPics++; }
      if (q.tex) { use = q; q.seen = this.frame; if (u) {
        const d = n.mesh!.userData, on = this.frame - (d.shown ?? -9) < 3;
        if (u.uTile!.value !== q.tex) {
          const f = 1 / 2 ** (n.z - z);
          // Fade only what you are already looking at. Ground that is just coming into view arrives finished.
          if (d.photo && on) { u.uWas!.value = u.uTile!.value; u.uWasR!.value.copy(u.uTileR!.value); u.uNew!.value = 0; } else u.uNew!.value = 1;
          d.photo = true; u.uTile!.value = q.tex; u.uTileR!.value.set((n.x * f) % 1, 1 - ((n.y * f) % 1) - f, f, f);
        }
        if (!on) { u.uNew!.value = 1; u.uHasTile!.value = 1; }
        u.uNew!.value = Math.min(1, u.uNew!.value + 0.05);
        if (u.uNew!.value >= 1) u.uWas!.value = this.white;
      } break; }
    }
    // Nothing here yet: one wide picture covers this square and dozens round it, so that comes first.
    if (!use && top > 4) want(get(Math.max(2, top - 3)), p * 30);
    if (u) u.uHasTile!.value = use ? Math.min(1, u.uHasTile!.value + 0.06) : 0;
  }
  /** Hand waiting squares to whichever builder is free. Runs every frame and again each time one is finished, so a slow screen never starves them. */
  private pump() {
    while (this.want.length) {
      let k = 0;
      for (let i = 1; i < this.load.length; i++) if (this.load[i]! < this.load[k]!) k = i;
      if (this.load[k]! >= 3) return;
      const { n } = this.want.shift()!;
      if (n.asked) continue;
      n.asked = true; this.load[k]!++;
      this.workers[k]!.postMessage({ t: "chunk", key: n.key, gen: this.gen, z: n.z, x: n.x, y: n.y });
    }
  }
  private queue: [string, Pic][] = [];
  private more() { const max = this.phone ? 10 : 16; while (this.picQ < max && this.queue.length) { const [k, q] = this.queue.shift()!; if (!q.state) this.fetchPic(k, q); } }
  /** Send for the pictures that matter most right now. */
  private order() {
    this.queue = this.tiles.bad < 8 ? [...this.pics].filter(([, q]) => !q.state && q.p > 0).sort((a, b) => b[1].p - a[1].p) : [];
    this.more();
    for (const [k, q] of this.pics) if (!q.state) { if (q.seen < this.frame) this.pics.delete(k); else q.p = 0; }
  }
  private fetchPic(key: string, p: Pic) {
    this.picQ++; p.state = 1;
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.src = this.w.live!.url.replace("{k}", key);
    // Open it off to the side, so its arrival never stalls the picture.
    im.decode().then(() => { this.picQ--; if (this.dead) return; this.more(); const t = new THREE.Texture(im); t.anisotropy = this.phone ? 2 : 4; t.needsUpdate = true; p.tex = t; p.state = 2; this.tiles.got++; this.tiles.bad = 0; }, () => { this.picQ--;
      // Their server is often just busy. Ask twice more before giving up on a photo.
      p.tries = (p.tries ?? 0) + 1; if (p.tries < 3) { p.state = 1; setTimeout(() => { if (p.state === 1) p.state = 0; }, 900 * p.tries); if (!this.dead) this.more(); return; }
      p.state = 3; if (!this.tiles.got) this.tiles.bad++; if (!this.dead) this.more(); });
  }

  /**
   * Draw what this camera sees. `next` is where the camera is heading: its ground is built on the way, so it is there when you arrive.
   */
  update(cam: D3, camera: THREE.PerspectiveCamera, dt: number, next?: { cam: D3; camera: THREE.PerspectiveCamera } | null) {
    this.frame++; this.alt = Math.hypot(...cam) - this.w.R;
    const R = this.w.R, d = Math.hypot(...cam), low = R + Math.min(0, this.w.span[0]) * this.ex, sees = Math.sqrt(Math.max(0, d * d - low * low)) + Math.sqrt(Math.max(0, (R + this.w.span[1] * this.ex) ** 2 - low * low));
    this.shared.uEx!.value = this.ex; this.shared.uLook!.value = this.look; this.shared.uGrid!.value = this.gridOn ? 1 : 0; (this.shared.uTime!.value as number) += dt;
    this.shared.uTime!.value = (this.shared.uTime!.value as number);
    for (const c of this.scene.children) if (c.userData.c) c.visible = false;
    this.want.length = 0;
    // On the way somewhere the ground rushes by, so its fine detail can wait for where you will stop.
    this.left = this.leftRound = 0;
    // Near the ground you can turn on the spot, so all of it is kept ready, not just the part ahead.
    const around = this.w.kind === "rock" && Math.hypot(...cam) - R < R * 0.12;
    this.scan(cam, camera, (this.phone ? 0.52 : 0.42) * this.ease * (next ? 1.7 : 1), sees, 1, true, around && !next);
    if (next) { const l = Math.hypot(...next.cam); this.scan(next.cam, next.camera, this.phone ? 0.52 : 0.42, Math.sqrt(Math.max(0, l * l - low * low)) + Math.sqrt(Math.max(0, (R + this.w.span[1] * this.ex) ** 2 - low * low)), 2, false); }
    this.want.sort((a, b) => b.p - a.p);
    this.pump();
    this.busy = this.want.length + this.load.reduce((a, b) => a + b, 0);
    this.order();
    if (this.frame % 90 === 0) this.tidy();
  }
  private over(c: D3) { const l = Math.hypot(...c); return l - this.w.R - heightAt(this.ground, Math.atan2(c[0], c[2]) / RAD, Math.asin(c[1] / l) / RAD, 200); }
  private scan(cam: D3, camera: THREE.PerspectiveCamera, K: number, sees: number, rush: number, show: boolean, around = false) {
    this.frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const rel = (n: Node): D3 => [n.c[0] - cam[0], n.c[1] - cam[1], n.c[2] - cam[2]], list: [Node, number, boolean][] = [];
    /** 0 over the horizon, 1 there but out of view, 2 in view. */
    const seen = (n: Node): 0 | 1 | 2 => {
      const c = rel(n), r = n.r + Math.max(Math.abs(n.lo), Math.abs(n.hi)) * (this.ex - 1), l = Math.hypot(...c);
      if (l - r > sees) return 0;
      this.sphere.center.set(...c); this.sphere.radius = r * 1.02;
      return this.frustum.intersectsSphere(this.sphere) ? 2 : 1;
    };
    // Wide squares first: they fill the view while the fine ones are made.
    const ask = (n: Node, p: number) => { if (!n.asked) this.want.push({ n, p: Math.min(p, 40) * rush * 1.5 ** -n.z }); };
    const missing = (n: Node) => !n.mesh || !!n.mesh.userData.old;
    // Standing on the ground you see distant land nearly edge-on, where extra detail would be lost.
    const low = Math.hypot(...cam) - this.w.R < this.w.span[1] + 3000 && this.w.kind === "rock" && this.over(cam) < 3000;
    /** True when this square can be shown, by itself or by the finer ones inside it. */
    const visit = (n: Node, view: boolean): boolean => {
      n.seen = this.frame;
      const c = rel(n), near = Math.max(Math.hypot(...c) - n.size * 0.52, n.size * 0.02), p = n.size / near, edge = (low ? K * Math.min(1.6, Math.max(1, 0.55 + near / 700)) : K) * (n.split ? 0.86 : 1), deeper = p > edge && n.z < this.maxZ, rank = view ? 1 : 0.06;
      // A little give between splitting and joining, so a square on the line does not flip back and forth.
      if (show) n.split = deeper;
      // Only every other level is built on the way down. That halves the wait for the finest one.
      if ((!deeper || n.z < 3 || n.z % 2 === 0) && missing(n)) ask(n, p * (n.mesh ? 1 : 4) * rank);
      if (show && !deeper && missing(n)) { if (view) this.left++; else this.leftRound++; }
      if (deeper) {
        n.kids ??= [0, 1, 2, 3].map((i) => this.node(n.z + 1, n.x * 2 + (i & 1), n.y * 2 + (i >> 1)));
        const from = list.length; let ok = true;
        for (const k of n.kids) {
          k.seen = this.frame;
          const v = seen(k);
          // Ground behind you is kept ready too, but only what you can see decides what is drawn.
          if (v === 2 || (v && around)) { if (!visit(k, view && v === 2) && (v === 2 || !view)) ok = false; } else if (missing(k) && (k.z % 2 === 0 || k.size / near < K * 2)) ask(k, Math.min(p, 8) * 0.012);
        }
        if (ok) return true;
        list.length = from;
      }
      // Send for the photos of where you are heading now, not when you get there.
      if (!show && !deeper) this.picture(n, p * 3, false);
      if (n.mesh) { list.push([n, p, view]); return true; }
      if (!deeper && n.kids?.every((k) => k.mesh)) { for (const k of n.kids) { const v = seen(k); if (v === 2 || (v && around)) { k.seen = this.frame; list.push([k, p, view && v === 2]); } } return true; }
      return false;
    };
    for (const r of this.roots) visit(r, true);
    if (show) this.leftPics = 0;
    if (show) for (const [n, p, view] of list) {
      const m = n.mesh!, c = m.userData.c as D3;
      n.seen = n.cut = this.frame;
      if (!view) { this.picture(n, p * 0.05, true, false); continue; }
      m.visible = true;
      m.matrix.makeTranslation(c[0] - cam[0], c[1] - cam[1], c[2] - cam[2]);
      m.matrixWorldNeedsUpdate = true;
      this.picture(n, p, true);
      m.userData.shown = this.frame;
    }
  }
  private tidy() {
    const keep = this.phone ? 480 : 850, l = [...this.nodes.values()].filter((n) => n.mesh && n.z > 2);
    if (l.length > keep) { l.sort((a, b) => a.seen - b.seen); for (const n of l.slice(0, l.length - keep)) { if (this.frame - n.seen < 60) break; this.drop(n); n.asked = false; } }
    const p = [...this.pics].filter(([, v]) => v.tex), max = this.phone ? 160 : 320;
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

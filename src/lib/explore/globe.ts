/**
 * A whole world you can fall into. The ground is one unbroken sheet: square rings nested round you, each twice as wide and half as fine as the one inside it.
 * The widest ring always wraps the planet, so there is ground everywhere from the first moment, and turning your head never needs anything new.
 * Nothing is streamed: shapes and surface are worked out here, with the world's map only as a guide for colour.
 */
import * as THREE from "three";
import { device } from "./lite";
import { SITES } from "./sites";
import { BAKE } from "./bake";
import { drop, grab } from "./files";
import { type Look, lookOf } from "./looks";
import type { RingMsg } from "./terrain.worker";
import { type Grid, type Ground, heightAt, lay, unpack, wet } from "./height";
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


/** Where a ring starts and finishes melting into the next one, as a share of its half width. */
const MELT0 = 0.6, MELT1 = 0.87, RIM0 = 0.9, RIM1 = 0.97, PERIOD = 16384;
const VERT = /* glsl */ `
  attribute vec4 pos4, to4; uniform float uEx, uExt, uFade, uTop, uTN; uniform vec3 uOrg; uniform vec2 uRel, uTile0; uniform vec4 uCo;
  varying vec3 vP, vUp; varying vec2 vS, vSC, vT; varying float vH, vK;
  void main(){
    vec2 rel = uRel + (uv - 0.5) * uExt; float c = max(abs(rel.x), abs(rel.y)) / (uExt * 0.5), e = max(abs(uv.x - 0.5), abs(uv.y - 0.5)) * 2.0;
    float k = max(max(smoothstep(${MELT0}, ${MELT1}, c), smoothstep(${RIM0}, ${RIM1}, e)), 1.0 - uFade) * (1.0 - uTop);
    vec4 q = mix(pos4, to4, k); vUp = normalize(uOrg + q.xyz); vH = q.w; vK = k;
    vS = (uv * uTN + 0.5) / (uTN + 1.0); vSC = (uv * uCo.x + uCo.yz) * uTN / (uTN + 1.0) + 0.5 / (uTN + 1.0); vT = uTile0 + uv * uExt;
    vec4 w = modelMatrix * vec4(q.xyz + vUp * q.w * (uEx - 1.0), 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uMap, uSlope, uCoarse, uNight, uSoil, uCrag; uniform vec3 uAE, uAU, uNear, uRockC, uSeaC, uSkyC; uniform float uEx, uLook, uLo, uHi, uTime, uKind, uGrid, uGain, uPaint, uStrata, uRipple, uFlat, uRough, uVivid;
  #ifdef CITY
  uniform vec4 uSite; uniform vec3 uSiteCol;
  #endif
  varying vec3 vP, vUp; varying vec2 vS, vSC, vT; varying float vH, vK;
  ${AIR}
  ${TONE}
  vec3 ramp(float t){ t = clamp(t, 0.0, 1.0);
    vec3 a = vec3(.09,.12,.36), b = vec3(.10,.42,.62), c = vec3(.30,.62,.42), d = vec3(.88,.78,.38), e = vec3(.80,.38,.18), f = vec3(.97,.94,.92);
    return t < .2 ? mix(a,b,t*5.) : t < .4 ? mix(b,c,(t-.2)*5.) : t < .6 ? mix(c,d,(t-.4)*5.) : t < .8 ? mix(d,e,(t-.6)*5.) : mix(e,f,(t-.8)*5.); }
  // Two sizes of the same picture, chosen by how far away the ground is, so there is always something to see and never a blur.
  float s0, s1, sf;
  vec4 two(sampler2D t, vec2 p, vec2 a, vec2 b){ return mix(textureGrad(t, p / s0, a / s0, b / s0), textureGrad(t, p.yx / s1 + .37, a.yx / s1, b.yx / s1).grba, sf); }
  void main(){
    vec3 up = normalize(vUp), V = normalize(-vP), E = normalize(uAE - (dot(uAE, up) / (1.0 + dot(uAU, up))) * (uAU + up)), Nn = cross(up, E);
    vec4 s = mix(texture2D(uSlope, vS), texture2D(uCoarse, vSC), vK); vec3 n = vec3((s.rg - 0.5) * 2.0, 0.0); n.z = sqrt(max(0.02, 1.0 - dot(n.xy, n.xy))); n.xy *= uEx; n = normalize(n);
    float dist = length(vP), var = (s.b - 0.5) * 2.0, steep = 1.0 - n.z, day = smoothstep(-0.10, 0.12, dot(up, uSun));
    // The sheet is made of flat pieces that dip under the true curve. Take that out before working out the haze, or it shows as a grid.
    float haze = dist - (1.0 - length(vUp)) * uRk * 1000.0 / max(dot(up, V), 0.15);
    // Where this is on the world's map. Longitude wraps, so the sampler is told the true step.
    vec2 g = vec2(atan(up.x, up.z) * 0.15915494 + 0.5, asin(clamp(up.y, -1.0, 1.0)) * 0.31830989 + 0.5), g1 = dFdx(g), g2 = dFdy(g); g1.x -= floor(g1.x + .5); g2.x -= floor(g2.x + .5);
    vec3 map = pow(textureGrad(uMap, g, g1, g2).rgb, vec3(2.2)) * uGain; { float l0 = dot(map, vec3(.3, .55, .15)); map = max(mix(vec3(l0), map, 1.0 + uVivid), 0.0) * mix(1.0, clamp(l0 / .22, .35, 1.6), uVivid); } vec3 alb = map;
    float x = clamp(log2(max(dist * (uKind > .5 ? .03 : 1.0), 1.0) * .17) * .5, 0.0, 5.999), i0 = floor(x); sf = smoothstep(.15, .85, x - i0); s0 = 2.0 * exp2(2.0 * i0); s1 = s0 * 4.0;
    vec2 t1 = dFdx(vT), t2 = dFdy(vT);
    if (uKind > 1.5) {   // the Sun
      vec4 a = two(uSoil, vT / 64. + uTime * .002, t1 / 64., t2 / 64.), b = texture2D(uSoil, g * vec2(60., 30.) + uTime * .004), d = texture2D(uSoil, g * vec2(18., 9.) - uTime * .002);
      vec3 c = mix(vec3(1.0, .20, .015), vec3(1.0, .84, .40), clamp(dot(alb, vec3(.4)) * 1.1 + (b.b - .5) * .7 + (d.a - .5) * .5 + var * .25, 0., 1.));
      float mu = max(dot(up, V), 0.0); gl_FragColor = vec4(tone(c * c * (.18 + 1.2 * mu)), 1.0); return;
    }
    if (uKind > 0.5) {   // cloud tops
      float cl = clamp(1.0 - dist / (uRk * 900.0), 0.0, 1.0); vec4 a = two(uSoil, vT / 64., t1 / 64., t2 / 64.), b = texture2D(uSoil, g * vec2(26., 40.)) /* from far off the small cloud picture would repeat like wallpaper, so it bows out */, d2 = texture2D(uSoil, g.yx * vec2(90., 60.) + .3);
      float ck = 1.0 - smoothstep(2.5e5, 1.4e6, dist); a = mix(vec4(.5), a, ck); n = normalize(vec3(n.xy * cl + ((b.rg - .5) * .5 + (d2.rg - .5) * .3 + (a.rg - .5) * 2.4) * .5 * cl, n.z)); vec3 N = normalize(E * n.x + Nn * n.y + up * n.z);
      alb *= 1.0 + ((b.b - .5) * .35 + (d2.b - .5) * .2) * cl + var * .16 * cl + (a.b - .5) * .85 * cl;
      // Tall tops in the light, and warm shadow far down between them.
      float top = smoothstep(-.8, 1.0, vH / (uRk * 4.2)); alb *= mix(vec3(1.0), mix(vec3(.50, .36, .30), vec3(1.22), top), cl); { float q = dot(alb, vec3(.3, .55, .15)); alb = mix(vec3(q), alb, 1.0 - .15 * cl); }
      float lit = smoothstep(-0.35, 1.0, dot(N, uSun)) * 1.05 * smoothstep(-0.03, 0.05, dot(up, uSun) + 0.02);
      vec3 c = alb * (exp(-uBeta * uHk * 0.7 / max(dot(up, uSun) + 0.12, 0.05)) * lit * 1.35 + uAirCol * (uBeta * uHk) * 0.3 * day + .012);
      if (uLook > 0.5) c = pow(ramp((vH - uLo) / (uHi - uLo)), vec3(2.2)) * lit * 1.6;
      vec4 a0 = air(-V, (haze + vH / max(dot(up, V), 0.2)) * 0.001, dist < 60000.0 ? 3 : 6); gl_FragColor = vec4(tone(c * (1.0 - a0.a) + a0.rgb), 1.0); return;
    }
    float close = 1.0 - smoothstep(4.0e4, 5.0e5, dist), detail = 1.0 - smoothstep(2.2e4, 1.1e5, dist), dry = smoothstep(.02, .20, s.a);
    // Colour: the map from far away, the real stuff underfoot as you come down to it.
    float lm = dot(map, vec3(.3, .55, .15)), ln = dot(uNear, vec3(.3, .55, .15)); vec3 near = uNear * mix(1.0, clamp(lm / max(ln, .01), .55, 1.7), .55);
    alb = mix(map, near, uPaint * close);
    #ifdef CITY
      { // From orbit the picture is right. On foot it needs grass, soil and sand of its own.
        float under = 1.0 - smoothstep(6.0e3, 9.0e4, dist), dryland = smoothstep(.92, 1.35, map.r / max(map.g, .004)), frost = smoothstep(.42, .7, lm);
        vec4 pa = texture2D(uSoil, vT / 41.0), pb = texture2D(uSoil, vT.yx / 233.0); vec3 grass = mix(vec3(.105, .150, .038), vec3(.215, .215, .075), smoothstep(.35, .65, pa.a * .5 + pb.a * .5)), sand = mix(vec3(.40, .29, .17), vec3(.50, .39, .25), pb.b), g0 = mix(mix(grass, sand, dryland), vec3(.72, .76, .82), frost);
        float sk = 1.0 - smoothstep(uSite.w, uSite.w * 2.4, length(vP - uSite.xyz)); g0 = mix(g0, uSiteCol * mix(.72, 1.3, smoothstep(.3, .7, pa.a * .45 + pb.a * .55)), sk); g0 = mix(g0, vec3(.56, .47, .33) * mix(.85, 1.15, pa.a), (1.0 - smoothstep(1.1, 2.1, vH)) * (1.0 - smoothstep(uSite.w * 2.0, uSite.w * 5.0, length(vP - uSite.xyz)))); alb = mix(alb, g0, under * .9);
      }
    #endif
    alb *= 1.0 + var * mix(0.16, 0.30, close);
    vec4 so = detail > 0.0 ? two(uSoil, vT, t1, t2) : vec4(.5); vec2 lean = (so.rg - .5) * 2.0 * detail; float tn = (so.b - .5) * detail;
    // Bare rock wherever it is too steep for dust to lie.
    float rk = smoothstep(.055, .20, steep + (so.a - .5) * .07 * detail + var * .015) * (.45 + .55 * close) * uRough;
    vec3 soil = alb * (1.0 + tn * 1.35);
    if (rk > 0.003) {
      vec3 rc = mix(alb * .72, uRockC * clamp(lm / max(ln, .01), .6, 1.5), .35 + .4 * close); vec2 w = n.xy * n.xy + 1e-4; w /= w.x + w.y;
      vec2 c1 = vec2(vT.y, vH), d1 = vec2(t1.y, dFdx(vH)), e1 = vec2(t2.y, dFdy(vH)), c2 = vec2(vT.x, vH), d2 = vec2(t1.x, d1.y), e2 = vec2(t2.x, e1.y);
      vec4 cr = detail > 0.0 ? two(uCrag, c1, d1, e1) * w.x + two(uCrag, c2, d2, e2) * w.y : vec4(.5);
      // Layers laid down over ages, one on top of the other.
      float hh = vH + var * 6.0 + (cr.a - .5) * 3.0, band = texture2D(uCrag, vec2(.31, hh / 260.0)).b - .5 + (texture2D(uCrag, vec2(.67, hh / 47.0)).b - .5) * .8 * (1.0 - smoothstep(3000., 14000., dist)) + (texture2D(uCrag, vec2(.11, hh / 9.0)).b - .5) * .6 * (1.0 - smoothstep(250., 1500., dist));
      rc *= 1.0 + uStrata * band * 1.1; rc *= 1.0 + (cr.b - .5) * 1.3 * detail;
      soil = mix(soil, rc, rk); lean = mix(lean, (cr.rg - .5) * 2.4 * detail, rk);
    }
    alb = soil / (1.0 + .95 * soil);
    // Wind ripples in loose sand.
    if (uRipple > 0.0 && dist < 260.0) { vec4 wv = texture2D(uSoil, vT / 128.0); float ph = dot(vT, vec2(.83, .56)) / .72 + wv.a * 9.0 + var * 2.0, fw = fwidth(ph), m = uRipple * (1.0 - rk) * smoothstep(.42, .62, texture2D(uSoil, vT.yx / 512.0).a) * (1.0 - smoothstep(.12, .45, fw)); float q = ph * 6.2831853; lean += vec2(.83, .56) * (cos(q) + .4 * cos(2.0 * q + .8)) * .20 * m; alb *= 1.0 + sin(q) * .07 * m; }
    // Dust pools in the hollows.
    alb *= mix(1.0, 1.10, smoothstep(0.80, 0.95, s.a) * close);
    n = normalize(vec3(n.xy / n.z + lean * 1.25 * mix(1.0, uFlat, smoothstep(2e3, 4e4, dist)), 1.0));
    vec3 N = normalize(E * n.x + Nn * n.y + up * n.z);
    if (uLook > 0.5) alb = pow(ramp((vH - uLo) / (uHi - uLo)), vec3(2.2)) * (0.85 + var * .1 + tn * .4);
    float nl = dot(N, uSun), nv = max(dot(N, V), 0.05), lit;
    // Dusty ground throws light straight back, so a full Moon looks flat and bright to its edge.
    lit = mix(max(nl, 0.0), 1.9 * max(nl, 0.0) / (max(nl, 0.0) + nv + 0.12), 0.45) * smoothstep(-0.03, 0.05, dot(up, uSun) + 0.02);
    float shade = mix(1.0, clamp(s.a * 1.15, 0.45, 1.12), 0.75) * (1.0 + (so.a - .5) * .35 * detail);
    vec3 sky = uHk > 0.0 ? uAirCol * (uBeta * uHk) * 0.55 * day : vec3(0.0);
    vec3 sunC = uHk > 0.0 ? exp(-uBeta * uHk * 0.7 / max(dot(up, uSun) + 0.12, 0.05)) : vec3(1.0);
    vec3 fill = sky * (0.42 + 0.5 * dot(N, up)) + (uHk > 0.0 ? uAirCol * 0.045 * day + vec3(0.016, 0.020, 0.032) : vec3(0.030, 0.034, 0.046) * (.4 + .6 * dot(N, up)) + vec3(.030) * day);
    vec3 c = alb * shade * (sunC * lit * 1.75 + fill);
    #ifdef CITY
      c += pow(texture2D(uNight, g).rgb, vec3(1.6)) * vec3(1.0, .82, .5) * (1.0 - day) * 1.6;
    #endif
    if (dry < 1.0 && uLook < 0.5) {   // sea
      vec4 a = two(uSoil, vT + uTime * vec2(.35, .2), t1, t2), b = texture2D(uSoil, vT / 61.0 - uTime * .006); vec2 wv = ((a.rg - .5) * .30 + (b.rg - .5) * .16) * detail;
      vec3 W = normalize(E * wv.x + Nn * wv.y + up), H2 = normalize(uSun + V); float fr = .03 + .97 * pow(1.0 - max(dot(W, V), 0.0), 5.0);
      vec3 sc = mix(uSeaC, map, .35 * (1.0 - close)) * (sunC * max(dot(W, uSun), 0.0) * 1.6 + sky * .8 + .02) + uSkyC * day * fr + sunC * pow(max(dot(W, H2), 0.0), mix(220.0, 46.0, smoothstep(2e4, 6e5, dist))) * mix(2.4, .30, smoothstep(2e4, 6e5, dist)) * day;
      c = mix(sc, c, dry);
    }
    if (uGrid > 0.5) { vec2 gl = abs(fract(g * vec2(36., 18.) + .5) - .5) / max(abs(g1) + abs(g2), 1e-9) / vec2(36., 18.); c = mix(c, vec3(1.0, .72, .3), (1.0 - min(min(gl.x, gl.y), 1.0)) * .35); }
    vec4 a = air(-V, max(haze, 0.0) * 0.001, dist < 3000.0 ? 1 : dist < 60000.0 ? 3 : 6);
    gl_FragColor = vec4(tone(c * (1.0 - a.a) + a.rgb), 1.0);
  }`;

/** Turn "the sea is 800 m that way" into directions in space. */
const shoreOf = (lon: number, lat: number, [b, m]: readonly [number, number], level: number) => {
  const o = lon * Math.PI / 180, a = lat * Math.PI / 180, E = [Math.cos(o), 0, -Math.sin(o)], N = [-Math.sin(a) * Math.sin(o), Math.cos(a), -Math.sin(a) * Math.cos(o)], s = Math.sin(b * Math.PI / 180), c = Math.cos(b * Math.PI / 180);
  return { to: E.map((e, i) => e * s + N[i]! * c), along: E.map((e, i) => e * c - N[i]! * s), m, lift: level < 8 ? 70 : Math.min(m * .7, level * 7) };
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

type Mat = THREE.ShaderMaterial;
/** One ring of the sheet. */
type Ring = { L: number; cell: number; cx: number; cy: number; o: D3; mesh: THREE.Mesh<THREE.BufferGeometry, Mat>; index: Uint16Array; tex: THREE.DataTexture; has: boolean; ask: [number, number] | null; fade: number; drawn: boolean; hole: string };
/** A full set of rings laid out round one anchor point. */
type Sheet = { id: number; gen: number; U: D3; E: D3; N: D3; rings: Ring[] };
const lin = (c: readonly number[]) => new THREE.Vector3(...(c.map((v) => (v / 255) ** 2.2) as D3));
const smooth = (a: number, b: number, v: number) => { const t = v <= a ? 0 : v >= b ? 1 : (v - a) / (b - a); return t * t * (3 - 2 * t); };

export class Globe {
  readonly scene = new THREE.Scene();
  readonly ground: Ground;
  readonly air = airUniforms();
  readonly how: Look;
  /** Look: 0 as it is, 1 heights. */
  look = 0; ex = 1; gridOn = false;
  busy = 0;
  /** Set while the view is covered: rings appear finished instead of melting in. */
  snap = false;
  /** How many rings the view still lacks. */
  left = 1;
  /** Above 1, draws coarser ground. For machines that cannot keep up. */
  ease = 1;
  /** Height above the average surface, kept up to date by update(). */
  alt = 1e12;
  /** Pictures of cloud, for the sky. */
  readonly skyTex: THREE.DataTexture; /** broken rock, for boulders */ readonly crag: THREE.DataTexture;
  private workers: Worker[] = []; private load: number[] = [];
  private gen = 1; private ids = 0;
  private map: THREE.Texture; private night: THREE.Texture | null = null;
  private white = blank(255, 255, 255);
  shared: Record<string, THREE.IUniform>;
  private routeCb = new Map<number, (r: Route) => void>();
  private cur: Sheet; private next: Sheet | null = null; private spare: Ring[] = [];
  private uvA: THREE.BufferAttribute; private M: number; private Q: number; private c0: number; private top: number;
  private cu = 0; private cv = 0; private was: D3 | null = null; private v = 0; private low = 0;
  private bakes = 0; private baked: () => void = () => {}; private ready: Promise<void>;
  dead = false;

  constructor(readonly w: World, readonly phone: boolean, private maxAniso: number) {
    const gas = w.kind !== "rock", how = (this.how = lookOf(w.id, gas)), cores = navigator.hardwareConcurrency || 4, small = phone || cores <= 4;
    this.ground = { R: w.R, rough: w.rough, craters: w.craters, dunes: w.dunes ?? 0, clouds: gas, seed: w.id.length * 97 + w.id.charCodeAt(0), land: how.land, sea: how.sea, grids: [], flats: (SITES[w.id] ?? []).filter((q) => q.level !== undefined || q.plot).map((q) => q.plot ? { d: dirOf(q.lon, q.lat), r: q.plot, h: undefined, out: q.plot * 4.5 } : ({ d: dirOf(q.lon, q.lat), r: q.wide ?? 900, h: q.level!, out: q.level! < 30 ? 16000 : (q.wide ?? 900) * 3, town: !!q.roads, shore: q.shore && shoreOf(q.lon, q.lat, q.shore, q.level!) })) };
    this.M = small ? 128 : 160; this.Q = phone ? 2 : 3; this.c0 = w.kind === "rock" ? 0.5 : w.kind === "gas" ? 150 : 4000;
    this.top = Math.ceil(Math.log2((2.3 * w.R) / ((this.M / 2) * this.c0)));
    this.map = blank(...(w.tone as [number, number, number]));
    const n = this.M + 1, uv = new Float32Array(n * n * 2); for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++) { uv[k++] = i / this.M; uv[k++] = j / this.M; }
    this.uvA = new THREE.BufferAttribute(uv, 2);
    const a = w.air;
    if (a) { this.air.uHk.value = a.h; this.air.uBeta.value.set(...a.tau).divideScalar(a.h); this.air.uAirCol.value.set(...a.col); this.air.uMie.value = a.mie; }
    this.air.uRk.value = w.R / 1000;
    const baked = () => { const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 128]), 1, 1); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; };
    const pics = { soil: baked(), crag: baked(), sky: baked() }; pics.soil.anisotropy = Math.min(phone ? 2 : 8, maxAniso); pics.crag.anisotropy = 2; this.skyTex = pics.sky; this.crag = pics.crag;
    this.shared = { uSoil: { value: pics.soil }, uCrag: { value: pics.crag }, uMap: { value: this.map }, uNight: { value: this.white }, uEx: { value: 1 }, uLook: { value: 0 }, uLo: { value: w.span[0] }, uHi: { value: w.span[1] }, uTime: { value: 0 }, uKind: { value: w.kind === "star" ? 2 : w.kind === "gas" ? 1 : 0 }, uGrid: { value: 0 }, uGain: { value: w.gain ?? 1 }, uNear: { value: lin(how.near) }, uRockC: { value: lin(how.crag) }, uSeaC: { value: lin(how.seaCol ?? [20, 30, 50]) }, uSkyC: { value: lin(w.id === "titan" ? [214, 142, 62] : [150, 188, 224]) }, uPaint: { value: how.paint }, uStrata: { value: how.strata ?? 0.12 }, uRipple: { value: how.ripple ?? 0 }, uFlat: { value: 0.8 }, uVivid: { value: w.kind === "gas" ? (w.id === "saturn" ? 0.35 : 1.15) : w.kind === "star" ? 0 : how.vivid ?? 0.35 }, uRough: { value: 1 }, uSite: { value: new THREE.Vector4(0, 0, 0, 1) }, uSiteCol: { value: new THREE.Vector3(0.2, 0.2, 0.08) }, ...this.air };
    const k = Math.min(phone ? 4 : 6, Math.max(2, cores - 2));
    this.ready = new Promise((ok) => { this.baked = ok; }); this.bakes = 3;
    for (let i = 0; i < k; i++) {
      const wk = new Worker(new URL("./terrain.worker.ts", import.meta.url), { type: "module" });
      wk.onmessage = (e) => {
        if (this.dead) return; const m = e.data;
        if (m.t === "loaded") { this.fileCb.get(m.id)?.(m.data); this.fileCb.delete(m.id); }
        else if (m.t === "route") { this.routeCb.get(m.id)?.(m.route); this.routeCb.delete(m.id); }
        else if (m.t === "baked") { const t = pics[m.what as "soil"], im = { data: m.data as Uint8Array, width: BAKE, height: BAKE }; t.dispose(); t.image = im as unknown as typeof t.image; t.needsUpdate = true; if (!--this.bakes) this.baked(); }
        else { this.load[i]!--; this.take(m); }
      };
      wk.onerror = () => { this.load[i] = 0; };
      wk.postMessage({ t: "world", ground: this.ground });
      this.workers.push(wk); this.load.push(0);
    }
    (["soil", "crag", "sky"] as const).forEach((what, i) => this.workers[i % k]!.postMessage({ t: "bake", what, soil: how.soil }));
    this.cur = this.sheet([0, 0, 1]);
  }

  /** Colour first, then heights. Resolves when the world is ready to look at. */
  async start(base: string) {
    const w = this.w, tex = (u: string) => picture(base + u, this.stop.signal).then((t) => { t.wrapS = THREE.RepeatWrapping; t.anisotropy = Math.min(8, this.maxAniso); t.generateMipmaps = true; return t; });
    const wear = (t: THREE.Texture) => { if (this.dead) return t.dispose(); const o = this.map; this.shared.uMap!.value = this.map = t; o.dispose(); };
    const whole = (g: NonNullable<World["h"]>, u: string) => this.addGrid(base + u, { ...g, lon: -180, lat: 90, d: 360 / g.w, wrap: true, ppd: g.w / 360 });
    await Promise.all([tex(`${w.id}-s.webp`).then(wear), w.s ? whole(w.s, `${w.id}-hs.webp`) : null]);
    this.sharp = Promise.all([tex(`${w.map ?? w.id}.webp`).then(wear), w.h ? (device.lite ? whole({ ...w.h, q: w.h.q * 2, w: w.h.w / 2, h: w.h.h / 2 }, `${w.id}-hm.webp`) : whole(w.h, `${w.id}-h.webp`)) : null, w.id === "earth" ? tex("earth-night.webp").then((t) => { if (!this.dead) this.shared.uNight!.value = this.night = t; }) : null, this.ready]).then(() => {}, () => {});
  }
  /** Done when the full colour map and the full heights are in. */
  sharp: Promise<void> = Promise.resolve();
  /** The files a world opens with. After these, nothing more is ever downloaded for its ground except the close-ups of famous places. */
  static files(w: World, base: string) { return [`${w.id}-s.webp`, w.s && `${w.id}-hs.webp`, `${w.map ?? w.id}.webp`, w.h && `${w.id}-${device.lite ? "hm" : "h"}.webp`, w.id === "earth" && "earth-night.webp"].filter((x): x is string => !!x).map((x) => base + x); }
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
    }));
  }
  /** Better heights have come in. The whole sheet is made again out of sight and swapped in one go. */
  private async addGrid(url: string, g: Omit<Grid, "data">) {
    const grid: Grid = { min: g.min, q: g.q, w: g.w, h: g.h, lon: g.lon, lat: g.lat, d: g.d, wrap: g.wrap, ppd: g.ppd, data: await this.file(url, g.w, g.h) };
    if (this.dead) return;
    lay(this.ground, grid);
    for (const k of this.workers) k.postMessage({ t: "grid", grid });
    this.gen++;
  }
  height(lon: number, lat: number, step = 0.5) { return heightAt(this.ground, lon, lat, step) * this.ex; }
  /** True where there is sea instead of land. */
  sea(lon: number, lat: number) { if (!this.ground.sea) return false; heightAt(this.ground, lon, lat, 60); return wet.v > 0; }
  route(a: LonLat, b: LonLat, how: How) { const id = Math.random(); return new Promise<Route>((res) => { this.routeCb.set(id, res); this.workers[0]!.postMessage({ t: "route", id, a, b, how }); }); }

  /* ------------------------------------------------------------------ the sheet */
  private sheet(U: D3): Sheet {
    const c = Math.hypot(U[0], U[2]), E: D3 = c > 1e-6 ? [U[2] / c, 0, -U[0] / c] : [1, 0, 0], N: D3 = [U[1] * E[2] - U[2] * E[1], U[2] * E[0] - U[0] * E[2], U[0] * E[1] - U[1] * E[0]];
    return { id: ++this.ids, gen: this.gen, U, E, N, rings: Array.from({ length: this.top + 1 }, (_, L) => this.ring(L)) };
  }
  private ring(L: number): Ring {
    const old = this.spare.pop(), cell = this.c0 * 2 ** L, n = this.M + 1, T = this.M * this.Q;
    if (old) { Object.assign(old, { L, cell, has: false, ask: null, fade: 0, drawn: false, hole: "?" }); old.mesh.renderOrder = L; old.mesh.visible = false; return old; }
    const g = new THREE.BufferGeometry(), index = new Uint16Array(this.M * this.M * 6);
    for (const k of ["pos4", "to4"]) { const a = new THREE.BufferAttribute(new Float32Array(n * n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    g.setAttribute("uv", this.uvA); g.setIndex(new THREE.BufferAttribute(index, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e12);
    const tex = new THREE.DataTexture(new Uint8Array((T + 1) * (T + 1) * 4), T + 1, T + 1); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = Math.min(this.phone ? 2 : 4, this.maxAniso);
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, defines: this.w.id === "earth" ? { CITY: 1 } : {} });
    mat.uniforms = { ...this.shared, uSlope: { value: tex }, uCoarse: { value: tex }, uAE: { value: new THREE.Vector3() }, uAU: { value: new THREE.Vector3() }, uOrg: { value: new THREE.Vector3() }, uExt: { value: 1 }, uFade: { value: 1 }, uTop: { value: 0 }, uTN: { value: T }, uRel: { value: new THREE.Vector2() }, uTile0: { value: new THREE.Vector2() }, uCo: { value: new THREE.Vector4() } };
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false; mesh.renderOrder = L; this.scene.add(mesh);
    return { L, cell, cx: 0, cy: 0, o: [0, 0, 0], mesh, index, tex, has: false, ask: null, fade: 0, drawn: false, hole: "?" };
  }
  private shelve(s: Sheet) { for (const r of s.rings) { r.mesh.visible = false; r.has = false; this.spare.push(r); } }
  private take(m: RingMsg) {
    const s = this.cur.id === m.f ? this.cur : this.next?.id === m.f ? this.next : null; if (!s || s.gen !== m.gen) return;
    const r = s.rings[m.L]!, g = r.mesh.geometry, u = r.mesh.material.uniforms, ext = this.M * r.cell;
    for (const [k, v] of [["pos4", m.pos], ["to4", m.to]] as const) { const a = g.attributes[k] as THREE.BufferAttribute; a.array = v; a.needsUpdate = true; }
    r.tex.image.data = m.tex; r.tex.needsUpdate = true;
    r.cx = m.cx; r.cy = m.cy; r.o = m.o; r.has = true; r.ask = null;
    (u.uAE!.value as THREE.Vector3).set(...s.E); (u.uAU!.value as THREE.Vector3).set(...s.U); (u.uOrg!.value as THREE.Vector3).set(...m.o); u.uExt!.value = ext; u.uTop!.value = r.L === this.top ? 1 : 0;
    const per = this.w.kind === "rock" ? PERIOD : PERIOD * 64, w = (v: number) => ((v % per) + per) % per; (u.uTile0!.value as THREE.Vector2).set(w((m.cx - this.M / 2) * r.cell), w((m.cy - this.M / 2) * r.cell));
  }
  /** Place on the flat sheet, metres east and north of the anchor. */
  private flat(s: Sheet, d: D3): [number, number] {
    const c = d[0] * s.U[0] + d[1] * s.U[1] + d[2] * s.U[2], e = d[0] * s.E[0] + d[1] * s.E[1] + d[2] * s.E[2], n = d[0] * s.N[0] + d[1] * s.N[1] + d[2] * s.N[2], l = Math.hypot(e, n), k = l > 1e-12 ? (Math.atan2(l, c) * this.w.R) / l : this.w.R;
    return [e * k, n * k];
  }
  /** Leave out the part a finer ring covers. The two overlap by one square, where they are the same surface. */
  private cut(r: Ring, inner: Ring | null) {
    const M = this.M, n = M + 1, x0 = inner ? inner.cx / 2 - r.cx + M / 4 + 1 : 0, y0 = inner ? inner.cy / 2 - r.cy + M / 4 + 1 : 0, w = M / 2 - 2, key = inner ? `${x0},${y0}` : "";
    if (key === r.hole) return; r.hole = key;
    const o = r.index; let k = 0;
    for (let j = 0; j < M; j++) { const row = inner && j >= y0 && j < y0 + w; for (let i = 0; i < M; i++) { if (row && i === x0) { i += w - 1; continue; } const a = j * n + i, b = a + n; o[k++] = a; o[k++] = b; o[k++] = a + 1; o[k++] = a + 1; o[k++] = b; o[k++] = b + 1; } }
    r.mesh.geometry.index!.needsUpdate = true; r.mesh.geometry.setDrawRange(0, k);
  }
  /** The finest ring worth drawing from this height, this fast. */
  private finest(agl: number, speed: number) {
    const want = Math.log2(Math.max(1e-6, (agl * 0.0125 * this.ease * (this.phone ? 1.25 : 1)) / this.c0)); let L = Math.ceil(want - 0.15);
    // Small give, so hovering on the line does not flip back and forth.
    if (L !== this.low && Math.abs(want - this.low + 0.5) < 0.62) L = this.low;
    if (speed > 0) L = Math.max(L, Math.ceil(Math.log2((speed * 0.45) / ((this.M / 2) * this.c0))));
    return Math.max(0, Math.min(this.top - 1, L));
  }
  private wants: { s: Sheet; r: Ring; c: [number, number]; p: number }[] = [];
  /** Which rings of a sheet are missing or have been outrun. */
  private lack(s: Sheet, u: number, v: number, from: number, p: number, only = false) {
    let left = 0;
    for (let L = this.top; L >= from; L--) {
      const r = s.rings[L]!, x = u / r.cell, y = v / r.cell, off = Math.max(Math.abs(x - r.cx), Math.abs(y - r.cy));
      if (r.has && off < 11) continue;
      if (only && r.has && off < this.M * 0.3) continue;
      if (!r.has || off > this.M * 0.3) left++;
      const c: [number, number] = [Math.round(x / 16) * 16, Math.round(y / 16) * 16];
      if (r.ask) continue;
      // Wide rings first when there is nothing at all, because the finer ones need them round the edge.
      this.wants.push({ s, r, c, p: p + (r.has ? 50 - L : 100 + L) });
    }
    return left;
  }
  private pump() {
    this.wants.sort((a, b) => b.p - a.p);
    for (const q of this.wants) {
      const k = q.r.L % this.workers.length; if (this.load[k]! >= 2 || q.r.ask) continue;
      q.r.ask = q.c; this.load[k]!++;
      this.workers[k]!.postMessage({ t: "ring", f: q.s.id, gen: q.s.gen, L: q.r.L, cx: q.c[0], cy: q.c[1], cell: q.r.cell, M: this.M, Q: this.Q, U: q.s.U, E: q.s.E, N: q.s.N });
    }
  }

  /** Draw what this camera sees. `next` is where the camera is heading: its ground is built on the way. */
  update(cam: D3, _camera: THREE.PerspectiveCamera, dt: number, next?: { cam: D3 } | null) {
    const R = this.w.R, l = Math.hypot(...cam), d: D3 = [cam[0] / l, cam[1] / l, cam[2] / l], over = (e: D3, len: number) => Math.max(1.2, len - R - (len - R < R * 0.4 ? heightAt(this.ground, Math.atan2(e[0], e[2]) / RAD, Math.asin(e[1]) / RAD, 20) * this.ex : 0));
    this.alt = l - R; this.shared.uEx!.value = this.ex; this.shared.uLook!.value = this.look; this.shared.uGrid!.value = this.gridOn ? 1 : 0; this.shared.uTime!.value = ((this.shared.uTime!.value as number) + dt) % 8000;
    const go = this.was ? (Math.hypot(d[0] - this.was[0], d[1] - this.was[1], d[2] - this.was[2]) * R) / Math.max(dt, 0.004) : 0; this.was = d; this.v = this.snap ? 0 : Math.max(go, this.v * 0.9 + go * 0.1);
    const agl = over(d, l), low = this.finest(agl, this.v); if (this.v < 1 || low > this.low) this.low = low; else this.low = Math.min(this.low, low);
    let nd: D3 | null = null, nlow = 0;
    if (next) { const m = Math.hypot(...next.cam); nd = [next.cam[0] / m, next.cam[1] / m, next.cam[2] / m]; const keep = this.low; nlow = this.finest(over(nd, m), 0); this.low = keep; }
    const ang = (a: D3, b: D3) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
    // Far from the anchor, or with better heights to hand, lay a fresh sheet. The old one stays until the new one is whole.
    if (this.next && this.next.gen !== this.gen) { this.shelve(this.next); this.next = null; }
    if (!this.next && (this.cur.gen !== this.gen || ang(d, this.cur.U) > 0.6 || (nd && ang(nd, this.cur.U) > 0.9 && ang(nd, d) < 1.3))) this.next = this.sheet(nd && ang(nd, d) < 1.3 ? nd : d);
    this.wants.length = 0; let left = 0;
    if (this.next) { const p = this.flat(this.next, d); left = this.lack(this.next, ...p, this.low, 1000, true); if (!left) { this.shelve(this.cur); this.cur = this.next; this.next = null; for (const r of this.cur.rings) r.fade = 1; } }
    const [u, v] = this.flat(this.cur, d); this.cu = u; this.cv = v;
    const here = this.lack(this.cur, u, v, this.low, 500); if (!this.next) left = here;
    // Get ahead: where this flight will end, or one step closer to the ground.
    const nw = this.next ?? this.cur; if (nd && ang(nd, nw.U) < 1.2 && nlow < this.low) { const [a, b] = this.flat(nw, nd); for (let L = this.low - 1; L >= nlow; L--) { const r = nw.rings[L]!, x = a / r.cell, y = b / r.cell; if ((!r.has || Math.max(Math.abs(x - r.cx), Math.abs(y - r.cy)) > 9) && !r.ask) this.wants.push({ s: nw, r, c: [Math.round(x / 16) * 16, Math.round(y / 16) * 16], p: L }); } }
    else if (!nd && this.low > 0 && !left) this.lack(this.cur, u, v, this.low - 1, 0);
    this.pump(); this.left = left; this.busy = this.wants.length + this.load.reduce((a, b) => a + b, 0);
    this.draw(cam, dt);
  }
  private draw(cam: D3, dt: number) {
    const s = this.cur, M = this.M, R = this.w.R, l = Math.hypot(...cam), b = Math.min(R - 1, R + Math.min(0, this.w.span[0]) * this.ex);
    // How far you could possibly see: to the horizon, and the peaks beyond it.
    const sees = Math.acos(Math.min(1, b / l)) * R + Math.acos(Math.min(1, b / (R + Math.max(this.w.span[1], 1000) * this.ex))) * R;
    let up: Ring | null = null, whole = true;
    for (let L = this.top; L >= 0; L--) {
      const r = s.rings[L]!, u = r.mesh.material.uniforms, inside = !up || Math.max(Math.abs(r.cx / 2 - up.cx), Math.abs(r.cy / 2 - up.cy)) + M / 4 <= M * 0.46, near = Math.max(Math.abs(this.cu / r.cell - r.cx), Math.abs(this.cv / r.cell - r.cy)) < M * 0.4;
      if (whole && r.has && inside && (near || !up)) {
        const to = L >= this.low ? 1 : 0; r.fade = this.snap || !up ? to : to > r.fade ? Math.min(1, r.fade + dt / 0.55) : Math.max(0, r.fade - dt / 0.35); r.drawn = r.fade > 0 || !up;
      } else { r.fade = 0; r.drawn = false; }
      if (!r.drawn) { whole = false; r.mesh.visible = false; if (up) { this.cut(up, null); up = null; } for (let k = L - 1; k >= 0; k--) { const q = s.rings[k]!; q.drawn = false; q.fade = 0; q.mesh.visible = false; } break; }
      if (up) this.cut(up, r);
      const e = M * r.cell; r.mesh.visible = !(L > 0 && r.cell * M * 0.25 * 0.8 > sees && s.rings[L - 1]!.has && L > this.low);
      u.uFade!.value = r.fade; (u.uRel!.value as THREE.Vector2).set(r.cx * r.cell - this.cu, r.cy * r.cell - this.cv);
      if (up) { u.uCoarse!.value = up.tex; (u.uCo!.value as THREE.Vector4).set(0.5, (r.cx / 2 - up.cx) / M + 0.25, (r.cy / 2 - up.cy) / M + 0.25, e); }
      r.mesh.matrix.makeTranslation(r.o[0] - cam[0], r.o[1] - cam[1], r.o[2] - cam[2]); r.mesh.matrixWorldNeedsUpdate = true;
      up = r;
    }
    if (up) this.cut(up, null);
  }
  private under(u: number, v: number): Ring | null { for (const r of this.cur.rings) if (r.drawn && Math.max(Math.abs(u / r.cell - r.cx), Math.abs(v / r.cell - r.cy)) < this.M / 2 - 1) return r; return null; }
  /** How finely the ground here is drawn right now. */
  fine(lon: number, lat: number) { const r = this.under(...this.flat(this.cur, dirOf(lon, lat))); return r ? (r.fade >= 1 ? 40 - r.L : 39 - r.L) + this.cur.id * 100 : 0; }
  /** The height of the ground exactly as it is drawn right now, so wheels and rocks sit on what you see. */
  surface(lon: number, lat: number): number {
    const [u, v] = this.flat(this.cur, dirOf(lon, lat)), r = this.under(u, v); if (!r) return this.height(lon, lat);
    const M = this.M, n = M + 1, x = u / r.cell - r.cx + M / 2, y = v / r.cell - r.cy + M / 2, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, P = r.mesh.geometry.attributes.pos4!.array, T = r.mesh.geometry.attributes.to4!.array;
    const o = [0, 0, 0, 0], add = (ii: number, jj: number, w: number) => {
      const c = Math.max(Math.abs((ii - M / 2 + r.cx) * r.cell - this.cu), Math.abs((jj - M / 2 + r.cy) * r.cell - this.cv)) / ((M / 2) * r.cell), e = Math.max(Math.abs(ii / M - 0.5), Math.abs(jj / M - 0.5)) * 2;
      const k = r.L === this.top ? 0 : Math.max(smooth(MELT0, MELT1, c), smooth(RIM0, RIM1, e), 1 - r.fade), q = (jj * n + ii) * 4; for (let z = 0; z < 4; z++) o[z]! += (P[q + z]! * (1 - k) + T[q + z]! * k) * w;
    };
    // The same two triangles the screen draws.
    if (a + b <= 1) { add(i, j, 1 - a - b); add(i + 1, j, a); add(i, j + 1, b); } else { add(i + 1, j + 1, a + b - 1); add(i + 1, j, 1 - b); add(i, j + 1, 1 - a); }
    return Math.hypot(o[0]! + r.o[0], o[1]! + r.o[1], o[2]! + r.o[2]) - this.w.R + o[3]! * (this.ex - 1);
  }
  dispose() {
    this.stop.abort(); this.dead = true;
    for (const k of this.workers) k.terminate();
    for (const r of [...this.cur.rings, ...(this.next?.rings ?? []), ...this.spare]) { r.mesh.removeFromParent(); r.mesh.geometry.dispose(); r.tex.dispose(); r.mesh.material.dispose(); }
    this.map.dispose(); this.night?.dispose(); this.white.dispose(); this.skyTex.dispose(); (this.shared.uSoil!.value as THREE.Texture).dispose(); (this.shared.uCrag!.value as THREE.Texture).dispose();
  }
}

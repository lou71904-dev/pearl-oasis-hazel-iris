/**
 * The colour and surface plan for each world: stony ground, painted road, striped kerbs and walls.
 * spikeWorlds holds the shaders' frame. This file holds the look.
 */
import * as THREE from "three";
import type { World } from "./spikeWorlds";

type RGB = [number, number, number];
/** Colours are written the way a colour picker shows them. Light maths wants them linear. */
export const hex = (n: number, k = 1): RGB => {
  const c = new THREE.Color(n);
  return [c.r * k, c.g * k, c.b * k];
};

export type ArtLook = {
  ground: "desert" | "moon" | "ice" | "basalt";
  /** Metres covered by one tile of the ground picture. */
  groundM: number;
  line: RGB;
  curbA: RGB;
  curbB: RGB;
  wallA: RGB;
  wallB: RGB;
  /** Light in the wall's top rail. 0 = plain paint. */
  wallGlow: number;
  /** 1 = the road itself is a band of coloured light. */
  rainbow: number;
  saturation: number;
  /** Which plants grow here. */
  flora: "palm" | "leafy" | "pine" | "fungus" | "crystal" | "none";
  leaf: RGB;
  leafB: RGB;
};

const base: ArtLook = {
  ground: "desert", groundM: 11, line: hex(0xf4efe6), curbA: hex(0xd6321f), curbB: hex(0xf1ebe0), wallA: hex(0xd8d2c8), wallB: hex(0xd6321f),
  wallGlow: 0, rainbow: 0, saturation: 1.12, flora: "palm", leaf: hex(0x3f7a2c), leafB: hex(0x86a83a),
};

export const ART: Record<string, ArtLook & { world: Partial<World> }> = {
  valles: {
    ...base, curbA: hex(0xd23a1c), wallA: hex(0xe0d6c8), wallB: hex(0xe2701c),
    world: {
      sky: { top: hex(0x2a2348), horizon: hex(0xf0a878), floor: hex(0x9a5230), air: 0.75, stars: 500, clouds: { lit: hex(0xffd9b8), shade: hex(0x8a5a6a), amount: 0.55 }, sunSize: 0.00006, planet: { dir: [0.5, 0.42, 0.75], size: 0.035, kind: "gas", a: hex(0xa89484), b: hex(0xc4b2a0), c: hex(0x7a6a60), air: hex(0x6a5a60) } },
      sun: [0.62, 0.4, -0.55], sunColor: hex(0xffe8cc), sunPower: 5.2, hemiSky: hex(0xa8a4dc), hemiGround: hex(0x9a6048), hemiPower: 1.9, exposure: 1.0, reflections: 0.8, bloom: 0.28,
      haze: hex(0xd8a48a), hazeSun: hex(0xffd8b0), hazeDensity: 0.0009,
      lo: hex(0x8c4a30), hi: hex(0xc88058), stone: hex(0x7a4632), rock: hex(0x7c3820), rockHi: hex(0xd68e58), dust: hex(0xb86e44), roadDust: 0.55, roofDust: 0.12, ripples: 0, road: hex(0x767072), roadRough: 0.82, groundRough: 0.95, wake: hex(0xd8986c), wakeAmount: 0.42, airAmount: 0.3,
    },
  },
  station: {
    ...base, ground: "basalt", curbA: hex(0x14b8d8), curbB: hex(0xf2f6f8), wallA: hex(0xe8edf0), wallB: hex(0x128fb8), wallGlow: 0.8, flora: "leafy", leaf: hex(0x3a8a3e), leafB: hex(0x8cc24a),
    world: {
      sky: { top: hex(0x070b1c), horizon: hex(0x24447a), floor: hex(0x16243c), air: 0.4, stars: 3200, galaxy: 0.7, sunSize: 0.00006, nebula: { a: hex(0x3a2a7a), b: hex(0x1a5a8a), amount: 0.4 }, planet: { dir: [-0.62, 0.3, 0.72], size: 0.42, kind: "earth", a: hex(0x1c4a88), b: hex(0x4a7a3a), c: hex(0xa08050), air: hex(0x7ab8ff) } },
      sunPower: 4.8, hemiSky: hex(0x9ac4f0), hemiGround: hex(0x7a8a9a), hemiPower: 1.9, haze: hex(0x1c3154), hazeSun: hex(0x4a6a94), hazeDensity: 0.0009, bloom: 0.4,
      lo: hex(0x5a6672), hi: hex(0x98a6b2), plates: 6, glow: [0.02, 0.5, 0.62], road: hex(0x6c747c), roadRough: 0.5, roadPlates: 0, roofDust: 0, roadDust: 0.05,
    },
  },
  io: {
    ...base, ground: "basalt", groundM: 13, curbA: hex(0xff8a12), curbB: hex(0x2a2220), wallA: hex(0x3a302c), wallB: hex(0xff9a1a), wallGlow: 0.5, flora: "crystal", leaf: hex(0xd8a018), leafB: hex(0xffd84a),
    world: {
      sky: { top: hex(0x1c0f26), horizon: hex(0xe07430), floor: hex(0x5a2412), air: 0.7, stars: 1200, sunSize: 0.00004, clouds: { lit: hex(0xffb060), shade: hex(0x5a2a28), amount: 0.7 }, planet: { dir: [0.3, 0.42, 0.85], size: 0.4, kind: "gas", a: hex(0xc08a60), b: hex(0xe8c8a0), c: hex(0x9a4a30), air: hex(0xe09a60) } },
      sunColor: hex(0xffe6c4), sunPower: 4.4, hemiSky: hex(0xa890d0), hemiGround: hex(0xb06a48), hemiPower: 1.45, haze: hex(0xa86850), hazeSun: hex(0xffa858), hazeDensity: 0.0009, bloom: 0.42,
      lo: hex(0x5a463a), hi: hex(0xb8a058), stone: hex(0x3a2c28), rock: hex(0x4a3a3c), rockHi: hex(0xa8886a), dust: hex(0x8a7038), roadDust: 0.3, roofDust: 0.15, cracks: 1, crackColor: hex(0x241410), glow: [3.4, 0.62, 0.05], road: hex(0x686462), roadRough: 0.7,
    },
  },
  europa: {
    ...base, ground: "ice", groundM: 15, curbA: hex(0x1f8ae0), curbB: hex(0xf6fbff), wallA: hex(0xeaf4fa), wallB: hex(0x1f8ae0), wallGlow: 0.4, flora: "pine", leaf: hex(0x2c6a5c), leafB: hex(0xd8ecf2),
    world: {
      sky: { top: hex(0x0e1c4a), horizon: hex(0x9ad8ea), floor: hex(0x6aa8c0), air: 0.65, stars: 1600, sunSize: 0.00004, aurora: { low: [0.1, 0.9, 0.55], high: [0.25, 0.3, 0.95], amount: 0.6 }, clouds: { lit: hex(0xffffff), shade: hex(0x7aa0c4), amount: 0.45 }, planet: { dir: [0.45, 0.3, -0.84], size: 0.3, kind: "gas", a: hex(0xc89a78), b: hex(0xecd4b8), c: hex(0xa06048), air: hex(0xe0c8b0) } },
      sunColor: hex(0xfff0d8), sunPower: 4.2, hemiSky: hex(0xb8dcf4), hemiGround: hex(0x88b4c8), hemiPower: 1.7, haze: hex(0x9acfe2), hazeSun: hex(0xe8f4f4), hazeDensity: 0.001, bloom: 0.3,
      lo: hex(0x86b8d0), hi: hex(0xeef7fb), stone: hex(0xa8c8d8), rock: hex(0x5a94b4), rockHi: hex(0xd8ecf4), dust: hex(0xe4f0f5), roadDust: 0.4, roofDust: 0.7, craters: 0, cracks: 0.35, crackColor: hex(0x3a7aa0), road: hex(0x667680), roadRough: 0.42, groundRough: 0.5, wake: hex(0xe8f4fa), wakeAmount: 0.5,
    },
  },
  tranquility: {
    ...base, ground: "moon", groundM: 26, curbA: hex(0xf0a818), curbB: hex(0x24262c), wallA: hex(0xdedad0), wallB: hex(0xf0a818), wallGlow: 0.3, flora: "leafy", leaf: hex(0x3f8a34), leafB: hex(0x94bc48),
    world: {
      sky: { top: hex(0x05060e), horizon: hex(0x1c2448), floor: hex(0x4a4a58), air: 0.25, stars: 3400, galaxy: 0.9, sunSize: 0.00007, nebula: { a: hex(0x3a2a6a), b: hex(0x244a7a), amount: 0.35 }, planet: { dir: [0.74, 0.36, 0.5], size: 0.17, kind: "earth", a: hex(0x1c4a88), b: hex(0x4a7a3a), c: hex(0xa08050), air: hex(0x7ab8ff) } },
      sunPower: 5.4, hemiSky: hex(0x8a9ad0), hemiGround: hex(0x8a8478), hemiPower: 1.35, haze: hex(0x20264a), hazeSun: hex(0x4a4a68), hazeDensity: 0.0006, lo: hex(0x7c7c88), hi: hex(0xc4c0bc), stone: hex(0x8a8888), rock: hex(0x6a6a74), rockHi: hex(0xb8b4b0), dust: hex(0x9a9892), craters: 0.4, road: hex(0x646872), roadPlates: 0, roadDust: 0.35, roofDust: 0.15,
    },
  },
  saturn: {
    ...base, ground: "desert", groundM: 14, curbA: hex(0x8a3ae0), curbB: hex(0xf8ecd8), wallA: hex(0xf0e2d8), wallB: hex(0x8a3ae0), wallGlow: 0.5, flora: "fungus", leaf: hex(0xe85a9a), leafB: hex(0x58d8d0),
    world: {
      sky: { top: hex(0x241848), horizon: hex(0xf0a0b0), floor: hex(0x8a5a88), air: 0.75, stars: 1400, sunSize: 0.00004, clouds: { lit: hex(0xffd8d0), shade: hex(0x7a5098), amount: 0.6 }, planet: { dir: [0.62, 0.34, 0.72], size: 0.24, kind: "gas", a: hex(0xd8b078), b: hex(0xf4dcae), c: hex(0xb08050), air: hex(0xe0c090), rings: true } },
      sunColor: hex(0xffe8d0), sunPower: 4.6, hemiSky: hex(0xa0b4ec), hemiGround: hex(0x9a7a90), hemiPower: 1.75, haze: hex(0xc8a0bc), hazeSun: hex(0xffc4b0), hazeDensity: 0.0009,
      lo: hex(0x6c5068), hi: hex(0xc8a4b4), stone: hex(0x6a4a70), rock: hex(0x6c4c68), rockHi: hex(0xe0b8b4), dust: hex(0xb888a8), roadDust: 0.35, roofDust: 0.1, ripples: 0, craters: 0, road: hex(0x72707c), roadRough: 0.7, wake: hex(0xd8a8c4),
    },
  },
  hyperlane: {
    ...base, ground: "basalt", curbA: hex(0xff2a8a), curbB: hex(0x18e0e8), wallA: hex(0x1c1c30), wallB: hex(0x18e0e8), wallGlow: 1.6, flora: "palm", leaf: hex(0x1f8a5a), leafB: hex(0x7ad860),
    world: {
      sky: { top: hex(0x0a0826), horizon: hex(0x8a2a8a), floor: hex(0x1a1038), air: 0.55, stars: 2600, galaxy: 0.4, sunSize: 0.00003, nebula: { a: hex(0xa03ac0), b: hex(0x2a6ac0), amount: 0.6 }, clouds: { lit: hex(0xff7ac0), shade: hex(0x2a1a5a), amount: 0.4 } },
      sunColor: hex(0xb8c4ff), sunPower: 2.6, hemiSky: hex(0x8a78e8), hemiGround: hex(0x3a5a8a), hemiPower: 1.7, haze: hex(0x4a2068), hazeSun: hex(0x8a3a8a), hazeDensity: 0.0011, bloom: 0.55, exposure: 1.1,
      lo: hex(0x26283c), hi: hex(0x4a4e6a), plates: 9, glow: [0.7, 0.06, 0.55], road: hex(0x46465a), roadRough: 0.36, roadPlates: 0, roadDust: 0, roofDust: 0,
    },
  },
  horizon: {
    ...base, ground: "basalt", groundM: 14, curbA: hex(0xff6a1a), curbB: hex(0xf0e0f0), wallA: hex(0x342a40), wallB: hex(0xff7a24), wallGlow: 1.1, flora: "crystal", leaf: hex(0x9a4af0), leafB: hex(0xff8a4a),
    world: {
      sky: { top: hex(0x0a0618), horizon: hex(0x8a3440), floor: hex(0x2a1428), air: 0.5, stars: 2800, galaxy: 0.35, sunSize: 0, nebula: { a: hex(0xa02a7a), b: hex(0xe06a2a), amount: 0.7 }, planet: { dir: [-0.55, 0.36, 0.75], size: 0.17, kind: "hole", a: [1, 0.86, 0.66], b: [1, 0.42, 0.1], c: [1, 0.9, 0.75], air: [0, 0, 0] } },
      sunColor: hex(0xffc088), sunPower: 4.8, hemiSky: hex(0x9a8ae0), hemiGround: hex(0x9a5a4a), hemiPower: 1.35, haze: hex(0x5a3040), hazeSun: hex(0xb05a34), hazeDensity: 0.001, bloom: 0.5,
      lo: hex(0x3c3248), hi: hex(0x7a6478), stone: hex(0x342a3a), rock: hex(0x3a2c44), rockHi: hex(0x8a6a78), dust: hex(0x6a5464), roadDust: 0.15, roofDust: 0.05, craters: 0, cracks: 0.8, glow: [0.9, 0.16, 1.5], road: hex(0x5a5460), roadRough: 0.5,
    },
  },
  starbridge: {
    ...base, ground: "ice", groundM: 13, curbA: hex(0xffffff), curbB: hex(0x6a4af0), wallA: hex(0x202848), wallB: hex(0x3ae0f0), wallGlow: 1.8, rainbow: 1, flora: "crystal", leaf: hex(0x3ae0f0), leafB: hex(0xc07aff),
    world: {
      sky: { top: hex(0x080a24), horizon: hex(0x2a4a8a), floor: hex(0x121a3a), air: 0.4, stars: 3400, galaxy: 0.7, sunSize: 0.00003, nebula: { a: hex(0x8a3ad0), b: hex(0x1a9ab0), amount: 1 }, aurora: { low: [0.05, 0.9, 0.85], high: [0.6, 0.15, 1], amount: 0.8 } },
      sunColor: hex(0xdce6ff), sunPower: 3.4, hemiSky: hex(0x8ab0f0), hemiGround: hex(0x6a4ab0), hemiPower: 1.5, haze: hex(0x24407a), hazeSun: hex(0x5a80b0), hazeDensity: 0.0009, bloom: 0.5,
      lo: hex(0x34487a), hi: hex(0x7a94c4), stone: hex(0x4a5c90), rock: hex(0x3a4c8a), rockHi: hex(0x9ab0dc), dust: hex(0x7a90c0), roadDust: 0, roofDust: 0, cracks: 0.7, glow: [0.1, 0.9, 1.2], crackColor: hex(0x1a2a5a), road: hex(0x3a4266), roadRough: 0.3,
    },
  },
  ceres: {
    ...base, ground: "moon", groundM: 20, curbA: hex(0xf08a14), curbB: hex(0x262422), wallA: hex(0xe8dcc4), wallB: hex(0xf08a14), flora: "leafy", leaf: hex(0x4a8a34), leafB: hex(0xa8b840),
    world: {
      sky: { top: hex(0x0c1026), horizon: hex(0x5a6a94), floor: hex(0x5a5048), air: 0.35, stars: 3000, galaxy: 1, sunSize: 0.00003, nebula: { a: hex(0x5a4a8a), b: hex(0xb07a3a), amount: 0.35 } },
      sunColor: hex(0xfff0d4), sunPower: 5.2, hemiSky: hex(0x98a8d8), hemiGround: hex(0xa08a68), hemiPower: 1.45, haze: hex(0x4a5678), hazeSun: hex(0x9a8a78), hazeDensity: 0.0008, lo: hex(0x7a6a54), hi: hex(0xc4ae88), stone: hex(0x80705c), rock: hex(0x6c5a46), rockHi: hex(0xb89c74), dust: hex(0xa08c6c), craters: 0.5, roadDust: 0.45, roofDust: 0.15, road: hex(0x6c6862),
    },
  },
  comet: {
    ...base, ground: "ice", groundM: 12, curbA: hex(0x14c8c8), curbB: hex(0xf4fbff), wallA: hex(0xe4f2f6), wallB: hex(0x7a4af0), wallGlow: 0.9, flora: "pine", leaf: hex(0x2a7a70), leafB: hex(0xe0f4f4),
    world: {
      sky: { top: hex(0x120c34), horizon: hex(0x4ab8c0), floor: hex(0x2a6478), air: 0.6, stars: 2600, galaxy: 0.4, sunSize: 0.00004, aurora: { low: [0.08, 0.95, 0.8], high: [0.6, 0.2, 1], amount: 0.9 }, clouds: { lit: hex(0xc8f4f4), shade: hex(0x3a4a8a), amount: 0.35 } },
      sunColor: hex(0xf0f6ff), sunPower: 4.2, hemiSky: hex(0x98c0f0), hemiGround: hex(0x5a9aa4), hemiPower: 1.55, haze: hex(0x4a9cb0), hazeSun: hex(0xa8dce0), hazeDensity: 0.001, bloom: 0.42,
      lo: hex(0x5a8ca4), hi: hex(0xdaeef2), stone: hex(0x7a9cb0), rock: hex(0x3a6a8a), rockHi: hex(0xb0d8e4), dust: hex(0xd4e8ee), roadDust: 0.3, roofDust: 0.6, craters: 0, ripples: 0, cracks: 0.4, crackColor: hex(0x2a6a8a), glow: [0.03, 0.4, 0.5], road: hex(0x5e6e7a), roadRough: 0.45, groundRough: 0.55, wake: hex(0xd8f0f4),
    },
  },
  vesta: {
    ...base, ground: "desert", groundM: 12, curbA: hex(0xe8402a), curbB: hex(0xf6f2e4), wallA: hex(0xe6e2d2), wallB: hex(0x2f8a4a), flora: "leafy", leaf: hex(0x3f8f35), leafB: hex(0xa4c83e),
    world: {
      sky: { top: hex(0x1c3a7a), horizon: hex(0xc4e4e0), floor: hex(0x7a8a5a), air: 0.7, stars: 300, sunSize: 0.00006, clouds: { lit: hex(0xffffff), shade: hex(0x8aa0c0), amount: 0.7 }, planet: { dir: [-0.5, 0.42, 0.75], size: 0.12, kind: "gas", a: hex(0xc8a890), b: hex(0xe4d0bc), c: hex(0x9a7a6a), air: hex(0xa8c0d0) } },
      sunColor: hex(0xfff0d0), sunPower: 5, hemiSky: hex(0xa8d0f0), hemiGround: hex(0x7a8a4a), hemiPower: 1.8, haze: hex(0xb0d4d0), hazeSun: hex(0xf4f0d0), hazeDensity: 0.0009, reflections: 0.8,
      lo: hex(0x5a6a2c), hi: hex(0x8ea044), stone: hex(0x7a7464), rock: hex(0x6a5a4a), rockHi: hex(0xa89478), dust: hex(0x9a8c68), craters: 0, cracks: 0, road: hex(0x6a6a6c), roadDust: 0.25, roofDust: 0, relief: "peaks", groundRough: 0.95, wake: hex(0xc4b890), wakeAmount: 0.3,
    },
  },
};

/** Uniform and varying names used by the pieces below. */
export const ART_HEAD = /* glsl */ `
uniform sampler2D uGround;
uniform float uGM, uWallGlow, uRainbow;
uniform vec3 uLine, uCurbA, uCurbB, uWallA, uWallB;
// The ground picture near the camera, melting into a larger copy of itself further off so the tile never shows.
vec4 artGround(vec2 p, float far) {
  vec4 a = texture2D(uGround, p / uGM);
  vec4 b = texture2D(uGround, mat2(0.8, 0.6, -0.6, 0.8) * p / (uGM * 2.7) + 0.37);
  float w = clamp(0.28 + smoothstep(25.0, 110.0, far) * 0.5, 0.0, 1.0);
  vec4 c = mix(a, b, w);
  c.a = clamp((c.a - 0.6) * 2.5, 0.0, 1.0); // stored in the top of the range, so the browser keeps the colours under it
  return c;
}
`;

export const ART_SURFACE = {
  sand: /* glsl */ `
    float far = distance(vMarsW, cameraPosition);
    vec4 gd = artGround(vMarsW.xz, far);
    float macro = marsMacro(vMarsW.xz);
    float broad = texture2D(uDetail, vMarsW.xz * 0.0016 + 0.2).b;
    float drift = smoothstep(0.36, 0.66, macro * 0.7 + broad * 0.3);
    vec3 col = mix(uLo, uHi, drift);
    // Stones keep some of their own colour, and hollows hold shadow.
    col = mix(col, mix(uStone * 0.8, uRockHi, gd.a), smoothstep(0.3, 0.6, gd.a) * 0.55);
    col *= 0.22 + 1.22 * gd.b;
    float steep = 1.0 - smoothstep(0.72, 0.93, gN.y);
    col = mix(col, uRock * (0.5 + gd.b), steep * 0.8);
    vec2 sl = (gd.rg - 0.5) * 1.9;
    marsRough = mix(uGroundRough, 0.92, smoothstep(0.3, 0.6, gd.a) * 0.6);
    if (uCrack > 0.0) {
      vec3 ck = marsCracks(vMarsW.xz + (gd.rg - 0.5) * 3.0);
      col = mix(col, uCrackCol, ck.x * uCrack * 0.8);
      float live = smoothstep(0.40, 0.56, texture2D(uDetail, vMarsW.xz * 0.0047 + 0.4).b);
      totalEmissiveRadiance += uGlow * ck.y * ck.y * live * (0.45 + gd.b * 0.6);
    }
    if (uPlate > 0.0) {
      vec2 at = gN.y > 0.6 ? vMarsW.xz : vec2(abs(gN.x) > abs(gN.z) ? vMarsW.z : vMarsW.x, vMarsW.y);
      vec4 fine = texture2D(uDetail, vMarsW.xz * 0.62);
      vec3 pl = marsPlates(at, uPlate);
      vec3 sub = marsPlates(at + pl.y * 7.0, uPlate * 0.25);
      col = mix(uLo, uHi, pl.y * 0.8 + fine.b * 0.2) * (0.86 + 0.28 * macro);
      col *= (1.0 - pl.x * 0.6) * (1.0 - sub.x * 0.3 * step(0.5, pl.y));
      sl = (fine.rg - 0.5) * 0.1;
      marsRough = clamp(uGroundRough + (pl.y - 0.5) * 0.3 + (macro - 0.5) * 0.3, 0.16, 1.0);
      totalEmissiveRadiance += uGlow * pl.x * step(0.86, pl.y);
    }
    diffuseColor.rgb = col;
    marsBump = vec3(sl.x, 0.0, sl.y);`,
  verge: /* glsl */ `
    float far = distance(vMarsW, cameraPosition);
    vec4 gd = artGround(vMarsW.xz * 1.35 + 3.0, far);
    float macro = marsMacro(vMarsW.xz);
    vec3 col = mix(mix(uLo, uHi, 0.55), uHi * 1.08, smoothstep(0.35, 0.65, macro));
    col = mix(col, mix(uStone, uRockHi, gd.a), smoothstep(0.35, 0.65, gd.a) * 0.4);
    col *= 0.36 + 1.05 * gd.b;
    vec2 sl = (gd.rg - 0.5) * 1.5;
    marsRough = max(uGroundRough, 0.5);
    if (uPlate > 0.0) {
      vec4 fine = texture2D(uDetail, vMarsW.xz * 0.8);
      vec3 pl = marsPlates(vMarsW.xz, uPlate * 0.5);
      col = mix(uLo, uHi, 0.5 + pl.y * 0.5) * (0.88 + 0.24 * fine.b) * (1.0 - pl.x * 0.6);
      sl = (fine.rg - 0.5) * 0.2;
    }
    diffuseColor.rgb = col;
    marsBump = vec3(sl.x, 0.0, sl.y);`,
  cliff: /* glsl */ `
    vec4 dt = marsTri(vMarsW, gN, 0.021);
    float far = distance(vMarsW, cameraPosition);
    vec4 gd = mix(texture2D(uGround, vec2(vMarsW.x + vMarsW.z, vMarsW.y) / 31.0), texture2D(uGround, vMarsW.xz / 34.0), smoothstep(0.5, 0.9, gN.y));
    float y = vMarsW.y + (dt.b - 0.5) * 11.0;
    float band = texture2D(uDetail, vec2(0.37, y * 0.0125)).b * 0.6 + texture2D(uDetail, vec2(0.71, y * 0.052)).b * 0.4;
    vec3 rock = mix(uRock, uRockHi, smoothstep(0.34, 0.62, band));
    rock *= 0.45 + 0.95 * gd.b;
    float flat_ = smoothstep(0.7, 0.92, gN.y + (gd.b - 0.5) * 0.3);
    diffuseColor.rgb = mix(rock, mix(uLo, uHi, 0.8) * (0.4 + gd.b), flat_);
    vec2 sl = (dt.rg - 0.5) * 1.0 + (gd.rg - 0.5) * 1.5;
    marsBump = vec3(sl.x, sl.y * 0.7, -sl.x) * (1.0 - flat_ * 0.5);`,
  // Built things: weathered a little, never dirty enough to hide their colour.
  prop: /* glsl */ `
    vec4 dt = marsTri(vMarsW, gN, 0.12);
    vec4 fine = marsTri(vMarsW, gN, 0.9);
    diffuseColor.rgb *= 0.80 + 0.26 * dt.b + 0.12 * fine.b;
    float streak = texture2D(uDetail, vec2((vMarsW.x + vMarsW.z) * 0.35, vMarsW.y * 0.022)).b;
    diffuseColor.rgb *= 1.0 - 0.22 * smoothstep(0.55, 0.8, streak) * (1.0 - abs(gN.y));
    float settle = smoothstep(0.6, 1.0, gN.y) * smoothstep(0.42, 0.8, dt.b) * uRoofDust;
    diffuseColor.rgb = mix(diffuseColor.rgb, uDust, settle * 0.6);
    marsRough = 0.5 + 0.3 * dt.b;
    marsBump = vec3(fine.r - 0.5, 0.0, fine.g - 0.5) * 0.25;`,
  leaf: /* glsl */ `
    marsRough = 0.75;
    diffuseColor.rgb = pow(diffuseColor.rgb, vec3(0.86)) * 1.25;
    totalEmissiveRadiance += diffuseColor.rgb * 0.10;
    // Light passing through from behind.
    float back = pow(max(dot(normalize(vMarsW - cameraPosition), uSunDir), 0.0), 3.0);
    totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 1.05, 0.5) * back * 0.5;`,
  rock: /* glsl */ `
    vec4 dt = marsTri(vMarsW, gN, 0.33);
    vec4 big = marsTri(vMarsW, gN, 0.06);
    vec3 shadeAt = diffuseColor.rgb;
    float band = texture2D(uDetail, vec2(0.43, (vMarsW.y + big.b * 2.0) * 0.07)).b;
    vec3 col = mix(uRock, uRockHi, clamp(band * 0.9 + (big.b - 0.5) * 0.8, 0.0, 1.0)) * (0.55 + 0.8 * dt.b);
    float dust = smoothstep(0.6, 0.95, gN.y + (dt.b - 0.5) * 0.5);
    diffuseColor.rgb = mix(col, mix(uLo, uHi, 0.65), dust * 0.75) * shadeAt;
    marsBump = vec3(dt.r - 0.5, dt.g - 0.5, 0.5 - dt.r) * 1.7;`,
  road: /* glsl */ `
    // vRoad: metres right of centre, metres along the lap, half width.
    float lat = vRoad.x, along = vRoad.y, hw = max(vRoad.z, 1.0), off = abs(lat);
    vec4 fine = texture2D(uDetail, vMarsW.xz * 1.7);
    vec4 mid = marsPlan(vMarsW.xz, 0.21);
    float macro = marsMacro(vMarsW.xz * 2.3);
    vec3 col = uRoad * (0.72 + 0.42 * fine.b + 0.26 * (mid.b - 0.5));
    col = mix(col, uRoad * 1.9, fine.a * 0.28);
    // Two darker lanes where everyone drives, and joints between the slabs.
    float lane = smoothstep(2.6, 0.6, abs(off - hw * 0.42));
    col *= 1.0 - 0.17 * lane * (0.6 + 0.8 * macro);
    float w = fwidth(along) + 0.004;
    float jf = fract(along / 14.0);
    float joint = 1.0 - smoothstep(0.03, 0.03 + w * 1.5, min(jf, 1.0 - jf) * 14.0);
    col *= 1.0 - 0.35 * joint * (1.0 - smoothstep(0.1, 0.6, w));
    vec2 sl = (fine.rg - 0.5) * 0.45 + (mid.rg - 0.5) * 0.2;
    float wear = smoothstep(0.30, 0.62, mid.b + fine.b * 0.35);
    float aa = fwidth(lat) + 0.01;
    // Paint: a solid line inside each kerb and dashes down the middle.
    float edge = 1.0 - smoothstep(0.17, 0.17 + aa, abs(off - (hw - 0.95)));
    float dash = (1.0 - smoothstep(0.13, 0.13 + aa, off)) * step(fract(along / 11.0), 0.42);
    float paint = max(edge, dash) * mix(0.45, 1.0, wear);
    float rough = uRoadRough + (mid.b - 0.5) * 0.3;
    if (uRainbow > 0.0) {
      float h = lat / hw * 0.5 + 0.5 - along * 0.004;
      vec3 hue = 0.5 + 0.5 * cos(6.2831 * (h + vec3(0.0, 0.33, 0.67)));
      vec2 q = vec2(lat, along) / 2.2;
      vec2 e = abs(fract(q) - 0.5);
      float tw = max(fwidth(q.x), fwidth(q.y));
      float tile = (1.0 - smoothstep(0.42, 0.42 + tw + 0.03, max(e.x, e.y)));
      float id = fract(sin(dot(floor(q), vec2(41.3, 289.1))) * 43758.5);
      col = mix(col, hue * 0.32, 0.75 * uRainbow);
      totalEmissiveRadiance += hue * (0.05 + 0.24 * tile * (0.4 + 0.8 * id)) * uRainbow;
      sl *= 0.2;
      rough = 0.22;
    }
    float dust = smoothstep(hw * 0.55, hw, off + (macro - 0.5) * 9.0 + (mid.b - 0.5) * 4.0) * smoothstep(0.2, 0.7, mid.b + macro * 0.4);
    dust = clamp(dust * uRoadDust * 1.25, 0.0, 0.9);
    col = mix(col, uLine * 0.92, paint);
    diffuseColor.rgb = mix(col, uDust * (0.75 + 0.4 * fine.b), dust);
    marsRough = mix(clamp(rough - paint * 0.15, 0.1, 1.0), 0.97, dust);
    marsBump = vec3(sl.x, 0.0, sl.y) * mix(0.35, 0.9, uRoadRough) * (1.0 - paint * 0.6);`,
  curb: /* glsl */ `
    float a = vRoad.y, v = vRoad.x;
    vec4 fine = texture2D(uDetail, vMarsW.xz * 0.9);
    float w = fwidth(a / 2.4) + 0.005;
    float s = abs(fract(a / 4.8) - 0.5);
    float blockA = smoothstep(0.25 - w, 0.25 + w, s);
    vec3 col = mix(uCurbA, uCurbB, blockA);
    // Rubber marks and rounded shoulders.
    col *= (0.74 + 0.4 * fine.b) * (1.0 - 0.35 * smoothstep(0.75, 1.0, abs(v * 2.0 - 1.0)));
    diffuseColor.rgb = col;
    marsRough = 0.5;
    totalEmissiveRadiance += col * uEdgeGlow * 0.35 * (1.0 - blockA);
`,
  wall: /* glsl */ `
    float a = vRoad.y, v = vRoad.x;
    vec4 dt = marsTri(vMarsW, gN, 0.35);
    float w = fwidth(a) + 0.01;
    // Concrete blocks 4 m long with a joint, arrows of paint pointing the way, and a coloured top rail.
    vec3 col = uWallA * (0.7 + 0.42 * dt.b);
    float block = floor(a / 4.0);
    float chev = step(0.5, fract((a - abs(v - 0.42) * 1.7) / 1.34));
    float zone = smoothstep(0.12, 0.14, v) * (1.0 - smoothstep(0.74, 0.76, v));
    col = mix(col, uWallB * (0.75 + 0.3 * dt.b), zone * chev * step(0.66, fract(block / 3.0 + 0.01)));
    float rail = smoothstep(0.86, 0.88, v);
    col = mix(col, uWallB, rail);
    col *= 1.0 - 0.45 * smoothstep(0.22, 0.0, v);
    float sf = fract(a / 4.0);
    col *= 1.0 - 0.6 * (1.0 - smoothstep(0.02, 0.05 + w, min(sf, 1.0 - sf) * 4.0));
    diffuseColor.rgb = col;
    marsRough = 0.75 - rail * 0.3;
    totalEmissiveRadiance += uWallB * rail * uWallGlow;
    marsBump = vec3(dt.r - 0.5, dt.g - 0.5, 0.5 - dt.r) * 0.5;`,
};

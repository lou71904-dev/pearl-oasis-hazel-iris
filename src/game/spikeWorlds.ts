/**
 * Realistic look for every pack track. One set of shaders, one settings block per world.
 * All of it is generated at runtime, so it adds no downloads.
 *
 *  - physically based light from one sun, matching sky, haze and reflections
 *  - ground, rock, road and dust shaded from two small tiling textures
 *  - hills or canyon walls on the horizon, boulders, drifting particles, dust behind every racer
 *  - desktop only: sun shadows, clear-coated paint, bloom and film grade
 *
 * Quality: phones and software GL get "low" (no shadow map, no post). Desktop starts on "high" and
 * steps down by itself if the frame time stays bad. Force either with ?gfx=high or ?gfx=low.
 */
import * as THREE from "three";
import { EVENTS, createLife, pickEventSites, type Life, type LifeHooks } from "./spikeLife";
import { type Level, LOOKS } from "./quality";
import { type Lod, lightenScene } from "./spikeLod";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { groundFieldFor } from "./spikeGround";
import { BORROWED } from "./spikeRacerBoards";
import { ROAD_TEX_DEFAULT_SIZES } from "./buildKenneyTrack";
import { BARRIER_ALONG_M } from "./spikeBarrierArt";
import { buildScenery, type Scenery } from "./spikeScenery";
import { ART, ART_HEAD, ART_SURFACE, type ArtLook } from "./spikeArt";
import { buildSky, type SkySpec } from "./spikeSkies";
import { buildCity, CITY_FRAG_HEAD, CITY_SURFACE, CITY_VERT, CITY_VERT_HEAD, type CityStyle, type Keepout } from "./spikeCity";

type Kind = "sand" | "verge" | "cliff" | "rock" | "road" | "curb" | "wall" | "prop" | "leaf" | "built" | "trim" | "ship" | "city";
type LitMaterial = THREE.MeshLambertMaterial | THREE.MeshPhongMaterial | THREE.MeshStandardMaterial;

export type WorldLook = {
  /** Sets off this track's big event, for tests and previews. */
  fire: (i: number, run?: number) => { x: number; y: number; z: number; t: number } | undefined;
  /** Call once every asset is in the scene, before the first visible frame. */
  apply: () => Promise<void>;
  render: () => void;
  setLevel: (l: Level) => void;
  dispose: () => void;
};

type RGB = [number, number, number];

export type World = {
  city: CityStyle;
  /** Omit for Mars, which has its own live dust sky. */
  sky?: SkySpec;
  sun: RGB;
  sunColor: RGB;
  sunPower: number;
  hemiSky: RGB;
  hemiGround: RGB;
  hemiPower: number;
  exposure: number;
  reflections: number;
  bloom: number;
  haze: RGB;
  hazeSun: RGB;
  hazeDensity: number;
  /** Ground: hollows, high spots, loose stones, bare rock. */
  lo: RGB;
  hi: RGB;
  stone: RGB;
  rock: RGB;
  rockHi: RGB;
  /** What settles on roads and roofs, and how much of it. */
  dust: RGB;
  roadDust: number;
  roofDust: number;
  ripples: number;
  craters: number;
  /** Fracture lines: strength, colour, size in metres, and light coming out of them. */
  cracks: number;
  crackColor: RGB;
  crackSize: number;
  glow: RGB;
  /** Built decks rather than natural ground: plate size in metres, 0 for none. */
  plates: number;
  /** 1 = powder, 0.2 = wet ice. */
  groundRough: number;
  road: RGB;
  roadRough: number;
  roadPlates: number;
  edgeGlow: number;
  relief: "mesa" | "peaks" | "hills" | "none";
  reliefHeight: number;
  rocks: number;
  air: RGB;
  airAmount: number;
  wake: RGB;
  wakeAmount: number;
  /** Rim light that keeps racers readable on dark worlds. */
  rim: RGB;
};

const MARS: World = {
  city: { tall: ["bulge", "needle", "rocket", "tiers", "mast"], low: ["dome", "dome", "vaults", "pods", "tanks"], height: 0.62, density: 0.8, glass: [0.1, 0.075, 0.06], metal: [0.5, 0.43, 0.38], warm: [1, 0.62, 0.3], cool: [0.75, 0.88, 1], stripA: [1, 0.36, 0.08], stripB: [1, 0.72, 0.28], lit: 0.3 },
  sun: [0.55, 0.36, -0.72], sunColor: [1, 0.8, 0.6], sunPower: 5,
  hemiSky: [0.95, 0.72, 0.56], hemiGround: [0.5, 0.25, 0.14], hemiPower: 1.5,
  exposure: 1.05, reflections: 0.55, bloom: 0.32,
  haze: [0.6, 0.345, 0.2], hazeSun: [0.95, 0.72, 0.55], hazeDensity: 0.0017,
  lo: [0.27, 0.112, 0.052], hi: [0.5, 0.235, 0.112], stone: [0.155, 0.088, 0.062], rock: [0.15, 0.062, 0.036], rockHi: [0.42, 0.2, 0.105],
  dust: [0.4, 0.19, 0.095], roadDust: 0.62, roofDust: 1, ripples: 1, craters: 0,
  cracks: 0, crackColor: [0, 0, 0], crackSize: 20, glow: [0, 0, 0], plates: 0, groundRough: 0.95,
  road: [0.066, 0.053, 0.047], roadRough: 0.8, roadPlates: 0, edgeGlow: 0,
  relief: "mesa", reliefHeight: 1, rocks: 1,
  air: [0.95, 0.66, 0.44], airAmount: 0.42, wake: [0.72, 0.42, 0.25], wakeAmount: 0.5, rim: [0.02, 0.012, 0.008],
};

/** Shared starting point for worlds with no air: hard sun, black sky, grey powder. */
const VACUUM: World = {
  ...MARS,
  sunColor: [1, 0.96, 0.9], sunPower: 4.6, hemiSky: [0.42, 0.48, 0.62], hemiGround: [0.22, 0.21, 0.2], hemiPower: 0.85,
  exposure: 1.05, reflections: 0.7, bloom: 0.42,
  haze: [0.012, 0.014, 0.02], hazeSun: [0.03, 0.03, 0.032], hazeDensity: 0.0006,
  lo: [0.105, 0.102, 0.1], hi: [0.21, 0.205, 0.2], stone: [0.07, 0.068, 0.066], rock: [0.075, 0.072, 0.07], rockHi: [0.19, 0.185, 0.18],
  dust: [0.17, 0.165, 0.16], roadDust: 0.35, roofDust: 0.35, ripples: 0, craters: 1,
  road: [0.075, 0.08, 0.092], roadRough: 0.55, edgeGlow: 1.1, relief: "hills", reliefHeight: 0.8,
  air: [0.6, 0.66, 0.8], airAmount: 0.12, wake: [0.42, 0.42, 0.42], wakeAmount: 0.32, rim: [0.05, 0.065, 0.09],
};

export const WORLDS: Partial<Record<string, World>> = {
  valles: MARS,

  // Orbital ring: metal decks under hard sunlight with Earth filling the view.
  station: {
    ...VACUUM,
    city: { tall: ["needle", "tiers", "rocket", "mast", "bulge"], low: ["pods", "pods", "tanks", "dome", "arena"], height: 0.8, density: 0.75, glass: [0.06, 0.1, 0.14], metal: [0.5, 0.53, 0.57], warm: [1, 0.86, 0.66], cool: [0.45, 0.85, 1], stripA: [0.08, 0.72, 0.95], stripB: [0.9, 0.95, 1], lit: 0.45 },
    sky: {
      top: [0.002, 0.003, 0.006], horizon: [0.004, 0.008, 0.016], floor: [0.006, 0.009, 0.014], air: 0, stars: 3200, galaxy: 0.5, sunSize: 0.00006,
      planet: { dir: [-0.62, 0.3, 0.72], size: 0.42, kind: "earth", a: [0.012, 0.05, 0.13], b: [0.07, 0.11, 0.035], c: [0.26, 0.18, 0.09], air: [0.2, 0.46, 1] },
    },
    sun: [0.5, 0.62, -0.6], hemiSky: [0.4, 0.55, 0.75], hemiPower: 1.15,
    lo: [0.085, 0.095, 0.11], hi: [0.15, 0.165, 0.185], stone: [0.07, 0.075, 0.085], rock: [0.08, 0.09, 0.105], rockHi: [0.17, 0.185, 0.2],
    dust: [0.12, 0.125, 0.13], roadDust: 0.12, roofDust: 0, craters: 0, plates: 6, glow: [0.02, 0.55, 0.62], groundRough: 0.42,
    road: [0.07, 0.078, 0.09], roadRough: 0.4, roadPlates: 1, relief: "none", rocks: 0, airAmount: 0.05, wakeAmount: 0.12,
  },

  // Sulphur plains cracked over lava, Jupiter overhead.
  io: {
    ...VACUUM,
    city: { tall: ["needle", "bulge", "rocket", "mast"], low: ["tanks", "tanks", "vaults", "dome", "pods"], height: 0.75, density: 0.75, glass: [0.12, 0.085, 0.04], metal: [0.36, 0.29, 0.2], warm: [1, 0.55, 0.16], cool: [1, 0.82, 0.45], stripA: [1, 0.42, 0.03], stripB: [1, 0.2, 0.03], lit: 0.45 },
    sky: {
      top: [0.004, 0.003, 0.004], horizon: [0.2, 0.075, 0.02], floor: [0.05, 0.018, 0.006], air: 0.55, stars: 1800, sunSize: 0.00004,
      planet: { dir: [0.3, 0.42, 0.85], size: 0.38, kind: "gas", a: [0.5, 0.33, 0.2], b: [0.72, 0.58, 0.42], c: [0.36, 0.15, 0.07], air: [0.5, 0.35, 0.22] },
    },
    sun: [0.78, 0.36, -0.4], sunColor: [1, 0.88, 0.7], sunPower: 4.2, hemiSky: [0.75, 0.48, 0.26], hemiGround: [0.7, 0.24, 0.07], hemiPower: 0.95,
    haze: [0.17, 0.07, 0.024], hazeSun: [0.4, 0.2, 0.07], hazeDensity: 0.0014, bloom: 0.5,
    lo: [0.15, 0.085, 0.03], hi: [0.44, 0.33, 0.1], stone: [0.05, 0.035, 0.028], rock: [0.05, 0.034, 0.028], rockHi: [0.25, 0.16, 0.06],
    dust: [0.34, 0.24, 0.075], roadDust: 0.4, roofDust: 0.6, craters: 0.25, cracks: 1, crackColor: [0.02, 0.011, 0.009], crackSize: 26, glow: [2.6, 0.52, 0.05],
    road: [0.042, 0.034, 0.032], roadRough: 0.72, relief: "peaks", reliefHeight: 1,
    air: [1, 0.42, 0.12], airAmount: 0.5, wake: [0.42, 0.3, 0.13], wakeAmount: 0.45, rim: [0.1, 0.04, 0.012],
  },

  // Blue ice laced with rust-red fractures under Jupiter and a green aurora.
  europa: {
    ...VACUUM,
    city: { tall: ["crystal", "sails", "twist", "needle", "crystal"], low: ["dome", "arena", "pods", "vaults"], height: 0.95, density: 0.85, glass: [0.07, 0.16, 0.24], metal: [0.52, 0.62, 0.7], warm: [0.85, 0.94, 1], cool: [0.25, 0.6, 1], stripA: [0.06, 0.34, 1], stripB: [0.2, 0.85, 1], lit: 0.42 },
    sky: {
      top: [0.003, 0.007, 0.018], horizon: [0.05, 0.15, 0.21], floor: [0.03, 0.08, 0.11], air: 0.45, stars: 2600, galaxy: 0.35, sunSize: 0.00004,
      aurora: { low: [0.1, 1, 0.55], high: [0.14, 0.3, 0.85], amount: 0.95 },
      planet: { dir: [0.45, 0.3, -0.84], size: 0.27, kind: "gas", a: [0.5, 0.33, 0.2], b: [0.72, 0.58, 0.42], c: [0.36, 0.15, 0.07], air: [0.5, 0.42, 0.35] },
    },
    sun: [-0.55, 0.32, -0.62], sunColor: [0.86, 0.94, 1], sunPower: 4, hemiSky: [0.32, 0.62, 0.75], hemiGround: [0.2, 0.36, 0.44], hemiPower: 1.2,
    haze: [0.045, 0.125, 0.17], hazeSun: [0.18, 0.28, 0.33], hazeDensity: 0.0012,
    lo: [0.17, 0.34, 0.44], hi: [0.6, 0.72, 0.78], stone: [0.3, 0.44, 0.52], rock: [0.16, 0.33, 0.43], rockHi: [0.58, 0.72, 0.78],
    dust: [0.62, 0.72, 0.77], roadDust: 0.45, roofDust: 0.95, ripples: 0.35, craters: 0.12, cracks: 0.85, crackColor: [0.2, 0.085, 0.045], crackSize: 34, groundRough: 0.34,
    road: [0.05, 0.095, 0.125], roadRough: 0.26, relief: "peaks", reliefHeight: 0.55,
    air: [0.85, 0.95, 1], airAmount: 0.5, wake: [0.62, 0.74, 0.8], wakeAmount: 0.45, rim: [0.03, 0.1, 0.13],
  },

  // The Moon, with Earth over the domes.
  tranquility: {
    ...VACUUM,
    city: { tall: ["bulge", "tiers", "needle", "twist"], low: ["dome", "dome", "arena", "vaults"], height: 0.85, density: 0.85, glass: [0.09, 0.08, 0.06], metal: [0.5, 0.46, 0.38], warm: [1, 0.78, 0.42], cool: [1, 0.93, 0.8], stripA: [1, 0.66, 0.1], stripB: [1, 0.85, 0.45], lit: 0.42 },
    sky: {
      top: [0.0015, 0.0015, 0.002], horizon: [0.002, 0.002, 0.003], floor: [0.05, 0.05, 0.05], air: 0, stars: 3400, galaxy: 0.55, sunSize: 0.00007,
      planet: { dir: [0.74, 0.42, 0.5], size: 0.11, kind: "earth", a: [0.012, 0.05, 0.13], b: [0.07, 0.11, 0.035], c: [0.26, 0.18, 0.09], air: [0.2, 0.46, 1] },
    },
    sun: [0.45, 0.33, -0.8], sunPower: 5.4, roadPlates: 1, road: [0.1, 0.105, 0.115],
  },

  // Titan-like violet dusk on a ringed giant's moon.
  saturn: {
    ...VACUUM,
    city: { tall: ["sails", "tiers", "twist", "arch", "needle"], low: ["arena", "dome", "pods"], height: 0.95, density: 0.85, glass: [0.08, 0.08, 0.15], metal: [0.46, 0.43, 0.52], warm: [1, 0.76, 0.55], cool: [0.5, 0.65, 1], stripA: [0.12, 0.36, 1], stripB: [0.85, 0.5, 1], lit: 0.45 },
    sky: {
      top: [0.012, 0.01, 0.026], horizon: [0.2, 0.135, 0.22], floor: [0.08, 0.058, 0.08], air: 0.7, stars: 2200, galaxy: 0.25, sunSize: 0.00004,
      planet: { dir: [0.62, 0.3, 0.72], size: 0.21, kind: "gas", a: [0.6, 0.45, 0.27], b: [0.82, 0.68, 0.46], c: [0.42, 0.29, 0.17], air: [0.6, 0.48, 0.34], rings: true },
    },
    sun: [-0.35, 0.3, 0.88], sunColor: [1, 0.85, 0.72], sunPower: 4.2, hemiSky: [0.6, 0.48, 0.78], hemiGround: [0.3, 0.22, 0.3], hemiPower: 1.25,
    haze: [0.16, 0.108, 0.17], hazeSun: [0.42, 0.28, 0.26], hazeDensity: 0.0015,
    lo: [0.12, 0.09, 0.12], hi: [0.33, 0.26, 0.29], stone: [0.08, 0.06, 0.08], rock: [0.085, 0.062, 0.085], rockHi: [0.27, 0.21, 0.24],
    dust: [0.32, 0.25, 0.27], roadDust: 0.5, roofDust: 0.7, ripples: 0.7, craters: 0.4,
    road: [0.06, 0.053, 0.068], roadRough: 0.62, relief: "peaks", reliefHeight: 1.05,
    air: [0.85, 0.7, 0.9], airAmount: 0.36, wake: [0.5, 0.4, 0.45], wakeAmount: 0.42, rim: [0.07, 0.05, 0.1],
  },

  // Night-side cargo highway: wet black deck, city light, violet nebula.
  hyperlane: {
    ...VACUUM,
    city: { tall: ["twist", "sails", "tiers", "bulge", "twist"], low: ["arena", "tiers", "pods"], height: 1.35, density: 1.25, glass: [0.045, 0.06, 0.08], metal: [0.3, 0.33, 0.38], warm: [1, 0.8, 0.55], cool: [0.5, 1, 0.72], stripA: [0.05, 1, 0.32], stripB: [0.55, 0.3, 1], lit: 0.55 },
    sky: {
      top: [0.003, 0.003, 0.01], horizon: [0.02, 0.022, 0.06], floor: [0.006, 0.007, 0.018], air: 0.3, stars: 3000, galaxy: 0.3, sunSize: 0.00003,
      nebula: { a: [0.3, 0.06, 0.55], b: [0.03, 0.26, 0.42], amount: 0.7 },
    },
    sun: [-0.6, 0.5, -0.55], sunColor: [0.72, 0.82, 1], sunPower: 2.4, hemiSky: [0.42, 0.42, 0.85], hemiGround: [0.12, 0.3, 0.2], hemiPower: 1.1,
    haze: [0.014, 0.017, 0.045], hazeSun: [0.05, 0.05, 0.11], hazeDensity: 0.0013, exposure: 1.2, bloom: 0.62,
    lo: [0.035, 0.04, 0.055], hi: [0.075, 0.082, 0.105], stone: [0.03, 0.034, 0.045], rock: [0.03, 0.034, 0.05], rockHi: [0.085, 0.09, 0.12],
    dust: [0.07, 0.075, 0.09], roadDust: 0.08, roofDust: 0.1, craters: 0, plates: 9, glow: [0.03, 0.75, 0.28], groundRough: 0.3,
    road: [0.028, 0.031, 0.044], roadRough: 0.34, roadPlates: 0.6, edgeGlow: 2.2, relief: "none", rocks: 0, airAmount: 0.1, wakeAmount: 0.1, rim: [0.05, 0.07, 0.16],
  },

  // Obsidian shelf at the edge of a black hole, lit by its disc.
  horizon: {
    ...VACUUM,
    city: { tall: ["crystal", "arch", "sails", "needle", "crystal"], low: ["arena", "dome", "pods"], height: 0.95, density: 0.8, glass: [0.08, 0.05, 0.1], metal: [0.3, 0.25, 0.32], warm: [1, 0.62, 0.36], cool: [0.75, 0.45, 1], stripA: [0.55, 0.16, 1], stripB: [0.1, 0.8, 0.8], lit: 0.45 },
    sky: {
      top: [0.002, 0.0015, 0.004], horizon: [0.05, 0.018, 0.012], floor: [0.014, 0.007, 0.008], air: 0.3, stars: 2800, galaxy: 0.35, sunSize: 0,
      nebula: { a: [0.3, 0.05, 0.22], b: [0.42, 0.12, 0.03], amount: 0.45 },
      planet: { dir: [-0.55, 0.36, 0.75], size: 0.15, kind: "hole", a: [1, 0.86, 0.66], b: [1, 0.42, 0.1], c: [1, 0.9, 0.75], air: [0, 0, 0] },
    },
    sun: [-0.55, 0.36, 0.75], sunColor: [1, 0.66, 0.38], sunPower: 4.6, hemiSky: [0.5, 0.34, 0.62], hemiGround: [0.3, 0.15, 0.12], hemiPower: 0.95,
    haze: [0.04, 0.017, 0.016], hazeSun: [0.12, 0.05, 0.025], hazeDensity: 0.0013, bloom: 0.55,
    lo: [0.05, 0.043, 0.052], hi: [0.135, 0.112, 0.122], stone: [0.035, 0.03, 0.036], rock: [0.04, 0.033, 0.04], rockHi: [0.15, 0.115, 0.115],
    dust: [0.12, 0.095, 0.1], roadDust: 0.3, roofDust: 0.4, craters: 0.5, cracks: 0.7, crackColor: [0.012, 0.01, 0.014], crackSize: 22, glow: [0.5, 0.12, 0.85], groundRough: 0.45,
    road: [0.045, 0.04, 0.05], roadRough: 0.4, edgeGlow: 1.6, relief: "peaks", reliefHeight: 0.9,
    air: [1, 0.6, 0.35], airAmount: 0.4, wake: [0.36, 0.27, 0.26], wakeAmount: 0.35, rim: [0.1, 0.05, 0.03],
  },

  // Ribbon through deep space over a dark crystal platform, wrapped in aurora.
  starbridge: {
    ...VACUUM,
    city: { tall: ["sails", "crystal", "twist", "arch", "needle"], low: ["arena", "pods", "dome"], height: 1.1, density: 0.95, glass: [0.05, 0.09, 0.14], metal: [0.4, 0.45, 0.55], warm: [0.8, 0.9, 1], cool: [0.35, 1, 0.92], stripA: [0.06, 0.85, 0.9], stripB: [0.62, 0.3, 1], lit: 0.5 },
    sky: {
      top: [0.003, 0.004, 0.012], horizon: [0.012, 0.03, 0.055], floor: [0.004, 0.008, 0.016], air: 0.25, stars: 3400, galaxy: 0.4, sunSize: 0.00003,
      nebula: { a: [0.22, 0.05, 0.5], b: [0.02, 0.36, 0.42], amount: 0.85 },
      aurora: { low: [0.05, 0.85, 0.8], high: [0.5, 0.12, 0.95], amount: 1 },
    },
    sun: [0.4, 0.48, -0.78], sunColor: [0.82, 0.88, 1], sunPower: 3, hemiSky: [0.35, 0.6, 0.85], hemiGround: [0.22, 0.12, 0.4], hemiPower: 1.15,
    haze: [0.01, 0.024, 0.044], hazeSun: [0.05, 0.08, 0.11], hazeDensity: 0.0011, exposure: 1.15, bloom: 0.6,
    lo: [0.03, 0.045, 0.075], hi: [0.075, 0.11, 0.155], stone: [0.03, 0.045, 0.07], rock: [0.03, 0.045, 0.08], rockHi: [0.1, 0.15, 0.21],
    dust: [0.1, 0.13, 0.17], roadDust: 0.1, roofDust: 0.15, craters: 0, cracks: 0.9, crackColor: [0.01, 0.02, 0.035], crackSize: 17, glow: [0.08, 0.75, 0.95], groundRough: 0.24,
    road: [0.032, 0.05, 0.082], roadRough: 0.38, edgeGlow: 2.2, relief: "none", rocks: 0.35, air: [0.5, 0.9, 1], airAmount: 0.45, wake: [0.2, 0.35, 0.42], wakeAmount: 0.18, rim: [0.04, 0.1, 0.16],
  },

  // Dark, cratered dwarf planet with bright salt.
  ceres: {
    ...VACUUM,
    city: { tall: ["needle", "rocket", "mast", "tiers"], low: ["vaults", "tanks", "dome", "dome"], height: 0.65, density: 0.8, glass: [0.09, 0.08, 0.065], metal: [0.44, 0.4, 0.34], warm: [1, 0.7, 0.36], cool: [1, 0.9, 0.7], stripA: [1, 0.45, 0.06], stripB: [1, 0.8, 0.3], lit: 0.4 },
    sky: { top: [0.0015, 0.0015, 0.002], horizon: [0.003, 0.0025, 0.002], floor: [0.03, 0.026, 0.021], air: 0, stars: 3400, galaxy: 0.7, sunSize: 0.00003 },
    sun: [0.68, 0.3, 0.6], sunColor: [1, 0.93, 0.82], sunPower: 5, hemiPower: 1.15,
    lo: [0.075, 0.066, 0.055], hi: [0.17, 0.15, 0.125], stone: [0.05, 0.045, 0.038], rock: [0.055, 0.048, 0.04], rockHi: [0.16, 0.14, 0.115],
    dust: [0.15, 0.13, 0.108], roadDust: 0.55, roofDust: 0.7, craters: 1.3, road: [0.055, 0.05, 0.044], roadRough: 0.92, reliefHeight: 1.1, rocks: 1.4, wake: [0.4, 0.36, 0.3], wakeAmount: 0.45,
  },

  // Dirty snow venting under violet and teal curtains.
  comet: {
    ...VACUUM,
    city: { tall: ["crystal", "needle", "twist", "mast"], low: ["dome", "vaults", "pods", "dome"], height: 0.8, density: 0.8, glass: [0.06, 0.13, 0.17], metal: [0.44, 0.52, 0.58], warm: [0.9, 0.95, 1], cool: [0.3, 1, 0.95], stripA: [0.03, 0.85, 1], stripB: [0.55, 0.36, 1], lit: 0.42 },
    sky: {
      top: [0.006, 0.004, 0.022], horizon: [0.02, 0.1, 0.12], floor: [0.012, 0.045, 0.055], air: 0.45, stars: 2800, galaxy: 0.45, sunSize: 0.00004,
      aurora: { low: [0.08, 0.85, 0.75], high: [0.45, 0.16, 0.95], amount: 1.1 },
    },
    sun: [0.3, 0.34, 0.86], sunColor: [0.88, 0.95, 1], sunPower: 3.8, hemiSky: [0.36, 0.5, 0.8], hemiGround: [0.16, 0.3, 0.34], hemiPower: 1.15,
    haze: [0.018, 0.08, 0.095], hazeSun: [0.12, 0.2, 0.22], hazeDensity: 0.0014, bloom: 0.5,
    lo: [0.05, 0.075, 0.088], hi: [0.42, 0.52, 0.57], stone: [0.05, 0.06, 0.068], rock: [0.045, 0.06, 0.07], rockHi: [0.28, 0.38, 0.43],
    dust: [0.42, 0.52, 0.56], roadDust: 0.4, roofDust: 0.85, ripples: 0.5, craters: 0.7, groundRough: 0.6,
    road: [0.045, 0.062, 0.072], roadRough: 0.42, edgeGlow: 1.5, relief: "peaks", reliefHeight: 0.75, rocks: 1.2,
    air: [0.8, 0.95, 1], airAmount: 0.6, wake: [0.5, 0.62, 0.68], wakeAmount: 0.45, rim: [0.04, 0.09, 0.13],
  },

  // Fractured basalt asteroid.
  vesta: {
    ...VACUUM,
    city: { tall: ["tiers", "needle", "mast", "bulge"], low: ["vaults", "tanks", "dome", "pods"], height: 0.75, density: 0.8, glass: [0.085, 0.08, 0.08], metal: [0.42, 0.39, 0.38], warm: [1, 0.72, 0.42], cool: [0.4, 0.95, 0.88], stripA: [1, 0.48, 0.14], stripB: [0.08, 0.75, 0.68], lit: 0.42 },
    sky: {
      top: [0.002, 0.002, 0.004], horizon: [0.004, 0.004, 0.007], floor: [0.03, 0.028, 0.03], air: 0, stars: 3200, galaxy: 0.55, sunSize: 0.00003,
      nebula: { a: [0.14, 0.06, 0.26], b: [0.03, 0.18, 0.2], amount: 0.35 },
    },
    sun: [-0.72, 0.34, 0.5], sunColor: [1, 0.92, 0.84], sunPower: 4.8,
    lo: [0.075, 0.07, 0.074], hi: [0.17, 0.155, 0.155], rock: [0.06, 0.055, 0.06], rockHi: [0.18, 0.16, 0.158],
    dust: [0.16, 0.145, 0.143], roadDust: 0.42, roofDust: 0.6, craters: 0.9, cracks: 0.75, crackColor: [0.018, 0.016, 0.019], crackSize: 24, glow: [0.16, 0.055, 0.012],
    road: [0.058, 0.056, 0.062], roadRough: 0.6, relief: "peaks", reliefHeight: 0.8, rocks: 1.3,
  },
};

/* ---------- tiling detail texture: rg = surface slope, b = height, a = grit ---------- */

const makeDetail = (size: number): THREE.DataTexture => {
  let seed = 1337;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const lattice = (cells: number) => Float32Array.from({ length: cells * cells }, rnd);
  const height = new Float32Array(size * size);
  const addNoise = (cells: number, amp: number) => {
    const g = lattice(cells);
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * cells;
      const y0 = Math.floor(fy);
      const ty = fy - y0;
      const sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * cells;
        const x0 = Math.floor(fx);
        const tx = fx - x0;
        const sx = tx * tx * (3 - 2 * tx);
        const x1 = (x0 + 1) % cells;
        const y1 = (y0 + 1) % cells;
        const a = g[y0 * cells + x0]! * (1 - sx) + g[y0 * cells + x1]! * sx;
        const b = g[y1 * cells + x0]! * (1 - sx) + g[y1 * cells + x1]! * sx;
        height[y * size + x]! += (a * (1 - sy) + b * sy) * amp;
      }
    }
  };
  for (const [cells, amp] of [[4, 0.3], [8, 0.24], [16, 0.17], [32, 0.11], [64, 0.07], [128, 0.05]] as const) addNoise(cells, amp);
  // Pebbles: half-buried domes of mixed size.
  const grit = new Float32Array(size * size);
  const pebbles = Math.round(size * 1.7);
  for (let i = 0; i < pebbles; i++) {
    const r = (0.0025 + 0.013 * rnd() ** 5) * size;
    const px = rnd() * size;
    const py = rnd() * size;
    const lift = 0.1 + 0.16 * rnd();
    const tint = 0.4 + 0.6 * rnd();
    const R = Math.ceil(r);
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const d = Math.hypot(dx, dy) / r;
        if (d >= 1) continue;
        const k = (((Math.floor(py) + dy + size) % size) * size) + ((Math.floor(px) + dx + size) % size);
        height[k]! += lift * Math.sqrt(1 - d * d) * (r / (0.012 * size));
        grit[k] = Math.max(grit[k]!, tint * Math.min(1, (1 - d) * 3));
      }
    }
  }
  const out = new Uint8Array(size * size * 4);
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  const slope = size / 34;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const k = y * size + x;
      const hx = height[y * size + ((x + 1) % size)]! - height[y * size + ((x - 1 + size) % size)]!;
      const hy = height[((y + 1) % size) * size + x]! - height[((y - 1 + size) % size) * size + x]!;
      out[k * 4] = byte(0.5 - hx * slope * 0.5);
      out[k * 4 + 1] = byte(0.5 - hy * slope * 0.5);
      out[k * 4 + 2] = byte(height[k]!);
      out[k * 4 + 3] = byte(grit[k]!);
    }
  }
  const tex = new THREE.DataTexture(out, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
};

/* ---------- second tile: r = distance to a fracture, g = plate id, ba = crater slope ---------- */

const makeCells = (size: number): THREE.DataTexture => {
  let seed = 4242;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const n = 6;
  const pts = Array.from({ length: n * n }, () => [rnd(), rnd(), rnd()] as const);
  const bowl = new Float32Array(size * size);
  for (let i = 0; i < 46; i++) {
    const r = (0.012 + 0.085 * rnd() ** 3) * size;
    const px = Math.floor(rnd() * size);
    const py = Math.floor(rnd() * size);
    const R = Math.ceil(r * 1.6);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const d = Math.hypot(dx, dy) / r;
      if (d > 1.6) continue;
      // Bowl, raised rim, then ejecta falling away.
      const h = d < 1 ? -0.62 + 0.92 * d * d * d : 0.3 * (1 - (d - 1) / 0.6) ** 2;
      bowl[((py + dy + size) % size) * size + ((px + dx + size) % size)]! += h * r;
    }
  }
  const out = new Uint8Array(size * size * 4);
  const wob = (x: number, y: number) => 0.09 * Math.sin((x * 3 + y * 2) * Math.PI * 2) + 0.05 * Math.sin((x * 7 - y * 5) * Math.PI * 2);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x / size) * n + wob(x / size, y / size);
    const v = (y / size) * n + wob(y / size, x / size);
    let d1 = 9;
    let d2 = 9;
    let id = 0;
    const cu = Math.floor(u);
    const cv = Math.floor(v);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const p = pts[((cv + j + n) % n) * n + ((cu + i + n) % n)]!;
      const d = Math.hypot(cu + i + p[0] - u, cv + j + p[1] - v);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        id = p[2];
      } else if (d < d2) d2 = d;
    }
    const k = (y * size + x) * 4;
    const at = (xx: number, yy: number) => bowl[((yy + size) % size) * size + ((xx + size) % size)]!;
    out[k] = Math.min(255, (d2 - d1) * 255);
    out[k + 1] = id * 255;
    out[k + 2] = Math.max(0, Math.min(255, 127.5 - (at(x + 1, y) - at(x - 1, y)) * 48));
    out[k + 3] = Math.max(0, Math.min(255, 127.5 - (at(x, y + 1) - at(x, y - 1)) * 48));
  }
  const tex = new THREE.DataTexture(out, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
};

/* ---------- shared GLSL ---------- */

const HAZE_GLSL = /* glsl */ `
vec3 marsHaze(vec3 col, vec3 wpos) {
  vec3 ray = wpos - cameraPosition;
  float d = length(ray);
  vec3 v = ray / max(d, 0.001);
  // Dust hugs the canyon floor, so high rims stay clearer than the ground at the same range.
  float thick = mix(1.0, 0.55, smoothstep(10.0, 160.0, wpos.y));
  float f = 1.0 - exp(-pow(d * uHazeD * thick, 1.25));
  float s = max(dot(v, uSunDir), 0.0);
  return mix(col, mix(uHaze, uHazeSun, pow(s, 5.0) * 0.75), f);
}`;

const FRAG_HEAD = /* glsl */ `
varying vec3 vMarsW;
uniform sampler2D uDetail;
uniform vec3 uSunDir;
uniform vec3 uHaze;
uniform vec3 uHazeSun;
uniform float uHazeD;
uniform sampler2D uCells;
uniform vec3 uLo, uHi, uStone, uRock, uRockHi, uDust, uCrackCol, uGlow, uRoad, uRim;
uniform float uRoadDust, uRoofDust, uRipple, uCrater, uCrack, uCrackM, uPlate, uGroundRough, uRoadRough, uRoadPlate, uEdgeGlow;
${HAZE_GLSL}
// Fracture network at two sizes. x = line strength, y = heart of the line, z = plate id.
vec3 marsCracks(vec2 p) {
  vec4 a = texture2D(uCells, p / (uCrackM * 6.0));
  vec4 b = texture2D(uCells, mat2(0.8, -0.6, 0.6, 0.8) * p / (uCrackM * 1.9) + 0.2);
  float wide = 1.0 - smoothstep(0.0, 0.10, a.r);
  float thin = (1.0 - smoothstep(0.0, 0.13, b.r)) * 0.55;
  return vec3(max(wide, thin), 1.0 - smoothstep(0.0, 0.045, a.r), a.g);
}
vec3 marsPlates(vec2 p, float size) {
  vec2 q = p / size;
  vec2 cell = floor(q);
  vec2 g = abs(fract(q) - 0.5);
  float w = max(fwidth(q.x) + fwidth(q.y), 0.004);
  float seam = smoothstep(0.5 - 0.012 - w, 0.5 - 0.004, max(g.x, g.y)) * (1.0 - smoothstep(0.1, 0.5, w));
  float id = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
  return vec3(seam, id, 0.0);
}
vec3 marsBump = vec3(0.0);
float marsRough = 0.95;
float marsMetal = -1.0;
vec4 marsTri(vec3 p, vec3 n, float s) {
  vec3 w = pow(abs(n), vec3(4.0));
  w /= (w.x + w.y + w.z);
  return texture2D(uDetail, p.zy * s) * w.x + texture2D(uDetail, p.xz * s) * w.y + texture2D(uDetail, p.xy * s) * w.z;
}
// Two rotated scales of the same tile, so the repeat never lines up.
vec4 marsPlan(vec2 p, float s) {
  vec4 a = texture2D(uDetail, p * s);
  vec4 b = texture2D(uDetail, mat2(0.8, 0.6, -0.6, 0.8) * p * s * 0.37 + 0.31);
  return a * 0.6 + b * 0.4;
}
float marsMacro(vec2 p) {
  return texture2D(uDetail, p * 0.0031).b * 0.6 + texture2D(uDetail, mat2(0.6, 0.8, -0.8, 0.6) * p * 0.0107).b * 0.4;
}`;

/** Runs after the base colour is known. gN = true surface normal in world space. */
const SURFACE: Record<Exclude<Kind, keyof typeof ART_SURFACE>, string> = {
  built: /* glsl */ `
    vec4 dt = marsTri(vMarsW, gN, 0.09);
    vec4 fine = marsTri(vMarsW, gN, 0.7);
    // Near-black paint reads as a hole. Lift it to weathered metal.
    float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    diffuseColor.rgb += vec3(0.055, 0.045, 0.040) * (1.0 - smoothstep(0.0, 0.12, lum));
    diffuseColor.rgb *= 0.72 + 0.5 * dt.b + 0.12 * fine.b;
    float up = smoothstep(0.35, 0.95, gN.y);
    float stain = smoothstep(0.5, 0.78, dt.b) * 0.32;
    float dust = clamp(up * (0.45 + 0.6 * dt.b) + stain, 0.0, 0.88) * uRoofDust;
    // Lit panes stay clean.
    dust *= 1.0 - smoothstep(0.02, 0.2, dot(totalEmissiveRadiance, vec3(0.33)));
    diffuseColor.rgb = mix(diffuseColor.rgb, uDust, dust);
    marsRough = mix(0.5, 0.96, dust);
    marsBump = vec3(fine.r - 0.5, 0.0, fine.g - 0.5) * 0.3;
    // Undersides of decks and bridges: ribbed panels with rows of lamps, not a black hole.
    float below = smoothstep(0.7, 0.95, abs(gN.y)) * step(cameraPosition.y + 0.5, vMarsW.y);
    if (below > 0.0) {
      vec2 g = vMarsW.xz / vec2(7.0, 7.0);
      vec2 f = abs(fract(g) - 0.5);
      vec2 w = fwidth(g) + 0.002;
      float rib = max(smoothstep(0.44 - w.x, 0.46, f.x), smoothstep(0.44 - w.y, 0.46, f.y));
      float lamp = (1.0 - smoothstep(0.03, 0.03 + w.x * 1.5, f.x)) * (1.0 - smoothstep(0.24, 0.24 + w.y * 1.5, f.y));
      float spill = exp(-f.x * 7.0) * (1.0 - smoothstep(0.1, 0.5, f.y) * 0.7);
      vec3 plate = uCMetal * (0.55 + 0.4 * dt.b) * mix(1.0, 0.5, rib);
      diffuseColor.rgb = mix(diffuseColor.rgb, plate, below);
      totalEmissiveRadiance += below * (plate * (0.10 + 0.6 * spill) + mix(uCCool, uCStripA, 0.3) * lamp * 1.3);
    }`,
  trim: /* glsl */ `
    marsRough = 0.55;
    totalEmissiveRadiance += diffuseColor.rgb * uEdgeGlow;`,
  city: CITY_SURFACE,
  ship: /* glsl */ `
    marsRough = -1.0;
    float edgeOn = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
    totalEmissiveRadiance += uRim * edgeOn * edgeOn * edgeOn * 1.4;`,
};

const col = (c: RGB) => ({ value: new THREE.Vector3(...c) });
const sharedUniforms = (w: World, art: ArtLook, sun: THREE.Vector3, detail: THREE.Texture, cells: THREE.Texture, ground: THREE.Texture) => ({
  uGround: { value: ground }, uGM: { value: art.groundM }, uLine: col(art.line), uCurbA: col(art.curbA), uCurbB: col(art.curbB),
  uWallA: col(art.wallA), uWallB: col(art.wallB), uWallGlow: { value: art.wallGlow }, uRainbow: { value: art.rainbow },
  uDetail: { value: detail }, uCells: { value: cells },
  uSunDir: { value: sun }, uHaze: col(w.haze), uHazeSun: col(w.hazeSun), uHazeD: { value: w.hazeDensity },
  uLo: col(w.lo), uHi: col(w.hi), uStone: col(w.stone), uRock: col(w.rock), uRockHi: col(w.rockHi), uDust: col(w.dust),
  uCrackCol: col(w.crackColor), uGlow: col(w.glow), uRoad: col(w.road), uRim: col(w.rim),
  uRoadDust: { value: w.roadDust }, uRoofDust: { value: w.roofDust }, uRipple: { value: w.ripples }, uCrater: { value: w.craters },
  uCrack: { value: w.cracks }, uCrackM: { value: w.crackSize }, uPlate: { value: w.plates }, uGroundRough: { value: w.groundRough },
  uCGlass: col(w.city.glass), uCMetal: col(w.city.metal), uCWarm: col(w.city.warm), uCCool: col(w.city.cool),
  uCStripA: col(w.city.stripA), uCStripB: col(w.city.stripB), uCLit: { value: w.city.lit },
  uRoadRough: { value: w.roadRough }, uRoadPlate: { value: w.roadPlates }, uEdgeGlow: { value: w.edgeGlow },
});

/** These carry a place on the road at every point, so lines and stripes can be painted exactly. */
const PAINTED = new Set<Kind>(["road", "curb", "wall"]);

const patch = (mat: LitMaterial, kind: Kind, uniforms: Record<string, THREE.IUniform>) => {
  mat.userData.mars = kind;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vMarsW;${kind === "city" ? CITY_VERT_HEAD : ""}${PAINTED.has(kind) ? "attribute vec3 aRoad; varying vec3 vRoad;" : ""}`)
      .replace("#include <project_vertex>", `#include <project_vertex>
        vec4 marsP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          marsP = instanceMatrix * marsP;
        #endif
        vMarsW = (modelMatrix * marsP).xyz;${PAINTED.has(kind) ? "vRoad = aRoad;" : ""}${kind === "city" ? CITY_VERT : ""}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAG_HEAD}${kind === "city" ? CITY_FRAG_HEAD : kind === "built" ? "uniform vec3 uCMetal, uCCool, uCStripA;" : ""}${ART_HEAD}${PAINTED.has(kind) ? "varying vec3 vRoad;" : ""}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec3 gN = normalize(cross(dFdx(vMarsW), dFdy(vMarsW)));
        { ${{ ...SURFACE, ...ART_SURFACE }[kind]} }`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nif (marsRough >= 0.0) roughnessFactor = marsRough;")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nif (marsMetal >= 0.0) metalnessFactor = marsMetal;")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(marsBump, 0.0)).xyz);")
      // A low sun mirrored in the road would hide the racers ahead, so keep the sheen and drop the glare.
      .replace("#include <aomap_fragment>", ["road", "sand", "verge"].includes(kind) ? "#include <aomap_fragment>\nreflectedLight.directSpecular *= 0.22;" : "#include <aomap_fragment>")
      // Haze goes in before tone mapping, on phones and desktop alike.
      .replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.rgb = marsHaze(gl_FragColor.rgb, vMarsW);")
      .replace("#include <fog_fragment>", "");
  };
  mat.customProgramCacheKey = () => `world-${kind}`;
  mat.needsUpdate = true;
  return mat;
};

/* ---------- sky ---------- */

const makeMarsSky = (sun: THREE.Vector3, w: World) => {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: { uSunDir: { value: sun }, uHaze: col(w.haze), uHazeSun: col(w.hazeSun), uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 uSunDir;
      uniform vec3 uHaze;
      uniform vec3 uHazeSun;
      uniform float uTime;
      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * n2(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
      void main() {
        vec3 d = normalize(vDir);
        float up = max(d.y, 0.0);
        float s = max(dot(d, uSunDir), 0.0);
        vec3 col = mix(uHaze, vec3(0.34, 0.205, 0.135), smoothstep(0.0, 0.34, up));
        col = mix(col, vec3(0.135, 0.092, 0.075), smoothstep(0.25, 1.0, up));
        col = mix(col, uHazeSun, pow(s, 5.0) * 0.75 * (1.0 - smoothstep(0.0, 0.5, up) * 0.5));
        // Fine Martian dust scatters blue forward, so the glow round the sun is blue-white.
        col += vec3(0.30, 0.40, 0.52) * pow(s, 26.0) * 0.75;
        col += vec3(0.75, 0.88, 1.0) * pow(s, 420.0) * 1.6;
        // Thin, high ice cloud.
        vec2 q = d.xz / (up + 0.16);
        float c = smoothstep(0.52, 0.86, fbm(q * vec2(0.9, 2.6) + uTime * 0.004)) * smoothstep(0.05, 0.3, up);
        col += vec3(0.20, 0.15, 0.125) * c * (0.5 + s);
        // The sun looks about two thirds of its size from Earth.
        col += vec3(1.0, 0.95, 0.88) * smoothstep(0.99990, 0.99996, s) * 22.0;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat);
  mesh.name = "marsSky";
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return { mesh, mat };
};

/* ---------- hills and canyon walls ---------- */

const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const noise = (x: number, y: number) => {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy) * (1 - ux) + hash(ix + 1, iy) * ux;
  const b = hash(ix, iy + 1) * (1 - ux) + hash(ix + 1, iy + 1) * ux;
  return a * (1 - uy) + b * uy;
};
const fbm = (x: number, y: number, oct = 5) => {
  let s = 0;
  let a = 0.5;
  for (let i = 0; i < oct; i++) {
    s += a * noise(x, y);
    x = x * 2.03 + 5.2;
    y = y * 2.03 + 1.3;
    a *= 0.5;
  }
  return s;
};

const makeRelief = (w: World, cx: number, cz: number, inner: number, phone: boolean) => {
  const around = phone ? 200 : 420;
  const rings = phone ? 44 : 92;
  const outer = 1500;
  const pos = new Float32Array((around + 1) * (rings + 1) * 3);
  const smooth = THREE.MathUtils.smoothstep;
  let k = 0;
  for (let j = 0; j <= rings; j++) {
    const f = j / rings;
    const r = inner + (outer - inner) * f ** 1.5;
    for (let i = 0; i <= around; i++) {
      const a = ((i % around) / around) * Math.PI * 2;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      // Rim distance wanders, with side canyons and free-standing mesas cut out of it.
      const shape = fbm(x * 0.0042 + 11, z * 0.0042 + 3);
      const fluting = fbm(x * 0.021, z * 0.021, 3) - 0.45;
      const reach = smooth(r, inner * 1.05, inner * 1.9);
      const wall = shape * 0.72 + reach * 0.42 + fluting * 0.1;
      // Two cliff bands with a talus slope between them.
      let h: number;
      if (w.relief === "mesa") h = smooth(wall, 0.36, 0.5) * 24 + smooth(wall, 0.52, 0.58) * 62 + smooth(wall, 0.6, 0.72) * 22 + smooth(wall, 0.73, 0.79) * 85;
      else if (w.relief === "peaks") {
        const ridge = 1 - Math.abs(fbm(x * 0.0062 + 40, z * 0.0062 + 9) * 2 - 0.96);
        const spur = 1 - Math.abs(fbm(x * 0.019 + 7, z * 0.019, 4) * 2 - 0.95);
        h = ridge ** 5 * (0.35 + reach) * 210 + spur ** 3 * 34 * (0.3 + reach);
      } else h = smooth(shape, 0.3, 0.72) * (20 + reach * 105);
      h *= w.reliefHeight;
      h += (fbm(x * 0.03, z * 0.03, 4) - 0.45) * (5 + h * 0.1);
      h *= smooth(r, inner, inner * 1.22);
      const y = -3 + h;
      pos[k++] = x;
      pos[k++] = y;
      pos[k++] = z;
    }
  }
  const idx: number[] = [];
  const row = around + 1;
  for (let j = 0; j < rings; j++) for (let i = 0; i < around; i++) {
    const a = j * row + i;
    idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // Close the lighting seam where the ring meets itself.
  const nrm = geo.getAttribute("normal") as THREE.BufferAttribute;
  for (let j = 0; j <= rings; j++) nrm.setXYZ(j * row + around, nrm.getX(j * row), nrm.getY(j * row), nrm.getZ(j * row));
  return geo;
};

const makeRockGeo = (seed: number, detail = 2) => {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const p = geo.getAttribute("position") as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const big = fbm(v.x * 1.4 + seed, v.y * 1.4 + v.z * 1.9 + seed * 2, 3);
    v.multiplyScalar(0.55 + big * 0.95);
    // Flat broken faces rather than a round potato.
    v.x = Math.max(-0.78, Math.min(0.7, v.x));
    v.y = Math.min(0.55, v.y) * 0.8;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals(); // non-indexed, so faces stay faceted
  return geo;
};

/* ---------- final grade ---------- */

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uSat: { value: 1 } },
  vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: /* glsl */ `
    varying vec2 vUv;
    uniform sampler2D tDiffuse;
    uniform float uTime, uSat;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 p = vUv - 0.5;
      c.rgb = mix(vec3(dot(c.rgb, vec3(0.2126, 0.7152, 0.0722))), c.rgb, uSat);
      c.rgb = mix(c.rgb, c.rgb * c.rgb * (3.0 - 2.0 * c.rgb), 0.1);
      c.rgb *= 1.0 - dot(p, p) * 0.28;
      float g = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453);
      c.rgb += (g - 0.5) * 0.007;
      gl_FragColor = c;
    }`,
};

export function createWorldLook(plain: World, o: {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  curve: THREE.Curve<THREE.Vector3>;
  sun: THREE.DirectionalLight;
  oldSkies: THREE.Object3D[];
  ship: THREE.Object3D;
  rivals: THREE.Object3D[];
  /** 0 when the ship is parked, about 1 at top speed, and 0 while it is airborne. */
  dustPower: () => number;
  phone: boolean;
  softwareGL: boolean;
  /** Graphics level to load with. */
  level: Level;
  center: { x: number; z: number };
  radius: number;
  /** Landmark statues that stay. The generated city leaves room for them. */
  landmarksUrl: string;
  halfWidthAt: (t: number) => number;
  seed: number;
  theme: string;
  life: LifeHooks;
}): WorldLook {
  const { scene, camera, renderer, phone } = o;
  let level: Level = phone ? 1 : o.level;
  /** Shadows and glow. */
  const high = !phone && level >= 2;
  /** The costlier paint and glass as well. */
  const rich = !phone && level >= 3;
  let lod: Lod | null = null;
  const owned: { dispose: () => void }[] = [];
  const own = <T extends { dispose: () => void }>(x: T) => {
    owned.push(x);
    return x;
  };
  const added: THREE.Object3D[] = [];
  const add = (obj: THREE.Object3D) => {
    added.push(obj);
    scene.add(obj);
  };

  const art = ART[o.theme] ?? ART.valles!;
  const w: World = { ...plain, ...art.world };
  const sunDir = new THREE.Vector3(...w.sun).normalize();
  const sunColor = new THREE.Color(...w.sunColor);
  let groundReady: () => void = () => {};
  const groundLoaded = new Promise<void>((r) => (groundReady = r));
  const groundTex = own(new THREE.TextureLoader().load(`/spike/gnd/${art.ground}${phone ? "-lite" : ""}.webp`, () => groundReady(), undefined, () => groundReady()));
  groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
  groundTex.anisotropy = phone ? 4 : 8;
  // The alpha channel is data here, so it must not darken the rest.
  groundTex.premultiplyAlpha = false;
  const uniforms = sharedUniforms(w, art, sunDir, own(makeDetail(phone ? 256 : 512)), own(makeCells(phone ? 256 : 512)), groundTex);
  // Powder needs no highlights, so it gets the cheap material. Ice and metal decks do.
  const shiny = w.groundRough < 0.8;
  const surface = (kind: Kind) => own(patch(
    shiny && (kind === "sand" || kind === "verge") ? new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0 }) : new THREE.MeshLambertMaterial({ color: 0xffffff }),
    kind, uniforms,
  )) as THREE.MeshLambertMaterial | THREE.MeshStandardMaterial;

  const marsSky = w.sky ? null : makeMarsSky(sunDir, w);
  if (marsSky) {
    own(marsSky.mat);
    own(marsSky.mesh.geometry);
  }

  let life: Life | null = null;
  let scenery: Scenery | null = null;
  let composer: EffectComposer | null = null;
  let grade: ShaderPass | null = null;
  let time = 0;
  let lastTick = 0;
  let disposed = false;

  const pawSpots: { x: number; z: number; r: number }[] = [];
  const landmarks: Promise<Keepout[]> = fetch(o.landmarksUrl)
    .then((r) => (r.ok ? (r.json() as Promise<{ props: { file: string; position: [number, number, number]; footprintRadiusM?: number }[] }>) : { props: [] }))
    .then((j) => {
      for (const p of j.props) if (BORROWED.test(p.file) && /monument|starship|lion/.test(p.file)) pawSpots.push({ x: p.position[0], z: p.position[2], r: Math.max(5, p.footprintRadiusM ?? 5) });
      return j.props.filter((p) => !BORROWED.test(p.file)).map((p) => ({ x: p.position[0], z: p.position[2], r: Math.max(5, p.footprintRadiusM ?? 5) + 4 }));
    })
    .catch(() => []);

  /* --- lights and air --- */
  const setLights = () => {
    for (const s of o.oldSkies) s.visible = false;
    scene.background = null;
    if (marsSky) add(marsSky.mesh);
    scene.fog = new THREE.FogExp2(new THREE.Color(...w.haze).getHex(), w.hazeDensity);
    scene.traverse((obj) => {
      const amb = obj as THREE.AmbientLight;
      if (amb.isAmbientLight) amb.intensity = 0;
      const hemi = obj as THREE.HemisphereLight;
      if (hemi.isHemisphereLight) {
        hemi.color.setRGB(...w.hemiSky);
        hemi.groundColor.setRGB(...w.hemiGround);
        hemi.intensity = w.hemiPower;
      }
    });
    o.sun.color.copy(sunColor);
    o.sun.intensity = w.sunPower;
    o.sun.position.copy(sunDir).multiplyScalar(200);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = w.exposure;

    const pm = new THREE.PMREMGenerator(renderer);
    let env: THREE.WebGLRenderTarget;
    if (w.sky) {
      const built = own(buildSky(renderer, w.sky, sunDir, sunColor, phone));
      scene.background = built.target.texture;
      if (built.stars) add(built.stars);
      env = pm.fromCubemap(built.target.texture);
    } else {
      const probe = new THREE.Scene();
      const probeSky = makeMarsSky(sunDir, w);
      const floor = new THREE.Mesh(new THREE.CircleGeometry(50, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 0.14, 0.07) }));
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -1;
      probe.add(probeSky.mesh, floor);
      env = pm.fromScene(probe, 0.02);
      probeSky.mat.dispose();
      probeSky.mesh.geometry.dispose();
      floor.geometry.dispose();
      (floor.material as THREE.Material).dispose();
    }
    own(env);
    scene.environment = env.texture;
    scene.environmentIntensity = w.reflections;
    pm.dispose();
  };

  /* --- swap the flat game materials for Mars ones --- */
  const swapped = new Map<THREE.Material, THREE.Material>();
  const rebuilt = (src: THREE.Material, kind: "built" | "trim" | "ship", glossy: boolean) => {
    const lit = src as LitMaterial;
    const isStd = !!(lit as THREE.MeshStandardMaterial).isMeshStandardMaterial;
    const isPhong = !!(lit as THREE.MeshPhongMaterial).isMeshPhongMaterial;
    const isLam = !!(lit as THREE.MeshLambertMaterial).isMeshLambertMaterial;
    if (!isStd && !isPhong && !isLam) return src;
    if (src.userData.mars || src.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return src;
    const hit = swapped.get(src);
    if (hit) return hit;
    if (src.userData.keep) kind = "ship"; // landmark statues keep their own finish
    let out: LitMaterial = lit;
    if (rich && !isStd) {
      out = own(new THREE.MeshStandardMaterial({
        name: src.name,
        color: lit.color.clone(),
        map: lit.map,
        normalMap: isPhong ? lit.normalMap : null,
        emissive: lit.emissive.clone(),
        emissiveMap: lit.emissiveMap,
        emissiveIntensity: lit.emissiveIntensity,
        transparent: src.transparent,
        opacity: src.opacity,
        alphaTest: src.alphaTest,
        side: src.side,
        depthWrite: src.depthWrite,
        roughness: (src.userData.rough as number | undefined) ?? (kind === "ship" ? 0.42 : 0.7),
        metalness: Math.min(0.75, (src.userData.metal as number | undefined) ?? (kind === "ship" ? 0.3 : 0.15)),
      }));
    } else if (rich && glossy && lit.map) {
      // Painted hulls get a lacquer coat over the paint.
      const coat = new THREE.MeshPhysicalMaterial();
      THREE.MeshStandardMaterial.prototype.copy.call(coat, lit as THREE.MeshStandardMaterial);
      coat.defines = { STANDARD: "", PHYSICAL: "" };
      coat.clearcoat = 0.7;
      coat.clearcoatRoughness = 0.16;
      out = own(coat);
    }
    patch(out, kind, uniforms);
    swapped.set(src, out);
    swapped.set(out, out);
    return out;
  };
  const swapTree = (root: THREE.Object3D | undefined, kind: "built" | "trim" | "ship") => {
    const pilots = new Set<THREE.Object3D>();
    root?.traverse((obj) => {
      if (obj.name.startsWith("rider_") || (obj.parent && pilots.has(obj.parent))) pilots.add(obj);
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const next = list.map((m) => rebuilt(m, kind, kind === "ship" && !pilots.has(obj)));
      mesh.material = Array.isArray(mesh.material) ? next : next[0]!;
      const solid = next.every((m) => !!m.userData.mars && !m.transparent);
      if (high && solid) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
  };

  const dressGround = () => {
    const set = (name: string, kind: Kind) => {
      const mesh = scene.getObjectByName(name) as THREE.Mesh | undefined;
      if (!mesh) return;
      const was = mesh.material as THREE.Material;
      const mat = kind === "road" || kind === "curb" || kind === "wall"
        ? own(patch(new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0 }), kind, uniforms))
        : surface(kind);
      mat.polygonOffset = was.polygonOffset;
      mat.polygonOffsetFactor = was.polygonOffsetFactor;
      mat.polygonOffsetUnits = was.polygonOffsetUnits;
      mesh.material = mat;
      mesh.receiveShadow = true;
    };
    set("spikeOffroadGround", "sand");
    set("spikeOffroadBand", "verge");
    const mark = (name: string, at: (u: number, v: number) => [number, number, number]) => {
      const mesh = scene.getObjectByName(name) as THREE.Mesh | undefined;
      const uv = mesh?.geometry.getAttribute("uv") as THREE.BufferAttribute | undefined;
      if (!mesh || !uv) return;
      const out = new Float32Array(uv.count * 3);
      for (let i = 0; i < uv.count; i++) out.set(at(uv.getX(i), uv.getY(i)), i * 3);
      mesh.geometry.setAttribute("aRoad", new THREE.BufferAttribute(out, 3));
    };
    const { surface: S, curb: C } = ROAD_TEX_DEFAULT_SIZES;
    mark("roadSurface", (u, v) => [v * S.across, u * S.along, Math.abs(v) * S.across]);
    mark("roadCurbs", (u, v) => [v, u * C.along, 0]);
    set("roadSurface", "road");
    set("roadCurbs", "curb");
    const dashes = scene.getObjectByName("roadCenter");
    if (dashes) dashes.visible = false; // painted by the road itself now
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry.userData.spikeBarrier) return;
      if (!mesh.name) mesh.name = "raceWall";
      mark(mesh.name, (u, v) => [v, u * BARRIER_ALONG_M, 0]);
      set(mesh.name, "wall");
      if (high) mesh.castShadow = true;
    });
    // Raised branch roads are a bare ribbon. Give them the road surface and solid rock down to the ground.
    const branches: THREE.Mesh[] = [];
    scene.traverse((obj) => {
      // Plain rings and spheres from the first version of the tracks. The city has taken their place.
      if (obj.name.startsWith("landmarks-")) obj.visible = false;
      // Grid boxes read as paint once some of the road shows through.
      if (obj.name.startsWith("gridBox-")) {
        const paint = (obj as THREE.Mesh).material as THREE.Material;
        paint.transparent = true;
        paint.opacity = 0.72;
      }
      if (obj.name === "packBranch") branches.push(obj as THREE.Mesh);
    });
    for (const mesh of branches) {
      const mat = own(patch(new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0, side: THREE.DoubleSide }), "road", uniforms));
      (mesh.material as THREE.Material).dispose();
      mesh.material = mat;
      mesh.receiveShadow = high;
      const top = mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
      const place = new Float32Array(top.count * 3);
      for (let i = 0, run = 0; i + 1 < top.count; i += 2) {
        if (i > 0) run += Math.hypot(top.getX(i) - top.getX(i - 2), top.getZ(i) - top.getZ(i - 2));
        const half = Math.hypot(top.getX(i) - top.getX(i + 1), top.getZ(i) - top.getZ(i + 1)) / 2;
        place.set([-half, run, half, half, run, half], i * 3);
      }
      mesh.geometry.setAttribute("aRoad", new THREE.BufferAttribute(place, 3));
      const pos: number[] = [];
      const idx: number[] = [];
      for (const edge of [0, 1]) {
        const base = pos.length / 3;
        for (let i = edge; i < top.count; i += 2) {
          const inner = edge === 0 ? i + 1 : i - 1;
          const ox = top.getX(i) - top.getX(inner);
          const oz = top.getZ(i) - top.getZ(inner);
          const l = Math.hypot(ox, oz) || 1;
          pos.push(top.getX(i), top.getY(i) - 0.04, top.getZ(i));
          pos.push(top.getX(i) + (ox / l) * 2.2, top.getY(i) - 9, top.getZ(i) + (oz / l) * 2.2);
        }
        for (let i = base; i + 3 < pos.length / 3; i += 2) idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
      }
      const geo = own(new THREE.BufferGeometry());
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const side = surface("cliff");
      side.side = THREE.DoubleSide;
      const bank = new THREE.Mesh(geo, side);
      bank.name = "marsBranchBank";
      bank.receiveShadow = high;
      add(bank);
    }
  };

  /* --- boulders --- */
  const scatterRocks = () => {
    const field = groundFieldFor(o.curve);
    const rockMat = surface("rock");
    const total = Math.round((phone ? 420 : 2000) * w.rocks);
    if (total < 8) return;
    const kinds = 4;
    const dummy = new THREE.Object3D();
    const hit = { t: 0, lateral: 0, hw: 0, edgeDist: 0, side: 1 as 1 | -1 };
    let n = 1;
    const rnd = () => hash(n++, 17.3);
    for (let g = 0; g < kinds; g++) {
      const mesh = new THREE.InstancedMesh(own(makeRockGeo(3.1 + g * 7.7, phone ? 1 : 2)), rockMat, Math.floor(total / kinds));
      mesh.name = "marsRocks";
      let placed = 0;
      for (let tries = 0; tries < mesh.count * 6 && placed < mesh.count; tries++) {
        // Most follow the course, where they are seen.
        const c = o.curve.getPointAt(rnd());
        const a = rnd() * Math.PI * 2;
        const reach = 14 + 110 * rnd() ** 1.6;
        const x = c.x + Math.cos(a) * reach;
        const z = c.z + Math.sin(a) * reach;
        if (Math.hypot(x - o.center.x, z - o.center.z) > o.radius * 0.95) continue;
        field.project(x, z, hit);
        const size = 0.2 + 2.3 * rnd() ** 4;
        if (hit.edgeDist < 9 + size * 2) continue;
        dummy.position.set(x, field.heightAtQuick(x, z) - size * 0.12, z);
        dummy.rotation.set(rnd() * 0.5, rnd() * 6.28, rnd() * 0.5);
        dummy.scale.set(size * (0.8 + rnd() * 0.6), size * (0.7 + rnd() * 0.5), size);
        dummy.updateMatrix();
        mesh.setMatrixAt(placed++, dummy.matrix);
      }
      mesh.count = placed;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.castShadow = high;
      mesh.receiveShadow = high;
      own({ dispose: () => mesh.dispose() });
      add(mesh);
    }
  };

  /* --- airborne dust --- */
  const airCount = phone ? 160 : 500;
  const airGeo = own(new THREE.BufferGeometry());
  airGeo.setAttribute("position", new THREE.BufferAttribute(Float32Array.from({ length: airCount * 3 }, () => Math.random()), 3));
  const airMat = own(new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uPx: { value: 1 }, uTint: col(w.air), uAmount: { value: w.airAmount } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPx;
      varying float vA;
      void main() {
        vec3 box = vec3(44.0, 13.0, 44.0);
        vec3 p = position * box + vec3(uTime * 3.4, sin(uTime * 0.7 + position.x * 40.0) * 0.5, uTime * 2.1);
        p = mod(p - cameraPosition + box * 0.5, box) - box * 0.5;
        vec4 mv = viewMatrix * vec4(p + cameraPosition, 1.0);
        gl_Position = projectionMatrix * mv;
        float d = -mv.z;
        gl_PointSize = clamp(uPx * 0.028 / max(d, 0.4), 1.0, 5.0);
        vA = smoothstep(1.5, 5.0, d) * (1.0 - smoothstep(12.0, 21.0, d));
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      uniform vec3 uTint;
      uniform float uAmount;
      void main() {
        float a = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(uTint, a * vA * uAmount);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const air = new THREE.Points(airGeo, airMat);
  air.frustumCulled = false;

  /* --- dust thrown up behind the ship --- */
  const PUFFS = phone ? 110 : 300;
  const puffPos = new Float32Array(PUFFS * 3);
  const puffAge = new Float32Array(PUFFS).fill(9);
  const puffVel = new Float32Array(PUFFS * 3);
  const puffGeo = own(new THREE.BufferGeometry());
  puffGeo.setAttribute("position", new THREE.BufferAttribute(puffPos, 3));
  puffGeo.setAttribute("aAge", new THREE.BufferAttribute(puffAge, 1));
  const puffMat = own(new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uDetail: uniforms.uDetail, uPx: { value: 1 }, uTint: col(w.wake), uAmount: { value: w.wakeAmount } },
    vertexShader: /* glsl */ `
      attribute float aAge;
      uniform float uPx;
      varying float vA;
      varying vec2 vOff;
      void main() {
        vec4 mv = viewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float d = max(-mv.z, 0.5);
        gl_PointSize = aAge < 1.0 ? min(uPx * (0.5 + aAge * 2.6) / d, 420.0) : 0.0;
        vA = smoothstep(0.0, 0.12, aAge) * pow(max(1.0 - aAge, 0.0), 1.6) * smoothstep(1.2, 4.0, d);
        vOff = fract(position.xz * 0.37);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uDetail;
      uniform vec3 uTint;
      uniform float uAmount;
      varying float vA;
      varying vec2 vOff;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float n = texture2D(uDetail, gl_PointCoord * 0.22 + vOff).b;
        float a = smoothstep(1.0, 0.15, r + (n - 0.5) * 0.9) * vA;
        gl_FragColor = vec4(mix(uTint * 0.52, uTint, n), a * uAmount);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const puffs = new THREE.Points(puffGeo, puffMat);
  puffs.frustumCulled = false;
  let puffNext = 0;
  const wakes = [o.ship, ...o.rivals].map((obj) => ({ obj, last: obj.position.clone(), debt: 0 }));
  const wakeStep = new THREE.Vector3();
  const stepPuffs = (dt: number) => {
    if (dt <= 0) return;
    for (const w of wakes) {
      wakeStep.copy(w.obj.position).sub(w.last);
      w.last.copy(w.obj.position);
      const moved = wakeStep.length();
      // A jump this long is a respawn, not driving.
      if (moved > 14 || w.obj.position.distanceToSquared(camera.position) > 90 * 90) continue;
      if (w.obj !== o.ship || o.dustPower() > 0.12) w.debt += moved * (phone ? 0.25 : 0.6);
      while (w.debt >= 1) {
        w.debt -= 1;
        const i = puffNext;
        puffNext = (puffNext + 1) % PUFFS;
        const back = Math.random();
        const drag = (0.55 * Math.min(45, moved / dt)) / Math.max(moved, 0.001); // the wake pulls dust along, so it hangs behind the ship before settling
        puffPos[i * 3] = w.obj.position.x - wakeStep.x * back + (Math.random() - 0.5) * 1.1;
        puffPos[i * 3 + 1] = w.obj.position.y - 0.1;
        puffPos[i * 3 + 2] = w.obj.position.z - wakeStep.z * back + (Math.random() - 0.5) * 1.1;
        puffVel[i * 3] = wakeStep.x * drag + (Math.random() - 0.5) * 3;
        puffVel[i * 3 + 1] = 0.5 + Math.random() * 0.9;
        puffVel[i * 3 + 2] = wakeStep.z * drag + (Math.random() - 0.5) * 3;
        puffAge[i] = 0;
      }
    }
    for (let i = 0; i < PUFFS; i++) {
      if (puffAge[i]! >= 1) continue;
      puffAge[i]! += dt / 1.3;
      for (let c = 0; c < 3; c++) {
        puffPos[i * 3 + c]! += puffVel[i * 3 + c]! * dt;
        puffVel[i * 3 + c]! *= 1 - Math.min(1, dt * 1.4);
      }
    }
    puffGeo.getAttribute("position").needsUpdate = true;
    puffGeo.getAttribute("aAge").needsUpdate = true;
  };

  /* --- shadows and post, desktop only --- */
  const SHADOW_SPAN = 75;
  const shadowAt = new THREE.Vector3();
  const setShadows = () => {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    o.sun.castShadow = true;
    const s = o.sun.shadow;
    s.mapSize.setScalar(LOOKS[level].shadow || 1024);
    s.camera.left = s.camera.bottom = -SHADOW_SPAN;
    s.camera.right = s.camera.top = SHADOW_SPAN;
    s.camera.near = 20;
    s.camera.far = 420;
    s.camera.updateProjectionMatrix();
    s.bias = -0.0006;
    s.normalBias = 0.09;
    scene.add(o.sun.target);
  };
  const followShadow = () => {
    // Centre a little ahead of the camera, moved in whole texels so edges do not crawl.
    camera.getWorldDirection(shadowAt).setY(0).normalize().multiplyScalar(SHADOW_SPAN * 0.62).add(camera.position);
    const step = ((SHADOW_SPAN * 2) / o.sun.shadow.mapSize.x) * 8;
    shadowAt.set(Math.round(shadowAt.x / step) * step, Math.round(shadowAt.y / step) * step, Math.round(shadowAt.z / step) * step);
    o.sun.target.position.copy(shadowAt);
    o.sun.position.copy(shadowAt).addScaledVector(sunDir, 200);
  };
  const size = new THREE.Vector2();
  const drawn = new THREE.Vector2();
  /** The glow is soft anyway, so it is worked out on a smaller picture. */
  const bloomPass = () => {
    const b = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), w.bloom, 0.65, 1.0), full = b.setSize.bind(b);
    b.setSize = (x, y) => { const k = 2 / LOOKS[level].bloom; full(Math.max(64, Math.round(x * k)), Math.max(64, Math.round(y * k))); };
    b.enabled = LOOKS[level].post;
    return b;
  };
  const setPost = () => {
    renderer.getDrawingBufferSize(size);
    drawn.copy(size);
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: LOOKS[level].msaa });
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(bloomPass());
    composer.addPass(new OutputPass());
    grade = new ShaderPass(GradeShader);
    grade.uniforms.uSat!.value = art.saturation;
    composer.addPass(grade);
  };
  const dropPost = () => {
    if (!composer) return;
    for (const p of composer.passes) p.dispose();
    composer.dispose();
    composer = null;
    grade = null;
  };

  /** Change the level while racing. */
  const setLevel = (l: Level) => {
    if (l === level) return;
    const was = LOOKS[level], now = LOOKS[l];
    level = l;
    if (!high) return;
    // Turned down, never pulled out: removing shadows or the last pass would make the browser rebuild every material mid-race.
    if (was.post !== now.post || was.msaa !== now.msaa || was.bloom !== now.bloom) { dropPost(); setPost(); }
    o.sun.shadow.intensity = now.shadow ? 1 : 0;
    if (now.shadow && was.shadow !== now.shadow) {
      o.sun.shadow.map?.dispose();
      o.sun.shadow.map = null;
      o.sun.shadow.mapSize.setScalar(now.shadow);
    }
    renderer.shadowMap.autoUpdate = now.shadow > 0 && now.every === 1;
    renderer.shadowMap.needsUpdate = now.shadow > 0;
  };
  let shadowTurn = 0;

  return {
    fire: (i, run) => life?.fire(i, run),
    setLevel,
    apply: async () => {
      const keepouts = await landmarks;
      await groundLoaded;
      if (disposed) return;
      setLights();
      dressGround();
      swapTree(scene.getObjectByName("packDecor"), "built");
      swapTree(o.ship, "ship");
      for (const r of o.rivals) swapTree(r, "ship");
      // Coins and item boxes light themselves. With real light on them too, they need less of it.
      scene.getObjectByName("spikePickups")?.traverse((obj) => {
        const m = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (m?.isMeshStandardMaterial) m.emissiveIntensity *= 0.4;
      });
      if (w.relief !== "none") {
      const cliffs = new THREE.Mesh(own(makeRelief(w, o.center.x, o.center.z, o.radius * 0.97, phone)), surface("cliff"));
      cliffs.name = "worldRelief";
      cliffs.frustumCulled = false;
      add(cliffs);
      }
      const pack = (o.curve as unknown as { userData?: { pack?: { branches?: { points: number[][]; widths?: number[] }[] } } }).userData?.pack;
      const glassAndSteel = own(new THREE.MeshStandardMaterial({ color: 0xffffff }));
      if (rich) glassAndSteel.defines = { ...glassAndSteel.defines, CITY_ROOMS: "" };
      const roadLen = o.curve.getLength();
      const at = new THREE.Vector3();
      const sample = (t: number, out: { x: number; y: number; z: number; nx: number; nz: number; hw: number }) => {
        o.curve.getPointAt(t, at);
        out.x = at.x;
        out.y = at.y;
        out.z = at.z;
        const tan = o.curve.getTangentAt(t);
        const l = Math.hypot(tan.x, tan.z) || 1;
        out.nx = -tan.z / l;
        out.nz = tan.x / l;
        out.hw = o.halfWidthAt(t);
      };
      const forks = (pack?.branches ?? []).flatMap((b) => b.points.map((p, i) => ({ x: p[0]!, z: p[2]!, r: (b.widths?.[i] ?? 24) / 2 + 3 })));
      const event = EVENTS[o.theme] ?? "fireworks";
      const sites = pickEventSites(sample, roadLen, event, [...forks, ...keepouts]);
      if (event !== "flyby" && event !== "whale" && event !== "storm") keepouts.push(...sites);
      // Room for the grandstands.
      const spot = { x: 0, y: 0, z: 0, nx: 0, nz: 0, hw: 0 };
      for (const m of [-62, -48, -34, -20, -6, 8, 22]) {
        sample((((m / roadLen) % 1) + 1) % 1, spot);
        for (const side of [-1, 1]) keepouts.push({ x: spot.x + spot.nx * side * (spot.hw + 16), z: spot.z + spot.nz * side * (spot.hw + 16), r: 11 });
      }
      // Jumps, forks and the start need clear air above the road.
      const gaps = (pack as unknown as { meta?: { gaps?: { tRamp0?: number; tLandEnd?: number; tEaseEnd?: number }[]; kickers?: { tRamp0?: number; tLandEnd?: number; tEaseEnd?: number }[] } } | undefined)?.meta;
      const jumps = [...(gaps?.gaps ?? []), ...(gaps?.kickers ?? [])].filter(Boolean).map((g) => [Number(g.tRamp0 ?? 0) - 0.02, Number(g.tLandEnd ?? g.tEaseEnd ?? 0) + 0.02] as const);
      const probe = { x: 0, y: 0, z: 0, nx: 0, nz: 0, hw: 0 };
      scenery = own(buildScenery({
        add, own, sample, length: roadLen, keepouts, center: o.center, radius: o.radius, art, theme: o.theme, haze: w.haze as RGB, phone, high, pawSpots,
        groundAt: (x, z) => groundFieldFor(o.curve).heightAtQuick(x, z),
        finish: (m, kind) => patch(m, kind, uniforms),
        busy: (t) => {
          if (t < 0.06 || t > 0.94 || jumps.some(([a, b]) => t > a && t < b)) return true;
          sample(t, probe);
          return forks.some((f) => Math.hypot(f.x - probe.x, f.z - probe.z) < f.r + probe.hw + 4);
        },
      }));
      const cityMaterial = patch(glassAndSteel, "city", uniforms);
      const built = own(buildCity(w.city, {
        curve: o.curve,
        halfWidthAt: o.halfWidthAt,
        branches: (pack?.branches ?? []).flatMap((b) => b.points.map((p, i) => ({ x: p[0]!, z: p[2]!, hw: (b.widths?.[i] ?? 24) / 2 + 3 }))),
        keepouts,
        center: o.center,
        radius: o.radius,
        seed: o.seed,
        phone,
        shadows: high,
        material: cityMaterial,
      }));
      add(built.group);
      const ground = groundFieldFor(o.curve);
      const strong = (c: readonly number[]): [number, number, number] => {
        const top = Math.max(c[0]!, c[1]!, c[2]!, 0.01);
        return [c[0]! / top, c[1]! / top, c[2]! / top];
      };
      life = own(createLife({
        scene, camera, sample, length: roadLen, kind: event, sites, cityMaterial,
        groundAt: (x, z) => ground.heightAtQuick(x, z),
        detail: uniforms.uDetail.value as THREE.Texture,
        accent: strong(w.city.stripA), accent2: strong(w.city.stripB),
        dust: [...w.wake] as [number, number, number],
        light: [Math.min(1.1, w.hemiPower * 0.35 + 0.35), Math.min(1.1, w.hemiPower * 0.35 + 0.35), Math.min(1.1, w.hemiPower * 0.35 + 0.35)],
        spires: built.spires, phone, high, hooks: o.life,
      }));
      scatterRocks();
      add(air);
      add(puffs);
      for (const w of wakes) w.last.copy(w.obj.position);
      if (high) {
        setShadows();
        setPost();
        renderer.shadowMap.autoUpdate = LOOKS[level].every === 1;
      }
      // Far and hidden things cost less from here on. If this cannot run, the race looks the same and just works harder.
      try {
        const known = new Set(["spikePickups", "kenneyTrack"]);
        lod = await lightenScene(scene, {
          static: scene.children.filter((c) => !known.has(c.name) && c !== o.ship && !o.rivals.includes(c)).concat(scene.getObjectByName("kenneyTrack") ?? []),
          rivals: o.rivals,
          spinners: level < 4 ? scene.getObjectByName("spikePickups") : null,
          pause: () => new Promise((r) => setTimeout(r)),
        });
        if (disposed) { lod.dispose(); lod = null; }
      } catch (err) { console.warn("[race] could not lighten the scene", err); }
    },
    render: () => {
      // Own clock: the race can run several fixed steps, or none, per drawn frame.
      const now = performance.now();
      const dt = lastTick ? Math.min(0.1, (now - lastTick) / 1000) : 0;
      lastTick = now;
      time += dt;
      if (marsSky) marsSky.mat.uniforms.uTime!.value = time;
      airMat.uniforms.uTime!.value = time;
      renderer.getDrawingBufferSize(size);
      airMat.uniforms.uPx!.value = puffMat.uniforms.uPx!.value = size.y;
      stepPuffs(dt);
      life?.update(dt, size.y);
      scenery?.update(dt);
      lod?.update(camera, LOOKS[level].far);
      if (o.sun.castShadow) {
        // A shadow map drawn every other frame must also stay put in between.
        const every = LOOKS[level].every;
        if (shadowTurn++ % every === 0) { followShadow(); if (every > 1 && LOOKS[level].shadow) renderer.shadowMap.needsUpdate = true; }
      }
      if (!composer) {
        renderer.render(scene, camera);
        return;
      }
      if (!drawn.equals(size)) {
        drawn.copy(size);
        composer.setSize(size.x, size.y);
      }
      if (grade) grade.uniforms.uTime!.value = time;
      composer.render(dt);
    },
    dispose: () => {
      disposed = true;
      lod?.dispose();
      dropPost();
      o.sun.shadow.map?.dispose();
      scene.environment = null;
      for (const obj of added) scene.remove(obj);
      for (const x of owned) x.dispose();
    },
  };
}

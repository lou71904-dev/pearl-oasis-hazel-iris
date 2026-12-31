/** How each world is built up close: its land shapes, what the ground is made of, and what hangs over it. The colours are matched to real pictures. */
import type { Land } from "./height";
export type C3 = [number, number, number];
export type Soil = "sand" | "regolith" | "lava" | "ice" | "earth" | "cloud";
export type Look = {
  land: Land; soil: Soil;
  /** ground colour close up (0-255), and how strongly it takes over from the map */ near: C3; paint: number; /** how much to deepen the map's own colours */ vivid?: number;
  /** bare rock, as a colour */ crag: C3;
  /** layered cliffs, wind ripples, 0-1 */ strata?: number; ripple?: number;
  sea?: readonly [level: number, fromLat: number]; seaCol?: C3;
  /** clouds you see from below: cover 0-1, colour, height in km, size, speed */ clouds?: { cover: number; col: C3; alt: number; size: number; wisp: number };
  /** light along the horizon on worlds with no real air */ glow?: C3;
  /** a curtain of polar light */ aurora?: C3;
  /** colour of loose rocks, how many, and how blocky */ rocks: { col: C3; n: number; shape: "boulder" | "slab" | "shard" | "cobble" };
};
const rock = (o: Partial<Look> & Pick<Look, "near">): Look => ({ land: "lunar", soil: "regolith", paint: 0.45, crag: o.near.map((v) => v * 0.8) as C3, glow: [0.055, 0.06, 0.085], ...o, rocks: o.rocks ?? { col: o.near.map((v) => v * 0.95) as C3, n: 1, shape: "boulder" } });
const ice = (o: Partial<Look> & Pick<Look, "near">): Look => rock({ soil: "ice", land: "cracked", glow: [0.09, 0.16, 0.28], rocks: { col: [205, 222, 238], n: 0.8, shape: "shard" }, ...o });
export const LOOKS: Record<string, Look> = {
  mercury: rock({ paint: 0.65, near: [126, 112, 98], crag: [104, 95, 88], glow: [0.34, 0.24, 0.10] }),
  venus: rock({ land: "lava", soil: "lava", near: [132, 72, 36], paint: 0.85, crag: [78, 46, 28], strata: 0.3, glow: undefined, clouds: { cover: 0.95, col: [1, 0.62, 0.28], alt: 9, size: 1, wisp: 0.25 }, rocks: { col: [110, 72, 44], n: 1.2, shape: "slab" } }),
  earth: rock({ land: "earth", soil: "earth", near: [104, 108, 62], paint: 0.0, vivid: 0.4, crag: [126, 112, 96], strata: 0.35, glow: undefined, sea: [0, -20], seaCol: [6, 44, 78], clouds: { cover: 0.46, col: [1, 1, 1], alt: 2.2, size: 1, wisp: 0.15 }, rocks: { col: [128, 118, 104], n: 0.6, shape: "boulder" } }),
  moon: rock({ near: [136, 133, 128], crag: [112, 109, 105], paint: 0.7 }),
  mars: rock({ land: "desert", soil: "sand", near: [186, 104, 62], paint: 0.55, vivid: 0.22, crag: [122, 64, 42], strata: 1, ripple: 1, glow: undefined, clouds: { cover: 0.30, col: [1, 0.93, 0.88], alt: 14, size: 2.2, wisp: 0.9 }, rocks: { col: [128, 72, 50], n: 1.2, shape: "boulder" } }),
  phobos: rock({ near: [112, 98, 86], crag: [80, 70, 62] }), deimos: rock({ near: [150, 132, 110], crag: [116, 102, 86] }),
  ceres: rock({ paint: 0.7, near: [94, 92, 88], crag: [74, 73, 72] }), vesta: rock({ near: [140, 134, 124], crag: [104, 98, 92] }),
  io: rock({ land: "lava", soil: "lava", near: [188, 134, 34], paint: 0.75, vivid: 0.7, crag: [104, 74, 44], glow: [0.32, 0.26, 0.05], aurora: [0.35, 0.75, 0.25], rocks: { col: [120, 92, 52], n: 0.7, shape: "slab" } }),
  europa: ice({ near: [214, 206, 194], crag: [148, 112, 86], paint: 0.35 }),
  ganymede: ice({ near: [158, 148, 134], crag: [112, 100, 90], paint: 0.35, aurora: [0.25, 0.85, 0.65] }),
  callisto: rock({ near: [116, 104, 90], crag: [150, 144, 134], glow: [0.09, 0.11, 0.17] }),
  titan: rock({ land: "dunes", soil: "sand", near: [120, 82, 44], paint: 0.75, crag: [84, 62, 42], strata: 0.4, ripple: 0.8, glow: undefined, sea: [-250, 56], seaCol: [18, 12, 6], clouds: { cover: 0.72, col: [1, 0.58, 0.24], alt: 14, size: 1.4, wisp: 0.1 }, rocks: { col: [150, 122, 88], n: 0.9, shape: "cobble" } }),
  enceladus: ice({ near: [232, 240, 248], crag: [150, 188, 214], paint: 0.4 }), mimas: rock({ near: [176, 174, 170], crag: [142, 141, 140] }),
  tethys: rock({ soil: "ice", near: [214, 214, 210], crag: [172, 178, 186] }), dione: rock({ soil: "ice", near: [196, 197, 198], crag: [168, 178, 190] }), rhea: rock({ soil: "ice", near: [182, 182, 180], crag: [150, 153, 158] }),
  iapetus: rock({ near: [150, 130, 112], paint: 0.15, crag: [96, 80, 68] }),
  miranda: ice({ land: "icehills", near: [170, 172, 176], crag: [124, 128, 136] }), ariel: ice({ near: [178, 176, 174], crag: [132, 132, 134] }), umbriel: rock({ near: [96, 96, 99], crag: [70, 70, 74] }), titania: rock({ near: [158, 146, 138], crag: [118, 108, 104] }), oberon: rock({ near: [138, 118, 110], crag: [98, 82, 78] }),
  triton: ice({ land: "icehills", near: [204, 186, 178], crag: [150, 138, 142], glow: [0.10, 0.17, 0.30] }),
  pluto: ice({ land: "icehills", near: [206, 176, 148], paint: 0.3, crag: [132, 92, 72], glow: undefined }), charon: rock({ near: [150, 144, 138], crag: [116, 106, 102] }),
  eris: rock({ soil: "ice", near: [214, 214, 214], crag: [168, 170, 176] }), haumea: rock({ soil: "ice", near: [216, 208, 204], crag: [172, 156, 152] }),
};
const FALL: Look = rock({ near: [140, 136, 130] });
export const lookOf = (id: string, gas: boolean): Look => (gas ? { ...FALL, soil: "cloud", paint: 0, glow: undefined } : LOOKS[id] ?? FALL);

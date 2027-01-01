/** What is standing where. Real machines are at their published landing points; anything imagined says so. */
import type * as THREE from "three";
import type { Build } from "./shop";
import * as M from "./machines";

export type Item = {
  /** metres east and north of the middle */ at: [number, number]; head?: number; /** how wide it is, from the middle */ r: number; tall?: number; name?: string; note?: string;
  make: (b: Build) => void; /** stands straight, whatever the slope */ plumb?: boolean; foot?: number; alt?: number; /** wheel tracks behind it: how wide, how long */ tracks?: [number, number]; /** ground swept by its engines, this far out */ blast?: number; /** you can drive over it */ soft?: boolean; noShade?: boolean; /** how far off its name shows */ seen?: number; live?: (g: THREE.Group, t: number, sun: THREE.Vector3) => void;
};
export type Site = { name: string; lon: number; lat: number; kind: "Really there" | "Imagined"; line: string; /** how big the place is */ reach?: number; range?: number; /** where you arrive: metres away, and which way from it */ stand: [number, number]; items: Item[] };
const real = (name: string, lon: number, lat: number, line: string, stand: [number, number], items: Item[]): Site => ({ name, lon, lat, line, kind: "Really there", stand, items });
const chute = (at: [number, number], r: number, stripes: boolean, head: number): Item => ({ at, head, r: r * 1.2, tall: 1.5, soft: true, noShade: true, name: "Parachute and back shell", note: "It opened at twice the speed of sound, then let the lander go.", make: (b) => M.chute(b, r, stripes) });

export const SITES: Record<string, Site[]> = {
  mars: [
    real("Perseverance", 77.4509, 18.4446, "Landed 18 February 2021 in an old river delta, looking for signs of life. She stands here where she touched down. The real one has driven on since.", [13, 205], [
      { at: [0, 0], head: 150, r: 1.5, tracks: [2.75, 26], tall: 2.2, name: "Perseverance", note: "Perseverance, 1,025 kg. The square eyes see colour, and the big round one fires a laser at rocks.", make: (b) => M.bigRover(b, true) },
      { at: [-5.2, -4.4], head: 20, r: 0.7, tall: 0.6, foot: 0.3, name: "Ingenuity", note: "Ingenuity, the first aircraft on another world. Built for 5 flights, it made 72.", make: M.helicopter },
      chute([62, 40], 9, true, 40) ]),
    real("Curiosity", 137.4417, -4.5895, "Landed 6 August 2012 and still climbing Mount Sharp, far from this spot at Bradbury Landing.", [13, 160], [
      { at: [0, 0], head: 115, r: 1.5, tracks: [2.75, 26], tall: 2.2, name: "Curiosity", note: "Curiosity weighs as much as a small car and runs on a nuclear battery. Its wheels spell JPL in dots and dashes as they roll.", make: (b) => M.bigRover(b, false) }, chute([-70, 46], 8, true, 200) ]),
    real("Opportunity", -5.5266, -1.9462, "Bounced into a small crater in January 2004. Built to last 90 days, it worked for 14 years.", [11, 190], [
      { at: [0, 0], head: 40, r: 1.9, tall: 0.5, name: "The lander it rode in", note: "Wrapped in airbags, it bounced 26 times before it rolled to a stop.", make: (b) => M.petals(b, false) },
      { at: [-5.2, 1.4], head: 250, r: 0.9, tracks: [1.28, 9], tall: 1.5, name: "Opportunity", note: "Opportunity drove 45 km, farther than a marathon. It fell silent in a planet-wide dust storm in 2018.", make: M.twinRover } ]),
    real("Spirit", 175.4726, -14.5684, "Opportunity's twin, landed three weeks earlier. It worked for six years and is still stuck in soft sand nearby.", [11, 170], [
      { at: [0, 0], head: 0, r: 1.9, tall: 0.5, name: "The lander it rode in", make: (b) => M.petals(b, false) },
      { at: [4.8, 2.2], head: 70, r: 0.9, tracks: [1.28, 9], tall: 1.5, name: "Spirit", note: "Spirit dragged a broken wheel, and the trench it made uncovered proof of ancient hot springs.", make: M.twinRover } ]),
    real("InSight", 135.6234, 4.5024, "Listened to the inside of Mars from 2018 to 2022 and heard more than 1,300 quakes.", [11, 175], [
      { at: [0, 0], head: 180, r: 1.6, tall: 1.8, blast: 4, name: "InSight", note: "By the end its solar wings were so dusty there was no power left to phone home.", make: (b) => M.insight(b, false) }, { at: [-0.8, -3.0], head: 0, r: 0.7, tall: 0.5, foot: 0.4, name: "Quake detector", note: "So sensitive it could feel a movement smaller than an atom. The dome keeps the wind off.", make: M.quakes } ]),
    real("Phoenix", -125.7492, 68.2188, "Landed near the north pole in 2008 and touched water ice just under the soil. The winter ice later crushed it.", [11, 185], [
      { at: [0, 0], head: 180, r: 1.6, tall: 2.2, blast: 4, name: "Phoenix", note: "Phoenix dug 5 cm down, hit white ice, and watched it vanish into the air. It also saw snow falling.", make: (b) => M.insight(b, true) }, chute([-52, -34], 6, true, 90) ]),
    real("Pathfinder and Sojourner", -33.2524, 19.0949, "4 July 1997: the first rover on Mars, sent out from a lander that bounced down in airbags.", [10, 195], [
      { at: [0, 0], head: 60, r: 1.9, tall: 1.4, name: "Pathfinder", note: "Pathfinder, renamed the Carl Sagan Memorial Station.", make: M.pathfinder }, { at: [-3.9, -3.2], head: 290, r: 0.5, tracks: [0.52, 5], tall: 0.5, foot: 0.25, name: "Sojourner", note: "Sojourner: 10.6 kg, top speed one centimetre a second.", make: M.sojourner } ]),
    real("Viking 1", -47.95, 22.27, "20 July 1976: the first lander to work on Mars. It sent pictures for more than six years.", [10, 200], [{ at: [0, 0], head: 195, r: 1.5, blast: 3.4, tall: 2, name: "Viking 1", note: "Viking 1 tested the soil for life. Scientists still argue about what it found.", make: M.viking }, chute([58, -40], 8, false, 300)]),
    real("Viking 2", 134.29, 47.64, "Landed in September 1976, half a world away from its twin, and saw frost on the ground in winter.", [10, 165], [{ at: [0, 0], head: 160, r: 1.5, blast: 3.4, tall: 2, name: "Viking 2", note: "One leg came down on a rock, so Viking 2 always leaned a little.", make: M.viking }]),
    real("Zhurong", 109.925, 25.066, "China's first rover on Mars, May 2021. It drove for almost a year.", [12, 185], [
      { at: [0, 0], head: 190, r: 2.1, blast: 5, tall: 1.9, name: "Tianwen-1 lander", make: M.tianwen }, { at: [-1.2, -7.5], head: 205, r: 1.2, tracks: [1.66, 9], tall: 1.8, name: "Zhurong", note: "Zhurong is named after a fire god. It left a small camera on the ground to take a picture of itself with the lander.", make: M.zhurong } ]),
  ],
};

/** Who races and where. Shared by the menus and the race. */
export type Racer = {
  id: string;
  name: string;
  line: string;
  color: string;
  /** Out of five: top speed, pull-away, steering, drift turbo. */
  speed: number;
  accel: number;
  handling: number;
  drift: number;
};

/** In the order they are parked on the pad. */
export const RACERS: Racer[] = [
  { id: "elon", name: "Steel", line: "Fastest when the road is straight.", color: "#9fc4e8", speed: 5, accel: 2, handling: 2, drift: 3 },
  { id: "saylor", name: "Vault", line: "Heavy, stubborn and hard to pass.", color: "#ff8a3d", speed: 4, accel: 1, handling: 3, drift: 4 },
  { id: "vitalik", name: "Crystal", line: "Turns on a coin.", color: "#c79bff", speed: 2, accel: 3, handling: 5, drift: 2 },
  { id: "cz", name: "Stinger", line: "First off the line, every time.", color: "#ffd02e", speed: 3, accel: 5, handling: 2, drift: 2 },
  { id: "dogelon", name: "Dogelon", line: "Good at everything. Start here.", color: "#ff5a45", speed: 3, accel: 3, handling: 3, drift: 3 },
  { id: "coinbase", name: "Bubble", line: "Light, friendly and quick to recover.", color: "#4d8dff", speed: 2, accel: 4, handling: 4, drift: 2 },
  { id: "kraken", name: "Deep", line: "Lives for a long drift.", color: "#a35cff", speed: 3, accel: 2, handling: 2, drift: 5 },
  { id: "robinhood", name: "Arrow", line: "Sharp through the tight stuff.", color: "#6fdc4a", speed: 3, accel: 2, handling: 4, drift: 3 },
  { id: "cryptocom", name: "Admiral", line: "Smooth, steady and very quick.", color: "#5f86d8", speed: 4, accel: 3, handling: 2, drift: 3 },
];
export const racerOf = (id: string) => RACERS.find((r) => r.id === id) ?? RACERS[4]!;

const KEY = "drr-sprite";
export const pickedRacer = (): Racer => {
  try {
    return racerOf(localStorage.getItem(KEY) ?? "dogelon");
  } catch {
    return RACERS[4]!;
  }
};
export const pickRacer = (id: string) => {
  try {
    localStorage.setItem(KEY, id);
  } catch { /* private window: the pick lasts until the page closes */ }
};

/** What the stats do on the road. Three is the tuned middle, so the spread stays small and fair. */
export const statEffects = ([speed, accel, handling, drift]: readonly number[]) => ({
  top: 1 + (speed! - 3) * 0.013,
  pull: 1 + (accel! - 3) * 0.11,
  turn: 1 + (handling! - 3) * 0.045,
  charge: 1 + (drift! - 3) * 0.1,
});

export type Track = { id: string; name: string; line: string };
export const TRACK_LIST: Track[] = [
  { id: "station", name: "Station", line: "An orbital port above a blue planet" },
  { id: "europa", name: "Europa", line: "Ice moon, cracked and frozen" },
  { id: "tranquility", name: "Tranquility", line: "A city on the Moon" },
  { id: "comet", name: "Comet", line: "Riding the ice of a comet" },
  { id: "valles", name: "Valles", line: "Canyon city on Mars" },
  { id: "io", name: "Io", line: "Lava fields under Jupiter" },
  { id: "saturn", name: "Saturn", line: "Violet craters below the rings" },
  { id: "starbridge", name: "Starbridge", line: "Crystal towers under an aurora" },
  { id: "hyperlane", name: "Hyperlane", line: "A neon city at midnight" },
  { id: "ceres", name: "Ceres", line: "Mining country in the asteroid belt" },
  { id: "horizon", name: "Horizon", line: "The edge of a black hole" },
  { id: "vesta", name: "Vesta", line: "A small world with steep turns" },
];
export const CUPS = [
  { id: "rocket", name: "Rocket Cup", tracks: ["station", "europa", "tranquility"] },
  { id: "comet", name: "Comet Cup", tracks: ["comet", "valles", "io"] },
  { id: "ring", name: "Ring Cup", tracks: ["saturn", "starbridge", "hyperlane"] },
  { id: "singularity", name: "Singularity Cup", tracks: ["ceres", "horizon", "vesta"] },
];

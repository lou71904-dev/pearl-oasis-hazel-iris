export type Surface = "normal" | "rainbow" | "boost" | "ramp" | "gap" | "ice";

export type TrackId = "highway" | "olympus" | "belt";

export const TRACKS: { id: TrackId; name: string; blurb: string }[] = [
  { id: "highway", name: "Space Highway", blurb: "Flow. Sweepers, rainbow, two jumps. Hold W." },
  { id: "olympus", name: "Hyper Rainbow", blurb: "All rainbow. Hyperspeed. Hold W and fly." },
  { id: "belt", name: "Neon Belt", blurb: "Ice S-curves. Fewer hazards. Slide, don't spam." },
];

export type ItemId =
  | "boost"
  | "shield"
  | "emp"
  | "star"
  | "slick"
  | "mine"
  | "magnet"
  | "laser"
  | "bone"
  | "bark"
  | "hunter"
  | "mine3"
  | "warp"
  | "flare";

export type PlayMode = "gp" | "trial" | "coins";
export type Difficulty = "easy" | "normal" | "hard";

export type Mode = "title" | "howto" | "countdown" | "race" | "pause" | "results";

export type ResultRow = {
  id: string;
  name: string;
  place: number;
  time: number;
  coins: number;
  isPlayer: boolean;
  finished: boolean;
  cupPts?: number;
  racePts?: number;
  racePlace?: number;
  sprite?: string;
};

export type LiveRow = {
  id: string;
  name: string;
  place: number;
  you: boolean;
};

export type UiSnap = {
  mode: Mode;
  place: number;
  lap: number;
  laps: number;
  time: number;
  best: number | null;
  coins: number;
  item: ItemId | null;
  spinning: boolean;
  itemLeft: number;
  speed: number;
  maxSpeed: number;
  surface: Surface;
  announcement: string;
  muted: boolean;
  drifting: boolean;
  barked: boolean;
  results: ResultRow[];
  playerName: string;
  aim: "fwd" | "back" | "left" | "right";
  trackId: TrackId;
  trackName: string;
  playMode: PlayMode;
  coinsTotal: number;
  itemsOn: boolean;
  rocksOn: boolean;
  difficulty: Difficulty;
  timeLeft: number;
  online: boolean;
  hyper: boolean;
  hyperHave: number;
  hyperNeed: number;
  burst: "mini" | "turbo" | "hyper" | "";
  cupRound: number;
  cupTotal: number;
  cupPts: number;
  cupDone: boolean;
  finished: boolean;
  order: LiveRow[];
};

export const ITEM_LABEL: Record<ItemId, string> = {
  boost: "Mars Fuel",
  shield: "Dome Shield",
  emp: "Blackout",
  star: "Good Boy Star",
  slick: "Mars Mud",
  mine: "Grumpy Bomb",
  magnet: "Red Magnet",
  laser: "Paw Rockets",
  bone: "Bone Toss",
  bark: "Big Bark",
  hunter: "Blue Hound",
  mine3: "Triple Bombs",
  warp: "Warp Gate",
  flare: "Meteor Shower",
};

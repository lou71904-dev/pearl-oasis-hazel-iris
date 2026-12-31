/**
 * The garage: every rocket part, what it does on the road, the missions that unlock it, and the save.
 * No 3D here, so menus, the race and online play can all use it.
 */
import { beforeCopy, kv, mark, onLoaded } from "./save";
import type { Racer } from "./front/roster";

export type Slot = "hull" | "engine" | "wings" | "nose" | "topper" | "power";
export const SLOTS: { id: Slot; name: string }[] = [
  { id: "hull", name: "Body" }, { id: "engine", name: "Engine" }, { id: "wings", name: "Wings" },
  { id: "nose", name: "Nose" }, { id: "topper", name: "Topper" }, { id: "power", name: "Power-up" },
];
/** What parts change besides the four racer bars. Everything here is read by the race. */
export type Fx = {
  /** Heavier ships shove harder and get shoved less. */ mass: number;
  /** Every boost lasts this much longer. */ boost: number;
  /** 0..1: how much of the off-road slowdown is gone. */ dirt: number;
  /** Extra reach for coins, metres. */ reach: number;
  /** Slipstreams fill this much faster. */ slip: number;
  /** Landing a trick boosts this much longer. */ trick: number;
  /** A coin every this many seconds. 0 = none. */ solar: number;
  /** Crates give better items, as if this many places further back. */ luck: number;
  /** Coins taken from a rival you bump. */ boop: number;
};
export type Part = {
  id: string; slot: Slot; name: string;
  /** What it does, in one plain line. */
  line: string;
  /** Change to the racer's bars: speed, pull-away, steering, drift. */
  bars?: [number, number, number, number];
  fx?: Partial<Fx>;
};
const P = (slot: Slot, id: string, name: string, line: string, bars?: Part["bars"], fx?: Part["fx"]): Part => ({ id, slot, name, line, ...(bars ? { bars } : {}), ...(fx ? { fx } : {}) });
export const PARTS: Part[] = [
  P("hull", "pup", "Pup Rocket", "Balanced. A good place to start."),
  P("hull", "bubble", "Bubble Pod", "Round, light and quick to turn.", [-0.5, 0, 1.5, 0], { mass: 0.85 }),
  P("hull", "needle", "Needle", "Thin and very fast. Easy to knock about.", [1.5, 0, -0.5, 0], { mass: 0.75 }),
  P("hull", "rover", "Dune Rover", "Dirt barely slows it down, so cut the corner.", [-0.5, 0.5, 0, 0], { dirt: 0.6, mass: 1.1 }),
  P("hull", "hauler", "Cargo Hauler", "Shoves everyone else out of the way.", [0.5, -1, 0, 0], { mass: 1.6 }),
  P("hull", "bone", "Bone Cruiser", "A giant bone that loves to drift.", [0.5, 0, 0, 1.5]),

  P("engine", "old", "Old Reliable", "One big bell. No surprises."),
  P("engine", "quad", "Quad Kicker", "Four bells. Back up to speed in a blink.", [-0.5, 3, 0, 0]),
  P("engine", "turbine", "Red Turbine", "Slipstreams fill 60% faster.", [0.5, 0, 0, 0], { slip: 1.6 }),
  P("engine", "twin", "Twin Burner", "Top speed first, everything else later.", [2, -1, 0, 0]),
  P("engine", "ion", "Ion Rings", "Every boost lasts 25% longer.", [0, -0.5, 0, 0], { boost: 1.25 }),
  P("engine", "fusion", "Fusion Core", "Fast and strong, and a handful in the bends.", [1.5, 1.5, -1, 0]),

  P("wings", "fins", "Stock Fins", "They keep the pointy end in front."),
  P("wings", "drift", "Drift Blades", "Drift turbos charge much faster.", [0, 0, -0.5, 2]),
  P("wings", "swept", "Swept Wings", "Sharper steering at every speed.", [0, -0.5, 2, 0]),
  P("wings", "ears", "Good Boy Ears", "Trick landings boost 60% longer.", [0, 0.5, 0.5, 0], { trick: 1.6 }),
  P("wings", "delta", "Delta Wing", "Trades drift for top speed.", [1.5, 0.5, 0, -1]),
  P("wings", "solar", "Solar Sails", "Makes you a coin every 8 seconds.", [-0.5, 0, 0.5, 0], { solar: 8 }),

  P("nose", "cone", "Nose Cone", "Plain, pointy and proud."),
  P("nose", "scoop", "Coin Magnet", "Pulls in coins from a lane away.", undefined, { reach: 3.2 }),
  P("nose", "ram", "Ram Bumper", "Bumps send rivals flying.", [0, 0, 0, 0], { mass: 1.45 }),
  P("nose", "drill", "Rock Drill", "Dirt slows you 40% less.", undefined, { dirt: 0.4 }),
  P("nose", "radar", "Lucky Dish", "Better items from every crate.", undefined, { luck: 2 }),
  P("nose", "snoot", "Boop Snoot", "Bump a rival and take 2 of their coins.", undefined, { boop: 2 }),

  P("topper", "none", "Nothing", "Clean and simple."),
  P("topper", "antenna", "Antenna", "Picks up Mars FM."),
  P("topper", "party", "Party Hat", "It is always somebody's birthday."),
  P("topper", "flag", "Bone Flag", "A pirate flag for good boys."),
  P("topper", "beanie", "Propeller Cap", "It spins. That is all it does."),
  P("topper", "disco", "Disco Ball", "Brings the party to the pack."),
  P("topper", "crown", "Crown", "For those who won it all."),

  P("power", "pocket", "Pocket Change", "Start every race with 3 coins."),
  P("power", "lunch", "Packed Lunch", "Start every race holding an item."),
  P("power", "launch", "Quick Launch", "A boost off the line, every time."),
  P("power", "cheap", "Cheap Fuel", "Coin boosts cost 3 coins, not 5."),
  P("power", "guard", "Guard Dog", "A shield at the start of every lap."),
  P("power", "paws", "Fast Paws", "Recover from hits twice as fast and keep your coins."),
  P("power", "comeback", "Comeback Kid", "Extra top speed whenever you are 5th or lower."),
  P("power", "second", "Second Helping", "One item in three comes straight back."),
];
export type Paint = { id: string; name: string; hex: string };
export const PAINTS: Paint[] = [
  { id: "red", name: "Mars red", hex: "#e2321f" }, { id: "cream", name: "Cream", hex: "#fbf3e4" }, { id: "blue", name: "Earth blue", hex: "#2b6fe0" }, { id: "night", name: "Night", hex: "#262338" },
  { id: "sun", name: "Sunny", hex: "#ffc21e" }, { id: "green", name: "Martian", hex: "#3fae4b" }, { id: "ember", name: "Ember", hex: "#ff7a14" }, { id: "gum", name: "Bubblegum", hex: "#ff74b4" },
  { id: "teal", name: "Lagoon", hex: "#12b5a6" }, { id: "violet", name: "Galaxy", hex: "#6a35d6" }, { id: "slime", name: "Slime", hex: "#a6e22e" }, { id: "gold", name: "Solid gold", hex: "#e0a21c" },
];
/** Flame colours, outside to core. */
export type Flame = Paint & { core: string; deep: string };
export const FLAMES: Flame[] = [
  { id: "fire", name: "Fire", hex: "#ff8a1e", core: "#fff0c0", deep: "#e02a10" }, { id: "blue", name: "Blue heat", hex: "#3f9bff", core: "#e4f6ff", deep: "#2340e0" },
  { id: "pink", name: "Hot pink", hex: "#ff5fb0", core: "#fff0fa", deep: "#b01a90" }, { id: "green", name: "Plasma", hex: "#58f070", core: "#f2ffe0", deep: "#0a9a5a" }, { id: "violet", name: "Dark star", hex: "#a765ff", core: "#f6ecff", deep: "#4a12c8" },
];

export type Build = Record<Slot, string> & { body: string; trim: string; flame: string };
export const STARTER: Build = { hull: "pup", engine: "old", wings: "fins", nose: "cone", topper: "antenna", power: "pocket", body: "red", trim: "cream", flame: "fire" };
const KEYS = ["hull", "engine", "wings", "nose", "topper", "power", "body", "trim", "flame"] as const;
export const partOf = (slot: Slot, id: string) => PARTS.find((p) => p.slot === slot && p.id === id);
const okKey = (k: (typeof KEYS)[number], v: string) => (k === "body" || k === "trim" ? PAINTS.some((p) => p.id === v) : k === "flame" ? FLAMES.some((p) => p.id === v) : !!partOf(k, v));
export const packBuild = (b: Build) => KEYS.map((k) => b[k]).join(".");
/** Builds also arrive from other players, so nothing unknown gets through. */
export const readBuild = (s: unknown): Build | null => {
  const v = typeof s === "string" ? s.split(".") : [];
  return v.length === KEYS.length && KEYS.every((k, i) => okKey(k, v[i]!)) ? (Object.fromEntries(KEYS.map((k, i) => [k, v[i]])) as Build) : null;
};

const FX0: Fx = { mass: 1, boost: 1, dirt: 0, reach: 0, slip: 1, trick: 1, solar: 0, luck: 0, boop: 0 };
export type Tuning = { bars: [number, number, number, number]; fx: Fx; power: string };
export function tuningOf(r: Racer, b: Build | null): Tuning {
  const bars: Tuning["bars"] = [r.speed, r.accel, r.handling, r.drift], fx = { ...FX0 };
  if (!b) return { bars, fx, power: "" };
  for (const { id: slot } of SLOTS) {
    const p = partOf(slot, b[slot]);
    p?.bars?.forEach((v, i) => { bars[i] += v; });
    const f = p?.fx;
    if (!f) continue;
    fx.mass *= f.mass ?? 1; fx.boost *= f.boost ?? 1; fx.slip *= f.slip ?? 1; fx.trick *= f.trick ?? 1;
    fx.dirt = 1 - (1 - fx.dirt) * (1 - (f.dirt ?? 0));
    fx.reach += f.reach ?? 0; fx.luck += f.luck ?? 0; fx.boop += f.boop ?? 0; fx.solar = f.solar ?? fx.solar;
  }
  return { bars: bars.map((v) => Math.max(0, Math.min(7, v))) as Tuning["bars"], fx, power: b.power };
}

/* ------------------------------------------------------------------ missions */
export type Reward = { slot: Slot | "body" | "flame"; id: string };
export type Mission = {
  id: string; rank: number; text: string; goal: number;
  /** The race reports this. Adds up, or counts different tags when `each` is set. */
  on: string; each?: boolean;
  gives: Reward[];
};
const M = (rank: number, id: string, text: string, on: string, goal: number, gives: string, each = false): Mission => ({ rank, id, text, on, goal, ...(each ? { each } : {}), gives: gives.split(" ").map((g) => { const [slot, x] = g.split(":"); return { slot: slot as Reward["slot"], id: x! }; }) });
export const RANKS = ["Rookie", "Racer", "Ace", "Legend"];
/** Finish this many in one rank to open the next. */
export const RANK_NEED = 5;
export const MISSIONS: Mission[] = [
  M(0, "first", "Finish a race", "finish", 1, "engine:quad"),
  M(0, "coins", "Pick up 25 coins", "coin", 25, "nose:scoop"),
  M(0, "crates", "Break 12 item crates", "crate", 12, "topper:party"),
  M(0, "turbos", "Get 10 drift turbos", "turbo", 10, "wings:drift"),
  M(0, "top5", "Finish in the top five", "top5", 1, "hull:bubble"),
  M(0, "hits", "Hit rivals with items 3 times", "hit", 3, "power:lunch"),
  M(0, "slings", "Slingshot out of 3 slipstreams", "sling", 3, "engine:turbine"),
  M(0, "bumps", "Bump rivals 10 times", "bump", 10, "nose:ram"),
  M(0, "tracks3", "Race on 3 different tracks", "track", 3, "flame:blue body:teal", true),

  M(1, "win", "Win a race", "win", 1, "hull:needle"),
  M(1, "podiums", "Finish on the podium at 4 tracks", "podiumTrack", 4, "topper:flag", true),
  M(1, "orange", "Get 5 orange drift turbos", "orange", 5, "wings:swept"),
  M(1, "tricks", "Land 5 tricks off ramps", "trick", 5, "wings:ears"),
  M(1, "fuel", "Use 12 coin boosts", "coinBoost", 12, "power:cheap"),
  M(1, "own", "Finish 3 races in a rocket you built", "own", 3, "flame:pink body:gum"),
  M(1, "trial", "Finish a time trial", "trial", 1, "power:launch"),
  M(1, "block", "Block 3 hits with a shield", "block", 3, "power:guard"),
  M(1, "clean", "Finish a race without being hit", "clean", 1, "hull:rover"),

  M(2, "wins5", "Win 5 races", "win", 5, "engine:twin"),
  M(2, "cup", "Win a Grand Prix cup", "cup", 1, "hull:hauler"),
  M(2, "pinks", "Get 10 pink drift turbos", "pink", 10, "wings:delta"),
  M(2, "hits5", "Hit 4 rivals in one race", "hits4", 1, "nose:snoot"),
  M(2, "rich", "Cross the line holding 10 coins", "rich", 1, "engine:ion"),
  M(2, "rocket", "Win a race at Rocket speed", "winRocket", 1, "power:comeback"),
  M(2, "hound", "Hit rivals with 5 Rocket Hounds", "hit:hunter", 5, "topper:beanie"),
  M(2, "last", "Fall to last, then finish on the podium", "comeback", 1, "power:paws"),
  M(2, "tracks12", "Race on all 12 tracks", "track", 12, "flame:green body:violet", true),

  M(3, "hard", "Win 3 races against Hard rivals", "winHard", 3, "engine:fusion"),
  M(3, "slings25", "Slingshot out of 25 slipstreams", "sling", 25, "nose:radar"),
  M(3, "coins500", "Pick up 400 coins", "coin", 400, "wings:solar"),
  M(3, "racers5", "Win with 5 different racers", "winRacer", 5, "hull:bone", true),
  M(3, "hits50", "Hit rivals with items 50 times", "hit", 50, "power:second"),
  M(3, "offroad", "Win at 6 different tracks", "winTrack", 6, "nose:drill", true),
  M(3, "daily", "Beat 3 daily challenges", "daily", 3, "flame:violet body:slime"),
  M(3, "online", "Finish 3 online races", "online", 3, "topper:disco"),
  M(3, "cups4", "Win all four cups", "cup", 4, "topper:crown body:gold", true),
];
const keyOf = (r: Reward) => `${r.slot}:${r.id}`;
const GIVEN = new Map(MISSIONS.flatMap((m) => m.gives.map((g) => [keyOf(g), m] as const)));
/** The mission that unlocks something, or undefined when everyone has it. */
export const missionFor = (slot: Reward["slot"] | "trim", id: string) => GIVEN.get(`${slot === "trim" ? "body" : slot}:${id}`);
export const rewardName = (r: Reward) => (r.slot === "body" ? `${PAINTS.find((p) => p.id === r.id)?.name} paint` : r.slot === "flame" ? `${FLAMES.find((p) => p.id === r.id)?.name} flame` : partOf(r.slot, r.id)?.name ?? "");

/* ------------------------------------------------------------------ the save */
type Save = { build: Build; own: boolean; done: Record<string, 1>; at: Record<string, number | string[]>; fresh: string[] };
const KEY = "drr-garage";
let save: Save | null = null;
const S = (): Save => {
  if (save) return save;
  let raw: Partial<Save> = {};
  try { raw = JSON.parse(kv.get(KEY) ?? "{}") as Partial<Save>; } catch { /* private window */ }
  const build = { ...STARTER };
  for (const k of KEYS) { const v = raw.build?.[k]; if (typeof v === "string" && okKey(k, v)) build[k] = v; }
  return (save = { build, own: raw.own === true, done: raw.done ?? {}, at: raw.at ?? {}, fresh: Array.isArray(raw.fresh) ? raw.fresh : [] });
};
let queued = 0;
const keep = (now = false) => {
  const write = () => { queued = 0; kv.set(KEY, JSON.stringify(S())); };
  if (now) { window.clearTimeout(queued); write(); } else queued ||= window.setTimeout(write, 1500);
  mark(now);
};
const flush = () => { if (queued) { window.clearTimeout(queued); queued = 0; kv.set(KEY, JSON.stringify(S())); } };
if (typeof window !== "undefined") { window.addEventListener("pagehide", flush); document.addEventListener("visibilitychange", flush); }
beforeCopy(flush);
onLoaded(() => { window.clearTimeout(queued); queued = 0; save = null; });

export const myBuild = (): Build => ({ ...S().build });
export const setBuild = (b: Partial<Build>) => { Object.assign(S().build, b); keep(true); };
/** True when the player flies their own rocket instead of the racer's. */
export const flyOwn = () => S().own;
export const setFlyOwn = (on: boolean) => { S().own = on; keep(true); };
export const raceBuild = (): Build | null => (S().own ? myBuild() : null);

export const isDone = (id: string) => !!S().done[id];
export const isOpen = (slot: Reward["slot"] | "trim", id: string) => { const m = missionFor(slot, id); return !m || isDone(m.id); };
export const isFresh = (slot: string, id: string) => S().fresh.includes(`${slot === "trim" ? "body" : slot}:${id}`);
export const seen = (slot: string, id: string) => { const s = S(), k = `${slot === "trim" ? "body" : slot}:${id}`, n = s.fresh.filter((x) => x !== k); if (n.length !== s.fresh.length) { s.fresh = n; keep(true); } };
export const freshCount = () => S().fresh.length;
export const doneIn = (rank: number) => MISSIONS.filter((m) => m.rank === rank && isDone(m.id)).length;
export const rankOpen = (rank: number): boolean => rank <= 0 || (rankOpen(rank - 1) && doneIn(rank - 1) >= RANK_NEED);
export const progressOf = (m: Mission) => { if (isDone(m.id)) return m.goal; const v = S().at[m.id]; return Math.min(m.goal, Array.isArray(v) ? v.length : v ?? 0); };

/* ------------------------------------------------------------------ what the race reports */
const heard = new Set<(m: Mission) => void>();
export const onMission = (fn: (m: Mission) => void) => { heard.add(fn); return () => void heard.delete(fn); };
/** Finished since the results page last asked. */
let news: Mission[] = [];
/** Moved on during this race, for the results page. */
const moved = new Set<string>();
export const takeNews = () => { const n = news; news = []; return n; };
export const movedMissions = () => MISSIONS.filter((m) => moved.has(m.id) && !isDone(m.id));
export const newRace = () => { moved.clear(); };
export function feat(on: string, n = 1, tag = "") {
  const s = S();
  // Ranks opened by this very event start counting from the next one.
  const live = MISSIONS.filter((m) => m.on === on && !s.done[m.id] && rankOpen(m.rank));
  for (const m of live) {
    if (m.each) {
      const l = Array.isArray(s.at[m.id]) ? (s.at[m.id] as string[]) : [];
      if (!tag || l.includes(tag)) continue;
      s.at[m.id] = [...l, tag];
    } else s.at[m.id] = (typeof s.at[m.id] === "number" ? (s.at[m.id] as number) : 0) + n;
    moved.add(m.id);
    if (progressOf(m) < m.goal) { keep(); continue; }
    s.done[m.id] = 1;
    delete s.at[m.id];
    s.fresh.push(...m.gives.map(keyOf));
    news.push(m);
    keep(true);
    heard.forEach((fn) => fn(m));
  }
}
export type RaceTally = { hits: number; spins: number; coins: number; wasLast: boolean };
/** Everything that is only known at the flag. */
export function raceDone(r: { mode: string; theme: string; place: number; field: number; ai: string; cls: string; racer: string; own: boolean; online: boolean; tally: RaceTally }) {
  if (r.mode === "trial") { feat("trial"); feat("track", 1, r.theme); return keep(true); }
  const win = r.place === 1;
  feat("finish");
  feat("track", 1, r.theme);
  if (r.place <= 5) feat("top5");
  if (r.place <= 3) feat("podiumTrack", 1, r.theme);
  if (win) {
    feat("win");
    feat("winTrack", 1, r.theme);
    feat("winRacer", 1, r.racer);
    if (r.cls === "rocket") feat("winRocket");
    if (r.ai === "hard" && !r.online) feat("winHard");
  }
  if (r.own) feat("own");
  if (r.online) feat("online");
  if (!r.tally.spins) feat("clean");
  if (r.tally.hits >= 4) feat("hits4");
  if (r.tally.coins >= 10) feat("rich");
  if (r.tally.wasLast && r.place <= 3) feat("comeback");
  keep(true);
}

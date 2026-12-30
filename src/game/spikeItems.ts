import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import * as Sfx from "./audio";
import type { ItemId } from "./types";
// Item Juice r3 (I4): Rocket Ships R1 hull bounds, read defensively (fallback values if the export is absent).
import * as SpikeShipsMod from "./spikeShips";
import { createItemFx, type Beam, type Blast, type Aura, type ItemModel } from "./spikeItemFx";

/**
 * Item Juice — 3D Spike item layer (round 2).
 *
 * Owns: pickup burst VFX (coin + box), player spin-out (visual-only 540° yaw on
 * `playerVisual` when Rocket Ships provides it, else shipGroup), rival hit spin
 * (3D `rivalVisual`: real 540° yaw on rotation.y, restored; billboard fallback:
 * scale.x = |base| × ±|cos| on the rival group),
 * the item roulette (position-weighted, MK-style), all 10 ItemId effects, AI
 * item use (rival → any nearby racer, player or AI), real Three.js projectile /
 * hazard meshes sized from the ship's runtime bounding box, mesh spark hits,
 * and item-slot state for Arcade HUD.
 *
 * Round 3 (docs/item-juice-r3.md): optional opts onPlayerSpin / slowPlayer (hits cost speed +
 * steering), boostRival (AI boost/star/magnet; else removed from the AI table), getPlayerHeading /
 * applyPlayerPull (world aim, after D1). Icons are sprites (public/sprites/items-spike/). One shared
 * ITEM_HIT_RADIUS for every racer; SHIP_BOUNDS only for spawn points.
 *
 * Round 2 rules (docs/item-juice-spike-round2.md):
 *  - Rocket Laser travels down the spine and hits the first racer it reaches.
 *  - Bone Toss: hold a turn to throw sideways, hold brake to throw back, otherwise forward.
 *    A thrown bone homes if someone is that way. It bumps the first racer it reaches.
 *  - Doge Magnet tugs you toward the next racer ahead, however far. Nobody ahead:
 *    toast "NO ONE AHEAD" and the item is KEPT (not consumed).
 *  - Big Bark hits ONE named racer for BARK_SEC (~2.5 s) via existing hooks only
 *    (onRivalHit once + visual wobble).
 *  - Shield (player or AI) blocks laser, bone, bark, magnet tug, mines, slick,
 *    EMP — every hit path goes through hitRacer()/blockHit().
 *
 * Does NOT own: coin / item-box meshes (spikePickups.ts), hull / plumes / shield
 * bubble (Rocket Ships / Exhaust FX), physics, AI driving (spikeRivals.ts), HUD.
 *
 * Module-level API (safe to call before/after an instance exists):
 *   onCoinCollected(pos) / onBoxCollected(pos)   ← Spike Art calls these
 *   triggerSpinout(reason?)                       ← any hit path
 *   onSpinout(cb) → unsub, spinoutProgress(), isSpinningOut()   → Exhaust FX
 *   getItemSlot(), onItemSlot(cb) → unsub         → Arcade HUD
 *   onCoinsDropped(cb) → unsub                    → Spike Art coin count
 *   isShielded(), onShield(cb) → unsub            → Exhaust FX bubble
 *   notifyRivalItem(rivalIndex)                   ← rival drove through a box
 */

// ---------------------------------------------------------------------------
// Tuning
// ---------------------------------------------------------------------------
export const ITEM_JUICE = {
  SPIN_DURATION: 0.9, // s, visual yaw spin
  SPIN_TURNS: 1.5, // 540°
  SPIN_HOP: 0.28, // visual hop height during spin (m)
  SPIN_COINS_DROPPED: 3,
  SPIN_IFRAMES: 1.4, // s of hit immunity after a spin starts
  RIVAL_FLIP_DURATION: 0.9,
  RIVAL_FLIPS: 3, // scale.x ±1 oscillations
  RIVAL_IFRAMES: 0.8, // s a rival can't be re-hit (stops one bone volley eating 3 charges)
  ROULETTE_MIN: 1.2,
  ROULETTE_MAX: 1.6,
  COIN_FLY_TIME: 0.28,
  BOOST_ITEM_SEC: 1.6,
  STAR_SEC: 4.0,
  STAR_BOOST_SEC: 2.0,
  SHIELD_SEC: 8.0,
  MAGNET_SEC: 2.0, // max tug time
  MAGNET_BOOST_SEC: 1.3, // forward pull = existing startBoost hook
  MAGNET_RANGE: 60, // m: old lock range. A magnet now grabs anyone ahead, however far.
  MAGNET_LAT_RATE: 1.4, // 1/s. Ease onto their line. Was 3.2, which snapped the ship across the road.
  MAGNET_PULL_MPS: 2.2, // sideways speed cap. A lane change, not a yank.
  EMP_RADIUS: 18,
  LASER_SPEED: 70, // m/s over the shooter's speed
  LASER_LIFE: 1.15, // s (~110 m reach at race pace)
  LASER_LANE_RATE: 2.2, // lateral units/s the bolt can drift toward its aimed racer
  BONE_SPEED_ADD: 20, // m/s over shooter speed
  BONE_LIFE: 3.0,
  BONE_TURN: 5.5, // homing turn rate (1/s)
  BONE_ORBIT_R: 0.95, // × ship length
  BARK_SEC: 2.5,
  BARK_RANGE: 60, // m
  HAZARD_LIFE: 22,
  HAZARD_ARM: 0.6,
  HAZARD_OWNER_SAFE: 1.5, // s the dropper is immune to its own hazard
  AI_ITEM_MIN: 4.0, // s between AI item uses (field-wide; a random rival rolls)
  AI_ITEM_MAX: 7.0,
  AI_ENGAGE_RANGE: 52, // m
  AI_TOAST_RANGE: 55, // m: show AI-vs-AI callouts only near the player
  PARTICLES: 384,
  SPARKS: 128,
  // ---- r3 I1: hits cost the player (applied by spike3d through opts.slowPlayer / onPlayerSpin) ----
  HIT_SPEED_MUL: 0.3, // player speed × this on a landed spin-out hit
  HIT_STEER_LOCK: 0.9, // s steering locked (= SPIN_DURATION)
  BARK_PLAYER_MUL: 0.6, // rival Big Bark on the player: lighter speed cost, no spin
  BARK_PLAYER_LOCK: 0.45, // s steering locked by a bark
  // ---- r3 I3: AI speed items through opts.boostRival(i, sec, mult) (spec locked with Drive Feel) ----
  AI_BOOST_SEC: 1.6,
  AI_BOOST_MULT: 1.25, // same as the player's BOOST_MULT
  AI_STAR_SEC: 4.0,
  AI_STAR_MULT: 1.25, // same as the player's star boost
  AI_MAGNET_SEC: 1.3,
  AI_MAGNET_MULT: 1.75, // same as the player's magnet boost
  AI_HOLD_MAX: 2.4, // s a rival holds a rolled item waiting for a target, then fires it blind
  AI_HOLD_TRY: 0.25, // s between held-item use attempts
  // ---- r3 I4: aim in the world (needs opts.getPlayerHeading, after D1) ----
  LASER_HEADING_M: 10, // m the player laser flies along the heading before it rides the spine
  LASER_HEADING_BLEND: 0.4, // last 40% of that distance eases the bolt direction onto the tangent
  SHIP_HALF_WIDTH_FALLBACK: 1.15, // m, used only when SHIP_BOUNDS lookup fails (spawn/visual offsets)
} as const;

/** r3 fairness rule (Unity/parent 2026-10-09): ONE shared item hit radius for every racer, player
 *  included — laser, bone, orbit bone, mines/slick and the magnet target check. No item hit test
 *  reads ship width/length; SHIP_BOUNDS is only used for spawn points (nose / tail) and visuals. */
export const ITEM_HIT_RADIUS = 1.0;

// ---------------------------------------------------------------------------
// Rocket Ships R1 hull bounds (ship model frame: −Z = nose). Defensive lookup.
// ---------------------------------------------------------------------------
type HullBounds = { halfWidth: number; halfLength: number; noseZ: number; tailZ: number };
type HullFoot = { body: { halfLat: number; halfLong: number; centerZ: number }; wing: { halfLat: number; halfLong: number; centerZ: number } };
const shipsApi = SpikeShipsMod as unknown as {
  getShipBounds?: (id: string) => HullBounds | undefined;
  getShipFootprint?: (id: string) => HullFoot | undefined;
  PLAYER_SHIP_ID?: string;
};
/** Bounds for a ShipId, or null when Rocket Ships' export is missing / the id is unknown. */
export const hullBoundsOf = (id: string | undefined | null): HullBounds | null => {
  if (!id) return null;
  try {
    const b = shipsApi.getShipBounds?.(id);
    return b && Number.isFinite(b.halfWidth) && b.halfWidth > 0.2 ? b : null;
  } catch {
    return null;
  }
};
export const hullFootprintOf = (id: string | undefined | null): HullFoot | null => {
  if (!id) return null;
  try {
    return shipsApi.getShipFootprint?.(id) ?? null;
  } catch {
    return null;
  }
};
const PLAYER_HULL_ID = shipsApi.PLAYER_SHIP_ID ?? "dogelon";

/** Items an AI can execute without a rival speed hook. Boost / star / magnet need
 *  opts.boostRival (r3 I3); without it they are removed from the AI roll table
 *  (renormalised odds), so an AI never rolls a dead item (`aiNoop` stays 0). */
const AI_USABLE: Partial<Record<ItemId, true>> = {
  laser: true,
  bone: true,
  mine: true,
  mine3: true,
  slick: true,
  bark: true,
  emp: true,
  shield: true,
  hunter: true,
  flare: true,
};
/** r3 I3: items that only work through opts.boostRival. */
export const AI_SPEED_ITEMS: readonly ItemId[] = ["boost", "star", "magnet", "warp"];
/** Second roll prefers the persona's kit. Driving still decides when it fires. */
const PERSONA_ITEMS: Record<string, readonly ItemId[] | undefined> = {
  aggressive: ["laser", "bone", "emp", "boost", "bark"],
  steady: ["shield", "boost", "mine", "slick"],
  risky: ["star", "warp", "bone", "magnet", "flare"],
  blocker: ["mine", "mine3", "slick", "bark", "shield"],
};

export type ItemDef = {
  id: ItemId;
  name: string;
  /** r3 I2: sprite URL (128×128 RGBA, public/sprites/items-spike/). No emoji anywhere. */
  icon: string;
  charges: number;
  color: string;
};

export const SPIKE_ITEMS: Record<ItemId, ItemDef> = {
  boost: {
    id: "boost",
    name: "Mars Fuel",
    icon: "/sprites/items-spike/boost.png?v=2",
    charges: 1,
    color: "#ffb040",
  },
  shield: {
    id: "shield",
    name: "Dome Shield",
    icon: "/sprites/items-spike/shield.png?v=2",
    charges: 1,
    color: "#7ef0ff",
  },
  emp: { id: "emp", name: "Blackout", icon: "/sprites/items-spike/emp.png?v=2", charges: 1, color: "#9be7ff" },
  star: {
    id: "star",
    name: "Good Boy Star",
    icon: "/sprites/items-spike/star.png?v=2",
    charges: 1,
    color: "#ffe27a",
  },
  slick: {
    id: "slick",
    name: "Mars Mud",
    icon: "/sprites/items-spike/slick.png?v=2",
    charges: 1,
    color: "#c84a2a",
  },
  mine: {
    id: "mine",
    name: "Grumpy Bomb",
    icon: "/sprites/items-spike/mine.png?v=2",
    charges: 1,
    color: "#ff4d5a",
  },
  magnet: {
    id: "magnet",
    name: "Red Magnet",
    icon: "/sprites/items-spike/magnet.png?v=2",
    charges: 1,
    color: "#ff4d5a",
  },
  laser: {
    id: "laser",
    name: "Paw Rockets",
    icon: "/sprites/items-spike/laser.png?v=2",
    charges: 3,
    color: "#ff3a3a",
  },
  bone: {
    id: "bone",
    name: "Bone Toss",
    icon: "/sprites/items-spike/bone.png?v=2",
    charges: 3,
    color: "#e8d2a0",
  },
  bark: {
    id: "bark",
    name: "Big Bark",
    icon: "/sprites/items-spike/bark.png?v=2",
    charges: 1,
    color: "#f4d48a",
  },
  hunter: {
    id: "hunter",
    name: "Blue Hound",
    icon: "/sprites/items-spike/hunter.png?v=2",
    charges: 1,
    color: "#5aa0ff",
  },
  mine3: {
    id: "mine3",
    name: "Triple Bombs",
    icon: "/sprites/items-spike/mine3.png?v=2",
    charges: 3,
    color: "#c8d0dc",
  },
  warp: {
    id: "warp",
    name: "Warp Gate",
    icon: "/sprites/items-spike/warp.png?v=2",
    charges: 1,
    color: "#9a7bff",
  },
  flare: {
    id: "flare",
    name: "Meteor Shower",
    icon: "/sprites/items-spike/flare.png?v=2",
    charges: 1,
    color: "#ffd23a",
  },
};

/** r3 I2: sprite URL for an item icon (the HUD and the temp slot use this, never text). */
export const itemIconUrl = (id: ItemId): string => SPIKE_ITEMS[id].icon;
/** Warm the browser cache so roulette faces never flash empty. */
let iconsPreloaded = false;
export const preloadItemIcons = () => {
  if (iconsPreloaded || typeof Image === "undefined") return;
  iconsPreloaded = true;
  for (const id of Object.keys(SPIKE_ITEMS) as ItemId[]) {
    const im = new Image();
    im.decoding = "async";
    im.src = SPIKE_ITEMS[id].icon;
  }
};

const ITEM_ORDER: ItemId[] = [
  "boost",
  "shield",
  "emp",
  "star",
  "slick",
  "mine",
  "magnet",
  "laser",
  "bone",
  "bark",
  "hunter",
  "mine3",
  "warp",
  "flare",
];

/** Weights per tier. Tier 0 = leader … tier 3 = back of pack. Each row sums to 100. */
export const ITEM_ODDS: Record<
  0 | 1 | 2 | 3,
  Partial<Record<ItemId, number>>
> = {
  0: { shield: 25, slick: 20, mine: 15, mine3: 10, boost: 15, bone: 10, laser: 5 },
  1: {
    boost: 20,
    shield: 20,
    bone: 20,
    magnet: 10,
    laser: 10,
    slick: 5,
    mine: 5,
    mine3: 10,
  },
  2: {
    laser: 20,
    boost: 15,
    bone: 10,
    emp: 15,
    bark: 15,
    mine: 5,
    magnet: 10,
    hunter: 10,
  },
  3: { star: 20, magnet: 15, laser: 10, bark: 10, boost: 10, emp: 5, hunter: 10, warp: 15, flare: 5 },
};

export const tierForPlace = (place: number, total: number): 0 | 1 | 2 | 3 => {
  if (place <= 1 || total <= 1) return 0;
  const f = (place - 1) / Math.max(1, total - 1);
  return f <= 0.34 ? 1 : f <= 0.67 ? 2 : 3;
};

export const rollItem = (
  place: number,
  total: number,
  rnd: () => number = Math.random,
  exclude?: readonly ItemId[],
): ItemId => {
  const table = ITEM_ODDS[tierForPlace(place, total)];
  // r3 I3: excluded ids weigh 0 → remaining odds renormalise (sum is recomputed).
  const w = (id: ItemId) => (exclude && exclude.includes(id) ? 0 : (table[id] ?? 0));
  let sum = 0;
  let last: ItemId | null = null;
  for (const id of ITEM_ORDER) {
    sum += w(id);
    if (w(id) > 0) last = id;
  }
  if (sum <= 0 || !last) return exclude?.includes("shield") ? "laser" : "shield";
  let r = rnd() * sum;
  for (const id of ITEM_ORDER) {
    r -= w(id);
    if (r <= 0 && w(id) > 0) return id;
  }
  return last;
};


// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------
export type ItemSlotState = {
  item: ItemId | null;
  rolling: boolean;
  rollingFace?: ItemId;
  usesLeft?: number;
  name?: string;
  icon?: string;
};

export type SpinPhase = "start" | "end";

/** -1 = player, 0..n-1 = rival index (same order as getRivals / rivalNames). */
export type RacerIdx = number;

export type SpikeItemsOpts = {
  scene: THREE.Scene;
  container: HTMLElement;
  curve: THREE.Curve<THREE.Vector3>;
  trackLength: number;
  shipGroup: THREE.Object3D;
  /** Player state along the spine (read-only). */
  getPlayer: () => { t: number; lateral: number; speed: number };
  /** Existing boost hook (spike3d startBoost). Returns false if it could not start. */
  requestBoost?: (durationSec: number, badge: string) => boolean;
  /** Magnet tug: add `d` to the player's lateral (spike3d clamps it next frame). */
  nudgePlayerLateral?: (d: number) => void;
  /** Rival visuals (group positions are world-space). */
  getRivals?: () => THREE.Object3D[];
  /** Rival display names, same order as getRivals. */
  rivalNames?: readonly string[];
  /** Race standing; falls back to spine-progress estimate. */
  getPlace?: () => { position: number; total: number };
  /** Called when an item hits a rival (Drive Feel slowdown: rivalField.hitRival). */
  onRivalHit?: (rivalIndex: number, kind: ItemId | "star") => void;
  /** Racer id behind each index (-1 = player), for voices. */
  racerId?: (i: RacerIdx) => string;
  /** Camera shake, 0..1. */
  shake?: (power: number) => void;
  /** Holds a rival back for a moment (the far end of a magnet). */
  dragRival?: (i: number, sec: number, mult: number) => void;
  aiItems?: boolean;
  /** Keyboard: F uses the item. J spins the player out in DEV builds only. */
  keyboard?: boolean;
  // ---------------- r3 (all optional; absent = old behaviour) ----------------
  /** I1: a landed player hit started ('start') / finished ('end') its spin. Never fires on a block. */
  onPlayerSpin?: (phase: SpinPhase, durationSec: number) => void;
  /** I1: player speed × mul now, steering locked lockSec (spin: 0.3 / 0.9). Never fires on a block. */
  slowPlayer?: (mul: number, lockSec: number) => void;
  /** I3 (spec locked with Drive Feel): give rival i a speed boost of `mult` for `sec`. When absent,
   *  boost/star/magnet are removed from the AI roll table. Drive Feel ignores it while i is slowed. */
  boostRival?: (i: number, sec: number, mult: number) => void;
  /** I3: optional, true while rival i is boosting (AI won't burn another speed item then). */
  isRivalBoosting?: (i: number) => boolean;
  /** I3: optional, rival i's current speed (m/s). Fallback: estimated from its spine progress. */
  getRivalSpeed?: (i: number) => number;
  /** I4 (after D1): player's world forward (unit, y ignored). Laser launches along it. */
  getPlayerHeading?: () => THREE.Vector3;
  /** Held steer / brake at the moment an item is used. Side −1 left, +1 right. Back throws behind. */
  getThrowAim?: () => { side: number; back: boolean };
  /** Rival driving persona. Items pick a target and a hold time from it. */
  getRivalPersona?: (i: number) => "aggressive" | "steady" | "risky" | "blocker" | undefined;
  /** I4 (after D1): world-space magnet pull, metres to move the player this frame. Falls back to nudgePlayerLateral. */
  applyPlayerPull?: (worldVec: THREE.Vector3) => void;
  /** r3 Task A: road surface at (t, lateral). Default: curve.userData.surfaceAt (Track Mesh T1–T3), else flat spine. */
  getSurfaceAt?: (t: number, lateral: number) => { y: number; normal: THREE.Vector3 };
  /** False while paused or on the results screen. Every use path (key, tap, slot) checks this. */
  canUseItem?: () => boolean;
  /** Coins the player is actually holding. A spin-out cannot drop more than this. */
  liveCoins?: () => number;
  /** True while that racer is off the road in the air. Hazards do not hit them. */
  isAirborne?: (i: RacerIdx) => boolean;
  /** Online: another machine decides what happens to that racer. */
  isNet?: (i: RacerIdx) => boolean;
  /** Online: an item was used here, by the player (-1) or a computer racer. */
  onItemUsed?: (owner: RacerIdx, id: ItemId, victim: RacerIdx) => void;
  /** What the player's rocket brings to items. */
  perks?: { luck: number; tough: boolean; second: boolean };
  /** Every landed or blocked hit. */
  onEvent?: (kind: ItemEvent["kind"], owner: RacerIdx, victim: RacerIdx, result: ItemEvent["result"]) => void;
  /** True once that racer has finished. A hunter bolt dies instead of chasing a finished leader. */
  racerGone?: (i: RacerIdx) => boolean;
};

export type ItemEvent = {
  kind: ItemId | "star" | "orbit-bone";
  owner: RacerIdx;
  victim: RacerIdx;
  result: "hit" | "blocked" | "noop" | "kept";
  at: number; // item-clock seconds
};

export type SpikeItemsHandle = {
  update: (dt: number) => void;
  triggerSpinout: (reason?: string) => boolean;
  onCoinCollected: (pos: THREE.Vector3) => void;
  onBoxCollected: (pos: THREE.Vector3) => void;
  useItem: () => void;
  giveItem: (id: ItemId) => void;
  /** A shield without using an item. */
  guard: (sec: number) => void;
  /** A line in the item notices. */
  tell: (text: string, colour?: string) => void;
  startRoulette: () => void;
  getItemSlot: () => ItemSlotState;
  notifyRivalItem: (rivalIndex: number) => void;
  setPlaceOverride: (p: number | null) => void;
  /** Drop held item / roulette and (optionally) shield + star. */
  clearItem: (alsoBuffs?: boolean) => void;
  /** True only while this race's shield timer is still running. The bubble reads this every frame. */
  shielding: () => boolean;
  /** Asteroid hit: true if star or shield absorbed it. */
  crackShield: () => boolean;
  stats: () => {
    coins: number;
    boxes: number;
    spins: number;
    blocked: number;
    rivalHits: number;
    aiUses: number;
    aiVsAi: number;
    aiOnPlayer: number;
    aiNoop: number;
    aiRolls: number;
    aiFired: number;
    aiBlind: number;
    aiSpeed: number;
    playerSlows: number;
  };
  /** Debug/test helper: world point `m` metres ahead of the player on its lane. */
  aheadPoint: (m: number, yOff?: number) => THREE.Vector3;
  /** DEV/test: force an AI item use (owner rival, item, optional victim; -1 = player). */
  aiUse: (owner: number, id: ItemId, victim?: RacerIdx) => boolean;
  /** The slingshot out of somebody's wake. */
  sling: (sec: number) => void;
  /** Sparks, stars and a flash where two ships meet. power 0..1.5. */
  bumpFx: (at: THREE.Vector3, go: THREE.Vector3, power: number) => void;
  /** The tunnel of air from the racer in front. */
  wake: (from: THREE.Vector3 | null, pull: number, full: number) => void;
  /** Online: replay an item used on another machine. */
  netUse: (owner: number, id: ItemId, victim: RacerIdx) => void;
  /** Online: that racer's own report: spinning, shield up, untouchable. */
  netFlags: (i: number, spin: boolean, shield: boolean, star: boolean) => void;
  /** Online: the player's own flags. */
  myFlags: () => { spin: boolean; shield: boolean; star: boolean };
  aiFlags: (i: number) => { spin: boolean; shield: boolean; star: boolean };
  /** DEV/test: pause / resume the field's natural AI item cadence (forced aiUse still works). */
  setAiItems: (on: boolean) => void;
  /** DEV/test: give rival `i` a shield for `sec`. */
  setRivalShield: (i: number, sec: number) => void;
  /** r3 DEV/test: give rival i a roll (optionally a fixed item); it is held until it can fire. */
  aiGive: (i: number, id?: ItemId) => boolean;
  /** r3 DEV/test: AI roll log (who rolled what at which place, when/if it fired, blind or not). */
  aiLog: () => { i: number; place: number; id: ItemId; rolledAt: number; firedAt: number | null; blind: boolean; rerolledFrom?: ItemId }[];
  /** r3 Task A DEV/test: every live item's height vs the road surface under it (dy = y − surface − intended hover),
   *  plus hazard placement relative to its dropper. */
  surfaceCheck: () => { kind: string; t: number; lat: number; dy: number; tilt: number }[];
  /** r3 DEV/test: rival speeds (m/s) as used for AI projectiles, star timers, held items. */
  aiState: () => { speed: number[]; star: number[]; held: (ItemId | null)[]; hookBoostRival: boolean };
  /** DEV/test: racer table (spine t, lateral, forward gap from player in m). */
  racers: () => { idx: RacerIdx; name: string; t: number; lat: number; gap: number; shield: boolean; bark: number; vis: { name: string; rotY: number; scaleX: number } | null }[];
  /** DEV/test: recent item events (newest last, capped). */
  events: () => ItemEvent[];
  /** DEV/test: live state snapshot. */
  state: () => {
    shipLen: number;
    projectiles: { kind: string; owner: number; target: number; x: number; y: number; z: number }[];
    hazards: { kind: string; owner: number; x: number; z: number }[];
    magnet: { on: boolean; target: number };
    orbitBones: number;
    shield: boolean;
  };
  dispose: () => void;
};

// ---------------------------------------------------------------------------
// Module-level listener API (Exhaust FX / Arcade HUD / Spike Art)
// ---------------------------------------------------------------------------
const spinListeners = new Set<
  (phase: SpinPhase, durationSec: number) => void
>();
const slotListeners = new Set<(s: ItemSlotState) => void>();
const coinDropListeners = new Set<(n: number) => void>();
const shieldListeners = new Set<(on: boolean) => void>();
let active: SpikeItemsHandle | null = null;
let spinT = -1; // elapsed; <0 = idle
let shieldOn = false;
let slotSnap: ItemSlotState = { item: null, rolling: false };

export function onSpinout(
  cb: (phase: SpinPhase, durationSec: number) => void,
): () => void {
  spinListeners.add(cb);
  return () => spinListeners.delete(cb);
}
export const isSpinningOut = () => spinT >= 0;
export const spinoutProgress = () =>
  spinT < 0 ? 0 : Math.min(1, spinT / ITEM_JUICE.SPIN_DURATION);
export function onItemSlot(cb: (s: ItemSlotState) => void): () => void {
  slotListeners.add(cb);
  cb(slotSnap);
  return () => slotListeners.delete(cb);
}
export const getItemSlot = (): ItemSlotState => slotSnap;
export function onCoinsDropped(cb: (n: number) => void): () => void {
  coinDropListeners.add(cb);
  return () => coinDropListeners.delete(cb);
}
export function onShield(cb: (on: boolean) => void): () => void {
  shieldListeners.add(cb);
  return () => shieldListeners.delete(cb);
}
export const isShielded = () => shieldOn;
export const triggerSpinout = (reason?: string) =>
  active?.triggerSpinout(reason) ?? false;
export const onCoinCollected = (pos: THREE.Vector3) =>
  active?.onCoinCollected(pos);
export const onBoxCollected = (pos: THREE.Vector3) =>
  active?.onBoxCollected(pos);
export const notifyRivalItem = (rivalIndex: number) =>
  active?.notifyRivalItem(rivalIndex);
export const useItem = () => active?.useItem();

const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const easeOutBack = (x: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

type SheetKind = "pickup" | "spin" | "shield" | "hit";
const SHEETS: Record<
  SheetKind,
  { url: string; frames: number; fps: number; pool: number }
> = {
  pickup: { url: "/sprites/vfx/pickup-burst.png", frames: 6, fps: 22, pool: 6 },
  spin: { url: "/sprites/vfx/spinout-tell.png", frames: 6, fps: 16, pool: 3 },
  shield: {
    url: "/sprites/vfx/shield-pickup-flash.png",
    frames: 4,
    fps: 12,
    pool: 1,
  },
  hit: { url: "/sprites/vfx/hit-sparks.png", frames: 6, fps: 18, pool: 4 },
};

type SheetSprite = {
  kind: SheetKind;
  sprite: THREE.Sprite;
  tex: THREE.Texture | null;
  t: number;
  alive: boolean;
  follow: THREE.Object3D | null;
  followY: number;
  scale: number;
};
type FlyCoin = {
  sprite: THREE.Sprite;
  mode: 0 | 1 | 2; // 0 idle · 1 fly-to-ship · 2 drop
  t: number;
  from: THREE.Vector3;
  vel: THREE.Vector3;
  /** r3 Task A (drop mode): road coords at spawn, used to find the local floor on hills/banks. */
  rt?: number;
  rlat?: number;
};
type Shard = {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  t: number;
  life: number;
  alive: boolean;
};
type Ring = {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  t: number;
  life: number;
  r0: number;
  r1: number;
  alive: boolean;
  follow: THREE.Object3D | null;
};

type Projectile = {
  kind: "laser" | "bone";
  obj: THREE.Object3D;
  alive: boolean;
  owner: RacerIdx;
  target: RacerIdx; // homing target (bone) / aim (laser); -2 = none
  t: number; // laser: spine param
  lat: number; // laser: lateral (fixed after fire)
  speed: number; // m/s
  life: number;
  age: number;
  homing: boolean; // bone: world-space homing; false = spine-follow
  /** r3 I4: metres left of heading flight (player laser with getPlayerHeading); 0 = spine mode. */
  free: number;
  dir: THREE.Vector3;
  hint: number;
  /** r3 Task A: road coords last frame (swept road-surface hit test). */
  pt: number;
  plat: number;
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  vel: THREE.Vector3;
  /** Hunter: homes on one racer and ignores everyone else. */
  lock: boolean;
  /** The blue hound rather than a paw rocket. */
  hound: boolean;
};

type Hazard = {
  kind: "mine" | "slick";
  obj: THREE.Object3D;
  light: THREE.Object3D | null;
  alive: boolean;
  pos: THREE.Vector3;
  age: number;
  owner: RacerIdx;
  phase: number;
  /** r3 Task A: road coords of the drop + surface normal (hazard sits flat on the banked road). */
  t: number;
  lat: number;
  normal: THREE.Vector3;
  yaw: number;
};

type RivalFx = {
  flipT: number;
  baseScaleX: number;
  target: THREE.Object3D | null;
  /** true = 3D rivalVisual → real yaw spin; false = billboard scale.x flip-flop */
  yaw: boolean;
  baseRotY: number;
  spinLayer: { wrote: number; off: number; active: boolean };
  barkLayer: { wrote: number; off: number; active: boolean };
  barkT: number;
  barkBaseRotZ: number;
  barkTarget: THREE.Object3D | null;
  /** How the ship is thrown: tumbled by a blast, sent flat by mud, or hopped by a bump. */
  how: "tumble" | "slide" | "hop";
  lift: number;
  pitch: number;
};

type Spark = {
  alive: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  max: number;
  len: number;
};

type Shock = {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  alive: boolean;
  t: number;
  life: number;
  r0: number;
  r1: number;
  follow: THREE.Object3D | null;
};

const MAX_RACERS = 16;
const REASON: Record<string, string> = {
  laser: "Rocket",
  hunter: "Blue Hound",
  flare: "Meteor",
  bone: "Bone",
  "orbit-bone": "Bone",
  mine: "Bomb",
  slick: "Mud",
  emp: "Blackout",
  bark: "Bark",
  star: "Star",
};

export function createSpikeItems(opts: SpikeItemsOpts): SpikeItemsHandle {
  const K = ITEM_JUICE;
  const { scene, container, curve, shipGroup } = opts;
  // r3: optional hooks. A DEV-only window stub (__itemJuiceHooks) lets the headless test observe
  // them without touching spike3d.ts; real opts always win.
  type R3Hooks = Pick<SpikeItemsOpts, "onPlayerSpin" | "slowPlayer" | "boostRival" | "isRivalBoosting" | "getRivalSpeed" | "getPlayerHeading" | "applyPlayerPull">;
  const devHooks = (): Partial<R3Hooks> =>
    import.meta.env?.DEV && typeof window !== "undefined"
      ? ((window as unknown as { __itemJuiceHooks?: Partial<R3Hooks> }).__itemJuiceHooks ?? {})
      : {};
  // DEV/test only: __itemJuiceHooks[k] = null simulates "opt not wired"; __itemJuiceSpy(k, args) observes calls.
  const hook = <N extends keyof R3Hooks>(k: N): R3Hooks[N] => {
    const dh = devHooks() as Record<string, unknown>;
    if (import.meta.env?.DEV && k in dh && dh[k] === null) return undefined as R3Hooks[N];
    const f = opts[k] ?? (dh[k] as R3Hooks[N]);
    const spy = import.meta.env?.DEV && typeof window !== "undefined"
      ? (window as unknown as { __itemJuiceSpy?: (k: string, a: unknown[]) => void }).__itemJuiceSpy
      : undefined;
    if (!f || !spy) return f;
    return ((...a: unknown[]) => {
      spy(k, a);
      return (f as (...x: unknown[]) => unknown)(...a);
    }) as R3Hooks[N];
  };
  preloadItemIcons();
  const L = Math.max(1, opts.trackLength);
  const root = new THREE.Group();
  root.name = "spikeItems";
  scene.add(root);

  let disposedFlag = false;
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(x: T) => {
    disposables.push(x);
    return x;
  };
  const fx3 = createItemFx(root);
  track(fx3);
  /** Shake falls off with distance from the player. */
  const quake = (at: THREE.Vector3, power: number) => { const k = power * (1 - at.distanceTo(shipGroup.position) / 45); if (k > 0.05) { opts.shake?.(Math.min(1, k)); Sfx.sfxBoom(Math.min(1, k), "boom"); } };
  /** Which kind of blast an item leaves. */
  const BLAST_OF: Record<string, Blast> = { laser: "fire", hunter: "blue", mine: "fire", mine3: "fire", flare: "fire", emp: "electric", slick: "mud", star: "gold" };
  const loader = new THREE.TextureLoader();
  const baseTex: Partial<Record<SheetKind | "coin", THREE.Texture>> = {};

  // ---------- spine lookup table (racer progress / targeting) ----------
  const LUT_N = Math.round(THREE.MathUtils.clamp(L / 1.25, 240, 1400));
  const lut: THREE.Vector3[] = [];
  for (let i = 0; i < LUT_N; i++) lut.push(curve.getPointAt(i / LUT_N));
  const nearestIdx = (p: THREE.Vector3, hint: number) => {
    let best = 0;
    let bd = Infinity;
    if (hint >= 0) {
      // local window around the last known sample (cheap, per frame)
      for (let k = -14; k <= 14; k++) {
        const i = (((hint + k) % LUT_N) + LUT_N) % LUT_N;
        const d = lut[i]!.distanceToSquared(p);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      if (bd < 36) return best;
      bd = Infinity;
    }
    for (let i = 0; i < LUT_N; i++) {
      const d = lut[i]!.distanceToSquared(p);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  };
  /** Signed forward gap in metres from a→b along the loop, in (−L/2, L/2]. */
  const gapM = (ta: number, tb: number) => {
    let d = tb - ta;
    d -= Math.round(d);
    return d * L;
  };
  const up = new THREE.Vector3(0, 1, 0);
  const _p = new THREE.Vector3();
  const _tan = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _v = new THREE.Vector3();
  const _v2 = new THREE.Vector3();
  const _v3 = new THREE.Vector3();
  const _aim = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _zAxis = new THREE.Vector3(0, 0, 1);
  // r3 Task A: Track Mesh T1–T3 surface API on the course curve (hills + banking), flat fallback.
  type FrameLike = { pos: THREE.Vector3; tangent: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3 };
  type SurfLike = { y: number; normal: THREE.Vector3 };
  const cud = ((curve as unknown as { userData?: Record<string, unknown> }).userData ?? {}) as {
    frameAt?: (t: number, out?: FrameLike) => FrameLike;
    surfaceAt?: (t: number, lateral: number, out?: SurfLike) => SurfLike;
  };
  const frameAtFn = typeof cud.frameAt === "function" ? cud.frameAt : null;
  const courseSurfaceAt = typeof cud.surfaceAt === "function" ? cud.surfaceAt : null;
  const _frm: FrameLike = { pos: new THREE.Vector3(), tangent: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3() };
  const _srf = { y: 0, normal: new THREE.Vector3(0, 1, 0), bankRad: 0, zone: "road", edgeDist: 0 } as SurfLike;
  const _upN = new THREE.Vector3(0, 1, 0); // banked road up at the last spineFrame
  const spineFrame = (t: number) => {
    const tt = ((t % 1) + 1) % 1;
    if (frameAtFn) {
      frameAtFn(tt, _frm);
      _p.copy(_frm.pos);
      _tan.copy(_frm.tangent);
      _right.copy(_frm.right); // banked: road point = pos + right · lateral (exactly how surfaceAt gets y)
      _upN.copy(_frm.up);
      return;
    }
    curve.getPointAt(tt, _p);
    curve.getTangentAt(tt, _tan).normalize();
    _right.crossVectors(_tan, up);
    if (_right.lengthSq() < 1e-6) _right.set(1, 0, 0);
    else _right.normalize();
    _upN.set(0, 1, 0);
  };
  /** Road surface (y + normal) at (t, lateral). Opt → Track Mesh surfaceAt → flat spine. */
  const surfAt = (t: number, lat: number): SurfLike => {
    const tt = ((t % 1) + 1) % 1;
    if (opts.getSurfaceAt) {
      const r = opts.getSurfaceAt(tt, lat);
      _srf.y = r.y;
      _srf.normal.copy(r.normal);
      return _srf;
    }
    if (courseSurfaceAt) return courseSurfaceAt(tt, lat, _srf);
    spineFrame(tt);
    _srf.y = _p.y + _right.y * lat;
    _srf.normal.copy(_upN);
    return _srf;
  };
  /** World point ON the road surface at (t, lateral) → out. */
  const roadPoint = (t: number, lat: number, out: THREE.Vector3) => {
    spineFrame(t);
    out.copy(_p).addScaledVector(_right, lat);
    out.y = surfAt(t, lat).y;
    return out;
  };
  /** Lateral of a world point at t, from horizontal components only (height above the road can't skew it on a bank). */
  const lateralOf = (pos: THREE.Vector3, t: number) => {
    spineFrame(t);
    const rx = _right.x;
    const rz = _right.z;
    const r2 = rx * rx + rz * rz || 1;
    return ((pos.x - _p.x) * rx + (pos.z - _p.z) * rz) / r2;
  };
  /** Road-surface distance² between two road coords: along-track metres² + lateral². */
  const roadD2 = (ta: number, la: number, tb: number, lb: number) => {
    const g = gapM(ta, tb);
    const d = lb - la;
    return g * g + d * d;
  };
  /** Swept road-surface distance²: segment (ta0,la0)→(ta1,la1) vs point (tb,lb). */
  const roadSegD2 = (ta0: number, la0: number, ta1: number, la1: number, tb: number, lb: number) => {
    const ax = gapM(tb, ta0);
    const ay = la0 - lb;
    const dx = gapM(ta0, ta1);
    const dy = la1 - la0;
    const l2 = dx * dx + dy * dy;
    let u = l2 > 1e-9 ? -(ax * dx + ay * dy) / l2 : 0;
    u = Math.max(0, Math.min(1, u));
    const x = ax + dx * u;
    const y = ay + dy * u;
    return x * x + y * y;
  };
  let projHint = -1;
  /** World point → road coords (t, lat) (windowed LUT search with a shared hint). */
  const projectRoad = (pos: THREE.Vector3, hint = projHint) => {
    const li = nearestIdx(pos, hint);
    projHint = li;
    const t = refineT(pos, li);
    return { t, lat: lateralOf(pos, t), li };
  };
  const _Y = new THREE.Vector3(0, 1, 0);
  const _qN = new THREE.Quaternion();
  const _qY = new THREE.Quaternion();
  /** Orient a flat (XZ-authored) FX mesh to the road normal under world point `at`. */
  const tiltToRoad = (o: THREE.Object3D, at: THREE.Vector3) => {
    const rc = projectRoad(at);
    o.quaternion.setFromUnitVectors(_Y, surfAt(rc.t, rc.lat).normal);
  };
  /** Ground FX lift above the road surface (rings / shock discs sit just above the banked, sloped road). */
  const FX_LIFT = 0.06;
  /** Put a flat ground-FX mesh on the road under `at` (height + tilt from surfaceAt). */
  const groundToRoad = (o: THREE.Object3D, at: THREE.Vector3) => {
    const rc = projectRoad(at);
    const sf = surfAt(rc.t, rc.lat);
    o.position.set(at.x, sf.y + FX_LIFT, at.z);
    o.quaternion.setFromUnitVectors(_Y, sf.normal);
    o.userData.rt = rc.t;
    o.userData.rlat = rc.lat;
  };
  /** Refine a LUT sample to a continuous t by projecting onto the local tangent. */
  const refineT = (pos: THREE.Vector3, i: number) => {
    const t0 = i / LUT_N;
    spineFrame(t0);
    // own scratch: callers often pass _v2 as pos (do not alias)
    const along = (pos.x - _p.x) * _tan.x + (pos.y - _p.y) * _tan.y + (pos.z - _p.z) * _tan.z;
    return (((t0 + along / L) % 1) + 1) % 1;
  };

  // ---------- ship size (Rocket Ships hull, read at runtime) ----------
  let shipLen = 2.0;
  let shipW = 1.2;
  const _box = new THREE.Box3();
  const _size = new THREE.Vector3();
  let playerVisual: THREE.Object3D | null = null;
  const findPlayerVisual = () =>
    shipGroup.getObjectByName("playerVisual") ?? null;
  const measureShip = () => {
    const src =
      findPlayerVisual() ?? shipGroup.getObjectByName("hullRoot") ?? shipGroup;
    src.updateWorldMatrix(true, true);
    _box.setFromObject(src, true);
    if (_box.isEmpty()) return;
    _box.getSize(_size);
    const len = Math.max(_size.x, _size.z);
    const w = Math.min(_size.x, _size.z);
    if (!(len > 0.3 && len < 12)) return;
    shipLen = len;
    shipW = Math.max(0.3, w);
    applyScale();
  };
  const measureAt = [0.15, 1.2, 3.5, 8];
  let measureIdx = 0;
  // filled in once meshes exist
  let applyScale = () => {};

  // ---------- racer cache (player = slot 0, rival i = slot i+1) ----------
  const rT = new Float32Array(MAX_RACERS);
  const rLat = new Float32Array(MAX_RACERS);
  const rHint = new Int32Array(MAX_RACERS).fill(-1);
  let nR = 0; // rivals this frame
  const rivals = () => opts.getRivals?.() ?? [];
  const rivalName = (i: number) =>
    (opts.rivalNames?.[i] ?? `RIVAL ${i + 1}`).toUpperCase();
  const racerName = (idx: RacerIdx) => (idx < 0 ? "YOU" : rivalName(idx));
  const playerT = () => ((opts.getPlayer().t % 1) + 1) % 1;
  const racerPos = (idx: RacerIdx): THREE.Vector3 =>
    idx < 0 ? shipGroup.position : (rivals()[idx]?.position ?? shipGroup.position);
  const racerObj = (idx: RacerIdx): THREE.Object3D | null =>
    idx < 0 ? shipGroup : (rivals()[idx] ?? null);
  const tOf = (idx: RacerIdx) => rT[idx + 1]!;
  const latOf = (idx: RacerIdx) => rLat[idx + 1]!;
  const refreshRacers = () => {
    const rs = rivals();
    nR = Math.min(rs.length, MAX_RACERS - 1);
    const pl = opts.getPlayer();
    rT[0] = ((pl.t % 1) + 1) % 1;
    rLat[0] = pl.lateral;
    for (let i = 0; i < nR; i++) {
      const g = rs[i]!;
      const ud = g.userData as { spikeT?: number; spikeLat?: number };
      if (typeof ud.spikeT === "number" && Number.isFinite(ud.spikeT)) {
        rT[i + 1] = ((ud.spikeT % 1) + 1) % 1;
        rLat[i + 1] = typeof ud.spikeLat === "number" && Number.isFinite(ud.spikeLat) ? ud.spikeLat : 0;
        continue;
      }
      const pos = g.position;
      const li = nearestIdx(pos, rHint[i + 1]!);
      rHint[i + 1] = li;
      const t = refineT(pos, li);
      rT[i + 1] = t;
      rLat[i + 1] = lateralOf(pos, t);
    }
  };
  /** Forward gap in metres from racer a to racer b (>0 = b ahead of a). */
  const gapR = (a: RacerIdx, b: RacerIdx) => gapM(tOf(a), tOf(b));
  /** Nearest racer ahead of `from` with gap in (minM, maxM). -2 = none. */
  const nearestAheadOf = (from: RacerIdx, maxM: number, minM = 0.5) => {
    let best = -2;
    let bestGap = Infinity;
    for (let r = -1; r < nR; r++) {
      if (r === from) continue;
      const g = gapR(from, r);
      if (g > minM && g < maxM && g < bestGap) {
        bestGap = g;
        best = r;
      }
    }
    return best;
  };
  /** Spline aim first. If the road fold hides them, take the nearest hull in front of the nose. */
  const aimAhead = (from: RacerIdx, maxM: number) => {
    const onRoad = nearestAheadOf(from, maxM);
    if (onRoad >= -1) return onRoad;
    forwardOf(from, _fwd);
    const origin = racerPos(from);
    let best = -2;
    let bestD = maxM;
    for (let r = -1; r < nR; r++) {
      if (r === from) continue;
      const p = racerPos(r);
      const dx = p.x - origin.x;
      const dz = p.z - origin.z;
      const along = dx * _fwd.x + dz * _fwd.z;
      if (along < 2) continue;
      const d = Math.hypot(dx, dz);
      if (d < bestD) {
        bestD = d;
        best = r;
      }
    }
    return best;
  };
  const nearestBehindOf = (from: RacerIdx, maxM: number) => {
    let best = -2;
    let bestGap = Infinity;
    for (let r = -1; r < nR; r++) {
      if (r === from) continue;
      const g = -gapR(from, r);
      if (g > 0.5 && g < maxM && g < bestGap) {
        bestGap = g;
        best = r;
      }
    }
    return best;
  };
  /** Nearest racer off to one side (side −1 left, +1 right), ahead or behind. -2 = none. */
  const nearestOnSide = (from: RacerIdx, side: number, maxM: number) => {
    let best = -2;
    let bestD = Infinity;
    const sgn = Math.sign(side);
    if (!sgn) return -2;
    for (let r = -1; r < nR; r++) {
      if (r === from) continue;
      const dl = latOf(r) - latOf(from);
      if (dl * sgn <= 0.6) continue;
      const d = Math.hypot(gapR(from, r), dl);
      if (d < maxM && d < bestD) {
        bestD = d;
        best = r;
      }
    }
    return best;
  };
  const candBuf = new Int32Array(MAX_RACERS);
  /** Random racer (≠ from) whose forward gap from `from` lies in [lo, hi]. Fair: player is one candidate. */
  const pickCandidate = (from: RacerIdx, lo: number, hi: number) => {
    let n = 0;
    for (let r = -1; r < nR; r++) {
      if (r === from) continue;
      const g = gapR(from, r);
      if (g >= lo && g <= hi) candBuf[n++] = r;
    }
    return n ? candBuf[Math.floor(Math.random() * n)]! : -2;
  };
  /** Place of racer idx by spine gap (1 = leader among racers within half a lap). */
  const placeOfRacer = (idx: RacerIdx) => {
    let ahead = 0;
    for (let r = -1; r < nR; r++) if (r !== idx && gapR(idx, r) > 0) ahead++;
    return ahead + 1;
  };

  // ---------- particles (one Points, pooled) ----------
  const N = K.PARTICLES;
  const pPos = new Float32Array(N * 3);
  const pCol = new Float32Array(N * 3);
  const pSize = new Float32Array(N);
  const pAlpha = new Float32Array(N);
  const pVel = new Float32Array(N * 3);
  const pLife = new Float32Array(N);
  const pMax = new Float32Array(N);
  const pSize0 = new Float32Array(N);
  const pGrav = new Float32Array(N);
  let pCursor = 0;
  const pGeo = track(new THREE.BufferGeometry());
  pGeo.setAttribute(
    "position",
    new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage),
  );
  pGeo.setAttribute(
    "color",
    new THREE.BufferAttribute(pCol, 3).setUsage(THREE.DynamicDrawUsage),
  );
  pGeo.setAttribute(
    "aSize",
    new THREE.BufferAttribute(pSize, 1).setUsage(THREE.DynamicDrawUsage),
  );
  pGeo.setAttribute(
    "aAlpha",
    new THREE.BufferAttribute(pAlpha, 1).setUsage(THREE.DynamicDrawUsage),
  );
  const pMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      uniforms: { uScale: { value: 300 } },
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aAlpha;
        uniform float uScale;
        varying vec3 vCol;
        varying float vA;
        void main() {
          vCol = color;
          vA = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / max(0.5, -mv.z);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vCol;
        varying float vA;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float r = length(d) * 2.0;
          float core = smoothstep(1.0, 0.0, r);
          float star = max(smoothstep(0.16, 0.0, abs(d.x)) , smoothstep(0.16, 0.0, abs(d.y))) * smoothstep(1.0, 0.3, r);
          float a = (core * core + star * 0.6) * vA;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vCol * (1.0 + core * 0.28), a);
        }
      `,
    }),
  );
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  points.renderOrder = 10;
  root.add(points);
  const _cA = new THREE.Color();
  const _cB = new THREE.Color();
  const emit = (
    at: THREE.Vector3,
    count: number,
    colA: number,
    colB: number,
    speed: number,
    life: number,
    size: number,
    upBias = 0.4,
    grav = -6,
  ) => {
    _cA.setHex(colA === 0xffffff ? 0xf0a030 : colA);
    _cB.setHex(colB === 0xffffff ? 0xe25822 : colB);
    for (let k = 0; k < count; k++) {
      const i = pCursor;
      pCursor = (pCursor + 1) % N;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const s = speed * (0.45 + Math.random() * 0.75);
      pPos[i * 3] = at.x;
      pPos[i * 3 + 1] = at.y;
      pPos[i * 3 + 2] = at.z;
      pVel[i * 3] = Math.sin(ph) * Math.cos(th) * s;
      pVel[i * 3 + 1] = Math.cos(ph) * s * 0.7 + upBias * speed;
      pVel[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * s;
      const m = Math.random();
      pCol[i * 3] = _cA.r + (_cB.r - _cA.r) * m;
      pCol[i * 3 + 1] = _cA.g + (_cB.g - _cA.g) * m;
      pCol[i * 3 + 2] = _cA.b + (_cB.b - _cA.b) * m;
      pMax[i] = life * (0.6 + Math.random() * 0.6);
      pLife[i] = pMax[i]!;
      pSize0[i] = size * (0.6 + Math.random() * 0.8);
      pGrav[i] = grav;
    }
  };
  const updateParticles = (dt: number) => {
    const drag = Math.exp(-3.2 * dt);
    let live = 0;
    for (let i = 0; i < N; i++) {
      if (pLife[i]! > 0) live++;
      if (pLife[i]! <= 0) {
        if (pAlpha[i] !== 0) {
          pAlpha[i] = 0;
          pSize[i] = 0;
        }
        continue;
      }
      pLife[i] = pLife[i]! - dt;
      const f = Math.max(0, pLife[i]! / pMax[i]!);
      pVel[i * 3] = pVel[i * 3]! * drag;
      pVel[i * 3 + 1] = pVel[i * 3 + 1]! * drag + pGrav[i]! * dt;
      pVel[i * 3 + 2] = pVel[i * 3 + 2]! * drag;
      pPos[i * 3] = pPos[i * 3]! + pVel[i * 3]! * dt;
      pPos[i * 3 + 1] = pPos[i * 3 + 1]! + pVel[i * 3 + 1]! * dt;
      pPos[i * 3 + 2] = pPos[i * 3 + 2]! + pVel[i * 3 + 2]! * dt;
      pAlpha[i] = f;
      pSize[i] = pSize0[i]! * (0.35 + 0.65 * f);
    }
    (pGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (pGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (pGeo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (pGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    points.visible = live > 0; // 0 draw calls while idle
  };
  // ---------- sprite-sheet billboards (Mode-7 sheets reused) ----------
  const sheetPool: SheetSprite[] = [];
  (Object.keys(SHEETS) as SheetKind[]).forEach((kind) => {
    const cfg = SHEETS[kind];
    for (let i = 0; i < cfg.pool; i++) {
      const mat = track(
        new THREE.SpriteMaterial({
          transparent: true,
          depthWrite: false,
          depthTest: false,
          blending: THREE.AdditiveBlending,
          opacity: 0,
        }),
      );
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.renderOrder = 12;
      root.add(sprite);
      sheetPool.push({
        kind,
        sprite,
        tex: null,
        t: 0,
        alive: false,
        follow: null,
        followY: 0,
        scale: 1,
      });
    }
    loader.load(cfg.url, (tex) => {
      if (disposedFlag) {
        tex.dispose();
        return;
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      baseTex[kind] = track(tex);
      for (const s of sheetPool) {
        if (s.kind !== kind) continue;
        const c = track(tex.clone());
        c.repeat.set(1 / cfg.frames, 1);
        c.offset.set(0, 0);
        c.needsUpdate = true;
        s.tex = c;
        (s.sprite.material as THREE.SpriteMaterial).map = c;
        (s.sprite.material as THREE.SpriteMaterial).needsUpdate = true;
      }
    });
  });
  const playSheet = (
    kind: SheetKind,
    at: THREE.Vector3,
    scale: number,
    follow: THREE.Object3D | null = null,
    followY = 0,
  ) => {
    let pick: SheetSprite | null = null;
    let oldest: SheetSprite | null = null;
    for (const s of sheetPool) {
      if (s.kind !== kind) continue;
      if (!s.alive) {
        pick = s;
        break;
      }
      if (!oldest || s.t > oldest.t) oldest = s;
    }
    pick = pick ?? oldest;
    if (!pick) return;
    pick.alive = true;
    pick.t = 0;
    pick.follow = follow;
    pick.followY = followY;
    pick.scale = scale;
    pick.sprite.position.copy(at);
    pick.sprite.scale.set(
      scale,
      (scale * (kind === "shield" ? 96 : 64)) / (kind === "shield" ? 96 : 64),
      1,
    );
    pick.sprite.visible = true;
  };
  const updateSheets = (dt: number) => {
    for (const s of sheetPool) {
      if (!s.alive) continue;
      const cfg = SHEETS[s.kind];
      s.t += dt;
      const frame = Math.floor(s.t * cfg.fps);
      if (frame >= cfg.frames) {
        s.alive = false;
        s.sprite.visible = false;
        (s.sprite.material as THREE.SpriteMaterial).opacity = 0;
        continue;
      }
      if (s.tex) s.tex.offset.x = frame / cfg.frames;
      if (s.follow) s.sprite.position.copy(s.follow.position).y += s.followY;
      const f = (s.t * cfg.fps) / cfg.frames;
      (s.sprite.material as THREE.SpriteMaterial).opacity = 1 - f * f * 0.6;
      const sc = s.scale * (0.85 + 0.3 * easeOutCubic(Math.min(1, f * 1.5)));
      s.sprite.scale.set(sc, sc, 1);
    }
  };
  // ---------- flying / dropped coins (coin.png billboard; not the track coins) ----------
  const flyCoins: FlyCoin[] = [];
  const coinMat = track(
    new THREE.SpriteMaterial({ transparent: true, depthWrite: false }),
  );
  loader.load("/sprites/coin.png?v=12", (tex) => {
    if (disposedFlag) {
      tex.dispose();
      return;
    }
    tex.colorSpace = THREE.SRGBColorSpace;
    baseTex.coin = track(tex);
    coinMat.map = tex;
    coinMat.needsUpdate = true;
  });
  for (let i = 0; i < 12; i++) {
    const sprite = new THREE.Sprite(coinMat);
    sprite.visible = false;
    sprite.renderOrder = 11;
    root.add(sprite);
    flyCoins.push({
      sprite,
      mode: 0,
      t: 0,
      from: new THREE.Vector3(),
      vel: new THREE.Vector3(),
    });
  }
  const takeCoin = () => flyCoins.find((c) => c.mode === 0) ?? flyCoins[0]!;
  const updateCoins = (dt: number) => {
    for (const c of flyCoins) {
      if (c.mode === 0) continue;
      c.t += dt;
      if (c.mode === 1) {
        const f = Math.min(1, c.t / K.COIN_FLY_TIME);
        const e = easeOutCubic(f);
        _v.copy(shipGroup.position).y += 0.9;
        c.sprite.position.lerpVectors(c.from, _v, e);
        c.sprite.position.y += Math.sin(f * Math.PI) * 0.9;
        const s = 0.75 * (1 - f * 0.8);
        c.sprite.scale.set(s * Math.abs(Math.cos(c.t * 22)) + 0.05, s, 1);
        if (f >= 1) {
          c.mode = 0;
          c.sprite.visible = false;
          emit(_v, 6, 0xfff2a0, 0xffb020, 2.2, 0.25, 0.22, 0.2, 0);
        }
      } else {
        c.vel.y -= 14 * dt;
        c.sprite.position.addScaledVector(c.vel, dt);
        let floorY = c.from.y;
        if (c.rt !== undefined && c.rlat !== undefined) {
          // local floor under the coin (hill / bank), from its offset in road coords
          spineFrame(c.rt);
          const dx = c.sprite.position.x - c.from.x;
          const dz = c.sprite.position.z - c.from.z;
          const tl = Math.hypot(_tan.x, _tan.z) || 1;
          const r2 = _right.x * _right.x + _right.z * _right.z || 1;
          floorY = surfAt(c.rt + (dx * _tan.x + dz * _tan.z) / tl / L, c.rlat + (dx * _right.x + dz * _right.z) / r2).y + 0.25;
        }
        if (c.sprite.position.y < floorY && c.vel.y < 0) {
          c.sprite.position.y = floorY;
          c.vel.y *= -0.45;
          c.vel.x *= 0.7;
          c.vel.z *= 0.7;
        }
        const f = c.t / 1.1;
        const s = 0.6 * (f > 0.75 ? Math.max(0, 1 - (f - 0.75) / 0.25) : 1);
        c.sprite.scale.set(s * Math.abs(Math.cos(c.t * 14)) + 0.04, s, 1);
        if (f >= 1) {
          c.mode = 0;
          c.sprite.visible = false;
        }
      }
    }
  };
  // ---------- box shards ----------
  // A crate breaks into gold bars and slivers of red glass.
  const barGeo = track(new THREE.BoxGeometry(0.1, 0.1, 0.46)), sliverGeo = track(new THREE.TetrahedronGeometry(0.2, 0)).scale(1, 0.35, 1.4);
  const shardMats = [0xffc23a, 0xff3a12, 0xff7a20].map((c, i) => track(new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i ? 0.8 : 0.35, roughness: 0.3, metalness: i ? 0 : 0.5 })));
  const shards: Shard[] = [];
  for (let i = 0; i < 18; i++) {
    const mesh = new THREE.Mesh(i % 3 ? sliverGeo : barGeo, shardMats[i % shardMats.length]);
    mesh.visible = false;
    root.add(mesh);
    shards.push({
      mesh,
      vel: new THREE.Vector3(),
      spin: new THREE.Vector3(),
      t: 0,
      life: 0.6,
      alive: false,
    });
  }
  const fwd = new THREE.Vector3();
  const shatter = (at: THREE.Vector3) => {
    spineFrame(playerT());
    fwd.copy(_tan);
    for (const s of shards) {
      s.alive = true;
      s.t = 0;
      s.life = 0.45 + Math.random() * 0.35;
      s.mesh.position.copy(at);
      s.mesh.visible = true;
      // Radial pop biased up + along the ship's travel so shards never swarm the chase cam.
      s.vel.set(
        (Math.random() - 0.5) * 6,
        2.5 + Math.random() * 4,
        (Math.random() - 0.5) * 6,
      );
      // They fly on with the ship that broke the crate, so the driver sees them.
      s.vel.addScaledVector(fwd, Math.max(3, opts.getPlayer().speed * 0.86) + Math.random() * 3);
      s.spin.set(Math.random() * 14, Math.random() * 14, Math.random() * 14);
      s.mesh.scale.setScalar(0.6 + Math.random() * 0.7);
    }
  };
  const updateShards = (dt: number) => {
    for (const s of shards) {
      if (!s.alive) continue;
      s.t += dt;
      s.vel.y -= 12 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.x += s.spin.x * dt;
      s.mesh.rotation.y += s.spin.y * dt;
      s.mesh.rotation.z += s.spin.z * dt;
      const f = s.t / s.life;
      s.mesh.scale.multiplyScalar(f > 0.6 ? Math.exp(-7 * dt) : 1);
      if (f >= 1) {
        s.alive = false;
        s.mesh.visible = false;
      }
    }
  };
  // ---------- shockwave rings ----------
  const ringGeo = track(new THREE.RingGeometry(0.3, 1, 48, 1));
  ringGeo.rotateX(-Math.PI / 2);
  // Sharp at the front, fading inwards, with rays thrown back towards the middle.
  const ringTex = (() => {
    const N = 256, c = document.createElement("canvas"); c.width = c.height = N;
    const g = c.getContext("2d")!, im = g.createImageData(N, N), h = N / 2;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = (x + 0.5 - h) / h, dy = (y + 0.5 - h) / h, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
      const ray = 0.5 + 0.5 * Math.sin(a * 17 + Math.sin(a * 5) * 2.4), front = r > 1 ? 0 : Math.max(0, 1 - Math.abs(r - 0.93) / 0.055);
      const back = r < 0.93 ? Math.max(0, (r - 0.42 - ray * 0.2) / 0.51) ** 2.2 * 0.75 : 0;
      im.data.set([255, 255, 255, Math.min(1, front + back) * 255], (y * N + x) * 4);
    }
    g.putImageData(im, 0, 0);
    return track(new THREE.CanvasTexture(c));
  })();
  const rings: Ring[] = [];
  for (let i = 0; i < 5; i++) {
    const mat = track(
      new THREE.MeshBasicMaterial({
        color: 0x4de8ff,
        map: ringTex,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.visible = false;
    mesh.renderOrder = 9;
    root.add(mesh);
    rings.push({
      mesh,
      mat,
      t: 0,
      life: 0.5,
      r0: 0.5,
      r1: 4,
      alive: false,
      follow: null,
    });
  }
  const ring = (
    at: THREE.Vector3,
    color: number,
    r0: number,
    r1: number,
    life: number,
    follow: THREE.Object3D | null = null,
  ) => {
    const r = rings.find((x) => !x.alive) ?? rings[0]!;
    r.alive = true;
    r.t = 0;
    r.life = life;
    r.r0 = r0;
    r.r1 = r1;
    r.follow = follow;
    r.mat.color.setHex(color);
    groundToRoad(r.mesh, at); // r3 Task A: ring sits on the banked/sloped road (height + tilt from surfaceAt)
    r.mesh.userData.dy = follow ? r.mesh.position.y - follow.position.y : 0;
    r.mesh.visible = true;
  };
  const updateRings = (dt: number) => {
    for (const r of rings) {
      if (!r.alive) continue;
      r.t += dt;
      const f = Math.min(1, r.t / r.life);
      if (r.follow) {
        if (r.mesh.userData.rt != null) groundToRoad(r.mesh, r.follow.position); // r3 Task A: stays on the road over crests/banks
        else {
          r.mesh.position.x = r.follow.position.x;
          r.mesh.position.z = r.follow.position.z;
          r.mesh.position.y = r.follow.position.y + ((r.mesh.userData.dy as number) || 0);
        }
      }
      const s = r.r0 + (r.r1 - r.r0) * easeOutCubic(f);
      r.mesh.scale.set(s, 1, s);
      r.mat.opacity = (1 - f) * (1 - f) * 0.8;
      if (f >= 1) {
        r.alive = false;
        r.mesh.visible = false;
      }
    }
  };
  // ---------- glow halo (star / shield fallback / magnet) ----------
  const haloTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    if (g) {
      const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grd.addColorStop(0, "rgba(255,255,255,1)");
      grd.addColorStop(0.4, "rgba(255,255,255,0.45)");
      grd.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grd;
      g.fillRect(0, 0, 64, 64);
    }
    return track(new THREE.CanvasTexture(c));
  })();
  const haloMat = track(
    new THREE.SpriteMaterial({
      map: haloTex,
      color: 0xffe27a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const halo = new THREE.Sprite(haloMat);
  halo.renderOrder = 8;
  halo.visible = false;
  root.add(halo);
  /** Temporary: faint shield glow until Exhaust FX draws the real bubble (subscribe via onShield). */
  const DRAW_FALLBACK_SHIELD = false; // Exhaust FX bubble passed (Grok r1)

  /** mergeGeometries needs matching index presence: normalise everything to non-indexed. */
  const mergeParts = (parts: THREE.BufferGeometry[]) => {
    const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g));
    const merged = mergeGeometries(flat, false);
    for (const g of parts) g.dispose();
    for (const g of flat) if (g !== merged) g.dispose();
    if (!merged) throw new Error("Item Juice: mergeGeometries failed");
    merged.computeVertexNormals();
    return merged;
  };

  // ---------- mesh sparks (InstancedMesh streaks; replaces the Mode-7 hit sheet) ----------
  const SPN = K.SPARKS;
  const sparkGeo = track(new THREE.BoxGeometry(0.035, 0.035, 1));
  sparkGeo.translate(0, 0, -0.5); // tail trails behind the head
  const sparkMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xf0a030,
      transparent: true,
      opacity: 0.92,
      blending: THREE.NormalBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, SPN);
  sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  sparkMesh.frustumCulled = false;
  sparkMesh.renderOrder = 11;
  root.add(sparkMesh);
  const sparks: Spark[] = [];
  const _m4 = new THREE.Matrix4();
  const _sc = new THREE.Vector3();
  const _col = new THREE.Color();
  const _zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < SPN; i++) {
    sparks.push({
      alive: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      life: 0,
      max: 1,
      len: 0.3,
    });
    sparkMesh.setMatrixAt(i, _zero);
    sparkMesh.setColorAt(i, _col.setHex(0xf0a030));
  }
  let sparkCursor = 0;
  const sparkBurst = (
    at: THREE.Vector3,
    count: number,
    colA: number,
    colB: number,
    speed: number,
  ) => {
    _cA.setHex(colA === 0xffffff ? 0xf0a030 : colA);
    _cB.setHex(colB === 0xffffff ? 0xe25822 : colB);
    const sz = shipLen / 2;
    for (let k = 0; k < count; k++) {
      const i = sparkCursor;
      sparkCursor = (sparkCursor + 1) % SPN;
      const s = sparks[i]!;
      s.alive = true;
      s.pos.copy(at);
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const sp = speed * sz * (0.5 + Math.random() * 0.8);
      s.vel.set(
        Math.sin(ph) * Math.cos(th) * sp,
        Math.abs(Math.cos(ph)) * sp * 0.8 + sp * 0.25,
        Math.sin(ph) * Math.sin(th) * sp,
      );
      s.max = 0.28 + Math.random() * 0.3;
      s.life = s.max;
      s.len = (0.18 + Math.random() * 0.22) * sz;
      _col.copy(_cA).lerp(_cB, Math.random());
      sparkMesh.setColorAt(i, _col);
    }
    if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
  };
  const updateSparks = (dt: number) => {
    let any = false;
    for (let i = 0; i < SPN; i++) {
      const s = sparks[i]!;
      if (!s.alive) continue;
      any = true;
      s.life -= dt;
      if (s.life <= 0) {
        s.alive = false;
        sparkMesh.setMatrixAt(i, _zero);
        continue;
      }
      s.vel.y -= 9 * dt;
      s.vel.multiplyScalar(Math.exp(-2.5 * dt));
      s.pos.addScaledVector(s.vel, dt);
      const f = s.life / s.max;
      const vl = s.vel.length();
      if (vl > 1e-4) _q.setFromUnitVectors(_zAxis, _v3.copy(s.vel).divideScalar(vl));
      _sc.set(0.6 + f, 0.6 + f, s.len * (0.4 + Math.min(1.6, vl * 0.08)) * f);
      _m4.compose(s.pos, _q, _sc);
      sparkMesh.setMatrixAt(i, _m4);
    }
    if (any) sparkMesh.instanceMatrix.needsUpdate = true;
    sparkMesh.visible = any; // 0 draw calls while idle
  };
  /** Mesh + particle hit reaction (no Mode-7 sheet). Never white — gold and orange. */
  const hitFx = (at: THREE.Vector3, colA: number, colB: number, big = 1) => {
    const a = colA === 0xffffff ? 0xf0a030 : colA;
    const b = colB === 0xffffff ? 0xe25822 : colB;
    sparkBurst(at, Math.round(16 * big), a, b, 9);
    emit(at, Math.round(10 * big), a, b, 4.5, 0.4, 0.28);
  };

  // ---------- 3D shockwave rings (Big Bark / EMP) ----------
  const shockGeo = track(new THREE.TorusGeometry(1, 0.045, 8, 56));
  shockGeo.rotateX(Math.PI / 2);
  const shocks: Shock[] = [];
  for (let i = 0; i < 6; i++) {
    const mat = track(
      new THREE.MeshBasicMaterial({
        color: 0xf4d48a,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    const mesh = new THREE.Mesh(shockGeo, mat);
    mesh.visible = false;
    mesh.renderOrder = 9;
    root.add(mesh);
    shocks.push({ mesh, mat, alive: false, t: 0, life: 0.5, r0: 0.5, r1: 3, follow: null });
  }
  const shockwave = (
    at: THREE.Vector3,
    color: number,
    r0: number,
    r1: number,
    life: number,
    follow: THREE.Object3D | null = null,
    tilt = 0,
  ) => {
    let s = shocks[0]!;
    for (const x of shocks)
      if (!x.alive) {
        s = x;
        break;
      }
    s.alive = true;
    s.t = 0;
    s.life = life;
    s.r0 = r0 * shipLen;
    s.r1 = r1 * shipLen;
    s.follow = follow;
    s.mat.color.setHex(color);
    if (tilt) {
      s.mesh.position.copy(at);
      s.mesh.rotation.set(tilt, 0, 0);
      s.mesh.userData.rt = undefined;
    } else groundToRoad(s.mesh, at); // r3 Task A
    s.mesh.userData.dy = follow ? s.mesh.position.y - follow.position.y : 0;
    s.mesh.visible = true;
  };
  const updateShocks = (dt: number) => {
    for (const s of shocks) {
      if (!s.alive) continue;
      s.t += dt;
      const f = Math.min(1, s.t / s.life);
      if (s.follow) {
        if (s.mesh.userData.rt != null) groundToRoad(s.mesh, s.follow.position); // r3 Task A: stays on the road over crests/banks
        else {
          s.mesh.position.x = s.follow.position.x;
          s.mesh.position.z = s.follow.position.z;
          s.mesh.position.y = s.follow.position.y + ((s.mesh.userData.dy as number) || 0);
        }
      }
      const r = s.r0 + (s.r1 - s.r0) * easeOutCubic(f);
      // tube thickens as it expands so it stays readable at chase distance
      s.mesh.scale.set(r, Math.max(1, r * 0.6), r);
      s.mat.opacity = (1 - f) * 0.95;
      if (f >= 1) {
        s.alive = false;
        s.mesh.visible = false;
      }
    }
  };

  // ---------- Rocket Laser: emissive bolt + additive glow shell + short trail ----------
  // Built along +Z (lookAt points +Z down the travel direction), unit = 1 ship length.
  const laserBoltGeo = track(new THREE.CapsuleGeometry(0.06, 0.66, 4, 12));
  laserBoltGeo.rotateX(Math.PI / 2);
  const laserGlowGeo = track(new THREE.CapsuleGeometry(0.13, 0.78, 4, 12));
  laserGlowGeo.rotateX(Math.PI / 2);
  const laserTrailGeo = track(new THREE.CylinderGeometry(0.055, 0.0, 1.0, 10, 1, true));
  laserTrailGeo.rotateX(Math.PI / 2); // radiusTop (+Y) → +Z = attached to the bolt tail, tip trails −Z
  laserTrailGeo.translate(0, 0, -0.38 - 0.5);
  const laserBoltMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff2a20,
      emissive: 0xff1a10,
      emissiveIntensity: 2.4,
      roughness: 0.35,
      metalness: 0,
      transparent: true,
      opacity: 0.92,
    }),
  );
  const laserGlowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xff3020,
      transparent: true,
      opacity: 0.33,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const laserTrailMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xff4a30,
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );
  const makeLaser = () => {
    const g = new THREE.Group();
    g.name = "itemLaser";
    const glow = new THREE.Mesh(laserGlowGeo, laserGlowMat);
    glow.renderOrder = 10;
    const trail = new THREE.Mesh(laserTrailGeo, laserTrailMat);
    trail.name = "trail";
    trail.renderOrder = 10;
    const bolt = new THREE.Group();
    bolt.add(new THREE.Mesh(laserBoltGeo, laserBoltMat), glow, trail);
    // The real thing: a small paw rocket, or the hound that chases the leader. Both fly nose first.
    const pawRocket = new THREE.Group(), hound = new THREE.Group();
    pawRocket.rotation.y = hound.rotation.y = Math.PI;
    fx3.model("rocket", pawRocket, 0.62);
    fx3.model("hound", hound, 0.95);
    g.userData.pawRocket = pawRocket;
    g.userData.hound = hound;
    g.userData.bolt = bolt;
    g.add(bolt, pawRocket, hound);
    return g;
  };

  // ---------- Bone Toss: merged dog-bone (shaft + two knobs per end), ivory ----------
  const boneGeo = (() => {
    const parts: THREE.BufferGeometry[] = [];
    const shaft = new THREE.CylinderGeometry(0.055, 0.055, 0.5, 14, 1);
    shaft.rotateZ(Math.PI / 2); // along X
    parts.push(shaft);
    for (const sx of [-0.27, 0.27])
      for (const sz of [-0.062, 0.062]) {
        const k = new THREE.SphereGeometry(0.088, 14, 10);
        k.translate(sx, 0, sz);
        parts.push(k);
      }
    // flared collars where shaft meets knobs (reads as a cartoon bone, not a dumbbell)
    for (const sx of [-0.2, 0.2]) {
      const c = new THREE.CylinderGeometry(0.075, 0.055, 0.08, 14, 1);
      c.rotateZ(sx < 0 ? -Math.PI / 2 : Math.PI / 2);
      c.translate(sx, 0, 0);
      parts.push(c);
    }
    return track(mergeParts(parts));
  })();
  const boneMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf4ead0,
      roughness: 0.42,
      metalness: 0,
      emissive: 0x4a3c22,
      emissiveIntensity: 0.55,
    }),
  );
  const makeBone = () => {
    const g = new THREE.Group();
    g.name = "itemBone";
    g.add(new THREE.Mesh(boneGeo, boneMat));
    fx3.model("bone", g, 0.72);
    return g;
  };

  // ---------- Moon Mine: merged spiked sphere + blinking light ----------
  const mineGeo = (() => {
    const parts: THREE.BufferGeometry[] = [new THREE.IcosahedronGeometry(0.2, 2)];
    const ico = new THREE.IcosahedronGeometry(1, 0);
    const pa = ico.getAttribute("position") as THREE.BufferAttribute;
    const seen: THREE.Vector3[] = [];
    for (let i = 0; i < pa.count; i++) {
      const d = new THREE.Vector3().fromBufferAttribute(pa, i).normalize();
      if (seen.some((s) => s.distanceToSquared(d) < 1e-4)) continue;
      seen.push(d);
      const cone = new THREE.ConeGeometry(0.045, 0.16, 8, 1);
      cone.translate(0, 0.2 + 0.07, 0);
      cone.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d));
      parts.push(cone);
    }
    // equator band
    const band = new THREE.TorusGeometry(0.205, 0.022, 6, 32);
    band.rotateX(Math.PI / 2);
    parts.push(band);
    ico.dispose();
    return track(mergeParts(parts));
  })();
  const mineMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x6a6e80,
      metalness: 0.7,
      roughness: 0.32,
      emissive: 0x2a0a0c,
      emissiveIntensity: 0.6,
    }),
  );
  const mineGlowGeo = track(new THREE.SphereGeometry(0.075, 12, 8));
  const mineGlowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xff2020,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const makeMine = () => {
    const g = new THREE.Group();
    g.name = "itemMine";
    const bomb = new THREE.Group();
    bomb.add(new THREE.Mesh(mineGeo, mineMat));
    fx3.model("mine", bomb, 0.95);
    g.add(bomb);
    const light = new THREE.Group();
    light.position.set(0.13, 0.46, 0.02);
    light.add(new THREE.Mesh(mineGlowGeo, mineGlowMat)); // 2 draws per live mine (body + blinking light)
    g.add(light);
    return { g, light };
  };

  // ---------- Mars Slick: flat glossy oil decal ----------
  const slickGeo = (() => {
    const seg = 56;
    const g = new THREE.CircleGeometry(0.75, seg);
    const pa = g.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 1; i < pa.count; i++) {
      const x = pa.getX(i);
      const y = pa.getY(i);
      const a = Math.atan2(y, x);
      const r = 1 + 0.16 * Math.sin(a * 3 + 0.7) + 0.09 * Math.sin(a * 7 + 2.1) + 0.05 * Math.sin(a * 13);
      pa.setXY(i, x * r, y * r * 0.82);
    }
    g.rotateX(-Math.PI / 2);
    g.computeVertexNormals();
    return track(g);
  })();
  // oil-film sheen: thin iridescent arcs + one specular glint, merged with vertex colours (1 draw)
  const slickSheenGeo = (() => {
    const parts: THREE.BufferGeometry[] = [];
    const paint = (g: THREE.BufferGeometry, hex: number) => {
      const c = new THREE.Color(hex);
      const n = g.getAttribute("position").count;
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
      g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
      return g;
    };
    parts.push(paint(new THREE.RingGeometry(0.3, 0.335, 48, 1, 0.3, 3.6), 0x7a4cff));
    parts.push(paint(new THREE.RingGeometry(0.4, 0.425, 48, 1, 2.4, 2.8), 0x2ad0c0));
    parts.push(paint(new THREE.RingGeometry(0.19, 0.215, 40, 1, 4.1, 2.2), 0xff7a3a));
    const glint = new THREE.CircleGeometry(0.11, 20);
    glint.scale(1.9, 0.55, 1);
    glint.translate(-0.18, 0.16, 0);
    parts.push(paint(glint, 0xffffff));
    const g = mergeParts(parts);
    g.rotateX(-Math.PI / 2);
    return track(g);
  })();
  const slickMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x120806,
      metalness: 0.3,
      roughness: 0.06,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      emissive: 0x2a0a04,
      emissiveIntensity: 0.4,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const slickSheenMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      toneMapped: false,
    }),
  );
  const makeSlick = () => {
    const g = new THREE.Group();
    g.name = "itemSlick";
    const base = new THREE.Mesh(slickGeo, slickMat);
    base.renderOrder = 2;
    const sheen = new THREE.Mesh(slickSheenGeo, slickSheenMat);
    sheen.position.set(0.05, 0.004, -0.03);
    sheen.scale.set(1, 1, 0.82);
    sheen.renderOrder = 3;
    g.add(base, sheen);
    return g;
  };

  // ---------- rival shield bubbles (AI Shiba Shield) ----------
  const bubbleGeo = track(new THREE.SphereGeometry(0.62, 24, 16));
  const bubbleMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x7ef0ff,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const rivalBubbles: THREE.Mesh[] = [];
  for (let i = 0; i < MAX_RACERS - 1; i++) {
    const b = new THREE.Mesh(bubbleGeo, bubbleMat);
    b.visible = false;
    b.renderOrder = 9;
    root.add(b);
    rivalBubbles.push(b);
  }

  // ---------- pools ----------
  const projectiles: Projectile[] = [];
  const mkProj = (kind: Projectile["kind"], obj: THREE.Object3D) => {
    obj.visible = false;
    root.add(obj);
    projectiles.push({
      kind,
      obj,
      alive: false,
      owner: -1,
      target: -2,
      t: 0,
      lat: 0,
      speed: 0,
      life: 0,
      age: 0,
      homing: false,
      free: 0,
      dir: new THREE.Vector3(0, 0, 1),
      hint: -1,
      pt: 0,
      plat: 0,
      pos: new THREE.Vector3(),
      prev: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      lock: false,
      hound: false,
    });
  };
  for (let i = 0; i < 10; i++) mkProj("laser", makeLaser());
  for (let i = 0; i < 10; i++) mkProj("bone", makeBone());
  const orbitBones: THREE.Object3D[] = [];
  for (let i = 0; i < 3; i++) {
    const b = makeBone();
    b.visible = false;
    root.add(b);
    orbitBones.push(b);
  }
  const hazards: Hazard[] = [];
  for (let i = 0; i < 12; i++) {
    const kind: Hazard["kind"] = i % 2 === 0 ? "mine" : "slick";
    let obj: THREE.Object3D;
    let light: THREE.Object3D | null = null;
    if (kind === "mine") {
      const m = makeMine();
      obj = m.g;
      light = m.light;
    } else obj = makeSlick();
    obj.visible = false;
    root.add(obj);
    hazards.push({ kind, obj, light, alive: false, pos: new THREE.Vector3(), age: 0, owner: -1, phase: 0, t: 0, lat: 0, normal: new THREE.Vector3(0, 1, 0), yaw: 0 });
  }
  /** Ship-relative sizing: every item mesh is authored at 1 unit = 1 ship length. */
  applyScale = () => {
    for (const p of projectiles) p.obj.scale.setScalar(shipLen);
    for (const b of orbitBones) b.scale.setScalar(shipLen);
    for (const h of hazards) h.obj.userData.baseScale = shipLen;
    for (const b of rivalBubbles) b.scale.setScalar(shipLen);
  };
  applyScale();
  const dropHazard = (kind: Hazard["kind"], at: THREE.Vector3, owner: RacerIdx) => {
    let h: Hazard | null = null;
    let oldest: Hazard | null = null;
    for (const x of hazards) {
      if (x.kind !== kind) continue;
      if (!x.alive) {
        h = x;
        break;
      }
      if (!oldest || x.age > oldest.age) oldest = x;
    }
    h = h ?? oldest;
    if (!h) return;
    h.alive = true;
    h.age = 0;
    h.owner = owner;
    h.phase = Math.random() * 6;
    // r3 Task A: snap onto the (banked, sloped) road surface and lie flat on it
    const rc = projectRoad(_dropAt.copy(at), -1);
    h.t = rc.t;
    h.lat = rc.lat;
    roadPoint(h.t, h.lat, h.pos);
    h.normal.copy(surfAt(h.t, h.lat).normal);
    h.yaw = Math.random() * Math.PI * 2;
    placeHazard(h);
    h.obj.scale.setScalar(0.01);
    h.obj.visible = true;
  };
  /** Hover of a hazard mesh origin along the surface normal (mine body centre / slick decal lift). */
  const hazardLift = (h: Hazard) => (h.kind === "mine" ? 0.3 * shipLen + Math.sin(time * 3 + h.phase) * 0.04 * shipLen : 0.03);
  const _dropAt = new THREE.Vector3();
  const placeHazard = (h: Hazard) => {
    _qN.setFromUnitVectors(_Y, h.normal);
    _qY.setFromAxisAngle(_Y, h.yaw);
    h.obj.quaternion.copy(_qN).multiply(_qY);
    h.obj.position.copy(h.pos).addScaledVector(h.normal, hazardLift(h));
  };

  // ---------- DOM: screen flash, callout toast, TEMP item slot ----------
  const flash = document.createElement("div");
  Object.assign(flash.style, {
    position: "absolute",
    inset: "0",
    zIndex: "3",
    pointerEvents: "none",
    opacity: "0",
    mixBlendMode: "screen",
  } as CSSStyleDeclaration);
  container.appendChild(flash);
  let flashT = 0;
  let flashDur = 0.3;
  const screenFlash = (css: string, dur: number) => {
    flash.style.background = css;
    flashT = dur;
    flashDur = dur;
  };

  const toast = document.createElement("div");
  toast.dataset.itemJuice = "toast";
  Object.assign(toast.style, {
    position: "absolute",
    left: "50%",
    top: "24%",
    transform: "translateX(-50%) rotate(-2deg)",
    zIndex: "6",
    pointerEvents: "none",
    fontFamily: "L3cLG, L3cRU, system-ui, sans-serif",
    fontSize: "clamp(1.1rem, 3.4vmin, 2rem)",
    color: "#ffd23a",
    webkitTextStroke: "0.32em #1a1020",
    paintOrder: "stroke fill",
    opacity: "0",
    whiteSpace: "nowrap",
  } as CSSStyleDeclaration);
  container.appendChild(toast);
  let toastT = 0;
  const say = (text: string, color: string, dur = 0.8) => {
    toast.textContent = text.replace(/ · /g, " ").replace(/⚠ /g, "").replace(/[A-Z]{3,}/g, (w) => w[0] + w.slice(1).toLowerCase());
    toast.style.color = color;
    toastT = Math.max(0.9, dur);
  };

  // TEMP item slot (Arcade HUD owns final chrome; replace by reading getItemSlot/onItemSlot).
  const slotEl = document.createElement("div");
  slotEl.dataset.itemJuice = "temp-item-slot";
  Object.assign(slotEl.style, {
    position: "absolute",
    // TEMP placement: under the theme plate (top-centre belongs to the POS/LAP plate).
    left: "max(4.5vw, max(1.15rem, env(safe-area-inset-left)))",
    top: "calc(max(4.5vh, max(1.15rem, env(safe-area-inset-top))) + 5.6rem)",
    zIndex: "3",
    width: "4.6rem",
    height: "4.6rem",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background:
      "linear-gradient(165deg, #1a1c26 0%, #0c0d14 55%, #090a10 100%)",
    border: "3px solid #d08a32",
    borderRadius: "10px",
    boxShadow:
      "0 0 0 1px rgba(0,0,0,0.85), 0 6px 18px rgba(0,0,0,0.55), inset 0 0 14px rgba(77,232,255,0.18)",
    pointerEvents: "auto",
    cursor: "pointer",
    userSelect: "none",
    touchAction: "none",
  } as CSSStyleDeclaration);
  // r3 I2: sprite, never emoji text.
  const slotIcon = document.createElement("img");
  slotIcon.alt = "";
  slotIcon.draggable = false;
  slotIcon.dataset.itemJuice = "slot-icon";
  Object.assign(slotIcon.style, {
    width: "3.3rem",
    height: "3.3rem",
    objectFit: "contain",
    display: "none",
    pointerEvents: "none",
    filter: "drop-shadow(0 2px 0 #000)",
    transition: "transform 0.06s ease-out",
  } as CSSStyleDeclaration);
  const slotLabel = document.createElement("div");
  Object.assign(slotLabel.style, {
    position: "absolute",
    top: "100%",
    left: "50%",
    transform: "translateX(-50%)",
    marginTop: "0.3rem",
    fontFamily: '"Segoe UI", "Trebuchet MS", system-ui, sans-serif',
    fontSize: "0.6rem",
    fontWeight: "800",
    letterSpacing: "0.14em",
    textTransform: "uppercase",
    color: "#f4d48a",
    textShadow: "0 1px 0 #000, 0 0 6px rgba(0,0,0,0.8)",
    whiteSpace: "nowrap",
  } as CSSStyleDeclaration);
  const slotPips = document.createElement("div");
  Object.assign(slotPips.style, {
    position: "absolute",
    right: "0.25rem",
    bottom: "0.15rem",
    fontSize: "0.7rem",
    fontWeight: "900",
    color: "#fff6e4",
    textShadow: "0 1px 0 #000",
  } as CSSStyleDeclaration);
  slotEl.append(slotIcon, slotLabel, slotPips);
  container.appendChild(slotEl);

  // ---------- item state ----------
  let item: ItemId | null = null;
  let charges = 0;
  let rolling = false;
  let rollT = 0;
  let rollDur = 1.4;
  let rollFace: ItemId = "boost";
  let rollStep = 0;
  let rollResult: ItemId = "boost";
  let placeOverride: number | null = null;
  // Item boosts queue through the existing startBoost hook (it refuses while a boost /
  // cooldown is running), retried each frame for up to BOOST_QUEUE_SEC.
  let pendingBoostSec = 0;
  let pendingBoostBadge = "";
  let pendingBoostLeft = 0;
  const BOOST_QUEUE_SEC = 2.5;
  const queueBoost = (sec: number, badge: string) => {
    if (opts.requestBoost?.(sec, badge)) return;
    pendingBoostSec = sec;
    pendingBoostBadge = badge;
    pendingBoostLeft = BOOST_QUEUE_SEC;
  };
  let shieldT = 0;
  let starT = 0;
  const hunterCd = new Map<number, number>();
  let flareCd = 0;
  let magnetT = 0;
  let magnetTarget: RacerIdx = -2;
  let playerBeam: Beam | null = null;
  /** Magnets the rivals are using. */
  const pulls: { by: RacerIdx; on: RacerIdx; t: number; beam: Beam }[] = [];
  let iframes = 0;
  let orbitAngle = 0;
  let playerBarkT = 0;
  let playerBarkObj: THREE.Object3D | null = null;
  let spinObj: THREE.Object3D | null = null;
  let spinHow: RivalFx["how"] = "hop";
  let spinPitch = 0;
  let spinBaseYaw = 0;
  let aiTimer = 1.5 + Math.random() * 2;
  let time = 0;
  let visTimer = 0;
  const rivalFx: RivalFx[] = [];
  const rivalVis: (THREE.Object3D | null)[] = [];
  const aiShield = new Float32Array(MAX_RACERS);
  const rivalIfr = new Float32Array(MAX_RACERS);
  const stats = {
    coins: 0,
    boxes: 0,
    spins: 0,
    blocked: 0,
    rivalHits: 0,
    aiUses: 0,
    aiVsAi: 0,
    aiOnPlayer: 0,
    aiNoop: 0,
    aiRolls: 0,
    aiFired: 0,
    aiBlind: 0,
    aiSpeed: 0,
    playerSlows: 0,
  };
  // r3 I3: per-rival held item (rolled → fired when it has a target, blind after AI_HOLD_MAX),
  // star immunity, and owner speed estimate.
  const aiHeld: (ItemId | null)[] = [];
  const aiHeldT = new Float32Array(MAX_RACERS);
  const aiHeldPlace = new Int16Array(MAX_RACERS);
  const aiStar = new Float32Array(MAX_RACERS);
  const rPrevT = new Float32Array(MAX_RACERS).fill(-1);
  const rSpd = new Float32Array(MAX_RACERS);
  let aiTryT = 0;
  type AiLog = { i: number; place: number; id: ItemId; rolledAt: number; firedAt: number | null; blind: boolean; rerolledFrom?: ItemId };
  const aiLog: AiLog[] = [];
  const events: ItemEvent[] = [];
  const logEvent = (kind: ItemEvent["kind"], owner: RacerIdx, victim: RacerIdx, result: ItemEvent["result"]) => {
    events.push({ kind, owner, victim, result, at: +time.toFixed(2) });
    opts.onEvent?.(kind, owner, victim, result);
    if (events.length > 80) events.shift();
  };

  const publishSlot = () => {
    const def = item
      ? SPIKE_ITEMS[item]
      : rolling
        ? SPIKE_ITEMS[rollFace]
        : null;
    slotSnap = {
      item,
      rolling,
      rollingFace: rolling ? rollFace : undefined,
      usesLeft: item ? charges : undefined,
      name: def?.name,
      icon: def?.icon,
    };
    if (def) {
      if (slotIcon.getAttribute("src") !== def.icon) slotIcon.src = def.icon;
      slotIcon.dataset.item = def.id;
      slotIcon.style.display = "block";
    } else {
      slotIcon.removeAttribute("src");
      delete slotIcon.dataset.item;
      slotIcon.style.display = "none";
    }
    slotLabel.textContent = rolling ? "· · ·" : item ? `${def!.name} · F` : "";
    slotPips.textContent = item && charges > 1 ? `×${charges}` : "";
    slotEl.style.borderColor = item ? SPIKE_ITEMS[item].color : "#d08a32";
    for (const cb of slotListeners) cb(slotSnap);
  };
  publishSlot();

  const place = () => {
    if (placeOverride != null)
      return {
        position: placeOverride,
        total: Math.max(placeOverride, rivals().length + 1),
      };
    if (opts.getPlace) return opts.getPlace();
    return { position: placeOfRacer(-1), total: nR + 1 };
  };

  const startRoulette = () => {
    if (rolling || item) return; // MK: holding an item = no new roll
    const p = place();
    rollResult = rollItem(Math.min(p.total, p.position + (opts.perks?.luck ?? 0)), p.total);
    rolling = true;
    rollT = 0;
    rollStep = 0;
    rollDur =
      K.ROULETTE_MIN + Math.random() * (K.ROULETTE_MAX - K.ROULETTE_MIN);
    rollFace = ITEM_ORDER[Math.floor(Math.random() * ITEM_ORDER.length)]!;
    publishSlot();
  };
  const updateRoulette = (dt: number) => {
    if (!rolling) return;
    rollT += dt;
    // face interval eases from 0.05s to 0.2s
    const f = rollT / rollDur;
    const interval = 0.05 + 0.15 * f * f;
    rollStep += dt;
    if (rollStep >= interval && f < 1) {
      rollStep = 0;
      let next = ITEM_ORDER[Math.floor(Math.random() * ITEM_ORDER.length)]!;
      if (next === rollFace)
        next = ITEM_ORDER[(ITEM_ORDER.indexOf(next) + 1) % ITEM_ORDER.length]!;
      rollFace = next;
      slotIcon.style.transform = "scale(0.82) translateY(6%)";
      publishSlot();
      requestAnimationFrame(() => (slotIcon.style.transform = "scale(1)"));
    }
    if (f >= 1) {
      rolling = false;
      item = rollResult;
      charges = SPIKE_ITEMS[item].charges;
      slotIcon.style.transform = "scale(1.3)";
      setTimeout(() => (slotIcon.style.transform = "scale(1)"), 120);
      Sfx.sfxItemGet();
      publishSlot();
    }
  };

  const giveItem = (id: ItemId) => {
    rolling = false;
    item = id;
    charges = SPIKE_ITEMS[id].charges;
    publishSlot();
  };

  // ---------- layered rotation offsets ----------
  // Drive Feel writes rivalVisual.rotation.y/z (lean) absolutely every frame before us; other
  // frames (paused field, pre-start) nobody does. layerRot adds our offset on top of whatever
  // the base is this frame: if the value is still exactly what we wrote last frame, nobody
  // rewrote it, so the base is (written − our last offset); otherwise the current value is the base.
  type RotLayer = { wrote: number; off: number; active: boolean };
  const mkLayer = (): RotLayer => ({ wrote: NaN, off: 0, active: false });
  const layerRot = (o: THREE.Object3D, axis: "y" | "z", L0: RotLayer, off: number) => {
    const cur = o.rotation[axis];
    const base = L0.active && cur === L0.wrote ? cur - L0.off : cur;
    const v = base + off;
    o.rotation[axis] = v;
    L0.wrote = v;
    L0.off = off;
    L0.active = off !== 0;
  };

  // ---------- visuals Rocket Ships exposes (rivalVisual / playerVisual), cached ----------
  const refreshVisuals = () => {
    playerVisual = findPlayerVisual();
    const rs = rivals();
    for (let i = 0; i < rs.length; i++) rivalVis[i] = rs[i]!.getObjectByName("rivalVisual") ?? null;
  };
  /** Flip-flop target: rivalVisual child → rival group (sprite billboards ride the group). */
  const flipTargetOf = (i: number): THREE.Object3D | null => rivalVis[i] ?? rivals()[i] ?? null;
  const fxOf = (i: number) => {
    let fx = rivalFx[i];
    if (!fx) {
      fx = { flipT: -1, baseScaleX: 1, target: null, yaw: false, baseRotY: 0, spinLayer: mkLayer(), barkLayer: mkLayer(), barkT: 0, barkBaseRotZ: 0, barkTarget: null, how: "hop", lift: 0, pitch: 0 };
      rivalFx[i] = fx;
    }
    return fx;
  };

  // ---------- how a hit throws a ship ----------
  const howOf = (kind: string): RivalFx["how"] => (kind === "slick" || kind === "emp" ? "slide" : kind === "bone" || kind === "bark" || kind === "star" ? "hop" : "tumble");
  /** Height of the throw and the forward roll, for f from 0 to 1. */
  const throwOf = (how: RivalFx["how"], f: number) => {
    if (how === "slide") return { y: 0, p: 0 };
    if (how === "hop") return { y: Math.sin(Math.min(1, f * 1.3) * Math.PI) * 0.7, p: 0 };
    const bounce = f < 0.72 ? Math.sin((f / 0.72) * Math.PI) * 2.3 : Math.sin(((f - 0.72) / 0.28) * Math.PI) * 0.4;
    return { y: bounce, p: easeOutCubic(Math.min(1, f / 0.8)) * Math.PI * 2 };
  };
  const _at = new THREE.Vector3();
  const _carry = new THREE.Vector3();
  /** How loud something at `pos` is to the player. */
  const near = (pos: THREE.Vector3) => Math.max(0, 1 - pos.distanceTo(shipGroup.position) / 55);
  const speak = (who: RacerIdx, what: "yay" | "ouch", wait = 0) => {
    const id = opts.racerId?.(who);
    if (!id) return;
    const go = () => { if (!disposedFlag) Sfx.sfxVoice(id, what, who < 0 ? 1 : near(racerPos(who)) * 0.85); };
    if (wait) window.setTimeout(go, wait); else go();
  };
  /** A hit racer is still rolling on, so the fire rolls with it. */
  const carryOf = (pos: THREE.Vector3): THREE.Vector3 | undefined => {
    if (pos === shipGroup.position) return _carry.copy(forwardOf(-1, _fwd)).multiplyScalar(34);
    const i = rivals().findIndex((r) => r.position === pos);
    return i < 0 ? undefined : _carry.copy(forwardOf(i, _fwd)).multiplyScalar(Math.min(30, rivalSpeed(i) * 0.75));
  };
  const boom = (kind: string, pos: THREE.Vector3) => {
    const b = BLAST_OF[kind];
    _at.copy(pos).y += 0.6;
    if (kind === "bone" || kind === "orbit-bone" || kind === "star") Sfx.playClip("bonk", near(pos)); else if (kind === "slick") Sfx.playClip("splat", near(pos));
    if (b === "electric") { fx3.puff(_at, null, 1.2, 3.4, 0.25, "electric", 2); return; }
    if (b === "gold") { fx3.puff(_at, null, 1.4, 4, 0.25, "gold", 2); fx3.pop("BONK!", { position: pos } as THREE.Object3D); }
    else if (b === "mud") fx3.blast(_at, 1.2, "mud");
    else if (b) { fx3.blast(_at, kind === "hunter" ? 4 : kind === "laser" ? 2 : 2.6, b, carryOf(pos)); shockwave(_at, b === "blue" ? 0x5ac8ff : 0xffa030, 0.4, kind === "hunter" ? 4.4 : 2.6, 0.45); }
    else if (kind === "bone") { fx3.puff(_at, null, 1, 3, 0.2, "gold", 2); fx3.pop("BONK!", { position: pos } as THREE.Object3D); }
    fx3.bits(_at, b === "mud" ? 5 : 14, 6, kind === "hunter" ? 0x8ad4ff : 0xffd23a, carryOf(pos), 0.2);
    if (b !== "mud") quake(pos, kind === "hunter" || kind === "flare" ? 1 : b === "fire" ? 0.8 : 0.4);
  };

  // ---------- rival reactions ----------
  const hitRival = (i: number, kind: ItemId | "star") => {
    const r = rivals()[i];
    if (!r) return;
    if (opts.isNet?.(i)) {
      // Show the blast now. The spin waits for that racer's own word (netFlags).
      rivalIfr[i] = K.RIVAL_IFRAMES;
      _v.copy(r.position).y += 0.35 * shipLen;
      hitFx(_v, 0xff3a2a, 0xffe0a0, 1);
      netKind[i] = kind;
      boom(kind, r.position);
      stats.rivalHits++;
      return;
    }
    spinRival(i, r, kind);
    rivalIfr[i] = K.RIVAL_IFRAMES;
    _v.copy(r.position).y += 0.35 * shipLen;
    playSheet("spin", _v, 1.4 * shipLen, r, 0.35 * shipLen); // small sheet accent only
    hitFx(_v, 0xff3a2a, 0xffe0a0, 1);
    boom(kind, r.position);
    stats.rivalHits++;
    opts.onRivalHit?.(i, kind);
  };
  const netSpun: boolean[] = [];
  const netKind: (ItemId | "star" | undefined)[] = [];
  const spinRival = (i: number, r: THREE.Object3D, kind: ItemId | "star") => {
    void r;
    const fx = fxOf(i);
    if (fx.flipT < 0) {
      const tgt = flipTargetOf(i)!;
      fx.yaw = !!rivalVis[i]; // 3D mesh: a scale.x flip would only mirror it → real yaw spin
      fx.baseScaleX = Math.abs(tgt.scale.x) || 1; // keep Rocket Ships base width
      fx.baseRotY = tgt.rotation.y;
      fx.target = tgt;
    }
    fx.flipT = 0;
    fx.how = howOf(kind);
  };
  const updateRivalFx = (dt: number) => {
    const rs = rivals();
    for (let i = 0; i < rivalFx.length; i++) {
      const fx = rivalFx[i];
      if (!fx) continue;
      if (fx.flipT >= 0 && fx.target) {
        fx.flipT += dt;
        const f = fx.flipT / K.RIVAL_FLIP_DURATION;
        if (fx.yaw) {
          // same 540° / SPIN_DURATION ease as the player spin-out, restored to base afterwards
          const fy = Math.min(1, fx.flipT / K.SPIN_DURATION);
          layerRot(fx.target, "y", fx.spinLayer, fy >= 1 ? 0 : easeOutCubic(fy) * Math.PI * 2 * K.SPIN_TURNS);
          const th = fy >= 1 ? { y: 0, p: 0 } : throwOf(fx.how, fy);
          fx.target.position.y += th.y - fx.lift; fx.lift = th.y;
          fx.target.rotation.x += th.p - fx.pitch; fx.pitch = th.p;
          if (fy >= 1) fx.flipT = -1;
        } else if (f >= 1) {
          fx.target.scale.x = fx.baseScaleX;
          fx.flipT = -1;
        } else {
          const c = Math.cos(f * Math.PI * 2 * K.RIVAL_FLIPS);
          fx.target.scale.x = fx.baseScaleX * (Math.sign(c) * Math.max(0.08, Math.abs(c)));
        }
      }
      if (fx.barkT > 0) {
        fx.barkT -= dt;
        const w = Math.sin(time * 22) * 0.28 * Math.min(1, fx.barkT / 0.4 + 0.2);
        const vis = fx.barkTarget;
        if (vis && vis !== rs[i]) {
          layerRot(vis, "z", fx.barkLayer, fx.barkT > 0 ? w : 0);
        } else if (rs[i]) {
          // billboard fallback: layered roll on the rival group (never touches any material)
          layerRot(rs[i]!, "z", fx.barkLayer, fx.barkT > 0 ? w : 0);
        }
        if (fx.barkT <= 0) fx.barkTarget = null;
        if (Math.random() < 0.35) {
          _v.copy(rs[i]?.position ?? _v).y += 0.6 * shipLen;
          emit(_v, 1, 0xf4d48a, 0xffffff, 1.4, 0.35, 0.22, 0.6, 0);
        }
      }
    }
  };

  // ---------- player hit / spin-out ----------
  const shieldPopFx = (at: THREE.Vector3, follow: THREE.Object3D | null) => {
    Sfx.playClip("block", near(at));
    playSheet("shield", at, 1.4 * shipLen, follow, 0.4 * shipLen); // small sheet accent
    sparkBurst(at, 22, 0x7ef0ff, 0xffffff, 8);
    emit(at, 14, 0x7ef0ff, 0xffffff, 5, 0.4, 0.3);
    ring(_v2.copy(at), 0x7ef0ff, 0.4 * shipLen, 1.7 * shipLen, 0.35, follow);
  };
  const blockHit = (): boolean => {
    const at = _v.copy(shipGroup.position);
    at.y += 0.4 * shipLen;
    if (starT > 0) {
      sparkBurst(at, 12, 0xffe27a, 0xffffff, 7);
      return true;
    }
    if (shieldT > 0) {
      // Bubble stays up for the whole SHIELD_SEC. Only an asteroid cracks it (crackShield).
      shieldPopFx(at, shipGroup);
      say("Blocked", "#7ef0ff", 0.8);
      return true;
    }
    if (item === "bone" && charges > 0) {
      charges -= 1;
      if (charges <= 0) item = null;
      publishSlot();
      sparkBurst(at, 12, 0xf4ead0, 0xffffff, 6);
      say("Blocked", "#e8d2a0", 0.7);
      return true;
    }
    return false;
  };
  const doSpinout = (reason?: string, kind = ""): boolean => {
    if (spinT >= 0 || iframes > 0) return false;
    if (blockHit()) {
      stats.blocked++;
      iframes = 0.6;
      return false;
    }
    spinT = 0;
    stats.spins++;
    iframes = K.SPIN_IFRAMES;
    // r3 I1: a landed hit costs the player speed + steering (spike3d applies it; no-op if unwired).
    stats.playerSlows++;
    hook("slowPlayer")?.(K.HIT_SPEED_MUL, K.HIT_STEER_LOCK * (opts.perks?.tough ? 0.5 : 1));
    spinObj = playerVisual;
    spinBaseYaw = 0;
    const at = _v.copy(shipGroup.position);
    at.y += 0.4 * shipLen;
    playSheet("spin", at, 1.8 * shipLen, shipGroup, 0.45 * shipLen);
    hitFx(at, 0xff2a2a, 0xffffff, 1.6);
    spinHow = howOf(kind);
    boom(kind, shipGroup.position);
    opts.shake?.(1);
    screenFlash(
      "radial-gradient(circle at 50% 58%, rgba(255,120,40,0.7) 0%, rgba(255,60,50,0.5) 35%, rgba(120,16,8,0) 70%)",
      0.35,
    );
    say(reason ? `${reason}!` : "Spin out!", "#ff5a4a", 0.9);
    const held = opts.liveCoins ? Math.max(0, opts.liveCoins()) : K.SPIN_COINS_DROPPED;
    const dropN = opts.perks?.tough ? 0 : Math.min(K.SPIN_COINS_DROPPED, Math.floor(held));
    for (let k = 0; k < dropN; k++) {
      const c = takeCoin();
      c.mode = 2;
      c.t = 0;
      c.from.copy(shipGroup.position);
      c.rt = tOf(-1);
      c.rlat = latOf(-1);
      c.from.y = surfAt(c.rt, c.rlat).y + 0.25; // r3 Task A: bounce on the road, not at ship height
      c.sprite.position.copy(shipGroup.position).y += 0.8;
      const a = (k / dropN) * Math.PI * 2 + Math.random() * 0.6;
      c.vel.set(Math.cos(a) * 3.2, 6 + Math.random() * 2, Math.sin(a) * 3.2);
      c.sprite.visible = true;
    }
    if (dropN > 0) for (const cb of coinDropListeners) cb(dropN);
    Sfx.sfxSpinout();
    for (const cb of spinListeners) cb("start", K.SPIN_DURATION);
    hook("onPlayerSpin")?.("start", K.SPIN_DURATION); // r3 I1
    return true;
  };
  const playerSpinLayer = mkLayer();
  const playerBarkLayer = mkLayer();
  const endSpinVisual = () => {
    if (spinObj) { layerRot(spinObj, "y", playerSpinLayer, 0); spinObj.rotation.x -= spinPitch; }
    spinPitch = 0;
    spinObj = null;
  };
  const updateSpin = (dt: number) => {
    if (spinT < 0) return;
    spinT += dt * (opts.perks?.tough ? 2 : 1);
    const f = Math.min(1, spinT / K.SPIN_DURATION);
    const yaw = easeOutCubic(f) * Math.PI * 2 * K.SPIN_TURNS;
    // Visual only. playerVisual (Rocket Ships) holds its own base yaw → absolute set +
    // restore. Fallback: spike3d re-derives shipGroup's orientation every frame, so add on top.
    if (spinObj) layerRot(spinObj, "y", playerSpinLayer, spinBaseYaw + yaw);
    else shipGroup.rotateY(yaw);
    const th = f >= 1 ? { y: 0, p: 0 } : throwOf(spinHow, f);
    shipGroup.position.y += Math.max(th.y, Math.sin(f * Math.PI) * K.SPIN_HOP);
    if (spinObj) { spinObj.rotation.x += th.p - spinPitch; spinPitch = th.p; }
    if (f >= 1) {
      spinT = -1;
      endSpinVisual();
      for (const cb of spinListeners) cb("end", K.SPIN_DURATION);
      hook("onPlayerSpin")?.("end", K.SPIN_DURATION); // r3 I1
    }
  };

  const setShield = (sec: number) => {
    const was = shieldT > 0;
    shieldT = sec;
    const now = sec > 0;
    shieldOn = now;
    if (was !== now) for (const cb of shieldListeners) cb(now);
  };

  /** Single hit gate for every item on every racer. Shield (player or AI) blocks here. */
  const hitRacer = (victim: RacerIdx, kind: ItemEvent["kind"], owner: RacerIdx): boolean => {
    if (victim === owner) return false;
    let landed: boolean;
    if (victim < 0) {
      const blockedBefore = stats.blocked;
      landed = doSpinout(REASON[kind] ?? "Hit", kind);
      if (!landed && stats.blocked === blockedBefore) return false; // i-frames: ignore silently
      logEvent(kind, owner, victim, landed ? "hit" : "blocked");
      if (landed) speak(-1, "ouch");
      if (landed && owner >= 0) { stats.aiOnPlayer++; speak(owner, "yay", 420); }
      return landed;
    }
    if (victim >= nR) return false;
    if (aiStar[victim]! > 0) {
      // r3 I3: an AI Doge Star makes that rival immune to item hits (no shield consumed)
      _v.copy(racerPos(victim)).y += 0.35 * shipLen;
      sparkBurst(_v, 12, 0xffe27a, 0xffffff, 7);
      stats.blocked++;
      logEvent(kind, owner, victim, "blocked");
      if (owner < 0) say(`STAR · ${rivalName(victim)}`, "#ffe27a", 0.8);
      return false;
    }
    if (aiShield[victim]! > 0) {
      // Same rule as the player: the bubble lasts its timer. A second hit still bounces.
      if ((rivalIfr[victim] ?? 0) <= 0) {
        rivalIfr[victim] = 0.45;
        _v.copy(racerPos(victim)).y += 0.35 * shipLen;
        shieldPopFx(_v, racerObj(victim));
        stats.blocked++;
        logEvent(kind, owner, victim, "blocked");
        if (owner < 0) say(`BLOCKED · ${rivalName(victim)}`, "#7ef0ff", 0.8);
      }
      return false;
    }
    if (rivalIfr[victim]! > 0) return false; // shield is checked first; i-frames only stop re-hits
    hitRival(victim, kind === "orbit-bone" ? "bone" : kind);
    logEvent(kind, owner, victim, "hit");
    speak(victim, "ouch");
    if (owner < 0) speak(-1, "yay", 420);
    if (owner >= 0) {
      stats.aiVsAi++;
      if (toastT <= 0 && Math.abs(gapR(-1, victim)) < K.AI_TOAST_RANGE)
        say(`${rivalName(owner)} ➜ ${rivalName(victim)}`, "#ffb040", 0.8);
    } else {
      const verb = kind === "bone" || kind === "orbit-bone" ? "Bonk" : REASON[kind] ?? "Hit";
      say(`${verb} · ${rivalName(victim)}`, kind in SPIKE_ITEMS ? SPIKE_ITEMS[kind as ItemId].color : "#ffb040", 0.8);
    }
    return true;
  };
  const isShieldedR = (idx: RacerIdx) => (idx < 0 ? shieldT > 0 || starT > 0 : aiShield[idx]! > 0 || aiStar[idx]! > 0);

  // ---------- r3: hull offsets from Rocket Ships SHIP_BOUNDS (spawn points / visuals only) ----------
  const shipIdOf = (idx: RacerIdx): string | null => {
    if (idx < 0) return (playerVisual?.userData?.shipId as string | undefined) ?? PLAYER_HULL_ID;
    return (rivalVis[idx]?.userData?.shipId as string | undefined) ?? null;
  };
  /** Distance from racer centre to its nose tip (m). Fallback: 0.6 × measured length. */
  const noseDist = (idx: RacerIdx) => {
    const b = hullBoundsOf(shipIdOf(idx));
    return b ? Math.abs(b.noseZ) : 0.6 * shipLen;
  };
  /** Distance from racer centre to its tail (nozzle lips) (m). Fallback: 0.5 × measured length. */
  const tailDist = (idx: RacerIdx) => {
    const b = hullBoundsOf(shipIdOf(idx));
    return b ? Math.abs(b.tailZ) : 0.5 * shipLen;
  };

  // ---------- muzzle (ship transform, nose = −Z on the visual) ----------
  const _fwd = new THREE.Vector3();
  /** Forward unit vector of racer idx: visual's −Z (Rocket Ships contract), sanity-checked against the spine. */
  const forwardOf = (idx: RacerIdx, out: THREE.Vector3) => {
    spineFrame(tOf(idx));
    const vis = idx < 0 ? (playerVisual ?? shipGroup.getObjectByName("hullRoot") ?? null) : (rivalVis[idx] ?? null);
    if (vis) {
      vis.updateWorldMatrix(true, false);
      out.set(0, 0, -1).transformDirection(vis.matrixWorld);
      out.y = 0;
      if (out.lengthSq() > 1e-6 && out.normalize().dot(_tan) > 0.3) return out;
    }
    return out.copy(_tan);
  };

  // ---------- projectiles ----------
  const takeProj = (kind: Projectile["kind"]) => {
    let p: Projectile | null = null;
    let oldest: Projectile | null = null;
    for (const x of projectiles) {
      if (x.kind !== kind) continue;
      if (!x.alive) {
        p = x;
        break;
      }
      if (!oldest || x.age > oldest.age) oldest = x;
    }
    return p ?? oldest!;
  };
  const fireLaser = (owner: RacerIdx, target: RacerIdx, ownerSpeed: number, lock = false, hound = false) => {
    const p = takeProj("laser");
    const t0 = tOf(owner);
    const lat0 = latOf(owner);
    const nose = noseDist(owner) + 0.1; // r3: spawn at the hull's noseZ (SHIP_BOUNDS), not a guess
    p.alive = true;
    p.age = 0;
    p.owner = owner;
    p.target = target;
    p.t = (((t0 + nose / L) % 1) + 1) % 1;
    p.lat = target >= -1 ? latOf(target) : lat0; // aimed down the target's lane
    p.speed = Math.max(0, ownerSpeed) + K.LASER_SPEED;
    p.life = lock ? 16 : K.LASER_LIFE;
    p.lock = lock;
    p.homing = lock;
    p.hound = hound;
    { const u = p.obj.userData; if (u.pawRocket) { u.pawRocket.visible = !hound; u.hound.visible = hound; } }
    p.hint = -1;
    // r3 I4: player laser launches along the drive heading (after D1) and blends onto the spine.
    const hd = owner < 0 ? hook("getPlayerHeading")?.() : undefined;
    let useHeading = false;
    if (hd) {
      _fwd.set(hd.x, 0, hd.z);
      if (_fwd.lengthSq() > 1e-6) {
        _fwd.normalize();
        useHeading = true;
      }
    }
    if (!useHeading) forwardOf(owner, _fwd);
    p.free = lock ? 0 : useHeading ? K.LASER_HEADING_M : 0;
    p.dir.copy(_fwd);
    // first frame: spawn at the muzzle along the ship's nose (−Z), height from the road surface
    p.pos.copy(racerPos(owner)).addScaledVector(_fwd, nose);
    {
      const rc = projectRoad(p.pos, -1);
      p.hint = rc.li;
      if (p.free > 0) {
        p.t = rc.t;
        p.lat = rc.lat;
      }
      p.pt = p.free > 0 ? rc.t : t0;
      p.plat = p.free > 0 ? rc.lat : lat0;
      p.pos.y = surfAt(rc.t, rc.lat).y + 0.55 + 0.2 * shipLen;
    }
    if (p.lock && target >= -1) {
      _v.copy(racerPos(target));
      _v.y += 0.35 * shipLen;
      p.vel.copy(_v).sub(p.pos);
      if (p.vel.lengthSq() < 1e-4) p.vel.copy(_fwd);
      p.vel.setLength(p.speed);
    } else {
      p.vel.copy(_fwd).multiplyScalar(p.speed);
    }
    p.prev.copy(p.pos);
    p.obj.position.copy(p.pos);
    p.obj.lookAt(_v.copy(p.pos).add(_fwd));
    p.obj.visible = true;
    _v.copy(p.pos);
    sparkBurst(_v, 8, 0xff3a2a, 0xffffff, 5);
    if (owner >= 0) Sfx.playClip(hound ? "hound" : "rocket", near(p.pos));
    return p;
  };
  const fireBone = (owner: RacerIdx, target: RacerIdx, ownerSpeed: number, from?: THREE.Vector3, dir?: THREE.Vector3) => {
    const p = takeProj("bone");
    p.alive = true;
    p.age = 0;
    p.owner = owner;
    p.target = target;
    p.homing = target >= -1;
    p.t = tOf(owner);
    p.lat = latOf(owner);
    p.speed = Math.max(0, ownerSpeed) + K.BONE_SPEED_ADD;
    p.life = K.BONE_LIFE;
    p.dir.set(0, 0, 0);
    if (dir && dir.lengthSq() > 1e-6) {
      _fwd.copy(dir);
      _fwd.y = 0;
      if (_fwd.lengthSq() > 1e-6) _fwd.normalize();
      p.dir.copy(_fwd);
    } else forwardOf(owner, _fwd);
    if (from) p.pos.copy(from);
    else p.pos.copy(racerPos(owner)).addScaledVector(_fwd, noseDist(owner) + 0.1);
    {
      const rc = projectRoad(p.pos, -1);
      p.hint = rc.li;
      p.pt = rc.t;
      p.plat = rc.lat;
      if (!from) p.pos.y = surfAt(rc.t, rc.lat).y + 0.55 + 0.2 * shipLen;
    }
    p.prev.copy(p.pos);
    p.vel.copy(_fwd).multiplyScalar(p.speed);
    p.obj.position.copy(p.pos);
    p.obj.visible = true;
    if (owner >= 0) Sfx.playClip("throw", near(p.pos));
    return p;
  };

  const killProj = (p: Projectile) => {
    p.alive = false;
    p.obj.visible = false;
  };
  /** Flame and smoke behind a flying rocket. */
  const smokeOut = (p: Projectile, dir: THREE.Vector3) => {
    if ((p.obj.userData.puffAt ?? 0) > time) return;
    p.obj.userData.puffAt = time + 0.028;
    _at.copy(dir).normalize().multiplyScalar(p.hound ? -1.5 : -1).add(p.pos);
    fx3.trail(_at, p.hound ? 0.62 : 0.42, p.hound ? "blue" : "fire");
    p.obj.rotateZ(time * (p.hound ? 0 : 9));
  };
  const updateProjectiles = (dt: number) => {
    // r3 fairness: one shared radius for every racer (no ship width in any hit test)
    const hitLat = ITEM_HIT_RADIUS;
    const boneR = ITEM_HIT_RADIUS;
    for (const p of projectiles) {
      if (!p.alive) continue;
      p.age += dt;
      p.life -= dt;
      p.prev.copy(p.pos);
      if (p.lock) {
        const tgt = p.target;
        if (tgt < -1 || opts.racerGone?.(tgt)) {
          killProj(p);
          continue;
        }
        _v.copy(racerPos(tgt));
        _v.y += 0.35 * shipLen;
        _v3.copy(_v).sub(p.pos);
        const d = _v3.length();
        if (d > 1e-3) {
          _v3.multiplyScalar(p.speed / d);
          p.vel.lerp(_v3, Math.min(1, 14 * dt)).setLength(p.speed);
        }
        p.pos.addScaledVector(p.vel, dt);
        const rc = projectRoad(p.pos, p.hint);
        p.hint = rc.li;
        p.t = rc.t;
        p.lat = rc.lat;
        p.pos.y = surfAt(p.t, p.lat).y + 0.55 + 0.2 * shipLen;
        p.obj.position.copy(p.pos);
        p.obj.lookAt(_v2.copy(p.pos).add(p.vel.lengthSq() > 1 ? p.vel : _v3));
        smokeOut(p, p.vel);
        // Swept test: a fast frame must not step over the hull. _v is still the aim point.
        _v2.copy(p.pos).sub(p.prev);
        const seg2 = _v2.lengthSq();
        let near = _v.distanceTo(p.pos);
        if (seg2 > 1e-6) {
          const tHit = THREE.MathUtils.clamp(_v3.copy(_v).sub(p.prev).dot(_v2) / seg2, 0, 1);
          near = Math.min(near, _v3.copy(p.prev).lerp(p.pos, tHit).distanceTo(_v));
        }
        if (near < ITEM_HIT_RADIUS + 0.4 || d < ITEM_HIT_RADIUS + 0.4) {
          _v.copy(racerPos(tgt)).y += 0.35 * shipLen;
          sparkBurst(_v, 18, 0x8ab4ff, 0xffd0a0, 10);
          if (!hitRacer(tgt, p.hound ? "hunter" : "laser", p.owner)) fx3.blast(_v, 1.6, p.hound ? "blue" : "fire");
          killProj(p);
          continue;
        }
        if (p.life <= 0) killProj(p);
        continue;
      }
      if (p.kind === "laser" && p.free > 0) {
        // r3 I4: heading flight (world space), then eases onto the spine tangent
        const step = p.speed * dt;
        const blendFrom = K.LASER_HEADING_M * K.LASER_HEADING_BLEND;
        if (p.free <= blendFrom) {
          spineFrame(p.t);
          p.dir.lerp(_tan, Math.min(1, step / Math.max(step, p.free))).setY(0).normalize();
        }
        p.pos.addScaledVector(p.dir, step);
        p.free = Math.max(0, p.free - step);
        const rc = projectRoad(p.pos, p.hint);
        p.hint = rc.li;
        p.t = rc.t;
        p.lat = rc.lat;
        p.pos.y = surfAt(p.t, p.lat).y + 0.55 + 0.2 * shipLen; // r3 Task A: rides the road surface
        p.obj.position.copy(p.pos);
        p.obj.lookAt(_v.copy(p.pos).add(p.dir));
        const trail = (p.obj.userData.bolt as THREE.Object3D | undefined)?.children[2];
        if (trail) trail.scale.set(1, 1, 0.7 + 0.25 * Math.sin(time * 60 + p.age * 9));
        smokeOut(p, p.dir);
        let victim: RacerIdx = -2;
        let bestD = Infinity;
        for (let r = -1; r < nR; r++) {
          if (r === p.owner) continue;
          // r3 Task A fairness: swept road-surface test (can't sail over/under a ship on a crest or dip)
          const d2 = roadSegD2(p.pt, p.plat, p.t, p.lat, tOf(r), latOf(r));
          if (d2 < ITEM_HIT_RADIUS * ITEM_HIT_RADIUS && d2 < bestD) {
            bestD = d2;
            victim = r;
          }
        }
        p.pt = p.t;
        p.plat = p.lat;
        if (victim >= -1) {
          _v.copy(racerPos(victim)).y += 0.35 * shipLen;
          sparkBurst(_v, 18, 0xff3020, 0xffd0a0, 10);
          hitRacer(victim, "laser", p.owner);
          killProj(p);
          continue;
        }
      } else if (p.kind === "laser") {
        const t0 = p.t;
        const lat0 = p.lat;
        const step = p.speed * dt;
        // mild lane tracking toward the aimed racer (capped lateral rate; still dodgeable)
        if (p.target >= -1 && p.target !== p.owner) {
          const dl = latOf(p.target) - p.lat;
          p.lat += THREE.MathUtils.clamp(dl, -K.LASER_LANE_RATE * dt, K.LASER_LANE_RATE * dt);
        }
        p.t = (((p.t + step / L) % 1) + 1) % 1;
        roadPoint(p.t, p.lat, p.pos); // r3 Task A: on the banked/sloped surface
        p.pos.y += 0.55 + 0.2 * shipLen;
        spineFrame(p.t);
        p.obj.position.copy(p.pos);
        p.obj.lookAt(_v.copy(p.pos).add(_tan)); // tangent includes grade → bolt pitches with the hill
        p.dir.copy(_tan);
        // trail stretches with speed; glow flickers
        const trail = (p.obj.userData.bolt as THREE.Object3D | undefined)?.children[2];
        if (trail) trail.scale.set(1, 1, 0.7 + 0.25 * Math.sin(time * 60 + p.age * 9));
        smokeOut(p, p.dir);
        // swept spine collision: the first racer the bolt reaches (any racer but the shooter)
        let victim: RacerIdx = -2;
        let bestG = Infinity;
        for (let r = -1; r < nR; r++) {
          if (r === p.owner) continue;
          // swept road-surface test, shared radius (no height term → crest/dip can't make it miss)
          if (roadSegD2(t0, lat0, p.t, p.lat, tOf(r), latOf(r)) >= hitLat * hitLat) continue;
          const g = gapM(t0, tOf(r));
          if (g < bestG) {
            bestG = g;
            victim = r;
          }
        }
        p.pt = p.t;
        p.plat = p.lat;
        if (victim >= -1) {
          _v.copy(racerPos(victim)).y += 0.35 * shipLen;
          sparkBurst(_v, 18, 0xff3020, 0xffd0a0, 10);
          hitRacer(victim, "laser", p.owner);
          killProj(p);
          continue;
        }
      } else {
        // Bone: world-space homing on the target, else spine-follow on its lane
        if (p.homing && p.target >= -1) {
          _v.copy(racerPos(p.target));
          _v.y += 0.2 * shipLen;
          _v3.copy(_v).sub(p.pos);
          const d = _v3.length();
          if (d > 1e-3) {
            _v3.multiplyScalar(p.speed / d);
            p.vel.lerp(_v3, Math.min(1, K.BONE_TURN * dt)).setLength(p.speed);
          }
          p.pos.addScaledVector(p.vel, dt);
          const rc = projectRoad(p.pos, p.hint);
          p.hint = rc.li;
          p.t = rc.t;
          p.lat = rc.lat;
          p.pos.y = surfAt(p.t, p.lat).y + 0.55 + 0.2 * shipLen; // r3 Task A: hugs the road
          p.vel.y = 0;
        } else if (p.dir.lengthSq() > 0.25) {
          p.pos.addScaledVector(p.dir, p.speed * dt);
          const rc = projectRoad(p.pos, p.hint);
          p.hint = rc.li;
          p.t = rc.t;
          p.lat = rc.lat;
          p.pos.y = surfAt(p.t, p.lat).y + 0.55 + 0.2 * shipLen;
        } else {
          p.t = (((p.t + (p.speed * dt) / L) % 1) + 1) % 1;
          roadPoint(p.t, p.lat, p.pos);
          p.pos.y += 0.55 + 0.2 * shipLen;
        }
        p.obj.position.copy(p.pos);
        p.obj.rotation.set(time * 3, time * 17, 0);
        if (Math.random() < 0.35) emit(p.pos, 1, 0xf4ead0, 0xffffff, 0.5, 0.25, 0.14, 0, 0);
        let victim: RacerIdx = -2;
        for (let r = -1; r < nR; r++) {
          if (r === p.owner) continue;
          if (roadSegD2(p.pt, p.plat, p.t, p.lat, tOf(r), latOf(r)) < boneR * boneR) {
            victim = r;
            break;
          }
        }
        p.pt = p.t;
        p.plat = p.lat;
        if (victim >= -1) {
          _v.copy(p.pos);
          sparkBurst(_v, 16, 0xf4ead0, 0xffc060, 8);
          shockwave(roadPoint(tOf(victim), latOf(victim), _v).addScaledVector(_srf.normal, 0.1), 0xf4ead0, 0.3, 1.1, 0.3);
          hitRacer(victim, "bone", p.owner);
          killProj(p);
          continue;
        }
      }
      if (p.life <= 0) {
        if (p.kind === "bone") sparkBurst(p.pos, 6, 0xf4ead0, 0xffffff, 4);
        killProj(p);
      }
    }
  };

  const updateHazards = (dt: number) => {
    for (const h of hazards) {
      if (!h.alive) continue;
      h.age += dt;
      const pop = Math.min(1, h.age / 0.25);
      const base = (h.obj.userData.baseScale as number) || shipLen;
      h.obj.scale.setScalar(Math.max(0.01, easeOutBack(pop)) * base);
      if (h.kind === "mine") h.yaw += dt * 1.6;
      placeHazard(h); // r3 Task A: spins about the road normal, bobs along it
      if (h.kind === "mine") {
        if (h.light) h.light.visible = Math.sin(time * 9 + h.phase) > 0.2 || h.age < K.HAZARD_ARM;
      }
      if (h.age > K.HAZARD_LIFE) {
        h.alive = false;
        h.obj.visible = false;
        continue;
      }
      if (h.age < K.HAZARD_ARM) continue;
      const hitR = ITEM_HIT_RADIUS; // r3 fairness: same radius for every racer
      const racerAir = (r: RacerIdx) => {
        if (opts.isAirborne?.(r)) return true;
        return racerPos(r).y - surfAt(tOf(r), latOf(r)).y > 1.35;
      };
      const racerIframe = (r: RacerIdx) => (r < 0 ? iframes > 0 : (rivalIfr[r] ?? 0) > 0);
      let victim: RacerIdx = -2;
      for (let r = -1; r < nR; r++) {
        if (r === h.owner && h.age < K.HAZARD_OWNER_SAFE) continue;
        if (racerIframe(r) || racerAir(r)) continue;
        // r3 Task A fairness: road-surface terms (along-track + lateral), shared radius
        if (roadD2(h.t, h.lat, tOf(r), latOf(r)) < hitR * hitR) {
          victim = r;
          break;
        }
      }
      if (victim < -1) continue;
      // shield or not, the hazard is consumed
      const wasHit = hitRacer(victim, h.kind, h.owner);
      _v.copy(h.pos).y += 0.25 * shipLen;
      if (h.kind === "mine") {
        sparkBurst(_v, 30, 0xff5020, 0xffd060, 12);
        emit(_v, 24, 0xff4020, 0xffd060, 7, 0.55, 0.4, 0.6);
        shockwave(_v2.copy(h.pos).addScaledVector(h.normal, 0.1), 0xff6a30, 0.3, 2.2, 0.45);
        if (!wasHit) { fx3.blast(_v, 2.2); quake(h.pos, 0.6); }
      } else {
        sparkBurst(_v, 10, 0x6a2a10, 0xc84a2a, 4);
        emit(_v, 10, 0x401008, 0xc84a2a, 3, 0.4, 0.3, 0.3);
      }
      h.alive = false;
      h.obj.visible = false;
    }
  };

  // ---------- Big Bark (ONE named racer, ~2.5 s, existing hooks only) ----------
  const doBark = (owner: RacerIdx, victim: RacerIdx) => {
    if (owner >= 0) Sfx.playClip("bark", near(racerPos(owner)));
    const op = racerPos(owner);
    fx3.bark(_v.copy(op).setY(op.y + 0.9), victim >= -1 ? racerObj(victim) : null, forwardOf(owner, _fwd), racerObj(owner));
    fx3.pop("WOOF!", racerObj(owner)!);
    if (owner < 0) opts.shake?.(0.45);
    emit(_v.copy(op).setY(op.y + 0.5 * shipLen), 14, 0xf4d48a, 0xffffff, 6, 0.4, 0.3, 0.2, 0);
    if (victim < -1) {
      if (owner < 0) say("WOOF!", SPIKE_ITEMS.bark.color, 0.9);
      logEvent("bark", owner, victim, "noop");
      return false;
    }
    const vp = racerPos(victim);
    _v.copy(vp).setY(vp.y + 0.2 * shipLen);
    shockwave(_v, 0xf4d48a, 1.6, 0.5, 0.45, racerObj(victim)); // implodes on the victim
    if (isShieldedR(victim) && victim >= 0) {
      hitRacer(victim, "bark", owner); // consumes the AI shield, logs "blocked"
      if (owner < 0) say(`BARK BLOCKED · ${rivalName(victim)}`, "#7ef0ff", 1.0);
      return false;
    }
    if (victim < 0) {
      if (shieldT > 0 || starT > 0) {
        blockHit();
        stats.blocked++;
        logEvent("bark", owner, victim, "blocked");
        return false;
      }
      // player: no existing slowdown hook besides the spin-out → BARK_SEC visual wobble only
      playerBarkT = K.BARK_SEC;
      playerBarkObj = playerVisual;
      // r3 I1: a rival bark now costs the player too (lighter than a spin; no spin hook).
      stats.playerSlows++;
      hook("slowPlayer")?.(K.BARK_PLAYER_MUL, K.BARK_PLAYER_LOCK);
      hitFx(_v, 0xf4d48a, 0xffffff, 0.8);
      say(`WOOF! · ${rivalName(owner)} ➜ YOU`, "#ffb040", 1.1);
      logEvent("bark", owner, victim, "hit");
      stats.aiOnPlayer++;
      return true;
    }
    const fx = fxOf(victim);
    const vis = rivalVis[victim] ?? null;
    if (fx.barkT <= 0) {
      fx.barkTarget = vis;
      fx.barkBaseRotZ = vis ? vis.rotation.z : 0;
    }
    fx.barkT = K.BARK_SEC;
    rivalIfr[victim] = 0; // the bark's own hit is allowed
    hitRacer(victim, "bark", owner); // flip + existing onRivalHit slowdown (once)
    if (owner < 0) say(`WOOF! · ${rivalName(victim)}`, SPIKE_ITEMS.bark.color, 1.2);
    else if (Math.abs(gapR(-1, victim)) < K.AI_TOAST_RANGE)
      say(`WOOF! · ${rivalName(owner)} ➜ ${rivalName(victim)}`, "#ffb040", 1.0);
    return true;
  };
  const updatePlayerBark = (dt: number) => {
    if (playerBarkT <= 0) return;
    playerBarkT -= dt;
    const w = Math.sin(time * 22) * 0.22 * Math.min(1, playerBarkT / 0.4 + 0.2);
    if (playerBarkObj) layerRot(playerBarkObj, "z", playerBarkLayer, playerBarkT > 0 ? w : 0);
    else if (playerBarkT > 0) shipGroup.rotateZ(w); // spike3d rewrites rotation each frame
    if (playerBarkT <= 0) playerBarkObj = null;
  };

  // ---------- EMP (shared by player + AI) ----------
  const doEmp = (owner: RacerIdx) => {
    Sfx.sfxEmp();
    const op = racerPos(owner);
    fx3.pulse(op, K.EMP_RADIUS);
    quake(op, 0.6);
    shockwave(_v.copy(op).setY(op.y + 0.1), 0x4de8ff, 0.5, K.EMP_RADIUS / shipLen, 0.6);
    ring(_v.copy(op).setY(op.y + 0.2), 0x9be7ff, 0.3, K.EMP_RADIUS * 0.45, 0.4);
    emit(_v.copy(op).setY(op.y + 0.4 * shipLen), 30, 0x9be7ff, 0xffffff, 9, 0.5, 0.3, 0.1, 0);
    let hits = 0;
    let first: RacerIdx = -2;
    for (let r = -1; r < nR; r++) {
      if (r === owner) continue;
      if (racerPos(r).distanceTo(op) < K.EMP_RADIUS) {
        fx3.bolt(_v.copy(op).setY(op.y + 1), _v2.copy(racerPos(r)).setY(racerPos(r).y + 0.6), 0.55);
        if (hitRacer(r, "emp", owner)) {
          hits++;
          if (first < -1) first = r;
        }
      }
    }
    return { hits, first };
  };

  // ---------- auras: the light a racer is wrapped in while a speed item lasts ----------
  const wrap = (who: RacerIdx, kind: Aura, sec: number) =>
    fx3.aura(who, kind, sec, (at, dir) => {
      const o = who < 0 ? shipGroup : rivals()[who];
      if (!o) return;
      forwardOf(who, dir);
      at.copy(o.position).y += who < 0 ? 0.2 : 0.22;
    });

  // ---------- held item: it rides behind the rocket, so everybody can see what is coming ----------
  const HELD: Partial<Record<ItemId, [ItemModel, number]>> = {
    boost: ["boost", 0.95], shield: ["shield", 0.95], star: ["star", 1.05], emp: ["emp", 1.05], magnet: ["magnet", 1.0], laser: ["rocket", 0.72], mine: ["mine", 0.95],
    mine3: ["mine", 0.85], slick: ["slick", 0.95], bark: ["bark", 0.95], warp: ["warp", 1.05], hunter: ["hound", 0.95], flare: ["meteor", 1.0], bone: ["bone", 0.8],
  };
  type Held = { g: THREE.Group; kinds: Map<ItemModel, THREE.Group>; show: ItemModel | null; pop: number; swing: number };
  const makeHeld = (): Held => { const g = new THREE.Group(); g.visible = false; root.add(g); return { g, kinds: new Map(), show: null, pop: 0, swing: 0 }; };
  const heldMine = [makeHeld(), makeHeld(), makeHeld()], heldAi: (Held | undefined)[] = [];
  const _hd = new THREE.Vector3(), _hq = new THREE.Vector3();
  const showHeld = (h: Held, what: [ItemModel, number] | undefined, who: RacerIdx, slot: number, dt: number) => {
    const kind = what?.[0] ?? null;
    if (kind !== h.show) {
      h.show = kind;
      h.pop = 0;
      if (kind && !h.kinds.has(kind)) { const k = new THREE.Group(); fx3.model(kind, k, what![1]); h.kinds.set(kind, k); h.g.add(k); }
      for (const [k, g] of h.kinds) g.visible = k === kind;
    }
    h.g.visible = !!kind;
    if (!kind) return;
    h.pop = Math.min(1, h.pop + dt * 5);
    const o = who < 0 ? shipGroup : rivals()[who];
    if (!o) { h.g.visible = false; return; }
    forwardOf(who, _hd);
    // It trails a beat behind the turn, like something on a rope.
    const yaw = Math.atan2(_hd.x, _hd.z);
    let d = yaw - h.swing;
    d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
    h.swing += Math.abs(d) > 1.2 ? d : d * (1 - Math.exp(-dt * (9 - slot * 2)));
    _hq.set(Math.sin(h.swing), 0, Math.cos(h.swing));
    const back = tailDist(who) + 0.95 + slot * 1.02, f = h.pop, s = f < 1 ? 1 + 0.5 * Math.sin(f * Math.PI) * f : 1;
    h.g.position.copy(o.position).addScaledVector(_hq, -back);
    h.g.position.y += 0.12 + Math.sin(time * 4.6 + slot * 1.7) * 0.07;
    h.g.rotation.set(0, h.swing + Math.PI + (kind === "rocket" || kind === "hound" || kind === "bark" ? 0 : Math.sin(time * 1.6 + slot) * 0.5), Math.sin(time * 3.1 + slot) * 0.12);
    h.g.scale.setScalar(Math.max(0.01, f * s) * 1.05);
  };
  const updateHeld = (dt: number) => {
    const on = item && !rolling && item !== "bone" ? HELD[item] : undefined;
    const n = item === "laser" ? charges : item === "mine3" ? charges : 1;
    for (let i = 0; i < 3; i++) showHeld(heldMine[i]!, i < n ? on : undefined, -1, i, dt);
    for (let i = 0; i < nR; i++) {
      const id = aiHeld[i];
      if (!id && !heldAi[i]) continue;
      showHeld((heldAi[i] ??= makeHeld()), id ? HELD[id] : undefined, i, 0, dt);
    }
  };

  // ---------- item use (player) ----------
  const shipAt = (yOff: number) => _v.copy(shipGroup.position).setY(shipGroup.position.y + yOff);
  /** r3 Task A: drop point = racer − forward·(|tailZ| + 0.6), forward = drive heading (player, D1) or the hull's
   *  −Z (rivals), never the spine — a racer facing backwards still drops BEHIND itself. Snapped to the road. */
  const dropPoint = (idx: RacerIdx) => {
    const hd = idx < 0 ? hook("getPlayerHeading")?.() : undefined;
    let ok = false;
    if (hd) {
      _fwd.set(hd.x, 0, hd.z);
      ok = _fwd.lengthSq() > 1e-6;
    }
    if (!ok) {
      const vis = idx < 0 ? (playerVisual ?? shipGroup.getObjectByName("hullRoot") ?? null) : (rivalVis[idx] ?? null);
      if (vis) {
        vis.updateWorldMatrix(true, false);
        _fwd.set(0, 0, -1).transformDirection(vis.matrixWorld);
        _fwd.y = 0;
        ok = _fwd.lengthSq() > 1e-6;
      }
    }
    if (!ok) {
      spineFrame(tOf(idx));
      _fwd.copy(_tan).setY(0);
    }
    _fwd.normalize();
    return _drop.copy(racerPos(idx)).addScaledVector(_fwd, -(tailDist(idx) + 0.6));
  };
  const _drop = new THREE.Vector3();
  const warpFx = (who: RacerIdx) => {
    const o = racerPos(who);
    forwardOf(who, _fwd);
    _at.copy(o).addScaledVector(_fwd, 9).setY(o.y + 1.2);
    fx3.gate(_at, _fwd);
    if (who < 0) { opts.shake?.(0.5); screenFlash("radial-gradient(circle at 50% 55%, rgba(120,70,255,0) 20%, rgba(110,60,255,0.55) 100%)", 0.9); }
  };
  const dropMeteor = (owner: RacerIdx, who: RacerIdx, wait: number) => {
    const o = racerObj(who);
    if (!o) return;
    window.setTimeout(() => { if (!disposedFlag) Sfx.playClip("fall", near(o.position)); }, wait * 1000);
    fx3.meteor(o, who % 2 ? 1 : -1, wait, () => { quake(o.position, 1); hitRacer(who, "flare", owner); });
  };
  const doUse = () => {
    if (opts.canUseItem && !opts.canUseItem()) return;
    if (!item || rolling || spinT >= 0) return;
    refreshRacers();
    const id: ItemId = item;
    const def = SPIKE_ITEMS[id];
    const pl = opts.getPlayer();
    let consumed = true;
    let showName = true;
    let aimed: RacerIdx = -2;
    switch (id) {
      case "boost": {
        queueBoost(K.BOOST_ITEM_SEC, "MARS FUEL");
        wrap(-1, "fuel", K.BOOST_ITEM_SEC);
        fx3.blast(_at.copy(shipGroup.position).addScaledVector(forwardOf(-1, _fwd), -1.6).setY(shipGroup.position.y + 0.6), 1.1);
        opts.shake?.(0.35);
        emit(shipAt(0.6), 24, 0xffb040, 0xff4418, 5, 0.45, 0.35, 0.2);
        ring(shipAt(0.1), 0xffb040, 0.6, 3.4, 0.4, shipGroup);
        break;
      }
      case "shield":
        setShield(K.SHIELD_SEC);
        playSheet("shield", shipAt(0.8), 1.6 * shipLen, shipGroup, 0.4 * shipLen);
        screenFlash(
          "radial-gradient(circle at 50% 58%, rgba(140,210,255,0.45) 0%, rgba(140,210,255,0) 60%)",
          0.3,
        );
        break;
      case "emp": {
        screenFlash(
          "radial-gradient(circle at 50% 58%, rgba(200,240,255,0.6) 0%, rgba(120,190,255,0) 70%)",
          0.35,
        );
        const r = doEmp(-1);
        say(r.hits > 1 ? `Blackout: ${r.hits} hit` : r.hits ? `Blackout: ${racerName(r.first)}` : "Blackout", def.color, 1.0);
        showName = false;
        break;
      }
      case "star":
        starT = K.STAR_SEC;
        queueBoost(K.STAR_BOOST_SEC, "GOOD BOY STAR");
        wrap(-1, "star", K.STAR_SEC);
        fx3.blast(_at.copy(shipGroup.position).setY(shipGroup.position.y + 0.8), 1.8, "gold");
        Sfx.sfxStar();
        screenFlash(
          "radial-gradient(circle at 50% 58%, rgba(255,220,90,0.6) 0%, rgba(255,210,80,0) 70%)",
          0.42,
        );
        emit(shipAt(0.8), 30, 0xffe27a, 0xffffff, 6, 0.6, 0.35);
        break;
      case "slick":
      case "mine":
        dropHazard(id, dropPoint(-1), -1); // r3: behind the hull's tailZ, along the heading
        break;
      case "magnet": {
        showName = false;
        const tgt = nearestAheadOf(-1, L * 0.49, ITEM_HIT_RADIUS);
        if (tgt < -1) {
          say("No one ahead", "#ff8a8a", 1.0);
          logEvent("magnet", -1, -2, "kept");
          consumed = false;
          break;
        }
        if (isShieldedR(tgt)) {
          hitRacer(tgt, "magnet", -1); // consumes the AI shield
          say(`MAGNET BLOCKED · ${rivalName(tgt)}`, "#7ef0ff", 1.0);
          break;
        }
        aimed = tgt;
        magnetTarget = tgt;
        magnetT = K.MAGNET_SEC;
        opts.dragRival?.(tgt, K.MAGNET_SEC, 0.86);
        playerBeam?.end();
        playerBeam = fx3.beam(shipGroup.position, racerPos(tgt));
        queueBoost(K.MAGNET_BOOST_SEC, "MAGNET");
        emit(shipAt(0.8), 16, 0xff4d5a, 0xffffff, 4, 0.45, 0.3);
        say(`MAGNET · ${rivalName(tgt)}`, def.color, 1.0);
        logEvent("magnet", -1, tgt, "hit");
        break;
      }
      case "laser": {
        // Half a lap, and the bolt homes. A straight heading shot was leaving the road and missing.
        const tgt = aimAhead(-1, Math.max(160, L * 0.45));
        aimed = tgt;
        fireLaser(-1, tgt, pl.speed, tgt >= -1);
        break;
      }
      case "bone": {
        const aim = opts.getThrowAim?.() ?? { side: 0, back: false };
        forwardOf(-1, _fwd);
        let tgt = -2;
        _aim.set(0, 0, 0);
        if (aim.back) {
          tgt = nearestBehindOf(-1, 90);
          _aim.copy(_fwd).multiplyScalar(-1);
        } else if (aim.side) {
          spineFrame(tOf(-1));
          _aim.copy(_right).multiplyScalar(Math.sign(aim.side));
          tgt = nearestOnSide(-1, aim.side, 70);
        } else tgt = nearestAheadOf(-1, 80);
        aimed = tgt;
        const ob = orbitBones[Math.max(0, charges - 1)];
        fireBone(-1, tgt, pl.speed, ob && ob.visible ? ob.position : undefined, _aim.lengthSq() > 0.25 ? _aim : undefined);
        break;
      }
      case "bark": {
        showName = false;
        let tgt = nearestAheadOf(-1, K.BARK_RANGE);
        if (tgt < -1) tgt = nearestBehindOf(-1, K.BARK_RANGE);
        aimed = tgt;
        doBark(-1, tgt);
        break;
      }
      case "mine3":
        dropHazard("mine", dropPoint(-1), -1);
        break;
      case "warp":
        starT = Math.max(starT, 3);
        queueBoost(3, "WARP GATE");
        wrap(-1, "warp", 3);
        warpFx(-1);
        say("Warp Gate", def.color, 1);
        showName = false;
        break;
      case "hunter": {
        showName = false;
        if ((hunterCd.get(-1) ?? 0) > 0) { say("Not ready yet", "#8ab4ff", 0.8); consumed = false; break; }
        if (place().position <= 1) { say("You are in the lead", "#8ab4ff", 0.8); consumed = false; break; }
        let tgt = -2;
        for (let i = 0; i < nR; i++) if (placeOfRacer(i) === 1) tgt = i;
        if (tgt < 0) { consumed = false; break; }
        aimed = tgt;
        fireLaser(-1, tgt, pl.speed + 20, true, true);
        hunterCd.set(-1, 6);
        say("Blue Hound", def.color, 1);
        break;
      }
      case "flare": {
        showName = false;
        if (flareCd > 0) { say("Not ready yet", "#ffd23a", 0.8); consumed = false; break; }
        let n = 0;
        for (let i = 0; i < nR; i++) {
          if (gapM(tOf(-1), tOf(i)) > 1) { dropMeteor(-1, i, n * 0.16); aiHeld[i] = null; n++; }
        }
        flareCd = 30;
        say("Meteor Shower", def.color, 1);
        break;
      }
    }
    if (!consumed) return;
    opts.onItemUsed?.(-1, id, aimed);
    if (id !== "emp" && id !== "star") Sfx.sfxItem(id);
    if (showName) say(def.name, def.color, 0.8);
    charges -= 1;
    if (charges <= 0) {
      if (opts.perks?.second && Math.random() < 1 / 3) {
        charges = def.charges;
        say("Second helping!", "#ffd23a", 1.1);
        Sfx.sfxItemGet();
      } else {
        item = null;
        charges = 0;
      }
    }
    publishSlot();
  };

  // ---------- AI items: any rival → any nearby racer (player or AI), same rules ----------
  /** Rival i's speed (m/s): opts.getRivalSpeed, else estimated from its spine progress. r3 I3. */
  const rivalSpeed = (i: number) => {
    const g = hook("getRivalSpeed");
    const hv = g ? g(i) : NaN;
    const v = Number.isFinite(hv) ? hv : rSpd[i]!; // hook missing / NaN → spine-progress estimate
    return Number.isFinite(v) ? Math.max(0, v) : 0;
  };
  const trackRivalSpeeds = (dt: number) => {
    for (let i = 0; i < nR; i++) {
      const t = rT[i + 1]!;
      const pt = rPrevT[i]!;
      if (pt >= 0 && dt > 1e-4) {
        const v = gapM(pt, t) / dt;
        if (Math.abs(v) < 120) rSpd[i] = rSpd[i]! + (v - rSpd[i]!) * Math.min(1, dt * 6);
      }
      rPrevT[i] = t;
    }
  };
  /** r3 I3 AI speed-item fx (tiny, pooled particles only). */
  const aiSpeedFx = (owner: number, color: number) => {
    const op = racerPos(owner);
    emit(_v.copy(op).setY(op.y + 0.4 * shipLen), 14, color, 0xffffff, 4, 0.4, 0.3, 0.2);
    ring(_v2.copy(op).setY(op.y + 0.1), color, 0.5, 2.6, 0.35, racerObj(owner));
  };

  // ---------- AI items: any rival → any nearby racer (player or AI), same rules ----------
  /** `blind` = the rival held it AI_HOLD_MAX s without a target: fire anyway (never wasted). */
  let fromNet = false;
  const aiUse = (owner: number, id: ItemId, forced?: RacerIdx, blind = false): boolean => {
    if (owner < 0 || owner >= nR) return false;
    const boostRival = hook("boostRival");
    if (!AI_USABLE[id] && !boostRival) {
      stats.aiNoop++; // only reachable through a forced DEV aiUse; the roll table excludes these
      return false;
    }
    const R = K.AI_ENGAGE_RANGE;
    const has = forced !== undefined && forced >= -1 && forced !== owner;
    const ownerSpeed = rivalSpeed(owner); // r3: the OWNER rival's speed, not the player's
    const boosting = hook("isRivalBoosting")?.(owner) ?? false;
    const persona = opts.getRivalPersona?.(owner);
    let aimed: RacerIdx = -2;
    switch (id) {
      case "laser": {
        const reach = persona === "blocker" ? 45 : persona === "aggressive" ? Math.max(90, L * 0.45) : Math.max(R + 20, L * 0.35);
        const v = has ? forced! : aimAhead(owner, reach);
        if (v < -1 && !blind) return false;
        aimed = v;
        fireLaser(owner, v, ownerSpeed, v >= -1);
        if (v === -1) say(`Rocket from ${rivalName(owner)}`, "#ff5a4a", 0.7);
        break;
      }
      case "bone": {
        let v = has ? forced! : -2;
        if (!has) {
          if (persona === "blocker") v = nearestBehindOf(owner, 40);
          else if (persona === "risky") v = nearestAheadOf(owner, L * 0.35);
          else v = nearestAheadOf(owner, persona === "aggressive" ? 80 : R);
        }
        if (v < -1 && !blind) return false;
        aimed = v;
        fireBone(owner, v, ownerSpeed);
        if (v === -1) say(`Bone from ${rivalName(owner)}`, "#ffb040", 0.7);
        break;
      }
      case "mine":
      case "slick": {
        const behind = nearestBehindOf(owner, persona === "blocker" ? 26 : R);
        if (!has && !blind && behind < -1) return false;
        dropHazard(id, dropPoint(owner), owner);
        break;
      }
      case "bark": {
        const v = has
          ? forced!
          : persona === "blocker"
            ? nearestBehindOf(owner, K.BARK_RANGE)
            : nearestAheadOf(owner, K.BARK_RANGE);
        if (v < -1 && !blind) return false;
        aimed = v;
        doBark(owner, v);
        break;
      }
      case "emp": {
        if (!has && !blind && pickCandidate(owner, -K.EMP_RADIUS, K.EMP_RADIUS) < -1) return false;
        doEmp(owner);
        break;
      }
      case "shield": {
        const threat = nearestBehindOf(owner, persona === "aggressive" ? 22 : 42);
        const press = nearestAheadOf(owner, persona === "blocker" ? 16 : 22);
        if (!has && !blind && threat < -1 && press < -1) return false;
        aiShield[owner] = K.SHIELD_SEC;
        break;
      }
      case "boost": {
        if (boosting && !blind) return false; // don't stack onto a running boost (caps don't stack)
        if (!blind && persona === "steady" && nearestAheadOf(owner, 90) < -1 && nearestBehindOf(owner, 40) < -1) return false;
        boostRival!(owner, K.AI_BOOST_SEC, K.AI_BOOST_MULT);
        wrap(owner, "fuel", K.AI_BOOST_SEC);
        aiSpeedFx(owner, 0xffb040);
        logEvent("boost", owner, owner, "hit");
        stats.aiSpeed++;
        break;
      }
      case "star": {
        if (boosting && !blind) return false;
        boostRival!(owner, K.AI_STAR_SEC, K.AI_STAR_MULT);
        wrap(owner, "star", K.AI_STAR_SEC);
        aiStar[owner] = K.AI_STAR_SEC; // immune to item hits for the star's duration
        aiSpeedFx(owner, 0xffe27a);
        logEvent("star", owner, owner, "hit");
        stats.aiSpeed++;
        if (Math.abs(gapR(-1, owner)) < K.AI_TOAST_RANGE) say(`${rivalName(owner)} · Good Boy Star`, "#ffe27a", 0.8);
        break;
      }
      case "warp": {
        if (boosting && !blind) return false;
        boostRival!(owner, 3, K.AI_BOOST_MULT);
        wrap(owner, "warp", 3);
        aiStar[owner] = 3;
        warpFx(owner);
        aiSpeedFx(owner, 0x9a7bff);
        logEvent("boost", owner, owner, "hit");
        break;
      }
      case "mine3": {
        const tail = dropPoint(owner);
        dropHazard("mine", tail, owner);
        dropHazard("mine", tail.clone().addScaledVector(_fwd, -1.6), owner);
        dropHazard("mine", tail.clone().addScaledVector(_fwd, -3.2), owner);
        break;
      }
      case "hunter": {
        if ((hunterCd.get(owner) ?? 0) > 0) return false;
        let leader: number = place().position === 1 ? -1 : -2;
        if (leader < -1) {
          for (let i = 0; i < nR; i++) if (placeOfRacer(i) === 1) leader = i;
        }
        if (leader === owner || leader < -1) return false;
        fireLaser(owner, leader, rivalSpeed(owner) + 20, true, true);
        if (leader === -1) say(`${rivalName(owner)} sent the Blue Hound`, "#5aa0ff", 1);
        hunterCd.set(owner, 6);
        break;
      }
      case "flare": {
        if (flareCd > 0) return false;
        for (let j = -1; j < nR; j++) {
          if (j === owner) continue;
          if (gapM(tOf(owner), tOf(j)) > 1) dropMeteor(owner, j, (j + 1) * 0.16);
        }
        say(`${rivalName(owner)}: Meteor Shower`, "#ffd23a", 1);
        flareCd = 30;
        break;
      }
      case "magnet": {
        // only when a racer is directly ahead within MAGNET_RANGE; otherwise the caller rerolls
        const v = has ? forced! : nearestAheadOf(owner, L * 0.49, ITEM_HIT_RADIUS);
        if (v < -1) return false;
        aimed = v;
        if (isShieldedR(v)) {
          hitRacer(v, "magnet", owner); // consumes an AI shield / logs the block
        } else {
          boostRival!(owner, K.AI_MAGNET_SEC, K.AI_MAGNET_MULT);
          if (pulls.length < 2 && racerPos(owner).distanceTo(racerPos(v)) < 70) pulls.push({ by: owner, on: v, t: K.MAGNET_SEC, beam: fx3.beam(racerPos(owner), racerPos(v)) });
          if (v >= 0) opts.dragRival?.(v, K.AI_MAGNET_SEC, 0.88);
          logEvent("magnet", owner, v, "hit");
          stats.aiSpeed++;
        }
        aiSpeedFx(owner, 0xff4d5a);
        if (v === -1) say(`${rivalName(owner)} is pulling you`, "#ff4d5a", 0.7);
        break;
      }
    }
    if (!fromNet) opts.onItemUsed?.(owner, id, aimed);
    stats.aiUses++;
    stats.aiFired++;
    if (blind) stats.aiBlind++;
    return true;
  };
  /** Speed items are excluded from AI rolls when no boostRival hook is wired (renormalised odds). */
  const aiExclude = (): readonly ItemId[] | undefined => (hook("boostRival") ? undefined : AI_SPEED_ITEMS);
  const logAi = (i: number, id: ItemId, place: number, rerolledFrom?: ItemId) => {
    aiLog.push({ i, place, id, rolledAt: +time.toFixed(2), firedAt: null, blind: false, rerolledFrom });
    if (aiLog.length > 120) aiLog.shift();
  };
  const markAiFired = (i: number, blind: boolean) => {
    for (let k = aiLog.length - 1; k >= 0; k--) {
      const e = aiLog[k]!;
      if (e.i === i && e.firedAt == null) {
        e.firedAt = +time.toFixed(2);
        e.blind = blind;
        return;
      }
    }
  };
  /** Try to fire rival i's held item. */
  const aiTryHeld = (i: number) => {
    const id = aiHeld[i];
    if (!id) return;
    if ((rivalFx[i]?.barkT ?? 0) > 0) return; // dazed rivals don't fire
    const persona = opts.getRivalPersona?.(i);
    const holdMax =
      persona === "blocker" ? K.AI_HOLD_MAX * 2.2 : persona === "steady" ? K.AI_HOLD_MAX * 1.45 : persona === "aggressive" ? K.AI_HOLD_MAX * 0.45 : K.AI_HOLD_MAX;
    const blind = aiHeldT[i]! >= holdMax;
    if (aiUse(i, id, undefined, blind)) {
      aiHeld[i] = null;
      markAiFired(i, blind);
      return;
    }
    if (AI_SPEED_ITEMS.includes(id) && !hook("boostRival")) {
      aiHeld[i] = null; // hook vanished mid-race: drop it (never counts as a fired dead roll)
      return;
    }
    if (id === "magnet" && nearestAheadOf(i, L * 0.49, ITEM_HIT_RADIUS) < -1) {
      // spec: magnet with nobody directly ahead → reroll (without magnet)
      const ex: ItemId[] = [...(aiExclude() ?? []), "magnet"];
      const place = placeOfRacer(i);
      const next = rollItem(place, nR + 1, Math.random, ex);
      for (let k = aiLog.length - 1; k >= 0; k--) {
        const e = aiLog[k]!;
        if (e.i === i && e.firedAt == null) {
          e.rerolledFrom = e.id;
          e.id = next;
          break;
        }
      }
      aiHeld[i] = next;
      aiHeldT[i] = 0;
    }
  };
  /** Give rival i a roll (held until it can fire). Returns false if it already holds one. */
  const aiGive = (i: number, forcedId?: ItemId): boolean => {
    if (i < 0 || i >= nR || aiHeld[i]) return false;
    const place = placeOfRacer(i);
    const exclude = aiExclude();
    let id = forcedId ?? rollItem(place, nR + 1, Math.random, exclude);
    if (!forcedId) {
      const pref = PERSONA_ITEMS[opts.getRivalPersona?.(i) ?? ""];
      if (pref) {
        for (let k = 0; k < 6 && !pref.includes(id); k++) {
          const alt = rollItem(place, nR + 1, Math.random, exclude);
          if (pref.includes(alt)) id = alt;
        }
      }
    }
    aiHeld[i] = id;
    aiHeldT[i] = 0;
    aiHeldPlace[i] = place;
    stats.aiRolls++;
    logAi(i, id, place);
    aiTryHeld(i);
    return true;
  };
  const aiRollAndUse = (i: number) => aiGive(i);
  let aiEnabled = true; // DEV/test toggle (setAiItems); game default = opts.aiItems
  const updateAi = (dt: number) => {
    for (let i = 0; i < nR; i++) if (aiStar[i]! > 0) aiStar[i] = Math.max(0, aiStar[i]! - dt);
    if (!opts.aiItems || !aiEnabled || nR === 0) return;
    for (let i = 0; i < nR; i++) if (aiHeld[i]) aiHeldT[i] = aiHeldT[i]! + dt;
    aiTryT -= dt;
    if (aiTryT <= 0) {
      aiTryT = K.AI_HOLD_TRY;
      for (let i = 0; i < nR; i++) if (aiHeld[i]) aiTryHeld(i);
    }
    // Rivals take items from boxes (notifyRivalItem). No free timer roll.
  };

  const coinBurst = (pos: THREE.Vector3) => {
    stats.coins++;
    Sfx.sfxCoin();
    _v.copy(pos);
    playSheet("pickup", _v, 1.6);
    emit(_v, 16, 0xffe27a, 0xffa020, 4.2, 0.4, 0.26, 0.5);
    _carry.copy(forwardOf(-1, _fwd)).multiplyScalar(opts.getPlayer().speed);
    fx3.puff(_v, _carry, 0.25, 1.15, 0.2, "gold", 2);
    fx3.bits(_v, 4, 2.6, 0xffe27a, _carry, 0.11);
    const c = takeCoin();
    c.mode = 1;
    c.t = 0;
    c.from.copy(pos);
    c.sprite.position.copy(pos);
    c.sprite.visible = true;
  };
  const boxBurst = (pos: THREE.Vector3) => {
    stats.boxes++;
    _v.copy(pos);
    playSheet("pickup", _v, 3.4);
    emit(_v, 20, 0xffb040, 0xff3a12, 6.5, 0.5, 0.3, 0.4);
    shatter(_v);
    Sfx.sfxCrate();
    _carry.copy(forwardOf(-1, _fwd)).multiplyScalar(opts.getPlayer().speed);
    fx3.puff(_v, _carry, 0.7, 3, 0.24, "gold", 2);
    fx3.bits(_v, 12, 4.2, 0xffd23a, _carry.multiplyScalar(0.95), 0.17);
    ring(_v2.copy(pos).setY(pos.y - 0.4), 0xffb030, 0.4, 3.4, 0.4, shipGroup);
    opts.shake?.(0.22);
    screenFlash("radial-gradient(circle at 50% 55%, rgba(255,190,70,0.26) 0%, rgba(255,90,20,0.10) 45%, rgba(0,0,0,0) 70%)", 0.24);
    startRoulette();
  };

  // ---------- keyboard ----------
  const onKey = (e: KeyboardEvent) => {
    if (e.repeat) return;
    if (import.meta.env.DEV && e.code === "KeyJ") {
      e.preventDefault();
      doSpinout("DEBUG");
    }
  };
  if (opts.keyboard !== false)
    document.addEventListener("keydown", onKey, true);
  const onSlotTap = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    doUse();
  };
  slotEl.addEventListener("pointerdown", onSlotTap);

  // ---------- orbit bones (player): visual + contact bump (uses up that bone) ----------
  const updateOrbit = (dt: number) => {
    const showOrbit = item === "bone" && charges > 0 && !rolling;
    orbitAngle += dt * 4.2;
    const R = K.BONE_ORBIT_R * shipLen;
    const touchR = ITEM_HIT_RADIUS; // r3 fairness
    for (let i = 0; i < orbitBones.length; i++) {
      const b = orbitBones[i]!;
      b.visible = showOrbit && i < charges;
      if (!b.visible) continue;
      const a = orbitAngle + (i / 3) * Math.PI * 2;
      // r3 Task A: orbit in road coords around the player, height from the surface under each bone
      spineFrame(tOf(-1));
      const ox = Math.cos(a) * R;
      const oz = Math.sin(a) * R;
      const tx = _tan.x, tz = _tan.z;
      const tl = Math.hypot(tx, tz) || 1;
      const rx = _right.x, rz = _right.z;
      const r2 = rx * rx + rz * rz || 1;
      const bt = tOf(-1) + (ox * tx + oz * tz) / tl / L;
      const bl = latOf(-1) + (ox * rx + oz * rz) / r2;
      b.position.set(shipGroup.position.x + ox, 0, shipGroup.position.z + oz);
      b.position.y = surfAt(bt, bl).y + 0.55 + 0.2 * shipLen + Math.sin(time * 5 + i) * 0.05 * shipLen;
      b.userData.rt = bt;
      b.userData.rlat = bl;
      b.rotation.set(0, -a, time * 6);
      for (let r = 0; r < nR; r++) {
        if (rivalIfr[r]! > 0) continue;
        if (roadD2(bt, bl, tOf(r), latOf(r)) > touchR * touchR) continue;
        _v.copy(b.position);
        sparkBurst(_v, 14, 0xf4ead0, 0xffc060, 8);
        hitRacer(r, "orbit-bone", -1);
        charges -= 1;
        if (charges <= 0) {
          item = null;
          charges = 0;
        }
        publishSlot();
        b.visible = false;
        break;
      }
    }
  };

  // ---------- magnet tug: ONLY the racer directly ahead ----------
  const updateMagnet = (dt: number) => {
    if (magnetT <= 0) {
      playerBeam?.end();
      playerBeam = null;
      return;
    }
    magnetT -= dt;
    const tgt = magnetTarget;
    const g = tgt >= 0 ? gapR(-1, tgt) : -1;
    if (tgt < 0 || tgt >= nR || magnetT <= 0 || g < ITEM_HIT_RADIUS) {
      magnetT = 0;
      playerBeam?.end();
      playerBeam = null;
      return;
    }
    if (aiShield[tgt]! > 0) {
      // target popped a shield mid-tug → tether snaps
      hitRacer(tgt, "magnet", -1);
      say(`MAGNET BLOCKED · ${rivalName(tgt)}`, "#7ef0ff", 0.9);
      magnetT = 0;
      playerBeam?.end();
      playerBeam = null;
      return;
    }
    // lateral close-in through the spike3d hook; forward pull = the queued MAGNET boost
    const dl = latOf(tgt) - latOf(-1);
    // Ease onto their line. The old ±0.12 m/frame cap was ~7 m/s and ripped the ship sideways.
    const cap = K.MAGNET_PULL_MPS * dt;
    const dLat = THREE.MathUtils.clamp(dl * K.MAGNET_LAT_RATE * dt, -cap, cap);
    const pull = hook("applyPlayerPull");
    if (pull) {
      // r3 I4: world-space pull (metres this frame) along the road's right vector at the player
      spineFrame(tOf(-1));
      pull(_v3.copy(_right).multiplyScalar(dLat));
    } else opts.nudgePlayerLateral?.(dLat);
    if (playerBeam) { hold(playerBeam, -1, tgt); fx3.trail(_v2.copy(playerBeam.to), 0.18); }
    opts.shake?.(0.14);
  };
  /** Keeps a beam between two ships: from just over the nose of one to the back of the other. */
  const hold = (b: Beam, by: RacerIdx, on: RacerIdx) => {
    forwardOf(by, _fwd);
    b.from.copy(racerPos(by)).addScaledVector(_fwd, 1.5); b.from.y += 1.15;
    b.to.copy(racerPos(on)); b.to.y += 0.6;
  };
  const updatePulls = (dt: number) => {
    for (let i = pulls.length - 1; i >= 0; i--) {
      const p = pulls[i]!;
      p.t -= dt;
      if (p.t <= 0 || p.by >= nR || p.on >= nR || gapR(p.by, p.on) < 2 || (p.by >= 0 && (rivalFx[p.by]?.flipT ?? -1) >= 0)) { p.beam.end(); pulls.splice(i, 1); continue; }
      hold(p.beam, p.by, p.on);
    }
  };

  // ---------- per-frame ----------
  const update = (dt: number) => {
    if (disposedFlag) return;
    time += dt;
    if (measureIdx < measureAt.length && time >= measureAt[measureIdx]!) {
      measureIdx++;
      measureShip();
    }
    visTimer -= dt;
    if (visTimer <= 0) {
      visTimer = 1;
      refreshVisuals();
    }
    refreshRacers();
    trackRivalSpeeds(dt); // r3 I3: owner speed for AI projectiles
    iframes = Math.max(0, iframes - dt);
    for (let i = 0; i < nR; i++) {
      if (rivalIfr[i]! > 0) rivalIfr[i] = rivalIfr[i]! - dt;
      if (aiShield[i]! > 0) aiShield[i] = Math.max(0, aiShield[i]! - dt);
      if (aiStar[i]! > 0 && Math.random() < 0.5) {
        _v.copy(racerPos(i));
        _v.x += (Math.random() - 0.5) * 1.4;
        _v.y += 0.4 + Math.random() * 0.8;
        _v.z += (Math.random() - 0.5) * 1.4;
        emit(_v, 1, Math.random() < 0.5 ? 0xffe27a : 0xffffff, 0xffa020, 1.2, 0.4, 0.3, 0.3, 0);
      }
      const b = rivalBubbles[i];
      if (b) {
        b.visible = aiShield[i]! > 0;
        if (b.visible) {
          b.position.copy(racerPos(i)).y += 0.25 * shipLen;
          const blinkOut = aiShield[i]! < 1.5 && Math.sin(time * 30) < 0;
          b.scale.setScalar(shipLen * (1 + 0.04 * Math.sin(time * 6 + i)) * (blinkOut ? 0.97 : 1));
        }
      }
    }
    if (pendingBoostLeft > 0) {
      pendingBoostLeft -= dt;
      if (spinT < 0 && opts.requestBoost?.(pendingBoostSec, pendingBoostBadge))
        pendingBoostLeft = 0;
    }
    updateRoulette(dt);
    updateSpin(dt);
    updatePlayerBark(dt);
    updateRivalFx(dt);
    updateProjectiles(dt);
    updateHazards(dt);
    updateAi(dt);
    updateCoins(dt);
    updateShards(dt);
    updateRings(dt);
    updateShocks(dt);
    updateSheets(dt);
    updateOrbit(dt);
    updateHeld(dt);

    if (shieldT > 0) {
      shieldT -= dt;
      if (shieldT <= 0) setShield(0);
    }
    if (starT > 0) {
      starT -= dt;
      if (Math.random() < 0.6) {
        _v.copy(shipGroup.position);
        _v.x += (Math.random() - 0.5) * 1.4;
        _v.y += 0.4 + Math.random() * 0.8;
        _v.z += (Math.random() - 0.5) * 1.4;
        emit(_v, 1, Math.random() < 0.5 ? 0xffe27a : 0xffffff, 0xffa020, 1.2, 0.4, 0.3, 0.3, 0);
      }
      // star ram: touching rivals spins them (shielded rivals block it)
      for (let i = 0; i < nR; i++) {
        if (roadD2(tOf(-1), latOf(-1), tOf(i), latOf(i)) < 4 * ITEM_HIT_RADIUS * ITEM_HIT_RADIUS && (rivalFx[i]?.flipT ?? -1) < 0)
          hitRacer(i, "star", -1);
      }
    }
    for (const [id, cd] of [...hunterCd]) {
      const next = cd - dt;
      if (next <= 0) hunterCd.delete(id);
      else hunterCd.set(id, next);
    }
    if (flareCd > 0) flareCd = Math.max(0, flareCd - dt);
    for (let i = 0; i < nR; i++) {
      if ((aiStar[i] ?? 0) <= 0) continue;
      for (let j = -1; j < nR; j++) {
        if (j === i) continue;
        if (j >= 0 && (rivalFx[j]?.flipT ?? -1) >= 0) continue;
        if (roadD2(tOf(i), latOf(i), tOf(j), latOf(j)) < 4 * ITEM_HIT_RADIUS * ITEM_HIT_RADIUS) hitRacer(j, "star", i);
      }
    }
    const haloOn = starT > 0 || (DRAW_FALLBACK_SHIELD && shieldT > 0);
    halo.visible = haloOn;
    if (haloOn) {
      halo.position.copy(shipGroup.position).y += 0.3 * shipLen;
      const pulse = 0.5 + 0.5 * Math.sin(time * (starT > 0 ? 18 : 5));
      if (starT > 0) {
        haloMat.color.setHSL(0.115 + 0.03 * pulse, 1, 0.6);
        haloMat.opacity = 0.4 + 0.25 * pulse;
        halo.scale.setScalar((1.6 + pulse * 0.2) * shipLen);
      } else {
        haloMat.color.setHex(0x7ef0ff);
        haloMat.opacity = 0.18 + 0.1 * pulse * (shieldT < 1.5 ? (Math.sin(time * 30) > 0 ? 1 : 0.2) : 1);
        halo.scale.setScalar(1.4 * shipLen);
      }
    }
    updateMagnet(dt);
    updatePulls(dt);
    fx3.update(dt);
    updateSparks(dt);
    updateParticles(dt);

    // DOM fades
    if (flashT > 0) {
      flashT = Math.max(0, flashT - dt);
      flash.style.opacity = `${(flashT / flashDur).toFixed(3)}`;
    }
    if (toastT > 0) {
      toastT = Math.max(0, toastT - dt);
      toast.style.opacity = toastT > 0.08 ? "1" : `${(toastT / 0.08).toFixed(3)}`;
    }
  };

  const handle: SpikeItemsHandle = {
    update,
    triggerSpinout: (reason) => doSpinout(reason, reason ? "mine" : ""),
    onCoinCollected: coinBurst,
    onBoxCollected: boxBurst,
    useItem: doUse,
    giveItem,
    startRoulette,
    getItemSlot: () => slotSnap,
    notifyRivalItem: (i) => {
      if (opts.isNet?.(i)) return; // it rolls on its own machine
      refreshRacers();
      aiRollAndUse(i);
    },
    setPlaceOverride: (p) => {
      placeOverride = p;
    },
    clearItem: (alsoBuffs) => {
      item = null;
      charges = 0;
      rolling = false;
      if (alsoBuffs) {
        setShield(0);
        starT = 0;
        iframes = 0;
      }
      publishSlot();
    },
    crackShield: () => {
      const at = _v.copy(shipGroup.position);
      at.y += 0.4 * shipLen;
      if (starT > 0) {
        sparkBurst(at, 10, 0xffe27a, 0xffffff, 6);
        return true;
      }
      if (shieldT <= 0) return false;
      setShield(0);
      shieldPopFx(at, shipGroup);
      say("Shield cracked", "#7ef0ff", 0.9);
      return true;
    },
    shielding: () => shieldT > 0,
    stats: () => ({ ...stats }),
    aheadPoint: (m, yOff = 0.8) => {
      const tt = playerT() + m / L;
      const out = roadPoint(tt, opts.getPlayer().lateral, new THREE.Vector3());
      out.y += yOff;
      return out;
    },
    aiUse: (owner, id, victim) => {
      refreshRacers();
      return aiUse(owner, id, victim);
    },
    sling: (sec) => {
      wrap(-1, "sling", sec);
      ring(shipAt(0.1), 0x9fe8ff, 0.6, 4, 0.45, shipGroup);
    },
    guard: (sec) => { if (shieldT < sec) setShield(sec); },
    tell: (text, colour = "#ffd23a") => say(text, colour, 1.1),
    bumpFx: (at, go, power) => {
      fx3.puff(at, go, 0.25, 0.9 + power * 1.1, 0.16, power > 0.8 ? "gold" : "electric", 2);
      if (power > 0.45) fx3.bits(at, Math.round(3 + power * 6), 3 + power * 2, 0xffe27a, go, 0.13);
      if (power > 0.45) for (let i = 0; i < 3; i++) fx3.puff(at, _v2.copy(go).multiplyScalar(0.8).setY(0.8), 0.18, 0.5, 0.2, "gold", 1, i * 0.05);
      if (power > 1.25) fx3.pop("BUMP!", shipGroup);
    },
    wake: (from, pull, full) => fx3.wake(from, shipGroup.position, pull, full),
    netUse: (owner, id, victim) => {
      refreshRacers();
      fromNet = true;
      try {
        if (id === "hunter") hunterCd.set(owner, 0);
        if (id === "flare") flareCd = 0;
        if (!aiUse(owner, id, victim >= -1 ? victim : undefined, true) && id !== "hunter") aiSpeedFx(owner, 0xffffff);
      } finally {
        fromNet = false;
      }
    },
    netFlags: (i, spin, shield, star) => {
      const r = rivals()[i];
      if (!r) return;
      if (spin && !netSpun[i]) spinRival(i, r, netKind[i] ?? "bone");
      netSpun[i] = spin;
      aiShield[i] = shield ? Math.max(aiShield[i] ?? 0, 0.4) : 0;
      aiStar[i] = star ? Math.max(aiStar[i] ?? 0, 0.4) : 0;
    },
    myFlags: () => ({ spin: spinT >= 0, shield: shieldT > 0, star: starT > 0 }),
    aiFlags: (i) => ({ spin: (rivalFx[i]?.flipT ?? -1) >= 0, shield: (aiShield[i] ?? 0) > 0, star: (aiStar[i] ?? 0) > 0 }),
    setAiItems: (on) => {
      aiEnabled = on;
    },
    setRivalShield: (i, sec) => {
      if (i >= 0 && i < MAX_RACERS - 1) aiShield[i] = Math.max(0, sec);
    },
    aiGive: (i, id) => {
      refreshRacers();
      return aiGive(i, id);
    },
    aiLog: () => aiLog.map((e) => ({ ...e })),
    surfaceCheck: () => {
      const out: { kind: string; t: number; lat: number; dy: number; tilt: number }[] = [];
      const hov = 0.55 + 0.2 * shipLen;
      const r3 = (x: number) => +x.toFixed(3);
      for (const h of hazards) {
        if (!h.alive) continue;
        const sf = surfAt(h.t, h.lat);
        const n = sf.normal;
        // anchor on the road + mesh normal = road normal
        out.push({ kind: h.kind, t: r3(h.t), lat: r3(h.lat), dy: r3(h.pos.y - sf.y), tilt: r3((Math.acos(Math.min(1, n.y)) * 180) / Math.PI) });
        _v.set(0, 1, 0).applyQuaternion(h.obj.quaternion);
        out.push({ kind: `${h.kind}-meshUpVsNormal`, t: r3(h.t), lat: r3(h.lat), dy: r3(_v.distanceTo(n)), tilt: 0 });
      }
      for (const p of projectiles) {
        if (!p.alive) continue;
        const rc = projectRoad(p.pos, p.hint);
        out.push({ kind: p.kind, t: r3(rc.t), lat: r3(rc.lat), dy: r3(p.pos.y - surfAt(rc.t, rc.lat).y - hov), tilt: 0 });
      }
      for (const r of rings) {
        if (!r.alive || r.mesh.userData.rt == null) continue;
        const rc = projectRoad(r.mesh.position);
        out.push({ kind: "ring-fx", t: r3(rc.t), lat: r3(rc.lat), dy: r3(r.mesh.position.y - surfAt(rc.t, rc.lat).y - FX_LIFT), tilt: 0 });
      }
      for (const sh of shocks) {
        if (!sh.alive || sh.mesh.userData.rt == null) continue;
        const rc = projectRoad(sh.mesh.position);
        out.push({ kind: "shock-fx", t: r3(rc.t), lat: r3(rc.lat), dy: r3(sh.mesh.position.y - surfAt(rc.t, rc.lat).y - FX_LIFT), tilt: 0 });
      }
      for (const b of orbitBones) {
        if (!b.visible) continue;
        const bt = (b.userData.rt as number) ?? 0;
        const bl = (b.userData.rlat as number) ?? 0;
        out.push({ kind: "orbit-bone", t: r3(bt), lat: r3(bl), dy: r3(b.position.y - surfAt(bt, bl).y - hov), tilt: 0 });
      }
      return out;
    },
    aiState: () => ({
      speed: Array.from({ length: nR }, (_, i) => +rivalSpeed(i).toFixed(2)),
      star: Array.from({ length: nR }, (_, i) => +aiStar[i]!.toFixed(2)),
      held: Array.from({ length: nR }, (_, i) => aiHeld[i] ?? null),
      hookBoostRival: !!hook("boostRival"),
    }),
    racers: () => {
      refreshRacers();
      const out = [];
      for (let r = -1; r < nR; r++)
        out.push({
          idx: r,
          name: racerName(r),
          t: +tOf(r).toFixed(4),
          lat: +latOf(r).toFixed(3),
          gap: +gapR(-1, r).toFixed(2),
          shield: isShieldedR(r),
          bark: r < 0 ? Math.max(0, playerBarkT) : Math.max(0, rivalFx[r]?.barkT ?? 0),
          vis: (() => {
            const o = r < 0 ? playerVisual : (rivalVis[r] ?? null);
            return o ? { name: o.name, rotY: +o.rotation.y.toFixed(3), scaleX: +o.scale.x.toFixed(3) } : null;
          })(),
        });
      return out;
    },
    events: () => events.slice(),
    state: () => ({
      shipLen: +shipLen.toFixed(3),
      projectiles: projectiles
        .filter((p) => p.alive)
        .map((p) => ({ kind: p.kind, owner: p.owner, target: p.target, x: +p.pos.x.toFixed(2), y: +p.pos.y.toFixed(2), z: +p.pos.z.toFixed(2) })),
      hazards: hazards.filter((h) => h.alive).map((h) => ({ kind: h.kind, owner: h.owner, x: +h.pos.x.toFixed(2), y: +h.pos.y.toFixed(3), z: +h.pos.z.toFixed(2), t: +h.t.toFixed(5), lat: +h.lat.toFixed(3) })),
      magnet: { on: magnetT > 0, target: magnetTarget },
      orbitBones: orbitBones.filter((b) => b.visible).length,
      shield: shieldT > 0,
    }),
    dispose: () => {
      if (disposedFlag) return;
      disposedFlag = true;
      if (spinT >= 0) {
        spinT = -1;
        endSpinVisual();
        for (const cb of spinListeners) cb("end", K.SPIN_DURATION);
        hook("onPlayerSpin")?.("end", K.SPIN_DURATION); // r3 I1
      }
      if (playerBarkObj) layerRot(playerBarkObj, "z", playerBarkLayer, 0);
      setShield(0);
      for (const fx of rivalFx) {
        if (fx?.target && fx.flipT >= 0) {
          if (fx.yaw) layerRot(fx.target, "y", fx.spinLayer, 0);
          else fx.target.scale.x = fx.baseScaleX;
        }
        if (fx?.barkTarget && fx.barkT > 0) layerRot(fx.barkTarget, "z", fx.barkLayer, 0);
      }
      document.removeEventListener("keydown", onKey, true);
      slotEl.removeEventListener("pointerdown", onSlotTap);
      flash.remove();
      toast.remove();
      slotEl.remove();
      scene.remove(root);
      sparkMesh.dispose();
      for (const d of disposables) d.dispose();
      disposables.length = 0;
      item = null;
      rolling = false;
      slotSnap = { item: null, rolling: false };
      for (const cb of slotListeners) cb(slotSnap);
      if (active === handle) active = null;
      if (
        import.meta.env?.DEV &&
        (window as unknown as { __spikeItems?: unknown }).__spikeItems === handle
      ) {
        delete (window as unknown as { __spikeItems?: unknown }).__spikeItems;
      }
    },
  };
  active = handle;
  if (import.meta.env?.DEV) {
    const w = window as unknown as {
      __spikeItems?: SpikeItemsHandle;
      __spikeItemsApi?: unknown;
    };
    w.__spikeItems = handle;
    (handle as unknown as { __fx: () => typeof fx3 }).__fx = () => fx3;
    w.__spikeItemsApi = {
      onSpinout,
      spinoutProgress,
      isSpinningOut,
      getItemSlot,
      onItemSlot,
      onCoinsDropped,
      onShield,
      isShielded,
    };
  }
  return handle;
}


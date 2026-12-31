import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as Sfx from "./audio";
import { SPEED_CLASSES, topSpeedFor } from "./spikeClass";
import type { RaceNet } from "./online/session";
import { governor, type Level, LOOKS, startLevel } from "./quality";
import type { ItemId } from "./types";
import { buildKenneyTrack, applyKenneyRoadTexture } from "./buildKenneyTrack";
import { surfaceAtOf, frameAtOf, newSurfaceSample, newTrackFrame, courseFor } from "./spikeCourses"; // R3 T1 surface API (Track Mesh)
import { createCine } from "./spikeCine";
import { createGhost } from "./spikeGhost";
import { clearRiders, stepRiders } from "./spikeRiders";
import { createRivalField, gridSlot, dealGridSlots, RIVAL_KNOBS, type RivalDifficulty, type RivalField } from "./spikeRivals";
import {
  DRIFT_CHARGE_PINK,
  DRIFT_MT_PINK,
  DRIFT_MT_MULT_PINK,
  DRIFT_MT_PINK_BADGE,
  PINK_SPARK,
  applyOffroad,
  offroadDistance,
  createRoadHalfWidthAt, // Drive Feel r1: per-position road half-width adapter
  driftEdgeSteerMul,
  STEER_PAST_EDGE,
  WALL_PAST_EDGE,
  SHOULDER_WALL_PAST_EDGE,
  ROAD_HALF_WIDTH,
  createRocketStart,
  createCountdownAdapter,
  emitMiniTurbo,
  onMiniTurbo, // Arcade HUD final b: tiered MT popup
  FREE_DRIVE_KNOBS, // Drive Feel R3 D1–D4: free-heading kart knobs
  freeYawMax,
  emitWallHit,
} from "./spikeFeelExtras";
import { courseFromPack, isPackTheme, type PackHole } from "./spikePackCourses";
import { mountPackMech } from "./spikePackMech";
import { pickedRacer, statEffects } from "./front/roster";
import { feat, FLAMES, newRace, onMission, raceBuild, raceDone, rewardName, tuningOf } from "./garage";
import { speedClass } from "./spikeClass";
import { mountTrackMap } from "./spikeMap";
import { getShipBounds, PLAYER_SHIP_ID } from "./spikeShips"; // R3 R1 hull bounds (Rocket Ships)
import { onWallHit } from "./spikeFeelExtras"; // Exhaust FX R3: D3 wall-hit sparks
import { createExhaustR3, createSurfaceLeveller, leanFromBank, onShipContact, shipDims, type ShipContactEvent } from "./spikeExhaustR3"; // Exhaust FX R3 (E1–E3)
import { configureTrackEdge, createSpikeTrack, trackEdgeInfo, type TrackEdgeInfo } from "./spikeTrack"; // Track Mesh: lap loop / respawn / shadows / dash / landmarks
// Spike Art FX: pickups / speed lines / offroad ground (hooks marked "Spike Art FX")
import { createPickups } from "./spikePickups";
import { createSpeedFx } from "./spikeSpeedFx";
import { createOffroad } from "./spikeOffroad";
import { buildCourseDecor, type CourseDecor } from "./spikeDecor3d";
import { buildPackDecor } from "./spikePackDecor";
import { startZoneMoves, loadSlimGlb, capTexture, isPhoneDevice, releaseBoardGpu, boardLandmarksUrl } from "./spikeRacerBoards";
import { createWorldLook, WORLDS, type WorldLook } from "./spikeWorlds";
import { onCoinsDropped } from "./spikeItems"; // Arcade HUD final: coin count = pickups − dropped
import { coinTargetFor, createSpikeRace, type SpikeRace } from "./spikeRace"; // Arcade HUD final: mode rules + results
import { createSpikeRaceHud, type SpikeRaceHud } from "./spikeHud"; // Arcade HUD final: race chrome
import { createSpikeTouchControls } from "./spikeTouchControls"; // [mobile-thumb r3c]
import { createSpikeItems, onItemSlot, isShielded } from "./spikeItems"; // Item Juice: bursts, spin-out, roulette + items
import { buildPlayerShip, disposeSpikeShips, PLAYER_HARDPOINTS, RIVAL_MOUNT_Y, GLB_RIVAL_IDS, GLB_SHIP_NAMES, GLB_SHIP_SPECS, glbShipUrl, mountRivalGlb, takeGlbEmpties, attachRiderGlb, shipLift, type GlbShipId } from "./spikeShips"; // [meshy-riders] attachRiderGlb // Rocket Ships: 3D player + rival models; [drive-feel glb] GLB roster
/** Rocket Ships: true = 3D ship models (spikeShips.ts); false = legacy procedural hull + PNG rival billboards. */
const SPIKE_SHIPS_3D = true; // Rocket Ships
/** Rocket Ships: spikeRivals boost-glow sprite. false = hidden (Exhaust FX instanced plumes replace it); true = restore it behind the 3D stern. */
const RIVAL_BOOST_GLOW = false; // Rocket Ships

export type Spike3dHandle = {
  dispose: () => void;
  /** Drive Feel rivals v1: race position / slipstream / pickup hooks. */
  rivals?: RivalField;
};

/** Final HUD pass — Spike race modes. "free" = legacy preview drive (no race state). */
export type SpikeMode = "free" | "gp" | "trial" | "coins";

export type SpikeRacerResult = {
  id: string;
  name: string;
  place: number;
  /** Finish time (s). Coin Hunt: session length. */
  time: number;
  coins: number;
  isPlayer: boolean;
  finished: boolean;
};

export type SpikeResult = {
  mode: Exclude<SpikeMode, "free">;
  theme: ThemeId;
  themeLabel: string;
  laps: number;
  time: number;
  lapSplits: number[];
  bestLap: number | null;
  place: number;
  field: number;
  coins: number;
  coinTarget: number;
  targetHit: boolean;
  racers: SpikeRacerResult[];
};

export type SpikeOptions = {
  mode?: SpikeMode;
  theme?: ThemeId;
  laps?: number;
  playerName?: string;
  /** Small caption on the POS plate, e.g. "Cup 2/3". */
  cupLabel?: string;
  /** Drive Feel r1: rival AI precision (never speed). Default "normal". */
  aiDifficulty?: "easy" | "normal" | "hard";
  /** [drive-feel autodrift] Hold a full turn → automatic drift. Default: on for touch / coarse-pointer devices, off for keyboard. */
  autoDrift?: boolean;
  onFinish?: (r: SpikeResult) => void;
  onRestart?: () => void;
  onExit?: () => void;
  /** Loading screen. Fired as the road, ship, and nearby city come in. */
  onProgress?: (p: { ratio: number; label: string; error?: string }) => void;
  /** Online race: other people drive some of the rivals. */
  net?: RaceNet;
  /** Fired once the countdown is allowed to start. */
  onReady?: () => void;
};

/** Art-direction palettes (color fallbacks if textures fail). */
const HIGHWAY = {
  bg: 0x142848,
  skyTop: 0x3a6ecc,
  skyMid: 0x1a3868,
  skyBot: 0x0a1428,
  ion: 0x4de8ff,
};
const OLYMPUS = {
  bg: 0x2a1040,
  skyTop: 0x8a40a8,
  skyMid: 0x3a1848,
  skyBot: 0x140818,
  ridge: 0x4a2038,
};
const BELT = {
  bg: 0x101848,
  skyTop: 0x5040c0,
  skyMid: 0x1a2460,
  skyBot: 0x06081a,
};

export type ThemeId =
  | "highway" | "olympus" | "belt"
  | "comet" | "saturn" | "io"
  | "station" | "europa" | "starbridge" | "valles" | "tranquility"
  | "ceres" | "hyperlane" | "vesta" | "horizon";

const THEMES: Record<
  ThemeId,
  { label: string; sky: string; road: string; bg: number; key: string }
> = {
  highway: {
    label: "Highway",
    sky: "/spike/01_sky_highway.png",
    road: "/spike/04_road_highway.png",
    bg: HIGHWAY.bg,
    key: "H",
  },
  olympus: {
    label: "Olympus",
    sky: "/spike/02_sky_olympus.png",
    road: "/spike/05_road_olympus.png",
    bg: OLYMPUS.bg,
    key: "O",
  },
  belt: {
    label: "Neon Belt",
    sky: "/spike/03_sky_neon_belt.png",
    road: "/spike/06_road_neon_belt.png",
    bg: BELT.bg,
    key: "B",
  },
  comet: {
    label: "Comet",
    sky: "/tracks/comet/sky.png",
    road: "/tracks/comet/road.png",
    bg: 0x07051a,
    key: "C",
  },
  saturn: {
    label: "Saturn",
    sky: "/tracks/saturn/sky.png",
    road: "/tracks/saturn/road.png",
    bg: 0x120818,
    key: "S",
  },
  io: {
    label: "Io",
    sky: "/tracks/io/sky.png",
    road: "/tracks/io/road.png",
    bg: 0x1a0a08,
    key: "I",
  },
  station: { label: "Station", sky: "/tracks/station/sky.png", road: "/tracks/station/road.png", bg: 0x061018, key: "T" },
  europa: { label: "Europa", sky: "/tracks/europa/sky.png", road: "/tracks/europa/road.png", bg: 0x071420, key: "E" },
  starbridge: { label: "Starbridge", sky: "/tracks/starbridge/sky.png", road: "/tracks/starbridge/road.png", bg: 0x100818, key: "R" },
  valles: { label: "Valles", sky: "/tracks/valles/sky.png", road: "/tracks/valles/road.png", bg: 0x1a0c08, key: "V" },
  tranquility: { label: "Tranquility", sky: "/tracks/tranquility/sky.png", road: "/tracks/tranquility/road.png", bg: 0x081018, key: "Q" },
  ceres: { label: "Ceres", sky: "/tracks/ceres/sky.png", road: "/tracks/ceres/road.png", bg: 0x14110c, key: "K" },
  hyperlane: { label: "Hyperlane", sky: "/tracks/hyperlane/sky.png", road: "/tracks/hyperlane/road.png", bg: 0x080818, key: "Y" },
  vesta: { label: "Vesta", sky: "/tracks/vesta/sky.png", road: "/tracks/vesta/road.png", bg: 0x140c10, key: "U" },
  horizon: { label: "Horizon", sky: "/tracks/horizon/sky.png", road: "/tracks/horizon/road.png", bg: 0x0c0614, key: "Z" },
};

const THEME_ORDER: ThemeId[] = [
  "station", "io", "europa", "tranquility", "valles", "saturn",
  "hyperlane", "horizon", "starbridge", "ceres", "comet", "vesta",
];
/** Pickups and the off-road band only know the original three palettes. */
const artTheme = (id: ThemeId): "highway" | "olympus" | "belt" => {
  if (id === "olympus" || id === "saturn" || id === "valles" || id === "vesta") return "olympus";
  if (id === "belt" || id === "comet" || id === "europa" || id === "starbridge" || id === "tranquility" || id === "hyperlane" || id === "horizon") return "belt";
  return "highway";
};

/** AI rival roster. Eight named GLBs. A failed model is a load error, not a stand-in. */
const RACER_IDS = GLB_RIVAL_IDS;
/** Player = live /sprites/ship-dogelon.png ONLY (Unity likeness lock). */
const SHIP_URL = "/sprites/ship-dogelon.png";
/** Hangar Dogelon files. A failed GLB is a load error, not a billboard. */
const PLAYER_SHIP_DEFAULT = { rocket: "/glb/ship-dogelon-rocket.glb?v=rocket1", v3: "/glb/ship-dogelon-rocket-v3.glb?v=1", old: "/glb/ship-dogelon-rocket-old.glb?v=1", bikeA: "/glb/ship-dogelon.glb?v=r2", png: SHIP_URL } as const; // [drive-feel meshy] r3 = Meshy hero; v3/old hangar picks

/** Drive Feel v1 on Pass A tick (world units along curve). Pace: 38 → 42 m/s. */
/** Top speed in m/s. Set from the speed class as each race starts. */
let MAX_SPEED = 42;
const ACCEL = 24;
const BRAKE = 38;
const REVERSE_MAX = 8;
const COAST_DRAG = 7;
const STEER_RATE = 4.6;
const LATERAL_MAX = 1.08;
/** Drive Feel step: effective steering limit (hard clamp). Was LATERAL_MAX·1.12 ≈ ±1.21, now past the ~2.03 road edge. */
const LATERAL_LIMIT = 2.3;
/** Soft wall (lerp-back + wall bump) keeps the old 1.12 overshoot ratio: 2.3 / 1.12 ≈ 2.054. */
const LATERAL_WALL = LATERAL_LIMIT / 1.12;
const LATERAL_SPRING = 1.25;
const BOOST_MULT = 1.25; // +25% over cruise — a clear surge, not a rocket (was 1.75)
const BOOST_DURATION = 0.95;
const BOOST_COOLDOWN = 1.8; // locked
const BOOST_BLEND_IN_S = 0.16; // smooth cap ramp in
const BOOST_BLEND_OUT_S = 0.28; // smooth cap ramp out, no rundown jolt
const BUMP_PUNCH = 0.62;
const BUMP_DECAY = 9.5;
const BUMP_COOLDOWN = 0.32;
const BUMP_SPEED_MUL = 0.86;
const BUMP_LAT_MUL = 0.78;
const CAM_BACK = 5.7;
const CAM_HEIGHT = 2.75;
const CAM_LOOK = 5.5;
const CAM_LOOK_Y = 1.25; // [drive-feel meshy] was 1.1; Meshy hero top ≈1.25 m world
const CAM_FOLLOW = 20;
const CAM_BOOST_FOLLOW = 16;
const CAM_FOV = 66;
const CAM_BOOST_FOV = 73; // legacy rail only; free-drive uses CAM_BOOST_FOV_KICK
const BANK_LAT = 0.18;
const BANK_STEER = 0.06;
// Drive Feel MK-bar v2 — rubber / drift / mini-turbo (preview)
const RUBBER_GRIP = 0.72;
const RUBBER_SLIP = 0.38;
const WEIGHT_BANK = 0.24;
/** Drive Feel r1 task 8: hull bank never exceeds this (rad); old max at the 2.3 limit was 0.61 (drift). */
const BANK_MAX_RAD = 0.5;
/** r1 task 11: coins may spread to this fraction of the LOCAL half-width (passed as Spike Art lateralMaxAt; no single lateralMax cap on variable courses). */
const COIN_LAT_FRAC = 0.6;
const DRIFT_MIN_SPEED = 10;
const DRIFT_STEER_MUL = 1.35;
const DRIFT_SPEED_DRAG = 3.2;
const DRIFT_CHARGE_BLUE = 0.55;
const DRIFT_CHARGE_ORANGE = 1.15;
const DRIFT_MT_BLUE = 0.55;
const DRIFT_MT_ORANGE = 0.95;
const DRIFT_MT_MULT_BLUE = 1.15; // +15% — still below the orange / coin boost
const DRIFT_MT_MULT_ORANGE = 1.25; // matches BOOST_MULT
const TRACK_RADIUS = 1.35;

/**
 * Preview-only Three.js driveable chase-cam spike. Does not touch Mode-7 / createRally.
 * Art: skydome 01–03, Kenney road + asphalt 04–06, cropped props 07–10,
 * player = Lock A procedural hero (plump egg-capsule, gold nose, X-fins, stacked
 * vertical nozzles) + Exhaust FX plumes; AI rivals stay /spike/racers billboards.
 * H/O/B theme. Pass A tick + Drive Feel v1 + Track Mesh. Touch pads thickened.
 * Drive Feel MK-bar v2: Shift drift hold + release mini-turbo, rubber grip/slip,
 * WEIGHT_BANK while drifting; Space short-hop boost. Engine-rev only (no whoosh).
 */
export function startSpike3d(container: HTMLElement, opts: SpikeOptions = {}): Spike3dHandle {
  const net = opts.net ?? null;
  MAX_SPEED = net ? SPEED_CLASSES.find((c) => c.id === net.cls)?.mps ?? 36 : topSpeedFor(opts.mode);
  const raceToken = {};
  (container as HTMLElement & { __spikeRace?: object }).__spikeRace = raceToken;
  let endRace: () => void = () => {};
  // Arcade HUD final: menu-selected mode ("free" = legacy preview drive, no race chrome).
  // Arcade HUD final b: default to a real race (GP) so no caller lands in the legacy free-drive
  // layout (Track Mesh lap plate + Item Juice TEMP slot overlapped there). "free" must be explicit.
  const spikeMode: SpikeMode = opts.mode ?? "gp";
  const raceMode = spikeMode === "free" ? null : spikeMode;
  /** The rocket the player built, or null when they fly their racer's own. */
  const own = raceBuild();
  const tune = tuningOf(pickedRacer(), own);
  const tally = { hits: 0, spins: 0, coins: 0, wasLast: false };
  newRace();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(HIGHWAY.bg);

  const camera = new THREE.PerspectiveCamera(CAM_FOV, 1, 0.1, 2000);
  let lastFov = CAM_FOV;
  let softwareGL = false;
  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    alpha: false,
    // Laptops with two graphics chips use the weak one unless asked.
    powerPreference: "high-performance",
  });
  renderer.debug.checkShaderErrors = import.meta.env.DEV; // sync info-log checks stall the tab for seconds on race load
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(1);
  {
    const gl = renderer.getContext();
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const gpuName = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) || "") : "";
    softwareGL = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpuName);
  }
  const gfx = startLevel();
  const pace = governor(gfx.lvl, gfx.fixed || isPhoneDevice(), (l: Level) => { gfx.lvl = l; look?.setLevel(l); onResize(); });
  const _bakeV = new THREE.Vector3();
  const _bakeA = new THREE.Vector3();
  const _bakeT = new THREE.Vector3();
  const _bakeM = new THREE.Matrix4();
  const bakeSkinned = (skinned: THREE.SkinnedMesh) => {
    const parent = skinned.parent;
    const pos = skinned.geometry?.attributes?.position as THREE.BufferAttribute | undefined;
    const skinIndex = skinned.geometry?.attributes?.skinIndex as THREE.BufferAttribute | undefined;
    const skinWeight = skinned.geometry?.attributes?.skinWeight as THREE.BufferAttribute | undefined;
    if (!parent || !pos || !skinIndex || !skinWeight) return;
    skinned.updateWorldMatrix(true, true);
    skinned.skeleton.update();
    const bones = skinned.skeleton.boneMatrices;
    const bind = skinned.bindMatrix;
    const bindInv = skinned.bindMatrixInverse;
    const geo = skinned.geometry.clone();
    const out = (geo.attributes.position as THREE.BufferAttribute).array as Float32Array;
    for (let i = 0; i < pos.count; i++) {
      _bakeV.fromBufferAttribute(pos, i).applyMatrix4(bind);
      _bakeA.set(0, 0, 0);
      const weights = [skinWeight.getX(i), skinWeight.getY(i), skinWeight.getZ(i), skinWeight.getW(i)];
      const indices = [skinIndex.getX(i), skinIndex.getY(i), skinIndex.getZ(i), skinIndex.getW(i)];
      for (let k = 0; k < 4; k++) {
        const w = weights[k]!;
        if (!w) continue;
        _bakeM.fromArray(bones, indices[k]! * 16);
        _bakeA.add(_bakeT.copy(_bakeV).applyMatrix4(_bakeM).multiplyScalar(w));
      }
      _bakeA.applyMatrix4(bindInv);
      const o = i * 3;
      out[o] = _bakeA.x;
      out[o + 1] = _bakeA.y;
      out[o + 2] = _bakeA.z;
    }
    (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    geo.deleteAttribute("skinIndex");
    geo.deleteAttribute("skinWeight");
    geo.computeVertexNormals();
    const baked = new THREE.Mesh(geo, skinned.material);
    baked.name = skinned.name;
    baked.position.copy(skinned.position);
    baked.quaternion.copy(skinned.quaternion);
    baked.scale.copy(skinned.scale);
    baked.frustumCulled = false;
    parent.add(baked);
    parent.remove(skinned);
  };
  const simplifyMaterials = (root: THREE.Object3D) => {
    if (!softwareGL) return;
    const skins: THREE.SkinnedMesh[] = [];
    root.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) skins.push(o as THREE.SkinnedMesh);
    });
    for (const s of skins) bakeSkinned(s);
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.material) return;
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      let changed = false;
      const next = list.map((m) => {
        const std = m as THREE.MeshStandardMaterial;
        if (!std?.isMeshStandardMaterial || std.userData.keep) return m;
        changed = true;
        const lambert = new THREE.MeshLambertMaterial({
          name: std.name,
          map: std.map ?? null,
          color: std.color ? std.color.clone() : 0xffffff,
          emissive: std.emissive ? std.emissive.clone() : 0x000000,
          emissiveMap: std.emissiveMap ?? null,
          emissiveIntensity: std.emissiveIntensity,
          transparent: std.transparent,
          opacity: std.opacity,
          alphaTest: std.alphaTest,
          side: std.side,
          depthWrite: std.depthWrite,
          depthTest: std.depthTest,
          vertexColors: std.vertexColors,
          fog: std.fog,
        });
        return lambert;
      });
      if (changed) mesh.material = Array.isArray(mesh.material) ? next : next[0]!;
    });
  };
  renderer.setSize(container.clientWidth || 1, container.clientHeight || 1);
  renderer.domElement.style.display = "block";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.position = "absolute";
  renderer.domElement.style.inset = "0";
  renderer.domElement.style.zIndex = "0";
  renderer.domElement.style.touchAction = "none";
  container.appendChild(renderer.domElement);
  const gpuBanner = document.createElement("div");
  const gpuBannerText = document.createElement("p");
  gpuBannerText.textContent = "This track ran out of graphics memory.";
  gpuBannerText.style.margin = "0 0 1rem";
  const gpuBack = document.createElement("button");
  gpuBack.type = "button";
  gpuBack.textContent = "Back to menu";
  Object.assign(gpuBack.style, {
    padding: "0.7rem 1.1rem",
    borderRadius: "6px",
    border: "3px solid #d08a32",
    background: "#1a1c26",
    color: "#fff6e4",
    fontWeight: "700",
    cursor: "pointer",
  } as CSSStyleDeclaration);
  gpuBack.addEventListener("click", () => container.dispatchEvent(new CustomEvent("spike3d-exit")));
  gpuBanner.append(gpuBannerText, gpuBack);
  Object.assign(gpuBanner.style, {
    position: "absolute",
    inset: "0",
    zIndex: "8",
    display: "none",
    placeItems: "center",
    alignContent: "center",
    gap: "0.5rem",
    padding: "2rem",
    background: "rgba(6, 8, 14, 0.92)",
    color: "#fff6e4",
    textAlign: "center",
    fontSize: "1.15rem",
    fontWeight: "700",
    letterSpacing: "0.02em",
  } as CSSStyleDeclaration);
  container.appendChild(gpuBanner);
  let gpuDead = false;
  let reportBootFailure: (why: unknown) => void = () => {};
  const onContextLost = (ev: Event) => {
    ev.preventDefault();
    gpuDead = true;
    gpuBanner.style.display = "grid";
    cancelAnimationFrame(raf);
    reportBootFailure("This track ran out of graphics memory.");
  };
  renderer.domElement.addEventListener("webglcontextlost", onContextLost);
  const onPressure = () => {
    gpuDead = true;
    gpuBanner.style.display = "grid";
    cancelAnimationFrame(raf);
  };
  window.addEventListener("spike-gpu-pressure", onPressure);

  // Input harden (Preview): focusable host/canvas so W/A/D/Shift/Space reach Spike
  // even when the overlay stole focus or automation clicks the canvas first.
  container.tabIndex = 0;
  container.style.outline = "none";
  renderer.domElement.tabIndex = 0;
  renderer.domElement.style.outline = "none";
  try {
    container.focus({ preventScroll: true });
  } catch {
    container.focus();
  }

  const loader = new THREE.TextureLoader();
  const gltfLoader = new GLTFLoader();
  // One GLB parse at a time. Nine Meshy ships at once blocked the main thread
  // through READY and the tab looked crashed.
  {
    const rawLoad = gltfLoader.load.bind(gltfLoader);
    const jobs: Array<() => void> = [];
    let busy = false;
    const pump = () => {
      if (busy || jobs.length === 0) return;
      busy = true;
      const job = jobs.shift()!;
      job();
    };
    gltfLoader.load = ((url, onLoad, onProgress, onError) => {
      jobs.push(() => {
        rawLoad(
          url,
          (gltf) => {
            try { onLoad(gltf); } finally { simplifyMaterials(scene); busy = false; setTimeout(pump, 0); }
          },
          onProgress,
          (err) => {
            try { onError?.(err); } finally { busy = false; setTimeout(pump, 0); }
          },
        );
      });
      pump();
    }) as typeof gltfLoader.load;
  }
  const ownedTextures: THREE.Texture[] = [];
  const trackOwned = (tex: THREE.Texture) => {
    ownedTextures.push(tex);
    return tex;
  };

  // --- procedural skydome fallback (kept; texture dome prefers on top) ---
  const skyGeo = new THREE.SphereGeometry(420, 48, 32);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      highwayNavy: { value: new THREE.Color(HIGHWAY.bg) },
      olympusTop: { value: new THREE.Color(OLYMPUS.skyTop) },
      olympusMid: { value: new THREE.Color(OLYMPUS.skyMid) },
      ionCyan: { value: new THREE.Color(HIGHWAY.ion) },
      ridgeColor: { value: new THREE.Color(OLYMPUS.ridge) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 highwayNavy;
      uniform vec3 olympusTop;
      uniform vec3 olympusMid;
      uniform vec3 ionCyan;
      uniform vec3 ridgeColor;
      varying vec3 vDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      void main() {
        float y = vDir.y;
        float elev = y * 0.5 + 0.5;
        vec3 col = mix(highwayNavy, olympusMid, smoothstep(0.05, 0.45, elev));
        col = mix(col, olympusTop, smoothstep(0.4, 1.0, elev));
        // horizon band so procedural never reads as void
        float hz = exp(-pow((elev - 0.48) * 10.0, 2.0));
        col += ionCyan * hz * 0.22;
        vec2 laneUv = vec2(atan(vDir.z, vDir.x) * 0.3183 + 0.5, elev);
        float stars = step(0.992, hash(floor(laneUv * vec2(48.0, 24.0))));
        stars *= smoothstep(0.25, 0.45, elev) * smoothstep(0.85, 0.55, elev);
        col += vec3(0.75, 0.8, 1.0) * stars * 0.35;
        float az = atan(vDir.z, vDir.x);
        float ion = 0.0;
        ion += exp(-pow((elev - 0.52) * 14.0, 2.0)) * exp(-pow(sin(az * 1.5 + 0.4) * 2.2, 2.0));
        ion += exp(-pow((elev - 0.62) * 18.0, 2.0)) * exp(-pow(sin(az * 2.1 - 1.1) * 2.8, 2.0)) * 0.6;
        col += ionCyan * ion * 0.07;
        float ridgeLine = 0.22
          + 0.04 * sin(az * 3.0)
          + 0.025 * sin(az * 7.0 + 1.3)
          + 0.015 * sin(az * 13.0 - 0.7);
        float ridge = 1.0 - smoothstep(ridgeLine - 0.012, ridgeLine + 0.008, elev);
        ridge *= step(elev, 0.38);
        col = mix(col, ridgeColor, ridge * 0.92);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skydomeProc = new THREE.Mesh(skyGeo, skyMat);
  skydomeProc.frustumCulled = false;
  skydomeProc.renderOrder = -1000;
  scene.add(skydomeProc);

  const skyTexGeo = new THREE.SphereGeometry(410, 64, 40);
  const skyTexMat = new THREE.MeshBasicMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    color: 0xffffff,
    transparent: false,
  });
  const skydomeTex = new THREE.Mesh(skyTexGeo, skyTexMat);
  skydomeTex.frustumCulled = false;
  skydomeTex.renderOrder = -999;
  skydomeTex.visible = false;
  scene.add(skydomeTex);

  const skyCache: Partial<Record<ThemeId, THREE.Texture>> = {};

  const applySkyTexture = (theme: ThemeId, tex: THREE.Texture) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    // Fill the entire view even if the mesh dome fails to read
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.needsUpdate = true;
    scene.background = tex;
    // Dome uses UV wrap of the same landscape painting (readable horizon band)
    const domeMap = tex.clone();
    domeMap.mapping = THREE.UVMapping;
    domeMap.colorSpace = THREE.SRGBColorSpace;
    domeMap.wrapS = THREE.RepeatWrapping;
    domeMap.wrapT = THREE.ClampToEdgeWrapping;
    domeMap.needsUpdate = true;
    if (skyTexMat.map && skyTexMat.map !== tex) skyTexMat.map.dispose();
    skyTexMat.map = domeMap;
    skyTexMat.needsUpdate = true;
    skydomeTex.visible = true;
    skydomeProc.visible = false;
  };

  const loadSky = (theme: ThemeId): Promise<void> => {
    if (WORLDS[theme]) return Promise.resolve(); // these worlds generate their own sky
    const cached = skyCache[theme];
    if (cached) {
      applySkyTexture(theme, cached);
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = window.setTimeout(() => finish(new Error("Sky texture failed to load")), 20000);
      const finish = (err: Error | null) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (err) reject(err);
        else resolve();
      };
      loader.load(
        THEMES[theme].sky,
        (tex) => {
          void capTexture(tex, isPhoneDevice() ? 1024 : 2048).then((capped) => {
            trackOwned(capped);
            skyCache[theme] = capped;
            applySkyTexture(theme, capped);
            finish(null);
          }).catch((err: unknown) => finish(err instanceof Error ? err : new Error("Sky texture failed to load")));
        },
        undefined,
        () => finish(new Error("Sky texture failed to load")),
      );
    });
  };

  scene.add(new THREE.AmbientLight(0xb7c4de, 0.9));
  scene.add(new THREE.HemisphereLight(0x9ec4ff, 0x3a2a22, 0.5));
  const sun = new THREE.DirectionalLight(0xffe6c8, 1.7);
  sun.position.set(40, 60, 20);
  scene.add(sun);

  // Closed course for this theme. Pack tracks (comet / saturn / io) come from the R4 JSON.
  const trackCurve = isPackTheme(opts.theme) ? courseFromPack(opts.theme) : courseFor(opts.theme ?? "highway");
  const trackLength = trackCurve.getLength();
  // Drive Feel r1: road half-width per lap position (Track Mesh halfWidthAt; 2.03 fallback = today).
  const roadW = createRoadHalfWidthAt(trackCurve);

  // Theme id hoisted so Kenney .then can loadRoad after group exists.
  let currentTheme: ThemeId = opts.theme ?? "highway";

  let kenneyTrack: THREE.Group | null = null;
  const roadCache: Partial<Record<ThemeId, THREE.Texture>> = {};

  const applyRoadTexture = (tex: THREE.Texture) => {
    if (!kenneyTrack) return;
    applyKenneyRoadTexture(kenneyTrack, tex);
  };

  const loadOneTex = (url: string) => new Promise<THREE.Texture>((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => finish(new Error(`Texture failed: ${url}`)), 20000);
    const finish = (err: Error | null, tex?: THREE.Texture) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (err || !tex) reject(err ?? new Error(`Texture failed: ${url}`));
      else resolve(tex);
    };
    loader.load(url, (tex) => {
      void capTexture(tex, isPhoneDevice() ? 512 : 1024).then((capped) => {
        trackOwned(capped);
        finish(null, capped);
      }).catch((err: unknown) => finish(err instanceof Error ? err : new Error(`Texture failed: ${url}`)));
    }, undefined, () => finish(new Error(`Texture failed: ${url}`)));
  });

  const loadRoad = (theme: ThemeId): Promise<void> => {
    if (isPackTheme(theme)) {
      if (!kenneyTrack) return Promise.resolve();
      const base = `/tracks/${theme}`;
      const paint = (name: string, url: string, across: number, along: number) => loadOneTex(url).then((tex) => {
        if (!kenneyTrack) throw new Error("Road mesh missing");
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = true;
        const mesh = kenneyTrack.getObjectByName(name) as THREE.Mesh | undefined;
        const mat = mesh?.material as THREE.MeshStandardMaterial | undefined;
        if (!mat) throw new Error(`Road piece missing: ${name}`);
        const lap = trackLength;
        const defAlong = name === "roadSurface" ? 4 : name === "roadCenter" ? 3 : 2;
        const defAcross = name === "roadSurface" ? 4 : 1;
        const n0 = Math.max(1, Math.round(lap / defAlong));
        const n1 = Math.max(1, Math.round(lap / along));
        tex.repeat.set(n1 / n0, name === "roadSurface" ? defAcross / across : 1);
        mat.map = tex;
        mat.color.setHex(0xffffff);
        if (name !== "roadSurface") mat.transparent = true;
        mat.needsUpdate = true;
      });
      return Promise.all([
        ...(WORLDS[theme] ? [] : [paint("roadSurface", `${base}/road.png`, 12, 12)]),
        paint("roadCurbs", `${base}/road_edge.png`, 2, 8),
        paint("roadCenter", `${base}/road_centre.png`, 0.5, 8),
      ]).then(() => undefined);
    }
    const cached = roadCache[theme];
    if (cached) {
      applyRoadTexture(cached);
      return Promise.resolve();
    }
    return loadOneTex(THEMES[theme].road).then((tex) => {
      roadCache[theme] = tex;
      applyRoadTexture(tex);
    });
  };

  // MK leap v1.1: denser samples, wider than ship (TRACK_RADIUS*3 ≈ 4.05),
  // overlap 1.15; texture applied AFTER group exists via loadRoad.
  let roadReady = false;
  let roadTexReady = false;
  let skyReady = false;
  let shipReady = false;
  let racersDone = 0;
  let racersTotal = 0;
  let boardDone = 0;
  let boardTotal = -1;
  let decorReady = false;
  let audioOk = false;
  let audioBootDone = 0;
  let audioBootTotal = 1;
  let bootReleased = false;
  let bootFailed = false;
  let releaseBoot: (() => void) | null = null;
  let bootTimer = 0;
  const failBoot = (why: unknown) => {
    if (bootFailed || bootReleased || disposed) return;
    bootFailed = true;
    window.clearInterval(bootTimer);
    const message = why instanceof Error ? why.message : typeof why === "string" ? why : "This race did not finish loading";
    opts.onProgress?.({ ratio: 0, label: "Failed", error: message });
  };
  reportBootFailure = failBoot;
  const pushBoot = () => {
    if (bootFailed || bootReleased) return;
    const boardKnown = boardTotal >= 0;
    const done = (roadReady ? 1 : 0) + (roadTexReady ? 1 : 0) + (skyReady ? 1 : 0) + (shipReady ? 1 : 0) + racersDone + (audioOk ? 1 : 0) + (boardKnown ? boardDone : 0) + (decorReady ? 1 : 0);
    const all = 6 + racersTotal + (boardKnown ? boardTotal : 0);
    const ratio = all > 0 ? Math.max(0, Math.min(0.99, done / all)) : 0;
    const label = !roadReady
      ? "Track"
      : !roadTexReady || !skyReady
        ? "Track"
        : !shipReady || racersDone < racersTotal
          ? "Racers"
          : !boardKnown || boardDone < boardTotal || !decorReady
            ? "City"
            : !audioOk
              ? "Music"
              : "Ready";
    const assetsReady = roadReady && roadTexReady && skyReady && shipReady && racersDone >= racersTotal && audioOk && boardTotal >= 0 && boardDone >= boardTotal && decorReady;
    if (releaseBoot && assetsReady) {
      bootReleased = true;
      window.clearInterval(bootTimer);
      opts.onProgress?.({ ratio: 1, label: "Compiling" });
      releaseBoot();
      return;
    }
    opts.onProgress?.({ ratio, label });
  };
  bootTimer = window.setInterval(() => pushBoot(), 400);
  let audioSettled = false;
  const markAudio = () => {
    if (audioSettled || bootFailed) return;
    audioSettled = true;
    audioOk = true;
    pushBoot();
  };
  void Sfx.preloadRaceAudio(opts.theme ?? "highway", (done, total) => {
    audioBootDone = done;
    audioBootTotal = Math.max(1, total);
    pushBoot();
  }).then(() => {
    markAudio();
  }).catch((err: unknown) => {
    failBoot(err);
  });
  buildKenneyTrack(trackCurve, gltfLoader, {
    segments: Math.round(THREE.MathUtils.clamp(trackLength / 2.2, 180, 1100)),
    roadWidth: TRACK_RADIUS * 3.0,
    lengthOverlap: 1.15,
  })
    .then((group) => {
      if (disposed) {
        group.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.geometry?.dispose();
          const m = mesh.material;
          if (Array.isArray(m)) m.forEach((x) => x.dispose());
          else m?.dispose();
        });
        return;
      }
      kenneyTrack = group;
      scene.add(group);
      simplifyMaterials(group);
      roadReady = true;
      pushBoot();
      void loadRoad(currentTheme).then(() => {
        roadTexReady = true;
        pushBoot();
      }).catch((err: unknown) => {
        failBoot(err);
      });
    })
    .catch((err: unknown) => {
      failBoot(err);
    });

  // Solid instanced roadside props (barriers, arches, blocks). Not flat cards.
  const decorGroup = new THREE.Group();
  scene.add(decorGroup);
  let decorGen = 0;
  let decorHandle: CourseDecor | null = null;

  const clearDecor = () => {
    decorHandle?.dispose();
    decorHandle = null;
    decorGroup.clear();
  };

  const rebuildDecor = (theme: ThemeId, gen: number) => {
    if (gen !== decorGen) return;
    clearDecor();
    boardDone = 0;
    boardTotal = -1;
    decorReady = false;
    const onBoard = (done: number, total: number) => {
      if (gen !== decorGen) return;
      boardDone = done;
      boardTotal = total;
      pushBoot();
    };
    if (isPackTheme(theme)) {
      decorHandle = buildPackDecor(trackCurve, theme, onBoard);
    } else {
      decorHandle = buildCourseDecor(trackCurve, theme, onBoard);
    }
    void decorHandle.ready?.then(() => {
      if (gen !== decorGen) return;
      decorReady = true;
      pushBoot();
    }).catch((err: unknown) => {
      if (gen !== decorGen) return;
      failBoot(err);
    });
    decorGroup.add(decorHandle.group);
  };

  // --- ship: procedural low-poly rocket + aft thruster hardpoints ---
  // Orientation: shipGroup.lookAt → local -Z = forward, +Z = aft (exhaust).
  // Spike Art handoff: replace hullRoot children with a GLTF hull; keep
  // thrusterHardpoints / thrusterL / thrusterR world-stable for plume parenting.
  const shipGroup = new THREE.Group();
  scene.add(shipGroup);

  /**
   * Lock A silhouette (docs/refs/ship-lock-a-dogelon.jpg):
   * two stacked VERTICAL dual-nozzle bells on flat aft — not side-by-side.
   * thrusterL = upper, thrusterR = lower (names preserved for plume parenting).
   */
  const NOZZLE_STACK_Y = { top: 0.13, bot: -0.13 } as const;
  const HULL_LEN = 2.15;
  const HULL_Y = 0.55;
  const nozzleZ = HULL_LEN * 0.48; // aft hardpoint on flat rear

  const hullRoot = new THREE.Group();
  hullRoot.name = "hullRoot";
  hullRoot.position.y = HULL_Y;
  let hullRest = HULL_Y;
  hullRoot.userData.artContract = {
    /** Spike Art: drop GLTF under hullRoot; keep thrusterL/R names + local aft +Z. */
    replaceHull: true,
    referenceSprite: SHIP_URL,
    referenceFallback: SHIP_URL,
    silhouetteSource: "Lock A",
    silhouetteRef: "docs/refs/ship-lock-a-dogelon.jpg",
    hardpoints: ["thrusterL", "thrusterR"],
    nozzleLayout: "stacked-vertical",
    forward: "-Z",
    aft: "+Z",
  };
  shipGroup.add(hullRoot);

  const thrusterHardpoints = new THREE.Group();
  thrusterHardpoints.name = "thrusterHardpoints";
  thrusterHardpoints.position.y = HULL_Y;
  shipGroup.add(thrusterHardpoints);
  // Exhaust FX pass 2: initial pose only — levelShipVisuals() (plume block) rebuilds the
  // hull/hardpoint transform every frame from travel dir + bank (hull-local −Z nose, +Z aft).
  hullRoot.rotation.y = Math.PI;
  thrusterHardpoints.rotation.y = Math.PI;

  const thrusterL = new THREE.Group();
  thrusterL.name = "thrusterL";
  thrusterL.position.set(0, NOZZLE_STACK_Y.top, nozzleZ);
  const thrusterR = new THREE.Group();
  thrusterR.name = "thrusterR";
  thrusterR.position.set(0, NOZZLE_STACK_Y.bot, nozzleZ);
  thrusterHardpoints.add(thrusterL, thrusterR);
  // [drive-feel meshy] upper bell pair (Meshy hero thrusterL2/R2); hidden until a GLB supplies the empties
  const thrusterL2 = new THREE.Group();
  thrusterL2.name = "thrusterL2";
  const thrusterR2 = new THREE.Group();
  thrusterR2.name = "thrusterR2";
  thrusterL2.visible = thrusterR2.visible = false;
  thrusterHardpoints.add(thrusterL2, thrusterR2);

  // Materials — Lock A: glossy red hull, gold nose/fins/rim, silver ribbed nozzles
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xc4282a,
    roughness: 0.22,
    metalness: 0.78,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf0c040,
    roughness: 0.28,
    metalness: 0.82,
  });
  const nozzleShellMat = new THREE.MeshStandardMaterial({
    color: 0xb8c0cc,
    roughness: 0.35,
    metalness: 0.88,
  });
  const nozzleRibMat = new THREE.MeshStandardMaterial({
    color: 0x8a929e,
    roughness: 0.4,
    metalness: 0.9,
  });
  const nozzleGlowMat = new THREE.MeshStandardMaterial({
    color: 0x1a6070,
    roughness: 0.35,
    metalness: 0.2,
    emissive: 0x2ee8ff,
    emissiveIntensity: 1.15,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x7adfff,
    roughness: 0.12,
    metalness: 0.15,
    transparent: true,
    opacity: 0.42,
    emissive: 0x0a4050,
    emissiveIntensity: 0.4,
    depthWrite: false,
  });
  const pilotFurMat = new THREE.MeshStandardMaterial({
    color: 0xf4a460,
    roughness: 0.72,
    metalness: 0.05,
  });
  const pilotFurLightMat = new THREE.MeshStandardMaterial({
    color: 0xfff0e0,
    roughness: 0.7,
    metalness: 0.04,
  });
  const suitWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf2f4f8,
    roughness: 0.55,
    metalness: 0.12,
  });
  const suitBlueMat = new THREE.MeshStandardMaterial({
    color: 0x2a6fd4,
    roughness: 0.45,
    metalness: 0.2,
  });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: 0x2a2a32,
    roughness: 0.8,
    metalness: 0.05,
  });
  const yokeMat = new THREE.MeshStandardMaterial({
    color: 0x1a1c22,
    roughness: 0.55,
    metalness: 0.35,
  });

  const ownedGeos: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T) => {
    ownedGeos.push(g);
    return g;
  };

  // --- Hero hull Lock A: short plump egg-capsule (readable at chase-cam) ---
  // Fuselage egg along Z (−Z nose / +Z aft). No wheels — rocket, not kart.
  // No Option B plaque / heavy rivet mid-band.
  const fuselage = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(1, 18, 14)),
    bodyMat,
  );
  fuselage.name = "fuselage";
  fuselage.scale.set(0.5, 0.44, 0.92);
  fuselage.position.z = 0.06;
  hullRoot.add(fuselage);

  // Faint mid-panel cue (subtle seam, not rivet band)
  const panelSeam = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.42, 0.01, 6, 28)),
    new THREE.MeshStandardMaterial({
      color: 0xa02022,
      roughness: 0.4,
      metalness: 0.7,
    }),
  );
  panelSeam.name = "panelSeam";
  panelSeam.rotation.y = Math.PI / 2;
  panelSeam.position.z = 0.02;
  panelSeam.scale.set(1, 0.92, 1);
  hullRoot.add(panelSeam);

  // Rounded blunt GOLD nose cone (−Z)
  const nose = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.4, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62)),
    goldMat,
  );
  nose.name = "nose";
  nose.rotation.x = Math.PI / 2;
  nose.scale.set(0.95, 1.05, 0.88);
  nose.position.z = -HULL_LEN * 0.4;
  hullRoot.add(nose);
  const noseTip = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.14, 10, 8)), goldMat);
  noseTip.name = "noseTip";
  noseTip.position.z = -HULL_LEN * 0.52;
  hullRoot.add(noseTip);

  // Flat aft plate (engine attach face)
  const aftPlate = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.34, 0.34, 0.07, 18)),
    bodyMat,
  );
  aftPlate.name = "aftPlate";
  aftPlate.rotation.x = Math.PI / 2;
  aftPlate.position.z = HULL_LEN * 0.42;
  hullRoot.add(aftPlate);

  // Subtle gold ring near rear engine attach (Lock A OK; not Option B rivet band)
  const rearRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.35, 0.02, 8, 24)),
    goldMat,
  );
  rearRing.name = "rearGoldRing";
  rearRing.rotation.y = Math.PI / 2;
  rearRing.position.z = HULL_LEN * 0.36;
  hullRoot.add(rearRing);

  // Large hemispherical cyan-tinted canopy on top + thick GOLD rim
  const canopy = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.34, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.55)),
    canopyMat,
  );
  canopy.name = "canopy";
  canopy.position.set(0, 0.36, -0.12);
  canopy.scale.set(1.12, 1.0, 1.18);
  hullRoot.add(canopy);

  const canopyRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.32, 0.038, 8, 22)),
    goldMat,
  );
  canopyRim.name = "canopyRim";
  canopyRim.rotation.x = Math.PI / 2;
  canopyRim.position.set(0, 0.24, -0.12);
  hullRoot.add(canopyRim);

  // Soft-orange/white Shiba (Dogelon) pilot — white suit + blue accents + dark scarf + yoke
  const pilot = new THREE.Group();
  pilot.name = "pilotShiba";
  pilot.position.set(0, 0.26, -0.1);

  const suitTorso = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.095, 10, 8)), suitWhiteMat);
  suitTorso.scale.set(0.9, 1.1, 0.8);
  suitTorso.position.set(0, -0.02, 0.02);

  const makeArm = (xSign: number) => {
    const arm = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.025, 0.06, 4, 8)), suitWhiteMat);
    arm.position.set(xSign * 0.1, -0.02, -0.02);
    arm.rotation.z = xSign * 0.55;
    arm.rotation.x = 0.4;
    pilot.add(arm);
    const blue = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.035, 0.04, 0.028)), suitBlueMat);
    blue.position.set(xSign * 0.1, 0.0, -0.01);
    blue.rotation.z = xSign * 0.55;
    pilot.add(blue);
  };
  makeArm(-1);
  makeArm(1);

  const pilotHead = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.085, 10, 8)), pilotFurMat);
  pilotHead.position.set(0, 0.09, -0.02);
  const muzzle = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.04, 8, 6)), pilotFurLightMat);
  muzzle.scale.set(0.95, 0.75, 1.15);
  muzzle.position.set(0, 0.07, -0.085);
  const noseDot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.012, 6, 5)), yokeMat);
  noseDot.position.set(0, 0.075, -0.12);
  const makeEar = (xSign: number) => {
    const ear = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.035, 0.08, 6)), pilotFurMat);
    ear.position.set(xSign * 0.055, 0.16, -0.01);
    ear.rotation.z = xSign * -0.35;
    ear.rotation.x = 0.15;
    pilot.add(ear);
  };
  makeEar(-1);
  makeEar(1);

  // Dark scarf around neck
  const scarf = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.055, 0.022, 6, 14)), scarfMat);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.set(0, 0.03, 0.0);
  const scarfTail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.08, 0.02)), scarfMat);
  scarfTail.position.set(0.04, -0.02, 0.04);
  scarfTail.rotation.z = 0.3;

  // Simple steering yoke (paws at controls)
  const yoke = new THREE.Group();
  yoke.name = "yoke";
  yoke.position.set(0, 0.0, -0.12);
  const yokeBar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 8)), yokeMat);
  yokeBar.rotation.z = Math.PI / 2;
  const yokeCol = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.014, 0.06, 6)), yokeMat);
  yokeCol.position.set(0, -0.03, 0.0);
  yoke.add(yokeBar, yokeCol);
  const makeGrip = (xSign: number) => {
    const grip = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.018, 6, 5)), yokeMat);
    grip.position.set(xSign * 0.08, 0, 0);
    yoke.add(grip);
    const paw = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.02, 6, 5)), suitWhiteMat);
    paw.position.set(xSign * 0.08, 0.012, 0.01);
    yoke.add(paw);
  };
  makeGrip(-1);
  makeGrip(1);

  pilot.add(suitTorso, pilotHead, muzzle, noseDot, scarf, scarfTail, yoke);
  hullRoot.add(pilot);

  // Four GOLD fins at rear in X / diagonal cross (not red; no orange tips)
  const makeXFin = (ang: number) => {
    const fin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, 0.4, 0.58)), goldMat);
    fin.name = "finGold";
    const r = 0.36;
    fin.position.set(Math.cos(ang) * r, Math.sin(ang) * r, 0.52);
    fin.rotation.z = ang;
    hullRoot.add(fin);
  };
  for (const ang of [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4]) {
    makeXFin(ang);
  }

  // TWO stacked VERTICAL dual nozzle bells at flat aft — silver/steel ribbed
  // Decorative shells on hullRoot; plumes stay on thrusterL (upper) / thrusterR (lower)
  const nozzleLipMats: THREE.MeshStandardMaterial[] = [];
  const makeNozzleBell = (hp: THREE.Group, y: number) => {
    const bell = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.07, 0.155, 0.3, 12, 1, true)),
      nozzleShellMat,
    );
    bell.name = "nozzleBell";
    bell.rotation.x = Math.PI / 2;
    bell.position.set(0, y, nozzleZ - 0.02);
    hullRoot.add(bell);

    // Rib rings along bell (steel look)
    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      const rr = 0.075 + t * 0.07;
      const rib = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(rr, 0.012, 6, 14)),
        nozzleRibMat,
      );
      rib.rotation.y = Math.PI / 2;
      rib.position.set(0, y, nozzleZ - 0.12 + t * 0.22);
      hullRoot.add(rib);
    }

    // Cyan emissive interior (reads as hot nozzle from chase cam)
    const glow = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.05, 0.11, 0.18, 10, 1, true)),
      nozzleGlowMat,
    );
    glow.name = "nozzleGlow";
    glow.rotation.x = Math.PI / 2;
    glow.position.set(0, y, nozzleZ + 0.02);
    hullRoot.add(glow);

    const core = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(0.065, 12)),
      nozzleGlowMat,
    );
    core.position.set(0, y, nozzleZ + 0.12);
    hullRoot.add(core);

    // Glow lip at hardpoint origin (plume parent)
    const lipMat = new THREE.MeshStandardMaterial({
      color: 0x8a929e,
      emissive: 0xffa22a, // Exhaust FX pass 2: driven per frame to flame colour
      emissiveIntensity: 0.6,
      roughness: 0.35,
      metalness: 0.6,
    });
    nozzleLipMats.push(lipMat);
    const lip = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.11, 0.026, 8, 16)),
      lipMat,
    );
    lip.rotation.y = Math.PI / 2;
    hp.add(lip);
  };
  makeNozzleBell(thrusterL, NOZZLE_STACK_Y.top);
  makeNozzleBell(thrusterR, NOZZLE_STACK_Y.bot);
  if (SPIKE_SHIPS_3D) { for (const c of [...hullRoot.children]) { hullRoot.remove(c); c.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); } hullRoot.add(buildPlayerShip({ nozzleGlowMaterial: nozzleGlowMat })); } // Rocket Ships: Dogelon model "playerVisual" replaces legacy hullRoot children; thrusterL/R + lips untouched
  if (SPIKE_SHIPS_3D && (thrusterL.position.distanceTo(new THREE.Vector3(...PLAYER_HARDPOINTS.thrusterL)) > 1e-3 || thrusterR.position.distanceTo(new THREE.Vector3(...PLAYER_HARDPOINTS.thrusterR)) > 1e-3)) console.warn("[Rocket Ships] thrusterL/R moved; nozzle bells are modelled at", PLAYER_HARDPOINTS); // Rocket Ships: contract check
  // [drive-feel glb] begin — player = the hangar Dogelon GLB (or the one rival the hangar picked).
  // The procedural hull stays under the loader until that GLB arrives. A failed file is a load error.
  // thrusterL/R (Exhaust FX plume parents) are moved onto the GLB's thrusterL/R empties; Exhaust FX code is untouched.
  const dfBike = { bike: "rocket" as "rocket" | "v3" | "old" | "bikeA", /* [drive-feel meshy] */ thrusterL2: null as number[] | null, thrusterR2: null as number[] | null, url: "", loaded: "", status: "loading" as "loading" | "glb" | "png" | "error", size: [0, 0, 0] as number[], min: [0, 0, 0] as number[], max: [0, 0, 0] as number[], thrusterL: null as number[] | null, thrusterR: null as number[] | null, tris: 0, meshes: 0 };
  let dfRider = "";
  {
    let qs: URLSearchParams | null = null;
    try { qs = new URLSearchParams(window.location.search); } catch { /* ignore */ }
    const qBike = qs?.get("bike");
    let saved: string | null = null;
    try { saved = window.localStorage.getItem("drr-bike"); } catch { /* ignore */ }
    const okBike = (b: string | null | undefined): b is "rocket" | "v3" | "old" | "bikeA" => b === "rocket" || b === "v3" || b === "old" || b === "bikeA"; // [drive-feel meshy]
    dfBike.bike = okBike(qBike) ? qBike : okBike(saved) ? saved : "rocket";
    let pickedShip = "dogelon";
    try { pickedShip = window.localStorage.getItem("drr-sprite") || "dogelon"; } catch { /* ignore */ }
    const playerGlbId = (GLB_RIVAL_IDS as readonly string[]).includes(pickedShip) ? pickedShip : null;
    // ?spikeDebug&bikeUrl=… lets the fallback be tested with a bad URL (debug only).
    const dbgUrl = qs && qs.has("spikeDebug") ? qs.get("bikeUrl") : null;
    const urls: string[] = dbgUrl ? [dbgUrl] : playerGlbId ? [glbShipUrl(playerGlbId)] : [PLAYER_SHIP_DEFAULT[dfBike.bike]];
    dfBike.url = urls[0]!;
    const clearHull = () => { for (const c of [...hullRoot.children]) { hullRoot.remove(c); c.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); }); } };
    const tryLoad = (i: number) => {
      void (own && !dbgUrl ? import("./build3d").then((m) => m.assembleRocket(own)) : loadSlimGlb(urls[i]!)).then((root) => {
        if (own) for (const rig of plumeRigs) { rig.mouthR = Math.min(0.17, root.userData.mouthR as number); rig.mouth.scale.setScalar(rig.mouthR * 0.95); }
        dfBike.loaded = urls[i]!;
        root.name = "playerVisual";
        root.updateMatrixWorld(true);
        root.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          dfBike.meshes++;
          const g = m.geometry;
          dfBike.tris += g.index ? g.index.count / 3 : (g.attributes.position?.count ?? 0) / 3;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) { const sm = mat as THREE.MeshStandardMaterial; if (sm.map) sm.map.colorSpace = THREE.SRGBColorSpace; }
        });
        const box = new THREE.Box3().setFromObject(root);
        dfBike.min = box.min.toArray().map((v) => +v.toFixed(3));
        dfBike.max = box.max.toArray().map((v) => +v.toFixed(3));
        dfBike.size = box.getSize(new THREE.Vector3()).toArray().map((v) => +v.toFixed(3));
        // All Meshy hulls are authored nose −Z, same as the player (shipGroup local −Z = forward). No extra yaw.
        // Hero belly sits at −0.42 under HULL_Y 0.55. A deeper belly gets the same road clearance.
        hullRoot.position.y = hullRest = HULL_Y + shipLift(box.min.y);
        // Model space: nose −Z, up +Y, origin = hull centre. [drive-feel meshy] Meshy hero belly −0.42 → HULL_Y 0.55 leaves 0.13 m.
        const em = takeGlbEmpties(root);
        if (playerGlbId && !own) {
          const extra = GLB_SHIP_SPECS[playerGlbId as GlbShipId]?.extra;
          if (!em.thrusterL2 && extra?.thrusterL2) em.thrusterL2 = [...extra.thrusterL2];
          if (!em.thrusterR2 && extra?.thrusterR2) em.thrusterR2 = [...extra.thrusterR2];
        }
        if (em.thrusterL) { thrusterL.position.fromArray(em.thrusterL); dfBike.thrusterL = em.thrusterL; }
        if (em.thrusterR) { thrusterR.position.fromArray(em.thrusterR); dfBike.thrusterR = em.thrusterR; }
        // [drive-feel meshy] upper bell pair: plumes on thrusterL2/R2 only when the GLB has them; otherwise hidden (no cold rig)
        thrusterL2.position.fromArray(em.thrusterL2 ?? [0, 0, 0]); thrusterR2.position.fromArray(em.thrusterR2 ?? [0, 0, 0]);
        thrusterL2.visible = !!em.thrusterL2; thrusterR2.visible = !!em.thrusterR2;
        dfBike.thrusterL2 = em.thrusterL2 ?? null; dfBike.thrusterR2 = em.thrusterR2 ?? null;
        const markShip = () => { dfBike.status = "glb"; shipReady = true; pushBoot(); };
        clearHull();
        hullRoot.add(root);
        const riderId = playerGlbId ?? (dfBike.bike === "rocket" ? "dogelon" : "");
        dfRider = riderId;
        const rider = riderId ? attachRiderGlb(root, riderId, gltfLoader) : Promise.resolve();
        void rider.then(markShip).catch(() => {
          failBoot(new Error("Rider failed to load"));
        });
      }).catch((err: unknown) => {
        if (i + 1 < urls.length) { tryLoad(i + 1); return; }
        failBoot(err instanceof Error ? err : new Error("Ship failed to load"));
      });
    };
    tryLoad(0);
  }
  (window as unknown as { __driveFeelBike?: typeof dfBike }).__driveFeelBike = dfBike;
  // [drive-feel glb] end

  // Last-resort box if something strips the hull (kept unused but disposable)
  const boxFallback = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.1, 0.55, 1.6)),
    bodyMat.clone(),
  );
  boxFallback.position.y = 0.35;
  boxFallback.visible = false;
  shipGroup.add(boxFallback);

  // --- Exhaust FX Pass 2 (MK8 thrust + drift MT colors) -----------------------
  // Per hardpoint: 2 lathe flame cones (sheath + hot core, additive ShaderMaterial),
  // nozzle heat-bloom sprite + white-hot mouth sprite, trailing spark Points, and a
  // one-shot tier burst Points (MK-style). Visual-only: reads boosting / driftCharge /
  // keys.drift / boostBadge / boostDurationActive — never writes drive state, no audio.
  type PlumeRig = {
    root: THREE.Group;
    mouth: THREE.Mesh; // Exhaust FX Grok r1: hot mouth disc at the bell exit (replaces hull-sized bloom sprite)
    mouthMat: THREE.ShaderMaterial;
    core: THREE.Sprite; // tiny white-hot accent at the mouth only
    coreMat: THREE.SpriteMaterial;
    mouthR: number; // per-rig nozzle mouth radius (ATTACH.md mouthRadius -> hp.userData.mouthRadius)
    sheath: THREE.Mesh;
    sheathMat: THREE.ShaderMaterial;
    flame: THREE.Mesh;
    flameMat: THREE.ShaderMaterial;
    points: THREE.Points;
    pointsMat: THREE.PointsMaterial;
    burst: THREE.Points;
    burstMat: THREE.PointsMaterial;
    burstVel: Float32Array;
    burstLife: number;
    phase: number;
  };
  const plumeRigs: PlumeRig[] = [];
  let plumeAmt = 0; // smoothed 0..1 visual thrust
  let plumeBoostAmt = 0;
  let plumePulse = 0;
  // Pass 2 visual-only state
  let fxPrevBoosting = false;
  let fxPrevTier = 0; // 0 none · 1 gray · 2 blue · 3 orange (mirrors HUD pip)
  let touchControlsBuzz: ((ms: number) => void) | null = null; // [mobile-thumb r3c] set once touch controls mount
  let fxMtTier = 0; // tier of the active / last mini-turbo (0 = normal boost)
  let fxTintAmt = 0; // 0..1 how much tier palette overrides base flame
  let fxChargeAmt = 0; // 0..1 drift-charge flame swell
  let fxTime = 0;
  // Optional Item Juice hook: sputter/dim during spin-out. import.meta.glob resolves
  // to {} if src/game/spikeItems.ts doesn't exist yet, so nothing breaks.
  let fxSpinActive = false;
  let fxSpinDim = 0; // smoothed 0..1
  let fxSpinProgress: (() => number) | null = null;
  let fxSpinUnsub: (() => void) | null = null;
  // Exhaust FX shield bubble (Item Juice onShield / isShielded) — visual only.
  let fxShieldWant = false;
  let fxShieldUnsub: (() => void) | null = null;
  {
    type SpikeItemsMod = {
      onSpinout?: (cb: (phase: "start" | "end", durationSec: number) => void) => () => void;
      spinoutProgress?: () => number;
      onShield?: (cb: (on: boolean) => void) => () => void;
      isShielded?: () => boolean;
    };
    const mods = import.meta.glob("./spikeItems.ts") as Record<string, () => Promise<SpikeItemsMod>>;
    const load = mods["./spikeItems.ts"];
    if (load) {
      load()
        .then((m) => {
          if (disposed) return;
          if (typeof m.onSpinout === "function") {
            if (typeof m.spinoutProgress === "function") fxSpinProgress = m.spinoutProgress;
            fxSpinUnsub = m.onSpinout((phase) => {
              fxSpinActive = phase === "start";
            });
          }
          if (typeof m.onShield === "function") {
            fxShieldWant = typeof m.isShielded === "function" ? !!m.isShielded() : false;
            fxShieldUnsub = m.onShield((on) => {
              fxShieldWant = on;
            });
          }
        })
        .catch(() => {
          /* Item Juice module optional */
        });
    }
  }

  // Palettes: [nozzle, mid, tip] for sheath; [nozzle, mid, tip] for core; spark color.
  type FxPal = { sA: THREE.Color; sB: THREE.Color; sC: THREE.Color; cA: THREE.Color; cB: THREE.Color; cC: THREE.Color; spark: THREE.Color };
  const mkPal = (s: [number, number, number], c: [number, number, number], spark: number): FxPal => ({
    sA: new THREE.Color(s[0]),
    sB: new THREE.Color(s[1]),
    sC: new THREE.Color(s[2]),
    cA: new THREE.Color(c[0]),
    cB: new THREE.Color(c[1]),
    cC: new THREE.Color(c[2]),
    spark: new THREE.Color(spark),
  });
  // Idle: warm yellow-orange, Dogelon red-orange tip.
  const PAL_IDLE = mkPal([0xffe08a, 0xffa22a, 0xff4a12], [0xffffff, 0xfff0b0, 0xffb040], 0xffc070);
  // A built rocket burns in its own colour.
  const ownFlame = own && own.flame !== "fire" ? FLAMES.find((f) => f.id === own.flame) : undefined;
  const hx = (h: string) => parseInt(h.slice(1), 16);
  const PAL_OWN = ownFlame ? mkPal([hx(ownFlame.core), hx(ownFlame.hex), hx(ownFlame.deep)], [0xffffff, hx(ownFlame.core), hx(ownFlame.hex)], hx(ownFlame.hex)) : null;
  // Boost: hot white core, gold→orange sheath (HUD boost fill #c87820→#ffb040), red tip.
  const PAL_BOOST = mkPal([0xfff6d8, 0xffb040, 0xff4418], [0xffffff, 0xfffaf0, 0xffd27a], 0xffd890);
  // Drift tiers — HUD pip gradients exactly.
  const PAL_GRAY = mkPal([0xffffff, 0xa8b0c0, 0x6a7080], [0xffffff, 0xf2f4fa, 0xa8b0c0], 0xe4e8f0);
  const PAL_BLUE = mkPal([0xe8ffff, 0x7ef0ff, 0x2a9fff], [0xffffff, 0xdcfcff, 0x7ef0ff], 0x4de8ff);
  const PAL_ORANGE = mkPal([0xfff0d0, 0xffc060, 0xff7a20], [0xffffff, 0xffeccc, 0xffc060], 0xff9a3a);
  // Drive Feel: pink Ultra MT tier (4).
  const PAL_PINK = mkPal([0xffe8f8, 0xff8ae0, 0xff3fb8], [0xffffff, 0xffe0f6, 0xff8ae0], PINK_SPARK);
  const tierPal = (tier: number) =>
    tier >= 4 ? PAL_PINK : tier >= 3 ? PAL_ORANGE : tier >= 2 ? PAL_BLUE : PAL_GRAY;
  // Exhaust FX R3: ground drift sparks (E2) + wall / ship-contact sparks (E3), one shared pool (spikeExhaustR3.ts).
  const exhaustR3 = createExhaustR3({
    parent: scene,
    tiers: { blue: DRIFT_CHARGE_BLUE, orange: DRIFT_CHARGE_ORANGE, pink: DRIFT_CHARGE_PINK },
    driftColors: { gray: PAL_GRAY.spark, blue: PAL_BLUE.spark, orange: PAL_ORANGE.spark, pink: PAL_PINK.spark },
    wallHot: opts.theme === "station" ? 0x3af0dc : PAL_BOOST.spark,
    wallCool: opts.theme === "station" ? 0x1db1a7 : PAL_IDLE.spark,
    dims: shipDims(PLAYER_SHIP_ID, HULL_Y),
    viewPos: () => camera.position,
    contactY: () => shipGroup.position.y,
  });
  const fxVel = { x: 0, y: 0, z: 0 };
  const fxWallUnsub = onWallHit((ev) => {
    if (!legacyLateral) { fxVel.x = fd.vx; fxVel.z = fd.vz; }
    exhaustR3.wallHit(ev, { pos: shipGroup.position, heading: fxHeading(), normal: fxNormal(), groundY: fxGroundY(), vel: legacyLateral ? undefined : fxVel });
  });
  const fxContactUnsub = onShipContact((ev) => {
    exhaustR3.shipContact(ev);
  });
  // Ship↔ship contacts from Rocket Ships R2 (spikeRivals `RivalFrameResult.contacts`, first frame only, rebuilt every
  // update). Captured by a pass-through wrapper on rivalField.update (installed lazily in updateExhaustFx: rivalField is
  // declared further down), so simStep is untouched. Before R2 lands `contacts` is undefined → nothing happens.
  let fxRivalTap = false;
  const fxContactQ: ShipContactEvent[] = [];
  if (import.meta.env.DEV && typeof location !== "undefined" && new URLSearchParams(location.search).has("spikeDebug")) {
    (window as unknown as { __exhaustR3?: object }).__exhaustR3 = { fx: exhaustR3, group: shipGroup, hull: hullRoot, hardpoints: thrusterHardpoints, renderer, camera, airborne: () => fxAirborne(), blending: () => fxLeveller.blending() };
  }
  // Live smoothed palettes
  const palTint = mkPal([0xffffff, 0xa8b0c0, 0x6a7080], [0xffffff, 0xf2f4fa, 0xa8b0c0], 0xe4e8f0);
  const palOut = mkPal([0, 0, 0], [0, 0, 0], 0);
  const lerpPal = (dst: FxPal, a: FxPal, b: FxPal, t: number) => {
    dst.sA.copy(a.sA).lerp(b.sA, t);
    dst.sB.copy(a.sB).lerp(b.sB, t);
    dst.sC.copy(a.sC).lerp(b.sC, t);
    dst.cA.copy(a.cA).lerp(b.cA, t);
    dst.cB.copy(a.cB).lerp(b.cB, t);
    dst.cC.copy(a.cC).lerp(b.cC, t);
    dst.spark.copy(a.spark).lerp(b.spark, t);
  };

  const makeCanvasGlow = (size: number, hot: boolean): THREE.CanvasTexture => {
    // Neutral white falloff (tinted per tier via material color) — fallback while PNGs load.
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d")!;
    const cx = size / 2;
    const g = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(hot ? 0.25 : 0.12, hot ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.7)");
    g.addColorStop(hot ? 0.55 : 0.45, "rgba(255,255,255,0.22)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    trackOwned(tex);
    return tex;
  };

  // Exhaust FX Grok r1: the 128px soft bloom sprite (read as a hull glow blob) is gone.
  // Only the small hot-disc map remains, for the mouth accent + spark points.
  let plumeCoreMap: THREE.Texture = makeCanvasGlow(64, true);
  loader.load("/vfx/plume-core.png", (tex) => {
    trackOwned(tex);
    tex.colorSpace = THREE.SRGBColorSpace;
    plumeCoreMap = tex;
    for (const rig of plumeRigs) {
      rig.coreMat.map = tex;
      rig.coreMat.needsUpdate = true;
      rig.pointsMat.map = tex;
      rig.pointsMat.needsUpdate = true;
      rig.burstMat.map = tex;
      rig.burstMat.needsUpdate = true;
    }
  });

  // Flame cone: lathe profile along +Z (0 = nozzle, 1 = tip), bulge then taper.
  const flameGeo = (() => {
    const pts: THREE.Vector2[] = [];
    const N = 14;
    for (let j = 0; j <= N; j++) {
      const s = j / N;
      const r = (1 + 0.9 * s) * Math.pow(1 - s, 0.9) + 0.01; // Grok r1: r(0)=1 → scaled by mouthR
      pts.push(new THREE.Vector2(r, s));
    }
    const g = new THREE.LatheGeometry(pts, 14);
    g.rotateX(Math.PI / 2); // lathe Y → local +Z (aft)
    return trackGeo(g);
  })();

  const FLAME_VS = /* glsl */ `
    uniform float uTime;
    uniform float uWobble;
    varying vec2 vUv;
    varying float vFacing;
    void main() {
      vUv = uv;
      vec3 p = position;
      float t = uv.y;
      float w = 1.0 + uWobble * t * (sin(uTime * 31.0 + t * 9.0) * 0.5 + sin(uTime * 47.0 - t * 13.0 + uv.x * 12.566) * 0.5);
      p.xy *= w;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      vec3 n = normalize(normalMatrix * normal);
      vFacing = abs(dot(n, normalize(-mv.xyz)));
      gl_Position = projectionMatrix * mv;
    }
  `;
  const FLAME_FS = /* glsl */ `
    uniform vec3 uColA;
    uniform vec3 uColB;
    uniform vec3 uColC;
    uniform float uIntensity;
    uniform float uAlpha;
    uniform float uEdge;
    uniform float uTime;
    varying vec2 vUv;
    varying float vFacing;
    void main() {
      float t = clamp(vUv.y, 0.0, 1.0);
      vec3 col = t < 0.45 ? mix(uColA, uColB, t / 0.45) : mix(uColB, uColC, (t - 0.45) / 0.55);
      float bands = 0.72 + 0.28 * sin(t * 24.0 - uTime * 40.0 + vUv.x * 12.566);
      float fall = pow(1.0 - t, 1.25) * smoothstep(0.0, 0.05, t + 0.01);
      // Soft rim only: chase cam looks nearly down the plume axis, so don't
      // let fresnel kill the body (edge ≈ 1 except at true grazing silhouettes).
      float edge = pow(smoothstep(0.0, 0.55, vFacing), uEdge);
      float a = clamp(uAlpha * fall * edge * mix(1.0, bands, t), 0.0, 1.0);
      gl_FragColor = vec4(col * uIntensity, a);
      #include <colorspace_fragment>
    }
  `;
  const makeFlameMat = (edge: number, wobble: number) =>
    new THREE.ShaderMaterial({
      vertexShader: FLAME_VS,
      fragmentShader: FLAME_FS,
      uniforms: {
        uColA: { value: new THREE.Color(0xffffff) },
        uColB: { value: new THREE.Color(0xffa22a) },
        uColC: { value: new THREE.Color(0xff4a12) },
        uIntensity: { value: 1 },
        uAlpha: { value: 0 },
        uEdge: { value: edge },
        uWobble: { value: wobble },
        uTime: { value: 0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
    });

  // Exhaust FX Grok r1: white-hot mouth disc (radial hot→tier rim), CircleGeometry faces +Z (aft).
  const MOUTH_VS = /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;
  const MOUTH_FS = /* glsl */ `
    uniform vec3 uHot;
    uniform vec3 uRim;
    uniform float uAlpha;
    uniform float uIntensity;
    varying vec2 vUv;
    void main() {
      float r = length(vUv - 0.5) * 2.0;
      float a = uAlpha * (1.0 - smoothstep(0.7, 1.0, r));
      vec3 col = mix(uHot, uRim, smoothstep(0.15, 0.95, r));
      gl_FragColor = vec4(col * uIntensity, a);
      #include <colorspace_fragment>
    }
  `;
  const makeMouthMat = () =>
    new THREE.ShaderMaterial({
      vertexShader: MOUTH_VS,
      fragmentShader: MOUTH_FS,
      uniforms: {
        uHot: { value: new THREE.Color(0xffffff) },
        uRim: { value: new THREE.Color(0xffa22a) },
        uAlpha: { value: 0 },
        uIntensity: { value: 1 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
    });
  const mouthGeo = trackGeo(new THREE.CircleGeometry(1, 20));
  /** Per-rig nozzle params. Defaults = current Lock A bells; ATTACH.md values go on hp.userData. */
  const PLUME_MOUTH_R = 0.1; // visible bell exit (aft rib r≈0.145, glow lip r=0.11) — ATTACH.md overrides
  const PLUME_MOUTH_Z = 0.1; // rig origin along hp +Z (just inside the bell exit at ~0.13)
  // Rocket Ships contract (spikeShips.ts SHIP_SPECS): mouth plane sits exactly on the hardpoint,
  // radius = shipSpec.nozzleMouthRadius on playerVisual / rivalVisual userData. Read-only lookup.
  const plumeShipSpec = (hp: THREE.Object3D): { nozzleMouthRadius?: number } | null => {
    for (let o: THREE.Object3D | null = hp; o; o = o.parent) {
      const sp = o.userData?.shipSpec as { nozzleMouthRadius?: number } | undefined;
      if (sp) return sp;
    }
    if (hp === thrusterL || hp === thrusterR) {
      const pv = hullRoot.getObjectByName("playerVisual");
      return (pv?.userData.shipSpec as { nozzleMouthRadius?: number } | undefined) ?? null;
    }
    return null;
  };
  const plumeMouthR = (hp: THREE.Object3D) => {
    if (typeof hp.userData.mouthRadius === "number") return hp.userData.mouthRadius as number;
    const r = plumeShipSpec(hp)?.nozzleMouthRadius;
    return typeof r === "number" ? r : PLUME_MOUTH_R;
  };
  /** Rig origin on hp +Z: 3D ships = 0.03 inside the mouth plane; legacy hull = inside its bell. */
  const plumeMouthZ = (hp: THREE.Object3D) =>
    typeof hp.userData.mouthZ === "number" ? (hp.userData.mouthZ as number) : plumeShipSpec(hp) ? -0.03 : PLUME_MOUTH_Z;

  const SPARK_COUNT = 40;
  const BURST_COUNT = 28;

  const buildPlumeRig = (hp: THREE.Group, idx: number, mouthR = plumeMouthR(hp)): PlumeRig => {
    const root = new THREE.Group();
    root.name = "plumeRig";
    root.position.z = plumeMouthZ(hp); // start just inside bell exit
    hp.add(root);

    const sheathMat = makeFlameMat(1.1, 0.12);
    const sheath = new THREE.Mesh(flameGeo, sheathMat);
    sheath.name = "plumeSheath";
    sheath.renderOrder = 2;
    sheath.frustumCulled = false;
    root.add(sheath);

    const flameMat = makeFlameMat(0.55, 0.06);
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.name = "plumeCore";
    flame.renderOrder = 3;
    flame.frustumCulled = false;
    root.add(flame);

    const mouthMat = makeMouthMat();
    const mouth = new THREE.Mesh(mouthGeo, mouthMat);
    mouth.name = "nozzleMouthDisc";
    mouth.position.z = 0.025; // ≈ mouth plane (just inside the bell), in front of the throat disc
    mouth.scale.setScalar(mouthR * 0.95);
    mouth.renderOrder = 1;
    mouth.frustumCulled = false;
    root.add(mouth);

    const coreMat = new THREE.SpriteMaterial({
      map: plumeCoreMap,
      color: 0xffffff,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      opacity: 0,
    });
    const core = new THREE.Sprite(coreMat);
    core.name = "nozzleMouthAccent";
    core.position.z = 0.04;
    core.renderOrder = 4;
    root.add(core);

    const positions = new Float32Array(SPARK_COUNT * 3);
    for (let i = 0; i < SPARK_COUNT; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 0.12;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 0.12;
      positions[i * 3 + 2] = Math.random() * 1.6;
    }
    const pGeo = trackGeo(new THREE.BufferGeometry());
    pGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const pointsMat = new THREE.PointsMaterial({
      map: plumeCoreMap,
      color: 0xffc070,
      size: 0.1,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(pGeo, pointsMat);
    points.frustumCulled = false;
    points.renderOrder = 5;
    root.add(points);

    const bGeo = trackGeo(new THREE.BufferGeometry());
    bGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(BURST_COUNT * 3), 3));
    const burstMat = new THREE.PointsMaterial({
      map: plumeCoreMap,
      color: 0x7ef0ff,
      size: 0.11, // Grok r1: small tier burst
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0,
      sizeAttenuation: true,
    });
    const burst = new THREE.Points(bGeo, burstMat);
    burst.name = "tierBurst";
    burst.frustumCulled = false;
    burst.visible = false;
    burst.renderOrder = 6;
    root.add(burst);

    const rig: PlumeRig = {
      root,
      mouth,
      mouthMat,
      core,
      coreMat,
      mouthR,
      sheath,
      sheathMat,
      flame,
      flameMat,
      points,
      pointsMat,
      burst,
      burstMat,
      burstVel: new Float32Array(BURST_COUNT * 3),
      burstLife: 0,
      phase: idx * 1.7,
    };
    plumeRigs.push(rig);
    return rig;
  };
  buildPlumeRig(thrusterL, 0);
  buildPlumeRig(thrusterR, 1);
  buildPlumeRig(thrusterL2, 2); // [drive-feel meshy] upper plumes (parent hidden when the GLB has no L2/R2)
  buildPlumeRig(thrusterR2, 3);

  // --- Exhaust FX shield bubble: fresnel sphere + shimmer, pop-in, shatter flash ---
  const SHIELD_R = 1.3;
  const SHIELD_SHARDS = 36;
  const shieldMat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      void main() {
        vP = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uRim;
      uniform vec3 uCore;
      uniform float uAlpha;
      uniform float uFlash;
      uniform float uTime;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      void main() {
        float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        float rim = pow(f, 2.4);
        // hex-ish shimmer bands drifting over the surface
        float sh = sin(vP.x * 9.0 + uTime * 2.3) * sin(vP.y * 9.0 - uTime * 1.7) * sin(vP.z * 9.0 + uTime * 1.1);
        // A habitat dome: hexagon panes with bright seams, one ripple of light running down.
        vec2 hq = vec2(atan(vP.x, vP.z) * 3.2, asin(clamp(vP.y, -1.0, 1.0)) * 3.6);
        vec2 hs = vec2(1.0, 1.7320508), ha = mod(hq, hs) - hs * 0.5, hb = mod(hq - hs * 0.5, hs) - hs * 0.5, hc = dot(ha, ha) < dot(hb, hb) ? ha : hb;
        float seam = smoothstep(0.40, 0.49, max(abs(hc.x), dot(abs(hc), vec2(0.5, 0.8660254))));
        float cells = seam * 3.4 + smoothstep(0.55, 0.95, abs(sh));
        float sweep = smoothstep(0.92, 1.0, sin(vP.y * 2.2 - uTime * 3.0));
        float a = uAlpha * (0.1 + rim * 0.85 + cells * 0.12 * (0.4 + rim) + sweep * 0.18) + uFlash * (0.35 + rim * 0.65);
        vec3 col = mix(uCore, uRim, rim) + vec3(uFlash);
        gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
        #include <colorspace_fragment>
      }
    `,
    uniforms: {
      uRim: { value: new THREE.Color(0x7ef0ff) },
      uCore: { value: new THREE.Color(0x2a6fff) },
      uAlpha: { value: 0 },
      uFlash: { value: 0 },
      uTime: { value: 0 },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  const shieldMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(1, 32, 20)), shieldMat);
  shieldMesh.name = "exhaustShieldBubble";
  shieldMesh.position.set(0, HULL_Y + 0.05, 0);
  shieldMesh.renderOrder = 7;
  shieldMesh.visible = false;
  shipGroup.add(shieldMesh);
  const shardGeo = trackGeo(new THREE.BufferGeometry());
  shardGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SHIELD_SHARDS * 3), 3));
  const shardMat = new THREE.PointsMaterial({
    map: plumeCoreMap,
    color: 0x9ef6ff,
    size: 0.22,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    opacity: 0,
    sizeAttenuation: true,
  });
  const shieldShards = new THREE.Points(shardGeo, shardMat);
  shieldShards.name = "exhaustShieldShards";
  shieldShards.position.copy(shieldMesh.position);
  shieldShards.visible = false;
  shieldShards.frustumCulled = false;
  shieldShards.renderOrder = 8;
  shipGroup.add(shieldShards);
  const shardVel = new Float32Array(SHIELD_SHARDS * 3);
  let fxShieldOn = false;
  let fxShieldT = 0; // time since pop-in
  let fxShieldAmt = 0; // 0..1 presence
  let fxShatterT = -1; // <0 idle, else seconds since shatter
  const updateShieldFx = (dt: number) => {
    fxShieldWant = spikeItems.shielding();
    if (!shardMat.map || shardMat.map !== plumeCoreMap) {
      shardMat.map = plumeCoreMap;
      shardMat.needsUpdate = true;
    }
    if (fxShieldWant && !fxShieldOn) {
      fxShieldOn = true;
      fxShieldT = 0;
      fxShatterT = -1;
    } else if (!fxShieldWant && fxShieldOn) {
      fxShieldOn = false;
      fxShatterT = 0;
      const pos = shardGeo.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < SHIELD_SHARDS; i++) {
        const u = Math.random() * 2 - 1;
        const th = Math.random() * Math.PI * 2;
        const r = Math.sqrt(1 - u * u);
        const dx = r * Math.cos(th), dy = u, dz = r * Math.sin(th);
        arr[i * 3] = dx * SHIELD_R;
        arr[i * 3 + 1] = dy * SHIELD_R;
        arr[i * 3 + 2] = dz * SHIELD_R;
        const sp = 2.5 + Math.random() * 3;
        shardVel[i * 3] = dx * sp;
        shardVel[i * 3 + 1] = dy * sp + 1.2;
        shardVel[i * 3 + 2] = dz * sp;
      }
      pos.needsUpdate = true;
      shieldShards.visible = true;
    }
    shieldMat.uniforms.uTime.value = fxTime;
    if (fxShieldOn) {
      fxShieldT += dt;
      fxShieldAmt = Math.min(1, fxShieldAmt + dt / 0.12);
      // pop-in: easeOutBack 0 → 1 over 0.28 s
      const k = Math.min(1, fxShieldT / 0.28);
      const c1 = 1.9;
      const pop = 1 + (c1 + 1) * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
      const breathe = 1 + Math.sin(fxTime * 3.4) * 0.015;
      shieldMesh.scale.setScalar(SHIELD_R * Math.max(0.05, pop) * breathe);
      shieldMat.uniforms.uAlpha.value = 0.75 * fxShieldAmt * (0.92 + Math.sin(fxTime * 11) * 0.04);
      shieldMat.uniforms.uFlash.value = Math.max(0, 1 - fxShieldT / 0.22) * 0.6; // pop flash
      shieldMesh.visible = true;
    } else if (fxShatterT >= 0) {
      fxShatterT += dt;
      const k = Math.min(1, fxShatterT / 0.3);
      shieldMesh.scale.setScalar(SHIELD_R * (1 + k * 0.35));
      shieldMat.uniforms.uAlpha.value = 0.75 * (1 - k);
      shieldMat.uniforms.uFlash.value = (1 - k) * (1 - k) * 1.2;
      shieldMesh.visible = k < 1;
      const pos = shardGeo.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      const drag = Math.exp(-3 * dt);
      for (let p = 0; p < arr.length; p += 3) {
        arr[p] += shardVel[p]! * dt;
        arr[p + 1] += shardVel[p + 1]! * dt;
        arr[p + 2] += shardVel[p + 2]! * dt;
        shardVel[p] = shardVel[p]! * drag;
        shardVel[p + 1] = shardVel[p + 1]! * drag - 4 * dt;
        shardVel[p + 2] = shardVel[p + 2]! * drag;
      }
      pos.needsUpdate = true;
      const life = Math.max(0, 1 - fxShatterT / 0.55);
      shardMat.opacity = life;
      shardMat.size = 0.12 + life * 0.14;
      if (life <= 0) {
        shieldShards.visible = false;
        fxShatterT = -1;
        fxShieldAmt = 0;
      }
    } else {
      shieldMesh.visible = false;
    }
  };

  /** MK-style radial spark pop at both nozzles (tier reached / MT fired). */
  const fireTierBurst = (color: THREE.Color, power: number) => {
    for (const rig of plumeRigs) {
      const pos = rig.burst.geometry.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      const v = rig.burstVel;
      for (let i = 0; i < BURST_COUNT; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = (1.2 + Math.random() * 2.2) * power;
        arr[i * 3] = (Math.random() - 0.5) * 0.06;
        arr[i * 3 + 1] = (Math.random() - 0.5) * 0.06;
        arr[i * 3 + 2] = 0.05;
        v[i * 3] = Math.cos(a) * r;
        v[i * 3 + 1] = Math.sin(a) * r * 0.8 + 0.6;
        v[i * 3 + 2] = (0.8 + Math.random() * 2.6) * power;
      }
      pos.needsUpdate = true;
      rig.burstMat.color.copy(color);
      rig.burstLife = 1;
      rig.burst.visible = true;
    }
  };

  const fxLerp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

  // --- Exhaust FX Grok r1: rival plumes (instanced, 2 draw calls for the whole field) ---
  // Every thrusterL / thrusterR under a rival group (Rocket Ships rivalVisual) gets one
  // flame instance + one mouth-disc instance. ONE InstancedMesh for all rival flames (outer
  // sheath + white-hot core blended in one shader by view-facing) and ONE for all rival mouth
  // discs, in world space. Sized per ship from rivalVisual.userData.shipSpec.nozzleMouthRadius.
  // Per-instance aHeat (0 idle → 1 boost) drives length + heat only. No rival sparks.
  // Player thrusterL/R are excluded, so rivals never share the player's bells.
  const RIVAL_PLUME_MAX = 36; // [drive-feel meshy-rivals] was 32; Meshy rivals need 33 bells (instanced: same 2 draw calls)
  const RIVAL_FLAME_VS = /* glsl */ `
    attribute float aHeat;
    uniform float uTime;
    varying vec2 vUv;
    varying float vFacing;
    varying float vHeat;
    void main() {
      vUv = uv;
      vHeat = aHeat;
      vec3 p = position;
      float t = uv.y;
      float wob = 0.08 + 0.06 * aHeat;
      float ph = float(gl_InstanceID) * 1.37;
      p.xy *= 1.0 + wob * t * (sin(uTime * 31.0 + t * 9.0 + ph) * 0.5 + sin(uTime * 47.0 - t * 13.0 + uv.x * 12.566) * 0.5);
      vec4 wp = instanceMatrix * vec4(p, 1.0);
      vec4 mv = viewMatrix * wp;
      vec3 n = normalize(mat3(viewMatrix) * mat3(instanceMatrix) * normal);
      vFacing = abs(dot(n, normalize(-mv.xyz)));
      gl_Position = projectionMatrix * mv;
    }
  `;
  const RIVAL_FLAME_FS = /* glsl */ `
    uniform vec3 uIdleA; uniform vec3 uIdleB; uniform vec3 uIdleC;
    uniform vec3 uBoostA; uniform vec3 uBoostB; uniform vec3 uBoostC;
    uniform vec3 uCore;
    uniform float uTime;
    varying vec2 vUv;
    varying float vFacing;
    varying float vHeat;
    void main() {
      float t = clamp(vUv.y, 0.0, 1.0);
      vec3 a = mix(uIdleA, uBoostA, vHeat);
      vec3 b = mix(uIdleB, uBoostB, vHeat);
      vec3 c = mix(uIdleC, uBoostC, vHeat);
      vec3 col = t < 0.45 ? mix(a, b, t / 0.45) : mix(b, c, (t - 0.45) / 0.55);
      // white-hot core down the axis (facing ≈ 1 at the centre of the cone from the chase cam)
      float core = smoothstep(0.55, 0.95, vFacing) * (1.0 - smoothstep(0.2, 0.75, t));
      col = mix(col, uCore, core * (0.6 + 0.3 * vHeat));
      float bands = 0.72 + 0.28 * sin(t * 24.0 - uTime * 40.0 + vUv.x * 12.566);
      float fall = pow(1.0 - t, 1.25);
      float edge = pow(smoothstep(0.0, 0.55, vFacing), 1.1);
      float alpha = clamp((0.8 + 0.2 * vHeat) * fall * edge * mix(1.0, bands, t), 0.0, 1.0);
      gl_FragColor = vec4(col * (1.1 + 0.35 * vHeat), alpha);
      #include <colorspace_fragment>
    }
  `;
  const RIVAL_MOUTH_VS = /* glsl */ `
    attribute float aHeat;
    varying vec2 vUv;
    varying float vHeat;
    void main() {
      vUv = uv;
      vHeat = aHeat;
      gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0);
    }
  `;
  const RIVAL_MOUTH_FS = /* glsl */ `
    uniform vec3 uHot; uniform vec3 uRimIdle; uniform vec3 uRimBoost;
    varying vec2 vUv;
    varying float vHeat;
    void main() {
      float r = length(vUv - 0.5) * 2.0;
      float a = 0.9 * (1.0 - smoothstep(0.7, 1.0, r));
      vec3 col = mix(uHot, mix(uRimIdle, uRimBoost, vHeat), smoothstep(0.15, 0.95, r));
      gl_FragColor = vec4(col * (1.0 + 0.45 * vHeat), a);
      #include <colorspace_fragment>
    }
  `;
  const rivalFlameGeo = trackGeo(flameGeo.clone());
  const rivalMouthGeo = trackGeo(mouthGeo.clone());
  const rivalHeatFlame = new THREE.InstancedBufferAttribute(new Float32Array(RIVAL_PLUME_MAX), 1);
  const rivalHeatMouth = new THREE.InstancedBufferAttribute(new Float32Array(RIVAL_PLUME_MAX), 1);
  rivalHeatFlame.setUsage(THREE.DynamicDrawUsage);
  rivalHeatMouth.setUsage(THREE.DynamicDrawUsage);
  rivalFlameGeo.setAttribute("aHeat", rivalHeatFlame);
  rivalMouthGeo.setAttribute("aHeat", rivalHeatMouth);
  const rivalFlameMat = new THREE.ShaderMaterial({
    vertexShader: RIVAL_FLAME_VS,
    fragmentShader: RIVAL_FLAME_FS,
    uniforms: {
      uIdleA: { value: PAL_IDLE.sA.clone() }, uIdleB: { value: PAL_IDLE.sB.clone() }, uIdleC: { value: PAL_IDLE.sC.clone() },
      uBoostA: { value: PAL_BOOST.sA.clone() }, uBoostB: { value: PAL_BOOST.sB.clone() }, uBoostC: { value: PAL_BOOST.sC.clone() },
      uCore: { value: new THREE.Color(0xffffff) },
      uTime: { value: 0 },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });
  const rivalMouthMat = new THREE.ShaderMaterial({
    vertexShader: RIVAL_MOUTH_VS,
    fragmentShader: RIVAL_MOUTH_FS,
    uniforms: {
      uHot: { value: new THREE.Color(0xffffff) },
      uRimIdle: { value: PAL_IDLE.sB.clone() },
      uRimBoost: { value: PAL_BOOST.sB.clone() },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });
  const rivalFlames = new THREE.InstancedMesh(rivalFlameGeo, rivalFlameMat, RIVAL_PLUME_MAX);
  rivalFlames.name = "rivalPlumeFlames";
  const rivalMouths = new THREE.InstancedMesh(rivalMouthGeo, rivalMouthMat, RIVAL_PLUME_MAX);
  rivalMouths.name = "rivalPlumeMouths";
  for (const im of [rivalFlames, rivalMouths]) {
    im.count = 0;
    im.frustumCulled = false;
    im.matrixAutoUpdate = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(im);
  }
  rivalFlames.renderOrder = 2;
  rivalMouths.renderOrder = 1;
  type RivalPlume = { hp: THREE.Object3D; group: THREE.Object3D; mouthR: number; mouthZ: number; rival: number; boost: number; phase: number };
  const rivalPlumes: RivalPlume[] = [];
  const rivalRigged = new WeakSet<THREE.Object3D>();
  let rivalScanT = 0;
  const scanRivalHardpoints = () => {
    aiRacerGroups.forEach((ai, rival) => {
      ai.group.traverse((o) => {
        if (!/^thruster(L|R|C|L2|R2|L3|R3)$/.test(o.name) || o === thrusterL || o === thrusterR) return; // [qa-r3] + GLB extra thrusters; [drive-feel meshy-rivals] + CZ L3/R3
        if (rivalRigged.has(o) || rivalPlumes.length >= RIVAL_PLUME_MAX) return;
        rivalRigged.add(o);
        rivalPlumes.push({ hp: o, group: ai.group, mouthR: plumeMouthR(o), mouthZ: plumeMouthZ(o), rival, boost: 0, phase: rivalPlumes.length * 1.37 });
      });
    });
  };
  const _rpM = new THREE.Matrix4();
  const _rpS = new THREE.Matrix4();
  const _rpK = new THREE.Matrix4();
  const updateRivalPlumes = (dt: number) => {
    rivalScanT -= dt;
    if (rivalScanT <= 0) {
      rivalScanT = 0.5;
      // Drop hardpoints that left the scene (model swapped), then pick up new ones.
      for (let i = rivalPlumes.length - 1; i >= 0; i--) {
        let o: THREE.Object3D | null = rivalPlumes[i]!.hp;
        while (o && o !== scene) o = o.parent;
        if (!o) rivalPlumes.splice(i, 1);
      }
      scanRivalHardpoints();
    }
    rivalFlameMat.uniforms.uTime.value = fxTime;
    const states = rivalPlumes.length ? rivalField.getRivalStates() : [];
    let n = 0;
    for (const rp of rivalPlumes) {
      if (!rp.group.visible) continue;
      const boosting = !!states[rp.rival]?.boosting;
      rp.boost = THREE.MathUtils.lerp(rp.boost, boosting ? 1 : 0, fxLerp(boosting ? 12 : 4.5, dt));
      const f = 1 + Math.sin(fxTime * 17 + rp.phase) * 0.04 + Math.sin(fxTime * 29 + rp.phase * 2.1) * 0.025;
      const len = THREE.MathUtils.lerp(0.62, 1.9, rp.boost) * f;
      const sr = rp.mouthR * 1.25 * (1 + rp.boost * 0.1) * f;
      rp.hp.updateWorldMatrix(true, false);
      _rpM.copy(rp.hp.matrixWorld).multiply(_rpS.makeTranslation(0, 0, rp.mouthZ));
      rivalFlames.setMatrixAt(n, _rpS.copy(_rpM).multiply(_rpK.makeScale(sr, sr, len)));
      _rpM.multiply(_rpS.makeTranslation(0, 0, 0.025));
      _rpS.makeScale(rp.mouthR * 0.95, rp.mouthR * 0.95, 1);
      rivalMouths.setMatrixAt(n, _rpM.multiply(_rpS));
      rivalHeatFlame.setX(n, rp.boost);
      rivalHeatMouth.setX(n, rp.boost);
      n++;
    }
    rivalFlames.count = n;
    rivalMouths.count = n;
    rivalFlames.visible = rivalMouths.visible = n > 0;
    if (n > 0) {
      rivalFlames.instanceMatrix.needsUpdate = true;
      rivalMouths.instanceMatrix.needsUpdate = true;
      rivalHeatFlame.needsUpdate = true;
      rivalHeatMouth.needsUpdate = true;
    }
  };
  /** Exhaust FX Grok r1: frees what the shipGroup traverse can't reach (rival plume instancing). */
  const disposeExhaustFx = () => {
    exhaustR3.dispose(); // Exhaust FX R3
    fxWallUnsub();
    fxContactUnsub();
    rivalPlumes.length = 0;
    for (const im of [rivalFlames, rivalMouths]) {
      scene.remove(im);
      im.geometry.dispose();
      (im.material as THREE.Material).dispose();
      im.dispose();
    }
  };

  // Exhaust FX R3 E1: hull / hardpoints / shield follow the T1 surface normal (D1 fdSurf), D1 heading ψ and
  // D1's visual lean (userData.bank minus its surface roll) via spikeExhaustR3.applySurfaceLevel.
  // Legacy rail A/B (?spikeDebug setLegacyLateral) keeps world up + travel dir (old behaviour).
  const fxLevelRig = { group: shipGroup, hull: hullRoot, hardpoints: thrusterHardpoints, shield: shieldMesh, shieldShards, hullY: HULL_Y };
  const fxNormal = () => (legacyLateral ? null : fdSurf.normal);
  const fxHeading = () =>
    legacyLateral ? Math.atan2(lookAhead.x - shipGroup.position.x, lookAhead.z - shipGroup.position.z) : fd.heading;
  const fxGroundY = () => (legacyLateral ? shipGroup.position.y - HULL_Y : fdSurf.y);
  // Airtime: Drive Feel G7 flag if/when it exists, a real gap above the surface, or the T2 kicker flight window.
  const fxKickers = (trackCurve as unknown as { userData?: { kickers?: { tLip: number; tLand: number }[] } }).userData?.kickers ?? [];
  const fxAirborne = () => {
    if (legacyLateral) return false;
    const f = fd as unknown as { airborne?: boolean; air?: boolean };
    if (f.airborne || f.air) return true;
    if (shipGroup.position.y - HULL_Y - fdSurf.y > 0.12) return true;
    const t = ((tParam % 1) + 1) % 1;
    return fxKickers.some((k) => (k.tLip <= k.tLand ? t >= k.tLip && t <= k.tLand : t >= k.tLip || t <= k.tLand));
  };
  const fxLeveller = createSurfaceLeveller();
  const levelShipVisuals = (dt: number) => {
    const bank = typeof shipGroup.userData.bank === "number" ? (shipGroup.userData.bank as number) : shipGroup.rotation.z;
    const n = fxNormal();
    const psi = fxHeading();
    fxLeveller.apply(fxLevelRig, { normal: n, heading: psi, roll: leanFromBank(bank, n, psi), airborne: fxAirborne(), dt });
  };
  const updateExhaustFx = (dt: number, speed01: number, isBoosting: boolean) => {
    fxTime += dt;
    levelShipVisuals(dt);
    updateShieldFx(dt);
    updateRivalPlumes(dt); // Grok r1
    updateNameTags(); // [opt A] name-tag distance fade
    // --- visual-only reads of Drive Feel state (HUD pip parity) ---
    const charging = (keys.drift || turnCharging) && driftCharge > 0 && !isBoosting;
    const tier = !charging
      ? 0
      : driftCharge >= DRIFT_CHARGE_PINK
        ? 4
        : driftCharge >= DRIFT_CHARGE_ORANGE
          ? 3
          : driftCharge >= DRIFT_CHARGE_BLUE
            ? 2
            : 1;
    if (tier > fxPrevTier && tier >= 2) fireTierBurst(tierPal(tier).spark, tier >= 3 ? 0.8 : 0.7); // Grok r1: small
    if (tier > fxPrevTier && tier >= 2) touchControlsBuzz?.(tier === 4 ? 40 : tier === 3 ? 30 : 20); // [mobile-thumb r3c] haptic on drift tier change (reads existing tiers only)
    fxPrevTier = tier;
    if (!fxRivalTap) {
      fxRivalTap = true;
      const origRivalUpdate = rivalField.update;
      rivalField.update = (...a: Parameters<RivalField["update"]>) => {
        const r = origRivalUpdate(...a);
        const c = (r as { contacts?: ShipContactEvent[] }).contacts;
        if (c?.length) fxContactQ.push(...c);
        return r;
      };
    }
    for (const c of fxContactQ) exhaustR3.shipContact(c);
    fxContactQ.length = 0;
    // Exhaust FX R3 E2: ground drift sparks — same `charging` gate as the nozzle tint, so colours flip on the same frame.
    if (!legacyLateral) { fxVel.x = fd.vx; fxVel.z = fd.vz; }
    exhaustR3.update(dt, {
      drifting: charging, driftCharge, driftDir: fd.driftDir, heading: fxHeading(),
      shipPos: shipGroup.position, groundY: fxGroundY(), normal: fxNormal(), speed01,
      shipVel: legacyLateral ? undefined : fxVel, airborne: fxAirborne(),
    });

    if (isBoosting && !fxPrevBoosting) {
      const badgeTxt = boostBadge.dataset.boostKind || "";
      const isMt = badgeTxt === "MINI-TURBO";
      fxMtTier =
        badgeTxt === DRIFT_MT_PINK_BADGE
          ? 4
          : isMt
            ? boostDurationActive >= DRIFT_MT_ORANGE - 1e-3
              ? 3
              : 2
            : 0;
      // Grok r1: MT release changes only length + heat (tier colour held) — no extra burst.
    }
    fxPrevBoosting = isBoosting;

    // Tint target: drift charge tier while holding, MT tier while MT boost runs.
    let tintTarget = 0;
    let tintTier = 0;
    if (tier > 0) {
      tintTier = tier;
      tintTarget = tier === 1 ? 0.45 : 0.88;
    } else if (isBoosting && fxMtTier) {
      tintTier = fxMtTier;
      tintTarget = 1;
    } else if (fxMtTier) {
      tintTier = fxMtTier; // ease out in MT color after MT ends
    }
    if (tintTier) lerpPal(palTint, palTint, tierPal(tintTier), fxLerp(16, dt));
    fxTintAmt = THREE.MathUtils.lerp(fxTintAmt, tintTarget, fxLerp(tintTarget > fxTintAmt ? 12 : 3.2, dt));
    if (!isBoosting && tier === 0 && fxTintAmt < 0.01) fxMtTier = 0;
    fxChargeAmt = THREE.MathUtils.lerp(fxChargeAmt, charging ? Math.min(1, driftCharge / DRIFT_CHARGE_ORANGE) : 0, fxLerp(8, dt));

    // Spin-out sputter (visual only): dim + stutter while spinning, relight on end.
    let spinProg = 0;
    if (fxSpinActive && fxSpinProgress) {
      try {
        spinProg = THREE.MathUtils.clamp(fxSpinProgress(), 0, 1);
      } catch {
        spinProg = 0;
      }
    }
    fxSpinDim = THREE.MathUtils.lerp(fxSpinDim, fxSpinActive ? 1 - spinProg * 0.6 : 0, fxLerp(fxSpinActive ? 14 : 6, dt));
    const sputter = fxSpinDim > 0.01
      ? 1 - fxSpinDim * (0.55 + 0.4 * (Math.sin(fxTime * 53.0) > 0.35 ? 1 : 0))
      : 1;
    // --- thrust envelope ---
    const moving = speed01 > 0.03 || keys.accel;
    const wantCruise = moving ? THREE.MathUtils.clamp(0.55 + speed01 * 0.45, 0.55, 1) : 0;
    const hyper = isBoosting && speed01 > 0.82;
    plumeAmt = THREE.MathUtils.lerp(plumeAmt, wantCruise, fxLerp(8, dt));
    plumeBoostAmt = THREE.MathUtils.lerp(plumeBoostAmt, isBoosting ? 1 : 0, fxLerp(isBoosting ? 12 : 4.5, dt));
    plumePulse += dt * (isBoosting ? 30 : 17);

    const boostMix = plumeBoostAmt;
    const thrust = Math.max(plumeAmt, boostMix) * sputter;
    const mtBlueTrim = fxMtTier === 2 ? 0.88 : 1; // blue MT a touch shorter than orange/boost
    // Idle ~0.85 · boost ~2.1 (≈2.4×) · hyper ~2.35
    const idleLen = 0.62 + speed01 * 0.16 + fxChargeAmt * 0.12; // Grok r1: short + warm
    const boostLen = (hyper ? 2.35 : 2.1) * mtBlueTrim;
    const len = THREE.MathUtils.lerp(idleLen, boostLen, boostMix);
    const width = 1 + boostMix * 0.12 + fxChargeAmt * 0.06; // Grok r1: boost = length + heat, not girth

    lerpPal(palOut, PAL_OWN ?? PAL_IDLE, PAL_OWN ?? PAL_BOOST, boostMix);
    lerpPal(palOut, palOut, palTint, fxTintAmt);

    // Grok r1: no longer mutates nozzleGlowMat / lip materials (ships share merged materials;
    // tinting them would tint every ship). Nozzle heat = our own mouth-disc mesh + material only.

    const flickerBase =
      1 + Math.sin(plumePulse) * 0.035 + Math.sin(plumePulse * 1.73 + 0.4) * 0.025 + Math.sin(plumePulse * 3.1) * 0.015;

    for (let i = 0; i < plumeRigs.length; i++) {
      const rig = plumeRigs[i]!;
      const f = flickerBase + Math.sin(plumePulse * 1.21 + rig.phase) * 0.03;
      const vis = thrust > 0.01;
      rig.root.visible = vis || rig.burstLife > 0;
      rig.sheath.visible = vis;
      rig.flame.visible = vis;
      rig.points.visible = vis;

      // Sheath (outer flame)
      const su = rig.sheathMat.uniforms;
      su.uTime.value = fxTime + rig.phase;
      su.uColA.value.copy(palOut.sA);
      su.uColB.value.copy(palOut.sB);
      su.uColC.value.copy(palOut.sC);
      su.uAlpha.value = thrust * f;
      su.uIntensity.value = 1.1 + boostMix * 0.3;
      su.uWobble.value = 0.1 + boostMix * 0.08;
      const sr = rig.mouthR * 1.3 * width; // flame leaves the bell at mouth radius, expands slightly
      rig.sheath.scale.set(sr * f, sr * f, len * f);

      // Hot core (white → tier)
      const cu = rig.flameMat.uniforms;
      cu.uTime.value = fxTime * 1.3 + rig.phase;
      cu.uColA.value.copy(palOut.cA);
      cu.uColB.value.copy(palOut.cB);
      cu.uColC.value.copy(palOut.cC);
      cu.uAlpha.value = thrust * (0.75 + boostMix * 0.25) * f;
      cu.uIntensity.value = 1.05 + boostMix * 0.45;
      const cr = rig.mouthR * 0.62 * (1 + boostMix * 0.12);
      rig.flame.scale.set(cr, cr, len * (0.6 + boostMix * 0.08) * f);

      // Grok r1: hot mouth disc inside the bell + a tiny accent sprite (no hull-sized halo)
      const mu = rig.mouthMat.uniforms;
      mu.uHot.value.copy(palOut.cA);
      mu.uRim.value.copy(palOut.sB);
      mu.uAlpha.value = Math.min(1, thrust * (0.8 + boostMix * 0.2)) * f;
      mu.uIntensity.value = 1.0 + boostMix * 0.5;
      rig.mouth.visible = vis;
      rig.coreMat.color.copy(palOut.cA);
      rig.coreMat.opacity = thrust * (0.22 + boostMix * 0.25);
      const ms = rig.mouthR * (2.0 + boostMix * 0.5);
      rig.core.scale.set(ms, ms, 1);

      // Trailing sparks: more + faster on boost, spray while drift charging
      rig.pointsMat.color.copy(palOut.spark);
      rig.pointsMat.opacity = thrust * (0.12 + boostMix * 0.6 + fxChargeAmt * 0.45);
      rig.pointsMat.size = 0.05 + boostMix * 0.04 + fxChargeAmt * 0.03;
      const pos = rig.points.geometry.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      const scroll = (1.4 + boostMix * 4.2 + fxChargeAmt * 1.5) * dt;
      const maxZ = len * 1.35 + 0.2;
      const spread = rig.mouthR * (1.2 + boostMix * 0.8 + fxChargeAmt * 1.2);
      for (let p = 0; p < arr.length; p += 3) {
        arr[p + 2] += scroll * (0.6 + (p % 7) * 0.08);
        arr[p] *= 1 + dt * 0.8;
        arr[p + 1] *= 1 + dt * 0.8;
        if (arr[p + 2] > maxZ) {
          arr[p] = (Math.random() - 0.5) * spread;
          arr[p + 1] = (Math.random() - 0.5) * spread;
          arr[p + 2] = Math.random() * 0.15;
        }
      }
      pos.needsUpdate = true;

      // Tier burst
      if (rig.burstLife > 0) {
        rig.burstLife = Math.max(0, rig.burstLife - dt / 0.42);
        const bp = rig.burst.geometry.attributes.position as THREE.BufferAttribute;
        const ba = bp.array as Float32Array;
        const v = rig.burstVel;
        const drag = Math.exp(-4.5 * dt);
        for (let p = 0; p < ba.length; p += 3) {
          ba[p] += v[p]! * dt;
          ba[p + 1] += v[p + 1]! * dt;
          ba[p + 2] += v[p + 2]! * dt;
          v[p] = v[p]! * drag;
          v[p + 1] = v[p + 1]! * drag - 3.2 * dt;
          v[p + 2] = v[p + 2]! * drag;
        }
        bp.needsUpdate = true;
        rig.burstMat.opacity = Math.pow(rig.burstLife, 0.7);
        rig.burstMat.size = 0.1 + rig.burstLife * 0.1;
        if (rig.burstLife <= 0) rig.burst.visible = false;
      }
    }
  };

  // AI rival billboards (7) — never AI dogelon as player
  const aiRacerGroups: { group: THREE.Group; tOff: number; side: number }[] = [];
  // Ships pass2 (Rocket Ships art): rival PNGs are now a shared 1024x640 canvas with
  // equal visible mass, so aspect is identical for all 7. Dropped the old `* 0.55`
  // horizontal squash (art now displays undistorted) and resized 2.2 -> 1.6 so hull
  // length ~= player Lock A length; y 1.05 -> 0.75 keeps belly near player hover line.
  // Visual-only: no effect on AI placement, speed, or collision.
  const makeAiSprite = (tex: THREE.Texture, scale = 1.6) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: true,
      alphaTest: 0.08,
    });
    const sprite = new THREE.Sprite(mat);
    const aspect = (tex.image?.width || 16) / (tex.image?.height || 9);
    sprite.scale.set(scale * aspect, scale, 1);
    sprite.position.y = 0.75;
    return sprite;
  };
  // [drive-feel glb] name tags: one CanvasTexture sprite per rival, fixed screen size (sizeAttenuation off), depth-tested.
  const tagTextures: THREE.Texture[] = [];
  const nameTags: THREE.Sprite[] = [];
  const _tagP = new THREE.Vector3();
  /** [opt A] full opacity within TAG_NEAR_M of the camera, gone by TAG_FAR_M. */
  const TAG_NEAR_M = 25;
  const TAG_FAR_M = 60;
  const updateNameTags = () => {
    for (const t of nameTags) {
      t.getWorldPosition(_tagP);
      const dist = _tagP.distanceTo(camera.position);
      const a = THREE.MathUtils.clamp((TAG_FAR_M - dist) / (TAG_FAR_M - TAG_NEAR_M), 0, 1);
      (t.material as THREE.SpriteMaterial).opacity = a;
      t.visible = a > 0.01;
    }
  };
  const addNameTag = (g: THREE.Group, name: string, person = false) => {
    const cv = document.createElement("canvas");
    cv.width = 256;
    cv.height = 64;
    const cx = cv.getContext("2d");
    if (!cx) return;
    cx.font = "bold 34px system-ui, sans-serif";
    const w = Math.min(248, cx.measureText(name).width + 28);
    cx.fillStyle = "rgba(10,12,20,0.72)";
    cx.beginPath();
    cx.roundRect?.((256 - w) / 2, 8, w, 48, 12);
    cx.fill();
    cx.textAlign = "center";
    cx.textBaseline = "middle";
    cx.lineJoin = "round";
    cx.lineWidth = 6;
    cx.strokeStyle = "#0b1530";
    cx.strokeText(name, 128, 33);
    cx.fillStyle = person ? "#7dffb0" : "#ffd23a";
    cx.fillText(name, 128, 33);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tagTextures.push(trackOwned(tex));
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, sizeAttenuation: false }));
    spr.name = "nameTag";
    spr.scale.set(0.16, 0.04, 1);
    spr.position.y = 1.75;
    spr.renderOrder = 5;
    g.add(spr);
    nameTags.push(spr);
  };
  let pickedShip = "dogelon";
  try { pickedShip = window.localStorage.getItem("drr-sprite") || "dogelon"; } catch { /* ignore */ }
  const myId = () => ((GLB_RIVAL_IDS as readonly string[]).includes(pickedShip) ? pickedShip : "dogelon");
  const FIELD_IDS: readonly GlbShipId[] = spikeMode === "trial" ? [] : RACER_IDS.map((id) => (id === pickedShip ? "dogelon" : id));
  racersTotal = FIELD_IDS.length;
  const fieldCount = FIELD_IDS.length + 1;
  const forcedGridSlot = (() => {
    if (!(import.meta.env.DEV && typeof location !== "undefined")) return undefined;
    const raw = new URLSearchParams(location.search).get("spikeGrid");
    if (raw == null || raw === "" || raw === "random") return undefined;
    const n = Number(raw);
    return Number.isInteger(n) ? n : undefined;
  })();
  const gridSeedParam = (() => {
    if (!(import.meta.env.DEV && typeof location !== "undefined")) return undefined;
    const raw = new URLSearchParams(location.search).get("spikeGridSeed");
    if (raw == null || raw === "") return undefined;
    const n = Number(raw);
    return Number.isFinite(n) ? (n >>> 0) : undefined;
  })();
  let gridDeal = spikeMode === "trial" || FIELD_IDS.length === 0
    ? { seed: 0, playerSlot: 0, rivalSlots: [] as number[] }
    : dealGridSlots(fieldCount, gridSeedParam, forcedGridSlot);
  if (net) gridDeal = { seed: 0, playerSlot: net.slots[myId()] ?? 0, rivalSlots: FIELD_IDS.map((id, i) => net.slots[id] ?? i + 1) };
  FIELD_IDS.forEach((id, i) => {
    const g = new THREE.Group();
    scene.add(g);
    aiRacerGroups.push({ group: g, tOff: (0.11 + i * 0.12) % 1, side: i % 2 === 0 ? 1 : -1 });
    const markRival = () => { racersDone += 1; pushBoot(); };
    addNameTag(g, net?.nameOf(id) ?? GLB_SHIP_NAMES[id] ?? id.toUpperCase(), !!net?.nameOf(id));
    mountRivalGlb(g, id, gltfLoader, () => {
      failBoot(`Racer ${id} failed to load`);
    }, markRival, net?.buildOf(id) ?? null);
  });

  // Drive Feel rivals v1 — competitive AI (src/game/spikeRivals.ts). Replaces the
  // old fixed-tOff followers; groups/sprites above are unchanged.
  const packMech = mountPackMech(trackCurve, scene, MAX_SPEED);
  const rivalField: RivalField = createRivalField(
    trackCurve,
    trackLength,
    aiRacerGroups.map((a) => a.group),
    {
      maxSpeed: MAX_SPEED,
      accel: ACCEL,
      lateralMax: roadW.variable ? roadW.max + STEER_PAST_EDGE : LATERAL_LIMIT, // fallback only: lateralMaxAt (below) is what runs
      lineScale: LATERAL_MAX, // unused by spikeRivals v2 (kept for the type); lines come from roadHalfWidthAt
      // Drive Feel r1: width-aware line/grid/coin bounds, same steer limit + off-road rule as the player.
      roadHalfWidthAt: roadW.at,
      lateralMaxAt: (t: number) => roadW.at(t) + STEER_PAST_EDGE,
      lateralRateMulAt: (t: number) => (roadW.variable ? Math.pow(Math.max(1, roadW.at(t) / 3.5), 0.8) : 1), // OPTION A: rivals get the same authority
      offroad: (s: number, d: number, dt: number, b: boolean) => applyOffroad(s, d, dt, b, MAX_SPEED),
      packSteer: (info) => packMech.rivalSteer(info),
      packSpeed: (info) => packMech.rivalSpeed(info),
      packPlace: (r, index) => packMech.rivalPlace(r, index),
      playerId: myId(),
      playerMass: tune.fx.mass,
      slipRate: tune.fx.slip,
      net: net ? (id) => net.drive(id) : undefined,
      // DEV-only ?spikeAi=easy|normal|hard|legacy wins over the HUD pick (A/B checks); prod = Arcade HUD's aiDifficulty.
      difficulty:
        ((import.meta.env.DEV && typeof location !== "undefined"
          ? new URLSearchParams(location.search).get("spikeAi")
          : null) as RivalDifficulty | null) ??
        opts.aiDifficulty ??
        undefined,
      // Coin Hunt: first live coin ≥ aheadM past t. coinLateralNear skips coins < 0.004 lap ahead, hence the offset.
      seekCoinAhead:
        spikeMode === "coins"
          ? (t: number, aheadM: number) => pickups.coinLateralNear(t - 0.004 + aheadM / trackLength)
          : undefined,
      boostMult: BOOST_MULT,
      boostDuration: BOOST_DURATION,
      boostCooldown: BOOST_COOLDOWN,
      driftMinSpeed: DRIFT_MIN_SPEED,
      driftSpeedDrag: DRIFT_SPEED_DRAG,
      driftChargeBlue: DRIFT_CHARGE_BLUE,
      driftChargeOrange: DRIFT_CHARGE_ORANGE,
      driftMtBlue: DRIFT_MT_BLUE,
      driftMtOrange: DRIFT_MT_ORANGE,
      driftMtMultBlue: DRIFT_MT_MULT_BLUE,
      driftMtMultOrange: DRIFT_MT_MULT_ORANGE,
      driftChargePink: DRIFT_CHARGE_PINK,
      driftMtPink: DRIFT_MT_PINK,
      driftMtMultPink: DRIFT_MT_MULT_PINK,
      seekCoin:
        spikeMode === "coins"
          ? (t) => pickups.coinLateralNear(t)
          : undefined,
    },
    FIELD_IDS,
    1337,
    gridDeal.rivalSlots,
  );
  if (SPIKE_SHIPS_3D) for (const a of aiRacerGroups) for (const ch of a.group.children) if ((ch as THREE.Sprite).isSprite && ch.name !== "nameTag") { ch.position.set(0, RIVAL_MOUNT_Y, -1.15); ch.visible = RIVAL_BOOST_GLOW; } // Rocket Ships: rival boost glow sat at group +Z 0.9 (= ahead of the nose); move it behind the 3D stern
  /** Rivals hold on the grid until the player first accelerates (until spikeTrack countdown lands). */
  let rivalsRaceStarted = false;
  // Drive Feel step: live lateral limits (debug can toggle the legacy ±1.21 clamp for A/B).
  // r1 task 12: initial limits come from the spawn half-width too (2.3 / 2.054 only without width data);
  // simStep re-derives them every frame from hwNow, so nothing clamps at 2.3 on a variable-width course.
  let latWall = roadW.variable ? roadW.at(0) + SHOULDER_WALL_PAST_EDGE : LATERAL_WALL;
  let latLimit = roadW.variable ? roadW.at(0) + STEER_PAST_EDGE : LATERAL_LIMIT;
  let legacyLateral = false; // ?spikeDebug A/B only
  // ?spikeDebug-only isolation toggles for deterministic feel tests (default off = normal game).
  let debugNoDash = false;
  let debugNoContact = false;
  let rivalsPrevRaceState: string | null = null;
  // Drive Feel rocket start (fed by spikeTrack's countdown).
  const rocketStart = createRocketStart();
  const countdownOf = createCountdownAdapter();
  let rocketStallT = 0;
  // Off-road edge: Track Mesh's shared trackEdgeInfo (spikeTrack.ts), half-width
  // = buildKenneyTrack roadWidth / 2 ≈ 2.03. Idempotent; createSpikeTrack re-configures.
  configureTrackEdge(trackCurve, TRACK_RADIUS * 3.0);

  // Spike Art FX: init (item boxes + coins, edge speed lines, offroad ground)
  const pickups = createPickups({ coinReach: tune.fx.reach, ...(spikeMode === "trial" ? { boxRows: [], coinLines: [] } : {}), scene, curve: trackCurve, ...(roadW.variable ? { lateralMaxAt: (t: number) => COIN_LAT_FRAC * roadW.at(t) } : { lateralMax: LATERAL_MAX }), roadHalfWidth: roadW.variable ? roadW.min : (TRACK_RADIUS * 3) / 2, pickupHints: (trackCurve as unknown as { userData?: { pickupHints?: number[] } }).userData?.pickupHints });
  const speedFx = createSpeedFx(camera, scene);
  const courseBox = new THREE.Box3().setFromPoints(trackCurve.getPoints(64));
  const courseSpan = Math.max(courseBox.max.x - courseBox.min.x, courseBox.max.z - courseBox.min.z);
  const courseCenter = courseBox.getCenter(new THREE.Vector3());
  // Generated worlds replace every ground texture, so do not download the old set (about 18 MB).
  const noTextures = { load: () => new THREE.Texture() } as unknown as THREE.TextureLoader;
  const offroad = createOffroad(scene, WORLDS[opts.theme ?? "highway"] ? noTextures : loader, {
    curve: trackCurve,
    radius: courseSpan * 0.75 + 80,
    center: { x: courseCenter.x, z: courseCenter.z },
  });
  const itemRivalGroups = aiRacerGroups.map((a) => a.group); // Item Juice: rival visuals (allocated once)
  const racerAt = (i: number) => (i < 0 ? myId() : FIELD_IDS[i] ?? "");
  const throwAim = { side: 0, back: false };
  let allowItem = () => true;
  let liveCoinsNow = () => 0;
  let racerGone = (_i: number) => false;
  const spikeItems = createSpikeItems({ scene, container, curve: trackCurve, trackLength, shipGroup, getPlayer: () => ({ t: tParam, lateral, speed }), requestBoost: (d, b) => startBoost(d, BOOST_MULT, b), nudgePlayerLateral: (d: number) => { if (legacyLateral) lateral += d; else fdPushRight(d); }, getRivals: () => itemRivalGroups, rivalNames: FIELD_IDS.map((id) => net?.nameOf(id) ?? GLB_SHIP_NAMES[id] ?? id), getPlace: () => ({ position: rivalField.playerPosition(), total: rivalField.total() }), aiItems: true, perks: { luck: tune.fx.luck, tough: tune.power === "paws", second: tune.power === "second" }, onEvent: (kind, owner, victim, result) => {
    if (owner === -1 && result === "hit" && victim >= 0) { tally.hits += 1; feat("hit"); feat(`hit:${kind}`); }
    if (victim === -1 && result === "blocked") feat("block");
  }, onRivalHit: (i: number) => { rivalField.hitRival(i); if (spikeMode === "coins") pickups.dropRivalCoins(i, 3); },
    canUseItem: () => allowItem(),
    isNet: net ? (i: number) => i >= 0 && rivalField.isNet(i) : undefined,
    onItemUsed: net ? (o: number, id: string, v: number) => net.use(racerAt(o), id, v < -1 ? "" : racerAt(v)) : undefined,
    liveCoins: () => liveCoinsNow(),
    isAirborne: (i: number) => i < 0 && fd.airborne,
    racerGone: (i: number) => racerGone(i),
    // Drive Feel R3: world-space writers + Item Juice hooks (I1 slowPlayer/onPlayerSpin, I3 boostRival, I4 heading/pull).
    applyPlayerPull: (v: THREE.Vector3) => { if (legacyLateral) { const f = fdFrame(tParam); lateral += v.x * f.right.x + v.z * f.right.z; } else { fd.pushX += v.x; fd.pushZ += v.z; } },
    getPlayerHeading: () => fdHeadingVec.set(Math.sin(fd.heading), 0, Math.cos(fd.heading)),
    getThrowAim: () => ({ side: throwAim.back ? 0 : throwAim.side, back: throwAim.back }),
    slowPlayer: (mul: number, lockSec: number) => { if (isShielded()) return; speed *= mul; fd.vx *= mul; fd.vz *= mul; fd.steerLockT = Math.max(fd.steerLockT, lockSec); fd.steerSm = 0; if (fd.driftActive) { fd.driftActive = false; fd.driftCancelled = true; driftCharge = 0; } },
    onPlayerSpin: (phase: string) => { fd.spinPhase = phase; if (phase === "start") tally.spins += 1; },
    boostRival: (i: number, sec: number, m: number) => rivalField.boostRival(i, sec, m),
    dragRival: (i: number, sec: number, m: number) => rivalField.dragRival(i, sec, m),
    shake: (power: number) => shakeBy(power),
    racerId: (i: number) => (i < 0 ? myId() : FIELD_IDS[i] ?? ""),
    isRivalBoosting: (i: number) => rivalField.isRivalBoosting(i),
    getRivalSpeed: (i: number) => rivalField.rivalSpeed(i),
    getRivalPersona: (i: number) => rivalField.personaOf(i),
  }); // Item Juice (+ Drive Feel rival slowdown; r2: magnet nudgePlayerLateral)
  net?.onEvent((e) => {
    if (disposed) return;
    if (e.k === "horn") return void Sfx.sfxHorn(e.o, 0.55);
    const o = FIELD_IDS.indexOf(e.o as GlbShipId), v = e.v === myId() ? -1 : e.v ? FIELD_IDS.indexOf(e.v as GlbShipId) : -2;
    if (o >= 0 && rivalField.isNet(o)) spikeItems.netUse(o, e.i as Parameters<typeof spikeItems.netUse>[1], v < -1 || (e.v && v === -1 && e.v !== myId()) ? -2 : v);
  });
  /** Online: hear how the others look, and tell them about the racers driven here. */
  const stepNet = () => {
    if (!net) return;
    FIELD_IDS.forEach((id, i) => { const f = net.flags(id); if (f) spikeItems.netFlags(i, f.spin, f.shield, f.star); });
    if (!net.due()) return;
    const lv = fd.vx * fdFrame(tParam).right.x + fd.vz * fdFrame(tParam).right.z;
    net.send([
      { id: myId(), d: { p: rivalField.myProgress(), lat: lateral, v: speed, lv, drift: fd.driftActive ? Math.sign(fd.yawRate) || 1 : 0, boost: boosting, air: fd.airborne ? Math.max(0, fd.py - fdSurf.y) : 0 }, f: spikeItems.myFlags() },
      ...FIELD_IDS.map((id, i) => ({ id, d: { ...rivalField.netState(i), air: 0 }, f: spikeItems.aiFlags(i) })).filter((_, i) => !rivalField.isNet(i)),
    ]);
  };
  const itemJuiceUnsubs = [pickups.onCoin((e) => { spikeItems.onCoinCollected(e.pos); feat("coin"); }), pickups.onBox((e) => { spikeItems.onBoxCollected(e.pos); feat("crate"); }), onMiniTurbo((tier) => { feat("turbo"); if (tier !== "blue") feat("orange"); if (tier === "pink") feat("pink"); }), pickups.onRivalBox((e) => spikeItems.notifyRivalItem(e.rivalIndex))];

  // --- Pass A drive state + Drive Feel v1 + MK-bar v2 drift/rubber ---
  const keys = {
    accel: false,
    brake: false,
    left: false,
    right: false,
    boost: false,
    drift: false,
  };
  // [drive-feel autodrift] begin — keys.drift = manual (Shift / ⚡ pad) OR the auto-drift hold. Writers set the manual part only.
  const AUTO_DRIFT_HOLD_S = 0.2; // full steer held this long (s) …
  const AUTO_DRIFT_MIN_V = 12; // … at ≥ this speed (m/s) while accelerating
  const AUTO_DRIFT_RELEASE_S = 0.1; // opposite steer longer than this releases (neutral releases at once)
  const autoDrift = {
    on: (() => {
      if (typeof opts.autoDrift === "boolean") return opts.autoDrift;
      try {
        const q = new URLSearchParams(window.location.search).get("autoDrift");
        if (q === "1") return true;
        if (q === "0") return false;
        // Off unless chosen: on a phone it slid the ship into the barrier in most bends. A hard hold still charges the turbo.
        return window.localStorage.getItem("drr-auto-drift") === "1";
      } catch {
        return false;
      }
    })(),
    held: false, dir: 0, side: 0, t: 0, offT: 0, neutralT: 0, starts: 0, releases: 0,
    manual: (): boolean => false,
  };
  {
    let manualDrift = false;
    autoDrift.manual = () => manualDrift;
    Object.defineProperty(keys, "drift", { get: () => manualDrift || autoDrift.held, set: (v: boolean) => { manualDrift = v; }, enumerable: true, configurable: true });
  }
  (window as unknown as { __driveFeelAutoDrift?: typeof autoDrift & { keys: typeof keys } }).__driveFeelAutoDrift = Object.assign(autoDrift, { keys }); // debug read-only view
  // [drive-feel autodrift] end
  /** [mobile-analog] analog steer axis −1 (left) … +1 (right); null = use digital keys.left/right. */
  let steerAxis: number | null = null;
  // Desktop keys use the same clock ramp as hold-side touch: 0→0.55 in 80 ms, then to 1.0 over 140 ms.
  // Release sheds 0.82 of full lock in 90 ms. A side change eases through 0 in 70 ms.
  let keyAxis = 0;
  let yawNow = 0;
  let camRoll = 0;
  let keySign: -1 | 0 | 1 = 0;
  let keyMode: "hold" | "cross" | "release" = "release";
  let keyRampAt = 0;
  let keyCrossT = 0;
  let keyCrossFrom = 0;
  let keyCrossSign: -1 | 1 = 1;
  const keyRampValue = (sign: number, ms: number) => {
    if (ms <= 80) return sign * (0.55 * (ms / 80));
    const u = Math.min(1, (ms - 80) / 140);
    return sign * (0.55 + 0.45 * Math.pow(u, 1.85));
  };
  const stepKeyAxis = (digital: number, nowMs: number, dtMs: number) => {
    const sign: -1 | 0 | 1 = digital < 0 ? -1 : digital > 0 ? 1 : 0;
    if (sign !== 0) {
      if (keyMode === "cross") {
        if (sign !== keyCrossSign) { keyCrossFrom = keyAxis; keyCrossSign = sign; keyCrossT = 0; }
        keyCrossT += dtMs;
        if (keyCrossT >= 70) {
          keyMode = "hold";
          keySign = sign;
          keyRampAt = nowMs;
          keyAxis = keyRampValue(sign, 0);
        } else keyAxis = keyCrossFrom * (1 - keyCrossT / 70);
      } else if (keySign !== 0 && sign !== keySign) {
        keyMode = "cross";
        keyCrossFrom = keyAxis;
        keyCrossSign = sign;
        keyCrossT = 0;
      } else {
        if (keyMode !== "hold" || keySign !== sign) {
          keyMode = "hold";
          keySign = sign;
          keyRampAt = nowMs;
        }
        keyAxis = keyRampValue(sign, nowMs - keyRampAt);
      }
    } else {
      keyMode = "release";
      keySign = 0;
      const step = (0.82 / 90) * dtMs;
      if (Math.abs(keyAxis) <= step) keyAxis = 0;
      else keyAxis -= Math.sign(keyAxis) * step;
    }
    if (Math.abs(keyAxis) < 0.004) keyAxis = 0;
    return keyAxis;
  };
  let tParam = 0;
  let speed = 0;
  let lateral = 0;
  // Drive Feel R3 D1: free-heading kart state (player only). World XZ position, heading ψ
  // (nose = (sin ψ, 0, cos ψ); + right turn = ψ decreasing), planar velocity, smoothed steer,
  // locked drift direction. tParam / lateral are now PROJECTIONS of pos (trackEdgeInfo).
  const fd = {
    px: 0, pz: 0, heading: 0, vx: 0, vz: 0,
    yawRate: 0, // rad/s, + = nose turning right
    steerSm: 0, driftActive: false, driftDir: 0, driftCancelled: false,
    slip: 0, // rad, signed angle nose → velocity
    knockT: 0, lowGripT: 0, steerLockT: 0, spinPhase: "" as string,
    pushX: 0, pushZ: 0,
    camYaw: 0,
    offDist: 0, hw: 6, wallLat: 8,
    wallHits: 0, lastWallEvtS: -99,
    lastWall: null as null | { angleDeg: number; speedBefore: number; speedAfter: number; side: number; atS: number },
    wallContact: false,
    surfaceGap: 0, windowEdgeHits: 0, camClamps: 0 as number | undefined, camGroundClamps: 0 as number | undefined, camGroundGap: 0 as number | undefined,
    // Addendum G state
    zone: "road" as string, capMul: 1, driftSlipMag: 0, driftHard: 0.5, chargeMul: 1, steerDampT: 0,
    wallClass: "" as string, deepDriftCancels: 0, boostCancels: 0, lastBoostCancel: "" as string,
    wrongT: 0, // D6: seconds of travelling backwards with the nose backwards
    // Rocket Ships R2 merge QA counters
    rsContacts: 0, rsTouchFrames: 0, rsFreshHits: 0, rsBumpSfx: 0,
    // R3 slope block: vertical state (D5/G7), drift hop (G1), camera FOV ease (G8)
    py: 0, vy: 0, vInit: false, airborne: false, airT: 0, sinceLand: 99, pitchVis: 0,
    launch: null as null | { x: number; z: number; t: number; deg: number; speed: number },
    lastAir: null as null | { airS: number; airGapS: number; carryM: number; launchDeg: number; impactNormalV: number; planarBefore: number; planarAfter: number; tangentBefore: number; alongAfter: number; tLand: number },
    airCount: 0, airOutsideKicker: 0, airGapT: -1, launchVh: 0,
    hopT: -1, hopDir: 0, postHopT: -1, prevDriftKey: false, hopY: 0, hops: 0,
    fovBoost: 0,
  };
  const fdKickers = ((trackCurve as unknown as { userData?: { kickers?: { t0: number; t1: number; tLip: number; tLand: number }[] } }).userData?.kickers ?? []).slice();
  const fdHoles = ((trackCurve as unknown as { userData?: { packHoles?: PackHole[] } }).userData?.packHoles ?? []).slice();
  const fdInKicker = (t: number) => fdKickers.some((k) => (k.t0 <= k.t1 ? t >= k.t0 && t <= k.t1 : t >= k.t0 || t <= k.t1));
  const fdHoleAt = (t: number) => {
    const u = ((t % 1) + 1) % 1;
    return fdHoles.find((h) => u >= h.t0 && u <= h.t1) ?? null;
  };
  const fdEdge = {} as TrackEdgeInfo;
  const fdP = new THREE.Vector3();
  const fdHeadingVec = new THREE.Vector3();
  const fdSurf = newSurfaceSample();
  const fdCamSurf = newSurfaceSample(); // R3 slope block: surface under the camera (G8 ground clamp)
  const fdFrameOut = newTrackFrame();
  const fdSurfaceAt = surfaceAtOf(trackCurve);
  const fdFrameAt = frameAtOf(trackCurve);
  /** Player hull half-span (Rocket Ships R1: 1.168 m) — wall clearance. */
  const PLAYER_HALF_W = getShipBounds(PLAYER_SHIP_ID).halfWidth;
  const fdFrame = (t: number) => fdFrameAt((((t % 1) + 1) % 1), fdFrameOut);
  const wrapPi = (a: number) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
  const tangentHeading = (t: number) => { const f = fdFrame(t); return Math.atan2(f.tangent.x, f.tangent.z); };
  /** Put the free kart at (t, lat), nose = tangent + relHeading, velocity along the nose at `speed`. */
  const fdPlaceAt = (t: number, lat: number, relHeading = 0) => {
    const f = fdFrame(t);
    const rH = Math.hypot(f.right.x, f.right.z) || 1; // R3 slope: banked right → horizontal unit (lateral is horizontal)
    fd.px = f.pos.x + (f.right.x / rH) * lat;
    fd.pz = f.pos.z + (f.right.z / rH) * lat;
    fd.vInit = false; fd.airborne = false; fd.hopT = -1; fd.postHopT = -1; fd.hopY = 0; fd.launch = null; fd.prevDriftKey = false;
    fd.heading = Math.atan2(f.tangent.x, f.tangent.z) + relHeading;
    fd.vx = Math.sin(fd.heading) * speed;
    fd.vz = Math.cos(fd.heading) * speed;
    fd.yawRate = 0; fd.steerSm = 0; fd.knockT = 0; fd.slip = 0; fd.pushX = 0; fd.pushZ = 0;
    fd.steerDampT = 0; fd.steerLockT = 0; fd.lowGripT = 0;
    fd.driftActive = false;
    fd.lastWallEvtS = -99; // a warp/respawn starts a fresh contact history (wall-event cooldown)
    fd.wallContact = false;
    tParam = ((t % 1) + 1) % 1;
    lateral = lat;
  };
  /** World-space push along the road's right vector at the player (rival contact, magnet fallback). */
  const fdPushRight = (d: number) => { const f = fdFrame(tParam); const rH = Math.hypot(f.right.x, f.right.z) || 1; fd.pushX += (f.right.x / rH) * d; fd.pushZ += (f.right.z / rH) * d; };
  let playerGrid = gridSlot(gridDeal.playerSlot, trackLength, (t) => roadW.at(t), spikeMode === "trial");
  fdPlaceAt(playerGrid.t, playerGrid.lateral);
  fd.camYaw = fd.heading;
  let boostTimer = 0;
  let boostCooldown = 0;
  let boosting = false;
  let boostMultActive = BOOST_MULT;
  let boostDurationActive = BOOST_DURATION;
  let driftCharge = 0;
  let wasDrifting = false;
  /** Phone: a hard slide charges a mini-turbo. Not the hop drift. */
  let turnCharging = false;
  let turnOffT = 0;
  let deepChargeT = 0;
  let phoneWas = false;
  /** Tour: the on-screen DRIFT button. Charges a mini-turbo. Does not hop. */
  let driftPad = false;
  let stuckFor = 0;
  let missedSeen = 0;
  let phoneDrift = false;
  let smartSteer = false;
  let fingerDown = false;
  /** How far the phone slide has loosened. Eased, so the tail cannot kick. */
  let slideLoose = 0;
  /** 0..1 ease onto / off the boost speed cap (BOOST_BLEND_IN_S / OUT_S). */
  let boostBlend = 0;
  /** Eased grip so a drift or a boost does not kick the tail out in one frame. */
  let gripHold = 28;
  let bumpAmt = 0;
  let lastBumpAt = -99;
  let audioReady = false;
  let lastTs = performance.now();
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3();
  const tangent = new THREE.Vector3(); // R3: shared per-frame road tangent (rail + free model)
  const lookAhead = new THREE.Vector3();
  const camTarget = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  const camPosSmooth = new THREE.Vector3(0, 4, -8);
  const camLookSmooth = new THREE.Vector3(0, 1, 0);
  const tmp = new THREE.Vector3();
  /** Snap the chase cam to the player's current grid pose so a mid-pack start is framed immediately. */
  const snapCamToPlayer = () => {
    const f = fdFrame(playerGrid.t);
    const rH = Math.hypot(f.right.x, f.right.z) || 1;
    const px = f.pos.x + (f.right.x / rH) * playerGrid.lateral;
    const py = f.pos.y;
    const pz = f.pos.z + (f.right.z / rH) * playerGrid.lateral;
    const hx = Math.sin(fd.heading);
    const hz = Math.cos(fd.heading);
    camPosSmooth.set(px - hx * CAM_BACK, py + CAM_HEIGHT, pz - hz * CAM_BACK);
    camLookSmooth.set(px + hx * CAM_LOOK, py + CAM_LOOK_Y, pz + hz * CAM_LOOK);
    camera.position.copy(camPosSmooth);
    camera.lookAt(camLookSmooth);
    fd.camYaw = fd.heading;
  };

  const ensureSfx = () => {
    if (audioReady) return;
    audioReady = true;
    Sfx.unlockAudio();
  };

  let themeIdx = 0;

  const setTheme = (id: ThemeId) => {
    currentTheme = id;
    themeIdx = THEME_ORDER.indexOf(id);
    loadSky(id).then(() => {
      skyReady = true;
      pushBoot();
    }).catch((err: unknown) => {
      failBoot(err);
    });
    void loadRoad(id).then(() => {
      if (!kenneyTrack) return;
      roadTexReady = true;
      pushBoot();
    }).catch((err: unknown) => {
      failBoot(err);
    });
    decorGen += 1;
    rebuildDecor(id, decorGen);
    pickups.setTheme(artTheme(id)); offroad.setTheme(artTheme(id)); offroad.setCourse(id); // Spike Art FX: theme
    simplifyMaterials(scene);
    updateHud();
  };

  /* Arcade HUD Pass 1 — Spike-first chrome (visual only; timing constants untouched). */
  const HUD_GOLD = "#d08a32";
  const HUD_GOLD_SOFT = "#f4d48a";
  const HUD_FG = "#fff6e4";
  const HUD_MUTED = "#9a9388";
  const HUD_PLATE_BG = "linear-gradient(165deg, #1a1c26 0%, #0c0d14 55%, #090a10 100%)";
  const HUD_PLATE_SHADOW =
    "0 0 0 1px rgba(0,0,0,0.85), 0 6px 18px rgba(0,0,0,0.55), inset 0 1px 0 rgba(244,212,138,0.12)";
  const HUD_OUTLINE =
    "0 0 3px #000, 3px 3px 0 #000, -3px 3px 0 #000, 3px -3px 0 #000, -3px -3px 0 #000, 0 4px 0 #000, 0 8px 22px rgba(0,0,0,0.65)";
  const hudInset = (side: "top" | "right" | "bottom" | "left") =>
    side === "top" || side === "bottom"
      ? `max(4.5vh, max(1.15rem, env(safe-area-inset-${side})))`
      : `max(4.5vw, max(1.15rem, env(safe-area-inset-${side})))`;

  const applyPlate = (el: HTMLElement, extra?: Partial<CSSStyleDeclaration>) => {
    Object.assign(el.style, {
      background: HUD_PLATE_BG,
      border: `3px solid ${HUD_GOLD}`,
      borderRadius: "6px",
      boxShadow: HUD_PLATE_SHADOW,
      color: HUD_FG,
      fontFamily: '"Segoe UI", "Trebuchet MS", system-ui, sans-serif',
      pointerEvents: "none",
      ...extra,
    } as CSSStyleDeclaration);
  };

  const hud = document.createElement("div");
  hud.setAttribute("aria-hidden", "true");
  Object.assign(hud.style, {
    position: "absolute",
    inset: "0",
    zIndex: "2",
    pointerEvents: "none",
    paddingTop: hudInset("top"),
    paddingRight: hudInset("right"),
    paddingBottom: hudInset("bottom"),
    paddingLeft: hudInset("left"),
    boxSizing: "border-box",
  } as CSSStyleDeclaration);

  const hudTop = document.createElement("div");
  Object.assign(hudTop.style, {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "0.75rem",
  } as CSSStyleDeclaration);

  const themePlate = document.createElement("div");
  applyPlate(themePlate, {
    minWidth: "7.5rem",
    padding: "0.55rem 0.85rem 0.5rem",
  });
  const themeTitle = document.createElement("p");
  Object.assign(themeTitle.style, {
    margin: "0",
    fontSize: "clamp(1.15rem, 3.2vw, 1.55rem)",
    fontWeight: "800",
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    lineHeight: "0.95",
    color: HUD_FG,
    textShadow: "0 0 2px #000, 2px 2px 0 #000, -2px 2px 0 #000, 0 3px 10px rgba(0,0,0,0.75)",
  } as CSSStyleDeclaration);
  themeTitle.textContent = "3D SPIKE";
  const themeSub = document.createElement("p");
  Object.assign(themeSub.style, {
    margin: "0.35rem 0 0",
    fontSize: "0.72rem",
    fontWeight: "700",
    letterSpacing: "0.14em",
    textTransform: "uppercase",
    color: HUD_GOLD_SOFT,
    textShadow: "0 1px 0 #000",
  } as CSSStyleDeclaration);
  const themeHint = document.createElement("p");
  Object.assign(themeHint.style, {
    margin: "0.2rem 0 0",
    fontSize: "0.58rem",
    letterSpacing: "0.1em",
    textTransform: "uppercase",
    color: HUD_MUTED,
  } as CSSStyleDeclaration);
  themeHint.textContent = "Preview drive";
  themePlate.append(themeTitle, themeSub, themeHint);

  const statusPlate = document.createElement("div");
  applyPlate(statusPlate, {
    minWidth: "6.75rem",
    padding: "0.5rem 0.75rem 0.55rem",
    textAlign: "right",
  });
  const spdLabel = document.createElement("p");
  Object.assign(spdLabel.style, {
    margin: "0",
    fontSize: "0.58rem",
    fontWeight: "700",
    letterSpacing: "0.18em",
    textTransform: "uppercase",
    color: HUD_MUTED,
  } as CSSStyleDeclaration);
  spdLabel.textContent = "Speed";
  const spdNum = document.createElement("p");
  Object.assign(spdNum.style, {
    margin: "0.15rem 0 0",
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
    fontSize: "clamp(1.15rem, 3vw, 1.45rem)",
    fontWeight: "800",
    fontVariantNumeric: "tabular-nums",
    color: HUD_FG,
    textShadow: "0 1px 0 #000, 1px 1px 0 #000",
  } as CSSStyleDeclaration);
  const boostMeterLabel = document.createElement("p");
  Object.assign(boostMeterLabel.style, {
    margin: "0.4rem 0 0",
    fontSize: "0.58rem",
    fontWeight: "700",
    letterSpacing: "0.16em",
    textTransform: "uppercase",
    color: HUD_MUTED,
  } as CSSStyleDeclaration);
  const boostMeter = document.createElement("div");
  Object.assign(boostMeter.style, {
    marginTop: "0.25rem",
    height: "0.55rem",
    overflow: "hidden",
    borderRadius: "3px",
    background: "#07080d",
    border: "2px solid rgba(242,238,230,0.22)",
    boxShadow: "inset 0 1px 3px rgba(0,0,0,0.65)",
  } as CSSStyleDeclaration);
  const boostFill = document.createElement("div");
  Object.assign(boostFill.style, {
    height: "100%",
    width: "0%",
    background: `linear-gradient(90deg, #a86820, ${HUD_GOLD_SOFT} 55%, #ffb040)`,
    boxShadow: "0 0 10px rgba(208,138,50,0.55)",
  } as CSSStyleDeclaration);
  boostMeter.appendChild(boostFill);
  statusPlate.append(spdLabel, spdNum, boostMeterLabel, boostMeter);

  hudTop.append(themePlate, statusPlate);

  const hudBottom = document.createElement("div");
  Object.assign(hudBottom.style, {
    position: "absolute",
    left: hudInset("left"),
    right: hudInset("right"),
    bottom: `max(5.6rem, calc(${hudInset("bottom")} + 3.2rem))`,
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-end",
    gap: "0.75rem",
    pointerEvents: "none",
  } as CSSStyleDeclaration);

  const speedPlate = document.createElement("div");
  applyPlate(speedPlate, {
    width: "10rem",
    padding: "0.45rem 0.65rem 0.55rem",
  });
  const speedHead = document.createElement("div");
  Object.assign(speedHead.style, {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "baseline",
    marginBottom: "0.3rem",
    fontSize: "0.62rem",
    fontWeight: "700",
    letterSpacing: "0.16em",
    textTransform: "uppercase",
    color: HUD_MUTED,
  } as CSSStyleDeclaration);
  const speedHeadLabel = document.createElement("span");
  speedHeadLabel.textContent = "Throttle";
  const speedHeadNum = document.createElement("span");
  Object.assign(speedHeadNum.style, {
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
    fontSize: "0.95rem",
    letterSpacing: "0",
    color: HUD_FG,
    textShadow: "0 1px 0 #000",
  } as CSSStyleDeclaration);
  speedHead.append(speedHeadLabel, speedHeadNum);
  const speedBar = document.createElement("div");
  Object.assign(speedBar.style, {
    height: "0.7rem",
    overflow: "hidden",
    borderRadius: "3px",
    background: "#07080d",
    border: "2px solid rgba(242,238,230,0.22)",
    boxShadow: "inset 0 1px 3px rgba(0,0,0,0.65)",
  } as CSSStyleDeclaration);
  const speedFill = document.createElement("div");
  Object.assign(speedFill.style, {
    height: "100%",
    width: "0%",
    background: "linear-gradient(90deg, #c8c2b6, #fff6e4)",
  } as CSSStyleDeclaration);
  speedBar.appendChild(speedFill);
  speedPlate.append(speedHead, speedBar);

  const controlsWhisper = document.createElement("p");
  Object.assign(controlsWhisper.style, {
    margin: "0",
    maxWidth: "16rem",
    textAlign: "right",
    fontSize: "0.55rem",
    fontWeight: "600",
    letterSpacing: "0.12em",
    textTransform: "uppercase",
    color: "rgba(154,147,136,0.78)",
    textShadow: "0 1px 6px rgba(0,0,0,0.7)",
    lineHeight: "1.45",
  } as CSSStyleDeclaration);
  controlsWhisper.textContent =
    "W accel · A/D turn · Shift drift · Space hop · F item · E boost · Esc";

  hudBottom.append(speedPlate, controlsWhisper);
  hud.append(hudTop, hudBottom);

  const boostBadge = document.createElement("div");
  Object.assign(boostBadge.style, {
    position: "absolute",
    right: "max(1.15rem, 4.5vw)",
    top: "calc(max(1.15rem, 4.5vh) + 1.65rem)",
    zIndex: "5",
    pointerEvents: "none",
    fontFamily: 'L3cRU, "Segoe UI", system-ui, sans-serif',
    fontSize: "0.72rem",
    fontWeight: "400",
    letterSpacing: "0.16em",
    textTransform: "uppercase",
    color: "#ffd23a",
    background: "rgba(12, 8, 20, 0.82)",
    border: "1px solid rgba(200, 132, 0, 0.9)",
    borderRadius: "3px",
    padding: "0.16rem 0.5rem 0.12rem",
    opacity: "0",
  } as CSSStyleDeclaration);
  boostBadge.textContent = "Boost";
  boostBadge.dataset.spikeBoostBadge = "";
  const shortBoost = (text: string) => {
    const u = text.toUpperCase();
    if (u.includes("TURBO")) return "Turbo";
    if (u.includes("STAR")) return "Star";
    if (u.includes("WARP")) return "Warp";
    if (u.includes("MAGNET")) return "Magnet";
    if (u.includes("SLING")) return "Slingshot!";
    if (u.includes("SLIP")) return "Slip";
    return "Boost";
  };
  const showBoostChip = (raw: string) => {
    boostBadge.dataset.boostKind = raw;
    boostBadge.textContent = shortBoost(raw);
    boostBadge.style.opacity = "1";
    boostBadge.getAnimations().forEach((a) => a.cancel());
    boostBadge.animate(
      [{ opacity: 1 }, { opacity: 1, offset: 0.62 }, { opacity: 0 }],
      { duration: 520, easing: "linear", fill: "forwards" },
    );
  };
  let coinsSpent = 0;
  let coinGate = (): { have: number; need: number; counting: boolean } => ({ have: 0, need: spikeMode === "trial" ? Number.POSITIVE_INFINITY : 5, counting: false });
  let boostPulse = false;
  let coinKeyWas = false;
  let boostFromCoins = false;
  let boostHard = false;
  let softExtra = 0;

  const updateHud = () => {
    const t = THEMES[currentTheme];
    const gNow = coinGate();
    const spd = Math.round(Math.abs(speed) * 3.6);
    const maxSpd = Math.round(MAX_SPEED * BOOST_MULT * 3.6);
    const pct = Math.max(0, Math.min(100, (spd / Math.max(1, maxSpd)) * 100));
    themeSub.textContent = t.label;
    spdNum.textContent = `${spd}`;
    speedHeadNum.textContent = `${spd}`;
    speedFill.style.width = `${pct}%`;
    if (boosting) {
      speedFill.style.background = `linear-gradient(90deg, #a86820, ${HUD_GOLD_SOFT} 55%, #ffb040)`;
      speedFill.style.boxShadow = "0 0 10px rgba(208,138,50,0.55)";
      boostMeterLabel.textContent = boostBadge.textContent || "BOOST";
      boostMeterLabel.style.color = HUD_GOLD_SOFT;
      const dur = Math.max(0.001, boostDurationActive);
      const left = Math.max(0, Math.min(1, boostTimer / dur));
      boostFill.style.width = `${left * 100}%`;
      boostFill.style.opacity = "1";
      boostFill.style.background = "linear-gradient(90deg, #c87820, #ffb040)";
    } else if (driftCharge > 0 && (keys.drift || turnCharging)) {
      speedFill.style.background = "linear-gradient(90deg, #c8c2b6, #fff6e4)";
      speedFill.style.boxShadow = "none";
      const pip =
        driftCharge >= DRIFT_CHARGE_PINK
          ? "MT ✦"
          : driftCharge >= DRIFT_CHARGE_ORANGE
            ? "MT ★"
          : driftCharge >= DRIFT_CHARGE_BLUE
            ? "MT •"
            : "DRIFT ·";
      boostMeterLabel.textContent = pip;
      const blue = driftCharge >= DRIFT_CHARGE_BLUE;
      const orange = driftCharge >= DRIFT_CHARGE_ORANGE;
      const pink = driftCharge >= DRIFT_CHARGE_PINK;
      boostMeterLabel.style.color = pink
        ? "#ff5fd2"
        : orange
          ? "#ff9a3a"
          : blue
            ? "#4de8ff"
            : HUD_GOLD_SOFT;
      const fill = Math.max(0, Math.min(1, driftCharge / DRIFT_CHARGE_ORANGE));
      boostFill.style.width = `${fill * 100}%`;
      boostFill.style.opacity = "1";
      boostFill.style.background = pink
        ? "linear-gradient(90deg, #ff3fb8, #ffb0ec)"
        : orange
          ? "linear-gradient(90deg, #ff7a20, #ffc060)"
        : blue
          ? "linear-gradient(90deg, #2a9fff, #7ef0ff)"
          : "linear-gradient(90deg, #6a7080, #a8b0c0)";
    } else if (gNow.counting || (gNow.need > 0 && gNow.have < gNow.need)) {
      speedFill.style.background = "linear-gradient(90deg, #c8c2b6, #ffb040)";
      speedFill.style.boxShadow = "none";
      boostMeterLabel.textContent = "BOOST LOCKED";
      boostMeterLabel.style.color = "#c9944a";
      const left = gNow.need > 0 ? Math.max(0, Math.min(1, gNow.have / gNow.need)) : 0;
      boostFill.style.width = `${left * 100}%`;
      boostFill.style.opacity = "0.9";
      boostFill.style.background = "linear-gradient(90deg, #a86820, #c9944a)";
    } else if (boostCooldown > 0) {
      speedFill.style.background = "linear-gradient(90deg, #c8c2b6, #ffb040)";
      speedFill.style.boxShadow = "none";
      boostMeterLabel.textContent = "BOOST CD";
      boostMeterLabel.style.color = "#b08a5a";
      const left = Math.max(0, Math.min(1, 1 - boostCooldown / BOOST_COOLDOWN));
      boostFill.style.width = `${left * 100}%`;
      boostFill.style.opacity = "0.9";
      boostFill.style.background = "linear-gradient(90deg, #a86820, #b08a5a)";
    } else {
      speedFill.style.background = "linear-gradient(90deg, #c87820, #ffb040)";
      speedFill.style.boxShadow = "none";
      boostMeterLabel.textContent = "BOOST READY";
      boostMeterLabel.style.color = HUD_GOLD_SOFT;
      boostFill.style.width = "100%";
      boostFill.style.opacity = "1";
      boostFill.style.background = "linear-gradient(90deg, #c87820, #ffb040)";
    }
    (window as unknown as { __spikeBoostGate?: { gate: number; coins: number; boostCoinsNeeded: number; boostReady: boolean } }).__spikeBoostGate = {
      gate: gNow.need,
      coins: gNow.have,
      boostCoinsNeeded: Math.max(0, gNow.need - gNow.have),
      boostReady: !gNow.counting && gNow.have >= gNow.need && boostCooldown <= 0 && !boosting,
    };
  };
  updateHud();

  const prevPos = container.style.position;
  // The shell is absolute; a relative child with no height collapses (667x375 measured 0).
  // Pin the host to the shell so the canvas fills the landscape game area.
  container.style.position = "absolute";
  container.style.inset = "0";
  container.style.width = "100%";
  container.style.height = "100%";
  container.appendChild(hud);
  container.appendChild(boostBadge);
  // Track Mesh (spikeTrack.ts): gate + 3-lap loop + countdown HUD, respawn, blob shadows,
  // dash panels (→ startBoost; cooldown waived for panels), per-theme landmarks.
  const spikeTrack = createSpikeTrack({
    lap: { totalLaps: spikeMode === "coins" ? 99 : spikeMode === "gp" || spikeMode === "trial" ? 3 : Math.max(1, Math.min(9, opts.laps ?? 3)) }, // Arcade HUD final: per-mode laps (Coin Hunt = timed). GP and Time Trial are always 3.
    scene, curve: trackCurve, roadWidth: TRACK_RADIUS * 3.0, container,
    getTheme: () => artTheme(currentTheme),
    getCourse: () => currentTheme,
    canSfx: () => audioReady, hud: !raceMode, topSpeed: MAX_SPEED,
    onDash: () => { if (debugNoDash) return false; if (!boosting) boostCooldown = 0; return startBoost(0.85, 1.2, "DASH!"); }, // 1.2 = +20% surge (was 1.6)
  });
  spikeTrack.lap.holdCountdown(true);
  const world = WORLDS[currentTheme];
  const look: WorldLook | null = world
    ? createWorldLook(world, {
        scene, camera, renderer, curve: trackCurve, sun,
        oldSkies: [skydomeProc, skydomeTex],
        ship: shipGroup,
        rivals: aiRacerGroups.map((a) => a.group),
        dustPower: () => (fd.airborne ? 0 : Math.min(1.3, Math.abs(speed) / MAX_SPEED)),
        phone: isPhoneDevice(),
        softwareGL,
        level: gfx.lvl,
        center: { x: courseCenter.x, z: courseCenter.z },
        radius: courseSpan * 0.75 + 80,
        landmarksUrl: boardLandmarksUrl(currentTheme),
        halfWidthAt: (t: number) => roadW.at(t),
        seed: 11 + THEME_ORDER.indexOf(currentTheme),
        theme: currentTheme,
        life: {
          player: () => ({ t: tParam, state: spikeTrack.lap.raceState, pos: shipGroup.position, lap: spikeTrack.lap.lap }),
          onBoom: (power, kind) => {
            Sfx.sfxBoom(power, kind);
            if (kind !== "whoosh") shakeBy(power * 0.8);
          },
        },
      })
    : null;
  // The chase camera is as high as the START banner. Drop the overhead parts while it passes through.
  const gateParts = ["gateGantry", "gateGantryTrim", "gateSignStart", "gateSignFinish", "gateCountLights"]
    .map((name) => scene.getObjectByName(name))
    .filter((part): part is THREE.Object3D => !!part);
  const gateAt = trackCurve.getPointAt(0);
  const gateDir = trackCurve.getTangentAt(0).setY(0).normalize();
  const clearGate = () => {
    const dx = camera.position.x - gateAt.x;
    const dz = camera.position.z - gateAt.z;
    const along = dx * gateDir.x + dz * gateDir.z;
    const show = !(Math.abs(along) < 5 && dx * dx + dz * dz < 40 * 40);
    for (const part of gateParts) part.visible = show;
  };
  let turnOutT = 0;
  /** The chosen racer's strengths. Small on purpose: every racer can win. */
  const stats = statEffects(tune.bars);
  /** Drift turn rate now, the nose's swing back after a drift, and mid-air tricks. */
  let driftTurn = 0;
  let noseSwing = 0;
  const TRICK_S = 0.5;
  let trickT = 0;
  let trickDir = 1;
  let trickReady = false;
  let shakeBy: (power: number) => void = () => {};
  const cineAt = new THREE.Vector3();
  let cineOn = true;
  try { const q = new URLSearchParams(location.search); if (q.has("spikeDebug") && q.get("cine") !== "1") cineOn = false; } catch { /* no URL to read */ }
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) cineOn = false;
  const cine = createCine({
    container, theme: currentTheme,
    title: THEMES[currentTheme].label,
    subtitle: raceMode === "trial" ? "Time trial, 3 laps" : raceMode === "coins" ? "Coin hunt, 45 seconds" : "Grand prix, 3 laps, 8 rivals",
    length: trackCurve.getLength(),
    enabled: cineOn && !!look,
    frame: (t) => {
      trackCurve.getPointAt(t, cineAt);
      const tan = trackCurve.getTangentAt(t).setY(0).normalize();
      return { x: cineAt.x, y: cineAt.y, z: cineAt.z, tx: tan.x, tz: tan.z, nx: -tan.z, nz: tan.x, hw: roadW.at(t) };
    },
  });
  const ghost = raceMode === "trial" ? createGhost({ scene, ship: shipGroup, container, theme: currentTheme, lap: spikeTrack.lap }) : null;
  let ridersAt = 0;
  /** Trailer camera: moves the camera after the game has placed it. Debug only. */
  let filmHook: ((c: THREE.PerspectiveCamera) => void) | null = null;
  const drawFrame = () => {
    const nowMs = performance.now();
    const over = spikeTrack.lap.raceState === "finished";
    const mine = race?.snap().place ?? 9;
    stepRiders(ridersAt ? Math.min(0.1, (nowMs - ridersAt) / 1000) : 0, {
      racing: spikeTrack.lap.raceState === "racing",
      cheering: (id) => over && mine <= 3 && id === (dfRider || "dogelon"),
    });
    ridersAt = nowMs;
    clearGate();
    filmHook?.(camera);
    if (look && countdownArmed) look.render();
    else renderer.render(scene, camera);
  };
  const countdownFrameMs: number[] = [];
  let countdownArmed = false;
  // Phones die if the first frame compiles a unique PBR shader per city piece.
  // One Lambert material per colour and texture is the same look, and it draws.
  const shareLambert = (root: THREE.Object3D) => {
    const pool = new Map<string, THREE.MeshLambertMaterial>();
    const drop: THREE.Material[] = [];
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      let changed = false;
      const next = list.map((src) => {
        const std = src as THREE.MeshStandardMaterial;
        if (!std?.isMeshStandardMaterial || std.userData.keep) return src;
        const map = std.map ?? null;
        const key = `${std.color?.getHex?.() ?? 0xffffff}|${map?.uuid ?? ""}|${std.transparent ? 1 : 0}|${std.opacity}|${std.side}|${std.alphaTest}|${std.depthWrite ? 1 : 0}`;
        let mat = pool.get(key);
        if (!mat) {
          mat = new THREE.MeshLambertMaterial({
            name: std.name,
            color: std.color ? std.color.clone() : 0xffffff,
            map,
            transparent: std.transparent,
            opacity: std.opacity,
            alphaTest: std.alphaTest,
            side: std.side,
            depthWrite: std.depthWrite,
            depthTest: std.depthTest,
            fog: std.fog,
          });
          pool.set(key, mat);
        }
        if ((std as THREE.Material) !== mat) {
          changed = true;
          drop.push(std);
        }
        return mat;
      });
      if (changed) mesh.material = Array.isArray(mesh.material) ? next : next[0]!;
    });
    const seen = new Set<THREE.Material>();
    for (const m of drop) {
      if (seen.has(m)) continue;
      seen.add(m);
      m.dispose();
    }
  };
  const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  releaseBoot = () => {
    if (countdownArmed) return;
    countdownArmed = true;
    const phone = isPhoneDevice();
    void (async () => {
      try {
        if (phone) shareLambert(scene);
        await look?.apply();
        if (disposed) return;
        if (phone) opts.onReady?.();
        if (phone) {
          await nextFrame();
          await nextFrame();
        }
        if (disposed) return;
        drawFrame();
      } catch {
        gpuDead = true;
        if (phone) gpuBanner.style.display = "grid";
        else opts.onProgress?.({ ratio: 0, label: "Failed", error: "This device couldn't draw the race. Go back and try again." });
        return;
      }
      if (disposed || gpuDead) return;
      if (!phone) {
        await nextFrame();
        if (disposed || gpuDead) return;
        try {
          drawFrame();
        } catch {
          gpuDead = true;
          opts.onProgress?.({ ratio: 0, label: "Failed", error: "This device couldn't draw the race. Go back and try again." });
          return;
        }
        opts.onReady?.();
      }
      net?.loaded();
      await cine.intro();
      if (disposed || gpuDead) return;
      if (net) {
        const wait = document.createElement("div");
        wait.setAttribute("role", "status");
        wait.style.cssText = "position:absolute;left:50%;top:22%;transform:translateX(-50%);z-index:30;padding:8px 22px;border:3px solid #160a30;border-radius:11px;background:#3a2290;color:#fff6e0;font:700 clamp(15px,4.4vh,22px)/1.3 Kanit,system-ui,sans-serif;text-align:center;opacity:0;transition:opacity .3s";
        container.append(wait);
        const say = () => { const w = net.waitingFor(); wait.textContent = w.length ? `Waiting for ${w.length > 2 ? `${w.length} racers` : w.join(" and ")}` : "Get ready"; wait.style.opacity = "1"; };
        const t = window.setTimeout(say, 400), t2 = window.setInterval(say, 700);
        await net.go();
        window.clearTimeout(t);
        window.clearInterval(t2);
        wait.remove();
        if (disposed || gpuDead) return;
      }
      spikeTrack.lap.holdCountdown(false);
    })();
  };
  pushBoot();
  spikeTrack.addShadowCaster(shipGroup, { size: 1.5, stretch: 1.55 }); // Track Mesh: player blob shadow
  for (const ai of aiRacerGroups) spikeTrack.addShadowCaster(ai.group, { size: 1.25, stretch: 1.2 }); // Track Mesh: rival blobs

  const cycleBtn = document.createElement("button");
  cycleBtn.type = "button";
  cycleBtn.textContent = "Sky: H/O/B";
  Object.assign(cycleBtn.style, {
    position: "absolute",
    right: "max(4.5vw, max(1.15rem, env(safe-area-inset-right)))",
    bottom: "max(4.5vh, max(1.15rem, env(safe-area-inset-bottom)))",
    zIndex: "3",
    pointerEvents: "auto",
    padding: "0.55rem 0.85rem",
    borderRadius: "6px",
    border: "3px solid #d08a32",
    background: "linear-gradient(165deg, #1a1c26, #0c0d14)",
    color: "#fff6e4",
    fontSize: "12px",
    fontWeight: "700",
    letterSpacing: "0.1em",
    textTransform: "uppercase",
    boxShadow: "0 4px 12px rgba(0,0,0,0.45)",
    cursor: "pointer",
  } as CSSStyleDeclaration);
  container.appendChild(cycleBtn);

  const backBtn = document.createElement("button");
  backBtn.type = "button";
  backBtn.textContent = "Back";
  if (raceMode) backBtn.style.display = "none";
  Object.assign(backBtn.style, {
    position: "absolute",
    left: "max(4.5vw, max(1.15rem, env(safe-area-inset-left)))",
    bottom: "max(4.5vh, max(1.15rem, env(safe-area-inset-bottom)))",
    zIndex: "3",
    pointerEvents: "auto",
    padding: "0.55rem 1rem",
    borderRadius: "6px",
    border: "3px solid #d08a32",
    background: "linear-gradient(165deg, #1a1c26, #0c0d14)",
    color: "#fff6e4",
    fontSize: "13px",
    fontWeight: "700",
    letterSpacing: "0.1em",
    textTransform: "uppercase",
    boxShadow: "0 4px 12px rgba(0,0,0,0.45)",
    cursor: "pointer",
  } as CSSStyleDeclaration);
  container.appendChild(backBtn);

  // Phone: hold to drive, slide to steer. A hard slide charges the mini-turbo.
  let hopPulse = false;
  let itemTapAt = 0;
  try {
    phoneDrift = false;
    try { localStorage.setItem("drr-phone-drift", "0"); } catch { /* ignore */ }
    // Tour does not steer for you. A saved "on" from the old assist would drive the lap.
    smartSteer = false;
    try { localStorage.setItem("drr-smart-steer", "0"); } catch { /* ignore */ }
  } catch { /* defaults */ }
  const touchControls = createSpikeTouchControls({
    onHorn: () => { Sfx.sfxHorn(myId()); net?.horn(); },
    container,
    keys,
    setSteerAxis: (v: number | null) => {
      steerAxis = v;
      (window as unknown as { __spikeSteerAxis?: number | null }).__spikeSteerAxis = v;
    },
    setThrowAim: (aim) => {
      throwAim.side = aim.side;
      throwAim.back = aim.back;
    },
    autoDrift: {
      get: () => autoDrift.on,
      set: (on: boolean) => {
        autoDrift.on = on;
        try { localStorage.setItem("drr-auto-drift", on ? "1" : "0"); } catch { /* ignore */ }
        if (!on) {
          autoDrift.held = false;
          autoDrift.t = 0;
        }
      },
    },
    phoneDrift: {
      get: () => phoneDrift,
      set: (on: boolean) => {
        phoneDrift = on;
        try { localStorage.setItem("drr-phone-drift", on ? "1" : "0"); } catch { /* ignore */ }
        if (!on) { turnCharging = false; turnOffT = 0; }
      },
    },
    smartSteer: {
      get: () => smartSteer,
      set: (on: boolean) => {
        smartSteer = on;
        try { localStorage.setItem("drr-smart-steer", on ? "1" : "0"); } catch { /* ignore */ }
      },
    },
    setFingerDown: (down: boolean) => { fingerDown = down; },
    setDriftPad: (down: boolean) => { driftPad = down; },
    onFirstInput: () => ensureSfx(),
    isCountdownFinal: () => spikeTrack.lap.raceState === "countdown" && spikeTrack.lap.countdownLeft <= 3.2,
    countdownLeft: () => (spikeTrack.lap.raceState === "countdown" ? spikeTrack.lap.countdownLeft : null),
    boostReady: () => {
      const g = coinGate();
      return !g.counting && boostCooldown <= 0 && !boosting && speed >= 2 && g.have >= g.need;
    },
    onBoost: () => { boostPulse = true; },
    onHop: () => { hopPulse = true; },
    onItem: () => {
      const now = performance.now();
      if (now - itemTapAt < 280) return;
      itemTapAt = now;
      spikeItems.useItem();
    },
    courseName: () => THEMES[currentTheme]?.label ?? "Track",
    driftLook: () => {
      if (driftCharge >= DRIFT_CHARGE_PINK) return 3;
      if (driftCharge >= DRIFT_CHARGE_ORANGE) return 2;
      if (driftCharge > 0.04) return 1;
      return 0;
    },
  });
  // [mobile-thumb r3c] haptics (navigator.vibrate where supported): item pickup = roulette starts. Display-only hook.
  touchControlsBuzz = touchControls.buzz;
  let hapticRolling = false;
  const hapticItemUnsub = onItemSlot((st) => { if (st.rolling && !hapticRolling) touchControls.buzz(25); hapticRolling = st.rolling; });
  const syncTouchBar = () => touchControls.sync();

  let disposed = false;
  let raf = 0;

  const onResize = () => {
    if (disposed) return;
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // Software GL (SwiftShader) presents the canvas with a synchronous readback.
    // A full-size buffer makes every frame take most of a second and the race
    // looks crashed. Cap the drawing buffer; CSS still fills the view.
    // Phones render above CSS pixels (cap the long side) so the ships stay sharp.
    const phone = isPhoneDevice();
    if (phone && !softwareGL) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      let bw = Math.max(1, Math.floor(w * dpr));
      let bh = Math.max(1, Math.floor(h * dpr));
      const cap = 1400;
      if (Math.max(bw, bh) > cap) {
        const s = cap / Math.max(bw, bh);
        bw = Math.max(1, Math.floor(bw * s));
        bh = Math.max(1, Math.floor(bh * s));
      }
      renderer.setSize(bw, bh, false);
    } else {
      // Computers: as sharp as the graphics level allows. A small picture stretched to fit beats a slow one.
      const q = LOOKS[gfx.lvl], s = Math.min(window.devicePixelRatio || 1, q.dpr, q.cap / Math.max(w, h));
      renderer.setSize(Math.max(1, Math.floor(w * s)), Math.max(1, Math.floor(h * s)), false);
    }
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.domElement.style.position = "absolute";
    renderer.domElement.style.inset = "0";
    renderer.domElement.style.zIndex = "0";
    renderer.domElement.style.maxHeight = "none";
    syncTouchBar();
  };
  window.addEventListener("resize", onResize);
  onResize();

  const exitEvent = () => {
    container.dispatchEvent(new CustomEvent("spike3d-exit"));
  };
  backBtn.addEventListener("click", exitEvent);

  const cycleTheme = () => {
    themeIdx = (themeIdx + 1) % THEME_ORDER.length;
    setTheme(THEME_ORDER[themeIdx]!);
  };
  cycleBtn.addEventListener("click", cycleTheme);

  // Impact feedback: camera shake, phone vibration, pad rumble, drift tier cue.
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  let shake = 0, lastBump = 0, wasAir = false, wasSpin = false, lastTier = 0;
  const impact = (power: number) => {
    shake = Math.max(shake, power);
    if (coarsePointer) navigator.vibrate?.(Math.round(60 * power));
    const pad = navigator.getGamepads?.().find((g) => g);
    void pad?.vibrationActuator?.playEffect("dual-rumble", { duration: 160, strongMagnitude: power, weakMagnitude: power * 0.6 }).catch(() => {});
  };
  shakeBy = (power) => { shake = Math.max(shake, power); };
  // A whoosh as each rival goes by, and how built-up the surroundings sound.
  const rivalAlong = new Map<THREE.Object3D, number>();
  let whooshAt = 0;
  const passBy = (dt: number) => {
    whooshAt -= dt;
    const h = fxHeading();
    for (const a of aiRacerGroups) {
      const dx = a.group.position.x - shipGroup.position.x;
      const dz = a.group.position.z - shipGroup.position.z;
      const along = dx * Math.sin(h) + dz * Math.cos(h);
      const was = rivalAlong.get(a.group);
      rivalAlong.set(a.group, along);
      if (was === undefined || whooshAt > 0 || Math.sign(was) === Math.sign(along) || Math.abs(was - along) > 4) continue;
      const side = Math.hypot(dx, dz);
      const rate = Math.abs(along - was) / Math.max(dt, 0.001);
      if (side > 9 || rate < 2.5) continue;
      whooshAt = 0.35;
      Sfx.sfxPass(Math.min(1, rate / 14) * (1 - side / 12));
    }
    const len = trackCurve.getLength();
    const gate = Math.min(tParam, 1 - tParam) * len;
    Sfx.setPlace(Math.max(0, 1 - gate / 190) ** 2, Math.min(1, Math.abs(speed) / 30));
  };
  /** Power-ups and parts that act on their own, and the notices for finished missions. */
  let partsLap = -1, solarT = 0, raceT = 0;
  const stepParts = (dt: number) => {
    if (!raceMode || spikeTrack.lap.raceState !== "racing" || raceReported) return;
    raceT += dt;
    if (raceT > 10 && rivalField.total() > 1 && rivalField.playerPosition() >= rivalField.total()) tally.wasLast = true;
    const lap = spikeTrack.lap.lapsCompleted, trial = spikeMode !== "gp";
    if (lap !== partsLap) {
      const first = partsLap < 0;
      partsLap = lap;
      if (tune.power === "guard" && !trial) { spikeItems.guard(7); if (!first) spikeItems.tell("Guard dog is up", "#7ef0ff"); }
      if (first) {
        if (tune.power === "launch") { speed = Math.max(speed, 6); startBoost(1.3, 1.28, "BOOST"); }
        if (tune.power === "pocket" && !trial) coinsSpent -= 3;
        if (tune.power === "lunch" && !trial) spikeItems.giveItem((["boost", "laser", "bone", "mine3", "shield"] as const)[Math.floor(Math.random() * 5)]!);
      }
    }
    if (tune.fx.solar && !trial && liveCoins() < 10 && (solarT += dt) >= tune.fx.solar) { solarT = 0; coinsSpent -= 1; Sfx.sfxCoin(); }
  };
  const toastQ: string[][] = [];
  const nextToast = () => {
    const [head, prize] = toastQ[0] ?? [];
    if (!head || disposed) return;
    const t = document.createElement("div"), b = document.createElement("b"), s = document.createElement("span");
    t.setAttribute("role", "status");
    t.style.cssText = "position:absolute;left:50%;top:max(10px,env(safe-area-inset-top));z-index:30;pointer-events:none;padding:7px 26px 8px;text-align:center;color:#160a30;font:600 14px/1.2 Kanit,system-ui,sans-serif;background:linear-gradient(180deg,#fff3a8,#ffc21e 55%,#ff9a14);border:3px solid #160a30;border-radius:12px;box-shadow:0 4px 0 #160a30;white-space:nowrap";
    b.textContent = head;
    b.style.cssText = "display:block;font-weight:900;font-style:italic;font-size:18px";
    s.textContent = prize!;
    t.append(b, s);
    container.append(t);
    Sfx.sfxItemGet();
    const a = t.animate([{ transform: "translate(-50%,-130%)" }, { transform: "translate(-50%,0)", offset: 0.09, easing: "linear" }, { transform: "translate(-50%,0)", offset: 0.92 }, { transform: "translate(-50%,-130%)" }], { duration: 3000, easing: "cubic-bezier(.2,1.3,.4,1)", fill: "forwards" });
    a.onfinish = () => { t.remove(); toastQ.shift(); nextToast(); };
  };
  const unsubMission = onMission((m) => { toastQ.push([m.text, `Unlocked: ${m.gives.map(rewardName).join(" and ")}`]); if (toastQ.length === 1) nextToast(); });
  /** A bump throws the hull over and it rocks back. Roll, its speed, and a small hop. */
  const rock = { roll: 0, v: 0, hop: 0 };
  const _bumpAt = new THREE.Vector3(), _bumpGo = new THREE.Vector3();
  let bumpNote = "", bumpN = 0;
  const bumped = (h: NonNullable<ReturnType<RivalField["update"]>["hit"]>) => {
    if (spikeDebug) bumpNote = `${++bumpN}:${h.event} p${h.punchFrac.toFixed(2)} dv${h.dv ? Math.hypot(h.dv.x, h.dv.z).toFixed(1) : "-"}`;
    const n = h.contact?.normal, power = Math.min(1.5, h.punchFrac);
    if (n) {
      const a = fxHeading(), side = -(n.x * -Math.cos(a) + n.z * Math.sin(a)); // + = hit on the left, thrown right
      rock.v += (h.event === "side" ? Math.sign(side) * 4.6 : (Math.random() - 0.5) * 2) * power;
      rock.hop = Math.max(rock.hop, 0.9 * power);
      _bumpAt.set(h.contact!.pos.x, shipGroup.position.y + 0.25, h.contact!.pos.z);
      spikeItems.bumpFx(_bumpAt, _bumpGo.set(fd.vx, 0, fd.vz), power);
    }
  };
  const _wakeAt = new THREE.Vector3();
  const applyFeel = (dt: number) => {
    rock.v += (-rock.roll * 120 - rock.v * 9) * dt;
    rock.roll = THREE.MathUtils.clamp(rock.roll + rock.v * dt, -0.5, 0.5);
    rock.hop = Math.max(0, rock.hop - dt * 4.2);
    hullRoot.rotation.z = rock.roll;
    hullRoot.position.y = hullRest + Math.sin(Math.min(1, rock.hop) * Math.PI) * 0.16;
    const sl = rivalField.slip, lead = sl.on >= 0 ? aiRacerGroups[sl.on]?.group : undefined;
    spikeItems.wake(lead ? _wakeAt.copy(lead.position) : null, sl.tow, sl.charge);
    Sfx.setDraft(sl.tow, sl.charge);
    if (bumpAmt > lastBump + 0.05) impact(Math.min(1, bumpAmt / BUMP_PUNCH) * 0.7);
    if (wasAir && !fd.airborne) impact(0.45);
    passBy(dt);
    const spin = fd.spinPhase === "start";
    if (spin && !wasSpin) impact(1);
    lastBump = bumpAmt; wasAir = fd.airborne; wasSpin = spin;
    const tier = driftCharge >= DRIFT_CHARGE_PINK ? 3 : driftCharge >= DRIFT_CHARGE_ORANGE ? 2 : driftCharge >= DRIFT_CHARGE_BLUE ? 1 : 0;
    if (tier > lastTier) Sfx.sfxDriftTier(tier);
    lastTier = tier;
    shake = Math.max(0, shake - dt * 3);
    if (calm || shake <= 0) return;
    const amp = shake * shake * 0.3;
    camera.position.x += (Math.random() - 0.5) * amp;
    camera.position.y += (Math.random() - 0.5) * amp;
  };

  // Gamepad (standard layout): A gas, B brake, RB drift, Y boost, X item, LB hop, stick / d-pad steer.
  // Only changes are forwarded, so keyboard and touch keep working.
  const padHeld: Record<string, boolean> = {};
  const pollGamepad = () => {
    const pad = navigator.getGamepads?.().find((g) => g && g.mapping === "standard");
    const b = (i: number) => !!pad?.buttons[i]?.pressed;
    const x = pad?.axes[0] ?? 0;
    const now: Record<string, boolean> = {
      KeyW: b(0) || b(7), KeyS: b(1) || b(6), ShiftLeft: b(5), KeyE: b(3), Space: b(4),
      KeyA: x < -0.35 || b(14), KeyD: x > 0.35 || b(15), item: b(2),
    };
    for (const [code, down] of Object.entries(now)) {
      if (down === !!padHeld[code]) continue;
      padHeld[code] = down;
      if (code !== "item") setKeyFromCode(code, down);
      else if (down && !racePaused) spikeItems.useItem();
    }
  };

  const setKeyFromCode = (code: string, down: boolean) => {
    switch (code) {
      case "KeyW":
      case "ArrowUp":
        keys.accel = down;
        if (down) ensureSfx();
        return true;
      case "KeyS":
      case "ArrowDown":
        keys.brake = down;
        throwAim.back = down;
        return true;
      case "KeyA":
      case "ArrowLeft":
        keys.left = down;
        throwAim.side = keys.left ? -1 : keys.right ? 1 : 0;
        return true;
      case "KeyD":
      case "ArrowRight":
        keys.right = down;
        throwAim.side = keys.right ? 1 : keys.left ? -1 : 0;
        return true;
      case "KeyE":
        keys.boost = down;
        if (down) ensureSfx();
        return true;
      case "Space":
      case "ShiftLeft":
      case "ShiftRight":
        keys.drift = down;
        if (down) ensureSfx();
        return true;
      default:
        return false;
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (disposed) return;
    // Arcade HUD final: race modes — Esc/P pause, theme fixed per race, no input on results.
    if (race) {
      if (e.code === "Escape" || e.code === "KeyP") {
        e.preventDefault();
        if (race.phase !== "done") setRacePaused(!menuOpen);
        return;
      }
      if (racePaused || race.phase === "done") return;
      const kk = e.key.toLowerCase();
      if (kk === "h" || kk === "o" || kk === "b") return;
    }
    if (e.code === "Escape") {
      e.preventDefault();
      exitEvent();
      return;
    }
    const k = e.key.toLowerCase();
    if (k === "h") { e.preventDefault(); setTheme("highway"); return; }
    if (k === "o") { e.preventDefault(); setTheme("olympus"); return; }
    if (k === "b") { e.preventDefault(); setTheme("belt"); return; }
    if (e.repeat && (e.code === "Space" || e.code === "KeyF")) {
      e.preventDefault();
      return;
    }
    if (e.code === "KeyH" && !e.repeat) { Sfx.sfxHorn(myId()); net?.horn(); }
    if (e.code === "KeyF") {
      e.preventDefault();
      spikeItems.useItem();
      return;
    }
    if (setKeyFromCode(e.code, true)) e.preventDefault();
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (disposed) return;
    if (setKeyFromCode(e.code, false)) e.preventDefault();
  };
  const clearDriveKeys = () => {
    keys.accel = false;
    keys.brake = false;
    keys.left = false;
    keys.right = false;
    keys.boost = false;
    keys.drift = false;
    throwAim.side = 0;
    throwAim.back = false;
  };

  const onPointerFocus = () => {
    if (disposed) return;
    try {
      container.focus({ preventScroll: true });
    } catch {
      container.focus();
    }
  };
  container.addEventListener("pointerdown", onPointerFocus);
  renderer.domElement.addEventListener("pointerdown", onPointerFocus);

  const onBlurClear = () => {
    if (disposed) return;
    clearDriveKeys();
  };
  container.addEventListener("blur", onBlurClear);
  const onVis = () => {
    if (disposed || document.visibilityState !== "hidden") return;
    clearDriveKeys();
    Sfx.setEngine(0, false, "asphalt");
    if (race && !net && !racePaused && race.phase !== "done" && race.phase !== "finished") setRacePaused(true);
  };
  document.addEventListener("visibilitychange", onVis);

  // Capture on document so keys still land if a child button briefly holds focus.
  document.addEventListener("keydown", onKeyDown, true);
  document.addEventListener("keyup", onKeyUp, true);

  // ---- Arcade HUD final pass: race session + final chrome (race modes only) ----
  const coarsePointer =
    typeof window.matchMedia === "function" &&
    (window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0);
  let coinsDropped = 0;
  const unsubCoinDrop = onCoinsDropped((n) => {
    coinsDropped += n;
  });
  const liveCoins = () => Math.max(0, pickups.getCoins() - coinsDropped - coinsSpent);
  liveCoinsNow = liveCoins;
  coinGate = () => ({
    have: liveCoins(),
    need: spikeMode === "trial" ? Number.POSITIVE_INFINITY : tune.power === "cheap" ? 3 : 5,
    counting: spikeTrack.lap.raceState === "countdown",
  });
  let racePaused = false;
  /** The pause plate is up. Online it covers a race that keeps going. */
  let menuOpen = false;
  let raceReported = false;
  let raceHud: SpikeRaceHud | null = null;
  let trackMap: ReturnType<typeof mountTrackMap> | null = null;
  let mtUnsub: (() => void) | null = null;
  if (!raceMode) {
    // Arcade HUD final b: explicit free drive keeps Track Mesh's lap plate top-centre; park the
    // Item Juice TEMP slot bottom-right so the two never overlap.
    const freeCss = document.createElement("style");
    freeCss.dataset.spikeFreeLayout = "";
    freeCss.textContent = `[data-item-juice="temp-item-slot"]{top:auto!important;left:auto!important;right:max(4.5vw,1.15rem)!important;bottom:calc(max(4.5vh,1.15rem) + 1.6rem)!important}`;
    container.appendChild(freeCss);
  }
  const race: SpikeRace | null = raceMode
    ? createSpikeRace({
        mode: raceMode,
        trackLength,
        lap: spikeTrack.lap,
        rivals: () => rivalField.getRivalStates(),
        coins: () => liveCoins(),
        rivalCoins: () => pickups.getRivalCoins(),
        slot: () => spikeItems.getItemSlot(),
        giveItem: (id) => spikeItems.giveItem(id),
        // Arcade HUD final b: POS from Drive Feel's getRacePositions (same progress basis as LapTracker).
        position: () => {
          const p = spikeTrack.lap.progress;
          return rivalField.getRacePositions(Math.floor(p) + 1, p, 1);
        },
        // spikePickups default: 8 coin lines x 5 per lap, 8 s respawn. Pace ref = 80% of Drive Feel top speed.
        // [arcade-hud r2] coins per lap = the real layout spikePickups built for this course (760 m -> 12 lines x 5), not the 104 m loop's 40.
        coinTarget: coinTargetFor({ trackLength, refSpeed: MAX_SPEED * 0.8, coinsPerLap: Number((pickups.group.userData.pickupLayout as { coins?: number } | undefined)?.coins) || 40, coinRespawnS: 8 }),
        playerName: opts.playerName || "Dogelon",
        online: net ? {
          clock: () => net.clock(),
          isNet: (id) => rivalField.isNet(FIELD_IDS.indexOf(id as GlbShipId)),
          finish: (id) => net.finish(id),
          onCross: (id, t) => net.crossed(id === "player" ? myId() : id, t),
          name: (id) => net.nameOf(id),
        } : undefined,
        onEvent: (e) => {
          if (e.kind === "go") net?.started();
          if (race) raceHud?.event(e, race.snap());
          if (e.kind === "timeup") pickups.freezeCoins?.(); // Drive Feel D6: coins freeze, stay visible, untouchable
          // The race bed is already running from the menu unlock. The final-lap
          // swap has to fire even when this viewer's gesture gate is still closed.
          if (e.kind === "lap" && e.final) Sfx.startBed(opts.theme ?? "highway", true);
          // Track Mesh runs with hud:false in race modes, which also mutes its callout sfx — play them here.
          if (!audioReady) return;
          if (e.kind === "count") Sfx.sfxCountdown();
          else if (e.kind === "go") Sfx.sfxGo();
          else if (e.kind === "lap") Sfx.sfxLap();
          else if (e.kind === "finish") Sfx.sfxFinish(e.place);
          else if (e.kind === "timeup") Sfx.sfxFinish(0);
        },
      })
    : null;
  const setRacePaused = (on: boolean) => {
    menuOpen = on;
    racePaused = on && !net;
    raceHud?.setPaused(on);
    if (!net) Sfx.setBedPaused(on);
    if (on) clearDriveKeys();
  };
  allowItem = () => !menuOpen && race?.phase !== "done" && race?.phase !== "finished";
  racerGone = (i) => {
    if (!race) return false;
    if (i < 0) return race.phase === "finished" || race.phase === "done";
    if (spikeMode === "coins") return false;
    const st = rivalField.getRivalStates()[i];
    return !st || st.progress >= race.laps;
  };
  if (race && raceMode) {
    raceHud = createSpikeRaceHud(container, {
      mode: raceMode,
      themeLabel: THEMES[opts.theme ?? "highway"].label,
      cupLabel: opts.cupLabel,
      coarse: coarsePointer,
      online: !!net,
      onPauseToggle: () => setRacePaused(!menuOpen),
      onRestart: () => opts.onRestart?.(),
      onQuit: () => exitEvent(),
      onItem: () => {
        const now = performance.now();
        if (now - itemTapAt < 280) return;
        itemTapAt = now;
        spikeItems.useItem();
      },
    });
    raceHud.ready();
    const chrome = container.querySelector(".l3c");
    if (chrome) trackMap = mountTrackMap(chrome, trackCurve, FIELD_IDS);
    syncTouchBar();
    mtUnsub = onMiniTurbo(() => {
      // Chip already says Turbo. Don't cover the road with a second word.
    });
    // Pass-1 plates re-laid for racing: theme plate/throttle/Sky/Back give way to
    // POS·LAP (TL), TIME·coins (TR), SPEED·BOOST (BL), ITEM (BR).
    themePlate.style.display = "none";
    speedPlate.style.display = "none";
    controlsWhisper.style.display = "none";
    cycleBtn.style.display = "none";
    backBtn.style.display = "none";
    statusPlate.style.textAlign = "left";
    statusPlate.style.minWidth = "9.5rem";
    hudBottom.insertBefore(statusPlate, hudBottom.firstChild);
    hudBottom.style.bottom = hudInset("bottom");
    if (coarsePointer) {
      // [mobile-analog] touch: SPEED·BOOST is one compact line + thin bar, top-right under the timer. Bottom centre stays clear.
      hud.appendChild(statusPlate);
      Object.assign(statusPlate.style, {
        position: "absolute",
        right: hudInset("right"),
        top: "calc(max(4.5vh, max(1.15rem, env(safe-area-inset-top))) + 7.1rem)",
        minWidth: "0",
        width: "9.5rem",
        padding: "0.3rem 0.55rem 0.35rem",
        textAlign: "left",
        display: "grid",
        gridTemplateColumns: "auto auto 1fr",
        alignItems: "baseline",
        columnGap: "0.4rem",
      } as Partial<CSSStyleDeclaration>);
      statusPlate.dataset.hudCompact = "speed";
      spdNum.style.margin = "0";
      spdNum.style.fontSize = "0.95rem";
      boostMeterLabel.style.margin = "0";
      boostMeterLabel.style.justifySelf = "end";
      boostMeterLabel.style.fontSize = "0.52rem";
      Object.assign(boostMeter.style, { gridColumn: "1 / -1", marginTop: "0.2rem", height: "0.28rem", borderWidth: "1px" } as Partial<CSSStyleDeclaration>);
    }
  }
  const spikeDebug =
    import.meta.env.DEV && typeof location !== "undefined" && new URLSearchParams(location.search).has("spikeDebug");
  let debugWarpM = 0;
  let debugHoldCam = false;
  if (spikeDebug && race) {
    // DEV-ONLY QA hook (?spikeDebug): jump to just before the next start line.
    (window as unknown as { __spikeDebug?: object }).__spikeDebug = {
      curve: trackCurve,
      info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, tex: renderer.info.memory.textures }),
      weights: () => {
        const out: Record<string, number> = {};
        scene.traverseVisible((o) => {
          const m = o as THREE.InstancedMesh;
          if (!(m as THREE.Mesh).isMesh) return;
          const g = m.geometry, n = ((g.index?.count ?? g.getAttribute("position")?.count ?? 0) / 3) * (m.isInstancedMesh ? m.count : 1);
          const k = (m.name || m.parent?.name || m.parent?.parent?.name || "?").replace(/[-_ ]?\d+.*$/, "");
          out[k] = (out[k] ?? 0) + n;
        });
        return Object.entries(out).sort((a, b) => b[1] - a[1]).slice(0, 26).map(([k, n]) => `${k}:${Math.round(n / 1000)}k`).join(" ");
      },
      snap: () => race.snap(),
      trackLength,
      packProbe: () => packMech.probe(),
      miniTurbo: (tier: "blue" | "orange" | "pink") => raceHud?.miniTurbo(tier),
      giveItem: (id: Parameters<typeof spikeItems.giveItem>[0]) => spikeItems.giveItem(id),
      // Spike Art FX: pickup counts for the QA harness
      pickups: () => ({ coins: pickups.getCoins(), boxes: pickups.getBoxes() }),
      // [arcade-hud r2] QA only: next live coin lateral ahead (harness steers the player through real coins).
      coinAhead: () => pickups.coinLateralNear(tParam),
      // [arcade-hud r3] begin — QA: force the WRONG WAY banner (D6 will write wrongWayBanner)
      wrongWay: (on: boolean) => { wrongWayBanner = on; },
      // [arcade-hud r3] end
      warpToNextLine: (beforeM = 2.5) => {
        const p = spikeTrack.lap.progress;
        debugWarpM = Math.max(0, (Math.floor(p) + 1 - p) * trackLength - beforeM);
      },
    };
  }
  if (spikeDebug) (window as unknown as { __slip?: object }).__slip = () => ({ ...rivalField.slip, hit: bumpNote, boosting });
  // Track Mesh (DEV-ONLY, ?spikeDebug): laps keep counting but never finish / lock input; respawn + lap readout.
  if (spikeDebug) Object.assign(((window as unknown as { __spikeDebug?: Record<string, unknown> }).__spikeDebug ??= {}), { setNoFinish: (on: boolean) => spikeTrack.lap.setNoFinish(on), requestRespawn: (why?: string) => spikeTrack.requestRespawn(why), trackLap: () => ({ lap: spikeTrack.lap.lap, lapsCompleted: spikeTrack.lap.lapsCompleted, raceState: spikeTrack.lap.raceState, lapTimes: spikeTrack.lap.lapTimes, noFinish: spikeTrack.lap.noFinish, lastRespawn: spikeTrack.lastRespawn }), grid: () => ({ playerSlot: gridDeal.playerSlot, rivalSlots: gridDeal.rivalSlots.slice(), seed: gridDeal.seed, backM: playerGrid.backM, lateral: playerGrid.lateral }) });

  setTheme(opts.theme ?? "highway");

  snapCamToPlayer();

  let hudAcc = 0;
  let packCap: number | null = null;
  let packCapScales = false;
  let packKeepBoost = false;
  let packVoid = false;
  let packGuided = false;
  // [arcade-hud r3] begin — H3: D6 (Drive Feel) sets this true once wrong-way has lasted 1 s (D6 owns the timer).
  let wrongWayBanner = false;
  // [arcade-hud r3] end

  /** Drift mini-turbos and coin boosts share the speed boost, but a drift never spends coins. */
  const startBoost = (duration0: number, mult: number, badge: string, fromCoins = false) => {
    const duration = duration0 * tune.fx.boost, most = 3.2 * tune.fx.boost;
    if (speed < 2 && !boosting) return false;
    const soft = !fromCoins && (badge === "MINI-TURBO" || badge === DRIFT_MT_PINK_BADGE || badge === "SLIPSTREAM" || badge === "SLINGSHOT");
    // Already surging: a stronger burst may replace it. Nothing adds time, so a pad, a draft, or a queued item cannot keep it going.
    if (boosting) {
      if (mult > boostMultActive + 0.02) {
        boostMultActive = mult;
        boostTimer = Math.max(boostTimer, Math.min(duration, most));
        boostDurationActive = Math.max(boostDurationActive, boostTimer);
        boostHard = true;
        boostBadge.dataset.boostKind = badge;
        showBoostChip(badge);
      }
      return true;
    }
    boosting = true;
    if (badge === "MINI-TURBO" || badge === DRIFT_MT_PINK_BADGE) Sfx.sfxMiniTurbo();
    else if (badge !== "SLINGSHOT") Sfx.sfxBoost();
    boostTimer = Math.min(duration, most);
    boostDurationActive = boostTimer;
    boostMultActive = mult;
    boostFromCoins = fromCoins;
    softExtra = soft ? duration : 0;
    boostHard = fromCoins || !soft;
    boostBadge.dataset.boostKind = badge;
    showBoostChip(badge);
    return true;
  };

  const tryStartBoost = () => {
    const g = coinGate();
    const pressed = (keys.boost && !coinKeyWas) || boostPulse;
    coinKeyWas = keys.boost;
    boostPulse = false;
    if (!pressed) return;
    if (spikeMode === "trial") return;
    if (g.counting || boostCooldown > 0 || boosting || g.have < g.need) return;
    const extra = Math.max(0, g.have - g.need);
    const scale = 1 + Math.min(0.55, extra * 0.07);
    if (!startBoost(BOOST_DURATION * scale, Math.min(1.3, BOOST_MULT * (1 + Math.min(0.04, extra * 0.025))), "BOOST", true)) return;
    feat("coinBoost");
    // GP and free drive spend the gate. Coin Hunt needs 5 and keeps them. Time Trial has no coin boost.
    if (spikeMode === "gp" || spikeMode === "free") coinsSpent += g.need;
  };

  // Drive Feel debug step: the sim update is a function of (dt, now); rAF `tick` and
  // ?spikeDebug `stepFixed` both call it. Realtime behaviour is unchanged.
  let debugStepping = false;
  let debugInput: Partial<Record<keyof typeof keys, boolean>> | null = null;
  let mtDbgUnsub: (() => void) | null = null;
  const simStep = (dt: number, now: number, render: boolean) => {
    if (debugInput) Object.assign(keys, debugInput);
    pollGamepad();
    // Arcade HUD final: pause freezes the sim (render only).
    if (racePaused) {
      Sfx.setEngine(0, false, "asphalt");
      if (render) drawFrame();
      return;
    }
    packGuided = false;
    // Track Mesh: countdown / finish / respawn-fade lock drive input (keys restored before render).
    const heldKeys = { ...keys, drift: autoDrift.manual() }; // [drive-feel autodrift] snapshot only the manual drift (the auto hold is re-derived each step)
    // Drive Feel rocket start: accel in the final beat → launch boost; held too early → stall.
    {
      const rs = rocketStart.update(countdownOf(spikeTrack.lap), heldKeys.accel);
      if (rs?.kind === "boost") {
        speed = Math.max(speed, 3); // startBoost needs speed ≥ 2 — launch push
        startBoost(rs.duration, rs.mult, rs.badge);
      } else if (rs?.kind === "stall") {
        rocketStallT = rs.seconds;
      }
      if (rocketStallT > 0) {
        rocketStallT = Math.max(0, rocketStallT - dt);
        keys.accel = false;
      }
    }
    if (spikeTrack.inputLocked) keys.accel = keys.brake = keys.left = keys.right = keys.boost = keys.drift = false;
    if (race?.locked()) keys.accel = keys.brake = keys.left = keys.right = keys.boost = keys.drift = false; // Arcade HUD final: Coin Hunt time-up
    if (debugStepping && debugInput) Object.assign(keys, debugInput);

    tryStartBoost();
    if (boosting) {
      boostTimer -= dt;
      if (boostTimer <= 0) {
        boosting = false;
        boostTimer = 0;
        boostCooldown = boostFromCoins ? BOOST_COOLDOWN : 0;
        boostFromCoins = false;
        boostHard = false;
        softExtra = 0;
        // boostMultActive is held until boostBlend runs out, so the cap eases down with no jolt
        boostDurationActive = BOOST_DURATION;
        boostBadge.style.opacity = "0";
        boostBadge.dataset.boostKind = "BOOST";
        boostBadge.textContent = "Boost";
      }
    } else if (boostCooldown > 0) {
      boostCooldown = Math.max(0, boostCooldown - dt);
    }

    {
      const tau = boosting ? BOOST_BLEND_IN_S : BOOST_BLEND_OUT_S;
      const want = boosting ? 1 : 0;
      boostBlend += (want - boostBlend) * (1 - Math.exp(-dt / tau));
      if (!boosting && boostBlend < 0.01) {
        boostBlend = 0;
        boostMultActive = BOOST_MULT;
      }
    }
    const boostFactor = 1 + (boostMultActive - 1) * boostBlend;
    // Sitting in somebody's wake: the air is moving with you, so top speed and pull both climb.
    const tow = spikeTrack.lap.raceState === "racing" ? rivalField.slip.tow : 0;
    const chase = tune.power === "comeback" && rivalField.playerPosition() >= 5 ? 1.035 : 1;
    const maxFwd = MAX_SPEED * boostFactor * stats.top * chase * (1 + RIVAL_KNOBS.SLIP_TOW_SPEED * tow);
    if (tow > 0 && keys.accel && !fd.airborne && speed > 0 && speed < maxFwd) speed = Math.min(maxFwd, speed + RIVAL_KNOBS.SLIP_TOW_ACCEL * tow * dt);

    if (!legacyLateral && fd.airborne) {
      // G7: no engine / coast drag in the air (air steer costs a little speed in the free-drive block); no landing bonus.
    } else if (keys.accel) {
      // Front-loaded a(v) = A0·√(1 − v/cap) toward the current cap (cruise or ramped boost).
      // Accel falls to 0 at the cap, so a held boost cannot run away past maxFwd (the old
      // ACCEL × boostFactor punch outran the 16 m/s² soft cap and kept climbing).
      if (!legacyLateral && speed >= 0 && speed < maxFwd) {
        const KG = FREE_DRIVE_KNOBS;
        speed += Math.max(KG.ACCEL_FLOOR, KG.ACCEL_A0 * stats.pull * Math.sqrt(Math.max(0, 1 - speed / maxFwd))) * dt;
      } else if (legacyLateral) speed += ACCEL * boostFactor * dt;
    } else if (keys.brake) {
      if (speed > 0.15) speed -= BRAKE * dt;
      else speed -= ACCEL * 0.55 * dt;
    } else {
      if (speed > 0) speed = Math.max(0, speed - COAST_DRAG * dt);
      else if (speed < 0) speed = Math.min(0, speed + COAST_DRAG * dt);
    }
    if (speed > maxFwd) speed = maxFwd;
    if (speed < -REVERSE_MAX) speed = -REVERSE_MAX;
    if (race && race.phase === "race" && !racePaused && !spikeTrack.inputLocked && Math.abs(speed) < 1.2 && !fd.airborne && !keys.accel && !keys.brake) {
      stuckFor += dt;
      if (stuckFor > 2.5) {
        stuckFor = 0;
        spikeTrack.requestRespawn("stuck");
      }
    } else stuckFor = 0;

    let steerInput = 0;
    if (keys.left) steerInput -= 1;
    if (keys.right) steerInput += 1;
    // [mobile-analog] optional analog steer axis (−1…1). null → digital keys above.
    if (steerAxis !== null && Number.isFinite(steerAxis)) {
      steerInput = spikeTrack.inputLocked || race?.locked() ? 0 : THREE.MathUtils.clamp(steerAxis, -1, 1);
    }
    // Drive Feel R3 (I1 hook): spin-out / bark steering lock.
    if (fd.steerLockT > 0) {
      fd.steerLockT = Math.max(0, fd.steerLockT - dt);
      if (!legacyLateral) steerInput = 0;
    }
    // G5: head-on wall hit damps steering briefly.
    if (fd.steerDampT > 0) {
      fd.steerDampT = Math.max(0, fd.steerDampT - dt);
      if (!legacyLateral) steerInput *= FREE_DRIVE_KNOBS.WALL_STEER_DAMP_MUL;
    }
    // One ramp only. Touch already shaped the axis, so the sim follows it. Keys get that same curve here.
    const analogSteer = steerAxis !== null && Number.isFinite(steerAxis);
    if (!legacyLateral) {
      if (analogSteer) fd.steerSm = steerInput;
      else fd.steerSm = stepKeyAxis(steerInput, now, dt * 1000);
      steerInput = fd.steerSm;
    }
    // [drive-feel autodrift] begin — |steer| ≥ 0.71 for 0.35 s at speed starts the hop. Short holds never do.
    // Runs before the hop reads keys.drift. The flag is a getter, so it has to flip in this step.
    if (autoDrift.on && !legacyLateral) {
      const locked = spikeTrack.inputLocked || !!race?.locked();
      const ax = fd.steerSm;
      const mag = Math.abs(ax);
      if (!autoDrift.held) {
        const strong = mag >= 0.71 ? Math.sign(ax) : 0;
        const ok = !locked && keys.accel && !fd.airborne && fd.zone !== "deep" && Math.abs(speed) >= AUTO_DRIFT_MIN_V;
        autoDrift.t = strong !== 0 && strong === autoDrift.side && ok ? autoDrift.t + dt : 0;
        autoDrift.side = strong;
        if (autoDrift.t >= AUTO_DRIFT_HOLD_S) { autoDrift.held = true; autoDrift.dir = strong; autoDrift.offT = 0; autoDrift.neutralT = 0; autoDrift.starts++; fd.prevDriftKey = false; }
      } else {
        const opposite = Math.sign(ax) !== autoDrift.dir && mag >= 0.2;
        const neutral = mag < 0.2;
        if (opposite) { autoDrift.offT += dt; autoDrift.neutralT = 0; }
        else if (neutral) { autoDrift.neutralT += dt; autoDrift.offT = 0; }
        else { autoDrift.offT = 0; autoDrift.neutralT = 0; }
        // A side change eases through 0. Require ~70 ms under 0.20 so that dip
        // does not release. Opposite side ends the drift at 200 ms.
        if (locked || Math.abs(speed) < DRIFT_MIN_SPEED || autoDrift.neutralT > 0.07 || autoDrift.offT > 0.2) { autoDrift.held = false; autoDrift.t = 0; autoDrift.side = 0; autoDrift.offT = 0; autoDrift.neutralT = 0; autoDrift.releases++; }
      }
    }
    // [drive-feel autodrift] end

    // Drift start rule unchanged (Shift + |v| ≥ DRIFT_MIN_SPEED + steer ≠ 0). R3 D2b (Unity 2026-10-09):
    // free model locks driftDir at start and the drift holds while Shift is held, even with A/D released;
    // it ends only on Shift release or |v| < DRIFT_MIN_SPEED. Legacy rail keeps the old rule.
    let drifting: boolean;
    if (legacyLateral) {
      drifting = keys.drift && Math.abs(speed) >= DRIFT_MIN_SPEED && steerInput !== 0;
    } else {
      // G6: zone under the kart (surfaceAt at the last projection).
      fdSurfaceAt(tParam, lateral, fdSurf);
      fd.zone = fdSurf.zone;
      // G1 drift hop: Shift press on the ground starts a HOP_S hop; the drift direction is the first steer in the hop
      // (or ≤ HOP_COMMIT_S after touchdown); the drift (and its charge) starts on touchdown if Shift is still held.
      const KH = FREE_DRIVE_KNOBS;
      const driftPressed = keys.drift && !fd.prevDriftKey;
      fd.prevDriftKey = keys.drift;
      // Hop button off a ramp: a trick in the air, and a turbo when you land it.
      if (driftPressed && fd.airborne && !trickReady && fd.airT < 0.6 && fd.hopT < 0) {
        trickReady = true;
        trickT = TRICK_S;
        trickDir = steerInput > 0.1 ? -1 : 1;
        Sfx.sfxDriftTier(1);
      }
      if (fd.hopT >= 0) {
        if (fd.hopDir === 0 && Math.abs(steerInput) > 0.12) fd.hopDir = Math.sign(steerInput);
        fd.hopT += dt;
        if (fd.hopT >= KH.HOP_S) { fd.hopT = -1; fd.hopY = 0; fd.postHopT = 0; } // touchdown
        else { const u = fd.hopT / KH.HOP_S; fd.hopY = 4 * KH.HOP_H * u * (1 - u); }
      } else if (fd.postHopT >= 0) {
        fd.postHopT += dt;
        if (fd.postHopT > KH.HOP_COMMIT_S + 1e-6) fd.postHopT = -1;
      }
      if (!fd.driftActive) {
        if (hopPulse && !fd.airborne) {
          fd.airborne = true;
          fd.airT = 0;
          fd.airCount++;
          fd.hops++;
          fd.vy = Math.max(fd.vy, 5.6);
        }
        hopPulse = false;
        if (driftPressed && !fd.airborne && fd.hopT < 0) { fd.hopT = 0; fd.hopDir = Math.abs(steerInput) > 0.12 ? Math.sign(steerInput) : 0; fd.hopY = 0; fd.postHopT = -1; fd.hops++; }
        if (fd.postHopT >= 0 && fd.hopDir === 0 && Math.abs(steerInput) > 0.12) fd.hopDir = Math.sign(steerInput);
        if (fd.postHopT >= 0 && fd.hopDir !== 0 && keys.drift && Math.abs(speed) >= DRIFT_MIN_SPEED && fd.steerLockT <= 0 && fd.zone !== "deep" && !fd.airborne) {
          fd.driftActive = true;
          fd.driftDir = fd.hopDir;
          fd.postHopT = -1;
          fd.driftSlipMag = Math.max(0, -fd.driftDir * fd.slip); // G2: start from the current slide
          driftTurn = Math.abs(yawNow);
        }
      } else if (!keys.drift || Math.abs(speed) < DRIFT_MIN_SPEED) {
        fd.driftActive = false;
      } else if (fd.zone === "deep") {
        // G6: deep off-road cancels the drift (no mini-turbo).
        fd.driftActive = false;
        fd.driftCancelled = true;
        driftCharge = 0;
        fd.deepDriftCancels++;
      }
      hopPulse = false;
      drifting = fd.driftActive;
      // G2: hard-zone charge bonus on top of plain dt (neutral / soft = x1 exactly; tiers 0.55/1.15/1.85 untouched).
      // Touch: MK8 step. |axis| ≥ 0.71 into the drift charges ×1.0; anything softer is ×0.4.
      // Keyboard keeps the hard-zone ramp. Tiers stay 0.55 / 1.15 / 1.85.
      const KG = FREE_DRIVE_KNOBS;
      if (steerAxis !== null && Number.isFinite(steerAxis)) {
        const toward = Math.sign(steerAxis) === fd.driftDir && Math.abs(steerAxis) >= 0.71;
        fd.chargeMul = drifting ? (toward ? 1 : 0.4) : 1;
      } else {
      const axAbs = steerAxis !== null && Number.isFinite(steerAxis) ? Math.abs(steerAxis) : 0;
      const steerForCharge = axAbs >= 0.7 && Math.sign(steerAxis as number) === fd.driftDir ? fd.steerSm / axAbs : fd.steerSm;
      const hNow = (THREE.MathUtils.clamp(steerForCharge * fd.driftDir, -1, 1) + 1) / 2;
      fd.chargeMul = drifting ? 1 + KG.DRIFT_HARD_CHARGE_BONUS * THREE.MathUtils.clamp((hNow - KG.DRIFT_HARD_FROM) / (1 - KG.DRIFT_HARD_FROM), 0, 1) : 1;
      }
    }
    // A hard lock starts the drift. After that, holding the turn keeps it.
    // Charge does not scale with how far the lock is. Ease off to spend it.
    const turnHard = Math.abs(fd.steerSm);
    const HARD = 0.85;
    const KEEP = 0.5;
    const analogPhone = steerAxis !== null && Number.isFinite(steerAxis) && !legacyLateral && !fd.driftActive;
    // Keyboards drift with Shift. Plain steering used to charge a turbo and drag the speed down in every bend.
    // Turbos come from drifting, on phones too. A plain turn is just a turn.
    const engaged = false && analogPhone;
    const turning = engaged && !fd.airborne && fd.steerLockT <= 0 && Math.abs(speed) >= 12 && keys.accel;
    const onAsphalt = fd.zone === "road";
    let dirtKill = false;
    if (turnCharging && !engaged) {
      turnCharging = false;
    } else if (turnCharging && fd.zone === "deep") {
      deepChargeT += dt;
      if (deepChargeT > 0.35) { turnCharging = false; driftCharge = 0; deepChargeT = 0; dirtKill = true; }
    } else if (turnCharging && turnHard < 0.35) {
      turnOffT += dt;
      if (turnOffT >= 0.1) turnCharging = false;
    } else if (!turnCharging && turning && onAsphalt && turnHard >= HARD) {
      turnCharging = true;
      turnOffT = 0;
      deepChargeT = 0;
    } else if (turnCharging) {
      turnOffT = 0;
    }
    if (turnCharging && onAsphalt && turnHard >= KEEP) {
      driftCharge += dt * stats.charge;
      speed = Math.max(0, speed - 6 * dt);
      phoneWas = true;
    } else if (!turnCharging && phoneWas) {
      if (!dirtKill) {
        if (driftCharge >= DRIFT_CHARGE_PINK) {
          if (startBoost(DRIFT_MT_PINK, DRIFT_MT_MULT_PINK, DRIFT_MT_PINK_BADGE)) emitMiniTurbo("pink");
        } else if (driftCharge >= DRIFT_CHARGE_ORANGE) {
          if (startBoost(DRIFT_MT_ORANGE, DRIFT_MT_MULT_ORANGE, "MINI-TURBO")) emitMiniTurbo("orange");
        } else if (driftCharge >= DRIFT_CHARGE_BLUE) {
          if (startBoost(DRIFT_MT_BLUE, DRIFT_MT_MULT_BLUE, "MINI-TURBO")) emitMiniTurbo("blue");
        }
      }
      driftCharge = 0;
      phoneWas = false;
    }
    // Keyboard drift still fills the same tiers and spends them on release.
    if (drifting) {
      const fill = legacyLateral ? 1 : fd.chargeMul;
      driftCharge += dt * fill * stats.charge;
      if (!legacyLateral && keys.brake) driftCharge = 0;
      speed = Math.max(0, speed - DRIFT_SPEED_DRAG * dt);
    } else if (wasDrifting) {
      if (driftCharge >= DRIFT_CHARGE_PINK) {
        if (startBoost(DRIFT_MT_PINK, DRIFT_MT_MULT_PINK, DRIFT_MT_PINK_BADGE)) emitMiniTurbo("pink");
      } else if (driftCharge >= DRIFT_CHARGE_ORANGE) {
        if (startBoost(DRIFT_MT_ORANGE, DRIFT_MT_MULT_ORANGE, "MINI-TURBO")) emitMiniTurbo("orange");
      } else if (driftCharge >= DRIFT_CHARGE_BLUE) {
        if (startBoost(DRIFT_MT_BLUE, DRIFT_MT_MULT_BLUE, "MINI-TURBO")) emitMiniTurbo("blue");
      }
      driftCharge = 0;
    } else if (!turnCharging) {
      driftCharge = Math.max(0, driftCharge - dt * 3.5);
    }
    if (wasDrifting && !drifting && !legacyLateral) {
      // Coming out, the ship carries on the way it was travelling and the nose swings back to it. No sideways lurch.
      const travel = Math.hypot(fd.vx, fd.vz) > 1 ? Math.atan2(fd.vx, fd.vz) : fd.heading;
      noseSwing = wrapPi(noseSwing + fd.heading - travel);
      fd.heading = travel;
      yawNow = 0;
    }
    wasDrifting = drifting;
    noseSwing *= Math.exp(-dt / 0.13);

    if (legacyLateral) {
      // A/B only (?spikeDebug setLegacyLateral(true)): the r2 spline rail, unchanged.
      const steerScale = THREE.MathUtils.clamp(Math.abs(speed) / 10, 0.42, 1);
      const speed01Rubber = THREE.MathUtils.clamp(Math.abs(speed) / MAX_SPEED, 0, 1);
      const steerMul = drifting ? DRIFT_STEER_MUL : 1;
      // Drive Feel r1: steer limit / soft wall follow the local road half-width (identical at the 2.03 fallback).
      const hwNow = roadW.at(((tParam % 1) + 1) % 1);
      if (!legacyLateral) {
        latLimit = hwNow + STEER_PAST_EDGE;
        latWall = hwNow + (roadW.variable ? SHOULDER_WALL_PAST_EDGE : WALL_PAST_EDGE);
      }
      // Drive Feel r1: a held drift arcs along the asphalt edge instead of grinding the wall/shoulder.
      // Edge hold looks ~0.4 s ahead so a narrowing road (4.5 → 3.0 tapers) is met before the wall, not after.
      const hwEdge = trackLength > 0.001 ? Math.min(hwNow, roadW.at((((tParam + (Math.abs(speed) * 0.4) / trackLength) % 1) + 1) % 1)) : hwNow;
      const edgeMul = drifting && !legacyLateral ? driftEdgeSteerMul(lateral, steerInput, hwEdge) : 1;
      // Rubber: grip scales steer response; slip lean while steering hard
      // OPTION A (Drive Feel r1, APPLIED 2026-10-03 per Unity): wide-road steer authority, sub-linear in the local half-width.
      // ×1 up to 3.5 m half-width (2.03 fallback identical), (hw/3.5)^0.8 above: ×1.54 at 6.0, ×1.88 at 7.7.
      const wideSteer = roadW.variable ? Math.pow(Math.max(1, hwNow / 3.5), 0.8) : 1;
      lateral += steerInput * STEER_RATE * steerMul * steerScale * RUBBER_GRIP * dt * edgeMul * wideSteer;
      if (steerInput !== 0) {
        lateral += Math.sign(steerInput) * RUBBER_SLIP * speed01Rubber * dt * 2.4 * edgeMul * wideSteer;
      }
      const spring = drifting ? LATERAL_SPRING * 0.55 : LATERAL_SPRING;
      if (steerInput === 0) lateral -= lateral * spring * dt;
      if (lateral > latWall) lateral = THREE.MathUtils.lerp(lateral, latWall, 0.35);
      if (lateral < -latWall) lateral = THREE.MathUtils.lerp(lateral, -latWall, 0.35);

      const hitWall =
        Math.abs(lateral) >= latWall &&
        Math.sign(steerInput) === Math.sign(lateral) &&
        Math.abs(steerInput) > 0 &&
        Math.abs(speed) > 3;
      if (hitWall && now / 1000 - lastBumpAt > BUMP_COOLDOWN) {
        lastBumpAt = now / 1000;
        bumpAmt = BUMP_PUNCH;
        // r1 task 12: on variable-width roads the kick is the v1 distance (22% of the 2.054 wall ≈ 0.45 m),
        // not 22% of a 6–8 m offset (≈1.3–1.7 m), so the barrier feels the same at every width.
        lateral = roadW.variable ? lateral - Math.sign(lateral) * (1 - BUMP_LAT_MUL) * LATERAL_WALL : lateral * BUMP_LAT_MUL;
        speed *= BUMP_SPEED_MUL;
        Sfx.sfxBump();
      }
      lateral = THREE.MathUtils.clamp(lateral, -latLimit, latLimit);
      bumpAmt = Math.max(0, bumpAmt - BUMP_DECAY * dt);

      if (trackLength > 0.001) {
        tParam = (tParam + (speed * dt) / trackLength) % 1;
        if (tParam < 0) tParam += 1;
      }

    } else {
      // ---------------- R3 D1–D3: free-heading kart ----------------
      const K = FREE_DRIVE_KNOBS;
      let nX: number;
      let nZ: number;
      if (drifting) {
        // G2: kinematic drift. Travel direction turns at |v|/R; the nose sits `slip` inside it.
        // h = 0 steer-out (soft 28 deg, R 18 m) ... 1 steer-in (hard 46 deg, R 15 m); neutral = midway.
        const h = (THREE.MathUtils.clamp(fd.steerSm * fd.driftDir, -1, 1) + 1) / 2;
        fd.driftHard = h;
        const slipT = THREE.MathUtils.degToRad(h <= 0.5 ? THREE.MathUtils.lerp(K.DRIFT_SLIP_SOFT_DEG, K.DRIFT_SLIP_MID_DEG, h * 2) : THREE.MathUtils.lerp(K.DRIFT_SLIP_MID_DEG, K.DRIFT_SLIP_HARD_DEG, (h - 0.5) * 2));
        const wantTurn = h < 0.5 ? THREE.MathUtils.lerp(K.DRIFT_TURN_OUT, K.DRIFT_TURN_MID, h * 2) : THREE.MathUtils.lerp(K.DRIFT_TURN_MID, K.DRIFT_TURN_IN, h * 2 - 1);
        driftTurn += (wantTurn - driftTurn) * (1 - Math.exp(-dt / K.DRIFT_TURN_EASE_S));
        const vM = Math.hypot(fd.vx, fd.vz);
        let psiV = vM > 0.5 ? Math.atan2(fd.vx, fd.vz) : fd.heading;
        psiV = wrapPi(psiV - fd.driftDir * driftTurn * stats.turn * dt);
        fd.driftSlipMag += (slipT - fd.driftSlipMag) * (1 - Math.exp(-K.DRIFT_SLIP_RATE * dt));
        const prevH = fd.heading;
        fd.heading = wrapPi(psiV - fd.driftDir * fd.driftSlipMag);
        fd.yawRate = dt > 0 ? -wrapPi(fd.heading - prevH) / dt : 0;
        yawNow = THREE.MathUtils.clamp(fd.yawRate, -1.6, 1.6);
        fd.vx = Math.sin(psiV) * speed;
        fd.vz = Math.cos(psiV) * speed;
        nX = Math.sin(fd.heading);
        nZ = Math.cos(fd.heading);
        fd.knockT = Math.max(0, fd.knockT - dt);
        fd.lowGripT = Math.max(0, fd.lowGripT - dt);
      } else {
        fd.driftSlipMag = 0;
        // Boost does not add yaw. Extra rotation at the higher speed is what made the ship feel loose.
        const yawV = Math.min(Math.abs(speed), MAX_SPEED);
        fd.yawRate = fd.steerSm * freeYawMax(yawV) * stats.turn * Math.sign(speed);
        if (analogSteer) fd.yawRate *= 1.05;
        slideLoose += (0 - slideLoose) * (1 - Math.exp(-dt / 0.1));
        // D5: turning toward the low side of a bank adds grip (bankRad + = right edge up → a left turn leans in).
        fd.yawRate *= 1 + K.BANK_GRIP * Math.max(0, -fd.steerSm * Math.sin(fdSurf.bankRad));
        // G7 / G1: little steering in the air (costs speed); ~none during the drift hop.
        if (fd.airborne) { fd.yawRate *= K.AIR_STEER_MUL; speed -= K.AIR_STEER_DRAG * Math.abs(fd.steerSm) * dt; }
        else if (fd.hopT >= 0) fd.yawRate *= K.HOP_STEER_MUL;
        // Turn rate builds and settles instead of snapping.
        const settling = Math.abs(fd.yawRate) < Math.abs(yawNow) || fd.yawRate * yawNow < 0;
        yawNow += (fd.yawRate - yawNow) * (1 - Math.exp(-dt / (settling ? K.YAW_EASE_OUT_S : K.YAW_EASE_IN_S)));
        fd.yawRate = yawNow;
        fd.heading = wrapPi(fd.heading - fd.yawRate * dt);
        if (!fd.airborne && speed > 12 && fd.knockT <= 0) {
          const free = Math.max(0, 1 - Math.abs(fd.steerSm) * 2);
          const road = tangentHeading((tParam + (speed * 0.12) / trackLength) % 1);
          const off = wrapPi(road - fd.heading);
          // Only small errors. Turning round, or cutting across the road, is the driver's business.
          if (free > 0 && Math.abs(off) < 0.5) fd.heading = wrapPi(fd.heading + off * free * (1 - Math.exp(-(analogSteer ? K.STRAIGHTEN_TOUCH : K.STRAIGHTEN_KEYS) * dt)));
        }
        nX = Math.sin(fd.heading);
        nZ = Math.cos(fd.heading);
        // Grip: a small correction stays planted. A bigger phone turn lets the tail
        // step out smoothly. The nose is never snapped onto a drift arc.
        let gripTarget: number = fd.knockT > 0 ? K.WALL_KNOCK_GRIP : fd.lowGripT > 0 ? K.DRIFT_GRIP_RATE : K.GRIP_RATE;
        // A little extra grip at boost speed keeps the same corner planted.
        if (boosting && fd.knockT <= 0 && fd.lowGripT <= 0) gripTarget = K.GRIP_RATE * 1.15;
        if (turnCharging && !fd.airborne && fd.hopT < 0 && fd.knockT <= 0 && fd.lowGripT <= 0) {
          if (boosting) gripTarget = K.GRIP_RATE * 1.15;
          else if (analogSteer) gripTarget = 20; // a held hard turn steps out a touch, no more
        }
        // Europa ice and the other pack grip zones. Lateral only. Tiers stay put.
        const gMul = packMech.gripNow(tParam, lateral);
        if (gMul < 0.999 && !fd.airborne) gripTarget *= gMul;
        gripHold += (gripTarget - gripHold) * (1 - Math.exp(-dt / 0.18));
        fd.lowGripT = Math.max(0, fd.lowGripT - dt);
        fd.knockT = Math.max(0, fd.knockT - dt);
        const g = 1 - Math.exp(-gripHold * dt);
        fd.vx += (nX * speed - fd.vx) * g;
        fd.vz += (nZ * speed - fd.vz) * g;
      }
      const vMag = Math.hypot(fd.vx, fd.vz);
      if (vMag > 0.5) {
        const sgn = speed >= 0 ? 1 : -1;
        // signed nose->velocity angle (+ = velocity to the right of the nose)
        fd.slip = Math.atan2(-(nX * fd.vz - nZ * fd.vx) * sgn, (nX * fd.vx + nZ * fd.vz) * sgn);
        // Phone slide: hold the tail at one angle. An uncapped slide ran past 40° and kicked sideways.
        if (analogSteer && !drifting) {
          const maxSlip = THREE.MathUtils.degToRad(turnCharging ? 4.5 : 3.5);
          if (Math.abs(fd.slip) > maxSlip && vMag > 0.5) {
            const velA = Math.atan2(fd.vx, fd.vz);
            const aim = wrapPi(fd.heading + Math.sign(fd.slip) * maxSlip);
            const step = THREE.MathUtils.clamp(wrapPi(aim - velA), -3.2 * dt, 3.2 * dt);
            const a = velA + step;
            fd.vx = Math.sin(a) * vMag;
            fd.vz = Math.cos(a) * vMag;
            fd.slip = Math.atan2(-(nX * fd.vz - nZ * fd.vx) * sgn, (nX * fd.vx + nZ * fd.vz) * sgn);
          }
        }
        if (!drifting) speed -= K.SCRUB * Math.abs(Math.sin(fd.slip)) * speed * dt;
      } else fd.slip = 0;
      // Integrate (+ queued world pushes: magnet pull, item tugs).
      fd.px += fd.vx * dt + fd.pushX;
      fd.pz += fd.vz * dt + fd.pushZ;
      fd.pushX = 0;
      fd.pushZ = 0;
      // Project onto the spine near the last t (can't jump sections / the infield).
      fdP.set(fd.px, 0, fd.pz);
      trackEdgeInfo(fdP, { hintT: tParam, maxDt: K.PROJECT_MAX_DT, out: fdEdge });
      if (fdEdge.windowEdge) fd.windowEdgeHits++;
      tParam = fdEdge.t;
      lateral = fdEdge.lateral;
      fd.hw = roadW.at(tParam);
      const packAdj = packMech.adjust({
        t: tParam, lat: lateral, speed, y: fd.py, px: fd.px, pz: fd.pz,
        airborne: fd.airborne, boosting, boostMult: boostMultActive,
        lap: Math.max(1, spikeTrack.lap.lap), dt, vx: fd.vx, vz: fd.vz,
      });
      tParam = packAdj.t;
      lateral = packAdj.lat;
      if (packAdj.hw != null) fd.hw = packAdj.hw;
      if (packAdj.px != null) { fd.px = packAdj.px; fd.pz = packAdj.pz ?? fd.pz; }
      if (packAdj.y != null && !fd.airborne) fd.py = packAdj.y;
      if (packAdj.handOff && packAdj.fwd) {
        const sp = Math.max(8, Math.hypot(fd.vx, fd.vz));
        fd.vx = packAdj.fwd[0] * sp;
        fd.vz = packAdj.fwd[2] * sp;
        fd.heading = Math.atan2(fd.vx, fd.vz);
        fd.camYaw = fd.heading;
      }
      if (packAdj.pullX || packAdj.pullZ) { fd.px += packAdj.pullX; fd.pz += packAdj.pullZ; }
      if (packAdj.voidFall && !fd.airborne) { fd.airborne = true; fd.vy = Math.min(fd.vy, 0); }
      if (packAdj.bump < 0.999) { speed *= packAdj.bump; fd.vx *= packAdj.bump; fd.vz *= packAdj.bump; }
      if (packAdj.vy) { fd.vy += packAdj.vy; fd.airborne = true; }
      if (packAdj.hitMul < 0.999) { speed *= packAdj.hitMul; fd.vx *= packAdj.hitMul; fd.vz *= packAdj.hitMul; }
      if (packAdj.respawn) spikeTrack.requestRespawn("fell", packAdj.respawn);
      if (packAdj.pad && !boosting) {
        boosting = true;
        boostTimer = DRIFT_MT_BLUE;
        boostDurationActive = DRIFT_MT_BLUE;
        boostMultActive = DRIFT_MT_MULT_BLUE;
        boostFromCoins = false;
        boostHard = true;
        softExtra = 0;
        boostBadge.dataset.boostKind = "MINI-TURBO";
        showBoostChip("MINI-TURBO");
      }
      if (packAdj.slip && !boosting) startBoost(RIVAL_KNOBS.SLIP_POP_DURATION, RIVAL_KNOBS.SLIP_POP_MULT, "SLIPSTREAM");
      packCap = packAdj.cap;
      packCapScales = packAdj.capScales;
      packKeepBoost = packAdj.keepBoost;
      packVoid = packAdj.voidFall;
      packGuided = packAdj.guided;
      // R3 D6 wrong-way: banner after 1 s of travelling backwards with the nose backwards; clears once the nose
      // faces forwards again. (Track Mesh's lap tracker respawns on wrongWaySeconds of backward progress.)
      {
        const fw = fdFrame(tParam);
        const vAlong = fd.vx * fw.tangent.x + fd.vz * fw.tangent.z;
        const noseAlong = Math.sin(fd.heading) * fw.tangent.x + Math.cos(fd.heading) * fw.tangent.z;
        if (vAlong < -1 && noseAlong < 0) fd.wrongT += dt;
        else if (noseAlong > 0.2 || Math.abs(vAlong) < 0.5) fd.wrongT = 0;
        wrongWayBanner = fd.wrongT >= 1;
      }
      // R3 slope: the barrier sits at (hw + 5) along the BANKED right → (hw + 5)·cos(bank) horizontally (lateral is horizontal).
      latLimit = (fd.hw + K.OFFROAD_BAND_M) * Math.cos(fdSurf.bankRad) - PLAYER_HALF_W;
      latWall = latLimit;
      fd.wallLat = latLimit;
      // D3 hard wall. A fork wedge only hard-clamps its outer rail.
      const wedgeLim = packAdj.wedge ? packAdj.wedgeOuter : null;
      let wallSide = 0;
      let wallAt = fd.wallLat;
      if (wedgeLim != null) {
        wallAt = Math.abs(wedgeLim);
        if (wedgeLim > 0 && lateral > wedgeLim) wallSide = 1;
        else if (wedgeLim < 0 && lateral < wedgeLim) wallSide = -1;
      } else if (!packAdj.guided && Math.abs(lateral) > fd.wallLat) {
        wallSide = Math.sign(lateral) || 1;
      }
      const touching = wallSide !== 0;
      if (!touching) fd.wallContact = false;
      if (wallSide !== 0) {
        const side = wallSide;
        const f = fdFrame(tParam);
        const outX = f.right.x * side;
        const outZ = f.right.z * side;
        const over = Math.abs(lateral) - wallAt;
        fd.px -= outX * over;
        fd.pz -= outZ * over;
        lateral = side * wallAt;
        const vn = fd.vx * outX + fd.vz * outZ;
        const vm = Math.hypot(fd.vx, fd.vz);
        if (vn > 0 && vm > 1e-3) {
          const sinT = Math.min(1, vn / vm);
          const angle = Math.asin(sinT);
          const speedBefore = speed;
          // G5: by impact angle. Tangential part kept x keep; normal part replaced by the push-off / bounce.
          const tX = fd.vx - vn * outX;
          const tZ = fd.vz - vn * outZ;
          const deg = angle * (180 / Math.PI);
          if (!fd.wallContact) {
            let keep: number;
            let push: number;
            if (deg < K.WALL_SLIDE_MAX_DEG) { keep = K.WALL_SLIDE_KEEP; push = 0; fd.wallClass = "slide"; }
            else if (deg < K.WALL_HEAD_MIN_DEG) { keep = K.WALL_MID_KEEP; push = K.WALL_MID_PUSH; fd.wallClass = "push"; }
            else {
              keep = K.WALL_HEAD_KEEP; push = K.WALL_HEAD_BOUNCE; fd.wallClass = "head";
              fd.steerDampT = K.WALL_HEAD_STEER_DAMP_S;
              turnOutT = 0.9;
              if (fd.driftActive) { fd.driftActive = false; fd.driftCancelled = true; driftCharge = 0; } // MK: head-on wall ends the drift
            }
            // A phone slide is already sideways. A graze should not crank the nose or dump the speed.
            const phoneTurn = slideLoose > 0.2 || (steerAxis !== null && Math.abs(steerAxis) > 0.25);
            if (phoneTurn && fd.wallClass !== "head") { keep = Math.max(keep, 0.94); push = Math.min(push, 0.6); }
            fd.vx = tX * keep - outX * push;
            fd.vz = tZ * keep - outZ * push;
            speed *= keep;
          } else {
            // continued contact: slide along the wall, no extra loss
            fd.vx = tX;
            fd.vz = tZ;
            // [opt A] Grok deep-wall push-back: while grinding, ease the nose back to the travel line so the ship can drive out (no pinning in deep dirt).
            if (Math.hypot(tX, tZ) > 2 && !(slideLoose > 0.2 || (steerAxis !== null && Math.abs(steerAxis) > 0.25))) {
              fd.heading = wrapPi(fd.heading + wrapPi(Math.atan2(tX, tZ) - fd.heading) * Math.min(1, 4 * dt));
            }
          }
          fd.wallContact = true;
          // glance off (slide / push-off): turn the nose part of the way to the wall tangent
          const noseIn = nX * outX + nZ * outZ;
          const phoneTurn = slideLoose > 0.2 || (steerAxis !== null && Math.abs(steerAxis) > 0.25);
          if (fd.wallClass !== "head" && speed > 0 && noseIn > 0 && !phoneTurn) {
            const mag = Math.min(0.05, K.WALL_DEFLECT * Math.asin(Math.min(1, noseIn)));
            fd.heading = wrapPi(fd.heading + side * mag);
          }
          if (angle * (180 / Math.PI) >= K.WALL_KNOCK_MIN_DEG) {
            fd.knockT = K.WALL_KNOCK_S;
            bumpAmt = Math.max(bumpAmt, BUMP_PUNCH * sinT);
          }
          const nowS = now / 1000;
          if (vm > 3 && nowS - fd.lastWallEvtS > K.WALL_EVENT_COOLDOWN) {
            fd.lastWallEvtS = nowS;
            fd.wallHits++;
            fd.lastWall = { angleDeg: angle * (180 / Math.PI), speedBefore, speedAfter: speed, side, atS: nowS };
            if (angle * (180 / Math.PI) >= 2) Sfx.sfxBump(); // pure scrape (≈0°) = sparks only, no bump spam
            emitWallHit({ angle, pos: new THREE.Vector3(fd.px, shipGroup.position.y, fd.pz), side, speedBefore, speedAfter: speed });
          }
        }
      }
      // After a head-on hit the nose swings back to the way the road goes, so you are never left facing a wall.
      if (turnOutT > 0) {
        turnOutT = Math.max(0, turnOutT - dt);
        const tan = fdFrame(tParam).tangent;
        const off = wrapPi(Math.atan2(tan.x, tan.z) - fd.heading);
        if (keys.brake || Math.abs(off) < 0.35) turnOutT = 0;
        else {
          const step = Math.sign(off) * Math.min(Math.abs(off), 2.8 * dt);
          fd.heading = wrapPi(fd.heading + step);
          const v = Math.hypot(fd.vx, fd.vz);
          if (v < 14) {
            fd.vx += tan.x * 16 * dt;
            fd.vz += tan.z * 16 * dt;
          }
        }
      }
      // Off-road band: OFFROAD_KNOBS cap 0.50 (mk8-bar) / drag 40 (boost punches through).
      fd.offDist = Math.max(0, Math.abs(lateral) - fd.hw);
      // G6: caps by surfaceAt zone 0.70 / 0.50 / 0.30, reached over 0.15 s; MT / slipstream boosts are cancelled
      // off-road; item (star / mushroom), dash and rocket boosts punch through as before.
      fdSurfaceAt(tParam, lateral, fdSurf);
      fd.zone = fdSurf.zone;
      let capT = fd.zone === "shoulder" ? K.OFFROAD_CAP_SHOULDER : fd.zone === "medium" ? K.OFFROAD_CAP_MEDIUM : fd.zone === "deep" ? K.OFFROAD_CAP_DEEP : 1;
      if (packCap != null) {
        const lifted = packCapScales && boosting ? packCap * boostMultActive : packCap;
        capT = Math.min(capT, lifted);
      }
      // Skis and drills: part of what the dirt takes comes back. A track's own limits still hold.
      if (tune.fx.dirt && fd.zone !== "road" && packCap == null) capT = 1 - (1 - capT) * (1 - tune.fx.dirt);
      fd.capMul = capT >= fd.capMul ? capT : Math.max(capT, fd.capMul - dt / K.OFFROAD_CAP_RAMP_S);
      if (fd.zone !== "road" && boosting && !packKeepBoost && softExtra > 0) {
        boostTimer = Math.max(0, boostTimer - softExtra);
        softExtra = 0;
        fd.boostCancels++;
        fd.lastBoostCancel = "soft";
        if (!boostHard || boostTimer <= 0) {
          boosting = false;
          boostTimer = 0;
          boostCooldown = 0;
          boostFromCoins = false;
          boostHard = false;
          boostMultActive = BOOST_MULT;
          boostDurationActive = BOOST_DURATION;
          boostBadge.style.opacity = "0";
          boostBadge.textContent = "BOOST";
        }
      }
      // Skip the cruise cap while boostBlend is easing the boost cap down, so rundown stays smooth.
      if (!boosting && !fd.airborne && boostBlend < 0.01) {
        const cap = MAX_SPEED * stats.top * chase * fd.capMul * (1 + RIVAL_KNOBS.SLIP_TOW_SPEED * rivalField.slip.tow);
        if (speed > cap) speed = Math.max(cap, speed - K.OFFROAD_CAP_DRAG * dt);
      }
      bumpAmt = Math.max(0, bumpAmt - BUMP_DECAY * dt);
      // ---- R3 slope block: vertical state. D5: glued to surfaceAt; G7: ballistic off kicker lips only. ----
      {
        const ys = fdSurf.y; // surfaceAt(tParam, lateral) from the off-road step above
        const g = K.GRAVITY;
        fd.sinceLand += dt;
        if (!fd.vInit) { fd.py = ys; fd.vy = 0; fd.vInit = true; fd.airborne = false; }
        else if (!fd.airborne) {
          const holeNow = fdHoleAt(tParam);
          if (holeNow) {
            // The hole has no road. Launch with the ramp's climb. Don't snap down into the void.
            fd.airborne = true;
            fd.airT = dt;
            fd.airCount++;
            // R5 lips are 5°. Use the ramp's real climb; 5° only if this step has no climb yet.
            const lipRad = (5 * Math.PI) / 180;
            const lipClimb = Math.abs(speed) * Math.sin(lipRad);
            const climb = fd.vy > lipClimb * 0.5 ? fd.vy : lipClimb;
            const vh = Math.hypot(fd.vx, fd.vz);
            if (vh > 0.1 && Math.abs(speed) > 1) {
              const th = Math.atan2(climb, vh);
              const vh2 = Math.abs(speed) * Math.cos(th);
              fd.vx *= vh2 / vh;
              fd.vz *= vh2 / vh;
              fd.vy = Math.abs(speed) * Math.sin(th);
              speed = Math.sign(speed || 1) * vh2;
              fd.launchVh = vh2;
            } else fd.vy = climb;
            fd.launch = { x: fd.px, z: fd.pz, t: tParam, deg: (Math.atan2(fd.vy, Math.max(0.1, fd.launchVh)) * 180) / Math.PI, speed: Math.abs(speed) };
            fd.airGapT = -1;
          } else {
          const ballistic = fd.py + fd.vy * dt - 0.5 * g * dt * dt;
          if (fdInKicker(tParam) && fd.vy > 0.5 && ys < ballistic - K.AIR_LAUNCH_EPS) {
            fd.airborne = true;
            fd.airT = dt;
            fd.airCount++;
            const vh = Math.hypot(fd.vx, fd.vz);
            // launch from the surface with the mid-step slope (previous step's vs this step's), i.e. the lip tangent here
            fd.vy = 0.5 * (fd.vy + (ys - fd.py) / dt);
            fd.py = ys;
            // `speed` is the kart's along-surface speed: launch with |v| = speed along the lip tangent (no free 3D gain).
            if (vh > 0.1) {
              const th = Math.atan2(fd.vy, vh);
              const vh2 = Math.abs(speed) * Math.cos(th);
              fd.vx *= vh2 / vh; fd.vz *= vh2 / vh;
              fd.vy = Math.abs(speed) * Math.sin(th);
              speed = Math.sign(speed) * vh2;
              fd.launchVh = vh2;
            }
            fd.launch = { x: fd.px, z: fd.pz, t: tParam, deg: (Math.atan2(fd.vy, fd.launchVh) * 180) / Math.PI, speed: fd.launchVh };
            fd.airGapT = -1;
          } else {
            fd.vy = dt > 0 ? (ys - fd.py) / dt : 0; // surface-following vertical speed (launch velocity source)
            fd.py = ys;
          }
          }
        } else {
          fd.airT += dt;
          fd.py += fd.vy * dt - 0.5 * g * dt * dt;
          fd.vy -= g * dt;
          if (fd.airGapT >= 0) fd.airGapT += dt;
          else if (fd.py - ys > 0.005) fd.airGapT = 0; // Track Mesh's clock: air counted from a 5 mm gap
          if (fd.py <= ys && !fdHoleAt(tParam) && !packVoid) {
            // touchdown: keep the planar (forward) speed, kill the normal component, no bounce, no bonus.
            const n = fdSurf.normal;
            const vh = Math.hypot(fd.vx, fd.vz);
            const vn = fd.vx * n.x + fd.vy * n.y + fd.vz * n.z;
            const tx = fd.vx - vn * n.x, ty = fd.vy - vn * n.y, tz = fd.vz - vn * n.z;
            const tangentBefore = Math.hypot(tx, ty, tz);
            const L0 = fd.launch;
            fd.lastAir = {
              airS: fd.airT,
              airGapS: Math.max(0, fd.airGapT),
              carryM: L0 ? Math.hypot(fd.px - L0.x, fd.pz - L0.z) : 0,
              launchDeg: L0 ? L0.deg : 0,
              impactNormalV: -vn,
              planarBefore: vh,
              planarAfter: vh,
              tangentBefore,
              alongAfter: 0,
              tLand: tParam,
            };
            // keep the surface-tangent speed: planar = |v_t|·cos(grade) (n.y = cos of the landing slope); normal part dropped.
            if (vh > 0.1) {
              const vh2 = tangentBefore * Math.max(0.5, n.y);
              fd.vx *= vh2 / vh; fd.vz *= vh2 / vh;
              speed = Math.sign(speed || 1) * vh2;
              fd.lastAir.planarAfter = vh2;
            }
            fd.py = ys;
            fd.vy = 0;
            fd.airborne = false;
            fd.sinceLand = 0;
            if (trickReady) {
              trickReady = false;
              if (fd.airT > 0.25) { startBoost(0.8 * tune.fx.trick, 1.2, "TRICK"); feat("trick"); }
            }
            // kicker landing with Shift held → drift can start like a hop touchdown (direction = current steer)
            if (keys.drift && !fd.driftActive) { fd.postHopT = 0; fd.hopDir = Math.sign(steerInput); }
          }
        }
        if (fd.airborne && !fdInKicker(tParam)) fd.airOutsideKicker++;
        if (fd.lastAir && fd.sinceLand > 0.05 && fd.lastAir.alongAfter === 0) {
          // forward speed along the surface ~3 frames after touchdown (planar speed / cos(grade))
          const vh = Math.hypot(fd.vx, fd.vz);
          fd.lastAir.planarAfter = vh;
          fd.lastAir.alongAfter = Math.sqrt(vh * vh + fd.vy * fd.vy);
        }
      }
    }

    // Drive Feel rivals v1: AI step + rival↔player contact (shared bump feel) + slipstream.
    {
      // Rivals launch on GO (Track Mesh countdown); restart → back to the grid.
      const rsNow = spikeTrack.lap.raceState;
      if (rsNow === "countdown" && rivalsPrevRaceState !== null && rivalsPrevRaceState !== "countdown") {
        if (spikeMode !== "trial" && FIELD_IDS.length) {
          gridDeal = dealGridSlots(fieldCount, undefined, forcedGridSlot);
        }
        rivalField.reset(gridDeal.rivalSlots);
        playerGrid = gridSlot(gridDeal.playerSlot, trackLength, (t) => roadW.at(t), spikeMode === "trial");
        fdPlaceAt(playerGrid.t, playerGrid.lateral);
        snapCamToPlayer();
      }
      rivalsPrevRaceState = rsNow;
      rivalsRaceStarted = rsNow !== "countdown";
    }
    {
      const rf = rivalField.update(
        dt,
        now / 1000,
        { t: ((tParam % 1) + 1) % 1, speed, lateral, world: { x: fd.px, z: fd.pz, yaw: fd.heading, vx: fd.vx, vz: fd.vz } },
        rivalsRaceStarted,
      );
      fd.rsContacts += (rf as { contacts?: unknown[] }).contacts?.length ?? 0;
      if (rf.hit && !debugNoContact && !isShielded()) {
        fd.rsTouchFrames++;
        if (rf.hit.punchFrac > 0) fd.rsFreshHits++;
        if (legacyLateral) {
          lateral = THREE.MathUtils.clamp(lateral + rf.hit.lateralNudge, -latLimit, latLimit);
        } else {
          // R3: world-space shove; the wall resolves it next step. R2 hook: explicit push/dv win over lateralNudge.
          const h = rf.hit;
          if (h.push) {
            fd.px += h.push.x;
            fd.pz += h.push.z;
          } else {
            const f = fdFrame(tParam);
            fd.px += f.right.x * h.lateralNudge;
            fd.pz += f.right.z * h.lateralNudge;
            lateral += h.lateralNudge;
          }
          fd.vx *= h.speedMul;
          fd.vz *= h.speedMul;
          if (h.dv) {
            let dx = h.dv.x;
            let dz = h.dv.z;
            if (slideLoose > 0.25) {
              const nx = Math.sin(fd.heading);
              const nz = Math.cos(fd.heading);
              const along = dx * nx + dz * nz;
              const cap = -1.8;
              if (along < cap) { dx += nx * (cap - along); dz += nz * (cap - along); }
            }
            fd.vx += dx;
            fd.vz += dz;
            speed += dx * Math.sin(fd.heading) + dz * Math.cos(fd.heading);
          }
          fd.lowGripT = FREE_DRIVE_KNOBS.HIT_LOW_GRIP_S;
        }
        speed *= rf.hit.speedMul;
        // Rocket Ships R2 merge: bump only on a FRESH contact (punchFrac > 0); continued touching doesn't re-fire every BUMP_COOLDOWN.
        if (rf.hit.punchFrac > 0 && now / 1000 - lastBumpAt > BUMP_COOLDOWN) {
          lastBumpAt = now / 1000;
          fd.rsBumpSfx++;
          bumpAmt = Math.max(bumpAmt, BUMP_PUNCH * rf.hit.punchFrac);
          Sfx.sfxBump(rf.hit.punchFrac / 1.5, true);
          bumped(rf.hit);
          feat("bump");
          if (tune.fx.boop && spikeMode === "gp") { coinsSpent -= tune.fx.boop; Sfx.sfxCoin(); spikeItems.tell(`Boop! +${tune.fx.boop} coins`); }
        }
      }
      // Slipstream pop rides the existing boost path (engine rev only).
      if (
        rf.slipstreamReady &&
        startBoost(RIVAL_KNOBS.SLIP_POP_DURATION * (0.45 + 0.55 * rf.slipPower), RIVAL_KNOBS.SLIP_POP_MULT, "SLINGSHOT")
      ) {
        rivalField.consumeSlipstream();
        Sfx.sfxSling();
        feat("sling");
        spikeItems.sling(RIVAL_KNOBS.SLIP_POP_DURATION * (0.45 + 0.55 * rf.slipPower));
        shakeBy(0.35);
      }
      packMech.stepWorld(dt, tParam, Math.max(1, spikeTrack.lap.lap), spikeTrack.lap.raceState === "racing");
      if (packMech.freshHits(tParam, lateral, fd.airborne)) {
        if (!spikeItems.crackShield()) {
          speed *= 0.45;
          fd.vx *= 0.45;
          fd.vz *= 0.45;
          fd.steerLockT = Math.max(fd.steerLockT, 1);
          if (fd.driftActive) { fd.driftActive = false; driftCharge = 0; }
        }
      }
      packMech.commitHits();
    }

    if (legacyLateral) {
      const tSafe = ((tParam % 1) + 1) % 1;
      const pos = trackCurve.getPointAt(tSafe);
      tangent.copy(trackCurve.getTangentAt(tSafe)).normalize();
      right.crossVectors(tangent, up);
      if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
      else right.normalize();

      shipGroup.position.copy(pos).addScaledVector(right, lateral);
      // Drive Feel off-road slowdown (drag + cap past the road edge; boosts punch through).
      speed = applyOffroad(speed, offroadDistance(shipGroup.position, roadW.variable ? roadW.at : undefined), dt, boosting, MAX_SPEED);
      shipGroup.position.y += 0.55;
      lookAhead
        .copy(pos)
        .addScaledVector(tangent, speed >= 0 ? 1 : -1)
        .addScaledVector(right, lateral);
      lookAhead.y += 0.55; // Drive Feel r1 task 8: same lift as the ship → nose follows the track slope (was ~29° nose-down)
      shipGroup.up.copy(up);
      // Drive Feel r1 task 8: stable frame. Heading + pitch from the travel direction, bank as the innermost LOCAL roll
      // about the nose (Euler order YXZ). Old code did lookAt() then overwrote rotation.z on an XYZ Euler: on the
      // x≈π/z≈π branch lookAt picks for ~half the headings that dropped a π roll → upside-down group.
      // Same as lookAt(lookAhead) + rotateZ(bank), but rotation.z now always equals the bank (Exhaust FX reads it).
      {
        const fx = lookAhead.x - shipGroup.position.x;
        const fy = lookAhead.y - shipGroup.position.y;
        const fz = lookAhead.z - shipGroup.position.z;
        const fl = Math.hypot(fx, fy, fz) || 1;
        const bankLat = drifting ? WEIGHT_BANK : BANK_LAT;
        // lateral normalised to the reference half-width (identical at the 2.03 fallback) so wide roads don't over-bank
        const latN = roadW.variable ? lateral * (ROAD_HALF_WIDTH / Math.max(0.5, roadW.at(((tParam % 1) + 1) % 1))) : lateral;
        const bank = THREE.MathUtils.clamp(-latN * bankLat - steerInput * BANK_STEER, -BANK_MAX_RAD, BANK_MAX_RAD);
        shipGroup.rotation.set(-Math.asin(THREE.MathUtils.clamp(fy / fl, -1, 1)), Math.atan2(fx, fz), bank, "YXZ");
        shipGroup.userData.bank = bank;
      }

    } else {
      // R3 D1 pose: y from surfaceAt(t, lateral), hull up = surface normal, yaw = ψ, visual roll from yawRate·speed.
      const f = fdFrame(tParam);
      tangent.copy(f.tangent);
      right.copy(f.right);
      fdSurfaceAt(tParam, lateral, fdSurf);
      // R3 slope block: y from the vertical state (D5 glued / G7 ballistic) + the G1 hop arc.
      const yBase = fd.vInit ? fd.py : fdSurf.y;
      shipGroup.position.set(fd.px, yBase + 0.55 + fd.hopY, fd.pz);
      fd.surfaceGap = yBase - fdSurf.y;
      const n = fd.airborne ? up : fdSurf.normal;
      const nX = Math.sin(fd.heading);
      const nZ = Math.cos(fd.heading);
      // nose projected onto the surface plane
      const nd = nX * n.x + nZ * n.z;
      let fx = nX - n.x * nd;
      let fy = -n.y * nd;
      let fz = nZ - n.z * nd;
      const fl = Math.hypot(fx, fy, fz) || 1;
      fx /= fl; fy /= fl; fz /= fl;
      lookAhead.copy(shipGroup.position).add(tmp.set(fx, fy, fz));
      shipGroup.up.copy(up);
      // surface roll: local +X of the yaw frame is (cos ψ, 0, −sin ψ); bank so local up = normal.
      const surfRoll = -Math.asin(THREE.MathUtils.clamp(n.x * Math.cos(fd.heading) - n.z * Math.sin(fd.heading), -1, 1));
      // visual lean from lateral acceleration (same sign convention as the rail: right turn → negative)
      const latAcc = fd.yawRate * Math.abs(speed);
      const lean = THREE.MathUtils.clamp(-latAcc * FREE_DRIVE_KNOBS.ROLL_PER_ACC, -BANK_MAX_RAD, BANK_MAX_RAD);
      const bank = surfRoll + lean;
      // pitch: surface pitch on the ground; in the air ease toward the flight path, ease back for LAND_PITCH_S after touchdown.
      const pitchSurf = -Math.asin(THREE.MathUtils.clamp(fy, -1, 1));
      const KP = FREE_DRIVE_KNOBS;
      if (fd.airborne) {
        const vhP = Math.hypot(fd.vx, fd.vz) || 1;
        const pitchAir = -Math.atan2(fd.vy, vhP) * 0.6;
        fd.pitchVis += (pitchAir - fd.pitchVis) * (1 - Math.exp(-KP.AIR_PITCH_RATE * dt));
      } else if (fd.sinceLand < KP.LAND_PITCH_S) {
        fd.pitchVis += (pitchSurf - fd.pitchVis) * (1 - Math.exp(-KP.LAND_PITCH_RATE * dt));
      } else fd.pitchVis = pitchSurf;
      if (trickT > 0) trickT = Math.max(0, trickT - dt);
      const spin = trickT > 0 ? trickDir * Math.PI * 2 * (1 - trickT / TRICK_S) ** 0.8 : 0;
      shipGroup.rotation.set(fd.pitchVis, fd.heading + noseSwing, bank + spin, "YXZ");
      shipGroup.userData.bank = bank;
    }

    // Rival placement now happens inside rivalField.update (spikeRivals.ts).
    // Track Mesh: laps / respawn (applied here, ship re-placed next frame under the fade) / dash / shadows.
    if (debugWarpM > 0) {
      // DEV-ONLY (?spikeDebug): chunked so every unwrap (laps, rivals) sees < 0.5 lap per frame.
      const step = Math.min(debugWarpM, trackLength * 0.3);
      debugWarpM -= step;
      if (legacyLateral) tParam = (tParam + step / trackLength) % 1;
      else {
        const rel = wrapPi(fd.heading - tangentHeading(tParam));
        fdPlaceAt(tParam + step / trackLength, lateral, rel);
        fd.camYaw = fd.heading;
      }
    }
    if (spikeTrack.lap.raceState === "countdown") {
      speed = 0;
      fd.vx = 0;
      fd.vz = 0;
      fdPlaceAt(playerGrid.t, playerGrid.lateral);
    }
    const trk = spikeTrack.update(dt, { t: tParam, lateral, speed, y: shipGroup.position.y, accelHeld: heldKeys.accel, pos: shipGroup.position, guided: packGuided });
    ghost?.update(tParam, 0);
    if (trk.respawn) {
      tParam = trk.respawn.t; lateral = trk.respawn.lateral; speed = trk.respawn.speed;
      Sfx.sfxFall();
      // R3: free kart drops in on the road facing the tangent, rolling along it.
      if (!legacyLateral) { fdPlaceAt(trk.respawn.t, trk.respawn.lateral, 0); fd.camYaw = fd.heading; driftCharge = 0; boostBlend = 0; }
    }
    if (raceHud && spikeTrack.lap.invalidLaps !== missedSeen) {
      missedSeen = spikeTrack.lap.invalidLaps;
      raceHud.callout("MISSED GATE");
    }

    const followRate = boosting ? CAM_BOOST_FOLLOW : CAM_FOLLOW;
    const camLerp = 1 - Math.exp(-followRate * dt);
    if (legacyLateral) {
      const behind = speed >= -0.5 ? -CAM_BACK : 6.2;
      const lookDist = speed >= -0.5 ? CAM_LOOK : -4;
      camPos.copy(shipGroup.position).addScaledVector(tangent, behind).add(tmp.set(0, CAM_HEIGHT, 0));
      camPos.addScaledVector(right, -Math.sign(lateral || 1) * bumpAmt * 0.85);
      camTarget
        .copy(shipGroup.position)
        .addScaledVector(tangent, lookDist)
        .add(tmp.set(0, CAM_LOOK_Y, 0));
      camPosSmooth.lerp(camPos, camLerp);
      camLookSmooth.lerp(camTarget, camLerp);
    } else {
      // R3 D4: chase cam behind the NOSE. ψcam follows ψ at CAM_YAW_FOLLOW; while drifting it
      // leans ~30% toward the velocity heading. Same CAM_BACK / HEIGHT / LOOK / LOOK_Y / FOV.
      const K = FREE_DRIVE_KNOBS;
      // G8: look along the direction of travel (velocity) blended with the nose (drift keeps its own, smaller blend).
      let camGoal = fd.heading;
      if (Math.hypot(fd.vx, fd.vz) > 1 && speed >= 0) camGoal = fd.heading + (fd.driftActive ? K.CAM_DRIFT_VEL_BLEND : K.CAM_VEL_BLEND) * wrapPi(Math.atan2(fd.vx, fd.vz) - fd.heading);
      fd.camYaw = wrapPi(fd.camYaw + wrapPi(camGoal - fd.camYaw) * (1 - Math.exp(-K.CAM_YAW_FOLLOW * dt)));
      const cfx = Math.sin(fd.camYaw);
      const cfz = Math.cos(fd.camYaw);
      // Falls back a little with speed, further under boost, and sinks for a moment on landing.
      const back = CAM_BACK + 0.9 * Math.min(1, Math.abs(speed) / MAX_SPEED) + 0.9 * fd.fovBoost;
      const dip = fd.sinceLand < 0.3 && fd.airT > 0.2 ? 0.5 * Math.sin((fd.sinceLand / 0.3) * Math.PI) : 0;
      camPos.copy(shipGroup.position).add(tmp.set(-cfx * back, CAM_HEIGHT - dip, -cfz * back));
      camPos.addScaledVector(right, -Math.sign(lateral || 1) * bumpAmt * 0.85);
      camTarget.copy(shipGroup.position).add(tmp.set(cfx * CAM_LOOK, CAM_LOOK_Y, cfz * CAM_LOOK));
      camPosSmooth.lerp(camPos, camLerp);
      camLookSmooth.lerp(camTarget, camLerp);
      // never put the lens past the wall line (low T4 barriers / hairpin infield)
      fdP.set(camPosSmooth.x, 0, camPosSmooth.z);
      const ce = trackEdgeInfo(fdP, { hintT: tParam, maxDt: 0.03 });
      fdSurfaceAt(ce.t, ce.lateral, fdCamSurf);
      const camLim = (roadW.at(ce.t) + K.OFFROAD_BAND_M) * Math.cos(fdCamSurf.bankRad) - K.CAM_WALL_MARGIN;
      // G8: never below the surface under the lens (+ margin) — hills, crests, kickers.
      // A sample more than 4 m under the ship is a lower deck or the shortcut under a loop.
      // Hold the lens on the deck the ship is on, and ease the lift so it does not pop.
      const shipY = shipGroup.position.y;
      let floorY = fdCamSurf.y;
      // A sample more than 1.25 m under the ship is a lower deck, the Station spiral, or the shortcut under a loop.
      if (shipY - floorY > 1.25) floorY = shipY - 0.35;
      const camFloor = floorY + K.CAM_GROUND_MARGIN;
      const pen = camFloor - camPosSmooth.y;
      if (pen > 0.35) {
        camPosSmooth.y = camFloor;
        fd.camGroundClamps = (fd.camGroundClamps ?? 0) + 1;
      } else if (pen > 0.02) {
        const rate = 8 + Math.min(36, pen * 6);
        camPosSmooth.y += pen * (1 - Math.exp(-rate * dt));
        fd.camGroundClamps = (fd.camGroundClamps ?? 0) + 1;
      }
      fd.camGroundGap = camPosSmooth.y - floorY;
      if (Math.abs(ce.lateral) > camLim) {
        const cf = fdFrame(ce.t);
        const pull = Math.abs(ce.lateral) - camLim;
        const eased = pull * (1 - Math.exp(-(6 + Math.min(20, pull * 2)) * dt));
        camPosSmooth.x -= cf.right.x * Math.sign(ce.lateral) * eased;
        camPosSmooth.z -= cf.right.z * Math.sign(ce.lateral) * eased;
        fd.camClamps = (fd.camClamps ?? 0) + 1;
      }
    }
    if (!debugHoldCam) {
      camera.position.copy(camPosSmooth);
      camera.lookAt(camLookSmooth);
      camRoll += (-fd.yawRate * FREE_DRIVE_KNOBS.CAM_ROLL * Math.min(1, Math.abs(speed) / 30) - camRoll) * (1 - Math.exp(-5 * dt));
      camera.rotateZ(camRoll);
      applyFeel(dt);
      cine.apply(camera, dt, { ship: shipGroup.position, heading: fxHeading(), state: spikeTrack.lap.raceState, countdownLeft: spikeTrack.lap.countdownLeft });
    }
    decorHandle?.tick?.(camera.position);

    let nextFov = boosting ? CAM_BOOST_FOV : CAM_FOV;
    if (!legacyLateral) {
      // G8: eased +10° FOV boost kick (was a 3.5° step).
      const KF = FREE_DRIVE_KNOBS;
      const goal = boosting ? 1 : 0;
      fd.fovBoost += (goal - fd.fovBoost) * (1 - Math.exp(-(goal > fd.fovBoost ? KF.CAM_FOV_RATE_UP : KF.CAM_FOV_RATE_DOWN) * dt));
      const pace = Math.min(1, Math.abs(speed) / MAX_SPEED);
      nextFov = Math.round((CAM_FOV + KF.CAM_SPEED_FOV * pace * pace + KF.CAM_BOOST_FOV_KICK * fd.fovBoost + 4 * rivalField.slip.tow) * 10) / 10;
    }
    if (nextFov !== lastFov) {
      lastFov = nextFov;
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }

    skydomeTex.position.copy(camera.position);
    skydomeProc.position.copy(camera.position);

    const speed01 = THREE.MathUtils.clamp(Math.abs(speed) / (MAX_SPEED * BOOST_MULT), 0, 1);
    Sfx.setEngine(speed01, boosting, legacyLateral ? "asphalt" : fdSurf.zone); // R3 D3: real surface (Arcade HUD H2 branch) [arcade-hud r3] surface = surfaceAt zone (road/shoulder/medium/deep)
    updateExhaustFx(dt, speed01, boosting);
    // Spike Art FX: per-frame (pickups use ship world pos; MT flare on badge edge)
    pickups.update(dt, shipGroup.position, now / 1000, rivalField.getRivalStates());
    speedFx.update(dt, speed01, boosting, false, rivalField.slip.tow * (0.35 + 0.65 * rivalField.slip.charge)); // Spike Art FX: MT flare now via onMiniTurbo(tier)

    stepParts(dt);
    hudAcc += dt;
    if (hudAcc >= 0.12) {
      hudAcc = 0;
      updateHud();
    }

    if (race && raceHud) {
      // Arcade HUD final: session rules + chrome; results hand-off to React after FINISH hold.
      race.update(dt);
      raceHud.update(race.snap());
      trackMap?.update(dt, shipGroup.position, rivalField.getRivalStates());
      // [arcade-hud r3] begin — H3 WRONG WAY + Addendum G off-road depth (display only)
      raceHud.setWrongWay(wrongWayBanner && race.phase === "race");
      raceHud.setSurface(race.phase === "race" && !legacyLateral ? fdSurf.zone : "road");
      // [arcade-hud r3] end
      const core = race.result();
      if (core && !raceReported && raceMode) {
        raceReported = true;
        tally.coins = liveCoins();
        raceDone({ mode: raceMode, theme: opts.theme ?? "highway", place: core.place, field: core.field, ai: opts.aiDifficulty ?? "normal", cls: net?.cls ?? speedClass(), racer: myId(), own: !!own, online: !!net, tally });
        raceHud.fadeOut();
        hud.style.transition = "opacity 0.45s ease";
        hud.style.opacity = "0";
        const theme = opts.theme ?? "highway";
        opts.onFinish?.({ ...core, mode: raceMode, theme, themeLabel: THEMES[theme].label, laps: race.laps });
        window.setTimeout(() => {
          const live = (container as HTMLElement & { __spikeRace?: object }).__spikeRace;
          if (live !== raceToken || net) return; // online the others still need this machine
          try {
            endRace();
          } catch (err) {
            console.error("[spike] could not free the race", err);
          }
        }, 0);
      }
    }
    stepNet();
    spikeItems.update(dt); // Item Juice: after ship/cam placement (visual-only spin on top)
    Object.assign(keys, heldKeys); // Track Mesh: restore physically-held keys after the input lock
    if (render) drawFrame();
  };

  const tick = (now: number) => {
    if (disposed || gpuDead) return;
    raf = requestAnimationFrame(tick);
    const rawMs = now - lastTs;
    if (spikeTrack.lap.raceState === "countdown" && spikeTrack.lap.countdownValue >= 1) countdownFrameMs.push(rawMs);
    lastTs = now;
    if (debugStepping) return;
    if (countdownArmed && spikeTrack.lap.raceState !== "finished") pace.frame(now);
    const wall = Math.min(0.25, Math.max(0.001, rawMs / 1000));
    // Even steps of about a sixtieth. A frame that is a hair late is still one step, not two.
    const total = wall * cine.timeScale(), n = Math.max(1, Math.ceil(total * 60 - 0.35)), h = total / n;
    for (let i = 1; i <= n; i++) simStep(h, now, i === n);
  };

  if (spikeDebug) {
    // Drive Feel (DEV-ONLY, ?spikeDebug): fixed-timestep stepping. Extends the existing object.
    type DbgInput = { accel?: boolean; brake?: boolean; left?: boolean; right?: boolean; drift?: boolean; boost?: boolean };
    const w = window as unknown as { __spikeDebug?: Record<string, unknown> };
    const dbg = (w.__spikeDebug ??= {});
    const mtAll: string[] = [];
    let mtCall: string[] | null = null;
    mtDbgUnsub = onMiniTurbo((tier) => {
      mtAll.push(tier);
      mtCall?.push(tier);
    });
    const inputKeys = ["accel", "brake", "left", "right", "drift", "boost"] as const;
    let simNow = 0;
    dbg.fireEvent = (i: number, run?: number) => look?.fire(i, run);
    Object.assign(dbg, {
      setSteerAxis: (v: number | null) => { steerAxis = v; }, // [drive-feel analog] QA harness only
      setInput: (partial: DbgInput | null) => {
        if (partial === null) {
          debugInput = null;
          for (const k of inputKeys) keys[k] = false;
          return;
        }
        // Full state each call. Omitted keys are off, so a recover of { accel: true }
        // drops drift/steer instead of merging them into the next hold.
        const next: Partial<Record<keyof typeof keys, boolean>> = {};
        for (const k of inputKeys) next[k] = partial[k] === true;
        debugInput = next;
        Object.assign(keys, debugInput);
      },
      stepFixed: (ms: number, dtMs = 16.667) => {
        if (!debugStepping) {
          debugStepping = true;
          simNow = lastTs;
        }
        const n = Math.max(1, Math.round(ms / dtMs));
        const events: string[] = [];
        mtCall = events;
        for (let i = 0; i < n; i++) {
          simNow += dtMs;
          simStep(dtMs / 1000, simNow, i === n - 1);
        }
        mtCall = null;
        return {
          speed,
          lateral,
          driftCharge,
          boosting,
          badge: boosting ? boostBadge.textContent || "" : "",
          mtEvents: events,
        };
      },
      /** Drives by itself without drawing and reports what went wrong. mode "keys" steers on/off, "touch" uses the analog axis. */
      autoDrive: (o: { laps?: number; mode?: "keys" | "touch"; skill?: "flat" | "brake" | "drift"; trace?: number; maxS?: number; look?: number }) => {
        debugStepping = true;
        simNow = Math.max(simNow, lastTs, performance.now());
        const dtMs = 1000 / 60;
        const want = o.laps ?? 1;
        const from = spikeTrack.lap.lapsCompleted;
        const issues: { what: string; t: number; v: number }[] = [];
        const note = (what: string, v: number) => {
          const last = issues[issues.length - 1];
          if (last && last.what === what && Math.abs(last.t - tParam) < 0.006) {
            if (Math.abs(v) > Math.abs(last.v)) last.v = +v.toFixed(3);
          } else if (issues.length < 400) issues.push({ what, t: +tParam.toFixed(4), v: +v.toFixed(3) });
        };
        const q = new THREE.Vector3();
        const look = new THREE.Vector3();
        const prevLook = new THREE.Vector3();
        let prevTurn = 0;
        let prevPitch = 0;
        let n = 0;
        let offS = 0;
        let airS = 0;
        let speedSum = 0;
        let hits = fd.wallHits;
        let falls = 0;
        let wasT = tParam;
        let prevY = shipGroup.position.y;
        let prevVy = 0;
        let camJolt = 0;
        let botDrift = 0;
        const log: (number | string)[][] = [];
        let topV = 0;
        let brakeS = 0;
        let driftS = 0;
        const seenRespawn = () => (spikeTrack.lastRespawn ? JSON.stringify(spikeTrack.lastRespawn) : "");
        let lastResp = seenRespawn();
        keys.accel = true;
        debugInput = { accel: true };
        for (; n < (o.maxS ?? 150) * 60 && spikeTrack.lap.lapsCompleted < from + want; n++) {
          const heading = (m: number) => tangentHeading((tParam + m / trackLength) % 1);
          /** Radius of the road m metres ahead. */
          const radius = (m: number) => 14 / Math.max(1e-4, Math.abs(wrapPi(heading(m + 7) - heading(m - 7))));
          const ahead = Math.max(9, Math.abs(speed) * (o.look ?? 0.42));
          trackCurve.getPointAt((tParam + ahead / trackLength) % 1, q);
          const err = wrapPi(Math.atan2(q.x - fd.px, q.z - fd.pz) - (fd.driftActive ? Math.atan2(fd.vx, fd.vz) : fd.heading));
          const steer = THREE.MathUtils.clamp(-err * 4, -1, 1);
          let brake = false;
          let drift = false;
          if (o.skill === "brake" || o.skill === "drift") {
            const grip = (m: number) => {
              const R = radius(m);
              let v = MAX_SPEED * 1.3;
              while (v > 14 && v / freeYawMax(v) > R * 1.12) v -= 1;
              return Math.sqrt(v * v + 2 * 30 * Math.max(0, m - 4));
            };
            let limit = 99;
            for (let m = 6; m < 70; m += 5) limit = Math.min(limit, grip(m));
            if (o.skill === "drift") {
              const near = Math.min(radius(8), radius(18));
              if (!botDrift && limit < speed - 2 && near < 60 && Math.abs(steer) > 0.2) botDrift = Math.sign(steer);
              else if (botDrift && Math.min(radius(6), radius(16)) > 80) botDrift = 0;
              drift = botDrift !== 0;
              if (drift) limit = 99;
            }
            brake = speed > limit;
            if (brake) brakeS += 1 / 60;
            if (fd.driftActive) driftS += 1 / 60;
          }
          if (o.mode === "touch") {
            steerAxis = steer;
            fingerDown = true;
          } else {
            steerAxis = null;
            const lock = drift && !fd.driftActive;
            debugInput = { accel: !brake, brake, drift, left: lock ? botDrift < 0 : steer < -0.16, right: lock ? botDrift > 0 : steer > 0.16 };
            Object.assign(keys, { left: false, right: false }, debugInput);
          }
          simNow += dtMs;
          simStep(dtMs / 1000, simNow, false);
          speedSum += Math.abs(speed);
          topV = Math.max(topV, speed);
          if (fd.offDist > 0) offS += 1 / 60;
          if (o.trace && n % 12 === 0 && log.length < o.trace) log.push([+(n / 60).toFixed(1), +tParam.toFixed(4), +speed.toFixed(1), +lateral.toFixed(1), +steer.toFixed(2), +fd.steerSm.toFixed(2), +(wrapPi(fd.heading - tangentHeading(tParam)) * 57.3).toFixed(0), +fd.yawRate.toFixed(2), turnCharging ? 1 : 0, fd.driftActive ? 1 : 0, fd.zone]);
          if (fd.airborne) airS += 1 / 60;
          if (fd.wallHits !== hits) { note("wall", fd.lastWall?.angleDeg ?? 0); hits = fd.wallHits; }
          const resp = seenRespawn();
          if (resp !== lastResp) { note("respawn", 1); lastResp = resp; falls++; }
          let dT = Math.abs(tParam - wasT);
          if (dT > 0.5) dT = 1 - dT;
          if (dT * trackLength > 3) note("jump-along-track m", dT * trackLength);
          wasT = tParam;
          const vy = (shipGroup.position.y - prevY) * 60;
          if (!fd.airborne && n > 5 && Math.abs(vy - prevVy) > 3.2) note("road-kick m/s", vy - prevVy);
          prevVy = vy;
          prevY = shipGroup.position.y;
          camera.getWorldDirection(look);
          if (n > 5) {
            const turn = Math.atan2(look.x, look.z) - Math.atan2(prevLook.x, prevLook.z);
            const pitch = look.y - prevLook.y;
            const jolt = Math.hypot(wrapPi(turn) - prevTurn, pitch - prevPitch) * 57.3;
            camJolt = Math.max(camJolt, jolt);
            if (jolt > 1.6) note("camera-jolt deg", jolt);
            prevTurn = wrapPi(turn);
            prevPitch = pitch;
          }
          prevLook.copy(look);
          if (!Number.isFinite(speed + tParam + shipGroup.position.y)) { note("NaN", 1); break; }
        }
        debugInput = null;
        steerAxis = null;
        for (const k of inputKeys) keys[k] = false;
        const count: Record<string, number> = {};
        for (const i of issues) count[i.what] = (count[i.what] ?? 0) + 1;
        return { seconds: +(n / 60).toFixed(1), lapM: Math.round(trackLength), avg: +(speedSum / n).toFixed(1), done: spikeTrack.lap.lapsCompleted - from, state: spikeTrack.lap.raceState, brakeS: +brakeS.toFixed(1), driftS: +driftS.toFixed(1), top: +topV.toFixed(0), offS: +offS.toFixed(1), airS: +airS.toFixed(1), falls, missed: spikeTrack.lap.invalidLaps, camJolt: +camJolt.toFixed(1), log, count, issues };
      },
      /** stepFixed without drawing. */
      traceFixedQuiet: (ms: number, dtMs = 16.667) => {
        if (!debugStepping) { debugStepping = true; simNow = lastTs; }
        for (let i = 0; i < Math.max(1, Math.round(ms / dtMs)); i++) { simNow += dtMs; simStep(dtMs / 1000, simNow, false); }
      },
      /** Like stepFixed but returns one sample per fixed step (renders once at the end). */
      traceFixed: (ms: number, dtMs = 16.667) => {
        if (!debugStepping) {
          debugStepping = true;
          simNow = lastTs;
        }
        const n = Math.max(1, Math.round(ms / dtMs));
        const out: { speed: number; lateral: number; driftCharge: number; boosting: boolean; boostMult: number; boostTimer: number; mt: string[] }[] = [];
        for (let i = 0; i < n; i++) {
          const events: string[] = [];
          mtCall = events;
          simNow += dtMs;
          simStep(dtMs / 1000, simNow, i === n - 1);
          out.push({ speed, lateral, driftCharge, boosting, boostMult: boosting ? boostMultActive : 1, boostTimer, mt: events });
        }
        mtCall = null;
        return out;
      },
      resumeRealtime: () => {
        debugStepping = false;
        lastTs = performance.now();
      },
      mtLog: () => mtAll.slice(),
      // Drive Feel r1 (DEV-only QA): rival internals, Coin Hunt rival coins, width source, course features, warp.
      rivals: () => rivalField.debugStates(),
      film: (fn: typeof filmHook) => { filmHook = fn; },
      stage: (i: number, s: { progress?: number; lateral?: number; speed?: number }) => rivalField.debugStage(i, s),
      ships: () => [{ id: myId(), group: shipGroup as THREE.Object3D }, ...aiRacerGroups.map((a, i) => ({ id: FIELD_IDS[i] ?? "", group: a.group as THREE.Object3D }))],
      scene, camera, renderer, THREE,
      /** Drive Feel r1 task 8: shipGroup pose (tick output, BEFORE Exhaust FX's leveller) + hullRoot world pose (after it). */
      shipPose: () => {
        shipGroup.updateMatrixWorld(true);
        const gq = shipGroup.getWorldQuaternion(new THREE.Quaternion());
        const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(gq); // lookAt frame: +Z = nose
        const upv = new THREE.Vector3(0, 1, 0).applyQuaternion(gq);
        const rgt = new THREE.Vector3(1, 0, 0).applyQuaternion(gq);
        const tSafe = ((tParam % 1) + 1) % 1;
        const tan = trackCurve.getTangentAt(tSafe).normalize().multiplyScalar(speed >= 0 ? 1 : -1);
        // roll about the nose: angle of local up vs the "no-roll" up (world up re-orthogonalised to fwd)
        const flatUp = new THREE.Vector3(0, 1, 0).addScaledVector(fwd, -fwd.y).normalize();
        const rollSigned = Math.atan2(new THREE.Vector3().crossVectors(flatUp, upv).dot(fwd), flatUp.dot(upv));
        const hq = hullRoot.getWorldQuaternion(new THREE.Quaternion());
        const conv = gq.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)); // -Z-nose model in a +Z-nose group
        const hullNose = new THREE.Vector3(0, 0, -1).applyQuaternion(hq);
        const hullUp = new THREE.Vector3(0, 1, 0).applyQuaternion(hq);
        const deg = 180 / Math.PI;
        return {
          t: tSafe, speed, lateral, driftCharge, boosting,
          bankIntended: typeof shipGroup.userData.bank === "number" ? (shipGroup.userData.bank as number) : shipGroup.rotation.z,
          euler: { x: shipGroup.rotation.x, y: shipGroup.rotation.y, z: shipGroup.rotation.z, order: shipGroup.rotation.order },
          pos: shipGroup.position.toArray(),
          groupPitchDeg: Math.asin(THREE.MathUtils.clamp(fwd.y, -1, 1)) * deg,
          trackSlopeDeg: Math.asin(THREE.MathUtils.clamp(tan.y, -1, 1)) * deg,
          groupRollRad: rollSigned,
          groupUpY: upv.y,
          groupRightY: rgt.y,
          yawErrDeg: Math.atan2(new THREE.Vector3().crossVectors(new THREE.Vector3(tan.x, 0, tan.z).normalize(), new THREE.Vector3(fwd.x, 0, fwd.z).normalize()).y, new THREE.Vector3(tan.x, 0, tan.z).normalize().dot(new THREE.Vector3(fwd.x, 0, fwd.z).normalize())) * deg,
          hullPitchDeg: Math.asin(THREE.MathUtils.clamp(hullNose.y, -1, 1)) * deg,
          hullUpY: hullUp.y,
          levellerCorrectionDeg: 2 * Math.acos(Math.min(1, Math.abs(conv.dot(hq)))) * deg,
          // R3 D1/D2/D4 readouts
          freeDrive: !legacyLateral,
          headingDeg: fd.heading * deg,
          slipDeg: fd.slip * deg,
          yawRateDeg: fd.yawRate * deg,
          steerSmoothed: fd.steerSm,
          driftActive: fd.driftActive,
          driftDir: fd.driftDir,
          camYawErrDeg: (() => {
            camera.updateMatrixWorld(true);
            const cd = camera.getWorldDirection(new THREE.Vector3());
            return Math.atan2(cd.x * fwd.z - cd.z * fwd.x, cd.x * fwd.x + cd.z * fwd.z) * deg;
          })(),
          camPos: camera.position.toArray(),
          surfaceGap: (() => { const sf = fdSurfaceAt(tSafe, lateral, newSurfaceSample()); return shipGroup.position.y - 0.55 - sf.y; })(),
          // R3 (Track Mesh height query): lowest visible mesh vertex of the player ship minus surfaceAt.y (ride height).
          hullClearance: (() => {
            const sf = fdSurfaceAt(tSafe, lateral, newSurfaceSample());
            const bb = new THREE.Box3();
            shipGroup.traverseVisible((o) => { const m = o as THREE.Mesh; if (m.isMesh && !(m.material as THREE.Material)?.transparent) bb.expandByObject(m); });
            // R3 slope: min distance of any visible hull vertex to the (banked) road plane under the ship, along the normal.
            let minN = Infinity;
            const vtx = new THREE.Vector3();
            const P0 = new THREE.Vector3(shipGroup.position.x, sf.y, shipGroup.position.z);
            shipGroup.traverseVisible((o) => {
              const m = o as THREE.Mesh;
              if (!m.isMesh || (m.material as THREE.Material)?.transparent) return;
              const pa = m.geometry?.attributes?.position as THREE.BufferAttribute | undefined;
              if (!pa) return;
              const step = Math.max(1, Math.floor(pa.count / 4000));
              for (let i = 0; i < pa.count; i += step) { vtx.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld); minN = Math.min(minN, vtx.sub(P0).dot(sf.normal)); }
            });
            return bb.isEmpty() ? null : { minY: bb.min.y - sf.y, maxY: bb.max.y - sf.y, groupY: shipGroup.position.y - sf.y, minNormal: minN, bankDeg: (sf.bankRad * 180) / Math.PI };
          })(),
        };
      },
      rivalCoins: () => pickups.getRivalCoins(),
      roadWidth: () => ({ source: roadW.source, variable: roadW.variable, base: roadW.base, min: roadW.min, max: roadW.max }),
      course: () => {
        const meta = (trackCurve as unknown as { userData?: { course?: { features?: { hairpin?: { t0: number; t1: number; radius: number } } } } }).userData?.course;
        const hp = meta?.features?.hairpin;
        const line = rivalField.racingLine;
        const kAt = (t: number) => line.kCenter[Math.floor((((t % 1) + 1) % 1) * line.n) % line.n] ?? 0;
        return { trackLength, hairpin: hp ? { ...hp, dir: Math.sign(kAt((hp.t0 + hp.t1) / 2)) } : null, corners: line.corners };
      },
      warpToT: (t: number, lat = 0, relHeadingDeg = 0) => {
        tParam = ((t % 1) + 1) % 1;
        lateral = lat;
        // R3: free kart lands at (t, lat) facing the tangent (+ optional offset), velocity along the nose.
        if (!legacyLateral) {
          fdPlaceAt(tParam, lat, (relHeadingDeg * Math.PI) / 180);
          fd.camYaw = fd.heading;
          fdSurfaceAt(tParam, lat, fdSurf);
          shipGroup.position.set(fd.px, fdSurf.y + 0.55, fd.pz);
          // QA warp: snap the chase cam too (no 100 m camera fly-in)
          camPosSmooth.copy(shipGroup.position).add(tmp.set(-Math.sin(fd.heading) * CAM_BACK, CAM_HEIGHT, -Math.cos(fd.heading) * CAM_BACK));
          camLookSmooth.copy(shipGroup.position).add(tmp.set(Math.sin(fd.heading) * CAM_LOOK, CAM_LOOK_Y, Math.cos(fd.heading) * CAM_LOOK));
        }
      },
      /** R3 QA: road frame at t (centre pos, tangent, right) — for test bots. */
      frameAt: (t: number) => { const f = fdFrame(t); return { pos: [f.pos.x, f.pos.y, f.pos.z], tangent: [f.tangent.x, f.tangent.z], right: [f.right.x, f.right.z], hw: roadW.at(((t % 1) + 1) % 1) }; },
      /** R3 QA: hinted projection of a world XZ point (camera / wall checks). */
      edgeAt: (x: number, z: number, hintT: number) => { const e = trackEdgeInfo(new THREE.Vector3(x, 0, z), { hintT, maxDt: 0.04 }); return { t: e.t, lateral: e.lateral, hw: roadW.at(e.t) }; },
      /** R3 QA: set the speed (nose) and velocity together (e.g. 20 m/s into a wall test). */
      setSpeed: (v: number) => {
        speed = v;
        fd.vx = Math.sin(fd.heading) * v;
        fd.vz = Math.cos(fd.heading) * v;
      },
      clearMtLog: () => {
        mtAll.length = 0;
      },
      /** Preview QA only (?spikeDebug). Coin gate, spend, and the auto-drift timers. */
      gate: () => ({ mode: spikeMode, ...coinGate(), spent: coinsSpent, speed, boosting, cooldown: boostCooldown }),
      /** Preview QA: add collected coins without driving into a line. */
      grantCoins: (n: number) => { coinsDropped -= n; },
      autoDrift: () => ({ on: autoDrift.on, held: autoDrift.held, t: autoDrift.t, side: autoDrift.side, offT: autoDrift.offT, driftActive: fd.driftActive, hopT: fd.hopT, post: fd.postHopT, zone: fd.zone, air: fd.airborne, speed, locked: spikeTrack.inputLocked || !!race?.locked(), axis: steerAxis }),
      setAutoDrift: (on: boolean) => {
        autoDrift.on = on;
        try { localStorage.setItem("drr-auto-drift", on ? "1" : "0"); } catch { /* ignore */ }
      },
      setFingerDown: (down: boolean) => { fingerDown = down; },
      setDriftPad: (on: boolean) => { driftPad = on; },
      setPhoneDrift: (on: boolean) => { phoneDrift = on; },
      setSmartSteer: (on: boolean) => { smartSteer = on; },
      smartOn: () => smartSteer,
      itemSlot: () => spikeItems.getItemSlot(),
      useItem: () => spikeItems.useItem(),
      /** Isolation for feel tests: disable dash-panel boosts / rival↔player contact. */
      setIsolation: (o: { dash?: boolean; contact?: boolean }) => {
        if (typeof o.dash === "boolean") debugNoDash = !o.dash;
        if (typeof o.contact === "boolean") debugNoContact = !o.contact;
      },
      /** A/B only: true = legacy ±LATERAL_MAX·1.12 clamp (wall at LATERAL_MAX). */
      setLegacyLateral: (on: boolean) => {
        // R3: true = the r2 spline rail (A/B); false = the free-heading kart (default).
        const was = legacyLateral;
        legacyLateral = on;
        latWall = on ? LATERAL_MAX : LATERAL_WALL;
        latLimit = on ? LATERAL_MAX * 1.12 : LATERAL_LIMIT;
        if (was && !on) { fdPlaceAt(tParam, lateral, 0); fd.camYaw = fd.heading; }
      },
      gridReport: () => {
        const L = trackLength;
        const nose = 1.08;
        const signed = (t: number) => {
          let d = ((t % 1) + 1) % 1;
          if (d > 0.5) d -= 1;
          return d * L;
        };
        const rivals = rivalField.getRivalStates().map((r) => {
          const centre = signed(r.progress);
          return { id: r.id, centreM: +centre.toFixed(2), noseM: +(centre + nose).toFixed(2), lat: +r.lateral.toFixed(2) };
        });
        const centre = signed(tParam);
        return {
          state: spikeTrack.lap.raceState,
          progress: +spikeTrack.lap.progress.toFixed(4),
          player: { centreM: +centre.toFixed(2), noseM: +(centre + nose).toFixed(2), lat: +lateral.toFixed(2), t: tParam },
          rivals,
        };
      },
      countdownStats: () => {
        const a = countdownFrameMs.slice().sort((x, y) => x - y);
        const over = (ms: number) => a.filter((d) => d >= ms).length;
        const p = (q: number) => (a.length ? a[Math.min(a.length - 1, Math.floor(q * (a.length - 1)))]! : 0);
        return { n: a.length, max: +(a[a.length - 1] ?? 0).toFixed(1), p95: +p(0.95).toFixed(1), over33: over(33), over50: over(50), over100: over(100) };
      },
      overtakes: () => rivalField.overtakes(),
      startMoves: () => startZoneMoves(),
      driveState: () => ({
        speed,
        lateral,
        driftCharge,
        boosting,
        boostTimer,
        boostMult: boostMultActive,
        boostDuration: boostDurationActive,
        boostCooldown,
        tParam,
        raceState: spikeTrack.lap.raceState,
        countdownLeft: spikeTrack.lap.countdownLeft,
        respawning: spikeTrack.respawning,
        lap: spikeTrack.lap.lap,
        lapsCompleted: spikeTrack.lap.lapsCompleted,
        totalLaps: spikeTrack.lap.totalLaps,
        inputLocked: spikeTrack.inputLocked,
        raceLocked: race?.locked() ?? false,
        offroad: offroadDistance(shipGroup.position, roadW.variable ? roadW.at : undefined),
        halfWidth: roadW.at(((tParam % 1) + 1) % 1),
        latWall,
        latLimit,
        // R3 free-drive state
        freeDrive: !legacyLateral,
        pos: [fd.px, fd.pz],
        heading: fd.heading,
        vel: [fd.vx, fd.vz],
        velMag: Math.hypot(fd.vx, fd.vz),
        slipDeg: (fd.slip * 180) / Math.PI,
        yawRate: fd.yawRate,
        steerSm: fd.steerSm,
        driftActive: fd.driftActive,
        driftDir: fd.driftDir,
        steerLockT: fd.steerLockT,
        spinPhase: fd.spinPhase,
        knockT: fd.knockT,
        offroadBand: FREE_DRIVE_KNOBS.OFFROAD_BAND_M,
        wallLat: fd.wallLat,
        surface: fd.offDist > 0 ? "offroad" : "asphalt",
        wrongWay: { t: fd.wrongT, banner: wrongWayBanner },
        slope: { py: fd.py, vy: fd.vy, airborne: fd.airborne, airT: fd.airT, lastAir: fd.lastAir, airCount: fd.airCount, airOutsideKicker: fd.airOutsideKicker, surfaceGap: fd.surfaceGap, hopT: fd.hopT, hopY: fd.hopY, hops: fd.hops, pitchVisDeg: (fd.pitchVis * 180) / Math.PI, bankDeg: (fdSurf.bankRad * 180) / Math.PI, fov: camera.fov, camGroundGap: fd.camGroundGap ?? null, camGroundClamps: fd.camGroundClamps ?? 0, inKicker: fdInKicker(((tParam % 1) + 1) % 1), kickers: fdKickers,
          rivalYErrMax: (() => { let m = 0; const ss = newSurfaceSample(); for (const r of rivalField.getRivalStates()) { const u = ((r.progress % 1) + 1) % 1; fdSurfaceAt(u, r.lateral, ss); m = Math.max(m, Math.abs(r.position.y - 0.55 - ss.y)); } return m; })() },
        rs: { contacts: fd.rsContacts, touchFrames: fd.rsTouchFrames, freshHits: fd.rsFreshHits, bumpSfx: fd.rsBumpSfx },
        g: { zone: fd.zone, capMul: fd.capMul, driftHard: fd.driftHard, driftSlipMagDeg: (fd.driftSlipMag * 180) / Math.PI, chargeMul: fd.chargeMul, steerDampT: fd.steerDampT, wallClass: fd.wallClass, deepDriftCancels: fd.deepDriftCancels, boostCancels: fd.boostCancels, lastBoostCancel: fd.lastBoostCancel, boostBadge: boostBadge.textContent },
        wallHits: fd.wallHits,
        lastWall: fd.lastWall,
        windowEdgeHits: fd.windowEdgeHits,
        camClamps: fd.camClamps ?? 0,
        playerHalfW: PLAYER_HALF_W,
      }),
      floatReport: () => {
        const ground = scene.getObjectByName("spikeOffroadGround") as THREE.Mesh | undefined;
        const ray = new THREE.Raycaster();
        const down = new THREE.Vector3(0, -1, 0);
        const from = new THREE.Vector3();
        const out: { name: string; gap: number | null; minY: number; ground: number | null; h: number }[] = [];
        const pack = scene.getObjectByName("packDecor");
        const roots = pack ? pack.children : [];
        for (const root of roots) {
          root.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(root);
          if (box.isEmpty() || !Number.isFinite(box.min.y)) continue;
          const x = (box.min.x + box.max.x) / 2;
          const z = (box.min.z + box.max.z) / 2;
          from.set(x, Math.max(box.max.y, box.min.y) + 400, z);
          ray.set(from, down);
          const hits = ground ? ray.intersectObject(ground, false) : [];
          const gh = hits.length ? hits[0]!.point.y : null;
          const label = root.name || (root.children[0] as THREE.Object3D | undefined)?.name || root.type;
          out.push({
            name: label.slice(0, 42),
            gap: gh == null ? null : Math.round((box.min.y - gh) * 10) / 10,
            minY: Math.round(box.min.y * 10) / 10,
            ground: gh == null ? null : Math.round(gh * 10) / 10,
            h: Math.round((box.max.y - box.min.y) * 10) / 10,
          });
        }
        out.sort((a, b) => Math.abs(b.gap ?? 99) - Math.abs(a.gap ?? 99));
        return { n: out.length, worst: out.slice(0, 24) };
      },
      /** Loaded city/prop pieces: gap of the feet to the surface under them, and any footprint on the asphalt. */
      pickAt: (nx: number, ny: number) => {
        const ray = new THREE.Raycaster();
        ray.setFromCamera(new THREE.Vector2(nx, ny), camera);
        return ray.intersectObjects(scene.children, true).slice(0, 4).map((h) => {
          const chain: string[] = [];
          for (let o: THREE.Object3D | null = h.object; o; o = o.parent) chain.push(o.name || o.type);
          return `${h.distance.toFixed(0)}m ${chain.join(" < ")}`;
        });
      },
      cityStats: () => scene.getObjectByName("worldCity")?.userData.stats,
      cityAudit: () => {
        const pack = scene.getObjectByName("packDecor");
        const pieces = pack ? pack.children.filter((c) => c.userData.boardPiece) : [];
        const grounds: THREE.Object3D[] = [];
        const kt = scene.getObjectByName("kenneyTrack");
        const og = scene.getObjectByName("spikeOffroadGround");
        if (kt) grounds.push(kt);
        if (og) grounds.push(og);
        const ray = new THREE.Raycaster();
        const down = new THREE.Vector3(0, -1, 0);
        const from = new THREE.Vector3();
        const floaters: { name: string; gap: number }[] = [];
        const buried: { name: string; gap: number }[] = [];
        const onRoad: { name: string; lat: number; hw: number }[] = [];
        const noground: string[] = [];
        for (const root of pieces) {
          if (root.name.endsWith("_lod1")) continue;
          root.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(root);
          if (box.isEmpty() || !Number.isFinite(box.min.y)) continue;
          const cx = (box.min.x + box.max.x) / 2;
          const cz = (box.min.z + box.max.z) / 2;
          const corners: [number, number][] = [
            [box.min.x, box.min.z],
            [box.max.x, box.min.z],
            [box.min.x, box.max.z],
            [box.max.x, box.max.z],
            [cx, cz],
          ];
          let minAbs = 1e9;
          let hwAt = 12;
          for (const [x, z] of corners) {
            const e = trackEdgeInfo(new THREE.Vector3(x, 0, z));
            const a = Math.abs(e.lateral);
            if (a < minAbs) {
              minAbs = a;
              hwAt = roadW.at(e.t);
            }
          }
          if (minAbs < hwAt - 0.25) onRoad.push({ name: root.name, lat: Math.round(minAbs * 10) / 10, hw: Math.round(hwAt * 10) / 10 });
          from.set(cx, box.min.y + 50, cz);
          ray.set(from, down);
          ray.far = 90;
          const hits = grounds.length ? ray.intersectObjects(grounds, true) : [];
          let support: number | null = null;
          for (const h of hits) {
            if (h.point.y <= box.min.y + 0.35 && (support == null || h.point.y > support)) support = h.point.y;
          }
          if (support == null) {
            noground.push(root.name);
            continue;
          }
          const gap = Math.round((box.min.y - support) * 100) / 100;
          if (gap > 0.45) floaters.push({ name: root.name, gap });
          else if (gap < -0.45) buried.push({ name: root.name, gap });
        }
        const byGap = (a: { gap: number }, b: { gap: number }) => Math.abs(b.gap) - Math.abs(a.gap);
        floaters.sort(byGap);
        buried.sort(byGap);
        return {
          loaded: pieces.length,
          floating: floaters.length,
          buried: buried.length,
          onRoad: onRoad.length,
          noGround: noground.length,
          floaters: floaters.slice(0, 8),
          buriedList: buried.slice(0, 8),
          onRoadList: onRoad.slice(0, 8),
        };
      },
      lookAt: (px: number, py: number, pz: number, tx: number, ty: number, tz: number) => {
        debugHoldCam = true;
        camera.position.set(px, py, pz);
        camera.lookAt(tx, ty, tz);
        camera.updateMatrixWorld();
        drawFrame();
      },
    });
  }
  simplifyMaterials(scene);
  raf = requestAnimationFrame(tick);

  const api = {
    rivals: rivalField,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      const host = container as HTMLElement & { __spikeRace?: object };
      if (host.__spikeRace === raceToken) host.__spikeRace = undefined;
      window.clearInterval(bootTimer);
      cancelAnimationFrame(raf);
      pace.save();
      look?.dispose();
      cine.dispose();
      clearRiders();
      ghost?.dispose();
      Sfx.setPlace(0, 0);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("keyup", onKeyUp, true);
      document.removeEventListener("visibilitychange", onVis);
      container.removeEventListener("pointerdown", onPointerFocus);
      renderer.domElement.removeEventListener("pointerdown", onPointerFocus);
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      window.removeEventListener("spike-gpu-pressure", onPressure);
      gpuBanner.remove();
      container.removeEventListener("blur", onBlurClear);
      backBtn.removeEventListener("click", exitEvent);
      cycleBtn.removeEventListener("click", cycleTheme);
      Sfx.stopEngine();
      if (fxSpinUnsub) {
        try {
          fxSpinUnsub();
        } catch {
          /* ignore */
        }
        fxSpinUnsub = null;
      }
      if (fxShieldUnsub) {
        try {
          fxShieldUnsub();
        } catch {
          /* ignore */
        }
        fxShieldUnsub = null;
      }
      disposeExhaustFx(); // Exhaust FX Grok r1: rival plume materials
      hud.remove();
      boostBadge.remove();
      backBtn.remove();
      cycleBtn.remove();
      touchControls.dispose(); hapticItemUnsub();
      renderer.domElement.addEventListener("webglcontextlost", (ev) => ev.preventDefault());
      // Losing the context on purpose reloads the page on a phone, which dumps the player back on the loading screen.
      if (!isPhoneDevice()) {
        try { renderer.forceContextLoss(); } catch { /* context already gone */ }
      }
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
      if (kenneyTrack) {
        kenneyTrack.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.geometry?.dispose();
          const m = mesh.material;
          if (Array.isArray(m)) m.forEach((x) => x.dispose());
          else m?.dispose();
        });
        scene.remove(kenneyTrack);
        kenneyTrack = null;
      }
      skyGeo.dispose();
      skyMat.dispose();
      skyTexGeo.dispose();
      skyTexMat.map = null;
      skyTexMat.dispose();
      clearDecor();
      decorGroup.clear();
      rivalField.dispose();
      packMech.dispose();
      mtDbgUnsub?.(); // Drive Feel debug step
      race?.dispose(); raceHud?.dispose(); unsubCoinDrop(); mtUnsub?.(); container.querySelector("style[data-spike-free-layout]")?.remove(); // Arcade HUD final
      spikeTrack.dispose(); // Track Mesh
      itemJuiceUnsubs.forEach((u) => u()); unsubMission(); spikeItems.dispose(); // Item Juice: dispose
      pickups.dispose(); speedFx.dispose(); offroad.dispose(); // Spike Art FX: dispose
      for (const ai of aiRacerGroups) {
        ai.group.traverse((obj) => {
          const spr = obj as THREE.Sprite;
          if (spr.isSprite) {
            const m = spr.material;
            m.map = null;
            m.dispose();
          }
        });
        scene.remove(ai.group);
      }
      aiRacerGroups.length = 0;
      disposeSpikeShips(); // Rocket Ships: shared ship geometries / materials / decal textures
      {
        const freed = new Set<THREE.Material>();
        const freeMat = (m: THREE.Material | THREE.Material[] | undefined | null) => {
          if (!m) return;
          const list = Array.isArray(m) ? m : [m];
          for (const mat of list) {
            if (freed.has(mat)) continue;
            freed.add(mat);
            const withMap = mat as THREE.Material & { map?: THREE.Texture | null };
            if (withMap.map) withMap.map = null;
            mat.dispose();
          }
        };
        shipGroup.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.geometry?.dispose();
            freeMat(mesh.material as THREE.Material | THREE.Material[]);
          }
          const spr = obj as THREE.Sprite;
          if (spr.isSprite) freeMat(spr.material);
          const pts = obj as THREE.Points;
          if (pts.isPoints) {
            pts.geometry?.dispose();
            freeMat(pts.material as THREE.Material | THREE.Material[]);
          }
        });
        // Geos already disposed via traverse; clear tracking only
        ownedGeos.length = 0;
      }
      for (const tex of ownedTextures) tex.dispose();
      ownedTextures.length = 0;
      releaseBoardGpu();
      renderer.dispose();
      if (renderer.domElement.parentElement) renderer.domElement.remove();
      if (!prevPos) container.style.position = "";
    },
  };
  endRace = () => api.dispose();
  return api;
}

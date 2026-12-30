// R8fix props and cities. Only the selected track's pack loads, and it loads
// before the countdown. Full detail stays in the scene. Nothing streams during the race.

import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { PackThemeId } from "./spikePackCourses";
import { groundFieldFor } from "./spikeGround";
import { trackLift } from "./spikeReshape";
import type { GlbPayload } from "./spikeGlbWorker";
import { halfWidthAtOf } from "./spikeCourses";
import { gridTailM } from "./spikeRivals";

const BOARD_OF: Partial<Record<PackThemeId | "highway" | "olympus" | "belt", string>> = {
  valles: "dogelon",
  station: "elon",
  tranquility: "cz",
  europa: "coinbase",
  horizon: "kraken",
  hyperlane: "robinhood",
  saturn: "cryptocom",
  io: "saylor",
  starbridge: "vitalik",
  comet: "comet",
  ceres: "ceres",
  vesta: "vesta",
  highway: "highway",
  olympus: "olympus",
  belt: "belt",
};

/** Props that carry a real company's logo, product or token. They stay out. A gold paw stands in for the big ones. */
export const BORROWED = /logo-monument|x-monument|bitcoin-monument|shield-monument|feather-monument|coin-in-lava|card-billboard|floating-metal-cards|shield-crest-arch|lion-crest|coin-monument-in-ice|ice-encased-coins|forged-coin-stacks|hash-glyph|eth-octahedron|smart-contract|starship|falcon|starlink|dragon-capsule|mechazilla|raptor|orbital-roadster|gold-coin-fountain/;
export const boardLandmarksUrl = (theme: string) => `/boards/${BOARD_OF[theme as keyof typeof BOARD_OF] ?? "none"}/placements.json`;
/** These three still use the old city packs. Every other track builds its city in spikeCity.ts. */
const OLD_CITY = new Set(["highway", "olympus", "belt"]);

export const isPhoneDevice = () => {
  try {
    // Android Chrome and the in-app browser are phones even when the page is
    // in "desktop site" (fine pointer, wide layout). That path used to start a
    // module worker, hand it the GLB, and wait forever.
    const ua = navigator.userAgent || "";
    if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const short = Math.min(window.innerWidth, window.innerHeight) <= 1024;
    return coarse || (short && navigator.maxTouchPoints > 0);
  } catch {
    return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");
  }
};
const phoneDevice = isPhoneDevice;
/** One GLB at a time on a phone. A module worker takes the buffer and, on Android and iOS, never answers. */
let phoneGen = 0;
let phoneChain: Promise<void> = Promise.resolve();
const DECODE_WORKERS = 2;
/** Bump when a pack is replaced so the browser cannot keep an older chunks.json or GLB. */
const PACK_REV = "r8f";
/** These packs already store world Y with the feet at the origin. Do not snap them again. */
const AUTHORED_FEET = new Set(["elon", "saylor", "coinbase", "cz", "dogelon", "cryptocom", "robinhood", "kraken", "vitalik", "ceres", "comet", "vesta"]);

/** Nothing may sit in the road or the 2 m shoulder, from 30 m behind the grid to 150 m past the line. */
const START_SHOULDER_M = 2;
const START_AHEAD_M = 150;
const START_BEHIND_M = gridTailM(9) + 30;

export type StartZoneMove = {
  track: string;
  name: string;
  from: [number, number, number];
  to: [number, number, number];
  s: number;
  lat: number;
  hw: number;
  action: "moved" | "removed";
};
const startMoves: StartZoneMove[] = [];
export function startZoneMoves(): StartZoneMove[] {
  return startMoves.slice();
}

type RoadSample = { t: number; s: number; x: number; y: number; z: number; rx: number; rz: number; hw: number };
const roadCache = new WeakMap<THREE.Curve<THREE.Vector3>, RoadSample[]>();

function roadSamples(curve: THREE.Curve<THREE.Vector3>): RoadSample[] {
  const hit = roadCache.get(curve);
  if (hit) return hit;
  const L = Math.max(1, curve.getLength());
  const hwAt = halfWidthAtOf(curve, 12);
  const n = Math.max(80, Math.ceil(L / 4));
  const samples: RoadSample[] = new Array(n);
  const p = new THREE.Vector3();
  const tan = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const t = i / n;
    curve.getPointAt(t, p);
    curve.getTangentAt(t, tan);
    const th = Math.hypot(tan.x, tan.z) || 1;
    samples[i] = {
      t,
      s: t * L,
      x: p.x,
      y: p.y,
      z: p.z,
      rx: -tan.z / th,
      rz: tan.x / th,
      hw: hwAt(t),
    };
  }
  roadCache.set(curve, samples);
  return samples;
}

type RoadHit = { s: number; lat: number; hw: number; rx: number; rz: number; x: number; y: number; z: number };

function projectXZ(curve: THREE.Curve<THREE.Vector3>, x: number, z: number): RoadHit {
  const samples = roadSamples(curve);
  const L = Math.max(1, curve.getLength());
  let best = samples[0]!;
  let bestD = Infinity;
  for (const sample of samples) {
    const d = (sample.x - x) * (sample.x - x) + (sample.z - z) * (sample.z - z);
    if (d < bestD) {
      bestD = d;
      best = sample;
    }
  }
  const dx = x - best.x;
  const dz = z - best.z;
  const lat = dx * best.rx + dz * best.rz;
  const along = dx * best.rz - dz * best.rx;
  let metres = best.s + along;
  if (metres > L * 0.5) metres -= L;
  else if (metres < -L * 0.5) metres += L;
  return { s: metres, lat, hw: best.hw, rx: best.rx, rz: best.rz, x: best.x, y: best.y, z: best.z };
}

const inStartWindow = (s: number) => s >= -START_BEHIND_M && s <= START_AHEAD_M;

const rememberMove = (
  track: string,
  name: string,
  from: THREE.Vector3,
  to: THREE.Vector3,
  hit: RoadHit,
  action: StartZoneMove["action"],
) => {
  startMoves.push({
    track,
    name,
    from: [+from.x.toFixed(2), +from.y.toFixed(2), +from.z.toFixed(2)],
    to: [+to.x.toFixed(2), +to.y.toFixed(2), +to.z.toFixed(2)],
    s: +hit.s.toFixed(1),
    lat: +hit.lat.toFixed(2),
    hw: +hit.hw.toFixed(2),
    action,
  });
};

/** Shift a prop whose pivot sits in the start road or the 2 m shoulder. The start arch is not shoved. */
export function settleStartPiece(root: THREE.Object3D, curve: THREE.Curve<THREE.Vector3>, track: string, name: string) {
  if (/start_landmark|startline|saturn_start_pad|station_deck/i.test(name)) return;
  const from = new THREE.Vector3();
  root.getWorldPosition(from);
  const hit = projectXZ(curve, from.x, from.z);
  if (!inStartWindow(hit.s)) return;
  const limit = hit.hw + START_SHOULDER_M;
  if (Math.abs(hit.lat) >= limit) return;
  const side = hit.lat < 0 ? -1 : 1;
  const shift = side * (limit + 0.75) - hit.lat;
  if (Math.abs(shift) > 40) {
    root.visible = false;
    rememberMove(track, name, from, from, hit, "removed");
    return;
  }
  root.position.x += hit.rx * shift;
  root.position.z += hit.rz * shift;
  root.updateMatrixWorld(true);
  const to = new THREE.Vector3();
  root.getWorldPosition(to);
  rememberMove(track, name, from, to, hit, "moved");
}

const roadPiece = (obj: THREE.Object3D) => {
  let n: THREE.Object3D | null = obj;
  while (n) {
    if (/start_landmark|startline|saturn_start_pad|station_deck|roadSurface|roadCurbs|roadCenter|kenney/i.test(n.name)) return true;
    n = n.parent;
  }
  return false;
};

/** Hide any mesh with a low vertex inside the start road or the 2 m shoulder. Samples the whole footprint, not just the pivot. */
export function hideStartRoadClutter(root: THREE.Object3D, curve: THREE.Curve<THREE.Vector3>) {
  const v = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible || roadPiece(mesh)) return;
    const attr = mesh.geometry?.getAttribute?.("position") as THREE.BufferAttribute | undefined;
    if (!attr || attr.count < 1) return;
    const step = Math.max(1, Math.floor(attr.count / 80));
    for (let i = 0; i < attr.count; i += step) {
      v.fromBufferAttribute(attr, i).applyMatrix4(mesh.matrixWorld);
      const hit = projectXZ(curve, v.x, v.z);
      if (!inStartWindow(hit.s) || Math.abs(hit.lat) >= hit.hw + START_SHOULDER_M) continue;
      if (v.y > hit.y + 2.5) continue;
      mesh.visible = false;
      return;
    }
  });
}

/** Push a roadside prop until its box is outside the road and the 2 m shoulder. Does not change height. */
export function pullOffRoad(root: THREE.Object3D, curve: THREE.Curve<THREE.Vector3>) {
  const corner = new THREE.Vector3();
  for (let pass = 0; pass < 8; pass++) {
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    if (box.isEmpty() || !Number.isFinite(box.min.x)) return;
    let maxIn = 0;
    let rx = 0;
    let rz = 0;
    let side = 1;
    const xs = [box.min.x, box.max.x];
    const ys = [box.min.y, box.max.y];
    const zs = [box.min.z, box.max.z];
    for (const x of xs) for (const y of ys) for (const z of zs) {
      corner.set(x, y, z);
      const hit = projectXZ(curve, corner.x, corner.z);
      if (Math.abs(corner.y - hit.y) > 8) continue;
      const inside = hit.hw + START_SHOULDER_M - Math.abs(hit.lat);
      if (inside > maxIn) {
        maxIn = inside;
        rx = hit.rx;
        rz = hit.rz;
        side = hit.lat < 0 ? -1 : 1;
      }
    }
    if (!(maxIn > 0.05) || maxIn > 40) return;
    root.position.x += rx * side * (maxIn + 0.4);
    root.position.z += rz * side * (maxIn + 0.4);
  }
}

/** Dev-only. Counts pieces whose box still sits in the road or off the ground. */
export function auditPlacement(roots: THREE.Object3D[], curve: THREE.Curve<THREE.Vector3>) {
  const field = groundFieldFor(curve);
  const flags: { name: string; issues: string[]; gap: number; inside: number }[] = [];
  const corner = new THREE.Vector3();
  for (const root of roots) {
    if (!root.visible) continue;
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    if (box.isEmpty()) continue;
    const pivot = new THREE.Vector3();
    root.getWorldPosition(pivot);
    let maxIn = 0;
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      corner.set(x, y, z);
      const hit = projectXZ(curve, corner.x, corner.z);
      if (Math.abs(corner.y - hit.y) > 8) continue;
      const inside = hit.hw + START_SHOULDER_M - Math.abs(hit.lat);
      if (inside > maxIn) maxIn = inside;
    }
    const ground = field.heightAt(pivot.x, pivot.z);
    const gap = box.min.y - ground;
    const city = root.userData.boardPiece === true;
    const issues: string[] = [];
    if (maxIn > (city ? 2 : 0)) issues.push("ON_ROAD");
    if (gap > (city ? 1 : 0.3)) issues.push("FLOATING");
    if (gap < (city ? -3 : -0.5)) issues.push("SUNK");
    if (issues.length) flags.push({ name: root.name || "piece", issues, gap: +gap.toFixed(2), inside: +maxIn.toFixed(2) });
  }
  return { count: flags.length, flags };
}

type Placement = {
  file: string;
  position: [number, number, number];
  rotationYDeg: number;
  scale: number;
};

type CityChunk = {
  file: string;
  lod1: string;
  position: [number, number, number];
};

type Job = {
  url: string;
  at: [number, number, number];
  yaw: number;
  scale: number;
  dist: number;
  tries?: number;
  /** Counts toward the loading screen. Fired once the mesh is in the scene. */
  track?: () => void;
  on: (root: THREE.Object3D) => void;
};

const prep = (root: THREE.Object3D) => {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = true;
  });
};

const freedGeo = new Set<THREE.BufferGeometry>();
const freedMat = new Set<THREE.Material>();
const freedTex = new Set<THREE.Texture>();
const matPool = new Map<string, THREE.Material>();
const texByHash = new Map<string, THREE.Texture>();

const dropRoot = (root: THREE.Object3D) => {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry && !freedGeo.has(mesh.geometry)) {
      freedGeo.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of list) {
      if (!mat || freedMat.has(mat)) continue;
      const pooled = [...matPool.values()].includes(mat);
      if (pooled) continue;
      freedMat.add(mat);
      const maps = [
        (mat as THREE.MeshStandardMaterial).map,
        (mat as THREE.MeshStandardMaterial).emissiveMap,
        (mat as THREE.MeshStandardMaterial).normalMap,
      ];
      for (const tex of maps) {
        if (!tex || freedTex.has(tex)) continue;
        freedTex.add(tex);
        tex.dispose();
      }
      mat.dispose();
    }
  });
  root.removeFromParent();
};

const yieldTick = () => new Promise<void>((resolve) => { window.setTimeout(resolve, 0); });
function runPhone<T>(job: () => Promise<T>): Promise<T> {
  const gen = phoneGen;
  const run = phoneChain.then(async () => {
    await yieldTick();
    if (gen !== phoneGen) throw new Error("cancelled");
    return job();
  });
  phoneChain = run.then(() => undefined, () => undefined);
  return run;
}

/** Shrink a loaded image to the same cap the city worker uses. */
export async function capTexture(tex: THREE.Texture, edge = isPhoneDevice() ? 32 : 128): Promise<THREE.Texture> {
  const img = tex.image as (CanvasImageSource & { width?: number; height?: number; src?: string }) | undefined;
  const w0 = img?.width ?? 0;
  const h0 = img?.height ?? 0;
  if (!img || w0 < 1 || h0 < 1 || (w0 <= edge && h0 <= edge)) return tex;
  const s = edge / Math.max(w0, h0);
  const w = Math.max(1, Math.round(w0 * s));
  const h = Math.max(1, Math.round(h0 * s));
  if (phoneDevice()) {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d", { alpha: true });
      if (!ctx) return tex;
      ctx.drawImage(img, 0, 0, w, h);
      tex.image = canvas;
      tex.needsUpdate = true;
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      if (typeof img.src === "string") img.src = "";
    } catch {
      /* keep the original image */
    }
    return tex;
  }
  try {
    const bmp = await Promise.race([
      createImageBitmap(img, {
        resizeWidth: w,
        resizeHeight: h,
        resizeQuality: edge > 128 ? "high" : "low",
        // WebGL cannot flip an ImageBitmap on upload, so flip it here.
        imageOrientation: tex.flipY ? "flipY" : "from-image",
      }),
      new Promise<ImageBitmap>((_, reject) => {
        window.setTimeout(() => reject(new Error("texture cap timed out")), 4000);
      }),
    ]);
    tex.image = bmp;
    tex.needsUpdate = true;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
  } catch {
    /* keep the original image rather than stall the loader */
  }
  return tex;
}

async function capScene(root: THREE.Object3D) {
  const jobs: Promise<unknown>[] = [];
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      const map = (mat as THREE.MeshStandardMaterial).map;
      if (map) jobs.push(capTexture(map));
    }
  });
  await Promise.all(jobs);
  return root;
}

type GltfAccessor = {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: string;
  normalized?: boolean;
};
type GltfJson = {
  scene?: number;
  scenes?: { nodes?: number[] }[];
  nodes?: {
    name?: string;
    mesh?: number;
    children?: number[];
    matrix?: number[];
    translation?: number[];
    rotation?: number[];
    scale?: number[];
  }[];
  meshes?: { primitives: { attributes: Record<string, number>; indices?: number; material?: number; mode?: number }[] }[];
  materials?: {
    doubleSided?: boolean;
    alphaMode?: string;
    pbrMetallicRoughness?: { baseColorFactor?: number[]; baseColorTexture?: { index: number }; metallicRoughnessTexture?: { index: number }; metallicFactor?: number; roughnessFactor?: number; };
    emissiveFactor?: number[];
    emissiveTexture?: { index: number };
    normalTexture?: { index: number };
    extensions?: { KHR_materials_emissive_strength?: { emissiveStrength?: number } };
  }[];
  textures?: { source?: number; sampler?: number }[];
  images?: { bufferView?: number; mimeType?: string; uri?: string }[];
  samplers?: { wrapS?: number; wrapT?: number }[];
  accessors?: GltfAccessor[];
  bufferViews?: { byteOffset?: number; byteLength?: number; byteStride?: number }[];
};

const COMP_BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_COMPS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

const glbChunks = (buf: ArrayBuffer) => {
  if (buf.byteLength < 20) throw new Error("City model failed to load");
  const view = new DataView(buf);
  if (view.getUint32(0, true) !== 0x46546c67) throw new Error("City model failed to load");
  const jsonLen = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen))) as GltfJson;
  let bin = new Uint8Array(0);
  const off = 20 + jsonLen;
  if (off + 8 <= buf.byteLength && view.getUint32(off + 4, true) === 0x004e4942) {
    bin = new Uint8Array(buf, off + 8, view.getUint32(off, true));
    if (bin.byteOffset % 4 !== 0) bin = bin.slice();
  }
  return { json, bin };
};

const readScalars = (bin: Uint8Array, json: GltfJson, index: number) => {
  const acc = json.accessors?.[index];
  if (!acc) throw new Error("City model failed to load");
  const comps = TYPE_COMPS[acc.type] ?? 1;
  const out = new Float32Array(acc.count * comps);
  if (acc.bufferView == null) return out;
  const bv = json.bufferViews?.[acc.bufferView];
  const compSize = COMP_BYTES[acc.componentType];
  if (!bv || !compSize) throw new Error("City model failed to load");
  const stride = bv.byteStride || compSize * comps;
  const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  if (acc.componentType === 5126 && !acc.normalized && stride === comps * 4 && (bin.byteOffset + base) % 4 === 0) {
    out.set(new Float32Array(bin.buffer, bin.byteOffset + base, acc.count * comps));
    return out;
  }
  const view = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  for (let i = 0; i < acc.count; i++) {
    const p = base + i * stride;
    for (let c = 0; c < comps; c++) {
      const o = p + c * compSize;
      let v = 0;
      if (acc.componentType === 5126) v = view.getFloat32(o, true);
      else if (acc.componentType === 5123) v = view.getUint16(o, true);
      else if (acc.componentType === 5121) v = view.getUint8(o);
      else if (acc.componentType === 5125) v = view.getUint32(o, true);
      else if (acc.componentType === 5122) v = view.getInt16(o, true);
      else v = view.getInt8(o);
      if (acc.normalized) {
        if (acc.componentType === 5121) v /= 255;
        else if (acc.componentType === 5123) v /= 65535;
        else if (acc.componentType === 5120) v = Math.max(v / 127, -1);
        else if (acc.componentType === 5122) v = Math.max(v / 32767, -1);
      }
      out[i * comps + c] = v;
    }
  }
  return out;
};

const readIndex = (bin: Uint8Array, json: GltfJson, index: number) => {
  const acc = json.accessors?.[index];
  if (!acc) throw new Error("City model failed to load");
  const out = new Uint32Array(acc.count);
  if (acc.bufferView == null) return out;
  const bv = json.bufferViews?.[acc.bufferView];
  const compSize = COMP_BYTES[acc.componentType];
  if (!bv || !compSize) throw new Error("City model failed to load");
  const stride = bv.byteStride || compSize;
  const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  if (acc.componentType === 5125 && stride === 4 && (bin.byteOffset + base) % 4 === 0) {
    out.set(new Uint32Array(bin.buffer, bin.byteOffset + base, acc.count));
    return out;
  }
  if (acc.componentType === 5123 && stride === 2 && (bin.byteOffset + base) % 2 === 0) {
    const src = new Uint16Array(bin.buffer, bin.byteOffset + base, acc.count);
    for (let i = 0; i < acc.count; i++) out[i] = src[i]!;
    return out;
  }
  const view = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  for (let i = 0; i < acc.count; i++) {
    const o = base + i * stride;
    if (acc.componentType === 5125) out[i] = view.getUint32(o, true);
    else if (acc.componentType === 5121) out[i] = view.getUint8(o);
    else out[i] = view.getUint16(o, true);
  }
  return out;
};

const localMatrix = (node: NonNullable<GltfJson["nodes"]>[number]) => {
  const m = new THREE.Matrix4();
  if (node.matrix && node.matrix.length === 16) return m.fromArray(node.matrix);
  const t = node.translation ?? [0, 0, 0];
  const r = node.rotation ?? [0, 0, 0, 1];
  const s = node.scale ?? [1, 1, 1];
  return m.compose(new THREE.Vector3(t[0]!, t[1]!, t[2]!), new THREE.Quaternion(r[0]!, r[1]!, r[2]!, r[3]!), new THREE.Vector3(s[0]!, s[1]!, s[2]!));
};

const wrapOf = (v: number | undefined) => (v === 33071 ? THREE.RepeatWrapping : v === 33648 ? THREE.MirroredRepeatWrapping : THREE.ClampToEdgeWrapping);

const fnvBytes = (bytes: Uint8Array) => {
  let h = 2166136261;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i]!, 16777619);
  return `${h >>> 0}:${bytes.length}`;
};

const rasterImage = (bytes: Uint8Array, mime: string, edge: number) => new Promise<CanvasImageSource>((resolve, reject) => {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  const url = URL.createObjectURL(new Blob([copy], { type: mime || "image/png" }));
  const img = new Image();
  img.decoding = "async";
  const timer = window.setTimeout(() => {
    URL.revokeObjectURL(url);
    reject(new Error("Texture failed to load"));
  }, 12000);
  img.onload = () => {
    window.clearTimeout(timer);
    URL.revokeObjectURL(url);
    const w0 = img.naturalWidth || img.width;
    const h0 = img.naturalHeight || img.height;
    if (w0 < 1 || h0 < 1) {
      reject(new Error("Texture failed to load"));
      return;
    }
    if (w0 <= edge && h0 <= edge) {
      resolve(img);
      return;
    }
    const s = edge / Math.max(w0, h0);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w0 * s));
    canvas.height = Math.max(1, Math.round(h0 * s));
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) {
      resolve(img);
      return;
    }
    if (edge >= 128) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    resolve(canvas);
  };
  img.onerror = () => {
    window.clearTimeout(timer);
    URL.revokeObjectURL(url);
    reject(new Error("Texture failed to load"));
  };
  img.src = url;
});

/** City stays tiny so a phone can finish the pack. Ships and riders are on camera. */
const phoneTexEdge = (url?: string) => {
  const u = url ?? "";
  if (u.includes("/glb/ship-dogelon") || u.includes("/glb/rider-")) return 1024;
  if (u.includes("/glb/")) return 512;
  // A whole city shares about a dozen 128 px textures, so full size costs a phone roughly 1 MB.
  if (u.includes("/tracks/")) return 256;
  if (u.includes("/props/")) return isPhoneDevice() ? 256 : 512;
  return 128;
};

/**
 * Phone parse. Three's loader fetches every embedded texture through a blob URL.
 * On Android Chrome and iOS that fetch never finishes, so the loading screen
 * never leaves. This reads the GLB itself and always settles. Every mesh,
 * texture, and named empty still has to load. A bad file rejects.
 */
export async function parseGlbPhone(buf: ArrayBuffer, baseUrl?: string): Promise<THREE.Group> {
  const { json, bin } = glbChunks(buf);
  const group = new THREE.Group();
  const canDecode = typeof document !== "undefined" && typeof Image !== "undefined";
  const texByImage = new Map<number, THREE.Texture | null>();
  const matCache = new Map<number, THREE.Material>();
  const texEdge = phoneTexEdge(baseUrl);
  const hero = /\/(glb|props)\//.test(baseUrl ?? "");
  const mips = texEdge > 32;

  const imageBytes = async (index: number) => {
    const img = json.images?.[index];
    if (!img) return null;
    if (img.bufferView != null) {
      const bv = json.bufferViews?.[img.bufferView];
      if (!bv) throw new Error("Texture failed to load");
      const start = bv.byteOffset ?? 0;
      return { bytes: bin.slice(start, start + (bv.byteLength ?? 0)), mime: img.mimeType || "image/png" };
    }
    if (!img.uri) return null;
    if (img.uri.startsWith("data:")) {
      const comma = img.uri.indexOf(",");
      const meta = img.uri.slice(5, comma);
      const mime = meta.split(";")[0] || img.mimeType || "image/png";
      const payload = img.uri.slice(comma + 1);
      if (meta.includes("base64")) {
        const raw = atob(payload);
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        return { bytes, mime };
      }
      return { bytes: new TextEncoder().encode(decodeURIComponent(payload)), mime };
    }
    if (!canDecode) return null;
    if (!baseUrl || typeof window === "undefined") throw new Error("Texture failed to load");
    const abs = new URL(img.uri, new URL(baseUrl, window.location.href)).href;
    const r = await fetch(abs);
    if (!r.ok) throw new Error("Texture failed to load");
    const mime = (img.mimeType || r.headers.get("content-type") || "image/png").split(";")[0] || "image/png";
    return { bytes: new Uint8Array(await r.arrayBuffer()), mime };
  };

  const textureFor = async (texIndex: number | undefined, colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace) => {
    if (texIndex == null || texIndex < 0) return null;
    const def = json.textures?.[texIndex];
    const source = def?.source;
    if (source == null) return null;
    const cacheKey = source + (colorSpace === THREE.SRGBColorSpace ? 0 : 100000);
    if (texByImage.has(cacheKey)) return texByImage.get(cacheKey) ?? null;
    const packed = await imageBytes(source);
    if (!packed || !canDecode) {
      texByImage.set(cacheKey, null);
      return null;
    }
    const sampler = def?.sampler == null ? undefined : json.samplers?.[def.sampler];
    const wrapS = wrapOf(sampler?.wrapS);
    const wrapT = wrapOf(sampler?.wrapT);
    const hash = `${fnvBytes(packed.bytes)}:${wrapS}:${wrapT}:${texEdge}:${colorSpace}`;
    const hit = texByHash.get(hash);
    if (hit) {
      texByImage.set(cacheKey, hit);
      return hit;
    }
    const image = await rasterImage(packed.bytes, packed.mime, texEdge);
    const tex = new THREE.Texture(image);
    tex.flipY = false;
    tex.colorSpace = colorSpace;
    tex.wrapS = wrapS;
    tex.wrapT = wrapT;
    if (mips) {
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = 4;
    } else {
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
    }
    tex.needsUpdate = true;
    texByHash.set(hash, tex);
    texByImage.set(cacheKey, tex);
    return tex;
  };

  const materialFor = async (matIndex: number | undefined) => {
    const key = matIndex ?? -1;
    const cached = matCache.get(key);
    if (cached) return cached;
    const src = key >= 0 ? json.materials?.[key] : undefined;
    const pbr = src?.pbrMetallicRoughness;
    const factor = pbr?.baseColorFactor ?? [1, 1, 1, 1];
    const map = await textureFor(pbr?.baseColorTexture?.index);
    const emMap = await textureFor(src?.emissiveTexture?.index);
    const opacity = factor[3] ?? 1;
    const transparent = src?.alphaMode === "BLEND" || opacity < 0.999;
    const side = src?.doubleSided ? THREE.DoubleSide : THREE.FrontSide;
    let mat: THREE.Material;
    if (hero) {
      const normalMap = await textureFor(src?.normalTexture?.index, THREE.NoColorSpace);
      const gloss = await textureFor(pbr?.metallicRoughnessTexture?.index, THREE.NoColorSpace);
      const paint = new THREE.MeshStandardMaterial({
        map,
        normalMap,
        // No tangents in these files, so the green channel flips, as in three's own loader.
        normalScale: new THREE.Vector2(1, -1),
        roughnessMap: gloss,
        metalnessMap: gloss,
        roughness: pbr?.roughnessFactor ?? 1,
        metalness: pbr?.metallicFactor ?? 1,
        emissiveMap: emMap,
        transparent,
        opacity,
        depthWrite: !transparent,
        side,
      });
      paint.color.setRGB(factor[0] ?? 1, factor[1] ?? 1, factor[2] ?? 1, THREE.LinearSRGBColorSpace);
      paint.userData.keep = true;
      mat = paint;
    } else {
      const lambert = new THREE.MeshLambertMaterial({
        map,
        emissiveMap: emMap,
        transparent,
        opacity,
        depthWrite: !transparent,
        side,
      });
      lambert.color.setRGB(factor[0] ?? 1, factor[1] ?? 1, factor[2] ?? 1, THREE.LinearSRGBColorSpace);
      mat = lambert;
    }
    const lit = mat as THREE.MeshLambertMaterial;
    const em = src?.emissiveFactor;
    if (em) lit.emissive.setRGB(em[0] ?? 0, em[1] ?? 0, em[2] ?? 0, THREE.LinearSRGBColorSpace);
    else if (emMap) lit.emissive.setRGB(1, 1, 1);
    const strength = src?.extensions?.KHR_materials_emissive_strength?.emissiveStrength;
    if (strength != null && strength !== 1) lit.emissive.multiplyScalar(strength);
    matCache.set(key, mat);
    return mat;
  };

  const addMesh = async (name: string | undefined, meshIndex: number, world: THREE.Matrix4) => {
    const def = json.meshes?.[meshIndex];
    if (!def) return;
    for (const prim of def.primitives) {
      if ((prim.mode ?? 4) !== 4) throw new Error("City model failed to load");
      if (prim.attributes.POSITION == null) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(readScalars(bin, json, prim.attributes.POSITION), 3));
      if (prim.attributes.NORMAL != null) geo.setAttribute("normal", new THREE.BufferAttribute(readScalars(bin, json, prim.attributes.NORMAL), 3));
      else geo.computeVertexNormals();
      if (prim.attributes.TEXCOORD_0 != null) geo.setAttribute("uv", new THREE.BufferAttribute(readScalars(bin, json, prim.attributes.TEXCOORD_0), 2));
      if (prim.indices != null) geo.setIndex(new THREE.BufferAttribute(readIndex(bin, json, prim.indices), 1));
      const mesh = new THREE.Mesh(geo, await materialFor(prim.material));
      if (name) mesh.name = name;
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(world);
      mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
      mesh.matrixAutoUpdate = true;
      group.add(mesh);
    }
  };

  const walk = async (index: number, parent: THREE.Matrix4) => {
    const node = json.nodes?.[index];
    if (!node) return;
    const world = new THREE.Matrix4().multiplyMatrices(parent, localMatrix(node));
    if (node.mesh != null) await addMesh(node.name, node.mesh, world);
    else if (node.name) {
      const obj = new THREE.Object3D();
      obj.name = node.name;
      obj.matrixAutoUpdate = false;
      obj.matrix.copy(world);
      obj.matrix.decompose(obj.position, obj.quaternion, obj.scale);
      obj.matrixAutoUpdate = true;
      group.add(obj);
    }
    for (const child of node.children ?? []) await walk(child, world);
  };

  const nodes = json.nodes ?? [];
  const childSet = new Set<number>();
  for (const node of nodes) for (const child of node.children ?? []) childSet.add(child);
  const roots = json.scenes?.[json.scene ?? 0]?.nodes ?? nodes.map((_, i) => i).filter((i) => !childSet.has(i));
  const ident = new THREE.Matrix4();
  for (const root of roots) await walk(root, ident);
  return group;
}

/** Main-thread parse for desktop when the worker is dead. Phones never use this. */
function parseGlbMain(buf: ArrayBuffer, base = ""): Promise<THREE.Group> {
  const g = globalThis as { createImageBitmap?: typeof createImageBitmap };
  const prev = g.createImageBitmap;
  g.createImageBitmap = undefined;
  return new Promise((resolve, reject) => {
    const restore = () => {
      g.createImageBitmap = prev;
    };
    try {
      new GLTFLoader().parse(
        buf,
        base,
        (gltf) => {
          restore();
          resolve(gltf.scene);
        },
        (err) => {
          restore();
          reject(err instanceof Error ? err : new Error(String(err)));
        },
      );
    } catch (err) {
      restore();
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

async function parseAndCap(buf: ArrayBuffer, base = ""): Promise<THREE.Group> {
  let last: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      const root = await parseGlbMain(buf.slice(0), base);
      await capScene(root);
      return root;
    } catch (err) {
      last = err;
    }
  }
  throw last instanceof Error ? last : new Error("decode failed");
}

const payloadGroup = (payload: GlbPayload) => {
  const group = new THREE.Group();
  const textures = (payload.bitmaps ?? []).map((bmp, i) => {
    const hash = payload.hashes?.[i];
    const hit = hash ? texByHash.get(hash) : undefined;
    if (hit) {
      bmp.close?.();
      return hit;
    }
    const tex = new THREE.Texture(bmp);
    tex.colorSpace = payload.linear?.[i] ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    const sharp = Math.max(bmp.width || 0, bmp.height || 0) >= 192;
    tex.generateMipmaps = sharp;
    tex.minFilter = sharp ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = sharp ? 4 : 1;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    if (hash) texByHash.set(hash, tex);
    return tex;
  });
  for (const spec of payload.meshes ?? []) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(spec.pos, 3));
    if (spec.norm) geo.setAttribute("normal", new THREE.BufferAttribute(spec.norm, 3));
    if (spec.uv) geo.setAttribute("uv", new THREE.BufferAttribute(spec.uv, 2));
    if (spec.idx) geo.setIndex(new THREE.BufferAttribute(spec.idx, 1));
    for (const gr of spec.groups ?? []) geo.addGroup(gr.start, gr.count, gr.materialIndex);
    const mats = (spec.mats ?? []).map((m) => {
      const map = m.map >= 0 ? textures[m.map] ?? null : null;
      const sharp = Math.max((map?.image as { width?: number } | undefined)?.width ?? 0, (map?.image as { height?: number } | undefined)?.height ?? 0) >= 192;
      const key = `${sharp ? "p" : "l"}|${m.rough.toFixed(1)}|${m.metal.toFixed(1)}|${m.color}|${m.transparent}|${m.opacity}|${m.depthWrite}|${m.side}|${map?.uuid ?? ""}|${m.emissive}|${m.emissiveIntensity.toFixed(1)}|${m.emMap >= 0 ? textures[m.emMap]?.uuid : ""}|${payload.pbr ? 1 : 0}`;
      let mat = matPool.get(key);
      if (!mat) {
        const lamp = { emissive: m.emissive, emissiveIntensity: m.emissiveIntensity, emissiveMap: m.emMap >= 0 ? textures[m.emMap] ?? null : null };
        const gloss = m.mrMap >= 0 ? textures[m.mrMap] ?? null : null;
        if (payload.pbr) {
          mat = new THREE.MeshStandardMaterial({
            ...lamp,
            color: m.color,
            map,
            normalMap: m.nMap >= 0 ? textures[m.nMap] ?? null : null,
            normalScale: new THREE.Vector2(...m.nScale),
            roughnessMap: gloss,
            metalnessMap: gloss,
            roughness: m.rough,
            metalness: m.metal,
            transparent: m.transparent,
            opacity: m.opacity,
            depthWrite: m.depthWrite,
            side: m.side as THREE.Side,
          });
          mat.userData.keep = true;
          if (m.transparent && m.opacity < 0.6) {
            // Smoke, spray and energy fields were stacked hard-edged balls. Fade each one out toward its rim.
            mat.depthWrite = false;
            mat.onBeforeCompile = (sh) => {
              sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", "#include <opaque_fragment>\n  float facing = abs(dot(normalize(normal), normalize(vViewPosition)));\n  gl_FragColor.a *= facing * facing * facing * 0.7;");
            };
          }
        } else mat = sharp
          ? new THREE.MeshPhongMaterial({
              ...lamp,
              color: m.color,
              map,
              transparent: m.transparent,
              opacity: m.opacity,
              depthWrite: m.depthWrite,
              side: m.side as THREE.Side,
              shininess: 30,
              specular: new THREE.Color(0x3a3a3a),
            })
          : new THREE.MeshLambertMaterial({
              ...lamp,
              color: m.color,
              map,
              transparent: m.transparent,
              opacity: m.opacity,
              depthWrite: m.depthWrite,
              side: m.side as THREE.Side,
            });
        mat.userData.rough = m.rough;
        mat.userData.metal = m.metal;
        if (map) {
          map.wrapS = m.wrapS as THREE.Wrapping;
          map.wrapT = m.wrapT as THREE.Wrapping;
        }
        matPool.set(key, mat);
      }
      return mat;
    });
    const mesh = new THREE.Mesh(geo, mats.length <= 1 ? mats[0] ?? new THREE.MeshLambertMaterial() : mats);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.fromArray(spec.matrix);
    if (spec.name) mesh.name = spec.name;
    mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.matrixAutoUpdate = true;
    group.add(mesh);
  }
  for (const empty of payload.empties ?? []) {
    const obj = new THREE.Object3D();
    obj.name = empty.name;
    obj.matrixAutoUpdate = false;
    obj.matrix.fromArray(empty.matrix);
    obj.matrix.decompose(obj.position, obj.quaternion, obj.scale);
    obj.matrixAutoUpdate = true;
    group.add(obj);
  }
  return group;
};

type DecodeJob = {
  id: number;
  buf: ArrayBuffer;
  maxTex: number;
  base: string;
  pbr: boolean;
  pending: { resolve: (g: THREE.Group) => void; reject: (e: Error) => void };
};
const waiting: DecodeJob[] = [];
const inflightDecode = new Map<number, DecodeJob["pending"]>();
const slots: { worker: Worker; busy: boolean }[] = [];
let workerBroken = false;
let decodeId = 0;

const pumpDecode = () => {
  if (workerBroken) {
    const job = waiting.shift();
    if (!job) return;
    parseAndCap(job.buf, job.base).then(job.pending.resolve, (err: unknown) => job.pending.reject(err instanceof Error ? err : new Error(String(err))));
    pumpDecode();
    return;
  }
  while (waiting.length) {
    let slot = slots.find((s) => !s.busy);
    if (!slot && slots.length < DECODE_WORKERS) {
      try {
        const worker = new Worker(new URL("./spikeGlbWorker.ts", import.meta.url), { type: "module" });
        worker.onmessage = (ev: MessageEvent<GlbPayload>) => {
          const found = slots.find((s) => s.worker === worker);
          if (found) found.busy = false;
          const pending = inflightDecode.get(ev.data.id);
          inflightDecode.delete(ev.data.id);
          if (pending) {
            if (ev.data.error) pending.reject(new Error(ev.data.error));
            else pending.resolve(payloadGroup(ev.data));
          }
          pumpDecode();
        };
        worker.onerror = () => {
          workerBroken = true;
          for (const [, pending] of inflightDecode) pending.reject(new Error("city worker failed"));
          inflightDecode.clear();
          for (const s of slots) s.busy = false;
          pumpDecode();
        };
        slot = { worker, busy: false };
        slots.push(slot);
      } catch {
        workerBroken = true;
        pumpDecode();
        return;
      }
    }
    if (!slot) return;
    const job = waiting.shift()!;
    slot.busy = true;
    inflightDecode.set(job.id, job.pending);
    try {
      slot.worker.postMessage({ id: job.id, buf: job.buf, maxTex: job.maxTex, base: job.base, pbr: job.pbr }, [job.buf]);
    } catch (err) {
      slot.busy = false;
      inflightDecode.delete(job.id);
      job.pending.reject(err instanceof Error ? err : new Error(String(err)));
    }
  }
};

const decodeGlb = (buf: ArrayBuffer, baseUrl?: string) => {
  if (phoneDevice()) return runPhone(() => parseGlbPhone(buf, baseUrl));
  const maxTex = (baseUrl ?? "").includes("/tracks/") ? 512 : (baseUrl ?? "").includes("/glb/ship-") ? 1024 : phoneTexEdge(baseUrl);
  const pbr = /\/(glb|props)\//.test(baseUrl ?? "");
  const base = baseUrl ? new URL(".", new URL(baseUrl, window.location.href)).href : "";
  return new Promise<THREE.Group>((resolve, reject) => {
    waiting.push({ id: ++decodeId, buf, maxTex, base, pbr, pending: { resolve, reject } });
    pumpDecode();
  });
};

/** A stalled phone request must fail and retry, not pin the loading screen. */
function fetchArrayBuffer(url: string, outer?: AbortSignal): Promise<ArrayBuffer> {
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = window.setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, 45000);
  const onOuter = () => ctrl.abort();
  if (outer) {
    if (outer.aborted) ctrl.abort();
    else outer.addEventListener("abort", onOuter, { once: true });
  }
  return fetch(url, { signal: ctrl.signal }).then((r) => {
    if (!r.ok) throw new Error(String(r.status));
    return r.arrayBuffer();
  }).catch((err: unknown) => {
    if (outer?.aborted) throw new Error("cancelled");
    if (timedOut) throw new Error("A file took too long to load");
    throw err;
  }).finally(() => {
    window.clearTimeout(timer);
    outer?.removeEventListener("abort", onOuter);
  });
}

/** Same path as the city. Phones decode on the main thread, one file at a time, and keep every mesh. */
export function loadSlimGlb(url: string): Promise<THREE.Group> {
  if (phoneDevice()) return runPhone(() => fetchArrayBuffer(url).then((buf) => parseGlbPhone(buf, url)));
  return fetchArrayBuffer(url).then((buf) => decodeGlb(buf, url));
}

export function releaseBoardGpu() {
  phoneGen += 1;
  phoneChain = Promise.resolve();
  for (const slot of slots) {
    try { slot.worker.terminate(); } catch { /* already gone */ }
  }
  slots.length = 0;
  waiting.length = 0;
  for (const [, pending] of inflightDecode) pending.reject(new Error("cancelled"));
  inflightDecode.clear();
  freedGeo.clear();
  freedMat.clear();
  freedTex.clear();
  for (const mat of matPool.values()) mat.dispose();
  matPool.clear();
  for (const tex of texByHash.values()) tex.dispose();
  texByHash.clear();
}

export function loadRacerBoard(
  group: THREE.Group,
  curve: THREE.Curve<THREE.Vector3>,
  theme: string,
  dead: () => boolean,
  onNeed?: (done: number, total: number) => void,
): { dispose: () => void; tick: (cam: THREE.Vector3) => void; ready: Promise<void> } {
  const folder = BOARD_OF[theme as keyof typeof BOARD_OF];
  const roots: THREE.Object3D[] = [];
  if (!folder) {
    return {
      dispose() {},
      tick() {},
      ready: Promise.reject(new Error("No city pack for this course")),
    };
  }
  const authoredFeet = AUTHORED_FEET.has(folder);
  const field = authoredFeet ? null : groundFieldFor(curve);
  let dropped = false;
  let inflight = 0;
  const queue: Job[] = [];
  const gone = () => dead() || dropped;
  const loads = new AbortController();
  const decoded = new Map<string, Promise<THREE.Group>>();
  const templates: THREE.Group[] = [];
  const packUrl = (path: string) => `${path}${path.includes("?") ? "&" : "?"}v=${PACK_REV}`;
  const loadTemplate = (url: string) => {
    const hit = decoded.get(url);
    if (hit) return hit;
    const pending = fetchArrayBuffer(url, loads.signal)
      .then((buf) => (gone() ? Promise.reject(new Error("cancelled")) : decodeGlb(buf, url)))
      .then((root) => {
        templates.push(root);
        return root;
      });
    decoded.set(url, pending);
    pending.catch(() => {
      if (decoded.get(url) === pending) decoded.delete(url);
    });
    return pending;
  };

  let resolveReady: () => void = () => {};
  let rejectReady: (err: Error) => void = () => {};
  const ready = new Promise<void>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  let closed = false;
  let done = 0;
  let total = 0;
  const close = () => {
    if (closed) return;
    closed = true;
    resolveReady();
  };
  const fail = (msg: string) => {
    if (closed) return;
    closed = true;
    dropped = true;
    queue.length = 0;
    loads.abort();
    rejectReady(new Error(msg));
  };
  const heapFull = () => {
    const mem = (performance as unknown as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit?: number } }).memory;
    // Chrome on Android reports a heap. A fixed 650 MB line aborted phones that
    // still had room, so the city never finished. Only stop at the browser's own limit.
    if (!mem?.jsHeapSizeLimit) return false;
    return mem.usedJSHeapSize > mem.jsHeapSizeLimit * 0.92;
  };
  const consolidate = () => {
    const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const old = roots.splice(0, roots.length);
    for (const root of old) {
      if (!root.visible) {
        root.removeFromParent();
        continue;
      }
      root.updateMatrixWorld(true);
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.visible || !mesh.geometry) return;
        const geo = mesh.geometry.clone();
        // A piece with a broken transform can black out the whole bloom pass. Leave it out.
        if (!mesh.matrixWorld.elements.every(Number.isFinite)) {
          geo.dispose();
          return;
        }
        geo.applyMatrix4(mesh.matrixWorld);
        const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material | undefined;
        if (!mat) {
          geo.dispose();
          return;
        }
        let list = buckets.get(mat);
        if (!list) buckets.set(mat, (list = []));
        list.push(geo);
      });
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh && mesh.geometry && !freedGeo.has(mesh.geometry)) {
          freedGeo.add(mesh.geometry);
          mesh.geometry.dispose();
        }
      });
      root.removeFromParent();
    }
    for (const [mat, geos] of buckets) {
      const merged = geos.length === 1 ? geos[0]! : mergeGeometries(geos, false);
      if (!merged) {
        for (const g of geos) g.dispose();
        continue;
      }
      if (geos.length > 1) for (const g of geos) if (g !== merged) g.dispose();
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = "city-merged";
      mesh.frustumCulled = false;
      group.add(mesh);
      roots.push(mesh);
    }
  };
  const finishPiece = () => {
    done += 1;
    onNeed?.(done, Math.max(1, total));
    if (total > 0 && done >= total) {
      for (const root of roots) hideStartRoadClutter(root, curve);
      try {
        if (typeof location !== "undefined" && new URLSearchParams(location.search).has("spikeAudit")) {
          const report = auditPlacement(roots, curve);
          (window as unknown as { __spikeAudit?: unknown }).__spikeAudit = report;
          console.info("[spikeAudit]", report.count, report.flags.slice(0, 20));
        }
      } catch { /* debug only */ }
      if (!phoneDevice()) {
        try { consolidate(); } catch { /* the unmerged chunks still draw */ }
      }
      close();
    }
  };

  const pump = () => {
    if (gone()) {
      queue.length = 0;
      close();
      return;
    }
    queue.sort((a, b) => a.dist - b.dist);
    while (inflight < (phoneDevice() ? 1 : 6) && queue.length > 0) {
      const job = queue.shift()!;
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        job.track?.();
      };
      inflight += 1;
      loadTemplate(job.url)
        .then((template) => {
          inflight -= 1;
          if (!gone() && heapFull()) {
            fail("This device ran out of memory loading the city");
            return;
          }
          if (!gone()) {
            const root = template.clone(true);
            const file = job.url.split("/").pop()?.replace(/\.glb.*$/, "") ?? "piece";
            root.name = file;
            root.userData.boardPiece = true;
            root.visible = true;
            root.position.set(job.at[0], plantY(job.at[0], job.at[2], job.at[1]), job.at[2]);
            root.rotation.set(0, job.yaw, 0);
            root.scale.setScalar(job.scale);
            settleStartPiece(root, curve, theme, file);
            pullOffRoad(root, curve); // the road has moved since these were placed
            prep(root);
            group.add(root);
            roots.push(root);
            job.on(root);
          }
          finish();
          pump();
        })
        .catch((err: unknown) => {
          inflight -= 1;
          if (gone()) return;
          const tries = (job.tries ?? 0) + 1;
          if (tries < 3) {
            enqueue({ ...job, tries });
            return;
          }
          fail(err instanceof Error ? err.message : "A city piece failed to load");
        });
    }
  };

  /** Feet are the GLB origin. New packs already sit on the ground; older packs still plant on the terrain mesh. */
  const plantY = (x: number, z: number, authored: number) => {
    if (authoredFeet || !field) return authored + trackLift(theme, x, z);
    const gy = field.heightAt(x, z);
    return gy > -40 ? gy : authored;
  };

  const enqueue = (job: Job) => {
    queue.push(job);
    pump();
  };

  const dispose = () => {
    dropped = true;
    queue.length = 0;
    loads.abort();
    for (const root of roots) dropRoot(root);
    for (const template of templates) dropRoot(template);
    roots.length = 0;
    templates.length = 0;
    decoded.clear();
    close();
  };

  const propsP = fetch(packUrl(`/boards/${folder}/placements.json`))
    .then((r) => (r.ok ? (r.json() as Promise<{ props: Placement[] }>) : null))
    .catch(() => null);
  const cityP = !OLD_CITY.has(theme) ? Promise.resolve({ chunks: [] as CityChunk[] }) : fetch(packUrl(`/boards/${folder}/city/chunks.json`))
    .then((r) => (r.ok ? (r.json() as Promise<{ chunks: CityChunk[] }>) : null))
    .catch(() => null);
  Promise.all([propsP, cityP]).then(([board, city]) => {
    if (gone()) return;
    const props = (board?.props ?? []).filter((p) => !BORROWED.test(p.file));
    const chunks = city?.chunks ?? [];
    if (!board || !city || props.length + chunks.length === 0) {
      fail("City pack did not load");
      return;
    }
    const start = curve.getPointAt(0);
    const distOf = (x: number, z: number) => Math.hypot(x - start.x, z - start.z);
    total = props.length + chunks.length;
    onNeed?.(0, total);
    for (const p of props) {
      enqueue({
        url: packUrl(`/boards/${folder}/${p.file}`),
        at: p.position,
        yaw: THREE.MathUtils.degToRad(p.rotationYDeg),
        scale: p.scale || 1,
        dist: distOf(p.position[0], p.position[2]),
        track: finishPiece,
        on: () => {},
      });
    }
    for (const spec of chunks) {
      // One city mesh per chunk. The lighter lod is the one phones already
      // loaded, and the full twin was a second copy of the same block.
      const file = spec.lod1 || spec.file;
      enqueue({
        url: packUrl(`/boards/${folder}/city/${file}`),
        at: spec.position,
        yaw: 0,
        scale: 1,
        dist: distOf(spec.position[0], spec.position[2]),
        track: finishPiece,
        on: (root) => {
          root.visible = true;
        },
      });
    }
  }).catch((err: unknown) => {
    fail(err instanceof Error ? err.message : "City pack did not load");
  });

  return { dispose, tick() {}, ready };
}

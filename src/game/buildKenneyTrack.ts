/**
 * Preview helper — place Kenney Racing Kit (CC0) road GLBs along a closed
 * CatmullRomCurve3. Standalone merge artifact; Unity owns wiring into spike3d.ts.
 *
 * Tile size is measured via Box3 after load (do NOT assume 1×1 — node
 * translations shift the geometric center even when extent is ~1).
 * Served from /spike/kenney/*.glb
 */
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { frameAtOf, newTrackFrame } from "./spikeCourses";

export const KENNEY_BASE = "/spike/kenney";

/** Fallback native footprint if Box3 measurement fails (roadStraight ~1×1). */
export const KENNEY_STRAIGHT = {
  length: 1, // +X after orient
  width: 1, // |Z|
  url: `${KENNEY_BASE}/roadStraight.glb`,
} as const;

export const KENNEY_START_URL = `${KENNEY_BASE}/roadStart.glb`;

export type BuildKenneyTrackOptions = {
  /** Samples around the closed curve (default 72 — MK leap v1.1). */
  segments?: number;
  /** Target road width in world units (default 4.0 — MK leap v1.1). */
  roadWidth?: number;
  /**
   * Extra length scale on each tile so neighbors overlap on bends
   * (default 1.15 — MK leap v1.1 seam fix).
   */
  lengthOverlap?: number;
  /** Straight tile URL (default roadStraight.glb). */
  tileUrl?: string;
  /** Optional start/finish tile at t=0. */
  startUrl?: string | null;
  /** Y lift so asphalt clears ground / décor (default 0). */
  yOffset?: number;
  /**
   * MK leap v1.3: cap on the curvature stretch factor (1 + halfWidth·κ) applied
   * on top of lengthOverlap so tight bends don't produce giant tiles (default 2.2).
   */
  maxBendStretch?: number;
  /**
   * World length of one road-texture repeat along the lap. Default roadWidth·16/9
   * (04–06 sheets are 1280×720, lanes run along image X). Snapped so the closed
   * lap holds an integer number of repeats (no seam at t=0).
   */
  uvWorldLength?: number;
  /** Alternate-tile Y lift that makes overlap draw order deterministic (default 0.002). */
  seamLift?: number;
  /** Merge all straight tiles into one static mesh → 1 draw call (default true). */
  mergeTiles?: boolean;
  /** v1.3.1: yaw applied inside the prototype wrapper (default −π/2: native Z → +X). */
  tileYaw?: number;
  /**
   * Grok round v1: "strips" (default) = procedural road (surface + fixed-width curbs +
   * dashed centre line, world-metre UVs, 3 merged meshes). "kenney" = legacy GLB tiles.
   */
  mode?: "strips" | "kenney";
  /** Local half width at lap t (default: curve.userData.halfWidthAt, else roadWidth / 2). */
  halfWidthAt?: (t: number) => number;
};

function loadGltf(_loader: GLTFLoader, url: string): Promise<THREE.Group> {
  return import("./spikeRacerBoards").then((m) => m.loadSlimGlb(url));
}

/** Measure horizontal length (+X preferred) and width (other horizontal). */
function measureKenneySize(root: THREE.Object3D): {
  length: number;
  width: number;
  height: number;
  center: THREE.Vector3;
  size: THREE.Vector3;
} {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  // Length = longest horizontal; width = other horizontal.
  const length = Math.max(size.x, size.z) || KENNEY_STRAIGHT.length;
  const width = Math.min(size.x, size.z) || KENNEY_STRAIGHT.width;
  return { length, width, height: size.y || 0.02, center, size };
}

/**
 * MK leap v1.3.1: Kenney Racing Kit road pieces run along their native Z
 * (cross-section profile + curbs vary along X). Yaw the loaded scene inside an
 * identity wrapper so road length lies along +X and curbs run along the tile at
 * ±Z edges. The wrapper matters: per-tile placement overwrites the ROOT's
 * quaternion (that silently discarded the v1.x root-level orient yaw), while a
 * child yaw survives into the prototype-relative mesh matrices used for merge.
 * If the piece is still longer in Z afterwards, yaw another −90°.
 */
function orientLengthAlongX(loaded: THREE.Object3D, yaw: number): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.name = `${loaded.name || "kenney"}_oriented`;
  loaded.rotation.y += yaw;
  wrapper.add(loaded);
  wrapper.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(wrapper);
  const size = new THREE.Vector3();
  box.getSize(size);
  if (size.z > size.x + 1e-6) {
    loaded.rotation.y -= Math.PI / 2;
    wrapper.updateMatrixWorld(true);
  }
  return wrapper;
}

/** Native Kenney road axis is Z; −90° yaw maps native Z → +X (curbs → ±Z edges). */
export const KENNEY_ROAD_YAW = -Math.PI / 2;

/** Replace Kenney materials with MeshStandard clones that accept theme .map. */
export function prepareRoadMaterials(root: THREE.Object3D): THREE.MeshStandardMaterial[] {
  const mats: THREE.MeshStandardMaterial[] = [];
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const src = mesh.material;
    const list = Array.isArray(src) ? src : [src];
    const next = list.map((m) => {
      const prev = m as THREE.MeshStandardMaterial | undefined;
      const std = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.65, // MK leap: readable asphalt under chase cam
        metalness: 0.18,
        map: prev && prev.isMeshStandardMaterial ? prev.map ?? null : null,
      });
      mats.push(std);
      return std;
    });
    mesh.material = next.length === 1 ? next[0]! : next;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
  });
  return mats;
}

/**
 * Walk every mesh under the track group and set theme road map.
 * Non-standard materials are replaced with MeshStandardMaterial so theme
 * sheets 04–06 always stick (fixes gray untextured tiles).
 */
export function applyKenneyRoadTexture(trackGroup: THREE.Object3D, tex: THREE.Texture | null): void {
  if (trackGroup.userData?.roadMode === "strips") {
    applyRoadStripTextures(trackGroup, tex);
    return;
  }
  const lengthScale =
    typeof trackGroup.userData?.lengthScale === "number"
      ? (trackGroup.userData.lengthScale as number)
      : 2;
  if (tex) {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    // v1.3: tiles carry world-baked UVs (U = arc length / uvWorldLength, V = 0..1
    // across width) → repeat (1,1). Legacy groups keep the v1.1 lengthScale repeat.
    if (trackGroup.userData?.uvBaked === true) tex.repeat.set(1, 1);
    else tex.repeat.set(Math.max(1, lengthScale), 1);
    tex.anisotropy = 16; // three clamps this to the GPU max
    tex.needsUpdate = true;
  }
  trackGroup.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const next = mats.map((m) => {
      let std: THREE.MeshStandardMaterial;
      if (m && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial === true) {
        std = m as THREE.MeshStandardMaterial;
      } else {
        std = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.65,
          metalness: 0.18,
        });
      }
      std.map = tex;
      std.color.set(tex ? 0xffffff : 0x3a3f4a);
      std.needsUpdate = true;
      return std;
    });
    mesh.material = next.length === 1 ? next[0]! : next;
  });
}

/**
 * Sample a closed curve and instance oriented Kenney straights (plus optional start).
 * Motion spine stays the CatmullRomCurve3 — this only builds visuals.
 */
export async function buildKenneyTrack(
  curve: THREE.CatmullRomCurve3,
  loader: GLTFLoader,
  options: BuildKenneyTrackOptions = {},
): Promise<THREE.Group> {
  if ((options.mode ?? "strips") === "strips") return buildRoadStrips(curve, options);
  const segments = options.segments ?? 72;
  const roadWidth = options.roadWidth ?? 4.0;
  const hwAt = resolveHalfWidthAt(curve, options);
  const lengthOverlap = options.lengthOverlap ?? 1.15;
  const tileUrl = options.tileUrl ?? KENNEY_STRAIGHT.url;
  const startUrl = options.startUrl === undefined ? KENNEY_START_URL : options.startUrl;
  const yOffset = options.yOffset ?? 0;
  const maxBendStretch = options.maxBendStretch ?? 2.2;
  const uvWorldLength = options.uvWorldLength ?? (roadWidth * 16) / 9;
  const seamLift = options.seamLift ?? 0.002;
  const mergeTiles = options.mergeTiles ?? true;
  const tileYaw = options.tileYaw ?? KENNEY_ROAD_YAW;

  const group = new THREE.Group();
  group.name = "kenneyTrack";

  const loadedTile = await loadGltf(loader, tileUrl);
  prepareRoadMaterials(loadedTile);
  // Re-measured AFTER the yaw (tile is 1×1 so scales barely move; center does).
  const prototype = orientLengthAlongX(loadedTile, tileYaw);

  const measured = measureKenneySize(prototype);
  const kenneyLength = measured.length;
  const kenneyWidth = measured.width;
  const kenneyCenter = measured.center.clone();

  group.userData.kenneySize = {
    length: kenneyLength,
    width: kenneyWidth,
    height: measured.height,
    size: measured.size.toArray(),
    center: kenneyCenter.toArray(),
  };

  // Grok round v1: per-tile width from halfWidthAt(t) (V stays 0..1 across, so the
  // sheet art spans the local width).
  const tileWidthScale = (t: number) => (2 * hwAt(t)) / kenneyWidth;
  const totalLen = curve.getLength();
  const step = totalLen / segments;
  // Base (straight) scale — caller's lengthOverlap is the straight-line overlap.
  const lengthScale = (step / kenneyLength) * lengthOverlap;
  group.userData.lengthScale = lengthScale;

  // UV world length snapped to an integer number of repeats around the lap.
  const uvRepeats = Math.max(1, Math.round(totalLen / Math.max(1e-3, uvWorldLength)));
  const uvLen = totalLen / uvRepeats;
  group.userData.uvBaked = true;
  group.userData.uvWorldLength = uvLen;
  group.userData.uvRepeatsPerLap = uvRepeats;

  const up = new THREE.Vector3(0, 1, 0);
  const _pos = new THREE.Vector3();
  const _tan = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _look = new THREE.Matrix4();
  // Kenney forward is +X; Three lookAt uses -Z as default forward — build basis manually.
  const _x = new THREE.Vector3();
  const _y = new THREE.Vector3();
  const _z = new THREE.Vector3();
  const _offset = new THREE.Vector3();
  const _m = new THREE.Matrix4();
  const _v = new THREE.Vector3();

  // --- MK leap v1.3: curvature-aware length per sample -----------------------
  // κ_i ≈ max tangent turn to either neighbour / step. Outer edge sits at
  // halfWidth from the spine, so it needs step·(1 + halfWidth·κ) of coverage.
  const tangents: THREE.Vector3[] = [];
  for (let i = 0; i < segments; i++) {
    tangents.push(curve.getTangentAt(i / segments, new THREE.Vector3()).normalize());
  }
  const turn = (a: THREE.Vector3, b: THREE.Vector3) =>
    Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1));
  const tileScales: number[] = [];
  for (let i = 0; i < segments; i++) {
    const tPrev = tangents[(i - 1 + segments) % segments]!;
    const tNext = tangents[(i + 1) % segments]!;
    const kappa = Math.max(turn(tPrev, tangents[i]!), turn(tangents[i]!, tNext)) / step;
    const stretch = Math.min(maxBendStretch, 1 + hwAt(i / segments) * kappa);
    tileScales.push(((step * stretch) / kenneyLength) * lengthOverlap);
  }
  group.userData.tileLengthScales = tileScales;
  group.userData.lengthScaleMax = Math.max(...tileScales);
  group.userData.lengthScaleAvg = tileScales.reduce((a, b) => a + b, 0) / segments;

  // Prototype meshes + their transform relative to the prototype root (the
  // root's own transform is replaced per tile, exactly like prototype.clone()).
  prototype.updateMatrixWorld(true);
  const invRoot = prototype.matrixWorld.clone().invert();
  const protoMeshes: { mesh: THREE.Mesh; rel: THREE.Matrix4 }[] = [];
  prototype.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    protoMeshes.push({ mesh, rel: invRoot.clone().multiply(mesh.matrixWorld) });
  });
  const vMin = kenneyCenter.z - measured.size.z / 2;
  const vSpan = measured.size.z || 1;

  const tileGeoms: THREE.BufferGeometry[] = [];
  for (let i = 0; i < segments; i++) {
    const t = i / segments;
    const ls = tileScales[i]!;
    curve.getPointAt(t, _pos);
    _tan.copy(tangents[i]!);

    _x.copy(_tan);
    _z.crossVectors(_x, up);
    if (_z.lengthSq() < 1e-6) {
      _z.set(0, 0, 1);
    } else {
      _z.normalize();
    }
    _y.crossVectors(_z, _x).normalize();
    _look.makeBasis(_x, _y, _z);
    _quat.setFromRotationMatrix(_look);

    // Marker keeps the tile transform (diagnostics / QA probes / place flag).
    const tile = new THREE.Object3D();
    const widthScale = tileWidthScale(t);
    tile.scale.set(ls, 1, widthScale);
    tile.quaternion.copy(_quat);
    // Place sample at measured geometric center (not assumed corner pivot).
    // world = pos + R * (S * center)  →  pos' = sample - R*(S*center)
    _offset.set(-kenneyCenter.x * ls, -kenneyCenter.y * 1, -kenneyCenter.z * widthScale);
    _offset.applyQuaternion(_quat);
    tile.position.copy(_pos).add(_offset);
    tile.position.y += yOffset + (i % 2 === 1 ? seamLift : 0);
    tile.name = `kenneyStraight_${i}`;
    tile.userData.lengthScale = ls;
    tile.updateMatrix();
    group.add(tile);

    // World-space geometry with UVs baked to lap arc length (no bend stretch).
    const s0 = t * totalLen;
    for (const { mesh, rel } of protoMeshes) {
      const src = mesh.geometry;
      const g = new THREE.BufferGeometry();
      if (src.index) g.setIndex(src.index.clone());
      const posAttr = src.getAttribute("position") as THREE.BufferAttribute;
      g.setAttribute("position", posAttr.clone());
      const nrm = src.getAttribute("normal");
      if (nrm) g.setAttribute("normal", (nrm as THREE.BufferAttribute).clone());
      const uv = new Float32Array(posAttr.count * 2);
      for (let k = 0; k < posAttr.count; k++) {
        _v.fromBufferAttribute(posAttr, k).applyMatrix4(rel); // prototype-root frame
        uv[k * 2] = (s0 + (_v.x - kenneyCenter.x) * ls) / uvLen;
        uv[k * 2 + 1] = (_v.z - vMin) / vSpan;
      }
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      if (!g.getAttribute("normal")) g.computeVertexNormals();
      g.applyMatrix4(_m.multiplyMatrices(tile.matrix, rel));
      tileGeoms.push(g);
    }
  }

  const roadMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, metalness: 0.18 });
  const merged = mergeTiles ? mergeGeometries(tileGeoms, false) : null;
  if (merged) {
    tileGeoms.forEach((g) => g.dispose());
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, roadMat);
    mesh.name = "kenneyTilesMerged";
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    group.add(mesh);
    group.userData.kenneyMerged = true;
  } else {
    tileGeoms.forEach((g, k) => {
      const mesh = new THREE.Mesh(g, k === 0 ? roadMat : roadMat.clone());
      mesh.name = `kenneyTileMesh_${k}`;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      group.add(mesh);
    });
    group.userData.kenneyMerged = false;
  }

  if (startUrl) {
    try {
      const loadedStart = await loadGltf(loader, startUrl);
      prepareRoadMaterials(loadedStart);
      // roadStart is 1.26 (X, cross-section) × 2.0 (Z, length); same yaw puts its
      // length on +X so the start line / posts (native mid-Z, spanning X) cross the road.
      const start = orientLengthAlongX(loadedStart, tileYaw);
      const startMeas = measureKenneySize(start);
      const startLenScale = (step / startMeas.length) * lengthOverlap;
      const startWidthScale = (2 * hwAt(0)) / startMeas.width;

      curve.getPointAt(0, _pos);
      curve.getTangentAt(0, _tan).normalize();
      _x.copy(_tan);
      _z.crossVectors(_x, up);
      if (_z.lengthSq() < 1e-6) _z.set(0, 0, 1);
      else _z.normalize();
      _y.crossVectors(_z, _x).normalize();
      _look.makeBasis(_x, _y, _z);
      _quat.setFromRotationMatrix(_look);

      // v1.3: planar UVs in world units (same uvLen as the lap) instead of
      // Kenney's inch-scale UVs (±39.37/tile → blurred average colour).
      start.updateMatrixWorld(true);
      const invStart = start.matrixWorld.clone().invert();
      const sMinZ = startMeas.center.z - startMeas.size.z / 2;
      const sSpanZ = startMeas.size.z || 1;
      start.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const rel = invStart.clone().multiply(mesh.matrixWorld);
        const g = mesh.geometry.clone();
        const pa = g.getAttribute("position") as THREE.BufferAttribute;
        const uv = new Float32Array(pa.count * 2);
        for (let k = 0; k < pa.count; k++) {
          _v.fromBufferAttribute(pa, k).applyMatrix4(rel);
          uv[k * 2] = ((_v.x - startMeas.center.x) * startLenScale) / uvLen;
          uv[k * 2 + 1] = (_v.z - sMinZ) / sSpanZ;
        }
        g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
        mesh.geometry = g;
      });
      start.scale.set(startLenScale, 1, startWidthScale);
      start.quaternion.copy(_quat);
      _offset.set(
        -startMeas.center.x * startLenScale,
        -startMeas.center.y * 1,
        -startMeas.center.z * startWidthScale,
      );
      _offset.applyQuaternion(_quat);
      start.position.copy(_pos).add(_offset);
      start.position.y += yOffset;
      start.name = "kenneyStart";
      group.add(start);
      group.userData.kenneyStartSize = {
        length: startMeas.length,
        width: startMeas.width,
        height: startMeas.height,
        size: startMeas.size.toArray(),
        center: startMeas.center.toArray(),
      };
    } catch {
      // Start tile optional — straights alone still form a closed visual loop.
    }
  }

  // Thin TubeGeometry ribbon under tiles as continuous asphalt gap-fill so
  // drive never shows empty void between Kenney tiles. Radius must stay tiny
  // (NOT roadWidth/2) — a fat pipe hid flat tiles sitting on the centerline.
  try {
    const ribbonRadius = Math.max(0.025, roadWidth * 0.02);
    const ribbonMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.65,
      metalness: 0.18,
    });
    const ribbon = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 160, ribbonRadius, 8, true),
      ribbonMat,
    );
    ribbon.name = "kenneyFallbackRibbon";
    // v1.2 local QA: keep the ribbon's TOP below the tile underside. At -0.04 the
    // tube top (+0.041) poked 0.031 above the 0.02-thick tiles (top +0.01) and
    // drew a dark pipe stripe down the road centre in chase cam.
    ribbon.position.y = -(measured.height / 2) - ribbonRadius - 0.02 + yOffset;
    ribbon.renderOrder = -1;
    ribbon.castShadow = false;
    ribbon.receiveShadow = true;
    group.add(ribbon);
  } catch {
    // Curve degenerate — skip ribbon; tiles alone still render.
  }

  // Prototype loaded + segments placed → flag place mode for Preview QA.
  if (segments > 0) {
    group.userData.kenneyPlace = "tiles";
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (mesh.name === "kenneyFallbackRibbon") return;
      mesh.renderOrder = 1;
    });
  }

  // Stash shared material list for dispose / texture swaps.
  const allMats: THREE.MeshStandardMaterial[] = [];
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        allMats.push(m as THREE.MeshStandardMaterial);
      }
    }
  });
  group.userData.roadMaterials = allMats;

  return group;
}

// ===========================================================================
// Grok round v1 — procedural strip road (default)
// ===========================================================================
// Across the road: [outer curb | surface | centre line | surface | outer curb].
// Curb and centre widths are FIXED in metres whatever halfWidthAt(t) is; the
// surface fills the rest and tiles by the metre in both directions. One mesh per
// material (surface / curbs+skirts / centre) → 3 draw calls for the whole lap.

/** Fixed curb strip width (m), each side. */
export const ROAD_CURB_WIDTH_M = 0.4;
/** Fixed centre-line strip width (m). */
export const ROAD_CENTER_WIDTH_M = 0.15;
/** Lift of curbs + centre over the surface (m) — avoids z-fighting. */
export const ROAD_STRIP_LIFT_M = 0.003;
/** Ring spacing along the lap (m). A continuous strip has no tile seams. */
export const ROAD_STRIP_STEP_M = 0.5;
/** Outer skirt drop (m) so the road edge never shows daylight over the ground. */
export const ROAD_SKIRT_DROP_M = 0.35;

export type RoadPart = "curb" | "surface" | "center";
/** Texture world size in metres: `across` = one repeat across, `along` = one repeat along the lap. */
export type RoadTexSize = { across: number; along: number };
/** Defaults when Spike Art's sizes JSON is absent. */
export const ROAD_TEX_DEFAULT_SIZES: Record<RoadPart, RoadTexSize> = {
  curb: { across: ROAD_CURB_WIDTH_M, along: 2 },
  surface: { across: 4, along: 4 },
  center: { across: ROAD_CENTER_WIDTH_M, along: 3 }, // along = dash period
};
/** Spike Art's split road textures: `${ROAD_TEX_BASE}/${theme}_${part}.png`. */
export const ROAD_TEX_BASE = "/spike/road";
export type RoadTheme = "highway" | "olympus" | "belt";

/** Flat theme colours when no texture is available at all. */
const ROAD_FLAT: Record<RoadTheme, Record<RoadPart, number>> = {
  highway: { surface: 0x4a525c, curb: 0x2fc4e0, center: 0xe8edf2 },
  olympus: { surface: 0x5a4a5e, curb: 0xffc860, center: 0xf4e6c8 },
  belt: { surface: 0x2a2f4a, curb: 0xff4dd8, center: 0x6ff0ff },
};

/**
 * Which split files exist, known at build/dev time without a network probe (a
 * HEAD/fetch on a missing file is a 404 the QA gate counts). Lazy glob: keys only,
 * the importers are never called; files are then loaded by their public URL.
 */
const ROAD_FILES: Set<string> = (() => {
  try {
    const found = import.meta.glob("/public/spike/road/*.{png,json}");
    return new Set(Object.keys(found).map((k) => k.replace(/^\/public/, "")));
  } catch {
    return new Set<string>();
  }
})();

const splitUrl = (theme: RoadTheme, part: RoadPart) => `${ROAD_TEX_BASE}/${theme}_${part}.png`;
export function roadSplitTexturesAvailable(theme: RoadTheme): boolean {
  return (["curb", "surface", "center"] as const).every((p) => ROAD_FILES.has(splitUrl(theme, p)));
}

/** Sizes from Spike Art's JSON (any of road.json / sizes.json / <theme>.json), else defaults. */
let sizesPromise: Promise<Record<string, unknown> | null> | null = null;
function loadSizesJson(): Promise<Record<string, unknown> | null> {
  if (sizesPromise) return sizesPromise;
  const url = ["road.json", "sizes.json", "road-sizes.json"].map((n) => `${ROAD_TEX_BASE}/${n}`).find((u) => ROAD_FILES.has(u));
  sizesPromise = url
    ? fetch(url)
        .then((r) => (r.ok ? (r.json() as Promise<Record<string, unknown>>) : null))
        .catch(() => null)
    : Promise.resolve(null);
  return sizesPromise;
}
function pickSize(json: Record<string, unknown> | null, theme: RoadTheme, part: RoadPart): RoadTexSize {
  const def = ROAD_TEX_DEFAULT_SIZES[part];
  if (!json) return def;
  const themed = json[theme] as Record<string, unknown> | undefined;
  const cand = (json[`${theme}_${part}`] ?? themed?.[part] ?? json[part]) as Record<string, unknown> | undefined;
  if (!cand || typeof cand !== "object") return def;
  const num = (...keys: string[]) => {
    for (const k of keys) {
      const v = Number(cand[k]);
      if (Number.isFinite(v) && v > 0) return v;
    }
    return undefined;
  };
  return {
    across: num("across", "widthM", "width", "w", "x") ?? def.across,
    along: num("along", "lengthM", "length", "repeatM", "repeat", "l", "y") ?? def.along,
  };
}

function resolveHalfWidthAt(curve: THREE.Curve<THREE.Vector3>, options: BuildKenneyTrackOptions) {
  if (options.halfWidthAt) return options.halfWidthAt;
  const f = (curve as unknown as { userData?: { halfWidthAt?: unknown } }).userData?.halfWidthAt;
  if (typeof f === "function") return f as (t: number) => number;
  const hw = (options.roadWidth ?? 4.0) / 2;
  return () => hw;
}

/** Build the strip road. Same group name / userData flags the QA + spike3d expect. */
export async function buildRoadStrips(
  curve: THREE.Curve<THREE.Vector3>,
  options: BuildKenneyTrackOptions = {},
): Promise<THREE.Group> {
  const hwAt = resolveHalfWidthAt(curve, options);
  const yOff = options.yOffset ?? 0;
  const L = curve.getLength();
  const N = Math.max(64, Math.round(L / ROAD_STRIP_STEP_M));
  const packHoles = ((curve as unknown as { userData?: { packHoles?: { t0: number; t1: number }[] } }).userData?.packHoles) ?? [];
  const segOpen = (i: number) => {
    if (!packHoles.length) return true;
    const t = ((i + 0.5) / N) % 1;
    return !packHoles.some((h) => t >= h.t0 && t <= h.t1);
  };
  // R3 T3: strips follow the BANKED frame (spikeCourses frameAt): right = r0·cosβ + u0·sinβ,
  // up = u0·cosβ − r0·sinβ. Flat courses / plain curves give the old tan × worldUp frame.
  const frameAt = frameAtOf(curve);
  const fr = newTrackFrame();
  const P: THREE.Vector3[] = [];
  const Rt: THREE.Vector3[] = [];
  const Up: THREE.Vector3[] = [];
  const HW: number[] = [];
  for (let i = 0; i < N; i++) {
    const t = i / N;
    frameAt(t, fr);
    P.push(fr.pos.clone());
    Rt.push(fr.right.clone()); // right of travel (same sign as spike3d lateral), banked
    Up.push(fr.up.clone());
    HW.push(hwAt(t));
  }
  const at = (i: number, lat: number, lift: number, out: number[]) => {
    const k = i % N;
    const p = P[k]!;
    const r = Rt[k]!;
    const u = Up[k]!;
    const l = lift + yOff;
    out.push(p.x + r.x * lat + u.x * l, p.y + r.y * lat + u.y * l, p.z + r.z * lat + u.z * l);
  };
  // Lap-snapped repeat length: an integer number of repeats per lap → no U seam at t=0.
  const snap = (len: number, rep: number) => len / Math.max(1, Math.round(len / rep));
  // Arc length along an offset line (edge curbs): accumulate per side.
  const edgeArc = (lat: (i: number) => number) => {
    const s = new Float64Array(N + 1);
    const a: number[] = [];
    const b: number[] = [];
    for (let i = 1; i <= N; i++) {
      a.length = 0;
      b.length = 0;
      at(i - 1, lat((i - 1) % N), 0, a);
      at(i, lat(i % N), 0, b);
      s[i] = s[i - 1]! + Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!);
    }
    return s;
  };

  type Strip = { pos: number[]; uv: number[]; idx: number[] };
  const strip = (): Strip => ({ pos: [], uv: [], idx: [] });
  /** Ribbon between two lateral offsets; u(i), v for each side. Rings 0..N (N duplicates 0 with U = lap end). */
  const ribbon = (
    S: Strip,
    latA: (i: number) => number,
    latB: (i: number) => number,
    liftA: number,
    liftB: number,
    u: (i: number, side: 0 | 1) => number,
    vA: (i: number) => number,
    vB: (i: number) => number,
  ) => {
    const base = S.pos.length / 3;
    for (let i = 0; i <= N; i++) {
      at(i, latA(i % N), liftA, S.pos);
      at(i, latB(i % N), liftB, S.pos);
      S.uv.push(u(i, 0), vA(i % N), u(i, 1), vB(i % N));
      if (i < N && segOpen(i)) {
        const a = base + i * 2;
        // A = left, B = right of travel → (A0, B0, A1) winds CCW seen from +Y.
        S.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  };

  const CW = ROAD_CURB_WIDTH_M;
  const CL = ROAD_CENTER_WIDTH_M;
  const LIFT = ROAD_STRIP_LIFT_M;
  const sizes = ROAD_TEX_DEFAULT_SIZES; // geometry UVs are in metres; texture repeat applies the size
  const sCenter = (i: number) => (i / N) * L;
  const uLapSurf = snap(L, sizes.surface.along);
  const uLapCenter = snap(L, sizes.center.along);

  // --- surface: inner curb edge to inner curb edge (runs under the centre line) ---
  const surf = strip();
  ribbon(
    surf,
    (i) => -(HW[i]! - CW),
    (i) => HW[i]! - CW,
    0,
    0,
    (i) => sCenter(i) / uLapSurf, // U in "repeats" (texture repeat stays 1 → size baked)
    (i) => -(HW[i]! - CW) / sizes.surface.across,
    (i) => (HW[i]! - CW) / sizes.surface.across,
  );
  // --- curbs: fixed width at each edge, V = 1 at the outer edge (sheet top) ---
  const curbs = strip();
  const sL = edgeArc((i) => -HW[i]!);
  const sR = edgeArc((i) => HW[i]!);
  const uL = snap(sL[N]!, sizes.curb.along);
  const uR = snap(sR[N]!, sizes.curb.along);
  ribbon(curbs, (i) => -HW[i]!, (i) => -(HW[i]! - CW), LIFT, LIFT, (i) => sL[i]! / uL, () => 1, () => 0);
  ribbon(curbs, (i) => HW[i]! - CW, (i) => HW[i]!, LIFT, LIFT, (i) => sR[i]! / uR, () => 0, () => 1);
  // skirts (outer faces, dropping to the ground), facing outward
  {
    const base = curbs.pos.length / 3;
    for (let i = 0; i <= N; i++) {
      at(i, -HW[i % N]!, LIFT, curbs.pos);
      at(i, -HW[i % N]!, -ROAD_SKIRT_DROP_M, curbs.pos);
      curbs.uv.push(sL[i]! / uL, 0.995, sL[i]! / uL, 0.94);
      if (i < N && segOpen(i)) {
        const a = base + i * 2; // left skirt faces −right
        curbs.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const base2 = curbs.pos.length / 3;
    for (let i = 0; i <= N; i++) {
      at(i, HW[i % N]!, LIFT, curbs.pos);
      at(i, HW[i % N]!, -ROAD_SKIRT_DROP_M, curbs.pos);
      curbs.uv.push(sR[i]! / uR, 0.995, sR[i]! / uR, 0.94);
      if (i < N && segOpen(i)) {
        const a = base2 + i * 2; // right skirt faces +right
        curbs.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }
  // --- centre line: fixed width, dashed by the texture's U repeat (dash period) ---
  const ctr = strip();
  ribbon(ctr, () => -CL / 2, () => CL / 2, LIFT, LIFT, (i) => sCenter(i) / uLapCenter, () => 0, () => 1);

  const toGeo = (S: Strip) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(S.pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(S.uv, 2));
    geo.setIndex(S.idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  };

  const group = new THREE.Group();
  group.name = "kenneyTrack"; // name kept: spike3d + QA look the road up by it
  const mk = (geo: THREE.BufferGeometry, name: string, color: number, polyOff: number) => {
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: name === "roadSurface" ? 0.82 : 0.6,
      metalness: name === "roadSurface" ? 0.08 : 0.15,
      polygonOffset: polyOff !== 0,
      polygonOffsetFactor: polyOff,
      polygonOffsetUnits: polyOff,
    });
    if (name === "roadCenter") mat.alphaTest = 0.4; // split centre PNGs carry alpha between dashes
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    group.add(mesh);
    return mesh;
  };
  // Surface first: QA's theme probe reads the first road mesh's material.
  mk(toGeo(surf), "roadSurface", ROAD_FLAT.highway.surface, 0);
  mk(toGeo(curbs), "roadCurbs", ROAD_FLAT.highway.curb, -1);
  mk(toGeo(ctr), "roadCenter", ROAD_FLAT.highway.center, -1);

  // QA / debug surface (no Kenney tiles in this mode).
  const ringEdges = new Float32Array((N + 1) * 4);
  for (let i = 0; i <= N; i++) {
    const k = i % N;
    const p = P[k]!;
    const r = Rt[k]!;
    const h = HW[k]!;
    ringEdges.set([p.x - r.x * h, p.z - r.z * h, p.x + r.x * h, p.z + r.z * h], i * 4);
  }
  group.userData.ringEdges = ringEdges;
  const centers: number[][] = [];
  const nC = 384;
  for (let i = 0; i < nC; i++) {
    const t = i / nC;
    const p = curve.getPointAt(t);
    const tn = curve.getTangentAt(t).normalize();
    centers.push([p.x, p.y, p.z, tn.x, tn.y, tn.z, hwAt(t)]);
  }
  group.userData.roadMode = "strips";
  group.userData.kenneyPlace = "strips";
  group.userData.kenneyMerged = true;
  group.userData.uvBaked = true;
  group.userData.roadStrips = {
    rings: N + 1,
    stepM: L / N,
    lapLength: L,
    curbWidthM: CW,
    centerWidthM: CL,
    liftM: LIFT,
    halfWidthRange: [Math.min(...HW), Math.max(...HW)],
    uvRepeatM: { surfaceAlong: uLapSurf, center: uLapCenter, curbL: uL, curbR: uR },
    sizes,
  };
  group.userData.centers = centers;
  if (packHoles.length) {
    const vp: number[] = [];
    const vi: number[] = [];
    for (const h of packHoles) {
      frameAt(h.t0, fr);
      const ax = fr.pos.x, ay = fr.pos.y, az = fr.pos.z;
      const arx = fr.right.x, arz = fr.right.z;
      frameAt(h.t1, fr);
      const y = Math.min(ay, fr.pos.y) - 4;
      const w = 17.6;
      const b = vp.length / 3;
      vp.push(
        ax - arx * w, y, az - arz * w,
        ax + arx * w, y, az + arz * w,
        fr.pos.x + fr.right.x * w, y, fr.pos.z + fr.right.z * w,
        fr.pos.x - fr.right.x * w, y, fr.pos.z - fr.right.z * w,
      );
      vi.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const vg = new THREE.BufferGeometry();
    vg.setAttribute("position", new THREE.Float32BufferAttribute(vp, 3));
    vg.setIndex(vi);
    vg.computeVertexNormals();
    const vm = new THREE.Mesh(vg, new THREE.MeshBasicMaterial({ color: 0x061018, side: THREE.DoubleSide }));
    vm.name = "roadVoid";
    group.add(vm);
  }
  group.userData.roadMaterials = group.children.map((c) => (c as THREE.Mesh).material);
  return group;
}

// --- strip textures ---------------------------------------------------------
const themeFromSrc = (src: string | undefined | null): RoadTheme | null => {
  if (!src) return null;
  if (/04_road_highway|highway/i.test(src)) return "highway";
  if (/05_road_olympus|olympus/i.test(src)) return "olympus";
  if (/06_road_neon_belt|neon_belt|belt/i.test(src)) return "belt";
  return null;
};

/** Crop rects (fractions of the 1280×720 04–06 sheets; lanes run along image X). */
const SHEET_CROPS: Record<RoadPart, { x: number; y: number; w: number; h: number; cw: number; ch: number }> = {
  curb: { x: 0, y: 0, w: 0.25, h: 0.135, cw: 512, ch: 128 }, // outer stripe band (top edge = outer)
  surface: { x: 0.02, y: 0.155, w: 0.17, h: 0.3, cw: 512, ch: 512 }, // plain asphalt between band and dash
  center: { x: 0, y: 0.468, w: 0.1, h: 0.064, cw: 256, ch: 32 }, // one dash period
};

const texCache = new Map<string, THREE.Texture>();
const loaderTex = new THREE.TextureLoader();

const prepTex = (t: THREE.Texture) => {
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; // clamped to the GPU max by three
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
};

function cropFromSheet(sheet: THREE.Texture, part: RoadPart): THREE.Texture | null {
  const img = sheet.image as (CanvasImageSource & { width: number; height: number; src?: string }) | undefined;
  if (!img || !img.width) return null;
  const key = `crop:${img.src ?? sheet.uuid}:${part}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const c = SHEET_CROPS[part];
  const cv = document.createElement("canvas");
  cv.width = c.cw;
  cv.height = c.ch;
  const ctx = cv.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(img, c.x * img.width, c.y * img.height, c.w * img.width, c.h * img.height, 0, 0, c.cw, c.ch);
  const t = prepTex(new THREE.CanvasTexture(cv));
  t.userData.sourceUrl = img.src ?? null;
  texCache.set(key, t);
  return t;
}

function loadSplit(url: string): Promise<THREE.Texture | null> {
  const hit = texCache.get(url);
  if (hit) return Promise.resolve(hit);
  return new Promise((resolve) => {
    loaderTex.load(
      url,
      (t) => {
        prepTex(t);
        t.userData.sourceUrl = url;
        texCache.set(url, t);
        resolve(t);
      },
      undefined,
      () => resolve(null),
    );
  });
}

let applyGen = 0;
/**
 * Theme the 3 strip materials. Prefers Spike Art's split PNGs (only if they exist
 * on disk — no 404 probes), else crops the passed 04–06 sheet, else flat colours.
 * Texture repeat = 1 / metre size; geometry UVs are in lap-snapped repeats along
 * (surface/centre/curb) and metres across (surface) or 0..1 across (curb/centre).
 */
export function applyRoadStripTextures(group: THREE.Object3D, sheet: THREE.Texture | null, themeHint?: RoadTheme): void {
  const theme: RoadTheme = themeHint ?? themeFromSrc((sheet?.image as { src?: string } | undefined)?.src) ?? "highway";
  const meshes = {
    surface: group.getObjectByName("roadSurface") as THREE.Mesh | undefined,
    curb: group.getObjectByName("roadCurbs") as THREE.Mesh | undefined,
    center: group.getObjectByName("roadCenter") as THREE.Mesh | undefined,
  };
  const gen = ++applyGen;
  const set = (part: RoadPart, tex: THREE.Texture | null, size: RoadTexSize) => {
    const mesh = meshes[part];
    if (!mesh) return;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (tex) {
      // Geometry U = lap-snapped repeats of the DEFAULT along-size; rescale to this
      // texture's size with an integer repeat count per lap (no seam at t = 0).
      // Across: surface V is in default repeats → ratio; curb/centre V is 0..1 of a fixed width.
      const rs = group.userData.roadStrips as { lapLength: number } | undefined;
      const lap = rs?.lapLength ?? 1;
      const def = ROAD_TEX_DEFAULT_SIZES[part];
      const n0 = Math.max(1, Math.round(lap / def.along));
      const n1 = Math.max(1, Math.round(lap / size.along));
      tex.repeat.set(n1 / n0, part === "surface" ? def.across / size.across : 1);
      tex.needsUpdate = true;
    }
    mat.map = tex;
    mat.color.setHex(tex ? 0xffffff : ROAD_FLAT[theme][part]);
    mat.userData.sourceUrl = (tex?.userData?.sourceUrl as string | undefined) ?? (sheet?.image as { src?: string } | undefined)?.src ?? null;
    mat.userData.roadTheme = theme;
    mat.needsUpdate = true;
  };
  const fromSheet = () => {
    for (const part of ["surface", "curb", "center"] as const) {
      set(part, sheet ? cropFromSheet(sheet, part) : null, ROAD_TEX_DEFAULT_SIZES[part]);
    }
    group.userData.roadTextureSource = sheet ? "sheet-crop" : "flat";
  };
  if (!roadSplitTexturesAvailable(theme)) {
    fromSheet();
    return;
  }
  // Split PNGs exist → show the sheet crop immediately, swap when loaded.
  fromSheet();
  void Promise.all([
    loadSizesJson(),
    loadSplit(splitUrl(theme, "surface")),
    loadSplit(splitUrl(theme, "curb")),
    loadSplit(splitUrl(theme, "center")),
  ]).then(([json, s, c, m]) => {
    if (gen !== applyGen) return;
    const sz = (p: RoadPart) => pickSize(json, theme, p);
    if (s) set("surface", s, sz("surface"));
    if (c) set("curb", c, sz("curb"));
    if (m) set("center", m, sz("center"));
    group.userData.roadTextureSource = "split";
    group.userData.roadTextureSizes = { surface: sz("surface"), curb: sz("curb"), center: sz("center") };
  });
}

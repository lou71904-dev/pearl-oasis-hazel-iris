/**
 * Preview helper — place Kenney Racing Kit (CC0) road GLBs along a closed
 * CatmullRomCurve3. Standalone merge artifact; Unity owns wiring into spike3d.ts.
 *
 * Tile native size (roadStraight): length +X = 1, width |Z| = 1, height ~0.02.
 * Served from /spike/kenney/*.glb
 */
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export const KENNEY_BASE = "/spike/kenney";

/** Native Kenney roadStraight footprint used for scaling. */
export const KENNEY_STRAIGHT = {
  length: 1, // +X
  width: 1, // |Z|
  url: `${KENNEY_BASE}/roadStraight.glb`,
} as const;

export const KENNEY_START_URL = `${KENNEY_BASE}/roadStart.glb`;

export type BuildKenneyTrackOptions = {
  /** Samples around the closed curve (default 48). */
  segments?: number;
  /** Target road width in world units (TubeGeometry radius was ~1.35 → ~2.7 wide). */
  roadWidth?: number;
  /** Straight tile URL (default roadStraight.glb). */
  tileUrl?: string;
  /** Optional start/finish tile at t=0. */
  startUrl?: string | null;
  /** Y lift so asphalt clears ground / décor (default 0). */
  yOffset?: number;
};

function loadGltf(loader: GLTFLoader, url: string): Promise<THREE.Group> {
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (gltf) => resolve(gltf.scene),
      undefined,
      (err) => reject(err ?? new Error(`Failed to load ${url}`)),
    );
  });
}

/** Replace Kenney materials with MeshStandard clones that accept theme .map. */
export function prepareRoadMaterials(root: THREE.Object3D): THREE.MeshStandardMaterial[] {
  const mats: THREE.MeshStandardMaterial[] = [];
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const src = mesh.material;
    const list = Array.isArray(src) ? src : [src];
    const next = list.map((m) => {
      const std = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.72,
        metalness: 0.18,
        map: (m as THREE.MeshStandardMaterial).map ?? null,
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
 * Walk every MeshStandardMaterial under the track group and set theme road map.
 * Use this from spike3d `applyRoadTexture` instead of a single TubeGeometry material.
 */
export function applyKenneyRoadTexture(trackGroup: THREE.Object3D, tex: THREE.Texture | null): void {
  if (tex) {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    // One tile ≈ one UV unit; light repeat looks closer to asphalt sheets 04–06.
    tex.repeat.set(1, 1);
    tex.needsUpdate = true;
  }
  trackGroup.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      if (!std || std.isMeshStandardMaterial !== true) continue;
      std.map = tex;
      std.color.set(tex ? 0xffffff : 0x3a3f4a);
      std.needsUpdate = true;
    }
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
  const segments = options.segments ?? 48;
  const roadWidth = options.roadWidth ?? 2.7;
  const tileUrl = options.tileUrl ?? KENNEY_STRAIGHT.url;
  const startUrl = options.startUrl === undefined ? KENNEY_START_URL : options.startUrl;
  const yOffset = options.yOffset ?? 0;

  const group = new THREE.Group();
  group.name = "kenneyTrack";

  const prototype = await loadGltf(loader, tileUrl);
  prepareRoadMaterials(prototype);

  const widthScale = roadWidth / KENNEY_STRAIGHT.width;
  // Arc length per sample; scale tile length (+X) to cover spacing with slight overlap.
  const totalLen = curve.getLength();
  const step = totalLen / segments;
  const lengthScale = (step / KENNEY_STRAIGHT.length) * 1.05;

  const up = new THREE.Vector3(0, 1, 0);
  const _pos = new THREE.Vector3();
  const _tan = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _look = new THREE.Matrix4();
  // Kenney forward is +X; Three lookAt uses -Z as default forward — build basis manually.
  const _x = new THREE.Vector3();
  const _y = new THREE.Vector3();
  const _z = new THREE.Vector3();

  for (let i = 0; i < segments; i++) {
    const t = i / segments;
    curve.getPointAt(t, _pos);
    curve.getTangentAt(t, _tan).normalize();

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

    const tile = prototype.clone(true);
    // Re-clone materials so theme maps are shared safely but each mesh owns its refs.
    tile.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => m.clone());
      } else if (mesh.material) {
        mesh.material = mesh.material.clone();
      }
    });

    tile.position.copy(_pos);
    tile.position.y += yOffset;
    tile.quaternion.copy(_quat);
    // Center the tile on the sample: native pivot is at corner (0,0,0) with
    // extent +X length and Z in [-width, 0] — offset into local tile space.
    tile.scale.set(lengthScale, 1, widthScale);
    tile.translateX(-0.5 * KENNEY_STRAIGHT.length);
    tile.translateZ(0.5 * KENNEY_STRAIGHT.width);

    tile.name = `kenneyStraight_${i}`;
    group.add(tile);
  }

  if (startUrl) {
    try {
      const start = await loadGltf(loader, startUrl);
      prepareRoadMaterials(start);
      curve.getPointAt(0, _pos);
      curve.getTangentAt(0, _tan).normalize();
      _x.copy(_tan);
      _z.crossVectors(_x, up);
      if (_z.lengthSq() < 1e-6) _z.set(0, 0, 1);
      else _z.normalize();
      _y.crossVectors(_z, _x).normalize();
      _look.makeBasis(_x, _y, _z);
      _quat.setFromRotationMatrix(_look);
      start.position.copy(_pos);
      start.position.y += yOffset;
      start.quaternion.copy(_quat);
      start.scale.set(widthScale, widthScale, widthScale);
      start.name = "kenneyStart";
      group.add(start);
    } catch {
      // Start tile optional — straights alone still form a closed visual loop.
    }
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

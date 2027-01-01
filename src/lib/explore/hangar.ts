/** Loads the baked spacecraft. `near` is the full model; the other is light enough to have twenty on screen. */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
const shelf = new Map<string, Promise<THREE.Group>>();
/** Foil and metal need something to reflect. On the board there is nothing, so they get a faint light of their own. */
const soften = (g: THREE.Object3D) => g.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (!m?.isMeshStandardMaterial) return; m.metalness = Math.min(m.metalness, 0.35); m.roughness = Math.max(m.roughness, 0.45); m.emissive.copy(m.map ? new THREE.Color(0xffffff) : m.color); m.emissiveMap = m.map; m.emissiveIntensity = 0.3; m.side = THREE.DoubleSide; });
export const model = (base: string, file: string, near: boolean): Promise<THREE.Group> => {
  if (near) return loader.loadAsync(`${base}craft/${file}.glb`).then((g) => { g.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.isMeshStandardMaterial) { if (m.map) m.map.anisotropy = 8; m.metalness = Math.min(m.metalness, 0.7); } }); return g.scene; });
  let p = shelf.get(file); if (!p) { shelf.set(file, (p = loader.loadAsync(`${base}craft/${file}-s.glb`).then((g) => { soften(g.scene); return g.scene; }))); p.catch(() => shelf.delete(file)); }
  return p.then((g) => g.clone(true));
};

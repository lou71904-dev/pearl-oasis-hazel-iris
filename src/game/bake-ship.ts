import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const SHIPS = ["dogelon", "elon", "saylor", "vitalik", "cz", "armstrong", "kraken", "robinhood", "crypto"] as const;

export async function bakeShipPng(id: string): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 800;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  renderer.setClearColor(0x000000, 0);
  renderer.setSize(640, 800, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xc8d6ff, 0x24160e, 1.1));
  const key = new THREE.DirectionalLight(0xfff3e0, 1.75);
  key.position.set(2.0, 3.6, 3.4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x88d4ff, 0.9);
  rim.position.set(-2.6, 1.6, -2.0);
  scene.add(rim);
  const kick = new THREE.PointLight(0xff6a32, 1.35, 9);
  kick.position.set(0.15, -0.7, 1.5);
  scene.add(kick);

  const camera = new THREE.PerspectiveCamera(32, 640 / 800, 0.05, 20);
  camera.position.set(0.92, 0.4, 2.4);
  camera.lookAt(0, 0.04, 0);

  const gltf = await new GLTFLoader().loadAsync(`/glb/ship-${id}.glb?v=3`);
  const root = gltf.scene;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.MeshStandardMaterial;
    if (mat) {
      mat.side = THREE.DoubleSide;
      mat.metalness = 0.2;
      mat.roughness = 0.4;
      if (mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
    }
  });
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  root.position.sub(center);
  root.scale.setScalar(1.58 / Math.max(size.y, 0.2));
  scene.add(root);
  renderer.render(scene, camera);
  const url = canvas.toDataURL("image/png");
  renderer.dispose();
  return url;
}

export async function bakeAllShips(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const id of SHIPS) out[id] = await bakeShipPng(id);
  return out;
}

if (typeof window !== "undefined") {
  (window as unknown as { bakeAllShips: typeof bakeAllShips }).bakeAllShips = bakeAllShips;
}

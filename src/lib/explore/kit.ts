/** Dogelon, his rover and his rocket. */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
const PAL = ["#e2321f","#fbf3e4","#d9b050","#c2cad4","#4a464e","#23212a","#7fe4ff","#ffb45a","#8dff9a","#ff86c8","#b98cff","#f6f8fc","#2b1c1c","#5c5860","#8a8f98","#2a2126","#2a2a30","#9fd4ee","#58b8ee","#fff1cf","#8a5a34","#e8d9a8","#3a363c","#ff5a2a","#2f86e8","#f2c230","#1d2f66","#c9ccd6","#d8d0c0","#e9b06a","#fff6e0","#1a1420","#c9a24a","#e6ecf6"];
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const paint = (first = PAL[0]!) => {
  const c = document.createElement("canvas"), n = PAL.length;
  c.width = n; c.height = 64;
  const g = c.getContext("2d")!, im = g.createImageData(n, 64);
  for (let x = 0; x < n; x++) for (let y = 0; y < 64; y++) {
    const v = parseInt((x ? PAL[x]! : first).slice(1), 16), s = 1 - y / 63, rgb = [v >> 16, (v >> 8) & 255, v & 255], o = (y * n + x) * 4;
    for (let k = 0; k < 3; k++) im.data[o + k] = Math.min(255, (rgb[k]! * [0.3, 0.24, 0.42][k]! + [3, 2.5, 7.6][k]!) * (1 - s) + rgb[k]! * s);
    im.data[o + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  return t;
};
const dress = (root: THREE.Object3D, map: THREE.Texture) => root.traverse((o) => {
  const m = o as THREE.Mesh;
  if (!m.isMesh) return;
  const k = (m.material as THREE.Material).name;
  m.material = new THREE.MeshStandardMaterial(k === "glow" ? { map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.9, roughness: 0.4 } : k === "metal" ? { map, metalness: 0.75, roughness: 0.34 } : { map, metalness: 0.06, roughness: 0.4 });
});
export type Craft = { /** a new colour for the bodywork */ paint?: (hex: string) => void; root: THREE.Group; wheels: THREE.Object3D[]; flames: THREE.Object3D[]; lamps: THREE.SpotLight[]; rider?: THREE.Object3D };
const seat = (r: THREE.Object3D, on: THREE.Object3D) => { const c = r.clone(true); on.add(c); };
let rider: Promise<THREE.Object3D> | null = null;
const getRider = (base: string) => (rider ??= loader.loadAsync(base + "kit/rider.glb").then((g) => g.scene));
export async function makeRover(base: string): Promise<Craft> {
  const map = paint(), [b, w, r] = await Promise.all([loader.loadAsync(base + "kit/rover.glb"), loader.loadAsync(base + "kit/rover-wheel.glb"), getRider(base)]);
  dress(b.scene, map); dress(w.scene, map);
  const root = new THREE.Group(), body = new THREE.Group(), wheels: THREE.Object3D[] = [], s = new THREE.Object3D();
  body.add(b.scene);
  s.position.set(0, 0.24, 0.1); body.add(s); seat(r, s);
  for (const x of [-0.52, 0.52]) for (const z of [-0.52, 0.02, 0.56]) { const k = w.scene.clone(true); k.position.set(x, -0.17, z); body.add(k); wheels.push(k); }
  const lamps = [-0.24, 0.24].map((x) => { const l = new THREE.SpotLight(0xfff1d0, 0, 60, 0.5, 0.7, 1.4); l.position.set(x, 0.13, -0.86); l.target.position.set(x * 1.5, -0.4, -6); body.add(l, l.target); return l; });
  // The model's wheels touch the ground 0.36 below its middle.
  body.position.y = 0.365;
  root.add(body); root.scale.setScalar(1.7);
  return { root, wheels, flames: [], lamps, rider: s, paint: (hex) => { const n = paint(hex); map.image = n.image as HTMLCanvasElement; map.needsUpdate = true; n.dispose(); } };
}
export async function makeRocket(base: string): Promise<Craft> {
  const [b, r] = await Promise.all([loader.loadAsync(base + "kit/rocket.glb"), getRider(base)]), root = new THREE.Group(), flames: THREE.Object3D[] = [];
  root.add(b.scene);
  seat(r, b.scene.getObjectByName("riderSeat") ?? b.scene);
  const mat = (c: number, o: number) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false });
  b.scene.updateMatrixWorld(true);
  for (const n of ["thrusterL", "thrusterR", "thrusterL2", "thrusterR2"]) {
    const at = b.scene.getObjectByName(n);
    if (!at) continue;
    const g = new THREE.Group(), geo = new THREE.ConeGeometry(0.1, 1, 14, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    const a = new THREE.Mesh(geo, mat(0xff7a1e, 0.75)), c = new THREE.Mesh(geo, mat(0xfff0c0, 0.9));
    c.scale.set(0.5, 0.5, 0.55); g.add(a, c); at.getWorldPosition(g.position); root.add(g); flames.push(g);
  }
  root.scale.setScalar(1.6);
  return { root, wheels: [], flames, lamps: [] };
}

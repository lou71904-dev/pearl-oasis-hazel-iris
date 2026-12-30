/** Puts a garage build together: loads the parts, paints them and joins them into one light model. Same frame as the other rockets (nose at -Z). */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { type Build, FLAMES, PAINTS } from "./garage";
import { ENGINE_AT, PART_PAL } from "./garageMeta";

/** Normals come packed four bytes apart. Joining parts needs them side by side, as ordinary numbers. */
const plain = (g: THREE.BufferGeometry) => {
  const n = g.getAttribute("normal"), f = new Float32Array(n.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < n.count; i++) v.fromBufferAttribute(n, i).normalize().toArray(f, i * 3);
  g.setAttribute("normal", new THREE.BufferAttribute(f, 3));
  return g;
};
const loader = new GLTFLoader();
type Raw = { kind: string; geo: THREE.BufferGeometry }[];
const cache = new Map<string, Promise<Raw>>();
const part = (id: string) => {
  let p = cache.get(id);
  if (!p) {
    p = loader.loadAsync(`/glb/parts/${id}.glb`).then((g) => {
      const out: Raw = [];
      g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) out.push({ kind: (m.material as THREE.Material).name, geo: plain(m.geometry) }); });
      return out;
    });
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return p;
};
const hexOf = (id: string) => PAINTS.find((p) => p.id === id)?.hex ?? "#e2321f";
/** A strip per colour, dark at the foot. Shadows lean toward blue-violet, the way skylight fills them. */
const palette = (b: Build) => {
  const c = document.createElement("canvas"), n = PART_PAL.length;
  c.width = n;
  c.height = 64;
  const g = c.getContext("2d")!, im = g.createImageData(n, 64);
  for (let x = 0; x < n; x++) {
    const v = parseInt((x === 0 ? hexOf(b.body) : x === 1 ? hexOf(b.trim) : PART_PAL[x]!).slice(1), 16), rgb = [v >> 16, (v >> 8) & 255, v & 255];
    for (let y = 0; y < 64; y++) {
      const s = 1 - y / 63;
      for (let k = 0; k < 3; k++) im.data[(y * n + x) * 4 + k] = Math.min(255, (rgb[k]! * [0.3, 0.24, 0.42][k]! + [3, 2.5, 7.6][k]!) * (1 - s) + rgb[k]! * s);
      im.data[(y * n + x) * 4 + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  // Colours sit side by side, so only blend up and down.
  t.magFilter = THREE.LinearFilter;
  return t;
};
export const flameOf = (b: Build) => FLAMES.find((f) => f.id === b.flame) ?? FLAMES[0]!;
/** Things that turn on their own. */
const SPIN: Record<string, number> = { "topper-prop": 14, "topper-disco": 1.5 };
const POST_Z = 0.56;

export async function assembleRocket(b: Build): Promise<THREE.Group> {
  const ids = [`hull-${b.hull}`, `engine-${b.engine}`, `wings-${b.wings}`, `nose-${b.nose}`, ...(b.topper === "none" ? [] : [`topper-${b.topper}`]), ...(b.topper === "beanie" ? ["topper-prop"] : [])];
  const raws = await Promise.all(ids.map(part));
  const map = palette(b), metalTrim = b.body === "gold";
  const mats: Record<string, THREE.MeshStandardMaterial> = {
    paint: new THREE.MeshStandardMaterial({ name: "paint", map, metalness: metalTrim ? 0.55 : 0.08, roughness: metalTrim ? 0.26 : 0.36 }),
    metal: new THREE.MeshStandardMaterial({ name: "metal", map, metalness: 0.82, roughness: 0.3 }),
    glow: new THREE.MeshStandardMaterial({ name: "glow", map, metalness: 0, roughness: 0.4, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.7 }),
    glass: new THREE.MeshStandardMaterial({ name: "glass", color: new THREE.Color(0.42, 0.68, 0.85), transparent: true, opacity: 0.34, metalness: 0.1, roughness: 0.06, side: THREE.DoubleSide }),
  };
  const root = new THREE.Group();
  root.name = "ownRocket";
  for (const kind of Object.keys(mats)) {
    const list = raws.flatMap((r, i) => (SPIN[ids[i]!] ? [] : r.filter((x) => x.kind === kind).map((x) => x.geo)));
    if (!list.length) continue;
    const m = new THREE.Mesh(mergeGeometries(list), mats[kind]);
    m.name = kind;
    root.add(m);
  }
  raws.forEach((r, i) => {
    const rate = SPIN[ids[i]!];
    if (!rate) return;
    for (const x of r) {
      const m = new THREE.Mesh(x.geo.clone().translate(0, 0, -POST_Z), mats[x.kind]);
      m.name = `${x.kind}Turning`;
      m.position.z = POST_Z;
      // It is only ever watched, so it turns when it is drawn.
      m.onBeforeRender = () => { m.rotation.y = (performance.now() / 1000) * rate; m.updateMatrixWorld(); };
      root.add(m);
    }
  });
  const at = ENGINE_AT[b.engine]!, spots: Record<string, number[]> = { riderSeat: [0, 0.28, 0.1], gripL: [-0.12, 0.42, -0.16], gripR: [0.12, 0.42, -0.16] };
  for (const k of ["thrusterL", "thrusterR", "thrusterL2", "thrusterR2"] as const) if (at[k]) spots[k] = at[k]!;
  for (const [name, p] of Object.entries(spots)) { const o = new THREE.Object3D(); o.name = name; o.position.fromArray(p); root.add(o); }
  root.userData.mouthR = at.mouth;
  root.userData.flame = flameOf(b);
  return root;
}

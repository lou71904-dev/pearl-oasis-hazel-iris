/** Space stations, telescopes and satellites, built from their real shapes. One unit is one metre until they are scaled. */
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const canvas = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, rx = 1, ry = 1) => { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d")!); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; return t; };
let kit: Record<string, THREE.MeshStandardMaterial> | null = null;
const mats = () => {
  if (kit) return kit;
  const cells = (base: string, line: string) => canvas(128, 128, (g) => { g.fillStyle = line; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const q = g.createLinearGradient(i * 32, j * 32, i * 32 + 32, j * 32 + 32); q.addColorStop(0, base); q.addColorStop(1, "#0a0f24"); g.fillStyle = q; g.fillRect(i * 32 + 2, j * 32 + 2, 28, 28); } });
  const skin = canvas(256, 256, (g) => { g.fillStyle = "#e6e4de"; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 90; i++) { const v = 195 + Math.random() * 50; g.fillStyle = `rgba(${v},${v - 2},${v - 8},.45)`; g.fillRect(Math.random() * 256, Math.random() * 256, 20 + Math.random() * 60, 12 + Math.random() * 40); } g.strokeStyle = "#8f8d8699"; g.lineWidth = 1.5; for (let i = 0; i <= 256; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); } }, 2, 2);
  const truss = canvas(64, 64, (g) => { g.clearRect(0, 0, 64, 64); g.strokeStyle = "#d8d6cf"; g.lineWidth = 6; g.strokeRect(0, 0, 64, 64); g.beginPath(); g.moveTo(0, 0); g.lineTo(64, 64); g.moveTo(64, 0); g.lineTo(0, 64); g.stroke(); });
  const fold = canvas(64, 64, (g) => { g.fillStyle = "#f4f4f0"; g.fillRect(0, 0, 64, 64); g.fillStyle = "#b9bcc0"; g.fillRect(0, 0, 64, 4); g.fillRect(0, 32, 64, 2); });
  const foil = canvas(128, 128, (g) => { g.fillStyle = "#c8902f"; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 260; i++) { g.fillStyle = `hsla(${34 + Math.random() * 14},75%,${28 + Math.random() * 45}%,.5)`; g.beginPath(); const x = Math.random() * 128, y = Math.random() * 128; g.moveTo(x, y); g.lineTo(x + Math.random() * 26 - 13, y + Math.random() * 26 - 13); g.lineTo(x + Math.random() * 26 - 13, y + Math.random() * 26 - 13); g.fill(); } });
  // Sunlight bounces off Earth, so nothing up here is ever quite black.
  const m = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.15, emissive: p.map ? 0xffffff : p.color, emissiveMap: p.map ?? null, emissiveIntensity: 0.11, ...p });
  return (kit = { skin: m({ map: skin }), gold: m({ map: cells("#b5762a", "#e2b466"), side: THREE.DoubleSide, metalness: 0.35, roughness: 0.4 }), blue: m({ map: cells("#2346a8", "#aab4cc"), side: THREE.DoubleSide, metalness: 0.4, roughness: 0.32 }), truss: m({ map: truss, alphaTest: 0.4, side: THREE.DoubleSide }), fold: m({ map: fold, side: THREE.DoubleSide, roughness: 0.4 }), foil: m({ map: foil, metalness: 0.75, roughness: 0.34 }), grey: m({ color: 0x8b8f96, metalness: 0.5 }), dark: m({ color: 0x17191d, roughness: 0.4 }), steel: m({ color: 0xd4d8dc, metalness: 0.85, roughness: 0.24 }) });
};
type Part = [mat: string, geo: THREE.BufferGeometry];
const V = THREE.Vector3;
/** Move a shape into place, with its texture repeated to suit its size. */
const put = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, u = 1, v = 1) => { const t = g.attributes.uv!; for (let i = 0; i < t.count; i++) t.setXY(i, t.getX(i) * u, t.getY(i) * v); return g.applyMatrix4(new THREE.Matrix4().compose(new V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V(1, 1, 1))); };
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d), tube = (r: number, l: number, r2 = r) => new THREE.CylinderGeometry(r2, r, l, 24), Q = Math.PI / 2;
const join = (parts: Part[]) => { const m = mats(), g = new THREE.Group(), by = new Map<string, THREE.BufferGeometry[]>(); for (const [k, q] of parts) by.set(k, [...(by.get(k) ?? []), q.index ? q.toNonIndexed() : q]); for (const [k, l] of by) g.add(new THREE.Mesh(mergeGeometries(l)!, m[k])); return g; };
/** A pressurised module lying along z, with its end rings. */
const module = (p: Part[], r: number, l: number, x: number, y: number, z: number, across = false) => { const rx = across ? 0 : Q, rz = across ? Q : 0; p.push(["skin", put(tube(r, l), x, y, z, rx, 0, rz, 3, l / 4)]); for (const s of [-1, 1]) { p.push(["skin", put(tube(s > 0 ? r : r * 0.55, 0.7, s > 0 ? r * 0.55 : r), across ? x - (s * (l + 0.7)) / 2 : x, y, across ? z : z + (s * (l + 0.7)) / 2, rx, 0, rz)]); p.push(["grey", put(new THREE.TorusGeometry(r * 1.01, 0.1, 6, 28), across ? x + (s * l) / 2 : x, y, across ? z : z + (s * l) / 2, 0, across ? Q : 0)]); } };
const capsule = (p: Part[], x: number, y: number, z: number, dir: number, wings = true) => { p.push(["skin", put(tube(1.9, 3.4, 1.3), x, y, z + dir * 1.7, dir * Q)], ["dark", put(tube(1.95, 0.5), x, y, z, Q)], ["skin", put(new THREE.SphereGeometry(1.3, 20, 10, 0, Math.PI * 2, 0, Q), x, y, z + dir * 3.4, dir * Q)], ["grey", put(tube(1.85, 2.6), x, y, z - dir * 1.5, Q)]); if (wings) for (const s of [-1, 1]) p.push(["blue", put(box(4.2, 0.08, 1.4), x + s * 4, y, z - dir * 1.4, 0, 0, 0, 3, 1)]); };

export function makeIss() {
  const p: Part[] = [];
  // The main beam, 109 metres of lattice.
  for (const [y, z, rx] of [[1.6, 0, 0], [-1.6, 0, 0], [0, 1.6, Q], [0, -1.6, Q]] as const) p.push(["truss", put(new THREE.PlaneGeometry(104, 3.2), 0, y * (rx ? 0 : 1), z * (rx ? 1 : 0), rx ? 0 : Q, 0, 0, 32, 1)]);
  for (let x = -48; x <= 48; x += 12) p.push(["foil", put(box(2.4, 2.2, 2.2), x, 0, 0)]);
  // Eight great wings, each two golden blankets either side of a mast.
  for (const x of [-49, -36, 36, 49]) for (const s of [-1, 1]) { const tip = x < 0 ? 0.24 : -0.2; for (const k of [-1, 1]) p.push(["gold", put(box(5.3, 0.05, 33), x + k * 3, Math.sin(tip) * s * 20, s * 20.5, -tip * s, 0, 0, 3, 17)]); p.push(["steel", put(tube(0.22, 35), x, Math.sin(tip) * s * 19, s * 19.5, Q - tip * s)]); p.push(["grey", put(box(12, 0.4, 0.5), x, Math.sin(tip) * s * 37, s * 37)]); }
  // Radiators, folded white panels hanging below the beam.
  for (const x of [-22, -17, -12, 12, 17, 22]) p.push(["fold", put(box(3.4, 22, 0.12), x, -13, -3, 0.12, 0, 0, 1, 8)]);
  // Modules, back to front: Zvezda, Zarya, Unity, Destiny, Harmony, then Columbus and Kibo across.
  module(p, 2.1, 12, 0, -3.8, -27); module(p, 2.05, 11, 0, -3.8, -14); module(p, 2.3, 5, 0, -3.8, -5); module(p, 2.2, 8, 0, -3.8, 3); module(p, 2.2, 6.5, 0, -3.8, 11.5); module(p, 2.25, 6.5, 6.2, -3.8, 12.5, true); module(p, 2.25, 10.5, -8.2, -3.8, 12.5, true); module(p, 2.1, 4, -10.5, 0.4, 12.5, true); module(p, 2, 6, 0, 0.6, -5);
  p.push(["steel", put(box(5, 0.5, 5), -17, -4.4, 12.5)]);
  for (const s of [-1, 1]) p.push(["blue", put(box(10, 0.1, 2.6), s * 7.4, -3.8, -29, 0, 0, 0, 6, 2)]);
  // The robot arm, and three ships in port.
  p.push(["steel", put(tube(0.2, 9), 4, 1.5, 6, 0.5, 0, 0.5)], ["steel", put(tube(0.2, 8), 6, 6.6, 9.5, -0.7, 0, -0.35)]);
  capsule(p, 0, -3.8, 17.5, 1, false); capsule(p, 0, -3.8, -37, -1); capsule(p, 0, -8.5, -14, -1);
  p.push(["dark", put(new THREE.SphereGeometry(1.2, 16, 8, 0, Math.PI * 2, 0, Q), 0, -6.6, -5, Math.PI)]);
  return join(p);
}
export function makeTiangong() {
  const p: Part[] = [];
  module(p, 2.1, 13, 0, 0, 2); module(p, 1.4, 4, 0, 0, -8.4); module(p, 2.1, 14, 11, 0, -9.5, true); module(p, 2.1, 14, -11, 0, -9.5, true); p.push(["skin", put(new THREE.SphereGeometry(1.9, 24, 16), 0, 0, -9.5)]);
  for (const s of [-1, 1]) { p.push(["steel", put(tube(0.25, 6), s * 20.5, 0, -9.5, 0, 0, Q)]); for (const k of [-1, 1]) p.push(["blue", put(box(4.6, 0.06, 25), s * 22.5, 0, -9.5 + k * 14.5, 0, 0, 0.12 * s, 3, 16)]); p.push(["blue", put(box(12, 0.06, 3), s * 9.2, 0, 6, 0, 0, 0, 8, 2)]); }
  capsule(p, 0, 0, -15, -1); capsule(p, 0, 0, 11.5, 1);
  return join(p);
}
export function makeHubble() {
  const p: Part[] = [];
  p.push(["steel", put(tube(1.55, 7.6), 0, 1.6, 0, 0, 0, 0, 4, 4)], ["steel", put(tube(2.15, 4), 0, -4, 0)], ["dark", put(tube(1.4, 0.3), 0, 5.35, 0)], ["steel", put(tube(1.55, 0.12), 0, 6.4, -1.55, -1.25)], ["foil", put(box(1.6, 1.6, 0.7), 0, -4, 2.1)]);
  for (const y of [-2, 1.4, 5.2]) p.push(["grey", put(new THREE.TorusGeometry(y < 0 ? 1.9 : 1.6, 0.09, 6, 32), 0, y, 0, Q)]);
  for (const s of [-1, 1]) { p.push(["blue", put(box(2.6, 7.1, 0.06), s * 4.3, 0.4, 0, 0, 0, 0, 3, 8)], ["steel", put(tube(0.1, 3), s * 2.4, 0.4, 0, 0, 0, Q)], ["steel", put(tube(0.05, 4), 0, 0.5, s * 3, Q)], ["skin", put(new THREE.SphereGeometry(0.65, 16, 8, 0, Math.PI * 2, 0, 1), 0, 0.5, s * 5.4, s * Q)]); }
  return join(p);
}
export function makeStarlink() {
  const p: Part[] = [["steel", put(box(4.1, 0.22, 2.7), 0, 0, 0)], ["dark", put(box(3.7, 0.06, 2.4), 0, -0.14, 0)], ["steel", put(tube(0.12, 1.6), 0, 0.9, 0)]];
  for (const s of [-1, 1]) p.push(["blue", put(box(12.8, 0.05, 4.1), s * 8.8, 0.5, 0, 0, 0, 0, 14, 4)], ["foil", put(box(0.9, 0.2, 0.9), s * 1.2, -0.25, 0.4)]);
  return join(p);
}

/** Thousands of real-orbit specks: the Starlink shells, the navigation satellites further out, and the ring that keeps pace with Earth. */
export function makeSwarm(R: number, phone: boolean) {
  const rows: number[][] = [], n = phone ? 0.5 : 1, add = (count: number, planes: number, inc: number, alt: number, kind: number) => { for (let i = 0; i < count * n; i++) { const k = i % planes; rows.push([(inc * Math.PI) / 180, (k / planes) * Math.PI * 2, (i / (count * n)) * Math.PI * 2 * planes + k * 0.37, alt, kind]); } };
  add(1100, 72, 53, 1.085, 0); add(700, 36, 43, 1.1, 0); add(260, 18, 70, 1.115, 0); add(200, 10, 97.6, 1.12, 1); add(48, 6, 55, 1.95, 2); add(170, 1, 0.4, 2.7, 1);
  const g = new THREE.BufferGeometry(), a = new Float32Array(rows.length * 4), e = new Float32Array(rows.length), z = new Float32Array(rows.length * 3); rows.forEach((r, i) => { a.set([r[0]!, r[1]!, r[2]!, r[3]! * R], i * 4); e[i] = r[4]!; });
  g.setAttribute("position", new THREE.BufferAttribute(z, 3)); g.setAttribute("orb", new THREE.BufferAttribute(a, 4)); g.setAttribute("kind", new THREE.BufferAttribute(e, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, near: { value: 1 }, px: { value: Math.min(devicePixelRatio || 1, 2) }, R: { value: R } }, vertexShader: "attribute vec4 orb; attribute float kind; uniform float t, near, px, R; varying vec3 c; void main(){ float s = .16 * pow(R / orb.w, 1.5), a = orb.z + t * s, ca = cos(a), sa = sin(a), cn = cos(orb.y), sn = sin(orb.y), ci = cos(orb.x), si = sin(orb.x); vec3 p = orb.w * vec3(ca * cn - sa * sn * ci, sa * si, ca * sn + sa * cn * ci); vec4 w = modelMatrix * vec4(p, 1.); float lit = .35 + .65 * smoothstep(-.4, .3, dot(normalize(p), normalize(-modelMatrix[3].xyz))); c = (kind < .5 ? vec3(.80, .92, 1.) : kind < 1.5 ? vec3(1., .80, .5) : vec3(.55, 1., .75)) * lit * near; vec4 q = viewMatrix * w; gl_PointSize = px * clamp(26. / -q.z, 1.2, 3.4); gl_Position = projectionMatrix * q; }", fragmentShader: "varying vec3 c; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(c * smoothstep(1., .25, d), 1.); }" });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.raycast = () => {}; return { pts, tick(t: number, near: number) { m.uniforms.t!.value = t; m.uniforms.near!.value = near; pts.visible = near > 0.03; } };
}

/** A lumpy, cratered rock with a radius of about `r`. */
export function makeRock(r: number, detail = 12, seed = Math.random() * 99) {
  const g = new THREE.IcosahedronGeometry(1, detail), q = g.attributes.position!, v = new V(), pits: [THREE.Vector3, number][] = [];
  for (let i = 0; i < (detail > 5 ? 26 : 5); i++) { const u = Math.sin(seed + i * 12.9898) * 43758.5453, w = Math.sin(seed * 1.7 + i * 78.233) * 24634.6345, a = (u - Math.floor(u)) * 2 - 1, b = (w - Math.floor(w)) * Math.PI * 2, s = Math.sqrt(1 - a * a); pits.push([new V(s * Math.cos(b), a, s * Math.sin(b)), 0.1 + (0.5 * ((i * 7) % 11)) ** 2 / 95 + (i < 2 ? 0.22 : 0)]); }
  const wave = (x: number, y: number, z: number, f: number) => Math.sin(x * f + seed) * Math.cos(y * f * 1.13 + seed * 2) + Math.sin(z * f * 0.93 + seed * 3) * Math.cos(x * f * 1.21 - seed);
  for (let i = 0; i < q.count; i++) {
    v.fromBufferAttribute(q, i);
    let h = 1 + 0.13 * wave(v.x, v.y, v.z, 1.9) + 0.05 * wave(v.y, v.z, v.x, 4.7) + (detail > 5 ? 0.014 * wave(v.z, v.x, v.y, 15) : 0);
    for (const [c, s] of pits) { const d = v.distanceTo(c) / s; if (d < 1.35) h += s * (d < 1 ? -0.34 * (1 - d * d) + 0.07 * d ** 6 : 0.07 * (1 - (d - 1) / 0.35)); }
    v.multiplyScalar(h * r); q.setXYZ(i, v.x * 1.14, v.y * 0.84, v.z * 0.95);
  }
  // Join the seams so the light rolls smoothly over it.
  g.deleteAttribute("normal"); g.deleteAttribute("uv"); const out = mergeVertices(g, r * 1e-3); out.computeVertexNormals(); out.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(out.attributes.position!.count * 2), 2)); return out;
}

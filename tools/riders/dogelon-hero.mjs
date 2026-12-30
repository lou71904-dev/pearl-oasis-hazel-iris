/**
 * Bakes Edwin's Dogelon (github.com/generaledwin/Dogelon2420, used with his permission) into a race pilot:
 * seated, hands on the controls, cut into body, head and two arms so spikeRiders can animate him.
 * node tools/riders/dogelon-hero.mjs <folder with dogelon.glb and the textures' atlas.jpg>
 */
import fs from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { pathToFileURL } from "node:url";
globalThis.self = globalThis;
const dir = process.argv[2];
// Needs meshoptimizer 1.x, installed in the same folder.
const { MeshoptSimplifier } = await import(pathToFileURL(`${dir}/node_modules/meshoptimizer/index.js`).href);
const raw = fs.readFileSync(`${dir}/dogelon.glb`);
const gltf = await new Promise((ok, no) => new GLTFLoader().parse(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length), "", ok, no));
await MeshoptSimplifier.ready;
const root = gltf.scene, B = {};
root.traverse((o) => { if (o.isBone) B[o.name] = o; });
root.updateMatrixWorld(true);
const pos = (o) => o.getWorldPosition(new THREE.Vector3());
/** Turns a bone so the line from it to its child points along dir. */
const aim = (bone, child, dir) => {
  root.updateMatrixWorld(true);
  const q = new THREE.Quaternion().setFromUnitVectors(pos(child).sub(pos(bone)).normalize(), dir.clone().normalize());
  const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion()), world = bone.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(parent.invert().multiply(q.multiply(world)));
  root.updateMatrixWorld(true);
};
B.spine1.rotation.x += 0.10;
B.neck.rotation.x -= 0.10;
for (const s of ["L", "R"]) {
  const k = s === "L" ? 1 : -1;
  aim(B["arm" + s], B["forearm" + s], new THREE.Vector3(0.28 * k, -0.75, 0.6));
  const elbow = pos(B["forearm" + s]);
  aim(B["forearm" + s], B["hand" + s], new THREE.Vector3(0.105 * k, elbow.y - 0.02, elbow.z + 0.2).sub(elbow));
  aim(B["hand" + s], B["finger" + s], new THREE.Vector3(-0.15 * k, -0.25, 1));
}
const ARM = { L: ["armL", "forearmL", "handL", "thumbL", "fingerL"], R: ["armR", "forearmR", "handR", "thumbR", "fingerR"] };
const under = (b, r) => { for (let x = b; x; x = x.parent) if (x === r) return true; return false; };
const LEG = ["thighL", "legL", "footL", "toesL", "thighR", "legR", "footR", "toesR"];
const OFF = new THREE.Vector3(0, -0.585, -0.09);
// Atlas: 1536 x 1024. Body picture left, jacket top right, two flat colours under it.
const uvOf = { body: (u, v) => [u * (2 / 3), v], cloth: (u, v) => [2 / 3 + 0.002 + u * 0.3293, v * 0.498], hair: () => [0.75, 0.75], eye: () => [0.92, 0.75], glint: () => [0.92, 0.95] };
const pieces = { body: [], head: [], armL: [], armR: [] };
root.traverse((m) => {
  if (!m.isSkinnedMesh) return;
  const name = m.material.name, g = m.geometry, P = g.getAttribute("position"), N = g.getAttribute("normal"), U = g.getAttribute("uv"), J = g.getAttribute("skinIndex"), W = g.getAttribute("skinWeight"), bones = m.skeleton.bones;
  m.skeleton.update();
  const n = P.count, out = { p: new Float32Array(n * 3), n: new Float32Array(n * 3), u: new Float32Array(n * 2) };
  const share = (i, test) => { let s = 0; for (let k = 0; k < 4; k++) if (test(bones[J.getComponent(i, k)])) s += W.getComponent(i, k); return s; };
  const tag = new Uint8Array(n), leg = new Uint8Array(n);
  const v = new THREE.Vector3(), w = new THREE.Vector3(), e = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(P, i); m.applyBoneTransform(i, v); v.applyMatrix4(m.matrixWorld);
    e.fromBufferAttribute(P, i).addScaledVector(w.fromBufferAttribute(N, i), 0.001); m.applyBoneTransform(i, e); e.applyMatrix4(m.matrixWorld);
    e.sub(v).normalize(); v.add(OFF);
    out.p.set([-v.x, v.y, -v.z], i * 3); out.n.set([-e.x, e.y, -e.z], i * 3); // our pilots look down -Z
    out.u.set(uvOf[name](U.getX(i), U.getY(i)), i * 2);
    if (share(i, (b) => under(b, B.head)) > 0.5 || name === "hair" || name === "eye" || name === "glint") tag[i] = 1;
    else if (share(i, (b) => ARM.L.includes(b.name)) > 0.5) tag[i] = 2;
    else if (share(i, (b) => ARM.R.includes(b.name)) > 0.5) tag[i] = 3;
    leg[i] = share(i, (b) => LEG.includes(b.name)) > 0.6 ? 1 : 0;
  }
  const ix = g.index.array, lists = [[], [], [], []];
  for (let t = 0; t < ix.length; t += 3) {
    const [a, b, c] = [ix[t], ix[t + 1], ix[t + 2]];
    if (leg[a] + leg[b] + leg[c] > 1) continue;
    const q = [tag[a], tag[b], tag[c]].sort();
    lists[q[1]].push(a, b, c);
  }
  ["body", "head", "armL", "armR"].forEach((k, i) => lists[i].length && pieces[k].push({ name, ...out, i: new Uint32Array(lists[i]) }));
});
// Fur right under the jacket would show through once both are simplified, so it goes.
{
  const cell = new Map(), key = (x, y, z) => `${Math.floor(x / 0.03)},${Math.floor(y / 0.03)},${Math.floor(z / 0.03)}`;
  const cloth = Object.values(pieces).flat().find((m) => m.name === "cloth");
  for (let i = 0; i < cloth.p.length; i += 3) { const k = key(cloth.p[i], cloth.p[i + 1], cloth.p[i + 2]); (cell.get(k) ?? cell.set(k, []).get(k)).push(i); }
  const near = (p, i) => {
    const [x, y, z] = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const q of cell.get(key(x + a * 0.03, y + b * 0.03, z + c * 0.03)) ?? []) if (Math.hypot(cloth.p[q] - x, cloth.p[q + 1] - y, cloth.p[q + 2] - z) < 0.03) return true;
    return false;
  };
  for (const k of ["body", "armL", "armR"]) for (const m of pieces[k]) if (m.name === "body") {
    const hide = new Map(), test = (i) => hide.get(i) ?? hide.set(i, near(m.p, i)).get(i), keep = [];
    for (let t = 0; t < m.i.length; t += 3) if (!(test(m.i[t]) && test(m.i[t + 1]) && test(m.i[t + 2]))) keep.push(m.i[t], m.i[t + 1], m.i[t + 2]);
    m.i = new Uint32Array(keep);
  }
}
// The model's right is our left once it faces the other way.
[pieces.armL, pieces.armR] = [pieces.armR, pieces.armL];
const pivot = {};
for (const [k, b] of [["head", B.neck], ["armL", B.armR], ["armR", B.armL]]) { const p = pos(b).add(OFF); pivot[k] = [-p.x, p.y, -p.z]; }
pivot.body = [0, 0, 0];
const weld = (m) => {
  const map = new Map(), remap = new Uint32Array(m.p.length / 3), keep = [];
  for (let i = 0; i < remap.length; i++) { const k = `${Math.round(m.p[i * 3] * 5e3)},${Math.round(m.p[i * 3 + 1] * 5e3)},${Math.round(m.p[i * 3 + 2] * 5e3)}`; let j = map.get(k); if (j === undefined) { map.set(k, (j = i)); } remap[i] = j; }
  void keep;
  return remap;
};
const build = (goal, file) => {
  const chunks = [], views = [], accessors = [], meshes = [], nodes = [];
  let size = 0;
  const put = (arr, target) => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength); const pad = (4 - (b.length % 4)) % 4; views.push({ buffer: 0, byteOffset: size, byteLength: b.length, ...(target ? { target } : {}) }); chunks.push(b, Buffer.alloc(pad)); size += b.length + pad; return views.length - 1; };
  let tris = 0;
  for (const [k, list] of Object.entries(pieces)) {
    const P = [], N = [], U = [], I = [];
    for (const m of list) {
      const want = goal[m.name === "hair" ? "hair" : m.name === "cloth" ? "cloth" : m.name === "body" ? "skin" : "eye"];
      let idx = m.i;
      if (want < 1) {
        // Hair is thousands of separate locks, which only thin out if the simplifier may merge across gaps.
        if (m.name === "hair") { const r = weld(m), w = new Uint32Array(idx.map((i) => r[i])); idx = MeshoptSimplifier.simplifySloppy(w, m.p, 3, null, Math.floor(idx.length * want / 3) * 3, 1)[0]; }
        else idx = MeshoptSimplifier.simplifyWithAttributes(idx, m.p, 3, m.u, 2, [0.6, 0.6], null, Math.floor(idx.length * want / 3) * 3, 0.08)[0];
      }
      const map = new Map();
      for (const i of idx) {
        let j = map.get(i);
        if (j === undefined) { j = P.length / 3; map.set(i, j); P.push(m.p[i * 3] - pivot[k][0], m.p[i * 3 + 1] - pivot[k][1], m.p[i * 3 + 2] - pivot[k][2]); N.push(m.n[i * 3], m.n[i * 3 + 1], m.n[i * 3 + 2]); U.push(m.u[i * 2], m.u[i * 2 + 1]); }
        I.push(j);
      }
    }
    tris += I.length / 3;
    const count = P.length / 3, min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    for (let i = 0; i < P.length; i++) { min[i % 3] = Math.min(min[i % 3], P[i]); max[i % 3] = Math.max(max[i % 3], P[i]); }
    const a = accessors.length;
    accessors.push({ bufferView: put(new Float32Array(P), 34962), componentType: 5126, count, type: "VEC3", min, max }, { bufferView: put(new Float32Array(N), 34962), componentType: 5126, count, type: "VEC3" }, { bufferView: put(new Float32Array(U), 34962), componentType: 5126, count, type: "VEC2" }, { bufferView: put(count > 65535 ? new Uint32Array(I) : new Uint16Array(I), 34963), componentType: count > 65535 ? 5125 : 5123, count: I.length, type: "SCALAR" });
    meshes.push({ primitives: [{ attributes: { POSITION: a, NORMAL: a + 1, TEXCOORD_0: a + 2 }, indices: a + 3, material: 0 }] });
    nodes.push({ name: k, mesh: meshes.length - 1, translation: pivot[k] });
    console.log(file, k, I.length / 3, min.map((x) => x.toFixed(2)), max.map((x) => x.toFixed(2)), pivot[k].map((x) => +x.toFixed(3)));
  }
  const img = put(fs.readFileSync(`${dir}/${goal.atlas}`));
  const json = Buffer.from(JSON.stringify({ asset: { version: "2.0", generator: "dogelon-hero.mjs", copyright: "Dogelon model by generaledwin" }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, accessors, bufferViews: views, buffers: [{ byteLength: size }], images: [{ bufferView: img, mimeType: "image/jpeg" }], samplers: [{ magFilter: 9729, minFilter: 9987 }], textures: [{ source: 0, sampler: 0 }], materials: [{ name: "rider", pbrMetallicRoughness: { baseColorTexture: { index: 0 }, roughnessFactor: 0.62, metallicFactor: 0 }, doubleSided: true }] }));
  const jp = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]), bin = Buffer.concat(chunks);
  const head = Buffer.alloc(20), bh = Buffer.alloc(8);
  head.write("glTF", 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + jp.length + bin.length, 8); head.writeUInt32LE(jp.length, 12); head.write("JSON", 16);
  bh.writeUInt32LE(bin.length, 0); bh.write("BIN\0", 4);
  fs.writeFileSync(file, Buffer.concat([head, jp, bh, bin]));
  console.log(file, "tris", tris, (28 + jp.length + bin.length) / 1e3, "KB");
};
build({ hair: 0.13, cloth: 0.3, skin: 0.32, eye: 1, atlas: "atlas.jpg" }, "public/glb/rider-hero.glb");
build({ hair: 0.03, cloth: 0.08, skin: 0.1, eye: 0.4, atlas: "atlas-lite.jpg" }, "public/glb/rider-hero-lite.glb");

/**
 * Draws less without looking different. Big things that run round the whole track are cut into sections, so the ones behind you
 * are skipped. Far things swap to a lighter shape made from the same points. Nothing moves and no material changes.
 */
import * as THREE from "three";
import { MeshoptSimplifier } from "meshoptimizer/meshopt_simplifier.module.js";

type Part = { mesh: THREE.Mesh; at: THREE.Vector3 | null; r: number; geo: THREE.BufferGeometry[]; now: number; /** smallest worth drawing */ tiny: number };
export type Lod = { update: (cam: THREE.Camera, far: number) => void; dispose: () => void; stats: { sections: number; lighter: number } };
const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : (g.attributes.position?.count ?? 0)) / 3;
const points = (g: THREE.BufferGeometry) => { const p = g.attributes.position!, o = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { o[i * 3] = p.getX(i); o[i * 3 + 1] = p.getY(i); o[i * 3 + 2] = p.getZ(i); } return o; };
const order = (g: THREE.BufferGeometry) => (g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: g.attributes.position!.count }, (_, i) => i));
/** The same points and colours with a different list of triangles. */
const recut = (g: THREE.BufferGeometry, idx: Uint32Array) => { const o = new THREE.BufferGeometry(); for (const k in g.attributes) o.setAttribute(k, g.attributes[k]!); o.morphAttributes = g.morphAttributes; o.setIndex(new THREE.BufferAttribute(g.attributes.position!.count > 65535 ? idx : Uint16Array.from(idx), 1)); o.boundingSphere = g.boundingSphere?.clone() ?? null; o.userData = g.userData; return o; };

/** A lighter copy. Points in the same place count as one, then each corner takes back the colour and shine that faced its way. */
function lighter(g: THREE.BufferGeometry, keep: number, error: number, edge = false): THREE.BufferGeometry | null {
  const pos = points(g), idx = order(g), n = pos.length / 3, first = new Uint32Array(n), next = new Int32Array(n).fill(-1), tail = new Uint32Array(n), seen = new Map<string, number>();
  for (let i = 0; i < n; i++) { const k = `${Math.round(pos[i * 3]! * 2000)},${Math.round(pos[i * 3 + 1]! * 2000)},${Math.round(pos[i * 3 + 2]! * 2000)}`, f = seen.get(k); if (f === undefined) { seen.set(k, i); first[i] = tail[i] = i; } else { first[i] = f; next[tail[f]!] = i; tail[f] = i; } }
  const weld: number[] = [];
  for (let i = 0; i < idx.length; i += 3) { const a = first[idx[i]!]!, b = first[idx[i + 1]!]!, c = first[idx[i + 2]!]!; if (a !== b && b !== c && a !== c) weld.push(a, b, c); }
  if (weld.length < 60) return null;
  // Only the distinct points go in: spare copies would each be taken for a seam and pinned in place.
  const slot = new Map<number, number>(), back: number[] = [], short = Uint32Array.from(weld, (v) => { let k = slot.get(v); if (k === undefined) { slot.set(v, (k = back.length)); back.push(v); } return k; }), slim = new Float32Array(back.length * 3);
  back.forEach((v, i) => slim.set(pos.subarray(v * 3, v * 3 + 3), i * 3));
  const [cutDown] = MeshoptSimplifier.simplify(short, slim, 3, Math.max(24, Math.floor((weld.length * keep) / 3) * 3), error, edge ? ["LockBorder"] : undefined), out = cutDown.map((k) => back[k]!);
  if (out.length > idx.length * 0.82 || out.length < 12) return null;
  const nor = g.attributes.normal;
  if (nor && seen.size < n) for (let i = 0; i < out.length; i += 3) {
    const [a, b, c] = [out[i]! * 3, out[i + 1]! * 3, out[i + 2]! * 3], ux = pos[b]! - pos[a]!, uy = pos[b + 1]! - pos[a + 1]!, uz = pos[b + 2]! - pos[a + 2]!, vx = pos[c]! - pos[a]!, vy = pos[c + 1]! - pos[a + 1]!, vz = pos[c + 2]! - pos[a + 2]!;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (let k = 0; k < 3; k++) { let best = out[i + k]!, bd = -Infinity; for (let v = out[i + k]!; v >= 0; v = next[v]!) { const d = nor.getX(v) * x + nor.getY(v) * y + nor.getZ(v) * z; if (d > bd) { bd = d; best = v; } } out[i + k] = best; }
  }
  return recut(g, out);
}

/** Meshes whose shape or place is rewritten while racing keep out of it. */
const live = (m: THREE.Mesh) => m.userData.noLod || (m as THREE.InstancedMesh).instanceMatrix?.usage === THREE.DynamicDrawUsage || Object.values(m.geometry.attributes).some((a) => (a as THREE.BufferAttribute).usage === THREE.DynamicDrawUsage) || Object.keys(m.geometry.morphAttributes).length > 0;

export async function lightenScene(scene: THREE.Scene, o: { static: (THREE.Object3D | undefined | null)[]; rivals: THREE.Object3D[]; spinners?: THREE.Object3D | null; pause: () => Promise<void> }): Promise<Lod> {
  await MeshoptSimplifier.ready;
  const parts: Part[] = [], made: { dispose: () => void }[] = [], memo = new Map<THREE.BufferGeometry, THREE.BufferGeometry[]>(), stats = { sections: 0, lighter: 0 };
  let spent = performance.now();
  const breathe = async () => { if (performance.now() - spent > 40) { await o.pause(); spent = performance.now(); } };
  const steps = (g: THREE.BufferGeometry, edge = false) => {
    let l = memo.get(g);
    if (l) return l;
    l = [g];
    if (tris(g) > 60) for (const [k, e] of [[0.3, 0.02], [0.08, 0.07]] as const) { const s = lighter(g, k, e, edge); if (s && tris(s) < tris(l[l.length - 1]!) * 0.8) { l.push(s); made.push(s); stats.lighter++; } }
    memo.set(g, l); return l;
  };
  const child = (from: THREE.Mesh, mesh: THREE.Mesh) => {
    mesh.name = `${from.name}~`; mesh.castShadow = from.castShadow; mesh.receiveShadow = from.receiveShadow; mesh.renderOrder = from.renderOrder; mesh.customDepthMaterial = from.customDepthMaterial;
    mesh.matrixAutoUpdate = false; mesh.userData = { ...from.userData }; from.add(mesh); stats.sections++;
  };
  const S = new THREE.Vector3(), M = new THREE.Matrix4();

  /** Copies of one thing, dotted round the track: put neighbours together. */
  const split = (im: THREE.InstancedMesh) => {
    const g = im.geometry, cells = new Map<string, number[]>(), n = im.count, big = tris(g) * n;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const cell = big > 60000 ? 130 : 320;
    for (let i = 0; i < n; i++) { im.getMatrixAt(i, M); const k = `${Math.floor(M.elements[12]! / cell)},${Math.floor(M.elements[14]! / cell)}`; const c = cells.get(k); if (c) c.push(i); else cells.set(k, [i]); }
    const levels = steps(g), own = Object.keys(g.attributes).filter((k) => (g.attributes[k] as THREE.InstancedBufferAttribute).isInstancedBufferAttribute);
    for (const list of cells.values()) {
      const geo = levels.map((l) => { if (!own.length) return l; const c = recut(l, order(l)); for (const k of own) { const a = g.attributes[k] as THREE.InstancedBufferAttribute, d = new Float32Array(list.length * a.itemSize); list.forEach((v, i) => { for (let q = 0; q < a.itemSize; q++) d[i * a.itemSize + q] = a.array[v * a.itemSize + q]!; }); c.setAttribute(k, new THREE.InstancedBufferAttribute(d, a.itemSize)); } made.push(c); return c; });
      const m = new THREE.InstancedMesh(geo[0]!, im.material, list.length); let top = 0;
      list.forEach((v, i) => { im.getMatrixAt(v, M); m.setMatrixAt(i, M); top = Math.max(top, M.getMaxScaleOnAxis()); if (im.instanceColor) { m.instanceColor ??= new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3); for (let q = 0; q < 3; q++) m.instanceColor.array[i * 3 + q] = im.instanceColor.array[v * 3 + q]!; } });
      m.computeBoundingSphere(); child(im, m); made.push(m);
      const b = m.boundingSphere!;
      // Room for things that sway or cheer inside their own shader.
      b.radius += 2;
      parts.push({ mesh: m, at: b.center.clone().applyMatrix4(im.matrixWorld), r: b.radius * im.matrixWorld.getMaxScaleOnAxis(), geo, now: 0, tiny: g.boundingSphere!.radius * top });
    }
    im.layers.disableAll();
  };
  /** One big thing: cut it into squares. */
  const cut = (mesh: THREE.Mesh) => {
    const g = mesh.geometry, pos = points(g), idx = order(g), box = new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute), size = box.getSize(S), way = mesh.matrixWorld.getMaxScaleOnAxis(), cell = Math.max(130 / way, Math.sqrt((size.x * size.z * 8000) / (idx.length / 3))), cells = new Map<number, number[]>();
    if (Math.max(size.x, size.z) < cell * 1.5) return false;
    for (let i = 0; i < idx.length; i += 3) { const a = idx[i]! * 3, b = idx[i + 1]! * 3, c = idx[i + 2]! * 3, k = Math.floor(((pos[a]! + pos[b]! + pos[c]!) / 3 - box.min.x) / cell) * 1000 + Math.floor(((pos[a + 2]! + pos[b + 2]! + pos[c + 2]!) / 3 - box.min.z) / cell); let l = cells.get(k); if (!l) cells.set(k, (l = [])); l.push(idx[i]!, idx[i + 1]!, idx[i + 2]!); }
    for (const l of cells.values()) {
      const q = recut(g, Uint32Array.from(l)), b = new THREE.Box3(), v = new THREE.Vector3(); made.push(q);
      for (const i of l) b.expandByPoint(v.set(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!));
      q.boundingSphere = b.getBoundingSphere(new THREE.Sphere()); q.boundingBox = b;
      const m = new THREE.Mesh(q, mesh.material); child(mesh, m);
      const light = l.length > 1500 ? lighter(q, 0.3, 0.004, true) : null; if (light) { light.boundingSphere = q.boundingSphere; made.push(light); stats.lighter++; }
      parts.push({ mesh: m, at: q.boundingSphere.center.clone().applyMatrix4(mesh.matrixWorld), r: q.boundingSphere.radius * way, geo: light ? [q, q, light] : [q], now: 0, tiny: 1e9 });
    }
    mesh.layers.disableAll(); return true;
  };

  /** One thing in one place. */
  const whole = (m: THREE.Mesh) => {
    const geo = steps(m.geometry); if (geo.length < 2) return;
    if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
    const b = m.geometry.boundingSphere!; for (const g of geo) g.boundingSphere = b;
    parts.push({ mesh: m, at: b.center.clone().applyMatrix4(m.matrixWorld), r: b.radius * m.matrixWorld.getMaxScaleOnAxis(), geo, now: 0, tiny: 1e9 });
  };

  scene.updateMatrixWorld(true);
  for (const root of o.static) {
    if (!root) continue;
    const list: THREE.Mesh[] = [];
    root.traverse((x) => { const m = x as THREE.Mesh; if (m.isMesh && m.geometry?.attributes.position && !live(m) && !m.name.endsWith("~")) list.push(m); });
    for (const m of list) {
      const im = m as THREE.InstancedMesh, n = im.isInstancedMesh ? im.count : 1, t = tris(m.geometry) * n;
      if (t < (im.isInstancedMesh ? 30000 : 12000) || (im.isInstancedMesh && !m.frustumCulled && !m.userData.still)) continue;
      if (im.isInstancedMesh) split(im); else if (!cut(m) && t > 1500) whole(m);
      await breathe();
    }
  }
  for (const root of o.rivals) {
    const list: THREE.Mesh[] = [];
    root.traverse((x) => { const m = x as THREE.Mesh; if (m.isMesh && m.geometry?.attributes.position && !(m as THREE.InstancedMesh).isInstancedMesh && !live(m) && tris(m.geometry) > 200) list.push(m); });
    for (const m of list) { const geo = steps(m.geometry); if (geo.length > 1) parts.push({ mesh: m, at: null, r: 2.5, geo, now: 0, tiny: 1e9 }); await breathe(); }
  }
  // Coins and crates are small and always turning, so one lighter shape does for all of them.
  const spun: [THREE.Mesh, THREE.BufferGeometry][] = [];
  o.spinners?.traverse((x) => { const m = x as THREE.InstancedMesh; if (!m.isInstancedMesh || tris(m.geometry) < 200) return; const s = lighter(m.geometry, tris(m.geometry) > 1500 ? 0.35 : 0.5, 0.012); if (s) { spun.push([m, m.geometry]); m.geometry = s; made.push(s); } });

  const eye = new THREE.Vector3(), at = new THREE.Vector3();
  let turn = 0;
  return {
    stats,
    update: (cam, far) => {
      // A third of them each frame is plenty.
      eye.setFromMatrixPosition(cam.matrixWorld); turn = (turn + 1) % 3;
      for (let i = turn; i < parts.length; i += 3) {
        const p = parts[i]!, d = Math.max(1, (p.at ?? at.setFromMatrixPosition(p.mesh.matrixWorld)).distanceTo(eye) - (p.at ? p.r : 0));
        const near = p.at ? 65 : 16, k = d * far > near * 3 ? 2 : d * far > near ? 1 : 0;
        // Leave a little slack so it never flips back and forth.
        const w = k < p.now && d * far > (p.now === 2 ? near * 3 : near) * 0.9 ? p.now : k;
        if (w !== p.now) { p.now = w; const g = p.geo[Math.min(w, p.geo.length - 1)]!; if (p.mesh.geometry !== g) p.mesh.geometry = g; }
        if (p.at) p.mesh.visible = p.tiny / d > 0.0016 * far;
      }
    },
    dispose: () => { for (const p of parts) p.mesh.geometry = p.geo[0]!; for (const [m, g] of spun) m.geometry = g; for (const x of made) x.dispose(); parts.length = 0; },
  };
}

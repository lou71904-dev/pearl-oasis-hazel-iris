/**
 * Dev placement audit for the 12 pack courses.
 * Usage: node scripts/placement-audit.mjs [--fix]
 * Flags a prop, landmark, decor piece, or city chunk that overlaps the
 * road + 2 m shoulder, or whose base floats / sinks past the cut
 * (props 0.3 / 0.5 m, city 1 / 3 m). Not a playtest.
 */
import fs from "fs";
import * as THREE from "three";
import { courseFromPack, PACK_THEME_IDS, groundFieldFor } from "./_seat_tmp.mjs";

const BOARD = {
  horizon: "kraken", saturn: "cryptocom", ceres: "ceres", io: "saylor",
  station: "elon", hyperlane: "robinhood", tranquility: "cz", europa: "coinbase",
  vesta: "vesta", comet: "comet", starbridge: "vitalik", valles: "dogelon",
};
const SHOULDER = 2;
const FIX = process.argv.includes("--fix");

const p = new THREE.Vector3();
const tan = new THREE.Vector3();
const corner = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);
const quat = new THREE.Quaternion();

function frameOf(curve, x, z, cache) {
  const L = cache.L;
  const n = cache.n;
  let best = 0;
  let bd = Infinity;
  const xs = cache.xs;
  const zs = cache.zs;
  for (let i = 0; i < n; i++) {
    const d = (xs[i] - x) ** 2 + (zs[i] - z) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  const t = best / n;
  curve.getTangentAt(t, tan);
  const th = Math.hypot(tan.x, tan.z) || 1;
  const rx = -tan.z / th;
  const rz = tan.x / th;
  const lat = (x - xs[best]) * rx + (z - zs[best]) * rz;
  return { t, s: t * L, lat, rx, rz, ry: cache.ys[best], x: xs[best], z: zs[best] };
}

function roadCache(curve) {
  const L = curve.getLength();
  const n = Math.max(700, Math.ceil(L / 2));
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  const zs = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    curve.getPointAt(i / n, p);
    xs[i] = p.x; ys[i] = p.y; zs[i] = p.z;
  }
  return { L, n, xs, ys, zs };
}

function glbJson(file) {
  const buf = fs.readFileSync(file);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const jlen = dv.getUint32(12, true);
  return JSON.parse(buf.toString("utf8", 20, 20 + jlen));
}

const ident = new THREE.Matrix4();
function nodeMatrices(json) {
  const nodes = json.nodes ?? [];
  const scene = json.scenes?.[json.scene ?? 0];
  const out = new Array(nodes.length);
  const local = new THREE.Matrix4();
  const world = new THREE.Matrix4();
  const t = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const walk = (i, parent) => {
    const n = nodes[i];
    if (!n) return;
    if (n.matrix) local.fromArray(n.matrix);
    else {
      t.fromArray(n.translation ?? [0, 0, 0]);
      q.fromArray(n.rotation ?? [0, 0, 0, 1]);
      s.fromArray(n.scale ?? [1, 1, 1]);
      local.compose(t, q, s);
    }
    world.copy(parent).multiply(local);
    out[i] = world.clone();
    for (const c of n.children ?? []) walk(c, world);
  };
  for (const r of scene?.nodes ?? []) walk(r, ident);
  return out;
}

/** Local-space corners of every mesh, in the GLB root frame. */
function localCorners(file) {
  const json = glbJson(file);
  const worlds = nodeMatrices(json);
  const acc = json.accessors ?? [];
  const pts = [];
  const nodes = json.nodes ?? [];
  for (let i = 0; i < nodes.length; i++) {
    const mesh = json.meshes?.[nodes[i].mesh];
    const M = worlds[i];
    if (!mesh || !M) continue;
    for (const prim of mesh.primitives ?? []) {
      const a = acc[prim.attributes?.POSITION];
      if (!a?.min || !a?.max) continue;
      const [x0, y0, z0] = a.min;
      const [x1, y1, z1] = a.max;
      for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
        corner.set(x, y, z).applyMatrix4(M);
        pts.push(corner.x, corner.y, corner.z);
      }
    }
  }
  return pts;
}

const cornerCache = new Map();
function cornersOf(file) {
  const hit = cornerCache.get(file);
  if (hit) return hit;
  const pts = fs.existsSync(file) ? localCorners(file) : [];
  cornerCache.set(file, pts);
  return pts;
}

function worldPts(file, position, yawRad, scale) {
  const src = cornersOf(file);
  quat.setFromAxisAngle(up, yawRad);
  const m = new THREE.Matrix4().compose(new THREE.Vector3(position[0], position[1], position[2]), quat, new THREE.Vector3(scale, scale, scale));
  const out = [];
  for (let i = 0; i < src.length; i += 3) {
    corner.set(src[i], src[i + 1], src[i + 2]).applyMatrix4(m);
    out.push(corner.x, corner.y, corner.z);
  }
  return out;
}

function analyze(curve, field, cache, hwAt, pts, kind, pivot) {
  let minY = Infinity;
  let maxIn = 0;
  let push = null;
  const [px, py, pz] = pivot;
  for (let i = 0; i < pts.length; i += 3) {
    const x = pts[i], y = pts[i + 1], z = pts[i + 2];
    if ((x - px) ** 2 + (z - pz) ** 2 < 12 * 12 && y < minY) minY = y;
    const fr = frameOf(curve, x, z, cache);
    const hw = hwAt(fr.t);
    const inside = hw + SHOULDER - Math.abs(fr.lat);
    const sameDeck = Math.abs(y - fr.ry) < 8;
    if (inside > 0.05 && sameDeck && inside > maxIn) {
      maxIn = inside;
      const side = fr.lat < 0 ? -1 : 1;
      push = { x: fr.rx * side, z: fr.rz * side, inside };
    }
  }
  if (!Number.isFinite(minY)) minY = py;
  const ground = field.heightAt(px, pz);
  const gap = minY - ground;
  const floatLim = kind === "city" ? 1 : 0.3;
  const sinkLim = kind === "city" ? 3 : 0.5;
  const nick = kind === "city" ? 2 : 0;
  const issues = [];
  if (maxIn > nick) issues.push("ON_ROAD");
  if (gap > floatLim) issues.push("FLOATING");
  if (gap < -sinkLim) issues.push("SUNK");
  return { gap, maxIn, push, issues, minY, ground };
}

const hwAtOf = (curve) => curve.userData.halfWidthAt;

const results = {};
for (const theme of PACK_THEME_IDS) {
  const curve = courseFromPack(theme);
  const field = groundFieldFor(curve);
  const cache = roadCache(curve);
  const hwAt = hwAtOf(curve);
  const folder = BOARD[theme];
  const chunkPath = `public/boards/${folder}/city/chunks.json`;
  const propPath = `public/boards/${folder}/placements.json`;
  const chunksDoc = JSON.parse(fs.readFileSync(chunkPath, "utf8"));
  const propsDoc = JSON.parse(fs.readFileSync(propPath, "utf8"));
  const flags = [];
  let moved = 0;

  const seat = (rec, file, kind) => {
    const yaw = THREE.MathUtils.degToRad(rec.rotationYDeg || 0);
    const scale = rec.scale || 1;
    let guard = 0;
    let last = null;
    while (guard < 14) {
      guard++;
      const pts = worldPts(file, rec.position, yaw, scale);
      if (!pts.length) return;
      last = analyze(curve, field, cache, hwAt, pts, kind, rec.position);
      if (!FIX || last.issues.length === 0) break;
      if (last.issues.includes("FLOATING") || last.issues.includes("SUNK")) {
        rec.position[1] += last.ground - last.minY;
      }
      if (last.issues.includes("ON_ROAD") && last.push && last.maxIn < 60) {
        const shift = last.maxIn + 0.6;
        rec.position[0] += last.push.x * shift;
        rec.position[2] += last.push.z * shift;
      } else if (last.issues.includes("ON_ROAD")) {
        break;
      }
      moved++;
    }
    if (last?.issues.length) flags.push({ name: rec.name || file.split("/").pop(), kind, ...last, issues: last.issues.slice() });
  };

  for (const c of chunksDoc.chunks) {
    c.name = c.name || c.file;
    seat(c, `public/boards/${folder}/city/${c.file}`, "city");
  }
  for (const prop of propsDoc.props ?? []) {
    seat(prop, `public/boards/${folder}/${prop.file}`, "prop");
  }
  if (FIX && moved) {
    fs.writeFileSync(chunkPath, JSON.stringify(chunksDoc, null, 1) + "\n");
    fs.writeFileSync(propPath, JSON.stringify(propsDoc, null, 1) + "\n");
  }
  results[theme] = { flags, moved };
  const counts = { ON_ROAD: 0, FLOATING: 0, SUNK: 0 };
  for (const f of flags) for (const i of f.issues) counts[i]++;
  console.log(`${theme} flags ${flags.length} road ${counts.ON_ROAD} float ${counts.FLOATING} sunk ${counts.SUNK}${FIX ? ` moved ${moved}` : ""}`);
  for (const f of flags.slice(0, 12)) {
    console.log(`  ${f.kind} ${f.name} ${f.issues.join("+")} gap ${f.gap.toFixed(2)} in ${f.maxIn.toFixed(1)}`);
  }
}

const all = Object.values(results).reduce((n, r) => n + r.flags.length, 0);
console.log(FIX ? `FIXED remaining ${all}` : `TOTAL ${all}`);

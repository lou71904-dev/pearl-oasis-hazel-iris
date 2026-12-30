/** Thins the garage parts and writes them as game files. node pack-parts.mjs <dir from parts.py> <meshoptimizer dir> <out dir> <meta.ts> */
import fs from "node:fs";
import { pathToFileURL } from "node:url";
const [, , dir, opt, out, metaOut] = process.argv;
const { MeshoptSimplifier: S } = await import(pathToFileURL(`${opt}/index.js`).href);
await S.ready;
fs.mkdirSync(out, { recursive: true });
const KINDS = ["paint", "metal", "glow", "glass"], at = {};
let pal = [], total = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
  const id = f.slice(0, -5), head = JSON.parse(fs.readFileSync(`${dir}/${f}`)), raw = fs.readFileSync(`${dir}/${id}.bin`);
  const get = (k, T) => new T(raw.buffer.slice(raw.byteOffset + head[k][0], raw.byteOffset + head[k][0] + head[k][1] * T.BYTES_PER_ELEMENT));
  const P8 = get("pal", Uint8Array), n = P8.length / 3;
  pal = Array.from({ length: n }, (_, i) => "#" + [...P8.slice(i * 3, i * 3 + 3)].map((x) => x.toString(16).padStart(2, "0")).join(""));
  const chunks = [], views = [], acc = [], meshes = [], nodes = [], materials = [];
  let size = 0, tris = 0;
  const put = (a, target) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = (4 - (b.length % 4)) % 4; views.push({ buffer: 0, byteOffset: size, byteLength: b.length, target }); chunks.push(b, Buffer.alloc(pad)); size += b.length + pad; return views.length - 1; };
  for (const k of KINDS) {
    if (!head[`${k}_v`]) continue;
    const v = get(`${k}_v`, Float32Array), nr = get(`${k}_n`, Float32Array), u = get(`${k}_u`, Float32Array), t = get(`${k}_t`, Uint32Array), part = get(`${k}_p`, Uint32Array), groups = new Map();
    for (let i = 0; i < part.length; i++) (groups.get(part[i]) ?? groups.set(part[i], []).get(part[i])).push(t[i * 3], t[i * 3 + 1], t[i * 3 + 2]);
    const P = [], N = [], U = [], I = [], map = new Map();
    for (const [g, list] of groups) {
      const [idx] = S.simplifyWithAttributes(new Uint32Array(list), v, 3, new Float32Array(nr), 3, [0.5, 0.5, 0.5], null, 48, g % 2 ? 0.004 : 0.0034, ["ErrorAbsolute", "Prune"]);
      for (const i of idx) {
        let j = map.get(i);
        if (j === undefined) { j = P.length / 3; map.set(i, j); P.push(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]); N.push(...[0, 1, 2].map((q) => Math.round(Math.max(-1, Math.min(1, nr[i * 3 + q])) * 127)), 0); U.push((u[i * 2] + 0.5) / n, 1 - (0.02 + 0.96 * u[i * 2 + 1])); }
        I.push(j);
      }
    }
    tris += I.length / 3;
    const count = P.length / 3, min = [9, 9, 9], max = [-9, -9, -9];
    for (let i = 0; i < P.length; i++) { min[i % 3] = Math.min(min[i % 3], P[i]); max[i % 3] = Math.max(max[i % 3], P[i]); }
    const a = acc.length;
    acc.push({ bufferView: put(new Float32Array(P), 34962), componentType: 5126, count, type: "VEC3", min, max }, { bufferView: put(new Int8Array(N), 34962), componentType: 5120, normalized: true, count, type: "VEC3" }, { bufferView: put(new Float32Array(U), 34962), componentType: 5126, count, type: "VEC2" }, { bufferView: put(count > 65535 ? new Uint32Array(I) : new Uint16Array(I), 34963), componentType: count > 65535 ? 5125 : 5123, count: I.length, type: "SCALAR" });
    views[acc[a + 1].bufferView].byteStride = 4;
    materials.push({ name: k });
    meshes.push({ primitives: [{ attributes: { POSITION: a, NORMAL: a + 1, TEXCOORD_0: a + 2 }, indices: a + 3, material: materials.length - 1 }] });
    nodes.push({ name: k, mesh: meshes.length - 1 });
  }
  if (id.startsWith("engine")) at[id.slice(7)] = Object.fromEntries(Object.entries(head.meta.at).filter(([k]) => k.startsWith("thruster")).map(([k, p]) => [k, p.map((x) => +x.toFixed(3))]).concat([["mouth", head.meta.mouth]]));
  nodes.push({ name: id, children: nodes.map((_, i) => i) });
  const j = Buffer.from(JSON.stringify({ asset: { version: "2.0", generator: "tools/pilots/parts" }, scene: 0, scenes: [{ nodes: [nodes.length - 1] }], nodes, meshes, accessors: acc, bufferViews: views, buffers: [{ byteLength: size }], materials }));
  const jp = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 32)]), bin = Buffer.concat(chunks), h = Buffer.alloc(20), b = Buffer.alloc(8);
  h.write("glTF", 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + jp.length + bin.length, 8); h.writeUInt32LE(jp.length, 12); h.write("JSON", 16); b.writeUInt32LE(bin.length, 0); b.write("BIN\0", 4);
  fs.writeFileSync(`${out}/${id}.glb`, Buffer.concat([h, jp, b, bin]));
  total += jp.length + bin.length;
  process.stdout.write(`${id} ${tris} ${Math.round((jp.length + bin.length) / 1e3)}KB; `);
}
fs.writeFileSync(metaOut, `/** Written by tools/pilots/pack-parts.mjs. The shared palette (first two are the player's colours) and where each engine's flames start. */\nexport const PART_PAL: readonly string[] = ${JSON.stringify(pal)};\nexport const ENGINE_AT: Record<string, { thrusterL: number[]; thrusterR: number[]; thrusterL2?: number[]; thrusterR2?: number[]; mouth: number }> = ${JSON.stringify(at)};\n`);
console.log(`\n${Math.round(total / 1e3)} KB in all`);

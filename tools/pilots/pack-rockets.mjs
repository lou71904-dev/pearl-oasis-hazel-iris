/** Thins the modelled rockets and writes them as game files. node pack-rockets.mjs <dir from rockets.py> <meshoptimizer dir> <out dir> */
import fs from "node:fs";
import { pathToFileURL } from "node:url";
const [, , dir, opt, out] = process.argv;
const { MeshoptSimplifier: S } = await import(pathToFileURL(`${opt}/index.js`).href);
await S.ready;
const MAT = {
  paint: { name: "paint", pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0.08, roughnessFactor: 0.36 } },
  metal: { name: "metal", pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0.82, roughnessFactor: 0.3 } },
  glow: { name: "glow", pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.4 }, emissiveTexture: { index: 0 }, emissiveFactor: [1, 1, 1], extensions: { KHR_materials_emissive_strength: { emissiveStrength: 0.7 } } },
  glass: { name: "glass", pbrMetallicRoughness: { baseColorFactor: [0.42, 0.68, 0.85, 0.34], metallicFactor: 0.1, roughnessFactor: 0.06 }, alphaMode: "BLEND", doubleSided: true },
};
const table = {};
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
  const id = f.slice(0, -5), head = JSON.parse(fs.readFileSync(`${dir}/${f}`)), raw = fs.readFileSync(`${dir}/${id}.bin`), meta = head.meta;
  const get = (k, T) => new T(raw.buffer.slice(raw.byteOffset + head[k][0], raw.byteOffset + head[k][0] + head[k][1] * T.BYTES_PER_ELEMENT));
  const colours = head.pal[1] / 3, img = fs.readFileSync(`${dir}/${id}.jpg`);
  for (const [suffix, err] of [["", 0.0016], ["-lite", 0.0065]]) {
    const chunks = [], views = [], acc = [], meshes = [], nodes = [], materials = [];
    let size = 0, tris = 0;
    const put = (a, target) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = (4 - (b.length % 4)) % 4; views.push({ buffer: 0, byteOffset: size, byteLength: b.length, ...(target ? { target } : {}) }); chunks.push(b, Buffer.alloc(pad)); size += b.length + pad; return views.length - 1; };
    for (const k of Object.keys(MAT)) {
      if (!head[`${k}_v`]) continue;
      const v = get(`${k}_v`, Float32Array), n = get(`${k}_n`, Float32Array), u = get(`${k}_u`, Float32Array), t = get(`${k}_t`, Uint32Array), part = get(`${k}_p`, Uint32Array);
      const groups = new Map();
      for (let i = 0; i < part.length; i++) { if (suffix && part[i] % 2) continue; (groups.get(part[i]) ?? groups.set(part[i], []).get(part[i])).push(t[i * 3], t[i * 3 + 1], t[i * 3 + 2]); }
      const P = [], N = [], U = [], I = [], map = new Map();
      for (const [g, list] of groups) {
        const fine = g % 2 ? 0.9 : list.length < 24000 ? 0.7 : 1;
        const [idx] = S.simplifyWithAttributes(new Uint32Array(list), v, 3, new Float32Array(n), 3, [0.5, 0.5, 0.5], null, 60, err * fine, ["ErrorAbsolute", "Prune"]);
        for (const i of idx) {
          let j = map.get(i);
          if (j === undefined) { j = P.length / 3; map.set(i, j); P.push(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]); N.push(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]); U.push((u[i * 2] + 0.5) / colours, 1 - (0.02 + 0.96 * u[i * 2 + 1])); }
          I.push(j);
        }
      }
      tris += I.length / 3;
      const count = P.length / 3, min = [9, 9, 9], max = [-9, -9, -9];
      for (let i = 0; i < P.length; i++) { min[i % 3] = Math.min(min[i % 3], P[i]); max[i % 3] = Math.max(max[i % 3], P[i]); }
      const a = acc.length;
      acc.push({ bufferView: put(new Float32Array(P), 34962), componentType: 5126, count, type: "VEC3", min, max }, { bufferView: put(new Float32Array(N), 34962), componentType: 5126, count, type: "VEC3" }, { bufferView: put(new Float32Array(U), 34962), componentType: 5126, count, type: "VEC2" }, { bufferView: put(count > 65535 ? new Uint32Array(I) : new Uint16Array(I), 34963), componentType: count > 65535 ? 5125 : 5123, count: I.length, type: "SCALAR" });
      materials.push(MAT[k]);
      meshes.push({ primitives: [{ attributes: { POSITION: a, NORMAL: a + 1, TEXCOORD_0: a + 2 }, indices: a + 3, material: materials.length - 1 }] });
      nodes.push({ name: k, mesh: meshes.length - 1 });
    }
    for (const [name, p] of Object.entries(meta.at)) nodes.push({ name, translation: p });
    nodes.push({ name: `ship-${id}`, children: nodes.map((_, i) => i) });
    const pic = put(img);
    const j = Buffer.from(JSON.stringify({ asset: { version: "2.0", generator: "tools/pilots/rockets" }, extensionsUsed: ["KHR_materials_emissive_strength"], scene: 0, scenes: [{ nodes: [nodes.length - 1] }], nodes, meshes, accessors: acc, bufferViews: views, buffers: [{ byteLength: size }], images: [{ bufferView: pic, mimeType: "image/jpeg" }], samplers: [{ magFilter: 9729, minFilter: 9729, wrapS: 33071, wrapT: 33071 }], textures: [{ source: 0, sampler: 0 }], materials }));
    const jp = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 32)]), bin = Buffer.concat(chunks), h = Buffer.alloc(20), b = Buffer.alloc(8);
    h.write("glTF", 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + jp.length + bin.length, 8); h.writeUInt32LE(jp.length, 12); h.write("JSON", 16); b.writeUInt32LE(bin.length, 0); b.write("BIN\0", 4);
    fs.writeFileSync(`${out}/ship-${id === "dogelon" ? "dogelon-rocket" : id}${suffix}.glb`, Buffer.concat([h, jp, b, bin]));
    process.stdout.write(`${id}${suffix} ${tris} ${Math.round((jp.length + bin.length) / 1e3)}KB; `);
  }
  table[id] = meta;
}
fs.writeFileSync(`${out}/rockets.json`, JSON.stringify(table));
console.log();

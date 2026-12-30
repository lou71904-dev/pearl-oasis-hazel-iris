import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

type Mat = {
  color: number;
  rough: number;
  metal: number;
  map: number;
  transparent: boolean;
  opacity: number;
  depthWrite: boolean;
  side: number;
  wrapS: number;
  wrapT: number;
  emissive: number;
  emissiveIntensity: number;
  emMap: number;
  /** Racers only: surface detail and metal / gloss maps. */
  nMap: number;
  nScale: [number, number];
  mrMap: number;
};

export type GlbPayload = {
  id: number;
  error?: string;
  bitmaps: ImageBitmap[];
  hashes?: string[];
  /** True where the bitmap holds data (normals, gloss) and not colour. */
  linear?: boolean[];
  pbr?: boolean;
  meshes: {
    name: string;
    pos: Float32Array;
    norm: Float32Array | null;
    uv: Float32Array | null;
    idx: Uint32Array | null;
    groups: { start: number; count: number; materialIndex: number }[];
    matrix: number[];
    mats: Mat[];
  }[];
  empties?: { name: string; matrix: number[] }[];
};

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<{ id: number; buf: ArrayBuffer; maxTex?: number; base?: string; pbr?: boolean }>) => void) | null;
  postMessage: (msg: GlbPayload, transfers?: Transferable[]) => void;
};

const shrink = async (bmp: ImageBitmap, max: number) => {
  if (bmp.width <= max && bmp.height <= max) return bmp;
  const s = max / Math.max(bmp.width, bmp.height);
  const next = await createImageBitmap(bmp, {
    resizeWidth: Math.max(1, Math.round(bmp.width * s)),
    resizeHeight: Math.max(1, Math.round(bmp.height * s)),
    resizeQuality: max >= 192 ? "high" : "low",
  });
  bmp.close();
  return next;
};

const fnv = (bytes: Uint8Array) => {
  let h = 2166136261;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i]!, 16777619);
  return `${h >>> 0}:${bytes.length}`;
};

const imageHashes = (buf: ArrayBuffer, base: string) => {
  const view = new DataView(buf);
  const jsonLen = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen))) as {
    images?: { bufferView?: number; uri?: string }[];
    bufferViews?: { byteOffset?: number; byteLength?: number }[];
  };
  const binStart = 20 + jsonLen + 8;
  const out: string[] = [];
  for (const img of json.images ?? []) {
    const bv = img.bufferView == null ? undefined : json.bufferViews?.[img.bufferView];
    if (!bv) {
      out.push(`uri:${base}${img.uri ?? ""}`);
      continue;
    }
    const start = binStart + (bv.byteOffset ?? 0);
    out.push(fnv(new Uint8Array(buf, start, bv.byteLength ?? 0)));
  }
  return out;
};

ctx.onmessage = (e) => {
  const { id, buf, maxTex, base = "", pbr = false } = e.data;
  const edge = Math.max(16, Math.min(1024, maxTex || 128));
  const hashes = imageHashes(buf, base);
  const loader = new GLTFLoader();
  loader.parse(
    buf,
    base, // folder of the GLB, so textures stored beside it resolve
    (gltf) => {
      void (async () => {
        const parser = (gltf as unknown as {
          parser?: {
            associations: Map<object, { textures?: number }>;
            json: { textures?: { source?: number }[] };
          };
        }).parser;
        const bitmaps: ImageBitmap[] = [];
        const bitmapHashes: string[] = [];
        const linear: boolean[] = [];
        const seen = new Map<ImageBitmap, number>();
        const meshes: GlbPayload["meshes"] = [];
        const empties: { name: string; matrix: number[] }[] = [];
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh || !mesh.geometry) {
            if (!mesh.isMesh && (obj.name === "riderSeat" || /^thruster/i.test(obj.name))) empties.push({ name: obj.name, matrix: obj.matrixWorld.toArray() });
            return;
          }
          const g = mesh.geometry;
          const pos = g.getAttribute("position") as THREE.BufferAttribute | undefined;
          if (!pos) return;
          const norm = g.getAttribute("normal") as THREE.BufferAttribute | undefined;
          const uv = g.getAttribute("uv") as THREE.BufferAttribute | undefined;
          const raw = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const mats: Mat[] = raw.map((src) => {
            const m = src as THREE.MeshStandardMaterial;
            const take = (tex: THREE.Texture | null | undefined, data = false) => {
              const img = tex?.image as unknown;
              if (!tex || typeof ImageBitmap === "undefined" || !(img instanceof ImageBitmap)) return -1;
              const hit = seen.get(img);
              if (hit != null) return hit;
              const at = bitmaps.length;
              bitmaps.push(img);
              linear.push(data);
              seen.set(img, at);
              const texIndex = parser?.associations.get(tex)?.textures;
              const source = texIndex == null ? undefined : parser?.json.textures?.[texIndex]?.source;
              bitmapHashes.push(source != null && hashes[source] ? `${hashes[source]}${data ? ":data" : ""}` : `file:${id}:${at}`);
              return at;
            };
            return {
              color: m.color?.getHex?.() ?? 0xffffff,
              rough: m.roughness ?? 1,
              metal: m.metalness ?? 0,
              map: take(m.map),
              transparent: !!m.transparent,
              opacity: m.opacity ?? 1,
              depthWrite: m.depthWrite !== false,
              side: m.side ?? 0,
              wrapS: m.map?.wrapS ?? THREE.ClampToEdgeWrapping,
              wrapT: m.map?.wrapT ?? THREE.ClampToEdgeWrapping,
              emissive: m.emissive?.getHex?.() ?? 0,
              emissiveIntensity: m.emissiveIntensity ?? 1,
              emMap: take(m.emissiveMap),
              nMap: pbr ? take(m.normalMap, true) : -1,
              nScale: [m.normalScale?.x ?? 1, m.normalScale?.y ?? 1] as [number, number],
              mrMap: pbr ? take(m.roughnessMap, true) : -1,
            };
          });
          const count = g.index ? g.index.count : pos.count;
          const groups = g.groups?.length
            ? g.groups.map((gr) => ({ start: gr.start, count: gr.count, materialIndex: gr.materialIndex ?? 0 }))
            : [{ start: 0, count, materialIndex: 0 }];
          meshes.push({
            name: obj.name,
            pos: new Float32Array(pos.array as ArrayLike<number>),
            norm: norm ? new Float32Array(norm.array as ArrayLike<number>) : null,
            uv: uv ? new Float32Array(uv.array as ArrayLike<number>) : null,
            idx: g.index ? new Uint32Array(g.index.array as ArrayLike<number>) : null,
            groups,
            matrix: mesh.matrixWorld.toArray(),
            mats,
          });
          g.dispose();
        });
        for (let i = 0; i < bitmaps.length; i++) bitmaps[i] = await shrink(bitmaps[i]!, edge);
        const transfers: Transferable[] = [...bitmaps];
        for (const m of meshes) {
          transfers.push(m.pos.buffer);
          if (m.norm) transfers.push(m.norm.buffer);
          if (m.uv) transfers.push(m.uv.buffer);
          if (m.idx) transfers.push(m.idx.buffer);
        }
        ctx.postMessage({ id, bitmaps, hashes: bitmapHashes, linear, pbr, meshes, empties }, transfers);
      })().catch((err) => ctx.postMessage({ id, error: String(err), bitmaps: [], hashes: [], meshes: [] }));
    },
    (err) => ctx.postMessage({ id, error: String(err), bitmaps: [], hashes: [], meshes: [] }),
  );
};

/**
 * Rocket Ships — procedural 3D ship models for 3D Spike (player + 7 rivals).
 *
 * Model space (every ship):  −Z = nose (forward), +Z = aft, +Y = up, +X = ship right.
 * Origin = hull centre (player: hullRoot origin; rivals: rivalVisual origin).
 * Nozzle mouths sit exactly on the hardpoints in SHIP_SPECS; fire leaves along +Z.
 *
 * Player:  buildPlayerShip() → Group "playerVisual" (add under hullRoot; spike3d keeps
 *          its own thrusterL/thrusterR Groups on thrusterHardpoints — positions match
 *          PLAYER_HARDPOINTS exactly, so nothing on the plume side moves).
 * Rivals:  buildRivalShip(id) → Group "rivalVisual" (base scale 1,1,1) containing its own
 *          thrusterL / thrusterR hardpoint Groups. mountRivalShip(group, id) adds a
 *          "rivalMount" (yaw π, y = HULL_Y) under the rival field group, because the rival
 *          group's lookAt() points its +Z along travel while ship art is −Z-forward.
 *
 * Geometry is merged into shared vertex-coloured materials: rivals = 1–2 draw calls (opaque body +
 * optional glass), player = 4 (body, decal atlas, nozzleGlowMat throats, glass). < 6k tris / ship.
 * Materials/geometries are cached for the run; call disposeSpikeShips() on teardown.
 */
import type { Build } from "./garage";
import { ENGINE_AT } from "./garageMeta";
import * as THREE from "three";
import { addRider } from "./spikeRiders";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const RIVAL_SHIP_IDS = ["elon", "saylor", "vitalik", "jelly", "crab", "moth", "cactus"] as const;
export type RivalShipId = (typeof RIVAL_SHIP_IDS)[number];
export type ShipId = "dogelon" | RivalShipId;

type V3 = readonly [number, number, number];
export interface ShipSpec {
  id: ShipId;
  /** Hardpoint local positions (ship model space; player = hullRoot/thrusterHardpoints space). */
  thrusterL: V3;
  thrusterR: V3;
  /** Inner radius of the nozzle bell at the mouth plane. */
  nozzleMouthRadius: number;
  layout: "stacked-vertical" | "side-by-side";
  forward: "-Z";
  exhaustAxis: "+Z";
}

/** Player — must equal spike3d NOZZLE_STACK_Y {top .13, bot −.13} and nozzleZ = 2.15 × 0.48. */
export const PLAYER_HARDPOINTS = {
  thrusterL: [0, 0.13, 1.032] as V3, // upper
  thrusterR: [0, -0.13, 1.032] as V3, // lower
  mouthRadius: 0.12,
};

const side = (x: number, y: number, z: number, r: number): Pick<ShipSpec, "thrusterL" | "thrusterR" | "nozzleMouthRadius" | "layout"> => ({
  thrusterL: [-x, y, z],
  thrusterR: [x, y, z],
  nozzleMouthRadius: r,
  layout: "side-by-side",
});

export const SHIP_SPECS: Record<ShipId, ShipSpec> = {
  dogelon: { id: "dogelon", thrusterL: PLAYER_HARDPOINTS.thrusterL, thrusterR: PLAYER_HARDPOINTS.thrusterR, nozzleMouthRadius: PLAYER_HARDPOINTS.mouthRadius, layout: "stacked-vertical", forward: "-Z", exhaustAxis: "+Z" },
  elon: { id: "elon", ...side(0.14, 0.0, 1.06, 0.105), forward: "-Z", exhaustAxis: "+Z" },
  saylor: { id: "saylor", ...side(0.17, 0.07, 1.05, 0.125), forward: "-Z", exhaustAxis: "+Z" },
  vitalik: { id: "vitalik", ...side(0.15, -0.02, 1.06, 0.11), forward: "-Z", exhaustAxis: "+Z" },
  jelly: { id: "jelly", ...side(0.13, -0.02, 1.02, 0.1), forward: "-Z", exhaustAxis: "+Z" },
  crab: { id: "crab", ...side(0.18, 0.0, 1.0, 0.115), forward: "-Z", exhaustAxis: "+Z" },
  moth: { id: "moth", ...side(0.13, -0.03, 1.04, 0.105), forward: "-Z", exhaustAxis: "+Z" },
  cactus: { id: "cactus", ...side(0.14, 0.0, 1.04, 0.11), forward: "-Z", exhaustAxis: "+Z" },
};

/** Rival mount height above the rival field group (= player HULL_Y lift). */
export const RIVAL_MOUNT_Y = 0.55;

// ---------------------------------------------------------------------------
// caches (per run)
const matCache = new Map<string, THREE.Material>();
const geoCache: THREE.BufferGeometry[] = [];
const texCache: THREE.Texture[] = [];

const std = (key: string, p: THREE.MeshStandardMaterialParameters) => {
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial(p);
    m.name = `ship:${key}`;
    matCache.set(key, m);
  }
  return m;
};
const M = {
  gold: () => std("gold", { color: 0xf5c34a, metalness: 0.45, roughness: 0.3, emissive: 0x3a2400, emissiveIntensity: 0.25 }),
  chrome: () => std("chrome", { color: 0xe2e6ec, metalness: 0.5, roughness: 0.24 }),
  steel: () => std("steel", { color: 0xb4bcc8, metalness: 0.55, roughness: 0.32, side: THREE.DoubleSide }),
  dark: () => std("dark", { color: 0x15171c, metalness: 0.3, roughness: 0.6 }),
  aft: () => std("aft", { color: 0x8c93a0, metalness: 0.3, roughness: 0.5 }),
  white: () => std("white", { color: 0xf3f4f7, metalness: 0.15, roughness: 0.38 }),
  glass: (tint = 0x9fe6ff, key = "glass") =>
    std(key, { color: tint, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.3, depthWrite: false, emissive: 0x0a3a48, emissiveIntensity: 0.25 }),
  smoked: () => std("smoked", { color: 0x1a3440, metalness: 0.4, roughness: 0.08, transparent: true, opacity: 0.82, emissive: 0x06202a, emissiveIntensity: 0.4 }),
  glow: (c: number, key: string) => std(key, { color: 0x111111, emissive: c, emissiveIntensity: 1.6, roughness: 0.4, metalness: 0 }),
  throat: () => std("throat", { color: 0x221a14, emissive: 0xffa040, emissiveIntensity: 1.2, roughness: 0.5, metalness: 0.2 }),
  paint: (key: string, color: number, metal = 0.6, rough = 0.28) => std(`paint:${key}`, { color, metalness: Math.min(metal, 0.4), roughness: rough }),
};

// ---------------------------------------------------------------------------
// geometry helpers — all parts are baked into one merged geometry per material.
type Mat = THREE.Material;
class Kit {
  private parts = new Map<Mat, THREE.BufferGeometry[]>();
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  add(mat: Mat, geo: THREE.BufferGeometry, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scl: V3 = [1, 1, 1]) {
    this.q.setFromEuler(this.e.set(rot[0], rot[1], rot[2]));
    this.m4.compose(new THREE.Vector3(...pos), this.q, new THREE.Vector3(...scl));
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(this.m4);
    if (geo !== g) geo.dispose();
    for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((g.attributes.position.count) * 2), 2));
    const det = this.m4.determinant();
    if (det < 0) flipWinding(g);
    let list = this.parts.get(mat);
    if (!list) this.parts.set(mat, (list = []));
    list.push(g);
    return this;
  }
  /**
   * Merge pass (draw-call budget): every module-owned, untextured MeshStandardMaterial part is
   * folded into ONE shared vertex-coloured material per class — opaque "body" and transparent
   * "glass" — with per-vertex colour (+alpha), emissive and metalness/roughness. DoubleSide parts
   * get an explicit back-face copy so the shared materials stay FrontSide. Anything else
   * (textured decal atlas, caller-owned materials such as spike3d's nozzleGlowMat) keeps its own mesh.
   */
  bake(name: string): THREE.Group {
    const root = new THREE.Group();
    root.name = name;
    const body: THREE.BufferGeometry[] = [];
    const glass: THREE.BufferGeometry[] = [];
    const other: [Mat, THREE.BufferGeometry[]][] = [];
    for (const [mat, list] of this.parts) {
      if (!isVcBakeable(mat)) {
        other.push([mat, list]);
        continue;
      }
      const sm = mat as THREE.MeshStandardMaterial;
      const dst = sm.transparent ? glass : body;
      for (const g of list) {
        const parts = sm.side === THREE.DoubleSide ? [g, backFace(g)] : [g];
        for (const pg of parts) dst.push(paintVertices(pg, sm, sm.transparent));
      }
    }
    const emit = (list: THREE.BufferGeometry[], mat: Mat, label: string) => {
      if (!list.length) return;
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      if (!merged) return;
      geoCache.push(merged);
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = `${name}:${label}`;
      if (mat.transparent) mesh.renderOrder = 1;
      root.add(mesh);
    };
    emit(body, vcMaterial(false), "body");
    for (const [mat, list] of other.sort((a, b) => Number(a[0].transparent) - Number(b[0].transparent))) emit(list, mat, mat.name.replace("ship:", "") || "external");
    emit(glass, vcMaterial(true), "glass");
    this.parts.clear();
    return root;
  }
}
/** Module-owned (cached), untextured standard material → can be folded into the shared VC materials. */
function isVcBakeable(mat: Mat) {
  const sm = mat as THREE.MeshStandardMaterial;
  return sm.isMeshStandardMaterial === true && !sm.map && [...matCache.values()].includes(mat) && !mat.name.startsWith("ship:vc:");
}
function backFace(g: THREE.BufferGeometry) {
  const b = g.clone();
  flipWinding(b);
  const n = b.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < n.array.length; i++) (n.array as Float32Array)[i] = -(n.array as Float32Array)[i]!;
  n.needsUpdate = true;
  return b;
}
const _ec = new THREE.Color();
/** position + normal only, plus color(rgb|rgba) / aEmissive / aMR baked from the source material. */
function paintVertices(g: THREE.BufferGeometry, m: THREE.MeshStandardMaterial, alpha: boolean) {
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", g.attributes.position!);
  out.setAttribute("normal", g.attributes.normal!);
  const n = g.attributes.position!.count;
  const cs = alpha ? 4 : 3;
  const col = new Float32Array(n * cs);
  const em = new Float32Array(n * 3);
  const mr = new Float32Array(n * 2);
  _ec.copy(m.emissive).multiplyScalar(m.emissiveIntensity);
  for (let i = 0; i < n; i++) {
    col[i * cs] = m.color.r;
    col[i * cs + 1] = m.color.g;
    col[i * cs + 2] = m.color.b;
    if (alpha) col[i * cs + 3] = m.opacity;
    em[i * 3] = _ec.r;
    em[i * 3 + 1] = _ec.g;
    em[i * 3 + 2] = _ec.b;
    mr[i * 2] = m.metalness;
    mr[i * 2 + 1] = m.roughness;
  }
  out.setAttribute("color", new THREE.BufferAttribute(col, cs));
  out.setAttribute("aEmissive", new THREE.BufferAttribute(em, 3));
  out.setAttribute("aMR", new THREE.BufferAttribute(mr, 2));
  return out;
}
/** Shared across ALL ships this run: one opaque + one transparent vertex-coloured standard material. */
function vcMaterial(transparent: boolean): THREE.MeshStandardMaterial {
  const key = transparent ? "vc:glass" : "vc:body";
  let m = matCache.get(key) as THREE.MeshStandardMaterial | undefined;
  if (m) return m;
  m = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xffffff, metalness: 1, roughness: 1, emissive: 0xffffff, emissiveIntensity: 1, transparent, depthWrite: !transparent });
  m.name = `ship:${key}`;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aEmissive;\nattribute vec2 aMR;\nvarying vec3 vShipEmissive;\nvarying vec2 vShipMR;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvShipEmissive = aEmissive;\nvShipMR = aMR;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vShipEmissive;\nvarying vec2 vShipMR;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = metalness * vShipMR.x;")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = roughness * vShipMR.y;")
      .replace("vec3 totalEmissiveRadiance = emissive;", "vec3 totalEmissiveRadiance = emissive * vShipEmissive;");
  };
  m.customProgramCacheKey = () => `spikeShipVC:${transparent ? "T" : "O"}`;
  matCache.set(key, m);
  return m;
}
function flipWinding(g: THREE.BufferGeometry) {
  for (const key of ["position", "normal", "uv"]) {
    const a = g.attributes[key] as THREE.BufferAttribute | undefined;
    if (!a) continue;
    const s = a.itemSize;
    const arr = a.array as Float32Array;
    for (let i = 0; i < a.count; i += 3) {
      for (let c = 0; c < s; c++) {
        const t = arr[(i + 1) * s + c]!;
        arr[(i + 1) * s + c] = arr[(i + 2) * s + c]!;
        arr[(i + 2) * s + c] = t;
      }
    }
    a.needsUpdate = true;
  }
}

/** Lathe around the Z axis. Profile = [radius, z] pairs, nose → aft. phi 0 = −Y, π/2 = +X, π = +Y. */
function latheZ(pts: [number, number][], segs = 24, phiStart = 0, phiLen = Math.PI * 2) {
  const g = new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(Math.max(r, 1e-4), z)), segs, phiStart, phiLen);
  g.rotateX(Math.PI / 2);
  return g;
}
/** Flat fin/wing: polygon in (out, fwd) coords (out = +X, fwd = −Z), thickness along Y. */
function fin(pts: [number, number][], thick = 0.04, bevel = 0.012) {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 4 });
  g.translate(0, 0, -thick / 2);
  g.rotateX(-Math.PI / 2); // shape y → −Z, depth → Y
  return g;
}
const mirrorPts = (pts: [number, number][]) => pts.map(([x, y]) => [-x, y] as [number, number]).reverse();
/** Sample a lathe profile radius at z (linear). */
function profileR(pts: [number, number][], z: number) {
  for (let i = 1; i < pts.length; i++) {
    const [r0, z0] = pts[i - 1]!;
    const [r1, z1] = pts[i]!;
    if (z >= z0 && z <= z1) return z1 === z0 ? r1 : r0 + ((r1 - r0) * (z - z0)) / (z1 - z0);
  }
  return pts[pts.length - 1]![0];
}

/** Rocket nozzle bell: throat forward, mouth exactly at `mouth` (hardpoint), opening along +Z. */
function addBell(kit: Kit, mouth: V3, rMouth: number, len = 0.24, shellMat: Mat = M.steel()) {
  const [x, y, z] = mouth;
  const rt = rMouth * 0.62;
  const prof: [number, number][] = [
    [rt, -len],
    [rt * 1.05, -len * 0.75],
    [rMouth * 0.8, -len * 0.4],
    [rMouth, 0],
  ];
  kit.add(shellMat, latheZ(prof, 18), [x, y, z]);
  // rib rings + mouth lip
  kit.add(M.chrome(), new THREE.TorusGeometry(rMouth + 0.008, 0.014, 6, 18), [x, y, z - 0.006]);
  kit.add(M.chrome(), new THREE.TorusGeometry(rMouth * 0.82, 0.011, 6, 16), [x, y, z - len * 0.4]);
  kit.add(M.dark(), new THREE.TorusGeometry(rt * 1.1, 0.02, 6, 14), [x, y, z - len * 0.92]);
}
/** Hot throat disc deep in the bell (faces +Z). Uses caller material when given (spike3d drives it). */
function addThroat(kit: Kit, mouth: V3, rMouth: number, len: number, mat: Mat) {
  kit.add(mat, new THREE.CircleGeometry(rMouth * 0.64, 14), [mouth[0], mouth[1], mouth[2] - len * 0.85]);
}

function hardpointGroups(root: THREE.Group, spec: ShipSpec) {
  const l = new THREE.Group();
  l.name = "thrusterL";
  l.position.set(...spec.thrusterL);
  const r = new THREE.Group();
  r.name = "thrusterR";
  r.position.set(...spec.thrusterR);
  root.add(l, r);
  root.userData.hardpoints = { thrusterL: l, thrusterR: r };
}

// ---------------------------------------------------------------------------
// decals
/** One 256×512 atlas: left half = "DOGELON" (ship +X panel), right half = "MARS" (−X panel). */
function letteringAtlas() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  const half = (x0: number, text: string, rightSide: boolean) => {
    ctx.save();
    ctx.translate(x0, 0);
    ctx.fillStyle = "#f6f2ea"; // white side panel (title art)
    ctx.fillRect(0, 0, 128, 512);
    ctx.fillStyle = "#c3262a";
    ctx.fillRect(0, 0, 10, 512);
    ctx.fillRect(118, 0, 10, 512);
    ctx.translate(64, 256);
    ctx.rotate(rightSide ? Math.PI / 2 : -Math.PI / 2);
    ctx.font = "900 62px Impact, 'Arial Black', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = 9;
    ctx.strokeStyle = "#7a4a10";
    ctx.strokeText(text, 0, 2);
    const grd = ctx.createLinearGradient(0, -30, 0, 30);
    grd.addColorStop(0, "#fff1a8");
    grd.addColorStop(0.5, "#f2c24a");
    grd.addColorStop(1, "#b97a1c");
    ctx.fillStyle = grd;
    ctx.fillText(text, 0, 2);
    ctx.restore();
  };
  half(0, "DOGELON", true);
  half(128, "MARS", false);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  texCache.push(t);
  return t;
}
/** Squeeze a geometry's u into [u0, u0 + 0.5] (atlas half). */
function atlasHalf(g: THREE.BufferGeometry, u0: number) {
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * 0.5);
  uv.needsUpdate = true;
  return g;
}

// ---------------------------------------------------------------------------
// PLAYER — Dogelon (Lock A capsule + title-art wings/lettering)
export function buildPlayerShip(opts: { nozzleGlowMaterial?: THREE.Material } = {}): THREE.Group {
  const kit = new Kit();
  const red = M.paint("dogeRed", 0xc8262b, 0.55, 0.24);
  const gold = M.gold();
  const throat = opts.nozzleGlowMaterial ?? M.throat();

  const nose: [number, number][] = [
    [0, -1.16], [0.1, -1.13], [0.2, -1.07], [0.28, -0.98], [0.34, -0.88], [0.385, -0.78], [0.405, -0.72],
  ];
  const body: [number, number][] = [
    [0.405, -0.72], [0.43, -0.58], [0.448, -0.38], [0.452, -0.1], [0.445, 0.2], [0.425, 0.46], [0.395, 0.66], [0.36, 0.8], [0.335, 0.86],
  ];
  kit.add(gold, latheZ(nose, 28));
  kit.add(red, latheZ(body, 28));
  // flat aft plate + gold bands
  kit.add(M.aft(), new THREE.CircleGeometry(0.336, 28), [0, 0, 0.86]);
  kit.add(gold, new THREE.TorusGeometry(0.338, 0.026, 6, 28), [0, 0, 0.855]);
  kit.add(gold, new THREE.TorusGeometry(0.41, 0.022, 6, 28), [0, 0, -0.72]);
  kit.add(gold, new THREE.TorusGeometry(0.43, 0.014, 6, 28), [0, 0, 0.4]);

  // white side panels with gold DOGELON / MARS lettering (title splash)
  const panelProf: [number, number][] = [];
  for (let i = 0; i <= 6; i++) {
    const z = -0.5 + (i / 6) * 0.86;
    panelProf.push([profileR(body, z) + 0.004, z]);
  }
  const half = 0.42;
  const decal = std("decal", { map: letteringAtlas(), metalness: 0.2, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 });
  kit.add(decal, atlasHalf(latheZ(panelProf, 8, Math.PI / 2 - half, half * 2), 0));
  kit.add(decal, atlasHalf(latheZ(panelProf, 8, (3 * Math.PI) / 2 - half, half * 2), 0.5));
  // red dorsal spine stripe (title art centre stripe) — slim raised strip on top
  kit.add(red, new THREE.BoxGeometry(0.05, 0.03, 0.5), [0, 0.45, 0.25]);

  // swept red wings with white leading edge + gold tip fins
  const wing: [number, number][] = [[0.3, 0.42], [1.12, -0.3], [1.16, -0.5], [0.3, -0.56]];
  const edge: [number, number][] = [[0.3, 0.42], [1.12, -0.3], [1.13, -0.38], [0.3, 0.3]];
  for (const s of [1, -1]) {
    const w = s > 0 ? wing : mirrorPts(wing);
    const e = s > 0 ? edge : mirrorPts(edge);
    const dihedral = s * 0.12;
    kit.add(red, fin(w, 0.05, 0.012), [0, -0.1, 0.22], [0, 0, dihedral]);
    kit.add(M.white(), fin(e, 0.062, 0.012), [0, -0.1, 0.22], [0, 0, dihedral]);
    // tip fin (vertical)
    kit.add(gold, fin([[0, 0.12], [0.2, -0.02], [0.22, -0.12], [0, -0.14]], 0.03, 0.008), [s * 1.14, -0.1 + 1.14 * Math.sin(0.12), 0.7], [0, 0, Math.PI / 2]);
  }
  // gold dorsal fin + two gold ventral fins (Lock A)
  kit.add(gold, fin([[0, 0.2], [0.3, -0.06], [0.34, -0.2], [0, -0.26]], 0.04, 0.012), [0, 0.36, 0.6], [0, 0, Math.PI / 2]);
  for (const s of [1, -1]) {
    kit.add(gold, fin([[0, 0.16], [0.22, -0.02], [0.24, -0.14], [0, -0.18]], 0.035, 0.01), [s * 0.22, -0.28, 0.58], [0, 0, s > 0 ? -Math.PI / 4 : (-3 * Math.PI) / 4]);
  }

  // glass bubble canopy + gold rim
  const canopyC: V3 = [0, 0.47, -0.28];
  kit.add(M.glass(), new THREE.SphereGeometry(0.3, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), canopyC);
  const rimY = canopyC[1] + 0.3 * Math.cos(Math.PI * 0.6);
  kit.add(gold, new THREE.TorusGeometry(0.3 * Math.sin(Math.PI * 0.6), 0.034, 6, 26), [0, rimY, canopyC[2]], [Math.PI / 2, 0, 0]);
  kit.add(M.dark(), new THREE.CircleGeometry(0.28, 20), [0, rimY + 0.005, canopyC[2]], [-Math.PI / 2, 0, 0]);

  // Shiba pilot (title art: orange/cream face, dark hair tuft, white suit w/ blue)
  const fur = M.paint("fur", 0xe89a4a, 0.02, 0.75);
  const cream = M.paint("cream", 0xfff1dc, 0.02, 0.75);
  const hair = M.paint("hair", 0x2a1c16, 0.05, 0.7);
  const suitBlue = M.paint("suitBlue", 0x2e5fc4, 0.2, 0.45);
  const P = (dx: number, dy: number, dz: number): V3 => [dx, rimY + dy, canopyC[2] + dz];
  kit.add(M.white(), new THREE.SphereGeometry(0.12, 12, 8), P(0, 0.06, 0.04), [0, 0, 0], [1.05, 0.8, 0.85]);
  kit.add(suitBlue, new THREE.BoxGeometry(0.08, 0.05, 0.02), P(0, 0.08, -0.075));
  kit.add(fur, new THREE.SphereGeometry(0.105, 14, 10), P(0, 0.22, 0.0), [0, 0, 0], [1, 0.95, 0.95]);
  kit.add(cream, new THREE.SphereGeometry(0.055, 10, 8), P(0, 0.19, -0.09), [0, 0, 0], [1.1, 0.8, 1.1]);
  kit.add(cream, new THREE.SphereGeometry(0.045, 8, 6), P(0.05, 0.2, -0.07));
  kit.add(cream, new THREE.SphereGeometry(0.045, 8, 6), P(-0.05, 0.2, -0.07));
  kit.add(M.dark(), new THREE.SphereGeometry(0.018, 6, 5), P(0, 0.205, -0.145));
  kit.add(M.dark(), new THREE.SphereGeometry(0.014, 6, 5), P(0.042, 0.245, -0.09));
  kit.add(M.dark(), new THREE.SphereGeometry(0.014, 6, 5), P(-0.042, 0.245, -0.09));
  for (const s of [1, -1]) {
    kit.add(fur, new THREE.ConeGeometry(0.04, 0.09, 6), P(s * 0.06, 0.32, 0.01), [0.1, 0, -s * 0.3]);
    kit.add(cream, new THREE.ConeGeometry(0.02, 0.05, 5), P(s * 0.058, 0.315, -0.012), [0.1, 0, -s * 0.3]);
  }
  kit.add(hair, new THREE.ConeGeometry(0.06, 0.1, 6), P(0.0, 0.31, 0.02), [-0.6, 0, 0]);
  kit.add(hair, new THREE.ConeGeometry(0.045, 0.08, 6), P(0.035, 0.3, -0.02), [-0.9, 0, -0.4]);
  kit.add(hair, new THREE.SphereGeometry(0.075, 8, 6), P(0, 0.27, 0.04), [0, 0, 0], [1, 0.6, 1]);

  // TWO vertically stacked nozzle bells; mouths exactly on spike3d thrusterL/R
  const { thrusterL, thrusterR, mouthRadius } = PLAYER_HARDPOINTS;
  for (const hp of [thrusterL, thrusterR]) {
    addBell(kit, hp, mouthRadius, 0.2);
    addThroat(kit, hp, mouthRadius, 0.2, throat);
  }
  // engine housing between the bells
  kit.add(M.steel(), new THREE.BoxGeometry(0.1, 0.42, 0.06), [0, 0, 0.86]);

  const g = kit.bake("playerVisual");
  g.userData.shipSpec = SHIP_SPECS.dogelon;
  checkShipBounds(g, "dogelon"); // R1: dev-only, once per run
  return g;
}

// ---------------------------------------------------------------------------
// RIVALS
function addStdCanopy(kit: Kit, c: V3, s: V3, mat: Mat = M.smoked(), rimMat: Mat = M.chrome()) {
  kit.add(mat, new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), c, [0, 0, 0], s);
  kit.add(rimMat, new THREE.TorusGeometry(1, 0.06, 5, 22), c, [Math.PI / 2, 0, 0], [s[0], s[2], s[1] * 0.3]);
}
function addNozzles(kit: Kit, spec: ShipSpec, len = 0.22, shell: Mat = M.steel(), throat: Mat = M.throat()) {
  for (const hp of [spec.thrusterL, spec.thrusterR]) {
    addBell(kit, hp, spec.nozzleMouthRadius, len, shell);
    addThroat(kit, hp, spec.nozzleMouthRadius, len, throat);
  }
}

const BUILDERS: Record<RivalShipId, (kit: Kit, spec: ShipSpec) => void> = {
  // Elon — white/silver needle with gold trim, long canopy, delta wings, tall tail, cyan lights
  elon(kit, spec) {
    const white = M.paint("elonWhite", 0xeef0f3, 0.35, 0.22);
    const prof: [number, number][] = [[0, -1.2], [0.07, -1.12], [0.16, -0.95], [0.25, -0.65], [0.31, -0.25], [0.33, 0.25], [0.32, 0.65], [0.29, 0.86]];
    kit.add(white, latheZ(prof, 24), [0, 0, 0], [0, 0, 0], [1, 0.82, 1]);
    kit.add(M.gold(), new THREE.TorusGeometry(0.29, 0.024, 6, 24), [0, 0, 0.86], [0, 0, 0], [1, 0.82, 1]);
    kit.add(M.gold(), latheZ([[0, -1.21], [0.05, -1.15], [0.08, -1.08]], 12), [0, 0, 0], [0, 0, 0], [1, 0.82, 1]);
    kit.add(M.aft(), new THREE.CircleGeometry(0.29, 24), [0, 0, 0.865], [0, 0, 0], [1, 0.82, 1]);
    addStdCanopy(kit, [0, 0.2, -0.38], [0.17, 0.15, 0.5]);
    const delta: [number, number][] = [[0.25, 0.2], [0.98, -0.55], [1.0, -0.68], [0.28, -0.75]];
    for (const s of [1, -1]) {
      kit.add(M.chrome(), fin(s > 0 ? delta : mirrorPts(delta), 0.04), [0, -0.06, 0.15], [0, 0, s * -0.05]);
      kit.add(M.gold(), fin(s > 0 ? [[0.95, -0.52], [1.02, -0.56], [1.03, -0.7], [0.96, -0.68]] : mirrorPts([[0.95, -0.52], [1.02, -0.56], [1.03, -0.7], [0.96, -0.68]]), 0.05), [0, -0.06, 0.15], [0, 0, s * -0.05]);
      kit.add(M.glow(0x37e6ff, "glowCyan"), new THREE.BoxGeometry(0.012, 0.02, 0.9), [s * 0.318, 0.02, -0.1]);
    }
    kit.add(M.chrome(), fin([[0, 0.22], [0.48, -0.18], [0.5, -0.3], [0, -0.3]], 0.04), [0, 0.2, 0.55], [0, 0, Math.PI / 2]);
    kit.add(M.gold(), fin([[0.44, -0.16], [0.5, -0.2], [0.51, -0.3], [0.44, -0.3]], 0.05), [0, 0.2, 0.55], [0, 0, Math.PI / 2]);
    addNozzles(kit, spec, 0.22, M.steel(), M.glow(0x37e6ff, "glowCyan"));
  },
  // Saylor — chunky orange bullet, shark dorsal fin, drooping pectorals, big twin + small third nozzle
  saylor(kit, spec) {
    const orange = M.paint("saylorOrange", 0xf08a1c, 0.75, 0.24);
    const prof: [number, number][] = [[0, -1.12], [0.14, -1.06], [0.29, -0.9], [0.41, -0.6], [0.47, -0.2], [0.48, 0.3], [0.45, 0.68], [0.42, 0.88]];
    kit.add(orange, latheZ(prof, 24));
    kit.add(M.aft(), new THREE.CircleGeometry(0.42, 24), [0, 0, 0.88]);
    kit.add(M.paint("saylorDeep", 0xb85a0c, 0.8, 0.3), new THREE.TorusGeometry(0.47, 0.02, 6, 24), [0, 0, -0.3]);
    kit.add(M.paint("saylorDeep", 0xb85a0c, 0.8, 0.3), new THREE.TorusGeometry(0.43, 0.02, 6, 24), [0, 0, 0.75]);
    addStdCanopy(kit, [0, 0.33, -0.45], [0.26, 0.2, 0.36]);
    kit.add(orange, fin([[0, 0.3], [0.55, -0.2], [0.6, -0.36], [0.42, -0.26], [0, -0.38]], 0.05, 0.015), [0, 0.4, 0.3], [0, 0, Math.PI / 2]);
    for (const s of [1, -1]) {
      const p: [number, number][] = [[0, 0.2], [0.48, -0.25], [0.5, -0.38], [0, -0.22]];
      kit.add(orange, fin(s > 0 ? p : mirrorPts(p), 0.045, 0.014), [s * 0.4, -0.15, 0.2], [0, 0, s * -0.55]);
    }
    // bitcoin-gold emblem disc on the nose flank
    for (const s of [1, -1]) kit.add(M.gold(), new THREE.CylinderGeometry(0.09, 0.09, 0.02, 16), [s * 0.43, 0.02, -0.45], [0, 0, Math.PI / 2 + s * 0.15]);
    addNozzles(kit, spec, 0.24);
    addBell(kit, [0, -0.19, 1.03], 0.09, 0.2);
    kit.add(M.throat(), new THREE.CircleGeometry(0.06, 12), [0, -0.19, 0.86]);
  },
  // Vitalik — low flat glossy purple dart, forward canards, V-tail, ETH diamond
  vitalik(kit, spec) {
    const purple = M.paint("vitalikPurple", 0x6a3cff, 0.6, 0.18);
    const deep = M.paint("vitalikDeep", 0x3a1aa8, 0.6, 0.25);
    const prof: [number, number][] = [[0, -1.18], [0.1, -1.1], [0.22, -0.9], [0.32, -0.6], [0.38, -0.2], [0.39, 0.3], [0.36, 0.7], [0.33, 0.9]];
    kit.add(purple, latheZ(prof, 24), [0, 0, 0], [0, 0, 0], [1.15, 0.66, 1]);
    kit.add(M.aft(), new THREE.CircleGeometry(0.33, 24), [0, 0, 0.9], [0, 0, 0], [1.15, 0.66, 1]);
    kit.add(deep, new THREE.TorusGeometry(0.34, 0.025, 6, 24), [0, 0, 0.88], [0, 0, 0], [1.15, 0.66, 1]);
    addStdCanopy(kit, [0, 0.2, -0.32], [0.2, 0.13, 0.42], M.glass(0x9cf2ff, "glassCyan"), M.chrome());
    const wing: [number, number][] = [[0.3, 0.1], [0.82, -0.42], [0.84, -0.56], [0.3, -0.6]];
    const canard: [number, number][] = [[0.28, -0.0], [0.5, -0.16], [0.5, -0.22], [0.28, -0.2]];
    for (const s of [1, -1]) {
      kit.add(purple, fin(s > 0 ? wing : mirrorPts(wing), 0.04), [0, -0.05, 0.3], [0, 0, s * -0.08]);
      kit.add(deep, fin(s > 0 ? canard : mirrorPts(canard), 0.03), [0, 0.0, -0.55]);
      kit.add(purple, fin([[0, 0.16], [0.4, -0.12], [0.44, -0.26], [0, -0.24]], 0.035), [s * 0.16, 0.14, 0.62], [0, 0, Math.PI / 2 - s * 0.6]);
      kit.add(M.glow(0xb48cff, "glowLav"), new THREE.BoxGeometry(0.012, 0.016, 0.7), [s * 0.43, 0.0, 0.0]);
    }
    kit.add(M.chrome(), new THREE.OctahedronGeometry(0.1, 0), [0, 0.25, 0.25], [0, 0, 0], [0.75, 1.3, 0.75]);
    addNozzles(kit, spec, 0.22, M.steel(), M.glow(0xc4a0ff, "glowLav2"));
  },
  // Jelly — translucent magenta jellyfish bell, glowing cyan core + trailing tentacle fins
  jelly(kit, spec) {
    const bell = std("jellyBell", { color: 0xff4fc8, metalness: 0.1, roughness: 0.1, transparent: true, opacity: 0.55, emissive: 0x6a0a50, emissiveIntensity: 0.35, depthWrite: false });
    const cyan = M.glow(0x40f0ff, "glowJelly");
    const prof: [number, number][] = [[0, -1.12], [0.22, -1.05], [0.38, -0.88], [0.47, -0.62], [0.5, -0.35], [0.47, -0.1], [0.36, 0.2], [0.3, 0.55], [0.27, 0.85]];
    kit.add(bell, latheZ(prof, 24));
    kit.add(M.paint("jellyCore", 0xd040b0, 0.3, 0.3), latheZ([[0, -0.75], [0.2, -0.6], [0.24, -0.2], [0.22, 0.4], [0.24, 0.86]], 16));
    kit.add(cyan, new THREE.SphereGeometry(0.14, 12, 8), [0, 0.04, -0.45]);
    kit.add(M.aft(), new THREE.CircleGeometry(0.27, 20), [0, 0, 0.86]);
    // ruffled skirt
    kit.add(std("jellySkirt", { color: 0xff8ae0, metalness: 0.1, roughness: 0.2, emissive: 0x40104a, emissiveIntensity: 0.4 }), new THREE.TorusGeometry(0.46, 0.05, 6, 20), [0, 0, -0.1], [0, 0, 0], [1, 1, 0.6]);
    // tentacles (curved tubes) trailing aft, cyan glow
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const ca = Math.cos(a), sa = Math.sin(a);
      const r0 = 0.42;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(ca * r0, sa * r0, -0.05),
        new THREE.Vector3(ca * (r0 + 0.12), sa * (r0 + 0.12), 0.3),
        new THREE.Vector3(ca * (r0 + 0.04), sa * (r0 + 0.04), 0.7),
        new THREE.Vector3(ca * (r0 + 0.16), sa * (r0 + 0.16), 1.05),
      ]);
      kit.add(i % 2 ? cyan : bell, new THREE.TubeGeometry(curve, 12, 0.03, 5, false));
    }
    addStdCanopy(kit, [0, 0.38, -0.5], [0.18, 0.14, 0.24], M.glass(0x9cf2ff, "glassCyan"), cyan);
    addNozzles(kit, spec, 0.2, M.chrome(), cyan);
  },
  // Crab — wide flat orange-red shell, two big claw fins forward, legs, eye stalks
  crab(kit, spec) {
    const shell = M.paint("crabShell", 0xe8461e, 0.45, 0.32);
    const deep = M.paint("crabDeep", 0xa82410, 0.45, 0.38);
    const prof: [number, number][] = [[0, -0.95], [0.2, -0.9], [0.34, -0.7], [0.42, -0.35], [0.43, 0.1], [0.4, 0.5], [0.34, 0.8], [0.3, 0.9]];
    kit.add(shell, latheZ(prof, 24), [0, 0, 0], [0, 0, 0], [1.4, 0.62, 1]);
    kit.add(M.aft(), new THREE.CircleGeometry(0.3, 20), [0, 0, 0.9], [0, 0, 0], [1.4, 0.62, 1]);
    for (let i = 0; i < 3; i++) kit.add(deep, new THREE.TorusGeometry(0.42 - i * 0.03, 0.018, 5, 24), [0, 0.02, -0.25 + i * 0.35], [0, 0, 0], [1.4, 0.62, 1]);
    addStdCanopy(kit, [0, 0.22, -0.3], [0.2, 0.14, 0.26]);
    for (const s of [1, -1]) {
      // arm + claw (two arcs = pincer)
      kit.add(shell, new THREE.CapsuleGeometry(0.06, 0.4, 4, 8), [s * 0.62, -0.02, -0.55], [Math.PI / 2, 0, 0], [1, 1, 1]);
      kit.add(shell, new THREE.TorusGeometry(0.2, 0.06, 6, 12, Math.PI * 1.1), [s * 0.62, -0.02, -0.95], [Math.PI / 2, 0, s > 0 ? -0.3 : Math.PI + 0.3]);
      kit.add(deep, new THREE.TorusGeometry(0.15, 0.045, 6, 10, Math.PI * 0.8), [s * 0.66, 0.05, -0.98], [Math.PI / 2 + 0.3, 0, s > 0 ? Math.PI * 0.95 : -0.05 * Math.PI]);
      // legs
      for (let k = 0; k < 3; k++) kit.add(deep, new THREE.CapsuleGeometry(0.03, 0.32, 3, 6), [s * 0.66, -0.16, -0.1 + k * 0.28], [0, 0, s * 1.05]);
      // eye stalks
      kit.add(deep, new THREE.CylinderGeometry(0.02, 0.025, 0.2, 6), [s * 0.14, 0.3, -0.62]);
      kit.add(M.white(), new THREE.SphereGeometry(0.05, 8, 6), [s * 0.14, 0.42, -0.62]);
      kit.add(M.dark(), new THREE.SphereGeometry(0.026, 6, 5), [s * 0.14, 0.43, -0.665]);
    }
    addNozzles(kit, spec, 0.2, M.steel(), M.throat());
  },
  // Moth — ivory segmented body, big pink-tinted wing fins with eye spots, feathery antennae
  moth(kit, spec) {
    const ivory = M.paint("mothIvory", 0xefe6d6, 0.2, 0.45);
    const wingMat = std("mothWing", { color: 0xf3c6d6, metalness: 0.05, roughness: 0.55, transparent: true, opacity: 0.9, side: THREE.DoubleSide, emissive: 0x3a1020, emissiveIntensity: 0.2 });
    const prof: [number, number][] = [[0, -1.1], [0.16, -1.04], [0.28, -0.88], [0.36, -0.62], [0.33, -0.48], [0.38, -0.3], [0.35, -0.12], [0.38, 0.06], [0.34, 0.26], [0.36, 0.44], [0.3, 0.66], [0.3, 0.88]];
    kit.add(ivory, latheZ(prof, 22));
    kit.add(M.aft(), new THREE.CircleGeometry(0.3, 20), [0, 0, 0.88]);
    kit.add(M.paint("mothFuzz", 0xd8c4a8, 0.05, 0.9), new THREE.TorusGeometry(0.34, 0.07, 6, 20), [0, 0, -0.62]);
    addStdCanopy(kit, [0, 0.3, -0.62], [0.2, 0.15, 0.3]);
    const w: [number, number][] = [[0.22, 0.3], [0.7, 0.32], [1.0, 0.1], [1.02, -0.18], [0.8, -0.42], [0.55, -0.62], [0.22, -0.45]];
    for (const s of [1, -1]) {
      kit.add(wingMat, fin(s > 0 ? w : mirrorPts(w), 0.025, 0.006), [0, 0.1, 0.05], [0, 0, s * 0.42]);
      const ex = s * 0.68 * Math.cos(0.42), ey = 0.1 + 0.68 * Math.sin(0.42);
      kit.add(M.paint("mothSpot", 0x6a3a4a, 0.05, 0.7), new THREE.CircleGeometry(0.1, 14), [ex, ey + 0.02, 0.05], [-Math.PI / 2, 0, 0], [1, 1, 1]);
      kit.add(M.paint("mothSpot", 0x6a3a4a, 0.05, 0.7), new THREE.CircleGeometry(0.1, 14), [ex, ey - 0.02, 0.05], [Math.PI / 2, 0, 0], [1, 1, 1]);
      // small hind wings
      const h: [number, number][] = [[0.2, -0.2], [0.55, -0.35], [0.5, -0.65], [0.2, -0.6]];
      kit.add(wingMat, fin(s > 0 ? h : mirrorPts(h), 0.02, 0.005), [0, -0.12, 0.3], [0, 0, -s * 0.3]);
      // antenna
      const ant = new THREE.CatmullRomCurve3([new THREE.Vector3(s * 0.06, 0.25, -0.95), new THREE.Vector3(s * 0.16, 0.45, -1.15), new THREE.Vector3(s * 0.32, 0.55, -1.25)]);
      kit.add(M.paint("mothAnt", 0x6a4a30, 0.1, 0.7), new THREE.TubeGeometry(ant, 8, 0.016, 4, false));
      kit.add(M.paint("mothAnt", 0x6a4a30, 0.1, 0.7), new THREE.ConeGeometry(0.05, 0.16, 6), [s * 0.32, 0.55, -1.25], [-1.2, 0, -s * 0.6]);
    }
    addNozzles(kit, spec, 0.22, M.steel(), M.glow(0xff8ac0, "glowPink"));
  },
  // Cactus — ribbed green saguaro hull with spines, side arms as fins, pink flower on top
  cactus(kit, spec) {
    const green = M.paint("cactusGreen", 0x3f9a3a, 0.25, 0.5);
    const prof: [number, number][] = [[0, -1.1], [0.14, -1.04], [0.26, -0.88], [0.34, -0.6], [0.37, -0.2], [0.37, 0.3], [0.35, 0.7], [0.32, 0.9]];
    const body = latheZ(prof, 32);
    // 8 vertical ribs
    const pos = body.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      const a = Math.atan2(y, x);
      const k = 1 + 0.07 * Math.cos(8 * a);
      pos.setXY(i, x * k, y * k);
    }
    body.computeVertexNormals();
    kit.add(green, body);
    kit.add(M.aft(), new THREE.CircleGeometry(0.32, 20), [0, 0, 0.9]);
    kit.add(M.chrome(), new THREE.TorusGeometry(0.33, 0.025, 6, 24), [0, 0, 0.88]);
    // spines on rib crests
    const spine = M.paint("spine", 0xf4f0d0, 0.05, 0.6);
    for (let rib = 0; rib < 8; rib++) {
      const a = (rib / 8) * Math.PI * 2;
      for (let j = 0; j < 5; j++) {
        const z = -0.7 + j * 0.34;
        const r = profileR(prof, z) * 1.07;
        kit.add(spine, new THREE.ConeGeometry(0.014, 0.1, 4), [Math.cos(a) * (r + 0.04), Math.sin(a) * (r + 0.04), z], [0, 0, a - Math.PI / 2]);
      }
    }
    // saguaro arms as fins (out, then up)
    for (const s of [1, -1]) {
      kit.add(green, new THREE.CapsuleGeometry(0.09, 0.3, 4, 10), [s * 0.5, -0.02, 0.25], [0, 0, Math.PI / 2]);
      kit.add(green, new THREE.CapsuleGeometry(0.09, 0.28, 4, 10), [s * 0.7, 0.18, 0.25]);
      kit.add(spine, new THREE.ConeGeometry(0.012, 0.08, 4), [s * 0.79, 0.25, 0.25], [0, 0, -s * Math.PI / 2]);
    }
    addStdCanopy(kit, [0, 0.3, -0.42], [0.2, 0.15, 0.3]);
    // pink flower
    const petal = M.paint("flower", 0xff5aa8, 0.05, 0.5);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      kit.add(petal, new THREE.SphereGeometry(0.06, 8, 6), [Math.cos(a) * 0.06, 0.4, 0.3 + Math.sin(a) * 0.06], [0, 0, 0], [1, 0.4, 1]);
    }
    kit.add(M.gold(), new THREE.SphereGeometry(0.035, 8, 6), [0, 0.42, 0.3]);
    addNozzles(kit, spec, 0.22, M.steel(), M.throat());
  },
};

/** Rival ship model → Group "rivalVisual" (scale 1,1,1, identity rotation) with thrusterL/R hardpoints. */
export function buildRivalShip(id: RivalShipId): THREE.Group {
  const spec = SHIP_SPECS[id];
  const kit = new Kit();
  BUILDERS[id](kit, spec);
  const g = kit.bake("rivalVisual");
  g.userData.shipId = id;
  g.userData.shipSpec = spec;
  hardpointGroups(g, spec);
  checkShipBounds(g, id); // R1: dev-only, once per id per run
  return g;
}

/**
 * Adds "rivalMount" (yaw π so model −Z aligns with the rival group's +Z travel, y = RIVAL_MOUNT_Y)
 * holding buildRivalShip(id) under `group`. Returns the rivalVisual.
 */
export function mountRivalShip(group: THREE.Object3D, id: RivalShipId): THREE.Group {
  const mount = new THREE.Group();
  mount.name = "rivalMount";
  mount.rotation.y = Math.PI;
  mount.position.y = RIVAL_MOUNT_Y;
  const visual = buildRivalShip(id);
  mount.add(visual);
  group.add(mount);
  group.userData.rivalVisual = visual;
  return visual;
}

export function isRivalShipId(id: string): id is RivalShipId {
  return (RIVAL_SHIP_IDS as readonly string[]).includes(id);
}

/** Free every cached geometry / material / texture created by this module this run. */
export function disposeSpikeShips() {
  for (const g of geoCache) g.dispose();
  geoCache.length = 0;
  for (const m of matCache.values()) m.dispose();
  matCache.clear();
  for (const t of texCache) t.dispose();
  texCache.length = 0;
}

// ---------------------------------------------------------------------------
// HULL BOUNDS (Rocket Ships R1, round 3) — read-only contract for Drive Feel / R2 contact / items.
// Measured from the real built geometry (Box3 over every vertex of buildPlayerShip() /
// buildRivalShip(id), 2026-10-09, /workspace/rally-r3). Metres, ship model space:
// −Z = nose, +Z = aft, +Y = up, +X = ship right, origin = hull centre (player: hullRoot origin,
// i.e. HULL_Y above the drive point; rivals: rivalVisual origin, RIVAL_MOUNT_Y above the rival group,
// which sits under "rivalMount" yawed π, so in the rival *group* frame the nose is +Z).
// Hard-coded so there is zero runtime cost; a dev-only self-check (checkShipBounds) re-measures each
// ship once when it is first built and warns if any extent drifts > 2 %.

export interface ShipBounds {
  /** Full span along X (wingtip to wingtip). */
  width: number;
  /** Full length along Z (nose tip to nozzle lip). */
  length: number;
  /** Full height along Y. */
  height: number;
  /** max(|minX|, |maxX|) — use for symmetric lateral tests. */
  halfWidth: number;
  /** length / 2 */
  halfLength: number;
  /** Nose tip Z (negative = forward). */
  noseZ: number;
  /** Aft-most Z (nozzle lips). */
  tailZ: number;
  /** (noseZ + tailZ) / 2 — the box is not centred on the origin. */
  centerZ: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** Axis-aligned contact box in ship model space (X lateral, Z longitudinal). */
export interface ShipContactBox {
  /** Lateral half-extent (m). */
  halfLat: number;
  /** Longitudinal half-extent (m). */
  halfLong: number;
  /** Box centre Z in model space (−Z = nose). */
  centerZ: number;
}

/**
 * Suggested contact footprint for R2. `body` = fuselage (lateral = fuselage outer radius incl. rings,
 * longitudinal = nose → nozzle lips). `wing` = full span (lateral = halfWidth) over the Z band where
 * geometry actually sticks out past the fuselage. A ship with no wings (jelly) has wing === body.
 */
export interface ShipFootprint {
  body: ShipContactBox;
  wing: ShipContactBox;
}

const bnd = (minX: number, maxX: number, minY: number, maxY: number, noseZ: number, tailZ: number): ShipBounds => {
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return {
    width: r(maxX - minX),
    length: r(tailZ - noseZ),
    height: r(maxY - minY),
    halfWidth: r(Math.max(-minX, maxX)),
    halfLength: r((tailZ - noseZ) / 2),
    noseZ,
    tailZ,
    centerZ: r((noseZ + tailZ) / 2),
    minX,
    maxX,
    minY,
    maxY,
  };
};

/** Measured hull bounds per ship (see block comment above). */
export const SHIP_BOUNDS: Readonly<Record<ShipId, ShipBounds>> = {
  dogelon: bnd(-1.168, 1.168, -0.47, 0.77, -1.16, 1.038),
  elon: bnd(-1.041, 1.041, -0.271, 0.723, -1.21, 1.066),
  saylor: bnd(-0.849, 0.849, -0.49, 1.013, -1.12, 1.056),
  vitalik: bnd(-0.852, 0.852, -0.257, 0.524, -1.18, 1.066),
  jelly: bnd(-0.53, 0.53, -0.607, 0.607, -1.12, 1.06),
  crab: bnd(-0.868, 0.88, -0.267, 0.47, -1.208, 1.006),
  moth: bnd(-0.942, 0.942, -0.41, 0.574, -1.312, 1.046),
  cactus: bnd(-0.83, 0.83, -0.486, 0.486, -1.1, 1.046),
};

/** [fuselage half-width, wing band Z0, wing band Z1] — wing band = Z range of vertices with |x| > fuselage. */
const FOOT_SRC: Record<ShipId, readonly [number, number, number] | readonly [number]> = {
  dogelon: [0.46, 0.514, 0.848], // swept wings + gold tip fins
  elon: [0.34, 0.656, 0.863], // delta wing tips
  saylor: [0.49, 0.443, 0.595], // drooping pectorals
  vitalik: [0.45, -0.396, 0.871], // canards → wings
  jelly: [0.53], // no wings: bell/skirt/tentacles = body
  crab: [0.62, -1.208, 0.49], // claws + legs
  moth: [0.41, -0.276, 0.956], // big wing fins
  cactus: [0.49, 0.16, 0.34], // saguaro arms
};

const box = (halfLat: number, z0: number, z1: number): ShipContactBox => ({
  halfLat,
  halfLong: Math.round(((z1 - z0) / 2) * 1000) / 1000,
  centerZ: Math.round(((z0 + z1) / 2) * 1000) / 1000,
});

/** Suggested R2 contact footprint per ship (ship model space, metres). */
export const SHIP_FOOTPRINT: Readonly<Record<ShipId, ShipFootprint>> = Object.fromEntries(
  (Object.keys(FOOT_SRC) as ShipId[]).map((id) => {
    const b = SHIP_BOUNDS[id];
    const src = FOOT_SRC[id];
    const body = box(src[0], b.noseZ, b.tailZ);
    const wing = src.length === 3 ? box(b.halfWidth, src[1], src[2]) : body;
    return [id, { body, wing }];
  }),
) as Record<ShipId, ShipFootprint>;

/** The player's ship id in SHIP_BOUNDS / SHIP_FOOTPRINT. */
export const PLAYER_SHIP_ID: ShipId = "dogelon";

export function getShipBounds(id: ShipId): ShipBounds {
  return SHIP_BOUNDS[id];
}
export function getShipFootprint(id: ShipId): ShipFootprint {
  // [opt A] GLB roster: the live ships are the GLB rockets → footprint from their measured bounds (body = wing, no wings).
  const g = (GLB_SHIP_SPECS as Record<string, { bounds: readonly number[] }>)[id];
  if (g) {
    const [x0, x1, , , z0, z1] = g.bounds as [number, number, number, number, number, number];
    const b: ShipContactBox = { halfLat: Math.max(-x0, x1), halfLong: Math.round(((z1 - z0) / 2) * 1000) / 1000, centerZ: Math.round(((z0 + z1) / 2) * 1000) / 1000 };
    return { body: b, wing: b };
  }
  return SHIP_FOOTPRINT[id];
}

/**
 * Dev self-check: re-measure a freshly built ship root and warn if width/length/height or the box
 * min/max drift more than `tol` (2 %) from SHIP_BOUNDS. Once per ship id per run; no-op in production.
 * Returns the worst relative error (or null if skipped).
 */
const _boundsChecked = new Set<ShipId>();
export function checkShipBounds(root: THREE.Object3D, id: ShipId, tol = 0.02, force = false): number | null {
  if (!force && (!import.meta.env?.DEV || _boundsChecked.has(id))) return null;
  _boundsChecked.add(id);
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const bx = new THREE.Box3();
  const v = new THREE.Vector3();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const p = m.geometry.attributes.position as THREE.BufferAttribute;
    const mw = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
    for (let i = 0; i < p.count; i++) bx.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(mw));
  });
  const ref = SHIP_BOUNDS[id];
  const s = bx.getSize(new THREE.Vector3());
  const rel = (a: number, b: number) => Math.abs(a - b) / Math.max(Math.abs(b), 0.05);
  const errs: [string, number][] = [
    ["width", rel(s.x, ref.width)],
    ["length", rel(s.z, ref.length)],
    ["height", rel(s.y, ref.height)],
    ["noseZ", rel(bx.min.z, ref.noseZ)],
    ["tailZ", rel(bx.max.z, ref.tailZ)],
  ];
  const worst = Math.max(...errs.map((e) => e[1]));
  if (worst > tol) {
    console.warn(
      `[spikeShips] SHIP_BOUNDS.${id} drifted from the built geometry (> ${(tol * 100).toFixed(0)} %):`,
      Object.fromEntries(errs.map(([k, e]) => [k, `${(e * 100).toFixed(1)}%`])),
      { measured: { width: s.x, length: s.z, height: s.y, noseZ: bx.min.z, tailZ: bx.max.z }, exported: ref },
    );
  }
  return worst;
}

/** Debug: triangle count + bbox for a built ship root. */
export function measureShip(root: THREE.Object3D) {
  let tris = 0;
  let draws = 0;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    draws++;
    const g = m.geometry;
    tris += (g.index ? g.index.count : g.attributes.position!.count) / 3;
  });
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const s = box.getSize(new THREE.Vector3());
  return { tris: Math.round(tris), draws, length: +s.z.toFixed(3), width: +s.x.toFixed(3), height: +s.y.toFixed(3), min: box.min.toArray().map((v) => +v.toFixed(3)), max: box.max.toArray().map((v) => +v.toFixed(3)) };
}

// ---------------------------------------------------------------------------
// [drive-feel glb] begin — GLB rocket roster (Unity's ship-<id>.glb, 2026-10-14). Additive: the
// procedural RIVAL_SHIP_IDS / SHIP_SPECS / SHIP_BOUNDS / contact boxes above are untouched.
// Thrusters from /workspace/_rocketships_glb/rivals8/rockets2_results.jsonl (cross-checked against the GLB empties).
export const GLB_RIVAL_IDS = ["elon", "saylor", "vitalik", "cz", "coinbase", "kraken", "robinhood", "cryptocom"] as const;
export type GlbShipId = "dogelon" | (typeof GLB_RIVAL_IDS)[number];
export const GLB_SHIP_NAMES: Readonly<Record<GlbShipId, string>> = {
  dogelon: "DOGELON", elon: "STEEL", saylor: "VAULT", vitalik: "CRYSTAL", cz: "STINGER",
  coinbase: "BUBBLE", kraken: "DEEP", robinhood: "ARROW", cryptocom: "ADMIRAL",
};
/** Written from tools/pilots/rockets.py: engine positions (nose at −Z), flame size, and the space each rocket fills. */
export const GLB_SHIP_SPECS: Readonly<Record<GlbShipId, { thrusterL: V3; thrusterR: V3; mouthR: number; bounds: readonly number[]; extra?: Readonly<Record<string, V3>> }>> = {
  dogelon: { thrusterL: [-0.08, -0.02, 1.09], thrusterR: [0.08, -0.02, 1.09], mouthR: 0.14, bounds: [-0.627, 0.627, -0.439, 0.684, -1.261, 1.11] },
  elon: { thrusterL: [-0.165, 0.075, 1.05], thrusterR: [0.165, 0.075, 1.05], mouthR: 0.135, bounds: [-0.618, 0.616, -0.411, 0.67, -1.12, 1.06], extra: { thrusterL2: [0, -0.19, 1.05] } },
  saylor: { thrusterL: [-0.185, 0.07, 1.04], thrusterR: [0.185, 0.07, 1.04], mouthR: 0.14, bounds: [-0.593, 0.593, -0.483, 0.687, -1.108, 1.049], extra: { thrusterL2: [0, -0.2, 1.02] } },
  vitalik: { thrusterL: [-0.07, -0.02, 1.03], thrusterR: [0.07, -0.02, 1.03], mouthR: 0.14, bounds: [-0.663, 0.662, -0.472, 0.658, -1.158, 1.05] },
  cz: { thrusterL: [-0.4, -0.13, 0.95], thrusterR: [0.4, -0.13, 0.95], mouthR: 0.125, bounds: [-0.632, 0.632, -0.375, 0.619, -1.561, 1.121], extra: { thrusterL2: [0, -0.02, 1.11] } },
  coinbase: { thrusterL: [-0.12, -0.03, 0.99], thrusterR: [0.12, -0.03, 0.99], mouthR: 0.11, bounds: [-0.562, 0.562, -0.592, 0.698, -0.9, 1] },
  kraken: { thrusterL: [-0.075, -0.02, 1.09], thrusterR: [0.075, -0.02, 1.09], mouthR: 0.14, bounds: [-0.581, 0.581, -0.635, 0.683, -1.065, 1.138] },
  robinhood: { thrusterL: [-0.07, -0.02, 1.13], thrusterR: [0.07, -0.02, 1.13], mouthR: 0.14, bounds: [-0.498, 0.498, -0.441, 0.666, -1.413, 1.141] },
  cryptocom: { thrusterL: [-0.115, 0.085, 1.07], thrusterR: [0.115, 0.085, 1.07], mouthR: 0.1, bounds: [-0.7, 0.7, -0.387, 0.686, -1.24, 1.079], extra: { thrusterL2: [-0.115, -0.125, 1.07], thrusterR2: [0.115, -0.125, 1.07] } },
};
/** Ships are built by tools/pilots/rockets.py. The lite ones have about a third of the detail, for rivals on a phone. */
export const glbShipUrl = (id: string, lite = false) => `/glb/ship-${id}${lite ? "-lite" : ""}.glb?v=rocket1`;

/** Renames a loaded GLB's own thrusterL/R empties (so plume scans only see our hardpoint Groups) and returns them in model space. */
export function takeGlbEmpties(root: THREE.Object3D): { thrusterL?: number[]; thrusterR?: number[]; thrusterL2?: number[]; thrusterR2?: number[] } {
  root.updateMatrixWorld(true);
  const out: { thrusterL?: number[]; thrusterR?: number[]; thrusterL2?: number[]; thrusterR2?: number[] } = {};
  const v = new THREE.Vector3();
  for (const n of ["thrusterL", "thrusterR", "thrusterL2", "thrusterR2"] as const) { // [drive-feel meshy] L2/R2 returned too (upper bells)
    const e = root.getObjectByName(n);
    if (!e) continue;
    e.getWorldPosition(v);
    out[n] = v.toArray().map((x) => +x.toFixed(3));
    e.name = `glb_${n}`;
  }
  root.traverse((o) => { if (/^thruster(C|L2|R2|L3|R3)$/.test(o.name)) // [drive-feel meshy] L2/R2 already renamed above when present; [drive-feel meshy-rivals] + CZ L3/R3
     o.name = `glb_${o.name}`; }); // [qa-r3] extra empties: plumes ride our own hardpoint Groups
  return out;
}

/** How far a ship rides above its hull centre, so the lowest fin never touches the road. */
export const shipLift = (minY: number) => Math.max(0, -0.42 - minY);

/**
 * GLB rival: "rivalMount" (yaw π, y = RIVAL_MOUNT_Y) > "rivalVisual" with thrusterL/R hardpoint Groups added
 * synchronously (Exhaust FX's rival plume scan picks them up); the mesh arrives async. onFail → the race load error.
 */
export function mountRivalGlb(group: THREE.Object3D, id: GlbShipId, loader: { load: (url: string, ok: (g: { scene: THREE.Group }) => void, p?: undefined, err?: (e: unknown) => void) => void }, onFail: () => void, onReady?: () => void, build: Build | null = null): THREE.Group {
  const own = build ? ENGINE_AT[build.engine]! : null;
  const spec = own ? { ...GLB_SHIP_SPECS[id], thrusterL: own.thrusterL as unknown as V3, thrusterR: own.thrusterR as unknown as V3, mouthR: Math.min(0.17, own.mouth), extra: Object.fromEntries((["thrusterL2", "thrusterR2"] as const).filter((k) => own[k]).map((k) => [k, own[k] as unknown as V3])) } : GLB_SHIP_SPECS[id];
  const mount = new THREE.Group();
  mount.name = "rivalMount";
  mount.rotation.y = Math.PI; // rival group lookAt points +Z along travel; ship art is −Z-forward
  mount.position.y = RIVAL_MOUNT_Y + shipLift(spec.bounds[2]!);
  const visual = new THREE.Group();
  visual.name = "rivalVisual";
  visual.userData.shipId = id;
  visual.userData.shipSpec = { id, thrusterL: spec.thrusterL, thrusterR: spec.thrusterR, nozzleMouthRadius: spec.mouthR, layout: "side-by-side", forward: "-Z", exhaustAxis: "+Z" };
  hardpointGroups(visual, visual.userData.shipSpec as ShipSpec);
  for (const [n, p] of Object.entries(spec.extra ?? {})) { const g = new THREE.Group(); g.name = n; g.position.set(...p); visual.add(g); }
  mount.add(visual);
  group.add(mount);
  group.userData.rivalVisual = visual;
  const file = id === "dogelon" ? "dogelon-rocket" : id;
  void (build ? import("./build3d").then((m) => m.assembleRocket(build)) : import("./spikeRacerBoards").then((m) => m.loadSlimGlb(glbShipUrl(file, m.isPhoneDevice()))))
    .then((root) => {
      const e = takeGlbEmpties(root);
      const off = (a?: number[], b?: V3) => (a && b ? Math.max(...a.map((x, i) => Math.abs(x - b[i]!))) : 0);
      const d = Math.max(off(e.thrusterL, spec.thrusterL), off(e.thrusterR, spec.thrusterR));
      if (d > 0.01) console.warn(`[drive-feel glb] ${id}: GLB thruster empties differ from rockets2 by ${d.toFixed(3)} m`, e);
      visual.userData.glbEmpties = e;
      void attachRiderGlb(root, id, loader, true).then(() => onReady?.()).catch(() => onFail());
      visual.add(root);
      visual.userData.glb = "ok";
    })
    .catch(() => {
      visual.userData.glb = "failed";
      group.remove(mount);
      group.userData.rivalVisual = undefined;
      onFail();
    });
  return visual;
}
// [drive-feel glb] end

// [meshy-riders] begin — seated Meshy rider GLBs (rider-<id>-meshy.glb, origin = riderSeat) parented to each ship GLB.
// Toggle off: ?riders=0 or localStorage "drr-riders"="0". Revert: delete this block + the two [meshy-riders] calls in spike3d.ts.
export const RIDERS_ON: boolean = (() => {
  try {
    const q = new URLSearchParams(window.location.search).get("riders");
    if (q === "0" || q === "1") return q === "1";
    return window.localStorage.getItem("drr-riders") !== "0";
  } catch { return true; }
})();
/** Pilots are modelled by tools/pilots/make.py. */
/** The red rocket is flown by Dogelon himself. Model by generaledwin, used with his permission. */
export const riderGlbUrl = (id: string, lite = false) => `/glb/rider-${id === "dogelon" ? "hero" : id}${lite ? "-lite" : ""}.glb?v=3`;
export function attachRiderGlb(root: THREE.Object3D, id: string, _loader: unknown, rival = false): Promise<void> {
  if (!RIDERS_ON) return Promise.resolve();
  root.updateMatrixWorld(true);
  const seat = root.getObjectByName("riderSeat");
  if (!seat) return Promise.reject(new Error(`no rider seat on ${id}`));
  return import("./spikeRacerBoards").then((m) => m.loadSlimGlb(riderGlbUrl(id, rival && m.isPhoneDevice()))).then((r) => {
    r.name = `rider_${id}`;
    seat.add(r);
    addRider(r, id);
  });
}
// [meshy-riders] end

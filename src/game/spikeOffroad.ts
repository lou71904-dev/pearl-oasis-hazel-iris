import * as THREE from "three";
import { applyGroundVariation, buildBandStrip, makeBandMaterial } from "./spikeOffroadArt";
import { groundFieldFor } from "./spikeGround";
import { isPhoneDevice } from "./spikeRacerBoards";

/**
 * Spike offroad ground (Spike Art r3, wired at T4) — two meshes:
 *  1. Ground disc: heights from the shared terrain field (spikeGround.ts): the banked road
 *     plane (surfaceAt) out to the wall at halfWidthAt + OFFROAD_WALL_M, the barrier-foot
 *     height just beyond it, then a smooth blend to the far hills — so it follows Track
 *     Mesh's hills + banks (no falling away under the inside barrier on banked hairpins, no
 *     floating / buried edges). Base map public/spike/offroad/<theme>.png plus variants
 *     <theme>_ground_b / _c mixed by world-space noise masks (applyGroundVariation), with the
 *     working anti-tile (the old string patch never matched the unresolved chunk → no-op).
 *  2. Off-road band strip (road edge → wall, both sides), swept on frameAt / surfaceAt with the
 *     shoulder / medium / deep looks (zone edges probed from surfaceAt().zone, OFFROAD_ZONES_M).
 * Owns its geometry/materials/textures. No band without a curve.
 */
export type OffroadTheme = "highway" | "olympus" | "belt";

export type OffroadHandle = {
  setTheme: (theme: OffroadTheme) => void;
  /** Per-course shoulder. Station hides the swept band. Europa and Tranquility use their own, with no glow. */
  setCourse: (id: string) => void;
  dispose: () => void;
};

export type OffroadOptions = {
  /** Track spline; when given, ground heights follow road Y (recommended). */
  curve?: THREE.Curve<THREE.Vector3>;
  /** Ground disc radius in world units (default 150). */
  radius?: number;
  /** Disc centre on XZ. Defaults to the origin. */
  center?: { x: number; z: number };
  /** World units covered by one 1024² tile (default 14). */
  tileWorld?: number;
};

const OFFROAD_URL: Record<OffroadTheme, string> = {
  highway: "/spike/offroad/highway.png",
  olympus: "/spike/offroad/olympus.png",
  belt: "/spike/offroad/belt.png",
};

/** Per-theme material tuning (belt glints get a faint self-lit lift). */
const OFFROAD_LOOK: Record<
  OffroadTheme,
  { color: number; emissive: number; emissiveIntensity: number; fallback: number }
> = {
  highway: { color: 0xffffff, emissive: 0x000000, emissiveIntensity: 0, fallback: 0x8a8070 },
  olympus: { color: 0xf4efe8, emissive: 0x000000, emissiveIntensity: 0, fallback: 0xd8d0c4 },
  belt: { color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.55, fallback: 0x1a1a2a },
};

/** Ground disc cell size target (m); the disc uses ≤ MAX_SEGS segments per side. */
const CELL_M = 2.2;
const MAX_SEGS = 300;

export function createOffroad(
  scene: THREE.Scene,
  loader: THREE.TextureLoader,
  opts: OffroadOptions = {},
): OffroadHandle {
  const radius = opts.radius ?? 150;
  const tileWorld = opts.tileWorld ?? 14;
  const cx = opts.center?.x ?? 0;
  const cz = opts.center?.z ?? 0;
  // Phones get a slightly coarser grid. At 64 segments the hills cut through the road in saw teeth.
  const phone = isPhoneDevice();
  const segs = phone
    ? 230
    : Math.min(MAX_SEGS, Math.max(128, Math.ceil((radius * 2) / CELL_M)));

  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2, segs, segs);
  geo.rotateX(-Math.PI / 2);
  geo.translate(cx, 0, cz);

  // --- heights from the shared terrain field (banked surface → wall foot → far hills) ---
  const field = opts.curve ? groundFieldFor(opts.curve) : null;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const roadDist = new Float32Array(pos.count);
  // One lookup per vertex, then a blur across neighbouring vertices. Blurring by resampling the field
  // 26 times per vertex froze desktops for a minute or more, long enough for file loads to time out.
  const raw = new Float32Array(pos.count).fill(-0.5);
  if (field) for (let i = 0; i < pos.count; i++) {
    const s = field.sampleQuick(pos.getX(i), pos.getZ(i));
    raw[i] = s.y;
    roadDist[i] = s.edgeDist;
  }
  const hard = (opts.curve as unknown as { userData?: { groundDeck?: string } } | undefined)?.userData?.groundDeck === "lowest";
  const row = segs + 1;
  const reach = Math.max(1, Math.round(4 / ((radius * 2) / segs)));
  const blurred = (i: number) => {
    let y = raw[i]!;
    // The road and its verge are drawn on top here, so the ground can sit lower the wider the cells are.
    if (field && !hard && roadDist[i]! < field.wallM - 1) y -= Math.max(0, (radius * 2) / segs - CELL_M) * 0.16;
    // Road, wall band and the station's stacked decks stay exact. A neighbour over 6 m off is another deck.
    if (!field || hard || roadDist[i]! <= field.wallM + 2) return y;
    const cx0 = i % row;
    const cy0 = Math.floor(i / row);
    let acc = y;
    let wt = 1;
    for (let b = -reach; b <= reach; b++) for (let a = -reach; a <= reach; a++) {
      const xx = cx0 + a;
      const yy = cy0 + b;
      if (xx < 0 || yy < 0 || xx >= row || yy >= row) continue;
      const p = raw[yy * row + xx]!;
      if (Math.abs(p - y) > 6) continue;
      acc += p;
      wt += 1;
    }
    return acc / wt;
  };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, blurred(i));
    // Radial darkening toward the rim so the disc edge melts into the horizon.
    const r = Math.hypot(x - cx, z - cz) / radius;
    const shade = 1 - 0.7 * THREE.MathUtils.smoothstep(r, 0.45, 1.0);
    colors[i * 3] = colors[i * 3 + 1] = colors[i * 3 + 2] = shade;
  }
  for (let i = 0; i < pos.count; i++) roadDist[i] = field ? Math.max(0, roadDist[i]!) : 1e3;
  pos.needsUpdate = true;
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.setAttribute("aRoadDist", new THREE.BufferAttribute(roadDist, 1));
  geo.computeVertexNormals();
  if (import.meta.env?.DEV) console.debug(`[ground] ${segs} cells of ${((radius * 2) / segs).toFixed(1)} m`);

  const mat = new THREE.MeshStandardMaterial({
    color: OFFROAD_LOOK.highway.fallback,
    roughness: 0.96,
    metalness: 0.0,
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });
  // 3 noise-mixed ground variants (A = map, B, C) + working anti-tile on A.
  const gv = applyGroundVariation(mat, { theme: "highway", loader, antiTile: true });
  const ground = new THREE.Mesh(geo, mat);
  ground.name = "spikeOffroadGround";
  ground.renderOrder = -2;
  ground.receiveShadow = true;
  scene.add(ground);

  // --- off-road band: road edge (hw) → wall, shoulder / medium / deep ---
  let band: THREE.Mesh | null = null;
  const bandMats: Partial<Record<OffroadTheme, THREE.MeshStandardMaterial>> = {};
  if (opts.curve) {
    const hwOf = (opts.curve as unknown as { userData?: { halfWidthAt?: (t: number) => number } }).userData?.halfWidthAt;
    const bandGeo = buildBandStrip(opts.curve, typeof hwOf === "function" ? { inner: (t: number) => hwOf(t) } : {});
    band = new THREE.Mesh(bandGeo, (bandMats.highway = makeBandMaterial("highway", loader)));
    band.name = "spikeOffroadBand";
    band.renderOrder = -1;
    band.receiveShadow = true;
    scene.add(band);
  }

  const cache: Partial<Record<OffroadTheme, THREE.Texture>> = {};
  const courseMats: Partial<Record<"europa" | "tranquility", THREE.MeshStandardMaterial>> = {};
  let current: OffroadTheme = "highway";
  let course = "";
  let disposed = false;

  const apply = (theme: OffroadTheme, tex: THREE.Texture | null) => {
    const look = OFFROAD_LOOK[theme];
    const quiet = course === "europa" || course === "tranquility";
    mat.map = tex;
    mat.emissiveMap = !quiet && tex && look.emissiveIntensity > 0 ? tex : null;
    mat.emissive.set(quiet ? 0x000000 : look.emissive);
    mat.emissiveIntensity = quiet ? 0 : look.emissiveIntensity;
    mat.color.set(tex ? look.color : look.fallback);
    mat.needsUpdate = true;
  };

  const setTheme = (theme: OffroadTheme) => {
    current = theme;
    gv.setTheme(theme);
    if (band && course !== "station" && course !== "europa" && course !== "tranquility") {
      band.material = bandMats[theme] ?? (bandMats[theme] = makeBandMaterial(theme, loader));
      band.visible = true;
    }
    const cached = cache[theme];
    if (cached) {
      apply(theme, cached);
      return;
    }
    apply(theme, null); // fallback tint until loaded
    loader.load(
      OFFROAD_URL[theme],
      (tex) => {
        if (disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        const rep = (radius * 2) / tileWorld;
        tex.repeat.set(rep, rep);
        tex.anisotropy = 8; // clamped by renderer caps
        tex.needsUpdate = true;
        cache[theme] = tex;
        if (current === theme) apply(theme, tex);
      },
      undefined,
      () => {
        /* keep fallback tint */
      },
    );
  };

  setTheme("highway");

  const setCourse = (id: string) => {
    course = id;
    if (!band) return;
    if (id === "station") {
      band.visible = false;
      return;
    }
    band.visible = true;
    if (id === "europa" || id === "tranquility") {
      band.material = courseMats[id] ?? (courseMats[id] = makeBandMaterial(id, loader));
      apply(current, cache[current] ?? null);
      return;
    }
    band.material = bandMats[current] ?? (bandMats[current] = makeBandMaterial(current, loader));
    apply(current, cache[current] ?? null);
  };

  return {
    setTheme,
    setCourse,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      scene.remove(ground);
      geo.dispose();
      mat.map = null;
      mat.emissiveMap = null;
      mat.dispose();
      gv.dispose();
      if (band) {
        scene.remove(band);
        band.geometry.dispose();
      }
      for (const m of Object.values(bandMats)) {
        if (!m) continue;
        for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
        m.dispose();
      }
      for (const m of Object.values(courseMats)) {
        if (!m) continue;
        for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
        m.dispose();
      }
      for (const t of Object.values(cache)) t?.dispose();
    },
  };
}

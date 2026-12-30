// R5 pack mechanics: ice, open edges, branches, pads, craters, meteors, traffic, tubes, gravity well.
// Drift tiers and the 1.8 s boost cooldown are not touched here.
import * as THREE from "three";
import { groundFieldFor } from "./spikeGround";

type Vec3 = [number, number, number];
type GripZone = { t0: number; t1: number; grip: number; blendM?: number; latMin?: number; latMax?: number; kind?: string };
type NoWall = { t0: number; t1: number; side: string; shoulderM: number; fallMarginM: number; fallDepthM: number; fallRespawnBackM: number; respawnSpeedFrac: number };
type Branch = {
  id: string; kind: string; fromT: number; toT: number; lengthM: number; aiWeight?: number;
  points: Vec3[]; widths: number[]; pointU?: number[];
  surface?: string; surfaceFromU?: number; surfaceToU?: number;
  dust?: { capMul: number; grip: number; rutLine?: { latMin: number; latMax: number; capMul: number; grip: number } };
  goreInM?: number;
};
type Pad = { t: number; t1: number; lat: number; widthM: number; kind?: string };
type Crater = { id: string; t: number; lat: number; radiusM: number; floorRadiusM?: number; depthM?: number; floorCapMul?: number; rimBump?: { speedMul: number; vertKickMps: number }; static?: boolean; born?: number; zone?: string };
type ImpactZone = { id: string; t0: number; t1: number; latMin: number; latMax: number; ratePerLap: number; radiusM: number; telegraphS: number; seed: number; skipLaps?: number[] };
type Lane = { id: string; t0: number; t1: number; lat: number; speedMps: number; count: number; kind: string; lenM: number; widthM: number; seed: number };
type Well = { center: Vec3; radiusM: number; pullMps2: number; t0: number; t1: number; excludeT?: [number, number][]; tauS: number };
type Shoulder = { t0: number; t1: number; side: string; widthM: number; capMul: number };

export type PackAdjust = {
  t: number;
  lat: number;
  hw: number | null;
  y: number | null;
  px: number | null;
  pz: number | null;
  cap: number | null;
  /** When true, an active boost multiplies the cap instead of skipping or cancelling it. */
  capScales: boolean;
  keepBoost: boolean;
  voidFall: boolean;
  respawn: { t: number; speed: number } | null;
  pad: boolean;
  bump: number;
  vy: number;
  pullX: number;
  pullZ: number;
  slip: boolean;
  hitMul: number;
  hitLock: number;
  /** On a branch. The green spline must not respawn or wall-shove the ship. */
  guided: boolean;
  /** Valles fork: the gore is off-road slowdown, not a wall. */
  wedge: boolean;
  /** Signed outer rail while wedged. Positive clamps the right, negative the left. */
  wedgeOuter: number | null;
  handOff: boolean;
  up: Vec3 | null;
  fwd: Vec3 | null;
};

type Car = { t: number; lat: number; speed: number; y: number; px: number; pz: number; airborne: boolean; boosting: boolean; boostMult: number; lap: number; dt: number; vx: number; vz: number };

const frac = (t: number) => ((t % 1) + 1) % 1;
const wrapDt = (a: number, b: number) => {
  let d = a - b;
  if (d > 0.5) d -= 1;
  if (d < -0.5) d += 1;
  return d;
};

function mulberry32(a: number) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Boost pad: chevrons running the way you drive, on a dark plate with lit edges. */
const padMaterial = (hot: boolean, wide: number, long: number) => {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: { uTime: { value: 0 }, uSize: { value: new THREE.Vector2(wide, long) }, uTint: { value: new THREE.Color(hot ? 0xff7a1a : 0x2fd8ff) } },
    vertexShader: "varying vec2 vP; uniform vec2 uSize; void main() { vP = (uv - 0.5) * uSize; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec2 vP; uniform vec2 uSize; uniform vec3 uTint; uniform float uTime;
      void main() {
        vec2 e = uSize * 0.5 - abs(vP);
        float k = fract((vP.y + abs(vP.x) * 0.55) / 2.6 - uTime * 2.2);
        float w = fwidth(vP.y) / 2.6 + 0.01;
        float arrow = smoothstep(0.0, w, k) * (1.0 - smoothstep(0.42, 0.42 + w, k)) * smoothstep(0.25, 0.45, e.x);
        float edge = 1.0 - smoothstep(0.12, 0.2, min(e.x, e.y));
        float run = 0.55 + 0.45 * vP.y / uSize.y + 0.25 * sin(uTime * 9.0);
        vec3 c = vec3(0.02, 0.03, 0.05) + uTint * (arrow * (1.2 + run) + edge * 1.8);
        gl_FragColor = vec4(c, max(0.72, max(arrow, edge)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return mat;
};

export function mountPackMech(curve: THREE.Curve<THREE.Vector3>, scene: THREE.Scene, topSpeed: number) {
  const pack = ((curve as unknown as { userData?: { pack?: Record<string, unknown> } }).userData?.pack ?? {}) as Record<string, unknown>;
  const meta = (pack.meta ?? {}) as { lapM?: number; kickers?: { tRamp0: number; tLip: number; minGripFromM?: number }[]; checkpoints?: number[] };
  const lapM = meta.lapM || Math.max(1, curve.getLength());
  const gripZones = (pack.gripZones as GripZone[] | undefined) ?? [];
  const noWall = (pack.noWall as NoWall[] | undefined) ?? [];
  const branches = (pack.branches as Branch[] | undefined) ?? [];
  const pads = (pack.boostPads as Pad[] | undefined) ?? [];
  const craters: Crater[] = ((pack.craters as Crater[] | undefined) ?? []).map((c) => ({ ...c, static: c.static !== false, floorRadiusM: c.floorRadiusM ?? c.radiusM * 0.7 }));
  const zones = (pack.impactZones as ImpactZone[] | undefined) ?? [];
  const limits = (pack.impactLimits as { maxSpawned?: number; fadeS?: number } | undefined) ?? {};
  const lanes = (pack.trafficLanes as Lane[] | undefined) ?? [];
  const wells = (pack.gravityWells as Well[] | undefined) ?? [];
  const shoulders = (pack.wellShoulders as Shoulder[] | undefined) ?? [];
  const over = pack.overpass as { upperRangeT?: [number, number]; lowerRangeT?: [number, number] } | undefined;

  const noop = gripZones.length + noWall.length + branches.length + pads.length + craters.length + zones.length + lanes.length + wells.length === 0;

  const group = new THREE.Group();
  group.name = "packMech";
  scene.add(group);

  // Branch polylines + a visible ribbon so the split is a road, not a wall.
  const branchGeom = branches.map((b) => {
    const pts = b.points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    const u = b.pointU ?? pts.map((_, i) => (i / Math.max(1, pts.length - 1)) * b.lengthM);
    const mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>(
      new THREE.BoxGeometry(0.01, 0.01, 0.01),
      new THREE.MeshStandardMaterial({ color: b.surface === "dust" ? 0x8a5a32 : 0x3a4a62, roughness: 0.85, metalness: 0.05 }),
    );
    const segs = Math.max(2, pts.length - 1);
    const positions: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[Math.max(0, i - 1)]!;
      const next = pts[Math.min(pts.length - 1, i + 1)]!;
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const len = Math.hypot(tx, tz) || 1;
      const rx = -tz / len;
      const rz = tx / len;
      const hw = (b.widths[i] ?? 24) * 0.5;
      const y = pts[i]!.y + 0.08;
      positions.push(pts[i]!.x + rx * hw, y, pts[i]!.z + rz * hw, pts[i]!.x - rx * hw, y, pts[i]!.z - rz * hw);
      if (i < pts.length - 1) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    mesh.geometry.dispose();
    mesh.geometry = geo;
    mesh.name = "packBranch";
    group.add(mesh);
    return { b, pts, u, segs };
  });

  const iceMat = new THREE.MeshBasicMaterial({ color: 0x0e3e54, transparent: true, opacity: 0.45, depthWrite: false });
  for (const z of gripZones) {
    if (z.kind !== "blackice" && z.kind !== "ice" && z.kind !== "slush") continue;
    const col = z.kind === "blackice" ? 0x0e3e54 : z.kind === "slush" ? 0x5fa8a0 : 0x1a6a78;
    const n = 6;
    for (let i = 0; i < n; i++) {
      const t = z.t0 + ((z.t1 - z.t0) * (i + 0.5)) / n;
      const p = curve.getPointAt(frac(t));
      const tan = curve.getTangentAt(frac(t));
      const m = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(4, (z.latMax ?? 8) - (z.latMin ?? -8)), lapM * (z.t1 - z.t0) / n), iceMat.clone());
      (m.material as THREE.MeshBasicMaterial).color.setHex(col);
      m.rotation.x = -Math.PI / 2;
      m.position.set(p.x, p.y + 0.12, p.z);
      m.rotation.z = -Math.atan2(tan.x, tan.z);
      group.add(m);
    }
  }

  const field = groundFieldFor(curve);
  for (const pad of pads) {
    // Laid on the road surface, so it follows the camber and any slope.
    const long = Math.max(3, (pad.t1 - pad.t) * lapM);
    const geo = new THREE.PlaneGeometry(pad.widthM, long, 4, 6);
    const at = geo.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < at.count; i++) {
      const u = frac(pad.t + (at.getY(i) / long) * (pad.t1 - pad.t));
      const c = curve.getPointAt(u);
      const d = curve.getTangentAt(u);
      const l = Math.hypot(d.x, d.z) || 1;
      const side = pad.lat + at.getX(i);
      const x = c.x + (-d.z / l) * side;
      const z = c.z + (d.x / l) * side;
      const y = field.surfaceYAt(x, z);
      at.setXYZ(i, x, (Math.abs(y - c.y) < 5 ? y : c.y) + 0.07, z);
    }
    const m = new THREE.Mesh(geo, padMaterial(pad.kind === "apexRisk", pad.widthM, long));
    m.frustumCulled = false;
    m.onBeforeRender = () => { (m.material as THREE.ShaderMaterial).uniforms.uTime!.value = (performance.now() / 1000) % 1000; };
    group.add(m);
  }

  const craterMesh = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 18), new THREE.MeshBasicMaterial({ color: 0x6a3a14, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }), 16);
  craterMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  craterMesh.count = 0;
  group.add(craterMesh);
  const ringMesh = new THREE.InstancedMesh(new THREE.RingGeometry(0.86, 1, 20), new THREE.MeshBasicMaterial({ color: 0xff8a00, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }), 6);
  ringMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  ringMesh.count = 0;
  group.add(ringMesh);
  const dummy = new THREE.Object3D();

  type Tele = { zone: string; t: number; lat: number; r: number; left: number; total: number };
  const teles: Tele[] = [];
  const planned = new Set<string>();
  const craterBumpAt = new Map<string, number>();

  type Veh = { lane: Lane; s: number; fade: number; mesh: THREE.Mesh; alive: boolean };
  const vehs: Veh[] = [];
  const rndLane = new Map<string, () => number>();
  for (const lane of lanes) rndLane.set(lane.id, mulberry32(lane.seed >>> 0));
  let trafficInited = false;
  // Traffic bodies: a pointed shuttle, or a tug pulling round tanks. Nose toward +Z, sized to the lane's hit box.
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0c1118, roughness: 0.12, metalness: 0.7 });
  const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.35, 0.12) });
  const headMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.6, 3) });
  const partCache = new Map<string, THREE.BufferGeometry>();
  /** Rounded body: power < 1 squares it off a little, `nose` narrows the front. */
  const pod = (w: number, h: number, l: number, power: number, nose: number) => {
    const key = [w, h, l, power, nose].join("|");
    const hit = partCache.get(key);
    if (hit) return hit;
    const g = new THREE.SphereGeometry(1, 28, 18);
    const at = g.getAttribute("position") as THREE.BufferAttribute;
    const bend = (v: number) => Math.sign(v) * Math.abs(v) ** power;
    for (let i = 0; i < at.count; i++) {
      const z = bend(at.getZ(i));
      const slim = 1 - nose * Math.max(0, z) ** 1.6;
      at.setXYZ(i, bend(at.getX(i)) * (w / 2) * slim, bend(at.getY(i)) * (h / 2) * (1 - nose * 0.7 * Math.max(0, z) ** 1.6), z * (l / 2));
    }
    g.computeVertexNormals();
    partCache.set(key, g);
    return g;
  };
  const trafficShip = (shuttle: boolean, w: number, l: number, paint: THREE.Material) => {
    const part = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
      const c = new THREE.Mesh(g, m);
      c.position.set(x, y, z);
      return c;
    };
    if (shuttle) {
      const body = new THREE.Mesh(pod(w * 0.78, 1.5, l, 0.72, 0.62), paint);
      body.add(part(pod(w * 0.5, 0.8, l * 0.42, 0.85, 0.5), darkMat, 0, 0.55, l * 0.12));
      for (const side of [-1, 1]) {
        body.add(part(pod(w * 0.24, 0.6, l * 0.62, 0.8, 0.45), paint, side * w * 0.38, -0.25, -l * 0.16));
        body.add(part(pod(w * 0.14, 0.34, 0.3, 1, 0), tailMat, side * w * 0.38, -0.25, -l * 0.47));
        body.add(part(pod(w * 0.1, 0.12, 0.4, 1, 0), headMat, side * w * 0.17, -0.1, l * 0.4));
      }
      return body;
    }
    const cab = l * 0.26;
    const body = new THREE.Mesh(pod(w * 0.5, 0.36, l * 0.96, 0.6, 0), darkMat);
    body.add(part(pod(w * 0.86, 1.7, cab, 0.7, 0.42), paint, 0, 0.25, l / 2 - cab / 2));
    // Wraparound windshield, a light bar under it, headlights and cab roof beacons.
    body.add(part(pod(w * 0.74, 0.72, cab * 0.86, 0.72, 0.3), darkMat, 0, 0.66, l / 2 - cab * 0.4));
    body.add(part(pod(w * 0.5, 0.09, cab * 0.2, 0.7, 0), headMat, 0, 0.16, l / 2 - cab * 0.12));
    for (const side of [-1, 1]) {
      body.add(part(pod(w * 0.13, 0.2, 0.36, 0.9, 0), headMat, side * w * 0.2, -0.16, l / 2 - cab * 0.1));
      body.add(part(pod(w * 0.1, 1.1, cab * 0.5, 0.7, 0.2), darkMat, side * w * 0.42, 0.1, l / 2 - cab * 0.75));
      body.add(part(pod(0.16, 0.12, 0.3, 1, 0), tailMat, side * w * 0.22, 1.12, l / 2 - cab * 0.7));
    }
    const tanks = Math.max(2, Math.round((l - cab) / 3.4));
    const each = (l - cab) / tanks;
    for (let i = 0; i < tanks; i++) {
      const z = -l / 2 + each * (i + 0.5);
      body.add(part(pod(w * 0.92, 1.75, each * 0.95, 0.62, 0), paint, 0, 0.3, z));
      body.add(part(pod(w * 0.95, 1.81, each * 0.16, 0.8, 0), darkMat, 0, 0.3, z));
      for (const side of [-1, 1]) body.add(part(pod(0.1, 0.1, each * 0.6, 1, 0), headMat, side * w * 0.46, 0.3, z));
    }
    for (const side of [-1, 1]) body.add(part(pod(w * 0.16, 0.3, 0.3, 1, 0), tailMat, side * w * 0.3, 0.2, -l / 2));
    return body;
  };
  const haulerMat = new THREE.MeshStandardMaterial({ color: 0xc9842a, roughness: 0.45, metalness: 0.35 });
  const shuttleMat = new THREE.MeshStandardMaterial({ color: 0x4aa0ff, roughness: 0.4, metalness: 0.4 });

  let vp = 0;
  let slipT = 0;
  let padCd = 0;
  const rivalRoute = new Map<number, string>();
  const rivalPadCd = new Map<number, number>();

  const hwAt = (t: number) => {
    const fn = (curve as unknown as { userData?: { halfWidthAt?: (t: number) => number } }).userData?.halfWidthAt;
    return fn ? fn(frac(t)) : 12;
  };
  const frameOf = (t: number) => {
    const u = frac(t);
    const p = curve.getPointAt(u);
    const tan = curve.getTangentAt(u).normalize();
    const right = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
    return { p, tan, right };
  };

  function gripAt(t: number, lat: number) {
    const u = frac(t);
    const s = u * lapM;
    let g = 1;
    for (const z of gripZones) {
      if (z.latMin != null && lat < z.latMin) continue;
      if (z.latMax != null && lat > z.latMax) continue;
      const s0 = z.t0 * lapM;
      const s1 = z.t1 * lapM;
      const blend = z.blendM ?? 10;
      let f = 0;
      if (s >= s0 && s <= s1) f = Math.min(1, (s - s0) / blend, (s1 - s) / blend);
      if (f > 0) g = Math.min(g, 1 - (1 - z.grip) * f);
    }
    for (const k of meta.kickers ?? []) {
      const back = Math.abs(k.minGripFromM ?? 20);
      if (s >= k.tRamp0 * lapM - back && s <= k.tLip * lapM) g = Math.max(g, 0.8);
    }
    return g;
  }

  function projectBranch(bg: (typeof branchGeom)[number], px: number, pz: number) {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < bg.pts.length - 1; i++) {
      const a = bg.pts[i]!;
      const b = bg.pts[i + 1]!;
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const ab2 = abx * abx + abz * abz || 1;
      let f = ((px - a.x) * abx + (pz - a.z) * abz) / ab2;
      f = Math.max(0, Math.min(1, f));
      const x = a.x + abx * f;
      const z = a.z + abz * f;
      const d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i + f;
      }
    }
    const i = Math.min(bg.pts.length - 2, Math.floor(best));
    const f = best - i;
    const a = bg.pts[i]!;
    const b = bg.pts[i + 1]!;
    const tx = b.x - a.x;
    const tz = b.z - a.z;
    const len = Math.hypot(tx, tz) || 1;
    const rx = -tz / len;
    const rz = tx / len;
    const x = a.x + tx * f;
    const z = a.z + tz * f;
    const lat = (px - x) * rx + (pz - z) * rz;
    const u0 = bg.u[i] ?? 0;
    const u1 = bg.u[i + 1] ?? u0;
    const u = u0 + (u1 - u0) * f;
    const y = a.y + (b.y - a.y) * f;
    const hw = ((bg.b.widths[i] ?? 24) + ((bg.b.widths[i + 1] ?? bg.b.widths[i] ?? 24) - (bg.b.widths[i] ?? 24)) * f) * 0.5;
    return { dist: Math.sqrt(bestD), lat, u, y, hw, x, z, rx, rz };
  }

  function branchState(px: number, pz: number, hint: string | null) {
    let best: { id: string; d: number; lat: number; u: number; y: number; hw: number; t: number; cap: number | null; grip: number; scales: boolean } | null = null;
    for (const bg of branchGeom) {
      const pr = projectBranch(bg, px, pz);
      const span = bg.b.toT - bg.b.fromT;
      const t = bg.b.fromT + (bg.u[bg.u.length - 1] ? pr.u / bg.u[bg.u.length - 1]! : 0) * span;
      const onRibbon = Math.abs(pr.lat) < pr.hw + 5;
      if (!onRibbon && hint !== bg.b.id) continue;
      const d = pr.dist;
      if (!best || d < best.d) {
        let cap: number | null = null;
        let grip = 1;
        let scales = false;
        const dust = bg.b.dust;
        if (dust && pr.u >= (bg.b.surfaceFromU ?? 0) && pr.u <= (bg.b.surfaceToU ?? bg.b.lengthM)) {
          const rut = dust.rutLine && pr.lat >= dust.rutLine.latMin && pr.lat <= dust.rutLine.latMax;
          cap = rut ? dust.rutLine!.capMul : dust.capMul;
          grip = rut ? dust.rutLine!.grip : dust.grip;
          scales = true;
        }
        best = { id: bg.b.id, d, lat: pr.lat, u: pr.u, y: pr.y, hw: pr.hw, t, cap, grip, scales };
      }
    }
    if (!best) return null;
    if (hint && hint !== "main" && best.id !== hint && best.d > 2) {
      const stay = branchGeom.find((g) => g.b.id === hint);
      if (stay) {
        const pr = projectBranch(stay, px, pz);
        if (Math.abs(pr.lat) < pr.hw + 8) best = { ...best, id: hint, d: pr.dist, lat: pr.lat, y: pr.y, hw: pr.hw, t: stay.b.fromT + (pr.u / (stay.u[stay.u.length - 1] || 1)) * (stay.b.toT - stay.b.fromT), cap: best.cap, grip: best.grip, scales: best.scales };
      }
    }
    return best;
  }

  function openFall(t: number, lat: number) {
    const u = frac(t);
    const hw = hwAt(u);
    for (const w of noWall) {
      if (u < w.t0 || u > w.t1) continue;
      const side = w.side === "right" ? 1 : -1;
      if (Math.sign(lat || side) !== side && Math.abs(lat) > 0.2) continue;
      if (side > 0 && lat < 0) continue;
      if (side < 0 && lat > 0) continue;
      const limit = hw + w.shoulderM + (w.fallMarginM ?? 0.6);
      if (Math.abs(lat) > limit) return w;
    }
    return null;
  }

  function craterHit(t: number, lat: number) {
    const u = frac(t);
    let cap: number | null = null;
    let dip = 0;
    let bump = 1;
    let vy = 0;
    for (const c of craters) {
      const ds = wrapDt(u, c.t) * lapM;
      const dl = lat - c.lat;
      const d = Math.hypot(ds, dl);
      const floor = c.floorRadiusM ?? c.radiusM * 0.7;
      if (d <= floor) {
        cap = Math.min(cap ?? 1, c.floorCapMul ?? 0.85);
        const k = d / Math.max(0.01, floor);
        dip = Math.max(dip, (c.depthM ?? 0.6) * 0.5 * (1 + Math.cos(Math.PI * k)));
      } else if (d <= c.radiusM) {
        const key = c.id;
        const now = performance.now() / 1000;
        if (now - (craterBumpAt.get(key) ?? 0) > 0.25) {
          craterBumpAt.set(key, now);
          bump *= c.rimBump?.speedMul ?? 0.97;
          vy += c.rimBump?.vertKickMps ?? 1.5;
        }
      }
    }
    return { cap, dip, bump, vy };
  }

  function shoulderCap(t: number, lat: number) {
    const u = frac(t);
    const hw = hwAt(u);
    for (const s of shoulders) {
      if (u < s.t0 || u > s.t1) continue;
      const inside = s.side === "right" ? lat > hw - s.widthM && lat < hw + 1 : lat < -(hw - s.widthM) && lat > -(hw + 1);
      if (inside) return s.capMul;
    }
    return null;
  }

  const playerRoute = { id: "main" as string };

  function adjust(car: Car): PackAdjust {
    const out: PackAdjust = {
      t: car.t, lat: car.lat, hw: null, y: null, px: null, pz: null,
      cap: null, capScales: false, keepBoost: false, voidFall: false, respawn: null,
      pad: false, bump: 1, vy: 0, pullX: 0, pullZ: 0, slip: false, hitMul: 1, hitLock: 0, guided: false, wedge: false, wedgeOuter: null, handOff: false, up: null, fwd: null,
    };
    if (noop) return out;
    padCd = Math.max(0, padCd - car.dt);
    const u = frac(car.t);

    const br = branchGeom.length ? branchState(car.px, car.pz, playerRoute.id) : null;
    // Take a branch only when the ship is closer to it than to the main line.
    // Sticking at the fork used to apply the branch lateral while the ship was
    // still on the main road, and the wall clamp then threw it out of bounds.
    if (br && br.d + 0.8 < Math.abs(car.lat)) {
      playerRoute.id = br.id;
      out.t = br.t;
      out.lat = br.lat;
      out.hw = br.hw;
      out.y = br.y;
      out.guided = true;
      if (br.cap != null) {
        out.cap = br.cap;
        out.capScales = br.scales;
        out.keepBoost = true;
      }
    } else playerRoute.id = "main";

    const fall = openFall(out.t, out.lat);
    if (noWall.some((w) => frac(out.t) >= w.t0 && frac(out.t) <= w.t1)) out.hw = hwAt(out.t) + 40;
    if (fall && !car.airborne) out.voidFall = true;
    if (fall && car.y < (out.y ?? 0) - (fall.fallDepthM ?? 4) - 0.2) {
      const back = (fall.fallRespawnBackM ?? 40) / lapM;
      out.respawn = { t: frac(out.t - back), speed: topSpeed * (fall.respawnSpeedFrac ?? 0.6) };
    }

    // Valles fork, sM 600–688. The V between the roads is off-road slowdown only.
    // Outer rails stay: main right +17 m, branch left −(10.25 + 5) m.
    {
      const sM = frac(out.t) * lapM;
      if (sM >= 600 && sM <= 688) {
        if (playerRoute.id === "main" && out.lat < -hwAt(out.t)) {
          out.guided = true;
          out.wedge = true;
          out.wedgeOuter = 17;
          out.voidFall = false;
          out.respawn = null;
        } else if (playerRoute.id !== "main") {
          out.guided = true;
          out.wedge = true;
          out.wedgeOuter = -(10.25 + 5);
          out.voidFall = false;
          out.respawn = null;
        }
      }
    }

    if (!car.airborne && padCd <= 0) {
      for (const pad of pads) {
        if (u >= pad.t && u <= pad.t1 && Math.abs(car.lat - pad.lat) < pad.widthM / 2) {
          out.pad = true;
          padCd = 0.5;
          break;
        }
      }
    }

    const ch = craterHit(out.t, out.lat);
    if (ch.cap != null && !car.airborne) {
      out.cap = out.cap == null ? ch.cap : Math.min(out.cap, ch.cap);
      out.keepBoost = true;
    }
    if (ch.dip && out.y == null) out.y = car.y - ch.dip;
    out.bump *= ch.bump;
    out.vy += ch.vy;

    const sh = shoulderCap(out.t, out.lat);
    if (sh != null) out.cap = out.cap == null ? sh : Math.min(out.cap, sh);

    for (const w of wells) {
      if (car.airborne || u < w.t0 || u > w.t1) continue;
      if ((w.excludeT ?? []).some(([a, b]) => u >= a && u <= b)) continue;
      const dx = w.center[0] - car.px;
      const dz = w.center[2] - car.pz;
      const d = Math.hypot(dx, dz);
      const a = w.pullMps2 * Math.max(0, 1 - d / w.radiusM);
      const fr = frameOf(u);
      const aLat = d > 0.01 ? (a * (dx * fr.right.x + dz * fr.right.z)) / d : 0;
      const tau = w.tauS || 0.6;
      vp += (aLat - vp / tau) * car.dt;
      out.pullX += fr.right.x * vp * car.dt;
      out.pullZ += fr.right.z * vp * car.dt;
    }
    if (!wells.length || car.airborne) vp += (0 - vp) * Math.min(1, car.dt * 2);

    // Traffic slipstream: 0.8–18 m behind a hauler, inside its width.
    let drafting = false;
    const ps = u * lapM + car.lap * lapM;
    for (const v of vehs) {
      if (!v.alive || v.fade < 1 || v.lane.kind !== "hauler") continue;
      const vs = v.s + car.lap * lapM;
      let gap = ps - vs;
      if (gap > lapM / 2) gap -= lapM;
      if (gap < -lapM / 2) gap += lapM;
      const behind = -gap;
      if (behind >= 0.8 && behind <= 18 && Math.abs(car.lat - v.lane.lat) < v.lane.widthM / 2) drafting = true;
      const along = wrapDt(u, v.s / lapM) * lapM;
      if (Math.abs(along) < v.lane.lenM / 2 + 1.2 && Math.abs(car.lat - v.lane.lat) < v.lane.widthM / 2 + 1.17) {
        out.hitMul = 0.6;
        out.lat += Math.sign(car.lat - v.lane.lat || 1) * 0.6;
      }
    }
    if (drafting && !car.airborne) {
      slipT += car.dt;
      if (slipT >= 0.35) {
        out.slip = true;
        slipT = 0;
      }
    } else slipT = Math.max(0, slipT - car.dt);

    return out;
  }

  function stepWorld(dt: number, leaderT: number, leaderLap: number, racing: boolean) {
    if (!racing) return;
    const u = frac(leaderT);
    const sLead = u * lapM;

    if (!trafficInited && lanes.length) {
      trafficInited = true;
      for (const lane of lanes) {
        const rnd = rndLane.get(lane.id)!;
        const a = 110;
        const span = lane.t1 * lapM - 20 - a;
        for (let i = 0; i < lane.count; i++) {
          let s = a + ((i + 0.2 + 0.6 * rnd()) / lane.count) * span;
          const mesh = trafficShip(lane.kind === "shuttle", lane.widthM, lane.lenM, lane.kind === "shuttle" ? shuttleMat : haulerMat);
          group.add(mesh);
          vehs.push({ lane, s, fade: 1, mesh, alive: true });
        }
      }
    }
    for (const v of vehs) {
      v.s += v.lane.speedMps * dt;
      if (v.s >= v.lane.t1 * lapM) v.s = v.lane.t0 * lapM + 30;
      const fr = frameOf(v.s / lapM);
      v.mesh.position.copy(fr.p).addScaledVector(fr.right, v.lane.lat);
      v.mesh.position.y += 0.9;
      v.mesh.rotation.y = Math.atan2(fr.tan.x, fr.tan.z);
    }

    for (const z of zones) {
      const key = `${z.id}:${leaderLap}`;
      const entry = z.t0 * lapM - 60;
      if (sLead >= entry && !planned.has(key) && !(z.skipLaps ?? []).includes(leaderLap)) {
        planned.add(key);
        for (let i = craters.length - 1; i >= 0; i--) if (craters[i]!.zone === z.id && !craters[i]!.static) craters.splice(i, 1);
        const rnd = mulberry32((z.seed ^ leaderLap) >>> 0);
        for (let n = 0; n < z.ratePerLap; n++) {
          let placed = false;
          for (let tryN = 0; tryN < 8 && !placed; tryN++) {
            const u0 = rnd();
            const u1 = rnd();
            const u2 = rnd();
            rnd();
            rnd();
            const t = z.t0 + u0 * (z.t1 - z.t0);
            const hw = hwAt(t);
            const side = u1 >= 0.5 ? 1 : -1;
            const R = z.radiusM;
            const lo = Math.max(0, R + 7 - hw);
            const hi = Math.min(Math.max(Math.abs(z.latMin), Math.abs(z.latMax)), hw + 3 - R);
            if (hi < lo) continue;
            const lat = side * (lo + u2 * (hi - lo));
            teles.push({ zone: z.id, t, lat, r: R, left: z.telegraphS, total: z.telegraphS });
            placed = true;
          }
        }
      }
    }
    for (let i = teles.length - 1; i >= 0; i--) {
      const tele = teles[i]!;
      tele.left -= dt;
      if (tele.left > 0) continue;
      teles.splice(i, 1);
      const spawned = craters.filter((c) => !c.static);
      const capN = limits.maxSpawned ?? 8;
      if (spawned.length >= capN) {
        const oldest = spawned[0];
        if (oldest) craters.splice(craters.indexOf(oldest), 1);
      }
      craters.push({ id: `${tele.zone}-${leaderLap}-${i}`, t: tele.t, lat: tele.lat, radiusM: tele.r, floorRadiusM: tele.r * 0.7, depthM: 0.6, floorCapMul: 0.85, rimBump: { speedMul: 0.97, vertKickMps: 1.5 }, static: false, zone: tele.zone, born: 1 });
    }
    paintCrater();
  }

  function paintCrater() {
    craterMesh.count = Math.min(craters.length, 16);
    craters.slice(0, 16).forEach((c, i) => {
      const fr = frameOf(c.t);
      dummy.position.copy(fr.p).addScaledVector(fr.right, c.lat);
      dummy.position.y += 0.2;
      dummy.scale.set(c.radiusM, c.radiusM, 1);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      craterMesh.setMatrixAt(i, dummy.matrix);
    });
    craterMesh.instanceMatrix.needsUpdate = true;
    ringMesh.count = Math.min(teles.length, 6);
    teles.slice(0, 6).forEach((tele, i) => {
      const k = 0.2 + 0.8 * (1 - tele.left / tele.total);
      const fr = frameOf(tele.t);
      dummy.position.copy(fr.p).addScaledVector(fr.right, tele.lat);
      dummy.position.y += 0.35;
      dummy.scale.set(tele.r * k, tele.r * k, 1);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      ringMesh.setMatrixAt(i, dummy.matrix);
    });
    ringMesh.instanceMatrix.needsUpdate = true;
  }

  function meteorHits(cars: { t: number; lat: number; airborne: boolean }[]) {
    const hits: number[] = [];
    for (const tele of teles) {
      if (tele.left > 0) continue;
    }
    // Hits are applied at the moment a telegraph is removed, inside stepWorld, via a side channel.
    return hits;
    void cars;
  }

  const pendingHits: { t: number; lat: number; r: number }[] = [];
  const origPush = craters.push.bind(craters);
  // Record impact centres as the crater is created (see stepWorld). Players are tested by the caller via takeHits.
  function takeHits(t: number, lat: number, airborne: boolean) {
    if (airborne) return false;
    for (let i = pendingHits.length - 1; i >= 0; i--) {
      const h = pendingHits[i]!;
      const d = Math.hypot(wrapDt(frac(t), h.t) * lapM, lat - h.lat);
      pendingHits.splice(i, 1);
      if (d <= h.r) return true;
    }
    return false;
  }

  // Patch crater creation to also record a one-frame hit. Done by wrapping push above is unused;
  // stepWorld pushes directly. Record there instead — re-read the push in stepWorld... I'll collect from new craters born this frame.
  let seenCraters = craters.length;
  function freshHits(t: number, lat: number, airborne: boolean) {
    let hit = false;
    for (let i = seenCraters; i < craters.length; i++) {
      const c = craters[i]!;
      if (c.static) continue;
      const d = Math.hypot(wrapDt(frac(t), c.t) * lapM, lat - c.lat);
      if (!airborne && d <= c.radiusM) hit = true;
    }
    return hit;
  }
  function commitHits() {
    seenCraters = craters.length;
  }

  function rivalSteer(info: { index: number; t: number; lat: number; speed: number; target: number; hw: number }) {
    let target = info.target;
    const g = gripAt(info.t, info.lat);
    for (const z of gripZones) {
      if (z.latMin == null) continue;
      const u = frac(info.t);
      if (u < z.t0 || u > z.t1) continue;
      if (info.index % 4 === 0) continue;
      if (target > (z.latMin ?? -99) && target < (z.latMax ?? 99)) target = (z.latMin ?? 0) > 0 ? (z.latMin! - 1.5) : (z.latMax! + 1.5);
    }
    if (g < 0.95 && info.index % 4 !== 0) target *= 0.85;
    for (const w of noWall) {
      const u = frac(info.t);
      if (u < w.t0 || u > w.t1) continue;
      const margin = info.speed > 22 ? 4 : 3;
      target = Math.max(-info.hw + margin, Math.min(info.hw - margin, target));
    }
    for (const c of craters) {
      const ds = wrapDt(frac(info.t), c.t) * lapM;
      if (ds < -4 || ds > 28) continue;
      const floor = (c.floorRadiusM ?? c.radiusM * 0.7) + 1.5;
      if (Math.abs(target - c.lat) < floor) target += Math.sign(target - c.lat || -Math.sign(c.lat) || 1) * Math.min(6, floor);
    }
    for (const v of vehs) {
      if (!v.alive) continue;
      const d = wrapDt(v.s / lapM, frac(info.t)) * lapM;
      if (d < -2 || d > 18) continue;
      const half = v.lane.widthM / 2 + 1.6;
      if (Math.abs(target - v.lane.lat) < half) target = v.lane.lat + Math.sign(target - v.lane.lat || (info.index % 2 ? 1 : -1)) * (half + 1.2);
    }
    for (const pad of pads) {
      if (Math.abs(wrapDt(frac(info.t), pad.t)) * lapM < 24 && info.index % 3 !== 2) target = pad.lat;
    }
    if (wells.length) {
      const u = frac(info.t);
      if (u > wells[0]!.t0 && u < wells[0]!.t1) target = Math.max(target, 0);
    }
    return target;
  }

  function rivalSpeed(info: { index: number; t: number; lat: number; speed: number; dt: number }) {
    let speed = info.speed;
    const g = gripAt(info.t, info.lat);
    if (g < 0.98) {
      const cap = topSpeed * Math.sqrt(g);
      if (speed > cap) speed = Math.max(cap, speed - 12 * info.dt);
    }
    const route = rivalRoute.get(info.index);
    const bg = branchGeom.find((b) => b.b.id === route);
    if (bg?.b.dust && route) {
      const cap = topSpeed * bg.b.dust.capMul * (info.speed > topSpeed * 0.5 ? 1 : 1);
      if (speed > cap) speed = Math.max(cap, speed - 40 * info.dt);
    }
    const ch = craterHit(info.t, info.lat);
    if (ch.cap != null && speed > topSpeed * ch.cap) speed = Math.max(topSpeed * ch.cap, speed - 40 * info.dt);
    return speed;
  }

  function rivalPlace(r: { progress: number; lateral: number; speed: number; id: string; group: THREE.Group }, index: number) {
    const u = frac(r.progress);
    const fork = branches.find((b) => Math.abs(wrapDt(u, b.fromT)) * lapM < 70 && Math.abs(wrapDt(u, b.fromT)) * lapM > 40);
    if (fork && !rivalRoute.get(index)) {
      const roll = ((index * 17 + Math.floor(r.progress)) % 100) / 100;
      const take = fork.kind === "shortcut" ? roll < (fork.aiWeight ?? 0.15) * 0.5 : roll < (fork.aiWeight ?? 0.5);
      rivalRoute.set(index, take ? fork.id : "main");
    }
    const route = rivalRoute.get(index);
    const bg = branchGeom.find((b) => b.b.id === route);
    if (bg && u >= bg.b.fromT - 0.01 && u <= bg.b.toT + 0.01) {
      const span = bg.b.toT - bg.b.fromT || 1;
      const f = Math.max(0, Math.min(1, (u - bg.b.fromT) / span));
      const seg = f * (bg.pts.length - 1);
      const i = Math.min(bg.pts.length - 2, Math.floor(seg));
      const k = seg - i;
      const a = bg.pts[i]!;
      const b = bg.pts[i + 1]!;
      const tx = b.x - a.x;
      const tz = b.z - a.z;
      const len = Math.hypot(tx, tz) || 1;
      r.group.position.set(a.x + tx * k, a.y + (b.y - a.y) * k + 0.55, a.z + tz * k);
      r.group.position.x += (-tz / len) * Math.max(-4, Math.min(4, r.lateral));
      r.group.position.z += (tx / len) * Math.max(-4, Math.min(4, r.lateral));
      if (u >= bg.b.toT - 0.004) rivalRoute.delete(index);
    } else if (route === "main" || !route) {
      /* placed on the spine already */
    }
    if (wells.length) {
      const w = wells[0]!;
      if (u > w.t0 && u < w.t1 && !(w.excludeT ?? []).some(([a, b]) => u >= a && u <= b)) {
        const fr = frameOf(u);
        const dx = w.center[0] - r.group.position.x;
        const dz = w.center[2] - r.group.position.z;
        const d = Math.hypot(dx, dz) || 1;
        const a = w.pullMps2 * Math.max(0, 1 - d / w.radiusM);
        const aLat = (a * (dx * fr.right.x + dz * fr.right.z)) / d;
        r.lateral += aLat * 0.6 * 0.016;
      }
    }
    void rivalPadCd;
  }

  function gripNow(t: number, lat: number) {
    return gripAt(t, lat);
  }

  return {
    adjust, stepWorld, rivalSteer, rivalSpeed, rivalPlace, gripNow, freshHits, commitHits, takeHits, meteorHits, noop,
    probe: () => ({
      vehicles: vehs.filter((v) => v.alive).length,
      lanes: lanes.length,
      pads: pads.length,
      wells: wells.length,
      sample: vehs.slice(0, 6).map((v) => ({ kind: v.lane.kind, lat: v.lane.lat, s: Math.round(v.s) })),
    }),
    dispose() {
      scene.remove(group);
      for (const g of partCache.values()) g.dispose();
      for (const m of [darkMat, tailMat, headMat]) m.dispose();
    },
  };
  void origPush;
  void pendingHits;
}

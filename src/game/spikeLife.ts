/**
 * Things that move: air traffic over the road, searchlights, crowds at the start, fireworks, and one
 * big event per track that goes off as you arrive (a rocket launch, an eruption, a meteor strike...).
 *
 * Particles are one draw call. Each one is launched once and the graphics card flies it from there.
 */
import * as THREE from "three";
import { Kit } from "./spikeCity";

type RGB = [number, number, number];
export type EventKind = "launch" | "lava" | "geyser" | "meteor" | "flyby" | "whale" | "storm" | "fireworks";

export const EVENTS: Record<string, EventKind> = {
  valles: "launch", station: "flyby", io: "lava", europa: "geyser", tranquility: "fireworks", saturn: "meteor",
  hyperlane: "flyby", horizon: "storm", starbridge: "whale", ceres: "meteor", comet: "geyser", vesta: "meteor",
};

export type EventSite = { x: number; y: number; z: number; t: number; r: number };

type Sampler = (t: number, out: { x: number; y: number; z: number; nx: number; nz: number; hw: number }) => void;

/** Where the events go: beside the road, clear of every other stretch of it. Chosen before the city is built. */
export function pickEventSites(sample: Sampler, length: number, kind: EventKind, avoid: { x: number; z: number; r: number }[] = []): EventSite[] {
  const out: EventSite[] = [];
  const p = { x: 0, y: 0, z: 0, nx: 0, nz: 0, hw: 0 };
  const road: { x: number; z: number; hw: number }[] = [];
  const n = Math.ceil(length / 8);
  for (let i = 0; i < n; i++) {
    sample(i / n, p);
    road.push({ x: p.x, z: p.z, hw: p.hw });
  }
  for (const a of avoid) road.push({ x: a.x, z: a.z, hw: a.r });
  const over = kind === "flyby" || kind === "whale" || kind === "storm";
  const r = kind === "launch" ? 26 : 20;
  // Things that fly along the road need a straight stretch, or they cut through the towers.
  const bend = (t: number) => {
    let sum = 0;
    sample((t - 120 / length + 1) % 1, p);
    let last = Math.atan2(p.nx, p.nz);
    for (let m = -100; m <= 300; m += 20) {
      sample((((t + m / length) % 1) + 1) % 1, p);
      const a = Math.atan2(p.nx, p.nz);
      sum += Math.abs(Math.atan2(Math.sin(a - last), Math.cos(a - last)));
      last = a;
    }
    return sum;
  };
  for (const want of [0.3, 0.72]) {
    let best: EventSite | null = null;
    let score = -1e9;
    const span = over ? 14 : 5;
    for (let k = -span; k <= span; k++) for (const side of [-1, 1]) {
      const t = (want + k * 0.012 + 1) % 1;
      sample(t, p);
      const d = over ? 0 : p.hw + 46;
      const x = p.x + p.nx * side * d;
      const z = p.z + p.nz * side * d;
      let gap = 1e9;
      if (!over) for (const q of road) gap = Math.min(gap, Math.hypot(q.x - x, q.z - z) - q.hw);
      const s = over ? -bend(t) * 10 : Math.min(gap, 46) - Math.abs(k) * 0.6;
      if (s > score) {
        score = s;
        best = { x, y: p.y, z, t, r };
      }
    }
    if (best && (over || score > r + 6)) out.push(best);
  }
  return out;
}

const SPARK_VERT = /* glsl */ `
attribute vec3 aVel;
attribute vec4 aLife;   // birth, seconds, size, kind (0 spark, 1 smoke, 2 firework, 3 vapour)
attribute vec3 aTint;
uniform float uNow;
uniform float uPx;
uniform float uGravity;
varying vec4 vTint;
varying float vKind;
varying vec2 vSeed;
void main() {
  float age = uNow - aLife.x;
  float u = age / max(aLife.y, 0.01);
  vKind = aLife.w;
  vSeed = fract(position.xz * 0.137 + aVel.xy);
  if (u < 0.0 || u > 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vTint = vec4(0.0);
    return;
  }
  bool smoke = vKind > 0.5 && vKind < 1.5 || vKind > 2.5;
  float drag = smoke ? 1.1 : vKind > 1.5 ? 1.7 : 0.25;
  float fall = smoke ? -0.12 : vKind > 1.5 ? 0.45 : 1.0;
  float travel = (1.0 - exp(-drag * age)) / drag;
  vec3 p = position + aVel * travel;
  p.y -= 0.5 * uGravity * fall * age * age;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float grow = smoke ? 0.35 + 1.9 * sqrt(u) : 1.0 - 0.5 * u;
  gl_PointSize = clamp(uPx * aLife.z * grow / max(-mv.z, 1.0), smoke ? 2.0 : 1.5, 380.0);
  float fade = smoke ? smoothstep(0.0, 0.06, u) * pow(1.0 - u, 1.5) * 0.5 : pow(1.0 - u, 0.8);
  if (vKind > 1.5 && vKind < 2.5) fade *= smoothstep(0.0, 0.1, u) * 0.65 + 0.35 * sin(age * 40.0 + vSeed.x * 60.0);
  vTint = vec4(aTint, fade);
}`;
const SPARK_FRAG = /* glsl */ `
varying vec4 vTint;
varying float vKind;
varying vec2 vSeed;
uniform sampler2D uDetail;
uniform vec3 uLight;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c) * 2.0;
  bool smoke = vKind > 0.5 && vKind < 1.5 || vKind > 2.5;
  vec3 col = vTint.rgb;
  float a;
  if (smoke) {
    float n = texture2D(uDetail, gl_PointCoord * 0.3 + vSeed).b;
    float n2 = texture2D(uDetail, gl_PointCoord * 0.9 + vSeed.yx).b;
    n = n * 0.65 + n2 * 0.35;
    a = smoothstep(1.0, 0.35, r + (n - 0.5) * 1.5) * vTint.a;
    // Lit from above, darker underneath.
    col *= uLight * (0.35 + 0.7 * smoothstep(0.42, -0.4, c.y) + (n - 0.5) * 1.3);
    gl_FragColor = vec4(col, a);
  } else {
    a = (smoothstep(1.0, 0.0, r) + 1.6 * smoothstep(0.35, 0.0, r)) * vTint.a;
    gl_FragColor = vec4(col * a, 0.0);
  }
  if (vTint.a < 0.004) discard;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export type LifeHooks = {
  /** Player lap position, lap state, and where the ship is. */
  player: () => { t: number; state: string; pos: THREE.Vector3; lap: number };
  /** Power 0..1 at the player. */
  onBoom: (power: number, kind: "boom" | "rumble" | "whoosh") => void;
};

export function createLife(o: {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  sample: Sampler;
  length: number;
  kind: EventKind;
  sites: EventSite[];
  cityMaterial: THREE.Material;
  groundAt: (x: number, z: number) => number;
  detail: THREE.Texture;
  accent: RGB;
  accent2: RGB;
  dust: RGB;
  light: RGB;
  spires: THREE.Vector3[];
  phone: boolean;
  high: boolean;
  hooks: LifeHooks;
}) {
  const { scene, phone } = o;
  const group = new THREE.Group();
  group.name = "worldLife";
  scene.add(group);
  const owned: { dispose: () => void }[] = [];
  const own = <T extends { dispose: () => void }>(x: T) => {
    owned.push(x);
    return x;
  };
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const look = new THREE.Matrix4();
  const up = new THREE.Vector3(0, 1, 0);
  let now = 0;

  /* ---------- particles ---------- */
  const MAX = phone ? 900 : 3200;
  const geo = own(new THREE.BufferGeometry());
  const pos = new THREE.BufferAttribute(new Float32Array(MAX * 3), 3);
  const vel = new THREE.BufferAttribute(new Float32Array(MAX * 3), 3);
  const life = new THREE.BufferAttribute(new Float32Array(MAX * 4).fill(-99), 4);
  const tint = new THREE.BufferAttribute(new Float32Array(MAX * 3), 3);
  geo.setAttribute("position", pos);
  geo.setAttribute("aVel", vel);
  geo.setAttribute("aLife", life);
  geo.setAttribute("aTint", tint);
  const sparkMat = own(new THREE.ShaderMaterial({
    vertexShader: SPARK_VERT,
    fragmentShader: SPARK_FRAG,
    transparent: true,
    depthWrite: false,
    // One blend mode for both: smoke covers, sparks add.
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    premultipliedAlpha: true,
    uniforms: { uNow: { value: 0 }, uPx: { value: 540 }, uGravity: { value: 9 }, uDetail: { value: o.detail }, uLight: { value: new THREE.Vector3(...o.light) } },
  }));
  sparkMat.fragmentShader = SPARK_FRAG.replace("gl_FragColor = vec4(col, a);", "gl_FragColor = vec4(col * a, a);");
  const sparks = new THREE.Points(geo, sparkMat);
  sparks.frustumCulled = false;
  sparks.renderOrder = 6;
  group.add(sparks);
  let head = 0;
  let dirty = false;
  const emit = (x: number, y: number, z: number, vx: number, vy: number, vz: number, secs: number, size: number, kind: number, c: RGB, late = 0) => {
    const i = head;
    head = (head + 1) % MAX;
    pos.setXYZ(i, x, y, z);
    vel.setXYZ(i, vx, vy, vz);
    life.setXYZW(i, now + late, secs, size, kind);
    tint.setXYZ(i, c[0], c[1], c[2]);
    dirty = true;
  };
  const R = Math.random;
  const spread = () => R() * 2 - 1;
  const share = phone ? 0.35 : 1;
  const many = (n: number, f: (i: number) => void) => {
    const c = Math.max(1, Math.round(n * share));
    for (let i = 0; i < c; i++) f(i);
  };
  const firework = (x: number, y: number, z: number, c: RGB, power = 1, late = 0) => {
    many(70, () => {
      const a = R() * Math.PI * 2;
      const h = Math.acos(spread());
      const s = (17 + R() * 5) * power;
      emit(x, y, z, Math.sin(h) * Math.cos(a) * s, Math.cos(h) * s, Math.sin(h) * Math.sin(a) * s, 1.5 + R() * 0.7, 0.85, 2, [c[0] * 3, c[1] * 3, c[2] * 3], late);
    });
  };
  const show = (x: number, y: number, z: number, bursts: number) => {
    for (let i = 0; i < bursts; i++) {
      const c = R() < 0.4 ? o.accent : R() < 0.6 ? o.accent2 : ([1, 0.78, 0.35] as RGB);
      firework(x + spread() * 46, y + 34 + R() * 34, z + spread() * 46, c, 0.8 + R() * 0.7, i * 0.24 + R() * 0.2);
    }
  };

  /* ---------- a light that follows the action ---------- */
  const flash = o.high ? new THREE.PointLight(0xffffff, 0, 260, 1.4) : null;
  if (flash) group.add(flash);
  let flashFade = 3;
  const light = (x: number, y: number, z: number, c: RGB, power: number, fade = 3) => {
    if (!flash) return;
    flash.position.set(x, y, z);
    flash.color.setRGB(...c);
    flash.intensity = power;
    flashFade = fade;
  };

  /* ---------- air traffic, following the road well above it ---------- */
  const CARS = phone ? 22 : 64;
  const carBody = (() => {
    const g = own(new THREE.SphereGeometry(1, 14, 10));
    const at = g.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < at.count; i++) {
      const z = at.getZ(i);
      const slim = 1 - 0.45 * Math.max(0, z) ** 1.5;
      at.setXYZ(i, at.getX(i) * 1.05 * slim, at.getY(i) * (at.getY(i) > 0 ? 0.62 : 0.4) * slim, z * 2.7);
    }
    g.computeVertexNormals();
    return g;
  })();
  const carMat = own(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.28, metalness: 0.6 }));
  const cars = new THREE.InstancedMesh(carBody, carMat, CARS);
  const lampMat = own(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const lampGeo = own(new THREE.SphereGeometry(1, 6, 5));
  const lamps = new THREE.InstancedMesh(lampGeo, lampMat, CARS * 2);
  cars.frustumCulled = lamps.frustumCulled = false;
  own({ dispose: () => { cars.dispose(); lamps.dispose(); } });
  group.add(cars, lamps);
  const c0 = new THREE.Color();
  const fleet = Array.from({ length: CARS }, (_, i) => {
    const way = i % 2 ? 1 : -1;
    const deck = Math.floor(R() * 3);
    c0.setHSL([0.6, 0.08, 0.02, 0.55, 0.0][i % 5]!, i % 5 === 4 ? 0 : 0.55, 0.32 + R() * 0.3);
    cars.setColorAt(i, c0);
    lamps.setColorAt(i * 2, c0.setRGB(2.4, 2.5, 2.8));
    lamps.setColorAt(i * 2 + 1, c0.setRGB(2.8, 0.28, 0.14));
    return { s: R() * o.length, way, v: 34 + deck * 14 + R() * 8, lat: way * (4 + R() * 5), h: 27 + deck * 11 + R() * 3, size: 0.85 + R() * 0.6 };
  });
  // Road heights once, smoothed, so the traffic does not copy every bump.
  const M = 240;
  const track = Array.from({ length: M }, (_, i) => {
    const p = { x: 0, y: 0, z: 0, nx: 0, nz: 0, hw: 0 };
    o.sample(i / M, p);
    return p;
  });
  const sky = track.map((p, i) => {
    let y = -1e9;
    for (let k = -4; k <= 4; k++) y = Math.max(y, track[(i + k + M) % M]!.y);
    return { ...p, y };
  });
  const along = (s: number, lat: number, h: number, out: THREE.Vector3) => {
    const f = (((s / o.length) % 1) + 1) % 1 * M;
    const i = Math.floor(f);
    const u = f - i;
    const a = sky[i % M]!;
    const b = sky[(i + 1) % M]!;
    const w = sky[(i - 1 + M) % M]!;
    const x2 = sky[(i + 2) % M]!;
    const spline = (p0: number, p1: number, p2: number, p3: number) => 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u);
    const nx = a.nx + (b.nx - a.nx) * u;
    const nz = a.nz + (b.nz - a.nz) * u;
    return out.set(spline(w.x, a.x, b.x, x2.x) + nx * lat, a.y + (b.y - a.y) * u + h, spline(w.z, a.z, b.z, x2.z) + nz * lat);
  };
  const ahead = new THREE.Vector3();
  const facing = (from: THREE.Vector3, to: THREE.Vector3) => q.setFromRotationMatrix(look.lookAt(to, from, up));
  const stepCars = (dt: number) => {
    fleet.forEach((c, i) => {
      c.s += c.way * c.v * dt;
      along(c.s, c.lat, c.h, v);
      along(c.s + c.way * 7, c.lat, c.h, ahead);
      facing(v, ahead);
      cars.setMatrixAt(i, m.compose(v, q, one.setScalar(c.size)));
      const nose = ahead.sub(v).normalize();
      for (const [k, d, sz] of [[0, 2.5, 0.24], [1, -2.6, 0.34]] as const) {
        lamps.setMatrixAt(i * 2 + k, m.compose(ahead.copy(nose).multiplyScalar(d * c.size).add(v), q, one.setScalar(sz * c.size)));
        if (k === 0) nose.copy(ahead).sub(v).normalize();
      }
    });
    one.setScalar(1);
    cars.instanceMatrix.needsUpdate = true;
    lamps.instanceMatrix.needsUpdate = true;
  };

  /* ---------- searchlights from the tallest roofs ---------- */
  const beamGeo = own(new THREE.CylinderGeometry(9, 0.7, 150, 20, 1, true));
  beamGeo.translate(0, 75, 0);
  const beamMat = own(new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uTint: { value: new THREE.Vector3(...o.accent2) } },
    vertexShader: "varying float vH; varying float vE; void main() { vH = position.y / 150.0; vec4 mv = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * normal); vE = abs(dot(n, normalize(mv.xyz))); gl_Position = projectionMatrix * mv; }",
    fragmentShader: "varying float vH; varying float vE; uniform vec3 uTint; void main() { gl_FragColor = vec4((uTint * 0.5 + 0.5) * pow(1.0 - vH, 1.6) * vE * vE * 0.16, 1.0); }",
  }));
  const beams = o.spires.slice(0, phone ? 3 : 7).map((at, i) => {
    const b = new THREE.Mesh(beamGeo, beamMat);
    b.position.copy(at);
    b.renderOrder = 5;
    group.add(b);
    return { b, phase: i * 1.7, rate: 0.16 + (i % 3) * 0.05 };
  });

  /* ---------- grandstands and crowd by the start ---------- */
  const p0 = { x: 0, y: 0, z: 0, nx: 0, nz: 0, hw: 0 };
  const fans: { x: number; y: number; z: number; yaw: number }[] = [];
  for (const side of [-1, 1]) {
    const len = 54;
    const kit = new Kit(1);
    const depth = 11;
    // Raked seating, a curved roof on ribs, light along its edge. Built along local Z, facing -X.
    const rows = 6;
    for (let r = 0; r < rows; r++) {
      const x = 1 + r * 1.75;
      const y = 1.4 + r * 1.05;
      kit.sheet(1, 14, (a, b) => [x + a * 1.75, y, (b - 0.5) * len], (a, b) => [a * 2, b * len], 1, 0, false);
      kit.sheet(1, 14, (a, b) => [x, y - 1.05 + a * 1.05, (b - 0.5) * len], (a, b) => [a, b * len], 3, 0, false);
      const seats = Math.floor((len - 4) / (phone ? 2.4 : 1.15));
      for (let i = 0; i < seats; i++) if (R() < 0.9) fans.push({ x: x + 0.9 + spread() * 0.15, y, z: -len / 2 + 2 + (i + 0.5 + spread() * 0.2) * ((len - 4) / seats), yaw: side });
    }
    kit.sheet(1, 14, (a, b) => [0.9, -5 + a * 6.4, (b - 0.5) * len], (a, b) => [a * 6, b * len], 1, 0, false);
    kit.sheet(1, 14, (a, b) => [0.86, 1.05 + a * 0.22, (b - 0.5) * len], (a, b) => [a, b * len], 2, 1, false);
    const roof = (a: number, b: number): [number, number, number] => [-1.5 + a * (depth + 3), 12.4 - 2.2 * (1 - a) ** 2 + Math.cos((b - 0.5) * 2.4) * 1.6 - a * 1.6, (b - 0.5) * (len + 5)];
    kit.sheet(10, 24, roof, (a, b) => [a * 14, b * len], 1, 0, false);
    kit.sheet(10, 24, (a, b) => { const c = roof(1 - a, b); return [c[0], c[1] - 0.35, c[2]]; }, (a, b) => [a * 14, b * len], 1, 0, false);
    kit.tube(Array.from({ length: 25 }, (_, i) => roof(0, i / 24)), 0.2, 2, 5, 1);
    for (let i = 0; i <= 6; i++) {
      const b = i / 6;
      const top = roof(0.94, b);
      kit.tube([[depth + 1.6, -5, top[2]], [depth + 2.2, 7, top[2]], top, roof(0.4, b)], 0.28, 3, 6);
    }
    o.sample(((((side > 0 ? -34 : 2) / o.length) % 1) + 1) % 1, p0);
    const g = own(kit.geometry());
    g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(new Float32Array([0.3, side > 0 ? 0.2 : 0.9]), 2));
    const stand = new THREE.InstancedMesh(g, o.cityMaterial, 1);
    const x = p0.x + p0.nx * side * (p0.hw + 9.5);
    const z = p0.z + p0.nz * side * (p0.hw + 9.5);
    // Local +X points away from the road.
    const yaw = Math.atan2(-p0.nz * side, p0.nx * side);
    m.makeRotationY(yaw).setPosition(x, p0.y, z);
    stand.setMatrixAt(0, m);
    stand.frustumCulled = false;
    stand.castShadow = stand.receiveShadow = o.high;
    own({ dispose: () => stand.dispose() });
    group.add(stand);
    for (const f of fans) if (f.yaw === side) {
      v.set(f.x, f.y, f.z).applyMatrix4(m);
      f.x = v.x;
      f.y = v.y;
      f.z = v.z;
      f.yaw = yaw + 1000;
    }
  }
  // A shiba in a shirt: body, round head, muzzle, two ears, arms up. Faces the road (-X).
  const fanGeo = (() => {
    const at: number[] = [];
    const n: number[] = [];
    const fur: number[] = [];
    const idx: number[] = [];
    const part = (g: THREE.BufferGeometry, x: number, y: number, z: number, tone: number, turn = 0) => {
      g.rotateX(turn);
      g.translate(x, y, z);
      const base = at.length / 3;
      const p = g.getAttribute("position");
      const q2 = g.getAttribute("normal");
      for (let i = 0; i < p.count; i++) {
        at.push(p.getX(i), p.getY(i), p.getZ(i));
        n.push(q2.getX(i), q2.getY(i), q2.getZ(i));
        fur.push(tone);
      }
      for (let i = 0; i < g.index!.count; i++) idx.push(base + g.index!.getX(i));
      g.dispose();
    };
    const k = phone ? 6 : 9;
    part(new THREE.CapsuleGeometry(0.24, 0.34, 2, k), 0, 0.4, 0, 0);
    part(new THREE.SphereGeometry(0.23, k, k - 2), 0, 0.95, 0, 1);
    part(new THREE.SphereGeometry(0.11, 6, 5), -0.2, 0.9, 0, 2);
    for (const e of [-1, 1]) {
      part(new THREE.ConeGeometry(0.09, 0.2, 5), 0.02, 1.18, e * 0.13, 1);
      if (!phone) part(new THREE.CapsuleGeometry(0.06, 0.34, 2, 5), -0.05, 0.86, e * 0.33, 1, e * 0.35);
    }
    const g = own(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
    g.setAttribute("aFur", new THREE.Float32BufferAttribute(fur, 1));
    g.setIndex(idx);
    return g;
  })();
  const fanMat = own(new THREE.MeshLambertMaterial({ color: 0xffffff }));
  const cheer = { value: 0.4 };
  const crowdTime = { value: 0 };
  fanMat.onBeforeCompile = (s) => {
    s.uniforms.uCheer = cheer;
    s.uniforms.uTime = crowdTime;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uCheer;\nuniform float uTime;\nattribute float aFur;")
      .replace("#include <color_vertex>", `#include <color_vertex>
        float coat = fract(float(gl_InstanceID) * 0.618);
        vec3 furCol = coat < 0.6 ? vec3(0.72, 0.38, 0.13) : coat < 0.8 ? vec3(0.82, 0.66, 0.42) : vec3(0.10, 0.085, 0.08);
        if (aFur > 1.5) vColor.rgb = vec3(0.86, 0.76, 0.62);
        else if (aFur > 0.5) vColor.rgb = furCol;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        float who = float(gl_InstanceID);
        float beat = sin(uTime * (5.0 + fract(who * 0.37) * 4.0) + who * 2.1);
        transformed.y += max(beat, 0.0) * 0.42 * uCheer;
        transformed.x += sin(uTime * 1.7 + who) * 0.08 * uCheer * transformed.y;
        // A wave runs along the stand.
        transformed.y += 0.35 * uCheer * smoothstep(0.93, 1.0, sin(uTime * 1.4 - who * 0.05));`);
  };
  const crowd = new THREE.InstancedMesh(fanGeo, fanMat, fans.length);
  fans.forEach((f, i) => {
    crowd.setMatrixAt(i, m.compose(v.set(f.x, f.y, f.z), q.setFromAxisAngle(up, f.yaw), one.set(1, 0.85 + R() * 0.35, 1)));
    // Fur tones, team shirts and a few bright jackets.
    const k = R();
    crowd.setColorAt(i, k < 0.3 ? c0.setHSL(0.6, 0.2, 0.1 + R() * 0.75) : k < 0.6 ? c0.setRGB(...o.accent).lerp(new THREE.Color(1, 1, 1), 0.2) : c0.setHSL(R(), 0.55, 0.5));
  });
  one.setScalar(1);
  crowd.frustumCulled = false;
  crowd.userData.still = true;
  crowd.name = "crowd";
  own({ dispose: () => crowd.dispose() });
  group.add(crowd);

  /* ---------- the big event ---------- */
  const actors = new THREE.Group();
  group.add(actors);
  type Running = { site: EventSite; at: number; step: (age: number, dt: number) => boolean };
  let running: Running[] = [];
  const near = (x: number, z: number) => Math.max(0, 1 - Math.hypot(o.camera.position.x - x, o.camera.position.z - z) / 330);

  const rocketMesh = () => {
    const k = new Kit(1);
    const body: [number, number][] = [[1.9, 0], [2.4, 1.2], [2.5, 3], [2.5, 20], [2.2, 24], [1.4, 28], [0.5, 31], [0.01, 32]];
    k.lathe(body, 1, { soft: true, glow: 0 });
    k.lathe([[2.54, 8], [2.54, 9]], 2);
    k.lathe([[2.54, 17], [2.54, 19]], 0, { glow: 1.4 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      k.sheet(6, 6, (u, w) => {
        const b = u * Math.PI * 2;
        const out = 2 + (2.6 * (1 - w) ** 1.5 + 0.2) * (0.5 + 0.5 * Math.cos(b));
        const th = Math.sin(b) * 0.24;
        return [Math.cos(a) * out - Math.sin(a) * th, w * 7, Math.sin(a) * out + Math.cos(a) * th];
      }, (u, w) => [u * 2, w * 7], 1, 0);
    }
    const g = own(k.geometry());
    g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(new Float32Array([0.4, 0.2]), 2));
    const r = new THREE.InstancedMesh(g, o.cityMaterial, 1);
    r.setMatrixAt(0, new THREE.Matrix4());
    r.frustumCulled = false;
    own({ dispose: () => r.dispose() });
    return r;
  };
  const linerMesh = () => {
    // A very large ship: long hull, two engine pods, window rows, light lines.
    const k = new Kit(1);
    const L = 92;
    const line = (n: number, f: (u: number) => [number, number, number]) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
    const hull = (u: number) => 8.5 * Math.min(1, (u / 0.2) ** 0.6 + 0.12) * Math.min(1, ((1 - u) / 0.34) ** 0.7 + 0.02);
    k.tube(line(26, (u) => [0, 0, (u - 0.5) * L]), hull, 1, 26, 1);
    k.tube(line(18, (u) => [0, 5.5, (u * 0.46 - 0.2) * L]), (u) => 4.6 * Math.min(1, Math.sqrt(Math.max(0.001, 1 - (u * 2 - 1) ** 2)) * 1.3), 0, 18, 1.5);
    for (const s of [-1, 1]) {
      k.tube(line(14, (u) => [s * 13, -1, (u * 0.42 - 0.46) * L]), (u) => 3.4 * Math.min(1, u * 5 + 0.75) * (1 - 0.55 * u ** 3), 1, 18, 0);
      k.tube([[s * 13, -1, -0.462 * L], [s * 13, -1, -0.455 * L]], 2.7, 2, 18, 1.6);
      k.tube([[s * 6, 0, -0.26 * L], [s * 12, -0.8, -0.28 * L]], 1.4, 1, 10, 0);
      for (const b of [0.3, 0.75]) k.tube(line(22, (u) => { const r = hull(0.14 + u * 0.7) + 0.05; return [s * Math.sin(b) * r, -Math.cos(b) * r, (u * 0.7 - 0.36) * L]; }), 0.2, 2, 5, 0.9);
      k.tube(line(20, (u) => [s * hull(0.16 + u * 0.6) * 1.0, -0.6, (u * 0.6 - 0.34) * L]), 0.28, 2, 5, 1);
    }
    // Light bands round the hull, so it reads from below at night.
    for (let i = 0; i < 7; i++) {
      const u = 0.2 + i * 0.1;
      k.tube(Array.from({ length: 29 }, (_, j): [number, number, number] => { const a = (j / 28) * Math.PI * 2; return [Math.cos(a) * (hull(u) + 0.04), Math.sin(a) * (hull(u) + 0.04), (u - 0.5) * L]; }), 0.13, 2, 5, 0.8);
    }
    const g = own(k.geometry());
    g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(new Float32Array([0.7, 0.3]), 2));
    const r = new THREE.InstancedMesh(g, o.cityMaterial, 1);
    r.setMatrixAt(0, new THREE.Matrix4());
    r.frustumCulled = false;
    r.castShadow = o.high;
    own({ dispose: () => r.dispose() });
    return r;
  };
  const whaleMesh = () => {
    // A star whale: body, tail and fins as one skin that swims in the shader.
    const nu = 26;
    const nv = 60;
    const at: number[] = [];
    const idx: number[] = [];
    const L = 58;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = j / nv;
      const a = (i / nu) * Math.PI * 2;
      const r = 7.2 * Math.sin(Math.min(1, u * 1.9 + 0.02) * Math.PI * 0.5) ** 0.7 * (1 - u) ** 0.85 + 0.25;
      let x = Math.cos(a) * r;
      let y = Math.sin(a) * r * 0.78 - (Math.sin(a) < 0 ? 0.6 : 0) * Math.sin(u * Math.PI);
      const z = (0.5 - u) * L;
      // Side fins, then the flukes.
      x += Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 9 * 13 * Math.exp(-(((u - 0.3) / 0.055) ** 2));
      const tail = Math.exp(-(((u - 0.95) / 0.04) ** 2));
      x += Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 5 * 10 * tail;
      y *= 1 - 0.75 * tail;
      at.push(x, y, z - Math.abs(Math.cos(a)) ** 9 * 5 * Math.exp(-(((u - 0.3) / 0.055) ** 2)));
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      idx.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1);
    }
    const g = own(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mat = own(new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: crowdTime, uA: { value: new THREE.Vector3(...o.accent) }, uB: { value: new THREE.Vector3(...o.accent2) }, uDetail: { value: o.detail }, uShow: { value: 0 } },
      vertexShader: `
        uniform float uTime; varying vec3 vP; varying float vE;
        void main() {
          vec3 p = position;
          float back = 0.5 - p.z / 58.0;
          p.y += sin(uTime * 1.5 - back * 3.4) * 5.0 * back * back;
          p.y += sin(uTime * 1.5 - 0.6) * abs(p.x) * 0.22 * smoothstep(8.0, 16.0, abs(p.x)) * (1.0 - back);
          vP = position;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vec3 n = normalize(normalMatrix * normal);
          vE = 1.0 - abs(dot(n, normalize(mv.xyz)));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uTime, uShow; uniform vec3 uA, uB; uniform sampler2D uDetail; varying vec3 vP; varying float vE;
        void main() {
          float n = texture2D(uDetail, vP.zy * 0.035 + vP.x * 0.01).b;
          vec4 d = texture2D(uDetail, vP.xz * 0.11);
          float star = smoothstep(0.55, 0.9, d.a) * (0.5 + 0.5 * sin(uTime * 3.0 + n * 40.0));
          vec3 c = mix(uA, uB, smoothstep(-20.0, 20.0, vP.z + n * 14.0));
          c = c * (pow(vE, 2.2) * 1.5 + 0.10 + 0.22 * n) + vec3(0.8, 0.95, 1.0) * star * 1.4;
          gl_FragColor = vec4(c * uShow, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    const w = new THREE.Mesh(g, mat);
    w.frustumCulled = false;
    return w;
  };
  const rockMesh = () => {
    const g = own(new THREE.IcosahedronGeometry(1, 3));
    const at = g.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < at.count; i++) {
      v.fromBufferAttribute(at, i);
      const k = 1 + 0.22 * Math.sin(v.x * 4 + 1) * Math.cos(v.y * 5) + 0.14 * Math.sin(v.z * 9 + v.x * 6);
      at.setXYZ(i, v.x * k, v.y * k, v.z * k);
    }
    g.computeVertexNormals();
    return new THREE.Mesh(g, own(new THREE.MeshStandardMaterial({ color: 0x2a2320, roughness: 0.95, emissive: new THREE.Color(2.2, 0.6, 0.12), emissiveIntensity: 0.55 })));
  };
  const actor: THREE.Object3D | null = o.kind === "launch" ? rocketMesh() : o.kind === "flyby" ? linerMesh() : o.kind === "whale" ? whaleMesh() : o.kind === "meteor" ? rockMesh() : null;
  if (actor) {
    actor.visible = false;
    actors.add(actor);
  }
  // A rocket waits on its pad so you can see what is coming.
  const parkRocket = (s: EventSite) => {
    if (o.kind !== "launch" || !actor) return;
    actor.visible = true;
    actor.position.set(s.x, o.groundAt(s.x, s.z) + 1.5, s.z);
  };
  // Vents and cones that the eruptions come from.
  if (o.kind === "lava" || o.kind === "geyser" || o.kind === "launch") for (const s of o.sites) {
    const k = new Kit(1);
    if (o.kind === "launch") {
      k.lathe([[15, -9], [15, 0.8], [13.5, 1.4]], 1, { glow: 0 });
      k.lathe([[13.5, 1.4], [13, 1.4]], 2);
      k.lathe([[13, 1.4], [0.01, 1.4]], 3);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.5;
        k.tube([[Math.cos(a) * 11, 0, Math.sin(a) * 11], [Math.cos(a) * 9.4, 24, Math.sin(a) * 9.4], [Math.cos(a) * 6, 27, Math.sin(a) * 6]], 0.5, 3, 7);
        k.lathe([[0.5, 24], [0.9, 25], [0.01, 26]], 2, { seg: 8, at: [Math.cos(a) * 9.4, Math.sin(a) * 9.4], glow: 1.4 });
      }
    } else {
      const tall = o.kind === "lava" ? 15 : 5;
      const lump = (a: number, u: number) => 1 + 0.16 * Math.sin(a * 3 + u * 2 + 1) + 0.11 * Math.sin(a * 7 - u * 5) + 0.06 * Math.sin(a * 13 + u * 11) + 0.05 * Math.sin(a * 23 + u * 3);
      const wide = (u: number) => 3.6 + 15.5 * (1 - u) ** 1.75;
      const flank = (a: number, u: number, out = 0): [number, number, number] => {
        const r = wide(u) * (1 + (lump(a, u) - 1) * (0.35 + 0.65 * (1 - u))) + out;
        return [Math.cos(a) * r, -6 + (tall + 6) * u + Math.sin(a * 5 + 2) * 0.5 * u, Math.sin(a) * r];
      };
      k.sheet(56, 18, (u, w) => flank(u * Math.PI * 2, w), (u, w) => [u * 60, w * 20], 3);
      k.sheet(56, 4, (u, w) => {
        const p = flank(u * Math.PI * 2, 1);
        const sc = 1 - 0.45 * w;
        return [p[0] * sc, p[1] - w * w * 3, p[2] * sc];
      }, (u, w) => [u * 60, w * 4], 3);
      if (o.kind === "lava") for (let i = 0; i < 5; i++) {
        const a0 = i * 1.31 + 0.4;
        const end = 0.25 + ((i * 0.37) % 1) * 0.4;
        k.tube(Array.from({ length: 15 }, (_, j) => {
          const u = 1 - (1 - end) * (j / 14);
          return flank(a0 + Math.sin(j * 0.8 + i) * 0.09, u, -0.12);
        }), (v2) => 0.55 * (1 - v2 * 0.6), 2, 6, 1.5);
      }
      k.lathe([[2.6, tall - 2.4], [0.01, tall - 2.2]], 2, { glow: o.kind === "lava" ? 1.8 : 0.6 });
    }
    const g = own(k.geometry());
    g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(new Float32Array([0.2, 0.1]), 2));
    const mesh = new THREE.InstancedMesh(g, o.cityMaterial, 1);
    mesh.setMatrixAt(0, m.makeTranslation(s.x, o.groundAt(s.x, s.z), s.z));
    mesh.computeBoundingSphere();
    mesh.castShadow = mesh.receiveShadow = o.high;
    own({ dispose: () => mesh.dispose() });
    group.add(mesh);
  }

  /* Lightning: a jagged ribbon with forks, turned to the camera when it is made. */
  const BOLT = 7 * 26;
  const boltGeo = own(new THREE.BufferGeometry());
  const boltAt = new THREE.BufferAttribute(new Float32Array(BOLT * 6 * 3), 3);
  boltGeo.setAttribute("position", boltAt);
  const boltMat = own(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  const bolt = new THREE.Mesh(boltGeo, boltMat);
  bolt.frustumCulled = false;
  bolt.visible = false;
  let boltAge = 9;
  if (o.kind === "storm") group.add(bolt);
  const strike = (x: number, y: number, z: number) => {
    let n = 0;
    const cam = o.camera.position;
    const run = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, wide: number, forks: number) => {
      const l = Math.hypot(ax - cam.x, az - cam.z) || 1;
      const sx = -(az - cam.z) / l;
      const sz = (ax - cam.x) / l;
      const steps = 25;
      const jag = Math.hypot(bx - ax, by - ay, bz - az) / 28;
      let px = ax;
      let py = ay;
      let pz = az;
      for (let i = 1; i <= steps && n < BOLT; i++) {
        const u = i / steps;
        const qx = ax + (bx - ax) * u + spread() * jag;
        const qy = ay + (by - ay) * u;
        const qz = az + (bz - az) * u + spread() * jag;
        const w0 = wide * (1 - (u - 1 / steps) * 0.6);
        const w1 = wide * (1 - u * 0.6);
        (boltAt.array as Float32Array).set([
          px - sx * w0, py, pz - sz * w0, px + sx * w0, py, pz + sz * w0, qx + sx * w1, qy, qz + sz * w1,
          px - sx * w0, py, pz - sz * w0, qx + sx * w1, qy, qz + sz * w1, qx - sx * w1, qy, qz - sz * w1,
        ], n * 18);
        n++;
        if (forks > 0 && R() < 0.24) {
          forks--;
          run(qx, qy, qz, qx + spread() * 48, qy - (ay - by) * (0.25 + R() * 0.3), qz + spread() * 48, wide * 0.45, 0);
        }
        px = qx;
        py = qy;
        pz = qz;
      }
    };
    run(x + spread() * 26, y + 150, z + spread() * 26, x, y, z, 0.8, 5);
    boltGeo.setDrawRange(0, n * 6);
    boltAt.needsUpdate = true;
    boltAge = 0;
  };

  const start = (s: EventSite): Running["step"] => {
    const gy = o.groundAt(s.x, s.z);
    const hooks = o.hooks;
    switch (o.kind) {
      case "launch": {
        hooks.onBoom(0.55, "rumble");
        let owed = 0;
        return (age, dt) => {
          const h = age < 0.7 ? 0 : 7 * (age - 0.7) ** 2;
          if (actor) {
            actor.visible = h < 420;
            actor.position.set(s.x + (age < 0.7 ? spread() * 0.08 : 0), gy + 1.5 + h, s.z);
          }
          owed += dt * 150 * share;
          while (owed > 1) {
            owed -= 1;
            const y = gy + 1.5 + h;
            for (let j = 0; j < 2; j++) emit(s.x + spread() * 1.2, y - R() * 7, s.z + spread() * 1.2, spread() * 4, -22 - R() * 20, spread() * 4, 0.45 + R() * 0.5, 3.6 + R() * 3, 0, R() < 0.5 ? [2.2, 0.95, 0.25] : [1.6, 0.42, 0.08]);
            if (R() < 0.5) {
            const a = R() * Math.PI * 2;
            const low = h < 55;
            emit(s.x, low ? gy + 2 : y - 6, s.z, Math.cos(a) * (low ? 8 + 22 * R() : 3), low ? 1 + R() * R() * 15 : -5, Math.sin(a) * (low ? 8 + 22 * R() : 3), 3 + R() * 2.4, 4 + R() * 8, 1, R() < 0.45 ? [0.36, 0.2, 0.13] : R() < 0.5 ? [0.62, 0.47, 0.38] : [0.8, 0.7, 0.62]);
            }
          }
          light(s.x, gy + h + 1, s.z, [1, 0.62, 0.3], 1500, 2);
          if (age > 0.6 && age < 3.4) hooks.onBoom(near(s.x, s.z) * 0.16, "boom");
          return age < 9;
        };
      }
      case "lava":
      case "geyser": {
        const lava = o.kind === "lava";
        const top = gy + (lava ? 15 : 5);
        hooks.onBoom(near(s.x, s.z) * 0.7 + 0.15, "rumble");
        let owed = 0;
        light(s.x, top + 6, s.z, lava ? [1, 0.4, 0.1] : [0.6, 0.9, 1], lava ? 1700 : 400, 0.5);
        return (age, dt) => {
          const force = Math.max(0, 1 - age / 4.6) * (0.85 + 0.15 * Math.sin(age * 7));
          owed += dt * 330 * share * force;
          while (owed > 1) {
            owed -= 1;
            const a = R() * Math.PI * 2;
            const w = R() * (lava ? 11 : 4);
            if (lava) emit(s.x, top, s.z, Math.cos(a) * w, 24 + R() * 20, Math.sin(a) * w, 2.8 + R() * 1.4, 1.1 + R() * 1.1, 0, R() < 0.3 ? [4, 2.1, 0.5] : [3.4, 0.75, 0.08]);
            else emit(s.x, top, s.z, Math.cos(a) * w, 40 + R() * 26, Math.sin(a) * w, 2.4 + R() * 1.6, 2.4 + R() * 3, 3, [0.92, 1, 1.05]);
            if (R() < 0.35) {
              if (lava) emit(s.x + spread() * 3, top + 5, s.z + spread() * 3, spread() * 7, 15 + R() * 13, spread() * 7, 4 + R() * 2, 9 + R() * 6, 1, [0.12, 0.085, 0.075]);
              else emit(s.x, top, s.z, spread() * 5 + 5, 24 + R() * 62, spread() * 5, 3 + R() * 2, 3 + R() * 4, 1, [0.62, 0.78, 0.88]);
            }
          }
          return age < 5;
        };
      }
      case "meteor": {
        const from = new THREE.Vector3(s.x + 130 + R() * 50, gy + 210, s.z - 90 + R() * 180);
        const to = new THREE.Vector3(s.x, gy, s.z);
        hooks.onBoom(0.35, "whoosh");
        let owed = 0;
        let hit = false;
        return (age, dt) => {
          const u = age / 1.7;
          if (u < 1) {
            v.lerpVectors(from, to, u * u * 0.6 + u * 0.4);
            if (actor) {
              actor.visible = true;
              actor.position.copy(v);
              actor.scale.setScalar(4.4);
              actor.rotation.set(age * 3, age * 2.2, 0);
            }
            light(v.x, v.y, v.z, [1, 0.6, 0.3], 900, 2);
            owed += dt * 260 * share;
            const nose = v.clone();
            const speed = to.clone().sub(from).multiplyScalar((u * 1.2 + 0.4) / 1.7);
            while (owed > 1) {
              owed -= 1;
              v.copy(nose).addScaledVector(speed, -R() * dt);
              emit(v.x + spread() * 2.4, v.y + spread() * 2.4, v.z + spread() * 2.4, spread() * 5 + speed.x * 0.1, 4 + R() * 5 + speed.y * 0.1, spread() * 5 + speed.z * 0.1, 0.35 + R() * 1.1, 2 + R() * 4, 0, R() < 0.5 ? [2.6, 1.1, 0.28] : [1.7, 0.42, 0.08]);
              if (R() < 0.5) emit(v.x, v.y, v.z, spread() * 3, 3, spread() * 3, 2.4, 6, 1, [0.35, 0.3, 0.28]);
            }
            return true;
          }
          if (!hit) {
            hit = true;
            if (actor) actor.visible = false;
            const p = near(s.x, s.z);
            hooks.onBoom(0.25 + p * 0.75, "boom");
            light(s.x, gy + 9, s.z, [1, 0.72, 0.42], 4200, 1.8);
            many(170, () => {
              const a = R() * Math.PI * 2;
              const w = 9 + R() * 32;
              emit(s.x, gy + 1, s.z, Math.cos(a) * w, 9 + R() * 34, Math.sin(a) * w, 1.6 + R() * 1.5, 1 + R() * 1.3, 0, R() < 0.5 ? [4, 2, 0.6] : [3.2, 0.9, 0.2]);
            });
            // Ground ring and a rolling cloud.
            many(90, (i) => {
              const a = (i / (90 * share)) * Math.PI * 2;
              emit(s.x + Math.cos(a) * 5, gy + 1, s.z + Math.sin(a) * 5, Math.cos(a) * 36, 2 + R() * 3, Math.sin(a) * 36, 2.6 + R(), 8, 1, o.dust);
              emit(s.x, gy + 2, s.z, spread() * 9, 12 + R() * 22, spread() * 9, 4 + R() * 2, 11, 1, [o.dust[0] * 0.8, o.dust[1] * 0.8, o.dust[2] * 0.8]);
            });
          }
          return age < 3;
        };
      }
      case "flyby":
      case "whale": {
        // Crosses overhead, travelling the way you are.
        const whale = o.kind === "whale";
        const secs = whale ? 13 : 9;
        const h = whale ? 38 : 72;
        hooks.onBoom(whale ? 0.12 : 0.4, whale ? "whoosh" : "rumble");
        const base = s.t * o.length;
        return (age) => {
          const u = age / secs;
          if (!actor) return false;
          along(base - 170 + u * (whale ? 560 : 900), whale ? Math.sin(age * 0.5) * 5 : 0, h + Math.sin(age * 0.7) * 3, v);
          along(base - 170 + u * (whale ? 560 : 900) + 40, whale ? Math.sin(age * 0.5 + 0.35) * 5 : 0, h + 1, ahead);
          facing(v, ahead);
          actor.visible = true;
          actor.position.copy(v);
          actor.quaternion.slerp(q, age < 0.05 ? 1 : 0.06);
          const fade = Math.min(1, age / 1.2, (secs - age) / 1.5);
          if (whale) {
            ((actor as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.uShow!.value = Math.max(0, fade);
            if (R() < 0.6) emit(v.x + spread() * 9, v.y + spread() * 4, v.z + spread() * 9, spread(), -1, spread(), 2.4, 0.7, 2, [o.accent2[0] * 2, o.accent2[1] * 2, o.accent2[2] * 2]);
          } else light(v.x, v.y - 14, v.z, o.accent2, 420 * Math.max(0, fade), 2);
          if (age >= secs) actor.visible = false;
          return age < secs;
        };
      }
      case "storm": {
        let next = 0;
        let left = 9;
        return (age) => {
          if (age >= next && left > 0) {
            left--;
            next = age + 0.16 + R() * 0.4;
            const d = 130 + R() * 110;
            // Ahead of the camera and never close to it.
            o.camera.getWorldDirection(v);
            const aim = Math.atan2(v.z, v.x) + spread() * 0.6;
            const x = o.camera.position.x + Math.cos(aim) * d;
            const z = o.camera.position.z + Math.sin(aim) * d;
            const floor = o.groundAt(x, z);
            strike(x, floor, z);
            many(24, () => emit(x, floor + 1, z, spread() * 14, 6 + R() * 14, spread() * 14, 0.5 + R() * 0.5, 0.7, 0, [o.accent[0] * 3 + 1, o.accent[1] * 3 + 1, o.accent[2] * 3 + 1]));
            light(x, floor + 40, z, [o.accent[0] * 0.5 + 0.5, o.accent[1] * 0.5 + 0.5, o.accent[2] * 0.5 + 0.5], 3600, 9);
            hooks.onBoom(0.12 + near(x, z) * 0.45, "boom");
          }
          return left > 0 || age < next + 1;
        };
      }
      default: {
        show(s.x, gy, s.z, 14);
        hooks.onBoom(0.2, "boom");
        let pops = 6;
        return (age) => {
          if (pops > 0 && age > (7 - pops) * 0.5) {
            pops--;
            hooks.onBoom(0.1, "boom");
            light(s.x, gy + 45, s.z, R() < 0.5 ? o.accent : o.accent2, 900, 3);
          }
          return age < 4.5;
        };
      }
    }
  };

  let lastT = -1;
  let lastState = "";
  let lastLap = 0;
  if (o.sites[0]) parkRocket(o.sites[0]);
  /** Seconds of warning each event wants, as metres of road at racing speed. */
  const lead = { launch: 215, lava: 170, geyser: 165, meteor: 225, flyby: 0, whale: 30, storm: 190, fireworks: 200 }[o.kind];

  return {
    group,
    /** For previews and tests. */
    fire(i: number, run = 0) {
      const s = o.sites[i];
      if (!s) return undefined;
      running.push({ site: s, at: now, step: start(s) });
      for (let k = 0; k < run * 30; k++) this.update(1 / 30, sparkMat.uniforms.uPx!.value as number);
      return s;
    },
    celebrate: () => {
      const p = { x: 0, y: 0, z: 0, nx: 0, nz: 0, hw: 0 };
      o.sample(0.004, p);
      show(p.x, p.y, p.z, 16);
      cheer.value = 1.6;
    },
    update: (dt: number, height: number) => {
      now += dt;
      crowdTime.value = now;
      sparkMat.uniforms.uNow!.value = now;
      sparkMat.uniforms.uPx!.value = height;
      stepCars(dt);
      for (const b of beams) b.b.rotation.set(0.42 + 0.16 * Math.sin(now * b.rate * 1.3 + b.phase), now * b.rate + b.phase, 0, "YXZ");
      const p = o.hooks.player();
      if (p.state !== lastState) {
        if (p.state === "racing" && lastState === "countdown") {
          o.sample(0.012, p0);
          for (const side of [-1, 1]) for (let i = 0; i < 4; i++) firework(p0.x + p0.nx * side * (p0.hw + 14), p0.y + 26 + i * 7, p0.z + p0.nz * side * (p0.hw + 14), i % 2 ? o.accent : o.accent2, 0.8, i * 0.14);
          cheer.value = 1.4;
        }
        if (p.state === "finished") {
          o.sample(0.004, p0);
          show(p0.x, p0.y, p0.z, 18);
          cheer.value = 1.7;
        }
        lastState = p.state;
      }
      if (p.lap !== lastLap) {
        if (lastLap > 0 && p.lap > lastLap) cheer.value = 1.3;
        lastLap = p.lap;
      }
      const quiet = p.state === "countdown" ? 0.75 : 0.45;
      cheer.value += (quiet - cheer.value) * Math.min(1, dt * 0.22);
      // Set the event off when the player reaches its cue.
      if (p.state === "racing" && lastT >= 0) for (const s of o.sites) {
        const cue = (s.t - lead / o.length + 1) % 1;
        const step = (((p.t - lastT) % 1) + 1) % 1;
        const to = (((cue - lastT) % 1) + 1) % 1;
        if (step < 0.05 && to <= step && !running.some((r) => r.site === s)) {
          parkRocket(s);
          running.push({ site: s, at: now, step: start(s) });
        }
      }
      lastT = p.t;
      if (running.length) running = running.filter((r) => {
        const live = r.step(now - r.at, dt);
        if (!live && o.kind === "launch") {
          const other = o.sites.find((x) => x !== r.site);
          parkRocket(other ?? r.site);
        }
        return live;
      });
      boltAge += dt;
      bolt.visible = boltAge < 0.3;
      if (bolt.visible) {
        const k = 7 * (1 - boltAge / 0.3) * (Math.sin(boltAge * 90) > -0.5 ? 1 : 0.25);
        boltMat.color.setRGB((o.accent[0] * 0.5 + 0.5) * k, (o.accent[1] * 0.5 + 0.5) * k, (o.accent[2] * 0.5 + 0.5) * k);
      }
      if (flash) flash.intensity *= Math.exp(-flashFade * dt);
      if (dirty) {
        pos.needsUpdate = vel.needsUpdate = life.needsUpdate = tint.needsUpdate = true;
        dirty = false;
      }
    },
    dispose: () => {
      scene.remove(group);
      for (const x of owned) x.dispose();
    },
  };
}
export type Life = ReturnType<typeof createLife>;

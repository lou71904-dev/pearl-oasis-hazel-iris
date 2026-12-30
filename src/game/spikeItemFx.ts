/**
 * Item effects: toon fireballs, tractor beams, lightning, bark waves, falling meteors, warp gates, and the item models.
 * Everything is pooled, so nothing is created while racing. Idle effects cost no draw calls.
 */
import * as THREE from "three";
import { isPhoneDevice, loadSlimGlb } from "./spikeRacerBoards";

export type ItemModel = "rocket" | "hound" | "bone" | "mine" | "magnet" | "meteor" | "boost" | "shield" | "emp" | "star" | "slick" | "bark" | "warp";
/** What a racer is wrapped in while a speed item lasts. */
export type Aura = "fuel" | "star" | "warp" | "sling";
export type Blast = "fire" | "blue" | "electric" | "mud" | "gold" | "warp";
/** Core, body, edge and smoke colours of each kind of blast. */
const BLAST: Record<Blast, [number, number, number, number]> = {
  fire: [0xffe27a, 0xff8a14, 0xd8260f, 0x2c2430],
  blue: [0xc4ecff, 0x5ac8ff, 0x1f5cff, 0x1c2440],
  electric: [0xffffff, 0x9be7ff, 0x3a8cff, 0x223a6a],
  mud: [0xf09a68, 0xc85a30, 0x8a3218, 0x4a2018],
  gold: [0xffffff, 0xffe27a, 0xffa020, 0x7a4a18],
  warp: [0xe0ccff, 0xa070ff, 0x5a28e0, 0x1c1040],
};

const PUFFS = 150;
const CHUNKS = 48;
const BEAMS = 3;
const RINGS = 7;
const BOLTS = 9;
const BOLT_N = 12;
const ARCS = 14;
const GATES = 3;
const AURAS = 4;
const BITS = 60;
const AURA_COL: Record<Aura, [number, number, number]> = { fuel: [0xfff0a0, 0xff8a14, 0xe0200a], star: [0xffffff, 0xffe04a, 0xffa012], warp: [0xf0e0ff, 0x9a5cff, 0x24b8ff], sling: [0xffffff, 0xa8ecff, 0x3a9cff] };

export type Beam = { alive: boolean; from: THREE.Vector3; to: THREE.Vector3; t: number; end: () => void };

export function createItemFx(root: THREE.Object3D) {
  const phone = isPhoneDevice();
  const trash: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(x: T) => (trash.push(x), x);
  const tail = "#include <tonemapping_fragment>\n#include <colorspace_fragment>";
  const V = () => new THREE.Vector3();
  const _a = V(), _b = V(), _c = V();
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = V();
  const NONE = new THREE.Matrix4().makeScale(0, 0, 0);
  let clock = 0;

  // ---------- models ----------
  const kinds = new Map<ItemModel, Promise<THREE.Object3D>>();
  let gone = false;
  /** Adds an item model to `into` once it has loaded, and hides whatever stood in for it. */
  const model = (kind: ItemModel, into: THREE.Object3D, scale: number) => {
    let p = kinds.get(kind);
    if (!p) kinds.set(kind, (p = loadSlimGlb(`/glb/item-${kind}.glb?v=1`)));
    void p.then((src) => {
      if (gone) return;
      const m = src.clone();
      m.scale.setScalar(scale);
      m.traverse((o) => { o.castShadow = false; });
      for (const c of into.children) if (!c.userData.keep) c.visible = false;
      into.add(m);
      into.userData.model = m;
    }).catch(() => { /* the simple stand-in stays */ });
  };

  // ---------- puffs: fire, smoke and flashes ----------
  const quad = keep(new THREE.InstancedBufferGeometry());
  quad.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  quad.instanceCount = PUFFS;
  const dyn = (n: number, size: number) => new THREE.InstancedBufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage);
  const pAt = dyn(PUFFS, 3), pLook = dyn(PUFFS, 4), pHue = dyn(PUFFS, 1);
  quad.setAttribute("aAt", pAt); quad.setAttribute("aLook", pLook); quad.setAttribute("aHue", pHue);
  const kindsList = Object.keys(BLAST) as Blast[];
  const pal = kindsList.flatMap((k) => BLAST[k].map((h) => new THREE.Color(h)));
  const puffMat = keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uPal: { value: pal } },
    vertexShader: /* glsl */ `
      attribute vec3 aAt; attribute vec4 aLook; attribute float aHue;
      varying vec2 vUv; varying vec4 vLook; varying float vHue, vNear;
      void main() {
        vUv = position.xy; vLook = aLook; vHue = aHue;
        float a = aLook.z * 6.283 + aLook.y * (aLook.z - 0.5) * 2.0;
        vec2 p = mat2(cos(a), -sin(a), sin(a), cos(a)) * position.xy * aLook.x;
        vec4 mv = modelViewMatrix * vec4(aAt, 1.0);
        vNear = smoothstep(2.0, 6.0, -mv.z);
        mv.xy += p; mv.z += aLook.x * 0.35;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uPal[${pal.length}];
      varying vec2 vUv; varying vec4 vLook; varying float vHue, vNear;
      float h2(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float age = vLook.y, r = length(vUv);
        int k = int(vHue + 0.5) * 4;
        vec3 core = uPal[k], body = uPal[k + 1], edge = uPal[k + 2], smoke = uPal[k + 3];
        // w: 0 fire, 1 smoke, 2 flash
        if (vLook.w > 1.5) {
          float a = pow(max(0.0, 1.0 - r), 2.2) * (1.0 - age);
          float rays = 0.6 + 0.4 * sin(atan(vUv.y, vUv.x) * 9.0 + vLook.z * 20.0);
          gl_FragColor = vec4(mix(body, core, a) * 1.1, 0.8 * a * mix(rays, 1.0, 1.0 - r));
          ${tail}
          return;
        }
        vec2 q = vUv * 1.7 + vLook.z * 37.0;
        float n = n2(q * 1.4 + age) * 0.65 + n2(q * 3.1 - age) * 0.35;
        float shape = 1.0 - r + (n - 0.5) * 0.75;
        float eat = mix(0.12, 0.95, smoothstep(0.25, 1.0, age));
        float a = smoothstep(eat, eat + 0.09, shape);
        if (a < 0.02) discard;
        float lit = clamp(0.5 + vUv.y * 0.45 + vUv.x * 0.2 + (n - 0.5) * 0.5, 0.0, 1.0);
        vec3 col;
        if (vLook.w > 0.5) col = mix(smoke * 0.75, mix(smoke, vec3(0.75, 0.70, 0.72), 0.55), step(0.5, lit) * 0.6 + lit * 0.4);
        else {
          float heat = clamp(shape * 1.7 - age * 1.35 + 0.25, 0.0, 1.0);
          col = mix(edge, body, smoothstep(0.12, 0.34, heat));
          col = mix(col, core, smoothstep(0.6, 0.8, heat)) * 1.05;
          col = mix(col, smoke, smoothstep(0.55, 0.95, age) * (1.0 - heat));
        }
        gl_FragColor = vec4(col, a * (vLook.w > 0.5 ? 0.72 * (1.0 - age) : 1.0) * vNear);
        ${tail}
      }`,
  }));
  const puffs = new THREE.Mesh(quad, puffMat);
  puffs.frustumCulled = false; puffs.renderOrder = 10; puffs.visible = false; puffs.name = "itemPuffs";
  root.add(puffs);
  type Puff = { t: number; life: number; r0: number; r1: number; vel: THREE.Vector3; drag: number };
  const ps: Puff[] = Array.from({ length: PUFFS }, () => ({ t: 1, life: 0, r0: 0, r1: 0, vel: V(), drag: 3 }));
  let pNext = 0;
  /** what: 0 fire, 1 smoke, 2 flash. */
  const puff = (at: THREE.Vector3, vel: THREE.Vector3 | null, r0: number, r1: number, life: number, kind: Blast, what: 0 | 1 | 2, delay = 0) => {
    const i = pNext; pNext = (pNext + 1) % PUFFS;
    const p = ps[i]!;
    p.t = -delay; p.life = life; p.r0 = r0; p.r1 = r1; p.drag = what === 1 ? 2 : 3.4;
    if (vel) p.vel.copy(vel); else p.vel.set(0, 0, 0);
    pAt.setXYZ(i, at.x, at.y, at.z);
    pLook.setXYZW(i, 0, 0, Math.random(), what);
    pHue.setX(i, kindsList.indexOf(kind));
    pHue.needsUpdate = true;
  };
  const movePuffs = (dt: number) => {
    let live = false;
    for (let i = 0; i < PUFFS; i++) {
      const p = ps[i]!;
      if (p.life <= 0) continue;
      p.t += dt;
      if (p.t < 0) { live = true; continue; }
      const f = p.t / p.life;
      if (f >= 1) { p.life = 0; pLook.setX(i, 0); continue; }
      live = true;
      p.vel.multiplyScalar(Math.exp(-p.drag * dt));
      pAt.setXYZ(i, pAt.getX(i) + p.vel.x * dt, pAt.getY(i) + p.vel.y * dt, pAt.getZ(i) + p.vel.z * dt);
      pLook.setX(i, p.r0 + (p.r1 - p.r0) * (1 - (1 - f) ** 3));
      pLook.setY(i, f);
    }
    if (live || puffs.visible) { pAt.needsUpdate = true; pLook.needsUpdate = true; }
    puffs.visible = live;
  };

  // ---------- chunks thrown out by a blast ----------
  const chunkGeo = keep(new THREE.IcosahedronGeometry(1, 0));
  const chunkMat = keep(new THREE.MeshStandardMaterial({ roughness: 0.7, flatShading: true, emissive: 0x6a2410, emissiveIntensity: 0.55 }));
  const chunks = new THREE.InstancedMesh(chunkGeo, chunkMat, CHUNKS);
  chunks.frustumCulled = false; chunks.visible = false;
  root.add(chunks);
  const cs = Array.from({ length: CHUNKS }, (_, i) => { chunks.setMatrixAt(i, NONE); chunks.setColorAt(i, new THREE.Color(1, 1, 1)); return { t: 0, life: 0, at: V(), vel: V(), ax: V(), r: 0, floor: 0 }; });
  let cNext = 0;
  const _col = new THREE.Color();
  const toss = (at: THREE.Vector3, n: number, speed: number, size: number, tint: number, floor: number) => {
    for (let k = 0; k < n; k++) {
      const i = cNext; cNext = (cNext + 1) % CHUNKS;
      const c = cs[i]!, a = Math.random() * 6.283, s = speed * (0.4 + Math.random() * 0.8);
      c.t = 0; c.life = 0.9 + Math.random() * 0.5; c.at.copy(at); c.vel.set(Math.cos(a) * s, speed * (0.7 + Math.random() * 0.8), Math.sin(a) * s);
      c.ax.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(); c.r = size * (0.5 + Math.random()); c.floor = floor;
      chunks.setColorAt(i, _col.setHex(tint).multiplyScalar(0.6 + Math.random() * 0.7));
    }
    if (chunks.instanceColor) chunks.instanceColor.needsUpdate = true;
  };
  const moveChunks = (dt: number) => {
    let live = false;
    for (let i = 0; i < CHUNKS; i++) {
      const c = cs[i]!;
      if (c.life <= 0) continue;
      c.t += dt;
      if (c.t >= c.life) { c.life = 0; chunks.setMatrixAt(i, NONE); live = true; continue; }
      live = true;
      c.vel.y -= 20 * dt; c.at.addScaledVector(c.vel, dt);
      if (c.at.y < c.floor && c.vel.y < 0) { c.at.y = c.floor; c.vel.y *= -0.4; c.vel.x *= 0.6; c.vel.z *= 0.6; }
      const r = c.r * Math.min(1, (c.life - c.t) * 4);
      chunks.setMatrixAt(i, _m.compose(c.at, _q.setFromAxisAngle(c.ax, c.t * 11), _s.set(r, r * 0.8, r)));
    }
    if (live) chunks.instanceMatrix.needsUpdate = true;
    chunks.visible = live;
  };

  const NO_CARRY = V();
  /** A fireball. size is roughly its radius in metres. `carry` moves it along with whatever was hit. */
  const blast = (at: THREE.Vector3, size: number, kind: Blast = "fire", carry: THREE.Vector3 = NO_CARRY) => {
    const n = phone ? 7 : 11;
    puff(at, null, size * 0.8, size * 2.6, 0.16, kind, 2);
    if (kind !== "electric") for (let i = 0; i < (phone ? 4 : 6); i++) {
      const a = Math.random() * 6.283;
      puff(_a.copy(at).addScaledVector(_b.set(Math.cos(a), 0.3, Math.sin(a)), size * 0.35), _b.multiplyScalar(size * 1.6).setY(size * (1 + Math.random())).addScaledVector(carry, 0.45), size * 0.35, size * 0.95, 1 + Math.random() * 0.5, kind, 1, 0.12 + Math.random() * 0.12);
    }
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + Math.random(), up = Math.random();
      _b.set(Math.cos(a) * (1 - up * 0.5), 0.25 + up, Math.sin(a) * (1 - up * 0.5));
      puff(_a.copy(at).addScaledVector(_b, size * 0.2), _b.multiplyScalar(size * (3 + Math.random() * 2)).add(carry), size * 0.25, size * (0.5 + Math.random() * 0.35), 0.42 + Math.random() * 0.3, kind, 0, Math.random() * 0.06);
    }
    if (kind !== "electric" && kind !== "gold" && kind !== "warp") toss(at, phone ? 5 : 9, 5 + size, size * 0.075, BLAST[kind][3], at.y - 0.5);
  };
  /** A trailing puff behind something on fire. */
  const trail = (at: THREE.Vector3, size: number, kind: Blast = "fire") => {
    puff(at, _b.set((Math.random() - 0.5) * 1.2, 0.6, (Math.random() - 0.5) * 1.2), size, size * 0.35, 0.26, kind, 0);
    if (Math.random() < 0.45) puff(at, _b, size * 0.5, size * 1.25, 0.6, kind, 1, 0.08);
  };

  // ---------- tractor beams ----------
  const rope = (() => {
    // Three strands twisted round each other, each a flat strip seen from two sides.
    const P: number[] = [], S: number[] = [], I: number[] = [], N = 48;
    for (let s = 0; s < 3; s++) for (let f = 0; f < 2; f++) {
      const o = P.length / 3;
      for (let i = 0; i <= N; i++) for (const e of [-1, 1]) { P.push(f ? 0 : e, f ? e : 0, i / N); S.push(s, e); }
      for (let i = 0; i < N; i++) I.push(o + i * 2, o + i * 2 + 1, o + i * 2 + 2, o + i * 2 + 1, o + i * 2 + 3, o + i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("aS", new THREE.Float32BufferAttribute(S, 2)); g.setIndex(I);
    return keep(g);
  })();
  const ringGeo = keep(new THREE.TorusGeometry(1, 0.09, 6, 22));
  const beams = Array.from({ length: BEAMS }, () => {
    const mat = keep(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uT: { value: 0 }, uLen: { value: 1 }, uOn: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec2 aS; uniform float uT, uLen; varying vec2 vP; varying float vS;
        void main() {
          float z = position.z, m = z * uLen, bow = sin(3.1416 * z);
          float a = m * 1.15 - uT * 13.0 + aS.x * 2.094;
          vec2 c = vec2(cos(a), sin(a)) * (0.06 + 0.30 * bow) + vec2(sin(m * 0.7 + uT * 21.0), cos(m * 0.9 - uT * 17.0)) * 0.07 * bow;
          vP = vec2(aS.y, m); vS = aS.x;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(c + position.xy * 0.13, m, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uT, uOn; varying vec2 vP; varying float vS;
        void main() {
          float e = 1.0 - abs(vP.x), core = smoothstep(0.55, 0.95, e);
          float pulse = 0.65 + 0.35 * sin(vP.y * 2.2 + uT * 26.0 + vS);
          vec3 c = mix(vec3(1.0, 0.03, 0.03), vec3(1.0, 0.50, 0.34), core * pulse) * (1.2 + core * 0.8);
          gl_FragColor = vec4(c, smoothstep(0.0, 0.5, e) * uOn);
          ${tail}
        }`,
    }));
    const line = new THREE.Mesh(rope, mat);
    line.frustumCulled = false; line.renderOrder = 11;
    const rMat = keep(new THREE.MeshBasicMaterial({ color: 0xff1a12, transparent: true, depthWrite: false, toneMapped: false }));
    const loops = new THREE.InstancedMesh(ringGeo, rMat, RINGS);
    loops.frustumCulled = false; loops.renderOrder = 11;
    const grip = new THREE.Group();
    model("magnet", grip, 1.5);
    const g = new THREE.Group();
    g.visible = false; g.add(line, loops, grip);
    root.add(g);
    return { alive: false, from: V(), to: V(), t: 0, out: 0, line, mat, loops, rMat, grip, g, end() { this.alive = false; } };
  });
  /** Switches a beam on. Move `from` and `to` each frame, and call end() to let go. */
  const beam = (from: THREE.Vector3, to: THREE.Vector3): Beam => {
    const b = beams.find((x) => !x.alive && x.out <= 0) ?? beams[0]!;
    b.alive = true; b.t = 0; b.out = 1; b.from.copy(from); b.to.copy(to); b.g.visible = true;
    return b;
  };
  const moveBeams = (dt: number) => {
    for (const b of beams) {
      if (!b.g.visible) continue;
      b.t += dt;
      if (!b.alive) b.out -= dt * 6;
      if (b.out <= 0) { b.g.visible = false; continue; }
      const reach = Math.min(1, b.t / 0.16);
      _a.lerpVectors(b.from, b.to, reach);
      const len = Math.max(0.5, _a.distanceTo(b.from));
      b.line.position.copy(b.from); b.line.lookAt(_a);
      b.mat.uniforms.uT!.value = b.t; b.mat.uniforms.uLen!.value = len; b.mat.uniforms.uOn!.value = b.out;
      b.rMat.opacity = 0.9 * b.out;
      _q.copy(b.line.quaternion);
      for (let i = 0; i < RINGS; i++) {
        const f = 1 - ((b.t * 1.5 + i / RINGS) % 1);   // the loops run back to the magnet
        _c.lerpVectors(b.from, _a, f);
        const r = (0.25 + f * 0.75) * (reach >= 1 ? 1 : 0.4);
        b.loops.setMatrixAt(i, _m.compose(_c, _q, _s.set(r, r, r)));
      }
      b.loops.instanceMatrix.needsUpdate = true;
      const shake = 0.05;
      b.grip.position.copy(b.from).add(_c.set((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, 0));
      b.grip.quaternion.copy(_q);
      b.grip.rotateY(Math.PI);
      b.grip.scale.setScalar(Math.min(1, b.t * 7) * b.out);
    }
  };

  // ---------- lightning ----------
  const boltMat = keep(new THREE.MeshBasicMaterial({ color: 0xbfeaff, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false }));
  const bolts = Array.from({ length: BOLTS }, () => {
    const g = keep(new THREE.BufferGeometry()), I: number[] = [];
    for (let f = 0; f < 2; f++) for (let i = 0; i < BOLT_N; i++) { const o = (f * (BOLT_N + 1) + i) * 2; I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((BOLT_N + 1) * 12), 3).setUsage(THREE.DynamicDrawUsage)); g.setIndex(I);
    const mesh = new THREE.Mesh(g, boltMat);
    mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 11;
    root.add(mesh);
    return { mesh, t: 0, next: 0, from: V(), to: V() };
  });
  const bolt = (from: THREE.Vector3, to: THREE.Vector3, life = 0.4) => {
    const b = bolts.find((x) => x.t <= 0) ?? bolts[0]!;
    b.t = life; b.next = 0; b.from.copy(from); b.to.copy(to); b.mesh.visible = true;
  };
  const moveBolts = (dt: number) => {
    for (const b of bolts) {
      if (b.t <= 0) continue;
      b.t -= dt; b.next -= dt;
      if (b.t <= 0) { b.mesh.visible = false; continue; }
      if (b.next > 0) continue;
      b.next = 0.045;
      const pos = b.mesh.geometry.getAttribute("position") as THREE.BufferAttribute, amp = b.from.distanceTo(b.to) * 0.06, w = 0.04 + Math.random() * 0.035;
      for (let i = 0; i <= BOLT_N; i++) {
        const f = i / BOLT_N, j = i === 0 || i === BOLT_N ? 0 : amp;
        _a.lerpVectors(b.from, b.to, f).add(_b.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(j * 2));
        const o = i * 2, k = (BOLT_N + 1 + i) * 2;
        pos.setXYZ(o, _a.x, _a.y - w, _a.z); pos.setXYZ(o + 1, _a.x, _a.y + w, _a.z);
        pos.setXYZ(k, _a.x - w, _a.y, _a.z - w); pos.setXYZ(k + 1, _a.x + w, _a.y, _a.z + w);
      }
      pos.needsUpdate = true;
    }
  };

  // ---------- the shock dome of the blackout ----------
  const domeMat = keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uF: { value: 1 }, uT: { value: 0 } },
    vertexShader: /* glsl */ `varying vec3 vN, vW, vL; void main() { vL = position; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform float uF, uT; varying vec3 vN, vW, vL;
      void main() {
        float rim = pow(1.0 - abs(dot(normalize(vN), normalize(cameraPosition - vW))), 2.0);
        float a = atan(vL.z, vL.x), arc = 0.0;
        for (int i = 0; i < 3; i++) { float k = float(i); arc += smoothstep(0.03, 0.0, abs(vL.y - 0.45 - 0.25 * sin(a * (3.0 + k * 2.0) + uT * (9.0 - k * 7.0)) * sin(a * 7.0 - uT * 13.0 + k))); }
        gl_FragColor = vec4(mix(vec3(0.15, 0.45, 1.0), vec3(0.8, 0.97, 1.0), min(1.0, arc + rim * 0.5)), (rim * 0.45 + arc * 0.4) * (1.0 - uF));
        ${tail}
      }`,
  }));
  const dome = new THREE.Mesh(keep(new THREE.SphereGeometry(1, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2)), domeMat);
  dome.visible = false; dome.renderOrder = 9; root.add(dome);
  let domeT = 9, domeR = 10;
  const pulse = (at: THREE.Vector3, r: number) => { dome.position.copy(at); domeT = 0; domeR = r; dome.visible = true; };

  // ---------- bark: arcs of sound that fly at the target ----------
  const arcGeo = keep(new THREE.TorusGeometry(1, 0.075, 8, 26, Math.PI * 1.15));
  arcGeo.rotateZ(-Math.PI * 0.075);
  const arcs = Array.from({ length: ARCS }, () => {
    const m = keep(new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, depthWrite: false, toneMapped: false }));
    const mesh = new THREE.Mesh(arcGeo, m); mesh.visible = false; mesh.renderOrder = 10; root.add(mesh);
    return { mesh, m, t: 1, d: 0, from: V(), to: null as THREE.Object3D | null, dir: V(), by: null as THREE.Object3D | null };
  });
  /** Three waves from `from` towards `to` (or straight along `dir`). */
  const bark = (from: THREE.Vector3, to: THREE.Object3D | null, dir: THREE.Vector3, by: THREE.Object3D | null = null) => {
    for (let k = 0; k < 4; k++) {
      const a = arcs.find((x) => x.t >= 1) ?? arcs[k]!;
      a.t = -k * 0.16; a.d = 0.5; a.from.copy(from); a.to = to; a.by = by; a.dir.copy(dir); a.m.color.setHex(k % 2 ? 0xfff4d0 : 0xffb82e);
    }
  };
  const moveArcs = (dt: number) => {
    for (const a of arcs) {
      if (a.t >= 1) continue;
      a.t += dt / a.d;
      a.mesh.visible = a.t > 0 && a.t < 1;
      if (!a.mesh.visible) continue;
      if (a.by) a.from.copy(a.by.position).setY(a.by.position.y + 0.9);
      if (a.to) _a.copy(a.to.position).setY(a.to.position.y + 0.8); else _a.copy(a.from).addScaledVector(a.dir, 22);
      a.mesh.position.lerpVectors(a.from, _a, a.t);
      a.mesh.lookAt(_a);
      a.mesh.scale.setScalar(0.5 + a.t * 1.7 + 0.1 * Math.sin(clock * 60));
      a.m.opacity = Math.min(0.85, (1 - a.t) * 3) * Math.min(1, a.t * 5);
    }
  };
  /** WOOF! as a comic word that pops up and fades. */
  const words = new Map<string, THREE.CanvasTexture>();
  const word = (text: string) => {
    let t = words.get(text);
    if (!t) {
      const c = document.createElement("canvas"); c.width = 512; c.height = 200;
      const g = c.getContext("2d")!;
      g.font = "900 italic 128px L3cLG, Kanit, Impact, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
      g.translate(256, 104); g.rotate(-0.07); g.lineWidth = 30; g.strokeStyle = "#1a1020"; g.strokeText(text, 0, 0); g.lineWidth = 13; g.strokeStyle = "#fff"; g.strokeText(text, 0, 0);
      const f = g.createLinearGradient(0, -60, 0, 60); f.addColorStop(0, "#ffe14a"); f.addColorStop(1, "#ff6a1a"); g.fillStyle = f; g.fillText(text, 0, 0);
      t = keep(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; words.set(text, t);
    }
    return t;
  };
  const pops = Array.from({ length: 4 }, () => {
    const m = keep(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false }));
    const s = new THREE.Sprite(m); s.visible = false; s.renderOrder = 13; root.add(s);
    return { s, m, t: 9, on: null as THREE.Object3D | null };
  });
  const pop = (text: string, on: THREE.Object3D) => {
    const p = pops.reduce((a, b) => (b.t > a.t ? b : a));
    p.t = 0; p.on = on; p.m.map = word(text); p.m.needsUpdate = true; p.s.visible = true;
  };
  const movePops = (dt: number) => {
    for (const p of pops) {
      if (!p.s.visible) continue;
      p.t += dt;
      if (p.t > 0.9 || !p.on) { p.s.visible = false; continue; }
      const k = p.t < 0.14 ? (p.t / 0.14) * 1.25 : 1 + 0.25 * Math.exp(-(p.t - 0.14) * 14);
      p.s.position.copy(p.on.position).setY(p.on.position.y + 2.5 + p.t * 0.7);
      p.s.scale.set(3.6 * k, 1.41 * k, 1);
      p.m.opacity = Math.min(1, (0.9 - p.t) * 5);
    }
  };

  // ---------- meteors ----------
  const meteors = Array.from({ length: 8 }, () => {
    const g = new THREE.Group(); model("meteor", g, 3.4); g.visible = false; root.add(g);
    return { g, t: 0, wait: 0, on: null as THREE.Object3D | null, from: V(), land: () => {} };
  });
  /** Drops a burning rock on a racer. `land` runs as it hits. */
  const meteor = (on: THREE.Object3D, side: number, wait: number, land: () => void) => {
    const m = meteors.find((x) => !x.on);
    if (!m) { land(); return; }
    m.on = on; m.t = 0; m.wait = wait; m.land = land; m.from.set(side * 16, 34, 0);
  };
  const moveMeteors = (dt: number) => {
    for (const m of meteors) {
      if (!m.on) continue;
      if (m.wait > 0) { m.wait -= dt; continue; }
      m.t += dt / 0.85; m.g.visible = true;
      const f = Math.min(1, m.t) ** 1.6;
      m.g.position.copy(m.on.position).addScaledVector(m.from, 1 - f);
      m.g.rotation.set(clock * 7, clock * 4, 0);
      trail(m.g.position, 1.7); if (!phone) trail(_c.copy(m.g.position).addScaledVector(m.from, 0.03), 1.2);
      if (m.t < 1) continue;
      _c.copy(m.on.position).setY(m.on.position.y + 0.6);
      blast(_c, 3.6); m.g.visible = false; m.on = null; m.land();
    }
  };

  // ---------- warp gates ----------
  const gateMat = () => keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uF: { value: 0 }, uT: { value: 0 } },
    vertexShader: "varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: /* glsl */ `
      uniform float uF, uT; varying vec2 vP;
      void main() {
        float r = length(vP), a = atan(vP.y, vP.x);
        float s = sin(a * 3.0 + r * 9.0 - uT * 14.0), s2 = sin(a * 5.0 - r * 14.0 - uT * 20.0);
        float rim = smoothstep(0.14, 0.0, abs(r - 0.86)), inside = smoothstep(0.88, 0.80, r);
        vec3 c = mix(vec3(0.16, 0.04, 0.55), vec3(0.30, 0.85, 1.0), smoothstep(0.0, 0.7, s));
        c = mix(c, vec3(0.75, 0.40, 1.0), smoothstep(0.6, 1.0, s2)) + vec3(1.0, 0.95, 1.0) * pow(max(0.0, 1.0 - r * 1.6), 2.0);
        c += rim * vec3(1.1, 0.8, 1.6);
        gl_FragColor = vec4(c * 1.2, max(inside * 0.88, rim) * uF);
        ${tail}
      }`,
  }));
  const gateGeo = keep(new THREE.CircleGeometry(1, 48));
  const gates = Array.from({ length: GATES }, () => { const m = gateMat(); const mesh = new THREE.Mesh(gateGeo, m); mesh.visible = false; mesh.renderOrder = 8; root.add(mesh); return { mesh, m, t: 9 }; });
  const gate = (at: THREE.Vector3, dir: THREE.Vector3) => {
    const g = gates.reduce((a, b) => (b.t > a.t ? b : a));
    g.t = 0; g.mesh.position.copy(at); g.mesh.lookAt(_a.copy(at).add(dir)); g.mesh.visible = true;
  };

  // ---------- auras: flames and light that ride with the ship ----------
  // One skin round the hull and one long flame behind it, both drawn by the same shader. Forward is +Z here.
  const skinGeo = keep(new THREE.SphereGeometry(1, 26, 16)); skinGeo.rotateX(Math.PI / 2);
  const flameGeo = (() => {
    const pts = Array.from({ length: 17 }, (_, i) => { const s = i / 16; return new THREE.Vector2((0.62 + 0.9 * s) * (1 - s) ** 0.8 + 0.001, -s); });
    const g = new THREE.LatheGeometry(pts, 20); g.rotateX(Math.PI / 2);
    return keep(g);
  })();
  const auraMat = (tailPart: boolean) => keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: tailPart ? THREE.DoubleSide : THREE.FrontSide,
    uniforms: { uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uC: { value: new THREE.Color() }, uT: { value: 0 }, uOn: { value: 0 }, uRim: { value: 0 }, uSeed: { value: Math.random() * 9 } },
    vertexShader: /* glsl */ `
      uniform float uT, uSeed; varying vec3 vP, vN, vV; varying vec2 vU;
      void main() {
        vP = position; vU = uv; vec3 p = position;
        ${tailPart ? "float s = uv.y; p.xy *= 1.0 + 0.16 * s * sin(uT * 38.0 + s * 9.0 + uSeed) ; p.x += 0.10 * s * s * sin(uT * 23.0 + uSeed);" : ""}
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uA, uB, uC; uniform float uT, uOn, uSeed, uRim; varying vec3 vP, vN, vV; varying vec2 vU;
      float h2(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        ${tailPart ? `
        float s = vU.y, a = abs(vU.x - 0.5) * 12.0;
        float n = n2(vec2(a, s * 5.0 - uT * 9.0 + uSeed)) * 0.6 + n2(vec2(a * 2.3, s * 11.0 - uT * 15.0)) * 0.4;
        float heat = (1.0 - s) * 1.15 + (n - 0.5) * 1.25 - f * 0.55 + 0.05;
        float shape = smoothstep(0.10, 0.17, heat);
        // Three flat tones, like the fireballs: rim, body, hot core.
        vec3 c = mix(uC, uB, smoothstep(0.30, 0.38, heat)); c = mix(c, uA, smoothstep(0.66, 0.76, heat));
        gl_FragColor = vec4(c * 1.15, shape * 0.94 * uOn);` : `
        // Streaks of light running from the nose to the tail.
        float a = atan(vP.y, vP.x) * 2.55, z = vP.z;
        float n = n2(vec2(a, z * 1.6 + uT * 6.0 + uSeed)) * 0.65 + n2(vec2(a * 2.0, z * 3.0 + uT * 10.0)) * 0.35;
        float streak = smoothstep(0.52, 0.72, n), rim = pow(f, 2.2);
        vec3 c = mix(uC, uB, rim); c = mix(c, uA, streak * rim);
        gl_FragColor = vec4(mix(c, uA, streak * 0.6), (rim * uRim + streak * (0.10 + 0.55 * f)) * smoothstep(-0.95, 0.2, z + 0.4) * uOn);`}
        ${tail}
      }`,
  }));
  type AuraSlot = { g: THREE.Group; skin: THREE.ShaderMaterial; fire: THREE.ShaderMaterial; flame: THREE.Mesh; key: number; kind: Aura; t: number; on: number; pose: (at: THREE.Vector3, dir: THREE.Vector3) => void };
  const auras: AuraSlot[] = Array.from({ length: AURAS }, () => {
    const skin = auraMat(false), fire = auraMat(true), g = new THREE.Group(), a = new THREE.Mesh(skinGeo, skin), b = new THREE.Mesh(flameGeo, fire);
    a.scale.set(0.98, 0.92, 1.65); a.position.set(0, 0.32, 0.1); b.position.set(0, 0.12, -0.95);
    a.renderOrder = 9; b.renderOrder = 9; a.frustumCulled = b.frustumCulled = false; g.visible = false; g.add(a, b); root.add(g);
    return { g, skin, fire, flame: b, key: -99, kind: "fuel" as Aura, t: 0, on: 0, pose: () => {} };
  });
  /** Wraps racer `key` for `sec`. Calling again while it lasts extends it or changes its kind. */
  const aura = (key: number, kind: Aura, sec: number, pose: AuraSlot["pose"]) => {
    const s = auras.find((x) => x.key === key && x.t > 0) ?? auras.find((x) => x.t <= 0 && x.on <= 0) ?? (key < 0 ? auras[0] : undefined);
    if (!s) return;
    s.key = key; s.kind = kind; s.t = sec; s.pose = pose; s.g.visible = true;
    for (const m of [s.skin, s.fire]) { const [a, b, c] = AURA_COL[kind]; m.uniforms.uA!.value.setHex(a); m.uniforms.uB!.value.setHex(b); m.uniforms.uC!.value.setHex(c); }
    s.skin.uniforms.uRim!.value = kind === "star" ? 0.6 : kind === "warp" ? 0.42 : 0;
  };
  const auraOff = (key: number) => { for (const s of auras) if (s.key === key) s.t = 0; };
  const moveAuras = (dt: number) => {
    for (const s of auras) {
      if (!s.g.visible) continue;
      s.t -= dt;
      s.on += ((s.t > 0 ? 1 : 0) - s.on) * (1 - Math.exp(-dt * (s.t > 0 ? 16 : 7)));
      if (s.t <= 0 && s.on < 0.03) { s.on = 0; s.g.visible = false; s.key = -99; continue; }
      s.pose(s.g.position, _a); _b.copy(s.g.position).add(_a); s.g.lookAt(_b);
      const len = (s.kind === "sling" ? 2.2 : 3.1) * s.on * (0.92 + 0.08 * Math.sin(clock * 41));
      const w = s.kind === "sling" ? 0.5 : 0.72;
      s.flame.scale.set(w, w * 0.9, Math.max(0.05, len));
      for (const m of [s.skin, s.fire]) { m.uniforms.uT!.value = clock; m.uniforms.uOn!.value = s.on * (s.t < 0.6 && s.t > 0 && s.kind !== "sling" ? 0.7 + 0.3 * Math.sin(clock * 40) : 1); }
      if (s.kind === "star" && Math.random() < dt * 26) toBits(_c.copy(s.g.position).add(_b.set((Math.random() - 0.5) * 1.6, Math.random() * 1.1, (Math.random() - 0.5) * 1.6)), 1, 1.4, 0xffe27a, _a.multiplyScalar(26));
    }
  };

  // ---------- bits: little gold stars and paws that pop out of things and shrink ----------
  const starShape = new THREE.Shape(Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 0.46 : 1, a = (i / 10) * Math.PI * 2 + Math.PI / 2; return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r); }));
  const bitGeo = keep(new THREE.ExtrudeGeometry(starShape, { depth: 0.3, bevelEnabled: false })); bitGeo.translate(0, 0, -0.15);
  const bitMat = keep(new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.2, emissive: 0xffffff, emissiveIntensity: 0.0 }));
  bitMat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += diffuseColor.rgb * 0.75;"); };
  const bitsMesh = new THREE.InstancedMesh(bitGeo, bitMat, BITS);
  bitsMesh.frustumCulled = false; bitsMesh.visible = false; root.add(bitsMesh);
  const bs = Array.from({ length: BITS }, (_, i) => { bitsMesh.setMatrixAt(i, NONE); bitsMesh.setColorAt(i, new THREE.Color(1, 1, 1)); return { t: 0, life: 0, at: V(), vel: V(), r: 0, a: 0 }; });
  let bNext = 0;
  function toBits(at: THREE.Vector3, n: number, speed: number, tint: number, carry: THREE.Vector3 = NO_CARRY, size = 0.13) {
    for (let k = 0; k < n; k++) {
      const i = bNext; bNext = (bNext + 1) % BITS;
      const b = bs[i]!, a = Math.random() * 6.283;
      b.t = 0; b.life = 0.45 + Math.random() * 0.35; b.at.copy(at); b.a = Math.random() * 6;
      b.vel.set(Math.cos(a) * speed * (0.4 + Math.random() * 0.8), speed * (0.35 + Math.random() * 0.9), Math.sin(a) * speed * (0.4 + Math.random() * 0.8)).add(carry);
      b.r = size * (0.7 + Math.random() * 0.7);
      bitsMesh.setColorAt(i, _col.setHex(tint));
    }
    if (bitsMesh.instanceColor) bitsMesh.instanceColor.needsUpdate = true;
  }
  const moveBits = (dt: number) => {
    let live = false;
    for (let i = 0; i < BITS; i++) {
      const b = bs[i]!;
      if (b.life <= 0) continue;
      live = true; b.t += dt;
      if (b.t >= b.life) { b.life = 0; bitsMesh.setMatrixAt(i, NONE); continue; }
      b.vel.y -= 9 * dt; b.at.addScaledVector(b.vel, dt);
      const f = b.t / b.life, r = b.r * Math.min(1, f * 8) * (1 - f * f);
      bitsMesh.setMatrixAt(i, _m.compose(b.at, _q.setFromAxisAngle(_s.set(0.2, 1, 0).normalize(), b.a + b.t * 13), _s.set(r, r, r)));
    }
    if (live || bitsMesh.visible) bitsMesh.instanceMatrix.needsUpdate = true;
    bitsMesh.visible = live;
  };

  // ---------- the wake behind a racer: a tunnel of moving air you can sit in ----------
  const wakeMat = keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uOn: { value: 0 }, uFull: { value: 0 }, uLen: { value: 1 } },
    vertexShader: "uniform float uT; varying vec2 vU; varying float vZ; void main() { vU = uv; vec3 p = position; p.xy *= 1.0 + 0.05 * sin(uv.y * 20.0 - uT * 18.0); vec4 mv = modelViewMatrix * vec4(p, 1.0); vZ = -mv.z; gl_Position = projectionMatrix * mv; }",
    fragmentShader: /* glsl */ `
      uniform float uT, uOn, uFull, uLen; varying vec2 vU; varying float vZ;
      float h1(float x) { return fract(sin(x * 91.7) * 43758.5); }
      void main() {
        // Dashes racing back along the tube, one lane each, twisting as they go.
        float lanes = 26.0, x = (vU.x + vU.y * 0.10) * lanes, id = mod(floor(x), lanes), k = h1(id + 1.0);
        float across = 1.0 - abs(fract(x) - 0.5) * 2.0;
        float run = fract(vU.y * uLen * 0.10 * (0.7 + k * 0.6) - uT * (1.8 + k * 1.6) - k * 7.0);
        float dash = smoothstep(0.42, 0.0, run) * smoothstep(0.0, 0.05, run) * step(0.35 - uFull * 0.35, k);
        float ends = smoothstep(0.0, 0.18, vU.y) * smoothstep(1.0, 0.72, vU.y) * smoothstep(1.6, 4.0, vZ);
        vec3 c = mix(vec3(0.62, 0.90, 1.0), vec3(1.0, 0.78, 0.22), smoothstep(0.45, 1.0, uFull));
        gl_FragColor = vec4(c * 1.25, pow(across, 1.3) * dash * ends * uOn * (0.75 + 0.5 * uFull));
        ${tail}
      }`,
  }));
  const wakeGeo = keep(new THREE.CylinderGeometry(1, 1, 1, 26, 10, true)); wakeGeo.rotateX(Math.PI / 2);
  const wakeMesh = new THREE.Mesh(wakeGeo, wakeMat); wakeMesh.frustumCulled = false; wakeMesh.visible = false; wakeMesh.renderOrder = 8; root.add(wakeMesh);
  /** Call every frame: from the racer in front (or null) to the player. `pull` and `full` are 0..1. */
  const wake = (from: THREE.Vector3 | null, to: THREE.Vector3, pull: number, full: number) => {
    const u = wakeMat.uniforms;
    if (from) {
      const d = Math.max(3, from.distanceTo(to));
      _a.copy(from).sub(to).multiplyScalar(1 / d);
      _b.copy(to).addScaledVector(_a, -2.4); // the tunnel runs on past the player
      wakeMesh.position.lerpVectors(from, _b, 0.5).y += 0.5;
      wakeMesh.lookAt(_c.copy(from).setY(from.y + 0.5));
      wakeMesh.scale.set(1.5, 1.25, d + 2.4);
      u.uLen!.value = d + 2.4;
    }
    u.uT!.value = clock; u.uFull!.value = full; u.uOn!.value = pull;
    wakeMesh.visible = pull > 0.02;
  };

  return {
    aura, auraOff, bits: toBits, wake,
    model, blast, trail, beam, bolt, pulse, bark, pop, meteor, gate, puff,
    update: (dt: number) => {
      clock += dt;
      moveMeteors(dt); movePuffs(dt); moveChunks(dt); moveBeams(dt); moveBolts(dt); moveArcs(dt); movePops(dt); moveAuras(dt); moveBits(dt);
      if (dome.visible) {
        domeT += dt / 0.65;
        if (domeT >= 1) dome.visible = false;
        dome.scale.setScalar(domeR * (1 - (1 - Math.min(1, domeT)) ** 3)); domeMat.uniforms.uF!.value = domeT; domeMat.uniforms.uT!.value = clock;
      }
      for (const g of gates) {
        if (!g.mesh.visible) continue;
        g.t += dt;
        if (g.t > 1) { g.mesh.visible = false; continue; }
        g.mesh.scale.setScalar(3.4 * Math.min(1, g.t * 6) * (1 - Math.max(0, g.t - 0.75) * 3)); g.m.uniforms.uF!.value = Math.min(1, (1 - g.t) * 4); g.m.uniforms.uT!.value = clock;
      }
    },
    dispose: () => { gone = true; chunks.dispose(); bitsMesh.dispose(); for (const b of beams) b.loops.dispose(); for (const d of trash) d.dispose(); },
  };
}
export type ItemFx = ReturnType<typeof createItemFx>;

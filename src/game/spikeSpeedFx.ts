import * as THREE from "three";
import { onMiniTurbo, type MiniTurboTier } from "./spikeFeelExtras";

/**
 * Spike speed lines — camera-locked additive warp streaks in the screen
 * periphery. One InstancedMesh (1 draw call). Streaks fly from mid-periphery
 * toward the screen edges; a vertex-shader NDC mask fades anything inside the
 * central ellipse so the road ahead / ship are never covered. Bottom-centre
 * wedge (where the ship sits) is skipped at spawn.
 *
 * update(dt, speed01, boosting, mtFlash):
 *  - speed01: 0..1 (spike3d |speed| / (MAX_SPEED*BOOST_MULT)); zero below 0.3,
 *    full cruise strength at ≈0.57 (non-boost top speed)
 *  - boosting: sustained boost → brighter, longer, warmer streaks
 *  - mtFlash: truthy on mini-turbo release; rising edge fires a short flare
 *    (pass a boolean each frame, or a number > 0)
 *  - slipstream (optional): drafting behind a rival → streaks show even below
 *    the speed threshold (cool blue-white, medium intensity)
 */
export type SpeedFxHandle = {
  update: (
    dt: number,
    speed01: number,
    boosting: boolean,
    mtFlash: boolean | number,
    /** 0..1: how hard the wake ahead is pulling. */
    slipstream?: number,
  ) => void;
  dispose: () => void;
};

const COUNT = 64;
const Z_FAR = -26;
const Z_NEAR = -1.4;
const R_MIN = 4.6;
const R_MAX = 8.5;

export function createSpeedFx(camera: THREE.PerspectiveCamera, scene: THREE.Scene): SpeedFxHandle {
  // Unit streak: width along X (−0.5..0.5), length along +Z (0..1). uv.y = along length.
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 0, 1, -0.5, 0, 1]), 3),
  );
  geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const seeds = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) seeds[i] = 0.55 + Math.random() * 0.45;
  geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 1));

  const uniforms = {
    uOpacity: { value: 0 },
    uColor: { value: new THREE.Color(0xdff6ff) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float aSeed;
      varying vec2 vUv;
      varying float vSeed;
      varying float vMask;
      void main() {
        vUv = uv;
        vSeed = aSeed;
        vec4 clip = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vec2 ndc = clip.xy / max(clip.w, 1e-3);
        // keep the view centre clean: fade inside an ellipse ~60% of the screen
        vMask = smoothstep(0.42, 0.72, length(ndc * vec2(0.9, 1.0)));
        gl_Position = clip;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying float vSeed;
      varying float vMask;
      void main() {
        float across = 1.0 - abs(vUv.x * 2.0 - 1.0);
        across = pow(across, 1.6);
        // tail (far, uv.y=0) fades in, head (near, uv.y=1) bright then soft cap
        float along = smoothstep(0.0, 0.7, vUv.y) * (1.0 - smoothstep(0.92, 1.0, vUv.y));
        float a = across * along * uOpacity * vSeed * vMask;
        if (a < 0.002) discard;
        gl_FragColor = vec4(uColor * a, a);
      }
    `,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, COUNT);
  mesh.frustumCulled = false;
  mesh.renderOrder = 9000;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.visible = false;
  const rig = new THREE.Group();
  rig.name = "spikeSpeedFx";
  rig.add(mesh);
  scene.add(rig);

  type Streak = { ang: number; r: number; z: number; w: number; vMul: number };
  const pickAngle = () => {
    // skip bottom-centre wedge (ship) — ±32° around straight down
    for (;;) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.abs(((a + Math.PI / 2 + Math.PI) % (Math.PI * 2)) - Math.PI);
      if (d > 0.56) return a;
    }
  };
  const spawn = (s: Streak, anywhere: boolean) => {
    s.ang = pickAngle();
    s.r = R_MIN + Math.random() * (R_MAX - R_MIN);
    s.z = anywhere ? THREE.MathUtils.lerp(Z_FAR, Z_NEAR, Math.random()) : Z_FAR - Math.random() * 6;
    s.w = 0.035 + Math.random() * 0.05;
    s.vMul = 0.75 + Math.random() * 0.5;
  };
  const streaks: Streak[] = [];
  for (let i = 0; i < COUNT; i++) {
    const s: Streak = { ang: 0, r: 0, z: 0, w: 0, vMul: 1 };
    spawn(s, true);
    streaks.push(s);
  }

  let intensity = 0;
  let flare = 0;
  let lastMt = false;
  const warm = new THREE.Color(0xffd08a);
  const cool = new THREE.Color(0xdff6ff);
  const mtCol = new THREE.Color(0x8ad8ff);
  // Mini-turbo flare keyed off Drive Feel's onMiniTurbo(tier), colored per tier.
  const MT_TIER_COL: Record<MiniTurboTier, number> = { blue: 0x5cc8ff, orange: 0xffa040, pink: 0xff5fd2 };
  let flareQueued = false;
  const offMt = onMiniTurbo((tier) => {
    mtCol.setHex(MT_TIER_COL[tier] ?? 0x8ad8ff);
    flareQueued = true;
  });
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();
  const _zAxis = new THREE.Vector3(0, 0, 1);

  const update = (
    dt: number,
    speed01: number,
    boosting: boolean,
    mtFlash: boolean | number,
    slipstream = 0,
  ) => {
    const mt = typeof mtFlash === "number" ? mtFlash > 0 : !!mtFlash;
    if ((mt && !lastMt) || flareQueued) flare = 1;
    flareQueued = false;
    lastMt = mt;
    flare = Math.max(0, flare - dt * 2.2);

    // spike3d speed01 = |speed|/(MAX*BOOST_MULT): cruise top ≈ 0.57, boost → 1.
    const base = THREE.MathUtils.smoothstep(speed01, 0.3, 0.57) * 0.55 + THREE.MathUtils.smoothstep(speed01, 0.57, 1) * 0.3;
    const slip = speed01 > 0.15 ? slipstream * 0.95 : 0;
    const target =
      speed01 < 0.05 ? 0 : Math.min(1.4, Math.max(base, slip) + (boosting ? 0.35 : 0) + flare * 0.7);
    intensity += (target - intensity) * (1 - Math.exp(-dt * (target > intensity ? 10 : 4)));
    if (intensity < 0.004) {
      mesh.visible = false;
      return;
    }
    mesh.visible = true;

    rig.position.copy(camera.position);
    rig.quaternion.copy(camera.quaternion);

    uniforms.uOpacity.value = Math.min(1, intensity);
    const c = uniforms.uColor.value;
    c.copy(cool).lerp(warm, boosting ? 0.55 : 0).lerp(mtCol, flare * 0.6);

    const aspect = camera.aspect || 1;
    const vel = 22 + speed01 * 60 + (boosting ? 25 : 0) + flare * 40;
    const len = 1.2 + intensity * 6.5 + flare * 4;
    for (let i = 0; i < COUNT; i++) {
      const s = streaks[i]!;
      s.z += vel * s.vMul * dt;
      if (s.z > Z_NEAR) spawn(s, false);
      const x = Math.cos(s.ang) * s.r * Math.min(aspect, 2.2);
      const y = Math.sin(s.ang) * s.r;
      // Orient so local X = tangential (perp. to radial in view plane), Z = view axis.
      _q.setFromAxisAngle(_zAxis, s.ang + Math.PI / 2);
      _p.set(x, y, s.z - len); // tail at far end, head at s.z
      _s.set(s.w * (1 + flare * 0.8), 1, len * s.vMul);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  let disposed = false;
  return {
    update: (dt, speed01, boosting, mtFlash, slipstream) => {
      if (!disposed) update(dt, speed01, boosting, mtFlash, slipstream);
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      offMt();
      scene.remove(rig);
      rig.clear();
      mesh.dispose();
      geo.dispose();
      mat.dispose();
    },
  };
}

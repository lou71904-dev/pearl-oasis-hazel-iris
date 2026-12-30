/**
 * Generated skies for the space tracks. Each one is drawn once into a cube texture while the race
 * loads, so a detailed sky costs nothing per frame. Stars are separate points, so they stay sharp.
 */
import * as THREE from "three";

type RGB = [number, number, number];
type Dir = [number, number, number];

export type SkySpec = {
  top: RGB;
  horizon: RGB;
  /** Colour below the horizon, seen past the edge of the ground. */
  floor: RGB;
  /** 0 = no air, 1 = thick band of glow on the horizon. */
  air: number;
  stars: number;
  nebula?: { a: RGB; b: RGB; amount: number };
  /** Galaxy band strength. */
  galaxy?: number;
  aurora?: { low: RGB; high: RGB; amount: number };
  planet?: {
    dir: Dir;
    /** Angular size, as the sine of the visible radius. */
    size: number;
    kind: "gas" | "earth" | "hole";
    a: RGB;
    b: RGB;
    c: RGB;
    air: RGB;
    rings?: boolean;
  };
  sunSize: number;
  /** Heaped clouds: sunlit and shaded colour, and how much of the sky they fill. */
  clouds?: { lit: RGB; shade: RGB; amount: number };
};

const v3 = (c: RGB | Dir) => new THREE.Vector3(...c);

const FRAG = /* glsl */ `
varying vec3 vDir;
uniform vec3 uTop, uHorizon, uFloor, uSunDir, uSunCol, uNebA, uNebB, uAurLo, uAurHi;
uniform vec3 uPDir, uPa, uPb, uPc, uPAir;
uniform vec3 uCloudA, uCloudB;
uniform float uCloud;
uniform float uAir, uNeb, uGal, uAur, uPSize, uSunSize;
uniform int uKind;
uniform bool uRings;
float h3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 7; i++) { s += a * n3(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }

vec3 planetSkin(vec3 n, vec3 axis) {
  float lat = dot(n, axis);
  if (uKind == 1) {
    float land = smoothstep(0.50, 0.56, fbm(n * 2.3 + 4.0));
    vec3 soil = mix(uPb, uPc, smoothstep(0.35, 0.7, fbm(n * 6.0)));
    vec3 col = mix(uPa, soil, land);
    col = mix(col, vec3(0.8), smoothstep(0.80, 0.90, abs(lat) + fbm(n * 5.0) * 0.12));
    float cloud = smoothstep(0.50, 0.74, fbm(n * vec3(3.2, 5.0, 3.2) + fbm(n * 4.0) * 1.6));
    return mix(col, vec3(0.85, 0.88, 0.92), cloud * 0.9);
  }
  // Gas giant: bands sheared by turbulence, with storm ovals.
  float w = fbm(n * vec3(4.0, 9.0, 4.0)) - 0.5;
  float fine = fbm(n * vec3(9.0, 40.0, 9.0) + w * 3.0) - 0.5;
  float y = lat + w * 0.09 + fine * 0.03;
  float b = n3(vec3(y * 9.0, 3.1, 7.7)) * 0.6 + n3(vec3(y * 23.0, 1.7, 2.2)) * 0.4;
  vec3 col = mix(uPa, uPb, smoothstep(0.3, 0.62, b));
  col = mix(col, uPc, smoothstep(0.58, 0.8, b + fine * 0.4));
  return col * (0.86 + 0.5 * (fine + 0.28));
}

void main() {
  vec3 d = normalize(vDir);
  float up = d.y;
  vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.55, max(up, 0.0)));
  col = mix(uTop, col, clamp(uAir + 0.25, 0.0, 1.0));
  float s = max(dot(d, uSunDir), 0.0);

  // Galaxy: a grainy band with dark dust lanes.
  if (uGal > 0.0) {
    vec3 gn = normalize(vec3(0.42, 0.62, 0.66));
    float g = dot(d, gn);
    float band = exp(-g * g * 16.0);
    float lane = smoothstep(0.42, 0.62, fbm(d * 5.0 + 2.0)) * exp(-g * g * 90.0);
    float body = pow(fbm(d * 3.4 + 9.0), 2.0) * 2.0;
    col += (vec3(0.30, 0.28, 0.34) * body * band + vec3(0.42, 0.33, 0.27) * exp(-g * g * 60.0) * body) * (1.0 - lane * 0.85) * uGal;
  }
  if (uNeb > 0.0) {
    float w = fbm(d * 1.7 + 3.0);
    float m = pow(smoothstep(0.42, 0.86, fbm(d * 2.1 + w * 1.9)), 1.6);
    float f = fbm(d * 7.0 + w * 3.0);
    col += mix(uNebA, uNebB, smoothstep(0.35, 0.65, fbm(d * 2.6 + 20.0))) * m * (0.35 + 1.3 * f) * uNeb;
  }
  if (uAur > 0.0) {
    vec2 q = normalize(d.xz + 1e-4);
    for (int i = 0; i < 3; i++) {
      float k = float(i);
      float base = 0.10 + 0.10 * k + 0.20 * (fbm(vec3(q * (1.3 + k * 0.4), k * 5.0)) - 0.5);
      float t = up - base;
      float ray = 0.35 + 0.65 * fbm(vec3(q * (16.0 + k * 8.0), k * 3.0));
      ray *= 0.6 + 0.8 * n3(vec3(q * 85.0, k));
      float on = smoothstep(0.42, 0.62, fbm(vec3(q * 1.6, 9.0 + k * 4.0)));
      float curtain = smoothstep(-0.012, 0.012, t) * exp(-max(t, 0.0) * (7.0 + 6.0 * ray));
      col += mix(uAurLo, uAurHi, smoothstep(0.02, 0.26, t)) * curtain * ray * on * uAur;
    }
  }

  // Sun, behind any planet.
  float edge = 1.0 - uSunSize;
  if (uSunSize > 0.0) {
    col += uSunCol * (pow(s, 1600.0) * 0.45 + pow(s, 90.0) * 0.05);
    col += uSunCol * smoothstep(edge, edge + uSunSize * 0.8, s) * 11.0;
  }

  if (uPSize > 0.0) {
    vec3 P = uPDir;
    vec3 R = normalize(cross(vec3(0.0, 1.0, 0.0), P));
    vec3 U = cross(P, R);
    vec2 q = vec2(dot(d, R), dot(d, U)) / uPSize;
    float r = length(q);
    bool front = dot(d, P) > 0.0;
    vec3 flat_ = R * q.x + U * q.y;
    if (front && uKind == 2) {
      // Black hole: shadow, photon ring, thin hot disc and the disc's image bent over the top.
      float ang = atan(q.y, q.x);
      vec3 N = normalize(U * 0.985 + P * 0.17 + R * 0.10);
      float t = -dot(flat_, N) / dot(P, N);
      vec3 hit = flat_ + P * t;
      float hr = length(hit);
      float swirl = fbm(vec3(hit.x, hit.y, hit.z) * 0.9 + hr * 1.4);
      float disc = smoothstep(1.35, 1.7, hr) * (1.0 - smoothstep(3.0, 6.2, hr)) * (0.35 + 1.2 * swirl);
      float beam = 1.0 + 0.75 * clamp(-q.x / max(hr, 0.01), -1.0, 1.0);
      vec3 heat = mix(uPa, uPb, clamp((hr - 1.5) / 3.2, 0.0, 1.0));
      col *= smoothstep(1.0, 1.10, r);
      float bent = exp(-pow((r - 1.42) * 4.2, 2.0)) * (0.6 + 0.5 * fbm(vec3(ang * 2.0, r * 6.0, 1.0)));
      col += uPb * bent * 0.75 * beam;
      col += uPc * exp(-pow((r - 1.06) * 34.0, 2.0)) * 1.7;
      if (r > 1.0 || t < 0.0) col += heat * disc * beam * 1.25;
      col += uPb * 0.05 * exp(-r * 0.6);
    } else if (front) {
      vec3 axis = normalize(U + R * 0.32 + P * -0.16);
      if (r < 1.0) {
        vec3 n = flat_ - P * sqrt(1.0 - r * r);
        float l = dot(n, uSunDir);
        float lit = smoothstep(-0.10, 0.45, l);
        vec3 skin = planetSkin(n, axis) * (lit * (0.35 + 0.65 * max(l, 0.0)) * (uKind == 1 ? 1.3 : 0.62) + 0.004);
        if (uRings) {
          float shade = dot(n, axis);
          skin *= 1.0 - 0.5 * exp(-pow((shade - 0.22) * 9.0, 2.0)) * lit;
        }
        float fres = pow(r, 6.0);
        skin = mix(skin, uPAir * lit * 1.4, fres * 0.7);
        // By day the night side is lost in the sky, as our own Moon's is.
        skin += col * (1.0 - lit) * clamp(uAir * 1.7, 0.0, 1.0);
        col = mix(col, skin, 1.0 - smoothstep(0.994, 1.0, r));
      } else {
        float glow = exp(-(r - 1.0) * 26.0);
        col += uPAir * glow * 0.7 * smoothstep(-0.5, 0.6, dot(normalize(flat_), uSunDir));
      }
      if (uRings) {
        float t = -dot(flat_, axis) / dot(P, axis);
        vec3 hit = flat_ + P * t;
        float hr = length(hit);
        bool hidden = r < 1.0 && t > -sqrt(max(1.0 - r * r, 0.0));
        if (!hidden && hr > 1.24 && hr < 2.35) {
          float a = 0.25 + 0.75 * n3(vec3(hr * 26.0, 0.5, 0.5)) * (0.6 + 0.6 * n3(vec3(hr * 90.0, 2.0, 2.0)));
          a *= smoothstep(1.24, 1.34, hr) * (1.0 - smoothstep(2.22, 2.35, hr));
          a *= 1.0 - 0.92 * smoothstep(0.02, 0.0, abs(hr - 1.98) - 0.035);
          float along = dot(hit, uSunDir);
          float off = length(hit - uSunDir * along);
          float sh = along < 0.0 ? smoothstep(0.94, 1.04, off) : 1.0;
          col = mix(col, mix(uPb, uPa, n3(vec3(hr * 14.0, 4.0, 4.0))) * (0.04 + 0.9 * sh), a * 0.9);
        }
      }
    }
  }
  if (uCloud > 0.0 && up > 0.0) {
    // Layers of heaped cloud, thicker toward the horizon, lit from the sun's side.
    for (int i = 0; i < 2; i++) {
      float k = float(i);
      float lift = up + 0.10 + k * 0.07;
      vec3 q = vec3(d.x / lift, k * 7.0 + 2.0, d.z / lift) * (0.62 + k * 0.5);
      vec3 toSun = vec3(uSunDir.x, 0.0, uSunDir.z) * 0.10;
      float shape = fbm(q + vec3(fbm(q * 1.7) * 0.5));
      float ahead = fbm(q + toSun + vec3(fbm((q + toSun) * 1.7) * 0.5));
      float cut = mix(0.68, 0.42, uCloud);
      float body = smoothstep(cut, cut + 0.10, shape);
      float light = clamp(0.55 + (shape - ahead) * 5.0 + (0.62 - shape) * 1.2, 0.0, 1.0);
      vec3 tint = mix(uCloudB, uCloudA, light) * (1.0 + pow(s, 6.0) * 0.8);
      float show = smoothstep(0.0, 0.09, up) * (1.0 - smoothstep(0.45, 0.85, up));
      col = mix(col, tint, body * show * (0.92 - k * 0.25));
    }
  }
  // Air glow sits in front of everything far away.
  float band = exp(-max(up, 0.0) * 9.0) * uAir;
  col = mix(col, uHorizon, band * 0.85);
  col = mix(col, uFloor, smoothstep(0.004, -0.02, up));
  gl_FragColor = vec4(col, 1.0);
}`;

export type BuiltSky = { target: THREE.WebGLCubeRenderTarget; stars: THREE.Points | null; dispose: () => void };

export function buildSky(renderer: THREE.WebGLRenderer, spec: SkySpec, sunDir: THREE.Vector3, sunColor: THREE.Color, phone: boolean): BuiltSky {
  const p = spec.planet;
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    uniforms: {
      uTop: { value: v3(spec.top) }, uHorizon: { value: v3(spec.horizon) }, uFloor: { value: v3(spec.floor) },
      uSunDir: { value: sunDir }, uSunCol: { value: sunColor },
      uNebA: { value: v3(spec.nebula?.a ?? [0, 0, 0]) }, uNebB: { value: v3(spec.nebula?.b ?? [0, 0, 0]) }, uNeb: { value: spec.nebula?.amount ?? 0 },
      uAurLo: { value: v3(spec.aurora?.low ?? [0, 0, 0]) }, uAurHi: { value: v3(spec.aurora?.high ?? [0, 0, 0]) }, uAur: { value: spec.aurora?.amount ?? 0 },
      uPDir: { value: v3(p?.dir ?? [0, 1, 0]).normalize() }, uPSize: { value: p?.size ?? 0 },
      uPa: { value: v3(p?.a ?? [0, 0, 0]) }, uPb: { value: v3(p?.b ?? [0, 0, 0]) }, uPc: { value: v3(p?.c ?? [0, 0, 0]) }, uPAir: { value: v3(p?.air ?? [0, 0, 0]) },
      uKind: { value: p?.kind === "earth" ? 1 : p?.kind === "hole" ? 2 : 0 }, uRings: { value: !!p?.rings },
      uCloudA: { value: v3(spec.clouds?.lit ?? [0, 0, 0]) }, uCloudB: { value: v3(spec.clouds?.shade ?? [0, 0, 0]) }, uCloud: { value: spec.clouds?.amount ?? 0 },
      uAir: { value: spec.air }, uGal: { value: spec.galaxy ?? 0 }, uSunSize: { value: spec.sunSize },
    },
    vertexShader: "varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: FRAG,
  });
  const geo = new THREE.SphereGeometry(10, 32, 24);
  const scene = new THREE.Scene();
  const ball = new THREE.Mesh(geo, mat);
  ball.frustumCulled = false;
  scene.add(ball);
  const target = new THREE.WebGLCubeRenderTarget(phone ? 512 : 1024, { type: THREE.HalfFloatType });
  const cam = new THREE.CubeCamera(0.1, 50, target);
  const tone = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  cam.update(renderer, scene);
  renderer.toneMapping = tone;
  geo.dispose();
  mat.dispose();

  let stars: THREE.Points | null = null;
  const count = Math.round(spec.stars * (phone ? 0.5 : 1));
  if (count > 0) {
    const pos = new Float32Array(count * 3);
    const tint = new Float32Array(count * 4);
    const pd = v3(p?.dir ?? [0, 1, 0]).normalize();
    const clear = p ? Math.cos(Math.min(1.5, Math.asin(Math.min(1, p.size)) * (p.rings || p.kind === "hole" ? 1.7 : 1.03))) : 2;
    const d = new THREE.Vector3();
    let seed = 7;
    const rnd = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < count; i++) {
      do {
        d.set(rnd() * 2 - 1, rnd() * 1.02 - 0.02, rnd() * 2 - 1);
      } while (d.lengthSq() > 1 || d.lengthSq() < 0.01 || d.normalize().dot(pd) > clear);
      d.toArray(pos, i * 3);
      const warm = rnd();
      const mag = 0.18 + rnd() ** 7 * 2.6;
      tint.set([(0.8 + warm * 0.35) * mag, 0.9 * mag, (1.25 - warm * 0.5) * mag, 1 + Math.min(1, mag) * 1.2], i * 4);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    sg.setAttribute("aTint", new THREE.BufferAttribute(tint, 4));
    const sm = new THREE.ShaderMaterial({
      // Drawn with the background, not over the scenery, so it stays in the opaque pass.
      transparent: false,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      uniforms: { uAir: { value: spec.air } },
      vertexShader: `
        attribute vec4 aTint;
        uniform float uAir;
        varying vec3 vC;
        void main() {
          vC = aTint.rgb * mix(1.0, smoothstep(0.02, 0.35, position.y), uAir);
          vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
          gl_Position = p.xyww;
          gl_PointSize = aTint.a;
        }`,
      fragmentShader: `
        varying vec3 vC;
        void main() {
          gl_FragColor = vec4(vC * smoothstep(0.62, 0.15, length(gl_PointCoord - 0.5)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    stars = new THREE.Points(sg, sm);
    stars.name = "worldStars";
    stars.frustumCulled = false;
    stars.renderOrder = -999;
  }
  return {
    target,
    stars,
    dispose: () => {
      target.dispose();
      stars?.geometry.dispose();
      (stars?.material as THREE.Material | undefined)?.dispose();
    },
  };
}

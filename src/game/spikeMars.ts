/**
 * Realistic Mars look (Valles). Everything here is generated at runtime, so it adds no downloads.
 *
 *  - low afternoon sun, dusty sky with the blue glow Mars has around its sun, matching haze
 *  - sand, rock strata, basalt road and wind-blown dust shaded from one tiling height/normal texture
 *  - canyon walls round the horizon, scattered boulders, drifting dust, dust kicked up by the ship
 *  - desktop only: real sun shadows, reflections, bloom and film grade
 *
 * Quality: phones and software GL get "low" (no shadow map, no post). Desktop starts on "high" and
 * steps down by itself if the frame time stays bad. Force either with ?gfx=high or ?gfx=low.
 */
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { groundFieldFor } from "./spikeGround";

export const MARS_THEMES = new Set<string>(["valles"]);

type Kind = "sand" | "verge" | "cliff" | "rock" | "road" | "built" | "ship";
type LitMaterial = THREE.MeshLambertMaterial | THREE.MeshPhongMaterial | THREE.MeshStandardMaterial;

export type MarsLook = {
  /** Call once every asset is in the scene, before the first visible frame. */
  apply: () => Promise<void>;
  render: () => void;
  dispose: () => void;
};

const SUN_DIR = new THREE.Vector3(0.55, 0.36, -0.72).normalize();
const SUN_COLOR = new THREE.Color(1.0, 0.8, 0.6);
const HAZE = new THREE.Color(0.6, 0.345, 0.2);
const HAZE_SUN = new THREE.Color(0.95, 0.72, 0.55);
const HAZE_DENSITY = 0.0017;

/* ---------- tiling detail texture: rg = surface slope, b = height, a = grit ---------- */

const makeDetail = (size: number): THREE.DataTexture => {
  let seed = 1337;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const lattice = (cells: number) => Float32Array.from({ length: cells * cells }, rnd);
  const height = new Float32Array(size * size);
  const addNoise = (cells: number, amp: number) => {
    const g = lattice(cells);
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * cells;
      const y0 = Math.floor(fy);
      const ty = fy - y0;
      const sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * cells;
        const x0 = Math.floor(fx);
        const tx = fx - x0;
        const sx = tx * tx * (3 - 2 * tx);
        const x1 = (x0 + 1) % cells;
        const y1 = (y0 + 1) % cells;
        const a = g[y0 * cells + x0]! * (1 - sx) + g[y0 * cells + x1]! * sx;
        const b = g[y1 * cells + x0]! * (1 - sx) + g[y1 * cells + x1]! * sx;
        height[y * size + x]! += (a * (1 - sy) + b * sy) * amp;
      }
    }
  };
  for (const [cells, amp] of [[4, 0.3], [8, 0.24], [16, 0.17], [32, 0.11], [64, 0.07], [128, 0.05]] as const) addNoise(cells, amp);
  // Pebbles: half-buried domes of mixed size.
  const grit = new Float32Array(size * size);
  const pebbles = Math.round(size * 1.7);
  for (let i = 0; i < pebbles; i++) {
    const r = (0.0025 + 0.013 * rnd() ** 5) * size;
    const px = rnd() * size;
    const py = rnd() * size;
    const lift = 0.1 + 0.16 * rnd();
    const tint = 0.4 + 0.6 * rnd();
    const R = Math.ceil(r);
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const d = Math.hypot(dx, dy) / r;
        if (d >= 1) continue;
        const k = (((Math.floor(py) + dy + size) % size) * size) + ((Math.floor(px) + dx + size) % size);
        height[k]! += lift * Math.sqrt(1 - d * d) * (r / (0.012 * size));
        grit[k] = Math.max(grit[k]!, tint * Math.min(1, (1 - d) * 3));
      }
    }
  }
  const out = new Uint8Array(size * size * 4);
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  const slope = size / 34;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const k = y * size + x;
      const hx = height[y * size + ((x + 1) % size)]! - height[y * size + ((x - 1 + size) % size)]!;
      const hy = height[((y + 1) % size) * size + x]! - height[((y - 1 + size) % size) * size + x]!;
      out[k * 4] = byte(0.5 - hx * slope * 0.5);
      out[k * 4 + 1] = byte(0.5 - hy * slope * 0.5);
      out[k * 4 + 2] = byte(height[k]!);
      out[k * 4 + 3] = byte(grit[k]!);
    }
  }
  const tex = new THREE.DataTexture(out, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
};

/* ---------- shared GLSL ---------- */

const HAZE_GLSL = /* glsl */ `
vec3 marsHaze(vec3 col, vec3 wpos) {
  vec3 ray = wpos - cameraPosition;
  float d = length(ray);
  vec3 v = ray / max(d, 0.001);
  // Dust hugs the canyon floor, so high rims stay clearer than the ground at the same range.
  float thick = mix(1.0, 0.55, smoothstep(10.0, 160.0, wpos.y));
  float f = 1.0 - exp(-pow(d * uHazeD * thick, 1.25));
  float s = max(dot(v, uSunDir), 0.0);
  return mix(col, mix(uHaze, uHazeSun, pow(s, 5.0) * 0.75), f);
}`;

const FRAG_HEAD = /* glsl */ `
varying vec3 vMarsW;
uniform sampler2D uDetail;
uniform vec3 uSunDir;
uniform vec3 uHaze;
uniform vec3 uHazeSun;
uniform float uHazeD;
${HAZE_GLSL}
vec3 marsBump = vec3(0.0);
float marsRough = 0.95;
vec4 marsTri(vec3 p, vec3 n, float s) {
  vec3 w = pow(abs(n), vec3(4.0));
  w /= (w.x + w.y + w.z);
  return texture2D(uDetail, p.zy * s) * w.x + texture2D(uDetail, p.xz * s) * w.y + texture2D(uDetail, p.xy * s) * w.z;
}
// Two rotated scales of the same tile, so the repeat never lines up.
vec4 marsPlan(vec2 p, float s) {
  vec4 a = texture2D(uDetail, p * s);
  vec4 b = texture2D(uDetail, mat2(0.8, 0.6, -0.6, 0.8) * p * s * 0.37 + 0.31);
  return a * 0.6 + b * 0.4;
}
float marsMacro(vec2 p) {
  return texture2D(uDetail, p * 0.0031).b * 0.6 + texture2D(uDetail, mat2(0.6, 0.8, -0.8, 0.6) * p * 0.0107).b * 0.4;
}`;

/** Runs after the base colour is known. gN = true surface normal in world space. */
const SURFACE: Record<Kind, string> = {
  sand: /* glsl */ `
    vec4 dt = marsPlan(vMarsW.xz, 0.16);
    vec4 fine = texture2D(uDetail, vMarsW.xz * 0.62);
    float near = 1.0 - smoothstep(12.0, 70.0, distance(vMarsW, cameraPosition));
    float macro = marsMacro(vMarsW.xz);
    float drift = smoothstep(0.42, 0.62, macro);
    // Wind ripples, only where loose sand has collected.
    float warp = macro * 26.0 + dt.b * 2.2;
    float phase = (vMarsW.x * 0.72 + vMarsW.z * 0.69) * 4.4 + warp;
    float rip = sin(phase) * drift * (1.0 - smoothstep(18.0, 55.0, distance(vMarsW, cameraPosition)));
    vec3 col = mix(vec3(0.27, 0.112, 0.052), vec3(0.50, 0.235, 0.112), drift);
    col *= 0.72 + 0.56 * dt.b;
    col = mix(col, vec3(0.155, 0.088, 0.062), dt.a * 0.6 * (1.0 - drift * 0.7));
    col *= 1.0 + rip * 0.07;
    float steep = 1.0 - smoothstep(0.72, 0.93, gN.y);
    col = mix(col, vec3(0.21, 0.095, 0.05), steep * 0.8);
    diffuseColor.rgb = col;
    vec2 sl = (dt.rg - 0.5) * 1.5 * (1.0 - drift * 0.45) + (fine.rg - 0.5) * 0.8 * near;
    sl += vec2(0.72, 0.69) * cos(phase) * 0.16 * abs(rip);
    marsBump = vec3(sl.x, 0.0, sl.y);`,
  verge: /* glsl */ `
    vec4 dt = marsPlan(vMarsW.xz, 0.22);
    vec4 fine = texture2D(uDetail, vMarsW.xz * 0.8);
    float macro = marsMacro(vMarsW.xz);
    vec3 col = mix(vec3(0.36, 0.165, 0.08), vec3(0.47, 0.225, 0.11), smoothstep(0.4, 0.65, macro));
    col *= 0.7 + 0.6 * dt.b;
    col = mix(col, vec3(0.13, 0.08, 0.06), dt.a * 0.7);
    diffuseColor.rgb = col;
    vec2 sl = (dt.rg - 0.5) * 1.6 + (fine.rg - 0.5) * 0.9;
    marsBump = vec3(sl.x, 0.0, sl.y);`,
  cliff: /* glsl */ `
    vec4 dt = marsTri(vMarsW, gN, 0.021);
    vec4 fine = marsTri(vMarsW, gN, 0.13);
    // Sediment bands: warped world height through the noise tile gives uneven layer thickness.
    float y = vMarsW.y + (dt.b - 0.5) * 9.0;
    float band = texture2D(uDetail, vec2(0.37, y * 0.0125)).b * 0.65 + texture2D(uDetail, vec2(0.71, y * 0.052)).b * 0.35;
    vec3 rock = mix(vec3(0.15, 0.062, 0.036), vec3(0.42, 0.20, 0.105), smoothstep(0.32, 0.68, band));
    rock *= 0.6 + 0.8 * fine.b;
    float flat_ = smoothstep(0.7, 0.92, gN.y + (fine.b - 0.5) * 0.22);
    vec3 dust = vec3(0.45, 0.21, 0.10) * (0.8 + 0.4 * dt.b);
    diffuseColor.rgb = mix(rock, dust, flat_);
    vec2 sl = (dt.rg - 0.5) * 1.2 + (fine.rg - 0.5) * 1.1;
    marsBump = vec3(sl.x, sl.y * 0.7, -sl.x) * (1.0 - flat_ * 0.6);`,
  rock: /* glsl */ `
    vec4 dt = marsTri(vMarsW, gN, 0.33);
    vec3 col = mix(vec3(0.10, 0.056, 0.042), vec3(0.24, 0.125, 0.08), dt.b);
    float dust = smoothstep(0.55, 0.95, gN.y + (dt.b - 0.5) * 0.5);
    diffuseColor.rgb = mix(col, vec3(0.42, 0.195, 0.095), dust * 0.85);
    marsBump = vec3(dt.r - 0.5, dt.g - 0.5, 0.5 - dt.r) * 1.3;`,
  road: /* glsl */ `
    vec4 dt = marsPlan(vMarsW.xz, 0.45);
    vec4 fine = texture2D(uDetail, vMarsW.xz * 1.9);
    float macro = marsMacro(vMarsW.xz * 2.3);
    // Fused basalt with dust blown across it in streaks.
    vec3 col = vec3(0.066, 0.053, 0.047) * (0.62 + 0.75 * fine.b);
    col = mix(col, vec3(0.12, 0.10, 0.09), fine.a * 0.35);
    float streak = texture2D(uDetail, vec2(vMarsW.x * 0.012 + vMarsW.z * 0.09, vMarsW.z * 0.011 - vMarsW.x * 0.05)).b;
    float dust = smoothstep(0.46, 0.74, macro * 0.55 + streak * 0.45 + (dt.b - 0.5) * 0.35);
    diffuseColor.rgb = mix(col, vec3(0.36, 0.17, 0.085), dust * 0.62);
    marsRough = mix(0.8, 0.98, dust);
    vec2 sl = (dt.rg - 0.5) * 0.35 + (fine.rg - 0.5) * 0.55;
    marsBump = vec3(sl.x, 0.0, sl.y);`,
  built: /* glsl */ `
    vec4 dt = marsTri(vMarsW, gN, 0.09);
    vec4 fine = marsTri(vMarsW, gN, 0.7);
    // Near-black paint reads as a hole in daylight. Lift it to weathered metal.
    float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    diffuseColor.rgb += vec3(0.055, 0.045, 0.040) * (1.0 - smoothstep(0.0, 0.12, lum));
    diffuseColor.rgb *= 0.72 + 0.5 * dt.b + 0.12 * fine.b;
    float up = smoothstep(0.35, 0.95, gN.y);
    float stain = smoothstep(0.5, 0.78, dt.b) * 0.32;
    float dust = clamp(up * (0.45 + 0.6 * dt.b) + stain, 0.0, 0.88);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.40, 0.19, 0.095), dust);
    marsRough = mix(0.55, 0.96, dust);
    marsBump = vec3(fine.r - 0.5, 0.0, fine.g - 0.5) * 0.3;`,
  ship: "marsRough = -1.0;",
};

const sharedUniforms = (detail: THREE.Texture) => ({
  uDetail: { value: detail },
  uSunDir: { value: SUN_DIR },
  uHaze: { value: HAZE },
  uHazeSun: { value: HAZE_SUN },
  uHazeD: { value: HAZE_DENSITY },
});

const patch = (mat: LitMaterial, kind: Kind, uniforms: Record<string, THREE.IUniform>) => {
  mat.userData.mars = kind;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vMarsW;")
      .replace("#include <project_vertex>", `#include <project_vertex>
        vec4 marsP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          marsP = instanceMatrix * marsP;
        #endif
        vMarsW = (modelMatrix * marsP).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAG_HEAD}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec3 gN = normalize(cross(dFdx(vMarsW), dFdy(vMarsW)));
        { ${SURFACE[kind]} }`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nif (marsRough >= 0.0) roughnessFactor = marsRough;")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(marsBump, 0.0)).xyz);")
      // Haze goes in before tone mapping, on phones and desktop alike.
      .replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.rgb = marsHaze(gl_FragColor.rgb, vMarsW);")
      .replace("#include <fog_fragment>", "");
  };
  mat.customProgramCacheKey = () => `mars-${kind}`;
  mat.needsUpdate = true;
  return mat;
};

/* ---------- sky ---------- */

const makeSky = () => {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: { uSunDir: { value: SUN_DIR }, uHaze: { value: HAZE }, uHazeSun: { value: HAZE_SUN }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 uSunDir;
      uniform vec3 uHaze;
      uniform vec3 uHazeSun;
      uniform float uTime;
      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * n2(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
      void main() {
        vec3 d = normalize(vDir);
        float up = max(d.y, 0.0);
        float s = max(dot(d, uSunDir), 0.0);
        vec3 col = mix(uHaze, vec3(0.34, 0.205, 0.135), smoothstep(0.0, 0.34, up));
        col = mix(col, vec3(0.135, 0.092, 0.075), smoothstep(0.25, 1.0, up));
        col = mix(col, uHazeSun, pow(s, 5.0) * 0.75 * (1.0 - smoothstep(0.0, 0.5, up) * 0.5));
        // Fine Martian dust scatters blue forward, so the glow round the sun is blue-white.
        col += vec3(0.30, 0.40, 0.52) * pow(s, 26.0) * 0.75;
        col += vec3(0.75, 0.88, 1.0) * pow(s, 420.0) * 1.6;
        // Thin, high ice cloud.
        vec2 q = d.xz / (up + 0.16);
        float c = smoothstep(0.52, 0.86, fbm(q * vec2(0.9, 2.6) + uTime * 0.004)) * smoothstep(0.05, 0.3, up);
        col += vec3(0.20, 0.15, 0.125) * c * (0.5 + s);
        // The sun looks about two thirds of its size from Earth.
        col += vec3(1.0, 0.95, 0.88) * smoothstep(0.99990, 0.99996, s) * 22.0;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat);
  mesh.name = "marsSky";
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return { mesh, mat };
};

/* ---------- canyon walls ---------- */

const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const noise = (x: number, y: number) => {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy) * (1 - ux) + hash(ix + 1, iy) * ux;
  const b = hash(ix, iy + 1) * (1 - ux) + hash(ix + 1, iy + 1) * ux;
  return a * (1 - uy) + b * uy;
};
const fbm = (x: number, y: number, oct = 5) => {
  let s = 0;
  let a = 0.5;
  for (let i = 0; i < oct; i++) {
    s += a * noise(x, y);
    x = x * 2.03 + 5.2;
    y = y * 2.03 + 1.3;
    a *= 0.5;
  }
  return s;
};

type Spot = { x: number; y: number; z: number };

const makeCanyon = (cx: number, cz: number, inner: number, city: Spot[], phone: boolean) => {
  const around = phone ? 200 : 420;
  const rings = phone ? 44 : 92;
  const outer = 1500;
  const pos = new Float32Array((around + 1) * (rings + 1) * 3);
  const smooth = THREE.MathUtils.smoothstep;
  let k = 0;
  for (let j = 0; j <= rings; j++) {
    const f = j / rings;
    const r = inner + (outer - inner) * f ** 1.5;
    for (let i = 0; i <= around; i++) {
      const a = ((i % around) / around) * Math.PI * 2;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      // Rim distance wanders, with side canyons and free-standing mesas cut out of it.
      const shape = fbm(x * 0.0042 + 11, z * 0.0042 + 3);
      const fluting = fbm(x * 0.021, z * 0.021, 3) - 0.45;
      const reach = smooth(r, inner * 1.05, inner * 1.9);
      const wall = shape * 0.72 + reach * 0.42 + fluting * 0.1;
      // Two cliff bands with a talus slope between them.
      let h = smooth(wall, 0.36, 0.5) * 24 + smooth(wall, 0.52, 0.58) * 62 + smooth(wall, 0.6, 0.72) * 22 + smooth(wall, 0.73, 0.79) * 85;
      h += (fbm(x * 0.03, z * 0.03, 4) - 0.45) * (5 + h * 0.1);
      h *= smooth(r, inner, inner * 1.22);
      let y = -3 + h;
      // Keep the canyon floor open and level under the outer city blocks.
      let near = Infinity;
      let floor = 0;
      for (const c of city) {
        const d = (c.x - x) ** 2 + (c.z - z) ** 2;
        if (d < near) {
          near = d;
          floor = c.y;
        }
      }
      const open = 1 - smooth(Math.sqrt(near), 65, 190);
      if (r > inner * 1.02) y = y * (1 - open) + (floor - 0.25) * open;
      pos[k++] = x;
      pos[k++] = y;
      pos[k++] = z;
    }
  }
  const idx: number[] = [];
  const row = around + 1;
  for (let j = 0; j < rings; j++) for (let i = 0; i < around; i++) {
    const a = j * row + i;
    idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // Close the lighting seam where the ring meets itself.
  const nrm = geo.getAttribute("normal") as THREE.BufferAttribute;
  for (let j = 0; j <= rings; j++) nrm.setXYZ(j * row + around, nrm.getX(j * row), nrm.getY(j * row), nrm.getZ(j * row));
  return geo;
};

const makeRockGeo = (seed: number) => {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const p = geo.getAttribute("position") as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const big = fbm(v.x * 1.4 + seed, v.y * 1.4 + v.z * 1.9 + seed * 2, 3);
    v.multiplyScalar(0.55 + big * 0.95);
    // Flat broken faces rather than a round potato.
    v.x = Math.max(-0.78, Math.min(0.7, v.x));
    v.y = Math.min(0.55, v.y) * 0.8;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals(); // non-indexed, so faces stay faceted
  return geo;
};

/* ---------- final grade ---------- */

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
  vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: /* glsl */ `
    varying vec2 vUv;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 p = vUv - 0.5;
      c.rgb = mix(c.rgb, c.rgb * c.rgb * (3.0 - 2.0 * c.rgb), 0.18);
      c.rgb *= 1.0 - dot(p, p) * 0.5;
      float g = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453);
      c.rgb += (g - 0.5) * 0.018;
      gl_FragColor = c;
    }`,
};

export function createMarsLook(o: {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  curve: THREE.Curve<THREE.Vector3>;
  sun: THREE.DirectionalLight;
  oldSkies: THREE.Object3D[];
  ship: THREE.Object3D;
  rivals: THREE.Object3D[];
  /** 0 when the ship is parked, about 1 at top speed, and 0 while it is airborne. */
  dustPower: () => number;
  phone: boolean;
  softwareGL: boolean;
  center: { x: number; z: number };
  radius: number;
  cityUrl: string;
}): MarsLook {
  const { scene, camera, renderer, phone } = o;
  let forced = "";
  try {
    forced = new URLSearchParams(location.search).get("gfx") ?? "";
  } catch { /* no URL to read */ }
  const high = forced === "high" || (forced !== "low" && !phone && !o.softwareGL);
  const owned: { dispose: () => void }[] = [];
  const own = <T extends { dispose: () => void }>(x: T) => {
    owned.push(x);
    return x;
  };
  const added: THREE.Object3D[] = [];
  const add = (obj: THREE.Object3D) => {
    added.push(obj);
    scene.add(obj);
  };

  const uniforms = sharedUniforms(own(makeDetail(phone ? 256 : 512)));
  const surface = (kind: Kind) => own(patch(new THREE.MeshLambertMaterial({ color: 0xffffff }), kind, uniforms)) as THREE.MeshLambertMaterial;

  const sky = makeSky();
  own(sky.mat);
  own(sky.mesh.geometry);

  let composer: EffectComposer | null = null;
  let grade: ShaderPass | null = null;
  let time = 0;
  let lastTick = 0;
  let disposed = false;

  const city: Promise<Spot[]> = fetch(o.cityUrl)
    .then((r) => (r.ok ? (r.json() as Promise<{ chunks: { position: [number, number, number] }[] }>) : { chunks: [] }))
    .then((j) => j.chunks.map((c) => ({ x: c.position[0], y: c.position[1], z: c.position[2] })))
    .catch(() => []);

  /* --- lights and air --- */
  const setLights = () => {
    for (const s of o.oldSkies) s.visible = false;
    scene.background = null;
    add(sky.mesh);
    scene.fog = new THREE.FogExp2(HAZE.getHex(), HAZE_DENSITY);
    scene.traverse((obj) => {
      const amb = obj as THREE.AmbientLight;
      if (amb.isAmbientLight) amb.intensity = 0;
      const hemi = obj as THREE.HemisphereLight;
      if (hemi.isHemisphereLight) {
        hemi.color.setRGB(0.95, 0.72, 0.56);
        hemi.groundColor.setRGB(0.5, 0.25, 0.14);
        hemi.intensity = 1.5;
      }
    });
    o.sun.color.copy(SUN_COLOR);
    o.sun.intensity = 5;
    o.sun.position.copy(SUN_DIR).multiplyScalar(200);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    const pm = new THREE.PMREMGenerator(renderer);
    const probe = new THREE.Scene();
    const probeSky = makeSky();
    const floor = new THREE.Mesh(new THREE.CircleGeometry(50, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 0.14, 0.07) }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1;
    probe.add(probeSky.mesh, floor);
    const env = own(pm.fromScene(probe, 0.02));
    scene.environment = env.texture;
    scene.environmentIntensity = 0.55;
    pm.dispose();
    probeSky.mat.dispose();
    probeSky.mesh.geometry.dispose();
    floor.geometry.dispose();
    (floor.material as THREE.Material).dispose();
  };

  /* --- swap the flat game materials for Mars ones --- */
  const swapped = new Map<THREE.Material, THREE.Material>();
  const rebuilt = (src: THREE.Material, kind: "built" | "ship") => {
    const lit = src as LitMaterial;
    const isStd = !!(lit as THREE.MeshStandardMaterial).isMeshStandardMaterial;
    const isPhong = !!(lit as THREE.MeshPhongMaterial).isMeshPhongMaterial;
    const isLam = !!(lit as THREE.MeshLambertMaterial).isMeshLambertMaterial;
    if (!isStd && !isPhong && !isLam) return src;
    if (src.userData.mars || src.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return src;
    const hit = swapped.get(src);
    if (hit) return hit;
    let out: LitMaterial = lit;
    if (high && !isStd) {
      out = own(new THREE.MeshStandardMaterial({
        name: src.name,
        color: lit.color.clone(),
        map: lit.map,
        normalMap: isPhong ? lit.normalMap : null,
        emissive: lit.emissive.clone(),
        emissiveMap: lit.emissiveMap,
        emissiveIntensity: lit.emissiveIntensity,
        transparent: src.transparent,
        opacity: src.opacity,
        alphaTest: src.alphaTest,
        side: src.side,
        depthWrite: src.depthWrite,
        roughness: (src.userData.rough as number | undefined) ?? (kind === "ship" ? 0.42 : 0.7),
        metalness: Math.min(0.75, (src.userData.metal as number | undefined) ?? (kind === "ship" ? 0.3 : 0.15)),
      }));
    }
    patch(out, kind, uniforms);
    swapped.set(src, out);
    swapped.set(out, out);
    return out;
  };
  const swapTree = (root: THREE.Object3D | undefined, kind: "built" | "ship") => {
    root?.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const next = list.map((m) => rebuilt(m, kind));
      mesh.material = Array.isArray(mesh.material) ? next : next[0]!;
      const solid = next.every((m) => !!m.userData.mars && !m.transparent);
      if (high && solid) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
  };

  const dressGround = () => {
    const set = (name: string, kind: Kind) => {
      const mesh = scene.getObjectByName(name) as THREE.Mesh | undefined;
      if (!mesh) return;
      const was = mesh.material as THREE.Material;
      const mat = kind === "road"
        ? own(patch(new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0 }), kind, uniforms))
        : surface(kind);
      mat.polygonOffset = was.polygonOffset;
      mat.polygonOffsetFactor = was.polygonOffsetFactor;
      mat.polygonOffsetUnits = was.polygonOffsetUnits;
      mesh.material = mat;
      mesh.receiveShadow = true;
    };
    set("spikeOffroadGround", "sand");
    set("spikeOffroadBand", "verge");
    set("roadSurface", "road");
    // Raised branch roads are a bare ribbon. Give them the road surface and solid rock down to the ground.
    const branches: THREE.Mesh[] = [];
    scene.traverse((obj) => {
      // Grid boxes read as paint once some of the road shows through.
      if (obj.name.startsWith("gridBox-")) {
        const paint = (obj as THREE.Mesh).material as THREE.Material;
        paint.transparent = true;
        paint.opacity = 0.72;
      }
      if (obj.name === "packBranch") branches.push(obj as THREE.Mesh);
    });
    for (const mesh of branches) {
      const mat = own(patch(new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0, side: THREE.DoubleSide }), "road", uniforms));
      (mesh.material as THREE.Material).dispose();
      mesh.material = mat;
      mesh.receiveShadow = high;
      const top = mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
      const pos: number[] = [];
      const idx: number[] = [];
      for (const edge of [0, 1]) {
        const base = pos.length / 3;
        for (let i = edge; i < top.count; i += 2) {
          const inner = edge === 0 ? i + 1 : i - 1;
          const ox = top.getX(i) - top.getX(inner);
          const oz = top.getZ(i) - top.getZ(inner);
          const l = Math.hypot(ox, oz) || 1;
          pos.push(top.getX(i), top.getY(i) - 0.04, top.getZ(i));
          pos.push(top.getX(i) + (ox / l) * 2.2, top.getY(i) - 9, top.getZ(i) + (oz / l) * 2.2);
        }
        for (let i = base; i + 3 < pos.length / 3; i += 2) idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
      }
      const geo = own(new THREE.BufferGeometry());
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const side = surface("cliff");
      side.side = THREE.DoubleSide;
      const bank = new THREE.Mesh(geo, side);
      bank.name = "marsBranchBank";
      bank.receiveShadow = high;
      add(bank);
    }
  };

  /* --- boulders --- */
  const scatterRocks = () => {
    const field = groundFieldFor(o.curve);
    const rockMat = surface("rock");
    const total = phone ? 420 : 2000;
    const kinds = 4;
    const dummy = new THREE.Object3D();
    const hit = { t: 0, lateral: 0, hw: 0, edgeDist: 0, side: 1 as 1 | -1 };
    let n = 1;
    const rnd = () => hash(n++, 17.3);
    for (let g = 0; g < kinds; g++) {
      const mesh = new THREE.InstancedMesh(own(makeRockGeo(3.1 + g * 7.7)), rockMat, Math.floor(total / kinds));
      mesh.name = "marsRocks";
      let placed = 0;
      for (let tries = 0; tries < mesh.count * 6 && placed < mesh.count; tries++) {
        // Most follow the course, where they are seen.
        const c = o.curve.getPointAt(rnd());
        const a = rnd() * Math.PI * 2;
        const reach = 14 + 110 * rnd() ** 1.6;
        const x = c.x + Math.cos(a) * reach;
        const z = c.z + Math.sin(a) * reach;
        if (Math.hypot(x - o.center.x, z - o.center.z) > o.radius * 0.95) continue;
        field.project(x, z, hit);
        const size = 0.2 + 2.3 * rnd() ** 4;
        if (hit.edgeDist < 9 + size * 2) continue;
        dummy.position.set(x, (phone ? field.heightAtQuick : field.heightAt)(x, z) - size * 0.12, z);
        dummy.rotation.set(rnd() * 0.5, rnd() * 6.28, rnd() * 0.5);
        dummy.scale.set(size * (0.8 + rnd() * 0.6), size * (0.7 + rnd() * 0.5), size);
        dummy.updateMatrix();
        mesh.setMatrixAt(placed++, dummy.matrix);
      }
      mesh.count = placed;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.castShadow = high;
      mesh.receiveShadow = high;
      own({ dispose: () => mesh.dispose() });
      add(mesh);
    }
  };

  /* --- airborne dust --- */
  const airCount = phone ? 160 : 500;
  const airGeo = own(new THREE.BufferGeometry());
  airGeo.setAttribute("position", new THREE.BufferAttribute(Float32Array.from({ length: airCount * 3 }, () => Math.random()), 3));
  const airMat = own(new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uPx: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPx;
      varying float vA;
      void main() {
        vec3 box = vec3(44.0, 13.0, 44.0);
        vec3 p = position * box + vec3(uTime * 3.4, sin(uTime * 0.7 + position.x * 40.0) * 0.5, uTime * 2.1);
        p = mod(p - cameraPosition + box * 0.5, box) - box * 0.5;
        vec4 mv = viewMatrix * vec4(p + cameraPosition, 1.0);
        gl_Position = projectionMatrix * mv;
        float d = -mv.z;
        gl_PointSize = clamp(uPx * 0.028 / max(d, 0.4), 1.0, 5.0);
        vA = smoothstep(1.5, 5.0, d) * (1.0 - smoothstep(12.0, 21.0, d)) * 0.42;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main() {
        float a = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(0.95, 0.66, 0.44, a * vA);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const air = new THREE.Points(airGeo, airMat);
  air.frustumCulled = false;

  /* --- dust thrown up behind the ship --- */
  const PUFFS = phone ? 110 : 300;
  const puffPos = new Float32Array(PUFFS * 3);
  const puffAge = new Float32Array(PUFFS).fill(9);
  const puffVel = new Float32Array(PUFFS * 3);
  const puffGeo = own(new THREE.BufferGeometry());
  puffGeo.setAttribute("position", new THREE.BufferAttribute(puffPos, 3));
  puffGeo.setAttribute("aAge", new THREE.BufferAttribute(puffAge, 1));
  const puffMat = own(new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uDetail: uniforms.uDetail, uPx: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aAge;
      uniform float uPx;
      varying float vA;
      varying vec2 vOff;
      void main() {
        vec4 mv = viewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float d = max(-mv.z, 0.5);
        gl_PointSize = aAge < 1.0 ? min(uPx * (0.5 + aAge * 2.6) / d, 420.0) : 0.0;
        vA = smoothstep(0.0, 0.12, aAge) * pow(max(1.0 - aAge, 0.0), 1.6) * smoothstep(1.2, 4.0, d) * 0.5;
        vOff = fract(position.xz * 0.37);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uDetail;
      varying float vA;
      varying vec2 vOff;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float n = texture2D(uDetail, gl_PointCoord * 0.22 + vOff).b;
        float a = smoothstep(1.0, 0.15, r + (n - 0.5) * 0.9) * vA;
        gl_FragColor = vec4(mix(vec3(0.40, 0.20, 0.11), vec3(0.72, 0.42, 0.25), n), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const puffs = new THREE.Points(puffGeo, puffMat);
  puffs.frustumCulled = false;
  let puffNext = 0;
  const wakes = [o.ship, ...o.rivals].map((obj) => ({ obj, last: obj.position.clone(), debt: 0 }));
  const wakeStep = new THREE.Vector3();
  const stepPuffs = (dt: number) => {
    if (dt <= 0) return;
    for (const w of wakes) {
      wakeStep.copy(w.obj.position).sub(w.last);
      w.last.copy(w.obj.position);
      const moved = wakeStep.length();
      // A jump this long is a respawn, not driving.
      if (moved > 14 || w.obj.position.distanceToSquared(camera.position) > 90 * 90) continue;
      if (w.obj !== o.ship || o.dustPower() > 0.12) w.debt += moved * (phone ? 0.25 : 0.6);
      while (w.debt >= 1) {
        w.debt -= 1;
        const i = puffNext;
        puffNext = (puffNext + 1) % PUFFS;
        const back = Math.random();
        const drag = (0.55 * Math.min(45, moved / dt)) / Math.max(moved, 0.001); // the wake pulls dust along, so it hangs behind the ship before settling
        puffPos[i * 3] = w.obj.position.x - wakeStep.x * back + (Math.random() - 0.5) * 1.1;
        puffPos[i * 3 + 1] = w.obj.position.y - 0.1;
        puffPos[i * 3 + 2] = w.obj.position.z - wakeStep.z * back + (Math.random() - 0.5) * 1.1;
        puffVel[i * 3] = wakeStep.x * drag + (Math.random() - 0.5) * 3;
        puffVel[i * 3 + 1] = 0.5 + Math.random() * 0.9;
        puffVel[i * 3 + 2] = wakeStep.z * drag + (Math.random() - 0.5) * 3;
        puffAge[i] = 0;
      }
    }
    for (let i = 0; i < PUFFS; i++) {
      if (puffAge[i]! >= 1) continue;
      puffAge[i]! += dt / 1.3;
      for (let c = 0; c < 3; c++) {
        puffPos[i * 3 + c]! += puffVel[i * 3 + c]! * dt;
        puffVel[i * 3 + c]! *= 1 - Math.min(1, dt * 1.4);
      }
    }
    puffGeo.getAttribute("position").needsUpdate = true;
    puffGeo.getAttribute("aAge").needsUpdate = true;
  };

  /* --- shadows and post, desktop only --- */
  const SHADOW_SPAN = 75;
  const shadowAt = new THREE.Vector3();
  const setShadows = () => {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    o.sun.castShadow = true;
    const s = o.sun.shadow;
    s.mapSize.set(2048, 2048);
    s.camera.left = s.camera.bottom = -SHADOW_SPAN;
    s.camera.right = s.camera.top = SHADOW_SPAN;
    s.camera.near = 20;
    s.camera.far = 420;
    s.camera.updateProjectionMatrix();
    s.bias = -0.0006;
    s.normalBias = 0.09;
    scene.add(o.sun.target);
  };
  const followShadow = () => {
    // Centre a little ahead of the camera, moved in whole texels so edges do not crawl.
    camera.getWorldDirection(shadowAt).setY(0).normalize().multiplyScalar(SHADOW_SPAN * 0.62).add(camera.position);
    const step = (SHADOW_SPAN * 2) / 2048 * 8;
    shadowAt.set(Math.round(shadowAt.x / step) * step, Math.round(shadowAt.y / step) * step, Math.round(shadowAt.z / step) * step);
    o.sun.target.position.copy(shadowAt);
    o.sun.position.copy(shadowAt).addScaledVector(SUN_DIR, 200);
  };
  const size = new THREE.Vector2();
  const drawn = new THREE.Vector2();
  const setPost = () => {
    renderer.getDrawingBufferSize(size);
    drawn.copy(size);
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.32, 0.65, 1.0));
    composer.addPass(new OutputPass());
    grade = new ShaderPass(GradeShader);
    composer.addPass(grade);
  };
  const dropPost = () => {
    if (!composer) return;
    for (const p of composer.passes) p.dispose();
    composer.dispose();
    composer = null;
    grade = null;
  };

  // Step down on slow machines: post first, then shadows. Never back up, so it cannot flicker.
  let slowFrames = 0;
  let frames = 0;
  let lastDraw = 0;
  const watchSpeed = () => {
    const now = performance.now();
    const ms = now - lastDraw;
    lastDraw = now;
    if (!high || forced || ms > 250) return;
    frames += 1;
    if (ms > 24) slowFrames += 1;
    if (frames < 120) return;
    if (slowFrames > 70) {
      if (composer) dropPost();
      else if (o.sun.castShadow) o.sun.castShadow = false;
    }
    frames = 0;
    slowFrames = 0;
  };

  return {
    apply: async () => {
      const spots = await city;
      if (disposed) return;
      setLights();
      dressGround();
      swapTree(scene.getObjectByName("packDecor"), "built");
      for (const name of ["roadCurbs", "roadCenter"]) swapTree(scene.getObjectByName(name), "ship");
      swapTree(o.ship, "ship");
      for (const r of o.rivals) swapTree(r, "ship");
      const cliffs = new THREE.Mesh(own(makeCanyon(o.center.x, o.center.z, o.radius * 0.97, spots, phone)), surface("cliff"));
      cliffs.name = "marsCanyon";
      cliffs.frustumCulled = false;
      add(cliffs);
      scatterRocks();
      add(air);
      add(puffs);
      for (const w of wakes) w.last.copy(w.obj.position);
      if (high) {
        setShadows();
        setPost();
      }
    },
    render: () => {
      // Own clock: the race can run several fixed steps, or none, per drawn frame.
      const now = performance.now();
      const dt = lastTick ? Math.min(0.1, (now - lastTick) / 1000) : 0;
      lastTick = now;
      time += dt;
      watchSpeed();
      sky.mat.uniforms.uTime!.value = time;
      airMat.uniforms.uTime!.value = time;
      renderer.getDrawingBufferSize(size);
      airMat.uniforms.uPx!.value = puffMat.uniforms.uPx!.value = size.y;
      stepPuffs(dt);
      if (o.sun.castShadow) followShadow();
      if (!composer) {
        renderer.render(scene, camera);
        return;
      }
      if (!drawn.equals(size)) {
        drawn.copy(size);
        composer.setSize(size.x, size.y);
      }
      if (grade) grade.uniforms.uTime!.value = time;
      composer.render(dt);
    },
    dispose: () => {
      disposed = true;
      dropPost();
      o.sun.shadow.map?.dispose();
      scene.environment = null;
      for (const obj of added) scene.remove(obj);
      for (const x of owned) x.dispose();
    },
  };
}

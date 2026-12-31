/**
 * The launch pad behind the menus: nine ships parked on Mars at sundown.
 * Mars has a blue sunset, so the light is cold around the sun and rust everywhere else.
 */
import { startLevel } from "../quality";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { glbShipUrl, riderGlbUrl } from "../spikeShips";
import { addRider, clearRiders, stepRiders } from "../spikeRiders";
import type { Build } from "../garage";
import { assembleRocket, flameOf } from "../build3d";
import { RACERS } from "./roster";

const GAP = 4.6;
const HERO = 4;
const slotAt = (i: number) => new THREE.Vector3((i - HERO) * GAP, 0, -0.75 * Math.abs(i - HERO) ** 1.6);
const SUN = new THREE.Vector3(-0.5, 0.085, -1).normalize();
const HAZE = new THREE.Color(0x7d4230);

const SKY_FRAG = /* glsl */ `
varying vec3 vDir; uniform vec3 uSun; uniform vec3 uHaze;
float h(vec3 p){return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5);}
void main(){
  vec3 d=normalize(vDir); float y=max(d.y,0.); float c=max(dot(d,uSun),0.);
  vec3 top=vec3(.012,.01,.024), mid=vec3(.115,.045,.05);
  vec3 col=mix(uHaze,mid,smoothstep(0.,.22,y)); col=mix(col,top,smoothstep(.1,.5,y));
  float halo=pow(c,22.)*.42+pow(c,90.)*.7;
  col=mix(col,vec3(.42,.60,.80),halo*.8*(1.-smoothstep(.0,.6,y)*.5));
  col+=vec3(.85,.95,1.)*(pow(c,900.)*2.2+smoothstep(.99955,.99972,c)*7.);
  vec3 g=floor(d*210.); float s=step(.9975,h(g))*smoothstep(.12,.4,y);
  col+=s*h(g+3.)*.75;
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const rand = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const noise = (x: number, y: number) => {
  const ix = Math.floor(x), iy = Math.floor(y);
  const f = (t: number) => t * t * (3 - 2 * t);
  const u = f(x - ix), v = f(y - iy);
  return (hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u) * (1 - v) + (hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u) * v;
};
const fbm = (x: number, y: number, n = 5) => {
  let a = 0.5, s = 0;
  for (let i = 0; i < n; i++, a /= 2, x *= 2.03, y *= 2.03) s += a * noise(x + i * 7.3, y - i * 3.1);
  return s;
};

const canvasTex = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, color = true) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};
/** Tiling grain. Used as bump and as a light and dark mottle. */
const grain = (size: number, scale: number, contrast: number) => canvasTex(size, size, (g) => {
  const im = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    const n = (a: number, b: number) => fbm(a * scale, b * scale, 6);
    // Blend across the edge so the tile repeats without a seam.
    const e = (k: number) => Math.min(1, Math.max(0, (k - 0.75) / 0.25));
    const row = (vv: number) => n(u, vv) * (1 - e(u)) + n(u - 1, vv) * e(u);
    const k = row(v) * (1 - e(v)) + row(v - 1) * e(v);
    const c = Math.max(0, Math.min(255, 128 + (k - 0.48) * 255 * contrast));
    im.data.set([c, c, c, 255], (y * size + x) * 4);
  }
  g.putImageData(im, 0, 0);
}, false);

export type FrontScene = {
  /** title: the whole line. racer: one ship. rest: hidden, nothing drawn. */
  view: (v: "title" | "racer" | "garage" | "rest", id: string) => void;
  /** Puts the player's own rocket on this racer's bay, or takes it off again. */
  build: (b: Build | null, id: string) => void;
  /** Garage: shows the side the part is on. */
  face: (slot: string | null) => void;
  turn: (dx: number) => void;
  cheer: (id: string) => void;
  /** Where free space is, in fractions of the screen, so the ship is not under the panels. */
  aim: (x: number, y: number) => void;
  dispose: () => void;
};

export function mountFrontScene(host: HTMLElement, o: { lite: boolean; first: string; onReady: () => void }): FrontScene {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, o.lite ? 1.75 : [0.6, 1, 1, 1.5, 2][startLevel().lvl]!));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const cv = renderer.domElement;
  cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
  cv.addEventListener("webglcontextlost", (e) => e.preventDefault());
  host.appendChild(cv);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(HAZE.getHex(), 0.0052);
  const camera = new THREE.PerspectiveCamera(32, 2, 0.1, 900);
  const trash: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(x: T) => (trash.push(x), x);

  const sky = new THREE.Mesh(
    keep(new THREE.SphereGeometry(800, 48, 24)),
    keep(new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uSun: { value: SUN }, uHaze: { value: HAZE } },
      vertexShader: "varying vec3 vDir; void main(){vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: SKY_FRAG,
    })),
  );
  scene.add(sky);

  // What the paint and chrome reflect: this sky, the red ground, and two big soft floodlights over the pad.
  {
    const box = new THREE.Scene();
    box.add(sky.clone());
    const floor = new THREE.Mesh(new THREE.CircleGeometry(700, 24), new THREE.MeshBasicMaterial({ color: 0x3a1a10 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -4;
    box.add(floor);
    for (const [x, y, z, w, h, k] of [[24, 26, 30, 34, 12, 9], [-34, 16, 18, 10, 26, 3.2], [0, 46, -6, 60, 8, 5]] as const) {
      const lamp = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.93, 0.82).multiplyScalar(k), side: THREE.DoubleSide }));
      lamp.position.set(x, y, z);
      lamp.lookAt(0, 0, 0);
      box.add(lamp);
    }
    const pm = new THREE.PMREMGenerator(renderer);
    const env = keep(pm.fromScene(box, 0.02, 1, 1000));
    scene.environment = env.texture;
    scene.environmentIntensity = 0.85;
    pm.dispose();
  }

  const sun = new THREE.DirectionalLight(0xbcd8ff, 2.1);
  sun.position.copy(SUN).multiplyScalar(60).setY(16);
  scene.add(sun);
  const flood = new THREE.DirectionalLight(0xffdcb4, 2.6);
  flood.position.set(9, 15, 15);
  flood.castShadow = true;
  flood.shadow.mapSize.setScalar(o.lite ? 1024 : 2048);
  Object.assign(flood.shadow.camera, { left: -9, right: 9, top: 7, bottom: -7, near: 1, far: 50 });
  flood.shadow.bias = -0.0006;
  flood.shadow.normalBias = 0.03;
  scene.add(flood, flood.target);
  scene.add(new THREE.HemisphereLight(0x8a6a78, 0x5a2413, 0.55));

  // Ground: flat round the pad, dunes further out, then layered mesas on the skyline.
  const bump = keep(grain(256, 7, 2.1));
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  {
    const A = o.lite ? 160 : 240, D = o.lite ? 100 : 150;
    const pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
    const c = new THREE.Color();
    for (let j = 0; j <= D; j++) {
      const r = 4 + 520 * (j / D) ** 2.1;
      for (let i = 0; i <= A; i++) {
        const a = (i / A) * Math.PI * 2;
        const x = Math.cos(a) * r, z = Math.sin(a) * r - 4;
        const far = Math.min(1, Math.max(0, (r - 26) / 60));
        const dune = (fbm(x * 0.03, z * 0.03) - 0.45) * 5 * far + (fbm(x * 0.15, z * 0.15, 3) - 0.5) * 0.35 * Math.min(1, r / 24);
        const m = fbm(Math.cos(a) * 3.4 + 9, Math.sin(a) * 3.4 + r * 0.004, 4);
        // Flat-topped walls with gullies cut into them, in two ranges.
        const cliff = (v: number, a: number, b: number) => { const q = Math.min(1, Math.max(0, (v - a) / (b - a))); return q * q * (3 - 2 * q); };
        const cut = fbm(x * 0.022, z * 0.022, 4) * 0.22;
        const near = cliff(m + cut + Math.min(0, (r - 235) / 260), 0.56, 0.63) * (15 + 12 * m);
        const farther = cliff(m + cut * 0.8 + Math.min(0, (r - 330) / 300), 0.5, 0.6) * (30 + 26 * m);
        const step = r > 120 ? Math.max(near, farther) : 0;
        const y = -0.35 + dune + step + (step > 1 ? (noise(x * 0.09, z * 0.09) - 0.5) * 3 : 0);
        pos.push(x, y, z);
        uv.push(x / 7, z / 7);
        const k = 0.72 + 0.55 * fbm(x * 0.05 + 40, z * 0.05, 4);
        c.setRGB(0.46 * k, 0.175 * k, 0.082 * k);
        col.push(c.r, c.g, c.b);
        if (i < A && j < D) {
          const p = j * (A + 1) + i;
          idx.push(p, p + 1, p + A + 1, p + 1, p + A + 2, p + A + 1);
        }
      }
    }
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, bumpMap: bump, bumpScale: 3.2, envMapIntensity: 0.35 }));
    // Rock layers, drawn per pixel so they stay crisp on the cliffs.
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <color_fragment>", `#include <color_fragment>
        { float h = vAt.y + sin(vAt.x * .021) * 1.6 + sin(vAt.z * .034 + 2.) * 1.2;
          float l = sin(h * 1.15) * .5 + sin(h * 2.9 + 1.) * .3 + sin(h * 6.7) * .2;
          diffuseColor.rgb *= mix(1., .74 + .42 * l + .1, smoothstep(3., 8., vAt.y)); }`);
    };
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    scene.add(m);
  }
  const R = rand(7);
  {
    const g = keep(new THREE.IcosahedronGeometry(1, 1));
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const k = 0.72 + 0.55 * hash(Math.round(p.getX(i) * 9), Math.round(p.getY(i) * 9 + p.getZ(i) * 31));
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.7, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    const rocks = new THREE.InstancedMesh(g, keep(new THREE.MeshStandardMaterial({ color: 0x6a2c18, roughness: 1, flatShading: true, envMapIntensity: 0.3 })), 150);
    const q = new THREE.Object3D();
    for (let i = 0; i < 150; i++) {
      const x = (R() - 0.5) * 110, z = -8 - R() * 70;
      const s = 0.12 + R() ** 5 * 2.2;
      q.position.set(x, -0.3, z);
      if (Math.abs(x) < 22 && z > -14) q.position.z -= 12;
      q.rotation.set(R() * 6, R() * 6, R() * 6);
      q.scale.setScalar(s);
      q.updateMatrix();
      rocks.setMatrixAt(i, q.matrix);
    }
    scene.add(rocks);
  }

  // City on the horizon: dark shapes with their lights coming on.
  {
    const lights = keep(canvasTex(64, 256, (g) => {
      g.fillStyle = "#000";
      g.fillRect(0, 0, 64, 256);
      for (let y = 4; y < 256; y += 5) for (let x = 2; x < 64; x += 5) if (R() < 0.3) {
        g.fillStyle = R() < 0.75 ? "#ffcf8a" : "#9fdcff";
        g.globalAlpha = 0.35 + R() * 0.65;
        g.fillRect(x, y, 3, 2);
      }
    }));
    const mat = keep(new THREE.MeshStandardMaterial({ color: 0x35262a, metalness: 0.55, roughness: 0.42, emissive: 0xffffff, emissiveMap: lights, emissiveIntensity: 1.5 }));
    const shapes = [
      [[1, 0], [1.05, 0.2], [0.8, 0.6], [0.3, 0.92], [0, 1]],
      [[0.9, 0], [0.45, 0.35], [0.4, 0.8], [1.1, 0.84], [1.1, 0.88], [0.2, 0.9], [0.05, 1]],
      [[1, 0], [1, 0.4], [0.7, 0.41], [0.7, 0.72], [0.4, 0.73], [0.4, 0.94], [0, 1]],
      [[0.5, 0], [0.8, 0.45], [0.55, 0.85], [0.1, 0.96], [0, 1]],
    ].map((s) => keep(new THREE.LatheGeometry(s.map(([x, y]) => new THREE.Vector2(x!, y!)), 14)));
    for (const [cx, cz, n, tall] of [[64, -120, 20, 1], [-104, -150, 12, 0.8]] as const) for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(shapes[Math.floor(R() * 4)], mat);
      const k = Math.min(1, (i + 1) / n);
      m.position.set(cx + (R() - 0.5) * 78, -2, cz + (R() - 0.5) * 44);
      m.scale.set(1.6 + R() * 2.6, (9 + (1 - k) * 34 + R() * 9) * tall, 0);
      m.scale.z = m.scale.x;
      scene.add(m);
    }
  }

  // The pad: scorched concrete slabs, a bay painted for each ship, amber edge lights.
  const W = GAP * 9 + 6;
  const glow = keep(canvasTex(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, "#fff");
    r.addColorStop(0.25, "#fff9");
    r.addColorStop(1, "#fff0");
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  }));
  {
    const PW = 2048, PH = 768, PD = 17;
    const paint = keep(canvasTex(PW, PH, (g) => {
      const px = PW / W, py = PH / PD;
      g.fillStyle = "#57504c";
      g.fillRect(0, 0, PW, PH);
      for (let i = 0; i < 2600; i++) {
        g.fillStyle = R() < 0.55 ? "#2a2423" : R() < 0.5 ? "#7a6a60" : "#8a4a2e";
        g.globalAlpha = 0.02 + R() * 0.06;
        const s = 6 + R() ** 3 * 150;
        g.beginPath();
        g.ellipse(R() * PW, R() * PH, s, s * (0.3 + R() * 0.7), R() * 3, 0, 7);
        g.fill();
      }
      g.globalAlpha = 0.75;
      g.strokeStyle = "#211b1b";
      g.lineWidth = 2.5;
      for (let x = 0; x <= W; x += GAP / 2) { g.beginPath(); g.moveTo(x * px, 0); g.lineTo(x * px, PH); g.stroke(); }
      for (let y = 0; y <= PD; y += 2.43) { g.beginPath(); g.moveTo(0, y * py); g.lineTo(PW, y * py); g.stroke(); }
      RACERS.forEach((r, i) => {
        const p = slotAt(i);
        const x = (p.x + W / 2) * px, y = (p.z + 12) * py;
        g.globalAlpha = 0.55;
        const burn = g.createRadialGradient(x, y - 60, 10, x, y - 60, 120);
        burn.addColorStop(0, "#0d0908");
        burn.addColorStop(1, "#0d090800");
        g.fillStyle = burn;
        g.fillRect(x - 130, y - 190, 260, 260);
        g.globalAlpha = 0.85;
        g.strokeStyle = r.color;
        g.lineWidth = 5;
        g.beginPath();
        g.ellipse(x, y, 1.75 * px, 1.75 * py, 0, 0, 7);
        g.stroke();
        g.globalAlpha = 1;
      });
      // Dust the wind has carried over the edges.
      const e = g.createLinearGradient(0, 0, 0, PH);
      e.addColorStop(0, "#8a4427");
      e.addColorStop(0.16, "#8a442700");
      e.addColorStop(0.86, "#8a442700");
      e.addColorStop(1, "#8a4427cc");
      g.fillStyle = e;
      g.fillRect(0, 0, PW, PH);
    }));
    const top = keep(new THREE.MeshStandardMaterial({ map: paint, roughness: 0.82, metalness: 0.05, bumpMap: bump, bumpScale: 0.9, envMapIntensity: 0.7 }));
    const side = keep(new THREE.MeshStandardMaterial({ color: 0x2c2322, roughness: 0.7, metalness: 0.4 }));
    const slab = new THREE.Mesh(keep(new THREE.BoxGeometry(W, 0.6, PD)), [side, side, top, side, side, side]);
    slab.position.set(0, -0.3, PD / 2 - 12);
    slab.receiveShadow = true;
    scene.add(slab);
    const lampAt: number[] = [];
    for (let x = -W / 2 + 0.4; x < W / 2; x += 1.55) lampAt.push(x, 0.08, -11.8, x, 0.08, PD - 12.2);
    const lg = keep(new THREE.BufferGeometry());
    lg.setAttribute("position", new THREE.Float32BufferAttribute(lampAt, 3));
    scene.add(new THREE.Points(lg, keep(new THREE.PointsMaterial({ size: 0.62, map: glow, color: new THREE.Color(3.2, 1.45, 0.35), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))));
    // Floodlight masts behind the line.
    const steel = keep(new THREE.MeshStandardMaterial({ color: 0x4a4140, metalness: 0.8, roughness: 0.45 }));
    const lamp = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.4, 3.4), fog: false }));
    const pole = keep(new THREE.CylinderGeometry(0.09, 0.2, 11, 10));
    const bar = keep(new THREE.BoxGeometry(2.6, 0.75, 0.22));
    const cell = keep(new THREE.CircleGeometry(0.24, 14));
    for (const x of [-34, -13, 15, 36]) {
      const g = new THREE.Group();
      const p = new THREE.Mesh(pole, steel);
      p.position.y = 5.5;
      const b = new THREE.Mesh(bar, steel);
      b.position.y = 11;
      g.add(p, b);
      for (let i = 0; i < 4; i++) {
        const c = new THREE.Mesh(cell, lamp);
        c.position.set(-0.93 + i * 0.62, 11, 0.13);
        g.add(c);
      }
      const s = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: glow, color: new THREE.Color(1.5, 1.2, 0.85), transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
      s.position.set(0, 11, 0.4);
      s.scale.set(8, 4.4, 1);
      g.add(s);
      g.position.set(x, -0.4, -30);
      g.scale.setScalar(1.25);
      scene.add(g);
    }
  }

  // Dust in the air.
  const dustN = o.lite ? 260 : 600;
  const dustP = new Float32Array(dustN * 3);
  for (let i = 0; i < dustN; i++) dustP.set([(R() - 0.5) * 50, R() * 7, -14 + R() * 26], i * 3);
  const dustG = keep(new THREE.BufferGeometry());
  dustG.setAttribute("position", new THREE.BufferAttribute(dustP, 3));
  scene.add(new THREE.Points(dustG, keep(new THREE.PointsMaterial({ size: 0.045, map: glow, color: 0xffc79a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }))));

  type Berth = { id: string; group: THREE.Group; ship: THREE.Object3D | null; under: THREE.PointLight | null; flame: THREE.Sprite[]; asked: boolean };
  const berths: Berth[] = RACERS.map((r, i) => {
    const group = new THREE.Group();
    group.position.copy(slotAt(i));
    group.rotation.y = -0.42 + (HERO - i) * 0.02;
    scene.add(group);
    return { id: r.id, group, ship: null, under: null, flame: [], asked: false };
  });
  const flameMat = keep(new THREE.SpriteMaterial({ map: glow, color: new THREE.Color(2.4, 1.1, 0.35), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));

  clearRiders();
  const loader = new GLTFLoader();
  let gone = false;
  let ready = false;
  const load = async (b: Berth) => {
    if (b.asked) return;
    b.asked = true;
    try {
      const [s, r] = await Promise.all([
        loader.loadAsync(glbShipUrl(b.id === "dogelon" ? "dogelon-rocket" : b.id, o.lite)),
        loader.loadAsync(riderGlbUrl(b.id, o.lite)),
      ]);
      const ship = s.scene;
      ship.getObjectByName("riderSeat")?.add(r.scene);
      ship.traverse((x) => {
        const m = x as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = m.receiveShadow = true;
        for (const mt of Array.isArray(m.material) ? m.material : [m.material]) if (mt.transparent && mt.opacity < 0.6) m.castShadow = false;
      });
      if (gone) return drop(ship);
      ship.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(ship);
      const size = box.getSize(new THREE.Vector3());
      const holder = new THREE.Group();
      const k = 3.9 / Math.max(size.z, size.x, size.y * 1.5);
      ship.position.sub(box.getCenter(new THREE.Vector3())).setY(-box.min.y);
      holder.add(ship);
      holder.scale.setScalar(k);
      holder.rotation.y = Math.PI;
      b.group.add(holder);
      b.ship = holder;
      addRider(r.scene, b.id);
      for (const n of ["thrusterL", "thrusterR"]) {
        const at = ship.getObjectByName(n);
        const f = new THREE.Sprite(flameMat);
        if (at) f.position.setFromMatrixPosition(at.matrixWorld).sub(box.getCenter(new THREE.Vector3())).setY(at.getWorldPosition(new THREE.Vector3()).y - box.min.y);
        else f.position.set(0, size.y * 0.35, size.z / 2);
        if (at) holder.worldToLocal(f.position.copy(at.getWorldPosition(new THREE.Vector3())));
        b.flame.push(f);
        holder.add(f);
      }
      if (b.id === o.first || !ready) {
        ready = true;
        o.onReady();
      }
    } catch {
      b.asked = false;
    }
  };
  const drop = (root: THREE.Object3D, spare: THREE.Object3D | null = null) => root.traverse((x) => {
    const m = x as THREE.Mesh;
    if (spare) for (let p: THREE.Object3D | null = x; p; p = p.parent) if (p === spare) return;
    m.geometry?.dispose();
    for (const mt of m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []) {
      for (const v of Object.values(mt)) (v as THREE.Texture | null)?.isTexture && (v as THREE.Texture).dispose();
      mt.dispose();
    }
  });
  // The chosen ship first, then outward from it one at a time.
  void (async () => {
    const at = Math.max(0, berths.findIndex((b) => b.id === o.first));
    await load(berths[HERO]!);
    await load(berths[at]!);
    for (let d = 1; d < 9 && !gone; d++) {
      for (const i of [at - d, at + d]) if (berths[i]) await load(berths[i]!);
    }
  })();

  /* ---- the player's own rocket ---- */
  const mine = { want: "", key: "", id: "", holder: null as THREE.Group | null, rider: null as THREE.Object3D | null, riderId: "", flame: [] as THREE.Sprite[], mat: keep(flameMat.clone()), pop: 0 };
  let busy = false;
  const fit = async () => {
    if (busy) return;
    busy = true;
    try {
      while (!gone && mine.want !== mine.key) {
        const key = mine.want;
        if (!key) { mine.holder?.removeFromParent(); mine.key = ""; continue; }
        const [id, code] = key.split("/") as [string, string], b = JSON.parse(code) as Build;
        const ship = await assembleRocket(b);
        if (mine.riderId !== id) {
          const r = await loader.loadAsync(riderGlbUrl(id, o.lite));
          if (gone) return;
          mine.rider = r.scene;
          mine.riderId = id;
          addRider(r.scene, id);
        }
        if (gone) return;
        // Several taps in a row: only the last one is worth showing.
        if (mine.want !== key) { ship.traverse((x) => (x as THREE.Mesh).geometry?.dispose()); continue; }
        ship.getObjectByName("riderSeat")!.add(mine.rider!);
        ship.traverse((x) => { const m = x as THREE.Mesh; if (m.isMesh) { m.castShadow = m.name !== "glass"; m.receiveShadow = true; } });
        const old = mine.holder, holder = new THREE.Group();
        ship.position.set(0, 0.45, -0.06);
        holder.add(ship);
        holder.scale.setScalar(1.62);
        holder.rotation.y = Math.PI;
        mine.mat.color.set(flameOf(b).hex).multiplyScalar(2.2);
        mine.flame = ["thrusterL", "thrusterR", "thrusterL2", "thrusterR2"].flatMap((n) => { const at = ship.getObjectByName(n); if (!at) return []; const f = new THREE.Sprite(mine.mat); at.add(f); return [f]; });
        berths[Math.max(0, berths.findIndex((x) => x.id === id))]!.group.add(holder);
        mine.holder = holder;
        mine.pop = old ? 1 : 0;
        mine.key = key;
        mine.id = id;
        if (old) { old.removeFromParent(); drop(old, mine.rider); }
      }
    } catch { mine.want = mine.key; } finally { busy = false; }
  };
  /** Garage turntable: where the part is, plus wherever the player has dragged it. */
  let yaw = -0.62, drag = 0;
  let mode: "title" | "racer" | "garage" | "rest" = "title";
  let focus = HERO;
  let cheerId = "";
  let cheerT = 0;
  const aimWant = new THREE.Vector2();
  const aimNow = new THREE.Vector2();
  const eye = new THREE.Vector3(), look = new THREE.Vector3(), eyeW = new THREE.Vector3(), lookW = new THREE.Vector3();
  let w = 0, h = 0, t = 0, fresh = true;
  const pose = () => {
    const p = slotAt(focus);
    const tall = h > w;
    if (mode === "title") {
      const back = tall ? 1.6 : 1;
      eyeW.set(1.5 * back + Math.sin(t * 0.1) * 0.35, 1.02 + Math.sin(t * 0.13) * 0.08, 8.2 * back);
      lookW.set(0, 1.45, 0);
    } else {
      const a = mode === "garage" ? 0 : 0.16 + Math.sin(t * 0.22) * 0.14;
      const d = mode === "garage" ? (tall ? 12 : 7.7) : tall ? 14 : 8.6;
      eyeW.set(p.x + Math.sin(a) * d, 1.7, p.z + Math.cos(a) * d);
      lookW.set(p.x, 1.42, p.z);
    }
  };
  const resize = () => {
    const nw = Math.max(1, host.clientWidth), nh = Math.max(1, host.clientHeight);
    if (nw === w && nh === h) return;
    w = nw;
    h = nh;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  let raf = 0, last = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (mode === "rest" || document.hidden) {
      last = 0;
      return;
    }
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
    last = now;
    if (!calm) t += dt;
    pose();
    const k = fresh || calm ? 1 : 1 - Math.exp(-dt * 3.4);
    fresh = false;
    eye.lerp(eyeW, k);
    look.lerp(lookW, k);
    aimNow.lerp(aimWant, k);
    camera.position.copy(eye);
    camera.lookAt(look);
    camera.setViewOffset(w, h, -aimNow.x * w, -aimNow.y * h, w, h);
    const lit = mode === "title" ? HERO : focus;
    flood.target.position.lerp(slotAt(lit), k);
    flood.position.copy(flood.target.position).add(new THREE.Vector3(9, 15, 15));
    berths.forEach((b, i) => {
      if (!b.ship) return;
      const swap = mine.holder && mine.key && mine.id === b.id ? mine.holder : null;
      b.ship.visible = !swap;
      const on = i === lit ? 1 : 0;
      b.group.visible = mode !== "garage" || on > 0;
      // The others roll back a row so the chosen ship has the pad to itself.
      b.group.position.z += (slotAt(i).z - ((mode === "racer" || mode === "garage") && !on ? 6.5 : 0) - b.group.position.z) * k;
      b.ship.position.y = 0.42 + on * 0.16 + (calm ? 0 : Math.sin(t * 1.5 + i * 1.3) * 0.05);
      b.ship.rotation.z = calm ? 0 : Math.sin(t * 1.1 + i) * 0.012;
      if (swap) {
        mine.pop = Math.max(0, mine.pop - dt * 3.2);
        swap.position.y = b.ship.position.y - 0.1;
        swap.rotation.z = b.ship.rotation.z;
        swap.scale.setScalar(1.62 * (1 + Math.sin(mine.pop * Math.PI) * 0.09));
        for (const f of mine.flame) f.scale.setScalar(0.24 + on * 0.16 + Math.random() * 0.06);
      }
      if (mode === "garage" && on) {
        const to = yaw + drag + (calm ? 0 : Math.sin(t * 0.5) * 0.16), gap = to - b.group.rotation.y;
        b.group.rotation.y += (gap - Math.round(gap / (Math.PI * 2)) * Math.PI * 2) * k;
      } else if (mode === "racer" && on && !calm) b.group.rotation.y += dt * 0.32;
      else b.group.rotation.y += (-0.42 - (Math.round((b.group.rotation.y + 0.42) / (Math.PI * 2)) * -Math.PI * 2) - b.group.rotation.y) * k;
      for (const f of b.flame) f.scale.setScalar(0.5 + on * 0.35 + Math.random() * 0.12);
    });
    if (!calm) {
      for (let i = 0; i < dustN; i++) {
        dustP[i * 3] = dustP[i * 3]! + dt * (0.5 + (i % 7) * 0.12);
        if (dustP[i * 3]! > 25) dustP[i * 3] = -25;
      }
      dustG.getAttribute("position").needsUpdate = true;
    }
    cheerT = Math.max(0, cheerT - dt);
    scene.updateMatrixWorld();
    stepRiders(dt, { racing: false, cheering: (id) => cheerT > 0 && id === cheerId });
    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(frame);

  return {
    view: (v, id) => {
      mode = v;
      focus = Math.max(0, RACERS.findIndex((r) => r.id === id));
      cv.style.visibility = v === "rest" ? "hidden" : "visible";
      void load(berths[focus]!);
    },
    build: (b, id) => { mine.want = b ? `${id}/${JSON.stringify(b)}` : ""; void fit(); },
    face: (slot) => { const to = ({ hull: -0.95, engine: -2.55, wings: -2.2, nose: -0.42, topper: -1.9, power: -0.62, paint: -1.2 } as Record<string, number>)[slot ?? "hull"] ?? -0.62; if (to !== yaw) { yaw = to; drag = 0; } },
    turn: (dx) => { drag += dx; },
    cheer: (id) => {
      cheerId = id;
      cheerT = 1.3;
    },
    aim: (x, y) => aimWant.set(x, y),
    dispose: () => {
      gone = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      clearRiders();
      for (const b of berths) if (b.ship) drop(b.ship);
      if (mine.holder) drop(mine.holder);
      for (const x of trash) x.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      cv.remove();
    },
  };
}

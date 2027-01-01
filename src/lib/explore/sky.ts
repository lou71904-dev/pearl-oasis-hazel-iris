/** What is above you: real stars where they really are, the Milky Way, the Sun, and the planet or moon hanging in the sky. */
import * as THREE from "three";
import { device } from "./lite";
import { AIR, airUniforms } from "./globe";
import type { Look } from "./looks";
import { type World, WORLDS, apply, skyFrame, worldOf } from "./worlds";
const RAD = Math.PI / 180;
export type StarData = { n: number; f: Float32Array; names: Record<string, [string, string, string]> };
let starsP: Promise<StarData> | null = null;
export const loadStars = (base: string) => (starsP ??= Promise.all([fetch(base + "stars.bin").then((r) => r.arrayBuffer()), fetch(base + "stars.json").then((r) => r.json())]).then(([b, names]) => ({ n: b.byteLength / 24, f: new Float32Array(b), names })));
/** Colour of a star from how blue or red it measures. */
export const starColour = (ci: number): [number, number, number] => {
  const t = 4600 * (1 / (0.92 * ci + 1.7) + 1 / (0.92 * ci + 0.62)) / 100, r = t <= 66 ? 1 : Math.min(1, 1.2929 * (t - 60) ** -0.1332), g = t <= 66 ? Math.max(0, Math.min(1, 0.39 * Math.log(t) - 0.6318)) : Math.min(1, 1.1299 * (t - 60) ** -0.0755), b = t >= 66 ? 1 : t <= 19 ? 0 : Math.max(0, Math.min(1, 0.5432 * Math.log(t - 10) - 1.1963));
  return [r, g, b];
};
export const eqDir = (ra: number, de: number): [number, number, number] => { const c = Math.cos(de * RAD); return [c * Math.cos(ra * RAD), c * Math.sin(ra * RAD), Math.sin(de * RAD)]; };

export class Sky {
  readonly back = new THREE.Scene();
  /** The air, laid over whatever is behind it. */
  readonly veil: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private turn = new THREE.Group();
  private sun: THREE.Sprite; private glow: THREE.Sprite; private rays: THREE.Sprite;
  private hang: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> | null = null;
  private star: THREE.ShaderMaterial | null = null;
  private moons: { o: World; b: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>; far: number }[] = [];
  private milky: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  constructor(private w: World, base: string, air: ReturnType<typeof airUniforms>, private auFromSun: number, look: Look, clouds: THREE.Texture) {
    this.back.add(this.turn);
    const mk = (g: THREE.BufferGeometry, m: THREE.Material) => new THREE.Mesh(g, m);
    this.milky = mk(new THREE.SphereGeometry(5, 48, 32), new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, color: 0x000000 })) as typeof this.milky;
    // The picture is drawn round the galaxy's own equator.
    const gp = eqDir(192.8595, 27.1284), gc = eqDir(266.405, -28.9362), y = new THREE.Vector3(...gp), x = new THREE.Vector3(...gc).normalize(), z = new THREE.Vector3().crossVectors(x, y);
    this.milky.matrixAutoUpdate = false; this.milky.matrix.makeBasis(x, y, z); this.turn.add(this.milky);
    new THREE.TextureLoader().load(base + "sky.webp", (t) => { t.colorSpace = THREE.SRGBColorSpace; this.milky.material.map = t; this.milky.material.color.setScalar(2.2); this.milky.material.needsUpdate = true; });
    void loadStars(base).then((d) => {
      const p = new Float32Array(d.n * 3), c = new Float32Array(d.n * 4);
      for (let i = 0; i < d.n; i++) { const o = i * 6, v = eqDir(d.f[o]!, d.f[o + 1]!), k = starColour(d.f[o + 4]!); p.set([v[0] * 4, v[1] * 4, v[2] * 4], i * 3); c.set([...k, d.f[o + 3]!], i * 4); }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("c", new THREE.BufferAttribute(c, 4));
      this.star = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx: { value: devicePixelRatio }, uDim: { value: 1 } }, vertexShader: "attribute vec4 c; uniform float uPx; varying vec4 v; void main(){ float b = pow(10., -.4 * (c.w - 2.)); v = vec4(c.rgb, clamp(b * 1.1, .10, 1.)); gl_PointSize = uPx * clamp(1.5 + 1.9 * pow(b, .42), 1.6, 9.); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: "varying vec4 v; uniform float uDim; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(mix(v.rgb, vec3(1.), .35) * v.a * (exp(-d * d * 5.) * 1.25 * uDim), 1.); }" });
      const pts = new THREE.Points(g, this.star); pts.frustumCulled = false; pts.renderOrder = 1; this.turn.add(pts);
    });
    const disc = (stops: [number, string][]) => { const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d")!, r = g.createRadialGradient(64, 64, 0, 64, 64, 64); stops.forEach(([a, b]) => r.addColorStop(a, b)); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); };
    const burst = () => { const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d")!; g.translate(128, 128); g.globalCompositeOperation = "lighter"; for (let i = 0; i < 12; i++) { const long = i % 3 === 0 ? 126 : 62 + (i % 5) * 9, r = g.createLinearGradient(0, 0, long, 0); r.addColorStop(0, "rgba(255,246,228,.7)"); r.addColorStop(0.25, "rgba(255,236,205,.16)"); r.addColorStop(1, "rgba(255,220,180,0)"); g.fillStyle = r; g.rotate(Math.PI / 6); g.beginPath(); g.moveTo(0, -2.4); g.lineTo(long, 0); g.lineTo(0, 2.4); g.fill(); } return new THREE.CanvasTexture(c); };
    const spr = (t: THREE.Texture, o: number) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, opacity: o })); s.renderOrder = 3; this.back.add(s); return s; };
    this.glow = spr(disc([[0, "rgba(255,240,214,.95)"], [0.08, "rgba(255,226,180,.42)"], [0.3, "rgba(255,206,150,.10)"], [1, "rgba(255,190,130,0)"]]), 1);
    this.rays = spr(burst(), 0.0);
    this.sun = spr(disc([[0, "#fff"], [0.62, "#fffdf4"], [0.74, "rgba(255,240,205,.5)"], [1, "rgba(255,220,160,0)"]]), 1);
    if (w.hang) {
      const o = worldOf(w.hang[0])!, r = Math.max(o.R / w.hang[1], 0.004) * 3, m = new THREE.ShaderMaterial({ uniforms: { m: { value: null }, s: { value: new THREE.Vector3(0, 0, 1) }, on: { value: 0 } }, vertexShader: "varying vec2 u; varying vec3 n; void main(){ u = uv; n = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: "uniform sampler2D m; uniform vec3 s; uniform float on; varying vec2 u; varying vec3 n; void main(){ vec3 c = pow(texture2D(m, u).rgb, vec3(2.2)) * (smoothstep(-.05, .8, dot(normalize(n), s)) * 1.05 + .0015); gl_FragColor = vec4(pow(c * on, vec3(1. / 2.2)), 1.); }" });
      this.hang = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), m);
      // Locked moons always show the same face, so the planet stays put in the sky.
      this.hang.position.set(0, 0, 3).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0);
      this.hang.rotation.y = Math.PI; this.hang.renderOrder = 2; this.back.add(this.hang);
      new THREE.TextureLoader().load(`${base}${o.id}-s.webp`, (t) => { m.uniforms.m!.value = t; m.uniforms.on!.value = 1; });
      if (o.ring) new THREE.TextureLoader().load(base + o.ring.file, (t) => { const g = ringGeo(o.ring!.r0 / o.R * r, o.ring!.r1 / o.R * r), k = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, opacity: 0.9 })); k.rotation.x = Math.PI / 2 + 0.006; k.renderOrder = 3; this.hang!.add(k); });
    }
    // The other moons, circling where they really circle. Drawn no smaller than you could make out.
    const home = w.hang && w.id !== "earth" && w.id !== "moon" ? w.hang[0] : w.id;
    for (const o of WORLDS) if (o.hang?.[0] === home && o.id !== w.id && w.id !== "earth") {
      const m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { m: { value: null }, s: { value: new THREE.Vector3(0, 0, 1) }, on: { value: 0 }, dim: { value: 1 } }, vertexShader: "varying vec2 u; varying vec3 n; void main(){ u = uv; n = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: "uniform sampler2D m; uniform vec3 s; uniform float on, dim; varying vec2 u; varying vec3 n; void main(){ float l = smoothstep(-.05, .7, dot(normalize(n), s)); vec3 c = pow(texture2D(m, u).rgb, vec3(2.2)) * l * 1.05; gl_FragColor = vec4(pow(c, vec3(1. / 2.2)), on * dim * max(l, .25)); }" });
      const b = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), m); b.renderOrder = 2; b.visible = false; this.back.add(b); this.moons.push({ o, b, far: w.hang && home !== w.id ? w.hang[1] : 0 });
      new THREE.TextureLoader().load(`${base}${o.id}-s.webp`, (t) => { m.uniforms.m!.value = t; m.uniforms.on!.value = 1; b.visible = true; });
    }
    const glow = look.glow ?? [0, 0, 0], au = look.aurora ?? [0, 0, 0], cl = look.clouds;
    this.veil = new THREE.Mesh(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), new THREE.ShaderMaterial({
      uniforms: { ...air, uInv: { value: new THREE.Matrix4() }, uPic: { value: clouds }, uGlow: { value: new THREE.Vector3(...glow) }, uAur: { value: new THREE.Vector3(...au) }, uCl: { value: new THREE.Vector4(cl?.cover ?? 0, cl?.alt ?? 1, cl?.size ?? 1, cl?.wisp ?? 0) }, uClC: { value: new THREE.Vector3(...(cl?.col ?? [1, 1, 1])) }, uT: { value: 0 }, uE: { value: new THREE.Vector3() }, uN: { value: new THREE.Vector3() }, uDrift: { value: new THREE.Vector2() }, uStorm: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: "varying vec2 v; void main(){ v = position.xy; gl_Position = vec4(position.xy, 0.9999999, 1.0); }",
      fragmentShader: `precision highp float; varying vec2 v; uniform mat4 uInv; ${AIR}
        uniform sampler2D uPic; uniform vec3 uGlow, uAur, uClC, uE, uN; uniform vec4 uCl; uniform float uT, uStorm; uniform vec2 uDrift;
        // How thick the cloud is over one spot: two sizes of lump, pushed about by a third.
        float cloud(vec2 p, vec2 a, vec2 b){ vec2 w = (textureGrad(uPic, p * .21 + uT * .0004, a * .21, b * .21).bg - .5) * .5; vec4 x = textureGrad(uPic, p + w + uT * .0012, a, b), y = textureGrad(uPic, p * 3.7 - w * 2. + uT * .003, a * 3.7, b * 3.7); return mix(x.r * .72 + y.r * .28, x.g * .6 + y.g * .4, uCl.w); }
        void main(){
          vec4 h = uInv * vec4(v, 0.5, 1.0); vec3 rd = normalize(h.xyz / h.w); float el = dot(rd, uCamUp), day = smoothstep(-.16, .10, dot(uCamUp, uSun)), g = max(dot(rd, uSun), 0.); vec4 a = air(rd, 1e9, ${device.lite ? 6 : 10});
          vec3 c = a.rgb; float al = a.a;
          float under = uCl.x * (1. - smoothstep(uCl.y * .7, uCl.y, uAltk));
          if (under > 0. && el > .004) {
            float t = (uCl.y - uAltk) / (el + .035); vec2 p = (vec2(dot(rd, uE), dot(rd, uN)) * t + uDrift) / (26. * uCl.z); p.x *= mix(1., .45, uCl.w);
            vec2 d1 = dFdx(p), d2 = dFdy(p); float n = cloud(p, d1, d2), lo = 1. - uCl.x, d = smoothstep(lo * .55 + .22, lo * .55 + .50, n) * smoothstep(.004, .10, el);
            // Lit from the side the Sun is on: thin edges glow, thick middles go dark.
            vec2 to = vec2(dot(uSun, uE), dot(uSun, uN)) * .035; float n2 = cloud(p + to, d1, d2), lift = clamp((n - n2) * 5. + .55, 0., 1.);
            vec3 sunC = uHk > 0. ? exp(-uBeta * uHk * .8 / max(dot(uCamUp, uSun) + .14, .06)) : vec3(1.);
            vec3 k = uClC * (sunC * (.42 + .75 * lift + 1.6 * pow(g, 24.) * (1. - d * .6)) + uAirCol * uBeta * uHk * .5) * (1.05 - .45 * d) * (day * .98 + .012);
            float haze = exp(-t * .012 * mix(1., .4, uCl.w)), m = d * haze * under / max(uCl.x, .01) * mix(.95, .62, uCl.w); c = mix(c, k, m); al = mix(al, 1., m);
          }
          // Worlds without air still shine a little at the edge: dust thrown up off the ground, and gas leaking away.
          float hz = el + acos(clamp(uRk / (uRk + max(uAltk, 0.)), 0., 1.)); float rim = exp(-max(hz + .02, 0.) * 9.) * smoothstep(-.12, .0, hz) * exp(-uAltk * (.004 + 3. / uRk)); c += uGlow * rim * (.35 + 1.7 * pow(g, 5.) + .5 * day); al = max(al, dot(uGlow, vec3(.4)) * rim * .5);
          if (uAur.x + uAur.y > 0. && el > 0.) { float x = atan(dot(rd, uE), dot(rd, uN)); vec2 q = vec2(x * 1.6 + uT * .004, .3); float n = texture2D(uPic, q).r + (texture2D(uPic, q * 3.1 + uT * .006).g - .5) * .7, base = .10 + n * .22, ray = texture2D(uPic, vec2(x * 7. + uT * .01, .7)).g; float k = .55 * smoothstep(base - .05, base + .12, el) * exp(-(el - base) * 6.5) * smoothstep(.42, .72, n) * (.45 + .8 * ray); c += mix(uAur, uAur.brg, clamp((el - base) * 2.6, 0., 1.)) * k * .55 * (1.25 - day * .5) * exp(-uAltk * .003); }
          c *= .92; c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); c = pow(clamp(c, 0., 1.), vec3(1. / 2.2)); gl_FragColor = vec4(c, clamp(al * 1.2 + max(c.r, max(c.g, c.b)) * (uHk > 0. ? .9 : .5), 0., 1.));
        }`,
    }));
    this.veil.frustumCulled = false; this.veil.renderOrder = 50; this.veil.visible = !!w.air || !!look.glow || !!look.aurora;
  }
  /** `up`, `e`, `n`: which way is up, east and north where you are. `moved`: how far you have gone, km east and north, so clouds slide past. */
  update(camera: THREE.Camera, sun: THREE.Vector3, jd: number, dim: number, dayLight: number, dt: number, e: readonly number[], n: readonly number[], moved: readonly [number, number]) {
    const q = this.veil.material.uniforms; q.uT!.value += dt; q.uE!.value.set(...e); q.uN!.value.set(...n); q.uDrift!.value.set(...moved);
    for (const m of this.moons) {
      const a = m.o.hang![1], t = (jd / (m.o.day / 24)) * Math.PI * 2 + m.o.name.length * 1.9, x = Math.sin(t) * a, z = m.far + Math.cos(t) * a * (m.far ? -1 : 1), l = Math.hypot(x, z); m.b.position.set(x, 0.03 * a * Math.sin(t * 0.5 + a), z).normalize().multiplyScalar(3.2); m.b.scale.setScalar(Math.max(m.o.R / l, 0.0075) * 3.2); m.b.material.uniforms.s!.value.copy(sun); m.b.material.uniforms.dim!.value = 1 - dayLight * 0.55;
    }
    const f = skyFrame(this.w, jd);
    this.turn.matrixAutoUpdate = false;
    this.turn.matrix.set(...f[0], 0, ...f[1], 0, ...f[2], 0, 0, 0, 0, 1);
    this.turn.matrixWorldNeedsUpdate = true;
    this.milky.material.color.setScalar(3.6 * Math.max(0, 1 - dayLight * 1.15) * dim);
    if (this.star) this.star.uniforms.uDim!.value = Math.max(0, 1 - dayLight * 1.6) * dim;
    const a = Math.max(0.5 / Math.max(this.auFromSun, 0.3), 0.045) * 0.06;
    this.sun.position.copy(sun).multiplyScalar(3.5); this.glow.position.copy(this.sun.position);
    this.sun.scale.setScalar(a * 7); this.glow.scale.setScalar(Math.min(3.6, 1.1 + 1.5 / this.auFromSun));
    const on = this.w.kind !== "star"; this.sun.visible = this.glow.visible = this.rays.visible = on; this.rays.position.copy(this.sun.position); this.rays.scale.setScalar(Math.min(1.5, 0.55 + 0.6 / this.auFromSun)); this.rays.material.opacity = 0.75 * (1 - Math.min(1, dayLight * 1.2));
    if (this.hang) this.hang.material.uniforms.s!.value.copy(sun);
    this.veil.material.uniforms.uInv!.value.multiplyMatrices(new THREE.Matrix4().extractRotation(camera.matrixWorld), camera.projectionMatrixInverse);
  }
  static toBody(w: World, jd: number, ra: number, de: number) { return apply(skyFrame(w, jd), eqDir(ra, de)); }
}
export function ringGeo(r0: number, r1: number) {
  const g = new THREE.RingGeometry(r0, r1, 180, 1), p = g.attributes.position!, u = g.attributes.uv!;
  for (let i = 0; i < p.count; i++) u.setXY(i, (Math.hypot(p.getX(i), p.getY(i)) - r0) / (r1 - r0), 0.5);
  return g;
}

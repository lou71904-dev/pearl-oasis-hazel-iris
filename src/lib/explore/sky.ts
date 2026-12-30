/** What is above you: real stars where they really are, the Milky Way, the Sun, and the planet or moon hanging in the sky. */
import * as THREE from "three";
import { AIR, airUniforms } from "./globe";
import { type World, apply, skyFrame, worldOf } from "./worlds";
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
  private sun: THREE.Sprite; private glow: THREE.Sprite;
  private hang: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> | null = null;
  private star: THREE.ShaderMaterial | null = null;
  private milky: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  constructor(private w: World, base: string, air: ReturnType<typeof airUniforms>, private auFromSun: number) {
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
    const spr = (t: THREE.Texture, o: number) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, opacity: o })); s.renderOrder = 3; this.back.add(s); return s; };
    this.glow = spr(disc([[0, "rgba(255,240,214,.95)"], [0.08, "rgba(255,226,180,.42)"], [0.3, "rgba(255,206,150,.10)"], [1, "rgba(255,190,130,0)"]]), 1);
    this.sun = spr(disc([[0, "#fff"], [0.62, "#fffdf4"], [0.74, "rgba(255,240,205,.5)"], [1, "rgba(255,220,160,0)"]]), 1);
    if (w.hang) {
      const o = worldOf(w.hang[0])!, r = Math.max(o.R / w.hang[1], 0.004) * 3, m = new THREE.ShaderMaterial({ uniforms: { m: { value: null }, s: { value: new THREE.Vector3(0, 0, 1) }, on: { value: 0 } }, vertexShader: "varying vec2 u; varying vec3 n; void main(){ u = uv; n = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: "uniform sampler2D m; uniform vec3 s; uniform float on; varying vec2 u; varying vec3 n; void main(){ vec3 c = pow(texture2D(m, u).rgb, vec3(2.2)) * (smoothstep(-.05, .8, dot(normalize(n), s)) * 1.7 + .012); gl_FragColor = vec4(pow(c * on, vec3(1. / 2.2)), 1.); }" });
      this.hang = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), m);
      // Locked moons always show the same face, so the planet stays put in the sky.
      this.hang.position.set(0, 0, 3).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0);
      this.hang.rotation.y = Math.PI; this.hang.renderOrder = 2; this.back.add(this.hang);
      new THREE.TextureLoader().load(`${base}${o.id}-s.webp`, (t) => { m.uniforms.m!.value = t; m.uniforms.on!.value = 1; });
      if (o.ring) new THREE.TextureLoader().load(base + o.ring.file, (t) => { const g = ringGeo(o.ring!.r0 / o.R * r, o.ring!.r1 / o.R * r), k = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, opacity: 0.9 })); k.rotation.x = Math.PI / 2 + 0.006; k.renderOrder = 3; this.hang!.add(k); });
    }
    this.veil = new THREE.Mesh(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), new THREE.ShaderMaterial({
      uniforms: { ...air, uInv: { value: new THREE.Matrix4() } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: "varying vec2 v; void main(){ v = position.xy; gl_Position = vec4(position.xy, 0.9999999, 1.0); }",
      fragmentShader: `precision highp float; varying vec2 v; uniform mat4 uInv; ${AIR} void main(){ vec4 h = uInv * vec4(v, 0.5, 1.0); vec4 a = air(normalize(h.xyz / h.w), 1e9, 10); vec3 c = a.rgb * .92; c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); c = pow(clamp(c, 0., 1.), vec3(1. / 2.2)); gl_FragColor = vec4(c, clamp(a.a * 1.2 + max(c.r, max(c.g, c.b)) * .9, 0., 1.)); }`,
    }));
    this.veil.frustumCulled = false; this.veil.renderOrder = 50; this.veil.visible = !!w.air;
  }
  update(camera: THREE.Camera, sun: THREE.Vector3, jd: number, dim: number, dayLight: number) {
    const f = skyFrame(this.w, jd);
    this.turn.matrixAutoUpdate = false;
    this.turn.matrix.set(...f[0], 0, ...f[1], 0, ...f[2], 0, 0, 0, 0, 1);
    this.turn.matrixWorldNeedsUpdate = true;
    this.milky.material.color.setScalar(2.2 * (1 - dayLight * 0.85) * dim);
    if (this.star) this.star.uniforms.uDim!.value = Math.max(0, 1 - dayLight * 1.15) * dim;
    const a = Math.max(0.5 / Math.max(this.auFromSun, 0.3), 0.045) * 0.06;
    this.sun.position.copy(sun).multiplyScalar(3.5); this.glow.position.copy(this.sun.position);
    this.sun.scale.setScalar(a * 7); this.glow.scale.setScalar(Math.min(3.6, 1.1 + 1.5 / this.auFromSun));
    const on = this.w.kind !== "star"; this.sun.visible = this.glow.visible = on;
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

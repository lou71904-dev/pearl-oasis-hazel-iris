/** Dust off the wheels. It hangs where there is air and falls straight back where there is none. */
import * as THREE from "three";
import type { D3, Globe } from "./globe";

const N = 420;
type Puff = { p: D3; v: D3; age: number; life: number; size: number };
export class Dust {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private puffs: Puff[] = []; private next = 0; private owed = 0;
  private pos = new THREE.BufferAttribute(new Float32Array(N * 3), 3); private info = new THREE.BufferAttribute(new Float32Array(N * 3), 3);
  constructor(private globe: Globe, private g: number, private air: boolean) {
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", this.pos); geo.setAttribute("info", this.info); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    const n = globe.how.near, c = new THREE.Vector3(...n.map((v) => (v / 255) ** 2.2));
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: { value: c }, lit: { value: 1 }, px: { value: 600 }, thick: { value: air ? 0.34 : 0.5 } },
      vertexShader: "attribute vec3 info; uniform float px; varying vec2 vI; void main(){ vI = info.xy; vec4 m = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * m; gl_PointSize = min(420., px * info.z / max(-m.z, .3)); }",
      // Soft lumps lit from above, each with its own shape, thinning out as they spread.
      fragmentShader: "precision highp float; varying vec2 vI; uniform vec3 c; uniform float lit, thick; float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); } void main(){ vec2 u = gl_PointCoord * 2. - 1.; float s = vI.y * 90.; float d = length(u) + (n(u * 2.2 + s) - .5) * .7 + (n(u * 5. + s) - .5) * .25; float a = smoothstep(1., .15, d) * smoothstep(0., .08, vI.x) * pow(1. - vI.x, 1.6) * thick; if (a < .004 || length(u) > 1.) discard; vec3 k = c * (.55 + .6 * lit * (.75 - u.y * .45)) + .012; k = (k * (2.51 * k + .03)) / (k * (2.43 * k + .59) + .14); gl_FragColor = vec4(pow(k, vec3(1. / 2.2)), a); }" });
    this.points = new THREE.Points(geo, mat); this.points.renderOrder = 8; this.points.visible = false; this.points.frustumCulled = false; globe.scene.add(this.points);
  }
  /** `back`: where the rear wheels touch. `f`: the way she is going. */
  update(dt: number, cam: D3, back: D3[], f: D3, up: D3, v: number, down: boolean, day: number, high: number) {
    const fast = Math.abs(v);
    if (down && fast > 2.5) { this.owed += dt * Math.min(110, fast * 3.6); while (this.owed > 1) { this.owed--; const b = back[Math.floor(Math.random() * back.length)]!, r = () => Math.random() - 0.5, lift = (0.5 + Math.random()) * Math.min(3.2, fast * 0.11), q = fast * 0.20 * Math.sign(v); this.puffs[this.next] = { p: [b[0] + r() * 0.3, b[1] + r() * 0.3, b[2] + r() * 0.3], v: [up[0] * lift + f[0] * q + r() * 1.5, up[1] * lift + f[1] * q + r() * 1.5, up[2] * lift + f[2] * q + r() * 1.5], age: 0, life: this.air ? 1.6 + Math.random() * 1.9 : 0.8 + Math.random() * 0.8, size: 0.5 + Math.random() * 0.7 }; this.next = (this.next + 1) % N; } }
    let n = 0; const at = cam;
    for (const p of this.puffs) {
      if (!p || p.age >= p.life) continue; p.age += dt; const drag = this.air ? Math.exp(-dt * 1.7) : 1, fall = this.air ? 0.35 : this.g;
      for (let k = 0; k < 3; k++) { p.v[k] = p.v[k]! * drag - up[k]! * fall * dt; p.p[k]! += p.v[k]! * dt; }
      const a = Math.min(1, p.age / p.life); this.pos.setXYZ(n, p.p[0] - at[0], p.p[1] - at[1], p.p[2] - at[2]); this.info.setXYZ(n, a, (p.size * 7.3) % 1, p.size * (1 + a * (this.air ? 4.2 : 1.8))); n++;
    }
    this.pos.needsUpdate = this.info.needsUpdate = true; this.points.geometry.setDrawRange(0, n); this.points.visible = n > 0; const u = this.points.material.uniforms; u.lit!.value = day; u.px!.value = high;
  }
  dispose() { this.points.removeFromParent(); this.points.geometry.dispose(); this.points.material.dispose(); }
}

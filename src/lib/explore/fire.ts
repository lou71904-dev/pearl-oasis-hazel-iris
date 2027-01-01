/** Rocket fire, smoke and thunder. */
import * as THREE from "three";
import type { D3 } from "./globe";
/** A plume that hangs below its own origin. `hue`: 0 kerosene orange, 1 methane blue-violet, 2 hydrogen, nearly clear. */
export class Plume {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  constructor(r: number, long: number, hue = 0) {
    const g = new THREE.CylinderGeometry(1, 1, 1, 28, 24, true).translate(0, -0.5, 0);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, p: { value: 0 }, r: { value: r }, l: { value: long }, hue: { value: hue }, thin: { value: 0 } },
      vertexShader: "uniform float t, r, l, p, thin; varying vec2 u; varying float f; float h(float n){ return fract(sin(n * 91.7) * 4375.5); } void main(){ float y = -position.y; float w = mix(1., .72 + 1.5 * y, .35 + thin * 2.6) * (1. - .55 * y * y * (1. - thin)); w *= 1. + .05 * sin(y * 40. - t * 60.) * (1. - thin); vec3 q = vec3(position.x * r * w, position.y * l * (.25 + .75 * p), position.z * r * w); u = vec2(y, uv.x); vec3 n = normalize((modelViewMatrix * vec4(position.x, 0., position.z, 0.)).xyz), v = normalize(-(modelViewMatrix * vec4(q, 1.)).xyz); f = abs(dot(n, v)); gl_Position = projectionMatrix * modelViewMatrix * vec4(q, 1.); }",
      fragmentShader: "uniform float t, p, hue, thin; varying vec2 u; varying float f; float h(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5); } float n(vec2 q){ vec2 i = floor(q), a = fract(q); a = a * a * (3. - 2. * a); return mix(mix(h(i), h(i + vec2(1, 0)), a.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), a.x), a.y); } void main(){ float y = u.x, k = n(vec2(u.y * 14., y * 9. - t * 22.)) * .6 + n(vec2(u.y * 30., y * 22. - t * 40.)) * .4; float core = pow(f, 1.6), fade = pow(1. - y, 1.5) * smoothstep(0., .015, y); float dia = (1. - thin) * .5 * pow(.5 + .5 * cos(y * 46.), 6.) * smoothstep(.5, .05, y); vec3 a = hue < .5 ? vec3(1., .42, .10) : hue < 1.5 ? mix(vec3(.62, .42, 1.), vec3(1., .48, .22), smoothstep(.05, .7, y)) : vec3(.55, .60, .95), b = hue < .5 ? vec3(1., .88, .62) : hue < 1.5 ? vec3(.95, .88, 1.) : vec3(.85, .92, 1.); vec3 c = mix(a, b, core * (1. - y) + dia); float i = (core * (.9 + dia * 1.6) + .18) * fade * (.55 + .8 * k) * p * (hue > 1.5 ? .7 : 1.6) * (1. - .55 * thin); gl_FragColor = vec4(c * i * 1.5, 1.); }" }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 56;
  }
  set(t: number, power: number, thin = 0) { const u = this.mesh.material.uniforms; u.t!.value = t; u.p!.value = power; u.thin!.value = thin; this.mesh.visible = power > 0.01; }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
let lumps: THREE.Texture | null = null;
/** Cloudy noise, drawn once. Three sizes of lump in one picture that repeats. */
const puffs = () => { if (lumps) return lumps; const N = 128, d = new Uint8Array(N * N * 4), h = (x: number, y: number, s: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); }, n = (x: number, y: number, p: number, s: number) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), q = (k: number, l: number) => h(((i + k) % p + p) % p, ((j + l) % p + p) % p, s); return (q(0, 0) * (1 - u) + q(1, 0) * u) * (1 - v) + (q(0, 1) * (1 - u) + q(1, 1) * u) * v; }; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const e = n((x / N) * 8, (y / N) * 8, 8, 1) * 0.55 + n((x / N) * 18, (y / N) * 18, 18, 2) * 0.3 + n((x / N) * 40, (y / N) * 40, 40, 3) * 0.15; d.fill(Math.round(e * 255), (y * N + x) * 4, (y * N + x) * 4 + 4); } const t = (lumps = new THREE.DataTexture(d, N, N)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; };
type Puff = { p: D3; v: D3; age: number; life: number; size: number; grow: number; hot: number; seed: number };
/** Billows that stay where they were made while the rocket leaves. */
export class Smoke {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>; private puffs: Puff[] = []; private next = 0; private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute;
  constructor(private n: number, tint: [number, number, number] = [0.94, 0.93, 0.92]) {
    const q = new THREE.PlaneGeometry(2, 2), g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute("position", q.attributes.position!); g.setAttribute("a", (this.a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4))); g.setAttribute("b", (this.b = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3))); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { lump: { value: puffs() }, tint: { value: new THREE.Vector3(...tint) }, sun: { value: new THREE.Vector3(0, 1, 0) }, day: { value: 1 } },
      vertexShader: "attribute vec4 a; attribute vec3 b; uniform vec3 sun; varying vec2 u; varying vec3 k; varying vec3 s; void main(){ u = position.xy; k = b; s = normalize((viewMatrix * vec4(sun, 0.)).xyz); float c = cos(b.z * 6.28), d = sin(b.z * 6.28); vec4 m = viewMatrix * vec4(a.xyz, 1.); m.xy += mat2(c, d, -d, c) * position.xy * a.w; gl_Position = projectionMatrix * m; }",
      fragmentShader: "precision highp float; varying vec2 u; varying vec3 k, s; uniform sampler2D lump; uniform vec3 tint; uniform float day; void main(){ float r = length(u); if (r > 1.) discard; float e = texture2D(lump, u * .225 + k.z * 7.31).r; float d = smoothstep(1., .25, r + (e - .5) * .9); float a = d * smoothstep(0., .04, k.x) * pow(1. - k.x, 1.3) * .8; if (a < .01) discard; float z = sqrt(max(0., 1. - r * r)); vec3 no = normalize(vec3(u + (e - .5) * .9, z)); float l = .74 + .3 * clamp(dot(no, s) * .7 + .4, 0., 1.); vec3 c = tint * l * (.16 + .84 * day); c = mix(c, vec3(1.25, .62, .24) * (.7 + .6 * e), k.y * smoothstep(1., .2, r)); gl_FragColor = vec4(c, a); }" }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 54;
  }
  puff(p: D3, v: D3, size: number, grow: number, life: number, hot = 0) { this.puffs[this.next] = { p, v, age: 0, life, size, grow, hot, seed: Math.random() }; this.next = (this.next + 1) % this.n; }
  get alive() { return this.puffs.some((q) => q && q.age < q.life); }
  update(dt: number, cam: D3, sun: THREE.Vector3, day: number, drag = 0.9) {
    const l = this.puffs.filter((q) => q && q.age < q.life); const k = Math.exp(-dt * drag); for (const q of l) { q.age += dt; for (let i = 0; i < 3; i++) { q.v[i]! *= k; q.p[i]! += q.v[i]! * dt; } }
    const far = (q: Puff) => (q.p[0] - cam[0]) ** 2 + (q.p[1] - cam[1]) ** 2 + (q.p[2] - cam[2]) ** 2; l.sort((x, y) => far(y) - far(x));
    l.forEach((q, i) => { const t = Math.min(1, q.age / q.life); this.a.setXYZW(i, q.p[0] - cam[0], q.p[1] - cam[1], q.p[2] - cam[2], q.size + q.grow * Math.sqrt(t)); this.b.setXYZ(i, t, q.hot * Math.max(0, 1 - q.age * 1.6), q.seed); }); this.a.needsUpdate = this.b.needsUpdate = true; this.mesh.geometry.instanceCount = l.length; const u = this.mesh.material.uniforms; (u.sun!.value as THREE.Vector3).copy(sun); u.day!.value = day; this.mesh.visible = l.length > 0;
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
/** The sound of it: deep noise with a crackle on top. */
export class Thunder {
  private ctx: AudioContext | null = null; private gain: GainNode | null = null; private low: BiquadFilterNode | null = null;
  constructor(on: boolean) { if (!on || typeof AudioContext === "undefined") return; try { const c = (this.ctx = new AudioContext()), n = c.sampleRate * 3, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); let x = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; x = x * 0.985 + w * 0.09; d[i] = x * 2.2 + (Math.random() < 0.0018 ? w * 1.4 : 0); } for (let i = 0; i < 4000; i++) { const k = i / 4000; d[i] = d[i]! * k + d[n - 4000 + i]! * (1 - k); } const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.loopEnd = (n - 4000) / c.sampleRate; this.low = c.createBiquadFilter(); this.low.type = "lowpass"; this.low.frequency.value = 400; this.gain = c.createGain(); this.gain.gain.value = 0; s.connect(this.low).connect(this.gain).connect(c.destination); s.start(); } catch { this.ctx = null; } }
  /** how loud, 0 to 1, and how muffled */
  set(v: number, bright = 0.5) { if (!this.ctx || !this.gain || !this.low) return; const t = this.ctx.currentTime; this.gain.gain.setTargetAtTime(Math.min(1, v) * 0.5, t, 0.12); this.low.frequency.setTargetAtTime(120 + bright * 1900, t, 0.2); }
  beep(f = 880, l = 0.09) { if (!this.ctx) return; const o = this.ctx.createOscillator(), g = this.ctx.createGain(), t = this.ctx.currentTime; o.frequency.value = f; g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0001, t + l); o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + l); }
  close() { void this.ctx?.close().catch(() => {}); this.ctx = null; }
}

/** Stands the machines and buildings on the ground you are driving over, gives them shadows, and lets you bump into them. */
import * as THREE from "three";
import { type D3, dirOf, type Globe } from "./globe";
import { Build } from "./shop";
import { type Item, type Site, SITES } from "./sites";

const RAD = Math.PI / 180;
/** Presses a shape flat on the ground, away from the sun. Each patch of ground is darkened once, however many parts overlap. */
const shadowMat = () => new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp, uniforms: { uSun: { value: new THREE.Vector3(0, 1, 0) }, uN: { value: new THREE.Vector3(0, 1, 0) }, uP: { value: new THREE.Vector3() }, uO: { value: 0.6 }, uMax: { value: 60 } },
  vertexShader: "uniform vec3 uSun, uN, uP; uniform float uMax; varying float vH; void main(){ vec3 w = (modelMatrix * vec4(position, 1.)).xyz; float h = max(0., dot(w - uP, uN)), s = max(dot(uSun, uN), .09); vec3 q = w - uSun * (h / s); q += uN * (.035 - dot(q - uP, uN)); vH = h; gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.); gl_Position.z -= .00035 * gl_Position.w; }",
  fragmentShader: "uniform float uO, uMax; varying float vH; void main(){ gl_FragColor = vec4(.025, .015, .015, uO * (1. - .45 * smoothstep(0., uMax, vH))); }" });

/** Marks in the soil that follow every bump: wheel tracks, or ground swept and scorched by engines. */
const markMat = (tracks: boolean) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, uniforms: { uDay: { value: 1 } }, vertexShader: "varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position.z -= .0002 * gl_Position.w; }",
  fragmentShader: tracks ? "varying vec2 u; uniform float uDay; void main(){ float x = abs(u.x - .5) * 2., w = smoothstep(.52, .56, x) * smoothstep(1., .95, x), e = smoothstep(.05, .0, abs(x - .56)) + smoothstep(.06, .0, abs(x - .95)), t = .55 + .45 * smoothstep(.2, .55, abs(fract(u.y * 74.) - .5) * 2.), f = smoothstep(0., .16, u.y) * smoothstep(1., .75, u.y); vec3 c = mix(vec3(.05, .02, .01), vec3(.62, .36, .22) * uDay, e * .55); gl_FragColor = vec4(c, (w * t * .42 + e * .20) * f); }"
    : "varying vec2 u; uniform float uDay; float h(float n){ return fract(sin(n * 91.7) * 4375.5); } void main(){ vec2 p = u * 2. - 1.; float r = length(p), a = atan(p.y, p.x) * 9.55, k = floor(a), f = fract(a), ray = mix(h(k), h(k + 1. - step(29., k) * 60.), f * f * (3. - 2. * f)); float d = smoothstep(.62 + ray * .38, .12, r); gl_FragColor = vec4(.045, .028, .022, d * .5); }" });

type Stood = { marks: { mesh: THREE.Mesh; cells: D3[] } | null; item: Item; site: Site; d: D3; root: THREE.Group; shades: THREE.Mesh[]; mat: THREE.ShaderMaterial | null; alt: number; up: THREE.Vector3; head: number; born: number; told: boolean };
export class Structures {
  private sites: { s: Site; d: D3; out: Stood[] | null; due: number }[]; private tick = 0;
  /** things close enough to name */ near: { name: string; lon: number; lat: number; up: number }[] = [];
  /** the place you set out to see, and how high you are flying */ visiting = ""; high = 0;
  onMeet: ((s: string) => void) | null = null;
  constructor(private globe: Globe, private phone: boolean, /** what to draw them with */ private scene: THREE.Scene = globe.scene) { this.sites = (SITES[globe.w.id] ?? []).map((s) => ({ s, d: dirOf(s.lon, s.lat), out: null, due: 0 })); }
  /** metres east and north of a place */
  private off(d: D3, x: number, n: number): D3 { const c = Math.hypot(d[0], d[2]) || 1e-9, e: D3 = [d[2] / c, 0, -d[0] / c], N: D3 = [d[1] * e[2] - 0, d[2] * e[0] - d[0] * e[2], -d[1] * e[0]], R = this.globe.w.R, o: D3 = [d[0] + (e[0] * x + N[0] * n) / R, d[1] + (N[1] * n) / R, d[2] + (e[2] * x + N[2] * n) / R], l = Math.hypot(...o); return [o[0] / l, o[1] / l, o[2] / l]; }
  private ll(d: D3): [number, number] { return [Math.atan2(d[0], d[2]) / RAD, Math.asin(Math.max(-1, Math.min(1, d[1]))) / RAD]; }
  /** Nothing loose lies under a building. */
  clear(d: D3, r: number) { const R = this.globe.w.R; for (const q of this.sites) for (const t of q.out ?? []) { if (t.item.flat) continue; const m = t.item.r + r + 0.3; if (Math.hypot(d[0] - t.d[0], d[1] - t.d[1], d[2] - t.d[2]) * R < m) return false; } return true; }
  /** Bump into what is standing here. */
  hit(d: D3, high: number): D3 | null {
    const R = this.globe.w.R; for (const q of this.sites) for (const t of q.out ?? []) { if (t.item.soft || high > (t.item.tall ?? 2)) continue; const x = (d[0] - t.d[0]) * R, y = (d[1] - t.d[1]) * R, z = (d[2] - t.d[2]) * R, l = Math.hypot(x, y, z), g = t.item.r * 0.86 + 1; if (l < g && l > 1e-3) { const k = g / l / R, o: D3 = [t.d[0] + x * k, t.d[1] + y * k, t.d[2] + z * k], m = Math.hypot(...o); return [o[0] / m, o[1] / m, o[2] / m]; } } return null;
  }
  update(here: D3, cam: D3, agl: number, sun: THREE.Vector3, day: number, time: number, tall = 1) {
    const R = this.globe.w.R; this.tick++; this.near = [];
    for (const q of this.sites) {
      const far = Math.hypot(here[0] - q.d[0], here[1] - q.d[1], here[2] - q.d[2]) * R, reach = q.s.reach ?? 3000, show = (!q.s.items[0]?.escort || this.visiting === q.s.name) && far < reach * 1.6 + 2000 && agl < reach * 2.5 + 2500;
      if (!show) { if (q.out && (far > 60_000 || agl > 60_000)) { q.out.forEach((t) => this.drop(t)); q.out = null; } else q.out?.forEach((t) => { t.root.visible = false; if (t.marks) t.marks.mesh.visible = false; t.shades.forEach((m) => { m.visible = false; }); }); continue; }
      if (!q.out) { q.out = []; q.due = 0; }
      // One machine a frame, so nothing stutters as a place comes into view.
      if (q.due < q.s.items.length) q.out.push(this.stand(q.s, q.d, q.s.items[q.due++]!));
      for (const t of q.out) {
        if (t.item.escort !== undefined) { t.d = this.off(here, t.item.at[0], t.item.at[1]); this.seat(t, 1); t.alt = this.high + t.item.escort; }
        else if ((this.tick + t.born) % 24 === 0 || t.alt === -1e9) this.seat(t, tall);
        const r = R + t.alt, x = t.d[0] * r - cam[0], y = t.d[1] * r - cam[1], z = t.d[2] * r - cam[2]; t.root.visible = true; t.root.position.set(x, y, z); t.item.live?.(t.root, time, sun); if (t.marks) { const o = R + (t.marks.mesh.userData.alt as number); t.marks.mesh.visible = true; t.marks.mesh.position.set(t.d[0] * o - cam[0], t.d[1] * o - cam[1], t.d[2] * o - cam[2]); (t.marks.mesh.material as THREE.ShaderMaterial).uniforms.uDay!.value = day; }
        const el = sun.dot(t.up), l = Math.hypot(x, y, z), lit = !!t.mat && el > 0.03 && l < (this.phone ? 260 : 700) + t.item.r * 12;
        for (const m of t.shades) m.visible = lit;
        if (t.mat && lit) { const u = t.mat.uniforms; (u.uSun!.value as THREE.Vector3).copy(sun); (u.uN!.value as THREE.Vector3).copy(t.up); (u.uP!.value as THREE.Vector3).copy(t.root.position); u.uO!.value = 0.62 * day * Math.min(1, el * 8); u.uMax!.value = t.item.tall ?? 4; }
        if (t.item.name && l < (t.item.seen ?? 900)) { const [lon, lat] = this.ll(t.d); this.near.push({ name: t.item.name, lon, lat, up: (t.item.tall ?? 2) + 0.6 }); }
        if (t.item.note && !t.told && Math.hypot(here[0] - t.d[0], here[1] - t.d[1], here[2] - t.d[2]) * R < t.item.r + 9 && agl < 60) { t.told = true; this.onMeet?.(t.item.note); }
      }
    }
  }
  /** The closest place whose ground people have levelled. */
  nearest([lon, lat]: [number, number]): Site | null { let b: Site | null = null, m = 1e9; for (const q of this.sites) if (q.s.ground) { const e = dirOf(lon, lat), k = Math.hypot(e[0] - q.d[0], e[1] - q.d[1], e[2] - q.d[2]); if (k < m) { m = k; b = q.s; } } return b; }
  find(key: string) { for (const q of this.sites) for (const t of q.out ?? []) if (t.item.name && t.item.name + this.ll(t.d)[0].toFixed(5) === key) return t; return null; }
  /** All the machines of the place you are going to are there. */
  get ready() { return this.sites.every((q) => !q.out || q.due >= q.s.items.length); }
  private stand(site: Site, c: D3, item: Item): Stood {
    const b = new Build(); item.make(b); const root = b.done(this.globe.w.id), mat = item.noShade ? null : shadowMat(), shades: THREE.Mesh[] = [];
    if (mat) for (const m of root.children as THREE.Mesh[]) { const k = (m.material as THREE.MeshStandardMaterial); if (k.transparent) continue; const s = new THREE.Mesh(m.geometry, mat); s.frustumCulled = false; s.renderOrder = 4; root.add(s); shades.push(s); }
    this.scene.add(root); const at = this.off(c, item.at[0], item.at[1]); let marks: Stood["marks"] = null;
    if (item.tracks || item.blast) {
      const nx = item.tracks ? 6 : 14, ny = item.tracks ? 44 : 14, [wide, long] = item.tracks ?? [item.blast! * 2, item.blast! * 2], g = new THREE.PlaneGeometry(1, 1, nx, ny), cells: D3[] = [], h0 = ((item.head ?? 0) * Math.PI) / 180;
      // Tracks trail off behind, curving the way it came.
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const v = j / ny, x = (i / nx - 0.5) * wide; if (item.tracks) { const s = v * long, bend = s * 0.045, a = h0 + bend, cx = -Math.sin(h0 + bend / 2) * s, cn = -Math.cos(h0 + bend / 2) * s; cells.push(this.off(at, cx + Math.cos(a) * x, cn - Math.sin(a) * x)); } else cells.push(this.off(at, x, (0.5 - v) * long)); }
      if (item.tracks) { const u = g.attributes.uv!; for (let i = 0; i < u.count; i++) u.setY(i, 1 - Math.floor(i / (nx + 1)) / ny); for (let i = 0; i < u.count; i++) u.setY(i, 1 - u.getY(i)); }
      const mesh = new THREE.Mesh(g, markMat(!!item.tracks)); mesh.frustumCulled = false; mesh.renderOrder = 3; this.globe.scene.add(mesh); marks = { mesh, cells };
    }
    const t: Stood = { marks, item, site, d: at, root, shades, mat, alt: -1e9, up: new THREE.Vector3(), head: item.head ?? 0, born: this.tick % 24, told: false }; this.seat(t, 1); return t;
  }
  private seat(t: Stood, _tall: number) {
    const H = (d: D3) => this.globe.surface(...this.ll(d)), D = new THREE.Vector3(...t.d), k = Math.max(0.5, t.item.foot ?? t.item.r * 0.7), a = [[k, 0], [-k, 0], [0, k], [0, -k]].map(([x, n]) => H(this.off(t.d, x!, n!))) as [number, number, number, number], c = H(t.d);
    const E1 = new THREE.Vector3(t.d[2], 0, -t.d[0]).normalize(), N1 = new THREE.Vector3().crossVectors(D, E1).normalize(), up = D.clone(); if (!t.item.plumb) up.addScaledVector(E1, -(a[0] - a[1]) / (2 * k)).addScaledVector(N1, -(a[2] - a[3]) / (2 * k)).normalize();
    if (t.marks) { const R = this.globe.w.R, o = R + c, p = t.marks.mesh.geometry.attributes.position!; t.marks.cells.forEach((d, i) => { const h = R + H(d) + 0.02; p.setXYZ(i, d[0] * h - t.d[0] * o, d[1] * h - t.d[1] * o, d[2] * h - t.d[2] * o); }); p.needsUpdate = true; t.marks.mesh.userData.alt = c; }
    // Machines tilt with the ground. Buildings stand straight on the highest corner, and their footings reach down.
    t.alt = (t.item.plumb ? Math.max(c, ...a) : Math.max(c, (a[0] + a[1] + a[2] + a[3]) / 4)) + (t.item.alt ?? 0); t.up.copy(up);
    const f = N1.clone().multiplyScalar(Math.cos(t.head * RAD)).addScaledVector(E1, Math.sin(t.head * RAD)); f.addScaledVector(up, -f.dot(up)).normalize(); const z = f.negate(), x = new THREE.Vector3().crossVectors(up, z).normalize(); t.root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, z));
  }
  private drop(t: Stood) { t.root.removeFromParent(); for (const m of t.root.children as THREE.Mesh[]) m.geometry.dispose(); t.mat?.dispose(); if (t.marks) { t.marks.mesh.removeFromParent(); t.marks.mesh.geometry.dispose(); (t.marks.mesh.material as THREE.Material).dispose(); } }
  dispose() { for (const q of this.sites) { q.out?.forEach((t) => this.drop(t)); q.out = null; } }
}

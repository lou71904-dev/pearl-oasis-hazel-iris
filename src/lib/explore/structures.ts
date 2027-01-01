/** Stands the machines and buildings on the ground you are driving over, gives them shadows, and lets you bump into them. */
import * as THREE from "three";
import { type D3, dirOf, type Globe } from "./globe";
import { model } from "./hangar";
import { shadeOf, townModel } from "./brick";
import { AT_HOME, AT_WORK, RESTING } from "./afoot";
import { device } from "./lite";
import { Build, signBase } from "./shop";
import { type Item, type Rect, type Site, SITES, type Worker } from "./sites";

const RAD = Math.PI / 180;
/** Presses a shape flat on the ground, away from the sun. Each patch of ground is darkened once, however many parts overlap. */
const shadowMat = () => new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp, uniforms: { uSun: { value: new THREE.Vector3(0, 1, 0) }, uN: { value: new THREE.Vector3(0, 1, 0) }, uP: { value: new THREE.Vector3() }, uO: { value: 0.6 }, uMax: { value: 60 } },
  vertexShader: "uniform vec3 uSun, uN, uP; uniform float uMax; varying float vH; void main(){ vec3 w = (modelMatrix * vec4(position, 1.)).xyz; float h = max(0., dot(w - uP, uN)), s = max(dot(uSun, uN), .09); vec3 q = w - uSun * (h / s); q += uN * (.035 - dot(q - uP, uN)); vH = h; vec3 v = (viewMatrix * vec4(q, 1.)).xyz; gl_Position = projectionMatrix * vec4(v, 1.); vec4 n = projectionMatrix * vec4(v * .992, 1.); gl_Position.z = n.z / n.w * gl_Position.w; }",
  fragmentShader: "uniform float uO, uMax; varying float vH; void main(){ /* paving and kerbs are too low to shade anything but themselves */ if (vH < .9 && uMax > 12.) discard; gl_FragColor = vec4(.025, .015, .015, uO * (1. - .45 * smoothstep(0., uMax, vH))); }" });

/** Marks in the soil that follow every bump: wheel tracks, or ground swept and scorched by engines. */
const markMat = (tracks: boolean) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, uniforms: { uDay: { value: 1 } }, vertexShader: "varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position.z -= .0002 * gl_Position.w; }",
  fragmentShader: tracks ? "varying vec2 u; uniform float uDay; void main(){ float x = abs(u.x - .5) * 2., w = smoothstep(.52, .56, x) * smoothstep(1., .95, x), e = smoothstep(.05, .0, abs(x - .56)) + smoothstep(.06, .0, abs(x - .95)), t = .55 + .45 * smoothstep(.2, .55, abs(fract(u.y * 74.) - .5) * 2.), f = smoothstep(0., .16, u.y) * smoothstep(1., .75, u.y); vec3 c = mix(vec3(.05, .02, .01), vec3(.62, .36, .22) * uDay, e * .55); gl_FragColor = vec4(c, (w * t * .42 + e * .20) * f); }"
    : "varying vec2 u; uniform float uDay; float h(float n){ return fract(sin(n * 91.7) * 4375.5); } void main(){ vec2 p = u * 2. - 1.; float r = length(p), a = atan(p.y, p.x) * 9.55, k = floor(a), f = fract(a), ray = mix(h(k), h(k + 1. - step(29., k) * 60.), f * f * (3. - 2. * f)); float d = smoothstep(.62 + ray * .38, .12, r); gl_FragColor = vec4(.045, .028, .022, d * .5); }" });

const roadMat = () => new THREE.ShaderMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, uniforms: { uDay: { value: 1 } }, vertexShader: "varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position.z -= .0002 * gl_Position.w; }",
  fragmentShader: "varying vec2 u; uniform float uDay; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); } void main(){ float n = h(floor(u * vec2(60., 60.))) * .012, x = abs(u.x - .5); vec3 c = vec3(.052, .052, .055) + n; c = mix(c, vec3(.62, .45, .06), smoothstep(.011, .008, x) * step(fract(u.y * 1.1), .5)); c = mix(c, vec3(.6), smoothstep(.009, .006, abs(x - .455))); gl_FragColor = vec4(c * (.08 + 1.5 * uDay), 1.); gl_FragColor = linearToOutputTexel(gl_FragColor); }" });
export type Stood = { /** who is in, once somebody has looked */ hosts?: { at: [number, number]; y: number; face: number; kind: string }[]; marks: { mesh: THREE.Mesh; cells: D3[] } | null; item: Item; site: Site; d: D3; root: THREE.Group; shades: THREE.Mesh[]; mat: THREE.ShaderMaterial | null; alt: number; up: THREE.Vector3; head: number; born: number; told: boolean; /** its building is here, or coming */ got?: boolean };
export type Post = { key: string; d: D3; alt: number; head: number; far: number; work: Worker; site: Site; note?: string };
/** how close you are before the machines inside a hall are put in */ const CLOSE = { phone: 300, desk: 760 };
export class Structures {
  private sites: { s: Site; d: D3; out: Stood[] | null; due: number; /** machines first, then the town */ items: Item[]; main: number; want: number; /** what stands inside the halls */ inner: { item: Item; d: D3; t: Stood | null }[] }[]; private tick = 0;
  /** things close enough to name */ near: { name: string; lon: number; lat: number; up: number }[] = [];
  /** the place you set out to see, and how high you are flying */ visiting = ""; high = 0;
  onMeet: ((s: string) => void) | null = null; private room: Stood | null = null; get indoors() { return this.room; }
  constructor(private globe: Globe, private phone: boolean, /** what to draw them with */ private scene: THREE.Scene = globe.scene, private base = "worlds/") { signBase(base); this.sites = (SITES[globe.w.id] ?? []).map((s) => ({ s, d: dirOf(s.lon, s.lat), out: null, due: 0, inner: s.items.filter((i) => i.on).map((item) => ({ item, d: this.off(dirOf(s.lon, s.lat), ...item.at), t: null })), ...((a) => ({ items: [...a[0]!, ...a[1]!], main: a[0]!.length, want: a[0]!.length + a[1]!.length }))([s.items.filter((i) => !i.on && !i.town && !i.paved), s.items.filter((i) => i.town || i.paved)]) })); }
  /** metres east and north of a place */
  private off(d: D3, x: number, n: number): D3 { const c = Math.hypot(d[0], d[2]) || 1e-9, e: D3 = [d[2] / c, 0, -d[0] / c], N: D3 = [d[1] * e[2] - 0, d[2] * e[0] - d[0] * e[2], -d[1] * e[0]], R = this.globe.w.R, o: D3 = [d[0] + (e[0] * x + N[0] * n) / R, d[1] + (N[1] * n) / R, d[2] + (e[2] * x + N[2] * n) / R], l = Math.hypot(...o); return [o[0] / l, o[1] / l, o[2] / l]; }
  private ll(d: D3): [number, number] { return [Math.atan2(d[0], d[2]) / RAD, Math.asin(Math.max(-1, Math.min(1, d[1]))) / RAD]; }
  /** Nothing loose lies under a building, or on a road. */
  clear(d: D3, r: number) { const R = this.globe.w.R; for (const q of this.sites) if (q.s.roads) { const x = (d[0] - q.d[0]) * R, y = (d[1] - q.d[1]) * R, z = (d[2] - q.d[2]) * R; if (Math.hypot(x, y, z) > 2500) continue; const c = Math.hypot(q.d[0], q.d[2]) || 1e-9, e = (q.d[2] * x - q.d[0] * z) / c, n = (-(q.d[1] * q.d[0]) * x + c * c * y - q.d[1] * q.d[2] * z) / c, m = 5.5 + r * 1.3; for (const l of [...q.s.roads, ...(q.s.aisles ?? []), ...q.s.items.filter((i) => i.way).map((i) => i.way!)]) for (let i = 1; i < l.length; i++) { const a = l[i - 1]!, b = l[i]!, u = b[0] - a[0], v = b[1] - a[1], t = Math.max(0, Math.min(1, ((e - a[0]) * u + (n - a[1]) * v) / (u * u + v * v || 1))); if (Math.hypot(e - a[0] - u * t, n - a[1] - v * t) < m) return false; } }
    for (const q of this.sites) for (const t of q.out ?? []) { if (t.item.flat) continue; const m = t.item.r + r + 0.3; if (Math.hypot(d[0] - t.d[0], d[1] - t.d[1], d[2] - t.d[2]) * R < m) return false; } return true; }
  /** Bump into what is standing here. */
  hit(d: D3, high: number, /** how wide you are */ wide = 1.35, /** on foot, houses keep their own plan */ afoot = false): D3 | null {
    const R = this.globe.w.R; for (const q of this.sites) for (const t of q.out ?? []) { if (t.item.soft || (afoot && t.item.town) || high > (t.item.tall ?? 2)) continue; if (t.item.rects) { const o = this.push(t, d, t.item.rects, wide); if (o) return o; continue; } const x = (d[0] - t.d[0]) * R, y = (d[1] - t.d[1]) * R, z = (d[2] - t.d[2]) * R, l = Math.hypot(x, y, z), g = t.item.r * 0.86 + (wide < 1 ? 0.3 : 1); if (l < g && l > 1e-3) { const k = g / l / R, o: D3 = [t.d[0] + x * k, t.d[1] + y * k, t.d[2] + z * k], m = Math.hypot(...o); return [o[0] / m, o[1] / m, o[2] / m]; } } return null;
  }
  /* ---------------------------------------------------------------- halls you can drive into */
  private L1 = new THREE.Vector3(); private L2 = new THREE.Vector3(); private Qi = new THREE.Quaternion();
  /** A point, in the frame of something standing here: right, up, behind. */
  private local(t: Stood, p: D3, out: THREE.Vector3) { const r = this.globe.w.R + t.alt; return out.set(p[0] - t.d[0] * r, p[1] - t.d[1] * r, p[2] - t.d[2] * r).applyQuaternion(this.Qi.copy(t.root.quaternion).invert()); }
  private back(t: Stood, x: number, z: number): D3 { const v = this.L2.set(x, 0, z).applyQuaternion(t.root.quaternion), r = this.globe.w.R + t.alt, o: D3 = [t.d[0] * r + v.x, t.d[1] * r + v.y, t.d[2] * r + v.z], l = Math.hypot(...o); return [o[0] / l, o[1] / l, o[2] / l]; }
  /** Slide out of any wall or machine by the shortest way. */
  private push(t: Stood, d: D3, rects: Rect[], G = 1.35): D3 | null {
    const R = this.globe.w.R + t.alt, p = this.local(t, [d[0] * R, d[1] * R, d[2] * R], this.L1); let x = p.x, z = p.z, hit = false;
    for (let n = 0; n < 2; n++) for (const [cx, cz, w, e, h] of rects) { if (h < 0.35) continue; const dx = x - cx, dz = z - cz, ox = w / 2 + G - Math.abs(dx), oz = e / 2 + G - Math.abs(dz); if (ox <= 0 || oz <= 0) continue; hit = true; if (ox < oz) x = cx + Math.sign(dx || 1) * (w / 2 + G + 0.01); else z = cz + Math.sign(dz || 1) * (e / 2 + G + 0.01); }
    return hit ? this.back(t, x, z) : null;
  }
  private near2(d: D3, far: number) { const R = this.globe.w.R, o: Stood[] = []; for (const q of this.sites) { if (!q.out || Math.hypot(d[0] - q.d[0], d[1] - q.d[1], d[2] - q.d[2]) * R > 3000) continue; for (const t of q.out) if (t.alt > -1e8 && Math.hypot(d[0] - t.d[0], d[1] - t.d[1], d[2] - t.d[2]) * R < far + t.item.r) o.push(t); } return o; }
  /** Whatever stands within reach. */
  close(d: D3, far: number) { return this.near2(d, far); }
  /** The hall you are in. */
  hall(d: D3): Stood | null { for (const t of this.near2(d, 10)) { if (!t.item.roof || !t.item.floor) continue; const R = this.globe.w.R + t.alt, p = this.local(t, [d[0] * R, d[1] * R, d[2] * R], this.L1), [x, z, w, e] = t.item.floor; if (Math.abs(p.x - x) < w / 2 && Math.abs(p.z - z) < e / 2) return t; } return null; }
  /** How high the wheels stand here: a hall's floor or a road lies a little above the ground, with a soft edge up to it. */
  rise(d: D3, g: number): number {
    const R = this.globe.w.R; let top = g; const up = (h: number, out: number) => { if (out < 2.2 && h > g) top = Math.max(top, g + (h - g) * Math.min(1, 1 - out / 2.2)); };
    for (const q of this.sites) {
      const X = (d[0] - q.d[0]) * R, Y = (d[1] - q.d[1]) * R, Z = (d[2] - q.d[2]) * R; if (!q.out || Math.hypot(X, Y, Z) > 1500) continue;
      for (const t of q.out) { const f = t.item.floor; if (!f || t.alt < -1e8) continue; const p = this.local(t, [d[0] * (R + t.alt), d[1] * (R + t.alt), d[2] * (R + t.alt)], this.L1); up(t.alt + f[4], Math.hypot(Math.max(0, Math.abs(p.x - f[0]) - f[2] / 2), Math.max(0, Math.abs(p.z - f[1]) - f[3] / 2))); }
      const road = this.paved(q.s.name); if (road === undefined || !q.s.aisles) continue; const c = Math.hypot(q.d[0], q.d[2]) || 1e-9, e = (q.d[2] * X - q.d[0] * Z) / c, n = (-(q.d[1] * q.d[0]) * X + c * c * Y - q.d[1] * q.d[2] * Z) / c;
      for (const l of [...(q.s.roads ?? []), ...q.s.aisles]) for (let i = 1; i < l.length; i++) { const a = l[i - 1]!, b = l[i]!, u = b[0] - a[0], v = b[1] - a[1], k = Math.max(0, Math.min(1, ((e - a[0]) * u + (n - a[1]) * v) / (u * u + v * v || 1))), m = Math.hypot(e - a[0] - u * k, n - a[1] - v * k); if (m < 6.7) up(road, Math.max(0, m - 4.5)); }
    }
    return top;
  }
  /** How much of the way from one point to another is clear of walls and machines, 0 to 1. */
  sight(a: D3, b: D3): number {
    const l = Math.hypot(...a), d: D3 = [a[0] / l, a[1] / l, a[2] / l]; let k = 1;
    for (const t of this.near2(d, 14)) { if (!t.item.rects) continue; const A = this.local(t, a, new THREE.Vector3()), B = this.local(t, b, new THREE.Vector3()); const D = B.sub(A);
      for (const [cx, cz, w, e, h] of t.item.rects) { let t0 = 0, t1 = 1; for (const [o, v, lo, hi] of [[A.x, D.x, cx - w / 2 - 0.25, cx + w / 2 + 0.25], [A.z, D.z, cz - e / 2 - 0.25, cz + e / 2 + 0.25], [A.y, D.y, -1, h + 0.2]] as const) { if (Math.abs(v) < 1e-6) { if (o < lo || o > hi) t1 = -1; continue; } const p = (lo - o) / v, q = (hi - o) / v; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); } if (t1 > t0 && t0 > 0) k = Math.min(k, t0); }
      const f = t.item.floor; if (t.item.roof && f && Math.abs(A.x - f[0]) < f[2] / 2 && Math.abs(A.z - f[1]) < f[3] / 2 && A.y + D.y > t.item.roof - 0.6) k = Math.min(k, Math.max(0.1, (t.item.roof - 0.6 - A.y) / D.y)); }
    return k;
  }
  /** Everybody at work within reach, the closest first. */
  posts(here: D3, reach: number): Post[] {
    const R = this.globe.w.R, o: Post[] = []; for (const t of this.near2(here, reach)) { if (t.hosts && t.root.visible && t.item.town) t.hosts.forEach((w, i) => { const d = this.back(t, w.at[0], w.at[1]), far = Math.hypot(d[0] - here[0], d[1] - here[1], d[2] - here[2]) * R, no = +(t.item.town!.slice(4)) || 0, home = t.item.town!.startsWith("home"); if (far < reach) o.push({ key: `in|${t.item.town}|${i}`, d, alt: t.alt + w.y, head: t.head + w.face, far, work: { at: w.at, does: w.kind === "rest" ? "sit" : home ? "look" : "wave", job: w.kind === "rest" ? "Having a rest" : home ? "Lives here" : "At work", says: w.kind === "rest" ? RESTING[no % RESTING.length]! : home ? AT_HOME[no % AT_HOME.length]! : AT_WORK[t.item.town!] ?? "Come in, have a look round." }, site: t.site }); });
      if (!t.item.crew || !t.root.visible) continue; t.item.crew.forEach((work, i) => {
      let [x, z] = work.at, face = work.face ?? 0; if (work.to) { const L = Math.hypot(work.to[0] - x, work.to[1] - z), rest = 3.4, T = L / 0.85 + rest, s = (performance.now() / 1000 + i * 7.3 + t.born) % (2 * T), back = s > T, q = Math.min(1, ((s % T) * 0.85) / L), k = back ? 1 - q : q; const sg = back ? -1 : 1; if (q < 1) face = (Math.atan2((work.to[0] - x) * sg, -(work.to[1] - z) * sg) * 180) / Math.PI; else face = work.face ?? 0; x += (work.to[0] - x) * k; z += (work.to[1] - z) * k; }
      const d = this.back(t, x, z), far = Math.hypot(d[0] - here[0], d[1] - here[1], d[2] - here[2]) * R; if (far < reach) o.push({ key: `${t.item.on}|${t.item.name}|${i}`, d, alt: t.alt + (work.y ?? 0) + (t.item.floor && !t.item.on ? t.item.floor[4] : 0), head: t.head + face, far, work, site: t.site, note: t.item.note }); }); } return o.sort((a, b) => a.far - b.far);
  }
  update(here: D3, cam: D3, agl: number, sun: THREE.Vector3, day: number, time: number, tall = 1) {
    const R = this.globe.w.R; this.tick++; this.near = []; this.at = here; this.low = agl < 400; const room = agl < 60 ? this.hall(here) : null; if (room !== this.room) { this.room = room; if (room?.item.inside) this.onMeet?.(room.item.inside); }
    for (const q of this.sites) {
      const far = Math.hypot(here[0] - q.d[0], here[1] - q.d[1], here[2] - q.d[2]) * R, reach = q.s.reach ?? 3000, want = far < 1700 || !this.phone ? q.items.length : q.main, show = (!this.only || this.only === q.s.name) && (!q.s.items[0]?.escort || this.visiting === q.s.name) && far < reach * 1.6 + 2000 && agl < reach * 2.5 + 2500;
      q.want = want; if (!show) { if (!this.keep.has(q.s.name) && q.out && (far > 60_000 || agl > 60_000)) { q.out.forEach((t) => this.drop(t)); q.out = null; q.inner.forEach((n) => { n.t = null; }); } else q.out?.forEach((t) => { t.root.visible = false; if (t.marks) t.marks.mesh.visible = false; t.shades.forEach((m) => { m.visible = false; }); }); continue; }
      if (!q.out) { q.out = []; q.due = 0; }
      // One machine a frame, so nothing stutters as a place comes into view.
      if (q.due < want) q.out.push(this.stand(q.s, q.d, q.items[q.due++]!));
      const inn = this.phone ? CLOSE.phone : CLOSE.desk; if (agl < 400 && q.due >= q.main) { let one = false; for (const n of q.inner) { const l = Math.hypot(here[0] - n.d[0], here[1] - n.d[1], here[2] - n.d[2]) * R; if (!n.t && !one && l < inn) { one = true; n.t = this.stand(q.s, q.d, n.item); q.out.push(n.t); } else if (n.t && l > inn * 2.5) { this.drop(n.t); q.out.splice(q.out.indexOf(n.t), 1); n.t = null; } } }
      for (const t of q.out) {
        if (t.item.escort !== undefined) { t.d = this.off(here, t.item.at[0], t.item.at[1]); this.seat(t, 1); t.alt = this.high + t.item.escort; }
        else if ((this.tick + t.born) % 24 === 0 || t.alt === -1e9) this.seat(t, tall);
        if (t.item.town && !t.got && far < (this.phone ? 1700 : 3200)) void this.dress(t); const r = R + t.alt, x = t.d[0] * r - cam[0], y = t.d[1] * r - cam[1], z = t.d[2] * r - cam[2]; t.root.visible = !t.item.on || Math.hypot(x, y, z) < inn * 1.15; t.root.position.set(x, y, z); if (t.root.visible) t.item.live?.(t.root, time, sun, this.phone); if (t.marks) { const o = R + (t.marks.mesh.userData.alt as number); t.marks.mesh.visible = !t.item.way || far < 4200; t.marks.mesh.position.set(t.d[0] * o - cam[0], t.d[1] * o - cam[1], t.d[2] * o - cam[2]); (t.marks.mesh.material as THREE.ShaderMaterial).uniforms.uDay!.value = day; }
        const el = sun.dot(t.up), l = Math.hypot(x, y, z), lit = !!t.mat && el > 0.03 && l < (t.item.town ? (this.phone ? 45 : 200) : (this.phone ? 200 : 700) + t.item.r * (this.phone ? 3 : 12)); if (t.item.town && l > (this.phone ? (t.item.town.startsWith("home") ? 90 : 190) : 900)) t.root.visible = false;
        for (const m of t.shades) m.visible = lit;
        if (t.mat && lit) { const u = t.mat.uniforms; (u.uSun!.value as THREE.Vector3).copy(sun); (u.uN!.value as THREE.Vector3).copy(t.up); (u.uP!.value as THREE.Vector3).copy(t.root.position).addScaledVector(t.up, t.item.deck ?? 0); u.uO!.value = 0.62 * day * Math.min(1, el * 8); u.uMax!.value = t.item.tall ?? 4; }
        if (t.item.name && t !== this.room && l < (this.room && !t.item.on ? 120 : t.item.seen ?? 900)) { const [lon, lat] = this.ll(t.d); this.near.push({ name: t.item.name, lon, lat, up: t.item.on ? Math.min(t.item.tall ?? 2, 3.6) + 0.9 : (t.item.tall ?? 2) + 0.6 }); }
        if (t.item.note && !t.told && (!t.item.roof || !t.item.inside || !this.hall(here)) && Math.hypot(here[0] - t.d[0], here[1] - t.d[1], here[2] - t.d[2]) * R < t.item.r + 9 && agl < 60) { t.told = true; this.onMeet?.(t.item.note); } else if (t.told && t.item.on && l > 90) t.told = false;
      }
    }
  }
  /** The closest place whose ground people have levelled. */
  nearest([lon, lat]: [number, number]): Site | null { let b: Site | null = null, m = 1e9; for (const q of this.sites) if (q.s.ground) { const e = dirOf(lon, lat), k = Math.hypot(e[0] - q.d[0], e[1] - q.d[1], e[2] - q.d[2]); if (k < m) { m = k; b = q.s; } } return b; }
  /** Height of the road surface at a place, once it is laid. */
  paved(site: string): number | undefined { const t = this.sites.find((q) => q.s.name === site)?.out?.find((q) => q.item.paved); return t && t.alt > -1e8 ? t.alt + 0.18 : undefined; }
  deckOf(name: string): number | undefined { for (const q of this.sites) for (const t of q.out ?? []) if (t.item.name === name && t.root.visible && t.alt > -1e8) return t.alt; return undefined; }
  /** The pavement in front of a shop, where people stand. */
  topAt(d: D3): number { const R = this.globe.w.R; let b = -1e9; for (const q of this.sites) for (const t of q.out ?? []) if (t.item.town && t.item.town !== "square" && Math.hypot(d[0] - t.d[0], d[1] - t.d[1], d[2] - t.d[2]) * R < 13) b = Math.max(b, t.alt + (t.item.town.startsWith("home") ? 0.05 : 0.17)); return b; }
  /** A part of something standing here that can move by itself. */
  part(site: string, name: string) { for (const t of this.sites.find((q) => q.s.name === site)?.out ?? []) { const p = t.root.getObjectByName(name); if (p) return { part: p, root: t.root, item: t }; } return null; }
  find(key: string) { for (const q of this.sites) for (const t of q.out ?? []) if (t.item.name && t.item.name + this.ll(t.d)[0].toFixed(5) === key) return t; return null; }
  /** All the machines of the place you are going to are there. */
  get ready() { return this.sites.every((q) => !q.out || (q.due >= q.want && q.inner.every((n) => n.t || !this.soon(n.d)))) && this.busy === 0; }
  private at: D3 = [0, 0, 1]; private low = false; private soon(d: D3) { return this.low && Math.hypot(this.at[0] - d[0], this.at[1] - d[1], this.at[2] - d[2]) * this.globe.w.R < (this.phone ? CLOSE.phone : CLOSE.desk); }
  /** buildings on their way */ private busy = 0; /** places not to throw away, and the only one to show */ private keep = new Set<string>(); only = "";
  /** Fetch a town building and put it on its plot. */
  private dress(t: Stood): Promise<void> {
    t.got = true; this.busy++; const item = t.item; return townModel(this.base, item.town!).then((g) => { if (!t.root.parent) return; t.root.add(g); const sh = shadeOf(item.town!); if (t.mat && sh) { sh.boundingSphere ??= new THREE.Sphere(new THREE.Vector3(), 60); const s = new THREE.Mesh(sh, t.mat); s.renderOrder = 4; t.root.add(s); t.shades.push(s); } }).catch(() => { t.got = false; }).finally(() => { this.busy--; });
  }
  /** Build a place ahead of time, out of sight, a piece at a time. */
  async prepare(name: string, left: () => boolean) {
    const a = this.sites.find((q) => q.s.name === name); this.keep.clear(); if (!a) return; const R = this.globe.w.R, near = this.sites.filter((q) => q.s.items[0]?.escort === undefined && Math.hypot(a.d[0] - q.d[0], a.d[1] - q.d[1], a.d[2] - q.d[2]) * R < (q.s.reach ?? 3000) * 1.6 + 1800), all: Promise<void>[] = [];
    for (const q of near) { this.keep.add(q.s.name); q.out ??= []; const end = q === a ? q.items.length : q.main; while (q.due < end) { if (!left()) return; const t = this.stand(q.s, q.d, q.items[q.due++]!); t.root.visible = false; for (const m of t.shades) m.visible = false; if (t.marks) t.marks.mesh.visible = false; q.out.push(t); if (t.item.town) all.push(this.dress(t)); await new Promise((r) => setTimeout(r, 0)); } }
    { const e = (a.s.stand[1] * Math.PI) / 180, S = this.off(a.d, Math.sin(e) * a.s.stand[0], Math.cos(e) * a.s.stand[0]); for (const n of a.inner) if (!n.t && Math.hypot(S[0] - n.d[0], S[1] - n.d[1], S[2] - n.d[2]) * R < (this.phone ? CLOSE.phone : CLOSE.desk)) { if (!left()) return; n.t = this.stand(a.s, a.d, n.item); n.t.root.visible = false; a.out!.push(n.t); await new Promise((r) => setTimeout(r, 0)); } }
    await Promise.all(all);
  }
  /** Everything standing ready at a place, seen or not. */
  roots() { return this.sites.flatMap((q) => (q.out ?? []).map((t) => t.root)); }
  private stand(site: Site, c: D3, item: Item): Stood {
    const b = new Build(); b.inside = !!item.on; b.slim = (!!item.on || !!item.roof) && device.lite; item.make?.(b); const root = b.done(this.globe.w.id), mat = item.noShade || item.on ? null : shadowMat(), shades: THREE.Mesh[] = [];
    // One shadow for the whole thing, and one of its own for any part that can leave.
    if (mat) for (const from of [root, ...root.children.filter((c) => !(c as THREE.Mesh).isMesh && c.name !== "in")]) { const ps = (from.children as THREE.Mesh[]).filter((m) => m.isMesh && !(m.material as THREE.Material).transparent).map((m) => m.geometry.attributes.position!.array as Float32Array); if (!ps.length) continue; const a = new Float32Array(ps.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of ps) { a.set(p, o); o += p.length; } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(a, 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), (item.r + (item.tall ?? 4) * 5) * 1.2); const s = new THREE.Mesh(g, mat); s.renderOrder = 4; from.add(s); shades.push(s); }
    if (item.file) void model(this.base, item.file, true).then((g) => {
      if (!root.parent) return; if (item.lie) { const box = new THREE.Box3().setFromObject(g); g.rotation.x = -Math.PI / 2; g.position.set(0, (box.max.x - box.min.x) / 2, (box.max.y - box.min.y) / 2); } root.add(g);
      if (mat) { const ms: THREE.Mesh[] = []; g.traverse((o) => { if ((o as THREE.Mesh).isMesh) ms.push(o as THREE.Mesh); }); for (const m of ms) { const s = new THREE.Mesh(m.geometry, mat); s.position.copy(m.position); s.quaternion.copy(m.quaternion); s.scale.copy(m.scale); s.frustumCulled = false; s.renderOrder = 4; m.parent!.add(s); shades.push(s); } }
    }).catch(() => {});
    this.scene.add(root); const at = this.off(c, item.at[0], item.at[1]); let marks: Stood["marks"] = null;
    if (item.way) {
      // A road laid on the ground, following every rise.
      const P = item.way, L = [0]; P.forEach((p, i) => { if (i) L.push(L[i - 1]! + Math.hypot(p[0] - P[i - 1]![0], p[1] - P[i - 1]![1])); }); const all = L[L.length - 1]!, ny = Math.ceil(all / 12), nx = 4, g = new THREE.PlaneGeometry(1, 1, nx, ny), cells: D3[] = [], u = g.attributes.uv!;
      for (let j = 0; j <= ny; j++) { const s = (j / ny) * all; let i = 1; while (i < L.length - 1 && L[i]! < s) i++; const a = P[i - 1]!, e = P[i]!, l = L[i]! - L[i - 1]!, k = (s - L[i - 1]!) / l, tx = (e[0] - a[0]) / l, tn = (e[1] - a[1]) / l; for (let q = 0; q <= nx; q++) { const w = (q / nx - 0.5) * 9; cells.push(this.off(c, a[0] + tx * k * l + tn * w, a[1] + tn * k * l - tx * w)); u.setXY(j * (nx + 1) + q, q / nx, s / 9); } }
      const mesh = new THREE.Mesh(g, roadMat()); mesh.frustumCulled = false; mesh.renderOrder = 3; this.globe.scene.add(mesh); marks = { mesh, cells };
    } else if (item.tracks || item.blast) {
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
    // What stands inside a hall stands on its floor.
    if (t.item.on) { const b = this.sites.find((q) => q.s === t.site)?.out?.find((q) => q.item.name === t.item.on && !q.item.on); if (b && b.alt > -1e8) { const f = b.item.floor; t.alt = b.alt + (f ? f[4] : 0) + (t.item.alt ?? 0); } }
  }
  private drop(t: Stood) { t.root.removeFromParent(); t.root.traverse((o) => { const g = (o as THREE.Mesh).geometry; if (g && !g.userData.keep) g.dispose(); }); t.mat?.dispose(); if (t.marks) { t.marks.mesh.removeFromParent(); t.marks.mesh.geometry.dispose(); (t.marks.mesh.material as THREE.Material).dispose(); } }
  dispose() { for (const q of this.sites) { q.out?.forEach((t) => this.drop(t)); q.out = null; q.inner.forEach((n) => { n.t = null; }); } }
}

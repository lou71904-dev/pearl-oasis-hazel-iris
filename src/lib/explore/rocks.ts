/** Loose rock: stones round the wheels, boulders further out, and the odd one as big as a house. Always the same rock in the same place. */
import * as THREE from "three";
import { type D3, type Globe, dirOf } from "./globe";
import type { Look } from "./looks";
const RAD = Math.PI / 180;
type Tier = { cell: number; reach: number; per: number; lo: number; hi: number; pow: number; mesh: THREE.InstancedMesh; shade: THREE.InstancedMesh; key: string; at: D3; hard: [number, number, number, number][] };
const rnd = (a: number, b: number, k: number) => { const s = Math.sin(a * 127.1 + b * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };

/** A lump of rock. Slabs lie flat, shards stand up, cobbles are worn round. */
const lump = (shape: Look["rocks"]["shape"], detail: number, seed: number) => {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position!, v = new THREE.Vector3(), cuts: THREE.Vector4[] = [];
  for (let i = 0; i < (shape === "cobble" ? 0 : 11); i++) { const a = rnd(seed, i, 1) * 6.283, z = rnd(seed, i, 2) * 2 - 1, r = Math.sqrt(1 - z * z); cuts.push(new THREE.Vector4(r * Math.cos(a), z, r * Math.sin(a), 0.58 + 0.3 * rnd(seed, i, 3))); }
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const n = Math.sin(v.x * 3.1 + seed) * Math.cos(v.y * 2.7 + seed * 2) * Math.sin(v.z * 3.3 + 1); v.multiplyScalar(1 + n * (shape === "cobble" ? 0.16 : 0.12));
    // Broken faces: slice bits off a ball.
    for (const c of cuts) { const d = v.x * c.x + v.y * c.y + v.z * c.z - c.w; if (d > 0) { v.x -= c.x * d * 0.96; v.y -= c.y * d * 0.96; v.z -= c.z * d * 0.96; } }
    if (shape === "slab") { v.y *= 0.36; v.x *= 1.2; } else if (shape === "shard") { const t = Math.max(0, v.y); v.x *= 0.62 * (1 - t * 0.75); v.z *= 0.62 * (1 - t * 0.75); v.y *= 1.5; } else if (shape === "cobble") v.y *= 0.62; else v.y *= 0.8;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return g;
};
export class Rocks {
  readonly group = new THREE.Group();
  /** Where you set down: kept clear of anything you could hit. */ free: D3 | null = null;
  /** False where something is standing. */ keep: ((d: D3, r: number) => boolean) | null = null;
  private tiers: Tier[];
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler();
  constructor(private globe: Globe, phone: boolean) {
    const k = globe.how.rocks, many = k.n * (phone ? 0.6 : 1), A = globe.air, col = (c: readonly number[]) => new THREE.Vector3(...c.map((v) => (v / 255) ** 2.2));
    const U = { uC: { value: col(k.col) }, uD: { value: col(globe.how.near) }, uCrag: { value: null as THREE.Texture | null }, uSunC: { value: new THREE.Vector3(1, 1, 1) }, uFill: { value: new THREE.Vector3() }, uFar: { value: 100 }, uSun: A.uSun!, uUp: A.uCamUp!, uIce: { value: k.shape === "shard" ? 1 : 0 } };
    this.U = U;
    const mk = (cell: number, reach: number, per: number, lo: number, hi: number, pow: number, detail: number, seed: number): Tier => {
      const max = Math.ceil((reach * 2 + 1) ** 2 * per), mat = new THREE.ShaderMaterial({
        uniforms: { ...U, uFar: { value: cell * reach } },
        vertexShader: "uniform float uFar; varying vec3 vN, vO, vW; varying float vR; void main(){ vec4 c = modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.); float s = 1. - smoothstep(uFar * .72, uFar * .98, length(c.xyz)); vO = position; vR = fract(instanceMatrix[3].x * 7.31 + instanceMatrix[3].z * 3.17); vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal); vec4 w = modelMatrix * instanceMatrix * vec4(position * s, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
        fragmentShader: `precision highp float; varying vec3 vN, vO, vW; varying float vR; uniform vec3 uC, uD, uSun, uUp, uSunC, uFill; uniform float uIce; uniform sampler2D uCrag;
          void main(){ vec3 n = normalize(vN), f = normalize(cross(dFdx(vW), dFdy(vW))); if (dot(f, n) < 0.) f = -f; n = normalize(mix(n, f, .55)); vec3 a = abs(normalize(vO)); vec4 t = a.y > a.x && a.y > a.z ? texture2D(uCrag, vO.xz * .35 + vR) : a.x > a.z ? texture2D(uCrag, vO.yz * .35 + vR) : texture2D(uCrag, vO.xy * .35 + vR);
          vec3 q = vec3(t.r - .5, (t.g - .5) * .5, t.g - .5) * 1.1; n = normalize(n + q - n * dot(q, n)); float u = dot(n, uUp), l = max(dot(n, uSun), 0.);
          vec3 c = uC * (.78 + vR * .44) * (1. + (t.b - .5) * 1.1); c = mix(c, uD, smoothstep(.45, .95, u) * .5 * (1. - uIce)); c = mix(uD * .8, c, smoothstep(-.55, .0, vO.y));
          c /= 1. + .95 * c; vec3 V = normalize(-vW); float ao = .45 + .55 * smoothstep(-.7, .5, vO.y); vec3 o = c * (uSunC * l * 1.9 + uFill * (.5 + .5 * u) + .035) * ao; o += uIce * (uSunC * pow(max(dot(n, normalize(uSun + V)), 0.), 60.) * .7 + vec3(.05, .10, .16) * pow(1. - max(dot(n, V), 0.), 2.) * (l + .3));
          o *= .92; o = (o * (2.51 * o + .03)) / (o * (2.43 * o + .59) + .14); gl_FragColor = vec4(pow(clamp(o, 0., 1.), vec3(1. / 2.2)), 1.); }` });
      const mesh = new THREE.InstancedMesh(lump(k.shape, detail, seed), mat, max); mesh.frustumCulled = false; mesh.count = 0;
      const shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, uniforms: { uSun: A.uSun!, uFar: { value: cell * reach }, uO: { value: 0.6 } },
        vertexShader: "uniform vec3 uSun; uniform float uFar; varying vec2 u; varying float k; void main(){ mat4 M = modelMatrix * instanceMatrix; vec3 c = M[3].xyz, up = normalize(M[1].xyz); float s = length(M[1].xyz), el = max(dot(uSun, up), .02), run = min(sqrt(1. - el * el) / el, 4.5) * .9; vec3 a = normalize(-uSun + up * dot(uSun, up) + 1e-5), b = cross(up, a); k = (1. - smoothstep(uFar * .6, uFar * .9, length(c))) * smoothstep(.0, .08, dot(uSun, up)); u = position.xy; vec3 p = c + up * (.03 + s * .04) + a * s * (position.x * (1.15 + run * .5) + run * .5) + b * s * position.y * 1.12; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }",
        fragmentShader: "varying vec2 u; varying float k; uniform float uO; void main(){ float d = length(u); gl_FragColor = vec4(.02, .015, .02, uO * k * smoothstep(1., .45, d)); }" }), max);
      shade.frustumCulled = false; shade.count = 0; shade.renderOrder = 4; mesh.renderOrder = -1; this.group.add(mesh, shade);
      return { cell, reach, per, lo, hi, pow, mesh, shade, key: "", at: [0, 0, 0], hard: [] };
    };
    this.tiers = [mk(4.5, 9, 2.4 * many, 0.03, 0.26, 3, 1, 3), mk(24, 9, 1.5 * many, 0.16, 1.5, 4, 2, 7), mk(110, 8, 0.8 * many, 0.8, k.shape === "slab" ? 4 : 7, 5, 3, 13)];
    globe.scene.add(this.group);
  }
  private U: Record<string, THREE.IUniform>;
  /** `d` is where you are, `cam` where the camera is. */
  update(d: D3, cam: D3, show: boolean, crag: THREE.Texture, day: number) {
    this.group.visible = show; if (!show) return;
    const R = this.globe.w.R, lon = Math.atan2(d[0], d[2]) / RAD, lat = Math.asin(d[1]) / RAD, A = this.globe.air, U = this.U, H = A.uHk!.value as number, B = A.uBeta!.value as THREE.Vector3, C = A.uAirCol!.value as THREE.Vector3, el = (A.uSun!.value as THREE.Vector3).dot(A.uCamUp!.value as THREE.Vector3);
    U.uCrag!.value = crag; const s = U.uSunC!.value as THREE.Vector3, f = U.uFill!.value as THREE.Vector3; if (H > 0) { s.copy(B).multiplyScalar((-H * 0.7) / Math.max(el + 0.12, 0.05)); s.set(Math.exp(s.x), Math.exp(s.y), Math.exp(s.z)); f.copy(B).multiply(C).multiplyScalar(H * 0.55 * day).addScaledVector(C, 0.05 * day); } else { s.set(1, 1, 1); f.setScalar(0.05 * day + 0.01); } s.multiplyScalar(day);
    for (const t of this.tiers) {
      const q = t.cell / R / RAD, cy = Math.round(lat / q), cx = Math.round((lon * Math.max(0.02, Math.cos(cy * q * RAD))) / q), key = `${cx},${cy},${this.globe.fine(lon, lat)}`; (t.shade.material as THREE.ShaderMaterial).uniforms.uO!.value = H > 0 ? 0.5 : 0.82;
      if (key !== t.key) this.lay(t, cx, cy, q, d, key);
      for (const m of [t.mesh, t.shade]) m.position.set(t.at[0] - cam[0], t.at[1] - cam[1], t.at[2] - cam[2]);
    }
  }
  private lay(t: Tier, cx: number, cy: number, q: number, d: D3, key: string) {
    t.key = key; t.hard = []; const R = this.globe.w.R, at = (t.at = [d[0] * R, d[1] * R, d[2] * R] as D3), max = t.mesh.instanceMatrix.count, up = new THREE.Vector3(), y = new THREE.Vector3(0, 1, 0), tilt = new THREE.Quaternion(), P = new THREE.Vector3(), Sz = new THREE.Vector3(); let n = 0;
    for (let j = -t.reach; j <= t.reach; j++) { const b = cy + j, c = Math.max(0.02, Math.cos(b * q * RAD)), mid = Math.round((cx * c) / Math.max(0.02, Math.cos(cy * q * RAD)));
      for (let i = -t.reach; i <= t.reach; i++) for (let k = 0; k < Math.ceil(t.per) && n < max; k++) {
        const a = mid + i, r = (o: number) => rnd(a, b, o + k * 20 + t.cell); if (r(1) > t.per / Math.ceil(t.per) || i * i + j * j > t.reach * t.reach) continue;
        // They gather in patches, as they do.
        if (r(2) > 0.35 + 0.65 * rnd(Math.floor(a / 3), Math.floor(b / 3), t.cell)) continue;
        const la = (b + r(5) - 0.5) * q, lo = ((a + r(6) - 0.5) * q) / c, s = t.lo + (t.hi - t.lo) * r(7) ** t.pow, e = dirOf(lo, la); if (this.globe.sea(lo, la)) continue; if (s > 0.12 && this.free && Math.hypot(e[0] - this.free[0], e[1] - this.free[1], e[2] - this.free[2]) * R < 4 + s * 2.5) continue; if (this.keep && !this.keep(e, s)) continue; const h = R + this.globe.surface(lo, la);
        up.set(...e); tilt.setFromUnitVectors(y, up); this.q.setFromEuler(this.e.set((r(8) - 0.5) * 0.7, r(9) * 6.28, (r(10) - 0.5) * 0.7)).premultiply(tilt);
        P.set(e[0] * (h + s * 0.12) - at[0], e[1] * (h + s * 0.12) - at[1], e[2] * (h + s * 0.12) - at[2]); Sz.set(s * (0.8 + r(11) * 0.5), s * (0.75 + r(12) * 0.5), s * (0.8 + r(13) * 0.5)); t.mesh.setMatrixAt(n, this.m.compose(P, this.q, Sz));
        P.addScaledVector(up, -s * 0.12); t.shade.setMatrixAt(n, this.m.compose(P, tilt, Sz.setScalar(s))); n++; if (s > 0.5) t.hard.push([e[0], e[1], e[2], s]);
      } }
    for (const m of [t.mesh, t.shade]) { m.count = n; m.instanceMatrix.needsUpdate = true; }
  }
  /** Bump into the big ones. Gives back where you end up, or null when nothing is in the way. */
  hit(d: D3, high: number): D3 | null {
    const R = this.globe.w.R; for (const t of this.tiers) for (const r of t.hard) { if (high > r[3] * 0.7) continue; const x = (d[0] - r[0]) * R, y = (d[1] - r[1]) * R, z = (d[2] - r[2]) * R, l = Math.hypot(x, y, z), g = r[3] * 0.92 + 0.95; if (l < g && l > 1e-3) { const k = g / l / R, o: D3 = [r[0] + x * k, r[1] + y * k, r[2] + z * k], m = Math.hypot(...o); return [o[0] / m, o[1] / m, o[2] / m]; } }
    return null;
  }
  dispose() { this.group.removeFromParent(); for (const t of this.tiers) for (const m of [t.mesh, t.shade]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); } }
}

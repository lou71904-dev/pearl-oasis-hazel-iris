// Ship construction kit. Units: metres-ish model space, nose at -Z, up +Y, about 2.06 long.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";

/** Detail level: 1 for the hero, lower for phones and rivals. */
export const Q = { k: 1 };
const q = (n, lo = 5) => Math.max(lo, Math.round(n * Q.k));
export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, u) => a + (b - a) * u;
export const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };

/** Monotone curve through [z, value] keys: no overshoot, so hulls never bulge where nobody asked. */
export function curve(keys) {
  const n = keys.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  return (z) => {
    if (z <= keys[0][0]) return keys[0][1];
    if (z >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0; while (z > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0], u = (z - keys[i][0]) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * keys[i][1] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * keys[i + 1][1] + (u3 - u2) * h * m[i + 1];
  };
}

/* Cross-section shapes: angle from the top (0), clockwise seen from behind, to a point on a unit outline. */
export const round = (n = 2) => (a) => { const s = Math.sin(a), c = Math.cos(a); return [Math.sign(s) * Math.abs(s) ** (2 / n), Math.sign(c) * Math.abs(c) ** (2 / n)]; };
/** n-sided plate section with softened corners. */
export const plates = (n, soft = 0.12, turn = 0) => (a) => {
  const w = TAU / n, b = (((a + turn) % w) + w) % w - w / 2;
  const r = Math.cos(w / 2) / Math.cos(b);
  const k = mix(r, 0.5 * (1 + Math.cos(w / 2)), soft * smooth(w * 0.33, w * 0.5, Math.abs(b)) * 2);
  return [Math.sin(a) * k, Math.cos(a) * k];
};

export function grid(nu, nv, f, uvf, { flip = false, loop = false } = {}) {
  const pos = [], uv = [], idx = [], row = nu + 1;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { pos.push(...f(i / nu, j / nv)); uv.push(...(uvf ? uvf(i / nu, j / nv) : [i / nu, j / nv])); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * row + i, q = flip ? [a, a + 1, a + row, a + 1, a + row + 1, a + row] : [a, a + row, a + 1, a + 1, a + row, a + row + 1];
    for (let t = 0; t < 6; t += 3) {
      const p = [q[t], q[t + 1], q[t + 2]].map((k) => new T.Vector3(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]));
      if (p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])).lengthSq() > 1e-16) idx.push(q[t], q[t + 1], q[t + 2]);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals();
  const N = g.getAttribute("normal"), v = new T.Vector3(), w = new T.Vector3();
  if (loop) for (let j = 0; j <= nv; j++) { const a = j * row, b = a + nu; v.fromBufferAttribute(N, a).add(w.fromBufferAttribute(N, b)).normalize(); N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z); }
  return g;
}

export class Ship {
  constructor(id) { this.id = id; this.parts = {}; this.mats = {}; this.empties = {}; }
  mat(name, color, rough = 0.4, metal = 0, extra = {}) { this.mats[name] = new T.MeshStandardMaterial({ name, color, roughness: rough, metalness: metal, ...extra }); return this; }
  add(mat, g, { at, rot, scale, mirror = false } = {}) {
    const m = new T.Matrix4().compose(new T.Vector3(...(at ?? [0, 0, 0])), new T.Quaternion().setFromEuler(new T.Euler(...(rot ?? [0, 0, 0]))), new T.Vector3(...(scale ?? [1, 1, 1])));
    g = g.clone().applyMatrix4(m);
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
    if (!g.getAttribute("uv")) g.setAttribute("uv", new T.BufferAttribute(new Float32Array(g.getAttribute("position").count * 2), 2));
    if (!g.index) g.setIndex([...Array(g.getAttribute("position").count).keys()]);
    (this.parts[mat] ??= []).push(g);
    if (mirror) {
      const h = g.clone(); h.applyMatrix4(new T.Matrix4().makeScale(-1, 1, 1));
      const ix = h.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; }
      this.parts[mat].push(h);
    }
    return this;
  }
  empty(name, p) { this.empties[name] = p; return this; }
  thrusters(o) { for (const [k, p] of Object.entries(o)) this.empty("thruster" + k, p); return this; }

  /** Main hull. keys: [z, halfWidth, up, down, centreY]. cockpit: {z, len, wide, floor}. */
  hull(o) {
    const ch = [1, 2, 3, 4].map((c) => curve(o.keys.map((k) => [k[0], k[c] ?? 0])));
    const z0 = o.keys[0][0], z1 = o.keys.at(-1)[0], shape = o.shape ?? round();
    const sh = typeof shape === "function" && shape.length === 1 ? () => shape : shape; // shape may vary with z
    const P = (a, z) => { const s = sh(z)(a), up = s[1] > 0 ? ch[1](z) : ch[2](z); return [ch[0](z) * s[0], ch[3](z) + up * s[1], z]; };
    const C = o.cockpit;
    const half = (z) => { if (!C) return 0; const u = Math.abs(z - C.z) / C.len; return u >= 1 ? 0 : C.wide * (1 - u ** (C.square ?? 2.6)) ** (1 / (C.square ?? 2.6)); };
    const open = (z) => { const w = half(z); if (w <= 0) return 0; let lo = 0, hi = Math.PI / 2; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (P(m, z)[0] < w) lo = m; else hi = m; } return lo; };
    // Rows: even along the hull, extra ones round the ends of the cockpit where the rim curves fast.
    const zs = new Set(); const rows = q(o.rows ?? 60, 24);
    for (let i = 0; i <= rows; i++) { const u = i / rows; zs.add(z0 + (z1 - z0) * u); }
    for (const k of o.keys) zs.add(k[0]);
    for (let i = 1; i <= 8; i++) { const u = 1 - Math.cos((i / 8) * Math.PI / 2); zs.add(z0 + 0.09 * u); }
    if (C) for (let i = 0; i <= q(24, 14); i++) zs.add(C.z - C.len * Math.cos((i / q(24, 14)) * Math.PI));
    const Z = [...zs].sort((a, b) => a - b).filter((z, i, l) => !i || z - l[i - 1] > 1e-4), nv = Z.length - 1, nu = o.around ? (Q.k < 1 ? o.around / 2 : o.around) : q(60, 24);
    const at = (u, v) => { const z = Z[Math.round(v * nv)], q = open(z); return [mix(q, TAU - q, u), z]; };
    const g = grid(nu, nv, (u, v) => P(...at(u, v)), (u, v) => { const [a, z] = at(u, v); return [(z - z0) / (z1 - z0), a / TAU]; }, { flip: false });
    // Soften the seam along the top, where the first and last columns meet.
    const N = g.getAttribute("normal"), row = nu + 1;
    for (let j = 0; j <= nv; j++) if (open(Z[j]) === 0) { const a = j * row, b = a + nu; const v = new T.Vector3().fromBufferAttribute(N, a).add(new T.Vector3().fromBufferAttribute(N, b)).normalize(); N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z); }
    this.add(o.mat ?? "paint", g);
    this.P = P; this.zr = [z0, z1]; this.dims = ch; this.open = open;
    if (C) {
      const M = q(60, 28), rim = Array.from({ length: M + 1 }, (_, i) => { const f = (i / M) * TAU, z = C.z - C.len * Math.cos(f), q = open(z), p = P(q, z); return new T.Vector3((f <= Math.PI ? 1 : -1) * Math.abs(p[0]), p[1], z); });
      this.rim = rim;
      const floor = (p) => Math.max(C.floor, ch[3](p.z) - ch[2](p.z) * 0.8);
      this.add("seat", grid(M, 7, (u, v) => { const p = rim[Math.round(u * M)], k = v, sh2 = 1 - 0.16 * smooth(0, 1, k); return [p.x * sh2, mix(p.y, floor(p), 1 - (1 - k) ** 1.7), C.z + (p.z - C.z) * sh2]; }, null, { flip: false, loop: true }));
      this.add("seat", grid(M, 3, (u, v) => { const p = rim[Math.round(u * M)], k = 0.84 * (1 - v); return [p.x * k, floor({ z: C.z + (p.z - C.z) * k }), C.z + (p.z - C.z) * k]; }, null, { flip: false, loop: true }));
      this.add("pad", tubeAlong(rim, C.pad ?? 0.021, 10, true));
      this.add(C.trim ?? "trim", tubeAlong(rim.map((p) => { const d = p.clone().sub(new T.Vector3(0, p.y, C.z)).normalize(); return p.clone().addScaledVector(d, (C.pad ?? 0.021) * 1.25).add(new T.Vector3(0, -0.006, 0)); }), 0.0075, 6, true));
    }
    return this;
  }
  /** Ring following the hull at z, standing off by `lift`. wide is its length along z. */
  band(mat, z, wide, lift = 0.012, { from = 0, to = TAU, seg = q(60, 24) } = {}) {
    const prof = [[-wide / 2, -0.01], [-wide / 2, lift * 0.7], [-wide / 2 + lift * 0.4, lift], [wide / 2 - lift * 0.4, lift], [wide / 2, lift * 0.7], [wide / 2, -0.01]];
    const q = this.open(z), a0 = Math.max(from, q), a1 = Math.min(to, TAU - q);
    return this.add(mat, hard(grid(seg, prof.length - 1, (u, v) => { const [dz, r] = prof[Math.round(v * (prof.length - 1))]; return this.off(mix(a0, a1, u), z + dz, r); })));
  }
  /** Strip running along the hull at angle a (radians from the top), between two stations. */
  rail(mat, a, za, zb, wide = 0.03, lift = 0.012, { mirror = true, seg = q(32, 14) } = {}) {
    const af = typeof a === "function" ? a : () => a;
    const prof = [[-1, -0.01], [-1, 0.6], [-0.7, 1], [0.7, 1], [1, 0.6], [1, -0.01]];
    return this.add(mat, hard(grid(prof.length - 1, seg, (u, v) => { const [s, r] = prof[Math.round(u * (prof.length - 1))], z = mix(za, zb, v), end = Math.sqrt(clamp(Math.min(v, 1 - v) * 14)); const rad = Math.max(0.05, this.dims[0](z)); return this.off(af(z) + (s * wide * end) / 2 / rad, z, r < 0 ? r : r * lift * end); })), { mirror });
  }
  /** Point on the hull pushed out along its normal. */
  off(a, z, r) { const p = this.P(a, z), n = this.normal(a, z); return [p[0] + n.x * r, p[1] + n.y * r, p[2] + n.z * r]; }
  normal(a, z) { const e = 0.004, v = (q) => new T.Vector3(...q), da = v(this.P(a + e, z)).sub(v(this.P(a - e, z))), zz = [Math.max(this.zr[0], z - e), Math.min(this.zr[1], z + e)], dz = v(this.P(a, zz[1])).sub(v(this.P(a, zz[0]))); return da.cross(dz).normalize().multiplyScalar(-1).multiplyScalar(this.nsign ?? this.fixSign(a, z)); }
  fixSign() { const p = new T.Vector3(...this.P(Math.PI / 2, 0)), c = this.dims[3](0); this.nsign = 1; const n = this.normal(Math.PI / 2, 0); this.nsign = n.dot(p.setY(p.y - c)) > 0 ? 1 : -1; return this.nsign; }
  /** Place a part built around +Z-out on the hull surface. */
  stick(mat, g, a, z, { lift = 0, spin = 0, mirror = false, scale = [1, 1, 1] } = {}) {
    const n = this.normal(a, z), p = new T.Vector3(...this.off(a, z, lift)), fwd = new T.Vector3(0, 0, -1), x = new T.Vector3().crossVectors(fwd, n).normalize(), y = new T.Vector3().crossVectors(n, x);
    const m = new T.Matrix4().makeBasis(x, y, n).multiply(new T.Matrix4().makeRotationZ(spin)).multiply(new T.Matrix4().makeScale(...scale)).setPosition(p);
    return this.add(mat, g.clone().applyMatrix4(m), { mirror });
  }
  bolts(mat, z, n, { r = 0.0085, from = 0, to = TAU, lift = 0 } = {}) { if (Q.k < 1) return this; const g = new T.SphereGeometry(r, 6, 3, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2); for (let i = 0; i < n; i++) { const a = mix(from, to, (i + 0.5) / n), q = this.open(z); if (a > q + 0.05 && a < TAU - q - 0.05) this.stick(mat, g, a, z, { lift, scale: [1, 1, 0.6] }); } return this; }
  /** Rocket bell with ribs and a hot throat. Opens toward +Z at p. */
  bell(p, r, { mat = "metal", len = 0.2, mirror = false, ring = "trim" } = {}) {
    const o = { at: p, mirror };
    this.add(mat, lathe([[r * 0.5, -len], [r * 0.62, -len * 0.9], [r * 0.58, -len * 0.7], [r * 0.74, -len * 0.42], [r * 0.92, -len * 0.16], [r, 0], [r * 1.03, 0.004], [r * 1.0, 0.01], [r * 0.93, 0.004], [r * 0.82, -len * 0.18], [r * 0.6, -len * 0.42], [r * 0.4, -len * 0.55]], 36), o);
    this.add("hot", lathe([[r * 0.62, -len * 0.4], [r * 0.34, -len * 0.5], [0.0005, -len * 0.44]], 28), o);
    this.add(ring, new T.TorusGeometry(r * 0.985, r * 0.06, q(8, 4), q(32, 14)), o);
    for (const k of [0.34, 0.56]) this.add(ring, new T.TorusGeometry(r * (k < 0.5 ? 0.82 : 0.69), r * 0.035, q(6, 3), q(28, 12)), { at: [p[0], p[1], p[2] - len * k], mirror });
    if (Q.k === 1) for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; this.add("dark", new T.CylinderGeometry(r * 0.028, r * 0.028, len * 0.4, 5).rotateX(Math.PI / 2), { at: [p[0] + Math.cos(a) * r * 0.69, p[1] + Math.sin(a) * r * 0.69, p[2] - len * 0.62], mirror }); }
    return this;
  }
  /** Aerofoil from root to tip. chord runs along z. up = thickness direction is worked out from the span. */
  wing(mat, root, tip, cr, ct, { thick = 0.09, mirror = true, bow = [0, 0, 0], tipMat = null, tipAt = 0.72, edge = null, rows = q(12, 6) } = {}) {
    const R = new T.Vector3(...root), Q = new T.Vector3(...tip), B = new T.Vector3(...bow);
    const F = q(26, 12), foil = Array.from({ length: F + 1 }, (_, i) => { const s = (i / F) * TAU, x = 0.5 - 0.5 * Math.cos(s); return [x, (s < Math.PI ? 1 : -1) * 5 * thick * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4)]; });
    const at = (v) => R.clone().lerp(Q, v).addScaledVector(B, 4 * v * (1 - v)), chord = (v) => mix(cr, ct, v) * (v > 0.93 ? Math.sqrt(clamp(1 - ((v - 0.93) / 0.07) ** 2 * 0.86)) : 1);
    const sect = (v, i, grow = 1) => { const e = 0.01, d = at(Math.min(1, v + e)).sub(at(Math.max(0, v - e))).setZ(0).normalize(), n = new T.Vector3(-d.y, d.x, 0), c = chord(v), [x, y] = foil[i], p = at(v); return p.addScaledVector(n, y * c * grow * (1 - 0.35 * v)).add(new T.Vector3(0, 0, (x - 0.5) * c * (grow > 1 ? 1.03 : 1))).toArray(); };
    const vv = Array.from({ length: rows + 1 }, (_, j) => 1 - (1 - j / rows) ** 1.35), flip = Q.x < R.x;
    const cut = tipMat ? tipAt : 1.01;
    const make = (a, b) => grid(F, rows, (u, v) => sect(mix(a, b, vv[Math.round(v * rows)]), Math.round(u * F)), null, { flip: !flip, loop: false });
    this.add(mat, make(0, Math.min(1, cut)), { mirror });
    if (tipMat) this.add(tipMat, make(cut, 1), { mirror });
    if (edge) this.add(edge, tubeAlong(Array.from({ length: 13 }, (_, j) => new T.Vector3(...sect((j / 12) * 0.97, 0))), 0.0075, 6), { mirror });
    return this;
  }
  /** Glass wrap in front of the cockpit. */
  screen(C, { high = 0.12, from = 0.62, lean = 0.5 } = {}) {
    const n = 24, pts = []; for (let i = 0; i <= n; i++) { const f = mix(-from, from, i / n) * Math.PI / 2 * 1.1, z = C.z - C.len * Math.cos(f) * 1.0, w = C.wide * Math.sign(Math.sin(f)) * Math.abs(Math.sin(f)) ** (2 / 2.6); const a = Math.atan2(w, 1), p = this.P(0, z); void a; let lo = 0, hi = Math.PI / 2; for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2; if (this.P(m, z)[0] < Math.abs(w)) lo = m; else hi = m; } p[1] = this.P(lo, z)[1]; pts.push(new T.Vector3(w, p[1], z)); }
    const top = pts.map((p, i) => { const k = Math.sin((i / n) * Math.PI) ** 0.6; return p.clone().add(new T.Vector3(-p.x * 0.18 * k, high * k, high * lean * k)); });
    this.add("glass", grid(n, 6, (u, v) => { const i = Math.round(u * n), p = pts[i].clone().lerp(top[i], v); p.z -= Math.sin(v * Math.PI) * 0.012; return p.toArray(); }));
    this.add("trim", tubeAlong(top, 0.006, 6));
    return this;
  }
  yoke(seat, { mat = "metal" } = {}) {
    const y = seat[1] + 0.1, z = seat[2] - 0.395;
    this.add(mat, tubeAlong([[0, y - 0.16, z - 0.03], [0, y - 0.05, z - 0.02], [0, y, z]].map((p) => new T.Vector3(...p)), 0.014, 8));
    this.add(mat, tubeAlong([[-0.15, y + 0.02, z + 0.02], [-0.08, y, z], [0, y - 0.004, z - 0.006], [0.08, y, z], [0.15, y + 0.02, z + 0.02]].map((p) => new T.Vector3(...p)), 0.011, 8));
    this.add("pad", new T.CapsuleGeometry(0.018, 0.06, 4, 10).rotateZ(Math.PI / 2 - 0.2), { at: [0.14, y + 0.017, z + 0.018], mirror: true });
    this.empty("gripL", [-0.14, y, z]).empty("gripR", [0.14, y, z]).empty("riderSeat", seat);
    return this;
  }

  /** Paint job. draw(p) gets a painter working in hull space: z along the ship, angle in degrees from the top. */
  paint(base, draw, { rough = 0.28, metal = 0, W = Q.k < 1 ? 512 : 1024, H = W } = {}) {
    const cv = () => { const c = document.createElement("canvas"); c.width = W; c.height = H; return c.getContext("2d"); };
    const col = cv(), hgt = cv(), orm = cv();
    col.fillStyle = base; col.fillRect(0, 0, W, H); hgt.fillStyle = "#808080"; hgt.fillRect(0, 0, W, H);
    const G = (r, m) => `rgb(255,${Math.round(r * 255)},${Math.round(m * 255)})`;
    orm.fillStyle = G(rough, metal); orm.fillRect(0, 0, W, H); const px = W / 1024;
    const [z0, z1] = this.zr, X = (z) => ((z - z0) / (z1 - z0)) * W, Y = (d) => (d / 360) * H; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const spans = (d0, d1) => (d0 < 0 ? [[d0 + 360, 360], [0, d1]] : [[d0, d1]]);
    const p = {
      col, hgt, orm, X, Y, W, H, rnd,
      /** Filled block. Mirrored to the other side unless told not to. */
      block: (za, zb, d0, d1, c, { mirror = true, r, m } = {}) => { for (const [a, b] of [...spans(d0, d1), ...(mirror ? [[360 - d1, 360 - d0]] : [])]) { if (c) { col.fillStyle = c; col.fillRect(X(za), Y(a), X(zb) - X(za), Y(b) - Y(a)); } if (r !== undefined) { orm.fillStyle = G(r, m ?? metal); orm.fillRect(X(za), Y(a), X(zb) - X(za), Y(b) - Y(a)); } } },
      /** Freeform shape from [z, degrees] points. */
      shape: (pts, c, { mirror = true, r, m } = {}) => { for (const s of mirror ? [1, -1] : [1]) for (const [g, f] of [[col, c], ...(r !== undefined ? [[orm, G(r, m ?? metal)]] : [])]) for (const wrap of [0, 360]) { g.fillStyle = f; g.beginPath(); pts.forEach(([z, d], i) => { const y = Y(s > 0 ? d + (wrap ? (d < 0 ? 360 : 0) : 0) : 360 - d - (wrap && d < 0 ? 360 : 0)); i ? g.lineTo(X(z), y) : g.moveTo(X(z), y); }); g.fill(); } },
      ring: (z, { w = 3, dark = 0.45 } = {}) => { w *= px; col.fillStyle = `rgba(0,0,0,${dark})`; col.fillRect(X(z) - w / 2, 0, w, H); hgt.fillStyle = "#303030"; hgt.fillRect(X(z) - w / 2, 0, w, H); },
      line: (za, zb, d, { w = 3, dark = 0.45, mirror = true } = {}) => { w *= px; for (const a of mirror ? [d, 360 - d] : [d]) { col.fillStyle = `rgba(0,0,0,${dark})`; col.fillRect(X(za), Y(a) - w / 2, X(zb) - X(za), w); hgt.fillStyle = "#303030"; hgt.fillRect(X(za), Y(a) - w / 2, X(zb) - X(za), w); } },
      rivets: (za, zb, da, db, n) => { if (px < 1) return; for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, x = X(mix(za, zb, u)); for (const d of [mix(da, db, u), 360 - mix(da, db, u)]) { const y = Y(d); hgt.fillStyle = "#e8e8e8"; hgt.beginPath(); hgt.ellipse(x, y, 3.2, 3.2, 0, 0, TAU); hgt.fill(); col.fillStyle = "rgba(0,0,0,.22)"; col.beginPath(); col.ellipse(x + 1, y + 1, 3, 3, 0, 0, TAU); col.fill(); } } },
      hatch: (z, d, lz, ld) => { for (const a of [d, 360 - d]) { const x = X(z), y = Y(a), w = X(z + lz) - x, h = Y(ld); col.strokeStyle = "rgba(0,0,0,.4)"; col.lineWidth = 2.5; col.beginPath(); col.roundRect(x, y - h / 2, w, h, 9); col.stroke(); hgt.strokeStyle = "#383838"; hgt.lineWidth = 3; hgt.beginPath(); hgt.roundRect(x, y - h / 2, w, h, 9); hgt.stroke(); for (const [i, j] of [[8, 8], [w - 8, 8], [8, h - 8], [w - 8, h - 8]]) { hgt.fillStyle = "#eee"; hgt.beginPath(); hgt.arc(x + i, y - h / 2 + j, 2.6, 0, TAU); hgt.fill(); } } },
      /** Draw flat art on both flanks so it reads the right way round. size in model units; draw(ctx) in a -1..1 box, y down. */
      decal: (z, d, size, art, { sides = [1, -1], spin = 0, on = [col] } = {}) => { for (const s of sides) { const a = ((s > 0 ? d : 360 - d) * Math.PI) / 180, e = 0.01, q0 = new T.Vector3(...this.P(a - e, z)), q1 = new T.Vector3(...this.P(a + e, z)); const perRad = q0.distanceTo(q1) / (2 * e), sx = (size / (z1 - z0)) * W, sy = ((size / perRad) / TAU) * H; for (const g of on) { g.save(); g.translate(X(z), Y((a * 180) / Math.PI)); if (s > 0) g.scale(-sx, sy); else g.scale(sx, -sy); g.rotate(spin); art(g); g.restore(); } } },
      /** Stamp on the top deck, read from behind the ship. */
      deck: (z, size, art) => { const e = 0.01, perRad = new T.Vector3(...this.P(e, z)).distanceTo(new T.Vector3(...this.P(-e, z))) / (2 * e), sx = (size / (z1 - z0)) * W, sy = ((size / perRad) / TAU) * H; for (const y of [0, H]) { col.save(); col.translate(X(z), y); col.transform(0, sy, sx, 0, 0, 0); art(col); col.restore(); } },
      number: (n, c, edge) => (g) => { g.font = "900 1.7px 'Arial Black', 'DejaVu Sans', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round"; if (edge) { g.strokeStyle = edge; g.lineWidth = 0.34; g.strokeText(n, 0, 0.08); } g.fillStyle = c; g.fillText(n, 0, 0.08); },
    };
    draw(p);
    // Wear: fine scratches, chipped paint toward the nose, soot toward the engines, grime underneath.
    for (let i = 0; i < 260; i++) { const x = rnd() * W, y = rnd() * H, l = 6 + rnd() * 46; col.strokeStyle = `rgba(${rnd() < 0.5 ? "255,255,255" : "0,0,0"},${0.03 + rnd() * 0.07})`; col.lineWidth = 0.6 + rnd(); col.beginPath(); col.moveTo(x, y); col.lineTo(x + l, y + (rnd() - 0.5) * 5); col.stroke(); orm.strokeStyle = G(clamp(rough + 0.25), metal); orm.globalAlpha = 0.35; orm.lineWidth = 1; orm.beginPath(); orm.moveTo(x, y); orm.lineTo(x + l, y); orm.stroke(); orm.globalAlpha = 1; }
    for (let i = 0; i < 90; i++) { const x = rnd() ** 2.4 * W * 0.4, y = rnd() * H, s = 1 + rnd() * 2.6; col.fillStyle = `rgba(70,68,66,${0.25 + rnd() * 0.4})`; col.beginPath(); col.ellipse(x, y, s * 1.7, s, 0, 0, TAU); col.fill(); }
    let gr = col.createLinearGradient(W * 0.8, 0, W, 0); gr.addColorStop(0, "rgba(20,14,10,0)"); gr.addColorStop(1, "rgba(20,14,10,.42)"); col.fillStyle = gr; col.fillRect(W * 0.8, 0, W * 0.2, H);
    gr = col.createLinearGradient(0, H * 0.34, 0, H * 0.66); gr.addColorStop(0, "rgba(16,12,10,0)"); gr.addColorStop(0.5, "rgba(16,12,10,.32)"); gr.addColorStop(1, "rgba(16,12,10,0)"); col.fillStyle = gr; col.fillRect(0, H * 0.34, W, H * 0.32);
    for (let i = 0; i < 2600; i++) { const x = rnd() * W, y = rnd() * H, s = 4 + rnd() * 26, k = rnd() < 0.5 ? 255 : 0; orm.globalAlpha = 0.035; orm.fillStyle = `rgb(255,${k},${Math.round(metal * 255)})`; orm.beginPath(); orm.arc(x, y, s, 0, TAU); orm.fill(); } orm.globalAlpha = 1;
    // Heights to normals.
    const h = hgt.getImageData(0, 0, W, H).data, out = cv(), im = out.createImageData(W, H), at = (x, y) => h[(((y + H) % H) * W + clamp(x, 0, W - 1)) * 4] / 255;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const dx = (at(x - 1, y) - at(x + 1, y)) * 1.6, dy = (at(x, y - 1) - at(x, y + 1)) * 1.6, l = Math.hypot(dx, dy, 1), i = (y * W + x) * 4; im.data[i] = (dx / l * 0.5 + 0.5) * 255; im.data[i + 1] = (-dy / l * 0.5 + 0.5) * 255; im.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; im.data[i + 3] = 255; }
    out.putImageData(im, 0, 0);
    const tex = (c, srgb) => { const t = new T.CanvasTexture(c.canvas); t.flipY = false; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = T.SRGBColorSpace; t.userData.mimeType = "image/jpeg"; return t; };
    const o = tex(orm);
    this.mats.paint = new T.MeshStandardMaterial({ name: "paint", map: tex(col, true), normalMap: tex(out), roughnessMap: o, metalnessMap: o, roughness: 1, metalness: 1 });
    return this;
  }
  build() {
    const root = new T.Group(); root.name = "ship-" + this.id; let tris = 0;
    // Plain materials share one small swatch texture, so a whole ship is two or three draws.
    const names = Object.keys(this.parts).filter((m) => m !== "paint" && !(m === "glass" && Q.k === 1)), CELL = 32, side = 4;
    if (names.length > side * side) throw new Error("too many materials");
    const sw = () => { const c = document.createElement("canvas"); c.width = c.height = CELL * side; return c.getContext("2d"); }, cc = sw(), co = sw(), ce = sw(), top = 2.6;
    const kit = [];
    names.forEach((m, i) => {
      const M = this.mats[m]; if (!M) throw new Error("no material " + m);
      const x = (i % side) * CELL, y = Math.floor(i / side) * CELL, put = (g, f) => { g.fillStyle = f; g.fillRect(x, y, CELL, CELL); };
      put(cc, "#" + M.color.getHexString()); put(co, `rgb(255,${Math.round(M.roughness * 255)},${Math.round(M.metalness * 255)})`);
      put(ce, "#" + M.emissive.clone().multiplyScalar(M.emissive.getHex() ? M.emissiveIntensity / top : 0).getHexString());
      for (const g of this.parts[m]) { const u = g.getAttribute("uv"); for (let k = 0; k < u.count; k++) u.setXY(k, (x + CELL / 2) / (CELL * side), (y + CELL / 2) / (CELL * side)); kit.push(g); }
    });
    const tx = (c, srgb) => { const t = new T.CanvasTexture(c.canvas); t.flipY = false; if (srgb) t.colorSpace = T.SRGBColorSpace; return t; }, orm = tx(co);
    const kitMat = new T.MeshStandardMaterial({ name: "kit", map: tx(cc, true), roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1, emissive: 0xffffff, emissiveMap: tx(ce, true), emissiveIntensity: top });
    const put = (name, list, mat) => { const g = mergeGeometries(list, false); tris += g.index.count / 3; const mesh = new T.Mesh(g, mat); mesh.name = name; root.add(mesh); };
    put("paint", this.parts.paint, this.mats.paint); put("kit", kit, kitMat);
    if (!names.includes("glass") && this.parts.glass) put("glass", this.parts.glass, this.mats.glass);
    for (const [n, p] of Object.entries(this.empties)) { const e = new T.Object3D(); e.name = n; e.position.set(...p); root.add(e); }
    root.userData.tris = tris; return root;
  }
  async glb() { const buf = await new GLTFExporter().parseAsync(this.build(), { binary: true }); let s = ""; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); }
}

/** Split vertices so every face keeps its own flat normal. For plates and trim with real edges. */
export function hard(g, angle = 0.6) { const q = g.toNonIndexed(), P = q.getAttribute("position"), n = P.count, F = [], key = (i) => [P.getX(i), P.getY(i), P.getZ(i)].map((x) => Math.round(x * 2e4)).join(), by = new Map(); const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(); for (let i = 0; i < n; i += 3) { a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1); c.fromBufferAttribute(P, i + 2); const f = b.clone().sub(a).cross(c.clone().sub(a)); f.area = f.length(); f.normalize(); F.push(f); for (let k = 0; k < 3; k++) { const s = key(i + k); by.has(s) ? by.get(s).push(i / 3) : by.set(s, [i / 3]); } } const N = new Float32Array(n * 3), lim = Math.cos(angle); for (let i = 0; i < n; i++) { const f = F[Math.floor(i / 3)], v = new T.Vector3(); for (const j of by.get(key(i))) if (F[j].dot(f) > lim) v.addScaledVector(F[j], F[j].area); v.normalize(); N.set([v.x, v.y, v.z], i * 3); } q.setAttribute("normal", new T.BufferAttribute(N, 3)); return weld(q); }
function weld(g) { const P = g.getAttribute("position"), N = g.getAttribute("normal"), U = g.getAttribute("uv"), m = new Map(), idx = [], p = [], nn = [], u = []; for (let i = 0; i < P.count; i++) { const k = [P.getX(i), P.getY(i), P.getZ(i), N.getX(i), N.getY(i), N.getZ(i), U?.getX(i) ?? 0, U?.getY(i) ?? 0].map((x) => Math.round(x * 1e4)).join(); let j = m.get(k); if (j === undefined) { j = p.length / 3; m.set(k, j); p.push(P.getX(i), P.getY(i), P.getZ(i)); nn.push(N.getX(i), N.getY(i), N.getZ(i)); u.push(U?.getX(i) ?? 0, U?.getY(i) ?? 0); } idx.push(j); } const o = new T.BufferGeometry(); o.setAttribute("position", new T.Float32BufferAttribute(p, 3)); o.setAttribute("normal", new T.Float32BufferAttribute(nn, 3)); o.setAttribute("uv", new T.Float32BufferAttribute(u, 2)); o.setIndex(idx); return o; }
/** Turned part along Z from [radius, z] points, with real edges kept. */
export function lathe(pts, seg = 32, angle = 0.5) { seg = q(seg, 9); return hard(grid(seg, pts.length - 1, (u, v) => { const [r, z] = pts[Math.round(v * (pts.length - 1))], a = u * TAU; return [Math.cos(a) * r, Math.sin(a) * r, z]; }, null, { flip: true }), angle); }
export function tubeAlong(pts, r, seg = 8, closed = false) {
  pts = pts.map((p) => (p.isVector3 ? p : new T.Vector3(...p)));
  seg = q(seg, 4);
  const c = new T.CatmullRomCurve3(closed ? pts.slice(0, -1) : pts, closed), n = Math.max(6, closed ? pts.length - 1 : (pts.length - 1) * (pts.length < 8 ? 6 : 1));
  if (typeof r === "number") { const g = new T.TubeGeometry(c, n, r, seg, closed); return g; }
  const f = c.computeFrenetFrames(n, false), P = c.getPoints(n);
  return grid(seg, n, (u, v) => { const i = Math.round(v * n), a = -u * TAU, k = r(v); return P[i].clone().addScaledVector(f.normals[i], Math.cos(a) * k).addScaledVector(f.binormals[i], Math.sin(a) * k).toArray(); }, null, { loop: true, flip: true });
}
/** Bevelled plate from a 2D outline, lying in XY and rising along +Z. */
export function plate(pts, depth = 0.02, bevel = 0.006) { const s = new T.Shape(pts.map((p) => new T.Vector2(...p))); return hard(new T.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 10 }), 0.5); }
export const disc = (r, n = 40) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * TAU) * r, Math.sin((i / n) * TAU) * r]);

import * as T from "three";
import { Ship, Q, TAU, mix, smooth, clamp, curve, round, plates, grid, hard, lathe, tubeAlong, plate, disc } from "./kit.js";
const V = (x, y, z) => new T.Vector3(x, y, z);

const base = (s, o = {}) => s
  .mat("metal", o.metal ?? 0x9aa0a8, o.metalR ?? 0.32, 0.95).mat("dark", o.dark ?? 0x15171b, 0.6, 0.35).mat("pad", o.pad ?? 0x1b1614, 0.72, 0)
  .mat("seat", o.seat ?? 0x2a211d, 0.8, 0).mat("trim", o.trim ?? 0xc9973a, 0.24, 1).mat("accent", o.accent ?? 0xc21b17, 0.3, 0.05)
  .mat("glass", 0x1a2a33, 0.05, 0.2, { transparent: true, opacity: 0.62, side: T.DoubleSide })
  .mat("hot", 0x2a0d04, 0.6, 0, { emissive: new T.Color(o.hot ?? 0xff6a1c), emissiveIntensity: 2.6 })
  .mat("lamp", 0xffffff, 0.3, 0, { emissive: new T.Color(o.lamp ?? 0xfff0d0), emissiveIntensity: 2.2 });

const paw = (c) => (g) => { g.fillStyle = c; for (const [x, y, a, b] of [[0, 0.3, 0.46, 0.38], [-0.62, -0.12, 0.17, 0.24], [-0.24, -0.5, 0.18, 0.26], [0.24, -0.5, 0.18, 0.26], [0.62, -0.12, 0.17, 0.24]]) { g.beginPath(); g.ellipse(x, y, a, b, 0, 0, TAU); g.fill(); } };
const badge = (ring, fill, art) => (g) => { g.fillStyle = ring; g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.fill(); g.fillStyle = fill; g.beginPath(); g.arc(0, 0, 0.84, 0, TAU); g.fill(); g.save(); g.scale(0.62, 0.62); art(g); g.restore(); };
const star = (n, inner, c) => (g) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * TAU - Math.PI / 2, r = i % 2 ? inner : 1; g[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); };
const poly = (pts, c) => (g) => { g.fillStyle = c; g.beginPath(); pts.forEach(([x, y], i) => g[i ? "lineTo" : "moveTo"](x, y)); g.closePath(); g.fill(); };

/** Turbofan in the nose: lip, tunnel, stators, blades, spinner. z is the front of the lip, r its outer radius. */
const fan = (s, y, z, r, { lip = "accent", blades = 17, spin = "accent", deep = 0.26, tunnel = "metal" } = {}) => {
  s.add(lip, lathe([[r * 0.8, deep * 0.62 + 0.035], [r * 0.97, deep * 0.62 + 0.03], [r, deep * 0.62], [r * 1.0, 0.05], [r * 0.985, 0.022], [r * 0.95, 0.006], [r * 0.9, 0], [r * 0.85, 0.008], [r * 0.81, 0.03], [r * 0.79, 0.07]].reverse(), 72, 0.9), { at: [0, y, z] });
  s.add(tunnel, lathe([[r * 0.79, 0.07], [r * 0.77, deep * 0.5], [r * 0.75, deep], [0.001, deep]].reverse(), 60), { at: [0, y, z] });
  s.add("trim", new T.TorusGeometry(r * 0.802, 0.006, 6, 60), { at: [0, y, z + 0.055] });
  const h = r * 0.24, R = r * 0.755;
  for (let i = 0; i < blades; i++) {
    const g = grid(6, 6, (u, v) => { const k = mix(h, R, v), tw = mix(0.5, 1.12, v), c = mix(0.55, 0.62, v) * r * 0.36, x = (u - 0.5) * c, cam = (0.25 - (u - 0.5) ** 2) * 0.12 * r; const a = v * 0.22; const px = x * Math.sin(tw) + cam, pz = -x * Math.cos(tw); return [px * Math.cos(a) - k * Math.sin(a), px * Math.sin(a) + k * Math.cos(a), pz + deep * 0.52]; });
    const back = g.clone(), ix = back.index.array; for (let q = 0; q < ix.length; q += 3) [ix[q], ix[q + 1]] = [ix[q + 1], ix[q]]; back.computeVertexNormals();
    for (const q of [g, back]) s.add("metal", q, { at: [0, y, z], rot: [0, 0, (i / blades) * TAU] });
  }
  s.add(spin, lathe([[h * 1.08, deep * 0.62], [h * 1.05, deep * 0.36], [h * 0.8, deep * 0.2], [h * 0.42, deep * 0.1], [h * 0.12, deep * 0.055], [0.0005, deep * 0.05]].reverse(), 32, 1.2), { at: [0, y, z] });
};
const lampPod = (s, a, z, { r = 0.03, mirror = true, mat = "trim" } = {}) => { s.stick(mat, lathe([[r * 1.25, 0], [r * 1.25, 0.012], [r, 0.022], [r * 0.9, 0.016]], 24).applyMatrix4(new T.Matrix4()), a, z, { mirror }); s.stick("lamp", new T.SphereGeometry(r * 0.92, 18, 8, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2), a, z, { mirror, lift: 0.008, scale: [1, 1, 0.5] }); };
const vent = (s, a, z, { w = 0.1, h = 0.07, n = 5, mirror = true, mat = "dark" } = {}) => { s.stick(mat, plate([[-h / 2, -w / 2], [h / 2, -w / 2], [h / 2, w / 2], [-h / 2, w / 2]], 0.004, 0.003), a, z, { mirror }); for (let i = 0; i < n; i++) s.stick("metal", new T.BoxGeometry(h * 0.86, w / n * 0.34, 0.012).rotateX(-0.5), a, z, { mirror, lift: 0.01, scale: [1, 1, 1] }), s.parts.metal.splice(-(mirror ? 2 : 1)).forEach((g) => { g.translate(0, 0, (i - (n - 1) / 2) * (w / n)); s.parts.metal.push(g); }); };
const pipe = (s, a0, a1, za, zb, r = 0.012, mat = "metal", lift = 0.014, wob = 0) => { const pts = Array.from({ length: 15 }, (_, i) => { const u = i / 14, k = Math.sin(u * Math.PI) ** 0.35; return V(...s.off(mix(a0, a1, u) + Math.sin(u * 9) * wob, mix(za, zb, u), lift * (2 * k - 1))); }); s.add(mat, tubeAlong(pts, r, 7), { mirror: true }); };
const exhaustDeck = (s, y, z, a, b, mat = "dark") => s.add(mat, grid(48, 5, (u, v) => { const t = u * TAU, k = 1 - v; return [Math.cos(t) * a * k, y + Math.sin(t) * b * k, z - 0.05 * smooth(0, 0.3, v)]; }, null, { loop: true, flip: true }));

export const SHIPS = {
  /* Cream rocket barrel, big red intake, gold hoops, red fins. */
  dogelon: () => {
    const s = base(new Ship("dogelon")); const C = { z: 0.02, len: 0.36, wide: 0.235, floor: 0.06 };
    s.hull({ keys: [[-0.86, 0.385, 0.385, 0.385, 0], [-0.6, 0.415, 0.41, 0.415, 0], [-0.2, 0.42, 0.42, 0.42, 0], [0.2, 0.4, 0.42, 0.41, 0.01], [0.55, 0.335, 0.37, 0.35, 0.04], [0.86, 0.25, 0.3, 0.27, 0.07]], cockpit: C });
    fan(s, 0, -1.05, 0.44); s.band("trim", -0.835, 0.045, 0.022); s.band("trim", 0.5, 0.03, 0.014); s.bolts("trim", -0.79, 28);
    exhaustDeck(s, 0.07, 0.86, 0.25, 0.285);
    for (const [x, y] of [[0.15, -0.05], [0.15, 0.25]]) s.bell([x, y, 1.0], 0.118, { mirror: true, len: 0.22 });
    s.thrusters({ L: [-0.15, -0.05, 1], R: [0.15, -0.05, 1], L2: [-0.15, 0.25, 1], R2: [0.15, 0.25, 1] });
    s.wing("accent", [0, 0.34, 0.6], [0, 0.72, 0.86], 0.46, 0.22, { mirror: false, thick: 0.085, tipMat: "cream", tipAt: 0.8 });
    s.mat("cream", 0xefe2c4, 0.28, 0);
    s.wing("accent", [0.3, 0.1, 0.55], [0.58, 0.22, 0.86], 0.42, 0.2, { tipMat: "cream", tipAt: 0.78 }); s.wing("accent", [0.28, -0.16, 0.52], [0.55, -0.34, 0.8], 0.42, 0.22, { tipMat: "cream", tipAt: 0.78 });
    // Side boosters
    for (const q of [1]) { void q; const at = [0.47, -0.12, 0.02]; s.add("accent", lathe([[0.0005, -0.3], [0.022, -0.285], [0.05, -0.23], [0.068, -0.15], [0.072, 0], [0.07, 0.14], [0.055, 0.2]], 32, 1), { at, mirror: true }); s.add("trim", lathe([[0.076, -0.1], [0.079, -0.09], [0.076, -0.08]], 28), { at, mirror: true }); s.bell([0.47, -0.12, 0.28], 0.052, { mirror: true, len: 0.1 }); s.wing("dark", [0.36, -0.08, 0.02], [0.45, -0.115, 0.02], 0.2, 0.18, { thick: 0.12, rows: 4 }); }
    // Landing skids
    s.add("dark", tubeAlong([V(0.2, -0.43, -0.5), V(0.21, -0.475, -0.42), V(0.21, -0.48, 0), V(0.2, -0.475, 0.34), V(0.19, -0.44, 0.42)], 0.017, 8), { mirror: true }); for (const z of [-0.32, 0.22]) s.add("metal", tubeAlong([V(0.16, -0.36, z), V(0.21, -0.475, z + 0.02)], 0.013, 6), { mirror: true });
    lampPod(s, 0.95, -0.72); vent(s, 1.35, 0.33); pipe(s, 2.0, 2.05, -0.55, 0.45); pipe(s, 2.12, 2.2, -0.5, 0.4, 0.009, "trim");
    s.screen(C); s.yoke([0, 0.28, 0.1]);
    return s.paint("#efe2c4", (p) => {
      p.block(-0.86, -0.7, -1, 180, "#b81a16"); p.block(-0.7, -0.68, -1, 180, "#c9973a", { r: 0.25, m: 1 });
      p.shape([[-0.66, 96], [0.86, 104], [0.86, 122], [-0.66, 108]], "#b81a16"); p.shape([[-0.66, 110], [0.86, 125], [0.86, 129], [-0.66, 112.5]], "#c9973a", { r: 0.25, m: 1 });
      p.block(0.56, 0.86, -1, 180, "#b81a16"); for (const z of [-0.52, -0.3, 0.26, 0.56]) p.ring(z); p.line(-0.66, 0.86, 58); p.line(-0.66, 0.86, 140); p.line(-0.66, 0.56, 176);
      p.rivets(-0.64, 0.54, 61, 61, 40); p.rivets(-0.64, 0.54, 137, 137, 40); p.hatch(-0.22, 122, 0.16, 16); p.hatch(0.3, 80, 0.2, 14);
      p.decal(-0.46, 80, 0.12, badge("#c9973a", "#b81a16", paw("#efe2c4"))); p.decal(0.42, 76, 0.1, p.number("1", "#b81a16", "#fff6df")); p.deck(-0.52, 0.12, paw("#b81a16"));
    }, { rough: 0.24 });
  },
  /* Bare steel needle with black grid fins. */
  elon: () => {
    const s = base(new Ship("elon"), { trim: 0x2d6bd8, accent: 0x17191d, metal: 0xb6bcc4, hot: 0x4aa8ff, lamp: 0xbfe0ff }); const C = { z: 0.06, len: 0.34, wide: 0.2, floor: -0.14 };
    s.hull({ keys: [[-1.06, 0.004, 0.004, 0.004, -0.06], [-1.03, 0.045, 0.042, 0.042, -0.06], [-0.92, 0.112, 0.1, 0.1, -0.06], [-0.7, 0.185, 0.17, 0.165, -0.05], [-0.35, 0.245, 0.225, 0.22, -0.05], [0.1, 0.262, 0.235, 0.24, -0.05], [0.5, 0.245, 0.22, 0.225, -0.06], [0.84, 0.215, 0.18, 0.19, -0.08]], cockpit: C, rows: 80 });
    exhaustDeck(s, -0.08, 0.84, 0.215, 0.185); s.band("dark", 0.8, 0.07, 0.014); s.band("trim", -0.62, 0.014, 0.006);
    for (const y of [-0.17, -0.01]) s.bell([y < -0.1 ? 0.148 : 0.164, y, 1.0], 0.077, { mirror: true, len: 0.2, ring: "metal" });
    s.thrusters({ L: [-0.148, -0.17, 1], R: [0.148, -0.17, 1], L2: [-0.164, -0.01, 1], R2: [0.164, -0.01, 1] });
    // Grid fins: frame plus a real lattice.
    for (const [a, z, k] of [[0.9, -0.62, 1], [2.25, -0.62, 1], [1.2, 0.62, 1.25], [2.2, 0.62, 1.1]]) {
      const w = 0.13 * k, h = 0.19 * k, t = 0.026, G = []; const bar = (x0, y0, x1, y1, th) => { const l = Math.hypot(x1 - x0, y1 - y0); G.push(new T.BoxGeometry(l, th, t).rotateZ(Math.atan2(y1 - y0, x1 - x0)).translate((x0 + x1) / 2, (y0 + y1) / 2, 0)); };
      bar(-w / 2, 0, w / 2, 0, 0.012); bar(-w / 2, h, w / 2, h, 0.012); bar(-w / 2, 0, -w / 2, h, 0.012); bar(w / 2, 0, w / 2, h, 0.012);
      const n = 4; for (let i = 0; i < n; i++) for (let j = 0; j < n + 2; j++) { const x = -w / 2 + (i * w) / n, y = (j * h) / (n + 2), dx = w / n, dy = h / (n + 2); (i + j) % 2 ? bar(x, y, x + dx, y + dy, 0.005) : bar(x, y + dy, x + dx, y, 0.005); }
      const nrm = s.normal(a, z), at = s.off(a, z, 0.02); for (const g of G) s.add("dark", g, { at, rot: [0, 0, Math.atan2(-nrm.x, nrm.y)], mirror: true });
      s.stick("metal", new T.CylinderGeometry(0.018, 0.024, 0.04, 14).rotateX(Math.PI / 2), a, z, { mirror: true });
    }
    s.wing("accent", [0, 0.13, 0.62], [0, 0.38, 0.86], 0.42, 0.2, { mirror: false, edge: "trim" });
    for (const a of [2.65]) s.wing("accent", s.off(a, 0.5, -0.02), [0.2, -0.36, 0.78], 0.4, 0.2, { edge: "trim" });
    s.rail("dark", 1.72, -0.5, 0.72, 0.05, 0.012); pipe(s, 1.95, 1.95, -0.4, 0.66, 0.008, "metal", 0.01); lampPod(s, 1.25, -0.84, { r: 0.018, mat: "dark" }); vent(s, 1.15, 0.46, { w: 0.12, h: 0.05 });
    s.screen(C, { high: 0.1 }); s.yoke([0, 0.03, 0.12]);
    return s.paint("#c3c8ce", (p) => {
      for (let i = 0; i < 1400; i++) { const x = p.rnd() * p.W, y = p.rnd() * p.H; p.col.strokeStyle = `rgba(${p.rnd() < 0.5 ? "255,255,255" : "60,66,76"},.05)`; p.col.beginPath(); p.col.moveTo(x, y); p.col.lineTo(x, y + 30 + p.rnd() * 80); p.col.stroke(); }
      for (let z = -0.9; z < 0.84; z += 0.145) { p.ring(z, { w: 2, dark: 0.28 }); } p.line(-0.9, 0.84, 46, { w: 2, dark: 0.25 }); p.line(-0.9, 0.84, 130, { w: 2, dark: 0.25 });
      p.block(-1.06, 0.84, 142, 180, "#16181c", { r: 0.75, m: 0.1 }); p.block(-1.06, -0.96, 0, 180, "#16181c", { r: 0.6, m: 0.2 });
      p.shape([[-0.5, 78], [0.6, 78], [0.72, 88], [-0.38, 88]], "#2d6bd8", { r: 0.3, m: 0.2 }); p.decal(-0.62, 74, 0.075, p.number("2", "#16181c")); p.decal(0.4, 63, 0.05, star(4, 0.34, "#16181c")); p.rivets(-0.88, 0.8, 49, 49, 60);
    }, { rough: 0.27, metal: 0.95 });
  },
  /* Orange eight-sided vault with a gold drum face. */
  saylor: () => {
    const s = base(new Ship("saylor"), { trim: 0xd0a03c, accent: 0xe0660f, dark: 0x10192c, metal: 0x8d929a }); const C = { z: -0.03, len: 0.33, wide: 0.225, floor: 0.0, square: 4 };
    s.hull({ shape: plates(8, 0.25, TAU / 16), around: 96, keys: [[-0.92, 0.39, 0.39, 0.37, 0.03], [-0.6, 0.41, 0.4, 0.39, 0.03], [0, 0.41, 0.4, 0.39, 0.03], [0.4, 0.38, 0.38, 0.37, 0.04], [0.8, 0.31, 0.32, 0.31, 0.08]], cockpit: C });
    const oct = (r, z, m, o) => s.add(m, hard(grid(8, o.length - 1, (u, v) => { const [k, dz] = o[Math.round(v * (o.length - 1))], a = u * TAU + TAU / 16; return [Math.cos(a) * r * k, 0.035 + Math.sin(a) * r * k, z + dz]; }, null, { flip: false }), 0.3));
    oct(0.46, -1.02, "dark", [[0.8, 0.15], [0.93, 0.15], [1, 0.12], [1, 0.03], [0.95, 0], [0.8, 0], [0.77, 0.03], [0.77, 0.08]]); oct(0.468, -0.95, "trim", [[0.97, 0.05], [1, 0.045], [1, 0.005], [0.97, 0]]);
    // The drum: a stamped gold disc with spokes, like a vault wheel.
    const at = [0, 0.035, -0.955]; s.add("trim", lathe([[0.345, 0.02], [0.345, -0.012], [0.335, -0.022], [0.3, -0.022], [0.29, -0.006], [0.2, -0.006], [0.19, -0.02], [0.13, -0.026], [0.12, -0.05], [0.06, -0.06], [0.0005, -0.06]].reverse(), 64), { at });
    for (let i = 0; i < 48; i++) s.add("trim", new T.BoxGeometry(0.006, 0.02, 0.03), { at: [Math.cos((i / 48) * TAU) * 0.347, 0.035 + Math.sin((i / 48) * TAU) * 0.347, -0.96], rot: [0, 0, (i / 48) * TAU] });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; s.add("dark", new T.CapsuleGeometry(0.017, 0.12, 4, 10), { at: [Math.cos(a) * 0.2, 0.035 + Math.sin(a) * 0.2, -0.975], rot: [0, 0, a - Math.PI / 2] }); s.add("metal", new T.SphereGeometry(0.02, 12, 8), { at: [Math.cos(a) * 0.268, 0.035 + Math.sin(a) * 0.268, -0.97] }); }
    for (const z of [-0.72, 0.36]) { s.band("dark", z, 0.075, 0.018); s.band("trim", z - 0.045, 0.012, 0.022); s.band("trim", z + 0.045, 0.012, 0.022); s.bolts("trim", z, 32, { lift: 0.018 }); }
    // Bolted armour plates down each flank.
    for (const [a, z] of [[TAU / 8, 0.1], [TAU / 4, -0.42], [TAU / 4, 0.06], [TAU * 3 / 8, -0.42], [TAU * 3 / 8, 0.06]]) { const w = 0.12, h = z === 0.1 ? 0.0 : 0.2; if (!h) continue; s.stick("accent", plate([[-w, -h + 0.03], [-w + 0.03, -h], [w - 0.03, -h], [w, -h + 0.03], [w, h - 0.03], [w - 0.03, h], [-w + 0.03, h], [-w, h - 0.03]], 0.012, 0.007), a, z, { mirror: true }); for (const i of [-1, 1]) for (const j of [-1, 1]) s.stick("metal", lathe([[0.012, 0], [0.012, 0.008], [0.0005, 0.011]], 6), a, z, { mirror: true, lift: 0.016 }), s.parts.metal.splice(-2).forEach((g, k) => { const t = V(0, 0, j * (h - 0.03)); const n = s.normal(a, z); const side = V(n.y, -n.x, 0).multiplyScalar(i * (w - 0.025)); if (k) side.x *= -1; g.translate(side.x, side.y, t.z); s.parts.metal.push(g); }); }
    exhaustDeck(s, 0.08, 0.8, 0.3, 0.3);
    for (const [x, y, r] of [[0.227, 0, 0.1], [0.175, 0.22, 0.088]]) s.bell([x, y, 1.0], r, { mirror: true, len: 0.22 }); s.bell([0, 0, 1.0], 0.1, { len: 0.22 });
    s.thrusters({ L: [-0.227, 0, 1], R: [0.227, 0, 1], C: [0, 0, 1], L2: [-0.175, 0.22, 1], R2: [0.175, 0.22, 1] });
    s.wing("accent", [0.2, 0.32, 0.58], [0.42, 0.62, 0.86], 0.36, 0.2, { tipMat: "dark", edge: "trim" }); s.wing("accent", [0.3, -0.16, 0.5], [0.57, -0.3, 0.78], 0.4, 0.24, { tipMat: "dark", edge: "trim" });
    lampPod(s, 0.85, -0.6); vent(s, TAU / 8, 0.55, { w: 0.14 }); s.screen(C, { high: 0.1 }); s.yoke([0, 0.21, 0.03]);
    return s.paint("#e0660f", (p) => { p.block(0.42, 0.8, -1, 180, "#16223c"); p.block(-0.66, 0.3, 164, 180, "#16223c"); for (let i = 0; i < 10; i++) p.shape([[-0.66 + i * 0.1, 153], [-0.61 + i * 0.1, 153], [-0.57 + i * 0.1, 164], [-0.62 + i * 0.1, 164]], "#16223c"); for (const z of [-0.5, -0.18, 0.14]) p.ring(z); for (const d of [22, 68, 112, 158]) p.line(-0.9, 0.8, d); p.rivets(-0.64, 0.3, 27, 27, 30); p.decal(0.58, 90, 0.11, p.number("3", "#e9e2d0")); p.deck(-0.52, 0.1, star(8, 0.45, "#16223c")); }, { rough: 0.34 });
  },
  /* Faceted lilac crystal with a horn. */
  vitalik: () => {
    const s = base(new Ship("vitalik"), { trim: 0x7fe3d6, accent: 0xa678ea, metal: 0xc7bde6, dark: 0x3a2a66, seat: 0x3b2d5c, hot: 0xc26bff, lamp: 0xc9fff4 });
    s.mat("crystal", 0xb79cf2, 0.1, 0.35, { emissive: new T.Color(0x5a2fb0), emissiveIntensity: 0.35 }).mat("horn", 0xf0e6ff, 0.2, 0.3);
    const C = { z: 0.02, len: 0.33, wide: 0.19, floor: -0.12 };
    s.hull({ shape: plates(7, 0.05, 0), around: 84, keys: [[-1.06, 0.004, 0.004, 0.004, -0.13], [-0.9, 0.085, 0.09, 0.07, -0.11], [-0.55, 0.2, 0.2, 0.17, -0.07], [-0.1, 0.285, 0.27, 0.25, -0.04], [0.3, 0.27, 0.26, 0.25, -0.03], [0.72, 0.15, 0.17, 0.17, -0.02]], cockpit: C, rows: 60 });
    const shard = (len, r, n = 6) => { const g = grid(n, 3, (u, v) => { const k = [0.35, 1, 0.72, 0.001][Math.round(v * 3)], z = [0, 0.28, 0.66, 1][Math.round(v * 3)], a = u * TAU; return [Math.cos(a) * r * k, Math.sin(a) * r * k, z * len]; }, null, { flip: true }); return hard(g, 0.05); };
    let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // Crystals bursting out of the spine and flanks, longest at the back.
    for (const [a, z, l, r, lean] of [[0.5, 0.45, 0.34, 0.055, 0.9], [1.15, 0.42, 0.3, 0.05, 1.0], [1.7, 0.34, 0.26, 0.045, 1.1], [2.35, 0.36, 0.24, 0.045, 1.0], [0.85, 0.6, 0.22, 0.036, 1.1], [1.45, 0.58, 0.2, 0.034, 1.15], [1.35, -0.32, 0.12, 0.026, 1.25], [2.1, -0.1, 0.14, 0.03, 1.2], [1.05, -0.5, 0.09, 0.02, 1.25]]) { const n = s.normal(a, z), d = n.clone().multiplyScalar(Math.cos(lean)).add(V(0, 0, Math.sin(lean))).normalize(), qn = new T.Quaternion().setFromUnitVectors(V(0, 0, 1), d), g = shard(l, r).applyQuaternion(qn); s.add("crystal", g, { at: s.off(a, z, -0.03), mirror: true }); void rnd; }
    const blade = (root, tip, c0, c1, th, m) => { const d = V(...tip).sub(V(...root)).setZ(0).normalize(), n = V(-d.y, d.x, 0).multiplyScalar(th), pt = (p, z, k) => V(...p).add(V(0, 0, z)).addScaledVector(n, k).toArray(); const f = [pt(root, -c0 / 2, 0), pt(root, 0, 1), pt(root, c0 / 2, 0), pt(root, 0, -1)], t = [pt(tip, -c1 / 2, 0), pt(tip, 0, 0.3), pt(tip, c1 / 2, 0), pt(tip, 0, -0.3)], P = []; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; P.push(f[i], t[i], f[j], f[j], t[i], t[j]); } P.push(t[0], t[3], t[1], t[1], t[3], t[2]); const g = new T.BufferGeometry(); if (tip[0] >= root[0] && m) P.reverse(); if (!m) P.reverse(); g.setAttribute("position", new T.Float32BufferAttribute(P.flat(), 3)); g.computeVertexNormals(); return g; };
    s.add("crystal", blade([0.2, 0.02, 0.5], [0.4, 0.5, 0.92], 0.44, 0.1, 0.035, true), { mirror: true }); s.add("crystal", blade([0.18, -0.1, 0.46], [0.4, -0.3, 0.86], 0.4, 0.12, 0.032, true), { mirror: true });
    // Horn: twisted cone on the nose.
    const H = V(0, 0.035, -0.62), D = V(0, 0.62, -0.62).normalize(), hq = new T.Quaternion().setFromUnitVectors(V(0, 0, 1), D);
    s.add("horn", grid(20, 44, (u, v) => { const a = u * TAU, r = 0.044 * (1 - v) ** 0.9 * (1 + 0.17 * Math.abs(Math.sin(a * 1 + v * 17)) - 0.06) + 0.0005; return [Math.cos(a) * r, Math.sin(a) * r, v * 0.33]; }, null, { flip: true, loop: true }).applyQuaternion(hq), { at: H.toArray() }); s.add("trim", new T.TorusGeometry(0.046, 0.009, 8, 28).applyQuaternion(hq), { at: H.clone().addScaledVector(D, 0.015).toArray() });
    exhaustDeck(s, -0.02, 0.72, 0.15, 0.16); s.bell([0.06, -0.03, 0.88], 0.075, { mirror: true, len: 0.2, mat: "metal" }); s.thrusters({ L: [-0.06, -0.03, 0.88], R: [0.06, -0.03, 0.88] });
    for (const z of [-0.72, 0.42]) s.band("trim", z, 0.018, 0.008); s.rail("trim", 1.35, -0.66, 0.4, 0.014, 0.006); lampPod(s, 1.1, -0.68, { r: 0.018 }); s.screen(C, { high: 0.1 }); s.yoke([0, 0.04, 0.07]);
    return s.paint("#a98ae6", (p) => {
      // Each flat gets its own tone, broken into shards.
      const T0 = ["#b79cf2", "#8f6fd8", "#d3bffb", "#7d5cc9", "#c39bf0", "#9fa4f0", "#e2c8f6"]; for (let i = 0; i < 7; i++) { const a = (i * 360) / 7, b = ((i + 1) * 360) / 7; let z = -1.06, e = 0; while (z < 0.72) { const w = 0.1 + p.rnd() * 0.2, e2 = (p.rnd() - 0.5) * 0.22; p.shape([[z + e, a], [z + w + e2, a], [z + w - e2, b], [z - e, b]], T0[Math.floor(p.rnd() * 7)], { mirror: false, r: 0.08 + p.rnd() * 0.16, m: 0.35 }); z += w; e = e2; } }
      p.col.globalAlpha = 0.5; const g = p.col.createLinearGradient(0, 0, p.W, 0); g.addColorStop(0, "#f7d9ff"); g.addColorStop(0.45, "rgba(180,150,240,0)"); g.addColorStop(1, "#4b2fa0"); p.col.fillStyle = g; p.col.fillRect(0, 0, p.W, p.H); p.col.globalAlpha = 1;
      for (let i = 0; i < 7; i++) p.line(-1.06, 0.72, (i * 360) / 7, { w: 3, dark: 0.18, mirror: false });
      p.decal(0.36, 76, 0.075, p.number("4", "#ffffff", "#4b2fa0")); p.decal(-0.44, 100, 0.06, star(4, 0.3, "#d8fff8"));
    }, { rough: 0.14, metal: 0.35 });
  },
  /* Low black and gold wedge with side intakes and six engines. */
  cz: () => {
    const s = base(new Ship("cz"), { trim: 0xe0b23a, accent: 0xf2c21a, metal: 0x8b8f96, dark: 0x101114, hot: 0xffa51c }); const C = { z: 0.12, len: 0.34, wide: 0.205, floor: -0.2 };
    s.hull({ shape: () => round(2.5), keys: [[-1.06, 0.03, 0.012, 0.012, -0.24], [-0.96, 0.12, 0.04, 0.035, -0.235], [-0.6, 0.25, 0.115, 0.08, -0.21], [-0.2, 0.33, 0.215, 0.12, -0.19], [0.2, 0.37, 0.265, 0.14, -0.18], [0.55, 0.36, 0.24, 0.14, -0.18], [0.84, 0.31, 0.16, 0.13, -0.17]], cockpit: C, rows: 64 });
    // Splitter and side pods
    s.add("dark", plate([[-0.3, -0.62], [-0.16, -1.05], [0.16, -1.05], [0.3, -0.62]].reverse().map(([x, y]) => [x, -y]), 0.012, 0.004).rotateX(-Math.PI / 2), { at: [0, -0.29, 0] });
    const pod = (z0, z1, m, g0 = 1) => grid(28, 20, (u, v) => { const z = mix(z0, z1, v), k = smooth(-0.02, 0.3, v) * 0.35 + 0.65, t = 1 - 0.35 * smooth(0.6, 1, v), sh = round(3.4)(u * TAU); return [0.45 + 0.03 * v + sh[0] * 0.125 * k * t * g0, -0.16 + sh[1] * 0.105 * k * t * g0, z]; }, null, { flip: false, loop: true });
    s.mat("gloss", 0x141518, 0.16, 0.15); s.add("gloss", pod(-0.3, 0.7), { mirror: true });
    s.add("trim", hard(grid(28, 3, (u, v) => { const sh = round(3.4)(u * TAU), i = Math.round(v * 3), k = [0.65, 0.7, 0.66, 0.57][i], z = [-0.27, -0.305, -0.325, -0.31][i]; return [0.45 + sh[0] * 0.125 * k * 1.06, -0.16 + sh[1] * 0.105 * k * 1.08, z]; }, null, { flip: true }), 0.7), { mirror: true });
    s.add("dark", grid(28, 2, (u, v) => { const sh = round(3.4)(u * TAU), k = [0.57, 0.5, 0.001][Math.round(v * 2)]; return [0.45 + sh[0] * 0.125 * k, -0.16 + sh[1] * 0.105 * k, [-0.31, -0.2, -0.2][Math.round(v * 2)]]; }, null, { flip: false }), { mirror: true });
    for (const i of [-1, 0, 1]) s.add("trim", new T.BoxGeometry(0.13, 0.006, 0.03), { at: [0.45, -0.16 + i * 0.032, -0.29], mirror: true });
    for (const [z, w] of [[-0.1, 0.05], [-0.02, 0.025], [0.42, 0.09]]) s.add("accent", grid(28, 1, (u, v) => { const zz = z + (v - 0.5) * w, vv = zz + 0.3, k = smooth(-0.02, 0.3, vv) * 0.35 + 0.65, t = 1 - 0.35 * smooth(0.6, 1, vv), sh = round(3.4)(u * TAU); return [0.45 + 0.03 * vv + sh[0] * 0.1265 * k * t, -0.16 + sh[1] * 0.1065 * k * t, zz]; }, null, { loop: true }), { mirror: true });
    exhaustDeck(s, -0.155, 0.84, 0.31, 0.145); s.add("dark", new T.CircleGeometry(0.07, 24), { at: [0.48, -0.16, 0.7], mirror: true });
    s.bell([0.318, -0.164, 0.915], 0.07, { mirror: true, len: 0.16 }); s.bell([0.193, -0.089, 1.0], 0.062, { mirror: true, len: 0.2 }); s.bell([0.193, -0.225, 1.0], 0.062, { mirror: true, len: 0.2 });
    s.thrusters({ L: [-0.318, -0.164, 0.915], R: [0.318, -0.164, 0.915], L2: [-0.193, -0.089, 1], R2: [0.193, -0.089, 1], L3: [-0.193, -0.225, 1], R3: [0.193, -0.225, 1] });
    // Rear wing on twin posts
    s.wing("dark", [0, 0.27, 0.84], [0.5, 0.29, 0.88], 0.2, 0.17, { thick: 0.07, edge: "accent" }); for (const x of [0.2]) s.wing("accent", [x, 0, 0.72], [x + 0.03, 0.275, 0.85], 0.16, 0.12, { thick: 0.06 }); s.wing("accent", [0.5, 0.2, 0.87], [0.52, 0.38, 0.9], 0.2, 0.16, { thick: 0.05 });
    s.wing("accent", [0.2, -0.22, -0.72], [0.46, -0.235, -0.6], 0.2, 0.12, { thick: 0.07, tipMat: "dark" });
    s.rail("trim", 0.62, -0.9, -0.24, 0.016, 0.01); s.rail("trim", 1.85, -0.9, -0.35, 0.018, 0.008); s.bolts("trim", 0.79, 26); s.stick("lamp", new T.BoxGeometry(0.09, 0.012, 0.008), 0.95, -0.8, { mirror: true, spin: 0.5, lift: 0.002 }); vent(s, 0.55, 0.6, { w: 0.14, h: 0.09 });
    s.screen(C, { high: 0.11 }); s.yoke([0, -0.03, 0.2]);
    return s.paint("#141518", (p) => {
      p.shape([[-1.06, 0], [-0.98, 0], [-0.22, 30], [-0.22, 52], [-0.98, 40]], "#f2c21a"); for (let i = 0; i < 4; i++) p.shape([[-0.8 + i * 0.13, 0], [-0.74 + i * 0.13, 0], [-0.68 + i * 0.13, 26], [-0.74 + i * 0.13, 26]], "#141518");
      p.shape([[-0.6, 62], [0.84, 74], [0.84, 88], [-0.5, 74]], "#f2c21a"); p.shape([[0.44, 0], [0.56, 0], [0.7, 60], [0.58, 60]], "#f2c21a"); for (let i = 0; i < 6; i++) p.shape([[-0.2 + i * 0.16, 96], [-0.12 + i * 0.16, 96], [-0.04 + i * 0.16, 112], [-0.12 + i * 0.16, 112]], "#f2c21a");
      for (const z of [-0.62, -0.24, 0.5]) p.ring(z); p.line(-0.9, 0.84, 58); p.line(-0.6, 0.84, 92); p.rivets(-0.55, 0.8, 95, 95, 40); p.decal(0.62, 62, 0.075, p.number("5", "#f2c21a", "#141518"));
    }, { rough: 0.2, metal: 0.1 });
  },
  /* Round blue pod with a white belly and two outrigger engines. */
  coinbase: () => {
    const s = base(new Ship("coinbase"), { trim: 0xe9eef5, accent: 0x1450d2, metal: 0xa9b2bd, dark: 0x0d1830, seat: 0x14213f, hot: 0x59b8ff, lamp: 0xd6ecff }); s.mat("white", 0xeef2f7, 0.25, 0); const C = { z: -0.12, len: 0.34, wide: 0.23, floor: -0.12 };
    s.hull({ keys: [[-1.0, 0.17, 0.165, 0.165, -0.06], [-0.93, 0.225, 0.215, 0.215, -0.055], [-0.75, 0.3, 0.275, 0.27, -0.045], [-0.4, 0.375, 0.335, 0.3, -0.03], [0, 0.4, 0.35, 0.31, -0.01], [0.4, 0.35, 0.33, 0.28, 0.04], [0.74, 0.24, 0.25, 0.2, 0.12], [0.86, 0.18, 0.19, 0.15, 0.15]], cockpit: C });
    fan(s, -0.06, -1.055, 0.2, { lip: "white", spin: "white", blades: 13, deep: 0.2 }); s.band("white", -0.8, 0.035, 0.012); s.band("trim", 0.62, 0.022, 0.01);
    exhaustDeck(s, 0.17, 0.86, 0.18, 0.17); for (const x of [0.222]) { s.add("accent", lathe([[0.03, -0.42], [0.075, -0.34], [0.1, -0.22], [0.105, -0.12], [0.098, -0.06]], 32, 1), { at: [x, 0.177, 0.938], mirror: true }); s.bell([x, 0.177, 0.938], 0.088, { mirror: true, len: 0.16 }); }
    // Outriggers
    const at = [0.54, -0.066, 0.725]; s.add("accent", lathe([[0.128, -0.5], [0.14, -0.44], [0.146, -0.34], [0.14, -0.2], [0.115, -0.06], [0.1, -0.02]], 40, 1), { at, mirror: true }); s.add("white", lathe([[0.128, -0.5], [0.12, -0.525], [0.108, -0.53], [0.098, -0.52], [0.092, -0.48]].reverse(), 40, 1).applyMatrix4(new T.Matrix4()), { at, mirror: true });
    s.add("dark", new T.CircleGeometry(0.093, 28).rotateY(Math.PI), { at: [0.54, -0.066, 0.29], mirror: true }); for (let i = 0; i < 9; i++) s.add("metal", new T.BoxGeometry(0.018, 0.17, 0.004), { at: [0.54, -0.066, 0.275], rot: [0, 0.6, (i / 9) * Math.PI], mirror: true }); s.add("white", lathe([[0.03, 0.29], [0.026, 0.26], [0.0005, 0.245]].reverse(), 20, 1), { at: [0.54, -0.066, 0], mirror: true });
    s.bell(at, 0.085, { mirror: true, len: 0.15 }); s.wing("white", [0.3, 0.0, 0.42], [0.43, -0.05, 0.46], 0.32, 0.26, { thick: 0.1, rows: 5 });
    s.thrusters({ L: [-0.222, 0.177, 0.938], R: [0.222, 0.177, 0.938], L2: [-0.54, -0.066, 0.725], R2: [0.54, -0.066, 0.725] });
    s.wing("accent", [0, 0.33, 0.5], [0, 0.7, 0.8], 0.4, 0.24, { mirror: false, thick: 0.1, tipMat: "white", tipAt: 0.76 }); s.wing("accent", [0.24, -0.18, 0.32], [0.42, -0.34, 0.6], 0.34, 0.2, { tipMat: "white", tipAt: 0.76 });
    lampPod(s, 1.0, -0.7, { r: 0.032, mat: "white" }); for (const z of [0.1, 0.24, 0.38]) { s.stick("trim", new T.TorusGeometry(0.036, 0.009, 8, 24), 1.32, z, { mirror: true }); s.stick("glass", new T.SphereGeometry(0.034, 18, 8, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2), 1.32, z, { mirror: true, scale: [1, 1, 0.4] }); }
    s.screen(C, { high: 0.12 }); s.yoke([0, 0.08, -0.07]);
    return s.paint("#1450d2", (p) => { p.block(-1.0, 0.86, 118, 180, "#eef2f7"); p.shape([[-1.0, 112], [0.86, 112], [0.86, 115.5], [-1.0, 115.5]], "#0b2f86"); p.block(-1.0, -0.86, 0, 180, "#eef2f7"); p.shape([[-0.72, 0], [-0.5, 0], [0.86, 34], [0.86, 48]], "#3f86ff"); for (const z of [-0.5, 0.02, 0.44]) p.ring(z); p.line(-0.86, 0.86, 62); p.line(-0.86, 0.86, 150); p.rivets(-0.8, 0.8, 65, 65, 46); p.rivets(-0.8, 0.8, 122, 122, 46); p.hatch(-0.4, 134, 0.2, 18); p.decal(-0.5, 84, 0.11, p.number("6", "#ffffff", "#0b2f86")); p.decal(0.6, 72, 0.07, (g) => { g.strokeStyle = "#fff"; g.lineWidth = 0.3; g.beginPath(); g.arc(0, 0, 0.7, 0, TAU); g.stroke(); }); }, { rough: 0.18 });
  },
  /* Purple diving bell with silver hoops, portholes and tentacles. */
  kraken: () => {
    const s = base(new Ship("kraken"), { trim: 0xc9ced8, accent: 0x8a1c86, metal: 0xaab0bb, dark: 0x1c1238, seat: 0x241643, pad: 0x140c26, hot: 0x5effd0, lamp: 0xb9ffe9 }); s.mat("skin", 0x5a1f8f, 0.34, 0.05).mat("sucker", 0xe58acb, 0.4, 0); const C = { z: -0.08, len: 0.33, wide: 0.205, floor: -0.16 };
    s.hull({ keys: [[-0.98, 0.18, 0.175, 0.175, -0.05], [-0.8, 0.29, 0.275, 0.27, -0.045], [-0.5, 0.335, 0.31, 0.3, -0.04], [0, 0.34, 0.31, 0.3, -0.04], [0.4, 0.3, 0.28, 0.27, -0.03], [0.7, 0.22, 0.22, 0.21, -0.01]], cockpit: C });
    // Glass dome nose with a lit eye behind it
    s.add("skin", new T.SphereGeometry(0.17, 36, 16, 0, TAU, 0, Math.PI / 2).rotateX(-Math.PI / 2), { at: [0, -0.05, -0.965], scale: [1, 1, 0.42] }); s.add("lamp", new T.SphereGeometry(0.075, 28, 12, 0, TAU, 0, Math.PI / 2).rotateX(-Math.PI / 2), { at: [0, -0.05, -1.005], scale: [1, 1, 0.55] }); s.add("trim", new T.TorusGeometry(0.08, 0.012, 10, 36), { at: [0, -0.05, -1.012] }); s.add("trim", new T.TorusGeometry(0.178, 0.02, 10, 48), { at: [0, -0.05, -0.965] });
    for (let i = 0; i < 12; i++) s.add("metal", new T.SphereGeometry(0.011, 8, 6), { at: [Math.cos((i / 12) * TAU) * 0.178, -0.05 + Math.sin((i / 12) * TAU) * 0.178, -0.984] });
    for (const z of [-0.78, -0.5, 0.36]) { s.band("metal", z, 0.05, 0.016); s.bolts("trim", z, 24, { lift: 0.016, r: 0.01 }); }
    for (const z of [-0.64, 0.05, 0.22]) { const r = z < -0.5 ? 0.05 : 0.043; s.stick("metal", lathe([[r * 1.35, 0], [r * 1.35, 0.014], [r * 1.12, 0.024], [r, 0.014]], 28), 1.4, z, { mirror: true }); s.stick("lamp", new T.SphereGeometry(r, 18, 8, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2), 1.4, z, { mirror: true, scale: [1, 1, 0.35] }); }
    exhaustDeck(s, -0.005, 0.7, 0.22, 0.215); s.bell([0.16, 0, 0.827], 0.07, { mirror: true, len: 0.16 }); s.bell([0.1, 0.14, 0.834], 0.062, { mirror: true, len: 0.16 }); s.bell([0, -0.145, 0.835], 0.07, { len: 0.16 });
    s.thrusters({ L: [-0.16, 0, 0.827], R: [0.16, 0, 0.827], L2: [-0.1, 0.14, 0.834], R2: [0.1, 0.14, 0.834], C: [0, -0.145, 0.835] });
    const arm = (pts, r0) => { const L = pts.map((p) => V(...p)), n = 40, c = new T.CatmullRomCurve3(L), P = c.getSpacedPoints(n), r = (v) => r0 * (1 - v) ** 0.72 + 0.006; s.add("skin", tubeAlong(P, r, 12), { mirror: true }); const ctr = P[n]; for (let i = 5; i < n - 1; i += Q.k < 1 ? 4 : 2.2) { const v = i / n, p = c.getPointAt(v), t = c.getTangentAt(v), curl = c.getPointAt(Math.min(1, v + 0.12)).sub(p); let inw = curl.addScaledVector(t, -curl.dot(t)); if (inw.lengthSq() < 1e-7) inw = ctr.clone().sub(p); inw.normalize(); const side = V().crossVectors(t, inw); for (const q of [-1, 1]) { const o = inw.clone().addScaledVector(side, q * 0.45).normalize(), sz = r(v) * 0.42; s.add("sucker", lathe([[1, 0], [0.95, 0.5], [0.55, 0.55], [0.3, 0.2], [0.001, 0.15]], 9, 1).scale(sz, sz, sz).applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0, 0, 1), o)), { at: p.clone().addScaledVector(o, r(v) * 0.88).toArray(), mirror: true }); } } };
    arm([[0.18, 0.16, 0.42], [0.3, 0.3, 0.6], [0.36, 0.48, 0.78], [0.33, 0.62, 0.92], [0.27, 0.62, 1.0], [0.26, 0.54, 0.97], [0.3, 0.52, 0.91]], 0.066); arm([[0.27, 0.0, 0.42], [0.42, 0.04, 0.58], [0.53, 0.0, 0.76], [0.58, 0.08, 0.92], [0.55, 0.18, 0.96], [0.49, 0.17, 0.9], [0.5, 0.11, 0.86]], 0.062); arm([[0.22, -0.16, 0.4], [0.34, -0.26, 0.56], [0.42, -0.32, 0.76], [0.4, -0.25, 0.95], [0.33, -0.2, 0.97], [0.31, -0.25, 0.9], [0.35, -0.27, 0.86]], 0.058);
    pipe(s, 2.0, 2.1, -0.7, 0.3, 0.012, "metal"); s.screen(C, { high: 0.1 }); s.yoke([0, 0.01, -0.04]);
    return s.paint("#2e1a6b", (p) => { p.block(-0.98, -0.78, 0, 180, "#8a1c86"); p.block(-0.5, 0.36, 96, 180, "#5d1a78"); for (let i = 0; i < 9; i++) p.shape([[-0.48 + i * 0.09, 97], [-0.435 + i * 0.09, 86], [-0.39 + i * 0.09, 97]], "#5d1a78"); p.block(0.36, 0.7, 0, 180, "#8a1c86"); for (const z of [-0.62, -0.1, 0.18, 0.54]) p.ring(z); p.line(-0.78, 0.7, 50); p.line(-0.78, 0.7, 128); p.rivets(-0.76, 0.34, 53, 53, 40); p.rivets(-0.76, 0.34, 131, 131, 40); for (let i = 0; i < 150; i++) { p.col.fillStyle = `rgba(190,120,230,${0.05 + p.rnd() * 0.13})`; p.col.beginPath(); p.col.arc(p.rnd() * p.W, p.rnd() * p.H, 2 + p.rnd() * 9, 0, TAU); p.col.fill(); } p.decal(0.5, 78, 0.075, p.number("7", "#eaf0ff", "#1c1238")); p.deck(-0.6, 0.08, star(8, 0.5, "#eaf0ff")); }, { rough: 0.24, metal: 0.1 });
  },
  /* Green arrow with bow-shaped wings and feather tail. */
  robinhood: () => {
    const s = base(new Ship("robinhood"), { trim: 0xd9e7b0, accent: 0x9be02a, metal: 0xa6ada2, dark: 0x0f2417, seat: 0x3a2a18, pad: 0x2b1d10, hot: 0xb8ff3d, lamp: 0xf0ffd0 }); s.mat("wood", 0x6b4220, 0.55, 0).mat("feather", 0xe9f0dc, 0.6, 0); const C = { z: 0.04, len: 0.33, wide: 0.195, floor: -0.16 };
    s.hull({ shape: () => round(1.75), keys: [[-1.06, 0.004, 0.004, 0.004, -0.12], [-0.86, 0.09, 0.075, 0.07, -0.115], [-0.5, 0.18, 0.16, 0.14, -0.09], [-0.1, 0.24, 0.22, 0.2, -0.07], [0.3, 0.25, 0.22, 0.2, -0.065], [0.62, 0.22, 0.17, 0.17, -0.08], [0.82, 0.19, 0.13, 0.13, -0.1]], cockpit: C, rows: 64 });
    // Steel arrowhead over the nose
    const head = [[0, -1.075], [0.175, -0.76], [0.07, -0.8], [0, -0.74]]; for (const roll of [0, Math.PI / 2]) { const ex = (p) => p.map(([x, y]) => [x, -y]); s.add("metal", plate(ex([...head, ...head.slice(1, 3).reverse().map(([x, z]) => [-x, z])]), 0.004, 0.014).rotateX(-Math.PI / 2).translate(0, 0, 0), { at: [0, -0.12, 0], rot: [0, 0, roll], scale: roll ? [0.72, 0.72, 1] : [1, 1, 1] }); }
    for (const z of [-0.7, -0.67, -0.64]) s.band("wood", z, 0.022, 0.012);
    // Bow: laminated limb each side with a string back to the tail
    const limb = [[0.2, -0.06, -0.38], [0.34, -0.02, -0.4], [0.47, 0.0, -0.3], [0.55, -0.02, -0.1], [0.57, -0.04, 0.08], [0.615, -0.045, 0.17]]; s.add("wood", tubeAlong(new T.CatmullRomCurve3(limb.map((p) => V(...p))).getSpacedPoints(24), (v) => 0.034 * (1 - 0.55 * v), 10), { mirror: true }); s.add("accent", tubeAlong(new T.CatmullRomCurve3(limb.map(([x, y, z]) => V(x, y + 0.006, z - 0.022))).getSpacedPoints(24), (v) => 0.022 * (1 - 0.5 * v), 8), { mirror: true }); s.add("feather", tubeAlong([V(0.605, -0.045, 0.15), V(0.42, -0.05, 0.36), V(0.22, -0.055, 0.58)], 0.0045, 5), { mirror: true }); for (const k of [0.18, 0.5, 0.82]) { const p = new T.CatmullRomCurve3(limb.map((q) => V(...q))).getPointAt(k), t = new T.CatmullRomCurve3(limb.map((q) => V(...q))).getTangentAt(k); s.add("trim", new T.TorusGeometry(0.033 * (1.05 - 0.5 * k) + 0.006, 0.007, 6, 18).applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0, 0, 1), t)), { at: p.toArray(), mirror: true }); }
    // Tail feathers, three vanes made of separate barbs
    for (const [r0, t0, mir] of [[[0, 0.1, 0.5], [0, 0.42, 0.72], false], [[0.2, -0.02, 0.48], [0.5, 0.16, 0.74], true], [[0.17, -0.18, 0.46], [0.42, -0.34, 0.7], true]]) { const n = 5; for (let i = 0; i < n; i++) { const u = i / (n - 1), dz = mix(-0.02, 0.22, u), sh = 1 - 0.18 * u; s.wing(i === 0 ? "accent" : i === n - 1 ? "feather" : i % 2 ? "leaf" : "accent", [r0[0], r0[1], r0[2] + dz * 0.8], [mix(r0[0], t0[0], sh), mix(r0[1], t0[1], sh), t0[2] + dz], 0.15, 0.09, { mirror: mir, thick: 0.05, rows: 7 }); } }
    s.mat("leaf", 0x1f7a34, 0.4, 0);
    exhaustDeck(s, -0.1, 0.82, 0.19, 0.13); s.bell([0.18, -0.1, 1.0], 0.085, { mirror: true, len: 0.24 }); s.bell([0, -0.1, 0.86], 0.07, { len: 0.16 }); s.thrusters({ L: [-0.18, -0.1, 1], R: [0.18, -0.1, 1], C: [0, -0.1, 0.86] });
    s.rail("trim", 0.8, -0.6, -0.3, 0.012, 0.008); lampPod(s, 1.2, -0.52, { r: 0.022 }); vent(s, 1.0, 0.52, { w: 0.1, h: 0.05 }); s.screen(C, { high: 0.1 }); s.yoke([0, 0, 0.1]);
    return s.paint("#17652b", (p) => { p.shape([[-1.06, 0], [-0.3, 0], [0.82, 40], [0.82, 62], [-0.5, 30]], "#9be02a"); p.shape([[-0.5, 90], [0.82, 74], [0.82, 80], [-0.4, 96]], "#e9f0dc"); p.block(-1.06, 0.82, 136, 180, "#0f3a1b"); for (let i = 0; i < 9; i++) p.shape([[-0.5 + i * 0.14, 137], [-0.43 + i * 0.14, 122], [-0.36 + i * 0.14, 137]], "#0f3a1b"); for (const z of [-0.36, 0.42, 0.62]) p.ring(z); p.line(-0.6, 0.82, 66); p.line(-0.6, 0.82, 118); p.rivets(-0.34, 0.8, 69, 69, 34); p.decal(0.54, 96, 0.075, p.number("8", "#ffffff", "#0f3a1b")); p.decal(-0.5, 70, 0.07, (g) => { g.fillStyle = "#e9f0dc"; g.beginPath(); g.moveTo(-0.9, 0.6); g.quadraticCurveTo(-0.5, -0.7, 0.95, -0.6); g.quadraticCurveTo(0.5, 0.5, -0.9, 0.6); g.fill(); }); }, { rough: 0.3 });
  },
  /* Navy six-sided speedboat with silver rails. */
  cryptocom: () => {
    const s = base(new Ship("cryptocom"), { trim: 0xd5dae2, accent: 0x12285c, metal: 0xb4bac4, dark: 0x0b1226, seat: 0x3d4250, hot: 0x66a6ff, lamp: 0xe4efff }); s.mat("silver", 0xdfe3ea, 0.22, 0.85); const C = { z: 0.02, len: 0.33, wide: 0.215, floor: -0.16, square: 3.4 };
    const deck = (a) => { const pts = [[0, 0.8], [0.62, 0.78], [1, 0.12], [0.86, -0.5], [0.42, -1], [0, -1]]; const d = [Math.sin(a), Math.cos(a)], m = Math.sign(d[0]) || 1; const x = Math.abs(d[0]), y = d[1]; let best = 1; for (let i = 0; i < pts.length - 1; i++) { const [ax, ay] = pts[i], [bx, by] = pts[i + 1], ex = bx - ax, ey = by - ay, den = x * ey - y * ex; if (Math.abs(den) < 1e-9) continue; const t = (ax * ey - ay * ex) / den, k = (ax * y - ay * x) / den; if (t > 0 && k >= -1e-6 && k <= 1 + 1e-6) { best = t; break; } } return [m * x * best, y * best]; };
    s.hull({ shape: () => deck, around: 96, keys: [[-1.06, 0.06, 0.03, 0.05, 0.0], [-1.0, 0.13, 0.06, 0.1, -0.005], [-0.7, 0.29, 0.13, 0.21, -0.03], [-0.3, 0.37, 0.2, 0.27, -0.05], [0.2, 0.39, 0.24, 0.28, -0.06], [0.62, 0.36, 0.22, 0.26, -0.05], [0.8, 0.33, 0.2, 0.24, -0.04]], cockpit: C });
    s.rail("silver", 1.45, -1.04, 0.79, 0.045, 0.02); s.rail("silver", 0.68, -0.98, -0.3, 0.022, 0.012); s.rail("silver", 2.72, -0.9, 0.7, 0.03, 0.02); s.add("silver", new T.SphereGeometry(0.075, 24, 14), { at: [0, -0.01, -1.035], scale: [1, 0.62, 0.55] });
    exhaustDeck(s, -0.06, 0.8, 0.33, 0.2); s.bell([0.16, 0.025, 0.867], 0.068, { mirror: true, len: 0.16 }); s.add("silver", lathe([[0.06, -0.4], [0.095, -0.3], [0.108, -0.16], [0.1, -0.05]], 32, 1), { at: [0.4, -0.1, 0.861], mirror: true }); s.bell([0.4, -0.1, 0.861], 0.088, { mirror: true, len: 0.16 });
    s.thrusters({ L: [-0.16, 0.025, 0.867], R: [0.16, 0.025, 0.867], L2: [-0.4, -0.1, 0.861], R2: [0.4, -0.1, 0.861] });
    s.wing("accent", [0.24, 0.1, 0.56], [0.42, 0.4, 0.86], 0.36, 0.18, { edge: "silver", tipMat: "silver", tipAt: 0.84 }); s.wing("accent", [0.34, -0.14, 0.4], [0.6, -0.24, 0.62], 0.36, 0.2, { edge: "silver", tipMat: "silver", tipAt: 0.84 }); s.wing("dark", [0, -0.28, 0.35], [0, -0.38, 0.5], 0.3, 0.2, { mirror: false });
    // Shield crest on the bow
    const crest = [[0, -0.12], [0.1, -0.07], [0.1, 0.05], [0, 0.13], [-0.1, 0.05], [-0.1, -0.07]]; s.stick("silver", plate(crest, 0.006, 0.006), 0.0001, -0.62, { lift: 0.0, spin: Math.PI }); s.stick("accent", plate(crest.map(([x, y]) => [x * 0.72, y * 0.72]), 0.006, 0.004), 0.0001, -0.62, { lift: 0.01, spin: Math.PI }); s.stick("silver", lathe([[0.034, 0], [0.034, 0.01], [0.022, 0.018], [0.0005, 0.02]], 6), 0.0001, -0.62, { lift: 0.018 });
    lampPod(s, 1.05, -0.78, { r: 0.024, mat: "silver" }); vent(s, 0.42, 0.56, { w: 0.14, h: 0.08 }); s.bolts("trim", 0.72, 20); s.screen(C, { high: 0.11 }); s.yoke([0, 0.01, 0.08]);
    return s.paint("#12285c", (p) => { p.block(-1.06, 0.8, 122, 180, "#c9cfd9", { r: 0.3, m: 0.8 }); p.shape([[-0.96, 40], [-0.3, 52], [0.8, 52], [0.8, 58], [-0.3, 58]], "#c9cfd9", { r: 0.3, m: 0.8 }); p.shape([[0.36, 60], [0.5, 60], [0.66, 116], [0.52, 116]], "#c9cfd9", { r: 0.3, m: 0.8 }); p.shape([[0.54, 60], [0.58, 60], [0.74, 116], [0.7, 116]], "#c9cfd9", { r: 0.3, m: 0.8 }); for (const z of [-0.74, -0.38, 0.4]) p.ring(z); p.line(-0.9, 0.8, 90); p.line(-0.9, 0.8, 150); p.rivets(-0.7, 0.36, 113, 113, 36); p.hatch(-0.1, 134, 0.2, 14); p.decal(-0.42, 104, 0.075, p.number("9", "#e8edf5")); }, { rough: 0.2, metal: 0.25 });
  },
};

/** The lines in space: every planet's real orbit, and the routes rockets are flying between Earth and Mars. */
import * as THREE from "three";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { type Lane, lane, type Polar } from "./lanes";

type Au = { x: number; y: number; z: number };
type Body = { name?: string; el: { a: number }; colour: number; body: THREE.Object3D };
type Opt = { scene: THREE.Scene; at: (el: object, jd: number) => Au; toScene: (x: number, y: number, z: number) => THREE.Vector3; day: () => number; planets: Body[]; earth: Body; mars: Body; phone: boolean };
export type Route = { curve: THREE.CatmullRomCurve3; end: THREE.Vector3; days: number; lands: Date; fast: boolean; used: number };
const GO = 0x6fe3c0, HOME = 0xffa25e, FAST = 0xffd23f;

export function drawPaths(o: Opt) {
  const res = new THREE.Vector2(1, 1), mats: LineMaterial[] = [], group = new THREE.Group(); o.scene.add(group);
  const mat = (p: ConstructorParameters<typeof LineMaterial>[0]) => { const m = new LineMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, fog: false, ...p }); m.resolution = res; mats.push(m); return m; };
  const line = (m: LineMaterial) => { const l = new Line2(new LineGeometry(), m); l.frustumCulled = false; l.raycast = () => {}; group.add(l); return l; };
  const set = (l: Line2, p: number[], c?: number[]) => { l.geometry.dispose(); const g = new LineGeometry(); g.setPositions(p); if (c) g.setColors(c); l.geometry = g; l.computeLineDistances(); };

  // Each orbit is brightest just behind its planet and fades away around the loop, like a wake.
  const loops = o.planets.map((b) => ({ ...b, home: b.body === o.earth.body || b.body === o.mars.body, lit: 0, l: line(mat({ vertexColors: true, opacity: 0, linewidth: o.phone ? 1.4 : 1.8 })) }));
  // Earth and Mars stay drawn, since that is where the rockets fly. The rest wait, faint, until you point at their planet.
  let show = true, lit = "", until = 0;
  const where = new THREE.Vector3();
  const orbits = () => {
    const jd = o.day();
    for (const { el, colour, l } of loops) {
      const N = 256, year = 365.25636 * el.a ** 1.5, p: number[] = [], c: number[] = [], k = new THREE.Color(colour);
      for (let i = 0; i <= N; i++) { const q = o.at(el, jd - (year * i) / N), v = o.toScene(q.x, q.y, q.z), f = 0.035 + 0.8 * (1 - i / N) ** 3; p.push(v.x, v.y, v.z); c.push(k.r * f, k.g * f, k.b * f); }
      set(l, p, c);
    }
  };

  const polar = (el: object, jd: number): Polar => { const q = o.at(el, jd); return { r: Math.hypot(q.x, q.z), a: Math.atan2(q.z, q.x), y: q.y }; };
  const routes = new Map<string, { r: Route; l: Line2; m: LineMaterial; ghost: THREE.Group; skin: THREE.MeshStandardMaterial; ring: THREE.Mesh }>();
  const raw = new Map<string, { at: number; v: Lane | null }>();
  const plan = (home: boolean, fast: boolean) => {
    const key = `${home}${fast}`, had = raw.get(key), jd = o.day(); if (had && Math.abs(jd - had.at) < 0.5) return had.v;
    const A = home ? o.mars : o.earth, B = home ? o.earth : o.mars, v = lane(polar(A.el, jd), (d) => polar(B.el, jd + d), fast ? "shortcut" : "classic"); raw.set(key, { at: jd, v }); return v;
  };
  /** The path for a trade: `home` for sells, `fast` for the shortcut. */
  const route = (home: boolean, fast: boolean): Route | null => {
    let v = plan(home, fast); if (!v && fast) { fast = false; v = plan(home, false); }
    if (!v) return null;
    const key = `${home}${fast}`, had = routes.get(key); if (had) { had.r.used = performance.now(); return had.r; }
    const from = home ? o.mars : o.earth, to = home ? o.earth : o.mars, pts = v.pts.map((p) => o.toScene(...p)), end = pts[pts.length - 1]!.clone();
    const R = (b: Body) => (b.body.userData.radius as number) || 4;
    // Start and stop at the surface, not the middle.
    const trim = (list: THREE.Vector3[], c: THREE.Vector3, r: number) => { while (list.length > 8 && list[1]!.distanceTo(c) < r) list.splice(1, 1); const d = list[1]!.clone().sub(c).normalize(); list[0] = c.clone().addScaledVector(d, r); };
    trim(pts, from.body.position, R(from) + 1.3); pts.reverse(); trim(pts, end, R(to) + 1.5); pts.reverse();
    const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal", 0.5), colour = fast ? FAST : home ? HOME : GO, m = mat({ color: colour, linewidth: o.phone ? 1.5 : 1.8, dashed: true, dashSize: 1.6, gapSize: 2.6, opacity: 0 }), l = line(m), p: number[] = [];
    for (const q of curve.getPoints(260)) p.push(q.x, q.y, q.z); set(l, p);
    // The planet as it will be on landing day: a see-through copy waiting at the end of the line.
    const src = (to.body.userData.mesh as THREE.Mesh).material as THREE.MeshStandardMaterial, skin = new THREE.MeshStandardMaterial({ map: src.map, transparent: true, opacity: 0, roughness: 1, depthWrite: false }), ghost = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(R(to) * 1.32, R(to) * 1.4, 72), new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }));
    ghost.add(new THREE.Mesh(new THREE.SphereGeometry(R(to), 48, 32), skin), ring); ghost.position.copy(end);
    const lands = new Date(Date.now() + v.days * 864e5), day = lands.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }), who = home ? "Earth" : "Mars";
    ghost.userData.info = { name: `${who} on ${day}`, blurb: `${who} keeps moving, so a rocket leaving today aims here, where ${who} will be in ${v.days} days.`, more: fast ? "This is the shortcut: a fast lane an astronomer found by following the old orbit of asteroid 2001 CA21." : "This is the classic route, the one that burns the least fuel." };
    group.add(ghost);
    const r: Route = { curve, end, days: v.days, lands, fast, used: performance.now() }; routes.set(key, { r, l, m, ghost, skin, ring }); return r;
  };
  const drop = (key: string) => { const q = routes.get(key)!; q.l.removeFromParent(); q.l.geometry.dispose(); q.m.dispose(); mats.splice(mats.indexOf(q.m), 1); q.ghost.removeFromParent(); q.ghost.children.forEach((c) => (c as THREE.Mesh).geometry.dispose()); q.skin.dispose(); routes.delete(key); };
  orbits();
  let next = 0;
  return {
    route,
    /** Light the orbit of the planet with this name for a while. */ light(name: string) { const q = loops.find((b) => (b.name && name.startsWith(b.name)) || ""); if (q) { lit = q.name!; until = performance.now() + 2600; } },
    get shown() { return show; }, set shown(v: boolean) { show = v; },
    /** Places a click can land on. */ targets: () => [...routes.values()].filter((q) => q.skin.opacity > 0.1).map((q) => q.ghost),
    /** The distances changed, so draw everything again. */ redraw() { orbits(); for (const k of [...routes.keys()]) drop(k); },
    tick(dt: number, w: number, h: number, flying: Set<Route>, cam: THREE.Camera) {
      res.set(w, h); const now = performance.now(); if (now > next) { next = now + 6e5; orbits(); }
      for (const q of loops) {
        const R = (q.body.userData.radius as number) || 4, d = cam.position.distanceTo(q.body.getWorldPosition(where)) / R, on = q.name === lit && now < until;
        // Close to any planet its own line steps aside, so nothing cuts across the view.
        const close = THREE.MathUtils.smoothstep(d, 5, 16), want = show ? (on ? 1 : q.home ? 0.55 : 0.09) * close : 0; q.lit = THREE.MathUtils.damp(q.lit, want, on ? 9 : 3, dt);
        const m = q.l.material as LineMaterial; m.opacity = q.lit; m.linewidth = (o.phone ? 1.3 : 1.5) + q.lit * 0.9; q.l.visible = q.lit > 0.004;
      }
      for (const [k, q] of routes) {
        const on = flying.has(q.r); if (on) q.r.used = now; const to = on ? 1 : 0, s = q.ghost.userData.s = THREE.MathUtils.damp((q.ghost.userData.s as number) || 0, to, 2.2, dt);
        q.m.opacity = 0.62 * s; q.m.dashOffset -= dt * 2.4; q.skin.opacity = 0.42 * s; (q.ring.material as THREE.MeshBasicMaterial).opacity = (0.5 + 0.25 * Math.sin(now / 420)) * s; q.ring.quaternion.copy(cam.quaternion); q.ghost.visible = s > 0.01;
        if (!on && now - q.r.used > 9000) drop(k);
      }
    },
  };
}

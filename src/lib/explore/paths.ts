/** How trades fly between Earth and Mars: a smooth arc from one planet's surface to the other, with nothing drawn. */
import * as THREE from "three";
import { type Lane, lane, type Polar } from "./lanes";

type Au = { x: number; y: number; z: number };
type Body = { el: { a: number }; body: THREE.Object3D };
type Opt = { at: (el: object, jd: number) => Au; day: () => number; earth: Body; mars: Body };
export type Route = { curve: THREE.CatmullRomCurve3; end: THREE.Vector3; days: number; fast: boolean };

export function flightPaths(o: Opt) {
  const polar = (el: object, jd: number): Polar => { const q = o.at(el, jd); return { r: Math.hypot(q.x, q.z), a: Math.atan2(q.z, q.x), y: q.y }; };
  // The real trip, worked out once a day, tells us how long it would take. What you watch is the arc below.
  const trips = new Map<string, { at: number; v: Lane | null }>();
  const trip = (home: boolean, fast: boolean) => {
    const key = `${home}${fast}`, had = trips.get(key), jd = o.day(); if (had && Math.abs(jd - had.at) < 0.5) return had.v;
    const A = home ? o.mars : o.earth, B = home ? o.earth : o.mars, v = lane(polar(A.el, jd), (d) => polar(B.el, jd + d), fast ? "shortcut" : "classic"); trips.set(key, { at: jd, v }); return v;
  };
  const size = (b: Body) => (b.body.userData.radius as number) || 4;
  return {
    /** The path for a trade: `home` for sells, `fast` for the biggest trades. It ends at the planet you can see. */
    route(home: boolean, fast: boolean): Route {
      let v = trip(home, fast); if (!v && fast) { fast = false; v = trip(home, false); }
      const from = home ? o.mars : o.earth, to = home ? o.earth : o.mars, a = from.body.position, b = to.body.position, ra = Math.hypot(a.x, a.z), rb = Math.hypot(b.x, b.z), ta = Math.atan2(a.z, a.x);
      // Go round the Sun the short way, swinging out a little, so the arc never cuts through it.
      const turn = Math.atan2(Math.sin(Math.atan2(b.z, b.x) - ta), Math.cos(Math.atan2(b.z, b.x) - ta)), gap = a.distanceTo(b), lift = gap * (fast ? 0.05 : 0.1), side = Math.abs(turn) < 0.5 ? gap * (fast ? 0.05 : 0.12) : 0, pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 48; i++) { const t = i / 48, e = Math.sin(Math.PI * t), w = ta + turn * t + ((home ? -1 : 1) * side * e) / Math.max(20, (ra + rb) / 2), r = ra + (rb - ra) * (t * t * (3 - 2 * t)); pts.push(new THREE.Vector3(Math.cos(w) * r, a.y + (b.y - a.y) * t + lift * e, Math.sin(w) * r)); }
      // Start and stop at the surface, not the middle.
      const trim = (c: THREE.Vector3, r: number) => { while (pts.length > 8 && pts[1]!.distanceTo(c) < r) pts.splice(1, 1); pts[0] = c.clone().addScaledVector(pts[1]!.clone().sub(c).normalize(), r); };
      trim(a, size(from) + 1.3); pts.reverse(); trim(b, size(to) + 1.5); pts.reverse();
      return { curve: new THREE.CatmullRomCurve3(pts, false, "centripetal", 0.5), end: b.clone(), days: v?.days ?? 0, fast };
    },
  };
}

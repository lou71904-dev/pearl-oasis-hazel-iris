/** The little track map: the whole lap from above with every racer on it. */
import type * as THREE from "three";
import { pickedRacer, racerOf } from "./front/roster";

const NS = "http://www.w3.org/2000/svg";
/** Lap outline fitted to a 0 to 100 box. */
export function fitOutline(curve: THREE.Curve<THREE.Vector3>, n = 120) {
  const pts = Array.from({ length: n }, (_, i) => curve.getPointAt(i / n));
  const xs = pts.map((p) => p.x), zs = pts.map((p) => p.z);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const k = 100 / Math.max(x1 - x0, z1 - z0, 1);
  // Seen from above with the camera behind the ship, so the map is not mirrored.
  const at = (x: number, z: number): [number, number] => [50 + (x - (x0 + x1) / 2) * k, 50 + (z - (z0 + z1) / 2) * k];
  return { at, pts: pts.map((p) => at(p.x, p.z)) };
}

export function mountTrackMap(host: Element, curve: THREE.Curve<THREE.Vector3>, ids: readonly string[]) {
  const { at, pts } = fitOutline(curve);
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "l3c-map");
  svg.setAttribute("viewBox", "-7 -7 114 114");
  svg.setAttribute("aria-hidden", "true");
  const d = `M${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}Z`;
  const [ax, ay] = pts[0]!, [bx, by] = pts[1]!;
  const l = Math.hypot(bx - ax, by - ay) || 1;
  const nx = (-(by - ay) / l) * 5.5, ny = ((bx - ax) / l) * 5.5;
  svg.innerHTML = `<path class="u" d="${d}"/><path class="r" d="${d}"/><path class="st" d="M${ax - nx} ${ay - ny}L${ax + nx} ${ay + ny}"/>` +
    ids.map((id) => `<circle class="o" r="4" fill="${racerOf(id).color}"/>`).join("") + `<circle class="p" r="6.2" fill="${pickedRacer().color}"/>`;
  const dots = [...svg.querySelectorAll("circle")];
  host.append(svg);
  let wait = 0;
  return {
    update: (dt: number, me: THREE.Vector3, rivals: readonly { position: THREE.Vector3 }[]) => {
      wait -= dt;
      if (wait > 0) return;
      wait = 0.07;
      const put = (c: SVGCircleElement | undefined, p: THREE.Vector3) => {
        if (!c) return;
        const [x, y] = at(p.x, p.z);
        c.setAttribute("cx", x.toFixed(1));
        c.setAttribute("cy", y.toFixed(1));
      };
      rivals.forEach((r, i) => put(dots[i], r.position));
      put(dots[dots.length - 1], me);
    },
  };
}

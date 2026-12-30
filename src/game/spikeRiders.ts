/**
 * Pilots that react. Each one is four pieces (body, head, two arms) with the pivots set in the file,
 * so leaning, looking round and cheering need no skeleton.
 */
import * as THREE from "three";

type Rider = {
  root: THREE.Object3D;
  id: string;
  head: THREE.Object3D | null;
  armL: THREE.Object3D | null;
  armR: THREE.Object3D | null;
  at: THREE.Vector3;
  fwd: THREE.Vector3;
  heading: number;
  speed: number;
  turn: number;
  look: number;
  cheer: number;
  phase: number;
  fresh: boolean;
};
const riders = new Set<Rider>();

export function addRider(root: THREE.Object3D, id: string) {
  const r: Rider = {
    root, id,
    head: root.getObjectByName("head") ?? null,
    armL: root.getObjectByName("armL") ?? null,
    armR: root.getObjectByName("armR") ?? null,
    at: new THREE.Vector3(), fwd: new THREE.Vector3(), heading: 0, speed: 0, turn: 0, look: 0, cheer: 0,
    phase: id.length * 1.7 + id.charCodeAt(0), fresh: true,
  };
  if (r.head) riders.add(r);
}
export const clearRiders = () => riders.clear();

const p = new THREE.Vector3();
const near = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
let clock = 0;

/** Call once per drawn frame. cheering names the pilots with their arms up. */
export function stepRiders(dt: number, s: { racing: boolean; cheering: (id: string) => boolean }) {
  if (dt <= 0) return;
  clock += dt;
  const ease = (rate: number) => 1 - Math.exp(-rate * dt);
  for (const r of riders) {
    r.root.getWorldPosition(p);
    // Ships point down their own -Z.
    r.fwd.set(0, 0, -1).transformDirection(r.root.matrixWorld);
    const heading = Math.atan2(r.fwd.x, r.fwd.z);
    const moved = p.distanceTo(r.at);
    if (!r.fresh && moved < 12) {
      const rate = near(heading - r.heading) / dt;
      r.speed += (moved / dt - r.speed) * ease(4);
      r.turn += (Math.max(-1, Math.min(1, rate * 1.05)) - r.turn) * ease(7);
    }
    r.fresh = false;
    r.heading = heading;
    r.at.copy(p);
  }
  for (const r of riders) {
    // Someone alongside is worth a glance, but not a stare.
    let glance = 0;
    let best = 9;
    const hx = Math.sin(r.heading);
    const hz = Math.cos(r.heading);
    for (const o of riders) {
      if (o === r) continue;
      const dx = o.at.x - r.at.x;
      const dz = o.at.z - r.at.z;
      const d = Math.hypot(dx, dz);
      if (d > best || d < 0.6) continue;
      const ang = near(Math.atan2(dx, dz) - Math.atan2(hx, hz));
      if (Math.abs(ang) > 2.2 || Math.abs(ang) < 0.35) continue;
      best = d;
      glance = Math.max(-1.05, Math.min(1.05, ang));
    }
    const beat = Math.sin(clock * 0.55 + r.phase) + Math.sin(clock * 0.31 + r.phase * 2.3);
    if (beat < (s.racing ? 0.35 : -0.6)) glance = 0;
    if (!s.racing && glance === 0) glance = 0.28 * Math.sin(clock * 0.8 + r.phase);
    r.look += (glance - r.look) * ease(5);
    r.cheer += ((s.cheering(r.id) ? 1 : 0) - r.cheer) * ease(5);
    const pace = Math.min(1, r.speed / 45);
    const hum = Math.sin(clock * 31 + r.phase) * 0.006 * pace;
    const breath = Math.sin(clock * 2.1 + r.phase) * 0.012;
    // Turning left is positive. The body goes into the turn, the eyes lead it, the head stays level.
    r.root.rotation.set(-0.07 * pace + 0.1 * r.cheer + hum, 0, r.turn * 0.17);
    r.root.position.y = 0.05 * r.cheer * Math.abs(Math.sin(clock * 7 + r.phase));
    if (r.head) r.head.rotation.set(0.05 * pace + breath + hum - 0.16 * r.cheer, r.turn * 0.38 + r.look * (1 - 0.6 * r.cheer), -r.turn * 0.12, "YXZ");
    const pump = 1.75 + 0.28 * Math.sin(clock * 9 + r.phase);
    if (r.armL) r.armL.rotation.set(-r.turn * 0.1 + pump * r.cheer, 0, 1.05 * r.cheer, "ZYX");
    if (r.armR) r.armR.rotation.set(r.turn * 0.1 + (pump + 0.1) * r.cheer, 0, -1.05 * r.cheer, "ZYX");
  }
}

import * as THREE from "three";
import { OFFROAD_WALL_M } from "./spikeCourses";
import { resolveSweepApi, newSweepFrame, sweepFrame, newSweepSample, type SweepApi } from "./spikeSweep";

/**
 * Spike Art r3 (T4 wiring) — shared off-road terrain height field. ONE rule used by the ground
 * disc (spikeOffroad.ts), the band and the décor (spikeDecor3d.ts), so nothing floats or sinks:
 *
 *   edgeDist ≤ wall : y = surfaceAt(t, lateral).y − UNDER_DROP (0.35)  (the banked road plane, extended
 *                     to the wall; the band strip sits 0.02 under the surface and covers this)
 *   edgeDist > wall : y = lerp(wallFootY − WALL_DROP, farY, smoothstep(wall + HUG_KEEP, wall + HUG_KEEP + HUG_BLEND))
 *                     wallFootY = surfaceAt(t, ±(hw + wall)).y (barrier base on the banked plane)
 *                     farY = inverse-distance blend of the centreline height (smooth hills far away)
 *
 * t / lateral come from a horizontal projection onto a 1 m frameAt LUT (spatial hash, then two
 * along-refinements), using the LOCAL halfWidthAt(t) (start straight ≈ 7.7 m, wall ≈ 12.7 m).
 * Uses Track Mesh's T1–T3 surfaceAt / frameAt (banked) when present, curve + flat otherwise.
 */
export const GROUND_UNDER_DROP = 0.35;
export const GROUND_WALL_DROP = 0.05;
/** Just behind the wall line (under / behind the barrier, which sinks 0.25) the ground stays lower,
 *  so coarse disc cells spanning the wall never poke above the band; eases to WALL_DROP by wall + 2.5. */
export const GROUND_WALL_NEAR_DROP = 0.22;
export const GROUND_HUG_KEEP = 2.0;
export const GROUND_HUG_BLEND = 18;
export const GROUND_FAR_DROP = 0.35;

export type GroundProjection = { t: number; lateral: number; hw: number; edgeDist: number; side: 1 | -1 };
export type GroundField = {
  wallM: number;
  /** Terrain height at world (x, z) (see rule above). */
  heightAt: (x: number, z: number) => number;
  /** One sample, no off-road blur. The disc uses this so a phone can leave the loading screen. */
  heightAtQuick: (x: number, z: number) => number;
  /** heightAtQuick plus the distance past the road edge, from the same lookup. */
  sampleQuick: (x: number, z: number) => { y: number; edgeDist: number };
  /** Road-plane (surfaceAt) height at the projection of (x, z) — for flush road-edge markings. */
  surfaceYAt: (x: number, z: number) => number;
  project: (x: number, z: number, out?: GroundProjection) => GroundProjection;
};

const cache = new WeakMap<object, Map<number, GroundField>>();

export function groundFieldFor(curve: THREE.Curve<THREE.Vector3>, opts: SweepApi & { wallM?: number } = {}): GroundField {
  const wallM = opts.wallM ?? OFFROAD_WALL_M;
  const noOverride = !opts.frameAt && !opts.surfaceAt && !opts.halfWidthAt;
  if (noOverride) {
    const hit = cache.get(curve)?.get(wallM);
    if (hit) return hit;
  }
  const f = buildField(curve, opts, wallM);
  if (noOverride) {
    let m = cache.get(curve);
    if (!m) cache.set(curve, (m = new Map()));
    m.set(wallM, f);
  }
  return f;
}

function buildField(curve: THREE.Curve<THREE.Vector3>, over: SweepApi, wallM: number): GroundField {
  const api = resolveSweepApi(curve, over);
  const len = curve.getLength();
  const N = Math.max(256, Math.ceil(len));
  const px = new Float64Array(N), py = new Float64Array(N), pz = new Float64Array(N);
  const rx = new Float64Array(N), rz = new Float64Array(N), hwA = new Float64Array(N);
  const fr = newSweepFrame();
  const CELL = 8;
  // Number keys: this lookup runs millions of times while the ground is built.
  const grid = new Map<number, number[]>();
  const key = (gx: number, gz: number) => (gx + 8192) * 16384 + (gz + 8192);
  for (let i = 0; i < N; i++) {
    sweepFrame(curve, api, i / N, fr);
    px[i] = fr.pos.x; py[i] = fr.pos.y; pz[i] = fr.pos.z;
    const th = Math.hypot(fr.tangent.x, fr.tangent.z) || 1;
    rx[i] = -fr.tangent.z / th;
    rz[i] = fr.tangent.x / th;
    hwA[i] = api.halfWidthAt(i / N);
    const k = key(Math.floor(fr.pos.x / CELL), Math.floor(fr.pos.z / CELL));
    let l = grid.get(k);
    if (!l) grid.set(k, (l = []));
    l.push(i);
  }
  const S = newSweepSample();
  const surfY = (t: number, lat: number) => {
    if (api.surfaceAt) return api.surfaceAt(t, lat, S).y;
    sweepFrame(curve, api, t, fr);
    return fr.pos.y + fr.right.y * lat;
  };
  const nearestIdx = (x: number, z: number) => {
    const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
    let best = -1, bd = Infinity;
    for (let R = 2; R <= 8 && best < 0; R += 3) {
      for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) {
        const l = grid.get(key(gx + a, gz + b));
        if (!l) continue;
        for (const i of l) { const d = (px[i]! - x) ** 2 + (pz[i]! - z) ** 2; if (d < bd) { bd = d; best = i; } }
      }
    }
    if (best < 0) for (let i = 0; i < N; i++) { const d = (px[i]! - x) ** 2 + (pz[i]! - z) ** 2; if (d < bd) { bd = d; best = i; } }
    return best;
  };
  /**
   * Which deck this (x, z) belongs to. A pure nearest-point pick puts the
   * ground on the spiral overhead, so the terrain sheet lands in the lane
   * you're driving. A near-tie keeps the lower road; a clearly closer loop wins.
   * Hairpins were a hard flip between those two legs, so heightAt blends them.
   * Station (lowest deck) stays a hard pick: blending it would lift the floor
   * toward the spiral.
   */
  const lowestDeck = (curve as { userData?: { groundDeck?: string } }).userData?.groundDeck === "lowest";
  const LEG_SPLIT = 12;
  const LEG_BLEND = 6;
  const LEG_HARD = 8;
  /** How far past the 40 m / corridor gate a rejected leg still blends, in metres. */
  const LEG_SOFT = 8;
  const candI = new Int32Array(1024);
  const candD = new Float64Array(1024);
  const candY = new Float64Array(1024);
  const softI = new Int32Array(16);
  const softD = new Float64Array(16);
  const softY = new Float64Array(16);
  const softO = new Float64Array(16);
  let altI = -1;
  let altD = 0;
  let altFade = 1;
  let bestD = 0;
  let softN = 0;
  const differentLeg = (i: number, j: number) => {
    const di = Math.abs(i - j);
    return Math.min(di, N - di) > LEG_SPLIT;
  };
  const considerSoft = (i: number, d: number, y: number, overflow: number) => {
    if (!(overflow > 0) || overflow > LEG_SOFT) return;
    if (softN < softI.length) {
      softI[softN] = i; softD[softN] = d; softY[softN] = y; softO[softN] = overflow; softN++;
      return;
    }
    let worst = 0;
    for (let k = 1; k < softI.length; k++) if (softD[k]! > softD[worst]!) worst = k;
    if (d >= softD[worst]!) return;
    softI[worst] = i; softD[worst] = d; softY[worst] = y; softO[worst] = overflow;
  };
  const pickDeck = (x: number, z: number) => {
    altI = -1;
    altFade = 1;
    softN = 0;
    const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
    const R = lowestDeck ? 8 : 5;
    const reach2 = (lowestDeck ? 70 : 40) ** 2;
    let best = -1, bD = Infinity, bestY = Infinity;
    let candN = 0;
    for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) {
      const l = grid.get(key(gx + a, gz + b));
      if (!l) continue;
      for (const i of l) {
        const dx = px[i]! - x, dz = pz[i]! - z;
        const d2 = dx * dx + dz * dz;
        if (d2 > reach2) continue;
        const y = py[i]!;
        const d = Math.sqrt(d2);
        if (lowestDeck) {
          // Station's height grid holds one height. Stay on the lowest deck and let the deck GLBs carry the upper ones.
          if (best < 0 || y < bestY - 0.35 || (y <= bestY + 0.35 && d < bD)) {
            best = i; bD = d; bestY = y;
          }
          continue;
        }
        const lat = dx * -rx[i]! + dz * -rz[i]!;
        const lim = hwA[i]! + wallM + 3;
        if (Math.abs(lat) > lim) {
          considerSoft(i, d, y, Math.abs(lat) - lim);
          continue;
        }
        if (candN < candI.length) {
          candI[candN] = i;
          candD[candN] = d;
          candY[candN] = y;
          candN++;
        }
        if (best < 0 || d < bD - 6) {
          best = i; bD = d; bestY = y;
        } else if (d < bD + 4 && y < bestY - 8) {
          best = i; bD = d; bestY = y;
        } else if (d < bD && Math.abs(y - bestY) < 8) {
          best = i; bD = d; bestY = y;
        }
      }
    }
    if (best < 0) best = nearestIdx(x, z);
    if (best >= 0 && !(bD < Infinity)) bD = Math.hypot(px[best]! - x, pz[best]! - z);
    bestD = bD;
    if (!lowestDeck && best >= 0) {
      let aI = -1, aD = Infinity, aY = Infinity;
      for (let k = 0; k < candN; k++) {
        const i = candI[k]!;
        if (!differentLeg(i, best)) continue;
        const d = candD[k]!;
        const y = candY[k]!;
        if (aI < 0 || d < aD - 6) {
          aI = i; aD = d; aY = y;
        } else if (d < aD + 4 && y < aY - 8) {
          aI = i; aD = d; aY = y;
        } else if (d < aD && Math.abs(y - aY) < 8) {
          aI = i; aD = d; aY = y;
        }
      }
      if (aI >= 0 && Math.abs(py[best]! - py[aI]!) < LEG_HARD) {
        altI = aI;
        altD = aD;
      }
      // No in-range partner: the other leg was past 40 m. Look a little further
      // so the nearest-sample fallback doesn't step.
      if (altI < 0 && candN === 0) {
        const reachFar = 40 + LEG_SOFT;
        const reachFar2 = reachFar * reachFar;
        const Rf = 8;
        for (let a = -Rf; a <= Rf; a++) for (let b = -Rf; b <= Rf; b++) {
          const l = grid.get(key(gx + a, gz + b));
          if (!l) continue;
          for (const i of l) {
            const dx = px[i]! - x, dz = pz[i]! - z;
            const d2 = dx * dx + dz * dz;
            if (d2 > reachFar2 || d2 <= 40 * 40) continue;
            const lat = dx * -rx[i]! + dz * -rz[i]!;
            const lim = hwA[i]! + wallM + 3;
            const overflow = Math.max(Math.sqrt(d2) - 40, Math.abs(lat) - lim);
            considerSoft(i, Math.sqrt(d2), py[i]!, overflow);
          }
        }
      }
      if (altI < 0 && softN > 0) {
        let sI = -1, sD = Infinity, sY = Infinity, sO = 0;
        for (let k = 0; k < softN; k++) {
          const i = softI[k]!;
          if (!differentLeg(i, best)) continue;
          const y = softY[k]!;
          if (Math.abs(py[best]! - y) >= LEG_HARD) continue;
          const d = softD[k]!;
          if (sI < 0 || d < sD - 6) {
            sI = i; sD = d; sY = y; sO = softO[k]!;
          } else if (d < sD + 4 && y < sY - 8) {
            sI = i; sD = d; sY = y; sO = softO[k]!;
          } else if (d < sD && Math.abs(y - sY) < 8) {
            sI = i; sD = d; sY = y; sO = softO[k]!;
          }
        }
        if (sI >= 0) {
          altI = sI;
          altD = sD;
          altFade = 1 - THREE.MathUtils.smoothstep(sO, 0, LEG_SOFT);
        }
      }
    }
    // A building just outside the corridor must stay on the road it actually
    // sits beside. A farther loop was winning and dropping the ground by a deck.
    if (!lowestDeck && best >= 0) {
      const near = nearestIdx(x, z);
      if (near >= 0 && near !== best) {
        const nearD = Math.hypot(px[near]! - x, pz[near]! - z);
        if (nearD < 80 && nearD + 15 < bestD) {
          best = near;
          bestD = nearD;
          altI = -1;
          altFade = 1;
        }
      }
    }
    return best;
  };
  const rh = new THREE.Vector3();
  const projectSeed = (x: number, z: number, seed: number, out: GroundProjection) => {
    let t = seed / N;
    for (let it = 0; it < 2; it++) {
      sweepFrame(curve, api, t, fr);
      const th = Math.hypot(fr.tangent.x, fr.tangent.z) || 1;
      const al = ((x - fr.pos.x) * fr.tangent.x + (z - fr.pos.z) * fr.tangent.z) / th;
      t = (((t + al / len) % 1) + 1) % 1;
    }
    sweepFrame(curve, api, t, fr);
    rh.set(fr.right.x, 0, fr.right.z).normalize();
    // lateral along the (banked) right axis: horizontal offset / cos(bank)
    const hl = (x - fr.pos.x) * rh.x + (z - fr.pos.z) * rh.z;
    const cosB = Math.hypot(fr.right.x, fr.right.z) || 1;
    const lat = hl / cosB;
    const hw = api.halfWidthAt(t);
    out.t = t; out.lateral = lat; out.hw = hw; out.edgeDist = Math.abs(lat) - hw; out.side = lat >= 0 ? 1 : -1;
    return out;
  };
  const project = (x: number, z: number, out: GroundProjection = { t: 0, lateral: 0, hw: 0, edgeDist: 0, side: 1 }) =>
    projectSeed(x, z, pickDeck(x, z), out);
  const P: GroundProjection = { t: 0, lateral: 0, hw: 0, edgeDist: 0, side: 1 };
  const Q: GroundProjection = { t: 0, lateral: 0, hw: 0, edgeDist: 0, side: 1 };
  const yOf = (out: GroundProjection) => {
    if (out.edgeDist <= wallM) return surfY(out.t, out.lateral) - GROUND_UNDER_DROP;
    const near = 1 - THREE.MathUtils.smoothstep(out.edgeDist, wallM + 0.7, wallM + 2.5);
    const yW = surfY(out.t, out.side * (out.hw + wallM)) - (GROUND_WALL_DROP + (GROUND_WALL_NEAR_DROP - GROUND_WALL_DROP) * near);
    const drop = THREE.MathUtils.smoothstep(out.edgeDist, wallM + GROUND_HUG_KEEP, wallM + GROUND_HUG_KEEP + GROUND_HUG_BLEND) * 2;
    return yW - drop;
  };
  const rawAt = (x: number, z: number) => {
    const seed = pickDeck(x, z);
    const yA = yOf(projectSeed(x, z, seed, P));
    if (altI < 0) return yA;
    const yB = yOf(projectSeed(x, z, altI, Q));
    // w = 1 when seed A is 6 m closer, 0.5 on the bisector, 0 when B is 6 m closer.
    const w = THREE.MathUtils.smoothstep(altD - bestD, -LEG_BLEND, LEG_BLEND);
    const blended = yA * w + yB * (1 - w);
    // A partner that only just failed the 40 m / corridor gate fades in across LEG_SOFT metres.
    if (altFade >= 0.999) return blended;
    return yA * (1 - altFade) + blended * altFade;
  };
  const memo = new Map<number, number>();
  const rawMemo = (x: number, z: number) => {
    const k = Math.round(x * 2) * 131071 + Math.round(z * 2);
    const hit = memo.get(k);
    if (hit !== undefined) return hit;
    const v = rawAt(x, z);
    memo.set(k, v);
    return v;
  };
  const heightAt = (x: number, z: number) => {
    const y = rawAt(x, z);
    const edge = P.edgeDist;
    // Road and the wall band stay exact. Off the road, a 5×5 average over ±4 m
    // turns a seed-switch step into a short ramp. A sample more than 6 m off
    // in height is another deck or a hole, and is left out.
    if (lowestDeck || edge <= wallM + 2) return y;
    let acc = y * 2;
    let wt = 2;
    for (let iz = -2; iz <= 2; iz++) for (let ix = -2; ix <= 2; ix++) {
      if (ix === 0 && iz === 0) continue;
      const p = rawMemo(x + ix * 2, z + iz * 2);
      if (Math.abs(p - y) > 6) continue;
      acc += p;
      wt += 1;
    }
    return acc / wt;
  };
  const surfaceYAt = (x: number, z: number) => { project(x, z, P); return surfY(P.t, P.lateral); };
  // One sample. The ground disc was calling heightAt, and the off-road blur
  // turned ninety thousand vertices into a multi-minute freeze on a phone.
  const heightAtQuick = (x: number, z: number) => rawAt(x, z);
  const quick = { y: 0, edgeDist: 0 };
  const sampleQuick = (x: number, z: number) => {
    quick.y = rawAt(x, z);
    quick.edgeDist = P.edgeDist;
    return quick;
  };
  return { wallM, heightAt, heightAtQuick, sampleQuick, surfaceYAt, project };
}

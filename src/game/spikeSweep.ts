import * as THREE from "three";
import type { FrameAt, SurfaceAt, SurfaceSample, TrackFrame } from "./spikeCourses";

/**
 * Spike Art r3 — shared road-edge sweep helpers (band strip A2, barrier strip A3).
 *
 * Uses Track Mesh's T1 surface API (R3_T1, surfaceVersion 1) when the curve carries it:
 * `curve.userData.frameAt(t, out?) → {pos, tangent, right (banked), up}` and
 * `curve.userData.surfaceAt(t, lateral, out?) → {y, normal, bankRad, zone, edgeDist}`
 * (types imported from spikeCourses; scratch `out` objects are reused, no per-call allocation), so swept geometry follows
 * the road's height and bank. Falls back to `getPointAt/getTangentAt` + a flat frame.
 * `right` has the same sign as spike3d `lateral` (tangent × worldUp).
 * Pure geometry: no textures, no scene access, safe to call at build time.
 */
export type SweepFrame = TrackFrame;
export type SweepFrameAt = FrameAt;
export type SweepSurfaceAt = SurfaceAt;
export type SweepSurfaceSample = SurfaceSample;
export type SweepApi = {
  frameAt?: SweepFrameAt;
  surfaceAt?: SweepSurfaceAt;
  halfWidthAt?: (t: number) => number;
};

const WORLD_UP = new THREE.Vector3(0, 1, 0);

/** Read the optional T1 API + halfWidthAt off a course curve (explicit overrides win). */
export function resolveSweepApi(curve: THREE.Curve<THREE.Vector3>, over: SweepApi = {}): Required<Pick<SweepApi, "halfWidthAt">> & SweepApi & { banked: boolean } {
  const ud = ((curve as unknown as { userData?: Record<string, unknown> }).userData ?? {}) as Record<string, unknown>;
  const fn = <T>(v: unknown) => (typeof v === "function" ? (v as T) : undefined);
  const frameAt = over.frameAt ?? fn<SweepFrameAt>(ud.frameAt);
  const surfaceAt = over.surfaceAt ?? fn<SweepSurfaceAt>(ud.surfaceAt);
  const hwRaw = over.halfWidthAt ?? fn<(t: number) => number>(ud.halfWidthAt);
  const base = typeof ud.roadHalfWidth === "number" ? (ud.roadHalfWidth as number) : 6;
  const halfWidthAt = (t: number) => {
    const v = hwRaw?.(t);
    return typeof v === "number" && Number.isFinite(v) ? v : base;
  };
  return { frameAt, surfaceAt, halfWidthAt, banked: !!frameAt };
}

/**
 * Frame at lap fraction t. With the T1 API: frameAt (banked right/up). Without: curve point,
 * horizontalised tangent, right = tangent × up, up = world up.
 */
export function sweepFrame(curve: THREE.Curve<THREE.Vector3>, api: SweepApi, t: number, out: SweepFrame): SweepFrame {
  const u = ((t % 1) + 1) % 1;
  if (api.frameAt) {
    api.frameAt(u, out);
    return out;
  }
  curve.getPointAt(u, out.pos);
  curve.getTangentAt(u, out.tangent);
  out.tangent.y = 0;
  if (out.tangent.lengthSq() < 1e-10) out.tangent.set(1, 0, 0);
  out.tangent.normalize();
  out.right.crossVectors(out.tangent, WORLD_UP).normalize();
  out.up.copy(WORLD_UP);
  return out;
}

/** Scratch SurfaceSample (same shape as spikeCourses.newSurfaceSample, kept local so this module stays type-only on spikeCourses). */
export const newSweepSample = (): SurfaceSample => ({ y: 0, normal: new THREE.Vector3(0, 1, 0), bankRad: 0, zone: "road", edgeDist: 0 });
const SAMPLE = newSweepSample();

/** World point on the road plane at (t, lateral): frame pos + right·lateral, y from surfaceAt(t, lateral, out) if present. */
export function sweepPoint(api: SweepApi, f: SweepFrame, t: number, lateral: number, out: THREE.Vector3): THREE.Vector3 {
  out.copy(f.pos).addScaledVector(f.right, lateral);
  if (api.surfaceAt) out.y = api.surfaceAt(((t % 1) + 1) % 1, lateral, SAMPLE).y;
  return out;
}

export const newSweepFrame = (): SweepFrame => ({ pos: new THREE.Vector3(), tangent: new THREE.Vector3(1, 0, 0), right: new THREE.Vector3(0, 0, 1), up: new THREE.Vector3(0, 1, 0) });

/** Lap fractions to sample over [t0, t1] (t1 may exceed 1 to wrap) at ≈ stepM spacing. */
export function sweepTs(len: number, t0: number, t1: number, stepM: number): number[] {
  const span = Math.max(0, t1 - t0);
  const n = Math.max(1, Math.ceil((span * len) / Math.max(0.1, stepM)));
  return Array.from({ length: n + 1 }, (_, i) => t0 + (span * i) / n);
}

// Roadside kit for the R4 pack tracks. Barriers and a start gate from each track's decor/ folder.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { frameAtOf, newTrackFrame, halfWidthAtOf } from "./spikeCourses";
import { groundFieldFor } from "./spikeGround";
import type { CourseDecor } from "./spikeDecor3d";
import type { PackThemeId } from "./spikePackCourses";
import { loadRacerBoard, settleStartPiece, hideStartRoadClutter, loadSlimGlb, pullOffRoad } from "./spikeRacerBoards";
import { makeStationBarrierMaterial } from "./spikeBarrierArt";
import { getShipBounds } from "./spikeShips";

const SCATTER: Partial<Record<PackThemeId, string>> = {
  comet: "ice_spire.glb",
  saturn: "shard_pillar.glb",
  io: "cinder_cone.glb",
  station: "fuel_tank.glb",
  europa: "ice_spire.glb",
  starbridge: "star_buoy.glb",
  valles: "hoodoo_spire.glb",
  tranquility: "solar_array.glb",
  ceres: "survey_beacon.glb",
  hyperlane: "nav_pylon.glb",
  vesta: "basalt_spire.glb",
  horizon: "orbit_obelisk.glb",
};

export function buildPackDecor(
  curve: THREE.Curve<THREE.Vector3>,
  theme: PackThemeId,
  onNeed?: (done: number, total: number) => void,
): CourseDecor {
  const group = new THREE.Group();
  group.name = "packDecor";
  const loader = new GLTFLoader();
  let dressOpen = 1;
  let dressFiles = 0;
  let resolveDress: () => void = () => {};
  let rejectDress: (err: Error) => void = () => {};
  let dressFailed = false;
  const dressReady = new Promise<void>((resolve, reject) => {
    resolveDress = resolve;
    rejectDress = reject;
  });
  const dressPoke = () => {
    if (!dressFailed && dressOpen === 0 && dressFiles === 0) resolveDress();
  };
  const failDress = (err: unknown) => {
    if (dressFailed) return;
    dressFailed = true;
    rejectDress(err instanceof Error ? err : new Error("Track dressing failed to load"));
  };
  const holdDress = () => {
    dressOpen += 1;
    return () => {
      dressOpen -= 1;
      dressPoke();
    };
  };
  loader.load = ((url, onLoad, _onProgress, onError) => {
    dressFiles += 1;
    void loadSlimGlb(url).then((root) => {
      try { onLoad({ scene: root } as unknown as Parameters<typeof onLoad>[0]); }
      finally { dressFiles -= 1; dressPoke(); }
    }).catch((err: unknown) => {
      dressFiles -= 1;
      onError?.(err as ErrorEvent);
      failDress(err);
    });
  }) as typeof loader.load;
  let dead = false;
  const base = `/tracks/${theme}/decor`;
  const frameAt = frameAtOf(curve);
  const hwAt = halfWidthAtOf(curve, 12);
  const field = groundFieldFor(curve);
  const fr = newTrackFrame();
  const len = Math.max(1, curve.getLength());
  const holes = ((curve as unknown as { userData?: { packHoles?: { t0: number; t1: number; tRamp0: number; tLandEnd: number }[] } }).userData?.packHoles) ?? [];
  const blocked = (t: number) => holes.some((h) => (t >= h.t0 && t <= h.t1) || (t >= h.tRamp0 - 0.025 && t <= h.tLandEnd + 0.01));

  const sit = (root: THREE.Object3D) => {
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    if (box.isEmpty() || !Number.isFinite(box.min.y)) return;
    const ys: number[] = [];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        const gy = field.heightAt(box.min.x + ((box.max.x - box.min.x) * i) / 2, box.min.z + ((box.max.z - box.min.z) * j) / 2);
        if (gy > -40) ys.push(gy);
      }
    }
    if (ys.length === 0) return;
    ys.sort((p, q) => p - q);
    const median = ys[Math.floor(ys.length / 2)]!;
    // Station's ground field is the lowest deck. A prop beside the upper road
    // stays on that road instead of dropping through the deck onto the floor.
    const want = median >= root.position.y - 4 ? median : root.position.y;
    root.position.y += want - box.min.y;
  };
  const yawOf = (x: number, z: number) => Math.atan2(x, z);
  // Banked road height at this lateral offset. lat > 0 is right, bank > 0 lifts the right edge.
  // y = centre_y + lat * sin(bank). Not the centre height, and not nearest-ground.
  const bankAt = (curve as unknown as { userData?: { bankAt?: (t: number) => number } }).userData?.bankAt;
  const roadY = (t: number, lateral: number) => fr.pos.y + lateral * Math.sin(bankAt ? bankAt(t) : 0);
  const seatFeet = (root: THREE.Object3D, y: number) => {
    root.position.y = y;
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    if (box.isEmpty() || !Number.isFinite(box.min.y)) return;
    root.position.y += y - box.min.y;
  };
  /** Centred arch: legs stay outside the road + 2 m, and the banner clears the hull. Not shoved as a prop. */
  const clearArch = (root: THREE.Object3D, halfWidth: number) => {
    const hull = getShipBounds("dogelon");
    const shipClear = 0.55 + hull.maxY + 0.9;
    const limit = halfWidth + 2;
    root.updateMatrixWorld(true);
    const rightX = fr.right.x;
    const rightZ = fr.right.z;
    const sample = () => {
      let feet = Infinity;
      const worlds: { y: number; lat: number }[] = [];
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        const attr = mesh.geometry?.getAttribute?.("position") as THREE.BufferAttribute | undefined;
        if (!mesh.isMesh || !attr) return;
        const step = Math.max(1, Math.floor(attr.count / 500));
        const v = new THREE.Vector3();
        for (let i = 0; i < attr.count; i += step) {
          v.fromBufferAttribute(attr, i).applyMatrix4(mesh.matrixWorld);
          const lat = (v.x - fr.pos.x) * rightX + (v.z - fr.pos.z) * rightZ;
          worlds.push({ y: v.y, lat });
          if (v.y < feet) feet = v.y;
        }
      });
      return { feet, worlds };
    };
    let { feet, worlds } = sample();
    if (!worlds.length || !Number.isFinite(feet)) return;
    let minLat = Infinity;
    let maxLat = -Infinity;
    let feetN = 0;
    for (const p of worlds) {
      if (p.y > feet + 0.8) continue;
      feetN += 1;
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
    }
    if (feetN > 0 && minLat < 0 && maxLat > 0) {
      const span = maxLat - minLat;
      const want = limit * 2 + 0.3;
      const mid = (minLat + maxLat) / 2;
      if (Math.abs(mid) > 0.05) {
        root.position.x -= rightX * mid;
        root.position.z -= rightZ * mid;
      }
      if (span > 0.4 && span < want) root.scale.multiplyScalar(Math.min(2.5, want / span));
      root.updateMatrixWorld(true);
      ({ feet, worlds } = sample());
    } else if (feetN > 0) {
      let inward = 0;
      let side = 1;
      for (const p of worlds) {
        if (p.y > feet + 0.8) continue;
        const inside = limit - Math.abs(p.lat);
        if (inside > inward) {
          inward = inside;
          side = p.lat >= 0 ? 1 : -1;
        }
      }
      if (inward > 0.05) {
        root.position.x += rightX * side * (inward + 0.15);
        root.position.z += rightZ * side * (inward + 0.15);
        root.updateMatrixWorld(true);
        ({ feet, worlds } = sample());
      }
    }
    let banner = Infinity;
    for (const p of worlds) {
      if (Math.abs(p.lat) > halfWidth) continue;
      if (p.y < banner) banner = p.y;
    }
    if (banner < fr.pos.y + shipClear) root.position.y += fr.pos.y + shipClear - banner;
  };
  // Sit the other kit on the terrain under it, not the stored road height.
  const placeBeside = (sideOff: number) => {
    const hx = -fr.tangent.z;
    const hz = fr.tangent.x;
    const hl = Math.hypot(hx, hz) || 1;
    const x = fr.pos.x + (hx / hl) * sideOff;
    const z = fr.pos.z + (hz / hl) * sideOff;
    const gy = field.heightAt(x, z);
    const y = gy > -40 ? gy : fr.pos.y;
    return { x, y, z };
  };

  const stationBarrier = theme === "station" ? makeStationBarrierMaterial() : null;
  // Other worlds paint their own wall now. The station's hull pieces still need these.
  if (theme === "station") loader.load(`${base}/barrier_segment_4m.glb`, (gltf) => {
    if (dead) return;
    const src = gltf.scene;
    const step = 12;
    const n = Math.max(8, Math.round(len / step));
    for (let i = 0; i < n; i++) {
      const t = i / n;
      if (blocked(t)) continue;
      frameAt(t, fr);
      const yaw = yawOf(fr.tangent.x, fr.tangent.z);
      const open = ((curve as unknown as { userData?: { pack?: { noWall?: { t0: number; t1: number; side: string }[] } } }).userData?.pack?.noWall) ?? [];
      const sideOpen = (side: number) => open.some((w) => t >= w.t0 && t <= w.t1 && ((side > 0 && w.side === "right") || (side < 0 && w.side === "left")));
      for (const side of [-1, 1]) {
        if (sideOpen(side)) continue;
        const m = src.clone(true);
        const off = side * (hwAt(t) + 5.22);
        const hx = -fr.tangent.z;
        const hz = fr.tangent.x;
        const hl = Math.hypot(hx, hz) || 1;
        m.position.set(fr.pos.x + (hx / hl) * off, 0, fr.pos.z + (hz / hl) * off);
        m.rotation.y = yaw;
        if (stationBarrier) {
          m.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh) return;
            const prev = mesh.material;
            mesh.material = stationBarrier;
            const list = Array.isArray(prev) ? prev : [prev];
            for (const mat of list) mat?.dispose();
          });
        }
        seatFeet(m, roadY(t, off));
        pullOffRoad(m, curve);
        group.add(m);
        let along = t * len;
        if (along > len * 0.5) along -= len;
        if (along >= -45 && along <= 150) settleStartPiece(m, curve, theme, "barrier_segment");
      }
    }
  });

  // Two low Starbridge signs. Authored transform — do not sit them on the road or they cover the grid.
  if (theme === "starbridge") {
    loader.load(`${base}/start_landmark.glb`, (gltf) => {
      if (dead) return;
      frameAt(0.002, fr);
      const m = gltf.scene;
      m.name = "start_landmark";
      m.position.set(0.321, 0.447, 15.264);
      m.rotation.set(0, THREE.MathUtils.degToRad(-66.23), 0);
      clearArch(m, hwAt(0.002));
      group.add(m);
    });
  } else loader.load(`${base}/start_landmark.glb`, (gltf) => {
    if (dead) return;
    frameAt(0.002, fr);
    const m = gltf.scene;
    m.name = "start_landmark";
    const off = 0;
    const hx = -fr.tangent.z;
    const hz = fr.tangent.x;
    const hl = Math.hypot(hx, hz) || 1;
    m.position.set(fr.pos.x + (hx / hl) * off, fr.pos.y, fr.pos.z + (hz / hl) * off);
    m.rotation.y = yawOf(fr.tangent.x, fr.tangent.z);
    sit(m);
    clearArch(m, hwAt(0.002));
    group.add(m);
  });

  const prop = SCATTER[theme];
  if (prop) loader.load(`${base}/${prop}`, (gltf) => {
    if (dead) return;
    const src = gltf.scene;
    const n = 16;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.37) / n;
      if (blocked(t)) continue;
      frameAt(t, fr);
      const side = i % 2 === 0 ? 1 : -1;
      const m = src.clone(true);
      const off = side * (hwAt(t) + 9);
      const p = placeBeside(off);
      m.position.set(p.x, p.y, p.z);
      m.rotation.y = yawOf(-side * fr.right.x, -side * fr.right.z);
      sit(m);
      pullOffRoad(m, curve);
      group.add(m);
      let along = t * len;
      if (along > len * 0.5) along -= len;
      if (along >= -45 && along <= 150) settleStartPiece(m, curve, theme, prop.replace(/\.glb$/, ""));
    }
  });

  if (theme === "station") {
    const atIdentity = (url: string) => loader.load(url, (gltf) => {
      if (dead) return;
      gltf.scene.name = url.split("/").pop()?.replace(/\.glb.*$/, "") ?? "station_piece";
      gltf.scene.position.set(0, 0, 0);
      gltf.scene.rotation.set(0, 0, 0);
      gltf.scene.scale.set(1, 1, 1);
      group.add(gltf.scene);
      settleStartPiece(gltf.scene, curve, theme, gltf.scene.name);
    });
    atIdentity("/tracks/station/station_deck_band.glb");
    atIdentity("/tracks/station/station_deck_fascia.glb");
    type WallRow = { x: number; y: number; z: number; yawDeg: number };
    const releaseWalls = holdDress();
    let wallsReleased = false;
    const releaseWallsOnce = () => {
      if (wallsReleased) return;
      wallsReleased = true;
      window.clearTimeout(wallTimer);
      releaseWalls();
    };
    const wallTimer = window.setTimeout(() => {
      failDress(new Error("Station walls failed to load"));
      releaseWallsOnce();
    }, 20000);
    fetch("/tracks/station/station_hull_start_wall_placements.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((doc: { hull_wall_8m?: { rows?: WallRow[] }; start_wall?: WallRow } | null) => {
        if (dead || !doc) return;
        const place = (src: THREE.Object3D, rows: WallRow[], name: string) => {
          for (const row of rows) {
            const m = src.clone(true);
            m.name = name;
            m.position.set(row.x, row.y, row.z);
            m.rotation.set(0, THREE.MathUtils.degToRad(row.yawDeg), 0);
            group.add(m);
            settleStartPiece(m, curve, theme, name);
          }
        };
        const hull = doc.hull_wall_8m?.rows ?? [];
        const gate = doc.start_wall ? [doc.start_wall] : [];
        if (hull.length) loader.load(`${base}/hull_wall_8m.glb`, (gltf) => {
          if (!dead) place(gltf.scene, hull, "hull_wall_8m");
        });
        if (gate.length) loader.load(`${base}/start_wall.glb`, (gltf) => {
          if (!dead) place(gltf.scene, gate, "start_wall");
        });
      })
      .catch(() => { failDress(new Error("Station walls failed to load")); })
      .finally(releaseWallsOnce);
  }

  // The painted start/finish line and numbered grid boxes now live in spikeTrack
  // (curve-following, full width, theme colours, no white). The old startline.png
  // plane was yawed from the road's right vector, so its 31 m side ran along the
  // track as a centre strip and fought the gate. Saturn still loads its pad as
  // scenery under the new decals.
  if (theme === "saturn") {
    loader.load("/tracks/saturn/saturn_start_pad.glb", (gltf) => {
      if (dead) return;
      gltf.scene.name = "saturn_start_pad";
      gltf.scene.position.set(0, 0, 0);
      gltf.scene.rotation.set(0, 0, 0);
      gltf.scene.scale.set(1, 1, 1);
      gltf.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.renderOrder = 1;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          mat.transparent = true;
          mat.depthWrite = false;
        }
      });
      group.add(gltf.scene);
    });
  }
  const board = loadRacerBoard(group, curve, theme, () => dead, onNeed);
  dressOpen -= 1;
  dressPoke();

  return {
    group,
    stats: { drawCalls: 0, instances: 0, byKind: {} },
    tick: (cam) => board.tick(cam),
    ready: Promise.all([board.ready, dressReady]).then(() => {
      if (!dead) hideStartRoadClutter(group, curve);
    }),
    dispose() {
      dead = true;
      board.dispose();
      const geos = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>();
      const texs = new Set<THREE.Texture>();
      group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (mesh.geometry && !geos.has(mesh.geometry)) {
          geos.add(mesh.geometry);
          mesh.geometry.dispose();
        }
        const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of list) {
          if (!mat || mats.has(mat)) continue;
          mats.add(mat);
          const std = mat as THREE.MeshStandardMaterial;
          for (const tex of [std.map, std.normalMap, std.emissiveMap, std.aoMap]) {
            if (!tex || texs.has(tex)) continue;
            texs.add(tex);
            tex.dispose();
          }
          mat.dispose();
        }
      });
      group.clear();
    },
  };
}

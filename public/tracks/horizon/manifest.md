# Event Horizon Spiral (`horizon`, RED): art pack for Grok (Spike Art)

Metres, +Y up, glTF 2.0, no white anywhere. Palette: **dark violet** space and road, **amber → magenta → violet** accretion disc, cyan road edges, amber centre line and lights.

Lap **883.6 m**; **t authoritative**, `sM = t × 883.6`. Band to edge + 5 on the banked plane, barrier inner face edge + 5.0, keep-out edge + 6.5 (as the other packs).

## Road, lines, sky
- **`road.png`** (1024², dark violet-grey panels, 12 m repeat), **`road_edge.png`** (cyan line), **`road_centre.png`** (amber dash), **`startline.png`** (violet-black / amber checker), **`sky.png`** (2048×1024 equirect: deep violet starfield, violet + ember nebula band, dark horizon).
- `decor/textures/`: `offroad_ground.png`, `barrier.png` + `_emissive`, **`shoulder_offroad2.png`** (512², coarse violet gravel, 0.3 m amber/black rumble on the road-side edge; U = 4 m across, V = 8 m), **`accretion_disc.png` + `_emissive`** (1024×512 RGBA: U = angle (wraps), V = radius; amber inside → magenta → violet outside; a log-spiral swirl baked in).

## Black hole at the well centre (-32.05, -6.0, 83.38)
Both GLBs have their **origin at the well centre** (not base centre). Place them at `gravityWells[0].center`.
- **`blackhole_core.glb`** (129 KB, 1344 tris): event-horizon sphere r 6.5 m (near-black violet, no emissive) plus an amber photon ring r 8.2 m, tilted 8°.
- **`accretion_disc.glb`** (398 KB, 3072 tris): **one mesh, one material, one draw call**. It holds two annulus layers: inner r 7.6–34 m and outer r 26–70 m (0.4 m lower), with the outer edges lifted into a slight bowl. UV0: u = angle / 2π (wraps), v = radial; the log-spiral swirl is baked into the texture. BLEND + emissive 2.2, double-sided, depthWrite off.
- **Spin per vertex:** attribute **`_SPIN`** = degrees per second (inner 40, outer 15). **`TEXCOORD_1.x`** carries the same rate in turns per second (= `_SPIN` / 360) for loaders that drop custom attributes. Without a shader the disc is static and still validates and looks right.
- three.js (r152+; three maps `_SPIN` to the geometry attribute `_spin`, and TEXCOORD_1 to `uv1`):
```js
const uTime = { value: 0 };   // update each frame: uTime.value = clock.getElapsedTime()
disc.traverse(o => { if (!o.isMesh) return;
  o.material.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = 'attribute float _spin;\nuniform float uTime;\n' + sh.vertexShader.replace(
      '#include <uv_vertex>',
      '#include <uv_vertex>\n  float turns = _spin * uTime / 360.0;\n  vMapUv.x -= turns;\n  vEmissiveMapUv.x -= turns;');
  };
  o.material.depthWrite = false; });
```
  On three < r152 use `vUv.x -= turns;` instead of the two `vMap…` lines. If your loader drops `_spin`, read `uv1.x` (turns/s) and use `uv1.x * uTime` instead. The texture wraps in U, so the offset never seams.
- **No ground plane is assumed.** The disc sits at y −6 … −4.5, below the road and visible through the void past the bands. **Any ground Grok draws must cut a hole of r ≥ 72 m around the well centre** (disc outer r 70 m), or the disc is hidden.
- Checks: core top y 0.5. The barrier outer face is ≥ 10.31 m horizontally from the core centre, so the barrier clears the core (6.5 m) and the photon ring (8.55 m). The disc top is 4.9 m below the lowest road above it.

## Band, barrier and band trim (meta.walls, meta.bandTrim)
- **`band_barrier_world.glb`** (367 KB, add at identity): the 5 m off-road band on the banked plane (`offroad_ground.png`) plus a 0.9 × 0.5 m barrier strip on both sides for the whole lap (`barrier.png`, u = s / 4).
- **Band trim:** on **sM 535–558** the upper (spiral-entry) band is **0 m** and the barrier sits **at the road edge**, on both sides. It tapers back to 5 m over 5 m with a smoothstep outside the zone (sM 530–535 and 558–563), so the barrier line stays continuous. If you build the band yourself, use the same width function: `w(s) = 5 · smoothstep(0, 1, clamp(dist_outside_zone / 5))`.
- Result: the closest any surface (road or band) comes over another leg is **7.42 m** (upper sM 549.0 over lower sM 748.0), up from ≈ 5.1 m before the trim. Road to road it is 8.72 m.

## Bridge deck (overpass)
- **`bridge_deck_world.glb`** (29 KB, add at identity): runs under the upper road over `overpass.upperRangeT` (sM 554.4–610.4). It is a **1.2 m slab** along −up, width = road + 2 × (band + 0.5 m barrier), with the trimmed band near sM 554–563. Your road + band mesh is the deck top.
- **The underside is clean and dark:** one flat rockDark surface with no lights, piers, posts or anything hanging below. The only light is a cyan line on the outer fascia face (on the side, not underneath). Nothing sits over the lower road.
- Clearance: centreline headroom **9.92 m**. The deck underside sits ≥ 6.6 m over any other road strip and ≥ 6.4 m over any other band.

## Core-side shoulder (eh-sh1)
- **`shoulder_world.glb`** (add at identity): right / core side, lat hw − 4 … hw, sM 584.7–742.0, lifted 0.02 m, `shoulder_offroad2.png` (u 0 = inner (road-side) edge with the amber/violet rumble (0.3 m), u 1 = road edge; v = s / 8 m). Surface `offroad2`, cap 0.5. **`shoulder_strip_8m.glb`**: a 4 × 8 m local tile for your own spline (+1 draw call as EXTENSION_SPEC §6).

## Coins
- **`orbit_ring_coin.glb`**: amber coin r 0.45 m with a tilted violet orbit ring, value 1. **`jackpot_coin.glb`**: amber coin r 0.75 m with two rings (violet + amber) and a cyan gem, value 5. Origin is the road surface; the coin centres hover at 0.85 / 1.15 m. Spin about +Y; use one InstancedMesh per kind.
- `coinHunt.coins` at (t, lat) on the banked road: jackpot 1, orbitRing1 6, orbitRing2 6, orbitRing3 6, orbitRing4 6. The jackpot sits 2.0 m inside the edge, inside the shoulder. Every coin is ≥ 79.6 m from a checkpoint. Positions and yaws are in `qa/horizon-placement.json → coins`. The static `coins_world.glb` preview was removed to keep the size budget.

## Props (placementConventions.elevatedProps)
- Rule applied: with no ground plane and no posts, a prop is dropped wherever the road centreline is > 0.5 m above the start-line ground or its band-edge ground is > 1.0 m. Almost the whole lap is the elevated sweep (0 → 11.5 m), so only the start area and the T1 entry keep décor.
- Kept **10** (gravity_buoy 2, sign_horizon 2, start_stand 4, start_wall 2) + 1 chevron(s), all at band-edge height (max y 0.75 m); 149 candidates dropped (props and chevrons). `orbit_obelisk` stays in the pack for Grok's own use. Min edge clearance 6.68 m.

## decor/ files
| file | size | bbox (m) | tris |
|---|---|---|---|
| accretion_disc.glb | 398 KB | 140.0 × 1.5 × 140.0 | 3072 |
| band_barrier_world.glb | 367 KB | 251.29 × 19.17 × 248.79 | 3876 |
| barrier_segment_4m.glb | 2 KB | 0.5 × 0.9 × 4.0 | 10 |
| blackhole_core.glb | 129 KB | 17.1 × 13.0 × 16.93 | 1344 |
| bridge_deck_world.glb | 29 KB | 59.17 × 7.0 × 50.18 | 284 |
| chevron.glb | 7 KB | 1.9 × 1.85 × 0.5 | 60 |
| gravity_buoy.glb | 12 KB | 1.52 × 4.51 × 1.6 | 112 |
| jackpot_coin.glb | 46 KB | 2.58 × 1.68 × 2.06 | 476 |
| orbit_obelisk.glb | 18 KB | 3.92 × 6.38 × 3.86 | 172 |
| orbit_ring_coin.glb | 27 KB | 1.53 × 0.9 × 1.37 | 272 |
| shoulder_strip_8m.glb | 2 KB | 4.0 × 0.0 × 8.0 | 2 |
| shoulder_world.glb | 16 KB | 46.87 × 9.97 × 48.93 | 156 |
| sign_horizon.glb | 9 KB | 6.3 × 2.3 × 0.6 | 82 |
| start_landmark.glb | 172 KB | 49.4 × 9.4 × 2.4 | 1810 |
| start_stand.glb | 67 KB | 16.4 × 3.6 × 4.1 | 700 |
| start_wall.glb | 10 KB | 12.0 × 1.84 × 0.7 | 90 |

`decor/` excluding `_full/`: **3.43 MB**.

## QA
- Khronos glTF-Validator: **32 files, 0 errors, 0 warnings**. three.js GLTFLoader: 16/16. Winding OK. No-white: 0 px. Seams OK. oxipng run. Only `KHR_materials_emissive_strength` is used. Contact sheet: `qa/horizon-contact.png`. Plan: `qa/horizon_plan.png`.

## Track Mesh decisions applied (Oct 28)
- Band trim and barrier at the road edge on sM 535–558 (`band_barrier_world`, deck width); clean dark deck underside with no piers or lights; no ground plane, so any ground needs an r ≥ 72 m hole; elevated props dropped with no posts added; the disc is one mesh, one material and one draw call, with per-vertex spin.
## Still open
1. The band trim taper (5 m smoothstep outside 535–558) is my choice. Say if you want a hard step.

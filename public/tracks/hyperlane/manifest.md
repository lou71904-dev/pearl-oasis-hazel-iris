# Hyperlane Rush (`hyperlane`, RED): art pack for Grok (Spike Art, 24 m width spec)

Metres, +Y up, glTF 2.0, no white anywhere. Palette: neon space highway — deep navy road, **cyan lane dividers, magenta edge lines, subtle violet-grey lane bounds**, dark navy hulls with **amber (hauler) / cyan (shuttle) running lights**.

Lap **903.096 m**; **t authoritative**, `sM = t × lapM` (3D arc, closed centripetal Catmull-Rom), lat + = right in the banked road plane. **Width confirmed by Track Mesh:** 24 m everywhere except the **T1 and T4 hairpins (20.5 m)**; **T3 is 24 m**; 31 m start zone; roof coins removed. Band to edge + 5 on the banked plane, barrier inner face edge + 5.0, keep-out edge + 6.5 (as the other packs). *(The earlier HOLD on road/width/placement art is lifted — everything below is final art.)*

## Road, lines, sky
- **`road.png`** (1024², 727 KB): deep navy deck plates (4 × 6 m seams), no markings; repeat every 12 m.
- **`road_edge.png`** (256×1024 RGBA): 2 m edge ribbon, magenta #c83ab8 line at 0.3–0.5 m, V 8 m. **`road_centre.png`** (64×1024): cyan dash 3/5 m — **leave it off where `lanes_world` is used** (lane l2 runs on the centreline).
- **`startline.png`**: navy / cyan checker 32×8, U 16 m, V 4 m on t = 0. **`sky.png`** (2048×1024 equirect, wraps U): deep space, magenta + teal nebula band, cyan light-streak 'highways' near the horizon, dark ground below.
- `decor/textures/offroad_ground.png` (512², grid deck, 8 m), `barrier.png` + `_emissive` (magenta glow line, cyan foot stripes).
- QA images: `qa/hyperlane_road_2x2.png`, `qa/hyperlane_lanes_on_road.png`, `qa/hyperlane_plan.png`; seams in `qa/hyperlane-tex-report.json`.

## Lane lines (3 lanes at lat −7 / 0 / +7)
- Textures (`decor/textures/`, + `_emissive`): **`lane_divider_cyan.png`** (64×512: 0.5 m strip, 0.2 m cyan dash, 6 m on / 6 m off, V = 12 m), **`lane_bound_subtle.png`** (0.15 m solid, muted violet-grey #5e4a72 (max channel ≤ 122), alpha 0.35 plus a 0.06 glow, emissive ×0.15 at strength 1.0, so it never reads as a white line; V = 8 m), **`lane_arrow.png`** (256×512: 3 × 6 m double chevron pointing +V = travel).
- **`lanes_world.glb`** (347 KB): dividers at **lat ±3.5**, bounds at **lat ±min(10.5, hw − 0.75)** (±9.5 in the 20.5 m hairpins), lane arrows at lat −7 / 0 / +7 every 60 m; t 0.07 → 0.95 (the traffic span — no lane paint in the start zone). Lift 0.03 (arrows 0.032), BLEND; emissive 1.6 on dividers and arrows, 1.0 on the subtle bounds. Add at identity.
- Local strips for your own spline: `lane_divider_12m.glb`, `lane_bound_8m.glb`, `lane_arrow_6m.glb` (+Z = travel, lift 0.03). EXTENSION_SPEC §8 says 'lane lines in the road texture': the 12 m road tile can't carry lines at fixed lat, so use the ribbon (1 draw call per material) or bake these strips into your road UV.

| lane | kind | lat | speed | span sM | min half-width | gap vehicle→edge |
|---|---|---|---|---|---|---|
| hl-l1 | hauler | -7 | 12 m/s | 63.22–857.94 | 10.25 | 1.5 m |
| hl-l2 | shuttle | +0 | 18 m/s | 63.22–857.94 | 10.25 | 9.05 m |
| hl-l3 | shuttle | +7 | 15 m/s | 63.22–857.94 | 10.25 | 2.05 m |

## Traffic (instanced, ≤ 10, 2 draw calls)
- **`hauler.glb`** (462 tris): 8 × 3.5 m collision box (visual 3.4 × 2.96 × 8.11 incl. lamp lenses), dark navy cab + 2 containers, **amber running-light strips** both sides + roof, amber head/tail lights, cyan hover pads; hovers 0.3 m. Lane hl-l1.
- **`shuttle.glb`** (160 tris): 4 × 2.4 m wedge (visual 2.31 × 1.44 × 4.09), dark hull, **cyan running strips** + thrusters + hover pads, amber roof marker. Lanes hl-l2/hl-l3.
- Both: origin base centre on the road, **+Z = travel** (lane dir 1), atlas material, opaque. GO snapshot positions (sM, lat, world pos, yaw) in `qa/hyperlane-placement.json → goSnapshot` (for previews).

### 0.5 s warp in / out (recycled traffic)
- **Warp-in:** τ = t/0.5: s = 1 − (1 − τ)³ on X/Y, Z stretch = s·(1 + 2(1 − τ)²) (neon streak), instance colour = lerp(#22c8d8 cyan tint, 1.0, τ), emissive × (1 + 3(1 − τ)); no collision while fading.
- **Warp-out:** same curve reversed (τ 1 → 0) over 0.5 s, then recycle.
- **Material:** opaque; the fade is done with InstancedMesh instanceMatrix (scale) + instanceColor only, no alpha pass (EXTENSION_SPEC §8). If you prefer opacity, set transparent=true and opacity = s.
- Emissive cells used by the lights are on the shared atlas; the emissive multiplier is per instance (`instanceColor` on an emissive-only copy, or a tiny onBeforeCompile uniform array).

## Lite fallback (AMBER)
- **`cargo_pod.glb`** (2.6 × 2.61 × 4.2 m, fits `radiusM` 2.5): hazard-striped container on a skid, amber side strips, cyan corner beacons; long axis along the road. **`cargo_pods_lite_world.glb`**: the 10 `liteFallback.obstacles` baked at (t, lat), yaw = tangent. Min gap pod → road edge 0.16 m.

## Props
- `nav_pylon` (7.25 m, cyan rings), `holo_billboard`, `cargo_stack`, `sign_hyperlane`, `chevron`, start set, `barrier_segment_4m`. Placed **91** (cargo_stack 15, holo_billboard 14, nav_pylon 43, sign_hyperlane 14, start_stand 3, start_wall 2) + 30 chevrons; min edge clearance 6.45 m. 24 trail coins (`coinHunt.coins`) with world positions in the placement JSON.

## decor/ files
| file | size | bbox (m) | tris |
|---|---|---|---|
| barrier_segment_4m.glb | 2 KB | 0.5 × 0.9 × 4.0 | 10 |
| cargo_pod.glb | 24 KB | 2.6 × 2.61 × 4.2 | 236 |
| cargo_pods_lite_world.glb | 224 KB | 341.13 × 7.82 × 109.12 | 2360 |
| cargo_stack.glb | 14 KB | 5.0 × 5.0 × 6.1 | 132 |
| chevron.glb | 7 KB | 1.9 × 1.85 × 0.5 | 60 |
| hauler.glb | 46 KB | 3.4 × 2.96 × 8.11 | 462 |
| holo_billboard.glb | 6 KB | 6.0 × 4.2 × 0.33 | 48 |
| lane_arrow_6m.glb | 2 KB | 3.0 × 0.0 × 6.0 | 2 |
| lane_bound_8m.glb | 2 KB | 0.5 × 0.0 × 8.0 | 2 |
| lane_divider_12m.glb | 2 KB | 0.5 × 0.0 × 12.0 | 2 |
| lanes_world.glb | 347 KB | 419.07 × 8.31 × 159.49 | 3644 |
| nav_pylon.glb | 11 KB | 1.4 × 7.25 × 1.4 | 98 |
| shuttle.glb | 17 KB | 2.31 × 1.44 × 4.09 | 160 |
| sign_hyperlane.glb | 9 KB | 6.3 × 2.3 × 0.6 | 82 |
| start_landmark.glb | 172 KB | 49.4 × 9.4 × 2.4 | 1810 |
| start_stand.glb | 67 KB | 16.4 × 3.6 × 4.1 | 700 |
| start_wall.glb | 10 KB | 12.0 × 1.84 × 0.7 | 90 |

`decor/` excluding `_full/`: **1.92 MB**.

## QA
- Khronos glTF-Validator **34 files, 0 errors, 0 warnings**; three.js GLTFLoader 17/17; winding OK; no-white 0 px (max min-channel 173); seams OK (road 0.66/0.64, lines 0.9–0.99, sky wrap 0.72); oxipng; only `KHR_materials_emissive_strength`. Contact sheet `qa/hyperlane-contact.png`.

## Decisions and open items
- Elevated props: every prop sits at band-edge height (`qa/elevated-props.json`). The 0–6 m rises have no bridges, so none was dropped.
1. (Decided) Lane bounds stay, now subtle and low-contrast as described above.
2. Hauler lane l1 (lat −7) leaves only 1.5 m to the edge in the hairpins (hw 10.25) — intended?

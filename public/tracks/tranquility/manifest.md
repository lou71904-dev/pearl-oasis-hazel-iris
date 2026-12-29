# Tranquility Boost City (`tranquility`): art pack for Grok (Spike Art, 24 m width spec)

Standalone assets for driving your own spline. Metres, +Y up, glTF 2.0, sRGB colour textures. **No white anywhere**: every PNG (atlas, overlays, textures embedded in `_full/`) has 0 pixels with min(R,G,B) > 235. Palette: moon-base city — lunar slate / steel-blue deck, charcoal blocks, cyan + amber light strips, black sky with a capped Earth.

From Track Mesh's `track.json` (read only): lap **862.0 m** (flat, `heightRangeM` 0, banks ±15° in the corners), 24 m road, **20.5 m** block-corner zones T1–T8 (R 22 m), **31 m** start zone, `offroadBandM` 5, walls both sides (`meta.walls.both`). 9 `boostPads[]`, 3 `decorHints.domeTunnels`, 4 coin plazas.

## Placement convention
- `sM = t × lapM` (862.0 m) along the closed centripetal Catmull-Rom through `points` (three.js `CatmullRomCurve3` default), arc-length t. **t is authoritative.** `latSign` + = right of travel. Frames: `right = normalize(tangent × up)` rolled by `banks`.
- Off-road band follows the banked road plane to edge + 5 m, flat beyond; barrier inner face at edge + 5.0 m (0.5 m deep); décor keep-out edge + 6.5 m (horizontal). Same as Station/Europa/Valles — **Tranquility's track.json has no `placementConventions` block, so these are assumed** (question below).
- Props: origin base-centre, y = 0 at ground, **+Z faces the road**. World GLBs (`boost_pads_world`, `dome_tunnels_world`) are in track.json coordinates: add at identity. All instance lists are in `qa/tranquility-placement.json`.

## Road, lines, sky
- **`road.png`** (1024², 1053 KB): steel-blue slate deck panels on a 3 m grid (seams offset 1.5 m), bolts, anti-slip grain, no markings. Repeat every **12 m** across and along (u = lat / 12, v = s / 12).
- **`road_edge.png`** (256×1024 RGBA, 48 KB): 2 m ribbon per edge, u = 0 at the edge → 1 at 2 m inward, repeat V every 8 m. Amber #d4962e line at 0.3–0.5 m + cyan #22c8d8 dash at 0.6–0.68 m (1 m on / 1 m off; phase shifted 0.5 m so the V wrap falls mid-dash — seam fixed).
- **`road_centre.png`** (64×1024 RGBA, 52 KB), optional: cyan dash, repeat V every 8 m (3 m dash / 5 m gap).
- **`startline.png`** (1024×256, 177 KB): #1c2433 / amber #d4a23a checker 32 × 8. Repeat U every 16 m (0.5 m squares); V spans 4 m centred on t = 0.
- **`sky.png`** (2048×1024, 137 KB): equirect, row 0 = zenith, horizon at v = 0.5, wraps in U. Black sky + stars, Earth disk (capped, no white) at 24° elevation / 140° azimuth (u ≈ 0.39), grey regolith horizon with distant dome silhouettes and amber/cyan lights.
- `decor/textures/offroad_ground.png` (512², 70 KB): grey regolith for the band and ground, repeat every 8 m. `barrier.png` + `barrier_emissive.png` (1024×256): steel with a cyan glow line and amber/charcoal foot stripes, U repeats every 4 m.
- QA: `qa/tranquility_road_2x2.png`, `qa/tranquility_pads_on_road.png`, `qa/tranquility_plan.png`, `qa/tranquility-tex-report.json` (seams).

## Boost pads (EXTENSION_SPEC `boostPads[]`)
- Colour (Track Mesh decision): **every pad is cyan #22c8d8**, matching the blue mini-turbo, including the apexRisk pad tq-b4. Dark base #0e1a26 at alpha 0.55–0.65, chevrons and side rails at alpha 0.95.
- Textures `decor/textures/boost_pad_cyan.png` (256×512 RGBA) + `_emissive.png`: **u 0→1 across the 5 m pad, v 0→1 along its 6 m, v grows with travel**; four chevrons per pad (period 1.5 m) pointing +V. **Tiles in V**, so a shader may scroll `v -= 0.9…1.5 /s` for a flowing look (optional).
- **`boost_pads_world.glb`** (28 KB): all 9 pads as ribbons from `t` to `t1` at `lat ± 2.5 m`, lifted **0.03 m** along the banked road normal, 0.5 m steps; primitive i = pad i in `boostPads[]` order; one cyan material for all pads. alphaMode BLEND, emissive strength 1.6, `depthWrite` off recommended, render after the road.
- **`boost_pad_exit.glb` / `boost_pad_apexRisk.glb`**: local 5 × 6 m quad (origin pad centre, +Z = travel, y = 0.03) for your own spline — conform it yourself or use the world GLB.

| id | kind | corner | t → t1 | sM | lat | colour |
|---|---|---|---|---|---|---|
| tq-b1 | exit | T1 | 0.16299 → 0.16995 | 140.5 | -4.0 | cyan |
| tq-b2 | exit | T2 | 0.25522 → 0.26218 | 220.0 | +4.0 | cyan |
| tq-b3 | exit | T3 | 0.34745 → 0.35441 | 299.5 | -4.0 | cyan |
| tq-b4 | apexRisk | T4 | 0.40023 → 0.40719 | 345.0 | +5.5 | cyan |
| tq-b5 | exit | T4 | 0.43968 → 0.44664 | 379.0 | -4.0 | cyan |
| tq-b6 | exit | T5 | 0.65081 → 0.65777 | 561.0 | -4.0 | cyan |
| tq-b7 | exit | T6 | 0.74304 → 0.75000 | 640.5 | +4.0 | cyan |
| tq-b8 | exit | T7 | 0.84745 → 0.85441 | 730.5 | -4.0 | cyan |
| tq-b9 | exit | T8 | 0.93968 → 0.94664 | 810.0 | -4.0 | cyan |

## Dome tunnels (décor only, **no collision**)
- **`dome_arch.glb`** (instance it; ≤ 30): level arch, X spans the road, Z along it. Legs 0.8 m square, inner face at **x = ±17.6 m** (= edge + 5.6 m on a 24 m road, just behind the barrier's back face at edge + 5.5), springing at 5 m, elliptical rib 0.8 × 0.8 m to **apex 15.0 m**, cyan emissive strip on the underside, amber nodes, hazard foot pads. Arches are **level** (roll 0, pitch 0) — place at the lower of the two band-edge ground heights; yaw = horizontal tangent.
- `dome_tunnels_world.glb` (1084 KB): baked copy of all 20 arches plus apex (cyan) and shoulder spine beams between neighbours, world coordinates. Use either the instances or this.
- **Clearance (ray-cast against the arch mesh, Station-arch method, ±0.45 m along the rib)**: over the banked road and over the 5 m band on both sides.

| dome | name | sM | arches | spacing | road width | min clear over road | min clear over band |
|---|---|---|---|---|---|---|---|
| tq-d1 | Boulevard dome | 395.0–482.5 | 12 | 7.95 m | 23.3–24.0 m | **11.63 m** | 7.05 m |
| tq-d2 | Hangar dome | 728.5–749.5 | 4 | 7.0 m | 20.71–21.58 m | **12.05 m** | 8.84 m |
| tq-d3 | Mare dome | 218.0–239.0 | 4 | 7.0 m | 20.69–21.59 m | **12.04 m** | 8.83 m |

All ≥ 7 m (brief) and ≥ 8 m `clearHeightM` (decorHints) over the road; ≥ 7 m over the band too. Dome sections are kept clear of other props (±6 m). Arch list (sM, t, pos, yaw) in `qa/tranquility-placement.json → domeArches`.

## City (outside T2, T4, T6, T8) and other props
- **`rooftop_plaza.glb`** (14 × 12 m, 3.6 m block + amber-lit parapet, plaza deck, mini dome to 6 m): one at each of T2/T4/T6/T8 apex on the **outside**, frames the Coin Hunt plaza coins (which stay on the road at lat ±7.25).
- **`hab_block_s/m/l.glb`** (6×6, 8×6, 10×8 m; 2.4 / 3.0 / 3.6 m bodies, ≤ 3.85 m with rooftop units — EXTENSION_SPEC 2.4–4 m): charcoal-slate walls with cyan/amber window strips, amber coping. Two rows (front at keep-out + 0.3 m, back row 9 m further) around each of the four corners ±30 m.
- `solar_array`, `comm_mast` (6.5 m, amber beacon), `sign_tranquility`, `chevron` (6 per corner on every corner outside, centre edge + 6.0 m between the barrier back and the keep-out), start set (`start_landmark` gantry spanning the 31 m start zone, legs ±23.5…24.7 m vs keep-out 22.0; `start_stand` × 4, `start_wall` × 2), `barrier_segment_4m` (local 4 m piece, the swept barrier is yours).
- Placed: **72 props** (comm_mast 3, hab_block_l 12, hab_block_m 22, hab_block_s 21, rooftop_plaza 4, sign_tranquility 2, solar_array 2, start_stand 4, start_wall 2), 48 chevrons, 20 arches. Min edge clearance of any prop footprint (rectangle edges sampled, whole lap) **6.46 m** (keep-out 6.5, 0.05 tolerance); no footprint overlaps (OBB test). 24 candidates rejected (dome zones / overlaps), listed in the JSON.

## decor/ files
| file | size | bbox (m) | tris |
|---|---|---|---|
| barrier_segment_4m.glb | 3 KB | 0.5 × 0.9 × 4.0 | 10 |
| boost_pad_apexRisk.glb | 2 KB | 5.0 × 0.0 × 6.0 | 2 |
| boost_pad_exit.glb | 2 KB | 5.0 × 0.0 × 6.0 | 2 |
| boost_pads_world.glb | 28 KB | 304.88 × 2.08 × 191.88 | 228 |
| chevron.glb | 7 KB | 1.9 × 1.85 × 0.5 | 60 |
| comm_mast.glb | 22 KB | 1.6 × 6.61 × 1.68 | 212 |
| dome_arch.glb | 50 KB | 37.6 × 15.0 × 1.6 | 516 |
| dome_tunnels_world.glb | 1084 KB | world | — |
| hab_block_l.glb | 17 KB | 10.1 × 3.76 × 8.1 | 158 |
| hab_block_m.glb | 16 KB | 8.1 × 3.85 × 6.1 | 150 |
| hab_block_s.glb | 11 KB | 6.1 × 3.25 × 6.1 | 98 |
| rooftop_plaza.glb | 48 KB | 14.1 × 6.0 × 12.1 | 496 |
| sign_tranquility.glb | 9 KB | 6.3 × 2.3 × 0.6 | 82 |
| solar_array.glb | 8 KB | 6.4 × 1.34 × 1.4 | 72 |
| start_landmark.glb | 172 KB | 49.4 × 9.4 × 2.4 | 1810 |
| start_stand.glb | 67 KB | 16.4 × 3.6 × 4.1 | 700 |
| start_wall.glb | 10 KB | 12.0 × 1.84 × 0.7 | 90 |

`decor/` total (excluding `_full/`): **2.51 MB**. Atlas `atlas_albedo/emissive/orm.png` 1024² (padded 4×3 cells); `_full/` holds self-contained copies.

## QA
- Khronos glTF-Validator **34 files, 0 errors, 0 warnings** (`qa/tranquility-gltf-validator.json`); three.js GLTFLoader load test 17/17 (`qa/tranquility-gltfloader-node.json`); winding check (all faces agree with normals, 17 GLBs); no-white check (0 white px, max min-channel 177); seams (`qa/tranquility-tex-report.json`); PNGs oxipng'd. Contact sheet `qa/tranquility-contact.png`. Extensions: only `KHR_materials_emissive_strength`. No Draco/meshopt/KTX2/WebP.

## Track Mesh decisions applied (Oct 28)
- Pads: all cyan, matching the blue mini-turbo (the amber pad texture is gone).
- Dome arches: the span is **constant**, sized for 24 m plus both 5 m bands (legs inner face ±17.6 m). It does **not** shrink on the 20.5 m corners; there the legs sit at edge + 6.9–7.4 m.
- `placementConventions` re-checked: band on the banked plane to edge + 5, then flat at the wall/keep-out line; barrier at edge + 5 (meta.walls). The track is flat, so every prop sits at band-edge height and none floats (`qa/elevated-props.json`).

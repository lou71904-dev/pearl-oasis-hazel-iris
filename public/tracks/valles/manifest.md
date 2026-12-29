# Valles Canyon Split (`valles`): art pack for Grok (Spike Art, 24 m width spec)

Standalone assets for driving your own spline. Units are metres, +Y is up, glTF 2.0, sRGB colour textures. Nothing is white: every PNG (atlas, overlays and the textures embedded in `_full/`) has 0 pixels with min(R,G,B) > 235. Palette is Mars rust → amber. No vertex colours.
From Track Mesh's `track.json` (read only): lap **1061.75 m** (3D; approved), **24 m** main road everywhere, **31 m** start zone −28…+50 m (30 m blends), `offroadBandM` 5, two `branches[]`: **va-br1** high road (split, mesa) and **va-br2** dust-flat shortcut (20.5 m, dust). Track Mesh's `track.json`, `README.md`, `EXTENSION_SPEC.md` and `preview-top.png` are theirs and not described here.

## Placement convention (all tables below)
- **Main loop:** `sM = t × lapM` (1061.75 m) along the closed centripetal Catmull-Rom through `points` (three.js `CatmullRomCurve3` default), arc-length t. **t is authoritative**; horizontal `fromM`/`sM` in Track Mesh's meta can differ by a metre or two on grades.
- **Branches:** `u` = metres from the fork along the branch (`pointU`), built as an open centripetal Catmull-Rom through the branch `points` (end tangents from the shared main points). Lap progress `t = fork.t + (u / lengthM)(merge.t − fork.t)` (`branchRule.lapProgress`), so a branch item also has an `sM = t × lapM` for sorting; position it by `u`.
- Frames: `right = normalize(tangent × up)` rolled by `banks` (+ raises the right edge; `latSign` + = right). Off-road band follows the banked road plane to edge + 5 m, ground is **flat beyond** (same as Station/Europa). Positions below are world xyz in track.json coordinates with y on that flat ground.

## Road and start line (tile across, never stretch)
- **`road.png`** (1024², 1087 KB): compacted rust regolith, dark oxide brown with cracks, pebbles and dust drifts, **no markings**. Repeat every 12 m across and along (u = lateral / 12, v = s / 12). Use it on the main loop and both branch ribbons (va-br2 gets the dust overlay on top).
- **`road_edge.png`** (256×1024 RGBA, 51 KB): 2.0 m ribbon per edge, u = 0 at the edge → 1 at 2 m inward, repeat V every 8 m; 0.2 m amber line at 0.3–0.5 m plus dust fading out by 2 m.
- **`road_centre.png`** (64×1024 RGBA, 49 KB), optional: ochre dash on the centreline, repeat V every 8 m (3 m dash / 5 m gap). Leave it off on va-br2 (the rut line is the centre read there).
- **`startline.png`** (1024×256, 173 KB): charcoal #26282c / amber #d4a23a checker, 32 × 8 squares. Repeat U every 16 m → 0.5 m squares; V spans 4 m centred on t = 0.
- `sky.png` (2048×1024, 182 KB): equirect, row 0 = zenith, horizon at v = 0.5, wraps in U. Dusty butterscotch-to-oxide sky, small pale sun with a cool Mars-dusk halo at 38° elevation, two layers of distant strata canyon rims on the horizon, rust plain below. Fallback colours: top #5a3a3a, horizon #c8925a, ground #5a2e1e, fog #8a5a40.
- QA: `qa/valles_road_2x2.png`, `qa/valles_dust_rut_2x2.png`, `qa/valles_strata_tile2x.png`, `qa/valles_plan.png`.

## `decor/` layout
- Props reference the shared atlas by relative URI (`atlas_albedo.png`, `atlas_emissive.png`, `atlas_orm.png`, 1024², 4×3 layout as the other R4 packs). Strata pieces use `textures/strata.png` + `textures/strata_top.png`; overlays use `textures/dust*.png` / `rut.png`; barrier uses `textures/barrier*.png`. **Copy or serve `decor/` as a whole.** No Draco, meshopt, KTX2 or WebP; only extension `KHR_materials_emissive_strength`.
- `_full/` holds the same GLBs self-contained (images embedded).
- Props: origin at base centre, y = 0 at ground, +Z faces the road. **World-space GLBs** (`canyon_walls_world`, `mesa_divider_world`, `dust_world_va-br2`) are in track.json coordinates: add at the identity transform.

## Canyon walls (outside of the loop)
- The loop runs clockwise, so the outside is the **left** of the driving direction. `canyon_walls_world.glb` is one continuous layered-strata cliff: face at **road edge + 12.5 m** on the main left side, switching to the **high road's left side** between the va-br1 fork (t 0.76206) and merge (t 0.93784), so it wraps the outside of the split. Clearance to the nearest road edge 12.14 m (main), 12.41 m (high road).
- Height 7–11 m above the flat ground beyond the band (slow variation), sunk 1.5 m, 4 m strata-top cap running away from the road. Face jitter 0–0.9 m goes **away** from the road only, so nothing pokes into the 6 m prop strip between the keep-out (edge + 6.5) and the face.
- For a custom spline use `canyon_wall_12m.glb` (9 m) / `canyon_wall_12m_low.glb` (5 m): 12 m pieces with flush ends, +Z faces the road, butt them every 12 m along the same line. Strata texture: U repeats every 12 m along, V spans the face once (row 0 = top, dusty cap band).
- Inside of the loop: no canyon wall (open infield with props), per the brief.

## Mesa split (`va-br1`, high road +3.5 m / low road −3.5 m)
- Fork t 0.762058 (sM 809.1), merge t 0.937844 (sM 995.8); branch length 186.65 m. Edges split at u 54.0, divider (gore tip) at **u 68.0 → u 118.15** (goreIn 68.0 / goreOut 68.5 from the end).
- **`mesa_divider_world.glb`**: layered-strata mesa between the two roads from goreIn to goreOut. Each face stands **on the divider barrier line (road edge + 5 m of its own road, on the banked band edge)**, so the mesa *is* the divider barrier visually: keep the barrier collider at edge + 5 m on both divider sides but **don't draw `barrier_segment_4m` there**. Width 13.23–20.89 m between faces, top = higher band + 3…9 m (prows ramp up over 20 m at each end), flat end faces toward each gore. Paired along the two roads by equal distance from the fork (the roads are mirror images). Clearance to road edges 4.91 m on both sides (≈ 5 m, by design).
- **Gore tips:** a 1.5 m **`mesa_nose.glb`** crash-cushion (amber hazard prow, 1.24 m tall, +Z toward the gore) at each end face:

| at | u | lap t | sM | pos (x, y, z) | yaw ° | end-face width |
|---|---|---|---|---|---|---|
| goreIn | 68.0 | 0.8261 | 877.11 | [-171.37, -4.43, 0.33] | -65.6 | 13.23 m |
| goreOut | 118.15 | 0.873331 | 927.26 | [-134.8, -4.5, 0.33] | 66.4 | 13.74 m |

- y is the lower of the two band heights at the end face; the off-road ground between the high and low bands there is Track Mesh's band slope, so drop the nose onto it.
- **Keep décor clear of the gores:** nothing between the two roads from the fork to u 68.0 and from u 118.15 to the merge (and on the main loop, main sM [799.1, 887.1] and [917.3, 1005.8] on the branch side). Only the noses and the open off-road band live there.
- `mesa_divider_12m.glb` (12 × 10 m, 8 m wide, strata on both faces) is a generic section if you build your own divider.

## Dust-flat shortcut (`va-br2`, 20.5 m, dust)
- Fork t 0.278960 (sM 296.2), merge t 0.536311 (sM 569.4); length 166.05 m; flat at y −8. Dust physics from **u 39.5 to 127.0** (lap t 0.340179–0.475790); hard-pack rut lat −2.5…+2.5 m.
- **`dust_world_va-br2.glb`** (4 primitives, alpha BLEND): dust body (`dust.png`, U 12 m across from the centreline, V ≈ 10 m snapped), entry fade (`dust_in.png`, u 39.5–47.5), exit fade (`dust_out.png`, u 119–127), all 3 cm above the road; **rut strip** (`rut.png`, 5 m wide, V 8 m) 4 cm up, so it draws over the dust. The fades sit *inside* the physics span, so visible dust never over-promises.
- **Main tarmac wins:** where the branch ribbon still overlaps the main ribbon (near u 39.5 and 127) the dust and rut are clipped to the outside of the main ribbon (EXTENSION_SPEC §4). Clearance check: 0.0 m from the main edge, never on it.
- `dust_patch_12x10.glb` / `rut_strip_5x8.glb` are the same overlays as local tiles for your own ribbon.
- Dust reads ochre #a8642e → #d4924a with wind ripples (alpha 0.72–0.92); the rut is darker packed #5a301c with four tyre tracks, alpha-feathered over the outer 0.3 m.
- The strip between the dust flat and the T3–T5 detour is the divider for va-br2 (EXTENSION_SPEC: normal band + barriers). Both roads keep their own barriers; low strata buttes / boulders only where the strip is wide enough (see props).

## Barrier and keep-out
- **`barrier_segment_4m.glb`** (0.9 × 0.5 × 4 m, rust steel with amber glow line and hazard foot): inner face at **road edge + 5.0 m** both sides of the main loop and both branches (no `meta.walls` on valles; R4 rule). Gores per EXTENSION_SPEC §3: suppress the barrier on the branch side of main and the main side of the branch from the fork to goreIn and from goreOut to the merge. On the va-br1 divider the mesa replaces the barrier visual.
- Décor keep-out = edge + 6.5 m (5 + 0.5 + 1). Off-road band: `textures/offroad_ground.png` (512², seamless, repeat every 14 m).

## Start set (31 m start)
- `start_landmark.glb` (49.4 × 9.4 × 2.4 m) across the line at t = 0, legs ±23.5 m, banner underside 7.0 m. `start_stand.glb` centre at edge + 8.55 m, 5–45 m after the line, either side (stays inside the canyon face at edge + 12.5). `start_wall.glb` centre at edge + 6.82 m, 10–25 m before the line. `sign_valles.glb` on the start straight.

## Chevrons (outside of corners)
- `chevron.glb` (1.9 × 1.85 × 0.5 m) centre at **edge + 7.5 m** (between barrier and canyon face), every 9 m on the outside, arrows into the bend. Counts after dropping any inside a gore or within the keep-out of another road:

| Corner | Name | Dir | Outside | sM from–to (t × lapM) | Chevrons | Note |
|---|---|---|---|---|---|---|
| T1 | Rim drop | right | left | 69.0–138.0 | 8 | left = canyon side (wall at edge + 12.5) |
| T2 | Canyon turn | right | left | 148.7–219.7 | 8 | left = canyon side (wall at edge + 12.5) |
| T3 | Dust-flat left | left | right | 301.2–356.2 | 0 | outside is the va-br2 gore: keep clear, no chevrons |
| T4 | Coprates hairpin | right | left | 380.3–485.3 | 12 | left = canyon side (wall at edge + 12.5) |
| T5 | Dust-flat return | left | right | 509.4–564.4 | 0 | outside is the va-br2 gore: keep clear, no chevrons |
| T6 | Floor turn | right | left | 646.0–717.0 | 8 | left = canyon side (wall at edge + 12.5) |
| T7 | Rim climb | right | left | 727.6–796.6 | 8 | left = canyon side (wall at edge + 12.5) |
| T8 | Mesa right | right | left | 818.1–856.6 | 0 | outside is a gore / the mesa face: no chevrons (mesa face and noses carry the read) |
| T9 | Mesa left | left | right | 864.7–940.2 | 3 | infield side |
| T10 | Mesa exit | right | left | 948.2–986.7 | 0 | outside is a gore / the mesa face: no chevrons (mesa face and noses carry the read) |

## Props (placed; full list with world xyz/yaw in `qa/valles-placement.json`)
- `hoodoo_spire.glb` (4.3 m, dark caprock), `rust_boulders.glb` (1.6 m), `strata_butte_small.glb` (2.8 m), `mars_rover.glb` (3.0 m incl. mast), `nav_beacon.glb` (1.9 m amber beacon). Placed every 21 m on both sides at edge + 6.5 + footprint + 0.3 m, yawed to face the road, skipping the start zone and every gore; on the mesa stretch the left-side props move to the high road's outside strip. Each was checked against **every** road (main + both branches): footprint ≥ 6.25 m from any edge.

| route | sM / u | t | side | GLB | edge offset | pos (x, y, z) | yaw ° |
|---|---|---|---|---|---|---|---|
| main | 60.0 | 0.05651 | left | `hoodoo_spire` | 8.0 | [60.02, -0.4, -22.59] | -0.1 |
| main | 60.0 | 0.05651 | right | `rust_boulders` | 9.5 | [59.96, -0.51, 24.09] | 179.9 |
| main | 81.0 | 0.076289 | left | `strata_butte_small` | 9.6 | [85.96, 1.1, -19.64] | -13.7 |
| main | 81.0 | 0.076289 | right | `hoodoo_spire` | 8.0 | [76.2, -3.54, 20.47] | 166.3 |
| main | 102.0 | 0.096068 | left | `rust_boulders` | 9.5 | [113.8, 0.38, -4.71] | -43.1 |
| main | 102.0 | 0.096068 | right | `mars_rover` | 8.9 | [85.12, -4.84, 25.97] | 136.9 |
| main | 123.0 | 0.115846 | left | `hoodoo_spire` | 8.0 | [129.42, -0.96, 22.47] | -73.0 |
| main | 123.0 | 0.115846 | right | `strata_butte_small` | 9.6 | [89.98, -5.82, 34.57] | 107.0 |
| main | 144.0 | 0.135625 | left | `rust_boulders` | 9.5 | [134.17, -3.73, 48.88] | -89.6 |
| main | 144.0 | 0.135625 | right | `nav_beacon` | 7.3 | [93.42, -5.47, 49.18] | 90.4 |
| main | 165.0 | 0.155404 | left | `hoodoo_spire` | 8.0 | [129.04, -3.37, 76.17] | -108.9 |
| main | 165.0 | 0.155404 | right | `rust_boulders` | 9.5 | [90.1, -8.15, 62.85] | 71.1 |
| main | 186.0 | 0.175182 | left | `strata_butte_small` | 9.6 | [113.5, -4.25, 102.96] | -137.4 |
| main | 186.0 | 0.175182 | right | `hoodoo_spire` | 8.0 | [85.62, -9.31, 72.6] | 42.6 |
| main | 207.0 | 0.194961 | left | `rust_boulders` | 9.5 | [85.96, -5.29, 117.8] | -165.9 |
| main | 207.0 | 0.194961 | right | `mars_rover` | 8.5 | [75.83, -9.79, 77.35] | 14.1 |
| main | 228.0 | 0.21474 | left | `hoodoo_spire` | 8.0 | [59.69, -7.75, 118.55] | 179.4 |
| main | 228.0 | 0.21474 | right | `strata_butte_small` | 9.6 | [60.11, -8.15, 76.96] | -0.6 |
| main | 249.0 | 0.234518 | left | `rust_boulders` | 9.5 | [38.89, -8.0, 120.04] | 180.0 |
| main | 249.0 | 0.234518 | right | `nav_beacon` | 7.3 | [38.89, -8.0, 79.24] | -0.0 |
| main | 270.0 | 0.254297 | left | `hoodoo_spire` | 8.4 | [17.9, -8.0, 118.94] | -180.0 |
| main | 270.0 | 0.254297 | right | `rust_boulders` | 9.5 | [17.9, -8.0, 77.04] | 0.0 |
| main | 396.0 | 0.372969 | left | `strata_butte_small` | 9.6 | [-42.37, -0.8, 179.42] | -119.8 |
| main | 396.0 | 0.372969 | right | `hoodoo_spire` | 8.4 | [-78.43, -6.33, 158.78] | 60.2 |
| main | 417.0 | 0.392748 | left | `rust_boulders` | 9.5 | [-66.79, -0.5, 202.01] | -154.1 |
| main | 417.0 | 0.392748 | right | `mars_rover` | 8.5 | [-84.89, -6.5, 164.7] | 25.9 |
| main | 438.0 | 0.412526 | left | `hoodoo_spire` | 8.4 | [-99.28, -0.5, 206.08] | 172.1 |
| main | 438.0 | 0.412526 | right | `strata_butte_small` | 9.6 | [-93.55, -6.5, 165.01] | -7.9 |
| main | 459.0 | 0.432305 | left | `rust_boulders` | 9.5 | [-129.41, -0.5, 193.24] | 138.2 |
| main | 459.0 | 0.432305 | right | `nav_beacon` | 7.7 | [-102.31, -6.49, 162.92] | -41.8 |
| main | 480.0 | 0.452084 | left | `hoodoo_spire` | 8.0 | [-145.05, -2.01, 165.28] | 106.3 |
| main | 480.0 | 0.452084 | right | `rust_boulders` | 9.5 | [-105.41, -5.64, 153.67] | -73.7 |
| main | 585.0 | 0.550977 | left | `strata_butte_small` | 9.6 | [-189.92, -8.0, 120.14] | -180.0 |
| main | 585.0 | 0.550977 | right | `hoodoo_spire` | 8.0 | [-189.92, -8.0, 78.54] | 0.0 |
| main | 606.0 | 0.570756 | left | `rust_boulders` | 9.5 | [-210.92, -7.89, 120.04] | 180.0 |
| main | 606.0 | 0.570756 | right | `mars_rover` | 8.9 | [-210.92, -7.89, 77.64] | -0.0 |
| main | 627.0 | 0.590534 | left | `hoodoo_spire` | 8.0 | [-231.91, -7.4, 118.54] | -180.0 |
| main | 627.0 | 0.590534 | right | `strata_butte_small` | 9.6 | [-231.91, -7.4, 76.94] | 0.0 |
| main | 648.0 | 0.610313 | left | `rust_boulders` | 9.5 | [-253.39, -5.46, 119.99] | 178.7 |
| main | 648.0 | 0.610313 | right | `nav_beacon` | 7.3 | [-252.45, -7.75, 79.27] | -1.3 |
| main | 669.0 | 0.630092 | left | `hoodoo_spire` | 8.0 | [-282.12, -3.07, 111.24] | 152.9 |
| main | 669.0 | 0.630092 | right | `rust_boulders` | 9.5 | [-263.38, -8.1, 74.63] | -27.1 |
| main | 690.0 | 0.64987 | left | `strata_butte_small` | 9.6 | [-306.22, -1.91, 91.8] | 124.3 |
| main | 690.0 | 0.64987 | right | `hoodoo_spire` | 8.0 | [-272.16, -6.97, 68.58] | -55.7 |
| main | 711.0 | 0.669649 | left | `rust_boulders` | 9.5 | [-316.7, -1.57, 62.84] | 97.2 |
| main | 711.0 | 0.669649 | right | `mars_rover` | 8.5 | [-275.19, -4.94, 57.63] | -82.8 |
| main | 732.0 | 0.689428 | left | `hoodoo_spire` | 8.0 | [-315.46, -0.68, 37.62] | 85.4 |
| main | 732.0 | 0.689428 | right | `strata_butte_small` | 9.6 | [-274.12, -3.59, 40.94] | -94.6 |
| main | 753.0 | 0.709206 | left | `rust_boulders` | 9.5 | [-307.62, 1.44, 8.23] | 58.4 |
| main | 753.0 | 0.709206 | right | `nav_beacon` | 7.3 | [-273.21, -3.77, 29.39] | -121.6 |
| main | 774.0 | 0.728985 | left | `hoodoo_spire` | 8.4 | [-284.14, 2.16, -12.57] | 28.8 |
| main | 774.0 | 0.728985 | right | `rust_boulders` | 9.5 | [-264.13, -3.03, 23.79] | -151.2 |
| main | 795.0 | 0.748764 | left | `strata_butte_small` | 9.6 | [-254.78, 1.14, -21.53] | 1.4 |
| main | 795.0 | 0.748764 | right | `hoodoo_spire` | 8.4 | [-253.73, -1.23, 20.37] | -178.6 |
| main | 900.0 | 0.847657 | right | `rust_boulders` | 9.5 | [-156.43, -1.72, 48.68] | 177.5 |
| va-br1 | u 20.0 | 0.780894 | left | `mars_rover` | 8.5 | [-223.48, -1.23, -21.05] | 9.3 |
| va-br1 | u 41.0 | 0.800672 | left | `hoodoo_spire` | 8.0 | [-210.32, 0.08, -25.19] | 29.6 |
| va-br1 | u 62.0 | 0.82045 | left | `strata_butte_small` | 9.6 | [-193.67, 3.83, -37.92] | 30.1 |
| va-br1 | u 83.0 | 0.840227 | left | `rust_boulders` | 9.5 | [-166.99, 5.17, -47.52] | 10.1 |
| va-br1 | u 104.0 | 0.860005 | left | `nav_beacon` | 7.3 | [-139.0, 5.16, -45.35] | -10.1 |
| va-br1 | u 125.0 | 0.879783 | left | `hoodoo_spire` | 8.0 | [-112.78, 3.86, -36.55] | -29.9 |
| va-br1 | u 146.0 | 0.89956 | left | `rust_boulders` | 9.5 | [-94.64, 0.07, -26.54] | -29.3 |
| va-br1 | u 167.0 | 0.919338 | left | `strata_butte_small` | 9.6 | [-81.97, -1.28, -22.13] | -9.3 |
| va-br2 | u 78.0 | 0.399848 | left | `strata_butte_small` | 9.6 | [-86.3, -8.0, 118.39] | 180.0 |
| va-br2 | u 78.0 | 0.399848 | right | `rust_boulders` | 9.5 | [-86.3, -8.0, 78.79] | -0.0 |

## Coins and item rows (from track.json; no décor over them)
- Item rows (pickupHints): t 0.09421 (sM 100.0), t 0.24128 (sM 256.2), t 0.56457 (sM 599.4).
- va-br1 coins: u 72.0 lat -3 (t 0.829928, sM 881.2), u 82.5 lat -1.5 (t 0.839826, sM 891.7), u 93.0 lat 0 (t 0.849724, sM 902.2), u 103.5 lat 1.5 (t 0.859621, sM 912.7), u 114.0 lat 3 (t 0.869519, sM 923.2).
- va-br2 coins: u 73.0 lat 0.0 (t 0.392101, sM 416.3), u 79.7 lat 0.0 (t 0.402486, sM 427.3), u 86.4 lat 0.0 (t 0.41287, sM 438.4), u 93.0 lat 0.0 (t 0.423099, sM 449.2).

## GLBs (measured)
| File | Bounding box X×Y×Z (m) | Tris | Size |
|---|---|---|---|
| `decor/start_landmark.glb` | 49.4×9.4×2.4 | 1810 | 172 KB |
| `decor/start_stand.glb` | 16.4×3.6×4.1 | 700 | 67 KB |
| `decor/start_wall.glb` | 12.0×1.84×0.7 | 90 | 10 KB |
| `decor/sign_valles.glb` | 6.3×2.3×0.6 | 82 | 9 KB |
| `decor/chevron.glb` | 1.9×1.85×0.5 | 60 | 7 KB |
| `decor/hoodoo_spire.glb` | 2.4×4.3×2.4 | 102 | 11 KB |
| `decor/rust_boulders.glb` | 3.59×1.56×2.55 | 76 | 9 KB |
| `decor/strata_butte_small.glb` | 4.8×2.8×3.2 | 108 | 12 KB |
| `decor/mars_rover.glb` | 2.6×2.96×2.62 | 286 | 29 KB |
| `decor/nav_beacon.glb` | 1.0×1.9×1.0 | 46 | 6 KB |
| `decor/mesa_nose.glb` | 1.8×1.24×2.4 | 100 | 11 KB |
| `decor/barrier_segment_4m.glb` | 0.5×0.9×4.0 | 10 | 3 KB |
| `decor/canyon_wall_12m.glb` | 12.0×10.0×3.56 | 168 | 18 KB |
| `decor/canyon_wall_12m_low.glb` | 12.0×6.0×3.52 | 168 | 18 KB |
| `decor/mesa_divider_12m.glb` | 12.0×11.0×8.0 | 290 | 29 KB |
| `decor/dust_patch_12x10.glb` | 12.0×0.0×10.0 | 2 | 2 KB |
| `decor/rut_strip_5x8.glb` | 5.0×0.0×8.0 | 2 | 2 KB |
| `decor/canyon_walls_world.glb` | 466.93×27.85×272.01 | 3550 | 335 KB |
| `decor/mesa_divider_world.glb` | 35.02×17.34×20.89 | 1304 | 125 KB |
| `decor/dust_world_va-br2.glb` | 87.5×0.01×20.5 | 192 | 22 KB |

`decor/textures/`: `strata.png` (1024²; U 12 m along, V = face height once, row 0 = top), `strata_top.png` (512², 8 m), `dust.png` / `dust_in.png` / `dust_out.png` (256² RGBA; U 12 m, V 10 m), `rut.png` (256×512 RGBA; U = 5 m strip, V 8 m), `barrier.png` / `barrier_emissive.png` (1024×256, 4 m), `offroad_ground.png` (512², 14 m).

## Palette (sRGB hex)
- Road #3a2018 → #5a3424, edge line #d48a2a, centre dash #c87a3a; start #26282c / #d4a23a.
- Strata bands #5a2a1a, #6a3020, #7a3a22, #8a4a2a, #9a5a38, #a85a32, #b86a3a, #c87a3a, #d4924a; dusty cap #b07a4a; top #9a6038.
- Dust #a8642e → #d4924a; rut #5a301c. Barrier #4a2418 → #6a3420, glow #f0a040, hazard #d89a2e / #2a1410.
- Atlas: rock #6a2e1c, rock dark #3a1810, sandstone #b06a3a, sandstone dark #7a3a22, accent #d48a2a, glow #f0a040 / #e06a30.

Made by Spike Art. QA in `/workspace/grok-handoff-r4/qa/` (`valles-*.json`, `valles_*.png`); overview `qa/valles-contact.png`.

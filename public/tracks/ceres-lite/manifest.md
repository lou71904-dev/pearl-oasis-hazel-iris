# Ceres Meteor Field lite (`ceres-lite`): art pack for Grok (Spike Art, 24 m width spec)

Standalone assets for driving your own spline. Metres, +Y up, glTF 2.0, sRGB colour textures. **No white anywhere** (every PNG incl. `_full/` embeds: 0 px with min(R,G,B) > 235). Palette: Ceres regolith — slate grey-brown road, dark umber crater floors, **amber rims**, ember accents, meteor-gold coins.

From Track Mesh's `track.json` (read only): lap **835.491 m** (3D; `lapHorizontalM` 835.0), heights 0–4.4 m, banks −10…+12°, 24 m road with a 20.5 m T1 hairpin and T3 zone, 31 m start zone, `offroadBandM` 5. **10 static `craters[]`**, 30 `meteorGold` coins.

## Placement convention
- `meta.placementConventions`: **t is authoritative**, `sM = t × lapM` (835.491 m, 3D arc of the closed centripetal Catmull-Rom = three.js `CatmullRomCurve3` default), `lat` + = right of travel **in the local (banked) road plane**.
- Crater distance is the road-frame `d = √(ds² + dl²)` (EXTENSION_SPEC §1). The world crater mesh is built in exactly that frame: vertex = `frame(t·lapM + ds).p + right·(lat + dl) + up·lift`, so the 0.7 R / 1.0 R lines on the decal sit where the physics floor / rim edges are, including on the banked/graded sections.
- Band follows the banked plane to edge + 5 m, flat beyond; barrier inner face edge + 5.0 m (0.5 m deep); décor keep-out edge + 6.5 m. `meta.walls` now confirms the barrier at edge + 5 m on both sides for the whole lap, and `placementConventions` confirms the band rule; every prop footprint was re-checked against them. Props: origin base-centre, **+Z faces the road**; instance lists in `qa/ceres-lite-placement.json`.

## Road, lines, sky
- **`road.png`** (1024², 748 KB): slate grey-brown compacted regolith with small craterlets and grit, no markings; repeat every **12 m** across and along.
- **`road_edge.png`** (256×1024 RGBA, 53 KB): 2 m ribbon per edge (u 0 at the edge → 1 at 2 m in), amber line 0.3–0.5 m + dust; repeat V every 8 m. **`road_centre.png`** (64×1024 RGBA): amber dash, 3 m on / 5 m off, V every 8 m (optional).
- **`startline.png`** (1024×256): umber #28231f / amber #d4a23a checker 32×8, U every 16 m, V spans 4 m on t = 0. **`sky.png`** (2048×1024 equirect, row 0 = zenith, horizon v 0.5, wraps U): black sky + stars, small capped sun (az 220°, el 30°) with an ember halo, dark curved crater-rim horizon with amber-lit edges.
- `decor/textures/offroad_ground.png` (512², 8 m repeat), `barrier.png` + `_emissive` (amber glow line, 4 m U).
- QA images: `qa/ceres-lite_road_2x2.png`, `qa/ceres-lite_crater_on_road.png`, `qa/ceres-lite_plan.png`; seams in `qa/ceres-lite-tex-report.json`.

## Craters (EXTENSION_SPEC §3 option A + optional rim)
- **`decor/textures/crater.png`** (512² RGBA) + `crater_emissive.png`: square decal spanning **2.3 R** (centre = crater centre). Texture radius **0.7 R = floor edge** (thin ember line), **1.0 R = outer rim edge** (thin amber line). Floor: dark umber #2a2018…#3a2e24 with fractures and cosine-dip shading; rim band 0.7–1.0 R lighter regolith with an **amber crest at 0.9 R**; ejecta rays fade 1.0 → 1.15 R. Alpha 0.94 inside R. Emissive: faint amber on the crest only.
- **`crater_decal.glb`**: local quad, 18.4 m (built for R = 8), lift 0.025 m, BLEND. **Scale XZ uniformly by `radiusM / 8`** (7 m → 0.875, 9 m → 1.125). One InstancedMesh (+1 draw call). Use polygon offset / depthWrite off.
- **`crater_rim.glb`** (96 tris): optional lip, 0.25 m tall over the outer 1.2 m (R − 1.2 … R), amber inner slope; **scale X/Z by R/8, keep Y = 1**. Instanced (+1 draw call). Visual only — the physics rim is 0.7 R … R.
- **`craters_world.glb`** (291 KB): all 10 decals (10×10 grid each, conformed to the banked/graded road) + conformed rims; primitive i = decal of crater i, 10 + i = its rim. Add at identity. This is the drop-in for the surface hook's visuals.

| id | t | sM | lat | R | floor R | road half-width | past edge | decal scale |
|---|---|---|---|---|---|---|---|---|
| cl-c1 | 0.11375 | 95.04 | +4.0 | 8.0 | 5.6 | 12.0 | 0 m | 1.0 |
| cl-c2 | 0.15568 | 130.07 | -4.0 | 8.0 | 5.6 | 12.0 | 0 m | 1.0 |
| cl-c3 | 0.20360 | 170.11 | +5.0 | 9.0 | 6.3 | 12.0 | 2.0 m | 1.125 |
| cl-c4 | 0.24550 | 205.12 | -5.0 | 9.0 | 6.3 | 12.0 | 2.0 m | 1.125 |
| cl-c5 | 0.50905 | 425.31 | -4.0 | 8.0 | 5.6 | 11.17 | 0.83 m | 1.0 |
| cl-c6 | 0.55336 | 462.33 | +4.0 | 7.0 | 4.9 | 11.3 | 0 m | 0.875 |
| cl-c7 | 0.78450 | 655.44 | +4.0 | 8.0 | 5.6 | 12.0 | 0 m | 1.0 |
| cl-c8 | 0.82045 | 685.48 | -4.0 | 7.0 | 4.9 | 12.0 | 0 m | 0.875 |
| cl-c9 | 0.88391 | 738.5 | +3.0 | 7.0 | 4.9 | 12.0 | 0 m | 0.875 |
| cl-c10 | 0.92460 | 772.49 | -4.0 | 7.0 | 4.9 | 12.0 | 0 m | 0.875 |

c3/c4 (R 9) spill **2.0 m** into the off-road band and c5 0.83 m — matches `overEdgeM`; the conformed decal follows the banked band there (ejecta fade reaches 3.35 m past the edge, well inside the 5 m band). Floor = 0.7 R on all ten.

## Meteor gold
- **`meteor_gold_coin.glb`** (96 tris): 1.2 m gold disc, 0.12 m thick, meteor glyph (ember disc + streak) on both faces, `meteor_gold.png` + `_emissive` (256²), metal 0.9 / rough 0.35. Origin at the bottom of the rim; hover with the centre ≈ 1.0 m above the road (origin at road + 0.4 m along the road up), spin about +Y ≈ 180°/s. One InstancedMesh.
- 30 coins from `craters[].meteorGold` (t, lat) with world positions (`roadPos`, `originPos`) in the placement JSON; all ≥ 6.17 m inside the edge.

## Props
- `ceres_boulders`, `ejecta_mound` (ember vent ring), `survey_beacon` (amber lamp), `mining_rig` (4.2 m), `sign_ceres`, `chevron` (corner outsides, edge + 6.0 m), start set (`start_landmark` gantry, `start_stand`, `start_wall`), `barrier_segment_4m`.
- Placed **85** (ceres_boulders 23, ejecta_mound 23, mining_rig 11, sign_ceres 11, start_stand 3, start_wall 2, survey_beacon 12) + 37 chevrons; min footprint edge clearance **6.48 m** (keep-out 6.5), no overlaps.

## decor/ files
| file | size | bbox (m) | tris |
|---|---|---|---|
| barrier_segment_4m.glb | 2 KB | 0.5 × 0.9 × 4.0 | 10 |
| ceres_boulders.glb | 9 KB | 3.31 × 1.46 × 2.3 | 76 |
| chevron.glb | 7 KB | 1.9 × 1.85 × 0.5 | 60 |
| crater_decal.glb | 2 KB | 18.4 × 0.0 × 18.4 | 2 |
| crater_rim.glb | 11 KB | 16.0 × 0.25 × 16.0 | 96 |
| craters_world.glb | 291 KB | 266.53 × 5.93 × 233.87 | 2960 |
| ejecta_mound.glb | 12 KB | 5.12 × 1.3 × 5.04 | 114 |
| meteor_gold_coin.glb | 11 KB | 1.2 × 1.2 × 0.12 | 96 |
| mining_rig.glb | 11 KB | 3.36 × 4.2 × 2.24 | 100 |
| sign_ceres.glb | 9 KB | 6.3 × 2.3 × 0.6 | 82 |
| start_landmark.glb | 172 KB | 49.4 × 9.4 × 2.4 | 1810 |
| start_stand.glb | 67 KB | 16.4 × 3.6 × 4.1 | 700 |
| start_wall.glb | 10 KB | 12.0 × 1.84 × 0.7 | 90 |
| survey_beacon.glb | 9 KB | 1.4 × 2.67 × 1.4 | 76 |

`decor/` total excluding `_full/`: **1.73 MB**. Atlas 1024² (padded 4×3 cells); `_full/` = self-contained copies. `ceres` (full) reuses this sky/road/décor 1:1.

## QA
- Khronos glTF-Validator **28 files, 0 errors, 0 warnings**; three.js GLTFLoader 14/14; winding OK; no-white 0 px (max min-channel 186); seams OK; oxipng; only `KHR_materials_emissive_strength`. Contact sheet `qa/ceres-lite-contact.png`.

## Track Mesh decisions applied (Oct 28)
- Walls: `meta.walls` puts the barrier at edge + 5 m on both sides. Barrier inner face is at edge + 5.0, keep-out at edge + 6.5. Every prop clears it (min footprint clearance above), and chevrons sit between the barrier back face (edge + 5.5) and the keep-out.
- Coins: placed **exactly at (t, lat)** from `craters[].meteorGold` on the banked road. Origin is at road + 0.4 m along the road up, so the coin centre hovers at the normal 1.0 m. Coordinates are in `roadPos` / `originPos`.
- Elevated props: every prop sits at band-edge height (max deviation 0.005 m, `qa/elevated-props.json`). The 0–4.4 m rises have no bridges or decks, so every prop is treated as standing on ground; none was dropped.

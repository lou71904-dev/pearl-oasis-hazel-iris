# Ceres Meteor Shower (`ceres`, RED): art pack for Grok (Spike Art)

Same course as `ceres-lite` (max 7.7 cm curve difference at equal t; lap identical). **Sky, road, edge, centre, startline, atlas, crater/coin textures and all props are copies of the ceres-lite files** (byte-identical) — you can share them. This pack adds the live-shower FX and this track's own world GLBs. Metres, +Y up, glTF 2.0, no white anywhere; flash ≤ 235 per channel.

Lap **835.491 m**; `t` authoritative, `sM = t × lapM` (3D arc, closed centripetal Catmull-Rom), lat + = right in the banked road plane (`meta.placementConventions`). Band, barrier and keep-out follow `meta.walls`: barrier at edge + 5 m on both sides for the whole lap, inner face at edge + 5.0, keep-out at edge + 6.5. Every prop was re-checked against them.

## Shared with ceres-lite (see its manifest)
`sky.png`, `road.png`, `road_edge.png`, `road_centre.png`, `startline.png`, `decor/atlas_*`, `textures/{crater,crater_emissive,meteor_gold,meteor_gold_emissive,barrier,barrier_emissive,offroad_ground}.png`, props (`start_*`, `chevron`, `sign_ceres`, `ceres_boulders`, `ejecta_mound`, `survey_beacon`, `mining_rig`, `barrier_segment_4m`), `crater_decal.glb` (scale XZ by R/8), `crater_rim.glb`, `meteor_gold_coin.glb`.

## Permanent seed craters (4, static, never fade)
- **`static_craters_world.glb`** (118 KB): conformed decals (primitive i) + rims (4 + i), add at identity — same road-frame construction as ceres-lite.

| id | t | sM | lat | R | floor R | past edge |
|---|---|---|---|---|---|---|
| ce-c1 | 0.15568 | 130.07 | -4.0 | 8.0 | 5.6 | 0 m |
| ce-c2 | 0.50905 | 425.31 | -4.0 | 8.0 | 5.6 | 0.83 m |
| ce-c3 | 0.82045 | 685.48 | -4.0 | 7.0 | 4.9 | 0 m |
| ce-c4 | 0.88391 | 738.5 | +3.0 | 7.0 | 4.9 | 0 m |

12 static meteor-gold coins (`meteorGold`), placed **exactly at (t, lat)**. Origin is at road + 0.4 m along the road up, so the coin centre hovers at the normal 1.0 m. World positions are in `qa/ceres-placement.json`.

## Impact zones (3)
- **`impact_zones_world.glb`** (78 KB): scorched-regolith ribbons (`zone_scorch.png`, BLEND) on **both off-road bands** (edge + 0.3 … + 5.0 m) over each zone t0…t1 — the road itself stays unmarked so telegraphs read clearly. **`sign_meteor_zone.glb`** (hazard board + ember triangle) both sides at t0·lapM − 20 m.

| zone | t0 → t1 | sM | leader entry sM | lat | R | telegraphS | rate/lap | skip laps |
|---|---|---|---|---|---|---|---|---|
| ce-iz1 | 0.08 → 0.26 | 66.8–217.2 | 6.8 | -10…10 | 8 | 1.8 | 3 | [1] |
| ce-iz2 | 0.44 → 0.6 | 367.6–501.3 | 307.6 | -9…9 | 7 | 1.6 | 2 | [] |
| ce-iz3 | 0.78 → 0.93 | 651.7–777.0 | 591.7 | -10…10 | 8 | 2.0 | 2 | [] |

## Pooled / instanced FX (EXTENSION_SPEC §8: ≈ 6 draw calls)
| piece | file | notes |
|---|---|---|
| telegraph shadow | `telegraph_shadow.glb` + `telegraph_shadow.png` | unit-radius 2 × 2 m quad at +0.035 m, umber #1a120c radial; XZ scale = R × grow(τ) |
| telegraph ring | `telegraph_ring.glb` + `telegraph_ring{,_emissive}.png` | unit-radius quad at +0.045 m; dashed amber ring at 0.93 R + faint 0.7 R floor hint; XZ scale = R (fixed); emissive strength 2.0 × ringEmissive(τ) |
| falling rock | `meteor.glb` + `meteor{,_emissive}.png` | 320 tris, ~2 m, dark basalt + ember veins; origin at the rock base (impact when it touches the road); ≤ 8 instances, visible for the last 0.35 s |
| ember trail | `meteor_trail.glb` + `meteor_trail{,_emissive}.png` | crossed double-sided quads, 9 m, +Y → −velocity; ember #f07828 → #a04018 → smoke; additive |
| impact flash | `impact_flash_sprite.glb` + `impact_flash_flipbook{,_emissive}.png` | 6 × 6 m billboard, 4 × 2 flipbook (frame k UV offset ((k%4)/4, ⌊k/4⌋/2), size 0.25 × 0.5), 8 frames over 0.32 s; orange #f07828 core → amber; **max channel 235** |
| dust puff | `dust_puff_sprite.glb` + `dust_puff_flipbook.png` | 8 × 8 m billboard, same flipbook layout, 8 frames over 1.2 s, scale 0.8 → 1.3, grey-brown, normal alpha |
| fresh crater | `crater_fresh_decal.glb` + `crater_fresh{,_emissive}.png` | same layout as crater_decal (floor 0.7 R, rim R; scale R/8); scorched floor + ember glow. **Fade:** emissiveStrength = 2.0·(1 − τL)², τL = time since impact / 32 s (≈ one lap at 26 m/s), clamped at 0; opacity 1 until retired (leader re-enters the zone), then 1 → 0 over 0.6 s (`fadeS`) |
| coins | `meteor_gold_coin.glb` | 3–5 per fresh crater on the open-lane rim (runtime) |

### Telegraph pulse curve (τ = t / telegraphS, 0 → 1 at impact)
- `n = round(2 · telegraphS)` whole pulses (1.6 s → 3 @ 1.875 Hz, 1.8 s → 4 @ 2.22 Hz, 2.0 s → 4 @ 2.0 Hz — ≈ the spec's 2 Hz, adjusted so a pulse **peaks exactly at impact**).
- `pulse(τ) = 0.5 + 0.5·cos(2π·n·(1 − τ))`
- `ringEmissive(τ) = (0.35 + 0.65·pulse)·(0.6 + 0.4·τ)`, `ringAlpha = 0.5 + 0.5·pulse`
- `ringColour = lerp(#f0a040 amber, #d83a1a red-orange, smoothstep(0.7, 1.0, τ))` (no white at any point)
- `shadowGrow(τ) = 0.2 + 0.8·(1 − (1 − τ)²)` × R (ease-out), `shadowAlpha = 0.35 + 0.45·τ`
- Sampled every 0.1 s for 1.6/1.8/2.0 s in `qa/ceres-pulse-curve.json`; chart `qa/ceres_pulse_curve.png`.

## Props placed
91 props (ceres_boulders 23, ejecta_mound 23, mining_rig 11, sign_ceres 11, sign_meteor_zone 6, start_stand 3, start_wall 2, survey_beacon 12) + 37 chevrons; min edge clearance 6.48 m.

## decor/ files
| file | size | bbox (m) | tris |
|---|---|---|---|
| barrier_segment_4m.glb | 2 KB | 0.5 × 0.9 × 4.0 | 10 |
| ceres_boulders.glb | 9 KB | 3.31 × 1.46 × 2.3 | 76 |
| chevron.glb | 7 KB | 1.9 × 1.85 × 0.5 | 60 |
| crater_decal.glb | 2 KB | 18.4 × 0.0 × 18.4 | 2 |
| crater_fresh_decal.glb | 2 KB | 18.4 × 0.0 × 18.4 | 2 |
| crater_rim.glb | 11 KB | 16.0 × 0.25 × 16.0 | 96 |
| dust_puff_sprite.glb | 2 KB | 8.0 × 8.0 × 0.0 | 2 |
| ejecta_mound.glb | 12 KB | 5.12 × 1.3 × 5.04 | 114 |
| impact_flash_sprite.glb | 2 KB | 6.0 × 6.0 × 0.0 | 2 |
| impact_zones_world.glb | 78 KB | 280.64 × 8.98 × 263.79 | 812 |
| meteor.glb | 32 KB | 1.93 × 1.66 × 2.13 | 320 |
| meteor_gold_coin.glb | 11 KB | 1.2 × 1.2 × 0.12 | 96 |
| meteor_trail.glb | 2 KB | 1.6 × 9.0 × 1.6 | 4 |
| mining_rig.glb | 11 KB | 3.36 × 4.2 × 2.24 | 100 |
| sign_ceres.glb | 9 KB | 6.3 × 2.3 × 0.6 | 82 |
| sign_meteor_zone.glb | 7 KB | 3.8 × 2.8 × 0.26 | 56 |
| start_landmark.glb | 172 KB | 49.4 × 9.4 × 2.4 | 1810 |
| start_stand.glb | 67 KB | 16.4 × 3.6 × 4.1 | 700 |
| start_wall.glb | 10 KB | 12.0 × 1.84 × 0.7 | 90 |
| static_craters_world.glb | 118 KB | 227.15 × 4.53 × 204.08 | 1184 |
| survey_beacon.glb | 9 KB | 1.4 × 2.67 × 1.4 | 76 |
| telegraph_ring.glb | 2 KB | 2.0 × 0.0 × 2.0 | 2 |
| telegraph_shadow.glb | 2 KB | 2.0 × 0.0 × 2.0 | 2 |

`decor/` excluding `_full/`: **3.03 MB** (if you share the ceres-lite files, the ceres-only extra is the FX + world GLBs/textures).

## QA
- Khronos glTF-Validator **46 files, 0 errors, 0 warnings**; three.js GLTFLoader 23/23; winding OK (23 GLBs); no-white 0 px (max min-channel 186); flash flipbook max channel 235; PNGs oxipng'd; only `KHR_materials_emissive_strength`. Contact sheet `qa/ceres-contact.png` (incl. FX strip + pulse chart).

## Track Mesh decisions applied (Oct 28)
- `meta.walls` edge + 5 m on both sides: barrier and keep-out re-checked. Coins placed exactly at (t, lat) at the normal hover height. Every prop sits at band-edge height, and none is unsupported (`qa/elevated-props.json`).
## Still open
1. Pulse rate: I round to whole pulses so the last peak lands on impact (1.875–2.22 Hz). Strict 2.0 Hz instead?
2. Zone scorch on the off-road bands only (road unmarked) — OK, or do you want a faint on-road zone tint?

# Europa Glacier Drift (`europa`): art pack for Grok (Spike Art, 24 m width spec)

Standalone assets for driving your own spline. Units are metres, +Y is up, glTF 2.0, sRGB colour textures. Nothing is white: every PNG (including the atlas, the grip decals and the textures embedded in `_full/`) has 0 pixels with min(R,G,B) > 235; ice reads teal/cyan. No vertex colours.
From Track Mesh's `track.json` meta (read only): lap **888.47 m** (3D; `sM = t × lapM` everywhere below), **24 m** base road, **20.5 m** crevasse S 237–347 m (`widthZones` `crevasse-S`, blend outside over 30 m), **31 m** start zone −28…+50 m (blend 30 m), 24 m held through both kickers (`jumpHold` 82–164.5 m and 456.5–539 m), `offroadBandM` 5, 5 `gripZones[]`, 2 frozen kickers (`jumps[]`, `hole: false`). Track Mesh's `track.json`, `README.md`, `EXTENSION_SPEC.md` and `preview-top.png` are theirs and not described here.

## Road and start line (tile across, never stretch)
- **`road.png`** (1024², 1294 KB): packed glacier ice, dark teal-navy with crack network and frost, **no markings**. **Repeat every 12 m across and 12 m along** (u = lateral / 12, v = s / 12). Works unchanged at 20.5, 24 and 31 m.
- **`road_edge.png`** (256×1024 RGBA, 84 KB): 2.0 m ribbon per edge, **u = 0 at the road edge → u = 1 at 2 m inward** (mirror on the other side), **repeat V every 8 m**; 0.2 m cyan line at 0.3–0.5 m plus frost fading out by 2 m. Alpha-blend.
- **`road_centre.png`** (64×1024 RGBA, 64 KB), optional: teal dash, 0.5 m strip on the centreline, **repeat V every 8 m** (3 m dash / 5 m gap, 0.15 m wide).
- **`startline.png`** (1024×256, 314 KB): navy #14203a / cyan #2bb5c9 checker, 32 × 8 squares. **Repeat U every 16 m** → 0.5 m squares (62 across at 31 m); **V spans 4 m**, centred on t = 0 (−2…+2 m). Seamless across.
- QA: `qa/europa_road_2x2.png`, `qa/europa_road_preview_20.5m_24m_31m.png`, `qa/europa_startline_tile2x.png`.

## Other top-level files
- `sky.png` (2048×1024, 456 KB): equirect (row 0 = zenith, horizon at v = 0.5, wraps in U). Black starfield, banded Jupiter (radius 22°) low in the sky near u ≈ 0.33, teal aurora curtains with a faint violet top, icy teal horizon haze, teal ice plain below. Fallback: top #02040a, mid #0a1a2e, horizon #1f6f84, ground #0c2a38, fog #0e2a36.

## `decor/` layout
- Props reference the shared atlas by relative URI (`atlas_albedo.png`, `atlas_emissive.png`, `atlas_orm.png`, 1024², same 4×3 layout as the R4 packs). Barrier, grip ribbons and kicker strips reference `textures/…`. **Copy or serve `decor/` as a whole.** No Draco, meshopt, KTX2 or WebP; the only extension is `KHR_materials_emissive_strength`.
- `_full/` holds the same GLBs self-contained (images embedded).
- Props: origin at base centre, y = 0 at ground, +Z faces the road. **World-space pieces** (`grip_zone_*.glb`, `kicker_lips_world.glb`, `terrace_cliffs_world.glb`) are in track.json coordinates: add them at the identity transform.

## Grip zones (`gripZones[]`) → art mapping
Two ways to show them; use one, not both (no transparency stacking):
1. **Shader tint (EXTENSION_SPEC §5, preferred on phones):** tint the road strip per `kind` with the colours below × `textures/grip_sheen_256.png` (256², seamless; repeat every 6 m), blend factor = the same `f` as the grip lookup (0 → 1 over `blendM` at each end), lateral hard edges at `latMin`/`latMax`.
2. **Overlay GLBs (drop-in):** `decor/grip_zone_<id>.glb`, one ribbon per zone, 3 cm above the road surface (black ice 4.5 cm), built on a closed centripetal Catmull-Rom through `points` (three.js `CatmullRomCurve3` default) with arc-length t, `sM = t × lapM`, widths/banks interpolated on `meta.pointT` and the banked frame `right = normalize(tangent × up)` rolled by `banks` (+ raises the right edge; `latSign` + = right). Each GLB has 3 primitives: entry blend (`grip_<kind>_in.png`, alpha 0 → full over `blendM`), body (`grip_<kind>.png`, V repeat ≈ 10 m snapped to whole repeats), exit blend (`grip_<kind>_out.png`). U repeats every 12 m across, measured from the centreline. `alphaMode` BLEND, depthWrite as usual for decals (use polygonOffset if you see z-fighting). If your road spline differs from Catmull-Rom, build the same ribbon on your own frames with these textures; the UV rules above are all you need.

| id | kind | grip | t0–t1 | sM (t × lapM) | lateral | blend | GLB | textures | tint |
|---|---|---|---|---|---|---|---|---|---|
| eu-g1 | ice | 0.55 | 0.18726–0.28298 | 166.4–251.4 | full width | 10.0 m | `grip_zone_eu-g1.glb` | `grip_ice[_in/_out].png` | #5fe3ef family (glaze #2a9aaa → #5fe3ef) |
| eu-g2 | blackice | 0.45 | 0.41643–0.47780 | 370.0–424.5 | 2 … 12 m (right side) | 10.0 m | `grip_zone_eu-g2.glb` | `grip_blackice[_in/_out].png` | **#0e3e54** (glaze #0a2a3c → #12506a, glints #2bb5c9, α 0.86–0.96) |
| eu-g3 | slush | 0.75 | 0.65381–0.74501 | 580.9–661.9 | full width | 10.0 m | `grip_zone_eu-g3.glb` | `grip_slush[_in/_out].png` | teal-grey #2c5a58 → #5fa8a0 |
| eu-g4 | blackice | 0.45 | 0.72924–0.78216 | 647.9–694.9 | -12 … -2 m (left side) | 10.0 m | `grip_zone_eu-g4.glb` | `grip_blackice[_in/_out].png` | **#0e3e54** (glaze #0a2a3c → #12506a, glints #2bb5c9, α 0.86–0.96) |
| eu-g5 | ice | 0.55 | 0.82100–0.92908 | 729.4–825.5 | full width | 10.0 m | `grip_zone_eu-g5.glb` | `grip_ice[_in/_out].png` | #5fe3ef family (glaze #2a9aaa → #5fe3ef) |

- The black-ice strips sit on the inside of T4 (eu-g2, right side) and T6 (eu-g4, left side). Risk coins (`coinHunt.riskCoins`) sit in their middle at lat +7 / −7 m.
- **eu-g3 (slush) / eu-g4 (black ice) overlap, 645–659 m** (horizontal `fromM/toM`; 647.9–661.9 m in t × lapM): **black ice reads on top.** Grip is the min (0.45 inside the strip). Overlay GLBs: the black-ice ribbons sit **4.5 cm** above the road vs 3 cm for slush/ice, so they draw over slush without renderOrder tricks (add renderOrder +1 on eu-g4 anyway if your decals disable depth write). The black-ice decal is now alpha 0.86–0.96, so slush barely shows through: black ice over slush averages **#114055**, black ice over bare road **#0f3d53** (same read), slush over road #2d595d. Shader-tint path: in the overlap use the black-ice tint, not a mix.
- **Black-ice hex (exact):** decal glaze gradient **#0a2a3c → #12506a** (noise-driven), sparse glints **#2bb5c9** (≤ 60% mix), alpha **0.86–0.96** (mean 0.91); texture mean colour **#0e3e54**. Tint for the shader path: **#0e3e54** at 0.9 over the road. Ice and slush unchanged (#2a9aaa → #5fe3ef; #2c5a58 → #5fa8a0).
- Decals are 256×256 (U 12 m × V 10 m), so they stay small on phones.

## Frozen kickers (`jumps[]`, `meta.kickers`; no hole)
- **Hazard strip on each lip:** `kicker_lip_24m.glb` (24 × 1 m flat strip, 2 cm up; origin at the lip centre, strip from z = −1 on the ramp face to z = 0 at the lip edge, X across). Place it at `tLip` in the ramp's pitched frame (14°). Or use `kicker_lips_world.glb`, which already conforms to both lips in world space (the last 1 m of each ramp face, full road width, 3 cm up). Texture `textures/kicker_lip.png` (1024×128): cyan/navy diagonal stripes, U repeats every 8 m across, V = 1 m with the cyan lip line at v = 0.
- **Keep-out for tall décor (anything above the barrier) from 20 m before the ramp to 4 m past the landing end, both sides.** Only barrier, chevrons and the terrace cliffs below in these spans; no pickups or Coin Hunt spawns either (`coinHunt.keepOut` covers ramp−20 → lip).
- **Band, barrier and terrace at the drop (`meta.walls`: band and barrier step down with the road):** the 5 m band follows the banked road plane down the knuckle and landing slope, and the barrier (edge + 5 m) follows it, so neither needs a special piece. Beyond the barrier the flat ground also falls with the road; **`terrace_cliffs_world.glb`** turns that fall into 4 glacier terraces per side per kicker: treads at fixed levels (snow-teal `offroad_ground.png`, 14 m repeat) and **cliff faces in dark slate rock/ice with teal ice layers** (`textures/terrace_cliff.png`, 512²: slate #1c2c3c / #2a3e4e, ice layers #17506a, veins #2a8a9a, frosted lip #2a7a8a; U 12 m, V 4 m; no white). Lateral span **road edge + 5.6 → + 30 m** (just behind the 0.5 m barrier), faces look downstream and toward the road, sunk 0.3 m into the sloping ground. Visual only, nothing on the road or band. Clearance: 5.59 m from the road edge at its own kicker, 49.7 m from any other leg.
- `terrace_step_12m.glb` is one 12 × 2.2 × 24.4 m step (inner face +Z toward the road, cliff on +X downstream) if you'd rather stack your own.

| kicker | side | step | sM from–to | tread y | face drop |
|---|---|---|---|---|---|
| eu-k1 | left | 1 | 95.1–105.6 | 0.67 | 1.98 m |
| eu-k1 | left | 2 | 105.6–112.3 | -1.28 | 1.98 m |
| eu-k1 | left | 3 | 112.3–118.3 | -3.23 | 1.97 m |
| eu-k1 | left | 4 | 118.3–127.6 | -5.19 | 1.97 m |
| eu-k1 | right | 1 | 95.1–106.8 | 0.67 | 2.3 m |
| eu-k1 | right | 2 | 106.8–114.3 | -1.6 | 2.33 m |
| eu-k1 | right | 3 | 114.3–122.3 | -3.88 | 2.29 m |
| eu-k1 | right | 4 | 122.3–139.8 | -6.15 | 2.28 m |
| eu-k2 | left | 1 | 471.8–482.3 | 0.68 | 2.17 m |
| eu-k2 | left | 2 | 482.3–489.3 | -1.44 | 2.16 m |
| eu-k2 | left | 3 | 489.3–496.3 | -3.56 | 2.18 m |
| eu-k2 | left | 4 | 496.3–512.8 | -5.68 | 2.12 m |
| eu-k2 | right | 1 | 471.8–482.3 | 0.68 | 2.17 m |
| eu-k2 | right | 2 | 482.3–489.3 | -1.44 | 2.16 m |
| eu-k2 | right | 3 | 489.3–496.3 | -3.56 | 2.18 m |
| eu-k2 | right | 4 | 496.3–512.8 | -5.68 | 2.12 m |

| kicker | ramp start | lip | knuckle end | land | land end | tall-décor keep-out (sM) | width hold |
|---|---|---|---|---|---|---|---|
| eu-k1 | 82.0 | 90.1 | 98.9 | 110.6 | 135.9 | **62.0 – 139.9** | 82.0–164.5 m |
| eu-k2 | 458.0 | 466.1 | 474.9 | 486.6 | 511.9 | **438.0 – 515.9** | 456.5–539.0 m |

Columns are t × lapM (3D). Track Mesh's horizontal `sRamp0M` / `sLipM` are 82.0 / 90.0 and 456.5 / 464.5 m; the 3D figure runs 1.5 m longer at eu-k2 because of the 8.5 m drop at eu-k1.

Banks are 0° from 25 m before each ramp to the landing end, so the lip strips are level across.

## Barrier and décor offsets
- **Barrier (`barrier_segment_4m.glb`, 0.9 m tall, 0.5 m deep, 4 m along +Z, symmetric frosted ice blocks with a cyan glow line):** inner face at **road edge + 5.0 m** on both sides, whole lap: matches `meta.walls` (left and right `barrier at road edge + 5 m`; re-checked against the updated track.json). It steps down with the road at both kicker drops. Inner face ±15.25 / ±17.0 / ±20.5 m on 20.5 / 24 / 31 m road. Ground band: `textures/offroad_ground.png` (512², seamless, repeat every 14 m).
- **Décor keep-out = half-width + 5.0 + 0.5 + 1.0 m:** ±16.75 m (20.5 m), ±18.5 m (24 m), ±22.0 m (31 m). Footprints in each node's `extras.footprint_xzr`.
- Off-road band (`meta.placementConventions.offroadBand`): follows the banked road plane for the 5 m band, flat beyond at the wall/keep-out line; positions use `sM = t × lapM` along the 3D curve (`placementConventions.sM`, t authoritative).

## Start pieces (31 m start)
- **`start_landmark.glb`** (49.4 × 9.4 × 2.4 m): gantry across the line at t = 0, X across, +Z faces the grid. Leg centres ±23.5 m; nothing inside ±22.3 m (keep-out ±22.0); banner underside 7.0 m.
- **`start_stand.glb`** (16.4 × 3.6 × 4.1 m): centre at road edge + 8.55 m, 5–45 m after the line on either side.
- **`start_wall.glb`** (12 × 1.84 × 0.64 m): centre at road edge + 6.82 m, 10–25 m before the line.
- **`sign_europa.glb`** (6.3 × 2.3 m, both faces printed): at the start straight and on the T1 approach (not inside the k1 keep-out 62–139.9 m).

## Chevrons (outside of corners)
- **`chevron.glb`** (1.9 × 1.85 × 0.5 m, under 2 m; board 0.95–1.85 m so it reads above the 0.9 m barrier). Centre at **road edge + 6.0 m**, every **9 m** from corner entry to exit on the **outside**, +Z right arrows / −Z left arrows, arrows pointing into the bend.

| Corner | Name | Dir | sM from–to | min R | Outside | Road W | Chevron centre | Count |
|---|---|---|---|---|---|---|---|---|
| T1 | Shelf sweeper | right | 139.0–225.0 | 60.2 m | left | 22.0 m | ±17.00 | ~10 |
| T2 | Crevasse S right | right | 241.0–290.0 | 35.2 m | left | 20.5 m | ±16.25 | ~6 |
| T3 | Crevasse S left | left | 294.0–343.0 | 35.2 m | right | 20.5 m | ±16.25 | ~6 |
| T4 | Ridge turn | right | 366.5–431.0 | 30.0 m | left | 22.7 m | ±17.37 | ~8 |
| T5 | Glacier sweeper | right | 580.0–647.0 | 45.1 m | left | 24.0 m | ±18.00 | ~8 |
| T6 | Slush kink | left | 653.0–686.0 | 40.1 m | right | 24.0 m | ±18.00 | ~4 |
| T7 | Aurora sweeper | right | 721.5–827.5 | 45.0 m | left | 24.0 m | ±18.00 | ~12 |

(Corner spans are Track Mesh's horizontal metres; they differ from t × lapM by under 1 m on this lap.)

## Other props (each side, outside the keep-out, never inside the kicker keep-outs)
- `ice_spire.glb` (3.6 m) and `ice_shard_cluster.glb` (2.6 m): every ~22 m, +1.4–3 m jitter; also on the outside of corner apexes.
- `frozen_boulder.glb` (1.35 m) and `ice_ridge_8m.glb` (1.6 m, runs along X, set it parallel to the road): every ~30 m, +1–3 m jitter.
- `cryo_geyser.glb` (3.0 m, emissive plume): every ~60 m, and one on the outside of T7 Aurora sweeper.
- `ice_arch.glb` (3.97 m roadside arch, does not span the road): every ~90 m, 2–3 m beyond the keep-out, facing the road.
- Sinks: rocky bases go up to 0.3 m below y = 0.

## Décor GLBs (measured)
| File | Bounding box X×Y×Z (m) | Top (m) | Tris | Size |
|---|---|---|---|---|
| `decor/start_landmark.glb` | 49.4×9.4×2.4 | 9.4 | 1810 | 172 KB |
| `decor/start_stand.glb` | 16.4×3.6×4.1 | 3.6 | 700 | 67 KB |
| `decor/start_wall.glb` | 12.0×1.84×0.7 | 1.84 | 90 | 10 KB |
| `decor/sign_europa.glb` | 6.3×2.3×0.6 | 2.3 | 82 | 9 KB |
| `decor/chevron.glb` | 1.9×1.85×0.5 | 1.85 | 60 | 7 KB |
| `decor/ice_spire.glb` | 2.24×3.8×2.19 | 3.6 | 72 | 8 KB |
| `decor/ice_shard_cluster.glb` | 2.51×2.82×2.28 | 2.6 | 108 | 12 KB |
| `decor/frozen_boulder.glb` | 2.93×1.64×2.38 | 1.35 | 52 | 7 KB |
| `decor/cryo_geyser.glb` | 3.23×3.1×3.4 | 3.0 | 124 | 13 KB |
| `decor/ice_ridge_8m.glb` | 8.0×1.8×2.0 | 1.6 | 44 | 6 KB |
| `decor/ice_arch.glb` | 4.66×4.22×1.43 | 3.97 | 128 | 14 KB |
| `decor/barrier_segment_4m.glb` | 0.5×0.9×4.0 | 0.9 | 10 | 3 KB |
| `decor/kicker_lip_24m.glb` | 24.0×0.0×1.0 | 0.02 | 2 | 2 KB |
| `decor/grip_zone_eu-g1.glb` | 53.94×5.4×81.08 | world | 172 | 19 KB |
| `decor/grip_zone_eu-g2.glb` | 28.43×2.85×34.57 | world | 110 | 14 KB |
| `decor/grip_zone_eu-g3.glb` | 55.86×4.17×71.96 | world | 164 | 19 KB |
| `decor/grip_zone_eu-g4.glb` | 21.93×2.25×42.35 | world | 96 | 12 KB |
| `decor/grip_zone_eu-g5.glb` | 54.61×4.92×90.24 | world | 194 | 21 KB |
| `decor/kicker_lips_world.glb` | 8.27×0.13×230.08 | world | 16 | 3 KB |
| `decor/terrace_cliffs_world.glb` | 95.86×9.41×288.47 | world | 1180 | 114 KB |
| `decor/terrace_step_12m.glb` | 12.0×2.5×24.4 | 2.2 | 10 | 3 KB |

`decor/textures/`: `barrier.png` / `barrier_emissive.png` (1024×256; u along 4 m, v = height, top row = top), `offroad_ground.png` (512², 14 m), `grip_{ice,blackice,slush}.png` + `_in` / `_out` (256² RGBA; U 12 m, V 10 m), `grip_sheen_256.png`, `kicker_lip.png` (1024×128; U 8 m, V 1 m), `terrace_cliff.png` (512²; U 12 m, V 4 m).

## Palette (sRGB hex)
- Road #132a36 → #22465a, cracks #2a8a9a; edge line #2bb5c9; centre dash #1fa8a0; start line #14203a / #2bb5c9.
- Barrier #17506a → #2a8a9a, cap #3fb8c8, glow #2bd5e0 (wall-hit flash #3af0dc).
- Atlas: rock #1c2c3c, rock dark #0e1824, ice #2fa8b8, ice dark #17607a, accent #5fe3ef, glow #2bd5e0 / #3a8ad8, hazard #2bb5c9 / #14203a.
- Grip: ice #5fe3ef family, black ice **#0e3e54** (glaze #0a2a3c → #12506a), slush #5fa8a0. Terrace cliffs #1c2c3c / #2a3e4e / #17506a / #2a8a9a.

Made by Spike Art. QA in `/workspace/grok-handoff-r4/qa/` (`europa-*.json`, `europa_*.png`); overview `qa/europa-contact.png`.

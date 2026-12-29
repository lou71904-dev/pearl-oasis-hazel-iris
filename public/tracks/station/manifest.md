# Orbital Ring Station (`station`): art pack for Grok (Spike Art, 24 m width spec)

Standalone assets for driving your own spline. Units are metres, +Y is up and glTF 2.0 uses sRGB colour textures. Nothing is white: every PNG, including the shared atlas and the textures embedded in `_full/`, has 0 pixels with min(R,G,B) > 235. The GLBs have no vertex colours.
Everything below is derived from Track Mesh's `track.json` meta (read only): lap **767.717 m**; every position below uses **sM = t × lapM along the 3D curve** (`meta.placementConventions`), with frames from a closed centripetal Catmull-Rom through `points` (three.js `CatmullRomCurve3` default), **24 m** base road, **20.5 m** from 200.5 to 357.0 m (`widthZones` id `chicane+T4`, blend outside over 30 m), **31 m** start zone from −28 to +50 m (blend 30 m), `walls.both = true`, `offroadBandM` 5, no jumps or gaps. Track Mesh's `track.json`, `README.md`, `preview-top.png` and `_w15/` are theirs and are not described here.

## Road and start line (tile across, never stretch)
- **`road.png`** (1024×1024, 922 KB): dark deck plating, 3 m plates (4 × 4 per tile) with bevelled seams, corner fasteners, anti-slip pattern, tyre scuffs and faint teal reflections. **No markings.** **Repeat U every 12 m across and V every 12 m along** (u = lateral offset / 12, v = distance along the lap / 12). Seamless both ways, so 20.5, 24 and 31 m and the blends need no UV fix-up.
- **`road_edge.png`** (256×1024 RGBA, 37 KB): a **2.0 m** ribbon on each edge. **u = 0 at the road edge, u = 1 is 2 m inward** (mirror on the other side); **repeat V every 8 m**. It holds a 0.30 m amber/charcoal hazard band (0.05–0.35 m) and a 0.10 m teal line (0.42–0.52 m), with grime fading out by 2 m. Alpha-blend.
- **`road_centre.png`** (64×1024 RGBA, 52 KB), optional: amber dashed centre line, **0.5 m** strip centred on the centreline, **repeat V every 8 m** (3 m dash, 5 m gap, 0.15 m wide). Alpha-blend.
- **`startline.png`** (1024×256, 174 KB): #26282c charcoal / #d4a23a amber checker, 32 × 8 squares. **Repeat U every 16 m** → **0.5 m squares** (62 across at 31 m). **V spans 4 m** (8 squares), centred on t = 0 (−2 to +2 m), inside the 31 m start zone. Seamless across. Lay 1–2 cm above the road or as a decal.
- QA: 2×2 tile `qa/station_road_2x2.png`; all layers with barrier at 20.5 / 24 / 31 m in `qa/station_road_preview_20.5m_24m_31m.png`; `qa/station_startline_tile2x.png`.

## Other top-level files
- `sky.png` (2048×1024, 200 KB): equirectangular interior of the ring (2:1, row 0 = zenith, horizon at v = 0.5, wraps seamlessly in U). Hull ceiling with ribs every 15°, teal and amber neon rings and a zenith hub; a viewport band from 0° to 22° shows stars, a faint nebula and a teal planet limb near 210° longitude; dark deck below the horizon. Fallback colours: top #14171d, mid #1c2028, horizon #03050a, bottom #0a0c10, fog #0e1218.

## `decor/` layout (keep the folder together)
- Each GLB references the shared atlas by relative URI: `atlas_albedo.png`, `atlas_emissive.png` (sRGB) and `atlas_orm.png` (linear; G = roughness, B = metal), each 1024×1024 lossless, same 4×3 cell layout as the R4 packs. The barrier references `textures/barrier.png` and `textures/barrier_emissive.png`. **Copy or serve `decor/` as a whole.**
- three.js `GLTFLoader` resolves these with no plugins. No Draco, meshopt, KTX2 or WebP. The only extension is `KHR_materials_emissive_strength` (1.3). One material and one primitive per GLB.
- `decor/` is about 2.3 MB without `_full/`. `_full/` holds the same GLBs self-contained with the atlas embedded (about 11 MB).
- Every GLB's origin is at its base centre, y = 0 at ground/road level, and +Z faces the road (exceptions noted: arches and the landmark span the road along X; the barrier runs along Z).

## Walls and décor offsets (both sides, whole lap)
- **Barrier (`barrier_segment_4m.glb`, 1.0 m tall, 0.5 m deep, 4 m along +Z, symmetric):** inner face at **road edge + 5.0 m** (`offroadBandM`) on both sides, end to end; texture repeats every 4 m. Inner face at **±15.25 m** on 20.5 m, **±17.0 m** on 24 m, **±20.5 m** at the 31 m start. Fill the 5 m band with `textures/offroad_ground.png` (1024², seamless, repeat every 14 m).
- **Keep-out for décor = road half-width + 5.0 + 0.5 + 1.0 m** (≥ 1 m behind the barrier): **±16.75 m** (20.5 m), **±18.5 m** (24 m), **±22.0 m** (31 m). Footprints are in each node's `extras.footprint_xzr`; prop centre = keep-out + footprint radius + jitter.
- **`hull_wall_8m.glb`** (8 × 3 × 0.6 m, front +Z): optional interior wall behind the décor line, end to end along X, front face at keep-out + 4–8 m, to close the station interior. Leave gaps for the hangar bays.
- **Off-road band and banks (`placementConventions.offroadBand`):** the 5 m band follows the banked road plane out to the wall line (y = centre y + x·sin(bank), x positive to the right in the driving direction; `bankSign` + raises the right edge). Beyond the wall/keep-out line the ground is flat at the wall-line height. Seat all décor on that flat, never on the banked band.

## Airlock arches (`decorHints.arches`, décor only, no collision)
- **`airlock_arch.glb`** (43.4 × 10.4 × 2.5 m) for all 8 arches (20.5–24 m road): X spans the road, leg inner faces **±18.9 m**, leg centres ±19.7 m, **flat ceiling 9.0 m** across ±15.5 m, chamfering to 7.4 m at the legs. +Z portal face reads ORBITAL RING STATION, −Z reads DOGELON ROCKET RALLY.
- Place at the road-centre point, X along the road's lateral axis, **yaw only (kept level, not rolled with the bank)**, base y = road centre y. Measured clearance from the banked road surface to the lowest arch geometry over the full road width, sampled at the arch centre and ±1.2 m along:

| sM | t | GLB | road W | bank | keep-out | leg margin | min clear |
|---|---|---|---|---|---|---|---|
| 95.0 | 0.12374 | `airlock_arch` | 24.0 m | -4.98° | ±18.5 | 0.4 m | **7.87 m** |
| 190.1 | 0.24756 | `airlock_arch` | 21.51 m | -0.08° | ±17.25 | 1.65 m | **8.94 m** |
| 290.1 | 0.37785 | `airlock_arch` | 20.5 m | -0.36° | ±16.75 | 2.15 m | **8.85 m** |
| 420.1 | 0.54723 | `airlock_arch` | 24.0 m | 0.0° | ±18.5 | 0.4 m | **9.0 m** |
| 470.1 | 0.61238 | `airlock_arch` | 24.0 m | -7.98° | ±18.5 | 0.4 m | **7.33 m** |
| 560.2 | 0.72964 | `airlock_arch` | 24.0 m | 0.28° | ±18.5 | 0.4 m | **8.94 m** |
| 600.2 | 0.78176 | `airlock_arch` | 24.0 m | 2.2° | ±18.5 | 0.4 m | **8.41 m** |
| 700.2 | 0.91205 | `airlock_arch` | 24.0 m | -7.41° | ±18.5 | 0.4 m | **7.31 m** |

All ≥ 7.31 m (spec ≥ 7 m), with every arch the standard `airlock_arch.glb` (the arch formerly at 60 m is now at 95 m, constant 24 m, so the wide variant was removed). Arches stay level (`placementConventions.arches`). The item row at t 0.07818 (60.0 m) is no longer under an arch; the item row at t 0.91205 (700.2 m) still sits under the 700 m arch, which is fine because arches have no collision.

## Hangar bays (`decorHints.hangarBays`)
- **`hangar_bay.glb`** (16 × 5 × 8 m open alcove, mouth +Z faces the road; inner clear 15.2 × 4.6 m): **mouth (front face) on the keep-out line**, so centre at **road edge + 10.5 m**, centred on the hint's sM, yaw to face the road, **seated on the flat ground beyond the wall** (`placementConventions.offroadBand`): base y = the highest wall-line height along the bay's 16 m span (seat Y below). Leave a ±9 m gap in `hull_wall_8m` and in chevrons around it. Dress the inside with `parked_shuttle`, `cargo_crates`, `fuel_tank`, `console_terminal` (≥ 1 m behind the mouth).
- **`hangar_bay_skirt.glb`** (16 × 1.8 × 8 m plinth, origin at its TOP centre): add it with the bay's exact transform wherever the wall line drops along the bay span (`lip` > 0.05 m), so no gap shows under the floor. It is **required at 460 m** (−5.9° bank, wall line 6.89–8.39 m, lip 1.50 m) and optional at 395 m (0.14 m).

| sM | t | side | road W | bank | road Y | mouth at | centre at | wall-line Y (min–max) | seat Y | lip | skirt |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 30.0 | 0.03909 | left | 31.0 m | 0.0° | 0.0 | ±22.0 | ±26.0 | 0.0–0.0 | **0.0** | 0.0 m | no |
| 395.1 | 0.51466 | left | 24.0 m | 0.0° | 5.97 | ±18.5 | ±22.5 | 5.86–6.01 | **6.01** | 0.14 m | optional |
| 460.1 | 0.59935 | left | 24.0 m | -5.86° | 6.0 | ±18.5 | ±22.5 | 6.89–8.39 | **8.39** | 1.5 m | **yes** |
| 735.2 | 0.95765 | right | 30.31 m | 0.0° | -0.0 | ±21.65 | ±25.65 | -0.01–0.0 | **0.0** | 0.01 m | no |

The bays at 30 m and 735 m sit beside the 31 m start road as intended (`placementConventions.startZoneBays`).

The Coin Hunt clusters (t 0.03909, 0.51466, 0.59935, 0.95765) sit on the road beside these bays.

## Start pieces (built for the 31 m start)
- **`start_landmark.glb`** (49.4 × 9.4 × 2.4 m): lattice-tower gantry across the line at t = 0, X across the road, +Z faces the grid. Leg centres **±23.5 m**; nothing comes inside **±22.3 m** (keep-out ±22.0). Truss and banner underside at **7.0 m**; five amber/teal start-light pods sit on top (no hanging lamps).
- **`start_stand.glb`** (16.4 × 3.6 × 4.1 m, front +Z): 4-tier viewing gallery. **Centre at road edge + 8.55 m** (front face on the keep-out line); put it on the **right**, 5–45 m after the line (the hangar bay at 30 m is on the left).
- **`start_wall.glb`** (12 × 1.84 × 0.64 m, front +Z): banner wall. **Centre at road edge + 6.82 m**, 10–25 m before the line on the **left** (the 735 m bay is on the right).
- If a start piece lands where the road is narrower than 31 m, keep the same offsets from the local road edge.

## Chevrons (outside of corners)
- **`chevron.glb`** (1.9 × 1.9 × 0.5 m, under 2 m): board from 1.0 to 1.9 m so it reads above the 1.0 m barrier, on two short feet. **Centre at road edge + 6.0 m** (just behind the barrier; the décor keep-out doesn't apply to chevrons). Every **9 m** from entry to exit on the **outside** of each corner, yaw to face the road; +Z shows right-pointing arrows, −Z left-pointing, so the arrows point along travel into the bend. Skip chevrons within ±3 m of an arch and ±9 m of a hangar bay.

| Corner | Name | Dir | sM from–to | min R | Outside | Road W | Chevron centre | Count |
|---|---|---|---|---|---|---|---|---|
| T1 | Hangar sweeper | right | 88.0–170.5 | 50.0 m | left | 24.0 m | ±18.00 | ~10 |
| T2 | Chicane right | right | 204.5–238.5 | 24.8 m | left | 20.5 m | ±16.25 | ~4 |
| T3 | Chicane left | left | 242.5–276.5 | 24.8 m | right | 20.5 m | ±16.25 | ~4 |
| T4 | Reactor turn | right | 299.0–353.0 | 29.9 m | left | 20.5 m | ±16.25 | ~7 |
| T5 | Mezzanine sweeper | right | 452.0–526.5 | 44.9 m | left | 24.0 m | ±18.00 | ~9 (skip 451–469, bay at 460) |
| T6 | Airlock kink | left | 572.0–596.5 | 35.3 m | right | 24.0 m | ±18.00 | ~3 |
| T7 | Docking-ring sweeper | right | 621.0–710.0 | 40.1 m | left | 24.0 m | ±18.00 | ~10 (skip 697–703, arch at 700) |

## Other props (spacing per side, outside the keep-out)
- `reactor_core.glb` (4.0 × 4.3 m, glowing teal core): one or two on the **outside of T4 Reactor turn** (left, around sM 310–345), centre ≥ keep-out + 2.1 m.
- `pipe_cluster.glb` (4 × 1.8 × 0.9 m): every ~24 m along straights, against `hull_wall_8m`, +0.6–2 m jitter beyond keep-out.
- `console_terminal.glb` (1.6 × 1.4 × 0.74 m): every ~40 m, or inside the bays.
- `cargo_crates.glb` (2.75 × 2.3 × 1.5 m) and `fuel_tank.glb` (3.6 × 2.1 × 1.8 m): every ~30 m alternating, +1–3 m jitter, plus inside the bays.
- `parked_shuttle.glb` (6.4 × 2.3 × 6.1 m, nose +Z): one per hangar bay, centred 1 m behind the bay centre.
- `sign_station.glb` (6.3 × 2.3 m) and `sign_sector.glb` (3.4 × 1.6 m): low signs, both faces printed. Put sign_station at the start straight and before T1, sign_sector at the checkpoints (t 0.33, 0.64, 0.92), centre ≥ keep-out + 0.5 m.
- No tall lamps or posts anywhere in the pack.

## Décor GLBs (measured)
| File | Bounding box X×Y×Z (m) | Top (m) | Tris | Size |
|---|---|---|---|---|
| `decor/airlock_arch.glb` | 43.4×10.4×2.52 | 10.4 | 392 | 39 KB |
| `decor/start_landmark.glb` | 49.4×9.4×2.4 | 9.4 | 1810 | 172 KB |
| `decor/start_stand.glb` | 16.4×3.6×4.1 | 3.6 | 700 | 67 KB |
| `decor/start_wall.glb` | 12.0×1.84×0.7 | 1.84 | 90 | 10 KB |
| `decor/hull_wall_8m.glb` | 8.0×3.0×0.8 | 3.0 | 180 | 19 KB |
| `decor/hangar_bay.glb` | 16.0×5.0×8.0 | 5.0 | 626 | 60 KB |
| `decor/hangar_bay_skirt.glb` | 16.0×1.8×8.06 | 0.0 | 192 | 20 KB |
| `decor/cargo_crates.glb` | 2.75×2.3×1.47 | 2.3 | 58 | 7 KB |
| `decor/fuel_tank.glb` | 3.6×2.1×1.78 | 2.1 | 204 | 21 KB |
| `decor/parked_shuttle.glb` | 6.4×2.27×6.1 | 2.27 | 398 | 39 KB |
| `decor/reactor_core.glb` | 4.0×4.3×4.0 | 4.3 | 544 | 53 KB |
| `decor/pipe_cluster.glb` | 4.0×1.8×0.9 | 1.8 | 252 | 25 KB |
| `decor/console_terminal.glb` | 1.6×1.4×0.74 | 1.4 | 30 | 5 KB |
| `decor/sign_station.glb` | 6.3×2.3×0.6 | 2.3 | 82 | 9 KB |
| `decor/sign_sector.glb` | 3.4×1.6×0.5 | 1.6 | 68 | 8 KB |
| `decor/chevron.glb` | 1.9×1.9×0.5 | 1.9 | 60 | 7 KB |
| `decor/barrier_segment_4m.glb` | 0.5×1.0×4.0 | 1.0 | 10 | 3 KB |

Other textures in `decor/textures/`: `barrier.png` / `barrier_emissive.png` (1024×256; u along 4 m, v = height fraction, top row = top of barrier) and `offroad_ground.png` (1024², seamless, repeat every 14 m).

## Palette (sRGB hex)
- **Road:** base #1a1d23, light #2a2e36, seams ×0.45, reflection #103038; edge hazard #c8902c / #1c1e24, edge line #22d0c4; centre dash #c8902c.
- **Start line:** #26282c and #d4a23a.
- **Barrier:** body #262a33, cap #3a4250, neon #22d0c4 with amber #f0a030 accents, hazard foot #c8902c / #1c1e24. Suggested wall-hit flash #3af0dc.
- **Décor atlas:** hull #22262e, hull dark #12151a, steel #3a4250, grating #1e2a30, amber paint #c88a2a, teal neon #22d0c4, amber neon #f0a030.

Made by Spike Art. QA lives in `/workspace/grok-handoff-r4/qa/` (`station-*.json`, `station_*.png`) and the overview is `qa/station-contact.png`.

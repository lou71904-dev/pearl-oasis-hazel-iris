# Vesta Corkscrew Tube (`vesta`): art pack for Grok (Spike Art)

Metres, +Y up, glTF 2.0, no white anywhere. Palette: dark basalt road and rock, **cyan** edge/tube light (glowA), **amber** centre line + light strips (glowB), violet accents.

Lap **877.6 m** on the plain (GREEN) path; **t authoritative**, `sM = t × 877.6`. Band to edge + 5 on the banked plane, barrier inner face edge + 5.0, keep-out edge + 6.5 (as the other packs).

## Road, lines, sky
- **`road.png`** (1024², basalt with fine grit, 12 m repeat), **`road_edge.png`** (cyan line), **`road_centre.png`** (amber dash), **`startline.png`** (charcoal/amber checker), **`sky.png`** (2048×1024 equirect: asteroid-belt sky, violet/teal haze, dark horizon).
- `decor/textures/`: `offroad_ground.png`, `barrier.png` + `_emissive`, `road_512.png` (the loop ribbon / catch pad use it so `decor/` resolves without `../`), **`tube_wall.png` + `_emissive`** (512², translucent dark panel alpha 0.28–0.9, cyan seam glow).

## Tube shells (EXTENSION_SPEC §2, §7)
- **`tube_corkscrew_world.glb`** (675 KB, 7160 tris): ve-t1 corkscrew, sM 55.0–215.0, 81 tubeFrames, 21 ribs. Add at identity.
- **`tube_t3_world.glb`** (489 KB, 5180 tris): ve-t3 tube, sM 576.59–696.6, 61 tubeFrames, 16 ribs. Add at identity.
- Construction: every 4 m from tubeFrames: right = fwd × up; point(a, r) = p + 13·up − r(cos a·up + sin a·right) (EXTENSION_SPEC §2); the wall covers |a| from 12/13 rad (edge of the 24 m painted strip) to 12/13 + (π − 12/13)·tubeBlend, so it curls up over the entry blend.
- Primitive 0: ribs every 8 m (r 13.05–13.5, cyan inner face, violet sides) + amber light strips at a = ±100°, 180° (atlas, opaque). Primitive 1: TEXTURED PIPE WALL at r = 13.0 beyond the 24 m strip: tube_wall.png (+ emissive seam), u = arc metres / 8, v = s / 8, BLEND alpha 0.28–0.9, double-sided.
- **Wall texture (Track Mesh decision):** your lathe has no texture, so **primitive 1 is the visible, textured pipe surface** beyond the 24 m strip: `tube_wall.png` + `_emissive`, u = arc metres / 8, v = s / 8, translucent dark panels with a cyan seam. The strip itself keeps the normal road, edge and centre textures. Keep the lathe as the untextured collider.
- **`tube_rib.glb`** (256 tris): full ring; instance one per 8 m with the tubeFrames basis (right = fwd × up) — +1 draw call (EXTENSION_SPEC §7 glow rings). Origin at the road surface (pipe bottom), axis at +13 m.

## Mode rules (RED vs GREEN / vesta-lite)
| asset | RED mode | GREEN / vesta-lite |
|---|---|---|
| `loop_ribbon_world.glb` | shown | not loaded |
| GREEN road where the RED ribbon coincides with it (ve-t2 entry and exit, where the RED path still runs on the GREEN road) | **hidden**; the RED ribbon is drawn there | shown |
| `catch_pad_red_only.glb` | shown (and its collider) | **never shown** |
| `halfpipe_lite_world.glb` | not loaded | shown |
| barrier mesh sM 55–215, both sides | shown | **hidden** (the half-pipe lips replace it; keep the collider at edge + 5) |
| tube shells, `tube_rib` | shown | not loaded (lite uses twist banks, no tubes) |

## Loop ribbon (ve-t2, RED only)
- **`loop_ribbon_world.glb`** (148 KB, 1552 tris, 98 frames): 24 m ribbon 0.35 m thick, 0.8 m rails with a cyan top strip, road texture on top. It follows tubeFrames ve-t2 exactly (p = surface at lat 0, right = fwd × up). In RED mode it replaces the GREEN road where the two coincide (see the table).

## Catch pad (RED only, separate GLB)
- **`catch_pad_red_only.glb`** (35 KB, 338 tris): a flat plate at y -2.175 (0.4 m below the lowest loop-leg surface), built from 655 1 m cells (655 m²) with a 1 m hazard border.
- Clipped to the **loop footprint**: cells ≤ 15 m horizontally from the inverted part of the loop (up·Y < 0.5; 12 m half-width + 3 m). Removed: every cell touching the GREEN road + 5 m band + 0.5 m barrier, and the RED ribbon where it runs near the ground (+ 0.8 m rails). Minimum gap to the GREEN band/barrier line is 0.5 m, so it **overlaps no road strip or band**. A ship that unsticks outside the pad lands on a road.

## GREEN lite half-pipe
- **`halfpipe_lite_world.glb`** (362 KB, 3840 tris): GREEN vesta-lite only. Frame: GREEN path with meta.liteFallback.banks (±32° twist) — sM 55 → 215 (ve-t1 span). quarter-pipe lip R 4 m on both sides, starting at the barrier line (edge + 5.0 m on the banked band plane) and curling up to vertical; 0.25 m shell; hazard foot, cyan top strip.
- **vesta-lite: hide the barrier mesh from sM 55 to 215 on both sides** (the lips stand in its place). Keep the barrier collider at edge + 5. The GLB extras carry `hideBarrierMeshSM: [55, 215]`.

## Props
- `basalt_spire` (4.5 m), `ring_beacon` (5.25 m pylon with a cyan ring), `sign_vesta`, `chevron`, start set (`start_landmark`, `start_stand`, `start_wall`), `barrier_segment_4m`. Placed **85** (basalt_spire 32, ring_beacon 31, sign_vesta 16, start_stand 4, start_wall 2) + 55 chevrons; min edge clearance 6.54 m. Props are kept off the tube shells, the loop ribbon and the catch pad (OBB/SAT + vertex distance). Placement in `qa/vesta-placement.json`.

## decor/ files
| file | size | bbox (m) | tris |
|---|---|---|---|
| barrier_segment_4m.glb | 2 KB | 0.5 × 0.9 × 4.0 | 10 |
| basalt_spire.glb | 7 KB | 3.47 × 4.78 × 2.66 | 52 |
| catch_pad_red_only.glb | 35 KB | 38.72 × 0.0 × 42.83 | 338 |
| chevron.glb | 7 KB | 1.9 × 1.85 × 0.5 | 60 |
| halfpipe_lite_world.glb | 362 KB | 160.18 × 24.92 × 48.59 | 3840 |
| loop_ribbon_world.glb | 148 KB | 117.45 × 32.37 × 70.76 | 1552 |
| ring_beacon.glb | 19 KB | 2.14 × 5.25 × 1.4 | 180 |
| sign_vesta.glb | 9 KB | 6.3 × 2.3 × 0.6 | 82 |
| start_landmark.glb | 172 KB | 49.4 × 9.4 × 2.4 | 1810 |
| start_stand.glb | 67 KB | 16.4 × 3.6 × 4.1 | 700 |
| start_wall.glb | 10 KB | 12.0 × 1.84 × 0.7 | 90 |
| tube_corkscrew_world.glb | 675 KB | 152.17 × 29.23 × 27.0 | 7160 |
| tube_rib.glb | 26 KB | 27.0 × 27.0 × 0.5 | 256 |
| tube_t3_world.glb | 489 KB | 99.83 × 27.76 × 59.93 | 5180 |

`decor/` excluding `_full/`: **3.31 MB**.

## QA
- Khronos glTF-Validator **28 files, 0 errors, 0 warnings**; three.js GLTFLoader 14/14; winding OK; no-white 0 px (max min-channel 176); seams OK; oxipng; only `KHR_materials_emissive_strength`. Contact sheet `qa/vesta-contact.png`, plan `qa/vesta_plan.png`.

## Track Mesh decisions applied (Oct 28)
- The catch pad is RED-only, a separate GLB, and clipped so it overlaps no road or band. The tube wall is textured by this pack. In RED mode the ribbon replaces the GREEN road where they coincide. vesta-lite hides the barrier mesh from sM 55 to 215. Props sit at band-edge height (`qa/elevated-props.json`); the −3…3 m rises have no bridges, so none was dropped.

# Starbridge Ribbon (`starbridge`): art pack for Grok (Spike Art, 24 m width spec)

Standalone assets for driving your own spline. Units are metres, +Y is up, glTF 2.0, sRGB colour textures. Nothing is white: every PNG (atlas, shoulders, gap art and the textures embedded in `_full/`) has 0 pixels with min(R,G,B) > 235. No vertex colours. Palette: aurora violet, teal and amber over deep space.
From Track Mesh's `track.json` meta (read only): lap **880.208 m** (3D; `sM = t × lapM` below), **24 m** base road, **20.5 m** gate S 578–655.5 m (`widthZones` `gate-S`, blend outside 30 m), **31 m** start zone −28…+50 m, 24 m held 424.5–507 m for the gap, `offroadBandM` 5 on walled stretches, 12 `noWall[]` entries in 2 stretches, one R4 gap jump `sb-j1`. Track Mesh's `track.json`, `README.md`, `EXTENSION_SPEC.md` and `preview-top.png` are theirs and not described here.

## Road and start line (tile across, never stretch)
- **`road.png`** (1024², 1062 KB): aurora glass deck: deep violet ↔ teal drift with flow streaks along the lap, faint amber glints, 1.5 m panel seams, **no markings**. **Repeat every 12 m across and along.**
- **`road_edge.png`** (256×1024 RGBA, 45 KB): 2.0 m ribbon per edge, u = 0 at the edge → 1 at 2 m inward, **repeat V every 8 m**; 0.2 m amber line at 0.3–0.5 m. Use it on walled and no-wall edges alike (the shoulder starts outside the edge).
- **`road_centre.png`** (64×1024 RGBA, 52 KB), optional: teal dash, 0.5 m strip, V every 8 m (3 m dash / 5 m gap).
- **`startline.png`** (1024×256, 177 KB): deep violet #1e1438 / amber #d4a23a checker, 32 × 8 squares, **U every 16 m** (0.5 m squares), **V = 4 m** centred on t = 0.
- QA: `qa/starbridge_road_2x2.png`, `qa/starbridge_road_preview.png` (20.5 / 24 / 31 m walled, 24 m no-wall with 2.5 m shoulder), `qa/starbridge_startline_tile2x.png`, `qa/starbridge_plan_shoulders_gap.png`.

## Other top-level files
- `sky.png` (2048×1024, 626 KB): full-sphere deep space (no ground: the void is visible below the ribbon too). Violet/teal nebula, tilted galaxy band, two sinuous aurora ribbons (teal core, violet top, amber fringe) above and below the horizon. Row 0 = zenith, wraps in U. Fallback: top #04030c, mid #1a1238, bottom #04030c, fog #120c26.

## `decor/` layout
- Props reference the shared atlas (`atlas_albedo/emissive/orm.png`, 1024², R4 4×3 layout). Barrier, shoulders, fascia and gap pieces reference `textures/…`. **Copy or serve `decor/` as a whole.** No Draco, meshopt, KTX2 or WebP; only `KHR_materials_emissive_strength`.
- `_full/` = the same GLBs self-contained. Props: origin at base centre, y = 0 ground, +Z faces the road (exceptions noted). **World-space pieces** (`shoulders_*_world.glb`, `gap_void_world.glb`) are in track.json coordinates; add them at identity. They are built on a closed centripetal Catmull-Rom through `points` (three.js `CatmullRomCurve3` default), arc-length t, `sM = t × lapM`, widths/banks interpolated on `meta.pointT`, `right = normalize(tangent × up)` rolled by `banks` (+ raises the right edge).

## No-wall stretches (`noWall[]`): rumble shoulders, no barrier
- **No barrier, no off-road band, no ground fill and no décor** on a no-wall side. Instead a drivable amber rumble shoulder sits flush outside the road edge: **2.5 m on the outside of corners, 1.5 m elsewhere**, per entry below, with a **10 m linear taper centred on every 2.5 ↔ 1.5 boundary** (`placementConventions.shoulderTaper`; table below). Past the shoulder is open void.
- **Drop-in:** `shoulders_east_world.glb` (nw-east, 6 entries) and `shoulders_west_world.glb` (nw-west, 6 entries): top strip 1 cm above the banked road plane + a 0.6 m **fascia** hanging from the outer edge (`textures/ribbon_fascia.png` + emissive teal lip line), so the ribbon edge reads as a thin slab over the void, plus a **dark underside** (`textures/ribbon_underside.png`, near-black violet #0e0a1c with faint #1c1438 panel seams, 256², 4 m repeat) running from the fascia foot back under the shoulder to 1 m inside the road edge, 0.6 m below the road plane and facing down, so from the void the edge reads as a solid dark slab, never a bright paper edge. The fascia itself now darkens to #0c0818 over its lower 40 % into that underside. Widths follow the tapers below, so the fascia and underside taper too.
- **Build your own:** `shoulder_rumble_2.5m_4m.glb` / `shoulder_rumble_1.5m_4m.glb` are 4 m instancing pieces (origin on the road edge, +X outward, along Z, fascia + dark underside included); `shoulder_taper_2.5to1.5_10m.glb` is the 10 m taper (2.5 m at z −5 → 1.5 m at z +5; turn it 180° about Y and mirror X for 1.5 → 2.5). Textures `textures/shoulder_rumble_2.5m.png` / `_1.5m.png` (256×512): **U 0 = road edge → 1 = shoulder outer edge**, **V repeats every 4 m** (1 m amber / 1 m violet blocks, ribs every 0.25 m, teal 0.12 m warning line on the outer edge).
- Fall line (Track Mesh's rule, for reference): |lat| > hw + shoulderM + 0.6 m. Use the same tapered shoulderM in the fall rule so art and physics agree.

| side | boundary | at sM (t) | taper sM | width |
|---|---|---|---|---|
| left | sb-nw1→sb-nw2 | 228.75 (0.25988) | 223.75–233.75 | 2.5 → 1.5 m |
| left | sb-nw2→sb-nw3 | 293.82 (0.33381) | 288.82–298.82 | 1.5 → 2.5 m |
| left | sb-nw7→sb-nw8 | 734.09 (0.83400) | 729.09–739.09 | 2.5 → 1.5 m |
| left | sb-nw8→sb-nw9 | 762.1 (0.86582) | 757.1–767.1 | 1.5 → 2.5 m |
| right | sb-nw4→sb-nw5 | 221.25 (0.25136) | 216.25–226.25 | 1.5 → 2.5 m |
| right | sb-nw5→sb-nw6 | 280.8 (0.31902) | 275.8–285.8 | 2.5 → 1.5 m |
| right | sb-nw10→sb-nw11 | 724.08 (0.82262) | 719.08–729.08 | 1.5 → 2.5 m |
| right | sb-nw11→sb-nw12 | 773.6 (0.87888) | 768.6–778.6 | 2.5 → 1.5 m |

| id | stretch | side | shoulder | t0–t1 | sM (t × lapM) | road W |
|---|---|---|---|---|---|---|
| sb-nw1 | nw-east | left | **2.5 m** | 0.09546–0.25988 | 84.0–228.7 | 24.0 m |
| sb-nw2 | nw-east | left | **1.5 m** | 0.25988–0.33381 | 228.7–293.8 | 24.0 m |
| sb-nw3 | nw-east | left | **2.5 m** | 0.33381–0.43210 | 293.8–380.3 | 24.0 m |
| sb-nw4 | nw-east | right | **1.5 m** | 0.09546–0.25136 | 84.0–221.2 | 24.0 m |
| sb-nw5 | nw-east | right | **2.5 m** | 0.25136–0.31902 | 221.2–280.8 | 24.0 m |
| sb-nw6 | nw-east | right | **1.5 m** | 0.31902–0.43210 | 280.8–380.3 | 24.0 m |
| sb-nw7 | nw-west | left | **2.5 m** | 0.78227–0.83400 | 688.6–734.1 | 23.9 m |
| sb-nw8 | nw-west | left | **1.5 m** | 0.83400–0.86582 | 734.1–762.1 | 24.0 m |
| sb-nw9 | nw-west | left | **2.5 m** | 0.86582–0.93916 | 762.1–826.7 | 24.0 m |
| sb-nw10 | nw-west | right | **1.5 m** | 0.78227–0.82262 | 688.6–724.1 | 23.9 m |
| sb-nw11 | nw-west | right | **2.5 m** | 0.82262–0.87888 | 724.1–773.6 | 24.0 m |
| sb-nw12 | nw-west | right | **1.5 m** | 0.87888–0.93916 | 773.6–826.7 | 24.0 m |

### Barrier ends (walled ↔ no-wall)
Close each barrier run with `barrier_end_cap.glb` (0.5 × 1.06 × 0.4 m, amber hazard face): origin at the run end on the barrier line (inner face at road edge + 5 m), +Z pointing along the lap **away** from the barrier run it closes.

| side | barrier stops (enter no-wall) at sM | barrier resumes at sM |
|---|---|---|
| left (nw-east) | 84.0 (t 0.09546) | 380.3 (t 0.43210) |
| left (nw-west) | 688.6 (t 0.78227) | 826.7 (t 0.93916) |
| right (nw-east) | 84.0 (t 0.09546) | 380.3 (t 0.43210) |
| right (nw-west) | 688.6 (t 0.78227) | 826.7 (t 0.93916) |

## Gap jump `sb-j1` (R4 std, wall to wall)
- Ramp start 424.8, lip 432.9, hole to 441.7 (gap 8.5 m), landing 453.5, land end 478.7, respawnT 0.43721085 (384.8). lipY 9.4912, landY 7.6. (Track Mesh's horizontal sRamp0M / sLipM: 424.5 / 432.5.)
- **Open void, no floor.** The 3.5 m void floor is gone: respawn fires 4 m below the lip, so the hole shows open space straight down. `gap_void_world.glb` (identity) now holds only (1) two fog curtains 35.2 × 4 m (`textures/gap_fog_alpha.png`, BLEND, double-sided, non-collidable; `gap_fog_additive.png` is the additive alternative), one hanging under the lip facing into the hole and one under the landing edge, U spanning 35.2 m once, bright row at the bottom; (2) the lip hazard strip; (3) **deep-space décor**: 6 floating asteroids (shared atlas) from 21.76 m to 42.0 m below the lip.
- **20 m rule check:** nothing collidable or floor-like sits within 20 m below the lip. The curtains are vertical fog sheets (lip −0.1 → −4.1 m and landing edge −2 → −6 m), and the nearest asteroid top is 21.76 m below the lip, so the curtains and lip strip stay. Keep any other deep décor ≥ 20 m below the lip and give it no collider.
- **Lip hazard:** `gap_lip_24m.glb` (24 × 1 m strip, 2 cm up, origin at the lip centre, z −1 → 0 on the ramp face) or the strip inside `gap_void_world.glb`. `textures/gap_lip.png` (1024×128): amber/violet diagonal, U every 8 m, teal lip line at v = 0.
- **Décor/pickup keep-out:** 404.8 – 482.7 m (20 m before the ramp to 4 m past the landing end); `coinHunt.keepOut` covers t 0.45992–0.54383.

## Walled stretches: barrier, keep-out, décor
- **Barrier (`barrier_segment_4m.glb`, 1.0 m tall, 0.5 m deep, 4 m along +Z, symmetric):** inner face at **road edge + 5.0 m** wherever a side is walled (start straight, gap straight, pylon turn, gate S, and the first ~15 m of T8). The barrier runs wall to wall past the gap (corridor ±17.6 m). Off-road band: `textures/offroad_ground.png` (512², repeat every 14 m).
- **Décor keep-out = half-width + 6.5 m:** ±16.75 (20.5 m), ±18.5 (24 m), ±22.0 (31 m). There is no ground beyond the barrier: stand props on **`deck_platform_16x8.glb`** (16 × 8 m floating deck, origin at its top centre, slab hangs 0.6 m) placed beyond the keep-out at band height, or use the floating props.
- **Floating décor is OK beyond the barrier** (Track Mesh): nothing on or over the road, and no tall posts or pylons holding things up. On no-wall sides keep **30 m laterally clear of the shoulder edge and nothing below road level** there, so the void stays visible. In the gap keep-out span, only the gap pieces above.

## Start pieces (31 m start, walled)
- **No start gantry** (Track Mesh: no road span, no tall posts). The old `start_landmark.glb` is parked self-contained in `decor/_full/old/` for reference only; don't ship it. Instead, **two `sign_starbridge.glb` on start decks**, one each side at t = 0 (sM 0): a `deck_platform_16x8.glb` with its 16 m side across the road, inner edge on the keep-out line (deck centre road edge + 14.5 m = ±30.0 m from the centreline on the 31 m start; yaw 90°), and the sign standing on it with its centre at road edge + 10.0 m (±25.5 m), board across the road and printed on both faces, +Z facing the oncoming grid (yaw −90°), so its inner end stays 0.35 m beyond the keep-out. Board height 0.5–2.2 m, so no tall posts and nothing over the road. World xyz: left sign (0.01, 13.5, −25.5) on deck (0.01, 13.5, −30.0); right sign (−0.01, 13.5, 25.5) on deck (−0.01, 13.5, 30.0) (`qa/starbridge-start-signs.json`; y = band height).
- **`start_stand.glb`** (16.4 × 3.6 × 4.1 m) on a deck platform, front face on the keep-out line (centre road edge + 8.55 m), 5–45 m after the line. **`start_wall.glb`** (12 × 1.84 m): centre road edge + 6.82 m, 10–25 m before the line. The start straight is walled from −56 m to 84 m on both sides.
- **`sign_starbridge.glb`** (6.3 × 2.3 m): the two start-line signs above, plus optional extras on decks along the gap straight (outside the gap keep-out).

## Chevrons (walled corners only)
- **`chevron.glb`** (1.9 × 1.9 × 0.5 m, board 1.0–1.9 m above the 1.0 m barrier): centre at **road edge + 6.0 m** on the outside, every 9 m, +Z right / −Z left arrows. On no-wall corners the 2.5 m rumble shoulder is the marking: **no chevrons there**.

| Corner | Name | Dir | sM from–to | min R | walls | outside | chevrons |
|---|---|---|---|---|---|---|---|
| T1 | Aurora sweeper | right | 88.0–165.5 | 46.8 m | no walls | left | none (2.5 m shoulder) |
| T2 | Ribbon flick right | right | 179.0–218.0 | 43.3 m | no walls | left | none (2.5 m shoulder) |
| T3 | Ribbon flick left | left | 231.0–270.0 | 43.3 m | no walls | right | none (2.5 m shoulder) |
| T4 | Nebula sweeper | right | 303.5–372.0 | 40.4 m | no walls | left | none (2.5 m shoulder) |
| T5 | Pylon turn | right | 521.5–575.5 | 29.9 m | walled | left | ~7 at ±16.45 |
| T6 | Gate S left | left | 582.0–611.0 | 28.0 m | walled | right | ~4 at ±16.25 |
| T7 | Gate S right | right | 622.5–651.5 | 28.0 m | walled | left | ~4 at ±16.25 |
| T8 | Starfall sweeper | right | 671.0–721.5 | 43.4 m | walled 671–686, then no walls | left | ~2 on the walled entry only |
| T9 | Comet kink | left | 732.0–761.0 | 47.7 m | no walls | right | none (2.5 m shoulder) |
| T10 | Homeward sweeper | right | 770.0–820.5 | 43.4 m | no walls | left | none (2.5 m shoulder) |

## Other props (walled stretches, beyond the keep-out)
- `aurora_crystal_cluster.glb` (2.8 m): every ~25 m on deck platforms or floating 0–2 m below band height.
- `floating_asteroid.glb` (origin at its bottom, hovers): every ~40 m, 2–6 m above road level, ≥ 2 m beyond the keep-out.
- `star_buoy.glb` (1.3 m glowing marker, hovers): every ~30 m along the gap straight and the pylon turn.
- No tall lamps or posts; nothing hovers over the road.

## Décor GLBs (measured)
| File | Bounding box X×Y×Z (m) | Top (m) | Tris | Size |
|---|---|---|---|---|
| `decor/start_stand.glb` | 16.4×3.6×4.1 | 3.6 | 700 | 67 KB |
| `decor/start_wall.glb` | 12.0×1.84×0.7 | 1.84 | 90 | 10 KB |
| `decor/sign_starbridge.glb` | 6.3×2.3×0.6 | 2.3 | 82 | 9 KB |
| `decor/chevron.glb` | 1.9×1.9×0.5 | 1.9 | 60 | 7 KB |
| `decor/barrier_end_cap.glb` | 0.56×1.06×0.46 | 1.06 | 20 | 4 KB |
| `decor/deck_platform_16x8.glb` | 16.0×0.64×8.08 | 0.0 | 82 | 10 KB |
| `decor/aurora_crystal_cluster.glb` | 2.7×3.2×2.47 | 2.8 | 108 | 12 KB |
| `decor/floating_asteroid.glb` | 2.68×3.18×2.59 | 1.91 | 90 | 10 KB |
| `decor/star_buoy.glb` | 1.99×1.3×1.99 | 1.3 | 144 | 15 KB |
| `decor/barrier_segment_4m.glb` | 0.5×1.0×4.0 | 1.0 | 10 | 3 KB |
| `decor/shoulder_rumble_2.5m_4m.glb` | 3.5×0.61×4.0 | 0.01 | 6 | 4 KB |
| `decor/shoulder_rumble_1.5m_4m.glb` | 2.5×0.61×4.0 | 0.01 | 6 | 4 KB |
| `decor/shoulder_taper_2.5to1.5_10m.glb` | 3.5×0.61×10.0 | 0.01 | 6 | 4 KB |
| `decor/shoulders_east_world.glb` | 103.49×10.26×247.3 | world | 7140 | 682 KB |
| `decor/shoulders_west_world.glb` | 115.08×6.49×102.36 | world | 3348 | 326 KB |
| `decor/gap_void_world.glb` | 41.97×47.09×65.46 | world | 552 | 56 KB |
| `decor/gap_lip_24m.glb` | 24.0×0.0×1.0 | 0.02 | 2 | 1 KB |

`decor/textures/`: `barrier.png` / `barrier_emissive.png` (1024×256; u along 4 m, v height), `offroad_ground.png` (512², 14 m), `shoulder_rumble_{2.5m,1.5m}.png` (256×512; U across the shoulder, V 4 m), `ribbon_fascia.png` / `_emissive.png` (512×128; U 4 m, V 0.6 m), `ribbon_underside.png` (256², 4 m), `gap_fog_additive.png` / `gap_fog_alpha.png` (256²), `gap_lip.png` (1024×128; U 8 m, V 1 m).

## Palette (sRGB hex)
- Road #1c1438 ↔ #0f2e3a, flow #5a3aa8 / #1a8a90, glints #a0702a; edge line #d4962e; centre dash #22d0c4; start line #1e1438 / #d4a23a.
- Shoulder #d4962e / #2a1e4a, warning line #22d0c4; fascia #241c40 with #22d0c4 lip and #8a5ae0 band.
- Barrier #241c40 → #3a2a6a, glow #22d0c4, hazard foot #d4962e / #1a1228 (wall-hit flash #3af0dc). Gap fog #9a6af0 / #1a0e3a. Underside #0e0a1c / #1c1438, fascia foot #0c0818.
- Atlas: rock #2a2244, rock dark #140f26, crystal #2a8a9a, violet #3a2a6a, amber #d4962e, glow #22d0c4 / #a868f0.

Made by Spike Art. QA in `/workspace/grok-handoff-r4/qa/` (`starbridge-*.json`, `starbridge_*.png`); overview `qa/starbridge-contact.png`.

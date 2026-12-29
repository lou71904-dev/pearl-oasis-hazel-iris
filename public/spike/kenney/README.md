# Kenney Racing Kit (road tiles only)

**Source:** [Kenney Racing Kit](https://kenney.nl/assets/racing-kit)  
**License:** [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) — free for any use. Optional credit: Kenney.nl  
**Vendored from:** `Models/GLTF format/*.glb` (glTF 2.0 binary, textures embedded)

## Kept (closed-loop useful)

| File | Role | Approx. AABB (Kenney units) |
|------|------|-----------------------------|
| `roadStraight.glb` | Primary segment along curve | 1 × 0.02 × 1 |
| `roadStraightLong.glb` | Longer straights / fewer instances | 1 × 0.02 × 2 |
| `roadStraightArrow.glb` | Optional direction cue | 1 × 0.02 × 1 |
| `roadCurved.glb` | Soft bend tile (discrete layouts) | ~1.5 × 0.02 × 2 |
| `roadCornerSmall.glb` | 90° corner (1×1) | 1 × 0.02 × 1 |
| `roadCornerLarge.glb` | 90° corner (2×2) | 2 × 0.02 × 2 |
| `roadStart.glb` | Start / finish marker | ~1.3 × 0.67 × 2 |
| `roadCrossing.glb` | Cross / junction accent | 2 × 0.02 × 2 |
| `roadEnd.glb` | Dead-end / stub (optional) | 1 × 0.02 × 1.5 |
| `LICENSE.txt` | Upstream Kenney license text | — |

## Skipped

Cars, barriers, fences, grandstands, pits/garages, ramps, bridges, splits, billboards, isometric/side PNGs, DAE/FBX/OBJ/STL duplicates.

## Spike note

Preview path serves these from `/spike/kenney/<file>.glb`. Theme asphalt still comes from `/spike/04_road_*.png` … `06_road_*.png` via material `.map` (see `artifacts/track-mesh/`).

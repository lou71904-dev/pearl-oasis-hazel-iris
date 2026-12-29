# Ceres Meteor Field, lite (`ceres-lite`): Grok track pack (AMBER: static `craters[]`)

This is the lite fallback of the Ceres Meteor Shower type. The course is a cratered dwarf-planet plain where **10 pre-placed impact craters** reshape the racing line. There is no live meteor spawner; full `ceres` adds that next, on top of these same craters.

**Craters:**
- **Floor:** caps speed at 0.85×.
- **Rim:** gives a small bump (×0.97).
- **Placement:** every crater leaves a free lane of at least 7 m.
- **Meteor gold:** 3 coins sit on the open-lane rim of each crater, as a risk/reward pull off the line.

This is a new layout for Grok and is not in rally-r3. It follows the sketch: a long gentle opening sweep, then T1, a big right hairpin, around 300 m in, and five corners in total. It is an arc-and-straight design closed by bounded least squares, with curvature smoothed over 12 m.

## Placement conventions (`meta.placementConventions`)
- **t:** authoritative: fraction of the 3D arc length from the start line (same parameterisation as meta.pointT).
- **sM:** = t × meta.lapM (3D arc metres from the start line); derived, for humans and debugging.
- **lat:** metres from the centreline, + = right of the driving direction, measured in the local road plane.
- **Horizontal metres:** meta.lapHorizontalM is the XZ length; no other field uses horizontal metres. Corner `sM`/`fromM`/`toM`, width-zone `fromM`/`toM` and crater `sM` in this pack all follow `sM = t × lapM`.

## Course
- **Lap:** 835.5 m (3D). Horizontal length is 835.0 m. The sketch was 821 m.
- **Corners:** 5. Min radius is **30.3 m** (T3).
- **Height:** 0.0 to 4.4 m, rolling: a crest after the start, a dip, the T1 crest, a dip at T2/T3, the T4 crest and a dip at T5. Max grade is 5.49% (limit 9%).
- **Start/finish:** point 0. It sits 40 m into the homeward sweep, so about 300 m of gentle road leads to T1, as in the sketch. Clockwise in the top view.
- **Checkpoints:** t = 0.2994, 0.6000, 0.9593. Each is at least 20 m plus the crater radius from every crater.
- **Points:** 88 at ≈10 m spacing (3.321–12.369 m; the short ones are exact crater points). Max heading step is 18.79°.

| Corner | Name | Dir | Turn | Min R | From–to (sM) | t |
|---|---|---|---|---|---|---|
| T1 | Occator hairpin | right | 159° | 38.0 m | 295–406 m | 0.419 |
| T2 | Kerwan kink | right | 31° | 35.8 m | 451–477 m | 0.556 |
| T3 | Dantu left | left | 85° | 30.3 m | 483–536 m | 0.610 |
| T4 | Dantu right | right | 51° | 35.8 m | 577–616 m | 0.714 |
| T5 | Ahuna sweeper | right | 119° | 40.1 m | 693–782 m | 0.883 |

## Road width (Grok 24 m spec)
- **Base:** 24 m.
- **20.5 m zones:** the T1 hairpin (159°) and the tight T3 (R 30), each from 4 m before to 4 m after the corner, with 30 m smoothstep blends outside.
- **Start zone:** 31 m from 28 m before to 50 m after the line.
- **Measured:** straights [24.0, 24.0], corners [24.0, 24.0], 20.5 zones [20.5, 20.5], blends [20.5, 24.0], start core [31.0, 31.0], start blend [24.0, 30.99].
- **Overall range:** 20.5–31.0 m.

## Craters (`craters[]`, 10, max 12)

| id | t | sM | lat | radius | floor radius | free lane | past edge | pointIdx |
|---|---|---|---|---|---|---|---|---|
| cl-c1 | 0.11375 | 95.0 | +4.0 m | 8 m | 5.6 m | 8.0 m | 0 m | 10 |
| cl-c2 | 0.15568 | 130.1 | -4.0 m | 8 m | 5.6 m | 8.0 m | 0 m | 14 |
| cl-c3 | 0.20360 | 170.1 | +5.0 m | 9 m | 6.3 m | 8.0 m | 2.0 m | 18 |
| cl-c4 | 0.24550 | 205.1 | -5.0 m | 9 m | 6.3 m | 8.0 m | 2.0 m | 22 |
| cl-c5 | 0.50905 | 425.3 | -4.0 m | 8 m | 5.6 m | 7.17 m | 0.83 m | 45 |
| cl-c6 | 0.55336 | 462.3 | +4.0 m | 7 m | 4.9 m | 8.3 m | 0 m | 49 |
| cl-c7 | 0.78450 | 655.4 | +4.0 m | 8 m | 5.6 m | 8.0 m | 0 m | 69 |
| cl-c8 | 0.82045 | 685.5 | -4.0 m | 7 m | 4.9 m | 9.0 m | 0 m | 72 |
| cl-c9 | 0.88391 | 738.5 | +3.0 m | 7 m | 4.9 m | 8.0 m | 0 m | 77 |
| cl-c10 | 0.92460 | 772.5 | -4.0 m | 7 m | 4.9 m | 9.0 m | 0 m | 81 |

- **Profile:** the floor is 0.7 × radius. The depth is 0.6 m (cosine dip), with a 0.25 m rim lip 1.2 m wide.
- **Effects:**
  - Floor: speed cap 0.85× (22.1 m/s), using the R3 cap ramp (0.15 s) and drag (40 m/s²). Grip is unchanged.
  - Rim: one bump per crossing (speed ×0.97, +1.5 m/s vertical kick).
- **Cost of a straight-through hit at 26 m/s** (1-D, rally-r3 acceleration): R7 0.136 s, R8 0.145 s, R9 0.154 s. A clean line costs nothing.
- **Layout:**
  - Field 1, 4 craters on the opening sweep: a two-sided slalom, c1–c4.
  - Field 2: c5 on the T1 exit, c6 in the T2 kink.
  - Field 3: c7–c8 slalom, c9 on the T5 apex inside, c10 on the run to the line.
- **Rules (all checked):**
  - Free lane ≥ 7 m at every point; the measured min is 7.14 m at sM 424.81.
  - Rim-to-rim gap along the road ≥ 6 m; the measured min is 15.0 m.
  - No crater pokes more than 3 m past the road edge (R9 craters do by 2 m, into the off-road band).
  - None in the start zone ± radius.
  - None within 20 m + radius of a checkpoint.

## Features
- **Craters:** 10 (R7 ×4, R8 ×4, R9 ×2).
- **Meteor gold:** 30 coins (3 per crater, on the open-lane rim, ≥ 2 m inside the road edge).
- **Item rows:** 3 hints.
- **Walls:** both sides (barrier + 5 m off-road band).
- **Jumps:** none.
- **AI:** craters form a static obstacle list. Rivals offset to the free lane when their line passes within floor radius + 1.5 m (max 6 m offset, never brake). Aggressive rivals may clip rims for gold.

## Clearances (R4 w24 rules)
- **Inner wall:** 15.06 m (R 30.3 m, half-width 10.25 m).
- **Leg to leg:** 17.33 m (T3–T4 S, centres 47.83 m).
- **Over/under:** none.

## Validation
`/workspace/artifacts/track-mesh-r4/grok-packs/ceres-lite-validation.json`: **PASS**.
- **Course:**
  - Schema, finite values, closed loop (closing segment 9.945 m).
  - Length error 0.099%.
  - Curvature continuous, heading step < 25°, grade.
  - Widths, clearances.
- **Craters:**
  - Schema, ≤ 12, lane ≥ 7 m, edge overhang ≤ 3 m, no overlap.
  - Start and checkpoint keep-outs.
  - Exact points; meteor gold on the road.
- **Placement:** every `sM` equals t × lapM.
- **Preview:** 0 near-white pixels.

## Files
- `track.json`: points, widths, banks, jumps (empty), top-level `craters[]`, and meta (mirrored `craters`, `craterRule`, `craterCostS`, `aiRule`, `coinHunt`, `placementConventions`).
- `EXTENSION_SPEC.md`: the `craters[]` runtime spec.
- `preview-top.png`: top view.

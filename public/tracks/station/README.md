# Orbital Ring Station (`station`): Grok track pack (GREEN: works now)

A tight technical circuit through the corridors of a spinning space station. It has a chicane complex, a reactor turn, a mezzanine deck 6 m up and walls on both sides for the whole lap. The skill is chaining drifts through the 20.5 m chicane + T4 section (widthZones id chicane+T4). There are no jumps, holes or extension fields, so it uses only `points`, `widths` and `banks`. `meta.decorHints` is art-only and optional.

This is a new layout for Grok and is not in rally-r3. It is an arc-and-straight design with curvature smoothed over 12 m, so every corner entry and exit is clothoid-like with no kinks. The loop is closed by a Newton solve on two straights.

## Course
- **Lap:** 767.7 m (3D arc). Horizontal length is 767.5 m.
- **Corners:** 7. Min radius is **24.8 m** (the chicane). There is no hairpin.
- **Height range:** 0.0 to 6.0 m. The lower deck holds start/finish, T1 and the chicane; the upper mezzanine deck is the back straight (T4 → T5). Max grade is 5.5% (limit 9%).
- **Start/finish:** point 0 (t = 0), on the 90 m main straight. Driving direction is increasing point index, clockwise in the top view (+Z down the page).
- **Banks:** up to ±12° (T4 R30); the chicane is capped at ±8°. + means the right-hand edge is raised.
- **Checkpoints:** t = 0.33, 0.64, 0.92.

| Corner | Name | Dir | Turn | Min R | From–to (m) | t (apex) |
|---|---|---|---|---|---|---|
| T1 | Hangar sweeper | right | 89° | 50.0 m | 88–170 m | 0.169 |
| T2 | Chicane right | right | 59° | 24.8 m | 204–238 m | 0.289 |
| T3 | Chicane left | left | 59° | 24.8 m | 242–276 m | 0.338 |
| T4 | Reactor turn | right | 89° | 29.9 m | 299–353 m | 0.425 |
| T5 | Mezzanine sweeper | right | 88° | 44.9 m | 452–526 m | 0.638 |
| T6 | Airlock kink | left | 29° | 35.3 m | 572–596 m | 0.762 |
| T7 | Docking-ring sweeper | right | 119° | 40.1 m | 621–710 m | 0.867 |

## Road width (Grok 24 m spec)
- **Straights and sweepers (T1, T5, T6, T7):** 24 m. Measured: straights 24.0–24.0 m, corners 24.0–24.0 m.
- **S-bend zone:** chicane T2–T3 plus T4, 200–357 m, at 20.5 m. Measured: 20.5–20.5 m. The blend sits outside the zone: 20.5–24.0 m over 30 m on each side.
- **Start zone:** 31 m from 28 m before the line to 50 m after it. Measured: 31.0–31.0 m; the blend reads 24.0–30.99 m.
- **Range:** 20.5–31.0 m, never under 18 m. Every change uses a 30 m smoothstep blend.
- **Walls:** a swept barrier strip at road edge + 5 m off-road band, on both sides for the whole lap.

## Clearances (same rules as the R4 w24 export)
- **Inner off-road wall:** R − (hw + 5) ≥ **9.58 m** (R24.8 at 214.5 m, hw 10.25 m). The inner road edge clearance R − hw is 14.58 m. Neither self-overlaps.
- **Leg to leg:** min **17.04 m** between the road plus 5 m off-road bands (300.0 m vs 354.0 m, centre distance 47.54 m). The rule is ≥ 3 m.
- **Over/under:** none on this course.

## Features
- **Airlock arches (8):** décor only. They span the road with no collision and at least 7 m clear height (`meta.decorHints.arches`, at 95, 190, 290, 420, 470, 560, 600, 700 m). There are no posts on the road, and chevrons stay under 2 m.
- **Hangar bays (4):** décor alcoves beyond the off-road wall, each with a Coin Hunt cluster marker on the road beside it (`meta.decorHints.hangarBays`, `meta.coinHunt.clusters`).
- **Item rows (3):** `meta.pickupHints`.
- **Palette:** dark interior hull with teal and amber neon strip lighting. No white.
- **AI:** unchanged. Spline-follow handles it, and 20.5 m S-bends are already within today's spec.

## track.json
- **Schema:** the same as `tracks/comet/track.json`: `{ points: [[x,y,z]], widths: [], banks: [], jumps: [], meta }`, in metres, +Y up. A closed loop; the first point is not repeated.
- **`widths`:** FULL road width (see `meta.widthZones` and `meta.startZone`). **`banks`:** degrees, + = right edge raised. **`jumps`:** empty.
- **Spacing:** 77 points, evenly spaced by 3D arc length at 9.903–9.97 m (no exact features to insert).
- **`meta`:** courseId, lapM, lapHorizontalM, pointT, widthZones, startZone, corners, checkpoints, heightRangeM, maxGradePct, walls, decorHints, pickupHints, coinHunt, and `extensions: {}` (none).

## Validation (all pass)
The full record is at `/workspace/artifacts/track-mesh-r4/grok-packs/station-validation.json`.
- 77 points, all finite, arrays parallel, `pointT` monotonic.
- Closing segment 9.97 m.
- Polyline 766.719 m vs curve 767.717 m (0.13% short).
- Width spec checks: straights = 24, start core = 31, S-bend zone = 20.5, min ≥ 20.5 ≥ 18.
- Clearance OK; max grade 5.45% ≤ 9%.
- Curvature continuous (max Δκ 0.00168 per 0.5 m). Max heading step between points is 22.81° (R25 at 10 m spacing).
- `preview-top.png` has 0 near-white pixels.

`preview-top.png` is a top view drawn from track.json: the ribbon at real width, coloured by height. The orange outline marks the 20.5 m S-bend zone, violet bars the airlock arches, amber dots the hangar-bay clusters, green dashes the checkpoints, the dashed line the +5 m off-road wall, and cyan arrows the driving direction.

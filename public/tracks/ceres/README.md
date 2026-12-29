# Ceres Meteor Shower (`ceres`): Grok track pack (RED: `impactZones[]` asteroid shower + `craters[]`)

Full version of the Ceres type. Same course as the accepted `ceres-lite` (835.5 m, 5 corners, identical points/widths/banks). On top of it:
- **4 static seed craters** (a subset of the ceres-lite set, same `craters[]` contract).
- **3 impact zones** where a seeded meteor shower drops rocks every lap: telegraph (growing shadow + pulsing amber ring) → impact → a fresh crater that stays for about a lap.
- **Direct hit** = item-hit spin-out (speed × 0.45, 1.0 s, no reset). **Crater floor** = 0.85× cap, **rim** = small bump, as ceres-lite.
- **Meteor gold:** 3–5 coins on the rim of every fresh crater.
- Fully deterministic (mulberry32, seed XOR lap): all 8 racers and every client see the same shower.

## Placement conventions (`meta.placementConventions`)
- **t:** authoritative: fraction of the 3D arc length from the start line (same parameterisation as meta.pointT).
- **sM:** = t × meta.lapM (3D arc metres from the start line); derived, for humans and debugging.
- **lat:** metres from the centreline, + = right of the driving direction, measured in the local road plane.
- **Horizontal metres:** meta.lapHorizontalM is the XZ length; no other field uses horizontal metres. Every `sM` in this pack (corners, zones, craters, impact preview) equals t × lapM.

## Course (identical to ceres-lite)
- **Lap:** 835.5 m (3D), horizontal 835.0 m.
- **Corners:** 5, min radius **30.3 m** (T3).
- **Height:** 0.0 to 4.4 m, max grade 5.49%.
- **Start/finish:** point 0, 40 m into the homeward sweep, clockwise.
- **Checkpoints:** t = 0.2994, 0.6000, 0.9593 (same as ceres-lite).
- **Points:** 84 at ≈10 m (7.463–12.369 m; short ones are exact crater points). Max heading step 18.79°.

| Corner | Name | Dir | Turn | Min R | From–to (sM) | t |
|---|---|---|---|---|---|---|
| T1 | Occator hairpin | right | 159° | 38.0 m | 295–406 m | 0.419 |
| T2 | Kerwan kink | right | 31° | 35.8 m | 451–477 m | 0.556 |
| T3 | Dantu left | left | 85° | 30.3 m | 483–536 m | 0.610 |
| T4 | Dantu right | right | 51° | 35.8 m | 577–616 m | 0.714 |
| T5 | Ahuna sweeper | right | 119° | 40.1 m | 693–782 m | 0.883 |

## Road width (Grok 24 m spec)
- 24 m base; 20.5 m at the T1 hairpin and T3 (±4 m, 30 m smoothstep blends outside); 31 m start zone (−28…+50 m).
- **Measured:** straights [24.0, 24.0], corners [24.0, 24.0], 20.5 zones [20.5, 20.5], start core [31.0, 31.0]. Range 20.5–31.0 m.

## Static seed craters (`craters[]`, 4)

| id | t | sM | lat | radius | floor | free lane | past edge | pointIdx |
|---|---|---|---|---|---|---|---|---|
| ce-c1 | 0.15568 | 130.1 | -4.0 m | 8 m | 5.6 m | 8.0 m | 0 m | 13 |
| ce-c2 | 0.50905 | 425.3 | -4.0 m | 8 m | 5.6 m | 7.17 m | 0.83 m | 43 |
| ce-c3 | 0.82045 | 685.5 | -4.0 m | 7 m | 4.9 m | 9.0 m | 0 m | 69 |
| ce-c4 | 0.88391 | 738.5 | +3.0 m | 7 m | 4.9 m | 8.0 m | 0 m | 74 |

c1 sits in IZ1, c2 in IZ2 (T2 kink), c3/c4 in IZ3 (c4 = T5 apex). Each carries 3 meteor-gold coins. Static craters never fade. Spawned craters last about one lap (fade on the leader's re-entry into the zone; the 8-crater oldest-first cap is a backstop only). Warnings are leader-triggered.

## Impact zones (`impactZones[]`, from the sketch)

| id | t | sM | lat band | rate/lap | radius | telegraph | seed |
|---|---|---|---|---|---|---|---|
| ce-iz1 | 0.08–0.26 | 67–217 m | ±10 | 3 | 8 m | 1.8 s | 1101 |
| ce-iz2 | 0.44–0.6 | 368–501 m | ±9 | 2 | 7 m | 1.6 s | 1102 |
| ce-iz3 | 0.78–0.93 | 652–777 m | ±10 | 2 | 8 m | 2.0 s | 1103 |

- **Lap-1 grace:** ce-iz1 has `skipLaps: [1]`, so no rocks fall in the opening field on lap 1; iz2 and iz3 run from lap 1.
- **Keep-outs (`impactKeepOut`):** start zone −28…+50 m (± R), 20 m + R around each checkpoint; no ramps/holes on this course.
- **Limits (`impactLimits`):** ≤ 3 active telegraphs, ≤ 12 craters (4 static + ≤ 8 spawned), pooled, spawned craters fade when the leader re-enters their zone (+ safety FIFO).
- **Placement guards:** free lane ≥ 7 m with every alive + planned crater, rim gap ≥ 6 m, ≤ 3 m past the road edge.
- **Timing:** telegraph starts when the leader is telegraphS × 26 m/s × jitter (0.85–1.15) before the point, so the rock lands within ±0.3 s of a flat-out leader arriving (35.6–56.9 m lead in the preview). The pack behind sees a fresh crater, not a surprise.
- **Hazard costs (1-D rally-r3 model, time lost):** direct hit ≈ 0.41 s; crater floor R7 0.136 s, R8 0.145 s.

### Seeded preview, laps 1–2 (`meta.impactPreview` holds laps 1–6)

| lap | id | t | sM | lat | R | trigger lead | gold |
|---|---|---|---|---|---|---|---|
| 1 | ce-iz2-L1-2 | 0.45086 | 376.7 | +5.53 | 7 | 35.6 m | 4 |
| 1 | ce-iz2-L1-1 | 0.54584 | 456.1 | -3.04 | 7 | 35.7 m | 3 |
| 1 | ce-iz3-L1-1 | 0.79444 | 663.8 | +5.14 | 8 | 51.3 m | 5 |
| 2 | ce-iz1-L2-1 | 0.19907 | 166.3 | -3.59 | 8 | 40.2 m | 3 |
| 2 | ce-iz1-L2-2 | 0.22928 | 191.6 | +4.37 | 8 | 47.9 m | 4 |
| 2 | ce-iz1-L2-3 | 0.25673 | 214.5 | -5.87 | 8 | 47.7 m | 3 |
| 2 | ce-iz2-L2-2 | 0.44677 | 373.3 | +5.97 | 7 | 35.8 m | 5 |
| 2 | ce-iz2-L2-1 | 0.55932 | 467.3 | +5.87 | 7 | 35.8 m | 4 |
| 2 | ce-iz3-L2-1 | 0.85636 | 715.5 | -6.53 | 8 | 50.0 m | 4 |
| 2 | ce-iz3-L2-2 | 0.92564 | 773.4 | -5.57 | 8 | 50.1 m | 3 |

## Features
- **Static craters:** 4 (R8 ×2, R7 ×2), 12 coins.
- **Impact zones:** 3, nominal 7 impacts/lap (3+2+2). Preview: 38 impacts in 6 laps (1 skipped because no valid spot in 8 tries).
- **Meteor gold on spawned craters:** 3–5 each (preview: 151 coins over 6 laps).
- **Item rows:** 3 hints. **Walls:** both sides (barrier + 5 m off-road band). **Jumps:** none.
- **AI:** dodge active telegraphs (R + 2 m, ≤ 6 m offset, never brake); craters join the obstacle list.

## Clearances (R4 w24 rules)
- **Inner wall:** 15.06 m (R 30.3 m, hw 10.25 m).
- **Leg to leg:** 17.33 m (T3–T4 S, centres 47.83 m).
- **Over/under:** none.

## Validation
`/workspace/artifacts/track-mesh-r4/grok-packs/ceres-validation.json`: **PASS**.
- **Course:** schema, closed loop (closing segment 9.945 m), length error 0.104%, curvature, heading step, grade, widths, clearances; identical to ceres-lite.
- **Static craters:** lane ≥ 7 m (min 7.14 m), keep-outs.
- **Shower sim (6 laps, leader at 26 m/s):** 38 impacts; worst free lane 7.13 m (≥ 7); max 11 craters alive (≤ 12); max 3 active telegraphs (≤ 3); every impact outside keep-outs and ≤ 3 m past the edge; no gold inside an active telegraph; every zone gets ≥ 1 impact per lap except iz1 on lap 1 (grace verified: no iz1 impact on lap 1, iz1 active from lap 2).
- **Placement:** every `sM` = t × lapM. **Preview:** 0 near-white pixels.

## Files
- `track.json`: points, widths, banks, jumps (empty), top-level `craters[]`, `impactZones[]`, `impactKeepOut`, `impactLimits`; meta mirrors them plus `impactRule`, `impactPreview`, `hazardCostS`, `craterRule`, `aiRule`, `coinHunt`, `placementConventions`.
- `EXTENSION_SPEC.md`: `impactZones[]` + shower runtime spec (references the `craters[]` contract).
- `preview-top.png`: top view (zones, static craters, lap-1/lap-2 impacts).
- Fallback: `ceres-lite` (AMBER, static craters only).

# Hyperlane Rush (`hyperlane`): Grok track pack (RED: `trafficLanes[]` moving traffic)

A neon space highway at full throttle. Two long multi-lane straights and four big corners, with cargo haulers (12 m/s) and shuttles (15/18 m/s) driving in three fixed lanes in the race direction. You weave through them at 26 m/s; contact is a bump and a slowdown (speed × 0.6), never a crash. Built from the TRACK_TYPES.md entry and `sketches/hyperlane.json`.

## Placement conventions (`meta.placementConventions`)
- **t:** authoritative: fraction of the 3D arc length from the start line (same parameterisation as meta.pointT).
- **sM:** = t × meta.lapM (3D arc metres from the start line); derived, for humans and debugging.
- **lat:** metres from the centreline, + = right of the driving direction, measured in the local road plane.
- **Horizontal metres:** meta.lapHorizontalM is the XZ length; no other field uses horizontal metres. Every `sM` in this pack (corners, width zones, lane `t0M`/`t1M`, sim output) equals t × lapM.

## Course
- **Lap:** 903.1 m (3D), horizontal 903.0 m (sketch 900.1 m).
- **Corners:** 4, min radius **30.7 m** (T4). Corner positions match the sketch within 30 m (T1 325 vs 326, T2 481 vs 486, T3 574 vs 544, T4 774 vs 776).
- **Straights:** the main straight is ≈ 218 m of straight road (58–277 m) after the gentle homeward sweep; the back straight is ≈ 150 m with a −10° R200 kink.
- **Height:** 0.0 to 6.0 m (one long rise to the T2/T3 crest and back), max grade 2.0%.
- **Start/finish:** point 0, 72 m into the homeward sweep (R ≈ 207), clockwise in the top view.
- **Checkpoints:** t = 0.2548, 0.5825, 0.9358 (main straight, T2–T3 straight, homeward sweep).
- **Points:** 90 at ≈10 m (9.99–10.034 m). Max heading step 18.72°.

| Corner | Name | Dir | Turn | Min R | From–to (sM) | t |
|---|---|---|---|---|---|---|
| T1 | Hyperlane hairpin | right | 171° | 32.1 m | 274–376 m | 0.360 |
| T2 | Cargo kink | left | 25° | 50.9 m | 468–495 m | 0.533 |
| T3 | Shuttle bend | right | 50° | 32.6 m | 557–592 m | 0.636 |
| T4 | Return hairpin | right | 137° | 30.7 m | 734–815 m | 0.857 |

## Road width (Grok 24 m spec)
- **Base:** 24 m.
- **20.5 m zones:** the T1 hairpin (171°) and the T4 hairpin (137°), each ±4 m around the corner, 30 m smoothstep blends outside. T2 (R 51, 25° kink) and T3 (R 32.6, 50°) are neither hairpins nor S-bends, so they stay 24 m.
- **Start zone:** 31 m from 28 m before to 50 m after the line.
- **Measured:** straights [24.0, 24.0], corners [24.0, 24.0], 20.5 zones [20.5, 20.5], blends [20.5, 24.26], start core [31.0, 31.0], start blend [23.87, 30.99] (T4 blend meets the start blend). Range 20.5–31.0 m.
- **Lanes fit:** the outer edge of every lane vehicle stays ≥ 1.5 m inside the road edge, even at 20.5 m.

## Traffic (`trafficLanes[]`, from the sketch)

| id | kind | lat | speed | count | size | span | seed |
|---|---|---|---|---|---|---|---|
| hl-l1 | hauler | -7 m | 12 m/s | 3 | 8 × 3.5 m | 0.07–0.95 (63–858 m) | 2201 |
| hl-l2 | shuttle | +0 m | 18 m/s | 3 | 4 × 2.4 m | 0.07–0.95 (63–858 m) | 2202 |
| hl-l3 | shuttle | +7 m | 15 m/s | 2 | 4 × 2.4 m | 0.07–0.95 (63–858 m) | 2203 |

- **8 vehicles** (≤ 10), pooled, 2 InstancedMeshes. Lane-follow = sM advance at constant lat; no physics.
- **No traffic in the start zone, ever:** lanes run t 0.07–0.95 (63–858 m), outside −28…+50 m. At GO the nearest vehicle is 168 m up the road (≥ 110 m).
- **Recycling around the pack:** a vehicle that reaches its lane end, or drops ≥ 40 m behind the last racer, warps out (0.5 s) and respawns 60–120 m ahead of the leader with a 0.5 s neon warp-in (no collision while fading). It must be ≥ 30 m from every racer and ≥ 25 m from same-lane traffic.
- **Never 3 abreast:** a guard stops all three lanes from being occupied side by side, so there is always a ≥ 9 m gap.
- **Hit:** R3 contact box vs vehicle box → existing bump FX + `slowPlayer(0.6, 0)`, 0.6 m push, 0.5 s immunity. Cost ≈ 0.26 s.
- **Slipstream behind haulers:** a **PROPOSAL** for Grok only (EXTENSION_SPEC §6). Without sign-off, traffic doesn't count for slipstream and nothing about drafting changes.

## Features
- **Traffic:** 3 lanes, 8 vehicles (3 haulers, 5 shuttles).
- **Coins:** 3 trails × 8 = 24 coins weaving between the lanes (lat +3.5 → 0 → −3.5), on the main straight, the T1–T2 straight and the back straight.
- **Item rows:** 3 hints. **Walls:** both sides (barrier + 5 m off-road band). **Jumps:** none.
- **AI:** moving-obstacle query, 1.5 s prediction, lane change to the nearest gap at ≤ 6 m/s lateral, never brakes.
- **Lite fallback (AMBER):** `meta.liteFallback.obstacles` has 10 parked cargo pods (R 2.5 m, lat ±9) along the lane edges; free lane ≥ 16.9 m.

## Clearances (R4 w24 rules)
- **Inner wall:** 15.47 m (R 30.7 m, half-width 10.25 m).
- **Leg to leg:** 16.81 m (T4 against the homeward sweep, centres 47.31 m).
- **Over/under:** none.

## Validation
`/workspace/artifacts/track-mesh-r4/grok-packs/hyperlane-validation.json`: **PASS**.
- **Course:** schema, closed loop (closing segment 10.033 m), length error 0.092%, curvature, heading step, grade, widths, clearances.
- **Traffic sim** (8 racers, caps 26 → 24.6 m/s, lines weaving across all lanes, leader 5 laps, 175.3 s):
  - max 8 vehicles; 0 steps in the start zone; grid clear 168 m.
  - 53 respawns, all ≥ 61 m ahead of the leader and ≥ 61 m from any racer.
  - never 3 abreast; min free gap 9.05 m; 0 guard holds.
  - leader passes 50 vehicles in 5 laps (≈ 10 per lap).
  - AI hits: 8 in 40 racer-laps with the dodge rule (racer hits [2, 0, 0, 0, 0, 6, 0, 0]), vs 357 with no dodging.
- **Coins and pods:** on the road, between lanes, outside the keep-outs.
- **Placement:** every `sM` = t × lapM. **Preview:** 0 near-white pixels.

## Files
- `track.json`: points, widths, banks, jumps (empty), top-level `trafficLanes[]` and `trafficRules`; meta mirrors them plus `trafficSim` (snapshots, spawn sample), `hazardCostS`, `aiRule`, `coinHunt`, `liteFallback`, `placementConventions`.
- `EXTENSION_SPEC.md`: traffic runtime spec.
- `preview-top.png`: top view with lanes, a 60 s traffic snapshot, coins and zones.

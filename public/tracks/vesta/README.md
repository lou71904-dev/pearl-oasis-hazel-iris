# Vesta Corkscrew Tube (`vesta`): Grok track pack (RED: `tubeSections[]` + up-vector frames)

Drill through an asteroid in glowing tubes: a 360° corkscrew on the opening straight, a full vertical loop after T2, and a tube you can wall-ride round T3. Built from the TRACK_TYPES.md entry and `sketches/vesta.json`.

**Two paths in one pack:**
- **GREEN path:** `points`/`widths`/`banks` work with today's loader. Tubes are ordinary road, and the loop zone is a J1/J2 chicane.
- **RED path:** adds `tubeSections[]` and `tubeFrames` (position, up and forward vectors every 2 m). These describe the rolling corkscrew, the tube, and the loop with its offset straight.

t is always measured on the GREEN path.

## Placement conventions (`meta.placementConventions`)
- **t:** authoritative: fraction of the 3D arc length of the GREEN path (points[]) from the start line (same parameterisation as meta.pointT).
- **sM:** = t × meta.lapM (3D arc metres of the GREEN path); derived, for humans and debugging.
- **lat:** metres from the centreline, + = right of the driving direction, measured in the local road plane; inside tubes lat is arc length around the pipe in the rolling road frame (angle = lat / radiusM, wraps at ±π·radiusM).
- **RED path:** inside ve-t2 the RED path (loop + offset straight) is longer than the GREEN chicane; tubeFrames["ve-t2"][].u is RED arc fraction, mapped linearly to t ∈ [t0, t1].
- **Horizontal metres:** meta.lapHorizontalM is the XZ length; no other field uses horizontal metres. Every `sM`/`t0M`/`t1M` equals t × lapM.

## Course
- **Lap:** 877.6 m on the GREEN path (sketch 820 m; horizontal 877.5 m). The RED path is 962.8 m, because the loop and offset straight (194 m) replace the 109 m chicane.
- **Corners:** 4 on the RED path (T1–T4) plus the J1/J2 chicane on the GREEN path. Min radius **33.9 m** (T1).
- **Height:** -3.0 to 3.0 m on the GREEN path, as in the sketch, with max grade 2.43%. The loop top is 29.2 m above its entry.
- **Start/finish:** point 0, on the opening straight, clockwise.
- **Checkpoints:** t = 0.3760, 0.6450, 0.8889, all outside the tube and loop sections.
- **Points:** 88 at ≈10 m (9.937–9.973 m). Max heading step 16.86°.

| Corner | Name | Dir | Turn | Min R | From–to (sM) | t | Path |
|---|---|---|---|---|---|---|---|
| T1 | Rheasilvia hairpin | right | 174° | 33.9 m | 218–327 m | 0.311 | both |
| T2 | Marcia kink | left | 28° | 51.6 m | 383–413 m | 0.453 | both |
| J1 | Chicane in (GREEN path only) | right | 47° | 60.2 m | 452–505 m | 0.545 | GREEN only |
| J2 | Chicane out (GREEN path only) | left | 47° | 60.2 m | 510–563 m | 0.611 | GREEN only |
| T3 | Tube bend | right | 104° | 36.3 m | 601–673 m | 0.726 | both |
| T4 | Divalia sweeper | right | 113° | 74.7 m | 704–854 m | 0.887 | both |

## Road width (Grok 24 m spec)
- **Base:** 24 m.
- **20.5 m zones:** the T1 hairpin, and the J1/J2 chicane (an S-bend on the GREEN path only). The RED loop is a 24 m ribbon. T2, T3 and T4 stay 24 m.
- **Start zone:** 31 m (−28…+50 m), 30 m blends.
- **Measured:** straights [24.0, 24.0], corners [24.0, 24.0], 20.5 zones [20.5, 20.5], start core [31.0, 31.0]. Range 20.5–31.0 m.
- **Inside tubes:** `widths` is the painted strip only. The pipe (R 13 m, 81.7 m round) is drivable all the way round.

## Tube sections (`tubeSections[]`, from the sketch)

| id | kind | t (sM) | radius | roll | entry blend |
|---|---|---|---|---|---|
| ve-t1 | corkscrew | 0.0627–0.2450 (55–215 m) | 13.0 m | 360° | 22.0 m |
| ve-t2 | loop | 0.5157–0.6399 (453–562 m) | 14.0 m | 0° | 20.0 m |
| ve-t3 | tube | 0.6570–0.7938 (577–697 m) | 13.0 m | 0° | 22.0 m |

- **Corkscrew (ve-t1):** the road frame rolls 360° (smoothstep) over the core. A ship at lat 0 rolls with it automatically. Peak roll rate is 4.64°/m (≈ 121°/s at 26 m/s); the camera roll is low-passed.
- **Loop (ve-t2):** clothoid ramps of 20.0 m, core R 14 m (3D min radius 15.75 m), top 29.2 m. It shifts 43.8 m to the right so its legs clear by 4.29 m including off-road bands. It lands 19.6 m forward, then runs a 76 m straight on the offset line to rejoin the GREEN path at t1. Below 18 m/s while upside down, the ship unsticks and drops onto the loop catch pad (no respawn). A physically exact loop (gravity 30, R 14) would need about √(30·14) ≈ 20.5 m/s at the top, so 18 m/s is a deliberately lenient game rule.
- **Tube (ve-t3):** a plain R 13 tube through T3 (104°, R 36). You can wall-ride the outside.
- **Grip:** gravity acts along the road normal inside tubes and the loop. Speed stays R3's along-surface speed, so a 26 m/s ship keeps 26 m/s through the loop. Drift tiers (0.55/1.15/1.85 s) and the 1.8 s cooldown are unchanged.

## Features
- **Tubes:** 2 (corkscrew, tube) plus 1 loop.
- **Frames:** ve-t1 81, ve-t2 98, ve-t3 61 samples (every 2 m).
- **Coins:** 37 in total:
  - corkscrew spiral: 16 at lat 0, so they spiral round the pipe with the road
  - ceiling Coin Hunt coins: 3, 16 m up the wall where the road is upside down
  - T3 outside wall: 10
  - loop ring: 8
- **Item rows:** 3 hints. **Jumps:** none.
- **AI:** inside tubes, lat maps to a roll angle. Rivals spread round the pipe at ±17.5 m (≈ ±77°) and never brake for the loop.
- **Lite fallback (GREEN):** `meta.liteFallback.banks` is a half-pipe twist (±32°) on the corkscrew stretch, with the J1/J2 chicane instead of the loop. It works with today's bank-only frame.

## Clearances (R4 w24 rules)
- **GREEN path:**
  - Inner wall: 18.64 m (R 33.9 m, hw 10.25 m).
  - Leg to leg: 17.96 m (T1 legs, centres 48.46 m).
  - Over/under: none.
- **RED loop:** legs clear by 4.29 m including bands (rising leg vs the offset straight). Where it passes over, the top is ≥ 10.32 m above (≥ 8).
- **Tubes:** the shell (R 13.5) clears other legs by ≥ 16.98 m.

## Validation
`/workspace/artifacts/track-mesh-r4/grok-packs/vesta-validation.json`: **PASS**.
- **GREEN path:** schema, closed loop (closing segment 9.973 m), length error 0.092%, curvature, heading step, grade, widths, clearances.
- **Frames:**
  - up vectors are unit length and ⟂ forward;
  - t increases monotonically;
  - max up-vector step per 2 m: corkscrew 9.27°, tube 1.1°, loop 7.76° (limit 12°);
  - the corkscrew rolls exactly 0 → 360°.
- **Loop:** R ≥ 14, closes vertically, rejoins the GREEN path exactly, fits inside the zone, leg clearance and over/under OK.
- **Other:** checkpoints are outside all sections; coins respect the keep-outs; lite banks ≤ 35°; every `sM` = t × lapM. Preview has 0 near-white pixels.

## Files
- `track.json`: points, widths, banks, jumps (empty), top-level `tubeSections[]` and `tubeFrames`; meta mirrors `tubeSections` and adds `tubeRules`, `loopGeometry`, `aiRule`, `coinHunt`, `liteFallback`, `redLapM` and `placementConventions`.
- `EXTENSION_SPEC.md`: the tube, loop and frame runtime spec.
- `preview-top.png`: top view with the RED loop path and a side-view inset.

# Event Horizon Spiral (`horizon`): Grok track pack (RED: `gravityWells[]` + overpass)

Spiral down round a black hole while its gravity drags you toward the core, then slingshot out underneath your own entry bridge. Built from the TRACK_TYPES.md entry (type 9) and `sketches/horizon.json`.

## Placement conventions (`meta.placementConventions`)
- **t:** authoritative: fraction of the 3D arc length from the start line (same parameterisation as meta.pointT).
- **sM:** = t × meta.lapM (3D arc metres from the start line); derived, for humans and debugging.
- **lat:** metres from the centreline, + = right of the driving direction, measured in the local road plane.
- **pointIdx:** index of an exact points[] entry at t (overpass upper/lower crossing points).
- **Horizontal metres:** meta.lapHorizontalM is the XZ length; no other field uses horizontal metres.

## Course
- **Lap:** 883.6 m (sketch 880.7 m; horizontal 883.0 m). Clockwise from point 0 on the start straight.
- **Corners:** 5, min radius **24.4 m** (inside the spiral).
- **Height:** 0.0 to 11.5 m (sketch 0–14 m), max grade 8.21%. The road climbs through T1–T3 to an 11.5 m plateau, crosses the bridge on that plateau, then drops 11.5 m down the spiral to the well floor and runs out at 0 m under the bridge.
- **Checkpoints:** t = 0.2491, 0.5322, 0.9231 (220 m, 470 m, 816 m), none on either overpass range.
- **Points:** 90 at ≈10 m (3.03–10.041 m; the short gaps are the two exact overpass points). Max heading step 23.47°. Length error vs the curve 0.141%.

| Corner | Name | Dir | Turn | Min R | From–to (sM) | t |
|---|---|---|---|---|---|---|
| T1 | Accretion sweeper | right | 77.5° | 85.2 m | 36–154 m | 0.1075 |
| T2 | Photon sweeper | right | 77.5° | 87.0 m | 184–303 m | 0.2757 |
| T3 | Ergosphere sweeper | right | 77.2° | 88.1 m | 334–454 m | 0.4456 |
| T4 | Event Horizon spiral | right | 383.8° | 24.4 m | 491–746 m | 0.7002 |
| T5 | Slingshot turn | right | 95.1° | 26.3 m | 800–851 m | 0.9338 |

**Differences from the sketch** (the sketch is "not tuned or built"):
- The three opening sweepers are 77° each (sketch 36°/33°/25°). A loop that crosses itself once (the bridge) must turn about 720° in total; with 385° in the spiral and 95° at T5, the opening sweepers have to supply ≈ 230°. The sketch's 94° there only closes because its points curve between the listed corners, so here the heading is carried by three fast R85–88 sweepers.
- The spiral is 384° at R24–60, as sketched (385° R24). T5 is 95° R26 (sketch 96° R27).
- The drop is 11.5 m, not 14 m: with 8.2% max grade and the bridge on a level plateau, 11.5 m fits the spiral length; it still gives 11.14 m at the bridge (sketch 10.4 m).
- The bridge is on the spiral entry about 80 m in (t 0.663, sketch 0.645); the exit runs under it at t 0.881 (sketch 0.905).
- The well centre moved with the layout: it is a circle fit to the spiral core, [-32.05, -6.0, 83.38].

## Road width (Grok 24 m spec)
- **Base:** 24 m on straights, sweepers, T5 and the spiral's outer arcs.
- **20.5 m zone:** `spiral-core`, the tight core of the spiral (641–746 m, R24–30), the only hairpin-class section. 30 m smoothstep blends sit outside the zone.
- **Start zone:** 31 m (−28…+50 m), 30 m blends.
- **Measured:** straights [24.0, 24.0], corners [24.0, 24.0], 20.5 zone [20.5, 20.5], start core [31.0, 31.0]. Range 20.5–31.0 m.

## Gravity well (`gravityWells[]`, top level, mirrored in meta)
- **eh-w1:** centre [-32.05, -6.0, 83.38], radius 120 m, 4.0 m/s² at the centre, linear falloff to 0 at 120 m.
- **Active:** t 0.5458–0.9089 (482–803 m: from 10 m before the spiral to the end of the slingshot exit).
- **Excluded:** t 0.6105–0.7084 (the bridge range ± 15 m). No pull in the start zone or while airborne.
- **Peak lateral pull on the road:** 3.13 m/s².
- **Response:** pull velocity with τ = 0.6 s, applied through R3's existing `applyPlayerPull` world-push queue (the magnet/item tug path).
- **Core shoulder (`wellShoulders[]` eh-sh1):** a 4 m strip on the right (core) edge, 585–742 m, surface `offroad2` (existing tier, cap 0.5).

**Lateral sim** (26 m/s, R3 steer authority ≈ 6.6 m/s lateral, path length scaled by the line's radius):
- **Hands off:** the well drags the ship to lat 10.83 m and 1.72 s onto the shoulder. The pull matters.
- **Holding a line:** uses 28% of steer authority; deviation ≤ 0.02 m. The pull never overpowers steering.

| line (lat, + = core side) | time over the well | steer used | worst deviation |
|---|---|---|---|
| lat-6 | 14.74 s | 28% | 0.02 m |
| lat+0 | 13.10 s | 28% | 0.02 m |
| lat+4 | 12.01 s | 28% | 0.02 m |
| lat+6 | 11.52 s | 28% | 0.27 m |

The inside line is about 3.2 s faster than the outside one, but sits next to the 0.50-cap shoulder that the well is pulling you onto.

## Overpass (`overpass`, top level, mirrored in meta)
- **Upper (bridge):** t 0.6625, `points[59]`, range t 0.6274–0.6914.
- **Lower (exit):** t 0.8808, `points[79]`, range t 0.8496–0.9108.
- **Separation:** 11.14 m centreline to centreline; deck 1.2 m, so 9.94 m headroom.
- **This is the only place the road surfaces overlap.** Outside both ranges, the closest road edges are 2.64 m apart.

## Features
- **Coins:** 25: 4 orbit rings × 6 on the inside line (1 m outside the shoulder), plus a jackpot (value 5) at the bottom of the well (t 0.8330, lat 8.25, inside the shoulder strip). No coins in the start zone or within 20 m of a checkpoint.
- **Item rows:** 3 hints at t 0.113, 0.374, 0.544.
- **Jumps:** none. **Banks:** -14.7…0.0° (into the right-handers).
- **AI:** feed-forward: add −vp (the known pull velocity) to the steering target each step (counter-steer); never brake for the well. rivals choose a mid-lane line through the spiral (target lat 0…+3 m), keeping ≥ 1 m outside the core shoulder; aggressive rivals take the coin line (shoulder edge − 1 m).
- **Palette:** deep violet space, amber/magenta additive accretion disc, cyan road edges; no white.

## Lite fallback (`meta.liteFallback`, GREEN-ish)
Ignore `gravityWells`/`wellShoulders`: the well is visual only and the shoulder is plain road. The spiral, banks and bridge stay, **so the overpass still needs the height-aware surface pick.** Check Grok's loader first: if it projects to the nearest t in XZ only, even horizon-lite is RED for the overpass.

## Clearances (R4 w24 rules)
- **Inner wall:** 7.42 m (T5 at 840.5 m, R 26.3, hw 13.84 in the start blend).
- **Leg to leg:** 3.03 m including off-road bands (spiral at 622 m vs the exit at 768 m, dy 10.06 m). Sketch: 5 m.
- **Over/under:** the bridge pair, 11.14 m. The tightest band overlap counted as over/under is 8.66 m (≥ 8).

## Validation
`/workspace/artifacts/track-mesh-r4/grok-packs/horizon-validation.json`: **PASS**.
- Schema, closed loop (closing segment 10.04 m), length, curvature, heading step, grade, widths, clearances.
- Exactly one XZ crossing, matched by the overpass record; overpass points are exact; road surfaces overlap only there.
- Spiral turn ≈ 385°; well schema; no pull on the bridge or in the start zone; pull bounded; holding a line is feasible; hands-off reaches the shoulder; the shoulder leaves the lane open.
- Checkpoints are off the overpass; coins are on the road and respect the keep-outs; every `sM` = t × lapM. Preview has 0 near-white pixels.

## Files
- `track.json`: points, widths, banks, jumps (empty), top-level `gravityWells[]`, `wellShoulders[]`, `overpass`; meta mirrors them and adds `wellRule`, `wellSim`, `aiRule`, `coinHunt`, `liteFallback` and `placementConventions`.
- `EXTENSION_SPEC.md`: the well, shoulder and overpass runtime spec.
- `preview-top.png`: top view with the well, shoulder, bridge, coins, checkpoints and corners.

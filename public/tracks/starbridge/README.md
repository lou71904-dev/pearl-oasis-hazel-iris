# Starbridge Ribbon (`starbridge`): Grok track pack (AMBER: `noWall[]`)

A rainbow-road-style aurora ribbon floating in deep space. Two long sweeper sections have **no walls**: drive off the edge and you fall into the void, then respawn exactly like an R4 gap fall. The rest of the lap is walled: the start straight, the gap straight with one **R4 8.5 m gap jump**, the pylon turn and the 20.5 m gate S.

This is a new layout for Grok and is not in rally-r3. It is an arc-and-straight design (radii and straights closed by a bounded least-squares solve) with curvature smoothed over 12 m, so there are no kinks. The runtime work Grok needs is in `EXTENSION_SPEC.md`.

## Course
- **Lap:** 880.2 m (3D arc). Horizontal length is 878.0 m.
- **Corners:** 10. Min radius is **28.0 m** (gate S, walled). Every no-wall corner is R ≥ 40 m.
- **Height range:** 0.0 to 13.5 m. Rolling swoops: a dive through T1–T2, a rise, a glide down to the gap, a climb through the walled pylon turn and S, a dip and a homeward rise. Max grade outside the gap is 8.0% (limit 9%).
- **Start/finish:** point 0 (t = 0). Clockwise in the top view.
- **Banks:** −12° to +8.3°. The gate S is capped at ±8°, and the road is flat from 30 m before the ramp to landEnd.
- **Checkpoints:** t = 0.3, 0.62, 0.9. None falls in the gap window (respawnT → tLandEnd). See EXTENSION_SPEC §3 for the edge-fall checkpoint rule.

| Corner | Name | Dir | Turn | Min R | From–to (m) | t (apex) | Edges |
|---|---|---|---|---|---|---|---|
| T1 | Aurora sweeper | right | 89° | 46.8 m | 88–166 m | 0.144 | **no walls** |
| T2 | Ribbon flick right | right | 44° | 43.3 m | 179–218 m | 0.226 | **no walls** |
| T3 | Ribbon flick left | left | 44° | 43.3 m | 231–270 m | 0.285 | **no walls** |
| T4 | Nebula sweeper | right | 89° | 40.4 m | 304–372 m | 0.384 | **no walls** |
| T5 | Pylon turn | right | 89° | 29.9 m | 522–576 m | 0.625 | walled |
| T6 | Gate S left | left | 44° | 28.0 m | 582–611 m | 0.680 | walled |
| T7 | Gate S right | right | 44° | 28.0 m | 622–652 m | 0.726 | walled |
| T8 | Starfall sweeper | right | 59° | 43.4 m | 671–722 m | 0.794 | **no walls** |
| T9 | Comet kink | left | 29° | 47.7 m | 732–761 m | 0.850 | **no walls** |
| T10 | Homeward sweeper | right | 59° | 43.4 m | 770–820 m | 0.906 | **no walls** |

## No-wall stretches (`noWall[]`, 12 entries in 2 stretches)
- **nw-east:** 84–380 m (T1–T4, 296 m).
- **nw-west:** 686–824 m (T8–T10, 138 m).
- **T8 entry is walled:** its first ~15 m (671–686 m) keeps its walls while the gate-S width blends back to 24 m, so every no-wall metre is ≥ 24 m wide.
- **Shoulders:** each side gets a drivable **soft rumble shoulder** past the road edge: **2.5 m on the outside of corners** (±10 m around each corner) and 1.5 m elsewhere. Beyond the shoulder is the open edge. This replaces the 5 m off-road band and barrier on that side.

| id | stretch | side | shoulder | metres | t0–t1 |
|---|---|---|---|---|---|
| sb-nw1 | nw-east | left | 2.5 m | 84–228 m | 0.0955–0.2599 |
| sb-nw2 | nw-east | left | 1.5 m | 228–294 m | 0.2599–0.3338 |
| sb-nw3 | nw-east | left | 2.5 m | 294–380 m | 0.3338–0.4321 |
| sb-nw4 | nw-east | right | 1.5 m | 84–221 m | 0.0955–0.2514 |
| sb-nw5 | nw-east | right | 2.5 m | 221–280 m | 0.2514–0.3190 |
| sb-nw6 | nw-east | right | 1.5 m | 280–380 m | 0.3190–0.4321 |
| sb-nw7 | nw-west | left | 2.5 m | 686–732 m | 0.7823–0.8340 |
| sb-nw8 | nw-west | left | 1.5 m | 732–760 m | 0.8340–0.8658 |
| sb-nw9 | nw-west | left | 2.5 m | 760–824 m | 0.8658–0.9392 |
| sb-nw10 | nw-west | right | 1.5 m | 686–722 m | 0.7823–0.8226 |
| sb-nw11 | nw-west | right | 2.5 m | 722–772 m | 0.8226–0.8789 |
| sb-nw12 | nw-west | right | 1.5 m | 772–824 m | 0.8789–0.9392 |

- **Fall:** the ship is unsupported once |lat| > hw + shoulderM + 0.6 m (hull centre past the shoulder). It falls at g = 30. Respawn fires when the ship is 4 m (R4 `gapFallDepth`) below the local road, or once |lat| > hw + shoulderM + 6 m.
- **Respawn:** the R4 gap respawn exactly. Fade 0.28 s out + 0.5 s black + 0.4 s in ≈ 1.18 s, then **40 m back** along the lap from the fall point, centred (lat 0), at **0.6× top speed**. If that point lands between the gap's respawnT and tLandEnd, it moves to the gap's respawnT.

## Road width (Grok 24 m spec)
- **Straights, sweepers and the gap:** 24 m. Measured: straights 24.0–24.0 m, corners 24.0–24.0 m. **No-wall minimum: 24.0 m.**
- **Gate S (T6–T7, walled):** 578–656 m, at 20.5 m. Measured: 20.5–20.5 m, with a 30 m blend outside the zone.
- **Start zone:** 31 m from −28 to +50 m. Measured: 31.0–31.0 m; the blend reads 24.0–30.99 m.
- **Gap width hold:** 24 m from 424 to 507 m (ramp start → landEnd + 30 m).
- **Range:** 20.5–31.0 m, never under 18 m.

## Clearances (R4 w24 rules)
- **Inner off-road wall:** R − (hw + 5) ≥ **12.76 m** (gate S, R28.0, hw 10.25). The inner road edge has 17.76 m.
- **Leg to leg:** min **16.67 m** between the road plus 5 m bands. The rule is ≥ 3 m. The 5 m band is used even where the shoulder is only 1.5–2.5 m, which is conservative.
- **Over/under:** none.

## R4 gap jump (`jumps[]` + `meta.gaps`, 1)
- **sb-j1** sits on the walled gap straight.
  - Ramp start 424.5 m, lip 432.5 m (t 0.49182), hole to 441.0 m.
  - 14° lip, ramp height 1.00 m, far edge 1.89 m below the lip.
  - `corridorHalfM` = 17.6 m (wall to wall), `respawnT` 0.43721 (40 m before the ramp, on the walled straight). There is no chain.
- **Schema:** identical to the comet gaps. `meta.gaps[0]` holds id, index, tRamp0, tLip/tGap0, tGap1, tLand (26 m/s), tLandEnd, respawnT, lipY, landY, lipDeg, gapM, corridorHalfM, minClearSpeed, minSafeSpeed, chainId, edgeDropM and rampHeightM. `meta.holeSegments` has **one segment, points 45 → 46**, with no point inside the hole.
- **Landing:** −10% → −35% over 12 m, held to 16 m, eased to 0 by 36 m (R4 std).

| Speed | Touchdown past lip | Air | Vertical | Into slope |
|---|---|---|---|---|
| 15 m/s | 6.64 m | 0.456 s | 10.06 m/s | 5.04 m/s |
| 17 m/s | 8.55 m | 0.518 s | 11.44 m/s | 9.41 m/s |
| 18.7 m/s | 10.01 m | 0.552 s | 12.03 m/s | 9.56 m/s |
| 26 m/s | 19.94 m | 0.79 s | 17.42 m/s | 8.42 m/s |

- **Clear** is 17.0 m/s and **safe** is 18.7 m/s. The option A landing target is met: 8.42 m/s into the slope at 26 m/s.

## AI, items and Coin Hunt
- **AI:** inside no-wall stretches rivals clamp |lat| ≤ hw − **3 m** (aggressive personality 2 m), with an extra 1 m on the outside of corners above 22 m/s. Their drift entry is gentler there. On the gap they hold ≥ 18.7 m/s + 2 from ramp start to landEnd (R4 rule).
- **Coin Hunt risk coins:** 6, on the outside of no-wall corners, each **2.5 m inside the road edge** (≥ 2 m required). Coin Hunt keeps out of the gap (20 m before the ramp → landEnd).

| noWall | t | lat | inset from edge |
|---|---|---|---|
| sb-nw1 | 0.1777 | -9.5 m | 2.5 m |
| sb-nw3 | 0.3830 | -9.5 m | 2.5 m |
| sb-nw5 | 0.2852 | +9.5 m | 2.5 m |
| sb-nw7 | 0.8081 | -9.5 m | 2.5 m |
| sb-nw9 | 0.9025 | -9.5 m | 2.5 m |
| sb-nw11 | 0.8508 | +9.5 m | 2.5 m |

- **Item rows (3):** `meta.pickupHints`.
- **Palette:** aurora road (violet → teal → green → amber) over deep space, with amber rumble shoulders. No white anywhere.

## track.json
- **Schema:** the same as `tracks/comet/track.json`: `points`, `widths`, `banks`, `jumps` and `meta` (with `gaps`, `holeSegments` and `exactPointIdx`). Top-level optional `noWall[]`, mirrored at `meta.noWall`, plus `meta.noWallStretches`, `meta.fallRule`, `meta.aiRule` and `meta.coinHunt`.
- **Spacing:** 91 points, 4.007–11.435 m apart (mean 9.66). Exact points sit at ramp start, mid-ramp, lip, far edge, landing +6 m, 26 m/s touchdown and landEnd.

## Validation (all pass)
The full record is at `/workspace/artifacts/track-mesh-r4/grok-packs/starbridge-validation.json`.
- 91 points, all finite, arrays parallel, `pointT` monotonic.
- Closing segment 10.002 m.
- Polyline 879.045 m vs curve 880.208 m (0.132% short).
- Width spec checks: straights 24, start 31, gate S 20.5, gap hold 24, no-wall ≥ 24.
- Clearance OK. Grade 7.98% ≤ 9%.
- Curvature continuous (max Δκ 0.00149 per 0.5 m). Max heading step is 19.65°.
- Hole is one segment with no point inside it, `jumps[0].t` sits on the lip point, and the gap is not in a no-wall stretch.
- Risk coins are ≥ 2 m inside the edge. R4 ballistics match (clear 17.0, safe 18.7, 8.42 into the slope).
- `preview-top.png` has 0 near-white pixels.

`preview-top.png` is a top view drawn from track.json: the ribbon at real width, coloured by height (aurora).
- **Edges:** solid blue lines are barriers. Amber strips are the soft shoulders, and magenta dashes mark the open edge.
- **Gap:** red/orange is the hole, the orange line is the ramp, and the cyan diamond is the gap respawn.
- **Other marks:** amber dots are risk coins, the dashed cyan outline is the 20.5 m gate S, green dashes are checkpoints, and arrows show the driving direction.

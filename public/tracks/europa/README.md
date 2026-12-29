# Europa Glacier Drift (`europa`): Grok track pack (AMBER: `gripZones[]`)

Flowing sweepers over Europa's teal ice sheet. Five grip zones (two ice sweepers, two black-ice inside lines and a slush stretch) change how much **lateral grip** the ship has. Two frozen kickers launch you off ice terraces. The kickers use the R4 jump profile with the hole replaced by a drivable knuckle, so nobody falls in.

This is a new layout for Grok and is not in rally-r3. It is an arc-and-straight design with curvature smoothed over 12 m (no kinks), closed by a Newton solve. The runtime work Grok needs is in `EXTENSION_SPEC.md`.

## Course
- **Lap:** 888.5 m (3D arc). Horizontal length is 885.5 m.
- **Corners:** 7. Min radius is **30.0 m** (T4). There is no hairpin.
- **Height range:** -7.79 to 1.84 m.
  - Each kicker drops the road 8.5 m (ice terraces).
  - The road climbs back at 3.44% (T1 → T4) and 2.21% (T5 → start straight).
  - Max grade outside the kickers is 6.3% (limit 9%).
- **Start/finish:** point 0 (t = 0), on the 140 m start straight. Driving direction is increasing point index, clockwise in the top view.
- **Banks:** −12° to +8.3°. The crevasse S is capped at ±8°, and the road is flat (0°) from 25 m before each ramp to the end of its landing.
- **Checkpoints:** t = 0.33, 0.64, 0.92. None falls inside a kicker run-up or landing.

| Corner | Name | Dir | Turn | Min R | From–to (m) | t (apex) |
|---|---|---|---|---|---|---|
| T1 | Shelf sweeper | right | 78° | 60.2 m | 139–225 m | 0.206 |
| T2 | Crevasse S right | right | 69° | 35.2 m | 241–290 m | 0.300 |
| T3 | Crevasse S left | left | 69° | 35.2 m | 294–343 m | 0.360 |
| T4 | Ridge turn | right | 109° | 30.0 m | 366–431 m | 0.451 |
| T5 | Glacier sweeper | right | 78° | 45.1 m | 580–647 m | 0.694 |
| T6 | Slush kink | left | 39° | 40.1 m | 653–686 m | 0.757 |
| T7 | Aurora sweeper | right | 128° | 45.0 m | 722–828 m | 0.875 |

## Road width (Grok 24 m spec)
- **Straights, sweepers and kickers:** 24 m. Measured: straights 24.0–24.0 m, corners 24.0–24.0 m.
- **Kicker width hold:** 24 m from the ramp start to 30 m past `tLandEnd` (`meta.widthZones` jumpHold).
- **S-bend:** the crevasse S (T2–T3), 237–347 m, at 20.5 m. Measured: 20.5–20.5 m, with a 30 m blend outside the zone.
- **Start zone:** 31 m from −28 to +50 m. Measured: 31.0–31.0 m; the blend reads 24.0–30.99 m.
- **Range:** 20.5–31.0 m, never under 18 m.

## Clearances (R4 w24 rules)
- **Inner off-road wall:** R − (hw + 5) ≥ **12.95 m** (T4, R30.0). The inner road edge has 17.95 m.
- **Leg to leg:** min **15.71 m** between the road plus 5 m off-road bands. The rule is ≥ 3 m.
- **Over/under:** none.

## Grip zones (`gripZones[]`, 5)
| id | kind | grip | metres | t0–t1 | lateral |
|---|---|---|---|---|---|
| eu-g1 | ice | 0.55 | 165–250 m | 0.1873–0.2830 | full width |
| eu-g2 | blackice | 0.45 | 368–423 m | 0.4164–0.4778 | +2 … +12 m |
| eu-g3 | slush | 0.75 | 578–659 m | 0.6538–0.7450 | full width |
| eu-g4 | blackice | 0.45 | 645–692 m | 0.7292–0.7822 | -12 … -2 m |
| eu-g5 | ice | 0.55 | 726–822 m | 0.8210–0.9291 | full width |

- **What grip changes:** grip scales **lateral friction only**. Drift tiers (0.55/1.15/1.85 s), the 1.8 s cooldown, `DRIFT_CHARGE_*` and `DRIFT_MIN_SPEED` are LOCKED; ice changes grip, not tiers.
- **Blends:** each zone blends linearly from 1.0 to `grip` over `blendM` = 10 m, inside both ends.
- **Overlaps:** eu-g3 and eu-g4 overlap (645–659 m), so grip never pops back to 1.0 between them. Where zones overlap, the lowest value wins.
- **`lat` sign:** + is right of the driving direction. Both black-ice strips sit on the **inside line** of their corner: T4 is a right turn, so +2…+12; T6 is a left turn, so −12…−2.
- **Run-up rule:** grip ≥ 0.8 from 20 m before each ramp to its lip. Measured minimum grip there is 1.0, 1.0. The landing and the 30 m width hold are also 1.0.

## Frozen kickers (`jumps[]`, 2, no hole)
| id | ramp start (m) | lip (m) | knuckle end (m) | `jumps[].t` | ramp height | knuckle drop | net drop to landEnd | clear / safe | 24 m hold |
|---|---|---|---|---|---|---|---|---|---|
| eu-k1 | 82.0 | 90.0 | 98.5 | 0.10139 | 1.00 m | 1.89 m | 8.49 m | 17.0 / 18.7 m/s | 82–164 m |
| eu-k2 | 456.5 | 464.5 | 473.0 | 0.52460 | 1.00 m | 1.89 m | 8.49 m | 17.0 / 18.7 m/s | 456–539 m |

- **Profile:** exactly R4 `GAP_JUMP.std`: 25 m flat run-in, then an 8 m concave ramp to a 14° lip (+1.0 m). Where R4 has a hole, there is instead an 8.5 m drivable **knuckle** (cubic, the same curve R4 uses to bridge its hole), ending 1.9 m below the lip. Then the landing: grade −10% → −35% over 12 m, held to 16 m, eased to 0 by 36 m.
- **Ballistics:** gravity 30 m/s², launched at the lip angle (both kickers are identical). The knuckle-end is at 8.5 m.

| Speed | Touchdown past lip | Air | Vertical | Into slope | Surface grade |
|---|---|---|---|---|---|
| 15 m/s | 6.64 m | 0.456 s | 10.06 m/s | 5.04 m/s | -32.7% |
| 17 m/s | 8.55 m | 0.518 s | 11.44 m/s | 9.41 m/s | -11.9% |
| 18.7 m/s | 10.01 m | 0.552 s | 12.03 m/s | 9.56 m/s | -13.1% |
| 26 m/s | 19.94 m | 0.79 s | 17.42 m/s | 8.42 m/s | -33.8% |

- **Clear speed** (lands past the knuckle) is 17.0 m/s. **Safe** (lands ≥ 1.5 m past it) is 18.7 m/s. At 26 m/s the speed into the slope is **8.42 m/s**, which is the option A landing target (8.2–8.5).
- **Below 17 m/s:** the ship touches down on the knuckle face (into-slope about 5 m/s at 15 m/s). There's no fall, no respawn and no penalty.
- **Landing feel:** use Drive Feel's camera dip and thud, with no extra speed loss.
- **`jumps[]` entries:** `{t: tLip, height: 0.997, length: 0, hole: false, kind: "frozenKicker", minGripFromM: -20}`. Today's loader can treat these as kickers; length 0 means no hole. Full detail is in `meta.kickers` (tRamp0, tLip, tKnuckleEnd, tLand@26, tLandEnd, lipY, the ballistics table).
- **Exact points:** inserted at ramp start, mid-ramp, lip, knuckle end, landing +6 / +12 / +16 m and landEnd (`meta.exactPointIdx`).

## AI, items and Coin Hunt
- **AI:** grip-aware. It scales its target corner speed by √grip at its look-ahead point and turns in earlier. It avoids black-ice strips unless it is on the aggressive personality. It holds ≥ 18.7 m/s from ramp start to lip, so rivals take the kickers cleanly.
- **Item rows (3):** `meta.pickupHints`.
- **Coin Hunt:**
  - Safe-line rows on the two ice sweepers.
  - One risk coin cluster on each black-ice inside line (`meta.coinHunt.riskCoins`).
  - Keep-out from 20 m before each ramp to the lip (`meta.coinHunt.keepOut`).
- **Palette:** teal and cyan ice over deep navy. No white anywhere, including the preview.

## track.json
- **Schema:** the same as `tracks/comet/track.json`: `points`, `widths`, `banks`, `jumps` and `meta`, in metres, +Y up. A closed loop; the first point is not repeated.
- **Top-level `gripZones[]`** is optional; it is mirrored at `meta.gripZones` along with `meta.gripRule`. Loaders that don't know it can ignore it and still drive the track at full grip.
- **Spacing:** 98 points, 2.758–12.125 m apart (mean 9.054). It's tighter only around the inserted kicker points.

## Validation (all pass)
The full record is at `/workspace/artifacts/track-mesh-r4/grok-packs/europa-validation.json`.
- 98 points, all finite, arrays parallel, `pointT` monotonic.
- Closing segment 9.983 m, and the loop closes in height.
- Polyline 887.275 m vs curve 888.47 m (0.134% short).
- Width spec checks: straights = 24, start core = 31, S-bend = 20.5, kicker hold = 24, min ≥ 20.5.
- Clearance OK. Grade 6.31% ≤ 9% outside the kickers.
- Curvature continuous (max Δκ 0.00237 per 0.5 m). Max heading step is 19.09°.
- Kicker `t` values sit on exact points. Grip-rule OK, grip values in the 0.4–0.8 range, and R4 ballistics match (clear 17.0, into-slope 8.42 at 26 m/s).
- `preview-top.png` has 0 near-white pixels.

`preview-top.png` is a top view drawn from track.json: the ribbon at real width, coloured by height in a teal palette.
- **Grip zones:** hatched by kind. Ice is cyan //, black ice is blue xx (inside line only), slush is teal dotted.
- **Kickers:** the orange line is the ramp, the amber block is the knuckle, and the orange bar marks the 26 m/s touchdown.
- **Other marks:** green edge ticks show the grip ≥ 0.8 run-up, the dashed cyan outline is the 20.5 m S-bend, green dashes are checkpoints, the dashed line is the +5 m off-road wall, and cyan arrows show the driving direction.

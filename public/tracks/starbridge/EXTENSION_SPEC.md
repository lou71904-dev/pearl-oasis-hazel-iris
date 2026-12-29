# Starbridge Ribbon: EXTENSION_SPEC (`noWall[]` + edge-fall respawn), AMBER

This spec covers what Grok needs to add so `starbridge` plays as designed. The R4 gap (`jumps[]` + `meta.gaps`) already works with today's pack. Without this extension the track still loads, fully walled (see Fallback).

## 1. JSON
Top-level optional key `noWall` (mirrored at `meta.noWall`). There is one entry per **side** per run of constant shoulder width:
```json
{"id": "sb-nw1", "stretch": "nw-east", "t0": 0.09545828, "t1": 0.25987896, "side": "left", "shoulderM": 2.5, "fallMarginM": 0.6, "fallDepthM": 4.0, "fallRespawnBackM": 40, "respawnSpeedFrac": 0.6, "fromM": 84.0, "toM": 228.5}
```
| field | type | unit | range / meaning |
|---|---|---|---|
| `id` | string | – | unique |
| `stretch` | string | – | groups entries (`meta.noWallStretches` gives each stretch's span) |
| `t0`, `t1` | number | lap fraction (same parameter as `meta.pointT`) | 0 ≤ t0 < t1 ≤ 1. A stretch that wraps past t = 1 is split. |
| `side` | enum | – | `left` \| `right` relative to the driving direction (+lat = right) |
| `shoulderM` | number | m | **1.5 – 3.0**. Drivable soft rumble shoulder beyond the road edge. 2.5 on the outside of corners, 1.5 elsewhere. |
| `fallMarginM` | number | m | 0.3 – 1.0 (0.6 ≈ half the hull width). Support ends at hw + shoulderM + fallMarginM. |
| `fallDepthM` | number | m | 4 (= R4 `RESPAWN_RULES.gapFallDepth`) |
| `fallRespawnBackM` | number | m | 40 (= R4 `GAP_RESPAWN_BACK_M`) |
| `respawnSpeedFrac` | number | × top speed | 0.6 (= R4 `gapRespawnSpeedFrac`) |
| `fromM`, `toM` | number | horizontal m from the start line | informational (same span as t0/t1) |

`meta.fallRule`, `meta.aiRule` and `meta.coinHunt` restate the behaviour below in data form.

## 2. Runtime behaviour Grok must implement
- **Geometry:** for each entry, on that `side` and over [t0, t1]:
  - **Don't build** the barrier strip or the 5 m off-road band.
  - **Build** a shoulder strip `shoulderM` wide flush with the road edge. Use rumble texture in amber or violet, never white, with a light rumble haptic/audio. Drive Feel's off-road tier-1 cap (0.70) applies on the shoulder.
  - Past the shoulder there is nothing (no ground mesh, no collider).
  - Barriers resume at the stretch ends with a short end cap, and must not overlap the open edge.
- **Support test (per racer, per frame):** with `lat` = signed lateral (+ right) and `hw` = widths/2 at t:
  - If the side is open and `|lat| > hw + shoulderM + fallMarginM`, the ship has **no ground**: gravity (30 m/s²) acts, there's no surface snap, and steering and throttle are inert except for air control.
  - If it comes back within support range while still above road y − 0.5 m (a lucky save), it lands normally.
- **Fall trigger:** `shipY < roadY(t) − fallDepthM` (4 m), **or** `|lat| > hw + shoulderM + 6`, whichever comes first. This is the same trigger family as R4 holes.
- **Respawn:** reuse the R4 gap fall path exactly. Fade out 0.28 s + 0.5 s black + fade in 0.4 s ≈ 1.18 s. Place the ship at **fall point − 40 m** along the lap, **lat 0**, heading along the tangent, at **0.6 × top speed**, with no drift or boost carried.
  - If that point lies in any gap's [respawnT, tLandEnd], use the gap's `respawnT` instead (R4 rule: never respawn on a ramp, in a hole or on a landing).
  - It does not matter if the 40 m-back point is itself inside a no-wall stretch, because the respawn is centred.
- **Drift and boost locks unchanged:** a fall clears the drift and mini-turbo charge (as on R4 gaps). The drift tiers, cooldown and boost (engine-rev only) are not touched.

## 3. Lap and checkpoints
- **No un-crossing:** respawn never **un-crosses** a checkpoint. If a fall happens < 40 m after a checkpoint, the ship respawns before it and re-crosses it. Checkpoint progress must be monotonic, so re-crossing is a no-op.
- **No faked laps:** the start/finish line is on the walled start straight. The nearest open edges end 54 m before it and start 84 m after it, so a respawn 40 m back never crosses the line and a fall can never fake or cost a lap.
- **Infield:** the infield is void, so cutting a corner is a fall. Checkpoints are kept only for wrong-way and anti-skip logic.

## 4. AI
- **Lateral margin:** inside no-wall entries rivals clamp their target lateral to `|lat| ≤ hw − 3.0 m` (`aggressive`: 2.0 m). On the outside of corners above 22 m/s they keep an extra 1 m.
- **Corners:** drift entry is softened (later, shallower) in no-wall corners.
- **Falls:** a rival that does fall uses the same respawn (`rivalGapFall` path: fall point − 40 m, 0.6× top). Scripted falls aren't needed; the clamp makes them rare.
- **Gap:** unchanged R4 rival floor (≥ `minSafeSpeed` + 2 m/s from tRamp0 to tLandEnd).

## 5. Coin Hunt and items
- **Risk coins:** `meta.coinHunt.riskCoins` sit 2.5 m inside the road edge on the outside of no-wall corners. **The rule is ≥ 2 m inside the edge**, never on the shoulder. Generated Coin Hunt spawns in no-wall entries must clamp to `|lat| ≤ hw − 2`.
- **Item rows:** `meta.pickupHints`, all centred.
- **Keep-out:** gap from 20 m before the ramp → landEnd (`meta.coinHunt.keepOut`).

## 6. Phone performance budget
- **Support test:** a lateral compare against at most 16 entries (binary search on t0). It costs nothing.
- **Rendering:** no-wall stretches remove barrier geometry (−2 strips over 434 m), so this course is cheaper than a fully walled one. Shoulders are 2 thin strips sharing one rumble material (+1 draw call).
- **Fall visuals:** the fall uses the existing fade overlay. No particles are required; an optional pooled "star-dust" puff costs 1 draw call.

## 7. Fallback (if Grok can't implement it yet)
- **Walled version (GREEN):** ignore `noWall`. The track builds fully walled with the normal 5 m off-road band. Clearances are already validated with the 5 m band everywhere, so nothing overlaps.
- **Partial:** if barriers can be skipped but fall physics isn't ready, keep an **invisible** collider at hw + shoulderM + 0.6 m on open sides, so the ribbon reads as wall-less but nobody falls.

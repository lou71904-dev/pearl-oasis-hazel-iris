# Valles Canyon Split (`valles`): Grok track pack (AMBER: `branches[]`)

A Mars canyon circuit in rust and amber. The lap offers **two route choices**:

1. **The Mesa split (`va-br1`, kind `split`).** On the top straight the road forks around a mesa. The **low road** (main line) swings right and dips 3.5 m. The **high road** (rim ledge) swings left and crests 3.5 m higher. The two roads are exact mirror images, so they have the same length and the same time. The choice is about coins, traffic and items, not lap time.
2. **The dust-flat shortcut (`va-br2`, kind `shortcut`).** On the bottom straight the main road makes a deep canyon detour (T3 left, the T4 hairpin, T5 left, 273 m). A straight 166 m dust flat cuts across the mouth of the detour. Dust caps speed, so the shortcut only pays with a good line (the hard-pack rut) and a mini-turbo.

`points[]` is the **primary racing line**: the low road through the mesa plus the full T3–T4–T5 detour. The branches are separate polylines in top-level `branches[]`, mirrored under `meta.branches`. Each branch joins the main line with an exact shared point and zero heading error. The runtime work is in `EXTENSION_SPEC.md`.

This is a new layout for Grok and is not in rally-r3. It is an arc-and-straight design (radii and straights closed by bounded least squares) with curvature smoothed over 12 m, so there are no kinks.

## Course
- **Lap:** 1061.8 m (3D arc). Horizontal length is 1061.0 m. This is longer than the 860 m sketch because each alternative route needs its own ~190–270 m section, and the split merge has to finish before the start-zone blend.
- **Corners:** 10 on the main line. Min radius is **35.1 m** (T3/T5). The T4 hairpin is 159° at R 35.5 m.
- **Height range:** -8.0 to 3.5 m (high-road crest +3.5 m, canyon floor −8 m).
  - Rim at 0 m.
  - The T1–T2 descent to the canyon floor at −8 m.
  - The detour climbs to −3.5 m around T4.
  - The west climb back to the rim.
  - The low road dips to −3.5 m at the mesa.
- **Max grade:** main 6.3%, high road 5.9%, dust flat 0.0% (limit 9%).
- **Start/finish:** point 0 (t = 0). Clockwise in the top view.
- **Checkpoints:** t = 0.1414, 0.5740, 0.7244. All of them, and the start line, sit **outside both branches**:
  - va-br1 runs t 0.7621–0.9378.
  - va-br2 runs t 0.2790–0.5363.

| Corner | Name | Dir | Turn | Min R | From–to (m) | t (apex) |
|---|---|---|---|---|---|---|
| T1 | Rim drop | right | 89° | 40.7 m | 69–138 m | 0.098 |
| T2 | Canyon turn | right | 89° | 42.0 m | 148–220 m | 0.173 |
| T3 | Dust-flat left | left | 79° | 35.1 m | 301–356 m | 0.310 |
| T4 | Coprates hairpin | right | 159° | 35.5 m | 380–485 m | 0.408 |
| T5 | Dust-flat return | left | 79° | 35.1 m | 509–564 m | 0.506 |
| T6 | Floor turn | right | 89° | 42.0 m | 646–716 m | 0.642 |
| T7 | Rim climb | right | 89° | 40.7 m | 727–796 m | 0.718 |
| T8 | Mesa right | right | 33° | 59.8 m | 818–856 m | 0.789 |
| T9 | Mesa left | left | 68° | 60.2 m | 864–940 m | 0.850 |
| T10 | Mesa exit | right | 33° | 59.8 m | 948–986 m | 0.911 |

## Road width (Grok 24 m spec)
- **Main:** 24 m everywhere, including both bypassed sections. The start zone is 31 m (28 m before to 50 m after the line), with 30 m smoothstep blends. No narrow zones.
- **High road (va-br1):** 24 m throughout.
- **Dust flat (va-br2):** 20.5 m. It blends from 24 m at the fork to 20.5 m over 30 m (smoothstep), and back to 24 m at the merge.
- **Measured by section:** straights [24.0, 24.0], corners [24.0, 24.0], start core [31.0, 31.0], start blend [24.0, 30.99].

## Branches (`branches[]`)

| | va-br1 high road | va-br2 dust shortcut |
|---|---|---|
| kind / surface | split / road | shortcut / **dust** |
| fork → merge (main s) | 808.5 → 995.0 m | 296.0 → 569.0 m |
| fork → merge (t) | 0.76206 → 0.93784 | 0.27896 → 0.53631 |
| main pointIdx at fork / merge | 82 / 101 | 30 / 58 |
| branch length vs main | 186.7 m vs 186.6 m | 166.1 m vs 273.2 m |
| points (≈10 m) | 20 | 18 |
| width | 24 m | 24 → 20.5 → 24 m |
| min radius | 59.7 m | straight |
| height | crest +3.5 m (the low road dips −3.5 m, so up to 7.0 m apart) | flat −8 m (canyon floor) |
| tarmac edges split / rejoin | 54.0 m after fork / 52.5 m before merge | 54.0 / 54.0 m |
| gore (divider starts / ends) | 68.0 m / 68.5 m | 70.0 m / 70.0 m |
| AI weight | 0.5 (low road 0.5) | 0.15, only with MT ≥ orange or an item/dash boost |
| Coin Hunt coins | 5 (+5 on the low road) | 4 on the rut line (+5 round the detour) |

- **Joins:** every branch starts and ends on an exact main point, with heading error [0.0, 0.0] / [0.0, 0.0]°. Main curvature at all four joins is 0 (the joins sit on straights outside the 12 m smoothing).
  - The high road is the low-road wiggle mirrored about the fork tangent, so it is C2 at both ends.
  - The dust flat is a cubic Hermite chord with matching tangents. It is straight, with curvature about 0.
- **Dust surface:** from u = 39.5 to 127.0 m (the section where the chord centreline is off the main tarmac).
  - Dust: cap **0.4×** top speed, grip **0.7**.
  - Hard-pack rut, lat ±2.5 m: cap **0.46×**, grip **0.8**.
  - Cap drag 40 m/s² after a 0.15 s ramp, the same as R3 off-road.
  - A mini-turbo / item / dash boost **scales** the dust cap (26 · mult · capMul) instead of being cancelled. See EXTENSION_SPEC §4.

## Route times (1-D model, rally-r3 constants)
- **Acceleration:** a = max(0.6, 17.33·√(1 − v/26)).
- **Boosts:** ACCEL·mult up to 26·mult (blue 1.45×/0.55 s, orange 1.75×/0.95 s, pink 1.8×/1.3 s).
- **Corners:** every R ≥ 35 m corner is taken flat.
- **Timing:** each time runs from the fork to **100 m past the merge**, so the speed lost on dust is paid back in the time comparison.
- **Mini-turbo:** fired at dust entry on both routes, so the main route gets the same boost.

**Mesa split:** equal by construction (mirror image, length difference 0.01 m).

| entry | low road | high road | Δ |
|---|---|---|---|
| 26 m/s | 7.18 s | 7.18 s | +0.00 s |
| 22 m/s | 7.24 s | 7.24 s | +0.00 s |
| 18 m/s | 7.35 s | 7.35 s | +0.00 s |

**Dust shortcut** (Δ = shortcut − main; negative = shortcut faster):

| entry | MT | main | dust off-line | dust on rut | rut, if MT is cancelled (R3 rule) |
|---|---|---|---|---|---|
| 26 m/s | none | 14.36 s | +1.03 s | -0.02 s | -0.02 s |
| 26 m/s | blue | 14.20 s | +0.60 s | -0.32 s | +0.13 s |
| 26 m/s | orange | 13.85 s | +0.23 s | -0.54 s | +0.48 s |
| 26 m/s | pink | 13.54 s | +0.04 s | -0.62 s | +0.79 s |
| 22 m/s | none | 14.42 s | +1.03 s | -0.02 s | -0.02 s |
| 22 m/s | blue | 14.26 s | +0.60 s | -0.32 s | +0.14 s |
| 22 m/s | orange | 13.91 s | +0.24 s | -0.53 s | +0.49 s |
| 22 m/s | pink | 13.60 s | +0.04 s | -0.62 s | +0.79 s |
| 18 m/s | none | 14.53 s | +1.03 s | -0.03 s | -0.03 s |
| 18 m/s | blue | 14.37 s | +0.60 s | -0.32 s | +0.13 s |
| 18 m/s | orange | 14.02 s | +0.23 s | -0.54 s | +0.48 s |
| 18 m/s | pink | 13.71 s | +0.04 s | -0.62 s | +0.79 s |

**Reading:**
- Off-line with no boost the shortcut **loses ~1.0 s**.
- On the rut with no boost it is a **wash** (-0.02 s).
- On the rut with an orange or pink MT it **gains -0.54 / -0.62 s**.
- Entry speed barely matters, because the dust cap sets the speed.
- If the R3 rule (cancel MTs off-road) were kept, the shortcut would lose time with any MT. That is why EXTENSION_SPEC asks for the boost-scales-cap rule.
- **Fallback warning:** treating the dust as plain R3 `medium` off-road (0.5 cap, MT cancelled) gives none -0.60 s · orange -0.09 s · pink +0.22 s. That makes the shortcut a free gain without skill. If the dust surface isn't implemented, use the fallback in EXTENSION_SPEC §8 instead.

## Clearances (R4 w24 rules)
- **Main loop:** inner wall 18.09 m (R 35.1 m at 310.0 m). Leg-to-leg 19.1 m (centres 53.1 m). No over/under.
- **Branch ↔ main**, outside the gores, using the same rule (centre distance − (hwA+5) − (hwB+5) ≥ 3 m):
  - High road: 3.44 m (to the low road; 3.98 m to any other leg). Centres are 54.69 m apart at mid-mesa.
  - Dust: 3.79 m (to the detour; 7.05 m to any other leg). Centres are 47.15 m apart at mid-flat.
  - Neither branch comes back toward the main line inside its gore.
- **Branch inner wall:** high road 42.74 m (R 59.7 m). The dust flat is straight.
- **Branch ↔ branch:** 64.54 m.
- **Vertical:** neither branch passes over or under anything (0 over/under pairs). The largest |dy| near the high road is 7.0 m, side by side with no crossing, so no 8 m rule applies.

## Features
- **Branches:** 2 (1 split, 1 shortcut).
- **Coin Hunt:** 5 on the high road, 5 on the low road, 4 on the dust rut, 5 round the T3–T5 detour (main).
- **Item-row hints:** 3 (t 0.094, 0.241, 0.565).
- **Jumps:** none.

## Validation
`/workspace/artifacts/track-mesh-r4/grok-packs/valles-validation.json`: **PASS**.
- **Main loop:** schema/parallel arrays, all finite, closed loop (closing segment 10.017 m), length error 0.129% (< 1%), spacing 4.122–12.237 m (the short ones are exact join points), curvature continuous, grades ≤ 9%, widths to spec, clearances.
- **Branches:**
  - Schema, finite values, lengths within 1%.
  - Joins exact and tangent-smooth.
  - Widths ≥ 20.5 m, grades, inner wall, clearances, branch ↔ branch.
  - Checkpoints outside the branches.
  - Coins on every route.
- **Preview:** 0 near-white pixels.

## Files
- `track.json`: points, widths, banks, jumps (empty), top-level `branches[]`, and meta (mirrored `branches`, `branchRule`, `routeTimes`, `coinHunt`, corners, checkpoints).
- `EXTENSION_SPEC.md`: the `branches[]` runtime spec.
- `preview-top.png`: top view. Mars rust → amber is height. The orange-edged ribbon is the high road and hatched ochre is the dust flat. Fork/merge, gore ends, coins and checkpoints are marked.

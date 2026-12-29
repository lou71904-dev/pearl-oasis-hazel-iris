# `branches[]`: extension spec (Valles Canyon Split, AMBER)

`branches[]` adds **alternative routes** that leave the main loop at a fork and rejoin it at a merge. The main `points[]` stays the primary racing line and the source of lap progress. A runtime that ignores `branches[]` still gets a complete, valid track (see §8).

## 1. JSON (top-level `branches[]`, mirrored at `meta.branches`)

| field | type | units / range | meaning |
|---|---|---|---|
| `id` | string | | unique, e.g. `va-br1` |
| `kind` | `"split"` \| `"shortcut"` | | split = near-equal alternative; shortcut = shorter, penalised surface |
| `name` | string | | display / debug |
| `fork`, `merge` | `{t, s, pointIdx}` | t ∈ [0,1) (main 3D-arc fraction); s = main horizontal metres; pointIdx = main point shared exactly | `fork.t < merge.t` (a branch never spans the start line) |
| `fromT`, `toT` | number | = fork.t / merge.t | aliases kept from TRACK_TYPES.md |
| `points` | `[[x,y,z]]` | metres, Y up, ≈10 m spacing | branch centreline. `points[0]` == main `points[fork.pointIdx]`, `points[-1]` == main `points[merge.pointIdx]` (bit-identical) |
| `widths` | number[] | m, ≥ 20.5 (18 floor) | full road width per point |
| `banks` | number[] | degrees, + = right edge up | same sign convention as main |
| `pointU` | number[] | m from fork along the branch | monotonic, last = horizontal branch length |
| `lengthM` / `mainLengthM` | number | m (3D) | branch vs bypassed main length |
| `surface` | `"road"` \| `"dust"` \| `"offroad1..3"` | | base surface of the branch ribbon |
| `surfaceFromU`, `surfaceToU` | number | m | where the special surface applies (shortcut only) |
| `dust` | `{capMul, grip, rutLine:{latMin,latMax,capMul,grip}, miniTurboCarries, boostCapRule, slipstreamCarries, capRampS, capDragMps2}` | capMul 0–1 × top speed (26 m/s), grip 0–1 lateral friction, lat m | dust surface model (§4) |
| `aiWeight` (alias `aiPickRate`) | number | 0–1 | probability a rival takes this branch (§5) |
| `aiRequires` | string | | extra gating for shortcuts |
| `coins` | `[{u, lat, tLap}]` | m, m, t | Coin Hunt coins on the branch (§6) |
| `goreInM` / `goreOutM` | number | m from fork / before merge | divider (rock / barrier) exists only between these |
| `edgesSplitAtU` / `edgesRejoinAtUFromEnd` | number | m | where the two tarmac edges stop overlapping |
| `checkpointSafe` | bool | | true = no checkpoint and no start line between fork and merge |
| `heightAboveMainMaxM` | number | m | info |

Valles values:
- **va-br1:** split, road, 24 m, fork t 0.76206, merge t 0.93784, aiWeight 0.5.
- **va-br2:** shortcut, dust from u 39.5 to 127.0 m, cap 0.4 (rut 0.46), grip 0.7 (rut 0.8), aiWeight 0.15.

## 2. Geometry and meshing
- **Ribbons:** build each branch like the main road, with a centreline, widths and banks, the +5 m off-road band and the barrier.
- **Gore (fork to `goreInM`, and `goreOutM` to merge):**
  - The drivable surface is the **union** of the main and branch ribbons.
  - Suppress the main barrier on the branch side and the branch barrier on the main side, so the Y is open.
  - Between `edgesSplitAtU` and `goreInM` the two off-road bands overlap. That strip is off-road, with no wall.
- **Divider:** from `goreInM` to `lengthM − goreOutM`, the strip between the two roads is the normal off-road band plus a divider barrier (valles: a mesa rock wall). Put a 1.5 m crash-cushion nose at the gore tip.
- **Joins:**
  - Joins are tangent-continuous (heading error 0.000°), so you can stitch the meshes at the shared point.
  - Blend widths over the shared first/last 30 m (already done in `widths`).
  - Heights match exactly at the joins, and the slope is 0 there on valles.

## 3. Route tracking, lap progress, checkpoints, respawn
- **Route state:** each car keeps `route = "main" | branchId`.
  - Within ±20 m of a fork, project the car on the main and branch centrelines, and take the nearer one with **2 m hysteresis**.
  - **Commit** to a route once the car passes `goreInM` (or the main equivalent). After that it stays on that route until the merge.
- **Lap progress on a branch:** `t = fork.t + (u / pointU[-1]) · (merge.t − fork.t)`, where u is the projected branch arc. This is monotonic and continuous at both joins, so position ranking, wrong-way detection and the lap count work unchanged.
  - Ranking across routes uses this mapped t. The shortcut therefore shows "behind" in proportion to distance, and catches up at the merge. This is acceptable for 1–2 s.
- **Checkpoints:** all checkpoints and the start line lie outside every `[fork.t, merge.t]` (`checkpointSafe: true`), so every route counts the lap identically. Do not add checkpoints inside a branch.
- **Lateral position:** lat is measured from the active route's centreline. The off-road zone uses that route's width, plus the band.
- **Respawn** (wall-stuck or lost; no falls on valles):
  - Respawn 40 m back along the **current route**, at lat 0 and 0.6× top speed. This matches R4 `RESPAWN_RULES`, with a fade of ≈1.18 s.
  - If 40 m back is before the fork, use the main line.
  - Never respawn inside a gore: move the point to the fork − 10 m.

## 4. Surfaces (dust flat)
- **Where:** dust applies on va-br2 where `surfaceFromU ≤ u ≤ surfaceToU` and the car is inside the branch ribbon **and not** inside the main ribbon. In the gore the main tarmac wins.
- **Cap:**
  - The speed cap is `26 · capMul`: dust 0.40 (10.4 m/s), rut line (|lat| ≤ 2.5 m) 0.46 (12.0 m/s).
  - It is reached with the R3 off-road machinery: a 0.15 s cap ramp and 40 m/s² cap drag.
  - Outside the branch ribbon the normal R3 off-road shoulder/medium/deep zones apply.
- **Grip:** lateral friction only. Dust 0.70, rut 0.80. Engine, brake and boost force are unchanged (same rule as Europa ice).
- **Boosts on dust: PROPOSAL for Grok (not built in rally-r3; Drive Feel is paused).** This would be the one deliberate change from rally-r3, scoped to `surface: "dust"` branches only:
  - Mini-turbos (blue/orange/pink), item, dash and rocket boosts are **not cancelled**.
  - While a boost is active the cap becomes `26 · boostMult · capMul` (orange on the rut: 26 × 1.75 × 0.46 = 20.9 m/s), so a boost lifts the cap but never skips it.
  - Slipstream is still cancelled.
  - Boost stays engine-rev only, and drift tiers (0.55/1.15/1.85 s) and the 1.8 s cooldown are unchanged.
  - Without this rule the shortcut loses time with any MT. See the README table.
- **VFX/audio:** dust plume particles (budget in §7), a dull tyre sound, and a light camera shake of 0.02.

## 5. AI
- **Decision point:** each rival decides once, at `fork.t − 60 m`, with a seeded RNG per rival per lap.
- **Splits (`kind: split`):** take the branch with probability `aiWeight` (va-br1 0.5, so a 50/50 field).
  - Optional: bias ±0.15 toward the route with fewer cars within 40 m ahead, to spread the pack.
- **Shortcuts (`kind: shortcut`):** take the branch only if
  - a roll < `aiWeight` (0.15), **and**
  - the rival has an orange or pink MT fired within 0.4 s of reaching `surfaceFromU`, or an item/dash boost active.
  - Hard difficulty may ignore the roll (always take it when boosted). Easy never takes shortcuts.
- **Line following:** on a branch, follow the branch centreline with the same lateral-offset logic as main.
  - On dust, hold `|lat| ≤ 2.0 m` (rut line) with 80% probability. Otherwise use a random lat within ±6 m, so some rivals visibly lose time.
- **Rubber-band / catch-up:** use mapped t (§3).
- **Fallback:** if the AI can't follow polylines other than main, set every rival to main (`aiWeight` treated as 0). The race is still valid.

## 6. Coin Hunt
- **Coin lists:** each branch has its own `coins[]` with u (m from fork) and lat. World position = branch point at u + right-vector · lat. Main-line coins are in `meta.coinHunt.mainCoins` (t, lat).
- **Valles counts:**
  - High road 5, low road 5 (in mainCoins). The split is balanced.
  - Dust rut 4 (all at lat 0, the rut line).
  - Detour 5 (mainCoins).
  - Every route carries coins, so no route is coin-dead.
- **Placement rules** (same as R4):
  - Coins ≥ 2 m inside the road edge.
  - None in a gore (all coins are between goreIn and goreOut).
  - Respawn 1 lap after pickup.
- **Hunt counter:** count coins by id, not by t, because the t ranges of the high and low roads overlap.

## 7. Phone performance budgets (per branch, mid-range phone at 60 fps)
- **Mesh:** ≤ 1,500 extra road tris per branch, at a 2 m strip step and 2 tris per step, plus the off-road band and divider. Valles total ≤ 4,000 extra tris, 2 extra draw calls (sharing the main road material, with a dust material variant).
- **Route projection:** only run it within [fork.t − 0.02, merge.t + 0.02]. Use a windowed segment search over ≤ 20 points per candidate. Budget ≤ 0.03 ms per frame for 8 cars.
- **Dust particles:** ≤ 48 live (pooled, additive, no shadows). Spawn only from cars on dust within 60 m of the camera.
- **Coins:** use the existing instanced coin mesh. A branch adds no new draw calls.

## 8. Fallbacks
- **Lite (recommended if §4 isn't ready):** keep va-br1 (pure road, needs only §2/§3/§5) and **close va-br2** with a rock barrier at the dust mouth, at goreIn on both ends. The lap is unchanged, since `points[]` is the primary line.
- **Minimal:** ignore `branches[]` entirely. `points[]` is a complete, closed, validated loop with walls everywhere.
- **Do not** ship the dust flat as plain R3 `medium` off-road. That gives a 0.5 cap with MTs cancelled, which makes the shortcut a no-skill gain (none -0.60 s · orange -0.09 s · pink +0.22 s).

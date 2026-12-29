# `craters[]`: extension spec (Ceres Meteor Field lite, AMBER)

`craters[]` adds **static impact craters** on the road. A crater is a circular patch that caps speed on its floor and bumps you on its rim. It needs no new physics beyond the R3 off-road cap machinery and the existing bump. Full `ceres` (RED) will spawn the same craters at runtime from `impactZones[]`. This spec is the shared crater contract.

## 1. JSON (top-level `craters[]`, mirrored at `meta.craters`)

| field | type | units / range | meaning |
|---|---|---|---|
| `id` | string | | unique |
| `t` | number | 0–1, **authoritative** (`meta.placementConventions`) | crater centre along the lap |
| `sM` | number | m, = t × lapM | derived, for humans |
| `lat` | number | m, + = right of travel | crater centre lateral |
| `radiusM` | number | 7–9 | outer (rim) radius in the road plane |
| `floorRadiusM` | number | < radiusM (0.7 R here) | slow-floor radius |
| `depthM` | number | 0.6 | visual dip at the centre |
| `rimHeightM`, `rimWidthM` | number | 0.25, 1.2 m | visual lip |
| `floorCapMul` | number | 0.6–1 (0.85) | floor speed cap × top speed (26 m/s) |
| `rimBump` | `{speedMul, vertKickMps}` | 0.97, 1.5 | one bump per rim crossing |
| `freeLaneM`, `overEdgeM` | number | m | design info (≥ 7 m lane, ≤ 3 m past the edge) |
| `pointIdx` | int | | exact `points[]` index at t |
| `meteorGold` | `[{t, lat}]` | | 3 Coin Hunt coins on the open-lane rim |

Distance `d` from a racer to a crater is measured in the **local road frame**: `ds = (t_racer − t) · lapM` (wrapped) and `dl = lat_racer − lat`, with `d = √(ds² + dl²)`. This uses the same projection already used for lap t and off-road, so it needs no XZ geometry.

## 2. Runtime behaviour (per racer, per step)
- **Floor**, when `d ≤ floorRadiusM` and the racer is grounded:
  - The target cap is `floorCapMul`. Feed it into the existing R3 off-road cap as an extra zone: `capT = min(capT, floorCapMul)`. That gives the 0.15 s ramp and 40 m/s² drag, and the cap releases when you leave.
  - Grip is unchanged.
  - **Boosts (PROPOSAL for Grok, needs sign-off):** boosts are **not** cancelled on a crater floor (a crater is road). While boosting, the cap is skipped, as with R3 item boosts. This must not change the drift tiers (0.55/1.15/1.85 s) or the 1.8 s boost cooldown. If Grok declines, the fallback is R3 behaviour: the floor counts as an off-road zone and cancels mini-turbos and slipstream.
- **Rim**, on entering `floorRadiusM < d ≤ radiusM` from outside or from the floor:
  - The bump fires once per crossing (in and out): `speed *= 0.97`, plus a +1.5 m/s vertical kick that goes through the R3 slope/vertical block (a tiny hop).
  - Use the existing bump FX/audio (no new SFX).
  - Debounce for 0.25 s per crater.
- **Airborne:** no effect.
- **Respawn:** craters never trigger a respawn. A racer reset onto a crater (by any other rule) is moved 10 m forward.
- **Lookup:** sort craters by t. Each frame, binary-search the racer's t window ± 9 m. This is ≤ 2 candidates and costs nothing.

## 3. Surface and visuals (two options; Grok picks)
- **A, decal only (recommended first):**
  - One pooled decal quad per crater (dark floor plus amber rim ring), drawn on the road with polygon offset.
  - An optional low rim torus mesh, instanced.
  - Road geometry is unchanged, and the dip is visual only.
- **B, surface dip:**
  - `surfaceAt(t, lat)` subtracts `depthM · 0.5 · (1 + cos(π·d/floorRadiusM))` on the floor and adds the rim lip, so the ship visibly dips.
  - Road geometry is still unchanged: it is a height offset in the surface query and the ship glue only.
  - The decal from A is also used.
- **Palette:** dark umber floor, amber rim, no white.

## 4. AI
- At race start, build a static obstacle list from `craters[]`.
- For each crater within the look-ahead (≈ 1.2 s), check the rival's planned line. If it passes within `floorRadiusM + 1.5 m`, offset the target lateral toward the **free lane** (the side away from the crater centre). Cap the offset at **6 m** from the normal line, and blend it in and out over 20 m.
- Never brake for a crater, only steer.
- **Aggressive personality:** it aims for the rim (`floorRadiusM + 0 m`) when meteor gold is present, accepting the bump.
- Every crater keeps a ≥ 7 m lane, so the avoidance offset always has a target.

## 5. Coin Hunt (meteor gold)
- Each crater's 3 `meteorGold` coins sit on the open-lane rim (radius + 1 m, at −50°/0°/+50°), clamped ≥ 2 m inside the road edge.
- Coins respawn 1 lap after pickup.
- **Keep-outs:** no coins in the start zone or within 20 m of a checkpoint (the craters already respect these).

## 6. Phone performance
- **Rendering:**
  - ≤ 12 crater decals, one shared material, one `InstancedMesh`, so **+1 draw call**.
  - Optional rim mesh: instanced, ≤ 200 tris each, **+1 draw call**.
- **No rebuilds:** no road geometry rebuild and no per-frame allocation.
- **Logic:** ≤ 2 distance checks per racer per frame.

## 7. Fallback and upgrade
- **GREEN fallback:** ignore `craters[]`. The course is a complete walled loop, and the decals can be drawn as paint.
- **Upgrade to full `ceres` (RED):** `impactZones[]` spawns craters with the same fields at runtime (telegraph, then impact, then crater), up to 12 in total, including these static ones (FIFO fade applies to spawned craters only).

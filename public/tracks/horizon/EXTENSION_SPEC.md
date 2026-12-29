# `gravityWells[]` + `wellShoulders[]` + `overpass`: extension spec (Event Horizon Spiral, RED)

Two engine items: an external lateral force (the well) and a road-over-road surface pick (the bridge).

The well pull is a **new drive rule proposed for Grok's sign-off**. Speed, steering, boosts, drift tiers (0.55/1.15/1.85 s), the 1.8 s cooldown, `DRIFT_CHARGE_*` and `DRIFT_MIN_SPEED` are all unchanged: the pull only moves the ship sideways. The shoulder uses an existing off-road tier. If Grok declines the pull, use `meta.liteFallback`.

## 1. JSON
`gravityWells[]`:
| field | meaning |
|---|---|
| `id` | `eh-w1` |
| `center` | world [x, y, z] (y is visual only; distance is horizontal) |
| `radiusM`, `pullMps2`, `falloff` | 120, 4.0, `linear` (a = pull · max(0, 1 − d/radius)) |
| `t0`, `t1` | active span (0.5458–0.9089) |
| `excludeT` | `[[t0, t1], …]` no-pull spans (the bridge ± 15 m) |
| `tauS` | response time of the pull velocity (0.6 s) |

`wellShoulders[]`: `id`, `t0`, `t1`, `side` (`left`/`right`), `widthM` (strip measured in from that road edge), `surface` (an existing R3 tier name), `capMul`.

`overpass`: `upperT`/`lowerT` with exact `upperPointIdx`/`lowerPointIdx`, `upperRangeT`/`lowerRangeT` (where the strips overlap in XZ, with margin), `clearanceM`, `deckThicknessM`, `headroomM`, `rule`.

## 2. Well pull (drive step)
- **Force:** inside [t0, t1] minus excludeT: a = pullMps2 · max(0, 1 − d/radiusM) toward center (XZ), d = horizontal distance to center; only the lateral component (a·dir·right) is used.
- **Apply:** pull velocity vp (lateral, m/s): vp += (a_lat − vp/tauS)·dt, tauS = 0.6 s; each frame call the existing applyPlayerPull(right · vp · dt) (the magnet/item world-push queue); rivals get the same push.
- **No pull:** never on the bridge (excludeT = overpass upper range ± 15 m), never in the start zone, never airborne.
- **Shoulder:** eh-sh1: a 4 m core-side strip (right edge, + lat) from spiral arc 2 to the spiral end is surface offroad2 (existing R3 tier, cap 0.50, cancels mini-turbo/slipstream as R3).
- **Drift:** speed, drift tiers 0.55/1.15/1.85 s, the 1.8 s cooldown and boosts are unchanged; the pull only moves lateral position.
- **Cost:** one vector op per racer per frame.
- **Why a pull velocity, not a raw acceleration:** the existing push queue takes displacements; integrating vp with τ = 0.6 s gives the same steady drift as an acceleration (≈ a·τ m/s) but can't build up without limit, and the sim shows 28% steer authority holds any line.

## 3. AI
- **Pull:** feed-forward: add −vp (the known pull velocity) to the steering target each step (counter-steer); never brake for the well.
- **Line:** rivals choose a mid-lane line through the spiral (target lat 0…+3 m), keeping ≥ 1 m outside the core shoulder; aggressive rivals take the coin line (shoulder edge − 1 m).
- **Overpass:** rival t-projection uses the same height-aware surface pick.

## 4. Overpass surface pick
- **Rule:** surfaceAt must pick the strip whose height is nearest the ship (|y_ship − y_strip| smallest, preferring the strip at or below the ship) wherever both ranges overlap in XZ; the lap tracker keeps the hinted t (PROJECT_MAX_DT window) so it never jumps legs.
- **Where:** only where t is inside both ranges' XZ footprint (upper 0.6274–0.6914, lower 0.8496–0.9108). Everywhere else the existing projection is unchanged.
- **Separation:** 11.14 m between centrelines; deck 1.2 m; headroom 9.94 m.
- **Under-bridge collision:** the deck underside is visual; the ship never reaches it (headroom > any jump, and the track has no jumps).
- **Checkpoints:** none inside either range.
- **Check first:** if Grok's loader already projects in XZ only, this item is needed even for the lite pack.

## 5. Coins
4 orbit rings × 6 coins on the inside line (1 m outside the core shoulder, the high-pull side); jackpot coin (value 5) 2 m from the inside edge at the spiral bottom, inside the shoulder strip. Keep-out: no coins in the start zone or within 20 m of a checkpoint.

## 6. Phone performance
- **Pull:** one vector op per racer per frame, no allocations.
- **Well visual:** one additive accretion-disc mesh (amber/magenta, no white) plus the sky: +1 draw call.
- **Bridge:** 2 extra strips (deck sides) in the current road material; the deck is part of the road mesh.
- **Shoulder:** a second road material on the strip (+1 draw call), the same as other off-road tiers.

## 7. Fallback
- **horizon-lite (GREEN-ish):** ignore `gravityWells`/`wellShoulders`; the well is visual only. The overpass still needs §4 if the loader projects in XZ only.
- **Plain:** points/widths/banks as shipped (the bridge still needs §4).

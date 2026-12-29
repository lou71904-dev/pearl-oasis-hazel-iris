# `trafficLanes[]` moving traffic: extension spec (Hyperlane Rush, RED)

Traffic vehicles drive in fixed lanes in the race direction. They are pure lane-followers (no physics), recycled around the race pack, and they bump racers on contact. **No drive rule changes are required.** The one drive-rule idea (drafting traffic, §6) is a **PROPOSAL for Grok only**; drift tiers (0.55/1.15/1.85 s) and the 1.8 s boost cooldown are unchanged either way.

## 1. JSON (top level, mirrored in `meta`)
`trafficLanes[]`:
| field | meaning |
|---|---|
| `id` | lane id; vehicles are `<lane>-v<n>` |
| `t0`, `t1` | lane span (t authoritative; `t0M`/`t1M` = t × lapM) |
| `lat` | lane centre, metres, + = right of travel |
| `dir` | 1 = race direction (only value used) |
| `speedMps` | cruise speed |
| `count` | vehicles in this lane |
| `kind` | `hauler` / `shuttle` (mesh) |
| `lenM`, `widthM` | collision box (road frame) |
| `seed` | RNG seed |

`trafficRules`: every constant below (`maxVehicles` 10, fades, distances, hit values).

## 2. RNG
Same `mulberry32` as ceres: `rnd = mulberry32(lane.seed >>> 0)`, **one stream per lane for the whole race**. Draws are used in this order: one per vehicle at init, then one per respawn. Reference (first 5 draws):
- hl-l1: [0.067604775, 0.376964683, 0.637980072, 0.272895529, 0.55542499]
- hl-l2: [0.878955597, 0.953289611, 0.013595502, 0.13469852, 0.579953022]
- hl-l3: [0.710012416, 0.039694494, 0.489297709, 0.187811589, 0.563936592]

## 3. Vehicle lifecycle (host-authoritative)
- **Init (GO):** at GO each lane places `count` vehicles: sM = a + (i + 0.2 + 0.6·u)/count · (t1·lapM − 20 − a), a = 110 m; then each vehicle (lane order, then i) is pushed +20 m while it is < 25 m from a same-lane vehicle or completes a 3-abreast.
- **Move:** lane-follow: sM += v·dt at constant lat (no physics); v = lane speed, matched to the vehicle ahead in the same lane if < 25 m; 3-abreast guard (below).
- **Abreast guard:** never all 3 lanes occupied side by side: occupied interval = sM ± (lenM/2 + 4 m); if a step would complete a 3-abreast, that vehicle matches the slowest vehicle within 20 m (hold if still blocked; 0 holds in the sim). Guarantees a ≥ 9 m free gap.
- **Recycle:** when sM ≥ t1·lapM, or the vehicle is ≥ 40 m behind the LAST racer (race distance): warp-out fade 0.5 s.
- **Respawn:** after the fade: race distance = leader + 60…120 m (u from the lane stream); if outside [t0, t1−10 m] move to the next t0; reject if < 30 m from any racer (physical, any lap), < 25 m from a same-lane vehicle, or completing a 3-abreast → push +20 m, ≤ 6 tries, else wait 0.25 s.
- **Warp-in:** 0.5 s neon warp-in (scale/alpha 0→1), no collision while fading.
- **Start zone:** lanes end at t1 = 0.95 and start at t0 = 0.07, so no traffic ever enters the start zone (−28…+50 m), on any lap.
- **Netcode:** host-authoritative: host broadcasts spawn events {id, sM, raceTime}; clients advance vehicles locally (pure t-advance), optional 5 Hz {id, sM, v} correction.
- Race distance = lap × lapM + sM, for racers and vehicles alike.

## 4. Collision
- racer box (±1.168 lat, ±1.179 long, R3 contact box) vs vehicle box (lenM × widthM) in the road frame: existing bump FX + slowPlayer(0.6, 0) (speed × 0.6), 0.6 m lateral push away from the lane centre, 0.5 s immunity per vehicle; no spin, no reset; traffic never changes.
- Uses the R3 shared contact box (`CONTACT_HALF_LAT` 1.168, `CONTACT_HALF_LONG` 1.179) and the existing `slowPlayer(mul, lockSec)`; no new physics. Cost ≈ 0.26 s per hit.
- Rivals use the same rule.

## 5. AI (moving-obstacle query)
- Each AI step, for every live vehicle (not fading): with `d` = gap along the road and `rel` = rival speed − vehicle speed, the vehicle blocks if `−(lenM/2 + 1.18) < d < max(0, rel)·1.5 + lenM/2 + 1.18`. Its blocked lateral band is `lat ± (widthM/2 + 1.17 + 0.4)`.
- If the rival's current or target lat is blocked, move the target to the nearest free lat (lane gaps at about ±3.5 m or the road edges, |lat| ≤ hw − 1.4), lateral rate ≤ 6 m/s. **Never brake for traffic.**
- Sim result: 8 hits in 40 racer-laps (vs 357 without the rule).

## 6. PROPOSAL for Grok (drive rule, needs sign-off): drafting traffic
- **Today (R3):** slipstream needs 1.0 s aligned 0.8–6 m behind a racer (pop 0.55 s × 1.25). At 26 vs 12 m/s you close 14 m/s, so traffic can never charge it, and traffic is not a slipstream source anyway.
- **Proposal:** traffic vehicles count as slipstream sources with a longer wake: 0.8–18 m behind, |dlat| < widthM/2, charge 0.35 s, then the **same** pop (0.55 s × 1.25, engine rev only, through the existing `startBoost` path). Off-road still cancels it, as R3.
- **Unchanged:** drift tiers 0.55/1.15/1.85 s, the 1.8 s cooldown, `DRIFT_CHARGE_*`, `DRIFT_MIN_SPEED`, and the player-vs-rival slipstream values.
- **If Grok declines:** traffic is simply not a slipstream source; nothing else changes.

## 7. Coins
- `meta.coinHunt.coins`: 24 static coins in 3 weaving trails between the lanes (no coin in a vehicle's lane band, except the mid-trail crossing of the shuttle lane at lat 0).

## 8. Phone performance (≈ 2 extra draw calls)
Haulers `InstancedMesh` (1) + shuttles `InstancedMesh` (1); ≤ 10 instances; lane lines in the road texture; warp-in uses the instance colour/scale (no extra pass); per frame: ≤ 10 sM advances + ≤ 10 box tests per racer.

## 9. Fallback
- **AMBER (hyperlane-lite):** ignore `trafficLanes[]`, load `meta.liteFallback.obstacles` (10 cargo pods, `obstacles[]` {t, lat, radiusM}).
- **GREEN:** ignore all extension fields; the course is a complete walled loop.

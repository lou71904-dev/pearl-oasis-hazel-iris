# `impactZones[]` asteroid shower: extension spec (Ceres Meteor Shower, RED)

Builds on the **`craters[]` contract in `ceres-lite/EXTENSION_SPEC.md`** (crater fields, floor/rim behaviour, road-frame distance, AI obstacle list, decals). Everything there applies unchanged to static and spawned craters, including the **crater-floor boost rule, which is still a PROPOSAL for Grok** (boosts not cancelled on a crater floor; must not change the drift tiers 0.55/1.15/1.85 s or the 1.8 s cooldown; fallback = R3 off-road behaviour). New here: the seeded spawner, telegraphs, direct hits and meteor gold on fresh craters.

## 1. JSON
Top level (mirrored in `meta`): `craters[]` (4 static, `static: true`), `impactZones[]`, `impactKeepOut`, `impactLimits`. `meta.impactRule` repeats this spec in short; `meta.impactPreview` is the reference output.

`impactZones[]`:
| field | meaning |
|---|---|
| `id` | zone id; spawned crater ids are `<zone>-L<lap>-<n>` |
| `t0`, `t1` | zone span (t authoritative; sM = t × lapM) |
| `latMin`, `latMax` | lateral bound for crater centres (clamped further, §3) |
| `ratePerLap` | impacts planned per lap |
| `radiusM` | crater radius (floor 0.7 R, other fields as ceres-lite) |
| `telegraphS` | telegraph duration |
| `persist` | true: the crater stays until the leader next enters the zone |
| `seed` | RNG seed |
| `skipLaps` | optional; leader laps with no impacts in this zone (ce-iz1: `[1]`, lap-1 grace) |

`impactKeepOut`: `{"startZoneM": [-28, 50], "plusRadius": true, "rampHoleLanding": true, "checkpointM": 20.0, "checkpointPlusRadius": true}`
`impactLimits`: `{"maxActiveTelegraphs": 3, "maxCraters": 12, "maxStatic": 4, "maxSpawned": 8, "pool": true, "craterFade": "per-zone refresh at leader zone entry + safety FIFO (spawned only; static never fade)", "fadeS": 0.6}`

## 2. RNG (must match bit for bit)
```js
function mulberry32(a) { return function() {
  a |= 0; a = a + 0x6D2B79F5 | 0;
  let t = Math.imul(a ^ a >>> 15, 1 | a);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rnd = mulberry32((zone.seed ^ lap) >>> 0);   // lap = leader's lap, 1-based; one stream per zone per lap
```
Reference, lap 1, first 5 draws:
- ce-iz1: [0.745771989, 0.80954801, 0.732965268, 0.032083448, 0.408351232]
- ce-iz2: [0.66152497, 0.173730045, 0.14695339, 0.026968186, 0.187761414]
- ce-iz3: [0.324049333, 0.861423671, 0.702392585, 0.693779201, 0.708362066]

## 3. Planning (host/authority; deterministic, so clients can also replay it)
**Zone entry** = the race leader reaching `t0·lapM − 60 m`. If the leader's lap is in the zone's `skipLaps`, nothing is planned (ce-iz1 skips lap 1: lap-1 grace while the field is bunched; iz2/iz3 run as normal). Streams are per (zone, lap), so skipping changes no other draw. Otherwise, at entry:
1. The zone's spawned craters from the previous lap fade out (0.6 s).
2. For `n = 1…ratePerLap`, up to **8 tries**, each try draws **exactly 5** numbers `u0…u4`:
   - `t = t0 + u0·(t1 − t0)`; `hw` = local half-width at t; `side = u1 ≥ 0.5 ? +1 : −1`
   - `|lat| = lo + u2·(hi − lo)`, `lo = max(0, R + 7 − hw)`, `hi = min(|latMax or latMin|, hw + 3 − R)`; if `hi < lo` reject
   - `jitter = 0.85 + 0.3·u3`; `gold = 3 + floor(3·u4)`
   - **Reject** if: inside start zone ± R; within 20 m + R of a checkpoint; rim gap < 6 m to any alive or already-planned crater; free lane < 7 m anywhere along the crater with all alive + planned craters.
   - First accepted try wins; if all 8 fail, that impact is skipped this lap.
3. Sort the zone's planned impacts by t.

Validating against alive + all planned craters is a superset of any real state, so the 7 m lane holds at every moment. Python reference: `build_ceres.py` (`plan_zone`); its output for laps 1–6 is `meta.impactPreview` (Grok's port must reproduce t/lat/R exactly).

## 4. Telegraph → impact
- **Start:** when the leader reaches `sM − telegraphS × 26 × jitter`. (A 4th concurrent telegraph waits for a free slot; never happened in the sim, max 3.)
- **Visual:** shadow decal quad grows 0.2 → 1.0 × R over telegraphS, pulsing amber ring (2 Hz), rising whistle SFX. Rock (one shared `InstancedMesh`) visible falling for the last 0.35 s. Palette amber/orange, no white.
- **Impact** (`telegraphS` after start):
  - Every **grounded** racer with road-frame `d ≤ R` is hit: existing `slowPlayer(0.45, 1.0)` (speed × 0.45, 1.0 s steer lock, same spin FX as an item hit). No reset, no respawn. Airborne racers are safe.
  - Short camera shake within 25 m, orange flash, dust burst (pooled particles).
  - The crater (ceres-lite fields; floor 0.7 R, depth 0.6, rim 0.25/1.2, cap 0.85, rim bump 0.97/1.5) appears at once and joins the crater lookup.
  - **Safety FIFO:** if spawned craters would exceed 8, the oldest spawned fades first (static never fade). With 3+2+2 this never triggers.
- Direct hit costs ≈ 0.41 s; crater floor R8 ≈ 0.145 s.

## 5. Meteor gold
- On impact, `gold` coins (3–5) on the **open-lane** rim (radius + 1 m, evenly at −60°…+60° around the side facing the free lane), clamped ≥ 2 m inside the road edge.
- Never inside an active telegraph (R + 1 m); a coin that would be is not spawned (sim: 0 cases). Coins vanish when their crater fades.

## 6. AI
- Each step, read the active telegraph list. Predict the rival's position at the impact time; if within **R + 2 m**, steer laterally away (target offset ≤ 6 m, blended over 20 m). **Never brake** for a telegraph.
- Spawned craters join the per-lap obstacle list on impact and leave it on fade (ceres-lite crater avoidance).
- Aggressive personality may go for meteor gold once the crater lands.

## 7. Determinism & netcode
- Input is only (seed, leader lap, leader progress). Hosts broadcast nothing beyond the leader's progress already synced; clients re-run the planner. Optionally the host sends `{id, t, lat}` per impact as a check.
- Hit tests run on each client for its own racer (as item hits).

## 8. Phone performance (≈ 6 extra draw calls)
crater decals (instanced, 1) · rim mesh (instanced, 1) · telegraph shadows (instanced, 1) · telegraph rings (instanced, 1) · falling rocks (`InstancedMesh`, 1) · impact dust (pooled particles, 1). Max 3 telegraphs, 12 craters, 8 rocks; no allocation per frame, no road rebuild.

## 9. Fallback
- **AMBER:** `ceres-lite` (same course, static craters only).
- **GREEN:** ignore all extension fields; the course is a complete walled loop.

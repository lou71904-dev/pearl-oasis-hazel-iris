# Europa Glacier Drift: EXTENSION_SPEC (`gripZones[]`), AMBER

This spec covers what Grok needs to add so `europa` plays as designed. Without it, the track still loads and drives at full grip (see Fallback).

## 1. JSON
Top-level optional key `gripZones` (mirrored at `meta.gripZones`):
```json
{ "id": "eu-g2", "t0": 0.41643, "t1": 0.47780, "latMin": 2, "latMax": 12, "grip": 0.45, "kind": "blackice", "blendM": 10, "fromM": 368.5, "toM": 423.0 }
```
| field | type | unit | range / meaning |
|---|---|---|---|
| `id` | string | – | unique per track |
| `t0`, `t1` | number | lap fraction (same parameter as `meta.pointT`) | 0 ≤ t0 < t1 ≤ 1. A zone that wraps past t = 1 is split into two entries. |
| `latMin`, `latMax` | number, optional | metres from the centreline, **+ = right of the driving direction** | −halfWidth … +halfWidth. If omitted, the zone covers the full width. |
| `grip` | number | multiplier on lateral friction | **0.40 – 0.80** (1.0 = normal road) |
| `kind` | enum | – | `ice` \| `blackice` \| `slush`. Used for road tint and audio only. |
| `blendM` | number | metres along the lap | default 10. Linear 1.0 → grip inside each end of the zone. |
| `fromM`, `toM` | number | horizontal metres from the start line | informational (authoring), same span as t0/t1 |

`meta.gripRule = { minGripRunUp: 0.8, fromM: -20, toLip: true }`: **grip must be ≥ 0.8 from 20 m before every `jumps[]` ramp start to its lip.** The loader should clamp to 0.8 there even if a zone overlaps (none does on Europa).

## 2. Runtime behaviour Grok must implement
- **Lookup (per racer, per frame):** `grip = min over zones z containing (t, lat) of 1 − (1 − z.grip) · f`, where `f = clamp(min((s − s0)/blendM, (s1 − s)/blendM), 0, 1)` with s in metres along the lap. Lateral containment is a hard edge, so the black-ice strips have crisp inside-line borders. Return 1.0 outside all zones.
- **Apply (one multiply):** scale **only the lateral (sideways) friction / grip force** in the drive step: `lateralGrip *= grip`.
- **Locked and untouched:** throttle, braking, top speed, boost, gravity (30), the drift tiers 0.55/1.15/1.85 s, the 1.8 s cooldown, `DRIFT_CHARGE_*` and `DRIFT_MIN_SPEED`. Ice changes grip, **not** tiers.
- **Mini-turbo:** drift charge timing is unchanged on ice. Players simply slide wider while charging.
- **Airborne:** no grip is applied in the air, and the value at touchdown is used on landing. All landings on Europa are grip 1.0.
- **Visual:** road tint per `kind`. Ice is cyan (#5fe3ef family), black ice is a dark teal glaze (#0e3e54), slush is teal-grey (#5fa8a0). Never white.
- **Audio (optional):** a skid-tone variant in zones. No new boost or whoosh one-shots.

## 3. AI
- **Speed:** the target corner speed at the look-ahead point is multiplied by √grip (lateral-limit physics), and turn-in starts about 10% earlier in zones.
- **Line choice:** rivals avoid `latMin`/`latMax` strips (offset their line to the other side of the lane) unless their personality is `aggressive`.
- **Kickers:** hold ≥ `minSafeSpeed` (18.7 m/s) + margin from ramp start to lip, as on the R4 gaps. There's no hole here, so a rival that comes in slow just lands on the knuckle.

## 4. Coin Hunt, items, respawn
- **Coin Hunt:**
  - Safe-line coin rows on the ice sweepers.
  - Risk coins in the middle of each black-ice strip (`meta.coinHunt.riskCoins`).
  - Spawns are excluded from `meta.coinHunt.keepOut` (20 m before the ramp → lip).
- **Item rows:** `meta.pickupHints`, none inside a grip zone's run-up keep-out.
- **Respawn:** unchanged (there are no holes). Spin-outs on ice use the normal recovery.

## 5. Phone performance budget
- **Lookup:** at most 8 zones per track, using binary search on t0 then a scan of ≤ 2 overlaps. That's under 0.01 ms per racer, about 9 lookups per frame.
- **Rendering:** zones tint the existing road strip through a per-vertex attribute or a second material on the zone sub-strips (+1 draw call). No transparency stacking and no extra textures beyond one shared 256×256 ice-sheen tile.

## 6. Fallback (if Grok can't implement it yet)
- **Without grip:** ignore `gripZones`. The track is a valid GREEN track with two kickers (`jumps[]` with `hole: false`). Optionally tint the zones as décor only, so the ice still reads visually.
- **Without length-0 jumps:** if Grok's loader only knows hole jumps, treat `length: 0` as no hole. The road surface is continuous through the knuckle in `points`.

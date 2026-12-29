# `boostPads[]`: extension spec (Tranquility Boost City, AMBER)

Boost pads are road-surface triggers that fire an **existing** boost path. They add no new physics: the pad simply calls the mini-turbo T1 (blue) code that a drift release already uses.

## 1. JSON (top-level `boostPads[]`, mirrored at `meta.boostPads`)

| field | type | units / range | meaning |
|---|---|---|---|
| `id` | string | | unique, e.g. `tq-b1` |
| `t` | number | 0–1 (`meta.pointT` parameterisation) | pad start (front edge) |
| `t1` | number | > t | pad end (= t + lenM along the lap) |
| `lat` | number | m, + = right of travel; \|lat\| + widthM/2 ≤ hw − 1.5 | pad centre lateral |
| `lenM` | number | 3–10 (tranquility: 6) | length along the road |
| `widthM` | number | 3–8 (tranq: 5) | lateral width |
| `boost` | enum | `"miniTurboT1"` (only value for now) | which existing impulse to call |
| `kind` | `"exit"` \| `"apexRisk"` | | informational (AI, art) |
| `corner` | string | | the corner it belongs to |
| `sM`, `pointIdx` | number | m / int | horizontal metres and the exact `points[]` index at `t` |
| `edgeInsetM`, `toNextCornerM` | number | m | design info (pad-to-edge, pad end to next corner entry) |

`meta.padRule` holds the runtime rule below. `meta.padGain` holds the measured time gain per pad.

## 2. Trigger (per racer, per physics step)
- **Fire when all of these hold:**
  - `t ∈ [pad.t, pad.t1]` (the racer's projected lap t, the same projection used for laps and off-road).
  - `|lat − pad.lat| < widthM / 2` (hull centre).
  - The racer is grounded (no trigger in the air).
  - The racer's pad cooldown is 0.
- **Effect:** call the existing **mini-turbo T1** start. That is the blue tier: `boostMultActive = 1.45`, `boostTimer = 0.55 s`, with the same speed punch (ACCEL·mult) and clamp as a drift release.
  - **No new audio.** `sfxBoost` and `sfxMiniTurbo` stay empty, and only the engine rev rises. The existing BOOST badge and FOV kick are fine.
  - Drift charge, drift tiers (0.55/1.15/1.85 s) and the 1.8 s manual-boost cooldown are **not** touched. A pad does not consume or start the manual-boost cooldown.
- **Stacking:**
  - If a stronger boost is already active (orange, pink, item, dash), the pad does nothing.
  - If a blue or no boost is active, restart the T1 timer at 0.55 s.
- **Cooldown:** a per-racer pad cooldown of **0.5 s** stops the same pad double-firing over its 6 m (≈ 0.2 s at 26 m/s).
- **Off-road rule:** unchanged, and pads are always on the road.
- **Lookup:** sort pads by t. Each frame, binary-search the racer's t, then check ≤ 1 candidate pad. This is O(log n) and costs nothing.

## 3. Layout rules (checked by the build)
- **Exit pads** start 10 m after a corner exit, on the track-out side (lat −4 after a right turn, +4 after a left).
- **Boost room:** every exit pad ends ≥ 20 m before the next corner entry. The 0.55 s boost covers ≈ 18 m, so racers are back to 26 m/s before the next R 22 corner.
- **Placement:** no pad in the start zone (−28…+50 m). Pads keep ≥ 1.5 m from the road edge (Tranquility min is 2.25 m, the T4 risk pad).
- **Exact points:** each pad has an exact point at `t` (`pointIdx`).

## 4. AI
- On **70%** of corners (seeded per rival per lap), the rival overrides its exit target lateral to `pad.lat ± 1.5 m` from the corner exit to `pad.t1`. Otherwise it uses its normal line.
- **Risk pad** (`kind: apexRisk`): only the aggressive personality targets it (50%). Others keep ≥ 3 m away from the inner wall as today.
- Rivals receive the same T1 impulse through the same call, with no AI-only boost.

## 5. Coin Hunt
- `meta.coinHunt.padLeadRows`: 8 rows of 4 coins (t, lat) leading into each exit pad, at the pad lat, over the 18 m before the pad.
- `meta.coinHunt.plazas`: 4 rooftop-plaza clusters (3 coins each, centred on the given t and lat ±7.25 m and spaced 4 m along the lap), on the outside of T2, T4, T6 and T8.
- No coins sit on a pad itself, so a pickup sound never masks the engine rev.

## 6. Art and phone performance
- **Pads:** one `InstancedMesh` (9 instances) with a quad and an emissive strip in magenta, with the risk pad in amber. Chevrons are animated with a UV scroll in the shader, and there are no lights. **+1 draw call.**
- **Dome tunnels:** décor arches every 8 m (`meta.decorHints.domeTunnels`), instanced, ≤ 30 arches, 8 m clear height, no collision. **+1 draw call.**
- **City blocks:** instanced low boxes 2.4–4 m tall beyond the off-road band, like the current décor packs. **+1 draw call.**
- **Total:** about 3 extra draw calls, ≤ 2k extra tris, zero per-frame allocations.

## 7. Fallback
- **GREEN fallback:** ignore `boostPads[]`. The course is a complete walled loop (`points`, `widths`, `banks`), and the pads become paint only (draw them, no trigger). Lap times rise by ≈ 1.4 s for a racer who would have hit every pad.

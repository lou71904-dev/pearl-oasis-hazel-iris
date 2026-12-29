# Drive Feel — Rivals v1 (+ pink Ultra MT, off-road, slipstream, rocket start)

LOCAL ONLY. Nothing here was deployed or pushed.
MK-bar v2 constants are unchanged (MAX_SPEED 26, ACCEL 20, BRAKE 28, COAST_DRAG 5, STEER_RATE 3.4,
LATERAL_MAX 1.08, LATERAL_SPRING 1.25, BOOST 1.75×/0.95 s/1.8 s cd, blue/orange drift + MT, rubber, chase cam).
Boost audio is still engine-rev only (`Sfx.setEngine`); nothing calls `sfxBoost` / `sfxMiniTurbo`.
Input hardening (tabIndex, pointerdown focus, document-capture keydown/keyup, blur clear) is untouched.

## Old vs new rival AI

**Old:** `aiRacerGroups` got a fixed `tOff` (0.11 + i·0.12) and `side` (±1). Every frame each rival
was placed at `tParam_player + tOff` at lateral `±2.35`. They weren't racing at all: they were locked
to the player's progress (their speed was exactly the player's), never passed or fell behind, sat
outside LATERAL_MAX (±2.35 is past the ~2.03 road edge), and had no collisions, boosts or position.

**New (`src/game/spikeRivals.ts`, `createRivalField`):** each rival has its own unwrapped spline
progress (laps), speed, lateral (bounded ±LATERAL_MAX), skill, top-speed roll, drift charge and
boost timer/cooldown. Per frame:

1. **Racing line:** it compares the tangent at the rival with the tangent 9 m ahead to get a signed
   turn angle, then aims for the inside (`−turn·2.4·LATERAL_MAX`, capped at 0.82·LATERAL_MAX). On
   straights it drifts back to a personal lane bias.
2. **Avoidance:** it steers laterally away from rivals and the player that are within 4 m / 0.95 lateral,
   and matches the blocker's speed when boxed in.
3. **Speed:** target = `MAX_SPEED × topMul × rubberBand × cornerSlow`, reached with 0.92 × ACCEL.
4. **Drift / MT:** it uses the player's rules. It drifts into turns (lookahead turn > 0.32/skill rad,
   speed ≥ DRIFT_MIN_SPEED) with DRIFT_SPEED_DRAG, releases when the turn falls below 0.14 rad, and gets
   the blue, orange or pink MT through its own boost path.
5. **Straight-line boost:** on straights (turn < 0.12 rad) it has a 0.2·skill chance per second
   (×1.6 when behind, 0 when leading big). It uses the player's BOOST_MULT and DURATION, with cooldown =
   BOOST_COOLDOWN + 2.2–4.5 s extra. This is visual only: an additive orange glow and stretch, with no audio.
6. **Contacts:** rival↔rival and rival↔player overlap boxes (1.7 m × 0.6 lateral) give a lateral kick
   plus speed loss. Player contact goes through the player's bump feel: `bumpAmt` camera shake
   (0.7 × BUMP_PUNCH), `lastBumpAt`/BUMP_COOLDOWN, `Sfx.sfxBump()`, and a clamp to ±LATERAL_MAX·1.12.
7. **Items:** Item Juice's `spikeItems.ts` (aiItems: true) handles rival item use. Item hits on
   rivals now call `rivalField.hitRival(i)` (speed ×0.35, lateral kick, cancels boost/drift).
   `onRivalPickup` / `notifyRivalPickup` is the hook for rival box pickups, which no caller uses yet.
8. **Race start:** rivals hold on the grid (7 slots, 3.4 m apart, alternating ±0.62, fastest at the
   back) until spikeTrack's countdown hits GO. `spikeTrack.restartRace` moves them back to the grid (`reset()`).

## Position

- `rivalField.playerPosition()` gives the player's position from the field's own unwrapped player
  progress. spikeItems `getPlace` already uses it.
- `rivalField.getRacePositions(playerLap, playerT, lapBase = 1)` returns
  `{ position, total, order[] }` from (lap, t). Track Mesh can wire it with `spikeTrack.lap.lap` and t.
- The spike3d handle exposes `rivals` (the RivalField). No HUD element was added. spikeHud/spikeRace
  own the POS plate.

## Knobs (`RIVAL_KNOBS` in spikeRivals.ts)

| Knob | Value | Notes |
|---|---|---|
| GRID_GAP_M / GRID_LATERAL | 3.4 / 0.62 | grid |
| TOP_SPEED_MUL_MIN..MAX | 1.00..1.06 × MAX_SPEED | spread evenly per rival + jitter. Corner, drift and contact losses bring real pace just under the player's |
| SKILL_MIN..MAX | 0.78..1.0 | line response, drift entry, boost frequency |
| ACCEL_MUL | 0.92 | × ACCEL |
| CORNER_SLOW | 0.05 | max loss in tight turns × (1 − skill/2) |
| LINE_LOOKAHEAD_M / LINE_GAIN / LINE_MAX_FRAC | 9 / 2.4 / 0.82 | racing line |
| LANE_BIAS_FRAC / LAT_RESPONSE | 0.28 / 2.6 | |
| DRIFT_ENTER_TURN / DRIFT_EXIT_TURN | 0.32 / 0.14 rad | |
| RB_AHEAD_START/FULL/MUL | 15 m / 70 m / 0.95 | |
| RB_BEHIND_START/FULL/MUL | 12 m / 90 m / 1.10 | |
| RB_RATE | 0.6 /s | multiplier smoothing, so there are no visible surges |
| BOOST_STRAIGHT_MAX_TURN / BOOST_CHANCE_PER_S | 0.12 / 0.2 | |
| BOOST_EXTRA_COOLDOWN_MIN..MAX | 2.2..4.5 s | |
| AVOID_LONG_M / AVOID_LAT / AVOID_PUSH / BLOCK_SPEED_MATCH | 4 / 0.95 / 0.55 / 0.6 | |
| HIT_LONG_M / HIT_LAT / HIT_COOLDOWN | 1.7 / 0.6 / 0.45 s | |
| HIT_LAT_KICK / HIT_PLAYER_NUDGE | 1.6 u/s / 0.22 | |
| HIT_SPEED_MUL_BEHIND / FRONT | 0.90 / 0.97 | the rear car loses more |
| HIT_BUMP_PUNCH_FRAC / KICK_DECAY | 0.7 / 6.5 | |
| ITEM_HIT_SPEED_MUL / ITEM_HIT_LAT_KICK | 0.35 / 1.4 | |
| SLIP_MIN_M..SLIP_MAX_M / SLIP_LAT | 0.8..6 m / 0.5 | slipstream window |
| SLIP_MIN_SPEED_FRAC / SLIP_CHARGE_S / SLIP_ACTIVE_S / SLIP_DECAY | 0.6 / 1.0 s / 0.25 s / 2 | |
| SLIP_POP_DURATION / SLIP_POP_MULT | 0.55 s / 1.25× | through `startBoost`, badge "SLIPSTREAM" |

### Rubber-band curve (gap = rival − player, m; smoothstep between the points)

| gap | −90 | −60 | −40 | −20 | −12…+15 | +30 | +45 | +70 |
|---|---|---|---|---|---|---|---|---|
| mul | 1.100 | 1.067 | 1.029 | 1.003 | 1.000 | 0.991 | 0.972 | 0.950 |

The track is only about 104 m around, so 3 laps take about 11–13 s. Headless sim results over 3 laps
(`/workspace/artifacts/drive-feel/sim/sweep.mjs`):

| Player strategy | Finish position |
|---|---|
| coast (off the throttle 1 s in 3) | P8 |
| hold W only, weaving | P7 |
| hold W + a boost every 5 s | P1 |
| boost on cooldown | P1 (about 0.3 lap ahead) |

## Slipstream

The player drafts when a rival is 0.8–6 m ahead, the lateral gap is under 0.5, and player speed is at
least 0.6·MAX_SPEED. After 1.0 s aligned, `update()` returns `slipstreamReady`. spike3d then calls
`startBoost(0.55, 1.25, "SLIPSTREAM")`, which is the existing boost path with engine rev only.
`rivalField.slipstreamActive` (charge ≥ 0.25 s) is passed to `speedFx.update` for speed lines.

## Rocket start (`spikeFeelExtras.ts`, wired to spikeTrack's countdown)

`createRocketStart()` + `createCountdownAdapter()` (LapTracker → CountdownState).

- Accel first pressed with ≤ 0.55 s left: rocket boost 0.8 s at 1.45×, badge "ROCKET START" (speed is
  set to ≥ 3 so startBoost accepts it).
- Accel held since > 1.35 s left: 0.7 s stall (accel ignored).
- Anything in between gives a normal start. A restart countdown re-arms it.

## Pink Ultra Mini-Turbo (third tier, built)

- DRIFT_CHARGE_PINK 1.85 s (orange is 1.15)
- DRIFT_MT_PINK 1.3 s at DRIFT_MT_MULT_PINK 1.8× (orange is 0.95 s at 1.75×)
- badge "ULTRA MINI-TURBO"

It uses the same `startBoost` path. The pink check runs first, so blue and orange branches and values
are unchanged. Exhaust FX gets tier 4 = `PAL_PINK` (spark #ff5fd2) for charge sparks, the tier-up
burst and MT tint; blue and orange sparks were already there. The HUD pip shows "MT ✦" in pink.
speedFx treats the pink MT like MINI-TURBO. Rivals use the pink tier too.

## Off-road slowdown (built; dormant for now)

`offroadDistance(pos)` = `max(0, |trackEdgeInfo(pos).lateral| − halfWidth)`. It uses Track Mesh's
shared edge from spikeTrack.ts; spike3d calls `configureTrackEdge(trackCurve, TRACK_RADIUS·3)`, so
halfWidth ≈ 2.03. `applyOffroad(speed, dist, dt, boosting, MAX_SPEED)`:

- severity = dist / 0.15 (RAMP; was 0.4)
- cap = MAX_SPEED × (1 − 0.45·sev), which is 0.55× at full off-road
- above the cap, extra drag = 40·sev u/s² (was 14)
- boosts and MTs ignore it

A fallback `createOffroadDistance(curve, halfWidth)` is also exported. Measured values are in the step section below.
**Superseded:** v1 had the player clamped to ±1.21, so off-road was dormant. The steering limit is now
±2.3 (see below), so off-road triggers.

## Bump / wall audit

- There is no tunneling. The final clamp to ±1.2096 runs every frame after all lateral changes (the
  rival nudge is clamped too). Even at dt = 0.05 the per-frame step is about 0.17.
- There are no stuck states. On bump, lateral ×0.78 (to about 0.84) pulls it off the wall. Holding into
  the wall re-bumps every BUMP_COOLDOWN 0.32 s; each bump is ×0.86 speed, but ACCEL recovers 26→22.4→26
  in about 0.18 s, so wall-grinding costs about 7% average speed and never locks up. Bumps need
  |speed| > 3, and reverse works.
- Speed loss (14% per hit) is reasonable.
- Tuning suggestions only, not applied:
  (a) `Sfx.sfxBump` repeats every 0.32 s while grinding. Consider a longer audio-only cooldown.
  (b) The bump camera shake direction is `sign(lateral)`; for rival hits it could use the hit side.
  (c) `lerp(lateral, LATERAL_MAX, 0.35)` is frame-rate dependent. `1 − exp(−k·dt)` would be consistent.

## How to test

1. Server: Track Mesh's `npx vite --config vite.local.config.ts --host 0.0.0.0` on :8080.
2. `node tools/local-spike-qa.mjs --prefix drivefeel --out /workspace/artifacts/drive-feel/qa`
3. Manually:
   - Rivals sit on the grid until GO, then pull away.
   - Hold W only and you drift back to about P5–P7. Boost, MT and slipstream get you to P1.
   - Drive into a rival for a bump with shake and a click.
   - Tuck behind a rival for 1 s to get the SLIPSTREAM pop.
   - Hold Shift through a long turn for pink sparks and "MT ✦", then release for ULTRA MINI-TURBO.
   - Press W in the last half-second of the countdown for ROCKET START; hold from "3" for a stall.
4. Headless AI sim: `cd /workspace/artifacts/drive-feel/sim && node build2.cjs && node sweep.mjs '{}' 3`


---

# Step 2 (2026-09-29): debug fixed-timestep, ±2.3 steering limit, off-road tune

## Debug API (DEV + `?spikeDebug` only; merged onto the existing `window.__spikeDebug`, never reassigned)

```ts
__spikeDebug.setInput(partial: { accel?: boolean; brake?: boolean; left?: boolean; right?: boolean; drift?: boolean; boost?: boolean } | null): void
  // Merges into a held override (unspecified keys keep the previous override value, default false).
  // null releases control to the keyboard and clears all keys.
__spikeDebug.stepFixed(ms: number, dtMs = 16.667): { speed: number; lateral: number; driftCharge: number; boosting: boolean; badge: string; mtEvents: string[] }
  // Pauses rAF stepping and runs round(ms/dtMs) fixed steps (countdown, laps, rivals, items, race all advance).
  // Renders once, at the end. badge is "" when not boosting. mtEvents = onMiniTurbo tiers fired in this call.
__spikeDebug.resumeRealtime(): void
__spikeDebug.mtLog(): string[]   // all tiers since load
__spikeDebug.clearMtLog(): void
// Extras:
__spikeDebug.traceFixed(ms, dtMs = 16.667): Array<{ speed, lateral, driftCharge, boosting, boostMult, boostTimer, mt: string[] }>
__spikeDebug.driveState(): { speed, lateral, driftCharge, boosting, boostTimer, boostMult, boostDuration, boostCooldown, tParam,
  raceState, countdownLeft, respawning, lap, lapsCompleted, totalLaps, inputLocked, raceLocked, offroad, latWall, latLimit }
__spikeDebug.setIsolation({ dash?: boolean; contact?: boolean }): void   // false disables dash-panel boosts / rival↔player contact
__spikeDebug.setLegacyLateral(on: boolean): void   // A/B only: old wall 1.08 / clamp 1.2096
// No-finish belongs to Track Mesh: __spikeDebug.setNoFinish(true) (spikeTrack.ts LapTracker.setNoFinish).
```

The tick is now `simStep(dt, now, render)`. rAF `tick` computes dt the same way as before and calls
`simStep(dt, now, true)`, so realtime behavior is unchanged.

## Steering limit

- Before: soft wall (lerp-back + wall bump) at LATERAL_MAX 1.08; hard clamp LATERAL_MAX·1.12 = ±1.2096.
- After: `LATERAL_LIMIT = 2.3` is the hard clamp. The soft wall is `LATERAL_WALL = 2.3/1.12 ≈ 2.054`, keeping the same
  1.12 ratio. Pushing into the wall settles around |lat| ≈ 2.15 (bumps kick it back to about 1.82).
- LATERAL_MAX stays 1.08. It is still read by pickups (rows at ±0.99, unchanged and on-road) and by the rival
  racing-line scale (`lineScale`).
- Rivals: the hard clamp is `lateralMax = LATERAL_LIMIT`. Line, lane bias and avoidance push use `lineScale = LATERAL_MAX`,
  so AI lines are the same as v1.

## Off-road (Unity: 55–60% cap, never stop, recover right away)

RAMP 0.4 → 0.15, DRAG 14 → 40; cap floor 0.55× (14.3). Holding hard right or left for 4 s on the ±2.3 limit:

- speed while off-road ≥ 16.5 (0.63×), grinding 15.5–18
- momentary minimum 14.43 after a wall bump (0.555×)
- max depth 0.13 past the edge; off-road about 52% of the time
- no respawn (Track Mesh's respawn fires only far outside ±2.3)
- after release, back on the road and at 26 within about 0.6 s

## Harness MT script (validated; paste-ready)

```js
const MT_SCRIPT = {
  dtMs: 16.667,
  isolation: { dash: false, contact: false }, // REQUIRED: dash panels keep boost/cooldown busy, so MTs get rejected
  noFinish: true,                              // __spikeDebug.setNoFinish(true): 104 m loop finishes 3 laps in ~12 s
  accelMs: 3000,                               // after GO, accel only
  settle: { pollMs: 100, maxMs: 6000, extraMs: 200 }, // poll until !boosting && boostCooldown === 0, then +200 ms
  steerPulseMs: 200,                           // drift held; steer drift-side 200 ms, counter-side 200 ms, alternate
  tiers: [
    { tier: "blue",   side: "right", holdMs: 800 },  // DRIFT_CHARGE_BLUE 0.55 ≤ 0.80 < ORANGE 1.15
    { tier: "orange", side: "left",  holdMs: 1500 }, // 1.15 ≤ 1.50 < PINK 1.85
    { tier: "pink",   side: "right", holdMs: 2300 }, // ≥ 1.85
  ],
  afterReleaseMs: 3500,                        // accel only
};
```

Result: mtLog is exactly `["blue","orange","pink"]`, with peak |lat| 0.84 and no off-road or respawn.
Without isolation, 0/3 runs fired anything: a DASH was active or cooling down at every release.
Scripts and evidence: `/workspace/artifacts/drive-feel/step/` (step-proof2.mjs, step-proof2.json, traces2.json, offroad3.json).

## Feel equivalence (legacy clamp vs ±2.3, same session type, isolated, deterministic)

- The two legacy runs matched frame for frame.
- Counter-steer pulse drifts (blue 800 ms, orange 1500 ms): 0.0000 difference in speed, lateral, charge and boost on
  every frame. MTs matched: blue ×1.45 for 0.55 s (33 frames, peak 37.7), orange ×1.75 for 0.95 s (57 frames, peak 45.5).
  Charge crossing frames were identical.
- Full-lock drifts: the runs first differ at frame 753, the first frame |lat| passes 1.08, where the old wall starts to bind.
  Charge timing and MT magnitude/duration stayed identical.

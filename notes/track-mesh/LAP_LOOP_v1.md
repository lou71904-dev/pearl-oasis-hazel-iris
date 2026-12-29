# Track Mesh — LAP LOOP v1 (3D Spike, local only)

All work is in `src/game/spikeTrack.ts`, plus about 12 commented call-site lines in `src/game/spike3d.ts`.
Nothing was uploaded to Build/Preview or published. I did not touch Mode-7 (`rally.ts`), `buildKenneyTrack.ts`,
`vite.config.ts` or `package.json`. `trackCurve` in spike3d.ts is **unchanged**: spikeTrack takes it as a parameter,
and `trackEdgeInfo` samples that same curve through `configureTrackEdge(trackCurve, TRACK_RADIUS*3.0)`.

## What shipped
| # | Feature | Status | Notes |
|---|---------|--------|-------|
| 1 | Lap loop | done | Gate at t=0, built from simple geometry: 2 posts with gold trim rings, a START • FINISH checker banner, and a checkered strip on the road. The Kenney `roadStart.glb` tile that buildKenneyTrack already lays is kept underneath. The race is 3 laps (per-mode laps are set by Arcade HUD at the call site). There's a READY hold, then 3-2-1-GO, and input is locked until GO. A lap only counts from forward progress, using an unwrapped progress accumulator, so driving backward over the line and returning never counts. Shows a FINAL LAP! cue and a FINISH callout with the results line `TOTAL m:ss.cc · BEST LAP m:ss.cc`. Input is off after the finish. |
| 2 | Respawn | done (logic); rarely triggers today | Triggers: `abs(trackEdgeInfo(pos).lateral) > halfWidth + 0.6`, or y below the lowest road point minus 3, or throttle held while speed stays under 1.2 for 2.5 s. Sequence: fade to black (0.28 s), snap to the nearest curve point `edge.t` with lateral 0, facing forward (speed ≥ 0) at ×0.35 speed, then fade in (0.4 s). Input stays locked during the fade. **Caveat:** spike3d still clamps `lateral` to ±LATERAL_MAX·1.12 ≈ ±1.21, which is inside the 2.03 half-width, and y is pinned to the curve. So off-road and fall respawns can't fire until Drive Feel lets the ship leave the road. Only the stuck trigger can fire today. `spikeTrack.requestRespawn()` forces one. |
| 3 | Blob shadows | done | A single `InstancedMesh` (1 draw call, up to 24 instances) that uses a CanvasTexture radial gradient, MultiplyBlending, and a small shader patch so the per-instance tint fades the shadow toward white. It sits on the nearest road-sample height and is yawed to the tangent. It shrinks (down to ×0.35) and fades as hover rises above `baseHover` (0.55). Registered for the player `shipGroup` and all 7 rival groups. |
| 4 | Dash panels | done; jump ramp skipped | 3 panels are picked automatically on the lowest-curvature stretches, at least 0.22 lap apart and away from the start line, in lanes 0 / −0.55 / +0.55. They are flat additive chevron quads with scrolling UVs, tinted per theme (cyan / gold / magenta), merged into one mesh (1 draw call). On entry they call `onDash()`, which spike3d routes to Drive Feel's `startBoost(0.85, 1.6, "DASH!")` and waives the boost cooldown when not already boosting. **Jump ramp skipped:** the motion model has no vertical velocity or gravity. Ship y is `curve.y + 0.55` every frame, so a ramp would be purely cosmetic. |
| 5 | Landmarks | done | 3 per theme, simple stylized geometry with emissive (MeshBasic) trim and blinking beacons. Each theme is merged per material (≤3 draws), and the Belt ring gate is its own spinning group (+≤3). All three themes are built once and visibility swaps with `getTheme()`. Placement is pushed out along a direction until the footprint clears road half-width + 7.5 (past both décor rows). The infield sits at the loop centroid, which is 15.1 from the centerline. **Highway:** 26-unit gateway arch (east, past the start straight), 42-unit comms spire with a red beacon (infield), neon skyline block (SW). **Olympus:** giant 14-column temple with pediment (north), eternal-flame brazier column (infield), twin obelisks (west). **Belt:** 15-radius spinning ring gate (east), ringed planet hanging over the south horizon, neon pylon cluster with halo rings (infield). |

## HUD hook API (`src/game/spikeTrack.ts`)
```ts
createLapTracker(curve, { totalLaps?=3, countdownSeconds?=3, readySeconds?=0.8, startT?=0 }): LapTracker
LapTracker = {
  lap, totalLaps, raceState: "countdown"|"racing"|"finished", lapTimes: number[], currentLapTime,
  totalTime, bestLap: number|null, countdownLeft, countdownValue /* -1 READY, 3..1, 0 racing */,
  inputLocked, progress /* unwrapped laps */,
  update(dt, t), reset(),
  on("countdown"|"go"|"lap"|"finalLap"|"finish", fn) => unsubscribe
}
// events: {type:"countdown",value} {type:"go"} {type:"lap",lap,lapTime,totalLaps}
//         {type:"finalLap"} {type:"finish",totalTime,bestLap,lapTimes}
formatRaceTime(s) -> "m:ss.cc"

trackEdgeInfo(pos: THREE.Vector3): { lateral: number; halfWidth: number; offRoad: boolean; t: number }
configureTrackEdge(curve: THREE.Curve<THREE.Vector3>, roadWidth: number): void

createSpikeTrack({ scene, curve, roadWidth, container, getTheme, onDash?, canSfx?, lap?, hud?,
                   hudRow?, hudBefore?, offroadMargin?=0.6, stuckSeconds?=2.5, respawnSpeedMul?=0.35 }): SpikeTrack
SpikeTrack = { lap: LapTracker, inputLocked, respawning, update(dt, {t,lateral,speed,y,accelHeld,pos?}) => {respawn|null},
               addShadowCaster(obj, {size,stretch,baseHover,strength}) => remove, requestRespawn(), restartRace(),
               layout, dispose() }
```
`trackEdgeInfo`: `lateral` is signed, with + meaning right of travel (the same sign as spike3d `lateral`). `halfWidth` is roadWidth/2 ≈ 2.025.
`t` is the lap fraction 0..1, projected onto the nearest centerline segment. It uses a windowed search that falls back to a full scan, so it's cheap to call every frame.
Drive Feel's `offroadDistance()` (spikeFeelExtras.ts) and Track Mesh respawn both call it.

DOM hooks for QA: `[data-spike-lap]`, `[data-spike-callout]`, `[data-spike-results]`. In race modes (`hud: !raceMode`),
Track Mesh's own lap plate, callouts and countdown sfx are hidden. Arcade HUD's spikeRace.ts / spikeHud.ts read `spikeTrack.lap`.
In free drive, the Track Mesh plate sits under the theme plate on the left, because top-centre is Item Juice's slot.

## spike3d.ts call-site lines (all tagged "Track Mesh")
1. `import { configureTrackEdge, createSpikeTrack } from "./spikeTrack";`
2. After `container.appendChild(boostBadge)`: `const spikeTrack = createSpikeTrack({... hud: !raceMode, onDash → startBoost ...})`, then 2 `addShadowCaster` lines (ship + rivals).
3. Tick start: `const heldKeys = { ...keys }; if (spikeTrack.inputLocked) keys.* = false;`
4. After the rival placement comment: `spikeTrack.update(dt, {...})` and apply `trk.respawn` to tParam / lateral / speed.
5. Before `renderer.render`: `Object.assign(keys, heldKeys);`
6. dispose: `spikeTrack.dispose();`
(Drive Feel / Arcade HUD later added their own lines that read `spikeTrack.lap`: rival launch on GO, rocket start, spikeRace.)

## Verification
- `npx tsc --noEmit`: the only error is the pre-existing `server/middleware/grok-pwa.ts` (platform file missing locally, same as the baseline).
- The harness `node tools/local-spike-qa.mjs --prefix lap-v1` reported GATE PASS: 0 console errors, 0 failed requests, 0 seam gaps. Draw calls max 146 (whole scene with all lanes).
- Lap run (GP mode, headless): countdown → GO → LAP 1/3 → 2/3 → FINAL LAP → 3/3; DASH! boost observed. Shots are in `/workspace/artifacts/track-mesh/lap-*.png`.
- Headless SwiftShader runs about 2 fps and dt is capped at 0.05, so game time runs at ~0.1× real time. Lap times in the shots are game time.

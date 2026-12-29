# Mobile analog steer: API added to spike3d.ts (for Drive Feel)

Status: local only (:8083), not sent anywhere. No tuning constants were changed.

## What was added
In `src/game/spike3d.ts`, next to `keys`:

```ts
/** [mobile-analog] analog steer axis −1 (left) … +1 (right); null = use digital keys.left/right. */
let steerAxis: number | null = null;
```

In the sim step, directly after the existing digital lines:

```ts
let steerInput = 0;
if (keys.left) steerInput -= 1;
if (keys.right) steerInput += 1;
// [mobile-analog] optional analog steer axis (−1…1). null → digital keys above.
if (steerAxis !== null && Number.isFinite(steerAxis)) {
  steerInput = spikeTrack.inputLocked || race?.locked() ? 0 : THREE.MathUtils.clamp(steerAxis, -1, 1);
}
```

Everything after that point is unchanged: the spin-out steer lock, the wall-hit damp, the drift start rule, hop direction (`Math.sign(steerInput)`), `fd.steerSm` smoothing and every knob.

## Who writes it
The only writer is `createSpikeTouchControls({ ..., setSteerAxis: (v) => { steerAxis = v; } })`.
- While touch controls are live (touch device in landscape), it writes the slide or stick amount every frame. Tilt writes it too when tilt is on and no thumb is down.
- The amount is 0 inside the 9 px deadzone. Past that it rises linearly to ±1 at the sensitivity distance: 52, 70 or 90 px for High, Medium or Low.
- While DRIFT is held, a flick briefly sets the axis to ±1.
- On portrait or dispose it writes `null`, which falls back to the keys.
- Keyboard play never sets it, so it stays `null` and is byte-for-byte the old digital path.

## Interaction with existing systems
- **Auto-drift** ("hold a full turn") still reads `keys.left/right`. Touch sets those only at |axis| ≥ 0.95, so auto-drift still needs a full turn.
- **Auto-drift default:** ON for touch. spikeTouchControls migrates saved values: a saved "off" is kept only when the player set it with the toggle (`drr-touch-autodrift-explicit = "1"`); otherwise it resets to on. `?autoDrift=1|0` still wins.
- **G2 charge bonus (Drive Feel, signed off):** a touch axis with |axis| ≥ 0.7 into the drift counts as a full steer-in for the charge bonus only (`steerForCharge = fd.steerSm / |axis|`). Keyboard (axis null) is unchanged.
- **Response curve:** touch output is sign(s)·|s|^1.3 of the slide fraction past the 9 px deadzone. Drive Feel measured 11.5 / 28.4 / 48.1 / 69.9 °/s at 20 m/s for 25 / 50 / 75 / 100 % slide.
- **Input lock** (countdown, finish, respawn): the axis is forced to 0 exactly like the keys. Touch re-applies held steer, drift, brake and gas every frame, so they are live on the GO frame.
- **Debug:** `window.__spikeSteerAxis` is a read-only mirror for QA.

## Status
Drive Feel signed off: the curve, the G2 bonus change and the G2/G5 checks all passed. No tuning knobs were touched.

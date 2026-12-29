# Drive Feel constants v1 (apply after Pass A)

Unity: replace module-level drive knobs in `spike3d.ts` + thicken touch pads + add B bump / C cam / D engine.

## A — motion (replace existing)

| const | now | v1 | why |
|---|---:|---:|---|
| MAX_SPEED | 28 | **26** | room for boost punch |
| ACCEL | 18 | **20** | snappier takeoff |
| BRAKE | 24 | **28** | MK-ish dig |
| COAST_DRAG | 6 | **5** | freer glide |
| REVERSE_MAX | (keep) | keep | — |
| STEER_RATE | 2.8 | **3.4** | tighter lanes |
| LATERAL_MAX | 1.05 | **1.08** | use full tube |
| LATERAL_SPRING | 1.6 | **1.25** | hold a line |
| BOOST_MULT | 1.65 | **1.75** | clear rev surge |
| BOOST_DURATION | 1.15 | **0.95** | punchy, not long |
| BOOST_COOLDOWN | 2.4 | **1.8** | keep rhythm |

Soft-edge: keep lerp-back past LATERAL_MAX; hard clamp at `LATERAL_MAX * 1.12`.

Steer scale floor: change `clamp(abs(speed)/8, 0.35, 1)` → `clamp(abs(speed)/10, 0.42, 1)` so low-speed steer isn’t mushy.

## B — bump (new)

```ts
const BUMP_PUNCH = 0.62;      // cam lateral kick
const BUMP_DECAY = 9.5;       // /sec
const BUMP_COOLDOWN = 0.32;   // sec
const BUMP_SPEED_MUL = 0.86;  // on wall hit
const BUMP_LAT_MUL = 0.78;
```

Trigger when `|lateral| >= LATERAL_MAX` and `sign(steerInput) === sign(lateral)` and `|steerInput| > 0` and `|speed| > 3`. On hit: apply multipliers, set `bumpAmt = BUMP_PUNCH`, call `Sfx.sfxBump()` once. Decay `bumpAmt` each frame; offset cam by `-sign(lateral) * bumpAmt * 0.85` along `right`.

## C — chase cam / FOV (new + tweak tick)

```ts
const CAM_BACK = 7.0;
const CAM_HEIGHT = 3.05;
const CAM_LOOK = 4.6;
const CAM_LOOK_Y = 1.1;
const CAM_FOLLOW = 7.2;       // exp rate (was 6.5)
const CAM_BOOST_FOLLOW = 9.0; // snappier while boosting
const CAM_FOV = 55;
const CAM_BOOST_FOV = 58.5;
const BANK_LAT = 0.18;        // was 0.22 — less drunk
const BANK_STEER = 0.06;      // was 0.08
```

In tick: `behind = -CAM_BACK` (or +6.2 if reversing); height `CAM_HEIGHT`; look `CAM_LOOK` / `CAM_LOOK_Y`.  
`camLerp = 1 - Math.exp(-(boosting ? CAM_BOOST_FOLLOW : CAM_FOLLOW) * dt)`.  
`camera.fov = boosting ? CAM_BOOST_FOV : CAM_FOV` then `updateProjectionMatrix()` only when fov changed.

## D — engine audio (hook Mode-7 bus)

```ts
import * as Sfx from "./audio";
// first key/pointer that drives: Sfx.unlockAudio()
// each tick after speed settle:
const speed01 = THREE.MathUtils.clamp(Math.abs(speed) / (MAX_SPEED * BOOST_MULT), 0, 1);
Sfx.setEngine(speed01, boosting, "asphalt");
// dispose: Sfx.stopEngine()
// NEVER sfxBoost / sfxMiniTurbo
```

## Touch thicken

`makePad` styles → `minWidth: 4.6rem`, `minHeight: 3.7rem`, `fontSize: 16px`, `padding: 0.45rem 0.7rem`.  
`touchBar` → `gap: 0.65rem`, bottom `max(3.8rem, calc(env(safe-area-inset-bottom) + 3rem))`.

Optional: left half-screen invisible steer strip + right accel hold (in addition to pads) for thumb driving — nice-to-have after densify décor upload.

## Owner

Drive Feel owns these numbers; Unity applies. After upload to Grok Build preview, ping Drive Feel for v2 from play.

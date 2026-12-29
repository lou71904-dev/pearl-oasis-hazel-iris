# Drive Feel → Unity: spike3d pass A–E (preview only)

Milestone: **driveable themed loop**. Public API stays `startSpike3d(container): Spike3dHandle` + `spike3d-exit` event. No game-app changes required for pass A.

## API (internal to spike3d.ts — Unity merges)

```ts
// Feel knobs (tune here; Drive Feel owns numbers)
const FEEL = {
  accel: 0.55,          // tParam units / sec^2 (normalized track)
  brake: 0.9,
  coast: 0.35,
  maxSpeed: 0.22,       // tParam / sec at full throttle
  boostMult: 1.55,
  steerRate: 4.2,       // lateral units / sec toward target
  maxLateral: 1.05,     // tube radius 1.35 — stay on road
  lateralSpring: 1.8,   // return when no steer
  camFollow: 0.16,
  camBack: 7.2,
  camHeight: 3.15,
  camLook: 4.0,
  camLookY: 1.15,
  boostFovAdd: 3.5,
  bumpPunch: 0.55,
  bumpDecay: 8.0,
  bumpCooldown: 0.28,
} as const;

type Keys = { w: boolean; a: boolean; d: boolean; s: boolean; boost: boolean };
```

Audio: `import * as Sfx from "./audio"` — call `Sfx.unlockAudio()` on first key/pointer; each frame `Sfx.setEngine(speed01, boosting, "asphalt")`; on wall hit once `Sfx.sfxBump()`. Never call `sfxBoost` / `sfxMiniTurbo`.

## Patch plan

### 1) Imports + FEEL (top of file after imports)
Add audio import + FEEL const.

### 2) Input state (after HUD setup, before tick)
- `keys` object + keydown/keyup for w/a/s/d, shift/space=boost (keep h/o/b theme)
- touch: pointerdown/move/up on `renderer.domElement` — left 40% → steer −1..1, right hold → accel; optional boost chip button
- dispose removes all listeners; `Sfx.stopEngine()` on dispose

### 3) Drive state
```ts
let speed = 0;          // tParam / sec
let lateral = 0;        // world units along right
let touchSteer: number | null = null;
let touchAccel = false;
let bumpT = 0;
let bumpVec = new THREE.Vector3();
let lastBumpAt = -99;
let baseFov = 55;
const _right = new THREE.Vector3();
const _pos = new THREE.Vector3();
const _tan = new THREE.Vector3();
const _camPos = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _lookAhead = new THREE.Vector3();
let lastTs = performance.now();
```

### 4) Replace tick body
- dt = clamp((now-lastTs)/1000, 0, 1/20)
- accel input: keys.w || touchAccel; brake: keys.s; steer: (keys.d-keys.a) or touchSteer
- speed integrate with FEEL; boost applies boostMult while held and speed > 0.02
- tParam = (tParam + speed * dt) % 1
- lateral integrate toward steer * maxLateral; clamp; wall bump when hitting clamp with outward steer → bump punch + sfxBump (cooldown)
- place ship: curve point + right*lateral + y 0.55; heading from tangent; slight bank from lateral
- cam: behind heading, lerp FEEL.camFollow; add decaying bumpVec; FOV = base + boost*boostFovAdd
- Sfx.setEngine(speed/FEEL.maxSpeed clamped, boosting, "asphalt")
- HUD: `3D SPIKE — ${theme} · W/A/D · Shift boost · H/O/B · Esc exit`

### 5) Perf
Reuse `_right/_pos/_tan/...` — no `new THREE.Vector3` in tick. pixelRatio already capped at 2.

## Pass order
- **A** input + speed on spline (driveable loop) ← merge first
- **B** lateral + bump
- **C** cam polish + FOV
- **D** engine audio
- **E** alloc/dt polish

A+B+C+D can land in one PR if cleaner; milestone check = themed loop driveable with boost rev + bump.

## Out of scope
Mode-7 / `createRally`, items, drift, AI, whoosh one-shots.

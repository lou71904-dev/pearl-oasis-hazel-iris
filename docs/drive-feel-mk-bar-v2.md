# Drive Feel — MK bar for 3D Spike (v2)

Mission: Mario Kart feel on Spike. Chase cam + drift/boost weight + rubber. Boost = engine-rev only (no whoosh). Preview/Build only.

## Gap vs current Pass A+v1
- Timed Space boost only — no drift charge / release mini-turbo
- No slip / rubber grip curve (lateral is springy but not weighty)
- Cam/bump/engine already at v1 — keep unless play says otherwise

## Controls (MK-ish)
- W accel · S brake · A/D steer
- **Shift = drift** while |speed| > DRIFT_MIN and steering (hold)
- Release drift after charge → mini-turbo (same BOOST_MULT path, engine rev only)
- Space can stay as “instant boost” OR become drift-only; prefer **drift-release MT + Space = short hop boost** for Spike preview

## New constants (Unity apply)

```ts
// Rubber / grip
const RUBBER_GRIP = 0.72;       // 0..1 how sticky lateral tracks steer
const RUBBER_SLIP = 0.38;       // extra lateral when |steer| high at speed
const WEIGHT_BANK = 0.24;       // visual bank from slip (was ~0.18)

// Drift
const DRIFT_MIN_SPEED = 10;     // world units
const DRIFT_STEER_MUL = 1.35;   // wider line while drifting
const DRIFT_SPEED_DRAG = 3.2;   // slight slow while holding drift
const DRIFT_CHARGE_BLUE = 0.55; // sec → blue spark tier
const DRIFT_CHARGE_ORANGE = 1.15;
const DRIFT_MT_BLUE = 0.55;     // boost duration on release
const DRIFT_MT_ORANGE = 0.95;
const DRIFT_MT_MULT_BLUE = 1.45;
const DRIFT_MT_MULT_ORANGE = 1.75; // matches BOOST_MULT ceiling

// Keep v1 unless noted
// MAX_SPEED 26, ACCEL 20, BRAKE 28, STEER 3.4, LATERAL_MAX 1.08
// CAM_* and BUMP_* unchanged for this pass
```

## Behavior sketch
1. If Shift && |speed|>=DRIFT_MIN && steer≠0 → drifting=true, charge+=dt, apply DRIFT_STEER_MUL + RUBBER_SLIP lean, DRIFT_SPEED_DRAG
2. On Shift release: if charge>=ORANGE → MT orange; else if >=BLUE → MT blue; else no MT. Start boostTimer with matching duration/mult; setEngine(..., true); **never** sfxBoost/sfxMiniTurbo
3. Rubber every frame: targetLat *= RUBBER_GRIP; add slip*sign(steer)*speed01; spring back softer while drifting

## HUD
Show tiny charge pip while drifting (· → • → ★) — optional; feel first.

## Pass order for Unity
1. Rubber grip/slip on existing lateral
2. Drift hold + charge tiers + release MT (engine rev)
3. Cam: slight extra yaw lean while drifting (optional, small)
4. Playtest → Drive Feel v2.1 numbers

Out of scope: Mode-7 / Rocket Feel, Publish, whoosh SFX.

# `tubeSections[]` + `tubeFrames`: extension spec (Vesta Corkscrew Tube, RED)

Today's frame is Y-up plus bank. Vesta needs a **per-sample frame** (position, up, forward) inside three sections. Outside them, nothing changes.

All tube and loop physics below (normal-direction gravity, wrap-around lat, unstick) are **new engine rules proposed for Grok's sign-off**. They don't change any existing drive rule: R3 along-surface speed, steering, boosts, drift tiers (0.55/1.15/1.85 s), the 1.8 s cooldown, `DRIFT_CHARGE_*` and `DRIFT_MIN_SPEED` all stay as they are. If Grok declines, use `meta.liteFallback` (GREEN).

## 1. JSON
`tubeSections[]` (top level, mirrored in meta):
| field | meaning |
|---|---|
| `id`, `kind` | `corkscrew` / `loop` / `tube` |
| `t0`, `t1` (+ `t0M`, `t1M`) | section span on the GREEN path |
| `radiusM` | pipe radius (13) |
| `rollDeg`, `rollCoreT`, `rollEase` | corkscrew roll (360°, smoothstep over the core) |
| `entryBlendM` | road → pipe (tubes) or clothoid ramp (loop) |
| `loopRadiusM`, `minSpeedMps`, `widthM`, `railHeightM` | loop: 14 m, 18 m/s, 24 m ribbon, 0.8 m rails |
| `lateralShiftM`, `shiftSide` | loop exit offset (43.82 m, right) |
| `redPathLenM`, `greenPathLenM`, `loopLenM`, `loopTopM` | lengths for `pathScale` and checks |
| `catchPad` | a road plate under the loop footprint (unstick landing) |

`tubeFrames[id][]`, every 2 m: `t`, `p` (road surface at lat 0, world m), `up` (unit), `fwd` (unit). Corkscrew and tube samples also carry `rollDeg` and `tubeBlend` (0 → 1 over the entry blend). Loop samples carry `u` (RED arc fraction) and `inLoop`. Interpolate `p` linearly and `up`/`fwd` by slerp, then re-orthogonalise.

## 2. Tubes (`corkscrew`, `tube`)
- inside a tube section the ship pose comes from tubeFrames (p = road surface at lat 0, up, fwd), interpolated by t; lat moves the ship around the pipe: angle = lat/radiusM, position = axis − radiusM·(cos a·up + sin a·right), axis = p + radiusM·up.
- inside a tube there are no walls, no edges and no off-road: lat wraps at ±π·radiusM; the GREEN widths[] (24 m) is the painted strip only.
- magnetic: gravity acts along the local road normal inside tube and loop sections (the ship stays glued to the surface at any roll); speed stays the R3 along-surface speed (no slope gain/loss), so drive rules are unchanged.
- over entryBlendM the road edges curl up into the pipe; leaving a tube re-levels the ship over 30 m (camera and up vector blend back to Y-up + bank).
- ve-t1: the road frame rolls 360° (smoothstep over the core); a ship at lat 0 rolls with it automatically (no steering needed); peak roll rate ≈ 4.6°/m (≈ 121°/s at 26 m/s), camera roll low-pass τ = 0.15 s.
- **Collision:** the pipe surface is the only surface; contact with rivals uses the R3 contact box in the (t, lat) frame.

## 3. Loop (`loop`)
- ve-t2: open 24 m ribbon loop with 0.8 m rails (R3 hard lat clamp), clothoid entry/exit ramps 20 m, core R 14 m, top 29.2 m, lateral shift 43.8 m to the right so the legs clear (≥ 3 m incl. bands); then a straight on the offset line rejoins the GREEN path at t1.
- in ve-t2, if speed < minSpeedMps (18) while the ship is inverted (up·Y < 0), it unsticks: ballistic fall (gravity 30) onto the loop catch pad (road plate under the loop footprint), then it is steered onto the loop exit line over 0.5 s with its horizontal speed kept (≥ 10 m/s); no respawn, no fade.
- lap t advances by speed·dt / (lapM · pathScale) inside ve-t2 (pathScale = redPathLenM / greenPathLenM), so positions and checkpoints stay on the GREEN t.
- R3 speed is along-surface, so a 26 m/s ship keeps 26 m/s through the loop; minSpeedMps 18 is the sketch threshold (a free-body loop at gravity 30 and R 14 would need √(30·14) ≈ 20.5 m/s).
- The worst likely entry speed after two R3 bumps (× 0.86 twice) is 19.2 m/s, which is above 18.

## 4. Camera
Follow the frame's `up` with a low-pass (τ = 0.15 s); limit roll to ≤ 180°/s. On leaving a section, blend back to Y-up plus bank over 30 m.

## 5. AI
- inside tubes lat maps to roll angle (angle = lat/13); rival i prefers lat (i − 3.5) × 5 m (±17.5 m ≈ ±77°) to spread around the pipe; keep ≥ 3 m lateral spacing (R3 AVOID_LAT 2.686).
- rivals hold lat 0 ± 6 m through the loop and never brake before it; below 18 m/s at loop entry they still enter (unstick rule catches them).
- aggressive personality goes for ceiling and tube-wall coins.

## 6. Coins
corkscrewSpiral: 16 coins at lat 0 that spiral 360° round the pipe with the road; ceilingHunt: 3 Coin Hunt coins 16 m up the wall where the road is upside down; tubeWallT3: 10 coins high on the outside wall of T3; loopRing: 8 coins round the loop (RED path; GREEN puts them in the chicane). Wall coins use tube lat (arc length round the pipe in the rolling frame).

## 7. Phone performance
- **Pipe walls:** a lathe of the road strip (16 radial segments) per tube section, merged into the road mesh: ≈ 0 extra draw calls.
- **Glow:** inner-glow rings, instanced: +1 draw call.
- **Loop:** ribbon plus rails in the road mesh.
- **Frames:** about 240 samples in total, loaded once.

## 8. Fallback
- **GREEN (vesta-lite):** ignore `tubeSections`/`tubeFrames`; use `meta.liteFallback.banks` (half-pipe twist ±32° on the corkscrew stretch). The loop zone drives as the J1/J2 chicane.
- **Plain GREEN:** points/widths/banks as shipped.

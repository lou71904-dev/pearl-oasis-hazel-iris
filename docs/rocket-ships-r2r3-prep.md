# Rocket Ships R2 + R3 prep: contact and rival pose (round 3)

Status: **prep only.** One new pure module, `src/game/spikeShipContact.ts`. I made **no edits** to `spikeRivals.ts`, `spike3d.ts` or `simStep`. Drive Feel pastes the lines below once D1 lands. Everything is local only: no server, no upload, no Publish, no push.
Harness (outside the repo): `/workspace/_rocketships_r3_r1/r2r3/`. Run `node build.cjs && node tests.mjs && node pack.mjs`. `build.cjs` transpiles the real `spikeShips.ts`, `spikeShipContact.ts` and `spikeCourses.ts`.

## 1. Fairness rule (sim contact)
- **Every racer uses ONE shared contact box**: `CONTACT_HALF_LAT` = **1.168** m (the widest hull, the player's wingtip, giving a 2.336 m span) × `CONTACT_HALF_LONG` = **1.179** m (the longest halfLength, moth), centred on the ship origin. Mass is equal for everyone, so the push and impulse are symmetric. Hull shape gives nobody an edge.
- The real per-ship wing and body boxes (`SHIP_FOOTPRINT` from R1) are used **only** for the visual check (`visualOverlap` / `separateRivals`) and for `kind` (wing or body, used by FX).
- **Does the shared box already keep wings apart visually?** Yes. Every real wing box sits inside ±1.168 laterally. Lengthwise, only the moth antenna (nose −1.312) and the crab claws (−1.208) poke past 1.179. Analytically, a nose-to-tail touch leaves at most **0.02 m** of real overlap. Measured: after `shipContact` resolution the worst real overlap is **0.000 m** (4,000 random approaches). In the 3-course pack sim it is **0.045 m** at worst (zero frames over 0.1 m). `separateRivals` is a safety net (spawn and respawn pile-ups), not a per-frame need.

## 2. API (`src/game/spikeShipContact.ts`)
Conventions are the same as D1's `fd`: heading ψ (`yaw`) means nose = (sin ψ, 0, cos ψ), ship right = (−cos ψ, 0, sin ψ), and a right turn decreases ψ. A rival is described by its **world** heading, so the `rivalMount` yaw π needs no special handling. It only undoes the group's lookAt, and the harness checks this through the real mount chain.

```ts
// constants
CONTACT_HALF_LAT (1.168)  CONTACT_HALF_LONG (1.179)  CONTACT_MIN_LONG_M (0.35)
CONTACT_SHOVE_V (3.6 m/s)  CONTACT_RESTITUTION (0.2)  CONTACT_SHOVE_DECAY (6.5 = KICK_DECAY)
CONTACT_SEP_LAT_M (2·1.168 + 0.1 = 2.436)  CONTACT_PLAYER_KNOCK_S (0.08)  VISUAL_OVERLAP_MAX_M (0.1)
POSE_ROLL_RATE (9/s)  POSE_YAW_RATE (12/s)  POSE_MIN_SPEED (1 m/s)
// types
ShipState { id, x, z, yaw, vx, vz, y? }      Vec2 { x, z }
ContactEvent { pos:{x,y,z}, normal:{x,z}, impulse }
ShipContact { normalX, normalZ, depth, pushA, pushB, dvA, dvB, kind:'wing'|'body', event }
RivalPoseInput { speed, latVel, driftYaw?, surface, roadHeading, lift?, prev?, dt? }
RivalPose { yaw, heading, y, roll, pitch }
// functions
shipContact(a, b, opt?) → ShipContact | null      // R2 sim contact, OBB / separating-axis test on the shared box
visualOverlap(a, b) → { depth, nx, nz }           // real per-ship wing/body boxes
separateRivals(list, maxOverlap = 0.1, iters = 8) → worst remaining overlap (mutates x/z)
sharedContactBox() → { halfLat, halfLong, centerZ: 0 }
rivalPose(input) → RivalPose                      // R3
```

`shipContact` details:
- It runs a separating-axis test over both boxes' forward and right axes, and picks the minimum-overlap axis, oriented **from A to B**. Any box shorter than 0.35 m is padded lengthwise (the shared box never is).
- **Push:** `pushA = −n·depth/2` and `pushB = +n·depth/2`, a 50/50 split that removes the overlap exactly.
- **Impulse:** equal mass. The target separating speed is `max(e·closing, 2·SHOVE_V·side²)`, where `side` = |n · ship right| (1 for a side-swipe, 0 for a rear-end). Each ship gets `j = max(0, (target − vn)/2)` along ±n, as `dvA` and `dvB`. Once the pair is separating fast enough, `j` is 0, so the function can run **every frame with no cooldown**.
- **Event for Exhaust FX:** `event = { pos: {x, y, z}, normal: {x, z} (A→B), impulse: j }`. `pos` is the middle of the overlap region; `y` is the average of `a.y` and `b.y` when you pass them. Fire sparks only on the frame where `impulse > 0` (that's the first contact frame).
- **`kind`:** `'wing'` if the contact point is outboard of either ship's real fuselage half-width, otherwise `'body'`.

`rivalPose` details:
- **Yaw:** `yaw = atan2(latVel, speed) + driftYaw`, relative to the road tangent, + = nose toward road-right. It fades to 0 below 1 m/s.
- **Roll and pitch:** both are absolute (relative to level), taken from the surface plane along the ship's nose and right axes (`atan(−n·f / n.y)` and `atan(−n·r / n.y)`). Roll + = right wing up, the same sign as `bankRad`. Pitch + = nose up.
- **y:** `y = surface.y + lift` (lift defaults to 0.55).
- **Smoothing:** pass `prev` (the last pose) and `dt` to get exponential smoothing: yaw at 12/s, roll and pitch at 9/s.

## 3. Paste lines for Drive Feel, `spikeRivals.ts`

### 3a. Imports (top of file)
```ts
import { shipContact, separateRivals, rivalPose, CONTACT_HALF_LAT, CONTACT_HALF_LONG, CONTACT_SEP_LAT_M, type ShipState, type ContactEvent } from "./spikeShipContact";
import { isRivalShipId, type ShipId } from "./spikeShips";
import { surfaceAtOf, newSurfaceSample } from "./spikeCourses";
```

### 3b. RIVAL_KNOBS (lines ~102–141): replace the footprint constants
```ts
  // --- ship footprint: Rocket Ships R2 shared contact box (fair: same for every racer) ---
  SHIP_WIDTH_M: 2 * CONTACT_HALF_LAT,        // was 1.0  → 2.336
  SHIP_LENGTH_M: 2 * CONTACT_HALF_LONG,      // was 2.15 → 2.358
  SEP_LAT_M: CONTACT_SEP_LAT_M,              // was 2.1  → 2.436 (centre-to-centre lateral floor)
  AVOID_LAT: 2 * CONTACT_HALF_LAT + 0.35,    // was 2.0  → 2.686 (the pack sim used this as its pass offset)
  HIT_LONG_M: 2 * CONTACT_HALF_LONG,         // was 1.7  → broad-phase only now; shipContact decides
  HIT_LAT: 2 * CONTACT_HALF_LAT,             // was 0.6  → broad-phase only now
```
`BLOCK_LAT` (× SHIP_WIDTH_M) and `FOLLOW_GAP_M` (3.15) now scale with the wider ship. I suggest `FOLLOW_GAP_M: 2 * CONTACT_HALF_LONG + 1.0`. `LANE_FRAC_MAX` 0.66 on a 6 m half-width still gives about 4 m between lane centres, more than the 2.44 m floor. `HIT_LAT_KICK` and `HIT_PLAYER_NUDGE` are no longer used by the contact path. `HIT_COOLDOWN` can stay as the bump-sound and camera-shake gate only.

### 3c. Rival state and world helper (inside `createRivalField`, after `vR` / `wrapM`)
Add `poseYaw: 0, poseRoll: 0, posePitch: 0` to the `Rival` type (line ~271) and to the factory (line ~711).
```ts
  const surfAt = surfaceAtOf(curve);
  const surfS = newSurfaceSample();
  const shipIdOf = (r: Rival): ShipId => (isRivalShipId(r.id) ? r.id : "elon");
  /** Rival → world ShipState (heading follows the velocity, R3). */
  const rivalWorld = (r: Rival, out: ShipState & { rx: number; rz: number; tx: number; tz: number }) => {
    const u = frac(r.progress);
    curve.getPointAt(u, vP);
    curve.getTangentAt(u, vA).normalize();
    vR.crossVectors(vA, up).normalize();                       // road right (same as place())
    const lv = r.latVel + r.kickVel;
    const h = Math.atan2(vA.x, vA.z);
    out.id = shipIdOf(r);
    out.x = vP.x + vR.x * r.lateral; out.z = vP.z + vR.z * r.lateral;
    out.yaw = h - Math.atan2(lv, Math.max(1, r.speed));
    out.vx = vA.x * r.speed + vR.x * lv; out.vz = vA.z * r.speed + vR.z * lv;
    out.rx = vR.x; out.rz = vR.z; out.tx = vA.x; out.tz = vA.z;
    return out;
  };
  /** Apply a world push / Δv to a rival in road terms. */
  const applyToRival = (r: Rival, w: { rx: number; rz: number; tx: number; tz: number }, p: { x: number; z: number }, dv: { x: number; z: number }) => {
    r.lateral += p.x * w.rx + p.z * w.rz;
    r.progress += (p.x * w.tx + p.z * w.tz) / L;
    r.kickVel += dv.x * w.rx + dv.z * w.rz;
    r.speed = Math.max(0, r.speed + dv.x * w.tx + dv.z * w.tz);
  };
  const wA = { id: "elon" as ShipId, x: 0, z: 0, yaw: 0, vx: 0, vz: 0, rx: 0, rz: 0, tx: 0, tz: 0 };
  const wB = { ...wA };
  const contactEvents: ContactEvent[] = [];                    // drained by spike3d each frame (Exhaust FX sparks)
```

### 3d. Separation (lines ~1099–1124)
The existing loop stays as is. It now uses the new `SEP_LAT_M` and `SHIP_LENGTH_M` automatically.

### 3e. Rival ↔ rival contact (lines ~1126–1146): replace the loop body
```ts
    for (let i = 0; i < rivals.length; i++) {
      for (let j = i + 1; j < rivals.length; j++) {
        const a = rivals[i]!, b = rivals[j]!;
        if (Math.abs(wrapM((b.progress - a.progress) * L)) >= K.HIT_LONG_M + 1) continue; // broad phase
        const c = shipContact(rivalWorld(a, wA), rivalWorld(b, wB));
        if (!c) continue;
        applyToRival(a, wA, c.pushA, c.dvA);
        applyToRival(b, wB, c.pushB, c.dvB);
        if (c.event.impulse > 0) contactEvents.push(c.event);
      }
    }
```

### 3f. Rival ↔ player contact (lines ~1149–1173): a world-space push
D1 needs to add `world?: { x: number; z: number; yaw: number; vx: number; vz: number }` to `RivalPlayerState`. spike3d passes `{ x: fd.px, z: fd.pz, yaw: fd.heading, vx: fd.vx, vz: fd.vz }`.
`RivalPlayerHit` gains: `push: { x: number; z: number }; dv: { x: number; z: number }; event: ContactEvent; kind: "wing" | "body"`.
```ts
      // replaces the HIT_LONG_M / HIT_LAT test and the kick/nudge below it (slipstream code above stays)
      if (hit || !player.world || Math.abs(dLong) >= K.HIT_LONG_M + 1) continue;
      const P: ShipState = { id: "dogelon", ...player.world };
      const c = shipContact(P, rivalWorld(r, wB));
      if (!c) continue;
      applyToRival(r, wB, c.pushB, c.dvB);
      if (c.event.impulse > 0) contactEvents.push(c.event);
      const fresh = nowS - r.lastPlayerHit >= K.HIT_COOLDOWN && c.event.impulse > 0;
      if (fresh) r.lastPlayerHit = nowS;
      hit = { lateralNudge: 0, speedMul: 1, punchFrac: fresh ? K.HIT_BUMP_PUNCH_FRAC : 0, push: c.pushA, dv: c.dvA, event: c.event, kind: c.kind };
```
Equal mass means the speed trade now comes from `dv`'s longitudinal part (rear-ends) rather than `HIT_SPEED_MUL_*`. Keep the multipliers only if you want the old rear-end penalty on top.

### 3g. Visual safety net (once per frame, after contact, before `place`)
Optional. The sim showed it is not needed per frame with the shared box. Use it on grid and respawn.
```ts
    // const ws = rivals.map((r) => rivalWorld(r, { ...wA })); separateRivals(ws); then map x/z back via (Δ · right) / (Δ · tangent)
```

### 3g bis. Exposing the event
Add `contactEvents` to the `RivalFrameResult` (`contacts: ContactEvent[]`, a copy), then `contactEvents.length = 0` at the top of `update()`.

### 3h. `place()` (lines ~792–830): R3 pose
Replace `r.group.position.y += 0.55; vLook…; r.group.lookAt(vLook); r.group.up.copy(up);` and the lean block with:
```ts
    surfAt(u, r.lateral, surfS);
    const pose = rivalPose({
      speed: r.speed,
      latVel: r.latVel + r.kickVel,
      driftYaw: r.drifting ? -r.driftDir * K.LEAN_DRIFT_YAW : 0,   // old leanYaw was + = nose-left
      surface: surfS,
      roadHeading: Math.atan2(vA.x, vA.z),
      prev: leanDt >= 1 ? null : { yaw: r.poseYaw, roll: r.poseRoll, pitch: r.posePitch },
      dt: leanDt,
    });
    r.poseYaw = pose.yaw; r.poseRoll = pose.roll; r.posePitch = pose.pitch;
    r.group.position.y = pose.y;                                  // surface.y + 0.55 (banked height at r.lateral)
    r.group.rotation.set(0, Math.atan2(vA.x, vA.z), 0);          // LEVEL group, +Z = road tangent (no lookAt pitch)
    // keep the old steer/drift/kick lean as an extra visual roll on top (unchanged sign: rotation.z = −leanRoll)
    const vis = r.group.userData.rivalVisual as THREE.Object3D | undefined;
    if (vis) {
      vis.rotation.order = "YXZ";
      vis.rotation.set(pose.pitch, -pose.yaw, pose.roll - r.leanRoll);
    }
```
Leave the `r.leanRoll` smoothing line, and drop the steer- and drift-yaw parts, since `pose.yaw` replaces `leanYaw`. Set `LEAN_DRIFT_ROLL` and `LEAN_STEER_ROLL` as you like. Item Juice still writes `rotation.y` and `rotation.z` after this (spin, bark wobble), as before. With rotation order YXZ its 540° yaw spin still works.
The harness checks this exact chain (group yaw → `rivalMount` π → `rivalVisual` YXZ).

## 4. spike3d (player push), D1 owns this
Replace the `rf.hit` block's free-kart branch (`spike3d.ts` ~3058–3064):
```ts
          fd.pushX += rf.hit.push.x; fd.pushZ += rf.hit.push.z;   // positional 50/50 share (integrated at ~2979)
          fd.vx += rf.hit.dv.x; fd.vz += rf.hit.dv.z;             // symmetric shove
          if (rf.hit.dv.x || rf.hit.dv.z) fd.knockT = Math.max(fd.knockT, CONTACT_PLAYER_KNOCK_S); // 0.08 s low grip
```
Then call the bump sound and shake only when `rf.hit.punchFrac > 0`. Hand `rf.contacts` (all events, including rival↔rival) to Exhaust FX for sparks: `pos`, `normal` (A→B), `impulse` (m/s; scale the spark count with it).

## 5. Harness results (`tests.mjs`, all pass)
| Check | Result |
|---|---|
| R2a: tight packs (210 rival-pair cases + a 7-rival pile-up) → `separateRivals` | worst before 1.274 m → after **0.050 m** (pile-up 0.050) ≤ 0.1 ✔ |
| R2b: side-swipe (player vs each rival, closing 1/3/6 m/s, 25/38 m/s), kick decay 6.5/s | min move **0.674 m** each ship ✔. Sample event: `{pos:{x:−0.08,y:0,z:1.9}, normal:{x:−1,z:0}, impulse:5.1}` |
| R2b player under D1 grip 9/s | 0.499 m with grip alone, **0.781 m** with `knockT` 0.08 s ✔ |
| R2c: player vs rival, 4,000 random approaches up to 20 m/s closing (2,832 made contact) | real overlap after resolution **0.000 m**, passed-through **0** ✔ |
| R3: nose vs velocity direction (2,000 random states, real mount chain) | worst **0.000°**. Smoothed steady state 0.000° ✔ |
| R3: synthetic 15° bank (and ±10 % grade) | roll **15.000°** (error 0.000°). Hull-up vs normal ≤ **0.071°** ✔ |
| R3: roll jitter with a noisy ±1° normal | ≤ 0.177° per frame |

## 6. Width A/B (`pack.mjs`, 8 ships, 3 laps × 3 seeds on highway / olympus / belt, real course curves)
The simple AI follows, passes on the side with room, and runs the spikeRivals-style separation with each mode's floor. "Stuck" = speed-limited by a leader for more than 1 s.

| Mode | Course | Contacts / lap (field) | Overtakes / lap | Stuck s / ship / lap | Visual overlap > 0.1 m (episodes / lap, % frames) | Max real overlap |
|---|---|---|---|---|---|---|
| **shared 2.34 m** | highway | 32.8 | 12.3 | 1.06 | 0 / 0 % | 0.009 m |
| | olympus | 22.9 | 9.8 | 0.60 | 0 / 0 % | 0.000 m |
| | belt | 27.7 | 10.6 | 1.04 | 0 / 0 % | 0.045 m |
| median 1.73 m | highway | 20.4 | 10.4 | 0.30 | 1.7 / 0.85 % | 0.302 m |
| | olympus | 17.1 | 10.3 | 0.29 | 2.1 / 1.48 % | 0.305 m |
| | belt | 15.7 | 10.6 | 0.13 | 1.0 / 1.13 % | 0.506 m |
| current (1.0 / 0.6 / 2.1) | highway | 0.8 | 10.2 | 0.25 | 1.9 / 4.46 % | 0.977 m |
| | olympus | 1.1 | 9.6 | 0.13 | 1.8 / 4.55 % | 0.904 m |
| | belt | 0.9 | 10.0 | 0.20 | 3.2 / 5.23 % | 0.788 m |

Reading:
- The current constants register almost no contacts, but only because `HIT_LAT` 0.6 is smaller than the hull. Ships visibly sit inside each other on about 5 % of frames, by up to 0.98 m. That is the "player passes through a rival's wing" bug.
- The median box halves the stuck time, but wings still visibly overlap by up to 0.5 m, which fails Q11.
- The shared box is the only mode with **zero** frames over 0.1 m. Overtakes are the same or better, and stuck time costs about 0.6–1.1 s per ship per lap.
- Contact counts are inflated by the toy AI, which doesn't look sideways before moving back to its lane. The real AI's avoidance should lower them.

**Recommendation: one shared width, 2.34 m** (`CONTACT_HALF_LAT` 1.168, `CONTACT_HALF_LONG` 1.179) with `SEP_LAT_M` 2.436 and `AVOID_LAT` about 2.69. If stuck time feels high in play, tune `FOLLOW_GAP_M` and the AI's pass logic, not the box.

## 7. Open questions for D1 / T1
1. **RivalPlayerState world pose:** is it OK to add `world: {x, z, yaw, vx, vz}` (from `fd`) to `RivalPlayerState`, and `push / dv / event / kind` to `RivalPlayerHit`? Today `lateralNudge` goes along the road's right, which can't express a nose-to-tail push.
2. **Player shove under grip:** D1's `GRIP_RATE` of 9/s eats a pure Δv in about 0.1 s (0.499 m). The proposal is `knockT = 0.08 s` on contact. Is that OK, or would you rather use a separate contact-grip knob?
3. **Rival heading:** rivals are still rail-based (`progress`, `lateral`, `latVel`). Their world yaw here is tangent − atan2(latVel + kickVel, speed). If D-later gives rivals a real heading, pass that as `yaw` instead.
4. **T1 surface:** `surfaceAtOf(curve)` returns `{y, normal, bankRad}`, with `t` in [0, 1) and lateral + = road-right. `rivalPose` only reads `y` and `normal`, so T2/T3 value changes need no code change. Confirm that the banked `right` (`frameAt`) should be used for the rival's world x/z once the bank is non-zero. Today `place()` uses the flat `tangent × up`, which is about 3 % narrower laterally at a 15° bank.
5. **Group level vs lookAt:** I make the rival group level (yaw only) so the visual carries the absolute pitch and roll. Does anything read the rival group's pitch? I found nothing in spikeItems or spike3d. Exhaust FX's rival plumes ride the `rivalVisual` hardpoints, so they follow automatically.

## Update 10/9, 4:05 PM ET: the patch is the source of truth
The final wiring is `/workspace/_rocketships_r3_r1/r2r3-wire.patch` (it touches `spikeRivals.ts` only, and Drive Feel merges it). Where it differs from the sections above, the patch wins:
- The knob values follow the shared 2.34 m box, plus `AVOID_LONG_M` 7 and `BLOCK_LAT` 0.68. Field-average stuck time is 0.47 s per lap, with no wing overlap.
- Rival x/z use T3's banked right vector from `frameAt`.
- The nose follows the measured sideways movement (`poseLat`), not the AI's commanded rate.
- Only yaw is smoothed. Pitch and roll come straight from the surface at the smoothed heading.
- T2/T3 check: hull height within 0.05 m and roll within 2° everywhere. The nose stays within 5° on 99% of frames. Single-frame spikes reach 15°, and they come from instant changes in the AI's sideways speed and a sharp crest at Highway t≈0.0915 and Belt t≈0.0845.

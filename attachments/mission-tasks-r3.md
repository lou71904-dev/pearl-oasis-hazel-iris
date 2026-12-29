# Dogelon Rocket Rally 3D Spike: merged mission task list (r3)

Sources: Grok audit (`grok-audit-r3.md`) + code check (`control-audit-r3.md`, which has the verification table and line refs).
Code baseline: `rally-snapshot-2026-10-04` (= current Build Preview).

## Locks (every bot, every task)

1. Drift tiers **0.55 / 1.15 / 1.85 s**. `DRIFT_CHARGE_BLUE` 0.55, `DRIFT_CHARGE_ORANGE` 1.15, `DRIFT_CHARGE_PINK` 1.85, `DRIFT_MT_*`, `DRIFT_MIN_SPEED` 10: **do not change**. Drift charge keeps accumulating plain `dt`.
2. `BOOST_COOLDOWN` 1.8 s: do not change (leave the dash-panel cooldown reset at `spike3d.ts:2353` as is).
3. Boost / mini-turbo / slipstream / dash feedback = **engine rev only**. `sfxBoost()` and `sfxMiniTurbo()` in `audio.ts` stay **empty**. No whoosh one-shots.
4. **No tall white roadside lamps or posts.** Walls/barriers are low (≤ ~1 m) and theme-coloured.
5. Keep: rocket start, coast-on-release (`COAST_DRAG` 5), slipstream pop, countdown input lock, Dogelon player likeness, one merged road strip (no tiled Kenney).
6. **One** Build Preview upload, only after the QA gate below passes. **Never Publish.**
7. Don't merge or instance anything "for FPS" unless a real frame goes over ~80 draws.

## Order and dependencies

```
Phase 0 (parallel, no gameplay code):  Research ─────────────┐
                                       Rocket Ships R1 ──────┤ (hull bounds export)
                                       Track Mesh  T1 (surface API, flat-compatible)
Phase 1:  Drive Feel D1–D4 (free steering)  ← needs T1 API stub + R1 bounds + Research numbers (defaults OK if late)
Phase 2:  Track Mesh T2–T4 (elevation, banking, walls/band, checkpoints)  ← built against D1's surface use
          Drive Feel D5–D6 (tune on new tracks, wrong-way/respawn)
Phase 3 (parallel once D1 lands):  Item Juice · Exhaust FX · Rocket Ships R2 · Spike Art · Arcade HUD
Phase 4:  QA gate → single Build Preview upload
```

- Drive Feel D1 is the critical path. Nobody else edits `simStep` (`spike3d.ts:2736-3006`) while D1 is open.
- Track Mesh ships the `surfaceAt` API **first, flat** (returns today's y, bank 0), so Drive Feel can code against it. Then hills/banking land behind it.
- Item Juice, Exhaust FX and Arcade HUD can prep assets in Phase 0–1, but their `spike3d.ts` hook edits go in after D1 merges.

---

## 1. Drive Feel (owner of the drive model) — `spike3d.ts`, `spikeFeelExtras.ts`, writers in `spikeTrack.ts` / `spikeRivals.ts` / `spikeItems.ts` glue

**D1 (P0, Phase 1) — Replace the rail with a free-heading kart.**
- New player state: world `pos`, `heading` ψ, planar `vel`, `yawRate`, `steerSmoothed`, `driftDir`. `speed` stays signed along the nose; accel/brake/coast/boost code `2780-2792` stays as is.
- Yaw from steering: `yawRate = steerSmoothed · YAW_MAX(|v|)`, `STEER_RAMP_S` ≈ 0.1, `YAW_MAX` = 0 at 0 m/s, peak ~10–14 m/s, ~1.75 rad/s at 26 m/s (Research may replace these).
- Grip/slide: `vel` turns toward the nose at `GRIP_RATE` ≈ 9/s. Scrub `speed −= SCRUB·|sin slip|·speed·dt`.
- `pos += vel·dt`, then project with `trackEdgeInfo(pos)` → set `tParam`, `lateral` (with a Δt guard so it can't jump to another layer or across the infield). `trackCurve` is used **only** for progress, laps, AI, placement, wrong-way and respawn.
- Pose: `y = surfaceAt(t, lateral).y + 0.55`, hull up = surface normal, yaw = ψ, visual roll from `yawRate·speed` (not from lateral position).
- Remove from the player path: `LATERAL_SPRING`, `STEER_RATE`/`RUBBER_GRIP`/`RUBBER_SLIP` slide, `wideSteer`, `driftEdgeSteerMul`, the lateral lerp/clamp/`hitWall` block (`2819-2865`), rail placement/nose (`2906-2938`). Keep them only behind `setLegacyLateral` for A/B.
- Convert writers to world space: rival `lateralNudge` (`2884-2890`), magnet `nudgePlayerLateral` (`1972`), respawn (`2949`, also set ψ = tangent and `vel` along it), debug `warpToT` (`3133`).
- Done check (all via `?spikeDebug` `stepFixed` + `shipPose()` / `driveState()`):
  - Hold **only W** into the Highway hairpin (r 19, `spikeCourses.ts:78`): the ship leaves the asphalt or hits the wall. Same on Olympus (r 18) and Belt (r 19).
  - Parked (speed 0), hold A for 1 s: position changes < 0.05 m (no crab).
  - Steer to 3 m off centre on a straight, release A/D: 2 s later still within 0.3 m of that offset.
  - With steering, the hairpin can be taken cleanly at ≥ 70% lock without touching the wall.
  - `yawErrDeg` (`3118`) now moves when you steer on a straight (proves heading ≠ tangent).
  - Lap count, race positions, rival AI, coins, item boxes and dash pads all still work over a 3-lap GP (no false laps, no stuck positions).

**D2 (P0, Phase 1) — Real drift (slip angle + outward slide), same timer.**
- Start rule unchanged (Shift + |v| ≥ `DRIFT_MIN_SPEED` + steer ≠ 0). Lock `driftDir` at start. `yawRate = driftDir·DRIFT_YAW_BASE + steer·DRIFT_YAW_TRIM`. `DRIFT_GRIP_RATE` ≈ 2.5/s so `vel` lags the nose. Keep `DRIFT_SPEED_DRAG` 3.2.
- `driftCharge += dt` exactly as now. MT release through `startBoost` exactly as now.
- D2b (**APPROVED by Unity 2026-10-09, required**): drift continues while Shift is held even if A/D is released (MK-style); drift ends only on Shift release or speed < `DRIFT_MIN_SPEED`. Charge tiers unchanged.
- Done check: steady drift slip angle between 20° and 35° (`shipPose().slipDeg`). Steer-in gives a tighter radius than steer-out (measurable). Blue/orange/pink fire at 0.55/1.15/1.85 s (`mtAll` log). `sfxBoost`/`sfxMiniTurbo` still empty.

**D3 (P0, Phase 1) — Hard walls + real off-road band.**
- Road edge `hw` → `OFFROAD_BAND_M` (start 3 m, existing `OFFROAD_KNOBS` cap 0.55 / drag 40) → wall. Wall: push `pos` out along the edge normal, cancel the inward velocity with `WALL_RESTITUTION` ≈ 0.25, `speed *= 1 − WALL_SPEED_LOSS·sin θ` (head-on ~0.5, grazing ~0.05–0.1), `sfxBump`, emit a `wallHit {angle, pos}` event for Exhaust FX.
- `Sfx.setEngine(..., surface)` gets the real surface ("asphalt" / "offroad"). Audio branch is under Arcade HUD H2.
- Done check: driving straight into the wall at 20 m/s at 60° loses ≥ 35% speed and bounces back. A 5° graze loses ≤ 10% and keeps you moving. You can drive on the off-road band at ≤ 55% top speed (boost still punches through). You can never pass the wall.

**D4 (P0, Phase 1) — Chase camera behind the nose.**
- `ψcam` follows ψ at `CAM_YAW_FOLLOW` ≈ 5.5/s, blends ~30% toward the velocity direction while drifting. Keep `CAM_BACK` 7, `CAM_HEIGHT` 3.05, `CAM_LOOK` 4.6, `CAM_LOOK_Y` 1.1, FOV 55/58.5, boost follow.
- Done check: steady state on a straight, camera forward vs ship nose ≤ 5°. When you turn on a straight, the camera turns only because the nose turned (no camera motion with steer released on a straight). The camera never clips through walls on the hairpin.

**D5 (P1, Phase 2) — Retune on Track Mesh's real hills/banking.**
- Bank adds grip in banked corners (lateral-g relief proportional to `sin bank`). Crests: ship stays on the surface (no airtime this round). Recheck yaw/grip numbers against the Research page.
- Done check: hairpin on each theme is takeable flat-out with a good drift line, and not with W alone. No airtime or sinking through the road anywhere over 3 laps (`pos.y − surfaceY` within ±0.05 m).

**D6 (P1, Phase 2) — Wrong-way, respawn, spin-out consequences.**
- Wrong way = `fwd·tangent < −0.3` at > 3 m/s → banner after 1 s, respawn only after 6 s (or Track Mesh's call). Reversing a few metres never respawns.
- Wire Item Juice's new `onPlayerSpin` hook: speed × 0.3, steering locked 0.9 s (`SPIN_DURATION`), heading restored after.
- Done check: driving backwards 3 s shows WRONG WAY and does not respawn. Hold S for 2 s from a stop: no respawn. A mine hit drops speed to ≤ 35% and A/D does nothing for ~0.9 s.

---

## 2. Track Mesh — `spikeCourses.ts`, `buildKenneyTrack.ts`, `spikeTrack.ts` (track side), `spikeOffroad.ts` ground hug

**T1 (P0, Phase 0) — Surface API for the new drive model (ship flat first).**
- Export `surfaceAt(t, lateral) → { y, normal, bankRad }` and `frameAt(t) → { pos, tangent, right (banked), up }` on `trackCurve.userData`. Version 1 returns today's flat values (bank 0).
- `trackEdgeInfo` gets a `hintT` / max-Δt option so the projection stays on the current section.
- Done check: Drive Feel can call `surfaceAt` at 60 Hz for 8 racers with frame time unchanged (± 0.3 ms). Flat version reproduces today's ship height within 0.01 m.

**T2 (P0, Phase 2) — Elevation you can feel.**
- Replace the `elev` functions (`spikeCourses.ts:88, 116, 145`; today 1.21 / 3.60 / 0.30 m p2p). Bar until Research replaces it: **Highway ≥ 12 m, Olympus ≥ 25 m, Belt ≥ 8 m** peak-to-peak. Max grade ≤ ~10%. Crest vertical radius ≥ v²/g ≈ 70 m at 26 m/s so the stick-to-surface kart never needs airtime. At least one crest per course that hides the road beyond it.
- Keep lap 700–800 m, one straight, one S, one hairpin, `halfWidthAt`, the four `pickupHints`, the width zones.
- Done check: sampled p2p meets the bar. Overhead + chase frame per theme shows a crest hiding the road. Lap length is within 700–800 m. Seam check 0 gaps. Off-road ground disc still hugs the road (no floating or buried edges).

**T3 (P0, Phase 2) — Banking that rolls the surface, not just the ship.**
- Bank profile per course: hairpin 12–18°, S 6–10°, ramped over `EASE_M` (8 m) or longer. Road cross-section built from the banked `right` vector. `surfaceAt` returns the banked height across the width. Rivals and pickups use the same.
- Done check: chase frame on each hairpin shows a visibly tilted road. A ship parked at the outer edge sits on the surface (gap ≤ 0.05 m). Hull roll matches the road bank within 2° when stationary.

**T4 (P0, Phase 2) — Walls, off-road band, and lap integrity for free driving.**
- Place low coloured barriers at `hw + OFFROAD_BAND_M` (Drive Feel D3 value) with a visible off-road band. **No tall white posts or lamps.**
- Check the minimum gap between non-adjacent road sections (Highway infield dent, Belt hook under the top run). Where two bands would touch, add a centre barrier.
- Add 3–4 ordered sector checkpoints to `LapTracker` (`spikeTrack.ts:162-201`). A lap only counts if every sector was passed in order.
- Retune `LOST_MARGIN` / `lostSeconds` (`spikeTrack.ts:254-273`) to the new band (today they can't fire).
- Done check: no point on any course lets you cross from one road section to another without a barrier. A deliberate infield cut on Highway does not count a lap. Barrier height ≤ 1 m. No white posts in a start-line shot.

---

## 3. Spike Art — `spikeDecor3d.ts`, `spikeOffroad.ts`

**A1 (P1, Phase 3) — Landmark scale.** Raise arches, stands and the Olympus/Belt landmarks so at least one non-lamp prop per theme is ≥ 2× ship height (ship ≈ 2.3 m span, ≈ 1 m tall). Props stay instanced. No lamp posts.
- Done check: start-line shot per theme has a non-lamp prop taller than 2× the ship.

**A2 (P1, Phase 3) — Off-road band and ground that read as drivable.** Give the new off-road band (T4) its own surface look (dirt/regolith/neon grid per theme), and break up the single repeating ground plane within 40 m of the road (second texture or terrain variation).
- Done check: chase frame shows a clear road → band → barrier read. Ground beside the road isn't one tile repeating to the horizon.

**A3 (P2, Phase 3) — Barrier art.** Theme-coloured low barrier mesh/material for T4 (≤ 1 m, never white posts), plus the hit-flash material for Exhaust FX wall sparks.
- Done check: barrier visible at 60 m from the chase cam. Draw calls on the Highway start line ≤ 80.

---

## 4. Item Juice — `spikeItems.ts`, `spikeHud.ts` item face

**I1 (P0, Phase 3) — Hits must cost the player.** Add `onPlayerSpin(phase)` / `slowPlayer(mul, lockS)` to the `createSpikeItems` opts (`spikeItems.ts:261-276`). Call it from `doSpinout` (`~2054`). Drive Feel D6 wires it.
- Done check: a mine, slick or laser hit drops player speed to ≤ 35% and blocks steering ~0.9 s. Shield still blocks it.

**I2 (P1, Phase 3) — Replace emoji icons.** Swap `SPIKE_ITEMS[*].icon` emoji (`107-172`) and `spikeHud.ts:378-379` `iconFace` for small sprites or mesh renders.
- Done check: item slot and roulette show no emoji glyph for any of the 10 items.

**I3 (P1, Phase 3) — No dead AI rolls + fair AI items.** Boost/star/magnet are `aiNoop` today (`86-97, 2577-2580`). Add a rival speed hook (`rivalField.boostRival(i, sec, mult)`) or take those three out of the AI table. Use the **owner rival's** speed, not the player's (`2583`). Optional: tie AI rolls to that rival actually passing an item box.
- Done check: across a 3-lap GP `stats().aiNoop === 0`, and a rival in 2nd fires whatever it rolled.

**I4 (P2, Phase 3, after D1) — Aim in the world.** Player laser starts along the player's **heading** and blends to the spine after ~10 m. Magnet pull is applied by spike3d in world space (D1). Projectile/contact widths use Rocket Ships' exported bounds.
- Done check: facing 20° off the spine, a fired laser visibly leaves at that angle. A laser still misses a racer who steers off its line.

---

## 5. Exhaust FX — plume / spark block in `spike3d.ts` (`~846-1810`), leveller `1641-1671`

**E1 (P0, Phase 3, after D1) — Leveller follows the surface.** `levelShipVisuals` builds from the surface normal (`surfaceAt`) and the drive heading instead of world up + `lookAhead`.
- Done check: on a 10% grade and a 15° bank, plumes sit on the aft face and hull pitch/roll match the surface within 2° (`shipPose().hullPitchDeg`, `hullUpY`).

**E2 (P1, Phase 3) — Ground drift sparks.** Sparks or ribbon at hull/ground level, blue → orange → pink as `driftCharge` crosses 0.55 / 1.15 / 1.85 (read-only of the existing constants). Keep the nozzle spark palette.
- Done check: a drift held past each threshold changes the ground spark colour at that exact time. `sfxBoost`/`sfxMiniTurbo` still empty.

**E3 (P2, Phase 3) — Wall scrape + boost flame.** Sparks on D3's `wallHit` event (scale with angle). A longer, hotter plume on boost/MT. No new boost one-shot sound.
- Done check: wall graze shows sparks at the contact side. Boost plume is visibly longer than cruise.

---

## 6. Rocket Ships — `spikeShips.ts`, footprint constants in `spikeRivals.ts`

**R1 (P0, Phase 0) — Export real hull bounds.** Export measured `playerVisual` and each rival's width/length/height (`spikeShips.ts:694` already computes `width/length/height`). Player wing geometry reaches x = ±1.16 m (`384`) → span ≈ 2.3 m.
- Done check: exported player width is within 10% of the measured box. Keep thrusterL upper / thrusterR lower.

**R2 (P1, Phase 3) — Real contact footprint.** Replace `SHIP_WIDTH_M` 1.0 / `HIT_LAT` 0.6 / `HIT_LONG_M` 1.7 / `SEP_LAT_M` 2.1 (`spikeRivals.ts:103-141`) with values from R1. Player↔rival contact returns a world-space push (Drive Feel applies it) and the player can actually shove and be shoved.
- Done check: two rivals never sit with wings overlapping > 0.1 m. Side-swiping a rival moves both ships visibly (≥ 0.5 m). The player no longer passes through a rival's wing.

**R3 (P2, Phase 3) — Rival nose and surface pose.** Rival visual yaw from `latVel/speed` (+ drift yaw), `y` and roll from `surfaceAt` (banking) in `place()` (`spikeRivals.ts:792-830`).
- Done check: rivals lean into the banked hairpin with the road and their noses point where they're moving (≤ 5° error).

---

## 7. Arcade HUD — `spikeRace.ts`, `spikeHud.ts`, `audio.ts`, `components/game-app.tsx`

**H1 (P1, Phase 3) — Correct place at READY.** During countdown set `placeNow` from `cfg.position()` (`spikeRace.ts:122, 360-367`). Don't move the player to pole.
- Done check: READY on Highway GP reads **8th** while the pack is ahead.

**H2 (P1, Phase 3) — Race music + off-road engine.** `startBed` (`audio.ts:308-314`) plays `SONGS.highway/olympus/belt` for a 3D race and stops on exit (title bed comes back). Add an off-road branch to `setEngine` (`213-222`) for D3's surface value. `sfxBoost`/`sfxMiniTurbo` untouched.
- Done check: a race plays its theme bed, and leaving returns to the title bed. Engine audibly changes on the off-road band. `sfxBoost` and `sfxMiniTurbo` are still `{}`.

**H3 (P2, Phase 3) — WRONG WAY banner + touch boost.** HUD banner for D6's wrong-way state. Add a boost pad to the touch bar (`spike3d.ts:2455-2459`). Fix coin count freezing at the finish.
- Done check: banner appears within 1 s of driving backwards. Touch shows a boost pad that fires `startBoost`.

**H4 (P3, later round) — Course preview flyover, cup ceremony, replay.** Not this round unless everything above is green. Scope it only.

---

## 8. Research — `docs/mk8-bar.md` only (no gameplay code)

**S1 (P0, Phase 0) — Cited numbers for the free kart.** Yaw rate at full stick at speed (or min turn radius), drift slip angle, camera distance/height/lag, wall speed loss by impact angle, off-road speed cap, banking angles and elevation range of one or two real MK8 courses. Every number has a source. If the citations disagree with T2's 12 / 25 / 8 m bar, the citations win. State in writing that **0.55 / 1.15 / 1.85 s stays**.
- Done check: file exists, every number has a source link, and it doesn't tell anyone to retune mini-turbo charge or boost cooldown.

---

## 9. QA gate (before the single Build Preview upload)

Run on all three themes, GP mode, normal AI, 3 laps, desktop + touch emulation. Use `?spikeDebug` harness checks, then a clean run **without** `?spikeDebug` in the URL.

| # | Check | Pass |
|---|---|---|
| Q1 | W-only into each hairpin | Leaves asphalt or hits the wall, every theme |
| Q2 | Hold a lane | 3 m offset held ±0.3 m for 2 s with no input |
| Q3 | No crab at 0 m/s | < 0.05 m movement from A/D while parked |
| Q4 | Drift | Slip 20–35°. MT tiers fire at 0.55 / 1.15 / 1.85 s exactly |
| Q5 | Walls | Head-on loses ≥ 35% and bounces back. Graze ≤ 10%. Never passes the wall |
| Q6 | Camera | ≤ 5° to the nose on straights. No wall clipping |
| Q7 | Laps & places | 3-lap GP finishes; infield cut does not count; READY shows 8th; final placing matches standings |
| Q8 | Wrong-way / respawn | Banner shows; no respawn from a short reverse; off-course respawn lands on road facing forward |
| Q9 | Track | Elevation bar met (or Research's), banked hairpins, lap 700–800 m, 0 seams, no road-to-road gaps without a barrier |
| Q10 | Items | No emoji; `aiNoop` 0; hits cost speed/steer; shield blocks |
| Q11 | Contact | No wing overlap > 0.1 m; shoves visible |
| Q12 | FX/Audio | Ground sparks tier colours; wall sparks; race bed per theme; off-road engine; `sfxBoost` / `sfxMiniTurbo` still empty |
| Q13 | Locks | Diff shows `DRIFT_CHARGE_*`, `DRIFT_MIN_SPEED`, `BOOST_COOLDOWN` unchanged; no white posts/lamps; no Publish |
| Q14 | Perf | Highway start line ≤ 80 draws; 60 fps on the test machine over a full race |
| Q15 | Regression | Time Trial, Coin Hunt, free drive, pause/restart/quit, theme switch all work |

Only when Q1–Q15 pass: **one** Build Preview upload. **Never Publish.**

## Addendum G: Grok feel pass (APPROVED by Unity 2026-10-09, required in round 3)
Source: rally-uploads/grok-r3/grok-reply.md. Do not change: drift tiers 0.55/1.15/1.85 s, DRIFT_CHARGE_*, DRIFT_MIN_SPEED, BOOST_COOLDOWN 1.8 s, boost stays engine-rev only, D2b Shift-hold drift.

**Drive Feel (owns simStep):**
- G1 Drift hop: a short hop when Shift is pressed; drift direction is locked by the steer input during or just after the hop.
- G2 Drift steering range: in a drift, steering moves the slide between soft (about 28°) and hard (up to about 46°), with a drift radius of about 15–18 m at top speed. Faster charge only in the hard zone.
- G3 Speed-based turning: about 50°/s at top speed (26 m/s, about a 30 m radius), up to about 110°/s near 10 m/s, and about 0 below 3 m/s. Travel direction lags the nose slightly, with mild understeer in normal driving. The 19 m hairpin should need a drift.
- G4 Acceleration: front-loaded, about 3 s to top speed (it's a linear 1.3 s now). Top speed stays 26 m/s.
- G5 Walls by hit angle: under 25°, speed ×0.92 and slide along the wall. 25–55°, speed ×0.70 and push off about 2 m/s. Head-on, speed ×0.40, bounce about 4 m/s and 0.15 s of steering damp. Separate from the item-hit penalty (0.33 speed, 0.9 s lock).
- G6 Off-road: speed cap at 0.70 / 0.50 / 0.30 of top speed for shoulder / medium / deep. Off-road cancels a mini-turbo or slipstream (only star or mushroom ignore it), and deep off-road cancels a drift.
- G7 Airtime: leave the ground over crests (gravity about 30 m/s²) instead of sticking to the elevation curve, with a clean landing.
- G8 Camera: boost kick of about 10° (it's 3.5° now), look along the direction of travel, and no clipping into hills.
- G9 Braking in a drift drops the charge.

**Track Mesh:** expose off-road depth zones (shoulder / medium / deep) through surfaceAt, and make sure the T2 hill crests can launch at 26 m/s (G7) without leaving the ship stuck in the air at checkpoints.
**Spike Art:** visually distinguish the three off-road depths. Swap the single repeating dirt texture for variants, and keep props larger than about 2.6 m.
**Exhaust FX / Arcade HUD (phase 3):** hop puff and landing dust; off-road HUD and audio for each depth.
**QA gate:** add checks for G1–G9.

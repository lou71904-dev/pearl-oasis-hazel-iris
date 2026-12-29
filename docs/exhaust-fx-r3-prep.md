# Exhaust FX — round 3 prep (E1 / E2 / E3)

Status: **prep only, local only.** Exhaust FX did not edit `src/game/spike3d.ts`. Drive Feel's D1 edits are in progress there, and that file's mtime changes come from them. No other bot's file edited. Nothing uploaded or published. No sound added (`sfxBoost` / `sfxMiniTurbo` untouched).

## Files

| File | What |
|---|---|
| `src/game/spikeExhaustR3.ts` | New module. E1 leveller (`surfaceShipQuaternion`, `applySurfaceLevel`, `hullPoseReadout`, `getSurfaceAt`), E2 + E3 sparks (`createExhaustR3`), ship dims from Rocket Ships R1 (`shipDims`). |
| `tools/exhaust-r3/e1-test.ts` | Node test: E1 on 10% grade + 15° bank, plume axis = aft face; E2 tier switch timing + colour. |
| `tools/exhaust-r3/readLocks.ts` | Reads `DRIFT_CHARGE_BLUE/ORANGE` and the `PAL_*` spark colours out of `spike3d.ts` source (read-only), so the tests/harness carry no copied numbers. |
| `tools/exhaust-r3/harness/{index.html,main.ts}` | Dev-only bare three.js harness (real Rocket Ships player hull, read-only import). |
| `tools/exhaust-r3/build.mjs` | Bundles test + harness with vite's API (`configFile: false`, no dev server) into `/tmp/exhaust-r3-build/`. |
| `tools/exhaust-r3/shoot.mjs` | Playwright screenshots (files served via `page.route`, no port). |
| `tools/exhaust-r3/tsconfig.json` | tsc for the tool files. |
| `docs/shots/exhaust-r3-prep/*` | Shots + `e1-test-results.json` + `harness-results.json`. |

Run: `node tools/exhaust-r3/build.mjs && node /tmp/exhaust-r3-build/test/e1-test.mjs $PWD && node tools/exhaust-r3/shoot.mjs`

## Dependencies: state at 2026-10-09 ~13:15 ET (both landed mid-pass; the module now matches them)

- **T1 `surfaceAt`: landed** in `spikeCourses.ts`. `surfaceAtOf(curve): SurfaceAt` with `SurfaceAt = (t, lateral, out?: SurfaceSample) => SurfaceSample` and `SurfaceSample = { y: number; normal: THREE.Vector3; bankRad: number }`. It uses `curve.userData.surfaceAt` when present and otherwise builds a flat one, so it is never null. There is also `frameAtOf(curve): (t, out?) => { pos, tangent, right, up }`. v1 is flat (bank 0 on all three courses, checked over 64 samples each). `getSurfaceAt()` in our module is a thin wrapper over `surfaceAtOf`.
- **D3 `wallHit`: defined** in `spikeFeelExtras.ts`: `onWallHit(cb) => unsubscribe`, `emitWallHit(e)`, and `WallHitEvent = { angle: number /* rad, 0 = graze */; pos: THREE.Vector3; side: number /* +1 = right wall */; speedBefore: number; speedAfter: number }`. `spike3d.ts` imports `emitWallHit`, but at the time of writing no call site exists yet because D1/D3 is still in progress. Our `WallHitEvent` is a superset with optional fields, and `acceptsD3WallHit` checks assignability at compile time. Spark scale uses `speedBefore`, and the trailing velocity uses `speedAfter`.
- **R1 bounds: landed.** `shipDims()` imports `getShipBounds(PLAYER_SHIP_ID)` / `getShipFootprint(...)`: halfWidth **1.168**, tailZ **1.038**, wing band centre Z **0.681**. The fallback of 1.15 / 1.0 / 0.6 is used only if the lookup throws.
- **Drift tiers:** `DRIFT_CHARGE_BLUE` / `DRIFT_CHARGE_ORANGE` are **module-local consts in spike3d.ts** (not exported), so the module can't import them without editing spike3d. The factory takes them as `tiers: { blue, orange }`, and spike3d passes its own constants in, so no numbers are copied. `DRIFT_CHARGE_PINK` is imported from `spikeFeelExtras`. The palette works the same way: `PAL_*` live inside the spike3d closure, so spike3d passes `PAL_*.spark` in. The nozzle palette is not touched.

## Conventions

Ship model −Z nose, +Z aft, +X right; plumes fire along hardpoint +Z. Heading ψ: forward = `(sin ψ, 0, cos ψ)` — same angle as today's `shipGroup.rotation.y = atan2(fx, fz)`. Ship right = `forward × up` (as `right.crossVectors(tangent, up)`), steer/lateral/driftDir > 0 = right, so a right drift sprays on the left.

E1 nose = the in-surface direction whose horizontal part is exactly ψ (so yaw is exact and pitch = surface grade along the nose). Hull up = surface normal. Optional visual roll uses today's sign (`shipGroup.rotation.z`, applied as −roll about local +Z). Road bank comes from the normal, so `roll` should be only the extra lean (D1: `k·yawRate·speed`). `applySurfaceLevel` reads the group's *world* quaternion, so whatever pose tick/D1 gives `shipGroup` (including the old π-flip branch) is corrected.

## E1 test numbers (`docs/shots/exhaust-r3-prep/e1-test-results.json`)

| Case | surface pitch / bank | hull pitch / roll | up vs normal | yaw err | plume axis vs aft | nozzle aft |
|---|---|---|---|---|---|---|
| (all synthetic surfaces below) | | | | | | |
| 10% grade + 15° bank, ψ 0, identity group | 5.711° / 15.000° | 5.711° / 15.000° | 0.0000° | 0.0000° | 0.0000° | 1.032 m |
| same, ψ 37°, π-flipped group | 5.711° / 15.000° | 5.711° / 15.000° | 0.0000° | 0.0000° | 0.0000° | 1.032 m |
| −10% grade, −15° bank, ψ −120°, arbitrary tick pose | −5.711° / −15.000° | −5.711° / −15.000° | 0.0000° | 0.0000° | 0.0000° | 1.032 m |
| flat / pre-T1 (world up), ψ 200° | 0 / 0 | 0 / 0 | 0 | 0 | 0 | 1.032 m |

Real T1 `surfaceAt` (Highway / Olympus / Belt, 64 samples each at lateral 2 m, heading = tangent): hull up vs normal **0.0000°**, pitch error **0.0000°**. v1 is flat, so bank is 0 everywhere and the real banking check waits for T3.

E3 with Drive Feel's event shape: `side +1` puts the spawn on the right wingtip (x −1.168 at ψ 0), and `side −1` on the left (x +1.168). The spark count scales with angle: a 5° graze gives 17 and a 60° hit gives 51 (head-on max 56).

`hullUpY` on the tilted case = 0.9611 (= cos of the combined tilt). Hull lift = `HULL_Y` along the normal (error < 1e-15 m). Bar was 2°; error is 0.000°. Visual roll +0.2 rad on flat → 11.459° hull roll.

E2 timing (dt 1/60, `driftCharge += dt`): ground spark tier switches to blue at charge **0.5500**, orange at **1.1500**, pink at **1.8667** (the first frame with charge ≥ 1.85; frame 111 is 1.8499… from float accumulation). In every case it's the same frame the nozzle/HUD `>=` test flips. Pink colour = `PAL_PINK.spark` 0xff5fd2.

## E3 boost / MT plume — already satisfied, no change

Existing Grok r1 block in `updateExhaustFx` (spike3d.ts ~1747-1751, 1778-1799). Plume length = sheath Z scale on a unit-length lathe (metres):

| State | Length (m) | Notes |
|---|---|---|
| cruise, parked/moving slowly | 0.62 | `0.62 + speed01·0.16 + charge·0.12` |
| cruise, top speed | **0.78** | (+0.12 max while drift-charging) |
| boost / orange or pink MT | **2.10** | ≈ **2.7×** cruise at top speed |
| hyper (boost and speed01 > 0.82) | 2.35 | |
| blue MT | 1.85 | `2.10 × 0.88` |

Heat on boost: sheath intensity 1.10 → 1.40, core 1.05 → 1.50, mouth 1.0 → 1.5, wobble 0.10 → 0.18, girth only +12%, palette IDLE → BOOST (white-hot core). Done check "boost plume visibly longer than cruise" holds with no edit.

## Cost

E2 + E3 share one world-space spark pool (cap 320): **+2 draw calls** (Points heads + LineSegments streaks) only while sparks are alive, **0** when idle. Harness frames: 8 calls total incl. ground, ship (4) and 2 harness plume cones. No instancing or merging needed (lock 7).

## Hook plan for spike3d.ts — AFTER D1 merges (Exhaust FX block only, nothing in `simStep`)

D1 work-in-progress identifiers (spike3d.ts ~2000-2040): `fd.heading` (ψ, nose = (sin ψ, 0, cos ψ), right turn = ψ decreasing, same as ours), `fd.driftDir`, `fd.vx/fd.vz`, `fdSurf` (a reused `SurfaceSample`), `fdSurfaceAt`. Re-check them when D1 merges. `visualRoll` is whatever lean D1 ends up writing (today that's `shipGroup.userData.bank`).

**1. Import** (top of file):
```ts
import { createExhaustR3, applySurfaceLevel, shipDims } from "./spikeExhaustR3";
// add to the existing spikeFeelExtras import list:  onWallHit,
// PLAYER_SHIP_ID is already imported by D1 (spikeShips)
```

**2. Create** (inside the Exhaust FX block, right after `tierPal` ~line 942; `scene`, `trackCurve`, `HULL_Y` already exist above):
```ts
const exhaustR3 = createExhaustR3({
  parent: scene,
  tiers: { blue: DRIFT_CHARGE_BLUE, orange: DRIFT_CHARGE_ORANGE, pink: DRIFT_CHARGE_PINK },
  driftColors: { gray: PAL_GRAY.spark, blue: PAL_BLUE.spark, orange: PAL_ORANGE.spark, pink: PAL_PINK.spark },
  wallHot: PAL_BOOST.spark,
  wallCool: PAL_IDLE.spark,
  dims: shipDims(PLAYER_SHIP_ID, HULL_Y),
});
// D1 refreshes fdSurf every simStep (fdSurfaceAt(t, lateral, fdSurf)); reuse it, no extra query.
const fxSurfN = () => fdSurf.normal;
```

**3. Replace `levelShipVisuals` internals** (1641-1671 → the whole body):
```ts
const levelShipVisuals = () => {
  applySurfaceLevel(
    { group: shipGroup, hull: hullRoot, hardpoints: thrusterHardpoints, shield: shieldMesh, shieldShards, hullY: HULL_Y },
    { normal: fxSurfN(), heading: fd.heading, roll: (shipGroup.userData.bank as number) ?? 0 /* or D1's visual roll */ },
  );
};
```
The `_fx*` temporaries at 1630-1640 become unused and can go.

**4. Per frame** (in `updateExhaustFx`, right after the `tier` computation ~1688; reuse the nozzle's `charging` so ground and nozzle colours flip on the same frame):
```ts
exhaustR3.update(dt, {
  drifting: charging, driftCharge, driftDir: fd.driftDir, heading: fd.heading,
  shipPos: shipGroup.position,
  groundY: fdSurf.y,                         // D1: ship y = surfaceAt.y + 0.55
  normal: fxSurfN(), speed01,
  shipVel: { x: fd.vx, y: 0, z: fd.vz },     // optional; derived from position delta if omitted
});
```

**5. `wallHit` subscription** (next to the Item Juice `onShield` subscription ~888-918):
```ts
const fxWallUnsub = onWallHit((ev) => {
  exhaustR3.wallHit(ev, { pos: shipGroup.position, heading: fd.heading, normal: fxSurfN(), groundY: fdSurf.y, vel: { x: fd.vx, y: 0, z: fd.vz } });
});
```
If D3 passes the contact point in `pos` (≥ 0.5 m from the ship), it's used as-is. If it passes the ship point, the sparks move to the wingtip on `ev.side` (R1 halfWidth 1.168 at wing-band Z 0.681). The `fd` / `fdSurf` declarations sit at ~2000-2025, below the Exhaust FX block. Because the closures read them lazily, the create and subscribe lines can stay in our block. If TDZ ordering bites, move those lines just after the `fd` declaration.

**6. Dispose** (in `disposeExhaustFx`, 1612-1620):
```ts
exhaustR3.dispose();
fxWallUnsub?.();
```

## Done checks (after hooking)

- **E1**: `?spikeDebug` `shipPose()` on a 10% grade and a 15° bank (T2/T3): `|hullPitchDeg − trackSlopeDeg| ≤ 2°`, hull roll vs bank ≤ 2°, plumes on the aft face (visual + `levellerCorrectionDeg` sane). Before T2/T3 exist: flat track, `hullUpY` 1.000 and the same look as today.
- **E2**: hold a drift with `stepFixed`. The ground spark tier (`exhaustR3.driftTier()`) flips on the same frame as the nozzle `tier` at 0.55 / 1.15 / 1.85 s. Colours equal `PAL_*.spark`. `sfxBoost` / `sfxMiniTurbo` still `{}`.
- **E3**: a 5° wall graze shows sparks on the contact side. A head-on hit shows a bigger fan. Boost plume 2.10 m vs cruise 0.78 m (unchanged code).
- **Perf**: Highway start line +0 draws idle, +2 while sparks are alive (≤ 80 total).
- `npx tsc --noEmit` clean. No `DRIFT_CHARGE_*`, `DRIFT_MIN_SPEED` or `BOOST_COOLDOWN` diff.

## Shots (`docs/shots/exhaust-r3-prep/`)

`e1-rear.png`, `e1-side.png` (today's world-up hull vs E1 on the same tilted plane), `e2-tier1-gray.png`, `e2-tier2-blue.png`, `e2-tier3-orange.png`, `e2-tier4-pink.png`, `e3-graze.png` (6°, sustained), `e3-headon.png` (70°, single hit).

## Hook applied (2026-10-09; spike3d.ts slot handed to Item Juice at 16:47 ET, so later fixes live in spikeExhaustR3.ts + tools only)

### spike3d.ts hunks (Exhaust FX block + hook points only; nothing in `simStep`)
Backups: `/workspace/_exhaust_r3_hook/spike3d.ts.{bak,pre-edit,pre-edit2,pre-edit3}`. A diff against `pre-edit3` shows only our 4 hunks inside the block (Drive Feel / Item Juice edits are all below line 2000).
| Lines (as of 16:50 ET) | What |
|---|---|
| 31–32 | imports: `onWallHit` (spikeFeelExtras), `createExhaustR3, createSurfaceLeveller, leanFromBank, onShipContact, shipDims, type ShipContactEvent` |
| 950–976 | after `tierPal`: `createExhaustR3({...})`, `fxVel`, `fxWallUnsub = onWallHit(...)`, `fxContactUnsub = onShipContact(...)`, `fxRivalTap` / `fxContactQ`, DEV `?spikeDebug` `window.__exhaustR3` (incl. `airborne()`, `blending()`) |
| 1646–1649 | `disposeExhaustFx`: `exhaustR3.dispose(); fxWallUnsub(); fxContactUnsub();` |
| 1659–1683 | E1 leveller: `fxLevelRig`, `fxNormal`, `fxHeading`, `fxGroundY`, `fxKickers`, `fxAirborne`, `fxLeveller = createSurfaceLeveller()`, `levelShipVisuals(dt)` |
| 1686 | `levelShipVisuals(dt)` call in `updateExhaustFx` |
| 1701–1720 | `updateExhaustFx`: lazy pass-through wrapper on `rivalField.update` (collects `RivalFrameResult.contacts`), drain to `exhaustR3.shipContact`, `exhaustR3.update(dt, {..., airborne: fxAirborne()})` |

### Ship contacts (Rocket Ships R2, merged by Drive Feel)
- `RivalFrameResult.contacts` is the **return value** of `rivalField.update()`. spikeRivals sets `contactEvents.length = 0` at the start of every update and returns `contactEvents.slice()`. So it is **cleared every frame**, and it only carries `impulse > 0` (first-frame) contacts, both rival↔player and rival↔rival.
- We read it through a pass-through wrapper installed inside our block. Rocket Ships needs **no line**. `emitShipContact(ev)` is still exported as an alternative sink.
- Thresholds (`CONTACT_SPARK_KNOBS`): `IMPULSE_MIN = 1.0` (nothing below, no cooldown started), `IMPULSE_FULL = 5.0` (44 sparks), count = round(44·x²) with x = (imp − 1)/4. `PAIR_COOLDOWN_S = 0.3` (pair = an earlier contact within 8 m), `MAX_CAM_DIST = 40` m.

### Airborne / kicker
`fxAirborne()` = Drive Feel flag (`fd.airborne` / `fd.air`, read defensively) **or** hull more than 0.12 m above `fdSurf.y` **or** tParam inside a `userData.kickers` `[tLip, tLand]`. While airborne:
- E2 emits nothing, and no tier burst fires on landing.
- `createSurfaceLeveller` eases the up vector toward world up at 3/s (`LEVELLER_AIR_KNOBS`). After landing it eases back at 14/s and locks exact within 0.5°.

When grounded it is exactly `applySurfaceLevel`.

### Ground-spark floor (fix after the t23 run)
Every spark carries its own floor:
- **Ground (E2) sparks:** at spawn and on every frame, `y = surfaceAt(t, lateral).y + 0.01`, taken at the spark's **own** (t, lateral) (`createCourseProbe`: Newton steps along the tangent from the ship's t, lateral along the banked right).
- **Where the course comes from:** found in the scene (`spikeTrack root.userData.course.id` → `courseFor(id)`, the same geometry as `trackCurve`), so spike3d needs no change.
- **Fallback:** a plane through the spawn point with the road normal.
- **Wall and contact sparks:** spawn at the event pos and use the same per-spark surface floor.

### QA: `tools/exhaust-r3/hook-qa-t23.mjs --theme olympus` (:8083, one headless browser; full run finished 16:5x ET)
Results: `docs/shots/exhaust-r3-hook/t23-olympus-results.json` (+ `-e1-samples.json`, `-kicker-frames.json`, `-live-contacts.json`, `-console.log`, `-network.log`).
- **Course is Olympus** (Time Trial, track olympus): PASS.
- **E1, full lap (80 t × 3 lanes; 8 samples in the kicker window skipped):** pitch err 0.000°, roll err vs surface 0.000°, roll err vs D1 bank 0.000°. Max grade 11.0°, max bank 15°. PASS.
- **E1, hairpin / hill crest (y 22.4 m) / max bank 15°:** all 0.000°. PASS ×3.
- **Plume on the aft face:** plume·nose = −1, hardpoints 1.032 m aft (every set). PASS ×4.
- **E2 sparks on the 15° bank:** below = **0.000 m** (was −0.46 before the per-spark floor; 47 ground sparks). Above = 1.27 m, which still FAILs the ≤ 1.0 m check. The ship was against the wall (lat 8.2) and wall-scrape sparks were in the sample. The harness now isolates E3 for this check, but that re-run is **pending** the shared browser queue.
- **Kicker (Olympus t 0.765–0.780):** the ship *did* leave the surface in this run (gap up to 0.359 m). 30 airborne frames, **0 ground sparks born in the air** (53 outside the window). Hull up-vs-world eased smoothly from 12.0° to 3.1° with no snap, and locked back onto the surface 10 frames after landing. PASS ×2.
  - Per Unity this stays **pending G7** until Drive Feel confirms flight. The harness reports PENDING automatically whenever the gap stays under 0.12 m.
- **Live GP race on highway** (contact isolation on, 25 s chasing rivals): **83 contacts** reached our reader. 52 were within 40 m and 15 spawned sparks.
  - Impulse range: min 0.127, p25 1.62, median 2.60, p90 6.85, max 12.25.
  - Light nudges (< 2.5): 38, ranging 0.13–2.48. 14 were below 1.0 and gave 0 sparks.
  - Example spark counts: 2.14 → 4, 2.46 → 6, 2.96 → 11, 3.53 → 18, 4.47 → 33, ≥ 6 → 44.
  - PASS.
- **Draw calls:** 40 total (fx 0 idle, +2 when sparks are live), ≤ 80. PASS.
- **Console / network:** 0 errors, 0 failed or ≥ 400. PASS.
- **Shots:** `t23-olympus-hill-crest.png`, `t23-olympus-bank-15deg.png`, `t23-olympus-steepest-grade.png`, `t23-olympus-e2-drift-on-bank.png`, `t23-olympus-kicker.png`. `t23-olympus-live-contact.png` timed out under box load.

### Still open
1. Re-run the E3-isolated bank spark check when the browser queue is free:
   `node tools/exhaust-r3/hook-qa-t23.mjs --theme olympus --skipE1 1 --skipContacts 1`
   It writes `t23-olympus-results-fx.json`. Not run because other bots' headless runs were back-to-back for 25+ min.
2. Kicker airtime is formally pending G7, even though the data above already shows flight.
3. Lock deviation (Drive Feel's, not ours): `driftCharge += dt * fd.chargeMul`, and G9 braking resets the charge. The thresholds 0.55 / 1.15 / 1.85 are unchanged.
4. Contact pair cooldown uses an 8 m radius proxy, because the events carry no ship ids.
5. The light-nudge median is 2.6, so the 1.0 threshold lets about 70 % of contacts spark (mostly 1–6 sparks). Raise `CONTACT_SPARK_KNOBS.IMPULSE_MIN` to ~1.5–2.0 if that reads busy.
6. `tools/exhaust-r3/e1-test.ts` (node) currently fails at import: `audio.ts` reads `import.meta.env.DEV`, which is not ours.

# Item Juice: round 3 (I1–I4) in `/workspace/rally-r3/`

Local only. Nothing was uploaded, published, pushed or sent. **`spike3d.ts`, `spikeRivals.ts`, `spikeTrack.ts` and `spikeShips.ts` were not edited by Item Juice.**

## Files changed
| File | Change |
|---|---|
| `src/game/spikeItems.ts` | I1–I4 API and logic (all new opts optional, safe no-op fallback) |
| `src/game/spikeHud.ts` | **only** `iconFace` (lines 378–380): `<img>` sprite instead of emoji text |
| `public/sprites/items-spike/*.png` | new: 10 icons, 128×128 RGBA |
| `scripts/gen-spike-item-icons-r3.py` | new: icon generator (Pillow, `/workspace/.venv-itemjuice/bin/python`) |
| `tools/item-juice-r3-qa.mjs` | new: headless Playwright check |
| `docs/item-juice-r3.md` | this file |

Backups: `artifacts/backups/spikeItems.ts.itemjuice-r3-pre.bak`, `artifacts/backups/spikeHud.ts.itemjuice-r3-pre.bak`.
Locks: no `DRIFT_*`, drift tiers, `BOOST_COOLDOWN`, `sfxBoost` or `sfxMiniTurbo` were touched, and nothing was merged or instanced.

## New `createSpikeItems` opts (all optional)
```ts
onPlayerSpin?: (phase: "start" | "end", durationSec: number) => void; // I1: landed hit only, never on a block
slowPlayer?: (mul: number, lockSec: number) => void;                  // I1: spin 0.3 / 0.9, rival bark 0.6 / 0.45
boostRival?: (i: number, sec: number, mult: number) => void;          // I3: locked spec, see below
isRivalBoosting?: (i: number) => boolean;                             // I3: AI holds boost/star while already boosting
getRivalSpeed?: (i: number) => number;                                // I3: owner speed (fallback: spine-progress estimate)
getPlayerHeading?: () => THREE.Vector3;                               // I4: world forward; laser launches along it
applyPlayerPull?: (worldVec: THREE.Vector3) => void;                  // I4: magnet, metres this frame, world space
```
New exports: `ITEM_HIT_RADIUS` (1.0), `AI_SPEED_ITEMS`, `itemIconUrl(id)`, `preloadItemIcons()`, `hullBoundsOf(id)`, `hullFootprintOf(id)`, and `rollItem(place, total, rnd?, exclude?)`, whose new `exclude` argument renormalises the odds.
New DEV/test handle methods: `aiGive(i, id?)`, `aiLog()`, `aiState()`. New stats fields: `aiRolls`, `aiFired`, `aiBlind`, `aiSpeed`, `playerSlows`.
DEV-only test seams, used by `vite dev` only when a harness sets them: setting `window.__itemJuiceHooks[k] = null` simulates "opt not wired", and `window.__itemJuiceSpy(k, args)` observes hook calls. The real opts always win.

### I1: hits cost the player
- In `doSpinout`, after the block check: `slowPlayer(0.3, 0.9)` (`HIT_SPEED_MUL`, `HIT_STEER_LOCK` = `SPIN_DURATION`), then `onPlayerSpin("start", 0.9)`. `onPlayerSpin("end", 0.9)` fires when the spin finishes, or on dispose mid-spin.
- A shield, Doge Star, bone block or i-frames give **no** call. Every item path (mine, slick, laser, bone, orbit bone, EMP, star ram) goes through `hitRacer → doSpinout`.
- Rival Big Bark on the player doesn't spin, so it calls `slowPlayer(0.6, 0.45)` with no `onPlayerSpin`. **Choice to sanity-check.**

### I2: sprite icons, no emoji
- `SPIKE_ITEMS[id].icon` is now a URL: `/sprites/items-spike/<id>.png`. Both the HUD `iconFace` and the temp slot render `<img>`, and icons are preloaded so roulette faces never flash empty.
- Art: boost comes from `item-missile.png` (Dogelon rocket plus a gold/cyan flame). magnet, laser, bone and bark come from the existing `item-*.png`. shield (gold rim, cyan face, red paw), emp (cyan ring, gold bolt), star (gold, cute face, cyan sparkle), slick (Mars-red drop and puddle) and mine (red sphere, gold spikes, cyan light) are drawn procedurally. All icons get a 5 px #120a10 outline and a drop shadow. Contact sheet: `screenshots/item-juice-r3/icons-contact.png`.
- Known nit: the reused laser art keeps its three tiny red dots under the gun.

### I3: no dead AI rolls, fair AI items
- **boostRival spec (locked, already sent to Drive Feel):**
  - AI **boost** → `boostRival(i, 1.6, 1.35)`
  - AI **star** → `boostRival(i, 4.0, 1.25)`, and that rival is immune to item hits in spikeItems for 4 s (`aiStar[i]`; logged as "blocked", no shield consumed; sparkle FX)
  - AI **magnet** → `boostRival(i, 1.3, 1.3)`, only when a racer is directly ahead within `MAGNET_RANGE` (60 m, min gap `ITEM_HIT_RADIUS`). Otherwise it **rerolls** without magnet. A shielded target eats the magnet (shield consumed, no boost).
  - Drive Feel's side ignores calls while the rival is slowed (`hitT > 0`), caps don't stack (`itemMul = max`), and `isRivalBoosting(i)` is optional. Item Juice won't fire boost or star while `isRivalBoosting` is true, until the hold timer runs out.
  - **Opt absent:** boost, star and magnet are excluded from the AI roll (`rollItem(..., exclude = AI_SPEED_ITEMS)`, odds renormalised), so `aiNoop` stays 0 either way.
- **Held items:** a rival that rolls an item holds it and tries every 0.25 s until it has a target. After `AI_HOLD_MAX` (5 s) it fires blind: the laser or bone goes down the spine, a mine drops anyway, a bark or EMP pops anyway. Every roll gets fired (`aiLog()` shows rolledAt/firedAt/blind).
- **Owner speed:** AI projectiles use `getRivalSpeed(i)` (Drive Feel wired `rivalField.rivalSpeed`). The fallback is a smoothed estimate from that rival's own spine progress. They no longer use the player's speed.
- **Item boxes:** `spikePickups` exposes no live box positions (only the layout in `userData`), so AI rolls stay on the field-wide 4–7 s timer, now limited to empty-handed, non-dazed rivals. `notifyRivalItem(i)` is the box-tied path if anyone drives it later.

### I4: aim in the world
- With `getPlayerHeading`, the player laser flies along the heading for `LASER_HEADING_M` (10 m). For the last 40% of that distance its direction eases onto the spine tangent, and then it continues in the old spine mode, with the old capped lane tracking of 2.2 lateral m/s, so it stays dodgeable. During heading flight, hits are swept XZ segment tests. Without the opt, the old path runs unchanged.
- The magnet uses `applyPlayerPull(right × dLat)` (world metres this frame) when provided, otherwise `nudgePlayerLateral(dLat)`.
- **Rocket Ships R1 bounds (`SHIP_BOUNDS` / `getShipBounds` / `PLAYER_SHIP_ID`)** are imported defensively through a namespace import (`hullBoundsOf()`) and used **only for spawn points and visuals**:
  - the laser spawns at `|noseZ| + 0.1` (player dogelon 1.16 m)
  - mines and slicks drop at `|tailZ| + 0.6` behind the racer
  - the ship id comes from `rivalVisual.userData.shipId`, and the player uses `PLAYER_SHIP_ID`
  - if the lookup fails, the fallback is the old measured `0.6 × shipLen` (nose) and `0.5 × shipLen` (tail), with `SHIP_HALF_WIDTH_FALLBACK` 1.15 m kept for visual offsets
- **Fairness rule:** one shared `ITEM_HIT_RADIUS = 1.0 m` for every racer, player included. It covers laser (lateral and longitudinal), bone, orbit bone, mines/slick and the magnet target and release check. The star ram uses `2 × ITEM_HIT_RADIUS`. **No item hit test reads ship width or length.** `shipLen` and `shipW` are still measured, but only for FX, halo and mesh scale. This replaces round 2's `0.5·shipW+0.6` (≈1.7 m) laser, `0.45·shipLen+0.35` bone and `0.42/0.55·shipLen+0.35` hazard radii, so hits are a bit tighter and easier to dodge than in round 2.

## spike3d.ts hook lines
**Drive Feel has already wired every opt in the current `/workspace/rally-r3/src/game/spike3d.ts` working copy** (their D1, lines ~1978–1985 plus the steer lock at ~2858–2862). Item Juice has no `spike3d.ts` lines pending. For the record, these are their lines, which this API matches:
```ts
// createSpikeItems({...}) — Drive Feel R3
applyPlayerPull: (v: THREE.Vector3) => { if (legacyLateral) { const f = fdFrame(tParam); lateral += v.x * f.right.x + v.z * f.right.z; } else { fd.pushX += v.x; fd.pushZ += v.z; } },
getPlayerHeading: () => fdHeadingVec.set(Math.sin(fd.heading), 0, Math.cos(fd.heading)),
slowPlayer: (mul: number, lockSec: number) => { speed *= mul; fd.vx *= mul; fd.vz *= mul; fd.steerLockT = Math.max(fd.steerLockT, lockSec); fd.steerSm = 0; if (fd.driftActive) { fd.driftActive = false; fd.driftCancelled = true; driftCharge = 0; } },
onPlayerSpin: (phase: string) => { fd.spinPhase = phase; },
boostRival: (i: number, sec: number, m: number) => rivalField.boostRival(i, sec, m),
isRivalBoosting: (i: number) => rivalField.isRivalBoosting(i),
getRivalSpeed: (i: number) => rivalField.rivalSpeed(i),
// simStep — Drive Feel R3 (I1 hook): spin-out / bark steering lock
if (fd.steerLockT > 0) { fd.steerLockT = Math.max(0, fd.steerLockT - dt); if (!legacyLateral) steerInput = 0; }
```
Heading restore (D6): the spin is visual only, a layered yaw on `playerVisual`, so `fd.heading` is never changed by a hit and there is nothing to restore. If D6 wants an explicit restore, here is an optional one-liner: `onPlayerSpin: (ph) => { if (ph === "start") fd.spinHeading = fd.heading; else fd.heading = fd.spinHeading; fd.spinPhase = ph; }`.

## Test (dev server :8094, `npx vite --config vite.local.config.ts --port 8094 --strictPort`)
`npx tsc --noEmit` exits 0. Harness: `node tools/item-juice-r3-qa.mjs` (`?spikeDebug`, `drr-view=spike` → Enter → Start race, `stepFixed`). Results and logs are in `screenshots/item-juice-r3/`.

### Results
- **Full run A, 17:25–17:29 UTC (1:25–1:29 PM ET), 20/22 pass, 0 console errors, 0 responses ≥ 400** (`screenshots/item-juice-r3/run-A-full-20of22.txt`). It passed:
  - I2 roulette and slot show only `<img>` sprites, for all 10 items, in both the HUD and the temp slot.
  - I1 a forced hit fires `slowPlayer(0.3,0.9)`, `onPlayerSpin start 0.9` and `onPlayerSpin end 0.9`. The real effect through Drive Feel's wiring was speed 13 → 4.23 (33%) with `steerLockT` 0.9.
  - I1 a shield or star gives no calls. An AI bark gives `slowPlayer(0.6,0.45)`.
  - I3 soak A, with the opt simulated absent: aiNoop 0 and 0 speed items rolled.
  - I3 soak B, with Drive Feel's real `boostRival`: aiNoop 0, and the calls match the spec (1.6/1.35 and 4/1.25 seen).
  - I3 natural rolls by rivals in 2nd all fired.
  - I3 aiNoop 0 over the whole run (2 laps completed, into lap 3).
  - I4 with the **real D1 heading**: laser direction vs heading −0.19° and −0.09°, and vs spine −22.1° and +19.3° at yawErr +21.9° and −19.4°.
  - I4 fallback with no heading opt uses the old spine path.
- It had two FAILs, both from harness target picking, not from game code:
  - the "AI laser on player" shooter was 208 m behind, out of laser reach
  - the "forced items on the rival in 2nd" pick took the player, who was 2nd at that moment
  
  Both picks were fixed (laser from a racer within 70 m behind, else a mine from a racer just ahead; position 2 if a rival, else 3rd). The re-runs could not finish because the shared box ran out of memory: load average about 110, under 300 MB free, Chrome "Target crashed", a 180 s launch timeout, 408s from vite, and a goto timeout. Logs: `run-C-oom-crash.txt`, `run-E-smoke.txt`, `run-F-smoke.txt`. The screenshots from run A were wiped by the next run's fresh-start cleanup. Re-run `node tools/item-juice-r3-qa.mjs` (full) or `IJ_QUICK=1 node tools/item-juice-r3-qa.mjs` (smoke) when the box is idle.
- `npx tsc --noEmit` exits 0 (`screenshots/item-juice-r3/tsc.txt`, 14:21 ET).
- Emoji grep: `rg` over `SPIKE_ITEMS` icon lines and `iconFace` finds no emoji glyph. All 10 `icon:` values are `/sprites/items-spike/<id>.png`.

### Done-check status
| Task | Now | After D1/D6 |
|---|---|---|
| I1 hooks fire (0.3/0.9), none when shielded | **pass** | — |
| I1 mine/slick/laser drops speed ≤ 35% and locks steering ~0.9 s | **pass** in the Drive Feel working copy (forced hit) | re-check on the merged D6 build |
| I2 no emoji in slot and roulette | **pass** (DOM check). The screenshots need a re-run | — |
| I3 `aiNoop === 0` over a 3-lap GP, rival in 2nd fires what it rolled | **pass** (natural rolls). The forced 10-item check needs a re-run | — |
| I4 laser leaves at the heading angle | **pass** against the D1 working copy | re-confirm after the official D1 merge |
| I4 laser still misses a racer who steers off its line | pending (not measured) | after D1 |

## Phase 3 Task A: hills and banking (spikeItems.ts only)

- Every item reads the road from `courseFor(id).userData.surfaceAt(t, lateral)` and `frameAt(t)` (Track Mesh T1–T3, surfaceVersion 3). The order is: the optional `getSurfaceAt(t, lateral) → { y, normal }` opt first, then the curve's `surfaceAt`, then the flat spine.
- A road point is `frameAt(t).pos + right(banked) · lateral`, which is the same formula `surfaceAt` uses for y. The offline check found a 0.0000 m difference over all of Olympus at lat ±4.
- **Mines and slicks** are anchored at road coords (t, lat). The mesh up-axis is the road normal (flat on the bank or slope). Lift is 0.03 m for slicks and 0.3·shipLen plus a bob for mines.
- **Lasers, bones and the orbit bone** are re-projected to road coords every frame. Their height is surface y + hover (0.55 + 0.2·shipLen), so nothing sails over or under on a crest or dip.
- **Rings and shock discs** for the hit, spin-out, pickup and shield bursts sit at surface + 0.06 m, tilted to the road normal. Rings that follow a ship re-ground every frame. Particles still start at the ship (which already rides the surface).
- **Coins scattered on a spin-out** land on the local surface + 0.25 m.
- **Fairness:** every item hit test runs in road-surface terms: along-track metres² + lateral² < ITEM_HIT_RADIUS² (1.0). This covers lasers and bones (swept segment in (along, lat) space), the orbit-bone touch, mines/slicks, the star ram (2R) and the magnet target. No hit test reads height or ship width.
- **Drops:** `dropPoint()` puts the item behind the dropper along its heading (player `getPlayerHeading`, else the hull −Z, else the tangent) by |tailZ| + 0.6 m. It is then projected to the road.
- A scratch-vector aliasing bug was fixed: `refineT` wrote `_v2`, and callers passed `_v2` in.
- New DEV API: `__spikeItems.surfaceCheck()` gives (kind, t, lat, dy = y − surface − intended hover, mesh-up vs normal). Hazards in `state()` now report y, t and lat.
- Coin and box meshes (Spike Art) are untouched.

## Phase 3 Task B: harness changes (tools/item-juice-r3-qa.mjs)

- The default URL is http://localhost:8083/?spikeDebug. The harness never starts a server and runs one browser, closed at the end.
- It no longer wipes anything. Every new file is prefixed `r3b-`, which can be overridden with `IJ_PFX`.
- New checks:
  - TB: player mines and slicks land behind (along-track and along-heading < 0, including while steering about 15°).
  - TB: AI mines and slicks land behind (highway, and on Olympus slopes).
  - TA: Olympus hills, |dy| ≤ 0.15 m.
  - TA: Olympus banked hairpin (15° summit bank), |dy| ≤ 0.15 m.
  - TA: mesh up vs road normal ≤ 0.02.
  - TA: a laser fired up a slope hits a rival sitting on a crest (crests found from the surface profile, with the kicker excluded).
  - TB: bark gives slowPlayer(0.6, 0.45) with no spin (highway and Olympus).
  - TB: the maximum held AI item time over soak B is ≤ 5 s, with no stale unfired items.
- The Olympus phase opens a fresh page in the same browser through the menu (Coin Hunt + Olympus; rivals on).
- Olympus profile (offline, from surfaceAt):
  - L 795.2 m, y −3.70…22.38 m.
  - Maximum bank 15° (summit hairpin, about 414–460 m).
  - Kicker at about 602–645 m.
  - Convex crests at about 50, 63, 329, 409, 459, 474 and 657 m.

Status 2026-10-09 ~17:20 ET: tsc is clean. The QA browser run has **not run yet**. Other lanes had headless Chrome running continuously from 16:53 to 17:20 ET (`r2r3-live.mjs` and `run.mjs g.mjs highway`), and the one-browser rule was kept.

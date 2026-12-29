# GROK HANDOFF: Dogelon Rocket Rally, 3D Spike (Mario-Kart-style mode)

**Prepared:** Fri Oct 2, 2026, 5:50 PM ET, from the local box workspace `/workspace/dogelon-rocket-rally/`.
**Baseline:** the grok.com workspace export `VZBttylOE0SyppIs-grok-workspace.zip`. Files were diffed by content.
**Quality bar:** Mario Kart 8 polish, with Dogelon rocket DNA (rocket ships, exhaust plumes, space themes).

---

## 0. HARD RULES (read first)
1. **NEVER Publish** to `dogelonrocketrally.grok.me` unless the user explicitly asks. Build Preview only.
2. **No tall white roadside lamps or posts.** Keep roadside props short (bollards, barriers, signs, arches). The `07_lamp_*` art is legacy, so don't re-enable it.
3. **Boost sound is an engine rev only.** There's no turbo whoosh. Boost and mini-turbo one-shots stay silenced in `audio.ts`, and feedback goes through `setEngine`.
4. **Keep the blue and orange mini-turbo feel exactly as it is.** Charge is 0.55 s and 1.15 s, boost is 0.55 s at ×1.45 and 0.95 s at ×1.75. Pink (1.85 s, 1.3 s at ×1.8) is the only new tier.
5. Don't delete files from the grok.com workspace that aren't in this bundle (see §6).

## 1. What's in this bundle
| File | What it is |
|---|---|
| `dogelon-spike-full.zip` | Full project source from the local workspace: `src/ public/ docs/ notes/ tools/ scripts/ server/`, `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `vite.local.config.ts`. It excludes node_modules, dist, .vite, caches, every `*backup*` folder or file, and `*.bak` files. |
| `dogelon-spike-changed-files.zip` | Only the files added or changed versus the grok.com baseline, at the same paths. **Overlay it onto the existing workspace.** This is the recommended path. |
| `GROK_HANDOFF.md` | This brief. |
| `qa-final-summary.json` | Raw output of the latest local QA run. |
| `screenshots/` | Highway/Olympus/Belt chase cams from the latest QA, plus the menu (Classic / 3D Spike toggle), GP results, and GP leaderboard. |

## 2. How the modules hook into `src/game/spike3d.ts`
`game-app.tsx` calls `startSpike3d(container, { mode, theme, round, onFinish… })` once the menu toggle is on **3D Spike**. Inside `startSpike3d`:

1. **Track spine.** `const trackCurve = new THREE.CatmullRomCurve3([...8 pts], closed, "catmullrom", 0.45)` (~104 world units per lap today). Every module gets this same curve, so **keep the name `trackCurve`**.
2. **Road mesh.** `buildKenneyTrack(trackCurve, gltfLoader, {...})`, then `applyKenneyRoadTexture(group, tex)` with `public/spike/0{4,5,6}_road_*.png`. Motion still follows `trackCurve`.
3. **Edge and off-road.** `configureTrackEdge(trackCurve, TRACK_RADIUS*3)` from spikeTrack. `applyOffroad()`/`offroadDistance()` from spikeFeelExtras slow you down past `ROAD_HALF_WIDTH` 2.03. The steering clamp is about ±2.3, so you can leave the road. `createOffroad(scene, loader, { curve })` draws the ground.
4. **Pickups.** `createPickups({ scene, curve: trackCurve, lateralMax, pickupHints: trackCurve.userData.pickupHints })`. Time Trial passes empty `boxRows`/`coinLines`. **For a new course, set `trackCurve.userData.pickupHints` and the matching `roadHalfWidth`** so box rows and coins land on straights.
5. **FX.** `createSpeedFx(camera, scene)`, updated each frame with `(dt, speed01, boosting, false, rivalField.slipstreamActive)`.
6. **Rivals.** `createRivalField(trackCurve, ..., { boostCooldown, driftMinSpeed, driftChargeBlue/Orange/Pink, ... })` gives positions through `getRacePositions()`.
7. **Items.** `createSpikeItems({ scene, container, curve, trackLength, shipGroup, getPlayer, requestBoost, ... })`. The bus exports are `onSpinout`, `onItemSlot`, `onCoinsDropped`, `onShield`, `useItem`.
8. **Lap/race loop.** `createSpikeTrack({ scene, curve: trackCurve, roadWidth, container, onDash, ... })` handles the gate, countdown, 3 laps, respawn, landmarks, dash panels, and `inputLocked`.
9. **Modes and HUD.** `createSpikeRace({...})` (gp/trial/coins) and `createSpikeRaceHud(container, {...})`. `onMiniTurbo(tier)` drives the tiered MT popup.
10. **Mini-turbo release** (around line 2719). The charge thresholds pick a tier, then `startBoost(dur, mult, badge)` runs, then `emitMiniTurbo(tier)`. **`startBoost` returns false while `boosting || boostCooldown > 0`** (`BOOST_COOLDOWN = 1.8 s`). Dash panels waive the cooldown.
11. **Debug** (`?spikeDebug`). `window.__spikeDebug` exposes `setInput`, `stepFixed`, `mtLog`, `clearMtLog`, `resumeRealtime`, `pickups()`, and `setNoFinish(on)`.

## 3. QA status (local, Oct 2, 2026, 5:45 PM ET)
- **Typecheck:** `npx tsc --noEmit` gives one error, which was there before: `server/middleware/grok-pwa.ts(26,8): Cannot find module '../../scripts/grok-pwa-shared.mjs'`. That file exists in the grok.com workspace and just wasn't copied to the box. **No Spike errors.**
- **QA** (`node tools/local-spike-qa.mjs --prefix final`) gives **GATE FAIL, only because of mini-turbo**:
  - Console errors 0. Failed/4xx/5xx requests 0. Warnings 0. Seam gaps 0. Page reloads 0.
  - Themes matched (highway/olympus/belt road textures and HUD names). The ship moved in the drive (max HUD 160). Boost fired. Pickups: 18 coins and 9 boxes.
  - **miniTurbo: FAIL.** No tiers fired (expected blue → orange → pink).
  - The FPS figure (6.3 avg) is **invalid**. It comes from headless SwiftShader on a loaded shared CPU box. About 98–127 draw calls and ~59k triangles per frame.

## 4. Open items for Grok to finish
1. **Mini-turbo scripted test.** Make blue/orange/pink fire in order. Tiers start at **0.55 s / 1.15 s / 1.85 s** of drift charge.
   - What the local run showed: during the scripted holds, speed decayed from 40 to 15 to **0** even though `accel: true` was set. `driftCharge` stayed at 0 because drifting needs speed ≥ `DRIFT_MIN_SPEED` 10.
   - Likely cause: `keys.*` gets zeroed each frame when `spikeTrack.inputLocked` or `race.locked()` is true (lines ~2675–2676). `setInput()` only writes `keys` once, so the debug input never comes back. The race may also have finished, since the test runs after a 25 s drive and the harness doesn't call `setNoFinish(true)`.
   - Fix the stepper: re-apply `debugInput` each step, and call `setNoFinish(true)` in the test.
   - Then check drift timing against the boost cooldown. Each hold is followed by a 3.5 s recover, which is longer than the 1.8 s cooldown, but make sure no tier release lands while `boosting || boostCooldown > 0`, or `startBoost` silently drops it.
   - **Don't change the blue/orange feel.**
2. **Longer course per theme** (Highway, Olympus, Belt). Aim for **700–800 m** per lap with real straights, a **hairpin**, and an **S-bend**.
   - Keep the variable name **`trackCurve`**.
   - Pass **`roadHalfWidth`** (to offroad/edge/pickups) and **`pickupHints`** (via `trackCurve.userData.pickupHints`).
   - Re-check `coinTargetFor` (Coin Hunt target), rival pacing, and décor spacing on the longer lap.
3. **4 item-box rows per lap.** Put them on straights or bend exits, and space them evenly on the new course.
4. **Highway landmark tower.** `hw-comms-tower` in spikeTrack.ts (~line 1098) should read clearly as a chunky **stepped base** with a **dish and glowing beacon** on top. MK8-quality silhouette.
5. **Coin Hunt position.** POS is hidden today because rivals can't collect coins (spikePickups is player-only). Either let rivals collect coins so a real coin-based position can be shown, or design an honest replacement. Don't fake it.
6. **GPU FPS check.** Profile on a real GPU in Build Preview. Target 60 fps on desktop and a stable 30+ on mid phones. Look at the ~100+ draw calls: instance or merge décor, and keep the single merged road mesh.

## 5. Changed / added files versus the grok.com baseline (242 files: 218 added, 24 modified)
These are exactly the contents of `dogelon-spike-changed-files.zip`. Backup folders/files and `*.bak` are left out. Several `*/drafts` and `pass1` sprite folders are included but nothing in the code references them.

| Path | Status | What it does |
|---|---|---|
| `docs/drive-feel-constants-v1.md` | added | Lane design/notes doc. |
| `docs/drive-feel-mk-bar-v2.md` | added | Lane design/notes doc. |
| `docs/drive-feel-rivals-v1.md` | added | Lane design/notes doc. |
| `docs/drive-feel-spike3d-passA.md` | added | Lane design/notes doc. |
| `docs/drive-feel-spike3d-snippets.ts.txt` | added | Lane design/notes doc. |
| `docs/exhaust-fx-mode7-sheets-design-v1.md` | added | Lane design/notes doc. |
| `docs/exhaust-fx-spike3d-plumes-v1.md` | added | Lane design/notes doc. |
| `docs/item-juice-mode7-pack-v1.md` | added | Lane design/notes doc. |
| `docs/item-juice-spike-pass1.md` | added | Lane design/notes doc. |
| `docs/refs/ship-lock-a-dogelon.jpg` | added | Ship look reference image (doc only). |
| `docs/rocket-feel-mode7-pass1.md` | added | Lane design/notes doc. |
| `docs/shots/exhaust-spike-pass2/01-idle-cruise-zoom.png` | added | Exhaust pass-2 reference screenshot (doc only). |
| `docs/shots/exhaust-spike-pass2/01-idle-cruise.png` | added | Exhaust pass-2 reference screenshot (doc only). |
| `docs/shots/exhaust-spike-pass2/02-boost-zoom.png` | added | Exhaust pass-2 reference screenshot (doc only). |
| `docs/shots/exhaust-spike-pass2/02-boost.png` | added | Exhaust pass-2 reference screenshot (doc only). |
| `docs/shots/exhaust-spike-pass2/03-drift-charging-blue-zoom.png` | added | Exhaust pass-2 reference screenshot (doc only). |
| `docs/shots/exhaust-spike-pass2/03-drift-charging-blue.png` | added | Exhaust pass-2 reference screenshot (doc only). |
| `docs/shots/exhaust-spike-pass2/03a-drift-charging-gray-zoom.png` | added | Exhaust pass-2 reference screenshot (doc only). |
| `docs/shots/exhaust-spike-pass2/03a-drift-charging-gray.png` | added | Exhaust pass-2 reference screenshot (doc only). |
| `docs/shots/exhaust-spike-pass2/04-drift-charging-orange-zoom.png` | added | Exhaust pass-2 reference screenshot (doc only). |
| `docs/shots/exhaust-spike-pass2/04-drift-charging-orange.png` | added | Exhaust pass-2 reference screenshot (doc only). |
| `docs/shots/exhaust-spike-pass2/05-miniturbo-release-orange-zoom.png` | added | Exhaust pass-2 reference screenshot (doc only). |
| `docs/shots/exhaust-spike-pass2/05-miniturbo-release-orange.png` | added | Exhaust pass-2 reference screenshot (doc only). |
| `docs/shots/exhaust-spike-pass2/05c-miniturbo-easeback-zoom.png` | added | Exhaust pass-2 reference screenshot (doc only). |
| `docs/shots/exhaust-spike-pass2/05c-miniturbo-easeback.png` | added | Exhaust pass-2 reference screenshot (doc only). |
| `docs/shots/exhaust-spike-pass2/06-miniturbo-release-blue-zoom.png` | added | Exhaust pass-2 reference screenshot (doc only). |
| `docs/shots/exhaust-spike-pass2/06-miniturbo-release-blue.png` | added | Exhaust pass-2 reference screenshot (doc only). |
| `docs/shots/exhaust-spike-pass2/08-shield-bubble-zoom.png` | added | Exhaust pass-2 reference screenshot (doc only). |
| `docs/shots/exhaust-spike-pass2/08-shield-bubble.png` | added | Exhaust pass-2 reference screenshot (doc only). |
| `docs/shots/exhaust-spike-pass2/09-shield-shatter-zoom.png` | added | Exhaust pass-2 reference screenshot (doc only). |
| `docs/shots/exhaust-spike-pass2/09-shield-shatter.png` | added | Exhaust pass-2 reference screenshot (doc only). |
| `docs/shots/exhaust-spike-pass2/console.log` | added | Exhaust pass-2 reference screenshot (doc only). |
| `docs/shots/exhaust-spike-pass2/contact-sheet.png` | added | Exhaust pass-2 reference screenshot (doc only). |
| `docs/shots/exhaust-spike-pass2/network-404.log` | added | Exhaust pass-2 reference screenshot (doc only). |
| `notes/track-mesh/LAP_LOOP_v1.md` | added | Track Mesh design notes. |
| `notes/track-mesh/MK_LEAP_v1.2.md` | added | Track Mesh design notes. |
| `notes/track-mesh/MK_LEAP_v1.3.md` | added | Track Mesh design notes. |
| `package-lock.json` | modified | Lockfile matching package.json. |
| `package.json` | modified | Deps/scripts tweak versus the original workspace (diff it before overwriting). |
| `public/bg/bg-far-belt.png` | added | Mode-7 / Spike background parallax layer. |
| `public/bg/bg-far-highway.png` | added | Mode-7 / Spike background parallax layer. |
| `public/bg/bg-far-olympus.png` | added | Mode-7 / Spike background parallax layer. |
| `public/bg/bg-near-belt.png` | added | Mode-7 / Spike background parallax layer. |
| `public/bg/bg-near-highway.png` | added | Mode-7 / Spike background parallax layer. |
| `public/bg/bg-near-olympus.png` | added | Mode-7 / Spike background parallax layer. |
| `public/bg/bg-sky-belt.png` | added | Mode-7 / Spike background parallax layer. |
| `public/bg/bg-sky-highway.png` | added | Mode-7 / Spike background parallax layer. |
| `public/bg/bg-sky-olympus.png` | added | Mode-7 / Spike background parallax layer. |
| `public/bg/hills-highway-mk.png` | added | Mode-7 / Spike background parallax layer. |
| `public/bg/hills-highway.jpg` | modified | Mode-7 / Spike background parallax layer. |
| `public/bg/sky-highway-mk.png` | added | Mode-7 / Spike background parallax layer. |
| `public/bg/sky-highway.jpg` | modified | Mode-7 / Spike background parallax layer. |
| `public/favicon.svg` | modified | New Dogelon rocket favicon. |
| `public/sfx/boost.ogg` | added | Sound effect (OGG). |
| `public/sfx/bump.ogg` | added | Sound effect (OGG). |
| `public/sfx/coin.ogg` | added | Sound effect (OGG). |
| `public/sfx/countdown.ogg` | added | Sound effect (OGG). |
| `public/sfx/crash.ogg` | added | Sound effect (OGG). |
| `public/sfx/emp.ogg` | added | Sound effect (OGG). |
| `public/sfx/engine-loop.ogg` | added | Sound effect (OGG). |
| `public/sfx/finish.ogg` | added | Sound effect (OGG). |
| `public/sfx/go.ogg` | added | Sound effect (OGG). |
| `public/sfx/item-get.ogg` | added | Sound effect (OGG). |
| `public/sfx/item-use.ogg` | added | Sound effect (OGG). |
| `public/sfx/lap.ogg` | added | Sound effect (OGG). |
| `public/sfx/mini-turbo.ogg` | added | Sound effect (OGG). |
| `public/sfx/star.ogg` | added | Sound effect (OGG). |
| `public/spike/01_sky_highway.png` | added | Theme sky dome texture. |
| `public/spike/02_sky_olympus.png` | added | Theme sky dome texture. |
| `public/spike/03_sky_neon_belt.png` | added | Theme sky dome texture. |
| `public/spike/04_road_highway.png` | added | Rebuilt 3D Spike road texture for the theme (Spike Art). |
| `public/spike/04_road_highway_m7.png` | added | Mode-7 variant of the rebuilt road texture. |
| `public/spike/05_road_olympus.png` | added | Rebuilt 3D Spike road texture for the theme (Spike Art). |
| `public/spike/05_road_olympus_m7.png` | added | Mode-7 variant of the rebuilt road texture. |
| `public/spike/06_road_neon_belt.png` | added | Rebuilt 3D Spike road texture for the theme (Spike Art). |
| `public/spike/06_road_neon_belt_m7.png` | added | Mode-7 variant of the rebuilt road texture. |
| `public/spike/07_decor_highway_lamps-alpha.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/07_decor_highway_lamps.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/07_lamp_a.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/07_lamp_b.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/07_lamp_c.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/07_lamp_d.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/08_decor_olympus_spires-alpha.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/08_decor_olympus_spires.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/08_spire_a.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/08_spire_b.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/08_spire_c.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_decor_belt_pylons-alpha.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_decor_belt_pylons.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_a.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_b.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_c.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_d.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_e.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_f.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_g.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_h.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_i.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_j.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_k.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_l.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_m.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_n.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_o.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_p.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_q.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_r.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_s.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_t.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_u.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_v.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/09_pylon_w.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/10_billboard_sq_a.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/10_billboard_sq_b.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/10_billboard_wide.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/10_decor_billboard_blank-alpha.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/10_decor_billboard_blank.png` | added | Theme roadside décor sprite/atlas (lamps/spires/pylons/billboards). |
| `public/spike/11_ship_34.png` | added | Dogelon racer ship sprite for Spike. |
| `public/spike/11_ship_dogelon_racer-alpha.png` | added | Dogelon racer ship sprite for Spike. |
| `public/spike/11_ship_dogelon_racer.png` | added | Dogelon racer ship sprite for Spike. |
| `public/spike/11_ship_side.png` | added | Dogelon racer ship sprite for Spike. |
| `public/spike/kenney/LICENSE.txt` | added | Kenney racing-kit road GLB/texture used by buildKenneyTrack. |
| `public/spike/kenney/README.md` | added | Kenney racing-kit road GLB/texture used by buildKenneyTrack. |
| `public/spike/kenney/roadCornerLarge.glb` | added | Kenney racing-kit road GLB/texture used by buildKenneyTrack. |
| `public/spike/kenney/roadCornerSmall.glb` | added | Kenney racing-kit road GLB/texture used by buildKenneyTrack. |
| `public/spike/kenney/roadCrossing.glb` | added | Kenney racing-kit road GLB/texture used by buildKenneyTrack. |
| `public/spike/kenney/roadCurved.glb` | added | Kenney racing-kit road GLB/texture used by buildKenneyTrack. |
| `public/spike/kenney/roadEnd.glb` | added | Kenney racing-kit road GLB/texture used by buildKenneyTrack. |
| `public/spike/kenney/roadStart.glb` | added | Kenney racing-kit road GLB/texture used by buildKenneyTrack. |
| `public/spike/kenney/roadStraight.glb` | added | Kenney racing-kit road GLB/texture used by buildKenneyTrack. |
| `public/spike/kenney/roadStraightArrow.glb` | added | Kenney racing-kit road GLB/texture used by buildKenneyTrack. |
| `public/spike/kenney/roadStraightLong.glb` | added | Kenney racing-kit road GLB/texture used by buildKenneyTrack. |
| `public/spike/mk/belt-01-neon-arch-gate.png` | added | MK-densify roadside prop billboard (instanced décor). Short props only. |
| `public/spike/mk/belt-02-neon-twin-pylon.png` | added | MK-densify roadside prop billboard (instanced décor). Short props only. |
| `public/spike/mk/belt-03-neon-diagonal-portal.png` | added | MK-densify roadside prop billboard (instanced décor). Short props only. |
| `public/spike/mk/belt-04-neon-crossbar-pylon.png` | added | MK-densify roadside prop billboard (instanced décor). Short props only. |
| `public/spike/mk/belt-05-billboard-wide-blank.png` | added | MK-densify roadside prop billboard (instanced décor). Short props only. |
| `public/spike/mk/belt-06-billboard-tall-blank.png` | added | MK-densify roadside prop billboard (instanced décor). Short props only. |
| `public/spike/mk/hw-03-lamp-bollard.png` | added | MK-densify roadside prop billboard (instanced décor). Short props only. |
| `public/spike/mk/hw-04-sign-blank-chevron.png` | added | MK-densify roadside prop billboard (instanced décor). Short props only. |
| `public/spike/mk/hw-05-barrier-jersey.png` | added | MK-densify roadside prop billboard (instanced décor). Short props only. |
| `public/spike/mk/hw-06-barrier-guardrail-end.png` | added | MK-densify roadside prop billboard (instanced décor). Short props only. |
| `public/spike/mk/hw-07-neon-arch-low.png` | added | MK-densify roadside prop billboard (instanced décor). Short props only. |
| `public/spike/mk/hw-08-station-block.png` | added | MK-densify roadside prop billboard (instanced décor). Short props only. |
| `public/spike/mk/hw-09-barrier-cluster.png` | added | MK-densify roadside prop billboard (instanced décor). Short props only. |
| `public/spike/mk/ol-01-spire-needle.png` | added | MK-densify roadside prop billboard (instanced décor). Short props only. |
| `public/spike/mk/ol-02-mesa-block.png` | added | MK-densify roadside prop billboard (instanced décor). Short props only. |
| `public/spike/mk/ol-03-twin-peak.png` | added | MK-densify roadside prop billboard (instanced décor). Short props only. |
| `public/spike/mk/ol-04-leaning-shard.png` | added | MK-densify roadside prop billboard (instanced décor). Short props only. |
| `public/spike/mk/ol-05-layered-pillar.png` | added | MK-densify roadside prop billboard (instanced décor). Short props only. |
| `public/spike/mk/ol-06-cliff-arch-fracture.png` | added | MK-densify roadside prop billboard (instanced décor). Short props only. |
| `public/spike/offroad/belt.png` | added | Theme off-road ground texture (spikeOffroad.ts). |
| `public/spike/offroad/highway.png` | added | Theme off-road ground texture (spikeOffroad.ts). |
| `public/spike/offroad/olympus.png` | added | Theme off-road ground texture (spikeOffroad.ts). |
| `public/spike/racers/pass1_drafts/README.md` | added | Racer sprite draft (unreferenced). |
| `public/spike/racers/pass1_drafts/ship-cactus.png` | added | Racer sprite draft (unreferenced). |
| `public/spike/racers/pass1_drafts/ship-crab.png` | added | Racer sprite draft (unreferenced). |
| `public/spike/racers/pass1_drafts/ship-elon.png` | added | Racer sprite draft (unreferenced). |
| `public/spike/racers/pass1_drafts/ship-jelly.png` | added | Racer sprite draft (unreferenced). |
| `public/spike/racers/pass1_drafts/ship-moth.png` | added | Racer sprite draft (unreferenced). |
| `public/spike/racers/pass1_drafts/ship-saylor.png` | added | Racer sprite draft (unreferenced). |
| `public/spike/racers/pass1_drafts/ship-vitalik.png` | added | Racer sprite draft (unreferenced). |
| `public/spike/racers/ship-cactus.png` | added | 3D Spike racer billboard sprite. |
| `public/spike/racers/ship-crab.png` | added | 3D Spike racer billboard sprite. |
| `public/spike/racers/ship-dogelon-alt.png` | added | 3D Spike racer billboard sprite. |
| `public/spike/racers/ship-dogelon-v2.png` | added | 3D Spike racer billboard sprite. |
| `public/spike/racers/ship-elon.png` | added | 3D Spike racer billboard sprite. |
| `public/spike/racers/ship-jelly.png` | added | 3D Spike racer billboard sprite. |
| `public/spike/racers/ship-moth.png` | added | 3D Spike racer billboard sprite. |
| `public/spike/racers/ship-saylor.png` | added | 3D Spike racer billboard sprite. |
| `public/spike/racers/ship-vitalik.png` | added | 3D Spike racer billboard sprite. |
| `public/sprites/coin.png` | modified | Updated pickup sprite. |
| `public/sprites/drafts/SPRITES_NAMING_MAP.md` | added | Ship sprite draft (unreferenced). |
| `public/sprites/drafts/ship-dogelon-yaw.png` | added | Ship sprite draft (unreferenced). |
| `public/sprites/drafts/ship-dogelon.png` | added | Ship sprite draft (unreferenced). |
| `public/sprites/drafts/ship-elon-yaw.png` | added | Ship sprite draft (unreferenced). |
| `public/sprites/drafts/ship-elon.png` | added | Ship sprite draft (unreferenced). |
| `public/sprites/drafts/ship-saylor.png` | added | Ship sprite draft (unreferenced). |
| `public/sprites/drafts/ship-vitalik.png` | added | Ship sprite draft (unreferenced). |
| `public/sprites/item-bark.png` | modified | Rocket Ships: redrawn item icon. |
| `public/sprites/item-bone.png` | modified | Rocket Ships: redrawn item icon. |
| `public/sprites/item-laser.png` | modified | Rocket Ships: redrawn item icon. |
| `public/sprites/item-magnet.png` | modified | Rocket Ships: redrawn item icon. |
| `public/sprites/itembox.png` | modified | Updated pickup sprite. |
| `public/sprites/pass1/CHANGE_VS_LIVE.md` | added | Ship sprite pass-1 draft (unreferenced). |
| `public/sprites/pass1/SPRITES_NAMING_MAP.md` | added | Ship sprite pass-1 draft (unreferenced). |
| `public/sprites/pass1/STERN_ATTACH.md` | added | Ship sprite pass-1 draft (unreferenced). |
| `public/sprites/pass1/ship-dogelon-rear-keyed.png` | added | Ship sprite pass-1 draft (unreferenced). |
| `public/sprites/pass1/ship-dogelon-rear-raw.png` | added | Ship sprite pass-1 draft (unreferenced). |
| `public/sprites/pass1/ship-dogelon-yaw-raw.png` | added | Ship sprite pass-1 draft (unreferenced). |
| `public/sprites/pass1/ship-dogelon-yaw.png` | added | Ship sprite pass-1 draft (unreferenced). |
| `public/sprites/pass1/ship-dogelon.png` | added | Ship sprite pass-1 draft (unreferenced). |
| `public/sprites/pass1/ship-elon-rear-raw.png` | added | Ship sprite pass-1 draft (unreferenced). |
| `public/sprites/pass1/ship-elon-rear.png` | added | Ship sprite pass-1 draft (unreferenced). |
| `public/sprites/pass1/ship-elon-yaw.png` | added | Ship sprite pass-1 draft (unreferenced). |
| `public/sprites/pass1/ship-elon.png` | added | Ship sprite pass-1 draft (unreferenced). |
| `public/sprites/pass1/ship-saylor-rear-raw.png` | added | Ship sprite pass-1 draft (unreferenced). |
| `public/sprites/pass1/ship-saylor-yaw.png` | added | Ship sprite pass-1 draft (unreferenced). |
| `public/sprites/pass1/ship-saylor.png` | added | Ship sprite pass-1 draft (unreferenced). |
| `public/sprites/pass1/ship-vitalik-rear-raw.png` | added | Ship sprite pass-1 draft (unreferenced). |
| `public/sprites/pass1/ship-vitalik-yaw.png` | added | Ship sprite pass-1 draft (unreferenced). |
| `public/sprites/pass1/ship-vitalik.png` | added | Ship sprite pass-1 draft (unreferenced). |
| `public/sprites/pass1/stern_measure.json` | added | Ship sprite pass-1 draft (unreferenced). |
| `public/sprites/ship-cactus.png` | modified | Rocket Ships: redrawn racer ship sprite. |
| `public/sprites/ship-crab.png` | modified | Rocket Ships: redrawn racer ship sprite. |
| `public/sprites/ship-dogelon.png` | modified | Rocket Ships: redrawn racer ship sprite. |
| `public/sprites/ship-elon.png` | modified | Rocket Ships: redrawn racer ship sprite. |
| `public/sprites/ship-jelly.png` | modified | Rocket Ships: redrawn racer ship sprite. |
| `public/sprites/ship-moth.png` | modified | Rocket Ships: redrawn racer ship sprite. |
| `public/sprites/ship-saylor.png` | modified | Rocket Ships: redrawn racer ship sprite. |
| `public/sprites/ship-vitalik.png` | modified | Rocket Ships: redrawn racer ship sprite. |
| `public/sprites/vfx/VFX_ATTACH.md` | added | Item-juice VFX sprite. |
| `public/sprites/vfx/exhaust-boost.png` | added | Item-juice VFX sprite. |
| `public/sprites/vfx/exhaust-idle.png` | added | Item-juice VFX sprite. |
| `public/sprites/vfx/hit-sparks.png` | added | Item-juice VFX sprite. |
| `public/sprites/vfx/hyperspeed-streaks.png` | added | Item-juice VFX sprite. |
| `public/sprites/vfx/pickup-burst.png` | added | Item-juice VFX sprite. |
| `public/sprites/vfx/shield-bubble.png` | added | Item-juice VFX sprite. |
| `public/sprites/vfx/shield-pickup-flash.png` | added | Item-juice VFX sprite. |
| `public/sprites/vfx/spinout-tell.png` | added | Item-juice VFX sprite. |
| `public/vfx/plume-core.png` | added | Exhaust plume texture for the Spike rocket flame. |
| `public/vfx/plume-soft.png` | added | Exhaust plume texture for the Spike rocket flame. |
| `scripts/gen-item-juice-vfx-v1_1.py` | added | Generator for public/sprites/vfx item-juice sprites. |
| `scripts/gen-plume-vfx.mjs` | added | Generator for public/vfx/plume-*.png exhaust textures. |
| `src/components/game-app.tsx` | modified | Menu with the Classic / 3D Spike view toggle, mode select, Spike run lifecycle, results and leaderboard screens. |
| `src/game/audio.ts` | modified | Engine-rev boost feedback. Turbo/boost one-shots are silenced on purpose (no whoosh). |
| `src/game/buildKenneyTrack.ts` | added | Track Mesh v1.3.1. Builds the road from `trackCurve`: gap-free bends, ONE merged road mesh, edge curbs, and baked UVs. Also has `applyKenneyRoadTexture()`. |
| `src/game/rally.ts` | modified | Classic Mode-7 rally. Ship/item sprite updates plus small hooks. |
| `src/game/scores.ts` | modified | Leaderboard storage for the new Spike modes (gp/trial/coins × theme). |
| `src/game/spike3d.ts` | added | 3D Spike entry point `startSpike3d()`: scene, camera, ship physics, drift/mini-turbo, boost, input, and the `?spikeDebug` stepper. Wires in every module below. |
| `src/game/spikeFeelExtras.ts` | added | Drive Feel: rocket start, the pink 3rd mini-turbo tier (1.85 s), the `onMiniTurbo`/`emitMiniTurbo` bus, off-road slowdown (`ROAD_HALF_WIDTH` 2.03), and the countdown adapter. |
| `src/game/spikeHud.ts` | added | Arcade HUD: race chrome (POS, LAP, TIME, coins, item slot, speed/boost, MT popup, pause overlay). |
| `src/game/spikeItems.ts` | added | Item Juice: item roulette, odds by place, item use, spin-out, shield, coin drop, and pickup bursts (`createSpikeItems`). |
| `src/game/spikeOffroad.ts` | added | Spike Art: per-theme off-road ground plane using `public/spike/offroad/*.png`. |
| `src/game/spikePickups.ts` | added | Spike Art: item-box rows and coin lines along the curve. Uses `pickupHints` from `trackCurve.userData`; defaults are 4 rows at t=.115/.365/.615/.865. |
| `src/game/spikeRace.ts` | added | Arcade HUD: mode rules and results for Grand Prix / Time Trial / Coin Hunt (`createSpikeRace`, `coinTargetFor`, `RACE_KNOBS`). |
| `src/game/spikeRivals.ts` | added | Drive Feel: 7 AI rivals (`createRivalField`), rubber-banding, slipstream, race positions (`getRacePositions`), rival item pickups. |
| `src/game/spikeSpeedFx.ts` | added | Spike Art: edge speed lines, boost and slipstream FX (`createSpeedFx(camera, scene)`). |
| `src/game/spikeTrack.ts` | added | Track Mesh: lap tracker, start/finish gate, countdown, 3 laps, respawn rules, `configureTrackEdge`, dash panels, blob shadows, per-theme landmarks (hw-comms-tower, belt-reactor-tower, …), and `setNoFinish`. |
| `src/styles.css` | modified | Styles for the Spike HUD, results and leaderboard screens. |
| `tools/local-spike-qa.mjs` | added | Local headless QA harness: theme shots, seam check, drive, pickups, mini-turbo scripted test, FPS (SwiftShader). |
| `vite.local.config.ts` | added | Local-only Vite config used for box dev (`npx vite --config vite.local.config.ts`). Not required on grok.com. |

## 6. In the grok.com workspace but NOT on the local box (keep them, don't delete)
The box copy was trimmed, so these exist only in the grok.com workspace. They are **not** in the zips. Leave them in place:
`AGENTS.md`, `.prettierrc`, `eslint.config.mjs`, `startup.sh`, `.grok/skills/*`, `migrations/0001_auth.sql`, `migrations/0002_rally_scores.sql`, `scripts/migrate.mjs`, `scripts/grok-pwa-*.mjs` (needed by `server/middleware/grok-pwa.ts`), the other `scripts/*-qa.mjs`/`*-check.mjs`, `public/__grok/*`, `public/x-banner.jpg` (used in `__root.tsx` og meta), the `public/*.mp4` trailers, and the legacy `public/sprites/{item-comet,item-missile,ship-btc,ship-eth,*.old}.png`.
`package.json` was changed locally. Compare it before overwriting, so the `build`/`db:migrate` scripts and the grok.com deps stay intact.

## 7. Further reading (inside the zips)
`docs/drive-feel-rivals-v1.md`, `docs/item-juice-spike-pass1.md`, `docs/exhaust-fx-spike3d-plumes-v1.md`, `notes/track-mesh/LAP_LOOP_v1.md`, `notes/track-mesh/MK_LEAP_v1.3.md`.

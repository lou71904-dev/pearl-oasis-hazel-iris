# GROK HANDOFF R2: Dogelon Rocket Rally, 3D Spike mode

**Prepared:** Sun Oct 4, 2026 (ET), from the frozen snapshot `/workspace/rally-snapshot-2026-10-04/`. That is a copy of the team workspace taken at 5:06 AM ET.
**Baseline:** Grok's own workspace export `U6HV8rdkQ01EDs8Z-grok-workspace.zip`. Files were compared by content.
**Bundle:** `dogelon-spike-r2.zip` holds only the files that changed or are new versus that baseline, at their normal paths (37 files, 15.6 MB). Nothing was deleted versus the baseline.

---

## 0. Rules (read first)
1. **Apply the zip over the current workspace.** Unzip it at the project root and let it overwrite files. Don't delete anything that isn't in the zip.
2. **Leave `package.json` (and `package-lock.json`) as they are.** They are not in the bundle, and no new dependency is needed. `three`, `playwright`, etc. are already in the baseline.
3. **Update Preview only. Never Publish.** Don't push to `dogelonrocketrally.grok.me` unless the user asks for it in so many words.
4. **The boost sound is an engine rev only.** No whoosh or turbo one-shot. `sfxBoost` / `sfxMiniTurbo` stay silent, and boost and mini-turbo feedback goes only through `Sfx.setEngine`.
5. Keep the drift tuning as it is: mini-turbo tiers at **blue 0.55 s, orange 1.15 s, pink 1.85 s** of drift.
6. No tall white roadside lamps or posts. Roadside props stay short and in theme colours.

## 1. What changed, area by area

**Track and width** (`spikeCourses.ts`, `spikeTrack.ts`, `buildKenneyTrack.ts`, `spikeOffroad.ts`)
- Each theme now has its own long course of about 765–790 m per lap. Every course has a long start straight, an S-bend and a hairpin.
- The road is wider and its width changes along the lap: about 6 m half-width on straights, about 5.1 m in hairpins and about 7.7 m in the start zone, with smooth blends between them. `trackCurve.userData.halfWidthAt(t)` gives the width at any point, and everything else reads it.
- The road is now one procedural strip mesh (surface, curbs and centre line, 3 draw calls). It uses new per-theme textures in `public/spike/road/`. The QA seam check finds 0 gaps.
- The START/FINISH gantry is grounded, and Highway has a new comms-tower landmark.
- The off-road ground hugs the road edge and has anti-tiling.

**Art and skies** (`public/spike/*`, `spikeDecor3d.ts`)
- New skies for all three themes (`01–03_sky_*`), refreshed road sheets (`04–06_road_*`, kept as a fallback) and new off-road ground textures.
- Roadside props were rebuilt as a themed, solid low-poly kit: grandstands, barriers, signs, arches, planters and neon pylons. Each prop kind is one InstancedMesh, so a theme costs 5–6 draw calls.
- Props are placed by metres along the lap and keep clear of the road, the curbs and the start zone. The tallest prop is about 2.6 m. There are no lamps and no white posts.

**Ships** (`spikeShips.ts` new, hooks in `spike3d.ts`)
- The player and all 7 rivals are now procedural 3D rocket ships instead of billboards. Each ship has 1–4 draw calls and fewer than 6k triangles.
- Rival ships lean and yaw with their steering and drifting.
- The flag `SPIKE_SHIPS_3D = false` in `spike3d.ts` switches back to the old hull and sprites.

**Exhaust and shield** (`spike3d.ts` Exhaust FX block)
- The flames are real 3D cones that start at each nozzle mouth, with a white-hot mouth disc. The old glow-sprite blob is gone.
- While you drift, the flame changes colour gray → blue → orange → pink to match the charge tier. It gets longer and hotter during a boost or mini-turbo.
- All rival flames are drawn by one instanced mesh, which costs +2 draw calls in total.
- No shared ship material is ever tinted. The shield bubble and spin-out code is unchanged.

**Items** (`spikeItems.ts`, one hook line in `spike3d.ts`)
- Rewritten for round 2. Every hit goes through one path for the player and rivals alike, and rivals can carry shields.
- Item behaviour:
  - The laser is swept along the track, so it can't tunnel through racers.
  - Bones home in on a target and also orbit the ship as a guard.
  - The magnet latches onto the racer directly ahead, and it is kept if you are in 1st.
  - Bark hits one racer.
  - Mines and slicks arm after a short delay.
  - EMP hits everyone within 18 m.
- Rivals roll items from the same position-weighted table as the player.
- Item effects are real meshes from pools. Nothing is allocated per frame.

**Drive feel and AI balance** (`spikeFeelExtras.ts`, `spikeRivals.ts`, `spike3d.ts`)
- Steering limits, the wall, off-road and coin spread all follow the local road width.
- Steering authority scales with width ("option A"). Centre to edge takes about 1.2 s at top speed.
- The ship tilt bug is fixed (no nose-down pitch or flips).
- Rivals hold 3 lanes, keep apart from each other, follow at a set gap and start from a 3-column grid. The AI difficulty table was retuned:
  - easy 0.86–0.90 × top speed
  - normal 0.92–0.96
  - hard 0.94–0.98, which gives a close, beatable pack
  - Easy and normal rivals are capped at orange mini-turbos.
- The drift and mini-turbo constants are unchanged (0.55 / 1.15 / 1.85 s).

**HUD and results** (`spikeHud.ts`, `spikeRace.ts`, `game-app.tsx`, `styles.css`)
- The title/menu layer is unmounted during a 3D race.
- AI difficulty buttons were added for 3D (Time Trial stays solo).
- Coin Hunt changes:
  - live POS
  - real rival coin counts
  - the target follows the real coin layout
  - coin icons in the standings
  - no "New record" badge for a 0-coin run
- Every racer gets their own finish time. Rivals still on track show a "~" estimate that is replaced live when they cross. Thousandths appear when two times tie at hundredths.
- **QA-gate fix (this round, `spikeRace.ts`):** coin counts now freeze at the finish line / TIME UP. Before, the ship kept collecting coins while it coasted through the 2.8 s FINISH hold, so the results showed more coins than the HUD at the finish (for example 48 → 51 and 28 → 31 in Coin Hunt). That was the "57 vs 50" report.

## 2. Files in the zip
| Path | Status | Area |
|---|---|---|
| `src/game/spikeCourses.ts` | modified | Track: long courses, width zones |
| `src/game/spikeTrack.ts` | modified | Track: laps, gantry, landmarks, width API |
| `src/game/buildKenneyTrack.ts` | modified | Track: strip road mesh + textures |
| `src/game/spikeOffroad.ts` | modified | Art: off-road ground conform + anti-tiling |
| `src/game/spikeDecor3d.ts` | modified | Art: themed instanced roadside props |
| `src/game/spikePickups.ts` | modified | Items/coins: 4 box rows per lap, width-aware coins, rival coin pickup |
| `src/game/spikeShips.ts` | **new** | Ships: 3D player + rival models |
| `src/game/spike3d.ts` | modified | Main loop: ships, exhaust, width limits, steering, debug hooks |
| `src/game/spikeItems.ts` | modified | Items round 2 |
| `src/game/spikeFeelExtras.ts` | modified | Drive feel: width source, wall/steer limits |
| `src/game/spikeRivals.ts` | modified | AI: lanes, separation, grid, difficulty table |
| `src/game/spikeRace.ts` | modified | Results: own finish times, coin freeze fix |
| `src/game/spikeHud.ts` | modified | HUD |
| `src/components/game-app.tsx` | modified | Menu AI picker, title-layer unmount, results screen |
| `src/styles.css` | modified | Coin Hunt standings style (3 lines) |
| `public/spike/01_sky_highway.png`, `02_sky_olympus.png`, `03_sky_neon_belt.png` | modified | Skies |
| `public/spike/04_road_highway.png`, `05_road_olympus.png`, `06_road_neon_belt.png` | modified | Road sheets (fallback) |
| `public/spike/offroad/{highway,olympus,belt}.png` | modified | Off-road ground |
| `public/spike/road/{highway,olympus,belt}_{surface,curb,center}.png`, `road.json` | **new** | Strip-road textures + sizes |
| `docs/item-juice-spike-round2.md`, `docs/exhaust-fx-spike3d-plumes-v1.md`, `notes/track-mesh/GROK_ROUND_v1.md` | new / modified | Lane notes (doc only) |

Left out on purpose: `node_modules`, `dist`, every `.bak` / `.pre-*` backup, `artifacts/`, `screenshots/`, `docs/shots/`, `public/spike/pre_v2_backup/` (old draft art), and the local-only QA scripts in `tools/`.

## 3. QA on the frozen snapshot (local, headless, Oct 4)
- `npx tsc --noEmit`: 0 errors (before and after the fix).
- `tools/local-spike-qa.mjs`: GATE PASS. 0 console errors, 0 failed or ≥400 requests, 0 seam gaps, all 3 themes matched, MT_SCRIPT gave [blue, orange, pink].
- Full route on Highway, Olympus and Belt in all three modes (Grand Prix 3-race cup with Next, Time Trial, Coin Hunt), plus a Hard cup and Mode-7 Classic after a 3D race: 0 console errors, 0 page errors, 0 failed or ≥400 requests.
- FPS numbers from headless SwiftShader don't mean anything. Check the frame rate on a real GPU in Preview.
- Extra checks:
  - A Hard GP race on Belt finished (twice).
  - Coin Hunt results now match the HUD at TIME UP on all 3 themes (for example 42/42, 40/40, 38/38). Before the fix, the coins collected during the FINISH hold were counted too (Belt: 38 at TIME UP, while the pickups counter reached 49 during the hold).
  - Every racer showed a distinct finish time.
  - Rivals don't pile up on Belt.
  - Mode-7 Classic renders after quitting a 3D race.
  - No tall white roadside props.
  - The title layer is unmounted during every race.
- The bundle was applied over a clean copy of the baseline zip, and `tsc --noEmit` gave 0 errors.
- Optional polish (not done): pickups still disappear while the ship coasts through the FINISH hold, even though they no longer count. `spikePickups` could skip collection once `race.locked()` is true.

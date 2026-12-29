# Track Mesh — Grok round v1

Owned: `src/game/spikeCourses.ts`, `src/game/spikeTrack.ts`, `src/game/buildKenneyTrack.ts` (+ QA harness `tools/local-spike-qa.mjs`).
No edits to other lanes' files. Backups of originals: `/workspace/artifacts/track-mesh-grok/backup/`.

## Courses (spikeCourses.ts)
Turtle paths (straights + exact-radius arcs), curvature box-filtered over 8 m (clothoid easements), closed by solving two
straights, sampled every 4 m into `CatmullRomCurve3` (catmullrom, tension 0.5). Design check script + plan image:
`/workspace/artifacts/track-mesh-grok/design/{check-courses.mjs,courses-plan.png}`.

| course | lap | bbox | aspect | min R (authored / measured) | min non-adjacent centre dist | hints |
|---|---|---|---|---|---|---|
| highway | 764.6 m | 234×140 | 1.67 | 15 / 14.3 | 30.3 m | .0791 .3684 .6161 .8210 |
| olympus | 772.9 m | 208×263 | 1.27 | 15 / 14.4 | 30.4 m | .0712 .3089 .4997 .7547 |
| belt    | 763.0 m | 262×151 | 1.73 | 16 / 15.2 | 32.3 m | .0721 .2543 .5375 .8664 |

Each has a long start straight, an S-bend and a hairpin. Worst edge-to-edge clearance vs local-width rule ≥ +9.3 m.

### Width API
- `baseHalfWidth = 3.5`, `HALF_WIDTH_ZONES = {normal:1, tight:6/7 (3.0), start:9/7 (4.5)}`, `WIDTH_BLEND_M = 24` (smoothstep).
- `COURSE_ROAD_WIDTH` 7, `COURSE_ROAD_HALF_WIDTH` 3.5, `COURSE_MAX_HALF_WIDTH` 4.5.
- `courseFor(id).userData = { pickupHints, roadHalfWidth: 3.5, halfWidthAt(t), course }`.
- `halfWidthAtOf(curve, fallback)` → local half width function for any curve; `courseHalfWidthAt(id)`, `courseMeta(id)`.
- `spikeTrack.trackHalfWidthAt(t)`; `trackEdgeInfo()` returns the local `halfWidth` / `offRoad` / `lost`.

## Road (buildKenneyTrack.ts) — strip road is default
`buildKenneyTrack(curve, {mode: "strips" | "kenney"})`, default `"strips"` → `buildRoadStrips()`. Group name stays `kenneyTrack`.
Meshes (3 draws): `roadSurface`, `roadCurbs` (+ outer skirts dropping 0.35 m), `roadCenter` (alphaTest 0.4).
Constants: `ROAD_CURB_WIDTH_M = 0.4`, `ROAD_CENTER_WIDTH_M = 0.15`, `ROAD_STRIP_LIFT_M = 0.003`, `ROAD_STRIP_STEP_M = 0.5`,
`ROAD_SKIRT_DROP_M = 0.35`, `ROAD_TEX_DEFAULT_SIZES = {curb 0.4×2, surface 4×4, center 0.15×3}`, `ROAD_TEX_BASE = "/spike/road"`.
Curb/centre widths are constant regardless of `halfWidthAt(t)`; surface fills between curbs. UVs in world metres, along-lap
repeats snapped to an integer per lap (no seam at t=0). Curb V=1 = outer edge (matches Spike Art road.json doc).
Textures: `public/spike/road/{theme}_{surface,curb,center}.png` + `road.json` sizes (detected via `import.meta.glob`, no 404
probes). Fallback: crops of the 04–06 sheets, then flat `ROAD_FLAT` colours. RepeatWrapping, anisotropy 8, mipmaps.
Kenney tile path kept behind `mode: "kenney"` (per-tile widthScale from `halfWidthAt`).

## Gantry / landmarks (spikeTrack.ts)
- START • FINISH gantry grounded: legs sunk 1.6 m, inner face at hw(0)+0.9, sign 4.7–6.46 m, two single-sided sign planes.
- Highway `hw-comms-tower` (infield, r=10): 3-tier stepped base, octagonal body, buttress fins, deck, mast, beacon ring, dish.
- Landmark placement uses distance to the local road edge; infield ≥ 8 m + radius.

## QA
`node tools/local-spike-qa.mjs --url 'http://localhost:8081/?spikeDebug' --prefix grok-tm --out /workspace/artifacts/track-mesh-grok`
Per Unity: the full gate is NOT run on live :8081 (load 30–220 + teammates' HMR reloads → 408s / crashed tabs). Evidence:
- `npx tsc --noEmit`: 0 errors (16:20 ET).
- Run3 (15:53 ET, sources unchanged since): all 3 themes loaded with 0 console errors, 0 failed/4xx; split textures matched;
  seam gaps 0 per theme (~44k point-in-quad probes, rings 1530/1547/1527, 0 reversed quads, lap-seam mismatch 0);
  track-only draws 4 (3 road + bg), 18.4k tris. Gate PASS on that run.
- Run7 (16:42 ET, partial, highway only): 0 console errors, 0 failed requests, 0 gaps / 44,341 probes, split PNGs + road.json sizes.
- Curb/centre width constant by construction: both curb edges sit on the same ring normal at HW and HW−0.4; centre ±0.075.
Shots: `/workspace/artifacts/track-mesh-grok/grok-tm-<theme>-{course-overhead,chase-straight,chase-hairpin-entry,chase-sbend,chase-gantry,chase-landmark}.png`.
Ship: harness bbox 2.12 W × 2.34 H × 2.51 L m (incl. wings to ±1.16 m in spikeShips.ts); fuselage ≈1.0 m. Road widths still use Unity's 1 m assumption.
Harness changes: retry on timeout/crash/reload, 120 s screenshot timeout, landmark shot picks 45–160 m.

## Call-site requests for other lanes (not edited)
- spike3d.ts (Drive Feel): `LATERAL_LIMIT`/`LATERAL_WALL` → per-frame `halfWidthAtOf(trackCurve)(t) + ~0.3`; scale `LATERAL_MAX`
  (AI lineScale, pickups lateralMax) with local half width; `createPickups({roadHalfWidth: (TRACK_RADIUS*3)/2})` →
  `trackCurve.userData.roadHalfWidth` (+ pass `halfWidthAt`). Dispose strip textures on teardown (minor).
- spikeFeelExtras.ts: `ROAD_HALF_WIDTH = 2.03` → `trackEdgeInfo().halfWidth`.
- spikeDecor3d.ts: `ROAD_HALF = 2.025` + décor offsets → `halfWidthAt(t)` + gap.
- spikePickups.ts: accept `halfWidthAt`.
- spikeOffroad.ts: `HUG_NEAR = 3.2` → ≥ `COURSE_MAX_HALF_WIDTH + 0.5`.
- Rivals: `GRID_LATERAL 0.62` can spread on the 9 m start.

## W6 update (17:00–17:15 ET): baseHalfWidth 3.5 → 6.0 (Unity)
- `baseHalfWidth = 6.0`; ratios unchanged → normal 6.0 (12 m road), tight 5.14 (10.3 m), start 7.71 (15.4 m).
- `WIDTH_BLEND_M` 24 → 30; start zone 22/40 → `START_ZONE_BEHIND_M = 28` / `START_ZONE_AHEAD_M = 50` (now exported).
- New: `startZoneOf(curve): {t0, t1}` (t0 = 1 − 28/L wraps past 0, t1 = 50/L), also `curve.userData.startZone`; type `StartZone`.
  highway {0.9636, 0.0650} · olympus {0.9647, 0.0631} · belt {0.9635, 0.0652}.
- Hairpins widened so the legs clear 2× local width: highway r15 → 19, olympus r15 → 18, belt r16 → 19.

| course | lap | bbox | aspect | min R authored / measured | min inner edge R | non-adj centre | worst edge gap vs need (2× width) | hints |
|---|---|---|---|---|---|---|---|---|
| highway | 769.2 | 234×140 | 1.67 | 19 / 18.2 | 12.4 | 38.2 | 26.3 vs 24 (+2.3) | .0787 .3662 .6287 .8221 |
| olympus | 792.6 | 215×267 | 1.25 | 18 / 17.3 | 11.5 | 36.3 | 27.1 vs 24 (+3.1) | .0694 .3032 .4916 .7521 |
| belt    | 766.4 | 265×151 | 1.75 | 19 / 18.5 | 12.2 | 38.2 | 26.3 vs 24 (+2.3) | .0718 .2532 .5350 .8708 |

Plan: `/workspace/artifacts/track-mesh-grok/design/courses-plan-w6.png`; metrics `design/w6-check.json`.
- Gantry scales with hw(0): legs 1.33×1.54 m, inner face 8.61 m (0.9 m outside the 7.71 m edge), sign 17.7×2.43 m,
  underside 5.6 m, beam top 8.45 m, span 19.9 m (≈2.35:1).
- Outside landmarks now need ≥ 8.5 m footprint-to-edge (`OUTFIELD_EDGE_CLEAR_M`), infield ≥ 8 m.
- Curb loader untouched (V=1 = outer edge).

### W6 fixed-step check (`design/w6-check.mjs`, track-only copy of the harness; no drive/FPS)
Run 17:10 ET, 1 attempt, 0 reloads: PASS — 0 console errors, 0 failed/4xx, themes matched (split PNGs) ×3,
seam gaps 0 (44,602 / 45,965 / 44,457 probes), curb 0.400–0.400 m and centre 0.150–0.150 m on every ring,
track-only draws 4 (18.5k tris). Landmark edge clearance: highway arch 8.75 / tower 44.48 (infield) / skyline 10.12;
olympus temple 9.51 / brazier 60.95 (infield) / pylons 9.73; belt ring gate 9.52 / planet 25.39 / reactor 62.33 (infield).
Shots: `grok-tm-w6-<theme>-{course-overhead,chase-straight,chase-hairpin-entry,chase-sbend,chase-gantry,chase-landmark}.png`
+ `grok-tm-w6-<theme>-contact.png`. (startZone export added after this run; additive userData only, tsc clean.)

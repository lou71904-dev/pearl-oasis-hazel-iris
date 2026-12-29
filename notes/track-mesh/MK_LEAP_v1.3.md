# MK Leap v1.3 — Kenney Track Mesh (bend coverage, readable theme UVs, merged tiles)

**Lane:** Track Mesh · **File changed:** `src/game/buildKenneyTrack.ts` only (spike3d.ts untouched).
**Scope:** local only — no Build/Preview upload, no Publish, no Mode-7. **Date:** 2026-09-29 (America/New_York).

## Changes (buildKenneyTrack.ts)
1. **Curvature-aware tile length.** Per sample: κ ≈ max tangent turn to either neighbour / step; tile length scale =
   `step · min(maxBendStretch, 1 + halfWidth·κ) · lengthOverlap / kenneyLength`. Caller's `lengthOverlap` (1.15) is the
   straight-line base. New option `maxBendStretch` (default 2.2). Centre-based placement + orientation basis unchanged.
   Per-tile scales in `userData.tileLengthScales`; `lengthScale` stays the base; `lengthScaleAvg/Max` added.
2. **Theme UVs rebuilt.** Kenney `roadStraight.glb` UVs are inch-scale (±39.37/tile) → 04–06 sheets repeated ~130×/tile and
   averaged to a near-black blur. Now each tile's UVs are baked from prototype-root positions:
   U = lap arc length / `uvWorldLength` (default roadWidth·16/9, snapped to an integer repeats-per-lap → 14 repeats, 7.45 wu),
   V = 0..1 across width. No stretch on bends; overlapping tiles sample the same texels (overlaps read seamless).
   `applyKenneyRoadTexture` uses repeat (1,1) when `userData.uvBaked` (legacy groups keep the old repeat) and sets anisotropy 8.
   Start tile UVs rebaked the same way (planar, world scale).
3. **Merged tiles (required for the ~750 m course).** All straight tiles → one `kenneyTilesMerged` mesh via
   `BufferGeometryUtils.mergeGeometries` (one shared MeshStandardMaterial; all Kenney parts use the theme map anyway).
   `kenneyStraight_i` remain as mesh-less Object3D markers holding each tile transform (diagnostics/QA probes).
   Option `mergeTiles` (default true; false = per-tile world-space meshes). Index auto-promotes to Uint32 past 65k verts.
4. **Seam lift.** Odd tiles +0.002 Y (`seamLift`) so overlap draw order is deterministic (no coplanar fighting).
5. **Ribbon height fix kept** from v1.2 local QA: `y = -(tileHeight/2) - ribbonRadius - 0.02` (ribbon top 0.03 below tile underside).

## Local results (`node tools/local-spike-qa.mjs --prefix local-v13`, headless SwiftShader)
| Check | Result |
|---|---|
| Seam probe gaps | **0 / 1224** (v1.2: 37/1224). Min centerline overlap 0.29; stretch avg 1.14×, max 1.405× (cap 2.2 not hit) |
| Theme art readable (chase) | **PASS** — Highway lane dashes + cyan/orange edge stripes, Olympus purple/gold streaks, Neon Belt lightning cracks all clearly visible |
| Discrete tiles, full lap | PASS — overhead + 8 loop samples |
| z-fighting / flicker | PASS visually (seam close-ups); frame diffs now include animated coins/rivals so aren't a clean z-fight metric |
| Ribbon poke-through | none |
| kenneyPlace | `'tiles'`; 72 markers; track meshes: 1 merged + 3 start + 1 ribbon |
| Whole-route gate (title → menu → 3D Spike, 3 themes, drive) | **PASS**: 0 console errors, 0 failed/404 requests |
| Drive (25 s after GO, centerline A/D) | moved (HUD max 78, 14.3 wu/s), boost fired, pickups 12 coins + 4 boxes (`__spikeDebug.pickups()`); mini-turbo not triggered (2 attempts) |

### Draw calls
- **Track-only (overhead, all tiles in view): v1.2 = 220 meshes/draw calls** (216 tile parts + 3 start + 1 ribbon) → **v1.3 = 5 meshes, 6 calls incl. background**.
- Scaling: v1.2 grows ~3 calls/tile (≈1 500 at 7× tiles); v1.3 stays 5 regardless of tile count.
- Whole scene now ≤183 calls / ~59k tris; other lanes added content since v1.2 (then 223 calls / 14k tris) so totals aren't comparable.

### FPS (not meaningful)
avg 2.7 fps, min 1 s window 0, worst frame 1.6 s — box load avg ~26 from other agents' concurrent SwiftShader runs. Re-measure on real GPU / idle box.

## Screenshots (`/workspace/artifacts/track-mesh/`)
`local-v13-{highway,olympus,belt}-{chase,overhead,oblique,loopNN}.png`, `local-v13-highway-seam{00,18,35,53}-{a,b}.png`,
`local-v13-drive-{low-speed,cruise,boost}.png`, `local-v13-report.json`.

## Open / for other lanes
- Kenney `roadStraight` cross-section runs along its X (curbs at x≈0.08–0.16 / 0.85–0.92), and tiles are placed with X along the
  track, so the 0.01 curb ridges run *across* the road on each tile (thin transverse bars). Orientation left as-is per instruction;
  a 90° prototype yaw would fix it (Track Mesh decision).
- `orientLengthAlongX` rotation is discarded when tile quaternions are set (pre-existing; no effect for the 1×1 roadStraight).
- 04_road_highway art has its dashed lane lines drawn as columns (transverse on the road) — Spike Art to confirm intent.

---

## v1.3.1 — Kenney prototype yaw (curbs lengthwise) — 2026-09-29

**Change (buildKenneyTrack.ts only, +34/−12 lines):** `orientLengthAlongX(loaded, yaw)` now wraps the loaded GLB scene in an
identity `Group` and applies the yaw to the CHILD (`tileYaw` option, default `KENNEY_ROAD_YAW = −π/2`: native Z → +X). The old
root-level yaw was silently discarded because per-tile placement overwrites the root quaternion; the child yaw survives into the
prototype-relative matrices used for merge/UV bake. Measurement (Box3) happens after the yaw. Same wrapper + yaw applied to
`roadStart` (native 1.26 X × 2.0 Z, i.e. same problem). Curvature stretch, world UVs, merge, seam lift and ribbon fix unchanged.

**Scale changes:** none that matter. kenneySize 1×0.02×1 (unchanged); center moved [0.15, 0, −1.15] → [1.15, 0, 0.15] (proof the
yaw is live). lengthScale 1.6664 / avg 1.8956 / max 2.3415 and widthScale 4.05 identical to v1.3. kenneyStartSize 2.0×0.668×1.26
unchanged (measurement already saw the yaw before; placement now matches it).

**Curb proof (numeric, merged geometry, tile 10 in its own frame):** all 48 raised (curb-top) vertices span the full tile length
(x −0.5…+0.5) and sit only at z = ±0.345…±0.418 of the ±0.5 half-width → two lengthwise curbs near the edges (≈1.40–1.69 wu
from centre after widthScale), none crossing the road.
Visual: `local-v131-highway-seam35-a.png`, `local-v131-highway-seam{00,18,53}-a.png`, `local-v131-highway-chase.png`,
`local-v131-{olympus,belt}-chase.png` — no transverse bars; only the thin tile-joint lines remain.
Start tile: the checkered strip under the START·FINISH gate is spikeTrack’s decal, not the Kenney start (it stays when
`kenneyStart` is hidden: `local-v131-start-with-kenneyStart.png` vs `local-v131-start-without-kenneyStart.png`). The Kenney
start sits mostly below the road surface (bbox-centred on the spine, pre-existing).

**Run `node tools/local-spike-qa.mjs --prefix local-v131`:** exit 1 → GATE FAIL **only on the mini-turbo check**:
0 console errors, 0 failed/404 requests (whole route, 1 attempt, 0 reloads), 0/1224 seam gaps, themes verified by road texture +
HUD (highway 04 / “HIGHWAY · CUP 1/3”, olympus 05 / “OLYMPUS”, belt 06 / “NEON BELT”), drive moved (HUD max 164), boost fired,
pickups 3 coins + 3 boxes. Track draw calls 6 (5 meshes + bg). FPS skipped (load avg 25.95 ≥ 4).
Mini-turbo (Drive Feel script via `?spikeDebug` stepper): FAIL, `mtLog()` empty. Evidence: after the 2.5 s settle the ship was
still `boosting:true, badge "DASH!"`, so blue likely fell inside boost/cooldown; blue release at `lateral −2.18` (road half-width
2.025 → off-road), speed then decayed 16 → 8.6 → 0, so orange/pink never charged (`driftCharge 0`). Owner: Drive Feel.

**Harness changes:** theme routing through the new menu (GP round 1 = Highway; Time Trial + `[data-track]` for Olympus / Neon
Belt), per-theme wait on real signals with FAIL on mismatch (`themeChecks`), `MT_SCRIPT` constants + ordered-tier check (SKIP when
stepper absent), whole-run retry on HMR navigation (`attempts`), FPS flagged invalid when load ≥ 4.

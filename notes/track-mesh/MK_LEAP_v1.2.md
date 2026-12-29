# MK Leap v1.2 — Kenney Track Mesh (thin fallback ribbon)

**Lane:** Track Mesh  
**Scope:** Preview only — **no Publish**, no Mode-7 work.  
**Date:** 2026-09-25 (America/New_York)

## Root cause (confirmed by live Preview QA)

Kenney GLBs load successfully (`roadStraight.glb` + `roadStart.glb` HTTP 200) and `buildKenneyTrack` clones 72 tiles into the group. Visual QA still saw only a smooth ribbon + theme UV markings because `kenneyFallbackRibbon` was built as:

```ts
new THREE.TubeGeometry(curve, 160, roadWidth / 2, 8, true)
```

Comment claimed a “thin TubeGeometry ribbon under tiles,” but `radius = roadWidth / 2` (~2.0 with v1.1 `roadWidth ≈ 4`) produced a **fat opaque pipe**. Flat Kenney tiles sit on the curve centerline (inside the pipe) and were completely hidden.

## Fix (v1.2)

In `src/game/buildKenneyTrack.ts`:

1. **Thin radius:** `Math.max(0.025, roadWidth * 0.02)` instead of `roadWidth / 2`.
2. **Slightly below tiles:** `ribbon.position.y = -0.04 + yOffset` (was `-0.02`).
3. **Draw order:** `ribbon.renderOrder = -1`; Kenney tile meshes `renderOrder = 1` so tiles sit on top of the gap-fill underlay.
4. **Place flag:** `group.userData.kenneyPlace = 'tiles'` when `segments > 0` (prototype loaded + tiles placed).
5. Ribbon remains a visible thin gap-fill underlay (not a fat pipe). Primary visibility fix is the radius change.

**Unchanged:** `spike3d.ts` call-site params stay `segments: 72`, `roadWidth: TRACK_RADIUS * 3.0`, `lengthOverlap: 1.15`.

## Files to upload (Preview)

| Path | Action |
|------|--------|
| `src/game/buildKenneyTrack.ts` | **Upload** (only changed file) |
| `src/game/spike3d.ts` | No change — do not re-upload for this fix |
| Mode-7 / other lanes | Do not touch |

## Success criteria

- [x] Ribbon no longer uses `roadWidth / 2` as tube radius
- [x] Tiles can sit visually on top of any underlay (thin radius + renderOrder)
- [x] Notes file written (`notes/track-mesh/MK_LEAP_v1.2.md`)
- [x] Local QA (2026-09-29): Kenney tile asphalt visible (not only smooth ribbon) — see below
- [ ] Live Preview QA (not done here — no uploads)

## Preview / Publish

- **Preview only** — verify Track Mesh lane after upload.
- **Do not Publish.**
- **Do not touch Mode-7.**

---

## Local test results — 2026-09-29 (America/New_York)

**Env:** local Vite dev via LOCAL-ONLY harness `vite.local.config.ts` (= `vite.config.ts` minus `grokPwaPlugin`; `scripts/grok-pwa-plugin.mjs` + `scripts/migrate.mjs` are platform files, absent locally — not created).
Start: `npx vite --config vite.local.config.ts --host 0.0.0.0` → http://localhost:8080/.
Renderer: headless Chrome, ANGLE → SwiftShader (Vulkan 1.3, CPU). WebGL2 OK.
QA harness: `node tools/local-spike-qa.mjs` (LOCAL ONLY). Artifacts: `/workspace/artifacts/track-mesh/local-v12-*.png` + `local-v12-report.json`.
No Preview/Build upload, no Publish, no Mode-7 changes.

### Typecheck
`npx tsc --noEmit`: 0 errors in `src/game/*`. 1 non-Track-Mesh error (not fixed): `server/middleware/grok-pwa.ts(26,8) TS2307 Cannot find module '../../scripts/grok-pwa-shared.mjs'` (platform file missing locally).

### In-page diagnostics (via three `__THREE_DEVTOOLS__` hook, no app changes)
| Item | Value |
|---|---|
| `kenneyStraight_*` tiles | 72 groups (216 meshes: grass/grey/road prims) + `kenneyStart` |
| `userData.kenneyPlace` | `'tiles'` ✅ |
| `userData.kenneySize` | length 1, width 1, height 0.02, center [0.15, 0, -1.15] |
| `kenneyStartSize` | 2.0 × 0.668 × 1.26 |
| `lengthScale` | 1.6664 (widthScale 4.05 → road width 4.05) |
| Ribbon | radius 0.081, renderOrder -1; tiles renderOrder 1 |

### Checks
| Check | Result | Notes |
|---|---|---|
| Discrete Kenney tile edges (not smooth ribbon) | **PASS** | Tile seams visible in chase, oblique, overhead and 8 loop samples around the full lap. |
| Asphalt continuous on bends | **FAIL** | Numeric probe: 37/1224 seam probes uncovered, all on the OUTER edge of bends (seams ~0, 8–9, 17–18, 33–37, 51–53; max yaw 16.6°/tile). Visible saw-tooth notches (sky shows through) in `local-v12-highway-seam35-a.png`. |
| Theme mats show | **PARTIAL / FAIL** | Maps 04/05/06 are assigned to every tile mesh (verified), but Kenney `roadStraight.glb` UVs span ±39.37 (inch units) per tile → texture repeats ~130×/tile and averages to its mean colour (near-black; slight violet/blue tint on Olympus/Belt). Theme art is not readable. |
| Road wider than ship | **PASS** | 4.05 wu road vs player hero ≈ 1 wu. |
| z-fighting / flicker | **PASS (after ribbon fix)** | Before fix: ribbon top (+0.041) poked 0.031 above tile top (+0.01) → dark pipe stripe down the centre in chase cam. After fix: none. Static-cam 400 ms frame diffs at 4 seams = 0.000% changed px; no coplanar overlap shimmer seen in SwiftShader. |

### Code change (buildKenneyTrack.ts only)
`ribbon.position.y = -0.04 + yOffset` → `-(measured.height / 2) - ribbonRadius - 0.02 + yOffset` (= -0.111). Ribbon top now 0.03 below tile underside.

### Not changed (recommendation for owner)
- **Bend gaps:** spike3d.ts passes `lengthOverlap: 1.15` explicitly, so changing the default in buildKenneyTrack.ts would have no effect. Offline replica + live in-page experiment (`--overlap-override 1.5`) → 0/1224 gaps at **lengthOverlap 1.5** (1.3 still leaves 3). Evidence: `local-v12-exp-overlap150-*.png`. Needs a call-site change in spike3d.ts (not this lane’s file) or a curvature-adaptive length scale in buildKenneyTrack.ts.
- **Theme UVs:** in `applyKenneyRoadTexture`, `tex.repeat` should compensate the inch-scale UVs (≈ `lengthScale / 39.37`) or UVs should be regenerated planar from tile positions. Not done (outside the allowed defaults/ribbon-offset tuning).

### Console / network (all phases, 3 themes)
Zero console errors or failed requests during any 3D Spike phase. Title/menu only:
- platform: `GET /favicon.svg` 404 (+ matching console error).
- Title/Mode-7 art (`rally.ts`, harness tags "Spike Art"): 404 `/sprites/ship-{jelly,crab,moth,cactus}.png` (± `?v=11`), `/sprites/item-{magnet,laser,bone,bark}.png?v=11`.
- Track Mesh / Drive Feel / Exhaust FX: none.

### Perf (headless SwiftShader CPU — real GPU much faster)
10 s drive (W held), Highway chase: avg 12.3 fps, min 1 s window 8 fps, worst frame 236 ms (earlier run: 13.9 / 12 / 121 ms). renderer.info: ≤223 draw calls, ≤14.4k triangles, 139 geometries, 55 textures, 11 programs. 72 tiles × 3 prims ≈ 216 draw calls — merging/instancing tiles would cut most of them.

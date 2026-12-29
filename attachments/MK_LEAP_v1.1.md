# Mario Kart Leap v1.1 — Kenney track mesh fix (preview only)

**Status:** Preview handoff — **do not Publish**. Mode-7 / `rally.ts` untouched.

**Date:** 2026-09-25 (ET)

## Playtest FAIL (confirmed)

Kenney road showed as **isolated small gray tiles** with severe gaps, **untextured** (not theme sheets 04–06), **narrower than ship**. Start tile not seen.

**Root suspicion (confirmed by Box3 measure):**

1. Hard-coded Kenney bbox `length/width = 1` ignored real geometric **center** — `roadStraight.glb` Box3 size is ~`(1, 0.02, 1)` but **center ≈ `(0.15, 0, -1.15)`** because the GLB node is translated `[-0.35, -0.01, -0.65]`. Old corner-pivot offsets (`translateX(-0.5)`, `translateZ(+0.5)`) left every tile mis-centered → gaps / tiny-looking strips.
2. Theme road texture often applied **before** `kenneyTrack` group existed (`setTheme` → `loadRoad` raced GLB). Cached apply only ran `if (cached)`; mats never stuck → gray tiles.
3. `applyKenneyRoadTexture` skipped non-`MeshStandardMaterial` meshes instead of replacing them.

## Fix (v1.1)

### `buildKenneyTrack.ts`

| Change | Detail |
|--------|--------|
| Measure Box3 | After load, `getSize` / `getCenter`; stash in `group.userData.kenneySize` |
| Orient | If longest horizontal ≠ +X, yaw prototype −90° once so length is +X before instancing |
| Center tiles | Place sample at measured center: `pos - R*(S*center)` (not assumed corner pivot) |
| Defaults | `segments: 72`, `roadWidth: 4.0`, `lengthOverlap: 1.15` |
| Start tile | Same measure/orient/center path (no longer uniform `widthScale` only) |
| `applyKenneyRoadTexture` | Replace any non-standard mat with `MeshStandardMaterial`; set `.map`; UV `repeat.set(Math.max(1, lengthScale), 1)` from `userData.lengthScale` |
| Fallback ribbon | `kenneyFallbackRibbon` — `TubeGeometry(curve, 160, roadWidth/2, 8, true)` at `y = -0.02`, included in group so texture pass hits it |

### `spike3d.ts`

| Change | Detail |
|--------|--------|
| Call options | `segments: 72`, `roadWidth: TRACK_RADIUS * 3.0` (~4.05), `lengthOverlap: 1.15` |
| Texture timing | Hoist `currentTheme` + `loadRoad`; after `scene.add(group)` **always** `loadRoad(currentTheme)` |
| Theme switch | `setTheme` → `loadRoad` unchanged and still works |

## Param table

| Knob | v1 | v1.1 default | Spike call site |
|------|----|--------------|-----------------|
| `segments` | 64 | **72** | `72` |
| `roadWidth` | 3.0 | **4.0** | `TRACK_RADIUS * 3.0` (= **4.05** with `TRACK_RADIUS=1.35`) |
| `lengthOverlap` | 1.08 | **1.15** | `1.15` |
| Kenney size | hard-coded 1×1 | **Box3 measured** + center | (in builder) |
| UV repeat | `(2, 1)` | `Math.max(1, lengthScale)` | via `userData.lengthScale` |
| Fallback | none | `kenneyFallbackRibbon` | (in builder) |

## Files Unity must upload to Build

| File | Action |
|------|--------|
| `src/game/buildKenneyTrack.ts` | **Upload** (Box3 measure, orient, center, defaults, texture replace, ribbon) |
| `src/game/spike3d.ts` | **Upload** (call-site options + post-add `loadRoad`) |
| `public/spike/kenney/*` | Unchanged — no re-upload needed |

Do **not** Publish. Preview merge / Build upload only.

## Expected visual

- Continuous Kenney asphalt wider than ship (~4.05), seams overlapped (1.15 × 72 samples).
- Theme maps 04 / 05 / 06 on H / O / B after group exists (no gray race).
- Start/finish tile visible at t=0, centered on spine.
- Thin ribbon under tiles prevents void if a tile gaps on a tight bend.

## Out of scope

- Mode-7 / `rally.ts`
- Publish / production ship
- Kenney GLB asset changes

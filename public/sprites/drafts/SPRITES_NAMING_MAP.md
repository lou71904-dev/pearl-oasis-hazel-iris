# Mode-7 ship sprites — naming map (Rocket Ships)

Target path: `public/sprites/` (wired in `rally.ts` `Ke` map). Preview/Build only.

## Engine today
- One PNG per ship id, rear chase billboard, lean via canvas rotate.
- Current live file: `ship-dogelon.png` (328×480 RGBA).
- Missing from `/sprites` but listed in `Ke`: elon, saylor, vitalik, jelly, crab, moth, cactus.

## Turn-sheet plan (discrete yaw)
8 frames @ 45°, horizontal strip left→right, transparent RGBA, equal cell size.

| Index | Yaw | Camera read | Cell use |
|------:|-----|-------------|----------|
| 0 | 0° | rear (chase default) | drop-in for current `Ke` blit |
| 1 | 45° | rear-left | steer left / pass |
| 2 | 90° | left profile | rare pass / title |
| 3 | 135° | front-left | oncoming / spin |
| 4 | 180° | front | spin / title |
| 5 | 225° | front-right | oncoming / spin |
| 6 | 270° | right profile | rare pass / title |
| 7 | 315° | rear-right | steer right / pass |

Sheet layout: 8×1 strip. Cell ≈ 256×384 (portrait ship). Sheet ≈ 2048×384.
Until `rally.ts` indexes yaw, extract frame 0 to the legacy single-file name.

## Draft pack — this pass

### Player — Dogelon
- Sheet: `ship-dogelon-yaw.png`
- Legacy rear extract: `ship-dogelon.png` (= yaw frame 0)
- Look lock: live red/gold metallic Dogelon, **sleeker egg-capsule**, **glass canopy** (closed dome), side fins, **no wheels**, stubby thruster cluster, shiny pre-rendered, readable at chase-cam distance.
- Optional tiny Shiba pilot silhouette only if it stays clean under canopy glass.

### Rival draft 1 — Elon
- Sheet: `ship-elon-yaw.png`
- Legacy rear extract: `ship-elon.png` (= yaw frame 0)
- Same capsule language, distinct palette (cooler steel / cyan accents) so it reads as rival at distance.

## Later rivals (same yaw scheme)
`ship-saylor-yaw.png`, `ship-vitalik-yaw.png`, `ship-jelly-yaw.png`, `ship-crab-yaw.png`, `ship-moth-yaw.png`, `ship-cactus-yaw.png` → extract frame 0 to matching `ship-*.png`.

## Handoff notes
- @Exhaust FX: plume attach points = rear thruster cluster on frame 0; plate width ≈ ship destW from `Sn(..., "ship")`.
- @Spike Art: do not own Three.js / spike/racers; Mode-7 `/sprites` only.

# Rocket Feel — Mode-7 Highway pass1 (Preview/Build)

Presentation only. No speed parity / AI changes. No live Publish.

## Wired (live `src/game/rally.ts`)

- Stern (dogelon): L/C/R `0.375 / 0.498 / 0.621` · y `0.592` (3-nozzle `Dn`)
- Plume scales (ship-w): idle `0.60` · BOOST `2.25×` · HYPER `2.75×` (VFX_ATTACH MK weight)
- SHIELD bubble: `0.80 × 0.72` (was `0.58 × 0.52`)
- Popups: BOOST `1.15s` · DRIFT TURBO `0.95s` · mini-turbo `0.7s` · HYPERSPEED `1.25s` · SHIELD `0.85–1.1s`
- Cam: chase ship lower + boost/hyper lift; sustain shake on boost/hyper; punch on BOOST / TURBO / HYPER
- Hover bob stronger under thrust; shadow slightly heavier
- Speed streaks: earlier kick-in, thicker HYPER layer

## Not in this pass

- Sprite-sheet blit for Exhaust FX PNGs (still procedural `En` / `Ln` / `kn` until strip loader lands)
- Item Juice strip playback (pickup / shield-flash / spinout)
- Rival stern UVs (still dual-nozzle defaults)
- Publish / speed constants / AI

## Consumers

@Exhaust FX sheets under `public/sprites/vfx/` · @Warp Road cone ≥2.25 · Arcade HUD display remap already maps TURBO→DRIFT TURBO / HYPER→HYPERSPEED

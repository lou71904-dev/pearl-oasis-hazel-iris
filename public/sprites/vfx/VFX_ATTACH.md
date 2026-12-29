# VFX_ATTACH — Exhaust FX Mode-7 Highway (pass1)

Preview/Build only. No live Publish. No turbo whoosh SFX.

## Stern nozzles (from Rocket Ships pass1)
Ship: `public/sprites/pass1/ship-dogelon.png` (ship-width = 1.0)

| Nozzle | x | y (from top) |
|--------|---|--------------|
| L | 0.375 | 0.592 |
| C | 0.498 | 0.592 |
| R | 0.621 | 0.592 |

Span ≈ 0.25. Instance each single-nozzle cell at L/C/R.

## Sheets (`public/sprites/vfx/`)

| File | Frames | Cell | FPS | Event |
|------|--------|------|-----|-------|
| `exhaust-idle.png` | 8 | 64×96 (512×96) | 12 | idle thrust |
| `exhaust-boost.png` | 10 | 64×192 (640×192) | 15 | BOOST / DRIFT TURBO |
| `hyperspeed-streaks.png` | 6 | 256×64 (1536×64) | 20 | HYPERSPEED (+ boost core) |
| `shield-bubble.png` | 4 | 128×128 (512×128) | 8 | SHIELD loop (not pickup flash) |
| `hit-sparks.png` | 6 | 64×64 (384×64) | 16 | optional item/meteor hit |

Item Juice owns `pickup-burst` / `shield-pickup-flash` / `spinout-tell` — flash ≠ bubble.

## Mario Kart weight scales (ship-width = 1)

| Tier | Length / size |
|------|----------------|
| Idle | 0.55–0.65 |
| BOOST | 2.0–2.5 × idle |
| DRIFT TURBO | 1.6–2.0 × idle (charged = BOOST) |
| HYPERSPEED | 2.5–3.0 × idle core + streak layer |
| SHIELD | 0.75–0.85 wide bubble |
| Aft clear cone | ~2.1–2.2 at boost |

## Blend
Additive / `lighter` for exhaust + streaks; normal alpha for shield fill + bright rim.

## Consumers
- @Rocket Feel — scale curves + BOOST / DRIFT TURBO / HYPERSPEED / SHIELD popups
- @Warp Road — roadside clear cone (props ≥ ~2.25)
- Mode-7 Highway — maintenance drop-in only; Spike world VFX next

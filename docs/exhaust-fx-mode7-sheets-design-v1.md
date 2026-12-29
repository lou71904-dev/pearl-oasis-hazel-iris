# Exhaust FX — Mode-7 RGBA sheet design v1 (Preview / Build only)

**Owner:** Exhaust FX  
**Consumers:** Rocket Look (integration), Rocket Feel (motion scale)  
**Blocked on:** Rocket Ships stern silhouette (nozzle UV / width) before final frame sizing  
**Do not Publish live. No turbo whoosh SFX** (boost stays engine-rev via Drive Feel / audio bus).

## Event name sync (arcade popups / timers)

| Design name | Wire to (Mode-7) | Notes |
|-------------|------------------|-------|
| IDLE | always-on when `speed >= 8` and not falling / heavy spinout | Procedural `En`/`Dn` today — replace with sheet |
| BOOST | popup `BOOST`; timer `boostT` | Item / pad / charged release |
| DRIFT TURBO | popup `TURBO` / `mini-turbo`; uses `boostT` + `driftCharge` release | Same plume family as BOOST; optional shorter “mini” trim |
| HYPERSPEED | popup `HYPER`; timers `hyperT` / `star` | Longer streak + hotter core |
| SHIELD | popup `SHIELD` / `SHIELD BROKE`; flag `shield` | Bubble overlay, not exhaust |

## Sheet pack (RGBA, additive-friendly)

### 1. Idle yellow–orange exhaust loop
- **File (proposed):** `public/sprites/vfx/exhaust-idle.png`
- **Layout:** horizontal strip, **8 frames**, ~64×96 px per frame (nozzle-up; flame grows “up” in sheet = aft in game)
- **Look:** dual soft cones, warm yellow → orange tips, low alpha fringe; subtle flicker (frame 1≈frame 5 for seamless loop)
- **Timing:** 12 fps loop (~66 ms/frame) while thrusting
- **Scale vs ship:** length ≈ **0.48 × ship width** (match current idle factor); dual nozzles use Rocket Ships `bt` UVs when delivered
- **Blend:** `lighter` / additive over ship sprite

### 2. Boost plume (2–3× idle)
- **File:** `public/sprites/vfx/exhaust-boost.png`
- **Layout:** **8–10 frames**, ~64×160 px (longer canvas)
- **Look:** cyan–white core, orange sheath; more persistent body than idle; mild length pulse
- **Timing:** 15 fps while `boostT > 0` (or Spike `boosting`)
- **Scale:** length **2.0–3.0 × idle** (Rocket Feel owns exact speed curve; Exhaust FX ships art at 2.5× nominal)
- **DRIFT TURBO:** reuse boost sheet at **0.75–0.9×** scale for `mini-turbo`; full scale for charged `TURBO`

### 3. Hyperspeed streak layer
- **File:** `public/sprites/vfx/hyperspeed-streaks.png`
- **Layout:** **6 frames**, widescreen strip ~256×64 (horizontal motion streaks) **or** radial dash ring — prefer **horizontal side streaks** for Mode-7 chase
- **Look:** thin gold–white dashes with soft trail; reads as speed, not fire
- **Timing:** 20 fps while `hyperT > 0` or `star > 0`; draw **behind** ship, **in addition to** boost/hyper exhaust core
- **Hyper exhaust core:** reuse boost sheet recolored gold–orange at **~0.92 × ship width** length (current hyper factor)

### 4. Translucent blue shield bubble
- **File:** `public/sprites/vfx/shield-bubble.png`
- **Layout:** **1 static** soft ellipse + optional **4-frame** rim shimmer (64–128 px)
- **Look:** pale blue `rgba` fill (~8–18% center), brighter rim; no hard outline spam
- **Timing:** shimmer 8 fps while `shield > 0`; hide on `SHIELD BROKE` with one-shot crack (optional spark burst)
- **Scale:** ~0.58 × ship width × 0.52 × ship height (match current ellipse)

### 5. Optional item-hit spark
- **File:** `public/sprites/vfx/hit-sparks.png`
- **Layout:** **6 frames**, 64×64 radial burst
- **Look:** yellow–white sparks, short life
- **Timing:** one-shot ~0.25–0.4 s on item / meteor hit when shield does not absorb
- **Note:** Mode-7 already has procedural `Q` sparks — sheet is upgrade, not blocker

## Naming map (for Rocket Look)

```
exhaust-idle.png      → IDLE loop
exhaust-boost.png     → BOOST + DRIFT TURBO (scale variant)
hyperspeed-streaks.png→ HYPERSPEED layer
shield-bubble.png     → SHIELD
hit-sparks.png        → optional hit
```

## Sizing gate

**Do not finalize pixel size / nozzle separation until Rocket Ships posts stern silhouette + `bt` UV map.**  
Current Mode-7 dogelon nozzle hint: `{ l: 0.316, r: 0.682, y: 0.905, s: 1 }` — dual nozzles.

## Out of scope this pass
- Spike 3D mesh / Lock A hull (separate Preview path — already shipping procedural)
- Turbo whoosh one-shots
- Live Publish

## Handoff
1. Exhaust FX posts this design (now)  
2. Rocket Ships → stern sheet + `bt`  
3. Exhaust FX → final RGBA strips sized to stern  
4. Rocket Look → wire sheets  
5. Rocket Feel → motion / scale vs speed & boost

## Mario Kart weight upgrade (Unity 2026-09-25)

Bar is **Mario Kart Mode-7 juice**, not the clip’s thin thrust. Upsize once Rocket Ships stern lands:

| Tier | Was (provisional) | MK-weight target |
|------|-------------------|------------------|
| Idle | 0.48 ship-w | **0.55–0.65** ship-w, denser yellow-orange body |
| BOOST | 1.2–1.45 | **2.0–2.5× idle** length, fat cyan-white core |
| DRIFT TURBO | same family | **1.6–2.0× idle** (charged = BOOST tier) |
| HYPERSPEED | 0.92 + streaks | **2.5–3.0× idle** core + thick gold-white streak layer |
| SHIELD | 0.58×0.52 | **0.75–0.85** ship-w bubble, thicker rim shimmer |
| Hit sparks | optional | larger radial burst (~1.2× prior) |

Still: no turbo whoosh SFX · Preview/Build only · three-thruster attach from Ships rear plate.

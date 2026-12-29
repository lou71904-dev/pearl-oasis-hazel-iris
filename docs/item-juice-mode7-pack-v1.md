# Item Juice — Mode-7 pack v1 (Preview / Build only)

**Owner:** Item Juice  
**Consumers:** Rocket Look (sprite load + draw), Rocket Feel (spin/bob timing), Arcade HUD (ITEM / BOOST / SHIELD popups), Exhaust FX (shield bubble handoff)  
**Do not Publish live.** Preview / Build Mode-7 drop-ins only.  
**Out of scope this pass:** ship sheets, road textures, shield-bubble art (Exhaust FX owns `shield-bubble.png`), live CDN publish.

## Why this pack

Mode-7 Ke map already loads `/sprites/coin.png` and `/sprites/itembox.png` (`?v=11`). Draw path squash-spins both via canvas `scaleX = abs(sin(...))` and bobs Y with `sin`. Fallbacks today are a flat gold ellipse / blue rect because only `ship-dogelon.png` lived in `public/sprites/`.

This pack ships **single-frame** readable RGBA PNGs (not turn sheets) so the existing squash-spin reads as a rotating coin / pulsing box.

## Palette lock

Sampled from `public/sprites/ship-dogelon.png`:

| Role | Approx RGB | Use |
|------|------------|-----|
| Metallic red | ~186, 41, 34 | Coin Mars disc |
| Gold mid | ~205, 161, 88 | Coin body / box gold frame |
| Gold highlight | ~240, 224, 176 | Rim specular |
| Shiba tan | ~197, 147, 94 | Item-box face |
| Arcade cyan / magenta / lime / yellow | saturated neons | Item-box energy rim (MK-style) |

## Pack contents

### Shipped now (v1)

| Asset | Path | Size | Notes |
|-------|------|------|-------|
| Coin | `public/sprites/coin.png` | 128×128 RGBA | Thick gold coin, soft warm fringe, recessed face, **Mars-red disc + gold 5-point star** center mark. High-contrast rim for squash-spin silhouette. |
| Item box | `public/sprites/itembox.png` | 128×128 RGBA | Front-facing rounded cube with slight isometric top/side bevel. Cyan→magenta→yellow→lime arcade rim, gold Dogelon inner frame, **clear Shiba face logo** (not a `?`). Corner sparkles. |

Wire already present in `src/game/rally.ts`:

```
coin: `/sprites/coin.png?v=11`
box:  `/sprites/itembox.png?v=11`
```

**No `rally.ts` edits required** for this drop-in (paths match). Bump `?v=` only if cache-bust needed after art iterates.

### Later (same pack family)

v1.1 drew the three VFX strips below — see **v1.1 sheets**. Remaining later: optional SHIELD-broke crack spark; cache-bust `?v=` bumps after Look wires sheets.

## Event sync (Arcade HUD + Exhaust FX handoff)

| Design / popup | Mode-7 signal | Item Juice | Arcade HUD | Exhaust FX |
|----------------|---------------|------------|------------|------------|
| Coin pickup | `kind === 'coin'` hit; `coins++`; milestone `coinMark` | Coin sprite + **v1.1 pickup-burst** | Optional `+N` / coin ticker | — |
| Item box hit | `kind === 'box'` hit; item roll | Item-box sprite + **v1.1 pickup-burst** | `ITEM` / rolled item name | — |
| BOOST | popup `BOOST`; timer `boostT` | — (no art) | Popup | Boost plume sheet |
| SHIELD gain | flag `shield`; popup `SHIELD` | **v1.1 shield-pickup-flash** (sheet ready; Look wires) | `SHIELD` | **Owns shield bubble** while `shield > 0` |
| SHIELD broke | `SHIELD BROKE` | Optional crack spark (later) | Popup | Hide bubble |
| Spin-out / coin loss | meteor/item hit with coins | **v1.1 spinout-tell** (sheet ready; Look wires) | Coin loss toast | Hit sparks optional |

**Handoff rule:** Item Juice never draws the shield bubble. Exhaust FX design (`docs/exhaust-fx-mode7-sheets-design-v1.md`) remains source of truth for bubble timing / scale.

## File paths (canonical)

```
public/sprites/coin.png                     ← v1 shipped
public/sprites/itembox.png                  ← v1 shipped
public/sprites/vfx/pickup-burst.png         ← v1.1 shipped
public/sprites/vfx/spinout-tell.png         ← v1.1 shipped
public/sprites/vfx/shield-pickup-flash.png  ← v1.1 shipped
```

Do **not** overwrite: `ship-*.png`, road textures, or Exhaust FX `vfx/shield-bubble.png` / exhaust sheets.

## Timing notes (Rocket Feel)

Existing Mode-7 draw already owns motion; Item Juice art assumes:

| Motion | Suggested feel | Art implication |
|--------|----------------|-----------------|
| Coin squash-spin | `scaleX = abs(sin(ωt))`, ω ≈ 2π × (1.2–1.8 Hz) | Single front face; thick rim so edge-on squash still reads gold |
| Coin bob | `y += sin(ω_b t) * amp`, amp small (~2–4 px screen) | Soft fringe OK; keep hard silhouette inside fringe |
| Box squash-spin | Same squash family, slightly slower than coin (~0.8–1.2 Hz) | Face logo centered; avoid asymmetric marks that swim under squash |
| Box bob | Slightly larger amp than coin | Bevel + rainbow rim keep “cube” read when flattened |
| Pickup burst (later) | One-shot 0.25–0.4 s @ ~18–24 fps on collect | Additive-friendly; Rocket Feel triggers at contact frame |
| Shield pickup flash (later) | One-shot ~0.2 s on shield gain, **under** Exhaust bubble fade-in | Does not replace bubble |

Rocket Feel owns exact ω / amp / collect juice curves; this pack only guarantees **readable single frames** under those transforms.

## Style checklist

- [x] Arcade Mario Kart readability at Mode-7 chase distance  
- [x] Dogelon red/gold metallic language from `ship-dogelon.png`  
- [x] Item box shows clear dog/Shiba logo face (not `?`)  
- [x] Transparent RGBA, ~128×128 square  
- [x] Single-frame (no turn sheets) for squash-spin path  
- [x] Shield bubble left to Exhaust FX
- [x] v1.1 pickup-burst / shield-pickup-flash / spinout-tell strips (Preview only)  

## Preview / Build gate

1. Drop PNGs into `public/sprites/` (done).  
2. Run Mode-7 Preview / Build with `?v=11` (or bump). Confirm coin / box replace gold ellipse / blue rect fallbacks.  
3. **Do not Publish** until Rocket Look + Feel sign off squash readability and HUD sync.  

## Handoff

1. Item Juice → coin + itembox PNG + this design (v1); VFX strips (v1.1)  
2. Rocket Look → confirm load + draw for coin/box; wire v1.1 VFX strips (paths ready)  
3. Rocket Feel → tune spin/bob; map burst/flash/tell one-shot timings  
4. Exhaust FX → shield bubble remains theirs; consume `shield-pickup-flash` under bubble fade-in  
5. Arcade HUD → keep ITEM / BOOST / SHIELD popup names aligned with table above

## v1.1 sheets (Preview / Build — follow-up)

**Shipped this pass.** Still **no live Publish**. `rally.ts` unchanged — Mode-7 still uses procedural `Q` / `Xt` until Rocket Look wires these strips. Exhaust FX keeps `shield-bubble.png`; this pack only adds the one-shot rim flash.

| Asset | Path | Sheet | Cells | Suggested fps | Notes |
|-------|------|-------|-------|---------------|-------|
| Pickup burst | `public/sprites/vfx/pickup-burst.png` | **384×64** RGBA | **6** × 64×64 horizontal | **~15–20** one-shot (~0.3–0.4 s) | Gold/cyan(/magenta accent) radial arcade fireworks for coin + box collect. Frame 0 densest; fade by frame 5. Additive-friendly. |
| Shield pickup flash | `public/sprites/vfx/shield-pickup-flash.png` | **384×96** RGBA | **4** × 96×96 horizontal | **~12** one-shot (~0.25–0.35 s) | Soft expanding cyan/white rim + sparkles on **SHIELD** gain. **Not** a bubble — draw under Exhaust FX bubble fade-in. |
| Spin-out tell | `public/sprites/vfx/spinout-tell.png` | **384×64** RGBA | **6** × 64×64 horizontal | **~15–18** one-shot | Red–white radial knock tell when item/meteor knocks coins (pairs with hit sparks). |

### Regenerator

```
/workspace/.venv-itemjuice/bin/python scripts/gen-item-juice-vfx-v1_1.py
```

### Wire status

- Paths exist under `public/sprites/vfx/` for Rocket Look drop-in.
- **Do not edit `rally.ts` in this pass** — procedural collect / shield juice remains until Look maps sheet frame indices + blend (`lighter`).
- Do **not** overwrite: `ship-*.png`, road textures, Exhaust FX `vfx/shield-bubble.png` / exhaust sheets.

### Canonical paths (updated)

```
public/sprites/coin.png                     ← v1 shipped
public/sprites/itembox.png                  ← v1 shipped
public/sprites/vfx/pickup-burst.png         ← v1.1 shipped
public/sprites/vfx/shield-pickup-flash.png  ← v1.1 shipped
public/sprites/vfx/spinout-tell.png         ← v1.1 shipped
```

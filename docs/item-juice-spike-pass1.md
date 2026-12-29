# Item Juice — 3D Spike pass 1

Local only (no Build Preview, no Publish, no push). Module: **`src/game/spikeItems.ts`**.
Backups: `artifacts/backups/spike3d.ts.itemjuice-pre.bak` (before any work), `artifacts/backups/spike3d.ts.itemjuice-prehook.bak` (right before the hook edit).

## Scope (after the Unity scope change)

| Owner | What |
|---|---|
| **Spike Art · `spikePickups.ts`** | Coin + item-box meshes, placement, spin/bob, respawn, coin count (`getCoins`), `onCoin` / `onBox` events. **Item Juice builds none of this.** |
| **Item Juice · `spikeItems.ts`** | Pickup burst VFX, spin-out (player + rivals), roulette, 10 item effects, rival item use, item-slot state, temp slot DOM. |
| Exhaust FX | Thrusters + shield bubble. Subscribes to `onSpinout` / `spinoutProgress` (already wired via `import.meta.glob`) and can use `onShield` / `isShielded`. |
| Arcade HUD | Final item-slot chrome. Reads `getItemSlot()` / `onItemSlot()`. |
| Drive Feel · `spikeRivals.ts` | Rival driving + race order. Item Juice reads `rivalField.playerPosition()` / `total()` for the odds. |

## spike3d.ts hook (all lines tagged `// Item Juice:`)

```ts
import { createSpikeItems } from "./spikeItems"; // Item Juice: bursts, spin-out, roulette + items
…
  const itemRivalGroups = aiRacerGroups.map((a) => a.group); // Item Juice: rival visuals (allocated once)
  const spikeItems = createSpikeItems({ scene, container, curve: trackCurve, trackLength, shipGroup, getPlayer: () => ({ t: tParam, lateral, speed }), requestBoost: (d, b) => startBoost(d, BOOST_MULT, b), getRivals: () => itemRivalGroups, rivalNames: RACER_IDS, getPlace: () => ({ position: rivalField.playerPosition(), total: rivalField.total() }), aiItems: true, onRivalHit: (i: number) => rivalField.hitRival(i) }); // Item Juice (+ Drive Feel rival slowdown)
  const itemJuiceUnsubs = [pickups.onCoin((e) => spikeItems.onCoinCollected(e.pos)), pickups.onBox((e) => spikeItems.onBoxCollected(e.pos))]; // Item Juice: Spike Art pickup events
…  (tick, right before renderer.render)
    spikeItems.update(dt); // Item Juice: after ship/cam placement (visual-only spin on top)
…  (dispose)
      itemJuiceUnsubs.forEach((u) => u()); spikeItems.dispose(); // Item Juice: dispose
```

No physics constants, AI, camera, road, hull or thruster code was touched.

## Controls

* **E** uses the held item (Shift = drift and Space = boost were already taken). Tapping the temp item slot also uses it (touch).
* **J** is a debug spin-out (H is the Highway theme key).
* Esc, W/A/S/D, Shift, Space and H/O/B are unchanged.

## Public API (module-level exports, safe with or without an instance)

```ts
// Spike Art → Item Juice (already wired in spike3d via pk.onCoin / pk.onBox)
onCoinCollected(pos: Vector3); onBoxCollected(pos: Vector3);
// Any hit path (hazards, rival contact, future items)
triggerSpinout(reason?: string): boolean   // false if blocked (star / shield / bone orbit) or already spinning
// Exhaust FX
onSpinout(cb: (phase: "start" | "end", durationSec: number) => void): () => void
spinoutProgress(): number   // 0..1 while spinning, 0 when idle
isSpinningOut(): boolean
onShield(cb: (on: boolean) => void): () => void;  isShielded(): boolean
// Arcade HUD
getItemSlot(): { item: ItemId|null; rolling: boolean; rollingFace?: ItemId; usesLeft?: number; name?: string; icon?: string }
onItemSlot(cb) => unsub      // fires on every roulette face change + item change
// Spike Art coin count (a spin-out drops coins)
onCoinsDropped(cb: (n: number) => void) => unsub   // n = 3 per spin-out; Spike Art decides whether to subtract
// Rivals
notifyRivalItem(rivalIndex)  // e.g. spikeRivals.onRivalPickup → rival uses an item now
useItem()
// Also exported: ITEM_JUICE (tuning), SPIKE_ITEMS (defs), ITEM_ODDS, rollItem(place,total), tierForPlace()
```

Instance handle (from `createSpikeItems`): `update, triggerSpinout, onCoinCollected, onBoxCollected, useItem, giveItem(id), startRoulette, clearItem(alsoBuffs?), getItemSlot, notifyRivalItem, setPlaceOverride(n|null), aheadPoint(m), stats(), dispose`.
Dev builds also expose `window.__spikeItems` (handle) and `window.__spikeItemsApi` (the module listeners) for tests.

## VFX (all pooled, nothing allocated per frame)

| Event | Look |
|---|---|
| Coin pickup | `pickup-burst.png` billboard (6×64, 22 fps) at 1.6 m, 16 gold + 4 white sparks, and a `coin.png` ghost that flies to the ship in 0.28 s with an arc, shrinking and flipping, then pops 6 sparks on the hull. |
| Box pickup | Same sheet at 3.4 m, 26 cyan/magenta + 18 gold sparks, 18 small tetra shards (cyan/magenta/gold, additive, tumbling with gravity, velocity biased up and forward along the ship's travel so they never swarm the chase cam), a cyan floor ring and a faint cyan/magenta screen flash, then the roulette starts. |
| Player spin-out | 1.5 turns (540°) of **visual-only** yaw over 0.9 s (ease-out cubic) plus a 0.28 m hop, via `shipGroup.rotateY` after spike3d's `lookAt`, so heading and physics are untouched. Also `spinout-tell.png` following the ship, a `hit-sparks.png` pop, 26 red/white sparks, a red-white radial screen flash, "SPIN OUT" callout, 3 dropped coins bouncing out, and `sfxSpinout`. 1.4 s of hit immunity. |
| Rival hit | Billboards get **no 3D yaw**. Instead there's a horizontal flip-flop: `group.scale.x` swings ±1 three times over 0.9 s and is then restored, with `spinout-tell` + `hit-sparks` flashes and red/white sparks. |

Particles: one `THREE.Points` of 384 with a custom additive shader (soft core + star glint), ring-buffer emit. Sprite pools: pickup 6, spin 3, shield 1, hit 4, coin ghosts 12, shards 18, rings 5, projectiles 6+6, hazards 8, orbit bones 3.

## Items (ItemId set from `types.ts`, behaviour mirrors `rally.ts`)

Speed only changes through the **existing `startBoost(duration, BOOST_MULT, badge)` hook**. It uses the same multiplier as Space boost. The hook refuses while another boost or its cooldown is running, so item boosts (Rocket Boost, Doge Star, Magnet) are **queued** and retried every frame for up to 2.5 s. The item is consumed on use, like MK. There's no speed dip on spin-out because Spike has no throttle/slow hook. Rival slowdown belongs to Drive Feel. They wired `onRivalHit → rivalField.hitRival(i)` into the hook line.

| Item | Spike name | Charges | Effect in Spike |
|---|---|---|---|
| boost | Rocket Boost 🚀 | 1 | `startBoost(1.6 s)`, orange flare + ring |
| shield | Shiba Shield 🛡️ | 1 | Blocks next hit for up to 8 s; `shield-pickup-flash` sheet. Bubble = Exhaust FX (`onShield`); temp faint cyan halo behind `DRAW_FALLBACK_SHIELD` |
| emp | Ion EMP ⚡ | 1 | 18 m radial pulse, flip-flops every rival in range, `sfxEmp` |
| star | Doge Star ⭐ | 1 | 4 s invulnerable + `startBoost(2 s)`, rainbow halo + sparkle trail, ramming a rival flip-flops it, `sfxStar` |
| slick | Mars Slick 🛢️ | 1 | Oil puddle dropped 2.6 m behind (22 s life), spins whoever drives through |
| mine | Moon Mine 💣 | 1 | Blinking spiked mine dropped behind, arms after 0.6 s, explodes (sparks + ring) |
| magnet | Doge Magnet 🧲 | 1 | Red tether to the nearest rival ahead (≤45 m) for 1.7 s + `startBoost(1.3 s)` (rally: latch + boost) |
| laser | Rocket Laser 🔴 | 3 | Fast red bolt (ship speed + 90 m/s, 0.7 s), aimed toward the nearest rival ahead |
| bone | Bone Toss 🦴 | 3 | 3 bones orbit the ship (each blocks one hit); E throws one homing bone (ship speed + 22 m/s) |
| bark | Big Bark 🐕 | 1 | Gold shockwave rings, a random rival is "barked" (flip-flop), "WOOF!" |

Your own hazards can't hurt you for their first 1.5 s.

### Odds by position (`ITEM_ODDS`, %). Tier = position fraction across the field

| Tier | Positions (8 racers) | boost | shield | emp | star | slick | mine | magnet | laser | bone | bark |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 leader | 1st | 15 | 30 | – | – | 20 | 20 | – | 5 | 10 | – |
| 1 front | 2nd–3rd | 25 | 20 | – | – | 10 | 5 | 10 | 10 | 20 | – |
| 2 mid | 4th–5th | 15 | – | 15 | – | – | 10 | 10 | 20 | 15 | 15 |
| 3 back | 6th–8th | 15 | – | 10 | 25 | – | – | 20 | 15 | – | 15 |

Roulette: 1.2–1.6 s. Faces cycle from 0.05 s up to 0.2 s per face, then a 1.3× pop and `sfxItemGet`. Holding an item means a box gives no new roll (MK rule).

### Rival (AI) items: simple + fair

Every 11–18 s, one rival within 32 m of the player uses a basic item. A rival **ahead** drops a mine or slick on its line (clamped to ±1.0 lateral). A rival **behind** throws a homing bone and a "⚠ NAME · BONE" warning shows. The player can dodge, or block with shield / star / orbit bones. Hits only spin the ship visually and drop coins, so no one's speed changes and parity holds. Follow-up: have rivals roll the real table via `spikeRivals.onRivalPickup → notifyRivalItem`, plus a Drive Feel slowdown in `onRivalHit`.

## Tuning constants (`ITEM_JUICE`)

`SPIN_DURATION 0.9 · SPIN_TURNS 1.5 · SPIN_HOP 0.28 · SPIN_COINS_DROPPED 3 · SPIN_IFRAMES 1.4 · RIVAL_FLIP_DURATION 0.9 · RIVAL_FLIPS 3 · ROULETTE_MIN/MAX 1.2/1.6 · COIN_FLY_TIME 0.28 · BOOST_ITEM_SEC 1.6 · STAR_SEC 4 · STAR_BOOST_SEC 2 · SHIELD_SEC 8 · MAGNET_SEC 1.7 · MAGNET_BOOST_SEC 1.3 · MAGNET_RANGE 45 · EMP_RADIUS 18 · LASER_SPEED 90 · LASER_LIFE 0.7 · BONE_SPEED_ADD 22 · BONE_LIFE 2.6 · HAZARD_LIFE 22 · HAZARD_ARM 0.6 · AI_ITEM_MIN/MAX 11/18 · AI_ENGAGE_RANGE 32 · PARTICLES 384`

## Temporary HUD

The Spike HUD had no item slot, so there's a **TEMP** 4.6 rem gold plate under the theme plate (`data-item-juice="temp-item-slot"`) with icon, name, "· E" hint and ×N charges. Arcade HUD should replace it by reading `getItemSlot()` / `onItemSlot()` and delete the `slotEl` block. The callout toast sits at top 27% (the BOOST badge is at 42%). There's no coin counter: Spike Art owns the coin count.

## Test

`node artifacts/item-juice/spike-items-test.mjs [http://localhost:8080/]` (Playwright + SwiftShader). It sets `localStorage["drr-view"]="spike"`, opens the menu with Enter, clicks **Start race** (the 3D tag), drives through real Spike Art pickups, then drives each item through `window.__spikeItems`. Screenshots and `console-log.txt` / `network-log.txt` go to `screenshots/item-juice-spike/`.

### Results (2026-09-29, local dev server :8080, SwiftShader)

* Console errors **0**, responses ≥400 / failed requests **0** (`console-log.txt`, `network-log.txt`).
* `npx tsc --noEmit`: 0 errors in spikeItems.ts / spike3d.ts. 1 pre-existing error: `server/middleware/grok-pwa.ts` can't find `scripts/grok-pwa-shared.mjs`.
* Real Spike Art events fire the bursts. In one full run: 60 coin and 19 box events, 3 rival hits (e.g. "BONK · VITALIK"), 1 spin-out, 1 shield block.
* `onSpinout` fired `start:0.9`, then `end`, and `spinoutProgress()` read ~0.98 near the end.

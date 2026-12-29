# Item Juice · 3D Spike · Round 2

**Copy:** `/workspace/dogelon-rocket-rally-grok/` (Grok workspace). Local only: nothing published, no Preview uploaded, nothing pushed.
**Base:** `src/game/spikeItems.ts` pass 1 (backup: `artifacts/backups/spikeItems.ts.round2-pre.bak`; spike3d backup `artifacts/backups/spike3d.ts.item-juice-r2-pre.bak`).

## Files
| file | change |
|---|---|
| `src/game/spikeItems.ts` | Round-2 rewrite (self-contained; same exports and module API as pass 1, plus a few DEV/test helpers). |
| `src/game/spike3d.ts` | **One tagged line changed** (the `createSpikeItems({...})` call, `// Item Juice ... r2: magnet nudgePlayerLateral`): adds `nudgePlayerLateral: (d: number) => { lateral += d; }`. Every other `// Item Juice:` hook was already present and is unchanged (import, `itemRivalGroups`, pickup `onCoin/onBox`, `spikeItems.update(dt)`, dispose). |
| `tools/item-juice-r2-qa.mjs` | New local headless harness (Playwright, :8081). |
| `docs/item-juice-spike-round2.md` | This doc. |

Not touched: hulls / `spikeShips.ts`, plumes, road, camera, `audio.ts` (sfxBoost / sfxMiniTurbo stay empty), `spikePickups.ts`, `spikeRivals.ts`.

## Unchanged contracts
`onSpinout` / `spinoutProgress` / `isSpinningOut`, `getItemSlot` / `onItemSlot`, `onCoinsDropped`, `onShield` / `isShielded`, `notifyRivalItem`, `useItem`, the toast `[data-item-juice="toast"]`, **E** = use item, **J** = debug spin-out, `DRAW_FALLBACK_SHIELD = true`, the position-weighted roulette over 10 items (`ITEM_ODDS`, `rollItem`), and pickup bursts on Spike Art's `onCoin` / `onBox`.

## Racer model
Every racer has an index: `-1` = player, `0..n-1` = rival (same order as `getRivals()` / `RACER_IDS`). Each frame `refreshRacers()` reads spine `t` and lateral for every racer. It uses a LUT sized to the lap (about 1 sample per 1.25 m, searched in a local window, then projected onto the tangent), so nothing is allocated per frame. Every item and every hit goes through one gate, **`hitRacer(victim, kind, owner)`**:
- player → `doSpinout(reason)` (visual 540° spin, blocked by star, shield, or a held bone)
- rival → shield check, then `hitRival(i)`, which plays the spin/flip and calls the existing **`onRivalHit(i)` → `rivalField.hitRival(i)`** (Drive Feel slowdown and kick)
- AI-vs-AI hits use exactly the same path.

## Items (round-2 rules)
| item | behaviour |
|---|---|
| **Rocket Laser** (3 charges) | Spawns at the muzzle along the ship's nose (visual **−Z**, sanity-checked against the spine tangent) and travels down the spine at shooter speed + 70 m/s for 1.15 s (~110 m). It's aimed at the nearest racer ahead and tracks that racer's lane by at most 2.2 lateral units/s, so it can still be dodged. Collision is **swept along the spine**, so low-FPS frames can't tunnel through. The **first racer it reaches** (any racer except the shooter) is hit: the player spins out, a rival gets spin + slowdown via `onRivalHit`. |
| **Bone Toss** (3 charges) | Three ivory bones orbit the ship (radius 0.95 × ship length). **E** throws the lead bone from its orbit position. A thrown bone does world-space **homing** on the nearest racer ahead (turn rate 5.5/s, 3 s life) and bumps whatever it touches (swept segment test). An **orbiting bone that touches a rival bumps it and is used up** (−1 charge). A held bone still blocks one incoming hit (pass-1 rule). |
| **Doge Magnet** | Latches **only the racer directly ahead** (smallest positive gap, ≤ 60 m). Forward pull = the existing `startBoost` hook (1.3 s "MAGNET" boost, queued if on cooldown). Lateral pull = the new `nudgePlayerLateral` hook, closing at 3.2/s and capped at 0.12 per frame. The tether is drawn to that one racer and ends after 2 s, when you reach about 0.6 ship lengths, or if the target gets out of range. **In 1st: toast "NO ONE AHEAD", and the item is KEPT (not consumed).** If nobody is within range: toast "OUT OF RANGE", and the item is also kept. A shielded target pops its shield and the magnet is spent ("MAGNET BLOCKED · NAME"). |
| **Big Bark** | Targets **one** racer: the nearest ahead within 60 m, otherwise the nearest behind. Toast `WOOF! · NAME`. Uses only existing hooks: **one** `onRivalHit` (Drive Feel slowdown) at the bark, plus a **2.5 s** wobble on that racer's visual (`BARK_SEC`). Dazed rivals don't fire items. If an AI barks at the player, the player gets the 2.5 s wobble only; there is no existing player slowdown hook other than the spin-out, so none was added. |
| **Mine / Slick** | Dropped 1.3 ship lengths behind the owner. They arm after 0.6 s, the owner is immune to its own drop for 1.5 s, and they hit **any** racer, consuming the hazard. |
| **EMP** | Shared by player and AI: hits every racer within 18 m except the owner. |
| **Shield** | Player: `setShield` / `onShield` / `isShielded` unchanged, `DRAW_FALLBACK_SHIELD` stays on. AI: per-rival shield timer plus a pooled additive bubble. **Blocks laser, bone (thrown and orbit), bark, magnet tug, mine, slick, EMP, star ram, and every AI item**, because they all pass through `hitRacer` / `blockHit`. A block consumes the shield and plays a shield-pop (sparks, ring, and a small sheet accent). |
| Boost / Star | Unchanged from pass 1. |

## AI items
Every 4–7 s (field-wide), a random rival rolls the **same position-weighted table** as the player (`rollItem(place, total)`, with place from spine gaps), and uses the item on a **random candidate among nearby racers, player and AIs alike** (lasers and bones: racers 2–56 m / 2–36 m ahead; bark: within ±36 m; mines and slick only if someone is behind; EMP if anyone is within 18 m; shield on self). **Fairness:** the player is just one candidate in the list. If the roll is boost, star, or magnet, the AI does nothing that cycle (counted as `aiNoop`), because `spikeRivals` exposes no rival speed or lateral hook. That keeps the odds identical to the player's table instead of silently re-weighting it. If the rival can't act, one other rival gets one try. `notifyRivalItem(i)` (a rival driving through a box) also triggers a roll and use. AI-vs-AI callouts show only when the victim is within 55 m of the player.

## Visuals (real meshes, ship-scaled)
Ship size is read at runtime with `Box3.setFromObject(playerVisual ?? hullRoot ?? shipGroup)`, sampled at 0.15 / 1.2 / 3.5 / 8 s, and gives `shipLen` = 2.336 m on the current Dogelon hull. Every item mesh is authored at **1 unit = 1 ship length** and scaled with `applyScale()`.
- **Laser:** an emissive red capsule bolt (MeshStandard, emissive 2.4), an additive capsule glow shell, and a short additive tapered-cylinder trail that flickers. Particle sparkle in flight.
- **Bone:** **one merged** BufferGeometry (cylinder shaft, two flared collars, and two knobs at each end), ivory MeshStandard, tumbling.
- **Mine:** **one merged** spiked sphere (icosphere body, 12 cones, equator band), metal, with a blinking additive red light (per-mine phase, toggled by visibility, so the material isn't mutated).
- **Slick:** a flat glossy decal: a noise-edged disc in MeshPhysical with clearcoat, plus an additive violet sheen ring, with polygonOffset against the road.
- **Bark / EMP / bone impact / mine blast:** a pooled 3D torus shockwave (expands, and on the victim implodes).
- **Hits:** **one InstancedMesh** of 128 additive spark streaks (velocity-aligned, gravity) plus the existing Points particles. The Mode-7 `hit-sparks` sheet is no longer used. `spin` / `shield` / `pickup` sheets remain only as small accents.
- **Pooling:** 10 lasers, 10 thrown bones, 3 orbit bones, 6 mines, 6 slicks, 6 shockwaves, 15 rival bubbles, 128 sparks, 384 particles, all built once. Each type shares **one geometry and one material**. No per-hit materials, and no per-frame allocations in `update()` (scratch vectors, typed arrays, and index loops only).
- **Ship materials are never touched.** Rocket Ships shares body and glass materials across all 8 ships, so every effect is an overlay (shell, sprite, sparks, rings) or a transform layer.

## Hit reactions on the 3D ships (Rocket Ships contract, see `/workspace/_ships_3d/ATTACH.md`)
- **Player spin-out:** a 540° yaw over 0.9 s on **`playerVisual.rotation.y`** when it exists (fallback: additive `shipGroup.rotateY`). The hop stays on `shipGroup.position.y`.
- **Rival hit:** when `rivalVisual` exists, a **real 540° yaw spin over 0.9 s on `rivalVisual.rotation.y`**, restored afterwards. The `scale.x = |base| × ±|cos|` flip-flop is kept **only for billboard rivals** (fallback target: the rival group).
- Drive Feel writes `rivalVisual.rotation.y/z` (lean) **absolutely every frame**. So spin and bark-wobble are applied as *layered offsets* (`layerRot`): the offset goes on top of whatever base was written this frame, and if nobody rewrote the value, the previous offset is removed first. No stale base and no drift.

## Draw calls
Measured with `renderer.info.render.calls`, rendering the same frame with the `spikeItems` root shown and then hidden (`draw-calls.json`). Mid-race scene baseline at that frame was 44–53 calls; Rocket Ships quotes 48 at the start-line chase cam.
- **Idle: +0.** Sparks (InstancedMesh) and particles (Points) hide themselves when empty; all pooled objects are hidden.
- **Busy** (3 player lasers, a thrown bone, a mine, a slick, and 7 forced AI lasers/bones in the air at once, with sparks and particles live): **+18 on the final run** (6 live projectiles, 3 hazards). Earlier runs measured +24 to +33 with 7–10 live projectiles.
- Per live object: laser 3 (bolt, glow, trail), bone 1, mine 2 (body, light), slick 2 (decal, sheen), shockwave 1, rival shield bubble 1, sparks 1 total, particles 1 total. Every type shares one geometry and one material. No per-hit materials, and no ship material is ever touched.

## DEV/test helpers (`window.__spikeItems`, DEV builds only)
`giveItem`, `useItem`, `setPlaceOverride`, `clearItem`, `aiUse(owner, id, victim?)`, `setAiItems(on)` (pause the natural AI cadence for scripted checks), `setRivalShield(i, sec)`, `racers()` (t, lat, gap, shield, bark, visual rotY / scaleX), `events()` (last 80 item events), `state()` (ship size, live projectiles and hazards, magnet, orbit bones, shield).

## Test
`node tools/item-juice-r2-qa.mjs` against the existing dev server at `http://localhost:8081/?spikeDebug`. The flow sets `localStorage drr-view="spike"`, presses Enter, clicks Start race, uses `__spikeDebug.stepFixed` for deterministic frames, and forces items through the DEV hooks. The harness answers the Vite HMR websocket locally, so teammates' live edits can't restart the race mid-test. That is test-side only; the server is untouched. Results, screenshots, `console.log`, `network.log`, `summary.json`, `item-events.json`, and `draw-calls.json` are in `screenshots/item-juice-spike-r2/`.

### Results (final run, Sat Oct 3 2026, ~4:47 PM ET)
**19 pass / 1 "fail", 0 console errors, 0 responses ≥ 400 or failed requests** (256 requests, all 2xx/3xx). `npx tsc --noEmit` is clean for the whole project. `eslint src/game/spikeItems.ts` is clean.
The single "fail" is the scripted *3 bones orbit* count, which read 2. That is the round-2 rule doing its job: during the 300 ms wait, an orbiting bone touched MOTH, bumped it (`orbit-bone` hit event at 14.84 s), and was used up. The previous full run, on the same item logic before the idle draw-call tweak, passed **23/23**.
Checks: runtime ship size (2.336 m); laser mesh in flight; laser travels and hits a racer; rival hit is a real yaw spin on `rivalVisual` (rotY 6.7 mid-spin, back to the Drive Feel lean afterwards, scale.x stays 1); bone orbit; thrown bone homes and hits; magnet latches only the racer directly ahead and tugs laterally; magnet in 1st shows NO ONE AHEAD with the item kept; bark names one racer and lasts about 2.5 s; player shield blocks an AI laser; rival shield blocks laser, bark, bone, and magnet; mine and slick meshes; AI laser hits another AI through `onRivalHit`; draw calls; and a 20 s natural-AI soak (16 AI uses, 15 AI-vs-AI hits, 1 hit on the player).
Headless SwiftShader on a shared box under heavy load (load average 23–107). Screenshots can take over 30 s, so the harness retries them. No FPS claims.

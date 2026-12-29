# Exhaust FX — Spike 3D plumes v1 (Preview only)

**Owner:** Exhaust FX · **Scope:** `spike3d.ts` Preview path only · **Do not Publish / deploy live.**

## Silhouette lock

**Ship Lock A** is the silhouette source for the procedural hero hull.

- Ref (art team): `docs/refs/ship-lock-a-dogelon.jpg`
- `hullRoot.userData.artContract.silhouetteSource = "Lock A"`
- No Option B plaque / heavy rivet mid-band

## What shipped

1. **Procedural hero Dogelon player rocket** under `shipGroup` → `hullRoot` (Lock A)
   - Short plump **egg-capsule** fuselage — glossy metallic **red** (rocket, not hover-kart; **no wheels**)
   - Rounded blunt **GOLD** nose cone
   - Large hemispherical **cyan-tinted** glass canopy + thick **GOLD** rim
   - Soft-orange/white **Shiba (Dogelon)** pilot: white suit + blue accents + dark scarf at yoke
   - Four **GOLD** fins at rear in **X / diagonal cross** (not red fins)
   - **TWO stacked VERTICAL** dual nozzle bells on flat aft — silver/steel **ribbed** (not side-by-side)
   - Subtle **gold ring** near rear engine attach only
   - Replaces the player `THREE.Sprite` billboard (Mode-7 sprite path untouched)
   - Hidden `boxFallback` remains last resort only
   - Meshy / external mesh APIs **not** used — pure Three.js procedural geometry

2. **Aft thruster hardpoint contract** (stable for mesh / GLTF swap)
   - `thrusterHardpoints` group (same Y as hull)
   - `thrusterL` = **upper** stacked nozzle · `thrusterR` = **lower** stacked nozzle
   - Both at `x = 0`, `z = nozzleZ` (aft); Y from `NOZZLE_STACK_Y`
   - Axis: `shipGroup.lookAt` → local **−Z forward**, **+Z aft** (plumes extend +Z)
   - Existing cyan Exhaust FX plumes still parent to `thrusterL` / `thrusterR`

3. **Additive thruster plumes** parented to each hardpoint
   - Soft + core `Sprite` (`AdditiveBlending`, `depthWrite: false`)
   - Spark `Points` scrolling aft
   - Textures: `/vfx/plume-soft.png`, `/vfx/plume-core.png` (canvas glow fallback while loading)
   - Driven each frame by `boosting` + `speed01` with lerp (no pop)
   - Idle/cruise: modest plume when moving / accel
   - Boost: longer, brighter, cyan-white; near-max speed while boosting exaggerates further (“hyper” visual tier — no separate star flag yet)

4. **Audio unchanged** — still `Sfx.setEngine(speed01, boosting, "asphalt")` only. **No** turbo whoosh / `sfxBoost` one-shots.

5. **AI rivals** stay billboard sprites this pass.

## Spike Art / Rocket Ships handoff

Drop a real GLTF under `hullRoot` (clear procedural children) and **keep**:

| Node | Role |
|------|------|
| `shipGroup` | Motion / bank / chase parent |
| `hullRoot` | Swap target for authored mesh |
| `thrusterHardpoints` | Container; Y aligned with hull |
| `thrusterL`, `thrusterR` | Plume parents — preserve names; Lock A = stacked vertical (upper/lower) on +Z aft |

`hullRoot.userData.artContract` documents `forward: "-Z"`, `aft: "+Z"`, `nozzleLayout: "stacked-vertical"`, Lock A silhouette ref, hardpoint names, and reference sprite URLs. No ship GLB exists in-repo yet; Kenney GLBs are track tiles only.

## Hero hull pass (Exhaust FX — Lock A)

User locked **Ship Option A**. Procedural hull matches that silhouette.

| Piece | Implementation |
|-------|----------------|
| Fuselage | Short plump egg capsule (`SphereGeometry` scaled) — glossy red |
| Nose | Rounded blunt **gold** sphere/cap (−Z) |
| Canopy | Large cyan dome + thick gold rim |
| Pilot | Soft-orange/white Shiba; white suit + blue accents + dark scarf + yoke |
| Fins | Four gold fins, X / diagonal cross at rear |
| Rear | Flat aft plate + subtle gold attach ring (no plaque / rivet mid-band) |
| Nozzles | Stacked vertical dual bells; silver/steel ribbed; cyan emissive interiors |
| Hardpoints | `thrusterL` upper / `thrusterR` lower — plumes unchanged |
| `artContract` | Still on `hullRoot.userData` for future GLTF swap |
| Audio | Still no turbo whoosh |
| API | `startSpike3d(container)` unchanged |

Readable at chase-cam distance; Preview only — do not Publish.

## Assets / regen

```bash
node scripts/gen-plume-vfx.mjs
# writes public/vfx/plume-core.png + plume-soft.png
```

## How to test (Preview)

1. Run local Preview/dev (`npm run dev` or `npm run preview`) — **do not Publish**.
2. Title screen → open **3D Spike**.
3. Confirm Lock A silhouette from chase cam: plump red egg, gold nose, cyan canopy + gold rim, Shiba in white/blue suit, **four gold X-fins**, **two nozzles stacked vertically** (not side-by-side).
4. Drive with **W** (accel) — soft dual plumes should read from the stacked nozzles.
5. Hold **Shift** / boost — plumes lengthen + brighten clearly.
6. Confirm engine audio is rev/pitch only (no whoosh one-shot).
7. Esc / Back exits Spike; dispose should not leak (geometries/materials/textures freed).

## Files touched

- `src/game/spike3d.ts` — Lock A hero hull + stacked hardpoints + Exhaust FX tick/dispose
- `docs/refs/ship-lock-a-dogelon.jpg` — Lock A silhouette reference for art
- `public/vfx/plume-core.png`, `public/vfx/plume-soft.png`
- `scripts/gen-plume-vfx.mjs`
- `docs/exhaust-fx-spike3d-plumes-v1.md` (this note)

## Non-goals / left alone

- Mode-7 `En` / `Dn` canvas exhaust in `rally.ts`
- Drive Feel audio constants
- `startSpike3d` public API shape
- Live Publish / production deploy
- Turbo whoosh SFX

---

## Pass 2 (MK8 thrust + drift MT colors)

**Owner:** Exhaust FX · **Scope:** `src/game/spike3d.ts` thruster VFX block only (+ plume textures). Local only — no Build Preview upload, no Publish, no deploy.
**Audio:** unchanged. Boost / MT stay engine-rev only (`Sfx.setEngine`). Nothing here calls `sfxBoost` / `sfxMiniTurbo`, and no audio was added.

### Rig (per hardpoint `thrusterL` upper / `thrusterR` lower, +Z aft)

| Layer | Implementation | Role |
|-------|----------------|------|
| Sheath | `LatheGeometry` flame cone (bulge → taper), additive `ShaderMaterial` | Outer flame, 3-stop gradient nozzle→mid→tip, scrolling heat bands, per-vertex wobble |
| Hot core | Same cone, narrower/shorter, softer rim | White-hot core |
| Nozzle bloom | Additive sprite `/vfx/plume-soft.png` | Heat glow / bloom feel at the bell |
| Nozzle mouth | Additive sprite `/vfx/plume-core.png` | White-hot disc at the exit |
| Trailing sparks | `Points` (40/rig) | Stream aft; faster/longer/brighter on boost, spray while drift charging |
| Tier burst | `Points` (28/rig), one-shot radial pop w/ drag + gravity (~0.42 s) | MK-style burst when a drift tier is reached and when an MT fires |
| Nozzle interior + lip | existing `nozzleGlowMat` + lip mats, emissive driven per frame | Metal heat glow follows the flame colour (no more fixed cyan) |

The flame geometry is shared. Materials use the existing `shipGroup.traverse` dispose path, geometry goes through `trackGeo`, textures through `trackOwned`. Draw cost is about 12 small additive draws for both nozzles, and hidden layers skip drawing when the ship is stopped.

### Envelope / timings (all lerped, frame-rate independent `1 - exp(-k·dt)`)

| State | Length (cone, local units) | Width | Notes |
|-------|---------------------------|-------|-------|
| Stopped | 0 (hidden) | — | Fades out at k=8 |
| Idle / cruise (moving or W held) | ~0.80 → 0.96 with speed | ×1.0 | Warm yellow-orange, ±3–5% flicker (4 layered sines, per-nozzle phase) |
| Drift charging | idle + up to 0.16 | ×1.15 | Sparks/bloom swell with charge |
| Boost (Space / dash / any `boosting`) | **2.1** (≈2.4× idle) · **2.35** near max speed | ×1.45 | Hot white core, gold→orange sheath, red tip, bigger bloom, fast sparks. Rise k=12, fall k=4.5 |
| Blue MT | 2.1 × 0.88 | ×1.45 | Blue palette |
| Orange MT | 2.1 | ×1.45 | Orange palette |

### Colour tiers (palettes are [nozzle, mid, tip] and match HUD pip gradients exactly)

| Tier | Trigger (read-only) | Sheath | Core | Sparks / burst |
|------|---------------------|--------|------|----------------|
| Idle | moving | `#ffe08a` → `#ffa22a` → `#ff4a12` | `#ffffff` → `#fff0b0` → `#ffb040` | `#ffc070` |
| Boost | `boosting`, badge ≠ MT | `#fff6d8` → `#ffb040` → `#ff4418` (HUD boost fill `#c87820`→`#ffb040`) | `#ffffff` → `#fffaf0` → `#ffd27a` | `#ffd890` |
| Drift gray | `keys.drift && driftCharge > 0` (< BLUE) | `#ffffff` → `#a8b0c0` → `#6a7080` (45% tint) | white → `#a8b0c0` | `#e4e8f0` (white-gray) |
| Blue | `driftCharge ≥ DRIFT_CHARGE_BLUE (0.55)` | `#e8ffff` → `#7ef0ff` → `#2a9fff` (88% tint) | white → `#7ef0ff` | `#4de8ff` (HUD label) |
| Orange | `driftCharge ≥ DRIFT_CHARGE_ORANGE (1.15)` | `#fff0d0` → `#ffc060` → `#ff7a20` (88% tint) | white → `#ffc060` | `#ff9a3a` (HUD label) |
| Pink (Drive Feel add-on) | `driftCharge ≥ DRIFT_CHARGE_PINK` | `#ffe8f8` → `#ff8ae0` → `#ff3fb8` | white → `#ff8ae0` | `PINK_SPARK` |

- **Tier bursts:** fire on the rising edge to blue and to orange (and pink), plus a larger burst (power 1.3) on the MT fire frame.
- **MT detection (visual-only state):** on the `boosting` rising edge, `fxMtTier` is read from `boostBadge.textContent` (`"MINI-TURBO"`, or the pink badge). Blue vs orange comes from `boostDurationActive ≥ DRIFT_MT_ORANGE` (0.95 s vs 0.55 s). A normal Space boost (also 0.95 s) is told apart by its badge `"BOOST"`.
- **MT hold / ease-back:** while the MT runs, the tint is 100% the tier palette. When it ends, the tint eases back at k=3.2 (about 0.6–0.9 s) into the normal boost, then idle, colours. The palette itself lerps at k=16, so tier changes never pop.
- Drive Feel logic, constants, and HUD are **not** modified. The FX only reads `driftCharge`, `keys.drift`, `boosting`, `boostBadge`, and `boostDurationActive`.

### Hull / plume orientation (visual only, pass 2b)
**Root cause of the plume shooting up/forward like a torch.** Tick does `shipGroup.lookAt(lookAhead)` and then **overwrites `shipGroup.rotation.z`** with the bank. On about half the track headings, lookAt's XYZ Euler decomposition lands on the `x≈π, z≈π` branch. Replacing that `z≈π` with a small bank rolls the whole group 180° (upside-down). Separately, `lookAhead` is 0.55 below the lifted ship, which gives about 29° nose-down pitch. My first per-frame leveling (`rotation.x = asin(fwd.y)`) then corrected the pitch in the wrong direction on the flipped branch, doubling it. Measured in the running scene: plume dir `(0.61, 0.78, 0.12)`, i.e. `dot(plumeDir, up) ≈ 0.78`, with shipGroup Euler `x≈2.3`.
The cone axis was not the cause: the lathe is baked onto local +Z (bbox z 0..1), and sparks and bursts emit along rig +Z.

**Fix:** `levelShipVisuals()` runs at the top of `updateExhaustFx` and ignores the parent's broken Euler. It builds the intended frame: +Z = horizontal travel `(lookAhead − ship)`, +Y = world up, roll = the bank value tick wrote. It then sets that frame, plus the Lock A 180° flip, as the local quaternion and position of `hullRoot`, `thrusterHardpoints`, and the shield. Drive code is untouched.
Suggested one-liner for Drive Feel (it would make the override a no-op): replace `shipGroup.rotation.z = …` with `shipGroup.rotateZ(…)` after lookAt, and add `+0.55` to `lookAhead.y`.

**Live check** (126 samples over a GP lap, cruise + boost): `dot(plumeDir, travel) = −0.95…−1.00`, `dot(plumeDir, hullNose) = −1.000`, `dot(plumeDir, worldUp) = 0.000`, hull up·Y = 1.0. The plume tip always projects 11–34 px *below* the nozzle on screen, and the camera is about 9.5–10 m behind along travel.
The one exception is an Item Juice spin-out: its `shipGroup.rotateY` runs after the FX update on the flipped parent, so the ship tumbles for about 0.9 s. The plumes are dimmed and sputtering then.

### Spin-out hook (Item Juice, optional)
`import.meta.glob("./spikeItems.ts")` subscribes to `onSpinout` / `spinoutProgress` when the module exists (it resolves to `{}` otherwise, so nothing breaks). During a spin-out the flames dim and stutter (sputter), then relight on `'end'`. Unsubscribed in dispose.

### Textures
`node scripts/gen-plume-vfx.mjs` now writes **neutral white** falloffs so tier tints come out exact:
- `public/vfx/plume-core.png` 64×64 hot disc (mouth + spark points)
- `public/vfx/plume-soft.png` 128×128 wide bloom (nozzle heat glow)

### How to test (local)
1. `vite.config.ts` needs the platform `grok-pwa` plugin. Locally, start with a no-PWA config, e.g. `npx vite --config vite.local.config.ts` (or a throwaway copy on another port). Do not commit config changes.
2. Title (Space) → View **3D Spike** → **Start race** (older builds have a "3D Spike" menu button). Wait for the countdown.
3. **Idle:** hold **W**. You should see short, tidy warm flames at both stacked nozzles with a light flicker.
4. **Boost:** press **Space**. The plume should be long (≈2.4×), white-hot, with bigger nozzle bloom and fast trailing sparks. It eases back after about 0.95 s.
5. **Drift:** hold **Shift + A/D** above drift speed. Sparks start gray/white, turn **blue** with a burst when the HUD pip turns blue ("MT •"), then **orange** with a burst at "MT ★".
6. **MT:** release. The boost plume is blue or orange for the MT duration, then eases back to boost/idle colours.
7. **Esc / Back:** dispose has no leaks (flame materials are ShaderMaterials freed by the shipGroup traverse).
8. Headless capture used for this pass: `docs/shots/exhaust-spike-pass2/` (+ `console.log`, `network-404.log`, `contact-sheet.png`). For readability, the capture hid the `spikePickups` / `spikeItems` scene groups at runtime (`visible = false` via the three devtools hook); no code change. Gameplay was unaffected.

### Shield bubble (Exhaust FX, driven by Item Juice `onShield` / `isShielded`)
- `exhaustShieldBubble`: a unit sphere on `shipGroup` (r = 1.3, centred on the hull) with an additive fresnel `ShaderMaterial`. It has a cyan rim `#7ef0ff` over a deep blue core `#2a6fff`, drifting hex-ish shimmer cells, a slow vertical sweep, and a gentle breathe of ±1.5%.
- **Pop-in:** on shield start, easeOutBack scale 0 → 1 over 0.28 s, with a white pop flash (0.22 s).
- **Shatter:** on shield end (hit blocked or timeout), the bubble expands to ×1.35 while flashing and fading (0.3 s). 36 `exhaustShieldShards` points fly out with drag and gravity (0.55 s).
- Subscribed through the same guarded `import.meta.glob("./spikeItems.ts")` loader, with its initial state from `isShielded()`. Unsubscribed in dispose. Mesh, points, and material are freed by the `shipGroup` traverse.
- Item Juice's temporary cyan halo behind `DRAW_FALLBACK_SHIELD` (in `spikeItems.ts`) is **left on**. Item Juice can set it to `false` now that this bubble exists.
- **Test:** this uses the existing DEV-only handle, so no new key was added. In the dev console during a Spike race run `__spikeItems.giveItem("shield"); __spikeItems.useItem()` to see the bubble, then `__spikeItems.triggerSpinout()` to see the shield block and shatter. You can also just pick up a Shiba Shield from an item box and use it with **E**.

---

## Grok round 1 (Exhaust FX, local only, 2026-10-03)

**Scope:** only the Exhaust FX plume/shield block in `src/game/spike3d.ts`, plus one tagged `disposeExhaustFx()` call next to the existing Exhaust FX unsubscribe lines in `dispose`. No Rocket Ships, Item Juice or Drive Feel lines were touched. No audio: `sfxBoost` / `sfxMiniTurbo` are never called. Backups are in `/workspace/_exhaust_grok_r1/`.

**Audit item fixed:** Grok said the flames were "Canvas glow sprites parented to thrusterL / thrusterR. Not nozzle fire."
- The 128 px `nozzleBloom` sprite (`plume-soft` / canvas soft glow, ~0.5–0.95 m camera-facing halo) is **removed**. That sprite was the hull-sized glow blob. `plume-soft.png` is no longer loaded.
- **New:** `nozzleMouthDisc`. Per nozzle, a white-hot radial `ShaderMaterial` disc (`CircleGeometry`, facing +Z) sits on the bell mouth plane (hp z −0.005), at radius 0.95 × mouth radius.
- The old `nozzleMouth` sprite stays only as `nozzleMouthAccent`, a tiny accent of 2 × mouth radius at 0.22 opacity idle.
- The flame lathe profile was re-cut. It now starts at r = 1 (× mouth radius) at the mouth and tapers, with no fat bulge. Sheath = 1.3 × mouth r, core = 0.62 × mouth r. The flame is a real 3D additive cone volume trailing +Z (see the side shots `11-side-idle`, `12-side-boost`).
- **Per-rig nozzle params:** `plumeMouthR(hp)` / `plumeMouthZ(hp)` read `hp.userData.mouthRadius` / `mouthZ` first. Otherwise they use Rocket Ships' `userData.shipSpec.nozzleMouthRadius` on `playerVisual` / `rivalVisual` (ATTACH.md: player 0.12, rivals 0.10–0.125). The mouth plane is the hardpoint origin, and the rig starts 0.03 inside the bell. The legacy-hull fallback is 0.1 / 0.1.

**States** (drift thresholds are read from Drive Feel, not retuned: blue 0.55 s, orange 1.15 s, pink 1.85 s):
| State | Length | Width | Notes |
|---|---|---|---|
| Idle / cruise | 0.62 → 0.78 with speed | ×1.0 | warm `PAL_IDLE`, sparks at 0.12 opacity |
| Boost / mini-turbo | 2.1 (2.35 near max speed; blue MT ×0.88) | ×1.12 only | change = length + heat (`PAL_BOOST`, brighter core and mouth). Sparks along the jet are the only extra |
| Drift charging | +0.12 | ×1.06 | tint gray → blue → orange → pink (HUD pip palettes). Small tier burst (28 pts, size 0.11, power 0.7 / 0.8) on each tier |
| MT release | boost length | — | holds tier colour while the MT runs, then eases back (k = 3.2). The MT-fire burst was **removed** (length + heat only) |

**No ship-material mutation:** the per-frame `nozzleGlowMat.emissive` and lip `emissive` drive was **removed**. Rocket Ships' merged ship materials are shared, so tinting them would tint every ship. All nozzle heat now comes from our own mouth-disc meshes and materials. Verified at runtime: 4 ship materials snapshotted idle → boost → orange drift, **0 changed**.

**Orientation** (measured in the running scene over 60 fixed steps, 2 nozzles):
- Raw `shipGroup` from the tick: +Z·travel = 0.877 (29° nose-down pitch), up.y from −0.876 to 0.006. **40/60 frames are upside-down or rolled.** So the tick still flips the ship, and the visual-only levelling stays.
- The 180° `_fxQFlip` quaternion is **gone**. `levelShipVisuals()` now builds the −Z-nose frame directly: local +Z = −travel, +Y = world up, bank = −tick.rotation.z about local +Z. Nothing inside `hullRoot` is rotated.
- Result: hull nose·travel = 0.999–1.000, hull up.y = 1.000, plume·nose = −1.000, plume·up = 0.000, plume·travel = −1.000, plume·(dir to chase cam) = 0.958–0.971.
- Suggested Drive Feel fix that would make the override a no-op: `rotateZ` instead of assigning `rotation.z`, plus lift `lookAhead.y` by 0.55.

**Rival plumes** (Rocket Ships 3D rivals, `rivalMount › rivalVisual › thrusterL/R`):
- Hardpoints are found by a scan every 0.5 s. Player hardpoints are excluded, so rivals never share the player's bells.
- **One `InstancedMesh` for all rival flames** (`rivalPlumeFlames`). The outer sheath and the white-hot core are blended in one shader by view-facing.
- **One `InstancedMesh` for all rival mouth discs** (`rivalPlumeMouths`).
- World-space instance matrices come from `hp.matrixWorld`. Per-instance `aHeat` (0 idle → 1 boost from `rivalField.getRivalStates()[i].boosting`) drives length (0.62 → 1.9) and heat only. No rival sparks.
- Capacity is 32 instances; 14 are live (7 rivals × 2).
- **Draw calls** (`renderer.info.render.calls`, same frame, pickups hidden): all on = **35**; rival plumes hidden = **33** (rival plumes cost **+2** for all 14 nozzles); all plumes hidden = 23 (player = 2 rigs × 5 draws, unchanged vs pass 2's 5/rig: the bloom sprite became the mouth disc).

**Shield + spin-out:** unchanged code paths. Re-verified in this copy (see shots `08`, `09`, `10`). `DRAW_FALLBACK_SHIELD` in `spikeItems.ts` was **not** touched.

**Dispose:**
- Player rig meshes, sprites and points go through the existing `shipGroup` traverse.
- Rival instanced meshes, their cloned geometries (with `aHeat`) and the 2 shader materials are freed by `disposeExhaustFx()`.
- Geometries go through `trackGeo` and textures through `trackOwned`.

**Capture:** `docs/shots/exhaust-grok-r1/`. The driver is `/workspace/_exhaust_grok_r1/tools/shoot.mjs`, using `?spikeDebug` fixed-step stepping, `setIsolation({dash:false, contact:false})`, and runtime-hidden pickups / items groups.
- Note for other QA scripts: writing `*.json` into the project tree makes Vite full-reload the page. Write captures outside the repo, then copy.

**Grok r1 verification results:**
- **Shield: PASS.** Bubble pops on `useItem("shield")` (`08`). `triggerSpinout` is blocked, and the bubble shatters with shards (`09`). The spin-out sputter still runs (`10`).
- With `DRAW_FALLBACK_SHIELD = true`, Item Juice's halo is still live: 1 visible sprite under `spikeItems` (`08b`, pickups not hidden). It only adds a faint cyan fill inside our rim. No second ring shows, but it is redundant, so Item Juice can turn it off.
- **Rival boost glow:** the Rocket Ships glow sprite (`spikeRivals.ts` L632–636 creates it; `spike3d.ts` `// Rocket Ships` line 1932 moves it and hides it via `RIVAL_BOOST_GLOW = false`, L39) is hidden. In `07c` a boosting rival (glow opacity 0.85 but `visible=false`) shows only our instanced plumes, with no overlap. If `RIVAL_BOOST_GLOW` is ever set to true, the glow sits 1.15 m behind the stern, right on top of our rival flames, and would double up.
- **Ship materials:** 4 shared ship materials, 0 changed across idle → boost → drift.
- **Console:** 0 errors / 0 page errors across all capture runs. HTTP ≥ 400: 0.

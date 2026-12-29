# MK8 bar for the free-heading kart (S1)

Research reference for Drive Feel (D1–D5, Addendum G1/G7) and Track Mesh (T2–T4), round 3. Documentation only, no code.

**Locks (unchanged by this page):** the drift mini-turbo tiers **0.55 / 1.15 / 1.85 s**, `DRIFT_CHARGE_*`, `DRIFT_MIN_SPEED` (10), `BOOST_COOLDOWN` (1.8 s) and D2b **Shift-hold drift** **stay as they are**. Nothing on this page asks anyone to retune mini-turbo charge or the boost cooldown. MK8 mini-turbo data is left out on purpose. The one MK8 Jump Boost row in section 8 is context only, not a target.

Rules used: every number has a link. "sourced" = taken from a datamine, wiki or community doc. "our measurement" = measured by us from public footage, with method and uncertainty. "MKWii" marks numbers that come from Mario Kart Wii code research, not MK8. Use them only as a neighbouring-game reference. Where nothing usable exists, it says **no source found** and the plan default stays.

**Scale assumption.** We found no sourced MK8 kart width in game units and no sourced unit-to-metre factor for MK8 courses. (Fan model-scale notes exist, but they describe exported model files, not karts.) So this page converts by **ratios only**:
- speeds are fractions of top speed (MK8 150cc top speed ↔ our `MAX_SPEED` 26 m/s);
- sizes are in kart widths, with 1 MK8 kart width ↔ our ship span **2.3 m** (wing x = ±1.16 m, `spikeShips.ts:384`; earlier notes said ~2.1 m, body ~1 m);
- angles transfer directly;
- times transfer directly (all games here run at 60 fps, so 1 frame = 1/60 s);
- accelerations (gravity) convert as g × (26 / MK top speed in the same units), because distance scales with the speed ratio and time is unchanged.

Known context: MK8DX 150cc Mario Kart Stadium WR is 1:33.635 (Byron, 2026-09-03), with prior WR laps of 32.4 / 30.9 / 30.6 s ([mkwrs.com](https://www.mkwrs.com/mk8dx/)). Our earlier measurement from [this run](https://www.youtube.com/watch?v=BfMWdrDbP2M) (frames in `/workspace/mario_kart_frames/`) put the Stadium start straight at ≥ ~7 kart widths, about 16 m in our units, against our 15.4 m start.

---

## 1. Yaw rate / turn radius

| Value | Source link | Type | Notes |
|---|---|---|---|
| Ground steering `Drive_DirRotH` = 0.0065 (handling lv 1) … 0.014 (lv 20), default 0.01 | [Mario Wiki: MK8DX in-game statistics, Handling](https://www.mariowiki.com/Mario_Kart_8_Deluxe_in-game_statistics) | sourced | Described as "proportional to the angular velocity while steering". **Units are not documented**, so this does not give rad/s. Best/worst handling ratio = 0.014 / 0.0065 ≈ **2.15×**. |
| Drift `Drift_DirRotH` = 0.0145 … 0.022, default 0.018 | same | sourced | "How much the drift can be widened or made sharper". Same unit caveat. |
| Drift can start only above **55 %** of top speed and holds while above **50 %** | same | sourced | Our `DRIFT_MIN_SPEED` 10 m/s is **locked** (≈ 38 % of 26). Listed for context only. Do not change it. |
| Absolute yaw rate (rad/s) or minimum turn radius, normal or drifting | — | **no source found** | Keep the plan default. |

## 2. Drift slip angle (body vs travel direction)

| Value | Source link | Type | Notes |
|---|---|---|---|
| Up to **~45°** between engine-velocity direction and facing on outside-drift vehicles | [MKWii TAS Wiki: Internal velocity](https://wiki.mkwtas.com/wiki/Internal_velocity) | sourced (MKWii) | This is an upper bound in the neighbouring game, not a steady-state value. |
| Drifting karts "slide away from a turn to widen its arc"; nose points inward while the kart keeps its inertia | [Prima MK8 guide: Body](https://primagames.com/eguides/mario-kart-8-eguide/the-racers-and-rides/body), [Prima MK8DX: Driver's Manual](https://primagames.com/eguides/mario-kart-8-deluxe-eguide/how-to-drive/drivers-manual) | sourced (qualitative) | Supports D2's outward slide with `vel` lagging the nose. |
| MK8 steady drift slip angle in degrees | — | **no source found** | Plan target 20–35° sits inside the MKWii ≤ 45° envelope. |

## 3. Chase camera

| Value | Source link | Type | Notes |
|---|---|---|---|
| The MK camera is stored per vehicle size as FOV, distance, height and target height | [kartCameraParam.bin (MKWii)](https://www.mkwiiki.org/wiki/KartCameraParam.bin) | sourced (MKWii, structure only) | No values are published. We found no MK8 equivalent. |
| Camera eye height ≈ **2.2–2.4 kart widths** above the road (h / W) | [YouTube BfMWdrDbP2M](https://www.youtube.com/watch?v=BfMWdrDbP2M), frames `a_start_finish_00-17.png` and `b_start_finish_plus_1s_00-18.png` | **our measurement** | Pinhole method: h/W = (contact row − horizon row) / kart width in px, which does not depend on FOV. a: (497−195)/140 = 2.16. b: (525−188)/140 = 2.41. **±25 %.** The kart is yawed in both frames, so the px width is too large and the true ratio is probably higher. Kart sizes vary (large kart here). |
| Camera distance, FOV, yaw lag / follow rate | — | **no source found** | Keep `CAM_BACK` 7, FOV 55 / 58.5, `CAM_YAW_FOLLOW` ≈ 5.5/s. |

## 4. Wall hits

| Value | Source link | Type | Notes |
|---|---|---|---|
| Wall facing the kart (velocity·normal < 0): max speed drops to between **~35 % of the previous value and just above 0**, depending on angle, while in contact. It recovers once you leave the wall. | [MKWii TAS Wiki: Internal velocity](https://wiki.mkwtas.com/wiki/Internal_velocity) | sourced (MKWii) | Reads as a 65–100 % speed loss on a real hit. The wording is slightly ambiguous ("decrease from ~35 % … up to just above 0"). |
| Moving away from or along the wall (velocity·normal > 0): **no speed lost** | [MKWii TAS Wiki: Wallclip](https://wiki.mkwtas.com/wiki/Wallclip) | sourced (MKWii) | Grazes cost little to nothing. |
| A head-on hit kills most speed and bounces you "backwards slightly". Wall contact cancels drift and wheelie. | same | sourced (MKWii, qualitative) | No restitution number is given. |
| MK8 objects can be set to act as walls, spin you out or flip you (`objflow` behaviour table) | [MK8 tockdom: Objflow.byaml](https://mk8.tockdom.com/wiki/Objflow.byaml) | sourced (MK8, qualitative) | No speed numbers. |
| MK8 wall speed loss by angle, bounce speed | — | **no source found** | |

## 5. Off-road

| Value | Source link | Type | Notes |
|---|---|---|---|
| Dirt max speed = **0.70** (light) / **0.50** (medium) / **0.30** (heavy) × top speed | [Mario Wiki: MK8DX in-game statistics, (Off-Road) Traction](https://www.mariowiki.com/Mario_Kart_8_Deluxe_in-game_statistics) | sourced | `BrakeRt_DIRT_L/M/H`. Same table as MK8. |
| The hidden **Traction stat does NOT change dirt** (same 0.7 / 0.5 / 0.3 at every level). It only changes sand/ice: 0.981 → 1.000 (sand), 0.971 → 0.990 (ice). | same | sourced | Handling does not affect off-road speed either. So one cap for all ships is MK-accurate. |
| Dirt slip `SlipRt_DIRT` = 0.95 at every level (on-road 0.75, unused stat) | same | sourced | Unitless slip factor. Treat it as "a bit looser", not as a number to copy. |
| Entering off-road lowers max speed gradually by **3 units/frame²**, which takes ~**0.21–0.24 s** to fall to 50 % | [MKWii TAS Wiki: Internal velocity](https://wiki.mkwtas.com/wiki/Internal_velocity) | sourced (MKWii) + our arithmetic | 0.5 × 75.00 / 3 = 12.5 frames and 0.5 × 86.13 / 3 = 14.4 frames at 60 fps (top speed range from the same page). |
| Out-of-bounds surface = 10 % of max speed | same | sourced (MKWii) | Not needed here (we use hard walls). |

## 6. Banking and elevation (real MK8 courses)

| Value | Source link | Type | Notes |
|---|---|---|---|
| Mario Kart Stadium: an anti-gravity section, then "up and down a raised hairpin turn", then a glide area | [Mario Wiki: Mario Kart Stadium](https://www.mariowiki.com/Mario_Kart_Stadium) | sourced (qualitative) | Confirms a raised hairpin. No heights given. |
| Mute City: all anti-gravity, twisting route; no bank angles published | [Mario Wiki: Mute City](https://www.mariowiki.com/Mute_City) | sourced (qualitative) | |
| Mount Wario: point-to-point descent; only fan guesses at total drop | [GameFAQs thread](https://gamefaqs.gamespot.com/boards/700050-mario-kart-8/69652973) | not usable | It's a fan estimate, and Mount Wario is not a loop course. Ignored. |
| Peak-to-peak elevation (m or kart widths) and bank angles (°) for Stadium, Mute City, Sunshine Airport or Mount Wario | — | **no source found** | The Stadium course model (OBJ) is public on [The Models Resource](https://models.spriters-resource.com/wii_u/mariokart8/asset/293504/), but the download is behind a bot check, so we could not measure it. |

**Elevation bar:** no citation disagrees with T2, so **the bar stays: Highway ≥ 12 m, Olympus ≥ 25 m, Belt ≥ 8 m**, max grade ≤ ~10 %, crest radius ≥ ~70 m. Banking stays at hairpin 12–18° and S 6–10°.


## 7. Drift hop (for G1)

| Value | Source link | Type | Notes |
|---|---|---|---|
| A hop on flat ground keeps every vehicle airborne for **13 frames = 0.217 s** | [MKWii TAS Wiki: Hop](https://wiki.mkwtas.com/wiki/Hop) | sourced (MKWii) | Bikes out of a wheelie: 14–17 frames (0.23–0.28 s). Hops need speed above 10 u/f. |
| Hop launch speed ≈ **8.45 u/f** upward, apex ≈ **27 u** | derived from the 13-frame hop above and MKWii gravity 1.3 u/f² ([MKWii TAS Wiki: External velocity](https://wiki.mkwtas.com/wiki/EV)) | MKWii + our arithmetic | v0 ≈ g·T/2 = 1.3 × 13 / 2; apex ≈ v0² / 2g. Continuous approximation, ±1 frame. |
| Hop apex in our units ≈ **0.15–0.18 m** | same two pages | MKWii + our arithmetic | Hop *time* transfers directly (0.217 s). Apex = g·T²/8: 0.15 m at the MKWii-scaled g ≈ 25 m/s² (section 8), 0.18 m at G7's 30 m/s². That is ~0.07–0.08 ship widths (2.3 m), a visible bump rather than a jump. |
| Direction: the first left/right input during the hop **commits the drift direction**; after that, turning during the hop is disabled. The drift starts on landing if the button is still held. | [MKWii TAS Wiki: Hop](https://wiki.mkwtas.com/wiki/Hop), [Manual drift](https://wiki.mkwtas.com/wiki/Manual_drift) | sourced (MKWii) | The frame the hop is pressed still counts as grounded and can turn freely ("angle hop"). |
| MK8DX: the drift **does not start until the wheels touch the ground** after the hop; mini-turbo charge only accumulates from then. Steering in the air during the hop is possible but costs speed and charge, so top players hop neutral and choose the direction on landing ("delay drift"). | [Vike (MKCentral admin): MK8DX drifting guide](https://vikemk.com/drifting-guide) | sourced (MK8DX, qualitative) | Supports G1 exactly: hop, then direction from the stick during/just after the hop, charge from landing. |
| Speed change on the hop itself | [Vike: MK8DX drifting guide](https://vikemk.com/drifting-guide) | sourced (MK8DX, qualitative) | A neutral hop keeps its speed; turning in the air loses some. **No number found.** |
| Drift may start only above 55 % of top speed (both games) | [Mario Wiki: MK8DX in-game statistics](https://www.mariowiki.com/Mario_Kart_8_Deluxe_in-game_statistics), [MKWii TAS Wiki: Manual drift](https://wiki.mkwtas.com/wiki/Manual_drift) | sourced | Context only. Our `DRIFT_MIN_SPEED` 10 m/s is **locked**. |
| MK8/MK8DX hop height or hop airtime in frames | — | **no source found** | Use the MKWii values above. |

## 8. Airtime and landing (for G7)

| Value | Source link | Type | Notes |
|---|---|---|---|
| Gravity while airborne = **1.3 u/f²** (pitch can scale it to 1.04–1.56 after 50 frames in the air) | [MKWii TAS Wiki: External velocity](https://wiki.mkwtas.com/wiki/EV) | sourced (MKWii) | |
| Gravity in our units ≈ **23.5–27 m/s²** | same, plus MKWii top speed 75.00–86.13 u/f from [MKWii TAS Wiki: Internal velocity](https://wiki.mkwtas.com/wiki/Internal_velocity) | MKWii + our arithmetic | 1.3 × 60 × 26 / 86.13 = 23.5; 1.3 × 60 × 26 / 75 = 27.0 (≈ 25 at a mid 80 u/f). G7's **30 m/s² is ~1.1–1.3× stronger** than this. Same direction as G7 (much heavier than a "real" 9.8 m/s²), just slightly less floaty. |
| On landing, the vertical (gravity) velocity is **not converted to forward speed on flat ground**; on a downhill landing it is redirected along the slope | [MKWii TAS Wiki: External velocity, Gravity / Slope boosting](https://wiki.mkwtas.com/wiki/EV) | sourced (MKWii, qualitative) | Supports "keep horizontal speed, drop vertical speed" on a level landing. |
| "You slow down whenever you're airborne", so experts minimise airtime | [Speedrun.com MK8DX Advanced Techniques](https://www.speedrun.com/mk8dx/guides/bsdh3) | sourced (MK8DX, qualitative) | **No number found** for the air speed loss. |
| Steering in the air is possible on karts but costs speed | [Vike: MK8DX drifting guide](https://vikemk.com/drifting-guide) | sourced (MK8DX, qualitative) | No yaw-rate number. MKWii bikes can lean only for the first 20 airborne frames ([EV](https://wiki.mkwtas.com/wiki/EV)), karts can't lean. Glider steering has its own stats (`Wing_StickLR_Move` 0.4–0.59, unitless, [Mario Wiki](https://www.mariowiki.com/Mario_Kart_8_Deluxe_in-game_statistics)) and is not relevant to crests. |
| **Do ordinary crests launch?** Yes, a little. "Small hills, lips, or shelves in the track" give "a little more loft than an R button hop", enough to trick off | [Prima MK8DX: Driver's Manual](https://primagames.com/eguides/mario-kart-8-deluxe-eguide/how-to-drive/drivers-manual) | sourced (MK8DX, qualitative) | Example: the Mount Wario moguls and N64 Rainbow Road waves give tricks "with barely any airtime at all" ([r/wiiu MK8 guide](https://www.reddit.com/r/wiiu/comments/28zvrt/a_comprehensive_tricks_and_tips_guide_for_mario/)). Big air comes only from ramps, boost ramps and glide ramps. Gliding happens only off glide ramps / dash panels ([Prima](https://primagames.com/eguides/mario-kart-8-deluxe-eguide/how-to-drive/drivers-manual)), never off a crest. |
| A trick must be airborne on the 3rd frame after leaving the ramp (≥ ~0.05 s air); boost-ramp ("zipper") tricks need a predicted airtime of **≥ 51 frames = 0.85 s** | [MKWii TAS Wiki: Trick](https://wiki.mkwtas.com/wiki/Trick) | sourced (MKWii) | Brackets MK airtimes: hop 0.22 s < small-bump trick < big boost-ramp ≥ 0.85 s. |
| Landing bonus (context only): MK8DX Jump Boost lasts **16–35 frames (0.27–0.58 s, default 25 = 0.42 s)** at **×1.305–1.40** max speed | [Mario Wiki: MK8DX in-game statistics, Mini-Turbo table](https://www.mariowiki.com/Mario_Kart_8_Deluxe_in-game_statistics) | sourced | **Context only.** Not a recommendation. Our boost / mini-turbo values and `BOOST_COOLDOWN` stay locked and we have no trick input. MKWii equivalent: +30 % max speed, 40 frames for karts ([Trick](https://wiki.mkwtas.com/wiki/Trick)). |
| MK8 airtime or distance of any specific ramp or crest | — | **no source found** | Our frame sets (`/workspace/mario_kart_frames/`, `/workspace/research/mk8ref/`) contain no jump sequence, so we could not measure one. |

**Kicker check (our arithmetic, not a source).** With the approved T2 design (normal crests R ≥ 70 m stay planted; one kicker R ≈ 15–20 m; level landing ≥ 25 m), a ship at 26 m/s leaves a smooth crest at its top with ~0 vertical speed, so its hang time is set by **how fast the road drops away after the crest, not by R**. It lands after roughly t ≈ 2·v·s / g, where s is the downslope grade:

| Kicker R | Downslope grade after crest | Airtime at g = 30 | Air distance | Drop |
|---|---|---|---|---|
| 15 m | 10 % | 0.14 s | 3.6 m | 0.3 m |
| 15 m | 20 % | 0.27 s | 7.1 m | 1.1 m |
| 15 m | 30 % | 0.41 s | 10.7 m | 2.5 m |
| 20 m | 10 % | 0.12 s | 3.0 m | 0.2 m |
| 20 m | 20 % | 0.23 s | 6.0 m | 0.8 m |
| 20 m | 30 % | 0.35 s | 9.0 m | 1.8 m |

(Numeric step of a parabola against a circle-then-line road profile. At g ≈ 25 the airtimes grow by ~1.2×.) So a 15–20 m kicker with the plan's ~10 % max grade gives **less airtime than one MKWii hop (0.22 s)**: it will read as a bump, the same class as MK's "small hills and lips". For a hang that reads as a small MK ramp (clearly longer than a hop), the kicker needs either a steeper local drop after the crest (~20–30 % for 0.25–0.4 s) or a short up-kick before the crest (a level-landing launch at angle θ gives t ≈ 2·v·sin θ / g, e.g. ~0.4 s at θ ≈ 13°). This is Track Mesh's call. None of these numbers are MK8-sourced.

---

## Recommended targets for our game

| Item | Our unit | Plan default | Recommendation | Basis |
|---|---|---|---|---|
| `YAW_MAX` at 26 m/s | rad/s | ~1.75 (peak at 10–14 m/s, 0 at rest) | **Keep** | No absolute MK8 yaw found. If ships ever get handling stats, MK8's best/worst steering spread is ~2.15× (sourced). |
| Drift yaw (`DRIFT_YAW_BASE/TRIM`) | rad/s | plan default | **Keep** | MK8 drift turning parameter is sourced but has no units. |
| Steady drift slip | ° | 20–35 | **Keep 20–35** | Inside the MKWii ≤ 45° bound (sourced, MKWii). |
| `DRIFT_MIN_SPEED`, tiers 0.55 / 1.15 / 1.85 s, `DRIFT_CHARGE_*`, `BOOST_COOLDOWN` | — | 10 m/s, 0.55/1.15/1.85 s, 1.8 s | **Locked, unchanged** | Project lock. |
| `CAM_BACK` / FOV / `CAM_YAW_FOLLOW` | m / ° / 1/s | 7 / 55–58.5 / ~5.5 | **Keep** | No source. |
| `CAM_HEIGHT` | m | 3.05 (eye ≈ 3.6 m over the road with the 0.55 m hover) | **Keep 3.05**. Optional A/B only: MK8 measures ~2.2–2.4 kart widths ≈ 5.1–5.5 m at 2.3 m per width | Our measurement (±25 %). The width-based mapping overstates it for our flat ~1 m-tall ship. |
| `WALL_SPEED_LOSS` head-on | fraction | ~0.5 | **0.5–0.65** (the Q5 "≥ 35 %" check passes either way) | MKWii: a facing wall keeps ≤ ~35 % of max speed while in contact. |
| Wall graze loss | fraction | 0.05–0.1 | **Keep** (the MKWii parallel or away case is ~0) | sourced (MKWii) |
| `WALL_RESTITUTION` | — | ~0.25 | **Keep** | Only "bounced backwards slightly" (no number). |
| Off-road cap (`OFFROAD_KNOBS` max-speed mul) | × top speed | 0.55 | **0.50** (MK8DX medium dirt). 0.55 is acceptable, between light 0.70 and medium 0.50. Use 0.30 only for "deep" patches if any are added. | sourced (MK8DX datamine) |
| Off-road ramp-in | s | `RAMP` 0.15 | **Keep 0.15–0.2** | MKWii ≈ 0.21–0.24 s to reach 50 % (derived). |
| Per-ship off-road stat | — | none | **None needed** | MK8 Traction doesn't affect dirt (sourced). |
| Elevation p2p (T2) | m | H ≥ 12, O ≥ 25, B ≥ 8 | **Keep** | No source found. |
| Banking (T3) | ° | hairpin 12–18, S 6–10 | **Keep** | No source found. |
| G1 hop airtime | s | "short hop" (no number) | **~0.22 s** (13 frames) | sourced (MKWii) |
| G1 hop height | m | none | **~0.15–0.18 m** | MKWii + our arithmetic (g·T²/8 at g 25–30) |
| G1 drift direction | — | locked by steer during or just after the hop | **Keep G1.** First left/right input in the air commits; charge starts on landing | sourced (MKWii hop rules; MK8DX drift starts on landing) |
| G1 steering during hop | — | none | **None or near none after the direction commits** (turning in the air costs speed in MK8DX) | sourced (MKWii, MK8DX qualitative) |
| G1 speed change on hop | — | none | **No change** for a neutral hop | sourced (MK8DX, qualitative), no number |
| G7 gravity | m/s² | ~30 | **Keep 30** (approved; Track Mesh's kicker radius is built on it). Optional A/B at **~25** = MKWii-scaled; a 15–20 m kicker still launches there (threshold v²/g ≈ 27 m) | MKWii + our arithmetic: 23.5–27 |
| G7 landing | — | "clean landing" | **Keep horizontal speed, drop vertical speed** on level ground; no landing bonus (trick boosts are context only, boost values locked) | sourced (MKWii, qualitative) |
| G7 air steering | — | not specified | **Little or none; any air yaw should cost speed**, no number | sourced (MK8DX, qualitative) |
| G7 which crests launch | — | normal R ≥ 70 m planted, one kicker R 15–20 m | **Keep.** MK8 small hills give barely-any airtime; big air only from ramps/glide ramps | sourced (MK8DX, qualitative) |
| G7 kicker hang time | s | not specified | At ~10 % downslope a 15–20 m kicker gives only ~0.12–0.14 s (< one hop). For a visible jump: ~20–30 % local drop or a short up-kick (Track Mesh) | our arithmetic, no MK8 source |

## Gaps (no source found)

- MK8 absolute yaw rate or minimum turn radius, normal and drifting (the handling parameters have no documented units).
- MK8 steady drift slip angle in degrees. The only number is the MKWii ≤ ~45° bound.
- MK8 camera distance, FOV and follow lag. Height is only our rough footage ratio.
- MK8 wall speed loss by impact angle and bounce speed. Only MKWii data exists.
- Bank angles and peak-to-peak elevation of any MK8 course. The public Stadium model could not be fetched (bot check). A person could download it from The Models Resource and measure Y range and bank in Blender to close this gap.
- An MK8 game-unit-to-metre factor and kart width in units. That's why everything above is converted by ratio.
- MK8/MK8DX hop height and hop airtime (only MKWii's 13-frame hop is documented).
- MK8 speed lost per second in the air, speed change on landing, and air yaw rate (only qualitative "you slow down when airborne / turning in the air costs speed").
- MK8 airtime or jump distance of any specific ramp or crest. Our saved frames have no jump sequence. A frame count of one small-ramp jump (e.g. Mario Kart Stadium) from a WR video would close this.

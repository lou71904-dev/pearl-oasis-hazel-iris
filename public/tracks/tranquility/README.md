# Tranquility Boost City (`tranquility`): Grok track pack (AMBER: `boostPads[]`)

A moon-base city circuit on the flat Sea of Tranquility deck. It has eight right-angle block corners (R 22 m, 20.5 m wide) and pressurised dome tunnels, with a **boost pad on every corner exit**. A clean corner chains straight into a pad. One extra pad sits on the **inside of the T4 apex** as a risk/reward line next to the wall.

- A pad gives the **existing mini-turbo T1 (blue) impulse**: 1.45× top speed for 0.55 s. It is engine rev only, with no new SFX.
- Drift tiers (0.55/1.15/1.85 s) and the 1.8 s cooldown are untouched.
- This is a new layout for Grok and is not in rally-r3. It follows the TRACK_TYPES sketch: corners R, L, R, R, R, L, R, R, with two "block step" doglegs. It is an arc-and-straight design closed by bounded least squares, with curvature smoothed over 12 m.

## Course
- **Lap:** 862.0 m. The sketch was 840 m. The two block-step straights were lengthened to 45 m so every exit-pad boost ends before the next corner.
- **Corners:** 8, all ≈ 89°, at **min R 22.0 m**.
- **Height:** flat, 0.0 to 0.0 m, as in the sketch (grade 0%).
- **Banks:** ±15° in the block corners (R 22, so 360/R is capped at 15).
- **Start/finish:** point 0 (t = 0). Clockwise in the top view.
- **Checkpoints:** t = 0.2651, 0.5090, 0.7590, at the middle of the T2–T3 straight, the boulevard and the T6–T7 straight.
- **Points:** 121. The spacing target is **8 m**, not 10 m. With R 22 corners, 10 m spacing gives heading steps over 25°. Apex points and pad points are exact.
  - Spacing is 2.554–10.278 m (mean 7.114).
  - The max heading step is 22.21°.

| Corner | Name | Dir | Turn | Min R | From–to (m) | t (apex) |
|---|---|---|---|---|---|---|
| T1 | Mare gate | right | 89° | 22.0 m | 88–130 m | 0.127 |
| T2 | Habitat step | left | 89° | 22.0 m | 168–210 m | 0.219 |
| T3 | Dome row | right | 89° | 22.0 m | 247–290 m | 0.311 |
| T4 | Boulevard turn | right | 89° | 22.0 m | 326–369 m | 0.404 |
| T5 | Crater plaza | right | 89° | 22.0 m | 508–551 m | 0.615 |
| T6 | Lab step | left | 89° | 22.0 m | 588–630 m | 0.707 |
| T7 | Hangar row | right | 89° | 22.0 m | 678–720 m | 0.811 |
| T8 | Homeward block | right | 89° | 22.0 m | 758–800 m | 0.904 |

## Road width (Grok 24 m spec)
- **Base:** 24 m on straights.
- **Block corners:** each is a 20.5 m zone from 4 m before to 4 m after the corner, with 30 m smoothstep blends outside the zone.
- **Start zone:** 31 m from 28 m before to 50 m after the line, with 30 m blends.
- **Measured:**
  - Straights [24.0, 24.0].
  - Corner zones [20.5, 20.5].
  - Corner blends [20.5, 31.0].
  - Start core [31.0, 31.0].
  - Start blend [20.5, 30.99]. The T8 blend meets the start blend 58 m before the line.
- **Overall range:** 20.5–31.0 m. Never below 20.5 m.

## Boost pads (`boostPads[]`, 9 pads: 8 exit + 1 apex risk)
- **Size:** each pad is 6 m long and 5 m wide.
- **Exit pads** start 10 m after each corner exit, on the track-out line: lat −4 after right turns and +4 after left turns (outside of the exit).
- **Risk pad:** the apex-inside pad is at T4, lat +5.5 m, 2.25 m from the inner edge.
- **Clearance:** every exit pad ends ≥ 21 m before the next corner entry, so the 0.55 s boost (≈ 18 m) is over and speed is back to 26 m/s before the next block corner.
- **Gain per pad** (1-D model, rally-r3 constants, over the next 60 m): **0.158 s** at 26 m/s and 0.154 s at 20 m/s. That is ≈ 1.4 s per lap if all 9 are hit.

| id | kind | corner | s | t … t1 | lat | edge inset | to next corner | pointIdx |
|---|---|---|---|---|---|---|---|---|
| tq-b1 | exit | T1 | 140.5 m | 0.16299–0.16995 | -4.0 m | 4.13 m | 21.0 m | 18 |
| tq-b2 | exit | T2 | 220.0 m | 0.25522–0.26218 | +4.0 m | 4.13 m | 21.0 m | 30 |
| tq-b3 | exit | T3 | 299.5 m | 0.34745–0.35441 | -4.0 m | 4.13 m | 21.0 m | 42 |
| tq-b4 | apexRisk | T4 | 345.0 m | 0.40023–0.40719 | +5.5 m | 2.25 m | 157.5 m | 48 |
| tq-b5 | exit | T4 | 379.0 m | 0.43968–0.44664 | -4.0 m | 4.13 m | 123.5 m | 54 |
| tq-b6 | exit | T5 | 561.0 m | 0.65081–0.65777 | -4.0 m | 4.13 m | 21.0 m | 78 |
| tq-b7 | exit | T6 | 640.5 m | 0.74304–0.75000 | +4.0 m | 4.13 m | 31.5 m | 89 |
| tq-b8 | exit | T7 | 730.5 m | 0.84745–0.85441 | -4.0 m | 4.13 m | 21.0 m | 102 |
| tq-b9 | exit | T8 | 810.0 m | 0.93968–0.94664 | -4.0 m | 5.18 m | 134.0 m | 114 |

## Other features
- **Dome tunnels:** 3, décor only. Arches every 8 m with 8 m clear height, spanning the road plus the 5 m bands. No collision.

| id | name | metres | t |
|---|---|---|---|
| tq-d1 | Boulevard dome | 395–482 m | 0.4582–0.5597 |
| tq-d2 | Hangar dome | 728–750 m | 0.8451–0.8695 |
| tq-d3 | Mare dome | 218–239 m | 0.2529–0.2773 |

- **Coin Hunt:**
  - 8 coin rows lead into the exit pads (4 coins over 18 m at the pad lat, 32 coins).
  - 4 rooftop-plaza clusters on the outside of T2, T4, T6 and T8 (3 coins each, lat ±7.25 m).
- **Item rows:** 3 hints (t 0.070, 0.470, 0.947).
- **Walls:** both sides, the whole lap (swept barrier at the edge + 5 m off-road band). City blocks (2.4–4 m instanced boxes) sit beyond.
- **AI:** on 70% of corners, rivals aim their exit at pad lat ±1.5 m. Only the aggressive personality takes the T4 apex-inside pad.
- **Jumps:** none.

## Clearances (R4 w24 rules)
- **Inner wall:** 6.71 m (R 22.0 m, half-width 10.25 m). Inner edge 11.71 m.
- **Leg to leg:** 14.36 m (centres 45.57 m, at the T8 exit against the T7→T8 straight).
- **Over/under:** none (flat).

## Validation
`/workspace/artifacts/track-mesh-r4/grok-packs/tranquility-validation.json`: **PASS**.
- **Course:**
  - Schema/parallel arrays, all finite, closed loop (closing segment 7.981 m).
  - Length error 0.135% (< 1%).
  - Curvature continuous, heading step < 25°, grade 0%.
  - Widths to spec, clearances.
- **Pads:**
  - Schema OK, every pad on the road (inset ≥ 1.5 m).
  - A pad on every corner exit.
  - None in the start zone.
  - Each boost ends before the next corner.
  - Each pad has an exact point.
- **Checkpoints:** on straights.
- **Preview:** 0 near-white pixels.

## Files
- `track.json`: points, widths, banks, jumps (empty), top-level `boostPads[]`, and meta (mirrored `boostPads`, `padRule`, `padGain`, `aiRule`, `coinHunt`, `decorHints`).
- `EXTENSION_SPEC.md`: the `boostPads[]` runtime spec.
- `preview-top.png`: top view.

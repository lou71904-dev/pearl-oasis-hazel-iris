# Mobile HUD layout change (for Arcade HUD)

Status: local only (:8083), not sent anywhere. This applies to touch / coarse-pointer race mode only. Desktop is unchanged.

## SPEED·BOOST plate (spike3d.ts `statusPlate`)
- **Before:** in race mode it was moved into `hudBottom`. Round 1 of the mobile work centred it at the bottom on touch.
- **Now, on touch:** it is moved to `hud` itself and positioned absolutely at the top right, under the TIME·coins plate:
  - `right: hudInset("right")`
  - `top: calc(max(4.5vh, max(1.15rem, env(safe-area-inset-top))) + 7.1rem)`
  - width 9.5rem
- **Layout:** one compact line, a CSS grid `auto auto 1fr`. It reads SPEED, then the number at 0.95rem, then the boost status label right-aligned. Under that is a thin 0.28rem boost bar spanning all columns. The DOM nodes are the same, so `updateHud()` text and colours are untouched.
- It is tagged `data-hud-compact="speed"`.
- The bottom centre is now clear. The bottom left is the steer zone and the bottom right has BRAKE and DRIFT.

## Item frame (spikeHud.ts, from round 1)
- On touch it sits at the top left, to the right of POS·LAP: `left: calc(inset(left) + 10.6rem); top: inset(top)`.
- It is still tappable. The full-height steer zone passes a touch on the frame through to the item.

## Not changed
Slam and popup positions, the MINI TURBO popup, the pause button, the timer plate and all desktop layout.

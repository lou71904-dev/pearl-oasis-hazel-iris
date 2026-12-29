# Rocket Ships R1: hull bounds export (round 3)

Status: **done** in `/workspace/rally-r3/`, local only. Nothing was uploaded or published, and nothing was pushed.
File changed: `src/game/spikeShips.ts` (additions only: 165 added lines, 0 removed). Backup of the original file: `/workspace/_rocketships_r3_r1/spikeShips.ts.orig`.
Geometry, hardpoints (thrusterL upper / thrusterR lower), materials and visuals are **unchanged**.

## How the numbers were measured
- Every ship was built with the real `buildPlayerShip()` / `buildRivalShip(id)` in Node (three r-current from this repo's `node_modules`, canvas stubbed only for the decal texture). Then a `Box3` was taken over every vertex. `:8081` was not serving anything, so this was a node-only measurement, as instructed.
- Values are **hard-coded** in `SHIP_BOUNDS`, so there is no runtime cost. `checkShipBounds(root, id)` is a **dev-only** self-check (`import.meta.env.DEV`). It runs once per ship id when that ship is first built and calls `console.warn` if width, length, height, nose Z or tail Z drift more than 2 %. Verified: the exported values match the built geometry within 0.08 % for all 8 ships, and a +5 % widened hull triggers the warning.
- Units are metres in the **ship model frame**: −Z = nose, +Z = aft, +Y = up, +X = ship right. Origin = hull centre.
  - Player: `playerVisual` sits at the `hullRoot` origin (HULL_Y 0.55 above the drive point), scale 1.
  - Rivals: `rivalVisual` sits under `rivalMount` (yaw π, y = `RIVAL_MOUNT_Y` 0.55), scale 1. **In the rival *group* frame the nose is +Z, so negate Z** (`noseZ`, `tailZ`, `centerZ`). X also flips sign under the yaw π, which matters only for crab (its claws are slightly asymmetric).

## Table (metres)

| Ship | Width (span) | Length | Height | noseZ / tailZ | minY / maxY | Body footprint halfLat × halfLong @ centerZ | Wing footprint halfLat × halfLong @ centerZ |
|---|---|---|---|---|---|---|---|
| **dogelon (player)** | **2.336** | 2.198 | 1.240 | −1.160 / 1.038 | −0.470 / 0.770 | 0.46 × 1.099 @ −0.061 | **1.168** × 0.167 @ 0.681 |
| elon | 2.082 | 2.276 | 0.994 | −1.210 / 1.066 | −0.271 / 0.723 | 0.34 × 1.138 @ −0.072 | 1.041 × 0.103 @ 0.760 |
| saylor | 1.698 | 2.176 | 1.503 | −1.120 / 1.056 | −0.490 / 1.013 | 0.49 × 1.088 @ −0.032 | 0.849 × 0.076 @ 0.519 |
| vitalik | 1.704 | 2.246 | 0.781 | −1.180 / 1.066 | −0.257 / 0.524 | 0.45 × 1.123 @ −0.057 | 0.852 × 0.634 @ 0.238 |
| jelly | 1.060 | 2.180 | 1.214 | −1.120 / 1.060 | −0.607 / 0.607 | 0.53 × 1.090 @ −0.030 | (no wings; same as body) |
| crab | 1.748 | 2.214 | 0.737 | −1.208 / 1.006 | −0.267 / 0.470 | 0.62 × 1.107 @ −0.101 | 0.880 × 0.849 @ −0.359 |
| moth | 1.884 | 2.358 | 0.984 | −1.312 / 1.046 | −0.410 / 0.574 | 0.41 × 1.179 @ −0.133 | 0.942 × 0.616 @ 0.340 |
| cactus | 1.660 | 2.146 | 0.972 | −1.100 / 1.046 | −0.486 / 0.486 | 0.49 × 1.073 @ −0.027 | 0.830 × 0.090 @ 0.250 |

**Player done check:** exported width 2.336 m against a measured box of 2.336 m (0.00 % off; the target was about 2.3 m within 10 %). The wingtip is at x = ±1.168 m (wing polygon 1.16 m plus bevel and dihedral).

Footprint definitions:
- **body**: lateral = fuselage outer radius including rings, spines and emblems. Longitudinal = nose tip to nozzle lips.
- **wing**: lateral = full half-span (`halfWidth`). Longitudinal = the Z band where geometry actually sticks out past the body half-width. This is the swept or outboard part only. For elon, saylor and cactus it is a thin strip (0.15–0.21 m long). If you need tunnelling margin at speed, pad `halfLong`, but don't pad `halfLat`.
- Crab's "wings" are its claws and legs, which reach forward to the nose (wing centreZ −0.359).

## Exports (`src/game/spikeShips.ts`)
```ts
export interface ShipBounds { width; length; height; halfWidth; halfLength; noseZ; tailZ; centerZ; minX; maxX; minY; maxY }
export interface ShipContactBox { halfLat; halfLong; centerZ }
export interface ShipFootprint { body: ShipContactBox; wing: ShipContactBox }
export const SHIP_BOUNDS: Readonly<Record<ShipId, ShipBounds>>
export const SHIP_FOOTPRINT: Readonly<Record<ShipId, ShipFootprint>>
export const PLAYER_SHIP_ID: ShipId            // "dogelon"
export function getShipBounds(id: ShipId): ShipBounds
export function getShipFootprint(id: ShipId): ShipFootprint
export function checkShipBounds(root, id, tol = 0.02, force = false): number | null   // dev self-check
```
Existing exports `ShipId`, `RivalShipId`, `RIVAL_SHIP_IDS` and `isRivalShipId` are unchanged.

## How Drive Feel / R2 should import them
```ts
import { getShipBounds, getShipFootprint, PLAYER_SHIP_ID, isRivalShipId } from "./spikeShips";

const PB = getShipBounds(PLAYER_SHIP_ID);           // PB.width ≈ 2.336, PB.halfWidth 1.168
const PF = getShipFootprint(PLAYER_SHIP_ID);        // PF.wing.halfLat 1.168, PF.body.halfLat 0.46
// rival i with id `rid` (string from the rival roster):
const RF = isRivalShipId(rid) ? getShipFootprint(rid) : PF;
// rival group frame has nose +Z → use -RF.body.centerZ / -RF.wing.centerZ there.
```
Suggested R2 test (heading-aligned): there is contact when the lateral gap < `A.wing.halfLat + B.wing.halfLat` *and* the wing bands overlap longitudinally, **or** when the gap < `A.body.halfLat + B.body.halfLat` and the bodies overlap. The replacements for `SHIP_WIDTH_M` 1.0 / `HIT_LAT` 0.6 / `SEP_LAT_M` 2.1 in `spikeRivals.ts` come from these numbers in R2. They are **not** changed in R1.

## Verification
- `npx tsc --noEmit` in `/workspace/rally-r3` exits **0** (it was also 0 before the change). eslint reports nothing for `spikeShips.ts`.
- Measurement and verify scripts are outside the repo in `/workspace/_rocketships_r3_r1/measure/` (`build.cjs` transpiles `spikeShips.ts`, then `node verify.mjs`). Output: ALL PASS, worst drift 0.082 % (elon height rounding).
- Note: `/workspace/rally-r3` had no `node_modules`, so `npm ci --ignore-scripts` was run there (local install from the lockfile, needed for tsc).

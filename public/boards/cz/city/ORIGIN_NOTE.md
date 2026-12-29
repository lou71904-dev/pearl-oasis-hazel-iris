# cz / tranquility — R8 heightAt v2 re-seat (Nov 11, 2026)

**Ground.** Your heightAt v2 (spikeGround.ts per your Nov 11 notes, incl. the A/B seed blend), ported to Python and used for seating and for every number below. Branches are not ground. The old centreline - 2.05 m proxy is no longer used.

**Origins.** Each chunk's origin is its lowest non-rock vertex, seated on that ground (feet at the GLB origin, footY 0).

**Strict on heightAt, measured on this pack: FAIL ['pieceGap p95 0.167 max 1.588']**
- Piece gap p95/max: 0.167/1.588 m. Chunk gap p95/max: 0.101/0.129 m (your lowest-vertex measure 0.101/0.129 m). Prop gap p95/max: 0.173/0.189 m.
- Road: 0 chunks with real triangles on asphalt, 0 chunk boxes on the road, 0 chunk AABBs in the corridor. Overlaps: 0. Landmarks head-on: 14/14.
- Load: 61 chunks, each with `_lod1`; largest 1674 KB; over 2 MB: 0; textures 256/128 px.

**heightAt v2 re-seat (Nov 11, on top of the v1 re-seat).** Only pieces more than 0.25 m off on v2 were touched: 61 pieces re-seated in place (inside the wall 0, across the 5-25 m ease 43, banked 18, out of tolerance beyond 25 m 0): each piece's foot band (skirts, footings, pole feet) follows heightAt vertex by vertex; the rest of the piece moves rigidly so nothing sinks on the uphill side, and the skirt extends on the downhill side (max 0.618 m). 58 skirts re-cut, 0 plain grey support posts added under newly exposed overhangs. Patched chunks re-origined on their lowest non-rock vertex. 2 props re-seated (y only).

**Still over 0.5 m (all on heightAt steps).** 19 piece(s): building at (334.7, 173.43) sink 1.588 m, step 2.74 m; building at (248.23, 66.6) sink 1.355 m, step 2.25 m; sign at (465.03, 215.34) sink 0.785 m, step 1.19 m; near at (-140.22, 276.08) sink 0.554 m, step 0.97 m; near at (-94.51, 315.24) sink 0.595 m, step 0.84 m; near at (136.09, 290.8) sink 0.57 m, step 1.16 m; near at (138.96, 299.07) sink 0.733 m, step 0.98 m; near at (204.35, 216.29) sink 0.853 m, step 1.01 m; near at (243.44, 255.81) sink 0.567 m, step 0.98 m; near at (325.24, 141.43) sink 0.512 m, step 0.81 m; near at (329.46, -25.81) sink 0.555 m, step 1.01 m; near at (335.11, 139.19) sink 0.652 m, step 0.95 m; near at (368.86, 10.47) sink 0.694 m, step 0.98 m; near at (369.53, 103.54) sink 0.842 m, step 1.14 m; near at (459.53, 210.28) sink 0.677 m, step 1.19 m; near at (470.03, 215.81) sink 0.521 m, step 0.94 m; near at (485.34, 239.99) sink 0.79 m, step 1.14 m; near at (488.72, 389.76) sink 0.753 m, step 1.18 m; filler at (196.31, 75.12) sink 0.737 m, step 3.21 m

**Exemptions.**
- none

**Not ours.** Track mesh, barriers/hull walls, road-edge and off-road materials, loops, jumps, drift tiers and boost.

**Untested at runtime.** Grok Preview seating, full-lap drive-through, LOD swap, real boot/stream time.

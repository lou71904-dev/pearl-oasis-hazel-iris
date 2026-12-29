# cryptocom / saturn — R8 heightAt v2 re-seat (Nov 11, 2026)

**Ground.** Your heightAt v2 (spikeGround.ts per your Nov 11 notes, incl. the A/B seed blend), ported to Python and used for seating and for every number below. Branches are not ground. The old centreline - 2.05 m proxy is no longer used.

**Origins.** Each chunk's origin is its lowest non-rock vertex, seated on that ground (feet at the GLB origin, footY 0).

**Strict on heightAt, measured on this pack: FAIL ['pieceGap p95 0.081 max 1.311']**
- Piece gap p95/max: 0.081/1.311 m. Chunk gap p95/max: 0.093/0.434 m (your lowest-vertex measure 0.093/0.434 m). Prop gap p95/max: 0.152/0.154 m.
- Road: 0 chunks with real triangles on asphalt, 0 chunk boxes on the road, 0 chunk AABBs in the corridor. Overlaps: 0. Landmarks head-on: 5/5.
- Load: 97 chunks, each with `_lod1`; largest 1348 KB; over 2 MB: 0; textures 256/128 px.

**heightAt v2 re-seat (Nov 11, on top of the v1 re-seat).** Only pieces more than 0.25 m off on v2 were touched: 55 pieces re-seated in place (inside the wall 0, across the 5-25 m ease 40, banked 14, out of tolerance beyond 25 m 0): each piece's foot band (skirts, footings, pole feet) follows heightAt vertex by vertex; the rest of the piece moves rigidly so nothing sinks on the uphill side, and the skirt extends on the downhill side (max 1.222 m). 55 skirts re-cut, 1 plain grey support posts added under newly exposed overhangs. Patched chunks re-origined on their lowest non-rock vertex. 1 props re-seated (y only).

**Still over 0.5 m (all on heightAt steps).** 13 piece(s): building at (44.44, -20.7) sink 0.505 m, step 0.73 m; building at (198.93, -267.25) sink 0.541 m, step 0.98 m; near at (37.14, -147.83) sink 0.521 m, step 0.88 m; near at (51.3, -213.2) sink 0.569 m, step 0.79 m; near at (91.42, -13.4) sink 1.075 m, step 1.29 m; near at (98.92, -179.02) sink 0.785 m, step 0.89 m; near at (107.79, -7.81) sink 0.598 m, step 1.34 m; near at (113.29, -8.06) sink 0.541 m, step 1.11 m; near at (158.42, -10.36) sink 0.627 m, step 1.08 m; near at (162.85, -10.48) sink 0.741 m, step 1.02 m; near at (167.23, -12.09) sink 0.504 m, step 0.96 m; near at (202.71, -233.04) sink 1.311 m, step 1.64 m; near at (205.47, -235.02) sink 0.819 m, step 1.54 m

**Exemptions.**
- none

**Not ours.** Track mesh, barriers/hull walls, road-edge and off-road materials, loops, jumps, drift tiers and boost.

**Untested at runtime.** Grok Preview seating, full-lap drive-through, LOD swap, real boot/stream time.

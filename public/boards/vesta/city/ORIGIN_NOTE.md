# vesta / vesta — R8 heightAt v2 re-seat (Nov 11, 2026)

**Ground.** Your heightAt v2 (spikeGround.ts per your Nov 11 notes, incl. the A/B seed blend), ported to Python and used for seating and for every number below. Branches are not ground. The old centreline - 2.05 m proxy is no longer used.

**Origins.** Each chunk's origin is its lowest non-rock vertex, seated on that ground (feet at the GLB origin, footY 0).

**Strict on heightAt, measured on this pack: FAIL ['pieceGap p95 0.143 max 1.749']**
- Piece gap p95/max: 0.143/1.749 m. Chunk gap p95/max: 0.089/0.18 m (your lowest-vertex measure 0.089/0.18 m). Prop gap p95/max: 0.163/0.164 m.
- Road: 0 chunks with real triangles on asphalt, 0 chunk boxes on the road, 0 chunk AABBs in the corridor. Overlaps: 0. Landmarks head-on: 13/13.
- Load: 140 chunks, each with `_lod1`; largest 1244 KB; over 2 MB: 0; textures 256/128 px.

**heightAt v2 re-seat (Nov 11, on top of the v1 re-seat).** Only pieces more than 0.25 m off on v2 were touched: 88 pieces re-seated in place (inside the wall 0, across the 5-25 m ease 70, banked 18, out of tolerance beyond 25 m 0): each piece's foot band (skirts, footings, pole feet) follows heightAt vertex by vertex; the rest of the piece moves rigidly so nothing sinks on the uphill side, and the skirt extends on the downhill side (max 1.92 m). 86 skirts re-cut, 0 plain grey support posts added under newly exposed overhangs. Patched chunks re-origined on their lowest non-rock vertex. 0 props re-seated (y only).

**Still over 0.5 m (all on heightAt steps).** 17 piece(s): near at (-216.17, 306.73) sink 0.667 m, step 1.24 m; near at (-74.91, 437.45) sink 1.195 m, step 1.42 m; near at (90.72, 275.63) sink 1.749 m, step 2.05 m; near at (131.16, 286.65) sink 0.699 m, step 1.05 m; near at (234.25, 475.64) sink 0.608 m, step 1.21 m; near at (261.59, 260.43) sink 0.644 m, step 1.56 m; near at (264.62, 267.04) sink 1.118 m, step 1.52 m; near at (269.12, 222.4) sink 0.578 m, step 1.65 m; near at (280.48, 210.0) sink 0.692 m, step 1.44 m; near at (393.89, 361.98) sink 1.057 m, step 2.0 m; near at (396.18, 367.28) sink 0.878 m, step 2.07 m; near at (395.91, 372.28) sink 1.606 m, step 2.09 m; near at (460.08, 162.06) sink 0.571 m, step 1.2 m; near at (466.03, 151.36) sink 0.667 m, step 1.12 m; near at (464.59, 155.66) sink 0.533 m, step 1.15 m; near at (470.06, 129.74) sink 0.82 m, step 1.17 m; near at (469.64, 136.54) sink 0.809 m, step 1.08 m

**Exemptions.**
- none

**Not ours.** Track mesh, barriers/hull walls, road-edge and off-road materials, loops, jumps, drift tiers and boost.

**Untested at runtime.** Grok Preview seating, full-lap drive-through, LOD swap, real boot/stream time.

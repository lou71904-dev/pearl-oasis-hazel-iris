# saylor / io — R8 heightAt v2 re-seat (Nov 11, 2026)

**Ground.** Your heightAt v2 (spikeGround.ts per your Nov 11 notes, incl. the A/B seed blend), ported to Python and used for seating and for every number below. Branches are not ground. The old centreline - 2.05 m proxy is no longer used.

**Origins.** Each chunk's origin is its lowest non-rock vertex, seated on that ground (feet at the GLB origin, footY 0).

**Strict on heightAt, measured on this pack: FAIL ['pieceGap p95 0.139 max 1.868']**
- Piece gap p95/max: 0.139/1.868 m. Chunk gap p95/max: 0.1/0.139 m (your lowest-vertex measure 0.1/0.139 m). Prop gap p95/max: 0.156/0.162 m.
- Road: 0 chunks with real triangles on asphalt, 0 chunk boxes on the road, 0 chunk AABBs in the corridor. Overlaps: 0. Landmarks head-on: 10/10.
- Load: 94 chunks, each with `_lod1`; largest 1302 KB; over 2 MB: 0; textures 256/128 px.

**heightAt v2 re-seat (Nov 11, on top of the v1 re-seat).** Only pieces more than 0.25 m off on v2 were touched: 80 pieces re-seated in place (inside the wall 2, across the 5-25 m ease 68, banked 9, out of tolerance beyond 25 m 0): each piece's foot band (skirts, footings, pole feet) follows heightAt vertex by vertex; the rest of the piece moves rigidly so nothing sinks on the uphill side, and the skirt extends on the downhill side (max 3.528 m). 77 skirts re-cut, 0 plain grey support posts added under newly exposed overhangs. Patched chunks re-origined on their lowest non-rock vertex. 1 props re-seated (y only).

**Still over 0.5 m (all on heightAt steps).** 6 piece(s): building at (167.04, 274.55) sink 0.515 m, step 1.98 m; building at (286.36, 92.22) sink 0.568 m, step 0.84 m; near at (69.43, 305.14) sink 0.928 m, step 1.97 m; near at (83.15, 317.28) sink 0.776 m, step 1.06 m; near at (265.56, 426.81) sink 1.003 m, step 1.8 m; near at (284.08, 140.58) sink 1.868 m, step 2.65 m

**Exemptions.**
- none

**Not ours.** Track mesh, barriers/hull walls, road-edge and off-road materials, loops, jumps, drift tiers and boost.

**Untested at runtime.** Grok Preview seating, full-lap drive-through, LOD swap, real boot/stream time.

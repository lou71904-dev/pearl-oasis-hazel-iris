# elon / station — R8 heightAt v2 re-seat (Nov 11, 2026)

**Ground.** Your heightAt v2 (spikeGround.ts per your Nov 11 notes, incl. the A/B seed blend), ported to Python and used for seating and for every number below. Branches are not ground. The old centreline - 2.05 m proxy is no longer used.

**Origins.** Each chunk's origin is its lowest non-rock vertex, seated on that ground (feet at the GLB origin, footY 0).

**Strict on heightAt, measured on this pack: PASS**
- Piece gap p95/max: 0.068/0.377 m. Chunk gap p95/max: 0.058/0.133 m (your lowest-vertex measure 0.058/0.133 m). Prop gap p95/max: 0.188/0.199 m.
- Road: 0 chunks with real triangles on asphalt, 0 chunk boxes on the road, 0 chunk AABBs in the corridor. Overlaps: 0. Landmarks head-on: 6/6.
- Load: 83 chunks, each with `_lod1`; largest 1047 KB; over 2 MB: 0; textures 256/128 px.

**heightAt v2 re-seat (Nov 11, on top of the v1 re-seat).** Only pieces more than 0.25 m off on v2 were touched: 7 pieces re-seated in place (inside the wall 0, across the 5-25 m ease 3, banked 4, out of tolerance beyond 25 m 0): each piece's foot band (skirts, footings, pole feet) follows heightAt vertex by vertex; the rest of the piece moves rigidly so nothing sinks on the uphill side, and the skirt extends on the downhill side (max 0.0 m). 2 skirts re-cut, 0 plain grey support posts added under newly exposed overhangs. Patched chunks re-origined on their lowest non-rock vertex. 0 props re-seated (y only).

**Still over 0.5 m (all on heightAt steps).** 0 piece(s): none

**Exemptions.**
- 1 rock-only chunk(s) (a lone half-sunk boulder filler, sunk by design) are judged on hover only: elon-city-m051 (-0.758 m)

**Not ours.** Track mesh, barriers/hull walls, road-edge and off-road materials, loops, jumps, drift tiers and boost.

**Untested at runtime.** Grok Preview seating, full-lap drive-through, LOD swap, real boot/stream time.

# kraken / horizon — R8 heightAt v2 re-seat (Nov 11, 2026)

**Ground.** Your heightAt v2 (spikeGround.ts per your Nov 11 notes, incl. the A/B seed blend), ported to Python and used for seating and for every number below. Branches are not ground. The old centreline - 2.05 m proxy is no longer used.

**Origins.** Each chunk's origin is its lowest non-rock vertex, seated on that ground (feet at the GLB origin, footY 0).

**Strict on heightAt, measured on this pack: FAIL ['pieceGap p95 0.069 max 0.925']**
- Piece gap p95/max: 0.069/0.925 m. Chunk gap p95/max: 0.074/0.154 m (your lowest-vertex measure 0.074/0.154 m). Prop gap p95/max: 0.209/0.232 m.
- Road: 0 chunks with real triangles on asphalt, 0 chunk boxes on the road, 0 chunk AABBs in the corridor. Overlaps: 0. Landmarks head-on: 11/11.
- Load: 123 chunks, each with `_lod1`; largest 1447 KB; over 2 MB: 0; textures 256/128 px.

**heightAt v2 re-seat (Nov 11, on top of the v1 re-seat).** Only pieces more than 0.25 m off on v2 were touched: 10 pieces re-seated in place (inside the wall 0, across the 5-25 m ease 8, banked 2, out of tolerance beyond 25 m 0): each piece's foot band (skirts, footings, pole feet) follows heightAt vertex by vertex; the rest of the piece moves rigidly so nothing sinks on the uphill side, and the skirt extends on the downhill side (max 0.706 m). 10 skirts re-cut, 0 plain grey support posts added under newly exposed overhangs. Patched chunks re-origined on their lowest non-rock vertex. 0 props re-seated (y only).

**Still over 0.5 m (all on heightAt steps).** 2 piece(s): near at (-121.48, 467.49) sink 0.925 m, step 1.23 m; near at (-116.54, 466.6) sink 0.511 m, step 1.44 m

**Exemptions.**
- piece at (17.46, 10.91): hidden sink 0.54 m: the footprint's lowest cell is the buried far edge of a neighbouring building's flat 19x7 m landing pad where the ground rises 1.8 m; the post itself sits at -0.05 m (re-seated); nothing visible floats

**Not ours.** Track mesh, barriers/hull walls, road-edge and off-road materials, loops, jumps, drift tiers and boost.

**Untested at runtime.** Grok Preview seating, full-lap drive-through, LOD swap, real boot/stream time.

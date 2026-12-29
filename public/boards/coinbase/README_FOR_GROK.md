# Dogelon Rocket Rally — R8 heightAt v2 re-seat city packs (12 boards)

Preview only. Do not Publish / Deploy / Share / Increase Limits.

Each zip `grok-r8-<board>.zip` unpacks to `<board>/`:
- `placements.json` — the props (GLBs under `props/`), seated on your live ground and clear of the road
- `city/chunks.json` — the city chunks: position = origin on the ground = lowest non-rock vertex (feet at the origin), footY 0, groundYRange, tris, kb, LOD1 file name
- `city/*.glb` + `city/*_lod1.glb` — LOD0 and LOD1 for every chunk (switch ~180 m, cull ~600 m)
- `city/ORIGIN_NOTE.md` — per-board strict numbers (your 1-lap measures) and notes
- `city/grokcheck.json` — the strict check on your heightAt (authoritative); `city/audit.json`, `city/validation.json` — the legacy validator, re-run on heightAt v2

Same format as before. Do not snap at load: every chunk and prop is re-seated offline on your heightAt (spikeGround.ts, as given in
your Nov 11 note: banked surfaceY - 0.35 inside the wall, wall-foot ease 5.7-7.5 m, 2 m smoothstep drop over edge 7-25 m; Station hard lowest
deck within 70 m; other boards 8 m-grid seed A + seed B >12 m along the lap, blended by smoothstep(dB-dA,-6,6) per your grok-reseat note). Plant each chunk origin as given. Strict on heightAt: see MANIFEST.md / ORIGIN_NOTE.md
per board. 0 road hits (real triangles and your AABB-corner test), 0 overlaps, landmarks head-on, every chunk under 2 MB with LOD1.
Track geometry untouched. Kraken's 08-ink-cloud-nebula hovers on purpose. Remaining piece misses sit on vertical steps in heightAt itself
(where no blend partner B exists: the other leg leaves your 40 m / halfWidth+8 m seed filter, or no sample is within 40 m); each is listed with its position in ORIGIN_NOTE.md.
See MANIFEST.md for the upload batches and order.

# Dogelon Rocket Rally — R8fix city boards (origin / feet fix)

Preview only. Do not Publish, Deploy, Share, or Increase Limits.
Do not change track geometry, jumps, drift tiers (0.55 / 1.15 / 1.85 s), or the 1.8 s boost cooldown.

These files REPLACE the previous R8 cities and roadside props that were floating in the air.

## Why they floated

Two things stacked:

1. Piece Y still came from the old short r4 tracks after the long r5 remap, so stored heights were wrong (gaps from ~1 m up to ~38 m on Station).
2. Each joined district chunk was re-seated on its single lowest vertex. Most buildings started 4–9 m above the GLB origin (old elon-district1-a had ymin 0 but a foot plane around 5.9 m). Seating that origin on the ground left the city hanging in the air.

## What changed

- Layouts regenerated on the r5 long tracks.
- Each piece’s visual feet are planted at z = 0 before height or landmark scale.
- Chunks are split into ≤4 m elevation bands.
- The chunk origin is the feet plane (not a stray min vertex).
- Chunk Y is the median r5 track height of its pieces.
- Props were replanted at their lowest point.
- validate_city.py checks feet as well as road overlap. All 12 boards report 0 violations.
- LOD1 is included for every city chunk (switch ~180 m, cull ~600 m). Keep the existing city load throttle (2 at a time, detail <220 m).

## How to place

- Use each board’s `placements.json` and `city/chunks.json` positions.
- Coordinates match track.json points `[x, y, z]`; y is track centreline height. Up is +Y. Prop forward is +Z (yaw so +Z faces the road).
- The GLB origin is the visual feet. Seating the origin on the ground plants the building. Do not apply an extra downward offset, and do not use old short-track stored Y values.
- A terrain snap that plants the origin on the mesh under the piece is OK, because the origin is now the feet. Do not then drop further by the old mid-mesh guess.
- Keep the layout intent: cities cluster at corners and frame the racing line; logo landmarks go where they are seen head-on (end of straights and around jumps); small detail sits near the road with taller buildings behind; every prop sits flat on the ground with no overlaps.

## Boards in this drop (12)

Skip belt, highway, olympus, and ceres-lite (no matching r5 long track, or fallback only).

| Board | Track | Zip | Chunks | Max file | Over 2 MB | Landmarks |
|---|---|---|---|---|---|---|
| elon | station (2152 m) | part1 | 112 | 727 KB | 0 | 1 |
| saylor | io (2141 m) | part1 | 139 | 1863 KB | 0 | 7 |
| coinbase | europa (2241 m) | part2 | 113 | 1657 KB | 0 | 6 |
| cz | tranquility (2007 m) | part2 | 74 | 1214 KB | 0 | 14 |
| dogelon | valles (2347 m) | part3 | 151 | 2445 KB | 1 | 3 |
| comet | comet (2301 m) | part3 | 144 | 1235 KB | 0 | 7 |
| cryptocom | saturn (2546 m) | part4 | 152 | 1927 KB | 0 | 7 |
| vitalik | starbridge (2499 m) | part4 | 102 | 972 KB | 0 | 5 |
| robinhood | hyperlane (2540 m) | part5 | 108 | 1831 KB | 0 | 4 |
| vesta | vesta (2046 m) | part5 | 99 | 1270 KB | 0 | 4 |
| kraken | horizon (2496 m) | part6 | 119 | 1276 KB | 0 | 4 |
| ceres | ceres (2295 m) | part6 | 123 | 2042 KB | 0 | 4 |

Coinbase, CZ, and Dogelon were rebuilt a second time to split oversized sign chunks (≤4 signs and ≤9 district pieces per chunk). Coinbase and CZ are fully under 2 MB. `dogelon-district2-b` is still 2445 KB (8 buildings, 33,738 tris).

## Per-board folder

Each `boards/<name>/` has:

- `city/*.glb` and matching `*_lod1.glb`, plus `chunks.json` and `ORIGIN_NOTE.md`
- `props/`
- `placements.json`
- `*-r8fix-sheet.png` (and `sheet.png` / `board-map.png`)

## Caveats

- Chunks are flat at the median track height of their pieces, so on climbs a building can sit ~2 m off its local road.
- Elon has only 1 head-on logo landmark (the extra-landmark pass was CZ-only; CZ went from 1 to 14).
- Kraken `08-ink-cloud-nebula` is stacked cloud puffs. It can look like hover to a feet check; that is intended.
- The Ceres contact sheet was rendered before the giant-impactor crater rim was dropped onto the ground. The prop files and validation are current.

## Please confirm

Replace the old floating R8 cities and props with these files. Then confirm they now sit on the ground (not floating) and report any piece that still hovers or clips the road.

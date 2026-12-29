# Placement audit — Dogelon Rocket Rally

- Build: Nov 13, 2026 source tree at `/workspace/rally-test/src-dogelon-rocket-rally-spike-source` (not Grok's current Preview). Positions are after the game's own start-zone settle/hide.
- Local test hook only: `?spikeDebug&spikeAudit` exposes `window.__spikeDebug.dumpAudit()` and skips the desktop city-mesh weld so each GLB keeps its file name. Gameplay is unchanged.
- Time Trial was used (solo). Item boxes and coins are not spawned in this mode, so they are not in the lists.
- Shoulder is 2 m past the road edge. Start zone is from 48.4 m behind the line (grid tail + 30 m) to 150 m past it. Arch legs on the road count; banners above 4 m ship clearance do not.
- Height flags use the bbox base versus local terrain (not a flyover deck above). FLOATING / SUNK for props and decor: base > 0.3 m above ground or buried > 0.5 m. City chunks use looser cuts (float > 1.0 m, sunk > 3.0 m) so hillside foundations are not all listed. Arch legs are allowed to sink; an arch is only flagged FLOATING if it hovers more than 2.5 m.
- ON_ROAD ignores objects that only overlap the ribbon in plan under a different-elevation flyover, and ignores city AABB nicks shallower than 2 m (axis-aligned boxes of large buildings). Barriers are designed at half-width + 5.22 m and are only flagged if their centre sits inside the shoulder on the same deck.
- OVERLAP: props/decor/landmarks/arches whose footprints overlap by more than 1 m². Merged landmark body/trim/glow meshes and city-to-city or barrier-to-barrier touches are not overlap-flagged.
- Maps: `/workspace/rally-test/placement/maps/<course>.png` and `maps/all.png`. Per-course JSON: `/workspace/rally-test/placement/<course>.json`. Raw dumps: `<course>.raw.json`.

## Counts

| Course | Objects | City | Props | Decor | Barriers | Arches | Landmarks | ON_ROAD | ON_ROAD start | Floating | Sunk | Low banner | Overlap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Station | 486 | 83 | 12 | 16 | 359 | 2 | 12 | 6 | 2 | 1 | 2 | 0 | 0 |
| Io | 445 | 94 | 12 | 14 | 309 | 2 | 12 | 8 | 1 | 1 | 20 | 0 | 2 |
| Europa | 506 | 87 | 11 | 16 | 376 | 2 | 12 | 2 | 1 | 4 | 6 | 0 | 0 |
| Tranquility | 442 | 61 | 13 | 16 | 336 | 2 | 12 | 6 | 1 | 1 | 14 | 0 | 0 |
| Valles | 574 | 141 | 7 | 16 | 394 | 2 | 12 | 0 | 1 | 0 | 1 | 0 | 0 |
| Saturn | 484 | 97 | 11 | 13 | 348 | 2 | 12 | 9 | 1 | 14 | 19 | 0 | 0 |
| Hyperlane | 550 | 81 | 11 | 16 | 426 | 2 | 12 | 13 | 1 | 0 | 2 | 0 | 0 |
| Horizon | 586 | 123 | 13 | 16 | 418 | 2 | 12 | 13 | 1 | 15 | 21 | 0 | 0 |
| Starbridge | 267 | 75 | 12 | 14 | 150 | 2 | 12 | 0 | 2 | 0 | 2 | 0 | 0 |
| Ceres | 562 | 137 | 10 | 16 | 383 | 2 | 12 | 2 | 1 | 8 | 8 | 0 | 2 |
| Comet | 446 | 95 | 10 | 13 | 312 | 2 | 12 | 6 | 1 | 0 | 1 | 0 | 0 |
| Vesta | 526 | 140 | 10 | 16 | 344 | 2 | 12 | 3 | 1 | 0 | 10 | 0 | 0 |

## Highlights

| Course | Object | File | Along (m) | Offset (m) | Edge (m) | Ground gap (m) | Issues |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| Saturn | 03-shield-crest-arch | `/boards/cryptocom/props/03-shield-crest-arch.glb` | 1969.8 | -25.7 | 0.0 | -2.10 | ON_ROAD, SUNK |
| Io | barrier_segment | `/tracks/io/decor/barrier_segment_4m.glb` | 824.9 | -20.4 | -3.1 | -0.80 | ON_ROAD |
| Horizon | 13-kraken-logo-monument | `/boards/kraken/props/13-kraken-logo-monument.glb` | 1505.5 | 23.0 | -3.3 | -1.36 | ON_ROAD, SUNK |
| Horizon | 09-treasure-chest | `/boards/kraken/props/09-treasure-chest.glb` | 1580.5 | -20.9 | -5.0 | -0.15 | ON_ROAD |
| Io | 07-laser-beam-crossing | `/boards/saylor/props/07-laser-beam-crossing.glb` | 1751.8 | 0.0 | -13.0 | -0.41 | ON_ROAD |
| Station | fuel_tank | `/tracks/station/decor/fuel_tank.glb` | 177.0 | -4.5 | -14.1 | 0.00 | ON_ROAD |
| Horizon | kraken-city-m086 | `/boards/kraken/city/kraken-city-m086.glb` | 1565.5 | 29.1 | -16.0 | -6.60 | ON_ROAD, SUNK |
| Horizon | kraken-city-m026 | `/boards/kraken/city/kraken-city-m026.glb` | 455.8 | 47.3 | 7.6 | 19.22 | FLOATING |
| Horizon | kraken-city-m025 | `/boards/kraken/city/kraken-city-m025.glb` | 428.9 | 43.2 | 7.1 | 18.83 | FLOATING |
| Ceres | ceres-city-m008 | `/boards/ceres/city/ceres-city-m008.glb` | 156.0 | 50.3 | 2.9 | 16.73 | FLOATING |
| Horizon | kraken-city-m089 | `/boards/kraken/city/kraken-city-m089.glb` | 1736.4 | -44.5 | 7.5 | -12.80 | SUNK |
| Horizon | kraken-city-m027 | `/boards/kraken/city/kraken-city-m027.glb` | 443.8 | -32.8 | 5.5 | 12.70 | FLOATING |
| Ceres | ceres-city-m009 | `/boards/ceres/city/ceres-city-m009.glb` | 162.0 | 32.6 | 2.9 | 12.47 | FLOATING |
| Ceres | ceres-city-m000 | `/boards/ceres/city/ceres-city-m000.glb` | 66.0 | 43.9 | 1.8 | 11.95 | FLOATING |
| Ceres | ceres-city-m086 | `/boards/ceres/city/ceres-city-m086.glb` | 1367.9 | 45.6 | 6.0 | -11.68 | SUNK |
| Horizon | kraken-city-m028 | `/boards/kraken/city/kraken-city-m028.glb` | 467.8 | -47.5 | 1.7 | 11.64 | FLOATING |
| Horizon | kraken-city-m091 | `/boards/kraken/city/kraken-city-m091.glb` | 1772.4 | -46.1 | 6.7 | -11.26 | SUNK |
| Horizon | kraken-city-m049 | `/boards/kraken/city/kraken-city-m049.glb` | 833.7 | -34.7 | 1.8 | 11.02 | FLOATING |
| Horizon | kraken-city-m054 | `/boards/kraken/city/kraken-city-m054.glb` | 893.7 | -39.0 | 8.9 | 10.38 | FLOATING |
| Horizon | kraken-city-m092 | `/boards/kraken/city/kraken-city-m092.glb` | 1790.4 | 45.8 | 4.2 | -10.38 | SUNK |
| Horizon | kraken-city-m047 | `/boards/kraken/city/kraken-city-m047.glb` | 797.7 | -36.7 | 2.0 | 10.08 | FLOATING |
| Horizon | kraken-city-m051 | `/boards/kraken/city/kraken-city-m051.glb` | 860.7 | -29.3 | 2.9 | 9.90 | FLOATING |
| Saturn | cryptocom-city-m082 | `/boards/cryptocom/city/cryptocom-city-m082.glb` | 2197.6 | -47.9 | -9.9 | 9.52 | FLOATING |
| Ceres | ceres-city-m084 | `/boards/ceres/city/ceres-city-m084.glb` | 1346.9 | 45.3 | 2.1 | -9.51 | SUNK |
| Horizon | kraken-city-m056 | `/boards/kraken/city/kraken-city-m056.glb` | 923.7 | -36.1 | 5.5 | 9.42 | FLOATING |
| Horizon | kraken-city-m040 | `/boards/kraken/city/kraken-city-m040.glb` | 674.8 | -49.1 | 1.0 | 9.14 | FLOATING |
| Horizon | orbit_obelisk | `/tracks/horizon/decor/orbit_obelisk.glb` | 1772.4 | 21.0 | 4.5 | -8.75 | SUNK |
| Saturn | cryptocom-city-m056 | `/boards/cryptocom/city/cryptocom-city-m056.glb` | 1753.9 | 47.5 | 5.5 | -6.92 | SUNK |
| Saturn | cryptocom-city-m062 | `/boards/cryptocom/city/cryptocom-city-m062.glb` | 1834.9 | -48.2 | -4.7 | 6.90 | FLOATING |
| Ceres | ceres-city-m082 | `/boards/ceres/city/ceres-city-m082.glb` | 1316.9 | 44.9 | -5.6 | -6.54 | SUNK |
| Saturn | cryptocom-city-m003 | `/boards/cryptocom/city/cryptocom-city-m003.glb` | 92.9 | 40.2 | 3.6 | -6.53 | SUNK |
| Saturn | cryptocom-city-m001 | `/boards/cryptocom/city/cryptocom-city-m001.glb` | 72.0 | 45.3 | 4.2 | -6.35 | SUNK |
| Horizon | start_landmark | `/tracks/horizon/decor/start_landmark.glb` | 6.0 | -43.0 | 0.5 | 6.26 | FLOATING |
| Saturn | cryptocom-city-m006 | `/boards/cryptocom/city/cryptocom-city-m006.glb` | 113.9 | 38.8 | 1.9 | -5.61 | SUNK |
| Saturn | cryptocom-city-m083 | `/boards/cryptocom/city/cryptocom-city-m083.glb` | 2206.6 | -43.4 | -7.6 | 5.47 | FLOATING |
| Io | saylor-city-m060 | `/boards/saylor/city/saylor-city-m060.glb` | 1499.8 | -52.2 | -5.3 | -5.43 | SUNK |
| Vesta | vesta-city-m107 | `/boards/vesta/city/vesta-city-m107.glb` | 1552.7 | 43.0 | -3.0 | -5.34 | SUNK |
| Horizon | kraken-city-m068 | `/boards/kraken/city/kraken-city-m068.glb` | 1250.6 | -39.3 | 1.3 | 4.66 | FLOATING |
| Saturn | cryptocom-city-m042 | `/boards/cryptocom/city/cryptocom-city-m042.glb` | 545.7 | -43.8 | 1.5 | 4.24 | FLOATING |
| Horizon | kraken-city-m075 | `/boards/kraken/city/kraken-city-m075.glb` | 1403.5 | -38.8 | 1.6 | 4.05 | FLOATING |

(7 more in the per-course lists below.)

## Flagged issues

### Station (11)

| Object | File | Kind | Along (m) | Offset (m) | Edge (m) | Ground gap (m) | Issues |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| fuel_tank | `/tracks/station/decor/fuel_tank.glb` | decor | 177.0 | -4.5 | -14.1 | 0.00 | ON_ROAD |
| elon-city-m011 | `/boards/elon/city/elon-city-m011.glb` | city | 347.9 | 44.9 | -2.6 | -0.95 | ON_ROAD |
| elon-city-m043 | `/boards/elon/city/elon-city-m043.glb` | city | 1478.6 | 41.7 | -3.7 | -1.39 | ON_ROAD |
| elon-city-m033 | `/boards/elon/city/elon-city-m033.glb` | city | 1337.7 | 38.1 | -2.9 | -1.56 | ON_ROAD |
| elon-city-m030 | `/boards/elon/city/elon-city-m030.glb` | city | 1325.7 | -31.3 | -3.3 | -1.51 | ON_ROAD |
| elon-city-m031 | `/boards/elon/city/elon-city-m031.glb` | city | 1316.7 | 41.6 | -2.1 | -1.78 | ON_ROAD |
| elon-city-m022 | `/boards/elon/city/elon-city-m022.glb` | city | 1115.7 | -30.1 | 8.5 | 2.32 | FLOATING |
| 10-orbital-roadster | `/boards/elon/props/10-orbital-roadster.glb` | prop | 177.0 | 22.6 | 0.6 | -0.97 | SUNK |
| 01-starship-orbital-dock | `/boards/elon/props/01-starship-orbital-dock.glb` | prop | 192.0 | 24.1 | 2.3 | -1.28 | SUNK |

Start-zone arch legs (expected, planted in the road): `start_landmark` at 3.0 m, `startFinishGate` at 0.0 m.

### Io (29)

| Object | File | Kind | Along (m) | Offset (m) | Edge (m) | Ground gap (m) | Issues |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| 07-laser-beam-crossing | `/boards/saylor/props/07-laser-beam-crossing.glb` | prop | 1751.8 | 0.0 | -13.0 | -0.41 | ON_ROAD |
| saylor-city-m015 | `/boards/saylor/city/saylor-city-m015.glb` | city | 518.9 | 51.8 | -4.0 | -0.41 | ON_ROAD |
| saylor-city-m018 | `/boards/saylor/city/saylor-city-m018.glb` | city | 569.9 | 40.9 | -6.4 | -4.63 | ON_ROAD, SUNK |
| saylor-city-m063 | `/boards/saylor/city/saylor-city-m063.glb` | city | 1559.8 | -35.7 | -3.2 | -1.06 | ON_ROAD |
| saylor-city-m064 | `/boards/saylor/city/saylor-city-m064.glb` | city | 1559.8 | 28.7 | -3.2 | -1.72 | ON_ROAD |
| saylor-city-m016 | `/boards/saylor/city/saylor-city-m016.glb` | city | 587.9 | -49.5 | -3.9 | -0.32 | ON_ROAD |
| saylor-city-m019 | `/boards/saylor/city/saylor-city-m019.glb` | city | 626.9 | 42.2 | -3.2 | -1.65 | ON_ROAD |
| barrier_segment | `/tracks/io/decor/barrier_segment_4m.glb` | barrier | 824.9 | -20.4 | -3.1 | -0.80 | ON_ROAD |
| cinder_cone | `/tracks/io/decor/cinder_cone.glb` | decor | 1517.8 | 24.2 | 4.6 | 0.37 | FLOATING |
| 11-volcanic-plume | `/boards/saylor/props/11-volcanic-plume.glb` | prop | 1850.8 | 60.9 | 20.6 | -0.81 | SUNK |
| 02-laser-eye-beacon-tower | `/boards/saylor/props/02-laser-eye-beacon-tower.glb` | prop | 1751.8 | 53.0 | 36.2 | -0.53 | SUNK |
| 04-mining-rig-farm | `/boards/saylor/props/04-mining-rig-farm.glb` | prop | 1742.8 | 61.7 | 43.3 | -0.85 | SUNK |
| 12-saylor-bitcoin-monument | `/boards/saylor/props/12-saylor-bitcoin-monument.glb` | prop | 1742.8 | 52.7 | 34.6 | -0.86 | SUNK |
| 05-lava-forged-coin-stacks | `/boards/saylor/props/05-lava-forged-coin-stacks.glb` | prop | 1736.8 | 61.9 | 40.4 | -1.00 | SUNK |
| 08-fortress-wall | `/boards/saylor/props/08-fortress-wall.glb` | prop | 1736.8 | 49.6 | 26.1 | -1.18 | SUNK |
| 01-coin-in-lava | `/boards/saylor/props/01-coin-in-lava.glb` | prop | 1727.8 | 61.4 | 35.3 | -1.17 | SUNK, OVERLAP w/ 09-hash-glyph-obsidian-pillars (1.6m²) |
| 09-hash-glyph-obsidian-pillars | `/boards/saylor/props/09-hash-glyph-obsidian-pillars.glb` | prop | 1727.8 | 61.1 | 37.5 | -1.81 | SUNK, OVERLAP w/ 01-coin-in-lava (1.6m²) |
| 10-diamond-hands-statue | `/boards/saylor/props/10-diamond-hands-statue.glb` | prop | 1718.8 | 59.6 | 40.7 | -1.05 | SUNK |
| saylor-city-m062 | `/boards/saylor/city/saylor-city-m062.glb` | city | 1511.8 | -52.3 | -3.0 | -3.50 | SUNK |
| saylor-city-m061 | `/boards/saylor/city/saylor-city-m061.glb` | city | 1508.8 | -26.8 | -0.8 | -4.41 | SUNK |
| saylor-city-m060 | `/boards/saylor/city/saylor-city-m060.glb` | city | 1499.8 | -52.2 | -5.3 | -5.43 | SUNK |
| saylor-city-m059 | `/boards/saylor/city/saylor-city-m059.glb` | city | 1478.8 | -42.4 | -10.1 | -4.12 | SUNK |
| saylor-city-m045 | `/boards/saylor/city/saylor-city-m045.glb` | city | 1268.9 | 42.0 | -8.3 | -3.62 | SUNK |
| saylor-city-m036 | `/boards/saylor/city/saylor-city-m036.glb` | city | 1160.9 | 39.3 | 4.0 | -3.86 | SUNK |
| saylor-city-m029 | `/boards/saylor/city/saylor-city-m029.glb` | city | 1040.9 | -45.3 | 0.8 | -4.00 | SUNK |
| saylor-city-m032 | `/boards/saylor/city/saylor-city-m032.glb` | city | 1091.9 | -46.4 | 6.0 | -3.32 | SUNK |
| saylor-city-m031 | `/boards/saylor/city/saylor-city-m031.glb` | city | 1079.9 | -37.5 | 0.5 | -3.67 | SUNK |
| saylor-city-m030 | `/boards/saylor/city/saylor-city-m030.glb` | city | 1061.9 | -42.6 | -3.1 | -4.77 | SUNK |

Start-zone arch legs (expected, planted in the road): `startFinishGate` at 0.0 m.

### Europa (12)

| Object | File | Kind | Along (m) | Offset (m) | Edge (m) | Ground gap (m) | Issues |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| coinbase-city-m067 | `/boards/coinbase/city/coinbase-city-m067.glb` | city | 1801.9 | 39.2 | -3.0 | -3.33 | ON_ROAD, SUNK |
| coinbase-city-m058 | `/boards/coinbase/city/coinbase-city-m058.glb` | city | 1526.0 | -50.4 | -4.2 | -1.40 | ON_ROAD |
| 02-ice-encased-coins | `/boards/coinbase/props/02-ice-encased-coins.glb` | prop | 476.7 | -43.5 | 25.5 | 1.02 | FLOATING |
| 03-circular-vault-portal | `/boards/coinbase/props/03-circular-vault-portal.glb` | prop | 476.7 | -55.4 | 36.8 | 1.03 | FLOATING |
| 06-shield-ice-wall | `/boards/coinbase/props/06-shield-ice-wall.glb` | prop | 518.7 | -61.6 | 43.2 | 0.68 | FLOATING |
| 10-satellite-uplink-dish | `/boards/coinbase/props/10-satellite-uplink-dish.glb` | prop | 527.7 | -55.1 | 30.6 | 0.89 | FLOATING |
| coinbase-city-m062 | `/boards/coinbase/city/coinbase-city-m062.glb` | city | 1607.0 | 28.0 | -4.2 | -3.74 | SUNK |
| coinbase-city-m057 | `/boards/coinbase/city/coinbase-city-m057.glb` | city | 1466.1 | 43.9 | -2.6 | -4.80 | SUNK |
| coinbase-city-m054 | `/boards/coinbase/city/coinbase-city-m054.glb` | city | 1370.1 | -45.7 | 1.3 | -3.40 | SUNK |
| coinbase-city-m033 | `/boards/coinbase/city/coinbase-city-m033.glb` | city | 977.4 | -44.9 | 3.5 | -4.05 | SUNK |
| coinbase-city-m037 | `/boards/coinbase/city/coinbase-city-m037.glb` | city | 1010.4 | 53.9 | 1.5 | -3.40 | SUNK |

Start-zone arch legs (expected, planted in the road): `startFinishGate` at 0.0 m.

### Tranquility (22)

| Object | File | Kind | Along (m) | Offset (m) | Edge (m) | Ground gap (m) | Issues |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| cz-city-m053 | `/boards/cz/city/cz-city-m053.glb` | city | 1908.9 | 67.5 | -6.6 | -2.23 | ON_ROAD |
| cz-city-m056 | `/boards/cz/city/cz-city-m056.glb` | city | 1875.9 | -38.6 | -3.0 | -1.66 | ON_ROAD |
| cz-city-m003 | `/boards/cz/city/cz-city-m003.glb` | city | 212.8 | -37.3 | -5.0 | -2.31 | ON_ROAD |
| cz-city-m048 | `/boards/cz/city/cz-city-m048.glb` | city | 1672.2 | -75.6 | -8.1 | -2.51 | ON_ROAD |
| cz-city-m035 | `/boards/cz/city/cz-city-m035.glb` | city | 1336.5 | -67.4 | -3.9 | -2.56 | ON_ROAD |
| cz-city-m026 | `/boards/cz/city/cz-city-m026.glb` | city | 1018.9 | -40.2 | -7.0 | -2.48 | ON_ROAD |
| 08-diamond-crystal-pillars | `/boards/cz/props/08-diamond-crystal-pillars.glb` | prop | 1846.0 | -60.3 | 34.1 | 0.49 | FLOATING |
| cz-city-m059 | `/boards/cz/city/cz-city-m059.glb` | city | 1944.9 | 28.5 | -6.6 | -3.37 | SUNK |
| cz-city-m058 | `/boards/cz/city/cz-city-m058.glb` | city | 1935.9 | 46.0 | -1.6 | -3.70 | SUNK |
| 07-gold-vault-door | `/boards/cz/props/07-gold-vault-door.glb` | prop | 1855.0 | -61.2 | 33.0 | -1.60 | SUNK |
| cz-city-m055 | `/boards/cz/city/cz-city-m055.glb` | city | 1846.0 | -36.4 | -4.6 | -3.05 | SUNK |
| 09-holo-ticker-pillars | `/boards/cz/props/09-holo-ticker-pillars.glb` | prop | 1846.0 | -22.0 | -3.7 | -1.83 | SUNK |
| cz-city-m052 | `/boards/cz/city/cz-city-m052.glb` | city | 1756.1 | 30.2 | -4.4 | -4.28 | SUNK |
| cz-city-m050 | `/boards/cz/city/cz-city-m050.glb` | city | 1738.1 | 27.5 | -2.6 | -3.67 | SUNK |
| cz-city-m049 | `/boards/cz/city/cz-city-m049.glb` | city | 1735.1 | 49.4 | 1.7 | -3.67 | SUNK |
| cz-city-m009 | `/boards/cz/city/cz-city-m009.glb` | city | 380.6 | 33.0 | -0.8 | -3.48 | SUNK |
| cz-city-m010 | `/boards/cz/city/cz-city-m010.glb` | city | 398.6 | 54.8 | -1.0 | -3.25 | SUNK |
| 12-gold-black-checker-plaza | `/boards/cz/props/12-gold-black-checker-plaza.glb` | prop | 416.5 | -49.3 | 14.2 | -0.82 | SUNK |
| cz-city-m024 | `/boards/cz/city/cz-city-m024.glb` | city | 803.1 | 42.4 | -1.8 | -4.11 | SUNK |
| cz-city-m027 | `/boards/cz/city/cz-city-m027.glb` | city | 935.0 | 49.0 | -1.7 | -3.99 | SUNK |
| cz-city-m028 | `/boards/cz/city/cz-city-m028.glb` | city | 941.0 | 43.9 | -8.5 | -3.19 | SUNK |

Start-zone arch legs (expected, planted in the road): `startFinishGate` at 0.0 m.

### Valles (2)

| Object | File | Kind | Along (m) | Offset (m) | Edge (m) | Ground gap (m) | Issues |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| 03-colony-domes | `/boards/dogelon/props/03-colony-domes.glb` | prop | 2158.0 | -29.6 | 7.3 | -0.60 | SUNK |

Start-zone arch legs (expected, planted in the road): `startFinishGate` at 0.0 m.

### Saturn (41)

| Object | File | Kind | Along (m) | Offset (m) | Edge (m) | Ground gap (m) | Issues |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| cryptocom-city-m084 | `/boards/cryptocom/city/cryptocom-city-m084.glb` | city | 2248.6 | 44.4 | -6.4 | -1.63 | ON_ROAD |
| cryptocom-city-m080 | `/boards/cryptocom/city/cryptocom-city-m080.glb` | city | 2176.7 | -27.8 | -2.4 | -2.92 | ON_ROAD |
| cryptocom-city-m079 | `/boards/cryptocom/city/cryptocom-city-m079.glb` | city | 2173.7 | -42.9 | -2.3 | -3.73 | ON_ROAD, SUNK |
| cryptocom-city-m078 | `/boards/cryptocom/city/cryptocom-city-m078.glb` | city | 2149.7 | 42.2 | -6.5 | -2.31 | ON_ROAD |
| cryptocom-city-m077 | `/boards/cryptocom/city/cryptocom-city-m077.glb` | city | 2131.7 | -43.8 | -3.7 | -2.20 | ON_ROAD |
| cryptocom-city-m075 | `/boards/cryptocom/city/cryptocom-city-m075.glb` | city | 2095.7 | -35.4 | -6.3 | -2.73 | ON_ROAD |
| cryptocom-city-m076 | `/boards/cryptocom/city/cryptocom-city-m076.glb` | city | 2092.7 | 46.9 | -3.3 | -0.24 | ON_ROAD |
| 03-shield-crest-arch | `/boards/cryptocom/props/03-shield-crest-arch.glb` | prop | 1969.8 | -25.7 | 0.0 | -2.10 | ON_ROAD, SUNK |
| cryptocom-city-m067 | `/boards/cryptocom/city/cryptocom-city-m067.glb` | city | 1951.8 | -35.8 | -7.6 | -1.32 | ON_ROAD |
| cryptocom-city-m086 | `/boards/cryptocom/city/cryptocom-city-m086.glb` | city | 2284.6 | -45.5 | 7.4 | 3.13 | FLOATING |
| 07-hex-light-gate | `/boards/cryptocom/props/07-hex-light-gate.glb` | prop | 2284.6 | -38.9 | 20.6 | 3.84 | FLOATING |
| 06-orbital-station | `/boards/cryptocom/props/06-orbital-station.glb` | prop | 2281.6 | -61.2 | 40.0 | 3.85 | FLOATING |
| cryptocom-city-m085 | `/boards/cryptocom/city/cryptocom-city-m085.glb` | city | 2248.6 | -43.8 | 0.0 | 3.48 | FLOATING |
| cryptocom-city-m083 | `/boards/cryptocom/city/cryptocom-city-m083.glb` | city | 2206.6 | -43.4 | -7.6 | 5.47 | FLOATING |
| cryptocom-city-m082 | `/boards/cryptocom/city/cryptocom-city-m082.glb` | city | 2197.6 | -47.9 | -9.9 | 9.52 | FLOATING |
| cryptocom-city-m032 | `/boards/cryptocom/city/cryptocom-city-m032.glb` | city | 452.7 | -31.7 | 2.4 | 3.26 | FLOATING |
| cryptocom-city-m035 | `/boards/cryptocom/city/cryptocom-city-m035.glb` | city | 470.7 | -43.1 | 4.5 | 3.40 | FLOATING |
| cryptocom-city-m037 | `/boards/cryptocom/city/cryptocom-city-m037.glb` | city | 488.7 | -42.5 | 5.3 | 1.22 | FLOATING |
| cryptocom-city-m038 | `/boards/cryptocom/city/cryptocom-city-m038.glb` | city | 503.7 | -45.0 | 5.3 | 1.14 | FLOATING |
| cryptocom-city-m042 | `/boards/cryptocom/city/cryptocom-city-m042.glb` | city | 545.7 | -43.8 | 1.5 | 4.24 | FLOATING |
| cryptocom-city-m043 | `/boards/cryptocom/city/cryptocom-city-m043.glb` | city | 569.6 | -40.0 | 2.3 | 3.79 | FLOATING |
| cryptocom-city-m062 | `/boards/cryptocom/city/cryptocom-city-m062.glb` | city | 1834.9 | -48.2 | -4.7 | 6.90 | FLOATING |
| cryptocom-city-m059 | `/boards/cryptocom/city/cryptocom-city-m059.glb` | city | 1816.9 | -49.1 | 5.0 | 1.02 | FLOATING |
| cryptocom-city-m001 | `/boards/cryptocom/city/cryptocom-city-m001.glb` | city | 72.0 | 45.3 | 4.2 | -6.35 | SUNK |
| cryptocom-city-m003 | `/boards/cryptocom/city/cryptocom-city-m003.glb` | city | 92.9 | 40.2 | 3.6 | -6.53 | SUNK |
| cryptocom-city-m006 | `/boards/cryptocom/city/cryptocom-city-m006.glb` | city | 113.9 | 38.8 | 1.9 | -5.61 | SUNK |
| 05-navy-arena-stadium | `/boards/cryptocom/props/05-navy-arena-stadium.glb` | prop | 2239.6 | -25.7 | 0.3 | -0.62 | SUNK |
| cryptocom-city-m081 | `/boards/cryptocom/city/cryptocom-city-m081.glb` | city | 2185.6 | -37.1 | -6.3 | -3.69 | SUNK |
| 04-ring-ice-shard-field | `/boards/cryptocom/props/04-ring-ice-shard-field.glb` | prop | 2161.7 | -25.4 | 1.2 | -0.55 | SUNK |
| 01-lion-crest-monument | `/boards/cryptocom/props/01-lion-crest-monument.glb` | prop | 2083.7 | 60.7 | 36.6 | -0.79 | SUNK |
| cryptocom-city-m074 | `/boards/cryptocom/city/cryptocom-city-m074.glb` | city | 2065.7 | 36.6 | -1.5 | -4.42 | SUNK |
| 11-cryptocom-shield-monument | `/boards/cryptocom/props/11-cryptocom-shield-monument.glb` | prop | 2056.7 | 36.5 | 3.9 | -3.46 | SUNK |
| 02-floating-metal-cards | `/boards/cryptocom/props/02-floating-metal-cards.glb` | prop | 2050.7 | 24.3 | -8.1 | -2.02 | SUNK |
| cryptocom-city-m072 | `/boards/cryptocom/city/cryptocom-city-m072.glb` | city | 2044.7 | 42.2 | -5.2 | -4.70 | SUNK |
| cryptocom-city-m040 | `/boards/cryptocom/city/cryptocom-city-m040.glb` | city | 518.7 | -47.4 | 3.1 | -4.14 | SUNK |
| cryptocom-city-m070 | `/boards/cryptocom/city/cryptocom-city-m070.glb` | city | 1996.8 | 41.2 | -8.8 | -3.86 | SUNK |
| cryptocom-city-m069 | `/boards/cryptocom/city/cryptocom-city-m069.glb` | city | 1990.8 | 48.4 | -11.5 | -3.35 | SUNK |
| cryptocom-city-m056 | `/boards/cryptocom/city/cryptocom-city-m056.glb` | city | 1753.9 | 47.5 | 5.5 | -6.92 | SUNK |
| cryptocom-city-m052 | `/boards/cryptocom/city/cryptocom-city-m052.glb` | city | 818.5 | 43.8 | 3.1 | -4.74 | SUNK |
| cryptocom-city-m054 | `/boards/cryptocom/city/cryptocom-city-m054.glb` | city | 845.5 | 44.9 | 7.3 | -4.34 | SUNK |

Start-zone arch legs (expected, planted in the road): `startFinishGate` at 0.0 m.

### Hyperlane (16)

| Object | File | Kind | Along (m) | Offset (m) | Edge (m) | Ground gap (m) | Issues |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| robinhood-city-m077 | `/boards/robinhood/city/robinhood-city-m077.glb` | city | 2455.3 | -42.6 | -2.3 | -0.51 | ON_ROAD |
| robinhood-city-m065 | `/boards/robinhood/city/robinhood-city-m065.glb` | city | 2116.5 | 31.6 | -2.2 | -2.81 | ON_ROAD |
| robinhood-city-m066 | `/boards/robinhood/city/robinhood-city-m066.glb` | city | 2098.5 | -46.6 | -4.8 | -1.87 | ON_ROAD |
| robinhood-city-m064 | `/boards/robinhood/city/robinhood-city-m064.glb` | city | 2083.5 | -42.2 | -4.0 | -1.63 | ON_ROAD |
| robinhood-city-m061 | `/boards/robinhood/city/robinhood-city-m061.glb` | city | 2056.5 | 30.1 | -3.9 | -2.05 | ON_ROAD |
| robinhood-city-m058 | `/boards/robinhood/city/robinhood-city-m058.glb` | city | 2005.6 | 31.4 | -3.1 | -1.80 | ON_ROAD |
| robinhood-city-m059 | `/boards/robinhood/city/robinhood-city-m059.glb` | city | 1996.6 | -43.8 | -6.8 | -1.63 | ON_ROAD |
| robinhood-city-m055 | `/boards/robinhood/city/robinhood-city-m055.glb` | city | 1960.6 | -46.4 | -3.0 | -1.11 | ON_ROAD |
| robinhood-city-m054 | `/boards/robinhood/city/robinhood-city-m054.glb` | city | 1954.6 | 29.7 | -2.5 | -1.78 | ON_ROAD |
| robinhood-city-m051 | `/boards/robinhood/city/robinhood-city-m051.glb` | city | 1900.6 | -42.1 | -5.4 | -1.91 | ON_ROAD |
| robinhood-city-m050 | `/boards/robinhood/city/robinhood-city-m050.glb` | city | 1888.7 | -46.0 | -6.2 | -1.35 | ON_ROAD |
| robinhood-city-m048 | `/boards/robinhood/city/robinhood-city-m048.glb` | city | 1852.7 | 31.4 | -6.7 | -0.84 | ON_ROAD |
| robinhood-city-m047 | `/boards/robinhood/city/robinhood-city-m047.glb` | city | 1849.7 | -40.5 | -3.0 | -2.61 | ON_ROAD |
| 01-giant-feather-sculpture | `/boards/robinhood/props/01-giant-feather-sculpture.glb` | prop | 2389.3 | 26.1 | 5.9 | -1.02 | SUNK |
| 08-hover-longbow-arch | `/boards/robinhood/props/08-hover-longbow-arch.glb` | prop | 2359.3 | -27.6 | 7.5 | -1.08 | SUNK |

Start-zone arch legs (expected, planted in the road): `startFinishGate` at 0.0 m.

### Horizon (46)

| Object | File | Kind | Along (m) | Offset (m) | Edge (m) | Ground gap (m) | Issues |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| kraken-city-m109 | `/boards/kraken/city/kraken-city-m109.glb` | city | 2084.3 | 48.9 | -2.1 | -0.05 | ON_ROAD |
| kraken-city-m105 | `/boards/kraken/city/kraken-city-m105.glb` | city | 2045.3 | 46.0 | -2.6 | -1.11 | ON_ROAD |
| kraken-city-m101 | `/boards/kraken/city/kraken-city-m101.glb` | city | 2042.3 | -30.7 | -3.1 | -1.15 | ON_ROAD |
| kraken-city-m104 | `/boards/kraken/city/kraken-city-m104.glb` | city | 2036.3 | 28.8 | -5.0 | -2.83 | ON_ROAD |
| kraken-city-m083 | `/boards/kraken/city/kraken-city-m083.glb` | city | 1583.5 | -47.4 | -3.7 | -2.12 | ON_ROAD |
| 09-treasure-chest | `/boards/kraken/props/09-treasure-chest.glb` | prop | 1580.5 | -20.9 | -5.0 | -0.15 | ON_ROAD |
| kraken-city-m086 | `/boards/kraken/city/kraken-city-m086.glb` | city | 1565.5 | 29.1 | -16.0 | -6.60 | ON_ROAD, SUNK |
| kraken-city-m085 | `/boards/kraken/city/kraken-city-m085.glb` | city | 1535.5 | 29.3 | -4.3 | -2.33 | ON_ROAD |
| kraken-city-m082 | `/boards/kraken/city/kraken-city-m082.glb` | city | 1517.5 | 29.9 | -3.6 | -2.39 | ON_ROAD |
| 13-kraken-logo-monument | `/boards/kraken/props/13-kraken-logo-monument.glb` | prop | 1505.5 | 23.0 | -3.3 | -1.36 | ON_ROAD, SUNK |
| kraken-city-m081 | `/boards/kraken/city/kraken-city-m081.glb` | city | 1505.5 | 36.4 | -6.8 | -3.07 | ON_ROAD, SUNK |
| kraken-city-m080 | `/boards/kraken/city/kraken-city-m080.glb` | city | 1472.5 | -36.9 | -5.6 | -1.71 | ON_ROAD |
| kraken-city-m079 | `/boards/kraken/city/kraken-city-m079.glb` | city | 1463.5 | 33.3 | -6.0 | -3.15 | ON_ROAD, SUNK |
| start_landmark | `/tracks/horizon/decor/start_landmark.glb` | arch | 6.0 | -43.0 | 0.5 | 6.26 | FLOATING |
| kraken-city-m025 | `/boards/kraken/city/kraken-city-m025.glb` | city | 428.9 | 43.2 | 7.1 | 18.83 | FLOATING |
| kraken-city-m027 | `/boards/kraken/city/kraken-city-m027.glb` | city | 443.8 | -32.8 | 5.5 | 12.70 | FLOATING |
| kraken-city-m026 | `/boards/kraken/city/kraken-city-m026.glb` | city | 455.8 | 47.3 | 7.6 | 19.22 | FLOATING |
| kraken-city-m028 | `/boards/kraken/city/kraken-city-m028.glb` | city | 467.8 | -47.5 | 1.7 | 11.64 | FLOATING |
| kraken-city-m040 | `/boards/kraken/city/kraken-city-m040.glb` | city | 674.8 | -49.1 | 1.0 | 9.14 | FLOATING |
| kraken-city-m047 | `/boards/kraken/city/kraken-city-m047.glb` | city | 797.7 | -36.7 | 2.0 | 10.08 | FLOATING |
| 08-ink-cloud-nebula | `/boards/kraken/props/08-ink-cloud-nebula.glb` | prop | 797.7 | 39.2 | 4.5 | 0.39 | FLOATING |
| kraken-city-m049 | `/boards/kraken/city/kraken-city-m049.glb` | city | 833.7 | -34.7 | 1.8 | 11.02 | FLOATING |
| kraken-city-m051 | `/boards/kraken/city/kraken-city-m051.glb` | city | 860.7 | -29.3 | 2.9 | 9.90 | FLOATING |
| kraken-city-m054 | `/boards/kraken/city/kraken-city-m054.glb` | city | 893.7 | -39.0 | 8.9 | 10.38 | FLOATING |
| kraken-city-m056 | `/boards/kraken/city/kraken-city-m056.glb` | city | 923.7 | -36.1 | 5.5 | 9.42 | FLOATING |
| kraken-city-m075 | `/boards/kraken/city/kraken-city-m075.glb` | city | 1403.5 | -38.8 | 1.6 | 4.05 | FLOATING |
| kraken-city-m071 | `/boards/kraken/city/kraken-city-m071.glb` | city | 1331.5 | -41.8 | 1.1 | 2.50 | FLOATING |
| kraken-city-m068 | `/boards/kraken/city/kraken-city-m068.glb` | city | 1250.6 | -39.3 | 1.3 | 4.66 | FLOATING |
| kraken-city-m103 | `/boards/kraken/city/kraken-city-m103.glb` | city | 2006.3 | 41.8 | -7.5 | -4.38 | SUNK |
| kraken-city-m102 | `/boards/kraken/city/kraken-city-m102.glb` | city | 1994.3 | 30.7 | 3.4 | -3.58 | SUNK |
| kraken-city-m092 | `/boards/kraken/city/kraken-city-m092.glb` | city | 1790.4 | 45.8 | 4.2 | -10.38 | SUNK |
| kraken-city-m044 | `/boards/kraken/city/kraken-city-m044.glb` | city | 716.8 | 45.9 | 3.6 | -3.36 | SUNK |
| orbit_obelisk | `/tracks/horizon/decor/orbit_obelisk.glb` | decor | 1772.4 | 21.0 | 4.5 | -8.75 | SUNK |
| kraken-city-m091 | `/boards/kraken/city/kraken-city-m091.glb` | city | 1772.4 | -46.1 | 6.7 | -11.26 | SUNK |
| kraken-city-m089 | `/boards/kraken/city/kraken-city-m089.glb` | city | 1736.4 | -44.5 | 7.5 | -12.80 | SUNK |
| 03-sunken-ship-hull | `/boards/kraken/props/03-sunken-ship-hull.glb` | prop | 821.7 | 26.1 | 7.7 | -0.56 | SUNK |
| kraken-city-m088 | `/boards/kraken/city/kraken-city-m088.glb` | city | 1616.4 | -28.5 | -10.5 | -3.86 | SUNK |
| kraken-city-m087 | `/boards/kraken/city/kraken-city-m087.glb` | city | 1607.4 | -32.4 | -16.1 | -4.67 | SUNK |
| kraken-city-m059 | `/boards/kraken/city/kraken-city-m059.glb` | city | 965.7 | 60.6 | 39.4 | -3.25 | SUNK |
| 02-kraken-eye-orb | `/boards/kraken/props/02-kraken-eye-orb.glb` | prop | 1508.5 | 30.0 | 7.4 | -1.91 | SUNK |
| 07-anchor-chain-debris | `/boards/kraken/props/07-anchor-chain-debris.glb` | prop | 1097.6 | 25.5 | 11.1 | -0.65 | SUNK |
| kraken-city-m073 | `/boards/kraken/city/kraken-city-m073.glb` | city | 1343.5 | 43.5 | 7.5 | -4.54 | SUNK |
| kraken-city-m072 | `/boards/kraken/city/kraken-city-m072.glb` | city | 1295.6 | 45.2 | 2.7 | -3.34 | SUNK |
| kraken-city-m070 | `/boards/kraken/city/kraken-city-m070.glb` | city | 1274.6 | 51.0 | 3.0 | -3.09 | SUNK |
| kraken-city-m067 | `/boards/kraken/city/kraken-city-m067.glb` | city | 1244.6 | 42.2 | 2.0 | -3.58 | SUNK |

Start-zone arch legs (expected, planted in the road): `startFinishGate` at 0.0 m.

### Starbridge (4)

| Object | File | Kind | Along (m) | Offset (m) | Edge (m) | Ground gap (m) | Issues |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| 01-eth-octahedron-crystal | `/boards/vitalik/props/01-eth-octahedron-crystal.glb` | prop | 2447.5 | 27.5 | 6.6 | -0.54 | SUNK |
| 05-merge-ring-gate | `/boards/vitalik/props/05-merge-ring-gate.glb` | prop | 2156.6 | -30.9 | 12.5 | -0.54 | SUNK |

Start-zone arch legs (expected, planted in the road): `start_landmark` at 2495.5 m, `startFinishGate` at 0.0 m.

### Ceres (19)

| Object | File | Kind | Along (m) | Offset (m) | Edge (m) | Ground gap (m) | Issues |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| ceres-city-m113 | `/boards/ceres/city/ceres-city-m113.glb` | city | 1907.8 | -48.0 | -4.1 | -2.19 | ON_ROAD |
| ceres-city-m102 | `/boards/ceres/city/ceres-city-m102.glb` | city | 1592.8 | -36.4 | -2.8 | -3.49 | ON_ROAD, SUNK |
| ceres-city-m000 | `/boards/ceres/city/ceres-city-m000.glb` | city | 66.0 | 43.9 | 1.8 | 11.95 | FLOATING |
| ceres-city-m008 | `/boards/ceres/city/ceres-city-m008.glb` | city | 156.0 | 50.3 | 2.9 | 16.73 | FLOATING |
| ceres-city-m009 | `/boards/ceres/city/ceres-city-m009.glb` | city | 162.0 | 32.6 | 2.9 | 12.47 | FLOATING |
| ceres-city-m022 | `/boards/ceres/city/ceres-city-m022.glb` | city | 306.0 | -32.9 | 1.5 | 2.45 | FLOATING |
| ceres-city-m114 | `/boards/ceres/city/ceres-city-m114.glb` | city | 1838.8 | 44.0 | -1.0 | 2.59 | FLOATING |
| ceres-city-m112 | `/boards/ceres/city/ceres-city-m112.glb` | city | 1835.8 | 50.3 | 7.1 | 1.92 | FLOATING |
| ceres-city-m041 | `/boards/ceres/city/ceres-city-m041.glb` | city | 683.9 | 44.5 | 6.1 | 1.35 | FLOATING |
| 02-shield-dome-generator | `/boards/ceres/props/02-shield-dome-generator.glb` | prop | 1604.8 | -60.2 | 35.1 | 0.70 | FLOATING, OVERLAP w/ 03-smoking-meteor (5.6m²) |
| 09-tracking-laser | `/boards/ceres/props/09-tracking-laser.glb` | prop | 1595.8 | -55.6 | 31.6 | -1.23 | SUNK |
| 08-blast-bunker | `/boards/ceres/props/08-blast-bunker.glb` | prop | 1508.8 | -61.0 | 31.6 | -0.58 | SUNK |
| 06-phased-radar-array | `/boards/ceres/props/06-phased-radar-array.glb` | prop | 863.9 | -61.8 | 44.3 | -0.66 | SUNK |
| ceres-city-m086 | `/boards/ceres/city/ceres-city-m086.glb` | city | 1367.9 | 45.6 | 6.0 | -11.68 | SUNK |
| ceres-city-m084 | `/boards/ceres/city/ceres-city-m084.glb` | city | 1346.9 | 45.3 | 2.1 | -9.51 | SUNK |
| ceres-city-m082 | `/boards/ceres/city/ceres-city-m082.glb` | city | 1316.9 | 44.9 | -5.6 | -6.54 | SUNK |
| ceres-city-m080 | `/boards/ceres/city/ceres-city-m080.glb` | city | 1292.9 | -29.9 | 0.7 | -3.15 | SUNK |
| 03-smoking-meteor | `/boards/ceres/props/03-smoking-meteor.glb` | prop | 1604.8 | -51.2 | 26.1 | -0.08 | OVERLAP w/ 02-shield-dome-generator (5.6m²) |

Start-zone arch legs (expected, planted in the road): `startFinishGate` at 0.0 m.

### Comet (8)

| Object | File | Kind | Along (m) | Offset (m) | Edge (m) | Ground gap (m) | Issues |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| comet-city-m094 | `/boards/comet/city/comet-city-m094.glb` | city | 2234.3 | -46.2 | -2.5 | -1.30 | ON_ROAD |
| comet-city-m093 | `/boards/comet/city/comet-city-m093.glb` | city | 2231.3 | 40.7 | -3.7 | -1.23 | ON_ROAD |
| comet-city-m092 | `/boards/comet/city/comet-city-m092.glb` | city | 2210.3 | -42.0 | -3.9 | -0.81 | ON_ROAD |
| comet-city-m090 | `/boards/comet/city/comet-city-m090.glb` | city | 2189.3 | -42.5 | -3.9 | -0.76 | ON_ROAD |
| comet-city-m091 | `/boards/comet/city/comet-city-m091.glb` | city | 2186.3 | 41.2 | -2.6 | -1.53 | ON_ROAD |
| comet-city-m089 | `/boards/comet/city/comet-city-m089.glb` | city | 2165.3 | -41.6 | -2.1 | -0.98 | ON_ROAD |
| 10-dual-lobe-nucleus | `/boards/comet/props/10-dual-lobe-nucleus.glb` | prop | 275.9 | 53.9 | 32.5 | -0.63 | SUNK |

Start-zone arch legs (expected, planted in the road): `startFinishGate` at 0.0 m.

### Vesta (14)

| Object | File | Kind | Along (m) | Offset (m) | Edge (m) | Ground gap (m) | Issues |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| vesta-city-m008 | `/boards/vesta/city/vesta-city-m008.glb` | city | 275.8 | -48.1 | -3.2 | -2.34 | ON_ROAD |
| vesta-city-m118 | `/boards/vesta/city/vesta-city-m118.glb` | city | 1678.6 | -46.8 | -4.3 | -2.87 | ON_ROAD |
| vesta-city-m077 | `/boards/vesta/city/vesta-city-m077.glb` | city | 1202.0 | -48.3 | -2.6 | -1.93 | ON_ROAD |
| vesta-city-m004 | `/boards/vesta/city/vesta-city-m004.glb` | city | 182.9 | -47.7 | 2.2 | -3.16 | SUNK |
| vesta-city-m007 | `/boards/vesta/city/vesta-city-m007.glb` | city | 230.8 | 41.0 | 2.2 | -3.22 | SUNK |
| vesta-city-m120 | `/boards/vesta/city/vesta-city-m120.glb` | city | 1711.6 | -38.8 | -4.9 | -4.90 | SUNK |
| vesta-city-m119 | `/boards/vesta/city/vesta-city-m119.glb` | city | 1690.6 | -31.2 | -4.3 | -4.21 | SUNK |
| vesta-city-m023 | `/boards/vesta/city/vesta-city-m023.glb` | city | 473.6 | 43.1 | -4.1 | -4.60 | SUNK |
| vesta-city-m108 | `/boards/vesta/city/vesta-city-m108.glb` | city | 1573.7 | 30.8 | -2.7 | -4.11 | SUNK |
| vesta-city-m107 | `/boards/vesta/city/vesta-city-m107.glb` | city | 1552.7 | 43.0 | -3.0 | -5.34 | SUNK |
| vesta-city-m038 | `/boards/vesta/city/vesta-city-m038.glb` | city | 683.4 | -43.3 | -4.7 | -4.79 | SUNK |
| vesta-city-m049 | `/boards/vesta/city/vesta-city-m049.glb` | city | 812.3 | 42.0 | 0.0 | -3.61 | SUNK |
| vesta-city-m060 | `/boards/vesta/city/vesta-city-m060.glb` | city | 992.2 | 36.6 | -4.5 | -4.51 | SUNK |

Start-zone arch legs (expected, planted in the road): `startFinishGate` at 0.0 m.

## Notes

- `Along` is metres from the start line along the centreline (0–lap). `Offset` is signed lateral metres (+ right of travel). `Edge` is how far the closest footprint sample sits outside the asphalt+shoulder (negative = inside). `Ground gap` is bbox base minus local terrain.
- The start gantry (`startFinishGate`) signs clear ~10 m; no low banners were found. Pack `start_landmark` legs in the start zone are listed separately as expected.
- Hidden pieces the game already pulled or hid in the start zone still appear, with `visible: false` in the JSON. The game's own start-zone move log is in each course file as `startMoves`.
- Track decor GLBs (`/tracks/<theme>/decor/`, including `barrier_segment_4m.glb` and `start_landmark.glb`) were not in the Nov 13 source zip; they were symlinked from `/workspace/grok-handoff-r4/tracks` for this audit. Starbridge's `start_landmark.glb` came from that tree's `decor/_full/old/` (the live decor folder has `start_stand.glb` / `start_wall.glb` instead).
- Mild city foundation burial (0.5–3 m) and city AABB shoulder nicks under 2 m are recorded in the raw dumps but not flagged.

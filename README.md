# Dogelon Mission Control

Live $ELON trades fly as rockets between Earth and Mars on the big board. Below it is a flight controller's desk. Press **Explore** or tap any world to go there.

- **35 worlds.** Look down from orbit, land, drive Dogelon's rover or fly his rocket. The Sun and the giant planets have no ground, so you fly through their clouds.
- **Find a place.** Search official place names on 27 worlds.
- **Routes.** Pick two places and choose walk, rover or rocket hop. Routes follow the ground and avoid steep slopes. Press **Ride it** to travel one.
- **Stars.** Fly among 10,188 real stars.

## Run it

    npm install
    npm run dev          # full app, with its own trade server
    npm run dev:site     # the version with no server
    npm run build:site   # plain files for any web host, in dist-site

The full app reads `ETHERSCAN_KEY` and `RADAR_PASSWORD` from a `.env` file, which is not in this repository. The version with no server needs no keys: it asks public price sources directly.

## Links

Add a world to the end of the address: `#mars`, `#moon`, `#titan`, `#stars`, `#worlds`, or a place such as `#mars/Olympus%20Mons`.

## What is real

Mars, Moon and Earth heights are measured from orbit. Mercury, Venus, Ceres, Pluto, Charon, Dione and Tethys heights are worked out from relief maps, so they are close but not exact. The other moons have real pictures and modelled hills. Ground finer than the measurements is modelled everywhere. See [CREDITS.md](CREDITS.md).

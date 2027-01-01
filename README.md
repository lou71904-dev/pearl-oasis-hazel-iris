# Dogelon Mission Control

Live $ELON trades fly as rockets between Earth and Mars on the big board. Below it is a flight controller's desk from 1977: a flip-number price, a lamp for every exchange, and an orange television with a TV guide for the shows, rocket launches, trades and burns. Press **Explore** or tap any world to go there.

- **35 worlds.** Look down from orbit, land, drive Dogelon's rover or fly his rocket. The Sun and the giant planets have no ground, so you fly through their clouds.
- **Find a place.** Search official place names on 27 worlds.
- **Routes.** Pick two places and choose walk, rover or Starship. Routes on the ground avoid steep slopes. Press **Board** to fly there as a passenger, with a window seat.
- **Towns.** Sixteen famous places on Earth have a small Dogelon town beside them, with people to talk to, traffic, and a launch board. On launch days the rocket leaves when the real one does.
- **Stars.** Fly among 10,188 real stars.

## The exchange names on the tape are not listings

The tape shows $ELON buys and sells as they happen, and the exchange name next to each one only says **where that trade took place**. It is not a listing announcement, a partnership or an endorsement, and no exchange has any part in this app.

- **Buy or sell** is which way the trade went. A buy flies from Earth to Mars, a sell flies back.
- **The name** (such as Gate, KuCoin, MEXC, Crypto.com or Uniswap) is the market the trade came from, read from that market's public price feed.
- **A lamp** on the desk means the app is receiving that market's feed right now. A dark lamp means no connection, not that the market stopped trading $ELON.
- **If a name is missing,** it only means the app does not read that market. The tape is not a full list of places that trade $ELON.

Check an exchange's own site before you trade there. Nothing here is financial advice.

## Run it

    npm install
    npm run dev          # full app, with its own trade server
    npm run dev:site     # the version with no server
    npm run build:site   # plain files for any web host, in dist-site

The full app reads `ETHERSCAN_KEY`, `RADAR_PASSWORD` and `BIRDEYE_API_KEY` from a `.env` file, which is not in this repository. The version with no server needs no keys: it asks public price sources directly.

## Links

Add a world to the end of the address: `#mars`, `#moon`, `#titan`, `#stars`, `#worlds`, or a place such as `#mars/Olympus%20Mons`.

## What is real

Mars, Moon and Earth heights are measured from orbit. Mercury, Venus, Ceres, Pluto, Charon, Dione and Tethys heights are worked out from relief maps, so they are close but not exact. The other moons have real pictures and modelled hills. Ground finer than the measurements is modelled everywhere. See [CREDITS.md](CREDITS.md).

The small first-look files for each world come from `tools/worlds/small.py`.

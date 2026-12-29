# Unity ship brief — Rocket Rally

Date: 2026-10-13
From: the web game. The procedural ships are a stand-in. They do not match the look. Please build the real meshes.

Do not match `docs/refs/ship-lock-a-dogelon.jpg`. That is the old egg rocket. The target is `docs/refs/ship-dogelon-target.jpg`: a Shiba in a helmet on a white rocket bike, seen from the chase camera.

## What to deliver

Nine GLBs, 1 unit = 1 metre, Y-up, no custom shaders.

| File | Rider | Body | Accent | Notes |
|---|---|---|---|---|
| `ship-dogelon.glb` | Shiba, tan ears, white helmet, red goggles, cream suit, red cape with a thin gold edge | Glossy white rocket bike | Red intake ring, gold pinstripe, **DOGELON** on the side | The hero. Build this first. |
| `ship-elon.glb` | Human, black suit, white helmet, dark visor | White | Black | **ELON** |
| `ship-saylor.glb` | Human, dark suit, dark helmet | Orange | Gold | **SAYLOR** |
| `ship-vitalik.glb` | Human, dark suit | Purple | Lilac | **VITALIK** |
| `ship-cz.glb` | Human, black suit, dark visor | Black | Yellow | **CZ** |
| `ship-armstrong.glb` | Human, blue suit, white helmet | White | Blue | **ARMSTRONG** |
| `ship-kraken.glb` | Human, purple suit, goggles | Purple | Pale lilac | **KRAKEN** |
| `ship-robinhood.glb` | Human, cream suit, white helmet, green goggles | White | Green, gold line | **ROBINHOOD** |
| `ship-crypto.glb` | Human, navy suit | Navy | Blue | **CRYPTO** |

Same bike for every racer. Only the rider, the paint, and the name change. Clean toy paint. No dirt, no scratches, no rust.

Real people stay stylized: full helmet and visor, no portrait likeness.

## How the mesh has to sit

The chase camera is 7 m behind the ship and 3.05 m up, 64° FOV, looking down the track. That rear three-quarter is the shot that has to read. Ears, helmet, cape, the name, and the two pipes have to be obvious from there.

- Nose / forward = **−Z**. Tail = **+Z**. Up = **+Y**. Ship right = **+X**.
- Origin = the middle of the hull, not the ground, not the nose.
- Length, nose tip to the pipe mouths: **about 2.1 m**.
- Body width: **about 0.7 m**. The rider can stick out a little past that. Do not add wide wings.
- Height, belly to the ear tips: **about 1.1 m**.
- Belly at about **Y = −0.35**. The game lifts the hull 0.55 m off the road, so the belly then clears the asphalt by about 0.2 m.
- One connected mesh. The rider is in the seat, hands on the bars. Nothing floating.

## Exhaust empties

The game spawns the flames. Do not model fire, glow cards, or particles.

On every ship, add two empty objects at the **center of each pipe mouth**:

- Name them exactly `thrusterL` and `thrusterR`.
- Their forward axis is **+Z** (flame leaves out the back).
- Dogelon's pipes are a side-by-side pair, low on the tail, the way they are in the target picture. `thrusterL` is the ship's left pipe, `thrusterR` the right.
- Mouth radius about **0.12 m** on Dogelon, about **0.10 m** on the others.

We will parent the flames to those empties. If the empties are not on the mouths, the fire will miss the pipes.

## Limits

- Under **12k triangles** per ship. This runs in a phone browser.
- One material, Mesh Standard. Base color plus a metal/rough map is enough. No transparency except the visor.
- No lights, no cameras, no animation clips, no nested scale other than 1.
- Names on the hull are geometry or a texture, not a UI label.

## Done when

1. `ship-dogelon.glb` from the chase angle looks like the target picture, and it sits on the road instead of standing up.
2. The other eight are the same bike in their colors, readable at the same camera.
3. `thrusterL` / `thrusterR` sit in the pipe mouths and point +Z.
4. Drop the files in `public/glb/`. The loader already asks for `/glb/ship-<id>.glb`.

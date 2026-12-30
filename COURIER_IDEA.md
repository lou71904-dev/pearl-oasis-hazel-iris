# Courier — saved, not in the sky

Parked on purpose. Tour is the flight. This is the campaign to build later, not a mode that runs now.

The ship is the whole game. One sol is one flight. The story waits if you leave. Thirty years is about 10,950 sols in the save, not 10,950 scripts. A missed real-world day does not skip a chapter and does not invent a choice.

## Loop

1. Mission Control names one body, one cargo, and the two docks.
2. You fly there yourself. No autopilot.
3. You scoop the crate.
4. You stop in a ring.
   - **Earth** researches. Marks on the ship. Next region. A hull.
   - **Mars** builds. Relays, yard, colony HP. The defense those relays fight is a later mode, not this flight.
5. One log line is stored. The next sol is allowed to quote it.

Landing is the choice. There is no confirm button after you dock.

## Save

```
sol, step
heat, reach, cycle
hulls, hauler
marsPad, relays
facts: { metal: 'lab' | 'yard', ice: 'lab' | 'yard' }
log: one line per sol
```

Local only. Key that was used while it was wired: `dogelon-courier-v1`.

## Year 1 (hand-written)

| Sol | Cargo | Earth | Mars |
|---|---|---|---|
| 1 | Luna dust | Reach 1. Only legal dock. | No pad. Refused. |
| 2 | Mercury regolith | Heat mark, even if the rock is cooked. | No pad. |
| 3 | Venus cloud | Cycle 1, only if heat is on. Otherwise refused. | No pad. |
| 4 | Colony seed, already in the hold | Refused. A colony does not go in a drawer. | First relay. Pad exists. |
| 5 | Ceres metal | Reach 2. Fact `metal = lab`. | Hauler plus a second relay. Fact `metal = yard`. |
| 6a | Europa ice, only if metal went to the yard | Year 1 closes with the lab ahead. | Year 1 closes with Hauler and two relays. |
| 6b | Second Ceres load, only if metal went to the lab | Refused. Already filed. | Hauler arrives late. Lab stays ahead on Reach. |

After sol 6 the year is filed. Later years are seasons of about 90 sols. Eight beats, then a close. Year 1 is the only fully written year.

## Facts a choice is allowed to write

Dock bias, a hurt world, a tool kept, a hull refused, a colony loss, a broken promise, the cargo’s name, who you flew for. If a choice does not write one of those, it is not a choice.

## Hulls

Courier from sol 1. Scorch after the inner season. Hauler when the yard finishes the seed. Deep when a Saturn season closes to Earth. Same controls. The rating on the hull is what changes.

## What not to do when this comes back

- Do not put it on the Play button. Play was removed.
- Do not auto-advance the tour under it.
- Do not write a paragraph for sol 8,000. Quote the fact and the cargo name.
- Do not expire a sol at midnight.

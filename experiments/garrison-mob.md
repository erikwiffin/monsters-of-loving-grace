# How the watch changes the race to 10 suspicion

## Current results after bounding the Inquisitor's reserves

The prior AI could keep selling for suspicion despite surplus cash or draw parts faster than it could use them. On the 240 `watch-check` starts below, the simulator stopped 37 games for Inquisitor money and five for Inquisitor parts. These were simulator cutoffs, not proof the games could never end.

The Inquisitor now avoids selling when it already has a sale's proceeds beyond planned expenses. It stops gathering parts once it holds enough for a full night of sales or experiments. It still takes an immediate undefended mob win. Neither the game rules nor the simulation limits changed in this follow-up.

| Same 240 deals | Before | Bounded reserves |
|---|---:|---:|
| Hoarding stops | 42 | 0 |
| Games with a four-action Inquisitor night | 42 | 33 |
| Unleasher wins per seat dealt | 18.9% | 19.3% |
| Inquisitor | 26.2% | 26.2% |
| Prometheus | 19.2% | 26.1% |
| Visionary | 4.1% | 8.3% |

All 240 games finished. Earlier runs counted truncated seats as dealt without wins, so changes in these percentages reflect both strategy and completion rates. For example, the earlier replay without hoarding limits already put Prometheus at 26.3%.

For a larger check, run `node bin/simulate.mjs --games 200 --players 4 --seed garrison` at each player count from three through six. These seeds overlap the earlier study. Of 800 starts, 798 finished. In three-player games `garrison-18` and `garrison-157`, an Unleasher held 26 parts. No Inquisitor triggered a stop. The Inquisitor had four risky actions in one night in 77 games. Neither batch produced invalid commands.

## Historical comparison before reserve limits

We ran 1,000 games at each player count from three through six in each of three stages. All seats used the standard heuristic. Each stage used the same seeds, from `garrison-0` through `garrison-999`. The same deals can diverge after the first new decision or die roll.

1. **Original** used commit `0578876` before any edits.
2. **Watch only** added the rule and a response to the new decision. The Inquisitor stands aside and the other roles try. Placement and publication strategies stayed unchanged.
3. **Adapted AI** also accounts for likely defenders, reserves Igors and parts for a high-suspicion night, and discourages the Inquisitor from publishing Control science.

Run the following for each version, substituting the player count and output path.

```sh
node bin/simulate.mjs --games 1000 --players 4 --seed garrison --policy heuristic --out /tmp/garrison-4.json
```

## Results

Counts cover 4,000 starts per column. The simulator stops games when a heuristic player holds more than 25 parts or Francs. Those games count toward means and seats dealt, and award no wins. Mob endings include collective defeats if the Inquisitor was undealt. An action night counts only positive night suspicion changes attributed to the Inquisitor, grouped by round. Each game counts once at its highest such total. The Inquisitor was dealt in 3,230 games per stage.

| Measure | Original | Watch only | Adapted AI |
|---|---:|---:|---:|
| Mob endings | 969 | 691 | 859 |
| Mobs dispersed | 0 | 326 | 634 |
| Collective defeats | 199 | 202 | 300 |
| Hoarding stops | 85 | 117 | 188 |
| Invalid commands | 0 | 0 | 0 |
| Mean rounds | 7.72 | 8.06 | 6.88 |
| Mean final suspicion | 6.84 | 6.51 | 7.54 |
| Resurrection attempts | 5148 | 5655 | 3670 |
| Stable Creatures | 2359 | 2611 | 1404 |
| Monsters subdued | 1839 | 2076 | 490 |
| Unleashings | 950 | 968 | 1776 |
| Garrison placements per game | 3.37 | 3.78 | 2.74 |
| Hire placements per game | 3.35 | 3.37 | 3.26 |
| Inquisitor wins per seat dealt | 29.7% | 21.3% | 26.4% |
| Prometheus wins per seat dealt | 19.2% | 21.6% | 9.8% |
| Visionary wins per seat dealt | 10.1% | 11.0% | 4.8% |
| Unleasher wins per seat dealt | 29.4% | 29.9% | 53.5% |
| Inquisitor games with a 3+ action night | 935 | 1026 | 1605 |
| Inquisitor games with a 4 action night | 93 | 112 | 569 |

## Inquisitor wins per seat dealt by player count

| Players | Original | Watch only | Adapted AI |
|---|---:|---:|---:|
| 3 | 40.3% | 31.4% | 38.7% |
| 4 | 26.6% | 17.4% | 21.8% |
| 5 | 26.6% | 18.8% | 27.4% |
| 6 | 26.1% | 18.4% | 19.1% |

## What changed at the table

In four-player game `garrison-10`, player 1 hired an Igor on each of the first two days. On night six the Inquisitor had four parts and three available Igors. They robbed graves, experimented and sold twice. Their four actions contributed four suspicion, with another player adding one along the way. An unleashing ultimately ended the game.

The watch alone reduced mob endings by 278. With the adapted policies, the Inquisitor recovered much of its lost win rate. It had four risky actions in one night in 17.6% of its games, up from 2.9%.

**Balance risk.** The Unleasher won 53.5% of its seats with the adapted policies. Across all resurrection records, Inquisitors tried to subdue monsters 964 times originally, 1,023 times with the watch rule alone and zero times with the adapted policies. Reserving Igors for the night leaves fewer defenders against monsters. The AI changes were tested together, so this result does not isolate any one scoring change.

For the next playtest, check whether an Inquisitor facing an imminent resurrection should keep one Igor on watch when the remaining workers cannot reach 10. Track the Unleasher and Visionary alongside the Inquisitor. The higher rate of hoarding stops (4.7% of starts) also makes these win rates conservative. These are bot outcomes, and human groups may coordinate their defence differently.

## Follow-up on AI counterplay

The measurements above describe the first implementation in `6a28043`. Commit `a8ccfd8` gave Prometheus and the Visionary a Garrison value of 10, a Control science multiplier of 2 and a Humanity science multiplier of 1.5. The Inquisitor and Unleasher keep their previous policies.

I selected the strategy with the smallest gap between the highest and lowest win rates per seat dealt. Each row uses the same 400 starts, 100 per player count, with seeds `garrison-0` through `garrison-99`. Every seat of the specified role uses the override.

| Policy | Unleasher | Inquisitor | Prometheus | Visionary | Hoarding stops |
|---|---:|---:|---:|---:|---:|
| First implementation | 54.2% | 25.5% | 9.0% | 2.9% | 27 |
| Inquisitor Garrison value 16 | 33.2% | 38.5% | 12.5% | 6.2% | 29 |
| Builders Garrison value 8 | 36.3% | 18.0% | 14.9% | 8.3% | 55 |
| **Builders Garrison and science (selected)** | **21.2%** | **24.5%** | **15.9%** | **10.0%** | **84** |
| Selected plus Inquisitor Garrison value 16 | 12.6% | 29.5% | 16.4% | 9.1% | 99 |

### Fresh seeds

Run `node bin/simulate.mjs --players 4 --games 60 --seed watch-check` for each player count from 3 through 6. The middle row changes only `garrisonValue` to 8 for both builders relative to the first implementation.

| Policy | Unleasher | Inquisitor | Prometheus | Visionary | Hoarding stops |
|---|---:|---:|---:|---:|---:|
| First implementation | 57.5% | 26.2% | 8.8% | 5.5% | 11 |
| Builders Garrison value 8 | 33.5% | 21.5% | 17.3% | 7.6% | 22 |
| Selected | 18.9% | 26.2% | 19.2% | 4.1% | 42 |

The selected policy narrowed the gap from 52.0 to 22.1 percentage points on fresh seeds. The Inquisitor had four risky actions in one night in 42 games, up from 27. The Visionary remains weak, and the watch may be especially strong at five players, where the Unleasher won only 4% of its seats in this small sample.

To check the effect of early stops, I replayed the same 240 starts with the new defaults. Raising the money limit to 100 Francs while retaining the parts limit left 12 stops and an Unleasher win rate of 19.3%. With both hoarding limits removed, 239 games finished. The four-player batch used a 40-round budget after the longer run stalled. One game reached that budget. The other player counts finished within 25 rounds. Win rates were 19.7% for the Unleasher, 26.2% for the Inquisitor, 26.3% for Prometheus and 6.2% for the Visionary. All fresh comparisons and replays had zero invalid commands.

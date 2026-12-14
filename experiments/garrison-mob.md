# How the watch changes the race to 10 suspicion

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

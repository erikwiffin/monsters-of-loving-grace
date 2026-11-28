# Balance experiments

Experimental configuration overrides and experiment scripts. Nothing here is a
default or a spec.

Run a candidate configuration (JSON overrides) with:

```
node bin/balance.mjs 400 base path/to/candidate.json
node bin/simulate.mjs --players 4 --config path/to/candidate.json
```

`bin/balance.mjs` plays every player count under `heuristic` and
`cautious,bold`, averages the two, and compares each objective's win rate and
the no-winner share against the fair share 1/(N+1).

Earlier experiments (a research catalogue candidate, tuned heuristic weights,
and their results) were measured under rules that no longer exist: publishing,
stacking published copies, discovery rolls, assembly and control attempts.
They are in the git history. Tuned weights would have to be searched again
(`bin/tune.mjs`) for the current heuristic.

## Baseline under the current rules

Standard heuristic and cautious/bold, 200 games per player count and policy
set (`node bin/balance.mjs 200 base`), win rate per player dealt the role:

| Players | Fair | Prometheus | Visionary | Inquisitor | Unleasher | No winner | Median rounds |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 3 | .25 | .07 | – | .23 | .47 | .02 | 12 |
| 4 | .20 | .10 | .03 | .04 | .71 | .08 | 8 |
| 5 | .17 | .06 | .01 | .02 | .64 | .06 | 8 |
| 6 | .14 | .03 | .02 | .00 | .82 | .02 | 7.5 |

About a fifth of games (329 of 1,600) stopped as hoarding, nearly all an
Inquisitor holding more than 25 parts from robbing graves.

The Unleasher dominates. In 150 five-player games, 89% of unleashed monsters
were the Unleasher's own: a body built for Vitality with harmful brains.
Rivals did garrison (about two Igors a round) and usually got two or three
tries, but a control roll is d20 against 20 without control science, 5% a
try. Lowering the control threshold is the obvious lever (150 games per
count and policy set):

| Control threshold | 3p unl | 4p unl | 5p unl | 6p unl | RMS from fair |
|---:|---:|---:|---:|---:|---:|
| 20 (default) | .47 | .71 | .64 | .82 | .261 |
| 15 | .31 | .47 | .41 | .58 | .170 |
| 12 | .26 | .34 | .25 | .41 | .123 |

Even at 12 the Visionary and the Inquisitor (at four or more players) rarely
win. The Inquisitor is held back by vespers: free, unlimited suspicion relief
for every spare worker.

# Behaviour-tree Prometheus

An alternative policy architecture: `src/sim/bt.js` is a small behaviour-tree
library (selector, sequence, condition, action, guard), and
`src/sim/bt-prometheus.js` a tree that plays the Prometheus objective (it
defers to the heuristic for any other objective). It is not one of the
built-in policies of spec 014. It plans bodies with the shared planner in
`src/sim/body-plan.js`.

`experiments/bt-prometheus.mjs` gives the first seat dealt Prometheus the
policy under test and the heuristic to every other seat, and reports that
seat's win rate per player count, how the games it lost ended, and the odds of
its attempts. `experiments/bt-trace.mjs` prints one such game, decision by
decision.

```
node experiments/bt-prometheus.mjs --games 500
node experiments/bt-prometheus.mjs --games 500 --policy heuristic   # baseline
node experiments/bt-prometheus.mjs --games 100 --params '{"attemptMinStable":0.2}'
node experiments/bt-trace.mjs 5 12
```

# AI tuning under the current rules

One deviating seat against the standard heuristic, same seeds, no hoarding
stop, 200–250 games per player count. Gains are that seat's win rate.

| Change | Role | Seat gain | Holds with every seat of the role? |
|---|---|---|---|
| Vitality and Humanity science priced about 2.5–3.5× higher | Prometheus | 6% → 22% | Yes |
| No garrisoning just to block rivals | Unleasher | 53% → 66% | Not tested; raises Unleasher wins for the whole field |
| Garrisoning rarely (control rolls at 20 seldom succeed) | Prometheus | 13% → 21% | Yes, +4 points |
| Suspicion priced at a quarter | Prometheus | 13% → 34% | Yes, +9 points; also helps Visionary and Unleasher |
| Visionary keeps its Scientist and joins rivals' attempts | Visionary | 1.8% → 3.4% | (p = 0.07) |

Not adopted: overvaluing control science (worse for every role tried), the
behaviour-tree Prometheus (now weaker than the heuristic), denial buying and
eager hiring for the Inquisitor (no effect).

**Circularity.** Garrisoning and paying suspicion down are public goods:
each role gains by leaving them to others, and the field shifts when all
do. Paying suspicion down near the mob is priced apart (`dangerScale`) from
taking risks (`suspicionCost`); a lone Prometheus still gains by defending
less at 3 players, and the 3-player Inquisitor swings between about 6% and
70% as that weight moves. Whole-field win rates, all seats on the same AI,
400 games per count:

| Players | Prometheus (before → after) | Visionary | Inquisitor | Unleasher |
|---:|---|---|---|---|
| 3 | .11 → .23 | – | .34 → .07 | .63 → .74 |
| 4 | .11 → .16 | .04 → .05 | .06 → .00 | .76 → .75 |
| 5 | .07 → .08 | .01 → .03 | .04 → .00 | .73 → .83 |
| 6 | .02 → .04 | .01 → .03 | .01 → .00 | .85 → .86 |

The rules limit what the AI can do: with control at 20 subduing almost never
works, so defending doesn't pay, and free unlimited vespers cancels the
Inquisitor. Tune the garrison and suspicion weights again after the control
threshold and vespers are settled, testing each change with every seat of
the role adopting it.

# Retune at control threshold 14, vespers capped at 2/3

Rules changed by the designer: a control roll needs 14+ (35% on a bare
d20), and Attend vespers holds 2 workers with 3–4 players and 3 with 5–6.
Every check below is a whole-role deviation (every seat of the role plays
the variant), 150 games per player count, to avoid the free-riding that
single-seat tests reward.

| Change tested | Role | Result | Adopted |
|---|---|---|---|
| Garrison value 4.5 (field scan: Unleasher 57–69% → 34–52%) | all | 1 and 8 both no better for Prometheus or Visionary | Yes, 4.5 |
| Garrison value 1 or 8 | Inquisitor | no significant effect | — |
| Block the garrison (3.5 / 8) | Unleasher | −0.8 / +5.4 (p = 0.06, mixed by count) | No |
| Suspicion price weight 0.6 (from 0.25) | Prometheus | −3.6 (p = 0.03) | No |
| Defence price 0.5 / 2 | Prometheus | +5.2 (p = 0.003) / −2.7 | Yes, 0.5 |
| Defence price 0.5 | Unleasher | +13.0 (p < 0.001) | Yes, 0.5 |

Whole-field win rates, every seat on the default AI, 300 games per count:

| Players | Fair | Prometheus | Visionary | Inquisitor | Unleasher | No winner |
|---:|---:|---:|---:|---:|---:|---:|
| 3 | .25 | .25 | – | .39 | .38 | .04 |
| 4 | .20 | .35 | .05 | .04 | .38 | .07 |
| 5 | .17 | .23 | .05 | .10 | .29 | .05 |
| 6 | .14 | .20 | .06 | .01 | .40 | .03 |

Still circling: paying suspicion down is a shared defence, and each role
does better leaving it to others (Prometheus and the Unleasher both gained
from defending less, which raised the 3-player Inquisitor from .32 to .39).
The Visionary and the 4–6 player Inquisitor stay far below their fair share
whatever the AI does.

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

# Publishing science

Rule added by the designer (spec 023): whoever gains science by research or
experiments may publish any of the new cards, which then apply to every
player. The aim is to let the table hold the Unleasher back.

**Before.** `node bin/balance.mjs 300 base` with publishing off
(`publishScience: false`), which reproduces the previous rules exactly:

| Players | Fair | Prometheus | Visionary | Inquisitor | Unleasher | No winner |
|---:|---:|---:|---:|---:|---:|---:|
| 3 | .25 | .24 | – | .29 | .35 | .02 |
| 4 | .20 | .30 | .07 | .04 | .32 | .06 |
| 5 | .17 | .20 | .02 | .04 | .33 | .03 |
| 6 | .14 | .16 | .04 | .02 | .40 | .04 |

RMS from fair .134. The Unleasher wins about twice its fair share at 4–6
players.

**AI.** Each role prices publishing a card by what every rival gaining it is
worth to that role (`PUBLISH_PRICE` in `src/sim/effect-values.js`, in the
heuristic's money), and publishes each new card whose price is positive. The
behaviour-tree Prometheus defers to the heuristic for this decision. The
starting prices: Prometheus and the Visionary publish Humanity, control and
the helpful Other cards; Prometheus keeps Vitality (it lets rivals race it to
a Creature); the Inquisitor publishes control and Vitality but keeps Humanity
and calm; the Unleasher publishes Vitality only.

Whole-role deviations (every seat of the role plays the variant against the
standard heuristic), 240 games per player count:

| Variant | Role | Result | Adopted |
|---|---|---|---|
| Keep Humanity | Prometheus | .40 → .22 at 3p, .32 → .27 at 5p | No: publishing Humanity is its best response |
| Keep control, or keep Other, or also publish Vitality | Prometheus | within noise | — |
| Keep Vitality, or publish everything | Unleasher | within noise (0–9%) | — |
| Deny Humanity and control cards from the market (`denyScale` 1 or 3) | Unleasher | within noise | No |
| Attempt with up to 15% or 30% stable chance (`unleasherMaxStable`) | Unleasher | within noise | No |
| Keep Vitality, or keep control; deny (`denyScale` 1) | Inquisitor | within noise | No |
| Keep Vitality, or keep Humanity | Visionary | within noise | — |
| Research cards to publish them (`publishWant` 0.5 or 1) | Prometheus, Visionary | within noise | No |

So the starting prices stand: no role found a better publishing policy, and
the Unleasher has no counter. The new weights default to the old behaviour
(`publishWant` 0, `unleasherMaxStable` 0.05).

**After.** `node bin/balance.mjs 300 base`, publishing every kind (the
default):

| Players | Fair | Prometheus | Visionary | Inquisitor | Unleasher | No winner | Median rounds |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 3 | .25 | .46 | – | .16 | .07 | .07 | 8 |
| 4 | .20 | .47 | .23 | .01 | .01 | .03 | 9 |
| 5 | .17 | .29 | .24 | .00 | .02 | .04 | 7 |
| 6 | .14 | .30 | .20 | .00 | .01 | .02 | 8 |

RMS .155. Publishing overshoots: the Unleasher falls to 1–7% and
Prometheus dominates instead. Nearly every game at 4–6 players ends with a
stable Creature, so the Inquisitor almost never wins either.

**Which kinds matter.** With `publishScience` limited to some kinds of card
(heuristic only, 240 games per count), publishing Humanity alone gives the
same picture as publishing everything; publishing only control gives
Unleasher .27/.15/.08/.08 at 3–6 players. Publishing only control and Other
cards was the most even variant measured (`node bin/balance.mjs 300`):

| Players | Fair | Prometheus | Visionary | Inquisitor | Unleasher | No winner |
|---:|---:|---:|---:|---:|---:|---:|
| 3 | .25 | .28 | – | .28 | .29 | .03 |
| 4 | .20 | .34 | .07 | .09 | .16 | .04 |
| 5 | .17 | .23 | .04 | .06 | .11 | .03 |
| 6 | .14 | .21 | .06 | .04 | .11 | .06 |

RMS .105, the lowest of the three. It truncated more games, though: 428 of
4,800, against 56 with everything publishable and 301 without publishing.

## Free-riding: single-seat checks of Prometheus publishing

The whole-role deviations above score a role by all of its seats together.
With two or three Prometheus seats, that rewards a Prometheus for helping
*another* Prometheus win, which is exactly what publishing Humanity does.
A single-seat deviation counts only the deviating player's own wins: the
first seat dealt Prometheus plays the variant, against the same seat
playing the standard AI on the same seeds, about 800 games per count
(scratch harness; seat win rates, so above the per-player rates in the
balance tables).

Against the field above (every Prometheus publishing Humanity):

| Lone Prometheus | 3p | 4p | 5p | 6p | All |
|---|---:|---:|---:|---:|---:|
| Publishes Humanity (standard) | .48 | .54 | .33 | .31 | .41 |
| Keeps Humanity | .35 | .64 | .42 | .39 | .45 (+3.7 ± 2.4) |
| Keeps everything | .35 | .62 | .42 | .40 | .45 (+3.3 ± 2.4) |

So publishing Humanity was a team play at 4–6 players: each Prometheus
does better keeping its own Humanity while the others publish theirs.
Control and Other cards make no difference to the individual. At 3
players, publishing Humanity pays for the individual too.

**Adopted:** `PUBLISH_PRICE_BY_PLAYERS` in `src/sim/effect-values.js`
prices Humanity at −0.3 for Prometheus from 4 players (it keeps Humanity),
and leaves 3 players as before. Against that new field, a lone
Prometheus at 4–6 players that goes back to publishing Humanity loses:
.54 → .49, .33 → .21, .32 → .21 (−9.4 ± 2.7 points). Keeping is now each
Prometheus's own best response.

`node bin/balance.mjs 300 base` after the change:

| Players | Fair | Prometheus | Visionary | Inquisitor | Unleasher | No winner |
|---:|---:|---:|---:|---:|---:|---:|
| 3 | .25 | .46 | – | .16 | .07 | .07 |
| 4 | .20 | .45 | .12 | .03 | .12 | .04 |
| 5 | .17 | .29 | .13 | .03 | .10 | .02 |
| 6 | .14 | .29 | .11 | .02 | .10 | .03 |

RMS .137 (from .155). The Unleasher recovers to .10–.12 at 4–6 players,
still below fair; the 3-player game is unchanged.

**Method.** For a decision that helps other players, such as publishing,
garrisoning or paying suspicion down, test single-seat deviations to find
what a player should do. Use whole-role deviations to check that a change
to a default holds up when every seat of the role adopts it. Neither alone
is enough: single-seat tests reward free-riding on the field, and
whole-role tests reward a role's seats for helping each other.

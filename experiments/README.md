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

# Transmutation replaces vespers

Rule changed by the designer (specs 020, 022, 024): Attend vespers (night,
suspicion −1) is gone. In its place, Transmutation (night, 2/3, any worker):
discard 1 chosen part, then draw 1. It neither raises nor lowers suspicion.
The aim is to help the Inquisitor, which the table could hold back for free.

**Before.** `node bin/balance.mjs 300 base` under the old rules (identical to
the last table above):

| Players | Fair | Prometheus | Visionary | Inquisitor | Unleasher | No winner |
|---:|---:|---:|---:|---:|---:|---:|
| 3 | .25 | .46 | – | .16 | .07 | .07 |
| 4 | .20 | .45 | .12 | .03 | .12 | .04 |
| 5 | .17 | .29 | .13 | .03 | .10 | .02 |
| 6 | .14 | .29 | .11 | .02 | .10 | .03 |

RMS .137, 103 truncated games of 2,400. The Inquisitor was the weakest role at
every count. Vespers was why: 150 heuristic games at 5 players removed 21.4
suspicion per game by vespers, 9.8 by charity and 2.7 by Public Lectures,
against 38.4 added in all.

**The new rule with the old AI.** The table had learned to take risks freely
and pay suspicion back at vespers, and with the old weights it kept doing the
first without the second: the Inquisitor won .87/.73/.80/.78 and games ended
in round 4. Pricing a builder's own risks higher (`suspicionCost` 0.6 to 4 for
every non-Inquisitor) barely helped: the Inquisitor's own three or four
workers raise suspicion fast enough on their own. What matters is paying it
down by charity, earlier and harder.

**AI changes.** Whole-field and whole-role searches, heuristic only, 120–300
games per count (scratch harness):

| Change | Result | Adopted |
|---|---|---|
| Value transmutation as a random part's worth to the hand, less the discarded part's worth | Used about 5 times a game at 5 players; `transmuteScale` 0 costs a lone Unleasher about 5 points, 2 helps no one | Yes |
| `dangerMargin` (new weight, was a fixed 1) and `charityScale` for every non-Inquisitor, grid 3–5 × 2–4 | Best at 4 and 3: Inquisitor .27/.10/.13/.16 | Yes, as defaults |
| `suspicionCost` 0.5 with those | Worse at every point of the grid | No, stays 0.25 |
| Unleasher defends less (`dangerMargin` 0, `charityScale` 1), whole role | .08/.14/.08/.10 → .13/.28/.24/.33 | Yes |
| Prometheus defends less or more, against that field, single seat and whole role | Less: .24 → .14 at 3p, within noise at 4–6; more: within noise | No |
| Visionary defends less or more, single seat | Within noise | No |
| Inquisitor denies calm cards (`denyScale` 1 / 3) | Within noise / −11 points at 3p | No |
| Inquisitor blocks the last charity slot harder (`blockCharity` 3, new weight, was a fixed 1.2) | −19 points at 3p | No |

Paying suspicion down is a public good, as before: the Unleasher gains most
by leaving it to others, and a lone Prometheus at 4–6 players gains a little
too, but every Prometheus doing so loses.

**After.** `node bin/balance.mjs 300 base`:

| Players | Fair | Prometheus | Visionary | Inquisitor | Unleasher | No winner | Median rounds |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 3 | .25 | .22 | – | .65 | .12 | .06 | 5 |
| 4 | .20 | .32 | .08 | .23 | .22 | .05 | 8 |
| 5 | .17 | .22 | .09 | .19 | .22 | .03 | 8 |
| 6 | .14 | .17 | .08 | .19 | .29 | .06 | 7 |

RMS .132 (from .137), 40 truncated games (from 103), all of them an
Inquisitor hoarding money in a long stalemate. At 4–6 players the roles are
much closer than before (spread .26/.19/.23 against .41/.26/.27), with the
Inquisitor slightly above its fair share. At 3 players it overshoots: with
two defenders and two charity slots, one of them (often the Unleasher)
leaving the defence to the other is enough for the mob. A 3-player
Prometheus that defends much harder (`dangerScale` 2, `dangerMargin` 6,
`charityScale` 5) cuts the Inquisitor to .40, but gains nothing itself (the
Unleasher does), so it is not a best response. That is a matter for the
rules, not the AI.

The behaviour-tree Prometheus, which pays suspicion down only in an
emergency, now beats the heuristic as a lone seat against a heuristic field
(`node experiments/bt-prometheus.mjs --games 300`: .30/.52/.37/.29 against
.26/.41/.23/.16): it free-rides on the heuristics' charity.

# The Visionary keeps its Igors for the night

Why the Visionary does badly (400 five-player games, heuristic): nearly all
its wins come from rounds where two Creatures stabilize together, and those
are rare. Of 430 rounds with an attempt, 340 had a lone attempt and 30 ended
with two stable Creatures. A first lone success ends the game, and the
Visionary seldom has a body ready in time to tip the scale: it had one in 23%
of games (Prometheus 41%, Unleasher 73%), first in round 9 at the median,
while the median game ends in round 8. When a Prometheus won alone, the
Visionary had no body ready in 146 of 194 games.

When it was ready, it often could not wait: in 30 such games the winning
Prometheus prepared after the Visionary's only night turn. Its Igors had
worked by day, so its Scientist had to act at once, and passing is final.

**Change.** A Visionary whose body has at least a 10% stable chance
(`visionaryStallMin`) adds a reserve (`visionaryStall` 4) to every day Igor
placement, keeping its Igors home as stalling moves for the night. Holding the
Scientist longer, or paying less for charity, made no difference.

`node bin/balance.mjs 300 base`, Visionary before → after: .08 → .13 at 4
players, .09 → .10 at 5, .08 → .09 at 6. RMS from fair .127 (from .132),
36 truncated games. The other roles move by at most .03.

The heuristic Prometheus ignores rivals' preparations, so it keeps its
normal bar after a rival has prepared, when it loses anyway if that rival
stabilizes alone. Lowering the bar then, as the behaviour-tree Prometheus
does, would also make double successes more common. Not yet tested.

# Retuning for one roll per Igor

After four rule changes (the science market resets at dawn and doesn't
refill; one Control roll per garrisoned Igor, against mobs and monsters;
Neural Conditioning is one extra roll against your own monster; letting a
monster pass with rolls left adds 2 suspicion), every role was retuned. Each
candidate played the same seeds as the current default, over 3 to 6 players,
as one seat (a best response) and, where it mattered, as every seat of the
role. Search and confirmation used different seeds. Intervals are 95%.

| Change adopted | Win rate, points |
|---|---|
| All: hire much more readily (`hireValue` 0.35 → 1.5) | Prometheus +10.7 ±3.8 (every seat +5.8 ±2.5), Unleasher +7.3 ±4.5, Visionary +4.4 ±4.2 |
| Inquisitor: fill the watch within four steps of the mob (`sealWatch` 12, `sealReach` 4) | switching it off −7.8 ±3.7, −5.0 ±3.6, −4.0 ±2.6 |
| Unleasher: fill the watch with a likely monster (`sealWatch` 12) | switching it off −2.1 ±2.0 |
| Prometheus, 4–6 players: value science by what it does for this hand (`dynamicScience` 1) | +11.0 ±4.8, every seat +6.3 ±3.3; at 3 players every seat lost 13, so not there |
| Prometheus: keep fewer Igors for the night (`igorReserve` 0.4) | +5.8 ±4.6, +3.7 ±4.7; every seat +0.8 ±2.7 |
| Visionary: pay down less suspicion (`dangerScale` 0.25) | +10.0 ±5.5, +3.0 ±5.1 |
| Visionary: finish the set first (`missingPart` 9) | +4.9 ±4.8, +9.1 ±4.8; switching it off −8.8 ±4.5 |
| Unleasher: tuned set (`missingPart` 9, `charityScale` 0.5, `suspicionCost` 0.05 and others) | +3.4 ±3.2, +1.4 ±3.2, +5.5 ±3.3; switching the rounded set off −2.6 ±3.1, every seat −3.2 ±3.1 |

| Not adopted | Why |
|---|---|
| Prometheus: the tuner's best response (`missingPart` 9, `charityScale` 1.8 and others) | One seat +16.4 ±4.4, every seat −8.7 ±2.6 |
| Unleasher blocking the watch without a likely monster (`blockGarrison` 4 or 5) | Within noise |
| Joining a staffed watch for less, or posting more Igors | Prometheus, every seat: −5.6 ±2.5, and no change |
| Denying market cards (`denyScale` 1) | Inquisitor −5.0 ±2.9, others within noise |
| Behaviour-tree Prometheus parameters (seven variants) | None beat its current ones |

**A volunteer's dilemma.** Defence is still a public good. A lone Prometheus
gains a lot by building and leaving the watch and charity to others, but a
role that does so loses. The defaults keep to what holds for the whole role,
so Prometheus is deliberately not a best response: the tuned set above and,
less so, the behaviour tree (+4.0, −0.3 to 8.3; every seat −8.5) exploit it.

`node bin/balance.mjs 300 base`, before (the new rules with the old AI) → after:

| Players | Fair | Prometheus | Visionary | Inquisitor | Unleasher | No winner | Median rounds |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 3 | .25 | .27 → .30 | – | .43 → .33 | .24 → .26 | .09 → .11 | 7.5 → 7 |
| 4 | .20 | .34 → .31 | .13 → .19 | .22 → .13 | .19 → .22 | .02 → .07 | 10 → 6 |
| 5 | .17 | .24 → .19 | .11 → .17 | .23 → .22 | .13 → .18 | .02 → .05 | 9 → 6 |
| 6 | .14 | .22 → .16 | .09 → .26 | .20 → .15 | .17 → .21 | .02 → .04 | 8 → 6 |

RMS from fair .097 → .076. Games are shorter, at 4 to 6 players below the
7 to 10 rounds that spec 016 aims for.

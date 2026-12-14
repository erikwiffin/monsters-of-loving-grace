# 020 — Setup, objectives, suspicion and game end

Each player is a scientist competing to create life or to fulfil a secret ambition. The game supports 3–6 players, with 5 as the default.

## Setup

- Each player starts with 3 Francs, one Scientist, one Igor, no body parts, no science cards and no Creature.
- Village suspicion starts at 0.
- The body-part deck (spec 024) and the science deck (spec 023) are shuffled separately.
- The starting player is chosen at random.

The objective deck has N+1 cards for N players: one Inquisitor, one Unleasher, one Visionary, and Prometheus cards for the rest. For five players that is three Prometheus and one of each other role, six cards in all. **Ruling:** the six-player deck has two Unleashers, so it holds three Prometheus, one Inquisitor, one Visionary and two Unleashers. Both Unleashers win together, and neither knows the other. **Ruling:** the Visionary is only a viable role with four or more players, so the three-player deck has no Visionary: two Prometheus, one Inquisitor and one Unleasher. The deck is shuffled, and each player is dealt one card face down. The remaining card stays unseen until the game ends.

Objectives are secret. Each player sees only their own objective, through a pass-the-device privacy screen, and no other player's objective or the unseen card is shown until game over. **Ruling:** the one exception is Steal letters, unlocked by science (spec 022), which shows its player one other player's objective, privately; that it happened, and to whom, is public. The public rules explain every possible role. Objectives are not public character classes, and no player has special actions because of their objective. The Inquisitor uses the same legal actions as everyone else.

## Objectives

| Objective | Wins when |
|---|---|
| Prometheus | The player's Creature is the *only* Creature that became stable that round. Checked at dawn, provided the mob has not formed. |
| Visionary | At least two distinct Creatures became stable in the same round, whoever created them. Checked at dawn. |
| Inquisitor | The mob arrests the scientists. |
| Unleasher | Any monster is unleashed because its Humanity fails and no player subdues it, whoever created it (spec 025). |

## Catastrophes

Two catastrophes end the game immediately, in whatever phase they happen. No further actions, rolls or resurrection attempts are resolved after them.

- **The mob.** If the watch fails to disperse the mob at the threshold, the villagers arrest every scientist. The Inquisitor wins if that card was dealt to a player.
- **An unleashed monster.** Every Unleasher dealt to a player wins.

**Ruling:** if the mob forms while a monster awaits subduing, the mob cannot stop it. The monster is unleashed instead, and the game ends as an unleashing, not a mob.

In either case every other player loses, including anyone who already stabilized a Creature that round. If the matching antagonist is the unseen card, or otherwise not dealt, everyone loses together. Neither antagonist wins from the other's catastrophe.

## Dawn victories

If no catastrophe has occurred, Prometheus and Visionary are checked together at dawn, after all of the round's resurrections.

**A stable Creature always ends the game.** At the dawn of any round in which one or more Creatures became stable, the game ends. The rest of that round's resurrections still resolve first, so a second Creature can stabilize in the same round. Then:

- **Exactly one Creature became stable.** If its owner is a Prometheus, that player wins alone. If its owner holds any other objective, everyone loses.
- **Two or more Creatures became stable.** The Visionary wins if that card was dealt to a player; otherwise everyone loses. No Prometheus wins, even one who stabilized a Creature that round. For example, two Prometheus players stabilizing in the same round both lose.

If no Creature became stable, the game continues into the next round. Because a Prometheus win needs exactly one stable Creature and a Visionary win needs at least two, at most one player wins at dawn. Stable Creatures never act in the game.

When the game ends for any reason, every objective, including the unseen card, is revealed.

## Suspicion

**Ruling:** the mob threshold is 10 at every player count. Suspicion is one shared integer meter from 0 to that threshold, starting at 0. It is shown as a plain meter, with its current and maximum values and no named or visually distinct bands. Every change is public, attributed to the responsible player and reason, logged, and clamped between 0 and the threshold. Every increase immediately checks the mob threshold.

Only these things raise suspicion:

- robbing graves, selling parts or conducting experiments, which each add exactly 1 (spec 022);
- subduing a monster (+1 per subdue);
- declining to subdue a monster when able to (+2 per player who declines).

Dispersing a mob lowers suspicion, as do donating to charity and conducting research with Public Lectures (specs 022 and 023). **Ruling:** there is no free night action that lowers suspicion; transmutation and the spaces science unlocks leave it unchanged.

**Ruling:** a stable Creature adds no suspicion. A subdue destroys the monster before its +1 is added, so the watch may disperse the resulting mob (spec 025).

At the threshold, unless a monster is loose, pause play before any pending publication. Starting with whoever raised suspicion and proceeding clockwise, each player with at least one garrisoned Igor may make one public Control roll (including science and Steady Nerve, spec 025). Passing or missing adds nothing. On the first success, set suspicion to 5 (`mobReset`, capped below the threshold) and resume play. The watch remains available for later threats. If no one succeeds, including when the watch is empty, the scientists are arrested immediately.

Specs 022 and 025 give the details. Suspicion never rises automatically, at dawn or over time, and dawn does not change it.

There is no individual suspicion per player in this version.

## No forced ending

There is no round cap and no in-game timeout. If players avoid both risk and resurrection, a game may continue indefinitely. External simulation tools may stop runaway games, but must report them as truncated, never as a result (spec 014).

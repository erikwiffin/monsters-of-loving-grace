# Monsters of Loving Grace for Ludii

An experimental port of the game to the [Ludii](https://ludii.games/) general game system. It is not a source of truth: the rules still live in `src/engine/` and `specs/`.

- `monsters-of-loving-grace.lud` is the game, about 600 lines. It is generated, so edit the generator instead.
- `generate-lud.mjs` writes it. The rules are hand-written Ludii in a template; only the catalogue (pieces, part effects, deck contents) and the numbers (prices, capacities, thresholds) come from the engine configuration. Run `node ludii/generate-lud.mjs [--config overrides.json]`; `--config` takes the same overrides as `bin/simulate.mjs`.
- `ai/HonestUCT.java` is a UCT agent that can't see hidden objectives (see issue 1).
- `test/` holds the harnesses used to check the port. They need a Ludii build on the classpath. `Check.java` plays random games and checks invariants. `Hid.java` checks hidden information. `odds.mjs` compares logged rolls with exact odds.

## How it's modelled

- **Cards are pieces.** Every body part and science card is its own piece type, so cards move between places with `fromTo`.
- **Decks are one card per site.** Drawing a random occupied site with `(sites Random ...)` is the same as drawing the top card of a hidden, shuffled deck. An empty part deck takes back the discard pile.
- **Hands are stacks.** A hand holds one stack per kind of part, and science is held as one stack per type.
- **Card effects are data.**
  - Body parts have three Ludii maps keyed by piece: `PartType`, `Vitality` and `HumanityDie`.
  - Science effects are written out per card, so `ControlRoll` reads as "d20 + 3 × Restraining Apparatus + a d6 per Mesmerism".
- **Sums and bests use `results`.** For example, the best Vitality two arms in the hand could add is a `max` over pairs of hand sites.
- **Workers are pieces placed on action-space rows.** A row's occupied sites give its occupancy, and the effect is applied in the same move as the placement.
- **Follow-up choices take extra moves.** Some actions need a choice: which specimen to keep, which market card to take, which parts to discard, what to publish, and the six parts of a body. Those are further moves by the same player, using `moveAgain`. Vitality feasibility is checked after each body part, so a player can't get stuck halfway through laying out a body.
- **Objectives are hidden.** They are dealt at random from a hidden pool. Each player sees only their own, and all of them, including the undealt card, are revealed when the game ends.
- **Results use `payoffs`:** 1 for each winner, 0 for everyone else.

## Testing

| Check | Result |
|---|---|
| Random-play games at 3, 4, 5 and 6 players | 2,000 games (500 per count). No invariant failures and no stuck states. |
| Invariants checked | No cards created or lost; the market refills; suspicion stays in range; one objective each with one card left undealt. Also: Vitality ≥ 10 and an arm/arm/leg/leg/chest/head body when prepared, capacities, worker ownership, day spaces untouched at night, and the initiative rules. |
| Winners | Ludii's ranking matched winners computed independently from roles and the end reason, in every game. This includes both Unleashers winning together at 6 players and no Visionary at 3. |
| Dice | Logged rolls match the exact odds: z = −0.22 over 1,315 Humanity rolls and 1.11 over 192 control rolls. |
| Hidden information | Each player sees only their own objective. Everything is revealed at the end. |
| Config overrides | Generated and played with `publishScience` set to a list and to `false`, and with other values changed. |
| Ludii UCT | Plays the game. In 3-player games against two random players, at 100 iterations per move, UCT won 5 of 6 and Honest UCT 2 of 6. A random player would win about 1 in 3, so playing honestly costs it most of its edge. The samples are small. |

Random-play outcome rates can't be compared with `bin/simulate.mjs --policy random`, because the two random policies choose very differently.

## Issues: rules that don't map cleanly

1. **The AI sees hidden information.** `set Hidden` only changes what each player is shown. Ludii's MCTS searches the real state, so it knows every objective, and the minimax-family agents refuse the game outright. *Fix:* `ai/HonestUCT.java` hands MCTS an `InformationContext` for its own seat (from Noah Morris, "Hiding Information From The AIs", 2023). It blanks out other players' roles rather than guessing them, so its search assumes nobody else can win. No information-set MCTS ships with Ludii.
2. **"Everyone loses" looks like a draw.** Ludii ranks players. When every payoff is 0, all players tie, which Ludii reports the same way as a draw. Winners do rank strictly ahead of losers, but nothing marks a collective defeat. No fix found.
3. **There is a forced ending.** Ludii ends any game at 10,000 moves or 1,250 turns per player and scores it as a draw. A `.lud` file can't change this; only the app's preferences or the Java API (`setMaxTurns`, `setMaxMoveLimit`) can. The trial status records `MoveLimit` or `TurnLimit`, so a harness can report the game as truncated, as spec 014 requires. Random games average about 550 moves, so the limit rarely matters.
4. **Ludii ends the game when everyone passes.** *Fixed* with `(meta (passEnd NoEnd))`.
5. **Some extra forced moves.** Each Humanity roll is a move by the resolving player. Players who didn't prepare, and players without a garrison, get a forced pass during resolution. Decisions and outcomes match the engine, but move counts are higher.
6. **No odds display, named log or attribution.** Ludii's interface can't show resurrection odds or a "who changed suspicion and why" log. The trial records every action and who made it, but not the reason or the individual die results.
7. **The interface is functional, not friendly.** Cards are named pieces on a grid of sites. There is no custom artwork or layout metadata.
8. **Charity units.** `maxUnits` above 1 isn't supported. The default is 1.
9. **Determinism.** Ludii's own seeded random generator replaces the engine's, so a seed doesn't produce the same game in both systems.
10. **Speed.** Region-based rules (`results`, filtered regions) make random playouts slower than flat arithmetic would. The 2,000 test games take about two minutes.

## Ludii pitfalls

These were found by building Ludii from its GitHub source and reading the code. `generate-lud.mjs` checks for the first two and refuses to write a file that would trip them.

- **A define's name matches its quoted text anywhere.** `(define "Nop" ...)` also rewrites `(set Var "Nop" 0)` and fails with "Define has more than 1000 expansions". Define names must not be used as any other string.
- **A string that is a prefix of a piece name won't parse.** With a piece called `StranglerArm`, `(set Var "Strangler" 1)` fails with "Could not match string". Var names here are lowercase, so they never prefix a piece name.
- **`mapEntry` returns the key itself when the key is missing,** and it treats a stored −1 as missing. Every map here lists every key, and Vitality is stored plus 10.
- **`(id "Igor" Player)` inside `(forEach Player ...)` returns the player's number, not their piece.** Workaround: `(+ (id "Igor1") (- (player) 1))`.
- **`results` won't parse inside `(set Var ...)`,** though it works in conditions. Rolls are compared directly instead of being stored.
- **`(remove site count:n)` removes the whole stack.** Use `(set Count at:site n)` to reduce a stack.
- **Parallel moves into one site lose pieces.** Several `fromTo`s into the same stack inside a `forEach` leave only one. Use `seq` when a destination repeats.
- **Hidden flags travel with a piece.** A card dealt from a hidden pool stays hidden from everyone, including its new owner, until it's unhidden.
- **Nested `(then ...)` compiles in exponential time.** Most effects walk their consequences twice in `gameFlags`, so a chain of N nested `then`s costs 2^N. `(seq {...})` applies moves in order at linear cost.
- **`and` evaluates every part against the same starting state.** A nested `then` inside one part of an `and` doesn't see the other parts' effects; the `and`'s own `then` does (compare Ludii forum thread 499).
- **Vars start at −1, not 0.**
- **Expansion limits.** A single define may be expanded at most 1,000 times, and the expanded game text may be at most 1,000,000 characters.

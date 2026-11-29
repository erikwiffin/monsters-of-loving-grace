# Monsters of Loving Grace for Ludii

An experimental port of the game to the [Ludii](https://ludii.games/) general game system. It is not a source of truth: the rules still live in `src/engine/` and `specs/`.

- `monsters-of-loving-grace.lud` is the game. It is generated, so don't edit it by hand.
- `generate-lud.mjs` builds it from the engine configuration: `node ludii/generate-lud.mjs [--config overrides.json]`. `--config` takes the same overrides as `bin/simulate.mjs`.
- `ai/HonestUCT.java` is a UCT agent that can't see hidden objectives (see issue 1).
- `test/` holds the harnesses used to check the port. They need a Ludii build on the classpath. `Check.java` plays random games and checks invariants. `Hid.java` checks hidden information. `odds.mjs` compares logged rolls with exact odds.

## How it's modelled

The board is a 36 × 30 dashboard. Every number in the game (money, cards held per variant, deck contents, suspicion) is the count of a token on one site, so the rules can find any player's data by arithmetic on site indices. The layout is documented at the top of the `.lud`.

- Decks are counts per variant. Drawing uniformly from the cards that remain is equivalent to drawing the top card of a hidden, shuffled deck, and the discard pile is reshuffled in when the deck runs out.
- Workers are real pieces placed on action-space rows. Placing a worker records the action, and a forced follow-up move by the same player applies its effect.
- Choices are sequences of moves taken with `moveAgain`: which specimen to keep, which market card to take, which parts to discard, which cards to publish, and the six parts of a resurrection. Vitality feasibility is checked after each body part, so a player can never get stuck halfway through laying out a body.
- Objectives are dealt at random onto sites hidden from everyone else, and the undealt card is hidden too. All of them are revealed when the game ends.
- Results use `payoffs`: 1 for each winner, 0 for everyone else.

## Testing

| Check | Result |
|---|---|
| Random-play games, 3, 4, 5 and 6 players | 2,000 games (500 per count). No invariant failures and no stuck states. |
| Invariants checked | Card and science conservation; market refills; suspicion 0–10 and matching its display; one objective each with one card left undealt. Also Vitality ≥ 10 and a 2/2/1/1 body when prepared, capacities, Igor and Scientist ownership, day spaces unused at night, and the initiative rules. |
| Winners | Ludii's ranking matched the winners computed independently from roles and the end reason, in every game. This covers both Unleashers winning together at 6 players and no Visionary at 3. |
| Dice | Logged Humanity and control rolls match exact odds (z-scores −0.6 to 1.8 over 2,999 rolls). |
| Hidden information | Each player sees only their own objective. Everything is revealed at the end. |
| Ludii UCT | Plays the game. At 100 iterations per move it won 10 of 12 games against random players; Honest UCT won 7 of 12. |

Random-play outcome rates can't be compared with `bin/simulate.mjs --policy random`, because the two random policies choose very differently: Ludii games average 10 rounds at 5 players, against the engine's 51.

## Issues: rules that don't map cleanly

1. **The AI sees hidden information.** `set Hidden` only changes what each player is shown. Ludii's MCTS/UCT searches the real state, so it knows every objective. The minimax-family agents refuse the game outright. *Fix:* `ai/HonestUCT.java` hands MCTS an `InformationContext` for its own seat (from Noah Morris, "Hiding Information From The AIs", 2023). It works, but it blanks out the other players' roles instead of guessing them, so its search assumes nobody else can win. No information-set MCTS ships with Ludii.
2. **"Everyone loses" is a draw.** Ludii ranks players. With every payoff 0, all players tie, and Ludii reports that the same way as a draw. Winners do rank strictly ahead of losers, so the outcomes are right, but nothing marks a collective defeat. No fix found.
3. **There is a forced ending.** Ludii ends any game at 10,000 moves or 1,250 turns per player and scores it as a draw. A `.lud` file can't change this; only the GUI preferences or the Java API (`setMaxTurns`, `setMaxMoveLimit`) can. The trial status records `MoveLimit` or `TurnLimit`, so a harness can report it as truncated, as spec 014 requires. Random games average about 700 moves, so the limit rarely matters.
4. **Ludii ends the game when everyone passes.** By default, a round in which every player passes ends in a draw. *Fixed* with `(meta (passEnd NoEnd))`.
5. **Extra forced moves.** Each action's effect, each Humanity roll and each control-chain skip is a forced move. The night-to-resolution step also gives every seat a turn, even players who didn't prepare. The outcomes and decisions are the same as in the engine, but Ludii's move counts are higher.
6. **No odds display, named log or attribution.** Ludii's interface can't show resurrection odds or a "who changed suspicion and why" log. The trial records every action and who made it, but without reasons. Dice are rolled with `(value Random ...)` inside effects, so each roll's individual die results aren't recorded.
7. **Generic interface.** Cards are numbered tokens on a grid, so the variant is identified by its column. Playable, but not friendly.
8. **Charity units.** `maxUnits` above 1 isn't supported. The default is 1.
9. **Determinism.** Ludii's own seeded random generator replaces the engine's. A seed doesn't produce the same game in both systems.

## Ludii pitfalls found along the way

These were found by building Ludii from its GitHub source and reading the code.

- **Nested `(then ...)` compiles in exponential time.** Most effects (`set Var`, `and`, `if`, `add`, ...) walk their consequences twice in `gameFlags`, so a chain of N nested `then`s costs 2^N. Use `(seq {...})` instead: it applies its moves in order, each seeing the previous ones' effects, at linear cost.
- **`and` evaluates every part against the same starting state.** A nested `then` inside one part of an `and` doesn't see the other parts' effects; the `and`'s own `then` does. Ludii forum thread 499 describes similar ordering surprises.
- **`(id "Igor" Player)` inside `(forEach Player ...)` returns the player's number, not that player's piece.** `Id.eval` checks for the `Player` role before it looks at the name. Workaround: `(+ (id "Igor" P1) (- (player) 1))`.
- **A define's name matches its quoted text anywhere**, including var names. A `(define "Nop" ...)` collides with `(set Var "Nop" 0)` and triggers "Define has more than 1000 expansions".
- **Expansion limits.** A single define may be expanded at most 1,000 times, and the expanded game text may be at most 1,000,000 characters.
- **Vars start at −1, not 0.**

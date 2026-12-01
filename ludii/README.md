# Monsters of Loving Grace for Ludii

An experimental port of the game to the [Ludii](https://ludii.games/) general game system. It is not a source of truth: the rules still live in `src/engine/` and `specs/`.

- `monsters-of-loving-grace.lud` is the game, about 760 lines, of which about 80 are display metadata. It is generated, so edit the generator instead.
- `generate-lud.mjs` writes it. The rules are hand-written Ludii in a template; only the catalogue (pieces, part effects, deck contents), the numbers (prices, capacities, thresholds) and the board layout come from the engine configuration. Run `node ludii/generate-lud.mjs [--config overrides.json]`; `--config` takes the same overrides as `bin/simulate.mjs`.
- `ai/HonestUCT.java` is a UCT agent that can't see hidden objectives (see issue 1).
- `test/` holds the harnesses used to check the port. They need a Ludii build on the classpath. `Check.java` plays random games and checks invariants. `Hid.java` checks hidden information. `odds.mjs` compares logged rolls with exact odds. `Shot.java` opens the game in Ludii's desktop app, plays some random moves and saves a screenshot; run it under `xvfb-run` on a machine without a display. `ToEnglish.java` prints Ludii's own English description of the game (see below). Ludii must be compiled with `javac -parameters`, or the game won't load.
- `english/` holds English descriptions generated from the `.lud`.

## English descriptions

An experiment in turning the `.lud` back into something like `assets/rulebook.md`.

- `english/ludii-toenglish.txt` is Ludii's own translation, from each ludeme's `toEnglish()` method, for 4 players (other player counts differ only in the first line and the setup). Run `java ToEnglish ludii/monsters-of-loving-grace.lud Players/4`. It is the baseline, and it shows why we need our own translator:
  - **It doesn't finish.** Called whole, `Game.toEnglish()` throws, because `Result.toEnglish()` only handles win, loss and draw, not `(payoffs)`. `ToEnglish.java` translates each part separately and prints the error in place of the part that fails, so the "Aim" section is just that error.
  - **It is long.** About 27,600 words, against about 3,000 in the rulebook. The rules are one line of 200,000 characters.
  - **Names are gone.** Defines are expanded before translation and comments are dropped, so `"RaiseSuspicion"` or `// Practice medicine` never appear. What's left is site arithmetic such as "add the following values: [690, multiply all the values in [60, current value minus 1]], 51".
  - **Some ludemes are missing.** `(is Hidden What ...)` prints as a placeholder, `<game.functions.booleans.is.Hidden.IsHiddenWhat>`. A `(place ...)` on a single site prints nothing, so the setup omits every single card, the Visionary, the Inquisitor, the Unleasher, and each player's Scientist, Igor and Francs.
  - **Plurals are made by rule:** "ComparativeAnatomys", "PublicLectureses", "Ds".
- `english/describe.md` is our own translation, written by `node ludii/describe.mjs` (see below).
- `english/coverage.md` scores both against the rulebook, written by `node ludii/coverage.mjs`.

### describe.mjs

`describe.mjs` writes something like a rulebook from the `.lud` alone. It uses no engine code, no configuration and no LLM, and it gives the same output every time. Run it after regenerating the `.lud`; `node --test ludii/test/describe.test.mjs` checks that the committed output is current.

| | Rulebook | describe.mjs | Ludii `toEnglish()` |
|---|---:|---:|---:|
| Words | 2,670 | about 3,200 | 27,584 |
| Rulebook facts stated (of 77 the `.lud` holds) | 77 | 76 | 4, judged by hand |

How it works, in `describe/`:

1. **`parse.mjs` reads the `.lud` without expanding it.** Unlike Ludii's compiler, it keeps define names and comments.
2. **`model.mjs` evaluates whatever doesn't depend on play,** for each player count: board sites, regions, maps, piece ids and capacities. A define whose value is a site or region names that place, so site 738 is player 1's purse.
3. **`say.mjs` turns expressions into English.** A define call reads by its name ("raise suspicion by 1"), and how each argument reads (a place, an amount, a map value or a follow-up effect) is worked out from the define's body.
4. **`sections/` recognise patterns by their shape, not by name:**
   - **Cards:** a deck is a region filled with cards at the start. Its table columns are the maps keyed by those cards, decoded through the define that reads each one (Vitality is stored plus 10 and read through `Vit`).
   - **Science effects** come from tracing each place a card is counted: `(* 2 ("Holds" p "GalvanicMastery"))` inside `ScienceVitality` is "science vitality +2".
   - **Action spaces:** an action space is an option that moves a worker from its home to a space with a capacity test. A step started with `(set Var "step" k) (moveAgain)` is joined back to the action that starts it.
   - **Rolls:** a roll is a define made of throws, and a throw is an `add` of a die piece with a random count up to its `Faces`.
   - **Objectives:** each leaf of the payoff define is one way to win. The variables it tests are explained by where they are set, and the conditions on the way there.
   - **Procedures:** the defines the phases reach that no other section covers, each written out once.
     - **What is left out:** defines already written into the action tables are not repeated. Defines reached only through those tables are listed only if they add a rule of their own: a condition, a roll, a real `if` or a clamp.
     - **What is folded in:** a value, region or condition used in just one place is written into that place. A plain count, such as *Francs*, reads well by its name and gets no entry.
     - **How it is grouped:** each entry goes under the first phase that reaches it. Day and Night share a section because they play the same procedure. *Dawn* and *End of the game* get sections of their own, found by what they do: one sets the phase counter back to the start, the other sets the variable the `(end)` rule tests. Within a section, procedures come first, then rolls, conditions and definitions.
5. **`lexicon.mjs` holds the only hand-written words:** six names, such as "science just gained" for `Bench`. It states no rules.

**What comes from comments.** Action names, such as "Practice medicine", exist only as trailing comments in the `.lud`, so the action tables use them. One objective quotes the comment beside the code that sets it, marked "source comment". Nothing else is taken from comments, and the metadata's `(rules "...")` summary is not used.

**What it can't say.** The checklist marks 11 rulebook facts as out of reach, and they are excluded from the 77.
- **Absent from the `.lud`:** the spaces' locations, the components, that everything else is public, and that there is no trading.
- **Only implied by the mechanics, never stated:** suspicion starting at 0, the leftover objective card, the market shrinking when the deck runs out, everyone losing when the winning role wasn't dealt, and a few others.

Counting the implied ones as achievable would lower the score. The coverage report lists all 11. Practice medicine and Prepare resurrection come out as "4 per player" and "1 per player", because that is how the `.lud` encodes "no limit".

**Where it still reads like a program.**
- **Implementation pieces show through:** "igor home", "the science just gained", "the site just moved to", and variables such as *step*, *phase* and *chain*.
- **Mechanism is translated literally.** The check that a hand can still complete a body (*Can still live* and *Best*), the −100 marker in *Best*, the +10 stored with Vitality and the hidden-flag plumbing (*Hide*, *Show own*, *Reveal*) are written out as they are coded, not replaced by the rule they serve.
- **Some rules are stated only as mechanism.** "A Scientist acts once by day and once by night" is never said. The reader has to infer it from *End of phase* putting Scientists home after the day.


## How it's modelled

- **Cards are pieces.** Every body part and science card is its own piece type, so cards move between places with `fromTo`.
- **Decks are one card per site.** Ludii's own `(deck)` holds only standard playing cards, which are shuffled once, at the start. Here each deck is instead a row of the board, and drawing a random occupied site with `(sites Random ...)` is the same as drawing the top card of a hidden, shuffled deck. An empty part deck takes back the discard pile.
- **Hands are stacks.** A hand holds one stack per kind of part, and science is held as one stack per type.
- **Card effects are data.**
  - Body parts have three Ludii maps keyed by piece: `PartType`, `Vitality` and `HumanityDie`.
  - Science effects are written out per card, so `ControlRoll` reads as "d20 + 3 × Restraining Apparatus + a d6 per Mesmerism".
- **Dice are pieces on a dice row.** A die's count is its face, so every roll stays visible until the next one. Second Spark and Steady Nerve let the roller pick dice to reroll, one at a time, and then reroll them all together.
- **Sums and bests use `results`.** For example, the best Vitality two arms in the hand could add is a `max` over pairs of hand sites.
- **Workers are pieces placed on action-space rows.** A row's occupied sites give its occupancy, and the effect is applied in the same move as the placement. A player with no legal placement passes automatically, and the phase ends once everyone has passed.
- **Unlocked spaces need a card.** Sacrifice an Igor and Steal letters are open only to players who hold, or can use a published copy of, the card that unlocks them. A sacrificed Igor is removed and leaves a marker that fills the space's single slot until dawn. Steal letters unhides the chosen objective for its reader alone.
- **Follow-up choices take extra moves.** Some actions need a choice: which specimen to keep, which market card to take, which parts to discard, what to publish, and the six parts of a body. Those are further moves by the same player, using `moveAgain`. Vitality feasibility is checked after each body part, so a player can't get stuck halfway through laying out a body.
- **Objectives are hidden.** They are dealt at random from a hidden pool. Each player sees their own, plus any they have read with Steal letters. All of them, including the undealt card, are revealed when the game ends.
- **Results use `payoffs`:** 1 for each winner, 0 for everyone else.

## Testing

| Check | Result |
|---|---|
| Random-play games at 3, 4, 5 and 6 players | 2,000 games (500 per count). No invariant failures and no stuck states. Over those games there were about 3,200 sacrifices, 5,300 uses of Steal letters and 190 rerolls. |
| Invariants checked | No cards created or lost; the market refills; suspicion stays in range; one objective each with one card left undealt. Also: Vitality ≥ 10 and an arm/arm/leg/leg/chest/head body when prepared, capacities, the Igor limit, worker ownership, day spaces untouched at night, and the initiative rules. For each roll, it checks the number of dice and that their total agrees with the outcome. |
| Winners | Ludii's ranking matched winners computed independently from roles and the end reason, in every game. This includes both Unleashers winning together at 6 players and no Visionary at 3. |
| Dice | Rolls without a reroll match the exact odds: z = −0.61 over 570 Humanity rolls and −0.30 over 95 control rolls. |
| Hidden information | Each player sees their own objective and those they read with Steal letters (119 reads over 50 games), and never an undealt card. Everything is revealed at the end. |
| Config overrides | Generated and played with `publishScience` set to a list and to `false`, and with other values changed. |
| Ludii UCT | Measured before the latest rule changes: in 3-player games against two random players, at 100 iterations per move, UCT won 5 of 6 and Honest UCT 2 of 6. A random player would win about 1 in 3, so playing honestly costs it most of its edge. The samples are small. |
| Interface | Checked by screenshotting the real Ludii desktop app under Xvfb. |

Random-play outcome rates can't be compared with `bin/simulate.mjs --policy random`, because the two random policies choose very differently.

## Issues: rules that don't map cleanly

1. **The AI sees hidden information.** `set Hidden` only changes what each player is shown. Ludii's MCTS searches the real state, so it knows every objective, and the minimax-family agents refuse the game outright. *Fix:* `ai/HonestUCT.java` hands MCTS an `InformationContext` for its own seat (from Noah Morris, "Hiding Information From The AIs", 2023). It blanks out other players' roles rather than guessing them, so its search assumes nobody else can win. No information-set MCTS ships with Ludii.
2. **"Everyone loses" looks like a draw.** Ludii ranks players. When every payoff is 0, all players tie, which Ludii reports the same way as a draw. Winners do rank strictly ahead of losers, but nothing marks a collective defeat. No fix found.
3. **There is a forced ending.** Ludii ends any game at 10,000 moves or 1,250 turns per player and scores it as a draw. A `.lud` file can't change this; only the app's preferences or the Java API (`setMaxTurns`, `setMaxMoveLimit`) can. The trial status records `MoveLimit` or `TurnLimit`, so a harness can report the game as truncated, as spec 014 requires. Random games average about 550 moves, so the limit rarely matters.
4. **Ludii ends the game when everyone passes.** *Fixed* with `(meta (passEnd NoEnd))`.
5. **Some extra forced moves.** Each Humanity roll is a move by the resolving player. During resolution, players who didn't prepare and players without a garrison get a forced pass, and so does a player who has already passed when their turn comes round. Decisions and outcomes match the engine, but move counts are higher.
6. **No odds display, named log or attribution.** Ludii's interface can't show resurrection odds or a "who changed suspicion and why" log. The trial records every action and who made it, but not the reason. The latest roll's dice stay on the dice row.
7. **The interface is functional, not friendly.** Ludii draws each piece with whichever built-in image best matches its name, so these pieces would otherwise get random glyphs. The metadata instead:
   - labels cards with their type and Vitality (`A3` is an arm with Vitality 3), in green or red when they carry a helpful or harmful Humanity die;
   - labels science by effect (`v2` Vitality, `h6` a Humanity d6, `c3` control);
   - draws Scientists as kings and Igors as pawns;
   - colours each area of the board and names each action row.

   There is still no custom artwork. Labels have to stay at two or three characters, because Ludii's text style doesn't shrink text to fit.
8. **Charity units.** `maxUnits` above 1 isn't supported. The default is 1.
9. **Determinism.** Ludii's own seeded random generator replaces the engine's, so a seed doesn't produce the same game in both systems.
10. **Speed.** Region-based rules (`results`, filtered regions) make random playouts slower than flat arithmetic would. The 2,000 test games take about four minutes.
11. **Simulator hooks.** `featuredScience` and `grantedScience` are simulator-only settings; the generator refuses a config that sets them.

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
- **A piece's outline is `strokeColour`, not `edgeColour`.** A wrong argument name in the metadata fails with "The game could not be compiled, but no specific error was identified".
- **The first display rule that matches a piece wins.** Write the per-piece rules first, then a role-wide default such as `(piece Style Shared Text)`.
- **Expansion limits.** A single define may be expanded at most 1,000 times, and the expanded game text may be at most 1,000,000 characters.

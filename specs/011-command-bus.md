# 011 — Command bus

Every committed player decision is a serializable command submitted through `dispatch(state, command)`.

## What is and isn't a command

Commands cover placements and their choices, picks, publication, passing, mob and monster defence, and rerolls. Resurrection follows Prepare automatically (spec 022). UI interactions such as tentative selections and privacy acknowledgements never reach the engine.

Dice outcomes, suspicion changes, resource grants, card draws, market refills, deck reshuffles, phase transitions, resurrection results, victory and defeat are never commands. The engine resolves them automatically.

## Command types

Every command has a `type` and the acting `playerId`. It may also carry an optional `seq`, described below. Unknown command types and unknown fields are rejected.

- `PASS_TURN` irrevocably ends placements for this player this phase.
- Only the specimen buyer may issue `PICK_PART` with a drawn `partId`. They must choose one (spec 022).
- After research or experiments and any mob defence, only the recipient may act. They must send `PUBLISH_SCIENCE` with `cardIds` listing any subset of new cards (spec 023).
- `REROLL_DICE` with `dice`, a list of die indices, possibly empty, is legal only for a player whose roll just failed and who may reroll it (spec 025), and is then their only legal command.
- `DISPERSE_MOB` with `attempt: true | false` is the only decision for the next garrisoned player facing a mob, except during a reroll. It is repeated for each garrisoned Igor until the player succeeds or stands aside (spec 020).
- `SUBDUE_MONSTER` with `subdue: true | false` is legal only for the player currently deciding in a monster's control chain during resolution, and is repeated while they have tries left (spec 025).
- `PLACE_MEEPLE` names a `workerId`, an `actionId` and a `choices` object. `choices` may be omitted for actions that need no choices. The choices required by each action are:

| Action | Choices |
|---|---|
| medicine, hire, garrison, graves, rest, sacrifice | none (`{}`) |
| letters | `targetPlayerId`: another player whose objective the player has not seen |
| charity | `units`: optional when at most one unit may be bought; otherwise the number of units to buy (spec 022) |
| research | `researchCardId`: a market card |
| specimens | none (`{}`); the part is chosen afterwards with `PICK_PART` |
| prepare | `partIds`: six unique part instance IDs from the hand, a full set (two arms, two legs, a chest, a head) whose Vitality meets the threshold |
| sell, experiment, transmute | `partIds`: exactly the configured number of unique part instance IDs from the hand |

Preparing, selling, experiments and transmutation select specific part *instances*. Unknown choice keys and missing required choice keys are both rejected.

## Validation

Before changing anything, dispatch checks:

- that the command is well formed;
- that the game is not over;
- that the player exists and is the one whose decision it is;
- that the phase is right for the command;
- that the worker belongs to the player, is active and has not already acted;
- that the worker kind permits this action (spec 022);
- that the space has capacity left at this player count;
- that the player can pay the full cost and meets every prerequisite;
- that every choice is valid.

No action may be selected unless its full cost can be paid, and balances never go negative.

A rejected command returns `{ ok: false, error }`, where `error` is a structured `{ code, message }`. Codes are stable and machine-readable, for example `UNKNOWN_COMMAND`, `UNKNOWN_FIELD`, `MISSING_FIELD`, `NOT_YOUR_TURN`, `WRONG_PHASE`, `WORKER_USED`, `WORKER_PENDING`, `IGOR_NOT_PERMITTED`, `SCIENTIST_NOT_PERMITTED`, `SPACE_FULL`, `INSUFFICIENT_MONEY`, `INVALID_CHOICE`, `INVALID_TARGET`, `PICK_PENDING`, `PUBLISH_PENDING`, `REROLL_PENDING`, `NOT_UNLOCKED`, `VITALITY_TOO_LOW`, `STALE_COMMAND` and `GAME_OVER`. A rejection returns the very same state object. It leaves the RNG, the event history and the command log unchanged, and it emits no events.

## Acceptance and automatic progression

Dispatch returns `{ ok: true, state, events }` with the new state and ordered events. It logs the command without `seq` and automatically resolves forced transitions until a decision or game end. These include dice, automatic passes without legal placements, phase changes, resurrections, dawn checks and new rounds. No UI acknowledgement or advance command is needed. Only `state.activePlayerId` may act. It becomes `null` at game end.

Terminal states reject all gameplay commands with `GAME_OVER`.

## Duplicate protection

A command may include `seq`, equal to the number of commands accepted so far. If it does not match, the command is rejected with `STALE_COMMAND`. This prevents a command from executing twice, for example after a resume or a double click. The browser always sends `seq`.

## Legal-command discovery

`getLegalCommands(state, playerId)` returns nothing unless that player is the one to act. Otherwise it lists every legal command template:

- `PASS_TURN` during a placement decision;
- one entry per available worker and legal action;
- one `PICK_PART` per drawn part while a specimens pick is pending;
- one `PUBLISH_SCIENCE` while a publishing decision is pending, with a `subset` constraint over the new cards;
- both mob options during a mob challenge;
- both subdue options for the player deciding in a control chain;
- one `REROLL_DICE` while a reroll is pending, with a `subset` constraint over the dice.

Templates for actions needing choices carry machine-readable constraints. These are an `enum` of values, or a `subset` with a minimum, a maximum, optional per-part-type maximums and an optional least Vitality total (with the player's Vitality science bonus).

`enumerateLegalCommands` expands the templates into concrete, dispatchable commands. By default it collapses equivalent options, such as identical Igors or part selections with the same variants, to keep the list small. Every enumerated command must be accepted by dispatch, and a test enforces this.

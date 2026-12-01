// A checklist of the facts in assets/rulebook.md, for measuring how much of
// the rulebook an English description of the .lud conveys.
//
// Each fact is one statement a player needs. `match` lists patterns that must
// all match a single line of the description: a fact counts only when its
// parts are said together, so "Pay 4 fr." on the Hire an Igor row, not
// anywhere. A fact with no patterns is one no translation of the .lud could
// state, because the .lud doesn't contain it; it is listed so that the
// denominator stays honest.
//
// This file is written by hand from the rulebook. It is the test, not an
// input: describe.mjs never reads it. The patterns were written against
// describe.mjs's wording, so they are unfair to other descriptions: Ludii's own
// toEnglish() output was judged by hand instead, and `baseline: true` marks the
// facts a reader could recognise there.

export const FACTS = [
  // Components
  { id: 'parts-deck', section: 'Components', fact: '60 body-part cards of 29 variants', match: [/60 cards of 29 kinds/] },
  { id: 'science-deck', section: 'Components', fact: '37 science cards of 18 types', match: [/37 cards of 18 kinds/] },
  { id: 'part-numbers', section: 'Components', fact: 'Each body part has a type, a Vitality and maybe a Humanity die (e.g. Blacksmith Arm: arm, +4, −d4)', match: [/Blacksmith Arm \| 1 \| arm \| \+4 \| −d4/] },
  { id: 'part-copies', baseline: true, section: 'Components', fact: 'How many copies of each part there are (e.g. 5 Ordinary Arms)', match: [/Ordinary Arm \| 5 \|/] },
  { id: 'science-effects', section: 'Science', fact: 'Each science card states its effect (e.g. Galvanic Mastery: Vitality +2)', match: [/Galvanic Mastery \| 4 \| .*vitality \+2/i] },
  { id: 'dice-not-printed', section: 'Components', fact: 'Dice, Francs and markers are not printed', match: [] },
  // Setup
  { id: 'start-workers', section: 'Setup', fact: 'Each player starts with their Scientist and one Igor', match: [/one Scientist, one Igor/] },
  { id: 'start-francs', section: 'Setup', fact: 'Each player starts with 3 fr.', match: [/three fr\./] },
  { id: 'suspicion-zero', section: 'Setup', fact: 'Suspicion starts at 0', match: [] },
  { id: 'market-four', section: 'Setup', fact: 'Deal 4 science cards face up into the market', match: [/draw science to the market \(×4\)/] },
  { id: 'objective-table', section: 'Setup', fact: 'The objective deck for each player count (e.g. 6 players: 3 Prometheus, 1 Visionary, 1 Inquisitor, 2 Unleashers)', match: [/\| 6 \| 3 \| 1 \| 2 \| 1 \| 7 \|/] },
  { id: 'objective-deal', section: 'Setup', fact: 'Deal one objective to each player', match: [/deal for each player/] },
  { id: 'objective-secret', section: 'Setup', fact: 'Objectives are secret: you see only your own', match: [/hide/i, /show own/] },
  { id: 'objective-undealt', section: 'Setup', fact: 'One objective card is left over, unseen', match: [] },
  { id: 'first-random', baseline: true, section: 'Setup', fact: 'The first player is chosen at random', match: [/\*first\* to a random number from 1 to the number of players/] },
  { id: 'locked-spaces', section: 'Setup', fact: 'Sacrifice an Igor and Steal letters join the board when their card is gained', match: [/Sacrifice an Igor.*You have Willing Subject/] },
  // Rounds and turns
  { id: 'round-phases', section: 'Rounds', fact: 'A round is Day, Night, Resolution (then Dawn)', match: [/round of 3 phases: \*\*Day\*\*, \*\*Night\*\* and \*\*Resolution\*\*/] },
  { id: 'no-last-round', section: 'Rounds', fact: 'There is no last round', match: [] },
  { id: 'turn-place-or-pass', section: 'Rounds', fact: 'On your turn, place a worker or pass', match: [/Turn.*you have a legal move, .* or pass turn/] },
  { id: 'auto-pass', section: 'Rounds', fact: 'With no legal placement you pass automatically', match: [/Turn.*otherwise pass turn/] },
  { id: 'pass-out', section: 'Rounds', fact: 'Once you pass you take no more turns this phase', match: [/Turn.*if your passed is empty/] },
  { id: 'phase-end', section: 'Rounds', fact: 'The phase ends when everyone has passed', match: [/number of Passeds is the number of players, end of phase/] },
  { id: 'night-reset', section: 'Rounds', fact: 'At night everyone who passed is back in, and play starts with the first player', match: [/End Of Phase.*remove the piece at each player's passed.*\*first\* plays next/] },
  { id: 'scientist-twice', section: 'Workers', fact: 'A Scientist acts once by day and again by night', match: [/End Of Phase.*if \*phase\* is 0, scientists home/] },
  { id: 'igor-once', section: 'Workers', fact: 'An Igor acts once per round', match: [/Dawn.*igor home/] },
  { id: 'igor-limit', section: 'Workers', fact: 'At most 3 Igors, or 4 with Loyal Retainers', match: [/Hire an Igor.*[Ii]gors? is less than 3 \(\+1 per Loyal Retainers\)/] },
  { id: 'igor-acts-at-once', section: 'Workers', fact: 'A newly hired Igor can act at once', match: [/Hire an Igor.*add an Igor to your igor home/] },
  { id: 'capacity', section: 'Capacity', fact: 'Most spaces hold 2 workers with 3–4 players and 3 with 5–6', match: [/Sell parts.*2 with 3–4 players, 3 with 5–6 players/] },
  { id: 'capacity-garrison', section: 'Capacity', fact: 'Garrison the watch holds 3', match: [/Garrison the watch\*\* \| Igor \| 3 \|/] },
  { id: 'capacity-unlimited', section: 'Capacity', fact: 'Practice medicine and Prepare resurrection have no limit', match: [/no limit/] },
  { id: 'capacity-rest', section: 'Capacity', fact: 'Rest holds one worker', match: [/Rest\*\* \| .* \| 1 \|/] },
  { id: 'full-cost', section: 'Capacity', fact: 'An action needs its full cost; Francs never go below 0', match: [/Hire an Igor.*You have at least 4 fr\./] },
  { id: 'workers-public', section: 'Overview', fact: 'Everything except objectives and deck order is public', match: [] },
  { id: 'no-trading', section: 'Overview', fact: 'There is no trading', match: [] },
  // Day actions
  { id: 'medicine', section: 'Day actions', fact: 'Practice medicine: gain 3 fr., +1 with Medical Expertise', match: [/Practice medicine.*Gain 3 fr\. \(\+1 per Medical Expertise\)/] },
  { id: 'research', section: 'Day actions', fact: 'Conduct research: pay 2 fr., take a market card', match: [/Conduct research.*Pay 2 fr\..*from the market/] },
  { id: 'research-refill', section: 'Day actions', fact: 'The market refills from the deck at once', match: [/Conduct research.*draw science to the site just moved from/] },
  { id: 'research-publish', section: 'Day actions', fact: 'You may publish the card you just gained', match: [/Conduct research.*to the published science.*or pass/] },
  { id: 'specimens', section: 'Day actions', fact: 'Buy specimens: pay 2 fr., draw 3 parts, keep one, discard the rest', match: [/Buy specimens.*Pay 2 fr\.; draw part to the specimens \(×3\).*discard the specimens/] },
  { id: 'charity', section: 'Day actions', fact: 'Donate to charity: pay 3 fr., suspicion −2, only while suspicion is above 0', match: [/Donate to charity.*suspicion is more than 0.*Pay 3 fr\.; lower suspicion by 2/] },
  { id: 'hire', section: 'Day actions', fact: 'Hire an Igor: pay 4 fr.', match: [/Hire an Igor.*Pay 4 fr\./] },
  { id: 'garrison', section: 'Day actions', fact: 'Garrison the watch: Igors only, no cost, no immediate effect', match: [/Garrison the watch\*\* \| Igor \| 3 \| — \| — \|/] },
  { id: 'locations', section: 'Day actions', fact: 'Each space has a location (Hospital, University, ...)', match: [] },
  // Night actions
  { id: 'prepare-who', section: 'Night actions', fact: 'Prepare resurrection: Scientists only', match: [/Prepare resurrection\*\* \| Scientist \|/] },
  { id: 'prepare-full-set', section: 'Night actions', fact: 'Lay out a full set of six parts from your hand on the body slots', match: [/Prepare resurrection.*from your hand.*to the next slot.*repeat until you are prepared/] },
  { id: 'full-set-shape', section: 'Body parts', fact: 'A full set is two arms, two legs, a chest and a head', match: [/slots are: arm, arm, leg, leg, chest, head/] },
  { id: 'vitality-10', section: 'Resurrection', fact: 'Vitality of the parts plus science must be at least 10', match: [/Can Still Live.*vit.*Galvanic Mastery.*is at least 10/] },
  { id: 'sell', section: 'Night actions', fact: 'Sell parts: discard 2 parts, gain 7 fr., suspicion +1', match: [/Sell parts.*Discard from hand \(2 times\), then gain 7 fr\.; raise suspicion by 1/] },
  { id: 'experiments', section: 'Night actions', fact: 'Conduct experiments: discard 2 parts, draw 2 science, suspicion +1, may publish', match: [/Conduct experiments.*Discard from hand \(2 times\), then draw science .*\(×2\); raise suspicion by 1.*published science/] },
  { id: 'graves', section: 'Night actions', fact: 'Rob graves: draw 2 parts, suspicion +1', match: [/Rob graves.*Draw part into hand \(×2\); raise suspicion by 1/] },
  { id: 'transmute', section: 'Night actions', fact: 'Transmutation: discard 1 part, draw 1, no suspicion', match: [/Transmutation.*Discard from hand, then draw part into hand \|/] },
  { id: 'letters', section: 'Night actions', fact: 'Steal letters: only with Purloined Letters; see another player\'s objective, secretly', match: [/Steal letters.*You have Purloined Letters.*show the piece .* to you/] },
  { id: 'sacrifice', section: 'Night actions', fact: 'Sacrifice an Igor: Igors only, with Willing Subject; the Igor is destroyed; draw 4 parts', match: [/Sacrifice an Igor\*\* \| Igor \|.*Willing Subject.*Remove the piece.*draw part into hand \(×4\)/] },
  { id: 'rest', section: 'Night actions', fact: 'Rest: you go first next round', match: [/Rest\*\*.*You become the \*rester\*/, /set \*first\* to \*rester\* if \*rester\* is more than 0/] },
  // Body parts and science
  { id: 'reshuffle', section: 'Body parts', fact: 'An empty part deck is replaced by the shuffled discard pile', match: [/If the part deck is empty, move every card in the discard pile to the part deck/] },
  { id: 'hand-public', section: 'Body parts', fact: 'Parts in hand are face up, with no limit', match: [] },
  { id: 'science-permanent', section: 'Science', fact: 'Science cards are permanent and every copy applies', match: [/every copy that applies counts/] },
  { id: 'published-all', section: 'Science', fact: 'A published card applies to every player', match: [/their science or the published science/] },
  { id: 'publish-now', section: 'Science', fact: 'Publish at once or never', match: [] },
  { id: 'market-shrinks', section: 'Science', fact: 'The science deck is never reshuffled; the market shrinks', match: [] },
  // Resurrection
  { id: 'initiative-order', section: 'Resurrection', fact: 'Attempts resolve in order from the first player', match: [/Next Attempt.*seat \(\*first\*, \*attempt\*\) plays next/] },
  { id: 'humanity-roll', section: 'Resurrection', fact: 'Humanity roll: d20 plus every Humanity die on the parts and science', match: [/Humanity Roll.*Roll d20 \+ the humanity die of .*body slots \+ d4 per Sentimental Education/] },
  { id: 'negative-dice', section: 'Resurrection', fact: 'Negative dice are subtracted', match: [/Dice Total.*0 − the count of the card if the subtracts of the card is 1/] },
  { id: 'humanity-20', baseline: true, section: 'Resurrection', fact: '20 or more succeeds', match: [/dice total is at least 20, stable/] },
  { id: 'parts-spent', section: 'Resurrection', fact: 'The six parts are discarded either way', match: [/Stable\*\*\*.*spend body/, /Monstrous\*\*\*.*spend body/] },
  { id: 'stable-ends-at-dawn', section: 'Resurrection', fact: 'A stable Creature ends the game at dawn', match: [/Dawn\*\*\*.*\*stable\* is more than 0, game over 3/] },
  { id: 'monster-chain', section: 'Control', fact: 'A monster starts a control chain with its creator', match: [/Monstrous\*\*\*.*you become the \*creator\*/, /seat \(\*creator\*, \*chain\*\) plays next/] },
  // Control
  { id: 'garrison-to-try', section: 'Control', fact: 'Only players with an Igor on Garrison the watch may try to subdue', match: [/worker on \*Garrison the watch\*.*subdue or decline/] },
  { id: 'neural', section: 'Control', fact: 'Neural Conditioning: subdue your own monster without a garrison', match: [/Neural Conditioning.*you can subdue even if you don't have a worker on \*Garrison the watch\*, when you are the \*creator\*/] },
  { id: 'control-roll', section: 'Control', fact: 'Control roll: d20 +3 per Restraining Apparatus +d6 per Mesmerism', match: [/Control Roll.*Roll d20 \+ 3 per Restraining Apparatus \+ d6 per Mesmerism/] },
  { id: 'control-14', section: 'Control', fact: '14 or more succeeds', match: [/dice total is at least 14, subdued/] },
  { id: 'subdue-result', section: 'Control', fact: 'A subdued monster is destroyed; suspicion +1', match: [/Subdued\*\*\*.*Remove the piece at the monster; raise suspicion by 1/] },
  { id: 'let-pass', section: 'Control', fact: 'Letting it pass: suspicion +2, and the chain moves on', match: [/Decline\*\*\*.*raise suspicion by 2.*next in chain/] },
  { id: 'unleashed', section: 'Control', fact: 'Back at the creator unsubdued, the monster is unleashed and the game ends', match: [/Next In Chain\*\*\*.*\*chain\* is at least the number of players, game over 2/] },
  { id: 'steady-nerve', section: 'Control', fact: 'Steady Nerve: reroll a failed control roll once', match: [/Steady Nerve.*less than 14.*reroll control/] },
  { id: 'second-spark', section: 'Science', fact: 'Second Spark: reroll a failed Humanity roll once', match: [/Second Spark.*less than 20.*reroll humanity/] },
  { id: 'reroll-any-dice', section: 'Control', fact: 'A reroll may reroll any of the dice, keeping the rest', match: [/Reroll\*\*\*.*Choose one of the dice row.*state of that site is 1/] },
  // Suspicion and the end
  { id: 'mob-10', section: 'Suspicion', fact: 'At suspicion 10 the mob forms and the game ends', match: [/game ends as soon as .*suspicion is at least 10/] },
  { id: 'suspicion-cap', section: 'Suspicion', fact: 'Suspicion runs from 0 to 10', match: [/Raise Suspicion.*10 − suspicion/, /Lower Suspicion.*the larger of 0/] },
  { id: 'mob-unleash', section: 'End', fact: 'If letting a monster pass brings the mob, it still counts as an unleashing', match: [/Decline\*\*\*.*if suspicion is at least 10, game over 2/] },
  { id: 'dawn-rotate', baseline: true, section: 'Dawn', fact: 'If nobody rested, the first player moves one seat clockwise', match: [/else seat \(\*first\*, 1\)/] },
  { id: 'dawn-workers', section: 'Dawn', fact: 'At dawn every worker returns', match: [/Dawn\*\*\*.*clear the action spaces; scientists home/] },
  { id: 'win-prometheus', section: 'Objectives', fact: 'Prometheus wins if their Creature is the only one this round', match: [/Prometheus\*\* \|.*\*stable\* is exactly 1 and they have a Creature/] },
  { id: 'win-visionary', section: 'Objectives', fact: 'The Visionary wins if two or more Creatures became stable', match: [/Visionary\*\* \|.*\*stable\* is 2 or more/] },
  { id: 'win-inquisitor', section: 'Objectives', fact: 'The Inquisitor wins when the mob forms', match: [/Inquisitor\*\* \|.*suspicion is at least 10/] },
  { id: 'win-unleasher', section: 'Objectives', fact: 'Every Unleasher wins when a monster is unleashed', match: [/Unleasher\*\* \|.*Next In Chain/] },
  { id: 'undealt-loses', section: 'Objectives', fact: 'If the matching role was not dealt, everyone loses', match: [] },
  { id: 'reveal', section: 'End', fact: 'At the end, every objective and the unseen card are revealed', match: [/Game Over\*\*\*.*reveal/, /Reveal\*\*\*.*objective pool/] },
];

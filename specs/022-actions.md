# 022 — Action spaces

Each space specifies phase, capacity, workers and effect. Players must meet all prerequisites and pay in full. Numbers are tunable defaults (specs 010 and 016).

## Design principle: day is steady, night is risky

- **Day** offers predictable, moderate returns and choice, usually costs Francs and never raises suspicion.
- **Night** usually costs no Francs and adds 1 suspicion. Blind draws offer slightly higher returns with greater variance. Transmutation and science spaces add none. Giving exclusive spaces suspicion made Inquisitor victories too easy.

Graves mirrors specimens, selling mirrors medicine and experiments mirror research. Spending parts improves returns. Balance Igor work across phases (spec 016).

Actions never roll dice. Mob defence can interrupt play (spec 020).

## Capacity

Capacity is unlimited (`null`), fixed or tiered by minimum player count. “2/3” means `{ 3: 2, 5: 3 }`.

## Worker permissions

Both workers may use every space except the restrictions below.

## Unlocked spaces

Only players with the unlocking science (held or published) may use a padlocked space (spec 023). Each has one slot. Set tiles aside until first unlocked. The browser always shows them.

## Day actions

| ID | Name | Location | Capacity | Effect |
|---|---|---|---:|---|
| medicine | Practice medicine | Hospital | unlimited | Gain 3 fr., +1 per Medical Expertise card held. |
| research | Conduct research | University | 2/3 | Pay 2 fr. Take any science card from the market (spec 023). |
| specimens | Buy specimens | Anatomical supplier | 2/3 | Pay 2 fr. Draw 3 body parts, +1 per Resurrectionist Contacts card held, and keep one (spec 024). |
| charity | Donate to charity | Town hall | 2/3 | Buy 1 unit: pay 3 fr., suspicion −2 (more with Parish Benefactor), minimum 0. Only legal while suspicion is above 0. |
| hire | Hire an Igor | Tavern | 2/3 | Pay 4 fr. Gain one Igor, who can act at once. At most three Igors per player, counting the starting one; four with Loyal Retainers. |
| garrison | Garrison the watch | Watch house | 3 | Igors only. No cost or immediate effect. Lets the player try to disperse mobs and subdue monsters this round (spec 025). |

## Night actions

| ID | Name | Location | Capacity | Effect |
|---|---|---|---:|---|
| prepare | Prepare resurrection | Private laboratory | unlimited | Scientists only. Lay out a full set of body parts with Vitality at least the threshold; attempt a resurrection in this round's resolution (spec 025). |
| sell | Sell parts | Back alley | 2/3 | Discard exactly 2 chosen body parts. Gain 7 fr. Suspicion +1. |
| experiment | Conduct experiments | Private laboratory | 2/3 | Discard exactly 2 chosen body parts. Draw 2 science cards from the deck and keep both. Suspicion +1. |
| graves | Rob graves | Graveyard | 2/3 | Draw 2 body parts. Suspicion +1. |
| transmute | Transmutation | Alchemist's cellar | 2/3 | Discard exactly 1 chosen body part, then draw 1. No suspicion. |
| letters | Steal letters | Post office | 1 | Unlocked by Purloined Letters. Choose another player whose objective you have not seen, and see it privately (spec 020). No suspicion. |
| sacrifice | Sacrifice an Igor | Dissecting room | 1 | Igors only; unlocked by Willing Subject. The placed Igor is destroyed. Draw 4 body parts. No suspicion. |
| rest | Rest | Home | 1 | The player goes first next round (spec 021). |

## Suspicion from actions

Apply configured `suspicion` (non-negative integer, default 1 for risky actions) last. Log the player and check the threshold immediately (spec 020).

## Details

**Specimens.** Draw publicly up to the indicated count. Keep one via `PICK_PART` before continuing and discard the rest (spec 011). Specimens, Graves and Sacrifice require a nonempty deck or discard pile.

**Graves.** Draw up to two parts into hand before raising suspicion.

**Sell.** Discard before collecting payment.

**Experiment.** Discard first. The science deck or its discard pile must contain a card. Draw publicly, reshuffling the discard pile if the deck runs out, and taking just one if only one remains (spec 023).

**Charity.** An action buys 1 to a configured maximum of units, default 1, each at the configured price and reduction; never more than the player can afford or than it takes to reach 0. With a maximum above 1, the player chooses `units` (spec 011).

**Transmutation.** The player discards 1 part from their hand, then draws 1 into it (spec 024). Discard comes first, so a reshuffle may return that part. It needs 1 part in hand.

**Hire.** **Ruling:** a hired Igor can act at once, by day or that night, and may itself hire.

**Letters.** The player names the target publicly, then sees their objective card alone. A player who has seen every other player's objective can't use the space. The unseen card is never shown.

**Sacrifice.** Remove the Igor permanently before drawing up to four parts. A replacement may be hired.

**Prepare.** Commit two arms, two legs, chest and head from hand publicly and irreversibly to body slots. Include Vitality science when checking eligibility at placement (spec 025).

**Garrison.** The Igor remains on watch until dawn (specs 020 and 025).

There is no trading between players.

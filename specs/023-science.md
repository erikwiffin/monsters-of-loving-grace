# 023 — Science

Science is permanent. Francs and body parts, the other two primary resources, are consumable.

Every science effect is positive. Held cards help their owner and published cards help everyone.

## Kinds of card

The deck contains four kinds of science.

| Kind | What it does | Copies in the deck |
|---|---|---|
| Vitality | Adds a fixed positive number to the holder's Vitality total (spec 025) | Several of each |
| Humanity | Adds a positive die (d4, d6, d8, …) to the holder's Humanity roll | Several of each |
| Control | Adds a positive fixed number or a positive die to the holder's control rolls | Several of each |
| Other | Makes an action better, or unlocks something new, such as an action space only its holder may use | One of each |

## Default catalogue

| ID | Name | Kind | Copies | Effect |
|---|---|---|---:|---|
| anatomy | Comparative Anatomy | Vitality | 5 | Vitality +1 |
| galvanism | Galvanic Mastery | Vitality | 4 | Vitality +2 |
| voltaic | Voltaic Pile | Vitality | 2 | Vitality +3 |
| sentiment | Sentimental Education | Humanity | 4 | Humanity +d4 |
| philosophy | Moral Philosophy | Humanity | 4 | Humanity +d6 |
| theology | Natural Theology | Humanity | 2 | Humanity +d8 |
| restraint | Restraining Apparatus | Control | 3 | Control +3 |
| mesmerism | Mesmerism | Control | 3 | Control +d6 |
| medicine | Medical Expertise | Other | 1 | +1 fr. from Practice medicine, for any of the holder's workers |
| lectures | Public Lectures | Other | 1 | When the holder conducts research, suspicion falls by 1, to a minimum of 0, after the card is taken |
| benefactor | Parish Benefactor | Other | 1 | Each charity unit the holder buys removes 1 more suspicion |
| neurology | Neural Conditioning | Other | 1 | The holder gets one extra try to subdue their *own* monster, even without a garrisoned Igor (spec 025) |
| retainers | Loyal Retainers | Other | 1 | The holder may employ one more Igor: four by default (spec 021) |
| purloined | Purloined Letters | Other | 1 | Unlocks Steal letters for the holder (spec 022) |
| spark | Second Spark | Other | 1 | When the holder's Humanity roll fails, they may reroll any of its dice once (spec 025) |
| nerve | Steady Nerve | Other | 1 | When the holder's control roll fails, they may reroll any of its dice once (spec 025) |
| subject | Willing Subject | Other | 1 | Unlocks Sacrifice an Igor for the holder (spec 022) |
| contacts | Resurrectionist Contacts | Other | 1 | Buy specimens draws 1 more body part for the holder: 4 by default (spec 022) |

The deck holds 37 cards. Effects are defined as data (spec 010), not scripts, and every copy count is configuration. A type with no cards in the deck is never seen.

## Market and deck

Shuffle the science deck at setup and deal four face-up market cards. **Ruling:** a card taken by research is not replaced: its slot stays empty until dawn. At every dawn that doesn't end the game, discard the untaken market cards, then deal four new ones.

Whenever a card must be drawn, for the market or for experiments, and the deck is empty, shuffle the discard pile into a new deck and continue. If both run out, the market is short. Held and published cards never return to the deck.

Experiments draw from the top of the deck instead of the market, and the player keeps every card drawn (spec 022). The deck order is hidden; its size and the discard pile are public.

The research action may take any card in the market, and is unavailable only when the market is empty.

## Publishing

After research or experiments, the player publicly chooses any subset of the new cards to publish with `PUBLISH_SCIENCE` (spec 011). This choice is immediate and final. If experiments raise a mob, resolve it first. Dispersing it restores the publication choice. Arrest ends the game without publication.

Move published cards to the village board. They belong to nobody but count as held by everyone, including the publisher, for the rest of the game. For each type, roll personally held cards before published copies (spec 025).

**Ruling:** publishing lets the table coordinate against the Unleasher, by publishing Humanity and control science. It is configuration: `publishScience` is `true` (the default), `false`, or a list of the kinds of card that may be published; cards of other kinds are kept without a decision.

## Holding cards and stacking

A player may hold any number of cards, including several copies of the same type. **Every card held, and every published card, applies its effect in full.** For example:

- With two Galvanic Mastery and one Comparative Anatomy, the player adds +5 to Vitality.
- With two Moral Philosophy, the player adds two separate d6 to the Humanity roll.
- With Restraining Apparatus and Mesmerism, each control roll is d20 + 3 + d6.
- Holding one Moral Philosophy, with two more published, the player adds three d6 to the Humanity roll.
- With Neural Conditioning published, every player gets one extra try at their own monster.
- With Willing Subject published, every player may sacrifice an Igor.

Cards of the Other kind are singletons, so no player holds two of them. Every card a player holds is public, kept face up beside their player sheet, and shown for every player. Published cards are public too, face up on the village board.

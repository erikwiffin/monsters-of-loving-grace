#!/usr/bin/env node
// Writes ludii/monsters-of-loving-grace.lud from the engine's configuration.
//
//   node ludii/generate-lud.mjs [--config overrides.json] [output.lud]
//
// The rules below are hand-written Ludii; only the catalogue (pieces, card
// effects, deck contents) and the numbers (prices, capacities, thresholds) are
// filled in from src/engine/data.js, so the port stays in step with the engine.
// --config takes the same overrides as bin/simulate.mjs; playerCount only picks
// the default, because the .lud offers 3-6 players as an option.

import { readFileSync, writeFileSync } from 'node:fs';
import { resolveConfig } from '../src/engine/index.js';

const args = process.argv.slice(2);
const ci = args.indexOf('--config');
const C = resolveConfig(ci >= 0 ? JSON.parse(readFileSync(args.splice(ci, 2)[1], 'utf8')) : {});

// ---------------------------------------------------------------- catalogue
const camel = (s) => s.split(/[_\s]+/).map((w) => w[0].toUpperCase() + w.slice(1)).join('');
const TYPE_CODE = { arm: 1, leg: 2, chest: 3, head: 4 };
const PARTS = Object.entries(C.partVariants)
  .map(([id, v]) => {
    const vit = v.effects.find((e) => e.attribute === 'vitality');
    const hum = v.effects.find((e) => e.attribute === 'humanity');
    return { id, piece: camel(id), type: v.type, copies: v.copies, vit: vit ? vit.amount : 0, hum: hum ? hum.sign * hum.die : 0 };
  })
  .sort((a, b) => TYPE_CODE[a.type] - TYPE_CODE[b.type]);
const SCI = Object.entries(C.science).map(([id, s]) => {
  const fx = (kind, attr) => s.effects.find((e) => e.kind === kind && (!attr || e.attribute === attr));
  const ctl = fx('control');
  return {
    id, piece: camel(s.name), copies: s.copies, text: s.text, kind: s.kind,
    vit: fx('resurrection', 'vitality')?.amount ?? 0,
    hum: fx('resurrection', 'humanity')?.die ?? 0,
    ctlBonus: ctl && ctl.op === 'fixed' ? ctl.amount : 0,
    ctlDie: ctl && ctl.op === 'die' ? ctl.die : 0,
    medicine: fx('medicineBonus')?.amount ?? 0,
    charity: fx('charityBonus')?.amount ?? 0,
    calm: fx('researchCalm')?.amount ?? 0,
    subdue: fx('subdueOwn') ? 1 : 0,
  };
});
const A = C.actions;
const ACTIONS = Object.keys(A);
const VTH = C.resurrection.thresholds.vitality, HTH = C.resurrection.thresholds.humanity;
const SMAX = C.suspicionMax, CTL = C.control;
const total = (xs) => xs.reduce((n, x) => n + x.copies, 0);
if (total(PARTS) > 60 || total(SCI) > 60 || PARTS.length > 30 || SCI.length > 12 || ACTIONS.length > 12) throw new Error('catalogue too large for the board layout');
if (A.charity.maxUnits > 1) throw new Error('charity maxUnits > 1 is not supported by the Ludii port');
const maxCopies = Math.max(...SCI.filter((s) => s.hum || s.ctlDie).map((s) => s.copies));

// ---------------------------------------------------------------- helpers
const tier = (spec) => {
  if (typeof spec === 'number') return String(spec);
  const keys = Object.keys(spec).map(Number).sort((a, b) => a - b);
  return keys.slice(1).reduce((e, k) => `(if (>= (count Players) ${k}) ${spec[k]} ${e})`, String(spec[keys[0]]));
};
const cap = (a) => (a.capacity === null ? (a.phase === 'day' ? `(* ${1 + C.maxIgors} (count Players))` : '(count Players)') : tier(a.capacity));
const run = (start, n) => (n === 1 ? String(start) : `(sites {${start}..${start + n - 1}})`);
const deck = (cards, start) => cards.map((c) => { const s = run(start, c.copies); start += c.copies; return `(place "${c.piece}" ${s})`; });
const map = (name, rows, value) => {
  const pairs = rows.map((r) => `(pair (id "${r.piece}") ${value(r)})`);
  const lines = [];
  for (let i = 0; i < pairs.length; i += 4) lines.push(pairs.slice(i, i + 4).join(' '));
  return `(map "${name}" {\n            ${lines.join('\n            ')}\n        })`;
};
const repeat = (n, s) => Array(n).fill(s).join(' ');
function placement(id, cond, effect) {
  const a = A[id];
  const who = a.scientist === false ? 'IgorOnly' : a.igor === false ? 'ScientistOnly' : 'Anyone';
  return `("${who}" ${ACTIONS.indexOf(id)} ${cap(a)}   // ${a.name}\n                ${cond}\n                ${effect})`;
}

// Player blocks: player p's two rows start at site 600 + 60(p - 1).
const block = (p) => 600 + 60 * (p - 1);
function roleCounts(n) {
  const unl = typeof C.unleashers === 'number' ? C.unleashers
    : Number(Object.entries(C.unleashers).filter(([k]) => n >= Number(k)).sort((a, b) => b[0] - a[0])[0][1]);
  const vis = n >= C.visionaryMinPlayers ? 1 : 0;
  return { Prometheus: n - unl - vis, Visionary: vis, Inquisitor: 1, Unleasher: unl };
}
function playerOption(n) {
  let site = 196;
  const pool = Object.entries(roleCounts(n)).filter(([, k]) => k > 0)
    .map(([r, k]) => { const s = run(site, k); site += k; return `(place "${r}" ${s})`; }).join(' ');
  const equip = Array.from({ length: n }, (_, k) => {
    const p = k + 1, b = block(p);
    return `(place "Scientist${p}" ${b + 45}) (place "Igor${p}" ${b + 46} count:${C.startingIgors}) (place "Coin" ${b + 43} count:${C.startingMoney})`;
  }).join('\n            ');
  const payoffs = Array.from({ length: n }, (_, k) => `(payoff P${k + 1} (toFloat ("Won" ${k + 1})))`).join(' ');
  return `    (item "${n}" <${n}>
        <(start {
            ("Decks")
            ${pool}
            ${equip}
        })>
        <(payoffs {${payoffs}})>
        "${n} players.")${n === C.playerCount ? '*' : ''}`;
}

// Science effects written out per card, e.g. (* 3 ("Holds" #1 "RestrainingApparatus")).
const holds = (s) => `("Holds" #1 "${s.piece}")`;
const times = (n, e) => (n === 1 ? e : `(* ${n} ${e})`);
const sumOf = (terms) => (terms.length === 0 ? '0' : terms.length === 1 ? terms[0] : `(+ {${terms.join(' ')}})`);
const sciBonus = (key) => sumOf(SCI.filter((s) => s[key]).map((s) => times(s[key], holds(s))));
const sciDice = (key) => SCI.filter((s) => s[key]).map((s) => `("Rolls" ${holds(s)} ${s[key]})`);
const sign = (x) => (x > 0 ? `+${x}` : String(x));
const partTable = PARTS.map((p) => `//   ${p.piece.padEnd(18)} ${p.type.padEnd(5)} x${p.copies}   Vitality ${sign(p.vit).padEnd(3)}${p.hum ? ` Humanity ${p.hum > 0 ? '+' : '-'}d${Math.abs(p.hum)}` : ''}`).join('\n');
const sciTable = SCI.map((s) => `//   ${s.piece.padEnd(22)} x${s.copies}   ${s.text}`).join('\n');
const publishable = C.publishScience === true ? '("Occupied" ("Bench"))'
  : `(forEach ("Occupied" ("Bench")) if:(= 1 (mapEntry "Publishable" (what at:(site)))))`;

// ---------------------------------------------------------------- the game
const lud = `// Monsters of Loving Grace, for the Ludii general game system.
//
// Generated by ludii/generate-lud.mjs from the engine configuration: edit the
// generator, not this file. The rules of record live in src/engine/ and specs/.
//
// Each player is secretly Prometheus, the Visionary, the Inquisitor or an
// Unleasher. By day workers earn money and buy body parts and science; by night
// they rob graves, sell parts, experiment and prepare resurrections, raising
// village suspicion. A resurrection's Humanity roll makes a stable Creature or a
// monster, which garrisoned players may try to subdue.
//
// BODY PARTS (${total(PARTS)} cards)
${partTable}
// SCIENCE (${total(SCI)} cards; a card held, or published, always applies)
${sciTable}

//------------------------------------------------------------------------------
// The board is a 32 x 30 grid of sites (site = 30 * row + column).
//   rows 0-1    body-part deck: one card per site, drawn at random
//   rows 2-3    discard pile: one card per site
//   rows 4-5    science deck: one card per site, drawn at random
//   row 6       180-183 science market, 185-187 specimens on offer,
//               189-190 science just gained, 192 suspicion, 194 monster,
//               196+ objective cards (hidden; the one left over is never dealt)
//   row 7       published science, a stack per type
//   rows 8-19   the action spaces, one row each, in this order:
//               ${ACTIONS.map((id, i) => `${i} ${id}`).join(', ')}
//   rows 20+    two rows per player p, from site 600 + 60(p - 1):
//               +0..   hand of body parts, a stack per kind
//               +30..  science held, a stack per type
//               +43 money, +45 Scientist, +46 Igors, +48 objective (hidden),
//               +50 passed, +52 stable Creature, +54..+59 body slots
//               (arm, arm, leg, leg, chest, head)

(define "PartDeck" (sites {0..59}))
(define "DiscardPile" (sites {60..119}))
(define "ScienceDeck" (sites {120..179}))
(define "Market" (sites {180..183}))
(define "Specimens" (sites {185..187}))
(define "Bench" (sites {189 190}))
(define "SuspicionSite" 192)
(define "MonsterSite" 194)
(define "ObjectivePool" (sites {196..202}))
(define "Space" (sites Row (+ 8 #1)))
(define "ActionSpaces" (sites {240..599}))

(define "Block" (+ 600 (* 60 (- #1 1))))
(define "HandRow" (sites Row (+ 20 (* 2 (- #1 1)))))
(define "SheetRow" (sites Row (+ 21 (* 2 (- #1 1)))))
(define "BodySlots" (forEach ("SheetRow" #1) if:(>= (column of:(site)) 24)))
(define "HandSite" (+ ("Block" #1) (- #2 (id "${PARTS[0].piece}"))))
(define "ScienceSite" (+ {("Block" #1) 30 (- #2 (id "${SCI[0].piece}"))}))
(define "PublishedSite" (+ 210 (- #1 (id "${SCI[0].piece}"))))
(define "Purse" (+ ("Block" #1) 43))
(define "ScientistHome" (+ ("Block" #1) 45))
(define "IgorHome" (+ ("Block" #1) 46))
(define "ObjectiveSite" (+ ("Block" #1) 48))
(define "PassedSite" (+ ("Block" #1) 50))
(define "CreatureSite" (+ ("Block" #1) 52))

(define "Decks"
    ${deck(PARTS, 0).join('\n    ')}
    ${deck(SCI, 120).join('\n    ')})

//------------------------------------------------------------------------------
// Quantities

(define "Occupied" (intersection #1 (sites Occupied by:All)))
(define "FirstEmpty" (regionSite (intersection #1 (sites Empty)) index:0))
(define "Money" (count at:("Purse" #1)))
(define "Suspicion" (count at:("SuspicionSite")))
(define "Igors" (count Pieces #1 "Igor"))
(define "PartsInHand" (count Pieces Shared in:("HandRow" #1)))
(define "Garrisoned" (> (count Sites in:(intersection ("Space" ${ACTIONS.indexOf('garrison')}) (sites Occupied by:Mover))) 0))
(define "Prepared" (= 6 (count Sites in:("Occupied" ("BodySlots" #1)))))
(define "Seat" (+ 1 (% (+ (- #1 1) #2) (count Players))))
// Copies of science card #2 that apply to player #1: held, or published.
(define "Holds" (+ (count at:("ScienceSite" #1 (id #2))) (count at:("PublishedSite" (id #2)))))
(define "ScienceVitality" ${sciBonus('vit')})
(define "MedicineBonus" ${sciBonus('medicine')})
(define "CharityBonus" ${sciBonus('charity')})
(define "ResearchCalm" ${sciBonus('calm')})
(define "SubdueOwn" ${sciBonus('subdue')})

//------------------------------------------------------------------------------
// Money, suspicion and cards

(define "Gain" (add (piece "Coin") (to ("Purse" (mover))) count:#1))
(define "Pay" (set Count at:("Purse" (mover)) (- ("Money" (mover)) #1)))
(define "RaiseSuspicion"
    (if (> (min #1 (- ${SMAX} ("Suspicion"))) 0)
        (seq {
            (add (piece "Unrest") (to ("SuspicionSite")) count:(min #1 (- ${SMAX} ("Suspicion"))))
            (if (>= ("Suspicion") ${SMAX}) ("Reveal"))   // the mob forms: the game is over
        })))
(define "LowerSuspicion"
    (if (is Occupied ("SuspicionSite"))
        (set Count at:("SuspicionSite") (max 0 (- ("Suspicion") #1)))))

// A shuffled, hidden deck is the same as drawing at random from the cards left.
// When the part deck is empty, the discard pile becomes the new deck.
(define "DrawPart"
    (seq {
        (if (= 0 (count Sites in:("Occupied" ("PartDeck"))))
            (forEach Site ("Occupied" ("DiscardPile")) (fromTo (from (site)) (to (- (site) 60)))))
        (fromTo (from (sites Random ("Occupied" ("PartDeck")) num:1)) (to #1))
    }))
(define "DrawScience" (fromTo (from (sites Random ("Occupied" ("ScienceDeck")) num:1)) (to #1)))
(define "IntoHand" ("HandSite" (mover) (what at:(from))))
(define "Discard" (if (is Occupied #1) (fromTo (from #1) (to ("FirstEmpty" ("DiscardPile"))) count:1)))

//------------------------------------------------------------------------------
// Vitality (spec 025) is a known total, which must reach ${VTH} when a body is
// laid out. Ludii reads a map value of -1 as "no entry", so it is stored plus 10.

(define "Vit" (- (mapEntry "Vitality" (what at:#1)) 10))
(define "SlotsOfType" (forEach ("BodySlots" #1) if:(= (mapEntry "SlotType" (column of:(site))) #2)))
(define "HandOfType" (forEach ("HandRow" #1) if:(and (is Occupied (site)) (= (mapEntry "PartType" (what at:(site))) #2))))
(define "Need" (count Sites in:(intersection ("SlotsOfType" #1 #2) (sites Empty))))
(define "BestOne" (max (results from:("HandOfType" #1 #2) to:0 ("Vit" (from)))))
(define "BestTwo"
    (max (results from:("HandOfType" #1 #2) to:("HandOfType" #1 #2)
        (if (or (!= (from) (to)) (> (count at:(from)) 1)) (+ ("Vit" (from)) ("Vit" (to))) -100))))
// The most Vitality the hand can still add to the empty slots of type #2.
(define "Best"
    (if (= ("Need" #1 #2) 0) 0
        (if (= 0 (count Sites in:("HandOfType" #1 #2))) -100
            (if (= ("Need" #1 #2) 1) ("BestOne" #1 #2) ("BestTwo" #1 #2)))))
(define "CanStillLive"
    (>= (+ {
            (+ (results from:("Occupied" ("BodySlots" #1)) to:0 ("Vit" (from))))
            ("ScienceVitality" #1)
            ("Best" #1 1) ("Best" #1 2) ("Best" #1 3) ("Best" #1 4)
        })
        ${VTH}))
(define "NextSlot" ("FirstEmpty" ("BodySlots" (mover))))

//------------------------------------------------------------------------------
// Dice. "Roll" rolls die #1, subtracting it when #1 is negative; "Rolls" rolls
// it #1 times.

(define "Roll" (if (> #1 0) (value Random (range 1 #1)) (if (< #1 0) (- 0 (value Random (range 1 (- 0 #1)))) 0)))
(define "Rolls" (+ {${Array.from({ length: maxCopies }, (_, k) => `(if (> #1 ${k}) ("Roll" #2) 0)`).join(' ')}}))
(define "HumanityRoll"
    (+ {
        (value Random (range 1 ${C.resurrection.baseDie}))
        (+ (results from:("BodySlots" #1) to:0 ("Roll" (mapEntry "HumanityDie" (what at:(from))))))
        ${sciDice('hum').join('\n        ')}
    }))
(define "ControlRoll"
    (+ {(value Random (range 1 ${CTL.baseDie})) ${sciBonus('ctlBonus')} ${sciDice('ctlDie').join(' ')}}))

//------------------------------------------------------------------------------
// Placing a worker (specs 021, 022): #1 space, #2 the worker's home site,
// #3 capacity, #4 condition, #5 effect.

(define "Place"
    (if (and {(is Occupied #2) (< (count Sites in:("Occupied" ("Space" #1))) #3) #4})
        (move (from #2) (to ("FirstEmpty" ("Space" #1)))
            (then (seq {(set Var "idle" 0) #5})))))
(define "Anyone" (or ("Place" #1 ("ScientistHome" (mover)) #2 #3 #4) ("Place" #1 ("IgorHome" (mover)) #2 #3 #4)))
(define "ScientistOnly" ("Place" #1 ("ScientistHome" (mover)) #2 #3 #4))
(define "IgorOnly" ("Place" #1 ("IgorHome" (mover)) #2 #3 #4))
// The action needs a further choice, step #1 below (discarding #2 parts).
(define "Then" (seq {(set Var "step" #1) (moveAgain)}))
(define "Discarding" (seq {(set Var "step" #1) (set Var "need" #2) (moveAgain)}))

(define "DayActions"
    (if (is Empty ("PassedSite" (mover)))
        (or {
            ${placement('medicine', 'True', `("Gain" (+ ${A.medicine.gain} ("MedicineBonus" (mover))))`)}
            ${placement('research', `(and (>= ("Money" (mover)) ${A.research.cost}) (> (count Sites in:("Occupied" ("Market"))) 0))`,
              `(seq {("Pay" ${A.research.cost}) ("Then" 1)})`)}
            ${placement('specimens', `(and (>= ("Money" (mover)) ${A.specimens.cost}) (> (count Sites in:("Occupied" (union ("PartDeck") ("DiscardPile")))) 0))`,
              `(seq {("Pay" ${A.specimens.cost}) ${repeat(A.specimens.draw, '("DrawPart" ("FirstEmpty" ("Specimens")))')} ("Then" 2)})`)}
            ${placement('charity', `(and (>= ("Money" (mover)) ${A.charity.cost}) (> ("Suspicion") 0))`,
              `(seq {("Pay" ${A.charity.cost}) ("LowerSuspicion" (+ ${A.charity.reduction} ("CharityBonus" (mover))))})`)}
            ${placement('hire', `(and (>= ("Money" (mover)) ${A.hire.cost}) (< ("Igors" Mover) ${C.maxIgors}))`,
              `(seq {("Pay" ${A.hire.cost}) (add (piece (id "Igor" Mover)) (to ("IgorHome" (mover))))})`)}
            ${placement('garrison', 'True', '(set Var "idle" 0)')}
        })))
(define "NightActions"
    (if (is Empty ("PassedSite" (mover)))
        (or {
            ${placement('prepare', '("CanStillLive" (mover))', '("Then" 3)')}
            ${placement('sell', `(>= ("PartsInHand" (mover)) ${A.sell.parts})`, `("Discarding" 4 ${A.sell.parts})`)}
            ${placement('experiment', `(and (>= ("PartsInHand" (mover)) ${A.experiment.parts}) (> (count Sites in:("Occupied" ("ScienceDeck"))) 0))`,
              `("Discarding" 5 ${A.experiment.parts})`)}
            ${placement('graves', '(> (count Sites in:("Occupied" (union ("PartDeck") ("DiscardPile")))) 0)',
              `(seq {${repeat(A.graves.parts, '("DrawPart" ("IntoHand"))')} ("RaiseSuspicion" ${A.graves.suspicion})})`)}
            ${placement('transmute', `(>= ("PartsInHand" (mover)) ${A.transmute.parts})`, `("Discarding" 6 ${A.transmute.parts})`)}
            ${placement('rest', 'True', '(set Var "rester" (mover))')}
        })))

//------------------------------------------------------------------------------
// Choices that complete an action, made by the same player straight away.

(define "FromOccupied" (from ("Occupied" #1)))
(define "AfterDiscard" (seq {(set Var "need" (- (var "need") 1)) (if (= (var "need") 0) #1 (moveAgain))}))
(define "Keep" (if (is Occupied #1) (fromTo (from #1) (to ("ScienceSite" (mover) (what at:#1))))))
(define "KeepAll" (seq {("Keep" 189) ("Keep" 190) (set Var "step" 0)}))
(define "OfferPublishing" ${C.publishScience === false ? '("KeepAll")' : '("Then" 7)'})

(define "FinishAction"
    (if (= (var "step") 1)   // research: take a market card; the market refills
        (move ("FromOccupied" ("Market")) (to ("FirstEmpty" ("Bench")))
            (then (seq {
                ("DrawScience" (last From))
                ("LowerSuspicion" ("ResearchCalm" (mover)))
                ("OfferPublishing")
            })))
    (if (= (var "step") 2)   // specimens: keep one, discard the rest
        (move ("FromOccupied" ("Specimens")) (to ("IntoHand"))
            (then (seq {("Discard" 185) ("Discard" 186) ("Discard" 187) (set Var "step" 0)})))
    (if (= (var "step") 3)   // prepare: lay out arms, legs, chest and head, in slot order
        (do (move (from (forEach ("HandRow" (mover)) if:(and (is Occupied (site))
                        (= (mapEntry "PartType" (what at:(site))) (mapEntry "SlotType" (column of:("NextSlot")))))))
                  (to ("NextSlot"))
                  (then (if ("Prepared" (mover)) (set Var "step" 0) (moveAgain))))
            ifAfterwards:("CanStillLive" (mover)))
    (if (= (var "step") 4)   // sell: discard ${A.sell.parts} parts, gain ${A.sell.gain}
        (move ("FromOccupied" ("HandRow" (mover))) (to ("FirstEmpty" ("DiscardPile")))
            (then ("AfterDiscard" (seq {(set Var "step" 0) ("Gain" ${A.sell.gain}) ("RaiseSuspicion" ${A.sell.suspicion})}))))
    (if (= (var "step") 5)   // experiment: discard ${A.experiment.parts} parts, draw ${A.experiment.cards} science
        (move ("FromOccupied" ("HandRow" (mover))) (to ("FirstEmpty" ("DiscardPile")))
            (then ("AfterDiscard" (seq {
                ${repeat(A.experiment.cards, '("DrawScience" ("FirstEmpty" ("Bench")))')}
                ("RaiseSuspicion" ${A.experiment.suspicion})
                ("OfferPublishing")
            }))))
    (if (= (var "step") 6)   // transmutation: discard ${A.transmute.parts}, then draw
        (move ("FromOccupied" ("HandRow" (mover))) (to ("FirstEmpty" ("DiscardPile")))
            (then ("AfterDiscard" (seq {(set Var "step" 0) ${repeat(A.transmute.draw, '("DrawPart" ("IntoHand"))')}}))))
    // step 7: publish the science just gained, a card at a time, or keep the rest
    ${C.publishScience === false ? '(move Pass (then ("KeepAll")))' : `(or
        (move (from ${publishable}) (to ("PublishedSite" (what at:(from))))
            (then (if (= 0 (count Sites in:("Occupied" ("Bench")))) (set Var "step" 0) (moveAgain))))
        (move Pass (then ("KeepAll"))))`}
    )))))))

//------------------------------------------------------------------------------
// Turns (spec 021): place a worker, or pass for the rest of the phase. A player
// with no legal placement is skipped without passing. When every seat in a row
// has passed or been skipped, the phase ends.

(define "EndOfPhase"
    (seq {
        (set Var "idle" 0)
        (forEach Player (if (is Occupied ("PassedSite" (player))) (remove ("PassedSite" (player)))))
        (if (= (var "phase") 0) ("ScientistsHome") (set Var "attempt" 0))
        (set Var "phase" (+ (var "phase") 1))
        (set NextPlayer (player (var "first")))
    }))
// (id "Scientist" Player) returns the player's number, not the piece, inside
// (forEach Player ...), so each player's piece is found by offset.
(define "ScientistsHome"
    (forEach Player (if (is Empty ("ScientistHome" (player)))
        (add (piece (+ (id "Scientist1") (- (player) 1))) (to ("ScientistHome" (player)))))))
(define "Idle" (seq {(set Var "idle" (+ (var "idle") 1)) (if (>= (var "idle") (count Players)) ("EndOfPhase"))}))
(define "Turn"
    (if (!= (var "step") 0) ("FinishAction")
        (if (can Move #1)
            (or #1 (move Pass (then (seq {(add (piece "Passed") (to ("PassedSite" (mover)))) ("Idle")}))))
            (move Pass (then ("Idle"))))))

//------------------------------------------------------------------------------
// Resolution (spec 025): each prepared body rolls Humanity, in initiative order.
// A monster goes round the table from its creator until someone subdues it.

(define "GameOver" (seq {(set Var "over" #1) ("Reveal")}))
(define "Dawn"
    (if (< ("Suspicion") ${SMAX})
        (if (> (var "stable") 0) ("GameOver" 3)
            (seq {
                (set Var "first" (if (> (var "rester") 0) (var "rester") ("Seat" (var "first") 1)))
                (set Var "rester" 0)
                (set Var "phase" 0)
                (forEach Player
                    (if (is Occupied ("IgorHome" (player)))
                        (set Count at:("IgorHome" (player)) ("Igors" Player))
                        (add (piece (+ (id "Igor1") (- (player) 1))) (to ("IgorHome" (player))) count:("Igors" Player))))
                (forEach Site ("Occupied" ("ActionSpaces")) (remove (site)))
                ("ScientistsHome")
                (set NextPlayer (player (var "first")))
            }))))
(define "NextAttempt"
    (seq {
        (set Var "attempt" (+ (var "attempt") 1))
        (if (>= (var "attempt") (count Players)) ("Dawn") (set NextPlayer (player ("Seat" (var "first") (var "attempt")))))
    }))
(define "NextInChain"
    (seq {
        (set Var "chain" (+ (var "chain") 1))
        (if (>= (var "chain") (count Players)) ("GameOver" 2)   // back to its creator: unleashed
            (set NextPlayer (player ("Seat" (var "creator") (var "chain")))))
    }))
(define "Resurrect"
    (move Pass (then (seq {
        (if (>= ("HumanityRoll" (mover)) ${HTH})
            (seq {(add (piece "Creature") (to ("CreatureSite" (mover)))) (set Var "stable" (+ (var "stable") 1))})
            (seq {(add (piece "Monster") (to ("MonsterSite"))) (set Var "creator" (mover)) (set Var "chain" 0)}))
        ("SpendBody")
        (if (is Empty ("MonsterSite")) ("NextAttempt") (moveAgain))
    }))))
// The six parts are spent, whatever the outcome (spec 024).
(define "SpendBody"
    (seq {${[54, 55, 56, 57, 58, 59].map((k) => `("Discard" (+ ("Block" (mover)) ${k}))`).join(' ')}}))
(define "CanSubdue" (or ("Garrisoned") (and (= (var "creator") (mover)) (> ("SubdueOwn" (mover)) 0))))
(define "Subdue"
    (move Select (from ("MonsterSite"))
        (then (if (>= ("ControlRoll" (mover)) ${CTL.threshold})
            (seq {(remove ("MonsterSite")) ("RaiseSuspicion" ${CTL.subdueSuspicion}) ("NextAttempt")})
            ("NextInChain")))))
(define "Decline"
    (move Pass (then (seq {
        ("RaiseSuspicion" ${CTL.declineSuspicion})
        (if (>= ("Suspicion") ${SMAX}) ("GameOver" 2) ("NextInChain"))   // the mob cannot stop a monster
    }))))

//------------------------------------------------------------------------------
// Objectives (spec 020)

(define "Hide"
    (forEach Player (seq {
        (forEach Site ("ObjectivePool") (set Hidden What at:(site) to:Player))
        (forEach Value min:1 max:(count Players)
            (if (!= (value) (player)) (set Hidden What at:("ObjectiveSite" (value)) to:Player)))
    })))
// A dealt card keeps the hidden flags it had in the pool, so each player is then
// shown their own objective.
(define "ShowOwn" (forEach Player (set Hidden What at:("ObjectiveSite" (player)) False to:Player)))
(define "Reveal"
    (forEach Player (seq {
        (forEach Site ("ObjectivePool") (set Hidden What at:(site) False to:Player))
        (forEach Value min:1 max:(count Players) (set Hidden What at:("ObjectiveSite" (value)) False to:Player))
    })))
(define "Deal" (if (<= #1 (count Players)) (fromTo (from (sites Random ("Occupied" ("ObjectivePool")) num:1)) (to ("ObjectiveSite" #1)))))
(define "Is" (= (what at:("ObjectiveSite" #1)) (id #2)))
(define "Won"
    (if (= (var "over") 2) ("Is" #1 "Unleasher")
        (if (= (var "over") 3)
            (if (= (var "stable") 1) (and ("Is" #1 "Prometheus") (is Occupied ("CreatureSite" #1))) ("Is" #1 "Visionary"))
            ("Is" #1 "Inquisitor"))))   // otherwise the mob formed

//------------------------------------------------------------------------------

(game "Monsters of Loving Grace"
    (players <Players:num>)
    (equipment {
        (board (rectangle 32 30))
        ${PARTS.map((p) => `(piece "${p.piece}" Shared)`).join('\n        ')}
        ${SCI.map((s) => `(piece "${s.piece}" Shared)`).join('\n        ')}
        (piece "Prometheus" Shared) (piece "Visionary" Shared) (piece "Inquisitor" Shared) (piece "Unleasher" Shared)
        (piece "Scientist" Each) (piece "Igor" Each)
        (piece "Coin" Shared) (piece "Unrest" Shared) (piece "Passed" Shared) (piece "Creature" Shared) (piece "Monster" Shared)
        ${map('PartType', PARTS, (p) => TYPE_CODE[p.type])}
        (map "SlotType" {(pair 24 1) (pair 25 1) (pair 26 2) (pair 27 2) (pair 28 3) (pair 29 4)})
        ${map('Vitality', PARTS, (r) => r.vit + 10)}
        ${map('HumanityDie', PARTS, (r) => r.hum)}${Array.isArray(C.publishScience) ? `
        ${map('Publishable', SCI, (s) => (C.publishScience.includes(s.kind) ? 1 : 0))}` : ''}
    })
    (rules
        (meta (passEnd NoEnd))   // a round of passes is ordinary here, not the end of the game
        <Players:start>
        phases:{
            (phase "Setup"
                (play (move Pass (then (seq {
                    ${['phase', 'step', 'need', 'idle', 'rester', 'attempt', 'creator', 'chain', 'stable', 'over'].map((v) => `(set Var "${v}" 0)`).join(' ')}
                    (set Var "first" (value Random (range 1 (count Players))))
                    ("Hide")
                    ${[1, 2, 3, 4, 5, 6].map((p) => `("Deal" ${p})`).join(' ')}
                    ("ShowOwn")
                    ${repeat(C.marketSize, '("DrawScience" ("FirstEmpty" ("Market")))')}
                    (set NextPlayer (player (var "first")))
                }))))
                (nextPhase "Day"))
            (phase "Day" (play ("Turn" ("DayActions"))) (nextPhase (= (var "phase") 1) "Night"))
            (phase "Night" (play ("Turn" ("NightActions"))) (nextPhase (= (var "phase") 2) "Resolution"))
            (phase "Resolution"
                (play
                    (if (is Empty ("MonsterSite"))
                        (if ("Prepared" (mover)) ("Resurrect") (move Pass (then ("NextAttempt"))))
                        (if ("CanSubdue") (or ("Subdue") ("Decline")) (move Pass (then ("NextInChain"))))))
                (nextPhase (= (var "phase") 0) "Day"))
        }
        (end (if (or (> (var "over") 0) (>= ("Suspicion") ${SMAX})) <Players:payoffs>))
    )
)

//------------------------------------------------------------------------------

(option "Players" <Players> args:{<num> <start> <payoffs>} {
${[3, 4, 5, 6].map(playerOption).join('\n')}
})

(metadata
    (info {
        (description "A hidden-role worker-placement game for 3-6 scientists racing to create life, or to see the village destroyed.")
        (rules "Each player is secretly Prometheus, the Visionary, the Inquisitor or an Unleasher. Workers take actions by day and by night; night work raises village suspicion. A prepared body needs Vitality ${VTH}; its Humanity roll (d20 plus part and science dice) must reach ${HTH}, or a monster is made, which garrisoned players may try to subdue (d20 plus control science, ${CTL.threshold} or more). Suspicion ${SMAX} forms the mob.")
        (version "1.3.14")
        (classification "experimental")
    })
)
`;

// ---------------------------------------------------------------- Ludii pitfalls
// A define's name matches its quoted text anywhere, so it must not be reused as
// any other string; and a quoted string that is a strict prefix of a piece name
// does not parse.
const code = lud.replace(/\/\/.*$/gm, '');
const defines = [...code.matchAll(/^\(define "(\w+)"/gm)].map((m) => m[1]);
for (const d of defines) {
  const uses = code.split(`"${d}"`).length - 1, calls = code.split(`("${d}"`).length - 1;
  if (uses !== calls + 1) throw new Error(`define "${d}" collides with a quoted string`);
}
for (const d of defines) if (code.split(`("${d}"`).length === 1) throw new Error(`define "${d}" is never used`);
const pieces = [...lud.matchAll(/\(piece "(\w+)" (?:Shared|Each)\)/g)].map((m) => m[1]);
const strings = new Set([...code.matchAll(/"(\w+)"/g)].map((m) => m[1]).filter((s) => !defines.includes(s)));
for (const s of strings) {
  if (!pieces.includes(s) && !['Igor', 'Scientist'].includes(s) && pieces.some((p) => p.startsWith(s))) throw new Error(`"${s}" is a prefix of a piece name`);
}

const out = args[0] || new URL('./monsters-of-loving-grace.lud', import.meta.url).pathname;
writeFileSync(out, lud);
writeFileSync(out.replace(/\.lud$/, '.layout.json'), JSON.stringify({
  actions: ACTIONS, parts: PARTS, science: SCI, vthreshold: VTH, suspicionMax: SMAX, marketSize: C.marketSize, maxIgors: C.maxIgors,
}, null, 1));
console.log(`wrote ${out} (${lud.split('\n').length} lines, ${lud.length} bytes)`);

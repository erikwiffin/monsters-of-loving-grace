#!/usr/bin/env node
// Writes ludii/monsters-of-loving-grace.lud from the engine's configuration.
//
//   node ludii/generate-lud.mjs [--config overrides.json] [output.lud]
//
// The rules below are hand-written Ludii; only the catalogue (pieces, card
// effects, deck contents), the numbers (prices, capacities, thresholds) and the
// board layout are filled in from src/engine/data.js, so the port stays in step
// with the engine. --config takes the same overrides as bin/simulate.mjs;
// playerCount only picks the default, because the .lud offers 3-6 players.

import { readFileSync, writeFileSync } from 'node:fs';
import { resolveConfig } from '../src/engine/index.js';

const args = process.argv.slice(2);
const ci = args.indexOf('--config');
const C = resolveConfig(ci >= 0 ? JSON.parse(readFileSync(args.splice(ci, 2)[1], 'utf8')) : {});

// ---------------------------------------------------------------- catalogue
const camel = (s) => s.replace(/'/g, '').split(/[_\s]+/).map((w) => w[0].toUpperCase() + w.slice(1)).join('');
const TYPE_CODE = { arm: 1, leg: 2, chest: 3, head: 4 };
const die = (n) => (n > 0 ? `D${n}` : `LessD${-n}`);   // the piece that rolls a die, or subtracts it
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
    specimens: fx('specimensBonus')?.amount ?? 0,
    igors: fx('igorLimit')?.amount ?? 0,
    subdue: fx('subdueOwn') ? 1 : 0,
    rerollHumanity: fx('rerollHumanity') ? 1 : 0,
    rerollControl: fx('rerollControl') ? 1 : 0,
    unlocks: s.effects.filter((e) => e.kind === 'unlockAction').map((e) => e.action),
  };
});
const A = C.actions;
const ACTIONS = Object.keys(A);
const VTH = C.resurrection.thresholds.vitality, HTH = C.resurrection.thresholds.humanity;
const SMAX = C.suspicionMax, CTL = C.control;
const total = (xs) => xs.reduce((n, x) => n + x.copies, 0);
const DICE = [...new Set([C.resurrection.baseDie, CTL.baseDie, ...PARTS.map((p) => p.hum), ...SCI.map((s) => s.hum), ...SCI.map((s) => s.ctlDie)].filter((d) => d > 0))].sort((a, b) => a - b);
const LESS = [...new Set(PARTS.filter((p) => p.hum < 0).map((p) => -p.hum))].sort((a, b) => a - b);   // dice that subtract
const specimenSlots = A.specimens.draw + SCI.reduce((n, s) => n + s.specimens * s.copies, 0);
const maxCopies = Math.max(1, ...SCI.filter((s) => s.hum || s.ctlDie).map((s) => s.copies));
for (const k of ['featuredScience', 'grantedScience']) if (Object.keys(C[k] || {}).length) throw new Error(`${k} is a simulator hook; the Ludii port ignores it`);
if (A.charity.maxUnits > 1) throw new Error('charity maxUnits > 1 is not supported by the Ludii port');

// ---------------------------------------------------------------- layout
// A grid 30 sites wide (site = 30 * row + column). See the comment in the .lud.
const W = 30;
const L = {
  deck: 0, discard: 60, scienceDeck: 120,                 // rows 0-5: one card per site
  market: 180, specimens: 185, bench: 185 + specimenSlots + 1, suspicion: 193, monster: 195, pool: 197,
  published: 210, dice: 240, actions: 270,
};
L.players = L.actions + W * ACTIONS.length;               // two rows per player
const COL = { francs: SCI.length, scientist: SCI.length + 1, igors: SCI.length + 2, objective: SCI.length + 3, passed: SCI.length + 4, creature: SCI.length + 5, body: 24 };
const ROWS = L.players / W + 12;
if (total(PARTS) > 60 || total(SCI) > 60 || PARTS.length > W || COL.creature >= COL.body || L.bench + 1 >= L.suspicion || C.marketSize > 4) throw new Error('catalogue too large for the board layout');
const block = (p) => L.players + 2 * W * (p - 1);
const sheet = (p, col) => block(p) + W + col;

// ---------------------------------------------------------------- helpers
const tier = (spec) => {
  if (typeof spec === 'number') return String(spec);
  const keys = Object.keys(spec).map(Number).sort((a, b) => a - b);
  return keys.slice(1).reduce((e, k) => `(if (>= (count Players) ${k}) ${spec[k]} ${e})`, String(spec[keys[0]]));
};
const cap = (a) => (a.capacity === null ? (a.phase === 'day' ? `(* ${1 + C.maxIgors} (count Players))` : '(count Players)') : tier(a.capacity));
const run = (start, n) => (n === 1 ? String(start) : `(sites {${start}..${start + n - 1}})`);
const deck = (cards, start) => cards.map((c) => { const s = run(start, c.copies); start += c.copies; return `(place "${c.piece}" ${s})`; });
const pairs = (name, rows) => {
  const ps = rows.map(([k, v]) => `(pair ${k} ${v})`);
  const lines = [];
  for (let i = 0; i < ps.length; i += 4) lines.push(ps.slice(i, i + 4).join(' '));
  return `(map "${name}" {\n            ${lines.join('\n            ')}\n        })`;
};
const map = (name, rows, value) => pairs(name, rows.map((r) => [`(id "${r.piece}")`, value(r)]));
const repeat = (n, s) => Array(n).fill(s).join(' ');
const holds = (s, P = '#1') => `("Holds" ${P} "${s.piece}")`;
const times = (n, e) => (n === 1 ? e : `(* ${n} ${e})`);
const sumOf = (terms) => (terms.length === 0 ? '0' : terms.length === 1 ? terms[0] : `(+ {${terms.join(' ')}})`);
const sciBonus = (key) => sumOf(SCI.filter((s) => s[key]).map((s) => times(s[key], holds(s))));
const sciThrows = (key) => SCI.filter((s) => s[key]).map((s) => `("ThrowEach" ${holds(s)} (id "${die(s[key])}"))`);
const cardWith = (key) => SCI.find((s) => s[key]);
const unlockedBy = (id) => SCI.filter((s) => s.unlocks.includes(id));
const partsLeft = '(> (count Sites in:("Occupied" (union ("PartDeck") ("DiscardPile")))) 0)';

function placement(id, cond, effect) {
  const a = A[id];
  const who = a.scientist === false ? 'IgorOnly' : a.igor === false ? 'ScientistOnly' : 'Anyone';
  const keys = unlockedBy(id);
  const unlocked = a.unlock ? [`(> ${sumOf(keys.map((s) => holds(s, '(mover)')))} 0)`] : [];
  const all = [...unlocked, ...(cond === 'True' ? [] : [cond])];
  const condition = all.length === 0 ? 'True' : all.length === 1 ? all[0] : `(and {${all.join(' ')}})`;
  const suspicion = a.suspicion && !['graves', 'sell', 'experiment'].includes(id) ? ` ("RaiseSuspicion" ${a.suspicion})` : '';
  const fx = suspicion ? `(seq {${effect}${suspicion}})` : effect;
  return `("${who}" ${ACTIONS.indexOf(id)} ${cap(a)}   // ${a.name}${a.unlock ? `, unlocked by ${keys.map((s) => s.piece).join(' or ')}` : ''}\n                ${condition}\n                ${fx})`;
}

function roleCounts(n) {
  const unl = typeof C.unleashers === 'number' ? C.unleashers
    : Number(Object.entries(C.unleashers).filter(([k]) => n >= Number(k)).sort((a, b) => b[0] - a[0])[0][1]);
  const vis = n >= C.visionaryMinPlayers ? 1 : 0;
  return { Prometheus: n - unl - vis, Visionary: vis, Inquisitor: 1, Unleasher: unl };
}
function playerOption(n) {
  let site = L.pool;
  const pool = Object.entries(roleCounts(n)).filter(([, k]) => k > 0)
    .map(([r, k]) => { const s = run(site, k); site += k; return `(place "${r}" ${s})`; }).join(' ');
  const equip = Array.from({ length: n }, (_, k) => {
    const p = k + 1;
    return `(place "Scientist${p}" ${sheet(p, COL.scientist)}) (place "Igor${p}" ${sheet(p, COL.igors)} count:${C.startingIgors}) (place "Franc" ${sheet(p, COL.francs)} count:${C.startingMoney})`;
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

const sign = (x) => (x > 0 ? `+${x}` : String(x));
const dieText = (n) => (n > 0 ? `+d${n}` : `-d${-n}`);
const partTable = PARTS.map((p) => `//   ${p.piece.padEnd(18)} ${p.type.padEnd(5)} x${p.copies}   Vitality ${sign(p.vit).padEnd(3)}${p.hum ? ` Humanity ${dieText(p.hum)}` : ''}`).join('\n');
const sciTable = SCI.map((s) => `//   ${s.piece.padEnd(24)} x${s.copies}   ${s.text}`).join('\n');
const publishable = C.publishScience === true ? '("Occupied" ("Bench"))'
  : `(forEach ("Occupied" ("Bench")) if:(= 1 (mapEntry "Publishable" (what at:(site)))))`;

// ---------------------------------------------------------------- display
// Ludii draws a piece with the built-in image whose name best matches the
// piece's; ours match nothing sensible, so cards are drawn as short text.
const COLOUR = { good: '(colour 0 120 0)', bad: '(colour 230 40 40)', plain: '(colour Black)' };
const group = (items, n) => { const out = []; for (let i = 0; i < items.length; i += n) out.push(items.slice(i, i + n).join(' ')); return out.join('\n        '); };
const partLabel = (p) => `${p.type[0].toUpperCase()}${p.vit}`;
const sciLabel = (s) => (s.vit ? `v${s.vit}` : s.hum ? `h${s.hum}` : s.ctlBonus ? `c${s.ctlBonus}` : s.ctlDie ? `cd${s.ctlDie}`
  : s.medicine ? 'med' : s.calm ? 'clm' : s.charity ? 'chr' : s.subdue ? 'own' : s.igors ? 'ig+' : s.specimens ? 'sp+'
    : s.rerollHumanity ? 'rrh' : s.rerollControl ? 'rrc' : s.unlocks.length ? s.unlocks[0].slice(0, 3) : s.piece.slice(0, 3).toLowerCase());
const texts = [
  ...PARTS.map((p) => [p.piece, partLabel(p), p.hum > 0 ? COLOUR.good : p.hum < 0 ? COLOUR.bad : COLOUR.plain]),
  ...SCI.map((s) => [s.piece, sciLabel(s), s.hum ? COLOUR.good : COLOUR.plain]),
  ...DICE.map((d) => [die(d), `d${d}`, COLOUR.plain]),
  ...LESS.map((d) => [die(-d), `-d${d}`, COLOUR.bad]),
  ['Bonus', '+', COLOUR.plain], ['Franc', 'F', COLOUR.plain], ['Unrest', 'S', COLOUR.bad],
  ['Prometheus', 'Pro', COLOUR.plain], ['Visionary', 'Vis', COLOUR.plain], ['Inquisitor', 'Inq', COLOUR.plain], ['Unleasher', 'Unl', COLOUR.plain],
];
const images = [['Scientist', 'king'], ['Igor', 'pawn'], ['Passed', 'flag'], ['Creature', 'heart'], ['Monster', 'dragon'], ['Remains', 'cross']];
const labelRow = (site, text) => `(show Symbol text:"${text}" ${site} scale:1.0)`;
const areaLabels = [
  [L.deck + 59, 'parts'], [L.discard + 59, 'discard'], [L.scienceDeck + 59, 'science'],
  [L.market + 4, 'mkt'], [L.bench + 2, 'new'], [L.suspicion - 1, 'susp'], [L.published + 29, 'publ.'], [L.dice + 29, 'dice'],
  ...ACTIONS.map((id, i) => [L.actions + W * i + 29, id]),
];
const regionColours = [
  [`(sites {${L.deck}..${L.deck + 59}})`, '(colour 240 225 200)'],
  [`(sites {${L.discard}..${L.discard + 59}})`, '(colour 225 225 225)'],
  [`(sites {${L.scienceDeck}..${L.scienceDeck + 59}})`, '(colour 210 225 245)'],
  [`(sites {${L.published}..${L.published + 29}})`, '(colour 215 240 215)'],
  [`(sites {${L.dice}..${L.dice + 29}})`, '(colour 255 250 205)'],
  ...ACTIONS.map((id, i) => [`(sites Row ${L.actions / W + i})`, A[id].phase === 'day' ? (i % 2 ? '(colour 255 245 215)' : '(colour 255 236 190)') : (i % 2 ? '(colour 228 220 245)' : '(colour 215 205 240)')]),
  ...[1, 2, 3, 4, 5, 6].map((p) => [`(sites {${block(p)}..${block(p) + 2 * W - 1}})`, p % 2 ? '(colour 235 245 255)' : '(colour 250 240 250)']),
];

// ---------------------------------------------------------------- the game
const lud = `// Monsters of Loving Grace, for the Ludii general game system.
//
// Generated by ludii/generate-lud.mjs from the engine configuration: edit the
// generator, not this file. The rules of record live in src/engine/ and specs/.
//
// Each player is secretly Prometheus, the Visionary, the Inquisitor or an
// Unleasher. By day workers earn Francs and buy body parts and science; by night
// they rob graves, sell parts, experiment and prepare resurrections, raising
// village suspicion. A resurrection's Humanity roll makes a stable Creature or a
// monster, which garrisoned players may try to subdue.
//
// BODY PARTS (${total(PARTS)} cards; on the board, type and Vitality, green or red for a Humanity die)
${partTable}
// SCIENCE (${total(SCI)} cards; a card held, or published, always applies)
${sciTable}

//------------------------------------------------------------------------------
// The board is a ${ROWS} x ${W} grid of sites (site = ${W} * row + column).
//   rows 0-1    body-part deck, one card per site, drawn at random
//   rows 2-3    discard pile, one card per site
//   rows 4-5    science deck, one card per site, drawn at random
//   row 6       ${L.market}+ science market, ${L.specimens}+ specimens on offer, ${L.bench}+ science just gained,
//               ${L.suspicion} suspicion, ${L.monster} monster, ${L.pool}+ objective cards (hidden)
//   row 7       published science, a stack per type
//   row 8       the dice of the latest roll; a die's count is its face
//   rows 9-${8 + ACTIONS.length}   the action spaces, one row each: ${ACTIONS.map((id, i) => `${i} ${id}`).join(', ')}
//   rows ${L.players / W}+     two rows per player p, from site ${L.players} + ${2 * W}(p - 1): a hand of body
//               parts (a stack per kind), then science held (a stack per type),
//               +${W + COL.francs} Francs, +${W + COL.scientist} Scientist, +${W + COL.igors} Igors, +${W + COL.objective} objective (hidden), +${W + COL.passed} passed,
//               +${W + COL.creature} stable Creature, +${W + COL.body}..+${W + COL.body + 5} body slots (arm, arm, leg, leg, chest, head)

(define "PartDeck" (sites {${L.deck}..${L.deck + 59}}))
(define "DiscardPile" (sites {${L.discard}..${L.discard + 59}}))
(define "ScienceDeck" (sites {${L.scienceDeck}..${L.scienceDeck + 59}}))
(define "Market" (sites {${L.market}..${L.market + C.marketSize - 1}}))
(define "Specimens" (sites {${L.specimens}..${L.specimens + specimenSlots - 1}}))
(define "Bench" (sites {${L.bench}..${L.bench + Math.max(1, A.experiment.cards) - 1}}))
(define "SuspicionSite" ${L.suspicion})
(define "MonsterSite" ${L.monster})
(define "ObjectivePool" (sites {${L.pool}..${L.pool + 6}}))
(define "DiceRow" (sites Row ${L.dice / W}))
(define "Space" (sites Row (+ ${L.actions / W} #1)))
(define "ActionSpaces" (sites {${L.actions}..${L.players - 1}}))

(define "Block" (+ ${L.players} (* ${2 * W} (- #1 1))))
(define "HandRow" (sites Row (+ ${L.players / W} (* 2 (- #1 1)))))
(define "SheetRow" (sites Row (+ ${L.players / W + 1} (* 2 (- #1 1)))))
(define "BodySlots" (forEach ("SheetRow" #1) if:(>= (column of:(site)) ${COL.body})))
// Pieces are declared in column order, so a card's column is its offset from the first.
(define "HandSite" (+ ("Block" #1) (- #2 (id "${PARTS[0].piece}"))))
(define "ScienceSite" (+ {("Block" #1) ${W} (- #2 (id "${SCI[0].piece}"))}))
(define "PublishedSite" (+ ${L.published} (- #1 (id "${SCI[0].piece}"))))
(define "Purse" (+ ("Block" #1) ${W + COL.francs}))
(define "ScientistHome" (+ ("Block" #1) ${W + COL.scientist}))
(define "IgorHome" (+ ("Block" #1) ${W + COL.igors}))
(define "ObjectiveSite" (+ ("Block" #1) ${W + COL.objective}))
(define "PassedSite" (+ ("Block" #1) ${W + COL.passed}))
(define "CreatureSite" (+ ("Block" #1) ${W + COL.creature}))
(define "ObjectiveSites" ("Occupied" (sites {${[1, 2, 3, 4, 5, 6].map((p) => sheet(p, COL.objective)).join(' ')}})))

(define "Decks"
    ${deck(PARTS, L.deck).join('\n    ')}
    ${deck(SCI, L.scienceDeck).join('\n    ')})

//------------------------------------------------------------------------------
// Quantities

(define "Occupied" (intersection #1 (sites Occupied by:All)))
(define "FirstEmpty" (regionSite (intersection #1 (sites Empty)) index:0))
(define "Francs" (count at:("Purse" #1)))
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
(define "SpecimensBonus" ${sciBonus('specimens')})
(define "IgorLimit" (+ ${C.maxIgors} ${sciBonus('igors')}))
(define "SubdueOwn" ${sciBonus('subdue')})
(define "ControlBonus" ${sciBonus('ctlBonus')})

//------------------------------------------------------------------------------
// Francs, suspicion and cards

(define "Gain" (add (piece "Franc") (to ("Purse" (mover))) count:#1))
(define "Pay" (set Count at:("Purse" (mover)) (- ("Francs" (mover)) #1)))
(define "RaiseSuspicion"
    (if (> (min #1 (- ${SMAX} ("Suspicion"))) 0)
        (seq {
            (add (piece "Unrest") (to ("SuspicionSite")) count:(min #1 (- ${SMAX} ("Suspicion"))))
            (if (>= ("Suspicion") ${SMAX}) ("Reveal"))   // the mob forms: the game is over
        })))
(define "LowerSuspicion"
    (if (is Occupied ("SuspicionSite"))
        (set Count at:("SuspicionSite") (max 0 (- ("Suspicion") #1)))))

// Ludii's own (deck) holds only playing cards and is shuffled once, at the
// start, so each deck here is a row of the board. Drawing a random card from
// it is the same as drawing the top card of a shuffled, hidden deck; when the
// part deck is empty, the discard pile becomes the new deck.
(define "DrawPart"
    (seq {
        (if (= 0 (count Sites in:("Occupied" ("PartDeck"))))
            (forEach Site ("Occupied" ("DiscardPile")) (fromTo (from (site)) (to (- (site) ${L.discard - L.deck})))))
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
// Dice (spec 025) are pieces on the dice row: a die's count is its face. A die
// that subtracts is a "Less" piece; a fixed modifier is a "Bonus" stack.

(define "Throw" (add (piece #1) (to ("FirstEmpty" ("DiceRow"))) count:(value Random (range 1 (mapEntry "Faces" #1)))))
(define "ThrowEach" (seq {${Array.from({ length: maxCopies }, (_, k) => `(if (> #1 ${k}) ("Throw" #2))`).join(' ')}}))
(define "ClearDice" (forEach Site ("Occupied" ("DiceRow")) (remove (site))))
(define "DiceTotal"
    (+ (results from:("Occupied" ("DiceRow")) to:0
        (if (= 1 (mapEntry "Subtracts" (what at:(from)))) (- 0 (count at:(from))) (count at:(from))))))
(define "PartDie" (if (!= 0 (mapEntry "HumanityDie" (what at:#1))) ("Throw" (mapEntry "HumanityDie" (what at:#1)))))
(define "HumanityRoll"
    (seq {
        ("ClearDice")
        ("Throw" (id "${die(C.resurrection.baseDie)}"))
        ${Array.from({ length: 6 }, (_, k) => `("PartDie" (+ ("Block" #1) ${W + COL.body + k}))`).join(' ')}
        ${sciThrows('hum').join('\n        ')}
    }))
(define "ControlRoll"
    (seq {
        ("ClearDice")
        ("Throw" (id "${die(CTL.baseDie)}"))
        (if (> ("ControlBonus" #1) 0) (add (piece "Bonus") (to ("FirstEmpty" ("DiceRow"))) count:("ControlBonus" #1)))
        ${sciThrows('ctlDie').join(' ')}
    }))
// After a failed roll, a player with the right science picks dice to reroll, one
// at a time, then rerolls them all (spec 025); #1 settles the roll.
(define "Rerollable" (forEach ("Occupied" ("DiceRow")) if:(and (= 0 (state at:(site))) (> (mapEntry "Faces" (what at:(site))) 0))))
(define "Reroll"
    (or
        (move Select (from ("Rerollable")) (then (seq {(set State at:(last From) 1) (moveAgain)})))
        (move Pass (then (seq {
            (forEach Site (forEach ("Occupied" ("DiceRow")) if:(= 1 (state at:(site))))
                (set Count at:(site) (value Random (range 1 (mapEntry "Faces" (what at:(site)))))))
            (set Var "step" 0)
            #1
        })))))

//------------------------------------------------------------------------------
// Steps: choices that complete an action, made by the same player at once.

(define "TakeMarketCard" 1)
(define "KeepSpecimen" 2)
(define "LayOutBody" 3)
(define "DiscardToSell" 4)
(define "DiscardToExperiment" 5)
(define "DiscardToTransmute" 6)
${C.publishScience === false ? '' : '(define "Publish" 7)\n'}(define "ReadLetters" 8)
(define "RerollHumanity" 9)
(define "RerollControl" 10)
(define "Then" (seq {(set Var "step" #1) (moveAgain)}))
(define "Discarding" (seq {(set Var "step" #1) (set Var "need" #2) (moveAgain)}))

//------------------------------------------------------------------------------
// Placing a worker (specs 021, 022): #1 space, #2 the worker's home site,
// #3 capacity, #4 condition, #5 effect.

(define "Place"
    (if (and {(is Occupied #2) (< (count Sites in:("Occupied" ("Space" #1))) #3) #4})
        (move (from #2) (to ("FirstEmpty" ("Space" #1))) (then #5))))
(define "Anyone" (or ("Place" #1 ("ScientistHome" (mover)) #2 #3 #4) ("Place" #1 ("IgorHome" (mover)) #2 #3 #4)))
(define "ScientistOnly" ("Place" #1 ("ScientistHome" (mover)) #2 #3 #4))
(define "IgorOnly" ("Place" #1 ("IgorHome" (mover)) #2 #3 #4))

(define "DayActions"
    (or {
        ${placement('medicine', 'True', `("Gain" (+ ${A.medicine.gain} ("MedicineBonus" (mover))))`)}
        ${placement('research', `(and (>= ("Francs" (mover)) ${A.research.cost}) (> (count Sites in:("Occupied" ("Market"))) 0))`,
          `(seq {("Pay" ${A.research.cost}) ("Then" ("TakeMarketCard"))})`)}
        ${placement('specimens', `(and (>= ("Francs" (mover)) ${A.specimens.cost}) ${partsLeft})`,
          `(seq {
                    ("Pay" ${A.specimens.cost})
                    ${repeat(A.specimens.draw, '("DrawPart" ("FirstEmpty" ("Specimens")))')}
                    ${Array.from({ length: specimenSlots - A.specimens.draw }, (_, k) => `(if (> ("SpecimensBonus" (mover)) ${k}) ("DrawPart" ("FirstEmpty" ("Specimens"))))`).join(' ')}
                    ("Then" ("KeepSpecimen"))
                })`)}
        ${placement('charity', `(and (>= ("Francs" (mover)) ${A.charity.cost}) (> ("Suspicion") 0))`,
          `(seq {("Pay" ${A.charity.cost}) ("LowerSuspicion" (+ ${A.charity.reduction} ("CharityBonus" (mover))))})`)}
        ${placement('hire', `(and (>= ("Francs" (mover)) ${A.hire.cost}) (< ("Igors" Mover) ("IgorLimit" (mover))))`,
          `(seq {("Pay" ${A.hire.cost}) (add (piece (id "Igor" Mover)) (to ("IgorHome" (mover))))})`)}
        ${placement('garrison', 'True', '(set Var "step" 0)')}
    }))
(define "NightActions"
    (or {
        ${placement('prepare', '("CanStillLive" (mover))', '("Then" ("LayOutBody"))')}
        ${placement('sell', `(>= ("PartsInHand" (mover)) ${A.sell.parts})`, `("Discarding" ("DiscardToSell") ${A.sell.parts})`)}
        ${placement('experiment', `(and (>= ("PartsInHand" (mover)) ${A.experiment.parts}) (> (count Sites in:("Occupied" ("ScienceDeck"))) 0))`,
          `("Discarding" ("DiscardToExperiment") ${A.experiment.parts})`)}
        ${placement('graves', partsLeft, `(seq {${repeat(A.graves.parts, '("DrawPart" ("IntoHand"))')} ("RaiseSuspicion" ${A.graves.suspicion})})`)}
        ${placement('transmute', `(>= ("PartsInHand" (mover)) ${A.transmute.parts})`, `("Discarding" ("DiscardToTransmute") ${A.transmute.parts})`)}
        ${A.sacrifice ? placement('sacrifice', partsLeft,
          `(seq {(remove (last To)) (add (piece "Remains") (to (last To))) ${repeat(A.sacrifice.parts, '("DrawPart" ("IntoHand"))')}})`) : ''}
        ${A.letters ? placement('letters', '(> (count Sites in:("Stealable")) 0)', '("Then" ("ReadLetters"))') : ''}
        ${placement('rest', 'True', '(set Var "rester" (mover))')}
    }))
// Objectives of other players that the mover has not seen.
(define "Stealable" (forEach ("ObjectiveSites") if:(and (!= (site) ("ObjectiveSite" (mover))) (is Hidden What at:(site) to:Mover))))

//------------------------------------------------------------------------------

(define "AfterDiscard" (seq {(set Var "need" (- (var "need") 1)) (if (= (var "need") 0) #1 (moveAgain))}))
(define "DiscardFromHand" (move (from ("Occupied" ("HandRow" (mover)))) (to ("FirstEmpty" ("DiscardPile"))) (then ("AfterDiscard" #1))))
(define "Keep" (if (is Occupied #1) (fromTo (from #1) (to ("ScienceSite" (mover) (what at:#1))))))
(define "KeepAll" (seq {${Array.from({ length: Math.max(1, A.experiment.cards) }, (_, k) => `("Keep" ${L.bench + k})`).join(' ')} (set Var "step" 0)}))
(define "OfferPublishing" ${C.publishScience === false ? '("KeepAll")' : '("Then" ("Publish"))'})

(define "FinishAction"
    (if (= (var "step") ("TakeMarketCard"))   // the market refills at once
        (move (from ("Occupied" ("Market"))) (to ("FirstEmpty" ("Bench")))
            (then (seq {("DrawScience" (last From)) ("LowerSuspicion" ("ResearchCalm" (mover))) ("OfferPublishing")})))
    (if (= (var "step") ("KeepSpecimen"))     // the others are discarded
        (move (from ("Occupied" ("Specimens"))) (to ("IntoHand"))
            (then (seq {${Array.from({ length: specimenSlots }, (_, k) => `("Discard" ${L.specimens + k})`).join(' ')} (set Var "step" 0)})))
    (if (= (var "step") ("LayOutBody"))       // arms, legs, chest and head, in slot order
        (do (move (from (forEach ("HandRow" (mover)) if:(and (is Occupied (site))
                        (= (mapEntry "PartType" (what at:(site))) (mapEntry "SlotType" (column of:("NextSlot")))))))
                  (to ("NextSlot"))
                  (then (if ("Prepared" (mover)) (set Var "step" 0) (moveAgain))))
            ifAfterwards:("CanStillLive" (mover)))
    (if (= (var "step") ("DiscardToSell"))
        ("DiscardFromHand" (seq {(set Var "step" 0) ("Gain" ${A.sell.gain}) ("RaiseSuspicion" ${A.sell.suspicion})}))
    (if (= (var "step") ("DiscardToExperiment"))
        ("DiscardFromHand" (seq {${repeat(A.experiment.cards, '("DrawScience" ("FirstEmpty" ("Bench")))')} ("RaiseSuspicion" ${A.experiment.suspicion}) ("OfferPublishing")}))
    (if (= (var "step") ("DiscardToTransmute"))
        ("DiscardFromHand" (seq {(set Var "step" 0) ${repeat(A.transmute.draw, '("DrawPart" ("IntoHand"))')}}))
    (if (= (var "step") ("ReadLetters"))      // the mover alone sees the chosen objective
        (move Select (from ("Stealable")) (then (seq {(set Hidden What at:(last From) False to:Mover) (set Var "step" 0)})))
    // publish the science just gained, a card at a time, or keep the rest
    ${C.publishScience === false ? '(move Pass (then ("KeepAll")))' : `(or
        (move (from ${publishable}) (to ("PublishedSite" (what at:(from))))
            (then (if (= 0 (count Sites in:("Occupied" ("Bench")))) (set Var "step" 0) (moveAgain))))
        (move Pass (then ("KeepAll"))))`}
    ))))))))

//------------------------------------------------------------------------------
// Turns (spec 021): place a worker, or pass for the rest of the phase. A player
// with no legal placement passes automatically. Once everyone has passed, the
// phase ends.

(define "EndOfPhase"
    (seq {
        (forEach Player (remove ("PassedSite" (player))))
        (if (= (var "phase") 0) ("ScientistsHome") (set Var "attempt" 0))
        (set Var "phase" (+ (var "phase") 1))
        (set NextPlayer (player (var "first")))
    }))
// (id "Scientist" Player) returns the player's number, not the piece, inside
// (forEach Player ...), so each player's piece is found by offset.
(define "ScientistsHome"
    (forEach Player (if (is Empty ("ScientistHome" (player)))
        (add (piece (+ (id "Scientist1") (- (player) 1))) (to ("ScientistHome" (player)))))))
(define "PassTurn"
    (move Pass (then (seq {
        (add (piece "Passed") (to ("PassedSite" (mover))))
        (if (= (count Pieces Shared "Passed") (count Players)) ("EndOfPhase"))
    }))))
(define "Turn"
    (if (!= (var "step") 0) ("FinishAction")
        (if (is Empty ("PassedSite" (mover)))
            (if (can Move #1) (or #1 ("PassTurn")) ("PassTurn")))))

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
                        (if (> ("Igors" Player) 0)
                            (add (piece (+ (id "Igor1") (- (player) 1))) (to ("IgorHome" (player))) count:("Igors" Player)))))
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
// The six parts are spent, whatever the outcome (spec 024).
(define "SpendBody" (seq {${Array.from({ length: 6 }, (_, k) => `("Discard" (+ ("Block" (mover)) ${W + COL.body + k}))`).join(' ')}}))
(define "Stable" (seq {(add (piece "Creature") (to ("CreatureSite" (mover)))) (set Var "stable" (+ (var "stable") 1)) ("SpendBody") ("NextAttempt")}))
(define "Monstrous" (seq {(add (piece "Monster") (to ("MonsterSite"))) (set Var "creator" (mover)) (set Var "chain" 0) ("SpendBody") (moveAgain)}))
(define "HumanityOutcome" (if (>= ("DiceTotal") ${HTH}) ("Stable") ("Monstrous")))
(define "Subdued" (seq {(remove ("MonsterSite")) ("RaiseSuspicion" ${CTL.subdueSuspicion}) ("NextAttempt")}))
(define "ControlOutcome" (if (>= ("DiceTotal") ${CTL.threshold}) ("Subdued") ("NextInChain")))
(define "Resurrect"
    (move Pass (then (seq {
        ("HumanityRoll" (mover))
        ${cardWith('rerollHumanity') ? `(if (and (< ("DiceTotal") ${HTH}) (> ${holds(cardWith('rerollHumanity'), '(mover)')} 0)) ("Then" ("RerollHumanity")) ("HumanityOutcome"))` : '("HumanityOutcome")'}
    }))))
(define "CanSubdue" (or ("Garrisoned") (and (= (var "creator") (mover)) (> ("SubdueOwn" (mover)) 0))))
(define "Subdue"
    (move Select (from ("MonsterSite"))
        (then (seq {
            ("ControlRoll" (mover))
            ${cardWith('rerollControl') ? `(if (and (< ("DiceTotal") ${CTL.threshold}) (> ${holds(cardWith('rerollControl'), '(mover)')} 0)) ("Then" ("RerollControl")) ("ControlOutcome"))` : '("ControlOutcome")'}
        }))))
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

// Label colours: green for a Humanity die that helps, red for one that hurts.
(define "Good" fillColour:${COLOUR.good} strokeColour:${COLOUR.good})
(define "Bad" fillColour:${COLOUR.bad} strokeColour:${COLOUR.bad})
(define "Plain" fillColour:${COLOUR.plain} strokeColour:${COLOUR.plain})

//------------------------------------------------------------------------------

(game "Monsters of Loving Grace"
    (players <Players:num>)
    (equipment {
        (board (rectangle ${ROWS} ${W}))
        ${PARTS.map((p) => `(piece "${p.piece}" Shared)`).join('\n        ')}
        ${SCI.map((s) => `(piece "${s.piece}" Shared)`).join('\n        ')}
        ${[...DICE.map(die), ...LESS.map((d) => die(-d))].map((d) => `(piece "${d}" Shared)`).join(' ')} (piece "Bonus" Shared)
        (piece "Prometheus" Shared) (piece "Visionary" Shared) (piece "Inquisitor" Shared) (piece "Unleasher" Shared)
        (piece "Scientist" Each) (piece "Igor" Each)
        (piece "Franc" Shared) (piece "Unrest" Shared) (piece "Passed" Shared) (piece "Creature" Shared) (piece "Monster" Shared) (piece "Remains" Shared)
        ${map('PartType', PARTS, (p) => TYPE_CODE[p.type])}
        (map "SlotType" {${[1, 1, 2, 2, 3, 4].map((t, k) => `(pair ${COL.body + k} ${t})`).join(' ')}})
        ${map('Vitality', PARTS, (r) => r.vit + 10)}
        ${map('HumanityDie', PARTS, (r) => (r.hum ? `(id "${die(r.hum)}")` : 0))}
        ${pairs('Faces', [...DICE.map((d) => [`(id "${die(d)}")`, d]), ...LESS.map((d) => [`(id "${die(-d)}")`, d]), ['(id "Bonus")', 0]])}
        ${pairs('Subtracts', [...DICE.map((d) => [`(id "${die(d)}")`, 0]), ...LESS.map((d) => [`(id "${die(-d)}")`, 1]), ['(id "Bonus")', 0]])}${Array.isArray(C.publishScience) ? `
        ${map('Publishable', SCI, (s) => (C.publishScience.includes(s.kind) ? 1 : 0))}` : ''}
    })
    (rules
        (meta (passEnd NoEnd))   // a round of passes is ordinary here, not the end of the game
        <Players:start>
        phases:{
            (phase "Setup"
                (play (move Pass (then (seq {
                    ${['phase', 'step', 'need', 'rester', 'attempt', 'creator', 'chain', 'stable', 'over'].map((v) => `(set Var "${v}" 0)`).join(' ')}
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
                    (if (= (var "step") ("RerollHumanity")) ("Reroll" ("HumanityOutcome"))
                        (if (= (var "step") ("RerollControl")) ("Reroll" ("ControlOutcome"))
                            (if (is Empty ("MonsterSite"))
                                (if ("Prepared" (mover)) ("Resurrect") (move Pass (then ("NextAttempt"))))
                                (if ("CanSubdue") (or ("Subdue") ("Decline")) (move Pass (then ("NextInChain"))))))))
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
    (graphics {
        // Ludii draws a piece with the built-in image whose name best matches the
        // piece's name, which suits few of ours: cards, dice and markers are drawn
        // as short labels instead. The first rule that matches a piece applies.
        ${group(texts.map(([p, t]) => `(piece Rename piece:"${p}" "${t}")`), 4)}
        ${group(images.map(([p, img]) => `(piece Rename piece:"${p}" "${img}")`), 3)}
        ${group(images.filter(([p]) => !['Scientist', 'Igor'].includes(p)).map(([p]) => `(piece Style "${p}" Piece)`), 4)}
        (piece Style Shared Text)
        ${group(texts.filter(([, , c]) => c !== COLOUR.plain).map(([p, , c]) => `(piece Colour "${p}" ${c === COLOUR.good ? '("Good")' : '("Bad")'})`), 4)}
        (piece Colour Shared ("Plain"))
        ${group(texts.filter(([, t]) => t.length !== 2).map(([p, t]) => `(piece Scale "${p}" ${t.length < 2 ? 0.8 : 0.45})`), 4)}
        (piece Scale Shared 0.6)
        // Each area of the board has its own colour, and a label at the end of its row.
        ${regionColours.map(([r, c]) => `(region Colour ${r} ${c})`).join('\n        ')}
        ${group(areaLabels.map(([s, t]) => labelRow(s, t)), 4)}
    })
)
`;

// ---------------------------------------------------------------- Ludii pitfalls
// A define's name matches its quoted text anywhere, so it must not be reused as
// any other string; a define that is never called is dead code; and a quoted
// string that is a strict prefix of a piece name does not parse.
const code = lud.replace(/\/\/.*$/gm, '');
const defines = [...code.matchAll(/^\(define "(\w+)"/gm)].map((m) => m[1]);
for (const d of defines) {
  const uses = code.split(`"${d}"`).length - 1, calls = code.split(`("${d}"`).length - 1;
  if (uses !== calls + 1) throw new Error(`define "${d}" collides with a quoted string`);
  if (calls === 0) throw new Error(`define "${d}" is never used`);
}
const pieces = [...lud.matchAll(/\(piece "(\w+)" (?:Shared|Each)\)/g)].map((m) => m[1]);
const strings = new Set([...code.slice(0, code.indexOf('(metadata')).matchAll(/"(\w+)"/g)].map((m) => m[1]).filter((s) => !defines.includes(s)));
for (const s of strings) {
  if (!pieces.includes(s) && !['Igor', 'Scientist'].includes(s) && pieces.some((p) => p.startsWith(s))) throw new Error(`"${s}" is a prefix of a piece name`);
}

const out = args[0] || new URL('./monsters-of-loving-grace.lud', import.meta.url).pathname;
writeFileSync(out, lud);
writeFileSync(out.replace(/\.lud$/, '.layout.json'), JSON.stringify({
  W, L, COL, actions: ACTIONS, parts: PARTS, science: SCI, dice: DICE,
  vthreshold: VTH, hthreshold: HTH, cthreshold: CTL.threshold, suspicionMax: SMAX, marketSize: C.marketSize, maxIgors: C.maxIgors,
  specimenSlots, rows: ROWS, capacities: Object.fromEntries(ACTIONS.map((id) => [id, A[id].capacity])), phases: Object.fromEntries(ACTIONS.map((id) => [id, A[id].phase])),
}, null, 1));
console.log(`wrote ${out} (${lud.split('\n').length} lines, ${lud.length} bytes)`);

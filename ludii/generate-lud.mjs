#!/usr/bin/env node
// Generates ludii/monsters-of-loving-grace.lud from the engine's default
// configuration (src/engine/data.js), so the Ludii port uses the same part and
// science catalogues, prices and thresholds as the real engine.
//
//   node ludii/generate-lud.mjs [--config overrides.json] [output.lud]
//
// --config takes the same overrides as createGame / bin/simulate.mjs (spec 010),
// so a tuned configuration can be exported to Ludii too. playerCount is ignored:
// the .lud offers 3-6 players as a Ludii option.
//
// The Ludii board is a 36 x 30 "dashboard" grid. Every number in the game
// (money, cards held, deck contents, suspicion) is the count of a Token
// stacked on one dashboard site, so the rules can address player data by
// arithmetic on site indices. See the layout table below.

import { readFileSync, writeFileSync } from 'node:fs';
import { resolveConfig } from '../src/engine/index.js';

const args = process.argv.slice(2);
const ci = args.indexOf('--config');
const overrides = ci >= 0 ? JSON.parse(readFileSync(args.splice(ci, 2)[1], 'utf8')) : {};
const C = resolveConfig(overrides);

// ---------------------------------------------------------------- catalogue
const PARTS = Object.entries(C.partVariants).map(([id, v], i) => {
  const vit = v.effects.find((e) => e.attribute === 'vitality');
  const hum = v.effects.find((e) => e.attribute === 'humanity');
  return { id, i, name: v.name, type: v.type, copies: v.copies,
    vit: vit ? vit.amount : 0, die: hum ? hum.die : 0, sign: hum ? hum.sign : 0 };
});
const SCI = Object.entries(C.science).map(([id, s], i) => ({ id, i, ...s, effects: s.effects }));
const TYPES = Object.entries(C.partTypes).map(([id, t]) => ({ id, slots: t.slots.length }));
const ROLES = ['Prometheus', 'Visionary', 'Inquisitor', 'Unleasher'];
const ACTIONS = Object.entries(C.actions).map(([id, a], i) => ({ id, i, ...a }));
const act = (id) => ACTIONS.find((a) => a.id === id);
const sciIdx = (kind) => SCI.filter((s) => s.effects.some((e) => e.kind === kind));

if (PARTS.length > 30 || SCI.length > 15 || ACTIONS.length > 12) throw new Error('catalogue too large for the dashboard layout');
const VTH = C.resurrection.thresholds.vitality;
const HTH = C.resurrection.thresholds.humanity;
const SMAX = C.suspicionMax;
const CTL = C.control;

// ---------------------------------------------------------------- layout
const W = 30, ROWS = 36;
const DECK = 0, DISC = 30, TRAY = 60, SCIDECK = 90, MARKET = 105, PUB = 120, FRESH = 135;
const POOL = 150, SUSP = 160, MONSTER = 162, ROUND = 164;
const ACT = (a) => 180 + W * a; // one dashboard row per action space; one site per worker slot
// Player p's block starts at 540 + 90(p-1): a hand row, a sheet row and a body row.
const HAND = 540, SHEET = 570, BODY = 600;
const S_MONEY = 13, S_SCIHOME = 15, S_IGORHOME = 16, S_OBJ = 18, S_PASSED = 20, S_STABLE = 22, S_OWNED = 24, S_PREP = 26;

// Player-relative site: P is a Ludii integer expression for the player.
const ps = (P, site) => (/^\d+$/.test(P) ? String(site + 90 * (Number(P) - 1)) : `(+ ${site} (* 90 (- ${P} 1)))`);
const NOP = '(set Var "Nop" 0)';
const setCnt = (s, n) => `(if (is Empty ${s}) (if (> ${n} 0) (add (piece "Token") (to ${s}) count:${n})) (set Count at:${s} ${n}))`;
const setCntP = (s, n, pc) => `(if (is Empty ${s}) (if (> ${n} 0) (add (piece ${pc}) (to ${s}) count:${n})) (set Count at:${s} ${n}))`;
const add1 = (s) => setCnt(s, `(+ (count at:${s}) 1)`);
const sub1 = (s) => setCnt(s, `(- (count at:${s}) 1)`);
const money = (P) => `(count at:${ps(P, SHEET + S_MONEY)})`;
const addMoney = (P, d) => setCnt(ps(P, SHEET + S_MONEY), `(+ ${money(P)} ${d})`);
const hand = (P, v) => ps(P, HAND + v);
const body = (P, v) => ps(P, BODY + v);
const sheet = (P, col) => ps(P, SHEET + col);
const cnt = (s) => `(count at:${s})`;
const sum = (xs) => (xs.length === 0 ? '0' : xs.length === 1 ? xs[0] : `(+ {${xs.join(' ')}})`);
const roll = (d) => `(value Random (range 1 ${d}))`;
const sroll = (d, sign) => (sign > 0 ? roll(d) : `(- 0 ${roll(d)})`);
// (and ...) evaluates every part against the same state; (seq ...) applies its
// parts one after another. Deep (then ...) chains are avoided: Ludii's compiler
// walks a nested consequence twice per level, which is exponential in depth.
const and = (xs, then) => (then ? `(seq {(and {${xs.join(' ')} ${NOP}}) ${then}})` : `(and {${xs.join(' ')} ${NOP}})`);
const seq = (...xs) => `(seq {${xs.filter(Boolean).join(' ')}})`;
const N = '(count Players)';

// Science held by P, including published copies (spec 023).
const sci = (P, k) => `(+ ${cnt(sheet(P, k))} ${cnt(PUB + k)})`;
const sciSum = (P, kind, f) => sum(sciIdx(kind).map((s) => f(s, sci(P, s.i))));
const sciAmount = (P, kind) => sciSum(P, kind, (s, n) => `(* ${s.effects.find((e) => e.kind === kind).amount ?? 1} ${n})`);

// Tier-keyed capacities and counts ({3: 2, 5: 3} -> 2 below five players).
function tier(spec, unlimited) {
  if (spec === null) return unlimited;
  if (typeof spec === 'number') return String(spec);
  const keys = Object.keys(spec).map(Number).sort((a, b) => b - a);
  let e = String(spec[keys[keys.length - 1]]);
  for (const k of keys.slice(0, -1).reverse()) e = `(if (>= ${N} ${k}) ${spec[k]} ${e})`;
  return e;
}
const maxWorkers = 1 + C.maxIgors;
const capOf = (a) => tier(a.capacity, a.phase === 'day' ? `(* ${maxWorkers} ${N})` : N);
const slotsOf = (a) => (a.capacity === null ? (a.phase === 'day' ? maxWorkers * 6 : 6)
  : typeof a.capacity === 'number' ? a.capacity : Math.max(...Object.values(a.capacity)));

// ---------------------------------------------------------------- random draws
// Drawing the top card of a shuffled, hidden deck is equivalent to drawing
// uniformly from the cards that remain, so a deck is stored as a count per
// variant and a draw picks variant v with probability count(v) / total.
const pick = (R, base, n) => {
  let e = String(n - 1);
  for (let k = n - 2; k >= 0; k--) e = `(if (<= ${R} ${sum(Array.from({ length: k + 1 }, (_, j) => cnt(base + j)))}) ${k} ${e})`;
  return e;
};
// Draw one body part into the row starting at destBase (an expression), then run cont.
function drawPart(destBase, cont) {
  const reshuffle = PARTS.map((p) => `(if (> ${cnt(DISC + p.i)} 0) (and ${setCnt(`${DECK + p.i}`, `${cnt(DISC + p.i)}`)} ${setCnt(`${DISC + p.i}`, `0`)}))`);
  return seq(`(if (= ("DeckTotal") 0) ${and(reshuffle)})`, `(set Var "R" ${roll('(max 1 ("DeckTotal"))')})`, '(set Var "V" ("PickPart"))',
    `(if (> ("DeckTotal") 0) (and ${sub1(`(var "V")`)} ${add1(`(+ ${destBase} (var "V"))`)}))`, cont);
}
function drawSci(destBase, cont) {
  return seq(`(set Var "R" ${roll('(max 1 ("SciDeckTotal"))')})`, '(set Var "V" ("PickSci"))',
    `(if (> ("SciDeckTotal") 0) (and ${sub1(`(+ ${SCIDECK} (var "V"))`)} ${add1(`(+ ${destBase} (var "V"))`)}))`, cont);
}

// ---------------------------------------------------------------- vitality
// Best total Vitality from k more parts of a type in P's hand (variants sorted
// by Vitality, highest first); -100 when the hand holds too few.
function bestOf(P, vs, k) {
  if (k === 0) return '0';
  if (vs.length === 0) return '-100';
  const [h, ...rest] = vs;
  const c = cnt(hand(P, h.i));
  if (k === 1) return `(if (> ${c} 0) ${h.vit} ${bestOf(P, rest, 1)})`;
  return `(if (> ${c} 1) ${2 * h.vit} (if (= ${c} 1) (+ ${h.vit} ${bestOf(P, rest, 1)}) ${bestOf(P, rest, 2)}))`;
}
const ofType = (t) => PARTS.filter((p) => p.type === t);
const placed = (P, t) => sum(ofType(t).map((p) => cnt(body(P, p.i))));
function feasible(P) {
  const parts = [
    sum(PARTS.filter((p) => p.vit !== 0).map((p) => `(* ${p.vit} ${cnt(body(P, p.i))})`)),
    sciAmount(P, 'resurrection-vitality'),
  ];
  for (const t of TYPES) {
    const vs = [...ofType(t.id)].sort((a, b) => b.vit - a.vit);
    const need = `(- ${t.slots} ${placed(P, t.id)})`;
    let e = bestOf(P, vs, t.slots);
    for (let k = t.slots - 1; k >= 0; k--) e = `(if (= ${need} ${k}) ${bestOf(P, vs, k)} ${e})`;
    parts.push(e);
  }
  return `(>= ${sum(parts)} ${VTH})`;
}
// Vitality science uses a kind not in data.js; map it here.
for (const s of SCI) for (const e of s.effects) if (e.kind === 'resurrection') e.kind = `resurrection-${e.attribute}`;

// ---------------------------------------------------------------- rolls
function humanityRoll(P) {
  const terms = [roll(C.resurrection.baseDie)];
  for (const p of PARTS.filter((x) => x.die)) {
    const slots = TYPES.find((t) => t.id === p.type).slots;
    for (let k = 1; k <= slots; k++) terms.push(`(if (>= ${cnt(body(P, p.i))} ${k}) ${sroll(p.die, p.sign)} 0)`);
  }
  for (const s of sciIdx('resurrection-humanity')) {
    const e = s.effects[0];
    for (let k = 1; k <= s.copies; k++) terms.push(`(if (>= ${sci(P, s.i)} ${k}) ${sroll(e.die, e.sign)} 0)`);
  }
  return sum(terms);
}
function controlRoll(P) {
  const terms = [roll(CTL.baseDie)];
  for (const s of sciIdx('control')) {
    const e = s.effects[0];
    if (e.op === 'fixed') terms.push(`(* ${e.amount} ${sci(P, s.i)})`);
    else for (let k = 1; k <= s.copies; k++) terms.push(`(if (>= ${sci(P, s.i)} ${k}) ${sroll(e.die, e.sign)} 0)`);
  }
  return sum(terms);
}

// ---------------------------------------------------------------- suspicion
// Every change is clamped to [0, max]; the mob check is the end rule.
const addSusp = (delta, cont) => seq(`(set Var "Susp" (max 0 (min ${SMAX} (+ (var "Susp") ${delta}))))`, setCnt(`${SUSP}`, `(var "Susp")`),
  /^\d+$/.test(String(delta)) ? `(if (>= (var "Susp") ${SMAX}) ("Reveal"))` : '', cont);
// Game over: every objective, and the card nobody was dealt, is shown to all (spec 020).
const over = (code) => `(and (set Var "Over" ${code}) ("Reveal"))`;

// ---------------------------------------------------------------- turn flow
const M = '(mover)';
const seat = (base, off) => `(+ 1 (% (+ (- ${base} 1) ${off}) ${N}))`;
const toFirst = '(set NextPlayer (player (var "First")))';
const occVars = ACTIONS.map((a) => `(set Var "Occ${a.i}" 0)`);
const endDay = and(['(set Var "Ph" 1)', '(set Var "Idle" 0)',
  `(forEach Player (and (if (is Occupied ${sheet('(player)', S_PASSED)}) (remove ${sheet('(player)', S_PASSED)})) (if (is Empty ${sheet('(player)', S_SCIHOME)}) (add (piece (+ (id "Scientist" P1) (- (player) 1))) (to ${sheet('(player)', S_SCIHOME)})))))`], toFirst);
const endNight = and(['(set Var "Ph" 2)', '(set Var "Idle" 0)', '(set Var "RSeat" 0)', '(set Var "Mon" 0)',
  `(forEach Player (if (is Occupied ${sheet('(player)', S_PASSED)}) (remove ${sheet('(player)', S_PASSED)})))`], toFirst);
const idleInc = seq('(set Var "Idle" (+ (var "Idle") 1))', `(if (>= (var "Idle") ${N}) (if (= (var "Ph") 0) ${endDay} ${endNight}))`);
const passMark = `(move Pass (then ${and([`${add1(`${sheet(M, S_PASSED)}`)}`], idleInc)}))`;
const passSkip = `(move Pass (then ${idleInc}))`;

// Action effects (spec 022), run as the consequence of a placement.
const draws = (n, dest, cont) => (n === 0 ? cont : drawPart(dest, draws(n - 1, dest, cont)));
const handRow = hand(M, 0);
const effects = {
  medicine: `${addMoney(`${M}`, `(+ ${act('medicine').gain} ${sciAmount(M, 'medicineBonus')})`)}`,
  research: and([`${addMoney(`${M}`, `-${act('research').cost}`)}`, '(set Var "Step" 2)', '(moveAgain)']),
  specimens: and([`${addMoney(`${M}`, `-${act('specimens').cost}`)}`, '(set Var "Step" 1)', '(moveAgain)', draws(act('specimens').draw, TRAY, NOP)]),
  charity: and([`${addMoney(`${M}`, `-${act('charity').cost}`)}`, addSusp(`(- 0 (+ ${act('charity').reduction} ${sciAmount(M, 'charityBonus')}))`)]),
  hire: and([`${addMoney(`${M}`, `-${act('hire').cost}`)}`, `${setCntP(`${sheet(M, S_IGORHOME)}`, `(+ ${cnt(sheet(M, S_IGORHOME))} 1)`, `(id "Igor" Mover)`)}`, `${add1(`${sheet(M, S_OWNED)}`)}`]),
  garrison: NOP,
  prepare: and(['(set Var "Step" 7)', '(moveAgain)']),
  sell: and(['(set Var "Step" 4)', `(set Var "Need" ${act('sell').parts})`, '(moveAgain)']),
  experiment: and(['(set Var "Step" 5)', `(set Var "Need" ${act('experiment').parts})`, '(moveAgain)']),
  graves: draws(act('graves').parts, handRow, addSusp(act('graves').suspicion)),
  transmute: and(['(set Var "Step" 6)', `(set Var "Need" ${act('transmute').parts})`, '(moveAgain)']),
  rest: `(set Var "Rester" ${M})`,
};
const legal = {
  medicine: 'True',
  research: `(and (>= ${money(`${M}`)} ${act('research').cost}) (> ("MarketTotal") 0))`,
  specimens: `(and (>= ${money(`${M}`)} ${act('specimens').cost}) (> (+ ("DeckTotal") ("DiscTotal")) 0))`,
  charity: `(and (>= ${money(`${M}`)} ${act('charity').cost}) (> (var "Susp") 0))`,
  hire: `(and (>= ${money(`${M}`)} ${act('hire').cost}) (< ${cnt(sheet(M, S_OWNED))} ${C.maxIgors}))`,
  garrison: 'True',
  prepare: '("Feasible" (mover))',
  sell: `(>= ("HandTotal" ${M}) ${act('sell').parts})`,
  experiment: `(and (>= ("HandTotal" ${M}) ${act('experiment').parts}) (> ("SciDeckTotal") 0))`,
  graves: '(> (+ ("DeckTotal") ("DiscTotal")) 0)',
  transmute: `(>= ("HandTotal" ${M}) ${act('transmute').parts})`,
  rest: 'True',
};
function placements(phase) {
  const moves = [];
  for (const a of ACTIONS.filter((x) => x.phase === phase)) {
    const workers = [];
    if (a.scientist !== false) workers.push(S_SCIHOME);
    if (a.igor !== false) workers.push(S_IGORHOME);
    for (const w of workers) {
      const from = sheet(M, w);
      moves.push(`
            (if (and {(is Occupied ${from}) (< (var "Occ${a.i}") ${capOf(a)}) ${legal[a.id]}})
              (move (from ${from}) (to (+ ${ACT(a.i)} (var "Occ${a.i}")))
                (then ${and([`(set Var "Occ${a.i}" (+ (var "Occ${a.i}") 1))`, '(set Var "Idle" 0)', `(set Var "Act" ${a.i})`, '(set Var "Step" 8)', '(moveAgain)'])})))`);
    }
  }
  return `(if (is Empty ${sheet(M, S_PASSED)}) (or {${moves.join('')}
          }))`;
}

// Sub-steps: choices that complete an action, taken by the same player.
const perPart = (f) => PARTS.map(f).join('\n            ');
const perSci = (f) => SCI.map(f).join('\n            ');
const trayDiscard = and([...PARTS.map((p) => `(if (> ${cnt(TRAY + p.i)} 0) (and ${setCnt(`${DISC + p.i}`, `(+ ${cnt(DISC + p.i)} ${cnt(TRAY + p.i)})`)} ${setCnt(`${TRAY + p.i}`, `0`)}))`), '(set Var "Step" 0)']);
const keepFresh = and([...SCI.map((s) => `(if (> ${cnt(FRESH + s.i)} 0) (and ${setCnt(`${sheet(M, s.i)}`, `(+ ${cnt(sheet(M, s.i))} ${cnt(FRESH + s.i)})`)} ${setCnt(`${FRESH + s.i}`, `0`)}))`), '(set Var "Step" 0)']);
const publishable = (s) => C.publishScience === true || (Array.isArray(C.publishScience) && C.publishScience.includes(s.kind));
const toPublish = and(['(set Var "Step" 3)', '(moveAgain)']);
// One generic move over a row: "to" is computed from the chosen "from" site.
const rowMove = (region, to, then) => `(move (from ${region} if:(is Occupied (from))) (to ${to}) (then ${then}))`;
const handRegion = (P) => `(sites Row (+ ${HAND / W} (* 3 (- ${P} 1))))`;
const list = (base, n) => `(sites {${Array.from({ length: n }, (_, k) => base + k).join(' ')}})`;
const discardStep = (finish) => rowMove(handRegion(M), `(+ ${DISC} (- (from) ${hand(M, 0)}))`,
  seq('(set Var "Need" (- (var "Need") 1))', `(if (= (var "Need") 0) ${finish} (moveAgain))`));
const prepareStep = (() => {
  const typeMove = (t) => `(do ${rowMove(`(sites {${ofType(t).map((p) => hand(M, p.i)).join(' ')}})`, `(+ (from) ${BODY - HAND})`,
    `(if (= ("BodyTotal" ${M}) 6) (and ${add1(sheet(M, S_PREP))} (set Var "Step" 0)) (moveAgain))`)} ifAfterwards:("Feasible" ${M}))`;
  let e = typeMove(TYPES[TYPES.length - 1].id);
  for (let i = TYPES.length - 2; i >= 0; i--) e = `(if (< ${placed(M, TYPES[i].id)} ${TYPES[i].slots})
          ${typeMove(TYPES[i].id)} ${e})`;
  return e;
})();

// Step 8: the placed action's effect, as a forced follow-up move by the same player.
const effectStep = (() => {
  let e = NOP;
  for (const a of [...ACTIONS].reverse()) e = `(if (= (var "Act") ${a.i}) ${effects[a.id]} ${e})`;
  return `(move Pass (then ${seq('(set Var "Step" 0)', e)}))`;
})();
const subSteps = `
      (if (= (var "Step") 8) // apply the action just placed
        ${effectStep}
      (if (= (var "Step") 1) // Buy specimens: keep one of the drawn parts
        ${rowMove(list(TRAY, PARTS.length), `(+ ${hand(M, 0)} (- (from) ${TRAY}))`, trayDiscard)}
      (if (= (var "Step") 2) // Conduct research: take a market card, refill, then publishing
        ${rowMove(list(MARKET, SCI.length), `(+ (from) ${FRESH - MARKET})`, drawSci(MARKET, addSusp(`(- 0 ${sciAmount(M, 'researchCalm')})`, toPublish)))}
      (if (= (var "Step") 3) // Publish any of the cards just gained, one at a time, or keep the rest
        (or
            ${rowMove(`(sites {${SCI.filter(publishable).map((x) => FRESH + x.i).join(' ')}})`, `(+ (from) ${PUB - FRESH})`, '(if (= ("FreshTotal") 0) (set Var "Step" 0) (moveAgain))')}
            (move Pass (then ${keepFresh})))
      (if (= (var "Step") 4) // Sell parts: discard the chosen parts one by one
        ${discardStep(and([`${addMoney(`${M}`, `${act('sell').gain}`)}`, '(set Var "Step" 0)'], addSusp(act('sell').suspicion)))}
      (if (= (var "Step") 5) // Conduct experiments: discard, draw science, suspicion, then publishing
        ${discardStep(Array.from({ length: act('experiment').cards }).reduce((cont) => drawSci(FRESH, cont), addSusp(act('experiment').suspicion, toPublish)))}
      (if (= (var "Step") 6) // Transmutation: discard one part, then draw one
        ${discardStep(drawPart(handRow, '(set Var "Step" 0)'))}
        // Step 7, Prepare resurrection: lay out arms, legs, chest, head, keeping Vitality reachable
        ${prepareStep}
      )))))))`;

// ---------------------------------------------------------------- resolution and dawn
const resetRound = and([
  `(set Var "First" (if (> (var "Rester") 0) (var "Rester") ${seat('(var "First")', 1)}))`,
  '(set Var "Rester" 0)', '(set Var "Ph" 0)', '(set Var "Idle" 0)', '(set Var "Round" (+ (var "Round") 1))',
  `${setCnt(`${ROUND}`, `(+ (var "Round") 1)`)}`, ...occVars,
  `(forEach Site (sites {${ACTIONS.flatMap((a) => Array.from({ length: slotsOf(a) }, (_, k) => ACT(a.i) + k)).join(' ')}}) (if (is Occupied (site)) (remove (site))))`,
  `(forEach Player (and (if (is Empty ${sheet('(player)', S_SCIHOME)}) (add (piece (+ (id "Scientist" P1) (- (player) 1))) (to ${sheet('(player)', S_SCIHOME)}))) ${setCntP(`${sheet('(player)', S_IGORHOME)}`, `${cnt(sheet('(player)', S_OWNED))}`, `(+ (id "Igor" P1) (- (player) 1))`)}))`,
], toFirst);
const dawn = `(if (< (var "Susp") ${SMAX}) (if (> (var "StableN") 0) ${over(3)} ${resetRound}))`;
const advance = seq('(set Var "RSeat" (+ (var "RSeat") 1))', `(if (>= (var "RSeat") ${N}) ${dawn} (set NextPlayer (player ${seat('(var "First")', '(var "RSeat")')})))`);
const chainNext = seq('(set Var "CIdx" (+ (var "CIdx") 1))', `(if (>= (var "CIdx") ${N}) ${over(2)} (set NextPlayer (player ${seat('(var "Creator")', '(var "CIdx")')})))`);
const discardBody = PARTS.map((p) => `(if (> ${cnt(body(M, p.i))} 0) (and ${setCnt(`${DISC + p.i}`, `(+ ${cnt(DISC + p.i)} ${cnt(body(M, p.i))})`)} ${setCnt(`${body(M, p.i)}`, `0`)}))`);
const rollHumanity = seq(`(set Var "Score" ("HumanityRoll" ${M}))`, and([...discardBody, `${setCnt(`${sheet(M, S_PREP)}`, `0`)}`,
  `(if (>= (var "Score") ${HTH}) (and ${add1(`${sheet(M, S_STABLE)}`)} (set Var "StableN" (+ (var "StableN") 1))) (and {(set Var "Mon" 1) (set Var "Creator" ${M}) (set Var "CIdx" 0) (add (piece "Monster") (to ${MONSTER}))}))`],
  `(if (= (var "Mon") 0) ${advance} (moveAgain))`));
const garrisonSlots = Array.from({ length: slotsOf(act('garrison')) }, (_, k) => ACT(act('garrison').i) + k);
const neuro = sciIdx('subdueOwn');
const eligible = `(or {${garrisonSlots.map((s) => `(= (who at:${s}) ${M})`).join(' ')}${neuro.length ? ` (and (= (var "Creator") ${M}) (> ${sum(neuro.map((s) => sci(M, s.i)))} 0))` : ''}})`;
const subdue = seq(`(set Var "Ctl" ("ControlRoll" ${M}))`, `(if (>= (var "Ctl") ${CTL.threshold}) ${and(['(remove ' + MONSTER + ')', '(set Var "Mon" 0)'], addSusp(CTL.subdueSuspicion, advance))} ${chainNext})`);
const decline = addSusp(CTL.declineSuspicion, `(if (>= (var "Susp") ${SMAX}) ${over(2)} ${chainNext})`);

// ---------------------------------------------------------------- setup
const tierN = (spec) => tier(spec, '0');
const unl = tierN(C.unleashers);
const vis = `(if (>= ${N} ${C.visionaryMinPlayers}) 1 0)`;
const roleCounts = [`(- (+ ${N} 1) (+ {1 ${unl} ${vis}}))`, vis, '1', unl];
function deal(i, cont) {
  return seq(`(set Var "R" ${roll('(max 1 ("PoolTotal"))')})`, `(set Var "V" ${pick('(var "R")', POOL, 4)})`,
    `(if (<= ${i} ${N}) (and {${ROLES.map((r, k) => `(if (= (var "V") ${k}) (add (piece "${r}") (to ${sheet(String(i), S_OBJ)})))`).join(' ')} ${sub1(`(+ ${POOL} (var "V"))`)}}))`, cont);
}
let setupChain = and(['(set Var "Ph" 0)'], toFirst);
for (let k = 0; k < C.marketSize; k++) setupChain = drawSci(MARKET, setupChain);
for (let i = 6; i >= 1; i--) setupChain = deal(i, setupChain);
const initVars = ['Act', 'Rester', 'Idle', 'Step', 'Need', 'Susp', 'Over', 'RSeat', 'Mon', 'Creator', 'CIdx', 'StableN', 'Score', 'Ctl', 'Round'].map((v) => `(set Var "${v}" 0)`);
const hide = `(forEach Player (and {${ROLES.map((_, k) => `(set Hidden What at:${POOL + k} to:Player) (set Hidden Count at:${POOL + k} to:Player)`).join(' ')}
          (forEach Value min:1 max:${N} (if (!= (value) (player)) (set Hidden What at:${sheet('(value)', S_OBJ)} to:Player)))}))`;
const setup = and([...initVars, ...occVars, `(set Var "First" ${roll(N)})`, ...roleCounts.map((e, k) => `${setCnt(`${POOL + k}`, `${e}`)}`), `${setCnt(`${ROUND}`, `1`)}`, hide], setupChain);

// ---------------------------------------------------------------- winners
const isRole = (P, r) => `(= (what at:${sheet(P, S_OBJ)}) (id "${r}"))`;
const won = (P) => `(if (= (var "Over") 2) (if ${isRole(P, 'Unleasher')} 1 0)
                 (if (= (var "Over") 3)
                   (if (= (var "StableN") 1) (if (and (> ${cnt(sheet(P, S_STABLE))} 0) ${isRole(P, 'Prometheus')}) 1 0) (if ${isRole(P, 'Visionary')} 1 0))
                   (if ${isRole(P, 'Inquisitor')} 1 0)))`;

function startFor(n) {
  const items = [
    ...PARTS.map((p) => `(place "Token" ${DECK + p.i} count:${p.copies})`),
    ...SCI.map((s) => `(place "Token" ${SCIDECK + s.i} count:${s.copies})`),
  ];
  for (let p = 1; p <= n; p++) {
    const P = String(p);
    items.push(`(place "Scientist${p}" ${sheet(P, S_SCIHOME)})`, `(place "Igor${p}" ${sheet(P, S_IGORHOME)} count:${C.startingIgors})`,
      `(place "Token" ${sheet(P, S_OWNED)} count:${C.startingIgors})`, `(place "Token" ${sheet(P, S_MONEY)} count:${C.startingMoney})`);
  }
  return `(start {\n            ${items.join('\n            ')}\n          })`;
}
const payoffsFor = (n) => `(payoffs {${Array.from({ length: n }, (_, k) => `
            (payoff P${k + 1} (toFloat ${won(String(k + 1))}))`).join('')}})`;
const playerItems = [3, 4, 5, 6].map((n) => `
    (item "${n}" <${n}>
      <
          ${startFor(n)}
      >
      <
          ${payoffsFor(n)}
      >
      "${n} players.")${n === C.playerCount ? '*' : ''}`).join('');

// ---------------------------------------------------------------- text
const partDoc = PARTS.map((p) => `//   col ${String(p.i).padStart(2)}  ${p.name.padEnd(24)} ${p.type.padEnd(5)} x${p.copies}  Vit ${p.vit >= 0 ? '+' : ''}${p.vit}${p.die ? `  Hum ${p.sign > 0 ? '+' : '-'}d${p.die}` : ''}`).join('\n');
const sciDoc = SCI.map((s) => `//   col ${String(s.i).padStart(2)}  ${s.name.padEnd(24)} x${s.copies}  ${s.text}`).join('\n');
const actDoc = ACTIONS.map((a) => `//   row ${6 + a.i} (sites ${ACT(a.i)}+)  ${a.phase.padEnd(5)} ${a.name}`).join('\n');

const lud = `// Monsters of Loving Grace, for the Ludii general game system.
// GENERATED by ludii/generate-lud.mjs from src/engine/data.js. Do not edit by hand.
//
// DASHBOARD LAYOUT (a ${ROWS} x ${W} grid; site = row * ${W} + column)
// Every quantity is the count of a Token on one site.
//   row 0  (sites   0+)  body-part deck, one site per variant (hidden order = random draw)
//   row 1  (sites  30+)  body-part discard pile, per variant
//   row 2  (sites  60+)  specimens on offer (Buy specimens)
//   row 3  (sites  90+)  science deck per type; (sites 105+) science market per type
//   row 4  (sites 120+)  published science per type; (sites 135+) science just gained, awaiting publishing
//   row 5  sites 150-153 objective cards not dealt (hidden); 160 suspicion; 162 pending monster; 164 round
${actDoc}
//   player p's block starts at site 540 + 90(p-1):
//     +0..+28   hand: body parts held, per variant
//     +30..+41  science held, per type        +43 money       +45 Scientist at home
//     +46       Igors at home                  +48 objective (hidden from the others)
//     +50       passed this phase              +52 stable Creature   +54 Igors owned   +56 resurrection prepared
//     +60..+88  body slots of a prepared resurrection, per variant
//
// BODY-PART VARIANTS (column within a part row)
${partDoc}
// SCIENCE TYPES (column within a science row)
${sciDoc}

(define "DeckTotal" ${sum(PARTS.map((p) => cnt(DECK + p.i)))})
(define "DiscTotal" ${sum(PARTS.map((p) => cnt(DISC + p.i)))})
(define "SciDeckTotal" ${sum(SCI.map((s) => cnt(SCIDECK + s.i)))})
(define "MarketTotal" ${sum(SCI.map((s) => cnt(MARKET + s.i)))})
(define "FreshTotal" ${sum(SCI.map((s) => cnt(FRESH + s.i)))})
(define "PoolTotal" ${sum(ROLES.map((_, k) => cnt(POOL + k)))})
(define "HandTotal" ${sum(PARTS.map((p) => cnt(hand('#1', p.i))))})
(define "BodyTotal" ${sum(PARTS.map((p) => cnt(body('#1', p.i))))})
(define "Reveal" (forEach Player (and {${ROLES.map((_, k) => `(set Hidden What at:${POOL + k} False to:Player) (set Hidden Count at:${POOL + k} False to:Player)`).join(' ')}
  (forEach Value min:1 max:${N} (set Hidden What at:${sheet('(value)', S_OBJ)} False to:Player))})))
(define "PickPart" ${pick('(var "R")', DECK, PARTS.length)})
(define "PickSci" ${pick('(var "R")', SCIDECK, SCI.length)})
(define "Feasible" ${feasible('#1')})
(define "HumanityRoll" ${humanityRoll('#1')})
(define "ControlRoll" ${controlRoll('#1')})

(game "Monsters of Loving Grace"
  (players <Players:num>)
  (equipment {
    (board (rectangle ${ROWS} ${W}))
    (piece "Token" Shared)
    (piece "Scientist" Each)
    (piece "Igor" Each)
${ROLES.map((r) => `    (piece "${r}" Shared)`).join('\n')}
    (piece "Monster" Shared)
  })
  (rules
    (meta (passEnd NoEnd))
    <Players:start>
    phases:{
      (phase "Setup"
        (play (move Pass (then ${setup})))
        (nextPhase (= (var "Ph") 0) "Day"))
      (phase "Day"
        (play
          (if (!= (var "Step") 0)${subSteps}
            (if (can Move ${placements('day')}) (or ${placements('day')} ${passMark}) ${passSkip})))
        (nextPhase (= (var "Ph") 1) "Night"))
      (phase "Night"
        (play
          (if (!= (var "Step") 0)${subSteps}
            (if (can Move ${placements('night')}) (or ${placements('night')} ${passMark}) ${passSkip})))
        (nextPhase (= (var "Ph") 2) "Resolution"))
      (phase "Resolution"
        (play
          (if (= (var "Mon") 0)
            (if (> ${cnt(sheet(M, S_PREP))} 0)
              (move Pass (then ${rollHumanity}))  // the resolving player's Humanity roll
              (move Pass (then ${advance})))       // nobody to resolve in this seat
            (if ${eligible}
              (or (move Select (from ${MONSTER}) (then ${subdue})) (move Pass (then ${decline})))
              (move Pass (then ${chainNext})))))  // no garrison: skipped, no suspicion
        (nextPhase (= (var "Ph") 0) "Day"))
    }
    (end (if (or (> (var "Over") 0) (>= (var "Susp") ${SMAX}))
          <Players:payoffs>))
  )
)

(option "Players" <Players> args:{<num> <start> <payoffs>} {${playerItems}
})

(metadata
  (info {
    (description "A hidden-role worker-placement game for 3-6 scientists racing to create life, or to see the village destroyed. Generated from the Monsters of Loving Grace engine configuration.")
    (rules "Each player is secretly Prometheus, the Visionary, the Inquisitor or an Unleasher. By day, workers earn money, buy body parts and science; by night they rob graves, sell parts, experiment, and prepare resurrections, raising village suspicion. Each prepared body needs Vitality ${VTH}; its Humanity roll (d20 plus part and science dice) must reach ${HTH} or a monster is made, which garrisoned players may try to subdue (d20 plus control science, ${CTL.threshold} or more). Suspicion ${SMAX} forms the mob.")
    (version "${process.env.LUDII_VERSION || '1.3.14'}")
    (classification "experimental")
  })
)
`;

const out = args[0] || new URL('./monsters-of-loving-grace.lud', import.meta.url).pathname;
writeFileSync(out, lud);
// Layout and catalogue for test harnesses that inspect Ludii states.
writeFileSync(out.replace(/\.lud$/, '.layout.json'), JSON.stringify({
  W, DECK, DISC, TRAY, SCIDECK, MARKET, PUB, FRESH, POOL, SUSP, MONSTER, ROUND, HAND, SHEET, BODY,
  S_MONEY, S_SCIHOME, S_IGORHOME, S_OBJ, S_PASSED, S_STABLE, S_OWNED, S_PREP, ACT: ACTIONS.map((a) => ACT(a.i)),
  actions: ACTIONS.map((a) => a.id), roles: ROLES, vthreshold: VTH, suspicionMax: SMAX, marketSize: C.marketSize,
  parts: PARTS.map((p) => ({ id: p.id, type: p.type, vit: p.vit, copies: p.copies })),
  science: SCI.map((x) => ({ id: x.id, copies: x.copies, vit: (x.effects.find((e) => e.kind === 'resurrection-vitality') || {}).amount || 0 })),
}, null, 1));
console.log(`wrote ${out} (${lud.length} bytes)`);

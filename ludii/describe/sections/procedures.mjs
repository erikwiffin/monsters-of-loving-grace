// Rounds and procedures: the phase cycle, what each phase plays, and every
// define those plays reach, each written out once.
//
// Rolls get their own reading. A define that adds a die piece to the board
// with a random count of 1 to its "Faces" is a throw; a roll is a define made
// of throws, and reads as a sum: "d20 + d4 per Sentimental Education".

import { callee, isCall, positional, named, walk, show } from '../parse.mjs';
import { ev, expand, isDefineCall } from '../model.mjs';
import { words, lower, list, cap, signed } from '../english.mjs';
import { stitched } from './actions.mjs';
import { dieName } from './components.mjs';

const items = (n) => (positional(n).length === 1 && positional(n)[0].t === 'set' ? positional(n)[0].items : positional(n));

// ------------------------------------------------------------ rolls

// A throw: (add (piece #1) ... count:(value Random (range 1 (mapEntry "Faces" #1)))).
function isThrow(model, name) {
  const d = model.defines.get(name);
  let yes = false;
  walk(d.body, (n) => {
    if (isCall(n, 'value') && positional(n)[0]?.v === 'Random' && show(n).includes('"Faces"')) yes = true;
  });
  return yes && d.arity === 1 && isCall(d.body, 'add');
}

// A throw repeated #1 times: every branch is (if (> #1 k) (Throw #2)).
function isThrowEach(model, name) {
  const d = model.defines.get(name);
  if (d.arity !== 2 || !isCall(d.body, 'seq')) return false;
  return items(d.body).every((x) => isCall(x, 'if') && isDefineCall(model, positional(x)[1]) && isThrow(model, callee(positional(x)[1])));
}

function throwsInside(model, name, seen = new Set()) {
  if (seen.has(name)) return false;
  seen.add(name);
  if (isThrow(model, name) || isThrowEach(model, name)) return true;
  let yes = false;
  walk(model.defines.get(name).body, (n) => { if (!yes && isDefineCall(model, n) && throwsInside(model, callee(n), seen)) yes = true; });
  return yes;
}

// The terms of a roll, or null if the define is not one.
export function rollTerms(ctx, name, seen = new Set()) {
  const { model, say, W } = ctx;
  const d = model.defines.get(name);
  if (!d || seen.has(name)) return null;
  seen.add(name);
  const terms = [];
  let throws = 0;
  const visit = (n) => {
    if (isDefineCall(model, n)) {
      const c = callee(n);
      const a = positional(n);
      if (isThrow(model, c)) {
        throws++;
        const id = say.fixed(a[0]);
        if (typeof id === 'number') terms.push(dieName(W, id) ?? words(W.pieces[id].name));
        else {
          // A die read from a card: (mapEntry "HumanityDie" (what at:S)).
          const m = isCall(a[0], 'mapEntry') ? a[0] : null;
          terms.push(m ? `the ${lower(positional(m)[0].v)} of ${say.place(named(positional(m)[1], 'at'))}` : say.value(a[0]));
        }
        return;
      }
      if (isThrowEach(model, c)) {
        throws++;
        const id = say.fixed(a[1]);
        const pc = say.perCard(a[0]);
        terms.push(`${dieName(W, id)} per ${pc ? words(pc.card) : say.value(a[0])}`);
        return;
      }
      // A define that throws, such as one die read from a card: read through it.
      if (throwsInside(model, c)) visit(expand(model, n));
      return;
    }
    if (isCall(n, 'seq')) return items(n).forEach(visit);
    if (n.t === 'set') return n.items.forEach(visit);
    if (isCall(n, 'if')) {
      const [c, t] = positional(n);
      // (if (> X 0) (add (piece "Bonus") ... count:X)): a fixed bonus.
      if (isCall(t, 'add')) {
        const cnt = named(t, 'count');
        const pc = say.perCard(cnt);
        terms.push(pc ? `${signed(pc.k)} per ${words(pc.card)}` : say.value(cnt));
        return;
      }
      return visit(t);
    }
  };
  visit(d.body);
  return { terms, throws };
}

// "d20 + the humanity die of each card on your body slots": identical terms
// for the sites of one region are merged.
function rollText(terms) {
  const out = [];
  for (const t of terms) {
    const m = /^(.*) of (player \d+'s|your|the) (.+)$/.exec(t);
    const key = m ? `${m[1]}|${m[3]}` : t;
    const last = out[out.length - 1];
    if (last && last.key === key) { last.n++; continue; }
    out.push({ key, t, n: 1, m });
  }
  return out.map((o) => (o.n > 1 && o.m ? `${o.m[1]} of each card in ${o.m[2] === 'the' ? 'the' : 'your'} ${o.m[3]}` : o.t)).join(' + ').replace(/^\+/, '').replace(/\+ \+/g, '+ ').replace(/\+ −/g, '− ');
}

// ------------------------------------------------------------ sections

export function roundsSection(ctx) {
  const { model, W, say } = ctx;
  const out = ['## Rounds'];
  const phases = [];
  walk(W.game, (n) => { if (isCall(n, 'phase')) { phases.push(n); return false; } });
  const next = phases.map((ph) => {
    const np = positional(ph).find((x) => isCall(x, 'nextPhase'));
    const ps = np ? positional(np) : [];
    return { name: positional(ph)[0].v, to: ps[ps.length - 1]?.v, when: ps.length > 1 ? ps[0] : null };
  });
  // The cycle: follow nextPhase from the first phase until it repeats.
  const order = [];
  let cur = next[0];
  while (cur && !order.includes(cur.name)) { order.push(cur.name); cur = next.find((p) => p.name === cur.to); }
  const loopStart = cur ? order.indexOf(cur.name) : -1;
  const once = loopStart > 0 ? order.slice(0, loopStart) : [];
  const loop = loopStart >= 0 ? order.slice(loopStart) : order;
  out.push(`${once.length ? `After ${list(once)}, the` : 'The'} game repeats a round of ${loop.length} phases: ${list(loop.map((p) => `**${p}**`))}.`);
  const rows = next.filter((p) => p.when).map((p) => `- ${p.name} ends, and ${p.to} begins, when ${say.cond(p.when)}.`);
  out.push(rows.join('\n'));
  return out;
}

export function proceduresSection(ctx, skip) {
  const { model, W, say } = ctx;
  const out = ['## Procedures', 'Each phase plays the procedure shown. Procedures are listed in the order they are first used; names in italics refer to these entries.'];
  const phases = [];
  walk(W.game, (n) => { if (isCall(n, 'phase')) { phases.push(n); return false; } });
  const queue = [];
  const seen = new Set(skip);
  const enqueue = (n) => walk(n, (x) => {
    if (isDefineCall(model, x) && !seen.has(callee(x))) { seen.add(callee(x)); queue.push(callee(x)); }
  });
  for (const ph of phases) {
    const play = positional(ph).find((x) => isCall(x, 'play'));
    out.push(`**${positional(ph)[0].v}.** ${cap(say.effect(positional(play)[0], { verbose: true, stepNames: true }))}.`);
    enqueue(play);
  }
  let end = null;
  walk(W.game, (n) => { if (isCall(n, 'end')) { end = n; return false; } });
  if (end) enqueue(end);
  // Defines written out elsewhere are not listed again, but what they use is.
  for (const name of skip) if (model.defines.has(name)) enqueue(model.defines.get(name).body);
  const entries = [];
  while (queue.length) {
    const name = queue.shift();
    const d = model.defines.get(name);
    const call = { t: 'list', items: [{ t: 'str', v: name }, ...Array.from({ length: d.arity }, (_, i) => ({ t: 'param', n: i + 1 }))] };
    if (say.isPlace(call) || say.silent(name) || say.perCard(call)) continue;
    if (isThrow(model, name) || isThrowEach(model, name)) continue;
    const roll = rollTerms(ctx, name);
    const k = kind(ctx, d.body);
    let text;
    if (roll && roll.throws) text = `roll ${rollText(roll.terms)}.`;
    else if (k === 'layout') continue;
    else if (k === 'bool') text = `${say.cond(d.body)}.`;
    else if (k === 'region') text = `${say.region(d.body)}.`;
    else if (k === 'value') text = `${say.value(d.body)}.`;
    else text = `${say.effect(d.body, { verbose: true, stepNames: true })}.`;
    entries.push(`- ***${words(name)}***${d.arity ? ` (${Array.from({ length: d.arity }, (_, i) => `#${i + 1}`).join(', ')})` : ''}: ${cap(text)}`);
    enqueue(d.body);
  }
  out.push(entries.join('\n'));
  return out;
}

const BOOL = new Set(['and', 'or', 'not', '>=', '<=', '>', '<', '=', '!=', 'is', 'can']);
const VALUE = new Set(['+', '-', '*', '%', 'max', 'min', 'count', 'results', 'mapEntry', 'what', 'value', 'id', 'var', 'state']);
const REGION = new Set(['sites', 'intersection', 'union', 'regionSite']);
const EFFECT = new Set(['move', 'seq', 'set', 'add', 'remove', 'fromTo', 'moveAgain', 'then', 'do']);

// What a define body is: an effect, a condition ('bool'), a quantity ('value'),
// a set of sites ('region'), or 'layout': arithmetic on site numbers that
// depends on nothing in play, such as the first site of a player's rows.
export function kind(ctx, n, seen = new Set()) {
  const { model, say, W } = ctx;
  if (n.t === 'num') return 'value';
  if (isDefineCall(model, n)) {
    const name = callee(n);
    if (seen.has(name)) return 'effect';
    seen.add(name);
    if (say.isPlace(n)) return 'region';
    return kind(ctx, model.defines.get(name).body, seen);
  }
  const c = callee(n);
  let hasMove = false;
  walk(n, (x) => { if (EFFECT.has(callee(x))) hasMove = true; });
  if (hasMove && !['forEach'].includes(c) || c === 'forEach' && positional(n)[0]?.t === 'sym') return 'effect';
  if (c === 'if') {
    const [, t, e] = positional(n);
    const kt = kind(ctx, t, new Set(seen));
    return kt === 'layout' && e ? kind(ctx, e, new Set(seen)) : kt;
  }
  if (BOOL.has(c)) return 'bool';
  if (REGION.has(c) || c === 'forEach') return 'region';
  if (VALUE.has(c)) {
    // Arithmetic on parameters and constants only: a site number.
    let state = false;
    walk(n, (x) => {
      if (['count', 'what', 'var', 'state', 'results', 'mover', 'value', 'last', 'from'].includes(callee(x)) && !(callee(x) === 'count' && positional(x)[0]?.v === 'Players')) state = true;
      if (isDefineCall(model, x) && kind(ctx, x, new Set(seen)) !== 'layout') state = true;
    });
    return state ? 'value' : 'layout';
  }
  return 'effect';
}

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

// The defines a body calls directly.
function calls(model, n) {
  const out = new Set();
  walk(n, (x) => { if (isDefineCall(model, x)) out.add(callee(x)); });
  return out;
}

// A define whose body sets one of `vars` to a constant (or to its parameter):
// the define that ends the game sets the variable the (end) rule tests, and
// the one that starts a new round sets the phase counter back.
function setsVar(ctx, name, vars) {
  let yes = false;
  walk(ctx.model.defines.get(name).body, (x) => {
    if (isCall(x, 'set') && positional(x)[0]?.v === 'Var' && vars.has(positional(x)[1]?.v)) {
      const v = positional(x)[2];
      if (v.t === 'param' || typeof ctx.say.fixed(v) === 'number') yes = true;
    }
  });
  return yes;
}

// An (if) that states a rule, rather than guarding against nothing to do,
// such as (if (is Occupied site) ...), or repeating a step until done; or a
// clamp, such as (max 0 ...).
function hasRule(ctx, name) {
  let yes = false;
  walk(ctx.model.defines.get(name).body, (x) => {
    // A clamp is a rule too: (max 0 ...) keeps a count from going below 0.
    if (isCall(x, 'max') || isCall(x, 'min')) yes = true;
    if (!isCall(x, 'if')) return;
    const [c, , e] = positional(x);
    const guard = isCall(c, 'is') || isCall(c, '>') && ctx.say.fixed(positional(c)[1]) === 0;
    if (!guard && !(e && isCall(e, 'moveAgain'))) yes = true;
  });
  return yes;
}

// What each define is, and whether it gets an entry of its own. A value,
// region or condition used in only one place is written where it is used
// (added to say.inline), so this runs before any section is written.
export function defineKinds(ctx) {
  const { model, say } = ctx;
  // How often each define is called anywhere: one used once is written where
  // it is used.
  const uses = new Map();
  const count = (root) => walk(root, (x) => { if (isDefineCall(model, x)) uses.set(callee(x), (uses.get(callee(x)) ?? 0) + 1); });
  for (const d of model.defines.values()) count(d.body);
  count(model.game);

  const info = new Map();
  for (const [name, d] of model.defines) {
    const call = { t: 'list', items: [{ t: 'str', v: name }, ...Array.from({ length: d.arity }, (_, i) => ({ t: 'param', n: i + 1 }))] };
    let k = kind(ctx, d.body);
    const roll = rollTerms(ctx, name);
    if (roll && roll.throws) k = 'roll';
    if (say.isPlace(call) || say.silent(name) || say.perCard(call) || isThrow(model, name) || isThrowEach(model, name) || k === 'layout') k = 'skip';
    // A plain count, such as ("Francs" p), reads well by its name.
    if (k === 'value' && (isCall(d.body, 'count') && !positional(d.body).some((x) => isCall(x, 'results')))) k = 'skip';
    if (k === 'value' && name === say.counter) k = 'skip';   // explained with the science deck
    info.set(name, { kind: k, roll });
  }
  for (const [name, i] of info) {
    if (['value', 'region', 'bool'].includes(i.kind) && uses.get(name) === 1) { say.inline.add(name); i.kind = 'skip'; }
  }

  return info;
}

export function proceduresSection(ctx, described, owned = new Set()) {
  const { model, W, say } = ctx;
  const phases = [];
  walk(W.game, (n) => { if (isCall(n, 'phase')) { phases.push(n); return false; } });
  let end = null;
  walk(W.game, (n) => { if (isCall(n, 'end')) { end = n; return false; } });

  const info = defineKinds(ctx);

  // Which defines get entries: those the phases reach, and, through the
  // defines written out elsewhere, those that add a rule of their own.
  const printed = new Set();
  const queue = [];
  const visit = (name, secondary) => {
    if (printed.has(name) || owned.has(name) || described.has(name)) return;
    const i = info.get(name);
    if (i.kind === 'skip') {
      // Not listed, but what it uses may be.
      if (!queue.some((q) => q.name === name)) queue.push({ name, secondary, through: true });
      return;
    }
    if (secondary && i.kind === 'effect' && !hasRule(ctx, name)) return;
    printed.add(name);
    queue.push({ name, secondary: false });
  };
  for (const ph of phases) for (const c of calls(model, positional(ph).find((x) => isCall(x, 'play')))) visit(c, false);
  if (end) for (const c of calls(model, end)) visit(c, false);
  for (const name of described) if (model.defines.has(name)) for (const c of calls(model, model.defines.get(name).body)) visit(c, true);
  const done = new Set();
  while (queue.length) {
    const { name, secondary } = queue.shift();
    if (done.has(`${name}|${secondary}`)) continue;
    done.add(`${name}|${secondary}`);
    for (const c of calls(model, model.defines.get(name).body)) visit(c, secondary);
  }

  // Sections: the phases that reach a define, with two roots of their own:
  // the define that ends the game, and the one that starts the next round.
  const endVars = new Set();
  if (end) walk(end, (x) => { if (isCall(x, 'var')) endVars.add(positional(x)[0].v); });
  const phaseVars = new Set();
  walk(W.game, (x) => { if (isCall(x, 'nextPhase')) walk(x, (y) => { if (isCall(y, 'var')) phaseVars.add(positional(y)[0].v); }); });
  const endRoots = [...printed].filter((n) => setsVar(ctx, n, endVars));
  const roundRoots = [...printed].filter((n) => !endRoots.includes(n) && setsVar(ctx, n, phaseVars));
  const reach = (roots, blocked) => {
    const seen = new Set();
    const q = [...roots];
    while (q.length) {
      const n = q.shift();
      if (seen.has(n) || blocked.has(n) || owned.has(n)) continue;
      seen.add(n);
      for (const c of calls(model, model.defines.get(n).body)) q.push(c);
    }
    return seen;
  };
  const blocked = new Set([...endRoots, ...roundRoots]);
  const byPhase = phases.map((ph) => ({ name: positional(ph)[0].v, reach: reach([...calls(model, positional(ph).find((x) => isCall(x, 'play')))], blocked) }));
  const roundReach = reach(roundRoots, new Set(endRoots));
  const endReach = reach(endRoots, new Set());
  // Phases that play the same procedure, such as Day and Night both playing
  // ("Turn" ...), share a section.
  const head = (ph) => callee(positional(positional(ph).find((x) => isCall(x, 'play')))[0]) ?? positional(ph)[0].v;
  const sectionOf = new Map();
  for (const ph of phases) {
    const same = phases.filter((o) => head(o) === head(ph)).map((o) => positional(o)[0].v);
    sectionOf.set(positional(ph)[0].v, list(same));
  }
  // A define goes in the section of the first phase that reaches it.
  const groupOf = (n) => {
    const p = byPhase.find((x) => x.reach.has(n));
    if (p) return sectionOf.get(p.name);
    if (roundReach.has(n)) return words(roundRoots[0]);
    if (endReach.has(n)) return 'End of the game';
    return 'Other';
  };

  // Write the sections in the order of the phases, then the round's end and
  // the game's end. Each phase's own play opens its section.
  const groups = new Map();
  const add = (g, line) => { if (!groups.has(g)) groups.set(g, []); groups.get(g).push(line); };
  for (const ph of phases) {
    const name = positional(ph)[0].v;
    const play = positional(ph).find((x) => isCall(x, 'play'));
    const g = sectionOf.get(name);
    add(g, `**${name}.** ${cap(say.effect(positional(play)[0], { verbose: true, stepNames: true }))}.`);
  }
  // Within a section: procedures, then rolls, then conditions, then definitions.
  const rank = { effect: 0, roll: 1, bool: 2, value: 3, region: 3 };
  const ordered = [...printed].map((n, i) => [n, i]).sort((a, b) => rank[info.get(a[0]).kind] - rank[info.get(b[0]).kind] || a[1] - b[1]).map(([n]) => n);
  for (const name of ordered) {
    const d = model.defines.get(name);
    const i = info.get(name);
    let text;
    if (i.kind === 'roll') text = `roll ${rollText(i.roll.terms)}.`;
    else if (i.kind === 'bool') text = `${say.cond(d.body)}.`;
    else if (i.kind === 'region') text = `${say.region(d.body)}.`;
    else if (i.kind === 'value') text = `${say.value(d.body)}.`;
    else text = `${say.effect(d.body, { verbose: true, stepNames: true })}.`;
    add(groupOf(name), `- ***${words(name)}***${d.arity ? ` (${Array.from({ length: d.arity }, (_, j) => `#${j + 1}`).join(', ')})` : ''}: ${cap(text)}`);
  }
  // Sections in phase order (the order their plays were added), then the
  // round's end, then the game's end.
  const tail = [...roundRoots.map(words), 'End of the game', 'Other'];
  const keys = [...groups.keys()].filter((g) => !tail.includes(g)).concat(tail.filter((g) => groups.has(g)));
  const out = ['## Procedures', 'Each phase plays the procedure that opens its section. Names in italics refer to the entries below them.'];
  for (const g of keys) {
    const lines = groups.get(g);
    out.push(`### ${g}`, lines.filter((l) => !l.startsWith('- ')).join('\n\n'), lines.filter((l) => l.startsWith('- ')).join('\n'));
  }
  return out.filter(Boolean);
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

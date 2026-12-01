// Objectives and the end of the game, read from (end ...), the payoffs, and
// the variables they test.
//
// The payoff of each player is a define, ("Won" p), which is a tree of (if)s
// on variables ending in "player p holds objective X". Each leaf is one way to
// win. A variable tested there, such as *over*, is explained by where it is
// set: (set Var "over" 2) happens in two places, and the conditions on the
// way to each are the circumstances of that ending.

import { callee, isCall, positional, named, walk, show } from '../parse.mjs';
import { ev, isDefineCall } from '../model.mjs';
import { pathConditions, varSetters, leaves, startPlaces } from '../facts.mjs';
import { words, lower, list, cap, table } from '../english.mjs';

const items = (n) => (positional(n).length === 1 && positional(n)[0].t === 'set' ? positional(n)[0].items : positional(n));

// (op (var v) k) as { v, test(x) }, or null.
function varTest(W, c, positive) {
  const [a, b] = positional(c);
  const op = callee(c);
  if (!isCall(a, 'var')) return null;
  const k = W.say ? W.say.fixed(b) : ev(W, b);
  if (typeof k !== 'number') return null;
  const f = { '>=': (x) => x >= k, '<=': (x) => x <= k, '>': (x) => x > k, '<': (x) => x < k, '=': (x) => x === k, '!=': (x) => x !== k }[op];
  if (!f) return null;
  return { v: positional(a)[0].v, test: positive ? f : (x) => !f(x) };
}

// "exactly 1", "2 or more", "0 to 3": the values 0..MAX passing every test.
const MAX = 50;
function range(tests) {
  const xs = [];
  for (let x = 0; x <= MAX; x++) if (tests.every((t) => t(x))) xs.push(x);
  if (!xs.length) return 'never';
  const lo = xs[0], hi = xs[xs.length - 1];
  const contiguous = hi - lo + 1 === xs.length;
  if (xs.length === 1) return `exactly ${lo}`;
  if (contiguous && hi === MAX) return `${lo} or more`;
  if (contiguous) return `${lo} to ${hi}`;
  return xs.join(', ');
}

export function objectivesSection(ctx) {
  const { model, say } = ctx;
  const W = { ...ctx.W, say };
  const out = ['## Objectives and the end of the game'];
  let end = null;
  walk(W.game, (n) => { if (isCall(n, 'end')) { end = n; return false; } });
  if (!end) return [];
  const rule = positional(end)[0];
  const endCond = positional(rule)[0];
  const disjuncts = isCall(endCond, 'or') ? items(endCond) : [endCond];
  const endVars = new Set(disjuncts.map((d) => varTest(W, d, true)?.v).filter(Boolean));

  // The define each payoff calls.
  let winner = null;
  walk(rule, (n) => { if (isDefineCall(model, n) && model.defines.get(callee(n)).arity === 1) { winner = callee(n); return false; } });
  if (!winner) return [];
  ctx.owned = new Set([winner]);

  // Objective cards: the pieces of the deck that varies with player count.
  const roles = new Set(startPlaces(W, ctx.P).filter((p) => p.place?.within && !p.place.player && ctx.variesWithPlayers?.has(p.place.name)).map((p) => p.piece));

  // Where a variable is set, and when. Tests of other variables are left to
  // the caller, which merges them into a range.
  const setterText = (s) => {
    const pcs = pathConditions(s.site);
    const conds = pcs.filter((c) => !varTest(W, c.cond, c.positive)).map((c) => `${c.positive ? '' : 'not '}${say.cond(c.cond)}`);
    const notes = pcs.map((c) => c.comment).filter(Boolean);
    const where = `*${words(s.site.within ?? 'Setup')}*`;
    return `in ${where}${conds.length ? `, when ${list(conds)}` : ''}${notes.length ? ` (source comment: “${notes.join('; ')}”)` : ''}`;
  };

  const rows = [];
  for (const leaf of leaves(model.defines.get(winner).body)) {
    const parts = isCall(leaf.node, 'and') ? items(leaf.node) : [leaf.node];
    const role = parts.flatMap((p) => positional(p)).find((a) => a.t === 'str' && roles.has(a.v));
    if (!role) continue;
    const extra = parts.filter((p) => !positional(p).some((a) => a.t === 'str' && roles.has(a.v)));
    const tests = new Map();
    const other = [];
    for (const c of leaf.conds) {
      const t = varTest(W, c.cond, c.positive);
      if (t) { if (!tests.has(t.v)) tests.set(t.v, []); tests.get(t.v).push(t.test); } else other.push(`${c.positive ? '' : 'not '}${say.cond(c.cond)}`);
    }
    const why = [];
    for (const v of endVars) {
      const ts = tests.get(v) ?? [];
      const setters = varSetters(model, v);
      const values = [...new Set(setters.map((s) => ev(W, s.value)).filter((x) => typeof x === 'number'))];
      const ok = values.filter((x) => ts.every((t) => t(x)));
      const causes = [];
      for (const x of ok) {
        const ss = setters.filter((s) => ev(W, s.value) === x && x !== 0);
        if (ss.length) {
          causes.push(list(ss.map(setterText), 'or'));
          // What the setters require of other variables holds here too.
          for (const s of ss) for (const c of pathConditions(s.site)) {
            const t = varTest(W, c.cond, c.positive);
            if (t && t.v !== v && ss.length === 1) { if (!tests.has(t.v)) tests.set(t.v, []); tests.get(t.v).push(t.test); }
          }
        } else {
          const rest = disjuncts.filter((d) => varTest(W, d, true)?.v !== v);
          causes.push(`the game ends because ${list(rest.map((d) => say.cond(d)), 'or')}`);
        }
      }
      why.push(list(causes, 'or'));
      tests.delete(v);
    }
    for (const [v, ts] of tests) why.push(`*${v}* is ${range(ts)}`);
    for (const e of extra) why.push(say.cond(e).replace(/player #1 has/g, 'they have').replace(/player #1's/g, 'their'));
    why.push(...other);
    rows.push([`**${words(role.v)}**`, cap(list(why.filter(Boolean)))]);
  }
  out.push(`The game ends as soon as ${list(disjuncts.map((d) => say.cond(d)), 'or')}. Then each player who meets their objective wins:`);
  out.push(table(['Objective', 'Wins when'], rows));

  // Variables used above, explained by what changes them.
  const glossary = [];
  for (const v of ['stable', ...endVars]) {
    const ss = varSetters(model, v).filter((s) => s.site.within);
    if (ss.length) glossary.push(`*${v}* is changed ${list(ss.map((s) => `in *${words(s.site.within)}*${isCall(s.value, '+') ? ` (${say.value(s.value)})` : ` (to ${say.value(s.value)})`}`))}.`);
  }
  if (glossary.length) out.push(glossary.join(' '));
  return out;
}

// What a science card does, found by tracing where the .lud counts it.
//
// A card is counted by a define taking a player and a card, ("Holds" p "X").
// Each place that count is used gives one effect:
//   - (ThrowEach count (id "D6")): a d6 per card on that roll;
//   - (* k count), or the count alone, inside a define D: D +k per card, and D
//     is then followed to where it is used;
//   - (> count 0) inside a condition: the card enables whatever that guards.

import { callee, isCall, positional, named, show } from '../parse.mjs';
import { ev, isDefineCall } from '../model.mjs';
import { callSites, label } from '../facts.mjs';
import { words, lower, list, signed, pieceWord } from '../english.mjs';
import { dieName } from './components.mjs';

// The define that counts cards: the arity-2 define most often called with a
// card name as its second argument.
export function counterDefine(model, cardNames) {
  const tally = new Map();
  for (const d of model.defines.values()) {
    if (d.arity !== 2) continue;
    const n = callSites(model, d.name).filter((s) => cardNames.has(positional(s.node)[1]?.v)).length;
    if (n) tally.set(d.name, n);
  }
  return [...tally].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

// The first clause of an action's label: "Sacrifice an Igor, unlocked by ..."
// names the action "Sacrifice an Igor".
const actionName = (s) => (s ? s.split(',')[0].trim() : null);

// Where a use sits, for the reader: the action it belongs to, else the define.
function where(ctx, site) {
  return actionName(label(site, ctx.model)) ?? ctx.stepOwner?.(site) ?? (site.within ? lower(site.within) : null);
}

const items = (n) => (positional(n).length === 1 && positional(n)[0].t === 'set' ? positional(n)[0].items : positional(n));
const contains = (root, x) => {
  let found = false;
  const go = (n) => { if (n === x) found = true; if (!found && (n.t === 'list' || n.t === 'set')) n.items.forEach(go); else if (!found && n.t === 'named') go(n.value); };
  go(root);
  return found;
};

// "you are garrisoned" becomes "you are not garrisoned".
function negate(t) {
  if (/^you (are|can|have) /.test(t)) return t.replace(/^you (are|can|have) /, (m, v) => `you ${v === 'have' ? "don't have" : `${v} not`} `);
  return `not ${t}`;
}

export function scienceEffects(ctx, card, counter) {
  const { model, W } = ctx;
  const out = [];
  for (const s of callSites(model, counter).filter((x) => positional(x.node)[1]?.v === card)) {
    const parent = s.path[s.path.length - 1];
    if (isDefineCall(model, parent) && positional(parent)[0] === s.node) {
      const die = ev(W, positional(parent)[1]);
      const dn = typeof die === 'number' ? dieName(W, die) : null;
      if (dn) { out.push(`${dn} on every ${lower(s.within)}`); continue; }
    }
    if (isCall(parent, '>') && ev(W, positional(parent)[1]) === 0) {
      const g = guarded(ctx, s, s.node);
      if (g) out.push(g);
      continue;
    }
    let k = 1;
    if (isCall(parent, '*')) k = positional(parent).map((x) => ev(W, x)).find((x) => typeof x === 'number') ?? 1;
    out.push(...amount(ctx, s.within, k));
  }
  return [...new Set(out)];
}

// The unit an effect define adds: Gain adds Francs, so "gain +1 fr.".
function unit(ctx, name) {
  let u = null;
  const d = ctx.model.defines.get(name);
  const go = (n) => {
    if (isCall(n, 'add') && named(n, 'count')?.t === 'param') {
      const piece = positional(positional(n)[0])[0];
      if (piece?.t === 'str') u = pieceWord(piece.v, 2);
    }
    if (n.t === 'list' || n.t === 'set') n.items.forEach(go);
    else if (n.t === 'named') go(n.value);
  };
  go(d.body);
  return u;
}

// "+k" to a define, followed to where the define is used.
function amount(ctx, define, k) {
  const { model, say } = ctx;
  const out = [];
  for (const u of callSites(model, define)) {
    const parent = u.path[u.path.length - 1];
    const at = where(ctx, u);
    if (isCall(parent, '>') && ev(ctx.W, positional(parent)[1]) === 0) {
      const g = guarded(ctx, u, u.node);
      if (g) out.push(g);
      continue;
    }
    // A count of pieces added, as in a fixed bonus on a roll.
    if (parent.t === 'named' && parent.name === 'count') { out.push(`${signed(k)} on every ${lower(u.within)}`); continue; }
    const eff = [...u.path].reverse().find((x) => isDefineCall(model, x) && !say.isPlace(x) && model.defines.get(callee(x)).arity <= 1);
    if (eff && (isCall(parent, '+') || parent === eff)) {
      const un = unit(ctx, callee(eff));
      out.push(`${lower(callee(eff))} ${signed(k)}${un ? ` ${un}` : ''}${at ? ` (${at})` : ''}`);
    } else {
      out.push(`${lower(define)} ${signed(k)}`);
    }
  }
  return out;
}

// A condition (> x 0) on the card, or on a define counting it, at `node`.
function guarded(ctx, s, node) {
  const { say, W } = ctx;
  const cmp = s.path[s.path.length - 1];
  const at = where(ctx, s);
  const and = [...s.path].reverse().find((x) => isCall(x, 'and'));
  const others = and ? items(and).filter((x) => !contains(x, node)) : [];
  const when = others.map((x) => say.cond(x)).join(' and ');
  const iff = [...s.path].reverse().find((x) => isCall(x, 'if') && contains(positional(x)[0], node));
  if (iff) {
    const then = positional(iff)[1];
    // (if (> D 0) (add ... count:D)) only avoids adding nothing.
    if (contains(then, node) || show(then).includes(show(node))) return null;
    return `${when ? `when ${when}, ` : 'also '}${say.effect(then, { stepNames: true })}${at ? ` (${at})` : ''}`;
  }
  if (actionName(label(s, ctx.model))) return `lets you use ${actionName(label(s, ctx.model))}`;
  // One branch of an (or): the card opens another way to the same thing.
  const or = [...s.path].reverse().find((x) => isCall(x, 'or'));
  if (or) {
    const rest = items(or).filter((x) => !contains(x, node)).map((x) => negate(say.cond(x)));
    // The condition by its name, even where it is otherwise written out in full.
    const folded = say.inline.delete(s.within);
    const what = say.cond({ t: 'list', items: [{ t: 'str', v: s.within }] });
    if (folded) say.inline.add(s.within);
    return `${what} even if ${list(rest, 'and')}${when ? `, when ${when}` : ''}`;
  }
  return `${lower(s.within)}${when ? ` when ${when}` : ''}`;
}

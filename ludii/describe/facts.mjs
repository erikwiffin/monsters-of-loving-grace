// Facts read off the .lud, before any English is written: what is placed where
// at the start, what each card carries, and where each define is used.

import { callee, isCall, positional, named, walk, show } from './parse.mjs';
import { ev, expand, isDefineCall, nameOf } from './model.mjs';

// Every (place ...) in the start rules, with define calls such as ("Decks")
// expanded: [{ piece, sites, count, place }].
export function startPlaces(W, P) {
  const out = [];
  const visit = (n) => {
    if (isDefineCall(W.model, n)) return visit(expand(W.model, n));
    if (n.t === 'set') return n.items.forEach(visit);
    if (isCall(n, 'start')) return positional(n).forEach(visit);
    if (!isCall(n, 'place')) return;
    const [piece, where] = positional(n);
    let sites = ev(W, where);
    if (typeof sites === 'number') sites = [sites];
    const count = ev(W, named(n, 'count')) ?? 1;
    out.push({ piece: piece.v, sites, count, total: sites.length * count, place: nameOf(W, P, sites[0]) });
  };
  walk(W.game, (n) => { if (isCall(n, 'start')) { visit(n); return false; } });
  return out;
}

// For a map, the define that reads it, and the value a reader gets: Vitality
// is stored plus 10 and read through (- (mapEntry "Vitality" ...) 10).
export function mapReader(W, map) {
  for (const d of W.model.defines.values()) {
    if (d.arity !== 1) continue;
    let hits = 0;
    walk(d.body, (x) => { if (isCall(x, 'mapEntry') && positional(x)[0].v === map) hits++; });
    if (hits !== 1 || isCall(d.body, 'mapEntry')) continue;
    const decode = (v) => {
      const sub = (x) => {
        if (isCall(x, 'mapEntry') && positional(x)[0].v === map) return { t: 'num', v };
        if (x.t === 'list' || x.t === 'set') return { ...x, items: x.items.map(sub) };
        return x;
      };
      return ev(W, sub(d.body));
    };
    if (typeof decode(0) === 'number') return { define: d.name, decode };
  }
  return { define: null, decode: (v) => v };
}

// Every call of a define, with the chain of enclosing nodes, the define it
// sits in (or null for the game itself) and the trailing comment of the
// nearest enclosing node that has one.
export function callSites(model, name) {
  const out = [];
  const scan = (root, within) => {
    const stack = [];
    const go = (n) => {
      if (isDefineCall(model, n) && callee(n) === name) out.push({ node: n, within, path: [...stack] });
      stack.push(n);
      if (n.t === 'list' || n.t === 'set') n.items.forEach(go);
      else if (n.t === 'named') go(n.value);
      else if (n.t === 'angle') go(n.node);
      stack.pop();
    };
    go(root);
  };
  for (const d of model.defines.values()) scan(d.body, d.name);
  scan(model.game, null);
  return out;
}

// The comment that labels a call: its own, or that of the nearest enclosing
// define call. Only define calls count, so that a comment explaining an (if)
// is not taken for the name of an action.
export function label(site, model) {
  const isDef = (n) => n.t === 'list' && n.items[0]?.t === 'str' && (!model || model.defines.has(n.items[0].v));
  if (site.node.comment && isDef(site.node)) return site.node.comment;
  for (let i = site.path.length - 1; i >= 0; i--) if (site.path[i].comment && isDef(site.path[i])) return site.path[i].comment;
  return null;
}

export { show };

// The conditions under which a call site is reached: each enclosing (if)
// contributes its condition, or its negation on the else branch.
export function pathConditions(site) {
  const out = [];
  const chain = [...site.path, site.node];
  for (let i = 0; i < chain.length - 1; i++) {
    if (!isCall(chain[i], 'if')) continue;
    const [c, t, e] = positional(chain[i]);
    if (chain[i + 1] === t) out.push({ cond: c, positive: true, comment: chain[i].comment });
    else if (chain[i + 1] === e) out.push({ cond: c, positive: false, comment: chain[i].comment });
  }
  return out;
}

// Every (set Var "name" value), with literal values found through defines:
// (define "GameOver" (seq {(set Var "over" #1) ...})) called as ("GameOver" 2)
// sets over to 2 wherever it is called. Returns [{ value, site, within }].
export function varSetters(model, name) {
  const out = [];
  const visit = (root, within) => {
    const stack = [];
    const go = (n) => {
      if (isCall(n, 'set') && positional(n)[0]?.v === 'Var' && positional(n)[1]?.v === name) {
        const v = positional(n)[2];
        const site = { node: n, path: [...stack], within };
        if (v.t === 'param' && within) {
          for (const c of callSites(model, within)) {
            const arg = positional(c.node)[v.n - 1];
            out.push({ value: arg, site: { node: c.node, path: c.path, within: c.within }, via: within });
          }
        } else out.push({ value: v, site, within });
      }
      stack.push(n);
      if (n.t === 'list' || n.t === 'set') n.items.forEach(go);
      else if (n.t === 'named') go(n.value);
      stack.pop();
    };
    go(root);
  };
  for (const d of model.defines.values()) visit(d.body, d.name);
  visit(model.game, null);
  return out;
}

// Splits an (if) tree into its leaves, each with the conditions leading to it.
export function leaves(n, conds = []) {
  if (isCall(n, 'if')) {
    const [c, t, e] = positional(n);
    return [...leaves(t, [...conds, { cond: c, positive: true }]), ...(e ? leaves(e, [...conds, { cond: c, positive: false }]) : [])];
  }
  return [{ node: n, conds }];
}

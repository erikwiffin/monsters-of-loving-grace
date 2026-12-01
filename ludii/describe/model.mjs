// Loads a parsed .lud into something that can be asked questions: its defines,
// the game for a given option (player count), the pieces and maps, and a
// partial evaluator that works out whatever does not depend on the state of
// play, such as a capacity at 5 players or the sites of a region.

import { parse, callee, isCall, args, positional, named, walk } from './parse.mjs';

const clone = (n) => JSON.parse(JSON.stringify(n));

export function load(src) {
  const top = parse(src);
  const defines = new Map();
  for (const n of top.filter((n) => isCall(n, 'define'))) {
    // A define is textual: its body may be several nodes, as in "Decks".
    const [name, ...rest] = args(n);
    const body = rest.length === 1 ? rest[0] : { t: 'set', items: rest, splice: true, line: n.line };
    let arity = 0;
    walk(body, (x) => { if (x.t === 'param') arity = Math.max(arity, x.n); });
    defines.set(name.v, { name: name.v, body, arity, doc: n.doc, comment: n.comment });
  }
  const game = top.find((n) => isCall(n, 'game'));
  const metadata = top.find((n) => isCall(n, 'metadata'));
  const options = top.filter((n) => isCall(n, 'option')).map(readOption);
  return { top, defines, game, metadata, options };
}

// (option "Players" <Players> args:{<num> <start> <payoffs>} {(item "3" <3> <(...)> ... "3 players.") ...})
function readOption(n) {
  const [label] = positional(n);
  const slotNames = named(n, 'args').items.map((o) => o.v);
  const list = positional(n).find((a) => a.t === 'set');
  const items = [];
  for (const it of list.items) {
    if (it.t === 'sym' && it.v === '*') { items[items.length - 1].isDefault = true; continue; }
    const [name, ...rest] = positional(it);
    const values = {};
    slotNames.forEach((s, i) => {
      const v = rest[i];
      values[s] = v.t === 'angle' ? v.node : v.t === 'opt' ? (/^-?\d+$/.test(v.v) ? { t: 'num', v: +v.v } : { t: 'sym', v: v.v }) : v;
    });
    items.push({ name: name.v, values, text: rest[slotNames.length]?.v });
  }
  return { label: label.v, items };
}

// The game with each <Option:slot> replaced by the chosen item's value.
export function instantiate(model, choice = {}) {
  const fill = (n) => {
    if (n.t === 'opt') {
      const [label, slot] = n.v.split(':');
      const opt = model.options.find((o) => o.label === label);
      if (opt && slot) {
        const item = opt.items.find((i) => i.name === String(choice[label])) ?? opt.items.find((i) => i.isDefault) ?? opt.items[0];
        return clone(item.values[slot]);
      }
      return n;
    }
    if (n.t === 'list' || n.t === 'set') return { ...n, items: n.items.map(fill) };
    if (n.t === 'named') return { ...n, value: fill(n.value) };
    if (n.t === 'angle') return { ...n, node: fill(n.node) };
    return n;
  };
  return fill(model.game);
}

// Replaces #1, #2, ... in a define's body by the arguments of a call.
export function expand(model, call) {
  const d = model.defines.get(callee(call));
  const a = args(call);
  const sub = (n) => {
    if (n.t === 'param') return a[n.n - 1] ? clone(a[n.n - 1]) : n;
    if (n.t === 'list' || n.t === 'set') return { ...n, items: n.items.map(sub) };
    if (n.t === 'named') return { ...n, value: sub(n.value) };
    return n;
  };
  return sub(d.body);
}

export const isDefineCall = (model, n) => !!n && n.t === 'list' && n.items[0]?.t === 'str' && model.defines.has(n.items[0].v);

// ---------------------------------------------------------------- the world for a player count

export function world(model, players) {
  const game = instantiate(model, { Players: players });
  const equipment = game.items.find((n) => isCall(n, 'equipment'));
  const eq = positional(equipment)[0].items;
  const board = eq.find((n) => isCall(n, 'board'));
  const shape = positional(board)[0];
  const [rows, cols] = positional(shape).map((x) => x.v);

  // Ludii numbers components from 1 in declaration order; an Each piece is one
  // component per player.
  const pieces = [null];
  for (const p of eq.filter((n) => isCall(n, 'piece'))) {
    const [name, owner] = positional(p);
    if (owner.v === 'Each') for (let i = 1; i <= players; i++) pieces.push({ name: name.v + i, base: name.v, owner: i });
    else pieces.push({ name: name.v, base: name.v, owner: 0 });
  }
  const pieceId = (name) => pieces.findIndex((p) => p && p.name === name);

  const W = { model, game, players, rows, cols, pieces, pieceId, maps: new Map() };
  for (const m of eq.filter((n) => isCall(n, 'map'))) {
    const [name, set] = positional(m);
    const entries = new Map();
    for (const pair of set.items) {
      const [k, v] = positional(pair).map((x) => ev(W, x));
      entries.set(k, v);
    }
    W.maps.set(name.v, entries);
  }
  return W;
}

// ---------------------------------------------------------------- the partial evaluator
//
// Returns a number, a boolean, a region (sorted array of sites), or undefined
// when the value depends on the state of play. `env` binds (site), (value) and
// (player) inside forEach.

const U = undefined;
const known = (...xs) => xs.every((x) => x !== U);
const region = (xs) => [...new Set(xs)].sort((a, b) => a - b);

export function ev(W, n, env = {}) {
  if (!n) return U;
  switch (n.t) {
    case 'num': return n.v;
    case 'sym':
      if (n.v === 'True') return true;
      if (n.v === 'False') return false;
      return U;
    case 'set': {
      const out = [];
      for (const x of n.items) {
        if (x.t === 'range') for (let i = x.from; i <= x.to; i++) out.push(i);
        else {
          const v = ev(W, x, env);
          if (v === U) return U;
          out.push(v);
        }
      }
      return out;
    }
    case 'list': break;
    default: return U;
  }
  if (isDefineCall(W.model, n)) return ev(W, expand(W.model, n), env);
  const name = callee(n);
  const ps = positional(n);
  const val = (x) => ev(W, x, env);
  const nums = () => {
    // (+ a b) or (+ {a b c})
    const xs = ps.length === 1 && ps[0].t === 'set' ? ps[0].items.map(val) : ps.map(val);
    return known(...xs) ? xs : U;
  };
  switch (name) {
    case '+': { const xs = nums(); return xs && xs.reduce((a, b) => a + b, 0); }
    case '*': { const xs = nums(); return xs && xs.reduce((a, b) => a * b, 1); }
    case '-': { const xs = nums(); return xs && (xs.length === 1 ? -xs[0] : xs[0] - xs[1]); }
    case '/': { const xs = nums(); return xs && Math.trunc(xs[0] / xs[1]); }
    case '%': { const xs = nums(); return xs && xs[0] % xs[1]; }
    case 'max': case 'min': {
      if (ps.length === 1 && isCall(ps[0], 'results')) return U;
      const xs = nums();
      return xs && Math[name](...xs);
    }
    case '>=': case '<=': case '>': case '<': case '=': case '!=': {
      const [a, b] = ps.map(val);
      if (!known(a, b)) return U;
      return { '>=': a >= b, '<=': a <= b, '>': a > b, '<': a < b, '=': a === b, '!=': a !== b }[name];
    }
    case 'and': case 'or': {
      const xs = ps.length === 1 && ps[0].t === 'set' ? ps[0].items.map(val) : ps.map(val);
      if (name === 'and' && xs.includes(false)) return false;
      if (name === 'or' && xs.includes(true)) return true;
      return known(...xs) ? name === 'and' : U;
    }
    case 'not': { const v = val(ps[0]); return v === U ? U : !v; }
    case 'if': {
      const c = val(ps[0]);
      if (c === U) return U;
      return c ? val(ps[1]) : ps[2] ? val(ps[2]) : U;
    }
    case 'count':
      if (ps.length === 1 && ps[0].t === 'sym' && ps[0].v === 'Players') return W.players;
      return U;
    case 'id':
      if (ps.length === 1 && ps[0].t === 'str') { const i = W.pieceId(ps[0].v); return i > 0 ? i : U; }
      return U;
    case 'site': return env.site;
    case 'value': return ps.length === 0 ? env.value : U;
    case 'player': return ps.length === 0 ? env.player : U;
    case 'column': { const s = val(named(n, 'of')); return s === U ? U : s % W.cols; }
    case 'row': { const s = val(named(n, 'of')); return s === U ? U : Math.floor(s / W.cols); }
    case 'mapEntry': {
      const [m, k] = ps;
      const key = val(k);
      const map = W.maps.get(m.v);
      return map && key !== U ? (map.has(key) ? map.get(key) : key) : U;
    }
    case 'sites': {
      if (ps.length === 1 && ps[0].t === 'set') return region(val(ps[0]) ?? []);
      if (ps[0]?.t === 'sym' && ps[0].v === 'Row') {
        const r = val(ps[1]);
        return r === U ? U : Array.from({ length: W.cols }, (_, i) => r * W.cols + i);
      }
      return U;
    }
    case 'union': case 'intersection': {
      const rs = ps.map(val);
      if (!known(...rs) || !rs.every(Array.isArray)) return U;
      if (name === 'union') return region(rs.flat());
      return region(rs[0].filter((s) => rs.slice(1).every((r) => r.includes(s))));
    }
    case 'forEach': {
      // (forEach region if:cond): a filtered region.
      const cond = named(n, 'if');
      const r = val(ps[0]);
      if (!cond || !Array.isArray(r)) return U;
      const out = [];
      for (const s of r) {
        const c = ev(W, cond, { ...env, site: s });
        if (c === U) return U;
        if (c) out.push(s);
      }
      return out;
    }
    case 'regionSite': {
      const r = val(ps[0]);
      const i = val(named(n, 'index'));
      return Array.isArray(r) && i !== U ? r[i] : U;
    }
    default: return U;
  }
}

// ---------------------------------------------------------------- naming sites and regions
//
// A define whose value is a site or a region gives that place a name. Defines
// taking one argument are tried with each player number, as in ("Purse" 2).
// Only defines used where a place is expected count, so that a step number
// such as (define "Publish" 7) is not mistaken for site 7.

const PLACE_ARGS = new Set(['at', 'in']);
function placeDefines(model) {
  const out = new Set();
  const mark = (x) => { if (isDefineCall(model, x)) out.add(callee(x)); };
  const scan = (n) => walk(n, (x) => {
    if (x.t === 'named' && PLACE_ARGS.has(x.name)) mark(x.value);
    if (isCall(x, 'to') || isCall(x, 'from') || isCall(x, 'remove') || isCall(x, 'Occupied')) mark(positional(x)[0]);
    if ((isCall(x, 'is') || isCall(x, 'place')) && positional(x)[1]) mark(positional(x)[1]);
    if (['intersection', 'union', 'Occupied', 'FirstEmpty', 'forEach'].includes(callee(x)) || callee(x) === 'sites' && positional(x)[0]?.t === 'str') for (const a of positional(x)) mark(a);
    if (isCall(x, 'results')) { mark(named(x, 'from')); mark(named(x, 'to')); }
  });
  for (const d of model.defines.values()) scan(d.body);
  scan(model.game);
  for (const o of model.options) for (const it of o.items) for (const v of Object.values(it.values)) scan(v);
  // Follow wrappers: ("Occupied" ("PartDeck")) marks PartDeck as well.
  return out;
}

// What each define's first argument ranges over, from how it is called: a
// player when it is given (mover) or (player), else the numbers it is given.
export function argDomains(model) {
  const dom = new Map();   // define -> { player: bool, numbers: Set, other: bool }
  const note = (x) => {
    if (!isDefineCall(model, x)) return;
    const a = positional(x)[0];
    if (!a) return;
    const d = dom.get(callee(x)) ?? { player: false, numbers: new Set(), other: false };
    if (isCall(a, 'mover') || isCall(a, 'player')) d.player = true;
    else if (a.t === 'num') d.numbers.add(a.v);
    else if (a.t !== 'param') d.other = true;
    dom.set(callee(x), d);
  };
  for (const d of model.defines.values()) walk(d.body, note);
  walk(model.game, note);
  for (const o of model.options) for (const it of o.items) for (const v of Object.values(it.values)) walk(v, note);
  return dom;
}

export function places(W) {
  const model = W.model;
  const used = placeDefines(model);
  const doms = argDomains(model);
  const sites = new Map();     // site -> [{ name, arg }]
  const regions = [];          // { name, arg, sites }
  for (const d of model.defines.values()) {
    if (!used.has(d.name) || d.arity > 1) continue;
    let tries = [null];
    if (d.arity === 1) {
      const dom = doms.get(d.name);
      if (!dom || dom.other && !dom.player) continue;
      tries = dom.player ? Array.from({ length: W.players }, (_, i) => i + 1) : [...dom.numbers].sort((a, b) => a - b);
    }
    for (const p of tries) {
      const call = { t: 'list', items: [{ t: 'str', v: d.name }, ...(p !== null ? [{ t: 'num', v: p }] : [])] };
      const v = ev(W, call);
      const player = doms.get(d.name)?.player ? p : null;
      const arg = player === null ? p : null;
      if (typeof v === 'number') {
        if (!sites.has(v)) sites.set(v, []);
        sites.get(v).push({ name: d.name, player, arg });
      } else if (Array.isArray(v) && v.length) regions.push({ name: d.name, player, arg, sites: v });
    }
  }
  return { sites, regions };
}

// The best name for a site: a site define, else the smallest named region
// holding it.
export function nameOf(W, P, site) {
  if (P.sites.has(site)) return P.sites.get(site)[0];
  const r = P.regions.filter((r) => r.sites.includes(site)).sort((a, b) => a.sites.length - b.sites.length)[0];
  return r ? { name: r.name, player: r.player, arg: r.arg, within: true } : null;
}

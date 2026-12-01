// English for Ludii expressions: quantities, places, conditions and effects.
//
// Each rule here is about Ludii, not about this game, with one exception: a
// define call is read by its name. ("Francs" (mover)) is "your Francs" and
// ("RaiseSuspicion" 1) is "raise suspicion by 1", because the designer's names
// are the best English the file has.

import { callee, isCall, positional, named, args, show, walk } from './parse.mjs';
import { ev, expand, isDefineCall, nameOf } from './model.mjs';
import { words, lower, placeName, pieceWord, num, list, cap, byPlayers } from './english.mjs';

export class Say {
  constructor(W, P, worlds = new Map([[W.players, W]])) {
    this.W = W;
    this.worlds = worlds;
    this.P = P;
    this.model = W.model;
    this.pieceNames = new Set(W.pieces.filter(Boolean).flatMap((p) => words(p.base).split(' ')));
    this.unknown = new Map();   // ludemes with no English, and how often
  }

  def(name) { return this.model.defines.get(name); }

  // A value fixed by the rules: the same at every player count. A value that
  // depends on the player count, like a capacity, is given by count.
  fixed(n) {
    const vs = [...this.worlds.values()].map((W) => ev(W, n));
    return vs.every((v) => v === vs[0]) ? vs[0] : undefined;
  }

  byCount(n) {
    const out = {};
    for (const [k, W] of this.worlds) {
      const v = ev(W, n);
      if (typeof v !== 'number') return null;
      out[k] = v;
    }
    return out;
  }

  miss(n) {
    const k = callee(n) ?? n.t;
    this.unknown.set(k, (this.unknown.get(k) ?? 0) + 1);
    return `\`${show(n).slice(0, 60)}\``;
  }

  // ------------------------------------------------------------ players
  // (mover) is "you"; (player) inside forEach Player is "each player".
  owner(n) {
    if (!n) return null;
    if (isCall(n, 'mover') || (n.t === 'sym' && n.v === 'Mover')) return 'your';
    if (isCall(n, 'player') || (n.t === 'sym' && n.v === 'Player')) return "each player's";
    if (n.t === 'num') return `player ${n.v}'s`;
    if (n.t === 'param') return `player #${n.n}'s`;
    return `${this.value(n)}'s`;
  }

  // ------------------------------------------------------------ quantities
  value(n) {
    const v = this.fixed(n);
    if (typeof v === 'number') return String(v);
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    if (isCall(n, 'count') && positional(n)[0]?.v === 'Players') return 'the number of players';
    const per = this.byCount(n);
    if (per) return byPlayers(per);
    if (n.t === 'named') return this.value(n.value);
    if (n.t === 'param') return `#${n.n}`;
    if (n.t === 'str') return words(n.v);
    if (isDefineCall(this.model, n)) return this.quantity(n);
    const ps = positional(n);
    switch (callee(n)) {
      case 'var': return `*${ps[0].v}*`;
      case '+': {
        const xs = ps.length === 1 && ps[0].t === 'set' ? ps[0].items : ps;
        return xs.map((x) => this.value(x)).join(' + ');
      }
      case '-': return ps.length === 1 ? `−${this.value(ps[0])}` : `${this.value(ps[0])} − ${this.value(ps[1])}`;
      case '*': return `${this.value(ps[0])} × ${this.value(ps[1])}`;
      case 'max': return `the larger of ${list(ps.map((x) => this.value(x)))}`;
      case 'min': return `the smaller of ${list(ps.map((x) => this.value(x)))}`;
      case 'count': return this.count(n);
      case 'if': return `${this.value(ps[1])} if ${this.cond(ps[0])}, else ${this.value(ps[2])}`;
      case 'mover': return 'you';
      case 'player': return 'each player';
      case 'value':
        if (isCall(n, 'value') && ps[0]?.t === 'sym' && ps[0].v === 'Random') return `a random number from ${this.range(ps[1])}`;
        return 'the value';
      case 'what': return `the piece at ${this.place(named(n, 'at'))}`;
      case 'id': return pieceWord(ps[0].v);
      case 'mapEntry': return `the ${lower(ps[0].v)} of ${this.value(ps[1])}`;
      case 'state': return `the state of ${this.place(named(n, 'at'))}`;
      default: return this.miss(n);
    }
  }

  range(n) {
    const [a, b] = positional(n);
    return `${this.value(a)} to ${this.value(b)}`;
  }

  count(n) {
    const ps = positional(n);
    const kind = ps[0]?.t === 'sym' ? ps[0].v : null;
    if (kind === 'Players') return 'the number of players';
    if (kind === 'Sites') {
      const r = named(n, 'in');
      if (isDefineCall(this.model, r) && callee(r) === 'Occupied') return `the number of cards in ${this.region(positional(r)[0])}`;
      return `the number of sites in ${this.region(r)}`;
    }
    if (kind === 'Pieces') {
      const who = ps[1];
      const what = ps[2];
      const where = named(n, 'in');
      const thing = what ? plural2(pieceWord(what.v, 2)) : 'pieces';
      const own = who && who.t === 'sym' && who.v !== 'Shared' ? `${this.owner(who)} ` : '';
      return `the number of ${own}${thing}${where ? ` in ${this.region(where)}` : ''}`;
    }
    const at = named(n, 'at');
    if (at) return `the count at ${this.place(at)}`;
    return this.miss(n);
  }

  // A define used as a quantity reads as its name, owned by its argument.
  quantity(n) {
    const name = callee(n);
    const d = this.def(name);
    const a = positional(n);
    const site = ev(this.W, n);
    if (typeof site === 'number' || Array.isArray(site)) return this.place(n);
    const noun = lower(name, this.pieceNames);
    if (d.arity === 0) return noun;
    if (d.arity === 1) return `${this.owner(a[0])} ${noun}`;
    // ("Holds" (mover) "Name"): the second argument is a piece.
    if (a[1]?.t === 'str') return `${this.owner(a[0])} ${noun} of ${words(a[1].v)}`;
    return `${noun}(${a.map((x) => this.value(x)).join(', ')})`;
  }

  // ------------------------------------------------------------ places
  place(n) {
    if (!n) return '?';
    if (n.t === 'named') return this.place(n.value);
    if (isDefineCall(this.model, n)) {
      const name = callee(n);
      const d = this.def(name);
      const a = positional(n);
      if (d.arity === 1 && this.isPlayerArg(a[0])) return `${this.owner(a[0])} ${placeName(name)}`;
      if (d.arity === 0) return `the ${placeName(name)}`;
    }
    const v = ev(this.W, n);
    if (typeof v === 'number') {
      const nm = nameOf(this.W, this.P, v);
      if (nm) return `${nm.within ? 'a site of ' : ''}${nm.player ? `player ${nm.player}'s` : 'the'} ${placeName(nm.name)}`;
      return `site ${v}`;
    }
    if (isCall(n, 'last')) return positional(n)[0].v === 'To' ? 'where it went' : 'where it came from';
    if (isCall(n, 'from')) return 'the chosen site';
    if (isCall(n, 'site')) return 'that site';
    if (isDefineCall(this.model, n)) return this.region(n);
    return this.region(n);
  }

  // The one kind of piece ever added to a place named by a define, if any:
  // a Creature is the only piece added at ("CreatureSite" p).
  occupant(n) {
    if (!isDefineCall(this.model, n)) return null;
    const name = callee(n);
    const found = new Set();
    const scan = (root) => walk(root, (x) => {
      if (isCall(x, 'add') && isCall(positional(x)[1], 'to') && callee(positional(positional(x)[1])[0]) === name) {
        const piece = positional(positional(x)[0])[0];
        found.add(piece?.t === 'str' ? piece.v : '?');
      }
    });
    for (const d of this.model.defines.values()) scan(d.body);
    scan(this.model.game);
    return found.size === 1 && !found.has('?') ? [...found][0] : null;
  }

  isPlayerArg(a) {
    return a && (isCall(a, 'mover') || isCall(a, 'player') || (a.t === 'sym' && ['Mover', 'Player'].includes(a.v)) || a.t === 'param');
  }

  region(n) {
    if (!n) return '?';
    if (n.t === 'named') return this.region(n.value);
    if (isDefineCall(this.model, n)) {
      const name = callee(n);
      const d = this.def(name);
      const a = positional(n);
      if (name === 'Occupied' || name === 'FirstEmpty') return this.region(a[0]);
      if (d.arity === 0) return `the ${placeName(name)}`;
      if (d.arity === 1 && this.isPlayerArg(a[0])) return `${this.owner(a[0])} ${placeName(name)}`;
      return `${placeName(name)} ${a.map((x) => this.value(x)).join(' ')}`;
    }
    const v = ev(this.W, n);
    if (Array.isArray(v)) {
      const nm = this.P.regions.find((r) => r.sites.length === v.length && r.sites.every((s, i) => s === v[i]));
      if (nm) return `the ${placeName(nm.name)}`;
    }
    if (typeof v === 'number') return this.place(n);
    switch (callee(n)) {
      case 'union': return list(positional(n).map((x) => this.region(x)));
      case 'intersection': return this.region(positional(n)[0]);
      case 'sites': {
        const ps = positional(n);
        if (ps[0]?.t === 'sym' && ps[0].v === 'Random') return `a random card in ${this.region(ps[1])}`;
        if (ps[0]?.t === 'sym' && ps[0].v === 'Occupied') return 'occupied sites';
        break;
      }
      case 'forEach': return `${this.region(positional(n)[0])} where ${this.cond(named(n, 'if'))}`;
      default: break;
    }
    return this.miss(n);
  }

  // ------------------------------------------------------------ conditions
  cond(n) {
    const v = this.fixed(n);
    if (v === true) return 'always';
    if (v === false) return 'never';
    if (isDefineCall(this.model, n)) {
      const d = this.def(callee(n));
      const a = positional(n);
      const noun = lower(callee(n), this.pieceNames);
      if (d.arity === 0) return noun;
      return `${noun} (${a.map((x) => this.value(x)).join(', ')})`;
    }
    const ps = positional(n);
    const cmp = { '>=': 'is at least', '<=': 'is at most', '>': 'is more than', '<': 'is less than', '=': 'is', '!=': 'is not' };
    const name = callee(n);
    if (cmp[name]) {
      const [a, b] = ps;
      const bv = ev(this.W, b);
      // (> (count Sites in:("Occupied" R)) 0): R is not empty.
      if (name === '>' && bv === 0 && isCall(a, 'count') && named(a, 'in')) {
        const r = named(a, 'in');
        return `there is a card in ${this.region(isDefineCall(this.model, r) && callee(r) === 'Occupied' ? positional(r)[0] : r)}`;
      }
      if (name === '=' && bv === 0 && isCall(a, 'count') && named(a, 'in')) {
        const r = named(a, 'in');
        return `${this.region(isDefineCall(this.model, r) && callee(r) === 'Occupied' ? positional(r)[0] : r)} is empty`;
      }
      // (> ("Holds" (mover) "X") 0): you have X.
      if (name === '>' && bv === 0 && isDefineCall(this.model, a) && positional(a)[1]?.t === 'str') {
        return `${this.owner(positional(a)[0]) === 'your' ? 'you have' : `${this.owner(positional(a)[0])} has`} ${words(positional(a)[1].v)}`;
      }
      if (name === '>' && bv === 0) return `${this.value(a)} is more than 0`;
      if (name === '=' && isCall(a, 'var') && isCall(b, 'mover')) return `you are the *${positional(a)[0].v}*`;
      return `${this.value(a)} ${cmp[name]} ${this.value(b)}`;
    }
    switch (name) {
      case 'and': case 'or': {
        const xs = (ps.length === 1 && ps[0].t === 'set' ? ps[0].items : ps).filter((x) => ev(this.W, x) !== (name === 'and'));
        return list(xs.map((x) => this.cond(x)), name);
      }
      case 'not': return `not (${this.cond(ps[0])})`;
      case 'is': {
        const k = ps[0].v;
        if (k === 'Occupied') {
          const who = this.occupant(ps[1]);
          if (who) return `${this.owner(positional(ps[1])[0]) === 'your' ? 'you have' : `${this.owner(positional(ps[1])[0])} has`.replace(/'s has$/, ' has')} a ${words(who)}`;
          return `there is a piece at ${this.place(ps[1])}`;
        }
        if (k === 'Empty') return `${this.place(ps[1])} is empty`;
        if (k === 'Hidden') return `the piece at ${this.place(named(n, 'at'))} is hidden from ${this.owner(named(n, 'to')) === 'your' ? 'you' : 'them'}`;
        return this.miss(n);
      }
      case 'can': return 'a move is possible';
      default: return this.miss(n);
    }
  }
}

// ------------------------------------------------------------ effects
//
// An effect reads as an instruction. A define call reads by its name, with its
// arguments: ("Gain" 3) is "gain 3", ("DrawPart" ("IntoHand")) is "draw part
// into hand". Bookkeeping that a player never sees, such as setting a
// variable, is left out unless `verbose` is set.

Say.prototype.effect = function effect(n, opts = {}) {
  if (!n) return '';
  const ps = positional(n);
  if (n.t === 'set') return this.effects(n.items, opts);
  if (isDefineCall(this.model, n)) {
    const name = callee(n);
    const a = positional(n);
    const d = this.def(name);
    if (opts.expand?.has(name)) return this.effect(expand(this.model, n), opts);
    const verb = lower(name, this.pieceNames);
    const what = a.map((x) => (isDefineCall(this.model, x) && this.isPlace(x) ? `to ${this.place(x)}` : x.t === 'str' ? words(x.v) : isDefineCall(this.model, x) ? lower(callee(x), this.pieceNames) : this.value(x)));
    return `${verb}${what.length ? ` ${what.join(', ')}` : ''}`;
  }
  switch (callee(n)) {
    case 'seq': case 'and': return this.effects(ps.length === 1 && ps[0].t === 'set' ? ps[0].items : ps, opts);
    case 'if': {
      const c = this.cond(ps[0]);
      const t = this.effect(ps[1], opts);
      const e = ps[2] ? this.effect(ps[2], opts) : '';
      if (!t && !e) return '';
      return `if ${c}, ${t || 'nothing'}${e ? `; otherwise ${e}` : ''}`;
    }
    case 'moveAgain': return 'move again';
    case 'set': {
      const k = ps[0]?.v;
      if (k === 'Var') return opts.verbose ? `set *${ps[1].v}* to ${this.value(ps[2])}` : '';
      if (k === 'NextPlayer') return `${this.value(positional(ps[1])[0])} plays next`;
      if (k === 'Count') return `set the count at ${this.place(named(n, 'at'))} to ${this.value(ps[1])}`;
      if (k === 'Hidden') return '';
      if (k === 'State') return '';
      return this.miss(n);
    }
    case 'add': {
      const piece = positional(ps[0])[0];
      const cnt = named(n, 'count');
      const to = positional(ps[1])[0];
      const pw = piece.t === 'str' ? words(piece.v) : 'a piece';
      return `add ${cnt ? `${this.value(cnt)} ` : 'a '}${pw} to ${this.place(to)}`;
    }
    case 'remove': return `remove the piece at ${this.place(ps[0])}`;
    case 'fromTo': {
      const from = positional(ps[0])[0];
      const to = positional(ps[1])[0];
      return `move ${this.region(from)} to ${this.place(to)}`;
    }
    case 'forEach': {
      const kind = ps[0]?.t === 'sym' ? ps[0].v : null;
      if (kind === 'Player') return `for each player, ${this.effect(ps[1], opts)}`;
      if (kind === 'Site') return `for each site of ${this.region(ps[1])}, ${this.effect(ps[2], opts)}`;
      return this.miss(n);
    }
    case 'move': {
      const then = named(n, 'then') ?? args(n).find((x) => isCall(x, 'then'));
      const thenText = then ? this.effect(positional(then)[0], opts) : '';
      const kind = ps[0]?.t === 'sym' ? ps[0].v : null;
      const head = kind === 'Pass' ? 'pass' : kind === 'Select' ? `choose ${this.region(positional(ps[1])[0])}` : `move a piece from ${this.region(positional(ps[0])[0])} to ${this.place(positional(ps[1])[0])}`;
      return thenText ? `${head}, then ${thenText}` : head;
    }
    case 'or': return list(ps.map((x) => this.effect(x, opts)).filter(Boolean), 'or');
    case 'do': return this.effect(ps[0], opts);
    default: return this.miss(n);
  }
};

Say.prototype.effects = function effects(xs, opts) {
  // Repeated identical effects read as one, with a count.
  const parts = xs.map((x) => [show(x), this.effect(x, opts)]).filter(([, t]) => t);
  const out = [];
  for (const [k, t] of parts) {
    const last = out[out.length - 1];
    if (last && last.k === k) last.n++;
    else out.push({ k, t, n: 1 });
  }
  return out.map((o) => (o.n > 1 ? `${o.t} (×${o.n})` : o.t)).join('; ');
};

// A define names a place if it is one of the places found by model.places().
Say.prototype.isPlace = function isPlace(n) {
  const name = callee(n);
  if (['Occupied', 'FirstEmpty'].includes(name)) return true;
  return this.P.regions.concat([...this.P.sites.values()].flat()).some((r) => r.name === name);
};

function plural2(w) { return w; }

export { expand, args, walk };

// English for Ludii expressions: quantities, places, conditions and effects.
//
// The rules here are about Ludii, not about this game, with one exception: a
// define call is read by its name. ("Francs" (mover)) is "your Francs" and
// ("RaiseSuspicion" 1) is "raise suspicion by 1", because the designer's names
// are the best English the file has. How a define's arguments read (a place,
// an amount, or an effect to do afterwards) is worked out from its body.

import { callee, isCall, positional, named, args, show, walk } from './parse.mjs';
import { ev, expand, isDefineCall, nameOf } from './model.mjs';
import { words, lower, placeName, pieceWord, list, cap, byPlayers, signed } from './english.mjs';
import { LEXICON } from './lexicon.mjs';

const an = (w) => `${/^[AEIOU]/i.test(w) ? 'an' : 'a'} ${w}`;
const items = (n) => (positional(n).length === 1 && positional(n)[0].t === 'set' ? positional(n)[0].items : positional(n));
const CMP = { '>=': 'is at least', '<=': 'is at most', '>': 'is more than', '<': 'is less than', '=': 'is', '!=': 'is not' };
const HAVE = { '>=': 'at least', '<=': 'at most', '>': 'more than', '<': 'fewer than', '=': 'exactly', '!=': 'other than' };

export class Say {
  constructor(W, P, worlds = new Map([[W.players, W]])) {
    this.W = W;
    this.worlds = worlds;
    this.P = P;
    this.model = W.model;
    // Piece names keep their capitals ("Igor limit"), except dice and tokens.
    const dice = new Set([...(W.maps.get('Faces')?.keys() ?? [])].map((id) => W.pieces[id]?.base));
    this.pieceNames = new Set(W.pieces.filter(Boolean).map((p) => p.base).filter((b) => !dice.has(b) && !LEXICON.pieces[b]).flatMap((b) => words(b).split(' ')));
    this.unknown = new Map();   // ludemes with no English, and how often
    this.roles = new Map();     // define -> [role of each parameter]
    this.counter = null;        // the define counting science cards, set by the caller
    this.inline = new Set();    // defines written out where they are used, not by name
  }

  def(name) { return this.model.defines.get(name); }
  isDef(n) { return isDefineCall(this.model, n); }
  low(id) { return lower(id, this.pieceNames); }

  // A value fixed by the rules: the same at every player count.
  fixed(n) {
    const vs = [...this.worlds.values()].map((W) => ev(W, n));
    const same = (a, b) => a === b || Array.isArray(a) && Array.isArray(b) && a.join(',') === b.join(',');
    return vs.every((v) => same(v, vs[0])) ? vs[0] : undefined;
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

  // ------------------------------------------------------------ defines
  //
  // The role of each parameter of a define, from where it appears in the body:
  // 'from', 'to' or 'at' (a place), 'effect' (something done), else 'value'.
  role(name, k) {
    if (!this.roles.has(name)) {
      const d = this.def(name);
      const roles = Array(d.arity).fill('value');
      const go = (n, parent, grand) => {
        if (n.t === 'param') {
          const i = n.n - 1;
          if (parent?.t === 'named' && ['at', 'in'].includes(parent.name)) roles[i] = 'at';
          else if (isCall(parent, 'from')) roles[i] = 'from';
          else if (isCall(parent, 'to')) roles[i] = 'to';
          else if (isCall(parent, 'is') || isCall(parent, 'remove')) roles[i] = 'at';
          else if (parent === d.body || isCall(parent, 'then') || parent?.t === 'set' && (isCall(grand, 'seq') || parent.splice)) roles[i] = 'effect';
          else if (isCall(parent, 'if') && positional(parent).indexOf(n) > 0) roles[i] = 'effect';
          else if (isCall(parent, '=') && positional(parent).some((x) => isCall(x, 'mapEntry'))) roles[i] = `map:${positional(positional(parent).find((x) => isCall(x, 'mapEntry')))[0].v}`;
          else if (this.isDef(parent)) {
            const j = positional(parent).indexOf(n);
            const r = this.role(callee(parent), j);
            if (r !== 'value') roles[i] = r;
          }
          return;
        }
        const kids = n.t === 'list' || n.t === 'set' ? n.items : n.t === 'named' ? [n.value] : [];
        for (const c of kids) go(c, n, parent);
      };
      go(d.body, null, null);
      this.roles.set(name, roles);
    }
    return this.roles.get(name)[k];
  }

  // A define that only sets variables and moves again starts a step; the step
  // is written where it happens, so the call itself says nothing.
  silent(name) {
    const d = this.def(name);
    let ok = true;
    const go = (n) => {
      if (!ok) return;
      if (this.isDef(n)) { if (!this.silent(callee(n))) ok = false; return; }
      if (n.t === 'set') { n.items.forEach(go); return; }
      if (isCall(n, 'seq')) { positional(n).forEach(go); return; }
      if (isCall(n, 'moveAgain') || n.t === 'num' || n.t === 'param') return;
      if (isCall(n, 'set') && positional(n)[0]?.v === 'Var' && !isCall(positional(n)[2], 'mover')) return;
      ok = false;
    };
    go(d.body);
    return ok;
  }

  // The unit a quantity counts: ("Francs" p) counts what is at the purse,
  // which is Francs, written "fr.".
  unitOf(name) {
    const d = this.def(name);
    if (!d) return null;
    let u = null;
    walk(d.body, (n) => {
      if (u) return false;
      if (isCall(n, 'count') && named(n, 'at')) {
        const at = named(n, 'at');
        const piece = this.occupant(at);
        if (piece) u = pieceWord(piece, 2);
      }
      if (isCall(n, 'add') && named(n, 'count')?.t === 'param') {
        const p = this.pieceIn(positional(n)[0]);
        if (p) u = pieceWord(p, 2);
      }
      if (isCall(n, 'set') && positional(n)[0]?.v === 'Count') {
        const q = positional(n)[1];
        for (const x of positional(q)) if (this.isDef(x)) u = this.unitOf(callee(x));
      }
    });
    return u;
  }

  // The base name of a piece in (piece ...): "Igor" in (piece (id "Igor" Mover)).
  pieceIn(n) {
    let s = null;
    walk(n, (x) => { if (!s && x.t === 'str') s = x.v.replace(/\d+$/, ''); });
    return s;
  }

  // The one kind of piece ever put at a place named by a define, if any.
  occupant(n) {
    if (!this.isDef(n)) return null;
    const name = callee(n);
    const found = new Set();
    const scan = (root) => walk(root, (x) => {
      if ((isCall(x, 'add') || isCall(x, 'place')) && (isCall(positional(x)[1], 'to') ? callee(positional(positional(x)[1])[0]) : callee(positional(x)[1])) === name) {
        found.add(this.pieceIn(positional(x)[0]) ?? '?');
      }
    });
    for (const d of this.model.defines.values()) scan(d.body);
    scan(this.model.game);
    // Start positions name the piece too: (place "Franc" 738) at ("Purse" 1).
    for (const W of this.worlds.values()) {
      walk(W.game, (x) => {
        if (!isCall(x, 'place')) return;
        const site = ev(W, positional(x)[1]);
        if (typeof site !== 'number') return;
        for (let p = 1; p <= W.players; p++) {
          const call = { t: 'list', items: [{ t: 'str', v: name }, ...(this.def(name).arity ? [{ t: 'num', v: p }] : [])] };
          if (ev(W, call) === site) found.add(positional(x)[0].v.replace(/\d+$/, ''));
        }
      });
      break;
    }
    return found.size === 1 && !found.has('?') ? [...found][0] : null;
  }

  // ("MedicineBonus" p) is just ("Holds" p "MedicalExpertise"): { k: 1, card }.
  perCard(n) {
    if (!this.counter || !this.isDef(n)) return null;
    let body = n;
    for (let i = 0; i < 5 && this.isDef(body) && callee(body) !== this.counter; i++) body = expand(this.model, body);
    let k = 1;
    if (isCall(body, '*')) {
      const [a, b] = positional(body);
      k = this.fixed(a);
      body = b;
    }
    if (isDefineCall(this.model, body) && callee(body) === this.counter && positional(body)[1]?.t === 'str' && typeof k === 'number') return { k, card: positional(body)[1].v };
    return null;
  }

  // ------------------------------------------------------------ players
  owner(n) {
    if (!n) return null;
    if (isCall(n, 'mover') || (n.t === 'sym' && n.v === 'Mover')) return 'your';
    if (isCall(n, 'player') || (n.t === 'sym' && n.v === 'Player')) return "each player's";
    if (n.t === 'num') return `player ${n.v}'s`;
    if (n.t === 'param') return `player #${n.n}'s`;
    if (isCall(n, 'from')) return "the card's";
    if (isCall(n, 'to')) return "the other card's";
    return `${this.value(n)}'s`;
  }

  isPlayerArg(a) {
    return !!a && (isCall(a, 'mover') || isCall(a, 'player') || (a.t === 'sym' && ['Mover', 'Player'].includes(a.v)) || a.t === 'param');
  }

  // A define whose body mentions the mover is about "you".
  aboutMover(name) {
    let yes = false;
    walk(this.def(name).body, (x) => { if (isCall(x, 'mover') || x.t === 'sym' && x.v === 'Mover') yes = true; });
    return yes;
  }

  // ------------------------------------------------------------ quantities
  value(n) {
    if (!n) return '?';
    const v = this.fixed(n);
    if (typeof v === 'number') return String(v);
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    if (n.t === 'named') return this.value(n.value);
    if (n.t === 'param') return `#${n.n}`;
    if (n.t === 'str') return words(n.v);
    if (isCall(n, 'count') && positional(n)[0]?.v === 'Players') return 'the number of players';
    const per = this.byCount(n);
    if (per) return byPlayers(per);
    if (this.isDef(n) && this.inline.has(callee(n))) return this.value(expand(this.model, n));
    if (this.isDef(n)) {
      const pc = this.perCard(n);
      if (pc) return `${pc.k === 1 ? '' : `${pc.k} × `}your copies of ${words(pc.card)}`;
      return this.quantity(n);
    }
    const ps = positional(n);
    switch (callee(n)) {
      case 'var': return `*${ps[0].v}*`;
      case '+': {
        const xs = items(n);
        if (xs.length === 1 && isCall(xs[0], 'results')) return `the sum, ${this.value(xs[0])}`;
        const fixedPart = [];
        const extra = [];
        for (const x of xs) {
          const pc = this.perCard(x);
          if (pc) extra.push(`${signed(pc.k)} per ${words(pc.card)}`);
          else fixedPart.push(this.value(x));
        }
        return `${fixedPart.join(' + ')}${extra.length ? ` (${extra.join(', ')})` : ''}`;
      }
      case '-': return ps.length === 1 ? `−${this.value(ps[0])}` : `${this.value(ps[0])} − ${this.value(ps[1])}`;
      case '*': return `${this.value(ps[0])} × ${this.value(ps[1])}`;
      case 'max': return ps.length === 1 && isCall(ps[0], 'results') ? `the most, ${this.value(ps[0])}` : `the larger of ${list(ps.map((x) => this.value(x)))}`;
      case 'min': return `the smaller of ${list(ps.map((x) => this.value(x)))}`;
      case 'count': return this.count(n);
      case 'if': return `${this.value(ps[1])} if ${this.cond(ps[0])}, else ${this.value(ps[2])}`;
      case 'mover': return 'you';
      case 'from': return 'the card';
      case 'site': return 'the site';
      case 'to': return 'the other card';
      case 'player': return ps.length ? this.value(ps[0]) : 'each player';
      case 'value':
        if (ps[0]?.t === 'sym' && ps[0].v === 'Random') return `a random number from ${this.range(ps[1])}`;
        return 'the value';
      case 'what': return isCall(named(n, 'at'), 'from') || isCall(named(n, 'at'), 'to') ? 'the card' : `the piece at ${this.place(named(n, 'at'))}`;
      case 'id': return ps[0]?.t === 'str' ? words(ps[0].v) : this.value(ps[0]);
      case 'column': return this.place(named(n, 'of'));
      case 'mapEntry': return `the ${this.low(ps[0].v)} of ${this.value(ps[1])}`.replace(/ of the card$/, ' of the card');
      case 'state': return `the state of ${this.place(named(n, 'at'))}`;
      case 'last': return this.place(n);
      case 'results': {
        const from = named(n, 'from');
        const to = named(n, 'to');
        const f = positional(n)[0];
        const pairs = to && this.fixed(to) !== 0 && !(isCall(to, 'site') || to.t === 'num');
        return `${pairs ? 'over pairs of cards in' : 'over each card in'} ${this.region(from)}, ${this.value(f)}`;
      }
      case '%': return `(${this.value(ps[0])}) modulo ${this.value(ps[1])}`;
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
    if (kind === 'Sites') return `the number of cards in ${this.region(named(n, 'in'))}`;
    if (kind === 'Pieces') {
      const who = ps[1];
      const what = ps[2];
      const where = named(n, 'in');
      const thing = what ? pieceWord(what.v, 2) : 'pieces';
      const own = who && who.t === 'sym' && who.v !== 'Shared' && who.v !== 'All' ? `${this.owner(who)} ` : '';
      return `the number of ${own}${thing}${where ? ` in ${this.region(where)}` : ''}`;
    }
    const at = named(n, 'at');
    if (at && (isCall(at, 'from') || isCall(at, 'to'))) return 'the count of the card';
    if (at) return `the count at ${this.place(at)}`;
    return this.miss(n);
  }

  // A define used as a quantity reads as its name, owned by its argument.
  quantity(n) {
    const name = callee(n);
    const d = this.def(name);
    const a = positional(n);
    if (this.isPlace(n)) return this.place(n);
    const noun = this.low(name);
    if (d.arity === 0) return noun;
    if (d.arity === 1) return `${this.owner(a[0])} ${noun}`;
    if (a[1]?.t === 'str') return `${this.owner(a[0])} copies of ${words(a[1].v)}`;
    return `${noun} (${a.map((x, i) => this.argText(name, i, x)).join(', ')})`;
  }

  // An argument of a define call, read by its role: a map value is named, as
  // 1 in ("Best" p 1) is "arm" because PartType 1 is the arm cards' type.
  argText(name, i, x) {
    const r = this.role(name, i) ?? 'value';
    if (r.startsWith('map:')) {
      const v = this.fixed(x);
      const t = typeof v === 'number' ? this.mapValueName(r.slice(4), v) : null;
      if (t) return t;
    }
    if (['at', 'from', 'to'].includes(r)) return this.place(x);
    return this.value(x);
  }

  // A value of a map keyed by pieces, named after the first piece having it.
  mapValueName(map, v) {
    const m = this.W.maps.get(map);
    if (!m) return null;
    for (const [id, val] of m) if (val === v && this.W.pieces[id]) return words(this.W.pieces[id].base).split(' ').pop().toLowerCase();
    return null;
  }

  // "you have at least 2 fr.": a comparison of a quantity the mover owns.
  have(op, a, b) {
    if (!this.isDef(a) || this.def(callee(a)).arity !== 1 || this.owner(positional(a)[0]) !== 'your') return null;
    if (typeof this.fixed(b) !== 'number') return null;
    const unit = this.unitOf(callee(a)) ?? this.low(callee(a));
    return `you have ${HAVE[op]} ${this.value(b)} ${unit}`;
  }

  // ------------------------------------------------------------ places
  isPlace(n) {
    const name = callee(n);
    if (['Occupied', 'FirstEmpty'].includes(name)) return true;
    return this.P.regions.concat([...this.P.sites.values()].flat()).some((r) => r.name === name);
  }

  place(n) {
    if (!n) return '?';
    if (n.t === 'named') return this.place(n.value);
    if (this.isDef(n)) {
      const name = callee(n);
      const d = this.def(name);
      const a = positional(n);
      if (name === 'Occupied' || name === 'FirstEmpty') return this.place(a[0]);
      if (d.arity >= 1 && this.isPlayerArg(a[0])) return `${this.owner(a[0])} ${placeName(name)}`;
      if (d.arity === 0 && this.isPlace(n) || d.arity >= 1 && /(Site|Pile|Deck|Row)$/.test(name)) return `the ${placeName(name)}`;
      if (d.arity === 0) return /^Into/.test(name) ? this.low(name) : `the ${this.low(name)}`;
    }
    if (n.t === 'param') return `#${n.n}`;
    if (isCall(n, 'last')) return positional(n)[0].v === 'To' ? 'the site just moved to' : 'the site just moved from';
    if (isCall(n, 'from')) return 'the chosen site';
    const own = this.ownedSite(n);
    if (own) return own;
    if (isCall(n, 'site')) return 'that site';
    const v = this.fixed(n);
    if (typeof v === 'number') {
      const nm = nameOf(this.W, this.P, v);
      if (nm) return `${nm.player ? `player ${nm.player}'s` : 'the'} ${placeName(nm.name)}`;
      return `site ${v}`;
    }
    return this.region(n);
  }

  // (+ ("Block" (mover)) 54) is a site of the mover's: evaluated for players
  // 1 and 2, it falls in the same named place of each.
  ownedSite(n) {
    let token = null;
    walk(n, (x) => { if (!token && (isCall(x, 'mover') || x.t === 'param')) token = x; });
    if (!token) return null;
    const sub = (x, p) => {
      if (x === token || show(x) === show(token)) return { t: 'num', v: p };
      if (x.t === 'list' || x.t === 'set') return { ...x, items: x.items.map((y) => sub(y, p)) };
      if (x.t === 'named') return { ...x, value: sub(x.value, p) };
      return x;
    };
    const names = [1, 2].map((p) => {
      const v = ev(this.W, sub(n, p));
      return typeof v === 'number' ? nameOf(this.W, this.P, v) : null;
    });
    if (!names[0] || !names[1] || names[0].name !== names[1].name || names[0].player !== 1 || names[1].player !== 2) return null;
    return `${this.owner(token)} ${placeName(names[0].name)}`;
  }

  region(n) {
    if (!n) return '?';
    if (n.t === 'param') return `#${n.n}`;
    if (this.isDef(n) && this.inline.has(callee(n))) return this.region(expand(this.model, n));
    const sv = this.fixed(n);
    if (Array.isArray(sv) && this.spaceLabels?.has(sv.join(','))) return `*${this.spaceLabels.get(sv.join(','))}*`;
    if (n.t === 'named') return this.region(n.value);
    if (this.isDef(n)) {
      const name = callee(n);
      const d = this.def(name);
      const a = positional(n);
      if (name === 'Occupied') return this.region(a[0]);
      if (name === 'FirstEmpty') return `the first empty site of ${this.region(a[0])}`;
      if (d.arity === 0) return `the ${placeName(name)}`;
      if (this.isPlayerArg(a[0])) return `${this.owner(a[0])} ${placeName(name)}`;
      return `${placeName(name)} ${a.map((x) => this.value(x)).join(' ')}`;
    }
    const v = this.fixed(n);
    if (Array.isArray(v) && this.spaceLabels?.has(v.join(','))) return `*${this.spaceLabels.get(v.join(','))}*`;
    if (Array.isArray(v) && v.length > 1) {
      // One named site per player: "every player's objective".
      const ns = v.map((x) => nameOf(this.W, this.P, x));
      if (ns.every((x) => x && !x.within && x.player && x.name === ns[0].name)) return `every player's ${placeName(ns[0].name)}`;
    }
    if (Array.isArray(v)) {
      const nm = this.P.regions.find((r) => r.sites.length === v.length && r.sites.every((s, i) => s === v[i]));
      if (nm) return `the ${placeName(nm.name)}`;
    }
    if (typeof v === 'number') return this.place(n);
    switch (callee(n)) {
      case 'union': return list(positional(n).map((x) => this.region(x)), 'or');
      case 'intersection': return this.region(positional(n)[0]);
      case 'sites': {
        const ps = positional(n);
        if (ps[0]?.t === 'sym' && ps[0].v === 'Random') return `a random card from ${this.region(ps[1])}`;
        if (ps[0]?.t === 'sym' && ps[0].v === 'Occupied') return 'occupied sites';
        break;
      }
      case 'forEach': {
        // (forEach R if:(and (is Occupied (site)) ...)): cards in R that ...
        const c = named(n, 'if');
        const parts = (isCall(c, 'and') ? items(c) : [c]).filter((x) => !(isCall(x, 'is') && positional(x)[0]?.v === 'Occupied' && isCall(positional(x)[1], 'site')));
        const text = list(parts.map((x) => this.cond(x))).replace(/the (\w[\w ]*?) of the piece at that site/g, 'its $1');
        return `${this.region(positional(n)[0])}, where ${text}`;
      }
      case 'last': return this.place(n);
      default: break;
    }
    return this.miss(n);
  }

  // ------------------------------------------------------------ conditions
  cond(n) {
    const v = this.fixed(n);
    if (v === true) return 'always';
    if (v === false) return 'never';
    if (this.isDef(n) && this.inline.has(callee(n))) return this.cond(expand(this.model, n));
    if (this.isDef(n)) {
      const name = callee(n);
      const d = this.def(name);
      const a = positional(n);
      const w = this.low(name);
      const you = d.arity === 1 ? this.owner(a[0]) === 'your' : d.arity === 0 && this.aboutMover(name);
      if (you) return /^(can|is|has) /.test(w) ? `you ${w.replace(/^is /, 'are ').replace(/^has /, 'have ')}` : `you are ${w}`;
      if (d.arity === 0) return w;
      return `${w} (${a.map((x, i) => this.argText(name, i, x)).join(', ')})`;
    }
    const ps = positional(n);
    const name = callee(n);
    if (CMP[name]) {
      let [a, b] = ps;
      // (= 0 x) reads as (= x 0).
      if (typeof this.fixed(a) === 'number' && typeof this.fixed(b) !== 'number' && ['=', '!='].includes(name)) [a, b] = [b, a];
      const bv = this.fixed(b);
      const inRegion = (r) => this.region(this.isDef(r) && callee(r) === 'Occupied' ? positional(r)[0] : r);
      if (name === '>' && bv === 0 && isCall(a, 'count') && isCall(named(a, 'in'), 'intersection') && show(named(a, 'in')).includes('by:Mover')) return `you have a worker on ${this.region(positional(named(a, 'in'))[0])}`;
      if (name === '>' && bv === 0 && isCall(a, 'count') && named(a, 'in')) return `there is a card in ${inRegion(named(a, 'in'))}`;
      if (name === '=' && bv === 0 && isCall(a, 'count') && named(a, 'in')) return `${inRegion(named(a, 'in'))} is empty`;
      if (name === '>' && bv === 0 && this.isDef(a) && positional(a)[1]?.t === 'str') {
        return `${this.owner(positional(a)[0]) === 'your' ? 'you have' : `${this.owner(positional(a)[0])} has`} ${words(positional(a)[1].v)}`;
      }
      if (name === '>' && bv === 0 && this.perCard(a)) return `you have ${words(this.perCard(a).card)}`;
      if (name === '=' && isCall(a, 'var') && isCall(b, 'mover')) return `you are the *${positional(a)[0].v}*`;
      const h = this.have(name, a, b);
      if (h) return h;
      if (name === '>' && bv === 0) return `${this.value(a)} is more than 0`;
      return `${this.value(a)} ${CMP[name]} ${this.value(b)}`;
    }
    switch (name) {
      case 'and': case 'or': {
        const xs = items(n).filter((x) => this.fixed(x) !== (name === 'and'));
        return list(xs.map((x) => this.cond(x)), name);
      }
      case 'not': return `not (${this.cond(ps[0])})`;
      case 'if': {
        // A nested (if) in the then-branch is bracketed, so its "otherwise"
        // can't be read as the outer one's.
        const t = this.cond(ps[1]);
        return `if ${this.cond(ps[0])}, ${isCall(ps[1], 'if') ? `(${t})` : t}${ps[2] ? `; otherwise ${this.cond(ps[2])}` : ''}`;
      }
      case 'is': {
        const k = ps[0].v;
        if (k === 'Occupied') {
          const who = this.occupant(ps[1]);
          const o = this.isDef(ps[1]) ? this.owner(positional(ps[1])[0]) : null;
          if (who && o) return o === 'your' ? `you have ${an(words(who))}` : `${o.replace(/'s$/, '')} has ${an(words(who))}`;
          if (who) return `there is a ${words(who)} at ${this.place(ps[1])}`;
          return `there is a piece at ${this.place(ps[1])}`;
        }
        if (k === 'Empty') return `${this.place(ps[1])} is empty`;
        if (k === 'Hidden') return `${this.owner(named(n, 'to')) === 'your' ? 'you have not seen' : 'they have not seen'} the piece at ${this.place(named(n, 'at'))}`;
        return this.miss(n);
      }
      case 'can': return 'you have a legal move';
      default: return this.miss(n);
    }
  }

  // ------------------------------------------------------------ effects
  effect(n, opts = {}) {
    if (!n) return '';
    if (n.t === 'set') return this.effects(n.items, opts);
    if (this.isDef(n)) return this.call(n, opts);
    const ps = positional(n);
    switch (callee(n)) {
      case 'seq': case 'and': return this.effects(items(n), opts);
      case 'if': {
        const [c, t, e] = ps;
        const tt = this.effect(t, opts);
        // (if C X (moveAgain)): keep going until C.
        if (e && isCall(e, 'moveAgain')) return `repeat until ${this.cond(c)}${tt ? `; then ${tt}` : ''}`;
        const ee = e ? this.effect(e, opts) : '';
        if (!tt && !ee) return '';
        if (!tt) return `unless ${this.cond(c)}, ${ee}`;
        const inner = isCall(t, 'if') && positional(t)[2] ? `(${tt})` : tt;
        return `if ${this.cond(c)}, ${inner}${ee ? `; otherwise ${ee}` : ''}`;
      }
      case 'moveAgain': return 'move again';
      case 'set': {
        const k = ps[0]?.v;
        if (k === 'Var') {
          if (isCall(ps[2], 'mover')) return `you become the *${ps[1].v}*`;
          if (ps[2].t === 'param') return `set *${ps[1].v}* to #${ps[2].n}`;
          if (opts.verbose && isCall(ps[2], '+') && show(ps[2]).includes(`(var "${ps[1].v}")`)) return `*${ps[1].v}* goes up by ${this.value(positional(ps[2]).find((x) => !isCall(x, 'var')))}`;
          return opts.verbose ? `set *${ps[1].v}* to ${this.value(ps[2])}` : '';
        }
        if (k === 'NextPlayer') return `${this.value(ps[1])} plays next`;
        if (k === 'Count') return `set the count at ${this.place(named(n, 'at'))} to ${this.value(ps[1])}`;
        if (k === 'Hidden') {
          const show_ = ev(this.W, ps.find((x) => x.t === 'sym' && ['True', 'False'].includes(x.v))) === false;
          const to = named(n, 'to');
          const whom = this.owner(to) === 'your' ? 'you' : this.owner(to) === "each player's" ? 'each player' : 'them';
          return show_ ? `show the piece at ${this.place(named(n, 'at'))} to ${whom}` : `hide the piece at ${this.place(named(n, 'at'))} from ${whom}`;
        }
        if (k === 'State') return '';
        return this.miss(n);
      }
      case 'add': {
        const piece = this.pieceIn(ps[0]);
        const cnt = named(n, 'count');
        const to = positional(ps[1])[0];
        const what = piece ? (cnt ? pieceWord(piece, 2) : pieceWord(piece)) : 'piece';
        return `add ${cnt ? `${this.value(cnt)} ` : /^[AEIOU]/i.test(what) ? 'an ' : 'a '}${what} to ${this.place(to)}`;
      }
      case 'remove': return `remove the piece at ${this.place(ps[0])}`;
      case 'fromTo': {
        const from = positional(ps[0])[0];
        const to = positional(ps[1])[0];
        return `move ${this.region(from)} to ${this.place(to)}`;
      }
      case 'forEach': {
        const kind = ps[0]?.t === 'sym' ? ps[0].v : null;
        if (kind === 'Player') return `for each player: ${this.effect(ps[1], opts)}`;
        if (kind === 'Site') {
          const inner = this.isDef(ps[1]) && callee(ps[1]) === 'Occupied' ? positional(ps[1])[0] : ps[1];
          const r = this.fixed(inner);
          const body = ps[2];
          // (fromTo (from (site)) (to f(site))): name the destination from a sample site.
          if (isCall(body, 'fromTo') && Array.isArray(r) && r.length && isCall(positional(positional(body)[0])[0], 'site')) {
            const to = positional(positional(body)[1])[0];
            const sample = ev(this.W, to, { site: r[0] });
            const nm = typeof sample === 'number' ? nameOf(this.W, this.P, sample) : null;
            if (nm) return `move every card in ${this.region(ps[1])} to the ${placeName(nm.name)}`;
          }
          if (isCall(body, 'remove') && isCall(positional(body)[0], 'site')) return `clear ${this.region(ps[1])}`;
          return `for each card in ${this.region(ps[1])}: ${this.effect(body, opts)}`;
        }
        if (kind === 'Value') return `for each player: ${this.effect(ps[1], opts)}`;
        return this.miss(n);
      }
      case 'move': {
        const then = named(n, 'then') ?? args(n).find((x) => isCall(x, 'then'));
        const thenText = then ? this.effect(positional(then)[0], opts) : '';
        const kind = ps[0]?.t === 'sym' ? ps[0].v : null;
        const head = kind === 'Pass' ? 'pass' : kind === 'Select' ? `choose one of ${this.region(positional(ps[1])[0])}` : `move a card from ${this.region(positional(ps[0])[0])} to ${this.place(positional(ps[1])[0])}`;
        return thenText ? `${head}, then ${thenText}` : head;
      }
      case 'or': return list(ps.map((x) => this.effect(x, opts)).filter(Boolean), 'or');
      case 'do': {
        const after = named(n, 'ifAfterwards');
        return `${this.effect(ps[0], opts)}${after ? `, as long as afterwards ${this.cond(after)}` : ''}`;
      }
      default: return this.miss(n);
    }
  }

  // A define call as an instruction: its name, then its arguments by role.
  call(n, opts) {
    const name = callee(n);
    if (opts.expand?.has(name)) return this.effect(expand(this.model, n), opts);
    if (this.silent(name)) {
      // Where the step is not written out, its name stands for it.
      const step = opts.stepNames && positional(n).find((x) => this.isDef(x) && typeof this.fixed(x) === 'number');
      return step ? this.low(callee(step)) : '';
    }
    const a = positional(n);
    let text = this.low(name);
    const after = [];
    a.forEach((x, i) => {
      const r = this.role(name, i);
      if (r === 'effect') { const e = this.effect(x, opts); if (e) after.push(e); return; }
      if (r === 'to') { text += ` ${/^(Into|To)/.test(callee(x) ?? '') ? this.low(callee(x)) : `to ${this.place(x)}`}`; return; }
      if (r === 'from' || r === 'at') { text += ` ${this.place(x)}`; return; }
      if (r.startsWith('map:')) { text += ` ${this.argText(name, i, x)}`; return; }
      if (x.t === 'param') { text += ` #${x.n}`; return; }
      const unit = this.unitOf(name);
      // "raise suspicion by 1": the name ends with a quantity.
      const last = words(name).split(' ').pop();
      const byQty = this.def(last) && this.def(last).arity === 0 && !this.isPlace({ t: 'list', items: [{ t: 'str', v: last }] });
      const val = this.value(x);
      text += byQty ? ` by ${val}` : ` ${unit ? val.replace(/^([^(]+?)( \(|$)/, `$1 ${unit}$2`) : val}`;
    });
    return after.length ? `${text}, then ${after.join('; ')}` : text;
  }

  effects(xs, opts) {
    // ("Deal" 1) ... ("Deal" 6), as many as the most players: once per player.
    const maxP = Math.max(...this.worlds.keys());
    const merged = [];
    for (let i = 0; i < xs.length; i++) {
      const run = [];
      while (i + run.length < xs.length && this.isDef(xs[i + run.length]) && callee(xs[i + run.length]) === callee(xs[i]) && positional(xs[i + run.length]).length === 1 && positional(xs[i + run.length])[0].t === 'num' && positional(xs[i + run.length])[0].v === run.length + 1) run.push(xs[i + run.length]);
      if (run.length === maxP && maxP > 1) {
        merged.push({ t: 'str', v: `${this.low(callee(xs[i]))} for each player`, said: true });
        i += run.length - 1;
      } else merged.push(xs[i]);
    }
    xs = merged;
    // Repeated identical effects read as one, with a count.
    const parts = xs.map((x) => [show(x), x.said ? x.v : this.effect(x, opts)]).filter(([, t]) => t);
    const out = [];
    for (const [k, t] of parts) {
      const last = out[out.length - 1];
      if (last && (last.k === k || last.t === t)) last.n++;
      else out.push({ k, t, n: 1 });
    }
    return out.map((o) => (o.n > 1 ? `${o.t} (×${o.n})` : o.t)).join('; ');
  }
}

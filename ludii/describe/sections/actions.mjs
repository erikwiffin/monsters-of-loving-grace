// Action spaces, recognised by shape rather than by name.
//
// A phase plays a menu of options, (or {...}). An option that expands to
//   (if (and {(is Occupied H) (< (count Sites in:(... R)) CAP) ...rest})
//       (move (from H) (to (... R)) (then E)))
// places a worker from home H on space R: CAP is its capacity, the rest are
// its requirements, and E its effect. The option's trailing comment names it.
//
// An effect that sets a variable and moves again, such as
// (seq {(set Var "step" 1) (moveAgain)}), continues in whichever play tests
// (= (var "step") 1); that continuation is written out as part of the action.

import { callee, isCall, positional, named, walk, show } from '../parse.mjs';
import { ev, expand, isDefineCall } from '../model.mjs';
import { startPlaces, leaves } from '../facts.mjs';
import { words, lower, list, cap, table, byPlayers, pieceWord } from '../english.mjs';

const items = (n) => (positional(n).length === 1 && positional(n)[0].t === 'set' ? positional(n)[0].items : positional(n));
const actionName = (s) => (s ? s.split(',')[0].trim() : null);

// Expands define calls until the node is a ludeme.
function open(model, n) {
  let x = n;
  for (let i = 0; i < 20 && isDefineCall(model, x); i++) x = expand(model, x);
  return x;
}

// The placements an option expands to: [{ home, space, capacity, conds, effect }].
export function placements(ctx, option) {
  const { model } = ctx;
  const out = [];
  const visit = (n) => {
    const x = open(model, n);
    if (isCall(x, 'or')) return items(x).forEach(visit);
    if (!isCall(x, 'if')) return;
    const [c, mv] = positional(x);
    if (!isCall(mv, 'move')) return;
    const [from, to] = positional(mv);
    if (!isCall(from, 'from') || !isCall(to, 'to')) return;
    const home = positional(from)[0];
    const conds = isCall(c, 'and') ? items(c) : [c];
    let capacity = null;
    const rest = [];
    for (const k of conds) {
      // (is Occupied home): the worker is available.
      if (isCall(k, 'is') && show(positional(k)[1]) === show(home)) continue;
      // (< (count Sites in:...) CAP): the capacity.
      if (isCall(k, '<') && isCall(positional(k)[0], 'count')) { capacity = positional(k)[1]; continue; }
      rest.push(k);
    }
    const then = named(mv, 'then') ?? positional(mv).find((y) => isCall(y, 'then'));
    out.push({ home, space: positional(to)[0], capacity, conds: rest, effect: then ? positional(then)[0] : null });
  };
  visit(option);
  return out;
}

// The kind of worker that starts at a home define: a Scientist at ScientistHome.
function workerAt(ctx, home) {
  if (!isDefineCall(ctx.model, home)) return null;
  const name = callee(home);
  const p = startPlaces(ctx.W, ctx.P).find((s) => s.place?.name === name);
  return p ? ctx.W.pieces[ctx.W.pieceId(p.piece)].base : null;
}

// Continuations: (= (var V) k) tested anywhere picks play X.
export function continuations(ctx) {
  const { model, say } = ctx;
  const out = new Map();   // "V=k" -> { node, within }
  const scan = (root, within) => walk(root, (n) => {
    if (!isCall(n, 'if')) return;
    for (const leaf of leaves(n)) {
      const pos = leaf.conds.find((c) => c.positive && isCall(c.cond, '=') && isCall(positional(c.cond)[0], 'var'));
      if (!pos) {
        // The last branch of a chain of (= (var V) k) tests takes every other
        // value of V: "V=*", with the values it excludes.
        const negs = leaf.conds.filter((c) => !c.positive && isCall(c.cond, '=') && isCall(positional(c.cond)[0], 'var'));
        if (negs.length > 1 && leaf.conds.length === negs.length) {
          const v = positional(positional(negs[0].cond)[0])[0].v;
          if (!out.has(`${v}=*`)) out.set(`${v}=*`, { node: leaf.node, within, excludes: new Set(negs.map((c) => say.fixed(positional(c.cond)[1]))) });
        }
        continue;
      }
      const v = positional(positional(pos.cond)[0])[0].v;
      const k = say.fixed(positional(pos.cond)[1]);
      const key = `${v}=${k}`;
      if (!out.has(key)) out.set(key, { node: leaf.node, within, name: callee(positional(pos.cond)[1]) });
    }
    return false;
  });
  for (const d of model.defines.values()) scan(d.body, d.name);
  scan(model.game, null);
  return out;
}

// Writes an effect, following continuations. Steps already written are not
// followed again, so a step that repeats itself is written once.
export function stitched(ctx, effect, seen = new Set()) {
  const { model, say } = ctx;
  const conts = ctx.conts ??= continuations(ctx);
  const sets = [];   // { v, k } set by the effect before it moves again
  // Only the variables set by a step starter, a define that does nothing but
  // set variables and move again, lead to a continuation.
  const findSets = (n, inStarter = false) => {
    const starter = inStarter || isDefineCall(model, n) && say.silent(callee(n));
    const x = starter && isDefineCall(model, n) ? open(model, n) : n;
    walk(x, (y) => {
      if (y !== x && isDefineCall(model, y)) { if (say.silent(callee(y))) findSets(y, true); return false; }
      if (!starter) return;
      if (isCall(y, 'set') && positional(y)[0]?.v === 'Var') {
        const k = say.fixed(positional(y)[2]);
        if (typeof k === 'number' && k !== 0) sets.push({ v: positional(y)[1].v, k, node: positional(y)[2] });
      }
    });
  };
  findSets(effect);
  const text = say.effect(effect);
  const next = [];
  for (const s of sets) {
    let key = `${s.v}=${s.k}`;
    if (!conts.has(key) && conts.has(`${s.v}=*`) && !conts.get(`${s.v}=*`).excludes.has(s.k)) key = `${s.v}=*`;
    if (!conts.has(key) || seen.has(key)) continue;
    seen.add(key);
    const c = conts.get(key);
    // A counter decremented until 0 repeats the step: (set Var "need" 2).
    const reps = sets.find((o) => o !== s && !conts.has(`${o.v}=${o.k}`) && repeats(model, c.node, o.v));
    const body = stitched(ctx, c.node, seen);
    ctx.stepKeys?.push(key);
    // "discard from hand (2 times), then ...": the repeat goes on the first step.
    next.push(reps && reps.k > 1 ? body.replace(/^([^,;]+)/, `$1 (${reps.k} times)`) : body);
  }
  return [text, ...next.map((t, i) => (text || i ? `then ${t}` : t))].filter(Boolean).join('; ');
}

// Does the continuation count variable v down to 0?
function repeats(model, node, v) {
  let found = false;
  const go = (n) => walk(open(model, n), (y) => {
    if (isDefineCall(model, y)) { go(y); return false; }
    if (isCall(y, 'set') && positional(y)[1]?.v === v && isCall(positional(y)[2], '-')) found = true;
  });
  go(node);
  return found;
}

export function actionsSection(ctx) {
  const { model, W, say } = ctx;
  const out = [];
  ctx.keyOwner = new Map();
  ctx.conts ??= continuations(ctx);
  // The action a step belongs to, for a use of something inside that step.
  ctx.stepOwner = (site) => {
    for (const [k, c] of ctx.conts) if (ctx.keyOwner.has(k) && (c.node === site.node || site.path.includes(c.node))) return ctx.keyOwner.get(k);
    return null;
  };
  // Phases and the menus they play.
  const phases = [];
  walk(W.game, (n) => { if (isCall(n, 'phase')) { phases.push(n); return false; } });
  for (const ph of phases) {
    const name = positional(ph)[0].v;
    const play = positional(ph).find((x) => isCall(x, 'play'));
    // The menu: the first argument of the turn define, if it is an (or) of labelled options.
    let menu = null;
    walk(play, (n) => {
      if (menu) return false;
      if (isDefineCall(model, n)) {
        const x = open(model, n);
        if (isCall(x, 'or') && items(x).some((o) => o.comment)) { menu = { x, name: callee(n) }; return false; }
      }
    });
    if (!menu) continue;
    // The menu and the placement defines it is built from are written out here.
    ctx.described ??= new Set();
    ctx.described.add(menu.name);
    walk(menu.x, (n) => { if (isDefineCall(model, n) && placements(ctx, n).length) ctx.described.add(callee(n)); });
    for (const d of ['Place']) if (model.defines.has(d)) ctx.described.add(d);
    // The defines holding the steps written into the table are described there too.
    for (const c of (ctx.conts ?? new Map()).values()) if (c.within && c.within !== menu.name) ctx.described.add(c.within);
    const rows = [];
    for (const option of items(menu.x)) {
      const ps = placements(ctx, option);
      if (!ps.length) continue;
      const who = list([...new Set(ps.map((p) => workerAt(ctx, p.home)).filter(Boolean))], 'or');
      const capv = ps[0].capacity ? say.byCount(ps[0].capacity) : null;
      const conds = ps[0].conds.filter((c) => say.fixed(c) !== true).map((c) => say.cond(c));
      const label = actionName(option.comment) ?? '?';
      say.spaceLabels ??= new Map();
      const sp = say.fixed(ps[0].space);
      if (Array.isArray(sp)) say.spaceLabels.set(sp.join(','), label);
      else { const r = say.fixed(positional(ps[0].space)[0] ?? ps[0].space); if (Array.isArray(r)) say.spaceLabels.set(r.join(','), label); }
      ctx.stepKeys = [];
      const effect = stitched(ctx, ps[0].effect);
      for (const k of ctx.stepKeys) if (!ctx.keyOwner.has(k)) ctx.keyOwner.set(k, label);
      rows.push([`**${label}**`, who, capv ? byPlayers(capv) : '—', cap(list(conds)) || '—', cap(effect) || '—']);
    }
    out.push(`## ${name} actions`);
    out.push(table(['Space', 'Workers', 'Holds', 'Requires', 'Effect'], rows));
  }
  return out;
}

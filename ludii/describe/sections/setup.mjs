// Components and setup.

import { startPlaces } from '../facts.mjs';
import { walk, isCall, named, positional, callee } from '../parse.mjs';
import { isDefineCall } from '../model.mjs';
import { decks, cardTable } from './components.mjs';
import { counterDefine, scienceEffects } from './science.mjs';
import { lower, words, placeName, pieceWord, table, byPlayers, num, list, cap } from '../english.mjs';

export function componentsSection(ctx) {
  const { W, P } = ctx;
  const out = ['## Components'];
  const ds = decks(W, P);
  const allCards = new Set([...ds.values()].flat().map((c) => c.piece));
  const counter = counterDefine(ctx.model, allCards);
  ctx.say.counter = counter;

  for (const [region, cards] of ds) {
    const name = placeName(region);
    const t = cardTable(W, cards);
    if (t.header.length > 2) {
      out.push(`### ${cap(name)}`, `${num(t.total)} cards of ${cards.length} kinds.`);
      out.push(table(t.header, t.rows, ['', 'r']));
    } else if (cards.some((c) => scienceEffects(ctx, c.piece, counter).length)) {
      out.push(`### ${cap(name)}`, `${t.total} cards of ${cards.length} kinds. ${counterSentence(ctx, counter)}`);
      out.push(table(['Card', 'Copies', 'Effect per copy'], cards.map((c) => [words(c.piece), String(c.total), scienceEffects(ctx, c.piece, counter).join('; ') || '—']), ['', 'r']));
    }
  }

  out.push(...slotMaps(ctx));
  out.push(...setupSection(ctx, ds));
  return out;
}

// How the counting define counts: ("Holds" p "X") sums the copies at a few
// places, such as the player's own science and the published science.
function counterSentence(ctx, counter) {
  const d = ctx.model.defines.get(counter);
  const where = [];
  walk(d.body, (n) => {
    if (!isCall(n, 'count')) return;
    const at = named(n, 'at');
    if (!at || !isDefineCall(ctx.model, at)) return;
    const own = positional(at).some((a) => a.t === 'param' && a.n === 1);
    where.push(`${own ? 'their' : 'the'} ${placeName(callee(at))}`);
  });
  if (!where.length) return '';
  return `A card applies to a player while it is in ${list(where, 'or')}, and every copy that applies counts.`;
}

// A map keyed by sites or columns rather than pieces, whose values are the
// codes of a piece map: SlotType gives each body slot a PartType, so a body is
// "arm, arm, leg, leg, chest, head".
function slotMaps(ctx) {
  const { W, say } = ctx;
  const out = [];
  // Whether a map's keys are written (id "Piece") in the source.
  const pieceKeyed = new Map();
  walk(W.game, (n) => {
    if (!isCall(n, 'map')) return;
    const [nm, set] = positional(n);
    pieceKeyed.set(nm.v, set.items.every((p) => isCall(positional(p)[0], 'id')));
  });
  for (const [name, m] of W.maps) {
    if (pieceKeyed.get(name)) continue;
    for (const [other, om] of W.maps) {
      if (other === name || !pieceKeyed.get(other)) continue;
      const names = [...m.values()].map((v) => say.mapValueName(other, v));
      if (names.every(Boolean)) out.push(`Each ${lower(name).replace(/ type$/, '')} has a ${lower(other).replace(/ type$/, '')} type. In order, the ${lower(name).replace(/ type$/, '')}s are: ${names.join(', ')}.`);
    }
  }
  return out;
}

function setupSection(ctx, ds) {
  const out = ['## Setup'];
  // Places that hold one card per site but are not decks of many kinds: the
  // objective deck, which changes with the player count.
  const perCount = new Map();
  for (const [n, W] of ctx.worlds) {
    const P = ctx.P;
    for (const p of startPlaces(W, P)) {
      if (!p.place || p.place.player || !p.place.within) continue;
      const key = p.place.name;
      if (!perCount.has(key)) perCount.set(key, new Map());
      const m = perCount.get(key);
      if (!m.has(p.piece)) m.set(p.piece, {});
      m.get(p.piece)[n] = p.total;
    }
  }
  const varying = [...perCount].filter(([, m]) => [...m.values()].some((v) => Object.keys(v).length !== ctx.counts.length || new Set(Object.values(v)).size > 1));
  ctx.variesWithPlayers = new Set(varying.map(([r]) => r));
  for (const [region, m] of varying) {
    const pieces = [...m.keys()];
    out.push(`The ${placeName(region)} depends on the number of players:`);
    out.push(table(['Players', ...pieces.map(words), 'Cards'], ctx.counts.map((n) => {
      const xs = pieces.map((p) => m.get(p)[n] ?? 0);
      return [String(n), ...xs.map((x) => (x ? String(x) : '—')), String(xs.reduce((a, b) => a + b, 0))];
    }), ['r', ...pieces.map(() => 'r'), 'r']));
  }

  // What each player starts with: places at sites named for a player.
  const W = ctx.W;
  const each = new Map();
  for (const p of startPlaces(W, ctx.P)) {
    if (!p.place?.player) continue;
    const base = W.pieces[W.pieceId(p.piece)]?.base ?? p.piece;
    const key = `${base}@${p.place.name}`;
    if (!each.has(key)) each.set(key, { base, place: p.place.name, n: new Set(), players: new Set() });
    each.get(key).n.add(p.total);
    each.get(key).players.add(p.place.player);
  }
  const starts = [...each.values()].filter((e) => e.players.size === ctx.W.players && e.n.size === 1);
  if (starts.length) {
    out.push(`Each player starts with ${list(starts.map((e) => {
      const n = [...e.n][0];
      const where = placeName(e.place);
      return `${num(n)} ${pieceWord(e.base, n)}${where.includes(e.base.toLowerCase()) ? '' : ` in their ${where}`}`;
    }))}.`);
  }
  return out;
}

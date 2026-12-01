// Components: the decks and what each card carries, read from the start
// rules, the equipment maps, and the places science cards are counted.

import { callee, isCall, positional, named } from '../parse.mjs';
import { ev, isDefineCall } from '../model.mjs';
import { startPlaces, mapReader, callSites } from '../facts.mjs';
import { words, lower, placeName, signed, table, list, cap, num } from '../english.mjs';

// The pieces placed in each deck-like region: regions holding one card per site.
export function decks(W, P) {
  const out = new Map();
  for (const p of startPlaces(W, P)) {
    if (!p.place || p.place.player || !p.place.within) continue;
    if (!out.has(p.place.name)) out.set(p.place.name, []);
    out.get(p.place.name).push(p);
  }
  return out;
}

// Dice are the pieces with a "Faces" entry; one that "Subtracts" counts against.
export function dieName(W, id) {
  const faces = W.maps.get('Faces')?.get(id);
  if (!faces) return null;
  const minus = W.maps.get('Subtracts')?.get(id) === 1;
  return `${minus ? '−' : '+'}d${faces}`;
}

// A type code (as in the PartType map) is named after the last word of the
// first piece that has it: 1 is "arm" because OrdinaryArm comes first.
function typeNames(W, map, pieces) {
  const names = new Map();
  for (const p of pieces) {
    const code = map.get(W.pieceId(p.piece));
    if (!names.has(code)) names.set(code, words(p.piece).split(' ').pop().toLowerCase());
  }
  return names;
}

export function cardTable(W, cards) {
  const ids = cards.map((c) => W.pieceId(c.piece));
  const maps = [...W.maps.entries()].filter(([, m]) => ids.every((id) => m.has(id)));
  const header = ['Card', 'Copies'];
  const cols = [];
  for (const [name, m] of maps) {
    const reader = mapReader(W, name);
    const values = ids.map((id) => m.get(id));
    if (values.every((v) => v === 0 || dieName(W, v)) && values.some((v) => v)) {
      // Values are pieces (dice), or 0 for none.
      cols.push((id) => (m.get(id) ? dieName(W, m.get(id)) ?? words(W.pieces[m.get(id)].name) : '—'));
    } else if (reader.define) {
      cols.push((id) => signed(reader.decode(m.get(id))));
    } else {
      const names = typeNames(W, m, cards);
      cols.push((id) => names.get(m.get(id)));
    }
    header.push(lower(name).replace(/^part type$/, 'type').replace(/^humanity die$/, 'Humanity die'));
  }
  const rows = cards.map((c) => [words(c.piece), String(c.total), ...cols.map((f) => f(W.pieceId(c.piece)))]);
  return { header: header.map(cap), rows, total: cards.reduce((n, c) => n + c.total, 0) };
}

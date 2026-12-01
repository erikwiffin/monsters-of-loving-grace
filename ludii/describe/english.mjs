// Words for identifiers, numbers and lists. Names come from the .lud: piece
// and define names are split at capitals, so "OrdinaryArm" reads "Ordinary Arm".

import { LEXICON } from './lexicon.mjs';

export const lexiconHits = new Set();

export function words(id) {
  return id
    .replace(/([a-z])([A-Z0-9])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/\bD (\d+)\b/g, 'd$1')
    .replace(/^D(\d+)$/, 'd$1');
}

// Lower-cases a split name, except words that are names of pieces.
export function lower(id, pieceNames = new Set()) {
  return words(id).split(' ').map((w) => (pieceNames.has(w) ? w : w.toLowerCase())).join(' ');
}

export function placeName(name) {
  if (LEXICON.places[name]) { lexiconHits.add(`places.${name}`); return LEXICON.places[name]; }
  return lower(name.replace(/Site$/, ''));
}

export function pieceWord(name, n = 1) {
  const t = LEXICON.pieces[name];
  if (t) { lexiconHits.add(`pieces.${name}`); return n === 1 ? t.one : t.many; }
  return n === 1 ? words(name) : plural(words(name));
}

export function plural(w) {
  if (/(s|x|ch|sh)$/.test(w)) return `${w}es`;
  if (/[^aeiou]y$/.test(w)) return `${w.slice(0, -1)}ies`;
  return `${w}s`;
}

export const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
export const num = (n) => (n >= 0 && n <= 10 ? NUM[n] : String(n));
export const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

export function list(xs, conj = 'and') {
  if (xs.length <= 1) return xs.join('');
  return `${xs.slice(0, -1).join(', ')} ${conj} ${xs[xs.length - 1]}`;
}

export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// "2 with 3-4 players, 3 with 5-6": a value that depends on the player count,
// given as { players: value }.
export function byPlayers(values, fmt = String) {
  const ns = Object.keys(values).map(Number).sort((a, b) => a - b);
  const distinct = [...new Set(ns.map((n) => values[n]))];
  if (distinct.length === 1) return fmt(distinct[0]);
  const runs = [];
  for (const n of ns) {
    const last = runs[runs.length - 1];
    if (last && last.v === values[n] && last.to === n - 1) last.to = n;
    else runs.push({ v: values[n], from: n, to: n });
  }
  // A value proportional to the player count reads better as "k per player".
  const k = values[ns[0]] / ns[0];
  if (Number.isInteger(k) && ns.every((n) => values[n] === k * n)) return `${fmt(k)} per player`;
  return runs.map((r) => `${fmt(r.v)} with ${r.from === r.to ? r.from : `${r.from}–${r.to}`} players`).join(', ');
}

export function table(header, rows, align = []) {
  const line = (cells) => `| ${cells.join(' | ')} |`;
  return [line(header), line(header.map((_, i) => (align[i] === 'r' ? '---:' : '---'))), ...rows.map(line)].join('\n');
}

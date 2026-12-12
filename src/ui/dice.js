// Dice roller (index.html?dice): a table aid for playing the physical game.
// Blue dice are added, red dice subtracted, plus an optional fixed modifier
// and target. Contains no game state and no rules logic.

import { esc } from './format.js';
import { SIZES, MAX_PER_SIZE, emptyCounts, presets, normaliseCounts, rollAll, rerollSome, score, cryptoRand } from './dice-roll.js';

const STORE_KEY = 'molg-dice-v1';
const HISTORY = 8;
const root = document.getElementById('app');

function load() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch { return {}; }
}
const stored = load();
const st = {
  counts: stored.counts ? normaliseCounts(stored.counts) : presets()[0].counts,
  modifier: Number.isInteger(stored.modifier) ? stored.modifier : 0,
  target: Number.isInteger(stored.target) || stored.target === null ? stored.target : presets()[0].target,
  dice: null,       // the current roll
  selected: new Set(),
  history: [],
};
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify({ counts: st.counts, modifier: st.modifier, target: st.target })); } catch { /* memory only */ }
}

const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

function formula() {
  const part = (colour, sign) => SIZES.filter((s) => st.counts[colour][s]).slice().reverse()
    .map((s) => `${sign} ${st.counts[colour][s] > 1 ? st.counts[colour][s] : ''}d${s}`);
  const bits = [...part('blue', '+'), ...part('red', '−')];
  if (st.modifier) bits.push(st.modifier > 0 ? `+ ${st.modifier}` : `− ${-st.modifier}`);
  if (!bits.length) return 'No dice';
  return bits.join(' ').replace(/^\+ /, '');
}

function counterRow(colour) {
  return `<div class="dr-row dr-${colour}">
    <h2>${colour === 'blue' ? 'Blue <small>added</small>' : 'Red <small>subtracted</small>'}</h2>
    <div class="dr-counters">${SIZES.map((s) => `<div class="dr-counter">
      <span class="dr-die dr-${colour} dr-d${s}" aria-hidden="true"><b>d${s}</b></span>
      <div class="dr-step">
        <button class="ghost" data-dec="${colour}:${s}" aria-label="One fewer ${colour} d${s}" ${st.counts[colour][s] ? '' : 'disabled'}>−</button>
        <output aria-label="${colour} d${s}">${st.counts[colour][s]}</output>
        <button class="ghost" data-inc="${colour}:${s}" aria-label="One more ${colour} d${s}" ${st.counts[colour][s] >= MAX_PER_SIZE ? 'disabled' : ''}>+</button>
      </div>
    </div>`).join('')}</div>
  </div>`;
}

function result() {
  if (!st.dice) return '<p class="muted">Set up the dice and roll.</p>';
  const s = score(st.dice, st.modifier);
  const ok = st.target === null ? null : s.total >= st.target;
  const dice = st.dice.map((d, i) => `<button class="dr-die dr-${d.colour} dr-d${d.size} ${st.selected.has(i) ? 'is-sel' : ''} ${d.rerolled ? 'is-re' : ''}" data-pick="${i}" aria-pressed="${st.selected.has(i)}" title="${d.colour === 'blue' ? '+' : '−'}d${d.size}${d.rerolled ? ' (rerolled)' : ''} — click to select for a reroll"><b>${d.colour === 'red' ? '−' : ''}${d.value}</b><small>d${d.size}</small></button>`).join('');
  return `<div class="dr-dice">${dice}</div>
    <p class="dr-sum">${s.blue}${s.red ? ` − ${s.red}` : ''}${st.modifier ? ` ${st.modifier > 0 ? '+' : '−'} ${Math.abs(st.modifier)}` : ''} = <b class="dr-total">${s.total}</b>
      ${ok === null ? '' : `<span class="dr-verdict ${ok ? 'ok' : 'fail'}">${ok ? 'Success' : 'Failure'} <small>(needs ${st.target}+)</small></span>`}</p>
    <div class="dr-actions">
      <button data-act="reroll" ${st.selected.size ? '' : 'disabled'}>Reroll selected (${st.selected.size})</button>
      <button class="ghost" data-act="select-all">Select all</button>
      <button class="ghost" data-act="select-none" ${st.selected.size ? '' : 'disabled'}>Select none</button>
    </div>
    <p class="muted small">Click dice to choose which to reroll, for Second Spark or Steady Nerve.</p>`;
}

function history() {
  if (!st.history.length) return '';
  return `<h2>Recent rolls</h2><ol class="dr-history">${st.history.map((h) => `<li><span>${esc(h.formula)}</span> <b>${h.total}</b>${h.ok === null ? '' : ` <span class="dr-verdict ${h.ok ? 'ok' : 'fail'}">${h.ok ? '✓' : '✗'}</span>`}${h.reroll ? ' <small>(reroll)</small>' : ''}</li>`).join('')}</ol>`;
}

function render() {
  const total = Object.values(st.counts.blue).reduce((a, b) => a + b, 0) + Object.values(st.counts.red).reduce((a, b) => a + b, 0);
  root.innerHTML = `<div class="dr-view">
    <header class="dr-head"><h1>Dice roller</h1><a href="./">Back to the game</a></header>
    <p class="muted">A table aid for the physical game. Blue dice are added to the score, red dice are subtracted.</p>
    <section class="panel dr-setup">
      <div class="dr-presets">Presets: ${presets().map((p) => `<button class="ghost" data-preset="${p.id}">${esc(p.name)} <small>d${p.die}, ${p.target}+</small></button>`).join('')}<button class="ghost" data-act="clear">Clear</button></div>
      ${counterRow('blue')}
      ${counterRow('red')}
      <div class="dr-fields">
        <label>Fixed modifier <input type="number" id="dr-mod" value="${st.modifier}" step="1" min="-99" max="99"></label>
        <label>Succeeds on <input type="number" id="dr-target" value="${st.target ?? ''}" placeholder="none" step="1" min="-99" max="999"> or more</label>
      </div>
      <p class="dr-formula">${esc(formula())}</p>
      <button class="big" data-act="roll" ${total ? '' : 'disabled'}>Roll</button>
    </section>
    <section class="panel dr-result" aria-live="polite">${result()}</section>
    <section class="dr-past">${history()}</section>
  </div>`;
}

function record(reroll) {
  const s = score(st.dice, st.modifier);
  st.history.unshift({ formula: formula(), total: s.total, ok: st.target === null ? null : s.total >= st.target, reroll });
  st.history.length = Math.min(st.history.length, HISTORY);
}

function setCounts(counts) { st.counts = normaliseCounts(counts); st.dice = null; st.selected.clear(); save(); render(); }

root.addEventListener('click', (ev) => {
  const b = ev.target.closest('button');
  if (!b || b.disabled) return;
  const { inc, dec, pick, preset, act } = b.dataset;
  if (inc || dec) {
    const [colour, size] = (inc || dec).split(':');
    const counts = structuredClone(st.counts);
    counts[colour][size] += inc ? 1 : -1;
    setCounts(counts);
  } else if (preset) {
    const p = presets().find((x) => x.id === preset);
    st.modifier = p.modifier; st.target = p.target;
    setCounts(p.counts);
  } else if (pick !== undefined) {
    const i = Number(pick);
    if (st.selected.has(i)) st.selected.delete(i); else st.selected.add(i);
    render();
  } else if (act === 'clear') {
    st.modifier = 0; st.target = null;
    setCounts(emptyCounts());
  } else if (act === 'roll') {
    st.dice = rollAll(st.counts, cryptoRand); st.selected.clear(); record(false); render();
    root.querySelector('.dr-result')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } else if (act === 'reroll') {
    st.dice = rerollSome(st.dice, [...st.selected], cryptoRand); st.selected.clear(); record(true); render();
  } else if (act === 'select-all') {
    st.dice.forEach((_, i) => st.selected.add(i)); render();
  } else if (act === 'select-none') {
    st.selected.clear(); render();
  }
});

root.addEventListener('change', (ev) => {
  const t = ev.target;
  const n = Math.trunc(Number(t.value));
  if (t.id === 'dr-mod') st.modifier = t.value !== '' && Number.isFinite(n) ? n : 0;
  else if (t.id === 'dr-target') st.target = t.value !== '' && Number.isFinite(n) ? n : null;
  else return;
  save(); render();
});

document.title = 'Dice roller — Monsters of Loving Grace';
document.body.classList.add('dice-view');
const css = document.createElement('link');
css.rel = 'stylesheet';
css.href = 'src/ui/dice.css';
document.head.append(css);
render();

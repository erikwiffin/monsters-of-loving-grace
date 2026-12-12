// Dice roller helpers for the table aid at index.html?dice. Generic dice
// arithmetic only: blue dice add, red dice subtract. No game rules; the
// presets read their base die and threshold from the engine configuration.

import { DEFAULT_CONFIG, ALLOWED_DICE } from '../engine/index.js';

export const SIZES = ALLOWED_DICE;
export const MAX_PER_SIZE = 12;

export function emptyCounts() {
  return { blue: Object.fromEntries(SIZES.map((s) => [s, 0])), red: Object.fromEntries(SIZES.map((s) => [s, 0])) };
}

// Presets for the two rolls the game uses (spec 025). Only the base die and
// the target come from the configuration; parts and science are added by hand.
export function presets(config = DEFAULT_CONFIG) {
  const humanity = emptyCounts();
  humanity.blue[config.resurrection.baseDie] = 1;
  const control = emptyCounts();
  control.blue[config.control.baseDie] = 1;
  return [
    { id: 'humanity', name: 'Humanity roll', die: config.resurrection.baseDie, counts: humanity, modifier: 0, target: config.resurrection.thresholds.humanity },
    { id: 'control', name: 'Control roll', die: config.control.baseDie, counts: control, modifier: 0, target: config.control.threshold },
  ];
}

// Sanitise stored or user-entered counts.
export function normaliseCounts(raw) {
  const out = emptyCounts();
  for (const colour of ['blue', 'red']) {
    for (const s of SIZES) {
      const n = Math.trunc(Number(raw?.[colour]?.[s]));
      out[colour][s] = Number.isFinite(n) ? Math.min(MAX_PER_SIZE, Math.max(0, n)) : 0;
    }
  }
  return out;
}

// A uniform integer in 1..size. `rand(n)` returns a uniform integer in 0..n-1.
export function rollDie(size, rand) {
  return rand(size) + 1;
}

// Every die to roll, largest first, blue before red.
export function diceList(counts) {
  const dice = [];
  for (const colour of ['blue', 'red']) {
    for (const s of [...SIZES].reverse()) {
      for (let i = 0; i < counts[colour][s]; i++) dice.push({ colour, size: s });
    }
  }
  return dice;
}

export function rollAll(counts, rand) {
  return diceList(counts).map((d) => ({ ...d, value: rollDie(d.size, rand) }));
}

export function rerollSome(dice, indices, rand) {
  const set = new Set(indices);
  return dice.map((d, i) => (set.has(i) ? { ...d, value: rollDie(d.size, rand), rerolled: true } : d));
}

export function score(dice, modifier = 0) {
  const blue = dice.filter((d) => d.colour === 'blue').reduce((a, d) => a + d.value, 0);
  const red = dice.filter((d) => d.colour === 'red').reduce((a, d) => a + d.value, 0);
  return { blue, red, modifier, total: blue - red + modifier };
}

// Unbiased random integer in 0..n-1 from the platform's crypto source.
export function cryptoRand(n) {
  const c = globalThis.crypto;
  if (!c?.getRandomValues) return Math.floor(Math.random() * n);
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  do c.getRandomValues(buf); while (buf[0] >= limit);
  return buf[0] % n;
}

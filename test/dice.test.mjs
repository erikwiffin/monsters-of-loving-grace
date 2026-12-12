import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG } from '../src/engine/index.js';
import { SIZES, emptyCounts, presets, normaliseCounts, diceList, rollAll, rerollSome, score, cryptoRand } from '../src/ui/dice-roll.js';

test('blue dice add, red dice subtract, plus the modifier', () => {
  const dice = [{ colour: 'blue', size: 20, value: 15 }, { colour: 'blue', size: 6, value: 4 }, { colour: 'red', size: 8, value: 7 }];
  assert.deepEqual(score(dice, 2), { blue: 19, red: 7, modifier: 2, total: 14 });
});

test('dice are listed largest first, blue before red', () => {
  const c = emptyCounts();
  c.blue[6] = 2; c.blue[20] = 1; c.red[4] = 1;
  assert.deepEqual(diceList(c).map((d) => `${d.colour}${d.size}`), ['blue20', 'blue6', 'blue6', 'red4']);
});

test('rolls stay in range and rerolls change only the chosen dice', () => {
  const c = emptyCounts();
  for (const s of SIZES) { c.blue[s] = 3; c.red[s] = 3; }
  for (let k = 0; k < 200; k++) {
    for (const d of rollAll(c, cryptoRand)) assert.ok(Number.isInteger(d.value) && d.value >= 1 && d.value <= d.size);
  }
  const fixed = rollAll(c, () => 0);
  const re = rerollSome(fixed, [1, 3], (n) => n - 1);
  re.forEach((d, i) => assert.equal(d.value, [1, 3].includes(i) ? d.size : 1));
  assert.ok(re[1].rerolled && !re[0].rerolled);
});

test('presets follow the configured base die and thresholds', () => {
  const [h, ctl] = presets(DEFAULT_CONFIG);
  assert.equal(h.counts.blue[DEFAULT_CONFIG.resurrection.baseDie], 1);
  assert.equal(h.target, DEFAULT_CONFIG.resurrection.thresholds.humanity);
  assert.equal(ctl.target, DEFAULT_CONFIG.control.threshold);
});

test('stored counts are sanitised', () => {
  const c = normaliseCounts({ blue: { 6: '3', 8: -2, 20: 99 }, red: { 4: 'x' }, green: { 6: 1 } });
  assert.equal(c.blue[6], 3); assert.equal(c.blue[8], 0); assert.equal(c.blue[20], 12); assert.equal(c.red[4], 0);
  assert.deepEqual(Object.keys(c), ['blue', 'red']);
});

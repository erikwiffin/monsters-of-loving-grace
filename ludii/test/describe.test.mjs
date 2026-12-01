// node --test ludii/test/describe.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe } from '../describe/index.mjs';

const lud = readFileSync(new URL('../monsters-of-loving-grace.lud', import.meta.url), 'utf8');

test('the description is deterministic', () => {
  assert.equal(describe(lud).text, describe(lud).text);
});

test('the committed description is up to date', () => {
  const committed = readFileSync(new URL('../english/describe.md', import.meta.url), 'utf8');
  assert.equal(describe(lud).text, committed, 'run: node ludii/describe.mjs');
});

test('every card in the body-part deck is listed with its numbers', () => {
  const { text } = describe(lud);
  assert.match(text, /\| Blacksmith Arm \| 1 \| arm \| \+4 \| −d4 \|/);
  assert.match(text, /\| Saint Brain \| 1 \| head \| 0 \| \+d8 \|/);
});

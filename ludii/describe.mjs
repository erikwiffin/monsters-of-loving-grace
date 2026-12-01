#!/usr/bin/env node
// Writes an English description of a Ludii game, something like a rulebook,
// from the .lud alone: no engine code, no configuration, no LLM. The output is
// the same every time for the same .lud.
//
//   node ludii/describe.mjs [game.lud] [output.md]
//
// Defaults: ludii/monsters-of-loving-grace.lud and ludii/english/describe.md.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { describe } from './describe/index.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const [input = join(here, 'monsters-of-loving-grace.lud'), output = join(here, 'english', 'describe.md')] = process.argv.slice(2);
const { text, report } = describe(readFileSync(input, 'utf8'));
writeFileSync(output, text);
console.log(report);

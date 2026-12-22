// Print and play (spec 032): components, pagination, the Markdown renderer
// and the rulebook's freshness check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_CONFIG, OBJECTIVE_INFO, resolveConfig, objectiveDeckFor, capacityFor, mostIgors } from '../src/engine/index.js';
import { buildSections, paginate, componentIds, objectiveCopies, partDeckSize, pagesOf, itemsOf, blockHeight, PAGE_HEIGHT, SEAT_MARKS } from '../src/ui/print-components.js';
import { renderMarkdown } from '../src/ui/markdown.js';
import { rulesFingerprint, recordedFingerprint, RULEBOOK_PATH } from '../bin/rulebook-fingerprint.mjs';

const rulebook = readFileSync(new URL(`../${RULEBOOK_PATH}`, import.meta.url), 'utf8');
const all = () => true;

test('the rulebook records the current rules fingerprint', () => {
  const now = rulesFingerprint();
  assert.equal(recordedFingerprint(), now,
    `Gameplay (02x specs or default configuration) changed. Review ${RULEBOOK_PATH}, update it, then set <!-- rules-fingerprint: ${now} -->.`);
});

test('the rulebook names every action and objective, and has no designer notes or strategy', () => {
  const cfg = DEFAULT_CONFIG;
  const names = [
    ...Object.values(cfg.actions).flatMap((a) => [a.name, a.location]),
    ...Object.values(OBJECTIVE_INFO).map((o) => o.name),
  ];
  for (const n of names) assert.ok(rulebook.includes(n), `rulebook does not mention ${n}`);
  assert.doesNotMatch(rulebook, /## (Playing at the table|Designer rulings)/);
});

test('there is a component for every action space, objective, science type and part variant', () => {
  const ids = componentIds(buildSections());
  assert.equal(new Set(ids).size, ids.length, 'component IDs are unique');
  for (const id of Object.keys(DEFAULT_CONFIG.actions)) assert.ok(ids.includes(`action:${id}`), id);
  for (const id of Object.keys(DEFAULT_CONFIG.science)) assert.ok(ids.includes(`science:${id}`), id);
  for (const id of Object.keys(DEFAULT_CONFIG.partVariants)) assert.ok(ids.includes(`part:${id}`), id);
  for (const id of Object.keys(OBJECTIVE_INFO)) assert.ok(ids.includes(`objective:${id}`), id);
  for (const id of ['rulebook', 'village-board', 'player-sheets', 'workers:1', 'workers:6']) assert.ok(ids.includes(id), id);
  assert.ok(!ids.some((id) => id.startsWith('money:')), 'money is not printed');
  assert.ok(!ids.some((id) => id.startsWith('marker:')), 'markers are not printed: players use any object');
});

test('card counts come from the configuration and cover every player count', () => {
  const sections = buildSections();
  const comp = (id) => sections.flatMap((s) => s.components).find((c) => c.id === id);
  assert.equal(comp('science:galvanism').copies, DEFAULT_CONFIG.science.galvanism.copies);
  assert.equal(comp('science:neurology').copies, 1, 'other cards are singletons');
  // The body-part deck prints exactly its configured copies.
  for (const [id, v] of Object.entries(DEFAULT_CONFIG.partVariants)) assert.equal(comp(`part:${id}`).copies, v.copies, id);
  assert.equal(partDeckSize(DEFAULT_CONFIG), 60);
  const copies = objectiveCopies(resolveConfig({ playerCount: 6 }));
  for (let n = 3; n <= 6; n++) {
    const deck = objectiveDeckFor(resolveConfig({ playerCount: n }));
    for (const o of new Set(deck)) assert.ok(copies[o] >= deck.filter((x) => x === o).length, `${o} at ${n} players`);
  }
  assert.equal(comp('objective:prometheus').copies, 3);
  assert.equal(comp('objective:unleasher').copies, 2, 'six players deal two Unleashers');
  assert.equal(comp('workers:1').copies, 1 + mostIgors(DEFAULT_CONFIG));
  // Overrides flow through.
  const fewer = buildSections({ config: { science: { restraint: { copies: 2 } } } }).flatMap((s) => s.components).find((c) => c.id === 'science:restraint');
  assert.equal(fewer.copies, 2);
  const arms = buildSections({ config: { partVariants: { ordinary_arm: { copies: 9 } } } }).flatMap((s) => s.components).find((c) => c.id === 'part:ordinary_arm');
  assert.equal(arms.copies, 9);
});

test('action tiles show a slot per capacity, marking slots used only at higher player counts', () => {
  const tile = (id) => buildSections().find((s) => s.id === 'actions').components.find((c) => c.id === `action:${id}`).render(0);
  const big = capacityFor(resolveConfig({ playerCount: 6 }), 'graves');
  const small = capacityFor(resolveConfig({ playerCount: 3 }), 'graves');
  assert.equal((tile('graves').match(/class="pp-slot[ "]/g) || []).length, big);
  assert.equal((tile('graves').match(/pp-slot-more/g) || []).length, big - small);
  assert.match(tile('graves'), /Suspicion \+1/);
  assert.doesNotMatch(tile('graves'), /d6/, 'no dice before resolution');
  assert.doesNotMatch(tile('transmute'), /No limit/);
  assert.doesNotMatch(tile('transmute'), /Suspicion/, 'transmutation leaves suspicion alone');
  assert.match(tile('medicine'), /No limit/);
  assert.match(tile('garrison'), /No Scientist/);
  assert.match(tile('prepare'), /No Igor/);
  assert.doesNotMatch(tile('medicine'), /No Scientist|No Igor|Scientist or Igor/);
});

test('disabled components are left out and the rest repack onto fewer pages', () => {
  const sections = buildSections();
  const full = paginate(sections, all);
  assert.equal(itemsOf(full, 'science').length, Object.values(DEFAULT_CONFIG.science).reduce((a, d) => a + d.copies, 0));
  const only = new Set(['science:galvanism']);
  const some = paginate(sections, (id) => only.has(id));
  assert.equal(some.length, 1);
  assert.equal(itemsOf(some, 'science').length, DEFAULT_CONFIG.science.galvanism.copies);
  assert.deepEqual(paginate(sections, () => false), []);
  const fewer = paginate(sections, (id) => id !== 'science:galvanism');
  assert.ok(fewer.length <= full.length);
  assert.equal(itemsOf(fewer, 'science').length, itemsOf(full, 'science').length - DEFAULT_CONFIG.science.galvanism.copies);
});

test('pages are packed: no grid page overflows, and neighbouring sections share pages', () => {
  const pages = paginate(buildSections(), all);
  for (const p of pages.filter((q) => q.layout === 'grid')) {
    const used = p.blocks.reduce((h, b) => h + blockHeight(b.layout, b.items.map(() => ({}))), 0);
    if (p.blocks.some((b) => b.layout === 'actions')) continue; // measured by column below
    assert.ok(used <= PAGE_HEIGHT, `a page uses ${used} mm`);
  }
  // Objective and science cards fill the same card pages.
  assert.ok(pagesOf(pages, 'objectives').some((p) => pagesOf(pages, 'science').includes(p)));
  // The rulebook prints on its own pages.
  assert.ok(pagesOf(pages, 'rulebook').every((p) => p.layout === 'flow' && p.blocks.length === 1));
  // Every component copy is printed exactly once.
  const total = buildSections().filter((s) => s.id !== 'rulebook').flatMap((s) => s.components).reduce((a, c) => a + c.copies, 0);
  assert.equal(pages.filter((p) => p.layout === 'grid').flatMap((p) => p.blocks).reduce((a, b) => a + b.items.length, 0), total);
});

test('all action spaces fit on one page; the village board has no round track or unseen-objective space', () => {
  const sections = buildSections();
  const pages = pagesOf(paginate(sections, all), 'actions');
  assert.equal(pages.length, 1);
  assert.equal(itemsOf(pages, 'actions').length, Object.keys(DEFAULT_CONFIG.actions).length);
  const board = sections.find((s) => s.id === 'village').components[0].render(0);
  assert.doesNotMatch(board, /Round|Unseen/);
  assert.equal((board.match(/<b>Market<\/b>/g) || []).length, DEFAULT_CONFIG.marketSize);
  assert.match(board, /Body-part deck/);
  assert.match(board, /Discard pile/);
  assert.match(board, /Published science/);
  assert.match(board, /Science discard/);
  const ids = componentIds(sections);
  assert.ok(!ids.includes('marker:round'));
  assert.ok(paginate(sections, all).flatMap((p) => p.blocks).every((b) => !b.items.some((h) => h.includes('pp-back'))), 'no card backs');
});

test('two player sheets per page; all workers on one page; seats have distinct shapes; the suspicion track is one line', () => {
  const sections = buildSections();
  const pages = paginate(sections, all);
  assert.equal(pagesOf(pages, 'players').length, 3);
  assert.equal(itemsOf(pages, 'players').length, 6);
  assert.equal(pagesOf(pages, 'workers').length, 1);
  const workers = itemsOf(pages, 'workers');
  assert.equal(workers.length, 6 * (1 + mostIgors(DEFAULT_CONFIG)));
  assert.equal(workers.filter((h) => h.includes('pp-worker-scientist')).length, 6);
  assert.ok(workers.every((h) => h.includes('<svg')), 'every worker has an icon');
  assert.equal(new Set(SEAT_MARKS).size, 6);
  SEAT_MARKS.forEach((mark, seat) => {
    assert.ok(workers.filter((h) => h.includes(`aria-label="${mark}"`)).length === 1 + mostIgors(DEFAULT_CONFIG), `${mark} on seat ${seat}'s workers`);
    assert.match(itemsOf(pages, 'players')[seat], new RegExp(`aria-label="${mark}"`));
  });
  const board = sections.find((s) => s.id === 'village').components[0].render(0);
  assert.match(board, /pp-track pp-track-line/);
  const sheet = sections.find((s) => s.id === 'players').components[0].render(0);
  assert.match(sheet, /Preparing a resurrection/);
  assert.match(sheet, /each player may roll Control once per garrisoned Igor.*resets suspicion to 5/);
  assert.doesNotMatch(sheet, /Control attempts|Random body part|loose/i);
});

test('the Markdown renderer handles the rulebook\'s constructs and escapes HTML', () => {
  const html = renderMarkdown(`<!-- hidden -->
# Title

Some **bold**, *italic* and \`code\` with <script>.

- one
  - nested
- two

1. first
2. second

| A | B |
|---|--:|
| x | 1 |

> note
`);
  assert.ok(!html.includes('hidden'));
  assert.match(html, /<h1 id="title">Title<\/h1>/);
  assert.match(html, /<b>bold<\/b>, <i>italic<\/i> and <code>code<\/code> with &lt;script&gt;/);
  assert.match(html, /<ul><li>one<ul><li>nested<\/li><\/ul><\/li><li>two<\/li><\/ul>/);
  assert.match(html, /<ol><li>first<\/li><li>second<\/li><\/ol>/);
  assert.match(html, /<th>A<\/th><th style="text-align:right">B<\/th>/);
  assert.match(html, /<blockquote><p>note<\/p><\/blockquote>/);
  assert.equal(renderMarkdown('a\n\n<!-- page-break -->\n\nb'), '<p>a</p>\n<div class="page-break"></div>\n<p>b</p>');
  assert.match(renderMarkdown('![A logo](logo.png)', { base: 'assets/' }), /<img src="assets\/logo.png" alt="A logo">/);
  assert.match(renderMarkdown('![x](https://example.com/a.png)', { base: 'assets/' }), /src="https:\/\/example.com\/a.png"/);
  assert.doesNotMatch(renderMarkdown('![x](javascript:alert(1))'), /<img/);
  const book = renderMarkdown(rulebook, { base: 'assets/' });
  assert.match(book, /<img src="assets\/logo.png"/);
  assert.ok(!book.includes('rules-fingerprint'));
  assert.ok(!/^\s*\|/m.test(book), 'every table is rendered');
});

test('print components are pure: no DOM or storage', () => {
  for (const f of ['print-components.js', 'markdown.js']) {
    const src = readFileSync(new URL(`../src/ui/${f}`, import.meta.url), 'utf8');
    for (const banned of ['window', 'document', 'localStorage', 'fetch(']) assert.ok(!src.includes(banned), `${f} uses ${banned}`);
  }
});

test('action tiles: costs in Francs, worker restrictions as icons, padlocked unlocked spaces, an evenly filled page, no gradients', () => {
  const comps = buildSections().find((s) => s.id === 'actions').components;
  const tile = (id) => comps.find((c) => c.id === `action:${id}`).render(0);
  assert.match(tile('research'), />2 fr\.</);
  assert.doesNotMatch(tile('research'), /Cost 2/);
  assert.match(tile('garrison'), /class="pp-no"[^>]*aria-label="No Scientist"/);
  assert.match(tile('prepare'), /class="pp-no"[^>]*aria-label="No Igor"/);
  for (const id of Object.keys(DEFAULT_CONFIG.actions)) {
    assert.equal(/pp-lock/.test(tile(id)), !!DEFAULT_CONFIG.actions[id].unlock, `${id} padlock`);
  }
  // Neither column is longer than half the tiles, rounded up.
  const rows = Math.ceil(comps.length / 2);
  for (const col of [0, 1]) assert.ok(comps.filter((c) => c.column === col).length <= rows, `column ${col}`);
  assert.equal(comps.find((c) => c.id === 'action:rest').column, 1);
  // The unlocked spaces share the bottom row, so they can be cut off together.
  const rowOf = (c) => comps.filter((x) => x.column === c.column).indexOf(c);
  const bottom = comps.filter((c) => rowOf(c) === rows - 1).map((c) => c.id.slice(7)).sort();
  assert.deepEqual(bottom, Object.keys(DEFAULT_CONFIG.actions).filter((id) => DEFAULT_CONFIG.actions[id].unlock).sort());
  assert.doesNotMatch(readFileSync(new URL('../src/ui/print.css', import.meta.url), 'utf8'), /gradient/);
});

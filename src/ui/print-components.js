// Print-and-play components (spec 032), built from engine configuration.
// Pure: returns data and HTML strings, never touches the DOM, so it also runs
// in Node tests. Contains no rules logic — every number comes from the engine.

import * as E from '../engine/index.js';
import { esc, actionText, effectText, fr } from './format.js';
import { PAGE_BREAK } from './markdown.js';

export const MAX_PLAYERS = 6;
export const MIN_PLAYERS = 3;
export const SEAT_COLOURS = ['#e03131', '#1971c2', '#e8590c', '#6741d9', '#2f9e44', '#c2255c'];
export const SEAT_NAMES = ['Red', 'Blue', 'Orange', 'Violet', 'Green', 'Magenta'];
// A shape per seat, so seats stay distinct when printed in black and white.
export const SEAT_MARKS = ['circle', 'square', 'triangle', 'diamond', 'star', 'cross'];

/** Printable page height in millimetres: fits US Letter and A4 with 7 mm margins. */
export const PAGE_HEIGHT = 264;

/**
 * Grid layouts: columns and row height in millimetres. Blocks of different
 * layouts stack on one page while they fit. 'flow' pages break naturally.
 * 'byColumn' layouts place each item in its component's column (day left,
 * night right), so their height is set by the longer column.
 */
export const LAYOUTS = {
  flow: null,
  sheet: { cols: 1, rowHeight: 264 },
  half: { cols: 1, rowHeight: 132 },
  actions: { cols: 2, rowHeight: 37, byColumn: true },
  card: { cols: 3, rowHeight: 88 },
  part: { cols: 6, rowHeight: 42 },
  worker: { cols: 5, rowHeight: 38 },
};

const range = (n) => Array.from({ length: n }, (_, i) => i);
const configFor = (cfg, playerCount) => ({ ...cfg, playerCount });

// ---------------------------------------------------------------------------
// Helpers read from configuration via the engine
// ---------------------------------------------------------------------------

/** Worker slots by player count: [{ playerCount, capacity }] for 3–6. */
function capacities(cfg, actionId) {
  return range(MAX_PLAYERS - MIN_PLAYERS + 1).map((i) => {
    const n = MIN_PLAYERS + i;
    return { playerCount: n, capacity: E.capacityFor(configFor(cfg, n), actionId) };
  });
}

/** Copies of a science type in the deck (spec 023). */
export const scienceCopiesOf = (cfg, type) => cfg.science[type].copies;

/** Cards in the body-part deck (spec 024). */
export const partDeckSize = (cfg) => Object.values(cfg.partVariants).reduce((a, v) => a + v.copies, 0);

/** The most copies of each objective that any player count's deck needs. */
export function objectiveCopies(cfg) {
  const most = {};
  for (let n = MIN_PLAYERS; n <= MAX_PLAYERS; n++) {
    const counts = {};
    for (const o of E.objectiveDeckFor(configFor(cfg, n))) counts[o] = (counts[o] || 0) + 1;
    for (const [o, c] of Object.entries(counts)) most[o] = Math.max(most[o] || 0, c);
  }
  return most;
}

// Only restrictions are printed, as the worker's icon behind a "no" sign;
// a space any worker may take shows nothing.
const NO_SIGN = '<svg class="pp-no-sign" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8.6"/><line x1="4" y1="4" x2="16" y2="16"/></svg>';
function permissionHtml(def) {
  const no = (kind, label) => `<span class="pp-no" title="${label}" aria-label="${label}">${ICONS[kind]}${NO_SIGN}</span>`;
  if (def.scientist === false) return no('scientist', 'No Scientist');
  if (def.igor === false) return no('igor', 'No Igor');
  return '';
}

function costText(id, def) {
  if (def.cost) return fr(def.cost);
  return 'Free';
}

// A padlock: the space starts out of play, until science unlocks it.
const LOCK = '<svg class="pp-lock" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 9 V6.5 a4 4 0 0 1 8 0 V9" fill="none" stroke="#1e1e1e" stroke-width="1.8"/><rect x="3.5" y="9" width="13" height="9.5" rx="1.5" fill="#1e1e1e"/><circle cx="10" cy="13" r="1.5" fill="#fff"/></svg>';

function slotsHtml(cfg, id) {
  const caps = capacities(cfg, id);
  if (caps.some((c) => c.capacity == null)) return '<div class="pp-slots pp-unlimited">No limit</div>';
  const most = Math.max(...caps.map((c) => c.capacity));
  const slots = range(most).map((i) => {
    const from = caps.find((c) => c.capacity > i).playerCount;
    const label = from === MIN_PLAYERS ? '' : `${from}${from < MAX_PLAYERS ? '–' + MAX_PLAYERS : ''}`;
    return `<span class="pp-slot${label ? ' pp-slot-more' : ''}"${label ? ` title="${label} players only"` : ''}>${label ? `<small>${label}</small>` : ''}</span>`;
  });
  return `<div class="pp-slots">${slots.join('')}</div>`;
}

const MARK_PATHS = {
  circle: '<circle cx="10" cy="10" r="8"/>',
  square: '<rect x="2.5" y="2.5" width="15" height="15"/>',
  triangle: '<path d="M10 1.5 L18.5 17.5 H1.5 Z"/>',
  diamond: '<path d="M10 1 L19 10 L10 19 L1 10 Z"/>',
  star: '<path d="M10 1 L12.6 7.2 L19.3 7.6 L14.2 11.9 L15.8 18.5 L10 15 L4.2 18.5 L5.8 11.9 L0.7 7.6 L7.4 7.2 Z"/>',
  cross: '<path d="M7 1.5 H13 V7 H18.5 V13 H13 V18.5 H7 V13 H1.5 V7 H7 Z"/>',
};
/** The seat's shape, filled with currentColor. */
export const seatMark = (seat) => `<svg class="pp-mark" viewBox="0 0 20 20" aria-label="${SEAT_MARKS[seat]}">${MARK_PATHS[SEAT_MARKS[seat]]}</svg>`;

const brand = '<span class="pp-brand">Monsters of Loving Grace</span>';

// ---------------------------------------------------------------------------
// Component renderers
// ---------------------------------------------------------------------------

function villageBoard(cfg) {
  const track = range(cfg.suspicionMax + 1).map((v) => `<span class="pp-box${v === cfg.suspicionMax ? ' pp-mob' : ''}">${v}${v === cfg.suspicionMax ? '<small>MOB</small>' : ''}</span>`).join('');
  const slots = range(cfg.marketSize).map((i) => `<div class="pp-cardslot"><b>Market</b><small>slot ${i + 1}</small></div>`);
  // The science deck and published science share the first column; the market fills two slots per row beside them.
  const published = cfg.publishScience ? '<div class="pp-cardslot pp-deck"><b>Published science</b><small>Face up, overlapping. Every card here applies to every player.</small></div>' : '<div></div>';
  const market = [...slots.slice(0, 2), published, ...slots.slice(2)].join('');
  const deckSize = Object.keys(cfg.science).reduce((a, t) => a + scienceCopiesOf(cfg, t), 0);
  return `<div class="pp-board">
    <h2>${brand}<span>The village</span></h2>
    <section><h3>Suspicion <small>starts at 0 · at ${cfg.suspicionMax} the watch may roll Control · success resets to ${cfg.mobReset}</small></h3><div class="pp-track pp-track-line">${track}</div></section>
    <section class="pp-market">
      <div class="pp-cardslot pp-deck"><b>Science deck</b><small>${deckSize} cards, face down. Experiments draw from the top.</small><small>Taken market cards are not replaced. At dawn, discard the rest and deal ${cfg.marketSize} new ones.</small><small>When the deck runs out, shuffle the science discard to form a new deck.</small></div>
      ${market}
    </section>
    <section class="pp-market pp-parts">
      <div class="pp-cardslot pp-deck"><b>Body-part deck</b><small>${partDeckSize(cfg)} cards, face down.</small></div>
      <div class="pp-cardslot pp-deck"><b>Discard pile</b><small>Face up. When the deck runs out, shuffle this pile to form a new deck.</small></div>
      <div class="pp-cardslot pp-deck"><b>Science discard</b><small>Untaken market cards, face up, sideways.</small></div>
    </section>
  </div>`;
}

function actionTile(cfg, id, def, column) {
  const phase = `<span class="pp-phase-icon" aria-hidden="true">${def.phase === 'day' ? '☀' : '☾'}</span>${def.phase === 'day' ? 'Day' : 'Night'}`;
  const note = id === 'charity' ? '<p class="pp-small">Only while suspicion is above 0.</p>' : '';
  // The padlock: set aside at the start, until science unlocks the space.
  const locked = def.unlock ? `<span class="pp-locked" title="Set aside at the start" aria-label="Set aside at the start">${LOCK}</span>` : '';
  return `<div class="pp-tile pp-${def.phase} pp-col-${column}${def.unlock ? ' pp-unlock' : ''}">
    <div class="pp-tile-head"><span class="pp-tile-where">${phase} · ${esc(def.location)}</span><span class="pp-tile-tags"><b>${costText(id, def)}</b>${permissionHtml(def)}${locked}</span></div>
    <h3>${esc(def.name)}</h3>
    <p>${esc(actionText(id, def, cfg))}</p>
    ${note}
    ${slotsHtml(cfg, id)}
  </div>`;
}

/**
 * The column of each action tile: day spaces down the left, night spaces
 * down the right, in actionOrder. When one phase has more spaces than half
 * the tiles, its last spaces fill the other column's last rows, so the page
 * fills evenly. Unlocked spaces come last, so they share the bottom row and
 * can be cut off together.
 */
function actionColumns(actions) {
  const rows = Math.ceil(actions.length / 2);
  const out = new Map();
  for (const [phase, own] of [['day', 0], ['night', 1]]) {
    const list = actions.filter(([, d]) => d.phase === phase).map(([id]) => id);
    const over = Math.max(0, list.length - rows);
    list.forEach((id, i) => out.set(id, i >= list.length - over ? 1 - own : own));
  }
  return out;
}

/** Action spaces in print order: day, then night, each with its unlocked spaces last. */
function actionOrder(actions) {
  const phase = (p) => [...actions.filter(([, d]) => d.phase === p && !d.unlock), ...actions.filter(([, d]) => d.phase === p && d.unlock)];
  return [...phase('day'), ...phase('night')];
}

function playerSheet(cfg, seat) {
  const slot = (s) => `<div class="pp-bodyslot pp-at-${s}"><b>${esc(cfg.partTypes[s.replace(/\d$/, '')]?.name || s)}</b></div>`;
  const r = cfg.resurrection;
  const c = cfg.control;
  return `<div class="pp-player" style="--seat:${SEAT_COLOURS[seat]}">
    <h2>${brand}<span>${seatMark(seat)} ${SEAT_NAMES[seat]} scientist</span></h2>
    <div class="pp-player-top">
      <div class="pp-body">${E.SLOT_ORDER.map(slot).join('')}</div>
      <div class="pp-aid">
        <h4>Round</h4>
        <ol><li><b>Day</b>: in turn, place a worker and resolve it, or pass.</li>
          <li><b>Night</b>: the same. Scientists refresh; Igors used by day stay used.</li>
          <li><b>Resolution</b>: prepared resurrections, in turn order.</li>
          <li><b>Dawn</b>: any stable Creature ends the game. Otherwise a new science market is dealt, and the rester goes first, or initiative passes left.</li></ol>
        <h4>Preparing a resurrection</h4>
        <p>Choose two arms, two legs, a chest and a head from your hand and lay them on these slots. Add up their Vitality, plus your Vitality science: you may prepare only if the total is <b>${r.thresholds.vitality} or more</b>. The parts stay here until resolution; they can't be sold, discarded or changed.</p>
        <h4>Resurrection</h4>
        <p>Roll d${r.baseDie} plus every Humanity die from the six parts and your science. <b>${r.thresholds.humanity}+</b>: a stable Creature. Otherwise: a monster. Discard the six parts either way.</p>
        <h4>Control chain</h4>
        <p>From the monster's creator, clockwise. Each player may try once per garrisoned Igor. Try: d${c.baseDie} + control science, ${c.threshold}+ destroys it (suspicion +${c.subdueSuspicion}); a miss adds nothing. Let it pass with tries left: suspicion +${c.declineSuspicion}. Nobody subdues it: unleashed.</p>
        <h4>Mob at ${cfg.suspicionMax}</h4>
        <p>Uncontrolled monster? Unleashed. Otherwise, clockwise from whoever raised suspicion, each player may roll Control once per garrisoned Igor. First success resets suspicion to ${cfg.mobReset}. Resume play. No success? The mob arrests everyone.</p>
      </div>
    </div>
  </div>`;
}

function objectiveCard(id) {
  const o = E.OBJECTIVE_INFO[id];
  return `<div class="pp-card pp-objective"><div class="pp-kind">Secret objective</div><h3>${esc(o.name)}</h3><p class="pp-summary">${esc(o.summary)}</p><p>${esc(o.condition)}</p><div class="pp-foot">${brand}</div></div>`;
}

const KIND_NAMES = { vitality: 'Vitality', humanity: 'Humanity', control: 'Control', other: 'Science' };

function scienceCard(cfg, id) {
  const r = cfg.science[id];
  return `<div class="pp-card pp-research pp-kind-${esc(r.kind)}"><div class="pp-kind">${esc(KIND_NAMES[r.kind] || 'Science')}</div><h3>${esc(r.name)}</h3><p>${esc(r.text)}</p><div class="pp-foot">${brand}</div></div>`;
}

function partCard(cfg, id) {
  const v = cfg.partVariants[id];
  const type = cfg.partTypes[v.type];
  const effects = v.effects.length ? v.effects.map((e) => esc(effectText(e))).join('<br>') : 'No effect';
  return `<div class="pp-part pp-part-${esc(v.type)}"><div class="pp-kind">${esc(type.name)}</div><h4>${esc(v.name)}</h4><p>${effects}</p></div>`;
}

// Simple line illustrations, drawn in white on the seat colour.
const ICONS = {
  scientist: `<svg viewBox="0 0 40 40" aria-hidden="true">
    <path d="M11 15 L8 9 L13 11 L13 5 L17 9 L20 3 L23 9 L27 5 L27 11 L32 9 L29 15 Z" fill="#fff"/>
    <circle cx="20" cy="17" r="7.5" fill="#fff"/>
    <circle cx="16.8" cy="16.5" r="2.6" fill="none" stroke="#1e1e1e" stroke-width="1.4"/>
    <circle cx="23.2" cy="16.5" r="2.6" fill="none" stroke="#1e1e1e" stroke-width="1.4"/>
    <path d="M19.4 16.5 h1.2" stroke="#1e1e1e" stroke-width="1.2"/>
    <path d="M17.5 21 q2.5 1.6 5 0" fill="none" stroke="#1e1e1e" stroke-width="1"/>
    <path d="M9 39 L12 28 Q20 24.5 28 28 L31 39 Z" fill="#fff"/>
    <path d="M20 27 L20 39" stroke="#1e1e1e" stroke-width=".8"/>
    <path d="M31 21 h4 M33 21 v4 l2.5 6 h-7 l2.5-6" fill="#fff" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/>
  </svg>`,
  igor: `<svg viewBox="0 0 40 40" aria-hidden="true">
    <path d="M6 39 L8 24 Q9 12 19 12 Q27 13 27 22 L29 39 Z" fill="#fff"/>
    <circle class="pp-outline" cx="27" cy="24" r="6.3" fill="#fff" stroke-width="1.6"/>
    <path d="M23 18.5 l-1 -2.5 M26 17.8 l0 -2.6 M29 18.3 l1.2 -2.3" stroke="#fff" stroke-width="1" stroke-linecap="round"/>
    <circle cx="29" cy="23" r="2.1" fill="#1e1e1e"/>
    <circle cx="24.8" cy="23.6" r="1" fill="#1e1e1e"/>
    <path d="M25 27.6 h4.5" stroke="#1e1e1e" stroke-width="1" stroke-linecap="round"/>
    <path class="pp-outline" d="M15 26 Q21 31 31 31" fill="none" stroke-width="1.4"/>
    <path d="M31 31 L34 31 L34 32.5" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>
    <rect x="31.5" y="32.5" width="5" height="6" rx="1" fill="#fff"/>
    <rect x="33" y="34" width="2" height="3" fill="#ffd43b"/>
  </svg>`,
};

function workerTile(seat, kind) {
  const label = kind === 'scientist' ? 'Scientist' : 'Igor';
  return `<div class="pp-worker pp-worker-${kind}" style="--seat:${SEAT_COLOURS[seat]}">${seatMark(seat)}${ICONS[kind]}<b>${label}</b><small>${SEAT_NAMES[seat]}</small></div>`;
}

// ---------------------------------------------------------------------------
// The component list
// ---------------------------------------------------------------------------

/**
 * Every print-and-play component, grouped into sections, from a configuration
 * (default: the engine's default configuration at six players).
 * A component is { id, name, copies, render(i) → html }.
 * rulebookHtml is the rendered rulebook, supplied by the caller.
 */
export function buildSections({ config = {}, rulebookHtml = '' } = {}) {
  const cfg = E.resolveConfig({ ...config, playerCount: MAX_PLAYERS });
  const actions = actionOrder(Object.entries(cfg.actions));
  const columns = actionColumns(actions);
  const objectives = objectiveCopies(cfg);
  const seats = range(MAX_PLAYERS);
  return [
    { id: 'rulebook', name: 'Rulebook', layout: 'flow', components: [
      { id: 'rulebook', name: 'Rulebook', copies: 1, render: () => rulebookHtml.split(PAGE_BREAK).map((part) => `<div class="pp-rulebook">${part}</div>`).join('') },
    ] },
    { id: 'village', name: 'Village board', layout: 'sheet', components: [
      { id: 'village-board', name: 'Village board', copies: 1, render: () => villageBoard(cfg) },
    ] },
    { id: 'actions', name: 'Action spaces', layout: 'actions', components: actions.map(([id, def]) => ({ id: `action:${id}`, name: `${def.name} (${def.phase})`, copies: 1, column: columns.get(id), render: () => actionTile(cfg, id, def, columns.get(id)) })) },
    { id: 'players', name: 'Player sheets', layout: 'half', components: [
      { id: 'player-sheets', name: 'Player sheet', copies: MAX_PLAYERS, render: (i) => playerSheet(cfg, i) },
    ] },
    { id: 'objectives', name: 'Objective cards', layout: 'card', components:
      Object.keys(E.OBJECTIVE_INFO).filter((id) => objectives[id]).map((id) => ({
        id: `objective:${id}`, name: E.OBJECTIVE_INFO[id].name, copies: objectives[id], render: () => objectiveCard(id),
      })) },
    { id: 'science', name: 'Science cards', layout: 'card', components:
      Object.keys(cfg.science).map((id) => ({
        id: `science:${id}`, name: cfg.science[id].name, copies: scienceCopiesOf(cfg, id), render: () => scienceCard(cfg, id),
      })) },
    { id: 'parts', name: 'Body parts', layout: 'part', components:
      Object.keys(cfg.partVariants).map((id) => ({
        id: `part:${id}`, name: cfg.partVariants[id].name,
        copies: cfg.partVariants[id].copies,
        render: () => partCard(cfg, id),
      })) },
    { id: 'workers', name: 'Workers', layout: 'worker', components: seats.map((seat) => ({
      id: `workers:${seat + 1}`, name: `${SEAT_NAMES[seat]} workers`, copies: 1 + E.mostIgors(cfg),
      render: (i) => workerTile(seat, i === 0 ? 'scientist' : 'igor'),
    })) },
  ];
}

/** Every component ID, in print order. */
export const componentIds = (sections) => sections.flatMap((s) => s.components.map((c) => c.id));

/** Height in millimetres of a block of items, each { column }, in a layout. */
export function blockHeight(layout, items) {
  const L = LAYOUTS[layout];
  if (!L.byColumn) return Math.ceil(items.length / L.cols) * L.rowHeight;
  const perColumn = range(L.cols).map((c) => items.filter((it) => it.column === c).length);
  return Math.max(...perColumn) * L.rowHeight;
}

/**
 * Lay the enabled components out on as few pages as possible, in print order.
 * Returns [{ layout: 'flow' | 'grid', blocks: [{ layout, sections, items: [html], itemSections }] }].
 * A grid page stacks blocks while they fit; neighbouring sections with the same
 * layout share a block. The rulebook ('flow') prints on its own pages.
 */
export function paginate(sections, enabled) {
  const pages = [];
  let page = null;
  const used = (p) => p.blocks.reduce((h, b) => h + blockHeight(b.layout, b.cells), 0);
  const lastSection = sections.filter((s) => s.components.some((c) => enabled(c.id))).at(-1);
  for (const s of sections) {
    const comps = s.components.filter((c) => enabled(c.id));
    if (!comps.length) continue;
    if (!LAYOUTS[s.layout]) {
      pages.push({ layout: 'flow', blocks: [{ layout: s.layout, sections: [s.id], items: comps.map((c) => c.render(0)) }] });
      page = null;
      continue;
    }
    // The last section starts a fresh page rather than split across two,
    // when it fits on one: splitting it could never save a page.
    if (s === lastSection && page) {
      const cells = comps.flatMap((c) => range(c.copies).map(() => ({ column: c.column })));
      const own = blockHeight(s.layout, cells);
      const last = page.blocks.at(-1);
      const extra = last && last.layout === s.layout ? blockHeight(s.layout, [...last.cells, ...cells]) - blockHeight(s.layout, last.cells) : own;
      if (own <= PAGE_HEIGHT && used(page) + extra > PAGE_HEIGHT) page = null;
    }
    for (const c of comps) {
      for (const i of range(c.copies)) {
        const cell = { column: c.column, html: c.render(i), section: s.id };
        for (let attempt = 0; attempt < 2; attempt++) {
          if (!page) pages.push(page = { layout: 'grid', blocks: [] });
          const last = page.blocks.at(-1);
          const block = last && last.layout === s.layout ? last : { layout: s.layout, sections: [], cells: [] };
          block.cells.push(cell);
          if (block !== last) page.blocks.push(block);
          if (used(page) <= PAGE_HEIGHT || block.cells.length === 1 && page.blocks.length === 1) {
            if (!block.sections.includes(s.id)) block.sections.push(s.id);
            break;
          }
          block.cells.pop();
          if (!block.cells.length) page.blocks.pop();
          page = null;
        }
      }
    }
  }
  for (const p of pages) for (const b of p.blocks) if (b.cells) { b.items = b.cells.map((c) => c.html); b.itemSections = b.cells.map((c) => c.section); delete b.cells; }
  return pages;
}

/** The pages a section prints on. */
export const pagesOf = (pages, sectionId) => pages.filter((p) => p.blocks.some((b) => b.sections.includes(sectionId)));

/** The printed items of a section, in order. */
export const itemsOf = (pages, sectionId) => pages.flatMap((p) => p.blocks)
  .flatMap((b) => b.items.filter((_, i) => (b.itemSections ? b.itemSections[i] : b.sections[0]) === sectionId));

// Unit tests for the AI quality tools: statistics, seatings, comparison
// verdicts, uptake metrics and explanations.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wilson, compareRates, gamesForHalfWidth, normalP } from '../src/sim/stats.js';
import { seatSpec, makePolicy } from '../src/sim/registry.js';
import { verdicts, parsePolicySet } from '../src/sim/compare.js';
import { runGame, aggregate } from '../src/sim/runner.js';
import { heuristicPolicy, DEFAULT_WEIGHTS, OBJECTIVE_WEIGHTS, PLAYER_COUNT_WEIGHTS, objectiveWeights } from '../src/sim/policies.js';
import { renameScience, mergeOverrides } from '../src/sim/metamorphic.js';
import { scienceWorth, publishWorth } from '../src/sim/effect-values.js';
import { planBody, scienceStats, expectedMax } from '../src/sim/body-plan.js';
import { resolveConfig } from '../src/engine/index.js';
import { summarizeView, describeMove } from '../src/sim/llm-policy.js';
import { getPlayerView, enumerateLegalCommands } from '../src/engine/index.js';

test('statistics: Wilson interval, two-proportion test, sample size', () => {
  const w = wilson(50, 100);
  assert.ok(Math.abs(w.lo - 0.404) < 0.002 && Math.abs(w.hi - 0.596) < 0.002);
  assert.ok(Math.abs(normalP(1.959964) - 0.05) < 1e-4);
  const d = compareRates(40, 100, 55, 100);
  assert.ok(Math.abs(d.diff - 0.15) < 1e-9 && d.p < 0.05 && d.lo > 0);
  assert.ok(compareRates(10, 100, 10, 100).p > 0.999);
  assert.equal(gamesForHalfWidth(0.1), 97);
});

test('seatings: by objective, one deviator by default, or all', () => {
  const s = { default: 'heuristic', byObjective: { prometheus: 'bt' } };
  assert.equal(seatSpec(s, { index: 0, objective: 'prometheus', objectivesBefore: [] }), 'bt');
  assert.equal(seatSpec(s, { index: 2, objective: 'prometheus', objectivesBefore: ['visionary', 'prometheus'] }), 'heuristic');
  assert.equal(seatSpec({ ...s, deviators: 'all' }, { index: 2, objective: 'prometheus', objectivesBefore: ['prometheus'] }), 'bt');
  assert.equal(seatSpec(['a', 'b'], { index: 3, objective: 'x', objectivesBefore: [] }), 'b');
  assert.deepEqual(parsePolicySet('cautious,bold'), ['cautious', 'bold']);
  assert.equal(parsePolicySet('{"policy":"heuristic","label":"x"}').label, 'x');
  assert.equal(makePolicy({ policy: 'heuristic', label: 'tuned' }, 's').name, 'tuned');
});

test('the runner seats the first Prometheus with the deviating policy', () => {
  const { summary } = runGame({ seed: 'seat-1', config: { playerCount: 5 }, policies: { default: 'heuristic', byObjective: { prometheus: 'bt' } }, includeCommands: false, maxRounds: 3 });
  const pids = Object.keys(summary.objectives);
  const first = pids.find((p) => summary.objectives[p] === 'prometheus');
  pids.forEach((p, i) => assert.equal(summary.policies[i], p === first ? 'bt-prometheus' : 'heuristic'));
});

test('verdicts: robust, policy-dependent, untested with one set, none', () => {
  const cell = (set, diff, p) => ({ players: 4, set, diffs: { prometheus: { diff, p } } });
  assert.equal(verdicts([cell('a', 0.1, 0.01), cell('b', 0.08, 0.02)])[4].prometheus, 'robust increase');
  assert.equal(verdicts([cell('a', 0.1, 0.01), cell('b', -0.08, 0.02)])[4].prometheus, 'policy-dependent');
  assert.match(verdicts([cell('a', -0.1, 0.01)])[4].prometheus, /^decrease \(one policy set/);
  assert.equal(verdicts([cell('a', 0.1, 0.4), cell('b', 0.08, 0.3)])[4].prometheus, 'no clear effect');
});

test('uptake is reported per game and aggregated', () => {
  const results = Array.from({ length: 6 }, (_, i) => runGame({ seed: `up-${i}`, config: { playerCount: 4 }, includeCommands: false, maxRounds: 30 }).summary);
  const u = results[0].uptake;
  assert.ok(u.idle && Object.keys(u.idle).length === 4);
  const agg = aggregate(results, resolveConfig({ playerCount: 4 }));
  assert.ok(agg.uptake.science.galvanism);
  assert.ok(Array.isArray(agg.uptake.rarelyUsed));
  for (const x of Object.values(agg.uptake.idle)) assert.ok(x.idleIgorShare >= 0 && x.idleIgorShare <= 1);
});

test('only Prometheus and the Visionary prioritize the watch and protective science', () => {
  for (const count of [3, 4, 5, 6]) {
    for (const key of ['garrisonValue', 'controlScale', 'humanityScience']) {
      for (const role of ['prometheus', 'visionary']) {
        assert.ok(objectiveWeights(role, count)[key] > DEFAULT_WEIGHTS[key], role + ' ' + key);
      }
      for (const role of ['inquisitor', 'unleasher']) {
        assert.equal(objectiveWeights(role, count)[key], DEFAULT_WEIGHTS[key]);
      }
    }
  }
});

test('heuristic: per-player-count weights apply only at their count', () => {
  for (const [n, byObj] of Object.entries(PLAYER_COUNT_WEIGHTS)) for (const [o, w] of Object.entries(byObj)) for (const k of Object.keys(w)) assert.ok(k in DEFAULT_WEIGHTS, `${n}p ${o}.${k}`);
  assert.equal(objectiveWeights('prometheus', 3).dangerMargin, 6);
  assert.equal(objectiveWeights('prometheus', 3).dangerScale, 1);
  assert.equal(objectiveWeights('prometheus', 3).suspicionCost, DEFAULT_WEIGHTS.suspicionCost);
  assert.deepEqual(objectiveWeights('prometheus', 4), { ...DEFAULT_WEIGHTS, ...OBJECTIVE_WEIGHTS.prometheus });
  assert.deepEqual(objectiveWeights('unleasher', 3), { ...DEFAULT_WEIGHTS, ...OBJECTIVE_WEIGHTS.unleasher });
  // At three players, passing a role's 3p defaults explicitly changes nothing.
  const run = (policies) => runGame({ seed: 'w-3', config: { playerCount: 3 }, policies, includeCommands: false, maxRounds: 8 }).summary;
  const implicit = run((pid) => heuristicPolicy(`w:${pid}`));
  const explicit = run((pid, i, objective) => heuristicPolicy(`w:${pid}`, { weights: objectiveWeights(objective, 3) }));
  assert.equal(implicit.commandCount, explicit.commandCount);
  assert.deepEqual(implicit.winners, explicit.winners);
});

test('heuristic: per-objective weights apply by default; explanations list every option', () => {
  for (const [o, w] of Object.entries(OBJECTIVE_WEIGHTS)) for (const k of Object.keys(w)) assert.ok(k in DEFAULT_WEIGHTS, `${o}.${k}`);
  const play = (opts) => runGame({ seed: 'w-1', config: { playerCount: 4 }, policies: (pid) => heuristicPolicy(`w:${pid}`, opts), includeCommands: false, maxRounds: 8 }).summary;
  // Passing a role's own defaults explicitly changes nothing; passing the
  // global defaults to every seat changes the Prometheus seats' play.
  const own = (pid, objective) => heuristicPolicy(`w:${pid}`, { weights: { ...DEFAULT_WEIGHTS, ...(OBJECTIVE_WEIGHTS[objective] || {}) } });
  const explicit = runGame({ seed: 'w-1', config: { playerCount: 4 }, policies: (pid, i, objective) => own(pid, objective), includeCommands: false, maxRounds: 8 }).summary;
  assert.equal(play({}).commandCount, explicit.commandCount);
  assert.deepEqual(play({}).winners, explicit.winners);
  const { state } = runGame({ seed: 'w-2', config: { playerCount: 4 }, includeCommands: false, maxCommands: 10 });
  const pid = state.activePlayerId;
  let seen = null;
  const cmd = heuristicPolicy('x', { explain: (e) => { seen = e; } }).decide({ playerId: pid, view: getPlayerView(state, pid, { includeEvents: false }), legal: enumerateLegalCommands(state, pid) });
  assert.equal(seen.options.length, enumerateLegalCommands(state, pid).length);
  assert.ok(seen.options.some((o) => JSON.stringify(o.command) === JSON.stringify(cmd)));
});

test('renaming science keeps every effect and retires the old names', () => {
  const cfg = resolveConfig(renameScience('x_'));
  assert.equal(cfg.science.galvanism.copies, 0);
  assert.equal(cfg.science.x_galvanism.copies, 4);
  assert.deepEqual(cfg.science.x_galvanism.effects, cfg.science.galvanism.effects);
});

test('the LLM playtester describes the view and every legal move', () => {
  const { state } = runGame({ seed: 'llm-v', config: { playerCount: 4 }, includeCommands: false, maxCommands: 40 });
  const pid = state.activePlayerId;
  const view = getPlayerView(state, pid, { includeEvents: false });
  assert.match(summarizeView(view), /your secret objective is/);
  for (const c of enumerateLegalCommands(state, pid)) assert.ok(describeMove(view, c).length > 3);
});

test('publishing prices: a Prometheus publishes Humanity only at 3 players; control at every count', () => {
  const at = (n, t, o) => publishWorth(resolveConfig({ playerCount: n }), t, o);
  assert.ok(at(3, 'philosophy', 'prometheus') > 0, 'few rivals: fewer monsters is worth more');
  for (const n of [4, 5, 6]) {
    assert.ok(at(n, 'philosophy', 'prometheus') < 0, `${n} players: it would mostly help another Prometheus`);
    assert.ok(at(n, 'restraint', 'prometheus') > 0);
    assert.ok(at(n, 'philosophy', 'visionary') > 0, 'the Visionary wants every Creature');
    assert.ok(at(n, 'philosophy', 'unleasher') < 0);
  }
  assert.ok(publishWorth(resolveConfig({ playerCount: 5 }), 'philosophy', 'prometheus', { humanity: 0.2 }) > 0, 'weights still override');
});

test('effect values: science is valued from its effects, per objective', () => {
  const cfg = resolveConfig({ playerCount: 4 });
  const w = (t, o) => scienceWorth(cfg, t, o).want;
  // More Vitality is worth more; the Unleasher prices Humanity below zero.
  assert.ok(w('voltaic', 'prometheus') > w('galvanism', 'prometheus') && w('galvanism', 'prometheus') > w('anatomy', 'prometheus'));
  assert.ok(w('philosophy', 'prometheus') > 0 && w('philosophy', 'unleasher') < 0);
  // The Inquisitor wants suspicion: calm is worth less than nothing to it.
  assert.ok(w('lectures', 'inquisitor') < 0 && w('lectures', 'prometheus') > 0);
  // A card with no effect is worth nothing.
  assert.equal(scienceWorth(resolveConfig({ science: { blank: { name: 'Blank', kind: 'other', copies: 1, text: '', effects: [] } } }), 'blank', 'prometheus').want, 0);
});

test('body planning: the best body meets the Vitality threshold first, then suits the objective', () => {
  const cfg = resolveConfig({ playerCount: 4 });
  const hand = ['labourer_arm', 'damaged_arm', 'ordinary_arm', 'athlete_leg', 'frail_leg', 'soldier_leg', 'robust_chest', 'criminal_brain', 'saint_brain']
    .map((variantId, i) => ({ id: `p${i}`, variantId, type: cfg.partVariants[variantId].type }));
  const humane = planBody(cfg, hand, scienceStats(cfg, []), { sign: 1 });
  assert.equal(humane.ok, true);
  assert.ok(humane.vitality >= 10);
  assert.ok(humane.ids.includes('p8'), 'the saint\'s brain for a stable Creature');
  const monster = planBody(cfg, hand, scienceStats(cfg, []), { sign: -1 });
  assert.ok(monster.ids.includes('p7'), 'the criminal\'s brain for a monster');
  // Without a full set, it counts what is missing.
  assert.equal(planBody(cfg, hand.slice(0, 3), scienceStats(cfg, []), {}).missing, 4, 'three arms: two legs, a chest and a head missing');
  // Expected best of draws: two fair coins of 0 and 1, best of 2 is 0.75.
  assert.equal(expectedMax([{ value: 0, weight: 0.5 }, { value: 1, weight: 0.5 }], 2), 0.75);
});

test('overrides merge deeply, arrays replaced; renaming follows the rules under test', () => {
  const m = mergeOverrides({ actions: { graves: { parts: 3, tiers: { a: [1, 2] } } } }, { actions: { graves: { tiers: { a: [] } }, sell: { gain: 9 } } });
  assert.deepEqual(m, { actions: { graves: { parts: 3, tiers: { a: [] } }, sell: { gain: 9 } } });
  const changed = resolveConfig({ playerCount: 4, science: { galvanism: { effects: [{ kind: 'resurrection', attribute: 'vitality', op: 'fixed', amount: 5 }] } } });
  assert.deepEqual(renameScience('x_', changed).science.x_galvanism.effects, [{ kind: 'resurrection', attribute: 'vitality', op: 'fixed', amount: 5 }]);
});

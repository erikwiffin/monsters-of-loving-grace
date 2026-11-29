// Playtesting hooks for science (spec 014) and the Other-kind cards that
// unlock or improve actions (spec 023).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, dispatch, enumerateLegalCommands, getPlayerView, getPublicView, replay, getReplayRecord, serialize, deserialize,
} from '../src/engine/index.js';
import { runGame } from '../src/sim/runner.js';

const ok = (state, cmd) => {
  const r = dispatch(state, cmd);
  assert.equal(r.ok, true, r.error && `${r.error.code}: ${r.error.message}`);
  return r.state;
};
const player = (s, pid) => s.players.find((p) => p.id === pid);
const passAllUntil = (s, pred) => {
  let guard = 0;
  while (!pred(s)) {
    assert.ok(++guard < 500, 'passAllUntil guard');
    s = ok(s, { type: 'PASS_TURN', playerId: s.activePlayerId });
  }
  return s;
};
function give(s, pid, variants) {
  const p = player(s, pid);
  return variants.map((variantId) => {
    s.counters.part += 1;
    const part = { id: `part-${s.counters.part}`, variantId, type: s.config.partVariants[variantId].type };
    p.hand.push(part);
    return part.id;
  });
}
const giveScience = (s, pid, ...types) => { for (const type of types) player(s, pid).science.push({ id: `card-x${player(s, pid).science.length}-${type}`, type }); };
// Plays heuristic games with a card granted to a rotating seat: no invalid commands.
function playsLegally(card, games = 6) {
  for (let i = 0; i < games; i++) {
    const { summary } = runGame({ seed: `legal-${card}-${i}`, config: { grantedScience: { [`p${(i % 5) + 1}`]: [card] } }, policies: i % 2 ? 'heuristic' : ['heuristic', 'random'], maxRounds: 60, includeCommands: false });
    assert.equal(summary.invalidCommands, 0, `${card} game ${i}`);
  }
}

test('playtesting hooks: featured science starts in the market, granted science in a hand; objectives are unchanged', () => {
  const base = createGame({}, 'hooks');
  const s = createGame({ featuredScience: ['neurology'], grantedScience: { p2: ['medicine', 'anatomy'] } }, 'hooks');
  assert.deepEqual(s.objectives, base.objectives);
  assert.equal(s.market[0].type, 'neurology');
  assert.deepEqual(player(s, 'p2').science.map((c) => c.type).sort(), ['anatomy', 'medicine']);
  const all = [...s.deck, ...s.market, ...s.players.flatMap((p) => p.science)];
  assert.equal(all.length, base.deck.length + base.market.length);
  assert.ok(!s.deck.some((c) => c.type === 'medicine' || c.type === 'neurology'));
  assert.throws(() => createGame({ featuredScience: ['neurology', 'neurology'] }, 'x'), /not enough copies/);
  assert.throws(() => createGame({ grantedScience: { p9: ['anatomy'] } }, 'x'), /grantedScience/);
  assert.throws(() => createGame({ featuredScience: ['nope'] }, 'x'), /nope/);
  // A replay carries its hooks.
  assert.equal(serialize(replay(getReplayRecord(s))), serialize(s));
});

test('Resurrectionist Contacts: buying specimens draws one more part, published or held', () => {
  let s = createGame({}, 'contacts');
  const pid = s.activePlayerId;
  giveScience(s, pid, 'contacts');
  s = ok(s, { type: 'PLACE_MEEPLE', playerId: pid, workerId: `scientist-${pid}`, actionId: 'specimens' });
  assert.equal(s.pendingPick.parts.length, 4);
  s = ok(s, { type: 'PICK_PART', playerId: pid, partId: s.pendingPick.parts[0].id });
  assert.equal(player(s, pid).hand.length, 1);
  assert.equal(s.partsDiscard.length, 3);
  const other = s.activePlayerId;
  s = ok(s, { type: 'PLACE_MEEPLE', playerId: other, workerId: `scientist-${other}`, actionId: 'specimens' });
  assert.equal(s.pendingPick.parts.length, 3, 'only the holder draws more');
  playsLegally('contacts');
});

test('Loyal Retainers: its holder may employ a fourth Igor; print-and-play has a tile for it', () => {
  let s = createGame({ startingMoney: 20 }, 'retainers');
  const pid = s.activePlayerId;
  const p = player(s, pid);
  const hire = (st, w) => ok(st, { type: 'PLACE_MEEPLE', playerId: pid, workerId: w, actionId: 'hire' });
  const turn = (st) => passAllUntil(st, (x) => x.activePlayerId === pid);
  s = hire(s, `scientist-${pid}`);
  s = turn(s); s = hire(s, `igor-${pid}-1`);
  assert.equal(getPublicView(s).players.find((x) => x.id === pid).nextIgorCost, null);
  s = turn(s);
  assert.equal(dispatch(s, { type: 'PLACE_MEEPLE', playerId: pid, workerId: `igor-${pid}-2`, actionId: 'hire' }).error.code, 'MAX_IGORS');
  giveScience(s, pid, 'retainers');
  assert.equal(getPublicView(s).players.find((x) => x.id === pid).maxIgors, 4);
  s = hire(s, `igor-${pid}-2`);
  assert.equal(Object.values(s.workers).filter((w) => w.ownerId === pid && w.kind === 'igor').length, 4);
  assert.ok(p);
  playsLegally('retainers');
});

test('Willing Subject unlocks Sacrifice an Igor: Igors only; the Igor is destroyed, 4 parts drawn, no suspicion; it may be rehired', () => {
  const night = (cfg) => passAllUntil(createGame({ startingMoney: 20, ...cfg }, 'sacrifice'), (x) => x.phase === 'night');
  const pid = night({}).activePlayerId;
  const igor = `igor-${pid}-1`;
  const place = (st, w) => dispatch(st, { type: 'PLACE_MEEPLE', playerId: pid, workerId: w, actionId: 'sacrifice' });
  assert.equal(place(night({}), igor).error.code, 'NOT_UNLOCKED');
  assert.ok(!enumerateLegalCommands(night({}), pid).some((c) => c.actionId === 'sacrifice'));
  let s = night({ grantedScience: { [pid]: ['subject'] } });
  assert.equal(s.activePlayerId, pid);
  assert.equal(place(s, `scientist-${pid}`).error.code, 'SCIENTIST_NOT_PERMITTED');
  s = ok(s, { type: 'PLACE_MEEPLE', playerId: pid, workerId: igor, actionId: 'sacrifice' });
  assert.equal(player(s, pid).hand.length, 4);
  assert.equal(s.suspicion, 0);
  assert.ok(s.workers[igor].destroyed);
  const view = getPublicView(s);
  assert.ok(!view.players.find((x) => x.id === pid).workers.some((w) => w.id === igor));
  assert.deepEqual(view.occupancy.night.sacrifice, [igor]);
  assert.ok(s.events.some((e) => e.type === 'WORKER_DESTROYED' && e.workerId === igor));
  // Next day the Igor is gone and may be replaced, under a fresh ID.
  s = passAllUntil(s, (x) => x.phase === 'day' && x.activePlayerId === pid);
  assert.ok(!s.workers[igor].active);
  s = ok(s, { type: 'PLACE_MEEPLE', playerId: pid, workerId: `scientist-${pid}`, actionId: 'hire' });
  assert.ok(s.workers[`igor-${pid}-2`] && !s.workers[`igor-${pid}-2`].destroyed);
  assert.equal(serialize(replay(getReplayRecord(s))), serialize(s));
  assert.ok(deserialize(serialize(s)));
  playsLegally('subject');
});

test('Purloined Letters unlocks Steal letters: see one other objective privately, suspicion +1, never the same player twice', () => {
  const night = (cfg) => passAllUntil(createGame(cfg, 'letters'), (x) => x.phase === 'night');
  const pid = night({}).activePlayerId;
  const sci = `scientist-${pid}`;
  assert.equal(dispatch(night({}), { type: 'PLACE_MEEPLE', playerId: pid, workerId: sci, actionId: 'letters', choices: { targetPlayerId: 'p1' } }).error.code, 'NOT_UNLOCKED');
  let s = night({ grantedScience: { [pid]: ['purloined'] } });
  const target = s.players.find((p) => p.id !== pid).id;
  assert.equal(dispatch(s, { type: 'PLACE_MEEPLE', playerId: pid, workerId: sci, actionId: 'letters', choices: { targetPlayerId: pid } }).error.code, 'INVALID_TARGET');
  s = ok(s, { type: 'PLACE_MEEPLE', playerId: pid, workerId: sci, actionId: 'letters', choices: { targetPlayerId: target } });
  assert.equal(s.suspicion, 1);
  assert.deepEqual(getPlayerView(s, pid).private.knownObjectives, { [target]: s.objectives[target] });
  // Nobody else learns it: not the target, not the public log.
  for (const other of s.players.filter((p) => p.id !== pid)) {
    const v = getPlayerView(s, other.id);
    assert.deepEqual(v.private.knownObjectives, {});
    assert.ok(!v.events.some((e) => e.type === 'OBJECTIVE_SEEN'));
  }
  const pub = getPublicView(s);
  assert.ok(pub.events.some((e) => e.type === 'LETTERS_STOLEN' && e.targetId === target));
  assert.ok(!JSON.stringify(pub).includes('OBJECTIVE_SEEN'));
  // The same target can't be chosen again.
  s = passAllUntil(s, (x) => x.phase === 'night' && x.round === 2 && x.activePlayerId === pid);
  assert.equal(dispatch(s, { type: 'PLACE_MEEPLE', playerId: pid, workerId: sci, actionId: 'letters', choices: { targetPlayerId: target } }).error.code, 'INVALID_TARGET');
  assert.ok(!enumerateLegalCommands(s, pid).some((c) => c.actionId === 'letters' && c.choices.targetPlayerId === target));
  assert.ok(enumerateLegalCommands(s, pid).some((c) => c.actionId === 'letters'));
  assert.equal(serialize(replay(getReplayRecord(s))), serialize(s));
  playsLegally('purloined');
});

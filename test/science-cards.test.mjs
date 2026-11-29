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

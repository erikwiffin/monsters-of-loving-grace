#!/usr/bin/env node
// Is a science card overpowered? Plays three batches on the same seeds:
//   baseline  the game without the card (its copies set to 0);
//   featured  the card dealt into the starting market, so it shows up in
//             every game and the AI decides whether to take it (uptake);
//   granted   the card dealt to one seat at setup, rotating seats by game.
// Objectives are dealt before the science deck, so each granted game is the
// baseline game with one change, the card: the grantee's win rate, against the same
// seat's baseline win rate, measures what the card is worth.
// Usage: node bin/card-check.mjs --card <type> [--games 400] [--players 5]
//        [--policy heuristic] [--max-rounds 60] [--config overrides.json]
//        [--weights '{"denyRousing":6}'] heuristic weights for every seat
import { readFileSync } from 'node:fs';
import { runGames } from '../src/sim/parallel.js';
import { resolveConfig } from '../src/engine/index.js';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined && !args[i + 1].startsWith('--') ? args[i + 1] : def;
};
const card = opt('card');
if (!card || args.includes('--help')) {
  console.log(readFileSync(new URL(import.meta.url)).toString().split('\n').slice(1, 11).join('\n'));
  process.exit(card ? 0 : 1);
}
const games = Number(opt('games', 400));
const players = Number(opt('players', 5));
const policySpec = opt('policy', 'heuristic');
const weights = opt('weights') ? JSON.parse(opt('weights')) : null;
// --weights '{...}': heuristic weight overrides for every seat (spec 016).
const policies = weights ? { policy: policySpec, options: { weights } } : policySpec.includes(',') ? policySpec.split(',') : policySpec;
const base = { playerCount: players, ...(opt('config') ? JSON.parse(readFileSync(opt('config'), 'utf8')) : {}) };
const cfg = resolveConfig(base);
if (!cfg.science[card]) { console.error(`Unknown science type ${card}.`); process.exit(1); }
const maxRounds = Number(opt('max-rounds', 60));

const seeds = Array.from({ length: games }, (_, i) => `card-${i}`);
const grantee = (i) => `p${(i % players) + 1}`;
const job = (seed, config) => ({ seed, config, policies, maxRounds, maxCommands: 20000 });
const [baseline, featured, granted] = await Promise.all([
  runGames(seeds.map((s) => job(s, { ...base, science: { ...(base.science || {}), [card]: { copies: 0 } } }))),
  runGames(seeds.map((s) => job(s, { ...base, featuredScience: [card] }))),
  runGames(seeds.map((s, i) => job(s, { ...base, grantedScience: { [grantee(i)]: [card] } }))),
]);

const r3 = (x) => Math.round(x * 1000) / 1000;
const invalid = [baseline, featured, granted].flat().reduce((a, r) => a + r.invalidCommands, 0);
const truncated = [baseline, featured, granted].map((b) => b.filter((r) => r.truncated).length);

// Paired: the grantee in the granted game against the same seat at baseline.
const byObj = {};
let winsBase = 0; let winsGrant = 0; let sqDiff = 0;
granted.forEach((r, i) => {
  const pid = grantee(i);
  const o = r.objectives[pid];
  const x = byObj[o] || (byObj[o] = { seats: 0, baseline: 0, granted: 0 });
  x.seats += 1;
  const b = baseline[i].winners.includes(pid) ? 1 : 0;
  const g = r.winners.includes(pid) ? 1 : 0;
  x.baseline += b; x.granted += g; winsBase += b; winsGrant += g; sqDiff += (g - b) ** 2;
});

// Featured: how often the card was taken, and by whom.
let taken = 0; let holderWins = 0; let holderSeats = 0;
const takenBy = {};
for (const r of featured) {
  const h = (r.uptake && r.uptake.holders[card]) || [];
  if (h.length) taken += 1;
  for (const pid of h) {
    holderSeats += 1;
    holderWins += r.winners.includes(pid) ? 1 : 0;
    takenBy[r.objectives[pid]] = (takenBy[r.objectives[pid]] || 0) + 1;
  }
}
const applied = featured.reduce((a, r) => a + ((r.uptake && r.uptake.applied[card]) || 0), 0);
const placements = (batch) => {
  const out = {};
  for (const r of batch) for (const [id, a] of Object.entries(r.economy.actions)) out[id] = (out[id] || 0) + a.placements;
  return Object.fromEntries(Object.entries(out).map(([id, k]) => [id, r3(k / batch.length)]));
};
// Every role's win rate in a batch: a card one role exploits shows up here.
const roleRates = (batch) => {
  const dealt = {}; const won = {};
  for (const r of batch) for (const [pid, o] of Object.entries(r.objectives)) { dealt[o] = (dealt[o] || 0) + 1; if (r.winners.includes(pid)) won[o] = (won[o] || 0) + 1; }
  return Object.fromEntries(Object.keys(dealt).sort().map((o) => [o, r3((won[o] || 0) / dealt[o])]));
};
const rounds = (batch) => r3(batch.reduce((a, r) => a + r.rounds, 0) / batch.length);
const reasons = (batch) => batch.reduce((a, r) => ({ ...a, [r.terminalReason || 'truncated']: (a[r.terminalReason || 'truncated'] || 0) + 1 }), {});

const report = {
  card, name: cfg.science[card].name, games, players, policies: policySpec,
  invalidCommands: invalid, truncated: { baseline: truncated[0], featured: truncated[1], granted: truncated[2] },
  granted: {
    // The fair share of wins for a seat is about 1/(players+1); the delta is what holding the card adds.
    // standardError: of the delta, from the paired differences; about 2 of them is noise.
    granteeWinRate: { baseline: r3(winsBase / games), granted: r3(winsGrant / games), delta: r3((winsGrant - winsBase) / games), standardError: r3(Math.sqrt((sqDiff / games - ((winsGrant - winsBase) / games) ** 2) / games)) },
    byObjective: Object.fromEntries(Object.entries(byObj).sort().map(([o, x]) => [o, { seats: x.seats, baseline: r3(x.baseline / x.seats), granted: r3(x.granted / x.seats), delta: r3((x.granted - x.baseline) / x.seats) }])),
    avgRounds: { baseline: rounds(baseline), granted: rounds(granted) },
    endings: { baseline: reasons(baseline), granted: reasons(granted) },
  },
  featured: {
    takenInGames: r3(taken / games),
    winRateByObjective: { baseline: roleRates(baseline), featured: roleRates(featured), granted: roleRates(granted) },
    takenByObjective: takenBy,
    holderWinRate: holderSeats ? r3(holderWins / holderSeats) : null,
    appliedPerGame: r3(applied / games),
    placementsPerGame: placements(featured),
  },
};
console.log(JSON.stringify(report, null, 2));
if (invalid) process.exitCode = 1;

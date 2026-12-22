// Replaceable decision policies for headless playtests.
// A policy is any object with decide({ playerId, view, legal }) -> command.
// `view` is the engine's filtered player observation; `legal` is the
// expanded list of legal commands. Policies never see authoritative state.
// Policies may be async (return a Promise) — the async runner awaits them.

import { seedState, randInt, nextUint32 } from '../engine/rng.js';
import { scienceWorth, publishWorth, deckMix } from './effect-values.js';
import { planBody, bodyOdds, scienceStats, partMix, expectedMax, chanceAtLeast } from './body-plan.js';

function makeRandom(seed) {
  const st = seedState(seed);
  return {
    int: (n) => randInt(st, n),
    float: () => nextUint32(st) / 0x100000000,
  };
}

/** Uniformly random legal command; passes only occasionally. */
export function randomPolicy(seed = 'random') {
  const r = makeRandom(seed);
  return {
    name: 'random',
    // Random play is not meant to be realistic, so runners don't stop it for hoarding.
    realistic: false,
    decide({ legal }) {
      const nonPass = legal.filter((c) => c.type !== 'PASS_TURN');
      if (nonPass.length && r.float() > 0.1) return nonPass[r.int(nonPass.length)];
      return legal[r.int(legal.length)];
    },
  };
}

const EXPECTED_ROUNDS = 9; // rough game length, for valuing a new worker

// Styles shift how much risk a heuristic player accepts (spec 016): suspicion
// costs more for a cautious player and less for a bold one, and their
// resurrection thresholds move the same way.
const STYLES = {
  standard: { suspicionCost: 1, attemptBar: 1 },
  cautious: { suspicionCost: 1.6, attemptBar: 1.4 },
  bold: { suspicionCost: 0.6, attemptBar: 0.7 },
};

/**
 * The heuristic's tunable numbers. Each is a price in money or a multiplier
 * on one, so the policy still values actions from the configuration's numbers
 * (spec 016).
 */
export const DEFAULT_WEIGHTS = {
  // Low: every role did better shying from suspicion far less, and still does
  // without vespers (0.25 beat 0.5–4); the mob stake keeps it off the last step.
  suspicionCost: 0.25, // multiplies the price of a point of suspicion
  dangerScale: 1, // multiplies the price of suspicion when paying it down near the mob
  suspicionCurve: 8, // how steeply that price rises as the mob nears
  suspicionPace: 4, // how much fast-rising suspicion adds to it
  mobStake: 40, // what the mob forming is worth
  moneyScale: 1, // multiplies what money is worth
  spendFactor: 0.6, // share of a price felt when paying it
  bodyScale: 1, // multiplies what a better body is worth
  missingPart: 5, // a part the full set still lacks
  vitalityPoint: 1.2, // a point of Vitality still short of the threshold
  stablePoint: 14, // a body's stable chance, from 0 to 1, in money
  spareFloor: 0.4, // least a part is worth: it can be sold or experimented
  transmuteScale: 1, // multiplies what swapping parts by transmutation is worth
  scienceScale: 1, // multiplies science wants
  dynamicScience: 0, // 1: value Vitality and Humanity cards by what they do for my own body
  projectShare: 0, // share of a body's stable chance counted before it is a full set
  controlScale: 1, // multiplies what control science is worth to non-Unleashers
  vitalityScience: 1, // multiplies what Vitality cards are worth
  humanityScience: 1, // multiplies what Humanity cards are worth
  denyScale: 0, // what keeping a market card from rivals is worth, per unit of its harm
  // A new Igor, per round of medicine it can work. High, as each Igor is also
  // a roll on watch: early hiring gained for every role that builds a body.
  hireValue: 1.5,
  expectedRounds: EXPECTED_ROUNDS,
  igorReserve: 0.8, // share of tonight's job a day Igor gives up
  // Without vespers, charity is the only real relief, so the table pays
  // suspicion down earlier and harder (field search, experiments/README.md).
  charityScale: 3, // multiplies the value of suspicion paid down
  dangerMargin: 4, // steps of suspicion, beyond a round's rise, at which paying it down begins
  // What an Igor in the watch is worth when a rival (or I) may prepare
  // tonight (whole-role best responses, experiments/README.md).
  garrisonValue: 4.5,
  mobWatchValue: 12, // weighted by the chance this defender makes the difference
  burstValue: 6, // Inquisitor: build a reserve, then spend it in one night
  // The Unleasher filling a garrison slot so rivals can't: a best response
  // found its Igor worth more elsewhere (experiments/README.md).
  blockGarrison: -1,
  // Each slot taken, by the Unleasher with a likely monster or the Inquisitor
  // within sealReach of the mob, so that nobody can roll against the win.
  sealWatch: 0,
  sealReach: 2,
  blockCharity: 1.2, // the Inquisitor taking the last charity slot, per point of suspicion it keeps rivals from paying down
  prepareValue: 12,
  attemptMinStable: 0.2, // least stable chance for an attempt...
  attemptLate: 0.1, // ...from round 12
  unleashFactor: 1.5, // stable odds must beat this many times the unleash odds
  visionaryJoin: 0.05, // the Visionary joins tonight when a rival this likely to stabilize has prepared
  visionaryRisk: 0.02, // how much the Visionary weighs an unleashing against a joint win
  visionaryHold: 1, // 1: a Visionary waiting to join never passes the night
  // A Visionary with a body worth joining keeps its Igors home by day, so at
  // night it has turns to spend while rivals commit first (experiments/README.md).
  visionaryStall: 4, // reserve on each day Igor placement
  visionaryStallMin: 0.1, // least stable chance of a body worth waiting with
  unleasherMaxStable: 0.05, // most stable chance the Unleasher accepts when its monster would likely be subdued
  publishScale: 1, // multiplies what publishing a card is worth (effect-values.js PUBLISH_PRICE)
  publishWant: 0, // share of that worth added to gaining the card
  publishPrice: null, // per-quantity overrides of this role's PUBLISH_PRICE
  // Seeing a rival's objective, per unseen rival who could be the Unleasher:
  // the heuristic then counts on no help from a known Unleasher in a control chain.
  lettersValue: 0.5,
  // Multiplies what an Igor is worth when weighing its sacrifice.
  sacrificeIgorScale: 1,
  // Keeping from rivals a card that unlocks a space raising suspicion: per
  // point it raises. Any rival may be the Inquisitor, who uses it at will.
  denyRousing: 8, // 8 brought the Inquisitor with Purloined Letters in the market from 0.51 to 0.28 (0.25 without the card)
};

// With the Inquisitor saving workers for night, both builders prioritize
// staffing the watch and improving Control and Humanity (experiments/garrison-mob.md).
const BUILDER_WEIGHTS = { garrisonValue: 10, controlScale: 2, humanityScience: 1.5 };

/**
 * Per-objective defaults over DEFAULT_WEIGHTS, for roles whose best weights
 * measurably beat the defaults when every seat of that role plays them
 * (experiments/README.md).
 */
export const OBJECTIVE_WEIGHTS = {
  // With every seat of the role playing it, paying suspicion down less
  // eagerly won 5 points more for Prometheus and 13 for the Unleasher
  // (control threshold 14, vespers capped). After transmutation replaced
  // vespers, the Unleasher gained most by leaving charity to the others: it
  // waits for the mob's last steps and pays down only what it must.
  // Retuned after the market stopped refilling and each Igor on watch got its
  // own roll (experiments/README.md, "Retuning for one roll per Igor").
  prometheus: { ...BUILDER_WEIGHTS, dangerScale: 0.5, dynamicScience: 1, igorReserve: 0.4 },
  visionary: { ...BUILDER_WEIGHTS, dangerScale: 0.25, missingPart: 9 },
  unleasher: {
    dangerScale: 0.5, dangerMargin: 0, charityScale: 0.5, suspicionCost: 0.05, sealWatch: 12, unleasherMaxStable: 0.2,
    missingPart: 9, vitalityPoint: 1.8, stablePoint: 19, prepareValue: 14.5,
  },
  inquisitor: { sealWatch: 12, sealReach: 4 },
};

/**
 * Per-player-count overrides over OBJECTIVE_WEIGHTS, keyed by player count
 * and then objective. With three players the mob is half of Prometheus's
 * problem, so pricing it at the standard rate and paying it down two steps
 * earlier brought the 3p Inquisitor from 0.65 to 0.30 (fair 0.25) and
 * Prometheus from 0.22 to 0.30; the Unleasher is left alone, as paying
 * down only fed Prometheus.
 */
export const PLAYER_COUNT_WEIGHTS = {
  3: { prometheus: { dangerScale: 1, dangerMargin: 6, dynamicScience: 0 } },
};

/** The default weights for an objective at a player count. */
export function objectiveWeights(objective, playerCount) {
  return { ...DEFAULT_WEIGHTS, ...(OBJECTIVE_WEIGHTS[objective] || {}), ...((PLAYER_COUNT_WEIGHTS[playerCount] || {})[objective] || {}) };
}

/**
 * A greedy strategy that prices every option in money, using only its view,
 * the configuration's numbers and exact odds. Because values come from the
 * config, it adapts when a sweep changes costs, gains or suspicion.
 */
export function heuristicPolicy(seed = 'heuristic', { noise = 0.75, style = 'standard', igorBias = null, weights = {}, margin = 0, explain = null } = {}) {
  const r = makeRandom(seed);
  const st = STYLES[style] || STYLES.standard;
  let W = { ...DEFAULT_WEIGHTS, ...weights };
  // Why the bot chose: every option with its score, broken into parts.
  const report = (kind, options, chosen) => {
    if (explain) explain({ kind, options, chosen });
    return chosen;
  };
  return {
    name: style === 'standard' ? 'heuristic' : style,
    decide({ view, legal }) {
      const me = view.players.find((p) => p.id === view.viewerId);
      const objective = view.private.objective;
      const cfg = view.config;
      W = { ...objectiveWeights(objective, view.players.length), ...weights };
      const wantsSuspicion = objective === 'inquisitor';
      const wantsMonster = objective === 'unleasher';
      // Rivals' objectives seen with Steal letters.
      const known = view.private.knownObjectives || {};
      const rivals = view.players.filter((p) => p.id !== me.id);
      const T = cfg.resurrection.thresholds.vitality;

      // Science: what each type is worth to this objective.
      // Published science applies to every player, this one included (spec 023).
      const myCards = [...me.science, ...(view.published || [])];
      const mySci = scienceStats(cfg, myCards);
      const bonus = (kind) => mySci.kinds[kind] || 0;

      // The body: what a hand is worth, in money. A full set at the threshold
      // is worth most; its stable chance (or, for the Unleasher, its monster
      // chance) adds to that. The Inquisitor builds nothing.
      const sign = wantsMonster ? -1 : 1;
      const H = cfg.resurrection.thresholds.humanity;
      const handValue = (hand, sci = mySci) => {
        if (wantsSuspicion) return 0;
        const plan = planBody(cfg, hand, sci, { sign });
        const short = Math.max(0, T - plan.vitality);
        let v = -W.missingPart * plan.missing - W.vitalityPoint * short;
        // The stable chance of the planned body; without a full set yet, of
        // the base die and science alone, discounted.
        const p = plan.missing ? W.projectShare * chanceAtLeast([{ op: 'die', die: cfg.resurrection.baseDie, sign: 1 }, ...sci.humanity], H) : plan.pStable;
        v += wantsMonster ? W.stablePoint * (1 - p) * 0.6 : W.stablePoint * p;
        return v * W.bodyScale;
      };
      const baseHand = handValue(me.hand);

      // Science: what each type is worth to this objective. Vitality and
      // Humanity cards are worth what they do for this player's own body;
      // the rest come from the shared effect table.
      const want = {};
      for (const t of Object.keys(cfg.science)) {
        const def = cfg.science[t];
        const own = def.effects.every((e) => e.kind === 'resurrection');
        if (own && W.dynamicScience && !wantsSuspicion) {
          want[t] = (handValue(me.hand, scienceStats(cfg, [...myCards, { type: t }])) - baseHand) * W.scienceScale;
        } else {
          const ctl = def.effects.some((e) => e.kind === 'control') && !wantsMonster ? W.controlScale : 1;
          const kindScale = { vitality: W.vitalityScience, humanity: W.humanityScience }[def.kind] ?? 1;
          want[t] = scienceWorth(cfg, t, objective).want * W.scienceScale * ctl * kindScale;
        }
      }
      // Taking a card from the market also keeps it from rivals: worth what
      // that card would cost this player in a rival's hands.
      const deny = {};
      // Suspicion a card's unlocked spaces raise per use.
      const rousing = (t) => cfg.science[t].effects.filter((e) => e.kind === 'unlockAction').reduce((a, e) => a + ((cfg.actions[e.action] || {}).suspicion || 0), 0);
      for (const t of Object.keys(cfg.science)) deny[t] = Math.max(0, scienceWorth(cfg, t, objective).harm) * W.denyScale + (wantsSuspicion ? 0 : rousing(t) * W.denyRousing);
      // Publishing: what every rival gaining each card is worth to this role.
      const pubValue = (t) => publishWorth(cfg, t, objective, W.publishPrice) * W.publishScale;
      // A card worth publishing is also worth gaining, to give it to the table.
      const publishable = (t) => cfg.publishScience === true || (Array.isArray(cfg.publishScience) && cfg.publishScience.includes(cfg.science[t].kind));
      const publishBonus = (t) => (publishable(t) ? Math.max(0, pubValue(t)) * W.publishWant : 0);
      const mix = deckMix(view);
      const randomCardValue = mix.reduce((a, x) => a + x.weight * ((want[x.type] || 0) + publishBonus(x.type)), 0);
      const spare = W.spareFloor;
      // What adding parts to the hand is worth (at least what they sell for).
      const gainValue = (parts) => Math.max(spare * parts.length, handValue([...me.hand, ...parts]) - baseHand);
      // What losing parts from the hand costs.
      const lossValue = (ids) => Math.max(spare * ids.length * 0.5, baseHand - handValue(me.hand.filter((x) => !ids.includes(x.id))));
      // Expected value of one random part, by the deck's catalogue.
      const pmix = partMix(cfg);
      let partValues = null;
      const variantValues = () => (partValues ??= pmix.map(({ variantId, weight }) => ({ value: gainValue([{ id: `probe-${variantId}`, variantId, type: cfg.partVariants[variantId].type }]), weight })));
      const randomPartValue = () => (wantsSuspicion ? spare : variantValues().reduce((a, x) => a + x.value * x.weight, 0));
      // Transmutation: the chosen parts go, as many random ones arrive. Worth
      // what the draws add, less what the discarded parts were worth to the
      // hand. The Inquisitor builds nothing.
      const transmuteCache = new Map();
      const transmuteValue = (ids) => {
        const key = ids.map((id) => me.hand.find((x) => x.id === id).variantId).sort().join();
        if (!transmuteCache.has(key)) transmuteCache.set(key, wantsSuspicion ? 0 : W.transmuteScale * (cfg.actions.transmute.draw * randomPartValue() - lossValue(ids)));
        return transmuteCache.get(key);
      };
      // The best single transmutation this hand allows, for planning the night.
      const bestTransmute = () => {
        const def = cfg.actions.transmute;
        if (!def || me.hand.length < def.parts || def.parts !== 1) return 0;
        const seen = new Set();
        let best = -Infinity;
        for (const x of me.hand) if (!seen.has(x.variantId)) { seen.add(x.variantId); best = Math.max(best, transmuteValue([x.id])); }
        return best;
      };

      if (view.mob && !view.reroll) {
        const chosen = legal.find((c) => c.attempt === !wantsSuspicion);
        return report('mob', legal.map((command) => ({ command, score: command === chosen ? 1 : 0 })), chosen);
      }
      if (view.pendingPublish && !view.mob) {
        const typeOf = (id) => me.science.find((c) => c.id === id).type;
        const value = (c) => c.cardIds.reduce((a, id) => a + pubValue(typeOf(id)), 0);
        let best = legal[0];
        for (const c of legal) if (value(c) > value(best)) best = c;
        return report('publish', legal.map((c) => ({ command: c, score: value(c), parts: { publish: value(c) } })), best);
      }
      if (view.pendingPick) {
        // Keep the drawn part worth most to this hand.
        const value = (c) => gainValue([view.pendingPick.parts.find((x) => x.id === c.partId)]);
        let best = legal[0];
        for (const c of legal) if (value(c) > value(best)) best = c;
        return report('pick', legal.map((c) => ({ command: c, score: value(c), parts: { gain: value(c) } })), best);
      }
      if (view.reroll) {
        // A failed roll (spec 025): reroll the dice that give the best chance
        // of success, keeping the rest; an Unleasher wanting a monster keeps all.
        const k = view.reroll;
        const fixed = k.fixed.reduce((a, f) => a + f.amount, 0);
        const chance = (c) => {
          const kept = k.dice.reduce((a, d, i) => a + (c.dice.includes(i) ? 0 : d.value), fixed);
          return chanceAtLeast(c.dice.map((i) => ({ op: 'die', die: k.dice[i].die, sign: k.dice[i].sign })), k.threshold - kept);
        };
        const want = k.purpose === 'humanity' && wantsMonster ? -1 : 1;
        let best = legal[0];
        for (const c of legal) if (want * chance(c) > want * chance(best)) best = c;
        return report('reroll', legal.map((c) => ({ command: c, score: chance(c), parts: { chance: chance(c) } })), best);
      }
      if (view.phase === 'resolution' && view.control) {
        // A monster is loose in the control chain (spec 025). A failed try costs
        // nothing; a success adds a little suspicion; a decline adds more.
        const k = view.control;
        const declineBringsMob = view.suspicion + cfg.control.declineSuspicion >= view.suspicionMax;
        let doSubdue;
        if (wantsMonster) doSubdue = false;
        else if (wantsSuspicion) {
          // An unleashing loses for the Inquisitor. It declines (adding suspicion)
          // only if another player able to subdue, not the creator, comes after
          // it, and never if declining would bring the mob (which frees the monster).
          // A rival known to be the Unleasher won't subdue it.
          const otherHunter = k.upcoming.some((pid) => pid !== k.creatorId && known[pid] !== 'unleasher');
          doSubdue = !otherHunter || declineBringsMob;
        } else doSubdue = true;
        const chosen = legal.find((c) => c.subdue === doSubdue) || legal[0];
        return report('control', legal.map((c) => ({ command: c, score: c.subdue === doSubdue ? 1 : 0, parts: { rule: `${objective}: ${doSubdue ? 'subdue' : 'decline'}` } })), chosen);
      }

      const susp = view.suspicion / view.suspicionMax;
      // Suspicion added over the last full round: how fast the mob is coming.
      const recentRise = (view.suspicionHistory || []).filter((h) => h.round >= view.round - 1 && h.delta > 0).reduce((x, h) => x + h.delta, 0);
      const pace = Math.min(1, recentRise / view.suspicionMax);
      // The price of one point of suspicion: rises steeply as the mob nears.
      // Suspicion is the Inquisitor's only route to victory, so it buys it eagerly.
      // Estimate the chance a mob will get through. Never use secret roles.
      const breakthrough = view.players.reduce((p, defender) => {
        if (!defender.garrisoned || known[defender.id] === 'inquisitor' || (wantsSuspicion && defender.id === me.id)) return p;
        return p * (1 - defender.controlChance) ** defender.garrisonSize; // one roll per Igor
      }, 1);
      const suspicionPrice = wantsSuspicion ? -4 : breakthrough * st.suspicionCost * W.suspicionCost * (1 + W.suspicionCurve * susp * susp + W.suspicionPace * pace);
      // Paying suspicion down near the mob is priced apart from taking risks:
      // a player may take risks freely and still defend against the mob.
      const dangerPrice = st.suspicionCost * W.dangerScale * (1 + W.suspicionCurve * susp * susp + W.suspicionPace * pace);
      // Suspicion is shared: paying it down helps every rival as much as the
      // payer, so non-Inquisitors only buy it back when the mob is close.
      const dangerLine = view.suspicionMax - Math.max(2, recentRise) - W.dangerMargin - (st.suspicionCost > 1 ? 1 : 0);
      const excess = Math.max(0, view.suspicion - dangerLine);
      // An action's suspicion cost: its flat rise at the current price, plus the mob if it brings it.
      const riskCost = (def) => {
        const add = (def && def.suspicion) || 0;
        if (!add) return 0;
        const mob = view.suspicion + add >= view.suspicionMax ? 1 : 0;
        return add * suspicionPrice + (wantsSuspicion ? -1 : 1) * W.mobStake * mob * breakthrough;
      };

      // Money matters less the more of it a player already holds.
      let moneyValue = W.moneyScale * (me.money < 4 ? 1.5 : me.money < 10 ? 1 : me.money < 20 ? 0.5 : 0.2);
      if (wantsSuspicion) {
        const canHire = cfg.actions.hire && me.workers.filter((w) => w.kind === 'igor').length < (me.maxIgors ?? cfg.maxIgors);
        moneyValue = canHire && me.money < cfg.actions.hire.cost ? 0.8 : 0.3;
      }
      const igorCount = me.workers.filter((w) => w.kind === 'igor').length;
      const canHireMore = !!cfg.actions.hire && igorCount < (me.maxIgors ?? cfg.maxIgors);
      const wantedCards = (view.market || []).filter((k) => (want[k.type] || 0) > 0.5).length;
      const plan = wantsSuspicion ? null : planBody(cfg, me.hand, mySci, { sign });
      const partsWanted = plan ? Math.min(3, plan.missing + (plan.ok ? 0 : 1)) : 0;
      // Money is worth what the bot expects to spend soon. Beyond that,
      // earning more is pointless, and a realistic player stops.
      const plannedSpend = (canHireMore ? cfg.actions.hire.cost : 0)
        + (cfg.actions.research ? Math.min(wantedCards, 2) * cfg.actions.research.cost : 0)
        + (cfg.actions.specimens ? partsWanted * cfg.actions.specimens.cost : 0)
        + (cfg.actions.charity && excess > 0 && !wantsSuspicion ? cfg.actions.charity.cost : 0);
      const surplus = me.money - plannedSpend;
      if (surplus >= 0) moneyValue = surplus < 4 ? Math.min(moneyValue, 0.3) : 0.02;
      const moneyIdle = surplus >= 4;

      // Resurrection: chance that a monster of mine is never subdued. Each
      // player able to try (garrisoned, or me with Neural Conditioning) might.
      // A rival known to be the Unleasher never subdues (Steal letters).
      const canTry = (p) => (p.garrisoned || (p.id === me.id && p.subdueOwn)) && known[p.id] !== 'unleasher';
      const pUnleashed = () => {
        let escape = 1;
        for (const p of view.players) if (canTry(p)) escape *= (1 - (p.id === me.id && wantsMonster ? 0 : 0.8) * p.controlChance) ** (p.garrisonSize + (p.id === me.id && p.subdueOwn ? 1 : 0)); // one roll per Igor, plus Neural Conditioning
        return escape;
      };
      const preparedRivals = rivals.filter((p) => (view.prepared || []).includes(p.id));
      const pRivalStable = 1 - preparedRivals.reduce((a, p) => a * (1 - (p.resurrectionOdds ? p.resurrectionOdds.pStable : 0)), 1);
      // Rivals with a body they could still prepare tonight.
      const rivalsCouldPrepare = rivals.filter((p) => (p.bestVitality ?? -Infinity) >= T && !p.passed && !(view.prepared || []).includes(p.id)
        && p.workers.some((w) => w.kind === 'scientist' && w.availableNow)).length;
      // The parts deck is finite: when few parts are left to draw, waiting for
      // a better body may mean waiting for ever.
      const partsLeft = (view.partsDeckCount ?? 0) + ((view.partsDiscard || []).length);
      const scarce = partsLeft < 12;
      const shouldAttempt = (odds) => {
        if (!odds) return false;
        const late = view.round >= 12 || scarce;
        const pMonster = 1 - odds.pStable;
        const pUnleash = pMonster * pUnleashed();
        const safeEnough = odds.pStable >= st.attemptBar * Math.max(late ? W.attemptLate : W.attemptMinStable, W.unleashFactor * pUnleash);
        if (objective === 'prometheus') return safeEnough;
        if (objective === 'visionary') {
          // If a rival stabilizes alone, the Visionary loses anyway, so join any
          // promising attempt even with poor odds.
          if (pRivalStable >= W.visionaryJoin) return odds.pStable >= 0.03 && odds.pStable * pRivalStable >= W.visionaryRisk * pUnleash * (1 - pRivalStable);
          return false;
        }
        if (wantsMonster) {
          const pEscape = pUnleashed();
          return pEscape >= 0.5 ? pMonster * pEscape > odds.pStable : pMonster > odds.pStable * 4 && odds.pStable <= W.unleasherMaxStable;
        }
        return false; // the Inquisitor never resurrects
      };
      const myBestOdds = plan && plan.ok ? { pStable: plan.pStable } : null;
      const visionaryWaiting = objective === 'visionary' && view.phase === 'night' && plan && plan.ok
        && preparedRivals.length === 0 && rivalsCouldPrepare > 0;
      const igorFree = me.workers.some((w) => w.kind === 'igor' && w.availableNow);
      // Rivals close to a body worth preparing: worth a garrison.
      const rivalsNearlyReady = rivals.filter((p) => (p.bestVitality ?? -Infinity) >= T - 3).length;
      const iMayAttempt = !!(plan && plan.vitality >= T - 3) && !wantsSuspicion;

      // An Igor used by day can't act tonight, so a day placement costs what
      // that Igor would have earned at night.
      const freeIgors = me.workers.filter((w) => w.kind === 'igor' && w.availableNow).length;
      // Stock up for a night with one grave robbery and a sale or experiment
      // per Igor. Once in striking distance, spend even the last pair of parts.
      const pairCost = cfg.actions.experiment?.parts ?? cfg.actions.sell?.parts ?? 2;
      const reserveParts = pairCost * igorCount;
      const inReach = view.suspicionMax - view.suspicion <= 1 + igorCount;
      const burst = wantsSuspicion && (inReach || rivalsNearlyReady || me.hand.length >= reserveParts);
      const capOf = (id) => { const c = (view.capacities || {})[id]; return c == null ? 3 : c; };
      // What an Igor still earns: medicine over the rounds likely left, as for hiring.
      const igorWorth = () => (cfg.actions.medicine ? cfg.actions.medicine.gain : 2) * Math.min(Math.max(0, W.expectedRounds - view.round), 5) * W.hireValue;
      // Sacrificing an Igor (unlocked by science): its parts, less the suspicion and the Igor.
      const sacrificeValue = () => {
        const sc = cfg.actions.sacrifice;
        return sc.parts * randomPartValue() - riskCost(sc) - igorWorth() * W.sacrificeIgorScale;
      };
      const nightJobs = () => {
        const jobs = [];
        if (cfg.actions.sacrifice && (me.unlockedActions || []).includes('sacrifice')) jobs.push(sacrificeValue());
        const slots = (id) => Math.max(1, Math.round(capOf(id) / 2));
        const g = cfg.actions.graves;
        const gravesValue = g ? (cfg.actions.graves.parts * randomPartValue()) - riskCost(g) : 0;
        for (let i = 0; g && i < (wantsSuspicion ? capOf('graves') : slots('graves')); i++) jobs.push(gravesValue);
        const sl = cfg.actions.sell;
        if (sl && me.hand.length >= sl.parts) jobs.push(sl.gain * moneyValue - sl.parts * spare - riskCost(sl));
        const ex = cfg.actions.experiment;
        if (ex && me.hand.length >= ex.parts && view.deckCount + view.scienceDiscard.length > 0) jobs.push(ex.cards * randomCardValue - ex.parts * spare - riskCost(ex));
        const tm = cfg.actions.transmute;
        if (tm) for (let i = 0; i < slots('transmute'); i++) jobs.push(bestTransmute() - riskCost(tm));
        if (myBestOdds && shouldAttempt(myBestOdds)) jobs.push(W.prepareValue);
        jobs.push(0.8); // rest, if nobody else takes it
        return jobs.filter((v) => v > 0).sort((x, y) => y - x);
      };
      let igorReserve = 0;
      if (view.phase === 'day' && freeIgors > 0) {
        const jobs = nightJobs();
        const forIgors = jobs.slice(1); // the Scientist takes the best job tonight
        igorReserve = W.igorReserve * (forIgors[freeIgors - 1] || 0);
      }

      // The Visionary needs rivals to build: when parts run short, spare parts
      // it discards go back into circulation for them.
      const feed = (ids) => (objective === 'visionary' && scarce ? 1.5 * ids.length : 0);
      let lastParts = null;
      const actionScore = (c, a, def, isSci, sciTax, susCost) => {
        switch (a) {
          case 'medicine':
            if (moneyIdle) return -0.5;
            return (def.gain + bonus('medicineBonus')) * moneyValue * 0.8 - sciTax;
          case 'research': {
            const card = view.market.find((k) => k.id === c.choices.researchCardId);
            const w = (want[card.type] ?? 0) + (deny[card.type] || 0) + publishBonus(card.type);
            if (w <= 0) return -1;
            return w - def.cost * moneyValue * W.spendFactor - sciTax;
          }
          case 'experiment': {
            const n = Math.min(def.cards, view.deckCount + view.scienceDiscard.length);
            return n * randomCardValue + feed(c.choices.partIds) - lossValue(c.choices.partIds) - susCost - sciTax;
          }
          case 'specimens': {
            // Draw several, keep the best for this hand.
            const best = wantsSuspicion ? spare : expectedMax(variantValues(), def.draw + bonus('specimensBonus'));
            return best - def.cost * moneyValue * W.spendFactor - sciTax;
          }
          case 'graves':
            return def.parts * randomPartValue() - susCost - sciTax;
          case 'sacrifice':
            return sacrificeValue() - sciTax;
          case 'letters':
            // Worth more while the Unleasher is still unknown, to a role that fears it.
            return (wantsMonster || Object.values(known).includes('unleasher') ? 0 : W.lettersValue) - susCost - sciTax;
          case 'sell': {
            if (moneyIdle && me.hand.length < 15 && !feed(c.choices.partIds)) return -0.5;
            return def.gain * moneyValue + feed(c.choices.partIds) - lossValue(c.choices.partIds) - susCost - sciTax;
          }
          case 'hire': {
            if (def.cost > me.money) return -1;
            const urgent = !wantsSuspicion && excess > 0 && cfg.actions.charity ? cfg.actions.charity.cost : 0;
            if (urgent > 0 && me.money - def.cost < urgent) return -1;
            const remaining = Math.max(0, W.expectedRounds - view.round);
            return (cfg.actions.medicine ? cfg.actions.medicine.gain : 2) * Math.min(remaining, 5) * W.hireValue - def.cost * moneyValue * W.spendFactor - sciTax;
          }
          case 'charity': {
            const units = (c.choices && c.choices.units) || 1;
            const cut = Math.min(units * (def.reduction + bonus('charityBonus')), view.suspicion);
            const pay = units * def.cost * moneyValue * W.spendFactor;
            if (wantsSuspicion) {
              // The Inquisitor takes a scarce charity slot as cheaply as it can,
              // to keep rivals from paying suspicion down.
              const cap = (view.capacities || {}).charity;
              const left = cap == null ? Infinity : cap - ((view.occupancy.day || {}).charity || []).length;
              const othersCould = (def.maxUnits || 1) * def.reduction;
              const block = left <= 1 && susp >= 0.4 ? othersCould * W.blockCharity : 0;
              return block - cut * 2 - pay - sciTax;
            }
            return Math.min(cut, excess) * dangerPrice * W.charityScale + (moneyIdle ? cut * 0.4 : 0) - pay - sciTax;
          }
          case 'transmute':
            return transmuteValue(c.choices.partIds) + feed(c.choices.partIds) - susCost - sciTax;
          case 'garrison': {
            // A mob can arrive even when nobody has a viable body.
            const threatened = view.suspicionMax - view.suspicion <= Math.max(3, recentRise);
            const watch = threatened && !wantsSuspicion ? W.mobWatchValue * me.controlChance * breakthrough : 0;
            // Holding the slots when a finishing blow is near leaves rivals no rolls to stop it.
            // With the watch empty and nobody left to join it, the Inquisitor's Igors
            // are worth more raising the mob tonight than sealing the watch.
            const undefended = rivals.every((p) => !p.garrisoned && (p.passed || !p.workers.some((w) => w.kind === 'igor' && w.availableNow)));
            const steps = view.suspicionMax - view.suspicion;
            const finishing = (wantsMonster && plan && plan.ok && plan.pStable <= 0.5)
              || (wantsSuspicion && steps <= W.sealReach && !(undefended && freeIgors + 1 >= steps));
            if (finishing && W.sealWatch) return Math.max(watch, W.sealWatch);
            if (wantsMonster) return watch || (rivalsNearlyReady || iMayAttempt ? W.blockGarrison : -0.2);
            if (!rivalsNearlyReady && !iMayAttempt) return watch || -0.2;
            // Further Igors add rolls, and joining a staffed watch is worth less, but
            // valuing either changed nothing or lost (experiments/README.md).
            if (me.garrisoned) return watch || -0.2;
            const gLeft = capOf('garrison') - ((view.occupancy.day || {}).garrison || []).length;
            return Math.max(watch, W.garrisonValue + (gLeft <= 1 ? 1 : 0));
          }
          case 'prepare': {
            if (visionaryWaiting) return -5;
            const parts = c.choices.partIds.map((id) => me.hand.find((x) => x.id === id));
            const odds = bodyOdds(cfg, parts, mySci);
            if (!shouldAttempt(odds)) return -5;
            // The best body for this objective.
            return W.prepareValue + (wantsMonster ? 1 - odds.pStable : odds.pStable) * 4;
          }
          case 'rest': {
            const caps = view.capacities || {};
            const full = Object.keys(cfg.actions).filter((id) => cfg.actions[id].phase === 'day' && caps[id] != null
              && ((view.occupancy.day || {})[id] || []).length >= caps[id]).length;
            const order = view.initiative || [];
            const firstAnyway = order.length > 1 && order[1] === me.id;
            return firstAnyway ? -0.5 : 0.4 + 0.7 * full - sciTax;
          }
          default: return 0.1;
        }
      };
      const score = (c) => {
        // Passing is final: a Visionary waiting to join a rival's attempt keeps its turn.
        if (c.type === 'PASS_TURN') return visionaryWaiting && W.visionaryHold ? -2 : 0.2;
        const a = c.actionId;
        const def = cfg.actions[a];
        const isSci = c.workerId.startsWith('scientist');
        let reserve = isSci ? (visionaryWaiting && a !== 'prepare' ? 3 : 0) : igorReserve;
        // Experiments only: push Igors towards one phase (spec 016).
        if (!isSci && igorBias) reserve += view.phase === igorBias ? -3 : 3;
        // A ready Visionary saves its Igors for the night, to outwait rivals.
        if (!isSci && objective === 'visionary' && view.phase === 'day' && plan && plan.ok && plan.pStable >= W.visionaryStallMin) reserve += W.visionaryStall;
        // Keep the Scientist free for what only it can do.
        const sciTax = isSci && igorFree && a !== 'prepare' && view.phase === 'night' && myBestOdds ? 0.3 : 0;
        const susCost = riskCost(def);
        // Stock only what a full night can consume. Once the next day's
        // purchases and a spare sale are covered, spend parts on experiments.
        // Still take an immediate win when nobody can disperse the mob.
        if (wantsSuspicion && !(breakthrough === 1 && view.suspicion + def.suspicion >= view.suspicionMax)) {
          if (a === 'sell' && surplus >= def.gain) return -1;
          if (['graves', 'sacrifice', 'specimens'].includes(a) && me.hand.length >= reserveParts + pairCost) return -1;
        }
        let value = actionScore(c, a, def, isSci, sciTax, susCost);
        if (wantsSuspicion && W.burstValue) {
          if (view.phase === 'day') {
            // Hire with the Scientist first. A new Igor works immediately.
            if (a === 'hire') value += W.burstValue + (isSci ? 1 : 0);
            if (!isSci && burst && a !== 'hire') reserve += W.burstValue;
          } else if (def.suspicion > 0) {
            const needsCash = canHireMore && me.money < cfg.actions.hire.cost;
            if (a === 'graves' && me.hand.length < reserveParts) value += W.burstValue;
            if (a === 'sell' && needsCash) value += W.burstValue;
            if (burst) {
              // Value the suspicion even if the Francs themselves are worthless.
              value = Math.max(value, -susCost) + W.burstValue * def.suspicion;
              if (a === 'experiment' && me.hand.length >= reserveParts) value += 2;
            } else if (a === 'experiment' || (a === 'sell' && !needsCash)) {
              value -= W.burstValue;
            }
          }
        }
        lastParts = { value, risk: susCost, sciTax, reserve };
        return value - reserve;
      };
      // Score every option, add noise, and take the best; with a margin, take
      // any option within the margin of the best, uniformly (a weaker but
      // still sensible player, for robustness checks).
      const options = legal.map((c) => {
        lastParts = null;
        const base = score(c);
        const parts = lastParts || { value: base };
        return { command: c, score: base + r.float() * noise, base, parts };
      });
      const top = Math.max(...options.map((o) => o.score));
      const near = margin > 0 ? options.filter((o) => o.score === top || (o.score >= top - margin && o.base >= 0)) : [options.find((o) => o.score === top)];
      const pick = near.length === 1 ? near[0] : near[r.int(near.length)];
      return report('place', options, pick.command);
    },
  };
}

export const POLICIES = {
  random: randomPolicy,
  heuristic: heuristicPolicy,
  cautious: (seed) => heuristicPolicy(seed, { style: 'cautious' }),
  bold: (seed) => heuristicPolicy(seed, { style: 'bold' }),
};

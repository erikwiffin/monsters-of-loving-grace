import { readFileSync } from 'node:fs';
import { DEFAULT_CONFIG as C } from '../../src/engine/data.js';
const conv = (dist, die, sign) => { const out = new Map(); for (const [v, p] of dist) for (let f = 1; f <= die; f++) { const k = v + sign * f; out.set(k, (out.get(k) || 0) + p / die); } return out; };
const pAtLeast = (dice, fixed, th) => { let d = new Map([[fixed, 1]]); for (const [die, s] of dice) d = conv(d, die, s); let p = 0; for (const [v, q] of d) if (v >= th) p += q; return p; };
for (const f of process.argv.slice(2)) for (const kind of ['humanity', 'control']) {
  const rows = readFileSync(f, 'utf8').trim().split('\n').map(JSON.parse).filter((r) => r.kind === kind);
  let exp = 0, vari = 0, obs = 0;
  for (const r of rows) {
    const dice = [[20, 1]]; let fixed = 0;
    if (kind === 'humanity') for (const id of r.body) for (const e of C.partVariants[id].effects) if (e.attribute === 'humanity') dice.push([e.die, e.sign]);
    for (const [id, n] of Object.entries(r.sci)) for (const e of C.science[id].effects) for (let k = 0; k < n; k++) {
      if (kind === 'humanity' && e.kind === 'resurrection' && e.attribute === 'humanity') dice.push([e.die, e.sign]);
      if (kind === 'control' && e.kind === 'control') { if (e.op === 'fixed') fixed += e.amount; else dice.push([e.die, e.sign]); }
    }
    const p = pAtLeast(dice, fixed, kind === 'humanity' ? C.resurrection.thresholds.humanity : C.control.threshold);
    exp += p; vari += p * (1 - p); obs += r.success ? 1 : 0;
  }
  console.log(`${f.split('/').pop()} ${kind}: n=${rows.length} observed=${obs} expected=${exp.toFixed(1)} z=${((obs - exp) / Math.sqrt(vari)).toFixed(2)}`);
}

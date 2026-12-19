// Fight statistics of real games, locally (docs/attacks.md, "Statistics from real games").
//   node tools/stats.mjs pull      download every record from D1 into feedback/stats/records.json (needs `wrangler login`)
//   node tools/stats.mjs           the report: attacks by danger per budget point, and what is on the screen together
//   node tools/stats.mjs --tier 2  only fights of that tier and above (--to 1: up to that tier)
//   node tools/stats.mjs --build 97eaec0,9d996fb   only these builds; --file feedback/stats-2026-12-19.json   a saved copy
//   node tools/stats.mjs --json    the attack table as JSON
// "Danger" is HP a player loses to the attack itself per 10 s of budget it holds, per budget point (back 1, normal 2, heavy 3).
// The index is that number against what the same budget takes on average ON THE SAME TIER (the tier curve below): bosses are
// not levelled out, a strong boss is strong because of its attacks. 1 = as dangerous as its price says.
// Hits are rare, so every index has the range it could really be in (80 %) and "side": how sure it is that the true value is on
// that side of 1 (Poisson hits, Jeffreys prior). 3 hits mean "between 0.4 and 2 of what is shown".
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const text = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const FILE = text('--file', 'feedback/stats/records.json');
const COST = { back: 1, normal: 2, heavy: 3 };
const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : Number(process.argv[i + 1]); };

if (process.argv[2] === 'pull') {
  const out = execSync('npx wrangler d1 execute wakc-stats --remote --json --command "SELECT id, at, kind, build, mode, body FROM records ORDER BY id"', { cwd: 'worker', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'inherit'] });
  const rows = JSON.parse(out.toString())[0].results;
  mkdirSync('feedback/stats', { recursive: true });
  writeFileSync(FILE, JSON.stringify(rows));
  console.log(`${rows.length} records -> ${FILE}`);
  process.exit(0);
}
if (!existsSync(FILE)) { console.log(`no ${FILE}: run "node tools/stats.mjs pull" first`); process.exit(1); }

const minTier = arg('--tier', 1), maxTier = arg('--to', 99);
// Real players only: no bots, god mode, forced boss or tier, no tabs of one browser.
const fights = JSON.parse(readFileSync(FILE, 'utf8')).filter((r) => r.kind === 'fight').map((r) => ({ ...JSON.parse(r.body), at: r.at }))
  .filter((f) => f.test === 0 && f.mode !== 'local' && f.tier >= minTier && f.tier <= maxTier && (!text('--build') || text('--build').split(',').includes(f.build)));
const JSON_OUT = process.argv.includes('--json'), say = (s) => { if (!JSON_OUT) console.log(s); };
const pad = (s, n) => String(s).padEnd(n), num = (v, n, d = 1) => (isFinite(v) ? v.toFixed(d) : '-').padStart(n);
const count = (key) => { const m = {}; for (const f of fights) m[key(f)] = (m[key(f)] || 0) + 1; return Object.entries(m).map(([k, v]) => `${k}: ${v}`).join(', '); };

say(`${fights.length} fights, ${fights.reduce((a, f) => a + f.time, 0) / 60 | 0} min. tier ${count((f) => f.tier)}. players ${count((f) => f.players)}. ${count((f) => f.result)}`);

// ---------------------------------------------------------------- how far the players get
// HP lost per player per 10 s of the fight, whatever took it; "boss left" is the share of the boss HP at a wipe.
const groups = (title, key) => {
  const m = new Map();
  for (const f of fights) {
    const q = m.get(key(f)) ?? { n: 0, kills: 0, time: [], left: [], hp: 0, exp: 0 };
    q.n++; q.kills += f.result === 'kill' ? 1 : 0; q.time.push(f.time);
    if (f.result !== 'kill' && f.hp.length) q.left.push(f.hp[f.hp.length - 1][1] / Math.max(1, f.hp[0][1]));
    q.hp += f.dmg.filter((d) => d[4] !== 'block').reduce((a, d) => a + d[3], 0); q.exp += f.players * f.time;
    m.set(key(f), q);
  }
  const med = (a) => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : NaN;
  say(`\n${title}\n${pad('', 12)} fights  kills  killed %  median s  boss left at a wipe %  HP per 10 s`);
  for (const [k, q] of [...m].sort((a, b) => String(a[0]).localeCompare(String(b[0]), undefined, { numeric: true })))
    say(`${pad(k, 12)} ${num(q.n, 6, 0)} ${num(q.kills, 6, 0)} ${num((q.kills / q.n) * 100, 9, 0)} ${num(med(q.time), 9, 0)} ${num(med(q.left) * 100, 22, 0)} ${num((q.hp / q.exp) * 10, 12)}`);
};
groups('By tier', (f) => `tier ${f.tier}`);
groups('By team', (f) => `${f.players} players`);
groups('By boss', (f) => f.boss);

// ---------------------------------------------------------------- the maths of rare events
const lgamma = (x) => { const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]; let y = x, t = x + 5.5, q = 1.000000000190015; t -= (x + 0.5) * Math.log(t); for (const c of g) q += c / ++y; return -t + Math.log((2.5066282746310005 * q) / x); };
/** P(Gamma(a) <= x). */
const gammaP = (a, x) => {
  if (x <= 0) return 0;
  if (x < a + 1) { let sum = 1 / a, d = sum; for (let n = 1; n < 500; n++) { d *= x / (a + n); sum += d; if (d < sum * 1e-12) break; } return sum * Math.exp(-x + a * Math.log(x) - lgamma(a)); }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let i = 1; i < 500; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-12) break; }
  return 1 - Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
};
const gammaQ = (a, p) => { let lo = 0, hi = a + 10 * Math.sqrt(a) + 20; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (gammaP(a, m) < p) lo = m; else hi = m; } return (lo + hi) / 2; };
/** What k hits say about the true count: the 80 % range and the chance that it is above `norm` hits. */
const RANGE = 0.8;
const truth = (k, norm) => ({ lo: gammaQ(k + 0.5, (1 - RANGE) / 2), hi: gammaQ(k + 0.5, (1 + RANGE) / 2), above: 1 - gammaP(k + 0.5, norm) });
const side = (p) => (p >= 0.5 ? `${num(p * 100, 3, 0)} % above` : `${num((1 - p) * 100, 3, 0)} % below`);

// ---------------------------------------------------------------- the tier curve: what a budget point takes on each tier
// Tiers with few hits are judged together with the tiers above them.
const hitsOf = (f, own) => own.filter((d) => d[4] === 'hit').length;
const tierHits = {};
for (const f of fights) tierHits[f.tier] = (tierHits[f.tier] || 0) + hitsOf(f, f.dmg);
const groupOf = {};
{
  let bucket = [], n = 0, lastClosed = null;
  for (const t of Object.keys(tierHits).map(Number).sort((a, b) => b - a)) {
    bucket.push(t); n += tierHits[t];
    if (n >= 40) { lastClosed = bucket.length > 1 ? `${Math.min(...bucket)}+` : String(t); for (const q of bucket) groupOf[q] = lastClosed; bucket = []; n = 0; }
  }
  for (const q of bucket) groupOf[q] = lastClosed ?? 'all';
}
const curve = new Map();
for (const f of fights) {
  const g = groupOf[f.tier], q = curve.get(g) ?? { fights: 0, exp: 0, pts: 0, hp: 0, direct: 0, hits: 0, dealt: 0 };
  q.fights++; q.exp += f.players * f.time;
  const hurt = f.dmg.filter((d) => d[4] !== 'block');
  q.hp += hurt.reduce((a, d) => a + d[3], 0); q.hits += hitsOf(f, hurt);
  if (f.hp.length > 1) q.dealt += f.hp[0][1] - f.hp[f.hp.length - 1][1];
  for (const c of f.casts) if (!(c[8] & 8) && c[5] > c[4]) { q.pts += Math.max(1, c[7]) * (c[5] - c[4]) * COST[c[2]]; q.direct += hurt.filter((d) => d[2] === c[0]).reduce((a, d) => a + d[3], 0); }
  curve.set(g, q);
}
say(`\nThe tier curve (the norm every attack is measured against)\n${pad('tier', 8)} fights  HP lost per player per 10 s   80 % range   hits   HP per budget point per 10 s`);
for (const [g, q] of [...curve].sort()) { const t = truth(q.hits, 0), one = ((q.hp / q.exp) * 10) / Math.max(1, q.hits); say(`${pad(g, 8)} ${num(q.fights, 6, 0)} ${num((q.hp / q.exp) * 10, 28)}  ${num(t.lo * one, 5)}..${num(t.hi * one, 5)} ${num(q.hits, 6, 0)} ${num((q.direct / q.pts) * 10, 29)}`); }

// ---------------------------------------------------------------- attacks
const cells = new Map();
const add = (key, c, direct, hits, norm) => {
  const q = cells.get(key) ?? { casts: 0, exp: 0, held: 0, direct: 0, hits: 0, cost: 0, norm: 0 };
  // exposure: player-seconds of budget. An attack cut short by the end of the fight counts for the time it had.
  // norm: HP the same budget takes on that tier over the same time.
  q.casts++; q.held += c[5] - c[4]; q.exp += Math.max(1, c[7]) * (c[5] - c[4]); q.direct += direct; q.hits += hits; q.cost += COST[c[2]]; q.norm += norm;
  cells.set(key, q);
};
for (const f of fights) for (const c of f.casts) {
  if (c[8] & 8 || !(c[5] > c[4])) continue; // persistent attacks hold no budget
  const own = f.dmg.filter((d) => d[2] === c[0] && d[4] !== 'block'), g = curve.get(groupOf[f.tier]);
  const direct = own.reduce((a, d) => a + d[3], 0), hits = own.filter((d) => d[4] === 'hit').length + (own.some((d) => d[4] === 'drain') ? 1 : 0);
  const norm = Math.max(1, c[7]) * (c[5] - c[4]) * COST[c[2]] * (g.direct / g.pts);
  // Attacks go by the name the game shows (c[9]): a boss's own version of a shared attack is a line of its own.
  for (const key of [`${c[9]} ${c[2]}`, `${c[9]} *`, '* *', `* ${c[2]}`]) add(key, c, direct, hits, norm);
}
// HP per player per 10 s of budget, per budget point.
const rate = (q) => (q.direct / q.exp) * 10, fair = (q) => rate(q) / (q.cost / q.casts);
const all = cells.get('* *'), HIT = all.direct / all.hits;
const index = (q) => q.direct / q.norm;
/** One hit of this attack in index units, then the range and the chance of being above 1. */
const judge = (q) => { const one = q.hits ? index(q) / q.hits : HIT / q.norm, t = truth(q.hits, 1 / one); return { lo: t.lo * one, hi: t.hi * one, above: t.above }; };
const table = (title, keys) => {
  say(`\n${title}\n${pad('attack', 30)} casts  held s  HP/cast/player  HP per 10 s  per point  index   80 % range  hits  side`);
  for (const k of keys) {
    const q = cells.get(k), j = judge(q);
    say(`${pad(k.replace(' *', ''), 30)} ${num(q.casts, 5, 0)} ${num(q.held / q.casts, 7)} ${num((q.direct / q.exp) * (q.held / q.casts), 15)} ${num(rate(q), 12)} ${num(fair(q), 10)} ${num(index(q), 6, 2)}  ${num(j.lo, 4, 2)}..${num(j.hi, 5, 2)} ${num(q.hits, 5, 0)}  ${side(j.above)}`);
  }
};
const sure = (k) => Math.abs(judge(cells.get(k)).above - 0.5);
table('By size', ['* back', '* normal', '* heavy', '* *']);
table('By attack, all sizes together, the surest first (index 1 = as dangerous as its budget says on that tier)', [...cells.keys()].filter((k) => k.endsWith(' *') && !k.startsWith('*')).sort((a, b) => sure(b) - sure(a)));
table('By attack and size, 6 casts and more, the surest first', [...cells.keys()].filter((k) => !k.includes('*') && cells.get(k).casts >= 6).sort((a, b) => sure(b) - sure(a)));
{
  const js = [...cells.keys()].filter((k) => k.endsWith(' *') && !k.startsWith('*')).map((k) => Math.max(judge(cells.get(k)).above, 1 - judge(cells.get(k)).above));
  say(`\nHow many attacks a threshold picks (of ${js.length}): ${[0.7, 0.8, 0.9, 0.95, 0.99].map((t) => `${t * 100} %: ${js.filter((v) => v >= t).length}`).join(', ')}. By chance alone about ${[0.7, 0.8, 0.9, 0.95, 0.99].map((t) => (js.length * (1 - t) * 2).toFixed(1)).join(' / ')} would pass.`);
}

if (JSON_OUT) console.log(JSON.stringify([...cells].filter(([k]) => k.endsWith(' *') && !k.startsWith('*')).map(([k, q]) => { const j = judge(q); return { name: k.replace(' *', ''), casts: q.casts, hits: q.hits, index: +index(q).toFixed(2), lo: +j.lo.toFixed(2), hi: +j.hi.toFixed(2), above: +j.above.toFixed(3) }; }).sort((a, b) => b.above - a.above)));

// ---------------------------------------------------------------- while it holds budget, against the tier curve
// Two denser measures of the seconds an attack held budget, against what those seconds are like on that tier on average.
// "HP lost": to anything, not only to the attack itself (the attacks next to it share it, so it is blurred, but it counts more hits).
// "boss damage": what the team dealt meanwhile; sampled every second, so its range is narrow, but the effect is small:
// 0.9 = the team dealt 10 % less than usual. Ranges: 80 %, resampling the appearances; "side": the share of resamples on that side of 1.
{
  const rows = new Map();
  for (const f of fights) {
    const cs = f.casts.filter((c) => !(c[8] & 8) && c[5] > c[4]), g = curve.get(groupOf[f.tier]);
    if (f.hp.length < 6) continue;
    const hpAt = (t) => { let v = f.hp[0][1]; for (const [at, h] of f.hp) { if (at <= t) v = h; else break; } return v; };
    const hurt = f.dmg.filter((d) => d[4] !== 'block');
    for (const c of cs) {
      if (c[5] - c[4] < 1) continue;
      const e = (c[5] - c[4]) * Math.max(1, c[7]), mine = hurt.filter((d) => d[0] >= c[4] && d[0] < c[5]);
      const row = { e, dealt: hpAt(c[4]) - hpAt(c[5]), lost: mine.reduce((a, d) => a + d[3], 0), dealt0: (g.dealt / g.exp) * e, lost0: (g.hp / g.exp) * e, hits: mine.filter((d) => d[4] === 'hit').length };
      (rows.get(c[9]) ?? rows.set(c[9], []).get(c[9])).push(row);
    }
  }
  const ratio = (a, k) => a.reduce((t, r) => t + r[k], 0) / Math.max(1e-9, a.reduce((t, r) => t + r[k + '0'], 0));
  let seed = 7;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const span = (a, k) => { const v = Array.from({ length: 1000 }, () => ratio(a.map(() => a[Math.floor(rnd() * a.length)]), k)).sort((x, y) => x - y); return `${num(v[100], 5, 2)}..${num(v[899], 5, 2)}  ${side(v.filter((x) => x > 1).length / v.length)}`; };
  say(`\nWhile it holds budget, against the tier curve (5 appearances and more)\n${pad('attack', 24)} casts  seconds   HP lost   80 % range   side          hits   boss damage   80 % range   side`);
  for (const [m, a] of [...rows].filter(([, a]) => a.length >= 5).sort((x, y) => ratio(y[1], 'lost') - ratio(x[1], 'lost')))
    say(`${pad(m, 24)} ${num(a.length, 5, 0)} ${num(a.reduce((t, r) => t + r.e, 0), 8, 0)} ${num(ratio(a, 'lost'), 9, 2)}  ${span(a, 'lost')} ${num(a.reduce((t, r) => t + r.hits, 0), 6, 0)} ${num(ratio(a, 'dealt'), 13, 2)}  ${span(a, 'dealt')}`);
}

// ---------------------------------------------------------------- what is on the screen together
// The fight is cut at every moment an attack takes or frees budget; a piece is named by the costs that hold budget in it: "3+1", "2+2".
const mixes = new Map();
for (const f of fights) {
  const cs = f.casts.filter((c) => !(c[8] & 8) && c[5] > c[4]);
  const cuts = [...new Set([0, f.time, ...cs.flatMap((c) => [c[4], c[5]])])].filter((t) => t >= 0 && t <= f.time).sort((a, b) => a - b);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i], b = cuts[i + 1], on = cs.filter((c) => c[4] <= a && c[5] >= b);
    const key = on.map((c) => COST[c[2]]).sort((x, y) => y - x).join('+') || 'nothing';
    // Players alive: what the last attack that started saw.
    const last = cs.filter((c) => c[4] <= a).sort((x, y) => y[4] - x[4])[0];
    const men = Math.max(1, last ? last[7] : f.players);
    const lost = f.dmg.filter((d) => d[4] !== 'block' && d[0] >= a && d[0] < b);
    const q = mixes.get(key) ?? { s: 0, exp: 0, hp: 0, hits: 0, n: 0 };
    q.s += b - a; q.exp += men * (b - a); q.hp += lost.reduce((s, d) => s + d[3], 0); q.hits += lost.filter((d) => d[4] === 'hit').length; q.n++;
    mixes.set(key, q);
  }
}
const sum = (k) => k === 'nothing' ? 0 : k.split('+').reduce((a, v) => a + Number(v), 0);
say(`\nOn the screen together (budget held), HP a player loses per 10 s\n${pad('mix', 12)} budget  minutes  share   HP per 10 s   80 % range   hits`);
const total = [...mixes.values()].reduce((a, q) => a + q.s, 0);
for (const [k, q] of [...mixes].sort((a, b) => sum(a[0]) - sum(b[0]) || b[1].s - a[1].s)) {
  if (q.s < 20) continue;
  const men = q.hits ? (q.hp / q.exp) * 10 / q.hits : 0;
  say(`${pad(k, 12)} ${num(sum(k), 6, 0)} ${num(q.s / 60, 8)} ${num((q.s / total) * 100, 5, 0)} % ${num((q.hp / q.exp) * 10, 12)}  ${q.hits ? `${num(truth(q.hits, 0).lo * men, 5)}..${num(truth(q.hits, 0).hi * men, 5)}` : pad('', 12)} ${num(q.hits, 5, 0)}`);
}

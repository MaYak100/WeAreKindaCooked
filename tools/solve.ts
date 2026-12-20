/**
 * Fairness check: is there a hit-free line through an attack at all, and how tight is it?
 * Searches all car trajectories (steer left/none/right, drift) on a coarse state grid.
 *   npx tsx tools/solve.ts [--i 0.3,0.8,1.15] [--only walls,ring] [--boss] [--size back|normal|heavy] (--boss: every boss move with its own knobs)
 *   npx tsx tools/solve.ts --fight [--tiers 1,5,10] [--seeds 2]   whole fights with layering: how many hits cannot be avoided
 * solved = share of random starts with a clean line; width = reachable safe states at the tightest moment (bigger = easier).
 */
import { CODE, Frame, Live, hazDist, instantiate, resolveKnobs, sampleAll, type Atk, type HostApi, type Knobs } from '../src/attacks';
import { BOSSES, BOSS_IDS } from '../src/config/bosses';
import { BOSS_TEXT } from '../src/config/bossText';
import { ARENA, CAR, PLAYER, type Size } from '../src/config/game';
import { MODULES, UNIQUE_MODULES, moduleDef, sizesOf } from '../src/config/modules';
import { Rng } from '../src/core/rng';
import type { BossId } from '../src/core/types';
import type { Msg } from '../src/net/messages';
import { Bot } from '../src/sim/bot';
import { baseStats, newCar, stepCar, type Car } from '../src/sim/car';
import { Client, HARD } from '../src/sim/client';
import { Host } from '../src/sim/host';

const arg = (k: string, d: string) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const Is = arg('i', '0.1,0.6,1.1').split(',').map(Number), only = arg('only', '');
const SIZE = arg('size', 'normal') as Size;
const SEEDS = +arg('seeds', '6'), HOP = 0.15, SUB = 3, CAP = 2600;
const stats = baseStats(PLAYER.maxHp, 1);
const out = (c: Car, b: { l: number; t: number; r: number; b: number }) => c.x < b.l || c.x > b.r || c.y < b.t || c.y > b.b;
const CONTROLS = [-1, 0, 1].flatMap((s) => (s ? [{ steer: s, drift: false, ability: false }, { steer: s, drift: true, ability: false }] : [{ steer: 0, drift: false, ability: false }]));

function solve(mod: string, over: Knobs | undefined, I: number, seed: number): { ok: boolean; width: number } {
  const rng = new Rng(seed * 977 + 5);
  const boss = { x: ARENA.w / 2 + rng.range(-55, 55), y: ARENA.h / 2 + rng.range(-32, 32) }, boss2 = { x: ARENA.w - boss.x, y: ARENA.h - boss.y };
  const p = resolveKnobs(moduleDef(mod), over, I, rng, SIZE);
  const e: Atk = { id: 1, mod, t: 0, seed: rng.seed(), p, bi: 0, d: { k: {} } };
  const a0 = rng.angle();
  const start: Car = { x: rng.range(50, ARENA.w - 50), y: rng.range(40, ARENA.h - 40), a: a0, vx: Math.cos(a0) * CAR.speed, vy: Math.sin(a0) * CAR.speed, steer: 0, drifting: false, charge: 0, boost: 0, ux: 0, uy: 0 };
  // Aimed attacks lock on a nominal car that circles gently; the searched car must dodge those locks too.
  const nominal = { ...start };
  const ctx = { boss: (i: number) => (i ? boss2 : boss), bodies: () => 2, player: () => nominal };
  const h: HostApi = {
    now: 0, rng, targets: () => [{ id: 'a', x: nominal.x, y: nominal.y, vx: nominal.vx, vy: nominal.vy, a: nominal.a }], clouds: () => [],
    boss: (i) => (i ? boss2 : boss), patch: (q, k, v) => { q.d.k[k] = v; }, dash: () => {}, hold: () => {}, spawn: () => {}, clearExcept: () => {},
  };
  CODE[mod].plan?.(h, e, p, new Rng(seed));
  const inst = instantiate(e, ctx), run = [{ e, inst, fresh: true }], f = new Frame();
  let states: Car[] = [start], width = Infinity;
  const end = Math.min(inst.dur, 13), push = { x: 0, y: 0 };
  for (let t = 0; t < end; t += HOP) {
    const frames: Frame[] = [];
    for (let s = 1; s <= SUB; s++) {
      h.now = t + (s * HOP) / SUB;
      CODE[mod].tick?.(h, e, p, h.now);
      const g = new Frame(); sampleAll(run, h.now, g); g.haz = g.haz.filter((q) => q.s === Live); frames.push(g);
      stepCar(nominal, { steer: 0.5, drift: false, ability: false }, stats, HOP / SUB, { l: 0, t: 0, r: ARENA.w, b: ARENA.h }, [], push);
    }
    // Aimed attacks follow the actual player: approximate it with a random survivor.
    const next = new Map<number, Car>();
    for (const s0 of states) for (const c of CONTROLS) {
      const s = { ...s0 };
      let dead = false;
      for (const g of frames) {
        const b = { l: g.inset[0], t: g.inset[1], r: ARENA.w - g.inset[2], b: ARENA.h - g.inset[3] };
        g.pushAt(s.x, s.y, push);
        for (let k = 0; k < 3; k++) stepCar(s, c, stats, HOP / SUB / 3, HARD, g.solids, push);
        if (out(s, b) || g.haz.some((q) => hazDist(q, s.x, s.y) <= CAR.hitRadius)) { dead = true; break; }
      }
      if (dead) continue;
      const key = (Math.round(s.x / 9) * 64 + Math.round(s.y / 9)) * 64 + Math.round(((s.a + Math.PI) / 6.283) * 20) * 2 + (s.drifting ? 1 : 0);
      if (!next.has(key)) next.set(key, s);
    }
    let list = [...next.values()];
    if (!list.length) return { ok: false, width: 0 };
    if (t > 1.2) width = Math.min(width, list.length);
    if (list.length > CAP) { rng.shuffle(list); list = list.slice(0, CAP); }
    states = list;
    Object.assign(nominal, rng.pick(states.length > 40 ? states.slice(0, 40) : states));
  }
  void f;
  return { ok: true, width };
}

/** Whole fights: the real host attacks a bot; then we search for a clean line through everything it threw. */
function fight(boss: BossId, tier: number, seed: number) {
  let now = 100, client!: Client, over = false;
  const q: Msg[] = [];
  const host = new Host((m) => q.push(structuredClone(m)), seed);
  client = new Client('p', (m) => host.receive('p', m), (e) => { if (e.e === 'run' && e.phase === 'outro') over = true; });
  client.god = true;
  host.forceBoss = boss; host.tier0 = tier;
  host.addPlayer('p', 'p', 0, true);
  host.start(now);
  const bot = new Bot(client, 0.15, 5), rng = new Rng(seed);
  let states: Car[] = [], stuck = 0, steps = 0;
  const where = new Map<string, number>(), push = { x: 0, y: 0 };
  while (!over && now < 250) {
    const frames: Frame[] = [];
    for (let s = 0; s < SUB; s++) {
      now += HOP / SUB;
      host.update(now, HOP / SUB);
      while (q.length) client.receive('p', q.shift()!);
      client.update(now, HOP / SUB, bot.think(now));
      const g = new Frame(), f = client.frame;
      g.haz = f.haz.filter((z) => z.s === Live).map((z) => ({ ...z })); g.solids = f.solids.slice(); g.forces = f.forces.slice(); g.inset = f.inset.slice();
      frames.push(g);
    }
    if (client.phase !== 'fight') continue;
    steps++;
    if (!states.length) states = [{ ...client.car }];
    const next = new Map<number, Car>();
    for (const s0 of states) for (const c of CONTROLS) {
      const s = { ...s0 };
      if (frames.every((g) => {
        const b = { l: g.inset[0], t: g.inset[1], r: ARENA.w - g.inset[2], b: ARENA.h - g.inset[3] };
        g.pushAt(s.x, s.y, push);
        for (let k = 0; k < 2; k++) stepCar(s, c, stats, HOP / SUB / 2, HARD, g.solids, push);
        return !out(s, b) && !g.haz.some((z) => hazDist(z, s.x, s.y) <= CAR.hitRadius);
      })) { const key = (Math.round(s.x / 12) * 64 + Math.round(s.y / 12)) * 32 + Math.round(((s.a + Math.PI) / 6.283) * 12); if (!next.has(key)) next.set(key, s); }
    }
    let list = [...next.values()];
    if (!list.length) {
      stuck++;
      if (process.argv.includes('--debug')) { const f = frames[0]; console.log(now.toFixed(2), client.running.map((r) => r.e.mod + ' t=' + (now - r.e.t).toFixed(2) + '/' + r.inst.dur.toFixed(2) + ' ' + JSON.stringify(r.e.p)).join(' | '), f.haz.length, JSON.stringify(f.haz.slice(0, 2)), f.inset); }
      const k = [...new Set(client.running.map((r) => r.name + (r.e.rev ? `<${r.e.mod}${r.e.mx ? ' mirrored' : ''}` : '')))].sort().join(' + ');
      where.set(k, (where.get(k) ?? 0) + 1);
      // A hit gives invulnerability: go on from anywhere nearby a second later.
      for (let i = 0; i < 120; i++) list.push({ ...newCar(rng.range(20, ARENA.w - 20), rng.range(20, ARENA.h - 20), rng.angle()) });
    }
    if (list.length > 700) { rng.shuffle(list); list = list.slice(0, 700); }
    states = list;
  }
  return { stuck, where, secs: steps * HOP };
}
if (process.argv.includes('--fight')) {
  const tiers = arg('tiers', '1,5,10').split(',').map(Number);
  for (const b of BOSS_IDS) {
    if (only && !only.split(',').includes(b)) continue;
    const line = tiers.map((t) => {
      let n = 0; const w = new Map<string, number>();
      for (let s = 1; s <= SEEDS; s++) { const r = fight(b, t, s * 31); n += r.stuck; for (const [k, v] of r.where) w.set(k, (w.get(k) ?? 0) + v); }
      return `tier ${t}: ${(n / SEEDS).toFixed(1)}${w.size ? ' {' + [...w].map(([k, v]) => `${k} x${v}`).join('; ') + '}' : ''}`;
    });
    console.log(b.padEnd(10), 'forced hits per fight  ', line.join('   '));
  }
  process.exit(0);
}

const jobs: { label: string; mod: string; over?: Knobs; sizes?: Size[] }[] = [];
if (process.argv.includes('--boss')) {
  for (const b of BOSS_IDS) BOSSES[b].uniques.forEach((u, i) => { if ('mod' in u) jobs.push({ label: `${b}: ${BOSS_TEXT[b].uniques[i]}`, mod: u.mod, over: u.knobs, sizes: u.sizes }); });
  for (const b of BOSS_IDS) (BOSSES[b].extra ?? []).forEach((u) => jobs.push({ label: `${b}: ${u.name ?? u.mod}`, mod: u.mod, over: u.knobs, sizes: u.sizes }));
  for (const b of BOSS_IDS) BOSSES[b].shared.forEach((u) => jobs.push({ label: `${b}: ${u.mod}`, mod: u.mod, over: u.knobs }));
} else for (const m of [...Object.keys(MODULES), ...Object.keys(UNIQUE_MODULES)]) if (!['homing', 'stalker', 'worm', 'collect', 'dark', 'vortex'].includes(m)) jobs.push({ label: m, mod: m });
for (const j of jobs) {
  if (only && !only.split(',').some((o) => j.label.includes(o))) continue;
  if (!sizesOf(j).includes(SIZE)) continue;
  if (['homing', 'stalker', 'worm', 'collect', 'dark', 'vortex'].includes(j.mod)) continue;
  const out = Is.map((I) => {
    let ok = 0; const ws: number[] = [];
    for (let s = 1; s <= SEEDS; s++) { const r = solve(j.mod, j.over, I, s); if (r.ok) ok++; ws.push(r.width); }
    ws.sort((a, b) => a - b);
    return `I=${I}: ${String(Math.round((ok / SEEDS) * 100)).padStart(3)}% w${String(ws[Math.floor(SEEDS / 2)]).padStart(5)}/${String(ws[0]).padEnd(5)}`;
  });
  console.log(j.label.padEnd(34), out.join('   '));
}

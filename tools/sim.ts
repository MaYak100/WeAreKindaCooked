/**
 * Headless balance simulator: the real host + real clients driven by bots, in virtual time.
 *   npx tsx tools/sim.ts [--tier 1] [--players 1] [--runs 4] [--boss defender] [--mods] [--noise 6] [--react 0.15] [--horizon 1.45] [--laps] (bots circle the boss)
 * Prints per-boss fight length, hits per minute and the attacks that did the damage.
 */
import { Host } from '../src/sim/host';
import { Client } from '../src/sim/client';
import { Bot } from '../src/sim/bot';
import { BOSS_IDS } from '../src/config/bosses';
import type { BossId } from '../src/core/types';
import type { Msg } from '../src/net/messages';

const arg = (k: string, d: string) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const tier = +arg('tier', '1'), players = +arg('players', '1'), runs = +arg('runs', '4');
const react = +arg('react', '0.15'), noise = +arg('noise', '5');
const horizon = +arg('horizon', '1.45');
const only = arg('boss', '');
const immortal = process.argv.includes('--immortal');

interface Stat { dur: number; hits: number; dmg: number; deaths: number; wins: number; n: number; by: Map<string, number>; casts: Map<string, number>; laps: number; layers: number; ticks: number }

export function fight(boss: BossId, seed: number, st: Stat, lag = 0.05) {
  const DT = 1 / 60;
  let now = 100;
  const q: { t: number; f: () => void }[] = [];
  const ids = Array.from({ length: players }, (_, i) => 'p' + i);
  const clients = new Map<string, Client>();
  const toHost = (from: string, m: Msg) => q.push({ t: now + lag, f: () => host.receive(from, m) });
  const host = new Host((m, to) => {
    const copy = structuredClone(m);
    for (const id of to ? [to] : ids) q.push({ t: now + (id === 'p0' ? 0 : lag), f: () => clients.get(id)?.receive('p0', copy) });
  }, seed);
  const names = new Map<number, string>();
  let over = false, won = false, started = 0;
  for (const id of ids) {
    const c = new Client(id, (m, to) => {
      if (to === 'host' || to === 'all') toHost(id, m);
      if (to === 'all') for (const o of ids) if (o !== id) q.push({ t: now + lag, f: () => clients.get(o)!.receive(id, m) });
      if (to !== 'host' && to !== 'all') q.push({ t: now + lag, f: () => clients.get(to)?.receive(id, m) });
    }, (e) => {
      if (id === 'p0' && e.e === 'run') { if (e.phase === 'fight') started = now; if (e.phase === 'outro') { over = won = true; } if (e.phase === 'over') over = true; }
      if (e.e === 'dead' && e.id === id) st.deaths++;
      if (id === 'p0' && e.e === 'attack') st.casts.set(e.name, (st.casts.get(e.name) ?? 0) + 1);
    });
    c.onDamage = (src, amount) => {
      const name = src === -1 ? 'OUTSIDE' : c.running.find((r) => r.e.id === src)?.name ?? names.get(src) ?? '?';
      st.by.set(name, (st.by.get(name) ?? 0) + amount);
      st.dmg += amount;
      if (amount > 5) st.hits++;
      if (immortal) c.hp = 100 + amount;
    };
    clients.set(id, c);
  }
  host.forceBoss = boss;
  host.tier0 = tier;
  ids.forEach((id, i) => host.addPlayer(id, id, { color: i }, i === 0));
  const bots = ids.map((id) => new Bot(clients.get(id)!, react, noise, horizon, process.argv.includes('--laps')));
  host.start(now);
  const end = now + 240;
  while (!over && now < end) {
    now += DT;
    q.sort((a, b) => a.t - b.t);
    while (q.length && q[0].t <= now) q.shift()!.f();
    host.update(now, DT);
    ids.forEach((id, i) => { const c = clients.get(id)!; c.update(now, DT, bots[i].think(now)); });
    if (host.phase === 'fight') { st.ticks++; st.layers += host.debug().running.length; }
  }
  st.n++;
  for (const c of clients.values()) st.laps += c.laps;
  st.dur += now - started;
  if (won) st.wins++;
}

const list = only ? (only.split(',') as BossId[]) : BOSS_IDS;
const t0 = Date.now();
console.log(`tier ${tier}, players ${players}, runs ${runs}, react ${react}, noise ${noise}`);
for (const b of list) {
  const st: Stat = { dur: 0, hits: 0, dmg: 0, deaths: 0, wins: 0, n: 0, by: new Map(), casts: new Map(), laps: 0, layers: 0, ticks: 0 };
  for (let i = 0; i < runs; i++) fight(b, 1000 + i * 77, st);
  const min = (st.dur / 60) * players;
  const top = [...st.by].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${(v / (st.casts.get(k) ?? 1)).toFixed(0)}/cast x${st.casts.get(k) ?? 0}`).join(' | ');
  console.log(`${b.padEnd(10)} win ${st.wins}/${st.n}  ${(st.dur / st.n).toFixed(0)}s  dmg/min ${(st.dmg / min).toFixed(0).padStart(4)}  deaths ${st.deaths}  laps/min ${(st.laps / min).toFixed(1)}  layers ${(st.layers / st.ticks).toFixed(2)}  ${top}`);
}
console.log(((Date.now() - t0) / 1000).toFixed(0) + 's');

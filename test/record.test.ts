import { describe, expect, it } from 'vitest';
import { BOSS } from '../src/config/game';
import { Host } from '../src/sim/host';
import { CAST_FLAG, type FightRecord } from '../src/sim/record';

/** A host with two players runs a real fight; the guest reports HP losses the way a client does. */
function fight(secs: number) {
  const records: FightRecord[] = [], sent: any[] = [];
  const host = new Host((m) => sent.push(m), 7);
  host.onRecord = (r) => records.push(r);
  host.recordMode = 'online';
  host.addPlayer('a', 'a', { color: 0 }, true);
  host.addPlayer('b', 'b', { color: 1 }, false, true);
  host.receive('b', { m: 'net', path: 'relay', ms: 1800 });
  let now = 1;
  host.start(now);
  while (host.phase !== 'fight') { now += 0.05; host.update(now, 0.05); }
  const start = now, ids: number[] = [];
  for (let t = 0; t < secs; t += 0.05) {
    now += 0.05;
    host.update(now, 0.05);
    for (const m of sent.splice(0)) if (m.m === 'atk') ids.push(m.e.id);
  }
  return { host, records, ids, start, now: () => now, step: (dt: number) => { now += dt; host.update(now, dt); } };
}

describe('fight records', () => {
  it('a killed boss gives one record with casts, budget windows, HP losses and boss HP', () => {
    const f = fight(60);
    expect(f.ids.length).toBeGreaterThan(2);
    const [first, second] = f.ids;
    f.host.receive('b', { m: 'dmg', d: [[f.start + 5, first, 25, 0], [f.start + 6, second, 7.5, 1], [f.start + 7, first, 25, 2], [f.start + 8, -1, 3, 1]] });
    f.host.receive('a', { m: 'dmg', d: [[f.start + 9, second, 1e9, 0], [NaN, 1, 1, 0], [f.start + 9, 1, 5, 7] as any] });
    f.host.hp = 0;
    f.step(0.05);
    expect(f.records).toHaveLength(0); // not before the guests' last losses had time to arrive
    for (let t = 0; t <= BOSS.outroTime + 0.1; t += 0.05) f.step(0.05);
    expect(f.records).toHaveLength(1);
    const r = f.records[0];
    expect(r).toMatchObject({ v: 1, kind: 'fight', mode: 'online', fight: 1, players: 2, test: 1, result: 'kill' });
    expect(r.time).toBeGreaterThan(59.9);
    expect(r.casts.map((c) => c[0])).toEqual(f.ids);
    for (const [, , size, , t0, tFree, tEnd, alive] of r.casts) {
      expect(['back', 'normal', 'heavy']).toContain(size);
      expect(t0).toBeGreaterThanOrEqual(0);
      expect(tFree).toBeGreaterThanOrEqual(t0);
      expect(Math.max(tFree, tEnd)).toBeLessThanOrEqual(r.time + 0.01); // the kill wiped everything
      expect(alive).toBe(2);
    }
    expect(r.casts[0][8] & CAST_FLAG.unique).toBeTruthy(); // a phase opens with the boss's own attack
    // Slots are in order of the first loss; garbage rows are dropped, huge ones capped.
    expect(r.dmg).toEqual([[5, 0, first, 25, 'hit'], [6, 0, second, 7.5, 'drain'], [7, 0, first, 25, 'block'], [8, 0, -1, 3, 'drain'], [9, 1, second, 1000, 'hit']]);
    expect(r.net).toEqual([[0, 'relay', 1800]]);
    expect(r.hp.length).toBeGreaterThanOrEqual(20);
    expect(r.hp.at(-1)).toEqual([r.time, 0]);
  });
  it('a host that leaves mid-fight still sends what it has, and nothing is recorded without a listener', () => {
    const f = fight(5);
    f.host.leave();
    expect(f.records).toHaveLength(1);
    expect(f.records[0].result).toBe('left');
    f.host.leave();
    expect(f.records).toHaveLength(1);
    const quiet = new Host(() => {}, 7);
    quiet.addPlayer('a', 'a', { color: 0 }, true);
    quiet.start(1);
    for (let t = 1; t < 10; t += 0.05) quiet.update(t, 0.05);
    quiet.leave(); // no onRecord: no recorder, no error
  });
});

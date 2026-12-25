import { describe, expect, it } from 'vitest';
import { assignTags, type AwardStats } from '../src/core/awards';
import { LAP } from '../src/config/game';
import { Host } from '../src/sim/host';

const P = (id: string, damage: number, revives: number, laps: number, hurt: number): AwardStats => ({ id, damage, revives, laps, hurt });

describe('award tags', () => {
  it('solo gets none', () => {
    expect(assignTags([P('a', 900, 0, 5, 40)])).toEqual({});
    expect(assignTags([])).toEqual({});
  });
  it('two players: leaders, and Absolute replaces damage and revives', () => {
    expect(assignTags([P('a', 900, 3, 2, 10), P('b', 500, 1, 6, 80)])).toEqual({ a: ['absolute'], b: ['laps', 'hurt'] });
    expect(assignTags([P('a', 900, 1, 2, 10), P('b', 500, 3, 6, 80)])).toEqual({ a: ['damage'], b: ['revives', 'laps', 'hurt'] });
  });
  it('a tie gives the tag to everyone tied, zero leads nobody', () => {
    const t = assignTags([P('a', 700, 0, 4, 0), P('b', 700, 0, 4, 0), P('c', 100, 0, 1, 0)]);
    expect(t.a).toEqual(['damage', 'laps']);
    expect(t.b).toEqual(['damage', 'laps']);
    expect(t.c).toEqual(['laps2']); // 2nd in damage and in laps; laps is the bigger share of the leader (1/4 > 1/7)
  });
  it('a runner-up goes where the player placed best', () => {
    const t = assignTags([P('a', 900, 5, 9, 90), P('b', 800, 1, 1, 10), P('c', 100, 4, 2, 20), P('d', 50, 0, 0, 0)]);
    expect(t.a).toEqual(['absolute', 'laps', 'hurt']);
    expect(t.b).toEqual(['damage2']); // 2nd in damage beats 3rd/4th elsewhere
    expect(t.c).toEqual(['revives2']); // 2nd in revives (0.8 of the leader) and in laps and hurt: revives has the biggest share
    expect(t.d).toEqual(['damage2']); // 4th in damage, the only thing above zero
  });
  it('all zero: Idle Process; Absolute needs both leads', () => {
    const t = assignTags([P('a', 0, 0, 0, 0), P('b', 300, 0, 0, 0), P('c', 0, 0, 0, 0)]);
    expect(t).toEqual({ a: ['idle'], b: ['damage'], c: ['idle'] });
    const u = assignTags([P('a', 300, 2, 0, 0), P('b', 300, 2, 0, 0)]);
    expect(u).toEqual({ a: ['absolute'], b: ['absolute'] });
  });
  it('everybody gets at least one tag, whatever the numbers', () => {
    let seed = 7;
    const r = (n: number) => { seed = (seed * 16807) % 2147483647; return Math.floor((seed / 2147483647) * n); };
    for (let k = 0; k < 500; k++) {
      const n = 2 + r(3);
      const ps = Array.from({ length: n }, (_, i) => P('p' + i, r(3) * 100, r(3), r(3), r(2) * 50));
      const t = assignTags(ps);
      for (const p of ps) expect(t[p.id].length).toBeGreaterThan(0);
    }
  });
});

describe('run summary', () => {
  it('counts the damage, the HP lost, the builds and the bosses by id', () => {
    const sent: any[] = [];
    const host = new Host((m) => sent.push(structuredClone(m)), 3);
    host.forceBoss = 'defender';
    host.addPlayer('a', 'a', { color: 0 }, true); host.addPlayer('b', 'b', { color: 1 });
    let now = 1;
    host.start(now);
    // [id, t, x, y, vx, vy, angle, flags, hp, maxHp, charge, distance, hits, reviveSpeed, laps]
    const car = (id: string, hp: number, dist: number, laps = 0) => { now += 0.05; host.receive(id, { m: 'car', c: [id, now, 100, 100, 0, 0, 0, 0, hp, 100, 0, dist, 0, 1, laps] }); };
    while (host.phase !== 'fight') { now += 0.05; host.update(now, 0.05); }
    car('a', 100, 0); car('b', 100, 0);
    car('a', 100, 150); car('a', 100, 300, 1); // 300 driven and one lap
    car('b', 70, 100); car('b', 40, 100); car('b', 55, 100); // a revive or an upgrade heals: not counted back
    host.receive('b', { m: 'died', x: 100, y: 100, by: 0 }); // what was left goes with the blow
    car('b', 0, 100);
    const a = host.players.get('a')!.stats, b = host.players.get('b')!.stats;
    expect(a.damage).toBe(300 + LAP.damage);
    expect(b.damage).toBe(100);
    expect(a.hurt).toBe(0);
    expect(b.hurt).toBe(60 + 55);
    // Everybody down: game over.
    host.receive('a', { m: 'died', x: 100, y: 100, by: 0 });
    for (let i = 0; i < 60 && (host.phase as string) !== 'over'; i++) { now += 0.1; host.update(now, 0.1); }
    const sum = sent.filter((m) => m.m === 'run' && m.sum).at(-1).sum;
    expect(sum.killerId).toBe('defender');
    expect(sum.players.find((p: any) => p.id === 'a')).toMatchObject({ damage: 300 + LAP.damage, hurt: 100, taken: [] });
  });
});

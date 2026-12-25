import { describe, expect, it } from 'vitest';
import { ABILITIES } from '../src/config/upgrades';
import { CODE, Frame, Live, Tele, fieldGain, hazDist, instantiate, TEMPO, resolveKnobs, sampleAll, type Atk, type SampleCtx } from '../src/attacks';
import { TAU, surge } from '../src/attacks/util';
import { BOSSES, BOSS_IDS } from '../src/config/bosses';
import { BOSS_TEXT } from '../src/config/bossText';
import { Director } from '../src/sim/director';
import { ARENA, BOSS, CAR, CLOUD, DIFFICULTY, GRAVITY, LAP, LYING, NET, PLAYER, SIZES, STRIKE, WAYS, type Size } from '../src/config/game';
import { MODULES, UNIQUE_MODULES, moduleDef, sizesOf } from '../src/config/modules';
import { Rng } from '../src/core/rng';
import { baseStats, bumpCars, newCar, repel, stepCar } from '../src/sim/car';
import { Host } from '../src/sim/host';
import { Client, HARD } from '../src/sim/client';
import { emitEnt, receiveEnts, stepEnt, type Ent, type EntView } from '../src/sim/ents';

const B = { l: 0, t: 0, r: ARENA.w, b: ARENA.h };
const ctx: SampleCtx = { boss: (_i, t) => ({ x: 200 + Math.sin(t) * 20, y: 120 }), bodies: () => 2, player: () => ({ x: 100, y: 100 }) };
const atk = (mod: string, I: number, over = {}, size: Size = 'normal'): Atk => ({ id: 1, mod, t: 10, seed: 42, p: resolveKnobs(moduleDef(mod), over, I, new Rng(1), size), bi: 0, d: { tg: ['a'], k: {} } });

describe('car', () => {
  it('never gets stuck, whatever the steering is held at', () => {
    for (const steer of [-1, 0, 1]) for (const drift of [false, true]) for (let i = 0; i < 24; i++) {
      const c = newCar(20 + (i % 4) * 130, 20 + (i % 3) * 100, i * 0.5);
      const s = baseStats(100, 1);
      let min = Infinity, winX = c.x, winY = c.y, driven = 0;
      for (let k = 0; k < 120 * 12; k++) {
        const d = stepCar(c, { steer, drift, ability: false }, s, 1 / 120, B, [], { x: 0, y: 0 });
        if (k >= 120 * 9) driven += d;
        if (k % 240 === 239) { min = Math.min(min, Math.hypot(c.x - winX, c.y - winY) + (steer ? 99 : 0)); winX = c.x; winY = c.y; }
      }
      expect(c.x).toBeGreaterThanOrEqual(0); expect(c.x).toBeLessThanOrEqual(ARENA.w);
      expect(driven / 3, `steer ${steer} drift ${drift} start ${i}`).toBeGreaterThan(45); // average px/s over the last 3 s
      expect(min).toBeGreaterThan(15);
    }
  });
  it('gets out of any corner on its own, also on the desktop', () => {
    const rng = new Rng(9), s = baseStats(100, 1);
    for (const b of [B, HARD]) for (let i = 0; i < 300; i++) {
      const c = newCar(rng.pick([b.l, b.r]), rng.pick([b.t, b.b]), rng.angle());
      let far = 0;
      const x = c.x, y = c.y;
      for (let k = 0; k < 120 * 3; k++) { stepCar(c, { steer: 0, drift: false, ability: false }, s, 1 / 120, b, [], { x: 0, y: 0 }); far = Math.max(far, Math.hypot(c.x - x, c.y - y)); }
      expect(far, `start ${i}`).toBeGreaterThan(60);
    }
  });
  it('a bump conserves momentum', () => {
    const a = newCar(100, 100, 0), b = { x: 108, y: 100, vx: -80, vy: 0 };
    const before = a.vx + b.vx, d = bumpCars(a, b)!;
    expect(a.vx + b.vx + d.x).toBeCloseTo(before, 5);
    expect(a.vx).toBeLessThan(0);
  });
  it('the boss eases a virus out at cruise speed, and lets a boosted one through', () => {
    const s = baseStats(100, 1), boss = { x: 224, y: 126 };
    const go = (boost: number, dy: number) => {
      const c = newCar(150, 126 + dy, 0);
      c.boost = boost; c.vx += boost;
      let min = Infinity, crossed = false, inside = 0;
      for (let k = 0; k < 120 * 1.5; k++) {
        stepCar(c, { steer: 0, drift: false, ability: false }, s, 1 / 120, B, [], { x: 0, y: 0 });
        if (repel(c, boss, 1 / 120)) inside += 1 / 120;
        const d = Math.hypot(c.x - boss.x, c.y - boss.y);
        min = Math.min(min, d);
        if (c.x > boss.x + 10 && Math.abs(c.y - boss.y) < 30) crossed = true;
      }
      return { min, crossed, inside, end: Math.hypot(c.x - boss.x, c.y - boss.y) };
    };
    for (const dy of [0, 4, 10, -15]) {
      const q = go(0, dy);
      expect(q.min, `dy ${dy}`).toBeGreaterThan(8);
      expect(q.inside).toBeLessThan(0.8);
      expect(q.end).toBeGreaterThan(BOSS.push.reach);
    }
    const fast = go(CAR.boost, 2);
    expect(fast.min).toBeLessThan(10);
    expect(fast.crossed).toBe(true);
  });
  it('gravity is an acceleration: the drift builds up, is stronger near the centre, and fades after the pull is gone', () => {
    const f = new Frame(), s = baseStats(100, 1), push = { x: 0, y: 0 };
    f.radial(224, 126, -70, 330);
    const at = (x: number) => { f.pushAt(x, 126, push); return (push as any).ax as number; };
    expect(at(324)).toBeLessThan(-70); // pulls towards the centre, which is to the left of this point
    expect(at(124)).toBeGreaterThan(70);
    expect(at(184)).toBeGreaterThan(at(24) * 1.15); // closer is stronger, but not by much
    expect(at(184)).toBeLessThan(at(24) * 1.6);
    expect(push.x).toBe(0); // no instant carry
    const c = newCar(124, 40, Math.PI / 2), drift: number[] = [];
    for (let k = 0; k < 120; k++) { stepCar(c, { steer: 0, drift: false, ability: false }, s, 1 / 120, B, [], { x: 0, y: 0, ax: 80, ay: 0 }); if (k === 11 || k === 119) drift.push(c.ux); }
    expect(drift[0]).toBeLessThan(10); // a tenth of a second in: barely moving
    expect(drift[1]).toBeGreaterThan(35);
    expect(drift[1]).toBeLessThan(80 / GRAVITY.drag);
    for (let k = 0; k < 60; k++) stepCar(c, { steer: 0, drift: false, ability: false }, s, 1 / 120, B, [], { x: 0, y: 0 });
    expect(c.ux).toBeGreaterThan(10); // half a second later it still carries
    expect(c.ux).toBeLessThan(drift[1] * 0.6);
  });
  it('a gravity has a speed of its own: it grows from zero, never jumps and is back at exactly zero when its push is over', () => {
    const at = (t: number) => surge({ v: 0, dv: 0, x: 0 }, t, 1, 5, 50);
    expect(at(1).v).toBe(0); expect(at(3).v).toBe(50); expect(at(5).v).toBe(0); expect(at(9).v).toBe(0);
    expect(at(1 + GRAVITY.ramp / 2).v).toBeCloseTo(25, 5); // half-way up at half of the ramp
    let was = 0, far = 0;
    for (let t = 0; t <= 6; t += 1 / 240) {
      const c = at(t);
      expect(Math.abs(c.v - was)).toBeLessThan(0.3);
      expect(c.dv).toBeCloseTo((at(t + 1e-4).v - at(t - 1e-4).v) / 2e-4, 1);
      far += ((c.v + was) / 2) / 240; was = c.v;
      expect(c.x).toBeCloseTo(far, 1); // the distance is the sum of the speed
    }
    expect(at(6).x).toBeCloseTo(50 * (4 - GRAVITY.ramp), 5);
    // A push too short for both ramps splits its time between them and still ends at zero.
    expect(surge({ v: 0, dv: 0, x: 0 }, 2, 1, 3, 50).v).toBeCloseTo(50, 5);
    expect(surge({ v: 0, dv: 0, x: 0 }, 3, 1, 3, 50).v).toBe(0);
  });
  it('a car in a gravity drifts at exactly the speed of the gravity, and the arrows travel with it', () => {
    const f = new Frame(), s = baseStats(100, 1), push = { x: 0, y: 0 }, c = newCar(60, 126, Math.PI / 2), wide = { l: -1e4, t: -1e4, r: 1e4, b: 1e4 };
    let arrow = 0;
    for (let k = 0; k <= 240 * 6; k++) {
      const t = k / 240, g = surge({ v: 0, dv: 0, x: 0 }, t, 1, 5, 50);
      f.reset(); f.wind(1, 0, g);
      f.pushAt(c.x, c.y, push);
      expect(c.ux).toBeCloseTo(g.v, 0);
      expect(c.uy).toBe(0);
      const x = f.deco[0].x;
      if (k && Math.abs(x - arrow) < 5) expect((x - arrow) * 240).toBeCloseTo(g.v, 0); // not the frame where it wraps around the arena
      arrow = x;
      stepCar(c, { steer: 0, drift: false, ability: false }, s, 1 / 240, wide, [], push);
    }
    expect(c.x - 60).toBeCloseTo(50 * (4 - GRAVITY.ramp), 0); // the car has drifted as far as the gravity has travelled
  });
  it('the gravities of the game start from zero, never jump, never turn while they move, and what shows them moves as they do', () => {
    for (const mod of ['tilt', 'gravity', 'vortex']) for (const I of [0.1, 0.9]) {
      const e = atk(mod, I, {}, sizesOf({ mod })[0]), inst = instantiate(e, ctx), f = new Frame(), push = { x: 0, y: 0, ax: 0, ay: 0 };
      const end = Math.min(inst.dur, 14), who = `${mod} at ${I}`;
      let ux = 0, uy = 0, mark = NaN, moved = false;
      for (let k = 0; k < end * 240; k++) {
        f.reset(); inst.sample(k / 240, f);
        // The first arrow, or the ruler of the rings. A gravity with a source is watched 60 px to the right of it, wherever the source goes.
        const flow = f.deco.find((d) => d.k === 'flow' && d.v === 'carried'), ring = f.deco.find((d) => d.k === 'pull');
        f.pushAt(ring ? ring.x + 60 : 40, ring ? ring.y : 40, push);
        const px = ux, py = uy;
        ux += (push.ax - ux * GRAVITY.drag) / 240; uy += (push.ay - uy * GRAVITY.drag) / 240;
        const v = Math.hypot(ux, uy), was = Math.hypot(px, py);
        expect(Math.abs(v - was), `${who}: a jump at ${(k / 240).toFixed(2)} s`).toBeLessThan(1.5); // the fastest pulse gains 0.9 px/s in a step; a start at full speed would be 40 and more
        if (v > 3 && was > 3) expect((ux * px + uy * py) / (v * was), `${who}: turns while it moves at ${(k / 240).toFixed(2)} s`).toBeGreaterThan(0.99);
        moved ||= v > 15;
        // How far the mark went in this step against how fast a car drifts there.
        const now = flow ? flow.x + flow.y : ring ? ring.x2 : NaN, step = Math.abs(now - mark) * 240;
        // Within 2 px/s: the car here is stepped one frame behind the mark.
        if (ring && step < 1200) expect(Math.abs(step * fieldGain(60, ring.r) - Math.abs(ux)), `${who}: rings at ${(k / 240).toFixed(2)} s`).toBeLessThan(2);
        else if (flow && step < 1200) expect(Math.abs(step - v), `${who}: arrows at ${(k / 240).toFixed(2)} s`).toBeLessThan(2);
        mark = now;
      }
      expect(moved, who).toBe(true);
      if (isFinite(inst.dur)) expect(Math.hypot(ux, uy), `${who}: still moving when it ends`).toBeLessThan(1);
    }
  });
  it('drift release boosts', () => {
    const c = newCar(60, 126, 0), s = baseStats(100, 1), ev = { boosted: 0, wall: 0 };
    for (let k = 0; k < 120; k++) stepCar(c, { steer: 0, drift: true, ability: false }, s, 1 / 120, B, [], { x: 0, y: 0 }, ev);
    stepCar(c, { steer: 0, drift: false, ability: false }, s, 1 / 120, B, [], { x: 0, y: 0 }, ev);
    expect(ev.boosted).toBeGreaterThan(0.9);
    expect(Math.hypot(c.vx, c.vy)).toBeGreaterThan(140);
  });
});

describe('attacks', () => {
  const all = [...Object.keys(MODULES), ...Object.keys(UNIQUE_MODULES)];
  it('a size never changes speed or warning time', () => {
    const f = new Frame();
    for (const mod of all) for (const size of SIZES) {
      const base = atk(mod, 0.5), e = atk(mod, 0.5, {}, size), def = moduleDef(mod);
      for (const k of TEMPO) if (k !== def.pace && k !== 'every') expect(e.p[k], `${mod} ${size} ${k}`).toBe(base.p[k]);
      if (size !== 'normal' && sizesOf({ mod }).length > 1 && sizesOf({ mod }).includes(size)) expect(e.p, `${mod} ${size}`).not.toEqual(base.p);
      const run = [{ e, inst: instantiate(e, ctx), fresh: true }];
      for (let t = 10; t < 18; t += 0.5) sampleAll(run, t, f);
    }
  });
  it('the tier changes tempo only', () => {
    const check = (knobs: object, who: string) => { for (const [k, v] of Object.entries(knobs)) if (Array.isArray(v) || v?.size?.some(Array.isArray)) expect(TEMPO, `${who}: ${k} must not depend on the tier`).toContain(k); };
    for (const id of all) check(moduleDef(id).knobs, id);
    for (const b of BOSS_IDS) for (const m of [...BOSSES[b].own, ...BOSSES[b].shared]) if ('mod' in m) check(m.knobs ?? {}, `${b}/${m.mod}`);
  });
  it('missiles: the number is for the team, shares are even, and two on one player turn differently', () => {
    for (const team of [1, 2, 4]) {
      const men = Array.from({ length: team }, (_, i) => ({ id: 'p' + i, x: 50 + i * 90, y: 60, vx: 0, vy: 0, a: 0 })), got: any[] = [];
      const e = { ...atk('homing', 0.3, {}, 'normal'), t: 0, d: { k: {} } as Atk['d'] };
      CODE.homing.tick!({ now: 0, rng: new Rng(5), targets: () => men, boss: () => ({ x: 200, y: 120 }), spawn: (_e: Atk, _t: string, _x: number, _y: number, _a: number, o: any) => got.push(o) } as any, e, e.p, 0);
      expect(got).toHaveLength(e.p.n);
      const each = men.map((m) => got.filter((g) => g.target === m.id));
      expect(Math.max(...each.map((g) => g.length)) - Math.min(...each.map((g) => g.length))).toBeLessThanOrEqual(1);
      for (const g of each) expect(new Set(g.map((q) => q.turn)).size).toBe(g.length);
    }
  });
  it('a sniper shoots once at every player, a third of a second apart, and the beam stays on the boss', () => {
    const men = ['a', 'b', 'c'].map((id, i) => ({ id, x: 60 + i * 120, y: 40 + i * 70, vx: 0, vy: 0, a: 0 }));
    const boss = (t: number) => ({ x: 200 + t * 20, y: 120 });
    const e = { ...atk('sniper', 0.3), t: 0, d: { k: {} } as Atk['d'] };
    const h = { now: 0, rng: new Rng(3), targets: () => men, boss: (_i: number, t: number) => boss(t), patch: (q: Atk, k: number, v: number[]) => { q.d.k[k] = v; } } as any;
    CODE.sniper.plan!(h, e, e.p, new Rng(4));
    const inst = instantiate(e, { boss: (_i, t) => boss(t), bodies: () => 1, player: () => null }), run = [{ e, inst, fresh: true }], f = new Frame(), shots = new Map<number, number>();
    for (let t = 0; t < inst.dur; t += 0.01) {
      h.now = t;
      CODE.sniper.tick!(h, e, e.p, t);
      sampleAll(run, t, f);
      for (const z of f.haz) if (z.s === Live) {
        const a = Math.round(Math.atan2(z.y2 - z.y, z.x2 - z.x) * 100);
        if (!shots.has(a)) shots.set(a, t);
        const b = boss(t), off = Math.abs((b.x - z.x) * (z.y2 - z.y) - (b.y - z.y) * (z.x2 - z.x)) / Math.hypot(z.x2 - z.x, z.y2 - z.y);
        expect(off).toBeLessThan(1);
      }
    }
    const at = [...shots.values()].sort((a, b) => a - b);
    expect(at).toHaveLength(3);
    expect(at[1] - at[0]).toBeCloseTo(0.33, 1);
    expect(at[2] - at[1]).toBeCloseTo(0.33, 1);
  });
  it('every module in the data has code and every move refers to a module', () => {
    for (const id of all) expect(CODE[id], id).toBeTruthy();
    for (const b of BOSS_IDS) for (const m of [...BOSSES[b].own, ...BOSSES[b].shared]) if ('mod' in m) expect(moduleDef(m.mod), `${b}: ${m.mod}`).toBeTruthy();
  });
  it('are deterministic across clients (same event => same shapes)', () => {
    for (const id of all) for (const I of [0, 1.2]) {
      const e = atk(id, I), host = instantiate(e, ctx);
      // The client sees different current boss positions inside make(): anchors must win.
      const copy: Atk = JSON.parse(JSON.stringify(e)), other = instantiate(copy, { ...ctx, boss: () => ({ x: 1, y: 1 }) });
      expect(other.dur, id).toEqual(host.dur);
    }
  });
  it('never produce NaN and never hurt before a telegraph had time to show', () => {
    const f = new Frame();
    for (const id of all) for (const I of [0, 0.6, 1.2]) {
      const e = atk(id, I), inst = instantiate(e, ctx);
      const end = Math.min(inst.dur, 20);
      for (let t = 0; t < end; t += 0.05) {
        sampleAll([{ e, inst, fresh: true }], e.t + t, f);
        for (const h of f.haz) {
          expect(Number.isFinite(hazDist(h, 100, 100)), `${id} ${h.k}`).toBe(true);
          if (h.s === Live) expect(t, id).toBeGreaterThanOrEqual(DIFFICULTY.minTelegraph - 0.051);
          if (h.s === Tele) { expect(h.p).toBeGreaterThanOrEqual(0); expect(h.p).toBeLessThanOrEqual(1.001); }
        }
      }
    }
  });
  it('things that fly speed up with the tier one and a half times slower than the rest of the tempo', () => {
    const lo = atk('ring', 0), hi = atk('ring', 0.9), k = MODULES.ring.knobs as any;
    expect((hi.p.v - lo.p.v) / (k.v[1] - k.v[0])).toBeCloseTo(0.9 / 1.5, 2);
    expect((hi.p.tele - lo.p.tele) / (k.tele[1] - k.tele[0])).toBeCloseTo(0.9, 2);
  });
  it('a mark lands where the car is going to be: keeping the line is a hit, in solo too, and the team shares one number of circles', () => {
    for (const team of [1, 2, 4]) {
      const men = Array.from({ length: team }, (_, i) => ({ id: 'p' + i, x: 60, y: 40 + i * 50, vx: CAR.speed, vy: 0, a: 0 }));
      const e = { ...atk('mark', 0.3, {}, 'back'), t: 0, d: { k: {} } as Atk['d'] };
      const h = { now: 0, rng: new Rng(3), targets: () => men, patch: (q: Atk, k: number, v: number[]) => { q.d.k[k] = v; } } as any;
      CODE.mark.plan!(h, e, e.p, new Rng(4));
      expect(e.d.tg).toHaveLength(e.p.n);
      if (team >= e.p.n) expect(new Set(e.d.tg).size).toBe(e.p.n);
      const inst = instantiate(e, ctx), f = new Frame(), hit = new Set<string>();
      for (let t = 0; t < inst.dur; t += 1 / 60) {
        for (const m of men) m.x = 60 + CAR.speed * t;
        CODE.mark.tick!(h, e, e.p, t);
        sampleAll([{ e, inst, fresh: true }], t, f);
        for (const m of men) if (f.haz.some((z) => z.s === Live && hazDist(z, m.x, m.y) < 0)) hit.add(m.id);
      }
      expect([...hit].sort()).toEqual([...new Set(e.d.tg)].sort());
    }
  });
  it('a boomerang flies a closed loop at an even pace, and the loop is drawn before it starts', () => {
    const e = atk('boomer', 0.4), inst = instantiate(e, { ...ctx, boss: () => ({ x: 224, y: 126 }) }), f = new Frame();
    const at = (t: number) => { f.reset(); inst.sample(t, f); return f; };
    expect(at(0.3).deco.find((d) => d.k === 'dots')!.pts!.length).toBeGreaterThan(30);
    const blade = (t: number) => at(e.p.tele + t).haz.find((z) => z.st === 'blade')!;
    const far = blade(e.p.time / 2), end = blade(e.p.time - 0.05);
    expect(Math.hypot(far.x - 224, far.y - 126)).toBeGreaterThan(90);
    expect(Math.hypot(far.x - 224, far.y - 126)).toBeLessThanOrEqual(e.p.reach + 1);
    expect(far.x > far.r && far.x < ARENA.w - far.r && far.y > far.r && far.y < ARENA.h - far.r).toBe(true);
    expect(Math.hypot(end.x - 224, end.y - 126)).toBeLessThan(12);
    const speeds = [0.5, 1.5, 2.5, 3.5].map((t) => { const a = blade(t), b = blade(t + 0.1); return Math.hypot(b.x - a.x, b.y - a.y) / 0.1; });
    expect(Math.max(...speeds) / Math.min(...speeds)).toBeLessThan(1.15);
    expect(Math.max(...speeds)).toBeLessThan(CAR.speed * 0.9);
    // The dots of the way never move: the blade eats them one by one, the last ones just before it is home.
    const way = (t: number) => { const p = at(t).deco.find((d) => d.k === 'dots')?.pts ?? []; return Array.from({ length: p.length / 2 }, (_, i) => `${p[i * 2].toFixed(2)},${p[i * 2 + 1].toFixed(2)}`); };
    const whole = way(e.p.tele - 0.05);
    let left = whole.length;
    for (let t = 0; t < e.p.time; t += 0.05) {
      const now = way(e.p.tele + t);
      expect(now).toEqual(whole.slice(whole.length - now.length));
      expect(left - now.length).toBeLessThanOrEqual(1);
      left = now.length;
    }
    expect(left).toBeLessThanOrEqual(1);
  });
  it('a flaring beam is as wide as it is drawn: narrow at its start, wide at its end', () => {
    const f = new Frame(), z = f.beam(0, 100, 200, 100, 4, Live, 1, 'beam', 20);
    expect(hazDist(z, 10, 108)).toBeGreaterThan(0);
    expect(hazDist(z, 190, 108)).toBeLessThan(0);
    expect(hazDist(z, 100, 111)).toBeCloseTo(-1, 5);
  });
  it('walls from any of the four sides have wider openings: a third of a size step on normal, half a step on heavy', () => {
    const open = (opp: number, size: Size) => {
      const e = atk('walls', 0.5, { opp, gaps: 1, count: 1, axis: 0 }, size), f = new Frame();
      instantiate(e, ctx).sample(e.p.tele + 2, f);
      return ARENA.h - f.haz.reduce((a, z) => a + z.y2 * 2, 0);
    };
    const [b, n, h] = (MODULES.walls.knobs.gap as { size: number[] }).size.map((g) => LYING.gap(g, false)); // these walls are upright
    expect(open(0, 'heavy')).toBeCloseTo(h, 3);
    expect(open(2, 'heavy')).toBeCloseTo(h + (n - h) / 2, 0);
    expect(open(2, 'normal')).toBeCloseTo(n + (b - n) / 3, 0);
    expect(open(2, 'back')).toBeCloseTo(b, 3);
  });
  it('a lying wall opens wider than an upright one by a share of the arena proportion, and their mean stays where the full proportion had it', () => {
    const open = (axis: number) => {
      const e = atk('walls', 0.5, { opp: 0, gaps: 1, count: 1, axis }, 'normal'), f = new Frame();
      instantiate(e, ctx).sample(e.p.tele + 2, f);
      return axis ? ARENA.w - f.haz.reduce((a, z) => a + z.x2 * 2, 0) : ARENA.h - f.haz.reduce((a, z) => a + z.y2 * 2, 0);
    };
    const gap = (MODULES.walls.knobs.gap as { size: number[] }).size[1], full = ARENA.w / ARENA.h, up = open(0), lying = open(1);
    expect(lying / up).toBeCloseTo(1 + (full - 1) * LYING.share, 3);
    expect((up + lying) / 2).toBeCloseTo((gap * (1 + full)) / 2, 3);
  });
  it('direction variants: one side is the base, two sides keep 0.8 of it, random sides 0.7; openings widen by the same share', () => {
    expect(WAYS.keep(1, 2)).toBeCloseTo(1.25, 5);
    expect(WAYS.keep(4, 2)).toBeCloseTo(0.875, 5);
    expect(WAYS.gap(4, 1, 1.1)).toBeCloseTo(1.1, 5);
    expect(WAYS.gap(2, 1, 1.1)).toBeCloseTo(1 + 0.1 * (2 / 3), 5);
    // Bullet Rain: count the bullets that ever appear, and where they fly.
    const rain = (ways: number) => {
      const e = atk('rain', 0.5, { ways, axis: 0 }, 'heavy'), inst = instantiate(e, ctx), f = new Frame();
      let n = 0, down = 0, back = 0;
      const seen = new Map<string, number>();
      for (let t = e.p.tele; t < inst.dur; t += 0.05) {
        f.reset(); inst.sample(t, f);
        for (const z of f.haz) if (z.st === 'bullet') {
          // A bullet keeps its lane: the coordinate across its flight.
          const kx = 'x' + z.y.toFixed(2), ky = 'y' + z.x.toFixed(2);
          for (const [k, v] of [[kx, z.x], [ky, z.y]] as [string, number][]) if (seen.has(k) && Math.abs(v - seen.get(k)!) > 0.5 && Math.abs(v - seen.get(k)!) < 6) { if (k[0] === 'y') down++; else if (v < seen.get(k)!) back++; n++; }
          seen.set(kx, z.x); seen.set(ky, z.y);
        }
      }
      return { n, down: down / n, back: back / n };
    };
    const one = rain(1), two = rain(2), cross = rain(3), any = rain(4);
    expect(one.back + one.down).toBe(0);
    expect(two.back).toBeGreaterThan(0.3);
    expect(two.down).toBe(0);
    expect(cross.down).toBeGreaterThan(0.2);
    expect(any.down).toBeGreaterThan(0.2);
    expect(any.back).toBeGreaterThan(0.1);
  });
  it('a strike is a moment: the big flashes are live for STRIKE.live and gone STRIKE.fade later', () => {
    for (const mod of ['comb', 'grid', 'star', 'cut', 'tiles']) { // Front Cone is aimed by the host, it has the same timeline
      const e = atk(mod, 0.5, { count: 1 }), inst = instantiate(e, ctx), f = new Frame();
      let first = -1, last = -1, gone = -1;
      for (let s = 0; s < inst.dur + 0.3; s += 0.005) {
        f.reset(); inst.sample(s, f);
        if (f.haz.some((z) => z.s === Live)) { if (first < 0) first = s; last = s; }
        if (first >= 0 && gone < 0 && s > last + 0.004 && !f.haz.length) gone = s;
      }
      expect(first, mod).toBeGreaterThan(0.5);
      // Lines of a grid strike one after another, 0.05 s apart; the others all at once.
      expect(last - first, mod).toBeLessThan(mod === 'grid' ? 0.4 : STRIKE.live + 0.011);
      expect(gone - last, mod).toBeLessThan(STRIKE.fade + 0.02);
    }
  });
  it('Loading Spinner: the star turns slowly from the first moment of the warning, a plain Beam Star stands still', () => {
    const angle = (over: object, s: number) => { const e = atk('star', 0.5, { count: 1, ...over }), f = new Frame(); instantiate(e, ctx).sample(s, f); const z = f.haz[0]; return Math.atan2(z.y2 - z.y, z.x2 - z.x); };
    expect(angle({}, 0.5)).toBeCloseTo(angle({}, 0.1), 5);
    const spinner = BOSSES.update.own[0] as unknown as { knobs: { om: number[] } };
    expect(spinner.knobs.om[1]).toBeLessThan(0.6); // not too fast: under 35 degrees a second
    const d = Math.abs(angle({ om: 0.4 }, 0.5) - angle({ om: 0.4 }, 0.1));
    expect(Math.min(d, Math.PI * 2 - d)).toBeCloseTo(0.16, 3);
  });
  it('Tether: the back one is a line between the twins, the normal one goes on through them to the arena edges', () => {
    const two: SampleCtx = { ...ctx, boss: (i) => ({ x: 150 + i * 100, y: 120 }), bodies: () => 2 };
    const len = (size: Size) => { const e = atk('tether', 0.5, {}, size), f = new Frame(); instantiate(e, two).sample(e.p.tele + 0.5, f); const z = f.haz[0]; return Math.hypot(z.x2 - z.x, z.y2 - z.y); };
    expect(len('back')).toBeCloseTo(100, 3);
    expect(len('normal')).toBeGreaterThan(ARENA.w);
  });
  it('Split View: the wall stands at its full width from the first moment', () => {
    const e = atk('split', 0.5), inst = instantiate(e, ctx), f = new Frame();
    inst.sample(e.p.tele - 0.1, f);
    const warn = f.haz[0].x2;
    f.reset(); inst.sample(e.p.tele + 0.02, f);
    expect(f.haz[0].s).toBe(Live);
    expect(f.haz[0].x2).toBe(warn);
  });
  it('Pop-ups never hurt: an outline where a window lands, then a solid window', () => {
    const e = atk('popups', 0.5), f = new Frame();
    e.d.k[0] = [100, 100, 300, 150];
    const inst = instantiate(e, ctx);
    let solid = false, marked = false;
    for (let s = 0; s < inst.dur; s += 0.05) { f.reset(); inst.sample(s, f); expect(f.haz).toHaveLength(0); solid ||= f.solids.length > 0; marked ||= f.deco.some((d) => d.k === 'marquee'); }
    expect(solid && marked).toBe(true);
  });
  it('two worms on one player lean to different halves; Stalker Zone drains faster than other zones', () => {
    const ent = (lean: number): Ent => ({ id: 1, src: 1, type: 'worm', x: 224, y: 40, a: Math.PI / 2, age: 1, phase: 0, r: 7, v: 90, turn: 2.2, life: 20, tele: 0, trail: 0, target: 'a', lean });
    const world = { targets: [{ id: 'a', x: 224, y: 126, vx: 0, vy: 0, a: 0 }], clouds: [], eatCloud: () => {} };
    const left = ent(-0.3), right = ent(0.3), straight = ent(0);
    // No wobble for a clean comparison: all three start at the same phase.
    for (let i = 0; i < 40; i++) for (const q of [left, right, straight]) stepEnt(q, 0.02, world);
    expect(left.x).toBeLessThan(straight.x - 3);
    expect(right.x).toBeGreaterThan(straight.x + 3);
    const views = new Map<number, EntView>(), f = new Frame();
    receiveEnts(views, 0, [[1, 1, 100, 100, 0, 26, 2, 1, 8, 5, 0]]);
    emitEnt(views.get(1)!, 0, f);
    expect(f.haz[0].drain).toBe(true);
    expect(f.haz[0].rate).toBeCloseTo(PLAYER.drain * PLAYER.stalkerDrain);
  });
  it('a zero-length beam is a dot, not the whole arena', () => {
    const f = new Frame();
    expect(hazDist(f.beam(50, 50, 50, 50, 4, Live, 1), 300, 200)).toBeGreaterThan(200);
  });
  it('the mirror is a point reflection', () => {
    const f = new Frame(), e = { ...atk('beams', 0.5), mx: 1 }, inst = instantiate(e, ctx);
    sampleAll([{ e, inst, fresh: true }], e.t + 2, f);
    const n = f.haz.length / 2;
    for (let i = 0; i < n; i++) expect(hazDist(f.haz[i], 60, 50)).toBeCloseTo(hazDist(f.haz[n + i], ARENA.w - 60, ARENA.h - 50), 3);
  });
});

describe('host', () => {
  it('kills a boss by distance, revives, offers upgrades and raises the tier', () => {
    let client!: Client;
    const phases: string[] = [];
    let offers: string[] | undefined;
    const host: Host = new Host((m, to) => { if (!to || to === 'h') client.receive('h', structuredClone(m)); }, 7);
    client = new Client('h', (m) => host.receive('h', m), (e) => { if (e.e === 'run') { phases.push(e.phase); offers = e.offers; } });
    client.god = true;
    host.addPlayer('h', 'h', { color: 0 }, true);
    let now = 1;
    host.start(now);
    for (let i = 0; i < 60 * 120 && host.tier < 2; i++) {
      now += 1 / 60;
      host.update(now, 1 / 60);
      client.update(now, 1 / 60, { steer: Math.sin(now) > 0 ? 1 : -1, drift: false, ability: false });
      if (client.phase === 'upgrade' && offers) { expect(offers).toHaveLength(3); client.pick(0, offers); offers = undefined; }
    }
    expect(phases.slice(0, 5)).toEqual(['lobby', 'intro', 'fight', 'outro', 'upgrade'].slice(phases[0] === 'lobby' ? 0 : 1).concat(phases[0] === 'lobby' ? [] : ['intro']));
    expect(host.tier).toBe(2);
    expect(client.taken).toHaveLength(1);
  });
  it('a lap around the boss is bonus damage, driving back and forth is not', () => {
    let client!: Client;
    const host: Host = new Host((m) => client.receive('h', structuredClone(m)), 5);
    client = new Client('h', (m) => host.receive('h', m), () => {});
    client.god = true;
    host.forceBoss = 'defender'; // one body: with twins a lap around each counts
    host.addPlayer('h', 'h', { color: 0 }, true);
    let now = 1;
    host.start(now);
    while (host.phase !== 'fight') { now += 0.05; host.update(now, 0.05); client.update(now, 0.001, { steer: 0, drift: false, ability: false }); }
    const drive = (angle: (t: number) => number, secs: number, r = 50) => {
      for (let t = 0; t < secs; t += 1 / 60) {
        now += 1 / 60;
        const b = client.bossAt(0, now), a = angle(t);
        // Put on rails: only the counting is tested here.
        Object.assign(client.car, { x: b.x + Math.cos(a) * r, y: b.y + Math.sin(a) * r });
        client.update(now, 1 / 60, { steer: 0, drift: false, ability: false });
      }
    };
    drive((t) => Math.sin(t * 2) * 2.4, 6);
    expect(client.laps).toBe(0);
    const hp = host.hp, dist = client.distance;
    drive((t) => Math.sin(12) * 2.4 + t * 2.5, 6); // over two laps, minus what is left of the swinging
    now += 0.1;
    client.update(now, 0.001, { steer: 0, drift: false, ability: false });
    expect(client.laps).toBe(2);
    expect(host.players.get('h')!.stats.laps).toBe(2);
    expect(hp - host.hp - (client.distance - dist)).toBeGreaterThan(2 * LAP.damage - 10);
    expect(hp - host.hp - (client.distance - dist)).toBeLessThan(2 * LAP.damage + 10);
    // At any distance, also leaning on the boss; only its very middle does not count.
    const turns = (r: number) => { const n = client.laps; drive((t) => t * 2.5, 6, r); return client.laps - n; };
    expect(turns(170)).toBeGreaterThanOrEqual(2);
    expect(turns(BOSS.push.reach - 8)).toBeGreaterThanOrEqual(2);
    expect(turns(LAP.core - 4)).toBe(0);
    // Half a circle the wrong way first takes nothing away from the lap after it.
    (client as any).orbit = [];
    const n = client.laps;
    drive((t) => -t * 2.5, 1.2);
    expect(client.laps - n).toBe(0);
    drive((t) => -3 + t * 2.5, (Math.PI * 2 + 0.2) / 2.5);
    expect(client.laps - n).toBe(1);
  });
  it('layers attacks only in the allowed combinations', () => {
    const ok = ['', 'n', 'h', 'b', 'bn', 'nn', 'bbn', 'bh', 'bb'];
    for (const [tier, boss] of [[1, 'defender'], [4, 'claude'], [8, 'gemini'], [12, 'gc'], [12, 'chatgpt']] as const) {
      let client!: Client;
      const host: Host = new Host((m) => client.receive('h', structuredClone(m)), tier);
      client = new Client('h', (m) => host.receive('h', m), () => {});
      client.god = true;
      host.forceBoss = boss; host.tier0 = tier;
      host.addPlayer('h', 'h', { color: 0 }, true);
      let now = 1, seen = 0;
      host.start(now);
      while (now < 70 && host.tier === tier) {
        now += 1 / 30;
        host.update(now, 1 / 30);
        client.update(now, 1 / 30, { steer: 0.5, drift: false, ability: false });
        if (host.phase !== 'fight') continue;
        const { layers, budget } = host.labInfo(), key = layers.map((l) => l.size[0]).sort().join('');
        expect(ok, `${boss} tier ${tier}: ${key}`).toContain(key);
        expect(layers.reduce((s, l) => s + l.cost, 0)).toBeLessThanOrEqual(budget);
        seen = Math.max(seen, layers.length);
      }
      expect(seen).toBeGreaterThan(0);
    }
  });
  it('a strike of 0.05 s does not slip between two slow frames', () => {
    const hits = (fps: number) => {
      let client!: Client;
      const host: Host = new Host((m) => client.receive('h', structuredClone(m)), 11);
      client = new Client('h', (m) => host.receive('h', m), () => {});
      client.immortal = true;
      host.addPlayer('h', 'h', { color: 0 }, true);
      host.tier = 4;
      host.labPlay({ id: 'firewall', move: { mod: 'comb' }, size: 'heavy', intensity: 0.4, fight: false }, 1);
      for (let now = 1; now < 90; now += 1 / fps) { host.update(now, 1 / fps); client.update(now, 1 / fps, { steer: 0.35, drift: false, ability: false }); }
      return client.hits;
    };
    const smooth = hits(60), slow = hits(12);
    expect(smooth).toBeGreaterThan(5);
    // At 12 frames a second only 0.6 of such strikes would be seen without the looks in between.
    expect(slow).toBeGreaterThan(smooth * 0.75);
  });
  it("a boss's own attacks are all in the pool from the start, and a phase opens with one of them that was not cast last", () => {
    for (const b of BOSS_IDS) expect(BOSS_TEXT[b].own, b).toHaveLength(BOSSES[b].own.length);
    let now = 0, id = 0;
    const cast: string[] = [], rng = new Rng(7);
    const h = { get now() { return now; }, rng, launch: (_e: unknown, name: string) => { cast.push(name); return { id: id++, dur: 5 }; } };
    const d = new Director('ccleaner', 3, 1);
    expect(d.setPhase(0, now, 0, rng)).toBe('Cleanup');
    const run = (sec: number) => { for (const end = now + sec; now < end; now += 0.1) d.update(h, 0); };
    run(0.2);
    expect(cast).toEqual(['Cleanup']);
    run(400);
    const own = BOSS_TEXT.ccleaner.own;
    for (const n of own) expect(cast, n).toContain(n);
    const lastOwn = [...cast].reverse().find((c) => own.includes(c)), next = d.setPhase(1, now, 0, rng);
    expect(own).toContain(next);
    expect(next).not.toBe(lastOwn);
    // The debut waits for room in the budget, then nothing comes before it.
    const k = cast.length;
    for (let i = 0; i < 200 && cast.length === k; i++) run(0.1);
    expect(cast[k]).toBe(next);
    // Mirror is a mode of the fight: it is called, never cast.
    const g = new Director('gemini', 3, 2);
    expect(g.setPhase(0, now, 0, rng)).toBe('Tether');
    expect(g.mirror).toBe(false);
    expect(g.setPhase(1, now, 0, rng)).toBe('Mirror');
    expect(g.mirror).toBe(true);
  });
  it('a rare own attack comes three times less often, and a move with faces casts a different one each time', () => {
    const horizon = BOSSES.gc.own.find((m) => 'mod' in m && m.mod === 'horizon')!, w0 = horizon.w;
    const run = (w: number) => {
      horizon.w = w;
      let now = 0, id = 0;
      const cast: string[] = [], counts: number[] = [];
      const h = { get now() { return now; }, rng: new Rng(11), launch: (e: { p: { count?: number } }, name: string) => { cast.push(name); if (name === 'Mark & Sweep') counts.push(Number(e.p.count)); return { id: id++, dur: 5 }; } };
      const d = new Director('gc', 3, 1);
      d.setPhase(0, now, 0, h.rng);
      for (; now < 6000; now += 0.1) d.update(h, 0);
      return { n: cast.filter((c) => c === 'Event Horizon').length, faces: new Set(counts).size };
    };
    try {
      const rare = run(1 / 3), plain = run(1);
      expect(rare.n / plain.n).toBeGreaterThan(0.25);
      expect(rare.n / plain.n).toBeLessThan(0.45);
      expect(rare.faces).toBeGreaterThan(2);
    } finally { horizon.w = w0; }
  });
  it('Event Horizon is at its full size from the moment it is live', () => {
    const e = atk('horizon', 0.5), inst = instantiate(e, ctx), f = new Frame();
    inst.sample(e.p.tele + 0.05, f);
    expect(f.haz.find((z) => z.st === 'core')!.r).toBe(e.p.R);
  });
  it('Bad Sectors stay until somebody drives a lap around them, the lap lights dots from where the car came in, Locked File opens when a friend laps it', () => {
    const me = { id: 'a', x: 40, y: 40, vx: 0, vy: 0, a: 0 }, you = { id: 'b', x: 400, y: 200, vx: 0, vy: 0, a: 0 };
    const h: any = { now: 0, rng: new Rng(5), targets: () => [me, you], clouds: () => [], boss: ctx.boss, patch: (q: Atk, k: number, v: number[]) => { q.d.k[k] = v; } };
    const make = (mod: string) => {
      const e: Atk = { id: 1, mod, t: 0, seed: 9, p: resolveKnobs(moduleDef(mod), {}, 0.5, new Rng(1), 'normal'), bi: 0, d: { k: {} } };
      CODE[mod].plan!(h, e, e.p, new Rng(2));
      return { e, inst: instantiate(e, ctx) };
    };
    const traps = make('traps'), pts = traps.e.d.k[0];
    for (let t = 0; t < 30; t += 0.05) CODE.traps.tick!(h, traps.e, traps.e.p, t);
    expect(traps.inst.dur).toBe(Infinity);
    // A lap around every trap, one after another, 45 px from it, clockwise on the screen from the right side.
    let t = 30;
    for (let i = 0; i < pts.length / 2; i++) for (let a = 0; a < 7; a += 0.05, t += 0.02) {
      Object.assign(me, { x: pts[i * 2] + Math.cos(a) * 45, y: pts[i * 2 + 1] + Math.sin(a) * 45 });
      CODE.traps.tick!(h, traps.e, traps.e.p, t);
      if (i === 0 && a === 0) expect(traps.e.d.k[100]).toEqual([0, 1]); // the dot under the car, at once
      if (i === 0 && Math.abs(a - 1) < 0.01) { const [start, lit] = traps.e.d.k[100]; expect(start).toBe(0); expect(lit).toBe(Math.floor((1 / TAU) * 28) + 1); }
    }
    expect(traps.inst.dur).toBeLessThan(t + 1);
    const cage = make('cage'), id = cage.e.d.tg![0], other = id === 'a' ? you : me;
    const at = (q: number) => { const f = new Frame(); cage.inst.sample(q, f); return f.haz[0]; };
    expect(cage.inst.dur).toBe(Infinity);
    const c0 = at(cage.e.p.tele + 1), c1 = at(cage.e.p.tele + 12);
    expect(Math.hypot(c1.x - c0.x, c1.y - c0.y)).toBeGreaterThan(5); // it wanders
    let q = cage.e.p.tele + 1;
    // The other way round this time: the dots go anticlockwise.
    for (let a = 0; a > -7; a -= 0.05, q += 0.02) {
      const z = at(q);
      Object.assign(other, { x: z.x + Math.cos(a) * 80, y: z.y + Math.sin(a) * 80 });
      CODE.cage.tick!(h, cage.e, cage.e.p, q);
      if (Math.abs(a + 1) < 0.01) expect(cage.e.d.k[100][1]).toBeLessThan(-1);
    }
    expect(cage.inst.dur).toBeLessThan(q + 1);
  });
  it('Locked File never comes to a lone player; Lag follows everybody with company and doubles its echoes alone', () => {
    const casts = (team: number) => {
      let now = 0, id = 0;
      const cast: string[] = [], h = { get now() { return now; }, rng: new Rng(4), team, launch: (_e: unknown, name: string) => { cast.push(name); return { id: id++, dur: 5 }; } };
      const d = new Director('defrag', 3, 1);
      d.setPhase(0, now, 0, h.rng);
      for (; now < 1500; now += 0.1) { d.update(h, 0); if (Math.abs(now % 300) < 0.05) d.setPhase(1, now, 0, h.rng); }
      return cast.filter((c) => c === 'Locked File').length;
    };
    expect(casts(1)).toBe(0);
    expect(casts(2)).toBeGreaterThan(0);
    const echoes = (ids: string[]) => {
      const e = atk('lag', 0.5, {}, 'back'), ps = ids.map((id, i) => ({ id, x: 100 + i * 100, y: 100, vx: 0, vy: 0, a: 0 }));
      const h: any = { now: 0, rng: new Rng(1), targets: () => ps, patch: (q: Atk, k: number, v: number[]) => { q.d.k[k] = v; } };
      CODE.lag.plan!(h, e, e.p, new Rng(1));
      for (let t = 0; t < 4; t += 0.05) { for (const p of ps) p.x += 3; CODE.lag.tick!(h, e, e.p, t); }
      const f = new Frame();
      instantiate(e, ctx).sample(3.5, f);
      return f.haz.length;
    };
    expect(echoes(['a'])).toBe(2);
    expect(echoes(['a', 'b', 'c'])).toBe(3);
  });
  it('Tether through the twins turns with them', () => {
    const e = atk('tether', 0.5, { through: 1 }), inst = instantiate(e, { ...ctx, boss: (i, t) => ({ x: 150 + i * 120, y: 120 + i * (t - 10) * 10 }) }), f = new Frame();
    const s = e.p.tele + 2;
    inst.sample(s, f);
    const z = f.haz.find((q) => q.s === Live)!, twin = { x: 270, y: 120 + s * 10 };
    // The second twin has moved 30 px off the first line; the line still passes through it.
    expect(hazDist(z, twin.x, twin.y)).toBeLessThan(0.5);
  });
  it('the budget is the same in every phase, and the window dial pulls budget time and screen time apart', () => {
    expect([1, 2, 12].map((t) => DIFFICULTY.budget(t))).toEqual([3, 4, 4]);
    expect(DIFFICULTY.holds(2, { mul: 1, shift: 0 })).toBe(2);
    expect(DIFFICULTY.holds(2, { mul: 1, shift: 0.2 })).toBeCloseTo(2.2);
expect(DIFFICULTY.holds(2, { mul: 1, shift: -9 })).toBeCloseTo(2 * DIFFICULTY.windowMin);
    // The tiers turn the multiplier: x1.2, divided by 1.08 for every boss killed; the shift is a constant breath.
    expect([1, 4, 8].map((t) => DIFFICULTY.window(t))).toEqual([{ mul: 1.2, shift: 0.2 }, { mul: 0.95, shift: 0.2 }, { mul: 0.7, shift: 0.2 }]);
    // A zone that is dangerous alike to its end keeps its place for all of its time.
    expect(DIFFICULTY.holds(10, { mul: 0.7, shift: 0.2 })).toBeCloseTo(7.2);
    expect(DIFFICULTY.holds(10, { mul: 0.7, shift: 0.2 }, true)).toBeCloseTo(10.2);
    expect(DIFFICULTY.holds(10, { mul: 1.2, shift: 0.2 }, true)).toBeCloseTo(12.2);
    const play = (shift: number) => {
      let client!: Client;
      const host: Host = new Host((m) => client.receive('h', structuredClone(m)), 12); // a seed where the screen is not full all the time, so that there is something to compare
      client = new Client('h', (m) => host.receive('h', m), () => {});
      client.immortal = true;
      host.addPlayer('h', 'h', { color: 0 }, true);
      host.tier = 4;
      host.labPlay({ id: 'defender', move: { mod: 'ring' }, size: 'normal', intensity: 0.4, fight: true }, 1);
      host.labWindow({ mul: 1, shift });
      let over = 0, empty = 0, own = 0, n = 0;
      for (let now = 1; now < 60; now += 1 / 30) {
        host.update(now, 1 / 30);
        client.update(now, 1 / 30, { steer: 0.5, drift: false, ability: false });
        const q = host.labInfo(), on = host.debug().running.map((r) => r.mod);
        // Attacks that exclude each other never share the screen, however early the budget comes back.
        for (const a of on) for (const g of moduleDef(a).excl ?? []) expect(on.filter((b) => moduleDef(b).excl?.includes(g)), g).toHaveLength(1);
        n++; if (q.seen > q.budget) over++; if (!q.seen) empty++; if (on.includes('ring')) own++;
      }
      return { over: over / n, empty: empty / n, own: own / n };
    };
    const rest = play(2), dense = play(-2);
    expect(rest.over).toBe(0);
    expect(dense.over).toBeGreaterThan(0.1);
    expect(dense.empty).toBeLessThan(rest.empty);
    expect(dense.own).toBeGreaterThan(0.4);
  });
  it('the lab plays a whole fight with a boss as the game would, and a deleted boss comes again', () => {
    let client!: Client;
    const host: Host = new Host((m) => client.receive('h', structuredClone(m)), 7);
    client = new Client('h', (m) => host.receive('h', m), () => {});
    client.immortal = true;
    host.addPlayer('h', 'h', { color: 0 }, true);
    host.tier = 5;
    host.labPlay({ id: 'taskmgr', move: null, size: 'normal', intensity: 0, fight: true }, 1);
    const names = new Set<string>(), first: string[] = [];
    let now = 1, over = 0;
    const run = (sec: number) => {
      for (const end = now + sec; now < end; now += 1 / 30) {
        host.update(now, 1 / 30);
        client.update(now, 1 / 30, { steer: 0.5, drift: false, ability: false });
        const q = host.labInfo();
        for (const l of [...q.layers, ...q.tails]) { names.add(l.name); if (!first.length) first.push(l.name); expect(q.own(l.id)).toBe(false); }
        if (q.layers.reduce((s, l) => s + l.cost, 0) > q.budget) over++;
      }
    };
    run(40);
    // The debut of the first phase, then the director's own choice: nothing is held on the screen and the budget is the game's.
    expect(first).toEqual(['Process Queue']);
    expect(names.size).toBeGreaterThan(4);
    expect(over).toBe(0);
    expect(host.labInfo().budget).toBe(DIFFICULTY.budget(5));
    // The phases follow the boss's HP, nobody sets them.
    host.hp = host.boss!.hpMax * 0.5; run(1);
    expect(host.phaseIdx).toBe(1);
    host.hp = 0; run(1);
    expect(host.labKills.n).toBe(1);
    expect(host.labKills.time).toBeGreaterThan(40);
    expect(host.phaseIdx).toBe(0);
    expect(host.hp).toBeGreaterThan(host.boss!.hpMax * 0.9);
    expect(host.lab).toMatchObject({ fight: true, move: null });
  });
  it('a new phase leaves the attacks on the screen, the wipe ability removes them', () => {
    let client!: Client;
    const host: Host = new Host((m) => client.receive('h', structuredClone(m)), 5), wiped: (string | undefined)[] = [];
    client = new Client('h', (m) => host.receive('h', m), (e) => { if (e.e === 'clear') wiped.push(e.by); });
    client.god = true;
    host.forceBoss = 'defender'; host.tier0 = 4;
    host.addPlayer('h', 'h', { color: 0 }, true);
    let now = 1;
    host.start(now);
    const step = (ability = false) => { now += 1 / 30; host.update(now, 1 / 30); client.update(now, 1 / 30, { steer: 0.5, drift: false, ability }); };
    while (host.phase !== 'fight' || !client.running.length) step();
    for (let i = 0; i < 20; i++) step();
    const before = client.running.map((r) => r.e.id);
    host.hp = host.boss!.hpMax * 0.6;
    step(); step();
    expect(client.phaseIdx).toBe(1);
    expect(client.running.map((r) => r.e.id)).toEqual(expect.arrayContaining(before));
    expect(wiped).toEqual([]);

    client.ability = 'wipe';
    step(true); step();
    expect(wiped).toEqual(['h']);
    expect(client.running).toHaveLength(0);
    const W = ABILITIES.wipe;
    expect(client.abilityCd).toBeGreaterThan(W.cooldown - 0.2);
    expect(client.abilityCd).toBeLessThanOrEqual(W.cooldown);
    // More for every friend.
    client.abilityCd = 0;
    host.addPlayer('b', 'b', { color: 1 });
    step(); step(true);
    expect(client.abilityCd).toBeGreaterThan(W.cooldown + W.perMate! - 0.2);
    expect(client.abilityCd).toBeLessThanOrEqual(W.cooldown + W.perMate!);
  });
  it('an attack is not much longer than what it shows', () => {
    const f = new Frame(), men = [{ id: 'a', x: 100, y: 60, vx: 80, vy: 0, a: 0 }];
    for (const mod of ['turret', 'tokens', 'belts', 'walls', 'ring', 'rain', 'stream']) for (let k = 0; k < 4; k++) {
      const e: Atk = { ...atk(mod, 0.3), t: 0, seed: k, d: { tg: ['a'], k: {} } };
      CODE[mod].plan?.({ now: 0, rng: new Rng(k), targets: () => men, boss: ctx.boss } as any, e, e.p, new Rng(k));
      const inst = instantiate(e, ctx);
      let last = 0;
      for (let t = 0; t < inst.dur + 2; t += 0.05) {
        f.reset(); inst.sample(t, f);
        let on = false;
        for (let x = 0; x <= ARENA.w && !on; x += 8) for (let y = 0; y <= ARENA.h && !on; y += 8) on = f.haz.some((h) => h.s === Live && hazDist(h, x, y) < 2);
        if (on) last = t;
      }
      expect(inst.dur - last, `${mod} ${k}: empty tail`).toBeLessThan(1.5);
      expect(last - inst.dur, `${mod} ${k}: cut short`).toBeLessThan(0.1);
    }
  });
  it('skins travel to everybody, unknown ones become the default', () => {
    const sent: any[] = [];
    const host = new Host((m) => sent.push(structuredClone(m)), 3);
    host.addPlayer('a', 'a', { color: 0, skin: 'sun' }, true);
    host.receive('b', { m: 'hello', name: 'b', color: 0, skin: 'no such skin' as any });
    const skins = () => sent.filter((m) => m.m === 'roster').at(-1).players.map((p: any) => p.skin);
    expect(skins()).toEqual(['sun', 'mace']);
    host.receive('b', { m: 'prof', name: 'b', color: 1, skin: 'sun' });
    expect(skins()).toEqual(['sun', 'sun']);
  });
  it('eyes and new colours travel too; a taken colour becomes a free one, and a later wish for it changes nothing', () => {
    const sent: any[] = [];
    const host = new Host((m) => sent.push(structuredClone(m)), 3);
    const looks = () => sent.filter((m) => m.m === 'roster').at(-1).players.map((p: any) => [p.color, p.skin, p.eyes]);
    host.addPlayer('a', 'a', { color: 38, skin: 'donut', eyes: 'visor' }, true);
    host.receive('b', { m: 'hello', name: 'b', color: 38, skin: 'chip', eyes: 'no such eyes' as any });
    expect(looks()[0]).toEqual([38, 'donut', 'visor']);
    expect(looks()[1]).toEqual([2, 'chip', 'ink']); // one of the four free colours
    host.receive('b', { m: 'prof', name: 'b', color: 38, skin: 'chip', eyes: 'trio' });
    expect(looks()[1]).toEqual([2, 'chip', 'trio']);
    host.receive('b', { m: 'prof', name: 'b', color: 999, skin: 'chip', eyes: 'trio' });
    expect(looks()[1][0]).toBe(39);
  });
  it('a guest from another build is turned away, an unstamped one is let in', () => {
    const sent: any[] = [];
    const host = new Host((m, to) => sent.push({ ...m, to }), 3);
    host.addPlayer('a', 'a', { color: 0 }, true);
    host.receive('b', { m: 'hello', name: 'b', color: 1, skin: 'sun', v: 'some-other-build' });
    expect(sent.at(-1)).toMatchObject({ m: 'deny', why: 'version', to: 'b' });
    expect(host.players.has('b')).toBe(false);
    host.receive('c', { m: 'hello', name: 'c', color: 2, skin: 'sun' });
    expect(host.players.has('c')).toBe(true);
  });
  it('attacks are scheduled further ahead for a slow guest, within limits', () => {
    const host = new Host(() => {}, 3);
    host.addPlayer('a', 'a', { color: 0 }, true); host.addPlayer('b', 'b', { color: 1 });
    expect(host.lead()).toBe(NET.lead);
    host.receive('b', { m: 'ping', c: 0, r: 0.3 });
    expect(host.lead()).toBeCloseTo(0.15 + NET.leadJitter);
    host.receive('b', { m: 'ping', c: 0, r: 5 });
    expect(host.lead()).toBe(NET.leadMax);
    host.removePlayer('b');
    expect(host.lead()).toBe(NET.lead);
  });
  it('a full lap around a cloud brings a friend back', () => {
    const sent: any[] = [];
    const host = new Host((m) => sent.push(m), 3);
    host.addPlayer('a', 'a', { color: 0 }, true); host.addPlayer('b', 'b', { color: 1 });
    let now = 1;
    host.start(now);
    const car = (id: string, x: number, y: number) => host.receive(id, { m: 'car', c: [id, now, x, y, 0, 0, 0, 0, 100, 100, 0, 0, 0, 1, 0] });
    while (host.phase !== 'fight') { now += 0.05; host.update(now, 0.05); }
    car('a', 230, 120); car('b', 200, 120);
    host.receive('b', { m: 'died', x: 200, y: 120, by: 0 });
    expect(host.players.get('b')!.state).toBe('dead');
    for (let i = 0; i <= 44; i++) { now += 0.04; const a = (i / 40) * Math.PI * 2; car('a', 200 + Math.cos(a) * 30, 120 + Math.sin(a) * 30); host.update(now, 0.04); }
    expect(host.players.get('b')!.state).toBe('alive');
    expect(sent.some((m) => m.m === 'state' && m.id === 'b' && m.s === 'alive' && m.by === 'a')).toBe(true);
  });
  /** A fight with `b` dead at 224,126 (the middle); `drive(from, to, r)` moves `a` around it from turn `from` to turn `to` at radius `r`. */
  const withCloud = () => {
    const host = new Host(() => {}, 3);
    host.addPlayer('a', 'a', { color: 0 }, true); host.addPlayer('b', 'b', { color: 1 });
    let now = 1;
    host.start(now);
    const car = (id: string, x: number, y: number) => host.receive(id, { m: 'car', c: [id, now, x, y, 0, 0, 0, 0, 100, 100, 0, 0, 0, 1, 0] });
    while (host.phase !== 'fight') { now += 0.05; host.update(now, 0.05); }
    car('a', 300, 126); car('b', 224, 126);
    host.receive('b', { m: 'died', x: 224, y: 126, by: 0 });
    const drive = (from: number, to: number, r: number) => {
      const n = Math.ceil(Math.abs(to - from) * 60);
      for (let i = 0; i <= n; i++) { now += 0.04; const a = (from + ((to - from) * i) / n) * Math.PI * 2; car('a', 224 + Math.cos(a) * r, 126 + Math.sin(a) * r); host.update(now, 0.04); }
    };
    return { host, drive, state: () => host.players.get('b')!.state };
  };
  it('a wide lap around a cloud counts too, but not one outside its area', () => {
    const near = withCloud();
    near.drive(0, 1.05, CLOUD.radius - 6);
    expect(near.state()).toBe('alive');
    const far = withCloud();
    far.drive(0, 1.05, CLOUD.radius + 6);
    expect(far.state()).toBe('dead');
  });
  it('the lap starts where the rescuer came in, and leaving the area starts it over', () => {
    const q = withCloud();
    q.drive(0, 0.6, 40);
    q.drive(0.6, 0.61, CLOUD.radius + 10); // out for a moment
    q.drive(0.61, 1.3, 40);
    expect(q.state()).toBe('dead'); // 1.3 laps in all, but only 0.69 since coming back in
    q.drive(1.3, 1.66, 40);
    expect(q.state()).toBe('alive');
  });
  it('the snapshot says where the lap began, and scraps at a wall crawl in until they can be driven around', () => {
    const sent: any[] = [];
    const host = new Host((m) => sent.push(m), 3);
    host.addPlayer('a', 'a', { color: 0 }, true); host.addPlayer('b', 'b', { color: 1 });
    let now = 1;
    host.start(now);
    const car = (id: string, x: number, y: number) => host.receive(id, { m: 'car', c: [id, now, x, y, 0, 0, 0, 0, 100, 100, 0, 0, 0, 1, 0] });
    while (host.phase !== 'fight') { now += 0.05; host.update(now, 0.05); }
    car('a', 300, 126); car('b', 4, 126);
    host.receive('b', { m: 'died', x: 4, y: 126, by: 0 });
    const cloud = () => sent.filter((m) => m.m === 'snap' && m.cl.length).at(-1).cl[0];
    for (let i = 0; i < 50; i++) { now += 0.04; host.update(now, 0.04); }
    expect(cloud()[1]).toBeCloseTo(20 + CLOUD.drift * 2, 0); // death at a wall puts the scraps 20 px in at once
    for (let i = 0; i < 200; i++) { now += 0.04; host.update(now, 0.04); }
    expect(cloud()[1]).toBeGreaterThanOrEqual(CLOUD.inner - 0.3);
    expect(cloud()[1]).toBeLessThan(CLOUD.inner + 1);
    // The rescuer comes in from below (bearing +90 degrees) and drives a quarter of a lap.
    const cx = cloud()[1];
    for (let i = 0; i <= 15; i++) { now += 0.04; const a = Math.PI / 2 - (i / 15) * (Math.PI / 2); car('a', cx + Math.cos(a) * 40, 126 + Math.sin(a) * 40); host.update(now, 0.04); }
    expect(cloud()[5]).toBeCloseTo(Math.PI / 2, 1);
    expect(cloud()[4]).toBeCloseTo(-0.25, 1);
  });
  it('scraps are gone from a client the moment their virus is back', () => {
    const c = new Client('a', () => {}, () => {});
    c.receive('h', { m: 'snap', t: 1, hp: 100, cl: [['b', 100, 100, 1, 0.5, 0]], en: [], cars: [] });
    expect(c.clouds).toHaveLength(1);
    c.receive('h', { m: 'state', id: 'b', s: 'alive', x: 100, y: 100, by: 'a' });
    expect(c.clouds).toHaveLength(0);
  });
  it('a lap around a cloud counts either way, and driving back first takes nothing away', () => {
    const back = withCloud();
    back.drive(0, -1.05, 40);
    expect(back.state()).toBe('alive');
    const turn = withCloud();
    turn.drive(0, -0.5, 40);
    turn.drive(-0.5, 0.45, 40);
    expect(turn.state()).toBe('dead'); // 0.95 of a lap from the furthest point back
    turn.drive(0.45, 0.55, 40);
    expect(turn.state()).toBe('alive');
  });
});

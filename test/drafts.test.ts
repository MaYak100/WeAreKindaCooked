import { describe, expect, it } from 'vitest';
import { CODE, Frame, Live, Tele, hazDist, instantiate, TEMPO, resolveKnobs, sampleAll, type Atk, type SampleCtx } from '../src/attacks';
import '../src/attacks/drafts';
import { BOSS_IDS } from '../src/config/bosses';
import { DRAFTS, DRAFT_MODULES } from '../src/config/drafts';
import { ARENA, DIFFICULTY, SIZES } from '../src/config/game';
import { moduleDef, sizesOf } from '../src/config/modules';
import { Rng } from '../src/core/rng';

/** Candidate attacks (played only in the attack lab, /?lab=1). Run one boss: npx vitest run test/drafts.test.ts -t claude */
const ctx: SampleCtx = { boss: (i, t) => ({ x: 200 + i * 60 + Math.sin(t) * 20, y: 120 }), bodies: () => 2, player: () => ({ x: 100, y: 100 }) };
/** A plain check: `expect` is far too slow for something that runs on every shape of every frame. */
const must = (ok: boolean, why: string) => { if (!ok) throw new Error(why); };
const men = [{ id: 'a', x: 100, y: 60, vx: 80, vy: 0, a: 0 }, { id: 'b', x: 330, y: 190, vx: 0, vy: -90, a: -1.57 }];

for (const boss of BOSS_IDS) describe(`drafts of ${boss}`, () => {
  const mine = DRAFTS.filter((d) => d.boss === boss);
  it('ids are unique, the texts are there, new modules carry the boss id', () => {
    expect(new Set(mine.map((d) => d.id)).size).toBe(mine.length);
    for (const d of mine) {
      expect(d.name && d.idea, d.id).toBeTruthy();
      expect(CODE[d.move.mod], `${d.id}: no code for ${d.move.mod}`).toBeTruthy();
      expect(moduleDef(d.move.mod), `${d.id}: no data for ${d.move.mod}`).toBeTruthy();
      if (DRAFT_MODULES[d.move.mod]) expect(d.move.mod.startsWith(boss + '_'), d.move.mod).toBe(true);
    }
  });
  it('the tier changes tempo only', () => {
    for (const d of mine) for (const knobs of [moduleDef(d.move.mod).knobs, d.move.knobs ?? {}]) for (const [k, v] of Object.entries(knobs))
      if (Array.isArray(v) || (v as any)?.size?.some(Array.isArray)) expect(TEMPO, `${d.id}: ${k} must not depend on the tier`).toContain(k);
  });
  it('run in every size at every tempo: no NaN, a warning before every hit, the same on every client, an honest length', () => {
    const f = new Frame();
    for (const d of mine) for (const size of sizesOf(d.move)) for (const I of [0, 0.6, 1.2]) for (const seed of [1, 2]) {
      const who = `${d.id} ${size} I=${I}`, def = moduleDef(d.move.mod);
      const e: Atk = { id: 1, mod: d.move.mod, t: 10, seed: 40 + seed, p: resolveKnobs(def, d.move.knobs, I, new Rng(seed), size), bi: 0, d: { k: {} } };
      const h: any = { now: 10, rng: new Rng(seed), targets: () => men, clouds: () => [], boss: ctx.boss, patch: (q: Atk, k: number, v: number[]) => { q.d.k[k] = v; }, dash: () => {}, hold: () => {}, spawn: () => {}, clearExcept: () => {} };
      CODE[e.mod].plan?.(h, e, e.p, new Rng(seed));
      const inst = instantiate(e, ctx);
      expect(inst.dur, who).toBeGreaterThan(0.5);
      const other = instantiate(JSON.parse(JSON.stringify(e)), { ...ctx, boss: () => ({ x: 1, y: 1 }) });
      expect(other.dur, who).toEqual(inst.dur);
      const end = Math.min(isFinite(inst.dur) ? inst.dur + 1 : 20, 40);
      let last = 0, hurt = false;
      for (let t = 0; t < end; t += 0.05) {
        h.now = e.t + t;
        CODE[e.mod].tick?.(h, e, e.p, t);
        sampleAll([{ e, inst, fresh: true }], e.t + t, f);
        for (const z of f.haz) {
          must(Number.isFinite(hazDist(z, 100, 100)), `${who} ${z.k}: not a number`);
          if (z.s === Live) { must(t >= DIFFICULTY.minTelegraph - 0.051, `${who}: hurts with no warning, ${t.toFixed(2)} s in`); last = t; hurt = true; }
          if (z.s === Tele) must(z.p >= 0 && z.p <= 1.001, `${who}: telegraph progress ${z.p}`);
        }
        if (f.forces.length || f.solids.length || f.dark || f.inset.some(Boolean)) last = t;
        const out = { x: 0, y: 0 }; f.pushAt(ARENA.w / 3, ARENA.h / 3, out);
        must(Number.isFinite(out.x + out.y), `${who}: push is not a number`);
      }
      // Things simulated by the host (spawn) show nothing here; everything else must be dangerous at some point.
      if (!CODE[e.mod].tick || hurt) expect(hurt || last > 0, `${who}: nothing ever happens`).toBe(true);
      if (isFinite(inst.dur) && hurt) expect(inst.dur - last, `${who}: the length is ${inst.dur.toFixed(1)} s but the screen is empty after ${last.toFixed(1)} s`).toBeLessThan(2);
    }
  }, 60000); // many candidates in every size and tempo: slow on a busy machine
  it('a size changes something', () => {
    for (const d of mine) {
      const all = sizesOf(d.move), def = moduleDef(d.move.mod);
      const ps = all.map((s) => JSON.stringify(resolveKnobs(def, d.move.knobs, 0.5, new Rng(1), s)));
      expect(new Set(ps).size, `${d.id}: sizes ${all.join(', ')} are the same`).toBe(all.length);
      for (const s of SIZES) resolveKnobs(def, d.move.knobs, 0.5, new Rng(1), s);
    }
  });
});

describe('Lockdown', () => {
  it('whoever is locked in a box gets no second one', () => {
    const def = moduleDef('defender_lockdown');
    const run = (where: (t: number) => number) => {
      const e: Atk = { id: 1, mod: 'defender_lockdown', t: 0, seed: 5, p: resolveKnobs(def, {}, 0.5, new Rng(1), 'heavy'), bi: 0, d: { k: {} } };
      const me = { id: 'a', x: 200, y: 120, vx: 0, vy: 0, a: 0 };
      const h: any = { now: 0, rng: new Rng(3), targets: () => [me], clouds: () => [], boss: ctx.boss, patch: (q: Atk, k: number, v: number[]) => { q.d.k[k] = v; }, dash: () => {}, hold: () => {}, spawn: () => {}, clearExcept: () => {} };
      CODE[e.mod].plan?.(h, e, e.p, new Rng(3));
      for (let t = 0; t < 6; t += 0.05) { me.x = where(t); h.now = t; CODE[e.mod].tick?.(h, e, e.p, t); }
      return e.d.k;
    };
    const stayed = run(() => 200), left = run((t) => (t < 0.5 ? 200 : 420));
    expect(stayed[0]).toHaveLength(2);
    expect(stayed[1]).toEqual([]);
    expect(left[1]).toHaveLength(2);
  });
});

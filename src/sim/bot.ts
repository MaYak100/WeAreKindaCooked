import { ARENA, BOSS, CAR, LAP } from '../config/game';
import { Frame, Live, Tele, hazDist, sampleAll } from '../attacks';
import { clamp, hypot, wrapAngle } from '../core/math';
import { HARD, type Client } from './client';
import { stepCar, type CarInput } from './car';

/**
 * Autopilot for balance runs and multiplayer smoke tests (?bot=1). It plans ~1.4 s ahead with the same
 * deterministic attack code the game uses. `skill` adds reaction lag and noise.
 */
export class Bot {
  private plan: CarInput = { steer: 0, drift: false, ability: false };
  private nextAt = 0;
  private frames: Frame[] = [];
  constructor(private c: Client, private react = 0.12, private noise = 4, private horizon = 1.45, /** Likes to circle the boss. */ private orbit = false) {}

  private static PLANS = (() => {
    const out: { s1: number; d1: boolean; s2: number; s3: number }[] = [];
    for (const s1 of [-1, 0, 1]) for (const s2 of [-1, 0, 1]) for (const s3 of [-1, 0, 1]) {
      out.push({ s1, d1: false, s2, s3 });
      if (s1) out.push({ s1, d1: true, s2, s3 });
    }
    return out;
  })();

  think(now: number): CarInput {
    if (now < this.nextAt) return this.plan;
    this.nextAt = now + this.react;
    const c = this.c, H = this.horizon, N = Math.round(H * 7.6);
    for (let i = 0; i < N; i++) {
      const f = (this.frames[i] ??= new Frame());
      const dt = ((i + 1) / N) * H;
      sampleAll(c.running, now + dt, f);
      // Streamed entities: assume they keep coming at us.
      if (c.frame.haz.length) for (const h of c.frame.haz) if (h.st === 'missile' || h.st === 'stalker' || h.st === 'worm' || h.st === 'trail' || h.st === 'collector') {
        const m = h.k === 'circle' && h.st !== 'trail';
        f.haz.push(m ? { ...h, s: Live, x: h.x + Math.cos(Number(h.v)) * dt * 70, y: h.y + Math.sin(Number(h.v)) * dt * 70, r: h.r + dt * 8 } : h);
      }
    }
    // Revive: orbit the nearest cloud.
    let goal: { x: number; y: number; r: number } | null = null;
    for (const k of c.clouds) if (k.id !== c.selfId && (!goal || hypot(k.x - c.car.x, k.y - c.car.y) < hypot(goal.x - c.car.x, goal.y - c.car.y))) goal = { x: k.x, y: k.y, r: 30 };

    const dir = Math.sign(c.lapNow.p) || 1, body = c.lapNow.body;
    let best = Infinity;
    for (const p of Bot.PLANS) {
      const car = { ...c.car };
      let cost = p.d1 ? 1 : 0, around = 0, last: number | null = null;
      const sub = 4, step = H / N / sub, push = { x: 0, y: 0 };
      for (let i = 0; i < N; i++) {
        const f = this.frames[i], t = ((i + 1) / N) * H;
        const b = { l: f.inset[0], t: f.inset[1], r: ARENA.w - f.inset[2], b: ARENA.h - f.inset[3] };
        const inp = t < 0.45 ? { steer: p.s1, drift: p.d1, ability: false } : { steer: t < H * 0.62 ? p.s2 : p.s3, drift: false, ability: false };
        for (let s = 0; s < sub; s++) { f.pushAt(car.x, car.y, push); stepCar(car, inp, c.stats, step, HARD, f.solids, push); }
        const w = 1.25 - t / H / 1.6;
        for (const h of f.haz) {
          if (h.s === 2) continue;
          const d = hazDist(h, car.x, car.y) - CAR.hitRadius;
          if (h.s === Live) { if (d < this.noise) cost += (h.drain ? 60 : 130) * w * clamp(1 - d / this.noise, 0.15, 1); else if (d < 14) cost += (14 - d) * 0.25 * w; }
          else if (h.s === Tele && h.p > 0.15 && h.st !== 'path' && d < 6) cost += (h.drain ? 5 : 2.5) * w;
        }
        const edge = Math.min(car.x - b.l, b.r - car.x, car.y - b.t, b.b - car.y);
        if (edge < 0) cost += 55 * w;
        if (edge < 26) cost += (26 - edge) * 0.14;
        if (this.orbit && !goal) {
          const b = c.bossAt(body, now + t), dx = car.x - b.x, dy = car.y - b.y, d = hypot(dx, dy), a = Math.atan2(dy, dx);
          if (last !== null && d > BOSS.push.reach && d < LAP.radius) around += wrapAngle(a - last) * dir;
          last = a;
          cost += Math.max(0, d - 60) * 0.03 + (d < BOSS.push.reach + 4 ? 2 : 0);
        }
        if (goal) cost += Math.abs(hypot(car.x - goal.x, car.y - goal.y) - goal.r) * 0.06;
      }
      cost += hypot(car.x - ARENA.w / 2, (car.y - ARENA.h / 2) * 1.5) * 0.012;
      cost -= around * 9;
      cost += Math.random() * 0.8;
      if (cost < best) { best = cost; this.plan = { steer: p.s1, drift: p.d1, ability: false }; }
    }
    this.plan.ability = best > 120;
    return this.plan;
  }
}

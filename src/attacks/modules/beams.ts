import { define } from '../engine';
import { Live, Tele, type Frame } from '../frame';
import { H, TAU, W, chase, clamp, clamp01, dots, everyone, fold, heading, hypot, inTurn, pickTarget, round1, slot, strike } from '../util';

const r2 = (v: number) => Math.round(v * 100) / 100;

define('beams', {
  make(e, p, rng, ctx) {
    const n = Math.round(p.n), a0 = rng.angle(), dir = rng.sign();
    return {
      dur: p.tele + p.live + 0.3,
      sample(t, f) {
        const b = ctx.boss(e.bi, e.t + t);
        strike(t, p.tele, p.live, 0.3, (s, k) => {
          const q = s === Tele ? 0 : s === Live ? k : p.live;
          // Static while it telegraphs, then it spins up smoothly.
          const a = a0 + dir * p.om * (q - 0.6 * (1 - Math.exp(-q / 0.6)));
          for (let i = 0; i < n; i++) f.ray(b.x, b.y, a + (i * TAU) / n, 16, 540, p.w, s, k);
          if (s === Tele) f.mark('swirl', { x: b.x, y: b.y, r: 34, p: k, v: dir });
        });
      },
    };
  },
});

define('star', {
  make(e, p, rng, ctx) {
    const n = Math.round(p.n), count = Math.round(p.count), st = p.st || 'beam';
    // Narrow at the boss, wide far away: `w2` is the half width 250 px from it.
    const far = p.w2 ? p.w + ((p.w2 - p.w) * 540) / 250 : 0;
    const bursts: number[] = [];
    let a = rng.angle();
    for (let i = 0; i < count; i++) {
      bursts.push(a);
      a += (Math.PI / n) * rng.range(0.75, 1.25) * rng.sign();
    }
    // om: the whole star turns slowly, from the first moment of the warning on; it strikes where it has got to.
    const turn = p.om ? p.om * rng.sign() : 0;
    return {
      dur: (count - 1) * p.every + p.tele + p.live + 0.25,
      sample(t, f) {
        const b = ctx.boss(e.bi, e.t + t); // attached to the boss
        bursts.forEach((a0, i) => strike(t - i * p.every, p.tele, p.live, 0.25, (s, k) => {
          const a1 = a0 + turn * (t - i * p.every);
          for (let j = 0; j < n; j++) f.ray(b.x, b.y, a1 + (j * TAU) / n, 0, 540, p.w, s, k, st, far);
        }));
      },
    };
  },
});

define('cut', {
  make(e, p, rng, ctx) {
    const n = Math.round(p.n), count = Math.round(p.count);
    const tele = p.spin + p.arm;
    const sets = Array.from({ length: count }, (_, i) => {
      const b = ctx.boss(e.bi, e.t + i * p.every);
      const base = rng.angle(), dir = rng.sign();
      return Array.from({ length: n }, (_, j) => ({
        // One line always goes near the boss, the others spread out.
        x: j === 0 ? b.x : rng.range(W * 0.2, W * 0.8), y: j === 0 ? b.y : rng.range(H * 0.24, H * 0.76),
        a: base + (j * Math.PI) / n + rng.range(-0.2, 0.2), dir,
      }));
    });
    return {
      dur: (count - 1) * p.every + tele + p.live + 0.25,
      sample(t, f) {
        sets.forEach((set, i) => strike(t - i * p.every, tele, p.live, 0.25, (s, k) => {
          const u = s === Tele ? clamp01((k * tele) / p.spin) : 1;
          const rest = (1 - u) * (1 - u) * p.turns;
          // Thin while it rotates; thickens only after it has stopped.
          const q = s === Tele ? (u < 1 ? 0.12 * u : 0.15 + 0.85 * clamp01((k * tele - p.spin) / p.arm)) : k;
          for (const l of set) {
            const a = l.a + l.dir * rest, c = Math.cos(a) * 540, z = Math.sin(a) * 540;
            f.beam(l.x - c, l.y - z, l.x + c, l.y + z, p.w, s, q, 'cut');
          }
        }));
      },
    };
  },
});

define('cone', {
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) {
      if (e.d.k[i] || t < i * p.every) continue;
      const tg = chase(h, e, h.rng), b = h.boss(e.bi, h.now);
      h.hold(e.bi, e.t + i * p.every + p.tele + p.live);
      h.patch(e, i, [tg ? Math.atan2(tg.y - b.y, tg.x - b.x) : h.rng.angle(), round1(b.x), round1(b.y)]);
    }
  },
  make(e, p) {
    const count = Math.round(p.count);
    return {
      dur: (count - 1) * p.every + p.tele + p.live + 0.15,
      sample(t, f) {
        for (let i = 0; i < count; i++) {
          const k0 = e.d.k[i];
          if (k0) strike(t - i * p.every, p.tele, p.live, 0.15, (s, k) => f.sector(k0[1], k0[2], p.reach, k0[0] - p.span / 2, p.span, s, k));
        }
      },
    };
  },
});

define('sniper', {
  // one: a single player at random instead of everybody.
  plan(h, e, p, rng) { if (p.one) { const q = pickTarget(h, rng); e.d.tg = q ? [q.id] : []; } else everyone(h, e, rng); },
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) e.d.tg!.forEach((id, j) => {
      if (e.d.k[slot(i, j)] || t < i * p.every + j * p.stagger + p.track) return;
      const q = h.targets().find((z) => z.id === id), b = h.boss(e.bi, h.now);
      if (q) h.patch(e, slot(i, j), [Math.round(Math.atan2(q.y - b.y, q.x - b.x) * 1000) / 1000, round1(Math.hypot(q.x - b.x, q.y - b.y))]);
    });
  },
  make(e, p, _rng, ctx) {
    const count = Math.round(p.count), side = Math.round(p.side), tg = e.d.tg || [];
    return {
      dur: (count - 1) * p.every + Math.max(0, tg.length - 1) * p.stagger + p.track + p.lock + p.live + 0.25,
      sample(t, f) {
        const b = ctx.boss(e.bi, e.t + t);
        for (let i = 0; i < count; i++) for (let j = 0; j < tg.length; j++) {
          const s0 = t - i * p.every - j * p.stagger, k0 = e.d.k[slot(i, j)];
          if (s0 < 0) continue;
          if (!k0) {
            const u = clamp01(s0 / p.track), q = ctx.player(tg[j]);
            if (s0 > p.track + 0.4 || !q) continue;
            f.mark('line', { x: b.x, y: b.y, x2: q.x, y2: q.y, p: u });
            f.mark('reticle', { x: q.x, y: q.y, r: 20 - 8 * u, p: u, pid: tg[j] });
            continue;
          }
          // The strike is timed from the planned lock, so a late packet never makes the warning shorter than it looks.
          // The direction is locked, the beam itself stays attached to the boss.
          strike(s0 - p.track, p.lock, p.live, 0.25, (s, k) => {
            for (let m = -side; m <= side; m++) f.ray(b.x, b.y, k0[0] + m * p.sideA, 14, 560, m ? p.w * 0.7 : p.w, s, Math.max(k, 0.12));
            if (s === Tele) f.mark('reticle', { x: b.x + Math.cos(k0[0]) * k0[1], y: b.y + Math.sin(k0[0]) * k0[1], r: 12, p: 1, v: 1 });
          });
        }
      },
    };
  },
});

define('tether', {
  make(e, p, rng, ctx) {
    const cycle = p.tele + p.on + p.off, count = Math.round(p.count), spare = rng.angle();
    const twins = (t: number) => { const a = ctx.boss(0, t); return [a, ctx.bodies() > 1 ? ctx.boss(1, t) : a]; };
    // through: the line goes on through both twins to the arena edges and turns with them. Twins closer than 20 px have no direction
    // between them: then it keeps the one it had when its warning began.
    const dirs = Array.from({ length: count }, (_, i) => { const [a, b] = twins(e.t + i * cycle); return hypot(b.x - a.x, b.y - a.y) < 20 ? spare : Math.atan2(b.y - a.y, b.x - a.x); });
    return {
      dur: cycle * count - p.off + 0.3,
      sample(t, f) {
        const i = Math.floor(t / cycle);
        if (i >= count) return;
        const [a, b] = twins(e.t + t);
        if (p.through) {
          const g = hypot(b.x - a.x, b.y - a.y) < 20 ? dirs[i] : Math.atan2(b.y - a.y, b.x - a.x);
          const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, c = Math.cos(g) * 540, n = Math.sin(g) * 540;
          strike(t - i * cycle, p.tele, p.on, 0.3, (s, k) => f.beam(mx - c, my - n, mx + c, my + n, p.w, s, k, 'tether'));
          return;
        }
        if (hypot(a.x - b.x, a.y - b.y) < 20) return;
        strike(t - i * cycle, p.tele, p.on, 0.3, (s, k) => f.beam(a.x, a.y, b.x, b.y, p.w, s, k, 'tether'));
      },
    };
  },
});

define('radar', {
  make(e, p, rng, ctx) {
    const a0 = rng.angle(), dir = rng.sign();
    return {
      dur: p.tele + p.live + 0.3,
      sample(t, f) {
        const b = ctx.boss(e.bi, e.t + t);
        strike(t, p.tele, p.live, 0.3, (s, k) => {
          const q = s === Tele ? 0 : s === Live ? k : p.live;
          const a = a0 + dir * p.om * (q - 0.6 * (1 - Math.exp(-q / 0.6)));
          f.sector(b.x, b.y, 540, a + p.safe / 2, TAU - p.safe, s, k).drain = true;
          if (s !== Live || k < 1) f.mark('swirl', { x: b.x + Math.cos(a) * 60, y: b.y + Math.sin(a) * 60, r: 16, p: clamp(k, 0, 1), v: dir });
        });
      },
    };
  },
});

/**
 * Drive Wiper (CCleaner): a thick bar pivots in an arena corner and sweeps the whole quarter-plane (that is the whole arena) from one wall
 * to the other, and back if `count` > 1. Its only hole is a gap at radius R from the corner, shown as a dotted arc: be on that arc when
 * the bar passes. Every pass the gap moves to another radius, reachable in the time of one pass.
 */
define('wiper', {
  make(_e, p, rng) {
    const corner = rng.int(0, 3), cx = corner & 1 ? W : 0, cy = corner & 2 ? H : 0;
    const ax = cx ? Math.PI : 0, ay = cy ? (cx ? Math.PI * 1.5 : -Math.PI / 2) : Math.PI / 2;
    const [a0, a1] = rng.chance(0.5) ? [ax, ay] : [ay, ax];
    const n = Math.round(p.count), T = Math.PI / 2 / p.om;
    const R: number[] = [rng.range(100, 220)];
    for (let i = 1; i < n; i++) R.push(fold(R[i - 1] + rng.sign() * rng.range(60, 100), 90, 230));
    const start = (i: number) => p.tele + i * (T + p.rest);
    const end = start(n - 1) + T;
    const arc = (f: Frame, r: number, k: number) =>
      dots(f, 14, k, (u) => { const a = ax + (ay - ax) * u; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
    return {
      dur: end + 0.25,
      sample(t, f) {
        // Which pass: the bar rests at the wall before each one (the telegraph before the first).
        let i = 0;
        while (i < n - 1 && t > start(i) + T) i++;
        const u = clamp01((t - start(i)) / T);
        const from = i % 2 ? a1 : a0, to = i % 2 ? a0 : a1;
        const a = from + (to - from) * u, r = R[i], g = p.gap / 2;
        strike(t, p.tele, end - p.tele, 0.25, (s, k) => {
          f.ray(cx, cy, a, 0, r - g, p.w, s, k);
          f.ray(cx, cy, a, r + g, 600, p.w, s, k);
        });
        if (t > end) return;
        arc(f, r, 1);
        if (i < n - 1 && u > 0.5) arc(f, R[i + 1], 0.4); // where the next gap will be
      },
    };
  },
});

/** Behavior Forecast: a huge sector opens from just in front of a car along its heading. Only a sharp turn or a U-turn gets out. */
define('forecast', {
  plan(h, e, _p, rng) { everyone(h, e, rng); },
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) {
      if (e.d.k[i] || t < i * p.every) continue;
      const q = inTurn(h, e, i), a = q ? heading(q) : h.rng.angle();
      const x = q ? q.x : h.rng.range(90, W - 90), y = q ? q.y : h.rng.range(60, H - 60);
      h.patch(e, i, [round1(x + Math.cos(a) * p.off), round1(y + Math.sin(a) * p.off), r2(a)]);
    }
  },
  make(e, p) {
    const count = Math.round(p.count);
    return {
      dur: (count - 1) * p.every + p.tele + p.live + 0.15,
      sample(t, f) {
        for (let i = 0; i < count; i++) {
          const v = e.d.k[i];
          if (v) strike(t - i * p.every, p.tele, p.live, 0.15, (s, k) => {
            f.sector(v[0], v[1], 540, v[2] - p.span / 2, p.span, s, k);
            if (s === Tele) f.mark('line', { x: v[0] - Math.cos(v[2]) * p.off, y: v[1] - Math.sin(v[2]) * p.off, x2: v[0] + Math.cos(v[2]) * 60, y2: v[1] + Math.sin(v[2]) * 60, p: 1 - k });
          });
        }
      },
    };
  },
});

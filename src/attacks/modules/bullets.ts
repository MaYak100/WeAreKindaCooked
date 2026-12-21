import { GRAVITY, WAYS } from '../../config/game';
import type { Rng } from '../../core/rng';
import { define } from '../engine';
import { Fade, Live, Tele, type Frame } from '../frame';
import { H, TAU, W, ahead, axRect, clamp, clamp01, dots, exitDist, farCorner, flyTo, fold, hypot, pickTarget, round1, strike, surge } from '../util';

define('stream', {
  plan(h, e, p, rng) { if (p.aim === 'player') { const t = pickTarget(h, rng); e.d.tg = t ? [t.id] : []; } },
  tick(h, e, p, t) {
    if (p.aim !== 'player') return;
    // Re-aim (snapshot) shortly before each volley.
    for (let i = 0; i < Math.round(p.count); i++) {
      if (e.d.k[i] || t < p.tele + i * p.every - 0.4) continue;
      const tg = h.targets().find((q) => q.id === e.d.tg![0]) ?? pickTarget(h, h.rng);
      const bx = e.anc![i * 2], by = e.anc![i * 2 + 1];
      h.patch(e, i, [tg ? Math.atan2(tg.y - by, tg.x - bx) : h.rng.angle()]);
    }
  },
  make(e, p, rng, ctx) {
    const n = Math.round(p.n), count = Math.round(p.count);
    const full = p.arc > 6.2;
    const a0 = rng.angle();
    const split = Math.round(p.split || 0), splitT = p.splitT || 0.9;
    const org = Array.from({ length: count }, (_, i) => ctx.boss(e.bi, e.t + p.tele + i * p.every));
    // Slow bullets live until they have left the arena.
    const life = p.ret || Math.min(16, (Math.max(...org.map((o) => farCorner(o.x, o.y))) + 24) / p.v);
    // Freezing: emission and flight both run on a clock that stops periodically.
    const fe = p.freeze || 0, ff = p.freezeFor || 0;
    const clock = (t: number) => {
      if (!fe) return t;
      const s = Math.max(0, t - p.tele), c = fe + ff, i = Math.floor(s / c);
      return Math.min(t, p.tele) + i * fe + Math.min(s - i * c, fe);
    };
    const angle = (i: number, j: number) => {
      const base = (e.d.k[i]?.[0] ?? a0) + (p.aim === 'player' ? 0 : i * p.step);
      return base + (full ? (j * TAU) / n : n > 1 ? (j / (n - 1) - 0.5) * p.arc : 0);
    };
    // The length is the moment the last bullet is out of the arena, not the moment one could have reached the far corner.
    // Aimed volleys are not known yet, and bullets that return, bounce or split stay longer: for those the estimate stands.
    let last = p.tele + (count - 1) * p.every + p.seq * n + life;
    if (p.aim !== 'player' && !p.ret && !p.bounce && !split) {
      last = p.tele;
      for (let i = 0; i < count; i++) for (let j = 0; j < n; j++) {
        const g = angle(i, j), o = org[i];
        let out = 0;
        for (let q = 0; q <= life; q += 0.1) {
          const z = flyTo(o.x + Math.cos(g) * 16, o.y + Math.sin(g) * 16, g, p.v, q, p as any);
          if (z.x > -20 && z.y > -20 && z.x < W + 20 && z.y < H + 20) out = q + 0.1;
        }
        last = Math.max(last, p.tele + i * p.every + j * p.seq + out);
      }
    }
    const real = fe ? last + Math.ceil((last - p.tele) / fe) * ff : last;
    return {
      dur: real,
      sample(t0, f) {
        const t = clock(t0);
        const frozen = fe > 0 && t0 > p.tele && t < p.tele + (t0 - p.tele) - 1e-3 && clock(t0 + 0.02) === t;
        const st = frozen ? 'frozen' : 'bullet';
        if (t < p.tele) {
          const k = t / p.tele, b = ctx.boss(e.bi, e.t + t);
          if (p.aim !== 'player' || e.d.k[0]) for (let j = 0; j < n; j++) {
            const a = angle(0, j);
            f.ray(b.x, b.y, a, 22, 22 + 50 * k, p.r, Tele, k, 'path');
          }
        }
        for (let i = 0; i < count; i++) {
          const s = t - p.tele - i * p.every;
          if (s < 0) break;
          if (p.aim === 'player' && !e.d.k[i]) continue;
          const o = org[i];
          for (let j = 0; j < n; j++) {
            const q = s - j * p.seq;
            if (q < 0 || q > life) continue;
            const a = angle(i, j);
            if (split && q > splitT) {
              const c = flyTo(o.x, o.y, a, p.v, splitT, p as any);
              const cx = c.x, cy = c.y;
              for (let m = 0; m < split; m++) {
                const z = flyTo(cx, cy, a + (m - (split - 1) / 2) * 0.55, p.v, q - splitT, { r: p.r });
                if (!z.gone) f.bullet(z.x, z.y, z.r, 1, st);
              }
              continue;
            }
            const z = flyTo(o.x + Math.cos(a) * 16, o.y + Math.sin(a) * 16, a, p.v, q, p as any);
            if (!z.gone) f.bullet(z.x, z.y, z.r, q, st);
          }
        }
      },
    };
  },
});

define('rain', {
  make(_e, p, rng) {
    // ways: 1 from one side, 2 from two opposite sides (the numbers are tuned for it), 3 from two perpendicular sides,
    // 4 every bullet from a random side of the four. The more ways, the fewer bullets (WAYS).
    const ways = Math.round(p.ways || 2);
    const ax0 = p.axis < 0 ? rng.int(0, 1) : p.axis; // direction of flight
    const long = (ax: number) => (ax === 0 ? W : H), across = (ax: number) => (ax === 0 ? H : W);
    const lanes = (ax: number) => Math.floor(across(ax) / p.lane), off = (ax: number) => (across(ax) - lanes(ax) * p.lane) / 2;
    // Two perpendicular sides: which end each axis starts from is random.
    const ends = ways === 3 ? [rng.int(0, 1), rng.int(0, 1)] : [0, 0];
    const shots: { t: number; c: number; d: number; ax: number }[] = [];
    let last = -1;
    const gap = (p.every * (p.thin || 1)) / WAYS.keep(ways, 2), n = Math.floor(p.live / gap);
    for (let i = 0; i < n; i++) {
      const ax = ways === 4 ? rng.int(0, 1) : ways === 3 ? (ax0 + i) % 2 : ax0;
      // Flight across the short side passes a long row of lanes: two bullets a step.
      for (let q = 0; q < (ax === 1 ? 2 : 1); q++) {
        let l = rng.int(0, lanes(ax) - 1);
        if (l === last) l = (l + 2) % lanes(ax);
        last = l;
        // Opposite directions use interleaved half-lanes, so they never form a moving wall together.
        const d = ways === 4 ? rng.int(0, 1) : ways === 2 ? (i + q) % 2 : ends[ax];
        shots.push({ t: p.tele + i * gap + rng.range(0, gap * 0.5), c: off(ax) + (l + (d ? 0.75 : 0.25)) * p.lane, d, ax });
      }
    }
    /** The sides bullets come from: [axis, far side]. */
    const from = ways === 4 ? [[0, 0], [0, 1], [1, 0], [1, 1]] : ways === 3 ? [[ax0, ends[ax0]], [1 - ax0, ends[1 - ax0]]] : ways === 2 ? [[ax0, 0], [ax0, 1]] : [[ax0, 0]];
    return {
      // Until the last bullet is out, not until the last one could have been fired: a thin rain ends earlier.
      dur: shots.reduce((m, q) => Math.max(m, q.t + (long(q.ax) + 20) / p.v), p.tele + (long(ax0) + 20) / p.v),
      sample(t, f) {
        if (t < p.tele) {
          const k = t / p.tele;
          for (const [ax, d] of from) {
            const L = long(ax), len = across(ax);
            axRect(f, ax, d ? L - 3 : 3, len / 2, 3, len / 2, Tele, k, 'strip');
            for (let i = 1; i < 6; i++) f.mark('flow', ax === 0 ? { x: d ? L - 18 : 18, y: (i * len) / 6, x2: d ? -1 : 1, y2: 0, p: k } : { x: (i * len) / 6, y: d ? L - 18 : 18, x2: 0, y2: d ? -1 : 1, p: k });
          }
        }
        for (const q of shots) {
          const s = t - q.t;
          if (s < 0) continue;
          const d = -6 + p.v * s, L = long(q.ax);
          if (d > L + 10) continue;
          const a = q.d ? L - d : d;
          if (q.ax === 0) f.bullet(a, q.c, p.r, 1, 'bullet'); else f.bullet(q.c, a, p.r, 1, 'bullet');
        }
      },
    };
  },
});

define('zip', {
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) {
      if (e.d.k[i] || t < i * p.every) continue;
      const tg = pickTarget(h, h.rng), b = h.boss(e.bi, h.now);
      const to = tg ? ahead(tg, 0.5) : [h.rng.range(40, W - 40), h.rng.range(40, H - 40)];
      const x = clamp(to[0] + h.rng.range(-30, 30), 24, W - 24), y = clamp(to[1] + h.rng.range(-30, 30), 24, H - 24);
      h.patch(e, i, [round1(b.x), round1(b.y), round1(x), round1(y)]);
    }
  },
  make(e, p, rng) {
    const count = Math.round(p.count), n = Math.round(p.n), m = Math.round(p.m);
    const flyT = p.dist / p.v, deep = p.depth > 1;
    const a0 = Array.from({ length: count }, () => [rng.angle(), rng.angle()]);
    const tele2 = Math.max(0.5, p.tele * 0.75);
    const one = p.fly + p.tele + flyT + (deep ? tele2 + flyT : 0) + 0.2;
    const burst = (f: Frame, x: number, y: number, t: number, tele: number, cnt: number, a: number, r: number, dist: number, stop: boolean) => {
      strike(t, tele, 0.14, 0.2, (s, k) => f.circle(x, y, r, s, k, 'zone'));
      for (let j = 0; j < cnt; j++) {
        const g = a + (j * TAU) / cnt;
        if (t < tele) f.ray(x, y, g, r, dist, p.r, Tele, Math.max(0, t / tele) * 0.6, 'path');
        else {
          const q = t - tele;
          if (q > dist / p.v && stop) continue;
          const d = p.v * q;
          if (d > dist + 4) continue;
          f.bullet(x + Math.cos(g) * d, y + Math.sin(g) * d, p.r, 1, 'frag');
        }
      }
    };
    return {
      dur: (count - 1) * p.every + one,
      sample(t, f) {
        for (let i = 0; i < count; i++) {
          const k = e.d.k[i], s = t - i * p.every;
          if (!k || s < 0) continue;
          if (s < p.fly) {
            const u = s / p.fly;
            f.mark('lob', { x: k[0] + (k[2] - k[0]) * u, y: k[1] + (k[3] - k[1]) * u - Math.sin(u * Math.PI) * 26, r: 5, p: u });
            f.circle(k[2], k[3], p.burst, Tele, 0.02, 'zone');
            continue;
          }
          burst(f, k[2], k[3], s - p.fly, p.tele, n, a0[i][0], p.burst, p.dist, deep);
          if (deep) {
            const q = s - p.fly - p.tele - flyT;
            if (q >= 0) for (let j = 0; j < n; j++) {
              const g = a0[i][0] + (j * TAU) / n;
              const x = k[2] + Math.cos(g) * p.dist, y = k[3] + Math.sin(g) * p.dist;
              if (x < 4 || y < 4 || x > W - 4 || y > H - 4) continue;
              burst(f, x, y, q, tele2, m, a0[i][1] + j, p.burst * 0.6, p.dist * 0.75, false);
            }
          }
        }
      },
    };
  },
});

define('turret', {
  plan(h, e, p, rng) {
    const pts: number[] = [];
    const ts = h.targets(), b = h.boss(e.bi, h.now);
    for (let i = 0; i < Math.round(p.count); i++) {
      let best = [W / 2, H / 2], bs = -1;
      for (let q = 0; q < 14; q++) {
        const x = rng.range(34, W - 34), y = rng.range(34, H - 34);
        let d = hypot(x - b.x, y - b.y) * 0.8;
        for (const g of ts) d = Math.min(d, hypot(x - g.x, y - g.y));
        for (let z = 0; z < pts.length; z += 2) d = Math.min(d, hypot(x - pts[z], y - pts[z + 1]) * 0.8);
        if (d > bs) { bs = d; best = [x, y]; }
      }
      pts.push(round1(best[0]), round1(best[1]));
    }
    e.d.k[0] = pts;
  },
  make(e, p, rng) {
    const pts = e.d.k[0] || [], arms = Math.round(p.arms), shots = Math.floor(p.live / p.every);
    const a0 = Array.from({ length: pts.length / 2 }, () => rng.angle());
    const life = 460 / p.v;
    // Until the last bullet has left the arena, not until the slowest one could have.
    let end = p.live + 0.15;
    for (let i = 0; i < pts.length; i += 2) for (let q = 0; q < shots; q++) for (let j = 0; j < arms; j++)
      end = Math.max(end, q * p.every + (exitDist(pts[i], pts[i + 1], a0[i / 2] + q * p.step + (j * TAU) / arms) + p.r * 2) / p.v);
    return {
      dur: p.tele + end,
      sample(t, f) {
        for (let i = 0; i < pts.length; i += 2) {
          const x = pts[i], y = pts[i + 1], a = a0[i / 2];
          strike(t, p.tele, p.live, 0.4, (s, k) => {
            f.circle(x, y, 7, s, s === Live ? k + 1 : k, 'node', a + t * 2);
            if (s === Tele) for (let j = 0; j < arms; j++) f.ray(x, y, a + (j * TAU) / arms, 8, 8 + 60 * k, p.r, Tele, k, 'path');
          });
          for (let q = 0; q < shots; q++) {
            const s = t - p.tele - q * p.every;
            if (s < 0) break;
            if (s > life) continue;
            for (let j = 0; j < arms; j++) {
              const g = a + q * p.step + (j * TAU) / arms, d = 7 + p.v * s;
              f.bullet(x + Math.cos(g) * d, y + Math.sin(g) * d, p.r, s);
            }
          }
        }
      },
    };
  },
});

define('boomer', {
  make(e, p, rng, ctx) {
    const n = Math.round(p.n), count = Math.round(p.count);
    const ws = Array.from({ length: count }, (_, i) => ({ a: rng.angle(), d: rng.sign(), b: ctx.boss(e.bi, e.t + p.tele + i * p.every) }));
    // The way is an ellipse that starts and ends at the boss. It is walked at an even pace, so a blade never lunges and never hangs.
    // A loop never leaves the arena: towards a near wall it is shorter, and so slower.
    const N = 48, loop: number[] = [], len = [0];
    for (let i = 0; i <= N; i++) {
      const th = Math.PI + (TAU * i) / N;
      loop.push(0.5 + 0.5 * Math.cos(th), 0.5 * p.wide * Math.sin(th));
      if (i) len.push(len[i - 1] + hypot(loop[i * 2] - loop[i * 2 - 2], loop[i * 2 + 1] - loop[i * 2 - 1]));
    }
    const pos = (w: (typeof ws)[0], j: number, u: number): [number, number] => {
      const s = clamp01(u) * len[N];
      let i = 1;
      while (i < N && len[i] < s) i++;
      const k = (s - len[i - 1]) / (len[i] - len[i - 1] || 1);
      const x = loop[i * 2 - 2] + (loop[i * 2] - loop[i * 2 - 2]) * k, y = (loop[i * 2 - 1] + (loop[i * 2 + 1] - loop[i * 2 - 1]) * k) * w.d;
      const a = w.a + (j * TAU) / n, c = Math.cos(a), z = Math.sin(a), far = Math.max(50, Math.min(p.reach, exitDist(w.b.x, w.b.y, a) - p.r - 4));
      return [w.b.x + (c * x - z * y) * far, w.b.y + (z * x + c * y) * far];
    };
    const lead = Math.min(p.tele, 0.9);
    return {
      dur: p.tele + (count - 1) * p.every + p.time,
      sample(t, f) {
        ws.forEach((w, i) => {
          const s = t - p.tele - i * p.every;
          if (s < -lead || s > p.time) return;
          for (let j = 0; j < n; j++) {
            if (s < 0) {
              // The whole loop, out and back, before anything moves.
              dots(f, 22, 1 + s / lead, (u) => pos(w, j, u));
              const z = pos(w, j, 0.03);
              f.circle(z[0], z[1], p.r, Tele, 1 + s / lead, 'blade', t * 10);
            } else {
              const u = s / p.time, z = pos(w, j, u);
              // What is left of the way stays drawn until the blade is home: the same dots, the blade eats them one by one.
              dots(f, 22, 1, (q) => pos(w, j, q), u);
              f.bullet(z[0], z[1], p.r, s, 'blade', t * 12);
            }
          }
        });
      },
    };
  },
});

define('bounce', {
  make(e, p, rng, ctx) {
    const n = Math.round(p.n), tail = Math.round(p.tail);
    const b = ctx.boss(e.bi, e.t + p.tele);
    const a0 = rng.angle();
    const obj = Array.from({ length: n }, (_, i) => {
      // Keep away from axis-parallel directions: those would bounce along one line forever.
      const q = Math.floor(rng.next() * 4) * (Math.PI / 2) + rng.range(0.45, 1.12);
      return { a: q, x: b.x + Math.cos(a0 + (i * TAU) / n) * 30, y: b.y + Math.sin(a0 + (i * TAU) / n) * 30, v: i % 4 };
    });
    const aim = p.aim || 0.65, stop = aim + 0.3;
    const clock = (s: number) => {
      if (!p.fire) return s;
      const c = p.fire + stop, i = Math.floor(s / c);
      return i * p.fire + Math.min(s - i * c, p.fire);
    };
    const at = (o: (typeof obj)[0], q: number): [number, number] =>
      [fold(o.x + Math.cos(o.a) * p.v * q, p.r, W - p.r), fold(o.y + Math.sin(o.a) * p.v * q, p.r, H - p.r)];
    return {
      dur: p.tele + p.live + 0.4,
      sample(t, f) {
        for (const o of obj) {
          if (t < p.tele) {
            const k = t / p.tele;
            f.circle(o.x, o.y, p.r, Tele, k, p.st, o.v);
            dots(f, 12, k, (u) => at(o, u * 1.6));
            continue;
          }
          const s = Math.min(t - p.tele, p.live), q = clock(s);
          const [x, y] = at(o, q);
          const end = t - p.tele - p.live;
          f.circle(x, y, p.r, end > 0 ? 2 : Live, end > 0 ? end / 0.4 : 9, p.st, o.v);
          for (let j = 1; j <= tail; j++) {
            if (q - j * 0.07 < 0) break;
            const [tx, ty] = at(o, q - j * 0.07);
            f.circle(tx, ty, p.r * (1 - (j / (tail + 1)) * 0.55), end > 0 ? 2 : Live, end > 0 ? end / 0.4 : 9, 'tail');
          }
          if (p.fire && end <= 0) {
            const c = p.fire + stop, z = s - Math.floor(s / c) * c - p.fire;
            if (z > 0) strike(z, aim, 0.18, 0.12, (st, k) => {
              f.beam(0, y, W, y, p.w, st, k);
              f.beam(x, 0, x, H, p.w, st, k);
            });
          }
        }
      },
    };
  },
});

define('blade', {
  make(e, p, rng, ctx) {
    const n = Math.round(p.n), a0 = rng.angle(), dir = rng.sign(), ph = rng.angle();
    return {
      dur: p.tele + p.live + 0.3,
      sample(t, f) {
        const b = ctx.boss(e.bi, e.t + t);
        const q = Math.max(0, t - p.tele), R = p.r0 + p.amp * Math.sin(ph + (q * TAU) / p.period);
        strike(t, p.tele, p.live, 0.3, (s, k) => {
          for (let i = 0; i < n; i++) {
            const a = a0 + (i * TAU) / n + dir * p.om * q;
            f.circle(b.x + Math.cos(a) * R, b.y + Math.sin(a) * R, p.r, s, s === Live ? 9 : k, 'blade', t * 14 * dir);
            for (let j = 1; j <= 3; j++) {
              const g = a - dir * j * 0.17;
              f.circle(b.x + Math.cos(g) * R, b.y + Math.sin(g) * R, p.r * (0.75 - j * 0.15), s, s === Live ? 9 : k, 'tail');
            }
            // Where the blade is about to be.
            const g = a + dir * 0.75, R2 = p.r0 + p.amp * Math.sin(ph + ((q + 0.75 / p.om) * TAU) / p.period);
            f.mark('dots', { pts: [b.x + Math.cos(g) * R2, b.y + Math.sin(g) * R2], p: 1 });
          }
        });
      },
    };
  },
});

// ---- Pipeline: packets flow along a pipe that snakes across the arena; you cross the pipe between packets.
function pipePath(rng: Rng): number[] {
  const y0 = rng.range(40, H - 40), x1 = rng.range(W * 0.25, W * 0.4), x2 = rng.range(W * 0.6, W * 0.75);
  const y1 = y0 < H / 2 ? rng.range(H * 0.62, H - 30) : rng.range(30, H * 0.38);
  const y2 = y1 < H / 2 ? rng.range(H * 0.62, H - 30) : rng.range(30, H * 0.38);
  const pts = [-24, y0, x1, y0, x1, y1, x2, y1, x2, y2, W + 24, y2];
  if (rng.chance(0.5)) for (let i = 0; i < pts.length; i += 2) pts[i] = W - pts[i];
  return pts;
}
define('pipe', {
  make(_e, p, rng) {
    const pipes = Array.from({ length: Math.round(p.pipes) }, () => {
      const pts = pipePath(rng), seg: number[] = [];
      let len = 0;
      for (let i = 2; i < pts.length; i += 2) { const l = hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]); seg.push(l); len += l; }
      return { pts, seg, len, off: rng.range(0, p.gap) };
    });
    const at = (q: (typeof pipes)[0], d: number): [number, number] => {
      for (let i = 0; i < q.seg.length; i++) {
        if (d <= q.seg[i] || i === q.seg.length - 1) {
          const u = clamp01(d / q.seg[i]), a = i * 2;
          return [q.pts[a] + (q.pts[a + 2] - q.pts[a]) * u, q.pts[a + 1] + (q.pts[a + 3] - q.pts[a + 1]) * u];
        }
        d -= q.seg[i];
      }
      return [0, 0];
    };
    return {
      dur: p.tele + p.live + 0.15,
      sample(t, f) {
        for (const q of pipes) {
          const m = Math.ceil(q.len / p.gap) + 1, loop = m * p.gap;
          strike(t, p.tele, p.live, 0.15, (s, k) => {
            const run = s === Tele ? 0 : p.v * (s === Live ? k : p.live);
            if (s !== Fade) dots(f, Math.round(q.len / 16), s === Tele ? k : 1, (u) => at(q, u * q.len));
            for (let i = 0; i < m; i++) {
              const d = (i * p.gap + q.off + run) % loop;
              if (d > q.len) continue;
              const [x, y] = at(q, d);
              if (x < -p.r || x > W + p.r || y < -p.r || y > H + p.r) continue;
              f.circle(x, y, p.r, s, k, 'bullet');
            }
          });
        }
      },
    };
  },
});

// ---- Debris: junk flies in from every edge towards the boss, speeding up, and the boss pulls the cars a little too.
/** A point on the arena's edge, `u` from 0 to the perimeter, clockwise from the top left corner, 6 px inside. */
const edgePt = (u: number): [number, number] => {
  if (u < W) return [u, 6];
  if (u < W + H) return [W - 6, u - W];
  if (u < 2 * W + H) return [W - (u - W - H), H - 6];
  return [6, H - (u - 2 * W - H)];
};
define('debris', {
  make(e, p, rng, ctx) {
    const n = Math.round(p.n), count = Math.round(p.count), per = 2 * (W + H);
    const v0 = p.v * 0.25, t1 = (p.v - v0) / p.acc, d1 = ((v0 + p.v) / 2) * t1;
    const dist = (q: number) => (q < t1 ? v0 * q + 0.5 * p.acc * q * q : d1 + p.v * (q - t1));
    const time = (L: number) => (L <= d1 ? (-v0 + Math.sqrt(v0 * v0 + 2 * p.acc * L)) / p.acc : t1 + (L - d1) / p.v);
    const list: { t0: number; x: number; y: number; c: number; s: number; L: number }[] = [];
    let end = 0;
    for (let i = 0; i < count; i++) {
      const t0 = p.tele + i * p.every, b = ctx.boss(e.bi, e.t + t0), off = rng.next();
      for (let j = 0; j < n; j++) {
        const u = ((((j + off + rng.range(-0.25, 0.25)) / n) * per) % per + per) % per;
        const [x, y] = edgePt(u), a = Math.atan2(b.y - y, b.x - x);
        const L = Math.max(10, hypot(b.x - x, b.y - y) - p.eat);
        list.push({ t0, x, y, c: Math.cos(a), s: Math.sin(a), L });
        end = Math.max(end, t0 + time(L));
      }
    }
    return {
      dur: end + 0.05,
      sample(t, f) {
        const b = ctx.boss(e.bi, e.t + t);
        if (t < end) f.pull(b.x, b.y, 330, surge({ v: 0, dv: 0, x: 0 }, t, p.tele, end, -p.g / GRAVITY.drag), 0, clamp01(t / p.tele));
        for (const q of list) {
          const s = t - q.t0;
          if (s < 0) {
            if (s < -p.tele) continue;
            const k = 1 + s / p.tele;
            f.ray(q.x, q.y, Math.atan2(q.s, q.c), 0, 20 + 40 * k, p.r, Tele, k, 'path');
            continue;
          }
          const d = dist(s);
          if (d > q.L) continue;
          f.bullet(q.x + q.c * d, q.y + q.s * d, p.r, 1, 'frag');
        }
      },
    };
  },
});

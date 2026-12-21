import { WAYS } from '../../config/game';
import { define } from '../engine';
import { Fade, Live, Tele } from '../frame';
import { H, TAU, W, axRect, clamp, clamp01, dots, farCorner, fold, gapRing, solidParts, strike, wide } from '../util';

define('ring', {
  make(e, p, rng, ctx) {
    const n = Math.round(p.n), count = Math.round(p.count);
    // ways: 1 every ring the way `dir` says, 2 in turn outwards and inwards, 4 each one at random.
    const ways = Math.round(p.ways || 1);
    const gh = (p.gap * WAYS.gap(ways, 1, p.anyGap || 1)) / 2 / 90;
    const R0 = 22;
    const rings = [] as { t: number; g: number; x: number; y: number; end: number; far: number; inward: boolean }[];
    let g = rng.angle();
    for (let i = 0; i < count; i++) {
      const t = p.tele + i * p.every;
      const inward = ways === 4 ? rng.chance(0.5) : (p.dir < 0) !== (ways === 2 && i % 2 === 1);
      const b = ctx.boss(e.bi, e.t + (i === 0 ? 0 : t));
      // Each next ring moves its gaps, but never further than a car can drive in the meantime.
      if (i > 0) g += rng.sign() * rng.range(0.35, Math.min(Math.PI / Math.max(1, n), 0.75 * p.every));
      const far = inward ? Math.min(p.from, farCorner(b.x, b.y)) : farCorner(b.x, b.y);
      const dist = inward ? far - 12 : far + p.w + 4 - R0;
      const a = p.acc;
      const dur = a > 0 ? (-p.v + Math.sqrt(p.v * p.v + 2 * a * dist)) / a : dist / p.v;
      rings.push({ t, g, x: b.x, y: b.y, end: t + dur, far, inward });
    }
    const rad = (q: (typeof rings)[0], s: number) => {
      const d = p.v * s + 0.5 * p.acc * s * s;
      return q.inward ? q.far - d : R0 + d;
    };
    return {
      dur: Math.max(...rings.map((q) => q.end)),
      sample(t, f) {
        for (const q of rings) {
          const s = t - q.t;
          const lead = Math.min(p.tele, 0.9);
          if (s < -lead || t > q.end) continue;
          if (s < 0) {
            const k = 1 + s / lead;
            gapRing(f, q.x, q.y, rad(q, 0), p.w, n, q.g, gh, Tele, k);
            for (let i = 0; i < n; i++) {
              const base = q.g + (i * TAU) / n;
              dots(f, 12, k, (u) => {
                const r = q.inward ? q.far * (1 - u * 0.9) : R0 + u * (q.far - R0);
                const tt = Math.abs(r - rad(q, 0)) / p.v;
                const a = base + p.rot * tt;
                return [q.x + Math.cos(a) * r, q.y + Math.sin(a) * r];
              });
            }
          } else gapRing(f, q.x, q.y, rad(q, s), p.w, n, q.g + p.rot * s, gh, Live, 9);
        }
      },
    };
  },
});

define('walls', {
  make(_e, p, rng) {
    const count = Math.round(p.count), gaps = Math.max(1, Math.round(p.gaps));
    const ax0 = p.axis < 0 ? rng.int(0, 1) : p.axis;
    const side0 = rng.int(0, 1);
    // One side is the easiest; opposite or crossing sides, and then any of the four, get wider openings (WAYS).
    const gap = p.gap * WAYS.gap(p.opp > 1 ? 4 : p.cross ? 3 : p.opp ? 2 : 1, 1, p.anyGap || 1);
    const list = [] as { t: number; ax: number; side: number; c: number[]; ph: number; end: number }[];
    let c = 0;
    for (let i = 0; i < count; i++) {
      const any = p.opp > 1 && i > 0;
      const ax = any ? rng.int(0, 1) : p.cross ? (ax0 + i) % 2 : ax0;
      const side = any ? rng.int(0, 1) : p.opp ? (side0 + i) % 2 : side0;
      const len = ax === 0 ? H : W;
      const m = wide(gap, ax) / 2 + p.sway + 8;
      const same = i > 0 && list[i - 1].ax === ax;
      // New place every time, but reachable from the previous gap.
      if (!same) c = rng.range(m, len - m);
      else c = fold(c + rng.sign() * rng.range(40, Math.max(50, Math.min(62 * p.every, len * 0.5))), m, len - m);
      const cs = [c];
      for (let g = 1; g < gaps; g++) cs.push(fold(c + (g * len) / gaps + rng.range(-12, 12), m, len - m));
      const t = p.tele + i * p.every;
      list.push({ t, ax, side, c: cs, ph: rng.angle(), end: t + ((ax === 0 ? W : H) + p.th * 2 + 4) / p.v });
    }
    return {
      dur: Math.max(...list.map((q) => q.end)),
      sample(t, f) {
        for (const q of list) {
          const s = t - q.t, lead = Math.min(p.tele, 1);
          if (s < -lead || t > q.end) continue;
          const L = q.ax === 0 ? W : H, len = q.ax === 0 ? H : W;
          const at = (d: number) => (q.side ? L - d : d);
          const sway = (tt: number) => (p.sway ? Math.sin(q.ph + tt * p.swayF) * p.sway : 0);
          const gs = q.c.map((v) => ({ c: v + sway(Math.max(0, s)), h: wide(gap, q.ax) / 2 }));
          if (s < 0) {
            const k = 1 + s / lead;
            solidParts(len, gs, (c, h) => axRect(f, q.ax, at(p.th / 2), c, p.th / 2, h, Tele, k, p.st));
            for (const v of q.c) dots(f, 14, k, (u) => {
              const d = u * L, y = v + sway(d / p.v);
              return q.ax === 0 ? [at(d), y] : [y, at(d)];
            });
          } else {
            const d = -p.th - 2 + p.v * s;
            solidParts(len, gs, (c, h) => axRect(f, q.ax, at(d), c, p.th, h, Live, 9, p.st));
          }
        }
      },
    };
  },
});

define('portwall', {
  make(_e, p, rng) {
    const ax = p.axis < 0 ? rng.int(0, 1) : p.axis, side = rng.int(0, 1);
    const L = ax === 0 ? W : H, len = ax === 0 ? H : W;
    const n = Math.round(p.ports) + (ax === 1 ? 2 : 0), open = Math.max(1, Math.round(p.open));
    const slot = len / n, hw = Math.min(27, slot / 2 - 3);
    const cross = (L + p.th * 2 + 8) / p.v;
    const steps = Math.ceil((cross + p.tele) / p.period) + 1;
    const plan: number[][] = [];
    let last = rng.int(0, n - 1);
    for (let i = 0; i < steps; i++) {
      const a: number[] = [];
      last = clamp(last + rng.sign() * rng.int(1, 2), 0, n - 1);
      a.push(last);
      while (a.length < open) { const q = rng.int(0, n - 1); if (!a.includes(q)) a.push(q); }
      plan.push(a);
    }
    return {
      dur: p.tele + cross,
      sample(t, f) {
        const s = t - p.tele;
        const i = clamp(Math.floor(Math.max(0, s) / p.period), 0, steps - 2);
        const u = Math.max(0, s) / p.period - i;
        const now = plan[i], next = plan[i + 1];
        const at = (d: number) => (side ? L - d : d);
        const x = at(s < 0 ? 6 : Math.max(-p.th - 2 + p.v * s, 6 - s * 60));
        const gaps = now.map((q) => ({ c: (q + 0.5) * slot, h: hw }));
        solidParts(len, gaps, (c, h) => axRect(f, ax, x, c, p.th, h, s < 0 ? Tele : Live, s < 0 ? t / p.tele : 9, 'fire'));
        // Port markers: open ones are outlined, the ones that open next blink ahead of time.
        for (let q = 0; q < n; q++) {
          const on = now.includes(q), soon = u > 0.5 && next.includes(q);
          if (!on && !soon) continue;
          const c = (q + 0.5) * slot;
          f.mark('port', ax === 0 ? { x, y: c, x2: p.th, y2: hw, p: on ? (u > 0.6 && !next.includes(q) ? 0.5 : 1) : 0 } : { x: c, y: x, x2: hw, y2: p.th, p: on ? (u > 0.6 && !next.includes(q) ? 0.5 : 1) : 0 });
        }
      },
    };
  },
});

define('tidal', {
  make(_e, p, rng) {
    const ax0 = p.axis < 0 ? rng.int(0, 1) : p.axis, count = Math.round(p.count);
    // ways: 1 every wave from one side, 2 from opposite sides in turn (the numbers are tuned for it), 3 in turn along and across, 4 each from a random side.
    const ways = Math.round(p.ways || 2), gap = p.gap * WAYS.gap(ways, 2, p.anyGap || 1);
    // Which side "one side" is: random. With opposite sides the first wave comes from the left or the top, as it always did.
    const side0 = ways === 1 || ways === 3 ? rng.int(0, 1) : 0;
    const bands = Array.from({ length: count }, (_, i) => {
      const ax = ways === 4 ? rng.int(0, 1) : ways === 3 ? (ax0 + i) % 2 : ax0;
      const side = ways === 4 ? rng.int(0, 1) : ways === 2 ? i % 2 : side0;
      const L = ax === 0 ? W : H, len = ax === 0 ? H : W;
      const N = Math.round(len / 12), cell = len / N;
      const c = rng.range(0.22, 0.78);
      const th = Array.from({ length: N }, (_, j) => {
        const d = Math.abs((j + 0.5) / N - c);
        // The wave breaks at its narrowest place: that opening is the way through.
        if (d * len < wide(gap, ax) / 2) return 0;
        const base = clamp01((d - 0.1) / 0.45);
        const jag = p.graph ? rng.range(0.72, 1.12) : 1;
        return Math.max(p.lo, p.lo + (p.hi - p.lo) * base * jag);
      });
      return { t: p.tele + i * p.every, c: c * len, th, side, ax, L, N, cell, cross: (L + p.hi + 20) / p.v };
    });
    return {
      dur: Math.max(...bands.map((b) => b.t + b.cross)),
      sample(t, f) {
        for (const b of bands) {
          const s = t - b.t, lead = p.tele, { ax, L, N, cell } = b;
          if (s < -lead || s > b.cross) continue;
          const at = (d: number) => (b.side ? L - d : d);
          if (s < 0) {
            const k = 1 + s / lead;
            for (let j = 0; j < N; j++) if (b.th[j]) axRect(f, ax, at(b.th[j] * 0.15), (j + 0.5) * cell, b.th[j] * 0.15, cell / 2, Tele, k, 'bar');
            dots(f, 14, k, (u) => (ax === 0 ? [at(u * L), b.c] : [b.c, at(u * L)]));
          } else {
            const d = -p.hi / 2 - 6 + p.v * s;
            for (let j = 0; j < N; j++) if (b.th[j]) axRect(f, ax, at(d), (j + 0.5) * cell, b.th[j] / 2, cell / 2, Live, 9, 'bar');
          }
        }
      },
    };
  },
});

define('comb', {
  make(_e, p, rng) {
    const count = Math.round(p.count), ax0 = p.axis < 0 ? rng.int(0, 1) : p.axis;
    // ways: 1 every strike along the same axis, 3 in turn along and across, 4 each one at random. The more ways, the fewer strips.
    const ways = Math.round(p.ways || 1);
    const P = p.pitch / WAYS.keep(ways, 1);
    const o0 = rng.range(0, P), dir = rng.sign();
    const axes = Array.from({ length: count }, (_, i) => (ways === 4 ? rng.int(0, 1) : ways === 3 ? (ax0 + i) % 2 : ax0));
    const total = p.tele + (count - 1) * p.every + p.live + 0.25;
    return {
      dur: total,
      sample(t, f) {
        for (let i = 0; i < count; i++) {
          const ax = axes[i], L = ax === 0 ? W : H, len = ax === 0 ? H : W;
          strike(t - i * p.every, p.tele, p.live, 0.25, (s, k) => {
            const sc = s === Live ? dir * p.scroll * k : s === Fade ? dir * p.scroll * p.live : 0;
            const off = (((o0 + i * P * 0.5 + sc) % P) + P) % P;
            for (let c = off - P; c < L + P; c += P) axRect(f, ax, c, len / 2, p.strip / 2, len / 2, s, k, 'strip');
          });
        }
      },
    };
  },
});

define('grid', {
  make(_e, p, rng) {
    const count = Math.round(p.count), nx = Math.round(p.nx), ny = Math.round(p.ny);
    const sets = Array.from({ length: count }, () => {
      const lines: { ax: number; c: number; d: number; i: number }[] = [];
      const cx = W / nx, cy = H / ny;
      for (let i = 0; i < nx; i++) lines.push({ ax: 0, c: (i + 0.5) * cx + rng.range(-0.22, 0.22) * cx, d: rng.int(0, 1), i: 0 });
      for (let i = 0; i < ny; i++) lines.push({ ax: 1, c: (i + 0.5) * cy + rng.range(-0.22, 0.22) * cy, d: rng.int(0, 1), i: 0 });
      rng.shuffle(lines).forEach((l, i) => (l.i = i));
      return lines;
    });
    const gapT = 0.05;
    return {
      dur: p.tele + p.live + 0.2 + (count - 1) * p.every + (nx + ny) * gapT,
      sample(t, f) {
        sets.forEach((lines, i) => {
          for (const l of lines) strike(t - i * p.every - l.i * gapT, p.tele, p.live, 0.2, (s, k) => {
            const len = l.ax === 0 ? H : W;
            // The line first stretches across the whole arena, then arms.
            const g = s === Tele ? clamp01(k / 0.45) : 1;
            const a = l.d ? len * (1 - g) : 0, b = l.d ? len : len * g;
            const q = s === Tele ? Math.max(0.02, (k - 0.45) / 0.55) : k;
            if (l.ax === 0) f.beam(l.c, a, l.c, b, p.w, s, q, 'cut');
            else f.beam(a, l.c, b, l.c, p.w, s, q, 'cut');
          });
        });
      },
    };
  },
});

/**
 * Shield Pulse. Concentric lanes around the boss, `band` px each, strike by turns: the even ones, then the odd ones, and so on.
 * The ring in a lane is `w` px wide, so a strip of band - w px between two lanes is never hit.
 * The answer is to change lanes: inwards or outwards by one band between the strikes. The bands stand where the boss was at the strike.
 */
define('pulse', {
  make(e, p, rng, ctx) {
    const count = Math.round(p.count), first = rng.int(0, 1);
    const hits = Array.from({ length: count }, (_, i) => {
      const b = ctx.boss(e.bi, e.t + i * p.every + p.tele);
      return { x: b.x, y: b.y, n: Math.ceil((farCorner(b.x, b.y) - p.r0) / p.band) };
    });
    return {
      dur: (count - 1) * p.every + p.tele + p.live + 0.15,
      sample(t, f) {
        hits.forEach((q, i) => strike(t - i * p.every, p.tele, p.live, 0.15, (s, k) => {
          for (let j = (first + i) % 2; j < q.n; j += 2) f.arc(q.x, q.y, p.r0 + (j + 0.5) * p.band, p.w / 2, 0, TAU, s, k, 'ring');
        }));
      },
    };
  },
});

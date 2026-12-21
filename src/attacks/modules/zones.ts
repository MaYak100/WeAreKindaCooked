import { GRAVITY, WAYS } from '../../config/game';
import { define } from '../engine';
import { Fade, Live, Tele, type Frame } from '../frame';
import { H, TAU, W, ahead, axRect, chase, clamp, clamp01, everyone, hypot, inTurn, pickTarget, round1, share, slot, strike, surge } from '../util';

define('select', {
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) {
      if (e.d.k[i] || t < i * p.every) continue;
      const tg = chase(h, e, h.rng);
      const c = tg ? ahead(tg, 0.35) : [h.rng.range(50, W - 50), h.rng.range(40, H - 40)];
      h.patch(e, i, [round1(clamp(c[0], p.w / 3, W - p.w / 3)), round1(clamp(c[1], p.h / 3, H - p.h / 3))]);
    }
  },
  make(e, p) {
    const count = Math.round(p.count);
    return {
      dur: (count - 1) * p.every + p.tele + p.live + 0.25,
      sample(t, f) {
        for (let i = 0; i < count; i++) {
          const c = e.d.k[i];
          if (c) strike(t - i * p.every, p.tele, p.live, 0.25, (s, k) => {
            f.rect(c[0], c[1], p.w / 2, p.h / 2, 0, s, k, 'select');
            if (s === Tele) {
              const u = clamp01(k / 0.3);
              f.mark('marquee', { x: c[0] - p.w / 2, y: c[1] - p.h / 2, x2: p.w * u, y2: p.h * u, p: k });
            }
          });
        }
      },
    };
  },
});

define('queue', {
  plan(h, e, p, rng) {
    const v: number[] = [], ts = h.targets();
    for (let i = 0; i < Math.round(p.snakes); i++) {
      const tg = ts.length ? ts[(i + rng.int(0, 3)) % ts.length] : null;
      const at = tg ? ahead(tg, 0.6) : [rng.range(60, W - 60), rng.range(50, H - 50)];
      v.push(round1(at[0]), round1(at[1]), tg ? Math.round(tg.a * 100) / 100 : rng.angle());
    }
    e.d.k[0] = v;
  },
  make(e, p, rng) {
    const n = Math.round(p.n), st = e.d.k[0] || [];
    const snakes: number[][] = [];
    for (let i = 0; i < st.length; i += 3) {
      let x = st[i], y = st[i + 1], a = st[i + 2], bend = rng.range(-0.5, 0.5);
      const pts: number[] = [];
      for (let j = 0; j < n; j++) {
        pts.push(x, y);
        if (rng.chance(0.3)) bend = rng.range(-0.75, 0.75);
        a += bend;
        const d = p.r * 1.45;
        let nx = x + Math.cos(a) * d, ny = y + Math.sin(a) * d;
        if (nx < 18 || nx > W - 18) { a = Math.PI - a; nx = x + Math.cos(a) * d; }
        if (ny < 18 || ny > H - 18) { a = -a; ny = y + Math.sin(a) * d; }
        x = clamp(nx, 12, W - 12); y = clamp(ny, 12, H - 12);
      }
      snakes.push(pts);
    }
    return {
      dur: (n - 1) * p.every + p.tele + p.live + 0.25,
      sample(t, f) {
        for (const pts of snakes) for (let j = 0; j < n; j++)
          strike(t - j * p.every, p.tele, p.live, 0.25, (s, k) => f.circle(pts[j * 2], pts[j * 2 + 1], p.r, s, k, 'zone'));
      },
    };
  },
});

define('mark', {
  plan(h, e, p, rng) { share(h, e, rng, Math.round(p.n)); },
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) e.d.tg!.forEach((id, j) => {
      if (e.d.k[slot(i, j)] || t < i * p.every + j * p.stagger) return;
      const q = h.targets().find((z) => z.id === id);
      // Where the car is when the circle strikes, if it keeps its line: staying on it is a hit, in solo too.
      if (q) { const c = ahead(q, p.lead * p.tele); h.patch(e, slot(i, j), [round1(c[0]), round1(c[1]), round1(q.x), round1(q.y)]); }
    });
  },
  make(e, p) {
    const count = Math.round(p.count), men = (e.d.tg || []).length;
    return {
      dur: (count - 1) * p.every + Math.max(0, men - 1) * p.stagger + p.tele + p.live + 0.25,
      sample(t, f) {
        for (let i = 0; i < count; i++) for (let j = 0; j < men; j++) {
          const v = e.d.k[slot(i, j)];
          if (v) strike(t - i * p.every - j * p.stagger, p.tele, p.live, 0.25, (s, k) => {
            f.circle(v[0], v[1], p.r, s, k, 'zone');
            if (p.lead && s === Tele && k < 0.5) f.mark('line', { x: v[2], y: v[3], x2: v[0], y2: v[1], p: 1 - k });
          });
        }
      },
    };
  },
});

define('islands', {
  make(_e, p, rng) {
    const n = Math.round(p.n);
    const is = Array.from({ length: n }, (_, i) => ({
      cx: (W * (i + 0.5)) / n, cy: H / 2, ax: rng.range(22, 40), ay: rng.range(34, 62), a: rng.angle(), b: rng.angle(), d: rng.sign(),
    }));
    return {
      dur: p.tele + p.live + 0.35,
      sample(t, f) {
        const q = Math.max(0, t - p.tele);
        const safe = is.map((o) => ({
          x: o.cx + Math.cos(o.a + q * p.sp * TAU * 0.5 * o.d) * o.ax, y: o.cy + Math.sin(o.b + q * p.sp * TAU * 0.5) * o.ay, r: p.r,
        }));
        strike(t, p.tele, p.live, 0.35, (s, k) => { f.outside(safe, s, k).drain = true; });
      },
    };
  },
});

define('leash', {
  make(e, p, _rng, ctx) {
    return {
      dur: p.tele + p.live + 0.35,
      sample(t, f) {
        const b = ctx.boss(e.bi, e.t + t);
        strike(t, p.tele, p.live, 0.35, (s, k) => { f.outside([{ x: b.x, y: b.y, r: p.r }], s, k).drain = true; });
      },
    };
  },
});

define('vise', {
  plan(h, e, p, rng) { share(h, e, rng, Math.round(p.n)); },
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) e.d.tg!.forEach((id, j) => {
      if (e.d.k[slot(i, j)] || t < i * p.every + j * p.stagger) return;
      const q = h.targets().find((z) => z.id === id);
      if (q) { const c = ahead(q, p.lead * p.tele); h.patch(e, slot(i, j), [round1(c[0]), round1(c[1]), Math.round(Math.atan2(q.vy, q.vx) * 100) / 100]); }
    });
  },
  make(e, p) {
    const count = Math.round(p.count), th = 9, men = (e.d.tg || []).length;
    return {
      dur: (count - 1) * p.every + Math.max(0, men - 1) * p.stagger + p.tele + p.close + 0.4,
      sample(t, f) {
        for (let i = 0; i < count; i++) for (let j = 0; j < men; j++) {
          const v = e.d.k[slot(i, j)];
          if (v) strike(t - i * p.every - j * p.stagger, p.tele, p.close + 0.12, 0.25, (s, k) => {
            const u = s === Tele ? 0 : s === Live ? clamp01(k / p.close) : 1;
            const off = p.gap + th - u * u * p.gap;
            const a = v[2], nx = -Math.sin(a), ny = Math.cos(a);
            if (s === Tele) f.rect(v[0], v[1], p.len, p.gap, a, Tele, k * 0.6, 'zone');
            for (const d of [-1, 1]) f.rect(v[0] + nx * off * d, v[1] + ny * off * d, p.len, th, a, s, k, 'jaw', d);
          });
        }
      },
    };
  },
});

define('edge', {
  make(_e, p, rng) {
    const side = p.side < 0 ? rng.int(0, 3) : p.side, count = Math.round(p.count);
    const horizontal = side === 0 || side === 2; // pistons move along x
    const len = horizontal ? H : W, n = Math.round(horizontal ? p.slots * 0.75 : p.slots), slot = len / n;
    const L = horizontal ? W : H;
    const depth = Math.min(p.depth * (horizontal ? 1.25 : 1), L * 0.55);
    const fl = p.fling ? 1.3 : 0, flT = p.fling ? 0.8 : 0;
    const waves = Array.from({ length: count }, (_, i) => {
      const o = i % 2 ? 1 : 0;
      const base = Array.from({ length: n }, (_, j) => (j + o) % 2 === 0);
      // One random extra piston per wave, so the pattern is never fully automatic.
      base[rng.int(0, n - 1)] = true;
      if (base.every(Boolean)) base[rng.int(0, n - 1)] = false;
      return base;
    });
    const dirX = side === 0 ? -1 : side === 2 ? 1 : 0, dirY = side === 1 ? -1 : side === 3 ? 1 : 0;
    return {
      dur: fl + flT + (count - 1) * p.every + p.tele + p.live + 0.3,
      sample(t, f) {
        if (p.fling && t < fl + flT) {
          const k = clamp01(t / fl);
          for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++)
            f.mark('flow', { x: (W * (i + 0.5)) / 5, y: (H * (j + 0.5)) / 3, x2: dirX, y2: dirY, p: k, r: 2 });
          if (t >= fl) f.strip(W / 2, H / 2, W, H, dirX * p.fling, dirY * p.fling);
        }
        waves.forEach((w, i) => strike(t - fl - flT * 0.4 - i * p.every, p.tele, p.live, 0.3, (s, k) => {
          const u = s === Live ? clamp01(k / 0.07) : s === Fade ? 1 - k : 1;
          const d = depth * Math.max(0.05, u);
          w.forEach((on, j) => {
            if (!on) return;
            const c = (j + 0.5) * slot;
            const a = side === 0 || side === 1 ? d / 2 : L - d / 2;
            axRect(f, horizontal ? 0 : 1, a, c, d / 2, slot / 2 - 2, s, k, 'piston', side);
          });
        }));
      },
    };
  },
});

define('shrink', {
  make(_e, p) {
    return {
      dur: p.tele + p.move + p.live + p.move * 0.5,
      sample(t, f) {
        const out = t - p.tele - p.move - p.live;
        const u = t < p.tele ? 0 : out > 0 ? 1 - clamp01(out / (p.move * 0.5)) : clamp01((t - p.tele) / p.move);
        const x = p.x * u, y = p.y * u;
        f.inset = [x, y, x, y];
        const s = t < p.tele ? Tele : out > 0 ? Fade : Live, k = t < p.tele ? t / p.tele : out > 0 ? 1 - u : t - p.tele;
        const w = 7;
        if (s === Tele) {
          // Show where the walls are going to stop.
          f.rect(p.x / 2, H / 2, p.x / 2, H / 2, 0, s, k, 'zone'); f.rect(W - p.x / 2, H / 2, p.x / 2, H / 2, 0, s, k, 'zone');
          f.rect(W / 2, p.y / 2, W / 2 - p.x, p.y / 2, 0, s, k, 'zone'); f.rect(W / 2, H - p.y / 2, W / 2 - p.x, p.y / 2, 0, s, k, 'zone');
          return;
        }
        const list = [f.rect(x + w / 2, H / 2, w / 2, H / 2 - y, 0, s, k, 'spike', 0), f.rect(W - x - w / 2, H / 2, w / 2, H / 2 - y, 0, s, k, 'spike', 2),
          f.rect(W / 2, y + w / 2, W / 2 - x, w / 2, 0, s, k, 'spike', 1), f.rect(W / 2, H - y - w / 2, W / 2 - x, w / 2, 0, s, k, 'spike', 3)];
        for (const h of list) h.drain = true;
      },
    };
  },
});

define('gravity', {
  make(e, p, rng, ctx) {
    // first: -1 pulls first, 1 pushes first, 0 a coin (pull 60 %). alt: 1 the pulses take turns, 0 all go the way of the first.
    const count = Math.round(p.count), first = p.first ? Math.sign(p.first) : rng.chance(0.6) ? -1 : 1;
    // Every pulse starts from zero, holds its top speed (g / drag) for a while (GRAVITY.hold) and is back at zero before the next one.
    const ramp = Math.min(GRAVITY.ramp, p.pulse / (2 * (1 + GRAVITY.hold)));
    return {
      dur: p.tele + count * p.pulse + 0.2,
      sample(t, f) {
        const b = ctx.boss(e.bi, e.t + t);
        const c = { v: 0, dv: 0, x: 0 };
        for (let i = 0; i < count; i++) surge(c, t, p.tele + i * p.pulse, p.tele + (i + 1) * p.pulse, ((p.alt && i % 2 ? -first : first) * p.g) / GRAVITY.drag, ramp);
        if (t < p.tele + count * p.pulse) f.pull(b.x, b.y, p.r, c, 0, clamp01((t / p.tele) * 2));
        strike(t, p.tele, count * p.pulse, 0.2, (q, k) => f.circle(b.x, b.y, p.core, q, k, 'core'));
      },
    };
  },
});

define('popups', {
  plan(h, e, p, rng) {
    const v: number[] = [], n = Math.round(p.count), hw = p.w / 2, hh = p.h / 2;
    if (p.cascade) {
      const dx = rng.sign(), dy = rng.sign();
      const x0 = dx > 0 ? rng.range(hw + 8, W / 3) : rng.range((W * 2) / 3, W - hw - 8), y0 = dy > 0 ? hh + 12 : H - hh - 12;
      for (let i = 0; i < n; i++) v.push(round1(clamp(x0 + dx * i * 46, hw + 4, W - hw - 4)), round1(clamp(y0 + dy * i * 27, hh + 4, H - hh - 4)));
    } else for (let i = 0; i < n; i++) {
      let best = [0, 0], bs = -1e9;
      for (let q = 0; q < 12; q++) {
        const x = rng.range(hw + 22, W - hw - 22), y = rng.range(hh + 18, H - hh - 18);
        let d = 1e3;
        for (let z = 0; z < v.length; z += 2) d = Math.min(d, hypot(x - v[z], y - v[z + 1]));
        d = Math.min(d, 110) + rng.next() * 12;
        if (d > bs) { bs = d; best = [x, y]; }
      }
      v.push(round1(best[0]), round1(best[1]));
    }
    e.d.k[0] = v;
  },
  make(e, p, rng) {
    const v = e.d.k[0] || [], o = rng.int(0, 5);
    return {
      dur: p.tele + (v.length / 2) * p.every + p.live + 0.3,
      sample(t, f) {
        for (let i = 0; i < v.length; i += 2) {
          const s = t - (i / 2) * p.every, x = v[i], y = v[i + 1];
          // A window never hurts: the place it lands on is a dashed outline, not red paper.
          if (s >= 0 && s < p.tele) f.mark('marquee', { x: x - p.w / 2, y: y - p.h / 2, x2: p.w, y2: p.h, p: s / p.tele, v: 'block' });
          const a = s - p.tele;
          if (a >= 0 && a < p.live + 0.3) {
            const out = clamp01((a - p.live) / 0.3);
            f.mark('window', { x, y, x2: p.w, y2: p.h, p: out > 0 ? 1 - out : clamp01(a / 0.12), v: (o + i / 2) % 6 });
            // Solid a moment after it lands, so a car under it can still drive out.
            if (a > 0.16 && out <= 0) f.solid(x, y, p.w / 2, p.h / 2);
          }
        }
      },
    };
  },
});

define('belts', {
  make(_e, p, rng) {
    const ax0 = p.axis < 0 ? rng.int(0, 1) : p.axis, d0 = rng.sign();
    // ways: 1 every belt the same way, 2 neighbours in opposite directions (the numbers are tuned for it), 3 every second belt along
    // and every second across, 4 each belt its own way. The more ways, the wider the gaps between the things (WAYS).
    const ways = Math.round(p.ways || 2), gap = p.gap * WAYS.gap(ways, 2, p.anyGap || 1);
    const belts = (ways === 3 ? [ax0, 1 - ax0] : [ax0]).flatMap((ax) => {
      const L = ax === 0 ? W : H, len = ax === 0 ? H : W;
      const rows = Math.round(p.rows * (ax === 0 ? 1 : 1.5)), rh = len / rows, hc0 = Math.min(rh / 2 - 8, 17);
      // The free strip between two belts is `apart` times what the things would leave: they are that much thinner.
      const hc = Math.round((rh - (rh - 2 * hc0) * (p.apart || 1)) / 2);
      return Array.from({ length: rows }, (_, i) => i).filter((i) => ways !== 3 || i % 2 === 0).map((i) => {
        const d = ways === 4 ? rng.sign() : ways === 2 ? d0 * (i % 2 ? -1 : 1) : d0;
        const v = p.v * rng.range(0.82, 1.18), items: { at: number; w: number; k: number }[] = [];
        // Every second belt carries nothing when belts push: somewhere to breathe.
        if (!(p.push > 0 && i % 2 === 1)) for (let at = rng.range(0, gap * 0.6); at < p.live * v;) {
          const w = Math.round(p.iw * rng.range(1 - p.vary, 1 + p.vary));
          items.push({ at, w, k: rng.int(0, 5) });
          at += w + gap * rng.range(0.85, 1.25);
        }
        return { c: (i + 0.5) * rh, d, v, items, ax, L, rh, hc };
      });
    });
    const last = Math.max(p.live, ...belts.map((b) => { const q = b.items[b.items.length - 1]; return q ? (b.L + q.at + q.w) / b.v : 0; }));
    const flow = (f: Frame, along: number, b: (typeof belts)[0], k: number, r: number) =>
      f.mark('flow', b.ax === 0 ? { x: along, y: b.c, x2: b.d, y2: 0, p: k, r } : { x: b.c, y: along, x2: 0, y2: b.d, p: k, r });
    return {
      dur: p.tele + last,
      sample(t, f) {
        const s = t - p.tele;
        for (const b of belts) {
          const { ax, L, rh, hc } = b, n = ax === 0 ? 5 : 3;
          if (s < 0) {
            const k = t / p.tele;
            for (let i = 0; i < n; i++) flow(f, (L * (i + 0.5)) / n, b, k, p.push ? 2 : 1);
            if (b.items.length) axRect(f, ax, b.d > 0 ? 3 : L - 3, b.c, 3, hc, Tele, k, 'strip');
            continue;
          }
          if (p.push && s < p.live) {
            const g = b.d * p.push * clamp01(s / 0.5);
            if (ax === 0) f.strip(W / 2, b.c, W / 2, rh / 2, g, 0); else f.strip(b.c, H / 2, rh / 2, H / 2, 0, g);
            for (let i = 0; i < n; i++) flow(f, (((L * (i + 0.5)) / n + b.d * s * p.push) % L + L) % L, b, 0.5, 2);
          }
          for (const q of b.items) {
            const d = b.v * s - q.at - q.w / 2;
            if (d < -q.w / 2 || d > L + q.w / 2) continue;
            axRect(f, ax, b.d > 0 ? d : L - d, b.c, q.w / 2, hc, Live, 9, p.st, q.k);
          }
        }
      },
    };
  },
});

define('charge', {
  tick(h, e, p, t) {
    const n = Math.round(p.count);
    for (let i = 0; i < n; i++) {
      if (e.d.k[i]) continue;
      const prev = i ? e.d.k[i - 1] : null;
      const at = prev ? prev[4] + prev[5] + p.rest : 0;
      if (t < at) return;
      const b = h.boss(e.bi, h.now), tg = pickTarget(h, h.rng);
      const a = tg ? Math.atan2(tg.y - b.y, tg.x - b.x) : h.rng.angle();
      const d = Math.max(110, (tg ? hypot(tg.x - b.x, tg.y - b.y) : 120) + p.over);
      const x = clamp(b.x + Math.cos(a) * d, 26, W - 26), y = clamp(b.y + Math.sin(a) * d, 26, H - 26);
      const dur = Math.max(0.12, hypot(x - b.x, y - b.y) / p.v);
      // [from, to, dash start, dash duration], seconds from the attack start.
      const t0 = t + p.tele;
      h.dash(e.bi, e.t + t0, dur, x, y);
      h.patch(e, i, [round1(b.x), round1(b.y), round1(x), round1(y), Math.round(t0 * 1000) / 1000, Math.round(dur * 1000) / 1000]);
      return;
    }
  },
  make(e, p, _rng, ctx) {
    const n = Math.round(p.count);
    return {
      dur: n * (p.tele + 450 / p.v + p.rest) + (p.trail ? 1.4 : 0),
      sample(t, f) {
        for (let i = 0; i < n; i++) {
          const k = e.d.k[i];
          if (!k) continue;
          const s = t - k[4], a = Math.atan2(k[3] - k[1], k[2] - k[0]);
          const ex = k[2] + Math.cos(a) * 18, ey = k[3] + Math.sin(a) * 18;
          if (s < 0) f.beam(k[0], k[1], ex, ey, 20, Tele, clamp01(1 + s / p.tele), 'lane');
          else if (s < k[5] + 0.05) {
            const b = ctx.boss(e.bi, e.t + t);
            f.circle(b.x, b.y, 21, Live, 9, 'dash');
          }
          if (p.trail && s > k[5] * 0.5) strike(s - k[5], 0.75, 0.22, 0.25, (q, z) => f.beam(k[0], k[1], ex, ey, 13, q, z, 'lane'));
        }
      },
    };
  },
});

/**
 * Empty Bin (CCleaner): the floor tips towards one wall (a steady acceleration, like gravity) and the strip along that wall is the bin.
 * Drive uphill. Then it tips towards another wall.
 */
define('tilt', {
  make(_e, p, rng) {
    const n = Math.round(p.count), sides = [rng.int(0, 3)];
    for (let i = 1; i < n; i++) sides.push((sides[i - 1] + (rng.chance(0.5) ? 2 : rng.pick([1, 3]))) % 4);
    const cycle = p.tele + p.live, top = p.g / GRAVITY.drag;
    const DIR = [[-1, 0], [0, -1], [1, 0], [0, 1]];
    // The floor starts to slide when its bin goes live and brakes when the bin is gone: it stands still again before the next bin goes live.
    const brake = (i: number) => (i < n - 1 ? Math.min(GRAVITY.ramp, p.tele) : GRAVITY.ramp);
    return {
      dur: n * cycle + brake(n - 1),
      sample(t, f) {
        const b = p.bin / 2;
        for (let i = 0; i < n; i++) {
          const s = t - i * cycle, [dx, dy] = DIR[sides[i]], end = p.tele + p.live + brake(i);
          if (s < 0 || s > end) continue;
          strike(s, p.tele, p.live, 0.2, (st, k) => {
            if (dx) f.rect(dx < 0 ? b : W - b, H / 2, b, H / 2, 0, st, k, 'zone');
            else f.rect(W / 2, dy < 0 ? b : H - b, W / 2, b, 0, st, k, 'zone');
          });
          const c = surge({ v: 0, dv: 0, x: 0 }, s, p.tele, end, top, GRAVITY.ramp, brake(i));
          // The arrows of the next tilt stand still while they appear; those of this one fade as it slows down.
          f.wind(dx, dy, c, 0.6 * (s < p.tele ? s / p.tele : s < p.tele + p.live ? 1 : c.v / top));
        }
      },
    };
  },
});

/**
 * Sample Submission. The boss sheds samples around itself as it moves: one every `gap` seconds for `lay` seconds, `near`..`far` px from it.
 * Each sample arms after `tele` and stays `hold` seconds. Close laps around the boss have to thread through them.
 */
define('samples', {
  make(e, p, rng, ctx) {
    const n = Math.floor(p.lay / p.gap) + 1;
    const ms = Array.from({ length: n }, (_, i) => {
      const b = ctx.boss(e.bi, e.t + i * p.gap), a = rng.angle(), d = rng.range(p.near, p.far);
      return { t: i * p.gap, x: clamp(b.x + Math.cos(a) * d, p.r + 2, W - p.r - 2), y: clamp(b.y + Math.sin(a) * d, p.r + 2, H - p.r - 2) };
    });
    return {
      dur: (n - 1) * p.gap + p.tele + p.hold + 0.15,
      sample(t, f) {
        for (const m of ms) strike(t - m.t, p.tele, p.hold, 0.15, (s, k) => f.circle(m.x, m.y, p.r, s, k, 'zone'));
      },
    };
  },
});

/** Honeypot: a trap is planted on a car's road; it pulls cars in, its core is deadly. */
define('honeypot', {
  plan(h, e, _p, rng) { everyone(h, e, rng); },
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) {
      if (e.d.k[i] || t < i * p.every) continue;
      const q = inTurn(h, e, i), c = q ? ahead(q, p.lead) : [h.rng.range(60, W - 60), h.rng.range(50, H - 50)];
      h.patch(e, i, [round1(clamp(c[0], 30, W - 30)), round1(clamp(c[1], 30, H - 30))]);
    }
  },
  make(e, p) {
    const count = Math.round(p.count);
    return {
      dur: (count - 1) * p.every + p.tele + p.hold + 0.15,
      sample(t, f) {
        for (let i = 0; i < count; i++) {
          const v = e.d.k[i], s0 = t - i * p.every;
          if (!v || s0 < 0) continue;
          strike(s0, p.tele, p.hold, 0.15, (s, k) => f.circle(v[0], v[1], p.core, s, k, 'core'));
          if (s0 < p.tele + p.hold) f.pull(v[0], v[1], p.reach, surge({ v: 0, dv: 0, x: 0 }, s0, p.tele, p.tele + p.hold, -p.g / GRAVITY.drag), 0, clamp01(s0 / p.tele));
        }
      },
    };
  },
});

/** Intrusion Detection: sensors on the arena blow up when somebody drives into their radius; the rest blow at the end. */
define('ids', {
  plan(h, e, p, rng) {
    const pts: number[] = [], ts = h.targets(), b = h.boss(e.bi, h.now);
    for (let i = 0; i < Math.round(p.m); i++) {
      let best = [W / 2, H / 2], bs = -1;
      for (let q = 0; q < 16; q++) {
        const x = rng.range(30, W - 30), y = rng.range(30, H - 30);
        let d = hypot(x - b.x, y - b.y) * 0.8;
        for (const g of ts) d = Math.min(d, hypot(x - g.x, y - g.y));
        for (let z = 0; z < pts.length; z += 2) d = Math.min(d, hypot(x - pts[z], y - pts[z + 1]) * 0.7);
        if (d > bs) { bs = d; best = [x, y]; }
      }
      pts.push(round1(best[0]), round1(best[1]));
    }
    e.d.k[0] = pts;
  },
  tick(h, e, p, t) {
    if (t < p.tele || t >= p.tele + p.live) return;
    const pts = e.d.k[0] || [];
    for (let i = 0; i < pts.length / 2; i++) {
      if (e.d.k[1 + i]) continue;
      if (h.targets().some((g) => hypot(g.x - pts[i * 2], g.y - pts[i * 2 + 1]) < p.det)) h.patch(e, 1 + i, [Math.round(t * 1000) / 1000]);
    }
  },
  make(e, p) {
    const pts = e.d.k[0] || [], m = pts.length / 2, end = p.tele + p.live;
    return {
      dur: end + p.arm + 0.25 + 0.15,
      sample(t, f) {
        for (let i = 0; i < m; i++) {
          const x = pts[i * 2], y = pts[i * 2 + 1], ft = Math.min(e.d.k[1 + i]?.[0] ?? end, end);
          if (t < ft + p.arm) {
            f.circle(x, y, 7, t < p.tele ? Tele : Live, t < p.tele ? t / p.tele : t - p.tele, 'node');
            if (t < ft) {
              const ring: number[] = [];
              for (let j = 0; j < 16; j++) ring.push(x + Math.cos((j * TAU) / 16) * p.det, y + Math.sin((j * TAU) / 16) * p.det);
              f.mark('dots', { pts: ring, p: clamp01(t / p.tele) });
            }
          }
          strike(t - ft, p.arm, 0.25, 0.15, (s, k) => f.circle(x, y, p.br, s, k, 'zone'));
        }
      },
    };
  },
});

// ---- Event Horizon: a big draining disc grows around the boss and everything is pulled into it.
define('horizon', {
  make(e, p, _rng, ctx) {
    return {
      dur: p.tele + p.live + 0.3,
      sample(t, f) {
        const b = ctx.boss(e.bi, e.t + t), s = t - p.tele;
        strike(t, p.tele, p.live, 0.3, (st, k) => {
          const h = f.circle(b.x, b.y, p.R, st, k, 'core'); // full size the moment it is live
          if (st !== Tele) h.drain = true;
        });
        if (s < p.live) f.pull(b.x, b.y, 330, surge({ v: 0, dv: 0, x: 0 }, t, p.tele, p.tele + p.live, -p.g / GRAVITY.drag), 0, clamp01(t / p.tele));
      },
    };
  },
});

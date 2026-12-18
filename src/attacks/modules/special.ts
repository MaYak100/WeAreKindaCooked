import { define, type EntType } from '../engine';
import { Fade, Live, Tele } from '../frame';
import { H, TAU, W, ahead, clamp, clamp01, pickTarget, round1, strike } from '../util';

// ---- host-simulated things: the module only spawns them; bodies are streamed (see sim/ents.ts)
/** Missiles on the same player turn differently, so they never fly as one. */
const TURNS = [1, 0.7, 1.35, 0.85];
const spawner = (type: EntType, count: (p: any) => number, spread: number) => define(type === 'collector' ? 'collect' : type, {
  tick(h, e, p, t) {
    if (e.d.k[-1] || t < 0) return;
    e.d.k[-1] = [1]; // host-local flag, not broadcast
    const b = h.boss(e.bi, h.now), ts = h.rng.shuffle(h.targets()), n = count(p);
    for (let i = 0; i < n; i++) {
      // The number does not depend on the team: everybody gets an equal share, and who gets the odd one is random.
      const tg = ts.length ? ts[i % ts.length] : null, nth = ts.length ? Math.floor(i / ts.length) : i;
      const a = (tg ? Math.atan2(tg.y - b.y, tg.x - b.x) : h.rng.angle()) + (n > 1 ? (i / (n - 1) - 0.5) * spread : h.rng.range(-0.6, 0.6));
      const d = type === 'homing' ? 24 : 30;
      h.spawn(e, type, clamp(b.x + Math.cos(a) * d, 12, W - 12), clamp(b.y + Math.sin(a) * d, 12, H - 12), a,
        { r: p.r, v: p.v * (i % 2 ? p.fast || 1 : 1), turn: (p.turn || 3) * (type === 'homing' ? TURNS[nth % TURNS.length] : 1), life: p.live, tele: p.tele, trail: p.trail || 0, target: tg?.id ?? '' });
    }
  },
  make: (_e, p) => ({ dur: p.tele + p.live + (p.trail || 0) + 0.4, sample() {} }),
});
spawner('homing', (p) => Math.round(p.n), 2.4);
spawner('stalker', (p) => Math.round(p.n), 3);
spawner('worm', (p) => Math.round(p.n), 3);
spawner('collector', () => 1, 0);

// ---- Windows Defender
define('quarantine', {
  plan(h, e, _p, rng) { const t = pickTarget(h, rng); e.d.tg = t ? [t.id] : []; },
  tick(h, e, p, t) {
    if (e.d.k[0] || t < p.track) return;
    const tg = h.targets().find((q) => q.id === e.d.tg![0]) ?? pickTarget(h, h.rng);
    const c = tg ? ahead(tg, 0.2) : [W / 2, H / 2];
    h.patch(e, 0, [round1(clamp(c[0], 34, W - 34)), round1(clamp(c[1], 34, H - 34)), Math.round((tg?.a ?? 0) * 100) / 100]);
  },
  make(e, p, rng, ctx) {
    const n = Math.round(p.n), gap = Math.round(p.gap);
    const off = rng.range(-0.7, 0.7);
    return {
      dur: p.track + p.lock + n * p.every + p.slice + 0.4,
      sample(t, f) {
        const k0 = e.d.k[0];
        let cx: number, cy: number, g: number, r = p.r;
        if (!k0) {
          const q = ctx.player(e.d.tg![0] ?? '');
          if (!q || t > p.track + 0.5) return;
          const u = clamp01(t / p.track);
          cx = q.x; cy = q.y; g = t * 1.5; r = p.r * (2 - u);
          for (let i = 0; i < n; i++) f.circle(cx + Math.cos(g + (i * TAU) / n) * r, cy + Math.sin(g + (i * TAU) / n) * r, 5, Tele, u * 0.5, 'cursor', g + (i * TAU) / n + Math.PI);
          f.mark('reticle', { x: cx, y: cy, r: 14, p: u, pid: e.d.tg![0] });
          return;
        }
        // The gap opens roughly where the car is heading.
        cx = k0[0]; cy = k0[1]; g = k0[2] + off;
        for (let i = 0; i < n - gap; i++) {
          const a = g + ((i + (gap + 1) / 2) * TAU) / n;
          const s = t - p.track - p.lock - i * p.every;
          const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
          if (s < 0) {
            const k = clamp01((t - p.track) / (p.lock + i * p.every));
            f.circle(x, y, 5, Live, 9, 'cursor', a + Math.PI);
            f.ray(x, y, a + Math.PI, 0, r * 2, 5, Tele, k, 'cut');
          } else if (s < p.slice) {
            const d = r - 2 * r * (s / p.slice);
            f.circle(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 6, Live, 9, 'cursor', a + Math.PI);
          } else if (s < p.slice + 0.25) f.ray(x, y, a + Math.PI, 0, r * 2, 5, Fade, (s - p.slice) / 0.25, 'cut');
        }
      },
    };
  },
});

// ---- Garbage Collector
define('vortex', {
  make(_e, p, rng) {
    const a = rng.angle(), b = rng.angle(), d = rng.sign();
    return {
      dur: Infinity,
      sample(t, f) {
        const q = Math.max(0, t - p.tele);
        const x = W / 2 + Math.cos(a + q * p.sp * d) * W * 0.3, y = H / 2 + Math.sin(b + q * p.sp * 1.6) * H * 0.28;
        const k = clamp01(t / p.tele);
        f.circle(x, y, p.core, t < p.tele ? Tele : Live, t < p.tele ? k : 9, 'core').drain = true;
        f.mark('swirl', { x, y, r: p.r, p: (t * 0.5) % 1, v: d, x2: -1 });
        if (t < p.tele) return;
        f.radial(x, y, -p.pull, p.r);
        f.radial(x, y, p.spin * d, p.r, true);
      },
    };
  },
});

// ---- Disk Defragmenter
define('tiles', {
  make(_e, p, rng) {
    const cols = 8, rows = 6, cw = W / cols, ch = H / rows, n = Math.round(p.n), count = Math.round(p.count);
    const waves: { a: number[]; b: number[]; v: number[] }[] = [];
    let from = rng.shuffle(Array.from({ length: cols * rows }, (_, i) => i)).slice(0, n);
    for (let i = 0; i < count; i++) {
      const to = rng.shuffle(Array.from({ length: cols * rows }, (_, j) => j)).slice(0, n);
      waves.push({ a: from, b: to, v: to.map(() => rng.int(0, 3)) });
      from = to;
    }
    const cx = (i: number) => ((i % cols) + 0.5) * cw, cy = (i: number) => (Math.floor(i / cols) + 0.5) * ch;
    return {
      dur: (count - 1) * p.every + p.tele + p.live + 0.25,
      sample(t, f) {
        waves.forEach((w, i) => strike(t - i * p.every, p.tele, p.live, 0.25, (s, k) => {
          for (let j = 0; j < n; j++) {
            const bx = cx(w.b[j]), by = cy(w.b[j]);
            f.rect(bx, by, cw / 2 - 1, ch / 2 - 1, 0, s, k, 'tile', w.v[j]);
            // The block itself slides over from its old place first: x, then y.
            if (s === Tele) {
              const u = clamp01(k / 0.55), ux = clamp01(u * 2), uy = clamp01(u * 2 - 1);
              const ax = cx(w.a[j]), ay = cy(w.a[j]);
              f.mark('marquee', { x: ax + (bx - ax) * ux - cw / 2 + 4, y: ay + (by - ay) * uy - ch / 2 + 4, x2: cw - 8, y2: ch - 8, p: k, v: 'block' });
            }
          }
        }));
      },
    };
  },
});

// ---- Claude
const WORDS = ['Certainly!', 'I', 'cannot', 'help', 'but', 'delete', 'this', 'virus', 'let', 'me', 'think', 'step', 'by', 'step', 'actually', 'wait', 'the', 'tests', 'pass', 'now',
  'honestly', 'great', 'question', 'ultrathink', 'tokens', 'left:', '3', 'sudo', 'rm', '-rf', 'car', 'done.'];
/** A flying word is a paper strip: width per letter plus padding. The renderer fits the text into exactly this box. */
export const TOKEN = { ch: 7.6, pad: 7, h: 15 };
const wordW = (w: string) => w.length * TOKEN.ch + TOKEN.pad * 2;
const TH = TOKEN.h;
define('tokens', {
  make(_e, p, rng) {
    const rows = Math.round(p.rows), rh = H / rows, d0 = rng.sign();
    const lines = Array.from({ length: rows }, (_, i) => {
      const v = p.v * rng.range(0.82, 1.18), need = p.live * v;
      const words: { w: string; x: number }[] = [];
      let x = rng.range(0, p.gap);
      while (x < need) {
        let w = rng.pick(WORDS);
        if (rng.chance(0.35)) w += ' ' + rng.pick(WORDS);
        words.push({ w, x });
        x += wordW(w) + p.gap * rng.range(0.9, 1.4);
      }
      return { y: (i + 0.5) * rh, v, d: d0 * (i % 2 ? -1 : 1), words };
    });
    return {
      dur: p.tele + Math.max(...lines.map((l) => { const q = l.words[l.words.length - 1]; return q ? (W + q.x + wordW(q.w)) / l.v : 0; })),
      sample(t, f) {
        const s = t - p.tele;
        for (const l of lines) {
          if (s < 0) {
            f.rect(l.d > 0 ? 3 : W - 3, l.y, 3, TH / 2 + 1, 0, Tele, t / p.tele, 'strip');
            for (let i = 0; i < 5; i++) f.mark('flow', { x: (W * (i + 0.5)) / 5, y: l.y, x2: l.d, y2: 0, p: t / p.tele, r: 1 });
            continue;
          }
          for (const q of l.words) {
            const hw = wordW(q.w) / 2, d = l.v * s - q.x - hw;
            if (d < -hw || d > W + hw) continue;
            f.rect(l.d > 0 ? d : W - d, l.y, hw, TH / 2, 0, Live, 9, 'word', q.w);
          }
        }
      },
    };
  },
});

define('context', {
  plan(h, e, _p, rng) {
    // The safe circle is the same for everybody and stays near the middle.
    e.d.k[0] = [round1(W / 2 + rng.range(-70, 70)), round1(H / 2 + rng.range(-28, 28))];
    h.hold(e.bi, 0);
  },
  tick(h, e, p, t) {
    if (!e.d.k[-1] && t > p.tele + p.fill + p.blast + 0.25) { e.d.k[-1] = [1]; h.clearExcept(e.id); }
  },
  make(e, p) {
    const c = e.d.k[0] || [W / 2, H / 2], t1 = p.tele + p.fill, t2 = t1 + p.blast;
    return {
      dur: t2 + 1,
      sample(t, f) {
        const u = t < p.tele ? 0 : t < t2 ? clamp01((t - p.tele) / p.fill) : 1 - clamp01((t - t2 - 0.25) / 0.6);
        // Walls arrive line by line, like text filling a window.
        const q = Math.floor(u * 8) / 8;
        f.inset = [p.x * q, p.y * q, p.x * q, p.y * q];
        f.mark('ctx', { x: p.x * q, y: p.y * q, p: u, v: Math.min(100, Math.round(u * 100)) });
        strike(t - t1 + 0.2, p.blast + 0.2, 0.28, 0.4, (s, k) => f.outside([{ x: c[0], y: c[1], r: p.safe }], s, k));
      },
    };
  },
});

// ---- Gemini
define('split', {
  make(_e, p, rng) {
    const d = rng.sign();
    return {
      dur: p.tele + p.live + 0.6,
      sample(t, f) {
        const s = t - p.tele;
        const u = s < 0 ? 0 : s < p.live ? clamp01(s / 1.2) : 1 - clamp01((s - p.live) / 0.5);
        if (s < 0) f.rect(W / 2, H / 2, p.hw, H / 2, 0, Tele, t / p.tele, 'zone');
        else f.rect(W / 2, H / 2, Math.max(2, p.hw * u), H / 2, 0, Live, s, 'wall');
        for (const side of [-1, 1]) {
          const x = side < 0 ? W / 4 : (W * 3) / 4;
          if (s > 0 && s < p.live) f.strip(x, H / 2, W / 4, H / 2, 0, side * d * p.push * u);
          for (let i = 0; i < 4; i++) f.mark('flow', { x: x + ((i % 2) * 2 - 1) * 40, y: ((((H * (i + 0.5)) / 4 + (s > 0 ? side * d * s * p.push : 0)) % H) + H) % H, x2: 0, y2: side * d, p: s < 0 ? t / p.tele : 0.5 * u, r: 2 });
        }
      },
    };
  },
});

// ---- Windows Update
define('dark', {
  make(_e, p) {
    return {
      dur: p.tele + p.live + 0.8,
      sample(t, f) {
        const out = t - p.tele - p.live;
        // A short flicker announces it.
        f.dark = t < p.tele ? (Math.floor(t * 9) % 3 === 0 ? 0.5 : 0) : p.a * (out > 0 ? 1 - clamp01(out / 0.8) : clamp01((t - p.tele) / 0.35));
      },
    };
  },
});

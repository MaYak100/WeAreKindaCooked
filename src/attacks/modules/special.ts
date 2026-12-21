import { GRAVITY, WAYS } from '../../config/game';
import { define, type EntType, type SampleCtx } from '../engine';
import { Fade, Live, Tele, type Frame } from '../frame';
import { H, TAU, W, ahead, axRect, chase, clamp, clamp01, dots, hypot, pickTarget, round1, strike, surge } from '../util';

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
        { r: p.r, v: p.v * (i % 2 ? p.fast || 1 : 1), turn: (p.turn || 3) * (type === 'homing' ? TURNS[nth % TURNS.length] : 1), life: p.live, tele: p.tele, trail: p.trail || 0, target: tg?.id ?? '',
          // More of them than players: those that share a player lean to different halves of the arena.
          lean: n > ts.length ? (i % 2 ? 1 : -1) * (p.lean || 0) : 0 });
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

/**
 * Full Scan. The arena is a grid of big cells, the infected ones are shown from the start. A scan line crosses the arena column by column;
 * every infected cell it passes becomes a block that stays for `hold` seconds. Behind the line there is a maze, in front of it the plan of the maze.
 * A clean corridor through all columns always exists. dens = share of infected cells in a column, dir: 0 random, 1 / -1 fixed.
 */
define('fullscan', {
  make(_e, p, rng) {
    const ax = p.axis < 0 ? rng.int(0, 1) : p.axis, dir = p.dir ? Math.sign(p.dir) : rng.sign();
    const nA = ax === 0 ? 8 : 4, nC = ax === 0 ? 4 : 8;
    const L = ax === 0 ? W : H, len = ax === 0 ? H : W, ca = L / nA, cc = len / nC;
    // The corridor: one clean cell per column, a step aside never diagonal.
    const keep = Array.from({ length: nA }, () => Array<boolean>(nC).fill(false));
    let r = rng.int(0, nC - 1);
    for (let c = 0; c < nA; c++) {
      if (c > 0 && rng.chance(0.45)) { const r2 = clamp(r + rng.sign(), 0, nC - 1); keep[c - 1][r2] = true; r = r2; }
      keep[c][r] = true;
    }
    const k = Math.round(p.dens * nC), cells: { c: number; r: number }[] = [];
    for (let c = 0; c < nA; c++) {
      const free = rng.shuffle(Array.from({ length: nC }, (_, i) => i).filter((i) => !keep[c][i]));
      for (const i of free.slice(0, k)) cells.push({ c, r: i });
    }
    const along = (c: number) => (dir > 0 ? (c + 0.5) * ca : L - (c + 0.5) * ca);
    return {
      dur: p.tele + (nA - 1) * p.every + p.hold + 0.15,
      sample(t, f) {
        for (const q of cells) strike(t, p.tele + q.c * p.every, p.hold, 0.15, (s, z) => axRect(f, ax, along(q.c), (q.r + 0.5) * cc, ca / 2 - 1, cc / 2 - 1, s, z, 'scan'));
        // The scan line itself is harmless: it only shows which column is next.
        const u = (t - p.tele) / p.every + 1;
        if (u > 0 && u < nA) {
          const d = dir > 0 ? u * ca : L - u * ca;
          f.mark('line', ax === 0 ? { x: d, y: 0, x2: d, y2: H, p: 1 } : { x: 0, y: d, x2: W, y2: d, p: 1 });
        }
      },
    };
  },
});

/**
 * Behavior Monitor. One player is watched: the path they drive turns into a burning trail `tele` seconds later and stays `live` seconds.
 * Driving on is safe, coming back over your own path (a U-turn, a tight lap) is not. The trail hurts everybody.
 */
define('monitor', {
  tick(h, e, p, t) {
    const n = Math.floor(p.lay / p.step) + 1;
    for (let i = 0; i < n; i++) {
      if (e.d.k[i] || t < i * p.step) continue;
      const tg = chase(h, e, h.rng);
      h.patch(e, i, tg ? [round1(tg.x), round1(tg.y)] : []);
    }
  },
  make(e, p, _rng, ctx) {
    const n = Math.floor(p.lay / p.step) + 1;
    return {
      dur: (n - 1) * p.step + p.tele + p.live + 0.15,
      sample(t, f) {
        if (t < p.lay) {
          const q = ctx.player(e.d.tg?.[0] ?? '');
          if (q) f.mark('reticle', { x: q.x, y: q.y, r: 16, p: 0.6, pid: e.d.tg![0] });
        }
        for (let i = 1; i < n; i++) {
          const a = e.d.k[i - 1], b = e.d.k[i];
          // A jump (the target changed or respawned) is not a path.
          if (!a?.length || !b?.length || hypot(b[0] - a[0], b[1] - a[1]) > 60) continue;
          strike(t - i * p.step, p.tele, p.live, 0.15, (s, k) => f.beam(a[0], a[1], b[0], b[1], p.r, s, k, 'trail'));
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
        // It starts to pull when the warning is over and never stops; it turns `spin` px for every `pull` px inwards.
        f.pull(x, y, p.r, surge({ v: 0, dv: 0, x: 0 }, t, p.tele, Infinity, -p.pull / GRAVITY.drag), (-p.spin * d) / p.pull, k);
      },
    };
  },
});

// ---- Task Manager
/** CPU History: the usage graph scrolls through the arena; the way is the corridor above it and, with `roof`, below the ceiling. */
define('history', {
  make(_e, p, rng) {
    const cell = p.cell, N = Math.ceil((W + p.v * p.live) / cell) + 2;
    const lo = p.open / 2 + 10, hi = H - p.open / 2 - 10, mid = (lo + hi) / 2, amp = (hi - lo) / 2;
    // Two slow waves: the corridor never climbs faster than about half the car's speed.
    const l1 = rng.range(70, 90), l2 = rng.range(36, 44), f1 = rng.angle(), f2 = rng.angle();
    const c = Array.from({ length: N }, (_, j) => {
      const u = j * cell;
      return clamp(mid + amp * (0.62 * Math.sin(u / l1 + f1) + 0.38 * Math.sin(u / l2 + f2)) + rng.range(-4, 4), lo, hi);
    });
    return {
      dur: p.tele + p.live + 0.15,
      sample(t, f) {
        strike(t, p.tele, p.live, 0.15, (s, k) => {
          const sh = s === Tele ? 0 : p.v * (s === Live ? k : p.live);
          for (let j = 0; j < N; j++) {
            const x = (j + 0.5) * cell - sh;
            if (x < -cell || x > W + cell) continue;
            const top = c[j] + p.open / 2, bot = c[j] - p.open / 2;
            f.rect(x, (top + H) / 2, cell / 2 + 0.5, (H - top) / 2, 0, s, k, 'bar');
            if (p.roof) f.rect(x, bot / 2, cell / 2 + 0.5, bot / 2, 0, s, k, 'bar');
          }
        });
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
export const wordW = (w: string) => w.length * TOKEN.ch + TOKEN.pad * 2;
const TH = TOKEN.h;
define('tokens', {
  make(_e, p, rng) {
    const rows = Math.round(p.rows), rh = H / rows, d0 = rng.sign();
    // ways: 1 every row the same way, 2 neighbours in opposite directions (the numbers are tuned for it), 4 each row its own way.
    const ways = Math.round(p.ways || 2), gap = p.gap * WAYS.gap(ways, 2, p.anyGap || 1);
    const lines = Array.from({ length: rows }, (_, i) => {
      const d = ways === 4 ? rng.sign() : ways === 2 ? d0 * (i % 2 ? -1 : 1) : d0;
      const v = p.v * rng.range(0.82, 1.18), need = p.live * v;
      const words: { w: string; x: number }[] = [];
      let x = rng.range(0, gap);
      while (x < need) {
        let w = rng.pick(WORDS);
        if (rng.chance(0.35)) w += ' ' + rng.pick(WORDS);
        words.push({ w, x });
        x += wordW(w) + gap * rng.range(0.9, 1.4);
      }
      return { y: (i + 0.5) * rh, v, d, words };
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
        // The halves get going and stop smoothly; the wall between them stands at its full width from the first moment.
        const u = s < 0 ? 0 : s < p.live ? clamp01(s / 1.2) : 1 - clamp01((s - p.live) / 0.5);
        strike(t, p.tele, p.live, 0.15, (st, k) => f.rect(W / 2, H / 2, p.hw, H / 2, 0, st, k, st === Tele ? 'zone' : 'wall'));
        for (const side of [-1, 1]) {
          const x = side < 0 ? W / 4 : (W * 3) / 4;
          if (s > 0 && s < p.live) f.strip(x, H / 2, W / 4, H / 2, 0, side * d * p.push * u);
          // The arrows ride on the half: as far as it has carried a car so far.
          const q = Math.min(Math.max(s, 0), p.live), far = side * d * p.push * (q < 1.2 ? (q * q) / 2.4 : q - 0.6);
          for (let i = 0; i < 4; i++) f.mark('flow', { x: x + ((i % 2) * 2 - 1) * 40, y: ((((H * (i + 0.5)) / 4 + far) % H) + H) % H, x2: 0, y2: side * d, p: s < 0 ? t / p.tele : 0.5 * u, r: 2, v: 'carried' });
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
        f.light = p.light ?? 1;
        f.dark = t < p.tele ? (Math.floor(t * 9) % 3 === 0 ? 0.5 : 0) : p.a * (out > 0 ? 1 - clamp01(out / 0.8) : clamp01((t - p.tele) / 0.35));
      },
    };
  },
});

/** Words of a chatbot, for the rows of Scroll (and the candidates of Claude). */
export const TEXT = ['Certainly!', 'Great', 'question!', 'Let', 'me', 'think', 'step', 'by', 'step.', "You're", 'absolutely', 'right!', 'Actually,', 'wait.',
  'Here', 'is', 'a', 'detailed', 'answer:', 'In', 'summary,', 'I', 'hope', 'this', 'helps!', 'delete', 'the', 'virus', 'context', 'tokens'];

/**
 * Scroll. The whole arena carries cars up, together with rows of words; the top edge is a drain band.
 * Relative to the page the words stand still, so the maze is static: drive down the page through the spaces.
 */
define('scroll', {
  make(_e, p, rng) {
    const hh = 9, ramp = 0.5;
    const dist = (s: number) => (s <= 0 ? 0 : s < ramp ? (p.v * s * s) / (2 * ramp) : p.v * (s - ramp / 2));
    const reach = H + hh + dist(p.live);
    const rows: { y: number; words: { x: number; w: number; t: string }[] }[] = [];
    for (let y = p.edge + p.row * 0.9; y < reach; y += p.row) {
      const words: { x: number; w: number; t: string }[] = [];
      for (let x = rng.range(-30, p.gap); x < W;) {
        const t = rng.pick(TEXT), w = wordW(t);
        words.push({ x, w, t });
        x += w + p.gap * rng.range(0.9, 1.4);
      }
      rows.push({ y, words });
    }
    return {
      dur: p.tele + p.live + 0.15,
      sample(t, f) {
        const s = t - p.tele, end = s >= p.live, d = dist(Math.min(s, p.live));
        for (const r of rows) {
          const y = r.y - d;
          if (y < p.edge + hh * 0.5 || y - hh > H) continue;
          // A row that comes in from below is live half a second after it is fully in.
          const st = end ? Fade : s < 0 ? Tele : d >= r.y + hh - H + p.v * 0.5 ? Live : Tele;
          const k = end ? (s - p.live) / 0.15 : s < 0 ? t / p.tele : st === Live ? 9 : clamp01((d - (r.y - hh - H)) / (2 * hh + p.v * 0.5));
          for (const q of r.words) f.rect(q.x + q.w / 2, y, q.w / 2, hh, 0, st, k, 'word', q.t);
        }
        strike(t, p.tele, p.live, 0.15, (q, k) => { f.rect(W / 2, p.edge / 2, W / 2, p.edge / 2, 0, q, k, 'spike', 1).drain = true; });
        if (s > 0 && !end) f.strip(W / 2, H / 2, W / 2 + 40, H / 2 + 40, 0, -p.v * clamp01(s / ramp));
        if (!end) for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++)
          f.mark('flow', { x: (W * (i + 0.5)) / 5, y: ((((H * (j + 0.5)) / 3 - d) % H) + H) % H, x2: 0, y2: -1, p: s < 0 ? t / p.tele : 0.5, r: 2, v: 'carried' });
      },
    };
  },
});

// ---- Gemini: the twins. With one body (a borrowed or lab cast) the second twin is a phantom mirrored across the arena centre.
const twin = (ctx: SampleCtx, i: number, t: number) => {
  if (ctx.bodies() > 1) return ctx.boss(i, t);
  const b = ctx.boss(0, t);
  return i ? { x: W - b.x, y: H - b.y } : b;
};
/** Twins closer than this have no direction between them: the attacks fall back to a random one. */
const NEAR = 20;

/** Ping Pong. The twins stomp in turn: a big circle around one twin strikes, then around the other, `count` strikes in all. */
define('pingpong', {
  make(e, p, _rng, ctx) {
    const count = Math.round(p.count);
    return {
      dur: (count - 1) * p.every + p.tele + p.live + 0.15,
      sample(t, f) {
        for (let i = 0; i < count; i++) strike(t - i * p.every, p.tele, p.live, 0.15, (s, k) => {
          const b = twin(ctx, (e.bi + i) % 2, e.t + t); // attached to the twin
          f.circle(b.x, b.y, p.r, s, k, 'zone');
        });
      },
    };
  },
});

/** Border. The half of the arena on one twin's side of the line between them strikes, then the other half. */
define('border', {
  make(e, p, rng, ctx) {
    const count = Math.round(p.count), S = 520, spare = rng.angle();
    // The line is fixed when its warning starts: the perpendicular bisector of the twins, the striking twin's side is dangerous.
    const lines = Array.from({ length: count }, (_, i) => {
      const at = e.t + i * p.every, me = (e.bi + i) % 2;
      const a = twin(ctx, me, at), b = twin(ctx, 1 - me, at);
      const g = hypot(a.x - b.x, a.y - b.y) < NEAR ? spare + (i % 2) * Math.PI : Math.atan2(a.y - b.y, a.x - b.x);
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, g };
    });
    return {
      dur: (count - 1) * p.every + p.tele + p.live + 0.15,
      sample(t, f) {
        lines.forEach((l, i) => strike(t - i * p.every, p.tele, p.live, 0.15, (s, k) => {
          const c = Math.cos(l.g), n = Math.sin(l.g);
          f.rect(l.x + c * S, l.y + n * S, S, S, l.g, s, k, 'zone');
          if (s === Tele) f.mark('line', { x: l.x + n * S, y: l.y - c * S, x2: l.x - n * S, y2: l.y + c * S, p: k });
        }));
      },
    };
  },
});

/** Scissors. Each twin holds a wedge `span` wide; the wedges sweep across the line between the twins towards each other. */
define('scissors', {
  make(e, p, rng, ctx) {
    const n = Math.round(p.n), go = p.sweep / p.om, side = rng.sign(), spare = rng.angle();
    const a = twin(ctx, 0, e.t), b = twin(ctx, 1, e.t);
    const g = hypot(a.x - b.x, a.y - b.y) < NEAR ? spare : Math.atan2(b.y - a.y, b.x - a.x);
    return {
      dur: (n - 1) * p.every + p.tele + go + 0.15,
      sample(t, f) {
        const A = twin(ctx, 0, e.t + t), B = twin(ctx, 1, e.t + t);
        for (let j = 0; j < n; j++) strike(t - j * p.every, p.tele, go, 0.15, (s, k) => {
          const q = s === Tele ? 0 : s === Live ? k : go;
          // Both blades start on the same side of the twins' line and end on the other: they cross between the twins.
          const o = side * (p.sweep / 2 - p.om * q);
          f.sector(A.x, A.y, 540, g + o - p.span / 2, p.span, s, k);
          f.sector(B.x, B.y, 540, g + Math.PI - o - p.span / 2, p.span, s, k);
          if (s === Tele) for (const z of [A, B]) f.mark('swirl', { x: z.x, y: z.y, r: 30, p: k, v: z === A ? -side : side });
        });
      },
    };
  },
});

/** Tug of War. The twins pull the cars in turn (`g`, as in Gravity), each pull from zero and back to zero; their cores hurt. */
define('tug', {
  make(e, p, _rng, ctx) {
    const count = Math.round(p.count);
    return {
      dur: p.tele + count * p.pulse + 0.15,
      sample(t, f) {
        const s = t - p.tele, i = clamp(Math.floor(s / p.pulse), 0, count - 1);
        const tw = [0, 1].map((j) => twin(ctx, j, e.t + t)), P = tw[(e.bi + i) % 2];
        if (s < count * p.pulse) f.pull(P.x, P.y, p.r, surge({ v: 0, dv: 0, x: 0 }, s, i * p.pulse, (i + 1) * p.pulse, -p.g / GRAVITY.drag), 0, clamp01((t / p.tele) * 2));
        strike(t, p.tele, count * p.pulse, 0.15, (q, k) => { for (const b of tw) f.circle(b.x, b.y, p.core, q, k, 'core'); });
      },
    };
  },
});

// ---- ChatGPT
/** Image Generation. A coarse blocky picture sharpens in two steps (each danger block keeps `keep` of its 4 quarters), then strikes. */
define('image', {
  make(_e, p, rng) {
    const count = Math.round(p.count), keep = Math.round(p.keep);
    type Level = { cols: number; rows: number; on: boolean[] };
    const imgs = Array.from({ length: count }, () => {
      let cols = 4, rows = 3, cur = new Array(12).fill(false);
      for (const i of rng.shuffle(Array.from({ length: 12 }, (_, j) => j)).slice(0, Math.round(12 * p.c0))) cur[i] = true;
      const levels: Level[] = [{ cols, rows, on: cur }];
      for (let l = 1; l < 3; l++) {
        const nc = cols * 2, nr = rows * 2, on = new Array(nc * nr).fill(false);
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          if (!cur[r * cols + c]) continue;
          for (const [dx, dy] of rng.shuffle([[0, 0], [1, 0], [0, 1], [1, 1]]).slice(0, keep)) on[(r * 2 + dy) * nc + c * 2 + dx] = true;
        }
        cols = nc; rows = nr; cur = on;
        levels.push({ cols, rows, on });
      }
      return levels;
    });
    const tel = 3 * p.tele;
    // Neighbouring cells of a row are drawn as one sheet.
    const draw = (f: Frame, lv: Level, s: number, k: number) => {
      const cw = W / lv.cols, ch = H / lv.rows;
      for (let r = 0; r < lv.rows; r++) for (let c = 0; c < lv.cols;) {
        if (!lv.on[r * lv.cols + c]) { c++; continue; }
        let z = c;
        while (z + 1 < lv.cols && lv.on[r * lv.cols + z + 1]) z++;
        f.rect(((c + z + 1) / 2) * cw, (r + 0.5) * ch, ((z - c + 1) * cw) / 2 - 0.5, ch / 2 - 0.5, 0, s, k, 'zone');
        c = z + 1;
      }
    };
    return {
      dur: (count - 1) * p.every + tel + p.live + 0.15,
      sample(t, f) {
        imgs.forEach((lv, i) => {
          const s = t - i * p.every;
          if (s < 0) return;
          if (s < tel) { draw(f, lv[Math.min(2, Math.floor(s / p.tele))], Tele, s / tel); return; }
          const q = s - tel;
          if (q < p.live) draw(f, lv[2], Live, q);
          else if (q < p.live + 0.15) draw(f, lv[2], Fade, (q - p.live) / 0.15);
        });
      },
    };
  },
});

// ---- McAfee
/**
 * Spin to Win. A prize wheel of `slices` around the boss turns `turns` of a circle while it slows down evenly, stops, and every second
 * slice strikes. It darkens evenly through the whole warning, like any other attack.
 */
define('wheel', {
  make(e, p, rng, ctx) {
    const count = Math.round(p.count), n = Math.round(p.slices), tele = p.spin + p.arm, sl = TAU / n;
    const spins = Array.from({ length: count }, () => ({ a: rng.angle(), d: rng.sign() }));
    return {
      dur: (count - 1) * p.every + tele + p.live + 0.15,
      sample(t, f) {
        const b = ctx.boss(e.bi, e.t + t); // the wheel turns around the boss and goes with it
        spins.forEach((w, i) => strike(t - i * p.every, tele, p.live, 0.15, (s, k) => {
          // An even deceleration: the angle still to go falls with the square of the time left.
          const u = s === Tele ? clamp01((k * tele) / p.spin) : 1;
          const a = w.a - w.d * (1 - u) * (1 - u) * p.turns * TAU;
          for (let j = 0; j < n; j += 2) f.sector(b.x, b.y, 540, a + j * sl, sl, s, k);
        }));
      },
    };
  },
});

/** Free Gift. A gift box lands above a player and pops; confetti flies up and falls down the screen on arcs, two dots of each shown ahead. */
define('gift', {
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) {
      if (e.d.k[i] || t < i * p.every) continue;
      const tg = pickTarget(h, h.rng), b = h.boss(e.bi, h.now);
      const to = tg ? ahead(tg, 0.6) : [h.rng.range(60, W - 60), H / 2];
      // Above the player, so the confetti comes down through where they are.
      h.patch(e, i, [round1(b.x), round1(b.y), round1(clamp(to[0] + h.rng.range(-20, 20), 30, W - 30)), round1(clamp(to[1] - 60, 26, 120))]);
    }
  },
  make(e, p) {
    const count = Math.round(p.count), n = Math.round(p.n);
    const ang = Array.from({ length: n }, (_, j) => -Math.PI + 0.35 + (j * (Math.PI - 0.7)) / Math.max(1, n - 1));
    // Up and out, then down with gravity, never faster than `fall` (paper flutters).
    const at = (x0: number, y0: number, j: number, q: number): [number, number] => {
      const vx = Math.cos(ang[j]) * p.v, vy = Math.sin(ang[j]) * p.v, c = Math.min(q, Math.max(0, (p.fall - vy) / p.g));
      return [x0 + vx * q, y0 + vy * c + 0.5 * p.g * c * c + p.fall * (q - c)];
    };
    return {
      dur: (count - 1) * p.every + p.fly + p.tele + p.life,
      sample(t, f) {
        for (let i = 0; i < count; i++) {
          const k = e.d.k[i], s = t - i * p.every;
          if (!k || s < 0) continue;
          if (s < p.fly) {
            const u = s / p.fly;
            f.mark('lob', { x: k[0] + (k[2] - k[0]) * u, y: k[1] + (k[3] - k[1]) * u - Math.sin(u * Math.PI) * 26, r: 5, p: u });
            f.circle(k[2], k[3], 14, Tele, 0.02, 'zone');
            continue;
          }
          const g = s - p.fly;
          strike(g, p.tele, 0.14, 0.15, (st, z) => f.circle(k[2], k[3], 14, st, z, 'zone'));
          if (g < p.tele) {
            for (let j = 0; j < n; j++) dots(f, 2, g / p.tele, (u) => at(k[2], k[3], j, u * 2.4));
            continue;
          }
          const q = g - p.tele;
          if (q > p.life) continue;
          for (let j = 0; j < n; j++) {
            const [x, y] = at(k[2], k[3], j, q);
            if (q < p.life - 0.25) f.bullet(x, y, p.r, q);
            else if (x > -10 && x < W + 10 && y < H + 10) f.circle(x, y, p.r, Fade, (q - p.life + 0.25) / 0.25, 'bullet');
          }
        }
      },
    };
  },
});

// ---- Windows Update
/**
 * Downloading. Packets fly in from the edges of the arena to the boss; every packet that arrives makes the core around the boss bigger.
 * Launch points walk around the border by the golden ratio, so they come from everywhere evenly.
 */
define('download', {
  make(e, p, rng, ctx) {
    const n = Math.max(1, Math.floor(p.live / p.every)), b0 = ctx.boss(e.bi, e.t + p.tele);
    const per = 2 * (W + H), o = rng.next();
    const pk = Array.from({ length: n }, (_, i) => {
      let u = ((o + i * 0.618034) % 1) * per, x: number, y: number;
      if (u < W) { x = u; y = 6; } else if ((u -= W) < H) { x = W - 6; y = u; } else if ((u -= H) < W) { x = W - u; y = H - 6; } else { x = 6; y = H - (u - W); }
      const t0 = p.tele + i * p.every, D = Math.max(20, hypot(b0.x - x, b0.y - y));
      return { x, y, t0, D, a: Math.atan2(b0.y - y, b0.x - x), end: t0 + (D - 14) / p.v };
    });
    const ends = pk.map((q) => q.end).sort((a, b) => a - b), last = ends[n - 1];
    const got = (t: number) => { let c = 0; while (c < n && ends[c] <= t) c++; return c; };
    return {
      dur: last + p.hold + 0.15,
      sample(t, f) {
        const b = ctx.boss(e.bi, e.t + t);
        const rc = p.c0 + ((p.core - p.c0) * got(t)) / n;
        if (t < p.tele) f.circle(b.x, b.y, p.c0, Tele, t / p.tele, 'core');
        else if (t < last + p.hold) f.circle(b.x, b.y, rc, Live, t - p.tele, 'core');
        else f.circle(b.x, b.y, rc, Fade, clamp01((t - last - p.hold) / 0.15), 'core');
        for (const q of pk) {
          const s = t - q.t0;
          if (t > q.end) continue;
          if (s < 0) {
            if (s > -p.tele) { const k = 1 + s / p.tele; f.ray(q.x, q.y, q.a, 0, 14 + 46 * k, p.r, Tele, k, 'path'); }
            continue;
          }
          // Flies at the boss where it is now: it barely moves, but the packet must land on it.
          const u = (p.v * s) / q.D;
          f.bullet(q.x + (b.x - q.x) * u, q.y + (b.y - q.y) * u, p.r, s);
        }
      },
    };
  },
});

/**
 * Lag. Echoes of the players replay where each of them was `lag`, 2 x `lag`... seconds ago. With company every player has `n` echoes,
 * alone `solo` of them. The host records the tracks every LAG_DT, one pair of numbers per player (-999 once that player is gone).
 */
const LAG_DT = 0.2, GONE = -999;
define('lag', {
  plan(h, e) { e.d.tg = h.targets().map((q) => q.id); },
  tick(h, e, p, t) {
    if (t < 0 || t > p.live + LAG_DT) return;
    const i = Math.floor(Math.min(t, p.live) / LAG_DT);
    if (e.d.k[i]) return;
    const ts = h.targets(), v = (e.d.tg || []).flatMap((id) => { const q = ts.find((z) => z.id === id); return q ? [round1(q.x), round1(q.y)] : [GONE, GONE]; });
    for (let j = 0; j <= i; j++) if (!e.d.k[j]) h.patch(e, j, v);
  },
  make(e, p) {
    const who = e.d.tg?.length ?? 0, n = Math.round(who > 1 ? p.n : p.solo);
    const at = (m: number, q: number): [number, number] | null => {
      const i = Math.floor(q / LAG_DT), u = q / LAG_DT - i, a = e.d.k[i];
      if (!a || a[m * 2] === GONE) return null;
      const b = e.d.k[i + 1] && e.d.k[i + 1][m * 2] !== GONE ? e.d.k[i + 1] : a;
      return [a[m * 2] + (b[m * 2] - a[m * 2]) * u, a[m * 2 + 1] + (b[m * 2 + 1] - a[m * 2 + 1]) * u];
    };
    return {
      dur: n * p.lag + p.live + 0.15,
      sample(t, f) {
        for (let m = 0; m < who; m++) for (let j = 1; j <= n; j++) {
          const q = t - j * p.lag, z = q < 0 ? null : at(m, Math.min(q, p.live));
          if (!z || q > p.live + 0.15) continue;
          if (q < p.tele) { f.circle(z[0], z[1], p.r, Tele, q / p.tele, 'zone'); continue; }
          if (q > p.live) { f.circle(z[0], z[1], p.r, Fade, (q - p.live) / 0.15, 'zone'); continue; }
          f.circle(z[0], z[1], p.r, Live, q - p.tele, 'zone');
          // Where it goes next: the player's own track.
          const pts: number[] = [];
          for (let d = 0.2; d <= 0.8 && q + d <= p.live; d += 0.2) { const w = at(m, q + d); if (w) pts.push(w[0], w[1]); }
          if (pts.length) f.mark('dots', { pts, p: 1 });
        }
      },
    };
  },
});

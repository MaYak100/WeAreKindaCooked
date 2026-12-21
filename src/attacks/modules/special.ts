import { GRAVITY, WAYS } from '../../config/game';
import { define, type EntType } from '../engine';
import { Fade, Live, Tele } from '../frame';
import { H, TAU, W, ahead, axRect, chase, clamp, clamp01, hypot, pickTarget, round1, strike, surge } from '../util';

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

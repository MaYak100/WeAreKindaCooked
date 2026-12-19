// Candidate attacks of this boss: see config/drafts.ts. Nothing here is in the game.
import { define, type Atk, type HostApi } from '../engine';
import { Fade, Live, Tele, type Frame } from '../frame';
import { H, TAU, W, ahead, axRect, clamp, clamp01, dots, everyone, hypot, ids, pickTarget, round1, strike } from '../util';
import type { Rng } from '../../core/rng';
import { draft, draftModule } from '../../config/drafts';
import { MODULES } from '../../config/modules';

// =====================================================================================================================
// A. New attacks
// =====================================================================================================================

// ---- End Task: the selection bar of the process list jumps row by row to a player, stops, and the row is ended.
const rowKey = (i: number, j: number) => i * 32 + j;
const lanesOf = (p: any) => (p.axis ? Math.round((p.rows * W) / H) : Math.round(p.rows));
define('taskmgr_row', {
  plan(h, e, _p, rng) { everyone(h, e, rng); },
  tick(h, e, p, t) {
    const n = lanesOf(p), span = Math.round(p.span), cell = (p.axis ? W : H) / n, hops = Math.max(1, Math.round(p.track / p.hop));
    const at = (x: number, y: number) => clamp(Math.floor((p.axis ? x : y) / cell) - Math.floor((span - 1) / 2), 0, n - span);
    for (let i = 0; i < Math.round(p.count); i++) for (let j = 0; j <= hops; j++) {
      if (e.d.k[rowKey(i, j)]) continue;
      if (t < i * p.every + j * p.hop) break;
      let r: number;
      if (j === 0) { const b = h.boss(e.bi, h.now); r = at(b.x, b.y); } // the selection starts on the boss
      else {
        const ts = h.targets(), tg = e.d.tg ?? [], q = ts.find((z) => z.id === tg[i % Math.max(1, tg.length)]) ?? ts[0];
        const prev = e.d.k[rowKey(i, j - 1)][0], goal = q ? at(...ahead(q, 0.25)) : prev;
        r = prev + Math.sign(goal - prev); // one row per hop, like the arrow key
      }
      h.patch(e, rowKey(i, j), [r]);
    }
  },
  make(e, p) {
    const n = lanesOf(p), span = Math.round(p.span), cell = (p.axis ? W : H) / n, count = Math.round(p.count);
    const hops = Math.max(1, Math.round(p.track / p.hop)), track = hops * p.hop;
    const band = (f: Frame, r: number, s: number, k: number) => {
      const c = (r + span / 2) * cell, hh = (span * cell) / 2 - 1.5;
      if (p.axis) f.rect(c, H / 2, hh, H / 2, 0, s, k, 'select'); else f.rect(W / 2, c, W / 2, hh, 0, s, k, 'select');
    };
    const row = (i: number, upTo: number) => { for (let j = upTo; j >= 0; j--) { const v = e.d.k[rowKey(i, j)]; if (v) return v[0]; } return -1; };
    return {
      dur: (count - 1) * p.every + track + p.lock + p.live + 0.15,
      sample(t, f) {
        for (let i = 0; i < count; i++) {
          const s = t - i * p.every;
          if (s < 0) continue;
          if (s < track) { const r = row(i, Math.min(hops, Math.floor(s / p.hop))); if (r >= 0) band(f, r, Tele, (0.5 * s) / track); continue; }
          const r = row(i, hops);
          if (r >= 0) strike(s - track, p.lock, p.live, 0.15, (st, k) => band(f, r, st, st === Tele ? 0.5 + 0.5 * k : k));
        }
      },
    };
  },
});
draftModule('taskmgr_row', {
  sizes: ['normal', 'heavy'], pace: 'every', excl: ['grid'],
  knobs: { track: [1.35, 1.05], hop: 0.3, lock: [0.65, 0.5], live: 0.3, rows: 5, span: 1, count: { size: [1, 2, 3] }, every: [1.3, 0.95], axis: 0 },
});
draft({
  boss: 'taskmgr', id: 'row', name: 'End Task', kind: 'new', cls: 'flash',
  idea: 'Арена делится на 5 строк списка процессов. Выделение прыгает по строке за раз к игроку, замирает и снимает всю строку. Уходить надо только поперёк, вдоль строки не спастись. Замена Поршням.',
  move: { mod: 'taskmgr_row' },
});

// ---- CPU History: the usage graph scrolls through the arena; the line goes through the corridor above it (and below the ceiling).
define('taskmgr_cave', {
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
draftModule('taskmgr_cave', {
  sizes: ['normal', 'heavy'], excl: ['lane', 'safe', 'grid'], noMirror: true, cd: 8,
  knobs: { tele: [1.6, 1.2], v: [30, 46], live: 6, cell: 14, open: { size: [118, 108, 96] }, roof: { size: [0, 1, 1] } },
});
draft({
  boss: 'taskmgr', id: 'cave', name: 'CPU History', kind: 'new', cls: 'screen',
  idea: 'График загрузки ползёт справа налево через всю арену: снизу пики, на обычной и тяжёлой ещё и потолок. Нужно держаться в коридоре, который плавно гуляет вверх-вниз. Единственная атака, где опасна большая часть экрана и при этом надо ехать по маршруту, а не стоять в безопасном месте.',
  move: { mod: 'taskmgr_cave' },
});

// ---- Not Responding: a hung window leaves copies of itself behind. Every car leaves a ribbon that goes live a moment later.
define('taskmgr_hang', {
  plan(h, e) { e.d.tg = ids(h); },
  tick(h, e, p, t) {
    const n = Math.round(p.rec / p.every);
    for (let i = 0; i < n; i++) {
      if (e.d.k[i]) continue;
      if (t < i * p.every) return;
      const ts = h.targets(), v: number[] = [];
      for (const id of e.d.tg ?? []) { const q = ts.find((z) => z.id === id); v.push(q ? round1(q.x) : -1, q ? round1(q.y) : -1); }
      h.patch(e, i, v);
    }
  },
  make(e, p) {
    const n = Math.round(p.rec / p.every), men = (e.d.tg ?? []).length;
    return {
      dur: (n - 1) * p.every + p.tele + p.live + 0.15,
      sample(t, f) {
        for (let i = 1; i < n; i++) {
          const a = e.d.k[i - 1], b = e.d.k[i];
          if (!a || !b) continue;
          strike(t - i * p.every, p.tele, p.live, 0.15, (s, k) => {
            for (let j = 0; j < men; j++) {
              const x0 = a[j * 2], y0 = a[j * 2 + 1], x1 = b[j * 2], y1 = b[j * 2 + 1];
              // A revive or a teleport is not a path.
              if (x0 < 0 || x1 < 0 || hypot(x1 - x0, y1 - y0) > 60) continue;
              f.beam(x0, y0, x1, y1, p.w, s, k, 'trail');
            }
          });
        }
      },
    };
  },
});
draftModule('taskmgr_hang', {
  sizes: ['back', 'normal'], excl: ['chase'], noMirror: true, cd: 6,
  knobs: { tele: [1.1, 0.8], every: 0.15, w: 10, rec: { size: [3, 4, 5] }, live: { size: [0.9, 1.3, 1.7] } },
});
draft({
  boss: 'taskmgr', id: 'hang', name: 'Not Responding', kind: 'new', cls: 'chase',
  idea: 'Как зависшее окно в XP: за каждой машиной тянется лента её копий, которая через секунду начинает бить. Опасен твой собственный путь: нельзя крутить тесные круги и пересекать свой след. Чем больше размер, тем длиннее хвост.',
  move: { mod: 'taskmgr_hang' },
});

// ---- Time Slice: a checkerboard of cells; the two colours burn in turn, so the safe place moves every beat.
define('taskmgr_slice', {
  make(_e, p, rng) {
    const cols = Math.round(p.cols), rows = Math.round(p.rows), cw = W / cols, ch = H / rows, count = Math.round(p.count), par = rng.int(0, 1);
    const sets = Array.from({ length: count }, (_, i) => {
      const on: number[] = [];
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if ((x + y + i + par) % 2 === 0 && rng.chance(p.share)) on.push(x, y);
      return on;
    });
    return {
      dur: (count - 1) * p.every + p.tele + p.live + 0.15,
      sample(t, f) {
        sets.forEach((on, i) => strike(t - i * p.every, p.tele, p.live, 0.15, (s, k) => {
          for (let q = 0; q < on.length; q += 2) f.rect((on[q] + 0.5) * cw, (on[q + 1] + 0.5) * ch, cw / 2 - 1.5, ch / 2 - 1.5, 0, s, k, 'zone');
        }));
      },
    };
  },
});
draftModule('taskmgr_slice', {
  sizes: ['normal', 'heavy'], pace: 'every', excl: ['grid', 'safe'], cd: 4,
  knobs: { tele: [0.9, 0.65], live: 0.7, every: [1.75, 1.35], cols: 8, rows: 4, count: { size: [2, 3, 4] }, share: { size: [0.7, 0.85, 1] } },
});
draft({
  boss: 'taskmgr', id: 'slice', name: 'Time Slice', kind: 'new', cls: 'flash',
  idea: 'Арена размечена шахматкой 8×4. Клетки одного цвета бьют, потом другого, по очереди, как планировщик раздаёт кванты. Безопасное место известно заранее, но каждый такт надо перескочить в соседнюю клетку: это ритм, а не уклонение.',
  move: { mod: 'taskmgr_slice' },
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
define('taskmgr_pipe', {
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
draftModule('taskmgr_pipe', {
  sizes: ['back', 'normal'], excl: ['lane'], cd: 4,
  knobs: { tele: [1.4, 1.0], v: [36, 54], live: 5.5, pipes: 1, r: { size: [7, 7.5, 8] }, gap: { size: [84, 66, 54] } },
});
draft({
  boss: 'taskmgr', id: 'pipe', name: 'Pipeline', kind: 'new', cls: 'small',
  idea: 'Через арену ломаной змейкой проложена труба (видна заранее пунктиром), по ней ровным потоком идут пакеты. Пока кружишь вокруг босса, трубу приходится пересекать несколько раз, ловя промежуток между пакетами. Мелочь, но в отличие от пуль путь каждой известен до секунды.',
  move: { mod: 'taskmgr_pipe' },
});

// =====================================================================================================================
// B. Variations
// =====================================================================================================================

// ---------------------------------------------------------------- Process Queue (queue)
/** The queue's snake, with another order or another shape. 'stack': the far end goes first and the chain comes back at the player. 'ring': the snake closes around the player. */
function queueLike(id: string, shape: 'stack' | 'ring') {
  define(id, {
    plan(h: HostApi, e: Atk, p: any, rng: Rng) {
      const v: number[] = [], ts = h.targets();
      for (let i = 0; i < Math.round(p.snakes); i++) {
        const tg = ts.length ? ts[(i + rng.int(0, 3)) % ts.length] : null;
        const at = tg ? ahead(tg, shape === 'ring' ? 0.25 : 0.6) : [rng.range(60, W - 60), rng.range(50, H - 50)];
        v.push(round1(at[0]), round1(at[1]), tg ? Math.round(tg.a * 100) / 100 : rng.angle());
      }
      e.d.k[0] = v;
    },
    make(e, p, rng) {
      const n = Math.round(p.n), st = e.d.k[0] || [];
      const snakes: number[][] = [];
      for (let i = 0; i < st.length; i += 3) {
        const pts: number[] = [];
        if (shape === 'ring') {
          const R = Math.max(p.r + 20, (p.r * 1.45 * n) / TAU), dir = rng.sign();
          for (let j = 0; j < n; j++) {
            const a = st[i + 2] + (dir * j * TAU) / n;
            pts.push(clamp(st[i] + Math.cos(a) * R, 12, W - 12), clamp(st[i + 1] + Math.sin(a) * R, 12, H - 12));
          }
        } else {
          let x = st[i], y = st[i + 1], a = st[i + 2], bend = rng.range(-0.5, 0.5);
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
        }
        snakes.push(pts);
      }
      const when = (j: number) => (shape === 'stack' ? n - 1 - j : j) * p.every;
      return {
        dur: (n - 1) * p.every + p.tele + p.live + 0.25,
        sample(t, f) {
          for (const pts of snakes) for (let j = 0; j < n; j++)
            strike(t - when(j), p.tele, p.live, 0.25, (s, k) => f.circle(pts[j * 2], pts[j * 2 + 1], p.r, s, k, 'zone'));
        },
      };
    },
  });
}
queueLike('taskmgr_qstack', 'stack');
queueLike('taskmgr_qring', 'ring');
draftModule('taskmgr_qstack', { ...MODULES.queue, knobs: { ...MODULES.queue.knobs } });
draftModule('taskmgr_qring', { ...MODULES.queue, knobs: { ...MODULES.queue.knobs } });

draft({
  boss: 'taskmgr', id: 'queue-stack', name: 'Process Queue: Stack', kind: 'variant', cls: 'flash',
  idea: 'Та же змейка впереди игрока, но взрывается с дальнего конца: цепочка идёт навстречу, а не догоняет. Нельзя просто ехать вперёд быстрее очереди, надо сворачивать с её пути.',
  move: { mod: 'taskmgr_qstack' },
});
draft({
  boss: 'taskmgr', id: 'queue-ring', name: 'Process Queue: Lasso', kind: 'variant', cls: 'flash',
  idea: 'Змейка не тянется вперёд, а замыкается кольцом вокруг игрока и взрывается по кругу. Выход есть всегда: та часть кольца, до которой очередь ещё не дошла. Надо прочитать направление и выехать навстречу хвосту.',
  move: { mod: 'taskmgr_qring' },
});
draft({
  boss: 'taskmgr', id: 'queue-fat', name: 'Process Queue: Heavy Processes', kind: 'variant', cls: 'flash',
  idea: 'Три-пять огромных кругов вместо десятка средних, с длинной паузой между ними. Уже не змейка, а тяжёлые шаги, которые идут за тобой: каждый видно издалека, но он закрывает полдороги.',
  move: { mod: 'queue', knobs: { n: { size: [3, 4, 5] }, r: { size: [40, 44, 48] }, every: [0.55, 0.4] } },
});
draft({
  boss: 'taskmgr', id: 'queue-fuse', name: 'Process Queue: Fuse', kind: 'variant', cls: 'flash',
  idea: 'Длинный шнур из мелких кругов, который горит быстро. Его не перепрыгнуть до взрыва, но можно пересечь там, где он уже отгорел: игра в догонялки с фронтом огня.',
  move: { mod: 'queue', knobs: { n: { size: [16, 20, 24] }, r: 13, every: [0.16, 0.11] } },
});
draft({
  boss: 'taskmgr', id: 'queue-many', name: 'Process Queue: Threads', kind: 'variant', cls: 'flash',
  idea: 'Вместо одной длинной очереди несколько коротких, у разных игроков. В соло они ложатся вокруг тебя с разных сторон и пересекаются.',
  move: { mod: 'queue', knobs: { snakes: { size: [2, 3, 4] }, n: { size: [5, 6, 7] } } },
});
draft({
  boss: 'taskmgr', id: 'queue-batch', name: 'Process Queue: Batch', kind: 'variant', cls: 'flash',
  idea: 'Вся змейка взрывается почти разом. Из догоняющей цепочки получается одна извилистая колбаса-вспышка поперёк дороги.',
  move: { mod: 'queue', knobs: { every: [0.03, 0.02] } },
});

// ---------------------------------------------------------------- CPU Graph (tidal, graph 1)
/** Tidal wave whose opening is always on the far side from a player: the graph never dips where you are. */
define('taskmgr_tfar', {
  plan(h, e, p, rng) {
    const q = pickTarget(h, rng), ax = p.axis < 0 ? rng.int(0, 1) : p.axis, len = ax === 0 ? H : W;
    const u = q ? (ax === 0 ? q.y : q.x) / len : rng.next();
    e.d.k[0] = [ax, Math.round((u < 0.5 ? rng.range(0.68, 0.78) : rng.range(0.22, 0.32)) * 1000) / 1000];
  },
  make(e, p, rng) {
    const k0 = e.d.k[0] ?? [rng.int(0, 1), rng.range(0.22, 0.78)];
    const ax = k0[0], count = Math.round(p.count);
    const L = ax === 0 ? W : H, len = ax === 0 ? H : W;
    const N = Math.round(len / 12), cell = len / N, gap = ax === 0 ? p.gap : (p.gap * W) / H;
    const bands = Array.from({ length: count }, (_, i) => {
      const c = i % 2 ? 1 - k0[1] : k0[1];
      const th = Array.from({ length: N }, (_, j) => {
        const d = Math.abs((j + 0.5) / N - c);
        if (d * len < gap / 2) return 0;
        const base = clamp01((d - 0.1) / 0.45), jag = p.graph ? rng.range(0.72, 1.12) : 1;
        return Math.max(p.lo, p.lo + (p.hi - p.lo) * base * jag);
      });
      return { t: p.tele + i * p.every, c: c * len, th, side: i % 2 };
    });
    const cross = (L + p.hi + 20) / p.v;
    return {
      dur: p.tele + (count - 1) * p.every + cross,
      sample(t, f) {
        for (const b of bands) {
          const s = t - b.t;
          if (s < -p.tele || s > cross) continue;
          const at = (d: number) => (b.side ? L - d : d);
          if (s < 0) {
            const k = 1 + s / p.tele;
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
draftModule('taskmgr_tfar', { ...MODULES.tidal, knobs: { ...MODULES.tidal.knobs, graph: 1 } });

draft({
  boss: 'taskmgr', id: 'graph-far', name: 'CPU Graph: Elsewhere', kind: 'variant', cls: 'bands',
  idea: 'Провал графика, то есть проход, всегда на дальней от игрока стороне арены. Нельзя переждать на месте: каждая волна заставляет пересечь пол-экрана, а вторая (на тяжёлой) гонит обратно.',
  move: { mod: 'taskmgr_tfar' },
});
draft({
  boss: 'taskmgr', id: 'graph-x', name: 'CPU Graph: Sideways', kind: 'variant', cls: 'bands',
  idea: 'Волна всегда стоячая и идёт вдоль длинной стороны арены. Долгий проход, много времени на подъезд к провалу.',
  move: { mod: 'tidal', knobs: { graph: 1, axis: 0 } },
});
draft({
  boss: 'taskmgr', id: 'graph-y', name: 'CPU Graph: Falling', kind: 'variant', cls: 'bands',
  idea: 'Волна всегда лежачая и падает сверху или поднимается снизу: короткий путь, мало времени, зато проход шире.',
  move: { mod: 'tidal', knobs: { graph: 1, axis: 1 } },
});
draft({
  boss: 'taskmgr', id: 'graph-cross', name: 'CPU Graph: Two Cores', kind: 'variant', cls: 'bands',
  idea: 'Два графика выходят одновременно с противоположных сторон и проходят друг сквозь друга. Нужно пройти два провала в разных местах за одну волну.',
  move: { mod: 'tidal', knobs: { graph: 1, count: { size: [2, 2, 4] }, every: { size: [[0, 0], [0, 0], [3.4, 2.6]] } } },
});
draft({
  boss: 'taskmgr', id: 'graph-spike', name: 'CPU Graph: 100%', kind: 'variant', cls: 'bands',
  idea: 'Один толстый медленный вал почти на треть арены с чуть более широким провалом. Масса вместо скорости: видно издалека, но пройти можно только в одном месте.',
  move: { mod: 'tidal', knobs: { graph: 1, hi: 110, gap: { size: [86, 72, 72] }, v: [28, 44] } },
});
// Ripples (3-4 thin jagged graphs in a row) is described in docs/drafts/taskmgr.md only: it is walls with a jag.

// ---------------------------------------------------------------- End Task (edge, fling)
/** Pistons from two opposite walls at once, in alternating slots, each reaching past the middle: the arena becomes a zip with pockets. */
define('taskmgr_zip', {
  make(_e, p, rng) {
    const horizontal = (p.side < 0 ? rng.int(0, 1) : p.side) % 2 === 0;
    const len = horizontal ? H : W, n = Math.round(horizontal ? p.slots * 0.75 : p.slots), slot = len / n, L = horizontal ? W : H;
    const depth = L * p.reach, count = Math.round(p.count), par = rng.int(0, 1);
    return {
      dur: (count - 1) * p.every + p.tele + p.live + 0.15,
      sample(t, f) {
        for (let i = 0; i < count; i++) strike(t - i * p.every, p.tele, p.live, 0.15, (s, k) => {
          const u = s === Live ? clamp01(k / 0.07) : s === Fade ? 1 - k : 1;
          const d = depth * Math.max(0.05, u);
          for (let j = 0; j < n; j++) {
            // Each wave swaps the walls: the pocket of a row moves to the next row, not across the arena.
            const far = (j + i + par) % 2;
            axRect(f, horizontal ? 0 : 1, far ? L - d / 2 : d / 2, (j + 0.5) * slot, d / 2, slot / 2 - 2, s, k, 'piston', horizontal ? (far ? 2 : 0) : far ? 3 : 1);
          }
        });
      },
    };
  },
});
draftModule('taskmgr_zip', {
  pace: 'every', noMirror: true, excl: ['lane'],
  knobs: { tele: [1.1, 0.8], live: 0.3, slots: 7, reach: 0.6, count: { size: [1, 2, 3] }, every: [1.5, 1.1], side: -1 },
});

draft({
  boss: 'taskmgr', id: 'end-zip', name: 'End Task: Interlock', kind: 'variant', cls: 'screen',
  idea: 'Поршни бьют сразу с двух противоположных стен через один и заходят за середину. Арена превращается в гребёнку с карманами по 45 px: опасно больше половины экрана, а не узкий край. Следующая волна переносит карман на соседнюю строку.',
  move: { mod: 'taskmgr_zip' },
});
draft({
  boss: 'taskmgr', id: 'end-side', name: 'End Task: Left / Right', kind: 'variant', cls: 'force',
  idea: 'Бросок и поршни всегда сбоку: поршни длиннее (×1,25) и шире, бросок идёт через всю длину арены, есть время сопротивляться.',
  move: { mod: 'edge', knobs: { fling: [85, 130], depth: { size: [74, 86, 98] }, side: { pick: [0, 2] } } },
});
draft({
  boss: 'taskmgr', id: 'end-top', name: 'End Task: Top / Bottom', kind: 'variant', cls: 'force',
  idea: 'Бросок и поршни всегда сверху или снизу: до стены близко, бросок почти сразу прижимает, поршней больше и они уже.',
  move: { mod: 'edge', knobs: { fling: [85, 130], depth: { size: [74, 86, 98] }, side: { pick: [1, 3] } } },
});
draft({
  boss: 'taskmgr', id: 'end-big', name: 'End Task: Big Pistons', kind: 'variant', cls: 'force',
  idea: 'Четыре широких поршня вместо семи и глубже. Промежутки между ними большие, бросок прижимает к стене, и надо успеть встать напротив пустого слота.',
  move: { mod: 'edge', knobs: { fling: [85, 130], slots: 4, depth: { size: [100, 118, 136] } } },
});

// ---------------------------------------------------------------- Grid (grid)
draft({
  boss: 'taskmgr', id: 'grid-cols', name: 'Grid: Columns', kind: 'variant', cls: 'bands',
  idea: 'Только вертикальные линии, больше штук. Уклоняться можно лишь вбок, как от сетки столбцов таблицы.',
  move: { mod: 'grid', knobs: { nx: { size: [3, 4, 6] }, ny: 0 } },
});
draft({
  boss: 'taskmgr', id: 'grid-rows', name: 'Grid: Rows', kind: 'variant', cls: 'bands',
  idea: 'Только горизонтальные линии. На низкой арене это гораздо теснее: между строками 60-80 px.',
  move: { mod: 'grid', knobs: { nx: 0, ny: { size: [2, 3, 4] } } },
});
draft({
  boss: 'taskmgr', id: 'grid-thick', name: 'Grid: Thick', kind: 'variant', cls: 'bands',
  idea: 'Мало линий, но шириной по 36 px. Крупно и редко: решётку читаешь сразу, клетки большие, но промах стоит дорого.',
  move: { mod: 'grid', knobs: { w: 18, nx: { size: [1, 2, 3] }, ny: { size: [1, 1, 2] } } },
});
draft({
  boss: 'taskmgr', id: 'grid-mesh', name: 'Grid: Spreadsheet', kind: 'variant', cls: 'bands',
  idea: 'Одна частая сетка вместо нескольких редких, с долгим предупреждением. Задача не уклониться от линии, а заранее найти клетку и встать в её середину.',
  move: { mod: 'grid', knobs: { nx: { size: [4, 5, 7] }, ny: { size: [2, 3, 3] }, count: { size: [1, 1, 2] }, tele: [1.7, 1.25] } },
});

// ---------------------------------------------------------------- Pop-ups (popups)
/** Windows slam down around one player, one side left open: a modal dialog you have to drive out of. */
define('taskmgr_cage', {
  plan(h, e, p, rng) {
    const q = pickTarget(h, rng), hw = p.w / 2, hh = p.h / 2, room = p.room;
    const mx = room + p.w + 6, my = room + p.h + 6;
    const c = q ? ahead(q, 0.3) : [W / 2, H / 2];
    const cx = clamp(c[0], mx, W - mx), cy = clamp(c[1], my, H - my);
    const all = [[cx - room - hw, cy], [cx + room + hw, cy], [cx, cy - room - hh], [cx, cy + room + hh]];
    const v: number[] = [];
    for (const w of rng.shuffle(all).slice(0, Math.round(p.walls))) v.push(round1(w[0]), round1(w[1]));
    e.d.k[0] = v;
  },
  make(e, p, rng) {
    const v = e.d.k[0] || [], o = rng.int(0, 5);
    return {
      dur: p.tele + (v.length / 2) * p.every + p.live + 0.3,
      sample(t, f) {
        for (let i = 0; i < v.length; i += 2) {
          const s = t - (i / 2) * p.every, x = v[i], y = v[i + 1];
          strike(s, p.tele, 0.16, 0.12, (q, k) => f.rect(x, y, p.w / 2, p.h / 2, 0, q, k, 'zone'));
          const a = s - p.tele;
          if (a >= 0 && a < p.live + 0.3) {
            const out = clamp01((a - p.live) / 0.3);
            f.mark('window', { x, y, x2: p.w, y2: p.h, p: out > 0 ? 1 - out : clamp01(a / 0.12), v: (o + i / 2) % 6 });
            if (a > 0.16 && out <= 0) f.solid(x, y, p.w / 2, p.h / 2);
          }
        }
      },
    };
  },
});
draftModule('taskmgr_cage', {
  sizes: ['back', 'normal'], excl: ['bounds'], noMirror: true, cd: 6,
  knobs: { tele: [1.05, 0.8], every: [0.35, 0.25], live: 3.2, w: 55, h: 36, room: 34, walls: { size: [2, 3, 3] } },
});

draft({
  boss: 'taskmgr', id: 'popups-cage', name: 'Pop-ups: Modal Dialog', kind: 'variant', cls: 'flash',
  idea: 'Окна падают не по арене, а коробкой вокруг одного игрока, одна сторона открыта (на фоне две стены из четырёх). Окна захлопываются по очереди: успел к выходу, пока не закрыли, или сидишь в коробке три секунды.',
  move: { mod: 'taskmgr_cage' },
});
draft({
  boss: 'taskmgr', id: 'popups-big', name: 'Pop-ups: Fullscreen Ads', kind: 'variant', cls: 'flash',
  idea: 'Одно-два огромных окна вместо стайки маленьких. Арена на пять секунд делится на коридоры, и удар такого окна сверху промахнуться не даёт.',
  move: { mod: 'popups', sizes: ['back', 'normal'], knobs: { count: { size: [1, 2, 3] }, w: { size: [100, 120, 140] }, h: { size: [64, 76, 88] }, every: [0.7, 0.5] } },
});
draft({
  boss: 'taskmgr', id: 'popups-spam', name: 'Pop-ups: Notifications', kind: 'variant', cls: 'small',
  idea: 'Десяток маленьких уведомлений одно за другим. Не стены, а полоса препятствий: объезжать по мелочи, а не искать коридор.',
  move: { mod: 'popups', sizes: ['back', 'normal'], knobs: { count: { size: [6, 9, 12] }, w: 32, h: 22, every: [0.2, 0.13] } },
});

// ---------------------------------------------------------------- Charge (charge): `trail` is split in two, plus more
/**
 * A copy of charge with two knobs more. reach: the longest dash, so that the length is honest (the module counts 450 px per dash and
 * fails the honest-length check of the drafts test without a trail). stay: how long a detonated lane stays live (charge: 0.22 s).
 */
define('taskmgr_dash', {
  tick(h, e, p, t) {
    const n = Math.round(p.count);
    for (let i = 0; i < n; i++) {
      if (e.d.k[i]) continue;
      const prev = i ? e.d.k[i - 1] : null;
      const at = prev ? prev[4] + prev[5] + p.rest : 0;
      if (t < at) return;
      const b = h.boss(e.bi, h.now), tg = pickTarget(h, h.rng);
      const a = tg ? Math.atan2(tg.y - b.y, tg.x - b.x) : h.rng.angle();
      const d = Math.min(p.reach, Math.max(110, (tg ? hypot(tg.x - b.x, tg.y - b.y) : 120) + p.over));
      const x = clamp(b.x + Math.cos(a) * d, 26, W - 26), y = clamp(b.y + Math.sin(a) * d, 26, H - 26);
      const dur = Math.max(0.12, hypot(x - b.x, y - b.y) / p.v);
      const t0 = t + p.tele;
      h.dash(e.bi, e.t + t0, dur, x, y);
      h.patch(e, i, [round1(b.x), round1(b.y), round1(x), round1(y), Math.round(t0 * 1000) / 1000, Math.round(dur * 1000) / 1000]);
      return;
    }
  },
  make(e, p, _rng, ctx) {
    const n = Math.round(p.count);
    return {
      dur: n * (p.tele + p.reach / p.v) + (n - 1) * p.rest + (p.trail ? 0.75 + p.stay + 0.15 : 0.05),
      sample(t, f) {
        for (let i = 0; i < n; i++) {
          const k = e.d.k[i];
          if (!k) continue;
          const s = t - k[4], a = Math.atan2(k[3] - k[1], k[2] - k[0]);
          const ex = k[2] + Math.cos(a) * 18, ey = k[3] + Math.sin(a) * 18;
          if (s < 0) f.beam(k[0], k[1], ex, ey, 20, Tele, clamp01(1 + s / p.tele), 'lane');
          else if (s < k[5] + 0.05) { const b = ctx.boss(e.bi, e.t + t); f.circle(b.x, b.y, 21, Live, 9, 'dash'); }
          if (p.trail && s > k[5] * 0.5) strike(s - k[5], 0.75, p.stay, 0.15, (q, z) => f.beam(k[0], k[1], ex, ey, 13, q, z, 'lane'));
        }
      },
    };
  },
});
draftModule('taskmgr_dash', { ...MODULES.charge, free: 0, knobs: { ...MODULES.charge.knobs, trail: 0, stay: 0.22, reach: 260 } });

draft({
  boss: 'taskmgr', id: 'charge-clean', name: 'Charge: Clean', kind: 'variant', cls: 'chase',
  idea: 'Рывок без следа: опасен только сам босс. Ушёл с линии и забыл. Рывок не длиннее 260 px.',
  move: { mod: 'taskmgr_dash' },
});
draft({
  boss: 'taskmgr', id: 'charge-burn', name: 'Charge: Burning Lane', kind: 'variant', cls: 'chase',
  idea: 'Каждый рывок оставляет полосу, которая взрывается через 0,75 с. Уйти с линии мало, надо не возвращаться на неё.',
  move: { mod: 'taskmgr_dash', knobs: { trail: 1 } },
});
draft({
  boss: 'taskmgr', id: 'charge-pinball', name: 'Charge: Pinball', kind: 'variant', cls: 'chase',
  idea: 'Три-пять рывков почти без отдыха и без следа. Каждый по отдельности легко прочитать, вместе они не дают расслабиться.',
  move: { mod: 'taskmgr_dash', knobs: { count: { size: [3, 5, 6] }, rest: [0.3, 0.15] } },
});
draft({
  boss: 'taskmgr', id: 'charge-walls', name: 'Charge: Kill Lines', kind: 'variant', cls: 'bands',
  idea: 'Полоса после рывка не вспыхивает, а остаётся опасной 1,6-2,2 с. Два-три рывка рисуют по арене треугольник из стен, и следующий рывок надо уходить уже внутри этого рисунка.',
  move: { mod: 'taskmgr_dash', knobs: { trail: 1, stay: { size: [1.6, 2.2, 2.8] } } },
});

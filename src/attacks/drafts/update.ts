// Candidate attacks of this boss: see config/drafts.ts. Nothing here is in the game. Notes for the author: docs/drafts/update.md.
import { define, type Atk, type Target } from '../engine';
import { Fade, Live, Tele, type Frame } from '../frame';
import { H, TAU, W, chase, clamp, clamp01, dots, exitDist, farCorner, flyTo, gapRing, hypot, round1, strike } from '../util';
import { draft, draftModule } from '../../config/drafts';

const boss = 'update' as const;

// ================================================================ new

/**
 * Progress Bars. The arena is five rows; every row fills from its edge like a progress bar, in jerks and stalls.
 * `full` rows go to 100 %, the others stop between `lo` and `hi` of the width. The frame of each bar (how far it will go) is shown from the start.
 * dir: 0 all rows from one side, 1 rows from opposite sides in turn, 2 each row from a random side.
 */
const SPEEDS = [0.25, 0.6, 0.9, 1, 1.15, 1.3];
define('update_bars', {
  make(_e, p, rng) {
    const rows = Math.round(p.rows), rh = H / rows, d0 = rng.sign();
    const full = new Set(rng.shuffle(Array.from({ length: rows }, (_, i) => i)).slice(0, Math.round(p.full)));
    const bars = Array.from({ length: rows }, (_, i) => {
      const goal = full.has(i) ? W : W * rng.range(p.lo, p.hi);
      const d = p.dir === 1 ? d0 * (i % 2 ? -1 : 1) : p.dir === 2 ? rng.sign() : d0;
      // Stretches of different speed; every bar reaches its goal exactly at `fill`.
      const ws = rng.shuffle(SPEEDS.slice()), ds = ws.map(() => rng.range(0.7, 1.3));
      const sd = ds.reduce((a, b) => a + b, 0), sx = ws.reduce((a, w, j) => a + w * ds[j], 0);
      const ts = [0], xs = [0];
      ws.forEach((w, j) => { ts.push(ts[j] + (ds[j] / sd) * p.fill); xs.push(xs[j] + ((w * ds[j]) / sx) * goal); });
      return { y: (i + 0.5) * rh, d, goal, ts, xs };
    });
    const front = (b: (typeof bars)[0], s: number) => {
      let j = 0;
      while (j < b.ts.length - 2 && s > b.ts[j + 1]) j++;
      return b.xs[j] + (b.xs[j + 1] - b.xs[j]) * clamp01((s - b.ts[j]) / (b.ts[j + 1] - b.ts[j]));
    };
    const piece = (f: Frame, b: (typeof bars)[0], x0: number, x1: number, s: number, k: number) => {
      const c = (x0 + x1) / 2;
      f.rect(b.d > 0 ? c : W - c, b.y, (x1 - x0) / 2, rh / 2 - 1.5, 0, s, k, 'zone');
    };
    const end = p.tele + p.fill + p.hold;
    return {
      dur: end + 0.15,
      sample(t, f) {
        const s = t - p.tele;
        for (const b of bars) {
          const x = s < 0 ? 0 : front(b, Math.min(s, p.fill));
          // What is still to come: the frame of the bar up to where it will stop.
          if (t < end && b.goal - x > 1) piece(f, b, x, b.goal, Tele, s < 0 ? t / p.tele : x / b.goal);
          if (x < 0.5) continue;
          if (t < end) piece(f, b, 0, x, Live, s);
          else if (t < end + 0.15) piece(f, b, 0, x, Fade, (t - end) / 0.15);
        }
      },
    };
  },
});
draftModule('update_bars', {
  sizes: ['normal', 'heavy'], excl: ['lane', 'safe'], noMirror: true, cd: 6,
  knobs: { tele: [1.6, 1.2], fill: [8, 6.5], rows: 5, full: { size: [2, 3, 4] }, lo: 0.3, hi: 0.55, hold: 0.6, dir: 0 },
});
draft({
  boss, id: 'bars', name: 'Progress Bars', kind: 'new', cls: 'screen', move: { mod: 'update_bars' },
  idea: 'Экран из пяти полос, каждая заполняется от края рывками и остановками, как полоса загрузки. Часть дойдёт до 100 %, часть встанет на полпути: надо заранее перебраться в полосу, которая не дойдёт, и держаться впереди её края.',
});

/**
 * Configuring Updates. Concentric bands around the boss strike one after another ("stage 1 of 3").
 * order 1: from the boss out, -1: from the outside in, 0: shuffled. The last band is everything beyond the outer edge.
 */
define('update_stages', {
  make(e, p, rng, ctx) {
    const n = Math.round(p.n), b = ctx.boss(e.bi, e.t);
    const edge = (i: number) => (i + 1) * p.step;
    const idx = Array.from({ length: n }, (_, i) => i);
    const order = p.order > 0 ? idx : p.order < 0 ? idx.reverse() : rng.shuffle(idx);
    const band = (f: Frame, i: number, s: number, k: number) => {
      if (i === 0) f.circle(b.x, b.y, edge(0), s, k, 'zone');
      else if (i === n - 1) f.outside([{ x: b.x, y: b.y, r: edge(n - 2) }], s, k);
      else f.arc(b.x, b.y, (edge(i - 1) + edge(i)) / 2, p.step / 2, 0, TAU, s, k, 'zone');
    };
    return {
      dur: p.tele + (n - 1) * p.every + p.live + 0.15,
      sample(t, f) {
        order.forEach((i, j) => strike(t - j * p.every, p.tele, p.live, 0.15, (s, k) => band(f, i, s, k)));
      },
    };
  },
});
draftModule('update_stages', {
  sizes: ['normal', 'heavy'], excl: ['safe', 'grid'], noMirror: true, cd: 4,
  knobs: { tele: [1.3, 1.0], live: 0.3, every: [1.25, 0.95], n: { size: [2, 3, 4] }, step: { size: [90, 70, 58] }, order: 1 },
});
draft({
  boss, id: 'stages', name: 'Configuring Updates', kind: 'new', cls: 'flash',
  move: { mod: 'update_stages' },
  idea: 'Кольца вокруг босса бьют по очереди, от центра наружу: этап 1 из 3, 2 из 3. Спасает только кольцо, которое уже отработало: надо перескочить в него сразу после удара и переждать там остальные.',
});

/**
 * Downloading. Packets fly in from the edges of the arena to the boss; every packet that arrives makes the core around the boss bigger.
 * Launch points walk around the border by the golden ratio, so they come from everywhere evenly.
 */
define('update_download', {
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
draftModule('update_download', {
  sizes: ['back', 'normal'], pace: 'every', noMirror: true, cd: 4,
  knobs: { tele: [1, 0.7], v: [36, 58], every: [0.34, 0.24], live: { size: [3, 4.5, 6] }, r: { size: [4.4, 5, 5.6] }, c0: 12, core: { size: [28, 36, 44] }, hold: 0.5 },
});
draft({
  boss, id: 'download', name: 'Downloading', kind: 'new', cls: 'small',
  move: { mod: 'update_download' },
  idea: 'Пакеты летят не от босса, а к нему, со всех краёв экрана; каждый долетевший раздувает ядро вокруг босса. Опасность приходит со спины, а круги вокруг босса с каждой секундой приходится закладывать шире.',
});

/**
 * Lag. Echoes of one player replay where that player was `lag`, 2 x `lag`... seconds ago. The host records the track every LAG_DT.
 * Driving straight is safe; a U-turn, a tight loop or a lap of the wrong length runs into your own past.
 */
const LAG_DT = 0.2;
define('update_lag', {
  tick(h, e, p, t) {
    if (t < 0 || t > p.live + LAG_DT) return;
    const i = Math.floor(Math.min(t, p.live) / LAG_DT);
    if (e.d.k[i]) return;
    const tg = chase(h, e, h.rng);
    if (tg) for (let j = 0; j <= i; j++) if (!e.d.k[j]) h.patch(e, j, [round1(tg.x), round1(tg.y)]);
  },
  make(e, p) {
    const n = Math.round(p.n);
    const at = (q: number): [number, number] | null => {
      const i = Math.floor(q / LAG_DT), u = q / LAG_DT - i, a = e.d.k[i];
      if (!a) return null;
      const b = e.d.k[i + 1] ?? a;
      return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
    };
    return {
      dur: n * p.lag + p.live + 0.15,
      sample(t, f) {
        for (let j = 1; j <= n; j++) {
          const q = t - j * p.lag, z = q < 0 ? null : at(Math.min(q, p.live));
          if (!z || q > p.live + 0.15) continue;
          if (q < p.tele) { f.circle(z[0], z[1], p.r, Tele, q / p.tele, 'zone'); continue; }
          if (q > p.live) { f.circle(z[0], z[1], p.r, Fade, (q - p.live) / 0.15, 'zone'); continue; }
          f.circle(z[0], z[1], p.r, Live, q - p.tele, 'zone');
          // Where it goes next: the player's own track.
          const pts: number[] = [];
          for (let d = 0.2; d <= 0.8 && q + d <= p.live; d += 0.2) { const w = at(q + d); if (w) pts.push(w[0], w[1]); }
          if (pts.length) f.mark('dots', { pts, p: 1 });
        }
      },
    };
  },
});
draftModule('update_lag', {
  sizes: ['back', 'normal'], excl: ['chase'], noMirror: true, cd: 5,
  knobs: { tele: 0.6, n: { size: [1, 2, 3] }, lag: 1.2, r: { size: [15, 16, 17] }, live: 6 },
});
draft({
  boss, id: 'lag', name: 'Lag', kind: 'new', cls: 'chase',
  move: { mod: 'update_lag' },
  idea: 'За одним игроком едут его же тени с задержкой 1,2 с, 2,4 с, 3,6 с, точно по его следу. Пока едешь вперёд, они безвредны; разворот, тугая петля или круг вокруг босса неудачной длины въезжает в собственное прошлое.',
});

/**
 * Display Driver. The screen "rotates": the whole arena slopes towards one wall (an acceleration, like gravity), and that wall is a hazard.
 * Every `period` it turns 90 degrees (turn 1) or flips to the opposite wall (turn 2).
 */
const SIDES = [[-1, 0], [0, -1], [1, 0], [0, 1]];
define('update_tilt', {
  make(_e, p, rng) {
    const count = Math.round(p.count), sides = [rng.int(0, 3)];
    for (let i = 1; i < count; i++) sides.push((sides[i - 1] + (p.turn === 2 ? 2 : rng.pick([1, 3]))) % 4);
    return {
      dur: count * p.period + p.tele + 0.15,
      sample(t, f) {
        sides.forEach((side, i) => {
          const [dx, dy] = SIDES[side], s0 = t - i * p.period, s = s0 - p.tele;
          if (s0 < 0 || s > p.period + 0.15) return;
          strike(s0, p.tele, p.period, 0.15, (q, k) => {
            const h = dx
              ? f.rect(dx < 0 ? p.band / 2 : W - p.band / 2, H / 2, p.band / 2, H / 2, 0, q, k, 'zone')
              : f.rect(W / 2, dy < 0 ? p.band / 2 : H - p.band / 2, W / 2, p.band / 2, 0, q, k, 'zone');
            h.drain = true;
          });
          if (s >= 0 && s < p.period) {
            // A far-away centre makes the pull nearly even over the arena, a little stronger near the low wall.
            const k = clamp01(s / 0.6) * clamp01((p.period - s) / 0.3);
            f.radial(W / 2 + dx * 900, H / 2 + dy * 900, -p.g * k, 2400);
          }
          if (s < p.period) for (let a = 0; a < 3; a++) for (let c = 0; c < 2; c++)
            f.mark('flow', { x: (W * (a + 0.5)) / 3, y: (H * (c + 0.5)) / 2, x2: dx, y2: dy, p: s < 0 ? s0 / p.tele : 0.5, r: 2 });
        });
      },
    };
  },
});
draftModule('update_tilt', {
  sizes: ['back', 'normal'], excl: ['force', 'bounds'], noMirror: true, cd: 6,
  knobs: { tele: [1.4, 1.1], g: [40, 58], period: [3.4, 2.8], count: { size: [1, 2, 3] }, band: 30, turn: 1 },
});
draft({
  boss, id: 'tilt', name: 'Display Driver', kind: 'new', cls: 'force',
  move: { mod: 'update_tilt' },
  idea: 'Экран «поворачивается»: вся арена плавно кренится к одной стене, как гравитация, а эта стена опасна. Каждые 3 с крен поворачивается на 90°. Сила тянет не к точке, а к стороне, такого нет ни у одной атаки.',
});

// ================================================================ variations

// ---- Loading Spinner (star): which way the star turns between bursts. In the game it is random every burst.
/** star with `turn`: 0 random every burst (as now), 1 always the same way, 2 back and forth. `shift` = turn per burst in half gaps. */
define('update_spinner', {
  make(e, p, rng, ctx) {
    const n = Math.round(p.n), count = Math.round(p.count), st = p.st || 'beam', d0 = rng.sign();
    const bursts: number[] = [];
    let a = rng.angle();
    for (let i = 0; i < count; i++) {
      bursts.push(a);
      const sign = p.turn === 1 ? d0 : p.turn === 2 ? (i % 2 ? -d0 : d0) : rng.sign();
      a += (Math.PI / n) * p.shift * (p.turn ? 1 : rng.range(0.75, 1.25)) * sign;
    }
    return {
      dur: (count - 1) * p.every + p.tele + p.live + 0.25,
      sample(t, f) {
        const b = ctx.boss(e.bi, e.t + t);
        bursts.forEach((a0, i) => strike(t - i * p.every, p.tele, p.live, 0.25, (s, k) => {
          for (let j = 0; j < n; j++) f.ray(b.x, b.y, a0 + (j * TAU) / n, 0, 540, p.w, s, k, st, p.w2 || 0);
        }));
      },
    };
  },
});
draftModule('update_spinner', {
  pace: 'every', excl: ['beam', 'star'],
  knobs: { tele: [1.05, 0.62], live: 0.25, n: { size: [3, 5, 6] }, w: 10, count: { size: [2, 4, 6] }, every: [1.1, 0.75], turn: 0, shift: 1 },
});
draft({
  boss, id: 'spin_tick', name: 'Loading Spinner: ticking', kind: 'variant', cls: 'bands',
  move: { mod: 'update_spinner', knobs: { turn: 1, shift: 0.6 } },
  idea: 'Звезда каждый раз поворачивается в одну и ту же сторону на треть промежутка, как стрелка загрузки. Не угадывать, а ехать по кругу вместе с ней.',
});
draft({
  boss, id: 'spin_flip', name: 'Loading Spinner: back and forth', kind: 'variant', cls: 'bands',
  move: { mod: 'update_spinner', knobs: { turn: 2, shift: 1 } },
  idea: 'Звезда ходит туда-обратно между двумя положениями, лучи второго ровно в просветах первого. Безопасные места неподвижны, но узкие: найти и стоять, а не убегать.',
});
draft({
  boss, id: 'spin_fan', name: 'Loading Spinner: fan', kind: 'variant', cls: 'bands',
  move: { mod: 'star', knobs: { n: { size: [2, 2, 3] }, w: 22, count: { size: [2, 4, 6] }, every: [1.3, 0.95] } },
  idea: 'Вместо пяти тонких лучей две-три толстые лопасти: огромные сектора свободны, зато лопасть широкая и через неё не проскочить в последний момент.',
});

draft({
  boss, id: 'spin_hold', name: 'Loading Spinner: hold', kind: 'variant', cls: 'bands',
  move: { mod: 'star', knobs: { live: 0.9, count: { size: [1, 2, 3] }, every: [1.6, 1.2] } },
  idea: 'Вспышек меньше, но каждая держится 0,9 с вместо 0,25. Не проскакивать сквозь луч, а встать в просвет и переждать.',
});

// ---- Do Not Turn Off (stream with freeze)
/**
 * The free-aimed part of stream with freezing, and an honest length: `stream` counts every bullet to the farthest corner and every freeze
 * up to that moment, so with long freezes its screen is empty for the last 3-7 s (the test catches it). Here each bullet is followed to its own exit.
 * Same knobs as Do Not Turn Off; ret = seconds out and back (the bullets come back to where they started).
 */
define('update_freeze', {
  make(e, p, rng, ctx) {
    const n = Math.round(p.n), count = Math.round(p.count), fe = p.freeze, ff = p.freezeFor, a0 = rng.angle();
    const org = Array.from({ length: count }, (_, i) => ctx.boss(e.bi, e.t + p.tele + i * p.every));
    const clock = (t: number) => { const s = Math.max(0, t - p.tele), i = Math.floor(s / (fe + ff)); return Math.min(t, p.tele) + i * fe + Math.min(s - i * (fe + ff), fe); };
    const real = (m: number) => { if (m <= p.tele) return m; const s = m - p.tele, i = Math.floor(s / fe); return p.tele + i * (fe + ff) + (s - i * fe); };
    const angle = (i: number, j: number) => a0 + i * p.step + (j * TAU) / n;
    const life = (o: { x: number; y: number }, a: number) => p.ret || (exitDist(o.x, o.y, a) + p.r * 2 + 2) / p.v;
    let last = 0;
    for (let i = 0; i < count; i++) for (let j = 0; j < n; j++) {
      const a = angle(i, j), o = org[i];
      last = Math.max(last, p.tele + i * p.every + j * p.seq + life({ x: o.x + Math.cos(a) * 16, y: o.y + Math.sin(a) * 16 }, a));
    }
    return {
      dur: real(last),
      sample(t0, f) {
        const t = clock(t0), frozen = t0 > p.tele && clock(t0 + 0.02) === t, st = frozen ? 'frozen' : 'bullet';
        if (t < p.tele) {
          const k = t / p.tele, b = ctx.boss(e.bi, e.t + t);
          for (let j = 0; j < n; j++) f.ray(b.x, b.y, angle(0, j), 22, 22 + 50 * k, p.r, Tele, k, 'path');
        }
        for (let i = 0; i < count; i++) {
          const s = t - p.tele - i * p.every;
          if (s < 0) break;
          const o = org[i];
          for (let j = 0; j < n; j++) {
            const q = s - j * p.seq, a = angle(i, j), x = o.x + Math.cos(a) * 16, y = o.y + Math.sin(a) * 16;
            if (q < 0 || q > life({ x, y }, a)) continue;
            const z = flyTo(x, y, a, p.v, q, { r: p.r, ret: p.ret || 0 });
            f.bullet(z.x, z.y, z.r, q, st);
          }
        }
      },
    };
  },
});
draftModule('update_freeze', {
  pace: 'every', reversible: true,
  knobs: { tele: [0.9, 0.6], n: { size: [7, 9, 11] }, count: { size: [2, 3, 4] }, every: [1.4, 1.05], step: 0.21, v: [44, 66], r: { size: [3.75, 4.4, 5] }, seq: 0, ret: 0, freeze: [1.8, 1.4], freezeFor: [1.2, 1] },
});
// Only described in docs/drafts/update.md: aimed fan (its length is not known when it is made).
draft({
  boss, id: 'dnto_stop', name: 'Do Not Turn Off: stop-motion', kind: 'variant', cls: 'small',
  move: { mod: 'update_freeze', knobs: { freeze: [0.8, 0.6], freezeFor: [1.6, 1.3] } },
  idea: 'Пули почти всё время стоят и делают короткие рывки. Это не поток, а поле мин, которое переставляется: смотреть на него и проезжать между рывками.',
});
draft({
  boss, id: 'dnto_spiral', name: 'Do Not Turn Off: frozen spiral', kind: 'variant', cls: 'small',
  move: { mod: 'update_freeze', knobs: { n: { size: [16, 22, 28] }, count: 1, seq: 0.09 } },
  idea: 'Одна длинная очередь по кругу рисует спираль, замирая, спираль становится лабиринтом вокруг босса, по рукаву которого можно выехать.',
});
draft({
  boss, id: 'dnto_big', name: 'Do Not Turn Off: big', kind: 'variant', cls: 'small',
  move: { mod: 'update_freeze', knobs: { n: { size: [3, 3, 4] }, r: { size: [7.5, 8.8, 10] } } },
  idea: 'Пули вдвое крупнее, а их втрое меньше. Замерзшие крупные пули это редкие колонны, их видно издалека.',
});

draft({
  boss, id: 'dnto_back', name: 'Do Not Turn Off: undoing changes', kind: 'variant', cls: 'small',
  move: { mod: 'update_freeze', knobs: { ret: 9 } },
  idea: 'Пули улетают, замирают и возвращаются в босса («отмена изменений»). Опасно и за спиной, и тем, кто ездит вокруг босса.',
});
draft({
  boss, id: 'dnto_spokes', name: 'Do Not Turn Off: spokes', kind: 'variant', cls: 'small',
  move: { mod: 'update_freeze', knobs: { step: 0 } },
  idea: 'Волны летят по одним и тем же направлениям и выстраиваются в спицы. Замёрзшие спицы это прямые коридоры от босса к краям.',
});

// ---- Restarting (dark)
/** dark that blinks: `count` dark spells of `on` seconds with `off` seconds of light between them. */
define('update_blink', {
  make(_e, p) {
    const n = Math.round(p.count), cyc = p.on + p.off;
    return {
      dur: p.tele + (n - 1) * cyc + p.on + 0.8,
      sample(t, f) {
        if (t < p.tele) { f.dark = Math.floor(t * 9) % 3 === 0 ? 0.5 : 0; return; }
        const s = t - p.tele, i = Math.min(n - 1, Math.floor(s / cyc)), u = s - i * cyc;
        f.dark = u < p.on ? p.a * clamp01(u / 0.15) : p.a * (1 - clamp01((u - p.on) / (i === n - 1 ? 0.8 : 0.3)));
      },
    };
  },
});
draftModule('update_blink', { sizes: ['back'], noMirror: true, cd: 7, knobs: { tele: 1.1, on: 1.8, off: 1.1, count: 4, a: 0.95 } });
draft({
  boss, id: 'dark_blink', name: 'Restarting: reboot loop', kind: 'variant', cls: 'screen',
  move: { mod: 'update_blink' },
  idea: 'Свет гаснет на 1,8 с и включается на 1,1 с, четыре раза. В светлые моменты успеваешь увидеть всё, в тёмные едешь по памяти.',
});
draft({
  boss, id: 'dark_cut', name: 'Restarting: power cut', kind: 'variant', cls: 'screen',
  move: { mod: 'dark', knobs: { live: 3.5, a: 1 } },
  idea: 'Короткая полная темнота на 3,5 с вместо долгих сумерек: выпадает кусок другой атаки, а не весь бой.',
});

// ---- Homing (shared)
/**
 * homing with: fast = speed of every second missile on a player (the author: one of two 1.4 times faster),
 * one = all missiles at one player, from = launched that many px behind the player instead of from the boss, seq = seconds between launches.
 */
const TURNS = [1, 0.7, 1.35, 0.85];
const ORDER = new WeakMap<Atk, Target[]>();
define('update_homing', {
  tick(h, e, p, t) {
    const n = Math.round(p.n), done = e.d.k[-1]?.[0] ?? 0;
    if (t < 0 || done >= n) return;
    let ts = ORDER.get(e);
    if (!ts) { const all = h.rng.shuffle(h.targets()); ts = p.one ? all.slice(0, 1) : all; ORDER.set(e, ts); }
    const b = h.boss(e.bi, h.now);
    let i = done;
    for (; i < n && t >= i * p.seq; i++) {
      const id = ts.length ? ts[i % ts.length].id : '', tg = h.targets().find((q) => q.id === id) ?? null;
      // Shared evenly, the odd ones go to random players; missiles on one player differ.
      const nth = ts.length ? Math.floor(i / ts.length) : i;
      let x = 0, y = 0, a = 0, behind = false;
      if (p.from && tg) {
        x = clamp(tg.x - Math.cos(tg.a) * p.from, 12, W - 12); y = clamp(tg.y - Math.sin(tg.a) * p.from, 12, H - 12);
        behind = hypot(tg.x - x, tg.y - y) > 60;
        a = Math.atan2(tg.y - y, tg.x - x);
      }
      if (!behind) {
        a = (tg ? Math.atan2(tg.y - b.y, tg.x - b.x) : h.rng.angle()) + (n > 1 && !p.seq ? (i / (n - 1) - 0.5) * 2.4 : h.rng.range(-0.6, 0.6));
        x = clamp(b.x + Math.cos(a) * 24, 12, W - 12); y = clamp(b.y + Math.sin(a) * 24, 12, H - 12);
      }
      h.spawn(e, 'homing', x, y, a, { r: p.r, v: p.v * (nth % 2 ? p.fast : 1), turn: p.turn * TURNS[nth % TURNS.length], life: p.live, tele: p.tele, trail: 0, target: tg?.id ?? '' });
    }
    e.d.k[-1] = [i]; // host-local, not broadcast
  },
  make: (_e, p) => ({ dur: (Math.round(p.n) - 1) * p.seq + p.tele + p.live + 0.4, sample() {} }),
});
draftModule('update_homing', {
  sizes: ['back', 'normal'], excl: ['chase'], noMirror: true, cd: 3,
  knobs: { tele: 0.8, n: { size: [2, 3, 4] }, v: [73, 97], turn: [1.5, 2.1], r: 7, live: 5.8, fast: 1, one: 0, from: 0, seq: 0 },
});
draft({
  boss, id: 'homing_pair', name: 'Homing: fast second', kind: 'variant', cls: 'chase',
  move: { mod: 'update_homing', knobs: { fast: 1.4 } },
  idea: 'Каждая вторая ракета на игроке в 1,4 раза быстрее, как просил автор. Медленную можно увести и сжечь, быструю только перекрутить поворотом.',
});
draft({
  boss, id: 'homing_one', name: 'Homing: one victim', kind: 'variant', cls: 'chase',
  move: { mod: 'update_homing', knobs: { one: 1 } },
  idea: 'Все ракеты на одного случайного игрока. Ему тяжело, остальные свободны и могут проехать рядом, чтобы ракеты врезались не в него.',
});
draft({
  boss, id: 'homing_ambush', name: 'Homing: from behind', kind: 'variant', cls: 'chase',
  move: { mod: 'update_homing', knobs: { from: 120 } },
  idea: 'Ракеты появляются не у босса, а в 120 px за спиной игрока, с предупреждением на месте появления. Опасность там, куда не смотришь.',
});
draft({
  boss, id: 'homing_seq', name: 'Homing: one by one', kind: 'variant', cls: 'chase',
  move: { mod: 'update_homing', knobs: { seq: 0.9, n: { size: [3, 4, 5] } } },
  idea: 'Ракеты вылетают по одной раз в 0,9 с, а не пачкой. Не стая, которую уводишь разом, а очередь: каждую надо обыграть отдельно.',
});

draft({
  boss, id: 'homing_big', name: 'Homing: big and slow', kind: 'variant', cls: 'chase',
  move: { mod: 'homing', knobs: { r: 12, v: [52, 66], turn: [2.2, 2.8] } },
  idea: 'Ракеты почти вдвое крупнее и медленнее машины, зато поворачивают круче. Их не перегнать в лоб, но легко увести по дуге.',
});

// ---- Freeze as a device: a ring wave that stops and goes on
define('update_ringfreeze', {
  make(e, p, rng, ctx) {
    const n = Math.round(p.n), count = Math.round(p.count), gh = p.gap / 2 / 90, R0 = 22;
    const fe = p.freeze, ff = p.freezeFor, c = fe + ff;
    // Moving seconds of a ring after `s` real seconds, and back.
    const clock = (s: number) => { if (s <= 0) return s; const i = Math.floor(s / c); return i * fe + Math.min(s - i * c, fe); };
    const real = (m: number) => Math.floor(m / fe) * c + (m % fe);
    const rings = [] as { t: number; g: number; x: number; y: number; end: number; far: number }[];
    let g = rng.angle();
    for (let i = 0; i < count; i++) {
      const t = p.tele + i * p.every, b = ctx.boss(e.bi, e.t + (i === 0 ? 0 : t));
      if (i > 0) g += rng.sign() * rng.range(0.35, Math.min(Math.PI / Math.max(1, n), 0.75 * p.every));
      const far = farCorner(b.x, b.y);
      rings.push({ t, g, x: b.x, y: b.y, end: t + real((far + p.w + 4 - R0) / p.v), far });
    }
    return {
      dur: Math.max(...rings.map((q) => q.end)),
      sample(t, f) {
        for (const q of rings) {
          const s = t - q.t, lead = Math.min(p.tele, 0.9);
          if (s < -lead || t > q.end) continue;
          if (s < 0) {
            const k = 1 + s / lead;
            gapRing(f, q.x, q.y, R0, p.w, n, q.g, gh, Tele, k);
            for (let i = 0; i < n; i++) {
              const base = q.g + (i * TAU) / n;
              dots(f, 12, k, (u) => { const r = R0 + u * (q.far - R0); return [q.x + Math.cos(base) * r, q.y + Math.sin(base) * r]; });
            }
          } else gapRing(f, q.x, q.y, R0 + p.v * clock(s), p.w, n, q.g, gh, Live, 9);
        }
      },
    };
  },
});
draftModule('update_ringfreeze', {
  reversible: true,
  knobs: { tele: [1.3, 0.9], v: [36, 58], w: 8, n: 3, gap: { size: [92, 77, 70] }, count: { size: [1, 2, 3] }, every: [2.8, 2], freeze: [1.4, 1.1], freezeFor: [0.9, 0.8] },
});
draft({
  boss, id: 'ring_freeze', name: 'Ring Wave: not responding', kind: 'variant', cls: 'bands',
  move: { mod: 'update_ringfreeze' },
  idea: 'Кольцо расходится, замирает на 0,9 с и идёт дальше. Пока стоит, это стена вокруг босса, через которую можно спокойно проехать в проход, но только успей до рывка.',
});

// ---- the new ones: the order that is picked now goes into variants
draft({
  boss, id: 'stages_in', name: 'Configuring Updates: from outside', kind: 'variant', cls: 'flash',
  move: { mod: 'update_stages', knobs: { order: -1 } },
  idea: 'Те же кольца, но первым бьёт всё снаружи, последним круг у босса. Надо прижаться к боссу, а в конце выскочить наружу.',
});

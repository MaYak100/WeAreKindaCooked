// Candidate attacks of this boss: see config/drafts.ts. Nothing here is in the game.
import { define } from '../engine';
import { Fade, Live, Tele, type Frame } from '../frame';
import { H, TAU, W, ahead, clamp, clamp01, hypot, pickTarget, round1, strike } from '../util';
import { draft, draftModule } from '../../config/drafts';

// =====================================================================================================================
// A. New attacks
// =====================================================================================================================

// ---- Heap Wells: a few pulling points with small cores; the line goes between them, where the pulls cancel out.
define('gc_wells', {
  make(_e, p, rng) {
    const n = Math.round(p.n), pts: number[][] = [];
    for (let i = 0; i < n; i++) {
      let best = [W / 2, H / 2], bs = -1;
      for (let q = 0; q < 16; q++) {
        const x = rng.range(56, W - 56), y = rng.range(44, H - 44);
        let d = 999;
        for (const o of pts) d = Math.min(d, hypot(x - o[0], y - o[1]));
        d += rng.next() * 10;
        if (d > bs) { bs = d; best = [x, y]; }
      }
      pts.push(best);
    }
    return {
      dur: p.tele + p.live + 0.3,
      sample(t, f) {
        const s = t - p.tele, u = clamp01(s / p.live);
        for (const [x, y] of pts) {
          // The core grows while it collects: it is shown at its final size from the start.
          strike(t, p.tele, p.live, 0.3, (st, k) => f.circle(x, y, st === Live ? p.core * (0.6 + 0.4 * u) : p.core, st, k, 'core'));
          if (s < 0) { f.mark('swirl', { x, y, r: p.r * 0.6, p: t / p.tele, v: 0, x2: -1 }); continue; }
          if (s < p.live) {
            f.radial(x, y, -p.g * (0.7 + 0.3 * u), p.r);
            f.mark('swirl', { x, y, r: p.r, p: 1, v: 0, x2: -1 });
          }
        }
      },
    };
  },
});
draftModule('gc_wells', {
  sizes: ['back', 'normal'], steady: true, excl: ['force'], noMirror: true, cd: 4,
  knobs: { tele: [1.3, 1.0], n: { size: [2, 3, 4] }, g: [55, 80], r: 105, core: 17, live: 4.6 },
});
draft({
  boss: 'gc', id: 'wells', name: 'Heap Wells', kind: 'new', cls: 'force',
  idea: 'На арене появляются 2-4 точки притяжения с маленьким растущим ядром. Ехать надо между ними, где тяги гасят друг друга: гравитация впервые не вокруг босса, а картой из нескольких колодцев.',
  move: { mod: 'gc_wells' },
});

// ---- Debris: junk flies in from every edge towards the boss, speeding up, and the boss pulls the cars a little too.
/** A point on the arena's edge, `u` from 0 to the perimeter, clockwise from the top left corner, 6 px inside. */
const edgePt = (u: number): [number, number] => {
  if (u < W) return [u, 6];
  if (u < W + H) return [W - 6, u - W];
  if (u < 2 * W + H) return [W - (u - W - H), H - 6];
  return [6, H - (u - 2 * W - H)];
};
define('gc_debris', {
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
        if (t > p.tele && t < end) {
          f.radial(b.x, b.y, -p.g, 330);
          f.mark('swirl', { x: b.x, y: b.y, r: 120, p: 1, v: 0, x2: -1 });
        }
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
draftModule('gc_debris', {
  sizes: ['back', 'normal'], pace: 'every', excl: ['force'], noMirror: true, cd: 3,
  knobs: { tele: [1.1, 0.8], n: { size: [10, 13, 16] }, count: { size: [1, 2, 3] }, every: [1.9, 1.4], v: [52, 68], acc: [24, 34], r: 6, eat: 20, g: [24, 34] },
});
draft({
  boss: 'gc', id: 'debris', name: 'Debris', kind: 'new', cls: 'small',
  idea: 'Со всех краёв к боссу слетается мусор, медленно стартует и разгоняется, а босс слегка тянет машину к себе. Пули летят не от босса, а к нему: у центра они густеют, и спасение на окраине, против тяги.',
  move: { mod: 'gc_debris' },
});

// ---- Sweeper: cells of the arena are marked, then a front crosses it and each marked cell goes off as the front reaches it.
define('gc_sweep', {
  make(_e, p, rng) {
    const cols = 8, rows = 5, cw = W / cols, rh = H / rows, count = Math.round(p.count), d0 = rng.sign();
    const sweeps = Array.from({ length: count }, (_, i) => {
      const m: boolean[][] = [];
      for (let c = 0; c < cols; c++) {
        // Never more than three cells of five in one column: there is always somewhere to wait for the front.
        const k = clamp(Math.round(rows * p.share + rng.range(-0.6, 0.6)), 1, rows - 2), order = rng.shuffle([0, 1, 2, 3, 4]), col = [false, false, false, false, false];
        for (let j = 0; j < k; j++) col[order[j]] = true;
        m.push(col);
      }
      return { d: i % 2 ? -d0 : d0, m, t0: i * (p.tele * 0.5 + cols * p.every) };
    });
    const last = sweeps[count - 1].t0 + p.tele + (cols - 1) * p.every;
    return {
      dur: last + p.live + 0.15,
      sample(t, f) {
        for (const w of sweeps) {
          const s = t - w.t0;
          if (s < 0) continue;
          for (let c = 0; c < cols; c++) {
            const order = w.d > 0 ? c : cols - 1 - c, T = p.tele + order * p.every;
            for (let r = 0; r < rows; r++) if (w.m[c][r])
              strike(s, T, p.live, 0.15, (st, k) => f.rect((c + 0.5) * cw, (r + 0.5) * rh, cw / 2 - 1.5, rh / 2 - 1.5, 0, st, k, 'zone'));
          }
          // The broom: arrows on the front, from the side it starts on.
          const front = (s - p.tele) / p.every + 0.5;
          if (front > -1.5 && front < cols) {
            const x = w.d > 0 ? Math.max(0.3, front) * cw : W - Math.max(0.3, front) * cw;
            for (let r = 0; r < rows; r++) f.mark('flow', { x, y: (r + 0.5) * rh, x2: w.d, y2: 0, p: clamp01(s / p.tele), r: 2 });
          }
        }
      },
    };
  },
});
draftModule('gc_sweep', {
  sizes: ['normal', 'heavy'], excl: ['grid'],
  knobs: { tele: [1.4, 1.05], every: [0.72, 0.52], live: 0.3, share: { size: [0.3, 0.42, 0.55] }, count: { size: [1, 1, 2] } },
});
draft({
  boss: 'gc', id: 'sweeper', name: 'Sweeper', kind: 'new', cls: 'flash',
  idea: 'Сначала помечается сетка клеток, потом через арену проходит фронт, и метки срабатывают ровно в момент, когда он до них дошёл. Ответ один и понятный: встать в пустую клетку, пропустить фронт и ехать за ним по уже чистому.',
  move: { mod: 'gc_sweep' },
});

// ---- Event Horizon: a big draining disc grows around the boss and everything is pulled into it.
define('gc_horizon', {
  make(e, p, _rng, ctx) {
    return {
      dur: p.tele + p.live + 0.3,
      sample(t, f) {
        const b = ctx.boss(e.bi, e.t + t), s = t - p.tele;
        strike(t, p.tele, p.live, 0.3, (st, k) => {
          const h = f.circle(b.x, b.y, st === Live ? p.R * (0.55 + 0.45 * clamp01(k / p.time)) : p.R, st, k, 'core');
          if (st !== Tele) h.drain = true;
        });
        if (s < 0) f.mark('swirl', { x: b.x, y: b.y, r: p.R + 30, p: t / p.tele, v: 0, x2: -1 });
        else if (s < p.live) {
          f.radial(b.x, b.y, -p.g, 330);
          f.mark('swirl', { x: b.x, y: b.y, r: p.R + 60, p: 1, v: 0, x2: -1 });
        }
      },
    };
  },
});
draftModule('gc_horizon', {
  sizes: ['normal', 'heavy'], steady: true, excl: ['safe', 'dash', 'force'], noMirror: true, cd: 6,
  knobs: { tele: [1.8, 1.4], g: [42, 60], R: { size: [84, 102, 120] }, time: 1.3, live: 4.6 },
});
draft({
  boss: 'gc', id: 'horizon', name: 'Event Horizon', kind: 'new', cls: 'screen',
  idea: 'Вокруг босса растёт большой выжигающий круг, и всё тянет внутрь. Надо держаться у края круга, постоянно подруливая наружу: тяга и большая зона вместе, круги вокруг босса становятся широкими.',
  move: { mod: 'gc_horizon' },
});

// ---- Dangling Pointer: a small black hole crawls after a player and pulls the car into its core.
const HOLE_STEP = 0.25;
/** Holes on the same player crawl at different speeds, so they never move as one. */
const HOLE_SP = [1, 0.75, 1.25];
define('gc_hole', {
  plan(h, e, p, rng) {
    const n = Math.round(p.n), ts = rng.shuffle(h.targets()), b = h.boss(e.bi, h.now), v: number[] = [];
    e.d.tg = [];
    for (let i = 0; i < n; i++) {
      const tg = ts.length ? ts[i % ts.length] : null;
      e.d.tg.push(tg?.id ?? '');
      const a = (tg ? Math.atan2(tg.y - b.y, tg.x - b.x) : rng.angle()) + (i - (n - 1) / 2) * 0.9;
      v.push(round1(clamp(b.x + Math.cos(a) * 36, p.core, W - p.core)), round1(clamp(b.y + Math.sin(a) * 36, p.core, H - p.core)));
    }
    e.d.k[0] = v;
  },
  tick(h, e, p, t) {
    const s = t - p.tele;
    if (s < 0) return;
    const steps = Math.ceil(p.live / HOLE_STEP) + 1, want = Math.min(steps, Math.floor(s / HOLE_STEP) + 1);
    const tg = e.d.tg || [], men = new Set(tg.filter(Boolean)).size || 1;
    for (let j = 1; j <= want; j++) {
      if (e.d.k[j]) continue;
      const prev = e.d.k[j - 1];
      if (!prev) return;
      const next: number[] = [];
      for (let i = 0; i < prev.length / 2; i++) {
        const x = prev[i * 2], y = prev[i * 2 + 1];
        const q = h.targets().find((z) => z.id === tg[i]) ?? pickTarget(h, h.rng);
        const dx = q ? q.x - x : 0, dy = q ? q.y - y : 0, d = hypot(dx, dy), step = Math.min(d, p.v * HOLE_SP[Math.floor(i / men) % 3] * HOLE_STEP);
        next.push(round1(clamp(x + (d > 0.01 ? (dx / d) * step : 0), p.core, W - p.core)), round1(clamp(y + (d > 0.01 ? (dy / d) * step : 0), p.core, H - p.core)));
      }
      h.patch(e, j, next);
    }
  },
  make(e, p) {
    // Position at s: between step j and j + 1, where step j is where the host sent the hole at s = (j - 1) * HOLE_STEP.
    const at = (s: number, i: number): [number, number] => {
      let j = Math.max(0, Math.floor(s / HOLE_STEP));
      while (j > 0 && !e.d.k[j]) j--;
      const a = e.d.k[j] || e.d.k[0] || [], b = e.d.k[j + 1] || a, u = clamp01(s / HOLE_STEP - j);
      return [a[i * 2] + (b[i * 2] - a[i * 2]) * u, a[i * 2 + 1] + (b[i * 2 + 1] - a[i * 2 + 1]) * u];
    };
    return {
      dur: p.tele + p.live + 0.3,
      sample(t, f) {
        const k0 = e.d.k[0];
        if (!k0) return;
        const s = t - p.tele;
        for (let i = 0; i < k0.length / 2; i++) {
          const [x, y] = at(Math.min(Math.max(0, s), p.live), i);
          if (s < 0) {
            f.circle(x, y, p.core, Tele, t / p.tele, 'core');
            f.mark('swirl', { x, y, r: p.r * 0.6, p: t / p.tele, v: 0, x2: -1 });
            const pid = e.d.tg?.[i];
            if (pid) f.mark('reticle', { x, y, r: p.core + 4, p: t / p.tele, pid });
          } else if (s < p.live) {
            f.circle(x, y, p.core, Live, s, 'core');
            f.radial(x, y, -p.g, p.r);
            f.mark('swirl', { x, y, r: p.r, p: 1, v: 0, x2: -1 });
          } else f.circle(x, y, p.core, Fade, (s - p.live) / 0.3, 'core');
        }
      },
    };
  },
});
draftModule('gc_hole', {
  sizes: ['back', 'normal'], excl: ['chase', 'force'], noMirror: true, cd: 5,
  knobs: { tele: 1, n: { size: [1, 2, 3] }, v: [30, 42], g: [60, 85], r: 80, core: { size: [13, 15, 17] }, live: 6.5 },
});
draft({
  boss: 'gc', id: 'hole', name: 'Dangling Pointer', kind: 'new', cls: 'chase',
  idea: 'Маленькая чёрная дыра медленно ползёт за игроком и подтягивает машину к своему ядру. От обычных преследователей отличается тем, что опасна не только касанием: рядом с ней нельзя развернуться, тебя сносит.',
  move: { mod: 'gc_hole' },
});

// =====================================================================================================================
// B. Variations
// =====================================================================================================================

// ---- Mark & Sweep (gravity): a copy with the sign of the pulses fixed instead of a 60 / 40 coin, and an anchor.
// first: -1 pull first, 1 push first, 0 coin as now. alt: 1 pull and push in turn, 0 every pulse has the sign of the first. at: 0 boss, 1 arena centre.
define('gc_pulse', {
  make(e, p, rng, ctx) {
    const count = Math.round(p.count), coin = rng.chance(0.6) ? -1 : 1, first = p.first ? Math.sign(p.first) : coin;
    return {
      dur: p.tele + count * p.pulse + 0.2,
      sample(t, f) {
        const b = p.at ? { x: W / 2, y: H / 2 } : ctx.boss(e.bi, e.t + t);
        const s = t - p.tele;
        const i = clamp(Math.floor(s / p.pulse), 0, count - 1);
        const sign = p.alt ? first * (i % 2 ? -1 : 1) : first;
        if (s < 0) f.mark('swirl', { x: b.x, y: b.y, r: 60, p: t / p.tele, v: 0, x2: first });
        else if (s < count * p.pulse) {
          const u = s / p.pulse - i;
          const k = Math.sin(Math.PI * u);
          f.radial(b.x, b.y, sign * p.g * (0.35 + 0.65 * k), p.r);
          f.mark('swirl', { x: b.x, y: b.y, r: 150, p: u, v: 0, x2: sign });
        }
        strike(t, p.tele, count * p.pulse, 0.2, (q, k) => f.circle(b.x, b.y, p.core, q, k, 'core'));
      },
    };
  },
});
// The same numbers as Mark & Sweep of the Garbage Collector (gravity + its knobs in config/bosses.ts).
draftModule('gc_pulse', {
  steady: true, sizes: ['back', 'normal'], excl: ['force', 'dash'], noMirror: true, cd: 5,
  knobs: { tele: 1, g: [60, 95], r: 330, pulse: [1.7, 1.5], count: { size: [3, 4, 5] }, core: { size: [22, 25, 29] }, first: 0, alt: 1, at: 0 },
});
draft({
  boss: 'gc', id: 'pull_only', name: 'Mark & Sweep: Suck', kind: 'variant', cls: 'force',
  idea: 'Все импульсы тянут, без отталкивания: тяга нарастает и спадает волнами. Снос копится в одну сторону, и тот, кто кружит близко, должен всё время рулить наружу.',
  move: { mod: 'gc_pulse', knobs: { first: -1, alt: 0 } },
});
draft({
  boss: 'gc', id: 'push_first', name: 'Mark & Sweep: Push First', kind: 'variant', cls: 'force',
  idea: 'Всегда начинается с отталкивания, потом тяга. Первый толчок выносит к стенам, и тяга следом тащит обратно через всю арену.',
  move: { mod: 'gc_pulse', knobs: { first: 1 } },
});
draft({
  boss: 'gc', id: 'pull_first', name: 'Mark & Sweep: Pull First', kind: 'variant', cls: 'force',
  idea: 'Всегда начинается с тяги, потом толчок. Предсказуемая версия: игрок с первой секунды знает, куда подруливать.',
  move: { mod: 'gc_pulse', knobs: { first: -1 } },
});
draft({
  boss: 'gc', id: 'grav_tremor', name: 'Mark & Sweep: Tremor', kind: 'variant', cls: 'force',
  idea: 'Много коротких импульсов: снос не успевает накопиться, машину трясёт туда-обратно. Мешает целиться в проход, а не сносит.',
  move: { mod: 'gravity', knobs: { count: { size: [5, 7, 9] }, pulse: [0.85, 0.7] } },
});
draft({
  boss: 'gc', id: 'grav_tide', name: 'Mark & Sweep: Tide', kind: 'variant', cls: 'force',
  idea: 'Два-три длинных импульса: при ускорении снос успевает набраться полностью, это прилив и отлив через весь экран.',
  move: { mod: 'gravity', knobs: { count: { size: [2, 3, 3] }, pulse: [3.2, 2.6] } },
});
draft({
  boss: 'gc', id: 'grav_local', name: 'Mark & Sweep: Close Range', kind: 'variant', cls: 'force',
  idea: 'Тянет только рядом с боссом, но сильно. Остальной экран свободен, а тесные круги вокруг босса становятся риском.',
  move: { mod: 'gravity', knobs: { r: 130, g: [110, 150] } },
});

// ---- Memory Leak (vortex): a copy that grows for as long as the boss lives.
define('gc_leak', {
  make(_e, p, rng) {
    const a = rng.angle(), b = rng.angle(), d = rng.sign();
    return {
      dur: Infinity,
      sample(t, f) {
        const q = Math.max(0, t - p.tele);
        const x = W / 2 + Math.cos(a + q * p.sp * d) * W * 0.3, y = H / 2 + Math.sin(b + q * p.sp * 1.6) * H * 0.28;
        const k = clamp01(t / p.tele);
        // The leak: the core and the field grow by `grow` px a second up to `max`, the pull grows with them.
        const core = Math.min(p.max, p.core + p.grow * q), m = core / p.core;
        f.circle(x, y, core, t < p.tele ? Tele : Live, t < p.tele ? k : 9, 'core').drain = true;
        f.mark('swirl', { x, y, r: p.r * Math.sqrt(m), p: (t * 0.5) % 1, v: d, x2: -1 });
        if (t < p.tele) return;
        f.radial(x, y, -p.pull * Math.sqrt(m), p.r * Math.sqrt(m));
        f.radial(x, y, p.spin * d, p.r * Math.sqrt(m), true);
      },
    };
  },
});
draftModule('gc_leak', {
  sizes: ['back'], noMirror: true, noBorrow: true, cd: 999,
  knobs: { tele: 1.6, pull: [32, 50], spin: [37, 56], r: 127, core: 15, sp: [0.12, 0.2], grow: 0.3, max: 38 },
});
draft({
  boss: 'gc', id: 'leak_grow', name: 'Memory Leak: Growing', kind: 'variant', cls: 'force',
  idea: 'Вихрь растёт всё время, пока жив босс: ядро с 15 до 38 px примерно за 75 с, тяга и поле вместе с ним. Это таймер: чем дольше бой, тем теснее арена.',
  move: { mod: 'gc_leak' },
});
draft({
  boss: 'gc', id: 'leak_whirl', name: 'Memory Leak: Whirlpool', kind: 'variant', cls: 'force',
  idea: 'Только кружит, не тянет: машину несёт вбок. Круги вокруг босса в одну сторону становятся легче, в другую тяжелее.',
  move: { mod: 'vortex', knobs: { pull: 0, spin: [50, 72] } },
});
draft({
  boss: 'gc', id: 'leak_sink', name: 'Memory Leak: Sink', kind: 'variant', cls: 'force',
  idea: 'Только тянет, без закрутки: честная воронка, из которой выезжаешь прямо.',
  move: { mod: 'vortex', knobs: { spin: 0, pull: [44, 62] } },
});
draft({
  boss: 'gc', id: 'leak_parked', name: 'Memory Leak: Parked', kind: 'variant', cls: 'force',
  idea: 'Вихрь стоит на месте весь бой. Арена получает постоянную яму, вокруг которой планируешь любой проезд.',
  move: { mod: 'vortex', knobs: { sp: 0 } },
});

draft({
  boss: 'gc', id: 'leak_wide', name: 'Memory Leak: Wide', kind: 'variant', cls: 'force',
  idea: 'Поле на полэкрана, но слабое: почти незаметный постоянный снос, который сбивает каждую линию на несколько пикселей.',
  move: { mod: 'vortex', knobs: { r: 200, pull: [20, 30], spin: [22, 34] } },
});

// ---- Collect: a copy with several collectors, shared evenly like the missiles.
define('gc_collectors', {
  tick(h, e, p, t) {
    if (e.d.k[-1] || t < 0) return;
    e.d.k[-1] = [1]; // host-local flag, not broadcast
    const b = h.boss(e.bi, h.now), ts = h.rng.shuffle(h.targets()), n = Math.round(p.n);
    for (let i = 0; i < n; i++) {
      const tg = ts.length ? ts[i % ts.length] : null;
      const a = (tg ? Math.atan2(tg.y - b.y, tg.x - b.x) : h.rng.angle()) + (n > 1 ? (i / (n - 1) - 0.5) * 2.4 : 0);
      h.spawn(e, 'collector', clamp(b.x + Math.cos(a) * 30, 12, W - 12), clamp(b.y + Math.sin(a) * 30, 12, H - 12), a,
        { r: p.r, v: p.v * (i % 2 ? 0.8 : 1), turn: 3, life: p.live, tele: p.tele, trail: 0, target: tg?.id ?? '' });
    }
  },
  make: (_e, p) => ({ dur: p.tele + p.live + 0.4, sample() {} }),
});
draftModule('gc_collectors', {
  sizes: ['normal', 'heavy'], excl: ['chase'], noMirror: true, noBorrow: true, cd: 6,
  knobs: { tele: 1, n: { size: [1, 2, 3] }, v: [36, 50], r: 15, live: 8.8 },
});
draft({
  boss: 'gc', id: 'collect_pack', name: 'Collect: Crew', kind: 'variant', cls: 'chase',
  idea: 'Два-три сборщика поменьше вместо одного, второй медленнее. Если есть облако павшего, все идут к нему, и спасать товарища надо через стаю.',
  move: { mod: 'gc_collectors' },
});
draft({
  boss: 'gc', id: 'collect_truck', name: 'Collect: Garbage Truck', kind: 'variant', cls: 'chase',
  idea: 'Один огромный и медленный сборщик надолго. Его не обогнать по кривой, его надо объезжать по широкой дуге, он занимает место на карте.',
  move: { mod: 'collect', knobs: { r: 30, v: [28, 38], live: 13 } },
});

// ---- Zip Bomb: depth was a coin; now two faces. And a copy with the place where the shell lands.
draft({
  boss: 'gc', id: 'zip_chain', name: 'Zip Bomb: Chain', kind: 'variant', cls: 'small',
  idea: 'Всегда цепочка: осколки останавливаются и рвутся снова. Безопасное место между первыми осколками накрывает второй волной.',
  move: { mod: 'zip', knobs: { depth: 2 } },
});
draft({
  boss: 'gc', id: 'zip_big', name: 'Zip Bomb: Chunks', kind: 'variant', cls: 'small',
  idea: 'Три-четыре крупных осколка вместо мелочи и шире взрыв: проходы между ними широкие, но сами они видны издалека.',
  move: { mod: 'zip', knobs: { n: { size: [3, 3, 4] }, r: { size: [8, 9, 10] }, burst: { size: [16, 18, 20] }, depth: 1 } },
});

draft({
  boss: 'gc', id: 'zip_single', name: 'Zip Bomb: Single', kind: 'variant', cls: 'small',
  idea: 'Только один разрыв, без вторичных: чисто читаемая звезда осколков.',
  move: { mod: 'zip', knobs: { depth: 1 } },
});
draft({
  boss: 'gc', id: 'zip_long', name: 'Zip Bomb: Long Throw', kind: 'variant', cls: 'small',
  idea: 'Осколки летят через весь экран, а не на 64 px: каждая бомба становится кольцом пуль из случайной точки.',
  move: { mod: 'zip', knobs: { dist: 200, depth: 1 } },
});
draft({
  boss: 'gc', id: 'zip_carpet', name: 'Zip Bomb: Carpet', kind: 'variant', cls: 'small',
  idea: 'Много маленьких бомб подряд по три осколка: ковёр вспышек, а не одна большая звезда.',
  move: { mod: 'zip', knobs: { count: { size: [3, 5, 7] }, every: [0.55, 0.4], n: 3, depth: 1 } },
});

// aim: 0 ahead of a player as now, 1 right where the player is, 2 far ahead, 3 anywhere on the arena.
define('gc_zip', {
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) {
      if (e.d.k[i] || t < i * p.every) continue;
      const tg = p.aim === 3 ? null : pickTarget(h, h.rng), b = h.boss(e.bi, h.now);
      const lead = p.aim === 1 ? 0 : p.aim === 2 ? 1.25 : 0.5, jit = p.aim === 0 ? 30 : p.aim === 2 ? 12 : 0;
      const to = tg ? ahead(tg, lead) : [h.rng.range(40, W - 40), h.rng.range(40, H - 40)];
      const x = clamp(to[0] + h.rng.range(-jit, jit), 24, W - 24), y = clamp(to[1] + h.rng.range(-jit, jit), 24, H - 24);
      h.patch(e, i, [round1(b.x), round1(b.y), round1(x), round1(y)]);
    }
  },
  make(e, p, rng) {
    const count = Math.round(p.count), n = Math.round(p.n);
    const flyT = p.dist / p.v, a0 = Array.from({ length: count }, () => rng.angle());
    const one = p.fly + p.tele + flyT + 0.2;
    const burst = (f: Frame, x: number, y: number, t: number, a: number) => {
      strike(t, p.tele, 0.14, 0.2, (s, k) => f.circle(x, y, p.burst, s, k, 'zone'));
      for (let j = 0; j < n; j++) {
        const g = a + (j * TAU) / n;
        if (t < p.tele) f.ray(x, y, g, p.burst, p.dist, p.r, Tele, Math.max(0, t / p.tele) * 0.6, 'path');
        else {
          const d = p.v * (t - p.tele);
          if (d > p.dist + 4) continue;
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
          burst(f, k[2], k[3], s - p.fly, a0[i]);
        }
      },
    };
  },
});
draftModule('gc_zip', {
  pace: 'every',
  knobs: { tele: [0.85, 0.6], fly: 0.6, count: { size: [1, 2, 3] }, every: [0.95, 0.55], n: { size: [4, 5, 6] }, dist: 64.4, v: [55, 80], r: { size: [3.4, 4, 4.5] }, burst: { size: [10, 11.5, 13] }, aim: 0 },
});
draft({
  boss: 'gc', id: 'zip_under', name: 'Zip Bomb: Underfoot', kind: 'variant', cls: 'small',
  idea: 'Бомба падает точно туда, где машина сейчас, без разброса. Стоять нельзя, но любой поворот уводит: учит не тормозить.',
  move: { mod: 'gc_zip', knobs: { aim: 1, burst: { size: [14, 16, 18] } } },
});
draft({
  boss: 'gc', id: 'zip_ahead', name: 'Zip Bomb: Roadblock', kind: 'variant', cls: 'small',
  idea: 'Бомба падает далеко впереди по ходу машины: к моменту разрыва ты в него въезжаешь, если не свернул сразу, как увидел бросок.',
  move: { mod: 'gc_zip', knobs: { aim: 2 } },
});
draft({
  boss: 'gc', id: 'zip_scatter', name: 'Zip Bomb: Scatter', kind: 'variant', cls: 'small',
  idea: 'Бомбы падают по всей арене, не на игроков, зато их много: минное поле, по которому планируешь маршрут.',
  move: { mod: 'gc_zip', knobs: { aim: 3, count: { size: [3, 5, 7] }, every: [0.45, 0.3] } },
});

// ---- Orbit Blade: the radius no longer breathes (amp 0). Knob faces, and a copy with several orbits.
draft({
  boss: 'gc', id: 'blade_swarm', name: 'Orbit Blade: Swarm', kind: 'variant', cls: 'small',
  idea: 'Много маленьких лезвий медленнее: кольцо с частыми узкими окнами, через которое проскакиваешь по таймингу.',
  move: { mod: 'blade', knobs: { n: { size: [4, 5, 6] }, r: { size: [8, 9, 10] }, om: [0.5, 0.8] } },
});
draft({
  boss: 'gc', id: 'blade_giant', name: 'Orbit Blade: Giants', kind: 'variant', cls: 'small',
  idea: 'Одно-два огромных лезвия: окна широкие, но лезвие закрывает весь проезд, когда оно рядом.',
  move: { mod: 'blade', knobs: { n: { size: [1, 2, 2] }, r: { size: [20, 23, 26] } } },
});
draft({
  boss: 'gc', id: 'blade_tight', name: 'Orbit Blade: Tight', kind: 'variant', cls: 'small',
  idea: 'Лезвия крутятся вплотную к боссу: мешают только тем, кто наматывает тесные круги.',
  move: { mod: 'blade', knobs: { r0: 42 } },
});
draft({
  boss: 'gc', id: 'blade_wide', name: 'Orbit Blade: Wide', kind: 'variant', cls: 'small',
  idea: 'Большой радиус и медленнее: лезвия метут середину экрана, а у босса тихо, туда и надо нырять.',
  move: { mod: 'blade', knobs: { r0: 112, om: [0.5, 0.75] } },
});

// rings: how many orbits, dr: px between them, alt: 1 = every other orbit turns the other way, 0 = all together (spokes).
define('gc_blades', {
  make(e, p, rng, ctx) {
    const n = Math.round(p.n), rings = Math.round(p.rings), a0 = rng.angle(), dir = rng.sign();
    return {
      dur: p.tele + p.live + 0.3,
      sample(t, f) {
        const b = ctx.boss(e.bi, e.t + t), q = Math.max(0, t - p.tele);
        strike(t, p.tele, p.live, 0.3, (s, k) => {
          for (let r = 0; r < rings; r++) {
            const R = p.r0 + r * p.dr, d = p.alt && r % 2 ? -dir : dir, om = p.alt ? (p.om * p.r0) / R : p.om; // orbits: the same px/s on each; spokes: one angle
            for (let i = 0; i < n; i++) {
              const a = a0 + (p.alt ? r * 0.5 : 0) + (i * TAU) / n + d * om * q;
              f.circle(b.x + Math.cos(a) * R, b.y + Math.sin(a) * R, p.r, s, s === Live ? 9 : k, 'blade', t * 14 * d);
              for (let j = 1; j <= 3; j++) {
                const g = a - d * j * 0.17 * (p.r0 / R);
                f.circle(b.x + Math.cos(g) * R, b.y + Math.sin(g) * R, p.r * (0.75 - j * 0.15), s, s === Live ? 9 : k, 'tail');
              }
              const g = a + d * 0.75 * (p.r0 / R);
              f.mark('dots', { pts: [b.x + Math.cos(g) * R, b.y + Math.sin(g) * R], p: 1 });
            }
          }
        });
      },
    };
  },
});
draftModule('gc_blades', {
  steady: true, excl: ['dash'], cd: 3,
  knobs: { tele: [1.1, 0.8], n: { size: [2, 2, 3] }, rings: 2, r0: 50, dr: 58, alt: 1, om: [0.8, 1.3], r: { size: [11, 13, 15] }, live: { size: [4.1, 5.4, 6.8] } },
});
draft({
  boss: 'gc', id: 'blade_rings', name: 'Orbit Blade: Two Orbits', kind: 'variant', cls: 'small',
  idea: 'Два кольца лезвий на разных радиусах крутятся навстречу: окно во внешнем и окно во внутреннем совпадают редко, к боссу пробиваешься в два хода.',
  move: { mod: 'gc_blades' },
});
draft({
  boss: 'gc', id: 'blade_spokes', name: 'Orbit Blade: Propeller', kind: 'variant', cls: 'small',
  idea: 'Лезвия выстроены в спицы от босса до середины экрана и вращаются вместе, с одинаковой скоростью в px/s на каждом радиусе. Медленный пропеллер из отдельных предметов: убегаешь по кругу или проскакиваешь между двумя лезвиями спицы.',
  move: { mod: 'gc_blades', knobs: { rings: 3, r0: 40, dr: 50, alt: 0, n: { size: [1, 2, 2] }, om: [0.45, 0.65] } },
});


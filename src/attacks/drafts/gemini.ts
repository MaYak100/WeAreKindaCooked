// Candidate attacks of this boss: see config/drafts.ts. Nothing here is in the game.
import { GRAVITY } from '../../config/game';
import { draft, draftModule } from '../../config/drafts';
import { define, type SampleCtx } from '../engine';
import { Live, Tele } from '../frame';
import { H, W, ahead, axRect, chase, clamp, clamp01, dots, hypot, round1, strike, wide, surge } from '../util';

/** Twin `i` (0 or 1). A boss with one body gets a phantom twin mirrored across the arena centre, so these attacks work for anybody. */
const twin = (ctx: SampleCtx, i: number, t: number) => {
  if (ctx.bodies() > 1) return ctx.boss(i, t);
  const b = ctx.boss(0, t);
  return i ? { x: W - b.x, y: H - b.y } : b;
};
/** Twins closer than this have no direction between them: the attacks fall back to a random one. */
const NEAR = 20;
const BOTH = [0, 1];

// =====================================================================================================================
// New attacks
// =====================================================================================================================

/** The twins stomp in turn: a big circle around one twin strikes, then around the other. */
define('gemini_pingpong', {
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
draftModule('gemini_pingpong', {
  sizes: ['normal', 'heavy'], pace: 'every', excl: ['dash'],
  knobs: { tele: [1.1, 0.8], live: 0.22, count: { size: [2, 4, 6] }, every: [0.95, 0.65], r: { size: [66, 72, 78] } },
});
draft({
  boss: 'gemini', id: 'pingpong', name: 'Ping Pong', kind: 'new', cls: 'flash',
  idea: 'Близнецы бьют по очереди: большой круг вокруг одного, потом вокруг другого, и так 2 / 4 / 6 раз. Безопасно рядом с тем, кто только что ударил, и надо успеть перебежать, пока бьёт второй.',
  move: { mod: 'gemini_pingpong' },
});

/** The border between the twins: the half of the arena on one twin's side strikes, then the other half. */
define('gemini_border', {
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
draftModule('gemini_border', {
  sizes: ['normal', 'heavy'], pace: 'every', excl: ['safe', 'lane'], noMirror: true, cd: 6,
  knobs: { tele: [2.0, 1.6], live: 0.25, count: { size: [1, 2, 3] }, every: [2.3, 1.8] },
});
draft({
  boss: 'gemini', id: 'border', name: 'Border', kind: 'new', cls: 'screen',
  idea: 'Арену делит граница ровно посередине между близнецами: сначала бьёт половина одного, потом половина другого. Каждый удар заставляет пересечь границу, то есть проехать между ними, а не держаться подальше.',
  move: { mod: 'gemini_border' },
});

/** Each twin holds a wide wedge; the wedges sweep across the line between the twins towards each other, like scissors. */
define('gemini_scissors', {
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
draftModule('gemini_scissors', {
  sizes: ['normal', 'heavy'], excl: ['beam', 'dash'], cd: 4,
  knobs: { tele: [1.3, 1.0], om: [0.3, 0.45], sweep: 2.4, span: 0.42, n: { size: [1, 2, 3] }, every: [1.6, 1.2] },
});
draft({
  boss: 'gemini', id: 'scissors', name: 'Scissors', kind: 'new', cls: 'bands',
  idea: 'У каждого близнеца широкий клин до края арены, клинья заходят с одной стороны и сходятся навстречу друг другу, как ножницы. Точка, где они скрещиваются, ползёт по арене; спрятаться можно за спиной у близнеца.',
  move: { mod: 'gemini_scissors' },
});

/** Both twins aim at one player's spot: two beams cross there, an X centred on the car. */
define('gemini_crossfire', {
  plan(h, e, _p, rng) { chase(h, e, rng); },
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) {
      if (e.d.k[i] || t < i * p.every + p.track) continue;
      const tg = chase(h, e, h.rng);
      const c = tg ? ahead(tg, 0.15) : [h.rng.range(60, W - 60), h.rng.range(50, H - 50)];
      h.patch(e, i, [round1(c[0]), round1(c[1])]);
    }
  },
  make(e, p, _rng, ctx) {
    const count = Math.round(p.count);
    return {
      dur: (count - 1) * p.every + p.track + p.lock + p.live + 0.15,
      sample(t, f) {
        const tw = BOTH.map((i) => twin(ctx, i, e.t + t));
        for (let i = 0; i < count; i++) {
          const s0 = t - i * p.every, k0 = e.d.k[i];
          if (s0 < 0) continue;
          if (!k0) {
            const q = ctx.player(e.d.tg?.[0] ?? '');
            if (!q || s0 > p.track + 0.4) continue;
            const u = clamp01(s0 / p.track);
            for (const b of tw) f.mark('line', { x: b.x, y: b.y, x2: q.x, y2: q.y, p: u });
            f.mark('reticle', { x: q.x, y: q.y, r: 20 - 8 * u, p: u, pid: e.d.tg![0] });
            continue;
          }
          // The point is locked, the beams stay on the twins and keep turning to pass through it.
          strike(s0 - p.track, p.lock, p.live, 0.15, (s, k) => {
            for (const b of tw) f.ray(b.x, b.y, Math.atan2(k0[1] - b.y, k0[0] - b.x), 14, 560, p.w, s, Math.max(k, 0.12));
            if (s === Tele) f.mark('reticle', { x: k0[0], y: k0[1], r: 12, p: 1, v: 1 });
          });
        }
      },
    };
  },
});
draftModule('gemini_crossfire', {
  sizes: ['back', 'normal'], pace: 'every', excl: ['sniper'], noMirror: true,
  knobs: { track: [1.0, 0.75], lock: [0.7, 0.55], live: 0.22, w: 11, count: { size: [1, 2, 3] }, every: [1.5, 1.1] },
});
draft({
  boss: 'gemini', id: 'crossfire', name: 'Crossfire', kind: 'new', cls: 'chase',
  idea: 'Оба близнеца целятся в одну точку под одним игроком, и два луча скрещиваются на ней крестом. От одного луча уходят вбок, а здесь вбок может лежать второй: надо понять, куда открыт угол между ними.',
  move: { mod: 'gemini_crossfire' },
});

/** The twins pull the cars in turn; their cores hurt. */
define('gemini_tug', {
  make(e, p, _rng, ctx) {
    const count = Math.round(p.count);
    return {
      dur: p.tele + count * p.pulse + 0.15,
      sample(t, f) {
        const s = t - p.tele, i = clamp(Math.floor(s / p.pulse), 0, count - 1);
        const tw = BOTH.map((j) => twin(ctx, j, e.t + t)), P = tw[(e.bi + i) % 2];
        // Each pull starts from zero and is back at zero before the other twin takes over.
        if (s < count * p.pulse) f.pull(P.x, P.y, p.r, surge({ v: 0, dv: 0, x: 0 }, s, i * p.pulse, (i + 1) * p.pulse, -p.g / GRAVITY.drag), 0, clamp01((t / p.tele) * 2));
        strike(t, p.tele, count * p.pulse, 0.15, (q, k) => { for (const b of tw) f.circle(b.x, b.y, p.core, q, k, 'core'); });
      },
    };
  },
});
draftModule('gemini_tug', {
  sizes: ['back', 'normal'], excl: ['force', 'dash'], noMirror: true, cd: 5,
  knobs: { tele: 1, g: [44, 66], r: 300, pulse: [1.7, 1.4], count: { size: [2, 4, 6] }, core: { size: [22, 25, 28] } },
});
draft({
  boss: 'gemini', id: 'tug', name: 'Tug of War', kind: 'new', cls: 'force',
  idea: 'Близнецы по очереди тянут машину к себе, у обоих опасное ядро. В отличие от Gravity сила всё время меняет направление: тебя дёргают то к одному, то к другому, и между ними возит туда-сюда.',
  move: { mod: 'gemini_tug' },
});

// =====================================================================================================================
// Variants: Tether
// =====================================================================================================================

draft({
  boss: 'gemini', id: 'tether_strobe', name: 'Tether: Strobe', kind: 'variant', cls: 'bands',
  idea: 'Нить вспыхивает коротко и часто (0,7 с, 4 / 6 раз): не стена, которую обходят, а ритм, в который проскакивают между вспышками.',
  move: { mod: 'tether', knobs: { on: 0.7, off: [0.8, 0.55], count: { size: [2, 4, 6] } } },
});
draft({
  boss: 'gemini', id: 'tether_cable', name: 'Tether: Cable', kind: 'variant', cls: 'bands',
  idea: 'Одна длинная нить на 7 / 9 с без перерывов: близнецы таскают её по арене, и надо всё время помнить, где она, и обходить их с концов.',
  move: { mod: 'tether', knobs: { count: 1, on: { size: [5, 7, 9] } } },
});
draft({
  boss: 'gemini', id: 'tether_thick', name: 'Tether: Bar', kind: 'variant', cls: 'bands',
  idea: 'Вдвое толще и короче по времени: не проволока, а брус. Через него не проскочить на удачу, только обойти или переждать.',
  move: { mod: 'tether', knobs: { w: 18, on: 2 } },
});

/** Tether stretched through both twins to the arena edges. The direction is fixed for each strike, so the far ends never whip. */
define('gemini_rope', {
  make(e, p, rng, ctx) {
    const cycle = p.tele + p.on + p.off, count = Math.round(p.count), spare = rng.angle();
    const dirs = Array.from({ length: count }, (_, i) => {
      const a = twin(ctx, 0, e.t + i * cycle), b = twin(ctx, 1, e.t + i * cycle);
      return hypot(b.x - a.x, b.y - a.y) < NEAR ? spare : Math.atan2(b.y - a.y, b.x - a.x);
    });
    return {
      dur: cycle * count - p.off + 0.15,
      sample(t, f) {
        const i = Math.floor(t / cycle);
        if (i >= count) return;
        const a = twin(ctx, 0, e.t + t), b = twin(ctx, 1, e.t + t);
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, c = Math.cos(dirs[i]) * 540, n = Math.sin(dirs[i]) * 540;
        strike(t - i * cycle, p.tele, p.on, 0.15, (s, k) => f.beam(mx - c, my - n, mx + c, my + n, p.w, s, k, 'tether'));
      },
    };
  },
});
draftModule('gemini_rope', {
  sizes: ['normal', 'heavy'], pace: 'off', excl: ['beam', 'dash'], noMirror: true, cd: 1,
  knobs: { tele: [1.0, 0.75], on: 3.28, off: [1.6, 1.0], count: { size: [1, 2, 3] }, w: 8 },
});
draft({
  boss: 'gemini', id: 'tether_rope', name: 'Tether: Jump Rope', kind: 'variant', cls: 'bands',
  idea: 'Нить продлена через обоих близнецов до краёв арены: это уже полоса через весь экран, которая плывёт вместе с ними. Обойти с конца нельзя, только переждать паузу или пересечь, пока она погасла.',
  move: { mod: 'gemini_rope' },
});

// =====================================================================================================================
// Variants: Split View
// =====================================================================================================================

/** Split View with a choice: axis 0 = the cut is upright (as in the game), 1 = lying.
 *  mode 0 = halves slide along the cut in opposite directions (as in the game), 1 = both the same way, 2 = towards the cut, 3 = away from it. */
define('gemini_split', {
  make(_e, p, rng) {
    const d = rng.sign(), ax = Math.round(p.axis), mode = Math.round(p.mode);
    const wrap = (v: number, lo: number, len: number) => lo + ((((v - lo) % len) + len) % len);
    return {
      dur: p.tele + p.live + 0.6,
      sample(t, f) {
        const s = t - p.tele;
        const u = s < 0 ? 0 : s < p.live ? clamp01(s / 1.2) : 1 - clamp01((s - p.live) / 0.5);
        const hw = s < 0 ? p.hw : Math.max(2, p.hw * u);
        f.rect(W / 2, H / 2, ax ? W / 2 : hw, ax ? hw : H / 2, 0, s < 0 ? Tele : Live, s < 0 ? t / p.tele : s, s < 0 ? 'zone' : 'wall');
        for (const side of [-1, 1]) {
          // The half: centre and half sizes; `along` runs parallel to the cut, `across` points away from it.
          const cx = ax ? W / 2 : W / 2 + (side * W) / 4, cy = ax ? H / 2 + (side * H) / 4 : H / 2;
          const hx = ax ? W / 2 : W / 4, hy = ax ? H / 4 : H / 2;
          const along = ax ? [1, 0] : [0, 1], across = ax ? [0, side] : [side, 0];
          const dir = mode === 0 ? along.map((v) => v * side * d) : mode === 1 ? along.map((v) => v * d) : across.map((v) => (mode === 2 ? -v : v));
          if (s > 0 && s < p.live) f.strip(cx, cy, hx, hy, dir[0] * p.push * u, dir[1] * p.push * u);
          // The arrows ride on the half: as far as it has carried a car so far.
          const sq = Math.min(Math.max(s, 0), p.live), sc = p.push * (sq < 1.2 ? (sq * sq) / 2.4 : sq - 0.6);
          for (let i = 0; i < 4; i++) {
            const x = wrap(cx + ((i % 2) * 2 - 1) * hx * 0.5 + dir[0] * sc, cx - hx, 2 * hx);
            const y = wrap(cy + ((i >> 1) * 2 - 1) * hy * 0.5 + dir[1] * sc, cy - hy, 2 * hy);
            f.mark('flow', { x, y, x2: dir[0], y2: dir[1], p: s < 0 ? t / p.tele : 0.5 * u, r: 2, v: 'carried' });
          }
        }
      },
    };
  },
});
draftModule('gemini_split', {
  sizes: ['normal', 'heavy'], excl: ['force', 'bounds', 'lane', 'beam'], noMirror: true, cd: 7,
  knobs: { tele: [1.4, 1], hw: { size: [25, 29, 33] }, push: [38, 58], live: { size: [3.5, 4.7, 5.8] }, axis: 0, mode: 0 },
});
draft({
  boss: 'gemini', id: 'split_lying', name: 'Split View: Lying', kind: 'variant', cls: 'force',
  idea: 'Разрез идёт поперёк, вдоль длинной стороны арены: верх едет в одну сторону, низ в другую. Половины узкие (126 px), зато длинные, и снос идёт вдоль них, к боковым стенам.',
  move: { mod: 'gemini_split', knobs: { axis: 1, hw: { size: [16, 19, 22] } } },
});
draft({
  boss: 'gemini', id: 'split_same', name: 'Split View: Drift', kind: 'variant', cls: 'force',
  idea: 'Обе половины едут в одну сторону: весь экран сносит, а разрез просто стена посередине. Нет перекрёстного сноса, зато весь мир плывёт и машину прижимает к краю.',
  move: { mod: 'gemini_split', knobs: { mode: 1 } },
});
draft({
  boss: 'gemini', id: 'split_fold', name: 'Split View: Fold', kind: 'variant', cls: 'force',
  idea: 'Половины сносит не вдоль разреза, а к нему: экран складывается, и машину тянет на опасную стену. Самая злая версия, отвечать надо газом от середины.',
  move: { mod: 'gemini_split', knobs: { mode: 2 } },
});
draft({
  boss: 'gemini', id: 'split_away', name: 'Split View: Away', kind: 'variant', cls: 'force',
  idea: 'Половины сносит от разреза к краям арены: одна почти безвредна, но в наслоении с Shrink или Ring прижимает к опасному краю.',
  move: { mod: 'gemini_split', knobs: { mode: 3 } },
});

// =====================================================================================================================
// Variants: Tidal Wave
// =====================================================================================================================

draft({
  boss: 'gemini', id: 'tidal_clash', name: 'Tidal Wave: Clash', kind: 'variant', cls: 'bands',
  idea: 'Две волны сразу с противоположных сторон, проходы в разных местах. Надо пройти одну, потом развернуться ко второй, а в середине они проходят друг сквозь друга.',
  move: { mod: 'tidal', sizes: ['normal'], knobs: { count: 2, every: 0 } },
});

/** Tidal Wave with the order of sides as a knob, like Walls. opp: 0 = all from one random side, 1 = opposite sides in turn, 2 = each from a random side of the four. */
define('gemini_tidal', {
  make(_e, p, rng) {
    const ax0 = p.axis < 0 ? rng.int(0, 1) : p.axis, side0 = rng.int(0, 1), count = Math.round(p.count);
    const bands = Array.from({ length: count }, (_, i) => {
      const any = p.opp > 1 && i > 0;
      const ax = any ? rng.int(0, 1) : ax0, side = any ? rng.int(0, 1) : p.opp ? (side0 + i) % 2 : side0;
      const L = ax === 0 ? W : H, len = ax === 0 ? H : W;
      const N = Math.round(len / 12), cell = len / N, c = rng.range(0.22, 0.78);
      const th = Array.from({ length: N }, (_, j) => {
        const d = Math.abs((j + 0.5) / N - c);
        if (d * len < wide(p.gap, ax) / 2) return 0;
        const base = clamp01((d - 0.1) / 0.45);
        const jag = p.graph ? rng.range(0.72, 1.12) : 1;
        return Math.max(p.lo, p.lo + (p.hi - p.lo) * base * jag);
      });
      return { t: p.tele + i * p.every, ax, side, L, N, cell, c: c * len, th, cross: (L + p.hi + 20) / p.v };
    });
    return {
      dur: Math.max(...bands.map((b) => b.t + b.cross)),
      sample(t, f) {
        for (const b of bands) {
          const s = t - b.t, lead = p.tele;
          if (s < -lead || s > b.cross) continue;
          const at = (d: number) => (b.side ? b.L - d : d);
          if (s < 0) {
            const k = 1 + s / lead;
            for (let j = 0; j < b.N; j++) if (b.th[j]) axRect(f, b.ax, at(b.th[j] * 0.15), (j + 0.5) * b.cell, b.th[j] * 0.15, b.cell / 2, Tele, k, 'bar');
            dots(f, 14, k, (u) => (b.ax === 0 ? [at(u * b.L), b.c] : [b.c, at(u * b.L)]));
          } else {
            const d = -p.hi / 2 - 6 + p.v * s;
            for (let j = 0; j < b.N; j++) if (b.th[j]) axRect(f, b.ax, at(d), (j + 0.5) * b.cell, b.th[j] / 2, b.cell / 2, Live, 9, 'bar');
          }
        }
      },
    };
  },
});
draftModule('gemini_tidal', {
  sizes: ['normal', 'heavy'], excl: ['lane'], reversible: true,
  knobs: { tele: [1.4, 1], v: [40, 64], lo: 9.6, hi: 60, gap: 64, count: { size: [1, 1, 2] }, every: [4.4, 3.2], axis: -1, graph: 0, opp: 1 },
});
draft({
  boss: 'gemini', id: 'tidal_train', name: 'Tidal Wave: Train', kind: 'variant', cls: 'bands',
  idea: 'Три волны подряд с одной и той же стороны, проход каждый раз в новом месте. Прошёл одну и сразу ищешь следующий проход, как в Walls, только волны толстые.',
  move: { mod: 'gemini_tidal', sizes: ['normal'], knobs: { opp: 0, count: 3 } },
});
draft({
  boss: 'gemini', id: 'tidal_any', name: 'Tidal Wave: Crosswind', kind: 'variant', cls: 'bands',
  idea: 'Три волны, каждая со случайной из четырёх сторон: следующая может прийти сбоку, пока ты смотришь на предыдущую.',
  move: { mod: 'gemini_tidal', sizes: ['normal'], knobs: { opp: 2, count: 3, gap: 68 } }, // any side: the opening is a third of a size step wider
});
draft({
  boss: 'gemini', id: 'tidal_upright', name: 'Tidal Wave: Upright', kind: 'variant', cls: 'bands',
  idea: 'Только стоячая волна, идёт вдоль длинной стороны: долго ехать навстречу, много времени выбрать проход. Сейчас это случайно, тут отдельно.',
  move: { mod: 'tidal', knobs: { axis: 0 } },
});
draft({
  boss: 'gemini', id: 'tidal_lying', name: 'Tidal Wave: Lying', kind: 'variant', cls: 'bands',
  idea: 'Только лежачая волна, сверху вниз: проход шире, но до неё рукой подать, решать надо сразу.',
  move: { mod: 'tidal', knobs: { axis: 1 } },
});
draft({
  boss: 'gemini', id: 'tidal_swell', name: 'Tidal Wave: Swell', kind: 'variant', cls: 'screen',
  idea: 'Края волны почти вдвое толще (110 вместо 60): это уже не полоса, а плита во весь экран с одной воронкой. Ехать можно только в воронку, зато видно её издалека.',
  move: { mod: 'tidal', knobs: { hi: 110, lo: 20 } },
});

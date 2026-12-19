// Candidate attacks of this boss: see config/drafts.ts. Nothing here is in the game.
// Ideas and variations in words: docs/drafts/defender.md.
import { draft, draftModule } from '../../config/drafts';
import { MODULES } from '../../config/modules';
import { define, type ModuleCode, type Params } from '../engine';
import { Live, Tele } from '../frame';
import { H, TAU, W, ahead, axRect, chase, clamp, clamp01, dots, farCorner, fold, hypot, pickTarget, round1, solidParts, strike } from '../util';

const boss = 'defender' as const;

// ================================================================ five new attacks

/**
 * Lockdown. A box closes around one player: four walls, nothing inside. Who is inside when it shuts is locked in a cell that slowly
 * gets smaller (to `shrink` of its size); who got out in time has an obstacle. bw, bh: outer half sizes, th: half thickness of a wall.
 * The next box is decided when the one before it has shut: whoever is locked in gets no second one, it goes to somebody else or nowhere.
 */
const lockStep = (p: Params) => Math.max(Number(p.every), Number(p.tele) + 0.1);
define('defender_lockdown', {
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) {
      if (e.d.k[i] || t < i * lockStep(p)) continue;
      const boxed = (q: { x: number; y: number }) => { for (let j = 0; j < i; j++) { const c = e.d.k[j]; if (c?.length && Math.abs(q.x - c[0]) < p.bw && Math.abs(q.y - c[1]) < p.bh) return true; } return false; };
      const first = chase(h, e, h.rng), tg = first && !boxed(first) ? first : h.targets().find((q) => !boxed(q));
      // Nobody free to lock (or nobody at all after the first box): this box does not come.
      if (!tg && (i > 0 || h.targets().length)) { h.patch(e, i, []); continue; }
      const c = tg ? ahead(tg, 0.25) : [h.rng.range(80, W - 80), h.rng.range(60, H - 60)];
      h.patch(e, i, [round1(clamp(c[0], p.bw + 2, W - p.bw - 2)), round1(clamp(c[1], p.bh + 2, H - p.bh - 2))]);
    }
  },
  make(e, p) {
    const count = Math.round(p.count);
    return {
      dur: (count - 1) * lockStep(p) + p.tele + p.live + 0.15,
      sample(t, f) {
        for (let i = 0; i < count; i++) {
          const c = e.d.k[i];
          if (c?.length) strike(t - i * lockStep(p), p.tele, p.live, 0.15, (s, k) => {
            const u = s === Live ? 1 - (1 - p.shrink) * clamp01(k / p.live) : s === Tele ? 1 : p.shrink;
            const hw = p.bw * u, hh = p.bh * u;
            f.rect(c[0], c[1] - hh, hw + p.th, p.th, 0, s, k, 'wall');
            f.rect(c[0], c[1] + hh, hw + p.th, p.th, 0, s, k, 'wall');
            f.rect(c[0] - hw, c[1], p.th, hh - p.th, 0, s, k, 'wall');
            f.rect(c[0] + hw, c[1], p.th, hh - p.th, 0, s, k, 'wall');
          });
        }
      },
    };
  },
});
draftModule('defender_lockdown', {
  sizes: ['normal', 'heavy'], noMirror: true,
  knobs: { tele: [2.1, 1.58], live: 3, count: { size: [1, 1, 2] }, every: [1.9, 1.5], bw: 102, bh: 72, th: 6, shrink: 0.7 },
});
draft({
  boss, id: 'lockdown', name: 'Lockdown', kind: 'new', cls: 'flash', move: { mod: 'defender_lockdown' },
  idea: 'Вокруг одного игрока захлопывается коробка из четырёх стен. Успел выехать: коробка просто препятствие; не успел: крутишься в камере, которая медленно сжимается. Замена Quarantine: тот же смысл «изолировать», но одна понятная фигура вместо роя курсоров.',
});

/**
 * Shield Pulse. Concentric lanes around the boss, `band` px each, strike by turns: the even ones, then the odd ones, and so on.
 * The ring in a lane is `w` px wide, so a strip of band - w px between two lanes is never hit.
 * The answer is to change lanes: inwards or outwards by one band between the strikes. The bands stand where the boss was at the strike.
 */
define('defender_pulse', {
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
draftModule('defender_pulse', {
  sizes: ['normal', 'heavy'], pace: 'every', excl: ['safe'], noMirror: true,
  knobs: { tele: [1.3, 0.95], live: 0.3, count: { size: [3, 3, 4] }, every: [1.55, 1.15], band: { size: [52, 52, 40] }, w: { size: [29, 29, 32] }, r0: 30 },
});
draft({
  boss, id: 'pulse', name: 'Shield Pulse', kind: 'new', cls: 'screen', move: { mod: 'defender_pulse' },
  idea: 'Вокруг босса кольца-полосы шириной с машину и чуть больше, бьют через одно: сначала чётные, потом нечётные. Ответ один: перестроиться на соседнюю полосу. Ring Wave летит, Comb бьёт прямыми полосами, а тут круги на месте, и ехать по ним удобно кругом вокруг босса.',
});

/**
 * Sample Submission. The boss sheds samples around itself as it moves: one every `gap` seconds for `lay` seconds, `near`..`far` px from it.
 * Each sample arms after `tele` and stays `hold` seconds. Close laps around the boss have to thread through them.
 */
define('defender_samples', {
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
draftModule('defender_samples', {
  sizes: ['back', 'normal'], excl: ['dash'], noMirror: true,
  knobs: { tele: [0.9, 0.7], lay: 5, gap: { size: [0.5, 0.36, 0.27] }, hold: 3.2, r: { size: [8, 9, 10] }, near: 36, far: 72 },
});
draft({
  boss, id: 'samples', name: 'Sample Submission', kind: 'new', cls: 'small', move: { mod: 'defender_samples' },
  idea: 'Босс на ходу роняет вокруг себя мины и оставляет за собой их след; каждая стоит три секунды. Мешает именно ближним кругам вокруг босса, где урон набирать выгоднее всего: их надо проходить между минами или уходить на круг шире.',
});

// ================================================================ variations: Quick Scan (walls with st 'scan')

const SCAN = { st: 'scan', gaps: 1 };
/** A unique attack is never a back one. */
const UNIQUE: ('normal' | 'heavy')[] = ['normal', 'heavy'];
draft({
  boss, id: 'scan_one', name: 'Quick Scan: One Way', kind: 'variant', cls: 'bands', move: { mod: 'walls', sizes: UNIQUE, knobs: { ...SCAN, opp: 0 } },
  idea: 'Все стены с одной стороны. Ритм как у волн: едешь навстречу и ныряешь в щель за щелью, можно планировать змейку заранее.',
});
draft({
  boss, id: 'scan_any', name: 'Quick Scan: Any Side', kind: 'variant', cls: 'bands', move: { mod: 'walls', sizes: UNIQUE, knobs: { ...SCAN, opp: 2 } },
  idea: 'Каждая стена с любой из четырёх сторон: стены пересекаются и режут арену клетками. Самая хаотичная из вариантов направления.',
});
draft({
  boss, id: 'scan_opp', name: 'Quick Scan: Back and Forth', kind: 'variant', cls: 'bands', move: { mod: 'walls', sizes: UNIQUE, knobs: { ...SCAN, opp: 1 } },
  idea: 'Стены по очереди с противоположных сторон: одна сзади, следующая спереди. Надо держать в голове две щели сразу.',
});
draft({
  boss, id: 'scan_cross', name: 'Quick Scan: Weave', kind: 'variant', cls: 'bands', move: { mod: 'walls', sizes: UNIQUE, knobs: { ...SCAN, opp: 0, cross: 1 } },
  idea: 'Стены по очереди вертикальные и горизонтальные, но каждая ось всегда с одной и той же стороны. Предсказуемая решётка: сначала щель по x, потом по y.',
});
draft({
  boss, id: 'scan_sway', name: 'Quick Scan: Drifting Gap', kind: 'variant', cls: 'bands', move: { mod: 'walls', sizes: UNIQUE, knobs: { ...SCAN, sway: 26, swayF: [1.5, 2] } },
  idea: 'Щель в стене плавает вдоль неё, путь показан точками заранее. Надо не просто попасть в щель, а поймать момент.',
});
draft({
  boss, id: 'scan_pack', name: 'Quick Scan: Slalom', kind: 'variant', cls: 'bands', move: { mod: 'walls', sizes: UNIQUE, knobs: { ...SCAN, opp: 0, every: [0.95, 0.72] } },
  idea: 'Стены идут плотной пачкой, все с одной стороны: видно сразу несколько щелей подряд, проезд это слалом по ним.',
});

/** Pincer: walls come in pairs from opposite sides at the same moment and meet in the middle. A copy of `walls` with one change: the start time. */
const wideGap = (gap: number, ax: number) => (ax === 0 ? gap : (gap * W) / H);
define('defender_pincer', {
  make(_e, p, rng) {
    const count = Math.round(p.count), gaps = Math.max(1, Math.round(p.gaps));
    const ax0 = p.axis < 0 ? rng.int(0, 1) : p.axis;
    const side0 = rng.int(0, 1);
    const list = [] as { t: number; ax: number; side: number; c: number[]; ph: number; end: number }[];
    let c = 0;
    for (let i = 0; i < count; i++) {
      const any = p.opp > 1 && i > 0;
      const ax = any ? rng.int(0, 1) : p.cross ? (ax0 + i) % 2 : ax0;
      const side = any ? rng.int(0, 1) : p.opp ? (side0 + i) % 2 : side0;
      const len = ax === 0 ? H : W;
      const m = wideGap(p.gap, ax) / 2 + p.sway + 8;
      const same = i > 0 && list[i - 1].ax === ax;
      if (!same) c = rng.range(m, len - m);
      else c = fold(c + rng.sign() * rng.range(40, Math.max(50, Math.min(62 * p.every, len * 0.5))), m, len - m);
      const cs = [c];
      for (let g = 1; g < gaps; g++) cs.push(fold(c + (g * len) / gaps + rng.range(-12, 12), m, len - m));
      // The one change: two walls start together, one from each side.
      const t = p.tele + Math.floor(i / 2) * p.every;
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
          const gs = q.c.map((v) => ({ c: v + sway(Math.max(0, s)), h: wideGap(p.gap, q.ax) / 2 }));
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
draftModule('defender_pincer', { ...MODULES.walls, knobs: { ...MODULES.walls.knobs, opp: 1, every: [3, 2.3] } });
draft({
  boss, id: 'scan_pincer', name: 'Quick Scan: Pincer', kind: 'variant', cls: 'bands', move: { mod: 'defender_pincer', sizes: UNIQUE, knobs: { ...SCAN } },
  idea: 'Стены парами: одновременно с двух противоположных сторон, встречаются в середине. Нужно пройти обе щели, а между ними коридор сжимается с двух сторон.',
});

// ================================================================ variations: Quarantine

draft({
  boss, id: 'q_cage', name: 'Quarantine: Big Cage', kind: 'variant', cls: 'chase', move: { mod: 'quarantine', knobs: { r: 92, n: 16, gap: 3 } },
  idea: 'Кольцо курсоров в полтора раза больше и с широкой дверью. Меньше паники, больше выбора: внутри можно развернуться и выбрать, куда выезжать.',
});
draft({
  boss, id: 'q_volley', name: 'Quarantine: Volley', kind: 'variant', cls: 'chase', move: { mod: 'quarantine', knobs: { every: 0 } },
  idea: 'Все курсоры режут одновременно, а не по очереди. Одна вспышка вместо роя: читается как «звезда схлопнулась», визуал не грузит.',
});
draft({
  boss, id: 'q_snare', name: 'Quarantine: Snare', kind: 'variant', cls: 'chase', move: { mod: 'quarantine', knobs: { r: 42, n: 8, gap: 2 } },
  idea: 'Маленькая петля из восьми курсоров прямо на машине. Не «найди дверь», а «просто выскочи»: быстрый мелкий укол, годится слоем поверх другой атаки.',
});

// ================================================================ variations: Real-time Protection (leash)

/** Leash that tightens: the safe circle shrinks to `end` of its radius while it holds. A copy of `leash` with one change: the radius. */
define('defender_leash_shrink', {
  make(e, p, _rng, ctx) {
    return {
      dur: p.tele + p.live + 0.35,
      sample(t, f) {
        const b = ctx.boss(e.bi, e.t + t);
        strike(t, p.tele, p.live, 0.35, (s, k) => {
          const r = p.r * (s === Tele ? 1 : 1 - (1 - p.end) * (s === Live ? clamp01(k / p.live) : 1));
          f.outside([{ x: b.x, y: b.y, r }], s, k).drain = true;
        });
      },
    };
  },
});
draftModule('defender_leash_shrink', { ...MODULES.leash, knobs: { ...MODULES.leash.knobs, end: 0.6 } });
draft({
  boss, id: 'leash_shrink', name: 'Real-time Protection: Tightening', kind: 'variant', cls: 'screen', move: { mod: 'defender_leash_shrink' },
  idea: 'Безопасный круг вокруг босса медленно сжимается до 60 %. Начинаешь широким кругом, заканчиваешь вплотную к боссу: сама атака учит ездить близко.',
});

/** Leash with a core: the boss itself is also off limits, the safe place is a lane around it. A copy of `leash` with one change: the core. */
define('defender_leash_donut', {
  make(e, p, _rng, ctx) {
    return {
      dur: p.tele + p.live + 0.35,
      sample(t, f) {
        const b = ctx.boss(e.bi, e.t + t);
        strike(t, p.tele, p.live, 0.35, (s, k) => {
          f.outside([{ x: b.x, y: b.y, r: p.r }], s, k).drain = true;
          f.circle(b.x, b.y, p.core, s, k, 'zone').drain = true;
        });
      },
    };
  },
});
draftModule('defender_leash_donut', { ...MODULES.leash, knobs: { ...MODULES.leash.knobs, core: 46 } });
draft({
  boss, id: 'leash_donut', name: 'Real-time Protection: Orbit', kind: 'variant', cls: 'screen', move: { mod: 'defender_leash_donut' },
  idea: 'Опасно всё снаружи круга и ещё ядро вокруг босса: безопасна только дорожка-кольцо. По ней едешь кругами, а не жмёшься к боссу.',
});
draft({
  boss, id: 'leash_loose', name: 'Real-time Protection: Long Leash', kind: 'variant', cls: 'screen',
  move: { mod: 'leash', sizes: ['back', 'normal'], knobs: { r: { size: [135, 120, 105] }, live: { size: [7, 8, 9] } } },
  idea: 'Широкий круг, но надолго: фоновый слой, который держит всех у босса, пока работают другие атаки. Сама почти не бьёт, зато отнимает углы арены у всего остального.',
});

// ================================================================ variations: Select & Delete

/** Select on a random player each time instead of chasing one. A copy of `select` with one change: who is the target. */
define('defender_select_random', {
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) {
      if (e.d.k[i] || t < i * p.every) continue;
      const tg = pickTarget(h, h.rng);
      const c = tg ? ahead(tg, 0.35) : [h.rng.range(50, W - 50), h.rng.range(40, H - 40)];
      h.patch(e, i, [round1(clamp(c[0], p.w / 3, W - p.w / 3)), round1(clamp(c[1], p.h / 3, H - p.h / 3))]);
    }
  },
  make: (e, p, rng, ctx) => selectMake(e, p, rng, ctx),
});
/** Select where the car will be when it strikes: the whole box is ahead, the answer is to turn away. One change: how far ahead. */
define('defender_select_ahead', {
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) {
      if (e.d.k[i] || t < i * p.every) continue;
      const tg = chase(h, e, h.rng);
      const c = tg ? ahead(tg, p.tele) : [h.rng.range(50, W - 50), h.rng.range(40, H - 40)];
      h.patch(e, i, [round1(clamp(c[0], p.w / 3, W - p.w / 3)), round1(clamp(c[1], p.h / 3, H - p.h / 3))]);
    }
  },
  make: (e, p, rng, ctx) => selectMake(e, p, rng, ctx),
});
// The drawing is the one of `select`, unchanged.
const selectMake: ModuleCode['make'] = (e, p) => {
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
};
draftModule('defender_select_random', { ...MODULES.select });
draftModule('defender_select_ahead', { ...MODULES.select, knobs: { ...MODULES.select.knobs, tele: [1.8, 1.4] } });
draft({
  boss, id: 'sel_random', name: 'Select & Delete: Anyone', kind: 'variant', cls: 'flash', move: { mod: 'defender_select_random' },
  idea: 'Каждое окно появляется у случайного игрока, а не гонится за одним. В соло то же самое, в команде никто не знает, чья очередь, и все держат ухо востро.',
});
draft({
  boss, id: 'sel_ahead', name: 'Select & Delete: Ahead', kind: 'variant', cls: 'flash', move: { mod: 'defender_select_ahead' },
  idea: 'Окно появляется целиком впереди, там, где машина будет в момент удара, и предупреждает дольше. Ответ обратный обычному: не выехать из окна, а свернуть и не въехать в него.',
});
draft({
  boss, id: 'sel_fence', name: 'Select & Delete: Fence', kind: 'variant', cls: 'flash', move: { mod: 'select', knobs: { w: { size: [34, 40, 46] }, h: { size: [120, 150, 180] } } },
  idea: 'Окна узкие и высокие, как столбы забора. Едешь по горизонтали: выскочил за полсекунды; едешь по вертикали: надо резко свернуть вбок. Форма решает, куда уходить.',
});

// ================================================================ variations: Front Cone

/** Cone that flips: the first blast is aimed at a player, every next one at the opposite side. A copy of `cone` with one change: the angle. */
define('defender_cone_flip', {
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) {
      if (e.d.k[i] || t < i * p.every) continue;
      const tg = chase(h, e, h.rng), b = h.boss(e.bi, h.now), k0 = e.d.k[0];
      h.hold(e.bi, e.t + i * p.every + p.tele + p.live);
      const a = i && k0 ? k0[0] + Math.PI * i : tg ? Math.atan2(tg.y - b.y, tg.x - b.x) : h.rng.angle();
      h.patch(e, i, [Math.round(a * 1000) / 1000, round1(b.x), round1(b.y)]);
    }
  },
  make(e, p) {
    const count = Math.round(p.count);
    return {
      dur: (count - 1) * p.every + p.tele + p.live + 0.15,
      sample(t, f) {
        for (let i = 0; i < count; i++) {
          const k0 = e.d.k[i];
          if (k0) strike(t - i * p.every, p.tele, p.live, 0.15, (s, k) => f.sector(k0[1], k0[2], p.reach, k0[0] - p.span / 2, p.span, s, k));
        }
      },
    };
  },
});
draftModule('defender_cone_flip', { ...MODULES.cone, knobs: { ...MODULES.cone.knobs, count: { size: [2, 2, 3] } } });
draft({
  boss, id: 'cone_flip', name: 'Front Cone: Flip', kind: 'variant', cls: 'screen', move: { mod: 'defender_cone_flip' },
  idea: 'Первый удар в сторону игрока, второй ровно в противоположную. Спрятался за боссом: теперь надо успеть обратно на ту сторону, где только что ударило.',
});
draft({
  boss, id: 'cone_short', name: 'Front Cone: Short Reach', kind: 'variant', cls: 'flash', move: { mod: 'cone', knobs: { reach: 150 } },
  idea: 'Конус бьёт только на 150 px от босса. Спасает не «за спину», а «подальше»: два ответа на одну атаку, и ближний круг вокруг босса становится риском.',
});
draft({
  boss, id: 'cone_burst', name: 'Front Cone: Burst', kind: 'variant', cls: 'flash', move: { mod: 'cone', knobs: { span: 1.3, count: { size: [2, 3, 4] }, every: [1, 0.75] } },
  idea: 'Узкие клинья (75°) один за другим, каждый наводится на игрока заново. Не прятаться за босса, а ехать вокруг него, чтобы клин не догнал.',
});


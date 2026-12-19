// Candidate attacks of this boss: see config/drafts.ts. Nothing here is in the game.
import { define } from '../engine';
import { Live, Tele, type Frame } from '../frame';
import { H, TAU, W, axRect, chase, clamp, clamp01, dots, everyone, fold, hypot, round1, strike } from '../util';
import { BOSSES, type Move } from '../../config/bosses';
import { MODULES } from '../../config/modules';
import { draft, draftModule } from '../../config/drafts';

const boss = 'ccleaner' as const;
/** Knobs of this boss's own version of a module, read live from bosses.ts, so a variant keeps whatever numbers the main config has now. */
const own = (mod: string) =>
  ([...BOSSES.ccleaner.uniques, ...BOSSES.ccleaner.shared].find((m) => 'mod' in m && m.mod === mod) as Move | undefined)?.knobs ?? {};

// =====================================================================================================================
// New attacks
// =====================================================================================================================

/**
 * Wiper: a thick bar pivots in an arena corner and sweeps the whole quarter-plane (that is the whole arena) from one wall to the
 * other and back. Its only hole is a gap at radius R from the corner, shown as a dotted arc: be on that arc when the bar passes.
 * Every pass the gap moves to another radius, reachable in the time of one pass.
 */
define('ccleaner_wiper', {
  make(_e, p, rng) {
    const corner = rng.int(0, 3), cx = corner & 1 ? W : 0, cy = corner & 2 ? H : 0;
    const ax = cx ? Math.PI : 0, ay = cy ? (cx ? Math.PI * 1.5 : -Math.PI / 2) : Math.PI / 2;
    const [a0, a1] = rng.chance(0.5) ? [ax, ay] : [ay, ax];
    const n = Math.round(p.count), T = Math.PI / 2 / p.om;
    const R: number[] = [rng.range(100, 220)];
    for (let i = 1; i < n; i++) R.push(fold(R[i - 1] + rng.sign() * rng.range(60, 100), 90, 230));
    const start = (i: number) => p.tele + i * (T + p.rest);
    const end = start(n - 1) + T;
    const arc = (f: Frame, r: number, k: number) =>
      dots(f, 14, k, (u) => { const a = ax + (ay - ax) * u; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
    return {
      dur: end + 0.25,
      sample(t, f) {
        // Which pass: the bar rests at the wall before each one (the telegraph before the first).
        let i = 0;
        while (i < n - 1 && t > start(i) + T) i++;
        const u = clamp01((t - start(i)) / T);
        const from = i % 2 ? a1 : a0, to = i % 2 ? a0 : a1;
        const a = from + (to - from) * u, r = R[i], g = p.gap / 2;
        strike(t, p.tele, end - p.tele, 0.25, (s, k) => {
          f.ray(cx, cy, a, 0, r - g, p.w, s, k);
          f.ray(cx, cy, a, r + g, 600, p.w, s, k);
        });
        if (t > end) return;
        arc(f, r, 1);
        if (i < n - 1 && u > 0.5) arc(f, R[i + 1], 0.4); // where the next gap will be
      },
    };
  },
});
draftModule('ccleaner_wiper', {
  sizes: ['normal', 'heavy'], excl: ['beam', 'lane'], noMirror: true, cd: 4,
  knobs: { tele: [1.6, 1.2], om: [0.3, 0.42], w: 9, gap: 76, count: { size: [1, 2, 3] }, rest: 0.7 },
});
draft({
  boss, id: 'wiper', name: 'Drive Wiper', kind: 'new', cls: 'bands', move: { mod: 'ccleaner_wiper' },
  idea: 'Толстая планка вращается из угла арены и метёт всю арену туда и обратно, единственная дырка в ней на радиусе, показанном пунктирной дугой. Ответ один: встать на дугу; ни одна атака не прячет проход в расстоянии от точки, а не в угле.',
});

/**
 * Empty Bin: the floor tips towards one wall (a steady acceleration, like gravity) and the strip along that wall is the bin.
 * Drive uphill. Then it tips towards another wall.
 */
define('ccleaner_tilt', {
  make(_e, p, rng) {
    const n = Math.round(p.count), sides = [rng.int(0, 3)];
    for (let i = 1; i < n; i++) sides.push((sides[i - 1] + (rng.chance(0.5) ? 2 : rng.pick([1, 3]))) % 4);
    const cycle = p.tele + p.live;
    const DIR = [[-1, 0], [0, -1], [1, 0], [0, 1]];
    return {
      dur: n * cycle + 0.2,
      sample(t, f) {
        const i = Math.min(Math.floor(t / cycle), n - 1), s = t - i * cycle, side = sides[i], [dx, dy] = DIR[side];
        const b = p.bin / 2;
        strike(s, p.tele, p.live, 0.2, (st, k) => {
          if (dx) f.rect(dx < 0 ? b : W - b, H / 2, b, H / 2, 0, st, k, 'zone');
          else f.rect(W / 2, dy < 0 ? b : H - b, W / 2, b, 0, st, k, 'zone');
        });
        if (s > p.tele + p.live) return;
        const live = s >= p.tele, ramp = live ? clamp01((s - p.tele) / 0.4) : 0;
        // A point far behind the wall: its pull is nearly uniform over the arena. 1.34 undoes the "stronger when nearer" factor.
        if (live) f.radial(W / 2 + dx * (W / 2 + 1500), H / 2 + dy * (H / 2 + 1500), (-p.g / 1.34) * ramp, 4000);
        for (let x = 0; x < 5; x++) for (let y = 0; y < 3; y++)
          f.mark('flow', { x: (W * (x + 0.5)) / 5, y: (H * (y + 0.5)) / 3, x2: dx, y2: dy, p: live ? 0.6 : s / p.tele, r: 2 });
      },
    };
  },
});
draftModule('ccleaner_tilt', {
  sizes: ['back', 'normal'], excl: ['force', 'bounds'], noMirror: true, cd: 5,
  knobs: { tele: [1.3, 1.0], g: [62, 84], live: 2.6, bin: 40, count: { size: [1, 2, 3] } },
});
draft({
  boss, id: 'tilt', name: 'Empty Bin', kind: 'new', cls: 'force',
  move: { mod: 'ccleaner_tilt' },
  idea: 'Пол арены наклоняется к одной стене (ровное ускорение, как гравитация), вдоль этой стены корзина. Надо всё время ехать в гору, потом пол наклоняется к другой стене. Гравитация тянет к боссу, а эта сила одинакова везде и сдвигает всё, что наслоено сверху.',
});

/**
 * Registry Scan: the whole arena is a table of cells, 8 columns by 5 rows. The full map of bad cells is shown at once,
 * then a scan line goes column by column and wipes the bad cells of each column as it passes. A path of free cells always exists.
 */
const SC = { cols: 8, rows: 5 };
define('ccleaner_scan', {
  make(_e, p, rng) {
    const cw = W / SC.cols, ch = H / SC.rows, marked = Math.round(p.marked), passes = Math.round(p.passes), dir0 = rng.int(0, 1);
    const span = p.tele + SC.cols * p.every + p.live;
    const maps = Array.from({ length: passes }, () => {
      let r = rng.int(0, SC.rows - 1);
      return Array.from({ length: SC.cols }, (_, i) => {
        if (i) r = clamp(r + rng.int(-1, 1), 0, SC.rows - 1);
        const free = new Set([r]);
        while (free.size < SC.rows - marked) free.add(rng.int(0, SC.rows - 1));
        return Array.from({ length: SC.rows }, (_, j) => j).filter((j) => !free.has(j));
      });
    });
    return {
      dur: (passes - 1) * span + p.tele + (SC.cols - 1) * p.every + p.live + 0.2,
      sample(t, f) {
        maps.forEach((map, k) => {
          const s = t - k * span, back = (dir0 + k) % 2;
          if (s < 0) return;
          map.forEach((rows, i) => {
            const x = ((back ? SC.cols - 1 - i : i) + 0.5) * cw;
            strike(s, p.tele + i * p.every, p.live, 0.2, (st, q) => { for (const j of rows) f.rect(x, (j + 0.5) * ch, cw / 2 - 1, ch / 2 - 1, 0, st, q, 'zone'); });
          });
          const front = ((s - p.tele) / p.every + 0.5) * cw;
          if (s > p.tele - p.every && front < W) { const x = back ? W - front : front; f.mark('line', { x, y: 0, x2: x, y2: H, p: 1 }); }
        });
      },
    };
  },
});
draftModule('ccleaner_scan', {
  sizes: ['normal', 'heavy'], pace: 'every', excl: ['grid'],
  knobs: { tele: [1.4, 1.0], every: [0.62, 0.42], live: 0.3, marked: { size: [2, 3, 3] }, passes: { size: [1, 1, 2] } },
});
draft({
  boss, id: 'scan', name: 'Registry Scan', kind: 'new', cls: 'flash',
  move: { mod: 'ccleaner_scan' },
  idea: 'Арена это таблица 8 на 5, вся карта плохих ячеек видна сразу, потом строка сканера идёт по столбцам и стирает плохие ячейки там, где проходит. Лабиринт виден целиком заранее, а бьёт он фронтом: надо заранее встать в чистую ячейку своего столбца.',
});

/**
 * Cross-Cut: the arena is a chessboard of big cells. First one colour is cut, then the other, so the answer is to hop to the
 * other colour before each cut. The third cut (heavy) uses a board shifted by half a cell.
 */
define('ccleaner_crosscut', {
  make(_e, p, rng) {
    const cols = Math.round(p.cols), rows = Math.round(p.rows), cw = W / cols, ch = H / rows, n = Math.round(p.count), c0 = rng.int(0, 1);
    return {
      dur: (n - 1) * p.every + p.tele + p.live + 0.2,
      sample(t, f) {
        for (let k = 0; k < n; k++) strike(t - k * p.every, p.tele, p.live, 0.2, (s, q) => {
          const par = (c0 + k) % 2, sh = k >= 2 ? 0.5 : 0;
          for (let i = -1; i <= cols; i++) for (let j = -1; j <= rows; j++) {
            if ((((i + j) % 2) + 2) % 2 !== par) continue;
            const x0 = Math.max(0, (i + sh) * cw), x1 = Math.min(W, (i + 1 + sh) * cw), y0 = Math.max(0, (j + sh) * ch), y1 = Math.min(H, (j + 1 + sh) * ch);
            if (x1 - x0 < 2 || y1 - y0 < 2) continue;
            f.rect((x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, 0, s, q, 'zone');
          }
        });
      },
    };
  },
});
draftModule('ccleaner_crosscut', {
  sizes: ['normal', 'heavy'], pace: 'every', excl: ['grid', 'safe'],
  knobs: { tele: [1.1, 0.8], live: 0.3, every: [1.5, 1.15], cols: 6, rows: 3, count: { size: [1, 2, 3] } },
});
draft({
  boss, id: 'crosscut', name: 'Cross-Cut', kind: 'new', cls: 'screen',
  move: { mod: 'ccleaner_crosscut' },
  idea: 'Арена шахматная доска из крупных клеток: режутся все чёрные, потом все белые. Каждый удар половина экрана, ответ простой: перепрыгнуть на другой цвет; на тяжёлой третий удар по доске, сдвинутой на полклетки.',
});

/**
 * Clear History: the boss erases where you have been. For a few seconds every player's own track turns into a band that arms
 * a moment later. Keep driving forward; a tight turn back into your own track bites.
 */
define('ccleaner_history', {
  plan(h, e, _p, rng) { everyone(h, e, rng); },
  tick(h, e, p, t) {
    const n = Math.floor(p.rec / p.dt) + 1;
    for (let i = 0; i < n; i++) {
      if (e.d.k[i]) continue;
      if (t < p.tele + i * p.dt) break;
      const ts = h.targets(), v: number[] = [];
      for (const id of e.d.tg!) { const q = ts.find((z) => z.id === id); v.push(q ? round1(q.x) : -999, q ? round1(q.y) : -999); }
      h.patch(e, i, v);
    }
  },
  make(e, p, _rng, ctx) {
    const n = Math.floor(p.rec / p.dt) + 1, tg = e.d.tg || [];
    return {
      dur: p.tele + (n - 1) * p.dt + p.arm + p.live + 0.25,
      sample(t, f) {
        if (t < p.tele) for (const id of tg) {
          const q = ctx.player(id), u = t / p.tele;
          if (q) f.mark('reticle', { x: q.x, y: q.y, r: 22 - 8 * u, p: u, pid: id });
        }
        for (let i = 1; i < n; i++) {
          const a = e.d.k[i - 1], b = e.d.k[i];
          if (!a || !b) continue;
          strike(t - p.tele - i * p.dt, p.arm, p.live, 0.25, (s, k) => {
            for (let j = 0; j < tg.length; j++) {
              const x0 = a[j * 2], y0 = a[j * 2 + 1], x1 = b[j * 2], y1 = b[j * 2 + 1];
              if (x0 < -900 || x1 < -900 || hypot(x1 - x0, y1 - y0) > 80) continue; // gone, or respawned far away
              f.beam(x0, y0, x1, y1, p.w, s, k, 'trail');
            }
          });
        }
      },
    };
  },
});
draftModule('ccleaner_history', {
  sizes: ['back', 'normal'], excl: ['chase'], noMirror: true, cd: 5,
  knobs: { tele: 1, dt: 0.2, arm: 0.75, live: 1.6, w: 8, rec: { size: [2.4, 3.6, 4.8] } },
});
draft({
  boss, id: 'history', name: 'Clear History', kind: 'new', cls: 'chase',
  move: { mod: 'ccleaner_history' },
  idea: 'Несколько секунд след каждой машины через 0,75 с становится опасной полосой и держится 1,6 с. Надо ехать вперёд и не разворачиваться в свой же след: атака наказывает тесные круги у босса и стоянку, чего не делает ни одна другая.',
});

// =====================================================================================================================
// Variants: Cleanup (walls with sway)
// =====================================================================================================================

const cleanup = () => own('walls');
draft({ boss, id: 'cleanup_oneside', name: 'Cleanup: One Way', kind: 'variant', cls: 'bands', move: { mod: 'walls', knobs: { ...cleanup(), opp: 0 } },
  idea: 'Все щётки с одной стороны. Ритм: проход следующей щётки рядом с предыдущим, едешь вслед за проходом.' });
draft({ boss, id: 'cleanup_opposite', name: 'Cleanup: Back and Forth', kind: 'variant', cls: 'bands', move: { mod: 'walls', knobs: { ...cleanup(), opp: 1 } },
  idea: 'Щётки по очереди с противоположных сторон: каждая следующая встречная, проезжаешь её навстречу.' });
draft({ boss, id: 'cleanup_random', name: 'Cleanup: Any Side', kind: 'variant', cls: 'bands', move: { mod: 'walls', knobs: { ...cleanup(), opp: 2 } },
  idea: 'Каждая щётка с любой из четырёх сторон: не угадать, откуда следующая, надо смотреть.' });
draft({ boss, id: 'cleanup_cross', name: 'Cleanup: Crosshatch', kind: 'variant', cls: 'bands', move: { mod: 'walls', knobs: { ...cleanup(), opp: 0, cross: 1 } },
  idea: 'Стоячая и лежачая щётки по очереди: штриховка крест-накрест, проходы то в столбце, то в строке.' });
draft({ boss, id: 'cleanup_snake', name: 'Cleanup: Wandering Hole', kind: 'variant', cls: 'bands', move: { mod: 'walls', knobs: { ...cleanup(), opp: 0, gaps: 1, sway: 48, swayF: [0.55, 0.8] } },
  idea: 'Один проход на щётку, но он медленно и широко гуляет: надо ехать вдоль щётки вместе с дыркой.' });
draft({ boss, id: 'cleanup_pincer', name: 'Cleanup: Pincer', kind: 'variant', cls: 'bands', move: { mod: 'walls', knobs: { ...cleanup(), opp: 1, every: [0.6, 0.45] } },
  idea: 'Щётки парами почти одновременно с двух сторон, сходятся в середине: два прохода подряд за секунду.' });

// =====================================================================================================================
// Variants: Registry (grid)
// =====================================================================================================================

const registry = () => own('grid');
draft({ boss, id: 'registry_cols', name: 'Registry: Columns', kind: 'variant', cls: 'flash', move: { mod: 'grid', knobs: { ...registry(), nx: { size: [4, 5, 6] }, ny: 0 } },
  idea: 'Только стоячие линии, больше их: поперёк арены не уехать, только вдоль.' });
draft({ boss, id: 'registry_rows', name: 'Registry: Rows', kind: 'variant', cls: 'flash', move: { mod: 'grid', knobs: { ...registry(), nx: 0, ny: { size: [2, 3, 4] } } },
  idea: 'Только лежачие линии: строки таблицы, ждёшь в своей строке.' });
draft({ boss, id: 'registry_thick', name: 'Registry: Thick Lines', kind: 'variant', cls: 'flash', move: { mod: 'grid', knobs: { ...registry(), w: 16, nx: { size: [1, 2, 2] }, ny: { size: [1, 1, 2] } } },
  idea: 'Линий мало, но они вдвое толще: крупное и медленное вместо сетки.' });

// Copy of grid: `order` 1 = the lines strike in order of position, `gapT` seconds apart, like a scan; 0 = random order (as grid).
define('ccleaner_grid', {
  make(_e, p, rng) {
    const count = Math.round(p.count), nx = Math.round(p.nx), ny = Math.round(p.ny), gapT = p.gapT;
    const sets = Array.from({ length: count }, () => {
      const lines: { ax: number; c: number; d: number; i: number }[] = [];
      const cx = W / nx, cy = H / ny;
      for (let i = 0; i < nx; i++) lines.push({ ax: 0, c: (i + 0.5) * cx + rng.range(-0.22, 0.22) * cx, d: rng.int(0, 1), i: 0 });
      for (let i = 0; i < ny; i++) lines.push({ ax: 1, c: (i + 0.5) * cy + rng.range(-0.22, 0.22) * cy, d: rng.int(0, 1), i: 0 });
      if (p.order) {
        const flip = rng.chance(0.5), by = (a: (typeof lines)[0], b: (typeof lines)[0]) => (flip ? b.c - a.c : a.c - b.c);
        [...lines.filter((l) => l.ax === 0).sort(by), ...lines.filter((l) => l.ax === 1).sort(by)].forEach((l, i) => (l.i = i));
      } else rng.shuffle(lines).forEach((l, i) => (l.i = i));
      return lines;
    });
    return {
      dur: p.tele + p.live + 0.2 + (count - 1) * p.every + Math.max(0, nx + ny - 1) * gapT,
      sample(t, f) {
        sets.forEach((lines, i) => {
          for (const l of lines) strike(t - i * p.every - l.i * gapT, p.tele, p.live, 0.2, (s, k) => {
            const len = l.ax === 0 ? H : W;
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
draftModule('ccleaner_grid', { ...MODULES.grid, knobs: { ...MODULES.grid.knobs, order: 0, gapT: 0.05 } });
draft({ boss, id: 'registry_order', name: 'Registry: In Order', kind: 'variant', cls: 'bands', move: { mod: 'ccleaner_grid', knobs: { ...registry(), order: 1, gapT: 0.22 } },
  idea: 'Линии бьют не все разом, а по порядку слева направо (потом сверху вниз), 0,22 с друг за другом: сетка превращается в бегущую волну ударов, её можно обогнать или пропустить вперёд.' });

// =====================================================================================================================
// Variants: Shredder (cut)
// =====================================================================================================================

const shredder = () => own('cut');
draft({ boss, id: 'shredder_still', name: 'Shredder: No Spin', kind: 'variant', cls: 'bands', move: { mod: 'cut', knobs: { ...shredder(), turns: 0 } },
  idea: 'Линии не крутятся, сразу лежат на месте удара: читается с первого кадра, вся сложность в количестве.' });
draft({ boss, id: 'shredder_single', name: 'Shredder: Single Strokes', kind: 'variant', cls: 'bands', move: { mod: 'cut', knobs: { ...shredder(), n: 1, count: { size: [2, 3, 5] } } },
  idea: 'По одной линии, но чаще: серия ножей, каждый надо прочитать заново.' });
draft({ boss, id: 'shredder_knife', name: 'Shredder: Big Knife', kind: 'variant', cls: 'bands', move: { mod: 'cut', knobs: { ...shredder(), n: 1, w: 18 } },
  idea: 'Одна линия, но в 36 px шириной: большое и медленное, полоса уже почти зона.' });

// Copy of cut: `par` > 0 = the lines are parallel blades `par` px apart, centred on the boss, and spin together as one comb.
define('ccleaner_cut', {
  make(e, p, rng, ctx) {
    const n = Math.round(p.n), count = Math.round(p.count);
    const tele = p.spin + p.arm;
    const sets = Array.from({ length: count }, (_, i) => {
      const b = ctx.boss(e.bi, e.t + i * p.every);
      const base = rng.angle(), dir = rng.sign();
      return Array.from({ length: n }, (_, j) => p.par
        ? { x: b.x, y: b.y, a: base, dir, off: (j - (n - 1) / 2) * p.par }
        : { x: j === 0 ? b.x : rng.range(W * 0.2, W * 0.8), y: j === 0 ? b.y : rng.range(H * 0.24, H * 0.76), a: base + (j * Math.PI) / n + rng.range(-0.2, 0.2), dir, off: 0 });
    });
    return {
      dur: (count - 1) * p.every + tele + p.live + 0.25,
      sample(t, f) {
        sets.forEach((set, i) => strike(t - i * p.every, tele, p.live, 0.25, (s, k) => {
          const u = s === Tele ? clamp01((k * tele) / p.spin) : 1;
          const rest = (1 - u) * (1 - u) * p.turns;
          const q = s === Tele ? (u < 1 ? 0.12 * u : 0.15 + 0.85 * clamp01((k * tele - p.spin) / p.arm)) : k;
          for (const l of set) {
            const a = l.a + l.dir * rest, c = Math.cos(a), z = Math.sin(a);
            const x = l.x - z * l.off, y = l.y + c * l.off;
            f.beam(x - c * 540, y - z * 540, x + c * 540, y + z * 540, p.w, s, q, 'cut');
          }
        }));
      },
    };
  },
});
draftModule('ccleaner_cut', { ...MODULES.cut, knobs: { ...MODULES.cut.knobs, par: 0 } });
draft({ boss, id: 'shredder_blades', name: 'Shredder: Blades', kind: 'variant', cls: 'bands', move: { mod: 'ccleaner_cut', knobs: { ...shredder(), par: 72 } },
  idea: 'Линии параллельны через 72 px и крутятся вместе вокруг босса, как ножи шредера: остановились, и между ними коридоры шириной 56 px, один из них идёт через босса.' });

// =====================================================================================================================
// Variants: Bullet Rain (rain)
// =====================================================================================================================

const rain = () => own('rain');
draft({ boss, id: 'rain_big', name: 'Rain: Big Drops', kind: 'variant', cls: 'small', move: { mod: 'ccleaner_rain', knobs: { ...rain(), r: 10, every: [1.19, 0.69] } },
  idea: 'Слова автора: радиус капель вдвое больше, капель в пи раз меньше (пауза ×π). Площадь та же, но вместо мелкого сита редкие крупные капли, между которыми видно, куда ехать.' });
draft({ boss, id: 'rain_down', name: 'Rain: Downpour', kind: 'variant', cls: 'small', move: { mod: 'rain', knobs: { ...rain(), axis: 1 } },
  idea: 'Всегда сверху вниз: короткий путь (252 px), больше капель на шаг, едешь по горизонтали между каплями.' });
draft({ boss, id: 'rain_side', name: 'Rain: Crosswind', kind: 'variant', cls: 'small', move: { mod: 'rain', knobs: { ...rain(), axis: 0 } },
  idea: 'Всегда сбоку: капли идут через всю длинную арену, их видно задолго, уклоняешься вверх-вниз.' });
draft({ boss, id: 'rain_both', name: 'Rain: Two Sides', kind: 'variant', cls: 'small', move: { mod: 'rain', knobs: { ...rain(), ways: 2 } },
  idea: 'С двух противоположных сторон навстречу, в полуполосах: плотность в середине вдвое выше, у краёв тише.' });

// Copy of rain. mode 0: as rain. mode 1 "curtain": every step a whole row of drops with `free` lanes left open; the gap moves one lane at most.
// mode 2 "wet lanes": only every second lane rains (shown during the warning), the others stay dry.
define('ccleaner_rain', {
  make(_e, p, rng) {
    const ax = p.axis < 0 ? rng.int(0, 1) : p.axis, mode = Math.round(p.mode);
    const L = ax === 0 ? W : H, len = ax === 0 ? H : W;
    const lanes = Math.floor(len / p.lane), off = (len - lanes * p.lane) / 2;
    const shots: { t: number; c: number; d: number }[] = [];
    const n = Math.floor(p.live / p.every), wet = rng.int(0, 1);
    const wetLanes = Array.from({ length: lanes }, (_, l) => l).filter((l) => l % 2 === wet);
    let last = -1;
    if (mode === 1) {
      const free = Math.round(p.free);
      let g = rng.int(0, lanes - free);
      for (let i = 0; i < n; i++) {
        g = clamp(g + rng.int(-1, 1), 0, lanes - free);
        for (let l = 0; l < lanes; l++) if (l < g || l >= g + free) shots.push({ t: p.tele + i * p.every, c: off + (l + 0.5) * p.lane, d: p.both ? i % 2 : 0 });
      }
    } else for (let i = 0; i < n; i++) {
      for (let q = 0; q < (ax === 1 ? 2 : 1); q++) {
        let l: number;
        if (mode === 2) {
          const j = rng.int(0, wetLanes.length - 1);
          l = wetLanes[j] === last ? wetLanes[(j + 1) % wetLanes.length] : wetLanes[j];
        } else {
          l = rng.int(0, lanes - 1);
          if (l === last) l = (l + 2) % lanes;
        }
        last = l;
        const d = p.both ? (i + q) % 2 : 0;
        shots.push({ t: p.tele + i * p.every + rng.range(0, p.every * 0.5), c: off + (l + (mode === 2 ? 0.5 : d ? 0.75 : 0.25)) * p.lane, d });
      }
    }
    const end = Math.max(p.tele, ...shots.map((q) => q.t)) + (L + 16) / p.v;
    return {
      dur: end,
      sample(t, f) {
        if (t < p.tele) {
          const k = t / p.tele;
          for (let d = 0; d <= (p.both ? 1 : 0); d++) {
            axRect(f, ax, d ? L - 3 : 3, len / 2, 3, len / 2, Tele, k, 'strip');
            for (let i = 1; i < 6; i++) f.mark('flow', ax === 0 ? { x: d ? L - 18 : 18, y: (i * len) / 6, x2: d ? -1 : 1, y2: 0, p: k } : { x: (i * len) / 6, y: d ? L - 18 : 18, x2: 0, y2: d ? -1 : 1, p: k });
          }
          if (mode === 2) for (let l = wet; l < lanes; l += 2) axRect(f, ax, L / 2, off + (l + 0.5) * p.lane, L / 2, p.lane / 2 - 3, Tele, k * 0.6, 'strip');
        }
        for (const q of shots) {
          const s = t - q.t;
          if (s < 0) continue;
          const d = -6 + p.v * s;
          if (d > L + 10) continue;
          const a = q.d ? L - d : d;
          if (ax === 0) f.bullet(a, q.c, p.r, 1, 'bullet'); else f.bullet(q.c, a, p.r, 1, 'bullet');
        }
      },
    };
  },
});
draftModule('ccleaner_rain', { ...MODULES.rain, knobs: { ...MODULES.rain.knobs, mode: 0, free: 2 } });
draft({ boss, id: 'rain_curtain', name: 'Rain: Curtain', kind: 'variant', cls: 'bands', move: { mod: 'ccleaner_rain', knobs: { ...rain(), mode: 1, r: 10, every: [1.5, 1.1], free: 2 } },
  idea: 'Не отдельные капли, а ряды крупных капель во всю ширину с просветом в две полосы; просвет сдвигается не дальше одной полосы за ряд. Стены из пуль: проход виден, по нему едешь змейкой.' });
draft({ boss, id: 'rain_wet', name: 'Rain: Wet Lanes', kind: 'variant', cls: 'small', move: { mod: 'ccleaner_rain', knobs: { ...rain(), every: [0.38, 0.22], mode: 2 } },
  idea: 'Дождь идёт только в каждой второй полосе, их показывает предупреждение; сухие полосы безопасны. Встал в сухую и жди, или пересекай мокрые между каплями.' });

// =====================================================================================================================
// Variants: Rotating Beams (beams)
// =====================================================================================================================

draft({ boss, id: 'beams_spokes', name: 'Beams: Spokes', kind: 'variant', cls: 'bands', move: { mod: 'beams', knobs: { n: { size: [3, 4, 6] }, om: [0.2, 0.34] } },
  idea: 'Больше лучей, но медленнее: колесо со спицами, едешь между спицами вместе с ним.' });

// Copy of beams. `sweep` > 0: the beams swing back and forth over that angle instead of spinning on (same top speed).
// `w2` > 0: half width at the far end, the beams flare out like fan blades.
define('ccleaner_beams', {
  make(e, p, rng, ctx) {
    const n = Math.round(p.n), a0 = rng.angle(), dir = rng.sign();
    return {
      dur: p.tele + p.live + 0.3,
      sample(t, f) {
        const b = ctx.boss(e.bi, e.t + t);
        strike(t, p.tele, p.live, 0.3, (s, k) => {
          const q = s === Tele ? 0 : s === Live ? k : p.live;
          let a: number;
          if (p.sweep) {
            const D = p.om * q, i = Math.floor(D / p.sweep), r = D - i * p.sweep;
            a = a0 + dir * (i % 2 ? p.sweep - r : r);
          } else a = a0 + dir * p.om * (q - 0.6 * (1 - Math.exp(-q / 0.6)));
          for (let i = 0; i < n; i++) f.ray(b.x, b.y, a + (i * TAU) / n, 16, 540, p.w, s, k, 'beam', p.w2 || 0);
          if (s === Tele) f.mark('swirl', { x: b.x, y: b.y, r: 34, p: k, v: dir });
        });
      },
    };
  },
});
draftModule('ccleaner_beams', { ...MODULES.beams, knobs: { ...MODULES.beams.knobs, sweep: 0, w2: 0 } });
draft({ boss, id: 'beams_pendulum', name: 'Beams: Pendulum', kind: 'variant', cls: 'bands', move: { mod: 'ccleaner_beams', knobs: { sweep: 1.1 } },
  idea: 'Лучи не крутятся по кругу, а качаются туда-обратно на 63°: можно стоять вне веера или проскочить за лучом в момент разворота.' });
draft({ boss, id: 'beams_fan', name: 'Beams: Fan Blades', kind: 'variant', cls: 'bands', move: { mod: 'ccleaner_beams', knobs: { w: 5, w2: 30 } },
  idea: 'Лучи у босса узкие, к краю расширяются до 60 px: вдали они почти секторы, так что выгодно кружить близко к боссу.' });

// =====================================================================================================================
// Variants: Front Cone (cone)
// =====================================================================================================================

draft({ boss, id: 'cone_burst', name: 'Cone: Bursts', kind: 'variant', cls: 'flash', move: { mod: 'cone', knobs: { span: 1.3, count: { size: [2, 3, 4] } } },
  idea: 'Узкий конус (75°), но несколько раз подряд в одного игрока: уходишь вбок от каждого, а не прячешься за босса.' });
draft({ boss, id: 'cone_short', name: 'Cone: Shockwave', kind: 'variant', cls: 'flash', move: { mod: 'cone', knobs: { reach: 150, span: { size: [4.6, 5.1, 5.5] } } },
  idea: 'Почти полный круг, но только на 150 px от босса, с щелью за его спиной: отгоняет от босса, мешает наматывать круги рядом.' });

// Copy of cone: `back` 1 = a second sector of the same width straight behind the boss (a bowtie). Safe: the two sides.
define('ccleaner_cone', {
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) {
      if (e.d.k[i] || t < i * p.every) continue;
      const tg = chase(h, e, h.rng), b = h.boss(e.bi, h.now);
      h.hold(e.bi, e.t + i * p.every + p.tele + p.live);
      h.patch(e, i, [tg ? Math.atan2(tg.y - b.y, tg.x - b.x) : h.rng.angle(), round1(b.x), round1(b.y)]);
    }
  },
  make(e, p) {
    const count = Math.round(p.count);
    return {
      dur: (count - 1) * p.every + p.tele + p.live + 0.15,
      sample(t, f) {
        for (let i = 0; i < count; i++) {
          const k0 = e.d.k[i];
          if (k0) strike(t - i * p.every, p.tele, p.live, 0.15, (s, k) => {
            f.sector(k0[1], k0[2], p.reach, k0[0] - p.span / 2, p.span, s, k);
            if (p.back) f.sector(k0[1], k0[2], p.reach, k0[0] + Math.PI - p.span / 2, p.span, s, k);
          });
        }
      },
    };
  },
});
draftModule('ccleaner_cone', { ...MODULES.cone, knobs: { ...MODULES.cone.knobs, back: 0 } });
draft({ boss, id: 'cone_bowtie', name: 'Cone: Bowtie', kind: 'variant', cls: 'screen', move: { mod: 'ccleaner_cone', knobs: { back: 1, span: { size: [1.2, 1.5, 1.75] } } },
  idea: 'Два конуса: на игрока и прямо за спину босса. За боссом больше не спрятаться, безопасны только бока: уходишь перпендикулярно линии на босса.' });

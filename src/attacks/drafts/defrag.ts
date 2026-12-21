// Candidate attacks of this boss: see config/drafts.ts. Nothing here is in the game.
// Disk Defragmenter: disk blocks that move, pack together and line up in order. Description: docs/drafts/defrag.md.
import { draft, draftModule } from '../../config/drafts';
import type { Atk, HostApi, Knobs, Params, Target } from '../engine';
import { define } from '../engine';
import { Fade, Live, Tele, type Frame } from '../frame';
import { H, TAU, W, ahead, axRect, clamp, clamp01, dots, pickTarget, round1, strike } from '../util';
import { wrapAngle } from '../../core/math';
import { Rng } from '../../core/rng';

const boss = 'defrag' as const;

// ==================================================================================== new attacks

/**
 * Progress Fill. The arena is a disk map of 16 x 9 cells. Columns fill one after another from one side, each column top to bottom
 * or bottom to top (a snake), up to `reach` columns. A few 2 x 2 pockets inside stay empty and are outlined from the start, the far
 * edge of the fill is a dashed line. Everything filled stays dangerous until the whole map is done, then it is gone at once.
 */
define('defrag_fill', {
  make(_e, p, rng) {
    const cols = 16, rows = 9, cw = W / cols, ch = H / rows;
    const reach = Math.round(p.reach), side = rng.int(0, 1), np = Math.round(p.pockets);
    const pockets: [number, number][] = [];
    for (let tries = 0; pockets.length < np && tries < 80; tries++) {
      const c = rng.int(1, Math.max(1, reach - 3)), r = rng.int(0, rows - 2);
      if (pockets.some(([a, b]) => Math.abs(a - c) < 3 && Math.abs(b - r) < 3)) continue;
      pockets.push([c, r]);
    }
    const hole = (c: number, r: number) => pockets.some(([a, b]) => c >= a && c <= a + 1 && r >= b && r <= b + 1);
    // When a cell starts its warning: column by column, in a snake.
    const at = (c: number, r: number) => c * p.every + ((c % 2 ? rows - 1 - r : r) * p.every) / rows;
    const end = (reach - 1) * p.every + ((rows - 1) * p.every) / rows + p.tele + p.hold;
    const X = (c: number) => (side ? W - (c + 0.5) * cw : (c + 0.5) * cw);
    const edge = side ? W - reach * cw : reach * cw;
    return {
      dur: end + 0.15,
      sample(t, f) {
        if (t > end + 0.15) return;
        const out = t > end, s0 = out ? Fade : Live, k0 = out ? (t - end) / 0.15 : 9;
        if (!out) {
          f.mark('line', { x: edge, y: 0, x2: edge, y2: H, p: 0.6 });
          for (const [a, b] of pockets) f.mark('marquee', { x: Math.min(X(a), X(a + 1)) - cw / 2 + 2, y: b * ch + 2, x2: cw * 2 - 4, y2: ch * 2 - 4, p: 1, v: 'block' });
        }
        for (let c = 0; c < reach; c++) {
          // Live cells of a column are merged into runs: fewer shapes, the same area.
          let run = -1;
          const flush = (r: number) => {
            if (run >= 0) f.rect(X(c), ((run + r) / 2) * ch, cw / 2 - 0.5, ((r - run) * ch) / 2 - 0.5, 0, s0, k0, 'tile', c % 4);
            run = -1;
          };
          for (let r = 0; r < rows; r++) {
            const s = t - at(c, r), empty = hole(c, r);
            if (!empty && s >= p.tele) { if (run < 0) run = r; continue; }
            flush(r);
            if (!empty && s >= 0 && !out) f.rect(X(c), (r + 0.5) * ch, cw / 2 - 0.5, ch / 2 - 0.5, 0, Tele, s / p.tele, 'tile', c % 4);
          }
          flush(rows);
        }
      },
    };
  },
});
draftModule('defrag_fill', {
  sizes: ['normal', 'heavy'], excl: ['bounds', 'safe'], noMirror: true, cd: 6,
  knobs: { tele: [1.0, 0.75], every: [0.62, 0.45], reach: { size: [6, 8, 11] }, pockets: { size: [3, 3, 2] }, hold: 1.2 },
});
draft({
  boss, id: 'fill', name: 'Progress Fill', kind: 'new', cls: 'screen', move: { mod: 'defrag_fill' },
  idea: 'Карта диска заполняется столбец за столбцом с одной стороны и держится до конца. Заранее видно, докуда дойдёт заливка и где внутри неё останутся пустые карманы: либо уезжаешь вперёд заливки, либо прячешься в карман.',
});

/**
 * Consolidate. Blocks lie scattered in six rows. They all slide towards one wall at the same speed and stack against it in order,
 * then hold and vanish. Their final places are outlined from the start, so the free space behind them can be planned.
 */
define('defrag_pack', {
  make(_e, p, rng) {
    const rows = 6, rh = H / rows, hh = rh / 2 - 5, side = rng.int(0, 1), n = Math.round(p.n);
    const order = rng.shuffle(Array.from({ length: rows }, (_, i) => i)), per = Array.from({ length: rows }, () => 0);
    for (let i = 0; i < n; i++) per[order[i % rows]]++;
    const blocks: { r: number; x0: number; x1: number; w: number; k: number }[] = [];
    for (let r = 0; r < rows; r++) {
      // x0: left edge at the start, x1: left edge in the stack. Measured from the wall they go to.
      let e = rng.range(40, 110), slot = 3;
      for (let j = 0; j < per[r]; j++) {
        const w = Math.round(p.iw * rng.range(0.75, 1.3));
        if (e + w > W - 4) break;
        blocks.push({ r, x0: e, x1: slot, w, k: rng.int(0, 3) });
        slot += w + 3;
        e += w + rng.range(24, 70);
      }
    }
    const arrive = Math.max(0, ...blocks.map((b) => (b.x0 - b.x1) / p.v));
    const end = p.tele + arrive + p.hold;
    const X = (left: number, w: number) => (side ? W - left - w / 2 : left + w / 2);
    return {
      dur: end + 0.15,
      sample(t, f) {
        const s = t - p.tele;
        if (t > end + 0.15) return;
        for (const b of blocks) {
          const y = (b.r + 0.5) * rh;
          if (s < 0) {
            const k = t / p.tele;
            f.rect(X(b.x0, b.w), y, b.w / 2, hh, 0, Tele, k, 'tile', b.k);
            f.mark('marquee', { x: X(b.x1, b.w) - b.w / 2 + 2, y: y - hh + 2, x2: b.w - 4, y2: hh * 2 - 4, p: k, v: 'block' });
            f.mark('flow', { x: X(b.x0, b.w) + (side ? 1 : -1) * (b.w / 2 + 12), y, x2: side ? 1 : -1, y2: 0, p: k, r: 1 });
            continue;
          }
          const left = Math.max(b.x1, b.x0 - p.v * s);
          f.rect(X(left, b.w), y, b.w / 2, hh, 0, t > end ? Fade : Live, t > end ? (t - end) / 0.15 : 9, 'block', b.k);
        }
      },
    };
  },
});
draftModule('defrag_pack', {
  sizes: ['normal', 'heavy'], excl: ['lane'], noMirror: true, cd: 5,
  knobs: { tele: [1.4, 1.0], v: [40, 56], n: { size: [5, 8, 11] }, iw: 56, hold: 1.0 },
});
draft({
  boss, id: 'pack', name: 'Consolidate', kind: 'new', cls: 'bands', move: { mod: 'defrag_pack' },
  idea: 'Разбросанные по рядам блоки едут к одной стене с одной скоростью и складываются вплотную, их конечные места видны сразу. Как Conveyor, но поток один и конечный: проезжаешь между блоками туда, откуда они уехали, и место за ними освобождается.',
});

/**
 * Interleave. A checkerboard of big cells (6 x 4) strikes one colour, then the other, and so on.
 * The answer is a rhythm: before each strike move into a cell of the other colour.
 */
define('defrag_checker', {
  make(_e, p, rng) {
    const cols = 6, rows = 4, cw = W / cols, ch = H / rows, count = Math.round(p.count);
    const first = rng.int(0, 1);
    return {
      dur: (count - 1) * p.every + p.tele + p.live + 0.15,
      sample(t, f) {
        for (let i = 0; i < count; i++) strike(t - i * p.every, p.tele, p.live, 0.15, (s, k) => {
          for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++)
            if (!((c + r + i + first) % 2)) f.rect((c + 0.5) * cw, (r + 0.5) * ch, cw / 2 - 0.5, ch / 2 - 0.5, 0, s, k, 'tile', (c + r) % 4);
        });
      },
    };
  },
});
draftModule('defrag_checker', {
  sizes: ['normal', 'heavy'], pace: 'every', excl: ['grid'], cd: 3,
  knobs: { tele: [1.3, 0.95], live: 0.3, count: { size: [2, 3, 4] }, every: [1.5, 1.05] },
});
draft({
  boss, id: 'checker', name: 'Interleave', kind: 'new', cls: 'flash', move: { mod: 'defrag_checker' },
  idea: 'Крупная шахматная доска бьёт то одним цветом, то другим. Это ритм, а не реакция: перед каждым ударом переезжаешь на клетку другого цвета; ни одна атака не требует так менять место в такт.',
});

/**
 * Cluster Hop. A big 2 x 2 block lives on a 10 x 6 grid and hops one cell at a time towards its player, only along x or y.
 * The next place is shown before each hop; while resting the block is a solid danger. Blocks are shared between the players evenly.
 */
const hcw = W / 10, hch = H / 6;
const hopKey = (j: number, i: number) => j * 64 + i;
define('defrag_hop', {
  plan(h, e, p, rng) {
    const ts = rng.shuffle(h.targets()), b = h.boss(e.bi, h.now), n = Math.round(p.n);
    e.d.tg = Array.from({ length: n }, (_, j) => (ts.length ? ts[j % ts.length].id : ''));
    for (let j = 0; j < n; j++) {
      const c = clamp(Math.round(b.x / hcw - 1) + [0, -3, 3][j % 3], 0, 8), r = clamp(Math.round(b.y / hch - 1), 0, 4);
      e.d.k[hopKey(j, 0)] = [c, r];
    }
  },
  tick(h, e, p, t) {
    const n = Math.round(p.n), hops = Math.round(p.hops);
    for (let j = 0; j < n; j++) for (let i = 1; i < hops; i++) {
      if (e.d.k[hopKey(j, i)] || t < i * p.every) continue;
      const prev = e.d.k[hopKey(j, i - 1)];
      if (!prev) break;
      const ts = h.targets(), tg = ts.find((q) => q.id === e.d.tg?.[j]) ?? (ts.length ? h.rng.pick(ts) : null);
      let [c, r] = prev;
      if (tg) {
        const dx = tg.x / hcw - 1 - c, dy = tg.y / hch - 1 - r;
        if (Math.abs(dx) * hcw >= Math.abs(dy) * hch) { if (Math.abs(dx) > 0.5) c += Math.sign(dx); }
        else if (Math.abs(dy) > 0.5) r += Math.sign(dy);
      }
      h.patch(e, hopKey(j, i), [clamp(c, 0, 8), clamp(r, 0, 4)]);
      break;
    }
  },
  make(e, p) {
    const n = Math.round(p.n), hops = Math.round(p.hops);
    const T = (i: number) => p.tele + i * p.every; // hop i lands
    const end = T(hops - 1) + 0.6, slide = 0.15;
    return {
      dur: end + 0.15,
      sample(t, f) {
        for (let j = 0; j < n; j++) for (let i = 0; i < hops; i++) {
          const c = e.d.k[hopKey(j, i)];
          if (!c || t < i * p.every) break;
          const x = (c[0] + 1) * hcw, y = (c[1] + 1) * hch;
          if (t < T(i)) { f.rect(x, y, hcw - 1, hch - 1, 0, Tele, (t - i * p.every) / p.tele, 'tile', j); continue; }
          const next = i + 1 < hops ? e.d.k[hopKey(j, i + 1)] : null;
          if (next && t >= T(i + 1)) continue; // the next hop draws the slide from here
          if (t > end + 0.15) continue;
          const pr = i > 0 ? e.d.k[hopKey(j, i - 1)] : c, u = i > 0 ? clamp01((t - T(i)) / slide) : 1;
          const px = (pr[0] + (c[0] - pr[0]) * u + 1) * hcw, py = (pr[1] + (c[1] - pr[1]) * u + 1) * hch;
          f.rect(px, py, hcw - 1, hch - 1, 0, t > end ? Fade : Live, t > end ? (t - end) / 0.15 : t - T(i), 'block', j);
        }
      },
    };
  },
});
draftModule('defrag_hop', {
  sizes: ['back', 'normal'], excl: ['chase'], noMirror: true, cd: 5,
  knobs: { tele: [0.8, 0.6], every: [1.0, 0.75], n: { size: [1, 2, 3] }, hops: 8 },
});
draft({
  boss, id: 'hop', name: 'Cluster Hop', kind: 'new', cls: 'chase', move: { mod: 'defrag_hop' },
  idea: 'Большой блок прыгает за игроком по сетке на одну клетку, только по горизонтали или вертикали, следующая клетка подсвечена заранее. Преследователь, у которого ход предсказуем как у ладьи: уходишь по диагонали, а не просто убегаешь.',
});

/**
 * Gather. Small blocks scattered over the arena fly straight to their places in one row across it and form a wall with one opening,
 * which holds for a moment. Paths and places are shown during the warning; the blocks keep their left-to-right order.
 */
define('defrag_gather', {
  make(_e, p, rng) {
    const n = Math.round(p.n), y = rng.range(H * 0.3, H * 0.7), sp = (W - p.gap) / n, hw = sp / 2 - 1, hh = p.th / 2;
    const k = rng.int(1, n - 1); // the opening comes after k blocks
    const slots = Array.from({ length: n }, (_, i) => sp * (i + 0.5) + (i >= k ? p.gap : 0));
    const starts = Array.from({ length: n }, () => {
      let sy = rng.range(14, H - 14);
      if (Math.abs(sy - y) < 40) sy = sy < y ? Math.max(14, y - 40 - rng.range(0, 40)) : Math.min(H - 14, y + 40 + rng.range(0, 40));
      return { x: rng.range(14, W - 14), y: sy };
    }).sort((a, b) => a.x - b.x);
    const ps = starts.map((s, i) => ({ ...s, tx: slots[i], d: Math.hypot(slots[i] - s.x, y - s.y), k: rng.int(0, 3) }));
    const end = p.tele + Math.max(...ps.map((q) => q.d / p.v)) + p.hold;
    const pos = (q: (typeof ps)[0], s: number): [number, number] => {
      const u = q.d > 0 ? clamp01((p.v * s) / q.d) : 1;
      return [q.x + (q.tx - q.x) * u, q.y + (y - q.y) * u];
    };
    return {
      dur: end + 0.15,
      sample(t, f) {
        if (t > end + 0.15) return;
        const s = t - p.tele;
        for (const q of ps) {
          if (s < 0) {
            const k = t / p.tele;
            f.rect(q.x, q.y, hw, hh, 0, Tele, k, 'tile', q.k);
            dots(f, 8, k, (u) => [q.x + (q.tx - q.x) * u, q.y + (y - q.y) * u]);
            f.mark('marquee', { x: q.tx - hw + 1, y: y - hh + 1, x2: hw * 2 - 2, y2: hh * 2 - 2, p: k, v: 'block' });
            continue;
          }
          const [x, yy] = pos(q, s);
          f.rect(x, yy, hw, hh, 0, t > end ? Fade : Live, t > end ? (t - end) / 0.15 : 9, 'block', q.k);
        }
      },
    };
  },
});
draftModule('defrag_gather', {
  sizes: ['back', 'normal'], excl: ['lane'], cd: 4,
  knobs: { tele: [1.3, 1.0], v: [38, 54], n: { size: [8, 12, 16] }, gap: 64, th: 20, hold: 1.0 },
});
draft({
  boss, id: 'gather', name: 'Gather', kind: 'new', cls: 'small', move: { mod: 'defrag_gather' },
  idea: 'Мелкие блоки со всей арены летят по прямой каждый на своё место в одну линию поперёк арены и собираются в стену с одним проходом. Хаос, который на глазах становится порядком: пути и места видны заранее, и линию лучше пересечь, пока она не собралась.',
});

// ---- Laps around a thing on the arena, for Bad Sectors and Locked File: counted by the host like a lap around the scraps of a fallen
// friend (Host.updateClouds): either way, anywhere between `r` and `R` from the centre, turning back takes nothing away, leaving starts over.
interface Lap { at: number; lo: number; hi: number; last: number | null }
const LAPS = new WeakMap<Atk, Map<number, Map<string, Lap>>>();
/** Best progress of anybody around thing `i` of the attack, 1 = a full lap. */
function lapAround(e: Atk, i: number, ts: Target[], x: number, y: number, r: number, R: number): number {
  let all = LAPS.get(e);
  if (!all) LAPS.set(e, (all = new Map()));
  let st = all.get(i);
  if (!st) all.set(i, (st = new Map()));
  let best = 0;
  for (const q of ts) {
    const dx = q.x - x, dy = q.y - y, d = Math.hypot(dx, dy);
    if (d >= R || d <= r) { st.delete(q.id); continue; }
    const a = Math.atan2(dy, dx);
    let o = st.get(q.id);
    if (!o) st.set(q.id, (o = { at: 0, lo: 0, hi: 0, last: null }));
    if (o.last !== null) o.at += clamp(wrapAngle(a - o.last), -0.6, 0.6);
    o.last = a;
    o.lo = Math.min(o.lo, o.at); o.hi = Math.max(o.hi, o.at);
    best = Math.max(best, (o.at - o.lo) / TAU, (o.hi - o.at) / TAU);
  }
  return best;
}
/** The host publishes the progress in eighths (key 100 + i), so every player sees how much of the lap is left. */
function showLap(h: HostApi, e: Atk, i: number, prog: number) {
  const q = Math.floor(Math.min(1, prog) * 8) / 8;
  if ((e.d.k[100 + i]?.[0] ?? 0) !== q) h.patch(e, 100 + i, [q]);
}
/** The area of the lap: a dotted circle, the part already driven brighter. */
function lapRing(f: Frame, e: Atk, i: number, x: number, y: number, R: number, k: number) {
  const n = 28, done = Math.round((e.d.k[100 + i]?.[0] ?? 0) * n), a: number[] = [], b: number[] = [];
  for (let j = 0; j < n; j++) (j < done ? a : b).push(x + Math.cos(-Math.PI / 2 + (j * TAU) / n) * R, y + Math.sin(-Math.PI / 2 + (j * TAU) / n) * R);
  if (b.length) f.mark('dots', { pts: b, p: 0.35 * k });
  if (a.length) f.mark('dots', { pts: a, p: 1 });
}

/**
 * Bad Sectors. `n` traps with a deadly core appear away from everybody and never go away by themselves: a full lap around a trap,
 * anywhere within `ring` px of it, deletes it (key 1 + i: the moment). For the director it is gone `stays` seconds after its warning.
 */
define('defrag_traps', {
  plan(h, e, p, rng) {
    const pts: number[] = [], b = h.boss(e.bi, h.now), ts = h.targets(), m = p.core + 40;
    for (let i = 0; i < Math.round(p.n); i++) {
      let best = [W / 2, H / 2], bs = -1;
      for (let q = 0; q < 20; q++) {
        const x = rng.range(m, W - m), y = rng.range(m, H - m);
        let d = Math.hypot(x - b.x, y - b.y) * 0.7;
        for (const g of ts) d = Math.min(d, Math.hypot(x - g.x, y - g.y));
        for (let z = 0; z < pts.length; z += 2) d = Math.min(d, Math.hypot(x - pts[z], y - pts[z + 1]) * 0.5);
        if (d > bs) { bs = d; best = [x, y]; }
      }
      pts.push(round1(best[0]), round1(best[1]));
    }
    e.d.k[0] = pts;
  },
  tick(h, e, p, t) {
    if (t < p.tele) return;
    const pts = e.d.k[0] || [];
    for (let i = 0; i < pts.length / 2; i++) {
      if (e.d.k[1 + i]) continue;
      const prog = lapAround(e, i, h.targets(), pts[i * 2], pts[i * 2 + 1], p.core, p.ring);
      if (prog >= 1) h.patch(e, 1 + i, [Math.round(t * 1000) / 1000]);
      else showLap(h, e, i, prog);
    }
  },
  make(e, p) {
    const pts = e.d.k[0] || [], n = pts.length / 2;
    return {
      // Until the last trap is deleted it stays.
      get dur() {
        let end = 0;
        for (let i = 0; i < n; i++) { const c = e.d.k[1 + i]; if (!c) return Infinity; end = Math.max(end, c[0]); }
        return end + 0.3;
      },
      sample(t, f) {
        for (let i = 0; i < n; i++) {
          const x = pts[i * 2], y = pts[i * 2 + 1], gone = e.d.k[1 + i]?.[0];
          if (gone !== undefined && t > gone + 0.3) continue;
          if (gone !== undefined && t > gone) { f.circle(x, y, p.core, Fade, (t - gone) / 0.3, 'core'); continue; }
          f.circle(x, y, p.core, t < p.tele ? Tele : Live, t < p.tele ? t / p.tele : 9, 'core');
          lapRing(f, e, i, x, y, p.ring, clamp01(t / p.tele));
        }
      },
    };
  },
});
draftModule('defrag_traps', {
  sizes: ['normal', 'heavy'], stays: 5, noMirror: true, noBorrow: true, cd: 6,
  knobs: { tele: [1.4, 1.0], n: { size: [1, 2, 3] }, core: { size: [13, 15, 17] }, ring: 70 },
});
draft({
  boss, id: 'traps', name: 'Bad Sectors', kind: 'new', cls: 'flash', move: { mod: 'defrag_traps' },
  idea: 'Появляются битые сектора со смертельным ядром и сами не пропадают никогда: сектор стирается, только если объехать его полным кругом, как павшего товарища. Пока их не убрали, арена всё теснее. Бюджет держат около 5 секунд, дальше это просто часть карты.',
});

/**
 * Locked File. Only with company: a random player is locked in a round cage `rc` px across that wanders slowly like the boss (`v`,
 * `rest`). Somebody else drives a full lap around it, within `ring` px of its centre, and it opens (key 1: the moment). It opens by itself
 * when the one inside is gone. Alone, nobody can open it: then it does not come.
 */
const CAGE = new WeakMap<Atk, number[]>();
/** Where the cage stands: steps to random points and rests, from where the player was. The same on every client and on the host. */
function cagePath(e: Atk, p: Params): number[] {
  let path = CAGE.get(e);
  if (path) return path;
  const rng = new Rng(e.seed + 1), m = p.rc + 35, k = e.d.k[0] || [W / 2, H / 2];
  let x = clamp(k[0], m, W - m), y = clamp(k[1], m, H - m), t = p.tele;
  path = [0, x, y, t, x, y];
  while (t < 600) {
    const nx = rng.range(m, W - m), ny = rng.range(m, H - m), d = Math.hypot(nx - x, ny - y);
    const go = Math.min(d, 60) / Math.max(1, d), tx = x + (nx - x) * go, ty = y + (ny - y) * go;
    t += Math.hypot(tx - x, ty - y) / p.v; path.push(t, tx, ty);
    t += rng.range(p.rest * 0.5, p.rest * 1.5); path.push(t, tx, ty);
    x = tx; y = ty;
  }
  CAGE.set(e, path);
  return path;
}
function cageAt(path: number[], t: number): [number, number] {
  for (let i = 3; i < path.length; i += 3) {
    if (t <= path[i]) { const u = clamp01((t - path[i - 3]) / Math.max(0.001, path[i] - path[i - 3])); return [path[i - 2] + (path[i + 1] - path[i - 2]) * u, path[i - 1] + (path[i + 2] - path[i - 1]) * u]; }
  }
  return [path[path.length - 2], path[path.length - 1]];
}
define('defrag_cage', {
  plan(h, e, _p, rng) {
    const ts = h.targets();
    if (ts.length < 2) { e.d.tg = []; return; }
    const q = rng.pick(ts);
    e.d.tg = [q.id];
    e.d.k[0] = [round1(q.x), round1(q.y)];
  },
  tick(h, e, p, t) {
    const id = e.d.tg?.[0];
    if (!id || e.d.k[1] || t < p.tele) return;
    const ts = h.targets(), [x, y] = cageAt(cagePath(e, p), t);
    if (!ts.some((q) => q.id === id)) { h.patch(e, 1, [Math.round(t * 1000) / 1000]); return; }
    const prog = lapAround(e, 0, ts.filter((q) => q.id !== id), x, y, p.rc + 6, p.ring);
    if (prog >= 1) h.patch(e, 1, [Math.round(t * 1000) / 1000]);
    else showLap(h, e, 0, prog);
  },
  make(e, p) {
    return {
      get dur() { return !e.d.tg?.length ? 0.1 : e.d.k[1] ? e.d.k[1][0] + 0.4 : Infinity; },
      sample(t, f) {
        const id = e.d.tg?.[0];
        if (!id) return;
        const [x, y] = cageAt(cagePath(e, p), t), open = e.d.k[1]?.[0];
        if (open !== undefined && t > open) { f.arc(x, y, p.rc, p.w, 0, TAU, Fade, (t - open) / 0.4); return; }
        f.arc(x, y, p.rc, p.w, 0, TAU, t < p.tele ? Tele : Live, t < p.tele ? t / p.tele : 9);
        if (t < p.tele) f.mark('reticle', { x, y, r: p.rc + 6, p: t / p.tele, pid: id });
        lapRing(f, e, 0, x, y, p.ring, clamp01(t / p.tele));
      },
    };
  },
});
draftModule('defrag_cage', {
  sizes: ['normal'], stays: 5, excl: ['chase'], noMirror: true, noBorrow: true, cd: 8,
  knobs: { tele: [1.6, 1.2], rc: 50, w: 3, ring: 105, v: 14, rest: 1 },
});
draft({
  boss, id: 'cage', name: 'Locked File', kind: 'new', cls: 'chase', move: { mod: 'defrag_cage' },
  idea: 'Только не в соло: случайного игрока запирает круглая клетка и медленно бродит по арене, как босс. Выпускает его только товарищ, объехав клетку полным кругом; пока не объехал, запертый крутится внутри. Атака про команду: спасать живого, а не павшего.',
});

// ==================================================================================== variants
// Knob-only variants use the existing module. Copies below change one thing each and keep the defaults of the original.

/** Rearrange, copied: `cols` x `rows` grid, order 1 = the tiles land as one connected run (a snake through the grid), seq = seconds between tiles. */
define('defrag_rearr', {
  make(_e, p, rng) {
    const cols = Math.round(p.cols), rows = Math.round(p.rows), cells = cols * rows, cw = W / cols, ch = H / rows;
    const n = Math.min(Math.round(p.n), cells), count = Math.round(p.count);
    const pick = () => {
      if (!p.order) return rng.shuffle(Array.from({ length: cells }, (_, i) => i)).slice(0, n);
      const s = rng.int(0, cells - n);
      return Array.from({ length: n }, (_, i) => s + i);
    };
    const waves: { a: number[]; b: number[]; v: number[] }[] = [];
    let from = pick();
    for (let i = 0; i < count; i++) {
      const to = pick();
      waves.push({ a: from, b: to, v: to.map(() => rng.int(0, 3)) });
      from = to;
    }
    // Cells are numbered as a snake, so a run of numbers is a connected piece.
    const col = (i: number) => { const r = Math.floor(i / cols); return r % 2 ? cols - 1 - (i % cols) : i % cols; };
    const cx = (i: number) => (col(i) + 0.5) * cw, cy = (i: number) => (Math.floor(i / cols) + 0.5) * ch;
    return {
      dur: (count - 1) * p.every + (n - 1) * p.seq + p.tele + p.live + 0.15,
      sample(t, f) {
        waves.forEach((w, i) => {
          for (let j = 0; j < n; j++) strike(t - i * p.every - j * p.seq, p.tele, p.live, 0.15, (s, k) => {
            const bx = cx(w.b[j]), by = cy(w.b[j]);
            f.rect(bx, by, cw / 2 - 1, ch / 2 - 1, 0, s, k, 'tile', w.v[j]);
            if (s === Tele) {
              const u = clamp01(k / 0.55), ux = clamp01(u * 2), uy = clamp01(u * 2 - 1);
              const ax = cx(w.a[j]), ay = cy(w.a[j]);
              f.mark('marquee', { x: ax + (bx - ax) * ux - cw / 2 + 4, y: ay + (by - ay) * uy - ch / 2 + 4, x2: cw - 8, y2: ch - 8, p: k, v: 'block' });
            }
          });
        });
      },
    };
  },
});
draftModule('defrag_rearr', {
  sizes: ['normal', 'heavy'], pace: 'every', excl: ['grid'], noBorrow: true,
  knobs: { tele: [1.5, 1.0], live: 0.28, n: { size: [8, 10, 13] }, count: { size: [1, 2, 3] }, every: [1.6, 1.1], cols: 8, rows: 6, order: 0, seq: 0 },
});

/** Compression, copied and turned inside out: the pieces appear on a ring around the landing spot and fly in; where they meet, the middle strikes. */
define('defrag_implode', {
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) {
      if (e.d.k[i] || t < i * p.every) continue;
      const tg = pickTarget(h, h.rng), b = h.boss(e.bi, h.now);
      const to = tg ? ahead(tg, 0.5) : [h.rng.range(40, W - 40), h.rng.range(40, H - 40)];
      const x = clamp(to[0] + h.rng.range(-30, 30), 24, W - 24), y = clamp(to[1] + h.rng.range(-30, 30), 24, H - 24);
      h.patch(e, i, [round1(b.x), round1(b.y), round1(x), round1(y)]);
    }
  },
  make(e, p, rng) {
    const count = Math.round(p.count), n = Math.round(p.n), flyT = p.dist / p.v;
    const a0 = Array.from({ length: count }, () => rng.angle());
    return {
      dur: (count - 1) * p.every + p.fly + p.tele + flyT + p.live + 0.15,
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
          const q = s - p.fly;
          strike(q, p.tele + flyT, p.live, 0.15, (st, z) => f.circle(k[2], k[3], p.burst, st, z, 'zone'));
          for (let j = 0; j < n; j++) {
            const g = a0[i] + (j * TAU) / n, c = Math.cos(g), sn = Math.sin(g);
            if (q < p.tele) {
              f.circle(k[2] + c * p.dist, k[3] + sn * p.dist, p.r, Tele, q / p.tele, 'frag');
              continue;
            }
            const d = p.dist - p.v * (q - p.tele);
            if (d < p.burst * 0.6) continue;
            f.bullet(k[2] + c * d, k[3] + sn * d, p.r, 1, 'frag');
          }
        }
      },
    };
  },
});
draftModule('defrag_implode', {
  pace: 'every', noBorrow: true,
  knobs: { tele: [0.85, 0.6], fly: 0.6, count: { size: [2, 3, 4] }, every: [0.95, 0.55], n: { size: [6, 7, 8] }, dist: 70, v: [55, 80], r: { size: [4, 4.5, 5] }, burst: { size: [16, 19, 22] }, live: 0.2 },
});

/**
 * Moving Blocks, copied: dirs 0 = rows alternate (the original), 1 = all rows one way, 2 = each row a random way.
 * step > 0 = stop and go: every `step` seconds a row moves for 60 % of the time and stands for the rest, at the same average speed; it pushes only while it moves.
 */
define('defrag_belts', {
  make(_e, p, rng) {
    const ax = p.axis < 0 ? rng.int(0, 1) : p.axis;
    const L = ax === 0 ? W : H, len = ax === 0 ? H : W;
    const rows = Math.round(p.rows * (ax === 0 ? 1 : 1.5)), rh = len / rows, d0 = rng.sign();
    const m = 0.6, c = p.step;
    const run = (v: number, s: number) => { if (!c) return v * s; const n = Math.floor(s / c); return v * c * (n + clamp01((s - n * c) / (m * c))); };
    const when = (v: number, D: number) => { if (!c) return D / v; const n = Math.floor(D / (v * c)); return n * c + ((D - n * v * c) / (v * c)) * m * c; };
    const moving = (s: number) => !c || s - Math.floor(s / c) * c < m * c;
    const belts = Array.from({ length: rows }, (_, i) => {
      const v = p.v * rng.range(0.82, 1.18), items: { at: number; w: number; k: number }[] = [];
      if (!(p.push > 0 && i % 2 === 1)) for (let at = rng.range(0, p.gap * 0.6); at < p.live * v;) {
        const w = Math.round(p.iw * rng.range(1 - p.vary, 1 + p.vary));
        items.push({ at, w, k: rng.int(0, 5) });
        at += w + p.gap * rng.range(0.85, 1.25);
      }
      const d = p.dirs === 1 ? d0 : p.dirs === 2 ? rng.sign() : d0 * (i % 2 ? -1 : 1);
      return { c: (i + 0.5) * rh, d, v, items };
    });
    const hc = Math.round(Math.min(rh / 2 - 8, 17));
    const last = Math.max(p.live, ...belts.map((b) => { const q = b.items[b.items.length - 1]; return q ? when(b.v, L + q.at + q.w) : 0; }));
    const flow = (f: Frame, along: number, b: (typeof belts)[0], k: number, r: number) =>
      f.mark('flow', ax === 0 ? { x: along, y: b.c, x2: b.d, y2: 0, p: k, r } : { x: b.c, y: along, x2: 0, y2: b.d, p: k, r });
    return {
      dur: p.tele + last,
      sample(t, f) {
        const s = t - p.tele, n = ax === 0 ? 5 : 3;
        for (const b of belts) {
          if (s < 0) {
            const k = t / p.tele;
            for (let i = 0; i < n; i++) flow(f, (L * (i + 0.5)) / n, b, k, p.push ? 2 : 1);
            if (b.items.length) axRect(f, ax, b.d > 0 ? 3 : L - 3, b.c, 3, hc, Tele, k, 'strip');
            continue;
          }
          if (p.push && s < p.live && moving(s)) {
            const g = b.d * p.push * clamp01(s / 0.5);
            if (ax === 0) f.strip(W / 2, b.c, W / 2, rh / 2, g, 0); else f.strip(b.c, H / 2, rh / 2, H / 2, 0, g);
            for (let i = 0; i < n; i++) flow(f, (((L * (i + 0.5)) / n + b.d * s * p.push) % L + L) % L, b, 0.5, 2);
          }
          const D = run(b.v, s);
          for (const q of b.items) {
            const d = D - q.at - q.w / 2;
            if (d < -q.w / 2 || d > L + q.w / 2) continue;
            axRect(f, ax, b.d > 0 ? d : L - d, b.c, q.w / 2, hc, Live, 9, p.st, q.k);
          }
        }
      },
    };
  },
});
draftModule('defrag_belts', {
  excl: ['lane', 'force'], noMirror: true, noBorrow: true, cd: 6,
  knobs: { tele: [1.4, 1], rows: { size: [2, 3, 4] }, v: [26, 46], push: 0, iw: { size: [47, 55, 63] }, gap: { size: [96, 88, 80] }, vary: 0.3, live: { size: [7, 9, 11] }, axis: -1, st: 'popup', dirs: 0, step: 0 },
});

/**
 * Comb, copied, with the strip pitch by size (`pitch`, as in the shared module) as the author asked, and what else can change:
 * axis -1 random, 0 upright strips, 1 lying, 2 = the axis turns with every strike (a grid in time);
 * shift = how far the next strike moves the strips, in pitches (0.5: onto the old corridors, 0: the same place);
 * scroll = px/s the strips travel while live (as in the original), flip 1 = every next strike scrolls the other way; fat = every fat-th strip is twice as wide.
 */
define('defrag_comb', {
  make(_e, p, rng) {
    const count = Math.round(p.count), ax0 = p.axis === 0 || p.axis === 1 ? p.axis : rng.int(0, 1);
    const P = p.pitch, o0 = rng.range(0, P), dir = rng.sign(), fat = Math.round(p.fat);
    return {
      dur: p.tele + (count - 1) * p.every + p.live + 0.15,
      sample(t, f) {
        for (let i = 0; i < count; i++) {
          const ax = p.axis === 2 ? (ax0 + i) % 2 : ax0, L = ax === 0 ? W : H, len = ax === 0 ? H : W;
          const d = p.flip && i % 2 ? -dir : dir;
          strike(t - i * p.every, p.tele, p.live, 0.15, (s, k) => {
            const sc = s === Live ? d * p.scroll * k : s === Fade ? d * p.scroll * p.live : 0;
            const base = o0 + i * P * p.shift + sc;
            // Strips keep their index while they scroll, so a fat one stays fat.
            for (let m = Math.floor((-P - base) / P); base + m * P < L + P; m++) {
              const w = fat && ((m % fat) + fat) % fat === 0 ? p.strip * 2 : p.strip;
              axRect(f, ax, base + m * P, len / 2, w / 2, len / 2, s, k, 'strip');
            }
          });
        }
      },
    };
  },
});
draftModule('defrag_comb', {
  pace: 'every', excl: ['lane', 'grid'], noBorrow: true,
  // The pitch: heavy is today's comb of this boss (50 + 28), normal 1.5 times sparser, back 2 times; strips 5 % thinner.
  knobs: { tele: [1.6, 1.1], live: 0.39, pitch: { size: [156, 117, 78] }, strip: 26, count: 2, every: [1.6, 1.0], scroll: 0, axis: -1, shift: 0.5, flip: 0, fat: 0 },
});

const v = (id: string, name: string, cls: 'screen' | 'bands' | 'small' | 'flash' | 'chase' | 'force', mod: string, knobs: Knobs, idea: string) =>
  draft({ boss, id, name, kind: 'variant', cls, idea, move: { mod, knobs } });

// ---- Rearrange (tiles)
v('rearr_write', 'Rearrange: Writing', 'bands', 'defrag_rearr', { order: 1, seq: 0.12, n: { size: [10, 14, 18] } },
  'Тот же сплошной кусок, но клетки бьют по очереди, как будто файл пишется на диск: по полю ползёт змейка-полоса, и видно, куда она поползёт.');

// ---- Compression (zip): this boss casts 2 / 3 / 4 shells
v('zip_fat', 'Compression: Fat Pieces', 'small', 'zip', { count: { size: [2, 3, 4] }, depth: 1, n: 3, r: { size: [7, 8, 9] } },
  'Как с дождём из пуль: осколки вдвое крупнее, а их втрое меньше. Три толстых куска треугольником, между ними широкие окна.');
v('implode', 'Compression: Implode', 'small', 'defrag_implode', {},
  'Сжатие буквально: осколки появляются кольцом вокруг места посадки и летят внутрь, где сходятся, бьёт центр. Надо выехать из кольца между осколками, а не убегать от взрыва.');

// ---- Moving Blocks (belts with push)
const MB: Knobs = { push: [26, 44], rows: { size: [3, 4, 5] }, iw: { size: [35, 40, 46] }, gap: { size: [98, 90, 82] }, axis: 0, st: 'block' };
v('mb_steps', 'Moving Blocks: Stop and Go', 'bands', 'defrag_belts', { ...MB, step: 1.6 },
  'Блоки двигаются рывками, как при дефрагментации: едут, стоят, снова едут. В паузу окно стоит на месте и в него удобно нырнуть, сносит только во время рывка.');

// ---- Comb, through the copy: the pitch is by size, two strikes
v('comb_cross', 'Comb: Cross', 'bands', 'defrag_comb', { axis: 2 },
  'Первый удар стоячими полосами, второй лежачими: вместе они рисуют сетку во времени, безопасны только клетки между обоими.');
v('comb_sway', 'Comb: Sway', 'bands', 'defrag_comb', { scroll: 60, flip: 1, live: 0.46 },
  'Полосы во время удара едут, и каждый следующий удар в другую сторону: в коридоре надо ехать вместе с ним.');
v('comb_fat', 'Comb: Uneven', 'bands', 'defrag_comb', { fat: 3 },
  'Каждая третья полоса вдвое толще: коридоры разной ширины, рисунок перестаёт быть зеброй, ищешь, где шире.');

// ---- Bouncers (this boss: blocks)
v('bounce_plain', 'Bouncers: Plain', 'small', 'bounce', { st: 'block', fire: 0 },
  'Просто отскакивают, без выстрелов. Сейчас общий модуль выбирает это случайно; фон для наслоения.');

// ---- Returned after the test limit was raised: the rest of the splits
v('tiles_one', 'Rearrange: One Big Shuffle', 'flash', 'tiles', { n: { size: [10, 18, 24] }, count: 1, tele: [1.9, 1.4] },
  'Одна перестановка вместо серии, но сразу треть-половина поля и предупреждение длиннее. Не реакция, а чтение карты: найти свободную клетку среди многих.');
v('tiles_drip', 'Rearrange: Drip', 'flash', 'tiles', { n: { size: [3, 4, 5] }, count: { size: [3, 5, 7] }, every: [0.75, 0.5] },
  'Наоборот: по три-пять клеток, но часто. Поле почти всё время свободно, а опасность всё время где-то рядом.');
v('rearr_sorted', 'Rearrange: Sorted', 'flash', 'defrag_rearr', { order: 1 },
  'Блоки встают не россыпью, а одним сплошным куском подряд, змейкой по сетке, как дефрагментированный файл. Крупная фигура, которую объезжаешь целиком.');
v('rearr_big', 'Rearrange: Big Clusters', 'flash', 'defrag_rearr', { cols: 4, rows: 3, n: { size: [3, 4, 5] } },
  'Сетка 4 на 3 вместо 8 на 6: клеток мало, каждая огромная. Крупно и медленно, выбор из немногих укрытий.');
v('zip_one', 'Compression: Single', 'small', 'zip', { count: { size: [2, 3, 4] }, depth: 1 },
  'Только один взрыв, без второго круга: сейчас это выпадает случайно в трети случаев.');
v('zip_chain', 'Compression: Chain', 'small', 'zip', { count: { size: [2, 3, 4] }, depth: 2 },
  'Всегда два круга: осколки сами становятся архивами. Отдельно, чтобы оценить отдельно от одиночного.');
v('mb_up', 'Moving Blocks: Upright', 'bands', 'belts', { ...MB, axis: 1 },
  'Ленты вертикальные: сносит вверх и вниз, а проезжать надо поперёк, по длинной стороне арены.');
v('mb_trains', 'Moving Blocks: Trains', 'bands', 'belts', { ...MB, iw: { size: [80, 95, 110] }, gap: { size: [150, 140, 130] }, vary: 0.15 },
  'Длинные составы с длинными окнами: блоков меньше, но каждый надо пропустить целиком. Окно видно издалека, и его надо дождаться.');
v('mb_oneway', 'Moving Blocks: One Way', 'force', 'defrag_belts', { ...MB, dirs: 1 },
  'Все ленты в одну сторону: вместо качелей туда-сюда арена целиком течёт к одной стене, у неё становится тесно.');
v('mb_random', 'Moving Blocks: Random Ways', 'bands', 'defrag_belts', { ...MB, dirs: 2 },
  'Каждая лента в случайную сторону: соседние иногда идут вместе, и рисунок приходится читать, а не угадывать по чередованию.');
v('comb_upright', 'Comb: Upright', 'bands', 'defrag_comb', { axis: 0 },
  'Только стоячие полосы: коридоры короткие по ширине арены, переезжать между ними надо вбок.');
v('comb_lying', 'Comb: Lying', 'bands', 'defrag_comb', { axis: 1 },
  'Только лежачие полосы: коридоры длинные, по ним удобно ехать, но переезд вверх-вниз короткий и точный.');
v('comb_same', 'Comb: Same Place', 'bands', 'defrag_comb', { shift: 0 },
  'Второй удар в то же место: остался в коридоре, переждал оба. Лёгкая версия для наслоения.');
v('bounce_tail', 'Bouncers: Tails', 'small', 'bounce', { st: 'block', fire: 0, tail: { size: [4, 6, 7] } },
  'Без выстрелов, но с хвостом: каждый блок прочерчивает за собой опасную полосу, по диагоналям арены движутся отрезки.');
v('bounce_big', 'Bouncers: Big and Slow', 'small', 'bounce', { st: 'block', fire: 0, r: { size: [16, 19, 22] }, v: [30, 46] },
  'Блоки почти вдвое крупнее и медленнее. Не уворот от мелочи, а объезд тяжёлых предметов, траектория которых видна за секунду.');
v('bounce_rare', 'Bouncers: Rare Heavy Cross', 'small', 'bounce', { st: 'block', fire: 3.4, w: { size: [10, 12, 14] } },
  'Останавливаются реже, но крест толще. Больше времени между залпами, чтобы отъехать с линий блока.');

// Candidate attacks of this boss: see config/drafts.ts. Nothing here is in the game.
import { define } from '../engine';
import { Fade, Live, Tele, type Frame } from '../frame';
import { H, TAU, W, chase, clamp, clamp01, everyone, farCorner, round1, slot, strike } from '../util';
import { TOKEN } from '../modules/special';
import { wrapAngle } from '../../core/math';
import { MODULES, UNIQUE_MODULES } from '../../config/modules';
import { draft, draftModule } from '../../config/drafts';

const boss = 'claude' as const;
const TEXT = ['Certainly!', 'Great', 'question!', 'Let', 'me', 'think', 'step', 'by', 'step.', "You're", 'absolutely', 'right!', 'Actually,', 'wait.',
  'Here', 'is', 'a', 'detailed', 'answer:', 'In', 'summary,', 'I', 'hope', 'this', 'helps!', 'delete', 'the', 'virus', 'context', 'tokens'];
const wordW = (w: string) => w.length * TOKEN.ch + TOKEN.pad * 2;

// =====================================================================================================================
// New attacks
// =====================================================================================================================

/**
 * Scroll. The whole arena carries cars up, together with rows of words; the top edge is a drain band.
 * Relative to the page the words stand still, so the maze is static: drive down the page through the spaces.
 */
define('claude_scroll', {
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
draftModule('claude_scroll', {
  sizes: ['normal', 'heavy'], excl: ['force', 'lane', 'bounds'], noMirror: true, cd: 6,
  knobs: { tele: [1.5, 1.1], v: [26, 36], live: 7.5, row: { size: [80, 70, 58] }, gap: { size: [70, 64, 54] }, edge: 24 },
});
draft({
  boss, id: 'scroll', name: 'Scroll', kind: 'new', cls: 'force', move: { mod: 'claude_scroll' },
  idea: 'Вся арена вместе со строками слов едет вверх, верхний край жжёт. Относительно страницы слова стоят, так что это неподвижный лабиринт: нужно ехать вниз по тексту через пробелы. Ни одна атака не двигает весь экран разом.',
});

/**
 * Recall. Every player's own path of the last `rec` seconds is locked and strikes a moment later.
 * Straight driving is safe; circling the boss for laps runs into your own past.
 */
const PTS = 13;
define('claude_recall', {
  plan(h, e, _p, rng) { everyone(h, e, rng); },
  tick(h, e, p, t) {
    const tg = e.d.tg || [];
    for (let i = 0; i < Math.round(p.count); i++) tg.forEach((id, j) => {
      const sl = slot(i, j), t0 = i * p.every + j * p.stagger;
      if (e.d.k[sl] || t < t0) return;
      const q = h.targets().find((z) => z.id === id);
      if (!q) return;
      const buf = (e.d.k[-100 - sl] ??= []); // host-local, not broadcast
      while (buf.length < PTS * 2 && t >= t0 + ((buf.length / 2) * p.rec) / (PTS - 1)) buf.push(round1(q.x), round1(q.y));
      if (buf.length === PTS * 2) h.patch(e, sl, buf.slice());
    });
  },
  make(e, p, _rng, ctx) {
    const count = Math.round(p.count), tg = e.d.tg || [];
    return {
      dur: (count - 1) * p.every + Math.max(0, tg.length - 1) * p.stagger + p.rec + p.tele + p.live + 0.15,
      sample(t, f) {
        for (let i = 0; i < count; i++) for (let j = 0; j < tg.length; j++) {
          const s0 = t - i * p.every - j * p.stagger, v = e.d.k[slot(i, j)];
          if (s0 < 0) continue;
          if (!v) {
            const q = ctx.player(tg[j]);
            if (q && s0 < p.rec + 0.3) f.mark('reticle', { x: q.x, y: q.y, r: 14, p: clamp01(s0 / p.rec), pid: tg[j] });
            continue;
          }
          strike(s0 - p.rec, p.tele, p.live, 0.15, (s, k) => {
            for (let m = 0; m < PTS; m++) {
              f.circle(v[m * 2], v[m * 2 + 1], p.w, s, k, 'trail');
              if (m) f.beam(v[m * 2 - 2], v[m * 2 - 1], v[m * 2], v[m * 2 + 1], p.w, s, k, 'trail');
            }
          });
        }
      },
    };
  },
});
draftModule('claude_recall', {
  sizes: ['back', 'normal'], pace: 'every', noMirror: true,
  knobs: { rec: 2.4, tele: [1.0, 0.75], live: 0.3, w: 14, count: { size: [1, 2, 3] }, every: [1.9, 1.4], stagger: 0.33 },
});
draft({
  boss, id: 'recall', name: 'Recall', kind: 'new', cls: 'chase', move: { mod: 'claude_recall' },
  idea: 'Твой собственный путь за последние 2,4 с подсвечивается и бьёт через секунду. Прямая езда безопасна, а круги вокруг босса упираются в свой же след: единственная атака, которая наказывает повторение маршрута.',
});

/**
 * Long Answer. Lines of words are typed across the arena top to bottom; only the last `keep` lines are on the screen.
 * Rows touch, so a line is crossed only through a space between words.
 */
define('claude_answer', {
  make(_e, p, rng) {
    const n = 6, rh = H / n, hh = rh / 2 - 6, keep = Math.round(p.keep), line = W / p.v + 0.15;
    const rows = Array.from({ length: n }, () => {
      const words: { x: number; w: number; t: string }[] = [];
      for (let x = rng.range(4, 30); ;) {
        const t = rng.pick(TEXT), w = wordW(t);
        if (x + w > W - 4) break;
        words.push({ x, w, t });
        x += w + p.gap * rng.range(1, 1.5);
      }
      return words;
    });
    return {
      dur: (n - 1 + keep) * line + 0.15,
      sample(t, f) {
        rows.forEach((words, i) => {
          const t0 = i * line, t1 = (i + keep) * line, y = (i + 0.5) * rh;
          if (t < t0 || t > t1 + 0.15) return;
          if (t < t0 + W / p.v) f.mark('flow', { x: (t - t0) * p.v, y, x2: 1, y2: 0, p: 1, r: 2 });
          for (const q of words) {
            const a = t0 + q.x / p.v;
            if (t < a) continue;
            const s = t >= t1 ? Fade : t < a + p.tele ? Tele : Live;
            f.rect(q.x + q.w / 2, y, q.w / 2, hh, 0, s, s === Fade ? (t - t1) / 0.15 : s === Tele ? (t - a) / p.tele : t - a - p.tele, 'word', q.t);
          }
        });
      },
    };
  },
});
draftModule('claude_answer', {
  sizes: ['normal', 'heavy'], excl: ['lane', 'grid'], noMirror: true,
  knobs: { tele: [0.7, 0.5], v: [260, 340], keep: { size: [2, 3, 4] }, gap: 40 },
});
draft({
  boss, id: 'answer', name: 'Long Answer', kind: 'new', cls: 'bands',
  move: { mod: 'claude_answer' },
  idea: 'Ответ печатается строками сверху вниз, на экране живут только последние 2/3/4 строки. Строки вплотную, пересечь их можно только через пробелы: лабиринт растёт у тебя на глазах, и надо уйти вверх, туда, где текст уже «прокрутился».',
});

/**
 * Streaming Reply. A hose of letters from the boss, word by word, that turns after one player with a lag.
 * Words are chains of touching beads; the spaces between words are where you cross.
 */
const letters = (seed: number, i: number) => 2 + ((seed + i * 5) % 4);
const hoseAt = (seed: number, p: any, i: number) => {
  let o = 0;
  for (let k = 0; k < i; k++) o += (letters(seed, k) - 1) * p.pitch + p.space;
  return p.tele + o / p.v;
};
define('claude_hose', {
  plan(h, e, _p, rng) { chase(h, e, rng); },
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.n); i++) {
      if (e.d.k[i]) continue;
      const ti = hoseAt(e.seed, p, i);
      if (t < ti) return;
      const tg = chase(h, e, h.rng), b = h.boss(e.bi, h.now), prev = i ? e.d.k[i - 1]?.[0] : undefined;
      const want = tg ? Math.atan2(tg.y - b.y, tg.x - b.x) : prev ?? h.rng.angle();
      const lim = i ? p.turn * (ti - hoseAt(e.seed, p, i - 1)) : 9;
      const a = prev === undefined ? want : prev + clamp(wrapAngle(want - prev), -lim, lim);
      h.patch(e, i, [Math.round(a * 1000) / 1000]);
    }
  },
  make(e, p, _rng, ctx) {
    const n = Math.round(p.n), last = hoseAt(e.seed, p, n - 1) + ((letters(e.seed, n - 1) - 1) * p.pitch) / p.v;
    const end = ctx.boss(e.bi, e.t + last);
    return {
      dur: last + (farCorner(end.x, end.y) + 20) / p.v,
      sample(t, f) {
        if (t < p.tele) {
          const b = ctx.boss(e.bi, e.t + t), q = ctx.player(e.d.tg?.[0] ?? '');
          if (q) { f.mark('line', { x: b.x, y: b.y, x2: q.x, y2: q.y, p: t / p.tele }); f.mark('reticle', { x: q.x, y: q.y, r: 18 - 6 * (t / p.tele), p: t / p.tele, pid: e.d.tg![0] }); }
        }
        for (let i = 0; i < n; i++) {
          const k = e.d.k[i];
          if (!k) break;
          const ti = hoseAt(e.seed, p, i), c = Math.cos(k[0]), s = Math.sin(k[0]);
          for (let m = 0; m < letters(e.seed, i); m++) {
            const te = ti + (m * p.pitch) / p.v, age = t - te;
            if (age < 0) break;
            const b = ctx.boss(e.bi, e.t + te);
            f.bullet(b.x + c * p.v * age, b.y + s * p.v * age, p.r, age);
          }
        }
      },
    };
  },
});
draftModule('claude_hose', {
  sizes: ['back', 'normal'], excl: ['chase'], noMirror: true, cd: 3,
  knobs: { tele: [1.1, 0.8], v: [40, 56], turn: [0.45, 0.7], n: { size: [3, 5, 7] }, pitch: 11, space: 46, r: { size: [5.5, 6, 6.5] } },
});
draft({
  boss, id: 'hose', name: 'Streaming Reply', kind: 'new', cls: 'small', move: { mod: 'claude_hose' },
  idea: 'Босс «говорит» в одного игрока: из него идёт медленная струя букв, слово за словом, и она с запаздыванием поворачивает за целью. Слова это цепочки бусин, пробелы между словами это проходы: струя сама рисует стену, которая тянется за тобой.',
});

/**
 * Extended Thinking. A header line lies across the arena off the middle; a sheet grows from it both ways and holds.
 * The far side of the header keeps a strip of space, the near side does not: cross the header while it is still a warning.
 */
define('claude_think', {
  make(_e, p, rng) {
    const y0 = H / 2 + rng.sign() * H * rng.range(0.12, 0.2), ext = (p.cover * H) / 2, h0 = 10;
    const top = Math.max(0, y0 - ext), bot = Math.min(H, y0 + ext), grow = (ext - h0) / p.v;
    return {
      dur: p.tele + grow + p.hold + 0.15,
      sample(t, f) {
        strike(t, p.tele, grow + p.hold, 0.15, (s, k) => {
          const e = s === Live ? Math.min(ext, h0 + p.v * k) : s === Tele ? h0 : ext;
          if (s === Tele || (s === Live && e < ext)) f.rect(W / 2, (top + bot) / 2, W / 2, (bot - top) / 2, 0, Tele, s === Tele ? k * 0.6 : 0.6);
          const a = Math.max(0, y0 - e), b = Math.min(H, y0 + e);
          f.rect(W / 2, (a + b) / 2, W / 2, (b - a) / 2, 0, s, k, 'zone');
        });
      },
    };
  },
});
draftModule('claude_think', {
  sizes: ['normal', 'heavy'], excl: ['safe', 'lane', 'bounds'], noMirror: true, cd: 6,
  knobs: { tele: [1.7, 1.3], v: [36, 48], cover: { size: [0.5, 0.62, 0.74] }, hold: 1 },
});
draft({
  boss, id: 'think', name: 'Extended Thinking', kind: 'new', cls: 'screen', move: { mod: 'claude_think' },
  idea: 'Поперёк арены, не по центру, ложится строка заголовка, и из неё в обе стороны медленно разворачивается лист на 50/62/74 % высоты. С дальней стороны остаётся полоса, с ближней нет: один ответ, перескочить заголовок, пока он ещё предупреждение.',
});

// =====================================================================================================================
// Variations of Claude's uniques: Attention (sniper), Token Stream (tokens), Context Window (context)
// =====================================================================================================================

const ATTENTION = { side: 1, sideA: 0.5, track: [1.2, 0.9] as [number, number] };
draft({
  boss, id: 'attn_fan', name: 'Attention: Five Heads', kind: 'variant', cls: 'flash',
  move: { mod: 'sniper', sizes: ['normal'], knobs: { ...ATTENTION, side: 2, sideA: 0.32 } },
  idea: 'Пять лучей веером через 18° вместо трёх через 29°. Возле босса просветов нет, вдали между лучами можно проскочить: уходить надо не вбок, а далеко или за край веера.',
});
draft({
  boss, id: 'attn_wide', name: 'Attention: Wide Trident', kind: 'variant', cls: 'flash',
  move: { mod: 'sniper', sizes: ['normal'], knobs: { ...ATTENTION, sideA: 0.9 } },
  idea: 'Боковые лучи на 52° вместо 29°. Рядом с целью два широких коридора, но уход по диагонали от босса упирается в боковой луч: спасает только чистый уход вбок.',
});
draft({
  boss, id: 'attn_twice', name: 'Attention: Second Look', kind: 'variant', cls: 'flash',
  move: { mod: 'sniper', sizes: ['normal'], knobs: { ...ATTENTION, count: 2, every: [1.7, 1.25] } },
  idea: 'Тот же трезубец, но второй раз через 1,7…1,25 с, заново прицеленный. Увернулся в сторону, а там тебя ждёт второй взгляд: нужно уходить так, чтобы осталось куда уйти снова.',
});

/** Token Stream with three things that are fixed in the original: row directions, row speeds, paragraphs. */
define('claude_tokens', {
  make(_e, p, rng) {
    const rows = Math.round(p.rows), rh = H / rows, d0 = rng.sign(), TH = TOKEN.h, para = Math.round(p.para);
    const lines = Array.from({ length: rows }, (_, i) => {
      const v = p.v * (1 + p.spread * rng.range(-1, 1)), need = p.live * v;
      const words: { w: string; x: number }[] = [];
      let x = rng.range(0, p.gap), c = 0;
      while (x < need) {
        let w = rng.pick(TEXT);
        if (rng.chance(0.35)) w += ' ' + rng.pick(TEXT);
        words.push({ w, x });
        x += wordW(w) + p.gap * rng.range(0.9, 1.4) + (para && ++c % para === 0 ? p.pgap : 0);
      }
      return { y: (i + 0.5) * rh, v, d: p.same ? d0 : d0 * (i % 2 ? -1 : 1), words };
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
draftModule('claude_tokens', { ...UNIQUE_MODULES.tokens, knobs: { ...UNIQUE_MODULES.tokens.knobs, same: 0, spread: 0.18, para: 0, pgap: 150 } });
draft({
  boss, id: 'tok_river', name: 'Token Stream: One River', kind: 'variant', cls: 'bands',
  move: { mod: 'claude_tokens', knobs: { same: 1 } },
  idea: 'Все строки текут в одну сторону, а не встречно. Пробелы соседних строк больше не разъезжаются, а дрейфуют рядом: можно плыть по течению и спускаться наискосок.',
});

draft({
  boss, id: 'tok_lockstep', name: 'Token Stream: Lockstep', kind: 'variant', cls: 'bands',
  move: { mod: 'claude_tokens', knobs: { same: 1, spread: 0 } },
  idea: 'Одно направление и одна скорость у всех строк: весь текст едет одним жёстким листом. Лабиринт неподвижен относительно себя, его можно прочитать целиком в начале и проехать как обычный.',
});
draft({
  boss, id: 'tok_para', name: 'Token Stream: Paragraphs', kind: 'variant', cls: 'bands',
  move: { mod: 'claude_tokens', knobs: { para: 4 } },
  idea: 'Каждые 4 слова в строке пустой абзац на 150 px. Плотный текст с редкими широкими окнами: не протискиваться в любой пробел, а ждать абзаца и проезжать строку целиком.',
});
draft({
  boss, id: 'tok_lines', name: 'Token Stream: Fine Print', kind: 'variant', cls: 'bands',
  move: { mod: 'tokens', knobs: { rows: { size: [4, 5, 6] }, gap: { size: [92, 92, 84] } } },
  idea: 'Больше строк (5/6 вместо 3/4), но слова в строке реже. Много тонких полос с широкими проходами: меньше ждать, больше рулить.',
});

/** Context Window, first half: the window fills line by line and holds. No wipe. */
define('claude_fill', {
  make(_e, p) {
    const t1 = p.tele + p.fill, t2 = t1 + p.hold, step = p.fill / 8;
    const ring = (f: Frame, j: number, k: number) => {
      const x0 = (p.x * (j - 1)) / 8, x1 = (p.x * j) / 8, y0 = (p.y * (j - 1)) / 8, y1 = (p.y * j) / 8;
      f.rect(W / 2, (y0 + y1) / 2, W / 2 - x0, (y1 - y0) / 2, 0, Tele, k); f.rect(W / 2, H - (y0 + y1) / 2, W / 2 - x0, (y1 - y0) / 2, 0, Tele, k);
      f.rect((x0 + x1) / 2, H / 2, (x1 - x0) / 2, H / 2 - y1, 0, Tele, k); f.rect(W - (x0 + x1) / 2, H / 2, (x1 - x0) / 2, H / 2 - y1, 0, Tele, k);
    };
    return {
      dur: t2 + 0.6,
      sample(t, f) {
        const u = t < p.tele ? 0 : t < t2 ? clamp01((t - p.tele) / p.fill) : 1 - clamp01((t - t2) / 0.6);
        const q = Math.floor(u * 8) / 8;
        f.inset = [p.x * q, p.y * q, p.x * q, p.y * q];
        f.mark('ctx', { x: p.x * q, y: p.y * q, p: u, v: Math.min(100, Math.round(u * 100)) });
        // The next line is announced half a second before it lands.
        if (t < t1) { const j = Math.floor((t - p.tele) / step) + 1, at = p.tele + j * step; if (j >= 1 && j <= 8 && at - t <= 0.5) ring(f, j, 1 - (at - t) / 0.5); }
      },
    };
  },
});
draftModule('claude_fill', {
  sizes: ['back', 'normal'], excl: ['bounds', 'safe'], noMirror: true, cd: 10,
  knobs: { tele: 0.8, fill: [6, 4.8], x: { size: [72, 105.6, 105.6] }, y: { size: [35, 50.8, 50.8] }, hold: { size: [2.5, 3.5, 3.5] } },
});
draft({
  boss, id: 'ctx_fill', name: 'Context Window: Fill', kind: 'variant', cls: 'screen',
  move: { mod: 'claude_fill' },
  idea: 'Первая половина Context Window отдельно: окно заполняется строками и сжимает арену, держит 2,5/3,5 с и отпускает, без взрыва. Каждая строка предупреждается за 0,5 с. Сама по себе угрожает мало, но всё остальное в тесной арене становится вдвое злее.',
});

/** Context Window, second half: everything outside a small circle is wiped. No fill, so the warning is longer. */
define('claude_wipe', {
  plan(h, e, _p, rng) {
    e.d.k[0] = [round1(W / 2 + rng.range(-70, 70)), round1(H / 2 + rng.range(-28, 28))];
    h.hold(e.bi, 0);
  },
  tick(h, e, p, t) {
    if (!e.d.k[-1] && t > p.blast + p.live + 0.1) { e.d.k[-1] = [1]; h.clearExcept(e.id); }
  },
  make(e, p) {
    const c = e.d.k[0] || [W / 2, H / 2];
    return {
      dur: p.blast + p.live + 0.15,
      sample(t, f) { strike(t, p.blast, p.live, 0.15, (s, k) => f.outside([{ x: c[0], y: c[1], r: p.safe }], s, k)); },
    };
  },
});
draftModule('claude_wipe', {
  sizes: ['normal', 'heavy'], excl: ['bounds', 'safe', 'lane', 'grid'], noMirror: true, cd: 12,
  knobs: { blast: [2.7, 2.2], live: 0.28, safe: { size: [58, 52, 45] } },
});
draft({
  boss, id: 'ctx_wipe', name: 'Context Window: Wipe', kind: 'variant', cls: 'screen',
  move: { mod: 'claude_wipe' },
  idea: 'Вторая половина отдельно: всё вне маленького круга стирается одним ударом (и чистит чужие атаки, как в оригинале). Арена не сжата, поэтому предупреждение 2,7…2,2 с, круг 52 px на обычной и 45 px на тяжёлой (на 0,4 уровня мягче нынешних 40).',
});

// =====================================================================================================================
// Variations of the shared attacks: star, radar, islands
// =====================================================================================================================

const STAR = { n: { size: [4, 6, 7] as [number, number, number] } };
/** Beam Star where the turn between bursts is a knob: `turn` is a part of the angle between two beams, -1 = random as in the original. */
define('claude_star', {
  make(e, p, rng, ctx) {
    const n = Math.round(p.n), count = Math.round(p.count), st = p.st || 'beam', dir = rng.sign();
    const bursts: number[] = [];
    let a = rng.angle();
    for (let i = 0; i < count; i++) {
      bursts.push(a);
      a += p.turn < 0 ? (Math.PI / n) * rng.range(0.75, 1.25) * rng.sign() : (TAU / n) * p.turn * dir;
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
draftModule('claude_star', { ...MODULES.star, knobs: { ...MODULES.star.knobs, turn: -1 } });
draft({
  boss, id: 'star_hold', name: 'Beam Star: Same Place', kind: 'variant', cls: 'bands',
  move: { mod: 'claude_star', knobs: { ...STAR, turn: 0, count: { size: [2, 3, 4] } } },
  idea: 'Каждый залп туда же, куда предыдущий. После первого ясно, где сидеть, но лучи привязаны к боссу и просвет уезжает вместе с ним: нужно держаться своей щели, а не стоять.',
});
draft({
  boss, id: 'star_creep', name: 'Beam Star: Creeping', kind: 'variant', cls: 'bands',
  move: { mod: 'claude_star', knobs: { ...STAR, turn: 0.25, count: { size: [3, 4, 6] } } },
  idea: 'Каждый залп повёрнут на четверть промежутка, всегда в одну сторону. Безопасная щель медленно ползёт по кругу: езжай вокруг босса вместе с ней, это заодно круги.',
});
draft({
  boss, id: 'star_many', name: 'Beam Star: Many Rays', kind: 'variant', cls: 'bands',
  move: { mod: 'star', knobs: { n: { size: [9, 11, 13] }, count: { size: [1, 1, 2] } } },
  idea: 'Девять-тринадцать лучей за один залп вместо 4–7 трёх залпов. Возле босса сплошная стена, щели только вдали: не ловить ритм, а держать дистанцию.',
});

/** Radar with two things the original lacks: it can turn back (`flip`, a part of its time) and have several light beams (`arms`). */
define('claude_radar', {
  make(e, p, rng, ctx) {
    const a0 = rng.angle(), dir = rng.sign(), arms = Math.max(1, Math.round(p.arms)), tf = p.flip * p.live;
    const sa = arms === 1 ? p.safe : p.safe * p.armK;
    const g = (q: number) => q - 0.6 * (1 - Math.exp(-q / 0.6));
    // After the flip the sweep slows down, stops and goes back within 0.8 s.
    const ang = (q: number) => {
      if (!tf || q < tf) return a0 + dir * p.om * g(q);
      const u = q - tf, back = u < 0.8 ? (0.8 / Math.PI) * Math.sin((Math.PI * u) / 0.8) : -(u - 0.8);
      return a0 + dir * p.om * (g(tf) + back);
    };
    return {
      dur: p.tele + p.live + 0.3,
      sample(t, f) {
        const b = ctx.boss(e.bi, e.t + t);
        strike(t, p.tele, p.live, 0.3, (s, k) => {
          const q = s === Tele ? 0 : s === Live ? k : p.live, a = ang(q);
          for (let i = 0; i < arms; i++) f.sector(b.x, b.y, 540, a + (i * TAU) / arms + sa / 2, TAU / arms - sa, s, k).drain = true;
          const turning = tf && s === Live && Math.abs(q - tf - 0.4) < 0.9;
          if (s !== Live || k < 1 || turning) f.mark('swirl', { x: b.x + Math.cos(a) * 60, y: b.y + Math.sin(a) * 60, r: 16, p: clamp(turning ? 1 : k, 0, 1), v: turning ? -dir : dir });
        });
      },
    };
  },
});
draftModule('claude_radar', { ...MODULES.radar, knobs: { ...MODULES.radar.knobs, flip: 0, arms: 1, armK: 0.62 } });
draft({
  boss, id: 'radar_flip', name: 'Radar: Turnabout', kind: 'variant', cls: 'screen',
  move: { mod: 'claude_radar', knobs: { flip: 0.5 } },
  idea: 'На середине луч притормаживает и идёт обратно, за 0,9 с до этого стрелка показывает новый ход. Кто ехал впритык к переднему краю, оказывается у заднего: держись в середине света, а не у кромки.',
});
draft({
  boss, id: 'radar_two', name: 'Radar: Two Beams', kind: 'variant', cls: 'screen',
  move: { mod: 'claude_radar', knobs: { arms: 2 } },
  idea: 'Два противоположных луча света, каждый 0,62 от обычного. Свет уже, но есть выбор: если отстал от своего, через полоборота подойдёт второй.',
});
draft({
  boss, id: 'radar_slow', name: 'Radar: Narrow and Slow', kind: 'variant', cls: 'screen',
  move: { mod: 'radar', knobs: { om: [0.24, 0.42], safe: { size: [1.2, 1.08, 0.98] } } },
  idea: 'Луч вдвое медленнее, но на 30 % уже. Не гонка за светом, а аккуратное удержание в узкой щели, удобнее ехать дальше от босса, где щель шире в пикселях.',
});

/** Stepping stones: safe circles one after another, each lives two steps and shrinks away; hop from one to the next. */
define('claude_stones', {
  make(_e, p, rng) {
    const n = Math.round(p.n), m = p.r + 10;
    const pts: number[][] = [[W / 2 + rng.range(-70, 70), H / 2 + rng.range(-30, 30)]];
    for (let i = 1; i < n; i++) {
      const [x, y] = pts[i - 1];
      let best = [W / 2, H / 2];
      for (let q = 0; q < 16; q++) {
        const a = rng.angle(), nx = x + Math.cos(a) * p.hop, ny = y + Math.sin(a) * p.hop * 0.8;
        if (nx > m && nx < W - m && ny > m && ny < H - m) { best = [nx, ny]; break; }
      }
      pts.push(best);
    }
    const end = p.tele + (n - 1) * p.every;
    const from = (i: number) => (i ? p.tele + (i - 1) * p.every : 0), to = (i: number) => (i === n - 1 ? end + 1 : p.tele + i * p.every);
    return {
      dur: end + 0.15,
      sample(t, f) {
        strike(t, p.tele, end - p.tele, 0.15, (s, k) => {
          const safe = [];
          for (let i = 0; i < n; i++) if (t >= from(i) && t < to(i)) safe.push({ x: pts[i][0], y: pts[i][1], r: p.r * clamp01((to(i) - t) / 0.8) });
          f.outside(safe, s, k).drain = true;
        });
        for (let i = 1; i < n; i++) if (t >= from(i) && t < from(i) + 0.8) f.mark('line', { x: pts[i - 1][0], y: pts[i - 1][1], x2: pts[i][0], y2: pts[i][1], p: 1 });
      },
    };
  },
});
draftModule('claude_stones', {
  sizes: ['normal', 'heavy'], excl: ['safe', 'lane', 'grid'], noMirror: true, cd: 8,
  knobs: { tele: [2.4, 1.9], every: [1.9, 1.5], n: { size: [3, 4, 5] }, r: { size: [52, 48, 44] }, hop: 110 },
});
draft({
  boss, id: 'isl_stones', name: 'Safe Islands: Stepping Stones', kind: 'variant', cls: 'screen',
  move: { mod: 'claude_stones' },
  idea: 'Вместо трёх островов сразу один за другим: каждый живёт два шага, следующий появляется в 110 px, старый тает за 0,8 с. Не выбрать остров, а прыгать по камням.',
});
draft({
  boss, id: 'isl_one', name: 'Safe Islands: One Island', kind: 'variant', cls: 'screen',
  move: { mod: 'islands', knobs: { n: 1, r: { size: [96, 90, 84] } } },
  idea: 'Один большой остров посередине вместо трёх. Выбора нет, все игроки толкаются в одном месте, а остров гуляет по эллипсу.',
});
draft({
  boss, id: 'isl_many', name: 'Safe Islands: Archipelago', kind: 'variant', cls: 'screen',
  move: { mod: 'islands', knobs: { n: 5, r: { size: [42, 40, 36] } } },
  idea: 'Пять маленьких островов в ряд вместо трёх больших. Они касаются и расходятся, получается живая змейка безопасности: переезжать с острова на остров в момент, когда они сошлись.',
});

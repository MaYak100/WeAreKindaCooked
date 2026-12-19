// Candidate attacks of ChatGPT: see config/drafts.ts and docs/drafts/chatgpt.md. Nothing here is in the game.
import { define } from '../engine';
import { Fade, Live, Tele, type Frame } from '../frame';
import { H, TAU, W, ahead, chase, clamp, dots, everyone, exitDist, farCorner, gapRing, hypot, pickTarget, round1, slot, strike } from '../util';
import { TOKEN } from '../modules/special';
import { MODULES } from '../../config/modules';
import { draft, draftModule } from '../../config/drafts';

const boss = 'chatgpt' as const;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

// ================================================================ new attacks

/** Streaming Reply: words of an answer appear one by one in reading order, each first as a grey suggestion, and stay for a while. */
const REPLY = ('Certainly! Here is a concise overview. As an AI language model, I cannot dodge for you. ' +
  "It's important to note that this lane is taken. Let's delve into it step by step. " +
  'Great question! In conclusion, you are deleted. Hope this helps!').split(' ');
define('chatgpt_stream', {
  make(_e, p, rng) {
    const rows = Math.round(p.rows), rh = H / rows, hh = p.h / 2;
    const words: { x: number; y: number; hw: number; w: string; at: number }[] = [];
    let k = rng.int(0, REPLY.length - 1), at = 0;
    for (let i = 0; i < rows; i++) {
      const y = clamp((i + 0.5) * rh + rng.range(-6, 6), hh + 4, H - hh - 4);
      let x = rng.range(8, p.gap);
      for (;;) {
        const w = REPLY[k % REPLY.length], len = w.length * TOKEN.ch + TOKEN.pad * 2;
        if (x + len > W - 6) break;
        words.push({ x: x + len / 2, y, hw: len / 2, w, at });
        k++; at += p.every; x += len + p.gap * rng.range(0.85, 1.25);
      }
    }
    return {
      dur: at - p.every + p.tele + p.hold + 0.15,
      sample(t, f) {
        for (const q of words) strike(t - q.at, p.tele, p.hold, 0.15, (s, u) => f.rect(q.x, q.y, q.hw, hh, 0, s, u, 'word', q.w));
      },
    };
  },
});
draftModule('chatgpt_stream', { sizes: ['normal', 'heavy'], pace: 'every', excl: ['lane'], cd: 4, knobs: { tele: [0.8, 0.6], every: [0.24, 0.17], rows: { size: [2, 3, 4] }, hold: 3.2, gap: 34, h: 22 } });
draft({
  boss, id: 'stream', name: 'Streaming Reply', kind: 'new', cls: 'flash', move: { mod: 'chatgpt_stream' },
  idea: 'Ответ пишется по словам в порядке чтения: каждое слово сначала серой подсказкой, потом становится опасным и держится 3 с. ' +
    'Опасность растёт как текст, строка за строкой: видно, где допишется следующее слово, и прятаться надо в пробелах и между строк.',
});

/** Beam Search: thick branches grow from the boss, fork, and only `beam` best tips keep growing. */
define('chatgpt_beam', {
  plan(h, e, _p, rng) {
    const b = h.boss(e.bi, h.now), tg = pickTarget(h, rng);
    e.d.k[0] = [tg ? Math.round(Math.atan2(tg.y - b.y, tg.x - b.x) * 100) / 100 : Math.round(rng.angle() * 100) / 100];
  },
  make(e, p, rng, ctx) {
    const b = ctx.boss(e.bi, e.t), beam = Math.round(p.beam), roots = Math.round(p.roots), depth = Math.round(p.depth);
    const a0 = e.d.k[0]?.[0] ?? rng.angle();
    const segs: { x: number; y: number; x2: number; y2: number; g: number; len: number }[] = [];
    let tips = Array.from({ length: roots }, (_, i) => {
      const a = a0 + (i * TAU) / roots;
      return { x: clamp(b.x + Math.cos(a) * 20, 4, W - 4), y: clamp(b.y + Math.sin(a) * 20, 4, H - 4), a, g: p.tele };
    });
    for (let d = 0; d < depth && tips.length; d++) {
      const next: typeof tips = [];
      for (const q of tips) {
        const len = Math.min(p.seg, exitDist(q.x, q.y, q.a) - 4);
        if (len < 12) continue;
        const x2 = q.x + Math.cos(q.a) * len, y2 = q.y + Math.sin(q.a) * len;
        segs.push({ x: q.x, y: q.y, x2, y2, g: q.g, len });
        for (const s of [-1, 1]) next.push({ x: x2, y: y2, a: q.a + s * p.fork * rng.range(0.8, 1.2), g: q.g + len / p.v });
      }
      // Beam search: only `beam` candidates go on, the rest simply stop.
      tips = rng.shuffle(next).slice(0, beam);
    }
    const end = Math.max(p.tele, ...segs.map((q) => q.g + q.len / p.v)) + p.hold;
    return {
      dur: end + 0.15,
      sample(t, f) {
        for (const q of segs) {
          const s = t - q.g;
          if (s < -p.tele) continue;
          if (t > end) { f.beam(q.x, q.y, q.x2, q.y2, p.w, Fade, (t - end) / 0.15); continue; }
          if (s < 0) { f.beam(q.x, q.y, q.x2, q.y2, p.w, Tele, 1 + s / p.tele); continue; }
          const u = Math.min(1, (s * p.v) / q.len), mx = q.x + (q.x2 - q.x) * u, my = q.y + (q.y2 - q.y) * u;
          if (u < 1) f.beam(mx, my, q.x2, q.y2, p.w, Tele, 1);
          if (u * q.len > 1) f.beam(q.x, q.y, mx, my, p.w, Live, s);
        }
      },
    };
  },
});
draftModule('chatgpt_beam', { sizes: ['normal', 'heavy'], excl: ['grid'], cd: 4, knobs: { tele: [0.9, 0.65], v: [40, 58], seg: 50, fork: 0.5, depth: 5, roots: 2, beam: { size: [2, 3, 4] }, w: 8, hold: 1.2 } });
draft({
  boss, id: 'beam', name: 'Beam Search', kind: 'new', cls: 'bands', move: { mod: 'chatgpt_beam' },
  idea: 'Из босса растут толстые ветки, на каждом шаге раздваиваются, дальше растут только несколько лучших. Кончик заранее показывает, куда вытянется. ' +
    'Лабиринт строится у тебя на глазах медленно, и решать надо, в какую развилку не заезжать, пока она не закрылась.',
});

/** Image Generation: a coarse blocky picture sharpens in two steps (each danger block keeps 3 of its 4 quarters), then strikes. */
define('chatgpt_image', {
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
draftModule('chatgpt_image', { sizes: ['normal', 'heavy'], excl: ['safe', 'grid'], noMirror: true, cd: 5, knobs: { tele: [0.95, 0.7], live: 0.3, count: { size: [1, 1, 2] }, every: [2.6, 2], c0: { size: [0.5, 0.67, 0.75] }, keep: 3 } });
draft({
  boss, id: 'image', name: 'Image Generation', kind: 'new', cls: 'screen', move: { mod: 'chatgpt_image' },
  idea: 'Экран закрывает грубая картинка из крупных блоков, потом она дважды уточняется (каждый блок теряет четверть) и бьёт мелкими клетками. ' +
    'Единственная атака, где план виден сразу крупно и становится точнее: из безопасного крупного блока можно не уезжать, из опасного надо угадать, какая четверть освободится.',
});

/** Memory: every car leaves a trail of mines behind it; they arm a moment later and stay for a while. Your own path is the danger. */
define('chatgpt_memory', {
  plan(h, e, _p, rng) { everyone(h, e, rng); },
  tick(h, e, p, t) {
    const i = Math.floor(t / p.drop);
    if (t < 0 || i >= Math.round(p.live / p.drop)) return;
    // The number of trails is for the whole team: `who` players in a random order, not everybody.
    (e.d.tg || []).slice(0, Math.round(p.who)).forEach((id, j) => {
      if (e.d.k[slot(i, j)]) return;
      const q = h.targets().find((z) => z.id === id);
      if (q) h.patch(e, slot(i, j), [round1(q.x), round1(q.y)]);
    });
  },
  make(e, p) {
    const n = Math.round(p.live / p.drop), men = Math.min((e.d.tg || []).length, Math.round(p.who));
    return {
      dur: (n - 1) * p.drop + p.tele + p.hold + 0.15,
      sample(t, f) {
        for (let i = 0; i < n; i++) for (let j = 0; j < men; j++) {
          const v = e.d.k[slot(i, j)];
          if (v) strike(t - i * p.drop, p.tele, p.hold, 0.15, (s, k) => f.circle(v[0], v[1], p.r, s, k, 'zone'));
        }
      },
    };
  },
});
draftModule('chatgpt_memory', { sizes: ['back', 'normal'], excl: ['chase'], noMirror: true, cd: 5, knobs: { tele: [0.8, 0.6], drop: 0.22, r: 11, hold: { size: [1.3, 1.8, 2.4] }, live: { size: [4, 5, 6] }, who: { size: [1, 1, 2] } } });
draft({
  boss, id: 'memory', name: 'Memory', kind: 'new', cls: 'chase', move: { mod: 'chatgpt_memory' },
  idea: 'Машина (одна, в тяжёлой две) несколько секунд оставляет за собой след из кругов, которые через 0,7 с становятся опасными и держатся 1,3–2,4 с. ' +
    'Опасен твой собственный путь: нельзя развернуться и нельзя тесно кружить вокруг босса, надо ехать петлями пошире; товарищам твой след тоже мешает.',
});

/** Thinking: a spinner around the boss: a swirl field carries cars around it, short thick spokes turn slower than the field. */
define('chatgpt_think', {
  make(e, p, rng, ctx) {
    const n = Math.round(p.n), a0 = rng.angle(), dir = rng.sign();
    return {
      dur: p.tele + p.live + 0.3,
      sample(t, f) {
        const b = ctx.boss(e.bi, e.t + t);
        strike(t, p.tele, p.live, 0.3, (s, k) => {
          const q = s === Tele ? 0 : s === Live ? k : p.live;
          for (let i = 0; i < n; i++) f.ray(b.x, b.y, a0 + dir * p.om * q + (i * TAU) / n, 22, p.len, p.w, s, k);
          if (s === Tele) f.mark('swirl', { x: b.x, y: b.y, r: p.field * 0.6, p: k, v: dir });
        });
        const s = t - p.tele;
        if (s > 0 && s < p.live) {
          // The field spins up and down softly, so nobody is thrown at once.
          const u = Math.min(1, s / 0.6, (p.live - s) / 0.4);
          f.radial(b.x, b.y, dir * p.spin * u, p.field, true);
          f.mark('swirl', { x: b.x, y: b.y, r: p.field, p: (t * 0.5) % 1, v: dir, x2: -1 });
        }
      },
    };
  },
});
draftModule('chatgpt_think', { sizes: ['back', 'normal'], excl: ['beam', 'dash', 'force'], noMirror: true, cd: 4, knobs: { tele: [1.2, 0.9], n: { size: [2, 3, 4] }, len: 125, w: 9, om: [0.3, 0.45], spin: [55, 80], field: 150, live: { size: [3.5, 4.5, 5.5] } } });
draft({
  boss, id: 'think', name: 'Thinking', kind: 'new', cls: 'force', move: { mod: 'chatgpt_think' },
  idea: 'Вокруг босса крутится поле, которое несёт машину по кругу быстрее, чем вращаются короткие толстые спицы: поле само загоняет тебя в спицу впереди. ' +
    'Сила, которая помогает делать круги (по полю круг быстрее), но требует тормозить у спиц или уйти за радиус поля.',
});

// ================================================================ variations: Autocomplete (worm)

/** Worm whose path is decided in short pieces by the host and shown ahead as grey "suggested text". Pure function of the decisions. */
define('chatgpt_ghost', {
  plan(h, e, _p, rng) {
    const b = h.boss(e.bi, h.now), tg = chase(h, e, rng);
    const a = tg ? Math.atan2(tg.y - b.y, tg.x - b.x) : rng.angle();
    e.d.k[0] = [round1(clamp(b.x + Math.cos(a) * 26, 10, W - 10)), round1(clamp(b.y + Math.sin(a) * 26, 10, H - 10)), Math.round(a * 100) / 100];
  },
  tick(h, e, p, t) {
    const n = Math.ceil(p.live / p.seg);
    for (let i = 0; i < n; i++) {
      if (e.d.k[i + 1]) continue;
      const k = e.d.k[i];
      // Piece i is decided `look` seconds before the head starts it: that is how far ahead the suggestion shows.
      if (!k || t < p.tele + i * p.seg - p.look) return;
      const tg = chase(h, e, h.rng);
      const want = tg ? Math.atan2(tg.y - k[1], tg.x - k[0]) : k[2];
      let a = k[2] + clamp(wrap(want - k[2]), -p.turn * p.seg, p.turn * p.seg);
      const x = clamp(k[0] + Math.cos(a) * p.v * p.seg, p.r, W - p.r), y = clamp(k[1] + Math.sin(a) * p.v * p.seg, p.r, H - p.r);
      if (hypot(x - k[0], y - k[1]) > 1) a = Math.atan2(y - k[1], x - k[0]);
      h.patch(e, i + 1, [round1(x), round1(y), Math.round(a * 100) / 100]);
      return;
    }
  },
  make(e, p) {
    const n = Math.ceil(p.live / p.seg), T0 = p.tele, end = T0 + n * p.seg;
    const at = (t: number): number[] | null => {
      const q = clamp((t - T0) / p.seg, 0, n), i = Math.min(Math.floor(q), n - 1), u = q - i;
      const a = e.d.k[i], b = e.d.k[i + 1];
      if (!a) return null;
      if (!b) return a;
      return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, b[2]];
    };
    /** The path between two moments, piece by piece. */
    const path = (t0: number, t1: number, cb: (a: number[], b: number[]) => void) => {
      const ts = [t0];
      for (let i = Math.floor((t0 - T0) / p.seg) + 1; T0 + i * p.seg < t1; i++) ts.push(T0 + i * p.seg);
      ts.push(t1);
      for (let j = 1; j < ts.length; j++) { const a = at(ts[j - 1]), b = at(ts[j]); if (a && b) cb(a, b); }
    };
    return {
      dur: end + p.trail,
      sample(t, f) {
        const k0 = e.d.k[0];
        if (t < T0 && k0) f.circle(k0[0], k0[1], p.r, Tele, t / T0, 'worm', k0[2]);
        // The suggestion: everything already decided ahead of the head.
        let last = T0;
        while (e.d.k[Math.round((last - T0) / p.seg) + 1] && last < end) last += p.seg;
        const g0 = Math.max(t, T0);
        if (last > g0 + 0.01) path(g0, Math.min(last, end), (a, b) => f.beam(a[0], a[1], b[0], b[1], p.r * 0.85, Tele, 0.5, 'path'));
        const t0 = Math.max(T0, t - p.trail), t1 = Math.min(t, end);
        if (t1 > t0) path(t0, t1, (a, b) => f.beam(a[0], a[1], b[0], b[1], p.r * 0.85, Live, 9, 'trail'));
        if (t >= T0 && t < end + 0.3) {
          const hd = at(Math.min(t, end));
          if (hd) f.circle(hd[0], hd[1], p.r, t < end ? Live : Fade, t < end ? t - T0 : (t - end) / 0.3, 'worm', hd[2]);
        }
      },
    };
  },
});
draftModule('chatgpt_ghost', { ...MODULES.worm, knobs: { ...MODULES.worm.knobs, seg: 0.45, look: 0.6 } });
draft({
  boss, id: 'worm_ghost', name: 'Autocomplete: Ghost Text', kind: 'variant', cls: 'chase', move: { mod: 'chatgpt_ghost' },
  idea: 'Тот же червь, но его путь на 0,6 с вперёд виден серым «подсказанным текстом», как автодополнение. ' +
    'Можно перерезать ему дорогу осознанно, а попавшись, видно, что сам заехал в подсказку.',
});
draft({
  boss, id: 'worm_twins', name: 'Autocomplete: Two Suggestions', kind: 'variant', cls: 'chase',
  move: { mod: 'worm', knobs: { n: 2, trail: { size: [2, 2.6, 3.2] } } },
  idea: 'Два червя с хвостами покороче. В соло оба на тебе и расходятся веером, их хвосты образуют клещи; в команде по одному на двоих.',
});
draft({
  boss, id: 'worm_long', name: 'Autocomplete: Long Context', kind: 'variant', cls: 'chase',
  move: { mod: 'worm', knobs: { v: [50, 62], turn: [1.1, 1.4], trail: { size: [5, 6.5, 8] }, live: { size: [5.5, 7, 8.5] } } },
  idea: 'Медленный неповоротливый червь с очень длинным хвостом. От головы уехать легко, опасность в том, что хвост огораживает полэкрана.',
});

// ================================================================ variations: Ring Wave

type RingMode = 'scissors' | 'breath' | 'noose';
/** A copy of `ring` with one thing changed: counter-rotating rings, in/out in turn, or rings that close in on a player. */
function ringLike(id: string, mode: RingMode) {
  define(id, {
    tick: mode !== 'noose' ? undefined : (h, e, p, t) => {
      for (let i = 0; i < Math.round(p.count); i++) {
        if (e.d.k[i] || t < i * p.every) continue;
        const tg = chase(h, e, h.rng);
        const c = tg ? ahead(tg, 0.4) : [h.rng.range(60, W - 60), h.rng.range(50, H - 50)];
        h.patch(e, i, [round1(c[0]), round1(c[1])]);
      }
    },
    make(e, p, rng, ctx) {
      const n = Math.round(p.n), count = Math.round(p.count), gh = p.gap / 2 / 90, R0 = 22;
      const rings = [] as { t: number; g: number; x: number; y: number; end: number; far: number; inward: boolean; rot: number; i: number }[];
      let g = rng.angle();
      for (let i = 0; i < count; i++) {
        const t = p.tele + i * p.every;
        if (i > 0) g += rng.sign() * rng.range(0.35, Math.min(Math.PI / Math.max(1, n), 0.75 * p.every));
        const inward = mode === 'noose' ? true : mode === 'breath' ? (p.dir < 0) !== (i % 2 === 1) : p.dir < 0;
        const rot = mode === 'scissors' && i % 2 ? -p.rot : p.rot;
        let x = 0, y = 0, far = p.from;
        if (mode !== 'noose') {
          const b = ctx.boss(e.bi, e.t + (i === 0 ? 0 : t));
          x = b.x; y = b.y;
          far = inward ? Math.min(p.from, farCorner(x, y)) : farCorner(x, y);
        }
        const dist = inward ? far - 12 : far + p.w + 4 - R0;
        const dur = p.acc > 0 ? (-p.v + Math.sqrt(p.v * p.v + 2 * p.acc * dist)) / p.acc : dist / p.v;
        rings.push({ t, g, x, y, end: t + dur, far, inward, rot, i });
      }
      return {
        dur: Math.max(...rings.map((q) => q.end)),
        sample(t, f) {
          for (const q of rings) {
            let x = q.x, y = q.y;
            if (mode === 'noose') { const c = e.d.k[q.i]; if (!c) continue; x = c[0]; y = c[1]; }
            const s = t - q.t, lead = Math.min(p.tele, 0.9);
            if (s < -lead || t > q.end) continue;
            const rad = (s2: number) => { const d = p.v * s2 + 0.5 * p.acc * s2 * s2; return q.inward ? q.far - d : R0 + d; };
            if (s < 0) {
              const k = 1 + s / lead;
              gapRing(f, x, y, rad(0), p.w, n, q.g, gh, Tele, k);
              for (let i = 0; i < n; i++) {
                const base = q.g + (i * TAU) / n;
                dots(f, 12, k, (u) => {
                  const r = q.inward ? q.far * (1 - u * 0.9) : R0 + u * (q.far - R0);
                  const a = base + q.rot * (Math.abs(r - rad(0)) / p.v);
                  return [x + Math.cos(a) * r, y + Math.sin(a) * r];
                });
              }
            } else gapRing(f, x, y, rad(s), p.w, n, q.g + q.rot * s, gh, Live, 9);
          }
        },
      };
    },
  });
}
ringLike('chatgpt_ring_scissors', 'scissors');
ringLike('chatgpt_ring_breath', 'breath');
ringLike('chatgpt_ring_noose', 'noose');
draftModule('chatgpt_ring_scissors', { ...MODULES.ring, knobs: { ...MODULES.ring.knobs, rot: 0.16, n: 3 } });
draftModule('chatgpt_ring_breath', { ...MODULES.ring, knobs: { ...MODULES.ring.knobs, dir: 1 } });
draftModule('chatgpt_ring_noose', { ...MODULES.ring, noMirror: true, excl: ['chase'], knobs: { ...MODULES.ring.knobs, from: 200, n: 3 } });
draft({
  boss, id: 'ring_scissors', name: 'Ring Wave: Scissors', kind: 'variant', cls: 'bands',
  move: { mod: 'chatgpt_ring_scissors', sizes: ['normal', 'heavy'] },
  idea: 'Соседние кольца крутятся в разные стороны, их проходы расходятся ножницами. Нельзя просто ехать по спирали за проходом: после первого кольца надо перестроиться.',
});
draft({
  boss, id: 'ring_breath', name: 'Ring Wave: Breath', kind: 'variant', cls: 'bands',
  move: { mod: 'chatgpt_ring_breath', sizes: ['normal', 'heavy'] },
  idea: 'Кольца по очереди расходятся от босса и сходятся к нему от краёв. Встречные кольца проходят друг сквозь друга, и проезжать надо два прохода навстречу.',
});
draft({
  boss, id: 'ring_noose', name: 'Ring Wave: Noose', kind: 'variant', cls: 'chase',
  move: { mod: 'chatgpt_ring_noose' },
  idea: 'Кольцо стягивается не к боссу, а к месту, куда едет один игрок, и каждое следующее заново ловит его. ' +
    'Выход через проход, пока кольцо ещё большое: чем дольше ждёшь в центре, тем уже проход.',
});
draft({
  boss, id: 'ring_door', name: 'Ring Wave: Door', kind: 'variant', cls: 'bands',
  move: { mod: 'ring', knobs: { n: 1, rot: 0, gap: { size: [140, 125, 115] } } },
  idea: 'Один широкий проход вместо трёх. Выбора нет, есть одна дверь: ехать к ней через весь круг, и в тяжёлой три двери в разных местах подряд.',
});
draft({
  boss, id: 'ring_sieve', name: 'Ring Wave: Sieve', kind: 'variant', cls: 'bands',
  move: { mod: 'ring', knobs: { n: 6, rot: 0, gap: { size: [62, 54, 50] } } },
  idea: 'Шесть узких проходов: проход почти всегда рядом, но в него надо попасть точно. Обратная ощущению Door: не далеко, а узко.',
});

// ================================================================ variations: Boomerangs (on top of the loop redesign; curve / wide untouched)

draft({
  boss, id: 'boomer_one', name: 'Boomerangs: One Big', kind: 'variant', cls: 'small',
  move: { mod: 'boomer', knobs: { n: { size: [1, 1, 2] }, r: { size: [15, 17, 19] }, reach: 210 } },
  idea: 'Один крупный бумеранг на длинной петле (в тяжёлой два навстречу). Его легко читать и легко винить себя: одна большая штука, видно всю петлю.',
});
draft({
  boss, id: 'boomer_flower', name: 'Boomerangs: Flower', kind: 'variant', cls: 'small',
  move: { mod: 'boomer', knobs: { n: { size: [4, 6, 8] }, r: { size: [8, 8.5, 9] }, reach: 135 } },
  idea: 'Много мелких бумерангов на коротких петлях: вокруг босса раскрывается цветок, которого не достать на дальних кругах. Близкие круги вокруг босса временно закрыты.',
});

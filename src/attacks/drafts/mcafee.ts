// Candidate attacks of this boss: see config/drafts.ts. Nothing here is in the game.
// McAfee: the theme is things that get in the way and do not go away (pop-ups, banners, toolbars, "your subscription has expired").
import { draft, draftModule } from '../../config/drafts';
import { MODULES } from '../../config/modules';
import { CODE, define } from '../engine';
import { Fade, Frame, Live, Tele } from '../frame';
import { H, TAU, W, ahead, axRect, clamp, clamp01, dots, fold, pickTarget, round1, solidParts, strike, wide } from '../util';

const boss = 'mcafee' as const;

// =====================================================================================================================
// A. New attacks
// =====================================================================================================================

// ---- Sticky Banner: a full-length banner with one "close" gap follows a player's row (or column) at a walking pace.
// The gap slides along the banner, so the answer is to ride inside the gap, not to park somewhere.
const STEP = 0.25, LEAD = 0.35;
/** Band i: 0 lies (spans x, follows y), 1 stands (spans y, follows x), 2 lies again and is slower, so it never merges with band 0. */
const stickyAx = (i: number) => i % 2;
define('mcafee_sticky', {
  plan(h, e, _p, rng) { e.d.tg = rng.shuffle(h.targets().map((t) => t.id)); },
  tick(h, e, p, t) {
    const n = Math.round(p.count), segs = Math.ceil(p.live / STEP);
    for (let j = 0; j < segs; j++) {
      if (e.d.k[j]) continue;
      // Each step of the path is decided a little ahead, so every client moves the band the same way.
      if (t < p.tele + j * STEP - LEAD) return;
      const ts = h.targets(), tg = e.d.tg || [], v: number[] = [];
      for (let i = 0; i < n; i++) {
        const q = ts.find((z) => z.id === tg[i % Math.max(1, tg.length)]) ?? (ts.length ? ts[i % ts.length] : null);
        v.push(round1(stickyAx(i) === 0 ? (q ? q.y : H / 2) : (q ? q.x : W / 2)));
      }
      h.patch(e, j, v);
    }
  },
  make(e, p, rng) {
    const n = Math.round(p.count), segs = Math.ceil(p.live / STEP);
    const bands = Array.from({ length: n }, (_, i) => {
      const ax = stickyAx(i), L = ax === 0 ? H : W, len = ax === 0 ? W : H;
      // A lying band (ax 0 here) gets a wider gap, as the arena is wider than high (house rule, LYING in config/game.ts).
      const gh = wide(p.gap, ax === 0 ? 1 : 0) / 2, m = gh + 6;
      return { ax, L, len, gh, m, start: rng.int(0, 1) ? p.th + 2 : L - p.th - 2, c0: rng.range(m, len - m), dir: rng.sign(), k: i === 2 ? 0.6 : 1 };
    });
    const pos = (b: (typeof bands)[0], i: number, s: number) => {
      let at = b.start, want = b.start;
      for (let j = 0; j < segs && j * STEP < s; j++) {
        const k = e.d.k[j];
        if (k && k[i] !== undefined) want = clamp(k[i], p.th + 2, b.L - p.th - 2);
        const step = p.v * b.k * Math.min(STEP, s - j * STEP);
        at += clamp(want - at, -step, step);
      }
      return at;
    };
    return {
      dur: p.tele + p.live + 0.15,
      sample(t, f) {
        const s = t - p.tele;
        bands.forEach((b, i) => {
          const st = s < 0 ? Tele : s < p.live ? Live : Fade, k = s < 0 ? t / p.tele : s < p.live ? s : (s - p.live) / 0.15;
          if (st === Fade && k >= 1) return;
          const at = s < 0 ? b.start : pos(b, i, Math.min(s, p.live));
          const c = fold(b.c0 + b.dir * p.drift * clamp(s, 0, p.live), b.m, b.len - b.m);
          solidParts(b.len, [{ c, h: b.gh }], (cc, hh) => axRect(f, b.ax, cc, at, hh, p.th, st, k, 'wall'));
        });
      },
    };
  },
});
draftModule('mcafee_sticky', {
  sizes: ['normal', 'heavy'], excl: ['lane'], noMirror: true, cd: 6,
  knobs: { tele: [1.4, 1.1], count: { size: [1, 2, 3] }, v: [30, 44], th: 11, gap: 66, drift: 18, live: 6.5 },
});
draft({
  boss, id: 'sticky', name: 'Sticky Banner', kind: 'new', cls: 'chase',
  idea: 'Баннер во всю ширину с одной дыркой «закрыть» медленно едет за игроком по его строке (в обычной ещё и сайдбар по столбцу), а дырка ползёт вдоль баннера. Это стена-преследователь: от неё не уехать насовсем, нужно поймать дырку и пропустить баннер через себя.',
  move: { mod: 'mcafee_sticky' },
});

// ---- Spin to Win: a prize wheel of slices around the boss spins, slows down, stops, and every second slice strikes.
define('mcafee_wheel', {
  make(e, p, rng, ctx) {
    const count = Math.round(p.count), n = Math.round(p.slices), tele = p.spin + p.arm, sl = TAU / n;
    const spins = Array.from({ length: count }, () => ({ a: rng.angle(), d: rng.sign() }));
    return {
      dur: (count - 1) * p.every + tele + p.live + 0.15,
      sample(t, f) {
        const b = ctx.boss(e.bi, e.t + t); // the wheel turns around the boss and goes with it
        spins.forEach((w, i) => strike(t - i * p.every, tele, p.live, 0.15, (s, k) => {
          const u = s === Tele ? clamp01((k * tele) / p.spin) : 1;
          const a = w.a - w.d * (1 - u) * (1 - u) * p.turns * TAU;
          // Faint while it spins, darkens only after it has stopped (as Freezing Cut).
          const q = s === Tele ? (u < 1 ? 0.12 * u : 0.15 + 0.85 * clamp01((k * tele - p.spin) / p.arm)) : k;
          for (let j = 0; j < n; j += 2) f.sector(b.x, b.y, 540, a + j * sl, sl, s, q);
        }));
      },
    };
  },
});
draftModule('mcafee_wheel', {
  sizes: ['normal', 'heavy'], pace: 'every', excl: ['beam', 'safe'], noMirror: true, cd: 4,
  knobs: { spin: [1.5, 1.15], arm: [0.6, 0.45], live: 0.25, slices: 8, turns: 1.3, count: { size: [1, 2, 3] }, every: [2.6, 1.95] },
});
draft({
  boss, id: 'wheel', name: 'Spin to Win', kind: 'new', cls: 'screen',
  idea: 'Колесо скидок из 8 долей вокруг босса крутится, замедляется и встаёт, после чего бьёт каждая вторая доля: половина экрана. Ответ один: поймать пустую долю, а ближе к боссу доли узкие и перескочить проще, так что атака тянет к кругам вокруг босса.',
  move: { mod: 'mcafee_wheel' },
});

// ---- Drag and Drop: a solid window is dragged across the arena into the recycle bin at the far wall.
// The window does not hurt, it shoves cars; the bin strikes when the window arrives.
define('mcafee_drag', {
  make(_e, p, rng) {
    const count = Math.round(p.count), ax = rng.int(0, 1), side = rng.int(0, 1);
    const L = ax === 0 ? W : H, len = ax === 0 ? H : W;
    const ha = (ax === 0 ? p.w : p.h) / 2, hc = (ax === 0 ? p.h : p.w) / 2;
    const T = (L - p.bin - 2 * ha - 2) / p.v;
    // Lanes: one per equal band across, in a random order, so windows of one cast never overlap.
    const band = len / count;
    const order = rng.shuffle(Array.from({ length: count }, (_, i) => i));
    const ws = order.map((b, i) => ({
      c: clamp((b + 0.5) * band + rng.range(-0.15, 0.15) * band, hc + 4, len - hc - 4), t0: i * p.every, v: rng.int(0, 7),
    }));
    const at = (d: number) => (side ? L - d : d);
    return {
      dur: (count - 1) * p.every + p.tele + T + p.live + 0.15,
      sample(t, f) {
        for (const w of ws) {
          const s = t - w.t0;
          if (s < 0) continue;
          const m = s - p.tele;
          strike(s, p.tele + T, p.live, 0.15, (st, k) => axRect(f, ax, at(L - p.bin / 2), w.c, p.bin / 2, hc + 10, st, k, 'zone'));
          if (m >= T) continue; // dropped into the bin
          const al = at(ha + 1 + p.v * Math.max(0, m));
          const x = ax === 0 ? al : w.c, y = ax === 0 ? w.c : al;
          if (m < 0) {
            const k = s / p.tele;
            f.mark('window', { x, y, x2: p.w, y2: p.h, p: Math.max(0.06, k), v: w.v });
            dots(f, 10, k, (u) => { const d = at(ha + 1 + u * p.v * T); return ax === 0 ? [d, w.c] : [w.c, d]; });
            continue;
          }
          f.mark('window', { x, y, x2: p.w, y2: p.h, p: 1, v: w.v });
          f.solid(x, y, p.w / 2, p.h / 2);
        }
      },
    };
  },
});
draftModule('mcafee_drag', {
  sizes: ['back', 'normal'], pace: 'every', excl: ['bounds', 'force'], noMirror: true, cd: 6,
  knobs: { tele: [1.2, 0.9], count: { size: [1, 2, 3] }, every: [1.5, 1.1], v: [36, 50], w: 104, h: 62, bin: 46, live: 0.3 },
});
draft({
  boss, id: 'drag', name: 'Drag and Drop', kind: 'new', cls: 'force',
  idea: 'Твёрдое окно медленно тащат через арену в корзину у дальней стены. Окно не ранит, а толкает машину перед собой, и когда оно доезжает, корзина бьёт. Единственная атака, где опасна не фигура, а то, куда тебя сдвинули: уйди вбок с его пути.',
  move: { mod: 'mcafee_drag' },
});

// ---- Free Gift: a gift box lands above a player and pops; confetti flies up and falls down the screen on arcs shown ahead.
define('mcafee_gift', {
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) {
      if (e.d.k[i] || t < i * p.every) continue;
      const tg = pickTarget(h, h.rng), b = h.boss(e.bi, h.now);
      const to = tg ? ahead(tg, 0.6) : [h.rng.range(60, W - 60), H / 2];
      // Above the player, so the confetti comes down through where they are.
      h.patch(e, i, [round1(b.x), round1(b.y), round1(clamp(to[0] + h.rng.range(-20, 20), 30, W - 30)), round1(clamp(to[1] - 60, 26, 120))]);
    }
  },
  make(e, p) {
    const count = Math.round(p.count), n = Math.round(p.n);
    const ang = Array.from({ length: n }, (_, j) => -Math.PI + 0.35 + (j * (Math.PI - 0.7)) / Math.max(1, n - 1));
    // Up and out, then down with gravity, never faster than `fall` (paper flutters).
    const at = (x0: number, y0: number, j: number, q: number): [number, number] => {
      const vx = Math.cos(ang[j]) * p.v, vy = Math.sin(ang[j]) * p.v, c = Math.min(q, Math.max(0, (p.fall - vy) / p.g));
      return [x0 + vx * q, y0 + vy * c + 0.5 * p.g * c * c + p.fall * (q - c)];
    };
    return {
      dur: (count - 1) * p.every + p.fly + p.tele + p.life,
      sample(t, f) {
        for (let i = 0; i < count; i++) {
          const k = e.d.k[i], s = t - i * p.every;
          if (!k || s < 0) continue;
          if (s < p.fly) {
            const u = s / p.fly;
            f.mark('lob', { x: k[0] + (k[2] - k[0]) * u, y: k[1] + (k[3] - k[1]) * u - Math.sin(u * Math.PI) * 26, r: 5, p: u });
            f.circle(k[2], k[3], 14, Tele, 0.02, 'zone');
            continue;
          }
          const g = s - p.fly;
          strike(g, p.tele, 0.14, 0.15, (st, z) => f.circle(k[2], k[3], 14, st, z, 'zone'));
          if (g < p.tele) {
            for (let j = 0; j < n; j++) dots(f, 9, g / p.tele, (u) => at(k[2], k[3], j, u * 2.4));
            continue;
          }
          const q = g - p.tele;
          if (q > p.life) continue;
          for (let j = 0; j < n; j++) {
            const [x, y] = at(k[2], k[3], j, q);
            if (q < p.life - 0.25) f.bullet(x, y, p.r, q);
            else if (x > -10 && x < W + 10 && y < H + 10) f.circle(x, y, p.r, Fade, (q - p.life + 0.25) / 0.25, 'bullet');
          }
        }
      },
    };
  },
});
draftModule('mcafee_gift', {
  sizes: ['back', 'normal'], pace: 'every',
  knobs: { tele: [1.1, 0.85], fly: 0.6, count: { size: [1, 2, 3] }, every: [1.2, 0.8], n: 7, v: [40, 50], g: [55, 66], fall: 44, life: 4.2, r: { size: [5, 5.5, 6] } },
});
draft({
  boss, id: 'gift', name: 'Free Gift', kind: 'new', cls: 'small',
  idea: 'Над игроком падает «подарок» и лопается: семь кусков конфетти взлетают веером и медленно сыплются вниз по экрану. Это единственные снаряды с траекторией-дугой, и все дуги нарисованы точками заранее: видно, где будет просвет.',
  move: { mod: 'mcafee_gift' },
});

// ---- One More Thing: closing a pop-up opens two more next to it. Each window slams (hits) and then blocks.
define('mcafee_hydra', {
  plan(h, e, p, rng) {
    const ts = rng.shuffle(h.targets().slice()), v: number[] = [];
    for (let i = 0; i < Math.round(p.roots); i++) {
      const tg = ts.length ? ts[i % ts.length] : null;
      const at = tg ? ahead(tg, 1) : [rng.range(60, W - 60), rng.range(50, H - 50)];
      v.push(round1(clamp(at[0] + rng.range(-40, 40), p.w / 2 + 4, W - p.w / 2 - 4)), round1(clamp(at[1] + rng.range(-30, 30), p.h / 2 + 4, H - p.h / 2 - 4)));
    }
    e.d.k[0] = v;
  },
  make(e, p, rng) {
    const gens = Math.round(p.gens), hw = p.w / 2, hh = p.h / 2;
    const roots = e.d.k[0]?.length ? e.d.k[0] : [round1(rng.range(60, W - 60)), round1(rng.range(50, H - 50))];
    type Win = { x: number; y: number; t0: number; v: number };
    const wins: Win[] = [];
    let cur: Win[] = [];
    for (let i = 0; i < roots.length; i += 2) cur.push({ x: roots[i], y: roots[i + 1], t0: p.tele + (i / 2) * 0.3, v: rng.int(0, 7) });
    for (let g = 0; g < gens; g++) {
      wins.push(...cur);
      if (g === gens - 1) break;
      const next: Win[] = [];
      for (const w of cur) {
        // Two children on both sides of the parent, slamming the moment it closes.
        const across = rng.chance(0.5);
        for (const d of [-1, 1]) next.push({
          x: clamp(w.x + (across ? d * p.w * 1.1 : rng.range(-12, 12)), hw + 4, W - hw - 4),
          y: clamp(w.y + (across ? rng.range(-10, 10) : d * p.h * 1.15), hh + 4, H - hh - 4),
          t0: w.t0 + p.live, v: rng.int(0, 7),
        });
      }
      cur = next;
    }
    return {
      dur: Math.max(...wins.map((w) => w.t0)) + p.live + 0.3,
      sample(t, f) {
        for (const w of wins) {
          strike(t - w.t0 + p.tele, p.tele, 0.16, 0.12, (q, k) => f.rect(w.x, w.y, hw, hh, 0, q, k, 'zone'));
          const a = t - w.t0;
          if (a < 0 || a > p.live + 0.3) continue;
          const out = clamp01((a - p.live) / 0.3);
          f.mark('window', { x: w.x, y: w.y, x2: p.w, y2: p.h, p: out > 0 ? 1 - out : clamp01(a / 0.12), v: w.v });
          if (a > 0.16 && a < p.live) f.solid(w.x, w.y, hw, hh);
        }
      },
    };
  },
});
draftModule('mcafee_hydra', {
  sizes: ['back', 'normal'], excl: ['bounds'], noMirror: true, cd: 6,
  knobs: { tele: [1.0, 0.75], roots: { size: [1, 2, 2] }, gens: { size: [2, 2, 3] }, live: 1.9, w: 52, h: 36 },
});
draft({
  boss, id: 'hydra', name: 'One More Thing', kind: 'new', cls: 'flash',
  idea: 'Окно захлопывается рядом с игроком, стоит пару секунд, а закрываясь, открывает два новых по бокам от себя: 3, 6 или 14 окон за атаку. Спам растёт деревом от точки, и опасно стоять вплотную к окну, которое вот-вот закроется.',
  move: { mod: 'mcafee_hydra' },
});

// =====================================================================================================================
// B. Variants of the attacks this boss has
// =====================================================================================================================

// ---- Subscription Expired (popups with cascade): a copy with two things that the module cannot do.
// from: 0 the cascade from a random corner (as now), 1 a stack thrown from the boss at a player, 2 corner to corner across the arena.
// bang: windows close with a second strike around them (the heavy size gets its threat back).
define('mcafee_cascade', {
  plan(h, e, p, rng) {
    const v: number[] = [], n = Math.round(p.count), hw = p.w / 2, hh = p.h / 2;
    const put = (x: number, y: number) => v.push(round1(clamp(x, hw + 4, W - hw - 4)), round1(clamp(y, hh + 4, H - hh - 4)));
    if (p.from === 1) {
      const b = h.boss(e.bi, h.now), tg = pickTarget(h, rng);
      const a = tg ? Math.atan2(tg.y - b.y, tg.x - b.x) : rng.angle();
      for (let i = 0; i < n; i++) put(b.x + Math.cos(a) * (40 + i * 44), b.y + Math.sin(a) * (40 + i * 44));
    } else if (p.from === 2) {
      const flip = rng.chance(0.5);
      for (let i = 0; i < n; i++) {
        const u = n > 1 ? i / (n - 1) : 0.5;
        put(hw + 4 + u * (W - p.w - 8), flip ? H - hh - 4 - u * (H - p.h - 8) : hh + 4 + u * (H - p.h - 8));
      }
    } else {
      const dx = rng.sign(), dy = rng.sign();
      const x0 = dx > 0 ? rng.range(hw + 8, W / 3) : rng.range((W * 2) / 3, W - hw - 8), y0 = dy > 0 ? hh + 12 : H - hh - 12;
      for (let i = 0; i < n; i++) put(x0 + dx * i * 46, y0 + dy * i * 27);
    }
    e.d.k[0] = v;
  },
  make(e, p, rng) {
    const v = e.d.k[0] || [], o = rng.int(0, 5), bang = p.bang ? 0.6 : 0;
    return {
      dur: p.tele + (v.length / 2) * p.every + p.live + 0.3,
      sample(t, f) {
        for (let i = 0; i < v.length; i += 2) {
          const s = t - (i / 2) * p.every, x = v[i], y = v[i + 1];
          strike(s, p.tele, 0.16, 0.12, (q, k) => f.rect(x, y, p.w / 2, p.h / 2, 0, q, k, 'zone'));
          const a = s - p.tele;
          // The closing bang covers the window and a margin around it: whoever hugs it is hit.
          if (bang) strike(a - p.live + bang, bang, 0.16, 0.12, (q, k) => f.rect(x, y, p.w / 2 + 12, p.h / 2 + 12, 0, q, k, 'zone'));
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
draftModule('mcafee_cascade', {
  sizes: ['back', 'normal'], pace: 'every', excl: ['bounds'], noMirror: true, cd: 6,
  knobs: { tele: [1.05, 0.75], count: { size: [4, 6, 8] }, every: [0.32, 0.2], live: 4.4, w: { size: [47, 55, 62] }, h: { size: [31, 36, 41] }, from: 0, bang: 0 },
});
draft({
  boss, id: 'popups_thrown', name: 'Subscription Expired: Thrown Stack', kind: 'variant', cls: 'flash',
  idea: 'Лесенка окон летит не из угла, а от босса прямо в игрока, одно за другим по линии. Из «мешает где-то» становится «идёт на тебя»: нужно шагнуть с линии вбок.',
  move: { mod: 'mcafee_cascade', knobs: { from: 1 } },
});
draft({
  boss, id: 'popups_split', name: 'Subscription Expired: Split Screen', kind: 'variant', cls: 'screen',
  idea: 'Окна встают по диагонали из угла в угол и режут арену на два треугольника на 4 с. Нужно заранее решить, на какой стороне остаться.',
  move: { mod: 'mcafee_cascade', knobs: { from: 2, count: { size: [6, 8, 9] } } },
});
draft({
  boss, id: 'popups_bang', name: 'Subscription Expired: Closing Bang', kind: 'variant', cls: 'flash',
  idea: 'Окна закрываются со вторым ударом по самому окну и полоске 12 px вокруг. Прятаться вплотную к окну опасно, и у тяжёлой появляется смысл: она начинает угрожать.',
  move: { mod: 'mcafee_cascade', sizes: ['back', 'normal', 'heavy'], knobs: { bang: 1 } },
});
draft({
  boss, id: 'popups_big', name: 'Subscription Expired: Big Windows', kind: 'variant', cls: 'screen',
  idea: 'Окон вдвое меньше, но каждое почти вдвое крупнее: лесенка становится толстой стеной из перекрывающихся окон.',
  move: { mod: 'popups', knobs: { cascade: 1, count: { size: [2, 3, 4] }, w: { size: [84, 92, 100] }, h: { size: [54, 60, 66] } } },
});
draft({
  boss, id: 'popups_swarm', name: 'Subscription Expired: Window Swarm', kind: 'variant', cls: 'small',
  idea: 'Много маленьких окон, раскиданных по всей арене: не стена, а лабиринт из столбиков, между которыми прокладываешь путь.',
  move: { mod: 'popups', knobs: { cascade: 0, count: { size: [8, 11, 14] }, w: { size: [30, 32, 34] }, h: { size: [21, 22, 23] } } },
});

// ---- Banner Carousel (belts): a copy where the directions of the rows and the rhythm are knobs.
// dirs: 0 rows alternate (as now), 1 all one way, 2 each row a random way. stop > 0: the carousel moves for `run` s, then stands for `stop` s.
define('mcafee_belts', {
  make(_e, p, rng) {
    const ax = p.axis < 0 ? rng.int(0, 1) : p.axis;
    const L = ax === 0 ? W : H, len = ax === 0 ? H : W;
    const rows = Math.round(p.rows * (ax === 0 ? 1 : 1.5)), rh = len / rows, d0 = rng.sign();
    // With pauses the belts move only part of the time: fewer items, so the attack is not longer than the plain one.
    const share = p.stop > 0 ? p.run / (p.run + p.stop) : 1;
    const belts = Array.from({ length: rows }, (_, i) => {
      const v = p.v * rng.range(0.82, 1.18), items: { at: number; w: number; k: number }[] = [];
      if (!(p.push > 0 && i % 2 === 1)) for (let at = rng.range(0, p.gap * 0.6); at < p.live * v * share;) {
        const w = Math.round(p.iw * rng.range(1 - p.vary, 1 + p.vary));
        items.push({ at, w, k: rng.int(0, 5) });
        at += w + p.gap * rng.range(0.85, 1.25);
      }
      const d = p.dirs === 1 ? d0 : p.dirs === 2 ? rng.sign() : d0 * (i % 2 ? -1 : 1);
      return { c: (i + 0.5) * rh, d, v, items };
    });
    const cyc = p.run + p.stop;
    const clock = (s: number) => (p.stop > 0 ? Math.floor(s / cyc) * p.run + Math.min(s - Math.floor(s / cyc) * cyc, p.run) : s);
    const real = (c: number) => (p.stop > 0 ? c + Math.floor(c / p.run) * p.stop : c);
    const hc = Math.round(Math.min(rh / 2 - 8, 17));
    const last = Math.max(p.live, ...belts.map((b) => { const q = b.items[b.items.length - 1]; return q ? real((L + q.at + q.w) / b.v) : 0; }));
    const flow = (f: Frame, along: number, b: (typeof belts)[0], k: number, r: number) =>
      f.mark('flow', ax === 0 ? { x: along, y: b.c, x2: b.d, y2: 0, p: k, r } : { x: b.c, y: along, x2: 0, y2: b.d, p: k, r });
    return {
      dur: p.tele + last,
      sample(t, f) {
        const s = t - p.tele, n = ax === 0 ? 5 : 3, c = clock(Math.max(0, s));
        for (const b of belts) {
          if (s < 0) {
            const k = t / p.tele;
            for (let i = 0; i < n; i++) flow(f, (L * (i + 0.5)) / n, b, k, p.push ? 2 : 1);
            if (b.items.length) axRect(f, ax, b.d > 0 ? 3 : L - 3, b.c, 3, hc, Tele, k, 'strip');
            continue;
          }
          if (p.push && s < p.live) {
            const g = b.d * p.push * clamp01(s / 0.5);
            if (ax === 0) f.strip(W / 2, b.c, W / 2, rh / 2, g, 0); else f.strip(b.c, H / 2, rh / 2, H / 2, 0, g);
          }
          for (const q of b.items) {
            const d = b.v * c - q.at - q.w / 2;
            if (d < -q.w / 2 || d > L + q.w / 2) continue;
            axRect(f, ax, b.d > 0 ? d : L - d, b.c, q.w / 2, hc, Live, 9, p.st, q.k);
          }
        }
      },
    };
  },
});
draftModule('mcafee_belts', {
  excl: ['lane', 'force'], noMirror: true, cd: 6,
  knobs: { tele: [1.4, 1], rows: { size: [2, 3, 4] }, v: [26, 46], push: 0, iw: { size: [58, 67, 77] }, gap: { size: [107, 98, 89] }, vary: 0.3, live: { size: [7, 9, 11] }, axis: 0, st: 'banner', dirs: 0, stop: 0, run: 1 },
});
draft({
  boss, id: 'belts_oneway', name: 'Banner Carousel: One Way', kind: 'variant', cls: 'bands',
  idea: 'Все ряды едут в одну сторону. Можно ехать вместе с потоком и пересекать ряды наискось, а против потока каждый ряд проходит вдвое быстрее и опаснее.',
  move: { mod: 'mcafee_belts', knobs: { dirs: 1 } },
});
draft({
  boss, id: 'belts_random', name: 'Banner Carousel: Random Ways', kind: 'variant', cls: 'bands',
  idea: 'Каждый ряд в случайную сторону: иногда два соседних ряда идут вместе и образуют широкую реку, иногда навстречу. Узор приходится читать каждый раз заново.',
  move: { mod: 'mcafee_belts', knobs: { dirs: 2 } },
});
draft({
  boss, id: 'belts_ticks', name: 'Banner Carousel: Ticks', kind: 'variant', cls: 'bands',
  idea: 'Карусель как на сайте: баннеры сдвигаются на шаг и стоят почти секунду. Ряды переходишь в паузу, а пока они едут, ждёшь в зазоре.',
  move: { mod: 'mcafee_belts', knobs: { stop: 0.8, run: 1, v: [40, 62] } },
});
draft({
  boss, id: 'belts_vertical', name: 'Banner Carousel: Columns', kind: 'variant', cls: 'bands',
  idea: 'Баннеры едут столбцами сверху вниз и снизу вверх. Путь короче (252 px вместо 448), рядов больше, ритм чаще.',
  move: { mod: 'belts', knobs: { axis: 1, st: 'banner', push: 0 } },
});
draft({
  boss, id: 'belts_billboards', name: 'Banner Carousel: Billboards', kind: 'variant', cls: 'bands',
  idea: 'Длинные редкие баннеры ровным шагом: дыр мало, но они широкие, проезд надо ждать и выбирать заранее.',
  move: { mod: 'belts', knobs: { axis: 0, st: 'banner', push: 0, iw: { size: [110, 120, 130] }, gap: { size: [150, 140, 130] }, vary: 0 } },
});
draft({
  boss, id: 'belts_ticker', name: 'Banner Carousel: Spam Ticker', kind: 'variant', cls: 'small',
  idea: 'Короткие квадратные баннеры частой неровной цепочкой: дыр много, но узких, ряд переходишь «в щель», а не ждёшь окна.',
  move: { mod: 'belts', knobs: { axis: 0, st: 'banner', push: 0, iw: { size: [28, 32, 36] }, gap: { size: [62, 58, 54] }, vary: 0.5 } },
});

// ---- Toolbars (bounce with a tail): a copy where the launch directions and the tail growth are knobs.
// dirs: 0 random diagonals (as now), 1 all in one direction (a formation), 2 aimed at a player. grow: the tail grows from nothing to 3x.
const offAxis = (q: number) => {
  // At least 0.4 rad away from the axes, or it bounces along one line forever.
  const m = ((q % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
  return q - m + clamp(m, 0.4, Math.PI / 2 - 0.4);
};
define('mcafee_bounce', {
  plan(h, e, _p, rng) {
    const b = h.boss(e.bi, h.now), tg = pickTarget(h, rng);
    e.d.k[0] = [Math.round((tg ? Math.atan2(tg.y - b.y, tg.x - b.x) : rng.angle()) * 100) / 100];
  },
  make(e, p, rng, ctx) {
    const n = Math.round(p.n), tail = Math.round(p.tail);
    const b = ctx.boss(e.bi, e.t + p.tele);
    const a0 = rng.angle(), aim = e.d.k[0]?.[0] ?? 0.7;
    const rand = () => Math.floor(rng.next() * 4) * (Math.PI / 2) + rng.range(0.45, 1.12);
    const first = rand();
    const obj = Array.from({ length: n }, (_, i) => {
      const own = rand();
      const a = p.dirs === 1 ? first : p.dirs === 2 ? offAxis(aim + (i - (n - 1) / 2) * 0.3) : i === 0 ? first : own;
      return { a, x: b.x + Math.cos(a0 + (i * TAU) / n) * 30, y: b.y + Math.sin(a0 + (i * TAU) / n) * 30, v: i % 4 };
    });
    const stop = 0.95;
    const clock = (s: number) => {
      if (!p.fire) return s;
      const c = p.fire + stop, i = Math.floor(s / c);
      return i * p.fire + Math.min(s - i * c, p.fire);
    };
    const at = (o: (typeof obj)[0], q: number): [number, number] =>
      [fold(o.x + Math.cos(o.a) * p.v * q, p.r, W - p.r), fold(o.y + Math.sin(o.a) * p.v * q, p.r, H - p.r)];
    return {
      dur: p.tele + p.live + 0.4,
      sample(t, f) {
        for (const o of obj) {
          if (t < p.tele) {
            const k = t / p.tele;
            f.circle(o.x, o.y, p.r, Tele, k, p.st, o.v);
            dots(f, 12, k, (u) => at(o, u * 1.6));
            continue;
          }
          const s = Math.min(t - p.tele, p.live), q = clock(s);
          const [x, y] = at(o, q);
          const end = t - p.tele - p.live;
          const tl = p.grow ? Math.round(tail * 3 * clamp01(s / p.live)) : tail;
          f.circle(x, y, p.r, end > 0 ? Fade : Live, end > 0 ? end / 0.4 : 9, p.st, o.v);
          for (let j = 1; j <= tl; j++) {
            if (q - j * 0.07 < 0) break;
            const [tx, ty] = at(o, q - j * 0.07);
            f.circle(tx, ty, p.r * (1 - (j / (tl + 1)) * 0.55), end > 0 ? Fade : Live, end > 0 ? end / 0.4 : 9, 'tail');
          }
          if (p.fire && end <= 0) {
            const c = p.fire + stop, z = s - Math.floor(s / c) * c - p.fire;
            if (z > 0) strike(z, 0.65, 0.18, 0.12, (st, k) => { f.beam(0, y, W, y, p.w, st, k); f.beam(x, 0, x, H, p.w, st, k); });
          }
        }
      },
    };
  },
});
draftModule('mcafee_bounce', {
  cd: 4,
  knobs: { tele: [1, 0.75], n: { size: [1, 2, 3] }, v: [42, 70], r: { size: [9, 11, 12] }, live: 7.8, fire: 0, w: { size: [6, 7, 8] }, tail: { size: [4, 6, 7] }, st: 'logo', dirs: 0, grow: 0 },
});
draft({
  boss, id: 'bounce_formation', name: 'Toolbars: Formation', kind: 'variant', cls: 'bands',
  idea: 'Все тулбары вылетают в одну сторону и отскакивают синхронно, как один строй. Читается как одна движущаяся фигура: видно её целиком и проще обойти, но она шире.',
  move: { mod: 'mcafee_bounce', knobs: { dirs: 1 } },
});
draft({
  boss, id: 'bounce_aimed', name: 'Toolbars: Aimed Launch', kind: 'variant', cls: 'chase',
  idea: 'Первый отрезок пути направлен в игрока (с поправкой от осей), дальше обычные отскоки. Первые секунды нужно уходить с линии, потом это обычные тулбары.',
  move: { mod: 'mcafee_bounce', knobs: { dirs: 2 } },
});
draft({
  boss, id: 'bounce_grow', name: 'Toolbars: Growing', kind: 'variant', cls: 'small',
  idea: 'Хвост растёт от нуля до втрое длиннее нынешнего: атака начинается с безобидного мячика и к концу становится змеёй через полэкрана. Угроза нарастает, а не стоит на месте.',
  move: { mod: 'mcafee_bounce', knobs: { grow: 1 } },
});
draft({
  boss, id: 'bounce_snake', name: 'Toolbars: Long Snake', kind: 'variant', cls: 'bands',
  idea: 'Хвост сразу длинный, около секунды пути: тулбар превращается в отскакивающую змею, которая сама себе перекрывает арену.',
  move: { mod: 'bounce', knobs: { fire: 0, st: 'logo', tail: { size: [14, 18, 22] } } },
});
draft({
  boss, id: 'bounce_big', name: 'Toolbars: Big Logos', kind: 'variant', cls: 'small',
  idea: 'Значки вдвое крупнее и медленнее, хвост короткий: не змея, а тяжёлые шары, которые видно издалека.',
  move: { mod: 'bounce', knobs: { fire: 0, st: 'logo', tail: 3, r: { size: [18, 20, 22] }, v: [30, 44] } },
});
draft({
  boss, id: 'bounce_fire', name: 'Toolbars: Turret', kind: 'variant', cls: 'flash',
  idea: 'Тулбар с хвостом время от времени встаёт и бьёт крестом по своим осям, как у Defrag. Кроме обхода хвоста нужно не стоять с ним на одной линии.',
  move: { mod: 'bounce', knobs: { fire: 2.2, st: 'logo', tail: { size: [4, 6, 7] } } },
});

// ---- Stalker Zone ("are you still there?"): a copy where the place they come from and who they hunt are knobs.
// from: 0 out of the boss (as now), 1 behind its player. focus: all on one player instead of shared.
define('mcafee_stalker', {
  tick(h, e, p, t) {
    if (e.d.k[-1] || t < 0) return;
    e.d.k[-1] = [1]; // host-local flag, not broadcast
    const b = h.boss(e.bi, h.now), all = h.rng.shuffle(h.targets()), n = Math.round(p.n);
    const ts = p.focus && all.length ? [all[0]] : all;
    for (let i = 0; i < n; i++) {
      const tg = ts.length ? ts[i % ts.length] : null;
      let x: number, y: number, a: number;
      if (p.from && tg) {
        // Behind the car, a bit to the side for the second one.
        const back = tg.a + Math.PI + (Math.floor(i / ts.length) % 2 ? 0.6 : 0);
        x = tg.x + Math.cos(back) * 100; y = tg.y + Math.sin(back) * 100;
        a = Math.atan2(tg.y - y, tg.x - x);
      } else {
        a = (tg ? Math.atan2(tg.y - b.y, tg.x - b.x) : h.rng.angle()) + (n > 1 ? (i / (n - 1) - 0.5) * 3 : h.rng.range(-0.6, 0.6));
        x = b.x + Math.cos(a) * 30; y = b.y + Math.sin(a) * 30;
      }
      h.spawn(e, 'stalker', clamp(x, 14, W - 14), clamp(y, 14, H - 14), a,
        { r: p.r, v: p.v, turn: p.turn || 3, life: p.live, tele: p.tele, trail: p.trail || 0, target: tg?.id ?? '' });
    }
  },
  make: (_e, p) => ({ dur: p.tele + p.live + (p.trail || 0) + 0.4, sample() {} }),
});
draftModule('mcafee_stalker', {
  sizes: ['back', 'normal'], excl: ['chase'], noMirror: true, cd: 5,
  knobs: { tele: 1, n: { size: [1, 2, 3] }, r: { size: [22, 26, 30] }, v: [34, 52], live: 8.2, from: 0, focus: 0 },
});
draft({
  boss, id: 'stalker_behind', name: 'Stalker Zone: Behind You', kind: 'variant', cls: 'chase',
  idea: 'Зона появляется в 100 px позади машины, а не у босса. Сразу есть погоня: нельзя спокойно отъехать, пока она медленно ползёт через арену.',
  move: { mod: 'mcafee_stalker', knobs: { from: 1 } },
});
draft({
  boss, id: 'stalker_focus', name: 'Stalker Zone: Focus', kind: 'variant', cls: 'chase',
  idea: 'Все зоны идут за одним игроком. В соло то же самое, в команде у одного две зоны с разных сторон, остальные свободны и могут ему помочь (увести, отвлечь другие атаки).',
  move: { mod: 'mcafee_stalker', knobs: { focus: 1 } },
});
draft({
  boss, id: 'stalker_drifter', name: 'Stalker Zone: Drifter', kind: 'variant', cls: 'chase',
  idea: 'Зона поворачивает втрое медленнее и проскакивает мимо, как тяжёлая баржа. Её можно обмануть резким поворотом, а не просто убегать.',
  move: { mod: 'stalker', knobs: { turn: [0.8, 1.1] } },
});
draft({
  boss, id: 'stalker_fog', name: 'Stalker Zone: Fog', kind: 'variant', cls: 'screen',
  idea: 'Одна огромная медленная зона радиусом 40-46 px: убежать легко, но она отрезает большой кусок арены, и вокруг неё приходится объезжать.',
  move: { mod: 'stalker', knobs: { n: 1, r: { size: [40, 46, 52] }, v: [24, 34] } },
});
draft({
  boss, id: 'stalker_swarm', name: 'Stalker Zone: Swarm', kind: 'variant', cls: 'small',
  idea: 'Три-четыре маленькие зоны вместо одной-двух: стая, которая обходит с разных сторон, и между ними можно проскочить.',
  move: { mod: 'stalker', knobs: { n: { size: [3, 4, 5] }, r: { size: [11, 12, 13] } } },
});
draft({
  boss, id: 'stalker_slime', name: 'Stalker Zone: Slime', kind: 'variant', cls: 'chase',
  idea: 'Зона оставляет за собой след, который бьёт полтора секунды. Погоня рисует на арене стены, так что убегать по кругу нельзя: упрёшься в свой же след.',
  move: { mod: 'stalker', knobs: { trail: { size: [1.2, 1.6, 2] } } },
});

// ---- Bullet Stream: new faces made only with the knobs of the module (the existing versions of 8 bosses are listed in docs/drafts/mcafee.md).
// Bullet Stream counts its length to the farthest corner. With 3-5 slow bullets none may fly that way, and the screen is empty
// for seconds before the budget comes back. This wrapper only trims the length to the moment the last bullet is gone.
// Aimed volleys depend on the host's patches, which a client may or may not have at make(): those keep the module's length.
define('mcafee_stream', {
  plan: (h, e, p, rng) => CODE.stream.plan?.(h, e, p, rng),
  tick: (h, e, p, t) => CODE.stream.tick?.(h, e, p, t),
  make(e, p, rng, ctx) {
    const inst = CODE.stream.make(e, p, rng, ctx), f = new Frame();
    let dur = inst.dur;
    if (p.aim !== 'player') for (let t = inst.dur; t > p.tele + 0.5; t -= 0.1) {
      f.reset();
      inst.sample(t, f);
      if (f.haz.length) { dur = Math.min(inst.dur, t + 0.15); break; }
    }
    return { dur, sample: inst.sample };
  },
});
draftModule('mcafee_stream', { ...MODULES.stream });
draft({
  boss, id: 'stream_big', name: 'Bullet Stream: Big Balls', kind: 'variant', cls: 'small',
  idea: 'Пули вдвое крупнее, вдвое реже и медленнее (как пример автора с дождём). Те же кольца, но это уже не «найди щель», а «обойди шары».',
  move: { mod: 'mcafee_stream', knobs: { n: { size: [3, 4, 5] }, r: { size: [9, 10, 11] }, v: [26, 40] } },
});
draft({
  boss, id: 'stream_bloom', name: 'Bullet Stream: Bloom', kind: 'variant', cls: 'small',
  idea: 'Пули растут на лету: у босса это точки, у края арены шары радиусом 20-30 px. Кольцо выгодно пересекать рано, пока оно мелкое.',
  move: { mod: 'mcafee_stream', knobs: { n: { size: [8, 10, 12] }, grow: 5, r: 3, v: [30, 44] } },
});
draft({
  boss, id: 'stream_breath', name: 'Bullet Stream: Breath', kind: 'variant', cls: 'small',
  idea: 'Пули улетают на 100-140 px и возвращаются к месту выстрела. Опасна только зона вокруг босса, и она дышит: кольцо надо пропустить дважды, туда и обратно.',
  move: { mod: 'mcafee_stream', knobs: { ret: 7, n: { size: [8, 10, 12] }, v: [44, 60] } },
});
draft({
  boss, id: 'stream_hose', name: 'Bullet Stream: Sprinkler', kind: 'variant', cls: 'bands',
  idea: 'Пули одного залпа выходят по очереди по кругу: получается вращающийся рукав спирали, как поливалка. Не кольцо с дырой, а рукав, который проходит через тебя раз в полторы секунды.',
  move: { mod: 'mcafee_stream', knobs: { n: { size: [12, 14, 16] }, seq: 0.1, step: 0, count: { size: [1, 1, 2] } } },
});
draft({
  boss, id: 'stream_shrapnel', name: 'Bullet Stream: Shrapnel', kind: 'variant', cls: 'small',
  idea: 'Мало крупных пуль, через 1,4 с каждая раскрывается веером на три. Сначала просто, потом вокруг тебя вдруг втрое больше.',
  move: { mod: 'mcafee_stream', knobs: { n: { size: [3, 4, 5] }, r: 6, split: 3, splitT: 1.4 } },
});
draft({
  boss, id: 'stream_wall', name: 'Bullet Stream: Spread Wall', kind: 'variant', cls: 'bands',
  idea: 'Широкий плотный веер в игрока одновременно: стена из пуль с узкими щелями, в которую надо вписаться. Противоположность дробовику Kaspersky (там мало пуль и уходишь вбок).',
  move: { mod: 'mcafee_stream', knobs: { aim: 'player', arc: 2.4, n: { size: [9, 11, 13] }, step: 0, seq: 0 } },
});
draft({
  boss, id: 'stream_pinball', name: 'Bullet Stream: Pinball', kind: 'variant', cls: 'small',
  idea: 'Немного крупных пуль отскакивают от стен, пока не истечёт время: не волна, которая проходит, а несколько шаров, которые остаются на арене 6-7 с.',
  move: { mod: 'mcafee_stream', knobs: { n: { size: [3, 4, 5] }, bounce: 1, r: 6, v: [34, 46] } },
});

// ---- Pistons (edge): a copy that tries to fix "either you were there or not".
// sides 2: teeth from both opposite walls into the slots the other side leaves free; a zigzag corridor stays in the middle.
// near 1: the wall nearest to a player.
define('mcafee_pistons', {
  plan(h, e, p, rng) {
    if (!p.near) return;
    const tg = pickTarget(h, rng);
    if (!tg) return;
    const d = [tg.x, tg.y, W - tg.x, H - tg.y]; // to the left, top, right, bottom wall
    e.d.k[0] = [d.indexOf(Math.min(...d))];
  },
  make(e, p, rng) {
    const r = rng.int(0, 3), side = e.d.k[0]?.[0] ?? (p.side < 0 ? r : p.side), count = Math.round(p.count);
    const horizontal = side === 0 || side === 2; // pistons move along x
    const len = horizontal ? H : W, n = Math.round(horizontal ? p.slots * 0.75 : p.slots), slot = len / n;
    const L = horizontal ? W : H, two = p.sides > 1;
    const depth = two ? L * p.reach : Math.min(p.depth * (horizontal ? 1.25 : 1), L * 0.55);
    const waves = Array.from({ length: count }, (_, i) => {
      const o = i % 2 ? 1 : 0;
      const base = Array.from({ length: n }, (_, j) => (j + o) % 2 === 0);
      base[rng.int(0, n - 1)] = true;
      if (base.every(Boolean)) base[rng.int(0, n - 1)] = false;
      return base;
    });
    const put = (f: Frame, sd: number, c: number, d: number, s: number, k: number) =>
      axRect(f, horizontal ? 0 : 1, sd === 0 || sd === 1 ? d / 2 : L - d / 2, c, d / 2, slot / 2 - 2, s, k, 'piston', sd);
    return {
      dur: (count - 1) * p.every + p.tele + p.live + 0.3,
      sample(t, f) {
        waves.forEach((w, i) => strike(t - i * p.every, p.tele, p.live, 0.3, (s, k) => {
          const u = s === Live ? clamp01(k / 0.07) : s === Fade ? 1 - k : 1;
          const d = depth * Math.max(0.05, u);
          w.forEach((on, j) => {
            const c = (j + 0.5) * slot;
            if (on) put(f, side, c, d, s, k);
            else if (two) put(f, (side + 2) % 4, c, d, s, k);
          });
        }));
      },
    };
  },
});
draftModule('mcafee_pistons', {
  pace: 'every', noMirror: true,
  knobs: { tele: [1, 0.7], live: 0.3, slots: 7, depth: { size: [64, 75, 86] }, count: { size: [1, 2, 3] }, every: [1.1, 0.75], side: -1, sides: 1, reach: 0.4, near: 0 },
});
draft({
  boss, id: 'edge_teeth', name: 'Pistons: Teeth', kind: 'variant', cls: 'screen',
  idea: 'Поршни бьют с двух противоположных стен в чередующиеся слоты, каждый на 40% арены: в каждом слоте опасна одна сторона, свободен зигзаг посередине. Касается всех, где бы ты ни был, и меняется каждой волной.',
  move: { mod: 'mcafee_pistons', knobs: { sides: 2 } },
});
draft({
  boss, id: 'edge_near', name: 'Pistons: Wall Hugger', kind: 'variant', cls: 'flash',
  idea: 'Поршни выходят из стены, ближайшей к игроку. Атака перестаёт быть лотереей и становится понятным правилом: не жмись к стене.',
  move: { mod: 'mcafee_pistons', knobs: { near: 1 } },
});

// Candidate attacks of this boss: see config/drafts.ts. Nothing here is in the game.
// Kaspersky reads where a car is going (heuristics), remembers where it has been (signatures) and locks it in a box (sandbox).
import { CODE, define, type Atk, type HostApi, type Knobs, type Params, type Target } from '../engine';
import { Live, Tele, type Frame } from '../frame';
import { H, TAU, W, ahead, clamp, clamp01, everyone, hypot, round1, slot, solidParts, strike } from '../util';
import { draft, draftModule } from '../../config/drafts';

const boss = 'kaspersky' as const;
const r2 = (v: number) => Math.round(v * 100) / 100;
/** Where the car is going: its velocity, or where its nose points when it barely moves. */
const heading = (q: Target) => (hypot(q.vx, q.vy) > 20 ? Math.atan2(q.vy, q.vx) : q.a);
/** Shot `i` of a cast is for the players in turn, so the count is for the whole team. Host only. */
function inTurn(h: HostApi, e: Atk, i: number): Target | null {
  const tg = e.d.tg || [], ts = h.targets();
  if (!ts.length) return null;
  return (tg.length ? ts.find((z) => z.id === tg[i % tg.length]) : null) ?? ts[i % ts.length];
}

// ============================================================================ new attacks

/** Behavior Forecast: a huge sector opens from just in front of a car along its heading. Only a sharp turn or a U-turn gets out. */
define('kaspersky_forecast', {
  plan(h, e, _p, rng) { everyone(h, e, rng); },
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) {
      if (e.d.k[i] || t < i * p.every) continue;
      const q = inTurn(h, e, i), a = q ? heading(q) : h.rng.angle();
      const x = q ? q.x : h.rng.range(90, W - 90), y = q ? q.y : h.rng.range(60, H - 60);
      h.patch(e, i, [round1(x + Math.cos(a) * p.off), round1(y + Math.sin(a) * p.off), r2(a)]);
    }
  },
  make(e, p) {
    const count = Math.round(p.count);
    return {
      dur: (count - 1) * p.every + p.tele + p.live + 0.15,
      sample(t, f) {
        for (let i = 0; i < count; i++) {
          const v = e.d.k[i];
          if (v) strike(t - i * p.every, p.tele, p.live, 0.15, (s, k) => {
            f.sector(v[0], v[1], 540, v[2] - p.span / 2, p.span, s, k);
            if (s === Tele) f.mark('line', { x: v[0] - Math.cos(v[2]) * p.off, y: v[1] - Math.sin(v[2]) * p.off, x2: v[0] + Math.cos(v[2]) * 60, y2: v[1] + Math.sin(v[2]) * 60, p: 1 - k });
          });
        }
      },
    };
  },
});
draftModule('kaspersky_forecast', {
  sizes: ['normal', 'heavy'], excl: ['safe'], noMirror: true, cd: 4,
  knobs: { tele: [1.3, 1.0], live: 0.2, span: { size: [1.3, 1.3, 1.82] }, off: 30, count: { size: [1, 1, 2] }, every: [2.1, 1.6] },
});
draft({
  boss, id: 'forecast', name: 'Behavior Forecast', kind: 'new', cls: 'screen', move: { mod: 'kaspersky_forecast' },
  idea: 'Огромный сектор раскрывается прямо перед носом машины по её курсу, сзади безопасно. Спасает только резкий поворот или разворот: это единственная атака, которая наказывает за плавный поворот и прямую.',
});

/** Signature Trace: for a few seconds the boss records the cells a car drives through; then the whole recorded trail strikes and stays. */
const CW = W / 14, CH = H / 8;
define('kaspersky_trace', {
  plan(h, e, _p, rng) { everyone(h, e, rng); },
  tick(h, e, p, t) {
    const tg = e.d.tg || [], men = tg.length, n = Math.round(p.n);
    if (t > p.rec || !men) return;
    // Host-local, not broadcast: the next free index, then how many cells each player has given.
    const st = e.d.k[-1] ?? (e.d.k[-1] = [0, ...tg.map(() => 0)]);
    tg.forEach((id, j) => {
      // The number of cells is for the whole team, shared evenly.
      if (st[1 + j] >= Math.floor(n / men) + (j < n % men ? 1 : 0)) return;
      const q = h.targets().find((z) => z.id === id);
      if (!q) return;
      const c = clamp(Math.floor(q.x / CW), 0, 13) + clamp(Math.floor(q.y / CH), 0, 7) * 14;
      for (let i = 0; i < st[0]; i++) if (e.d.k[i]?.[0] === c) return;
      h.patch(e, st[0]++, [c, r2(t)]);
      st[1 + j]++;
    });
  },
  make(e, p) {
    const T = p.rec + p.tele;
    return {
      dur: T + p.live + 0.15,
      sample(t, f) {
        for (let i = 0; i < 32; i++) {
          const v = e.d.k[i];
          if (!v) continue;
          const x = ((v[0] % 14) + 0.5) * CW, y = (Math.floor(v[0] / 14) + 0.5) * CH;
          // A cell warns from the moment it is recorded; they all strike together.
          strike(t - v[1], T - v[1], p.live, 0.15, (s, k) => f.rect(x, y, CW / 2 - 1, CH / 2 - 1, 0, s, k, 'zone'));
        }
      },
    };
  },
});
draftModule('kaspersky_trace', {
  sizes: ['back', 'normal'], excl: ['grid'], noMirror: true, cd: 4,
  knobs: { rec: 2.4, tele: [1.0, 0.7], live: 1.3, n: { size: [6, 10, 14] } },
});
draft({
  boss, id: 'trace', name: 'Signature Trace', kind: 'new', cls: 'flash', move: { mod: 'kaspersky_trace' },
  idea: 'Пару секунд босс записывает клетки, по которым ты проехал, потом весь записанный след разом бьёт и держится. Опасность это твой собственный путь: кто кружит по одной орбите, въезжает в свою подпись, кто меняет линию, свободен.',
});

/** Sandbox: a big box drops around the place a car is heading for and closes in. There is one door. */
function box(f: Frame, p: Params, cx: number, cy: number, hx: number, hy: number, exit: number, s: number, k: number) {
  const th = p.th;
  for (let side = 0; side < 4; side++) {
    const up = side % 2 === 0, len = (up ? hy : hx) * 2 + th * 2;
    // A door in a lying wall is wider, as much as the box is wider than high.
    const d = side === exit ? Math.min(len / 2, (up ? p.door : (p.door * p.hx) / p.hy) / 2) : 0;
    const at = side === 0 ? cx - hx : side === 2 ? cx + hx : side === 1 ? cy - hy : cy + hy;
    solidParts(len, d ? [{ c: len / 2, h: d }] : [], (c, h) =>
      up ? f.rect(at, cy - hy - th + c, th, h, 0, s, k, 'wall') : f.rect(cx - hx - th + c, at, h, th, 0, s, k, 'wall'));
  }
}
define('kaspersky_sandbox', {
  plan(h, e, _p, rng) { everyone(h, e, rng); },
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) {
      if (e.d.k[i] || t < i * p.every) continue;
      const q = inTurn(h, e, i), a = q ? heading(q) : h.rng.angle();
      const c = q ? ahead(q, p.tele) : [W / 2, H / 2];
      const cx = clamp(c[0], p.hx + p.th + 2, W - p.hx - p.th - 2), cy = clamp(c[1], p.hy + p.th + 2, H - p.hy - p.th - 2);
      // Sides: 0 left, 1 top, 2 right, 3 bottom. exit: 0 the door is ahead, 1 behind, 2 to a side, -1 anywhere.
      const fwd = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)) ? (Math.cos(a) > 0 ? 2 : 0) : Math.sin(a) > 0 ? 3 : 1;
      const door = p.exit < 0 ? h.rng.int(0, 3) : p.exit === 0 ? fwd : p.exit === 1 ? (fwd + 2) % 4 : (fwd + (h.rng.chance(0.5) ? 1 : 3)) % 4;
      h.patch(e, i, [round1(cx), round1(cy), door]);
    }
  },
  make(e, p) {
    const count = Math.round(p.count);
    return {
      dur: (count - 1) * p.every + p.tele + p.close + 0.15,
      sample(t, f) {
        for (let i = 0; i < count; i++) {
          const v = e.d.k[i];
          if (v) strike(t - i * p.every, p.tele, p.close, 0.15, (s, k) => {
            const u = s === Tele ? 0 : s === Live ? clamp01(k / p.close) : 1;
            box(f, p, v[0], v[1], p.hx * (1 - u) + 2, p.hy * (1 - u) + 2, v[2], s, k);
            if (s === Tele) {
              const dx = v[2] === 0 ? -p.hx : v[2] === 2 ? p.hx : 0, dy = v[2] === 1 ? -p.hy : v[2] === 3 ? p.hy : 0;
              f.mark('line', { x: v[0], y: v[1], x2: v[0] + dx, y2: v[1] + dy, p: k });
            }
          });
        }
      },
    };
  },
});
draftModule('kaspersky_sandbox', {
  sizes: ['normal', 'heavy'], excl: ['lane'], cd: 3,
  knobs: { tele: [1.3, 1.0], close: [2.6, 2.0], hx: 104, hy: 68, th: 6, door: { size: [76, 64, 64] }, exit: 2, count: { size: [1, 1, 2] }, every: [3.2, 2.6] },
});
draft({
  boss, id: 'sandbox', name: 'Sandbox', kind: 'new', cls: 'bands', move: { mod: 'kaspersky_sandbox' },
  idea: 'Большая коробка падает туда, куда ты едешь, и её стены медленно сходятся. Выход один: дверь сбоку от твоего курса. Это единственная атака, где ты заперт и надо найти выход, а не просто увернуться.',
});

/** Honeypot: a trap is planted on a car's road; it pulls cars in, its core is deadly. */
define('kaspersky_honeypot', {
  plan(h, e, _p, rng) { everyone(h, e, rng); },
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) {
      if (e.d.k[i] || t < i * p.every) continue;
      const q = inTurn(h, e, i), c = q ? ahead(q, p.lead) : [h.rng.range(60, W - 60), h.rng.range(50, H - 50)];
      h.patch(e, i, [round1(clamp(c[0], 30, W - 30)), round1(clamp(c[1], 30, H - 30))]);
    }
  },
  make(e, p) {
    const count = Math.round(p.count);
    return {
      dur: (count - 1) * p.every + p.tele + p.hold + 0.15,
      sample(t, f) {
        for (let i = 0; i < count; i++) {
          const v = e.d.k[i], s0 = t - i * p.every;
          if (!v || s0 < 0) continue;
          strike(s0, p.tele, p.hold, 0.15, (s, k) => f.circle(v[0], v[1], p.core, s, k, 'core'));
          if (s0 < p.tele) f.mark('swirl', { x: v[0], y: v[1], r: p.reach * 0.6, p: s0 / p.tele, v: 0, x2: -1 });
          else if (s0 < p.tele + p.hold) {
            f.radial(v[0], v[1], -p.g, p.reach);
            f.mark('swirl', { x: v[0], y: v[1], r: p.reach, p: ((s0 - p.tele) * 0.5) % 1, v: 0, x2: -1 });
          }
        }
      },
    };
  },
});
draftModule('kaspersky_honeypot', {
  sizes: ['back', 'normal'], pace: 'every', excl: ['force'], noMirror: true, cd: 4,
  knobs: { tele: [1.1, 0.8], hold: 2.2, g: [80, 110], reach: 110, core: { size: [20, 24, 28] }, lead: 1.0, count: { size: [1, 2, 3] }, every: [1.5, 1.1] },
});
draft({
  boss, id: 'honeypot', name: 'Honeypot', kind: 'new', cls: 'force',
  move: { mod: 'kaspersky_honeypot' },
  idea: 'Ловушка ставится на твоей дороге на секунду вперёд и тянет к себе, её ядро смертельно. Не гравитация вокруг босса, а маленький сильный колодец там, куда ты ехал: надо заранее взять в сторону и вырваться.',
});

/** Predicted Route: the boss lobs a row of mines along a car's road; they lie there for a few seconds. */
define('kaspersky_route', {
  plan(h, e, _p, rng) { everyone(h, e, rng); },
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) {
      if (e.d.k[i] || t < i * p.every) continue;
      const q = inTurn(h, e, i), b = h.boss(e.bi, h.now);
      const x = q ? q.x : h.rng.range(80, W - 80), y = q ? q.y : h.rng.range(60, H - 60);
      h.patch(e, i, [round1(b.x), round1(b.y), round1(x), round1(y), r2(q ? heading(q) : h.rng.angle())]);
    }
  },
  make(e, p) {
    const count = Math.round(p.count), n = Math.round(p.n);
    return {
      dur: (count - 1) * p.every + (n - 1) * p.seq + p.tele + p.live + 0.15,
      sample(t, f) {
        for (let i = 0; i < count; i++) {
          const v = e.d.k[i];
          if (!v) continue;
          for (let j = 0; j < n; j++) {
            const d = p.d0 + j * p.gap, x = v[2] + Math.cos(v[4]) * d, y = v[3] + Math.sin(v[4]) * d;
            if (x < 8 || y < 8 || x > W - 8 || y > H - 8) continue;
            const s0 = t - i * p.every - j * p.seq;
            if (s0 >= 0 && s0 < p.tele) {
              const u = s0 / p.tele;
              f.mark('lob', { x: v[0] + (x - v[0]) * u, y: v[1] + (y - v[1]) * u - Math.sin(u * Math.PI) * 22, r: 4, p: u });
            }
            strike(s0, p.tele, p.live, 0.15, (s, k) => f.circle(x, y, p.r, s, k, 'node', j));
          }
        }
      },
    };
  },
});
draftModule('kaspersky_route', {
  sizes: ['back', 'normal'], pace: 'every',
  knobs: { tele: [0.9, 0.65], live: 3.4, n: 5, d0: 60, gap: 38, r: 8, seq: 0.08, count: { size: [1, 2, 3] }, every: [1.2, 0.85] },
});
draft({
  boss, id: 'route', name: 'Predicted Route', kind: 'new', cls: 'small', move: { mod: 'kaspersky_route' },
  idea: 'Босс кидает ряд из пяти мин вдоль твоей дороги вперёд, и они лежат там три секунды. Едешь прямо, наезжаешь на ряд; со временем на арене копится лабиринт из твоих прошлых курсов.',
});

/** Exit through any side of the box: a variant of the new Sandbox. */
draft({
  boss, id: 'sandbox_behind', name: 'Sandbox: Door Behind', kind: 'variant', cls: 'bands', move: { mod: 'kaspersky_sandbox', knobs: { exit: 1 } },
  idea: 'Та же коробка, но дверь сзади: надо развернуться внутри сжимающейся коробки. Заметно труднее, на тяжёлую.',
});

// ============================================================================ variants: Heuristics and Mark

/** Mark with a ring instead of a disc: the predicted point itself is safe. */
define('kaspersky_mark_ring', {
  plan(h, e, _p, rng) { everyone(h, e, rng); },
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) e.d.tg!.forEach((id, j) => {
      if (e.d.k[slot(i, j)] || t < i * p.every + j * p.stagger) return;
      const q = h.targets().find((z) => z.id === id);
      // lead is a share of the warning: 1 = exactly where the car will be at the strike.
      if (q) { const c = ahead(q, p.lead * p.tele); h.patch(e, slot(i, j), [round1(c[0]), round1(c[1]), round1(q.x), round1(q.y)]); }
    });
  },
  make(e, p) {
    const count = Math.round(p.count), men = (e.d.tg || []).length;
    return {
      dur: (count - 1) * p.every + Math.max(0, men - 1) * p.stagger + p.tele + p.live + 0.25,
      sample(t, f) {
        for (let i = 0; i < count; i++) for (let j = 0; j < men; j++) {
          const v = e.d.k[slot(i, j)];
          if (v) strike(t - i * p.every - j * p.stagger, p.tele, p.live, 0.25, (s, k) => {
            f.arc(v[0], v[1], p.r, p.w, 0, TAU, s, k, 'ring');
            if (s === Tele && k < 0.5) f.mark('line', { x: v[2], y: v[3], x2: v[0], y2: v[1], p: 1 - k });
          });
        }
      },
    };
  },
});
draftModule('kaspersky_mark_ring', {
  sizes: ['back', 'normal'], pace: 'every',
  knobs: { tele: [1.0, 0.7], live: 0.22, count: { size: [1, 2, 3] }, every: [0.95, 0.6], stagger: 0.33, r: 40, w: 9, lead: 1 },
});
draft({
  boss, id: 'heur_ring', name: 'Heuristics: Trust', kind: 'variant', cls: 'flash', move: { mod: 'kaspersky_mark_ring', sizes: ['normal', 'heavy'], knobs: { count: { size: [2, 2, 3] } } },
  idea: 'Вместо круга кольцо вокруг точки, где ты окажешься. Безопасен тот, кто едет как ехал, или тот, кто резко ушёл; плавный уворот ловит кольцо. Обратная эвристика: доверься предсказанию.',
});
draft({
  boss, id: 'heur_big', name: 'Heuristics: Blot', kind: 'variant', cls: 'flash',
  move: { mod: 'mark', sizes: ['normal', 'heavy'], knobs: { lead: 0.87, r: { size: [40, 46, 52] }, count: { size: [1, 1, 2] }, tele: [1.2, 0.9] } },
  idea: 'Один большой круг вместо нескольких обычных, чуть дольше предупреждение. Уже не дёрнуться в сторону, а заранее сменить курс.',
});
draft({
  boss, id: 'heur_stay', name: 'Heuristics: Leftovers', kind: 'variant', cls: 'flash',
  move: { mod: 'mark', sizes: ['normal', 'heavy'], knobs: { lead: 0.87, live: 1.6 } },
  idea: 'Круги после удара остаются полторы секунды: каждая отгаданная точка становится препятствием, арена засоряется твоими прошлыми курсами.',
});
draft({
  boss, id: 'mark_big', name: 'Mark: Blot', kind: 'variant', cls: 'flash', move: { mod: 'mark', knobs: { r: { size: [38, 44, 50] }, count: { size: [1, 1, 2] } } },
  idea: 'Общая метка: один крупный круг вместо пачки средних.',
});
draft({
  boss, id: 'mark_stay', name: 'Mark: Leftovers', kind: 'variant', cls: 'flash', move: { mod: 'mark', knobs: { live: 1.6 } },
  idea: 'Общая метка, круги держатся полторы секунды после удара и работают как временные препятствия.',
});

// ============================================================================ variants: Signatures and Sniper

/** Sniper that aims where the car will be when the beam strikes. alt = 1: even shots at the car, odd shots ahead of it. */
define('kaspersky_sniper_lead', {
  plan(h, e, _p, rng) { everyone(h, e, rng); },
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) e.d.tg!.forEach((id, j) => {
      if (e.d.k[slot(i, j)] || t < i * p.every + j * p.stagger + p.track) return;
      const q = h.targets().find((z) => z.id === id), b = h.boss(e.bi, h.now);
      if (!q) return;
      const [x, y] = p.alt && i % 2 === 0 ? [q.x, q.y] : ahead(q, p.lock * p.ahead);
      h.patch(e, slot(i, j), [Math.round(Math.atan2(y - b.y, x - b.x) * 1000) / 1000, round1(hypot(x - b.x, y - b.y))]);
    });
  },
  make: (e, p, rng, ctx) => CODE.sniper.make(e, p, rng, ctx),
});
draftModule('kaspersky_sniper_lead', {
  sizes: ['back', 'normal'], excl: ['sniper'],
  knobs: { track: [1.0, 0.7], lock: [0.62, 0.5], live: 0.22, w: { size: [8, 11, 14] }, count: 1, every: [1.5, 0.95], stagger: 0.33, side: 0, sideA: 0.4, ahead: 1, alt: 0 },
});
draft({
  boss, id: 'sig_alt', name: 'Signatures: Second Guess', kind: 'variant', cls: 'flash', move: { mod: 'kaspersky_sniper_lead', sizes: ['normal'], knobs: { count: 2, alt: 1 } },
  idea: 'Первый выстрел в тебя, второй туда, где ты будешь, если продолжишь уворот. Два выстрела перестают быть одним и тем же дважды.',
});
draft({
  boss, id: 'sniper_lead', name: 'Sniper: Lead', kind: 'variant', cls: 'flash', move: { mod: 'kaspersky_sniper_lead' },
  idea: 'Луч целится туда, где машина будет к удару. Поперёк луча больше не уехать сам собой: надо сменить курс или скорость.',
});
draft({
  boss, id: 'sniper_wide', name: 'Sniper: Wide', kind: 'variant', cls: 'flash', move: { mod: 'sniper', knobs: { w: { size: [20, 24, 28] }, lock: [0.9, 0.7] } },
  idea: 'Луч вдвое шире и на треть дольше замирает перед ударом. Большая медленная полоса вместо тонкой быстрой.',
});
draft({
  boss, id: 'sniper_stay', name: 'Sniper: Rail', kind: 'variant', cls: 'bands', move: { mod: 'sniper', knobs: { live: 1.1 } },
  idea: 'Луч после удара держится секунду и едет вместе с боссом: становится движущейся стеной, а не вспышкой.',
});

// ============================================================================ variants: Sandbox and Vise

/** Vise turned across the road: one jaw ahead of the car, one behind. */
define('kaspersky_vise_cross', {
  plan(h, e, _p, rng) { everyone(h, e, rng); },
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) e.d.tg!.forEach((id, j) => {
      if (e.d.k[slot(i, j)] || t < i * p.every + j * p.stagger) return;
      const q = h.targets().find((z) => z.id === id);
      if (q) { const c = ahead(q, p.lead); h.patch(e, slot(i, j), [round1(c[0]), round1(c[1]), r2(heading(q) + Math.PI / 2)]); }
    });
  },
  make: (e, p, rng, ctx) => CODE.vise.make(e, p, rng, ctx),
});
draftModule('kaspersky_vise_cross', {
  sizes: ['back', 'normal'], pace: 'every',
  knobs: { tele: [1.0, 0.78], close: 0.24, count: { size: [1, 2, 3] }, every: [1.35, 0.95], len: { size: [34, 40, 45] }, gap: 44, stagger: 0.33, lead: 0.45 },
});
draft({
  boss, id: 'sandbox_cross', name: 'Sandbox: Gate', kind: 'variant', cls: 'flash', move: { mod: 'kaspersky_vise_cross', sizes: ['normal', 'heavy'], knobs: { every: [1.4, 1.15] } },
  idea: 'Тиски повёрнуты поперёк дороги: одна челюсть впереди, другая сзади, как ворота, которые захлопываются на тебе. Уходить надо вбок, а не вперёд.',
});
draft({
  boss, id: 'vise_cross', name: 'Vise: Gate', kind: 'variant', cls: 'flash', move: { mod: 'kaspersky_vise_cross' },
  idea: 'Общие тиски поперёк курса: челюсти спереди и сзади.',
});
draft({
  boss, id: 'vise_long', name: 'Vise: Corridor', kind: 'variant', cls: 'flash', move: { mod: 'vise', knobs: { len: { size: [70, 80, 90] } } },
  idea: 'Челюсти вдвое длиннее: это уже коридор. Проскочить вперёд или назад нельзя, только свернуть.',
});
draft({
  boss, id: 'vise_slow', name: 'Vise: Press', kind: 'variant', cls: 'flash', move: { mod: 'vise', knobs: { close: 0.9, gap: 64 } },
  idea: 'Челюсти стартуют шире и сходятся почти секунду: видно, как они едут, можно выскочить через открытый торец.',
});

// ============================================================================ variants: Cut

function drawCut(f: Frame, p: Params, t: number, i: number, set: { x: number; y: number; a: number; dir: number }[]) {
  const tele = p.spin + p.arm;
  strike(t - i * p.every, tele, p.live, 0.25, (s, k) => {
    const u = s === Tele ? clamp01((k * tele) / p.spin) : 1;
    const rest = (1 - u) * (1 - u) * p.turns;
    const q = s === Tele ? (u < 1 ? 0.12 * u : 0.15 + 0.85 * clamp01((k * tele - p.spin) / p.arm)) : k;
    for (const l of set) {
      const a = l.a + l.dir * rest, c = Math.cos(a) * 540, z = Math.sin(a) * 540;
      f.beam(l.x - c, l.y - z, l.x + c, l.y + z, p.w, s, q, 'cut');
    }
  });
}
const CUT: Knobs = { spin: [1.1, 0.7], arm: [0.55, 0.42], live: 0.24, n: { size: [1, 2, 2] }, w: 8, turns: 1.6, count: { size: [1, 2, 3] }, every: [1.5, 0.95] };

/** All lines of a set stop parallel: stripes instead of a cross. */
define('kaspersky_cut_parallel', {
  make(e, p, rng, ctx) {
    const n = Math.round(p.n), count = Math.round(p.count);
    const sets = Array.from({ length: count }, (_, i) => {
      const b = ctx.boss(e.bi, e.t + i * p.every), a = rng.angle(), dir = rng.sign(), nx = -Math.sin(a), ny = Math.cos(a);
      return Array.from({ length: n }, (_, j) => { const o = (j - (n - 1) / 2) * p.space; return { x: b.x + nx * o, y: b.y + ny * o, a, dir }; });
    });
    return {
      dur: (count - 1) * p.every + p.spin + p.arm + p.live + 0.25,
      sample(t, f) { sets.forEach((set, i) => drawCut(f, p, t, i, set)); },
    };
  },
});
draftModule('kaspersky_cut_parallel', { pace: 'every', excl: ['grid'], knobs: { ...CUT, n: { size: [2, 3, 4] }, space: 72 } });
draft({
  boss, id: 'cut_parallel', name: 'Cut: Stripes', kind: 'variant', cls: 'bands', move: { mod: 'kaspersky_cut_parallel' },
  idea: 'Все линии набора крутятся вместе и встают параллельно с шагом 72: не крест, а полосы. Ответ другой: встать в коридор между ними.',
});

/** The first line of every set goes through the point where a player will be when it strikes. */
define('kaspersky_cut_aim', {
  plan(h, e, _p, rng) { everyone(h, e, rng); },
  tick(h, e, p, t) {
    for (let i = 0; i < Math.round(p.count); i++) {
      if (e.d.k[i] || t < i * p.every) continue;
      const q = inTurn(h, e, i), c = q ? ahead(q, p.spin + p.arm) : [h.rng.range(80, W - 80), h.rng.range(60, H - 60)];
      h.patch(e, i, [round1(c[0]), round1(c[1])]);
    }
  },
  make(e, p, rng) {
    const n = Math.round(p.n), count = Math.round(p.count);
    const sets = Array.from({ length: count }, () => {
      const base = rng.angle(), dir = rng.sign();
      return Array.from({ length: n }, (_, j) => ({ x: rng.range(W * 0.2, W * 0.8), y: rng.range(H * 0.24, H * 0.76), a: base + (j * Math.PI) / n + rng.range(-0.2, 0.2), dir }));
    });
    return {
      dur: (count - 1) * p.every + p.spin + p.arm + p.live + 0.25,
      sample(t, f) {
        sets.forEach((set, i) => {
          const v = e.d.k[i];
          if (!v) return;
          drawCut(f, p, t, i, [{ ...set[0], x: v[0], y: v[1] }, ...set.slice(1)]);
        });
      },
    };
  },
});
draftModule('kaspersky_cut_aim', { pace: 'every', excl: ['grid'], knobs: { ...CUT } });
draft({
  boss, id: 'cut_aim', name: 'Cut: Predicted', kind: 'variant', cls: 'bands', move: { mod: 'kaspersky_cut_aim' },
  idea: 'Первая линия набора крутится вокруг точки, где ты будешь к удару, а не вокруг босса. Куда бы она ни встала, она пройдёт через твой курс.',
});
draft({
  boss, id: 'cut_thick', name: 'Cut: Slab', kind: 'variant', cls: 'bands', move: { mod: 'cut', knobs: { w: 16, n: 1, turns: 0.8 } },
  idea: 'Одна линия вдвое толще и почти не крутится: медленная широкая плита вместо пары тонких.',
});
draft({
  boss, id: 'cut_stay', name: 'Cut: Fence', kind: 'variant', cls: 'bands', move: { mod: 'cut', knobs: { live: 0.9 } },
  idea: 'Линии после удара стоят почти секунду: разрез на время делит арену на части, и надо заранее выбрать, в какой ты будешь.',
});

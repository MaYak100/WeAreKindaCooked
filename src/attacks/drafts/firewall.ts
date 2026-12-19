// Candidate attacks of this boss: see config/drafts.ts. Nothing here is in the game.
import { draft, draftModule } from '../../config/drafts';
import { define } from '../engine';
import { Fade, Live, Tele } from '../frame';
import { H, TAU, W, ahead, axRect, chase, clamp, clamp01, dots, everyone, exitDist, fold, hypot, round1, solidParts, strike } from '../util';

const boss = 'firewall' as const;
/** Gaps in lying walls are wider than in upright ones (the same rule as in modules/waves.ts). */
const wide = (gap: number, ax: number) => (ax === 0 ? gap : (gap * W) / H);

// =====================================================================================================================
// New attacks
// =====================================================================================================================

/** Blacklist: one player's own track turns into brick blocks behind them. */
define('firewall_blacklist', {
  plan(h, e, _p, rng) { chase(h, e, rng); },
  tick(h, e, p, t) {
    const n = Math.floor(p.live / p.every) + 1;
    for (let i = 0; i < n; i++) {
      if (e.d.k[i] || t < i * p.every) continue;
      const tg = chase(h, e, h.rng);
      if (tg) h.patch(e, i, [round1(clamp(tg.x, p.s, W - p.s)), round1(clamp(tg.y, p.s, H - p.s))]);
    }
  },
  make(e, p, _rng, ctx) {
    const n = Math.floor(p.live / p.every) + 1, s = p.s;
    return {
      dur: (n - 1) * p.every + p.tele + p.hold + 0.15,
      sample(t, f) {
        const id = e.d.tg?.[0];
        if (id && t < (n - 1) * p.every) { const q = ctx.player(id); if (q) f.mark('reticle', { x: q.x, y: q.y, r: 16, p: 1, pid: id }); }
        for (let i = 0; i < n; i++) {
          const c = e.d.k[i];
          if (c) strike(t - i * p.every, p.tele, p.hold, 0.15, (st, k) => f.rect(c[0], c[1], s, s, 0, st, k, 'fire'));
        }
      },
    };
  },
});
draftModule('firewall_blacklist', {
  sizes: ['back', 'normal'], excl: ['chase'], noMirror: true, cd: 5,
  knobs: { tele: [0.8, 0.6], every: 0.3, s: 11, live: { size: [3, 4.5, 6] }, hold: { size: [2.4, 3, 3.6] } },
});
draft({
  boss, id: 'blacklist', name: 'Blacklist', kind: 'new', cls: 'chase',
  idea: 'Один игрок на весь каст: там, где он проехал, через полсекунды встают кирпичные блоки и стоят 2–4 с. Опасен собственный след: нельзя возвращаться туда, где только что ехал, и круги вокруг босса приходится расширять.',
  move: { mod: 'firewall_blacklist' },
});

/** DDoS: packets from every side of the arena close in on one point at the same moment. */
define('firewall_ddos', {
  plan(h, e, _p, rng) { everyone(h, e, rng); },
  tick(h, e, p, t) {
    const tg = e.d.tg || [];
    for (let i = 0; i < Math.round(p.count); i++) {
      if (e.d.k[i] || t < i * p.every) continue;
      const q = tg.length ? h.targets().find((z) => z.id === tg[i % tg.length]) : null;
      const c = q ? ahead(q, p.lead) : [h.rng.range(80, W - 80), h.rng.range(60, H - 60)];
      h.patch(e, i, [round1(c[0]), round1(c[1])]);
    }
  },
  make(e, p, rng) {
    const count = Math.round(p.count), n = Math.round(p.n), fly = p.R / p.v;
    const a0 = Array.from({ length: count }, () => rng.angle());
    return {
      dur: (count - 1) * p.every + p.tele + fly + 0.2 + 0.15,
      sample(t, f) {
        for (let i = 0; i < count; i++) {
          const c = e.d.k[i], s0 = t - i * p.every;
          if (!c || s0 < 0) continue;
          // The point where they meet: warned from the lock to the moment the packets collide.
          strike(s0, p.tele + fly, 0.2, 0.15, (st, k) => f.circle(c[0], c[1], p.pop, st, k, 'zone'));
          if (s0 < p.tele) {
            const k = s0 / p.tele;
            for (let j = 0; j < n; j++) {
              const a = a0[i] + (j * TAU) / n;
              f.ray(c[0], c[1], a, p.pop + 4, Math.min(p.R, exitDist(c[0], c[1], a)), p.r, Tele, k, 'path');
            }
            continue;
          }
          const s = s0 - p.tele;
          if (s >= fly) continue;
          const rho = p.R - p.v * s;
          for (let j = 0; j < n; j++) {
            const a = a0[i] + (j * TAU) / n;
            f.bullet(c[0] + Math.cos(a) * rho, c[1] + Math.sin(a) * rho, p.r, s);
          }
        }
      },
    };
  },
});
draftModule('firewall_ddos', {
  sizes: ['back', 'normal'], pace: 'every', noMirror: true,
  knobs: { tele: [1.1, 0.8], count: { size: [1, 2, 3] }, every: [2.2, 1.6], n: 14, R: 180, v: [50, 66], r: 5, pop: 22, lead: 0.5 },
});
draft({
  boss, id: 'ddos', name: 'DDoS', kind: 'new', cls: 'small',
  idea: 'Точка перед игроком, и к ней со всех сторон арены сходятся пакеты по видимым заранее линиям, все в один момент, в конце хлопок. Далеко от точки между линиями свободно, у самой точки кольцо смыкается: это единственная атака, где пули летят не от источника, а в цель.',
  move: { mod: 'firewall_ddos' },
});

/** Network Zones: a brick wall with ports splits the arena; one half is wiped, then the other. */
define('firewall_zones', {
  make(_e, p, rng) {
    const count = Math.round(p.count), n = Math.round(p.ports), open = Math.round(p.open), slot = H / n, tw = p.th;
    const side0 = rng.int(0, 1);
    const sets: number[][] = [];
    for (let i = 0; i < count; i++) sets.push(rng.shuffle(Array.from({ length: n }, (_, j) => j)).slice(0, open));
    const end = (count - 1) * p.every + p.arm + 0.3;
    const half = (W / 2 - tw) / 2;
    return {
      dur: end + 0.15,
      sample(t, f) {
        const i = clamp(Math.floor(t / p.every), 0, count - 1), u = t - i * p.every;
        // Ports that have just closed warn first, so a car standing in one can leave.
        const closing = i > 0 && u < 0.6 ? sets[i - 1].filter((q) => !sets[i].includes(q)) : [];
        const gaps = [...sets[i], ...closing].map((q) => ({ c: (q + 0.5) * slot, h: p.hw }));
        const ws = t < p.tele ? Tele : t < end ? Live : Fade, wk = t < p.tele ? t / p.tele : t < end ? 9 : (t - end) / 0.15;
        solidParts(H, gaps, (c, h) => f.rect(W / 2, c, tw, h, 0, ws, wk, 'fire'));
        for (const q of closing) f.rect(W / 2, (q + 0.5) * slot, tw, p.hw, 0, Tele, u / 0.6, 'fire');
        for (const q of sets[i]) f.mark('port', { x: W / 2, y: (q + 0.5) * slot, x2: tw, y2: p.hw, p: 1 });
        for (let b = 0; b < count; b++) {
          const sd = (side0 + b) % 2;
          strike(t - b * p.every, p.arm, 0.3, 0.15, (s, k) => f.rect(sd ? W - half : half, H / 2, half, H / 2, 0, s, k, 'zone'));
        }
      },
    };
  },
});
draftModule('firewall_zones', {
  sizes: ['normal', 'heavy'], excl: ['safe', 'lane', 'bounds'], noMirror: true, cd: 8,
  knobs: { tele: [1, 0.8], arm: [2.8, 2.2], every: [3.4, 2.8], count: { size: [1, 2, 3] }, ports: 5, open: { size: [2, 2, 1] }, hw: 22, th: 6 },
});
draft({
  boss, id: 'zones', name: 'Network Zones', kind: 'new', cls: 'screen',
  idea: 'Посередине встаёт кирпичная стена с портами, одна половина арены помечена и через 2–3 с стирается целиком; потом вторая, а порты уже другие. Не уворот от летящего, а комната с дверью: найди открытый порт и успей пройти.',
  move: { mod: 'firewall_zones' },
});

/** Allow Rule: everything drains except one column and one row; both drift and bounce off the walls. */
define('firewall_allow', {
  make(_e, p, rng) {
    const x0 = rng.range(p.hw, W - p.hw), y0 = rng.range(p.hh, H - p.hh), dx = rng.sign(), dy = rng.sign();
    return {
      dur: p.tele + p.live + 0.15,
      sample(t, f) {
        const q = Math.max(0, t - p.tele);
        const cx = fold(x0 + dx * p.sp * q, p.hw, W - p.hw), cy = fold(y0 + dy * p.sp * 0.6 * q, p.hh, H - p.hh);
        strike(t, p.tele, p.live, 0.35, (s, k) => {
          const xs = [[0, cx - p.hw], [cx + p.hw, W]], ys = [[0, cy - p.hh], [cy + p.hh, H]];
          for (const [x1, x2] of xs) for (const [y1, y2] of ys)
            if (x2 - x1 > 1 && y2 - y1 > 1) f.rect((x1 + x2) / 2, (y1 + y2) / 2, (x2 - x1) / 2, (y2 - y1) / 2, 0, s, k, 'zone').drain = true;
        });
        if (t < p.tele + 1) {
          const k = clamp01(t / p.tele);
          for (const v of [0.25, 0.75]) {
            f.mark('flow', { x: cx, y: H * v, x2: dx, y2: 0, p: k, r: 2 });
            f.mark('flow', { x: W * v, y: cy, x2: 0, y2: dy, p: k, r: 2 });
          }
        }
      },
    };
  },
});
draftModule('firewall_allow', {
  sizes: ['normal', 'heavy'], excl: ['safe', 'lane', 'grid'], noMirror: true, cd: 8,
  knobs: { tele: [2.4, 2], live: { size: [3.2, 4.3, 5.3] }, hw: { size: [46, 42, 38] }, hh: { size: [36, 32, 29] }, sp: [22, 34] },
});
draft({
  boss, id: 'allow', name: 'Allow Rule', kind: 'new', cls: 'screen',
  idea: 'Вся арена жжёт, кроме одного столбца и одной строки; оба медленно плывут и отскакивают от краёв. Как радар, но безопасное место это две дороги крестом, и на перекрёстке можно пересесть с одной на другую.',
  move: { mod: 'firewall_allow' },
});

/** Intrusion Detection: sensors on the arena blow up when somebody drives into their radius; the rest blow at the end. */
define('firewall_ids', {
  plan(h, e, p, rng) {
    const pts: number[] = [], ts = h.targets(), b = h.boss(e.bi, h.now);
    for (let i = 0; i < Math.round(p.m); i++) {
      let best = [W / 2, H / 2], bs = -1;
      for (let q = 0; q < 16; q++) {
        const x = rng.range(30, W - 30), y = rng.range(30, H - 30);
        let d = hypot(x - b.x, y - b.y) * 0.8;
        for (const g of ts) d = Math.min(d, hypot(x - g.x, y - g.y));
        for (let z = 0; z < pts.length; z += 2) d = Math.min(d, hypot(x - pts[z], y - pts[z + 1]) * 0.7);
        if (d > bs) { bs = d; best = [x, y]; }
      }
      pts.push(round1(best[0]), round1(best[1]));
    }
    e.d.k[0] = pts;
  },
  tick(h, e, p, t) {
    if (t < p.tele || t >= p.tele + p.live) return;
    const pts = e.d.k[0] || [];
    for (let i = 0; i < pts.length / 2; i++) {
      if (e.d.k[1 + i]) continue;
      if (h.targets().some((g) => hypot(g.x - pts[i * 2], g.y - pts[i * 2 + 1]) < p.det)) h.patch(e, 1 + i, [Math.round(t * 1000) / 1000]);
    }
  },
  make(e, p) {
    const pts = e.d.k[0] || [], m = pts.length / 2, end = p.tele + p.live;
    return {
      dur: end + p.arm + 0.25 + 0.15,
      sample(t, f) {
        for (let i = 0; i < m; i++) {
          const x = pts[i * 2], y = pts[i * 2 + 1], ft = Math.min(e.d.k[1 + i]?.[0] ?? end, end);
          if (t < ft + p.arm) {
            f.circle(x, y, 7, t < p.tele ? Tele : Live, t < p.tele ? t / p.tele : t - p.tele, 'node');
            if (t < ft) {
              const ring: number[] = [];
              for (let j = 0; j < 16; j++) ring.push(x + Math.cos((j * TAU) / 16) * p.det, y + Math.sin((j * TAU) / 16) * p.det);
              f.mark('dots', { pts: ring, p: clamp01(t / p.tele) });
            }
          }
          strike(t - ft, p.arm, 0.25, 0.15, (s, k) => f.circle(x, y, p.br, s, k, 'zone'));
        }
      },
    };
  },
});
draftModule('firewall_ids', {
  sizes: ['normal', 'heavy'], noMirror: true, cd: 5,
  knobs: { tele: [1.1, 0.8], m: { size: [3, 5, 7] }, live: 6, det: 34, br: { size: [40, 44, 48] }, arm: [0.8, 0.6] },
});
draft({
  boss, id: 'ids', name: 'Intrusion Detection', kind: 'new', cls: 'flash',
  idea: 'По арене расставлены датчики с видимым радиусом. Въехал в радиус: датчик взрывается через 0,6–0,8 с кругом шире радиуса; кто не тронут, взрываются все разом в конце. Единственная атака, которую запускает сам игрок.',
  move: { mod: 'firewall_ids' },
});

// =====================================================================================================================
// Variations: knobs of existing modules
// =====================================================================================================================

// ---- Walls. Now opp is { pick: [0, 1, 2] }: three different attacks under one name.
draft({ boss, group: 'Направления', id: 'walls_one', name: 'Walls: One Side', kind: 'variant', cls: 'bands', idea: 'Все стены с одной стороны, одна за другой: поезд, через который едешь навстречу, ритм ровный.', move: { mod: 'walls', knobs: { opp: 0 } } });
draft({ boss, group: 'Направления', id: 'walls_opp', name: 'Walls: Opposite', kind: 'variant', cls: 'bands', idea: 'Стены по очереди с противоположных сторон: встречаются посередине, и между двумя встречными стенами надо проходить дважды.', move: { mod: 'walls', knobs: { opp: 1 } } });
draft({ boss, group: 'Направления', id: 'walls_any', name: 'Walls: Any Side', kind: 'variant', cls: 'bands', idea: 'Каждая стена со случайной из четырёх сторон: лёжа и стоя вперемешку, решётка, которую не выучить.', move: { mod: 'walls', knobs: { opp: 2 } } });
draft({ boss, group: 'Направления', id: 'walls_lattice', name: 'Walls: Lattice', kind: 'variant', cls: 'bands', idea: 'Стены по очереди стоя и лёжа, все со «своего» угла: клетка сползает по диагонали в противоположный угол, уходить надо поперёк неё.', move: { mod: 'walls', knobs: { cross: 1, opp: 0 } } });
draft({ boss, id: 'walls_slalom', name: 'Walls: Slalom', kind: 'variant', cls: 'bands', idea: 'Один проход и стены вдвое чаще: проходы следующих стен близко к предыдущему, получается слалом-коридор, который видно целиком заранее.', move: { mod: 'walls', knobs: { gaps: 1, every: [1.5, 1.1], count: { size: [3, 5, 7] } } } });

// ---- Open Ports (portwall)
draft({ boss, id: 'ports_many', name: 'Open Ports: Many', kind: 'variant', cls: 'bands', idea: 'Шесть узких портов, открыто три: выбор есть всегда, но порты уже, и надо целиться.', move: { mod: 'portwall', knobs: { ports: 6, open: { size: [3, 3, 2] } } } });
draft({ boss, id: 'ports_one', name: 'Open Ports: One Door', kind: 'variant', cls: 'bands', idea: 'Открыт один порт, но меняется он редко: стена ползёт, а ты идёшь вдоль неё за единственной дверью.', move: { mod: 'portwall', knobs: { open: 1, period: { size: [[3.4, 2.6], [3.4, 2.6], [2.8, 2.1]] } } } });
draft({ boss, id: 'ports_flicker', name: 'Open Ports: Flicker', kind: 'variant', cls: 'bands', idea: 'Порты переключаются раз в секунду: ехать надо в тот, что мигает «скоро откроется», а не в открытый.', move: { mod: 'portwall', knobs: { period: [1.2, 0.9] } } });
draft({ boss, id: 'ports_thick', name: 'Open Ports: Thick', kind: 'variant', cls: 'bands', idea: 'Стена в 5 раз толще: проезд через порт занимает почти полсекунды, и порт может закрыться, пока ты внутри.', move: { mod: 'portwall', knobs: { th: 20 } } });

// ---- Packet Filter (comb). The firewall version picks scroll 0 or 22: 0 is plain comb, so only the moving one is new.
draft({ boss, id: 'comb_slide', name: 'Packet Filter: Slide', kind: 'variant', cls: 'bands', idea: 'Полосы горят дольше (1,1 с) и всё это время едут вбок: в коридоре надо ехать вместе с ним, а не стоять.', move: { mod: 'comb', knobs: { scroll: 40, live: 1.1 } } });

// ---- Port Scan (rain)
// The author's own example. Plain rain with every x pi fails the length test: its length is counted from `live`, and with rare shots
// the last one leaves up to 3 s before that. This copy is rain with only the length counted from the last shot.
define('firewall_rainbig', {
  make(_e, p, rng) {
    const ax = p.axis < 0 ? rng.int(0, 1) : p.axis;
    const L = ax === 0 ? W : H, len = ax === 0 ? H : W;
    const lanes = Math.floor(len / p.lane), off = (len - lanes * p.lane) / 2;
    const shots: { t: number; c: number; d: number }[] = [];
    let last = -1;
    const n = Math.max(1, Math.floor(p.live / p.every));
    for (let i = 0; i < n; i++) {
      for (let q = 0; q < (ax === 1 ? 2 : 1); q++) {
        let l = rng.int(0, lanes - 1);
        if (l === last) l = (l + 2) % lanes;
        last = l;
        const d = p.both ? (i + q) % 2 : 0;
        shots.push({ t: p.tele + i * p.every + rng.range(0, p.every * 0.5), c: off + (l + (d ? 0.75 : 0.25)) * p.lane, d });
      }
    }
    return {
      dur: Math.max(...shots.map((q) => q.t)) + (L + 16) / p.v,
      sample(t, f) {
        if (t < p.tele) {
          const k = t / p.tele;
          for (let d = 0; d <= (p.both ? 1 : 0); d++) {
            axRect(f, ax, d ? L - 3 : 3, len / 2, 3, len / 2, Tele, k, 'strip');
            for (let i = 1; i < 6; i++) f.mark('flow', ax === 0 ? { x: d ? L - 18 : 18, y: (i * len) / 6, x2: d ? -1 : 1, y2: 0, p: k } : { x: (i * len) / 6, y: d ? L - 18 : 18, x2: 0, y2: d ? -1 : 1, p: k });
          }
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
draftModule('firewall_rainbig', {
  pace: 'every', noMirror: true,
  knobs: { tele: [1, 0.7], v: [36, 58], every: [1.57, 0.88], live: { size: [4.1, 5.4, 6.8] }, r: 10, lane: 40, axis: -1, both: 1 },
});
draft({ boss, id: 'rain_big', name: 'Port Scan: Boulders', kind: 'variant', cls: 'small', idea: 'Пример автора: пули вдвое крупнее, а их в пи раз меньше. Вместо мелкой ряби редкие большие шары, между которыми видно дорогу.', move: { mod: 'firewall_rainbig' } });
draft({ boss, id: 'rain_down', name: 'Port Scan: Downpour', kind: 'variant', cls: 'small', idea: 'Всегда сверху и снизу: путь у пуль короткий, полос много, при езде вдоль арены пересекаешь их все.', move: { mod: 'rain', knobs: { axis: 1 } } });

// ---- Planted Nodes (turret)
draft({ boss, id: 'turret_lanes', name: 'Planted Nodes: Lanes', kind: 'variant', cls: 'small', idea: 'Узлы не вращают стволы: каждый строчит по одним и тем же линиям. Безопасные клинья видно сразу, атака превращается в карту дорог.', move: { mod: 'turret', knobs: { step: 0 } } });
draft({ boss, id: 'turret_fort', name: 'Planted Nodes: Fortress', kind: 'variant', cls: 'small', idea: 'Всегда один узел, но с 4–8 стволами: одна крепость, которую объезжаешь по большому кругу.', move: { mod: 'turret', knobs: { count: 1, arms: { size: [4, 6, 8] } } } });
draft({ boss, id: 'turret_field', name: 'Planted Nodes: Lighthouses', kind: 'variant', cls: 'small', idea: 'Много узлов по одному стволу: маяки, каждый медленно водит одним лучом пуль.', move: { mod: 'turret', knobs: { count: { size: [3, 5, 7] }, arms: 1 } } });

// ---- Shrink
draft({ boss, id: 'shrink_sides', name: 'Shrink: Sides', kind: 'variant', cls: 'screen', idea: 'Сходятся только левая и правая стены, но глубже: арена становится квадратной, круги вокруг босса тесные.', move: { mod: 'shrink', knobs: { y: 0, x: { size: [84, 100, 112] } } } });
draft({ boss, id: 'shrink_flat', name: 'Shrink: Tunnel', kind: 'variant', cls: 'screen', idea: 'Опускаются только пол и потолок: арена становится плоским туннелем, ездить можно только вдоль.', move: { mod: 'shrink', knobs: { x: 0, y: { size: [40, 48, 56] } } } });
draft({ boss, id: 'shrink_slam', name: 'Shrink: Slam', kind: 'variant', cls: 'screen', idea: 'Стены не ползут 1,6 с, а прыгают за 0,45 с: из медленного сжатия получается вспышка, место надо занять за время предупреждения.', move: { mod: 'shrink', knobs: { move: 0.45 } } });

// =====================================================================================================================
// Variations with one thing changed in a copy of the code
// =====================================================================================================================

/** Walls -> one wall that bounces off the far side and comes back with a new gap. */
define('firewall_pong', {
  make(_e, p, rng) {
    const ax = p.axis < 0 ? rng.int(0, 1) : p.axis, side = rng.int(0, 1), passes = Math.round(p.passes), gaps = Math.max(1, Math.round(p.gaps));
    const L = ax === 0 ? W : H, len = ax === 0 ? H : W, gh = wide(p.gap, ax) / 2, m = gh + 8;
    const run = L - 2 * p.th, T = run / p.v;
    const cs: number[][] = [];
    let c = rng.range(m, len - m);
    for (let i = 0; i < passes; i++) {
      if (i) c = fold(c + rng.sign() * rng.range(60, len * 0.45), m, len - m);
      const a = [c];
      for (let g = 1; g < gaps; g++) a.push(fold(c + (g * len) / gaps + rng.range(-12, 12), m, len - m));
      cs.push(a);
    }
    const at = (d: number) => (side ? L - d : d);
    // Where the wall is on pass i at progress u: even passes go away from the start side, odd ones come back.
    const pos = (i: number, u: number) => (i % 2 === 0 ? p.th + u * run : L - p.th - u * run);
    return {
      dur: p.tele + passes * T + 0.15,
      sample(t, f) {
        const s = t - p.tele;
        if (s < 0) {
          const k = t / p.tele;
          solidParts(len, cs[0].map((v) => ({ c: v, h: gh })), (cc, h) => axRect(f, ax, at(p.th), cc, p.th, h, Tele, k, 'wall'));
          for (const v of cs[0]) dots(f, 14, k, (u) => (ax === 0 ? [at(u * L), v] : [v, at(u * L)]));
          return;
        }
        const i = Math.min(passes - 1, Math.floor(s / T)), u = Math.min(1, s / T - i);
        const st = s < passes * T ? Live : Fade, k = st === Live ? 9 : (s - passes * T) / 0.15;
        const d = pos(i, u);
        solidParts(len, cs[i].map((v) => ({ c: v, h: gh })), (cc, h) => axRect(f, ax, at(d), cc, p.th, h, st, k, 'wall'));
        // The gap of the next pass shows on the far side well before the bounce.
        if (i < passes - 1 && u > 0.55) {
          const back = pos(i + 1, 0);
          for (const v of cs[i + 1]) dots(f, 8, (u - 0.55) / 0.45, (w) => {
            const dd = back + (i % 2 === 0 ? -1 : 1) * w * run * 0.4;
            return ax === 0 ? [at(dd), v] : [v, at(dd)];
          });
        }
      },
    };
  },
});
draftModule('firewall_pong', {
  excl: ['lane'], noMirror: true,
  knobs: { tele: [1.5, 1.15], v: [40, 60], th: 8, gap: { size: [91, 78, 65] }, gaps: 1, passes: { size: [2, 3, 4] }, axis: -1 },
});
draft({ boss, id: 'walls_pong', name: 'Walls: Ping', kind: 'variant', cls: 'bands', idea: 'Одна стена с одним проходом доходит до края, отскакивает и идёт обратно с проходом в новом месте (его видно заранее). Одну и ту же стену проходишь 2–4 раза туда-обратно.', move: { mod: 'firewall_pong' } });

/** Rain -> both axes at once: lanes across and lanes down, a crossroads of traffic. */
define('firewall_rainx', {
  make(_e, p, rng) {
    const shots: { t: number; c: number; ax: number; d: number }[] = [];
    const sides = [rng.int(0, 1), rng.int(0, 1)];
    const n = Math.floor(p.live / p.every);
    for (const ax of [0, 1]) {
      const len = ax === 0 ? H : W, lanes = Math.floor(len / p.lane), off = (len - lanes * p.lane) / 2;
      let last = -1;
      for (let i = 0; i < n; i++) {
        let l = rng.int(0, lanes - 1);
        if (l === last) l = (l + 2) % lanes;
        last = l;
        shots.push({ t: p.tele + i * p.every + rng.range(0, p.every * 0.5), c: off + (l + 0.5) * p.lane, ax, d: sides[ax] });
      }
    }
    return {
      dur: p.tele + p.live + (W + 20) / p.v,
      sample(t, f) {
        if (t < p.tele) {
          const k = t / p.tele;
          for (const ax of [0, 1]) {
            const L = ax === 0 ? W : H, len = ax === 0 ? H : W, d = sides[ax];
            axRect(f, ax, d ? L - 3 : 3, len / 2, 3, len / 2, Tele, k, 'strip');
            for (let i = 1; i < 6; i++) f.mark('flow', ax === 0 ? { x: d ? L - 18 : 18, y: (i * len) / 6, x2: d ? -1 : 1, y2: 0, p: k } : { x: (i * len) / 6, y: d ? L - 18 : 18, x2: 0, y2: d ? -1 : 1, p: k });
          }
        }
        for (const q of shots) {
          const s = t - q.t, L = q.ax === 0 ? W : H;
          if (s < 0) continue;
          const d = -6 + p.v * s;
          if (d > L + 10) continue;
          const a = q.d ? L - d : d;
          if (q.ax === 0) f.bullet(a, q.c, p.r, 1, 'bullet'); else f.bullet(q.c, a, p.r, 1, 'bullet');
        }
      },
    };
  },
});
draftModule('firewall_rainx', {
  pace: 'every', noMirror: true,
  knobs: { tele: [1, 0.7], v: [36, 58], every: [0.8, 0.5], live: { size: [4.1, 5.4, 6.8] }, r: 5, lane: 34 },
});
draft({ boss, id: 'rain_cross', name: 'Port Scan: Crossroads', kind: 'variant', cls: 'small', idea: 'Дождь сразу по двум осям: одни пули идут слева направо, другие сверху вниз, каждая ось вдвое реже. Перекрёсток без светофора: смотреть надо в две стороны.', move: { mod: 'firewall_rainx' } });

/** Rain -> lanes fire in order, not at random: a slanted dotted wall sweeps over, with a skipped pair of lanes as the port. */
define('firewall_scan', {
  make(_e, p, rng) {
    const ax = p.axis < 0 ? rng.int(0, 1) : p.axis, side = rng.int(0, 1), count = Math.round(p.count);
    const L = ax === 0 ? W : H, len = ax === 0 ? H : W;
    const lanes = Math.floor(len / p.lane), off = (len - lanes * p.lane) / 2;
    const sweep = lanes * p.every + p.rest;
    const shots: { t: number; c: number }[] = [];
    const open: number[] = [];
    for (let k = 0; k < count; k++) {
      const o = rng.int(1, lanes - 3), dir = k % 2;
      open.push(o);
      for (let i = 0; i < lanes; i++) {
        const l = dir ? lanes - 1 - i : i;
        if (l === o || l === o + 1) continue;
        shots.push({ t: p.tele + k * sweep + i * p.every, c: off + (l + 0.5) * p.lane });
      }
    }
    const at = (d: number) => (side ? L - d : d);
    return {
      dur: p.tele + (count - 1) * sweep + lanes * p.every + (L + 20) / p.v,
      sample(t, f) {
        if (t < p.tele) {
          const k = t / p.tele;
          axRect(f, ax, at(3), len / 2, 3, len / 2, Tele, k, 'strip');
          for (let i = 1; i < 6; i++) f.mark('flow', ax === 0 ? { x: at(18), y: (i * len) / 6, x2: side ? -1 : 1, y2: 0, p: k } : { x: (i * len) / 6, y: at(18), x2: 0, y2: side ? -1 : 1, p: k });
        }
        // The open pair of lanes of the current sweep is marked at the edge.
        const k0 = clamp(Math.floor((t - p.tele + 0.8) / sweep), 0, count - 1);
        if (t > p.tele - 0.8 && t < p.tele + k0 * sweep + lanes * p.every) {
          const c = off + (open[k0] + 1) * p.lane;
          f.mark('port', ax === 0 ? { x: at(6), y: c, x2: 6, y2: p.lane, p: 1 } : { x: c, y: at(6), x2: p.lane, y2: 6, p: 1 });
        }
        for (const q of shots) {
          const s = t - q.t;
          if (s < 0) continue;
          const d = -6 + p.v * s;
          if (d > L + 10) continue;
          if (ax === 0) f.bullet(at(d), q.c, p.r, 1, 'bullet'); else f.bullet(q.c, at(d), p.r, 1, 'bullet');
        }
      },
    };
  },
});
draftModule('firewall_scan', {
  pace: 'rest', noMirror: true,
  knobs: { tele: [1, 0.7], v: [40, 58], every: [0.26, 0.2], rest: [1.6, 1.1], count: { size: [1, 2, 3] }, r: 6, lane: 30, axis: -1 },
});
draft({ boss, id: 'rain_scan', name: 'Port Scan: Sweep', kind: 'variant', cls: 'small', idea: 'Те же пули из края, но полосы стреляют по порядку, как сканер портов: получается косая стена из пуль, бегущая по арене, а две пропущенные полосы и есть проход. Каждый следующий проход сканера идёт в обратную сторону.', move: { mod: 'firewall_scan' } });

/** Comb -> strips on both axes at once: only the square cells between them are safe. */
define('firewall_combx', {
  make(_e, p, rng) {
    const count = Math.round(p.count), P = p.period;
    const ox = rng.range(0, P), oy = rng.range(0, P);
    return {
      dur: p.tele + (count - 1) * p.every + p.live + 0.15,
      sample(t, f) {
        for (let i = 0; i < count; i++) {
          strike(t - i * p.every, p.tele, p.live, 0.25, (s, k) => {
            const sx = (ox + i * P * 0.5) % P, sy = (oy + i * P * 0.5) % P;
            for (let c = sx - P; c < W + P; c += P) f.rect(c, H / 2, p.strip / 2, H / 2, 0, s, k, 'strip');
            for (let c = sy - P; c < H + P; c += P) f.rect(W / 2, c, W / 2, p.strip / 2, 0, s, k, 'strip');
          });
        }
      },
    };
  },
});
draftModule('firewall_combx', {
  pace: 'every', excl: ['lane', 'grid'],
  knobs: { tele: [1.6, 1.1], live: 0.39, strip: 22, period: { size: [100, 86, 76] }, count: 2, every: [1.6, 1.0] },
});
draft({ boss, id: 'comb_grid', name: 'Packet Filter: Mesh', kind: 'variant', cls: 'bands', idea: 'Полосы сразу по двум осям: безопасны только квадратные ячейки между ними. Второй удар сдвинут на полшага, и его ячейки стоят на перекрёстках первого: прыжок по диагонали.', move: { mod: 'firewall_combx' } });

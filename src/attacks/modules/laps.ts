// Attacks that the players clear by driving a lap around them (Disk Defragmenter): Bad Sectors and Locked File.
import { Rng } from '../../core/rng';
import { wrapAngle } from '../../core/math';
import { define, type Atk, type HostApi, type Params, type Target } from '../engine';
import { Fade, Live, Tele, type Frame } from '../frame';
import { H, TAU, W, clamp, clamp01, round1 } from '../util';

// ---- Laps around a thing on the arena, counted by the host like a lap around the scraps of a fallen friend (Host.updateClouds):
// either way, anywhere between `r` and `R` from the centre, turning back takes nothing away, leaving starts over.
interface Lap { at: number; lo: number; hi: number; last: number | null; from: number }
interface Progress { prog: number; start: number; dir: number; inside: boolean }
const LAPS = new WeakMap<Atk, Map<number, Map<string, Lap>>>();
/** The dots of the lap ring. */
const DOTS = 28, STEP = TAU / DOTS;

/** The best lap anybody has around thing `i` of the attack: 1 = a full lap, from the angle `start`, the way `dir`. */
function lapAround(e: Atk, i: number, ts: Target[], x: number, y: number, r: number, R: number): Progress {
  let all = LAPS.get(e);
  if (!all) LAPS.set(e, (all = new Map()));
  let st = all.get(i);
  if (!st) all.set(i, (st = new Map()));
  const best: Progress = { prog: 0, start: -Math.PI / 2, dir: 1, inside: false };
  for (const q of ts) {
    const dx = q.x - x, dy = q.y - y, d = Math.hypot(dx, dy);
    if (d >= R || d <= r) { st.delete(q.id); continue; }
    const a = Math.atan2(dy, dx);
    let o = st.get(q.id);
    if (!o) st.set(q.id, (o = { at: 0, lo: 0, hi: 0, last: null, from: a }));
    if (o.last !== null) o.at += clamp(wrapAngle(a - o.last), -0.6, 0.6);
    o.last = a;
    o.lo = Math.min(o.lo, o.at); o.hi = Math.max(o.hi, o.at);
    // Driven forwards from the lowest point, or backwards from the highest: whichever is longer.
    const fwd = o.at - o.lo, back = o.hi - o.at, prog = Math.max(fwd, back) / TAU;
    if (!best.inside || prog > best.prog) Object.assign(best, { prog, inside: true, ...(fwd >= back ? { start: o.from + o.lo, dir: 1 } : { start: o.from + o.hi, dir: -1 }) });
  }
  return best;
}
/**
 * The host publishes the lap under key 100 + i: the dot it started at (snapped to the ring of dots) and how many dots are lit, signed by
 * the way it goes. The dot under the car lights the moment it enters, then one more for every 1/28 of the lap.
 */
function showLap(h: HostApi, e: Atk, i: number, g: Progress) {
  const lit = g.inside ? Math.min(DOTS, Math.floor(g.prog * DOTS) + 1) * g.dir : 0;
  const start = Math.round((-Math.PI / 2 + Math.round((g.start + Math.PI / 2) / STEP) * STEP) * 1000) / 1000 + 0; // + 0: never -0
  const old = e.d.k[100 + i];
  if (!old || old[1] !== lit || (lit && old[0] !== start)) h.patch(e, 100 + i, [start, lit]);
}
/** The area of the lap: a ring of dots, the ones driven so far bright, from where the car came in, the way it goes. */
function lapRing(f: Frame, e: Atk, i: number, x: number, y: number, R: number, k: number) {
  const s = e.d.k[100 + i], start = s?.[0] ?? -Math.PI / 2, lit = s?.[1] ?? 0, dir = lit < 0 ? -1 : 1, a: number[] = [], b: number[] = [];
  for (let j = 0; j < DOTS; j++) {
    const g = start + dir * j * STEP;
    (j < Math.abs(lit) ? a : b).push(x + Math.cos(g) * R, y + Math.sin(g) * R);
  }
  if (b.length) f.mark('dots', { pts: b, p: 0.35 * k });
  if (a.length) f.mark('dots', { pts: a, p: 1 });
}

/**
 * Bad Sectors. `n` traps with a deadly core appear away from everybody and never go away by themselves: a full lap around a trap,
 * anywhere within `ring` px of it, deletes it (key 1 + i: the moment). For the director it is gone `stays` seconds after its warning.
 */
define('traps', {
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
      const g = lapAround(e, i, h.targets(), pts[i * 2], pts[i * 2 + 1], p.core, p.ring);
      if (g.prog >= 1) h.patch(e, 1 + i, [Math.round(t * 1000) / 1000]);
      else showLap(h, e, i, g);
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

/**
 * Locked File. Only with company (`team` in config/modules.ts): a random player is locked in a round cage `rc` px across that wanders
 * slowly like the boss (`v`, `rest`). Somebody else drives a full lap around it, within `ring` px of its centre, and it opens (key 1:
 * the moment). It opens by itself when the one inside is gone. Alone, nobody could open it: then it ends at once.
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
define('cage', {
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
    const g = lapAround(e, 0, ts.filter((q) => q.id !== id), x, y, p.rc + 6, p.ring);
    if (g.prog >= 1) h.patch(e, 1, [Math.round(t * 1000) / 1000]);
    else showLap(h, e, 0, g);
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

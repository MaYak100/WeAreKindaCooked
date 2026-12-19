import { ARENA, STRIKE } from '../config/game';
import { TAU, clamp, clamp01, hypot } from '../core/math';
import { Fade, Frame, Live, Tele } from './frame';
import type { Atk, HostApi, Target } from './engine';
import type { Rng } from '../core/rng';

export const W = ARENA.w, H = ARENA.h;

/** Telegraph -> live -> fade timeline. Calls `cb(state, progress)` when something is visible. */
export function strike(t: number, tele: number, live: number, fade: number, cb: (s: number, p: number) => void) {
  if (t < 0) return;
  if (t < tele) cb(Tele, t / tele);
  else if (t < tele + live) cb(Live, t - tele);
  else { fade = Math.min(fade, STRIKE.fade); if (t < tele + live + fade) cb(Fade, (t - tele - live) / fade); } // a sheet that struck is gone at once
}

/** Distance from a point to the farthest arena corner. */
export const farCorner = (x: number, y: number) => hypot(Math.max(x, W - x), Math.max(y, H - y));

/** How far a ray from a point inside the arena goes before it leaves it. */
export function exitDist(x: number, y: number, a: number): number {
  const c = Math.cos(a), s = Math.sin(a);
  return Math.min(Math.abs(c) < 1e-6 ? Infinity : ((c > 0 ? W : 0) - x) / c, Math.abs(s) < 1e-6 ? Infinity : ((s > 0 ? H : 0) - y) / s);
}

/** Reflect a coordinate between two walls (closed-form bouncing). */
export function fold(v: number, lo: number, hi: number): number {
  const l = hi - lo;
  let u = (v - lo) % (2 * l);
  if (u < 0) u += 2 * l;
  return lo + (u > l ? 2 * l - u : u);
}

/** Segments of [0, len] that are NOT covered by gaps (centre, half width). cb(centre, halfLength). */
export function solidParts(len: number, gaps: { c: number; h: number }[], cb: (c: number, h: number) => void) {
  const g = gaps.slice().sort((a, b) => a.c - b.c);
  let at = 0;
  for (const q of g) {
    const a = q.c - q.h, b = q.c + q.h;
    if (a > at) cb((at + a) / 2, (a - at) / 2);
    at = Math.max(at, b);
  }
  if (at < len) cb((at + len) / 2, (len - at) / 2);
}

/** A rect given in (along, across) coordinates: axis 0 = "along" is x, axis 1 = "along" is y. */
export function axRect(f: Frame, axis: number, along: number, across: number, ha: number, hc: number, s: number, p: number, st: string, v?: string | number) {
  return axis === 0 ? f.rect(along, across, ha, hc, 0, s, p, st, v) : f.rect(across, along, hc, ha, 0, s, p, st, v);
}

/** Dotted guide that shows a future path. */
export function dots(f: Frame, n: number, p: number, at: (u: number) => [number, number]) {
  const pts: number[] = [];
  for (let i = 0; i < n; i++) { const q = at((i + 0.5) / n); pts.push(q[0], q[1]); }
  f.mark('dots', { pts, p });
}

/** Bullet flight: optional acceleration, curve, sine, return, bounces. All closed-form. */
export interface Flight { acc?: number; curve?: number; sineA?: number; sineF?: number; ret?: number; bounce?: number; grow?: number; r: number }

const P = { x: 0, y: 0, r: 0, gone: false };
export function flyTo(x: number, y: number, a: number, v: number, q: number, o: Flight): typeof P {
  let dist: number;
  if (o.ret) {
    const u = q / o.ret;
    dist = ((v * o.ret) / Math.PI) * Math.sin(Math.PI * clamp01(u));
    P.gone = u > 1;
  } else {
    const acc = o.acc || 0;
    // Deceleration stops at 30% of the initial speed.
    const tq = acc < 0 ? Math.min(q, (-0.7 * v) / acc) : q;
    dist = v * tq + 0.5 * acc * tq * tq + (q - tq) * v * 0.3;
    P.gone = !o.bounce && dist > 560;
  }
  const ang = a + (o.curve || 0) * q;
  const c = Math.cos(ang), s = Math.sin(ang);
  const side = o.sineA ? o.sineA * Math.sin((o.sineF || 4) * q) : 0;
  P.x = x + c * dist - s * side;
  P.y = y + s * dist + c * side;
  P.r = o.r + (o.grow || 0) * q;
  if (o.bounce) { P.x = fold(P.x, P.r, W - P.r); P.y = fold(P.y, P.r, H - P.r); }
  return P;
}

/** Arcs of a ring with `n` gaps of angular half width `gh`, gap centres at g0 + i * TAU / n. */
export function gapRing(f: Frame, x: number, y: number, r: number, w: number, n: number, g0: number, gh: number, s: number, p: number, st = 'ring') {
  if (n <= 0) { f.arc(x, y, r, w, 0, TAU, s, p, st); return; }
  const step = TAU / n;
  for (let i = 0; i < n; i++) f.arc(x, y, r, w, g0 + i * step + gh, step - gh * 2, s, p, st);
}

export const nearest = (ts: Target[], x: number, y: number) =>
  ts.reduce<Target | null>((b, t) => (!b || hypot(t.x - x, t.y - y) < hypot(b.x - x, b.y - y) ? t : b), null);

/** Where the target will be in `s` seconds if nothing changes, kept inside the arena. */
export const ahead = (t: Target, s: number): [number, number] =>
  [clamp(t.x + t.vx * s, 10, W - 10), clamp(t.y + t.vy * s, 10, H - 10)];

export const ids = (h: HostApi) => h.targets().map((t) => t.id);
export const pickTarget = (h: HostApi, rng: Rng) => { const t = h.targets(); return t.length ? rng.pick(t) : null; };
/** One player for the whole attack; somebody else only if that one is gone. Host only. */
export function chase(h: HostApi, e: Atk, rng: Rng): Target | null {
  const ts = h.targets(), t = ts.find((q) => q.id === e.d.tg?.[0]) ?? (ts.length ? rng.pick(ts) : null);
  e.d.tg = t ? [t.id] : [];
  return t;
}
/** Every player in turn, in a random order: shot `i` at player `j` starts at `i * every + j * stagger` and is stored under `slot(i, j)`. */
export const everyone = (h: HostApi, e: Atk, rng: Rng) => { e.d.tg = rng.shuffle(ids(h)); };
/**
 * `n` shots a wave for the whole team, whatever its size: the shares are as even as they can be and who gets the odd one is random.
 * Shot `j` of wave `i` goes to e.d.tg[j], `j * stagger` after the wave starts, and is stored under `slot(i, j)`. Host only.
 */
export const share = (h: HostApi, e: Atk, rng: Rng, n: number) => { const t = rng.shuffle(ids(h)); e.d.tg = t.length ? Array.from({ length: n }, (_, j) => t[j % t.length]) : []; };
export const slot = (i: number, j: number) => i * 8 + j;
export const round1 = (v: number) => Math.round(v * 10) / 10;
export { TAU, clamp, clamp01, hypot };

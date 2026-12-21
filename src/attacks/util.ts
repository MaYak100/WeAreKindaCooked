import { ARENA, GRAVITY, LYING, STRIKE } from '../config/game';
import { TAU, clamp, clamp01, hypot } from '../core/math';
import { Fade, Frame, Live, Tele, type Surge } from './frame';
import type { Atk, HostApi, Target } from './engine';
import type { Rng } from '../core/rng';

export const W = ARENA.w, H = ARENA.h;

/** The opening of a wall that crosses the arena: axis 0 = an upright wall (it moves along x), 1 = a lying one, which gets it wider (LYING in config/game.ts). */
export const wide = (gap: number, ax: number) => LYING.gap(gap, ax !== 0);

/** Telegraph -> live -> fade timeline. Calls `cb(state, progress)` when something is visible. */
export function strike(t: number, tele: number, live: number, fade: number, cb: (s: number, p: number) => void) {
  if (t < 0) return;
  if (t < tele) cb(Tele, t / tele);
  else if (t < tele + live) cb(Live, t - tele);
  else { fade = Math.min(fade, STRIKE.fade); if (t < tele + live + fade) cb(Fade, (t - tele - live) / fade); } // a sheet that struck is gone at once
}

/**
 * One push of a gravity, and the only way its speed may change. From zero at `t0` it grows smoothly to `v` px/s in `up` seconds, holds,
 * and brakes just as smoothly for `down` seconds to be at exactly zero at `t1` (Infinity: it never stops). So a gravity never starts at
 * full speed and never turns while it moves: the next push begins where this one ended, at zero. A push shorter than `up` + `down`
 * splits its time between the two. Adds to `out`, so that pushes in a row give one speed and one distance, and returns it.
 */
export function surge(out: Surge, t: number, t0: number, t1: number, v: number, up = GRAVITY.ramp, down = up): Surge {
  const s = t - t0, half = (t1 - t0) / 2;
  if (s <= 0 || half <= 0) return out;
  up = Math.min(up, half); down = Math.min(down, half);
  // Smoothstep, its slope and its area from 0 to x.
  const ease = (x: number) => x * x * (3 - 2 * x), slope = (x: number) => 6 * x * (1 - x), area = (x: number) => x * x * x * (1 - x / 2);
  if (s < up) { const x = s / up; out.v += v * ease(x); out.dv += (v * slope(x)) / up; out.x += v * up * area(x); return out; }
  if (t < t1 - down) { out.v += v; out.x += v * (s - up / 2); return out; }
  const all = v * (t1 - t0 - up / 2 - down / 2);
  if (t < t1) { const y = (t1 - t) / down; out.v += v * ease(y); out.dv -= (v * slope(y)) / down; out.x += all - v * down * area(y); return out; }
  out.x += all;
  return out;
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

/**
 * Dotted guide that shows a future path. The dots never move: what travels the path passes `from` (0..1) of it
 * and the dots behind are gone one by one, the rest stay where they were.
 */
export function dots(f: Frame, n: number, p: number, at: (u: number) => [number, number], from = 0) {
  const pts: number[] = [];
  for (let i = 0; i < n; i++) { const u = (i + 0.5) / n; if (u >= from) { const q = at(u); pts.push(q[0], q[1]); } }
  if (pts.length) f.mark('dots', { pts, p });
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
/** Where the car is going: its velocity, or where its nose points when it barely moves. */
export const heading = (q: Target) => (hypot(q.vx, q.vy) > 20 ? Math.atan2(q.vy, q.vx) : q.a);
/** Shot `i` of a cast is for the players in turn, so the count is for the whole team. Host only. */
export function inTurn(h: HostApi, e: Atk, i: number): Target | null {
  const tg = e.d.tg || [], ts = h.targets();
  if (!ts.length) return null;
  return (tg.length ? ts.find((z) => z.id === tg[i % tg.length]) : null) ?? ts[i % ts.length];
}
/**
 * `n` shots a wave for the whole team, whatever its size: the shares are as even as they can be and who gets the odd one is random.
 * Shot `j` of wave `i` goes to e.d.tg[j], `j * stagger` after the wave starts, and is stored under `slot(i, j)`. Host only.
 */
export const share = (h: HostApi, e: Atk, rng: Rng, n: number) => { const t = rng.shuffle(ids(h)); e.d.tg = t.length ? Array.from({ length: n }, (_, j) => t[j % t.length]) : []; };
export const slot = (i: number, j: number) => i * 8 + j;
export const round1 = (v: number) => Math.round(v * 10) / 10;
export { TAU, clamp, clamp01, hypot };

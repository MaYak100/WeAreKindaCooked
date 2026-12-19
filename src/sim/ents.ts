import { ARENA, PLAYER } from '../config/game';
import { clamp, clamp01, hypot, lerp, lerpAngle, wrapAngle } from '../core/math';
import type { EntDef, EntType, Target } from '../attacks/engine';
import { Fade, Frame, Live, Tele } from '../attacks/frame';

/** Host-simulated hazards that continuously follow players. */
export interface Ent extends EntDef { id: number; src: number; type: EntType; x: number; y: number; a: number; age: number; phase: number }

const FADE = 0.35;

export interface EntWorld { targets: Target[]; clouds: { id: string; x: number; y: number }[]; eatCloud(id: string): void }

/** Returns false when the entity is gone. */
export function stepEnt(e: Ent, dt: number, w: EntWorld): boolean {
  e.age += dt;
  if (e.age < e.tele) return true;
  if (e.age > e.tele + e.life) return e.age < e.tele + e.life + FADE + e.trail;
  let tx = ARENA.w / 2, ty = ARENA.h / 2;
  if (e.type === 'collector' && w.clouds.length) {
    const c = w.clouds.reduce((b, q) => (hypot(q.x - e.x, q.y - e.y) < hypot(b.x - e.x, b.y - e.y) ? q : b));
    tx = c.x; ty = c.y;
    if (hypot(tx - e.x, ty - e.y) < e.r * 0.7) w.eatCloud(c.id);
  } else {
    let t = w.targets.find((q) => q.id === e.target);
    if (!t && w.targets.length) { t = w.targets[Math.floor(Math.random() * w.targets.length)]; e.target = t.id; }
    if (t) { tx = e.lean ? lerp(t.x, ARENA.w * (e.lean < 0 ? 0.25 : 0.75), Math.abs(e.lean)) : t.x; ty = t.y; }
  }
  const want = Math.atan2(ty - e.y, tx - e.x);
  e.phase += dt;
  const wob = e.type === 'worm' ? Math.sin(e.phase * 2.2) * 0.35 : 0;
  e.a = wrapAngle(e.a + clamp(wrapAngle(want + wob - e.a), -e.turn * dt, e.turn * dt));
  e.x = clamp(e.x + Math.cos(e.a) * e.v * dt, e.r * 0.5, ARENA.w - e.r * 0.5);
  e.y = clamp(e.y + Math.sin(e.a) * e.v * dt, e.r * 0.5, ARENA.h - e.r * 0.5);
  return true;
}

const TYPES: EntType[] = ['homing', 'stalker', 'worm', 'collector'];
export type EntWire = number[];
const r1 = (v: number) => Math.round(v * 10) / 10;
export const packEnt = (e: Ent): EntWire =>
  [e.id, TYPES.indexOf(e.type), r1(e.x), r1(e.y), Math.round(e.a * 100) / 100, e.r, Math.round(e.age * 100) / 100, e.tele, e.life, e.src, e.trail];

/** Client view: buffered states, interpolated a little in the past. */
export interface EntView {
  id: number; type: EntType; r: number; tele: number; life: number; src: number; trailLife: number;
  buf: { t: number; x: number; y: number; a: number; age: number }[];
  trail: { t: number; x: number; y: number }[];
}

export function receiveEnts(views: Map<number, EntView>, t: number, list: EntWire[]) {
  const seen = new Set<number>();
  for (const w of list) {
    seen.add(w[0]);
    let v = views.get(w[0]);
    if (!v) {
      v = { id: w[0], type: TYPES[w[1]], r: w[5], tele: w[7], life: w[8], src: w[9], trailLife: w[10], buf: [], trail: [] };
      views.set(v.id, v);
    }
    v.buf.push({ t, x: w[2], y: w[3], a: w[4], age: w[6] });
    if (v.buf.length > 12) v.buf.shift();
    if (v.trailLife && w[6] > v.tele && w[6] < v.tele + v.life) v.trail.push({ t, x: w[2], y: w[3] });
  }
  for (const id of views.keys()) if (!seen.has(id)) views.delete(id);
}

export function sampleEnt(v: EntView, t: number): { x: number; y: number; a: number; age: number } {
  const b = v.buf;
  for (let i = b.length - 1; i > 0; i--) {
    if (b[i - 1].t <= t) {
      const p = b[i - 1], q = b[i];
      // Up to 120 ms of extrapolation when a packet is late.
      const u = clamp((t - p.t) / Math.max(0.001, q.t - p.t), 0, 1 + 0.12 / Math.max(0.02, q.t - p.t));
      return { x: lerp(p.x, q.x, u), y: lerp(p.y, q.y, u), a: lerpAngle(p.a, q.a, u), age: lerp(p.age, q.age, u) };
    }
  }
  return b[0];
}

/** Turn a streamed entity into hazards. `now` is the already delayed render time. */
export function emitEnt(v: EntView, now: number, f: Frame) {
  const s = sampleEnt(v, now);
  if (!s) return;
  f.src = v.src;
  const end = s.age - v.tele - v.life;
  const st = s.age < v.tele ? Tele : end > 0 ? Fade : Live;
  const p = st === Tele ? clamp01(s.age / v.tele) : st === Fade ? clamp01(end / FADE) : s.age - v.tele;
  if (v.trailLife) {
    while (v.trail.length && now - v.trail[0].t > v.trailLife) v.trail.shift();
    let px = -1, py = -1;
    for (const q of v.trail) {
      if (q.t > now) break;
      if (px >= 0) {
        const left = v.trailLife - (now - q.t);
        f.beam(px, py, q.x, q.y, v.r * 0.85, left < 0.35 ? Fade : Live, left < 0.35 ? 1 - left / 0.35 : 9, 'trail');
      }
      px = q.x; py = q.y;
    }
  }
  if (st === Fade && p >= 1) return;
  const look = v.type === 'homing' ? 'missile' : v.type === 'worm' ? 'worm' : v.type === 'collector' ? 'collector' : 'stalker';
  const h = f.circle(s.x, s.y, v.r, st, p, look, s.a);
  if (v.type === 'stalker' || v.type === 'collector') h.drain = true;
  if (v.type === 'stalker') h.rate = PLAYER.drain * PLAYER.stalkerDrain;
}

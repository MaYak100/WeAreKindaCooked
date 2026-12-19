import type { Vec } from '../core/types';
import { Rng } from '../core/rng';
import { DIFFICULTY, SIZES, type Size } from '../config/game';
import { Frame, Live, Tele, mirrorSince } from './frame';

/** Resolved parameters of one attack. Plain numbers (and a few strings), so they travel over the network as they are. */
export type Params = Record<string, any>;

export interface AtkData {
  /** Target player ids. */ tg?: string[];
  /** Host decisions made while the attack runs: step index -> numbers (lock points, angles...). */
  k: Record<number, number[]>;
}

/** The single network event that describes an attack. Everything else is computed locally from it. */
export interface Atk {
  id: number;
  mod: string;
  /** Start, host clock, seconds. */ t: number;
  seed: number;
  p: Params;
  /** Boss body the attack belongs to (Gemini has two). */ bi: number;
  d: AtkData;
  /** 1 = add a copy mirrored across the arena centre. */ mx?: number;
  /** 1 = play backwards. */ rev?: number;
  /** Boss positions that make() asked for, recorded by the host so that every client gets the same ones. */ anc?: number[];
}

/** What an attack may read on any client. */
export interface SampleCtx {
  /** Boss body position at a host time. Deterministic: the host announces boss movement ahead of time. */
  boss(i: number, t: number): Vec;
  bodies(): number;
  /** Where this client sees a player. Cosmetic use only (tracers). */
  player(id: string): Vec | null;
}

export interface Target { id: string; x: number; y: number; vx: number; vy: number; a: number }

/** What an attack may ask the host for. */
export interface HostApi {
  now: number;
  rng: Rng;
  targets(): Target[];
  clouds(): { id: string; x: number; y: number }[];
  boss(i: number, t: number): Vec;
  /** Publish a decision: stored in e.d.k[key] on every client. */
  patch(e: Atk, key: number, v: number[]): void;
  /** Freeze the boss until `t0`, then dash to a point. */
  dash(bi: number, t0: number, dur: number, x: number, y: number): void;
  hold(bi: number, until: number): void;
  spawn(e: Atk, type: EntType, x: number, y: number, a: number, o: Partial<EntDef>): void;
  clearExcept(id: number): void;
}

export type EntType = 'homing' | 'stalker' | 'worm' | 'collector';
/** lean: it aims this share of the way from its target to the middle of the left (< 0) or the right (> 0) half of the arena. */
export interface EntDef { r: number; v: number; turn: number; life: number; tele: number; trail: number; target: string; lean: number }

export interface Inst {
  /** Seconds until nothing is left. Infinity = until the boss dies. */
  dur: number;
  sample(t: number, f: Frame): void;
}

export interface ModuleCode {
  make(e: Atk, p: Params, rng: Rng, ctx: SampleCtx): Inst;
  /** Host only, once, before the event is sent. */
  plan?(h: HostApi, e: Atk, p: Params, rng: Rng): void;
  /** Host only, every update. `t` = seconds since the start. */
  tick?(h: HostApi, e: Atk, p: Params, t: number): void;
}

export const CODE: Record<string, ModuleCode> = {};
export const define = (id: string, m: ModuleCode) => { CODE[id] = m; };

/** Knob: a constant, a [slow, fast] tempo range scaled by intensity, one value per size, or a random pick. See config/modules.ts. */
export type Knob = number | string | [number, number] | { pick: (number | string)[] } | { size: [Level, Level, Level] };
type Level = number | [number, number];
export type Knobs = Record<string, Knob>;
/** The knobs that may be tempo ranges. Anything else must not depend on the tier. */
export const TEMPO = ['tele', 'v', 'acc', 'om', 'every', 'period', 'time', 'spin', 'arm', 'track', 'lock', 'close', 'fly', 'sp', 'turn', 'blast', 'fill', 'pulse', 'off', 'rest', 'g', 'pull', 'push', 'fling', 'freeze', 'freezeFor', 'swayF'];

/** How fast things fly and travel. The tier speeds these up 1.5 times slower than warnings and pauses get shorter (DIFFICULTY.speedScale). */
export const SPEED = ['v', 'acc'];

export function resolveKnobs(def: { knobs: Knobs; pace?: string }, over: Knobs | undefined, intensity: number, rng: Rng, size: Size = 'normal'): Params {
  const p: Params = {};
  const all = over ? { ...def.knobs, ...over } : def.knobs;
  for (const k in all) {
    const q = all[k], v = typeof q === 'object' && 'size' in q ? q.size[SIZES.indexOf(size)] : q;
    if (Array.isArray(v)) p[k] = Math.round((v[0] + (v[1] - v[0]) * intensity * (SPEED.includes(k) ? DIFFICULTY.speedScale : 1)) * 1000) / 1000;
    else if (typeof v === 'object') p[k] = rng.pick((v as { pick: (number | string)[] }).pick);
    else p[k] = v;
  }
  if (def.pace) p[def.pace] = Math.round(p[def.pace] * DIFFICULTY.sizes[size].pace * 1000) / 1000;
  if (p.tele !== undefined) p.tele = Math.max(DIFFICULTY.minTelegraph, p.tele);
  return p;
}

export interface Running { e: Atk; inst: Inst; fresh: boolean }

/** Seconds of "rewind" warning before a reversed attack starts. */
export const REWIND = 1.3;

export function instantiate(e: Atk, ctx: SampleCtx): Inst {
  // Inside make() boss positions come from the event (clients) or are recorded into it (host).
  let making = true, i = 0;
  const rec = !e.anc;
  const anc = (e.anc ??= []);
  const wrapped: SampleCtx = {
    bodies: () => ctx.bodies(),
    player: (id) => ctx.player(id),
    boss(b, t) {
      if (!making) return ctx.boss(b, t);
      if (rec) { const q = ctx.boss(b, t); anc.push(Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10); }
      i += 2;
      return { x: anc[i - 2], y: anc[i - 1] };
    },
  };
  const inst = CODE[e.mod].make(e, e.p, new Rng(e.seed), wrapped);
  making = false;
  if (!e.rev) return inst;
  const len = inst.dur, skip = e.p.tele || 0;
  const tmp = new Frame();
  return {
    dur: REWIND + len - skip,
    sample(t, f) {
      const warn = t < REWIND;
      tmp.reset();
      tmp.src = f.src;
      // During the warning the first two seconds of the rewound attack scroll by as a harmless preview.
      inst.sample(len - (warn ? (t / REWIND) * Math.min(1.6, len) : t - REWIND), tmp);
      for (const h of tmp.haz) {
        if (h.s !== Live) continue;
        if (warn) { h.s = Tele; h.p = 0.35 * (t / REWIND); }
        f.haz.push(h);
      }
    },
  };
}

/** Sample every running attack at host time `now` into `f`. */
export function sampleAll(list: readonly Running[], now: number, f: Frame) {
  f.reset();
  for (const r of list) {
    const t = now - r.e.t;
    if (t < 0 || t > r.inst.dur) continue;
    const hi = f.haz.length, di = f.deco.length;
    f.src = r.e.id;
    r.inst.sample(t, f);
    if (r.e.mx) mirrorSince(f, hi, di);
  }
}

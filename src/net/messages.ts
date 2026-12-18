import type { Atk } from '../attacks/engine';
import type { SkinId } from '../config/skins';
import type { BossId, PlayerInfo, RunPhase, RunSummary } from '../core/types';
import type { EntWire } from '../sim/ents';

/** [id, t, x, y, vx, vy, angle, flags, hp, maxHp, charge, distance, hits, reviveSpeed, laps] */
export type CarWire = [string, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
export const FLAG = { drift: 1, inv: 2, shield: 4, phase: 8, boost: 16 };

/** [t0, duration, x0, y0, x1, y1, dash] */
export type SegWire = [number, number, number, number, number, number, number];

export interface BossState { id: BossId; tier: number; hpMax: number; bodies: number; startedAt: number }
export type PState = 'alive' | 'dead' | 'out';

export type Msg =
  // client -> host
  | { m: 'hello'; name: string; color: number; skin: SkinId }
  | { m: 'prof'; name: string; color: number; skin: SkinId }
  | { m: 'died'; x: number; y: number; by: number }
  | { m: 'pick'; i: number }
  | { m: 'wipe' }
  | { m: 'ping'; c: number }
  // everyone -> everyone
  | { m: 'car'; c: CarWire }
  | { m: 'bump'; x: number; y: number }
  | { m: 'bye' }
  // host -> clients
  | { m: 'pong'; c: number; h: number }
  | { m: 'deny'; why: 'full' }
  | { m: 'roster'; players: PlayerInfo[] }
  | { m: 'run'; phase: RunPhase; t: number; tier: number; boss?: BossState; sum?: RunSummary; offers?: Record<string, string[]>; time?: number; taken?: Record<string, string[]> }
  | { m: 'phase'; i: number; name: string }
  | { m: 'atk'; e: Atk; name: string }
  | { m: 'patch'; id: number; k: number; v: number[] }
  | { m: 'seg'; bi: number; from: number; s: SegWire[] }
  /** `by`: a player wiped the screen with the ability. */
  | { m: 'clr'; keep: number[]; by?: string }
  | { m: 'state'; id: string; s: PState; x: number; y: number; by?: string }
  | { m: 'picked'; n: number; of: number }
  | { m: 'snap'; t: number; hp: number; cl: [string, number, number, number, number][]; en: EntWire[]; cars: CarWire[] };

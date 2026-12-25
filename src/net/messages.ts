import type { Atk } from '../attacks/engine';
import type { EyesId, SkinId } from '../config/skins';
import type { BossId, PlayerInfo, RunPhase, RunSummary } from '../core/types';
import type { EntWire } from '../sim/ents';

/** [id, t, x, y, vx, vy, angle, flags, hp, maxHp, charge, distance, hits, 1 (a free place: it was the revive speed), laps] */
export type CarWire = [string, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
export const FLAG = { drift: 1, inv: 2, shield: 4, phase: 8, boost: 16 };

/** [t0, duration, x0, y0, x1, y1, dash] */
export type SegWire = [number, number, number, number, number, number, number];

/** [t (host clock), src (attack id, -1 = window edge), HP, kind: 0 hit, 1 drain, 2 shield block]. Drain is summed per second. */
export type DmgWire = [number, number, number, number];
/** direct: peer to peer, relay: through TURN, local: same browser. */
export type NetPath = 'direct' | 'relay' | 'local' | 'unknown';

export interface BossState { id: BossId; tier: number; hpMax: number; bodies: number; startedAt: number }
export type PState = 'alive' | 'dead' | 'out';

export type Msg =
  // client -> host
  /** `v`: the build, so a tab left open from an older deploy does not play with a newer host. `x`: a test player (bot, god mode...). */
  | { m: 'hello'; name: string; color: number; skin: SkinId; eyes?: EyesId; v?: string; x?: 1 }
  /** HP this player lost since the last batch (balance statistics). */
  | { m: 'dmg'; d: DmgWire[] }
  /** How this guest reached the host, once after connecting. */
  | { m: 'net'; path: NetPath; ms: number }
  | { m: 'prof'; name: string; color: number; skin: SkinId; eyes?: EyesId }
  | { m: 'died'; x: number; y: number; by: number }
  | { m: 'pick'; i: number }
  | { m: 'wipe' }
  /** `r`: this guest's typical round trip, seconds. */
  | { m: 'ping'; c: number; r?: number }
  // everyone -> everyone
  | { m: 'car'; c: CarWire }
  | { m: 'bump'; x: number; y: number }
  /** System Restore where the healer stood: everybody alive close enough takes the HP. */
  | { m: 'heal'; x: number; y: number; hp: number }
  | { m: 'bye' }
  // host -> clients
  | { m: 'pong'; c: number; h: number }
  | { m: 'deny'; why: 'full' | 'version' }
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
  | { m: 'snap'; t: number; hp: number; /** Scraps: [id, x, y, fade, lap -1..1, the bearing where the lap began]. */ cl: [string, number, number, number, number, number][]; en: EntWire[]; cars: CarWire[] };

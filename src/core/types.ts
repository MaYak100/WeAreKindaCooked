import type { SkinId } from '../config/skins';

export type BossId =
  | 'defender' | 'kaspersky' | 'firewall' | 'gc' | 'taskmgr' | 'defrag'
  | 'claude' | 'chatgpt' | 'gemini' | 'mcafee' | 'ccleaner' | 'update';

export interface Vec { x: number; y: number }

export interface PlayerInfo {
  id: string;
  name: string;
  /** Index into PLAYER_COLORS. */
  color: number;
  skin: SkinId;
  host: boolean;
}

/** Run phases, decided by the host. */
export type RunPhase = 'lobby' | 'intro' | 'fight' | 'outro' | 'upgrade' | 'over';

export interface RunSummary {
  /** Deleted bosses, in order. */
  bosses: { id: BossId; name: string }[];
  tier: number;
  /** Seconds. */
  time: number;
  killer: string;
  /** The boss that ended the run; absent when the desktop did (or from an older host). */
  killerId?: BossId;
  players: SummaryPlayer[];
}

export interface SummaryPlayer {
  id: string; name: string; color: number; skin: SkinId;
  distance: number; laps: number; hits: number; deaths: number; revives: number;
  /** Boss HP this player took away: distance plus lap bonuses. Absent from an older host. */
  damage?: number;
  /** HP this player lost. Absent from an older host. */
  hurt?: number;
  /** Upgrade ids in the order they were picked. */
  taken?: string[];
}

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
  bosses: string[];
  tier: number;
  /** Seconds. */
  time: number;
  killer: string;
  players: { id: string; name: string; color: number; skin: SkinId; distance: number; laps: number; hits: number; deaths: number; revives: number }[];
}

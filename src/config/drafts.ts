import type { BossId } from '../core/types';
import type { Move } from './bosses';
import type { ModuleDef } from './modules';

/**
 * Candidate attacks: not in the game. They are played only in the attack lab opened with /?lab=1&drafts=1, where the author rates them.
 * One file per boss in src/attacks/drafts/. A candidate that passes moves to config/modules.ts and config/bosses.ts by hand.
 *
 * kind 'new'     : a module of its own, written in the boss's draft file (define + draftModule).
 * kind 'variant' : another face of an attack that exists: the same module with other knobs, or a copy of its code with one thing changed.
 * cls            : what the attack is on the screen, so that the pools can be balanced later:
 *                  'screen' most of the arena is dangerous, 'bands' moving strips and walls, 'small' many small things,
 *                  'flash' zones that appear and strike, 'chase' things that follow a player, 'force' pushes and pulls the car.
 */
export interface Draft {
  boss: BossId;
  /** Unique within the boss. */ id: string;
  name: string;
  kind: 'new' | 'variant';
  cls: 'screen' | 'bands' | 'small' | 'flash' | 'chase' | 'force';
  /** For the author, in Russian, one or two sentences: what happens and what it gives that no other attack does. */
  idea: string;
  /** Its own heading in the lab instead of the boss's: a family of candidates that belongs to no boss. */
  group?: string;
  move: Move;
}

export const DRAFT_MODULES: Record<string, ModuleDef> = {};
export const DRAFTS: Draft[] = [];
/** Data of a draft module: the same rules as config/modules.ts. The id must start with the boss id: 'claude_echo'. */
export const draftModule = (id: string, def: ModuleDef) => { DRAFT_MODULES[id] = def; };
export const draft = (d: Draft) => { DRAFTS.push({ ...d, move: { name: d.name, ...d.move } }); };

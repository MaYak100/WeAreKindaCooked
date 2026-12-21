export type AbilityId = 'phase' | 'shield' | 'wipe' | 'rewind' | 'brake' | 'restore';

/** Multipliers/additions applied to the player's car stats. Edit freely. */
export interface UpgradeDef {
  id: string;
  name: string;
  desc: string;
  tag: 'PASSIVE' | 'ABILITY';
  glyph: string;
  /** How many times one player can take it. */
  max: number;
  /**
   * Every next copy does this share of what the one before did: 0.6 turns -20% into -20%, -12%, -7.2% (x0.8, x0.704, x0.653 in all).
   * Without it every copy is the same.
   */
  fade?: number;
  ability?: AbilityId;
  mod?: {
    maxHp?: number; speed?: number; grip?: number; turn?: number; boost?: number; charge?: number;
    iframes?: number; abilityCd?: number; hitbox?: number;
    /** Speed while drifting, against CAR.driftSpeed. */ drift?: number;
    /** How much of a gravity reaches the car. */ gravity?: number;
    /** HP a second once PLAYER.regenDelay has passed without losing any. */ regen?: number;
  };
}

/** The hitbox also shrinks the sprite of the virus by as much, so a smaller hitbox is seen. */
export const UPGRADES: UpgradeDef[] = [
  { id: 'ram', name: 'Download More RAM', desc: '+25 max HP.', tag: 'PASSIVE', glyph: '+HP', max: 3, mod: { maxHp: 25 } },
  /** Also a slower drift: x0.8 a copy, x0.64 at the second (the candidate Throttling it took in), so the drift circle tightens with the speed. */
  { id: 'overclock', name: 'Overclock', desc: '+8% speed, 20% slower drift.', tag: 'PASSIVE', glyph: '>>', max: 3, mod: { speed: 1.08, drift: 0.8 } },
  /** Also +4% turn rate, not said on the card. */
  { id: 'grip', name: 'Sticky Keys', desc: '+25% grip and gravity resistance.', tag: 'PASSIVE', glyph: '##', max: 2, mod: { grip: 1.25, gravity: 0.8, turn: 1.04 } },
  { id: 'turn', name: 'Right-Angle Exploit', desc: '+15% turn rate.', tag: 'PASSIVE', glyph: '<_|', max: 2, mod: { turn: 1.15 } },
  { id: 'boost', name: 'Buffer Overflow', desc: '+20% drift charge speed and boost.', tag: 'PASSIVE', glyph: '!!>', max: 3, mod: { boost: 1.2, charge: 1.2 } },
  { id: 'iframes', name: 'Race Condition', desc: '+0.5 s of invulnerability after a hit.', tag: 'PASSIVE', glyph: '?=?', max: 2, mod: { iframes: 0.5 } },
  { id: 'zip', name: 'Archived', desc: '-20% hitbox.', tag: 'PASSIVE', glyph: '>.<', max: 3, fade: 0.6, mod: { hitbox: 0.8 } },
  { id: 'phase', name: 'Null Pointer', desc: '1 s of invulnerability and a dash.', tag: 'ABILITY', glyph: '0x0', max: 1, ability: 'phase' },
  { id: 'shield', name: 'Run as Admin', desc: 'A 2.5 s shield that eats one hit.', tag: 'ABILITY', glyph: '[O]', max: 1, ability: 'shield' },
  { id: 'wipe', name: 'Format C:', desc: 'Wipes every attack off the screen.', tag: 'ABILITY', glyph: 'C:\\', max: 1, ability: 'wipe' },
  { id: 'rewind', name: 'Ctrl+Z', desc: 'Back 1.5 s, HP included.', tag: 'ABILITY', glyph: '<-|', max: 1, ability: 'rewind' },
  { id: 'brake', name: 'Pause Break', desc: 'Kills your momentum at once.', tag: 'ABILITY', glyph: '||', max: 1, ability: 'brake' },
  { id: 'restore', name: 'System Restore', desc: '+25 HP to you and friends nearby.', tag: 'ABILITY', glyph: '+=+', max: 1, ability: 'restore' },
  { id: 'cron', name: 'Cron Job', desc: '-25% ability recharge.', tag: 'PASSIVE', glyph: '@5m', max: 2, fade: 0.6, mod: { abilityCd: 0.75 } },
];

/** Candidates: only the lab offers them (its section "Пассивки и абилки"), the game never does. One that is good moves to UPGRADES. */
export const UPGRADE_DRAFTS: UpgradeDef[] = [
  { id: 'gc', name: 'Garbage Collection', desc: '+2 HP a second after 4 s without damage.', tag: 'PASSIVE', glyph: '(~)', max: 2, mod: { regen: 2 } },
];
export const upgradeDef = (id: string) => UPGRADES.find((q) => q.id === id) ?? UPGRADE_DRAFTS.find((q) => q.id === id);

/**
 * `perMate`: extra seconds of recharge for every other player in the room. `duration`: how long it is on (invulnerability for Format C: and Ctrl+Z).
 * `dash`: px/s added along the heading at once, fading like a drift boost (CAR.boostDecay): 60 px/s is ~30 px of extra way.
 * `back`: seconds Ctrl+Z goes back. `slow`: Pause Break cuts the speed to this share of the cruise at once, then the car speeds up as always (CAR.accel).
 * `heal` within `reach` px of the virus, friends included.
 */
export const ABILITIES: Record<AbilityId, {
  name: string; glyph: string; cooldown: number; duration: number; perMate?: number; dash?: number; back?: number; slow?: number; heal?: number; reach?: number;
}> = {
  phase: { name: 'Null Pointer', glyph: '0x0', cooldown: 9, duration: 1, dash: 60 },
  shield: { name: 'Run as Admin', glyph: '[O]', cooldown: 13, duration: 2.5 },
  /** The host wipes the screen; `duration` is the invulnerability that covers the way there and back. */
  wipe: { name: 'Format C:', glyph: 'C:\\', cooldown: 30, duration: 0.3, perMate: 15 },
  rewind: { name: 'Ctrl+Z', glyph: '<-|', cooldown: 16, duration: 0.4, back: 1.5 },
  brake: { name: 'Pause Break', glyph: '||', cooldown: 10, duration: 0, slow: 0.4 },
  restore: { name: 'System Restore', glyph: '+=+', cooldown: 18, duration: 0, heal: 25, reach: 60 },
};

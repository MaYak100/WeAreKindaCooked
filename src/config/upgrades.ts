export type AbilityId = 'phase' | 'ebrake' | 'shield' | 'wipe';

/** Multipliers/additions applied to the player's car stats. Edit freely. */
export interface UpgradeDef {
  id: string;
  name: string;
  desc: string;
  tag: 'PASSIVE' | 'ABILITY';
  glyph: string;
  /** How many times one player can take it. */
  max: number;
  ability?: AbilityId;
  mod?: {
    maxHp?: number; speed?: number; grip?: number; turn?: number; boost?: number; charge?: number;
    iframes?: number; reviveSpeed?: number; abilityCd?: number; hitbox?: number;
  };
}

export const UPGRADES: UpgradeDef[] = [
  { id: 'ram', name: 'Download More RAM', desc: '+25 max HP. Totally real website.', tag: 'PASSIVE', glyph: '+HP', max: 3, mod: { maxHp: 25 } },
  { id: 'overclock', name: 'Overclock', desc: '+8% speed. More distance, more damage, more smoke.', tag: 'PASSIVE', glyph: '>>', max: 3, mod: { speed: 1.08 } },
  { id: 'grip', name: 'Sticky Keys', desc: '+30% grip. You slide less.', tag: 'PASSIVE', glyph: '##', max: 2, mod: { grip: 1.3 } },
  { id: 'turn', name: 'Right-Angle Exploit', desc: '+15% turn rate. Corners fear you.', tag: 'PASSIVE', glyph: '<_|', max: 2, mod: { turn: 1.15 } },
  { id: 'boost', name: 'Buffer Overflow', desc: '+30% drift boost strength.', tag: 'PASSIVE', glyph: '!!>', max: 3, mod: { boost: 1.3 } },
  { id: 'charge', name: 'Pre-fetch', desc: 'Drift charges 40% faster.', tag: 'PASSIVE', glyph: '~~>', max: 2, mod: { charge: 1.4 } },
  { id: 'iframes', name: 'Race Condition', desc: '+0.5 s of invulnerability after a hit.', tag: 'PASSIVE', glyph: '?=?', max: 2, mod: { iframes: 0.5 } },
  { id: 'medic', name: 'Recycle Bin Access', desc: 'You restore friends 40% faster.', tag: 'PASSIVE', glyph: '(+)', max: 2, mod: { reviveSpeed: 1.4 } },
  { id: 'zip', name: 'Archived', desc: '-15% hitbox. You are now a .zip.', tag: 'PASSIVE', glyph: '>.<', max: 2, mod: { hitbox: 0.85 } },
  { id: 'phase', name: 'Null Pointer', desc: 'Ability: stop existing for 0.8 s. Nothing can hit you.', tag: 'ABILITY', glyph: '0x0', max: 1, ability: 'phase' },
  { id: 'ebrake', name: 'Ctrl+Z', desc: 'Ability: spin around on the spot and launch with a full boost.', tag: 'ABILITY', glyph: '<-|', max: 1, ability: 'ebrake' },
  { id: 'shield', name: 'Run as Admin', desc: 'Ability: a 2.5 s shield that eats one hit.', tag: 'ABILITY', glyph: '[O]', max: 1, ability: 'shield' },
  { id: 'wipe', name: 'Format C:', desc: 'Ability: wipe every attack off the screen. Recharges in 20 s, +10 s per friend.', tag: 'ABILITY', glyph: 'C:\\', max: 1, ability: 'wipe' },
  { id: 'cron', name: 'Cron Job', desc: 'Ability recharges 30% faster.', tag: 'PASSIVE', glyph: '@5m', max: 2, mod: { abilityCd: 0.7 } },
];

/** `perMate`: extra seconds of recharge for every other player in the room. */
export const ABILITIES: Record<AbilityId, { name: string; glyph: string; cooldown: number; duration: number; perMate?: number }> = {
  phase: { name: 'Null Pointer', glyph: '0x0', cooldown: 9, duration: 0.8 },
  ebrake: { name: 'Ctrl+Z', glyph: '<-|', cooldown: 6, duration: 0.25 },
  shield: { name: 'Run as Admin', glyph: '[O]', cooldown: 13, duration: 2.5 },
  /** The host wipes the screen; `duration` is the invulnerability that covers the way there and back. */
  wipe: { name: 'Format C:', glyph: 'C:\\', cooldown: 20, duration: 0.3, perMate: 10 },
};

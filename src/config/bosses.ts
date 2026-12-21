import type { Knobs } from '../attacks/engine';
import type { Size } from './game';
import type { BossId } from '../core/types';

/** One line of a moveset: a module, how often it is chosen, and knob overrides that give the boss its own style. */
export interface Move {
  mod: string;
  /** Relative chance. Default 1. A boss's own attacks share their weight in proportion to it: 1/3 = three times rarer than the others. */ w?: number;
  /** Variations of the move: every cast takes one of them at random, on top of `knobs`. */ faces?: Knobs[];
  knobs?: Knobs;
  /** Display name of a shared move ("killed by"). A boss's own attacks are named in bossText.ts. */ name?: string;
  /** Sizes of this move, if not the module's own. */ sizes?: Size[];
  /** When it gives the budget back, if not the module's own (see ModuleDef). */ free?: number;
  /** A boss's own attack is never cast in the back size, unless it is made to be a background: then this is set. */ back?: boolean;
}

/** Meta attacks have no module of their own: the director handles them. Mirror is never cast: it is a mode of the fight (BossDef.mirror). */
export type Unique = Move | { meta: 'regenerate' | 'plugins' | 'mirror'; w?: number };

export interface BossDef {
  id: BossId;
  /**
   * The boss's own attacks, nobody else has them; their names are in bossText.ts, in the same order. All of them are in the pool from the
   * start (OWN). The first one opens the fight; every next phase (a third of the HP) opens with a random one, by `w`, not the one cast last.
   * Never cast as a background, unless the move is made to be one (`back: true`).
   */
  own: Unique[];
  /** From this phase on the whole fight is mirrored (Gemini). */
  mirror?: number;
  shared: Move[];
  move: {
    /** px/s */ speed: number;
    /** 0 = wanders anywhere, 1 = sits in the centre. */ center: number;
    /** Seconds of rest between steps. */ rest: [number, number];
  };
  /** 2 for twins. */
  bodies?: number;
}

/**
 * Every boss has ~2/5..4/5 shared modules, re-tuned with knobs. Ranges are [easy, brutal]; see config/modules.ts.
 * Any boss may come first or last: do not make one "harder" here, keep them comparable at the same intensity.
 */
export const BOSSES: Record<BossId, BossDef> = {
  defender: {
    id: 'defender',
    move: { speed: 22, center: 0.6, rest: [0.6, 1.6] },
    own: [
      { mod: 'fullscan' },
      { mod: 'monitor', back: true },
      { mod: 'leash' },
      { mod: 'pulse' },
      { mod: 'samples', back: true },
    ],
    shared: [
      { mod: 'walls', knobs: { st: 'scan', gaps: 1, th: 6, v: [40, 66], gap: { size: [98, 84, 70] }, every: [2.3, 1.7], opp: { pick: [0, 1, 2] } } }, // what used to be Quick Scan
      { mod: 'ring', knobs: { n: 4, w: 8.1, v: [32, 54] } }, // heavy, steady "shield" pulses
      { mod: 'sniper', w: 0.8 },
      { mod: 'select', knobs: { w: { size: [75, 102, 135] }, h: { size: [42, 54, 71] } } },
      { mod: 'cone', w: 0.7 },
      { mod: 'charge', w: 0.7 },
      { mod: 'stream', knobs: { n: { size: [6, 8, 10] }, every: [1.8, 1.2], v: [34, 54] } },
    ],
  },
  kaspersky: {
    id: 'kaspersky',
    move: { speed: 30, center: 0.4, rest: [0.3, 1] },
    own: [
      { mod: 'mark', sizes: ['normal', 'heavy'], knobs: { every: [0.8, 0.5], r: { size: [20, 23, 26] } } }, // two circles a wave, 1 / 2 / 3 waves, closer together than the shared one
      { mod: 'sniper', sizes: ['normal'], knobs: { count: 2 } },
      { mod: 'vise', sizes: ['normal', 'heavy'], knobs: { every: [1.4, 1.15] } },
      { mod: 'forecast' },
      { mod: 'honeypot', back: true },
    ],
    shared: [
      { mod: 'homing', w: 0.6 },
      { mod: 'walls' },
      { mod: 'stream', w: 0.7, knobs: { aim: 'player', n: { size: [3, 3, 4] }, arc: 1.28, every: [1.4, 1], v: [52, 80], step: 0, r: { size: [4.5, 5.2, 6] } } },
      { mod: 'cut', w: 0.8 },
      { mod: 'charge', knobs: { rest: [0.35, 0.15], trail: 0 } },
      { mod: 'stalker', w: 0.7 },
      { mod: 'radar', w: 0.6 },
      { mod: 'ring', knobs: { n: 3, w: 5.4, gap: { size: [110, 91, 83] }, v: [46, 76] } }, // thinner and faster than the others
    ],
  },
  firewall: {
    id: 'firewall',
    move: { speed: 14, center: 0.85, rest: [1, 2.4] },
    own: [
      { mod: 'portwall' },
      { mod: 'comb', knobs: { scroll: { pick: [0, 22] }, every: [1.9, 1.35] } },
      { mod: 'rain' },
      { mod: 'ids', back: true },
    ],
    shared: [
      { mod: 'walls', knobs: { th: 9, v: [34, 52], every: [3.2, 2.4] } },
      { mod: 'turret', w: 0.8 },
      { mod: 'ring', knobs: { n: 4, w: 9.9, v: [28, 44] } },
      { mod: 'grid', w: 0.7 },
      { mod: 'shrink', w: 0.5 },
    ],
  },
  gc: {
    id: 'gc',
    move: { speed: 26, center: 0.55, rest: [0.5, 1.4] },
    own: [
      // Mark & Sweep: every cast is one of its variations. g x0.92 of what it was.
      {
        mod: 'gravity', knobs: { count: { size: [3, 4, 5] }, g: [78.2, 121.4] },
        faces: [
          {}, // a coin for the first pulse, then in turn
          { first: -1, alt: 0 }, // Suck: every pulse pulls
          { first: 1 }, // Push First
          { first: -1 }, // Pull First
          { count: { size: [5, 7, 9] }, pulse: [1.02, 0.84] }, // Tremor: many short pulses
          { count: { size: [2, 3, 3] }, pulse: [3.84, 3.12] }, // Tide: two or three long ones
          { r: 130, g: [101.2, 138] }, // Close Range: strong, near the boss only
        ],
      },
      { mod: 'vortex' },
      { mod: 'collect' },
      { mod: 'debris', back: true },
      { mod: 'horizon', w: 1 / 3 }, // three times rarer than the others
    ],
    shared: [
      { mod: 'ring', knobs: { dir: -1, n: 3, v: [34, 56], every: [3, 2.2], rot: { pick: [0, 0.12, -0.12] } } }, // swallows inward
      { mod: 'boomer', knobs: { wide: 0.55 } },
      { mod: 'tidal' },
      { mod: 'zip', w: 0.8, knobs: { depth: 1 } },
      { mod: 'stream', knobs: { n: { size: [1, 2, 2] }, arc: 6.2832, count: { size: [9, 12, 15] }, every: [0.5, 0.32], step: { pick: [0.42, -0.42] }, v: [36, 54] } }, // spiral: here a volley is one step of it, not a wave
      { mod: 'blade', w: 0.8 },
      { mod: 'select', w: 0.7 },
    ],
  },
  taskmgr: {
    id: 'taskmgr',
    move: { speed: 20, center: 0.6, rest: [0.8, 1.6] },
    own: [
      { mod: 'queue', back: true, knobs: { n: { size: [11, 14, 14] }, r: { size: [23, 26, 26] }, snakes: { size: [1, 2, 2] } } }, // what used to be normal and heavy, one size down
      { mod: 'tidal', knobs: { graph: 1 } },
      { mod: 'history' },
      { mod: 'pipe', back: true },
    ],
    shared: [
      { mod: 'select', knobs: { every: [0.85, 0.55] } },
      { mod: 'grid' },
      { mod: 'popups', w: 0.6 },
      { mod: 'belts', name: 'Open Windows', knobs: { axis: 1 } },
      { mod: 'ring', knobs: { n: 4, every: [2.3, 1.7], v: [38, 58] } },
      { mod: 'sniper', w: 0.7 },
      { mod: 'charge', w: 0.6 },
    ],
  },
  defrag: {
    id: 'defrag',
    move: { speed: 18, center: 0.7, rest: [0.8, 2] },
    own: [
      { mod: 'tiles' },
      { mod: 'zip', knobs: { depth: { pick: [1, 2, 2] }, count: { size: [2, 3, 4] } } },
      { mod: 'traps' },
      { mod: 'cage' }, // never alone (`team`)
    ],
    shared: [
      { mod: 'walls', knobs: { th: 11, v: [34, 54] } },
      { mod: 'comb', w: 0.8, knobs: { strip: { size: [26.6, 25.8, 25.3] } } },
      { mod: 'bounce', knobs: { st: 'block', fire: 2.2 } },
      { mod: 'stream', knobs: { n: { size: [3, 4, 5] }, arc: 6.2832, every: [1.2, 0.85], step: 0.7854, v: [40, 62], r: { size: [4.5, 5.2, 6] } } },
      { mod: 'shrink', w: 0.5 },
      { mod: 'cone', w: 0.6 },
    ],
  },
  claude: {
    id: 'claude',
    move: { speed: 18, center: 0.75, rest: [0.8, 1.8] },
    own: [
      { mod: 'sniper', sizes: ['normal'], knobs: { side: 1, sideA: 0.5, track: [1.2, 0.9], one: 1 } }, // multi-head, at one player
      { mod: 'tokens' },
      { mod: 'context' },
      { mod: 'scroll', w: 1 / 3 }, // three times rarer than the others
    ],
    shared: [
      { mod: 'star', knobs: { n: { size: [4, 5, 6] }, tele: [1.47, 0.87] } }, // more beams, so 1.4 times more warning
      { mod: 'stream', knobs: { n: { size: [6, 8, 10] }, curve: { pick: [0.14, -0.14] }, v: [36, 54], every: [1.7, 1.2] } },
      { mod: 'radar', w: 0.7 },
      { mod: 'mark', w: 0.8 },
      { mod: 'ring', knobs: { n: 4, gap: { size: [90, 76, 69] }, v: [30, 48], rot: { pick: [0.1, -0.1] } } },
      { mod: 'islands', w: 0.6 },
    ],
  },
  chatgpt: {
    id: 'chatgpt',
    move: { speed: 24, center: 0.5, rest: [0.5, 1.4] },
    own: [
      { mod: 'worm', back: true },
      { meta: 'regenerate' },
      { meta: 'plugins' },
      { mod: 'image' },
    ],
    shared: [
      { mod: 'walls' },
      { mod: 'belts', name: 'Chat History' },
      { mod: 'ring', knobs: { n: 3, rot: { pick: [0.14, -0.14] }, v: [34, 56] } },
      { mod: 'stream', knobs: { n: { size: [3, 4, 5] }, arc: 2.12, aim: 'player', step: 0, every: [1.7, 1.25], sineA: 12, sineF: 2.2, v: [42, 62], r: { size: [4.5, 5.2, 6] } } },
      { mod: 'boomer' },
      { mod: 'queue', w: 0.8 },
      { mod: 'gravity', w: 0.5 },
    ],
  },
  gemini: {
    id: 'gemini',
    bodies: 2,
    mirror: 1,
    move: { speed: 30, center: 0.3, rest: [0.2, 0.8] },
    own: [
      { mod: 'tether', back: true, knobs: { on: 3.28 } },
      { mod: 'split', back: true, knobs: { hw: { size: [29, 33, 33] }, push: [38, 58] } },
      { mod: 'pingpong' },
      { mod: 'border' },
      { mod: 'scissors' },
      { mod: 'tug', back: true },
    ],
    shared: [
      { mod: 'ring', knobs: { n: 4, gap: { size: [102, 85, 79] }, v: [34, 54] } },
      { mod: 'stream', w: 0.8, knobs: { n: { size: [4, 6, 7] }, every: [1.7, 1.2], v: [36, 56] } },
      { mod: 'tidal' },
      { mod: 'star', w: 0.8, knobs: { tele: [1.16, 0.68] } },
      { mod: 'charge' },
      { mod: 'select', w: 0.8 },
      { mod: 'mark', w: 0.8, knobs: { lead: 0.75 } },
      { mod: 'cut', w: 0.6 },
    ],
  },
  mcafee: {
    id: 'mcafee',
    move: { speed: 24, center: 0.5, rest: [0.4, 1.4] },
    own: [
      { mod: 'popups', knobs: { cascade: 1, count: { size: [6, 8, 10] }, every: [0.32, 0.2], live: 4.4 } },
      { mod: 'belts', knobs: { push: 0, iw: { size: [58, 64, 74] }, gap: { size: [107, 101, 92] }, axis: 0, st: 'banner' } },
      { mod: 'bounce', back: true, knobs: { tele: [1.2, 0.95], tail: { size: [4, 6, 7] }, fire: 0, n: { size: [2, 3, 3] }, st: 'logo', live: 7.8 } }, // back and normal, 2 and 3 of them
      { mod: 'wheel' },
      { mod: 'gift', back: true },
    ],
    shared: [
      { mod: 'stalker' }, // "are you still there?"
      { mod: 'zip' },
      { mod: 'stream', knobs: { aim: 'player', n: { size: [4, 5, 6] }, arc: 1.92, seq: 0.12, step: 0, every: [2.1, 1.6], v: [46, 70], r: { size: [4.5, 5.2, 6] } } }, // sequential fan
      { mod: 'ring', knobs: { n: 3, v: [38, 60] } },
      { mod: 'charge', w: 0.7, knobs: { trail: 1 } },
      { mod: 'walls', w: 0.8 }, // something massive: without it only Ring Wave and Banner Carousel could be heavy
    ],
  },
  ccleaner: {
    id: 'ccleaner',
    move: { speed: 28, center: 0.45, rest: [0.3, 1.2] },
    own: [
      { mod: 'walls', knobs: { sway: 24.3, swayF: [1, 1.5], gaps: 2, gap: { size: [90.5, 77, 64.5] }, th: 8, every: [2.5, 1.8], v: [36, 58], st: 'brush' } },
      { mod: 'grid', knobs: { nx: { size: [3, 4, 4] }, ny: { size: [2, 2, 3] }, count: { size: [1, 1, 2] } } }, // one more line each way than the shared one, one volley fewer
      { mod: 'cut', knobs: { n: { size: [2, 2, 3] }, every: { size: [[1.5, 0.95], [1.5, 0.95], [1.725, 1.093]] } } }, // the heavy one waits between volleys as long as the normal one: its pause is the module's x1.15, the `pace` of a normal cast
      { mod: 'wiper', back: true },
      { mod: 'tilt', back: true },
    ],
    shared: [
      { mod: 'blade', knobs: { n: { size: [2, 3, 4] }, om: [0.9, 1.5] } },
      { mod: 'beams' },
      { mod: 'boomer', knobs: { n: { size: [3, 4, 5] } } },
      { mod: 'rain', w: 0.7, knobs: { ways: 1, every: [0.475, 0.275] } }, // one side: 1.25 times the bullets of the two-sided rain with the same pause
      { mod: 'charge', w: 0.8, knobs: { trail: 1 } },
      { mod: 'cone', w: 0.6 },
    ],
  },
  update: {
    id: 'update',
    move: { speed: 12, center: 0.9, rest: [1, 2.4] },
    own: [
      { mod: 'star', knobs: { every: [1.1, 0.75], om: [0.3, 0.42] } }, // 1 / 2 / 3 bursts like any Beam Star, but it turns like a spinner
      { mod: 'stream', knobs: { n: { size: [6, 8, 10] }, count: { size: [2, 3, 4] }, every: [1.4, 1.05], freeze: [1.8, 1.4], freezeFor: [1.2, 1], v: [44, 66], step: 0.21 } },
      { mod: 'dark', back: true },
      { mod: 'download', back: true },
      { mod: 'lag' }, // a background only
    ],
    shared: [
      { mod: 'ring', knobs: { n: 3, every: [2.8, 2], v: [36, 58] } },
      { mod: 'beams', w: 0.9 },
      { mod: 'tidal', w: 0.7 },
      { mod: 'turret', w: 0.7 },
      { mod: 'mark', w: 0.8 },
      { mod: 'islands', w: 0.5 },
      { mod: 'homing', w: 0.4 },
    ],
  },
};

/**
 * How often a boss throws its own attacks. Together they weigh (base + grow x casts since the last own one) x share, split between them
 * in proportion to their `w`, so however many a boss has, together they come as often; shared moves weigh their `w` (1 by default).
 */
export const OWN = { base: 1.3, grow: 0.8, share: 1.7 };

/** Any boss may also throw one of these in (rarely), so no moveset is fully predictable. */
export const WILDCARDS: Move[] = [
  { mod: 'ring' }, { mod: 'walls' }, { mod: 'stream' }, { mod: 'queue' }, { mod: 'mark' }, { mod: 'select' }, { mod: 'charge' },
  { mod: 'cut' }, { mod: 'homing' }, { mod: 'zip' }, { mod: 'turret' }, { mod: 'islands' }, { mod: 'belts' }, { mod: 'tidal' }, // never a boss's own attack: Real-time Protection and Sandbox stay with their bosses
];
export const WILDCARD_CHANCE = 0.12;
export const BOSS_IDS = Object.keys(BOSSES) as BossId[];

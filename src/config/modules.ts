import type { Knobs } from '../attacks/engine';
import { DIFFICULTY, SIZES, type Size, STRIKE } from './game';
import { DRAFT_MODULES } from './drafts';

/**
 * Design rule: big and slow beats small and fast. The car is not a twitch shooter: a good attack shows a maze
 * early and lets the player plan the line through it. And every attack is an area with width, never a thin line. Anything that flies should be well below the car's speed.
 */
/**
 * Shared attack modules: cost, compatibility and default knobs.
 *
 * Knob values:  [slow, fast]          -> tempo: speeds, pauses, warning times. The only thing that grows with the tier and the phase.
 *               number / string       -> constant
 *               { size: [b, n, h] }   -> one value for a back, a normal and a heavy cast; a value may be a [slow, fast] range
 *               { pick: [..] }        -> random choice per cast
 * Everything that is not tempo (how many, how wide, how long) is a constant or a `size` triple: edit the numbers directly.
 *
 * free : seconds cut from the end of the attack when its time in the budget is counted (default DIFFICULTY.free). DIFFICULTY.window is applied after it.
 *        For attacks whose end is quiet, or whose length is only an upper estimate. Tuned by ear in the lab.
 * excl : attacks that share a group never overlap (they would fight over the same answer).
 *        'dash', 'sniper', 'star' mark what is attached to the boss: a charge would drag it across the arena.
 * sizes: which sizes the attack comes in (DIFFICULTY.sizes). Default: all three. The lab's ratings decide.
 * steady : dangerous alike until its last second (a zone around the boss, turning beams): the window multiplier never takes its place away early.
 * maxTier : the tempo stops growing at this tier.
 * pace : the pause knob that a size multiplies (DIFFICULTY.sizes.pace). Leave it out when the sizes differ by count alone.
 * reversible : may be replayed backwards by "Regenerate".
 * noMirror   : is never duplicated across the centre.
 * noBorrow   : is never picked by "Plugins".
 * stays      : stays on the screen until the players clear it (its `dur` is Infinity until then); for the director it is gone this many
 *              seconds after its warning: it gives the budget back and blocks nothing after that.
 * team       : needs at least two living players; alone the director never casts it.
 *
 * Times are seconds, sizes are game pixels (arena 448 x 252, virus ~19 px across at 106 px/s), angles are radians.
 */
export interface ModuleDef {
  free?: number;
  excl?: string[];
  sizes?: Size[];
  pace?: string;
  maxTier?: number;
  steady?: boolean;
  reversible?: boolean;
  noMirror?: boolean;
  noBorrow?: boolean;
  stays?: number;
  team?: boolean;
  /** Extra seconds before the same module can be cast again. */
  cd?: number;
  knobs: Knobs;
}

export const MODULES: Record<string, ModuleDef> = {
  // ---------------------------------------------------------------- waves
  /** Expanding (dir 1) or contracting (dir -1) ring with gaps. `gap` is the gap width measured 90 px from the centre. */
  ring: {
    reversible: true,
    knobs: { tele: [1.3, 0.9], v: [34, 58], acc: [0, 6], w: 7.2, n: 3, gap: { size: [97, 81, 73.5] }, rot: 0, count: { size: [1, 2, 3] }, every: [3, 2.1], dir: 1, from: 250, ways: 1, anyGap: { size: [1, 1.055, 1.1] } },
  },
  /** Walls that cross the arena. axis 0 = moves along x, 1 = along y, -1 = random. opp: 0 = all from one side, 1 = from opposite sides in turn, 2 = each from a random side of the four. `cross`: upright and lying walls in turn. Random sides make the openings `anyGap` times wider (a third of a size step on normal, half a step on heavy), opposite or crossing sides two thirds of that (`WAYS` in game.ts). `gap` is not what is on the screen: an upright wall opens x1.09 of it, a lying one x1.69 (LYING in game.ts). */
  walls: {
    sizes: ['normal', 'heavy'], excl: ['lane'], reversible: true,
    knobs: { tele: [1.5, 1.15], v: [36, 60], th: 8, gap: { size: [91, 78, 65] }, gaps: 2, count: { size: [2, 4, 6] }, every: [2.4, 1.7], axis: -1, opp: { pick: [0, 1, 2] }, anyGap: { size: [1, 1.055, 1.1] }, cross: 0, sway: 0, swayF: 2, st: 'wall' },
  },
  /** One slow thick wall; `ports` slots, `open` of them are open at a time and change every `period`. */
  portwall: {
    sizes: ['normal', 'heavy'], excl: ['lane', 'safe'], cd: 4,
    knobs: { tele: [1.6, 1.2], v: [30, 46], th: 8, ports: 4, open: { size: [2, 2, 1] }, period: [2.4, 1.6], axis: -1 },
  },
  /** A band crossing the arena: thick at the sides, thin near its opening (`gap` px). graph = jagged like a usage chart. */
  tidal: {
    sizes: ['normal', 'heavy'], excl: ['lane'], reversible: true,
    knobs: { tele: [1.4, 1], v: [40, 64], lo: 9.6, hi: 60, gap: { size: [77, 64, 64] }, count: { size: [1, 1, 2] }, every: [4.4, 3.2], axis: -1, graph: 0, ways: 2, anyGap: { size: [1, 1.055, 1.1] } },
  },
  /** Parallel strips, one every `pitch` px, `strip` wide: a size is how dense they stand, never how fast they strike. `scroll` moves the strips while they are live. */
  comb: {
    sizes: ['normal', 'heavy'], excl: ['lane', 'grid'],
    knobs: { tele: [1.6, 1.1], live: STRIKE.live, pitch: { size: [148, 114, 78] }, strip: { size: [22.8, 22.1, 21.7] }, count: 2, every: [1.84, 1.15], scroll: 0, axis: -1, ways: 1 },
  },
  /** Lines stretch across the arena, arm, then strike. */
  grid: {
    sizes: ['normal', 'heavy'], excl: ['grid'], // no `pace`: every size waits as long as the back one did
    knobs: { tele: [1.35, 0.85], live: STRIKE.live, nx: { size: [2, 3, 3] }, ny: { size: [1, 1, 2] }, w: 8, count: { size: [1, 2, 3] }, every: [2.47, 1.56] },
  },
  // ---------------------------------------------------------------- beams
  /** Beams rotating with the boss. */
  beams: {
    sizes: ['normal', 'heavy'], steady: true, excl: ['beam', 'dash'], cd: 3,
    knobs: { tele: [1.2, 0.9], n: { size: [1, 2, 3] }, w: 9, om: [0.3, 0.56], live: { size: [3.5, 4.7, 5.8] } },
  },
  /** Star of beams that re-angles after each burst. The beams flare: `w` is the half width at the boss, `w2` 250 px away. `om` > 0: the star turns that fast (rad/s), in the warning too. */
  star: {
    pace: 'every', excl: ['beam', 'star'],
    knobs: { tele: [1.05, 0.62], live: STRIKE.live, n: { size: [3, 4, 5] }, w: 5, w2: 16, count: { size: [1, 2, 3] }, every: [1.15, 0.72], om: 0 },
  },
  /** Preview lines rotate, slow down, stop and strike. */
  cut: {
    sizes: ['normal', 'heavy'], pace: 'every', excl: ['grid'],
    knobs: { spin: [1.1, 0.7], arm: [0.55, 0.42], live: STRIKE.live, n: { size: [1, 2, 2] }, w: 8, turns: 1.6, count: { size: [1, 2, 3] }, every: [1.5, 0.95] },
  },
  /** Huge frontal sector across the whole arena, safe behind the boss. `span` = how much of the circle it takes. Aimed at a player at the start of each blast. */
  cone: {
    sizes: ['normal', 'heavy'], maxTier: 8, excl: ['safe', 'dash'], noMirror: true, cd: 4,
    knobs: { tele: [1.96, 1.58], live: STRIKE.live, reach: 540, span: { size: [2.3, 3, 3.65] }, count: { size: [1, 1, 2] }, every: [2.1, 1.65] },
  },
  /** One shot at every player, `stagger` seconds apart: a tracer, a lock, a beam that keeps moving with the boss. side = extra beams next to it. */
  sniper: {
    sizes: ['back', 'normal'], excl: ['sniper'],
    knobs: { track: [1.0, 0.7], lock: [0.62, 0.5], live: 0.22, w: { size: [8, 11, 14] }, count: 1, every: [1.5, 0.95], stagger: 0.33, side: 0, sideA: 0.4, one: 0 },
  },
  // ---------------------------------------------------------------- bullets
  /**
   * Universal emitter on the boss. `n` bullets per volley spread over `arc`, `count` volleys every `every`,
   * the pattern turns by `step` after each volley. aim: free | player. seq: seconds between bullets of one volley.
   * freeze / freezeFor: the whole pattern stops in mid-air periodically.
   * Flight modifiers: acc, curve, sineA, sineF, ret (seconds to come back), bounce, grow, split (pieces), splitT.
   */
  stream: {
    sizes: ['back', 'normal'], pace: 'every', reversible: true,
    knobs: { tele: [0.9, 0.6], n: { size: [5, 7, 9] }, arc: 6.2832, count: { size: [1, 2, 3] }, every: [1.5, 1], step: { pick: [0.21, -0.21, 0.35, -0.35] }, v: [36, 58], r: { size: [3.75, 4.4, 5] }, aim: 'free', seq: 0 },
  },
  /** Bullets raining from two opposite sides, one every `every` x `thin` seconds: a size is how many, the bullets are the same. */
  rain: {
    reversible: true,
    knobs: { tele: [1, 0.7], v: [36, 58], every: [0.5, 0.28], thin: { size: [2, 1.58, 1.11] }, live: { size: [4.1, 5.4, 6.8] }, r: 5, lane: 34, axis: -1, ways: 2 },
  },
  /** A shell flies to a spot, swells, bursts into pieces; pieces may burst again (depth 2). */
  zip: {
    sizes: ['back', 'normal'], pace: 'every', knobs: { tele: [0.85, 0.6], fly: 0.6, count: { size: [1, 2, 3] }, every: [0.95, 0.55], n: { size: [4, 5, 6] }, dist: 64.4, v: [55, 80], r: { size: [3.4, 4, 4.5] }, depth: { pick: [1, 1, 2] }, m: 4, burst: { size: [10, 11.5, 13] } },
  },
  /** Nodes planted on the arena that keep firing spinning arms. */
  turret: {
    sizes: ['back', 'normal'], pace: 'every', cd: 5,
    knobs: { tele: [1.1, 0.8], count: { size: [1, 2, 3] }, live: { size: [4.1, 5.4, 6.8] }, every: [1.35, 0.95], arms: 3, step: { pick: [0.4, -0.4, 0.27] }, v: [32, 50], r: { size: [3.4, 4, 4.5] } },
  },
  /** Big blades that fly a loop at an even pace: `reach` px out along one side and back along the other, `wide` = how fat the loop is. The whole loop is drawn from the start. */
  boomer: {
    sizes: ['back', 'normal'], pace: 'every', reversible: true,
    knobs: { tele: [0.9, 0.6], n: { size: [2, 3, 4] }, time: [5.6, 4.6], reach: 180, wide: 0.4, r: { size: [10, 12, 13] }, count: 1, every: [2.2, 1.7] },
  },
  /** Objects bouncing off the walls. fire: they stop every `fire` seconds, take `aim` seconds and shoot along their axes. tail: deadly trail length. */
  bounce: {
    sizes: ['back', 'normal'], cd: 4,
    knobs: { tele: [1, 0.75], n: { size: [1, 2, 3] }, v: [42, 70], r: { size: [9, 11, 12] }, live: 7.8, fire: { pick: [0, 2.2] }, aim: 0.98, w: { size: [6, 7, 8] }, tail: 0, st: 'logo' },
  },
  /** Blades circling the boss. `amp` > 0 makes the radius breathe: off, with it the blades cover the whole screen. */
  blade: {
    sizes: ['back', 'normal'], steady: true, excl: ['dash'], cd: 3,
    knobs: { tele: [1.1, 0.8], n: { size: [2, 3, 3] }, r0: 68.4, amp: 0, period: [3.4, 2.4], om: [0.8, 1.3], r: { size: [11, 13, 15] }, live: { size: [4.1, 5.4, 6.8] } },
  },
  // ---------------------------------------------------------------- zones
  /** Dashed rectangles chase one player, each area is wiped a moment later. The point is the spam: many in a row. */
  select: {
    knobs: { tele: [1.2, 0.88], live: 0.25, count: { size: [3, 5, 7] }, every: [0.97, 0.6], w: { size: [65, 89, 118] }, h: { size: [45, 61, 81] } },
  },
  /** A snake of circles that detonate in the order they appeared. */
  queue: {
    sizes: ['back', 'normal'],
    knobs: { tele: [1.2, 0.8], live: 0.22, n: { size: [7, 10, 12] }, every: [0.28, 0.18], r: { size: [20, 23, 26] }, snakes: 1 },
  },
  /**
   * Circles where a car is going to be. Every wave is `n` circles for the whole team, shared evenly, `stagger` seconds apart.
   * lead = how far ahead, as a share of the warning time: 1 = exactly where the car is when the circle strikes if it keeps its line, 0 = under the car (harmless).
   */
  mark: {
    sizes: ['back', 'normal'], pace: 'every',
    knobs: { tele: [1.0, 0.65], live: 0.22, count: { size: [1, 2, 3] }, every: [0.95, 0.6], n: 2, stagger: 0.33, r: { size: [20, 23, 27] }, lead: 1 },
  },
  /** Slow zone that follows a player and drains HP, PLAYER.stalkerDrain times faster than other zones. Every second one is `fast` times quicker. */
  stalker: {
    sizes: ['back', 'normal'], excl: ['chase'], noMirror: true, cd: 5,
    knobs: { tele: 1, n: { size: [1, 2, 3] }, r: { size: [26, 26, 30] }, v: [34, 52], fast: 1.82, live: 8.2 },
  },
  /** Homing missiles; they can be dragged away and burn out. `n` is for the whole team, shared evenly; missiles on one player turn differently. */
  homing: {
    sizes: ['back', 'normal'], excl: ['chase'], noMirror: true, cd: 3,
    knobs: { tele: 0.8, n: { size: [2, 3, 4] }, v: [73, 97], turn: [1.5, 2.1], r: 7, live: 5.8 },
  },
  /** Homing head with a solid deadly trail. Two of them go for different players; on one player each leans to its own half of the arena (`lean` = how much). */
  worm: {
    sizes: ['back', 'normal'], excl: ['chase'], noMirror: true, cd: 5,
    knobs: { tele: 1, n: { size: [1, 2, 2] }, v: [80, 100], turn: [1.9, 2.5], r: 7, trail: 3.6, live: 5.6, lean: 0.3 },
  },
  /** Everything is dangerous except a few drifting islands. */
  islands: {
    steady: true, sizes: ['normal', 'heavy'], excl: ['safe', 'lane', 'grid'], noMirror: true, cd: 8,
    knobs: { tele: [2.4, 1.9], live: { size: [2.2, 2.8, 3.7] }, n: 3, r: { size: [66, 61, 56] }, sp: [0.3, 0.51] },
  },
  /** Everything is dangerous except a sector that rotates around the boss. */
  radar: {
    steady: true, sizes: ['normal', 'heavy'], excl: ['safe', 'beam', 'dash'], noMirror: true, cd: 8,
    knobs: { tele: [2.5, 2.1], live: { size: [3.2, 4.3, 5.3] }, safe: { size: [1.85, 1.69, 1.33] }, om: [0.4, 0.75] },
  },
  /** Only a circle around the boss is safe. */
  leash: {
    steady: true, sizes: ['normal', 'heavy'], excl: ['safe', 'dash', 'lane'], noMirror: true, cd: 8,
    knobs: { tele: [2.4, 2], live: { size: [3.2, 4.3, 5.3] }, r: { size: [116, 106, 93] } },
  },
  /** Two jaws on both sides of a car's path close in. `n` pairs a wave for the whole team, shared evenly; lead = how far ahead, as a share of the warning time. */
  vise: {
    sizes: ['back', 'normal'], pace: 'every',
    knobs: { tele: [1.0, 0.78], close: 0.24, count: { size: [1, 2, 3] }, every: [1.35, 0.95], len: { size: [34, 40, 45] }, gap: 44, n: 2, stagger: 0.33, lead: 1 },
  },
  /** No boss has it now (CPU History took the place of End Task); its variations are among the candidates. Pistons punch out of an arena edge. side: 0 left 1 top 2 right 3 bottom, -1 random. fling: throws cars at that wall first. */
  edge: {
    sizes: ['normal', 'heavy'], pace: 'every', noMirror: true,
    knobs: { tele: [1, 0.7], live: 0.3, slots: 7, depth: { size: [64, 75, 86] }, count: { size: [1, 2, 3] }, every: [1.1, 0.75], side: -1, fling: 0 },
  },
  /** The walls move in with spikes on them, hold, and go back. */
  shrink: {
    steady: true, sizes: ['back', 'normal'], excl: ['bounds', 'safe'], noMirror: true, cd: 10,
    knobs: { tele: [1.4, 1.1], move: 1.6, live: { size: [3.7, 5, 6.2] }, x: { size: [50, 65, 74] }, y: { size: [21, 28, 32] } },
  },
  /**
   * Pull / push pulses around the boss. `g` is an acceleration, px/s2 (see GRAVITY in game.ts): every pulse grows from zero to a speed
   * of g / 1.4 px/s, holds it (GRAVITY.hold) and is back at zero when the next one begins. core = deadly radius around the boss.
   * first: -1 pull first, 1 push first, 0 a coin; alt: 1 the pulses take turns, 0 all go the way of the first.
   */
  gravity: {
    steady: true, sizes: ['back', 'normal'], excl: ['force', 'dash'], noMirror: true, cd: 5,
    knobs: { tele: 1, g: [60, 95], r: 330, pulse: [2.04, 1.8], count: { size: [2, 3, 4] }, core: { size: [22, 25, 29] }, first: 0, alt: 1 },
  },
  /** Solid windows land, block the way for a while, disappear. They never hurt: they are only in the way, so there is no heavy one. */
  popups: {
    sizes: ['back', 'normal'], pace: 'every', excl: ['bounds'], noMirror: true, cd: 6,
    knobs: { tele: [1.05, 0.75], count: { size: [4, 6, 8] }, every: [0.45, 0.28], live: 5.1, w: { size: [55, 62, 70] }, h: { size: [36, 41, 46] }, cascade: 0 },
  },
  /**
   * Conveyor strips: big things drifting across, Frogger-style. axis 0 = along x, 1 = along y, -1 = random.
   * push = how strongly they carry cars, iw = item length, vary = random spread of that length, st = popup | banner | block.
   * apart = how much wider the free strip between two belts is than the things would leave by themselves.
   */
  belts: {
    sizes: ['normal', 'heavy'], excl: ['lane', 'force'], noMirror: true, cd: 6,
    knobs: { tele: [1.4, 1], rows: { size: [2, 3, 4] }, v: [26, 46], push: 0, iw: { size: [47, 52, 60] }, gap: { size: [96, 91, 83] }, vary: 0.3, live: { size: [7, 8.3, 10.3] }, axis: -1, st: 'popup', apart: 1.1, ways: 2, anyGap: { size: [1, 1.055, 1.1] } },
  },
  /** The boss dashes at a player. count = dashes in a row, trail = the lane detonates later. */
  charge: {
    free: 1.2, // its length allows for dashes across the whole arena, they are usually half of that
    sizes: ['back', 'normal'], excl: ['dash', 'sniper', 'star'], noMirror: true, cd: 3,
    knobs: { tele: [0.95, 0.6], v: [330, 470], count: { size: [1, 2, 3] }, rest: [0.45, 0.2], trail: { pick: [0, 1] }, over: 40 },
  },
};

/** Modules used by one boss only. Same rules. */
export const UNIQUE_MODULES: Record<string, ModuleDef> = {
  /** A grid of big cells, the infected ones shown from the start; a scan line crosses it and turns them into blocks for `hold` seconds. dens = share of infected cells in a column. */
  fullscan: { sizes: ['normal', 'heavy'], excl: ['lane', 'grid'], noMirror: true, noBorrow: true, knobs: { tele: [1.6, 1.2], every: [0.62, 0.46], hold: { size: [1.2, 1.7, 2.15] }, dens: { size: [0.3, 0.4, 0.5] }, axis: -1, dir: 0 } },
  /** The path one player drives burns `tele` seconds later for `live` seconds; it is watched for `lay` seconds. */
  monitor: { sizes: ['back', 'normal'], excl: ['chase'], noMirror: true, noBorrow: true, cd: 4, knobs: { tele: [0.9, 0.7], step: 0.2, lay: { size: [3, 4.5, 6] }, live: 2.4, r: 9 } },
  /** The usage graph scrolls through the arena: peaks from below, a ceiling above (`roof`), the way is the corridor `open` px high between them. */
  history: { sizes: ['normal', 'heavy'], excl: ['lane', 'safe', 'grid'], noMirror: true, noBorrow: true, cd: 8, knobs: { tele: [1.6, 1.2], v: [30, 46], live: 6, cell: 14, open: { size: [150, 140, 110] }, roof: { size: [0, 1, 1] } } },
  /** A ring of cursors locks around a player and slices inward. No boss has it now: Behavior Monitor took its place; its variations are among the candidates. */
  quarantine: { sizes: ['normal'], noMirror: true, noBorrow: true, knobs: { track: [1.1, 0.8], lock: [0.8, 0.62], n: 11, r: 59.6, every: [0.07, 0.05], slice: 0.32, gap: 1.6 } },
  /** A slow vortex that stays until the boss dies. `pull`, `spin`: accelerations inwards and around, px/s2; the drift they end up as is 1.4 times less (GRAVITY). */
  vortex: { sizes: ['back'], noMirror: true, noBorrow: true, cd: 999, knobs: { tele: 1.6, pull: [32, 50], spin: [37, 56], r: 127, core: 15, sp: [0.12, 0.2] } },
  /** Hunts pixel clouds; with no clouds it hunts the living. */
  collect: { sizes: ['normal'], excl: ['chase'], noMirror: true, noBorrow: true, cd: 6, knobs: { tele: 1, v: [40, 56], r: 18.6, live: 8.8 } },
  /** Arena tiles slide to new places and go off. */
  tiles: { sizes: ['normal', 'heavy'], pace: 'every', excl: ['grid'], noBorrow: true, knobs: { tele: [1.5, 1.0], live: STRIKE.live, n: { size: [8, 10, 13] }, count: { size: [1, 2, 3] }, every: [1.6, 1.1] } },
  /** Rows of text flowing across the arena. */
  tokens: { sizes: ['normal', 'heavy'], excl: ['lane'], noBorrow: true, knobs: { tele: [1.2, 0.8], rows: { size: [3, 4, 5] }, v: [30, 50], gap: { size: [73, 67, 61] }, live: 9.8, ways: 2, anyGap: { size: [1, 1.055, 1.1] } } },
  /** The arena fills up and shrinks, then everything outside a small circle is wiped. */
  context: { steady: true, sizes: ['heavy'], excl: ['bounds', 'safe', 'lane', 'grid'], noMirror: true, noBorrow: true, cd: 12, knobs: { tele: 0.8, fill: [6, 4.8], x: 105.6, y: 50.8, blast: [1.5, 1.15], safe: 42.5 } },
  /** Lethal line between the twins, on and off. `through`: the line goes on through both of them to the arena edges. */
  tether: { steady: true, sizes: ['back', 'normal'], excl: ['beam', 'dash'], noMirror: true, noBorrow: true, cd: 1, knobs: { tele: [1.0, 0.75], on: 2.72, off: [1.6, 1.0], count: 3, w: 8, through: { size: [0, 1, 1] } } },
  /** The arena is cut in two and the halves slide apart. */
  split: { steady: true, sizes: ['back', 'normal'], excl: ['force', 'bounds', 'lane', 'beam'], noMirror: true, noBorrow: true, cd: 7, knobs: { tele: [1.4, 1], hw: { size: [22, 26, 26] }, push: [30, 46], live: { size: [4.7, 5.8, 5.8] } } },
  /** Drive Wiper. A bar from an arena corner sweeps the whole arena; its only hole, `gap` wide, is at a distance from the corner shown as a dotted arc. count = passes, there and back with `rest` between them. In the game it is one pass: a back cast has the wider hole. */
  wiper: { steady: true, sizes: ['back', 'normal'], excl: ['beam', 'lane'], noMirror: true, noBorrow: true, cd: 4, knobs: { tele: [1.6, 1.2], om: [0.3, 0.42], w: 9, gap: { size: [87.4, 76, 76] }, count: 1, rest: 0.7 } },
  /** Empty Bin. The floor tips towards one wall, `count` times in a row: `g` is an acceleration (as in Gravity): the floor slides at up to g / 1.4 px/s, from zero when the bin goes live and back to zero before the next one does. The strip `bin` px wide along that wall is deadly. A background only. */
  tilt: { steady: true, sizes: ['back'], excl: ['force', 'bounds'], noMirror: true, noBorrow: true, cd: 5, knobs: { tele: [1.3, 1.0], g: [62, 84], live: 3.3, bin: 40, count: 2 } },
  /** Pipeline (Task Manager). A pipe snakes across the arena (dotted from the start), packets flow along it `gap` px apart at `v`. */
  pipe: { sizes: ['back', 'normal'], excl: ['lane'], noBorrow: true, cd: 4, knobs: { tele: [1.4, 1.0], v: [36, 54], live: 5.5, pipes: 1, r: { size: [7, 7.5, 8] }, gap: { size: [84, 66, 54] } } },
  /** Shield Pulse (Defender). Lanes `band` px wide around the boss strike by turns, the even ones, then the odd ones; the ring in a lane is `w` wide. */
  pulse: { sizes: ['normal', 'heavy'], pace: 'every', excl: ['safe'], noMirror: true, noBorrow: true, knobs: { tele: [1.3, 0.95], live: 0.3, count: { size: [3, 3, 4] }, every: [1.55, 1.15], band: { size: [52, 52, 40] }, w: { size: [29, 29, 32] }, r0: 30 } },
  /** Sample Submission (Defender). The boss sheds mines `near`..`far` px around itself, one every `gap` s for `lay` s; each stays `hold` s. */
  samples: { sizes: ['back', 'normal'], excl: ['dash'], noMirror: true, noBorrow: true, knobs: { tele: [0.9, 0.7], lay: 5, gap: { size: [0.5, 0.36, 0.27] }, hold: 3.2, r: { size: [8, 9, 10] }, near: 36, far: 72 } },
  /** Behavior Forecast (Kaspersky). A sector `span` rad wide opens `off` px in front of a car along its heading. */
  forecast: { sizes: ['normal', 'heavy'], excl: ['safe'], noMirror: true, noBorrow: true, cd: 4, knobs: { tele: [1.6, 1.3], live: 0.2, span: { size: [1.3, 1.3, 1.82] }, off: 30, count: { size: [1, 1, 2] }, every: [2.1, 1.6] } },
  /** Honeypot (Kaspersky). A small well `lead` s ahead of a car pulls it in (`g`, as in Gravity, within `reach`); its core is deadly. A background only. */
  honeypot: { sizes: ['back'], pace: 'every', excl: ['force'], noMirror: true, noBorrow: true, cd: 4, knobs: { tele: [1.1, 0.8], hold: 2.2, g: [80, 110], reach: 110, core: { size: [20, 24, 28] }, lead: 1.0, count: { size: [1, 2, 3] }, every: [1.5, 1.1] } },
  /** Intrusion Detection (Firewall). `m` sensors; one blows `arm` s after somebody drives within `det`, the rest at the end; the blast is `br`. */
  ids: { sizes: ['back', 'normal', 'heavy'], noMirror: true, noBorrow: true, cd: 5, knobs: { tele: [1.1, 0.8], m: { size: [4, 6, 8] }, live: 6, det: 34, br: { size: [44, 46, 48] }, arm: [0.8, 0.6] } },
  /** Debris (Garbage Collector). `n` pieces a wave fly in from every edge towards the boss, speeding up; the boss pulls the cars a little (`g`). */
  debris: { sizes: ['back', 'normal'], pace: 'every', excl: ['force'], noMirror: true, noBorrow: true, cd: 3, knobs: { tele: [1.1, 0.8], n: { size: [8, 11, 16] }, count: { size: [1, 2, 3] }, every: [1.9, 1.4], v: [52, 68], acc: [24, 34], r: 6, eat: 20, g: [24, 34] } },
  /** Event Horizon (Garbage Collector). A draining disc `R` around the boss, at its full size from the moment it is live, and everything is pulled in. */
  horizon: { sizes: ['normal', 'heavy'], steady: true, excl: ['safe', 'dash', 'force'], noMirror: true, noBorrow: true, cd: 6, knobs: { tele: [1.8, 1.4], g: [42, 60], R: { size: [84, 102, 120] }, live: 4.6 } },
  /** Scroll (Claude). The arena carries cars up at `v` with rows of words; the top `edge` px drain. Words are the sizes of the size below. */
  scroll: { sizes: ['normal', 'heavy'], excl: ['force', 'lane', 'bounds'], noMirror: true, noBorrow: true, cd: 6, knobs: { tele: [1.5, 1.1], v: [26, 36], live: 7.5, row: { size: [80, 80, 70] }, gap: { size: [70, 70, 64] }, edge: 24 } },
  /** Restarting. Lights out: beyond a light around every car nothing is seen, neither the attacks nor the boss. `light`: its radius, x46 px around your car, x34 around the others. */
  dark: { sizes: ['back', 'normal'], noMirror: true, noBorrow: true, cd: 7, knobs: { tele: 1.1, live: 10.2, a: 1, light: { size: [1.7, 1.2, 1.2] } } },
  /** Bad Sectors (Defrag). `n` traps with a deadly `core`; a full lap within `ring` px deletes one, nothing else does. */
  traps: { sizes: ['normal', 'heavy'], stays: 4.5, noMirror: true, noBorrow: true, cd: 6, knobs: { tele: [1.4, 1.0], n: { size: [1, 2, 3] }, core: { size: [13, 15, 17] }, ring: 70 } },
  /** Locked File (Defrag). A random player is locked in a cage `rc` wide that wanders at `v`; a lap by somebody else within `ring` opens it. */
  cage: { sizes: ['normal'], stays: 5, team: true, excl: ['chase'], noMirror: true, noBorrow: true, cd: 8, knobs: { tele: [1.6, 1.2], rc: 50, w: 3, ring: 105, v: 14, rest: 1 } },
  /** Image Generation (ChatGPT). A blocky picture of `c0` of 12 blocks sharpens twice (each block keeps `keep` quarters), then strikes. */
  image: { sizes: ['normal', 'heavy'], excl: ['safe', 'grid'], noMirror: true, noBorrow: true, cd: 5, knobs: { tele: [0.95, 0.7], live: 0.3, count: { size: [1, 1, 2] }, every: [2.6, 2], c0: { size: [0.5, 0.67, 0.75] }, keep: 3 } },
  /** Ping Pong (Gemini). A circle `r` around one twin strikes, then around the other: `count` strikes in all. */
  pingpong: { sizes: ['normal', 'heavy'], pace: 'every', excl: ['dash'], noMirror: true, noBorrow: true, knobs: { tele: [1.1, 0.8], live: 0.22, count: { size: [2, 2, 4] }, every: [0.95, 0.65], r: { size: [66, 72, 78] } } },
  /** Border (Gemini). The half of the arena on one twin's side of the line between them strikes, then the other half. */
  border: { sizes: ['normal', 'heavy'], pace: 'every', excl: ['safe', 'lane'], noMirror: true, noBorrow: true, cd: 6, knobs: { tele: [2.2, 1.8], live: 0.25, count: { size: [1, 2, 3] }, every: [2.3, 1.8] } },
  /** Scissors (Gemini). A wedge `span` wide on each twin, both sweep across the line between them; one pair a cast. */
  scissors: { sizes: ['normal', 'heavy'], excl: ['beam', 'dash'], noMirror: true, noBorrow: true, cd: 4, knobs: { tele: [1.3, 1.0], om: [0.3, 0.45], sweep: 2.4, span: { size: [0.42, 0.42, 0.63] }, n: 1, every: [1.6, 1.2] } },
  /** Tug of War (Gemini). The twins pull in turn, `count` pulls of `pulse` s (`g` as in Gravity); their cores hurt. */
  tug: { sizes: ['back', 'normal'], excl: ['force', 'dash'], noMirror: true, noBorrow: true, cd: 5, knobs: { tele: 1, g: [44, 66], r: 300, pulse: [1.7, 1.4], count: { size: [2, 4, 6] }, core: { size: [22, 25, 28] } } },
  /** Spin to Win (McAfee). A wheel of `slices` turns `turns` of a circle, slowing down evenly, and every second slice strikes. */
  wheel: { sizes: ['normal', 'heavy'], pace: 'every', excl: ['beam', 'safe'], noMirror: true, noBorrow: true, cd: 4, knobs: { spin: [1.5, 1.15], arm: [0.6, 0.45], live: 0.25, slices: 8, turns: 1 / 6, count: { size: [1, 2, 3] }, every: [2.6, 1.95] } },
  /** Free Gift (McAfee). A box lands above a player and pops into `n` pieces of confetti that fly up and flutter down. */
  gift: { sizes: ['back', 'normal'], pace: 'every', noBorrow: true, knobs: { tele: [1.1, 0.85], fly: 0.6, count: { size: [1, 2, 3] }, every: [1.2, 0.8], n: 7, v: [40, 50], g: [55, 66], fall: 44, life: 4.2, r: { size: [5, 5.5, 6] } } },
  /** Downloading (Windows Update). Packets fly from the edges into the boss for `live` s; every one that arrives grows its core towards `core`. */
  download: { sizes: ['back', 'normal'], pace: 'every', noMirror: true, noBorrow: true, cd: 4, knobs: { tele: [1, 0.7], v: [36, 58], every: [0.34, 0.24], live: { size: [3, 4.5, 6] }, r: { size: [4.4, 5, 5.6] }, c0: 12, core: { size: [28, 36, 44] }, hold: 0.5 } },
  /** Lag (Windows Update). Echoes replay the players' tracks `lag` s apart: `n` for every player with company, `solo` alone. A background only. */
  lag: { sizes: ['back'], excl: ['chase'], noMirror: true, noBorrow: true, cd: 5, knobs: { tele: 0.6, n: 1, solo: 2, lag: 1.2, r: 15, live: 6 } },
};

export const moduleDef = (id: string): ModuleDef => MODULES[id] ?? UNIQUE_MODULES[id] ?? DRAFT_MODULES[id];
export const sizesOf = (m: { mod: string; sizes?: Size[] }): Size[] => m.sizes ?? moduleDef(m.mod).sizes ?? SIZES;
export const freeOf = (m: { mod: string; free?: number }): number => m.free ?? moduleDef(m.mod).free ?? DIFFICULTY.free;

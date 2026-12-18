/** Arena, car and rule constants. Units: game pixels, seconds. */

/** `out`: how far past the window edge a car can get. The edge itself is soft: outside you lose HP, see PLAYER.outside. */
export const ARENA = { w: 448, h: 252, out: 30 };

export const CAR = {
  /** Cruise speed. Crossing the arena takes ~4.2 s. */
  speed: 106,
  /** How fast the car gets back to its target speed (1/s). */
  accel: 2.6,
  /** Steering, rad/s. Turn radius = speed / turn: ~26 px normally, ~17 px in a drift. */
  turn: 4.1,
  driftTurn: 6.1,
  /** How quickly the steering wheel follows the key (1/s). Lower = lazier car. */
  steerLag: 15,
  /** Sideways velocity decay (1/s). Lower = more slide. */
  grip: 6.5,
  driftGrip: 2.3,
  /** Part of the lost sideways speed that is turned into forward speed. */
  slideKeep: 0.55,
  driftSpeed: 0.94,
  /** Drift charge: seconds to reach a full boost, and the minimum that gives any. */
  chargeFull: 1.05,
  chargeMin: 0.22,
  /** Extra speed right after the release, and how fast it fades (1/s). */
  boost: 105,
  boostDecay: 1.9,
  /** Physical radius (walls, other cars) and the more generous radius for hits. */
  radius: 8.5,
  hitRadius: 3.6,
  wallBounce: 0.35,
  /** Heading is rotated along the wall at this rate when nosing into it (rad/s). */
  wallAlign: 7,
  carRestitution: 0.75,
};

export const PLAYER = {
  maxHp: 100,
  /** Standard hit: three hits kill a fresh car. */
  hit: 34,
  /** HP per second in lingering zones. */
  drain: 32,
  /** HP per second outside the window (and outside shrunken walls). */
  outside: 30,
  iframes: 1.2,
  reviveHp: 0.5,
  reviveIframes: 2,
  maxPlayers: 4,
  /** At or below this HP one more standard hit kills: the HP bar blinks and the sticker shows a folded corner. */
  lowHp: 34,
};

/**
 * Game over, the window closes (src/render/scene.ts): `press` = the X button is held down for a moment, `drop` = the window falls
 * off the desktop. The summary arrives after both (src/main.ts). With reduced motion the window is just gone and nothing waits.
 */
export const OVER = { press: 0.22, drop: 0.5 };

export const CLOUD = {
  /** Seconds until the "file" is deleted: at tier 1, and the floor deep into a run. */
  fade: 22,
  fadeMin: 12,
  fadePerTier: 1,
  /** A rescuer must circle within this distance. */
  radius: 52,
  /** Progress lost per second while nobody circles. */
  decay: 0.22,
};

export const BOSS = {
  /**
   * The boss is not a wall: it leans on viruses and eases them out. `reach` is where the sticker and the virus touch (centre to centre).
   * `force` (px/s2) grows from nothing at the edge to its full size half-way in and fades as the virus gets to `speed` outwards,
   * so there is never a kick. `turn` (rad/s) is how fast the nose follows. With a full boost you drive straight through.
   */
  push: { reach: 33, force: 620, speed: 120, turn: 6 },
  /** HP per player, in driven pixels. ~106 px/s of cruise => about 75 s for a full-uptime player. */
  hp: 7900,
  /** Added per tier (fraction). Deliberately small: attacks carry the difficulty. */
  hpPerTier: 0.03,
  hpMaxScale: 1.45,
  introTime: 2.6,
  /**
   * The intro strip (a DOM slip, src/ui/moments.ts) lies over the boss like the backing sheet of a sticker. Seconds from the start of the intro:
   * `cover` = the strip has landed and hides the spot, so the boss may be drawn under it; `peel` = the strip leaves with a hole and the boss comes alive.
   */
  introCover: 0.25,
  introPeel: 2,
  outroTime: 2.4,
  upgradeTime: 22,
  /** Twins arrive this far left and right of the centre. */
  twinGap: 70,
};
/** Where body `i` of `n` stands when a boss arrives. The host starts its path there and the intro strip cuts its hole there. */
export const bossSpawn = (i: number, n: number) => ({ x: ARENA.w / 2 + (n > 1 ? (i ? BOSS.twinGap : -BOSS.twinGap) : 0), y: ARENA.h / 2 });

/** Full laps around the boss deal bonus damage, at any distance. A tight lap takes ~2.5 s, one along the edges ~10 s, and both pay the same: being close is worth it. */
export const LAP = {
  /** The very middle of the boss: no progress while the virus is this close to its centre. Touching the boss anywhere else is fine. */
  core: 14,
  /** Bonus damage in driven pixels: 1.5 s of driving. */
  damage: 160,
};

export const NET = {
  appId: 'we-are-kinda-cooked-v1',
  carHz: 25,
  snapHz: 20,
  /** Remote cars are drawn this far in the past. */
  interp: 0.1,
  /** Events are scheduled at least this far ahead of the host clock. */
  lead: 0.12,
  timeout: 12,
};

/** back = a light layer under something else, heavy = the one big attack of the moment. */
export type Size = 'back' | 'normal' | 'heavy';
export const SIZES: Size[] = ['back', 'normal', 'heavy'];

/** How long an attack holds its place in the budget: its time on the screen x `mul` + `shift` seconds. */
export interface Window { mul: number; shift: number }

/**
 * Difficulty curve. Everything that makes the game harder deep into a run is here.
 * `tier` starts at 1. `phase` is 0, 1, 2 (thirds of the boss HP).
 */
export const DIFFICULTY = {
  /**
   * The tier changes two things about the attacks and nothing else: their tempo (this) and the budget (below).
   * 0 = the slow end of each [slow, fast] knob, 1 = the fast end.
   */
  intensity(tier: number, phase: number): number {
    const run = 0.9 * (1 - Math.exp(-(tier - 1) / 8.5));
    return Math.min(1.2, 0.04 + run + phase * 0.09);
  },
  /**
   * The layering budget. An attack costs what its size costs: back 1, normal 2, heavy 3. So
   *   2 = one normal attack;   3 = normal + back, or one heavy;   4 = heavy + back, normal + normal, or normal + two backs.
   * The same in all three phases. Each row: from this tier on.
   */
  budgets: [
    { tier: 1, max: 3 },
    { tier: 2, max: 4 },
  ],
  budget(tier: number): number {
    return DIFFICULTY.budgets.filter((q) => tier >= q.tier).at(-1)!.max;
  },
  /** Correction of one attack's own time, seconds before its end, unless the module or the move says otherwise (`free`). 0 = it counts until its last shape is gone. */
  free: 0,
  /**
   * The main dial of difficulty, smooth where the budget is a step. { mul: 1, shift: 0 } = an attack holds its place exactly as long as it is on the screen.
   * Positive shift = that many seconds of rest after it, negative = the next attack comes that much earlier, on top of the budget.
   * The tiers use the shift: attacks last from 1.3 to 30 s, so one multiplier would mean 0.3 s of rest after a Mark and 6 s after Tokens.
   */
  window(tier: number): Window {
    return { mul: 1, shift: Math.round(Math.max(-0.6, 1.6 - (tier - 1) * 0.2) * 10) / 10 };
  },
  /** However far the dial is turned, an attack holds its place for at least this part of its time. */
  windowMin: 0.5,
  /** Seconds in the budget for an attack of `len` seconds. */
  holds(len: number, w: Window): number {
    return Math.max(len * DIFFICULTY.windowMin, len * w.mul + w.shift);
  },
  /** Minimal gap between two attack starts, so telegraphs never appear in one frame. */
  stagger: 1.2,
  /**
   * Every cast comes in one of three sizes. A size changes how much of the screen the attack takes, never how fast it moves. Its values
   * are written in the knobs themselves ({ size: [back, normal, heavy] }); `cost` is the price in the budget and `pace` multiplies the
   * pause between waves of modules that ask for it. A back attack never runs alone. A mirrored attack is drawn twice, so each copy is
   * one size smaller than its price.
   */
  sizes: {
    back: { cost: 1, pace: 1.3 },
    normal: { cost: 2, pace: 1.15 },
    heavy: { cost: 3, pace: 1 },
  } as Record<Size, { cost: number; pace: number }>,
  /** How often the leading attack is heavy when the budget allows it. */
  heavyChance: 0.4,
  /** No telegraph is ever shorter than this. */
  minTelegraph: 0.5,
  /** Boss movement speed multiplier. */
  bossSpeed(tier: number, phase: number): number {
    return 1 + phase * 0.25 + Math.min(0.6, (tier - 1) * 0.05);
  },
};

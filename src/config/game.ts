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

/**
 * Gamepad. The stick is the direction to drive in, not a steering wheel: past `dead` (0..1 of its travel) it sets the heading wanted,
 * and the wheel turns by `aimGain` per radian the nose is off (2.2: full lock from 26 degrees off). The d-pad still steers left and right.
 */
export const PAD = { dead: 0.35, aimGain: 2.2 };

export const PLAYER = {
  maxHp: 100,
  /** Standard hit: three hits kill a fresh car. */
  hit: 34,
  /** HP per second in lingering zones. */
  drain: 32,
  /** Stalker Zone drains this many times faster than the other zones. */
  stalkerDrain: 1.5,
  /** HP per second outside the window (and outside shrunken walls). */
  outside: 30,
  iframes: 1.2,
  reviveHp: 0.5,
  reviveIframes: 2,
  maxPlayers: 4,
  /** At or below this HP one more standard hit kills: the HP bar blinks and the sticker shows a folded corner. */
  lowHp: 34,
  /** Seconds without losing HP before a regeneration (Garbage Collection) starts. */
  regenDelay: 4,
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
  /**
   * A friend is brought back by a full lap around the scraps, counted like a lap around the boss: either way, at any distance inside
   * `radius`, and turning back takes nothing away. The lap starts where the rescuer drove into the area and is counted for as long
   * as they stay in it; leaving the area starts it over. 90 px holds the widest circle a car can drive, a boosted one (~51 px), even
   * when it is not centred on the scraps. A tight lap takes ~1.5 s, one along the edge of the area ~5 s.
   */
  radius: 90,
  /** The very middle of the scraps: no progress this close to the centre, driving over it is not half a lap. */
  core: 8,
  /** The small circle drawn at the scraps, where the lap so far is shown. While it sticks out of the arena nobody could drive around the scraps... */
  inner: 31,
  /** ...so the scraps crawl towards the middle of the arena until it fits, px/s. */
  drift: 5,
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

/**
 * Gravity (Gravity, the vortex) is an acceleration, not a carry: a car gathers a drift towards the centre and keeps it for a moment after
 * the pull is gone. `drag` (1/s) is how fast that drift fades, so a steady pull of g px/s2 ends up as g / drag px/s.
 * `near`: how much stronger the pull is at the very centre than at the edge of the field (0.6 = 1.6 times).
 * `edge`: the outer part of the radius where it fades in. `soft`: px around the centre where it fades out, so nobody is slung through it.
 *
 * A gravity has a speed of its own, the drift of a car that has been in it all along: g / drag px/s at its fullest. That speed never
 * jumps: it grows from zero and is back at zero before the gravity turns another way (`surge` in attacks/util.ts), taking `ramp`
 * seconds each way unless the attack leaves it less. 2 / drag: a car carried that way travels as far as one that was simply let go
 * into a steady pull. What shows a gravity rides on that speed: arrows where it is the same everywhere, rings where it has a source.
 * `hold`: a gravity that turns from one way to another holds its top speed for this share of its speeding up and slowing down
 * (0.2: a pulse 1.2 times longer than the two ramps), so it is not always speeding up or slowing down.
 */
export const GRAVITY = { drag: 1.4, near: 0.6, edge: 0.35, soft: 26, ramp: 1.4, hold: 0.2 };

/**
 * A strike is a moment: the sheet that struck is dangerous for `live` seconds and gone `fade` seconds later. The big flashes (Comb,
 * the grid, Beam Star, Freezing Cut, Front Cone, Rearrange) use `live`; every attack's sheet leaves in `fade`.
 */
export const STRIKE = { live: 0.05, fade: 0.05 };

/**
 * Direction variants of one attack, the `ways` knob: 1 everything from one side, 2 from two opposite sides, 3 from two perpendicular
 * sides, 4 every object from a random side of the four. One side is the easiest to read, so every next one gets less of something else.
 * `amount`: how much of the attack stays against the one-sided variant (bullets a second, strips on the screen). Attacks that are
 * walls with openings widen the openings instead, by the same share of their own `anyGap` (all of it at 4).
 */
export const WAYS = {
  amount: [1, 1, 0.8, 0.8, 0.7],
  /** How much of the attack variant `ways` keeps against variant `base`, the one the numbers in config are tuned for. */
  keep: (ways: number, base: number) => WAYS.amount[ways] / WAYS.amount[base],
  /** 0 for one side, 1 for random sides: the share of the full easing. */
  level: (ways: number) => (1 - WAYS.amount[ways]) / (1 - WAYS.amount[4]),
  /** How much wider the openings of variant `ways` are than those of `base`; `any` = how much wider they are with random sides than with one. */
  gap: (ways: number, base: number, any = 1) => (1 + (any - 1) * WAYS.level(ways)) / (1 + (any - 1) * WAYS.level(base)),
};

/**
 * Openings of walls that cross the arena (Walls, Tidal Wave and the candidates built like them). The arena is wider than high
 * (448 / 252 = 1.78), so a lying wall is longer than an upright one and its openings are wider, but only by `share` of that
 * proportion: x1.54, not x1.78 (the author, 20.12.2026: the proportion is fair only in part). The mean of the two openings stays where
 * the full proportion had it, so the difficulty is the same and a `gap` in config reads: upright x1.09, lying x1.69.
 * share 1 = the full proportion (upright x1, lying x1.78), 0 = the same opening both ways (x1.39).
 */
export const LYING = {
  share: 0.7,
  /** The opening of a wall for a `gap` from config. */
  gap(gap: number, lying: boolean): number {
    const full = ARENA.w / ARENA.h, k = 1 + (full - 1) * LYING.share;
    return ((gap * (1 + full)) / (1 + k)) * (lying ? k : 1);
  },
};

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
  /** With slow guests the lead grows to half the slowest typical round trip + `leadJitter`, up to `leadMax`. */
  leadJitter: 0.08,
  leadMax: 0.4,
  timeout: 12,
  /** Nostr relays every player connects to for matchmaking; the room still forms while at least one of them works. */
  relays: 8,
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
    return Math.min(1.2, 0.04 + run + phase * 0.06);
  },
  /** Things that fly and travel (the knobs in SPEED, attacks/engine.ts) gain speed this much slower than the rest of the tempo grows. */
  speedScale: 1 / 1.5,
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
   * The tiers turn the multiplier: x1.2 on tier 1, divided by 1.08 for every boss killed (x0.95 on tier 4, x0.70 on tier 8, x0.51 on tier 12, down to the floor `windowMin` from tier 16).
   * Below 1 the next attack comes before this one is over, on top of the budget. That costs the long attacks most, and their last third is
   * leftovers flying out, which is the point; a shift in seconds would press the short ones together instead. The shift stays a constant 0.2 s of breath.
   * An attack that is as dangerous in its last second as in its first is `steady` (config/modules.ts): it never gives its place back early.
   */
  windowMul: 1.2,
  windowDrop: 1.08,
  windowShift: 0.2,
  window(tier: number): Window {
    return { mul: Math.round((DIFFICULTY.windowMul / DIFFICULTY.windowDrop ** (tier - 1)) * 100) / 100, shift: DIFFICULTY.windowShift };
  },
  /** However far the dial is turned, an attack holds its place for at least this part of its time. */
  windowMin: 0.4,
  /** Seconds in the budget for an attack of `len` seconds. */
  holds(len: number, w: Window, steady = false): number {
    return Math.max(len * DIFFICULTY.windowMin, len * (steady ? Math.max(1, w.mul) : w.mul) + w.shift);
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

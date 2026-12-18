/**
 * Timing of the intro, in seconds from the moment the monitor lights up.
 * Scrub through it at /intro-preview.html while `npm run dev` runs.
 */
export const INTRO = {
  /** The monitor wakes up on its own. */
  on: 0.2,
  walk: [0.4, 2.9],
  zoom: [2.85, 3.35],
  /** Start menu: opened and closed, each [open, close]. */
  start: [[3.7, 4.15], [4.4, 4.8], [5.0, 5.3]],
  /** Terminals: the first one opens, then one every `every`; each lives `life`. */
  term: { at: 5.5, every: 0.2, life: 0.62, n: 5 },
  /** Error boxes: they stay. */
  errors: { at: 6.95, every: 0.22, n: 4 },
  /** The fist: goes up, hits. */
  raise: 8.15,
  slam: 8.75,
  /** The flight into the System32 folder; the second half is already inside. */
  dive: [9.4, 9.85],
  /** Inside, the camera looks at the saw first, then moves to the terminals, to the miner, and back to see everybody. */
  toTerm: [11.35, 12.15],
  toMiner: [13.75, 14.7],
  toAll: [16.2, 17.5],
  /** One saw stroke there and back; the pickaxe hits every second one. */
  stroke: 0.4,
  /** Terminals that the virus inside opens; the last one tells it who is behind its back. */
  windows: [10.6, 12.2, 12.75, 13.3, 19.75],
  /**
   * The shadows march in from behind the camera: `n` steps, one every `every`. The one in the middle leads, every next one to the side is a
   * step behind, so the row is a staircase whose stairs are as high as one step.
   */
  shadows: { at: 17.1, every: 0.66, n: 6 },
  /** They notice it only when everything has stopped: the saw, then the pickaxe, then the one at the terminals turns round. */
  freeze: 21.1,
  idle: 21.22,
  turn: [21.2, 21.6],
  /** The camera goes to the one with the saw; it lets go, and the saw lands. */
  focus: [21.2, 21.7],
  drop: 21.32,
  clang: 21.62,
  /** Its line: the name of the game is slapped on. */
  logo: 21.8,
  /** When each of its four words comes, counted from `logo`: every pause is longer than the one before. */
  words: [0, 0.4, 0.84, 1.39],
  /** They run; the camera jumps to the other side, sees the bosses, slows down and stops at `end`. The logo leaves for the menu at `menu`. */
  flee: 24.1,
  chase: 24.32,
  menu: 24.92,
  end: 25.38,
} as const;

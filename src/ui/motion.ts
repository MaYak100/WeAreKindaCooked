/** Motion helpers: spring easings as CSS linear(), reduced-motion flag, random helpers. */

export const reduced = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface Spring { easing: string; ms: number }

/** Simulates a damped spring 0 -> 1 and samples it into a CSS `linear()` easing. */
export function spring(stiffness = 260, damping = 14, mass = 1): Spring {
  const dt = 1 / 240;
  let x = 0, v = 0, t = 0;
  const xs: number[] = [];
  let settled = 0;
  while (t < 3) {
    const a = (-stiffness * (x - 1) - damping * v) / mass;
    v += a * dt;
    x += v * dt;
    t += dt;
    xs.push(x);
    if (Math.abs(x - 1) < 0.002 && Math.abs(v) < 0.02) { if (++settled > 12) break; } else settled = 0;
  }
  const n = 48;
  const pts: string[] = [];
  for (let i = 0; i <= n; i++) {
    const k = Math.min(xs.length - 1, Math.round((i / n) * (xs.length - 1)));
    pts.push(i === n ? '1' : xs[k].toFixed(4));
  }
  pts[0] = '0';
  return { easing: `linear(${pts.join(', ')})`, ms: Math.round(t * 1000) };
}

export const SPRING_SNAPPY = spring(420, 16);
export const SPRING_WOBBLY = spring(300, 9);
export const SPRING_SOFT = spring(180, 18);
export const EASE_IN = 'cubic-bezier(0.55, 0, 0.9, 0.45)';
export const EASE_OUT = 'cubic-bezier(0.2, 0.8, 0.3, 1)';

export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const randInt = (a: number, b: number) => Math.floor(rand(a, b + 1));
export const pick = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
export const sign = () => (Math.random() < 0.5 ? -1 : 1);

/** A random angle in [-max, max] that differs from `prev` by at least `minDiff` degrees. */
export function newAngle(prev: number, max = 3.5, minDiff = 1.6): number {
  for (let i = 0; i < 12; i++) {
    const a = rand(-max, max);
    if (Math.abs(a - prev) >= minDiff) return a;
  }
  return prev > 0 ? -max * 0.7 : max * 0.7;
}

/** Transform animation added on top of whatever the element's CSS transform is. */
export function animAdd(el: Element, frames: Keyframe[], opts: KeyframeAnimationOptions): Animation {
  return el.animate(frames, { ...opts, composite: 'add' });
}

export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

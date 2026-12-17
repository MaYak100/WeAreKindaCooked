export const TAU = Math.PI * 2;

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const invLerp = (a: number, b: number, v: number) => clamp01((v - a) / (b - a));
export const smooth = (t: number) => { const x = clamp01(t); return x * x * (3 - 2 * x); };
export const hypot = (x: number, y: number) => Math.sqrt(x * x + y * y);

/** Wrap to (-PI, PI]. */
export const wrapAngle = (a: number) => {
  a = (a + Math.PI) % TAU;
  return a < 0 ? a + Math.PI : a - Math.PI;
};
/** Wrap to [0, TAU). */
export const posAngle = (a: number) => { a %= TAU; return a < 0 ? a + TAU : a; };
export const lerpAngle = (a: number, b: number, t: number) => a + wrapAngle(b - a) * t;

/** Distance from a point to a segment. */
export function distSeg(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1, dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? clamp01(((px - x1) * dx + (py - y1) * dy) / l2) : 0;
  return hypot(px - x1 - dx * t, py - y1 - dy * t);
}

/** Frame-rate independent exponential approach factor. */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
